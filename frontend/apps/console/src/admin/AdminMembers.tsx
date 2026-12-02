import { useEffect, useMemo, useState } from 'react';
import {
  App as AntApp,
  Avatar,
  Button,
  Divider,
  Form,
  Input,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { SearchOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { EmptyState, ModalForm, ToolbarRow, requiredRule, tokens } from '@daos/ui';
import { api, errorText, type DepartmentView, type MemberStatus, type MemberView } from '../api';

interface MemberFormValues {
  username: string;
  displayName: string;
  password?: string;
  deptId?: string;
  status?: MemberStatus;
}

/** 成员管理：筛选、批量启停、状态切换与成员编辑。 */
export function AdminMembers() {
  const { message } = AntApp.useApp();
  const [members, setMembers] = useState<MemberView[]>([]);
  const [departments, setDepartments] = useState<DepartmentView[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [deptFilter, setDeptFilter] = useState<string | undefined>();
  const [roleFilter, setRoleFilter] = useState<string | undefined>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [statusSaving, setStatusSaving] = useState<Record<string, boolean>>({});
  const [memberModal, setMemberModal] = useState<{ member?: MemberView } | null>(null);
  const [memberForm] = Form.useForm<MemberFormValues>();

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function refresh() {
    setLoading(true);
    Promise.all([api.listMembers(), api.listDepartments()])
      .then(([memberList, deptList]) => {
        setMembers(memberList);
        setDepartments(deptList);
      })
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
  }, []);

  const deptOptions = departments
    .filter((dept) => !dept.deleted)
    .map((dept) => ({ value: dept.id, label: dept.name }));

  const roleOptions = useMemo(
    () =>
      Array.from(new Set(members.flatMap((member) => member.roles ?? [])))
        .sort((left, right) => left.localeCompare(right))
        .map((role) => ({ value: role, label: role })),
    [members]
  );

  const filteredMembers = useMemo(() => {
    const normalized = keyword.trim().toLowerCase();
    return members.filter((member) => {
      if (deptFilter && member.deptId !== deptFilter) return false;
      if (roleFilter && !(member.roles ?? []).includes(roleFilter)) return false;
      if (!normalized) return true;
      return (
        member.displayName.toLowerCase().includes(normalized) ||
        member.username.toLowerCase().includes(normalized)
      );
    });
  }, [members, keyword, deptFilter, roleFilter]);

  const disabledCount = filteredMembers.filter(
    (member) => member.status === 'DISABLED'
  ).length;

  function openCreate() {
    memberForm.resetFields();
    memberForm.setFieldsValue({ status: 'ACTIVE' });
    setMemberModal({});
  }

  function openEdit(member: MemberView) {
    memberForm.resetFields();
    memberForm.setFieldsValue({
      username: member.username,
      displayName: member.displayName,
      deptId: member.deptId ?? undefined,
      status: member.status
    });
    setMemberModal({ member });
  }

  async function submitMember(values: MemberFormValues) {
    const editing = memberModal?.member;
    const password = values.password?.trim();
    setSaving(true);
    try {
      if (editing) {
        await api.updateMember(editing.id, {
          displayName: values.displayName.trim(),
          deptId: values.deptId ?? null,
          status: values.status ?? 'ACTIVE',
          ...(password ? { password } : {})
        });
        message.success('成员已更新');
      } else {
        await api.createMember({
          username: values.username.trim(),
          displayName: values.displayName.trim(),
          password: password ?? '',
          deptId: values.deptId
        });
        message.success('成员已创建');
      }
      setMemberModal(null);
      memberForm.resetFields();
      refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(member: MemberView, checked: boolean) {
    const status: MemberStatus = checked ? 'ACTIVE' : 'DISABLED';
    setStatusSaving((previous) => ({ ...previous, [member.id]: true }));
    try {
      await api.updateMember(member.id, { status });
      message.success(checked ? '成员已启用' : '成员已停用');
      refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setStatusSaving((previous) => ({ ...previous, [member.id]: false }));
    }
  }

  async function batchUpdate(status: MemberStatus) {
    if (selectedRowKeys.length === 0) return;
    const ids = [...selectedRowKeys];
    setSaving(true);
    let failed = 0;
    for (const id of ids) {
      try {
        await api.updateMember(id, { status });
      } catch {
        failed += 1;
      }
    }
    setSaving(false);
    setSelectedRowKeys([]);
    if (failed === 0) {
      message.success(`已${status === 'ACTIVE' ? '启用' : '停用'} ${ids.length} 人`);
    } else {
      message.error(`${failed} 人更新失败，其余已更新`);
    }
    refresh();
  }

  const columns: ColumnsType<MemberView> = [
    {
      title: '姓名',
      dataIndex: 'displayName',
      render: (value: string) => (
        <Space size={8}>
          <Avatar
            size={24}
            style={{
              background: tokens.colorPrimaryBg,
              color: tokens.colorPrimary,
              fontSize: tokens.fontSizeSm
            }}
          >
            {value?.charAt(0) ?? '—'}
          </Avatar>
          <Typography.Text>{value}</Typography.Text>
        </Space>
      )
    },
    {
      title: '账号',
      dataIndex: 'username',
      render: (value: string) => (
        <Typography.Text type="secondary">{value}</Typography.Text>
      )
    },
    {
      title: '部门',
      dataIndex: 'deptName',
      render: (value: string | null) =>
        value ?? <Typography.Text type="secondary">未分配</Typography.Text>
    },
    {
      title: '角色',
      dataIndex: 'roles',
      render: (roles: string[]) =>
        roles?.length ? (
          <Space size={4} wrap>
            {roles.map((role) => (
              <Tag key={role} color="blue">
                {role}
              </Tag>
            ))}
          </Space>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        )
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 130,
      render: (value: MemberStatus, member) => (
        <Space size={8}>
          <Switch
            size="small"
            checked={value === 'ACTIVE'}
            loading={Boolean(statusSaving[member.id])}
            onChange={(checked) => toggleStatus(member, checked)}
          />
          <Typography.Text type={value === 'ACTIVE' ? undefined : 'secondary'}>
            {value === 'ACTIVE' ? '启用' : '停用'}
          </Typography.Text>
        </Space>
      )
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      render: (value: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-')
    },
    {
      title: '操作',
      width: 90,
      render: (_, member) => (
        <Button
          className="daos-row-actions"
          size="small"
          type="link"
          onClick={() => openEdit(member)}
        >
          编辑
        </Button>
      )
    }
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <ToolbarRow
        info={
          <Typography.Text type="secondary">
            {filteredMembers.length === members.length
              ? `共 ${members.length} 人`
              : `${filteredMembers.length} 人 / 共 ${members.length} 人`}
          </Typography.Text>
        }
        actions={
          <Space size={8} wrap>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="搜索姓名或账号"
              style={{ width: 200 }}
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
            />
            <Select
              allowClear
              style={{ width: 140 }}
              placeholder="全部部门"
              value={deptFilter}
              options={deptOptions}
              onChange={(value) => setDeptFilter(value)}
            />
            <Select
              allowClear
              style={{ width: 140 }}
              placeholder="全部角色"
              value={roleFilter}
              options={roleOptions}
              onChange={(value) => setRoleFilter(value)}
            />
            <Button type="primary" onClick={openCreate}>
              添加成员
            </Button>
          </Space>
        }
      />

      {selectedRowKeys.length > 0 ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            background: tokens.colorPrimaryBg,
            border: `1px solid ${tokens.colorPrimaryBorder}`,
            borderRadius: tokens.radiusSm
          }}
        >
          <Typography.Text strong>已选 {selectedRowKeys.length} 人</Typography.Text>
          <div style={{ flex: 1 }} />
          <Button size="small" loading={saving} onClick={() => batchUpdate('ACTIVE')}>
            批量启用
          </Button>
          <Button size="small" loading={saving} onClick={() => batchUpdate('DISABLED')}>
            批量停用
          </Button>
          <Button size="small" type="text" onClick={() => setSelectedRowKeys([])}>
            取消
          </Button>
        </div>
      ) : null}

      <Table
        rowKey="id"
        size="small"
        loading={loading}
        columns={columns}
        dataSource={filteredMembers}
        rowSelection={{
          selectedRowKeys,
          preserveSelectedRowKeys: true,
          onChange: (keys) => setSelectedRowKeys(keys.map(String))
        }}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        footer={() => (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Typography.Text type="secondary">
              共 {filteredMembers.length} 人
            </Typography.Text>
            <Divider type="vertical" style={{ margin: 0 }} />
            <Typography.Text type="secondary">含停用 {disabledCount} 人</Typography.Text>
          </div>
        )}
        locale={{
          emptyText: <EmptyState compact title="没有匹配的成员" description="试试调整关键字或筛选。" />
        }}
      />

      <ModalForm
        title={memberModal?.member ? '编辑成员' : '添加成员'}
        open={memberModal !== null}
        form={memberForm}
        onSubmit={submitMember}
        onCancel={() => setMemberModal(null)}
        confirmLoading={saving}
        width={480}
      >
        <Form.Item name="username" label="账号" rules={[requiredRule('请输入账号')]}>
          <Input
            placeholder="zhangsan"
            disabled={Boolean(memberModal?.member)}
            autoComplete="off"
          />
        </Form.Item>
        <Form.Item name="displayName" label="姓名" rules={[requiredRule('请输入姓名')]}>
          <Input placeholder="张三" maxLength={40} />
        </Form.Item>
        <Form.Item
          name="password"
          label={memberModal?.member ? '重置密码' : '初始密码'}
          extra={memberModal?.member ? '留空则不修改密码' : undefined}
          rules={[requiredRule('请输入初始密码', !memberModal?.member)]}
        >
          <Input.Password
            placeholder={memberModal?.member ? '留空则不修改' : '登录密码'}
            autoComplete="new-password"
          />
        </Form.Item>
        <Form.Item name="deptId" label="所属部门">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="选择部门"
            options={deptOptions}
          />
        </Form.Item>
        {memberModal?.member ? (
          <>
            <Form.Item name="status" label="状态" rules={[requiredRule('请选择状态')]}>
              <Select
                options={[
                  { value: 'ACTIVE', label: '启用' },
                  { value: 'DISABLED', label: '停用' }
                ]}
              />
            </Form.Item>
            <Form.Item label="角色">
              <Space size={4} wrap>
                {memberModal.member.roles?.length ? (
                  memberModal.member.roles.map((role) => (
                    <Tag key={role} color="blue">
                      {role}
                    </Tag>
                  ))
                ) : (
                  <Typography.Text type="secondary">未分配</Typography.Text>
                )}
              </Space>
              <Typography.Text
                type="secondary"
                style={{ display: 'block', fontSize: tokens.fontSizeSm, marginTop: 4 }}
              >
                角色在「权限与成员」中维护
              </Typography.Text>
            </Form.Item>
          </>
        ) : null}
      </ModalForm>
    </Space>
  );
}

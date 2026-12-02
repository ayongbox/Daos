import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Checkbox,
  Divider,
  Empty,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  codeRules,
  EmptyState,
  ModalForm,
  PageHeader,
  SectionHeader,
  SkeletonCard,
  tokens
} from '@daos/ui';
import {
  api,
  errorText,
  type MemberView,
  type PermissionField,
  type PermissionRule,
  type PermissionSnapshot,
  type PermissionTable
} from '../../api';

const ACTION_OPTIONS = [
  { value: 'create', label: '创建' },
  { value: 'read', label: '查看' },
  { value: 'update', label: '编辑' },
  { value: 'delete', label: '删除' },
  { value: 'import', label: '导入' },
  { value: 'export', label: '导出' },
  { value: 'bulk_update', label: '批量更新' },
  { value: 'share', label: '分享' }
];

const SCOPE_OPTIONS = [
  { value: 'ALL', label: 'ALL 全部数据' },
  { value: 'SELF', label: 'SELF 本人' },
  { value: 'DEPT', label: 'DEPT 本部门' },
  { value: 'CUSTOM', label: 'CUSTOM 自定义成员' }
];

interface RoleFormValues {
  code: string;
  name: string;
}

/** 应用权限：角色资源动作矩阵、行数据范围与字段权限。 */
export function AppPermissions({ appId, appName }: { appId: string; appName: string }) {
  const { message } = AntApp.useApp();
  const [snapshot, setSnapshot] = useState<PermissionSnapshot | null>(null);
  const [members, setMembers] = useState<MemberView[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [actions, setActions] = useState<string[]>([]);
  const [scopeType, setScopeType] = useState<string | null>(null);
  const [ownerFieldId, setOwnerFieldId] = useState<string | null>(null);
  const [deptFieldId, setDeptFieldId] = useState<string | null>(null);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [hiddenFieldIds, setHiddenFieldIds] = useState<string[]>([]);
  const [readonlyFieldIds, setReadonlyFieldIds] = useState<string[]>([]);
  const [roleOpen, setRoleOpen] = useState(false);
  const [roleSaving, setRoleSaving] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [roleForm] = Form.useForm<RoleFormValues>();

  const role = snapshot?.roles.find((item) => item.id === selectedRoleId) ?? null;
  const table = snapshot?.tables.find((item) => item.code === selectedTable) ?? null;
  const rule = useMemo(
    () =>
      snapshot?.rules.find(
        (item) => item.roleId === selectedRoleId && item.tableCode === selectedTable
      ) ?? null,
    [snapshot, selectedRoleId, selectedTable]
  );

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function applyRule(next: PermissionRule | null) {
    setActions(next?.actions ?? []);
    setScopeType(next?.scopeType ?? null);
    setOwnerFieldId(next?.ownerFieldId ?? null);
    setDeptFieldId(next?.deptFieldId ?? null);
    setUserIds(next?.userIds ?? []);
    setHiddenFieldIds(next?.hiddenFieldIds ?? []);
    setReadonlyFieldIds(next?.readonlyFieldIds ?? []);
  }

  function loadSnapshot(preferredRoleId?: string, preferredTable?: string) {
    setLoading(true);
    return api
      .permissionSnapshot(appId)
      .then((next) => {
        setSnapshot(next);
        setSelectedRoleId((current) => {
          const wanted = preferredRoleId ?? current;
          return next.roles.some((item) => item.id === wanted)
            ? wanted!
            : (next.roles[0]?.id ?? null);
        });
        setSelectedTable((current) => {
          const wanted = preferredTable ?? current;
          return next.tables.some((item) => item.code === wanted)
            ? wanted!
            : (next.tables[0]?.code ?? null);
        });
      })
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    setSelectedRoleId(null);
    setSelectedTable(null);
    setSnapshot(null);
    loadSnapshot();
    api.listMembers().then(setMembers).catch(() => setMembers([]));
    // appId 变化时重新加载权限快照。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId]);

  useEffect(() => {
    applyRule(rule);
    // 切换角色/表或保存后，用持久化规则回填编辑器。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rule]);

  async function saveRule() {
    if (!role || !table) return;
    setSaving(true);
    try {
      const next = await api.saveRoleRule(appId, role.id, table.code, {
        actions,
        scopeType,
        ownerFieldId: scopeType === 'SELF' || scopeType === 'CUSTOM' ? ownerFieldId : null,
        deptFieldId: scopeType === 'DEPT' ? deptFieldId : null,
        userIds: scopeType === 'CUSTOM' ? userIds : [],
        hiddenFieldIds,
        readonlyFieldIds
      });
      setSnapshot(next);
      if (scopeType === 'ALL') {
        message.warning('已保存；ALL 视为未按数据范围过滤，发布阻断仍保留');
      } else if (snapshot && snapshot.blockers.length > 0 && next.blockers.length === 0) {
        message.success('已配置数据范围，发布阻断已解除');
      } else {
        message.success('权限已保存');
      }
    } catch (cause) {
      showError(cause);
    } finally {
      setSaving(false);
    }
  }

  async function createRole(values: RoleFormValues) {
    setRoleSaving(true);
    try {
      const created = await api.createAppRole(appId, {
        code: values.code.trim(),
        name: values.name.trim()
      });
      message.success('角色已创建');
      setRoleOpen(false);
      roleForm.resetFields();
      await loadSnapshot(created.id);
    } catch (cause) {
      showError(cause);
    } finally {
      setRoleSaving(false);
    }
  }

  async function saveMembers() {
    if (!role) return;
    setMemberSaving(true);
    try {
      const next = await api.setRoleMembers(appId, role.id, memberIds);
      setSnapshot(next);
      message.success('角色成员已更新');
      setMemberOpen(false);
    } catch (cause) {
      showError(cause);
    } finally {
      setMemberSaving(false);
    }
  }

  function toggleId(list: string[], id: string, checked: boolean) {
    if (checked) {
      return list.includes(id) ? list : [...list, id];
    }
    return list.filter((item) => item !== id);
  }

  function fieldOptions() {
    return (table?.fields ?? []).map((field) => ({
      value: field.id,
      label: `${field.label} · ${field.code}`
    }));
  }

  function fieldLabel(fieldId: string | null) {
    return table?.fields.find((field) => field.id === fieldId)?.label ?? fieldId ?? '';
  }

  function previewCondition() {
    const base = 'tenant_id = 当前租户';
    switch (scopeType) {
      case 'SELF':
        return `${base} AND ${fieldLabel(ownerFieldId)} = 当前用户`;
      case 'DEPT':
        return `${base} AND ${fieldLabel(deptFieldId)} IN 当前部门`;
      case 'CUSTOM':
        return `${base} AND ${fieldLabel(ownerFieldId)} IN 已选 ${userIds.length} 名成员`;
      case 'ALL':
        return `${base}（未按数据范围过滤）`;
      default:
        return `${base}（尚未设置数据范围）`;
    }
  }

  const fieldColumns: ColumnsType<PermissionField> = [
    {
      title: '字段',
      dataIndex: 'label',
      render: (_, field) => (
        <Space size={8}>
          <span>{field.label}</span>
          <Typography.Text type="secondary" className="mono" style={{ fontSize: tokens.fontSizeSm }}>
            {field.code}
          </Typography.Text>
        </Space>
      )
    },
    {
      title: '可见',
      width: 90,
      align: 'center',
      render: (_, field) => (
        <Switch
          size="small"
          checked={!hiddenFieldIds.includes(field.id)}
          onChange={(checked) =>
            setHiddenFieldIds((current) => toggleId(current, field.id, !checked))
          }
        />
      )
    },
    {
      title: '可编辑',
      width: 90,
      align: 'center',
      render: (_, field) => (
        <Switch
          size="small"
          checked={!hiddenFieldIds.includes(field.id) && !readonlyFieldIds.includes(field.id)}
          disabled={hiddenFieldIds.includes(field.id)}
          onChange={(checked) =>
            setReadonlyFieldIds((current) => toggleId(current, field.id, !checked))
          }
        />
      )
    }
  ];

  const memberOptions = members.map((member) => ({
    value: member.id,
    label: `${member.displayName} · ${member.username}`
  }));

  const blockers = snapshot?.blockers ?? [];

  if (loading && !snapshot) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <PageHeader title="权限与成员" description={`${appName} · 角色与数据范围`} />
        <SkeletonCard rows={6} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <PageHeader
        title="权限与成员"
        description={`${appName} · 角色 → 资源动作矩阵、行数据范围与字段权限`}
        extra={
          <Button type="primary" onClick={() => setRoleOpen(true)}>
            新建角色
          </Button>
        }
      />

      {blockers.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={`${blockers.length} 项发布阻断源自此处：行权限未设数据范围`}
          description={`${blockers.map((item) => item.roleName).join('、')} 仍按全部数据过滤，请在右侧选择 SELF / DEPT / CUSTOM 并保存。`}
        />
      ) : null}

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', minWidth: 0 }}>
        <Card
          size="small"
          title={
            <Space size={8}>
              <span>角色</span>
              <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
                {snapshot?.roles.length ?? 0} 个
              </Typography.Text>
            </Space>
          }
          style={{ width: 300, flex: '0 0 300px' }}
        >
          {(snapshot?.roles.length ?? 0) === 0 ? (
            <EmptyState
              compact
              title="还没有应用角色"
              description="创建角色后即可配置资源动作与数据范围。"
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {snapshot?.roles.map((item) => {
                const active = item.id === selectedRoleId;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedRoleId(item.id)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: tokens.radiusSm,
                      cursor: 'pointer',
                      background: active ? tokens.colorPrimaryBg : undefined,
                      color: active ? tokens.colorPrimary : tokens.colorTextPrimary
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 500 }}>{item.name}</span>
                      <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                        {item.memberCount} 人
                      </Typography.Text>
                      <Button
                        size="small"
                        type="link"
                        style={{ marginLeft: 'auto', padding: 0 }}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedRoleId(item.id);
                          setMemberIds(item.memberIds);
                          setMemberOpen(true);
                        }}
                      >
                        成员
                      </Button>
                    </div>
                    <Typography.Text
                      type="secondary"
                      className="mono"
                      style={{ fontSize: tokens.fontSizeSm }}
                    >
                      {item.code}
                    </Typography.Text>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card
          size="small"
          style={{ flex: 1, minWidth: 0 }}
          title={role ? `配置 · ${role.name}` : '配置'}
        >
          {!role || !table ? (
            <Empty description="选择左侧角色后开始配置" />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <Typography.Text className="mono" type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                subject: ROLE / {role.code} · resource: TABLE:{snapshot?.appCode}:{table.code}
              </Typography.Text>

              <Space size={12} style={{ marginTop: 12 }} wrap>
                <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
                  资源表
                </span>
                <Select
                  style={{ width: 260 }}
                  value={selectedTable ?? undefined}
                  options={(snapshot?.tables ?? []).map((item: PermissionTable) => ({
                    value: item.code,
                    label: `${item.name} · ${item.code}`
                  }))}
                  onChange={(value) => setSelectedTable(value)}
                />
              </Space>

              <SectionHeader title="资源动作" count={actions.length} countText={`已选 ${actions.length}`} />
              <Checkbox.Group
                options={ACTION_OPTIONS}
                value={actions}
                onChange={(values) => setActions(values as string[])}
              />

              <SectionHeader title="行权限" />
              <Radio.Group
                value={scopeType ?? undefined}
                onChange={(event) => setScopeType(event.target.value as string)}
              >
                <Space direction="vertical" size={4}>
                  {SCOPE_OPTIONS.map((option) => (
                    <Radio key={option.value} value={option.value}>
                      {option.label}
                    </Radio>
                  ))}
                </Space>
              </Radio.Group>

              {scopeType === 'SELF' || scopeType === 'CUSTOM' ? (
                <Space size={12} style={{ marginTop: 8 }} wrap>
                  <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
                    负责人字段
                  </span>
                  <Select
                    style={{ width: 260 }}
                    placeholder="选择用户字段"
                    value={ownerFieldId ?? undefined}
                    options={fieldOptions()}
                    onChange={(value) => setOwnerFieldId(value)}
                  />
                </Space>
              ) : null}

              {scopeType === 'DEPT' ? (
                <Space size={12} style={{ marginTop: 8 }} wrap>
                  <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
                    部门字段
                  </span>
                  <Select
                    style={{ width: 260 }}
                    placeholder="选择部门字段"
                    value={deptFieldId ?? undefined}
                    options={fieldOptions()}
                    onChange={(value) => setDeptFieldId(value)}
                  />
                </Space>
              ) : null}

              {scopeType === 'CUSTOM' ? (
                <Space size={12} style={{ marginTop: 8 }} wrap>
                  <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
                    可见成员
                  </span>
                  <Select
                    mode="multiple"
                    style={{ minWidth: 320 }}
                    placeholder="选择成员"
                    value={userIds}
                    options={memberOptions}
                    onChange={(values) => setUserIds(values)}
                  />
                </Space>
              ) : null}

              <div
                className="mono"
                style={{
                  marginTop: 12,
                  padding: '8px 12px',
                  background: tokens.colorFillTertiary,
                  borderRadius: tokens.radiusSm,
                  fontSize: tokens.fontSizeSm,
                  color: tokens.colorTextSecondary
                }}
              >
                {previewCondition()}
              </div>

              <SectionHeader title="字段权限" count={table.fields.length} />
              <Table
                rowKey="id"
                size="small"
                pagination={false}
                columns={fieldColumns}
                dataSource={table.fields}
              />

              <Divider style={{ margin: '16px 0 12px' }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                  行取并集、字段取最严；hidden 优先于 readonly。
                </Typography.Text>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                  <Button onClick={() => applyRule(rule)}>重置</Button>
                  <Button type="primary" loading={saving} onClick={saveRule}>
                    保存配置
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      <ModalForm
        title="新建角色"
        open={roleOpen}
        form={roleForm}
        confirmLoading={roleSaving}
        onCancel={() => setRoleOpen(false)}
        onSubmit={createRole}
        width={420}
      >
        <Form.Item name="code" label="角色编码" rules={codeRules('请输入角色编码')}>
          <Input placeholder="purchaser" />
        </Form.Item>
        <Form.Item name="name" label="角色名称" rules={[{ required: true, message: '请输入角色名称' }]}>
          <Input placeholder="采购员" />
        </Form.Item>
      </ModalForm>

      <Modal
        title={role ? `角色成员 · ${role.name}` : '角色成员'}
        open={memberOpen}
        onCancel={() => setMemberOpen(false)}
        onOk={saveMembers}
        confirmLoading={memberSaving}
        okText="保存"
        width={460}
        destroyOnHidden
      >
        <Typography.Text type="secondary">
          勾选属于该角色的组织成员。成员可同时持有多个角色。
        </Typography.Text>
        <div style={{ maxHeight: 320, overflowY: 'auto', marginTop: 12 }}>
          <Checkbox.Group
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            value={memberIds}
            onChange={(values) => setMemberIds(values as string[])}
          >
            {members.map((member) => (
              <Checkbox key={member.id} value={member.id}>
                <Space size={6}>
                  <span>{member.displayName}</span>
                  <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                    {member.username}
                  </Typography.Text>
                  {member.status !== 'ACTIVE' ? <Tag>停用</Tag> : null}
                </Space>
              </Checkbox>
            ))}
          </Checkbox.Group>
        </div>
      </Modal>
    </div>
  );
}

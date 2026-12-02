import { useEffect, useMemo, useState } from 'react';
import {
  App as AntApp,
  Avatar,
  Button,
  Card,
  Dropdown,
  Form,
  Input,
  Space,
  Table,
  Tag,
  Tree,
  Typography
} from 'antd';
import type { DataNode } from 'antd/es/tree';
import type { ColumnsType } from 'antd/es/table';
import { EmptyState, ModalForm, SkeletonCard, requiredRule, tokens } from '@daos/ui';
import { api, errorText, type DepartmentView, type MemberView } from '../api';

interface DeptFormValues {
  code: string;
  name: string;
}

type DeptModalState = { mode: 'create'; parentId?: string } | null;

/** 组织管理：部门树 + 部门详情 + 成员清单，支持行内重命名。 */
export function AdminDepartments() {
  const { message, modal } = AntApp.useApp();
  const [departments, setDepartments] = useState<DepartmentView[]>([]);
  const [members, setMembers] = useState<MemberView[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [deptModal, setDeptModal] = useState<DeptModalState>(null);
  const [deptForm] = Form.useForm<DeptFormValues>();

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function refresh() {
    setLoading(true);
    Promise.all([api.listDepartments(), api.listMembers()])
      .then(([list, memberList]) => {
        const active = list.filter((dept) => !dept.deleted);
        setDepartments(list);
        setMembers(memberList);
        setExpandedKeys(active.map((dept) => dept.id));
        setSelectedId((current) => {
          if (current && active.some((dept) => dept.id === current)) return current;
          const roots = active.filter(
            (dept) => !dept.parentId || !active.some((item) => item.id === dept.parentId)
          );
          return roots[0]?.id ?? null;
        });
      })
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
  }, []);

  const activeDepartments = useMemo(
    () =>
      departments
        .filter((dept) => !dept.deleted)
        .sort((left, right) => left.sortOrder - right.sortOrder),
    [departments]
  );
  const activeIds = useMemo(
    () => new Set(activeDepartments.map((dept) => dept.id)),
    [activeDepartments]
  );
  const deptById = useMemo(
    () => new Map(activeDepartments.map((dept) => [dept.id, dept])),
    [activeDepartments]
  );

  const childrenOf = useMemo(() => {
    const map = new Map<string | null, DepartmentView[]>();
    for (const dept of activeDepartments) {
      const parentKey = dept.parentId && activeIds.has(dept.parentId) ? dept.parentId : null;
      const bucket = map.get(parentKey) ?? [];
      bucket.push(dept);
      map.set(parentKey, bucket);
    }
    return map;
  }, [activeDepartments, activeIds]);

  const activeMembers = useMemo(
    () =>
      members
        .filter((member) => !member.deptId || activeIds.has(member.deptId))
        .slice()
        .sort((left, right) => left.displayName.localeCompare(right.displayName)),
    [members, activeIds]
  );

  const directCountByDept = useMemo(() => {
    const map = new Map<string, number>();
    for (const member of activeMembers) {
      if (!member.deptId) continue;
      map.set(member.deptId, (map.get(member.deptId) ?? 0) + 1);
    }
    return map;
  }, [activeMembers]);

  const subtreeIds = useMemo(() => {
    const map = new Map<string, Set<string>>();
    function collect(id: string): Set<string> {
      const cached = map.get(id);
      if (cached) return cached;
      const result = new Set<string>([id]);
      for (const child of childrenOf.get(id) ?? []) {
        for (const childId of collect(child.id)) {
          result.add(childId);
        }
      }
      map.set(id, result);
      return result;
    }
    for (const dept of activeDepartments) collect(dept.id);
    return map;
  }, [activeDepartments, childrenOf]);

  function countOf(id: string) {
    const ids = subtreeIds.get(id) ?? new Set([id]);
    let total = 0;
    for (const deptId of ids) {
      total += directCountByDept.get(deptId) ?? 0;
    }
    return total;
  }

  function buildTree(parentId: string | null): DataNode[] {
    return (childrenOf.get(parentId) ?? []).map((dept) => ({
      key: dept.id,
      title: dept.name,
      children: buildTree(dept.id)
    }));
  }
  const treeData = buildTree(null);

  function startRename(dept: DepartmentView) {
    setEditingId(dept.id);
    setEditingName(dept.name);
  }

  async function commitRename(dept: DepartmentView) {
    if (editingId !== dept.id) return;
    const nextName = editingName.trim();
    setEditingId(null);
    if (!nextName || nextName === dept.name) return;
    try {
      await api.updateDepartment(dept.id, { name: nextName });
      message.success('部门已重命名');
      refresh();
    } catch (cause) {
      showError(cause);
    }
  }

  function openCreate(parentId?: string) {
    deptForm.resetFields();
    setDeptModal({ mode: 'create', parentId });
  }

  async function submitDept(values: DeptFormValues) {
    if (!deptModal) return;
    setSaving(true);
    try {
      await api.createDepartment({
        parentId: deptModal.parentId,
        code: values.code.trim(),
        name: values.name.trim()
      });
      message.success('部门已创建');
      setDeptModal(null);
      deptForm.resetFields();
      refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(dept: DepartmentView) {
    modal.confirm({
      title: `删除部门「${dept.name}」？`,
      content: '存在子部门时需要先移动或删除子部门',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.deleteDepartment(dept.id);
          message.success('部门已删除');
          refresh();
        } catch (cause) {
          showError(cause);
        }
      }
    });
  }

  const selectedDept = selectedId ? deptById.get(selectedId) ?? null : null;
  const selectedMemberIds = selectedDept ? subtreeIds.get(selectedDept.id) ?? new Set([selectedDept.id]) : new Set<string>();
  const selectedMembers = activeMembers.filter(
    (member) => member.deptId && selectedMemberIds.has(member.deptId)
  );
  const selectedDisabled = selectedMembers.filter(
    (member) => member.status === 'DISABLED'
  ).length;
  const parentDept = selectedDept?.parentId ? deptById.get(selectedDept.parentId) : undefined;

  const memberColumns: ColumnsType<MemberView> = [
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
      width: 90,
      render: (value: string) =>
        value === 'ACTIVE' ? (
          <Tag color="green">启用</Tag>
        ) : (
          <Tag>停用</Tag>
        )
    }
  ];

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', minWidth: 0 }}>
      <Card
        size="small"
        title="组织架构"
        style={{ width: 260, flex: '0 0 260px' }}
        extra={
          <Button size="small" type="primary" onClick={() => openCreate()}>
            新建部门
          </Button>
        }
        styles={{ body: { padding: activeDepartments.length === 0 ? 24 : '8px 8px' } }}
      >
        {loading ? (
          <SkeletonCard rows={4} />
        ) : activeDepartments.length === 0 ? (
          <EmptyState compact title="还没有部门" description="先创建一个部门。" />
        ) : (
          <Tree
            showLine
            blockNode
            selectedKeys={selectedId ? [selectedId] : []}
            expandedKeys={expandedKeys}
            onExpand={(keys) => setExpandedKeys(keys.map(String))}
            onSelect={(keys) => {
              const key = keys[0];
              if (key) setSelectedId(String(key));
            }}
            treeData={treeData}
            titleRender={(node) => {
              const dept = deptById.get(String(node.key));
              if (!dept) return null;
              if (editingId === dept.id) {
                return (
                  <Input
                    size="small"
                    autoFocus
                    value={editingName}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setEditingName(event.target.value)}
                    onPressEnter={() => commitRename(dept)}
                    onBlur={() => commitRename(dept)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') {
                        event.stopPropagation();
                        setEditingId(null);
                      }
                    }}
                  />
                );
              }
              return (
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 4 }}
                  onClick={() => setSelectedId(dept.id)}
                >
                  <Typography.Text ellipsis style={{ flex: 1, minWidth: 0 }}>
                    {dept.name}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                    {countOf(dept.id)} 人
                  </Typography.Text>
                  <Dropdown
                    trigger={['click']}
                    menu={{
                      items: [
                        { key: 'add', label: '新建子部门' },
                        { key: 'rename', label: '重命名' },
                        { key: 'delete', label: '删除', danger: true }
                      ],
                      onClick: ({ key, domEvent }) => {
                        domEvent.stopPropagation();
                        if (key === 'add') openCreate(dept.id);
                        if (key === 'rename') startRename(dept);
                        if (key === 'delete') confirmDelete(dept);
                      }
                    }}
                  >
                    <Button type="text" size="small">
                      ···
                    </Button>
                  </Dropdown>
                </div>
              );
            }}
          />
        )}
      </Card>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {!selectedDept ? (
          <Card size="small">
            <EmptyState title="选择左侧部门查看详情" />
          </Card>
        ) : (
          <>
            <Card size="small" title="部门详情">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
                <div>
                  <Typography.Text type="secondary">名称</Typography.Text>
                  <div>
                    <Typography.Text strong>{selectedDept.name}</Typography.Text>
                  </div>
                </div>
                <div>
                  <Typography.Text type="secondary">负责人</Typography.Text>
                  <div>
                    <Typography.Text type="secondary">—</Typography.Text>
                  </div>
                </div>
                <div>
                  <Typography.Text type="secondary">人数</Typography.Text>
                  <div>
                    <Typography.Text>{countOf(selectedDept.id)} 人</Typography.Text>
                  </div>
                </div>
                <div>
                  <Typography.Text type="secondary">上级</Typography.Text>
                  <div>
                    <Typography.Text type="secondary">
                      {parentDept?.name ?? '—'}
                    </Typography.Text>
                  </div>
                </div>
              </div>
            </Card>

            <Card
              size="small"
              title={
                <Space size={8}>
                  <span>成员清单</span>
                  <Typography.Text type="secondary" style={{ fontWeight: 400 }}>
                    {selectedMembers.length} 人
                  </Typography.Text>
                </Space>
              }
            >
              <Table
                rowKey="id"
                size="small"
                pagination={false}
                columns={memberColumns}
                dataSource={selectedMembers}
                locale={{
                  emptyText: <EmptyState compact title="该部门暂无成员" />
                }}
                footer={() => (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Typography.Text type="secondary">
                      共 {selectedMembers.length} 人
                    </Typography.Text>
                    <Typography.Text type="secondary">
                      含停用 {selectedDisabled} 人
                    </Typography.Text>
                  </div>
                )}
              />
            </Card>
          </>
        )}
      </div>

      <ModalForm
        title={deptModal?.parentId ? '新建子部门' : '新建部门'}
        open={deptModal !== null}
        form={deptForm}
        onSubmit={submitDept}
        onCancel={() => setDeptModal(null)}
        confirmLoading={saving}
        width={420}
      >
        <Form.Item name="code" label="部门编码" rules={[requiredRule('请输入部门编码')]}>
          <Input placeholder="sales" />
        </Form.Item>
        <Form.Item name="name" label="部门名称" rules={[requiredRule('请输入部门名称')]}>
          <Input placeholder="销售部" maxLength={40} />
        </Form.Item>
      </ModalForm>
    </div>
  );
}

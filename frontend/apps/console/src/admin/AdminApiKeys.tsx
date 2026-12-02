import { useEffect, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EmptyState,
  ModalForm,
  PageHeader,
  SkeletonCard,
  StatusTag,
  ToolbarRow,
  tokens
} from '@daos/ui';
import { api, errorText, type ApiKeyView } from '../api';

const SCOPE_OPTIONS = [
  { value: 'records:read', label: 'records:read · 记录读取' },
  { value: 'records:write', label: 'records:write · 记录写入' },
  { value: 'views:read', label: 'views:read · 视图读取' },
  { value: 'metadata:read', label: 'metadata:read · 元数据读取' }
];

const SCOPE_LABELS: Record<string, string> = Object.fromEntries(
  SCOPE_OPTIONS.map((item) => [item.value, item.label.split(' · ')[1]!])
);

interface ApiKeyFormValues {
  name: string;
  scopes: string[];
}

/** 开放 API：密钥创建、轮换与吊销。 */
export function AdminApiKeys() {
  const { message } = AntApp.useApp();
  const [keys, setKeys] = useState<ApiKeyView[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ title: string; value: string } | null>(null);
  const [form] = Form.useForm<ApiKeyFormValues>();

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function refresh() {
    setLoading(true);
    return api
      .listApiKeys()
      .then(setKeys)
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
    // 平台级密钥列表。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function openCreate() {
    form.resetFields();
    form.setFieldsValue({ scopes: ['records:read'] });
    setCreateOpen(true);
  }

  async function create(values: ApiKeyFormValues) {
    setCreating(true);
    try {
      const response = await api.createApiKey({
        name: values.name.trim(),
        scopes: values.scopes
      });
      setCreateOpen(false);
      setSecret({ title: `密钥 · ${response.key.name}`, value: response.secret });
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setCreating(false);
    }
  }

  async function rotate(key: ApiKeyView) {
    setBusyId(key.id);
    try {
      const response = await api.rotateApiKey(key.id);
      setSecret({ title: `已轮换 · ${key.name}`, value: response.secret });
      message.success('旧密钥已立即作废');
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setBusyId(null);
    }
  }

  async function revoke(key: ApiKeyView) {
    setBusyId(key.id);
    try {
      await api.revokeApiKey(key.id);
      message.success('密钥已吊销');
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setBusyId(null);
    }
  }

  const enabledCount = keys.filter((key) => !key.revokedAt && key.enabled).length;
  const revokedCount = keys.filter((key) => key.revokedAt).length;

  const columns: ColumnsType<ApiKeyView> = [
    {
      title: '名称',
      dataIndex: 'name',
      width: 200,
      render: (_, key) => (
        <Space direction="vertical" size={0}>
          <span style={{ fontWeight: 500 }}>{key.name}</span>
          <Typography.Text className="mono" type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
            {key.prefix}…
          </Typography.Text>
        </Space>
      )
    },
    {
      title: '权限范围',
      dataIndex: 'scopes',
      render: (_, key) => (
        <Space size={4} wrap>
          {key.scopes.map((scope) => (
            <Tag key={scope}>{SCOPE_LABELS[scope] ?? scope}</Tag>
          ))}
        </Space>
      )
    },
    {
      title: '创建人',
      dataIndex: 'createdByName',
      width: 160,
      render: (_, key) => (
        <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
          {key.createdByName || key.createdBy}
        </Typography.Text>
      )
    },
    {
      title: '最近使用',
      width: 170,
      render: (_, key) =>
        key.lastUsedAt ? (
          <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
            {key.lastUsedAt}
          </Typography.Text>
        ) : (
          <Typography.Text type="secondary">从未使用</Typography.Text>
        )
    },
    {
      title: '状态',
      width: 90,
      render: (_, key) =>
        key.revokedAt ? (
          <StatusTag tone="neutral" dot>
            已吊销
          </StatusTag>
        ) : (
          <StatusTag tone="success" dot>
            启用
          </StatusTag>
        )
    },
    {
      title: '操作',
      width: 140,
      render: (_, key) => (
        <Space size={4}>
          <Button
            className="daos-row-actions"
            size="small"
            type="link"
            disabled={Boolean(key.revokedAt)}
            loading={busyId === key.id}
            onClick={() => rotate(key)}
          >
            轮换
          </Button>
          <Popconfirm
            title="吊销该密钥？"
            description="吊销后立即失效，且不可恢复。"
            okText="吊销"
            okButtonProps={{ danger: true }}
            disabled={Boolean(key.revokedAt)}
            onConfirm={() => revoke(key)}
          >
            <Button
              className="daos-row-actions"
              size="small"
              type="link"
              danger
              disabled={Boolean(key.revokedAt)}
            >
              吊销
            </Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <PageHeader
        title="开放 API"
        description="面向系统集成：/api/* 走登录会话，/openapi/* 走密钥认证。"
        extra={
          <Button type="primary" onClick={openCreate}>
            新建密钥
          </Button>
        }
      />

      <Alert
        type="info"
        showIcon
        message="/api/* 会话认证 · /openapi/* 密钥认证 · 速率限制 600/min"
        description="超过速率限制返回 429。密钥仅在创建或轮换时显示一次，丢失请轮换，旧密钥即刻作废。"
      />

      <Card size="small">
        <ToolbarRow
          info={
            <Typography.Text type="secondary">
              共 {keys.length} 个密钥 · 启用 {enabledCount} · 已吊销 {revokedCount}
            </Typography.Text>
          }
          actions={
            <Button onClick={openCreate}>新建密钥</Button>
          }
        />
        <div style={{ marginTop: 12 }}>
          {loading && keys.length === 0 ? (
            <SkeletonCard rows={4} />
          ) : keys.length === 0 ? (
            <EmptyState
              title="还没有开放 API 密钥"
              description="创建密钥后，外部系统可用它在 /openapi/* 下访问本租户数据。"
              action={
                <Button type="primary" onClick={openCreate}>
                  新建密钥
                </Button>
              }
            />
          ) : (
            <Table rowKey="id" size="small" pagination={false} columns={columns} dataSource={keys} />
          )}
        </div>
      </Card>

      <ModalForm
        title="新建开放 API 密钥"
        open={createOpen}
        form={form}
        confirmLoading={creating}
        onCancel={() => setCreateOpen(false)}
        onSubmit={create}
        okText="创建密钥"
        width={520}
      >
        <Form.Item
          name="name"
          label="名称"
          rules={[{ required: true, message: '请输入密钥名称' }]}
        >
          <Input placeholder="数据同步服务" />
        </Form.Item>
        <Form.Item
          name="scopes"
          label="权限范围"
          rules={[{ required: true, message: '至少选择一个权限范围' }]}
        >
          <Select mode="multiple" options={SCOPE_OPTIONS} placeholder="选择权限范围" />
        </Form.Item>
      </ModalForm>

      <Modal
        title={secret?.title ?? '密钥'}
        open={Boolean(secret)}
        onCancel={() => setSecret(null)}
        onOk={() => setSecret(null)}
        okText="我已保存"
        cancelButtonProps={{ style: { display: 'none' } }}
        width={560}
        destroyOnHidden
      >
        <Alert
          type="warning"
          showIcon
          message="密钥只显示一次，离开后不可再查看"
          style={{ marginBottom: 12 }}
        />
        <Typography.Paragraph
          className="mono"
          copyable={{ text: secret?.value }}
          style={{
            margin: 0,
            padding: 12,
            borderRadius: tokens.radiusSm,
            background: tokens.colorDockBg,
            color: tokens.colorDockText,
            wordBreak: 'break-all'
          }}
        >
          {secret?.value}
        </Typography.Paragraph>
      </Modal>
    </div>
  );
}

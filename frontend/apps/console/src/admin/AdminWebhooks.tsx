import { useEffect, useState } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EmptyState,
  ModalForm,
  PageHeader,
  SectionHeader,
  SkeletonCard,
  StatusTag,
  ToolbarRow,
  tokens
} from '@daos/ui';
import {
  api,
  errorText,
  type WebhookDeliveryView,
  type WebhookSubscriptionView
} from '../api';

const EVENT_OPTIONS = [
  { value: 'app.released', label: '应用已发布' },
  { value: 'flow.instance.ended', label: '流程实例结束' },
  { value: 'record.changed', label: '记录变更' }
];

const EVENT_LABELS: Record<string, string> = Object.fromEntries(
  EVENT_OPTIONS.map((item) => [item.value, item.label])
);

interface WebhookFormValues {
  eventTypes: string[];
  targetUrl: string;
  secret?: string;
}

function latestDelivery(subscription: WebhookSubscriptionView): WebhookDeliveryView | null {
  return subscription.deliveries.length === 0
    ? null
    : subscription.deliveries[subscription.deliveries.length - 1]!;
}

function deliveryTone(status: string) {
  if (status === 'SUCCESS') return 'success' as const;
  if (status === 'DEAD') return 'error' as const;
  return 'warning' as const;
}

function deliveryLabel(status: string) {
  if (status === 'SUCCESS') return '成功';
  if (status === 'DEAD') return '死信';
  return '失败';
}

/** 应用 Webhook：订阅、测试投递与死信重试。 */
export function AdminWebhooks({ appId, appName }: { appId: string; appName: string }) {
  const { message } = AntApp.useApp();
  const [subscriptions, setSubscriptions] = useState<WebhookSubscriptionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [form] = Form.useForm<WebhookFormValues>();

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function refresh() {
    setLoading(true);
    return api
      .listWebhooks(appId)
      .then(setSubscriptions)
      .catch(showError)
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    refresh();
    // appId 变化时重新加载订阅。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appId]);

  function openCreate() {
    form.resetFields();
    form.setFieldsValue({ eventTypes: ['app.released'], secret: '' });
    setCreateOpen(true);
  }

  async function create(values: WebhookFormValues) {
    setCreating(true);
    try {
      const response = await api.createWebhook(appId, {
        eventTypes: values.eventTypes,
        targetUrl: values.targetUrl.trim(),
        secret: values.secret?.trim() || undefined
      });
      setCreateOpen(false);
      message.success('订阅已创建');
      Modal.info({
        title: '签名密钥（仅显示一次）',
        width: 520,
        content: (
          <Typography.Paragraph
            className="mono"
            copyable={{ text: response.secret }}
            style={{
              marginTop: 12,
              padding: 12,
              borderRadius: tokens.radiusSm,
              background: tokens.colorDockBg,
              color: tokens.colorDockText,
              wordBreak: 'break-all'
            }}
          >
            {response.secret}
          </Typography.Paragraph>
        )
      });
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setCreating(false);
    }
  }

  async function toggle(subscription: WebhookSubscriptionView, enabled: boolean) {
    setBusyId(subscription.id);
    try {
      await api.updateWebhook(appId, subscription.id, enabled);
      message.success(enabled ? '订阅已启用' : '订阅已停用');
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setBusyId(null);
    }
  }

  async function test(subscription: WebhookSubscriptionView) {
    setBusyId(subscription.id);
    try {
      const next = await api.testWebhook(appId, subscription.id);
      const delivery = latestDelivery(next);
      if (delivery?.status === 'SUCCESS') {
        message.success('测试投递成功');
      } else {
        message.warning(`测试投递失败：${delivery?.lastError ?? '未返回状态'}`);
      }
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: string) {
    try {
      await api.deleteWebhook(appId, id);
      message.success('订阅已删除');
      await refresh();
    } catch (cause) {
      showError(cause);
    }
  }

  async function retry(subscriptionId: string, deliveryId: string) {
    setBusyId(deliveryId);
    try {
      await api.retryWebhookDelivery(appId, subscriptionId, deliveryId);
      message.success('已重试投递');
      await refresh();
    } catch (cause) {
      showError(cause);
    } finally {
      setBusyId(null);
    }
  }

  function generateSecret() {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    form.setFieldValue(
      'secret',
      Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
    );
  }

  const enabledCount = subscriptions.filter((item) => item.enabled).length;
  const deadLetters = subscriptions.flatMap((subscription) =>
    subscription.deliveries
      .filter((delivery) => delivery.status === 'DEAD')
      .map((delivery) => ({ subscription, delivery }))
  );

  const columns: ColumnsType<WebhookSubscriptionView> = [
    {
      title: '事件类型',
      dataIndex: 'eventTypes',
      width: 260,
      render: (_, subscription) => (
        <Space size={4} wrap>
          {subscription.eventTypes.map((eventType) => (
            <Tag key={eventType}>{EVENT_LABELS[eventType] ?? eventType}</Tag>
          ))}
        </Space>
      )
    },
    {
      title: '目标 URL',
      dataIndex: 'targetUrl',
      ellipsis: true,
      render: (_, subscription) => (
        <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
          {subscription.targetUrl}
        </Typography.Text>
      )
    },
    {
      title: '状态',
      width: 90,
      render: (_, subscription) => (
        <Switch
          size="small"
          checked={subscription.enabled}
          loading={busyId === subscription.id}
          onChange={(checked) => toggle(subscription, checked)}
        />
      )
    },
    {
      title: '最近投递',
      width: 200,
      render: (_, subscription) => {
        const delivery = latestDelivery(subscription);
        if (!delivery) {
          return <Typography.Text type="secondary">尚未投递</Typography.Text>;
        }
        return (
          <Space size={6}>
            <StatusTag tone={deliveryTone(delivery.status)} dot>
              {deliveryLabel(delivery.status)}
            </StatusTag>
            <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
              {delivery.attempts} 次
            </Typography.Text>
            {delivery.status !== 'SUCCESS' ? (
              <Button
                className="daos-row-actions"
                size="small"
                type="link"
                loading={busyId === delivery.id}
                onClick={() => retry(subscription.id, delivery.id)}
              >
                重试
              </Button>
            ) : null}
          </Space>
        );
      }
    },
    {
      title: '操作',
      width: 150,
      render: (_, subscription) => (
        <Space size={4}>
          <Button
            className="daos-row-actions"
            size="small"
            type="link"
            loading={busyId === subscription.id}
            onClick={() => test(subscription)}
          >
            测试投递
          </Button>
          <Popconfirm
            title="删除该订阅？"
            description="删除后不再接收该事件，投递记录一并移除。"
            okText="删除"
            okButtonProps={{ danger: true }}
            onConfirm={() => remove(subscription.id)}
          >
            <Button className="daos-row-actions" size="small" type="link" danger>
              删除
            </Button>
          </Popconfirm>
        </Space>
      )
    }
  ];

  const deadLetterColumns: ColumnsType<{
    subscription: WebhookSubscriptionView;
    delivery: WebhookDeliveryView;
  }> = [
    {
      title: '事件类型',
      width: 160,
      render: (_, row) => EVENT_LABELS[row.delivery.eventType] ?? row.delivery.eventType
    },
    {
      title: '目标 URL',
      ellipsis: true,
      render: (_, row) => (
        <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
          {row.subscription.targetUrl}
        </Typography.Text>
      )
    },
    {
      title: '失败原因',
      ellipsis: true,
      render: (_, row) => row.delivery.lastError ?? '—'
    },
    {
      title: '时间',
      width: 180,
      render: (_, row) => (
        <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
          {row.delivery.occurredAt}
        </Typography.Text>
      )
    },
    {
      title: '操作',
      width: 90,
      render: (_, row) => (
        <Button
          className="daos-row-actions"
          size="small"
          type="link"
          loading={busyId === row.delivery.id}
          onClick={() => retry(row.subscription.id, row.delivery.id)}
        >
          重试
        </Button>
      )
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <PageHeader
        title="Webhook"
        description={`${appName} · 订阅本应用事件：应用已发布 / 流程实例结束 / 记录变更`}
      />

      <Card size="small">
        <ToolbarRow
          info={
            <Typography.Text type="secondary">
              共 {subscriptions.length} 条订阅 · 启用 {enabledCount} · 停用{' '}
              {subscriptions.length - enabledCount}
              <span style={{ marginLeft: 12 }}>重试 3 次 · 指数退避</span>
            </Typography.Text>
          }
          actions={
            <Button type="primary" onClick={openCreate}>
              新建订阅
            </Button>
          }
        />
        <div style={{ marginTop: 12 }}>
          {loading && subscriptions.length === 0 ? (
            <SkeletonCard rows={4} />
          ) : subscriptions.length === 0 ? (
            <EmptyState
              title="还没有 Webhook 订阅"
              description="订阅应用事件后，平台会把事件推送到目标 URL。"
              action={
                <Button type="primary" onClick={openCreate}>
                  新建订阅
                </Button>
              }
            />
          ) : (
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              columns={columns}
              dataSource={subscriptions}
            />
          )}
        </div>
      </Card>

      <Card size="small">
        <SectionHeader title="死信队列" count={deadLetters.length} countText={`${deadLetters.length} 条`} />
        {deadLetters.length === 0 ? (
          <Typography.Text type="secondary">暂无死信记录。</Typography.Text>
        ) : (
          <Table
            rowKey={(row) => row.delivery.id}
            size="small"
            pagination={false}
            dataSource={deadLetters}
            columns={deadLetterColumns}
          />
        )}
      </Card>

      <ModalForm
        title="新建 Webhook 订阅"
        open={createOpen}
        form={form}
        confirmLoading={creating}
        onCancel={() => setCreateOpen(false)}
        onSubmit={create}
        okText="创建订阅"
        width={560}
      >
        <Form.Item
          name="eventTypes"
          label="订阅事件"
          rules={[{ required: true, message: '至少选择一个事件' }]}
        >
          <Select mode="multiple" options={EVENT_OPTIONS} placeholder="选择事件类型" />
        </Form.Item>
        <Form.Item
          name="targetUrl"
          label="目标 URL"
          rules={[{ required: true, message: '请输入目标 URL' }]}
        >
          <Input placeholder="https://hooks.example.com/daos/release" />
        </Form.Item>
        <Form.Item name="secret" label="签名密钥">
          <Input
            placeholder="留空自动生成"
            addonAfter={
              <Button type="link" size="small" style={{ padding: 0 }} onClick={generateSecret}>
                生成
              </Button>
            }
          />
        </Form.Item>
        <Form.Item label="重试策略">
          <Input value="3 次 · 指数退避；仍失败则进入死信队列" disabled />
        </Form.Item>
      </ModalForm>
    </div>
  );
}

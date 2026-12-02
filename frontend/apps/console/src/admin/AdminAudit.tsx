import { useEffect, useState } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EmptyState,
  PageHeader,
  SkeletonCard,
  ToolbarRow,
  tokens
} from '@daos/ui';
import {
  api,
  errorText,
  type AuditEventView,
  type AuditQuery,
  type MemberView
} from '../api';

const ACTION_OPTIONS = [
  { value: 'LOGIN', label: '登录' },
  { value: 'LOGOUT', label: '登出' },
  { value: 'CREATE', label: '创建' },
  { value: 'READ', label: '读取' },
  { value: 'UPDATE', label: '更新' },
  { value: 'DELETE', label: '删除' },
  { value: 'PUBLISH', label: '发布' },
  { value: 'GRANT', label: '权限变更' },
  { value: 'EXPORT', label: '数据导出' }
];

const ACTION_LABELS: Record<string, string> = Object.fromEntries(
  ACTION_OPTIONS.map((item) => [item.value, item.label])
);

const TIME_OPTIONS = [
  { value: 'today', label: '今天' },
  { value: '7', label: '近 7 天' },
  { value: '30', label: '近 30 天' },
  { value: 'all', label: '全部' }
];

function formatTime(value: string): string {
  return value.replace('T', ' ').slice(0, 19);
}

function timeRange(range: string): { from?: string; to?: string } {
  if (range === 'all') return {};
  const now = new Date();
  if (range === 'today') {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { from: start.toISOString(), to: now.toISOString() };
  }
  const days = Number(range);
  const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return { from: start.toISOString(), to: now.toISOString() };
}

/** 审计日志：查询、筛选、展开详情与导出。 */
export function AdminAudit() {
  const { message } = AntApp.useApp();
  const [events, setEvents] = useState<AuditEventView[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState<MemberView[]>([]);
  const [subjectId, setSubjectId] = useState<string | undefined>(undefined);
  const [action, setAction] = useState<string | undefined>(undefined);
  const [range, setRange] = useState('7');
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  function buildQuery(current: number): AuditQuery {
    const selected = members.find((member) => member.id === subjectId);
    return {
      subjectId,
      subjectUsername: selected?.username,
      action,
      ...timeRange(range),
      keyword: appliedKeyword || undefined,
      current,
      size: 8
    };
  }

  useEffect(() => {
    api.listMembers().then(setMembers).catch(() => setMembers([]));
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .queryAuditEvents(buildQuery(page))
      .then((result) => {
        setEvents(result.records);
        setTotal(result.total);
      })
      .catch(showError)
      .finally(() => setLoading(false));
    // 筛选条件变化时从第一页重新查询。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectId, action, range, appliedKeyword, page]);

  function clearFilters() {
    setSubjectId(undefined);
    setAction(undefined);
    setRange('7');
    setKeyword('');
    setAppliedKeyword('');
    setPage(1);
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const blob = await api.exportAuditEvents({ ...buildQuery(1), current: 1, size: 8 });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'audit-events.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      showError(cause);
    } finally {
      setExporting(false);
    }
  }

  const columns: ColumnsType<AuditEventView> = [
    {
      title: '时间',
      dataIndex: 'occurredAt',
      width: 180,
      render: (_, event) => (
        <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
          {formatTime(event.occurredAt)}
        </Typography.Text>
      )
    },
    {
      title: '操作人',
      dataIndex: 'subjectName',
      width: 140
    },
    {
      title: '动作',
      dataIndex: 'action',
      width: 110,
      render: (_, event) => <Tag>{ACTION_LABELS[event.action] ?? event.action}</Tag>
    },
    {
      title: '资源',
      ellipsis: true,
      render: (_, event) => (
        <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
          {event.resourceType ? `${event.resourceType}:` : ''}
          {event.resourceId ?? '—'}
        </Typography.Text>
      )
    },
    {
      title: 'IP',
      dataIndex: 'clientIp',
      width: 140,
      render: (_, event) => (
        <Typography.Text className="mono" type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
          {event.clientIp ?? '—'}
        </Typography.Text>
      )
    }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <PageHeader
        title="审计日志"
        description="登录、发布、权限变更与数据导出的完整留痕。"
        extra={
          <Button loading={exporting} onClick={exportCsv}>
            导出审计日志
          </Button>
        }
      />

      <Card size="small">
        <Space size={8} wrap>
          <Select
            allowClear
            style={{ width: 180 }}
            placeholder="操作人"
            value={subjectId}
            options={members.map((member) => ({
              value: member.id,
              label: member.displayName
            }))}
            onChange={(value) => {
              setSubjectId(value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            style={{ width: 150 }}
            placeholder="动作"
            value={action}
            options={ACTION_OPTIONS}
            onChange={(value) => {
              setAction(value);
              setPage(1);
            }}
          />
          <Select
            style={{ width: 130 }}
            value={range}
            options={TIME_OPTIONS}
            onChange={(value) => {
              setRange(value);
              setPage(1);
            }}
          />
          <Input.Search
            allowClear
            style={{ width: 280 }}
            placeholder="搜索资源说明 / IP / 请求 ID"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onSearch={(value) => {
              setAppliedKeyword(value.trim());
              setPage(1);
            }}
          />
          <Button type="text" onClick={clearFilters}>
            清除筛选
          </Button>
        </Space>
      </Card>

      <Card size="small">
        <ToolbarRow
          info={
            <Typography.Text type="secondary">
              共 {total} 条 · 每页 8 条
            </Typography.Text>
          }
        />
        <div style={{ marginTop: 12 }}>
          {loading && events.length === 0 ? (
            <SkeletonCard rows={6} />
          ) : events.length === 0 ? (
            <EmptyState title="没有匹配的审计事件" description="调整筛选条件或清空关键字后重试。" />
          ) : (
            <Table
              rowKey="id"
              size="small"
              columns={columns}
              dataSource={events}
              loading={loading}
              pagination={{
                current: page,
                pageSize: 8,
                total,
                showSizeChanger: false,
                onChange: setPage
              }}
              expandable={{
                expandedRowRender: (event) => (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div>
                      <Typography.Text type="secondary">说明：</Typography.Text>
                      <span>{event.message || '—'}</span>
                    </div>
                    <div>
                      <Typography.Text type="secondary">请求 ID：</Typography.Text>
                      <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
                        {event.traceId ?? '—'}
                      </Typography.Text>
                    </div>
                    <div>
                      <Typography.Text type="secondary">User-Agent：</Typography.Text>
                      <Typography.Text className="mono" style={{ fontSize: tokens.fontSizeSm }}>
                        {event.userAgent ?? '—'}
                      </Typography.Text>
                    </div>
                    <div
                      className="mono"
                      style={{
                        padding: 12,
                        borderRadius: tokens.radiusSm,
                        background: tokens.colorDockBg,
                        color: tokens.colorDockText,
                        fontSize: tokens.fontSizeSm,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all'
                      }}
                    >
                      {JSON.stringify(event.detail ?? {}, null, 2)}
                    </div>
                  </div>
                )
              }}
            />
          )}
        </div>
      </Card>
    </div>
  );
}

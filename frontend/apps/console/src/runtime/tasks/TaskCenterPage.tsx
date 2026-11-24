import { useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import {
  Alert,
  Button,
  Card,
  Pagination,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { ApiError } from '@daos/sdk';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  SkeletonCard,
  SkeletonTable,
  StatCards,
  StatusTag
} from '@daos/ui';
import {
  api,
  errorText,
  type AppSummary,
  type ApprovalDueFilter,
  type ApprovalInstanceStatus,
  type ApprovalTaskBox,
  type ApprovalTaskEntry,
  type ApprovalTaskPage,
  type ApprovalTaskSummary,
  type ApprovalTaskStatus
} from '../../api';

const INSTANCE_STATUS: Record<ApprovalInstanceStatus, string> = {
  PENDING: '审批中',
  APPROVED: '已同意',
  REJECTED: '已驳回',
  WITHDRAWN: '已撤回'
};

const TASK_STATUS: Record<ApprovalTaskStatus, string> = {
  PENDING: '待处理',
  APPROVED: '已同意',
  REJECTED: '已驳回',
  TRANSFERRED: '已转交',
  ADD_SIGNED: '后加签',
  CANCELLED: '已取消'
};

function formatTime(value: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString('zh-CN');
}

function RequestFailure({ cause, onRetry }: { cause: unknown; onRetry: () => void }) {
  const description = errorText(cause, '任务加载失败') ?? '登录状态已失效';
  if (cause instanceof ApiError && cause.status === 403) {
    return <ForbiddenState compact description={description} />;
  }
  return <ErrorState compact description={description} onRetry={onRetry} />;
}

export function TaskCenterPage({
  apps,
  onOpenTask
}: {
  apps: AppSummary[];
  onOpenTask: (task: ApprovalTaskEntry) => Promise<void>;
}) {
  const [box, setBox] = useState<ApprovalTaskBox>('TODO');
  const [appId, setAppId] = useState<string | undefined>();
  const [status, setStatus] = useState<ApprovalInstanceStatus | undefined>();
  const [due, setDue] = useState<ApprovalDueFilter>('ALL');
  const [current, setCurrent] = useState(1);
  const [size, setSize] = useState(20);
  const [page, setPage] = useState<ApprovalTaskPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [summary, setSummary] = useState<ApprovalTaskSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [summaryRetryKey, setSummaryRetryKey] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    api
      .myApprovalTasks({ box, appId, status, due, current, size })
      .then((value) => {
        if (cancelled) return;
        if (value.records.length === 0 && value.total > 0 && current > 1) {
          setCurrent((valueCurrent) => Math.max(1, valueCurrent - 1));
          return;
        }
        setPage(value);
      })
      .catch((cause) => {
        if (!cancelled) setLoadError(cause);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [box, appId, status, due, current, size, retryKey]);

  useEffect(() => {
    let cancelled = false;
    setSummaryLoading(true);
    setSummaryError(null);
    api
      .myApprovalTaskSummary()
      .then((value) => {
        if (!cancelled) setSummary(value);
      })
      .catch((cause) => {
        if (!cancelled) setSummaryError(cause);
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [summaryRetryKey]);

  function changeFilters(callback: () => void) {
    callback();
    setCurrent(1);
  }

  async function openTask(entry: ApprovalTaskEntry) {
    if (openingId) return;
    setOpeningId(entry.task.id);
    setOpenError(null);
    try {
      await onOpenTask(entry);
    } catch (cause) {
      setOpenError(cause);
    } finally {
      setOpeningId(null);
    }
  }

  const appNames = new Map(apps.map((app) => [app.id, app.displayName]));
  const columns: ColumnsType<ApprovalTaskEntry> = [
    {
      title: '审批标题',
      dataIndex: ['instance', 'title'],
      ellipsis: true,
      width: 260,
      render: (value: string, entry) => (
        <Button
          type="link"
          style={{ padding: 0, height: 'auto', whiteSpace: 'normal', textAlign: 'left' }}
          loading={openingId === entry.task.id}
          onClick={() => void openTask(entry)}
        >
          {value}
        </Button>
      )
    },
    {
      title: '应用',
      key: 'app',
      width: 160,
      ellipsis: true,
      render: (_, entry) => appNames.get(entry.instance.appId) ?? entry.instance.appId
    },
    {
      title: '实例状态',
      key: 'instanceStatus',
      width: 110,
      render: (_, entry) => {
        const value = entry.instance.status;
        return (
          <StatusTag
            tone={value === 'APPROVED' ? 'success' : value === 'REJECTED' ? 'error' : value === 'PENDING' ? 'info' : 'warning'}
            dot
          >
            {INSTANCE_STATUS[value]}
          </StatusTag>
        );
      }
    },
    {
      title: '我的处理',
      key: 'taskStatus',
      width: 110,
      render: (_, entry) => <Tag>{TASK_STATUS[entry.task.status]}</Tag>
    },
    {
      title: '到期时间',
      key: 'dueAt',
      width: 180,
      render: (_, entry) => {
        const overdue =
          box === 'TODO' && entry.task.dueAt !== null && new Date(entry.task.dueAt).valueOf() < Date.now();
        return (
          <Typography.Text type={overdue ? 'danger' : undefined}>
            {formatTime(entry.task.dueAt)}{overdue ? '（已逾期）' : ''}
          </Typography.Text>
        );
      }
    },
    {
      title: box === 'TODO' ? '创建时间' : '办理时间',
      key: 'time',
      width: 180,
      render: (_, entry) => formatTime(box === 'TODO' ? entry.task.createdAt : entry.task.completedAt)
    },
    {
      title: '操作',
      key: 'actions',
      fixed: 'right',
      width: 90,
      render: (_, entry) => (
        <Button type="link" size="small" loading={openingId === entry.task.id} onClick={() => void openTask(entry)}>
          打开
        </Button>
      )
    }
  ];

  return (
    <Space direction="vertical" size={16} style={{ width: '100%', minWidth: 0 }}>
      {summaryLoading && !summary ? (
        <SkeletonCard rows={2} />
      ) : summaryError ? (
        <Card size="small">
          <RequestFailure cause={summaryError} onRetry={() => setSummaryRetryKey((value) => value + 1)} />
        </Card>
      ) : (
        <StatCards
          items={[
            {
              key: 'todo',
              label: '我的待办',
              value: summary?.todoCount ?? 0,
              onClick: () => changeFilters(() => {
                setBox('TODO');
                setDue('ALL');
                setStatus(undefined);
              })
            },
            {
              key: 'done',
              label: '我的已办',
              value: summary?.doneCount ?? 0,
              onClick: () => changeFilters(() => {
                setBox('DONE');
                setDue('ALL');
              })
            },
            {
              key: 'overdue',
              label: '已逾期',
              value: summary?.overdueCount ?? 0,
              onClick: () => changeFilters(() => {
                setBox('TODO');
                setDue('OVERDUE');
              })
            }
          ]}
        />
      )}

      {openError ? (
        <Alert
          closable
          showIcon
          type="error"
          message={openError instanceof ApiError && openError.status === 403 ? '无权打开该任务' : '任务无法打开'}
          description={errorText(openError, '任务不存在、已删除或当前成员不可见') ?? undefined}
          onClose={() => setOpenError(null)}
        />
      ) : null}

      <Card size="small">
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Segmented
              value={box}
              options={[
                { value: 'TODO', label: `待办 ${summary?.todoCount ?? ''}` },
                { value: 'DONE', label: `已办 ${summary?.doneCount ?? ''}` }
              ]}
              onChange={(value) => changeFilters(() => setBox(value as ApprovalTaskBox))}
            />
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="全部应用"
              style={{ minWidth: 180 }}
              value={appId}
              options={apps.map((app) => ({ value: app.id, label: app.displayName }))}
              onChange={(value) => changeFilters(() => setAppId(value))}
            />
            <Select
              allowClear
              placeholder="全部实例状态"
              style={{ minWidth: 150 }}
              value={status}
              options={(Object.keys(INSTANCE_STATUS) as ApprovalInstanceStatus[]).map((value) => ({
                value,
                label: INSTANCE_STATUS[value]
              }))}
              onChange={(value) => changeFilters(() => setStatus(value))}
            />
            <Select
              aria-label="到期筛选"
              style={{ minWidth: 140 }}
              value={due}
              options={[
                { value: 'ALL', label: '全部到期时间' },
                { value: 'OVERDUE', label: '已逾期' },
                { value: 'DUE_TODAY', label: '今日到期' },
                { value: 'NO_DUE', label: '无到期时间' }
              ]}
              onChange={(value) => changeFilters(() => setDue(value))}
            />
            <div style={{ flex: 1 }} />
            <Button
              onClick={() => {
                setRetryKey((value) => value + 1);
                setSummaryRetryKey((value) => value + 1);
              }}
              loading={loading}
            >
              刷新
            </Button>
          </div>

          {loading && !page ? (
            <SkeletonTable rows={5} columns={6} />
          ) : loadError ? (
            <RequestFailure cause={loadError} onRetry={() => setRetryKey((value) => value + 1)} />
          ) : (
            <>
              <Table<ApprovalTaskEntry>
                rowKey={(entry) => entry.task.id}
                size="small"
                loading={loading}
                columns={columns}
                dataSource={page?.records ?? []}
                pagination={false}
                scroll={{ x: 1110 }}
                locale={{
                  emptyText: (
                    <EmptyState
                      compact
                      title={box === 'TODO' ? '暂无待办任务' : '暂无已办任务'}
                      description="可调整应用、实例状态或到期条件后重试。"
                    />
                  )
                }}
                onRow={(entry) => ({
                  tabIndex: 0,
                  role: 'button',
                  style: { cursor: 'pointer' },
                  onClick: (event) => {
                    if ((event.target as HTMLElement).closest('button')) return;
                    void openTask(entry);
                  },
                  onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      void openTask(entry);
                    }
                  }
                })}
              />
              <Pagination
                style={{ alignSelf: 'flex-end' }}
                current={page?.current ?? current}
                pageSize={page?.size ?? size}
                total={page?.total ?? 0}
                showSizeChanger
                showQuickJumper
                pageSizeOptions={[10, 20, 50, 100]}
                showTotal={(total) => `共 ${total} 条`}
                onChange={(next, nextSize) => {
                  if (nextSize !== size) {
                    setSize(nextSize);
                    setCurrent(1);
                  } else {
                    setCurrent(next);
                  }
                }}
              />
            </>
          )}
        </Space>
      </Card>
    </Space>
  );
}

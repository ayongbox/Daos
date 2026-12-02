import { Alert, Button, Card, Progress, Space, Steps, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { tokens } from '@daos/ui';
import type {
  ReleaseRecoveryStatus,
  ReleaseTaskPhase,
  ReleaseTaskStatus,
  ReleaseTaskView
} from '../api';
import { formatTime } from './ReleaseTags';

const PHASES: Array<{ key: ReleaseTaskPhase; label: string }> = [
  { key: 'PREFLIGHT', label: '发布预检' },
  { key: 'NORMALIZE', label: '归一化' },
  { key: 'COMPILE', label: 'DDL 编译' },
  { key: 'MIGRATE', label: '迁移执行' },
  { key: 'ACTIVATE', label: '快照生效' }
];

const TASK_STATUS: Record<ReleaseTaskStatus, string> = {
  RUNNING: '执行中',
  SUCCEEDED: '已成功',
  FAILED: '失败',
  CANCELLED: '已停止',
  INTERRUPTED: '已中断'
};

const RECOVERY_TEXT: Record<ReleaseRecoveryStatus, string> = {
  NOT_APPLICABLE: '无需补偿',
  CLEAN: '补偿回滚完整，可重试冻结的草稿与迁移计划',
  MANUAL_REVIEW: '补偿不完整或状态不明，请人工核对物理结构后从当前草稿重新发布'
};

export function TaskProgressCard({
  task,
  canPublish,
  cancelling,
  retrying,
  pollingError,
  onCancel,
  onRetry,
  onReload
}: {
  task: ReleaseTaskView;
  canPublish: boolean;
  cancelling: boolean;
  retrying: boolean;
  pollingError: string | null;
  onCancel: () => void;
  onRetry: () => void;
  onReload: () => void;
}) {
  const phaseIndex = Math.max(0, PHASES.findIndex((phase) => phase.key === task.phase));
  const terminal = task.status !== 'RUNNING';
  const retryable =
    (task.status === 'FAILED' || task.status === 'CANCELLED') && task.recoveryStatus === 'CLEAN';
  const percent = task.totalSql > 0
    ? Math.min(100, Math.round((task.currentSqlIndex / task.totalSql) * 100))
    : 0;

  return (
    <Card
      title={
        <Space size={8} wrap>
          <Typography.Text strong>
            {task.status === 'RUNNING'
              ? task.cancelRequested
                ? '发布停止中'
                : '发布执行中'
              : `发布任务${TASK_STATUS[task.status]}`}
          </Typography.Text>
          <Typography.Text code>{task.taskId}</Typography.Text>
          {task.retryOf ? <Tag>重试任务</Tag> : null}
        </Space>
      }
      extra={
        <Space size={8}>
          {task.status === 'RUNNING' ? (
            <Button
              danger
              disabled={!canPublish || task.cancelRequested}
              loading={cancelling}
              onClick={onCancel}
            >
              {task.cancelRequested ? '停止中' : '停止发布'}
            </Button>
          ) : null}
          {retryable ? (
            <Button type="primary" disabled={!canPublish} loading={retrying} onClick={onRetry}>
              重试冻结任务
            </Button>
          ) : null}
        </Space>
      }
    >
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Steps
          size="small"
          current={phaseIndex}
          items={PHASES.map((phase, index) => ({
            title: phase.label,
            status:
              task.status === 'SUCCEEDED' || index < phaseIndex
                ? 'finish'
                : index === phaseIndex
                  ? task.status === 'FAILED' || task.status === 'INTERRUPTED'
                    ? 'error'
                    : task.status === 'RUNNING'
                      ? 'process'
                      : 'wait'
                  : 'wait'
          }))}
        />
        {task.totalSql > 0 ? (
          <div>
            <Space style={{ width: '100%', justifyContent: 'space-between' }}>
              <Typography.Text>当前 SQL 进度</Typography.Text>
              <Typography.Text code>
                {task.currentSqlIndex} / {task.totalSql}
              </Typography.Text>
            </Space>
            <Progress percent={percent} status={task.status === 'FAILED' ? 'exception' : undefined} />
          </div>
        ) : (
          <Typography.Text type="secondary">本次任务没有结构 SQL，进度来自真实任务事件。</Typography.Text>
        )}
        {task.cancelRequested && task.status === 'RUNNING' ? (
          <Alert
            type="warning"
            showIcon
            message="已请求协作式停止：当前 SQL 完成后，将在下一条 SQL 前停止并执行补偿回滚。"
          />
        ) : null}
        {pollingError ? (
          <Alert
            type="error"
            showIcon
            message="任务进度刷新失败"
            description={pollingError}
            action={<Button size="small" onClick={onReload}>立即刷新</Button>}
          />
        ) : null}
        {terminal && task.status !== 'SUCCEEDED' ? (
          <Alert
            type={task.recoveryStatus === 'CLEAN' ? 'warning' : 'error'}
            showIcon
            message={`${TASK_STATUS[task.status]} · ${RECOVERY_TEXT[task.recoveryStatus]}`}
            description={
              <Space direction="vertical" size={4}>
                <span>{task.error || (task.status === 'CANCELLED' ? '用户请求停止发布。' : '任务状态需要人工核对。')}</span>
                {task.compensationError ? <span>补偿错误：{task.compensationError}</span> : null}
                <span>
                  当前语句：{task.totalSql > 0 ? `${task.currentSqlIndex}/${task.totalSql}` : '无结构 SQL'}；
                  补偿状态：{task.recoveryStatus}
                </span>
                {task.status === 'INTERRUPTED' ? <span>服务重启后不会自动续跑，也不能直接重试。</span> : null}
              </Space>
            }
          />
        ) : null}
        <div
          style={{
            background: tokens.colorDockBg,
            border: `1px solid ${tokens.colorDockBorder}`,
            borderRadius: tokens.radiusMd,
            overflow: 'hidden'
          }}
        >
          <div
            style={{
              padding: '8px 12px',
              color: tokens.colorDockText,
              background: tokens.colorDockSurface,
              borderBottom: `1px solid ${tokens.colorDockBorder}`,
              fontFamily: tokens.fontFamilyMono,
              fontSize: tokens.fontSizeSm
            }}
          >
            持久化事件日志 · {task.events.length} 条
          </div>
          <div
            style={{
              maxHeight: 280,
              overflow: 'auto',
              padding: 12,
              color: tokens.colorDockText,
              fontFamily: tokens.fontFamilyMono,
              fontSize: tokens.fontSizeSm,
              lineHeight: '22px'
            }}
          >
            {task.events.length === 0 ? (
              <span style={{ color: tokens.colorDockTextSecondary }}>等待真实任务事件…</span>
            ) : (
              task.events.map((event, index) => (
                <div key={`${event.occurredAt}-${index}`} style={{ whiteSpace: 'pre-wrap' }}>
                  <span style={{ color: tokens.colorDockTextSecondary }}>
                    {dayjs(event.occurredAt).format('HH:mm:ss')} [{event.level}] [{event.phase}]
                  </span>{' '}
                  {event.statementIndex != null ? `SQL ${event.statementIndex} · ` : ''}
                  {event.message}
                </div>
              ))
            )}
          </div>
        </div>
        <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
          操作人 {task.operator} · 创建 {formatTime(task.createdAt)} · 开始 {formatTime(task.startedAt)} · 结束{' '}
          {formatTime(task.finishedAt)}
        </Typography.Text>
      </Space>
    </Card>
  );
}

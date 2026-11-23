import { useEffect, useMemo, useState } from 'react';
import {
  App as AntApp,
  Alert,
  Button,
  Card,
  Checkbox,
  Input,
  Modal,
  Progress,
  Space,
  Steps,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography
} from 'antd';
import { ArrowRightOutlined, CheckCircleOutlined, CopyOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { EmptyState, ErrorState, ForbiddenState, SkeletonCard, tokens } from '@daos/ui';
import { ApiError } from '@daos/sdk';
import type { SchemaApp } from '@daos/metadata';
import {
  api,
  errorText,
  type AppSummary,
  type MigrationRecord,
  type MigrationStep,
  type ReleaseCheckItem,
  type ReleaseCheckStatus,
  type ReleasePreflightReport,
  type ReleaseRecoveryStatus,
  type ReleaseRepairRoute,
  type ReleaseTaskPhase,
  type ReleaseTaskStatus,
  type ReleaseTaskView,
  type ReleaseView,
  type RollbackPreview
} from './api';

export type ReleasePanelTab = 'preflight' | 'migration' | 'history' | 'versions';
type RepairRoute = Exclude<ReleaseRepairRoute, 'migration'>;
type SqlMode = 'forward' | 'rollback';

export interface ReleasePanelProps {
  app: SchemaApp;
  summary?: AppSummary | null;
  activeTab: ReleasePanelTab;
  onTabChange: (tab: ReleasePanelTab) => void;
  onRepair: (route: RepairRoute, targetId?: string | null) => void;
  onRefreshSummary: () => void | Promise<void>;
  onRefreshDraft: () => void | Promise<void>;
}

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

const MIGRATION_STATUS: Record<string, string> = {
  APPLIED: '已应用',
  FAILED: '失败',
  CANCELLED: '已停止',
  ROLLED_BACK: '已回滚'
};

const RECOVERY_TEXT: Record<ReleaseRecoveryStatus, string> = {
  NOT_APPLICABLE: '无需补偿',
  CLEAN: '补偿回滚完整，可重试冻结的草稿与迁移计划',
  MANUAL_REVIEW: '补偿不完整或状态不明，请人工核对物理结构后从当前草稿重新发布'
};

const GROUP_NAMES: Record<string, string> = {
  structure: '结构',
  metadata: '元数据',
  form: '表单',
  page: '页面',
  permission: '权限',
  changes: '未发布改动',
  migration: '迁移'
};

function formatTime(value?: string | null) {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-';
}

function statusColor(status: ReleaseCheckStatus) {
  if (status === 'PASS') return tokens.colorSuccess;
  if (status === 'WARNING') return tokens.colorWarning;
  return tokens.colorError;
}

function CheckStatusTag({ status }: { status: ReleaseCheckStatus }) {
  const pass = status === 'PASS';
  const warning = status === 'WARNING';
  return (
    <Tag
      style={{
        marginInlineEnd: 0,
        color: pass
          ? tokens.colorSuccessText
          : warning
            ? tokens.colorWarningText
            : tokens.colorErrorText,
        background: pass
          ? tokens.colorSuccessBg
          : warning
            ? tokens.colorWarningBg
            : tokens.colorErrorBg,
        borderColor: pass
          ? tokens.colorSuccessBorder
          : warning
            ? tokens.colorWarningBorder
            : tokens.colorErrorBorder
      }}
    >
      {pass ? '通过' : warning ? '警告' : '阻断'}
    </Tag>
  );
}

function MigrationStatusTag({ status }: { status: string }) {
  const success = status === 'APPLIED';
  const stopped = status === 'CANCELLED' || status === 'ROLLED_BACK';
  return (
    <Tag
      style={{
        color: success
          ? tokens.colorSuccessText
          : stopped
            ? tokens.colorWarningText
            : tokens.colorErrorText,
        background: success
          ? tokens.colorSuccessBg
          : stopped
            ? tokens.colorWarningBg
            : tokens.colorErrorBg,
        borderColor: success
          ? tokens.colorSuccessBorder
          : stopped
            ? tokens.colorWarningBorder
            : tokens.colorErrorBorder
      }}
    >
      {MIGRATION_STATUS[status] ?? status}
    </Tag>
  );
}

function StepRiskTag({ operation }: { operation: string }) {
  const destructive = operation.includes('DROP');
  const warning = !destructive && ['ALTER', 'CHANGE', 'RENAME'].some((keyword) => operation.includes(keyword));
  return (
    <Tag
      style={{
        color: destructive
          ? tokens.colorErrorText
          : warning
            ? tokens.colorWarningText
            : tokens.colorSuccessText,
        background: destructive
          ? tokens.colorErrorBg
          : warning
            ? tokens.colorWarningBg
            : tokens.colorSuccessBg,
        borderColor: destructive
          ? tokens.colorErrorBorder
          : warning
            ? tokens.colorWarningBorder
            : tokens.colorSuccessBorder
      }}
    >
      {destructive ? '破坏性' : warning ? '需关注' : '低风险'}
    </Tag>
  );
}

function SqlScript({ sql }: { sql: string }) {
  const { message } = AntApp.useApp();
  const lines = (sql.trim() || '-- 无可用 SQL').split('\n');

  async function copySql() {
    try {
      await navigator.clipboard.writeText(sql);
      message.success('SQL 已复制');
    } catch (cause) {
      const text = errorText(cause, 'SQL 复制失败');
      if (text) message.error(text);
    }
  }

  return (
    <div
      style={{
        overflow: 'hidden',
        background: tokens.colorDockBg,
        border: `1px solid ${tokens.colorDockBorder}`,
        borderRadius: tokens.radiusMd
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          padding: '4px 8px',
          borderBottom: `1px solid ${tokens.colorDockBorder}`,
          background: tokens.colorDockSurface
        }}
      >
        <Button
          type="text"
          size="small"
          icon={<CopyOutlined />}
          onClick={() => void copySql()}
          style={{ color: tokens.colorDockTextSecondary }}
        >
          复制 SQL
        </Button>
      </div>
      <div style={{ overflowX: 'auto', padding: '12px 0' }}>
        {lines.map((line, index) => (
          <div
            key={`${index}-${line}`}
            style={{
              display: 'flex',
              minWidth: 'max-content',
              fontFamily: tokens.fontFamilyMono,
              fontSize: tokens.fontSizeSm,
              lineHeight: '24px'
            }}
          >
            <span
              style={{
                width: 44,
                flex: '0 0 44px',
                paddingRight: 12,
                textAlign: 'right',
                userSelect: 'none',
                color: tokens.colorDockTextSecondary
              }}
            >
              {index + 1}
            </span>
            <span style={{ whiteSpace: 'pre', paddingRight: 20, color: tokens.colorDockText }}>
              {line || ' '}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SqlSteps({ steps, mode }: { steps: MigrationStep[]; mode: SqlMode }) {
  const rollbackOperations: Record<string, string> = {
    CREATE_TABLE: 'DROP_TABLE',
    ADD_COLUMN: 'DROP_COLUMN',
    CREATE_INDEX: 'DROP_INDEX',
    DROP_TABLE: 'CREATE_TABLE',
    DROP_COLUMN: 'ADD_COLUMN',
    DROP_INDEX: 'CREATE_INDEX'
  };
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {steps.map((step, index) => (
        <Card
          key={`${index}-${step.operation}-${step.tableCode}-${step.objectName}`}
          size="small"
          title={
            <Space size={8} wrap>
              <Typography.Text code>{index + 1}</Typography.Text>
              <Typography.Text strong>{step.operation}</Typography.Text>
              <StepRiskTag
                operation={mode === 'rollback' ? rollbackOperations[step.operation] ?? step.operation : step.operation}
              />
            </Space>
          }
          extra={
            <Typography.Text type="secondary" style={{ fontFamily: tokens.fontFamilyMono }}>
              {step.tableCode || '-'} / {step.objectName || '-'}
            </Typography.Text>
          }
        >
          <SqlScript sql={mode === 'forward' ? step.forwardSql : step.rollbackSql} />
        </Card>
      ))}
    </Space>
  );
}

function TaskProgressCard({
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

/** 发布、真实任务进度、迁移留档与版本回滚统一入口。 */
export function ReleasePanel({
  app,
  summary,
  activeTab,
  onTabChange,
  onRepair,
  onRefreshSummary,
  onRefreshDraft
}: ReleasePanelProps) {
  const { message, modal } = AntApp.useApp();
  const [report, setReport] = useState<ReleasePreflightReport | null>(null);
  const [task, setTask] = useState<ReleaseTaskView | null>(null);
  const [releases, setReleases] = useState<ReleaseView[]>([]);
  const [history, setHistory] = useState<MigrationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [riskAccepted, setRiskAccepted] = useState(false);
  const [remark, setRemark] = useState('');
  const [sqlMode, setSqlMode] = useState<SqlMode>('forward');
  const [publishOpen, setPublishOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [pollingError, setPollingError] = useState<string | null>(null);
  const [rollbackLoadingVersion, setRollbackLoadingVersion] = useState<number | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [rollback, setRollback] = useState<{
    preview: RollbackPreview;
    expectedActiveSnapshotId: string;
  } | null>(null);

  function showError(cause: unknown, fallback: string) {
    const text = errorText(cause, fallback);
    if (text) message.error(text);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setForbidden(false);
    setPollingError(null);
    setTask(null);
    setReport(null);
    Promise.all([
      api.releasePreflight(app.id),
      api.currentReleaseTask(app.id),
      api.releases(app.id),
      api.history(app.id)
    ])
      .then(([nextReport, currentTask, nextReleases, nextHistory]) => {
        if (cancelled) return;
        setReport(nextReport);
        setTask(currentTask);
        setReleases(nextReleases);
        setHistory(nextHistory);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 403) {
          setForbidden(true);
          return;
        }
        setLoadError(errorText(cause, '发布信息加载失败'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [app.id, reloadKey]);

  const checks = useMemo(
    () => report?.groups.flatMap((group) => group.checks) ?? [],
    [report]
  );
  const risks = useMemo(
    () =>
      checks.filter(
        (check) =>
          check.status === 'WARNING' || (check.status === 'BLOCKER' && check.bypassable)
      ),
    [checks]
  );
  const hardBlockers = useMemo(
    () => checks.filter((check) => check.status === 'BLOCKER' && !check.bypassable),
    [checks]
  );
  const issueCount = checks.filter((check) => check.status !== 'PASS').length;
  const acknowledgedCheckCodes = risks.map((check) => check.code);
  const running = task?.status === 'RUNNING';

  useEffect(() => {
    setRiskAccepted(false);
  }, [report?.draftHash]);

  async function refreshTaskHistory() {
    try {
      setHistory(await api.history(app.id));
    } catch (cause) {
      showError(cause, '任务结束后的迁移历史刷新失败');
    }
  }

  async function refreshAfterMutation(published: boolean) {
    try {
      const [nextReport, currentTask, nextReleases, nextHistory] = await Promise.all([
        api.releasePreflight(app.id),
        api.currentReleaseTask(app.id),
        api.releases(app.id),
        api.history(app.id)
      ]);
      setReport(nextReport);
      setTask(currentTask);
      setReleases(nextReleases);
      setHistory(nextHistory);
      await onRefreshSummary();
      if (published) await onRefreshDraft();
    } catch (cause) {
      showError(cause, published ? '发布结果刷新失败' : '回滚结果刷新失败');
    }
  }

  useEffect(() => {
    if (!task || task.status !== 'RUNNING') return;
    let disposed = false;
    let inFlight = false;
    const taskId = task.taskId;
    const timer = window.setInterval(() => {
      if (inFlight) return;
      inFlight = true;
      api
        .releaseTask(app.id, taskId)
        .then((next) => {
          if (disposed) return;
          setTask(next);
          setPollingError(null);
          if (next.status === 'SUCCEEDED') void refreshAfterMutation(true);
          else if (next.status !== 'RUNNING') void refreshTaskHistory();
        })
        .catch((cause: unknown) => {
          if (!disposed) setPollingError(errorText(cause, '发布任务进度加载失败'));
        })
        .finally(() => {
          inFlight = false;
        });
    }, 1000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [app.id, task?.taskId, task?.status]);

  const publishDisabledReason = !report?.canPublish
    ? '缺少 app:publish 权限'
    : running
      ? '已有发布任务执行中'
      : !report.hasChanges
        ? '没有未发布改动'
        : hardBlockers.length > 0
          ? '存在不可旁路的结构阻断，请先修复'
          : risks.length > 0 && !riskAccepted
            ? '请先确认全部警告和可旁路风险'
            : undefined;

  async function startRelease() {
    if (!report || publishDisabledReason) return;
    setStarting(true);
    try {
      const next = await api.startReleaseTask(app.id, {
        expectedDraftHash: report.draftHash,
        expectedActiveSnapshotId: report.activeSnapshotId,
        remark: remark.trim() || null,
        acknowledgedCheckCodes
      });
      setTask(next);
      setPublishOpen(false);
      setRiskAccepted(false);
      setPollingError(null);
      onTabChange('preflight');
      if (next.status === 'SUCCEEDED') await refreshAfterMutation(true);
      else if (next.status !== 'RUNNING') await refreshTaskHistory();
    } catch (cause) {
      showError(cause, '发布任务创建失败');
    } finally {
      setStarting(false);
    }
  }

  function cancelRelease() {
    if (!task || task.status !== 'RUNNING' || !report?.canPublish) return;
    modal.confirm({
      title: '请求停止发布？',
      content: '不会强杀正在执行的 SQL；当前语句完成后将停止后续执行并补偿已执行步骤。',
      okText: '请求停止',
      cancelText: '继续发布',
      okButtonProps: { danger: true },
      onOk: async () => {
        setCancelling(true);
        try {
          const next = await api.cancelReleaseTask(app.id, task.taskId);
          setTask(next);
          message.success('已提交停止请求，请等待当前 SQL 与补偿完成');
        } catch (cause) {
          showError(cause, '停止发布失败');
        } finally {
          setCancelling(false);
        }
      }
    });
  }

  function retryRelease() {
    if (!task || !report?.canPublish) return;
    modal.confirm({
      title: '重试冻结的发布任务？',
      content: (
        <Space direction="vertical" size={8} style={{ width: '100%' }}>
          <Typography.Text>
            将复用首次任务冻结的草稿与迁移计划，不会发布后改的新草稿；当前生效快照必须仍与原来源一致。
          </Typography.Text>
          {task.acknowledgements.length > 0 ? (
            <div>
              <Typography.Text strong>重新确认原任务风险项</Typography.Text>
              <ul style={{ marginBottom: 0 }}>
                {task.acknowledgements.map((acknowledgement) => (
                  <li key={acknowledgement.code}>{acknowledgement.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Space>
      ),
      okText: '确认重试',
      cancelText: '取消',
      onOk: async () => {
        setRetrying(true);
        try {
          const next = await api.retryReleaseTask(app.id, task.taskId, {
            expectedActiveSnapshotId: report.activeSnapshotId,
            remark: null,
            acknowledgedCheckCodes: Array.from(
              new Set([
                ...acknowledgedCheckCodes,
                ...task.acknowledgements.map((acknowledgement) => acknowledgement.code)
              ])
            )
          });
          setTask(next);
          setPollingError(null);
          if (next.status === 'SUCCEEDED') await refreshAfterMutation(true);
          else if (next.status !== 'RUNNING') await refreshTaskHistory();
        } catch (cause) {
          showError(cause, '发布任务重试失败');
        } finally {
          setRetrying(false);
        }
      }
    });
  }

  async function openRollback(releaseVersion: number) {
    if (!report?.canPublish || !report.activeSnapshotId) return;
    setRollbackLoadingVersion(releaseVersion);
    try {
      const preview = await api.rollbackPreview(app.id, releaseVersion);
      setRollback({ preview, expectedActiveSnapshotId: report.activeSnapshotId });
    } catch (cause) {
      showError(cause, '回滚影响预览加载失败');
    } finally {
      setRollbackLoadingVersion(null);
    }
  }

  async function confirmRollback() {
    if (!rollback) return;
    setRollingBack(true);
    try {
      const targetVersion = rollback.preview.targetReleaseVersion;
      await api.rollbackToVersion(
        app.id,
        targetVersion,
        rollback.expectedActiveSnapshotId
      ).then(setReleases);
      setRollback(null);
      await refreshAfterMutation(false);
      onTabChange('versions');
      message.success(`已回滚到 v${targetVersion}；当前草稿未被历史快照覆盖`);
    } catch (cause) {
      showError(cause, '版本回滚失败');
    } finally {
      setRollingBack(false);
    }
  }

  if (loading) return <SkeletonCard rows={8} />;
  if (forbidden) {
    return (
      <ForbiddenState
        title="无权查看发布与版本"
        description="需要 app:design 权限。仅有发布权限也不能绕过设计查看校验。"
      />
    );
  }
  if (loadError) {
    return (
      <ErrorState
        title="发布信息加载失败"
        description={loadError}
        onRetry={() => setReloadKey((value) => value + 1)}
      />
    );
  }
  if (!report) {
    return (
      <EmptyState
        title="发布信息不可用"
        action={<Button onClick={() => setReloadKey((value) => value + 1)}>重新加载</Button>}
      />
    );
  }

  const activeVersion = report.activeReleaseVersion || summary?.activeReleaseVersion || 0;
  const activeRelease = releases.find((release) => release.active) ?? null;
  const activeMigration = activeRelease
    ? history.find(
        (record) => record.toVersion === activeRelease.releaseVersion && record.status === 'APPLIED'
      )
    : null;
  const visibleGroups = report.groups
    .map((group) => ({
      ...group,
      checks: onlyIssues ? group.checks.filter((check) => check.status !== 'PASS') : group.checks
    }))
    .filter((group) => group.checks.length > 0);

  const preflightContent = (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {!report.hasChanges ? (
        <Card>
          <EmptyState
            compact
            title="没有未发布改动"
            description="当前草稿与生效快照内容一致，无需创建空版本或空迁移记录。"
          />
        </Card>
      ) : null}
      <Card
        title={
          <Space size={8}>
            <span>发布前检查清单</span>
            <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
              {checks.length} 项
            </Typography.Text>
          </Space>
        }
        extra={
          <Button
            size="small"
            type={onlyIssues ? 'primary' : 'default'}
            onClick={() => setOnlyIssues((value) => !value)}
          >
            仅看问题 {issueCount}
          </Button>
        }
      >
        {visibleGroups.length === 0 ? (
          <EmptyState compact title="没有需要关注的问题" description="全部检查项均已通过。" />
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {visibleGroups.map((group) => (
              <div key={group.code}>
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    padding: '8px 12px',
                    background: tokens.colorFillTertiary,
                    borderRadius: tokens.radiusSm
                  }}
                >
                  <Typography.Text strong>
                    {group.name || GROUP_NAMES[group.code] || group.code}
                  </Typography.Text>
                  <Typography.Text type="secondary">{group.checks.length} 项</Typography.Text>
                </div>
                <div>
                  {group.checks.map((check) => (
                    <div
                      key={check.code}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '12px 4px',
                        borderBottom: `1px solid ${tokens.colorBorder}`
                      }}
                    >
                      <span
                        aria-label={check.status}
                        style={{
                          width: 8,
                          height: 8,
                          flex: '0 0 8px',
                          marginTop: 7,
                          borderRadius: tokens.radiusSm,
                          background: statusColor(check.status)
                        }}
                      />
                      <div style={{ width: 200, flex: '0 1 200px' }}>
                        <Space size={6} wrap>
                          <Typography.Text strong>{check.name}</Typography.Text>
                          <CheckStatusTag status={check.status} />
                        </Space>
                      </div>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <Typography.Text type="secondary">{check.message}</Typography.Text>
                        {check.status === 'BLOCKER' ? (
                          <div style={{ marginTop: 4 }}>
                            <Typography.Text
                              style={{
                                fontSize: tokens.fontSizeSm,
                                color: check.bypassable
                                  ? tokens.colorWarningText
                                  : tokens.colorErrorText
                              }}
                            >
                              {check.bypassable ? '风险型阻断，可确认后紧急旁路' : '结构阻断，必须修复'}
                            </Typography.Text>
                          </div>
                        ) : null}
                      </div>
                      {check.route ? (
                        <Button
                          type="link"
                          size="small"
                          onClick={() => {
                            if (check.route === 'migration') onTabChange('migration');
                            else if (check.route) onRepair(check.route, check.targetId);
                          }}
                        >
                          去处理
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </Space>
        )}
        <div style={{ marginTop: 12 }}>
          <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
            检查时间：{formatTime(report.checkedAt)}
          </Typography.Text>
        </div>
      </Card>
      {!task ? (
        <Card title="最近发布任务">
          <EmptyState compact title="暂无发布任务" description="确认预检与迁移计划后，可创建首个持久化发布任务。" />
        </Card>
      ) : task.status === 'SUCCEEDED' ? (
        <Alert
          type="success"
          showIcon
          message={`最近发布任务已成功${task.publishedVersion ? `：v${task.publishedVersion}` : ''}`}
          action={<Button size="small" onClick={() => onTabChange('versions')}>查看当前版本</Button>}
        />
      ) : null}
    </Space>
  );

  const migrationContent = !report.hasChanges ? (
    <Card>
      <EmptyState title="没有结构或元数据改动" description="保存草稿修改后，这里会展示真实迁移计划。" />
    </Card>
  ) : !report.plan ? (
    <Card>
      <EmptyState
        title="迁移计划不可用"
        description="归一化或 DDL 编译存在不可旁路阻断，请先返回预检处理。"
        action={<Button onClick={() => onTabChange('preflight')}>返回预检</Button>}
      />
    </Card>
  ) : report.plan.steps.length === 0 ? (
    <Card>
      <EmptyState
        title="无结构 SQL，将发布元数据快照"
        description="表单、页面或权限等内容 hash 已变化，即使 0 条 SQL 也允许生成新版本。"
      />
    </Card>
  ) : (
    <Card
      title={
        <Space wrap>
          <span>迁移预览</span>
          <Typography.Text type="secondary">
            v{report.plan.fromVersion} → v{report.plan.toVersion} · {report.plan.steps.length} statements
          </Typography.Text>
        </Space>
      }
      extra={
        <Space size={0}>
          <Button
            type={sqlMode === 'forward' ? 'primary' : 'text'}
            onClick={() => setSqlMode('forward')}
          >
            Forward SQL
          </Button>
          <Button
            type={sqlMode === 'rollback' ? 'primary' : 'text'}
            onClick={() => setSqlMode('rollback')}
          >
            Rollback SQL
          </Button>
        </Space>
      }
    >
      <Alert
        type="info"
        showIcon
        message="SQL 来自冻结前的真实预检计划；任务创建时服务端会重新校验草稿 hash 与生效快照。"
        style={{ marginBottom: 16 }}
      />
      <SqlSteps steps={report.plan.steps} mode={sqlMode} />
    </Card>
  );

  const versionsContent = (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {activeRelease ? (
        <Card
          style={{ background: tokens.colorSuccessBg, borderColor: tokens.colorSuccessBorder }}
          title={
            <Space>
              <CheckCircleOutlined style={{ color: tokens.colorSuccessText }} />
              <Typography.Text strong>v{activeRelease.releaseVersion} 当前生效</Typography.Text>
            </Space>
          }
        >
          <Space direction="vertical" size={10} style={{ width: '100%' }}>
            <div>
              <Typography.Text type="secondary">完整 contentHash</Typography.Text>
              <div>
                <Typography.Text
                  code
                  copyable={{ text: activeRelease.contentHash }}
                  style={{ wordBreak: 'break-all', fontFamily: tokens.fontFamilyMono }}
                >
                  {activeRelease.contentHash}
                </Typography.Text>
              </div>
            </div>
            <Space size={16} wrap>
              <span>发布人：{activeRelease.createdBy}</span>
              <span>发布时间：{formatTime(activeRelease.createdAt)}</span>
              <span>迁移语句：{activeMigration ? `${activeMigration.stepCount} 条` : '无记录'}</span>
            </Space>
            <Typography.Text>发布说明：{activeRelease.remark?.trim() || '-'}</Typography.Text>
            <Typography.Text type="secondary">
              历史快照保留用于回滚；回滚只改变生效版本，不会覆盖当前草稿。
            </Typography.Text>
          </Space>
        </Card>
      ) : (
        <Card>
          <EmptyState title="还没有当前版本" description="完成首次发布后，这里会展示真实快照信息。" />
        </Card>
      )}
      <Card title="历史版本时间线">
        {releases.length === 0 ? (
          <EmptyState compact title="空版本记录" description="尚未产生任何发布快照。" />
        ) : (
          <div>
            {releases.map((release) => {
              const canRollback =
                report.canPublish &&
                Boolean(report.activeSnapshotId) &&
                !running &&
                activeRelease != null &&
                !release.active &&
                release.releaseVersion < activeRelease.releaseVersion;
              return (
                <div
                  className="daos-release-version-row"
                  key={release.releaseVersion}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                    padding: '14px 12px',
                    borderBottom: `1px solid ${tokens.colorBorder}`,
                    borderRadius: tokens.radiusSm,
                    background: release.active ? tokens.colorSuccessBg : undefined
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: tokens.radiusSm,
                      background: release.active ? tokens.colorSuccess : tokens.colorTextDisabled
                    }}
                  />
                  <Typography.Text strong style={{ fontFamily: tokens.fontFamilyMono }}>
                    v{release.releaseVersion}
                  </Typography.Text>
                  {release.active ? <CheckStatusTag status="PASS" /> : null}
                  <Typography.Text
                    copyable={{ text: release.contentHash }}
                    style={{ fontFamily: tokens.fontFamilyMono, fontSize: tokens.fontSizeSm }}
                  >
                    {release.contentHash}
                  </Typography.Text>
                  <div style={{ flex: 1 }} />
                  <Typography.Text type="secondary">
                    {release.createdBy} · {formatTime(release.createdAt)}
                  </Typography.Text>
                  {!release.active && activeRelease && release.releaseVersion < activeRelease.releaseVersion ? (
                    <Button
                      className="daos-release-rollback"
                      type="link"
                      danger
                      disabled={!canRollback}
                      loading={rollbackLoadingVersion === release.releaseVersion}
                      onClick={() => void openRollback(release.releaseVersion)}
                    >
                      回滚到此版本
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        <Alert
          style={{ marginTop: 16 }}
          type="warning"
          showIcon
          message="回滚会执行真实逆序 rollback SQL 并切换生效快照；已删除列的数据不能恢复，且不会把历史快照写入当前草稿。"
        />
      </Card>
    </Space>
  );

  return (
    <Space direction="vertical" size={12} style={{ width: '100%', minWidth: 0 }}>
      <style>{`
        .daos-release-version-row .daos-release-rollback { opacity: 0; pointer-events: none; }
        .daos-release-version-row:hover .daos-release-rollback,
        .daos-release-version-row:focus-within .daos-release-rollback { opacity: 1; pointer-events: auto; }
      `}</style>
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Space size={8}>
            <Tag style={{ color: tokens.colorPrimary, background: tokens.colorPrimaryBg, borderColor: tokens.colorPrimaryBorder }}>
              {activeVersion > 0 ? `当前 v${activeVersion}` : '当前未发布'}
            </Tag>
            <ArrowRightOutlined style={{ color: tokens.colorTextTertiary }} />
            <Tag style={{ color: tokens.colorWarningText, background: tokens.colorWarningBg, borderColor: tokens.colorWarningBorder }}>
              草稿目标 v{report.targetVersion}
            </Tag>
          </Space>
          <Typography.Text type="secondary">hash</Typography.Text>
          <Typography.Text
            code
            copyable={{ text: report.draftHash }}
            style={{ maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {report.draftHash}
          </Typography.Text>
          <Tag
            style={{
              color: report.hasChanges ? tokens.colorWarningText : tokens.colorSuccessText,
              background: report.hasChanges ? tokens.colorWarningBg : tokens.colorSuccessBg,
              borderColor: report.hasChanges ? tokens.colorWarningBorder : tokens.colorSuccessBorder
            }}
          >
            {report.hasChanges ? '有未发布改动' : '无未发布改动'}
          </Tag>
          <Typography.Text type="secondary">{report.plan?.steps.length ?? 0} 条 SQL</Typography.Text>
          <div style={{ flex: 1 }} />
          <Input
            value={remark}
            onChange={(event) => setRemark(event.target.value)}
            placeholder="发布说明（可选）"
            maxLength={500}
            style={{ width: 200 }}
            disabled={!report.canPublish || running}
          />
          <Button onClick={() => setReloadKey((value) => value + 1)}>刷新</Button>
          <Tooltip title={publishDisabledReason}>
            <Button
              type="primary"
              danger={risks.some((check) => check.status === 'BLOCKER') && riskAccepted}
              disabled={Boolean(publishDisabledReason)}
              onClick={() => setPublishOpen(true)}
            >
              发布
            </Button>
          </Tooltip>
        </div>
      </Card>

      {!report.canPublish ? (
        <Alert
          type="info"
          showIcon
          message="当前为只读发布视图"
          description="缺少 app:publish 权限；可以查看预检、SQL、任务和版本，但发布、停止、重试与回滚均已禁用。"
        />
      ) : null}
      {hardBlockers.length > 0 ? (
        <Alert
          type="error"
          showIcon
          message={`存在 ${hardBlockers.length} 项不可旁路阻断`}
          description="非法引用、归一化或编译错误必须修复，紧急旁路不能放行结构错误。"
        />
      ) : null}
      {risks.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          message={
            <Space size={12} wrap>
              <span>
                {report.warningCount} 项警告、{report.blockerCount} 项阻断；风险确认将由服务端持久化
              </span>
              <Checkbox
                checked={riskAccepted}
                disabled={!report.canPublish || !report.hasChanges || running || hardBlockers.length > 0}
                onChange={(event) => setRiskAccepted(event.target.checked)}
              >
                已知晓风险，仍要发布（紧急旁路）
              </Checkbox>
            </Space>
          }
          description="勾选仅表示确认本次真实警告与可旁路阻断；不可旁路结构错误仍需修复。"
        />
      ) : null}

      {task && task.status !== 'SUCCEEDED' ? (
        <TaskProgressCard
          task={task}
          canPublish={report.canPublish}
          cancelling={cancelling}
          retrying={retrying}
          pollingError={pollingError}
          onCancel={cancelRelease}
          onRetry={retryRelease}
          onReload={() => {
            api
              .releaseTask(app.id, task.taskId)
              .then((next) => {
                setTask(next);
                setPollingError(null);
                if (next.status === 'SUCCEEDED') void refreshAfterMutation(true);
                else if (next.status !== 'RUNNING') void refreshTaskHistory();
              })
              .catch((cause: unknown) =>
                setPollingError(errorText(cause, '发布任务进度加载失败'))
              );
          }}
        />
      ) : null}

      <Tabs
        activeKey={activeTab}
        onChange={(key) => onTabChange(key as ReleasePanelTab)}
        items={[
          { key: 'preflight', label: '发布预检', children: preflightContent },
          { key: 'migration', label: '迁移预览', children: migrationContent },
          {
            key: 'history',
            label: '迁移历史',
            children: (
              <Card>
                <Table<MigrationRecord>
                  rowKey="id"
                  size="small"
                  pagination={false}
                  dataSource={history}
                  scroll={{ x: 900 }}
                  locale={{ emptyText: <EmptyState compact title="暂无迁移历史" /> }}
                  columns={[
                    {
                      title: '版本区间',
                      width: 120,
                      render: (_, record) => `v${record.fromVersion} → v${record.toVersion}`
                    },
                    {
                      title: '状态',
                      dataIndex: 'status',
                      width: 100,
                      render: (status: string) => <MigrationStatusTag status={status} />
                    },
                    { title: '语句数', dataIndex: 'stepCount', width: 80 },
                    { title: '操作人', dataIndex: 'operator', width: 120, render: (value) => value || '-' },
                    {
                      title: '创建时间',
                      dataIndex: 'createdAt',
                      width: 180,
                      render: (value: string) => formatTime(value)
                    },
                    {
                      title: '完成时间',
                      dataIndex: 'updatedAt',
                      width: 180,
                      render: (value: string) => formatTime(value)
                    },
                    {
                      title: '错误',
                      dataIndex: 'error',
                      render: (value: string | null | undefined) => value || '-'
                    }
                  ]}
                />
              </Card>
            )
          },
          { key: 'versions', label: '版本与回滚', children: versionsContent }
        ]}
      />

      <Modal
        title={`确认发布 v${report.targetVersion}？`}
        open={publishOpen}
        onCancel={() => setPublishOpen(false)}
        onOk={() => void startRelease()}
        okText={risks.some((check) => check.status === 'BLOCKER') ? '确认风险并发布' : '确认发布'}
        cancelText="取消"
        confirmLoading={starting}
        okButtonProps={{ danger: risks.some((check) => check.status === 'BLOCKER') }}
        width={640}
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <Alert
            type={risks.length > 0 ? 'warning' : 'info'}
            showIcon
            message={`将执行 ${report.plan?.steps.length ?? 0} 条真实迁移 SQL，并激活 v${report.targetVersion}`}
            description="当前快照会保留；任一 SQL 或快照激活失败时，按已成功步骤逆序执行补偿 rollback SQL。不同数据库的 DDL 事务能力不作额外假设。"
          />
          <div>
            <Typography.Text strong>发布说明</Typography.Text>
            <Input.TextArea
              rows={3}
              maxLength={500}
              value={remark}
              onChange={(event) => setRemark(event.target.value)}
              placeholder="记录本次发布目的（可选）"
              style={{ marginTop: 8 }}
            />
          </div>
          {risks.length > 0 ? (
            <div>
              <Typography.Text strong>本次确认的风险项</Typography.Text>
              <ul style={{ marginBottom: 0 }}>
                {risks.map((check) => (
                  <li key={check.code}>
                    {check.name}：{check.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <Typography.Text type="secondary">
            草稿 hash：{report.draftHash}；来源快照：{report.activeSnapshotId || '首次发布'}
          </Typography.Text>
        </Space>
      </Modal>

      <Modal
        title={rollback ? `回滚到 v${rollback.preview.targetReleaseVersion}？` : '回滚预览'}
        open={rollback !== null}
        onCancel={() => setRollback(null)}
        onOk={() => void confirmRollback()}
        okText="确认执行回滚"
        cancelText="取消"
        okButtonProps={{ danger: true }}
        confirmLoading={rollingBack}
        width={860}
      >
        {rollback ? (
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Alert
              type="warning"
              showIcon
              message={`v${rollback.preview.activeReleaseVersion} → v${rollback.preview.targetReleaseVersion}，将执行 ${rollback.preview.steps.length} 条逆序 rollback SQL`}
              description={`${rollback.preview.dataLossWarning || '删除列的数据不能恢复。'} 回滚只改变生效快照，不覆盖当前草稿。`}
            />
            <div>
              <Typography.Text type="secondary">目标 contentHash</Typography.Text>
              <div>
                <Typography.Text code copyable={{ text: rollback.preview.targetContentHash }}>
                  {rollback.preview.targetContentHash}
                </Typography.Text>
              </div>
            </div>
            <div style={{ maxHeight: 420, overflow: 'auto' }}>
              {rollback.preview.steps.length > 0 ? (
                <SqlSteps steps={rollback.preview.steps} mode="rollback" />
              ) : (
                <EmptyState compact title="无结构 SQL" description="本次仅切换生效元数据快照。" />
              )}
            </div>
          </Space>
        ) : null}
      </Modal>
    </Space>
  );
}

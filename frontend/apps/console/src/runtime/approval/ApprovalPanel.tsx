import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Timeline,
  Typography
} from 'antd';
import { ApiError } from '@daos/sdk';
import { EmptyState, ErrorState, ForbiddenState, SkeletonCard, StatusTag } from '@daos/ui';
import type { Dayjs } from 'dayjs';
import {
  api,
  errorText,
  type ApprovalAction,
  type ApprovalDetail,
  type ApprovalEventType,
  type ApprovalInstanceStatus,
  type MemberView
} from '../../api';

type PanelAction = ApprovalAction | 'start';

interface ActionFormValues {
  title?: string;
  assigneeId?: string;
  targetMemberId?: string;
  comment?: string;
  reason?: string;
  dueAt?: Dayjs | null;
}

const ACTION_LABELS: Record<PanelAction, string> = {
  start: '发起审批',
  approve: '同意',
  reject: '驳回',
  transfer: '转交',
  'add-sign': '后加签',
  withdraw: '撤回'
};

const EVENT_LABELS: Record<ApprovalEventType, string> = {
  STARTED: '发起审批',
  APPROVED: '同意',
  REJECTED: '驳回',
  TRANSFERRED: '转交',
  ADD_SIGNED: '后加签',
  WITHDRAWN: '撤回'
};

const STATUS_LABELS: Record<ApprovalInstanceStatus, string> = {
  PENDING: '审批中',
  APPROVED: '已同意',
  REJECTED: '已驳回',
  WITHDRAWN: '已撤回'
};

function statusTone(status: ApprovalInstanceStatus): 'success' | 'warning' | 'error' | 'info' {
  if (status === 'APPROVED') return 'success';
  if (status === 'REJECTED') return 'error';
  if (status === 'WITHDRAWN') return 'warning';
  return 'info';
}

function formatTime(value: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString('zh-CN');
}

function RequestFailure({ cause, onRetry }: { cause: unknown; onRetry: () => void }) {
  const description = errorText(cause, '审批加载失败') ?? '登录状态已失效';
  if (cause instanceof ApiError && cause.status === 403) {
    return <ForbiddenState compact description={description} />;
  }
  return (
    <ErrorState
      compact
      title={cause instanceof ApiError && cause.status === 404 ? '审批不存在' : '审批加载失败'}
      description={description}
      onRetry={onRetry}
    />
  );
}

export function ApprovalPanel({
  appId,
  tableId,
  recordId,
  recordVersion,
  readOnly = false,
  initialInstanceId,
  focusApproval = false,
  onChanged,
  onConflict
}: {
  appId: string;
  tableId: string;
  recordId: string;
  recordVersion: number;
  readOnly?: boolean;
  initialInstanceId?: string;
  focusApproval?: boolean;
  onChanged?: (detail: ApprovalDetail) => void;
  onConflict?: () => void;
}) {
  const { message } = AntApp.useApp();
  const [detail, setDetail] = useState<ApprovalDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [members, setMembers] = useState<MemberView[]>([]);
  const [memberError, setMemberError] = useState<unknown>(null);
  const [memberRetryKey, setMemberRetryKey] = useState(0);
  const [activeAction, setActiveAction] = useState<PanelAction | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<ActionFormValues>();
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    const request = initialInstanceId
      ? api.approvalInstance(appId, initialInstanceId).then((value) => {
          if (value.instance.tableId !== tableId || value.instance.recordId !== recordId) {
            throw new Error('审批任务不属于当前业务记录');
          }
          return value;
        })
      : api.approvalByRecord(appId, tableId, recordId);
    request
      .then((value) => {
        if (!cancelled) setDetail(value);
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
  }, [appId, tableId, recordId, initialInstanceId, retryKey]);

  useEffect(() => {
    let cancelled = false;
    setMemberError(null);
    api
      .listMembers()
      .then((value) => {
        if (!cancelled) setMembers(value);
      })
      .catch((cause) => {
        if (!cancelled) setMemberError(cause);
      });
    return () => {
      cancelled = true;
    };
  }, [memberRetryKey]);

  useEffect(() => {
    if (!focusApproval || loading || loadError) return;
    const frame = window.requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ block: 'start' });
      rootRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusApproval, loading, loadError, recordId]);

  const memberNames = useMemo(
    () => new Map(members.map((member) => [member.id, member.displayName || member.username])),
    [members]
  );
  const memberName = (id: string | null) => (id ? memberNames.get(id) ?? id : '-');
  const activeMembers = members.filter((member) => member.status === 'ACTIVE');
  const currentAssigneeId = detail?.currentTask?.assigneeId ?? null;

  function openAction(action: PanelAction) {
    form.resetFields();
    setActiveAction(action);
  }

  function closeAction() {
    if (saving) return;
    setActiveAction(null);
    form.resetFields();
  }

  async function submitAction(values: ActionFormValues) {
    if (!activeAction || saving) return;
    setSaving(true);
    try {
      let next: ApprovalDetail;
      if (activeAction === 'start') {
        next = await api.startApproval(appId, {
          tableId,
          recordId,
          title: values.title?.trim() || undefined,
          assigneeId: values.assigneeId as string,
          dueAt: values.dueAt ? values.dueAt.toDate().toISOString() : null,
          expectedRecordVersion: recordVersion
        });
      } else {
        if (!detail) return;
        next = await api.actOnApproval(appId, detail.instance.id, activeAction, {
          expectedInstanceVersion: detail.instance.version,
          expectedRecordVersion:
            activeAction === 'approve' || activeAction === 'reject' || activeAction === 'withdraw'
              ? detail.recordVersion
              : null,
          comment: activeAction === 'reject' ? undefined : values.comment?.trim() || undefined,
          reason: activeAction === 'reject' ? values.reason?.trim() : undefined,
          targetMemberId:
            activeAction === 'transfer' || activeAction === 'add-sign'
              ? values.targetMemberId
              : undefined
        });
      }
      setDetail(next);
      setActiveAction(null);
      form.resetFields();
      message.success(`${ACTION_LABELS[activeAction]}成功`);
      onChanged?.(next);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        message.warning(errorText(cause, '审批状态或版本已变化，正在刷新') ?? '审批已变化，正在刷新');
        setActiveAction(null);
        setRetryKey((value) => value + 1);
        onConflict?.();
      } else {
        const text = errorText(cause, `${ACTION_LABELS[activeAction]}失败`);
        if (text) message.error(text);
      }
    } finally {
      setSaving(false);
    }
  }

  const requiresTarget = activeAction === 'start' || activeAction === 'transfer' || activeAction === 'add-sign';
  const targetOptions = activeMembers
    .filter((member) => !currentAssigneeId || member.id !== currentAssigneeId || activeAction === 'start')
    .map((member) => ({ value: member.id, label: `${member.displayName}（${member.username}）` }));

  return (
    <section
      ref={rootRef}
      id={`approval-${recordId}`}
      aria-label="审批"
      tabIndex={-1}
      style={{ outline: 'none', scrollMarginTop: 16 }}
    >
      <Card
        size="small"
        title="审批"
        extra={
          <Button size="small" onClick={() => setRetryKey((value) => value + 1)} disabled={loading}>
            刷新
          </Button>
        }
      >
        {loading ? (
          <SkeletonCard rows={4} />
        ) : loadError ? (
          <RequestFailure cause={loadError} onRetry={() => setRetryKey((value) => value + 1)} />
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {readOnly ? (
              <Alert type="info" showIcon message="设计预览或归档应用中的审批为只读，不能执行写操作。" />
            ) : null}
            {memberError ? (
              <Alert
                type="warning"
                showIcon
                message="成员列表加载失败"
                description={errorText(memberError, '暂时无法选择审批成员') ?? undefined}
                action={<Button size="small" onClick={() => setMemberRetryKey((value) => value + 1)}>重试</Button>}
              />
            ) : null}
            {!detail ? (
              <EmptyState
                compact
                title="尚未发起审批"
                description={readOnly ? '当前记录没有审批实例。' : '选择审批人后即可发起。'}
                action={
                  !readOnly ? (
                    <Button type="primary" onClick={() => openAction('start')}>
                      发起审批
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <Descriptions bordered size="small" column={1}>
                  <Descriptions.Item label="审批标题">{detail.instance.title}</Descriptions.Item>
                  <Descriptions.Item label="状态">
                    <StatusTag tone={statusTone(detail.instance.status)} dot>
                      {STATUS_LABELS[detail.instance.status]}
                    </StatusTag>
                  </Descriptions.Item>
                  <Descriptions.Item label="发起人">
                    {memberName(detail.instance.initiatorId)}
                  </Descriptions.Item>
                  <Descriptions.Item label="当前审批人">
                    {memberName(detail.currentTask?.assigneeId ?? null)}
                  </Descriptions.Item>
                  <Descriptions.Item label="到期时间">
                    {formatTime(detail.currentTask?.dueAt ?? null)}
                  </Descriptions.Item>
                  <Descriptions.Item label="发起时间">
                    {formatTime(detail.instance.createdAt)}
                  </Descriptions.Item>
                </Descriptions>

                {!readOnly && detail.instance.status === 'PENDING' &&
                !Object.values(detail.capabilities).some(Boolean) ? (
                  <Alert type="info" showIcon message="当前成员仅可查看该审批，没有可执行的操作。" />
                ) : null}

                {!readOnly ? (
                  <Space size={8} wrap>
                    {detail.capabilities.approve ? (
                      <Button type="primary" onClick={() => openAction('approve')}>同意</Button>
                    ) : null}
                    {detail.capabilities.reject ? (
                      <Button danger onClick={() => openAction('reject')}>驳回</Button>
                    ) : null}
                    {detail.capabilities.transfer ? (
                      <Button onClick={() => openAction('transfer')}>转交</Button>
                    ) : null}
                    {detail.capabilities.addSign ? (
                      <Button onClick={() => openAction('add-sign')}>后加签</Button>
                    ) : null}
                    {detail.capabilities.withdraw ? (
                      <Button danger onClick={() => openAction('withdraw')}>撤回</Button>
                    ) : null}
                  </Space>
                ) : null}

                <div>
                  <Typography.Text strong>审批轨迹</Typography.Text>
                  {detail.events.length === 0 ? (
                    <EmptyState compact title="暂无审批轨迹" />
                  ) : (
                    <Timeline
                      style={{ marginTop: 16 }}
                      items={[...detail.events]
                        .sort((left, right) => left.sequence - right.sequence)
                        .map((event) => ({
                          color:
                            event.type === 'APPROVED'
                              ? 'green'
                              : event.type === 'REJECTED'
                                ? 'red'
                                : 'blue',
                          children: (
                            <Space direction="vertical" size={4}>
                              <Space size={8} wrap>
                                <Typography.Text strong>{EVENT_LABELS[event.type]}</Typography.Text>
                                <Tag>{memberName(event.operatorId)}</Tag>
                                {event.targetMemberId ? (
                                  <Typography.Text type="secondary">
                                    → {memberName(event.targetMemberId)}
                                  </Typography.Text>
                                ) : null}
                              </Space>
                              <Typography.Text type="secondary">
                                {formatTime(event.createdAt)}
                              </Typography.Text>
                              {event.comment ? (
                                <Typography.Text style={{ whiteSpace: 'pre-wrap' }}>
                                  {event.comment}
                                </Typography.Text>
                              ) : null}
                            </Space>
                          )
                        }))}
                    />
                  )}
                </div>
              </>
            )}
          </Space>
        )}
      </Card>

      <Modal
        title={activeAction ? ACTION_LABELS[activeAction] : '审批操作'}
        open={activeAction !== null}
        onCancel={closeAction}
        onOk={() => form.submit()}
        okText={activeAction ? ACTION_LABELS[activeAction] : '确定'}
        cancelText="取消"
        confirmLoading={saving}
        maskClosable={false}
        closable={!saving}
        cancelButtonProps={{ disabled: saving }}
        okButtonProps={{ danger: activeAction === 'reject' || activeAction === 'withdraw' }}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={submitAction} requiredMark={false}>
          {activeAction === 'start' ? (
            <Form.Item name="title" label="审批标题" rules={[{ max: 255, message: '审批标题不能超过 255 个字符' }]}>
              <Input maxLength={255} placeholder="留空则使用记录名称" />
            </Form.Item>
          ) : null}
          {requiresTarget ? (
            <Form.Item
              name={activeAction === 'start' ? 'assigneeId' : 'targetMemberId'}
              label={activeAction === 'start' ? '审批人' : '目标成员'}
              rules={[
                { required: true, message: activeAction === 'start' ? '请选择审批人' : '请选择目标成员' },
                {
                  validator: (_, value: string | undefined) =>
                    value && activeAction !== 'start' && value === currentAssigneeId
                      ? Promise.reject(new Error('目标成员不能是当前审批人'))
                      : Promise.resolve()
                }
              ]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                options={targetOptions}
                placeholder={memberError ? '成员列表不可用，请先重试' : '请选择启用成员'}
                disabled={Boolean(memberError)}
                notFoundContent={memberError ? '成员列表加载失败' : undefined}
              />
            </Form.Item>
          ) : null}
          {activeAction === 'start' ? (
            <Form.Item name="dueAt" label="到期时间">
              <DatePicker showTime style={{ width: '100%' }} />
            </Form.Item>
          ) : null}
          {activeAction !== 'start' ? (
            <Form.Item
              name={activeAction === 'reject' ? 'reason' : 'comment'}
              label={activeAction === 'reject' ? '驳回原因' : '审批意见'}
              rules={[
                { required: activeAction === 'reject', message: '请填写驳回原因' },
                { max: 2000, message: '意见不能超过 2000 个字符' },
                {
                  validator: (_, value: string | undefined) =>
                    activeAction === 'reject' && !value?.trim()
                      ? Promise.reject(new Error('请填写驳回原因'))
                      : Promise.resolve()
                }
              ]}
            >
              <Input.TextArea rows={4} maxLength={2000} showCount placeholder="请输入意见" />
            </Form.Item>
          ) : null}
        </Form>
      </Modal>
    </section>
  );
}

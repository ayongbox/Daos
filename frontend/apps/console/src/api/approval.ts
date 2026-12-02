import { client } from './client';

export type ApprovalInstanceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export type ApprovalTaskStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'TRANSFERRED'
  | 'ADD_SIGNED'
  | 'CANCELLED';
export type ApprovalEventType =
  | 'STARTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'TRANSFERRED'
  | 'ADD_SIGNED'
  | 'WITHDRAWN';

export interface ApprovalInstance {
  id: string;
  appId: string;
  tableId: string;
  recordId: string;
  title: string;
  initiatorId: string;
  currentTaskId: string | null;
  status: ApprovalInstanceStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ApprovalTask {
  id: string;
  instanceId: string;
  appId: string;
  sequence: number;
  assigneeId: string;
  status: ApprovalTaskStatus;
  actualOperatorId: string | null;
  dueAt: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ApprovalEvent {
  id: string;
  sequence: number;
  taskId: string;
  type: ApprovalEventType;
  operatorId: string;
  targetMemberId: string | null;
  comment: string | null;
  createdAt: string;
}

export interface ApprovalCapabilities {
  approve: boolean;
  reject: boolean;
  transfer: boolean;
  addSign: boolean;
  withdraw: boolean;
}

export interface ApprovalDetail {
  instance: ApprovalInstance;
  currentTask: ApprovalTask | null;
  events: ApprovalEvent[];
  recordVersion: number;
  capabilities: ApprovalCapabilities;
}

export interface StartApprovalPayload {
  tableId: string;
  recordId: string;
  title?: string;
  assigneeId: string;
  dueAt?: string | null;
  expectedRecordVersion: number;
}

export interface ApprovalActionPayload {
  expectedInstanceVersion: number;
  expectedRecordVersion?: number | null;
  comment?: string;
  reason?: string;
  targetMemberId?: string;
  dueAt?: string | null;
}

export type ApprovalAction = 'approve' | 'reject' | 'transfer' | 'add-sign' | 'withdraw';
export type ApprovalTaskBox = 'TODO' | 'DONE';
export type ApprovalDueFilter = 'ALL' | 'OVERDUE' | 'DUE_TODAY' | 'NO_DUE';

export interface ApprovalTaskEntry {
  task: ApprovalTask;
  instance: ApprovalInstance;
}

export interface ApprovalTaskPage {
  total: number;
  current: number;
  size: number;
  records: ApprovalTaskEntry[];
}

export interface ApprovalTaskSummary {
  todoCount: number;
  doneCount: number;
  overdueCount: number;
}

export interface ApprovalTaskQuery {
  box?: ApprovalTaskBox;
  appId?: string;
  status?: ApprovalInstanceStatus;
  due?: ApprovalDueFilter;
  current?: number;
  size?: number;
}

export const approvalApi = {
  startApproval: (appId: string, body: StartApprovalPayload) =>
    client.post<ApprovalDetail>(`/api/apps/${appId}/approval-instances`, body),
  approvalInstance: (appId: string, instanceId: string) =>
    client.get<ApprovalDetail>(
      `/api/apps/${appId}/approval-instances/${encodeURIComponent(instanceId)}`
    ),
  approvalByRecord: (appId: string, tableId: string, recordId: string) =>
    client.get<ApprovalDetail | null>(
      `/api/apps/${appId}/approval-instances/by-record?tableId=${encodeURIComponent(tableId)}&recordId=${encodeURIComponent(recordId)}`
    ),
  actOnApproval: (
    appId: string,
    instanceId: string,
    action: ApprovalAction,
    body: ApprovalActionPayload
  ) =>
    client.post<ApprovalDetail>(
      `/api/apps/${appId}/approval-instances/${encodeURIComponent(instanceId)}/${action}`,
      body
    ),
  myApprovalTasks: (query: ApprovalTaskQuery = {}) => {
    const params = new URLSearchParams({
      box: query.box ?? 'TODO',
      due: query.due ?? 'ALL',
      current: String(query.current ?? 1),
      size: String(query.size ?? 20)
    });
    if (query.appId) params.set('appId', query.appId);
    if (query.status) params.set('status', query.status);
    return client.get<ApprovalTaskPage>(`/api/my/approval-tasks?${params.toString()}`);
  },
  myApprovalTaskSummary: () =>
    client.get<ApprovalTaskSummary>('/api/my/approval-tasks/summary')
};

import type { MigrationPlan, MigrationStep } from './draft';
import { client } from './client';

/** 发布版本视图：每次发布生成一个版本，active 为当前生效版本。 */
export interface ReleaseView {
  releaseVersion: number;
  snapshotId: string;
  contentHash: string;
  createdBy: string;
  createdAt: string;
  remark: string | null;
  active: boolean;
}

export type ReleaseCheckStatus = 'PASS' | 'WARNING' | 'BLOCKER';
export type ReleaseRepairRoute = 'model' | 'form' | 'view' | 'page' | 'app-perm' | 'migration';

export interface ReleaseCheckItem {
  code: string;
  group: string;
  name: string;
  status: ReleaseCheckStatus;
  message: string;
  route?: ReleaseRepairRoute | null;
  targetId?: string | null;
  bypassable: boolean;
}

export interface ReleaseCheckGroup {
  code: string;
  name: string;
  checks: ReleaseCheckItem[];
}

export interface ReleasePreflightReport {
  draftHash: string;
  activeSnapshotId: string | null;
  activeReleaseVersion: number;
  targetVersion: number;
  hasChanges: boolean;
  canPublish: boolean;
  plan: MigrationPlan | null;
  groups: ReleaseCheckGroup[];
  warningCount: number;
  blockerCount: number;
  checkedAt: string;
}

export type ReleaseTaskStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'INTERRUPTED';
export type ReleaseTaskPhase = 'PREFLIGHT' | 'NORMALIZE' | 'COMPILE' | 'MIGRATE' | 'ACTIVATE';
export type ReleaseRecoveryStatus = 'NOT_APPLICABLE' | 'CLEAN' | 'MANUAL_REVIEW';

export interface ReleaseTaskEvent {
  occurredAt: string;
  level: 'INFO' | 'WARNING' | 'ERROR' | string;
  phase: ReleaseTaskPhase;
  message: string;
  statementIndex?: number | null;
}

export interface ReleaseTaskAcknowledgement {
  operator: string;
  acknowledgedAt: string;
  code: string;
  message: string;
}

export interface ReleaseTaskView {
  taskId: string;
  appId: string;
  draftHash: string;
  activeSnapshotId: string | null;
  targetVersion: number;
  status: ReleaseTaskStatus;
  phase: ReleaseTaskPhase;
  currentSqlIndex: number;
  totalSql: number;
  remark: string | null;
  operator: string;
  retryOf: string | null;
  cancelRequested: boolean;
  recoveryStatus: ReleaseRecoveryStatus;
  error: string | null;
  compensationError: string | null;
  publishedSnapshotId: string | null;
  publishedVersion: number | null;
  startedAt: string;
  finishedAt: string | null;
  createdAt: string;
  acknowledgements: ReleaseTaskAcknowledgement[];
  events: ReleaseTaskEvent[];
}

export interface StartReleaseTaskCommand {
  expectedDraftHash: string;
  expectedActiveSnapshotId: string | null;
  remark: string | null;
  acknowledgedCheckCodes: string[];
}

export interface RetryReleaseTaskCommand {
  expectedActiveSnapshotId: string | null;
  remark: string | null;
  acknowledgedCheckCodes: string[];
}

export interface RollbackPreview {
  activeSnapshotId: string;
  activeReleaseVersion: number;
  activeContentHash: string;
  targetSnapshotId: string;
  targetReleaseVersion: number;
  targetContentHash: string;
  steps: MigrationStep[];
  dataLossWarning: string;
}

export const releaseApi = {
  releases: (appId: string) =>
    client.get<ReleaseView[]>(`/api/apps/${appId}/releases`),
  releasePreflight: (appId: string) =>
    client.get<ReleasePreflightReport>(`/api/apps/${appId}/releases/preflight`),
  startReleaseTask: (appId: string, body: StartReleaseTaskCommand) =>
    client.post<ReleaseTaskView>(`/api/apps/${appId}/releases/tasks`, body),
  currentReleaseTask: (appId: string) =>
    client.get<ReleaseTaskView | null>(`/api/apps/${appId}/releases/tasks/current`),
  releaseTask: (appId: string, taskId: string) =>
    client.get<ReleaseTaskView>(`/api/apps/${appId}/releases/tasks/${encodeURIComponent(taskId)}`),
  cancelReleaseTask: (appId: string, taskId: string) =>
    client.post<ReleaseTaskView>(
      `/api/apps/${appId}/releases/tasks/${encodeURIComponent(taskId)}/cancel`
    ),
  retryReleaseTask: (appId: string, taskId: string, body: RetryReleaseTaskCommand) =>
    client.post<ReleaseTaskView>(
      `/api/apps/${appId}/releases/tasks/${encodeURIComponent(taskId)}/retry`,
      body
    ),
  rollbackPreview: (appId: string, releaseVersion: number) =>
    client.get<RollbackPreview>(
      `/api/apps/${appId}/releases/${releaseVersion}/rollback-preview`
    ),
  rollbackToVersion: (appId: string, releaseVersion: number, expectedActiveSnapshotId: string) =>
    client.post<ReleaseView[]>(`/api/apps/${appId}/releases/${releaseVersion}/rollback`, {
      expectedActiveSnapshotId
    })
};

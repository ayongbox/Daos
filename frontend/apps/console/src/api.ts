import { ApiError, createApiClient } from '@daos/sdk';
import type { FieldConfig, FieldLogicalType, SchemaApp } from '@daos/metadata';
import type { RelationOption, RenderNode, RenderTree, FileReference } from '@daos/renderer';
import type { PageLayout } from './pageLayout';

const TOKEN_KEY = 'daos.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY)
};

/** 会话失效事件：SDK 只负责发现 401，具体跳转由控制台决定。 */
export const AUTH_EXPIRED_EVENT = 'daos:auth-expired';

const client = createApiClient('', () => tokenStore.get(), {
  onUnauthorized: () => window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
});

export interface AppSummary {
  id: string;
  code: string;
  displayName: string;
  description?: string | null;
  icon?: string | null;
  status: string;
  activeReleaseVersion: number;
  changedSinceRelease: boolean;
  tableCount: number;
  updatedAt?: string | null;
  /** 负责人（旧数据由服务端回填为创建人）。 */
  owner?: string | null;
  /** 业务域；为空表示未分类。 */
  domain?: string | null;
  /** 已归档：应用中心默认隐藏，运行端只读。 */
  archived: boolean;
}

export type StorageModeValue = 'PHYSICAL' | 'JSON' | 'HYBRID';

export interface QuotaUsage {
  tables: number;
  tablesLimit: number;
  fields: number;
  fieldsLimit: number;
  indexes: number;
  indexesLimit: number;
  relations: number;
  relationsLimit: number;
}

export interface SettingsRole {
  code: string;
  name: string;
}

export interface ReleaseBrief {
  releaseVersion: number;
  createdBy: string;
  createdAt: string;
}

/** 共享引用锁定的生效快照。 */
export interface ShareRef {
  snapshotId: string;
  releaseVersion: number;
}

/** 应用设置视图，与服务端 AppService.AppSettings 一一对应。 */
export interface AppSettingsSnapshot {
  id: string;
  code: string;
  displayName: string;
  description?: string | null;
  icon?: string | null;
  /** 业务域；为空表示未分类。 */
  domain?: string | null;
  storageMode: StorageModeValue;
  shareable: boolean;
  defaultRoleCode?: string | null;
  archived: boolean;
  archivedAt?: string | null;
  quota: QuotaUsage;
  activeReleaseVersion: number;
  changedSinceRelease: boolean;
  latestRelease?: ReleaseBrief | null;
  publishCount: number;
  shareRef?: ShareRef | null;
  roles: SettingsRole[];
}

export interface AppSettingsCommand {
  displayName?: string;
  description?: string | null;
  icon?: string | null;
  /** 三态：缺省不变、空串清空（归未分类）、非空设置为受管业务域。 */
  domain?: string | null;
  storageMode?: StorageModeValue;
  shareable?: boolean;
  defaultRoleCode?: string | null;
}

export interface HealthIssue {
  targetId: string;
  targetName: string | null;
  message: string;
}

/** 应用健康检查报告：五个问题分组各自独立呈现。 */
export interface AppHealthReport {
  unboundPages: HealthIssue[];
  invalidFieldRefs: HealthIssue[];
  incompleteForms: HealthIssue[];
  permissionIssues: HealthIssue[];
  unpublishedChanges: HealthIssue[];
  checkedAt: string;
}

export interface LoginResponse {
  token: string;
  tenantId: string;
  subjectId: string;
  expiresAt: string;
}

/** 刷新页面后用于校验本地令牌是否仍然有效。 */
export interface SessionInfo {
  sessionId: string;
  tenantId: string;
  subjectId: string;
  displayName: string;
  issuedAt: string;
  expiresAt: string;
}

export interface FieldTypeTemplate {
  logicalType: FieldLogicalType;
  defaultConfig: FieldConfig;
}

export interface MigrationStep {
  operation: string;
  tableCode: string;
  objectName: string;
  forwardSql: string;
  rollbackSql: string;
}

export interface MigrationPlan {
  appId: string;
  fromSnapshotId?: string | null;
  fromVersion: number;
  toSnapshotId: string;
  toVersion: number;
  steps: MigrationStep[];
}

export interface MigrationRecord {
  id: string;
  appId: string;
  fromVersion: number;
  toVersion: number;
  status: string;
  stepCount: number;
  operator?: string;
  createdAt: string;
  updatedAt: string;
  error?: string | null;
}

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

/** 表单列表项，来自应用当前生效快照。 */
export interface FormSummary {
  formId: string;
  formCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  formType: string;
}

export type { RelationOption, RenderNode, RenderTree, FileReference };

export interface FormRenderResult {
  formId: string;
  formCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  scene: string;
  tree: RenderTree;
}

export interface RecordPage {
  total: number;
  pages: number;
  current: number;
  size: number;
  records: Record<string, unknown>[];
}

/** 主表值 + 按子表单表单项 id 分组的子表行。 */
export interface FormRecordPayload {
  values: Record<string, unknown>;
  subforms: Record<string, Record<string, unknown>[]>;
}

export interface FormRecordDetail {
  record: Record<string, unknown>;
  subforms: Record<string, Record<string, unknown>[]>;
}

export interface ViewSummary {
  viewId: string;
  viewCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  viewType: string;
}

export interface ViewOptionSpec {
  code: string;
  label: string;
  color?: string | null;
}

export interface ViewColumnSpec {
  fieldId: string;
  fieldCode: string;
  label: string;
  visible: boolean;
  width?: number | null;
  sortOrder: number;
  logicalType: FieldLogicalType;
  filterable: boolean;
  sortable: boolean;
  searchable: boolean;
  readable: boolean;
  options: ViewOptionSpec[];
}

export interface ViewFilterSpec {
  fieldId: string;
  fieldCode: string;
  operator: string;
  value?: unknown;
}

export interface ViewSortSpec {
  fieldId: string | null;
  fieldCode: string | null;
  aggregation: string | null;
  direction: 'ASC' | 'DESC';
}

export interface ViewGroupSpec {
  fieldId: string;
  fieldCode: string;
  label: string;
}

export interface ViewAggregationSpec {
  function: 'count' | 'count_distinct' | 'sum' | 'avg' | 'min' | 'max';
  fieldId?: string | null;
  fieldCode?: string | null;
  displayName: string;
}

export interface ViewDetail {
  viewId: string;
  viewCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  viewType: string;
  pageSize: number;
  columns: ViewColumnSpec[];
  filters: ViewFilterSpec[];
  sorts: ViewSortSpec[];
  groupBy: ViewGroupSpec[];
  aggregations: ViewAggregationSpec[];
}

export interface ViewPage {
  total: number;
  current: number;
  size: number;
  records: Record<string, unknown>[];
}

export interface ViewAggregatePage {
  total: number;
  current: number;
  size: number;
  rows: Record<string, unknown>[];
}

export type RuntimeFilterOperator =
  | 'eq'
  | 'ne'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'empty'
  | 'not_empty'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'in'
  | 'not_in';

export interface RuntimeFilter {
  fieldCode: string;
  operator: RuntimeFilterOperator;
  value?: unknown;
}

export interface RuntimeSort {
  fieldCode: string;
  direction: 'ASC' | 'DESC';
}

export interface RuntimeQuery {
  keyword?: string | null;
  filters: RuntimeFilter[];
  sorts: RuntimeSort[];
  current: number;
  size: number;
}

export interface BoardGroup {
  value: unknown;
  displayValue: string;
  recordCount: number;
  aggregations: Record<string, unknown>;
}

export interface BoardGroupPage {
  total: number;
  current: number;
  size: number;
  groups: BoardGroup[];
}

export interface BoardCardsRequest {
  groupValue: unknown;
  query: RuntimeQuery;
}

export interface MenuSummary {
  menuId: string;
  menuCode: string;
  displayName: string;
  icon?: string | null;
  menuType: 'VIEW' | 'FORM' | 'TABLE' | 'GROUP';
  targetId: string;
  targetCode?: string | null;
  formCode?: string | null;
  layout?: PageLayout | null;
  /** 菜单归属的父级分组 id（ext.groupId）：叶子=所在分组，子分组=父分组；顶级分组与未分组菜单为 null。 */
  groupId?: string | null;
}

export interface DepartmentView {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  path: string | null;
  sortOrder: number;
  deleted: boolean;
}

/** 业务域，租户级应用分组维度；应用通过 domain 引用 code。 */
export interface BusinessDomainView {
  code: string;
  name: string;
  sortOrder: number;
  deleted: boolean;
}

export type MemberStatus = 'ACTIVE' | 'DISABLED';

export interface MemberView {
  id: string;
  username: string;
  displayName: string;
  deptId: string | null;
  deptName: string | null;
  status: MemberStatus;
  roles: string[];
  createdAt: string;
}

export interface DictionaryItemView {
  id: string;
  parentId?: string | null;
  code: string;
  label: string;
  value?: string | null;
  color?: string | null;
  icon?: string | null;
  sortOrder: number;
  enabled: boolean;
  defaultSelected: boolean;
  description?: string | null;
}

export interface DictionaryView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  tree: boolean;
  enabled: boolean;
  items: DictionaryItemView[];
  updatedAt: string;
}

/** 字典项保存入参：已有项携带 id，新建项由后端生成 id。 */
export interface DictionaryItemInput {
  id?: string;
  parentId?: string | null;
  code: string;
  label: string;
  value?: string | null;
  color?: string | null;
  icon?: string | null;
  sortOrder: number;
  enabled: boolean;
  defaultSelected: boolean;
  description?: string | null;
}

export interface DictionarySaveBody {
  name: string;
  description?: string;
  tree?: boolean;
  enabled?: boolean;
  items: DictionaryItemInput[];
}

/** 签名下载链接：url 为相对路径，由客户端拼接服务地址。 */
export interface FileDownloadLink {
  url: string;
  expiresAt: string;
}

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

export interface RecordAttachmentVersion {
  version: number;
  fileId: string;
  fileName: string;
  contentType: string;
  size: number;
  sha256: string;
  uploader: string;
  createdAt: string;
}

export interface RecordAttachment {
  id: string;
  tableId: string;
  recordId: string;
  currentVersion: number;
  aggregateVersion: number;
  versions: RecordAttachmentVersion[];
}

export interface PermissionRole {
  id: string;
  code: string;
  name: string;
  memberCount: number;
  memberIds: string[];
}

export interface PermissionField {
  id: string;
  code: string;
  label: string;
}

export interface PermissionTable {
  code: string;
  name: string;
  fields: PermissionField[];
}

export interface PermissionRule {
  roleId: string;
  tableCode: string;
  actions: string[];
  scopeType: string | null;
  ownerFieldId: string | null;
  deptFieldId: string | null;
  userIds: string[];
  hiddenFieldIds: string[];
  readonlyFieldIds: string[];
}

export interface PermissionBlocker {
  roleId: string;
  roleName: string;
  tableCode: string | null;
}

export interface PermissionSnapshot {
  appId: string;
  appCode: string;
  appName: string;
  roles: PermissionRole[];
  tables: PermissionTable[];
  rules: PermissionRule[];
  blockers: PermissionBlocker[];
}

export interface PermissionRuleCommand {
  actions: string[];
  scopeType: string | null;
  ownerFieldId: string | null;
  deptFieldId: string | null;
  userIds: string[];
  hiddenFieldIds: string[];
  readonlyFieldIds: string[];
}

export type WebhookDeliveryStatus = 'SUCCESS' | 'FAILED' | 'DEAD';

export interface WebhookDeliveryView {
  id: string;
  eventType: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  lastError: string | null;
  occurredAt: string;
  payload: string;
}

export interface WebhookSubscriptionView {
  id: string;
  eventTypes: string[];
  targetUrl: string;
  secretPreview: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  deliveries: WebhookDeliveryView[];
}

export interface WebhookCreateResponse {
  subscription: WebhookSubscriptionView;
  secret: string;
}

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  enabled: boolean;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  lastUsedAt: string;
  revokedAt: string;
}

export interface ApiKeySecretResponse {
  key: ApiKeyView;
  secret: string;
}

export interface AuditEventView {
  id: string;
  appId: string | null;
  subjectId: string;
  subjectName: string;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  outcome: string;
  message: string;
  clientIp: string | null;
  userAgent: string | null;
  traceId: string | null;
  occurredAt: string;
  detail: Record<string, unknown>;
}

export interface AuditPage {
  total: number;
  current: number;
  size: number;
  records: AuditEventView[];
}

export interface AuditQuery {
  subjectId?: string;
  subjectUsername?: string;
  action?: string;
  from?: string;
  to?: string;
  keyword?: string;
  current?: number;
  size?: number;
}

export interface TenantQuota {
  edition: string;
  tier: string;
  extensions: string;
  deployment: string;
}

/** 租户设置视图；租户标识创建后不可改。 */
export interface TenantSettingsView {
  tenantId: string;
  name: string;
  timezone: string;
  language: string;
  updatedBy?: string | null;
  updatedAt?: string | null;
  quota: TenantQuota;
}

export interface TenantSettingsCommand {
  name: string;
  timezone: string;
  language: string;
}

/** 认证设置视图；Client Secret 只暴露是否已配置。 */
export interface AuthSettingsView {
  localPasswordEnabled: boolean;
  oidcEnabled: boolean;
  providerName: string;
  issuerUrl: string;
  clientId: string;
  hasClientSecret: boolean;
  callbackUrl: string;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface AuthSettingsCommand {
  oidcEnabled: boolean;
  providerName: string;
  issuerUrl: string;
  clientId: string;
  clientSecret?: string;
}

export interface OidcTestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

export const api = {
  login: (tenantId: string, username: string, password: string) =>
    client.post<LoginResponse>('/api/auth/login', { tenantId, username, password }),
  me: () => client.get<SessionInfo>('/api/auth/me'),
  logout: () => client.post<void>('/api/auth/logout'),
  listApps: () => client.get<AppSummary[]>('/api/apps'),
  createApp: (body: {
    code?: string;
    displayName: string;
    description?: string;
    icon?: string;
    domain?: string;
  }) => client.post<AppSummary>('/api/apps', body),
  deleteApp: (appId: string) => client.delete<void>(`/api/apps/${appId}`),
  appHealth: (appId: string) => client.get<AppHealthReport>(`/api/apps/${appId}/health`),
  appSettings: (appId: string) =>
    client.get<AppSettingsSnapshot>(`/api/apps/${appId}/settings`),
  saveAppSettings: (appId: string, body: AppSettingsCommand) =>
    client.put<SchemaApp>(`/api/apps/${appId}/settings`, body),
  archiveApp: (appId: string) => client.post<SchemaApp>(`/api/apps/${appId}/archive`),
  restoreApp: (appId: string) => client.post<SchemaApp>(`/api/apps/${appId}/restore`),
  fieldTypes: () => client.get<FieldTypeTemplate[]>('/api/meta/field-types'),
  draft: (appId: string) => client.get<SchemaApp>(`/api/apps/${appId}/schema/draft`),
  saveDraft: (appId: string, app: SchemaApp) =>
    client.put<void>(`/api/apps/${appId}/schema/draft`, app),
  preview: (appId: string) =>
    client.get<MigrationPlan>(`/api/apps/${appId}/schema/migrations/preview`),
  apply: (appId: string, remark?: string | null) =>
    client.post<MigrationRecord>(`/api/apps/${appId}/schema/migrations`, {
      remark: remark ?? null
    }),
  history: (appId: string) =>
    client.get<MigrationRecord[]>(`/api/apps/${appId}/schema/migrations`),
  rollback: (appId: string, migrationId: string) =>
    client.post<MigrationRecord>(
      `/api/apps/${appId}/schema/migrations/${migrationId}/rollback`
    ),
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
    }),
  forms: (appId: string) => client.get<FormSummary[]>(`/api/apps/${appId}/forms`),
  renderForm: (appId: string, formCode: string, scene = 'CREATE') =>
    client.get<FormRenderResult>(
      `/api/apps/${appId}/forms/${encodeURIComponent(formCode)}/render?scene=${scene}`
    ),
  listRecords: (appId: string, tableCode: string, current = 1, size = 20) =>
    client.get<RecordPage>(
      `/api/apps/${appId}/tables/${encodeURIComponent(tableCode)}/records?current=${current}&size=${size}`
    ),
  createRecord: (appId: string, tableCode: string, values: Record<string, unknown>) =>
    client.post<{ id: string }>(
      `/api/apps/${appId}/tables/${encodeURIComponent(tableCode)}/records`,
      values
    ),
  createFormRecord: (appId: string, formCode: string, body: FormRecordPayload) =>
    client.post<{ id: string }>(
      `/api/apps/${appId}/forms/${encodeURIComponent(formCode)}/records`,
      body
    ),
  formRecord: (appId: string, formCode: string, recordId: string) =>
    client.get<FormRecordDetail>(
      `/api/apps/${appId}/forms/${encodeURIComponent(formCode)}/records/${encodeURIComponent(recordId)}`
    ),
  updateFormRecord: (
    appId: string,
    formCode: string,
    recordId: string,
    version: number,
    body: FormRecordPayload
  ) =>
    client.put<{ affected: number }>(
      `/api/apps/${appId}/forms/${encodeURIComponent(formCode)}/records/${encodeURIComponent(recordId)}?version=${version}`,
      body
    ),
  deleteFormRecord: (appId: string, formCode: string, recordId: string, version: number) =>
    client.delete<{ affected: number }>(
      `/api/apps/${appId}/forms/${encodeURIComponent(formCode)}/records/${encodeURIComponent(recordId)}?version=${version}`
    ),
  relationOptions: (
    appId: string,
    tableCode: string,
    fieldCode: string,
    keyword = '',
    limit = 20
  ) =>
    client.get<RelationOption[]>(
      `/api/apps/${appId}/tables/${encodeURIComponent(tableCode)}/records/relation-options` +
        `?field=${encodeURIComponent(fieldCode)}&keyword=${encodeURIComponent(keyword)}&limit=${limit}`
    ),
  uploadFile: (appId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return client.post<FileReference>(`/api/apps/${appId}/files`, body);
  },
  signedFileUrl: (appId: string, fileId: string) =>
    client.post<FileDownloadLink>(`/api/apps/${appId}/files/${fileId}/signed-url`),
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
    client.get<ApprovalTaskSummary>('/api/my/approval-tasks/summary'),
  recordAttachments: (appId: string, tableId: string, recordId: string) =>
    client.get<RecordAttachment[]>(
      `/api/apps/${appId}/records/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId)}/attachments`
    ),
  uploadRecordAttachment: (appId: string, tableId: string, recordId: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return client.post<RecordAttachment>(
      `/api/apps/${appId}/records/${encodeURIComponent(tableId)}/${encodeURIComponent(recordId)}/attachments`,
      body
    );
  },
  addRecordAttachmentVersion: (
    appId: string,
    attachmentId: string,
    expectedCurrentVersion: number,
    file: File
  ) => {
    const body = new FormData();
    body.append('file', file);
    return client.post<RecordAttachment>(
      `/api/apps/${appId}/attachments/${encodeURIComponent(attachmentId)}/versions?expectedCurrentVersion=${expectedCurrentVersion}`,
      body
    );
  },
  recordAttachmentContent: (
    appId: string,
    attachmentId: string,
    version: number,
    disposition: 'preview' | 'download'
  ) =>
    client.getBlob(
      `/api/apps/${appId}/attachments/${encodeURIComponent(attachmentId)}/content?version=${version}&disposition=${disposition}`
    ),
  views: (appId: string) => client.get<ViewSummary[]>(`/api/apps/${appId}/views`),
  view: (appId: string, viewCode: string) =>
    client.get<ViewDetail>(`/api/apps/${appId}/views/${encodeURIComponent(viewCode)}`),
  viewRecords: (appId: string, viewCode: string, current = 1, size = 0) =>
    client.get<ViewPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/records?current=${current}&size=${size}`
    ),
  viewAggregate: (appId: string, viewCode: string, current = 1, size = 0) =>
    client.get<ViewAggregatePage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/aggregate?current=${current}&size=${size}`
    ),
  viewSummary: (appId: string, viewCode: string) =>
    client.get<Record<string, unknown>>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/summary`
    ),
  queryViewRecords: (appId: string, viewCode: string, query: RuntimeQuery) =>
    client.post<ViewPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/records/query`,
      query
    ),
  queryViewSummary: (appId: string, viewCode: string, query: RuntimeQuery) =>
    client.post<Record<string, unknown>>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/summary/query`,
      query
    ),
  viewBoardGroups: (appId: string, viewCode: string, query: RuntimeQuery) =>
    client.post<BoardGroupPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/board/groups`,
      query
    ),
  viewBoardCards: (appId: string, viewCode: string, body: BoardCardsRequest) =>
    client.post<ViewPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/board/cards`,
      body
    ),
  menus: (appId: string) => client.get<MenuSummary[]>(`/api/apps/${appId}/menus`),
  listDepartments: () => client.get<DepartmentView[]>('/api/admin/departments'),
  createDepartment: (body: { parentId?: string; code: string; name: string }) =>
    client.post<DepartmentView>('/api/admin/departments', body),
  updateDepartment: (
    id: string,
    body: { name?: string; parentId?: string; sortOrder?: number }
  ) => client.put<DepartmentView>(`/api/admin/departments/${id}`, body),
  deleteDepartment: (id: string) => client.delete<void>(`/api/admin/departments/${id}`),
  listBusinessDomains: () =>
    client.get<BusinessDomainView[]>('/api/admin/business-domains'),
  createBusinessDomain: (body: { code: string; name: string; sortOrder?: number }) =>
    client.post<BusinessDomainView>('/api/admin/business-domains', body),
  updateBusinessDomain: (
    code: string,
    body: { name?: string; sortOrder?: number }
  ) => client.put<BusinessDomainView>(`/api/admin/business-domains/${encodeURIComponent(code)}`, body),
  deleteBusinessDomain: (code: string) =>
    client.delete<void>(`/api/admin/business-domains/${encodeURIComponent(code)}`),
  listMembers: () => client.get<MemberView[]>('/api/admin/members'),
  createMember: (body: {
    username: string;
    displayName: string;
    password: string;
    deptId?: string;
  }) => client.post<MemberView>('/api/admin/members', body),
  updateMember: (
    id: string,
    body: {
      displayName?: string;
      deptId?: string | null;
      status?: MemberStatus;
      password?: string;
    }
  ) => client.put<MemberView>(`/api/admin/members/${id}`, body),
  listDictionaries: (appId: string) =>
    client.get<DictionaryView[]>(`/api/apps/${appId}/dictionaries`),
  saveDictionary: (appId: string, code: string, body: DictionarySaveBody) =>
    client.put<DictionaryView>(
      `/api/apps/${appId}/dictionaries/${encodeURIComponent(code)}`,
      body
    ),
  deleteDictionary: (appId: string, code: string) =>
    client.delete<void>(`/api/apps/${appId}/dictionaries/${encodeURIComponent(code)}`),
  permissionSnapshot: (appId: string) =>
    client.get<PermissionSnapshot>(`/api/admin/apps/${appId}/permissions`),
  createAppRole: (appId: string, body: { code: string; name: string }) =>
    client.post<PermissionRole>(`/api/admin/apps/${appId}/permissions/roles`, body),
  setRoleMembers: (appId: string, roleId: string, memberIds: string[]) =>
    client.put<PermissionSnapshot>(
      `/api/admin/apps/${appId}/permissions/roles/${roleId}/members`,
      { memberIds }
    ),
  saveRoleRule: (
    appId: string,
    roleId: string,
    tableCode: string,
    body: PermissionRuleCommand
  ) =>
    client.put<PermissionSnapshot>(
      `/api/admin/apps/${appId}/permissions/roles/${roleId}/rules/${encodeURIComponent(tableCode)}`,
      body
    ),
  listWebhooks: (appId: string) =>
    client.get<WebhookSubscriptionView[]>(`/api/apps/${appId}/webhooks`),
  createWebhook: (
    appId: string,
    body: { eventTypes: string[]; targetUrl: string; secret?: string }
  ) => client.post<WebhookCreateResponse>(`/api/apps/${appId}/webhooks`, body),
  updateWebhook: (appId: string, id: string, enabled: boolean) =>
    client.put<WebhookSubscriptionView>(`/api/apps/${appId}/webhooks/${id}`, { enabled }),
  deleteWebhook: (appId: string, id: string) =>
    client.delete<void>(`/api/apps/${appId}/webhooks/${id}`),
  testWebhook: (appId: string, id: string) =>
    client.post<WebhookSubscriptionView>(`/api/apps/${appId}/webhooks/${id}/test`),
  retryWebhookDelivery: (appId: string, id: string, deliveryId: string) =>
    client.post<WebhookSubscriptionView>(
      `/api/apps/${appId}/webhooks/${id}/deliveries/${deliveryId}/retry`
    ),
  listApiKeys: () => client.get<ApiKeyView[]>('/api/admin/api-keys'),
  createApiKey: (body: { name: string; scopes: string[] }) =>
    client.post<ApiKeySecretResponse>('/api/admin/api-keys', body),
  rotateApiKey: (id: string) =>
    client.post<ApiKeySecretResponse>(`/api/admin/api-keys/${id}/rotate`),
  revokeApiKey: (id: string) =>
    client.post<ApiKeyView>(`/api/admin/api-keys/${id}/revoke`),
  tenantSettings: () => client.get<TenantSettingsView>('/api/admin/tenant'),
  saveTenantSettings: (body: TenantSettingsCommand) =>
    client.put<TenantSettingsView>('/api/admin/tenant', body),
  authSettings: () => client.get<AuthSettingsView>('/api/admin/auth-settings'),
  saveAuthSettings: (body: AuthSettingsCommand) =>
    client.put<AuthSettingsView>('/api/admin/auth-settings', body),
  testOidcConnection: (issuerUrl: string) =>
    client.post<OidcTestResult>('/api/admin/auth-settings/test', { issuerUrl }),
  queryAuditEvents: (query: AuditQuery) =>
    client.get<AuditPage>(`/api/admin/audit-events?${auditParams(query)}`),
  exportAuditEvents: (query: AuditQuery) =>
    client.getBlob(`/api/admin/audit-events/export?${auditParams(query)}`)
};

function auditParams(query: AuditQuery): string {
  const params = new URLSearchParams({
    current: String(query.current ?? 1),
    size: String(query.size ?? 8)
  });
  if (query.subjectId) params.set('subjectId', query.subjectId);
  if (query.subjectUsername) params.set('subjectUsername', query.subjectUsername);
  if (query.action) params.set('action', query.action);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.keyword) params.set('keyword', query.keyword);
  return params.toString();
}

/**
 * 统一错误文案：401 已由全局会话失效事件统一处理并回到登录页，
 * 返回 null 表示调用方无需再叠加提示。
 */
export function errorText(cause: unknown, fallback = '请求失败'): string | null {
  if (cause instanceof ApiError && cause.status === 401) return null;
  return cause instanceof Error ? cause.message : fallback;
}

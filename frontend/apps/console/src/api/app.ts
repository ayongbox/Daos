import type { FieldConfig, FieldLogicalType, SchemaApp } from '@daos/metadata';
import { client } from './client';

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

export interface FieldTypeTemplate {
  logicalType: FieldLogicalType;
  defaultConfig: FieldConfig;
}

export const appApi = {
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
  fieldTypes: () => client.get<FieldTypeTemplate[]>('/api/meta/field-types')
};

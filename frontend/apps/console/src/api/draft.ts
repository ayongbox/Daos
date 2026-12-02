import type { SchemaApp } from '@daos/metadata';
import { client } from './client';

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

export const draftApi = {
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
    )
};

import type { RelationOption, RenderNode, RenderTree, FileReference } from '@daos/renderer';
import { client } from './client';

export type { RelationOption, RenderNode, RenderTree, FileReference };

/** 表单列表项，来自应用当前生效快照。 */
export interface FormSummary {
  formId: string;
  formCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  formType: string;
}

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

export const formApi = {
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
    )
};

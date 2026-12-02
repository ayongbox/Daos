import { client } from './client';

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

export const permissionApi = {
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
    )
};

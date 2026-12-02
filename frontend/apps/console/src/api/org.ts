import { client } from './client';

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

export const orgApi = {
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
  ) => client.put<MemberView>(`/api/admin/members/${id}`, body)
};

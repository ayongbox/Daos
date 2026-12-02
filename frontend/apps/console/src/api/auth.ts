import { client } from './client';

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

export const authApi = {
  login: (tenantId: string, username: string, password: string) =>
    client.post<LoginResponse>('/api/auth/login', { tenantId, username, password }),
  me: () => client.get<SessionInfo>('/api/auth/me'),
  logout: () => client.post<void>('/api/auth/logout')
};

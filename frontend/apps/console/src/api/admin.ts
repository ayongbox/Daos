import { client } from './client';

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

export const adminApi = {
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

import { ApiError, createApiClient } from '@daos/sdk';

const TOKEN_KEY = 'daos.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY)
};

/** 会话失效事件：SDK 只负责发现 401，具体跳转由控制台决定。 */
export const AUTH_EXPIRED_EVENT = 'daos:auth-expired';

export const client = createApiClient('', () => tokenStore.get(), {
  onUnauthorized: () => window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
});

/**
 * 统一错误文案：401 已由全局会话失效事件统一处理并回到登录页，
 * 返回 null 表示调用方无需再叠加提示。
 */
export function errorText(cause: unknown, fallback = '请求失败'): string | null {
  if (cause instanceof ApiError && cause.status === 401) return null;
  return cause instanceof Error ? cause.message : fallback;
}

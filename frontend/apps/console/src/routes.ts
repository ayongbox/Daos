/**
 * 控制台路由映射 —— URL 是导航状态的单一事实来源。
 *
 * 两类外壳：
 * - 控制台（设计态）：/login、/apps、/tasks、/components、/admin/*、/apps/:appId/*（应用能力页，含预览）；
 * - 运行态（独立运行外壳，只展示已发布内容）：/app/:appId/:groupId/:menuId/:viewId?
 *   （借鉴明道云四层：应用 → 菜单分组 → 页面（表单/工作表）→ 视图；末段视图可缺省，由运行外壳补齐默认视图）。
 * 控制台裸地址 /apps/:appId 与运行态裸地址 /app/:appId 都由运行外壳自动分配默认分组/页面/视图。
 */

export type NavKey =
  | 'apps'
  | 'tasks'
  | 'home'
  | 'app-perm'
  | 'app-setting'
  | 'model'
  | 'form'
  | 'view'
  | 'page'
  /**
   * 控制台内的「预览」能力页（/apps/:appId/preview，设计预览：草稿可见、未发布也能看）。
   * 与运行态（key='run'，已发布）语义分离。
   */
  | 'runtime'
  | 'release'
  | 'components'
  | 'webhooks'
  | 'admin-members'
  | 'admin-departments'
  | 'admin-business-domains'
  | 'admin-dictionaries'
  | 'admin-tenant'
  | 'admin-auth'
  | 'admin-api-keys'
  | 'admin-audit'
  /** 运行态（独立运行外壳）：/app/:appId/:groupId/:menuId/:viewId?，只展示已发布内容。 */
  | 'run';

export type ReleaseTab = 'preflight' | 'migration' | 'history' | 'versions';
export type RuntimeMode = 'runtime' | 'preview';

export interface RouteQuery {
  formId: string | null;
  viewId: string | null;
  menuId: string | null;
  tableId: string | null;
  recordId: string | null;
  approvalId: string | null;
  mode: RuntimeMode | null;
  tab: ReleaseTab | null;
}

export interface ParsedRoute {
  key: NavKey;
  appId: string | null;
  query: RouteQuery;
  /** 运行态分组段（仅 key='run'）：/app/:appId/:groupId/...；未给时为 null，由运行外壳自动分配。 */
  groupId: string | null;
  /** 运行态页面段（仅 key='run'）：菜单（页面/表单）id；未给时为 null，由运行外壳自动分配。 */
  menuId: string | null;
  /** 运行态视图段（仅 key='run'）：页面内当前视图 id；可缺省走页面默认视图。 */
  viewId: string | null;
}

/** 无分组菜单在运行态 URL 中的合成分组 id（前端渲染为「未分组」）。 */
export const DEFAULT_GROUP_ID = 'default';

const RUN_ROOT = '/app';
const APPS_ROOT = '/apps';

const GLOBAL_PATHS: Record<string, NavKey> = {
  '/apps': 'apps',
  '/tasks': 'tasks',
  '/components': 'components',
  '/admin/members': 'admin-members',
  '/admin/departments': 'admin-departments',
  '/admin/business-domains': 'admin-business-domains',
  '/admin/tenant': 'admin-tenant',
  '/admin/auth': 'admin-auth',
  '/admin/api-keys': 'admin-api-keys',
  '/admin/audit': 'admin-audit'
};

/** 应用内 URL 分段。空串 = 控制台裸地址 /apps/:appId（直达运行态）。 */
const APP_SEGMENTS: Record<string, NavKey> = {
  workbench: 'home',
  model: 'model',
  forms: 'form',
  views: 'view',
  pages: 'page',
  preview: 'runtime',
  releases: 'release',
  permissions: 'app-perm',
  settings: 'app-setting',
  webhooks: 'webhooks',
  dictionaries: 'admin-dictionaries'
};

const SEGMENT_BY_KEY = Object.fromEntries(
  Object.entries(APP_SEGMENTS).map(([segment, key]) => [key, segment])
) as Record<NavKey, string>;

function normalizePath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
}

function parseQueryParams(params: URLSearchParams): RouteQuery {
  const mode = params.get('mode');
  const tab = params.get('tab');
  return {
    formId: params.get('form'),
    viewId: params.get('view'),
    menuId: params.get('menu'),
    tableId: params.get('table'),
    recordId: params.get('record'),
    approvalId: params.get('approval'),
    mode: mode === 'preview' || mode === 'runtime' ? mode : null,
    tab:
      tab === 'preflight' || tab === 'migration' || tab === 'history' || tab === 'versions'
        ? tab
        : null
  };
}

const EMPTY_QUERY: RouteQuery = {
  formId: null,
  viewId: null,
  menuId: null,
  tableId: null,
  recordId: null,
  approvalId: null,
  mode: null,
  tab: null
};

/** 运行态深链 query（记录/审批），与控制台 query 分离。 */
function runQuery(query: RouteQuery): RouteQuery {
  return {
    ...EMPTY_QUERY,
    tableId: query.tableId,
    recordId: query.recordId,
    approvalId: query.approvalId
  };
}

export interface RunTarget {
  groupId?: string | null;
  menuId?: string | null;
  viewId?: string | null;
  tableId?: string | null;
  recordId?: string | null;
  approvalId?: string | null;
}

/**
 * 构造运行态地址：/app/:appId/:groupId/:menuId/:viewId?。
 * 只给 appId 时返回裸地址 /app/:appId，由运行外壳自动分配默认分组/页面/视图。
 * 深链（table/record/approval）以 query 附带。
 */
export function buildRunPath(appId: string, target: RunTarget = {}): string {
  const segments = [RUN_ROOT, encodeURIComponent(appId)];
  if (target.menuId) {
    segments.push(encodeURIComponent(target.groupId || DEFAULT_GROUP_ID));
    segments.push(encodeURIComponent(target.menuId));
    if (target.viewId) {
      segments.push(encodeURIComponent(target.viewId));
    }
  }
  const params = new URLSearchParams();
  if (target.tableId) params.set('table', target.tableId);
  if (target.recordId) params.set('record', target.recordId);
  if (target.approvalId) params.set('approval', target.approvalId);
  const queryString = params.toString();
  return segments.join('/') + (queryString ? `?${queryString}` : '');
}

function globalPathOf(key: NavKey): string | null {
  for (const [path, candidate] of Object.entries(GLOBAL_PATHS)) {
    if (candidate === key) return path;
  }
  return null;
}

export function buildPath(key: NavKey, appId?: string | null, query: Partial<RouteQuery> = {}): string {
  const params = new URLSearchParams();
  if (query.formId) params.set('form', query.formId);
  if (query.viewId) params.set('view', query.viewId);
  if (query.menuId) params.set('menu', query.menuId);
  if (query.tableId) params.set('table', query.tableId);
  if (query.recordId) params.set('record', query.recordId);
  if (query.approvalId) params.set('approval', query.approvalId);
  if (query.mode && query.mode !== 'runtime') params.set('mode', query.mode);
  if (query.tab && query.tab !== 'preflight') params.set('tab', query.tab);
  const queryString = params.toString();
  const suffix = queryString ? `?${queryString}` : '';

  const globalPath = globalPathOf(key);
  if (globalPath) {
    return globalPath + suffix;
  }

  if (key === 'run') {
    return buildRunPath(appId ?? '', query as RunTarget);
  }

  const segment = SEGMENT_BY_KEY[key] ?? '';
  if (!appId) {
    return `/apps${suffix}`;
  }
  return segment ? `/apps/${encodeURIComponent(appId)}/${segment}${suffix}` : `/apps/${encodeURIComponent(appId)}${suffix}`;
}

export function parseRoute(location: { pathname: string; search: string }): ParsedRoute | null {
  const rawPath = normalizePath(location.pathname);
  const query = parseQueryParams(new URLSearchParams(location.search));
  const segments = rawPath.split('/').filter(Boolean).map((segment) => decodeURIComponent(segment));

  // 运行态：/app/:appId/:groupId?/:menuId?/:viewId?
  if (segments[0] === 'app') {
    if (segments.length < 2 || !segments[1] || segments.length > 5) {
      return null;
    }
    return {
      key: 'run',
      appId: segments[1] ?? '',
      groupId: segments[2] ?? null,
      menuId: segments[3] ?? null,
      viewId: segments[4] ?? null,
      query: runQuery(query)
    };
  }

  // 全局页面：/apps、/tasks、/components、/admin/*；根路径等价应用中心。
  if (segments[0] !== 'apps' || !segments[1]) {
    const globalKey = GLOBAL_PATHS[rawPath] ?? (rawPath === '/' ? 'apps' : null);
    if (!globalKey) return null;
    return { key: globalKey, appId: null, query, groupId: null, menuId: null, viewId: null };
  }

  const appId = segments[1] ?? '';

  // 控制台裸地址 /apps/:appId → 运行态（运行外壳内自动补齐默认分组/页面/视图）。
  if (segments.length === 2) {
    return {
      key: 'run',
      appId,
      groupId: null,
      menuId: null,
      viewId: null,
      query: runQuery(query)
    };
  }

  const key = APP_SEGMENTS[segments[2] ?? ''];
  if (!key || segments.length > 3) {
    return null;
  }
  return { key, appId, query, groupId: null, menuId: null, viewId: null };
}

/**
 * 离开当前导航上下文时才需要拦截 dirty（key/应用/运行态段变化，
 * 或涉及深链/切换上下文的 query 发生变化）。
 * table/tab 只是视图参数同步（navigate replace），不视为上下文切换。
 */
export function isContextChange(
  current: { pathname: string; search: string },
  next: { pathname: string; search: string }
): boolean {
  if (normalizePath(current.pathname) !== normalizePath(next.pathname)) return true;
  const a = new URLSearchParams(current.search);
  const b = new URLSearchParams(next.search);
  return ['form', 'view', 'menu', 'record', 'approval', 'mode'].some(
    (param) => (a.get(param) ?? '') !== (b.get(param) ?? '')
  );
}

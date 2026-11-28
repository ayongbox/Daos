/**
 * 路由映射：URL 是导航状态的单一事实来源。
 * path 与 NavKey 的对应关系、query 参数编解码都收敛在这里，
 * ModelerPage 的导航函数只负责拼 URL，页面状态一律从 URL 派生。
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
  | 'admin-audit';

/** 发布页签；与 ReleasePanel 的 ReleasePanelTab 结构一致。 */
export type ReleaseTab = 'preflight' | 'migration' | 'history' | 'versions';

export type RuntimeMode = 'runtime' | 'preview';

/** 拼进 URL 的深链/初值参数。 */
export interface RouteQuery {
  formId?: string | null;
  viewId?: string | null;
  menuId?: string | null;
  tableId?: string | null;
  recordId?: string | null;
  approvalId?: string | null;
  mode?: RuntimeMode;
  tab?: ReleaseTab;
}

/** parseRoute 的结果：当前页面的全部路由语义。 */
export interface ParsedRoute {
  key: NavKey;
  appId: string | null;
  formId: string | null;
  viewId: string | null;
  menuId: string | null;
  tableId: string | null;
  recordId: string | null;
  approvalId: string | null;
  mode: RuntimeMode;
  tab: ReleaseTab;
}

/** 全局页面（无需选择应用）的 path → NavKey。 */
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

/** 应用内页面的末段 path → NavKey（空串 = 预览与运行：设计完成后使用时间最长，占裸地址）。 */
const APP_SEGMENTS: Record<string, NavKey> = {
  '': 'runtime',
  workbench: 'home',
  model: 'model',
  forms: 'form',
  views: 'view',
  pages: 'page',
  releases: 'release',
  permissions: 'app-perm',
  settings: 'app-setting',
  webhooks: 'webhooks',
  dictionaries: 'admin-dictionaries'
};

const SEGMENT_BY_KEY: Record<NavKey, string | null> = {
  apps: null,
  tasks: null,
  components: null,
  'admin-members': null,
  'admin-departments': null,
  'admin-business-domains': null,
  'admin-tenant': null,
  'admin-auth': null,
  'admin-api-keys': null,
  'admin-audit': null,
  home: 'workbench',
  model: 'model',
  form: 'forms',
  view: 'views',
  page: 'pages',
  runtime: '',
  release: 'releases',
  'app-perm': 'permissions',
  'app-setting': 'settings',
  webhooks: 'webhooks',
  'admin-dictionaries': 'dictionaries'
};

const RELEASE_TABS = new Set<ReleaseTab>(['preflight', 'migration', 'history', 'versions']);

/** 构建目标 URL；应用内页面必须带 appId，全局页面忽略 appId。 */
export function buildPath(key: NavKey, appId?: string | null, query?: RouteQuery): string {
  const segment = SEGMENT_BY_KEY[key];
  let path: string;
  if (segment === null) {
    path = globalPathOf(key);
  } else {
    path = `/apps/${encodeURIComponent(appId ?? '')}${segment ? `/${segment}` : ''}`;
  }
  const search = new URLSearchParams();
  if (query?.formId) search.set('form', query.formId);
  if (query?.viewId) search.set('view', query.viewId);
  if (query?.menuId) search.set('menu', query.menuId);
  if (query?.tableId) search.set('table', query.tableId);
  if (query?.recordId) search.set('record', query.recordId);
  if (query?.approvalId) search.set('approval', query.approvalId);
  if (query?.mode && query.mode !== 'runtime') search.set('mode', query.mode);
  if (query?.tab && query.tab !== 'preflight') search.set('tab', query.tab);
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

function globalPathOf(key: NavKey): string {
  for (const [path, candidate] of Object.entries(GLOBAL_PATHS)) {
    if (candidate === key) return path;
  }
  return '/apps';
}

/** 解析当前 location；未知路径返回 null（由调用方渲染 404）。 */
export function parseRoute(location: { pathname: string; search: string }): ParsedRoute | null {
  const pathname = normalize(location.pathname);
  if (pathname === '' || pathname === '/') {
    // 根路径等价于应用中心（调用方会 replace 跳转，避免 URL 停留在根路径）。
    return parseQuery('apps', null, location.search);
  }
  const direct = GLOBAL_PATHS[pathname];
  if (direct) return parseQuery(direct, null, location.search);

  const segments = pathname.split('/').filter(Boolean);
  if (segments[0] !== 'apps') return null;
  if (segments.length === 1) return parseQuery('apps', null, location.search);
  if (segments.length > 3) return null;
  const appId = decodeURIComponent(segments[1] ?? '');
  if (!appId) return null;
  const key = APP_SEGMENTS[segments[2] ?? ''];
  if (!key) return null;
  return parseQuery(key, appId, location.search);
}

function parseQuery(key: NavKey, appId: string | null, search: string): ParsedRoute {
  const params = new URLSearchParams(search);
  const mode = params.get('mode') === 'preview' ? 'preview' : 'runtime';
  const tabParam = params.get('tab') as ReleaseTab | null;
  return {
    key,
    appId,
    formId: params.get('form'),
    viewId: params.get('view'),
    menuId: params.get('menu'),
    tableId: params.get('table'),
    recordId: params.get('record'),
    approvalId: params.get('approval'),
    mode,
    tab: tabParam && RELEASE_TABS.has(tabParam) ? tabParam : 'preflight'
  };
}

function normalize(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith('/')) return pathname.slice(0, -1);
  return pathname;
}

/**
 * 路由切换是否属于「上下文变化」：改变页面/应用/深链目标的导航需要在草稿未保存时拦截；
 * table/tab 这类 replace 同步的 query 变化不算（只切换焦点或页签，不丢草稿）。
 */
export function isContextChange(
  current: { pathname: string; search: string },
  next: { pathname: string; search: string }
): boolean {
  if (normalize(current.pathname) !== normalize(next.pathname)) return true;
  const a = new URLSearchParams(current.search);
  const b = new URLSearchParams(next.search);
  return ['form', 'view', 'menu', 'record', 'approval', 'mode'].some(
    (param) => (a.get(param) ?? '') !== (b.get(param) ?? '')
  );
}

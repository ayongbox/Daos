import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode
} from 'react';
import {
  App as AntApp,
  Avatar,
  Button,
  Divider,
  Dropdown,
  Result,
  Space,
  Tooltip,
  Typography
} from 'antd';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import {
  EyeOutlined,
  HistoryOutlined,
  LoadingOutlined,
  LogoutOutlined,
  PlusOutlined,
  SaveOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { SkeletonCard, tokens } from '@daos/ui';
import { AppShell, type AppNavNode } from '@daos/app-shell';
import { ApiError } from '@daos/sdk';
import type { SchemaApp } from '@daos/metadata';
import {
  api,
  errorText,
  type AppSummary,
  type ApprovalTaskEntry,
  type FieldTypeTemplate,
  type HealthIssue,
  type ReleaseRepairRoute
} from '../api';
import { AdminAudit } from '../admin/AdminAudit';
import { AdminApiKeys } from '../admin/AdminApiKeys';
import { AdminAuth } from '../admin/AdminAuth';
import { AdminBusinessDomains } from '../admin/AdminBusinessDomains';
import { AdminDepartments } from '../admin/AdminDepartments';
import { AdminDictionaries } from '../admin/AdminDictionaries';
import { AdminMembers } from '../admin/AdminMembers';
import { AdminTenant } from '../admin/AdminTenant';
import { AdminWebhooks } from '../admin/AdminWebhooks';
import {
  AppCenter,
  AppCenterStatus,
  AppCenterToolbar,
  useAppCenterFilters,
  type AppOpenTarget
} from '../app/AppCenter';
import { AppCreateWizard, type CreateSource } from '../app/create/AppCreateWizard';
import { AppPermissions } from '../app/settings/AppPermissions';
import { AppRuntime } from '../app/AppRuntime';
import { draftMenuList } from '../app/menuGroups';
import { AppSettings } from '../app/settings/AppSettings';
import { AppEditShell } from './AppEditShell';
import { AppWorkbench } from '../app/workbench/AppWorkbench';
import type { HealthGroupKey } from '../app/settings/AppHealthPanel';
import { CommandPalette } from './CommandPalette';
import { ComponentGallery } from './ComponentGallery';
import { FormDesigner } from '../form/FormDesigner';
import { ModelCanvas } from '../model/ModelCanvas';
import { PageDesigner } from '../page/PageDesigner';
import { ReleasePanel, type ReleasePanelTab } from '../release/ReleasePanel';
import { ViewDesigner } from '../view/ViewDesigner';
import { TaskCenterPage } from '../runtime/tasks/TaskCenterPage';
import { removeRecentApp, touchRecentApp } from '../app/recentApps';
import {
  buildPath,
  buildRunPath,
  isContextChange,
  parseRoute,
  type NavKey
} from '../routing/routes';
import { now } from '../shared/schemaFactory';


/**
 * 全局导航树：顶部全局栏展示六个顶层模块，左侧应用导航展示完整分组树，两处联动切换。
 * 「应用中心」不带左侧菜单，点击直接进入应用列表；应用级菜单全部收进「应用设计」分组。
 * 未开发的能力保留「规划中」占位，不提供点击行为。
 */
const NAV_ITEMS: AppNavNode[] = [
  { key: 'apps', label: '应用中心' },
  {
    key: 'collaboration',
    label: '协作',
    children: [{ key: 'tasks', label: '我的任务' }]
  },
  {
    key: 'design',
    label: '应用设计',
    children: [
      { key: 'home', label: '工作台' },
      { key: 'model', label: '数据建模' },
      { key: 'form', label: '表单设计' },
      { key: 'view', label: '视图与报表' },
      { key: 'page', label: '页面' },
      { key: 'components', label: '组件预览' },
      { key: 'app-perm', label: '权限与成员' },
      { key: 'admin-dictionaries', label: '数据字典' },
      { key: 'webhooks', label: 'Webhook' },
      { key: 'app-setting', label: '应用设置' }
    ]
  },
  {
    key: 'automation',
    label: '逻辑与自动化',
    children: [{ key: 'flow', label: '流程设计', ready: false }]
  },
  {
    key: 'release-run',
    label: '发布与运行',
    children: [
      { key: 'runtime', label: '预览' },
      { key: 'release', label: '版本与发布' }
    ]
  },
  {
    key: 'platform',
    label: '平台管理',
    children: [
      { key: 'admin-members', label: '成员管理' },
      { key: 'admin-departments', label: '部门管理' },
      { key: 'admin-business-domains', label: '业务域管理' },
      { key: 'admin-tenant', label: '租户设置' },
      { key: 'admin-auth', label: '认证设置' },
      { key: 'admin-api-keys', label: '开放 API' },
      { key: 'admin-audit', label: '审计日志' }
    ]
  }
];

/** 需要先选择应用才能进入的导航项。 */
const APP_SCOPED_KEYS = new Set<NavKey>([
  'home',
  'app-perm',
  'app-setting',
  'model',
  'form',
  'view',
  'page',
  'runtime',
  'release',
  'webhooks',
  'admin-dictionaries'
]);

const NAV_LABELS: Record<NavKey, string> = {
  apps: '应用列表',
  tasks: '我的任务',
  home: '工作台',
  'app-perm': '权限与成员',
  'app-setting': '应用设置',
  model: '数据建模',
  form: '表单设计',
  view: '视图与报表',
  page: '页面',
  runtime: '预览',
  run: '运行',
  release: '版本与发布',
  components: '组件预览',
  webhooks: 'Webhook',
  'admin-members': '成员管理',
  'admin-departments': '部门管理',
  'admin-business-domains': '业务域管理',
  'admin-dictionaries': '数据字典',
  'admin-tenant': '租户设置',
  'admin-auth': '认证设置',
  'admin-api-keys': '开放 API',
  'admin-audit': '审计日志'
};

/** 顶栏展示草稿动作按钮（预览迁移/迁移历史/保存草稿/发布）的导航项。 */
const DRAFT_ACTION_KEYS = new Set<NavKey>(['home', 'model', 'form', 'view', 'page', 'release']);

/** 顶栏设计器页签（设计稿 .dtabs，图标 i-table/i-form/i-layout）：同一应用下三个设计器一键切换。 */
const DESIGNER_TABS: Array<{ key: NavKey; label: string; icon: ReactNode }> = [
  {
    key: 'model',
    label: '数据建模器',
    icon: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M3 10h18M10 10v10" />
      </>
    )
  },
  {
    key: 'form',
    label: '表单设计器',
    icon: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 9h10M7 13h6" />
      </>
    )
  },
  {
    key: 'page',
    label: '页面设计器',
    icon: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M3 10h18M12 10v10" />
      </>
    )
  }
];

/** 顶栏搜索触发器的 ⌘K 键帽：20×20 方块（设计稿 .searchtrig .kbd）。 */
const KBD_STYLE = {
  width: 20,
  height: 20,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: `1px solid ${tokens.colorBorder}`,
  borderRadius: 4,
  fontSize: 12,
  color: tokens.colorTextSecondaryStrong,
  background: tokens.colorBgContainer,
  fontFamily: 'inherit',
  flexShrink: 0
} as const;

/** 底部状态区的即时草稿体检：编码重复、空表等结构问题，不替代迁移预览。 */
function validateDraft(app: SchemaApp): string[] {
  const issues: string[] = [];
  const tableCodes = new Map<string, number>();
  for (const table of app.tables) {
    tableCodes.set(table.code, (tableCodes.get(table.code) ?? 0) + 1);
    const fields = table.fields.filter((field) => !field.deleted);
    if (fields.length === 0) issues.push(`「${table.displayName}」没有字段`);
    const fieldCodes = new Map<string, number>();
    for (const field of fields) {
      fieldCodes.set(field.code, (fieldCodes.get(field.code) ?? 0) + 1);
    }
    for (const [code, count] of fieldCodes) {
      if (count > 1) issues.push(`「${table.displayName}」字段编码重复：${code}`);
    }
  }
  for (const [code, count] of tableCodes) {
    if (count > 1) issues.push(`数据表编码重复：${code}`);
  }
  return issues;
}

export function ModelerPage({ onLogout, displayName }: { onLogout: () => void; displayName?: string }) {
  const { message, modal } = AntApp.useApp();
  const [apps, setApps] = useState<AppSummary[]>([]);
  const [appsLoading, setAppsLoading] = useState(true);
  const [appsError, setAppsError] = useState<string | null>(null);
  const appCenterFilters = useAppCenterFilters();
  const navigate = useNavigate();
  const location = useLocation();
  // URL 是导航状态的单一事实来源：页面、应用、深链目标全部由路由派生。
  const route = useMemo(() => parseRoute(location), [location]);
  const appId = route?.appId ?? null;
  const selectedKey: NavKey = route?.key ?? 'apps';
  const formInitialId = route?.query.formId ?? null;
  const viewInitialId = route?.query.viewId ?? null;
  const pageInitialId = route?.query.menuId ?? null;
  const runtimeMenuId = route?.query.menuId ?? null;
  const releaseTab: ReleasePanelTab = route?.query.tab ?? 'preflight';
  const [draft, setDraft] = useState<SchemaApp | null>(null);
  const [fieldTypes, setFieldTypes] = useState<FieldTypeTemplate[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [searchSignal, setSearchSignal] = useState(0);
  /** 保存草稿成功后递增，供 ModelCanvas 刷新迁移预览。 */
  const [draftSaveSeq, setDraftSaveSeq] = useState(0);

  const [appModal, setAppModal] = useState<{ step?: number; source?: CreateSource } | null>(null);

  // 预览态：菜单取自草稿结构（含分组），受控选中，未发布也能预览。
  const previewMenus = useMemo(() => (draft ? draftMenuList(draft) : []), [draft]);
  const [previewMenuId, setPreviewMenuId] = useState<string | null>(null);
  const [previewViewId, setPreviewViewId] = useState<string | null>(null);

  // 切换应用时重置预览选中；URL ?menu= 深链可直达指定页面。
  useEffect(() => {
    setPreviewMenuId(null);
    setPreviewViewId(null);
  }, [appId]);
  useEffect(() => {
    if (runtimeMenuId) setPreviewMenuId(runtimeMenuId);
  }, [runtimeMenuId]);

  // 聚焦表：URL ?table= 优先，缺省聚焦第一张表；表被删除后自动回退。
  const selectedTableId =
    route?.query.tableId && draft?.tables.some((table) => table.id === route.query.tableId)
      ? route.query.tableId
      : draft?.tables[0]?.id ?? null;
  /** 任务深链重放计数：同一任务连点两次时 nonce 递增触发重放。 */
  const deepLinkSeq = useRef(0);
  /** 删除应用等已决定放弃草稿的跳转：跳过 dirty 拦截。 */
  const skipNextBlock = useRef(false);
  /** 同一个 blocked 状态只弹一次确认框。 */
  const handledBlock = useRef(false);
  const prevNavKey = useRef(selectedKey);

  // 草稿未保存时拦截一切上下文切换（含浏览器前进/后退）；blocker 是唯一拦截点。
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      !skipNextBlock.current &&
      Boolean(dirty && draft) &&
      isContextChange(currentLocation, nextLocation)
  );

  /** 重新拉取应用列表，用于发布或返回列表时刷新发布状态。 */
  function refreshApps() {
    api
      .listApps()
      .then((list) => {
        setApps(list);
        setAppsError(null);
      })
      .catch((cause) => setAppsError(errorText(cause, '应用列表加载失败') ?? '应用列表加载失败'))
      .finally(() => setAppsLoading(false));
  }

  useEffect(() => {
    refreshApps();
    api.fieldTypes().then(setFieldTypes).catch(showError);
  }, []);

  // 全局 ⌘K / Ctrl+K：任意页面唤起命令面板。
  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((previous) => !previous);
      }
    }
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, []);

  // blocked 处理：确认放行、取消复位。POP 取消后地址栏可能已变化，补一次 replace 回到当前路由兜底。
  useEffect(() => {
    if (blocker.state !== 'blocked') {
      handledBlock.current = false;
      skipNextBlock.current = false;
      return;
    }
    if (handledBlock.current) return;
    handledBlock.current = true;
    // 用 antd 确认框而非 window.confirm：嵌入式环境的 confirm 是异步 shim，无法同步取值。
    modal.confirm({
      title: '当前草稿未保存，确认离开？',
      content: '离开后未保存的结构修改将丢失。',
      okText: '离开',
      cancelText: '取消',
      onOk: () => blocker.proceed(),
      onCancel: () => {
        blocker.reset();
        // POP 取消后地址栏可能已变化，强制回到当前路由兜底。
        navigate(location.pathname + location.search, { replace: true });
      }
    });
  }, [blocker, location, navigate, modal]);

  // 根路径统一 replace 到应用中心，避免地址栏停留在无语义的根路径。
  useEffect(() => {
    if (location.pathname === '/' || location.pathname === '') {
      navigate(buildPath('apps'), { replace: true });
    }
  }, [location.pathname, navigate]);

  // 回到应用列表时刷新列表（发布状态等可能已变化）。
  useEffect(() => {
    if (selectedKey === 'apps' && prevNavKey.current !== 'apps') refreshApps();
    prevNavKey.current = selectedKey;
  }, [selectedKey]);

  // 已删除的应用不再拉取草稿，避免删除瞬间的竞态把 403 提示弹到用户面前。
  const deletedApps = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!appId) {
      setDraft(null);
      setDirty(false);
      return;
    }
    setLoading(true);
    // 应用已切换（blocker 已确认或初始加载）：旧草稿作废。
    setDirty(false);
    api
      .draft(appId)
      .then((value) => {
        setDraft({ ...value, views: value.views ?? [], menus: value.menus ?? [] });
        setDirty(false);
      })
      .catch((cause) => {
        if (cause instanceof ApiError && cause.status === 403 && deletedApps.current.has(appId)) {
          return;
        }
        showError(cause);
      })
      .finally(() => setLoading(false));
  }, [appId]);

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  /** 切换应用或返回应用列表；未保存草稿由 blocker 统一拦截。 */
  function switchApp(nextAppId: string | null) {
    if (nextAppId === appId) return;
    if (nextAppId === null) {
      navigate(buildPath('apps'));
      return;
    }
    touchRecentApp(nextAppId);
    navigate(buildPath('home', nextAppId));
  }

  /** 应用中心入口：设计进工作台，预览进设计预览页，运行打开独立运行外壳。 */
  function openApp(targetAppId: string, target: AppOpenTarget) {
    touchRecentApp(targetAppId);
    if (target === 'design') navigate(buildPath('home', targetAppId));
    else if (target === 'settings') navigate(buildPath('app-setting', targetAppId));
    else if (target === 'run') navigate(buildRunPath(targetAppId));
    else navigate(buildPath('runtime', targetAppId));
  }

  async function openApprovalTask(entry: ApprovalTaskEntry) {
    const detail = await api.approvalInstance(entry.instance.appId, entry.instance.id);
    if (
      detail.instance.tableId !== entry.instance.tableId ||
      detail.instance.recordId !== entry.instance.recordId
    ) {
      throw new Error('任务关联的审批记录已变化，请刷新任务列表');
    }
    touchRecentApp(entry.instance.appId);
    deepLinkSeq.current += 1;
    navigate(
      buildRunPath(entry.instance.appId, {
        tableId: detail.instance.tableId,
        recordId: detail.instance.recordId,
        approvalId: detail.instance.id
      }),
      { state: { nonce: deepLinkSeq.current } }
    );
  }

  async function reloadDraft(targetAppId: string) {
    const value = await api.draft(targetAppId);
    setDraft({ ...value, views: value.views ?? [], menus: value.menus ?? [] });
    setDirty(false);
  }

  async function saveDraft() {
    if (!draft) return;
    const timestamp = now();
    const payload: SchemaApp = {
      ...draft,
      updatedAt: timestamp,
      updatedBy: 'console',
      tables: draft.tables.map((table) => ({ ...table, updatedAt: timestamp, updatedBy: 'console' }))
    };
    setLoading(true);
    try {
      await api.saveDraft(draft.id, payload);
      setDraft(payload);
      setDirty(false);
      setDraftSaveSeq((value) => value + 1);
      message.success('草稿已保存');
    } catch (cause) {
      showError(cause);
    } finally {
      setLoading(false);
    }
  }

  /** 创建向导完成（含初始化结构）后进入新应用工作台。 */
  function appCreated(created: AppSummary) {
    setApps((previous) => [...previous, created]);
    setAppModal(null);
    touchRecentApp(created.id);
    navigate(buildPath('home', created.id));
    message.success('应用已创建');
  }

  async function deleteApp(id: string) {
    try {
      await api.deleteApp(id);
      deletedApps.current.add(id);
      removeRecentApp(id);
      setApps((previous) => previous.filter((item) => item.id !== id));
      setDraft(null);
      setDirty(false);
      skipNextBlock.current = true;
      navigate(buildPath('apps'));
      message.success('应用已删除');
    } catch (cause) {
      showError(cause);
    }
  }

  /** 应用中心「恢复」：归档应用重新出现在画廊，运行端恢复可写。 */
  async function restoreApp(id: string) {
    try {
      await api.restoreApp(id);
      refreshApps();
      message.success('应用已恢复');
    } catch (cause) {
      showError(cause);
    }
  }

  /** 切换主导航并携带深链目标（form/view/menu/table），深链参数随 URL 编码、刷新可恢复。 */
  function openSection(
    key: NavKey,
    deepLink?: { formId?: string; viewId?: string; menuId?: string; tableId?: string }
  ) {
    navigate(
      buildPath(key, appId, {
        formId: deepLink?.formId,
        viewId: deepLink?.viewId,
        menuId: deepLink?.menuId,
        // 回到建模页时沿用当前聚焦表，避免焦点意外跳回第一张表。
        tableId: deepLink?.tableId ?? (key === 'model' ? route?.query.tableId ?? undefined : undefined)
      })
    );
  }

  /** 健康检查条目 → 对应设计器的修复位置。 */
  function repairHealth(group: HealthGroupKey, issue: HealthIssue) {
    switch (group) {
      case 'unboundPages':
        openSection('page', { menuId: issue.targetId });
        break;
      case 'invalidFieldRefs': {
        const isView = (draft?.views ?? []).some((view) => view.id === issue.targetId);
        openSection(isView ? 'view' : 'model', isView ? { viewId: issue.targetId } : { tableId: issue.targetId });
        break;
      }
      case 'incompleteForms':
        openSection('form', { formId: issue.targetId });
        break;
      case 'permissionIssues':
        openSection('app-perm');
        break;
      case 'unpublishedChanges':
        openRelease('preflight');
        break;
    }
  }

  function openRelease(tab: ReleasePanelTab) {
    navigate(buildPath('release', appId, { tab }));
  }

  function repairRelease(
    target: Exclude<ReleaseRepairRoute, 'migration'>,
    targetId?: string | null
  ) {
    if (target === 'model' && targetId && draft) {
      const targetTable = draft.tables.find((table) => table.id === targetId);
      openSection('model', { tableId: targetTable?.id ?? draft.tables[0]?.id });
      return;
    }
    openSection(target);
  }

  // 管理后台已并入「平台管理」模块；进入模块只切换内容，草稿状态保持不变
  const nav: AppNavNode[] = NAV_ITEMS.map((group) => ({
    ...group,
    children: group.children?.map((item) =>
      APP_SCOPED_KEYS.has(item.key as NavKey) && appId === null ? { ...item, disabled: true } : item
    )
  }));
  const summary = apps.find((app) => app.id === appId) ?? null;
  const issues = draft ? validateDraft(draft) : [];
  // 应用编辑全部页面走独立壳（无左侧菜单、专属顶栏）；全局管理页保留 AppShell。
  const inAppEdit = appId !== null && APP_SCOPED_KEYS.has(selectedKey);
  // 应用不存在或无权访问：列表加载完成后仍找不到才兜底，加载中保持骨架屏。
  const appMissing = appId !== null && !appsLoading && !appsError && !summary && !draft && !loading;

  if (!route) {
    return (
      <Result
        status="404"
        title="404"
        subTitle="页面不存在或地址无效"
        extra={
          <Button type="primary" onClick={() => navigate(buildPath('apps'))}>
            返回应用列表
          </Button>
        }
      />
    );
  }

  return (
    <Shell
      app={
        inAppEdit && appId
          ? {
              appId,
              appName: draft?.displayName ?? summary?.displayName ?? '应用',
              capabilityLabel:
                selectedKey === 'home' || DESIGNER_TABS.some((tab) => tab.key === selectedKey)
                  ? undefined
                  : NAV_LABELS[selectedKey],
              fill: selectedKey === 'home' || selectedKey === 'form',
              hideSearch: selectedKey === 'form',
              versionsOpen,
              onVersionsOpenChange: setVersionsOpen,
              onBackToApps: () => switchApp(null),
              onBackToHome: () => openSection('home'),
              onOpenSearch: () => setPaletteOpen(true),
              onGoRelease: () => openRelease('history'),
              onRefresh: () => {
                refreshApps();
                reloadDraft(appId).catch(showError);
              },
              displayName,
              onLogout
            }
          : undefined
      }
      title={
        <Space size={12} align="center">
          {/* 设计稿顶栏品牌字标：D·a（主色）·os，后接 1×24 竖分隔 */}
          <span style={{ fontSize: tokens.fontSizeHeading, fontWeight: 600, letterSpacing: 0.2 }}>
            D<em style={{ fontStyle: 'normal', color: tokens.colorPrimary }}>a</em>os
          </span>
          <span style={{ width: 1, height: 24, background: tokens.colorBorder, flexShrink: 0 }} />
        </Space>
      }
      nav={nav}
      selectedKey={selectedKey}
      onSelect={(key) => {
        openSection(key as NavKey);
      }}
      headerExtra={
        <Space size={12} align="center">
          {selectedKey === 'apps' ? (
            <>
              {/* 设计稿 .searchtrig：216×32、fill 底、⌘K 键帽靠右 */}
              <button
                type="button"
                className="daos-searchtrig"
                title="聚焦搜索框"
                onClick={() => setPaletteOpen(true)}
                style={
                  {
                    width: 216,
                    height: 32,
                    padding: '0 8px 0 10px',
                    border: `1px solid ${tokens.colorBorder}`,
                    borderRadius: tokens.radiusSm,
                    background: tokens.colorFillTertiary,
                    color: tokens.colorTextSecondaryStrong,
                    fontSize: 13,
                    fontFamily: 'inherit',
                    display: 'inline-flex',
                    alignItems: 'center',
                    verticalAlign: 'middle',
                    gap: 8,
                    cursor: 'pointer',
                    ...({
                      '--dd-t1': tokens.colorTextPrimary,
                      '--dd-t3': tokens.colorTextTertiaryStrong
                    } as CSSProperties)
                  } as CSSProperties
                }
              >
                <SearchOutlined style={{ fontSize: 16 }} />
                <span>搜索</span>
                <span style={{ ...KBD_STYLE, marginLeft: 'auto' }}>⌘</span>
                <span style={{ ...KBD_STYLE, marginLeft: -4 }}>K</span>
              </button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setAppModal({})}>
                新建应用
              </Button>
            </>
          ) : null}
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            menu={{
              items: [
                { key: 'name', label: displayName || '用户', disabled: true },
                { type: 'divider' },
                { key: 'logout', label: '退出登录', icon: <LogoutOutlined /> }
              ],
              onClick: ({ key }) => {
                if (key === 'logout') onLogout();
              }
            }}
          >
            <Avatar
              size={28}
              style={{
                cursor: 'pointer',
                background: tokens.colorPrimaryBg,
                color: tokens.colorPrimary,
                fontSize: 13,
                fontWeight: 500
              }}
            >
              {(displayName || '?').trim().charAt(0).toUpperCase()}
            </Avatar>
          </Dropdown>
        </Space>
      }
      tabs={
        inAppEdit && appId
          ? DESIGNER_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                className={`daos-dtab${selectedKey === tab.key ? ' on' : ''}`}
                onClick={() => openSection(tab.key)}
              >
                <svg
                  width={16}
                  height={16}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flex: 'none' }}
                  aria-hidden="true"
                >
                  {tab.icon}
                </svg>
                {tab.label}
              </button>
            ))
          : undefined
      }
      actions={
        appId && draft && selectedKey !== 'home' && DRAFT_ACTION_KEYS.has(selectedKey) ? (
          <Space size={8} style={{ flex: 'none' }}>
            <Tooltip title="预览迁移">
              <button
                type="button"
                aria-label="预览迁移"
                onClick={() => openRelease('migration')}
                className="daos-tbtn"
              >
                <EyeOutlined />
              </button>
            </Tooltip>
            <Tooltip title="迁移历史">
              <button
                type="button"
                aria-label="迁移历史"
                onClick={() => openRelease('history')}
                className="daos-tbtn"
              >
                <HistoryOutlined />
              </button>
            </Tooltip>
            <Tooltip title={dirty ? '保存草稿' : '没有待保存的改动'}>
              <span style={{ display: 'inline-flex' }}>
                <button
                  type="button"
                  aria-label="保存草稿"
                  onClick={saveDraft}
                  disabled={!dirty || loading}
                  className="daos-tbtn"
                >
                  {loading ? <LoadingOutlined spin /> : <SaveOutlined />}
                </button>
              </span>
            </Tooltip>
            <Tooltip title={dirty ? '请先保存草稿' : undefined}>
              <Button type="primary" onClick={() => openRelease('preflight')} disabled={dirty}>
                发布
              </Button>
            </Tooltip>
          </Space>
        ) : undefined
      }
      toolbar={
        selectedKey === 'home' ? undefined : selectedKey === 'apps' ? (
          <AppCenterToolbar apps={apps} filters={appCenterFilters} focusSignal={searchSignal} />
        ) : DRAFT_ACTION_KEYS.has(selectedKey) ? undefined : (
          <Typography.Text strong>{NAV_LABELS[selectedKey]}</Typography.Text>
        )
      }
      status={
        selectedKey === 'home' ? undefined : selectedKey === 'apps' ? (
          <AppCenterStatus apps={apps} />
        ) : appId && draft ? (
          <>
            <span>
              保存状态：
              <span style={{ color: dirty ? tokens.colorWarning : tokens.colorSuccess }}>
                {dirty ? '未保存' : '已保存'}
              </span>
            </span>
            <Divider type="vertical" style={{ margin: 0 }} />
            <Tooltip title={issues.length > 0 ? issues.join('；') : undefined}>
              <span>
                校验：
                <span style={{ color: issues.length === 0 ? tokens.colorSuccess : tokens.colorWarning }}>
                  {issues.length === 0 ? '通过' : `${issues.length} 个问题`}
                </span>
              </span>
            </Tooltip>
            <Divider type="vertical" style={{ margin: 0 }} />
            <span>
              版本：
              <span style={{ color: tokens.colorTextPrimary }}>
                {summary && summary.activeReleaseVersion > 0 ? `v${summary.activeReleaseVersion}` : '未发布'}
              </span>
            </span>
          </>
        ) : undefined
      }
    >
      {selectedKey === 'apps' ? (
            <div style={{ padding: '0 8px 4px' }}>
              <AppCenter
                apps={apps}
                filters={appCenterFilters}
                loading={appsLoading}
                error={appsError}
                onRetry={refreshApps}
                onCreate={() => setAppModal({})}
                onOpen={openApp}
                onDelete={deleteApp}
                onRestore={restoreApp}
              />
            </div>
          ) : selectedKey === 'tasks' ? (
            <TaskCenterPage apps={apps} onOpenTask={openApprovalTask} />
          ) : selectedKey === 'admin-members' ? (
            <AdminMembers />
          ) : selectedKey === 'admin-departments' ? (
            <AdminDepartments />
          ) : selectedKey === 'admin-business-domains' ? (
            <AdminBusinessDomains />
          ) : selectedKey === 'admin-tenant' ? (
            <AdminTenant />
          ) : selectedKey === 'admin-auth' ? (
            <AdminAuth />
          ) : selectedKey === 'admin-api-keys' ? (
            <AdminApiKeys />
          ) : selectedKey === 'admin-audit' ? (
            <AdminAudit />
          ) : selectedKey === 'components' ? (
            <ComponentGallery />
          ) : !draft ? (
            appMissing ? (
              <Result
                status="404"
                title="应用不存在"
                subTitle="应用不存在或无访问权限"
                extra={
                  <Button type="primary" onClick={() => navigate(buildPath('apps'))}>
                    返回应用列表
                  </Button>
                }
              />
            ) : (
              <SkeletonCard rows={4} />
            )
          ) : selectedKey === 'app-perm' ? (
            <AppPermissions appId={draft.id} appName={draft.displayName} />
          ) : selectedKey === 'admin-dictionaries' ? (
            <AdminDictionaries appId={draft.id} />
          ) : selectedKey === 'webhooks' ? (
            <AdminWebhooks appId={draft.id} appName={draft.displayName} />
          ) : selectedKey === 'app-setting' ? (
            <AppSettings
              app={draft}
              summary={summary}
              onSaved={(next) => {
                // 只回写设置相关字段，避免覆盖建模页尚未保存的结构编辑。
                setDraft((current) =>
                  current
                    ? {
                        ...current,
                        displayName: next.displayName,
                        description: next.description,
                        icon: next.icon,
                        storageMode: next.storageMode,
                        shareable: next.shareable,
                        defaultRoleCode: next.defaultRoleCode,
                        archivedAt: next.archivedAt,
                        updatedAt: next.updatedAt
                      }
                    : next
                );
                refreshApps();
              }}
              onDeleted={() => {
                deletedApps.current.add(draft.id);
                removeRecentApp(draft.id);
                setDraft(null);
                setDirty(false);
                skipNextBlock.current = true;
                navigate(buildPath('apps'));
                refreshApps();
              }}
              onOpenReleases={() => openSection('release')}
              onImportMetadata={() => setAppModal({ step: 1, source: 'import' })}
            />
          ) : selectedKey === 'home' ? (
                <AppWorkbench
                  app={draft}
                  summary={summary}
                  onOpenCapability={(next) => openSection(next)}
                  onOpenPage={(menuId) => openSection('runtime', { menuId })}
                  onOpenTable={(tableId) => openSection('model', { tableId })}
                  onOpenForm={(formId) => openSection('form', { formId })}
                  onOpenView={(viewId) => openSection('view', { viewId })}
                  onOpenPermission={() => openSection('app-perm')}
                  onOpenRelease={(tab) => openRelease(tab)}
                  onOpenTasks={() => openSection('tasks')}
                  onOpenVersions={() => setVersionsOpen(true)}
                  onRepairHealth={repairHealth}
                />
              ) : selectedKey === 'form' ? (
                <FormDesigner
                  draft={draft}
                  initialFormId={formInitialId}
                  onChange={(forms) => {
                    setDraft((previous) => (previous ? { ...previous, forms } : previous));
                    setDirty(true);
                  }}
                  onTablesChange={(tables) => {
                    setDraft((previous) => (previous ? { ...previous, tables } : previous));
                    setDirty(true);
                  }}
                />
              ) : selectedKey === 'view' ? (
                <ViewDesigner
                  app={draft}
                  initialViewId={viewInitialId}
                  onChange={(next) => {
                    setDraft(next);
                    setDirty(true);
                  }}
                />
              ) : selectedKey === 'page' ? (
                <PageDesigner
                  app={draft}
                  initialMenuId={pageInitialId}
                  onChange={(next) => {
                    setDraft(next);
                    setDirty(true);
                  }}
                />
              ) : selectedKey === 'runtime' ? (
                /* 走到这里的前提是 draft 已按 appId 加载，二者生命周期一致 */
                <AppRuntime
                  appId={appId!}
                  variant="preview"
                  draft={draft}
                  menus={previewMenus}
                  selectedMenuId={previewMenuId}
                  onSelectMenu={(menuId) => {
                    setPreviewMenuId(menuId);
                    setPreviewViewId(null);
                  }}
                  selectedViewId={previewViewId}
                  onSelectView={setPreviewViewId}
                  archived={Boolean(summary?.archived)}
                />
              ) : selectedKey === 'release' ? (
                <ReleasePanel
                  app={draft}
                  summary={summary}
                  activeTab={releaseTab}
                  onTabChange={(tab) =>
                    navigate(buildPath('release', appId, { tab }), { replace: true })
                  }
                  onRepair={repairRelease}
                  onRefreshSummary={refreshApps}
                  onRefreshDraft={() => reloadDraft(draft.id)}
                />
              ) : (
                <ModelCanvas
                  app={draft}
                  fieldTypes={fieldTypes}
                  focusTableId={selectedTableId}
                  refreshToken={draftSaveSeq}
                  onChange={(next) => {
                    setDraft(next);
                    setDirty(true);
                  }}
                  onOpenPages={() => openSection('page')}
                />
              )}

      <CommandPalette
        open={paletteOpen}
        apps={apps}
        currentAppId={appId}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(key) => {
          openSection(key as NavKey);
        }}
        onSelectApp={switchApp}
        onCreateApp={() => setAppModal({})}
        onSearchApps={() => {
          navigate(buildPath('apps'));
          setSearchSignal((previous) => previous + 1);
        }}
      />

      <AppCreateWizard
        open={appModal !== null}
        apps={apps}
        fieldTypes={fieldTypes}
        initialStep={appModal?.step}
        initialSource={appModal?.source}
        onCancel={() => setAppModal(null)}
        onCreated={appCreated}
      />

    </Shell>
  );
}

/**
 * 壳切换：传 app 时应用编辑页走 AppEditShell（独立顶栏、无左侧菜单，toolbar/status 为共享槽），
 * 否则全局页走 AppShell。内容树只保留一份。
 */
function Shell({
  app,
  actions,
  tabs,
  children,
  ...global
}: {
  app?: {
    appId: string;
    appName: string;
    capabilityLabel?: string;
    fill?: boolean;
    versionsOpen: boolean;
    onVersionsOpenChange: (open: boolean) => void;
    onBackToApps: () => void;
    onBackToHome: () => void;
    onOpenSearch: () => void;
    onGoRelease: () => void;
    onRefresh: () => void;
    displayName?: string;
    onLogout: () => void;
    hideSearch?: boolean;
  };
  actions?: ReactNode;
  tabs?: ReactNode;
  children: ReactNode;
} & Omit<ComponentProps<typeof AppShell>, 'children'>) {
  if (app) {
    return (
      <AppEditShell {...app} actions={actions} tabs={tabs} toolbar={global.toolbar} status={global.status}>
        {children}
      </AppEditShell>
    );
  }
  return <AppShell {...(global as ComponentProps<typeof AppShell>)}>{children}</AppShell>;
}

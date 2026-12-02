import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Button, Divider, Dropdown, Typography } from 'antd';
import { LogoutOutlined } from '@ant-design/icons';
import { AppIcon, EmptyState, ErrorState, SkeletonCard, StatusTag, tokens } from '@daos/ui';
import { api, errorText, type MenuSummary, type ViewSummary } from '../api';
import { AppRuntime, type RuntimeRecordDeepLink } from '../app/AppRuntime';
import { buildPath, buildRunPath, parseRoute, DEFAULT_GROUP_ID, type RunTarget } from '../routing/routes';

interface RunTargetResolved {
  groupId: string;
  menuId: string;
  viewId: string | null;
}

/**
 * 把 URL 尾段消歧为定位目标（未分组页面省略分组段）：
 * 1 段=页面；2 段=首段是分组则「分组+页面」，否则「页面+视图」；3 段=分组+页面+视图。
 */
function resolveRunTail(menus: MenuSummary[], tail: readonly string[]): RunTarget {
  const [first, second, third] = tail;
  if (!first) return {};
  if (!second) return { menuId: first };
  if (third) return { groupId: first, menuId: second, viewId: third };
  const isGroup = menus.some((menu) => menu.menuType === 'GROUP' && menu.menuId === first);
  return isGroup ? { groupId: first, menuId: second } : { menuId: first, viewId: second };
}

/**
 * 解析 URL 指向的菜单，缺省/失效时自动分配默认分组/页面/视图：
 * 分组段缺失或失效取叶子所属分组，否则取 DEFAULT_GROUP_ID；
 * 纯视图页补齐视图段（默认视图 = 菜单绑定视图），其余页面不留视图段。
 */
function resolveRunTarget(
  menus: MenuSummary[],
  views: ViewSummary[],
  url: RunTarget
): RunTargetResolved | null {
  const leaves = menus.filter((menu) => menu.menuType !== 'GROUP');
  const current = url.menuId ? leaves.find((menu) => menu.menuId === url.menuId) : undefined;
  const target = current ?? leaves[0];
  if (!target) return null;
  const grouped = menus.some((menu) => menu.menuType === 'GROUP' && menu.menuId === target.groupId);
  const groupId = target.groupId && grouped ? target.groupId : DEFAULT_GROUP_ID;
  const pureView = target.menuType === 'VIEW' && (target.layout?.blocks?.length ?? 0) === 0;
  let viewId: string | null = null;
  if (pureView) {
    const tableId = views.find((view) => view.viewId === target.targetId)?.tableId ?? null;
    const known = tableId
      ? views.filter((view) => view.tableId === tableId).map((view) => view.viewId)
      : [];
    viewId =
      url.viewId && known.includes(url.viewId)
        ? url.viewId
        : (known.includes(target.targetId) ? target.targetId : (known[0] ?? target.targetId));
  }
  return { groupId, menuId: target.menuId, viewId };
}

/** 独立运行外壳：脱离控制台布局，只展示已发布内容（/app/:appId[/:groupId]/:menuId/:viewId?）。 */
export function AppRunShell({
  displayName,
  onLogout
}: {
  displayName?: string;
  onLogout: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const route = parseRoute(location);
  const appId = route?.appId ?? '';
  const query = route?.query ?? {
    formId: null,
    viewId: null,
    menuId: null,
    tableId: null,
    recordId: null,
    approvalId: null,
    mode: null,
    tab: null
  };
  const [menus, setMenus] = useState<MenuSummary[] | null>(null);
  const [views, setViews] = useState<ViewSummary[]>([]);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [appInfo, setAppInfo] = useState<{
    displayName: string;
    icon?: string | null;
    archived: boolean;
  } | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);

  useEffect(() => {
    if (!appId) return;
    let cancelled = false;
    setMenus(null);
    setMenuError(null);
    api
      .menus(appId)
      .then((value) => {
        if (!cancelled) setMenus(value);
      })
      .catch((cause) => {
        if (cancelled) return;
        setMenus([]);
        setMenuError(errorText(cause, '菜单加载失败') ?? '菜单加载失败');
      });
    api
      .views(appId)
      .then((value) => {
        if (!cancelled) setViews(value);
      })
      .catch(() => undefined);
    api
      .appSettings(appId)
      .then((value) => {
        if (!cancelled) {
          setAppInfo({
            displayName: value.displayName,
            icon: value.icon,
            archived: Boolean(value.archived)
          });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [appId, reloadSeq]);

  const resolved = menus
    ? resolveRunTarget(menus, views, resolveRunTail(menus, route?.runTail ?? []))
    : null;

  // 深链 query（任务中心定位记录）：跟随当前 URL。
  const deepLinkNonce = (location.state as { nonce?: number } | null)?.nonce ?? 0;
  const deepLink = useMemo<RuntimeRecordDeepLink | null>(() => {
    if (!query.tableId || !query.recordId) return null;
    return {
      key: `${query.tableId}|${query.recordId}|${query.approvalId ?? ''}#${deepLinkNonce}`,
      tableId: query.tableId,
      recordId: query.recordId,
      approvalInstanceId: query.approvalId ?? ''
    };
  }, [query.tableId, query.recordId, query.approvalId, deepLinkNonce]);

  function targetPath(target: { groupId: string; menuId: string; viewId: string | null }): string {
    return buildRunPath(appId, {
      groupId: target.groupId,
      menuId: target.menuId,
      viewId: target.viewId ?? undefined,
      tableId: query.tableId,
      recordId: query.recordId,
      approvalId: query.approvalId
    } satisfies RunTarget);
  }

  // URL 规范化：补齐默认分组/页面/视图（replace，不产生历史记录，保留深链 query 与 state）。
  const currentUrl = location.pathname + location.search;
  useEffect(() => {
    if (!resolved) return;
    const desired = targetPath(resolved);
    if (currentUrl !== desired) {
      navigate(desired, { replace: true, state: location.state });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved, currentUrl]);

  function handleSelectMenu(menuId: string) {
    if (!menus) return;
    const next = resolveRunTarget(menus, views, { menuId });
    if (next) navigate(targetPath(next));
  }

  function handleSelectView(viewId: string | null) {
    if (!menus || !resolved) return;
    const next = resolveRunTarget(menus, views, {
      menuId: resolved.menuId,
      viewId: viewId ?? undefined
    });
    if (next) navigate(targetPath(next));
  }

  const title = appInfo?.displayName ?? '应用';

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        background: tokens.colorBgLayout
      }}
    >
      {/* 顶栏 */}
      <div
        style={{
          height: 56,
          flex: '0 0 56px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
          background: tokens.colorBgContainer,
          borderBottom: `1px solid ${tokens.colorBorder}`
        }}
      >
        <AppIcon icon={appInfo?.icon} name={title} size={30} />
        <Typography.Text strong style={{ fontSize: 15 }} ellipsis>
          {title}
        </Typography.Text>
        {appInfo?.archived ? (
          <StatusTag tone="warning" dot>
            已归档
          </StatusTag>
        ) : null}
        <div style={{ flex: 1 }} />
        <Button size="small" onClick={() => navigate(buildPath('home', appId))}>
          返回控制台
        </Button>
        <Dropdown
          trigger={['click']}
          menu={{
            items: [{ key: 'logout', icon: <LogoutOutlined />, label: '退出登录' }],
            onClick: ({ key }) => {
              if (key === 'logout') onLogout();
            }
          }}
        >
          <Avatar
            size={30}
            style={{ background: tokens.colorPrimary, cursor: 'pointer', flex: '0 0 auto' }}
          >
            {(displayName || '?').trim().charAt(0).toUpperCase()}
          </Avatar>
        </Dropdown>
      </div>

      {/* 内容：运行态（已发布内容） */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {menus === null ? (
          <div style={{ flex: 1, padding: 24 }}>
            <SkeletonCard avatar rows={4} />
          </div>
        ) : menus.length === 0 ? (
          menuError ? (
            <ErrorState description={menuError} onRetry={() => setReloadSeq((value) => value + 1)} />
          ) : (
            <EmptyState
              title="还没有已发布的菜单"
              description="请先在控制台的「页面」生成菜单并发布应用。"
            />
          )
        ) : !resolved ? (
          <EmptyState compact title="没有可运行的页面" />
        ) : (
          <AppRuntime
            appId={appId}
            variant="run"
            menus={menus}
            selectedMenuId={resolved.menuId}
            onSelectMenu={handleSelectMenu}
            selectedViewId={resolved.viewId}
            onSelectView={handleSelectView}
            initialRecord={deepLink}
            archived={appInfo?.archived ?? false}
          />
        )}
      </div>

      {/* 底部状态条 */}
      <div
        style={{
          height: 32,
          flex: '0 0 32px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
          background: tokens.colorBgContainer,
          borderTop: `1px solid ${tokens.colorBorder}`,
          color: tokens.colorTextTertiary,
          fontSize: 12
        }}
      >
        <span>运行态 · 已发布内容生效中</span>
        {appInfo?.archived ? (
          <>
            <Divider type="vertical" style={{ margin: 0 }} />
            <span>应用已归档，数据只读</span>
          </>
        ) : null}
      </div>
    </div>
  );
}

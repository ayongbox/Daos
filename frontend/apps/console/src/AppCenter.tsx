import { useMemo, useState, type CSSProperties } from 'react';
import { App as AntApp, Button, Card, Divider, Dropdown, Input, Segmented, Select, Tag, Tooltip } from 'antd';
import {
  CloseCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
  MoreOutlined,
  SearchOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { EmptyState, ErrorState, tokens } from '@daos/ui';
import dayjs from 'dayjs';
import type { AppSummary } from './api';
import { AppIcon } from './appIcons';
import { listRecentAppIds } from './recentApps';

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** 卡片悬停操作按钮：26px 高、12px 字，与设计稿紧凑操作条一致。 */
const ACT_BTN_STYLE = {
  height: 26,
  paddingInline: 9,
  fontSize: tokens.fontSizeSm,
  borderRadius: tokens.radiusSm
} as const;

/** 应用打开入口：设计进工作台，预览/运行分别打开运行端的两种形态。 */
export type AppOpenTarget = 'design' | 'preview' | 'run';

export type AppStatusFilter = 'all' | 'released' | 'unreleased' | 'changed';

/** 画廊分组方式：按最近使用分两组，或按更新时间单组排列。 */
export type AppGroupMode = 'recent' | 'updated';

export interface AppCenterFilters {
  keyword: string;
  status: AppStatusFilter;
  group: AppGroupMode;
  filtering: boolean;
  setKeyword: (value: string) => void;
  setStatus: (value: AppStatusFilter) => void;
  setGroup: (value: AppGroupMode) => void;
  clear: () => void;
}

/** 筛选状态提升到页面级，工具栏（外壳槽位）与画廊共用一份过滤条件。 */
export function useAppCenterFilters(): AppCenterFilters {
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<AppStatusFilter>('all');
  const [group, setGroup] = useState<AppGroupMode>('recent');
  return {
    keyword,
    status,
    group,
    filtering: keyword.trim() !== '' || status !== 'all',
    setKeyword,
    setStatus,
    setGroup,
    clear: () => {
      setKeyword('');
      setStatus('all');
    }
  };
}

const STATUS_LABELS: Record<AppStatusFilter, string> = {
  all: '全部状态',
  released: '已发布',
  unreleased: '未发布',
  changed: '有未发布改动'
};

function statusCount(apps: AppSummary[], status: AppStatusFilter): number {
  return apps.filter((app) =>
    status === 'all'
      ? true
      : status === 'released'
        ? app.activeReleaseVersion > 0
        : status === 'unreleased'
          ? app.activeReleaseVersion === 0
          : app.changedSinceRelease
  ).length;
}

function matches(app: AppSummary, keyword: string, status: AppStatusFilter): boolean {
  const text = keyword.trim().toLowerCase();
  const hitText =
    !text ||
    app.displayName.toLowerCase().includes(text) ||
    (app.description ?? '').toLowerCase().includes(text) ||
    app.code.toLowerCase().includes(text);
  const hitStatus =
    status === 'all' ||
    (status === 'released' && app.activeReleaseVersion > 0) ||
    (status === 'unreleased' && app.activeReleaseVersion === 0) ||
    (status === 'changed' && app.changedSinceRelease);
  return hitText && hitStatus;
}

/**
 * 画廊工具栏（外壳 48px 槽位）：搜索框、发布状态筛选、清除筛选、分组切换。
 * 新建入口按设计稿放在顶栏。
 */
export function AppCenterToolbar({
  apps,
  filters
}: {
  apps: AppSummary[];
  filters: AppCenterFilters;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
      <Input
        allowClear
        prefix={<SearchOutlined style={{ color: tokens.colorTextTertiary }} />}
        placeholder="按名称或编码搜索"
        style={{ width: 300 }}
        value={filters.keyword}
        onChange={(event) => filters.setKeyword(event.target.value)}
      />
      <Select
        value={filters.status}
        style={{ width: 208 }}
        onChange={(value) => filters.setStatus(value)}
        popupMatchSelectWidth={224}
        labelRender={({ label }) => (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ color: tokens.colorTextSecondary, fontSize: tokens.fontSizeSm }}>
              发布状态
            </span>
            <span style={{ fontWeight: 500 }}>{label}</span>
          </span>
        )}
        options={(Object.keys(STATUS_LABELS) as AppStatusFilter[]).map((key) => ({
          value: key,
          label: `${STATUS_LABELS[key]} (${statusCount(apps, key)})`
        }))}
      />
      {filters.filtering ? (
        <Button type="text" size="small" icon={<CloseCircleOutlined />} onClick={filters.clear}>
          清除筛选
        </Button>
      ) : null}
      <div style={{ flex: 1 }} />
      <Segmented
        value={filters.group}
        onChange={(value) => filters.setGroup(value as AppGroupMode)}
        options={[
          { label: '最近使用', value: 'recent' },
          { label: '按更新时间', value: 'updated' }
        ]}
      />
    </div>
  );
}

/** 画廊状态条（外壳底部 32px 槽位）：应用总数、发布分布与待发布改动。 */
export function AppCenterStatus({ apps }: { apps: AppSummary[] }) {
  const released = apps.filter((app) => app.activeReleaseVersion > 0).length;
  const changed = apps.filter((app) => app.changedSinceRelease).length;
  return (
    <>
      <span>{apps.length} 个应用</span>
      <Divider type="vertical" style={{ margin: 0 }} />
      <span>{released} 个已发布</span>
      <Divider type="vertical" style={{ margin: 0 }} />
      <span>{apps.length - released} 个未发布</span>
      {changed > 0 ? (
        <>
          <Divider type="vertical" style={{ margin: 0 }} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <WarningOutlined style={{ color: tokens.colorWarning }} />
            {changed} 个有未发布改动
          </span>
        </>
      ) : null}
    </>
  );
}

/** 发布状态徽标：状态色圆点 + 文案，悬停出操作按钮时淡出。 */
function StatusBadge({ app }: { app: AppSummary }) {
  const released = app.activeReleaseVersion > 0;
  return (
    <Tag
      color={released ? 'green' : 'orange'}
      className="daos-appcard-badge"
      style={{
        marginInlineEnd: 0,
        height: 22,
        lineHeight: '20px',
        paddingInline: 8,
        borderRadius: tokens.radiusLg,
        fontSize: tokens.fontSizeSm,
        fontWeight: 500,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: released ? tokens.colorSuccess : tokens.colorWarning,
          display: 'inline-block',
          flexShrink: 0
        }}
      />
      {released ? '已发布' : '未发布'}
    </Tag>
  );
}

/** 应用卡片：头部（图标/名称/编码/状态）+ 规格行 + 更新时间行；悬停才出操作。 */
function AppCard({
  app,
  onOpen,
  onDelete
}: {
  app: AppSummary;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
}) {
  const { modal } = AntApp.useApp();
  const released = app.activeReleaseVersion > 0;
  return (
    <Card
      hoverable
      className="daos-appcard"
      style={{ height: '100%' }}
      styles={{ body: { padding: '20px 20px 18px' } }}
      onClick={() => onOpen(app.id, 'design')}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <AppIcon icon={app.icon} name={app.displayName} variant="neutral" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            title={app.displayName}
            style={{
              fontSize: tokens.fontSizeLg,
              fontWeight: 600,
              lineHeight: '22px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {app.displayName}
          </div>
          <div
            title={app.code}
            style={{
              fontFamily: MONO,
              fontSize: tokens.fontSizeSm,
              color: tokens.colorTextSecondary,
              lineHeight: '16px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {app.code}
          </div>
        </div>
        <div
          style={{ position: 'relative', height: 24, display: 'flex', alignItems: 'center', flexShrink: 0 }}
        >
          <StatusBadge app={app} />
          <div className="daos-appcard-acts" onClick={(event) => event.stopPropagation()}>
            <Button size="small" style={ACT_BTN_STYLE} onClick={() => onOpen(app.id, 'design')}>
              设计
            </Button>
            <Tooltip title={released ? undefined : '尚未发布，发布后可运行'}>
              <span style={{ display: 'inline-flex' }}>
                <Button
                  size="small"
                  style={ACT_BTN_STYLE}
                  disabled={!released}
                  onClick={() => onOpen(app.id, 'run')}
                >
                  运行
                </Button>
              </span>
            </Tooltip>
            <Dropdown
              trigger={['click']}
              placement="bottomRight"
              menu={{
                items: [
                  { key: 'preview', label: '预览', icon: <EyeOutlined /> },
                  { type: 'divider' },
                  { key: 'delete', label: '删除应用', icon: <DeleteOutlined />, danger: true }
                ],
                onClick: ({ key }) => {
                  if (key === 'preview') {
                    onOpen(app.id, 'preview');
                    return;
                  }
                  modal.confirm({
                    title: '删除这个应用？',
                    content: '应用与表配置将不可恢复',
                    okText: '删除',
                    okButtonProps: { danger: true },
                    cancelText: '取消',
                    onOk: () => onDelete(app.id)
                  });
                }
              }}
            >
              <Button
                size="small"
                icon={<MoreOutlined />}
                style={{ ...ACT_BTN_STYLE, width: 26, paddingInline: 0 }}
                aria-label="更多操作"
              />
            </Dropdown>
          </div>
        </div>
      </div>

      <div
        style={{
          marginTop: 16,
          paddingTop: 14,
          borderTop: `1px solid ${tokens.colorBorder}`,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          height: 26,
          fontSize: tokens.fontSizeMd,
          color: tokens.colorTextSecondary,
          whiteSpace: 'nowrap',
          overflow: 'hidden'
        }}
      >
        <span>{app.tableCount} 张表</span>
        <span style={{ width: 1, height: 12, background: tokens.colorBorder, flexShrink: 0 }} />
        <span style={{ fontFamily: MONO, fontSize: tokens.fontSizeSm }}>
          {released ? `v${app.activeReleaseVersion}` : '未发布'}
        </span>
        {app.changedSinceRelease ? (
          <>
            <span style={{ width: 1, height: 12, background: tokens.colorBorder, flexShrink: 0 }} />
            <Tag
              color="warning"
              icon={<WarningOutlined />}
              style={{ marginInlineEnd: 0, height: 22, lineHeight: '20px', fontSize: tokens.fontSizeSm }}
            >
              有未发布改动
            </Tag>
          </>
        ) : null}
      </div>
      <div
        style={{
          marginTop: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 24,
          fontSize: tokens.fontSizeMd,
          color: tokens.colorTextSecondary
        }}
      >
        <span>
          更新于 {app.updatedAt ? dayjs(app.updatedAt).format('YYYY-MM-DD HH:mm') : '-'}
        </span>
      </div>
    </Card>
  );
}

/** 分区头：标题 + 等宽计数 + 横向发丝线。 */
function SectionHeader({ title, count }: { title: string; count: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, margin: '22px 0 12px' }}>
      <span style={{ fontSize: tokens.fontSizeMd, fontWeight: 600 }}>{title}</span>
      <span style={{ fontFamily: MONO, fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
        {count} 个
      </span>
      <div style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
    </div>
  );
}

const GRID_CLASS = 'daos-appgrid';

function AppGrid({
  apps,
  onOpen,
  onDelete
}: {
  apps: AppSummary[];
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
}) {
  return (
    <div className={GRID_CLASS}>
      {apps.map((app) => (
        <AppCard key={app.id} app={app} onOpen={onOpen} onDelete={onDelete} />
      ))}
    </div>
  );
}

/** 骨架卡片：与真实卡片同构的头部、规格行、更新时间行。 */
function AppCardSkeleton() {
  const bar = (width: number | string, height: number, style?: CSSProperties) => (
    <div
      style={{
        width,
        height,
        borderRadius: tokens.radiusSm,
        background: tokens.colorFillTertiary,
        flexShrink: 0,
        ...style
      }}
    />
  );
  return (
    <div
      className="daos-skelcard"
      style={{
        background: tokens.colorBgContainer,
        border: `1px solid ${tokens.colorBorder}`,
        borderRadius: tokens.radiusMd,
        padding: '20px 20px 18px'
      }}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        {bar(40, 40, { borderRadius: tokens.radiusMd })}
        <div style={{ flex: 1 }}>
          {bar(112, 14)}
          <div style={{ marginTop: 8 }}>{bar(88, 10)}</div>
        </div>
        {bar(52, 22, { borderRadius: tokens.radiusLg })}
      </div>
      <div style={{ height: 1, background: tokens.colorBorder, margin: '16px 0 14px' }} />
      <div style={{ display: 'flex', gap: 10 }}>
        {bar(56, 12)}
        {bar(72, 12)}
        {bar(64, 12)}
      </div>
      <div style={{ marginTop: 14 }}>{bar(96, 12)}</div>
    </div>
  );
}

/**
 * 应用中心画廊：应用卡片墙，支持搜索与发布状态筛选，
 * 无筛选时按「最近使用 / 全部应用」或更新时间分组展示，四态各自收口。
 */
export function AppCenter({
  apps,
  filters,
  loading,
  error,
  onRetry,
  onCreate,
  onOpen,
  onDelete
}: {
  apps: AppSummary[];
  filters: AppCenterFilters;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
}) {
  const filtered = useMemo(
    () => apps.filter((app) => matches(app, filters.keyword, filters.status)),
    [apps, filters.keyword, filters.status]
  );

  const byUpdated = useMemo(
    () =>
      [...apps].sort(
        (left, right) => dayjs(right.updatedAt ?? 0).valueOf() - dayjs(left.updatedAt ?? 0).valueOf()
      ),
    [apps]
  );

  const recentApps = useMemo(() => {
    if (filters.filtering) return [];
    const byId = new Map(apps.map((app) => [app.id, app]));
    return listRecentAppIds()
      .map((id) => byId.get(id))
      .filter((app): app is AppSummary => app !== undefined)
      .slice(0, 6);
  }, [apps, filters.filtering]);

  if (loading) {
    return (
      <div className={GRID_CLASS}>
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <AppCardSkeleton key={index} />
        ))}
      </div>
    );
  }

  if (error && apps.length === 0) {
    return (
      <ErrorState
        title="应用列表加载失败"
        description="网络或服务暂时不可用，请稍后重试。"
        onRetry={onRetry}
      />
    );
  }

  if (apps.length === 0) {
    return (
      <EmptyState
        title="还没有应用"
        description="先创建一个应用，再进行数据建模。"
        action={
          <Button type="primary" onClick={onCreate}>
            新建应用
          </Button>
        }
      />
    );
  }

  if (filters.filtering && filtered.length === 0) {
    return (
      <EmptyState
        title={filters.keyword.trim() ? `没有找到「${filters.keyword.trim()}」的相关应用` : '没有找到匹配的应用'}
        description="换一个关键词，或清除筛选条件查看全部应用。"
        action={<Button onClick={filters.clear}>清除筛选</Button>}
      />
    );
  }

  if (filters.filtering) {
    return (
      <div>
        <SectionHeader title="搜索结果" count={filtered.length} />
        <AppGrid apps={filtered} onOpen={onOpen} onDelete={onDelete} />
      </div>
    );
  }

  if (filters.group === 'updated') {
    return (
      <div>
        <SectionHeader title="按更新时间" count={byUpdated.length} />
        <AppGrid apps={byUpdated} onOpen={onOpen} onDelete={onDelete} />
      </div>
    );
  }

  return (
    <div>
      {recentApps.length > 0 ? (
        <>
          <SectionHeader title="最近使用" count={recentApps.length} />
          <AppGrid apps={recentApps} onOpen={onOpen} onDelete={onDelete} />
        </>
      ) : null}
      <SectionHeader title="全部应用" count={byUpdated.length} />
      <AppGrid apps={byUpdated} onOpen={onOpen} onDelete={onDelete} />
    </div>
  );
}

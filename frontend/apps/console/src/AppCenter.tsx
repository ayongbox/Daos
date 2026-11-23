import { useMemo, useState } from 'react';
import { Button, Card, Divider, Input, Popconfirm, Segmented, Select, Tag, Tooltip } from 'antd';
import {
  CloseCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlayCircleOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { EmptyState, ErrorState, SkeletonCard, tokens } from '@daos/ui';
import dayjs from 'dayjs';
import type { AppSummary } from './api';
import { AppIcon } from './appIcons';
import { listRecentAppIds } from './recentApps';

const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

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
 * 画廊工具栏（外壳 48px 槽位）：搜索、发布状态筛选、清除筛选、分组切换、新建应用。
 */
export function AppCenterToolbar({
  apps,
  filters,
  onCreate
}: {
  apps: AppSummary[];
  filters: AppCenterFilters;
  onCreate: () => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="搜索应用名称 / 编码 / 简介"
        style={{ width: 300 }}
        value={filters.keyword}
        onChange={(event) => filters.setKeyword(event.target.value)}
      />
      <Select
        value={filters.status}
        style={{ width: 168 }}
        onChange={(value) => filters.setStatus(value)}
        options={(Object.keys(STATUS_LABELS) as AppStatusFilter[]).map((key) => ({
          value: key,
          label: `${STATUS_LABELS[key]} (${statusCount(apps, key)})`
        }))}
      />
      {filters.filtering ? (
        <Button type="text" icon={<CloseCircleOutlined />} onClick={filters.clear}>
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
      <Button type="primary" onClick={onCreate}>
        新建应用
      </Button>
    </div>
  );
}

/** 画廊状态条（外壳底部 32px 槽位）：应用总数与有未发布改动数。 */
export function AppCenterStatus({ apps }: { apps: AppSummary[] }) {
  const changed = apps.filter((app) => app.changedSinceRelease).length;
  return (
    <>
      <span>{apps.length} 个应用</span>
      {changed > 0 ? (
        <>
          <Divider type="vertical" style={{ margin: 0 }} />
          <span>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: tokens.colorWarning,
                display: 'inline-block',
                marginRight: 6
              }}
            />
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
      style={{ marginInlineEnd: 0, fontWeight: 500 }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: released ? tokens.colorSuccess : tokens.colorWarning,
          display: 'inline-block',
          marginRight: 5
        }}
      />
      {released ? '已发布' : '未发布'}
    </Tag>
  );
}

/** 应用卡片：图标、名称/编码、发布徽标、表数与版本、更新时间；悬停才出操作按钮。 */
function AppCard({
  app,
  onOpen,
  onDelete
}: {
  app: AppSummary;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
}) {
  const released = app.activeReleaseVersion > 0;
  return (
    <Card
      hoverable
      className="daos-appcard"
      style={{ height: '100%' }}
      styles={{ body: { padding: 20 } }}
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
            <Button size="small" icon={<EditOutlined />} onClick={() => onOpen(app.id, 'design')}>
              设计
            </Button>
            <Button size="small" icon={<EyeOutlined />} onClick={() => onOpen(app.id, 'preview')}>
              预览
            </Button>
            <Tooltip title={released ? undefined : '尚未发布，发布后可运行'}>
              <Button
                size="small"
                icon={<PlayCircleOutlined />}
                disabled={!released}
                onClick={() => onOpen(app.id, 'run')}
              >
                运行
              </Button>
            </Tooltip>
            <Popconfirm
              title="删除这个应用？"
              description="应用与表配置将不可恢复"
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              onConfirm={() => onDelete(app.id)}
            >
              <Button size="small" danger icon={<DeleteOutlined />}>
                删除
              </Button>
            </Popconfirm>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
          marginTop: 14,
          paddingTop: 12,
          borderTop: `1px solid ${tokens.colorBorder}`
        }}
      >
        <span
          style={{
            background: tokens.colorFillTertiary,
            borderRadius: tokens.radiusLg,
            padding: '1px 8px',
            fontSize: tokens.fontSizeSm,
            color: tokens.colorTextSecondary
          }}
        >
          {app.tableCount} 张表
        </span>
        <span
          style={{
            background: tokens.colorFillTertiary,
            borderRadius: tokens.radiusLg,
            padding: '1px 8px',
            fontFamily: MONO,
            fontSize: tokens.fontSizeSm,
            color: tokens.colorTextSecondary
          }}
        >
          {released ? `v${app.activeReleaseVersion}` : '未发布'}
        </span>
        {app.changedSinceRelease ? (
          <Tag color="orange" style={{ marginInlineEnd: 0 }}>
            有未发布改动
          </Tag>
        ) : null}
      </div>
      <div style={{ marginTop: 8, fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
        更新于 {app.updatedAt ? dayjs(app.updatedAt).format('YYYY-MM-DD HH:mm') : '-'}
      </div>
    </Card>
  );
}

function SectionHeader({ title, count }: { title: string; count: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, margin: '22px 0 12px' }}>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
      <span style={{ fontFamily: MONO, fontSize: tokens.fontSizeSm, color: tokens.colorTextTertiary }}>
        {count}
      </span>
      <div style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
    </div>
  );
}

const CARD_GRID_STYLE = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: 16
} as const;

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
    <div style={CARD_GRID_STYLE}>
      {apps.map((app) => (
        <AppCard key={app.id} app={app} onOpen={onOpen} onDelete={onDelete} />
      ))}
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
      <div style={CARD_GRID_STYLE}>
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <SkeletonCard key={index} rows={3} />
        ))}
      </div>
    );
  }

  if (error && apps.length === 0) {
    return (
      <ErrorState
        title="应用中心加载失败"
        description="请检查网络连接后重试。"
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
        description="换个关键词，或清除筛选试试。"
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
        <SectionHeader title="全部应用" count={byUpdated.length} />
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

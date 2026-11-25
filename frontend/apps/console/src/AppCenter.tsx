import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { App as AntApp, Button, Card, Divider, Dropdown, Input, Segmented, Tag, Tooltip } from 'antd';
import type { InputRef } from 'antd';
import {
  CloseCircleOutlined,
  DeleteOutlined,
  EyeOutlined,
  MoreOutlined,
  SearchOutlined,
  WarningOutlined
} from '@ant-design/icons';
import {
  EmptyState,
  ErrorState,
  LabeledSelect,
  SectionHeader,
  StatusTag,
  tokens
} from '@daos/ui';
import dayjs from 'dayjs';
import { api, type AppSummary, type BusinessDomainView } from './api';
import { AppIcon } from './appIcons';

const MONO = tokens.fontFamilyMono;

/** 卡片悬停操作按钮：26px 高、12px 字，与设计稿紧凑操作条一致。 */
const ACT_BTN_STYLE = {
  height: 26,
  paddingInline: 9,
  fontSize: tokens.fontSizeSm,
  borderRadius: tokens.radiusSm
} as const;

/** 应用打开入口：设计进工作台，预览/运行分别打开运行端的两种形态。 */
export type AppOpenTarget = 'design' | 'preview' | 'run' | 'settings';

export type AppStatusFilter = 'all' | 'released' | 'unreleased' | 'changed';

/** 画廊分组方式：按业务域分段，或按最近使用单组排列。 */
export type AppGroupMode = 'domain' | 'recent';

export interface AppCenterFilters {
  keyword: string;
  status: AppStatusFilter;
  owner: string;
  group: AppGroupMode;
  /** 是否显示已归档应用（默认隐藏）。 */
  showArchived: boolean;
  filtering: boolean;
  setKeyword: (value: string) => void;
  setStatus: (value: AppStatusFilter) => void;
  setOwner: (value: string) => void;
  setGroup: (value: AppGroupMode) => void;
  setShowArchived: (value: boolean) => void;
  clear: () => void;
}

/** 筛选状态提升到页面级，工具栏（外壳槽位）与画廊共用一份过滤条件。 */
export function useAppCenterFilters(): AppCenterFilters {
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<AppStatusFilter>('all');
  const [owner, setOwner] = useState('all');
  const [group, setGroup] = useState<AppGroupMode>('domain');
  const [showArchived, setShowArchived] = useState(false);
  return {
    keyword,
    status,
    owner,
    group,
    showArchived,
    filtering: keyword.trim() !== '' || status !== 'all' || owner !== 'all',
    setKeyword,
    setStatus,
    setOwner,
    setGroup,
    setShowArchived,
    clear: () => {
      setKeyword('');
      setStatus('all');
      setOwner('all');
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

function matches(
  app: AppSummary,
  keyword: string,
  status: AppStatusFilter,
  owner: string
): boolean {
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
  const hitOwner = owner === 'all' || app.owner === owner;
  return hitText && hitStatus && hitOwner;
}

/** 工具栏负责人选项：只列出实际存在的负责人；项带计数与首字头像，触发器显示负责人全名。 */
function ownerOptions(apps: AppSummary[]) {
  const counts = new Map<string, number>();
  for (const app of apps) {
    if (!app.owner) continue;
    counts.set(app.owner, (counts.get(app.owner) ?? 0) + 1);
  }
  return [
    { value: 'all', label: '全部负责人', count: apps.length, displayLabel: '全部' },
    ...[...counts.entries()]
      .sort((left, right) => left[0].localeCompare(right[0], 'zh-Hans-CN'))
      .map(([owner, count]) => ({
        value: owner,
        label: owner,
        count,
        avatar: owner.charAt(0),
        displayLabel: owner
      }))
  ];
}

/**
 * 画廊工具栏（外壳 48px 槽位）：搜索框、发布状态筛选、负责人筛选、清除筛选、分组切换。
 * 新建入口按设计稿放在顶栏。
 */
export function AppCenterToolbar({
  apps,
  filters,
  focusSignal
}: {
  apps: AppSummary[];
  filters: AppCenterFilters;
  /** 递增信号：变化时聚焦搜索框（命令面板「搜索应用」使用）。 */
  focusSignal?: number;
}) {
  const searchRef = useRef<InputRef>(null);
  const archivedCount = apps.filter((app) => app.archived).length;

  useEffect(() => {
    if (focusSignal === undefined) return;
    searchRef.current?.focus();
  }, [focusSignal]);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
      <Input
        ref={searchRef}
        allowClear
        className="daos-psearch"
        prefix={<SearchOutlined style={{ color: tokens.colorTextTertiaryStrong, fontSize: 16 }} />}
        placeholder="按名称或 code 搜索"
        style={
          {
            width: 300,
            height: 32,
            paddingInline: 10,
            ...({ '--dd-t3': tokens.colorTextTertiaryStrong } as CSSProperties)
          } as CSSProperties
        }
        styles={{ input: { fontSize: 13 } }}
        value={filters.keyword}
        onChange={(event) => filters.setKeyword(event.target.value)}
      />
      <LabeledSelect
        label="发布状态"
        value={filters.status}
        width={208}
        popupWidth={224}
        onChange={(value) => filters.setStatus(value as AppStatusFilter)}
        options={(Object.keys(STATUS_LABELS) as AppStatusFilter[]).map((key) => ({
          value: key,
          label: STATUS_LABELS[key],
          count: statusCount(apps, key),
          displayLabel: key === 'all' ? '全部' : STATUS_LABELS[key]
        }))}
      />
      <LabeledSelect
        label="负责人"
        value={filters.owner}
        width={200}
        popupWidth={224}
        onChange={(value) => filters.setOwner(String(value))}
        options={ownerOptions(apps)}
      />
      {filters.filtering ? (
        <button
          type="button"
          className="daos-clearf"
          onClick={filters.clear}
          style={
            {
              height: 32,
              padding: '0 8px',
              borderRadius: tokens.radiusSm,
              fontSize: 13,
              color: tokens.colorTextSecondaryStrong,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              border: 'none',
              background: 'transparent',
              fontFamily: 'inherit',
              cursor: 'pointer',
              ...({
                '--dd-t1': tokens.colorTextPrimary,
                '--dd-fill': tokens.colorFillTertiary
              } as CSSProperties)
            } as CSSProperties
          }
        >
          <CloseCircleOutlined style={{ fontSize: 14 }} />
          清除筛选
        </button>
      ) : null}
      <div style={{ flex: 1 }} />
      {archivedCount > 0 ? (
        <Button
          size="small"
          type={filters.showArchived ? 'primary' : 'default'}
          onClick={() => filters.setShowArchived(!filters.showArchived)}
        >
          {filters.showArchived ? '隐藏已归档' : `显示已归档 (${archivedCount})`}
        </Button>
      ) : null}
      <Segmented
        className="daos-seg"
        style={
          {
            ...({
              '--dd-border': tokens.colorBorder,
              '--dd-surface': tokens.colorBgContainer,
              '--dd-t1': tokens.colorTextPrimary,
              '--dd-t2': tokens.colorTextSecondaryStrong,
              '--dd-primary': tokens.colorPrimary,
              '--dd-primary-bg': tokens.colorPrimaryBg,
              '--dd-radius-s': `${tokens.radiusSm}px`
            } as CSSProperties)
          } as CSSProperties
        }
        value={filters.group}
        onChange={(value) => filters.setGroup(value as AppGroupMode)}
        options={[
          { label: '按业务域', value: 'domain' },
          { label: '按最近使用', value: 'recent' }
        ]}
      />
    </div>
  );
}

/** 画廊状态条（外壳底部 32px 槽位）：应用总数、发布分布与待发布改动。 */
export function AppCenterStatus({ apps }: { apps: AppSummary[] }) {
  const visible = apps.filter((app) => !app.archived);
  const released = visible.filter((app) => app.activeReleaseVersion > 0).length;
  const changed = visible.filter((app) => app.changedSinceRelease).length;
  return (
    <>
      <span>{visible.length} 个应用</span>
      <Divider type="vertical" style={{ margin: 0 }} />
      <span>{released} 个已发布</span>
      <Divider type="vertical" style={{ margin: 0 }} />
      <span>{visible.length - released} 个未发布</span>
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
  if (app.archived) {
    return (
      <StatusTag tone="warning" dot>
        已归档
      </StatusTag>
    );
  }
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
  onDelete,
  onRestore
}: {
  app: AppSummary;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
  onRestore: (appId: string) => void;
}) {
  const { modal } = AntApp.useApp();
  const released = app.activeReleaseVersion > 0;
  return (
    <Card
      hoverable
      className="daos-appcard"
      style={{ height: '100%' }}
      styles={{ body: { padding: '20px 20px 18px' } }}
      onClick={() => onOpen(app.id, app.archived ? 'settings' : 'design')}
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
            {app.archived ? (
              <>
                <Button
                  size="small"
                  style={ACT_BTN_STYLE}
                  onClick={() => onOpen(app.id, 'settings')}
                >
                  设置
                </Button>
                <Button
                  size="small"
                  type="primary"
                  style={ACT_BTN_STYLE}
                  onClick={() =>
                    modal.confirm({
                      title: '恢复这个应用？',
                      content: '恢复后应用重新出现在应用中心，运行端恢复可写。',
                      okText: '恢复',
                      cancelText: '取消',
                      onOk: () => onRestore(app.id)
                    })
                  }
                >
                  恢复
                </Button>
              </>
            ) : (
              <>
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
              </>
            )}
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
        {app.archived ? (
          <>
            <span style={{ width: 1, height: 12, background: tokens.colorBorder, flexShrink: 0 }} />
            <Tag style={{ marginInlineEnd: 0, height: 22, lineHeight: '20px', fontSize: tokens.fontSizeSm }}>
              运行端只读
            </Tag>
          </>
        ) : app.changedSinceRelease ? (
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
        {app.owner ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <span
              style={{
                width: 20,
                height: 20,
                borderRadius: '50%',
                background: tokens.colorFillTertiary,
                border: `1px solid ${tokens.colorBorder}`,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11,
                color: tokens.colorTextSecondary,
                flexShrink: 0
              }}
            >
              {app.owner.slice(0, 1).toUpperCase()}
            </span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {app.owner}
            </span>
          </span>
        ) : null}
      </div>
    </Card>
  );
}

const GRID_CLASS = 'daos-appgrid';

/** 业务域分组：受管域按业务域管理页排序（sort→code），未知域按拼音序，未分类殿后。 */
function domainGroups(
  apps: AppSummary[],
  domains: BusinessDomainView[]
): { key: string; label: string; apps: AppSummary[] }[] {
  const buckets = new Map<string, AppSummary[]>();
  for (const app of apps) {
    const key = app.domain?.trim() || '__none__';
    const bucket = buckets.get(key) ?? [];
    bucket.push(app);
    buckets.set(key, bucket);
  }
  const managed = [...domains]
    .sort((left, right) => left.sortOrder - right.sortOrder || left.code.localeCompare(right.code))
    .filter((domain) => buckets.has(domain.code))
    .map((domain) => ({ key: domain.code, label: domain.name, apps: buckets.get(domain.code)! }));
  const extras = [...buckets.keys()]
    .filter((key) => key !== '__none__' && !domains.some((domain) => domain.code === key))
    .sort((left, right) => left.localeCompare(right, 'zh-Hans-CN'))
    .map((key) => ({ key, label: key, apps: buckets.get(key)! }));
  const uncategorized = buckets.get('__none__');
  return uncategorized
    ? [...managed, ...extras, { key: '__none__', label: '未分类', apps: uncategorized }]
    : [...managed, ...extras];
}

function AppGrid({
  apps,
  onOpen,
  onDelete,
  onRestore
}: {
  apps: AppSummary[];
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
  onRestore: (appId: string) => void;
}) {
  return (
    <div className={GRID_CLASS}>
      {apps.map((app) => (
        <AppCard key={app.id} app={app} onOpen={onOpen} onDelete={onDelete} onRestore={onRestore} />
      ))}
    </div>
  );
}

/** 骨架卡片：与真实卡片同构的头部、规格行、更新时间行。 */
export function AppCardSkeleton() {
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
  onDelete,
  onRestore
}: {
  apps: AppSummary[];
  filters: AppCenterFilters;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
  onRestore: (appId: string) => void;
}) {
  const [domains, setDomains] = useState<BusinessDomainView[]>([]);
  useEffect(() => {
    api
      .listBusinessDomains()
      .then((list) => setDomains(list.filter((item) => !item.deleted)))
      .catch(() => setDomains([]));
  }, []);

  const visibleApps = useMemo(
    () => (filters.showArchived ? apps : apps.filter((app) => !app.archived)),
    [apps, filters.showArchived]
  );
  const archivedCount = apps.filter((app) => app.archived).length;
  const filtered = useMemo(
    () =>
      visibleApps.filter((app) => matches(app, filters.keyword, filters.status, filters.owner)),
    [visibleApps, filters.keyword, filters.status, filters.owner]
  );

  const byUpdated = useMemo(
    () =>
      [...visibleApps].sort(
        (left, right) => dayjs(right.updatedAt ?? 0).valueOf() - dayjs(left.updatedAt ?? 0).valueOf()
      ),
    [visibleApps]
  );

  const groups = useMemo(
    () => (filters.filtering || filters.group === 'recent' ? [] : domainGroups(byUpdated, domains)),
    [byUpdated, domains, filters.filtering, filters.group]
  );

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

  if (visibleApps.length === 0) {
    return (
      <EmptyState
        title={archivedCount > 0 ? '全部应用已归档' : '还没有应用'}
        description={
          archivedCount > 0
            ? '归档应用默认隐藏，可在危险区或归档列表中恢复。'
            : '先创建一个应用，再进行数据建模。'
        }
        action={
          <Button type="primary" onClick={onCreate}>
            新建应用
          </Button>
        }
        secondaryAction={
          archivedCount > 0 ? (
            <Button onClick={() => filters.setShowArchived(true)}>
              显示已归档 ({archivedCount})
            </Button>
          ) : undefined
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
        <AppGrid apps={filtered} onOpen={onOpen} onDelete={onDelete} onRestore={onRestore} />
      </div>
    );
  }

  if (filters.group === 'recent') {
    return (
      <div>
        <SectionHeader title="最近使用" count={byUpdated.length} />
        <AppGrid apps={byUpdated} onOpen={onOpen} onDelete={onDelete} onRestore={onRestore} />
      </div>
    );
  }

  return (
    <div>
      {groups.map((group) => (
        <div key={group.key}>
          <SectionHeader title={group.label} count={group.apps.length} />
          <AppGrid
            apps={group.apps}
            onOpen={onOpen}
            onDelete={onDelete}
            onRestore={onRestore}
          />
        </div>
      ))}
    </div>
  );
}

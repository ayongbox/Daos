import { useMemo, useState } from 'react';
import { Button, Card, Divider, Input, Popconfirm, Select, Space, Tag, Tooltip, Typography } from 'antd';
import { EmptyState, PageHeader, tokens } from '@daos/ui';
import dayjs from 'dayjs';
import type { AppSummary } from './api';
import { AppIcon } from './appIcons';
import { listRecentAppIds } from './recentApps';

/** 应用打开入口：设计进工作台，预览/运行分别打开运行端的两种形态。 */
export type AppOpenTarget = 'design' | 'preview' | 'run';

type StatusFilter = 'all' | 'released' | 'unreleased' | 'changed';

const STATUS_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'released', label: '已发布' },
  { value: 'unreleased', label: '未发布' },
  { value: 'changed', label: '有未发布改动' }
];

function matches(app: AppSummary, keyword: string, status: StatusFilter): boolean {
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

/** 应用卡片：图标、名称、简介、版本与更新时间、状态与设计/预览/运行入口。 */
function AppCard({
  app,
  onOpen,
  onDelete
}: {
  app: AppSummary;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
}) {
  return (
    <Card hoverable style={{ height: '100%' }} onClick={() => onOpen(app.id, 'design')}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <AppIcon icon={app.icon} name={app.displayName} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Typography.Text strong ellipsis style={{ flex: 1, minWidth: 0, fontSize: 15 }}>
              {app.displayName}
            </Typography.Text>
            <Popconfirm
              title="删除这个应用？"
              description="应用与表配置将不可恢复"
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true }}
              onConfirm={() => onDelete(app.id)}
            >
              <Button
                type="text"
                size="small"
                danger
                style={{ flexShrink: 0 }}
                onClick={(event) => event.stopPropagation()}
              >
                删除
              </Button>
            </Popconfirm>
          </div>
          <Space size={4} style={{ marginTop: 6 }} wrap>
            {app.activeReleaseVersion > 0 ? (
              <Tag color="green" style={{ marginInlineEnd: 0 }}>
                已发布 v{app.activeReleaseVersion}
              </Tag>
            ) : (
              <Tag style={{ marginInlineEnd: 0 }}>未发布</Tag>
            )}
            {app.changedSinceRelease ? (
              <Tag color="orange" style={{ marginInlineEnd: 0 }}>
                未发布改动
              </Tag>
            ) : null}
          </Space>
          <div
            style={{
              color: tokens.colorTextSecondary,
              fontSize: tokens.fontSizeSm,
              marginTop: 6,
              height: 20,
              lineHeight: '20px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {app.description?.trim() || '暂无描述'}
          </div>
        </div>
      </div>
      <Divider style={{ margin: '12px 0' }} />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          color: tokens.colorTextTertiary,
          fontSize: tokens.fontSizeSm
        }}
      >
        <span>
          当前版本：
          {app.activeReleaseVersion > 0 ? `v${app.activeReleaseVersion}` : '未发布'}
        </span>
        <Divider type="vertical" style={{ margin: 0 }} />
        <span>
          更新时间：
          {app.updatedAt ? dayjs(app.updatedAt).format('YYYY-MM-DD HH:mm') : '-'}
        </span>
        <Divider type="vertical" style={{ margin: 0 }} />
        <span>{app.tableCount} 张表</span>
      </div>
      <div
        style={{ display: 'flex', gap: 8, marginTop: 12 }}
        onClick={(event) => event.stopPropagation()}
      >
        <Button size="small" type="primary" block onClick={() => onOpen(app.id, 'design')}>
          设计
        </Button>
        <Button size="small" block onClick={() => onOpen(app.id, 'preview')}>
          预览
        </Button>
        <Tooltip title={app.activeReleaseVersion > 0 ? undefined : '尚未发布，发布后可运行'}>
          <Button
            size="small"
            block
            disabled={app.activeReleaseVersion === 0}
            onClick={() => onOpen(app.id, 'run')}
          >
            运行
          </Button>
        </Tooltip>
      </div>
    </Card>
  );
}

function SectionTitle({ title, count }: { title: string; count: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
      <Typography.Text strong style={{ fontSize: tokens.fontSizeLg }}>
        {title}
      </Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
        {count}
      </Typography.Text>
    </div>
  );
}

const CARD_GRID_STYLE = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
  gap: 16
} as const;

/**
 * 应用中心：卡片展示应用摘要，支持搜索与状态筛选，
 * 无筛选时按「最近使用 / 我的应用」分区展示。
 */
export function AppCenter({
  apps,
  onCreate,
  onOpen,
  onDelete
}: {
  apps: AppSummary[];
  onCreate: () => void;
  onOpen: (appId: string, target: AppOpenTarget) => void;
  onDelete: (appId: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const filtering = keyword.trim() !== '' || status !== 'all';

  const filtered = useMemo(
    () => apps.filter((app) => matches(app, keyword, status)),
    [apps, keyword, status]
  );

  const recentApps = useMemo(() => {
    if (filtering) return [];
    const byId = new Map(apps.map((app) => [app.id, app]));
    return listRecentAppIds()
      .map((id) => byId.get(id))
      .filter((app): app is AppSummary => app !== undefined)
      .slice(0, 6);
  }, [apps, filtering]);

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeader
        title="应用中心"
        description={`共 ${apps.length} 个应用，设计数据模型、预览效果或进入运行端`}
      />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Input.Search
          allowClear
          placeholder="搜索应用名称 / 简介 / 编码"
          style={{ width: 260 }}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <Select
          value={status}
          options={STATUS_OPTIONS}
          style={{ width: 150 }}
          onChange={(value) => setStatus(value as StatusFilter)}
        />
        <div style={{ flex: 1 }} />
        <Button type="primary" onClick={onCreate}>
          新建应用
        </Button>
      </div>

      {apps.length === 0 ? (
        <Card>
          <EmptyState
            title="还没有应用"
            description="先创建一个应用，再进行数据建模。"
            action={
              <Button type="primary" onClick={onCreate}>
                新建应用
              </Button>
            }
          />
        </Card>
      ) : filtering ? (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <SectionTitle title="搜索结果" count={filtered.length} />
          {filtered.length === 0 ? (
            <Card>
              <EmptyState title="没有匹配的应用" description="换个关键词或状态筛选试试。" />
            </Card>
          ) : (
            <div style={CARD_GRID_STYLE}>
              {filtered.map((app) => (
                <AppCard key={app.id} app={app} onOpen={onOpen} onDelete={onDelete} />
              ))}
            </div>
          )}
        </Space>
      ) : (
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          {recentApps.length > 0 ? (
            <Space direction="vertical" size={12} style={{ width: '100%' }}>
              <SectionTitle title="最近使用" count={recentApps.length} />
              <div style={CARD_GRID_STYLE}>
                {recentApps.map((app) => (
                  <AppCard key={app.id} app={app} onOpen={onOpen} onDelete={onDelete} />
                ))}
              </div>
            </Space>
          ) : null}
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <SectionTitle title="我的应用" count={apps.length} />
            <div style={CARD_GRID_STYLE}>
              {[...apps]
                .sort((left, right) =>
                  dayjs(right.updatedAt ?? 0).valueOf() - dayjs(left.updatedAt ?? 0).valueOf()
                )
                .map((app) => (
                  <AppCard key={app.id} app={app} onOpen={onOpen} onDelete={onDelete} />
                ))}
            </div>
          </Space>
        </Space>
      )}
    </Space>
  );
}

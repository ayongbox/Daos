import { Button, Card, Progress, Space, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { EmptyState, tokens } from '@daos/ui';
import type { SchemaApp, SchemaTable } from '@daos/metadata';
import type { AppSummary } from './api';
import { AppHealthPanel } from './AppHealthPanel';
import { AppIcon } from './appIcons';

type Capability = 'model' | 'form' | 'view' | 'page' | 'runtime' | 'release';

interface ActivityItem {
  id: string;
  type: string;
  label: string;
  icon: string | null | undefined;
  updatedAt: string | null | undefined;
}

/** 应用工作台：应用概览 + 搭建进度 + 最近活动三区，突出「继续搭建」入口。 */
export function AppWorkbench({
  app,
  summary,
  onOpenCapability,
  onOpenPage,
  onOpenTable
}: {
  app: SchemaApp;
  summary?: AppSummary | null;
  onOpenCapability: (capability: Capability) => void;
  onOpenPage: (menuId: string) => void;
  onOpenTable: (tableId: string) => void;
}) {
  const forms = app.forms.filter((form) => !form.deleted);
  const views = (app.views ?? []).filter((view) => !view.deleted);
  const menus = (app.menus ?? []).filter((menu) => !menu.deleted);
  const tables = app.tables.filter((table) => !table.deleted);

  const formTableIds = new Set(forms.map((form) => form.tableId));
  const viewTableIds = new Set(views.map((view) => view.tableId));
  const pageTargetIds = new Set(menus.map((menu) => menu.targetId));

  /** 数据表拥有页面的判定：存在指向其视图/表单/数据表本身的菜单。 */
  function hasPage(table: SchemaTable): boolean {
    if (pageTargetIds.has(table.id)) return true;
    if (table.fields.some((field) => pageTargetIds.has(field.id))) return true;
    for (const view of views) {
      if (view.tableId === table.id && pageTargetIds.has(view.id)) return true;
    }
    for (const form of forms) {
      if (form.tableId === table.id && pageTargetIds.has(form.id)) return true;
    }
    return false;
  }

  function coverage(pick: (table: SchemaTable) => boolean): number {
    if (tables.length === 0) return 0;
    return Math.round((tables.filter(pick).length / tables.length) * 100);
  }

  const progressItems: Array<{
    key: Capability;
    label: string;
    value: number;
    detail: string;
  }> = [
    {
      key: 'model',
      label: '数据',
      value: coverage((table) => table.fields.some((field) => !field.deleted)),
      detail: `数据表与字段（共 ${tables.length} 张表）`
    },
    {
      key: 'form',
      label: '表单',
      value: coverage((table) => formTableIds.has(table.id)),
      detail: `表单覆盖（${forms.length} 个表单）`
    },
    {
      key: 'view',
      label: '视图',
      value: coverage((table) => viewTableIds.has(table.id)),
      detail: `视图覆盖（${views.length} 个视图）`
    },
    {
      key: 'page',
      label: '页面',
      value: coverage(hasPage),
      detail: `运行端页面（${menus.length} 个页面）`
    }
  ];

  /** 按完成度推荐下一步搭建入口。 */
  const nextStep = progressItems.find((item) => item.value < 100);
  const continueLabel = nextStep ? `继续搭建：${nextStep.label}` : '打开应用';
  const continueTarget: Capability = nextStep ? nextStep.key : 'runtime';

  /** 最近活动：结构对象按更新时间倒序，反映最近的搭建动作。 */
  const activities: ActivityItem[] = [
    ...tables.map((table) => ({
      id: table.id,
      type: '数据表',
      label: table.displayName,
      icon: table.icon,
      updatedAt: table.updatedAt
    })),
    ...forms.map((form) => ({
      id: form.id,
      type: '表单',
      label: form.displayName,
      icon: null,
      updatedAt: form.updatedAt
    })),
    ...views.map((view) => ({
      id: view.id,
      type: '视图',
      label: view.displayName,
      icon: null,
      updatedAt: view.updatedAt
    })),
    ...menus.map((menu) => ({
      id: menu.id,
      type: '页面',
      label: menu.displayName,
      icon: menu.icon,
      updatedAt: menu.updatedAt
    }))
  ]
    .filter((item) => item.updatedAt)
    .sort((left, right) => (right.updatedAt ?? '').localeCompare(left.updatedAt ?? ''))
    .slice(0, 8);

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {/* 区一：应用概览 — 状态 / 版本 / 发布情况与主操作 */}
      <Card
        styles={{ body: { padding: 24 } }}
        style={{
          background: `linear-gradient(120deg, ${tokens.colorPrimaryBg} 0%, ${tokens.colorBgContainer} 70%)`,
          border: `1px solid ${tokens.colorBorder}`
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 20,
            alignItems: 'flex-start',
            flexWrap: 'wrap'
          }}
        >
          <AppIcon icon={app.icon} name={app.displayName} size={56} />
          <div style={{ flex: 1, minWidth: 240 }}>
            <Space size={8} wrap style={{ marginBottom: 6 }}>
              <Typography.Title level={3} style={{ margin: 0 }}>
                {app.displayName}
              </Typography.Title>
              {summary && summary.activeReleaseVersion > 0 ? (
                <Tag color="green">已发布 v{summary.activeReleaseVersion}</Tag>
              ) : (
                <Tag>未发布</Tag>
              )}
              {summary?.changedSinceRelease ? <Tag color="orange">未发布改动</Tag> : null}
            </Space>
            <Typography.Paragraph
              type="secondary"
              style={{ margin: 0, maxWidth: 640 }}
              ellipsis={{ rows: 2 }}
            >
              {app.description?.trim() || '暂无描述，可在应用设置中补充这个应用的用途。'}
            </Typography.Paragraph>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {summary?.activeReleaseVersion
                ? `当前版本 v${summary.activeReleaseVersion}${summary.changedSinceRelease ? '（有未发布改动）' : '（与发布版本一致）'}`
                : '尚未发布，搭建完成后可在「版本与发布」中首次发布'}
            </Typography.Text>
          </div>
          <Space size={8} wrap>
            <Button type="primary" size="large" onClick={() => onOpenCapability(continueTarget)}>
              {continueLabel}
            </Button>
            <Button onClick={() => onOpenCapability('runtime')}>打开应用</Button>
            <Button onClick={() => onOpenCapability('release')}>版本与发布</Button>
          </Space>
        </div>
      </Card>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
          alignItems: 'start'
        }}
      >
        {/* 区二：搭建进度 — 数据 / 表单 / 视图 / 页面完成度 */}
        <Card size="small" title="搭建进度" styles={{ body: { padding: 16 } }}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {progressItems.map((item) => (
              <div
                key={item.key}
                onClick={() => onOpenCapability(item.key)}
                style={{ cursor: 'pointer' }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    marginBottom: 4
                  }}
                >
                  <Typography.Text strong>{item.label}</Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {item.detail}
                  </Typography.Text>
                </div>
                <Progress
                  percent={item.value}
                  size="small"
                  status={item.value === 100 ? 'success' : 'active'}
                />
              </div>
            ))}
          </Space>
        </Card>

        {/* 区三：最近活动 — 最近修改的结构对象 */}
        <Card size="small" title="最近活动" styles={{ body: { padding: activities.length === 0 ? 24 : '4px 12px' } }}>
          {activities.length === 0 ? (
            <EmptyState
              compact
              title="还没有搭建动作"
              description="创建数据表、表单或页面后，这里会显示最近的修改。"
              action={
                <Button size="small" type="primary" onClick={() => onOpenCapability('model')}>
                  去数据建模
                </Button>
              }
            />
          ) : (
            <Space direction="vertical" size={0} style={{ width: '100%' }}>
              {activities.map((item) => {
                const clickable = item.type === '页面';
                const isTable = item.type === '数据表';
                return (
                  <div
                    key={`${item.type}-${item.id}`}
                    onClick={() => {
                      if (clickable) onOpenPage(item.id);
                      else if (isTable) onOpenTable(item.id);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 4px',
                      cursor: clickable || isTable ? 'pointer' : 'default',
                      borderBottom: `1px solid ${tokens.colorBorder}`
                    }}
                  >
                    <AppIcon icon={item.icon} name={item.label} size={24} />
                    <Typography.Text ellipsis style={{ flex: 1, minWidth: 0 }}>
                      {item.label}
                    </Typography.Text>
                    <Tag style={{ marginInlineEnd: 0 }}>{item.type}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                      {dayjs(item.updatedAt).format('YYYY-MM-DD HH:mm')}
                    </Typography.Text>
                  </div>
                );
              })}
            </Space>
          )}
        </Card>
      </div>

      {/* 区四：健康检查 — 页面绑定/字段引用/表单/权限/发布五类问题 */}
      <AppHealthPanel appId={app.id} />
    </Space>
  );
}

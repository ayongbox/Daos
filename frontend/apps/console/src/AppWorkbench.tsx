import { useEffect, useState, type ReactNode } from 'react';
import { Button, Card, Progress, Space, Tag, Tooltip, Typography } from 'antd';
import {
  AppstoreOutlined,
  CloudUploadOutlined,
  EyeOutlined,
  FormOutlined,
  PartitionOutlined,
  PlayCircleOutlined,
  TableOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { EmptyState, tokens } from '@daos/ui';
import type { SchemaApp, SchemaTable } from '@daos/metadata';
import {
  api,
  type AppSummary,
  type HealthIssue,
  type ReleasePreflightReport,
  type ReleaseView
} from './api';
import { AppHealthPanel, type HealthGroupKey } from './AppHealthPanel';
import { AppIcon } from './appIcons';

type Capability = 'model' | 'form' | 'view' | 'page' | 'runtime' | 'release';

/** 工作台七个快捷入口；流程设计暂缓，作为禁用项保留以对齐设计稿。 */
type EntryKey = Capability | 'flow';

type ReleaseTab = 'preflight' | 'migration' | 'history' | 'versions';

interface ActivityItem {
  id: string;
  type: string;
  label: string;
  icon: string | null | undefined;
  updatedAt: string | null | undefined;
}

interface Entry {
  key: EntryKey;
  label: string;
  description: string;
  hint: string;
  icon: ReactNode;
  disabledReason?: string;
}

/** 工作台统计卡：四张心跳卡（数据表/表单/页面/未发布修改）。 */
function StatCard({
  label,
  value,
  hint,
  tone
}: {
  label: string;
  value: ReactNode;
  hint: string;
  tone?: 'warning';
}) {
  return (
    <div
      style={{
        padding: '12px 14px',
        borderRadius: tokens.radiusMd,
        border: `1px solid ${tone === 'warning' ? tokens.colorWarningBorder : tokens.colorBorder}`,
        background: tone === 'warning' ? tokens.colorWarningBg : tokens.colorBgContainer,
        minWidth: 0
      }}
    >
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Typography.Text>
      <div style={{ fontSize: 22, fontWeight: 600, lineHeight: '32px' }}>
        {value}
      </div>
      <Typography.Text
        type="secondary"
        style={{ fontSize: 12 }}
        ellipsis
      >
        {hint}
      </Typography.Text>
    </div>
  );
}

/** 应用工作台：概览、七快捷入口、搭建进度、最近活动、版本卡与健康检查。 */
export function AppWorkbench({
  app,
  summary,
  onOpenCapability,
  onOpenPage,
  onOpenTable,
  onOpenForm,
  onOpenView,
  onOpenPermission,
  onOpenRelease,
  onRepairHealth
}: {
  app: SchemaApp;
  summary?: AppSummary | null;
  onOpenCapability: (capability: Capability) => void;
  onOpenPage: (menuId: string) => void;
  onOpenTable: (tableId: string) => void;
  onOpenForm: (formId: string) => void;
  onOpenView: (viewId: string) => void;
  onOpenPermission: () => void;
  onOpenRelease: (tab: ReleaseTab) => void;
  onRepairHealth: (group: HealthGroupKey, issue: HealthIssue) => void;
}) {
  const forms = app.forms.filter((form) => !form.deleted);
  const views = (app.views ?? []).filter((view) => !view.deleted);
  const menus = (app.menus ?? []).filter((menu) => !menu.deleted);
  const tables = app.tables.filter((table) => !table.deleted);

  const [releases, setReleases] = useState<ReleaseView[]>([]);
  const [preflight, setPreflight] = useState<ReleasePreflightReport | null>(null);
  const [versionLoading, setVersionLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setVersionLoading(true);
    Promise.all([
      api.releases(app.id).catch(() => [] as ReleaseView[]),
      api.releasePreflight(app.id).catch(() => null)
    ])
      .then(([list, report]) => {
        if (cancelled) return;
        setReleases(list);
        setPreflight(report);
      })
      .finally(() => {
        if (!cancelled) setVersionLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // 发布状态变化时刷新版本卡与未发布改动数
  }, [app.id, summary?.activeReleaseVersion, summary?.changedSinceRelease]);

  const activeRelease = releases.find((release) => release.active) ?? null;
  const latestRelease = [...releases].sort(
    (left, right) => right.releaseVersion - left.releaseVersion
  )[0] ?? null;
  const changedCount = preflight?.hasChanges ? preflight.plan?.steps.length ?? 0 : 0;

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

  /** 七个快捷入口：不满足前置条件时禁用并给出原因。 */
  const entries: Entry[] = [
    {
      key: 'model',
      label: '数据建模',
      description: '改表、字段、关联与索引',
      hint: `${tables.length} 张表`,
      icon: <TableOutlined />
    },
    {
      key: 'form',
      label: '表单设计',
      description: '改录入表单与联动规则',
      hint: `${forms.length} 个表单`,
      icon: <FormOutlined />,
      disabledReason: tables.length === 0 ? '先创建数据表才能设计表单' : undefined
    },
    {
      key: 'view',
      label: '视图',
      description: '改列、筛选、排序与聚合',
      hint: `${views.length} 个视图`,
      icon: <EyeOutlined />,
      disabledReason: tables.length === 0 ? '先创建数据表才能设计视图' : undefined
    },
    {
      key: 'page',
      label: '页面设计',
      description: '改 block 布局与指标卡',
      hint: `${menus.length} 个页面`,
      icon: <AppstoreOutlined />,
      disabledReason:
        views.length === 0 && forms.length === 0
          ? '先创建视图或表单才能设计页面'
          : undefined
    },
    {
      key: 'flow',
      label: '流程设计',
      description: '设计审批流转与办理人',
      hint: '使用内置状态机',
      icon: <PartitionOutlined />,
      disabledReason: '流程设计暂缓，审批使用内置状态机'
    },
    {
      key: 'runtime',
      label: '预览与运行',
      description: '以真实数据预览运行态',
      hint: `${menus.length} 个页面`,
      icon: <PlayCircleOutlined />,
      disabledReason: menus.length === 0 ? '先创建页面才能运行' : undefined
    },
    {
      key: 'release',
      label: '版本与发布',
      description: '体检、发布并查看版本记录',
      hint: summary?.changedSinceRelease ? '有未发布改动' : '与当前版本一致',
      icon: <CloudUploadOutlined />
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
              {summary?.owner ? ` · 负责人 ${summary.owner}` : ''}
            </Typography.Text>
          </div>
          <Space size={8} wrap>
            <Button type="primary" size="large" onClick={() => onOpenCapability(continueTarget)}>
              {continueLabel}
            </Button>
            <Button onClick={() => onOpenCapability('runtime')}>打开应用</Button>
            <Button onClick={() => onOpenRelease('preflight')}>版本与发布</Button>
          </Space>
        </div>
      </Card>

      {/* 区二：快捷入口 — 七个入口全部可达，未满足前置条件时禁用并说明原因 */}
      <Card size="small" title="快捷入口" styles={{ body: { padding: 16 } }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: 12
          }}
        >
          {entries.map((entry) => {
            const disabled = Boolean(entry.disabledReason);
            const target = entry.key === 'flow' ? null : (entry.key as Capability);
            const content = (
              <div
                key={entry.key}
                onClick={() => {
                  if (disabled || !target) return;
                  onOpenCapability(target);
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  padding: '12px 14px',
                  borderRadius: tokens.radiusMd,
                  border: `1px solid ${tokens.colorBorder}`,
                  background: disabled ? tokens.colorBgLayout : tokens.colorBgContainer,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                  opacity: disabled ? 0.72 : 1,
                  transition: 'border-color 0.2s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      width: 30,
                      height: 30,
                      borderRadius: tokens.radiusSm,
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: disabled ? tokens.colorFillTertiary : tokens.colorPrimaryBg,
                      color: disabled ? tokens.colorTextTertiary : tokens.colorPrimary,
                      fontSize: 16
                    }}
                  >
                    {entry.icon}
                  </span>
                  <Typography.Text strong>{entry.label}</Typography.Text>
                  <Typography.Text
                    type="secondary"
                    style={{ fontSize: 12, marginLeft: 'auto', whiteSpace: 'nowrap' }}
                  >
                    {entry.hint}
                  </Typography.Text>
                </div>
                <Typography.Text
                  type={disabled ? 'warning' : 'secondary'}
                  style={{ fontSize: 12 }}
                >
                  {disabled ? entry.disabledReason : entry.description}
                </Typography.Text>
              </div>
            );
            return disabled ? (
              <Tooltip key={entry.key} title={entry.disabledReason}>
                {content}
              </Tooltip>
            ) : (
              content
            );
          })}
        </div>
      </Card>

      {/* 区三：统计卡 + 搭建进度 + 最近活动 + 版本卡 */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 16,
          alignItems: 'start'
        }}
      >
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
                const isPage = item.type === '页面';
                const isTable = item.type === '数据表';
                return (
                  <div
                    key={`${item.type}-${item.id}`}
                    onClick={() => {
                      if (isPage) onOpenPage(item.id);
                      else if (isTable) onOpenTable(item.id);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 4px',
                      cursor: isPage || isTable ? 'pointer' : 'default',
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

        {/* 版本卡：当前版本 / 未发布改动数 / 最近发布记录 / 去发布 */}
        <Card
          size="small"
          title="版本与发布"
          extra={
            <Button size="small" type="primary" onClick={() => onOpenRelease('preflight')}>
              去发布
            </Button>
          }
          styles={{ body: { padding: 16 } }}
        >
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 12
              }}
            >
              <StatCard
                label="当前版本"
                value={activeRelease ? `v${activeRelease.releaseVersion}` : summary?.activeReleaseVersion ? `v${summary.activeReleaseVersion}` : '未发布'}
                hint={activeRelease ? dayjs(activeRelease.createdAt).format('YYYY-MM-DD') : '尚未发布'}
              />
              <StatCard
                label="未发布改动"
                value={versionLoading ? '—' : summary?.changedSinceRelease ? changedCount || '有' : 0}
                hint={
                  summary?.changedSinceRelease
                    ? preflight?.plan?.steps.length
                      ? `${preflight.plan.steps.length} 项结构变动待迁移`
                      : '有改动尚未发布'
                    : '草稿与当前版本一致'
                }
                tone={summary?.changedSinceRelease ? 'warning' : undefined}
              />
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: tokens.radiusSm,
                background: tokens.colorFillTertiary
              }}
            >
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                最近发布
              </Typography.Text>
              <div style={{ marginTop: 2 }}>
                {latestRelease ? (
                  <Space size={8} wrap>
                    <Tag color="green" style={{ marginInlineEnd: 0 }}>
                      v{latestRelease.releaseVersion}
                    </Tag>
                    <Typography.Text style={{ fontSize: 12 }}>
                      {dayjs(latestRelease.createdAt).format('YYYY-MM-DD HH:mm')} · {latestRelease.createdBy}
                    </Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {latestRelease.contentHash.slice(0, 8)}
                    </Typography.Text>
                  </Space>
                ) : (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    还没有发布记录
                  </Typography.Text>
                )}
              </div>
            </div>
            <Space size={8} wrap>
              <Button size="small" onClick={() => onOpenRelease('history')}>
                发布历史
              </Button>
              <Button size="small" onClick={() => onOpenRelease('migration')}>
                待迁移
              </Button>
              <Button size="small" onClick={() => onOpenPermission()}>
                权限与成员
              </Button>
            </Space>
          </Space>
        </Card>
      </div>

      {/* 区四：健康检查 — 五类问题分组，点击条目直达修复位置 */}
      <AppHealthPanel appId={app.id} onRepair={onRepairHealth} />
    </Space>
  );
}

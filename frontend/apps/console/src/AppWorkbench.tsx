import { useEffect, useRef, useState, type ReactNode } from 'react';
import { App as AntApp, Dropdown, Input, Tooltip } from 'antd';
import {
  CheckCircleOutlined,
  CopyOutlined,
  DownOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
  FormOutlined,
  LayoutOutlined,
  LockOutlined,
  MoreOutlined,
  PlayCircleOutlined,
  SearchOutlined,
  SettingOutlined,
  SwapOutlined,
  TableOutlined,
  UploadOutlined,
  WarningOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { AppIcon, tokens } from '@daos/ui';
import type { RelationConfig, SchemaApp, SchemaMenu } from '@daos/metadata';
import {
  api,
  type AppSummary,
  type AppHealthReport,
  type HealthIssue,
  type ReleasePreflightReport,
  type ReleaseView
} from './api';
import { GROUPS, type HealthGroupKey } from './AppHealthPanel';
import { readBlocks } from './pageLayout';

const MONO = tokens.fontFamilyMono;

/** hover 才出操作、卡片悬停描边：内联样式做不了 hover，统一放一个样式块。 */
const HOVER_CSS = `
.dw-card:hover,.dw-entry:hover,.dw-stat:hover{border-color:#D1D5DB;box-shadow:0 2px 8px rgba(31,35,41,.08)}
.dw-entry .ehint{opacity:0;transition:opacity .15s ease-out}
.dw-entry:hover .ehint{opacity:1}
.dw-card .card-acts{opacity:0;transition:opacity .15s ease-out}
.dw-card:hover .card-acts{opacity:1}
.dw-warnclick:hover{background:#F5F7FA;text-decoration:underline}
.dw-link:hover{background:#EFF6FF}
`;

/** 工作台可达的应用能力；流程设计产品内暂缓，作为禁用入口卡保留。 */
export type WorkbenchCapability =
  | 'model'
  | 'form'
  | 'view'
  | 'page'
  | 'runtime'
  | 'release'
  | 'app-perm'
  | 'app-setting'
  | 'webhooks'
  | 'admin-dictionaries';

type ReleaseTab = 'preflight' | 'migration' | 'history' | 'versions';

/** 应用工作台（设计稿 daos-app-workbench.html）：hero + 统计卡 + 7 快捷入口
 * + 页面/表单/数据表分组卡 + 健康检查 + 底部状态条。 */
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
  onOpenTasks,
  onOpenVersions,
  onRepairHealth
}: {
  app: SchemaApp;
  summary?: AppSummary | null;
  onOpenCapability: (capability: WorkbenchCapability) => void;
  onOpenPage: (menuId: string) => void;
  onOpenTable: (tableId: string) => void;
  onOpenForm: (formId: string) => void;
  onOpenView: (viewId: string) => void;
  onOpenPermission: () => void;
  onOpenRelease: (tab: ReleaseTab) => void;
  onOpenTasks: () => void;
  onOpenVersions: () => void;
  onRepairHealth: (group: HealthGroupKey, issue: HealthIssue) => void;
}) {
  const { message } = AntApp.useApp();
  const forms = app.forms.filter((form) => !form.deleted);
  const menus = (app.menus ?? []).filter((menu) => !menu.deleted);
  const tables = app.tables.filter((table) => !table.deleted);

  const [releases, setReleases] = useState<ReleaseView[]>([]);
  const [preflight, setPreflight] = useState<ReleasePreflightReport | null>(null);
  const [health, setHealth] = useState<AppHealthReport | null>(null);
  const [taskSummary, setTaskSummary] = useState<{ todoCount: number; overdueCount: number } | null>(
    null
  );
  const [recordTotal, setRecordTotal] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.releases(app.id).catch(() => [] as ReleaseView[]),
      api.releasePreflight(app.id).catch(() => null),
      api.appHealth(app.id).catch(() => null),
      api.myApprovalTaskSummary().catch(() => null)
    ]).then(([list, report, healthReport, tasks]) => {
      if (cancelled) return;
      setReleases(list);
      setPreflight(report);
      setHealth(healthReport);
      setTaskSummary(tasks);
    });
    return () => {
      cancelled = true;
    };
  }, [app.id, summary?.activeReleaseVersion, summary?.changedSinceRelease]);

  // 记录总数 = 各表记录合计；单表失败按 0 计。
  useEffect(() => {
    let cancelled = false;
    setRecordTotal(null);
    Promise.all(
      tables.map((table) =>
        api
          .listRecords(app.id, table.code, 1, 1)
          .then((page) => page.total)
          .catch(() => 0)
      )
    ).then((totals) => {
      if (!cancelled) setRecordTotal(totals.reduce((sum, value) => sum + value, 0));
    });
    return () => {
      cancelled = true;
    };
  }, [app.id, tables.length]);

  const activeRelease = releases.find((release) => release.active) ?? null;
  const pendingSteps = preflight?.plan?.steps ?? [];
  const pendingCount = preflight?.hasChanges ? pendingSteps.length : 0;
  const warnCount = (preflight?.warningCount ?? 0) + (preflight?.blockerCount ?? 0);
  const firstWarn = preflight?.groups
    .flatMap((group) => group.checks)
    .find((check) => check.status !== 'PASS');

  const healthRef = useRef<HTMLDivElement>(null);
  const [healthExpanded, setHealthExpanded] = useState(false);
  const [folded, setFolded] = useState<Record<'page' | 'form' | 'table', boolean>>({
    page: false,
    form: false,
    table: false
  });
  const [cardTab, setCardTab] = useState<'all' | 'page' | 'form' | 'table'>('all');
  const [cardQuery, setCardQuery] = useState('');

  function scrollToHealth() {
    setHealthExpanded(true);
    healthRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const query = cardQuery.trim().toLowerCase();
  function matches(name: string, code: string) {
    return !query || name.toLowerCase().includes(query) || code.toLowerCase().includes(query);
  }

  const pageItems = menus.filter((menu) => matches(menu.displayName, menu.code));
  const formItems = forms.filter((form) => matches(form.displayName, form.code));
  const tableItems = tables.filter((table) => matches(table.displayName, table.code));
  const showPages = cardTab === 'all' || cardTab === 'page';
  const showForms = cardTab === 'all' || cardTab === 'form';
  const showTables = cardTab === 'all' || cardTab === 'table';
  const visibleCount =
    (showPages ? pageItems.length : 0) +
    (showForms ? formItems.length : 0) +
    (showTables ? tableItems.length : 0);

  /** 表单卡的区块徽标：子表单组件 + 多行文本等特殊字段。 */
  function formChips(form: (typeof forms)[number]) {
    const chips: Array<{ key: string; label: string }> = [];
    const walk = (fields: typeof form.fields) => {
      for (const field of fields) {
        if (field.subformTableId) {
          const source = tables.find((table) => table.id === field.subformTableId);
          chips.push({ key: `${field.id}-sub`, label: `subform ${source?.displayName ?? '子表单'}` });
        } else if (field.fieldId) {
          const backing = tables
            .flatMap((table) => table.fields)
            .find((item) => item.id === field.fieldId);
          if (backing?.logicalType === 'text_long') {
            chips.push({
              key: `${field.id}-long`,
              label: `text_long ${field.label ?? backing.displayName}`
            });
          }
        }
        if (field.children?.length) walk(field.children);
      }
    };
    walk(form.fields);
    return chips.slice(0, 4);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <style>{HOVER_CSS}</style>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 24px 24px' }}>
        {/* ═══ hero：应用身份与发布口 ═══ */}
        <section
          style={{
            background: tokens.colorBgContainer,
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: tokens.radiusMd,
            padding: '18px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            position: 'relative'
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: tokens.radiusMd,
              background: tokens.colorFillTertiary,
              border: `1px solid ${tokens.colorBorder}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 'none'
            }}
          >
            <AppIcon
              icon={summary?.icon ?? app.icon}
              name={summary?.displayName ?? app.displayName}
              size={20}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 18, fontWeight: 600 }}>
                {summary?.displayName ?? app.displayName}
              </span>
              <span style={{ fontFamily: MONO, fontSize: 12, color: tokens.colorTextSecondary }}>
                {summary?.code ?? app.code}
              </span>
              {summary?.changedSinceRelease || !activeRelease ? (
                <Badge tone="draft">草稿</Badge>
              ) : (
                <Badge tone="pub">已发布 v{activeRelease.releaseVersion}</Badge>
              )}
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginTop: 5,
                fontSize: 13,
                color: tokens.colorTextSecondary
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: tokens.colorFillTertiary,
                    border: `1px solid ${tokens.colorBorder}`,
                    color: tokens.colorTextSecondary,
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flex: 'none'
                  }}
                >
                  {(summary?.owner ?? '—').slice(0, 1)}
                </span>
                {summary?.owner ?? '未指定负责人'}
              </span>
              <span style={{ width: 1, height: 14, background: tokens.colorBorder }} />
              <span>
                {activeRelease
                  ? `上次发布 v${activeRelease.releaseVersion} · ${timeAgo(activeRelease.createdAt)}`
                  : '尚未发布'}
              </span>
            </div>
          </div>
          <div
            style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}
          >
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'settings', label: '应用设置', icon: <SettingOutlined /> },
                  { key: 'webhooks', label: 'Webhook', icon: <SwapOutlined /> },
                  { key: 'versions', label: '版本记录', icon: <DownOutlined /> },
                  { type: 'divider' },
                  { key: 'copy-code', label: '复制 app code', icon: <CopyOutlined /> },
                  { key: 'export', label: '导出元数据', icon: <FileTextOutlined /> },
                  { type: 'divider' },
                  { key: 'archive', label: '归档应用', icon: <WarningOutlined />, danger: true }
                ],
                onClick: ({ key }) => {
                  if (key === 'settings' || key === 'export' || key === 'archive') {
                    onOpenCapability('app-setting');
                  } else if (key === 'webhooks') {
                    onOpenCapability('webhooks');
                  } else if (key === 'versions') {
                    onOpenVersions();
                  } else if (key === 'copy-code') {
                    navigator.clipboard
                      ?.writeText(summary?.code ?? app.code)
                      .then(() => message.success('已复制 app code'))
                      .catch(() => message.warning('复制失败，请手动复制'));
                  }
                }
              }}
            >
              <button type="button" title="更多" style={tbtnStyle}>
                <MoreOutlined />
              </button>
            </Dropdown>
            <button
              type="button"
              onClick={() => onOpenCapability('runtime')}
              style={{ ...btnStyle, ...btnGhostStyle }}
            >
              <PlayCircleOutlined />
              预览运行态
            </button>
            <button
              type="button"
              onClick={() => onOpenRelease('preflight')}
              style={{ ...btnStyle, ...btnPrimaryStyle }}
            >
              <UploadOutlined />
              发布
            </button>
          </div>
          {pendingCount > 0 ? (
            <button type="button" onClick={() => onOpenRelease('migration')} style={pubHintStyle}>
              <WarningOutlined style={{ color: tokens.colorWarning, fontSize: 12 }} />
              草稿有 {pendingCount} 条待迁移
            </button>
          ) : null}
        </section>

        {/* ═══ 统计卡 ═══ */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginTop: 12 }}>
          <StatCard
            icon={<TableOutlined />}
            label="记录总数"
            value={recordTotal ?? '—'}
            hint={`${tables.length} 张表合计`}
            onClick={() => onOpenCapability('runtime')}
          />
          <StatCard
            icon={<SwapOutlined />}
            label="待执行迁移"
            value={pendingCount}
            hint={preflight?.hasChanges ? `草稿 v${preflight.targetVersion} 待执行` : '与当前版本一致'}
            onClick={() => onOpenRelease('migration')}
          />
          <StatCard
            icon={<CheckCircleOutlined />}
            label="待审单数"
            value={taskSummary?.todoCount ?? '—'}
            hint={`其中 ${taskSummary?.overdueCount ?? 0} 单超期`}
            onClick={onOpenTasks}
          />
          <StatCard
            icon={<WarningOutlined />}
            label="校验警告"
            value={warnCount}
            hint={firstWarn ? firstWarn.message : '无警告'}
            tone={warnCount > 0 ? 'warning' : undefined}
            onClick={scrollToHealth}
          />
        </section>

        {/* ═══ 快捷配置入口（七张，流程设计暂缓保留为禁用项） ═══ */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 12, marginTop: 12 }}>
          <EntryCard
            icon={<TableOutlined />}
            name="数据建模"
            desc="改表、字段、关联与索引"
            hint={`${tables.length} 张表`}
            onClick={() => onOpenCapability('model')}
          />
          <EntryCard
            icon={<FormOutlined />}
            name="表单设计"
            desc="改录入表单与联动规则"
            hint={`${forms.length} 个表单`}
            onClick={() => onOpenCapability('form')}
          />
          <EntryCard
            icon={<LayoutOutlined />}
            name="页面设计"
            desc="改 block 布局与指标卡"
            hint={`${menus.length} 个页面`}
            onClick={() => onOpenCapability('page')}
          />
          <EntryCard
            icon={<EyeOutlined />}
            name="视图"
            desc="改列、筛选、排序与聚合"
            onClick={() => onOpenCapability('view')}
          />
          <EntryCard
            icon={<FileTextOutlined />}
            name="数据字典"
            desc="查逻辑类型与字段约束"
            onClick={() => onOpenCapability('admin-dictionaries')}
          />
          <EntryCard
            icon={<LockOutlined />}
            name="权限与成员"
            desc="配角色、行权限与成员"
            onClick={onOpenPermission}
          />
          <Tooltip title="流程设计暂缓，审批使用内置状态机">
            <div>
              <EntryCard
                icon={<SwapOutlined />}
                name="流程设计"
                desc="设计审批流转与办理人"
                disabled
                onClick={() => {}}
              />
            </div>
          </Tooltip>
        </section>

        {/* ═══ 页面 / 表单 / 数据表（分组＋筛选＋搜索） ═══ */}
        <section style={{ marginTop: 8 }}>
          <div style={{ height: 34, display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <div
              style={{
                display: 'inline-flex',
                background: tokens.colorFillTertiary,
                borderRadius: 6,
                padding: 2
              }}
            >
              {(
                [
                  ['all', '全部'],
                  ['page', '页面'],
                  ['form', '表单'],
                  ['table', '数据表']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCardTab(key)}
                  style={{
                    height: 28,
                    padding: '0 14px',
                    border: 'none',
                    borderRadius: 4,
                    background: cardTab === key ? tokens.colorBgContainer : 'transparent',
                    color: cardTab === key ? tokens.colorTextPrimary : tokens.colorTextSecondary,
                    fontWeight: cardTab === key ? 500 : 400,
                    fontSize: 13,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    boxShadow: cardTab === key ? '0 1px 2px rgba(31,35,41,0.08)' : 'none'
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div style={{ marginLeft: 'auto' }}>
              <Input
                allowClear
                value={cardQuery}
                onChange={(event) => setCardQuery(event.target.value)}
                placeholder="搜索名称或 code"
                prefix={<SearchOutlined style={{ color: tokens.colorTextTertiary }} />}
                style={{ width: 220, borderRadius: 6 }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
            {showPages ? (
              <GroupCard
                title="页面"
                count={pageItems.length}
                folded={folded.page}
                onFold={() => setFolded((state) => ({ ...state, page: !state.page }))}
                empty="暂无页面"
              >
                {pageItems.map((menu) => {
                  const blocks = readBlocks(menu, menuFallback(menu));
                  return (
                    <div key={menu.id} style={pageCardStyle} className="dw-card" onClick={() => onOpenPage(menu.id)}>
                      <CardActions
                        onEdit={() => onOpenPage(menu.id)}
                        onCopy={() => {
                          navigator.clipboard?.writeText(menu.code);
                          message.success('已复制 code');
                        }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={pcIconStyle}>
                          <AppIcon icon={menu.icon} name={menu.displayName} size={20} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 16, fontWeight: 600 }}>{menu.displayName}</div>
                          <div style={pcCodeStyle}>
                            <span style={{ fontFamily: MONO }}>{menu.code}</span>
                            <span style={{ width: 1, height: 11, background: tokens.colorBorder }} />
                            <span>{blocks.length} 个 block</span>
                          </div>
                        </div>
                      </div>
                      <div style={blocksStyle}>
                        {blocks.map((block, index) => (
                          <span key={`${block.type}-${index}`} style={bchipStyle}>
                            <i style={bdStyle} />
                            {block.type}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </GroupCard>
            ) : null}
            {showForms ? (
              <GroupCard
                title="表单"
                count={formItems.length}
                folded={folded.form}
                onFold={() => setFolded((state) => ({ ...state, form: !state.form }))}
                empty="暂无表单"
              >
                {formItems.map((form) => (
                  <div key={form.id} style={pageCardStyle} className="dw-card" onClick={() => onOpenForm(form.id)}>
                    <CardActions
                      onEdit={() => onOpenForm(form.id)}
                      onCopy={() => {
                        navigator.clipboard?.writeText(form.code);
                        message.success('已复制 code');
                      }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div style={pcIconStyle}>
                        <FormOutlined style={{ fontSize: 18, color: tokens.colorTextSecondary }} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 16, fontWeight: 600 }}>{form.displayName}</div>
                        <div style={pcCodeStyle}>
                          <span style={{ fontFamily: MONO }}>{form.code}</span>
                          <span style={{ width: 1, height: 11, background: tokens.colorBorder }} />
                          <span>联动 {form.linkages.length} 条</span>
                        </div>
                      </div>
                    </div>
                    {formChips(form).length > 0 ? (
                      <div style={blocksStyle}>
                        {formChips(form).map((chip) => (
                          <span key={chip.key} style={bchipStyle}>
                            <i style={bdStyle} />
                            {chip.label}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ))}
              </GroupCard>
            ) : null}
          </div>

          {showTables ? (
            <div style={{ marginTop: 12 }}>
              <GroupCard
                title="数据表"
                count={tableItems.length}
                folded={folded.table}
                onFold={() => setFolded((state) => ({ ...state, table: !state.table }))}
                empty="暂无数据表"
                grid
              >
                {tableItems.map((table) => {
                  const businessFields = table.fields.filter((field) => !field.system);
                  const marks = table.fields
                    .filter(
                      (field) =>
                        !field.deleted &&
                        (field.logicalType === 'relation' || field.logicalType === 'rollup')
                    )
                    .map((field) => ({
                      id: field.id,
                      kind: field.logicalType,
                      label:
                        field.logicalType === 'relation'
                          ? `relation ${
                              tables.find(
                                (item) => item.id === (field.config as RelationConfig | undefined)?.targetTableId
                              )?.displayName ?? '—'
                            }`
                          : `rollup ${field.displayName}`
                    }));
                  return (
                    <div key={table.id} style={pageCardStyle} className="dw-card" onClick={() => onOpenTable(table.id)}>
                      <CardActions
                        onEdit={() => onOpenTable(table.id)}
                        onCopy={() => {
                          navigator.clipboard?.writeText(table.code);
                          message.success('已复制 code');
                        }}
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ ...pcIconStyle, width: 32, height: 32 }}>
                          <AppIcon icon={table.icon} name={table.displayName} size={16} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>{table.displayName}</div>
                          <div
                            style={{
                              fontFamily: MONO,
                              fontSize: 12,
                              color: tokens.colorTextSecondary,
                              marginTop: 2
                            }}
                          >
                            {table.code}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                        <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>
                          {businessFields.length} 个字段
                        </span>
                        {marks.length > 0 ? (
                          <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {marks.map((mark) => (
                              <span key={mark.id} style={fmarkStyle}>
                                <i
                                  style={{
                                    ...bdStyle,
                                    background: mark.kind === 'relation' ? '#5F5A9E' : tokens.colorPrimary
                                  }}
                                />
                                {mark.label}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </GroupCard>
            </div>
          ) : null}

          {visibleCount === 0 ? <div style={cardEmptyStyle}>没有匹配的页面或数据表</div> : null}
        </section>

        {/* ═══ 健康检查 ═══ */}
        <div ref={healthRef} style={{ height: 34, display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>健康检查</span>
          <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>发布前检查清单</span>
          <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
          <button
            type="button"
            onClick={() => setHealthExpanded((value) => !value)}
            className="dw-link"
            style={linkBtnStyle}
          >
            {healthExpanded ? '收起明细' : '展开明细'}
          </button>
        </div>
        <div
          style={{
            background: tokens.colorBgContainer,
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: tokens.radiusMd,
            overflow: 'hidden'
          }}
        >
          {GROUPS.map((group, groupIndex) => {
            const issues = health?.[group.key] ?? null;
            const failed = (issues?.length ?? 0) > 0;
            return (
              <div
                key={group.key}
                style={{
                  borderBottom:
                    groupIndex < GROUPS.length - 1 ? `1px solid ${tokens.colorBorder}` : 'none'
                }}
              >
                <div style={{ height: 52, display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px' }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      flex: 'none',
                      background:
                        issues === null
                          ? tokens.colorTextTertiary
                          : failed
                            ? tokens.colorWarning
                            : tokens.colorSuccess
                    }}
                  />
                  <span style={{ fontSize: 14, fontWeight: 500, width: 132, flex: 'none' }}>{group.label}</span>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      width: 56,
                      flex: 'none',
                      color:
                        issues === null
                          ? tokens.colorTextTertiary
                          : failed
                            ? tokens.colorWarningText
                            : tokens.colorSuccessText
                    }}
                  >
                    {issues === null ? '检查中' : failed ? '警告' : '通过'}
                  </span>
                  <span
                    style={{
                      flex: 1,
                      fontSize: 13,
                      color: tokens.colorTextSecondary,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {issues === null
                      ? '—'
                      : failed && issues[0]
                        ? `${issues[0].message}${issues.length > 1 ? ` 等 ${issues.length} 条` : ''}`
                        : '暂无问题'}
                  </span>
                  <button
                    type="button"
                    className="dw-link"
                    style={linkBtnStyle}
                    onClick={() => {
                      if (failed && issues && issues[0]) {
                        onRepairHealth(group.key, issues[0]);
                      } else if (group.key === 'permissionIssues') {
                        onOpenPermission();
                      } else if (group.key === 'unpublishedChanges') {
                        onOpenRelease('preflight');
                      } else if (group.key === 'unboundPages') {
                        onOpenCapability('page');
                      } else if (group.key === 'invalidFieldRefs') {
                        onOpenCapability('model');
                      } else {
                        onOpenCapability('form');
                      }
                    }}
                  >
                    {failed ? '去处理' : '查看'}
                  </button>
                </div>
                {healthExpanded && issues ? (
                  <div style={{ padding: '10px 16px 12px 44px', background: tokens.colorFillTertiary }}>
                    {issues.map((issue, index) => (
                      <div
                        key={`${issue.targetId}-${index}`}
                        style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: 1.9 }}
                      >
                        <span style={{ fontFamily: MONO, color: tokens.colorTextSecondary, flex: 'none' }}>
                          {issue.targetName ?? issue.targetId}
                        </span>
                        <span style={{ color: tokens.colorTextSecondary }}>→ {issue.message}</span>
                      </div>
                    ))}
                    <div style={{ fontSize: 13, color: tokens.colorTextTertiary, marginTop: 2 }}>
                      规则：{group.hint}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* ═══ 状态条 ═══ */}
      <div
        style={{
          flex: 'none',
          height: 32,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 16px',
          background: tokens.colorBgContainer,
          borderTop: `1px solid ${tokens.colorBorder}`,
          fontSize: 12,
          color: tokens.colorTextSecondary
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: tokens.colorSuccess }} />
          {activeRelease ? `已发布 v${activeRelease.releaseVersion} 运行中` : '尚未发布'}
        </span>
        <span style={{ width: 1, height: 14, background: tokens.colorBorder }} />
        <button type="button" className="dw-warnclick" onClick={scrollToHealth} style={warnClickStyle}>
          <WarningOutlined style={{ fontSize: 12 }} />
          校验警告 {warnCount} 条
        </button>
        <span style={{ width: 1, height: 14, background: tokens.colorBorder }} />
        <button
          type="button"
          className="dw-warnclick"
          onClick={() => onOpenRelease('migration')}
          style={warnClickStyle}
        >
          <WarningOutlined style={{ fontSize: 12 }} />
          待执行迁移 {pendingCount} 条
        </button>
      </div>
    </div>
  );
}

/** 相对时间（中文），用于「上次发布 · x 前」。 */
function timeAgo(iso: string): string {
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} 个月前`;
  return `${Math.floor(months / 12)} 年前`;
}

/** 菜单回退定位：把菜单的展示目标还原成 readBlocks 需要的 view/form id（表菜单没有布局块）。 */
function menuFallback(menu: SchemaMenu): { viewId?: string | null; formId?: string | null } {
  if (menu.menuType === 'VIEW') return { viewId: menu.targetId };
  if (menu.menuType === 'FORM') return { formId: menu.targetId };
  return {};
}

function Badge({ tone, children }: { tone: 'pub' | 'draft'; children: ReactNode }) {
  const published = tone === 'pub';
  return (
    <span
      style={{
        height: 22,
        padding: '0 8px',
        borderRadius: 11,
        fontSize: 12,
        fontWeight: 500,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        border: `1px solid ${published ? tokens.colorSuccessBorder : tokens.colorWarningBorder}`,
        background: published ? tokens.colorSuccessBg : tokens.colorWarningBg,
        color: published ? tokens.colorSuccessText : tokens.colorWarningText,
        flex: 'none'
      }}
    >
      <i
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          flex: 'none',
          background: published ? tokens.colorSuccess : tokens.colorWarning
        }}
      />
      {children}
    </span>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
  tone,
  onClick
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint: string;
  tone?: 'warning';
  onClick?: () => void;
}) {
  return (
    <div
      className="dw-stat"
      onClick={onClick}
      style={{
        background: tone === 'warning' ? tokens.colorWarningBg : tokens.colorBgContainer,
        border: `1px solid ${tone === 'warning' ? tokens.colorWarningBorder : tokens.colorBorder}`,
        borderRadius: tokens.radiusMd,
        padding: '12px 16px',
        cursor: 'pointer',
        transition: `border-color 0.15s, box-shadow 0.15s`,
        minWidth: 0
      }}
    >
      <div
        style={{
          fontSize: 13,
          color: tone === 'warning' ? tokens.colorWarningText : tokens.colorTextSecondary,
          display: 'flex',
          alignItems: 'center',
          gap: 6
        }}
      >
        <span style={{ color: tone === 'warning' ? tokens.colorWarning : tokens.colorTextTertiary, fontSize: 12 }}>
          {icon}
        </span>
        {label}
      </div>
      <div
        style={{
          fontSize: 18,
          fontWeight: 600,
          marginTop: 2,
          color: tone === 'warning' ? tokens.colorWarningText : tokens.colorTextPrimary
        }}
      >
        {value}
      </div>
      <div
        style={{
          fontSize: 12,
          color: tokens.colorTextSecondary,
          marginTop: 2,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }}
      >
        {hint}
      </div>
    </div>
  );
}

function EntryCard({
  icon,
  name,
  desc,
  hint,
  disabled,
  onClick
}: {
  icon: ReactNode;
  name: string;
  desc: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="dw-entry"
      onClick={disabled ? undefined : onClick}
      style={{
        position: 'relative',
        background: tokens.colorBgContainer,
        border: `1px solid ${tokens.colorBorder}`,
        borderRadius: tokens.radiusMd,
        padding: '12px 14px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        transition: `border-color 0.15s, box-shadow 0.15s`
      }}
    >
      {hint ? (
        <span className="ehint" style={eHintStyle}>
          {hint}
        </span>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={eIconStyle}>{icon}</span>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{name}</span>
      </div>
      <div style={{ fontSize: 12, color: tokens.colorTextSecondary, marginTop: 6, lineHeight: 1.5 }}>{desc}</div>
    </div>
  );
}

function GroupCard({
  title,
  count,
  folded,
  onFold,
  empty,
  grid,
  children
}: {
  title: string;
  count: number;
  folded: boolean;
  onFold: () => void;
  empty: string;
  grid?: boolean;
  children: ReactNode;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ height: 34, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <button
          type="button"
          onClick={onFold}
          style={{
            border: 'none',
            background: 'none',
            padding: 0,
            cursor: 'pointer',
            color: tokens.colorTextSecondary,
            display: 'flex',
            transform: folded ? 'rotate(-90deg)' : 'none',
            transition: `transform 0.15s`
          }}
        >
          <DownOutlined style={{ fontSize: 11 }} />
        </button>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
        <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>{count} 个</span>
        <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
      </div>
      {!folded ? (
        count === 0 ? (
          <div style={cardEmptyStyle}>{empty}</div>
        ) : (
          <div
            style={
              grid
                ? { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }
                : { display: 'flex', flexDirection: 'column', gap: 12 }
            }
          >
            {children}
          </div>
        )
      ) : null}
    </div>
  );
}

function CardActions({ onEdit, onCopy }: { onEdit: () => void; onCopy: () => void }) {
  return (
    <div
      className="card-acts"
      style={{
        position: 'absolute',
        top: 10,
        right: 10,
        display: 'flex',
        gap: 6
      }}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onEdit();
        }}
        style={actBtnStyle}
      >
        <EditOutlined style={{ fontSize: 12 }} />
        编辑
      </button>
      <button
        type="button"
        title="复制 code"
        onClick={(event) => {
          event.stopPropagation();
          onCopy();
        }}
        style={{ ...actBtnStyle, width: 28, padding: 0, justifyContent: 'center' }}
      >
        <CopyOutlined style={{ fontSize: 12 }} />
      </button>
    </div>
  );
}

const btnStyle = {
  height: 36,
  padding: '0 16px',
  borderRadius: 6,
  fontSize: 14,
  fontWeight: 500,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: `all 0.15s`
} as const;

const btnGhostStyle = {
  border: `1px solid ${tokens.colorBorder}`,
  background: tokens.colorBgContainer,
  color: tokens.colorTextPrimary
} as const;

const btnPrimaryStyle = {
  border: 'none',
  background: tokens.colorPrimary,
  color: '#fff'
} as const;

const tbtnStyle = {
  width: 36,
  height: 36,
  borderRadius: 6,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: tokens.colorTextSecondary,
  border: `1px solid ${tokens.colorBorder}`,
  background: tokens.colorBgContainer,
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: `all 0.15s`
} as const;

const pubHintStyle = {
  position: 'absolute' as const,
  right: 20,
  bottom: 8,
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  border: 'none',
  background: 'none',
  padding: 0,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 12,
  color: tokens.colorWarningText
};

const pageCardStyle = {
  position: 'relative' as const,
  background: tokens.colorBgContainer,
  border: `1px solid ${tokens.colorBorder}`,
  borderRadius: tokens.radiusMd,
  padding: 14,
  cursor: 'pointer',
  transition: `border-color 0.15s, box-shadow 0.15s`
};

const pcIconStyle = {
  width: 40,
  height: 40,
  borderRadius: tokens.radiusSm,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: 'none'
} as const;

const pcCodeStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 12,
  color: tokens.colorTextSecondary,
  marginTop: 3
} as const;

const blocksStyle = {
  display: 'flex',
  flexWrap: 'wrap' as const,
  gap: 6,
  marginTop: 10
};

const bchipStyle = {
  height: 20,
  padding: '0 8px',
  borderRadius: 10,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  color: tokens.colorTextSecondary,
  fontFamily: MONO,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5
} as const;

const bdStyle = {
  width: 6,
  height: 6,
  borderRadius: '50%',
  background: '#5F5A9E',
  flex: 'none'
} as const;

const fmarkStyle = {
  height: 20,
  padding: '0 8px',
  borderRadius: 10,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  color: tokens.colorTextSecondary,
  fontFamily: MONO,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5
} as const;

const cardEmptyStyle = {
  padding: '24px 0',
  textAlign: 'center' as const,
  fontSize: 13,
  color: tokens.colorTextTertiary
};

const actBtnStyle = {
  height: 28,
  padding: '0 10px',
  borderRadius: 6,
  border: `1px solid ${tokens.colorBorder}`,
  background: tokens.colorBgContainer,
  color: tokens.colorTextPrimary,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  cursor: 'pointer',
  fontFamily: 'inherit'
} as const;

const linkBtnStyle = {
  border: 'none',
  background: 'none',
  padding: '4px 8px',
  borderRadius: 4,
  fontSize: 13,
  color: tokens.colorPrimary,
  cursor: 'pointer',
  fontFamily: 'inherit'
} as const;

const warnClickStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  border: 'none',
  background: 'none',
  padding: '2px 8px',
  borderRadius: 4,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 13,
  color: tokens.colorWarningText
} as const;

const eIconStyle = {
  width: 28,
  height: 28,
  borderRadius: 6,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: tokens.colorTextSecondary,
  flex: 'none'
} as const;

const eHintStyle = {
  position: 'absolute' as const,
  top: 10,
  right: 10,
  height: 20,
  padding: '0 7px',
  borderRadius: 10,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  color: tokens.colorTextSecondary,
  fontFamily: MONO,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center'
} as const;

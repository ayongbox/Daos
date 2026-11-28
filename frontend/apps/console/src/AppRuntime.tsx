import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Input,
  Segmented,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import { DownOutlined, RightOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import {
  AppIcon,
  DetailDrawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  SkeletonCard,
  StatCards,
  StatusTag,
  tokens
} from '@daos/ui';
import type { SchemaApp } from '@daos/metadata';
import { ApiError } from '@daos/sdk';
import {
  api,
  errorText,
  type FormRecordDetail,
  type FormSummary,
  type MenuSummary,
  type RenderNode,
  type ViewDetail,
  type ViewSummary
} from './api';
import { FormRuntime } from './FormRuntime';
import { readBlocks } from './pageLayout';
import { DEFAULT_GROUP_ID } from './routes';
import { RuntimeView } from './runtime/RuntimeView';
import { ApprovalPanel } from './runtime/approval/ApprovalPanel';
import { RecordAttachmentPanel } from './runtime/attachments/RecordAttachmentPanel';

export interface RuntimeRecordDeepLink {
  /** 深链身份（tableId|recordId|approvalInstanceId[#nonce]）：同值不重放，nonce 变化触发重放。 */
  key: string;
  tableId: string;
  recordId: string;
  approvalInstanceId: string;
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (Array.isArray(value)) return `${value.length} 项`;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function metricValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? '是' : '否';
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(numeric);
  }
  return String(value);
}

/** 指标卡：按视图汇总展示；未配置汇总时回退为记录数。 */
function MetricsBlock({ appId, viewCode }: { appId: string; viewCode: string }) {
  const [detail, setDetail] = useState<ViewDetail | null>(null);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setSummary(null);
    setTotal(null);
    setLoadError(null);
    setLoading(true);
    api
      .view(appId, viewCode)
      .then(async (value) => {
        if (cancelled) return;
        setDetail(value);
        if (value.aggregations.length > 0) {
          const data = await api.viewSummary(appId, viewCode);
          if (!cancelled) setSummary(data);
        } else {
          const page = await api.viewRecords(appId, viewCode, 1, 1);
          if (!cancelled) setTotal(page.total);
        }
      })
      .catch((cause) => {
        const text = errorText(cause, '指标加载失败');
        if (!cancelled && text) setLoadError(text);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, viewCode, reloadKey]);

  if (loading) return <SkeletonCard rows={2} />;
  if (loadError) {
    return (
      <ErrorState
        compact
        description={loadError}
        onRetry={() => setReloadKey((value) => value + 1)}
      />
    );
  }
  if (!detail) return <EmptyState compact title="指标视图不可用" />;

  const items =
    detail.aggregations.length > 0
      ? detail.aggregations.map((aggregate) => ({
          label: aggregate.displayName,
          value: summary?.[aggregate.displayName]
        }))
      : [{ label: '记录数', value: total }];

  return (
    <StatCards
      items={items.map((item) => ({ label: item.label, value: metricValue(item.value) }))}
    />
  );
}

/** 把草稿菜单解析成运行菜单结构（含 GROUP 分组节点），用于设计预览。 */
export function draftMenuList(draft: SchemaApp): MenuSummary[] {
  return (draft.menus ?? [])
    .filter((menu) => !menu.deleted && menu.visible)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((menu) => {
      if (menu.menuType === 'GROUP') {
        return {
          menuId: menu.id,
          menuCode: menu.code,
          displayName: menu.displayName,
          icon: menu.icon,
          menuType: 'GROUP',
          targetId: '',
          targetCode: null,
          formCode: null,
          layout: null,
          groupId:
            typeof menu.ext?.groupId === 'string' && menu.ext.groupId ? menu.ext.groupId : null
        };
      }
      const view =
        menu.menuType === 'VIEW'
          ? (draft.views ?? []).find((item) => !item.deleted && item.id === menu.targetId)
          : undefined;
      const targetForm =
        menu.menuType === 'FORM'
          ? draft.forms.find((item) => !item.deleted && item.id === menu.targetId)
          : undefined;
      const boundFormId = typeof menu.ext?.formId === 'string' ? menu.ext.formId : null;
      const boundForm = boundFormId
        ? draft.forms.find((item) => !item.deleted && item.id === boundFormId)
        : undefined;
      const tableId =
        view?.tableId ??
        targetForm?.tableId ??
        (menu.menuType === 'TABLE' ? menu.targetId : null);
      const fallbackForm = tableId
        ? draft.forms.find((item) => !item.deleted && item.tableId === tableId)
        : undefined;
      return {
        menuId: menu.id,
        menuCode: menu.code,
        displayName: menu.displayName,
        icon: menu.icon,
        menuType: menu.menuType,
        targetId: menu.targetId,
        targetCode: view?.code ?? targetForm?.code ?? null,
        formCode: (targetForm ?? boundForm ?? fallbackForm)?.code ?? null,
        groupId:
          typeof menu.ext?.groupId === 'string' && menu.ext.groupId ? menu.ext.groupId : null,
        layout: {
          blocks: readBlocks(menu, {
            viewId: view?.id,
            formId: (targetForm ?? boundForm ?? fallbackForm)?.id
          })
        }
      };
    });
}

function leafNodes(nodes: RenderNode[]): RenderNode[] {
  return nodes.flatMap((node) =>
    node.component === 'subform'
      ? []
      : [...(node.fieldCode ? [node] : []), ...leafNodes(node.children)]
  );
}

function subformNodes(nodes: RenderNode[]): RenderNode[] {
  return nodes.flatMap((node) =>
    node.component === 'subform' ? [node] : subformNodes(node.children)
  );
}

/** 记录详情：只读展示主表字段与子表数据，编辑操作交给表单运行时。 */
function RecordViewer({
  appId,
  formCode,
  recordId,
  reloadKey = 0,
  readOnly = false,
  approvalInstanceId,
  focusApproval = false,
  onRecordsChanged
}: {
  appId: string;
  formCode: string;
  recordId: string;
  reloadKey?: number;
  readOnly?: boolean;
  approvalInstanceId?: string;
  focusApproval?: boolean;
  onRecordsChanged?: () => void;
}) {
  const [detail, setDetail] = useState<FormRecordDetail | null>(null);
  const [nodes, setNodes] = useState<RenderNode[] | null>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setNodes(null);
    setTableId(null);
    setError(null);
    Promise.all([
      api.renderForm(appId, formCode, 'VIEW'),
      api.formRecord(appId, formCode, recordId)
    ])
      .then(([render, record]) => {
        if (cancelled) return;
        setNodes(render.tree.nodes);
        setTableId(render.tableId);
        setDetail(record);
      })
      .catch((cause) => {
        if (!cancelled) setError(cause);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, formCode, recordId, reloadKey, retryKey]);

  if (error) {
    const description = errorText(error, '详情加载失败') ?? '登录状态已失效';
    return error instanceof ApiError && error.status === 403 ? (
      <ForbiddenState compact description={description} />
    ) : (
      <ErrorState
        compact
        title={error instanceof ApiError && error.status === 404 ? '记录不存在' : '详情加载失败'}
        description={description}
        onRetry={() => setRetryKey((value) => value + 1)}
      />
    );
  }
  if (!detail || !nodes || !tableId) return <SkeletonCard avatar rows={4} />;

  const fields = leafNodes(nodes).filter((node) => !node.hidden);
  const subforms = subformNodes(nodes);

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Descriptions bordered size="small" column={1}>
        {fields.map((node) => {
          const code = node.fieldCode as string;
          const display = detail.record[`${code}_display`];
          return (
            <Descriptions.Item key={node.id} label={node.label ?? code}>
              {displayValue(
                display !== null && display !== undefined && display !== ''
                  ? display
                  : detail.record[code]
              )}
            </Descriptions.Item>
          );
        })}
      </Descriptions>

      <ApprovalPanel
        appId={appId}
        tableId={tableId}
        recordId={recordId}
        recordVersion={Number(detail.record.version ?? 0)}
        readOnly={readOnly}
        initialInstanceId={approvalInstanceId}
        focusApproval={focusApproval}
        onChanged={(next) => {
          setDetail((current) =>
            current
              ? {
                  ...current,
                  record: {
                    ...current.record,
                    version: next.recordVersion,
                    approval_status:
                      next.instance.status === 'WITHDRAWN' ? 'DRAFT' : next.instance.status,
                    reject_reason:
                      next.instance.status === 'REJECTED'
                        ? [...next.events].reverse().find((event) => event.type === 'REJECTED')?.comment ?? null
                        : null
                  }
                }
              : current
          );
          onRecordsChanged?.();
        }}
        onConflict={() => {
          setRetryKey((value) => value + 1);
          onRecordsChanged?.();
        }}
      />

      <RecordAttachmentPanel
        appId={appId}
        tableId={tableId}
        recordId={recordId}
        readOnly={readOnly}
      />

      {subforms.map((node) => {
        const columns: ColumnsType<Record<string, unknown>> = node.children
          .filter((child) => child.fieldCode)
          .map((child) => {
            const code = child.fieldCode as string;
            return {
              title: child.label ?? code,
              dataIndex: code,
              key: code,
              ellipsis: true,
              render: (value: unknown, record: Record<string, unknown>) =>
                displayValue(record[`${code}_display`] ?? value)
            };
          });
        return (
          <Card key={node.id} size="small" title={node.label ?? '明细'}>
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              scroll={{ x: 600 }}
              columns={columns}
              dataSource={detail.subforms[node.id] ?? []}
              locale={{ emptyText: '暂无明细' }}
            />
          </Card>
        );
      })}
    </Space>
  );
}
/** 运行导航的分组节点：GROUP 菜单为真实分组，synthetic 为「未分组」合成分组。 */
export interface MenuGroupNode {
  groupId: string;
  displayName: string;
  icon?: string | null;
  synthetic: boolean;
  items: MenuSummary[];
  /** 二级子分组（分组只允许嵌套一层）。 */
  subGroups: MenuGroupNode[];
}

/**
 * 把菜单列表按两级分组归组（顶级分组 → 子分组 → 叶子），保持传入顺序：
 * 叶子与子分组都经 ext.groupId 归属父级；无归属或归属已失效的叶子进「未分组」合成分组；
 * 超出两级的脏数据子分组提升为顶级分组，保证每个节点只渲染一次。
 */
export function buildMenuGroups(menus: MenuSummary[]): MenuGroupNode[] {
  const groups = menus.filter((menu) => menu.menuType === 'GROUP');
  const leaves = menus.filter((menu) => menu.menuType !== 'GROUP');
  const byId = new Map(groups.map((group) => [group.menuId, group]));
  const parentOf = (group: MenuSummary): MenuSummary | null => {
    if (!group.groupId || group.groupId === group.menuId) return null;
    return byId.get(group.groupId) ?? null;
  };
  const topLevel: MenuSummary[] = [];
  const subGroupsOf = new Map<string, MenuSummary[]>();
  for (const group of groups) {
    const parent = parentOf(group);
    // 只有父级是顶级分组时才作子分组（两级），其余（含循环引用脏数据）提升为顶级。
    if (parent && parentOf(parent) === null) {
      subGroupsOf.set(parent.menuId, [...(subGroupsOf.get(parent.menuId) ?? []), group]);
    } else {
      topLevel.push(group);
    }
  }
  const itemsOf = (groupId: string) => leaves.filter((menu) => menu.groupId === groupId);
  const nodeOf = (group: MenuSummary, subGroups: MenuGroupNode[]): MenuGroupNode => ({
    groupId: group.menuId,
    displayName: group.displayName,
    icon: group.icon,
    synthetic: false,
    items: itemsOf(group.menuId),
    subGroups
  });
  const nodes: MenuGroupNode[] = topLevel.map((group) =>
    nodeOf(group, (subGroupsOf.get(group.menuId) ?? []).map((sub) => nodeOf(sub, [])))
  );
  const known = new Set(groups.map((group) => group.menuId));
  const ungrouped = leaves.filter((menu) => !menu.groupId || !known.has(menu.groupId));
  if (ungrouped.length > 0) {
    nodes.push({
      groupId: DEFAULT_GROUP_ID,
      displayName: '未分组',
      icon: null,
      synthetic: true,
      items: ungrouped,
      subGroups: []
    });
  }
  return nodes;
}

/** 运行端左侧分组导航：搜索 + 折叠分组 + 当前项高亮（对齐 design-demos/daos-app-runtime.html）。 */
function RunNav({
  groups,
  selectedMenuId,
  onSelectMenu,
  markUnpublished
}: {
  groups: MenuGroupNode[];
  selectedMenuId: string | null;
  onSelectMenu: (menuId: string) => void;
  /** 预览态标记未发布页面；运行态不传。 */
  markUnpublished?: (menu: MenuSummary) => boolean;
}) {
  const [keyword, setKeyword] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const matchKeyword = (item: MenuSummary) => item.displayName.includes(keyword.trim());
  const filtered = groups
    .map((group) => ({
      ...group,
      items: group.items.filter(matchKeyword),
      subGroups: group.subGroups
        .map((sub) => ({ ...sub, items: sub.items.filter(matchKeyword) }))
        .filter((sub) => sub.items.length > 0)
    }))
    .filter((group) => group.items.length > 0 || group.subGroups.length > 0);
  // 没有真实分组时整棵树平铺，不渲染分组头。
  const flat = groups.every((group) => group.synthetic);

  function renderItem(item: MenuSummary) {
    const selected = item.menuId === selectedMenuId;
    return (
      <button
        key={item.menuId}
        type="button"
        onClick={() => onSelectMenu(item.menuId)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '7px 10px',
          borderRadius: tokens.radiusSm,
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          background: selected ? tokens.colorPrimaryBg : 'transparent',
          color: selected ? tokens.colorPrimary : tokens.colorTextPrimary
        }}
      >
        <AppIcon icon={item.icon} name={item.displayName} size={20} />
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontSize: 13
          }}
        >
          {item.displayName}
        </span>
        {markUnpublished?.(item) ? <Tag style={{ marginInlineEnd: 0 }}>未发布</Tag> : null}
      </button>
    );
  }

  function renderHeader(group: MenuGroupNode, count: number, indent: number) {
    const isCollapsed = collapsed[group.groupId] ?? false;
    return (
      <button
        type="button"
        onClick={() => setCollapsed((current) => ({ ...current, [group.groupId]: !isCollapsed }))}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: `6px 8px 6px ${8 + indent}px`,
          border: 'none',
          borderRadius: tokens.radiusSm,
          background: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
          color: tokens.colorTextSecondaryStrong,
          fontSize: 12,
          fontWeight: 500
        }}
      >
        {isCollapsed ? <RightOutlined style={{ fontSize: 10 }} /> : <DownOutlined style={{ fontSize: 10 }} />}
        {group.icon ? <AppIcon icon={group.icon} name={group.displayName} size={16} /> : null}
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {group.displayName}
        </span>
        <span>{count}</span>
      </button>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ padding: 12 }}>
        <Input
          allowClear
          size="small"
          prefix={<SearchOutlined />}
          placeholder="搜索页面"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '0 8px 12px' }}>
        {filtered.map((group) => {
          const total =
            group.items.length +
            group.subGroups.reduce((sum, sub) => sum + sub.items.length, 0);
          const body = (
            <>
              {group.items.map(renderItem)}
              {group.subGroups.map((sub) => {
                const subCollapsed = collapsed[sub.groupId] ?? false;
                return (
                  <div key={sub.groupId} style={{ marginTop: 2 }}>
                    {renderHeader(sub, sub.items.length, 14)}
                    {subCollapsed ? null : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {sub.items.map(renderItem)}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          );
          if (flat) return <div key={group.groupId}>{body}</div>;
          const isCollapsed = collapsed[group.groupId] ?? false;
          return (
            <div key={group.groupId} style={{ marginBottom: 8 }}>
              {renderHeader(group, total, 0)}
              {isCollapsed ? null : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{body}</div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 ? <EmptyState compact title="没有匹配的页面" /> : null}
      </div>
    </div>
  );
}

export interface AppRuntimeProps {
  appId: string;
  /** run = 运行态（独立外壳，只读已发布内容）；preview = 设计预览（草稿结构，未发布也能看）。 */
  variant: 'run' | 'preview';
  /** 菜单树（含 GROUP 分组节点，顺序即展示顺序）。 */
  menus: MenuSummary[];
  selectedMenuId: string | null;
  onSelectMenu: (menuId: string) => void;
  /** 纯视图页的当前视图（URL 第 4 段）；null = 页面默认视图。 */
  selectedViewId?: string | null;
  onSelectView?: (viewId: string | null) => void;
  /** 草稿结构：预览态用于解析草稿编码与布局。 */
  draft?: SchemaApp | null;
  initialRecord?: RuntimeRecordDeepLink | null;
  archived?: boolean;
}

export function AppRuntime({
  appId,
  variant,
  menus,
  selectedMenuId,
  onSelectMenu,
  selectedViewId,
  onSelectView,
  draft,
  initialRecord,
  archived = false
}: AppRuntimeProps) {
  const [publishedForms, setPublishedForms] = useState<FormSummary[]>([]);
  const [publishedViews, setPublishedViews] = useState<ViewSummary[]>([]);
  const [publishedStructureReady, setPublishedStructureReady] = useState(false);
  const [editor, setEditor] = useState<{ formCode: string; recordId?: string } | null>(null);
  const [viewer, setViewer] = useState<{
    formCode: string;
    recordId: string;
    focusApproval: boolean;
    approvalInstanceId?: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewerKey, setViewerKey] = useState(0);
  const [structureKey, setStructureKey] = useState(0);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const appliedDeepLink = useRef<string | null>(null);

  const readOnly = archived || variant === 'preview';
  const canWrite = variant === 'run' && !archived;

  function refreshShell() {
    setStructureKey((current) => current + 1);
    setReloadKey((current) => current + 1);
  }

  // 目标是否已发布：预览态草稿新增的目标不发请求，只提示未发布，避免 404。
  function isPublishedView(code: string | null): boolean {
    return variant !== 'preview' || (code !== null && publishedViews.some((view) => view.viewCode === code));
  }
  function isPublishedForm(code: string | null): boolean {
    return variant !== 'preview' || (code !== null && publishedForms.some((form) => form.formCode === code));
  }

  useEffect(() => {
    let cancelled = false;
    api.forms(appId)
      .then((value) => {
        if (!cancelled) {
          setPublishedForms(value);
          setPublishedStructureReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setPublishedStructureReady(true);
      });
    api
      .views(appId)
      .then((value) => {
        if (!cancelled) setPublishedViews(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [appId, structureKey]);

  // 切换页面时关闭抽屉，避免旧页面的记录残留。
  useEffect(() => {
    setEditor(null);
    setViewer(null);
  }, [selectedMenuId]);

  // 受控选择兜底：选中项失效（空地址/分组节点）时落到第一个叶子页面。
  useEffect(() => {
    if (
      selectedMenuId &&
      menus.some((menu) => menu.menuId === selectedMenuId && menu.menuType !== 'GROUP')
    ) {
      return;
    }
    const first = menus.find((menu) => menu.menuType !== 'GROUP');
    if (first) onSelectMenu(first.menuId);
  }, [menus, selectedMenuId, onSelectMenu]);

  // 任务中心深链：按数据表定位页面菜单与表单（仅运行态）。
  useEffect(() => {
    if (
      variant !== 'run' ||
      !initialRecord ||
      !publishedStructureReady ||
      appliedDeepLink.current === initialRecord.key
    ) {
      return;
    }
    appliedDeepLink.current = initialRecord.key;
    const menu = menus.find((item) => {
      if (item.menuType === 'FORM' && item.targetId === initialRecord.tableId) return true;
      if (item.menuType !== 'FORM' && item.formCode) {
        return publishedForms.some(
          (form) => form.formCode === item.formCode && form.tableId === initialRecord.tableId
        );
      }
      return false;
    });
    const form = publishedForms.find((item) => item.tableId === initialRecord.tableId);
    if (!menu || !form) {
      setDeepLinkError('没有找到这条待办对应的页面菜单或表单，请确认应用已发布。');
      return;
    }
    setDeepLinkError(null);
    onSelectMenu(menu.menuId);
    setViewer({
      formCode: form.formCode,
      recordId: initialRecord.recordId,
      focusApproval: true,
      approvalInstanceId: initialRecord.approvalInstanceId || undefined
    });
    setViewerKey((current) => current + 1);
  }, [variant, menus, initialRecord, publishedForms, publishedStructureReady, onSelectMenu]);

  function viewCodeOf(viewId?: string): string | null {
    if (!viewId) return null;
    if (variant === 'preview') {
      return draft?.views?.find((view) => !view.deleted && view.id === viewId)?.code ?? null;
    }
    return publishedViews.find((view) => view.viewId === viewId)?.viewCode ?? null;
  }

  function formCodeOf(formId?: string): string | null {
    if (!formId) return null;
    if (variant === 'preview') {
      return draft?.forms.find((form) => !form.deleted && form.id === formId)?.code ?? null;
    }
    return publishedForms.find((form) => form.formId === formId)?.formCode ?? null;
  }

  /** 页面绑定的数据表：预览解析草稿，运行解析已发布。 */
  function tableIdOf(menu: MenuSummary): string | null {
    if (menu.menuType === 'VIEW') {
      return variant === 'preview'
        ? (draft?.views ?? []).find((view) => !view.deleted && view.id === menu.targetId)?.tableId ?? null
        : publishedViews.find((view) => view.viewId === menu.targetId)?.tableId ?? null;
    }
    if (menu.menuType === 'FORM') {
      return variant === 'preview'
        ? draft?.forms.find((form) => !form.deleted && form.id === menu.targetId)?.tableId ?? null
        : publishedForms.find((form) => form.formId === menu.targetId)?.tableId ?? null;
    }
    return null;
  }

  const activeMenu =
    menus.find((menu) => menu.menuId === selectedMenuId && menu.menuType !== 'GROUP') ?? null;
  const pageTargetCode = activeMenu && activeMenu.targetCode ? activeMenu.targetCode : null;
  const activeFormCode = activeMenu?.formCode ?? null;
  const layoutBlocks = activeMenu?.layout?.blocks ?? [];
  const isPureViewPage = activeMenu?.menuType === 'VIEW' && layoutBlocks.length === 0;
  const activeTableId = activeMenu ? tableIdOf(activeMenu) : null;

  // 纯视图页的视图切换（URL 第 4 段）：默认视图 = 菜单绑定视图。
  const viewOptions = useMemo(() => {
    if (!activeTableId) return [];
    return variant === 'preview'
      ? (draft?.views ?? [])
          .filter((view) => !view.deleted && view.tableId === activeTableId)
          .map((view) => ({
            viewId: view.id,
            label: view.displayName,
            code: view.code,
            published: publishedViews.some((item) => item.viewCode === view.code)
          }))
      : publishedViews
          .filter((view) => view.tableId === activeTableId)
          .map((view) => ({
            viewId: view.viewId,
            label: view.displayName,
            code: view.viewCode,
            published: true
          }));
  }, [variant, activeTableId, draft, publishedViews]);

  const activeView =
    (selectedViewId ? viewOptions.find((option) => option.viewId === selectedViewId) : undefined) ??
    (activeMenu ? viewOptions.find((option) => option.viewId === activeMenu.targetId) : undefined) ??
    viewOptions[0] ??
    null;
  const activeViewCode = activeView?.code ?? pageTargetCode;

  function handleNavSelect(menuId: string) {
    setEditor(null);
    setViewer(null);
    onSelectMenu(menuId);
  }

  /** 数据目标保护：编码缺失提示未配置；预览态引用未发布目标时提示结构可预览。 */
  function guardTarget(
    code: string | null,
    published: boolean,
    name: string,
    render: (code: string) => ReactNode
  ) {
    if (!code) {
      return <Alert type="warning" showIcon message={`「${name}」还没有选择数据目标`} />;
    }
    if (!published) {
      return (
        <Alert
          type="info"
          showIcon
          message={`「${name}」尚未发布`}
          description="设计结构可预览，数据需保存并发布应用后才能查看。"
        />
      );
    }
    return render(code);
  }

  const viewSwitcher =
    isPureViewPage && viewOptions.length > 1 && onSelectView ? (
      <div style={{ marginBottom: 12 }}>
        <Segmented
          size="small"
          value={activeView?.viewId}
          onChange={(value) => onSelectView(String(value))}
          options={viewOptions.map((option) => ({ label: option.label, value: option.viewId }))}
        />
      </div>
    ) : null;

  const content = (
    <div style={{ flex: 1, minWidth: 0, padding: 16, overflow: 'auto' }}>
      {archived ? (
        <Alert
          type="warning"
          showIcon
          message="应用已归档"
          description="运行端为只读状态，数据与结构不可修改。"
          style={{ marginBottom: 12 }}
        />
      ) : null}
      {deepLinkError ? (
        <Alert type="warning" showIcon message={deepLinkError} style={{ marginBottom: 12 }} />
      ) : null}
      {menus.length === 0 ? (
        <EmptyState
          title={variant === 'preview' ? '草稿里还没有页面' : '还没有已发布的菜单'}
          description={
            variant === 'preview' ? '先在「页面」里生成或新建页面。' : '请先在控制台生成页面并发布应用。'
          }
        />
      ) : !activeMenu ? (
        <EmptyState compact title="选择一个页面" />
      ) : !pageTargetCode ? (
        <Alert type="warning" showIcon message="菜单指向的目标已不存在，请重新发布应用" />
      ) : (
        <>
          {viewSwitcher}
          {layoutBlocks.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {layoutBlocks.map((block) => {
                if (block.type === 'text') {
                  return block.text ? (
                    <div
                      key={block.id}
                      style={{
                        background: tokens.colorBgContainer,
                        border: `1px solid ${tokens.colorBorder}`,
                        borderRadius: tokens.radiusMd,
                        padding: 16,
                        whiteSpace: 'pre-wrap'
                      }}
                    >
                      {block.text}
                    </div>
                  ) : null;
                }
                const titleNode = block.title ? (
                  <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
                    {block.title}
                  </Typography.Text>
                ) : null;
                if (block.type === 'metrics') {
                  const code = viewCodeOf(block.viewId) ?? pageTargetCode;
                  return (
                    <div key={block.id}>
                      {titleNode}
                      {guardTarget(code, isPublishedView(code), block.title ?? '指标卡', (target) => (
                        <MetricsBlock appId={appId} viewCode={target} />
                      ))}
                    </div>
                  );
                }
                if (block.type === 'form') {
                  const code = formCodeOf(block.formId) ?? activeFormCode;
                  return (
                    <div key={block.id}>
                      {titleNode}
                      {guardTarget(code, isPublishedForm(code), block.title ?? '表单', (target) => (
                        <FormRuntime
                          appId={appId}
                          fixedFormCode={target}
                          embedded
                          onSaved={() => setReloadKey((current) => current + 1)}
                        />
                      ))}
                    </div>
                  );
                }
                const code = viewCodeOf(block.viewId) ?? pageTargetCode;
                return (
                  <div key={block.id}>
                    {titleNode}
                    {guardTarget(code, isPublishedView(code), block.title ?? '数据列表', (target) => {
                      const blockFormCode = formCodeOf(block.formId) ?? activeFormCode;
                      return (
                        <RuntimeView
                          appId={appId}
                          viewCode={target}
                          formCode={blockFormCode}
                          reloadKey={reloadKey}
                          readOnly={readOnly}
                          onCreate={
                            canWrite && blockFormCode
                              ? () => setEditor({ formCode: blockFormCode })
                              : undefined
                          }
                          onOpenRecord={
                            blockFormCode
                              ? (recordId) =>
                                  setViewer({ formCode: blockFormCode, recordId, focusApproval: false })
                              : undefined
                          }
                          onEditRecord={
                            canWrite && blockFormCode
                              ? (recordId) => {
                                  setEditor({ formCode: blockFormCode, recordId });
                                  setViewer(null);
                                }
                              : undefined
                          }
                          onRecordsChanged={() => setReloadKey((current) => current + 1)}
                          onRecordConflict={() => {
                            setReloadKey((current) => current + 1);
                            setViewerKey((current) => current + 1);
                          }}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>
          ) : activeMenu.menuType === 'FORM' ? (
            guardTarget(pageTargetCode, isPublishedForm(pageTargetCode), activeMenu.displayName, (target) => (
              <FormRuntime appId={appId} fixedFormCode={target} onSaved={() => setReloadKey((c) => c + 1)} />
            ))
          ) : activeMenu.menuType === 'VIEW' ? (
            guardTarget(activeViewCode, isPublishedView(activeViewCode), activeMenu.displayName, (target) => (
              <RuntimeView
                appId={appId}
                viewCode={target}
                formCode={activeFormCode}
                reloadKey={reloadKey}
                readOnly={readOnly}
                onCreate={
                  activeFormCode && canWrite ? () => setEditor({ formCode: activeFormCode }) : undefined
                }
                onOpenRecord={
                  activeFormCode
                    ? (recordId) => setViewer({ formCode: activeFormCode, recordId, focusApproval: false })
                    : undefined
                }
                onEditRecord={
                  activeFormCode && canWrite
                    ? (recordId) => {
                        setEditor({ formCode: activeFormCode, recordId });
                        setViewer(null);
                      }
                    : undefined
                }
                onRecordsChanged={() => setReloadKey((current) => current + 1)}
                onRecordConflict={() => {
                  setReloadKey((current) => current + 1);
                  setViewerKey((current) => current + 1);
                }}
              />
            ))
          ) : (
            <EmptyState compact title={`菜单类型 ${activeMenu.menuType} 暂未提供运行端`} />
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      {variant === 'run' ? (
        <div style={{ display: 'flex', flex: 1, minHeight: 0, background: tokens.colorBgLayout }}>
          <div
            style={{
              width: 240,
              flex: '0 0 240px',
              background: tokens.colorBgContainer,
              borderRight: `1px solid ${tokens.colorBorder}`
            }}
          >
            <RunNav
              groups={buildMenuGroups(menus)}
              selectedMenuId={activeMenu?.menuId ?? null}
              onSelectMenu={handleNavSelect}
            />
          </div>
          {content}
        </div>
      ) : (
        <Space direction="vertical" style={{ width: '100%' }} size={0}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              padding: '12px 16px',
              background: tokens.colorBgContainer,
              border: `1px solid ${tokens.colorBorder}`,
              borderRadius: `${tokens.radiusMd}px ${tokens.radiusMd}px 0 0`
            }}
          >
            <AppIcon icon={draft?.icon} name={draft?.displayName ?? '应用'} size={32} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
                  {draft?.displayName ?? '应用预览'}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  /
                </Typography.Text>
                <Typography.Text strong style={{ fontSize: 15 }} ellipsis>
                  {activeMenu?.displayName ?? '未选择页面'}
                </Typography.Text>
              </div>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                设计预览 · 当前草稿结构，未发布也能预览
              </Typography.Text>
            </div>
            {archived ? (
              <StatusTag tone="warning" dot>
                已归档 · 只读
              </StatusTag>
            ) : null}
            <div style={{ flex: 1 }} />
            <Button size="small" onClick={refreshShell}>
              刷新
            </Button>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'stretch',
              minHeight: 480,
              background: tokens.colorBgContainer,
              border: `1px solid ${tokens.colorBorder}`,
              borderTop: 'none',
              borderRadius: `0 0 ${tokens.radiusMd}px ${tokens.radiusMd}px`
            }}
          >
            <div style={{ width: 240, flex: '0 0 240px', borderRight: `1px solid ${tokens.colorBorder}` }}>
              <RunNav
                groups={buildMenuGroups(menus)}
                selectedMenuId={activeMenu?.menuId ?? null}
                onSelectMenu={handleNavSelect}
                markUnpublished={(menu) =>
                  menu.menuType === 'VIEW'
                    ? !isPublishedView(menu.targetCode ?? null)
                    : menu.menuType === 'FORM'
                      ? !isPublishedForm(menu.targetCode ?? null)
                      : false
                }
              />
            </div>
            {content}
          </div>
        </Space>
      )}

      <DetailDrawer
        open={Boolean(viewer)}
        title="记录详情"
        onClose={() => setViewer(null)}
        width={960}
        footer={
          viewer
            ? [
                canWrite ? (
                  <Button
                    key="edit"
                    type="primary"
                    onClick={() => {
                      setEditor({ formCode: viewer.formCode, recordId: viewer.recordId });
                      setViewer(null);
                    }}
                  >
                    编辑
                  </Button>
                ) : null,
                <Button key="close" onClick={() => setViewer(null)}>
                  关闭
                </Button>
              ]
            : null
        }
      >
        {viewer ? (
          <RecordViewer
            appId={appId}
            formCode={viewer.formCode}
            recordId={viewer.recordId}
            reloadKey={viewerKey}
            readOnly={readOnly}
            approvalInstanceId={viewer.approvalInstanceId}
            focusApproval={viewer.focusApproval}
            onRecordsChanged={() => setReloadKey((current) => current + 1)}
          />
        ) : null}
      </DetailDrawer>

      <DetailDrawer
        open={Boolean(editor)}
        title={editor?.recordId ? '编辑记录' : '新建记录'}
        onClose={() => setEditor(null)}
        width={860}
      >
        {editor ? (
          <FormRuntime
            appId={appId}
            fixedFormCode={editor.formCode}
            recordId={editor.recordId}
            embedded
            onSaved={() => {
              setEditor(null);
              setReloadKey((current) => current + 1);
            }}
          />
        ) : null}
      </DetailDrawer>
    </>
  );
}

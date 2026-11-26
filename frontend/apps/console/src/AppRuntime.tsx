import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Segmented,
  Space,
  Table,
  Tabs,
  Tag,
  Typography
} from 'antd';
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

/** 把草稿菜单解析成运行菜单结构，用于设计预览。 */
function draftMenuList(draft: SchemaApp): MenuSummary[] {
  return (draft.menus ?? [])
    .filter((menu) => !menu.deleted && menu.visible)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((menu) => {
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

export function AppRuntime({
  appId,
  draft,
  initialMenuId,
  initialRecord,
  initialMode,
  archived = false
}: {
  appId: string;
  draft?: SchemaApp;
  initialMenuId?: string | null;
  initialRecord?: RuntimeRecordDeepLink | null;
  /** 应用中心「预览 / 运行」入口决定的初始形态，进入后仍可手动切换。 */
  initialMode?: 'runtime' | 'preview';
  /** 归档应用的运行端只读：隐藏新增/编辑入口，写请求由服务端拒绝。 */
  archived?: boolean;
}) {
  const [mode, setMode] = useState<'runtime' | 'preview'>(initialMode ?? 'runtime');
  const [runtimeMenus, setRuntimeMenus] = useState<MenuSummary[] | null>(null);
  const [publishedForms, setPublishedForms] = useState<FormSummary[]>([]);
  const [publishedViews, setPublishedViews] = useState<ViewSummary[]>([]);
  const [publishedStructureReady, setPublishedStructureReady] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ formCode: string; recordId?: string } | null>(null);
  const [viewer, setViewer] = useState<{
    formCode: string;
    recordId: string;
    approvalInstanceId?: string;
    focusApproval?: boolean;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewerKey, setViewerKey] = useState(0);
  const [structureKey, setStructureKey] = useState(0);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const appliedInitialMenu = useRef<string | null>(null);
  const appliedDeepLink = useRef<string | null>(null);
  /** 刷新外壳：重新拉取菜单、表单与视图，再刷新当前页面数据。 */
  function refreshShell() {
    setStructureKey((current) => current + 1);
    setReloadKey((current) => current + 1);
  }

  useEffect(() => {
    let cancelled = false;
    setRuntimeMenus(null);
    setMenuError(null);
    api
      .menus(appId)
      .then((value) => {
        if (!cancelled) setRuntimeMenus(value);
      })
      .catch((cause) => {
        if (cancelled) return;
        setRuntimeMenus([]);
        const text = errorText(cause, '菜单加载失败');
        if (text) setMenuError(text);
      });
    return () => {
      cancelled = true;
    };
  }, [appId, structureKey]);

  useEffect(() => {
    let cancelled = false;
    setPublishedStructureReady(false);
    const formsRequest = api
      .forms(appId)
      .then((value) => {
        if (!cancelled) setPublishedForms(value);
      })
      .catch(() => undefined);
    const viewsRequest = api
      .views(appId)
      .then((value) => {
        if (!cancelled) setPublishedViews(value);
      })
      .catch(() => undefined);
    void Promise.all([formsRequest, viewsRequest]).then(() => {
      if (!cancelled) setPublishedStructureReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [appId, structureKey]);

  const previewMenus = useMemo(() => (draft ? draftMenuList(draft) : []), [draft]);
  const menus = mode === 'preview' ? previewMenus : runtimeMenus;

  useEffect(() => {
    setEditor(null);
    setViewer(null);
    if (!menus) return;
    if (
      initialMenuId &&
      appliedInitialMenu.current !== initialMenuId &&
      menus.some((menu) => menu.menuId === initialMenuId)
    ) {
      appliedInitialMenu.current = initialMenuId;
      setActiveMenuId(initialMenuId);
      return;
    }
    setActiveMenuId((current) =>
      current && menus.some((menu) => menu.menuId === current)
        ? current
        : menus[0]?.menuId ?? null
    );
  }, [menus, mode, initialMenuId]);

  function changeMenu(menuId: string) {
    setEditor(null);
    setViewer(null);
    setActiveMenuId(menuId);
  }

  // 任务深链按业务表定位已发布菜单和表单，再打开记录与指定审批实例。
  useEffect(() => {
    if (
      !initialRecord ||
      mode !== 'runtime' ||
      !menus ||
      !publishedStructureReady ||
      appliedDeepLink.current === initialRecord.key
    ) {
      return;
    }
    const menu = menus.find((item) => {
      const view = publishedViews.find(
        (candidate) => candidate.viewId === item.targetId && item.menuType === 'VIEW'
      );
      const form = publishedForms.find((candidate) => candidate.formCode === item.formCode);
      const targetForm = publishedForms.find(
        (candidate) => candidate.formId === item.targetId && item.menuType === 'FORM'
      );
      return (
        view?.tableId === initialRecord.tableId ||
        form?.tableId === initialRecord.tableId ||
        targetForm?.tableId === initialRecord.tableId
      );
    });
    const form =
      publishedForms.find(
        (candidate) =>
          candidate.formCode === menu?.formCode && candidate.tableId === initialRecord.tableId
      ) ?? publishedForms.find((candidate) => candidate.tableId === initialRecord.tableId);
    appliedDeepLink.current = initialRecord.key;
    if (!menu || !form) {
      setDeepLinkError('该任务关联的已发布菜单或表单不存在，无法打开业务记录。');
      return;
    }
    setDeepLinkError(null);
    setEditor(null);
    setActiveMenuId(menu.menuId);
    setViewer({
      formCode: form.formCode,
      recordId: initialRecord.recordId,
      approvalInstanceId: initialRecord.approvalInstanceId,
      focusApproval: true
    });
    setViewerKey((current) => current + 1);
  }, [menus, mode, initialRecord, publishedForms, publishedViews, publishedStructureReady]);

  /** 设计预览只允许进入已发布目标，避免草稿新增页面请求 404。 */
  function isAvailable(menu: MenuSummary): boolean {
    if (mode !== 'preview') return true;
    if (!menu.targetCode) return false;
    if (menu.menuType === 'VIEW') {
      return publishedViews.some((view) => view.viewCode === menu.targetCode);
    }
    if (menu.menuType === 'FORM') {
      return publishedForms.some((form) => form.formCode === menu.targetCode);
    }
    return false;
  }

  /** 布局块引用的是元数据 id，运行端在这里解析成可请求的编码。 */
  function viewCodeOf(viewId?: string): string | null {
    if (!viewId) return null;
    if (mode === 'preview') {
      return draft?.views?.find((view) => !view.deleted && view.id === viewId)?.code ?? null;
    }
    return publishedViews.find((view) => view.viewId === viewId)?.viewCode ?? null;
  }

  function formCodeOf(formId?: string): string | null {
    if (!formId) return null;
    if (mode === 'preview') {
      return draft?.forms.find((form) => !form.deleted && form.id === formId)?.code ?? null;
    }
    return publishedForms.find((form) => form.formId === formId)?.formCode ?? null;
  }

  const activeMenu = menus?.find((menu) => menu.menuId === activeMenuId) ?? null;
  const pageTargetCode = activeMenu?.targetCode ?? null;
  const layoutBlocks = activeMenu?.layout?.blocks ?? [];
  const activeFormCode =
    activeMenu?.formCode &&
    (mode !== 'preview' || publishedForms.some((form) => form.formCode === activeMenu.formCode))
      ? activeMenu.formCode
      : null;

  return (
    <Space direction="vertical" style={{ width: '100%' }} size={0}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 16px',
          background: tokens.colorBgContainer,
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: `${tokens.radiusMd}px ${tokens.radiusMd}px 0 0`,
          flexWrap: 'wrap'
        }}
      >
        <AppIcon icon={draft?.icon} name={draft?.displayName ?? '应用'} size={32} />
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, minWidth: 0 }}>
            <Typography.Text ellipsis style={{ fontSize: 12, color: tokens.colorTextTertiary }}>
              {draft?.displayName ?? '应用运行端'}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              /
            </Typography.Text>
            <Typography.Text strong ellipsis style={{ fontSize: 15 }}>
              {activeMenu?.displayName ?? '未选择页面'}
            </Typography.Text>
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {mode === 'preview' ? '设计预览 · 当前草稿结构' : '运行态 · 最近一次发布版本'}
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
        {draft ? (
          <Segmented
            size="small"
            value={mode}
            onChange={(value) => setMode(value as 'runtime' | 'preview')}
            options={[
              { label: '运行态', value: 'runtime' },
              { label: '设计预览', value: 'preview' }
            ]}
          />
        ) : null}
      </div>

      {archived ? (
        <Alert
          type="warning"
          showIcon
          style={{ borderRadius: 0, borderColor: tokens.colorWarningBorder }}
          message="应用已归档，运行端为只读，新增、编辑与删除操作会被拒绝。"
        />
      ) : null}

      {deepLinkError ? (
        <Alert
          type="error"
          showIcon
          message="任务无法定位到运行页面"
          description={deepLinkError}
        />
      ) : null}

      {menus !== null && menus.length > 0 ? (
        <div
          style={{
            background: tokens.colorBgContainer,
            borderLeft: `1px solid ${tokens.colorBorder}`,
            borderRight: `1px solid ${tokens.colorBorder}`,
            borderTop: `1px solid ${tokens.colorBorder}`,
            padding: '0 8px'
          }}
        >
          <Tabs
            activeKey={activeMenuId ?? undefined}
            onChange={changeMenu}
            tabBarStyle={{ marginBottom: 0 }}
            items={menus.map((menu) => ({
              key: menu.menuId,
              disabled: !isAvailable(menu),
              label: (
                <Space size={6}>
                  {menu.icon ? (
                    <AppIcon icon={menu.icon} name={menu.displayName} size={16} />
                  ) : null}
                  <span>{menu.displayName}</span>
                  {isAvailable(menu) ? null : <Tag>未发布</Tag>}
                </Space>
              )
            }))}
          />
        </div>
      ) : null}

      <div
        style={{
          padding: 16,
          background: tokens.colorBgContainer,
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: `0 0 ${tokens.radiusMd}px ${tokens.radiusMd}px`,
          minHeight: 320
        }}
      >
        {menus === null ? (
          <SkeletonCard avatar rows={4} />
        ) : menuError ? (
          <ErrorState
            description={menuError}
            onRetry={() => setStructureKey((current) => current + 1)}
          />
        ) : menus.length === 0 ? (
          <EmptyState
            title={mode === 'preview' ? '草稿里还没有页面' : '还没有已发布的菜单'}
            description={
              mode === 'preview'
                ? '请先在「页面」中生成。'
                : '请先在「页面」生成并发布。'
            }
          />
        ) : !activeMenu ? (
          <EmptyState compact title="选择一个页面" />
        ) : !isAvailable(activeMenu) ? (
          <Alert
            type="info"
            showIcon
            message="该页面尚未发布"
            description="设计预览只能进入已发布页面；请先保存并发布应用。"
          />
        ) : activeMenu.targetCode === null || activeMenu.targetCode === undefined ? (
          <Alert type="warning" showIcon message="菜单指向的目标已不存在，请重新发布应用" />
        ) : layoutBlocks.length > 0 ? (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            {layoutBlocks.map((block) => {
              if (block.type === 'text') {
                return (
                  <div key={block.id}>
                    {block.title ? (
                      <Typography.Title level={5} style={{ marginTop: 0 }}>
                        {block.title}
                      </Typography.Title>
                    ) : null}
                    <Typography.Paragraph
                      type="secondary"
                      style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}
                    >
                      {block.text ?? ''}
                    </Typography.Paragraph>
                  </div>
                );
              }
              if (block.type === 'metrics') {
                const code = viewCodeOf(block.viewId) ?? pageTargetCode;
                return (
                  <div key={block.id}>
                    {block.title ? (
                      <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
                        {block.title}
                      </Typography.Text>
                    ) : null}
                    {code ? (
                      <MetricsBlock appId={appId} viewCode={code} />
                    ) : (
                      <Alert type="warning" showIcon message="该指标卡还没有选择视图" />
                    )}
                  </div>
                );
              }
              if (block.type === 'form') {
                const code = formCodeOf(block.formId) ?? activeFormCode;
                return (
                  <div key={block.id}>
                    {block.title ? (
                      <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
                        {block.title}
                      </Typography.Text>
                    ) : null}
                    {code ? (
                      <FormRuntime
                        appId={appId}
                        fixedFormCode={code}
                        onSaved={(recordId) => {
                          setReloadKey((current) => current + 1);
                          if (recordId) {
                            setViewer({ formCode: code, recordId });
                            setViewerKey((current) => current + 1);
                          }
                        }}
                      />
                    ) : (
                      <Alert type="warning" showIcon message="该表单块还没有选择表单" />
                    )}
                  </div>
                );
              }
              const code = viewCodeOf(block.viewId) ?? pageTargetCode;
              const formCode = formCodeOf(block.formId) ?? activeFormCode;
              return code ? (
                <div key={block.id}>
                  {block.title ? (
                    <Typography.Text strong style={{ display: 'block', marginBottom: 8 }}>
                      {block.title}
                    </Typography.Text>
                  ) : null}
                  <RuntimeView
                    appId={appId}
                    viewCode={code}
                    formCode={formCode}
                    reloadKey={reloadKey}
                    readOnly={archived || mode === 'preview'}
                    onCreate={
                      formCode && !archived && mode !== 'preview'
                        ? () => setEditor({ formCode })
                        : undefined
                    }
                    onOpenRecord={
                      formCode
                        ? (recordId) => setViewer({ formCode, recordId })
                        : undefined
                    }
                    onEditRecord={
                      formCode && !archived && mode !== 'preview'
                        ? (recordId) => {
                            setEditor({ formCode, recordId });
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
                </div>
              ) : (
                <Alert key={block.id} type="warning" showIcon message="该列表块还没有选择视图" />
              );
            })}
          </Space>
        ) : activeMenu.menuType === 'FORM' ? (
          <FormRuntime
            appId={appId}
            fixedFormCode={activeMenu.targetCode}
            onSaved={(recordId) => {
              setReloadKey((current) => current + 1);
              const formCode = activeMenu.targetCode;
              if (recordId && formCode) {
                setViewer({ formCode, recordId });
                setViewerKey((current) => current + 1);
              }
            }}
          />
        ) : activeMenu.menuType === 'VIEW' ? (
          <RuntimeView
            appId={appId}
            viewCode={activeMenu.targetCode}
            formCode={activeFormCode}
            reloadKey={reloadKey}
            readOnly={archived || mode === 'preview'}
            onCreate={
              activeFormCode && !archived && mode !== 'preview'
                ? () => setEditor({ formCode: activeFormCode })
                : undefined
            }
            onOpenRecord={
              activeFormCode
                ? (recordId) => setViewer({ formCode: activeFormCode, recordId })
                : undefined
            }
            onEditRecord={
              activeFormCode && !archived && mode !== 'preview'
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
        ) : (
          <EmptyState compact title={`菜单类型 ${activeMenu.menuType} 暂未提供运行端`} />
        )}
      </div>

      <DetailDrawer
        open={viewer !== null}
        title="记录详情"
        onClose={() => setViewer(null)}
        extra={
          viewer && !archived && mode !== 'preview' ? (
            <Button
              type="primary"
              onClick={() => {
                setEditor(viewer);
                setViewer(null);
              }}
            >
              编辑
            </Button>
          ) : null
        }
      >
        {viewer ? (
          <RecordViewer
            appId={appId}
            formCode={viewer.formCode}
            recordId={viewer.recordId}
            reloadKey={viewerKey}
            readOnly={archived || mode === 'preview'}
            approvalInstanceId={viewer.approvalInstanceId}
            focusApproval={viewer.focusApproval}
            onRecordsChanged={() => setReloadKey((current) => current + 1)}
          />
        ) : null}
      </DetailDrawer>

      <DetailDrawer
        open={editor !== null}
        title={editor?.recordId ? '编辑记录' : '新建记录'}
        onClose={() => setEditor(null)}
      >
        {editor ? (
          <FormRuntime
            appId={appId}
            fixedFormCode={editor.formCode}
            recordId={editor.recordId}
            embedded
            onSaved={(recordId) => {
              setEditor(null);
              setReloadKey((current) => current + 1);
              if (recordId) {
                setViewer({ formCode: editor.formCode, recordId });
                setViewerKey((current) => current + 1);
              }
            }}
          />
        ) : null}
      </DetailDrawer>
    </Space>
  );
}

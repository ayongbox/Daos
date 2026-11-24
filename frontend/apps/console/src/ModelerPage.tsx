import { useEffect, useRef, useState } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Divider,
  Dropdown,
  Form,
  Input,
  InputNumber,
  List,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography
} from 'antd';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { DetailDrawer, EmptyState, ModalForm, SkeletonCard, codeRules, requiredRule, tokens } from '@daos/ui';
import { AppShell, type AppNavNode } from '@daos/app-shell';
import { ApiError } from '@daos/sdk';
import { FIELD_TYPE_LABELS } from '@daos/metadata';
import type {
  FieldConfig,
  FieldLogicalType,
  FormulaConfig,
  IndexDef,
  RelationConfig,
  RelationDef,
  RelationType,
  RollupConfig,
  SchemaApp,
  SchemaField,
  SchemaTable
} from '@daos/metadata';
import {
  api,
  errorText,
  type AppSummary,
  type ApprovalTaskEntry,
  type FieldTypeTemplate,
  type HealthIssue,
  type ReleaseRepairRoute
} from './api';
import { AdminDepartments } from './AdminDepartments';
import { AdminDictionaries } from './AdminDictionaries';
import { AdminMembers } from './AdminMembers';
import { AdminPending } from './AdminPending';
import {
  AppCenter,
  AppCenterStatus,
  AppCenterToolbar,
  useAppCenterFilters,
  type AppOpenTarget
} from './AppCenter';
import { AppCreateWizard, type CreateSource } from './AppCreateWizard';
import { AppPermissions } from './AppPermissions';
import { AppRuntime, type RuntimeRecordDeepLink } from './AppRuntime';
import { AppSettings } from './AppSettings';
import { AppWorkbench } from './AppWorkbench';
import type { HealthGroupKey } from './AppHealthPanel';
import { CommandPalette } from './CommandPalette';
import { ComponentGallery } from './ComponentGallery';
import { FormDesigner } from './FormDesigner';
import { PageDesigner } from './PageDesigner';
import { ReleasePanel, type ReleasePanelTab } from './ReleasePanel';
import { ViewDesigner } from './ViewDesigner';
import { TaskCenterPage } from './runtime/tasks/TaskCenterPage';
import { scaffoldTablePage } from './pageScaffold';
import { removeRecentApp, touchRecentApp } from './recentApps';
import { newField, newId, newTable, now } from './schemaFactory';


/**
 * 全局导航树：顶部全局栏展示六个顶层模块，左侧应用导航展示完整分组树，两处联动切换。
 * 未开发的能力保留「规划中」占位，不提供点击行为。
 */
const NAV_ITEMS: AppNavNode[] = [
  {
    key: 'app-center',
    label: '应用中心',
    children: [
      { key: 'apps', label: '应用列表' },
      { key: 'home', label: '工作台' },
      { key: 'app-perm', label: '权限与成员' },
      { key: 'admin-dictionaries', label: '数据字典' },
      { key: 'webhooks', label: 'Webhook' },
      { key: 'app-setting', label: '应用设置' }
    ]
  },
  {
    key: 'collaboration',
    label: '协作',
    children: [{ key: 'tasks', label: '我的任务' }]
  },
  {
    key: 'data',
    label: '数据管理',
    children: [{ key: 'model', label: '数据建模' }]
  },
  {
    key: 'design',
    label: '应用设计',
    children: [
      { key: 'form', label: '表单设计' },
      { key: 'view', label: '视图与报表' },
      { key: 'page', label: '页面' }
    ]
  },
  {
    key: 'automation',
    label: '逻辑与自动化',
    children: [{ key: 'flow', label: '流程设计', ready: false }]
  },
  {
    key: 'release-run',
    label: '发布与运行',
    children: [
      { key: 'runtime', label: '预览与运行' },
      { key: 'release', label: '版本与发布' }
    ]
  },
  {
    key: 'platform',
    label: '平台管理',
    children: [
      { key: 'admin-members', label: '成员管理' },
      { key: 'admin-departments', label: '部门管理' },
      { key: 'admin-tenant', label: '租户设置' },
      { key: 'admin-auth', label: '认证设置' },
      { key: 'admin-api-keys', label: '开放 API' },
      { key: 'admin-audit', label: '审计日志' },
      { key: 'components', label: '组件预览' }
    ]
  }
];

type NavKey =
  | 'apps'
  | 'tasks'
  | 'home'
  | 'app-perm'
  | 'app-setting'
  | 'model'
  | 'form'
  | 'view'
  | 'page'
  | 'runtime'
  | 'release'
  | 'components'
  | 'webhooks'
  | 'admin-members'
  | 'admin-departments'
  | 'admin-dictionaries'
  | 'admin-tenant'
  | 'admin-auth'
  | 'admin-api-keys'
  | 'admin-audit';

/** 需要先选择应用才能进入的导航项。 */
const APP_SCOPED_KEYS = new Set<NavKey>([
  'home',
  'app-perm',
  'app-setting',
  'model',
  'form',
  'view',
  'page',
  'runtime',
  'release',
  'webhooks',
  'admin-dictionaries'
]);

const NAV_LABELS: Record<NavKey, string> = {
  apps: '应用列表',
  tasks: '我的任务',
  home: '工作台',
  'app-perm': '权限与成员',
  'app-setting': '应用设置',
  model: '数据建模',
  form: '表单设计',
  view: '视图与报表',
  page: '页面',
  runtime: '预览与运行',
  release: '版本与发布',
  components: '组件预览',
  webhooks: 'Webhook',
  'admin-members': '成员管理',
  'admin-departments': '部门管理',
  'admin-dictionaries': '数据字典',
  'admin-tenant': '租户设置',
  'admin-auth': '认证设置',
  'admin-api-keys': '开放 API',
  'admin-audit': '审计日志'
};

/** 展示草稿操作按钮（预览迁移/迁移历史/保存草稿/发布）的导航项。 */
const DRAFT_ACTION_KEYS = new Set<NavKey>(['home', 'model', 'form', 'view', 'page', 'release']);

/** 顶栏搜索触发器里的 ⌘K 键帽样式。 */
const KBD_STYLE = {
  border: `1px solid ${tokens.colorBorder}`,
  borderRadius: 4,
  padding: '0 4px',
  fontSize: 11,
  lineHeight: '16px',
  color: tokens.colorTextTertiary,
  background: tokens.colorBgContainer
} as const;

/** 底部状态区的即时草稿体检：编码重复、空表等结构问题，不替代迁移预览。 */
function validateDraft(app: SchemaApp): string[] {
  const issues: string[] = [];
  const tableCodes = new Map<string, number>();
  for (const table of app.tables) {
    tableCodes.set(table.code, (tableCodes.get(table.code) ?? 0) + 1);
    const fields = table.fields.filter((field) => !field.deleted);
    if (fields.length === 0) issues.push(`「${table.displayName}」没有字段`);
    const fieldCodes = new Map<string, number>();
    for (const field of fields) {
      fieldCodes.set(field.code, (fieldCodes.get(field.code) ?? 0) + 1);
    }
    for (const [code, count] of fieldCodes) {
      if (count > 1) issues.push(`「${table.displayName}」字段编码重复：${code}`);
    }
  }
  for (const [code, count] of tableCodes) {
    if (count > 1) issues.push(`数据表编码重复：${code}`);
  }
  return issues;
}

interface FieldFormValues {
  code: string;
  displayName: string;
  logicalType: FieldLogicalType;
  required: boolean;
  unique: boolean;
  placeholder?: string;
  helpText?: string;
  expression?: string;
  resultType?: FormulaConfig['resultType'];
  relationFieldId?: string;
  sourceFieldId?: string;
  aggregate?: RollupConfig['aggregate'];
  precision?: number;
  emptyAsZero?: boolean;
}

interface IndexFormValues {
  name: string;
  columns: string[];
  unique: boolean;
}

interface RelationFormValues {
  code: string;
  displayName: string;
  type: RelationType;
  targetTableId: string;
  sourceFieldId?: string;
  targetFieldId?: string;
}


export function ModelerPage({ onLogout }: { onLogout: () => void }) {
  const { message, modal } = AntApp.useApp();
  const [apps, setApps] = useState<AppSummary[]>([]);
  const [appsLoading, setAppsLoading] = useState(true);
  const [appsError, setAppsError] = useState<string | null>(null);
  const appCenterFilters = useAppCenterFilters();
  const [appId, setAppId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<NavKey>('apps');
  const [runtimeMenuId, setRuntimeMenuId] = useState<string | null>(null);
  const [formInitialId, setFormInitialId] = useState<string | null>(null);
  const [viewInitialId, setViewInitialId] = useState<string | null>(null);
  const [pageInitialId, setPageInitialId] = useState<string | null>(null);
  const [runtimeDeepLink, setRuntimeDeepLink] = useState<RuntimeRecordDeepLink | null>(null);
  const runtimeDeepLinkSequence = useRef(0);
  const [runtimeInitialMode, setRuntimeInitialMode] = useState<'runtime' | 'preview'>('runtime');
  const [draft, setDraft] = useState<SchemaApp | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [fieldTypes, setFieldTypes] = useState<FieldTypeTemplate[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchSignal, setSearchSignal] = useState(0);
  const [releaseTab, setReleaseTab] = useState<ReleasePanelTab>('preflight');

  const [appModal, setAppModal] = useState<{ step?: number; source?: CreateSource } | null>(null);
  const [tableModal, setTableModal] = useState<{ tableId?: string } | null>(null);
  const [fieldModal, setFieldModal] = useState<{ tableId: string; fieldId?: string } | null>(null);
  const [indexModal, setIndexModal] = useState(false);
  const [relationModal, setRelationModal] = useState(false);

  const [tableForm] = Form.useForm<{ code: string; displayName: string }>();
  const [fieldForm] = Form.useForm<FieldFormValues>();
  const selectedLogicalType = Form.useWatch('logicalType', fieldForm);
  const selectedRelationFieldId = Form.useWatch('relationFieldId', fieldForm);
  const selectedAggregate = Form.useWatch('aggregate', fieldForm);
  const [indexForm] = Form.useForm<IndexFormValues>();
  const [relationForm] = Form.useForm<RelationFormValues>();

  const selectedTable = draft?.tables.find((table) => table.id === selectedTableId) ?? null;
  const rollupRelations = (draft?.tables ?? []).flatMap((table) =>
    table.id === selectedTable?.id
      ? []
      : table.fields
          .filter(
            (field) =>
              !field.deleted &&
              field.logicalType === 'relation' &&
              (field.config as RelationConfig).targetTableId === selectedTable?.id
          )
          .map((field) => ({ table, field }))
  );
  const selectedRollupRelation = rollupRelations.find(
    ({ field }) => field.id === selectedRelationFieldId
  );
  const rollupSourceFields = selectedRollupRelation?.table.fields.filter((field) => !field.deleted) ?? [];
  const editingField =
    fieldModal?.fieldId && selectedTable
      ? selectedTable.fields.find((field) => field.id === fieldModal.fieldId) ?? null
      : null;

  /** 重新拉取应用列表，用于发布或返回列表时刷新发布状态。 */
  function refreshApps() {
    api
      .listApps()
      .then((list) => {
        setApps(list);
        setAppsError(null);
      })
      .catch((cause) => setAppsError(errorText(cause, '应用列表加载失败') ?? '应用列表加载失败'))
      .finally(() => setAppsLoading(false));
  }

  useEffect(() => {
    refreshApps();
    api.fieldTypes().then(setFieldTypes).catch(showError);
  }, []);

  // 全局 ⌘K / Ctrl+K：任意页面唤起命令面板。
  useEffect(() => {
    function onKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((previous) => !previous);
      }
    }
    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, []);

  // 已删除的应用不再拉取草稿，避免删除瞬间的竞态把 403 提示弹到用户面前。
  const deletedApps = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!appId) {
      setDraft(null);
      return;
    }
    setLoading(true);
    api
      .draft(appId)
      .then((value) => {
        setDraft({ ...value, views: value.views ?? [], menus: value.menus ?? [] });
        setDirty(false);
        setSelectedTableId(value.tables[0]?.id ?? null);
      })
      .catch((cause) => {
        if (cause instanceof ApiError && cause.status === 403 && deletedApps.current.has(appId)) {
          return;
        }
        showError(cause);
      })
      .finally(() => setLoading(false));
  }, [appId]);

  function showError(cause: unknown) {
    const text = errorText(cause);
    if (text) message.error(text);
  }

  /** 切换应用或返回应用列表；未保存时先确认，避免草稿丢失。 */
  function switchApp(nextAppId: string | null) {
    if (nextAppId === appId) return;
    if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
    if (nextAppId === null) refreshApps();
    if (nextAppId !== null) touchRecentApp(nextAppId);
    setRuntimeMenuId(null);
    setRuntimeDeepLink(null);
    setFormInitialId(null);
    setViewInitialId(null);
    setPageInitialId(null);
    setSelectedKey(nextAppId === null ? 'apps' : 'home');
    setAppId(nextAppId);
  }

  /** 应用中心入口：设计进工作台，预览/运行打开运行端对应形态。 */
  function openApp(targetAppId: string, target: AppOpenTarget) {
    if (dirty && targetAppId !== appId && !window.confirm('当前草稿未保存，确认离开？')) return;
    touchRecentApp(targetAppId);
    setRuntimeMenuId(null);
    setRuntimeDeepLink(null);
    setFormInitialId(null);
    setViewInitialId(null);
    setPageInitialId(null);
    setRuntimeInitialMode(target === 'preview' ? 'preview' : 'runtime');
    setAppId(targetAppId);
    setSelectedKey(
      target === 'design' ? 'home' : target === 'settings' ? 'app-setting' : 'runtime'
    );
  }

  async function openApprovalTask(entry: ApprovalTaskEntry) {
    if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
    const detail = await api.approvalInstance(entry.instance.appId, entry.instance.id);
    if (
      detail.instance.tableId !== entry.instance.tableId ||
      detail.instance.recordId !== entry.instance.recordId
    ) {
      throw new Error('任务关联的审批记录已变化，请刷新任务列表');
    }
    touchRecentApp(entry.instance.appId);
    runtimeDeepLinkSequence.current += 1;
    setRuntimeMenuId(null);
    setRuntimeInitialMode('runtime');
    setRuntimeDeepLink({
      key: runtimeDeepLinkSequence.current,
      tableId: detail.instance.tableId,
      recordId: detail.instance.recordId,
      approvalInstanceId: detail.instance.id
    });
    setAppId(entry.instance.appId);
    setSelectedKey('runtime');
  }

  function openNewField() {
    if (!selectedTable) return;
    setFieldModal({ tableId: selectedTable.id });
    fieldForm.resetFields();
    fieldForm.setFieldsValue({ required: false, unique: false });
  }

  function openFieldEditor(field: SchemaField) {
    if (!selectedTable) return;
    const formula = field.logicalType === 'formula' ? (field.config as FormulaConfig) : null;
    const rollup = field.logicalType === 'rollup' ? (field.config as RollupConfig) : null;
    setFieldModal({ tableId: selectedTable.id, fieldId: field.id });
    fieldForm.setFieldsValue({
      code: field.code,
      displayName: field.displayName,
      logicalType: field.logicalType,
      required: field.constraints.required,
      unique: field.constraints.unique,
      placeholder: field.ui.placeholder ?? undefined,
      helpText: field.ui.helpText ?? undefined,
      expression: formula?.expression ?? undefined,
      resultType: formula?.resultType ?? undefined,
      relationFieldId: rollup?.relationFieldId ?? undefined,
      sourceFieldId: rollup?.sourceFieldId ?? undefined,
      aggregate: rollup ? (rollup.aggregate ?? 'SUM') : undefined,
      precision: formula?.precision ?? (rollup ? (rollup.precision ?? 2) : undefined),
      emptyAsZero: rollup ? (rollup.emptyAsZero ?? true) : undefined
    });
  }

  function closeFieldDrawer() {
    setFieldModal(null);
    fieldForm.resetFields();
  }

  function patchTable(tableId: string, update: (table: SchemaTable) => SchemaTable) {
    setDraft((previous) =>
      previous
        ? {
            ...previous,
            tables: previous.tables.map((table) => (table.id === tableId ? update(table) : table))
          }
        : previous
    );
    setDirty(true);
  }

  async function reloadDraft(targetAppId: string) {
    const value = await api.draft(targetAppId);
    setDraft({ ...value, views: value.views ?? [], menus: value.menus ?? [] });
    setDirty(false);
    if (!value.tables.some((table) => table.id === selectedTableId)) {
      setSelectedTableId(value.tables[0]?.id ?? null);
    }
  }

  async function saveDraft() {
    if (!draft) return;
    const timestamp = now();
    const payload: SchemaApp = {
      ...draft,
      updatedAt: timestamp,
      updatedBy: 'console',
      tables: draft.tables.map((table) => ({ ...table, updatedAt: timestamp, updatedBy: 'console' }))
    };
    setLoading(true);
    try {
      await api.saveDraft(draft.id, payload);
      setDraft(payload);
      setDirty(false);
      message.success('草稿已保存');
    } catch (cause) {
      showError(cause);
    } finally {
      setLoading(false);
    }
  }

  /** 创建向导完成（含初始化结构）后进入新应用工作台。 */
  function appCreated(created: AppSummary) {
    setApps((previous) => [...previous, created]);
    setAppModal(null);
    setAppId(created.id);
    setSelectedKey('home');
    touchRecentApp(created.id);
    message.success('应用已创建');
  }

  async function deleteApp(id: string) {
    try {
      await api.deleteApp(id);
      deletedApps.current.add(id);
      removeRecentApp(id);
      setApps((previous) => previous.filter((item) => item.id !== id));
      setAppId(null);
      setDraft(null);
      message.success('应用已删除');
    } catch (cause) {
      showError(cause);
    }
  }

  /** 应用中心「恢复」：归档应用重新出现在画廊，运行端恢复可写。 */
  async function restoreApp(id: string) {
    try {
      await api.restoreApp(id);
      refreshApps();
      message.success('应用已恢复');
    } catch (cause) {
      showError(cause);
    }
  }

  function openNewTable() {
    tableForm.resetFields();
    setTableModal({});
  }

  function openTableEditor(table: SchemaTable) {
    tableForm.setFieldsValue({ code: table.code, displayName: table.displayName });
    setTableModal({ tableId: table.id });
  }

  function submitTable(values: { code: string; displayName: string }) {
    if (!draft) return;
    const editingId = tableModal?.tableId;
    if (editingId) {
      patchTable(editingId, (table) => ({
        ...table,
        displayName: values.displayName,
        updatedAt: now(),
        updatedBy: 'console'
      }));
    } else {
      const table = newTable(draft.id, values.code, values.displayName, draft.tables.length);
      setDraft({ ...draft, tables: [...draft.tables, table] });
      setSelectedTableId(table.id);
      setDirty(true);
      message.success('数据表已创建，添加字段后可一键生成默认页面');
    }
    setTableModal(null);
    tableForm.resetFields();
  }

  /** 为当前数据表补齐默认表单、列表与菜单，不覆盖已有配置。 */
  function generatePage(table: SchemaTable) {
    if (!draft) return;
    const { app, created } = scaffoldTablePage(draft, table);
    if (created.length === 0) {
      message.info('没有可生成的内容，请先为数据表添加字段');
      return;
    }
    setDraft(app);
    setDirty(true);
    modal.confirm({
      title: '默认页面已生成',
      content: `已生成${created.join('、')}。保存草稿并发布后可在运行端查看。`,
      okText: '查看页面',
      cancelText: '继续建模',
      onOk: () => setSelectedKey('page')
    });
  }

  function deleteTable(tableId: string) {
    if (!draft) return;
    const table = draft.tables.find((item) => item.id === tableId);
    if (!table) return;
    const tableForms = draft.forms.filter((form) => form.tableId === tableId);
    const manualForms = tableForms.filter((form) => form.ext?.autoGenerated !== true);
    if (manualForms.length > 0) {
      message.warning('该表已被手工创建的表单使用，请先在表单设计中删除相关表单');
      return;
    }
    modal.confirm({
      title: `删除数据表「${table.displayName}」？`,
      content: '字段、索引、自动生成的表单/列表/菜单将一并移除，保存草稿后生效',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        const remaining = draft.tables.filter((item) => item.id !== tableId);
        const removedViewIds = new Set(
          (draft.views ?? []).filter((view) => view.tableId === tableId).map((view) => view.id)
        );
        const removedFormIds = new Set(tableForms.map((form) => form.id));
        setDraft({
          ...draft,
          tables: remaining.map((item) => ({
            ...item,
            relations: item.relations.filter((relation) => relation.targetTableId !== tableId)
          })),
          forms: draft.forms.filter((form) => form.tableId !== tableId),
          views: (draft.views ?? []).filter((view) => !removedViewIds.has(view.id)),
          menus: (draft.menus ?? []).filter(
            (menu) =>
              !(
                (menu.menuType === 'TABLE' && menu.targetId === tableId) ||
                (menu.menuType === 'VIEW' && removedViewIds.has(menu.targetId)) ||
                (menu.menuType === 'FORM' && removedFormIds.has(menu.targetId))
              )
          )
        });
        setSelectedTableId((current) => (current === tableId ? (remaining[0]?.id ?? null) : current));
        setDirty(true);
      }
    });
  }

  function submitField(values: FieldFormValues) {
    if (!draft || !selectedTable || !fieldModal) return;
    const template = fieldTypes.find((item) => item.logicalType === values.logicalType);
    if (!template) {
      message.error('字段类型未加载');
      return;
    }
    const config: FieldConfig =
      values.logicalType === 'formula'
        ? {
            expression: values.expression?.trim() ?? '',
            resultType: values.resultType ?? 'decimal',
            precision: values.precision ?? 2,
            cacheMode: 'REALTIME'
          }
        : values.logicalType === 'rollup'
          ? {
              relationFieldId: values.relationFieldId ?? '',
              sourceFieldId: values.sourceFieldId ?? null,
              aggregate: values.aggregate ?? 'SUM',
              filterExpression: null,
              precision: values.precision ?? 2,
              emptyAsZero: values.emptyAsZero ?? true
            }
          : template.defaultConfig;
    if (fieldModal.fieldId) {
      patchTable(selectedTable.id, (table) => ({
        ...table,
        fields: table.fields.map((field) =>
          field.id === fieldModal.fieldId
            ? {
                ...field,
                code: values.code,
                displayName: values.displayName,
                logicalType: values.logicalType,
                config,
                constraints: {
                  ...field.constraints,
                  required: values.required,
                  unique: values.unique
                },
                ui: {
                  ...field.ui,
                  placeholder: values.placeholder?.trim() || null,
                  helpText: values.helpText?.trim() || null
                },
                updatedAt: now(),
                updatedBy: 'console'
              }
            : field
        )
      }));
    } else {
      const field = newField(
        draft.id,
        selectedTable,
        values.code,
        values.displayName,
        values.logicalType,
        config
      );
      field.constraints.required = values.required;
      field.constraints.unique = values.unique;
      field.ui.placeholder = values.placeholder?.trim() || null;
      field.ui.helpText = values.helpText?.trim() || null;
      patchTable(selectedTable.id, (table) => ({
        ...table,
        nameFieldId: table.nameFieldId ?? field.id,
        fields: [...table.fields, field]
      }));
    }
    closeFieldDrawer();
  }

  function deleteField(table: SchemaTable, field: SchemaField) {
    modal.confirm({
      title: `删除字段 ${field.displayName}？`,
      content: '发布后会生成 DROP COLUMN；已删除列的数据无法通过回滚恢复。',
      okType: 'danger',
      onOk: () =>
        setDraft((previous) => {
          if (!previous) return previous;
          return {
            ...previous,
            tables: previous.tables.map((current) =>
              current.id === table.id
                ? {
                    ...current,
                    fields: current.fields.filter((item) => item.id !== field.id),
                    nameFieldId: current.nameFieldId === field.id ? null : current.nameFieldId
                  }
                : current
            ),
            views: (previous.views ?? []).map((view) =>
              view.tableId === table.id
                ? {
                    ...view,
                    columns: view.columns.filter((column) => column.fieldId !== field.id),
                    filters: view.filters.filter((filter) => filter.fieldId !== field.id),
                    sorts: view.sorts.filter((sort) => sort.fieldId !== field.id)
                  }
                : view
            )
          };
        })
    });
  }

  function submitIndex(values: IndexFormValues) {
    if (!selectedTable) return;
    const index: IndexDef = {
      id: newId(),
      name: values.name,
      columns: values.columns,
      unique: values.unique,
      type: 'BTREE',
      where: null,
      description: null
    };
    patchTable(selectedTable.id, (table) => ({ ...table, indexes: [...table.indexes, index] }));
    setIndexModal(false);
    indexForm.resetFields();
  }

  function submitRelation(values: RelationFormValues) {
    if (!selectedTable) return;
    const relation: RelationDef = {
      id: newId(),
      code: values.code,
      displayName: values.displayName,
      type: values.type,
      sourceTableId: selectedTable.id,
      targetTableId: values.targetTableId,
      sourceFieldId: values.sourceFieldId ?? null,
      targetFieldId: values.targetFieldId ?? null,
      joinTableCode: null,
      onDelete: 'RESTRICT',
      onUpdate: 'RESTRICT',
      bidirectional: false,
      reverseFieldId: null,
      filterExpression: null,
      enabled: true
    };
    patchTable(selectedTable.id, (table) => ({
      ...table,
      relations: [...table.relations, relation]
    }));
    setRelationModal(false);
    relationForm.resetFields();
  }

  /** 切换主导航并清理/写入设计器深链目标，避免深链 id 残留。 */
  function openSection(
    key: NavKey,
    deepLink?: { formId?: string; viewId?: string; menuId?: string; tableId?: string }
  ) {
    setFormInitialId(deepLink?.formId ?? null);
    setViewInitialId(deepLink?.viewId ?? null);
    setPageInitialId(deepLink?.menuId ?? null);
    if (deepLink?.tableId) setSelectedTableId(deepLink.tableId);
    setSelectedKey(key);
  }

  /** 健康检查条目 → 对应设计器的修复位置。 */
  function repairHealth(group: HealthGroupKey, issue: HealthIssue) {
    if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
    switch (group) {
      case 'unboundPages':
        openSection('page', { menuId: issue.targetId });
        break;
      case 'invalidFieldRefs': {
        const isView = (draft?.views ?? []).some((view) => view.id === issue.targetId);
        openSection(isView ? 'view' : 'model', isView ? { viewId: issue.targetId } : { tableId: issue.targetId });
        break;
      }
      case 'incompleteForms':
        openSection('form', { formId: issue.targetId });
        break;
      case 'permissionIssues':
        openSection('app-perm');
        break;
      case 'unpublishedChanges':
        setReleaseTab('preflight');
        openSection('release');
        break;
    }
  }

  function openRelease(tab: ReleasePanelTab) {
    if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
    setReleaseTab(tab);
    setSelectedKey('release');
  }

  function repairRelease(
    route: Exclude<ReleaseRepairRoute, 'migration'>,
    targetId?: string | null
  ) {
    if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
    if (route === 'model' && targetId && draft) {
      const targetTable = draft.tables.find((table) => table.id === targetId);
      setSelectedTableId(targetTable?.id ?? draft.tables[0]?.id ?? null);
    }
    setSelectedKey(route);
  }

  const fieldColumns: ColumnsType<SchemaField> = [
    { title: '编码', dataIndex: 'code', width: 160 },
    { title: '名称', dataIndex: 'displayName', width: 160 },
    {
      title: '类型',
      dataIndex: 'logicalType',
      width: 120,
      render: (value: FieldLogicalType) => FIELD_TYPE_LABELS[value] ?? value
    },
    {
      title: '必填',
      dataIndex: ['constraints', 'required'],
      width: 70,
      render: (value: boolean) => (value ? '是' : '否')
    },
    {
      title: '操作',
      width: 150,
      render: (_, field) => (
        <Space className="daos-row-actions">
          <Button size="small" type="link" onClick={() => openFieldEditor(field)}>
            编辑
          </Button>
          <Button size="small" type="link" danger onClick={() => selectedTable && deleteField(selectedTable, field)}>
            删除
          </Button>
        </Space>
      )
    }
  ];

  const indexColumns: ColumnsType<IndexDef> = [
    { title: '名称', dataIndex: 'name' },
    { title: '字段', dataIndex: 'columns', render: (value: string[]) => value.join(', ') },
    { title: '唯一', dataIndex: 'unique', render: (value: boolean) => (value ? '是' : '否') },
    {
      title: '操作',
      width: 100,
      render: (_, index) =>
        selectedTable ? (
          <Button
            className="daos-row-actions"
            size="small"
            type="link"
            danger
            onClick={() =>
              patchTable(selectedTable.id, (table) => ({
                ...table,
                indexes: table.indexes.filter((item) => item.id !== index.id)
              }))
            }
          >
            删除
          </Button>
        ) : null
    }
  ];

  const relationColumns: ColumnsType<RelationDef> = [
    { title: '编码', dataIndex: 'code' },
    { title: '名称', dataIndex: 'displayName' },
    { title: '类型', dataIndex: 'type' },
    {
      title: '目标表',
      dataIndex: 'targetTableId',
      render: (value: string) => draft?.tables.find((table) => table.id === value)?.displayName ?? value
    },
    {
      title: '操作',
      width: 100,
      render: (_, relation) =>
        selectedTable ? (
          <Button
            className="daos-row-actions"
            size="small"
            type="link"
            danger
            onClick={() =>
              patchTable(selectedTable.id, (table) => ({
                ...table,
                relations: table.relations.filter((item) => item.id !== relation.id)
              }))
            }
          >
            删除
          </Button>
        ) : null
    }
  ];

  const appOptions = [
    { value: 'gallery', label: '应用列表' },
    ...apps.map((app) => ({ value: app.id, label: app.displayName }))
  ];

  // 管理后台已并入「平台管理」模块；进入模块只切换内容，草稿状态保持不变
  const nav: AppNavNode[] = NAV_ITEMS.map((group) => ({
    ...group,
    children: group.children?.map((item) =>
      APP_SCOPED_KEYS.has(item.key as NavKey) && appId === null ? { ...item, disabled: true } : item
    )
  }));
  const summary = apps.find((app) => app.id === appId) ?? null;
  const issues = draft ? validateDraft(draft) : [];

  return (
    <AppShell
      title={
        <Space size={8}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: tokens.radiusSm,
              background: tokens.colorPrimary,
              color: tokens.colorTextInverse,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 15,
              fontWeight: 600
            }}
          >
            道
          </div>
          <Typography.Text strong style={{ fontSize: tokens.fontSizeLg }}>
            道生
          </Typography.Text>
        </Space>
      }
      nav={nav}
      selectedKey={selectedKey}
      onSelect={(key) => {
        if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
        openSection(key as NavKey);
      }}
      headerExtra={
        <Space size={8}>
          {selectedKey === 'apps' ? (
            <>
              <Button
                onClick={() => setPaletteOpen(true)}
                style={{
                  height: 32,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  color: tokens.colorTextSecondary,
                  background: tokens.colorBgContainer,
                  border: `1px solid ${tokens.colorBorder}`
                }}
              >
                <SearchOutlined />
                <span>搜索</span>
                <span style={KBD_STYLE}>⌘</span>
                <span style={KBD_STYLE}>K</span>
              </Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setAppModal({})}>
                新建应用
              </Button>
            </>
          ) : null}
          {apps.length > 0 ? (
            <Select
              variant="borderless"
              value={appId ?? 'gallery'}
              options={appOptions}
              style={{ width: 180 }}
              onChange={(value) => switchApp(value === 'gallery' ? null : value)}
            />
          ) : (
            <Typography.Text type="secondary">控制台</Typography.Text>
          )}
          <Divider type="vertical" style={{ margin: 0 }} />
          <Button type="text" onClick={onLogout}>
            退出
          </Button>
        </Space>
      }
      toolbar={
        selectedKey === 'apps' ? (
          <AppCenterToolbar apps={apps} filters={appCenterFilters} focusSignal={searchSignal} />
        ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
          <Typography.Text strong>{NAV_LABELS[selectedKey]}</Typography.Text>
          <div style={{ flex: 1 }} />
          {appId && draft && DRAFT_ACTION_KEYS.has(selectedKey) ? (
            <Space size={8} wrap>
              <Button type="text" onClick={() => openRelease('migration')}>
                预览迁移
              </Button>
              <Button type="text" onClick={() => openRelease('history')}>
                迁移历史
              </Button>
              <Button onClick={saveDraft} disabled={!dirty} loading={loading}>
                保存草稿
              </Button>
              <Tooltip title={dirty ? '请先保存草稿' : undefined}>
                <Button type="primary" onClick={() => openRelease('preflight')} disabled={dirty}>
                  发布
                </Button>
              </Tooltip>
            </Space>
          ) : null}
        </div>
        )
      }
      status={
        selectedKey === 'apps' ? (
          <AppCenterStatus apps={apps} />
        ) : appId && draft ? (
          <>
            <span>
              保存状态：
              <span style={{ color: dirty ? tokens.colorWarning : tokens.colorSuccess }}>
                {dirty ? '未保存' : '已保存'}
              </span>
            </span>
            <Divider type="vertical" style={{ margin: 0 }} />
            <Tooltip title={issues.length > 0 ? issues.join('；') : undefined}>
              <span>
                校验：
                <span style={{ color: issues.length === 0 ? tokens.colorSuccess : tokens.colorWarning }}>
                  {issues.length === 0 ? '通过' : `${issues.length} 个问题`}
                </span>
              </span>
            </Tooltip>
            <Divider type="vertical" style={{ margin: 0 }} />
            <span>
              版本：
              <span style={{ color: tokens.colorTextPrimary }}>
                {summary && summary.activeReleaseVersion > 0 ? `v${summary.activeReleaseVersion}` : '未发布'}
              </span>
            </span>
          </>
        ) : undefined
      }
    >
      {selectedKey === 'apps' ? (
            <div style={{ padding: '0 8px 4px' }}>
              <AppCenter
                apps={apps}
                filters={appCenterFilters}
                loading={appsLoading}
                error={appsError}
                onRetry={refreshApps}
                onCreate={() => setAppModal({})}
                onOpen={openApp}
                onDelete={deleteApp}
                onRestore={restoreApp}
              />
            </div>
          ) : selectedKey === 'tasks' ? (
            <TaskCenterPage apps={apps} onOpenTask={openApprovalTask} />
          ) : selectedKey === 'admin-members' ? (
            <AdminMembers />
          ) : selectedKey === 'admin-departments' ? (
            <AdminDepartments />
          ) : selectedKey === 'admin-tenant' ? (
            <AdminPending
              title="租户设置"
              description="租户基础信息、配额档位与状态，将在 P6-c 接入。"
            />
          ) : selectedKey === 'admin-auth' ? (
            <AdminPending
              title="认证设置"
              description="密码策略、登录方式与会话时长，将在 P6-c 接入。"
            />
          ) : selectedKey === 'admin-api-keys' ? (
            <AdminPending
              title="开放 API"
              description="开放 API 密钥的创建、轮换、吊销与限流，将在 P6-b 接入。"
            />
          ) : selectedKey === 'admin-audit' ? (
            <AdminPending
              title="审计日志"
              description="审计日志的查询、筛选与导出，将在 P6-b 接入。"
            />
          ) : selectedKey === 'components' ? (
            <ComponentGallery />
          ) : !draft ? (
            <SkeletonCard rows={4} />
          ) : selectedKey === 'app-perm' ? (
            <AppPermissions appName={draft.displayName} />
          ) : selectedKey === 'admin-dictionaries' ? (
            <AdminDictionaries appId={draft.id} />
          ) : selectedKey === 'webhooks' ? (
            <AdminPending
              title="Webhook 管理"
              description="应用事件订阅、投递记录、失败重试与死信队列，将在 P6-b 接入。"
            />
          ) : selectedKey === 'app-setting' ? (
            <AppSettings
              app={draft}
              summary={summary}
              onSaved={(next) => {
                // 只回写设置相关字段，避免覆盖建模页尚未保存的结构编辑。
                setDraft((current) =>
                  current
                    ? {
                        ...current,
                        displayName: next.displayName,
                        description: next.description,
                        icon: next.icon,
                        storageMode: next.storageMode,
                        shareable: next.shareable,
                        defaultRoleCode: next.defaultRoleCode,
                        archivedAt: next.archivedAt,
                        updatedAt: next.updatedAt
                      }
                    : next
                );
                refreshApps();
              }}
              onDeleted={() => {
                deletedApps.current.add(draft.id);
                removeRecentApp(draft.id);
                setAppId(null);
                setDraft(null);
                setSelectedKey('apps');
                refreshApps();
              }}
              onOpenReleases={() => openSection('release')}
              onImportMetadata={() => setAppModal({ step: 1, source: 'import' })}
            />
          ) : selectedKey === 'home' ? (
                <AppWorkbench
                  app={draft}
                  summary={summary}
                  onOpenCapability={(next) => openSection(next)}
                  onOpenPage={(menuId) => {
                    setRuntimeMenuId(menuId);
                    setRuntimeDeepLink(null);
                    openSection('runtime');
                  }}
                  onOpenTable={(tableId) => openSection('model', { tableId })}
                  onOpenForm={(formId) => openSection('form', { formId })}
                  onOpenView={(viewId) => openSection('view', { viewId })}
                  onOpenPermission={() => openSection('app-perm')}
                  onOpenRelease={(tab) => openRelease(tab)}
                  onRepairHealth={repairHealth}
                />
              ) : selectedKey === 'form' ? (
                <FormDesigner
                  draft={draft}
                  initialFormId={formInitialId}
                  onChange={(forms) => {
                    setDraft((previous) => (previous ? { ...previous, forms } : previous));
                    setDirty(true);
                  }}
                  onTablesChange={(tables) => {
                    setDraft((previous) => (previous ? { ...previous, tables } : previous));
                    setDirty(true);
                  }}
                />
              ) : selectedKey === 'view' ? (
                <ViewDesigner
                  app={draft}
                  initialViewId={viewInitialId}
                  onChange={(next) => {
                    setDraft(next);
                    setDirty(true);
                  }}
                />
              ) : selectedKey === 'page' ? (
                <PageDesigner
                  app={draft}
                  initialMenuId={pageInitialId}
                  onChange={(next) => {
                    setDraft(next);
                    setDirty(true);
                  }}
                />
              ) : selectedKey === 'runtime' ? (
                /* 走到这里的前提是 draft 已按 appId 加载，二者生命周期一致 */
                <AppRuntime
                  appId={appId!}
                  draft={draft}
                  initialMenuId={runtimeMenuId}
                  initialRecord={runtimeDeepLink}
                  initialMode={runtimeInitialMode}
                  archived={Boolean(summary?.archived)}
                />
              ) : selectedKey === 'release' ? (
                <ReleasePanel
                  app={draft}
                  summary={summary}
                  activeTab={releaseTab}
                  onTabChange={setReleaseTab}
                  onRepair={repairRelease}
                  onRefreshSummary={refreshApps}
                  onRefreshDraft={() => reloadDraft(draft.id)}
                />
              ) : (
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    minWidth: 0
                  }}
                >
                  <Card
                    size="small"
                    style={{ width: 220, flex: '0 0 220px' }}
                    title="数据表"
                    extra={
                      <Button size="small" type="text" onClick={openNewTable}>
                        新建
                      </Button>
                    }
                  >
                    <List
                      size="small"
                      dataSource={draft.tables}
                      locale={{ emptyText: '暂无数据表' }}
                      renderItem={(table) => (
                        <List.Item
                          style={{
                            cursor: 'pointer',
                            borderRadius: tokens.radiusSm,
                            paddingInline: 12,
                            background: table.id === selectedTableId ? tokens.colorPrimaryBg : undefined
                          }}
                          onClick={() => setSelectedTableId(table.id)}
                        >
                          <List.Item.Meta
                            title={table.displayName}
                            description={`${table.code} · ${table.fields.length} 字段`}
                          />
                          <Dropdown
                            trigger={['click']}
                            menu={{
                              items: [
                                { key: 'rename', label: '重命名' },
                                { key: 'delete', label: '删除', danger: true }
                              ],
                              onClick: ({ key, domEvent }) => {
                                domEvent.stopPropagation();
                                if (key === 'rename') openTableEditor(table);
                                if (key === 'delete') deleteTable(table.id);
                              }
                            }}
                          >
                            <Button type="text" size="small" onClick={(event) => event.stopPropagation()}>
                              ···
                            </Button>
                          </Dropdown>
                        </List.Item>
                      )}
                    />
                  </Card>
                  {!selectedTable ? (
                    <Card style={{ flex: '1 1 420px', minWidth: 0 }}>
                      <EmptyState title="选择或新建一张数据表" />
                    </Card>
                  ) : (
                    <Card
                      size="small"
                      style={{ flex: '1 1 420px', minWidth: 0 }}
                      title={
                        <Space>
                          <span>{selectedTable.displayName}</span>
                          <Tag>{selectedTable.code}</Tag>
                        </Space>
                      }
                      extra={
                        <Button size="small" onClick={() => generatePage(selectedTable)}>
                          生成页面
                        </Button>
                      }
                    >
                      <Tabs
                        items={[
                          {
                            key: 'fields',
                            label: `字段 ${selectedTable.fields.length}`,
                            children: (
                              <Space direction="vertical" style={{ width: '100%' }}>
                                <Button size="small" onClick={openNewField}>
                                  添加字段
                                </Button>
                                <Table
                                  rowKey="id"
                                  size="small"
                                  pagination={false}
                                  scroll={{ x: 780 }}
                                  columns={fieldColumns}
                                  dataSource={selectedTable.fields}
                                  onRow={(field) => ({
                                    style: { cursor: 'pointer' },
                                    onClick: (event) => {
                                      if ((event.target as HTMLElement).closest('button')) return;
                                      openFieldEditor(field);
                                    }
                                  })}
                                />
                              </Space>
                            )
                          },
                          {
                            key: 'indexes',
                            label: `索引 ${selectedTable.indexes.length}`,
                            children: (
                              <Space direction="vertical" style={{ width: '100%' }}>
                                <Button
                                  size="small"
                                  disabled={selectedTable.fields.length === 0}
                                  onClick={() => {
                                    setIndexModal(true);
                                    indexForm.resetFields();
                                    indexForm.setFieldsValue({ unique: false, columns: [] });
                                  }}
                                >
                                  添加索引
                                </Button>
                                <Table
                                  rowKey="id"
                                  size="small"
                                  pagination={false}
                                  scroll={{ x: 640 }}
                                  columns={indexColumns}
                                  dataSource={selectedTable.indexes}
                                />
                              </Space>
                            )
                          },
                          {
                            key: 'relations',
                            label: `关联 ${selectedTable.relations.length}`,
                            children: (
                              <Space direction="vertical" style={{ width: '100%' }}>
                                <Button
                                  size="small"
                                  disabled={draft.tables.length < 2}
                                  onClick={() => {
                                    setRelationModal(true);
                                    relationForm.resetFields();
                                    relationForm.setFieldsValue({ type: 'MANY_TO_ONE' });
                                  }}
                                >
                                  添加关联
                                </Button>
                                <Table
                                  rowKey="id"
                                  size="small"
                                  pagination={false}
                                  scroll={{ x: 720 }}
                                  columns={relationColumns}
                                  dataSource={selectedTable.relations}
                                />
                              </Space>
                            )
                          }
                        ]}
                      />
                    </Card>
                  )}
                </div>
              )}

      <CommandPalette
        open={paletteOpen}
        apps={apps}
        currentAppId={appId}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(key) => {
          if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
          openSection(key as NavKey);
        }}
        onSelectApp={switchApp}
        onCreateApp={() => setAppModal({})}
        onSearchApps={() => {
          if (dirty && !window.confirm('当前草稿未保存，确认离开？')) return;
          setSelectedKey('apps');
          setSearchSignal((previous) => previous + 1);
        }}
      />

      <AppCreateWizard
        open={appModal !== null}
        apps={apps}
        fieldTypes={fieldTypes}
        initialStep={appModal?.step}
        initialSource={appModal?.source}
        onCancel={() => setAppModal(null)}
        onCreated={appCreated}
      />

      <ModalForm
        title={tableModal?.tableId ? '重命名数据表' : '新建数据表'}
        open={tableModal !== null}
        form={tableForm}
        onSubmit={submitTable}
        onCancel={() => setTableModal(null)}
      >
          <Form.Item
            name="code"
            label="表编码"
            extra={tableModal?.tableId ? '表编码是物理标识，创建后不可修改' : undefined}
            rules={codeRules('请输入表编码')}
          >
            <Input placeholder="crm_customer" disabled={Boolean(tableModal?.tableId)} />
          </Form.Item>
          <Form.Item name="displayName" label="表名称" rules={[requiredRule('请输入表名称')]}>
            <Input placeholder="客户" />
          </Form.Item>
      </ModalForm>

      <DetailDrawer
        title={
          <Space>
            <span>{editingField ? '字段配置' : '添加字段'}</span>
            {editingField ? <Tag>{editingField.code}</Tag> : null}
          </Space>
        }
        width="min(480px, calc(100vw - 48px))"
        open={fieldModal !== null}
        onClose={closeFieldDrawer}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={closeFieldDrawer}>取消</Button>
            <Button type="primary" onClick={() => fieldForm.submit()}>
              保存
            </Button>
          </div>
        }
      >
        {editingField ? (
          <div style={{ marginBottom: 16, fontSize: 12, color: tokens.colorTextSecondary }}>
            字段 ID <Typography.Text copyable code>{editingField.id}</Typography.Text>
          </div>
        ) : null}
        <Form form={fieldForm} layout="vertical" onFinish={submitField} requiredMark={false}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            基础信息
          </Typography.Text>
          <Form.Item
            name="displayName"
            label="字段名称"
            style={{ marginTop: 8 }}
            rules={[requiredRule('请输入字段名称')]}
          >
            <Input placeholder="客户名称" />
          </Form.Item>
          <Form.Item
            name="code"
            label="字段编码"
            rules={codeRules('请输入字段编码')}
          >
            <Input placeholder="customer_name" />
          </Form.Item>
          <Form.Item
            name="logicalType"
            label="字段类型"
            extra="切换类型会重置该类型的配置项"
            rules={[requiredRule('请选择类型')]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={fieldTypes.map((item) => ({
                value: item.logicalType,
                label: FIELD_TYPE_LABELS[item.logicalType] ?? item.logicalType
              }))}
              onChange={(logicalType) => {
                if (logicalType === 'formula') {
                  fieldForm.setFieldsValue({ resultType: 'decimal', precision: 2 });
                } else if (logicalType === 'rollup') {
                  fieldForm.setFieldsValue({
                    relationFieldId: undefined,
                    sourceFieldId: undefined,
                    aggregate: 'SUM',
                    precision: 2,
                    emptyAsZero: true
                  });
                }
              }}
            />
          </Form.Item>

          {selectedLogicalType === 'formula' ? (
            <>
              <Divider style={{ margin: '8px 0 16px' }} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                公式配置
              </Typography.Text>
              <Form.Item
                name="expression"
                label="公式表达式"
                extra="使用 {字段编码} 引用同表字段，支持 +、-、*、/、括号和 ROUND"
                style={{ marginTop: 8 }}
                rules={[requiredRule('请输入公式表达式')]}
              >
                <Input.TextArea rows={3} placeholder="{quantity} * {unit_price}" />
              </Form.Item>
              <Form.Item
                name="resultType"
                label="结果类型"
                rules={[requiredRule('请选择结果类型')]}
              >
                <Select
                  options={[
                    { value: 'number', label: '整数' },
                    { value: 'decimal', label: '小数' },
                    { value: 'text', label: '文本' },
                    { value: 'date', label: '日期' },
                    { value: 'boolean', label: '是 / 否' }
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="precision"
                label="小数位数"
                rules={[requiredRule('请设置小数位数')]}
              >
                <InputNumber min={0} max={20} precision={0} style={{ width: '100%' }} />
              </Form.Item>
            </>
          ) : null}

          {selectedLogicalType === 'rollup' ? (
            <>
              <Divider style={{ margin: '8px 0 16px' }} />
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                引用汇总配置
              </Typography.Text>
              <Form.Item
                name="relationFieldId"
                label="关联字段"
                extra="仅显示其他表中关联到当前表的字段"
                style={{ marginTop: 8 }}
                rules={[requiredRule('请选择关联字段')]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="请选择子表关联字段"
                  options={rollupRelations.map(({ table, field }) => ({
                    value: field.id,
                    label: `${table.displayName} / ${field.displayName}`
                  }))}
                  onChange={() => fieldForm.setFieldsValue({ sourceFieldId: undefined })}
                />
              </Form.Item>
              <Form.Item
                name="sourceFieldId"
                label="来源字段"
                extra={selectedAggregate === 'COUNT' ? 'COUNT 时可不选择来源字段' : undefined}
                dependencies={['aggregate']}
                rules={[requiredRule('请选择来源字段', selectedAggregate !== 'COUNT')]}
              >
                <Select
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  disabled={!selectedRollupRelation}
                  options={rollupSourceFields.map((field) => ({
                    value: field.id,
                    label: `${field.displayName} (${field.code})`
                  }))}
                />
              </Form.Item>
              <Form.Item
                name="aggregate"
                label="聚合方式"
                rules={[requiredRule('请选择聚合方式')]}
              >
                <Select
                  options={[
                    { value: 'SUM', label: 'SUM（求和）' },
                    { value: 'AVG', label: 'AVG（平均值）' },
                    { value: 'COUNT', label: 'COUNT（计数）' },
                    { value: 'MAX', label: 'MAX（最大值）' },
                    { value: 'MIN', label: 'MIN（最小值）' }
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="precision"
                label="小数位数"
                rules={[requiredRule('请设置小数位数')]}
              >
                <InputNumber min={0} max={20} precision={0} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item name="emptyAsZero" label="空集显示为 0" valuePropName="checked">
                <Switch size="small" />
              </Form.Item>
            </>
          ) : null}

          <Divider style={{ margin: '8px 0 16px' }} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            校验规则
          </Typography.Text>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
            <Form.Item name="required" label="必填" valuePropName="checked" style={{ marginBottom: 12 }}>
              <Switch size="small" />
            </Form.Item>
            <Form.Item name="unique" label="唯一" valuePropName="checked" style={{ marginBottom: 12 }}>
              <Switch size="small" />
            </Form.Item>
          </div>

          <Divider style={{ margin: '8px 0 16px' }} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            展示
          </Typography.Text>
          <Form.Item name="placeholder" label="占位提示" style={{ marginTop: 8 }}>
            <Input placeholder="请输入客户名称" maxLength={64} />
          </Form.Item>
          <Form.Item name="helpText" label="帮助文字">
            <Input.TextArea rows={2} maxLength={200} showCount placeholder="展示在表单字段下方的填写说明" />
          </Form.Item>
        </Form>
      </DetailDrawer>

      <ModalForm
        title="添加索引"
        open={indexModal}
        form={indexForm}
        onSubmit={submitIndex}
        onCancel={() => setIndexModal(false)}
      >
          <Form.Item
            name="name"
            label="索引名"
            rules={codeRules('请输入索引名')}
          >
            <Input placeholder="idx_customer_name" />
          </Form.Item>
          <Form.Item name="columns" label="字段" rules={[requiredRule('请选择字段')]}>
            <Select
              mode="multiple"
              options={(selectedTable?.fields ?? []).map((field) => ({
                value: field.code,
                label: `${field.displayName} (${field.code})`
              }))}
            />
          </Form.Item>
          <Form.Item name="unique" label="唯一索引" valuePropName="checked">
            <Switch />
          </Form.Item>
      </ModalForm>

      <ModalForm
        title="添加关联"
        open={relationModal}
        form={relationForm}
        onSubmit={submitRelation}
        onCancel={() => setRelationModal(false)}
      >
          <Form.Item name="code" label="关联编码" rules={codeRules('请输入关联编码')}>
            <Input placeholder="customer_owner" />
          </Form.Item>
          <Form.Item name="displayName" label="关联名称" rules={[requiredRule('请输入关联名称')]}>
            <Input placeholder="所属客户" />
          </Form.Item>
          <Form.Item name="type" label="关联类型" rules={[requiredRule('请选择关联类型')]}>
            <Select
              options={[
                { value: 'MANY_TO_ONE', label: '多对一' },
                { value: 'ONE_TO_MANY', label: '一对多' },
                { value: 'MANY_TO_MANY', label: '多对多' }
              ]}
            />
          </Form.Item>
          <Form.Item name="targetTableId" label="目标表" rules={[requiredRule('请选择目标表')]}>
            <Select
              options={(draft?.tables ?? [])
                .filter((table) => table.id !== selectedTableId)
                .map((table) => ({ value: table.id, label: `${table.displayName} (${table.code})` }))}
            />
          </Form.Item>
          <Form.Item name="sourceFieldId" label="本表字段">
            <Select
              allowClear
              options={(selectedTable?.fields ?? []).map((field) => ({
                value: field.id,
                label: `${field.displayName} (${field.code})`
              }))}
            />
          </Form.Item>
      </ModalForm>

    </AppShell>
  );
}

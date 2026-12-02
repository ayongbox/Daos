import { useEffect, useMemo, useState } from 'react';
import { App as AntApp, Button, Segmented, Tooltip, Typography } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { tokens } from '@daos/ui';
import type {
  FieldConfig,
  FormulaConfig,
  IndexDef,
  RelationConfig,
  RelationDef,
  RollupConfig,
  SchemaApp,
  SchemaField,
  SchemaTable
} from '@daos/metadata';
import {
  api,
  type FieldTypeTemplate,
  type MigrationPlan,
  type MigrationRecord,
  type ReleaseView
} from '../api';
import { scaffoldTablePage } from '../page/pageScaffold';
import { newField, newId, newTable, now } from '../shared/schemaFactory';
import { CARD_WIDTH } from './EntityCard';
import { FIELD_FAMILY_COLOR } from '../shared/fieldFamily';
import { ModelStage, type CanvasPos } from './ModelStage';
import { ModelDock } from './ModelDock';
import { ModelInspector, type ModelSelection } from './ModelInspector';
import { ModelFieldDrawer, type FieldFormValues } from './ModelFieldDrawer';
import {
  IndexModal,
  RelationModal,
  TableModal,
  type IndexFormValues,
  type RelationFormValues,
  type TableFormValues
} from './ModelModals';

const POS_PREFIX = 'daos:erd-pos:';

/** 实体卡坐标按应用持久化在本地，不写入 SchemaTable.ext，避免影响 content hash。 */
function loadPositions(appId: string): Record<string, CanvasPos> {
  try {
    const raw = localStorage.getItem(POS_PREFIX + appId);
    return raw ? (JSON.parse(raw) as Record<string, CanvasPos>) : {};
  } catch {
    return {};
  }
}

export interface ModelCanvasProps {
  app: SchemaApp;
  fieldTypes: FieldTypeTemplate[];
  /** 深链定位（健康检查 / 发布修复跳转「数据建模」时携带）。 */
  focusTableId?: string | null;
  /** 保存草稿后递增，触发迁移预览刷新。 */
  refreshToken?: number;
  onChange: (next: SchemaApp) => void;
  /** 生成默认页面后跳转到页面设计。 */
  onOpenPages: () => void;
}

type ToolMode = 'select' | 'pan' | 'link';

/**
 * 建模设计器画布：左侧对象树 + 中部 ERD 画布（实体卡/关系线/拖拽吸附）+ 右侧 inspector + 底部深色 DDL dock。
 * 数据操作（表/字段/索引/关联的增删改、生成默认页面）全部在此编排，ModelerPage 只负责草稿提交与导航。
 */
export function ModelCanvas({ app, fieldTypes, focusTableId, refreshToken, onChange, onOpenPages }: ModelCanvasProps) {
  const { message, modal } = AntApp.useApp();

  const [selection, setSelection] = useState<ModelSelection>(null);
  const [tool, setTool] = useState<ToolMode>('select');
  const [linkSource, setLinkSource] = useState<{ tableId: string; fieldId: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [focusToken, setFocusToken] = useState<{ tableId: string; seq: number } | null>(null);
  const [stored, setStored] = useState<Record<string, CanvasPos>>(() => loadPositions(app.id));

  const [tableModal, setTableModal] = useState<{ tableId?: string } | null>(null);
  const [fieldModal, setFieldModal] = useState<{
    tableId: string;
    fieldId?: string;
    presetTargetTableId?: string | null;
  } | null>(null);
  const [indexModal, setIndexModal] = useState<{ tableId: string } | null>(null);
  const [relationModal, setRelationModal] = useState<{ tableId: string } | null>(null);

  const [migration, setMigration] = useState<{
    plan: MigrationPlan | null;
    history: MigrationRecord[];
    releases: ReleaseView[];
    loading: boolean;
    error: unknown;
  }>({ plan: null, history: [], releases: [], loading: true, error: null });
  const [retryToken, setRetryToken] = useState(0);

  // 切换应用时重新读取本地坐标
  useEffect(() => {
    setStored(loadPositions(app.id));
  }, [app.id]);

  // 迁移预览/历史/版本来自服务端草稿，保存草稿后由 refreshToken 触发刷新
  useEffect(() => {
    let cancelled = false;
    setMigration((prev) => ({ ...prev, loading: true, error: null }));
    Promise.all([api.preview(app.id), api.history(app.id), api.releases(app.id)])
      .then(([plan, history, releases]) => {
        if (!cancelled) setMigration({ plan, history, releases, loading: false, error: null });
      })
      .catch((error) => {
        if (!cancelled) setMigration((prev) => ({ ...prev, loading: false, error }));
      });
    return () => {
      cancelled = true;
    };
  }, [app.id, refreshToken, retryToken]);

  // 坐标合并：本地已保存的优先，未保存的表按网格自动落位
  const positions = useMemo(() => {
    const out: Record<string, CanvasPos> = {};
    app.tables.forEach((table, index) => {
      out[table.id] = stored[table.id] ?? {
        x: 64 + (index % 4) * (CARD_WIDTH + 84),
        y: 72 + Math.floor(index / 4) * 320
      };
    });
    return out;
  }, [app.tables, stored]);

  const stats = useMemo(() => {
    let fields = 0;
    let relations = 0;
    for (const table of app.tables) {
      for (const field of table.fields) {
        if (field.system || field.deleted) continue;
        fields += 1;
        if (field.logicalType === 'relation') relations += 1;
      }
      relations += table.relations.length;
    }
    return { tables: app.tables.length, fields, relations };
  }, [app.tables]);

  // 深链定位
  useEffect(() => {
    if (!focusTableId) return;
    if (app.tables.some((table) => table.id === focusTableId)) {
      setSelection({ kind: 'table', tableId: focusTableId });
      setFocusToken((prev) => ({ tableId: focusTableId, seq: (prev?.seq ?? 0) + 1 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTableId]);

  const commit = (next: SchemaApp) => onChange(next);

  const patchTable = (tableId: string, updater: (table: SchemaTable) => SchemaTable) =>
    commit({ ...app, tables: app.tables.map((table) => (table.id === tableId ? updater(table) : table)) });

  const patchField = (tableId: string, fieldId: string, updater: (field: SchemaField) => SchemaField) =>
    patchTable(tableId, (table) => ({
      ...table,
      fields: table.fields.map((field) => (field.id === fieldId ? updater(field) : field))
    }));

  const focusTable = (tableId: string) =>
    setFocusToken((prev) => ({ tableId, seq: (prev?.seq ?? 0) + 1 }));

  const selectTable = (tableId: string) => {
    setSelection({ kind: 'table', tableId });
    focusTable(tableId);
  };

  const moveTable = (tableId: string, x: number, y: number) => {
    setStored((prev) => {
      const next = { ...prev, [tableId]: { x, y } };
      try {
        localStorage.setItem(POS_PREFIX + app.id, JSON.stringify(next));
      } catch {
        // 本地存储不可用时仅保留内存坐标
      }
      return next;
    });
  };

  const resetPositions = () => {
    try {
      localStorage.removeItem(POS_PREFIX + app.id);
    } catch {
      // 忽略
    }
    setStored({});
  };

  /** 连线模式：点源字段行后点目标表卡片，打开字段抽屉预填 relation 类型。 */
  const handleSelect = (next: ModelSelection) => {
    if (tool === 'link' && linkSource && next?.kind === 'table' && next.tableId !== linkSource.tableId) {
      setFieldModal({ tableId: linkSource.tableId, presetTargetTableId: next.tableId });
      setLinkSource(null);
      setTool('select');
      return;
    }
    setSelection(next);
  };

  const handleLinkPick = (tableId: string, fieldId: string) => {
    setLinkSource((prev) => (prev && prev.tableId === tableId && prev.fieldId === fieldId ? null : { tableId, fieldId }));
    setSelection({ kind: 'field', tableId, fieldId });
  };

  // ---------- 表 ----------
  const submitTable = (values: TableFormValues) => {
    const editingId = tableModal?.tableId;
    if (editingId) {
      patchTable(editingId, (table) => ({
        ...table,
        displayName: values.displayName,
        updatedAt: now(),
        updatedBy: 'console'
      }));
    } else {
      const table = newTable(app.id, values.code, values.displayName, app.tables.length);
      commit({ ...app, tables: [...app.tables, table] });
      setSelection({ kind: 'table', tableId: table.id });
      focusTable(table.id);
      message.success('数据表已创建，添加字段后可一键生成默认页面');
    }
    setTableModal(null);
  };

  const deleteTable = (tableId: string) => {
    const table = app.tables.find((item) => item.id === tableId);
    if (!table) return;
    const tableForms = app.forms.filter((form) => form.tableId === tableId);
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
        const removedViewIds = new Set((app.views ?? []).filter((view) => view.tableId === tableId).map((view) => view.id));
        const removedFormIds = new Set(tableForms.map((form) => form.id));
        commit({
          ...app,
          tables: app.tables
            .filter((item) => item.id !== tableId)
            .map((item) => ({ ...item, relations: item.relations.filter((relation) => relation.targetTableId !== tableId) })),
          forms: app.forms.filter((form) => form.tableId !== tableId),
          views: (app.views ?? []).filter((view) => !removedViewIds.has(view.id)),
          menus: (app.menus ?? []).filter(
            (menu) =>
              !(
                (menu.menuType === 'TABLE' && menu.targetId === tableId) ||
                (menu.menuType === 'VIEW' && removedViewIds.has(menu.targetId)) ||
                (menu.menuType === 'FORM' && removedFormIds.has(menu.targetId))
              )
          )
        });
        setSelection(null);
      }
    });
  };

  // ---------- 字段 ----------
  const submitField = (values: FieldFormValues) => {
    if (!fieldModal) return;
    const table = app.tables.find((item) => item.id === fieldModal.tableId);
    if (!table) return;
    const template = fieldTypes.find((item) => item.logicalType === values.logicalType);
    if (!template) {
      message.error('字段类型尚未加载完成，请稍后重试');
      return;
    }
    const editing = fieldModal.fieldId ? table.fields.find((field) => field.id === fieldModal.fieldId) ?? null : null;
    const prevConfig = (editing?.config ?? {}) as Record<string, unknown>;
    let config: FieldConfig;
    if (values.logicalType === 'formula') {
      config = {
        expression: values.formulaExpression?.trim() ?? '',
        resultType: values.formulaReturnType ?? 'number',
        precision: (prevConfig.precision as number) ?? 2,
        cacheMode: (prevConfig.cacheMode as 'REALTIME' | 'LAZY') ?? 'REALTIME'
      } as FormulaConfig;
    } else if (values.logicalType === 'rollup') {
      config = {
        relationFieldId: values.relationFieldId ?? '',
        sourceFieldId: values.sourceFieldId ?? null,
        aggregate: values.aggregate ?? 'SUM',
        filterExpression: null,
        precision: (prevConfig.precision as number) ?? 2,
        emptyAsZero: (prevConfig.emptyAsZero as boolean) ?? true
      } as RollupConfig;
    } else if (values.logicalType === 'relation') {
      config = {
        configType: 'relation',
        targetTableId: values.targetTableId ?? '',
        displayFieldId: values.displayFieldId ?? '',
        multiple: values.multiple,
        maxSelected: 0,
        filterExpression: null,
        onDelete: values.onDelete,
        quickCreate: false,
        showAs: 'SELECT',
        bidirectionalFieldId: null
      } as RelationConfig;
    } else {
      config = template.defaultConfig;
    }

    if (editing) {
      patchField(table.id, editing.id, (field) => ({
        ...field,
        displayName: values.displayName,
        logicalType: values.logicalType,
        config,
        constraints: { ...field.constraints, required: values.required, unique: values.unique },
        ui: {
          ...field.ui,
          placeholder: values.placeholder?.trim() || null,
          helpText: values.helpText?.trim() || null
        },
        updatedAt: now(),
        updatedBy: 'console'
      }));
    } else {
      const field = newField(app.id, table, values.code, values.displayName, values.logicalType, config);
      field.constraints.required = values.required;
      field.constraints.unique = values.unique;
      field.ui.placeholder = values.placeholder?.trim() || null;
      field.ui.helpText = values.helpText?.trim() || null;
      patchTable(table.id, (item) => ({
        ...item,
        nameFieldId: item.nameFieldId ?? field.id,
        fields: [...item.fields, field]
      }));
    }
    setFieldModal(null);
  };

  const deleteField = (tableId: string, fieldId: string) => {
    const table = app.tables.find((item) => item.id === tableId);
    const field = table?.fields.find((item) => item.id === fieldId);
    if (!table || !field) return;
    modal.confirm({
      title: `删除字段 ${field.displayName}？`,
      content: '发布后会生成 DROP COLUMN；已删除列的数据无法通过回滚恢复。',
      okType: 'danger',
      onOk: () => {
        commit({
          ...app,
          tables: app.tables.map((item) =>
            item.id === tableId
              ? {
                  ...item,
                  fields: item.fields.filter((itemField) => itemField.id !== fieldId),
                  nameFieldId: item.nameFieldId === fieldId ? null : item.nameFieldId
                }
              : item
          ),
          views: (app.views ?? []).map((view) =>
            view.tableId === tableId
              ? {
                  ...view,
                  columns: view.columns.filter((column) => column.fieldId !== fieldId),
                  filters: view.filters.filter((filter) => filter.fieldId !== fieldId),
                  sorts: view.sorts.filter((sort) => sort.fieldId !== fieldId)
                }
              : view
          )
        });
        setSelection((prev) =>
          prev && 'fieldId' in prev && prev.fieldId === fieldId ? { kind: 'table', tableId } : prev
        );
      }
    });
  };

  // ---------- 索引 / 关联 ----------
  const submitIndex = (values: IndexFormValues) => {
    if (!indexModal) return;
    const index: IndexDef = {
      id: newId(),
      name: values.code,
      columns: values.columns,
      unique: values.unique,
      type: values.type,
      where: null,
      description: null
    };
    patchTable(indexModal.tableId, (table) => ({ ...table, indexes: [...table.indexes, index] }));
    setIndexModal(null);
    message.success('索引已添加，保存草稿后生效');
  };

  const deleteIndex = (tableId: string, indexId: string) =>
    patchTable(tableId, (table) => ({ ...table, indexes: table.indexes.filter((index) => index.id !== indexId) }));

  const submitRelation = (values: RelationFormValues) => {
    if (!relationModal) return;
    const relation: RelationDef = {
      id: newId(),
      code: values.code,
      displayName: values.name,
      type: values.type,
      sourceTableId: relationModal.tableId,
      targetTableId: values.targetTableId,
      sourceFieldId: values.sourceFieldId ?? null,
      targetFieldId: null,
      joinTableCode: null,
      onDelete: values.onDelete,
      onUpdate: values.onDelete,
      bidirectional: false,
      reverseFieldId: null,
      filterExpression: null,
      enabled: true
    };
    patchTable(relationModal.tableId, (table) => ({ ...table, relations: [...table.relations, relation] }));
    setRelationModal(null);
    message.success('关联已添加，保存草稿后生效');
  };

  const deleteRelation = (tableId: string, relationId: string) =>
    patchTable(tableId, (table) => ({
      ...table,
      relations: table.relations.filter((relation) => relation.id !== relationId)
    }));

  // ---------- 生成默认页面 ----------
  const generatePage = (tableId: string) => {
    const table = app.tables.find((item) => item.id === tableId);
    if (!table) return;
    const { app: next, created } = scaffoldTablePage(app, table);
    if (created.length === 0) {
      message.info('没有可生成的内容，请先为数据表添加字段');
      return;
    }
    commit(next);
    modal.confirm({
      title: '默认页面已生成',
      content: `已生成${created.join('、')}。保存草稿并发布后可在运行端查看。`,
      okText: '查看页面',
      cancelText: '继续建模',
      onOk: () => onOpenPages()
    });
  };

  // ---------- 渲染 ----------
  const editingTable = tableModal?.tableId
    ? app.tables.find((table) => table.id === tableModal.tableId) ?? null
    : null;
  const fieldModalTable = fieldModal ? app.tables.find((table) => table.id === fieldModal.tableId) ?? null : null;
  const editingField = fieldModal?.fieldId
    ? fieldModalTable?.fields.find((field) => field.id === fieldModal.fieldId) ?? null
    : null;
  const indexModalTable = indexModal ? app.tables.find((table) => table.id === indexModal.tableId) ?? null : null;
  const relationModalTable = relationModal
    ? app.tables.find((table) => table.id === relationModal.tableId) ?? null
    : null;

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
      {/* 画布工具栏 */}
      <div
        style={{
          flex: 'none',
          height: 48,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 12px',
          background: tokens.colorBgContainer,
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: tokens.radiusMd
        }}
      >
        <Segmented
          size="small"
          value={tool}
          onChange={(value) => {
            const next = value as ToolMode;
            setTool(next);
            if (next !== 'link') setLinkSource(null);
          }}
          options={[
            { value: 'select', label: '选择' },
            { value: 'pan', label: '平移' },
            { value: 'link', label: '连线' }
          ]}
        />
        {tool === 'link' ? (
          <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
            {linkSource ? '已选源字段 · 点击目标表卡片完成连线' : '点击字段行选择源字段，再点击目标表卡片'}
          </Typography.Text>
        ) : null}
        <div style={{ width: 1, height: 20, background: tokens.colorBorder }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Button size="small" disabled={zoom <= 0.5} onClick={() => setZoom((value) => Math.max(0.5, +(value - 0.1).toFixed(1)))}>
            −
          </Button>
          <Typography.Text style={{ width: 44, textAlign: 'center', fontSize: tokens.fontSizeSm, fontVariantNumeric: 'tabular-nums' }}>
            {Math.round(zoom * 100)}%
          </Typography.Text>
          <Button size="small" disabled={zoom >= 1.5} onClick={() => setZoom((value) => Math.min(1.5, +(value + 0.1).toFixed(1)))}>
            +
          </Button>
        </div>
        <div style={{ width: 1, height: 20, background: tokens.colorBorder }} />
        <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
          {stats.tables} 表 · {stats.fields} 字段 · {stats.relations} 关联
        </Typography.Text>
        <div style={{ flex: 1 }} />
        <Tooltip title="清除手动摆放，重新按网格排布实体卡">
          <Button size="small" onClick={resetPositions}>
            整理布局
          </Button>
        </Tooltip>
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setTableModal({})}>
          新建表
        </Button>
      </div>

      {/* 对象树 + ERD 画布 + inspector */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: tokens.radiusMd,
          overflow: 'hidden'
        }}
      >
        {/* 左侧对象树 */}
        <aside
          style={{
            width: 240,
            flex: 'none',
            borderRight: `1px solid ${tokens.colorBorder}`,
            background: tokens.colorBgContainer,
            overflow: 'auto',
            padding: 8
          }}
        >
          <div
            style={{
              padding: '4px 8px 8px',
              fontSize: tokens.fontSizeSm,
              color: tokens.colorTextTertiary
            }}
          >
            对象树 · {app.tables.length} 表
          </div>
          {app.tables.map((table) => (
            <div key={table.id} style={{ marginBottom: 4 }}>
              <button
                type="button"
                onClick={() => selectTable(table.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 8px',
                  borderRadius: tokens.radiusSm,
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  background: selection?.tableId === table.id ? tokens.colorFillTertiary : 'transparent',
                  color: tokens.colorTextPrimary,
                  fontSize: tokens.fontSizeSm,
                  fontWeight: 500
                }}
              >
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {table.displayName}
                </span>
                <Typography.Text type="secondary" style={{ fontSize: 11, flex: 'none' }}>
                  {table.code}
                </Typography.Text>
              </button>
              {table.fields
                .filter((field) => !field.system && !field.deleted)
                .map((field) => (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => {
                      setSelection({ kind: 'field', tableId: table.id, fieldId: field.id });
                      focusTable(table.id);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '3px 8px 3px 20px',
                      borderRadius: tokens.radiusSm,
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      background:
                        selection?.kind === 'field' && selection.fieldId === field.id
                          ? tokens.colorFillTertiary
                          : 'transparent',
                      color: tokens.colorTextSecondary,
                      fontSize: tokens.fontSizeSm
                    }}
                  >
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        flex: 'none',
                        background: FIELD_FAMILY_COLOR[field.logicalType] ?? tokens.colorFieldFamilyText
                      }}
                    />
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {field.displayName}
                    </span>
                  </button>
                ))}
            </div>
          ))}
        </aside>

        {/* ERD 画布 */}
        <ModelStage
          app={app}
          positions={positions}
          selection={selection}
          tool={tool}
          linkSource={linkSource}
          zoom={zoom}
          focusToken={focusToken}
          onMoveTable={moveTable}
          onSelect={handleSelect}
          onEditField={(tableId, fieldId) => setFieldModal({ tableId, fieldId })}
          onDeleteField={deleteField}
          onAddField={(tableId) => setFieldModal({ tableId })}
          onRenameTable={(tableId) => setTableModal({ tableId })}
          onDeleteTable={deleteTable}
          onAddIndex={(tableId) => setIndexModal({ tableId })}
          onAddRelation={(tableId) => setRelationModal({ tableId })}
          onGeneratePage={generatePage}
          onLinkPick={handleLinkPick}
          onCreateTable={() => setTableModal({})}
        />

        {/* 右侧 inspector */}
        <ModelInspector
          app={app}
          selection={selection}
          plan={migration.plan}
          releases={migration.releases}
          onPatchTable={patchTable}
          onPatchField={patchField}
          onEditField={(tableId, fieldId) => setFieldModal({ tableId, fieldId })}
          onAddField={(tableId) => setFieldModal({ tableId })}
          onAddRelation={(tableId) => setRelationModal({ tableId })}
          onAddIndex={(tableId) => setIndexModal({ tableId })}
          onDeleteIndex={deleteIndex}
          onDeleteRelation={deleteRelation}
          onNavigateTable={(tableId) => {
            setSelection({ kind: 'table', tableId });
            focusTable(tableId);
          }}
        />
      </div>

      {/* 深色 DDL dock */}
      <ModelDock
        app={app}
        plan={migration.plan}
        history={migration.history}
        releases={migration.releases}
        loading={migration.loading}
        error={migration.error}
        onRetry={() => setRetryToken((value) => value + 1)}
      />

      <TableModal
        open={tableModal !== null}
        editingTable={editingTable}
        onSubmit={submitTable}
        onCancel={() => setTableModal(null)}
      />
      <ModelFieldDrawer
        open={fieldModal !== null}
        app={app}
        table={fieldModalTable}
        fieldTypes={fieldTypes}
        editingField={editingField}
        presetTargetTableId={fieldModal?.presetTargetTableId ?? null}
        onClose={() => setFieldModal(null)}
        onSubmit={submitField}
      />
      <IndexModal
        open={indexModal !== null}
        table={indexModalTable}
        editingIndex={null}
        onSubmit={submitIndex}
        onCancel={() => setIndexModal(null)}
      />
      <RelationModal
        open={relationModal !== null}
        app={app}
        table={relationModalTable}
        onSubmit={submitRelation}
        onCancel={() => setRelationModal(null)}
      />
    </div>
  );
}

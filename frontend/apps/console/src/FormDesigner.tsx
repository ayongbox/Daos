/**
 * 表单设计器（设计稿屏2）编排层：
 * 工具栏（表单切换 / 选择 / 平移 / 联动规则 / 校验 / 编辑·预览 / 缩放）+
 * 组件面板 + 表单画布 + 属性检查器（属性 / 校验 / 联动）。
 * 字段语义只来自元数据，组件仅决定交互形态。
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  App as AntApp,
  Button,
  Form,
  Input,
  InputNumber,
  Segmented,
  Select,
  Space,
  Switch,
  Typography
} from 'antd';
import { PlusOutlined, WarningOutlined } from '@ant-design/icons';
import { newId, uniqueCode } from '@daos/designer';
import { ModalForm, requiredRule, tokens } from '@daos/ui';
import { componentFor } from '@daos/renderer';
import type {
  FieldLogicalType,
  FormField,
  RelationConfig,
  SchemaApp,
  SchemaField,
  SchemaForm,
  SchemaTable
} from '@daos/metadata';
import { FormCanvas } from './FormCanvas';
import { FormInspector, type FormInspectorTab } from './FormInspector';
import { FormPalette, type PaletteComponentItem } from './FormPalette';
import { DEFAULT_LAYOUT, type FormDragPayload } from './formShared';

/** 工具栏线性图标（设计稿 svg.ic：24 视框 / 1.5 线宽 / currentColor）。 */
const TOOL_ICON_PATHS: Record<string, React.ReactNode> = {
  cursor: <path d="M4 4l7.07 16.97 2.51-7.39 7.39-2.51z" />,
  move: <path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" />,
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  checkc: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 5-6" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  plus: <path d="M12 5v14M5 12h14" />
};

function ToolIcon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flex: 'none' }}
      aria-hidden="true"
    >
      {TOOL_ICON_PATHS[name]}
    </svg>
  );
}

function isComputed(type: FieldLogicalType): boolean {
  return type === 'rollup' || type === 'formula' || type === 'auto_number';
}

function optionsOf(field: SchemaField): Array<{ label: string; value: string }> | null {
  if (field.logicalType !== 'select' && field.logicalType !== 'multi_select') {
    return null;
  }
  const config = field.config as { options?: Array<{ label: string; code: string }> };
  return (config.options ?? []).map((option) => ({ label: option.label, value: option.code }));
}

/** 把建模字段转成表单项，字段语义只来自元数据，组件仅决定交互形态。 */
function toFormField(field: SchemaField, sortOrder: number): FormField {
  const options = optionsOf(field);
  const props: Record<string, unknown> = {};
  if (options && options.length > 0) {
    props.options = options;
  }
  return {
    id: newId(),
    fieldId: field.id,
    component: componentFor(field.logicalType),
    label: field.displayName,
    span: 24,
    offset: 0,
    sortOrder,
    placeholder: field.ui.placeholder ?? null,
    helpText: field.ui.helpText ?? null,
    tooltip: null,
    readonly: isComputed(field.logicalType) || field.ui.readonlyInForm,
    hidden: false,
    disabled: false,
    requiredOverride: field.constraints.required ? true : null,
    defaultValue: field.constraints.defaultValue ?? null,
    props,
    style: {},
    children: [],
    subformTableId: null,
    subformFields: [],
    minRows: 0,
    maxRows: 200,
    allowAdd: true,
    allowDelete: true,
    allowSort: true,
    showRowNumber: false,
    showSummary: false,
    summaryFields: {},
    tabKey: null,
    tabLabel: null,
    collapsible: false,
    defaultCollapsed: false,
    columnCount: 2
  };
}

export function createForm(app: SchemaApp, table: SchemaTable, displayName: string): SchemaForm {
  const code = uniqueCode(`form_${table.code}`, app.forms.map((form) => form.code));
  const timestamp = new Date().toISOString();
  return {
    id: newId(),
    appId: app.id,
    tableId: table.id,
    code,
    displayName,
    description: null,
    formType: 'RECORD',
    scenes: { CREATE: DEFAULT_LAYOUT },
    fields: table.fields.filter((field) => !field.deleted).map(toFormField),
    rules: [],
    linkages: [],
    events: [],
    status: 'DRAFT',
    version: 1,
    ext: {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

interface CreateFormValues {
  tableId: string;
  displayName: string;
}

interface SubformValues {
  childTableId: string;
  displayName: string;
  fieldIds: string[];
  minRows: number;
  maxRows: number;
  allowAdd: boolean;
  allowDelete: boolean;
}

/** 子表列：排除指向主表的关联外键字段。 */
function subformColumns(child: SchemaTable, parent: SchemaTable): SchemaField[] {
  return child.fields.filter((field) => {
    if (field.deleted) return false;
    if (field.logicalType !== 'relation') return true;
    const target = (field.config as { targetTableId?: string }).targetTableId;
    return target !== parent.id;
  });
}

/** 子表缺少指向主表的外键时自动补一个关联字段，复用运行期约定。 */
function buildSubformForeignKey(child: SchemaTable, parent: SchemaTable): SchemaField {
  const base = `${parent.code}_ref`;
  const existingCodes = child.fields.map((field) => field.code);
  let code = base;
  for (let index = 2; existingCodes.includes(code); index += 1) {
    code = `${base}_${index}`;
  }
  const timestamp = new Date().toISOString();
  const displayField =
    parent.fields.find((field) => field.nameField) ?? parent.fields[0];
  return {
    id: newId(),
    appId: child.appId,
    tableId: child.id,
    code,
    displayName: `${parent.displayName}外键`,
    description: null,
    logicalType: 'relation',
    config: {
      configType: 'relation',
      targetTableId: parent.id,
      displayFieldId: displayField?.id ?? '',
      multiple: false,
      maxSelected: 0,
      filterExpression: null,
      onDelete: 'RESTRICT',
      quickCreate: false,
      showAs: 'SELECT',
      bidirectionalFieldId: null
    } as RelationConfig,
    constraints: {
      required: false,
      unique: false,
      indexed: true,
      searchable: true,
      sortable: true,
      filterable: true,
      immutable: false,
      caseSensitive: false,
      trimWhitespace: true,
      defaultValue: null,
      defaultValueExpression: null,
      deprecated: false,
      deprecatedAt: null
    },
    ui: {
      placeholder: null,
      helpText: null,
      tooltip: null,
      prefix: null,
      suffix: null,
      width: null,
      align: 'left',
      hiddenInList: true,
      hiddenInDetail: true,
      readonlyInForm: false
    },
    status: 'DRAFT',
    system: false,
    nameField: false,
    sortOrder: child.fields.length,
    groupCode: null,
    ext: {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

type DesignerTool = 'select' | 'pan' | 'rule';

export function FormDesigner({
  draft,
  onChange,
  onTablesChange,
  initialFormId
}: {
  draft: SchemaApp;
  onChange: (forms: SchemaForm[]) => void;
  onTablesChange: (tables: SchemaTable[]) => void;
  initialFormId?: string | null;
}) {
  const { message } = AntApp.useApp();
  const [selectedFormId, setSelectedFormId] = useState<string | null>(
    initialFormId ?? draft.forms[0]?.id ?? null
  );
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [subformOpen, setSubformOpen] = useState(false);
  const [tool, setTool] = useState<DesignerTool>('select');
  const [preview, setPreview] = useState(false);
  const [tab, setTab] = useState<FormInspectorTab>('props');
  const [zoom, setZoom] = useState(1);
  const [createFormInstance] = Form.useForm<CreateFormValues>();
  const [subformFormInstance] = Form.useForm<SubformValues>();
  const subformTableId = Form.useWatch('childTableId', subformFormInstance);

  const form = draft.forms.find((item) => item.id === selectedFormId) ?? null;
  const table = form ? draft.tables.find((item) => item.id === form.tableId) ?? null : null;
  const selectedField = form?.fields.find((item) => item.id === selectedFieldId) ?? null;

  useEffect(() => {
    if (draft.forms.length === 0) {
      setSelectedFormId(null);
      setSelectedFieldId(null);
      return;
    }
    const first = draft.forms[0];
    if (first && !draft.forms.some((item) => item.id === selectedFormId)) {
      setSelectedFormId(first.id);
      setSelectedFieldId(null);
    }
  }, [draft.forms, selectedFormId]);

  // 深链：从工作台/健康检查定位到指定表单
  useEffect(() => {
    if (!initialFormId) return;
    if (draft.forms.some((item) => item.id === initialFormId)) {
      setSelectedFormId(initialFormId);
      setSelectedFieldId(null);
    }
  }, [initialFormId, draft.forms]);

  function patchForm(update: (current: SchemaForm) => SchemaForm) {
    if (!form) return;
    onChange(draft.forms.map((item) => (item.id === form.id ? update(item) : item)));
  }

  function patchField(fieldItemId: string, update: (current: FormField) => FormField) {
    patchForm((current) => ({
      ...current,
      fields: current.fields.map((item) => (item.id === fieldItemId ? update(item) : item))
    }));
  }

  const warnings = useMemo(() => {
    const list: string[] = [];
    if (!form || !table) return list;
    for (const item of form.fields) {
      if (item.component === 'subform') continue;
      if (item.fieldId === null) {
        list.push(`「${item.label ?? item.id}」未绑定数据表字段`);
      } else if (!table.fields.some((field) => field.id === item.fieldId && !field.deleted)) {
        list.push(`「${item.label ?? item.fieldId}」绑定字段已删除`);
      }
    }
    for (const rule of form.linkages) {
      if (rule.when.length === 0 || rule.then.length === 0) {
        list.push(`联动规则「${rule.name ?? rule.id}」缺少条件或动作`);
      }
    }
    return list;
  }, [form, table]);

  function runValidation() {
    if (!form) return;
    if (warnings.length === 0) {
      message.success('校验通过');
      return;
    }
    message.warning(warnings.length > 1 ? `${warnings[0]} 等 ${warnings.length} 条警告` : warnings[0]);
  }

  function insertItem(items: FormField[], index: number, item: FormField): FormField[] {
    const next = [...items];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
    return next.map((field, order) => ({ ...field, sortOrder: order }));
  }

  function addBoundField(field: SchemaField, index: number) {
    if (!form) return;
    const item = toFormField(field, index);
    patchForm((current) => ({ ...current, fields: insertItem(current.fields, index, item) }));
    setSelectedFieldId(item.id);
    setTab('props');
    setPreview(false);
  }

  function findCandidateField(candidates: FieldLogicalType[]): SchemaField | null {
    if (!table || !form) return null;
    const used = new Set(form.fields.map((item) => item.fieldId).filter(Boolean));
    return (
      table.fields.find(
        (field) => !field.deleted && !used.has(field.id) && candidates.includes(field.logicalType)
      ) ?? null
    );
  }

  function addComponent(item: PaletteComponentItem) {
    if (!form || !table) return;
    if (item.component === 'subform') {
      openSubform();
      return;
    }
    const field = findCandidateField(item.candidates);
    if (!field) {
      message.warning(`没有可绑定的「${item.label}」字段，请先在数据表中创建`);
      return;
    }
    addBoundField(field, form.fields.length);
  }

  function handleDropPayload(payload: FormDragPayload, index: number) {
    if (!form || !table) return;
    if (payload.kind === 'field') {
      const existing = form.fields.find((item) => item.fieldId === payload.fieldId);
      if (existing) {
        moveFieldTo(existing.id, index);
        return;
      }
      const field = table.fields.find((item) => item.id === payload.fieldId);
      if (field) addBoundField(field, index);
      return;
    }
    if (payload.kind === 'component') {
      if (payload.component === 'subform') {
        openSubform();
        return;
      }
      const field = findCandidateField(payload.candidates);
      if (!field) {
        message.warning('没有可绑定的对应类型字段，请先在数据表中创建');
        return;
      }
      addBoundField(field, index);
    }
  }

  function moveFieldTo(itemId: string, index: number) {
    if (!form) return;
    const fromIndex = form.fields.findIndex((item) => item.id === itemId);
    if (fromIndex < 0) return;
    patchForm((current) => {
      const next = [...current.fields];
      const [item] = next.splice(fromIndex, 1);
      if (!item) return current;
      const target = Math.max(0, Math.min(index > fromIndex ? index - 1 : index, next.length));
      next.splice(target, 0, item);
      return { ...current, fields: next.map((field, order) => ({ ...field, sortOrder: order })) };
    });
  }

  function removeField(itemId: string) {
    if (!form) return;
    patchForm((current) => ({
      ...current,
      fields: current.fields
        .filter((item) => item.id !== itemId)
        .map((field, order) => ({ ...field, sortOrder: order }))
    }));
    if (selectedFieldId === itemId) {
      setSelectedFieldId(null);
    }
  }

  function selectUsedField(fieldId: string) {
    const item = form?.fields.find((entry) => entry.fieldId === fieldId) ?? null;
    if (item) {
      setSelectedFieldId(item.id);
      setTab('props');
    }
  }

  function openCreate() {
    createFormInstance.resetFields();
    createFormInstance.setFieldsValue({
      tableId: draft.tables[0]?.id,
      displayName: draft.tables[0] ? `${draft.tables[0].displayName}表单` : ''
    });
    setCreateOpen(true);
  }

  function submitCreate(values: CreateFormValues) {
    const target = draft.tables.find((item) => item.id === values.tableId);
    if (!target) {
      message.error('数据表不存在');
      return;
    }
    const created = createForm(draft, target, values.displayName.trim());
    onChange([...draft.forms, created]);
    setSelectedFormId(created.id);
    setSelectedFieldId(null);
    setCreateOpen(false);
    createFormInstance.resetFields();
    message.success('表单已创建，记得保存并发布');
  }

  const subformTables = useMemo(() => {
    if (!form || !table) return [];
    return draft.tables.filter((candidate) => !candidate.deleted && candidate.id !== table.id);
  }, [draft.tables, form, table]);

  const subformColumnCandidates = useMemo(() => {
    if (!table || !subformTableId) return [];
    const child = draft.tables.find((item) => item.id === subformTableId);
    return child ? subformColumns(child, table) : [];
  }, [draft.tables, subformTableId, table]);

  function openSubform() {
    const first = subformTables[0];
    subformFormInstance.resetFields();
    subformFormInstance.setFieldsValue({
      childTableId: first?.id ?? '',
      displayName: first?.displayName ?? '明细',
      fieldIds: first && table ? subformColumns(first, table).map((field) => field.id) : [],
      minRows: 0,
      maxRows: 200,
      allowAdd: true,
      allowDelete: true
    });
    setSubformOpen(true);
  }

  function submitSubform(values: SubformValues) {
    if (!form || !table) return;
    const child = draft.tables.find((item) => item.id === values.childTableId);
    if (!child) {
      message.error('子表不存在');
      return;
    }
    const columns = subformColumns(child, table).filter((field) =>
      (values.fieldIds ?? []).includes(field.id)
    );
    if (columns.length === 0) {
      message.error('请至少选择一列');
      return;
    }
    const hasForeignKey = child.fields.some(
      (field) =>
        !field.deleted &&
        field.logicalType === 'relation' &&
        (field.config as { targetTableId?: string }).targetTableId === table.id
    );
    if (!hasForeignKey) {
      const foreignKey = buildSubformForeignKey(child, table);
      onTablesChange(
        draft.tables.map((item) =>
          item.id === child.id ? { ...item, fields: [...item.fields, foreignKey] } : item
        )
      );
    }
    const item: FormField = {
      id: newId(),
      fieldId: null,
      component: 'subform',
      label: values.displayName.trim() || child.displayName,
      span: 24,
      offset: 0,
      sortOrder: form.fields.length,
      placeholder: null,
      helpText: null,
      tooltip: null,
      readonly: false,
      hidden: false,
      disabled: false,
      requiredOverride: null,
      defaultValue: null,
      props: {},
      style: {},
      children: [],
      subformTableId: child.id,
      subformFields: columns.map((field, index) => toFormField(field, index)),
      minRows: values.minRows ?? 0,
      maxRows: values.maxRows ?? 200,
      allowAdd: values.allowAdd ?? true,
      allowDelete: values.allowDelete ?? true,
      allowSort: true,
      showRowNumber: true,
      showSummary: false,
      summaryFields: {},
      tabKey: null,
      tabLabel: null,
      collapsible: false,
      defaultCollapsed: false,
      columnCount: 2
    };
    patchForm((current) => ({ ...current, fields: insertItem(current.fields, current.fields.length, item) }));
    setSelectedFieldId(item.id);
    setTab('props');
    setSubformOpen(false);
    message.success('子表单已添加，记得保存并发布');
  }

  return (
    <div style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {/* 工具栏 */}
      <div
        style={{
          flex: 'none',
          height: 48,
          background: tokens.colorBgContainer,
          borderBottom: `1px solid ${tokens.colorBorder}`,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 12px',
          ...({
            '--dd-t1': tokens.colorTextPrimary,
            '--dd-t2': tokens.colorTextSecondaryStrong,
            '--dd-fill': tokens.colorFillTertiary,
            '--dd-primary': tokens.colorPrimary,
            '--dd-primary-bg': tokens.colorPrimaryBg
          } as CSSProperties)
        }}
      >
        <Select
          value={selectedFormId ?? undefined}
          style={{ width: 200 }}
          placeholder="选择表单"
          options={draft.forms.map((item) => ({ value: item.id, label: item.displayName }))}
          onChange={(value) => {
            setSelectedFormId(value);
            setSelectedFieldId(null);
          }}
        />
        <Button icon={<PlusOutlined />} disabled={draft.tables.length === 0} onClick={openCreate}>
          新建
        </Button>
        <div style={{ width: 1, height: 24, margin: '0 6px', background: tokens.colorBorder, flex: 'none' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {([
            { label: '选择', value: 'select', icon: 'cursor' },
            { label: '平移', value: 'pan', icon: 'move' },
            { label: '联动规则', value: 'rule', icon: 'bolt' }
          ] as const).map((item) => (
            <button
              key={item.value}
              type="button"
              className={tool === item.value ? 'daos-tool on' : 'daos-tool'}
              style={{ height: 32, padding: '0 8px', borderRadius: tokens.radiusSm, fontSize: 13 }}
              onClick={() => {
                setTool(item.value);
                if (item.value === 'rule') setTab('linkage');
              }}
            >
              <ToolIcon name={item.icon} />
              {item.label}
            </button>
          ))}
        </div>
        <div style={{ width: 1, height: 24, margin: '0 6px', background: tokens.colorBorder, flex: 'none' }} />
        <button
          type="button"
          className="daos-tool"
          style={{ height: 32, padding: '0 8px', borderRadius: tokens.radiusSm, fontSize: 13 }}
          onClick={runValidation}
        >
          <ToolIcon name="checkc" />
          校验
        </button>
        {warnings.length > 0 ? (
          <span
            style={{
              height: 24,
              lineHeight: '24px',
              padding: '0 8px',
              borderRadius: 12,
              border: `1px solid ${tokens.colorWarningBorder}`,
              background: tokens.colorWarningBg,
              color: tokens.colorWarningText,
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4
            }}
          >
            <WarningOutlined style={{ color: tokens.colorWarning, fontSize: 12 }} />
            {warnings.length} 条警告
          </span>
        ) : null}
        <div style={{ flex: 1 }} />
        <Segmented
          className="daos-seg"
          value={preview ? 'preview' : 'edit'}
          options={[
            { label: '编辑', value: 'edit' },
            { label: '预览', value: 'preview' }
          ]}
          onChange={(value) => {
            setPreview(value === 'preview');
            setSelectedFieldId(null);
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: tokens.radiusSm,
            height: 32,
            padding: '0 2px'
          }}
        >
          <button
            type="button"
            title="缩小"
            onClick={() => setZoom((value) => Math.max(0.5, Math.round((value - 0.1) * 10) / 10))}
            style={{
              width: 26,
              height: 26,
              borderRadius: 4,
              color: tokens.colorTextSecondary,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
          >
            <ToolIcon name="minus" size={14} />
          </button>
          <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: 12, width: 44, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            title="放大"
            onClick={() => setZoom((value) => Math.min(1.5, Math.round((value + 0.1) * 10) / 10))}
            style={{
              width: 26,
              height: 26,
              borderRadius: 4,
              color: tokens.colorTextSecondary,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer'
            }}
          >
            <ToolIcon name="plus" size={14} />
          </button>
        </div>
      </div>

      {/* 主行：组件面板 | 画布 | 检查器 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <FormPalette
          table={table}
          usedFieldIds={new Set((form?.fields ?? []).map((item) => item.fieldId).filter(Boolean) as string[])}
          onAddField={(field) => addBoundField(field, form?.fields.length ?? 0)}
          onAddComponent={addComponent}
          onOpenSubform={openSubform}
          onSelectUsedField={selectUsedField}
        />
        {form && table ? (
          <FormCanvas
            form={form}
            table={table}
            tables={draft.tables}
            selectedFieldId={selectedFieldId}
            preview={preview}
            zoom={zoom}
            onSelectField={(id) => setSelectedFieldId(id)}
            onDropPayload={handleDropPayload}
            onMoveField={moveFieldTo}
            onRemoveField={removeField}
          />
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: tokens.colorFillTertiary,
              fontSize: 13,
              color: tokens.colorTextTertiary
            }}
          >
            先创建一张表单
          </div>
        )}
        {form ? (
          <FormInspector
            form={form}
            table={table}
            tables={draft.tables}
            selectedField={selectedField}
            tab={tab}
            onTabChange={setTab}
            patchForm={patchForm}
            patchField={patchField}
          />
        ) : null}
      </div>

      <ModalForm
        title="新建表单"
        open={createOpen}
        form={createFormInstance}
        onSubmit={submitCreate}
        onCancel={() => setCreateOpen(false)}
        okText="创建"
        width={440}
      >
        <Form.Item name="tableId" label="数据表" rules={[requiredRule('请选择数据表')]}>
          <Select
            options={draft.tables
              .filter((item) => !item.deleted)
              .map((item) => ({ value: item.id, label: item.displayName }))}
            onChange={(value) => {
              const target = draft.tables.find((item) => item.id === value);
              if (target) {
                createFormInstance.setFieldsValue({ displayName: `${target.displayName}表单` });
              }
            }}
          />
        </Form.Item>
        <Form.Item name="displayName" label="表单名称" rules={[requiredRule('请输入表单名称')]}>
          <Input placeholder="客户表单" maxLength={40} />
        </Form.Item>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          创建后会自动加入该表的全部字段，可再调整顺序与属性。
        </Typography.Text>
      </ModalForm>

      <ModalForm
        title="添加子表单"
        open={subformOpen}
        form={subformFormInstance}
        onSubmit={submitSubform}
        onCancel={() => setSubformOpen(false)}
        okText="添加"
        width={520}
      >
        <Form.Item name="childTableId" label="子表" rules={[requiredRule('请选择子表')]}>
          <Select
            options={subformTables.map((item) => ({
              value: item.id,
              label: item.displayName
            }))}
            onChange={(value) => {
              const target = draft.tables.find((item) => item.id === value);
              if (target && table) {
                subformFormInstance.setFieldsValue({
                  displayName: target.displayName,
                  fieldIds: subformColumns(target, table).map((field) => field.id)
                });
              }
            }}
          />
        </Form.Item>
        <Form.Item name="displayName" label="显示名称" rules={[requiredRule('请输入显示名称')]}>
          <Input maxLength={40} />
        </Form.Item>
        <Form.Item name="fieldIds" label="展示列" rules={[requiredRule('请选择展示列')]}>
          <Select
            mode="multiple"
            options={subformColumnCandidates.map((field) => ({
              value: field.id,
              label: field.displayName
            }))}
          />
        </Form.Item>
        <Space size={16}>
          <Form.Item name="minRows" label="最少行数">
            <InputNumber min={0} max={200} />
          </Form.Item>
          <Form.Item name="maxRows" label="最多行数">
            <InputNumber min={1} max={200} />
          </Form.Item>
        </Space>
        <Space size={24}>
          <Form.Item name="allowAdd" label="允许新增行" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="allowDelete" label="允许删除行" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Space>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          缺少外键时会自动在子表创建一个指向当前主表的关联字段，该列不会出现在展示列中。
        </Typography.Text>
      </ModalForm>
    </div>
  );
}

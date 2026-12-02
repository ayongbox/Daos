import { newId, uniqueCode } from '@daos/designer';
import { componentFor } from '@daos/renderer';
import type {
  FieldLogicalType,
  FormField,
  SchemaApp,
  SchemaField,
  SchemaForm,
  SchemaTable
} from '@daos/metadata';
import { DEFAULT_LAYOUT } from './formShared';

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
export function toFormField(field: SchemaField, sortOrder: number): FormField {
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

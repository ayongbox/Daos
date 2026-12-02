import { newId, now, uniqueCode } from '@daos/designer';
import type {
  MenuType,
  SchemaApp,
  SchemaMenu,
  SchemaTable,
  SchemaView,
  ViewColumn
} from '@daos/metadata';

export function defaultColumns(table: SchemaTable): ViewColumn[] {
  return table.fields
    .filter((field) => !field.deleted)
    .map((field, index) => ({
      fieldId: field.id,
      visible: !field.ui.hiddenInList,
      width: null,
      sortOrder: index
    }));
}

export function createView(app: SchemaApp, table: SchemaTable): SchemaView {
  const timestamp = now();
  return {
    id: newId(),
    appId: app.id,
    tableId: table.id,
    code: uniqueCode(`view_${table.code}`, (app.views ?? []).map((view) => view.code)),
    displayName: `${table.displayName}列表`,
    description: null,
    viewType: 'GRID',
    columns: defaultColumns(table),
    filters: [],
    sorts: [],
    groupBy: [],
    aggregations: [],
    having: [],
    pageSize: 20,
    status: 'DRAFT',
    ext: {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

function menuTargets(app: SchemaApp, type: MenuType) {
  if (type === 'VIEW') return (app.views ?? []).map((view) => ({ value: view.id, label: view.displayName }));
  if (type === 'FORM') return (app.forms ?? []).map((form) => ({ value: form.id, label: form.displayName }));
  return app.tables.map((table) => ({ value: table.id, label: table.displayName }));
}

export function createMenu(
  app: SchemaApp,
  type: MenuType,
  overrides?: {
    code?: string;
    targetId?: string;
    displayName?: string;
    sortOrder?: number;
    ext?: Record<string, unknown>;
  }
): SchemaMenu {
  const timestamp = now();
  const target = overrides?.targetId
    ? { value: overrides.targetId, label: overrides.displayName }
    : menuTargets(app, type)[0];
  return {
    id: newId(),
    appId: app.id,
    code: uniqueCode(
      overrides?.code ?? `menu_${(app.menus ?? []).length + 1}`,
      (app.menus ?? []).map((menu) => menu.code)
    ),
    displayName: overrides?.displayName ?? target?.label ?? '新菜单',
    icon: null,
    menuType: type,
    targetId: target?.value ?? '',
    sortOrder: overrides?.sortOrder ?? (app.menus ?? []).length,
    visible: true,
    status: 'DRAFT',
    ext: overrides?.ext ?? {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

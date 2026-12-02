import { tokens } from '@daos/ui';
import type { FieldLogicalType, RelationConfig, SchemaApp, SchemaTable } from '@daos/metadata';
import type { FieldTypeTemplate } from '../../api';
import { newField, newTable } from '../../shared/schemaFactory';
import { createForm } from '../../form/formFactory';
import { createMenu, createView } from '../../view/viewFactory';

export const CODE_RE = /^[a-z0-9_]{1,40}$/;

export interface TemplateFieldDef {
  code: string;
  displayName: string;
  logicalType: FieldLogicalType;
  /** 关联字段的目标表 code，建表后统一换算为 targetTableId。 */
  relationTo?: string;
}

export interface TemplateTableDef {
  code: string;
  displayName: string;
  fields: TemplateFieldDef[];
}

export interface TemplateDef {
  key: string;
  name: string;
  description: string;
  tables: TemplateTableDef[];
}

/** 内置模板：字段配置运行时取字段类型模板的默认配置，模板只描述结构与字段类型。 */
export const APP_TEMPLATES: TemplateDef[] = [
  {
    key: 'purchase',
    name: '采购模板',
    description: '采购单、供应商、合同',
    tables: [
      {
        code: 'purchase_orders',
        displayName: '采购单',
        fields: [
          { code: 'no', displayName: '单号', logicalType: 'text_short' },
          { code: 'supplier', displayName: '供应商', logicalType: 'relation', relationTo: 'suppliers' },
          { code: 'amount', displayName: '金额', logicalType: 'decimal' },
          { code: 'order_date', displayName: '下单日期', logicalType: 'date' },
          { code: 'owner', displayName: '负责人', logicalType: 'member' },
          { code: 'approval_status', displayName: '审批状态', logicalType: 'select' },
          { code: 'category', displayName: '采购类别', logicalType: 'select' },
          { code: 'remark', displayName: '备注', logicalType: 'text_long' }
        ]
      },
      {
        code: 'suppliers',
        displayName: '供应商',
        fields: [
          { code: 'name', displayName: '名称', logicalType: 'text_short' },
          { code: 'contact', displayName: '联系人', logicalType: 'text_short' },
          { code: 'phone', displayName: '电话', logicalType: 'text_short' },
          { code: 'email', displayName: '邮箱', logicalType: 'text_short' },
          { code: 'address', displayName: '地址', logicalType: 'text_long' },
          { code: 'level', displayName: '等级', logicalType: 'select' },
          { code: 'coop_status', displayName: '合作状态', logicalType: 'select' }
        ]
      },
      {
        code: 'contracts',
        displayName: '合同',
        fields: [
          { code: 'contract_no', displayName: '合同号', logicalType: 'text_short' },
          { code: 'po', displayName: '关联采购单', logicalType: 'relation', relationTo: 'purchase_orders' },
          { code: 'total', displayName: '合同金额', logicalType: 'decimal' },
          { code: 'sign_date', displayName: '签订日期', logicalType: 'date' },
          { code: 'status', displayName: '状态', logicalType: 'select' },
          { code: 'owner', displayName: '负责人', logicalType: 'member' },
          { code: 'remark', displayName: '备注', logicalType: 'text_long' }
        ]
      }
    ]
  },
  {
    key: 'crm',
    name: 'CRM 模板',
    description: '客户、联系人、商机',
    tables: [
      {
        code: 'customers',
        displayName: '客户',
        fields: [
          { code: 'name', displayName: '客户名称', logicalType: 'text_short' },
          { code: 'industry', displayName: '行业', logicalType: 'select' },
          { code: 'level', displayName: '客户等级', logicalType: 'select' },
          { code: 'owner', displayName: '负责人', logicalType: 'member' },
          { code: 'phone', displayName: '电话', logicalType: 'text_short' },
          { code: 'email', displayName: '邮箱', logicalType: 'text_short' }
        ]
      },
      {
        code: 'contacts',
        displayName: '联系人',
        fields: [
          { code: 'name', displayName: '姓名', logicalType: 'text_short' },
          { code: 'title', displayName: '职务', logicalType: 'text_short' },
          { code: 'phone', displayName: '电话', logicalType: 'text_short' },
          { code: 'email', displayName: '邮箱', logicalType: 'text_short' },
          { code: 'birthday', displayName: '生日', logicalType: 'date' },
          { code: 'remark', displayName: '备注', logicalType: 'text_long' }
        ]
      },
      {
        code: 'opportunities',
        displayName: '商机',
        fields: [
          { code: 'name', displayName: '商机名称', logicalType: 'text_short' },
          { code: 'amount', displayName: '预计金额', logicalType: 'decimal' },
          { code: 'stage', displayName: '阶段', logicalType: 'select' },
          { code: 'expected_close', displayName: '预计成交', logicalType: 'date' },
          { code: 'owner', displayName: '负责人', logicalType: 'member' },
          { code: 'remark', displayName: '备注', logicalType: 'text_long' }
        ]
      }
    ]
  },
  {
    key: 'ticket',
    name: '工单模板',
    description: '工单、工单分类',
    tables: [
      {
        code: 'tickets',
        displayName: '工单',
        fields: [
          { code: 'title', displayName: '标题', logicalType: 'text_short' },
          { code: 'description', displayName: '描述', logicalType: 'text_long' },
          { code: 'priority', displayName: '优先级', logicalType: 'select' },
          { code: 'status', displayName: '状态', logicalType: 'select' },
          { code: 'assignee', displayName: '处理人', logicalType: 'member' },
          { code: 'due_date', displayName: '期望完成', logicalType: 'date' },
          { code: 'category', displayName: '分类', logicalType: 'relation', relationTo: 'ticket_categories' }
        ]
      },
      {
        code: 'ticket_categories',
        displayName: '工单分类',
        fields: [
          { code: 'name', displayName: '分类名称', logicalType: 'text_short' },
          { code: 'description', displayName: '说明', logicalType: 'text_long' },
          { code: 'default_assignee', displayName: '默认处理人', logicalType: 'member' },
          { code: 'enabled', displayName: '启用', logicalType: 'select' },
          { code: 'updated_date', displayName: '更新日期', logicalType: 'date' }
        ]
      }
    ]
  }
];

export type FieldFamily = 'text' | 'num' | 'date' | 'sel' | 'mem' | 'rel' | 'calc';

const FAMILY_ORDER: FieldFamily[] = ['text', 'num', 'date', 'sel', 'mem', 'rel', 'calc'];

export const FAMILY_LABEL: Record<FieldFamily, string> = {
  text: '文本',
  num: '数值',
  date: '日期',
  sel: '选择',
  mem: '人员',
  rel: '关联',
  calc: '计算'
};

/** 七族色谱只出现在模板卡字段类型拆解处，颜色统一取自令牌。 */
export function familyColor(family: FieldFamily): string {
  switch (family) {
    case 'text':
      return tokens.colorFieldFamilyText;
    case 'num':
      return tokens.colorFieldFamilyNumber;
    case 'date':
      return tokens.colorFieldFamilyDate;
    case 'sel':
      return tokens.colorFieldFamilySelect;
    case 'mem':
      return tokens.colorFieldFamilyMember;
    case 'rel':
      return tokens.colorFieldFamilyRelation;
    default:
      return tokens.colorFieldFamilyCalc;
  }
}

function familyOf(type: FieldLogicalType): FieldFamily {
  switch (type) {
    case 'number':
    case 'decimal':
    case 'rating':
    case 'progress':
      return 'num';
    case 'date':
    case 'datetime':
      return 'date';
    case 'select':
    case 'multi_select':
    case 'boolean':
      return 'sel';
    case 'member':
    case 'member_multi':
    case 'department':
    case 'department_multi':
      return 'mem';
    case 'relation':
    case 'attachment':
      return 'rel';
    case 'rollup':
    case 'formula':
    case 'auto_number':
    case 'location':
    case 'barcode':
      return 'calc';
    default:
      return 'text';
  }
}

export interface TemplateStats {
  tables: number;
  fields: number;
  typeCount: number;
  groups: { family: FieldFamily; typeCount: number }[];
}

function configOf(
  fieldTypes: FieldTypeTemplate[],
  logicalType: FieldLogicalType,
  tableLabel: string
) {
  const template = fieldTypes.find((item) => item.logicalType === logicalType);
  if (!template) {
    throw new Error(`「${tableLabel}」的字段类型尚未加载：${logicalType}`);
  }
  return template.defaultConfig;
}

/** 按模板定义构建数据表，首字段作为标题字段。 */
function buildTable(
  appId: string,
  def: TemplateTableDef,
  sortOrder: number,
  fieldTypes: FieldTypeTemplate[]
): SchemaTable {
  const table = newTable(appId, def.code, def.displayName, sortOrder);
  for (const fieldDef of def.fields) {
    const config = configOf(fieldTypes, fieldDef.logicalType, def.displayName);
    table.fields.push(
      newField(appId, table, fieldDef.code, fieldDef.displayName, fieldDef.logicalType, config)
    );
  }
  table.nameFieldId = table.fields[0]?.id ?? null;
  return table;
}

/** 建表后统一把模板里的 relationTo 换算为目标表 id 与展示字段。 */
export function buildTables(
  appId: string,
  defs: TemplateTableDef[],
  fieldTypes: FieldTypeTemplate[]
): SchemaTable[] {
  const tables = defs.map((def, index) => buildTable(appId, def, index, fieldTypes));
  const byCode = new Map(tables.map((table) => [table.code, table]));
  tables.forEach((table, tableIndex) => {
    const def = defs[tableIndex];
    if (!def) return;
    table.fields.forEach((field, fieldIndex) => {
      const fieldDef = def.fields[fieldIndex];
      if (field.logicalType !== 'relation' || !fieldDef?.relationTo) return;
      const target = byCode.get(fieldDef.relationTo);
      const displayField = target?.fields[0];
      if (!target || !displayField) return;
      field.config = {
        ...(field.config as RelationConfig),
        targetTableId: target.id,
        displayFieldId: displayField.id
      };
    });
  });
  return tables;
}

/** 统计模板：字段数、去重后的字段类型数，以及按七族聚合的类型数。 */
export function summarizeTemplate(tables: TemplateTableDef[]): TemplateStats {
  const types = new Set<string>();
  const familyTypes = new Map<FieldFamily, Set<string>>();
  let fields = 0;
  for (const table of tables) {
    for (const field of table.fields) {
      fields += 1;
      types.add(field.logicalType);
      const family = familyOf(field.logicalType);
      const bucket = familyTypes.get(family) ?? new Set<string>();
      bucket.add(field.logicalType);
      familyTypes.set(family, bucket);
    }
  }
  return {
    tables: tables.length,
    fields,
    typeCount: types.size,
    groups: FAMILY_ORDER.filter((family) => familyTypes.has(family)).map((family) => ({
      family,
      typeCount: familyTypes.get(family)!.size
    }))
  };
}

export interface ImportResult {
  ok: boolean;
  error?: string;
  tableCount: number;
  fieldCount: number;
  conflictCount: number;
  warnings: string[];
  tables: TemplateTableDef[];
}

const EMPTY_IMPORT: ImportResult = {
  ok: false,
  tableCount: 0,
  fieldCount: 0,
  conflictCount: 0,
  warnings: [],
  tables: []
};

/** 真正的元数据解析：JSON 语法 → tables[] 结构 → 表/字段 code 与类型校验。 */
export function parseImport(text: string, knownTypes: Set<string>): ImportResult {
  if (!text.trim()) {
    return { ...EMPTY_IMPORT, error: '请粘贴元数据 JSON，或上传 .json 文件' };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    const lineMatch = /line (\d+)/i.exec(message);
    const positionMatch = /position (\d+)/i.exec(message);
    const line = lineMatch
      ? Number(lineMatch[1])
      : positionMatch
        ? text.slice(0, Number(positionMatch[1])).split('\n').length
        : 0;
    return {
      ...EMPTY_IMPORT,
      error: line ? `第 ${line} 行附近 JSON 语法错误` : 'JSON 语法错误，请检查括号与逗号'
    };
  }
  if (!data || typeof data !== 'object' || !Array.isArray((data as { tables?: unknown }).tables)) {
    return { ...EMPTY_IMPORT, error: '缺少 tables[] 数组，不是 metadata-schema-v1 结构' };
  }

  const warnings: string[] = [];
  const tables: TemplateTableDef[] = [];
  const tableCodes = new Set<string>();
  let conflictCount = 0;

  (data as { tables: unknown[] }).tables.forEach((rawTable, tableIndex) => {
    if (!rawTable || typeof rawTable !== 'object') {
      warnings.push(`第 ${tableIndex + 1} 张表不是对象，已跳过`);
      return;
    }
    const table = rawTable as Record<string, unknown>;
    const rawCode = typeof table.code === 'string' ? table.code.trim() : '';
    const displayName =
      typeof table.displayName === 'string' && table.displayName.trim()
        ? table.displayName.trim()
        : rawCode || `数据表 ${tableIndex + 1}`;
    if (!rawCode) warnings.push(`表「${displayName}」缺 code，已用 table_${tableIndex + 1} 代替`);
    const code = rawCode || `table_${tableIndex + 1}`;
    if (!CODE_RE.test(code)) {
      warnings.push(`表 code「${code}」不符合 [a-z0-9_]{1,40}，请发布前修正`);
    }
    if (tableCodes.has(code)) {
      conflictCount += 1;
      warnings.push(`表 code「${code}」重复，已跳过后续表`);
      return;
    }
    tableCodes.add(code);

    if (!Array.isArray(table.fields)) {
      warnings.push(`表「${displayName}」缺 fields[] 数组，已跳过`);
      return;
    }

    const fields: TemplateFieldDef[] = [];
    const fieldCodes = new Set<string>();
    (table.fields as unknown[]).forEach((rawField, fieldIndex) => {
      if (!rawField || typeof rawField !== 'object') {
        warnings.push(`表「${displayName}」第 ${fieldIndex + 1} 个字段不是对象，已跳过`);
        return;
      }
      const field = rawField as Record<string, unknown>;
      const fieldCode = typeof field.code === 'string' ? field.code.trim() : '';
      const fieldName =
        typeof field.displayName === 'string' && field.displayName.trim()
          ? field.displayName.trim()
          : fieldCode;
      const logicalType = typeof field.logicalType === 'string' ? field.logicalType : '';
      if (!fieldCode) {
        warnings.push(`表「${displayName}」第 ${fieldIndex + 1} 个字段缺 code，已跳过`);
        return;
      }
      if (!logicalType) {
        warnings.push(`字段「${fieldName || fieldCode}」缺 logicalType，已跳过`);
        return;
      }
      if (!knownTypes.has(logicalType)) {
        warnings.push(`字段「${fieldName || fieldCode}」的类型 ${logicalType} 不在 metadata-schema-v1 中，已跳过`);
        return;
      }
      if (fieldCodes.has(fieldCode)) {
        conflictCount += 1;
        warnings.push(`表「${displayName}」字段 code「${fieldCode}」重复，已跳过`);
        return;
      }
      fieldCodes.add(fieldCode);

      const targetTableCode =
        typeof field.targetTableCode === 'string' ? field.targetTableCode.trim() : '';
      if (logicalType === 'relation' && !targetTableCode) {
        warnings.push(`关联字段「${fieldName || fieldCode}」未指定 targetTableCode，发布前需配置目标表`);
      }
      fields.push({
        code: fieldCode,
        displayName: fieldName || fieldCode,
        logicalType: logicalType as FieldLogicalType,
        relationTo: targetTableCode || undefined
      });
    });

    tables.push({ code, displayName, fields });
  });

  return {
    ok: true,
    tableCount: tables.length,
    fieldCount: tables.reduce((sum, table) => sum + table.fields.length, 0),
    conflictCount,
    warnings,
    tables
  };
}

/** 为数据表补齐默认表单与列表页面（视图 + 菜单），只补缺失结构。 */
export function scaffoldTables(
  app: SchemaApp,
  tables: SchemaTable[],
  withForm: boolean,
  withPage: boolean
): SchemaApp {
  let next = app;
  for (const table of tables) {
    if (!table.fields.some((field) => !field.deleted)) continue;
    if (withForm && !next.forms.some((form) => !form.deleted && form.tableId === table.id)) {
      const form = createForm(next, table, `${table.displayName}表单`);
      next = { ...next, forms: [...next.forms, form] };
    }
    if (withPage) {
      let view = (next.views ?? []).find((item) => !item.deleted && item.tableId === table.id) ?? null;
      if (!view) {
        view = createView(next, table);
        next = { ...next, views: [...(next.views ?? []), view] };
      }
      const boundView = view;
      const menuExists = (next.menus ?? []).some(
        (menu) => !menu.deleted && menu.menuType === 'VIEW' && menu.targetId === boundView.id
      );
      if (!menuExists) {
        const boundForm = next.forms.find((item) => !item.deleted && item.tableId === table.id) ?? null;
        const menu = createMenu(next, 'VIEW', {
          code: `menu_${table.code}`,
          targetId: boundView.id,
          displayName: table.displayName,
          sortOrder: (next.menus ?? []).length,
          ext: {
            autoGenerated: true,
            ...(boundForm ? { formId: boundForm.id } : {}),
            layout: {
              blocks: [
                {
                  id: `page_${table.code}`,
                  type: 'list',
                  title: table.displayName,
                  viewId: boundView.id
                }
              ]
            }
          }
        });
        next = { ...next, menus: [...(next.menus ?? []), menu] };
      }
    }
  }
  return next;
}


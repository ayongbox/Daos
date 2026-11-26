import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { App as AntApp, Button, Card, Input, Modal, Steps, Typography } from 'antd';
import {
  AppstoreOutlined,
  CheckCircleOutlined,
  CheckOutlined,
  FileTextOutlined,
  UploadOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { FIELD_TYPE_LABELS } from '@daos/metadata';
import type {
  FieldConfig,
  FieldLogicalType,
  RelationConfig,
  SchemaApp,
  SchemaTable
} from '@daos/metadata';
import { AppIcon, IconPicker, LabeledSelect, appIconLabel, tokens } from '@daos/ui';
import {
  api,
  errorText,
  type AppSummary,
  type BusinessDomainView,
  type FieldTypeTemplate
} from './api';
import { newField, newTable } from './schemaFactory';
import { createForm } from './FormDesigner';
import { createMenu, createView } from './ViewDesigner';

const MONO = tokens.fontFamilyMono;
const CODE_RE = /^[a-z0-9_]{1,40}$/;

export type CreateSource = 'blank' | 'template' | 'import';

interface TemplateFieldDef {
  code: string;
  displayName: string;
  logicalType: FieldLogicalType;
  /** 关联字段的目标表 code，建表后统一换算为 targetTableId。 */
  relationTo?: string;
}

interface TemplateTableDef {
  code: string;
  displayName: string;
  fields: TemplateFieldDef[];
}

interface TemplateDef {
  key: string;
  name: string;
  description: string;
  tables: TemplateTableDef[];
}

/** 内置模板：字段配置运行时取字段类型模板的默认配置，模板只描述结构与字段类型。 */
const APP_TEMPLATES: TemplateDef[] = [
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

type FieldFamily = 'text' | 'num' | 'date' | 'sel' | 'mem' | 'rel' | 'calc';

const FAMILY_ORDER: FieldFamily[] = ['text', 'num', 'date', 'sel', 'mem', 'rel', 'calc'];

const FAMILY_LABEL: Record<FieldFamily, string> = {
  text: '文本',
  num: '数值',
  date: '日期',
  sel: '选择',
  mem: '人员',
  rel: '关联',
  calc: '计算'
};

/** 七族色谱只出现在模板卡字段类型拆解处，颜色统一取自令牌。 */
function familyColor(family: FieldFamily): string {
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

interface TemplateStats {
  tables: number;
  fields: number;
  typeCount: number;
  groups: { family: FieldFamily; typeCount: number }[];
}

/** 统计模板：字段数、去重后的字段类型数，以及按七族聚合的类型数。 */
function summarizeTemplate(tables: TemplateTableDef[]): TemplateStats {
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

interface ImportResult {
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
function parseImport(text: string, knownTypes: Set<string>): ImportResult {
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
function scaffoldTables(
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

function FieldLabel({ text, required }: { text: string; required?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        marginBottom: 6,
        fontSize: 13,
        fontWeight: 500,
        color: tokens.colorTextPrimary
      }}
    >
      {required ? (
        <span
          style={{
            width: 4,
            height: 4,
            borderRadius: '50%',
            background: tokens.colorError,
            flexShrink: 0
          }}
        />
      ) : null}
      {text}
    </div>
  );
}

function ErrorText({ children }: { children: string }) {
  return (
    <div
      style={{
        marginTop: 6,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        fontSize: tokens.fontSizeSm,
        color: tokens.colorErrorText
      }}
    >
      <WarningOutlined style={{ color: tokens.colorError }} />
      {children}
    </div>
  );
}

function HintText({ children }: { children: ReactNode }) {
  return (
    <div style={{ marginTop: 6, fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
      {children}
    </div>
  );
}

function ImportRow({
  tone,
  children
}: {
  tone: 'success' | 'warning' | 'error';
  children: ReactNode;
}) {
  const palette =
    tone === 'success'
      ? {
          bg: tokens.colorSuccessBg,
          text: tokens.colorSuccessText,
          icon: tokens.colorSuccess,
          top: undefined
        }
      : tone === 'warning'
        ? {
            bg: tokens.colorWarningBg,
            text: tokens.colorWarningText,
            icon: tokens.colorWarning,
            top: `1px solid ${tokens.colorWarningBorder}`
          }
        : {
            bg: tokens.colorErrorBg,
            text: tokens.colorErrorText,
            icon: tokens.colorError,
            top: undefined
          };
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 14px',
        background: palette.bg,
        color: palette.text,
        borderTop: palette.top,
        fontSize: tokens.fontSizeMd,
        lineHeight: 1.6
      }}
    >
      {tone === 'success' ? (
        <CheckCircleOutlined style={{ color: palette.icon, flexShrink: 0 }} />
      ) : (
        <WarningOutlined style={{ color: palette.icon, flexShrink: 0 }} />
      )}
      <span style={{ minWidth: 0 }}>{children}</span>
    </div>
  );
}

function ResultDivider() {
  return (
    <span
      style={{ width: 1, height: 12, background: tokens.colorBorder, flexShrink: 0, margin: '0 2px' }}
    />
  );
}

export function AppCreateWizard({
  open,
  apps,
  fieldTypes,
  onCancel,
  onCreated,
  initialStep = 0,
  initialSource = 'template'
}: {
  open: boolean;
  apps: AppSummary[];
  fieldTypes: FieldTypeTemplate[];
  onCancel: () => void;
  onCreated: (app: AppSummary) => void;
  /** 从应用设置「导入元数据」进入时直接定位到数据起点步骤。 */
  initialStep?: number;
  initialSource?: CreateSource;
}) {
  const { message } = AntApp.useApp();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [icon, setIcon] = useState('DatabaseOutlined');
  const [domain, setDomain] = useState('');
  const [domains, setDomains] = useState<BusinessDomainView[]>([]);
  const [source, setSource] = useState<CreateSource>('template');
  const [templateKey, setTemplateKey] = useState(APP_TEMPLATES[0]!.key);
  const [importText, setImportText] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [nameTouched, setNameTouched] = useState(false);
  const [codeTouched, setCodeTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep(initialStep);
    setName('');
    setCode('');
    setIcon('DatabaseOutlined');
    setDomain('');
    api
      .listBusinessDomains()
      .then((list) => setDomains(list.filter((item) => !item.deleted)))
      .catch(() => setDomains([]));
    setSource(initialSource);
    setTemplateKey(APP_TEMPLATES[0]!.key);
    setImportText('');
    setImportFileName(null);
    setImportResult(null);
    setNameTouched(false);
    setCodeTouched(false);
    setSubmitting(false);
  }, [open, initialStep, initialSource]);

  const knownTypes = useMemo(() => {
    const types = new Set<string>(Object.keys(FIELD_TYPE_LABELS));
    for (const template of fieldTypes) types.add(template.logicalType);
    return types;
  }, [fieldTypes]);

  const trimmedName = name.trim();
  const trimmedCode = code.trim();
  const nameError = trimmedName ? null : '请填写应用名';
  const codeError = !trimmedCode
    ? '请填写应用 code'
    : !CODE_RE.test(trimmedCode)
      ? /[A-Z]/.test(trimmedCode)
        ? 'code 只能包含小写字母、数字和下划线'
        : trimmedCode.length > 40
          ? 'code 最长 40 个字符'
          : 'code 只能包含小写字母、数字和下划线'
      : apps.some((app) => app.code.toLowerCase() === trimmedCode.toLowerCase())
        ? '应用编码已存在'
        : null;
  const showNameError = nameTouched && nameError !== null;
  const showCodeError = (codeTouched || trimmedCode !== '') && codeError !== null;

  const selectedTemplate =
    APP_TEMPLATES.find((template) => template.key === templateKey) ?? APP_TEMPLATES[0]!;
  const templateStats = useMemo(() => summarizeTemplate(selectedTemplate.tables), [selectedTemplate]);

  function configOf(logicalType: FieldLogicalType, tableLabel: string): FieldConfig {
    const template = fieldTypes.find((item) => item.logicalType === logicalType);
    if (!template) {
      throw new Error(`「${tableLabel}」的字段类型尚未加载：${logicalType}`);
    }
    return template.defaultConfig;
  }

  /** 按模板定义构建数据表，首字段作为标题字段。 */
  function buildTable(appId: string, def: TemplateTableDef, sortOrder: number): SchemaTable {
    const table = newTable(appId, def.code, def.displayName, sortOrder);
    for (const fieldDef of def.fields) {
      const config = configOf(fieldDef.logicalType, def.displayName);
      table.fields.push(
        newField(appId, table, fieldDef.code, fieldDef.displayName, fieldDef.logicalType, config)
      );
    }
    table.nameFieldId = table.fields[0]?.id ?? null;
    return table;
  }

  /** 建表后统一把模板里的 relationTo 换算为目标表 id 与展示字段。 */
  function buildTables(appId: string, defs: TemplateTableDef[]): SchemaTable[] {
    const tables = defs.map((def, index) => buildTable(appId, def, index));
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

  function runParse(): ImportResult {
    const result = parseImport(importText, knownTypes);
    setImportResult(result);
    return result;
  }

  function goNext() {
    if (step === 0) {
      setNameTouched(true);
      setCodeTouched(true);
      if (nameError || codeError) return;
      setStep(1);
      return;
    }
    if (step === 1) {
      if (source === 'import') {
        const result = runParse();
        if (!result.ok) return;
      }
      setStep(2);
    }
  }

  async function readFile(file: File) {
    try {
      const text = await file.text();
      setImportText(text);
      setImportFileName(file.name);
      setImportResult(null);
    } catch {
      message.error('读取文件失败，请重新选择');
    }
  }

  async function create() {
    // 从设置页可直接跳到数据起点，基本信息仍需补全后才能创建。
    if (nameError || codeError) {
      setNameTouched(true);
      setCodeTouched(true);
      setStep(0);
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.createApp({
        code: trimmedCode,
        displayName: trimmedName,
        icon,
        domain: domain || undefined
      });
      const base = await api.draft(created.id);
      let next: SchemaApp = { ...base, views: base.views ?? [], menus: base.menus ?? [] };

      if (source === 'blank') {
        next = { ...next, tables: [newTable(created.id, 'main', '数据表', 0)] };
      } else {
        const defs = source === 'template' ? selectedTemplate.tables : importResult?.tables ?? [];
        const tables = buildTables(created.id, defs);
        next = scaffoldTables({ ...next, tables }, tables, true, true);
      }

      await api.saveDraft(created.id, next);
      onCreated(created);
    } catch (cause) {
      const text = errorText(cause);
      if (text) message.error(text);
    } finally {
      setSubmitting(false);
    }
  }

  const generatedText =
    source === 'blank'
      ? '1 张空白表'
      : source === 'template'
        ? `${templateStats.tables} 张表、${templateStats.fields} 个字段`
        : importResult
          ? `${importResult.tableCount} 张表、${importResult.fieldCount} 个字段`
          : '以导入解析结果为准';
  const sourceText =
    source === 'blank'
      ? '空白开始'
      : source === 'template'
        ? `从模板（${selectedTemplate.name}）`
        : '导入元数据';

  return (
    <Modal
      title="新建应用"
      open={open}
      width={720}
      onCancel={onCancel}
      maskClosable={!submitting}
      styles={{
        body: {
          padding: '20px 28px 24px',
          maxHeight: 'calc(100vh - 240px)',
          overflowY: 'auto'
        }
      }}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button onClick={onCancel}>取消</Button>
          <div style={{ flex: 1 }} />
          {step > 0 ? <Button onClick={() => setStep(step - 1)}>上一步</Button> : null}
          {step < 2 ? (
            <Button type="primary" onClick={goNext}>
              下一步
            </Button>
          ) : (
            <Button type="primary" loading={submitting} onClick={create}>
              创建应用
            </Button>
          )}
        </div>
      }
    >
      <Steps
        size="small"
        current={step}
        style={{ marginBottom: 24 }}
        items={[{ title: '基本信息' }, { title: '数据起点' }, { title: '完成' }]}
      />

      {step === 0 ? (
        <div>
          <div style={{ marginBottom: 18 }}>
            <FieldLabel text="应用名" required />
            <Input
              value={name}
              status={showNameError ? 'error' : undefined}
              placeholder="例如：采购管理"
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setNameTouched(true)}
            />
            {showNameError ? <ErrorText>{nameError!}</ErrorText> : null}
          </div>

          <div style={{ marginBottom: 18 }}>
            <FieldLabel text="应用 code" required />
            <Input
              value={code}
              status={showCodeError ? 'error' : undefined}
              placeholder="app_example"
              spellCheck={false}
              autoComplete="off"
              style={{ fontFamily: MONO, fontSize: 13 }}
              onChange={(event) => setCode(event.target.value)}
              onBlur={() => setCodeTouched(true)}
            />
            {showCodeError ? (
              <ErrorText>{codeError!}</ErrorText>
            ) : (
              <HintText>
                格式{' '}
                <code
                  style={{
                    fontFamily: MONO,
                    fontSize: tokens.fontSizeSm,
                    background: tokens.colorFillTertiary,
                    border: `1px solid ${tokens.colorBorder}`,
                    borderRadius: tokens.radiusSm,
                    padding: '0 5px',
                    color: tokens.colorTextPrimary
                  }}
                >
                  [a-z0-9_]{'{1,40}'}
                </code>
                ，发布后不可改
              </HintText>
            )}
          </div>

          <div style={{ marginBottom: 18 }}>
            <FieldLabel text="图标" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <IconPicker value={icon} onChange={setIcon} />
              <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
                当前图标
                <span style={{ marginLeft: 4, color: tokens.colorTextPrimary, fontWeight: 500 }}>
                  {appIconLabel(icon)}
                </span>
              </span>
            </div>
          </div>

          <div>
            <LabeledSelect
              label="业务域"
              value={domain}
              width="100%"
              options={[
                { value: '', label: '未分类' },
                ...domains.map((item) => ({ value: item.code, label: item.name }))
              ]}
              onChange={(value) => setDomain(String(value))}
            />
            <HintText>用于应用中心分组展示，可在应用设置中修改</HintText>
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            {(
              [
                {
                  key: 'blank' as CreateSource,
                  title: '空白开始',
                  description: '从一张空表起步，自己设计结构',
                  icon: <FileTextOutlined />
                },
                {
                  key: 'template' as CreateSource,
                  title: '从模板开始',
                  description: '套用常用业务模板，再按需调整',
                  icon: <AppstoreOutlined />
                },
                {
                  key: 'import' as CreateSource,
                  title: '导入元数据',
                  description: '粘贴或上传元数据文件',
                  icon: <UploadOutlined />
                }
              ] as const
            ).map((item) => {
              const active = source === item.key;
              return (
                <Card
                  key={item.key}
                  size="small"
                  hoverable
                  onClick={() => setSource(item.key)}
                  style={{
                    borderColor: active ? tokens.colorPrimary : tokens.colorBorder,
                    boxShadow: active ? `0 0 0 1px ${tokens.colorPrimary}` : undefined,
                    transition: 'border-color 150ms ease-out, box-shadow 150ms ease-out'
                  }}
                  styles={{ body: { padding: 14, position: 'relative' } }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      top: 12,
                      right: 12,
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      border: `1px solid ${active ? tokens.colorPrimary : tokens.colorBorder}`,
                      background: active ? tokens.colorPrimary : tokens.colorBgContainer,
                      color: active ? tokens.colorTextInverse : 'transparent',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11
                    }}
                  >
                    <CheckOutlined />
                  </span>
                  <span
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: tokens.radiusSm,
                      background: active ? tokens.colorPrimaryBg : tokens.colorFillTertiary,
                      border: `1px solid ${active ? tokens.colorPrimaryBg : tokens.colorBorder}`,
                      color: active ? tokens.colorPrimary : tokens.colorTextSecondary,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: 10
                    }}
                  >
                    {item.icon}
                  </span>
                  <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 600, marginBottom: 4 }}>
                    {item.title}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: tokens.colorTextSecondary,
                      lineHeight: 1.5
                    }}
                  >
                    {item.description}
                  </div>
                </Card>
              );
            })}
          </div>

          {source === 'template' ? (
            <div style={{ marginTop: 20 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 10,
                  fontSize: tokens.fontSizeMd,
                  fontWeight: 600
                }}
              >
                选择模板
                <span style={{ fontSize: tokens.fontSizeSm, fontWeight: 400, color: tokens.colorTextSecondary }}>
                  按 metadata-schema-v1 生成
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
                {APP_TEMPLATES.map((template) => {
                  const active = templateKey === template.key;
                  const stats = summarizeTemplate(template.tables);
                  return (
                    <Card
                      key={template.key}
                      size="small"
                      hoverable
                      onClick={() => setTemplateKey(template.key)}
                      style={{
                        borderColor: active ? tokens.colorPrimary : tokens.colorBorder,
                        boxShadow: active ? `0 0 0 1px ${tokens.colorPrimary}` : undefined,
                        transition: 'border-color 150ms ease-out, box-shadow 150ms ease-out'
                      }}
                      styles={{ body: { padding: 14 } }}
                    >
                      <div style={{ fontSize: tokens.fontSizeMd, fontWeight: 600, marginBottom: 4 }}>
                        {template.name}
                      </div>
                      <div
                        style={{
                          fontSize: 13,
                          color: tokens.colorTextSecondary,
                          lineHeight: 1.5
                        }}
                      >
                        {template.description}
                      </div>
                      <div
                        style={{
                          marginTop: 10,
                          paddingTop: 10,
                          borderTop: `1px solid ${tokens.colorBorder}`,
                          fontSize: tokens.fontSizeSm,
                          color: tokens.colorTextSecondary
                        }}
                      >
                        含 {stats.typeCount} 个字段类型
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px', marginTop: 6 }}>
                          {stats.groups.map((group) => (
                            <span
                              key={group.family}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: tokens.fontSizeSm,
                                color: tokens.colorTextSecondary
                              }}
                            >
                              <i
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  background: familyColor(group.family),
                                  display: 'inline-block',
                                  flexShrink: 0
                                }}
                              />
                              {FAMILY_LABEL[group.family]} {group.typeCount}
                            </span>
                          ))}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          ) : null}

          {source === 'import' ? (
            <div style={{ marginTop: 20 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 10,
                  fontSize: tokens.fontSizeMd,
                  fontWeight: 600
                }}
              >
                导入元数据
                <span style={{ fontSize: tokens.fontSizeSm, fontWeight: 400, color: tokens.colorTextSecondary }}>
                  按 metadata-schema-v1 解析
                </span>
              </div>
              <FieldLabel text="粘贴元数据 JSON" />
              <Input.TextArea
                value={importText}
                spellCheck={false}
                placeholder='{"schema":"metadata-schema-v1","tables":[{"code":"purchase_orders","displayName":"采购单","fields":[{"code":"no","displayName":"单号","logicalType":"text_short"}]}]}'
                onChange={(event) => {
                  setImportText(event.target.value);
                  setImportResult(null);
                }}
                style={{
                  height: 216,
                  fontFamily: MONO,
                  fontSize: tokens.fontSizeMd,
                  lineHeight: 1.6,
                  resize: 'vertical'
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <Button icon={<UploadOutlined />} onClick={() => fileRef.current?.click()}>
                  上传 .json
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void readFile(file);
                    event.target.value = '';
                  }}
                />
                {importFileName ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontFamily: MONO,
                      fontSize: tokens.fontSizeSm,
                      color: tokens.colorTextSecondary,
                      minWidth: 0
                    }}
                  >
                    <FileTextOutlined style={{ color: tokens.colorTextTertiary }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {importFileName}
                    </span>
                  </span>
                ) : null}
                <div style={{ flex: 1 }} />
                <Button type="primary" onClick={runParse}>
                  解析校验
                </Button>
              </div>

              {importResult ? (
                <div
                  style={{
                    marginTop: 14,
                    border: `1px solid ${tokens.colorBorder}`,
                    borderRadius: tokens.radiusMd,
                    overflow: 'hidden'
                  }}
                >
                  {importResult.ok ? (
                    <>
                      <ImportRow tone="success">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          解析成功
                          <ResultDivider />
                          <span style={{ fontFamily: MONO, fontSize: 13 }}>{importResult.tableCount} 张表</span>
                          <ResultDivider />
                          <span style={{ fontFamily: MONO, fontSize: 13 }}>{importResult.fieldCount} 个字段</span>
                          <ResultDivider />
                          <span style={{ fontFamily: MONO, fontSize: 13 }}>{importResult.conflictCount} 冲突</span>
                        </span>
                      </ImportRow>
                      {importResult.warnings.map((warning, index) => (
                        <ImportRow key={`${warning}-${index}`} tone="warning">
                          {warning}
                        </ImportRow>
                      ))}
                    </>
                  ) : (
                    <ImportRow tone="error">{importResult.error ?? '解析失败'}</ImportRow>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {step === 2 ? (
        <div>
          <div
            style={{
              border: `1px solid ${tokens.colorBorder}`,
              borderRadius: tokens.radiusMd,
              overflow: 'hidden'
            }}
          >
            {[
              { key: '应用名', value: trimmedName || '未命名应用' },
              {
                key: '应用 code',
                value: (
                  <span style={{ fontFamily: MONO, fontSize: 13 }}>{trimmedCode || '—'}</span>
                )
              },
              {
                key: '图标',
                value: (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <AppIcon icon={icon} name={trimmedName} size={28} variant="neutral" />
                    {appIconLabel(icon)}
                  </span>
                )
              },
              { key: '数据起点', value: sourceText },
              { key: '将生成', value: generatedText }
            ].map((row, index, list) => (
              <div
                key={row.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 16px',
                  borderBottom: index === list.length - 1 ? undefined : `1px solid ${tokens.colorBorder}`
                }}
              >
                <span
                  style={{
                    width: 88,
                    flexShrink: 0,
                    fontSize: 13,
                    color: tokens.colorTextSecondary
                  }}
                >
                  {row.key}
                </span>
                <span
                  style={{
                    fontSize: tokens.fontSizeMd,
                    color: tokens.colorTextPrimary,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
          <Typography.Paragraph type="secondary" style={{ marginTop: 14, marginBottom: 0 }}>
            创建后进入应用工作台，可继续调整表结构；发布前会执行校验。
          </Typography.Paragraph>
        </div>
      ) : null}
    </Modal>
  );
}

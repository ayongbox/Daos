import { useEffect, useState } from 'react';
import {
  App as AntApp,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Steps,
  Typography
} from 'antd';
import type { FieldConfig, FieldLogicalType, SchemaApp, SchemaTable } from '@daos/metadata';
import { requiredRule } from '@daos/ui';
import { api, errorText, type AppSummary, type FieldTypeTemplate } from './api';
import { AppIconPicker } from './appIcons';
import { newField, newId, newTable } from './schemaFactory';
import { createForm } from './FormDesigner';
import { createMenu, createView } from './ViewDesigner';

type CreateMode = 'blank' | 'template' | 'copy';

interface TemplateFieldDef {
  code: string;
  displayName: string;
  logicalType: FieldLogicalType;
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

/** 内置模板：字段配置运行时取字段类型模板的默认配置。 */
const APP_TEMPLATES: TemplateDef[] = [
  {
    key: 'task',
    name: '任务管理',
    description: '任务列表与状态跟踪，含标题、状态、截止日期',
    tables: [
      {
        code: 'task',
        displayName: '任务',
        fields: [
          { code: 'title', displayName: '任务标题', logicalType: 'text_short' },
          { code: 'status', displayName: '状态', logicalType: 'select' },
          { code: 'due_date', displayName: '截止日期', logicalType: 'date' },
          { code: 'description', displayName: '任务描述', logicalType: 'text_long' }
        ]
      }
    ]
  },
  {
    key: 'customer',
    name: '客户管理',
    description: '客户档案与联系方式，含名称、电话、邮箱、备注',
    tables: [
      {
        code: 'customer',
        displayName: '客户',
        fields: [
          { code: 'name', displayName: '客户名称', logicalType: 'text_short' },
          { code: 'phone', displayName: '联系电话', logicalType: 'phone' },
          { code: 'email', displayName: '电子邮箱', logicalType: 'email' },
          { code: 'remark', displayName: '备注', logicalType: 'text_long' }
        ]
      }
    ]
  }
];

/** 空白应用的默认数据表：名称 + 备注。 */
const BLANK_TABLE: TemplateTableDef = {
  code: 'main',
  displayName: '数据表',
  fields: [
    { code: 'name', displayName: '名称', logicalType: 'text_short' },
    { code: 'remark', displayName: '备注', logicalType: 'text_long' }
  ]
};

interface WizardValues {
  displayName: string;
  icon?: string;
  description?: string;
  mode: CreateMode;
  templateKey?: string;
  sourceAppId?: string;
  initTable: boolean;
  defaultTableName?: string;
  initForm: boolean;
  initPage: boolean;
}

/** 深度遍历收集所有实体 id，为每个旧 id 生成新 id。 */
function collectIds(node: unknown, idMap: Map<string, string>): void {
  if (Array.isArray(node)) {
    for (const item of node) collectIds(item, idMap);
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'id' && typeof value === 'string' && value && !idMap.has(value)) {
        idMap.set(value, newId());
      } else {
        collectIds(value, idMap);
      }
    }
  }
}

/** 深度替换 id 引用：字段互引、表单/视图/菜单指向等全部随 id 映射更新。 */
function remapIds<T>(node: T, idMap: Map<string, string>): T {
  if (typeof node === 'string') return (idMap.get(node) ?? node) as T;
  if (Array.isArray(node)) return node.map((item) => remapIds(item, idMap)) as unknown as T;
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) out[key] = remapIds(value, idMap);
    return out as T;
  }
  return node;
}

/** 复制源应用的表/表单/视图/菜单并重映射全部 id，权限沿用新应用自身初始化的权限。 */
function copySchema(source: SchemaApp, newAppId: string) {
  const idMap = new Map<string, string>([[source.id, newAppId]]);
  collectIds(source.tables, idMap);
  collectIds(source.forms, idMap);
  collectIds(source.views ?? [], idMap);
  collectIds(source.menus ?? [], idMap);
  return {
    tables: remapIds(source.tables, idMap),
    forms: remapIds(source.forms, idMap),
    views: remapIds(source.views ?? [], idMap),
    menus: remapIds(source.menus ?? [], idMap)
  };
}

/** 为数据表补齐表单或列表页面（视图 + 菜单），只补缺失结构。 */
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

export function AppCreateWizard({
  open,
  apps,
  fieldTypes,
  onCancel,
  onCreated
}: {
  open: boolean;
  apps: AppSummary[];
  fieldTypes: FieldTypeTemplate[];
  onCancel: () => void;
  onCreated: (app: AppSummary) => void;
}) {
  const { message } = AntApp.useApp();
  const [form] = Form.useForm<WizardValues>();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const mode = Form.useWatch('mode', form) ?? 'blank';
  const initTable = Form.useWatch('initTable', form) ?? true;
  const sourceAppId = Form.useWatch('sourceAppId', form);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    form.resetFields();
  }, [open, form]);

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

  async function goNext() {
    try {
      if (step === 0) await form.validateFields(['displayName']);
      if (step === 1) {
        const values = form.getFieldsValue();
        if (values.mode === 'template') await form.validateFields(['templateKey']);
        if (values.mode === 'copy') await form.validateFields(['sourceAppId']);
      }
      setStep(step + 1);
    } catch {
      // 校验失败停留在当前步骤
    }
  }

  async function finish(values: WizardValues) {
    // 分步条件渲染会卸载前序步骤的 Form.Item，onFinish 参数只含当前挂载字段；
    // 基本信息/创建方式在前两步填写，需与表单存储中的全量值合并
    const all: WizardValues = { ...form.getFieldsValue(true), ...values };
    setSubmitting(true);
    try {
      const created = await api.createApp({
        displayName: all.displayName,
        description: all.description?.trim() || undefined,
        icon: all.icon
      });
      const base = await api.draft(created.id);
      let next: SchemaApp = { ...base, views: base.views ?? [], menus: base.menus ?? [] };

      if (all.mode === 'copy') {
        if (!all.sourceAppId) throw new Error('请选择要复制的应用');
        const source = await api.draft(all.sourceAppId);
        const copied = copySchema(source, created.id);
        next = {
          ...next,
          tables: copied.tables,
          forms: copied.forms,
          views: copied.views,
          menus: copied.menus
        };
      } else {
        const defs: TemplateTableDef[] =
          all.mode === 'template'
            ? APP_TEMPLATES.find((item) => item.key === all.templateKey)?.tables ?? []
            : all.initTable
              ? [{ ...BLANK_TABLE, displayName: all.defaultTableName?.trim() || BLANK_TABLE.displayName }]
              : [];
        const tables = defs.map((def, index) => buildTable(created.id, def, index));
        next = scaffoldTables({ ...next, tables }, tables, all.initForm, all.initPage);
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

  const sourceApp = apps.find((app) => app.id === sourceAppId) ?? null;

  return (
    <Modal
      title="创建应用"
      open={open}
      width={560}
      onCancel={onCancel}
      footer={
        <Space>
          <Button onClick={onCancel}>取消</Button>
          {step > 0 && <Button onClick={() => setStep(step - 1)}>上一步</Button>}
          {step < 2 && <Button type="primary" onClick={goNext}>下一步</Button>}
          {step === 2 && (
            <Button type="primary" loading={submitting} onClick={() => form.submit()}>
              创建应用
            </Button>
          )}
        </Space>
      }
    >
      <Steps
        size="small"
        current={step}
        style={{ marginBottom: 24 }}
        items={[{ title: '基本信息' }, { title: '创建方式' }, { title: '初始化' }]}
      />
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          icon: 'AppstoreOutlined',
          mode: 'blank',
          templateKey: APP_TEMPLATES[0]?.key,
          initTable: true,
          defaultTableName: BLANK_TABLE.displayName,
          initForm: true,
          initPage: true
        }}
        onFinish={finish}
      >
        {step === 0 && (
          <>
            <Form.Item name="icon" label="应用图标">
              <AppIconPicker />
            </Form.Item>
            <Form.Item name="displayName" label="应用名称" rules={[requiredRule('请输入应用名称')]}>
              <Input placeholder="客户管理" maxLength={40} />
            </Form.Item>
            <Form.Item name="description" label="描述">
              <Input.TextArea
                rows={3}
                maxLength={200}
                showCount
                placeholder="一句话说明这个应用用来做什么"
              />
            </Form.Item>
          </>
        )}

        {step === 1 && (
          <>
            <Form.Item name="mode" label="创建方式">
              <Radio.Group>
                <Space direction="vertical">
                  <Radio value="blank">空白应用 — 从零开始搭建</Radio>
                  <Radio value="template">使用模板 — 预置数据表结构快速起步</Radio>
                  <Radio value="copy">复制已有应用 — 复制所选应用的数据表、表单与页面</Radio>
                </Space>
              </Radio.Group>
            </Form.Item>
            {mode === 'template' && (
              <Form.Item name="templateKey" label="选择模板" rules={[requiredRule('请选择模板')]}>
                <Select
                  options={APP_TEMPLATES.map((item) => ({
                    value: item.key,
                    label: `${item.name} — ${item.description}`
                  }))}
                />
              </Form.Item>
            )}
            {mode === 'copy' && (
              <Form.Item name="sourceAppId" label="来源应用" rules={[requiredRule('请选择来源应用')]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="选择要复制的应用"
                  options={apps.map((app) => ({
                    value: app.id,
                    label: `${app.displayName}（${app.tableCount} 张表）`
                  }))}
                />
              </Form.Item>
            )}
          </>
        )}

        {step === 2 && (
          <>
            {mode === 'blank' && (
              <>
                <Form.Item name="initTable" valuePropName="checked">
                  <Checkbox>创建默认数据表（含名称、备注字段）</Checkbox>
                </Form.Item>
                {initTable && (
                  <Form.Item name="defaultTableName" label="数据表名称">
                    <Input placeholder="数据表" maxLength={40} />
                  </Form.Item>
                )}
                <Form.Item name="initForm" valuePropName="checked">
                  <Checkbox disabled={!initTable}>生成默认表单</Checkbox>
                </Form.Item>
                <Form.Item name="initPage" valuePropName="checked">
                  <Checkbox disabled={!initTable}>生成默认页面（列表视图 + 菜单）</Checkbox>
                </Form.Item>
              </>
            )}
            {mode === 'template' && (
              <>
                <Typography.Paragraph type="secondary">
                  将按模板创建数据表结构，并补齐所选的默认内容。
                </Typography.Paragraph>
                <Form.Item name="initForm" valuePropName="checked">
                  <Checkbox>生成默认表单</Checkbox>
                </Form.Item>
                <Form.Item name="initPage" valuePropName="checked">
                  <Checkbox>生成默认页面（列表视图 + 菜单）</Checkbox>
                </Form.Item>
              </>
            )}
            {mode === 'copy' && (
              <Typography.Paragraph type="secondary">
                {sourceApp
                  ? `将复制「${sourceApp.displayName}」的 ${sourceApp.tableCount} 张数据表及其表单、视图与页面配置，权限沿用新应用的初始化设置。`
                  : '将复制所选应用的数据表、表单、视图与页面配置。'}
              </Typography.Paragraph>
            )}
          </>
        )}
      </Form>
    </Modal>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Button, Form, Input, Select, Switch, Typography } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { DetailDrawer, requiredRule, tokens } from '@daos/ui';
import { FIELD_TYPE_LABELS, type FieldLogicalType, type RelationConfig, type SchemaApp, type SchemaField, type SchemaTable } from '@daos/metadata';
import type { FieldTypeTemplate } from '../api';
import { FIELD_FAMILY_COLOR } from '../shared/fieldFamily';

export interface FieldFormValues {
  code: string;
  displayName: string;
  logicalType: FieldLogicalType;
  required: boolean;
  unique: boolean;
  placeholder?: string;
  helpText?: string;
  formulaExpression: string;
  formulaReturnType: 'number' | 'decimal' | 'text' | 'boolean' | 'date';
  relationFieldId?: string;
  sourceFieldId?: string;
  aggregate: string;
  targetTableId?: string;
  displayFieldId?: string;
  multiple: boolean;
  onDelete: 'RESTRICT' | 'CASCADE' | 'SET_NULL';
}

export interface ModelFieldDrawerProps {
  open: boolean;
  app: SchemaApp;
  table: SchemaTable | null;
  fieldTypes: FieldTypeTemplate[];
  editingField: SchemaField | null;
  presetTargetTableId: string | null;
  onClose: () => void;
  onSubmit: (values: FieldFormValues) => void;
}

const FORMULA_RETURN_OPTIONS = [
  { value: 'number', label: '数值' },
  { value: 'decimal', label: '小数' },
  { value: 'text', label: '文本' },
  { value: 'boolean', label: '布尔' },
  { value: 'date', label: '日期' }
];

const AGGREGATE_OPTIONS = [
  { value: 'SUM', label: '求和' },
  { value: 'AVG', label: '平均值' },
  { value: 'MIN', label: '最小值' },
  { value: 'MAX', label: '最大值' },
  { value: 'COUNT', label: '记录数' }
];

const ON_DELETE_OPTIONS = [
  { value: 'RESTRICT', label: 'RESTRICT（限制）' },
  { value: 'CASCADE', label: 'CASCADE（级联）' },
  { value: 'SET_NULL', label: 'SET NULL（置空）' }
];

/**
 * 字段配置抽屉：公式 / 汇总 / 关联三类扩展配置随类型显隐；
 * 关联字段可直接配置目标表、显示字段、多选与删除规则（ERD 关系线由此生成）。
 */
export function ModelFieldDrawer(props: ModelFieldDrawerProps) {
  const { open, app, table, fieldTypes, editingField, presetTargetTableId } = props;
  const [form] = Form.useForm<FieldFormValues>();
  const [selectedLogicalType, setSelectedLogicalType] = useState<FieldLogicalType>('text_short');
  const relationFieldId = Form.useWatch('relationFieldId', form);
  const aggregate = Form.useWatch('aggregate', form);

  const businessFields = useMemo(
    () => (table ? table.fields.filter((field) => !field.system && !field.deleted) : []),
    [table]
  );

  /** 他表指向本表的关联字段：汇总来源候选。 */
  const rollupRelations = useMemo(() => {
    if (!table) return [] as { table: SchemaTable; field: SchemaField }[];
    const out: { table: SchemaTable; field: SchemaField }[] = [];
    for (const other of app.tables) {
      if (other.id === table.id) continue;
      for (const field of other.fields) {
        if (field.logicalType === 'relation' && (field.config as RelationConfig).targetTableId === table.id) {
          out.push({ table: other, field });
        }
      }
    }
    return out;
  }, [app, table]);

  const selectedRollupRelation = rollupRelations.find((entry) => entry.field.id === relationFieldId);
  const rollupSourceFields = selectedRollupRelation
    ? selectedRollupRelation.table.fields.filter((field) => !field.system && !field.deleted)
    : [];
  const watchedTargetTableId = Form.useWatch('targetTableId', form);
  const targetTable = app.tables.find((entry) => entry.id === watchedTargetTableId);

  useEffect(() => {
    if (!open) return;
    if (editingField) {
      setSelectedLogicalType(editingField.logicalType);
      const config = editingField.config;
      const relation = editingField.logicalType === 'relation' ? (config as RelationConfig) : null;
      form.setFieldsValue({
        code: editingField.code,
        displayName: editingField.displayName,
        logicalType: editingField.logicalType,
        required: editingField.constraints.required,
        unique: editingField.constraints.unique,
        placeholder: editingField.ui?.placeholder ?? '',
        helpText: editingField.ui?.helpText ?? '',
        formulaExpression: (config as { expression?: string })?.expression ?? '',
        formulaReturnType: ((config as { resultType?: string })?.resultType ?? 'number') as FieldFormValues['formulaReturnType'],
        relationFieldId: (config as { relationFieldId?: string })?.relationFieldId ?? '',
        sourceFieldId: (config as { sourceFieldId?: string })?.sourceFieldId ?? '',
        aggregate: (config as { aggregate?: string })?.aggregate ?? 'SUM',
        targetTableId: relation?.targetTableId ?? undefined,
        displayFieldId: relation?.displayFieldId ?? undefined,
        multiple: relation?.multiple ?? false,
        onDelete: relation?.onDelete ?? 'RESTRICT'
      });
    } else {
      form.resetFields();
      setSelectedLogicalType('text_short');
      if (presetTargetTableId) {
        const target = app.tables.find((entry) => entry.id === presetTargetTableId);
        form.setFieldsValue({
          logicalType: 'relation',
          targetTableId: presetTargetTableId,
          multiple: false,
          onDelete: 'RESTRICT',
          code: target ? `rel_${target.code}` : 'rel_',
          displayName: target ? target.displayName : ''
        });
        setSelectedLogicalType('relation');
      }
    }
  }, [open, editingField, presetTargetTableId, form, app.tables]);

  return (
    <DetailDrawer
      title={editingField ? '编辑字段' : '添加字段'}
      width={480}
      open={open}
      onClose={props.onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button onClick={props.onClose}>取消</Button>
          <Button type="primary" onClick={() => form.submit()}>
            确定
          </Button>
        </div>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          logicalType: 'text_short',
          required: false,
          unique: false,
          formulaExpression: '',
          formulaReturnType: 'number',
          aggregate: 'SUM',
          multiple: false,
          onDelete: 'RESTRICT'
        }}
        onFinish={props.onSubmit}
      >
        <Form.Item name="displayName" label="显示名称" rules={[requiredRule('请输入字段名称')]}>
          <Input placeholder="请输入字段名称" />
        </Form.Item>
        <Form.Item name="code" label="字段编码" rules={[requiredRule('请输入字段编码'), { pattern: /^[a-z][a-z0-9_]*$/, message: '仅小写字母、数字、下划线，字母开头' }]}>
          <Input placeholder="仅小写字母、数字、下划线" disabled={!!editingField} />
        </Form.Item>
        <Form.Item name="logicalType" label="字段类型" rules={[requiredRule('请选择字段类型')]}>
          <Select
            options={fieldTypes.map((template) => ({
              value: template.logicalType,
              label: (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: FIELD_FAMILY_COLOR[template.logicalType] ?? tokens.colorFieldFamilyCalc }} />
                  {FIELD_TYPE_LABELS[template.logicalType] ?? template.logicalType}
                </span>
              )
            }))}
            onChange={(value: FieldLogicalType) => setSelectedLogicalType(value)}
          />
        </Form.Item>

        {selectedLogicalType === 'formula' ? (
          <>
            <Form.Item name="formulaExpression" label="公式表达式" rules={[requiredRule('请输入公式表达式')]}>
              <Input.TextArea rows={3} placeholder="例如：[amount] * 1.13" />
            </Form.Item>
            <Form.Item name="formulaReturnType" label="返回类型" rules={[requiredRule('请选择返回类型')]}>
              <Select options={FORMULA_RETURN_OPTIONS} />
            </Form.Item>
          </>
        ) : null}

        {selectedLogicalType === 'rollup' ? (
          <>
            <Form.Item name="relationFieldId" label="来源关联字段" rules={[requiredRule('请选择来源关联字段')]}>
              <Select
                placeholder="选择指向来源表的关联字段"
                options={rollupRelations.map((entry) => ({
                  value: entry.field.id,
                  label: `${entry.table.displayName}.${entry.field.displayName}`
                }))}
              />
            </Form.Item>
            <Form.Item name="aggregate" label="聚合方式" rules={[requiredRule('请选择聚合方式')]}>
              <Select options={AGGREGATE_OPTIONS} />
            </Form.Item>
            {aggregate === 'COUNT' ? null : (
              <Form.Item
                name="sourceFieldId"
                label="来源字段"
                rules={[requiredRule('请选择来源字段', aggregate !== 'COUNT')]}
              >
                <Select
                  placeholder="选择来源表中的字段"
                  options={rollupSourceFields.map((field) => ({
                    value: field.id,
                    label: `${field.displayName}（${field.code}）`
                  }))}
                />
              </Form.Item>
            )}
            {selectedRollupRelation ? (
              <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
                汇总范围：`${selectedRollupRelation.table.displayName}`.${selectedRollupRelation.field.displayName}
              </Typography.Text>
            ) : null}
          </>
        ) : null}

        {selectedLogicalType === 'relation' ? (
          <>
            <Form.Item name="targetTableId" label="目标数据表" rules={[requiredRule('请选择目标数据表')]}>
              <Select
                placeholder="选择关联的目标数据表"
                options={app.tables
                  .filter((entry) => entry.id !== table?.id)
                  .map((entry) => ({ value: entry.id, label: `${entry.displayName}（${entry.code}）` }))}
              />
            </Form.Item>
            <Form.Item name="displayFieldId" label="显示字段" rules={[requiredRule('请选择显示字段')]}>
              <Select
                placeholder="选择目标表中用于展示的字段"
                options={(targetTable?.fields ?? [])
                  .filter((field) => !field.system && !field.deleted)
                  .map((field) => ({ value: field.id, label: `${field.displayName}（${field.code}）` }))}
              />
            </Form.Item>
            <Form.Item name="multiple" label="是否多选" valuePropName="checked">
              <Switch />
            </Form.Item>
            <Form.Item name="onDelete" label="删除规则" rules={[requiredRule('请选择删除规则')]}>
              <Select options={ON_DELETE_OPTIONS} />
            </Form.Item>
            <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
              <InfoCircleOutlined /> 关联字段会生成实体卡间的关系线，并在目标表「关系」页签反向可见。
            </Typography.Text>
          </>
        ) : null}

        <Form.Item name="required" label="是否必填" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item name="unique" label="是否唯一" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item name="placeholder" label="占位提示">
          <Input placeholder="请输入占位提示" />
        </Form.Item>
        <Form.Item name="helpText" label="帮助文字">
          <Input.TextArea rows={2} placeholder="请输入帮助文字" />
        </Form.Item>
      </Form>
    </DetailDrawer>
  );
}

import { useEffect } from 'react';
import { Form, Input, Select, Switch } from 'antd';
import { ModalForm, codeRules, requiredRule } from '@daos/ui';
import type { IndexDef, IndexType, RelationDef, RelationType, SchemaApp, SchemaTable } from '@daos/metadata';

export interface TableFormValues {
  code: string;
  displayName: string;
}

export interface IndexFormValues {
  code: string;
  columns: string[];
  unique: boolean;
  type: IndexType;
}

export interface RelationFormValues {
  code: string;
  name: string;
  targetTableId: string;
  sourceFieldId?: string;
  type: RelationType;
  onDelete: 'RESTRICT' | 'CASCADE' | 'SET_NULL';
}

const RELATION_TYPE_OPTIONS = [
  { value: 'MANY_TO_ONE', label: '多对一（N — 1）' },
  { value: 'ONE_TO_MANY', label: '一对多（1 — N）' },
  { value: 'MANY_TO_MANY', label: '多对多（N — N）' }
];

const ON_DELETE_OPTIONS = [
  { value: 'RESTRICT', label: 'RESTRICT（限制）' },
  { value: 'CASCADE', label: 'CASCADE（级联）' },
  { value: 'SET_NULL', label: 'SET NULL（置空）' }
];

/** 数据表 新建/重命名 弹窗。 */
export function TableModal(props: {
  open: boolean;
  editingTable: SchemaTable | null;
  onSubmit: (values: TableFormValues) => void;
  onCancel: () => void;
}) {
  const [form] = Form.useForm<TableFormValues>();
  useEffect(() => {
    if (!props.open) return;
    if (props.editingTable) {
      form.setFieldsValue({ code: props.editingTable.code, displayName: props.editingTable.displayName });
    } else {
      form.resetFields();
    }
  }, [props.open, props.editingTable, form]);
  return (
    <ModalForm
      title={props.editingTable ? '重命名数据表' : '新建数据表'}
      open={props.open}
      form={form}
      onSubmit={props.onSubmit}
      onCancel={props.onCancel}
    >
      <Form.Item name="code" label="表编码" rules={codeRules('请输入表编码')}>
        <Input placeholder="请输入表编码" disabled={!!props.editingTable} />
      </Form.Item>
      <Form.Item name="displayName" label="表名称" rules={[requiredRule('请输入表名称')]}>
        <Input placeholder="请输入表名称" />
      </Form.Item>
    </ModalForm>
  );
}

/** 索引 新建/编辑 弹窗。 */
export function IndexModal(props: {
  open: boolean;
  table: SchemaTable | null;
  editingIndex: IndexDef | null;
  onSubmit: (values: IndexFormValues) => void;
  onCancel: () => void;
}) {
  const [form] = Form.useForm<IndexFormValues>();
  const businessFields = (props.table?.fields ?? []).filter((field) => !field.system && !field.deleted);
  useEffect(() => {
    if (!props.open) return;
    if (props.editingIndex) {
      form.setFieldsValue({
        code: props.editingIndex.name,
        columns: props.editingIndex.columns,
        unique: props.editingIndex.unique,
        type: props.editingIndex.type
      });
    } else {
      form.resetFields();
    }
  }, [props.open, props.editingIndex, form]);
  return (
    <ModalForm
      title={props.editingIndex ? '编辑索引' : '添加索引'}
      open={props.open}
      form={form}
      onSubmit={props.onSubmit}
      onCancel={props.onCancel}
    >
      <Form.Item name="code" label="索引名称" rules={[requiredRule('请输入索引名称')]}>
        <Input placeholder="请输入索引名称" />
      </Form.Item>
      <Form.Item name="columns" label="索引字段" rules={[requiredRule('请选择索引字段')]}>
        <Select
          mode="multiple"
          placeholder="请选择索引字段"
          options={businessFields.map((field) => ({ value: field.code, label: `${field.displayName}（${field.code}）` }))}
        />
      </Form.Item>
      <Form.Item name="type" label="索引类型" rules={[requiredRule('请选择索引类型')]}>
        <Select options={[{ value: 'BTREE', label: 'BTREE' }, { value: 'HASH', label: 'HASH' }]} />
      </Form.Item>
      <Form.Item name="unique" label="是否唯一" valuePropName="checked" initialValue={false}>
        <Switch />
      </Form.Item>
    </ModalForm>
  );
}

/** 关联 新建弹窗（表级 RelationDef；字段级关联走字段抽屉）。 */
export function RelationModal(props: {
  open: boolean;
  app: SchemaApp;
  table: SchemaTable | null;
  onSubmit: (values: RelationFormValues) => void;
  onCancel: () => void;
}) {
  const [form] = Form.useForm<RelationFormValues>();
  useEffect(() => {
    if (!props.open) return;
    form.resetFields();
  }, [props.open, form]);
  const businessFields = (props.table?.fields ?? []).filter((field) => !field.system && !field.deleted);
  return (
    <ModalForm
      title="添加关联"
      open={props.open}
      form={form}
      onSubmit={props.onSubmit}
      onCancel={props.onCancel}
    >
      <Form.Item name="code" label="关联编码" rules={codeRules('请输入关联编码')}>
        <Input placeholder="请输入关联编码" />
      </Form.Item>
      <Form.Item name="name" label="关联名称" rules={[requiredRule('请输入关联名称')]}>
        <Input placeholder="请输入关联名称" />
      </Form.Item>
      <Form.Item name="targetTableId" label="目标数据表" rules={[requiredRule('请选择目标数据表')]}>
        <Select
          placeholder="请选择目标数据表"
          options={props.app.tables
            .filter((entry) => entry.id !== props.table?.id)
            .map((entry) => ({ value: entry.id, label: `${entry.displayName}（${entry.code}）` }))}
        />
      </Form.Item>
      <Form.Item name="sourceFieldId" label="来源字段">
        <Select
          allowClear
          placeholder="可选：绑定来源字段"
          options={businessFields.map((field) => ({ value: field.id, label: `${field.displayName}（${field.code}）` }))}
        />
      </Form.Item>
      <Form.Item name="type" label="关联类型" rules={[requiredRule('请选择关联类型')]}>
        <Select options={RELATION_TYPE_OPTIONS} />
      </Form.Item>
      <Form.Item name="onDelete" label="删除规则" initialValue="RESTRICT" rules={[requiredRule('请选择删除规则')]}>
        <Select options={ON_DELETE_OPTIONS} />
      </Form.Item>
    </ModalForm>
  );
}

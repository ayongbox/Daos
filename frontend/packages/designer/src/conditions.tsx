import type { ReactNode } from 'react';
import { Button, Input, Select, Space, Typography } from 'antd';
import dayjs from 'dayjs';
import type { ConditionOperator, FormComponent } from '@daos/metadata';
import { FormControl, type RenderNode } from '@daos/renderer';

/** 条件行的候选字段：value/label 决定字段选项，component/options 决定值控件形态。 */
export interface ConditionField {
  value: string;
  label: string;
  component?: FormComponent;
  options?: Array<{ label: string; value: string }>;
}

/** 条件行：字段 + 操作符 + 值区 + 删除按钮的统一版式。 */
export function ConditionRow({
  label,
  fields,
  fieldId,
  onFieldChange,
  operators,
  operator,
  onOperatorChange,
  onRemove,
  children
}: {
  label?: ReactNode;
  fields: ConditionField[];
  fieldId: string;
  onFieldChange: (fieldId: string) => void;
  operators: Array<{ value: ConditionOperator; label: string }>;
  operator: ConditionOperator;
  onOperatorChange: (operator: ConditionOperator) => void;
  onRemove?: () => void;
  children?: ReactNode;
}) {
  return (
    <Space wrap size={8} align="center">
      {label ? <Typography.Text strong>{label}</Typography.Text> : null}
      <Select
        style={{ width: 150 }}
        value={fieldId || undefined}
        options={fields.map((field) => ({ value: field.value, label: field.label }))}
        onChange={onFieldChange}
      />
      <Select
        style={{ width: 110 }}
        value={operator}
        options={operators}
        onChange={onOperatorChange}
      />
      {children}
      {onRemove ? (
        <Button size="small" type="text" danger onClick={onRemove}>
          删除
        </Button>
      ) : null}
    </Space>
  );
}

/** 日期类条件值的存储格式，与运行期记录值约定一致（datetime 由 ISO 字符串承载）。 */
const DATE_VALUE_FORMATS: Partial<Record<FormComponent, string>> = {
  date: 'YYYY-MM-DD',
  month: 'YYYY-MM',
  time: 'HH:mm:ss',
  date_range: 'YYYY-MM-DD'
};

function isDateValueComponent(component: FormComponent): boolean {
  return component === 'datetime' || component in DATE_VALUE_FORMATS;
}

/** 条件值（字符串）转控件值（dayjs），非法输入兜底为空。 */
function toControlValue(component: FormComponent, value: unknown): unknown {
  if (!isDateValueComponent(component)) return value ?? null;
  const parseOne = (item: unknown): unknown => {
    if (item === null || item === undefined || item === '') return null;
    const parsed = dayjs.isDayjs(item) ? item : dayjs(String(item), DATE_VALUE_FORMATS[component]);
    return parsed.isValid() ? parsed : null;
  };
  return Array.isArray(value) ? value.map(parseOne) : parseOne(value);
}

/** 控件值（dayjs）转条件值（字符串）；datetime 存 ISO，与运行期记录值格式一致。 */
function toConditionValue(component: FormComponent, value: unknown): unknown {
  if (!isDateValueComponent(component)) return value ?? null;
  const formatOne = (item: unknown): string | null => {
    if (!dayjs.isDayjs(item)) return null;
    return component === 'datetime' ? item.toISOString() : item.format(DATE_VALUE_FORMATS[component]);
  };
  return Array.isArray(value) ? value.map(formatOne) : formatOne(value);
}

/** 列表值（in/not_in）以逗号分隔文本编辑，数字自动转数值。 */
function parseListValue(text: string): unknown[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => (Number.isNaN(Number(item)) ? item : Number(item)));
}

function listText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return Array.isArray(value) ? value.join(',') : String(value);
}

/** 条件值控件：值控件映射与表单 FormControl 合一，操作符决定值域形态。 */
export function ConditionValueControl({
  field,
  operator,
  value,
  onChange
}: {
  field?: ConditionField;
  operator?: ConditionOperator;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (operator === 'empty' || operator === 'not_empty') return null;
  if (operator === 'in' || operator === 'not_in') {
    return (
      <Input
        style={{ width: 180 }}
        placeholder="多个值用逗号分隔"
        value={listText(value)}
        onChange={(event) => onChange(parseListValue(event.target.value))}
      />
    );
  }
  const component = field?.component ?? 'input';
  const node: RenderNode = {
    id: '__condition_value',
    component,
    fieldCode: null,
    label: null,
    span: 24,
    readonly: false,
    required: false,
    hidden: false,
    props: field?.options ? { options: field.options } : {},
    children: []
  };
  return (
    <div style={{ width: 180, display: 'flex', flexDirection: 'column' }}>
      <FormControl
        node={node}
        tableCode="__condition"
        value={toControlValue(component, value)}
        onChange={(next) => onChange(toConditionValue(component, next))}
      />
    </div>
  );
}

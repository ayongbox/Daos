/**
 * 表单设计器共享常量与小工具：联动选项、七族色点、画布拖放载荷。
 * 颜色全部取自 @daos/ui tokens，与 EntityCard 字段族色一致。
 */
import type { ConditionOperator, FieldLogicalType, FormComponent, FormField, FormLayout, ValueType } from '@daos/metadata';
import type { ConditionField } from '@daos/designer';
import { tokens } from '@daos/ui';

/** 新表单默认布局：24 栅格、标签在上、双列。 */
export const DEFAULT_LAYOUT: FormLayout = {
  scene: 'CREATE',
  columns: 24,
  labelPosition: 'top',
  labelWidth: 120,
  labelAlign: 'left',
  layoutMode: 'vertical',
  size: 'middle',
  gutter: 16,
  dense: false,
  width: '100%',
  maxWidth: 960,
  showSubmit: true,
  showReset: false,
  submitText: '提交',
  resetText: '重置',
  redirectAfterSubmit: null,
  subformSummary: false
};

export const LINKAGE_OPERATOR_OPTIONS: Array<{ value: ConditionOperator; label: string }> = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'empty', label: '为空' },
  { value: 'not_empty', label: '不为空' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' }
];

export const LINKAGE_ACTION_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'show', label: '显示' },
  { value: 'hide', label: '隐藏' },
  { value: 'require', label: '设为必填' },
  { value: 'optional', label: '恢复必填基线' },
  { value: 'readonly', label: '设为只读' },
  { value: 'editable', label: '恢复只读基线' },
  { value: 'set_value', label: '赋值' },
  { value: 'clear_value', label: '清空值' }
];

/** 动作 chips（设计稿：显示 / 隐藏 / 设为必填 / 设默认值）。 */
export const LINKAGE_ACTION_CHIPS: Array<{ value: string; label: string }> = [
  { value: 'show', label: '显示' },
  { value: 'hide', label: '隐藏' },
  { value: 'require', label: '设为必填' },
  { value: 'set_value', label: '设默认值' }
];

export function operatorLabel(operator: string): string {
  return LINKAGE_OPERATOR_OPTIONS.find((item) => item.value === operator)?.label ?? operator;
}

export function actionLabel(action: string): string {
  return LINKAGE_ACTION_OPTIONS.find((item) => item.value === action)?.label ?? action;
}

export function linkageValueType(field: FormField | undefined): ValueType {
  if (!field) return 'STRING';
  if (['number', 'currency', 'percent', 'progress', 'rating'].includes(field.component)) {
    return 'NUMBER';
  }
  if (field.component === 'switch') return 'BOOLEAN';
  if (field.component === 'date') return 'DATE';
  if (field.component === 'datetime') return 'DATETIME';
  return 'STRING';
}

/** 联动条件字段：值控件形态与选项随表单项配置走，交给统一值控件渲染。 */
export function linkageConditionField(field: FormField): ConditionField {
  const options = Array.isArray(field.props.options)
    ? field.props.options.filter(
        (item): item is { label: string; value: string } =>
          typeof item === 'object' && item !== null && 'label' in item && 'value' in item
      )
    : [];
  return {
    value: field.fieldId ?? '',
    label: field.label ?? field.fieldId ?? '',
    component: field.component,
    options: options.length > 0 ? options : undefined
  };
}

/** 组件七族色点（唯一彩色 = 类型族色）。 */
export function componentFamilyColor(component: FormComponent): string {
  if (['input', 'textarea', 'richtext', 'password'].includes(component)) {
    return tokens.colorFieldFamilyText;
  }
  if (['number', 'currency', 'percent', 'progress', 'rating'].includes(component)) {
    return tokens.colorFieldFamilyNumber;
  }
  if (['date', 'datetime', 'date_range', 'time', 'month'].includes(component)) {
    return tokens.colorFieldFamilyDate;
  }
  if (['select', 'multi_select', 'radio', 'checkbox', 'switch', 'cascader', 'tree_select'].includes(component)) {
    return tokens.colorFieldFamilySelect;
  }
  if (['member', 'member_multi', 'department', 'department_multi', 'role_select'].includes(component)) {
    return tokens.colorFieldFamilyMember;
  }
  if (['relation', 'rollup'].includes(component)) {
    return tokens.colorFieldFamilyRelation;
  }
  return tokens.colorFieldFamilyCalc;
}

export type FormDragPayload =
  | { kind: 'field'; fieldId: string }
  | { kind: 'component'; component: FormComponent; candidates: FieldLogicalType[] }
  | { kind: 'move'; itemId: string };

export const FORM_DRAG_MIME = 'application/x-daos-form-item';

export function parseDragPayload(raw: string | null): FormDragPayload | null {
  if (!raw) return null;
  try {
    const payload = JSON.parse(raw) as FormDragPayload;
    if (payload.kind === 'field' && typeof payload.fieldId === 'string') return payload;
    if (payload.kind === 'component' && typeof payload.component === 'string') {
      return { ...payload, candidates: Array.isArray(payload.candidates) ? payload.candidates : [] };
    }
    if (payload.kind === 'move' && typeof payload.itemId === 'string') return payload;
    return null;
  } catch {
    return null;
  }
}

/** span（24 栅格）→ 宽度百分比。 */
export function spanPercent(span: number): number {
  return Math.min(100, Math.max(100 / 24, (Math.max(1, span) / 24) * 100));
}

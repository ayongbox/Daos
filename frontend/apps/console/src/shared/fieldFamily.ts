import { tokens } from '@daos/ui';
import type { FieldLogicalType } from '@daos/metadata';

/** 七族字段色谱：唯一彩色来源，只做 8px 类型圆点，不做文字色。 */
export const FIELD_FAMILY_COLOR: Record<FieldLogicalType, string> = {
  text_short: tokens.colorFieldFamilyText,
  text_long: tokens.colorFieldFamilyText,
  rich_text: tokens.colorFieldFamilyText,
  email: tokens.colorFieldFamilyText,
  phone: tokens.colorFieldFamilyText,
  url: tokens.colorFieldFamilyText,
  number: tokens.colorFieldFamilyNumber,
  decimal: tokens.colorFieldFamilyNumber,
  rating: tokens.colorFieldFamilyNumber,
  progress: tokens.colorFieldFamilyNumber,
  date: tokens.colorFieldFamilyDate,
  datetime: tokens.colorFieldFamilyDate,
  select: tokens.colorFieldFamilySelect,
  multi_select: tokens.colorFieldFamilySelect,
  boolean: tokens.colorFieldFamilySelect,
  member: tokens.colorFieldFamilyMember,
  member_multi: tokens.colorFieldFamilyMember,
  department: tokens.colorFieldFamilyMember,
  department_multi: tokens.colorFieldFamilyMember,
  relation: tokens.colorFieldFamilyRelation,
  rollup: tokens.colorFieldFamilyRelation,
  formula: tokens.colorFieldFamilyCalc,
  auto_number: tokens.colorFieldFamilyCalc,
  attachment: tokens.colorFieldFamilyCalc,
  location: tokens.colorFieldFamilyCalc,
  barcode: tokens.colorFieldFamilyCalc
};

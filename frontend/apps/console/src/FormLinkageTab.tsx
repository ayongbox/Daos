/**
 * 表单设计器 · 联动页签（设计稿屏2 右栏「联动」）：
 * 规则卡 = 条件组（AND/OR + 多条件行）+ 动作 chips（显示/隐藏/设为必填/设默认值）
 * + 规则句子 + 提示；取代旧的联动 Modal。
 */
import { Button, Empty, Input, Segmented, Select, Switch, Tooltip } from 'antd';
import { DeleteOutlined, PlusOutlined, ThunderboltOutlined, WarningOutlined } from '@ant-design/icons';
import type { FormField, LinkageRule, SchemaForm } from '@daos/metadata';
import { ConditionRow, ConditionValueControl, PanelField } from '@daos/designer';
import { tokens } from '@daos/ui';
import {
  actionLabel,
  LINKAGE_ACTION_CHIPS,
  LINKAGE_OPERATOR_OPTIONS,
  linkageConditionField,
  linkageValueType,
  operatorLabel
} from './formShared';

interface FormLinkageTabProps {
  form: SchemaForm;
  fields: FormField[];
  patchForm: (update: (current: SchemaForm) => SchemaForm) => void;
}

export function FormLinkageTab({ form, fields, patchForm }: FormLinkageTabProps) {
  const conditionFields = fields.map(linkageConditionField);
  const fieldByFieldId = new Map(fields.map((field) => [field.fieldId ?? '', field]));

  function patchRule(ruleId: string, update: (rule: LinkageRule) => LinkageRule) {
    patchForm((current) => ({
      ...current,
      linkages: current.linkages.map((rule) => (rule.id === ruleId ? update(rule) : rule))
    }));
  }

  function patchCondition(rule: LinkageRule, index: number, update: (cond: LinkageRule['when'][number]) => LinkageRule['when'][number]) {
    patchRule(rule.id, (current) => ({
      ...current,
      when: current.when.map((cond, condIndex) => (condIndex === index ? update(cond) : cond))
    }));
  }

  function addCondition(rule: LinkageRule) {
    patchRule(rule.id, (current) => ({
      ...current,
      when: [
        ...current.when,
        {
          fieldId: fields[0]?.fieldId ?? '',
          operator: 'eq',
          value: null,
          valueFieldId: null,
          valueType: linkageValueType(fields[0])
        }
      ]
    }));
  }

  function removeCondition(rule: LinkageRule, index: number) {
    patchRule(rule.id, (current) => ({ ...current, when: current.when.filter((_, condIndex) => condIndex !== index) }));
  }

  function addRule() {
    patchForm((current) => ({
      ...current,
      linkages: [
        ...current.linkages,
        {
          id: `lr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
          name: `规则 ${current.linkages.length + 1}`,
          priority: current.linkages.length + 1,
          enabled: true,
          scenes: [],
          logic: 'AND',
          when: [
            {
              fieldId: fields[0]?.fieldId ?? '',
              operator: 'eq',
              value: null,
              valueFieldId: null,
              valueType: linkageValueType(fields[0])
            }
          ],
          then: [
            {
              fieldId: fields[0]?.fieldId ?? '',
              targetFieldIds: [fields[0]?.fieldId ?? ''],
              action: 'show',
              value: null,
              expression: null
            }
          ],
          otherwise: []
        }
      ]
    }));
  }

  function removeRule(ruleId: string) {
    patchForm((current) => ({ ...current, linkages: current.linkages.filter((rule) => rule.id !== ruleId) }));
  }

  if (fields.length === 0) {
    return <Empty description="画布上还没有绑定字段，先添加字段再配置联动" style={{ marginTop: 32 }} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontSize: 12, color: tokens.colorTextSecondary, lineHeight: 1.6 }}>
        联动在表单运行时求值：条件满足执行「动作」，否则回到字段基线（元数据必填 / 只读）。
      </div>

      {form.linkages.length === 0 ? (
        <Empty description="还没有联动规则" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : null}

      {form.linkages.map((rule) => {
        const action = rule.then[0] ?? {
          fieldId: fields[0]?.fieldId ?? '',
          targetFieldIds: [],
          action: 'show',
          value: null,
          expression: null
        };
        const targetField = fieldByFieldId.get(action.targetFieldIds[0] ?? action.fieldId ?? '');
        return (
          <div
            key={rule.id}
            style={{
              border: `1px solid ${tokens.colorBorder}`,
              borderRadius: tokens.radiusSm,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            {/* 规则头 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ThunderboltOutlined style={{ color: tokens.colorFieldFamilySelect }} />
              <Input
                value={rule.name ?? ''}
                onChange={(event) => patchRule(rule.id, (current) => ({ ...current, name: event.target.value }))}
                variant="borderless"
                style={{ width: 120, fontWeight: 500, padding: 0 }}
              />
              <Tooltip title={rule.enabled ? '已启用' : '已停用'}>
                <Switch
                  size="small"
                  checked={rule.enabled}
                  onChange={(checked) => patchRule(rule.id, (current) => ({ ...current, enabled: checked }))}
                />
              </Tooltip>
              <Button
                type="text"
                size="small"
                icon={<DeleteOutlined />}
                style={{ marginLeft: 'auto', color: tokens.colorTextTertiary }}
                onClick={() => removeRule(rule.id)}
              />
            </div>

            {/* 条件组 */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: tokens.colorTextSecondary }}>
                  条件组 <code style={{ fontFamily: tokens.fontFamilyMono, fontWeight: 400 }}>when[]</code>
                </span>
                <Segmented
                  size="small"
                  value={rule.logic}
                  options={[
                    { label: 'AND', value: 'AND' },
                    { label: 'OR', value: 'OR' }
                  ]}
                  onChange={(value) => patchRule(rule.id, (current) => ({ ...current, logic: value as 'AND' | 'OR' }))}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {rule.when.map((cond, index) => (
                  <div key={`${rule.id}-when-${index}`} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <ConditionRow
                      label={index === 0 ? '当' : '且'}
                      fields={conditionFields}
                      fieldId={cond.fieldId}
                      onFieldChange={(nextFieldId) => {
                        patchCondition(rule, index, (current) => ({
                          ...current,
                          fieldId: nextFieldId,
                          valueType: linkageValueType(fieldByFieldId.get(nextFieldId)),
                          value: null
                        }));
                      }}
                      operators={LINKAGE_OPERATOR_OPTIONS}
                      operator={cond.operator}
                      onOperatorChange={(nextOperator) =>
                        patchCondition(rule, index, (current) => ({ ...current, operator: nextOperator }))
                      }
                    >
                      <ConditionValueControl
                        field={conditionFields.find((item) => item.value === cond.fieldId)}
                        operator={cond.operator}
                        value={cond.value ?? null}
                        onChange={(value) => patchCondition(rule, index, (current) => ({ ...current, value }))}
                      />
                    </ConditionRow>
                    {rule.when.length > 1 ? (
                      <Button
                        type="text"
                        size="small"
                        icon={<DeleteOutlined />}
                        style={{ color: tokens.colorTextTertiary, flex: 'none' }}
                        onClick={() => removeCondition(rule, index)}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
              <Button
                block
                size="small"
                icon={<PlusOutlined />}
                style={{ height: 28, fontSize: 12, borderRadius: tokens.radiusSm }}
                onClick={() => addCondition(rule)}
              >
                添加条件
              </Button>
            </div>

            {/* 动作 */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>则</span>
                <Select
                  size="small"
                  style={{ width: 160 }}
                  value={action.targetFieldIds[0] ?? action.fieldId ?? undefined}
                  options={fields.map((field) => ({ label: field.label ?? field.fieldId ?? '', value: field.fieldId ?? '' }))}
                  onChange={(value) =>
                    patchRule(rule.id, (current) => ({
                      ...current,
                      then: [
                        {
                          ...action,
                          fieldId: value,
                          targetFieldIds: [value],
                          value: null
                        },
                        ...current.then.slice(1)
                      ]
                    }))
                  }
                />
                <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>执行</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {LINKAGE_ACTION_CHIPS.map((chip) => {
                  const active = action.action === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      onClick={() =>
                        patchRule(rule.id, (current) => ({
                          ...current,
                          then: [{ ...action, action: chip.value as LinkageRule['then'][number]['action'] }, ...current.then.slice(1)]
                        }))
                      }
                      style={{
                        height: 28,
                        padding: '0 12px',
                        borderRadius: 14,
                        fontSize: 13,
                        border: `1px solid ${active ? tokens.colorPrimary : tokens.colorBorder}`,
                        background: active ? tokens.colorPrimaryBg : tokens.colorBgContainer,
                        color: active ? tokens.colorPrimary : tokens.colorTextSecondary
                      }}
                    >
                      {chip.label}
                    </button>
                  );
                })}
                {!LINKAGE_ACTION_CHIPS.some((chip) => chip.value === action.action) ? (
                  <span
                    style={{
                      height: 28,
                      lineHeight: '28px',
                      padding: '0 12px',
                      borderRadius: 14,
                      fontSize: 13,
                      border: `1px solid ${tokens.colorPrimary}`,
                      background: tokens.colorPrimaryBg,
                      color: tokens.colorPrimary
                    }}
                  >
                    {actionLabel(action.action)}
                  </span>
                ) : null}
              </div>
              {action.action === 'set_value' ? (
                <div style={{ marginTop: 8 }}>
                  <PanelField label="赋值">
                    <ConditionValueControl
                      field={targetField ? linkageConditionField(targetField) : undefined}
                      operator="eq"
                      value={action.value ?? null}
                      onChange={(value) =>
                        patchRule(rule.id, (current) => ({
                          ...current,
                          then: [{ ...action, value }, ...current.then.slice(1)]
                        }))
                      }
                    />
                  </PanelField>
                </div>
              ) : null}
            </div>

            {/* 规则句子 */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: tokens.radiusSm,
                border: `1px solid ${tokens.colorBorder}`,
                background: tokens.colorFillTertiary,
                fontSize: 13,
                color: tokens.colorTextPrimary,
                lineHeight: 1.6
              }}
            >
              <code style={{ fontFamily: tokens.fontFamilyMono, fontSize: 12, color: tokens.colorTextSecondary }}>
                when{' '}
                {rule.when
                  .map((cond) => {
                    const source = fieldByFieldId.get(cond.fieldId)?.label ?? cond.fieldId;
                    return `${source} ${operatorLabel(cond.operator)}${cond.value != null ? ` = ${String(cond.value)}` : ''}`;
                  })
                  .join(rule.logic === 'OR' ? ' 或 ' : ' 且 ')}
              </code>
              <span style={{ color: tokens.colorPrimary, fontWeight: 600 }}>{` → ${actionLabel(action.action)}`}</span>
              「{targetField?.label ?? action.targetFieldIds[0] ?? '未选择字段'}」
            </div>
          </div>
        );
      })}

      <Button type="dashed" icon={<PlusOutlined />} onClick={addRule}>
        添加联动规则
      </Button>

      <div
        style={{
          display: 'flex',
          gap: 8,
          padding: '8px 10px',
          borderRadius: tokens.radiusSm,
          border: `1px solid ${tokens.colorWarningBorder}`,
          background: tokens.colorWarningBg,
          fontSize: 12,
          color: tokens.colorTextSecondary,
          lineHeight: 1.6
        }}
      >
        <WarningOutlined style={{ color: tokens.colorWarning, flex: 'none', marginTop: 3 }} />
        联动动作只覆盖表单层表现：必填与只读的元数据基线不会被放宽。
      </div>
    </div>
  );
}

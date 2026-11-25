/**
 * 表单设计器 · 属性检查器（设计稿屏2 右栏）：
 * 头部（名称 + 编码 + 类型摘要）+ 页签 属性 / 校验 / 联动；属性随组件族分组，
 * 校验页签写入表单级 ValidationRule（UI 级提示），联动页签承载规则编辑。
 */
import { InfoCircleOutlined } from '@ant-design/icons';
import {
  PanelField,
  PanelInput,
  PanelNumber,
  PanelSelect,
  PanelSection,
  SwitchRow
} from '@daos/designer';
import type {
  FieldLogicalType,
  FormField,
  SchemaForm,
  SchemaTable,
  ValidationRule
} from '@daos/metadata';
import { FIELD_TYPE_LABELS } from '@daos/metadata';
import { componentLabel } from '@daos/renderer';
import { tokens } from '@daos/ui';
import { FIELD_FAMILY_COLOR } from './EntityCard';
import { FormLinkageTab } from './FormLinkageTab';
import { DEFAULT_LAYOUT, spanPercent } from './formShared';

export type FormInspectorTab = 'props' | 'validation' | 'linkage';

const NUMERIC_COMPONENTS = ['number', 'currency', 'percent', 'rating', 'progress'];
const TEXT_COMPONENTS = ['input', 'textarea', 'password'];
const SELECT_COMPONENTS = ['select', 'multi_select', 'radio', 'checkbox'];
const DATE_COMPONENTS = ['date', 'datetime'];
const MEMBER_COMPONENTS = ['member', 'member_multi', 'department', 'department_multi'];

function ReadonlyBox({ children, mono = false }: { children: React.ReactNode; mono?: boolean }) {
  return (
    <div
      style={{
        minHeight: 32,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '0 10px',
        borderRadius: tokens.radiusSm,
        border: `1px solid ${tokens.colorBorder}`,
        background: tokens.colorFillTertiary,
        fontSize: 12,
        color: tokens.colorTextSecondary,
        fontFamily: mono ? tokens.fontFamilyMono : undefined
      }}
    >
      {children}
    </div>
  );
}

function FamilyDot({ type }: { type: FieldLogicalType }) {
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: FIELD_FAMILY_COLOR[type] ?? tokens.colorFieldFamilyCalc,
        flex: 'none'
      }}
    />
  );
}

function ruleId(): string {
  return `vr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function FormInspector({
  form,
  table,
  tables,
  selectedField,
  tab,
  onTabChange,
  patchForm,
  patchField
}: {
  form: SchemaForm;
  table: SchemaTable | null;
  tables: SchemaTable[];
  selectedField: FormField | null;
  tab: FormInspectorTab;
  onTabChange: (tab: FormInspectorTab) => void;
  patchForm: (update: (current: SchemaForm) => SchemaForm) => void;
  patchField: (fieldItemId: string, update: (current: FormField) => FormField) => void;
}) {
  const bound =
    selectedField && table && selectedField.fieldId
      ? table.fields.find((item) => item.id === selectedField.fieldId) ?? null
      : null;
  const metadataRequired = bound?.constraints.required ?? false;
  const required = metadataRequired || Boolean(selectedField?.requiredOverride);

  const linkageFields = form.fields.filter((item) => item.fieldId && item.component !== 'subform');

  // 校验规则：范围（数值）或长度（文本），按字段定位，表单层只做 UI 级提示。
  const ruleType: ValidationRule['type'] | null = selectedField
    ? NUMERIC_COMPONENTS.includes(selectedField.component)
      ? 'range'
      : TEXT_COMPONENTS.includes(selectedField.component)
        ? 'length'
        : null
    : null;
  const fieldKey = selectedField ? selectedField.fieldId ?? selectedField.id : '';
  const fieldRule =
    ruleType && fieldKey
      ? form.rules.find((item) => item.type === ruleType && item.targetFieldIds.includes(fieldKey)) ?? null
      : null;
  const ruleMin = (fieldRule?.params as { min?: number | null } | undefined)?.min ?? null;
  const ruleMax = (fieldRule?.params as { max?: number | null } | undefined)?.max ?? null;

  function upsertFieldRule(min: number | null, max: number | null, message: string | null) {
    if (!ruleType || !fieldKey) return;
    patchForm((current) => {
      const others = current.rules.filter(
        (item) => !(item.type === ruleType && item.targetFieldIds.includes(fieldKey))
      );
      if (min == null && max == null && !message) {
        return { ...current, rules: others };
      }
      const next: ValidationRule = {
        id: fieldRule?.id ?? ruleId(),
        name: fieldRule?.name ?? (ruleType === 'range' ? '数值范围校验' : '文本长度校验'),
        targetFieldIds: [fieldKey],
        type: ruleType,
        params: {
          ...(min != null ? { min } : {}),
          ...(max != null ? { max } : {})
        },
        message: message ?? null,
        level: 'ERROR',
        trigger: 'BLUR',
        scenes: [],
        enabled: true
      };
      return { ...current, rules: [...others, next] };
    });
  }

  const update = (patch: Partial<FormField>) => {
    if (!selectedField) return;
    patchField(selectedField.id, (current) => ({ ...current, ...patch }));
  };

  const updateProp = (key: string, value: unknown) => {
    if (!selectedField) return;
    patchField(selectedField.id, (current) => ({ ...current, props: { ...current.props, [key]: value } }));
  };

  const boundOptions = bound
    ? ((bound.config as { options?: Array<{ label: string; code: string }> }).options ?? []).map((option) => ({
        label: option.label,
        value: option.code
      }))
    : [];
  const relationTarget = bound
    ? tables.find((item) => item.id === (bound.config as { targetTableId?: string }).targetTableId) ?? null
    : null;
  const displayFieldId = bound ? (bound.config as { displayFieldId?: string }).displayFieldId ?? null : null;
  const displayField = relationTarget && displayFieldId
    ? relationTarget.fields.find((item) => item.id === displayFieldId) ?? null
    : null;

  return (
    <div
      style={{
        width: 300,
        flex: 'none',
        background: tokens.colorBgContainer,
        border: `1px solid ${tokens.colorBorder}`,
        borderRadius: tokens.radiusMd,
        boxShadow: tokens.shadowSecondary,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0
      }}
    >
      {/* 头部 */}
      <div style={{ flex: 'none', padding: '12px 16px 10px', borderBottom: `1px solid ${tokens.colorBorder}` }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedField ? selectedField.label ?? '未命名字段' : form.displayName}
          </span>
          <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: 12, color: tokens.colorTextSecondary, flex: 'none' }}>
            {selectedField ? bound?.code ?? selectedField.component : form.code}
          </span>
        </div>
        <div style={{ fontSize: 12, color: tokens.colorTextSecondary, marginTop: 2 }}>
          {selectedField
            ? `${bound?.logicalType ?? componentLabel(selectedField.component)} · ${required ? '必填 · ' : ''}宽度 ${Math.round(spanPercent(selectedField.span))}%`
            : `绑定 ${table ? `${table.displayName} · ${table.code}` : '—'}`}
        </div>
      </div>

      {/* 页签（设计稿下划线 tabs） */}
      <div
        style={{
          flex: 'none',
          height: 36,
          display: 'flex',
          gap: 2,
          padding: '0 12px',
          borderBottom: `1px solid ${tokens.colorBorder}`
        }}
      >
        {([
          { label: '属性', value: 'props' },
          { label: '校验', value: 'validation' },
          { label: '联动', value: 'linkage' }
        ] as const).map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => onTabChange(item.value)}
            style={{
              position: 'relative',
              padding: '0 12px',
              fontSize: 13,
              fontWeight: tab === item.value ? 500 : 400,
              color: tab === item.value ? tokens.colorPrimary : tokens.colorTextSecondary,
              transition: 'all 0.15s ease-out'
            }}
          >
            {item.label}
            {tab === item.value ? (
              <span
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: -1,
                  height: 2,
                  background: tokens.colorPrimary
                }}
              />
            ) : null}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '12px 16px 24px' }}>
        {/* ───────── 属性 ───────── */}
        {tab === 'props' ? (
          !selectedField ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <PanelInput
                label="表单名称"
                value={form.displayName}
                onChange={(value) => patchForm((current) => ({ ...current, displayName: value }))}
              />
              <PanelField label="绑定数据表">
                <ReadonlyBox>{table ? `${table.displayName} · ${table.code}` : '—'}</ReadonlyBox>
              </PanelField>
              <PanelInput
                label="提交按钮文案"
                value={form.scenes.CREATE?.submitText ?? '提交'}
                onChange={(value) =>
                  patchForm((current) => ({
                    ...current,
                    scenes: {
                      ...current.scenes,
                      CREATE: { ...(current.scenes.CREATE ?? DEFAULT_LAYOUT), submitText: value }
                    }
                  }))
                }
              />
              <SwitchRow
                label="显示重置按钮"
                checked={Boolean(form.scenes.CREATE?.showReset)}
                onChange={(checked) =>
                  patchForm((current) => ({
                    ...current,
                    scenes: {
                      ...current.scenes,
                      CREATE: { ...(current.scenes.CREATE ?? DEFAULT_LAYOUT), showReset: checked }
                    }
                  }))
                }
              />
              <div style={{ fontSize: 12, color: tokens.colorTextTertiary, lineHeight: 1.6 }}>
                点击画布中的字段编辑属性；拖动字段调整顺序。
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <PanelInput label="标签" value={selectedField.label} onChange={(value) => update({ label: value })} />
                <PanelField label="绑定字段">
                  <ReadonlyBox mono>{bound?.code ?? '未绑定'}</ReadonlyBox>
                </PanelField>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <PanelField label="数据类型">
                  <ReadonlyBox>
                    <FamilyDot type={bound?.logicalType ?? 'text_short'} />
                    {bound ? FIELD_TYPE_LABELS[bound.logicalType] : componentLabel(selectedField.component)}
                  </ReadonlyBox>
                </PanelField>
                <PanelSelect
                  label="宽度"
                  value={selectedField.span}
                  options={[
                    { label: '100%', value: 24 },
                    { label: '50%', value: 12 },
                    { label: '33%', value: 8 }
                  ]}
                  onChange={(value) => update({ span: value })}
                />
              </div>

              {selectedField.component === 'subform' ? (
                <>
                  <PanelField label="子表">
                    <ReadonlyBox mono>
                      {tables.find((item) => item.id === selectedField.subformTableId)?.code ?? '—'}
                    </ReadonlyBox>
                  </PanelField>
                  <PanelField label="子字段">
                    <ReadonlyBox>
                      {selectedField.subformFields.length > 0
                        ? selectedField.subformFields.map((item) => item.label ?? item.fieldId).join(' / ')
                        : '—'}
                    </ReadonlyBox>
                  </PanelField>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <PanelNumber label="行数下限" value={selectedField.minRows} min={0} onChange={(value) => update({ minRows: value ?? 0 })} />
                    <PanelNumber label="行数上限" value={selectedField.maxRows} min={1} onChange={(value) => update({ maxRows: value ?? 200 })} />
                  </div>
                  <SwitchRow label="允许新增行" checked={selectedField.allowAdd} onChange={(checked) => update({ allowAdd: checked })} />
                  <SwitchRow label="允许删除行" checked={selectedField.allowDelete} onChange={(checked) => update({ allowDelete: checked })} />
                  <SwitchRow label="显示行号" checked={selectedField.showRowNumber} onChange={(checked) => update({ showRowNumber: checked })} />
                </>
              ) : (
                <>
                  <PanelInput
                    label="占位符"
                    value={selectedField.placeholder}
                    placeholder="控件内提示文字"
                    onChange={(value) => update({ placeholder: value })}
                  />
                  <PanelInput
                    label="帮助文字"
                    rows={2}
                    value={selectedField.helpText}
                    placeholder="控件下方的说明"
                    onChange={(value) => update({ helpText: value })}
                  />
                </>
              )}

              {NUMERIC_COMPONENTS.includes(selectedField.component) ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <PanelSelect
                      label="精度"
                      value={(selectedField.props.precision as number | undefined) ?? 2}
                      options={[0, 1, 2, 3, 4].map((digit) => ({ label: `${digit} 位小数`, value: digit }))}
                      onChange={(value) => updateProp('precision', value)}
                    />
                    <PanelSelect
                      label="对齐"
                      value={(selectedField.props.align as string | undefined) ?? 'right'}
                      options={[
                        { label: '左对齐', value: 'left' },
                        { label: '右对齐', value: 'right' }
                      ]}
                      onChange={(value) => updateProp('align', value)}
                    />
                  </div>
                  <SwitchRow
                    label="千分位"
                    checked={Boolean(selectedField.props.thousandSeparator)}
                    onChange={(checked) => updateProp('thousandSeparator', checked)}
                  />
                </>
              ) : null}

              {SELECT_COMPONENTS.includes(selectedField.component) ? (
                <>
                  <PanelField label="选项">
                    <ReadonlyBox>
                      {boundOptions.length > 0 ? boundOptions.map((option) => option.label).join(' / ') : '在数据表字段中维护选项'}
                    </ReadonlyBox>
                  </PanelField>
                  <PanelSelect
                    label="默认值"
                    value={(selectedField.defaultValue as string | null) ?? null}
                    options={boundOptions}
                    placeholder="不设默认值"
                    onChange={(value) => update({ defaultValue: value })}
                  />
                  <SwitchRow
                    label="可搜索"
                    checked={Boolean(selectedField.props.searchable)}
                    onChange={(checked) => updateProp('searchable', checked)}
                  />
                </>
              ) : null}

              {DATE_COMPONENTS.includes(selectedField.component) ? (
                <SwitchRow
                  label="默认今天"
                  checked={Boolean(selectedField.props.defaultToday)}
                  onChange={(checked) => updateProp('defaultToday', checked)}
                />
              ) : null}

              {MEMBER_COMPONENTS.includes(selectedField.component) ? (
                <SwitchRow
                  label="单选"
                  checked={Boolean(selectedField.props.single)}
                  onChange={(checked) => updateProp('single', checked)}
                />
              ) : null}

              {selectedField.component === 'relation' ? (
                <PanelField label="显示字段">
                  <ReadonlyBox mono>{displayField?.code ?? '—'}</ReadonlyBox>
                </PanelField>
              ) : null}

              {bound && bound.logicalType === 'auto_number' ? (
                <PanelField label="编号格式">
                  <ReadonlyBox mono>{(bound.config as { format?: string }).format ?? '—'}</ReadonlyBox>
                </PanelField>
              ) : null}

              {selectedField.component !== 'subform' ? (
                <SwitchRow
                  label="必填"
                  checked={required}
                  disabled={metadataRequired}
                  onChange={(checked) => update({ requiredOverride: checked ? true : null })}
                />
              ) : null}
              <SwitchRow
                label="只读"
                checked={selectedField.readonly}
                onChange={(checked) => update({ readonly: checked })}
              />
            </div>
          )
        ) : null}

        {/* ───────── 校验 ───────── */}
        {tab === 'validation' ? (
          !selectedField ? (
            <div style={{ fontSize: 12, color: tokens.colorTextTertiary, lineHeight: 1.6, paddingTop: 8 }}>
              选中画布中的字段后，在这里追加表单级校验提示。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {ruleType ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <PanelNumber
                      label={ruleType === 'range' ? '最小值' : '最小长度'}
                      value={ruleMin}
                      onChange={(value) => upsertFieldRule(value, ruleMax, fieldRule?.message ?? null)}
                    />
                    <PanelNumber
                      label={ruleType === 'range' ? '最大值' : '最大长度'}
                      value={ruleMax}
                      onChange={(value) => upsertFieldRule(ruleMin, value, fieldRule?.message ?? null)}
                    />
                  </div>
                  <PanelInput
                    label="错误提示"
                    value={fieldRule?.message}
                    placeholder="不填时使用默认提示"
                    onChange={(value) => upsertFieldRule(ruleMin, ruleMax, value)}
                  />
                </>
              ) : (
                <div style={{ fontSize: 12, color: tokens.colorTextTertiary, lineHeight: 1.6 }}>
                  「{componentLabel(selectedField.component)}」的取值约束由元数据决定，表单层不追加范围 / 长度校验。
                </div>
              )}
              <SwitchRow
                label="必填"
                checked={required}
                disabled={metadataRequired}
                onChange={(checked) => patchField(selectedField.id, (current) => ({ ...current, requiredOverride: checked ? true : null }))}
              />
              <PanelSection title="约束来源">
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: tokens.radiusSm,
                    border: `1px solid ${tokens.colorPrimaryBorder}`,
                    background: tokens.colorPrimaryBg,
                    fontSize: 12,
                    color: tokens.colorPrimaryActive,
                    lineHeight: 1.6
                  }}
                >
                  <InfoCircleOutlined style={{ marginTop: 3, flex: 'none' }} />
                  <span>
                    校验沿用元数据 <code style={{ fontFamily: tokens.fontFamilyMono }}>constraints</code>，表单层可追加 UI 级提示。
                  </span>
                </div>
              </PanelSection>
            </div>
          )
        ) : null}

        {/* ───────── 联动 ───────── */}
        {tab === 'linkage' ? <FormLinkageTab form={form} fields={linkageFields} patchForm={patchForm} /> : null}
      </div>
    </div>
  );
}

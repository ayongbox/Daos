/**
 * 表单设计器 · 画布（设计稿屏2 中栏）：
 * 暗色画布 + 亮画板（640），字段块所见即所得；拖放落点线、选中描边 + 四角手柄、
 * 联动 linktag、HUD；预览模式渲染表单运行态。
 */
import { useRef, useState } from 'react';
import { Button, DatePicker, Input, InputNumber, Rate, Select, Switch } from 'antd';
import {
  CalendarOutlined,
  DeleteOutlined,
  DownOutlined,
  EyeOutlined,
  FormOutlined,
  LockOutlined,
  PaperClipOutlined,
  PlusOutlined,
  TableOutlined,
  ThunderboltOutlined
} from '@ant-design/icons';
import type { FormField, SchemaField, SchemaForm, SchemaTable } from '@daos/metadata';
import { tokens } from '@daos/ui';
import {
  actionLabel,
  componentFamilyColor,
  FORM_DRAG_MIME,
  operatorLabel,
  parseDragPayload,
  spanPercent,
  type FormDragPayload
} from './formShared';

interface FormCanvasProps {
  form: SchemaForm;
  table: SchemaTable | null;
  tables: SchemaTable[];
  selectedFieldId: string | null;
  preview: boolean;
  zoom: number;
  onSelectField: (id: string | null) => void;
  onDropPayload: (payload: FormDragPayload, index: number) => void;
  onMoveField: (itemId: string, toIndex: number) => void;
  onRemoveField: (itemId: string) => void;
}

const SAMPLE_TEXT: Record<string, string> = {
  input: '示例文本',
  select: '选项一',
  date: '2026-03-18',
  datetime: '2026-03-18 10:30',
  relation: '已关联 1 条记录',
  auto_number: 'PO-2026-0001'
};

function boundOf(field: FormField, table: SchemaTable | null): SchemaField | null {
  if (!table || !field.fieldId) return null;
  return table.fields.find((item) => item.id === field.fieldId) ?? null;
}

/** 字段块里的控件静态预览（设计稿 .ctl 体系）。 */
function ControlMock({ field, bound }: { field: FormField; bound: SchemaField | null }) {
  const base: React.CSSProperties = {
    minHeight: 36,
    border: `1px solid ${tokens.colorBorder}`,
    borderRadius: tokens.radiusSm,
    background: tokens.colorBgContainer,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '0 12px',
    fontSize: 14,
    color: tokens.colorTextPrimary,
    lineHeight: 1.55
  };
  const tailIcon: React.CSSProperties = { marginLeft: 'auto', color: tokens.colorTextTertiary, fontSize: 10, flex: 'none' };
  if (['auto_number', 'formula', 'rollup'].includes(field.component)) {
    return (
      <div style={{ ...base, background: tokens.colorFillTertiary, color: tokens.colorTextSecondary }}>
        <LockOutlined style={{ ...tailIcon, fontSize: 12 }} />
        <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: 13 }}>
          {SAMPLE_TEXT[field.component] ?? field.fieldId ?? '计算值'}
        </span>
      </div>
    );
  }
  if (field.component === 'subform') {
    return <SubformMock field={field} />;
  }
  if (['relation', 'member', 'member_multi', 'department', 'department_multi'].includes(field.component)) {
    const name = field.component === 'relation' ? '华宁精密制造' : '林嘉';
    return (
      <div style={base}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 28,
            padding: '0 10px 0 4px',
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: 14,
            fontSize: 13
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: '50%',
              background: tokens.colorPrimaryBg,
              color: tokens.colorPrimary,
              fontSize: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 'none'
            }}
          >
            {name[0]}
          </span>
          {name}
        </span>
        {field.component === 'relation' ? <DownOutlined style={tailIcon} /> : null}
      </div>
    );
  }
  if (['select', 'multi_select', 'radio'].includes(field.component)) {
    const label = (field.props.options as Array<{ label: string; value: string }> | undefined)?.[0]?.label ?? SAMPLE_TEXT.select ?? '选项一';
    return (
      <div style={base}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            height: 22,
            padding: '0 8px',
            border: `1px solid ${tokens.colorBorder}`,
            borderRadius: 11,
            fontSize: 12
          }}
        >
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: componentFamilyColor(field.component), flex: 'none' }} />
          {label}
        </span>
        <DownOutlined style={tailIcon} />
      </div>
    );
  }
  if (field.component === 'switch') {
    return (
      <div style={{ ...base, border: 'none', background: 'transparent', padding: 0 }}>
        <Switch size="small" checked disabled />
      </div>
    );
  }
  if (field.component === 'date' || field.component === 'datetime') {
    return (
      <div style={base}>
        {SAMPLE_TEXT[field.component === 'datetime' ? 'datetime' : 'date']}
        <CalendarOutlined style={tailIcon} />
      </div>
    );
  }
  if (field.component === 'attachment' || field.component === 'image' || field.component === 'image_group') {
    return (
      <div style={{ ...base, borderStyle: 'dashed', background: 'transparent' }}>
        <PaperClipOutlined />
        2 个附件
      </div>
    );
  }
  if (field.component === 'textarea' || field.component === 'richtext') {
    return (
      <div style={{ ...base, minHeight: 52, alignItems: 'flex-start', paddingTop: 8, color: tokens.colorTextSecondary }}>
        {field.placeholder ?? '多行文本预览'}
      </div>
    );
  }
  if (field.component === 'rating') {
    return (
      <div style={{ ...base, border: 'none', background: 'transparent', padding: 0 }}>
        <Rate disabled defaultValue={4} style={{ fontSize: 14 }} />
      </div>
    );
  }
  return <div style={base}>{SAMPLE_TEXT[field.component] ?? field.placeholder ?? bound?.displayName ?? '—'}</div>;
}

function SubformMock({ field }: { field: FormField }) {
  const columns = (field.subformFields ?? []).slice(0, 5);
  return (
    <div style={{ border: `1px solid ${tokens.colorBorder}`, borderRadius: tokens.radiusSm, overflow: 'hidden' }}>
      <div
        style={{
          height: 32,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 12px',
          background: tokens.colorFillTertiary,
          borderBottom: `1px solid ${tokens.colorBorder}`
        }}
      >
        <TableOutlined style={{ fontSize: 12, color: tokens.colorTextTertiary }} />
        <span style={{ fontSize: 13, fontWeight: 600 }}>{field.label ?? '子表单'}</span>
        <span
          style={{
            height: 24,
            lineHeight: '24px',
            padding: '0 8px',
            borderRadius: 12,
            border: `1px solid ${tokens.colorBorder}`,
            fontSize: 12,
            color: tokens.colorTextSecondary
          }}
        >
          subform
        </span>
        <button
          type="button"
          style={{
            marginLeft: 'auto',
            height: 26,
            padding: '0 10px',
            borderRadius: tokens.radiusSm,
            border: `1px solid ${tokens.colorBorder}`,
            fontSize: 12,
            color: tokens.colorTextPrimary
          }}
        >
          添加行
        </button>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {(columns.length > 0 ? columns.map((column) => column.label ?? column.fieldId ?? '子字段') : ['子字段']).map((title) => (
              <th
                key={title}
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: tokens.colorTextSecondary,
                  textAlign: 'left',
                  padding: '6px 12px',
                  background: tokens.colorFillTertiary,
                  borderBottom: `1px solid ${tokens.colorBorder}`
                }}
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {(columns.length > 0 ? columns : [null]).map((column, index) => (
              <td
                key={column?.id ?? index}
                style={{ fontSize: 13, padding: '6px 12px', borderBottom: `1px solid ${tokens.colorBorder}`, color: tokens.colorTextTertiary }}
              >
                —
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** 预览模式的运行态控件。 */
function PreviewControl({ field }: { field: FormField }) {
  const options = Array.isArray(field.props.options) ? field.props.options : [];
  const common = { disabled: field.readonly || field.disabled, style: { width: '100%' } };
  switch (field.component) {
    case 'textarea':
    case 'richtext':
      return <Input.TextArea rows={3} placeholder={field.placeholder ?? undefined} disabled={common.disabled} />;
    case 'number':
    case 'currency':
    case 'percent':
      return <InputNumber placeholder={field.placeholder ?? undefined} disabled={common.disabled} style={common.style} />;
    case 'select':
    case 'multi_select':
    case 'radio':
      return (
        <Select
          mode={field.component === 'multi_select' ? 'multiple' : undefined}
          options={options}
          placeholder={field.placeholder ?? '请选择'}
          disabled={common.disabled}
          showSearch={Boolean(field.props.searchable)}
          style={common.style}
        />
      );
    case 'switch':
      return <Switch disabled={common.disabled} />;
    case 'date':
    case 'datetime':
      return <DatePicker showTime={field.component === 'datetime'} disabled={common.disabled} style={common.style} />;
    case 'member':
    case 'member_multi':
    case 'department':
    case 'department_multi':
    case 'relation':
      return <Select options={[]} mode={field.component.endsWith('_multi') ? 'multiple' : undefined} placeholder={field.placeholder ?? '请选择'} disabled={common.disabled} style={common.style} />;
    case 'attachment':
    case 'image':
    case 'image_group':
      return (
        <Button disabled={common.disabled}>
          <PaperClipOutlined />
          上传附件
        </Button>
      );
    case 'rating':
      return <Rate disabled={common.disabled} />;
    case 'auto_number':
    case 'formula':
    case 'rollup':
      return <Input readOnly value={SAMPLE_TEXT[field.component] ?? '—'} style={{ fontFamily: tokens.fontFamilyMono }} />;
    case 'subform':
      return <SubformMock field={field} />;
    default:
      return <Input placeholder={field.placeholder ?? undefined} disabled={common.disabled} />;
  }
}

export function FormCanvas({
  form,
  table,
  tables,
  selectedFieldId,
  preview,
  zoom,
  onSelectField,
  onDropPayload,
  onMoveField,
  onRemoveField
}: FormCanvasProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  function handleDragOver(event: React.DragEvent) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const wrappers = Array.from(bodyRef.current?.querySelectorAll<HTMLElement>('[data-fidx]') ?? []);
    let index = wrappers.length;
    for (let i = 0; i < wrappers.length; i += 1) {
      const wrapper = wrappers[i];
      if (!wrapper) break;
      const rect = wrapper.getBoundingClientRect();
      if (event.clientY < rect.top + rect.height / 2) {
        index = i;
        break;
      }
    }
    setDropIndex(index);
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    const payload = parseDragPayload(event.dataTransfer.getData(FORM_DRAG_MIME) || event.dataTransfer.getData('text/plain'));
    const index = dropIndex ?? form.fields.length;
    setDropIndex(null);
    if (!payload) return;
    if (payload.kind === 'move') {
      onMoveField(payload.itemId, index);
    } else {
      onDropPayload(payload, index);
    }
  }

  const layout = form.scenes.CREATE ?? Object.values(form.scenes)[0];

  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        position: 'relative',
        background: tokens.colorCanvasBg,
        backgroundImage: `radial-gradient(circle, ${tokens.colorCanvasDot} 1px, transparent 1px)`,
        backgroundSize: '12px 12px',
        backgroundPosition: '6px 6px',
        borderRadius: tokens.radiusMd,
        overflow: 'auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center'
      }}
    >
      {/* HUD */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: 12,
          height: 28,
          padding: '0 10px',
          background: tokens.colorDockBg,
          border: `1px solid ${tokens.colorDockBorder}`,
          borderRadius: 14,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          color: tokens.colorDockTextTertiary,
          fontSize: 12
        }}
      >
        <FormOutlined style={{ fontSize: 12 }} />
        表单画布 · 所见即所得{preview ? ' · 预览模式' : ''}
      </div>

      {/* 预览 pill */}
      {preview ? (
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            height: 28,
            padding: '0 12px',
            background: tokens.colorDockBg,
            border: `1px solid ${tokens.colorDockBorder}`,
            borderRadius: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: tokens.colorDockText,
            fontSize: 12,
            zIndex: 2
          }}
        >
          <EyeOutlined style={{ fontSize: 12 }} />
          预览模式 · 表单运行态
        </div>
      ) : null}

      {/* 画板 */}
      <div
        style={{
          width: 640,
          margin: '56px auto 24px',
          transform: `scale(${zoom})`,
          transformOrigin: 'top center',
          background: tokens.colorBgContainer,
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: tokens.radiusMd,
          boxShadow: tokens.shadowDark,
          flex: 'none'
        }}
      >
        {/* 画板头 */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '16px 28px 8px' }}>
          <span style={{ fontSize: 18, fontWeight: 600 }}>{form.displayName}</span>
          <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: 12, color: tokens.colorTextSecondary }}>{form.code}</span>
          <span
            style={{
              marginLeft: 'auto',
              height: 24,
              lineHeight: '24px',
              padding: '0 8px',
              borderRadius: 12,
              border: `1px solid ${tokens.colorBorder}`,
              fontSize: 12,
              color: tokens.colorTextSecondary
            }}
          >
            {form.status === 'DRAFT' ? `草稿 v${form.version}` : `已发布 v${form.version}`}
          </span>
        </div>

        {/* 表单体 */}
        {form.fields.length === 0 ? (
          <div style={{ padding: '48px 24px 56px', textAlign: 'center', fontSize: 13, color: tokens.colorTextTertiary }}>
            从左侧组件面板拖入字段开始设计
          </div>
        ) : (
          <div
            ref={bodyRef}
            onDragOver={preview ? undefined : handleDragOver}
            onDragLeave={() => setDropIndex(null)}
            onDrop={preview ? undefined : handleDrop}
            style={{ display: 'flex', flexWrap: 'wrap', padding: '8px 28px 16px' }}
          >
            {form.fields.map((item, index) => {
              const bound = boundOf(item, table);
              const selected = selectedFieldId === item.id;
              const missing = item.component !== 'subform' && item.fieldId !== null && bound === null;
              const linkageRules = form.linkages.filter((rule) =>
                rule.then.some((action) => action.fieldId === item.fieldId || action.targetFieldIds.includes(item.fieldId ?? ''))
              );
              const isLinkageTarget = form.linkages.some((rule) =>
                rule.then.some(
                  (action) =>
                    (action.action === 'show' || action.action === 'hide') &&
                    (action.fieldId === item.fieldId || action.targetFieldIds.includes(item.fieldId ?? ''))
                )
              );
              return (
                <div
                  key={item.id}
                  data-fidx={index}
                  draggable={!preview}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData(FORM_DRAG_MIME, JSON.stringify({ kind: 'move', itemId: item.id }));
                    event.dataTransfer.setData('text/plain', JSON.stringify({ kind: 'move', itemId: item.id }));
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!preview) onSelectField(item.id);
                  }}
                  onMouseEnter={() => setHoverId(item.id)}
                  onMouseLeave={() => setHoverId((value) => (value === item.id ? null : value))}
                  style={{
                    width: `calc(${spanPercent(item.span)}% - 8px)`,
                    margin: 4,
                    position: 'relative',
                    borderRadius: tokens.radiusSm,
                    border: `1px solid ${hoverId === item.id && !selected && !preview ? tokens.colorBorder : 'transparent'}`,
                    background:
                      isLinkageTarget && !preview
                        ? tokens.colorPrimaryBg
                        : hoverId === item.id && !preview
                          ? tokens.colorFillTertiary
                          : tokens.colorBgContainer,
                    boxShadow: selected && !preview ? `0 0 0 1px ${tokens.colorPrimary}` : 'none',
                    padding: '5px 10px',
                    cursor: preview ? 'default' : 'pointer',
                    transition: 'all 0.15s ease-out'
                  }}
                >
                  {/* 选中手柄 */}
                  {selected && !preview
                    ? [
                        [0, 0],
                        [1, 0],
                        [0, 1],
                        [1, 1]
                      ].map(([cx, cy]) => (
                        <div
                          key={`${cx}-${cy}`}
                          style={{
                            position: 'absolute',
                            width: 8,
                            height: 8,
                            background: tokens.colorPrimaryHover,
                            left: cx ? undefined : -4,
                            right: cx ? -4 : undefined,
                            top: cy ? undefined : -4,
                            bottom: cy ? -4 : undefined
                          }}
                        />
                      ))
                    : null}

                  {/* 标签行 */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 3, fontSize: 13, color: tokens.colorTextSecondary }}>
                    {item.requiredOverride || bound?.constraints.required ? (
                      <span style={{ width: 4, height: 4, borderRadius: '50%', background: tokens.colorError, flex: 'none' }} />
                    ) : null}
                    <span>{item.label ?? bound?.displayName ?? item.fieldId ?? '未绑定字段'}</span>
                    {missing ? (
                      <span style={{ fontSize: 11, color: tokens.colorError }}>字段已删除</span>
                    ) : null}
                    <span
                      style={{
                        marginLeft: 'auto',
                        fontFamily: tokens.fontFamilyMono,
                        fontSize: 12,
                        color: tokens.colorTextTertiary,
                        flex: 'none'
                      }}
                    >
                      {bound
                        ? isLinkageTarget && !preview
                          ? `${bound.logicalType} · 联动显示`
                          : `${bound.code} · ${bound.logicalType}`
                        : item.component === 'subform'
                          ? `${tables.find((t) => t.id === item.subformTableId)?.code ?? 'subform'} · subform`
                          : `— · ${item.component}`}
                    </span>
                    {selected && !preview ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onRemoveField(item.id);
                        }}
                        style={{ color: tokens.colorTextTertiary, fontSize: 12, display: 'flex', flex: 'none' }}
                      >
                        <DeleteOutlined />
                      </button>
                    ) : null}
                  </div>

                  {/* 控件预览 */}
                  {preview ? <PreviewControl field={item} /> : <ControlMock field={item} bound={bound} />}

                  {/* 联动 linktag */}
                  {!preview && linkageRules.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                      {linkageRules.slice(0, 2).map((rule) => {
                        const condition = rule.when[0];
                        const source = condition
                          ? form.fields.find((f) => f.fieldId === condition.fieldId)?.label ?? condition.fieldId
                          : '';
                        const action = rule.then[0];
                        return (
                          <span
                            key={rule.id}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              height: 22,
                              padding: '0 8px',
                              borderRadius: 11,
                              background: tokens.colorWarningBg,
                              border: `1px solid ${tokens.colorWarningBorder}`,
                              fontSize: 12,
                              color: tokens.colorWarningText
                            }}
                          >
                            <ThunderboltOutlined style={{ color: tokens.colorWarning, fontSize: 12 }} />
                            联动规则
                            <code style={{ fontFamily: tokens.fontFamilyMono, color: tokens.colorTextTertiary }}>
                              when {source} {condition ? operatorLabel(condition.operator) : ''} {condition?.value ? `= ${String(condition.value)}` : ''}
                            </code>
                            → {action ? actionLabel(action.action) : ''}
                          </span>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* 落点线 */}
                  {!preview && dropIndex === index ? (
                    <div
                      style={{
                        position: 'absolute',
                        left: -6,
                        right: -6,
                        top: -8,
                        height: 2,
                        background: tokens.colorPrimary,
                        borderRadius: tokens.radiusSm
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: -8,
                          transform: 'translateX(-50%)',
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          background: tokens.colorPrimary,
                          color: tokens.colorTextInverse,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10
                        }}
                      >
                        <PlusOutlined />
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })}
            {!preview && dropIndex === form.fields.length ? (
              <div style={{ flexBasis: '100%', position: 'relative', height: 2, margin: '6px 0', background: tokens.colorPrimary, borderRadius: tokens.radiusSm }}>
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: -8,
                    transform: 'translateX(-50%)',
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: tokens.colorPrimary,
                    color: tokens.colorTextInverse,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 10
                  }}
                >
                  <PlusOutlined />
                </span>
              </div>
            ) : null}
          </div>
        )}

        {/* 预览模式提交区 */}
        {preview && layout?.showSubmit ? (
          <div style={{ display: 'flex', gap: 8, padding: '0 24px 24px' }}>
            <Button type="primary">{layout.submitText ?? '提交'}</Button>
            {layout.showReset ? <Button>{layout.resetText ?? '重置'}</Button> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

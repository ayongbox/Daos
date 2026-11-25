/**
 * 表单设计器 · 组件面板（设计稿屏2 左栏）：
 * 搜索 + 基础字段两列格 + 布局与计算 + 已绑定字段列表；全部可拖入画布、可点击添加。
 */
import { useMemo, useState } from 'react';
import { Input, Tooltip } from 'antd';
import {
  AppstoreOutlined,
  DownOutlined,
  RightOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { FIELD_TYPE_LABELS, type FormComponent, type SchemaField, type SchemaTable } from '@daos/metadata';
import { tokens } from '@daos/ui';
import { FIELD_FAMILY_COLOR } from './EntityCard';
import { componentFamilyColor, FORM_DRAG_MIME, type FormDragPayload } from './formShared';

interface PaletteComponentItem {
  component: FormComponent;
  label: string;
  /** 点击 / 拖入时优先绑定的字段逻辑类型。 */
  candidates: Array<SchemaField['logicalType']>;
}

const BASIC_ITEMS: PaletteComponentItem[] = [
  { component: 'input', label: '单行文本', candidates: ['text_short', 'email', 'phone', 'url'] },
  { component: 'textarea', label: '多行文本', candidates: ['text_long', 'rich_text'] },
  { component: 'currency', label: '金额', candidates: ['number', 'decimal'] },
  { component: 'date', label: '日期', candidates: ['date', 'datetime'] },
  { component: 'select', label: '下拉选择', candidates: ['select', 'multi_select', 'boolean'] },
  { component: 'switch', label: '开关', candidates: ['boolean'] },
  { component: 'member', label: '成员', candidates: ['member', 'member_multi', 'department', 'department_multi'] },
  { component: 'attachment', label: '附件', candidates: ['attachment'] }
];

const LAYOUT_ITEMS: PaletteComponentItem[] = [
  { component: 'subform', label: '子表单', candidates: [] },
  { component: 'formula', label: '公式', candidates: ['formula', 'auto_number'] },
  { component: 'rollup', label: '查找', candidates: ['rollup'] },
  { component: 'rollup', label: '汇总', candidates: ['rollup'] }
];

function paletteDragStart(payload: FormDragPayload) {
  return (event: React.DragEvent) => {
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(FORM_DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.setData('text/plain', JSON.stringify(payload));
  };
}

function ComponentChip({ item, onAdd }: { item: PaletteComponentItem; onAdd: (item: PaletteComponentItem) => void }) {
  return (
    <Tooltip title={`${item.label} · 拖入画布或点击添加`}>
      <div
        draggable
        onDragStart={paletteDragStart({ kind: 'component', component: item.component, candidates: item.candidates })}
        onClick={() => onAdd(item)}
        style={{
          height: 36,
          border: `1px solid ${tokens.colorBorder}`,
          borderRadius: tokens.radiusSm,
          background: tokens.colorBgContainer,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 8px',
          cursor: 'grab',
          fontSize: 13,
          color: tokens.colorTextPrimary,
          transition: 'all 0.15s ease-out'
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: componentFamilyColor(item.component),
            flex: 'none'
          }}
        />
        {item.label}
      </div>
    </Tooltip>
  );
}

function PaletteGroup({
  title,
  count,
  open,
  onToggle,
  children
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div style={{ flex: 'none' }}>
      <button
        type="button"
        onClick={onToggle}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 13,
          fontWeight: 500,
          color: tokens.colorTextPrimary,
          height: 28
        }}
      >
        {open ? <DownOutlined style={{ fontSize: 10 }} /> : <RightOutlined style={{ fontSize: 10 }} />}
        {title}
        <span style={{ marginLeft: 'auto', fontSize: 12, color: tokens.colorTextTertiary, fontWeight: 400 }}>{count}</span>
      </button>
      {open ? children : null}
    </div>
  );
}

export function FormPalette({
  table,
  usedFieldIds,
  onAddField,
  onAddComponent,
  onOpenSubform,
  onSelectUsedField
}: {
  table: SchemaTable | null;
  usedFieldIds: Set<string>;
  onAddField: (field: SchemaField) => void;
  onAddComponent: (item: PaletteComponentItem) => void;
  onOpenSubform: () => void;
  onSelectUsedField: (fieldId: string) => void;
}) {
  const [keyword, setKeyword] = useState('');
  const [basicOpen, setBasicOpen] = useState(true);
  const [layoutOpen, setLayoutOpen] = useState(true);
  const [boundOpen, setBoundOpen] = useState(true);

  const fields = useMemo(() => {
    const source = table ? table.fields.filter((field) => !field.deleted) : [];
    const normalized = keyword.trim().toLowerCase();
    if (!normalized) return source;
    return source.filter(
      (field) =>
        field.displayName.toLowerCase().includes(normalized) ||
        field.code.toLowerCase().includes(normalized) ||
        (FIELD_TYPE_LABELS[field.logicalType] ?? '').includes(normalized)
    );
  }, [table, keyword]);

  const matchKeyword = (label: string) => {
    const normalized = keyword.trim();
    return !normalized || label.includes(normalized);
  };

  function handleAdd(item: PaletteComponentItem) {
    if (item.component === 'subform') {
      onOpenSubform();
      return;
    }
    onAddComponent(item);
  }

  return (
    <div
      style={{
        width: 240,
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
      <div
        style={{
          flex: 'none',
          height: 48,
          padding: '0 16px',
          borderBottom: `1px solid ${tokens.colorBorder}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 600 }}>
          <AppstoreOutlined style={{ marginRight: 6, color: tokens.colorTextTertiary }} />
          组件面板
        </span>
        <span style={{ fontSize: 12, color: tokens.colorTextTertiary }}>{table ? `${table.fields.filter((f) => !f.deleted).length} 组件` : '—'}</span>
      </div>

      <div style={{ flex: 'none', padding: 12 }}>
        <Input
          allowClear
          prefix={<SearchOutlined style={{ color: tokens.colorTextTertiary }} />}
          placeholder="搜索组件"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          style={{ height: 36 }}
        />
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 12px 12px' }}>
        <PaletteGroup title="基础字段" count={BASIC_ITEMS.length} open={basicOpen} onToggle={() => setBasicOpen((v) => !v)}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            {BASIC_ITEMS.filter((item) => matchKeyword(item.label)).map((item) => (
              <ComponentChip key={item.label} item={item} onAdd={handleAdd} />
            ))}
          </div>
        </PaletteGroup>

        <PaletteGroup title="布局与计算" count={LAYOUT_ITEMS.length} open={layoutOpen} onToggle={() => setLayoutOpen((v) => !v)}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            {LAYOUT_ITEMS.filter((item) => matchKeyword(item.label)).map((item) => (
              <ComponentChip key={item.label} item={item} onAdd={handleAdd} />
            ))}
          </div>
        </PaletteGroup>

        <PaletteGroup
          title={`已绑定字段 · ${table?.code ?? '—'}`}
          count={fields.length}
          open={boundOpen}
          onToggle={() => setBoundOpen((v) => !v)}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {fields.length === 0 ? (
              <div style={{ fontSize: 12, color: tokens.colorTextTertiary, padding: '8px 2px' }}>
                {table ? '没有匹配的字段' : '先在建模设计器创建数据表'}
              </div>
            ) : null}
            {fields.map((field) => {
              const used = usedFieldIds.has(field.id);
              return (
                <div
                  key={field.id}
                  draggable
                  onDragStart={paletteDragStart({ kind: 'field', fieldId: field.id })}
                  onClick={() => (used ? onSelectUsedField(field.id) : onAddField(field))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 30,
                    padding: '0 8px',
                    borderRadius: tokens.radiusSm,
                    cursor: 'grab',
                    fontSize: 13,
                    color: used ? tokens.colorTextTertiary : tokens.colorTextPrimary,
                    background: used ? tokens.colorFillTertiary : 'transparent',
                    transition: 'background 0.15s ease-out'
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: FIELD_FAMILY_COLOR[field.logicalType] ?? tokens.colorFieldFamilyCalc,
                      flex: 'none'
                    }}
                  />
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{field.displayName}</span>
                  <span
                    style={{
                      fontFamily: tokens.fontFamilyMono,
                      fontSize: 11,
                      color: tokens.colorTextTertiary,
                      background: tokens.colorFillTertiary,
                      borderRadius: 4,
                      padding: '1px 5px',
                      flex: 'none'
                    }}
                  >
                    {field.logicalType}
                  </span>
                </div>
              );
            })}
          </div>
        </PaletteGroup>
      </div>
    </div>
  );
}

export type { PaletteComponentItem };

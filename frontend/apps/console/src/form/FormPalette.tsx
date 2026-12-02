/**
 * 表单设计器 · 组件面板（设计稿屏2 左栏）：
 * 搜索 + 基础字段两列格 + 布局与计算 + 已绑定字段列表；全部可拖入画布、可点击添加。
 */
import { useMemo, useState } from 'react';
import { Input, Tooltip } from 'antd';
import {
  ApartmentOutlined,
  BarChartOutlined,
  CalendarOutlined,
  ControlOutlined,
  DollarOutlined,
  DownOutlined,
  EnvironmentOutlined,
  FontSizeOutlined,
  FunctionOutlined,
  LinkOutlined,
  NumberOutlined,
  PaperClipOutlined,
  PercentageOutlined,
  ProfileOutlined,
  QrcodeOutlined,
  SearchOutlined,
  StarOutlined,
  TableOutlined,
  UserOutlined
} from '@ant-design/icons';
import { FIELD_TYPE_LABELS, type FormComponent, type SchemaField, type SchemaTable } from '@daos/metadata';
import { tokens } from '@daos/ui';
import { FIELD_FAMILY_COLOR } from '../shared/fieldFamily';
import { componentFamilyColor, FORM_DRAG_MIME, type FormDragPayload } from './formShared';

interface PaletteComponentItem {
  component: FormComponent;
  label: string;
  icon: React.ReactNode;
  /** 点击 / 拖入时优先绑定的字段逻辑类型。 */
  candidates: Array<SchemaField['logicalType']>;
}

const BASIC_ITEMS: PaletteComponentItem[] = [
  { component: 'input', label: '单行文本', icon: <FontSizeOutlined />, candidates: ['text_short', 'email', 'phone', 'url'] },
  { component: 'textarea', label: '多行文本', icon: <ProfileOutlined />, candidates: ['text_long', 'rich_text'] },
  { component: 'currency', label: '金额', icon: <DollarOutlined />, candidates: ['number', 'decimal'] },
  { component: 'date', label: '日期', icon: <CalendarOutlined />, candidates: ['date', 'datetime'] },
  { component: 'select', label: '下拉选择', icon: <DownOutlined />, candidates: ['select', 'multi_select', 'boolean'] },
  { component: 'switch', label: '开关', icon: <ControlOutlined />, candidates: ['boolean'] },
  { component: 'member', label: '成员', icon: <UserOutlined />, candidates: ['member', 'member_multi', 'department', 'department_multi'] },
  { component: 'attachment', label: '附件', icon: <PaperClipOutlined />, candidates: ['attachment'] },
  { component: 'relation', label: '关联记录', icon: <ApartmentOutlined />, candidates: ['relation'] },
  { component: 'rating', label: '评分', icon: <StarOutlined />, candidates: ['rating'] },
  { component: 'progress', label: '进度', icon: <PercentageOutlined />, candidates: ['progress'] },
  { component: 'location', label: '地理位置', icon: <EnvironmentOutlined />, candidates: ['location'] },
  { component: 'barcode', label: '条码 / 二维码', icon: <QrcodeOutlined />, candidates: ['barcode'] }
];

const LAYOUT_ITEMS: PaletteComponentItem[] = [
  { component: 'subform', label: '子表单', icon: <TableOutlined />, candidates: [] },
  { component: 'formula', label: '公式', icon: <FunctionOutlined />, candidates: ['formula', 'auto_number'] },
  { component: 'rollup', label: '查找', icon: <LinkOutlined />, candidates: ['rollup'] },
  { component: 'rollup', label: '汇总', icon: <BarChartOutlined />, candidates: ['rollup'] }
];

/** 已绑定字段行的类型图标（设计稿 .trow 前缀图标，按族映射）。 */
function typeIcon(type: SchemaField['logicalType']) {
  if (type === 'auto_number' || type === 'number') return <NumberOutlined />;
  if (type === 'decimal') return <DollarOutlined />;
  if (['date', 'datetime'].includes(type)) return <CalendarOutlined />;
  if (['select', 'multi_select', 'boolean'].includes(type)) return <DownOutlined />;
  if (['member', 'member_multi', 'department', 'department_multi'].includes(type)) return <UserOutlined />;
  if (['relation', 'rollup'].includes(type)) return <LinkOutlined />;
  if (type === 'attachment') return <PaperClipOutlined />;
  if (type === 'formula') return <FunctionOutlined />;
  if (type === 'rating') return <StarOutlined />;
  if (type === 'progress') return <PercentageOutlined />;
  if (type === 'location') return <EnvironmentOutlined />;
  if (type === 'barcode') return <QrcodeOutlined />;
  return <FontSizeOutlined />;
}

function paletteDragStart(payload: FormDragPayload) {
  return (event: React.DragEvent) => {
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(FORM_DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.setData('text/plain', JSON.stringify(payload));
  };
}

function ComponentChip({ item, onAdd }: { item: PaletteComponentItem; onAdd: (item: PaletteComponentItem) => void }) {
  const [hover, setHover] = useState(false);
  return (
    <Tooltip title={`${item.label} · 拖入画布或点击添加`}>
      <div
        draggable
        onDragStart={paletteDragStart({ kind: 'component', component: item.component, candidates: item.candidates })}
        onClick={() => onAdd(item)}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        style={{
          height: 36,
          border: `1px solid ${hover ? tokens.colorPrimary : tokens.colorBorder}`,
          borderRadius: tokens.radiusSm,
          background: tokens.colorBgContainer,
          boxShadow: hover ? tokens.shadowSecondary : 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 8px',
          overflow: 'hidden',
          cursor: 'grab',
          fontSize: 13,
          color: hover ? tokens.colorPrimary : tokens.colorTextPrimary,
          transition: 'all 0.15s ease-out'
        }}
      >
        <span style={{ color: tokens.colorTextTertiary, fontSize: 14, display: 'flex', flex: 'none' }}>{item.icon}</span>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: componentFamilyColor(item.component),
            flex: 'none'
          }}
        />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {item.label}
        </span>
      </div>
    </Tooltip>
  );
}

/** 分组标题（设计稿 .grp-title：12px 三级文字 + 延伸细线）。 */
function GroupTitle({ title }: { title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 4px 6px', flex: 'none' }}>
      <span style={{ fontSize: 12, color: tokens.colorTextSecondary, whiteSpace: 'nowrap' }}>{title}</span>
      <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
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
        borderRight: `1px solid ${tokens.colorBorder}`,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0
      }}
    >
      <div
        style={{
          flex: 'none',
          height: 44,
          padding: '0 14px',
          borderBottom: `1px solid ${tokens.colorBorder}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 600 }}>组件面板</span>
        <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: 12, color: tokens.colorTextTertiary }}>
          {BASIC_ITEMS.length + LAYOUT_ITEMS.length} 组件
        </span>
      </div>

      <div style={{ flex: 'none', height: 40, padding: '0 12px 8px' }}>
        <Input
          allowClear
          prefix={<SearchOutlined style={{ color: tokens.colorTextTertiary }} />}
          placeholder="搜索组件"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          style={{ height: 32 }}
        />
      </div>

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 8px 12px' }}>
        <GroupTitle title="基础字段" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, padding: '2px 4px' }}>
          {BASIC_ITEMS.filter((item) => matchKeyword(item.label)).map((item) => (
            <ComponentChip key={item.label} item={item} onAdd={handleAdd} />
          ))}
        </div>

        <GroupTitle title="布局与计算" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, padding: '2px 4px' }}>
          {LAYOUT_ITEMS.filter((item) => matchKeyword(item.label)).map((item) => (
            <ComponentChip key={item.label} item={item} onAdd={handleAdd} />
          ))}
        </div>

        <GroupTitle title={`已绑定字段 · ${table?.code ?? '—'}`} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '2px 4px' }}>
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
                  transition: 'background 0.15s ease-out'
                }}
              >
                <span style={{ color: tokens.colorTextTertiary, fontSize: 14, display: 'flex', flex: 'none' }}>
                  {typeIcon(field.logicalType)}
                </span>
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
                <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: 12, color: tokens.colorTextTertiary, flex: 'none' }}>
                  {field.logicalType}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export type { PaletteComponentItem };

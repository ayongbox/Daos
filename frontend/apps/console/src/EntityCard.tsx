import { Button, Dropdown, Tooltip, Typography } from 'antd';
import {
  CaretRightOutlined,
  DeleteOutlined,
  EditOutlined,
  MoreOutlined,
  PlusOutlined
} from '@ant-design/icons';
import { tokens } from '@daos/ui';
import { FIELD_TYPE_LABELS, type FieldLogicalType, type SchemaField, type SchemaTable } from '@daos/metadata';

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

/** 平台物理表的自动列契约：由 Baseon 底座建表时注入，业务不可删改。 */
const AUTO_COLUMNS = [
  { code: 'id', label: '主键 ID' },
  { code: 'tenant_id', label: '租户 ID' },
  { code: 'created_by', label: '创建人' },
  { code: 'created_at', label: '创建时间' },
  { code: 'version', label: '版本号' },
  { code: 'deleted', label: '删除标记' }
];

export const CARD_WIDTH = 236;
export const CARD_HEADER_H = 40;
export const CARD_ROW_H = 40;
export const AUTO_HEADER_H = 26;
export const AUTO_ROW_H = 26;

/** 字段行在卡片内的锚点 Y（关系连线端点用）。 */
export function fieldAnchorY(table: SchemaTable, fieldId: string, systemFields: SchemaField[]): number {
  const index = table.fields
    .filter((field) => !field.system && !field.deleted)
    .findIndex((field) => field.id === fieldId);
  if (index >= 0) return CARD_HEADER_H + index * CARD_ROW_H + CARD_ROW_H / 2;
  return CARD_HEADER_H / 2;
}

export interface EntityCardProps {
  table: SchemaTable;
  x: number;
  y: number;
  selected: boolean;
  selectedFieldId: string | null;
  linkMode: boolean;
  linkPending: boolean;
  onSelectTable: () => void;
  onSelectField: (fieldId: string) => void;
  onEditField: (fieldId: string) => void;
  onDeleteField: (fieldId: string) => void;
  onAddField: () => void;
  onRename: () => void;
  onDelete: () => void;
  onAddIndex: () => void;
  onAddRelation: () => void;
  onGenerate: () => void;
  onDragStart: (clientX: number, clientY: number) => void;
}

/**
 * ERD 实体卡：暗画布上的亮物件。表头（图标 + 名称 + 编码 + 更多）+ 字段行 +
 * 自动列区块；选中 = 1px 描边 + 四角手柄，与设计稿「工作台骨架」一致。
 */
export function EntityCard(props: EntityCardProps) {
  const { table, x, y, selected, selectedFieldId, linkMode, linkPending } = props;
  const businessFields = table.fields.filter((field) => !field.system && !field.deleted);
  const systemFields = table.fields.filter((field) => field.system && !field.deleted);
  const autoRows =
    systemFields.length > 0
      ? systemFields.map((field) => ({ code: field.code, label: field.displayName }))
      : AUTO_COLUMNS;

  return (
    <div
      data-card-id={table.id}
      onPointerDown={(event) => props.onDragStart(event.clientX, event.clientY)}
      onClick={(event) => {
        event.stopPropagation();
        props.onSelectTable();
      }}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: CARD_WIDTH,
        background: tokens.colorBgContainer,
        border: `1px solid ${selected ? tokens.colorPrimaryHover : tokens.colorCanvasElevatedBorder}`,
        borderRadius: tokens.radiusMd,
        boxShadow: selected ? tokens.shadowDarkHover : tokens.shadowDark,
        cursor: linkMode ? 'crosshair' : 'default',
        transition: 'box-shadow 150ms ease-out',
        overflow: 'visible'
      }}
    >
      {selected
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
                background: tokens.colorBgContainer,
                border: `1.5px solid ${tokens.colorPrimaryHover}`,
                left: cx ? undefined : -4.5,
                right: cx ? -4.5 : undefined,
                top: cy ? undefined : -4.5,
                bottom: cy ? -4.5 : undefined
              }}
            />
          ))
        : null}
      <div
        style={{
          height: CARD_HEADER_H,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 8px 0 10px',
          borderBottom: `1px solid ${tokens.colorBorder}`
        }}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" style={{ flex: 'none' }}>
          <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.5" stroke={tokens.colorTextTertiaryStrong} fill="none" strokeWidth="1.5" />
          <line x1="1.75" y1="6.25" x2="14.25" y2="6.25" stroke={tokens.colorTextTertiaryStrong} strokeWidth="1.5" />
        </svg>
        <span style={{ fontSize: tokens.fontSizeMd, fontWeight: 500, color: tokens.colorTextPrimary, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {table.displayName}
        </span>
        <Typography.Text code style={{ fontSize: 11, padding: '0 4px' }}>
          {table.code}
        </Typography.Text>
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'addField', label: '添加字段' },
              { key: 'addIndex', label: '添加索引' },
              { key: 'addRelation', label: '添加关联' },
              { key: 'rename', label: '重命名' },
              { key: 'generate', label: '生成默认页面' },
              { type: 'divider' },
              { key: 'delete', label: '删除数据表', danger: true }
            ],
            onClick: ({ key, domEvent }) => {
              domEvent.stopPropagation();
              if (key === 'addField') props.onAddField();
              else if (key === 'addIndex') props.onAddIndex();
              else if (key === 'addRelation') props.onAddRelation();
              else if (key === 'rename') props.onRename();
              else if (key === 'generate') props.onGenerate();
              else if (key === 'delete') props.onDelete();
            }
          }}
        >
          <button
            type="button"
            data-no-drag
            aria-label="更多操作"
            onClick={(event) => event.stopPropagation()}
            style={{ width: 22, height: 22, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: tokens.colorTextSecondary, cursor: 'pointer', border: 'none', background: 'transparent' }}
          >
            <MoreOutlined />
          </button>
        </Dropdown>
      </div>

      {businessFields.map((field) => {
        const fieldSelected = selectedFieldId === field.id;
        return (
          <div
            key={field.id}
            className="daos-erd-row"
            onClick={(event) => {
              event.stopPropagation();
              props.onSelectField(field.id);
            }}
            style={{
              height: CARD_ROW_H,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 8px 0 10px',
              cursor: linkMode ? 'crosshair' : 'pointer',
              background: fieldSelected ? tokens.colorPrimaryBg : 'transparent',
              borderLeft: `2px solid ${fieldSelected ? tokens.colorPrimary : 'transparent'}`
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 13, color: tokens.colorTextPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {field.displayName}
                </span>
                {field.constraints.required ? (
                  <span style={{ width: 4, height: 4, borderRadius: '50%', background: tokens.colorError, flex: 'none' }} />
                ) : null}
              </div>
              <div style={{ fontFamily: tokens.fontFamilyMono, fontSize: 11, color: tokens.colorTextTertiaryStrong, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {field.code}
              </div>
            </div>
            <Tooltip title={FIELD_TYPE_LABELS[field.logicalType] ?? field.logicalType}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flex: 'none' }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: FIELD_FAMILY_COLOR[field.logicalType] ?? tokens.colorFieldFamilyCalc }} />
                <span style={{ fontSize: 11, color: tokens.colorTextSecondaryStrong }}>
                  {FIELD_TYPE_LABELS[field.logicalType] ?? field.logicalType}
                </span>
              </span>
            </Tooltip>
            <span className="daos-erd-row-actions" style={{ display: 'flex', gap: 2, flex: 'none' }}>
              <button
                type="button"
                data-no-drag
                aria-label="编辑字段"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onEditField(field.id);
                }}
                style={{ width: 20, height: 20, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: tokens.colorTextSecondary, cursor: 'pointer', border: 'none', background: 'transparent' }}
              >
                <EditOutlined style={{ fontSize: 11 }} />
              </button>
              <button
                type="button"
                data-no-drag
                aria-label="删除字段"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onDeleteField(field.id);
                }}
                style={{ width: 20, height: 20, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: tokens.colorTextSecondary, cursor: 'pointer', border: 'none', background: 'transparent' }}
              >
                <DeleteOutlined style={{ fontSize: 11 }} />
              </button>
            </span>
          </div>
        );
      })}

      <div
        style={{
          height: AUTO_HEADER_H,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '0 10px',
          fontSize: 11,
          color: tokens.colorTextTertiaryStrong,
          background: tokens.colorFillTertiary,
          borderTop: `1px solid ${tokens.colorBorder}`,
          borderBottom: `1px solid ${tokens.colorBorder}`
        }}
      >
        <CaretRightOutlined style={{ fontSize: 9 }} />
        自动列 · 系统注入不可删改
      </div>
      {autoRows.map((row) => (
        <div
          key={row.code}
          style={{
            height: AUTO_ROW_H,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '0 10px',
            fontFamily: tokens.fontFamilyMono,
            fontSize: 11,
            color: tokens.colorTextTertiary
          }}
        >
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {row.code}
          </span>
          <span style={{ color: tokens.colorTextDisabled, flex: 'none' }}>{row.label}</span>
        </div>
      ))}

      {linkPending ? (
        <div
          style={{
            position: 'absolute',
            inset: -2,
            border: `1.5px dashed ${tokens.colorDockKeyword}`,
            borderRadius: tokens.radiusMd,
            pointerEvents: 'none'
          }}
        />
      ) : null}
    </div>
  );
}

/** 卡片高度：表头 + 字段行 + 自动列区块，供关系连线与最小地图计算。 */
export function cardHeight(table: SchemaTable): number {
  const business = table.fields.filter((field) => !field.system && !field.deleted).length;
  const system = table.fields.filter((field) => field.system && !field.deleted).length;
  const autoRows = system > 0 ? system : AUTO_COLUMNS.length;
  return CARD_HEADER_H + business * CARD_ROW_H + AUTO_HEADER_H + autoRows * AUTO_ROW_H;
}

/** 对象树与卡片共用的「+ 添加字段」行内按钮。 */
export function AddFieldButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="text"
      size="small"
      icon={<PlusOutlined />}
      onClick={onClick}
      style={{ fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondaryStrong }}
    >
      添加字段
    </Button>
  );
}

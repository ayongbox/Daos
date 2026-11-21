import type { CSSProperties, ReactNode } from 'react';
import { Card, Input, InputNumber, Select, Space, Switch, Typography } from 'antd';
import { tokens, type UiSize } from '@daos/ui';

export interface PropertyPanelProps {
  title?: ReactNode;
  /** 面板宽度，默认 280（右侧属性栏常用值）。 */
  width?: number;
  style?: CSSProperties;
  children?: ReactNode;
}

/** 属性面板容器：设计器右侧配置栏的统一卡片壳。 */
export function PropertyPanel({ title = '属性', width = 280, style, children }: PropertyPanelProps) {
  return (
    <Card size="small" title={title} style={{ width, flex: `0 0 ${width}px`, ...style }}>
      {children}
    </Card>
  );
}

export interface PanelFieldProps {
  label: ReactNode;
  /** 标签与控件的排布：top 为上下两行，inline 为左标签右控件。 */
  layout?: 'top' | 'inline';
  /** inline 布局下的标签列宽度，默认 120。 */
  labelWidth?: number;
  children: ReactNode;
}

/** 属性面板表单项：统一小号次要标签与控件间距。 */
export function PanelField({ label, layout = 'top', labelWidth = 120, children }: PanelFieldProps) {
  if (layout === 'inline') {
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `${labelWidth}px 1fr`,
          gap: 12,
          alignItems: 'center'
        }}
      >
        <Typography.Text type="secondary">{label}</Typography.Text>
        {children}
      </div>
    );
  }
  return (
    <div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Typography.Text>
      <div style={{ marginTop: 4 }}>{children}</div>
    </div>
  );
}

export interface PanelInputProps {
  label: ReactNode;
  layout?: 'top' | 'inline';
  labelWidth?: number;
  size?: UiSize;
  value?: string | null;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
  /** 设置行数时渲染多行文本。 */
  rows?: number;
  onChange?: (value: string) => void;
}

/** 面板输入行：PanelField + 输入控件的收敛，值以字符串回调。 */
export function PanelInput({
  label,
  layout,
  labelWidth,
  size,
  value,
  placeholder,
  maxLength,
  disabled,
  rows,
  onChange
}: PanelInputProps) {
  return (
    <PanelField label={label} layout={layout} labelWidth={labelWidth}>
      {rows ? (
        <Input.TextArea
          rows={rows}
          size={size}
          value={value ?? ''}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => onChange?.(event.target.value)}
        />
      ) : (
        <Input
          size={size}
          value={value ?? ''}
          placeholder={placeholder}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => onChange?.(event.target.value)}
        />
      )}
    </PanelField>
  );
}

export interface PanelSelectProps<T extends string | number> {
  label: ReactNode;
  layout?: 'top' | 'inline';
  labelWidth?: number;
  size?: UiSize;
  value?: T | null;
  options: Array<{ label: ReactNode; value: T }>;
  placeholder?: string;
  disabled?: boolean;
  onChange?: (value: T) => void;
}

/** 面板下拉行：PanelField + Select 的收敛，选项值类型由调用方锁定。 */
export function PanelSelect<T extends string | number>({
  label,
  layout,
  labelWidth,
  size,
  value,
  options,
  placeholder,
  disabled,
  onChange
}: PanelSelectProps<T>) {
  return (
    <PanelField label={label} layout={layout} labelWidth={labelWidth}>
      <Select<T>
        style={{ width: '100%' }}
        size={size}
        value={value ?? undefined}
        options={options}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(next) => onChange?.(next)}
      />
    </PanelField>
  );
}

export interface PanelNumberProps {
  label: ReactNode;
  layout?: 'top' | 'inline';
  labelWidth?: number;
  size?: UiSize;
  value?: number | null;
  min?: number;
  max?: number;
  placeholder?: string;
  disabled?: boolean;
  onChange?: (value: number | null) => void;
}

/** 面板数值行：PanelField + InputNumber 的收敛。 */
export function PanelNumber({
  label,
  layout,
  labelWidth,
  size,
  value,
  min,
  max,
  placeholder,
  disabled,
  onChange
}: PanelNumberProps) {
  return (
    <PanelField label={label} layout={layout} labelWidth={labelWidth}>
      <InputNumber
        style={{ width: '100%' }}
        size={size}
        value={value ?? null}
        min={min}
        max={max}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(next) => onChange?.(next)}
      />
    </PanelField>
  );
}

export interface SwitchRowProps {
  label: ReactNode;
  checked?: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

/** 开关行：左标签右 Switch 的单行配置项。 */
export function SwitchRow({ label, checked, disabled, onChange }: SwitchRowProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <span style={{ fontSize: 13 }}>{label}</span>
      <Switch size="small" checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  );
}

export interface PanelSectionProps {
  title: ReactNode;
  /** 标题行右侧操作（如「同步字段」链接按钮）。 */
  extra?: ReactNode;
  style?: CSSProperties;
  children?: ReactNode;
}

/** 面板分区：小标题 + 操作 + 内容，统一各设计器的分区节奏。 */
export function PanelSection({ title, extra, style, children }: PanelSectionProps) {
  return (
    <div style={style}>
      <Space style={{ marginBottom: 8 }}>
        <Typography.Text strong>{title}</Typography.Text>
        {extra}
      </Space>
      {children}
    </div>
  );
}

export interface CanvasItemShellProps {
  active?: boolean;
  padding?: string;
  radius?: number;
  onClick?: () => void;
  children: ReactNode;
}

/** 画布条目外壳：选中高亮边框/背景的统一容器，替代各设计器自拼选中态。 */
export function CanvasItemShell({
  active = false,
  padding = '10px 12px',
  radius = tokens.radiusSm,
  onClick,
  children
}: CanvasItemShellProps) {
  return (
    <div
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding,
        borderRadius: radius,
        border: `1px solid ${active ? tokens.colorPrimary : tokens.colorBorder}`,
        background: active ? tokens.colorPrimaryBg : tokens.colorBgContainer,
        cursor: onClick ? 'pointer' : undefined
      }}
    >
      {children}
    </div>
  );
}

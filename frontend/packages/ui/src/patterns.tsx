import type { CSSProperties, ReactNode } from 'react';
import { Card, Drawer, Select, Typography, type DrawerProps } from 'antd';
import { tokens } from './index';

/**
 * 通用业务组件：各页面反复出现的布局模式（页头 / 工具行 / 详情抽屉 / 统计卡）。
 * 只消费 tokens 与 antd，替换 console 各页自拼的等价版式，禁止写死色值与圆角。
 */

export interface PageHeaderProps {
  title: ReactNode;
  /** 标题下方的一句说明。 */
  description?: ReactNode;
  /** 标题行右侧操作区。 */
  extra?: ReactNode;
  style?: CSSProperties;
}

/** 页头：标题 + 一句描述（+ 右侧操作），统一各列表/配置页顶部版式。 */
export function PageHeader({ title, description, extra, style }: PageHeaderProps) {
  return (
    <div style={style}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Typography.Title level={4} style={{ margin: 0, fontSize: tokens.fontSizeHeading }}>
          {title}
        </Typography.Title>
        {extra ? <div style={{ marginLeft: 'auto' }}>{extra}</div> : null}
      </div>
      {description ? <Typography.Text type="secondary">{description}</Typography.Text> : null}
    </div>
  );
}

export interface ToolbarRowProps {
  /** 左侧信息区（统计、说明）。 */
  info?: ReactNode;
  /** 右侧操作区。 */
  actions?: ReactNode;
  style?: CSSProperties;
}

/** 工具行：左信息 + 右操作，用于列表/面板顶部的统计与主操作。 */
export function ToolbarRow({ info, actions, style }: ToolbarRowProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, ...style }}>
      <div style={{ flex: 1, minWidth: 0 }}>{info}</div>
      {actions ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{actions}</div>
      ) : null}
    </div>
  );
}

export interface StatItem {
  key?: string;
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  /** 提供时统计卡可点击（如跳转到对应模块）。 */
  onClick?: () => void;
}

export interface StatCardsProps {
  items: StatItem[];
  /** 单卡最小宽度，决定自适应列数。 */
  minWidth?: number;
  gap?: number;
  style?: CSSProperties;
}

/** 统计卡组：标签 + 数值 + 提示的自适应卡片网格，替代各页自拼的指标卡。 */
export function StatCards({ items, minWidth = 160, gap = 12, style }: StatCardsProps) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}px, 1fr))`,
        gap,
        ...style
      }}
    >
      {items.map((item) => (
        <Card
          key={item.key ?? String(item.label)}
          size="small"
          hoverable={Boolean(item.onClick)}
          onClick={item.onClick}
          styles={{ body: { padding: '14px 16px' } }}
        >
          <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
            {item.label}
          </Typography.Text>
          <div style={{ fontSize: 26, fontWeight: 600, lineHeight: '34px' }}>{item.value}</div>
          {item.hint ? (
            <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
              {item.hint}
            </Typography.Text>
          ) : null}
        </Card>
      ))}
    </div>
  );
}

/** 详情抽屉：统一响应式宽度与关闭即销毁行为，用于记录详情、字段配置等侧滑场景。 */
export function DetailDrawer({
  width = 'min(720px, calc(100vw - 48px))',
  destroyOnHidden = true,
  ...rest
}: DrawerProps) {
  return <Drawer width={width} destroyOnHidden={destroyOnHidden} {...rest} />;
}

export type StatusTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

/** 语义色标签的配色表：浅底、描边、文字、圆点四件套全部取自令牌。 */
function tonePalette(tone: StatusTone): { bg: string; border: string; text: string; dot: string } {
  switch (tone) {
    case 'success':
      return {
        bg: tokens.colorSuccessBg,
        border: tokens.colorSuccessBorder,
        text: tokens.colorSuccessText,
        dot: tokens.colorSuccess
      };
    case 'warning':
      return {
        bg: tokens.colorWarningBg,
        border: tokens.colorWarningBorder,
        text: tokens.colorWarningText,
        dot: tokens.colorWarning
      };
    case 'error':
      return {
        bg: tokens.colorErrorBg,
        border: tokens.colorErrorBorder,
        text: tokens.colorErrorText,
        dot: tokens.colorError
      };
    case 'info':
      return {
        bg: tokens.colorPrimaryBg,
        border: tokens.colorPrimaryBorder,
        text: tokens.colorPrimaryActive,
        dot: tokens.colorPrimary
      };
    default:
      return {
        bg: tokens.colorFillTertiary,
        border: tokens.colorBorder,
        text: tokens.colorTextSecondary,
        dot: tokens.colorTextTertiary
      };
  }
}

export interface StatusTagProps {
  tone?: StatusTone;
  /** 是否在文字前展示状态圆点（圆点用亮色，文字用同色相压深）。 */
  dot?: boolean;
  children: ReactNode;
  style?: CSSProperties;
}

/** 语义色标签：状态浅底 + 描边 + 压深文字，替代各页手拼的 Tag 配色。 */
export function StatusTag({ tone = 'neutral', dot = false, children, style }: StatusTagProps) {
  const palette = tonePalette(tone);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 22,
        paddingInline: 8,
        borderRadius: tokens.radiusLg,
        border: `1px solid ${palette.border}`,
        background: palette.bg,
        color: palette.text,
        fontSize: tokens.fontSizeSm,
        fontWeight: 500,
        lineHeight: '20px',
        whiteSpace: 'nowrap',
        ...style
      }}
    >
      {dot ? (
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: palette.dot,
            display: 'inline-block',
            flexShrink: 0
          }}
        />
      ) : null}
      {children}
    </span>
  );
}

export interface LabeledSelectOption {
  value: string | number;
  label: ReactNode;
  disabled?: boolean;
}

export interface LabeledSelectProps {
  /** 控件内的字段名（如「发布状态」「负责人」）。 */
  label: ReactNode;
  value?: string | number;
  options: LabeledSelectOption[];
  onChange?: (value: string | number) => void;
  width?: number | string;
  allowClear?: boolean;
  placeholder?: string;
  /** 下拉层宽度，缺省与控件同宽。 */
  popupWidth?: number;
  style?: CSSProperties;
}

/** 带 label 的筛选控件：label 次级色 12px、值 500 字重，统一设计稿下拉筛选样式。 */
export function LabeledSelect({
  label,
  value,
  options,
  onChange,
  width = 208,
  allowClear,
  placeholder,
  popupWidth,
  style
}: LabeledSelectProps) {
  return (
    <Select
      value={value}
      style={{ width, ...style }}
      onChange={(next) => onChange?.(next)}
      allowClear={allowClear}
      placeholder={placeholder}
      options={options}
      popupMatchSelectWidth={popupWidth ?? true}
      labelRender={({ label: current }) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ color: tokens.colorTextSecondary, fontSize: tokens.fontSizeSm }}>{label}</span>
          <span style={{ fontWeight: 500 }}>{current}</span>
        </span>
      )}
    />
  );
}

export interface SectionHeaderProps {
  title: ReactNode;
  /** 计数；缺省时不渲染计数与发丝线。 */
  count?: number;
  /** 计数文案，默认「N 个」。 */
  countText?: string;
  style?: CSSProperties;
}

/** 分区头：标题 + 等宽计数 + 横向发丝线，用于画廊分组与设置页分段。 */
export function SectionHeader({ title, count, countText, style }: SectionHeaderProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, margin: '22px 0 12px', ...style }}>
      <span style={{ fontSize: tokens.fontSizeMd, fontWeight: 600 }}>{title}</span>
      {typeof count === 'number' ? (
        <span
          style={{
            fontFamily: tokens.fontFamilyMono,
            fontSize: tokens.fontSizeSm,
            color: tokens.colorTextTertiary
          }}
        >
          {countText ?? `${count} 个`}
        </span>
      ) : null}
      <div style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
    </div>
  );
}

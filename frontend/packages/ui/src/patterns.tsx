import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode
} from 'react';
import { Card, Drawer, Typography, type DrawerProps } from 'antd';
import { CheckOutlined, DownOutlined } from '@ant-design/icons';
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
  /** 下拉项主文案（不含计数）。 */
  label: ReactNode;
  /** 下拉项右侧等宽计数，选中时随文案一起转主色。 */
  count?: ReactNode;
  /** 下拉项左侧 20px 圆形头像内容（如负责人首字）。 */
  avatar?: ReactNode;
  /** 触发器中显示的值；缺省用 label。 */
  displayLabel?: ReactNode;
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

/** 同组菜单共享：同一时刻只展开一个，与设计稿 closeMenus 行为一致。 */
const labeledMenuClosers = new Set<() => void>();
function closeAllLabeledMenus() {
  labeledMenuClosers.forEach((close) => close());
}

/**
 * 带 label 的筛选控件：复刻 daos-app-center.html 的 .dd-btn / .dd-menu / .dd-item。
 * 触发器 32px 高、13px 字；label 用高对比次级色，值 500 字重且选中非默认项时转主色；
 * 下拉项 32px 高，含选中对勾、可选头像、右侧等宽计数。色值全部来自 tokens（内联注入 CSS 变量），
 * hover 态由 console 的 app.css 用同名变量定义，避免写死色值。
 */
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = () => setOpen(false);
    labeledMenuClosers.add(close);
    const onDocClick = (event: globalThis.MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      labeledMenuClosers.delete(close);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const selected = options.find((option) => option.value === value);
  const displayValue = selected ? selected.displayLabel ?? selected.label : null;
  // 设计稿：值不是首项（默认「全部」）时，触发器值转主色。
  const first = options[0];
  const active =
    value !== undefined && value !== null && first !== undefined && value !== first.value;

  const toggle = (event: ReactMouseEvent) => {
    event.stopPropagation();
    const nextOpen = !open;
    closeAllLabeledMenus();
    setOpen(nextOpen);
  };

  const pick = (option: LabeledSelectOption) => {
    if (option.disabled) return;
    onChange?.(option.value);
    closeAllLabeledMenus();
  };

  const cssVars = {
    '--dd-t1': tokens.colorTextPrimary,
    '--dd-t2': tokens.colorTextSecondaryStrong,
    '--dd-t3': tokens.colorTextTertiaryStrong,
    '--dd-border': tokens.colorBorder,
    '--dd-fill': tokens.colorFillTertiary,
    '--dd-surface': tokens.colorBgContainer,
    '--dd-primary': tokens.colorPrimary,
    '--dd-radius-s': `${tokens.radiusSm}px`,
    '--dd-radius-m': `${tokens.radiusMd}px`,
    '--dd-shadow': tokens.shadowSecondary,
    '--dd-mono': tokens.fontFamilyMono
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className="daos-dd"
      style={{ position: 'relative', width, ...style, ...cssVars }}
    >
      <button
        type="button"
        className={`daos-dd-btn${active ? ' act' : ''}${open ? ' open' : ''}`}
        onClick={toggle}
        style={{
          height: 32,
          width: '100%',
          border: '1px solid var(--dd-border)',
          borderRadius: 'var(--dd-radius-s)',
          padding: '0 10px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 13,
          color: 'var(--dd-t1)',
          background: 'var(--dd-surface)',
          fontFamily: 'inherit',
          cursor: 'pointer'
        }}
      >
        <span className="daos-dd-dl" style={{ color: 'var(--dd-t2)', fontSize: 13, flex: 'none' }}>
          {label}
        </span>
        <span
          className="daos-dd-dv"
          style={{
            fontWeight: 500,
            color: active ? 'var(--dd-primary)' : 'var(--dd-t1)',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {displayValue ?? placeholder}
        </span>
        {allowClear && active ? (
          <span
            role="button"
            tabIndex={-1}
            onClick={(event) => {
              event.stopPropagation();
              if (options[0]) onChange?.(options[0].value);
              closeAllLabeledMenus();
            }}
            style={{ color: 'var(--dd-t3)', display: 'inline-flex', marginLeft: 'auto', cursor: 'pointer' }}
          >
            ×
          </span>
        ) : (
          <DownOutlined style={{ fontSize: 14, color: 'var(--dd-t3)', flex: 'none' }} />
        )}
      </button>
      {open ? (
        <div
          className="daos-dd-menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            minWidth: popupWidth ?? width,
            background: 'var(--dd-surface)',
            border: '1px solid var(--dd-border)',
            borderRadius: 'var(--dd-radius-m)',
            boxShadow: 'var(--dd-shadow)',
            padding: 4,
            zIndex: 1050
          }}
        >
          {options.map((option) => {
            const on = option.value === value;
            return (
              <button
                key={String(option.value)}
                type="button"
                disabled={option.disabled}
                className={`daos-dd-item${on ? ' on' : ''}`}
                onClick={() => pick(option)}
                style={{
                  width: '100%',
                  height: 32,
                  border: 'none',
                  borderRadius: 'var(--dd-radius-s)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0 10px',
                  fontSize: 13,
                  color: on ? 'var(--dd-primary)' : 'var(--dd-t1)',
                  fontWeight: on ? 500 : 400,
                  background: 'transparent',
                  fontFamily: 'inherit',
                  cursor: option.disabled ? 'not-allowed' : 'pointer'
                }}
              >
                <span className="daos-dd-chk" style={{ width: 14, flex: 'none', color: 'var(--dd-primary)' }}>
                  {on ? <CheckOutlined style={{ fontSize: 14 }} /> : null}
                </span>
                {option.avatar ? (
                  <span
                    className="daos-dd-oav"
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      background: 'var(--dd-fill)',
                      border: '1px solid var(--dd-border)',
                      color: 'var(--dd-t2)',
                      fontSize: 12,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flex: 'none'
                    }}
                  >
                    {option.avatar}
                  </span>
                ) : null}
                <span
                  style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {option.label}
                </span>
                {option.count != null ? (
                  <span
                    className="daos-dd-cnt"
                    style={{
                      marginLeft: 'auto',
                      fontFamily: 'var(--dd-mono)',
                      fontSize: 12,
                      color: on ? 'var(--dd-primary)' : 'var(--dd-t3)'
                    }}
                  >
                    {option.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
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

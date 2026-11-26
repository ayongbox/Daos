/**
 * 设计令牌唯一来源。业务包禁止写死色值与圆角。
 */
export const tokens = {
  colorPrimary: '#2563EB',
  colorPrimaryHover: '#3B82F6',
  colorPrimaryActive: '#1D4ED8',
  colorPrimaryBg: '#EFF6FF',
  colorPrimaryBorder: '#BFDBFE',
  colorSuccess: '#16A34A',
  colorSuccessText: '#15803D',
  colorSuccessBg: '#F0FDF4',
  colorSuccessBorder: '#BBF7D0',
  colorWarning: '#F59E0B',
  colorWarningText: '#92400E',
  colorWarningBg: '#FFFBEB',
  colorWarningBorder: '#FDE68A',
  colorError: '#EF4444',
  colorErrorText: '#B91C1C',
  colorErrorBg: '#FEF2F2',
  colorErrorBorder: '#FECACA',
  colorBgLayout: '#F5F7FA',
  colorBgContainer: '#FFFFFF',
  colorFillTertiary: '#F5F7FA',
  colorTextPrimary: '#111827',
  colorTextSecondary: '#6B7280',
  colorTextTertiary: '#9CA3AF',
  // B1 应用中心设计稿：浅底次要/三级文字的对比度下限档（≥4.5:1），用于筛选控件与输入框占位/图标。
  colorTextSecondaryStrong: '#4B5563',
  colorTextTertiaryStrong: '#5A6472',
  colorTextDisabled: '#D1D5DB',
  colorTextInverse: '#FFFFFF',
  colorBorder: '#E5E7EB',
  // 七族字段色谱：只用于模板卡「含 N 个字段类型」拆解的 8px 圆点，不用于应用卡整体。
  colorFieldFamilyText: '#2F6E76',
  colorFieldFamilyNumber: '#6E7435',
  colorFieldFamilyDate: '#8F6A2E',
  colorFieldFamilySelect: '#A85446',
  colorFieldFamilyMember: '#96566E',
  colorFieldFamilyRelation: '#5F5A9E',
  colorFieldFamilyCalc: '#576272',
  // 深色代码坞（DDL / 迁移 SQL）专用色板，与页面浅色主题分离。
  colorDockBg: '#1F2329',
  colorDockSurface: '#2B303B',
  colorDockBorder: '#2B303B',
  colorDockText: '#F3F4F6',
  colorDockTextSecondary: '#8E97A6',
  colorDockTextTertiary: '#9CA3AF',
  colorDockKeyword: '#60A5FA',
  // ERD 画布（数据建模设计器）深色画布色板：#111827 灰阶序列仅换明度，画布暗、物件亮。
  colorCanvasBg: '#181C23',
  colorCanvasDot: '#2B303B',
  colorCanvasLine: '#C9D0DA',
  colorCanvasLabelBg: '#232937',
  colorCanvasLabelBorder: '#3D4657',
  colorCanvasElevated: '#333B47',
  colorCanvasElevatedBorder: '#4B5566',
  radiusSm: 6,
  radiusMd: 8,
  radiusLg: 12,
  fontSizeSm: 12,
  fontSizeMd: 14,
  fontSizeLg: 16,
  fontSizeHeading: 18,
  controlHeight: 36,
  headerHeight: 56,
  toolbarHeight: 48,
  statusBarHeight: 32,
  siderWidth: 240,
  fontFamily: '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif',
  fontFamilyMono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  shadowSecondary: '0 2px 8px rgba(31,35,41,0.08)',
  // 深色画布上的浮起阴影：深底用纯黑透明，保持「画布暗下去、物件亮起来」的明度关系。
  shadowDark: '0 2px 8px rgba(0,0,0,0.35)',
  shadowDarkHover: '0 4px 16px rgba(0,0,0,0.45)'
} as const;

export type UiSize = 'small' | 'middle' | 'large';
export type ThemeTokens = typeof tokens;

// 四态基础组件（加载骨架屏 / 空态 / 错误态 / 无权限），与令牌同包发布，保证只消费 tokens。
export * from './states';

// 通用业务组件（页头 / 工具行 / 统计卡组 / 详情抽屉），沉淀各页重复布局模式。
export * from './patterns';

// 表单交互组件（弹窗表单），收敛各页 Modal + Form 提交样板。
export * from './forms';

// 通用图标体系（注册表 / 图标盒 / 图标选择器），供应用、页面菜单等各业务复用。
export * from './icons';

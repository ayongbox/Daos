import { tokens } from '@daos/ui';

export const MONO = tokens.fontFamilyMono;

/** hover 才出操作、卡片悬停描边：内联样式做不了 hover，统一放一个样式块。 */
export const HOVER_CSS = `
.dw-card:hover,.dw-entry:hover,.dw-stat:hover{border-color:#D1D5DB;box-shadow:0 2px 8px rgba(31,35,41,.08)}
.dw-entry .ehint{opacity:0;transition:opacity .15s ease-out}
.dw-entry:hover .ehint{opacity:1}
.dw-card .card-acts{opacity:0;transition:opacity .15s ease-out}
.dw-card:hover .card-acts{opacity:1}
.dw-warnclick:hover{background:#F5F7FA;text-decoration:underline}
.dw-link:hover{background:#EFF6FF}
`;

export const btnStyle = {
  height: 36,
  padding: '0 16px',
  borderRadius: 6,
  fontSize: 14,
  fontWeight: 500,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: `all 0.15s`
} as const;

export const btnGhostStyle = {
  border: `1px solid ${tokens.colorBorder}`,
  background: tokens.colorBgContainer,
  color: tokens.colorTextPrimary
} as const;

export const btnPrimaryStyle = {
  border: 'none',
  background: tokens.colorPrimary,
  color: '#fff'
} as const;

export const tbtnStyle = {
  width: 36,
  height: 36,
  borderRadius: 6,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: tokens.colorTextSecondary,
  border: `1px solid ${tokens.colorBorder}`,
  background: tokens.colorBgContainer,
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: `all 0.15s`
} as const;

export const pubHintStyle = {
  position: 'absolute' as const,
  right: 20,
  bottom: 8,
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  border: 'none',
  background: 'none',
  padding: 0,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 12,
  color: tokens.colorWarningText
};

export const pageCardStyle = {
  position: 'relative' as const,
  background: tokens.colorBgContainer,
  border: `1px solid ${tokens.colorBorder}`,
  borderRadius: tokens.radiusMd,
  padding: 14,
  cursor: 'pointer',
  transition: `border-color 0.15s, box-shadow 0.15s`
};

export const pcIconStyle = {
  width: 40,
  height: 40,
  borderRadius: tokens.radiusSm,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: 'none'
} as const;

export const pcCodeStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 12,
  color: tokens.colorTextSecondary,
  marginTop: 3
} as const;

export const blocksStyle = {
  display: 'flex',
  flexWrap: 'wrap' as const,
  gap: 6,
  marginTop: 10
};

export const bchipStyle = {
  height: 20,
  padding: '0 8px',
  borderRadius: 10,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  color: tokens.colorTextSecondary,
  fontFamily: MONO,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5
} as const;

export const bdStyle = {
  width: 6,
  height: 6,
  borderRadius: '50%',
  background: '#5F5A9E',
  flex: 'none'
} as const;

export const fmarkStyle = {
  height: 20,
  padding: '0 8px',
  borderRadius: 10,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  color: tokens.colorTextSecondary,
  fontFamily: MONO,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5
} as const;

export const cardEmptyStyle = {
  padding: '24px 0',
  textAlign: 'center' as const,
  fontSize: 13,
  color: tokens.colorTextTertiary
};

export const actBtnStyle = {
  height: 28,
  padding: '0 10px',
  borderRadius: 6,
  border: `1px solid ${tokens.colorBorder}`,
  background: tokens.colorBgContainer,
  color: tokens.colorTextPrimary,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  cursor: 'pointer',
  fontFamily: 'inherit'
} as const;

export const linkBtnStyle = {
  border: 'none',
  background: 'none',
  padding: '4px 8px',
  borderRadius: 4,
  fontSize: 13,
  color: tokens.colorPrimary,
  cursor: 'pointer',
  fontFamily: 'inherit'
} as const;

export const warnClickStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  border: 'none',
  background: 'none',
  padding: '2px 8px',
  borderRadius: 4,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 13,
  color: tokens.colorWarningText
} as const;

export const eIconStyle = {
  width: 28,
  height: 28,
  borderRadius: 6,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: tokens.colorTextSecondary,
  flex: 'none'
} as const;

export const eHintStyle = {
  position: 'absolute' as const,
  top: 10,
  right: 10,
  height: 20,
  padding: '0 7px',
  borderRadius: 10,
  background: tokens.colorFillTertiary,
  border: `1px solid ${tokens.colorBorder}`,
  color: tokens.colorTextSecondary,
  fontFamily: MONO,
  fontSize: 12,
  display: 'inline-flex',
  alignItems: 'center'
} as const;

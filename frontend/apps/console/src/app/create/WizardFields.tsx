import type { ReactNode } from 'react';
import { CheckCircleOutlined, WarningOutlined } from '@ant-design/icons';
import { tokens } from '@daos/ui';

export function FieldLabel({ text, required }: { text: string; required?: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        marginBottom: 6,
        fontSize: 13,
        fontWeight: 500,
        color: tokens.colorTextPrimary
      }}
    >
      {required ? (
        <span
          style={{
            width: 4,
            height: 4,
            borderRadius: '50%',
            background: tokens.colorError,
            flexShrink: 0
          }}
        />
      ) : null}
      {text}
    </div>
  );
}

export function ErrorText({ children }: { children: string }) {
  return (
    <div
      style={{
        marginTop: 6,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        fontSize: tokens.fontSizeSm,
        color: tokens.colorErrorText
      }}
    >
      <WarningOutlined style={{ color: tokens.colorError }} />
      {children}
    </div>
  );
}

export function HintText({ children }: { children: ReactNode }) {
  return (
    <div style={{ marginTop: 6, fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondary }}>
      {children}
    </div>
  );
}

export function ImportRow({
  tone,
  children
}: {
  tone: 'success' | 'warning' | 'error';
  children: ReactNode;
}) {
  const palette =
    tone === 'success'
      ? {
          bg: tokens.colorSuccessBg,
          text: tokens.colorSuccessText,
          icon: tokens.colorSuccess,
          top: undefined
        }
      : tone === 'warning'
        ? {
            bg: tokens.colorWarningBg,
            text: tokens.colorWarningText,
            icon: tokens.colorWarning,
            top: `1px solid ${tokens.colorWarningBorder}`
          }
        : {
            bg: tokens.colorErrorBg,
            text: tokens.colorErrorText,
            icon: tokens.colorError,
            top: undefined
          };
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 14px',
        background: palette.bg,
        color: palette.text,
        borderTop: palette.top,
        fontSize: tokens.fontSizeMd,
        lineHeight: 1.6
      }}
    >
      {tone === 'success' ? (
        <CheckCircleOutlined style={{ color: palette.icon, flexShrink: 0 }} />
      ) : (
        <WarningOutlined style={{ color: palette.icon, flexShrink: 0 }} />
      )}
      <span style={{ minWidth: 0 }}>{children}</span>
    </div>
  );
}

export function ResultDivider() {
  return (
    <span
      style={{ width: 1, height: 12, background: tokens.colorBorder, flexShrink: 0, margin: '0 2px' }}
    />
  );
}

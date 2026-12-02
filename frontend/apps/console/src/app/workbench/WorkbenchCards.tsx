import type { ReactNode } from 'react';
import { CopyOutlined, DownOutlined, EditOutlined } from '@ant-design/icons';
import { tokens } from '@daos/ui';
import { actBtnStyle, cardEmptyStyle, eHintStyle, eIconStyle } from './workbenchStyles';

export function Badge({ tone, children }: { tone: 'pub' | 'draft'; children: ReactNode }) {
  const published = tone === 'pub';
  return (
    <span
      style={{
        height: 22,
        padding: '0 8px',
        borderRadius: 11,
        fontSize: 12,
        fontWeight: 500,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        border: `1px solid ${published ? tokens.colorSuccessBorder : tokens.colorWarningBorder}`,
        background: published ? tokens.colorSuccessBg : tokens.colorWarningBg,
        color: published ? tokens.colorSuccessText : tokens.colorWarningText,
        flex: 'none'
      }}
    >
      <i
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          flex: 'none',
          background: published ? tokens.colorSuccess : tokens.colorWarning
        }}
      />
      {children}
    </span>
  );
}

export function StatCard({
  icon,
  label,
  value,
  hint,
  tone,
  onClick
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint: string;
  tone?: 'warning';
  onClick?: () => void;
}) {
  return (
    <div
      className="dw-stat"
      onClick={onClick}
      style={{
        background: tone === 'warning' ? tokens.colorWarningBg : tokens.colorBgContainer,
        border: `1px solid ${tone === 'warning' ? tokens.colorWarningBorder : tokens.colorBorder}`,
        borderRadius: tokens.radiusMd,
        padding: '12px 16px',
        cursor: 'pointer',
        transition: `border-color 0.15s, box-shadow 0.15s`,
        minWidth: 0
      }}
    >
      <div
        style={{
          fontSize: 13,
          color: tone === 'warning' ? tokens.colorWarningText : tokens.colorTextSecondary,
          display: 'flex',
          alignItems: 'center',
          gap: 6
        }}
      >
        <span style={{ color: tone === 'warning' ? tokens.colorWarning : tokens.colorTextTertiary, fontSize: 12 }}>
          {icon}
        </span>
        {label}
      </div>
      <div
        style={{
          fontSize: 18,
          fontWeight: 600,
          marginTop: 2,
          color: tone === 'warning' ? tokens.colorWarningText : tokens.colorTextPrimary
        }}
      >
        {value}
      </div>
      <div
        style={{
          fontSize: 12,
          color: tokens.colorTextSecondary,
          marginTop: 2,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }}
      >
        {hint}
      </div>
    </div>
  );
}

export function EntryCard({
  icon,
  name,
  desc,
  hint,
  disabled,
  onClick
}: {
  icon: ReactNode;
  name: string;
  desc: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="dw-entry"
      onClick={disabled ? undefined : onClick}
      style={{
        position: 'relative',
        background: tokens.colorBgContainer,
        border: `1px solid ${tokens.colorBorder}`,
        borderRadius: tokens.radiusMd,
        padding: '12px 14px',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.55 : 1,
        transition: `border-color 0.15s, box-shadow 0.15s`
      }}
    >
      {hint ? (
        <span className="ehint" style={eHintStyle}>
          {hint}
        </span>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={eIconStyle}>{icon}</span>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{name}</span>
      </div>
      <div style={{ fontSize: 12, color: tokens.colorTextSecondary, marginTop: 6, lineHeight: 1.5 }}>{desc}</div>
    </div>
  );
}

export function GroupCard({
  title,
  count,
  folded,
  onFold,
  empty,
  grid,
  children
}: {
  title: string;
  count: number;
  folded: boolean;
  onFold: () => void;
  empty: string;
  grid?: boolean;
  children: ReactNode;
}) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ height: 34, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <button
          type="button"
          onClick={onFold}
          style={{
            border: 'none',
            background: 'none',
            padding: 0,
            cursor: 'pointer',
            color: tokens.colorTextSecondary,
            display: 'flex',
            transform: folded ? 'rotate(-90deg)' : 'none',
            transition: `transform 0.15s`
          }}
        >
          <DownOutlined style={{ fontSize: 11 }} />
        </button>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
        <span style={{ fontSize: 12, color: tokens.colorTextSecondary }}>{count} 个</span>
        <span style={{ flex: 1, height: 1, background: tokens.colorBorder }} />
      </div>
      {!folded ? (
        count === 0 ? (
          <div style={cardEmptyStyle}>{empty}</div>
        ) : (
          <div
            style={
              grid
                ? { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }
                : { display: 'flex', flexDirection: 'column', gap: 12 }
            }
          >
            {children}
          </div>
        )
      ) : null}
    </div>
  );
}

export function CardActions({ onEdit, onCopy }: { onEdit: () => void; onCopy: () => void }) {
  return (
    <div
      className="card-acts"
      style={{
        position: 'absolute',
        top: 10,
        right: 10,
        display: 'flex',
        gap: 6
      }}
    >
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onEdit();
        }}
        style={actBtnStyle}
      >
        <EditOutlined style={{ fontSize: 12 }} />
        编辑
      </button>
      <button
        type="button"
        title="复制 code"
        onClick={(event) => {
          event.stopPropagation();
          onCopy();
        }}
        style={{ ...actBtnStyle, width: 28, padding: 0, justifyContent: 'center' }}
      >
        <CopyOutlined style={{ fontSize: 12 }} />
      </button>
    </div>
  );
}

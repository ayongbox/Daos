import { Tag } from 'antd';
import dayjs from 'dayjs';
import { tokens } from '@daos/ui';
import type { ReleaseCheckStatus } from '../api';

const MIGRATION_STATUS: Record<string, string> = {
  APPLIED: '已应用',
  FAILED: '失败',
  CANCELLED: '已停止',
  ROLLED_BACK: '已回滚'
};

export function formatTime(value?: string | null) {
  return value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-';
}

export function CheckStatusTag({ status }: { status: ReleaseCheckStatus }) {
  const pass = status === 'PASS';
  const warning = status === 'WARNING';
  return (
    <Tag
      style={{
        marginInlineEnd: 0,
        color: pass
          ? tokens.colorSuccessText
          : warning
            ? tokens.colorWarningText
            : tokens.colorErrorText,
        background: pass
          ? tokens.colorSuccessBg
          : warning
            ? tokens.colorWarningBg
            : tokens.colorErrorBg,
        borderColor: pass
          ? tokens.colorSuccessBorder
          : warning
            ? tokens.colorWarningBorder
            : tokens.colorErrorBorder
      }}
    >
      {pass ? '通过' : warning ? '警告' : '阻断'}
    </Tag>
  );
}

export function MigrationStatusTag({ status }: { status: string }) {
  const success = status === 'APPLIED';
  const stopped = status === 'CANCELLED' || status === 'ROLLED_BACK';
  return (
    <Tag
      style={{
        color: success
          ? tokens.colorSuccessText
          : stopped
            ? tokens.colorWarningText
            : tokens.colorErrorText,
        background: success
          ? tokens.colorSuccessBg
          : stopped
            ? tokens.colorWarningBg
            : tokens.colorErrorBg,
        borderColor: success
          ? tokens.colorSuccessBorder
          : stopped
            ? tokens.colorWarningBorder
            : tokens.colorErrorBorder
      }}
    >
      {MIGRATION_STATUS[status] ?? status}
    </Tag>
  );
}

export function StepRiskTag({ operation }: { operation: string }) {
  const destructive = operation.includes('DROP');
  const warning = !destructive && ['ALTER', 'CHANGE', 'RENAME'].some((keyword) => operation.includes(keyword));
  return (
    <Tag
      style={{
        color: destructive
          ? tokens.colorErrorText
          : warning
            ? tokens.colorWarningText
            : tokens.colorSuccessText,
        background: destructive
          ? tokens.colorErrorBg
          : warning
            ? tokens.colorWarningBg
            : tokens.colorSuccessBg,
        borderColor: destructive
          ? tokens.colorErrorBorder
          : warning
            ? tokens.colorWarningBorder
            : tokens.colorSuccessBorder
      }}
    >
      {destructive ? '破坏性' : warning ? '需关注' : '低风险'}
    </Tag>
  );
}

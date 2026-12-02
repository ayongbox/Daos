import { App as AntApp, Button, Card, Space, Typography } from 'antd';
import { CopyOutlined } from '@ant-design/icons';
import { tokens } from '@daos/ui';
import { errorText, type MigrationStep } from '../api';
import { StepRiskTag } from './ReleaseTags';

export type SqlMode = 'forward' | 'rollback';

export function SqlScript({ sql }: { sql: string }) {
  const { message } = AntApp.useApp();
  const lines = (sql.trim() || '-- 无可用 SQL').split('\n');

  async function copySql() {
    try {
      await navigator.clipboard.writeText(sql);
      message.success('SQL 已复制');
    } catch (cause) {
      const text = errorText(cause, 'SQL 复制失败');
      if (text) message.error(text);
    }
  }

  return (
    <div
      style={{
        overflow: 'hidden',
        background: tokens.colorDockBg,
        border: `1px solid ${tokens.colorDockBorder}`,
        borderRadius: tokens.radiusMd
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          padding: '4px 8px',
          borderBottom: `1px solid ${tokens.colorDockBorder}`,
          background: tokens.colorDockSurface
        }}
      >
        <Button
          type="text"
          size="small"
          icon={<CopyOutlined />}
          onClick={() => void copySql()}
          style={{ color: tokens.colorDockTextSecondary }}
        >
          复制 SQL
        </Button>
      </div>
      <div style={{ overflowX: 'auto', padding: '12px 0' }}>
        {lines.map((line, index) => (
          <div
            key={`${index}-${line}`}
            style={{
              display: 'flex',
              minWidth: 'max-content',
              fontFamily: tokens.fontFamilyMono,
              fontSize: tokens.fontSizeSm,
              lineHeight: '24px'
            }}
          >
            <span
              style={{
                width: 44,
                flex: '0 0 44px',
                paddingRight: 12,
                textAlign: 'right',
                userSelect: 'none',
                color: tokens.colorDockTextSecondary
              }}
            >
              {index + 1}
            </span>
            <span style={{ whiteSpace: 'pre', paddingRight: 20, color: tokens.colorDockText }}>
              {line || ' '}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SqlSteps({ steps, mode }: { steps: MigrationStep[]; mode: SqlMode }) {
  const rollbackOperations: Record<string, string> = {
    CREATE_TABLE: 'DROP_TABLE',
    ADD_COLUMN: 'DROP_COLUMN',
    CREATE_INDEX: 'DROP_INDEX',
    DROP_TABLE: 'CREATE_TABLE',
    DROP_COLUMN: 'ADD_COLUMN',
    DROP_INDEX: 'CREATE_INDEX'
  };
  return (
    <Space direction="vertical" size={12} style={{ width: '100%' }}>
      {steps.map((step, index) => (
        <Card
          key={`${index}-${step.operation}-${step.tableCode}-${step.objectName}`}
          size="small"
          title={
            <Space size={8} wrap>
              <Typography.Text code>{index + 1}</Typography.Text>
              <Typography.Text strong>{step.operation}</Typography.Text>
              <StepRiskTag
                operation={mode === 'rollback' ? rollbackOperations[step.operation] ?? step.operation : step.operation}
              />
            </Space>
          }
          extra={
            <Typography.Text type="secondary" style={{ fontFamily: tokens.fontFamilyMono }}>
              {step.tableCode || '-'} / {step.objectName || '-'}
            </Typography.Text>
          }
        >
          <SqlScript sql={mode === 'forward' ? step.forwardSql : step.rollbackSql} />
        </Card>
      ))}
    </Space>
  );
}

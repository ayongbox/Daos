import { useState } from 'react';
import { Button, Skeleton, Tooltip, Typography } from 'antd';
import { CopyOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { tokens } from '@daos/ui';
import type { SchemaApp } from '@daos/metadata';
import { errorText, type MigrationPlan, type MigrationRecord, type ReleaseView } from '../api';
import { DockCode } from './modelSql';

export interface ModelDockProps {
  app: SchemaApp;
  plan: MigrationPlan | null;
  history: MigrationRecord[];
  releases: ReleaseView[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}

const DOCK_BODY_H = 168;

function joinStatements(plan: MigrationPlan): string {
  return plan.steps
    .map((step) => `${step.forwardSql.trim().replace(/;$/, '')};`)
    .join('\n\n');
}

/**
 * 深色 DDL dock（设计稿 dir-2 迁移预览 dock）：画布底部、状态条之上、可折叠。
 * 专业人员展开看 SQL，业务人员收起；tabs = 迁移预览 / 索引与约束 / 版本历史。
 */
export function ModelDock(props: ModelDockProps) {
  const { app, plan, history, releases, loading, error, onRetry } = props;
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<'preview' | 'index' | 'history'>('preview');
  const [copied, setCopied] = useState(false);
  const sql = plan ? joinStatements(plan) : '';

  const copySql = async () => {
    await navigator.clipboard.writeText(sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const previewPane = loading ? (
    <Skeleton active paragraph={{ rows: 3 }} title={false} />
  ) : error ? (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: tokens.colorErrorText, fontSize: tokens.fontSizeSm }}>
      {errorText(error, '迁移预览加载失败')}
      <Button size="small" onClick={onRetry}>
        重试
      </Button>
    </div>
  ) : !plan || plan.steps.length === 0 ? (
    <div style={{ color: tokens.colorDockTextTertiary, fontSize: tokens.fontSizeSm }}>无待迁移语句 · 草稿结构与已应用版本一致</div>
  ) : (
    <DockCode sql={sql} />
  );

  const indexRows = app.tables.flatMap((table) => [
    ...table.indexes.map((index) => ({
      key: `idx-${index.id}`,
      table: table.code,
      name: index.name,
      detail: index.columns.join(' · '),
      tag: index.unique ? 'UNIQUE' : index.type
    })),
    ...table.relations.map((relation) => ({
      key: `rel-${relation.id}`,
      table: table.code,
      name: relation.code,
      detail: `${relation.displayName} → ${app.tables.find((t) => t.id === relation.targetTableId)?.code ?? relation.targetTableId}`,
      tag: `ON DELETE ${relation.onDelete}`
    }))
  ]);

  const constraintPane =
    indexRows.length === 0 ? (
      <div style={{ color: tokens.colorDockTextTertiary, fontSize: tokens.fontSizeSm }}>暂无索引与约束 · 在实体卡「更多」里添加</div>
    ) : (
      <div style={{ fontFamily: tokens.fontFamilyMono, fontSize: tokens.fontSizeSm }}>
        {indexRows.map((row) => (
          <div
            key={row.key}
            style={{ display: 'flex', gap: 12, alignItems: 'baseline', padding: '3px 4px', borderBottom: `1px solid ${tokens.colorDockBorder}` }}
          >
            <span style={{ color: tokens.colorDockText, width: 150, flex: 'none' }}>{row.name}</span>
            <span style={{ color: tokens.colorDockTextSecondary, width: 120, flex: 'none' }}>{row.table}</span>
            <span style={{ color: '#E5E7EB', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.detail}</span>
            <span style={{ color: tokens.colorDockKeyword, flex: 'none' }}>{row.tag}</span>
          </div>
        ))}
      </div>
    );

  const historyPane =
    history.length === 0 && releases.length === 0 ? (
      <div style={{ color: tokens.colorDockTextTertiary, fontSize: tokens.fontSizeSm }}>暂无版本历史 · 发布一次后这里会出现迁移记录</div>
    ) : (
      <div style={{ fontFamily: tokens.fontFamilyMono, fontSize: tokens.fontSizeSm }}>
        {releases.map((release) => (
          <div
            key={release.snapshotId}
            style={{ display: 'flex', gap: 12, alignItems: 'baseline', padding: '3px 4px', borderBottom: `1px solid ${tokens.colorDockBorder}` }}
          >
            <span style={{ color: tokens.colorDockKeyword, width: 90, flex: 'none' }}>v{release.releaseVersion}</span>
            <span style={{ color: tokens.colorDockText, width: 70, flex: 'none' }}>{release.active ? '生效中' : '历史'}</span>
            <span style={{ color: tokens.colorDockTextSecondary, width: 110, flex: 'none' }}>{release.createdBy || '—'}</span>
            <span style={{ color: tokens.colorDockTextTertiary, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {release.createdAt} {release.remark ? `· ${release.remark}` : ''}
            </span>
          </div>
        ))}
        {history.map((record) => (
          <div
            key={record.id}
            style={{ display: 'flex', gap: 12, alignItems: 'baseline', padding: '3px 4px', borderBottom: `1px solid ${tokens.colorDockBorder}` }}
          >
            <span style={{ color: tokens.colorDockTextSecondary, width: 90, flex: 'none' }}>迁移</span>
            <span style={{ color: tokens.colorDockText, width: 70, flex: 'none' }}>{record.status}</span>
            <span style={{ color: tokens.colorDockTextTertiary, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              v{record.fromVersion} → v{record.toVersion} · {record.stepCount} 步 · {record.operator || '—'} {record.createdAt}
            </span>
          </div>
        ))}
      </div>
    );

  const tabs: { key: 'preview' | 'index' | 'history'; label: string }[] = [
    { key: 'preview', label: '迁移预览' },
    { key: 'index', label: '索引与约束' },
    { key: 'history', label: '版本历史' }
  ];

  return (
    <div
      style={{
        flex: 'none',
        background: tokens.colorDockBg,
        borderTop: `1px solid ${tokens.colorDockBorder}`,
        color: tokens.colorDockText
      }}
    >
      <div style={{ height: 36, display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px' }}>
        <button
          type="button"
          aria-label={collapsed ? '展开 DDL dock' : '收起 DDL dock'}
          onClick={() => setCollapsed(!collapsed)}
          style={{ width: 22, height: 22, borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: tokens.colorDockTextTertiary, cursor: 'pointer', border: 'none', background: 'transparent' }}
        >
          {collapsed ? <RightOutlined style={{ fontSize: 10 }} /> : <DownOutlined style={{ fontSize: 10 }} />}
        </button>
        <span style={{ fontSize: tokens.fontSizeSm, color: tokens.colorDockTextTertiary, flex: 'none', letterSpacing: '.4px' }}>DDL</span>
        {collapsed ? (
          <span style={{ flex: 1, fontSize: tokens.fontSizeSm, color: tokens.colorDockTextSecondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {plan && plan.steps.length > 0 ? `${plan.steps.length} 条待迁移语句` : '无待迁移语句'} · 展开查看
          </span>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 2, flex: 1, minWidth: 0 }}>
              {tabs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  style={{
                    height: 26,
                    padding: '0 10px',
                    borderRadius: tokens.radiusSm,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: tokens.fontSizeSm,
                    fontWeight: tab === item.key ? 500 : 400,
                    color: tab === item.key ? tokens.colorDockKeyword : tokens.colorDockTextTertiary,
                    background: tab === item.key ? tokens.colorDockSurface : 'transparent'
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {copied ? (
              <Typography.Text style={{ color: tokens.colorDockKeyword, fontSize: tokens.fontSizeSm, flex: 'none' }}>已复制</Typography.Text>
            ) : null}
            <Tooltip title="复制 SQL">
              <Button size="small" type="text" icon={<CopyOutlined />} disabled={!sql} onClick={copySql} style={{ color: tokens.colorDockTextTertiary, flex: 'none' }} />
            </Tooltip>
          </>
        )}
      </div>
      {!collapsed ? (
        <div style={{ height: DOCK_BODY_H, overflow: 'auto', padding: '0 12px 10px' }}>
          {tab === 'preview' ? previewPane : tab === 'index' ? constraintPane : historyPane}
        </div>
      ) : null}
    </div>
  );
}

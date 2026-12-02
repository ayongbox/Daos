import { useEffect, useState } from 'react';
import { Button, Select, Switch, Tabs, Tag, Typography } from 'antd';
import { ArrowRightOutlined, DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { EmptyState, tokens } from '@daos/ui';
import { FIELD_TYPE_LABELS, type RelationConfig, type SchemaApp, type SchemaField, type SchemaTable } from '@daos/metadata';
import type { MigrationPlan, ReleaseView } from '../api';
import { DockCode } from './modelSql';
import { FIELD_FAMILY_COLOR } from '../shared/fieldFamily';

export type ModelSelection =
  | { kind: 'table'; tableId: string }
  | { kind: 'field'; tableId: string; fieldId: string }
  | null;

export interface ModelInspectorProps {
  app: SchemaApp;
  selection: ModelSelection;
  plan: MigrationPlan | null;
  releases: ReleaseView[];
  onPatchTable: (tableId: string, updater: (table: SchemaTable) => SchemaTable) => void;
  onPatchField: (tableId: string, fieldId: string, updater: (field: SchemaField) => SchemaField) => void;
  onEditField: (tableId: string, fieldId: string) => void;
  onAddField: (tableId: string) => void;
  onAddRelation: (tableId: string) => void;
  onAddIndex: (tableId: string) => void;
  onDeleteIndex: (tableId: string, indexId: string) => void;
  onDeleteRelation: (tableId: string, relationId: string) => void;
  onNavigateTable: (tableId: string) => void;
}

/** 受控输入：失焦 / Enter 提交，避免每键触发整树重写。 */
function CommitInput({ value, onCommit, placeholder }: { value: string; onCommit: (next: string) => void; placeholder?: string }) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <input
      value={local}
      placeholder={placeholder}
      onChange={(event) => setLocal(event.target.value)}
      onBlur={() => local !== value && onCommit(local)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
      style={{
        width: '100%',
        height: tokens.controlHeight - 8,
        padding: '0 8px',
        fontSize: tokens.fontSizeSm,
        border: `1px solid ${tokens.colorBorder}`,
        borderRadius: tokens.radiusSm,
        color: tokens.colorTextPrimary,
        outline: 'none'
      }}
    />
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 32 }}>
      <span style={{ width: 72, flex: 'none', fontSize: tokens.fontSizeSm, color: tokens.colorTextSecondaryStrong }}>{label}</span>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return (
    <Typography.Text code style={{ fontSize: 12 }}>
      {children}
    </Typography.Text>
  );
}

/**
 * 右侧检查器（300px）：属性 / 关系 / DDL / 版本四页签。
 * 属性可直接改显示名与约束开关；完整字段配置仍走字段抽屉。
 */
export function ModelInspector(props: ModelInspectorProps) {
  const { app, selection, plan, releases } = props;
  const table = selection
    ? app.tables.find((entry) => entry.id === selection.tableId) ?? null
    : null;
  const field =
    selection && selection.kind === 'field' && table
      ? table.fields.find((entry) => entry.id === selection.fieldId) ?? null
      : null;

  const patchFieldConstraints = (patch: Partial<SchemaField['constraints']>) => {
    if (!table || !field) return;
    props.onPatchField(table.id, field.id, (prev) => ({ ...prev, constraints: { ...prev.constraints, ...patch } }));
  };

  const propertyPane = !table ? (
    <EmptyState
      title="未选中对象"
      description="在画布或对象树中选择数据表或字段"
      compact
    />
  ) : field ? (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
      <Row label="显示名">
        <CommitInput value={field.displayName} onCommit={(next) => props.onPatchField(table.id, field.id, (prev) => ({ ...prev, displayName: next }))} />
      </Row>
      <Row label="编码">
        <Mono>{field.code}</Mono>
      </Row>
      <Row label="类型">
        <Tag
          style={{ marginInlineEnd: 0, borderRadius: 10 }}
          icon={
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                background: FIELD_FAMILY_COLOR[field.logicalType] ?? tokens.colorFieldFamilyCalc,
                display: 'inline-block'
              }}
            />
          }
        >
          {FIELD_TYPE_LABELS[field.logicalType] ?? field.logicalType}
        </Tag>
      </Row>
      <Row label="必填">
        <Switch size="small" checked={field.constraints.required} onChange={(next) => patchFieldConstraints({ required: next })} />
      </Row>
      <Row label="唯一">
        <Switch size="small" checked={field.constraints.unique} onChange={(next) => patchFieldConstraints({ unique: next })} />
      </Row>
      <Row label="占位提示">
        <CommitInput
          value={field.ui?.placeholder ?? ''}
          placeholder="空"
          onCommit={(next) => props.onPatchField(table.id, field.id, (prev) => ({ ...prev, ui: { ...prev.ui, placeholder: next || null } }))}
        />
      </Row>
      <Row label="帮助文字">
        <CommitInput
          value={field.ui?.helpText ?? ''}
          placeholder="空"
          onCommit={(next) => props.onPatchField(table.id, field.id, (prev) => ({ ...prev, ui: { ...prev.ui, helpText: next || null } }))}
        />
      </Row>
      <Button block icon={<EditOutlined />} onClick={() => props.onEditField(table.id, field.id)}>
        打开完整配置
      </Button>
    </div>
  ) : (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
      <Row label="显示名">
        <CommitInput value={table.displayName} onCommit={(next) => props.onPatchTable(table.id, (prev) => ({ ...prev, displayName: next }))} />
      </Row>
      <Row label="编码">
        <Mono>{table.code}</Mono>
      </Row>
      <Row label="主名称字段">
        <Select
          size="small"
          style={{ width: '100%' }}
          value={table.nameFieldId ?? undefined}
          placeholder="未设置"
          options={table.fields
            .filter((entry) => !entry.system && !entry.deleted)
            .map((entry) => ({ value: entry.id, label: entry.displayName }))}
          onChange={(next) => props.onPatchTable(table.id, (prev) => ({ ...prev, nameFieldId: next }))}
        />
      </Row>
      <Row label="共享数据">
        <Switch size="small" checked={table.shareable} onChange={(next) => props.onPatchTable(table.id, (prev) => ({ ...prev, shareable: next }))} />
      </Row>
      <Row label="规模">
        <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
          {table.fields.filter((entry) => !entry.system && !entry.deleted).length} 字段 · {table.indexes.length} 索引 · {table.relations.length} 关联
        </Typography.Text>
      </Row>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
          <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm, flex: 1 }}>
            索引
          </Typography.Text>
          <Button size="small" type="text" icon={<PlusOutlined />} onClick={() => props.onAddIndex(table.id)}>
            添加索引
          </Button>
        </div>
        {table.indexes.map((index) => (
          <div
            key={index.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 8px',
              background: tokens.colorFillTertiary,
              borderRadius: tokens.radiusSm,
              marginBottom: 4
            }}
          >
            <span
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: tokens.fontSizeSm,
                color: tokens.colorTextPrimary,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {index.name}
              <span style={{ color: tokens.colorTextTertiaryStrong }}> {index.columns.join(' · ')}</span>
            </span>
            {index.unique ? (
              <Tag style={{ marginInlineEnd: 0, borderRadius: 10, fontSize: 11 }}>UNIQUE</Tag>
            ) : null}
            <Button
              size="small"
              type="text"
              aria-label="删除索引"
              icon={<DeleteOutlined />}
              onClick={() => props.onDeleteIndex(table.id, index.id)}
            />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Button block icon={<PlusOutlined />} onClick={() => props.onAddField(table.id)}>
          添加字段
        </Button>
        <Button block icon={<PlusOutlined />} onClick={() => props.onAddRelation(table.id)}>
          添加关联
        </Button>
      </div>
    </div>
  );

  const relationPane = !table ? (
    <EmptyState title="未选中数据表" description="选择数据表后查看出入关系" compact />
  ) : (() => {
    const outFields = table.fields
      .filter((entry) => entry.logicalType === 'relation' && !entry.deleted)
      .map((entry) => {
        const config = entry.config as RelationConfig;
        const target = app.tables.find((other) => other.id === config.targetTableId);
        return {
          key: `out-${entry.id}`,
          label: entry.displayName,
          targetId: config.targetTableId,
          targetLabel: target ? `${target.displayName}（${target.code}）` : '目标表已删除',
          tag: config.multiple ? 'N — N' : 'N — 1'
        };
      });
    const inFields = app.tables.flatMap((other) =>
      other.fields
        .filter((entry) => entry.logicalType === 'relation' && !entry.deleted && (entry.config as RelationConfig).targetTableId === table.id)
        .map((entry) => ({
          key: `in-${entry.id}`,
          label: `${other.displayName}.${entry.displayName}`,
          targetId: other.id,
          targetLabel: `来自 ${other.displayName}（${other.code}）`,
          tag: (entry.config as RelationConfig).multiple ? 'N — N' : 'N — 1'
        }))
    );
    const defs = table.relations.map((relation) => ({
      key: `def-${relation.id}`,
      label: relation.displayName,
      targetId: relation.targetTableId,
      targetLabel: `→ ${app.tables.find((other) => other.id === relation.targetTableId)?.code ?? relation.targetTableId}`,
      tag: relation.type
    }));
    const rows = [...outFields, ...inFields, ...defs];
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {rows.length === 0 ? (
          <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
            暂无关系 · 用工具栏「连线」或「添加关联」创建
          </Typography.Text>
        ) : null}
        {rows.map((row) => (
          <button
            key={row.key}
            type="button"
            onClick={() => props.onNavigateTable(row.targetId)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 8px',
              background: tokens.colorFillTertiary,
              border: 'none',
              borderRadius: tokens.radiusSm,
              cursor: 'pointer',
              textAlign: 'left'
            }}
          >
            <span style={{ flex: 1, minWidth: 0, fontSize: tokens.fontSizeSm, color: tokens.colorTextPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {row.label}
              <span style={{ color: tokens.colorTextTertiaryStrong }}> {row.targetLabel}</span>
            </span>
            <Tag style={{ marginInlineEnd: 0, borderRadius: 10, fontSize: 11 }}>{row.tag}</Tag>
            {row.key.startsWith('def-') ? (
              <span
                role="button"
                aria-label="删除关联"
                onClick={(event) => {
                  event.stopPropagation();
                  props.onDeleteRelation(table.id, row.key.slice(4));
                }}
                style={{ display: 'flex', alignItems: 'center', padding: 2, cursor: 'pointer' }}
              >
                <DeleteOutlined style={{ fontSize: 11, color: tokens.colorTextTertiary }} />
              </span>
            ) : null}
            <ArrowRightOutlined style={{ fontSize: 10, color: tokens.colorTextTertiary }} />
          </button>
        ))}
      </div>
    );
  })();

  const ddlPane = plan && plan.steps.length > 0 ? (
    <DockCode sql={plan.steps.map((step) => `${step.forwardSql.trim().replace(/;$/, '')};`).join('\n\n')} />
  ) : (
    <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
      无待迁移语句 · 保存草稿后这里显示与已应用版本的差异 SQL
    </Typography.Text>
  );

  const versionPane = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Row label="迁移计划">
        <Typography.Text style={{ fontSize: tokens.fontSizeSm }}>
          v{plan?.fromVersion ?? 0} → v{plan?.toVersion ?? 0} · {plan?.steps.length ?? 0} 步
        </Typography.Text>
      </Row>
      {releases.map((release) => (
        <div
          key={release.snapshotId}
          style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', background: tokens.colorFillTertiary, borderRadius: tokens.radiusSm }}
        >
          <span style={{ fontFamily: tokens.fontFamilyMono, fontSize: tokens.fontSizeSm, color: tokens.colorTextPrimary, flex: 'none' }}>
            v{release.releaseVersion}
          </span>
          {release.active ? <Tag color="green" style={{ marginInlineEnd: 0 }}>生效中</Tag> : null}
          <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: tokens.colorTextSecondaryStrong, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {release.createdBy} · {release.createdAt}
          </span>
        </div>
      ))}
    </div>
  );

  return (
    <aside
      style={{
        width: 300,
        flex: 'none',
        borderLeft: `1px solid ${tokens.colorBorder}`,
        background: tokens.colorBgContainer,
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0
      }}
    >
      <div style={{ height: 40, display: 'flex', alignItems: 'center', padding: '0 12px', borderBottom: `1px solid ${tokens.colorBorder}`, gap: 8 }}>
        <span style={{ fontSize: tokens.fontSizeSm, fontWeight: 500, color: tokens.colorTextPrimary }}>检查器</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: 11, color: tokens.colorTextTertiaryStrong, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {table ? (field ? `${table.displayName}.${field.displayName}` : table.displayName) : '未选中'}
        </span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '0 12px 12px' }}>
        <Tabs
          size="small"
          defaultActiveKey="property"
          items={[
            { key: 'property', label: '属性', children: propertyPane },
            { key: 'relation', label: '关系', children: relationPane },
            { key: 'ddl', label: 'DDL', children: ddlPane },
            { key: 'version', label: '版本', children: versionPane }
          ]}
        />
      </div>
    </aside>
  );
}

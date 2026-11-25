import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { EmptyState, tokens } from '@daos/ui';
import type { RelationConfig, RollupConfig, SchemaApp, SchemaField } from '@daos/metadata';
import { CARD_HEADER_H, CARD_WIDTH, CARD_ROW_H, EntityCard, cardHeight, fieldAnchorY } from './EntityCard';
import type { ModelSelection } from './ModelInspector';

const SNAP = 12;
const MINIMAP_W = 180;
const MINIMAP_H = 120;

export interface CanvasPos {
  x: number;
  y: number;
}

interface EdgeSpec {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  dashed: boolean;
}

export interface ModelStageProps {
  app: SchemaApp;
  positions: Record<string, CanvasPos>;
  selection: ModelSelection;
  tool: 'select' | 'pan' | 'link';
  linkSource: { tableId: string; fieldId: string } | null;
  zoom: number;
  focusToken: { tableId: string; seq: number } | null;
  onMoveTable: (tableId: string, x: number, y: number) => void;
  onSelect: (selection: ModelSelection) => void;
  onEditField: (tableId: string, fieldId: string) => void;
  onDeleteField: (tableId: string, fieldId: string) => void;
  onAddField: (tableId: string) => void;
  onRenameTable: (tableId: string) => void;
  onDeleteTable: (tableId: string) => void;
  onAddIndex: (tableId: string) => void;
  onAddRelation: (tableId: string) => void;
  onGeneratePage: (tableId: string) => void;
  onLinkPick: (tableId: string, fieldId: string) => void;
  onCreateTable: () => void;
}

const snap = (value: number) => Math.round(value / SNAP) * SNAP;

function businessFields(table: SchemaApp['tables'][number]): SchemaField[] {
  return table.fields.filter((field) => !field.system && !field.deleted);
}

/**
 * ERD 画布：暗画布（12px 点阵）+ 亮实体卡 + 关系连线 + 最小地图。
 * 画布暗下去、物件亮起来；选中 = 1px 描边 + 四角手柄。
 */
export function ModelStage(props: ModelStageProps) {
  const { app, positions, selection, tool, linkSource, zoom } = props;
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ tableId: string; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const panRef = useRef<{ startX: number; startY: number; left: number; top: number } | null>(null);
  const [scroll, setScroll] = useState({ left: 0, top: 0 });

  const sceneSize = useMemo(() => {
    let width = 960;
    let height = 560;
    for (const table of app.tables) {
      const pos = positions[table.id] ?? { x: 0, y: 0 };
      width = Math.max(width, pos.x + CARD_WIDTH + 120);
      height = Math.max(height, pos.y + cardHeight(table) + 120);
    }
    return { width, height };
  }, [app, positions]);

  /** 关系连线：字段级 relation/rollup + 表级 RelationDef，端点锚在字段行。 */
  const edges = useMemo<EdgeSpec[]>(() => {
    const out: EdgeSpec[] = [];
    const pushEdge = (key: string, sourceId: string, sourceFieldId: string | null, targetId: string, label: string, dashed: boolean) => {
      const sourceTable = app.tables.find((table) => table.id === sourceId);
      const sourcePos = positions[sourceId];
      const targetPos = positions[targetId];
      if (!sourceTable || !sourcePos || !targetPos || sourceId === targetId) return;
      const rowY = sourceFieldId ? fieldAnchorY(sourceTable, sourceFieldId, []) : CARD_HEADER_H / 2;
      const toRight = targetPos.x >= sourcePos.x;
      const x1 = toRight ? sourcePos.x + CARD_WIDTH : sourcePos.x;
      const x2 = toRight ? targetPos.x : targetPos.x + CARD_WIDTH;
      out.push({
        key,
        x1,
        y1: sourcePos.y + rowY,
        x2,
        y2: targetPos.y + CARD_HEADER_H / 2,
        label,
        dashed
      });
    };
    for (const table of app.tables) {
      for (const field of businessFields(table)) {
        if (field.logicalType === 'relation') {
          const config = field.config as RelationConfig;
          pushEdge(`edge-${field.id}`, table.id, field.id, config.targetTableId, config.multiple ? 'N — N' : 'N — 1', false);
        } else if (field.logicalType === 'rollup') {
          const config = field.config as RollupConfig;
          const relationField = table.fields.find((entry) => entry.id === config.relationFieldId);
          if (relationField && relationField.logicalType === 'relation') {
            const targetId = (relationField.config as RelationConfig).targetTableId;
            const label = config.aggregate === 'COUNT' ? 'COUNT(记录数)' : `${config.aggregate}(${config.sourceFieldId ? '字段' : ''})`;
            pushEdge(`edge-${field.id}`, table.id, field.id, targetId, label, true);
          }
        }
      }
      for (const relation of table.relations) {
        pushEdge(`edge-def-${relation.id}`, table.id, relation.sourceFieldId ?? null, relation.targetTableId, relation.type, false);
      }
    }
    return out;
  }, [app, positions]);

  useEffect(() => {
    if (!props.focusToken || !stageRef.current) return;
    const pos = positions[props.focusToken.tableId];
    const stage = stageRef.current;
    if (!pos) return;
    stage.scrollTo({
      left: Math.max(0, pos.x * zoom - stage.clientWidth / 2 + (CARD_WIDTH * zoom) / 2),
      top: Math.max(0, pos.y * zoom - stage.clientHeight / 2),
      behavior: 'smooth'
    });
  }, [props.focusToken, positions, zoom]);

  const startCardDrag = (tableId: string, clientX: number, clientY: number) => {
    if (tool !== 'select') return;
    const pos = positions[tableId] ?? { x: 0, y: 0 };
    dragRef.current = { tableId, startX: clientX, startY: clientY, originX: pos.x, originY: pos.y };
  };

  const bbox = useMemo(() => {
    let minX = 0;
    let minY = 0;
    let maxX = sceneSize.width;
    let maxY = sceneSize.height;
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }, [sceneSize]);

  const mapScale = Math.min(MINIMAP_W / bbox.width, MINIMAP_H / bbox.height);
  const stageEl = stageRef.current;
  const viewportRect = stageEl
    ? {
        x: (scroll.left / zoom) * mapScale,
        y: (scroll.top / zoom) * mapScale,
        width: (stageEl.clientWidth / zoom) * mapScale,
        height: (stageEl.clientHeight / zoom) * mapScale
      }
    : null;

  return (
    <div style={{ position: 'relative', flex: 1, minWidth: 0, background: tokens.colorCanvasBg, overflow: 'hidden' }}>
      <div
        ref={stageRef}
        onScroll={(event) => setScroll({ left: (event.target as HTMLDivElement).scrollLeft, top: (event.target as HTMLDivElement).scrollTop })}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (drag) {
            props.onMoveTable(drag.tableId, snap(drag.originX + (event.clientX - drag.startX) / zoom), snap(drag.originY + (event.clientY - drag.startY) / zoom));
            return;
          }
          const pan = panRef.current;
          if (pan && stageRef.current) {
            stageRef.current.scrollLeft = pan.left - (event.clientX - pan.startX);
            stageRef.current.scrollTop = pan.top - (event.clientY - pan.startY);
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
          panRef.current = null;
        }}
        onPointerLeave={() => {
          dragRef.current = null;
          panRef.current = null;
        }}
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget && (event.target as HTMLElement).dataset.scene !== '1') return;
          props.onSelect(null);
          if (tool === 'pan' && stageRef.current) {
            panRef.current = { startX: event.clientX, startY: event.clientY, left: stageRef.current.scrollLeft, top: stageRef.current.scrollTop };
          }
        }}
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'auto',
          cursor: tool === 'pan' ? 'grab' : 'default'
        }}
      >
        <div
          data-scene="1"
          style={{
            position: 'relative',
            width: sceneSize.width,
            height: sceneSize.height,
            transform: `scale(${zoom})`,
            transformOrigin: '0 0',
            backgroundImage: `radial-gradient(circle, ${tokens.colorDockBorder} 1px, transparent 1px)`,
            backgroundSize: `${SNAP}px ${SNAP}px`
          }}
        >
          <svg width={sceneSize.width} height={sceneSize.height} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
            {edges.map((edge) => {
              const dx = Math.max(32, Math.min(140, Math.abs(edge.x2 - edge.x1) * 0.45));
              const path = `M ${edge.x1} ${edge.y1} C ${edge.x1 + dx} ${edge.y1}, ${edge.x2 - dx} ${edge.y2}, ${edge.x2} ${edge.y2}`;
              const midX = (edge.x1 + edge.x2) / 2;
              const midY = (edge.y1 + edge.y2) / 2;
              const labelWidth = edge.label.length * 7 + 14;
              return (
                <g key={edge.key}>
                  <path d={path} stroke={tokens.colorTextPrimary} strokeWidth={5} opacity={0.35} fill="none" />
                  <path
                    d={path}
                    stroke={edge.dashed ? tokens.colorCanvasLine : tokens.colorPrimaryHover}
                    strokeWidth={1.5}
                    strokeDasharray={edge.dashed ? '6 4' : undefined}
                    fill="none"
                  />
                  <line x1={edge.x1} y1={edge.y1 - 6} x2={edge.x1} y2={edge.y1 + 6} stroke={tokens.colorTextPrimary} strokeWidth={1.5} opacity={0.6} />
                  <line x1={edge.x2} y1={edge.y2 - 6} x2={edge.x2} y2={edge.y2 + 6} stroke={tokens.colorTextPrimary} strokeWidth={1.5} opacity={0.6} />
                  <circle cx={edge.x1} cy={edge.y1} r={3} fill={tokens.colorDockSurface} stroke={tokens.colorPrimaryHover} strokeWidth={1.5} />
                  <circle cx={edge.x2} cy={edge.y2} r={3} fill={tokens.colorDockSurface} stroke={tokens.colorPrimaryHover} strokeWidth={1.5} />
                  <rect
                    x={midX - labelWidth / 2}
                    y={midY - 11}
                    width={labelWidth}
                    height={22}
                    rx={4}
                    fill={tokens.colorCanvasLabelBg}
                    stroke={tokens.colorCanvasLabelBorder}
                  />
                  <text x={midX} y={midY + 4} textAnchor="middle" fontSize={12} fill={tokens.colorDockText}>
                    {edge.label}
                  </text>
                </g>
              );
            })}
          </svg>
          {app.tables.map((table) => {
            const pos = positions[table.id] ?? { x: 0, y: 0 };
            return (
              <EntityCard
                key={table.id}
                table={table}
                x={pos.x}
                y={pos.y}
                selected={selection?.tableId === table.id}
                selectedFieldId={selection && selection.kind === 'field' ? selection.fieldId : null}
                linkMode={tool === 'link'}
                linkPending={linkSource?.tableId === table.id}
                onSelectTable={() => props.onSelect({ kind: 'table', tableId: table.id })}
                onSelectField={(fieldId) => {
                  if (tool === 'link') {
                    props.onLinkPick(table.id, fieldId);
                    return;
                  }
                  props.onSelect({ kind: 'field', tableId: table.id, fieldId });
                }}
                onEditField={(fieldId) => props.onEditField(table.id, fieldId)}
                onDeleteField={(fieldId) => props.onDeleteField(table.id, fieldId)}
                onAddField={() => props.onAddField(table.id)}
                onRename={() => props.onRenameTable(table.id)}
                onDelete={() => props.onDeleteTable(table.id)}
                onAddIndex={() => props.onAddIndex(table.id)}
                onAddRelation={() => props.onAddRelation(table.id)}
                onGenerate={() => props.onGeneratePage(table.id)}
                onDragStart={(clientX, clientY) => startCardDrag(table.id, clientX, clientY)}
              />
            );
          })}
        </div>
      </div>

      {app.tables.length === 0 ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <EmptyState
            title="画布还是空的"
            description="新建第一张数据表，字段与关系会以实体卡和连线的形式呈现在画布上"
            action={
              <Button type="primary" icon={<PlusOutlined />} onClick={props.onCreateTable}>
                新建数据表
              </Button>
            }
          />
        </div>
      ) : null}

      <div
        style={{
          position: 'absolute',
          left: 12,
          bottom: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          height: 26,
          padding: '0 10px',
          borderRadius: 13,
          background: tokens.colorCanvasLabelBg,
          border: `1px solid ${tokens.colorCanvasLabelBorder}`,
          fontSize: 11,
          color: tokens.colorDockTextTertiary
        }}
      >
        点阵 {SNAP}px · 吸附开启
        <span style={{ width: 1, height: 12, background: tokens.colorCanvasLabelBorder }} />
        <span style={{ color: tokens.colorDockKeyword, border: `1px solid ${tokens.colorPrimaryHover}`, borderRadius: 4, padding: '0 5px', lineHeight: '16px' }}>
          {tool === 'link' ? '连线：先点字段，再点目标卡' : tool === 'pan' ? '平移：拖动画布' : '选择：拖动实体卡'}
        </span>
      </div>

      {app.tables.length > 0 ? (
        <div
          style={{
            position: 'absolute',
            right: 12,
            bottom: 12,
            width: MINIMAP_W,
            height: MINIMAP_H,
            borderRadius: tokens.radiusSm,
            background: tokens.colorCanvasLabelBg,
            border: `1px solid ${tokens.colorCanvasLabelBorder}`,
            overflow: 'hidden',
            cursor: 'pointer'
          }}
          onClick={(event) => {
            const rect = (event.currentTarget as HTMLDivElement).getBoundingClientRect();
            const stage = stageRef.current;
            if (!stage) return;
            const sceneX = (event.clientX - rect.left) / mapScale;
            const sceneY = (event.clientY - rect.top) / mapScale;
            stage.scrollTo({ left: sceneX * zoom - stage.clientWidth / 2, top: sceneY * zoom - stage.clientHeight / 2 });
          }}
        >
          {app.tables.map((table) => {
            const pos = positions[table.id] ?? { x: 0, y: 0 };
            return (
              <div
                key={table.id}
                style={{
                  position: 'absolute',
                  left: pos.x * mapScale,
                  top: pos.y * mapScale,
                  width: CARD_WIDTH * mapScale,
                  height: cardHeight(table) * mapScale,
                  background: tokens.colorCanvasElevated,
                  border: `1px solid ${tokens.colorCanvasElevatedBorder}`,
                  borderRadius: tokens.radiusSm
                }}
              >
                <div style={{ height: Math.max(2, CARD_HEADER_H * mapScale), background: tokens.colorCanvasElevatedBorder, borderRadius: '6px 6px 0 0' }} />
              </div>
            );
          })}
          {viewportRect ? (
            <div
              style={{
                position: 'absolute',
                left: viewportRect.x,
                top: viewportRect.y,
                width: viewportRect.width,
                height: viewportRect.height,
                border: `1px solid ${tokens.colorDockKeyword}`,
                background: 'rgba(96,165,250,0.08)'
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** 字段行高（供工具栏统计等复用）。 */
export const FIELD_ROW_HEIGHT = CARD_ROW_H;

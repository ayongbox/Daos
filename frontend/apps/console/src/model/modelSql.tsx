import { useMemo, type ReactNode } from 'react';
import { tokens } from '@daos/ui';

/** SQL 关键字：着 dock 亮蓝强调色。 */
const SQL_KEYWORDS = new Set([
  'CREATE', 'ALTER', 'DROP', 'TABLE', 'ADD', 'COLUMN', 'NOT', 'NULL', 'DEFAULT', 'INDEX',
  'UNIQUE', 'CONSTRAINT', 'PRIMARY', 'FOREIGN', 'REFERENCES', 'ON', 'DELETE', 'UPDATE',
  'CASCADE', 'RESTRICT', 'SET', 'COMMENT', 'IF', 'EXISTS', 'MODIFY', 'CHANGE', 'RENAME',
  'TO', 'TYPE', 'USING', 'AND', 'OR', 'AS', 'IS', 'CHECK', 'KEY', 'VALUES', 'INSERT',
  'INTO', 'WHERE', 'SELECT', 'FROM', 'WITH', 'WITHOUT', 'ZONE', 'TRUE', 'FALSE'
]);

/** SQL 类型名：着三级灰，与关键字、行文本拉开层级。 */
const SQL_TYPES = new Set([
  'VARCHAR', 'CHAR', 'TEXT', 'INT', 'INTEGER', 'BIGINT', 'SMALLINT', 'TINYINT', 'DECIMAL',
  'NUMERIC', 'BOOLEAN', 'BOOL', 'DATE', 'TIMESTAMP', 'DATETIME', 'JSON', 'JSONB', 'UUID',
  'SERIAL', 'BIGSERIAL', 'DOUBLE', 'PRECISION', 'FLOAT', 'REAL', 'TIME'
]);

const TOKEN_PATTERN = /(--[^\n]*)|('(?:[^']|'')*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+)|([^\sA-Za-z0-9_]+)/g;

/** 把一行 SQL 拆成带色 span 序列：注释/字符串/关键字/类型/数字/行文本。 */
function highlightLine(line: string, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let index = 0;
  for (const match of line.matchAll(TOKEN_PATTERN)) {
    const [text, comment, str, num, word] = match;
    let color = '#E5E7EB';
    if (comment) color = tokens.colorDockTextSecondary;
    else if (str) color = tokens.colorDockText;
    else if (word) {
      const upper = word.toUpperCase();
      if (SQL_KEYWORDS.has(upper)) color = tokens.colorDockKeyword;
      else if (SQL_TYPES.has(upper)) color = tokens.colorDockTextTertiary;
    } else if (num) color = tokens.colorDockTextTertiary;
    out.push(
      <span key={`${keyPrefix}-${index}`} style={{ color }}>
        {text}
      </span>
    );
    index += 1;
  }
  return out;
}

/**
 * 深色 DDL 代码块：行号 + 语法着色 + 复制，供 DDL dock 与 inspector 的 DDL 页签共用。
 * 色值取 tokens 深色 dock 色板（关键字亮蓝 / 类型三级灰 / 行文本浅灰）。
 */
export function DockCode({ sql, maxLines }: { sql: string; maxLines?: number }) {
  const lines = useMemo(() => {
    const all = sql.split('\n');
    return maxLines ? all.slice(0, maxLines) : all;
  }, [sql, maxLines]);
  return (
    <div
      style={{
        display: 'flex',
        fontFamily: tokens.fontFamilyMono,
        fontSize: tokens.fontSizeSm,
        lineHeight: '20px',
        background: tokens.colorDockBg,
        color: '#E5E7EB',
        borderRadius: tokens.radiusSm,
        border: `1px solid ${tokens.colorDockBorder}`,
        overflow: 'auto'
      }}
    >
      <div
        style={{
          flex: 'none',
          padding: '8px 10px',
          textAlign: 'right',
          color: tokens.colorDockTextSecondary,
          userSelect: 'none',
          borderRight: `1px solid ${tokens.colorDockBorder}`
        }}
      >
        {lines.map((_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <pre style={{ margin: 0, padding: '8px 12px', flex: 1, minWidth: 0 }}>
        {lines.map((line, index) => (
          <div key={index} style={{ whiteSpace: 'pre' }}>
            {line.length === 0 ? ' ' : highlightLine(line, String(index))}
          </div>
        ))}
      </pre>
    </div>
  );
}

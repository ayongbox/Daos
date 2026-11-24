import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { DownOutlined } from '@ant-design/icons';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Dropdown,
  Input,
  InputNumber,
  Pagination,
  Segmented,
  Select,
  Space,
  Table,
  Tag,
  Typography
} from 'antd';
import type { MenuProps } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import { ApiError } from '@daos/sdk';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  SkeletonCard,
  SkeletonTable,
  StatCards,
  tokens
} from '@daos/ui';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import {
  api,
  errorText,
  tokenStore,
  type BoardGroup,
  type BoardGroupPage,
  type RuntimeFilter,
  type RuntimeFilterOperator,
  type RuntimeQuery,
  type RuntimeSort,
  type ViewAggregatePage,
  type ViewColumnSpec,
  type ViewDetail,
  type ViewPage
} from '../api';

type RuntimeRecord = Record<string, unknown>;
type ViewMode = 'table' | 'board';
type QueryConditions = Pick<RuntimeQuery, 'keyword' | 'filters' | 'sorts'>;
type FilterKind = 'text' | 'select' | 'number' | 'date' | 'datetime' | 'boolean' | 'value';

interface FilterDraft {
  id: string;
  fieldCode: string;
  operator: RuntimeFilterOperator;
  value?: unknown;
}

interface RuntimeViewProps {
  appId: string;
  viewCode: string;
  formCode?: string | null;
  reloadKey?: number;
  readOnly?: boolean;
  onCreate?: () => void;
  onOpenRecord?: (recordId: string) => void;
  onEditRecord?: (recordId: string) => void;
  onRecordsChanged?: () => void;
  onRecordConflict?: (recordId: string) => void;
}

const TEXT_TYPES = new Set([
  'text_short',
  'text_long',
  'rich_text',
  'email',
  'phone',
  'url',
  'auto_number',
  'barcode'
]);
const NUMBER_TYPES = new Set(['number', 'decimal', 'rating', 'progress']);
const SELECT_TYPES = new Set(['select', 'multi_select']);
const NO_VALUE_OPERATORS = new Set<RuntimeFilterOperator>(['empty', 'not_empty']);
const TEXT_OPERATORS: RuntimeFilterOperator[] = [
  'eq',
  'ne',
  'contains',
  'not_contains',
  'starts_with',
  'ends_with',
  'empty',
  'not_empty',
  'in',
  'not_in'
];
const COMPARABLE_OPERATORS: RuntimeFilterOperator[] = [
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'between',
  'empty',
  'not_empty',
  'in',
  'not_in'
];
const VALUE_OPERATORS: RuntimeFilterOperator[] = ['eq', 'ne', 'empty', 'not_empty', 'in', 'not_in'];
const OPERATOR_LABELS: Record<RuntimeFilterOperator, string> = {
  eq: '等于',
  ne: '不等于',
  contains: '包含',
  not_contains: '不包含',
  starts_with: '开头是',
  ends_with: '结尾是',
  empty: '为空',
  not_empty: '不为空',
  gt: '大于',
  gte: '大于等于',
  lt: '小于',
  lte: '小于等于',
  between: '介于',
  in: '属于任一值',
  not_in: '不属于任一值'
};

let filterSequence = 0;
let memberCache: { token: string | null; value: Promise<string> } | null = null;

function nextFilterId(): string {
  filterSequence += 1;
  return `runtime-filter-${filterSequence}`;
}

function resolveMemberId(): Promise<string> {
  const token = tokenStore.get();
  if (!token) return Promise.resolve('anonymous');
  if (!memberCache || memberCache.token !== token) {
    memberCache = {
      token,
      value: api
        .me()
        .then((session) => session.subjectId)
        .catch(() => 'unknown')
    };
  }
  return memberCache.value;
}

function preferenceKey(memberId: string, appId: string, viewCode: string): string {
  return `daos.runtime.columns.${memberId}.${appId}.${viewCode}`;
}

function readColumnPreference(key: string, available: string[]): string[] {
  try {
    const stored = window.localStorage.getItem(key);
    if (!stored) return available;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return available;
    const selected = parsed.filter(
      (value): value is string => typeof value === 'string' && available.includes(value)
    );
    return selected.length > 0 ? selected : available;
  } catch {
    return available;
  }
}

function writeColumnPreference(key: string, columns: string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(columns));
  } catch {
    // 隐私模式或存储配额不足不影响视图使用。
  }
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (Array.isArray(value)) return value.length > 0 ? value.map(displayValue).join('、') : '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function metricValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '-';
  if (typeof value === 'boolean') return value ? '是' : '否';
  const numeric = Number(value);
  if (Number.isFinite(numeric)) {
    return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(numeric);
  }
  return String(value);
}

function recordIdOf(record: RuntimeRecord): string | null {
  const value = record.id ?? record.record_id ?? record._id;
  return value === null || value === undefined || value === '' ? null : String(value);
}

function groupKeyOf(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  try {
    return `${typeof value}:${JSON.stringify(value)}`;
  } catch {
    return `${typeof value}:${String(value)}`;
  }
}

function fieldKind(column: ViewColumnSpec): FilterKind {
  if (TEXT_TYPES.has(column.logicalType)) return 'text';
  if (SELECT_TYPES.has(column.logicalType)) return 'select';
  if (NUMBER_TYPES.has(column.logicalType)) return 'number';
  if (column.logicalType === 'date') return 'date';
  if (column.logicalType === 'datetime') return 'datetime';
  if (column.logicalType === 'boolean') return 'boolean';
  return 'value';
}

function operatorsOf(column: ViewColumnSpec): RuntimeFilterOperator[] {
  const kind = fieldKind(column);
  if (kind === 'text') return TEXT_OPERATORS;
  if (kind === 'number' || kind === 'date' || kind === 'datetime') {
    return COMPARABLE_OPERATORS;
  }
  return VALUE_OPERATORS;
}

function validDateValue(value: string, kind: 'date' | 'datetime'): boolean {
  const format = kind === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss';
  const pattern = kind === 'date' ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
  if (!pattern.test(value)) return false;
  const parsed = dayjs(value);
  return parsed.isValid() && parsed.format(format) === value;
}

function normalizeScalar(
  value: unknown,
  column: ViewColumnSpec
): { value?: string | number | boolean; error?: string } {
  if (value === null || value === undefined || value === '') return { error: '请填写筛选值' };
  const kind = fieldKind(column);
  if (kind === 'number') {
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) ? { value: numeric } : { error: '请输入有效数字' };
  }
  if (kind === 'date' || kind === 'datetime') {
    if (typeof value !== 'string' || !validDateValue(value, kind)) {
      return { error: kind === 'date' ? '请选择有效日期' : '请选择有效日期时间' };
    }
    return { value };
  }
  if (kind === 'boolean') {
    return typeof value === 'boolean' ? { value } : { error: '请选择是或否' };
  }
  const text = String(value).trim();
  return text ? { value: text } : { error: '请填写筛选值' };
}

function compileFilters(
  drafts: FilterDraft[],
  columns: ViewColumnSpec[]
): { filters: RuntimeFilter[]; errors: Record<string, string> } {
  const filters: RuntimeFilter[] = [];
  const errors: Record<string, string> = {};
  for (const draft of drafts) {
    const column = columns.find(
      (item) => item.fieldCode === draft.fieldCode && item.filterable && item.readable
    );
    if (!column) {
      errors[draft.id] = '请选择可筛选字段';
      continue;
    }
    if (!operatorsOf(column).includes(draft.operator)) {
      errors[draft.id] = '当前字段不支持此运算符';
      continue;
    }
    if (NO_VALUE_OPERATORS.has(draft.operator)) {
      filters.push({ fieldCode: draft.fieldCode, operator: draft.operator });
      continue;
    }
    if (draft.operator === 'between') {
      if (!Array.isArray(draft.value) || draft.value.length !== 2) {
        errors[draft.id] = '请填写起止值';
        continue;
      }
      const start = normalizeScalar(draft.value[0], column);
      const end = normalizeScalar(draft.value[1], column);
      if (start.error || end.error || start.value === undefined || end.value === undefined) {
        errors[draft.id] = start.error ?? end.error ?? '请填写起止值';
        continue;
      }
      if (
        (typeof start.value === 'number' &&
          typeof end.value === 'number' &&
          start.value > end.value) ||
        (fieldKind(column) === 'date' || fieldKind(column) === 'datetime') &&
          dayjs(String(start.value)).valueOf() > dayjs(String(end.value)).valueOf()
      ) {
        errors[draft.id] = '起始值不能大于结束值';
        continue;
      }
      filters.push({
        fieldCode: draft.fieldCode,
        operator: draft.operator,
        value: [start.value, end.value]
      });
      continue;
    }
    if (draft.operator === 'in' || draft.operator === 'not_in') {
      if (!Array.isArray(draft.value) || draft.value.length === 0) {
        errors[draft.id] = '请至少填写一个值';
        continue;
      }
      if (draft.value.length > 100) {
        errors[draft.id] = '最多填写 100 个值';
        continue;
      }
      const values: (string | number | boolean)[] = [];
      for (const item of draft.value) {
        const normalized = normalizeScalar(item, column);
        if (normalized.error || normalized.value === undefined) {
          errors[draft.id] = normalized.error ?? '筛选值不合法';
          break;
        }
        values.push(normalized.value);
      }
      if (!errors[draft.id]) {
        filters.push({ fieldCode: draft.fieldCode, operator: draft.operator, value: values });
      }
      continue;
    }
    const normalized = normalizeScalar(draft.value, column);
    if (normalized.error || normalized.value === undefined) {
      errors[draft.id] = normalized.error ?? '筛选值不合法';
    } else {
      filters.push({
        fieldCode: draft.fieldCode,
        operator: draft.operator,
        value: normalized.value
      });
    }
  }
  return { filters, errors };
}

function RequestFailure({
  cause,
  fallback,
  onRetry,
  compact = false
}: {
  cause: unknown;
  fallback: string;
  onRetry: () => void;
  compact?: boolean;
}) {
  if (cause instanceof ApiError && cause.status === 403) {
    return (
      <ForbiddenState
        compact={compact}
        description={errorText(cause, '当前成员无权访问此数据') ?? '当前成员无权访问此数据'}
      />
    );
  }
  return (
    <ErrorState
      compact={compact}
      description={errorText(cause, fallback) ?? '登录状态已失效'}
      onRetry={onRetry}
    />
  );
}

function renderColumnValue(column: ViewColumnSpec, record: RuntimeRecord): ReactNode {
  const raw = record[column.fieldCode];
  const display = record[`${column.fieldCode}_display`];
  if (display !== null && display !== undefined && display !== '') return displayValue(display);
  const options = column.options ?? [];
  const optionFor = (value: unknown) =>
    options.find((option) => option.code === String(value));
  if (Array.isArray(raw)) {
    if (raw.length === 0) return '-';
    return (
      <Space size={4} wrap>
        {raw.map((value, index) => {
          const option = optionFor(value);
          return option ? (
            <Tag key={`${option.code}-${index}`} color={option.color ?? undefined}>
              {option.label}
            </Tag>
          ) : (
            <span key={index}>{displayValue(value)}</span>
          );
        })}
      </Space>
    );
  }
  const option = optionFor(raw);
  if (option) return <Tag color={option.color ?? undefined}>{option.label}</Tag>;
  return displayValue(raw);
}

function FilterValueEditor({
  column,
  operator,
  value,
  onChange
}: {
  column: ViewColumnSpec;
  operator: RuntimeFilterOperator;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const kind = fieldKind(column);
  if (NO_VALUE_OPERATORS.has(operator)) return null;
  const values = Array.isArray(value) ? value : [];
  if (operator === 'between' && (kind === 'date' || kind === 'datetime')) {
    const format = kind === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss';
    const start = typeof values[0] === 'string' ? dayjs(values[0]) : null;
    const end = typeof values[1] === 'string' ? dayjs(values[1]) : null;
    const range: [Dayjs, Dayjs] | null = start?.isValid() && end?.isValid() ? [start, end] : null;
    return (
      <DatePicker.RangePicker
        value={range}
        showTime={kind === 'datetime' ? { format: 'HH:mm:ss' } : undefined}
        format={format}
        onChange={(next) => {
          const from = next?.[0];
          const to = next?.[1];
          onChange(from && to ? [from.format(format), to.format(format)] : undefined);
        }}
      />
    );
  }
  if (operator === 'between' && kind === 'number') {
    return (
      <Space size={4}>
        <InputNumber
          aria-label="起始值"
          value={typeof values[0] === 'number' ? values[0] : undefined}
          onChange={(next) => onChange([next, values[1]])}
          placeholder="起始值"
        />
        <span>至</span>
        <InputNumber
          aria-label="结束值"
          value={typeof values[1] === 'number' ? values[1] : undefined}
          onChange={(next) => onChange([values[0], next])}
          placeholder="结束值"
        />
      </Space>
    );
  }
  if (operator === 'in' || operator === 'not_in') {
    if (kind === 'select') {
      return (
        <Select
          mode="multiple"
          allowClear
          style={{ minWidth: 220, maxWidth: 360 }}
          value={values.map(String)}
          options={(column.options ?? []).map((option) => ({
            value: option.code,
            label: option.label
          }))}
          onChange={onChange}
          placeholder="选择一个或多个值"
        />
      );
    }
    return (
      <Select
        mode="tags"
        open={false}
        tokenSeparators={[',', '，']}
        style={{ minWidth: 220, maxWidth: 360 }}
        value={values.map(String)}
        onChange={onChange}
        placeholder={kind === 'number' ? '输入数字后回车' : '输入值后回车'}
      />
    );
  }
  if (kind === 'select') {
    return (
      <Select
        allowClear
        showSearch
        optionFilterProp="label"
        style={{ minWidth: 180 }}
        value={typeof value === 'string' ? value : undefined}
        options={(column.options ?? []).map((option) => ({
          value: option.code,
          label: option.label
        }))}
        onChange={onChange}
        placeholder="选择值"
      />
    );
  }
  if (kind === 'boolean') {
    return (
      <Select
        allowClear
        style={{ width: 140 }}
        value={typeof value === 'boolean' ? value : undefined}
        options={[
          { value: true, label: '是' },
          { value: false, label: '否' }
        ]}
        onChange={onChange}
        placeholder="选择值"
      />
    );
  }
  if (kind === 'date' || kind === 'datetime') {
    const format = kind === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss';
    const parsed = typeof value === 'string' && value ? dayjs(value) : null;
    return (
      <DatePicker
        value={parsed?.isValid() ? parsed : null}
        showTime={kind === 'datetime' ? { format: 'HH:mm:ss' } : undefined}
        format={format}
        onChange={(next) => onChange(next ? next.format(format) : undefined)}
      />
    );
  }
  if (kind === 'number') {
    return (
      <InputNumber
        style={{ width: 180 }}
        value={typeof value === 'number' ? value : undefined}
        onChange={onChange}
        placeholder="输入数字"
      />
    );
  }
  return (
    <Input
      allowClear
      style={{ width: 220 }}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      placeholder="输入筛选值"
    />
  );
}

function RecordActions({
  record,
  onView,
  onEdit,
  onDelete,
  deleting
}: {
  record: RuntimeRecord;
  onView?: (recordId: string) => void;
  onEdit?: (recordId: string) => void;
  onDelete?: (record: RuntimeRecord) => void;
  deleting?: boolean;
}) {
  const recordId = recordIdOf(record);
  if (!recordId) return null;
  const stop = (event: MouseEvent) => event.stopPropagation();
  const items: MenuProps['items'] = onDelete
    ? [{ key: 'delete', label: '删除', danger: true }]
    : [];
  return (
    <Space size={0} onClick={stop} wrap>
      {onView ? (
        <Button type="link" size="small" onClick={() => onView(recordId)}>
          查看
        </Button>
      ) : null}
      {onEdit ? (
        <Button type="link" size="small" onClick={() => onEdit(recordId)}>
          编辑
        </Button>
      ) : null}
      {onDelete ? (
        <Dropdown
          menu={{
            items,
            onClick: ({ key, domEvent }) => {
              domEvent.stopPropagation();
              if (key === 'delete') onDelete(record);
            }
          }}
          trigger={['click']}
        >
          <Button type="link" size="small" loading={deleting} onClick={stop}>
            更多 <DownOutlined style={{ fontSize: 10 }} />
          </Button>
        </Dropdown>
      ) : null}
    </Space>
  );
}

function BoardColumn({
  appId,
  viewCode,
  group,
  columns,
  conditions,
  conditionsKey,
  reloadKey,
  disabled,
  onOpenRecord,
  renderActions
}: {
  appId: string;
  viewCode: string;
  group: BoardGroup;
  columns: ViewColumnSpec[];
  conditions: QueryConditions;
  conditionsKey: string;
  reloadKey: number;
  disabled: boolean;
  onOpenRecord?: (recordId: string) => void;
  renderActions: (record: RuntimeRecord) => ReactNode;
}) {
  const [current, setCurrent] = useState(1);
  const [page, setPage] = useState<ViewPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [retryKey, setRetryKey] = useState(0);
  const requestSequence = useRef(0);
  const size = 5;

  useEffect(() => {
    setCurrent(1);
  }, [conditionsKey]);

  useEffect(() => {
    const requestId = ++requestSequence.current;
    if (disabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    api
      .viewBoardCards(appId, viewCode, {
        groupValue: group.value ?? null,
        query: { ...conditions, current, size }
      })
      .then((value) => {
        if (requestId !== requestSequence.current) return;
        if (value.records.length === 0 && value.total > 0 && current > 1) {
          setCurrent((valueCurrent) => Math.max(1, valueCurrent - 1));
          return;
        }
        setPage(value);
      })
      .catch((cause) => {
        if (requestId === requestSequence.current) setError(cause);
      })
      .finally(() => {
        if (requestId === requestSequence.current) setLoading(false);
      });
  }, [appId, viewCode, group.value, conditions, current, reloadKey, retryKey, disabled]);

  const records = page?.records ?? [];
  return (
    <Card
      size="small"
      title={
        <Space size={8}>
          <Typography.Text strong>{group.displayValue || '未设置'}</Typography.Text>
          <Tag>{group.recordCount} 条</Tag>
        </Space>
      }
      style={{ width: 312, flex: '0 0 312px', background: tokens.colorFillTertiary }}
      styles={{ body: { padding: 12 } }}
    >
      {Object.keys(group.aggregations).length > 0 ? (
        <Space size={4} wrap style={{ marginBottom: 12 }}>
          {Object.entries(group.aggregations).map(([label, value]) => (
            <Tag key={label}>
              {label} {metricValue(value)}
            </Tag>
          ))}
        </Space>
      ) : null}
      {loading && !page ? (
        <SkeletonCard rows={4} />
      ) : error ? (
        <RequestFailure
          compact
          cause={error}
          fallback="看板卡片加载失败"
          onRetry={() => setRetryKey((value) => value + 1)}
        />
      ) : records.length === 0 ? (
        <EmptyState compact title="该分组暂无记录" />
      ) : (
        <Space direction="vertical" size={8} style={{ width: '100%' }}>
          {records.map((record, index) => {
            const recordId = recordIdOf(record);
            const titleColumn = columns[0];
            const title = titleColumn
              ? renderColumnValue(titleColumn, record)
              : recordId ?? `记录 ${index + 1}`;
            return (
              <Card
                key={recordId ?? `${groupKeyOf(group.value)}-${index}`}
                size="small"
                hoverable={Boolean(onOpenRecord && recordId)}
                onClick={recordId && onOpenRecord ? () => onOpenRecord(recordId) : undefined}
                onKeyDown={(event) => {
                  if (!recordId || !onOpenRecord) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpenRecord(recordId);
                  }
                }}
                tabIndex={recordId && onOpenRecord ? 0 : undefined}
                role={recordId && onOpenRecord ? 'button' : undefined}
                styles={{ body: { padding: 12 } }}
              >
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  <Typography.Text strong ellipsis>
                    {title}
                  </Typography.Text>
                  {columns.slice(1, 5).map((column) => (
                    <div
                      key={column.fieldCode}
                      style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}
                    >
                      <Typography.Text type="secondary" style={{ flex: '0 0 76px' }}>
                        {column.label}
                      </Typography.Text>
                      <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                        {renderColumnValue(column, record)}
                      </div>
                    </div>
                  ))}
                  {renderActions(record)}
                </Space>
              </Card>
            );
          })}
        </Space>
      )}
      {page && page.total > 0 ? (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
          <Pagination
            size="small"
            simple
            current={page.current}
            pageSize={page.size}
            total={page.total}
            onChange={setCurrent}
            showTotal={(total) => `共 ${total} 条`}
          />
        </div>
      ) : null}
    </Card>
  );
}

export function RuntimeView({
  appId,
  viewCode,
  formCode,
  reloadKey = 0,
  readOnly = false,
  onCreate,
  onOpenRecord,
  onEditRecord,
  onRecordsChanged,
  onRecordConflict
}: RuntimeViewProps) {
  const { message, modal } = AntApp.useApp();
  const [detail, setDetail] = useState<ViewDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<unknown>(null);
  const [detailRetryKey, setDetailRetryKey] = useState(0);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [preferenceReady, setPreferenceReady] = useState(false);
  const [visibleColumnCodes, setVisibleColumnCodes] = useState<string[]>([]);
  const [page, setPage] = useState<ViewPage | null>(null);
  const [aggregatePage, setAggregatePage] = useState<ViewAggregatePage | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<unknown>(null);
  const [dataRetryKey, setDataRetryKey] = useState(0);
  const [boardPage, setBoardPage] = useState<BoardGroupPage | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<unknown>(null);
  const [boardRetryKey, setBoardRetryKey] = useState(0);
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [recordTotal, setRecordTotal] = useState<number | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [summaryRetryKey, setSummaryRetryKey] = useState(0);
  const [mode, setMode] = useState<ViewMode>('table');
  const [keywordInput, setKeywordInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [runtimeFilters, setRuntimeFilters] = useState<FilterDraft[]>([]);
  const [sorts, setSorts] = useState<RuntimeSort[]>([]);
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [boardCurrent, setBoardCurrent] = useState(1);
  const [boardSize, setBoardSize] = useState(6);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const detailSequence = useRef(0);
  const dataSequence = useRef(0);
  const boardSequence = useRef(0);
  const summarySequence = useRef(0);

  useEffect(() => {
    const requestId = ++detailSequence.current;
    ++dataSequence.current;
    ++boardSequence.current;
    ++summarySequence.current;
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    setPage(null);
    setAggregatePage(null);
    setBoardPage(null);
    setSummary(null);
    setRecordTotal(null);
    setMode('table');
    setKeywordInput('');
    setKeyword('');
    setRuntimeFilters([]);
    setSorts([]);
    setCurrent(1);
    setBoardCurrent(1);
    setMemberId(null);
    setPreferenceReady(false);
    setVisibleColumnCodes([]);
    Promise.all([api.view(appId, viewCode), resolveMemberId()])
      .then(([value, member]) => {
        if (requestId !== detailSequence.current) return;
        const available = value.columns
          .filter((column) => column.visible && column.readable)
          .map((column) => column.fieldCode);
        setDetail(value);
        setPageSize(value.pageSize || 20);
        setBoardSize(Math.min(Math.max(value.pageSize || 6, 3), 12));
        setMemberId(member);
        setVisibleColumnCodes(
          readColumnPreference(preferenceKey(member, appId, viewCode), available)
        );
        setPreferenceReady(true);
      })
      .catch((cause) => {
        if (requestId === detailSequence.current) setDetailError(cause);
      })
      .finally(() => {
        if (requestId === detailSequence.current) setDetailLoading(false);
      });
  }, [appId, viewCode, detailRetryKey]);

  useEffect(() => {
    if (!preferenceReady || !memberId || !detail) return;
    writeColumnPreference(preferenceKey(memberId, appId, viewCode), visibleColumnCodes);
  }, [preferenceReady, memberId, detail, appId, viewCode, visibleColumnCodes]);

  const aggregated = (detail?.aggregations.length ?? 0) > 0;
  const filterableColumns = useMemo(
    () => detail?.columns.filter((column) => column.filterable && column.readable) ?? [],
    [detail]
  );
  const searchable = detail?.columns.some((column) => column.searchable && column.readable) ?? false;
  const availableColumns = useMemo(
    () => detail?.columns.filter((column) => column.visible && column.readable) ?? [],
    [detail]
  );
  const selectedColumns = useMemo(() => {
    const selected = availableColumns.filter((column) => visibleColumnCodes.includes(column.fieldCode));
    return selected.length > 0 ? selected : availableColumns;
  }, [availableColumns, visibleColumnCodes]);
  const compiled = useMemo(
    () => compileFilters(runtimeFilters, filterableColumns),
    [runtimeFilters, filterableColumns]
  );
  const hasFilterErrors = Object.keys(compiled.errors).length > 0;
  const conditions = useMemo<QueryConditions>(
    () => ({
      keyword: keyword.trim() || null,
      filters: compiled.filters,
      sorts
    }),
    [keyword, compiled.filters, sorts]
  );
  const conditionsKey = useMemo(() => JSON.stringify(conditions), [conditions]);
  const hasConditions = Boolean(keyword || runtimeFilters.length > 0 || sorts.length > 0);
  const dynamicConditionsVisible = !aggregated || mode === 'board';

  useEffect(() => {
    const requestId = ++dataSequence.current;
    if (!detail || mode !== 'table' || (hasFilterErrors && !aggregated)) {
      setDataLoading(false);
      return;
    }
    setDataLoading(true);
    setDataError(null);
    const request = aggregated
      ? api.viewAggregate(appId, viewCode, current, pageSize)
      : api.queryViewRecords(appId, viewCode, { ...conditions, current, size: pageSize });
    request
      .then((value) => {
        if (requestId !== dataSequence.current) return;
        if (aggregated) {
          const result = value as ViewAggregatePage;
          if (result.rows.length === 0 && result.total > 0 && current > 1) {
            setCurrent((valueCurrent) => Math.max(1, valueCurrent - 1));
            return;
          }
          setAggregatePage(result);
          setPage(null);
        } else {
          const result = value as ViewPage;
          if (result.records.length === 0 && result.total > 0 && current > 1) {
            setCurrent((valueCurrent) => Math.max(1, valueCurrent - 1));
            return;
          }
          setPage(result);
          setAggregatePage(null);
        }
      })
      .catch((cause) => {
        if (requestId === dataSequence.current) setDataError(cause);
      })
      .finally(() => {
        if (requestId === dataSequence.current) setDataLoading(false);
      });
  }, [
    appId,
    viewCode,
    detail,
    aggregated,
    mode,
    conditions,
    current,
    pageSize,
    reloadKey,
    dataRetryKey,
    hasFilterErrors
  ]);

  useEffect(() => {
    const requestId = ++boardSequence.current;
    if (!detail || mode !== 'board' || detail.groupBy.length === 0 || hasFilterErrors) {
      setBoardLoading(false);
      return;
    }
    setBoardLoading(true);
    setBoardError(null);
    api
      .viewBoardGroups(appId, viewCode, {
        ...conditions,
        current: boardCurrent,
        size: boardSize
      })
      .then((value) => {
        if (requestId !== boardSequence.current) return;
        if (value.groups.length === 0 && value.total > 0 && boardCurrent > 1) {
          setBoardCurrent((valueCurrent) => Math.max(1, valueCurrent - 1));
          return;
        }
        setBoardPage(value);
      })
      .catch((cause) => {
        if (requestId === boardSequence.current) setBoardError(cause);
      })
      .finally(() => {
        if (requestId === boardSequence.current) setBoardLoading(false);
      });
  }, [
    appId,
    viewCode,
    detail,
    mode,
    conditions,
    boardCurrent,
    boardSize,
    reloadKey,
    boardRetryKey,
    hasFilterErrors
  ]);

  useEffect(() => {
    const requestId = ++summarySequence.current;
    if (!detail || mode !== 'board' || detail.groupBy.length === 0 || hasFilterErrors) {
      setSummaryLoading(false);
      return;
    }
    setSummaryLoading(true);
    setSummaryError(null);
    const request =
      detail.aggregations.length > 0
        ? api.queryViewSummary(appId, viewCode, { ...conditions, current: 1, size: 0 })
        : api.queryViewRecords(appId, viewCode, { ...conditions, current: 1, size: 1 });
    request
      .then((value) => {
        if (requestId !== summarySequence.current) return;
        if (detail.aggregations.length > 0) {
          setSummary(value as Record<string, unknown>);
          setRecordTotal(null);
        } else {
          setRecordTotal((value as ViewPage).total);
          setSummary(null);
        }
      })
      .catch((cause) => {
        if (requestId === summarySequence.current) setSummaryError(cause);
      })
      .finally(() => {
        if (requestId === summarySequence.current) setSummaryLoading(false);
      });
  }, [
    appId,
    viewCode,
    detail,
    mode,
    conditions,
    reloadKey,
    summaryRetryKey,
    hasFilterErrors
  ]);

  function resetConditionPages() {
    setCurrent(1);
    setBoardCurrent(1);
  }

  function updateFilter(id: string, patch: Partial<FilterDraft>) {
    setRuntimeFilters((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
    resetConditionPages();
  }

  function addFilter() {
    const column = filterableColumns[0];
    if (!column || runtimeFilters.length >= 20) return;
    setRuntimeFilters((items) => [
      ...items,
      {
        id: nextFilterId(),
        fieldCode: column.fieldCode,
        operator: operatorsOf(column)[0] ?? 'eq'
      }
    ]);
    resetConditionPages();
  }

  function clearConditions() {
    setKeywordInput('');
    setKeyword('');
    setRuntimeFilters([]);
    setSorts([]);
    resetConditionPages();
  }

  function applyKeyword(value: string) {
    setKeyword(value.trim());
    resetConditionPages();
  }

  async function deleteRecord(record: RuntimeRecord) {
    if (!formCode || readOnly) return;
    const recordId = recordIdOf(record);
    if (!recordId) return;
    const version = Number(record.version ?? 0);
    setDeletingId(recordId);
    try {
      await api.deleteFormRecord(
        appId,
        formCode,
        recordId,
        Number.isFinite(version) ? version : 0
      );
      message.success('已删除');
      if (onRecordsChanged) onRecordsChanged();
      else {
        setDataRetryKey((value) => value + 1);
        setBoardRetryKey((value) => value + 1);
        setSummaryRetryKey((value) => value + 1);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        message.warning('记录已被其他成员修改，已刷新数据');
        if (onRecordConflict) onRecordConflict(recordId);
        else {
          setDataRetryKey((value) => value + 1);
          setBoardRetryKey((value) => value + 1);
          setSummaryRetryKey((value) => value + 1);
        }
      } else {
        const text = errorText(cause, '删除失败');
        if (text) message.error(text);
      }
    } finally {
      setDeletingId(null);
    }
  }

  function confirmDelete(record: RuntimeRecord) {
    if (readOnly) return;
    modal.confirm({
      title: '删除这条记录？',
      content: '子表明细会一并删除，此操作不可撤销。',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => deleteRecord(record)
    });
  }

  const columns = useMemo<ColumnsType<RuntimeRecord>>(() => {
    if (detail && aggregated) {
      return [
        ...detail.groupBy.map((group) => ({
          title: group.label,
          dataIndex: group.fieldCode,
          key: group.fieldCode,
          ellipsis: true,
          render: (value: unknown) => displayValue(value)
        })),
        ...detail.aggregations.map((aggregate) => ({
          title: aggregate.displayName,
          dataIndex: aggregate.displayName,
          key: aggregate.displayName,
          ellipsis: true,
          render: (value: unknown) => displayValue(value)
        }))
      ];
    }
    let fieldColumns: ColumnsType<RuntimeRecord> = selectedColumns.map((column) => ({
      title: column.label,
      dataIndex: column.fieldCode,
      key: column.fieldCode,
      width: column.width ?? undefined,
      ellipsis: true,
      sorter: column.sortable,
      sortOrder:
        sorts[0]?.fieldCode === column.fieldCode
          ? sorts[0].direction === 'ASC'
            ? 'ascend'
            : 'descend'
          : null,
      render: (_: unknown, record: RuntimeRecord) => renderColumnValue(column, record)
    }));
    if (fieldColumns.length === 0) {
      const sample = page?.records[0];
      fieldColumns = Object.keys(sample ?? {})
        .filter((key) => !key.endsWith('_display'))
        .map((key) => ({
          title: key,
          dataIndex: key,
          key,
          ellipsis: true,
          render: (value: unknown, record: RuntimeRecord) =>
            displayValue(record[`${key}_display`] ?? value)
        }));
    }
    if (onOpenRecord || onEditRecord || (formCode && !readOnly)) {
      fieldColumns.push({
        title: '操作',
        key: '__actions',
        fixed: 'right',
        width: onEditRecord || (formCode && !readOnly) ? 190 : 90,
        render: (_: unknown, record: RuntimeRecord) => (
          <RecordActions
            record={record}
            onView={onOpenRecord}
            onEdit={readOnly ? undefined : onEditRecord}
            onDelete={formCode && !readOnly ? confirmDelete : undefined}
            deleting={deletingId === recordIdOf(record)}
          />
        )
      });
    }
    return fieldColumns;
  }, [
    detail,
    aggregated,
    selectedColumns,
    sorts,
    page,
    onOpenRecord,
    onEditRecord,
    formCode,
    readOnly,
    deletingId
  ]);

  if (detailLoading) {
    return (
      <Card size="small">
        <SkeletonTable rows={4} columns={5} />
      </Card>
    );
  }
  if (detailError) {
    return (
      <RequestFailure
        cause={detailError}
        fallback="视图加载失败"
        onRetry={() => setDetailRetryKey((value) => value + 1)}
      />
    );
  }
  if (!detail) return <EmptyState title="视图不可用" />;

  const activePage = aggregated ? aggregatePage : page;
  const total = activePage?.total ?? 0;
  const columnMenuItems: MenuProps['items'] = availableColumns.map((column) => {
    const checked = selectedColumns.some((item) => item.fieldCode === column.fieldCode);
    return {
      key: column.fieldCode,
      label: (
        <Checkbox
          checked={checked}
          disabled={checked && selectedColumns.length === 1}
          onChange={(event) => {
            setVisibleColumnCodes((currentCodes) => {
              const normalized = currentCodes.length > 0 ? currentCodes : availableColumns.map((item) => item.fieldCode);
              if (event.target.checked) {
                return availableColumns
                  .map((item) => item.fieldCode)
                  .filter((code) => code === column.fieldCode || normalized.includes(code));
              }
              return normalized.filter((code) => code !== column.fieldCode);
            });
          }}
        >
          {column.label}
        </Checkbox>
      )
    };
  });

  return (
    <Space direction="vertical" style={{ width: '100%', minWidth: 0 }} size={12}>
      <Card size="small">
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Typography.Text strong>{detail.displayName}</Typography.Text>
            <Tag>{detail.tableCode}</Tag>
            {aggregated ? <Tag color="purple">汇总视图</Tag> : null}
            {readOnly ? <Tag color="orange">只读</Tag> : null}
            <Typography.Text type="secondary" style={{ fontSize: tokens.fontSizeSm }}>
              共 {mode === 'board' ? boardPage?.total ?? 0 : total}
              {mode === 'board' || aggregated ? ' 组' : ' 条'}
            </Typography.Text>
            <div style={{ flex: 1 }} />
            {onCreate && !readOnly && !aggregated ? (
              <Button size="small" type="primary" onClick={onCreate}>
                新建
              </Button>
            ) : null}
          </div>

          <Space size={8} wrap>
            <Input.Search
              allowClear
              value={keywordInput}
              maxLength={100}
              disabled={!searchable || !dynamicConditionsVisible}
              placeholder={
                !dynamicConditionsVisible
                  ? '汇总表格使用保存的配置'
                  : searchable
                    ? '搜索当前视图'
                    : '当前视图没有可搜索字段'
              }
              style={{ width: 260 }}
              onChange={(event) => {
                setKeywordInput(event.target.value);
                if (!event.target.value) applyKeyword('');
              }}
              onSearch={applyKeyword}
              loading={dataLoading || boardLoading}
            />
            <Button
              size="middle"
              onClick={addFilter}
              disabled={
                !dynamicConditionsVisible ||
                filterableColumns.length === 0 ||
                runtimeFilters.length >= 20
              }
            >
              添加筛选
            </Button>
            {hasConditions && dynamicConditionsVisible ? (
              <Button onClick={clearConditions}>清空条件</Button>
            ) : null}
            {detail.groupBy.length > 0 ? (
              <Segmented
                size="middle"
                value={mode}
                onChange={(value) => setMode(value as ViewMode)}
                options={[
                  { label: '表格', value: 'table' },
                  { label: '看板', value: 'board' }
                ]}
              />
            ) : null}
            {!aggregated && availableColumns.length > 0 ? (
              <Dropdown
                menu={{
                  items: columnMenuItems,
                  onClick: ({ domEvent }) => domEvent.stopPropagation()
                }}
                trigger={['click']}
              >
                <Button>
                  列显隐 <DownOutlined style={{ fontSize: 10 }} />
                </Button>
              </Dropdown>
            ) : null}
          </Space>

          {dynamicConditionsVisible ? runtimeFilters.map((filter) => {
            const column = filterableColumns.find((item) => item.fieldCode === filter.fieldCode);
            const operators = column ? operatorsOf(column) : VALUE_OPERATORS;
            return (
              <div
                key={filter.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: 8,
                  padding: 8,
                  background: tokens.colorFillTertiary,
                  borderRadius: tokens.radiusSm
                }}
              >
                <Select
                  aria-label="筛选字段"
                  style={{ minWidth: 160 }}
                  value={filter.fieldCode}
                  options={filterableColumns.map((item) => ({
                    value: item.fieldCode,
                    label: item.label
                  }))}
                  onChange={(fieldCode) => {
                    const nextColumn = filterableColumns.find((item) => item.fieldCode === fieldCode);
                    updateFilter(filter.id, {
                      fieldCode,
                      operator: nextColumn ? operatorsOf(nextColumn)[0] ?? 'eq' : 'eq',
                      value: undefined
                    });
                  }}
                />
                <Select
                  aria-label="筛选运算符"
                  style={{ width: 140 }}
                  value={filter.operator}
                  options={operators.map((operator) => ({
                    value: operator,
                    label: OPERATOR_LABELS[operator]
                  }))}
                  onChange={(operator) =>
                    updateFilter(filter.id, { operator, value: undefined })
                  }
                />
                {column ? (
                  <FilterValueEditor
                    column={column}
                    operator={filter.operator}
                    value={filter.value}
                    onChange={(value) => updateFilter(filter.id, { value })}
                  />
                ) : null}
                <Button
                  type="text"
                  aria-label="删除筛选条件"
                  onClick={() => {
                    setRuntimeFilters((items) => items.filter((item) => item.id !== filter.id));
                    resetConditionPages();
                  }}
                >
                  删除
                </Button>
                {compiled.errors[filter.id] ? (
                  <Typography.Text type="danger" style={{ flexBasis: '100%' }}>
                    {compiled.errors[filter.id]}
                  </Typography.Text>
                ) : null}
              </div>
            );
          }) : null}
          {hasFilterErrors && dynamicConditionsVisible ? (
            <Alert type="warning" showIcon message="请完整填写筛选条件，修正后会自动查询。" />
          ) : null}

          {detail.filters.length > 0 || detail.sorts.length > 0 ? (
            <Space size={4} wrap>
              {detail.filters.map((filter) => (
                <Tag key={`${filter.fieldCode}-${filter.operator}`} color="blue">
                  固定条件 {filter.fieldCode} {filter.operator} {displayValue(filter.value)}
                </Tag>
              ))}
              {detail.sorts.map((sort) => (
                <Tag key={`${sort.aggregation ?? sort.fieldCode}-${sort.direction}`}>
                  保存排序 {sort.aggregation ?? sort.fieldCode}{' '}
                  {sort.direction === 'ASC' ? '升序' : '降序'}
                </Tag>
              ))}
            </Space>
          ) : null}
        </Space>
      </Card>

      {mode === 'board' && detail.groupBy.length > 0 ? (
        <Space direction="vertical" size={12} style={{ width: '100%', minWidth: 0 }}>
          {summaryLoading && !summary && recordTotal === null ? (
            <SkeletonCard rows={2} />
          ) : summaryError ? (
            <RequestFailure
              compact
              cause={summaryError}
              fallback="指标加载失败"
              onRetry={() => setSummaryRetryKey((value) => value + 1)}
            />
          ) : (
            <StatCards
              items={
                detail.aggregations.length > 0
                  ? detail.aggregations.map((aggregate) => ({
                      label: aggregate.displayName,
                      value: metricValue(summary?.[aggregate.displayName])
                    }))
                  : [{ label: '记录数', value: metricValue(recordTotal) }]
              }
            />
          )}

          {boardLoading && !boardPage ? (
            <div style={{ display: 'flex', gap: 12, overflowX: 'auto' }}>
              <SkeletonCard rows={5} style={{ width: 312, flex: '0 0 312px' }} />
              <SkeletonCard rows={5} style={{ width: 312, flex: '0 0 312px' }} />
            </div>
          ) : boardError ? (
            <RequestFailure
              cause={boardError}
              fallback="看板分组加载失败"
              onRetry={() => setBoardRetryKey((value) => value + 1)}
            />
          ) : !boardPage || boardPage.groups.length === 0 ? (
            <EmptyState
              title="暂无分组"
              description={hasConditions ? '当前条件下没有匹配记录。' : '当前视图还没有记录。'}
              secondaryAction={hasConditions ? <Button onClick={clearConditions}>清空条件</Button> : undefined}
            />
          ) : (
            <>
              <div
                aria-label={`${detail.groupBy[0]?.label ?? '分组'}看板`}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  overflowX: 'auto',
                  paddingBottom: 8
                }}
              >
                {boardPage.groups.map((group) => (
                  <BoardColumn
                    key={groupKeyOf(group.value)}
                    appId={appId}
                    viewCode={viewCode}
                    group={group}
                    columns={selectedColumns}
                    conditions={conditions}
                    conditionsKey={conditionsKey}
                    reloadKey={reloadKey + boardRetryKey + dataRetryKey}
                    disabled={hasFilterErrors}
                    onOpenRecord={onOpenRecord}
                    renderActions={(record) => (
                      <RecordActions
                        record={record}
                        onView={onOpenRecord}
                        onEdit={readOnly ? undefined : onEditRecord}
                        onDelete={formCode && !readOnly ? confirmDelete : undefined}
                        deleting={deletingId === recordIdOf(record)}
                      />
                    )}
                  />
                ))}
              </div>
              <Pagination
                style={{ alignSelf: 'flex-end' }}
                current={boardPage.current}
                pageSize={boardPage.size}
                total={boardPage.total}
                showSizeChanger
                pageSizeOptions={[3, 6, 12, 24]}
                showTotal={(value) => `共 ${value} 组`}
                onChange={(next, nextSize) => {
                  if (nextSize !== boardSize) {
                    setBoardSize(nextSize);
                    setBoardCurrent(1);
                  } else {
                    setBoardCurrent(next);
                  }
                }}
              />
            </>
          )}
        </Space>
      ) : (
        <Card size="small">
          {dataLoading && !activePage ? (
            <SkeletonTable rows={4} columns={Math.max(columns.length, 3)} />
          ) : dataError ? (
            <RequestFailure
              cause={dataError}
              fallback="数据加载失败"
              onRetry={() => setDataRetryKey((value) => value + 1)}
            />
          ) : (
            <Table<RuntimeRecord>
              rowKey={(record) => recordIdOf(record) ?? JSON.stringify(record)}
              size="small"
              loading={dataLoading}
              columns={columns}
              dataSource={(aggregated ? aggregatePage?.rows : page?.records) ?? []}
              locale={{
                emptyText: (
                  <EmptyState
                    compact
                    title="暂无数据"
                    description={hasConditions && !aggregated ? '当前条件下没有匹配记录。' : undefined}
                    secondaryAction={
                      hasConditions && !aggregated ? <Button onClick={clearConditions}>清空条件</Button> : undefined
                    }
                  />
                )
              }}
              scroll={{ x: Math.max(720, columns.length * 150) }}
              onRow={(record) => {
                const recordId = recordIdOf(record);
                const clickable = !aggregated && Boolean(recordId && onOpenRecord);
                return {
                  tabIndex: clickable ? 0 : undefined,
                  role: clickable ? 'button' : undefined,
                  style: clickable ? { cursor: 'pointer' } : undefined,
                  onClick: clickable && recordId ? () => onOpenRecord?.(recordId) : undefined,
                  onKeyDown: clickable && recordId
                    ? (event: KeyboardEvent<HTMLTableRowElement>) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onOpenRecord?.(recordId);
                        }
                      }
                    : undefined
                };
              }}
              onChange={(pagination, _filters, sorter) => {
                const nextSize = pagination.pageSize ?? pageSize;
                if (nextSize !== pageSize) {
                  setPageSize(nextSize);
                  setCurrent(1);
                  return;
                }
                if (!aggregated) {
                  const result = Array.isArray(sorter)
                    ? sorter[0]
                    : (sorter as SorterResult<RuntimeRecord>);
                  const fieldCode = result?.order && result.columnKey ? String(result.columnKey) : null;
                  const nextSorts: RuntimeSort[] = fieldCode
                    ? [
                        {
                          fieldCode,
                          direction: result?.order === 'descend' ? 'DESC' : 'ASC'
                        }
                      ]
                    : [];
                  if (JSON.stringify(nextSorts) !== JSON.stringify(sorts)) {
                    setSorts(nextSorts);
                    setCurrent(1);
                    setBoardCurrent(1);
                    return;
                  }
                }
                setCurrent(pagination.current ?? 1);
              }}
              pagination={{
                current: activePage?.current ?? current,
                pageSize: activePage?.size ?? pageSize,
                total,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50, 100],
                showQuickJumper: true,
                showTotal: (value) => `共 ${value} ${aggregated ? '组' : '条'}`
              }}
            />
          )}
        </Card>
      )}
    </Space>
  );
}

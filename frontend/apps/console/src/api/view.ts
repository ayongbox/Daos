import type { FieldLogicalType } from '@daos/metadata';
import type { PageLayout } from '../page/pageLayout';
import { client } from './client';

export interface ViewSummary {
  viewId: string;
  viewCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  viewType: string;
}

export interface ViewOptionSpec {
  code: string;
  label: string;
  color?: string | null;
}

export interface ViewColumnSpec {
  fieldId: string;
  fieldCode: string;
  label: string;
  visible: boolean;
  width?: number | null;
  sortOrder: number;
  logicalType: FieldLogicalType;
  filterable: boolean;
  sortable: boolean;
  searchable: boolean;
  readable: boolean;
  options: ViewOptionSpec[];
}

export interface ViewFilterSpec {
  fieldId: string;
  fieldCode: string;
  operator: string;
  value?: unknown;
}

export interface ViewSortSpec {
  fieldId: string | null;
  fieldCode: string | null;
  aggregation: string | null;
  direction: 'ASC' | 'DESC';
}

export interface ViewGroupSpec {
  fieldId: string;
  fieldCode: string;
  label: string;
}

export interface ViewAggregationSpec {
  function: 'count' | 'count_distinct' | 'sum' | 'avg' | 'min' | 'max';
  fieldId?: string | null;
  fieldCode?: string | null;
  displayName: string;
}

export interface ViewDetail {
  viewId: string;
  viewCode: string;
  displayName: string;
  tableId: string;
  tableCode: string;
  viewType: string;
  pageSize: number;
  columns: ViewColumnSpec[];
  filters: ViewFilterSpec[];
  sorts: ViewSortSpec[];
  groupBy: ViewGroupSpec[];
  aggregations: ViewAggregationSpec[];
}

export interface ViewPage {
  total: number;
  current: number;
  size: number;
  records: Record<string, unknown>[];
}

export interface ViewAggregatePage {
  total: number;
  current: number;
  size: number;
  rows: Record<string, unknown>[];
}

export type RuntimeFilterOperator =
  | 'eq'
  | 'ne'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'empty'
  | 'not_empty'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'in'
  | 'not_in';

export interface RuntimeFilter {
  fieldCode: string;
  operator: RuntimeFilterOperator;
  value?: unknown;
}

export interface RuntimeSort {
  fieldCode: string;
  direction: 'ASC' | 'DESC';
}

export interface RuntimeQuery {
  keyword?: string | null;
  filters: RuntimeFilter[];
  sorts: RuntimeSort[];
  current: number;
  size: number;
}

export interface BoardGroup {
  value: unknown;
  displayValue: string;
  recordCount: number;
  aggregations: Record<string, unknown>;
}

export interface BoardGroupPage {
  total: number;
  current: number;
  size: number;
  groups: BoardGroup[];
}

export interface BoardCardsRequest {
  groupValue: unknown;
  query: RuntimeQuery;
}

export interface MenuSummary {
  menuId: string;
  menuCode: string;
  displayName: string;
  icon?: string | null;
  menuType: 'VIEW' | 'FORM' | 'TABLE' | 'GROUP';
  targetId: string;
  targetCode?: string | null;
  formCode?: string | null;
  layout?: PageLayout | null;
  /** 菜单归属的父级分组 id（ext.groupId）：叶子=所在分组，子分组=父分组；顶级分组与未分组菜单为 null。 */
  groupId?: string | null;
}

export const viewApi = {
  views: (appId: string) => client.get<ViewSummary[]>(`/api/apps/${appId}/views`),
  view: (appId: string, viewCode: string) =>
    client.get<ViewDetail>(`/api/apps/${appId}/views/${encodeURIComponent(viewCode)}`),
  viewRecords: (appId: string, viewCode: string, current = 1, size = 0) =>
    client.get<ViewPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/records?current=${current}&size=${size}`
    ),
  viewAggregate: (appId: string, viewCode: string, current = 1, size = 0) =>
    client.get<ViewAggregatePage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/aggregate?current=${current}&size=${size}`
    ),
  viewSummary: (appId: string, viewCode: string) =>
    client.get<Record<string, unknown>>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/summary`
    ),
  queryViewRecords: (appId: string, viewCode: string, query: RuntimeQuery) =>
    client.post<ViewPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/records/query`,
      query
    ),
  queryViewSummary: (appId: string, viewCode: string, query: RuntimeQuery) =>
    client.post<Record<string, unknown>>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/summary/query`,
      query
    ),
  viewBoardGroups: (appId: string, viewCode: string, query: RuntimeQuery) =>
    client.post<BoardGroupPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/board/groups`,
      query
    ),
  viewBoardCards: (appId: string, viewCode: string, body: BoardCardsRequest) =>
    client.post<ViewPage>(
      `/api/apps/${appId}/views/${encodeURIComponent(viewCode)}/board/cards`,
      body
    ),
  menus: (appId: string) => client.get<MenuSummary[]>(`/api/apps/${appId}/menus`)
};

import { useEffect, useMemo, useState } from 'react';
import {
  App as AntApp,
  Button,
  Card,
  Input,
  InputNumber,
  List,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ConditionRow,
  ConditionValueControl,
  PanelSection,
  newId,
  now,
  uniqueCode,
  type ConditionField
} from '@daos/designer';
import { CODE_PATTERN, EmptyState, tokens } from '@daos/ui';
import { componentFor } from '@daos/renderer';
import type {
  AggregateFunction,
  ConditionOperator,
  MenuType,
  SchemaApp,
  SchemaField,
  SchemaMenu,
  SchemaTable,
  SchemaView,
  SortDirection,
  ViewAggregation,
  ViewColumn,
  ViewFilter,
  ViewHaving
} from '@daos/metadata';

const AGGREGATE_FUNCTIONS: Array<{ value: AggregateFunction; label: string }> = [
  { value: 'count', label: '计数' },
  { value: 'count_distinct', label: '去重计数' },
  { value: 'sum', label: '求和' },
  { value: 'avg', label: '平均值' },
  { value: 'min', label: '最小值' },
  { value: 'max', label: '最大值' }
];

const FILTER_OPERATORS: Array<{ value: ConditionOperator; label: string }> = [
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'contains', label: '包含' },
  { value: 'not_contains', label: '不包含' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'empty', label: '为空' },
  { value: 'not_empty', label: '不为空' },
  { value: 'in', label: '属于' },
  { value: 'not_in', label: '不属于' }
];

/** HAVING 只支持对汇总列的比较。 */
const HAVING_OPERATORS: Array<{ value: ConditionOperator; label: string }> = [
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于等于' },
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于等于' },
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'in', label: '属于' },
  { value: 'not_in', label: '不属于' }
];

function visibleFields(table: SchemaTable) {
  return table.fields.filter(
    (field) => !field.deleted && field.logicalType !== 'formula' && field.logicalType !== 'rollup'
  );
}

function defaultColumns(table: SchemaTable): ViewColumn[] {
  return table.fields
    .filter((field) => !field.deleted)
    .map((field, index) => ({
      fieldId: field.id,
      visible: !field.ui.hiddenInList,
      width: null,
      sortOrder: index
    }));
}

export function createView(app: SchemaApp, table: SchemaTable): SchemaView {
  const timestamp = now();
  return {
    id: newId(),
    appId: app.id,
    tableId: table.id,
    code: uniqueCode(`view_${table.code}`, (app.views ?? []).map((view) => view.code)),
    displayName: `${table.displayName}列表`,
    description: null,
    viewType: 'GRID',
    columns: defaultColumns(table),
    filters: [],
    sorts: [],
    groupBy: [],
    aggregations: [],
    having: [],
    pageSize: 20,
    status: 'DRAFT',
    ext: {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

function menuTargets(app: SchemaApp, type: MenuType) {
  if (type === 'VIEW') return (app.views ?? []).map((view) => ({ value: view.id, label: view.displayName }));
  if (type === 'FORM') return (app.forms ?? []).map((form) => ({ value: form.id, label: form.displayName }));
  return app.tables.map((table) => ({ value: table.id, label: table.displayName }));
}

export function createMenu(
  app: SchemaApp,
  type: MenuType,
  overrides?: {
    code?: string;
    targetId?: string;
    displayName?: string;
    sortOrder?: number;
    ext?: Record<string, unknown>;
  }
): SchemaMenu {
  const timestamp = now();
  const target = overrides?.targetId
    ? { value: overrides.targetId, label: overrides.displayName }
    : menuTargets(app, type)[0];
  return {
    id: newId(),
    appId: app.id,
    code: uniqueCode(
      overrides?.code ?? `menu_${(app.menus ?? []).length + 1}`,
      (app.menus ?? []).map((menu) => menu.code)
    ),
    displayName: overrides?.displayName ?? target?.label ?? '新菜单',
    icon: null,
    menuType: type,
    targetId: target?.value ?? '',
    sortOrder: overrides?.sortOrder ?? (app.menus ?? []).length,
    visible: true,
    status: 'DRAFT',
    ext: overrides?.ext ?? {},
    createdBy: 'console',
    createdAt: timestamp,
    updatedBy: 'console',
    updatedAt: timestamp,
    deleted: false,
    schemaVersion: 1
  };
}

/** 视图条件字段：值控件形态由字段类型决定，选项取自字段配置。 */
function conditionFieldOf(field: SchemaField): ConditionField {
  const config = field.config as { options?: Array<{ label: string; code: string }> };
  const options = (config.options ?? []).map((option) => ({ label: option.label, value: option.code }));
  return {
    value: field.id,
    label: field.displayName,
    component: componentFor(field.logicalType),
    options: options.length > 0 ? options : undefined
  };
}

export function ViewDesigner({
  app,
  onChange,
  initialViewId
}: {
  app: SchemaApp;
  onChange: (next: SchemaApp) => void;
  initialViewId?: string | null;
}) {
  const { message, modal } = AntApp.useApp();
  const views = app.views ?? [];
  const menus = app.menus ?? [];
  const [selectedViewId, setSelectedViewId] = useState<string | null>(
    initialViewId ?? views[0]?.id ?? null
  );

  useEffect(() => {
    if (selectedViewId && views.some((view) => view.id === selectedViewId)) return;
    setSelectedViewId(views[0]?.id ?? null);
  }, [selectedViewId, views]);

  // 深链：从工作台/健康检查定位到指定视图
  useEffect(() => {
    if (!initialViewId) return;
    if (views.some((view) => view.id === initialViewId)) {
      setSelectedViewId(initialViewId);
    }
  }, [initialViewId, views]);

  const selectedView = views.find((view) => view.id === selectedViewId) ?? null;
  const viewTable = app.tables.find((table) => table.id === selectedView?.tableId) ?? null;

  const filterConditionFields = viewTable ? visibleFields(viewTable).map(conditionFieldOf) : [];
  const havingConditionFields: ConditionField[] = (selectedView?.aggregations ?? []).map(
    (aggregate) => ({ value: aggregate.displayName, label: aggregate.displayName, component: 'number' })
  );

  function patchView(viewId: string, update: (view: SchemaView) => SchemaView) {
    onChange({
      ...app,
      views: views.map((view) => (view.id === viewId ? update(view) : view))
    });
  }

  function addView() {
    const table = app.tables[0];
    if (!table) {
      message.warning('请先在数据建模中创建数据表');
      return;
    }
    const view = createView(app, table);
    onChange({ ...app, views: [...views, view] });
    setSelectedViewId(view.id);
  }

  function deleteView(view: SchemaView) {
    const boundMenus = menus.filter(
      (menu) => menu.menuType === 'VIEW' && menu.targetId === view.id
    );
    modal.confirm({
      title: `删除视图「${view.displayName}」？`,
      content: boundMenus.length
        ? `同时会删除 ${boundMenus.length} 个指向该视图的菜单`
        : '删除后保存草稿生效',
      okText: '删除',
      cancelText: '取消',
      okButtonProps: { danger: true },
      onOk: () => {
        onChange({
          ...app,
          views: views.filter((item) => item.id !== view.id),
          menus: menus.filter(
            (menu) => !(menu.menuType === 'VIEW' && menu.targetId === view.id)
          )
        });
      }
    });
  }

  const columnRows = useMemo(
    () =>
      selectedView && viewTable
        ? [...selectedView.columns].sort((a, b) => a.sortOrder - b.sortOrder)
        : [],
    [selectedView, viewTable]
  );

  /** 汇总视图可按分组字段或汇总列排序；普通视图按任意表字段排序。 */
  const sortOptions = useMemo(() => {
    if (!selectedView || !viewTable) return [];
    if (selectedView.aggregations.length === 0) {
      return visibleFields(viewTable).map((field) => ({
        value: field.id,
        label: field.displayName
      }));
    }
    return [
      ...visibleFields(viewTable)
        .filter((field) => selectedView.groupBy.includes(field.id))
        .map((field) => ({ value: field.id, label: field.displayName })),
      ...selectedView.aggregations.map((aggregate) => ({
        value: `agg:${aggregate.displayName}`,
        label: `汇总 · ${aggregate.displayName}`
      }))
    ];
  }, [selectedView, viewTable]);

  function updateColumn(fieldId: string, update: (column: ViewColumn) => ViewColumn) {
    if (!selectedView) return;
    patchView(selectedView.id, (view) => ({
      ...view,
      columns: view.columns.map((column) =>
        column.fieldId === fieldId ? update(column) : column
      )
    }));
  }

  function moveColumn(fieldId: string, delta: number) {
    if (!selectedView) return;
    const ordered = [...columnRows];
    const index = ordered.findIndex((column) => column.fieldId === fieldId);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    const current = ordered[index];
    const swap = ordered[target];
    if (!current || !swap) return;
    patchView(selectedView.id, (view) => ({
      ...view,
      columns: view.columns.map((column) => {
        if (column.fieldId === current.fieldId) return { ...column, sortOrder: swap.sortOrder };
        if (column.fieldId === swap.fieldId) return { ...column, sortOrder: current.sortOrder };
        return column;
      })
    }));
  }

  function syncColumns() {
    if (!selectedView || !viewTable) return;
    const existing = new Map(selectedView.columns.map((column) => [column.fieldId, column]));
    patchView(selectedView.id, (view) => ({
      ...view,
      columns: defaultColumns(viewTable).map((column) => existing.get(column.fieldId) ?? column)
    }));
  }

  const columnConfig: ColumnsType<ViewColumn> = [
    {
      title: '显示',
      width: 60,
      render: (_, column) => (
        <Switch
          size="small"
          checked={column.visible}
          onChange={(visible) => updateColumn(column.fieldId, (item) => ({ ...item, visible }))}
        />
      )
    },
    {
      title: '字段',
      render: (_, column) => {
        const field = viewTable?.fields.find((item) => item.id === column.fieldId);
        return (
          <Space size={6}>
            <Typography.Text>{field?.displayName ?? column.fieldId}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {field?.code}
            </Typography.Text>
          </Space>
        );
      }
    },
    {
      title: '宽度',
      width: 100,
      render: (_, column) => (
        <InputNumber
          size="small"
          min={40}
          max={1000}
          placeholder="自动"
          value={column.width ?? undefined}
          onChange={(value) => updateColumn(column.fieldId, (item) => ({ ...item, width: value ?? null }))}
        />
      )
    },
    {
      title: '顺序',
      width: 90,
      render: (_, column) => (
        <Space size={2}>
          <Button size="small" type="text" onClick={() => moveColumn(column.fieldId, -1)}>
            ↑
          </Button>
          <Button size="small" type="text" onClick={() => moveColumn(column.fieldId, 1)}>
            ↓
          </Button>
        </Space>
      )
    }
  ];

  return (
    <Space direction="vertical" style={{ width: '100%' }} size={12}>
      <Card size="small">
        <Space size={8} wrap>
          <Typography.Text strong>视图与报表</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            视图定义列表列、筛选与排序；页面入口在「页面」中统一配置。
          </Typography.Text>
        </Space>
      </Card>

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <Card
                  size="small"
                  style={{ width: 240, flex: '0 0 240px' }}
                  title="视图"
                  extra={
                    <Button size="small" type="text" onClick={addView}>
                      新建
                    </Button>
                  }
                >
                  <List
                    size="small"
                    dataSource={views}
                    locale={{ emptyText: '暂无视图' }}
                    renderItem={(view) => (
                      <List.Item
                        style={{
                          cursor: 'pointer',
                          borderRadius: tokens.radiusSm,
                          paddingInline: 12,
                          background: view.id === selectedViewId ? tokens.colorPrimaryBg : undefined
                        }}
                        onClick={() => setSelectedViewId(view.id)}
                      >
                        <List.Item.Meta
                          title={view.displayName}
                          description={app.tables.find((table) => table.id === view.tableId)?.displayName}
                        />
                      </List.Item>
                    )}
                  />
                </Card>

                {selectedView && viewTable ? (
                  <Card
                    size="small"
                    style={{ flex: 1, minWidth: 420 }}
                    title={
                      <Space size={8}>
                        <Input
                          value={selectedView.displayName}
                          style={{ width: 200 }}
                          onChange={(event) =>
                            patchView(selectedView.id, (view) => ({
                              ...view,
                              displayName: event.target.value,
                              updatedAt: now()
                            }))
                          }
                        />
                        <Tag>{selectedView.code}</Tag>
                      </Space>
                    }
                    extra={
                      <Button size="small" danger type="text" onClick={() => deleteView(selectedView)}>
                        删除视图
                      </Button>
                    }
                  >
                    <Space direction="vertical" style={{ width: '100%' }} size={12}>
                      <Space size={12} wrap>
                        <span>
                          数据表：
                          <Select
                            style={{ width: 200 }}
                            value={selectedView.tableId}
                            options={app.tables.map((table) => ({ value: table.id, label: table.displayName }))}
                            onChange={(tableId) => {
                              const table = app.tables.find((item) => item.id === tableId);
                              if (!table) return;
                              patchView(selectedView.id, (view) => ({
                                ...view,
                                tableId,
                                columns: defaultColumns(table),
                                filters: [],
                                sorts: []
                              }));
                            }}
                          />
                        </span>
                        <span>
                          视图编码：
                          <Input
                            style={{ width: 180 }}
                            value={selectedView.code}
                            status={CODE_PATTERN.test(selectedView.code) ? undefined : 'error'}
                            onChange={(event) =>
                              patchView(selectedView.id, (view) => ({
                                ...view,
                                code: event.target.value,
                                updatedAt: now()
                              }))
                            }
                          />
                        </span>
                        <span>
                          每页：
                          <InputNumber
                            min={1}
                            max={200}
                            value={selectedView.pageSize}
                            onChange={(value) =>
                              patchView(selectedView.id, (view) => ({
                                ...view,
                                pageSize: value ?? 20
                              }))
                            }
                          />
                        </span>
                      </Space>

                      <PanelSection
                        title="列配置"
                        extra={
                          <Button size="small" type="link" onClick={syncColumns}>
                            同步表字段
                          </Button>
                        }
                      >
                        <Table
                          rowKey="fieldId"
                          size="small"
                          pagination={false}
                          columns={columnConfig}
                          dataSource={columnRows}
                          locale={{ emptyText: '还没有列配置，运行时默认显示全部字段' }}
                        />
                      </PanelSection>

                      <PanelSection
                        title="默认筛选"
                        extra={
                          <Button
                            size="small"
                            type="link"
                            onClick={() =>
                              patchView(selectedView.id, (view) => ({
                                ...view,
                                filters: [
                                  ...view.filters,
                                  { fieldId: visibleFields(viewTable)[0]?.id ?? '', operator: 'eq', value: null }
                                ]
                              }))
                            }
                          >
                            添加条件
                          </Button>
                        }
                      >
                        {selectedView.filters.length === 0 ? (
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            没有默认筛选，运行时返回全部有权限的记录
                          </Typography.Text>
                        ) : (
                          <Space direction="vertical" style={{ width: '100%' }} size={6}>
                            {selectedView.filters.map((filter, index) => {
                              const patchFilter = (update: Partial<ViewFilter>) =>
                                patchView(selectedView.id, (view) => ({
                                  ...view,
                                  filters: view.filters.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, ...update } : item
                                  )
                                }));
                              return (
                                <ConditionRow
                                  key={`filter-${index}`}
                                  fields={filterConditionFields}
                                  fieldId={filter.fieldId}
                                  onFieldChange={(fieldId) => patchFilter({ fieldId })}
                                  operators={FILTER_OPERATORS}
                                  operator={filter.operator}
                                  onOperatorChange={(operator) => patchFilter({ operator })}
                                  onRemove={() =>
                                    patchView(selectedView.id, (view) => ({
                                      ...view,
                                      filters: view.filters.filter((_, itemIndex) => itemIndex !== index)
                                    }))
                                  }
                                >
                                  <ConditionValueControl
                                    field={filterConditionFields.find((item) => item.value === filter.fieldId)}
                                    operator={filter.operator}
                                    value={filter.value}
                                    onChange={(value) => patchFilter({ value })}
                                  />
                                </ConditionRow>
                              );
                            })}
                          </Space>
                        )}
                      </PanelSection>

                      <PanelSection
                        title="默认排序"
                        extra={
                          <Button
                            size="small"
                            type="link"
                            onClick={() =>
                              patchView(selectedView.id, (view) => ({
                                ...view,
                                sorts: [
                                  ...view.sorts,
                                  { fieldId: visibleFields(viewTable)[0]?.id ?? '', direction: 'DESC' }
                                ]
                              }))
                            }
                          >
                            添加排序
                          </Button>
                        }
                      >
                        {selectedView.sorts.length === 0 ? (
                          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                            未配置默认排序
                          </Typography.Text>
                        ) : (
                          <Space direction="vertical" style={{ width: '100%' }} size={6}>
                            {selectedView.sorts.map((sort, index) => (
                              <Space key={`sort-${index}`} size={6}>
                                <Select
                                  style={{ width: 180 }}
                                  value={
                                    sort.aggregation
                                      ? `agg:${sort.aggregation}`
                                      : sort.fieldId ?? undefined
                                  }
                                  options={sortOptions}
                                  onChange={(value: string) =>
                                    patchView(selectedView.id, (view) => ({
                                      ...view,
                                      sorts: view.sorts.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? value.startsWith('agg:')
                                            ? {
                                                aggregation: value.slice(4),
                                                fieldId: null,
                                                direction: item.direction
                                              }
                                            : {
                                                fieldId: value,
                                                aggregation: null,
                                                direction: item.direction
                                              }
                                          : item
                                      )
                                    }))
                                  }
                                />
                                <Select
                                  style={{ width: 90 }}
                                  value={sort.direction}
                                  options={[
                                    { value: 'ASC', label: '升序' },
                                    { value: 'DESC', label: '降序' }
                                  ]}
                                  onChange={(direction: SortDirection) =>
                                    patchView(selectedView.id, (view) => ({
                                      ...view,
                                      sorts: view.sorts.map((item, itemIndex) =>
                                        itemIndex === index ? { ...item, direction } : item
                                      )
                                    }))
                                  }
                                />
                                <Button
                                  size="small"
                                  type="text"
                                  danger
                                  onClick={() =>
                                    patchView(selectedView.id, (view) => ({
                                      ...view,
                                      sorts: view.sorts.filter((_, itemIndex) => itemIndex !== index)
                                    }))
                                  }
                                >
                                  删除
                                </Button>
                              </Space>
                            ))}
                          </Space>
                        )}
                      </PanelSection>

                      <PanelSection
                        title="分组与汇总"
                        extra={
                          <Button
                            size="small"
                            type="link"
                            onClick={() =>
                              patchView(selectedView.id, (view) => ({
                                ...view,
                                aggregations: [
                                  ...view.aggregations,
                                  {
                                    function: 'count',
                                    fieldId: null,
                                    displayName: `记录数${view.aggregations.length + 1}`
                                  }
                                ]
                              }))
                            }
                          >
                            添加汇总列
                          </Button>
                        }
                      >
                        <Space direction="vertical" style={{ width: '100%' }} size={8}>
                          <span>
                            分组字段：
                            <Select
                              mode="multiple"
                              style={{ minWidth: 280 }}
                              placeholder="不分组时对所有记录汇总"
                              value={selectedView.groupBy}
                              options={visibleFields(viewTable).map((field) => ({
                                value: field.id,
                                label: field.displayName
                              }))}
                              onChange={(groupBy: string[]) =>
                                patchView(selectedView.id, (view) => ({
                                  ...view,
                                  groupBy,
                                  sorts: view.sorts.filter(
                                    (sort) =>
                                      sort.aggregation != null ||
                                      groupBy.includes(sort.fieldId ?? '')
                                  )
                                }))
                              }
                            />
                          </span>

                          {selectedView.aggregations.length === 0 ? (
                            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                              未配置汇总列，视图按普通记录列表运行
                            </Typography.Text>
                          ) : (
                            <Space direction="vertical" style={{ width: '100%' }} size={6}>
                              {selectedView.aggregations.map((aggregate, index) => (
                                <Space key={`agg-${index}`} size={6} wrap>
                                  <Select
                                    style={{ width: 110 }}
                                    value={aggregate.function}
                                    options={AGGREGATE_FUNCTIONS}
                                    onChange={(func: AggregateFunction) =>
                                      patchView(selectedView.id, (view) => ({
                                        ...view,
                                        aggregations: view.aggregations.map((item, itemIndex) => {
                                          if (itemIndex !== index) return item;
                                          if (func !== 'count' && !item.fieldId) {
                                            const numericField = visibleFields(viewTable).find((field) =>
                                              ['number', 'decimal', 'rating', 'progress'].includes(
                                                field.logicalType
                                              )
                                            );
                                            return {
                                              ...item,
                                              function: func,
                                              fieldId: numericField?.id ?? visibleFields(viewTable)[0]?.id ?? null
                                            };
                                          }
                                          return { ...item, function: func };
                                        })
                                      }))
                                    }
                                  />
                                  <Select
                                    style={{ width: 160 }}
                                    value={aggregate.fieldId ?? '__all__'}
                                    options={[
                                      { value: '__all__', label: '全部记录' },
                                      ...visibleFields(viewTable).map((field) => ({
                                        value: field.id,
                                        label: field.displayName
                                      }))
                                    ]}
                                    onChange={(fieldId: string) =>
                                      patchView(selectedView.id, (view) => ({
                                        ...view,
                                        aggregations: view.aggregations.map((item, itemIndex) =>
                                          itemIndex === index
                                            ? {
                                                ...item,
                                                fieldId: fieldId === '__all__' ? null : fieldId
                                              }
                                            : item
                                        )
                                      }))
                                    }
                                  />
                                  <Input
                                    style={{ width: 160 }}
                                    placeholder="汇总列名称"
                                    value={aggregate.displayName}
                                    onChange={(event) => {
                                      const nextName = event.target.value;
                                      patchView(selectedView.id, (view) => {
                                        const previousName = view.aggregations[index]?.displayName;
                                        return {
                                          ...view,
                                          aggregations: view.aggregations.map(
                                            (item, itemIndex) =>
                                              itemIndex === index
                                                ? { ...item, displayName: nextName }
                                                : item
                                          ),
                                          having: view.having.map((item) =>
                                            item.aggregation === previousName
                                              ? { ...item, aggregation: nextName }
                                              : item
                                          ),
                                          sorts: view.sorts.map((item) =>
                                            item.aggregation === previousName
                                              ? { ...item, aggregation: nextName }
                                              : item
                                          )
                                        };
                                      });
                                    }}
                                  />
                                  <Button
                                    size="small"
                                    type="text"
                                    danger
                                    onClick={() =>
                                      patchView(selectedView.id, (view) => {
                                        const removed = view.aggregations[index]?.displayName;
                                        return {
                                          ...view,
                                          aggregations: view.aggregations.filter(
                                            (_, itemIndex) => itemIndex !== index
                                          ),
                                          having: view.having.filter(
                                            (item) => item.aggregation !== removed
                                          ),
                                          sorts: view.sorts.filter(
                                            (item) => item.aggregation !== removed
                                          )
                                        };
                                      })
                                    }
                                  >
                                    删除
                                  </Button>
                                </Space>
                              ))}
                              <Space size={8} wrap style={{ marginTop: 4 }}>
                                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                  HAVING 条件（汇总后过滤）：
                                </Typography.Text>
                                <Button
                                  size="small"
                                  type="link"
                                  onClick={() =>
                                    patchView(selectedView.id, (view) => ({
                                      ...view,
                                      having: [
                                        ...view.having,
                                        {
                                          aggregation: view.aggregations[0]?.displayName ?? '',
                                          operator: 'gt',
                                          value: 0
                                        }
                                      ]
                                    }))
                                  }
                                >
                                  添加条件
                                </Button>
                              </Space>
                              {selectedView.having.map((condition, index) => {
                                const patchHaving = (update: Partial<ViewHaving>) =>
                                  patchView(selectedView.id, (view) => ({
                                    ...view,
                                    having: view.having.map((item, itemIndex) =>
                                      itemIndex === index ? { ...item, ...update } : item
                                    )
                                  }));
                                return (
                                  <ConditionRow
                                    key={`having-${index}`}
                                    fields={havingConditionFields}
                                    fieldId={condition.aggregation}
                                    onFieldChange={(aggregation) => patchHaving({ aggregation })}
                                    operators={HAVING_OPERATORS}
                                    operator={condition.operator}
                                    onOperatorChange={(operator) => patchHaving({ operator })}
                                    onRemove={() =>
                                      patchView(selectedView.id, (view) => ({
                                        ...view,
                                        having: view.having.filter((_, itemIndex) => itemIndex !== index)
                                      }))
                                    }
                                  >
                                    <ConditionValueControl
                                      field={havingConditionFields.find(
                                        (item) => item.value === condition.aggregation
                                      )}
                                      operator={condition.operator}
                                      value={condition.value}
                                      onChange={(value) => patchHaving({ value })}
                                    />
                                  </ConditionRow>
                                );
                              })}
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                汇总视图运行端只展示分组字段与汇总列；排序可用分组字段或汇总列。
                              </Typography.Text>
                            </Space>
                          )}
                        </Space>
                      </PanelSection>
                    </Space>
                  </Card>
                ) : (
                  <Card size="small" style={{ flex: 1, minWidth: 420 }}>
                    <EmptyState title="创建或选择一个视图" />
                  </Card>
                )}
              </div>

    </Space>
  );
}

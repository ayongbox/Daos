package io.github.ayongbox.daos.runtime.view;

import io.github.ayongbox.daos.core.ir.AggregateFunction;
import io.github.ayongbox.daos.core.ir.FilterNode;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.ir.QueryRequest;
import io.github.ayongbox.daos.core.metadata.common.ConditionOperator;
import io.github.ayongbox.daos.core.metadata.common.FieldLogicalType;
import io.github.ayongbox.daos.core.metadata.common.SortDirection;
import io.github.ayongbox.daos.core.metadata.field.FieldConfig;
import io.github.ayongbox.daos.core.metadata.field.OptionItem;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.view.SchemaView;
import io.github.ayongbox.daos.core.metadata.view.ViewColumn;
import io.github.ayongbox.daos.core.metadata.view.ViewFilter;
import io.github.ayongbox.daos.core.metadata.view.ViewSort;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppNotPublishedException;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 视图运行时。只读生效快照，把视图配置解析为字段与查询条件后复用数据查询服务，
 * 因此租户隔离、行级权限与字段掩码与记录接口完全一致。
 */
public final class ViewService {

    private static final int MAX_FILTERS = 20;
    private static final int MAX_SORTS = 5;
    private static final int MAX_KEYWORD_LENGTH = 100;
    private static final int MAX_BOARD_GROUPS = 50;
    private static final int MAX_BOARD_CARDS = 50;
    private static final String RECORD_COUNT = "__record_count";

    private static final Set<ConditionOperator> TEXT_OPERATORS = EnumSet.of(
            ConditionOperator.EQ, ConditionOperator.NE,
            ConditionOperator.CONTAINS, ConditionOperator.NOT_CONTAINS,
            ConditionOperator.STARTS_WITH, ConditionOperator.ENDS_WITH,
            ConditionOperator.EMPTY, ConditionOperator.NOT_EMPTY,
            ConditionOperator.IN, ConditionOperator.NOT_IN);
    private static final Set<ConditionOperator> COMPARABLE_OPERATORS = EnumSet.of(
            ConditionOperator.EQ, ConditionOperator.NE,
            ConditionOperator.GT, ConditionOperator.GTE,
            ConditionOperator.LT, ConditionOperator.LTE, ConditionOperator.BETWEEN,
            ConditionOperator.EMPTY, ConditionOperator.NOT_EMPTY,
            ConditionOperator.IN, ConditionOperator.NOT_IN);
    private static final Set<ConditionOperator> VALUE_OPERATORS = EnumSet.of(
            ConditionOperator.EQ, ConditionOperator.NE,
            ConditionOperator.EMPTY, ConditionOperator.NOT_EMPTY,
            ConditionOperator.IN, ConditionOperator.NOT_IN);

    private final SnapshotStore snapshotStore;
    private final DataQueryService queryService;

    public ViewService(SnapshotStore snapshotStore, DataQueryService queryService) {
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.queryService = Objects.requireNonNull(queryService, "queryService");
    }

    public List<ViewSummary> listViews(String appId) {
        Objects.requireNonNull(appId, "appId");
        return snapshotStore.findActive(appId)
                .map(snapshot -> snapshot.app().views().stream()
                        .filter(view -> !view.deleted())
                        .map(view -> new ViewSummary(
                                view.id(),
                                view.code(),
                                view.displayName(),
                                view.tableId(),
                                table(snapshot, view.tableId()).code(),
                                view.viewType().name()))
                        .toList())
                .orElseGet(List::of);
    }

    public ViewDetail render(String appId, String viewCode) {
        return render(appId, viewCode, null);
    }

    /** 返回视图声明及当前成员实际可用的动态查询能力。 */
    public ViewDetail render(
            String appId, String viewCode, PermissionContext permissions) {
        SchemaSnapshot snapshot = requireActive(appId);
        SchemaView view = requireView(snapshot, viewCode);
        SchemaTable table = table(snapshot, view.tableId());
        Map<String, SchemaField> fieldsById = fieldsById(table);
        Set<String> hidden = permissions == null
                ? Set.of()
                : queryService.hiddenFieldIds(appId, table.id(), permissions);

        List<ViewColumnSpec> columns = resolvedColumns(view, table, fieldsById).stream()
                .map(column -> withFieldCapabilities(column, fieldsById.get(column.fieldId()), hidden))
                .toList();
        List<ViewFilterSpec> filters = view.filters().stream()
                .map(filter -> new ViewFilterSpec(
                        filter.fieldId(),
                        requireField(fieldsById, filter.fieldId(), view.code()).code(),
                        filter.operator(),
                        filter.value()))
                .toList();
        List<ViewSortSpec> sorts = view.sorts().stream()
                .map(sort -> {
                    if (sort.aggregation() != null) {
                        return new ViewSortSpec(null, null, sort.aggregation(), sort.direction().name());
                    }
                    SchemaField field = requireField(fieldsById, sort.fieldId(), view.code());
                    return new ViewSortSpec(field.id(), field.code(), null, sort.direction().name());
                })
                .toList();
        List<ViewGroupSpec> groupBy = view.groupBy().stream()
                .map(fieldId -> {
                    SchemaField field = requireField(fieldsById, fieldId, view.code());
                    return new ViewGroupSpec(field.id(), field.code(), field.displayName());
                })
                .toList();
        List<ViewAggregationSpec> aggregations = view.aggregations().stream()
                .map(aggregate -> {
                    SchemaField field = aggregate.fieldId() == null
                            ? null
                            : requireField(fieldsById, aggregate.fieldId(), view.code());
                    return new ViewAggregationSpec(
                            aggregate.function(), aggregate.fieldId(),
                            field == null ? null : field.code(), aggregate.displayName());
                })
                .toList();

        return new ViewDetail(
                view.id(), view.code(), view.displayName(), view.tableId(), table.code(),
                view.viewType().name(), view.pageSize(), columns, filters, sorts, groupBy, aggregations);
    }

    /** 执行视图的汇总查询。未配置汇总列时拒绝，避免退化成普通列表查询。 */
    public ViewAggregatePage aggregate(
            String appId, String viewCode, long current, long size, PermissionContext permissions) {
        return aggregate(appId, viewCode, RuntimeQuery.empty(), current, size, permissions);
    }

    public ViewAggregatePage aggregate(
            String appId, String viewCode, RuntimeQuery runtime,
            long current, long size, PermissionContext permissions) {
        Prepared prepared = prepare(appId, viewCode, permissions);
        if (prepared.view().aggregations().isEmpty()) {
            throw new IllegalArgumentException("视图未配置汇总列: " + viewCode);
        }
        List<String> groupCodes = prepared.view().groupBy().stream()
                .map(fieldId -> requireField(
                        prepared.fieldsById(), fieldId, viewCode).code())
                .toList();
        QueryRequest request = new QueryRequest(
                List.of(), runtimeFilter(prepared, runtime), aggregateSorts(prepared.view(), prepared.fieldsById()),
                page(current), pageSize(size, prepared.view().pageSize(), QueryRequest.MAX_PAGE_SIZE),
                groupCodes, aggregatesOf(prepared.view(), prepared.fieldsById()), havingOf(prepared.view()));
        long total = queryService.count(appId, prepared.table().id(), request, permissions);
        List<Map<String, Object>> rows = queryService.query(
                appId, prepared.table().id(), request, permissions);
        return new ViewAggregatePage(total, request.page(), request.pageSize(), rows);
    }

    /** 不分组的全局汇总，用于看板 KPI。筛选条件与列表、看板一致。 */
    public Map<String, Object> summary(
            String appId, String viewCode, PermissionContext permissions) {
        return summary(appId, viewCode, RuntimeQuery.empty(), permissions);
    }

    public Map<String, Object> summary(
            String appId, String viewCode, RuntimeQuery runtime, PermissionContext permissions) {
        Prepared prepared = prepare(appId, viewCode, permissions);
        if (prepared.view().aggregations().isEmpty()) {
            throw new IllegalArgumentException("视图未配置汇总列: " + viewCode);
        }
        QueryRequest request = new QueryRequest(
                List.of(), runtimeFilter(prepared, runtime), List.of(), 1, 1,
                List.of(), aggregatesOf(prepared.view(), prepared.fieldsById()));
        List<Map<String, Object>> rows = queryService.query(
                appId, prepared.table().id(), request, permissions);
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }

    public ViewPage query(
            String appId, String viewCode, long current, long size, PermissionContext permissions) {
        return query(appId, viewCode, new RuntimeQuery(
                null, List.of(), List.of(), current, size), permissions);
    }

    /** 动态列表查询。保存条件与运行时条件使用 AND，动态排序非空时覆盖保存排序。 */
    public ViewPage query(
            String appId, String viewCode, RuntimeQuery runtime, PermissionContext permissions) {
        Prepared prepared = prepare(appId, viewCode, permissions);
        RuntimeQuery actual = runtime == null ? RuntimeQuery.empty() : runtime;
        List<String> fieldCodes = prepared.columns().stream()
                .filter(ViewColumnSpec::visible)
                .map(ViewColumnSpec::fieldCode)
                .toList();
        if (fieldCodes.isEmpty()) {
            fieldCodes = prepared.table().fields().stream()
                    .filter(field -> !field.deleted())
                    .filter(field -> !field.ui().hiddenInList())
                    .filter(field -> !field.logicalType().computed())
                    .map(SchemaField::code)
                    .toList();
        }
        QueryRequest request = new QueryRequest(
                fieldCodes, runtimeFilter(prepared, actual), runtimeSorts(prepared, actual),
                page(actual.current()),
                pageSize(actual.size(), prepared.view().pageSize(), QueryRequest.MAX_PAGE_SIZE));
        long total = queryService.count(appId, prepared.table().id(), request, permissions);
        List<Map<String, Object>> records = queryService.query(
                appId, prepared.table().id(), request, permissions);
        return new ViewPage(total, request.page(), request.pageSize(), records);
    }

    /** 看板分组独立分页；没有配置聚合时仍返回真实记录数。 */
    public BoardGroupPage boardGroups(
            String appId, String viewCode, RuntimeQuery runtime, PermissionContext permissions) {
        Prepared prepared = prepare(appId, viewCode, permissions);
        RuntimeQuery actual = runtime == null ? RuntimeQuery.empty() : runtime;
        SchemaField group = boardGroupField(prepared);
        List<QueryRequest.AggregateSpec> configured = aggregatesOf(
                prepared.view(), prepared.fieldsById());
        List<QueryRequest.AggregateSpec> aggregates = new ArrayList<>(configured);
        boolean hasCount = configured.stream().anyMatch(item -> item.function() == AggregateFunction.COUNT);
        if (!hasCount) {
            aggregates.add(new QueryRequest.AggregateSpec(AggregateFunction.COUNT, null, RECORD_COUNT));
        }
        List<QueryRequest.SortSpec> sorts = aggregateSorts(prepared.view(), prepared.fieldsById()).stream()
                .filter(sort -> sort.fieldCode().equals(group.code())
                        || configured.stream().anyMatch(item -> item.displayName().equals(sort.fieldCode())))
                .toList();
        QueryRequest request = new QueryRequest(
                List.of(), runtimeFilter(prepared, actual), sorts,
                page(actual.current()),
                pageSize(actual.size(), prepared.view().pageSize(), MAX_BOARD_GROUPS),
                List.of(group.code()), aggregates);
        long total = queryService.count(appId, prepared.table().id(), request, permissions);
        List<Map<String, Object>> rows = queryService.query(
                appId, prepared.table().id(), request, permissions);
        List<BoardGroup> groups = rows.stream().map(row -> {
            Object value = row.get(group.code());
            Map<String, Object> values = new LinkedHashMap<>();
            long count = 0;
            for (QueryRequest.AggregateSpec aggregate : configured) {
                Object aggregateValue = row.get(aggregate.displayName());
                values.put(aggregate.displayName(), aggregateValue);
                if (count == 0 && aggregate.function() == AggregateFunction.COUNT
                        && aggregateValue instanceof Number number) {
                    count = number.longValue();
                }
            }
            if (!hasCount && row.get(RECORD_COUNT) instanceof Number number) {
                count = number.longValue();
            }
            return new BoardGroup(value, groupDisplay(group, value), count, values);
        }).toList();
        return new BoardGroupPage(total, request.page(), request.pageSize(), groups);
    }

    /** 看板列内卡片独立分页，空分组显式编译为 IS NULL。 */
    public ViewPage boardCards(
            String appId, String viewCode, Object groupValue,
            RuntimeQuery runtime, PermissionContext permissions) {
        Prepared prepared = prepare(appId, viewCode, permissions);
        RuntimeQuery actual = runtime == null ? RuntimeQuery.empty() : runtime;
        SchemaField group = boardGroupField(prepared);
        FilterNode groupFilter = groupValue == null
                ? new FilterNode.IsNull(group.code(), false)
                : new FilterNode.Compare(group.code(), ConditionOperator.EQ, List.of(groupValue));
        FilterNode filter = FilterNode.and(runtimeFilter(prepared, actual), groupFilter);
        List<String> fieldCodes = prepared.columns().stream()
                .filter(ViewColumnSpec::visible)
                .map(ViewColumnSpec::fieldCode)
                .toList();
        QueryRequest request = new QueryRequest(
                fieldCodes, filter, boardCardSorts(prepared, actual), page(actual.current()),
                pageSize(actual.size(), prepared.view().pageSize(), MAX_BOARD_CARDS));
        long total = queryService.count(appId, prepared.table().id(), request, permissions);
        List<Map<String, Object>> records = queryService.query(
                appId, prepared.table().id(), request, permissions);
        return new ViewPage(total, request.page(), request.pageSize(), records);
    }

    private Prepared prepare(String appId, String viewCode, PermissionContext permissions) {
        SchemaSnapshot snapshot = requireActive(appId);
        SchemaView view = requireView(snapshot, viewCode);
        SchemaTable table = table(snapshot, view.tableId());
        Map<String, SchemaField> fieldsById = fieldsById(table);
        Set<String> hidden = queryService.hiddenFieldIds(appId, table.id(), permissions);
        List<ViewColumnSpec> columns = resolvedColumns(view, table, fieldsById);
        Map<String, SchemaField> allowed = new LinkedHashMap<>();
        for (ViewColumnSpec column : columns) {
            SchemaField field = requireField(fieldsById, column.fieldId(), viewCode);
            if (!hidden.contains(field.id()) && !field.logicalType().computed()) {
                allowed.put(field.code(), field);
            }
        }
        return new Prepared(view, table, fieldsById, columns, allowed);
    }

    private FilterNode runtimeFilter(Prepared prepared, RuntimeQuery runtime) {
        RuntimeQuery actual = runtime == null ? RuntimeQuery.empty() : runtime;
        if (actual.filters().size() > MAX_FILTERS) {
            throw new IllegalArgumentException("动态筛选最多 " + MAX_FILTERS + " 项");
        }
        if (actual.sorts().size() > MAX_SORTS) {
            throw new IllegalArgumentException("动态排序最多 " + MAX_SORTS + " 项");
        }
        List<FilterNode> children = new ArrayList<>();
        children.add(filterOf(prepared.view(), prepared.fieldsById()));
        String keyword = actual.keyword() == null ? "" : actual.keyword().trim();
        if (keyword.length() > MAX_KEYWORD_LENGTH) {
            throw new IllegalArgumentException("关键词不能超过 " + MAX_KEYWORD_LENGTH + " 个字符");
        }
        if (!keyword.isEmpty()) {
            List<FilterNode> search = prepared.columns().stream()
                    .map(column -> prepared.allowedFields().get(column.fieldCode()))
                    .filter(Objects::nonNull)
                    .filter(field -> field.constraints().searchable())
                    .filter(ViewService::supportsTextSearch)
                    .map(field -> new FilterNode.Compare(
                            field.code(), ConditionOperator.CONTAINS, List.of(keyword)))
                    .map(FilterNode.class::cast)
                    .toList();
            children.add(search.isEmpty() ? FilterNode.alwaysFalse() : new FilterNode.Or(search));
        }
        for (RuntimeFilter filter : actual.filters()) {
            SchemaField field = requireAllowed(prepared, filter.fieldCode(), "筛选");
            if (!field.constraints().filterable()) {
                throw new IllegalArgumentException("字段不可筛选: " + field.code());
            }
            validateOperator(field, filter.operator());
            if (filter.operator() == ConditionOperator.EMPTY
                    || filter.operator() == ConditionOperator.NOT_EMPTY) {
                children.add(new FilterNode.IsNull(
                        field.code(), filter.operator() == ConditionOperator.NOT_EMPTY));
                continue;
            }
            List<Object> values = valuesOf(filter.value());
            validateValues(field, filter.operator(), values);
            children.add(new FilterNode.Compare(field.code(), filter.operator(), values));
        }
        return new FilterNode.And(children);
    }

    private List<QueryRequest.SortSpec> runtimeSorts(Prepared prepared, RuntimeQuery runtime) {
        if (runtime.sorts().isEmpty()) {
            return sortsOf(prepared.view(), prepared.fieldsById());
        }
        List<QueryRequest.SortSpec> result = new ArrayList<>();
        for (RuntimeSort sort : runtime.sorts()) {
            SchemaField field = requireAllowed(prepared, sort.fieldCode(), "排序");
            if (!field.constraints().sortable()) {
                throw new IllegalArgumentException("字段不可排序: " + field.code());
            }
            result.add(new QueryRequest.SortSpec(field.code(), sort.direction()));
        }
        if (result.stream().noneMatch(sort -> sort.fieldCode().equals("id"))) {
            result.add(new QueryRequest.SortSpec("id", SortDirection.ASC));
        }
        return result;
    }

    private List<QueryRequest.SortSpec> boardCardSorts(Prepared prepared, RuntimeQuery runtime) {
        if (!runtime.sorts().isEmpty()) {
            return runtimeSorts(prepared, runtime);
        }
        List<QueryRequest.SortSpec> result = new ArrayList<>(prepared.view().sorts().stream()
                .filter(sort -> sort.aggregation() == null && sort.fieldId() != null)
                .map(sort -> new QueryRequest.SortSpec(
                        requireField(prepared.fieldsById(), sort.fieldId(), prepared.view().code()).code(),
                        sort.direction()))
                .toList());
        result.add(new QueryRequest.SortSpec("id", SortDirection.ASC));
        return result;
    }

    private SchemaField boardGroupField(Prepared prepared) {
        if (prepared.view().groupBy().isEmpty()) {
            throw new IllegalArgumentException("视图未配置看板分组: " + prepared.view().code());
        }
        String fieldId = prepared.view().groupBy().get(0);
        SchemaField field = requireField(prepared.fieldsById(), fieldId, prepared.view().code());
        return requireAllowed(prepared, field.code(), "分组");
    }

    private static SchemaField requireAllowed(
            Prepared prepared, String fieldCode, String usage) {
        if (fieldCode == null || fieldCode.isBlank()) {
            throw new IllegalArgumentException(usage + "字段不能为空");
        }
        SchemaField field = prepared.allowedFields().get(fieldCode);
        if (field == null) {
            throw new IllegalArgumentException(usage + "字段不在视图可读字段中: " + fieldCode);
        }
        return field;
    }

    private static void validateOperator(SchemaField field, ConditionOperator operator) {
        if (operator == null) {
            throw new IllegalArgumentException("筛选运算符不能为空: " + field.code());
        }
        Set<ConditionOperator> allowed = switch (field.logicalType()) {
            case TEXT_SHORT, TEXT_LONG, RICH_TEXT, EMAIL, PHONE, URL, AUTO_NUMBER, BARCODE ->
                    TEXT_OPERATORS;
            case NUMBER, DECIMAL, DATE, DATETIME, RATING, PROGRESS -> COMPARABLE_OPERATORS;
            default -> VALUE_OPERATORS;
        };
        if (!allowed.contains(operator)) {
            throw new IllegalArgumentException(
                    "字段 " + field.code() + " 不支持运算符: " + operator.code());
        }
    }

    private static void validateValues(
            SchemaField field, ConditionOperator operator, List<Object> values) {
        boolean valid = switch (operator) {
            case BETWEEN -> values.size() == 2 && values.stream().allMatch(Objects::nonNull);
            case IN, NOT_IN -> !values.isEmpty() && values.size() <= 100
                    && values.stream().allMatch(Objects::nonNull);
            default -> values.size() == 1 && values.get(0) != null;
        };
        if (!valid) {
            throw new IllegalArgumentException(
                    "字段 " + field.code() + " 的 " + operator.code() + " 条件值不合法");
        }
    }

    private static boolean supportsTextSearch(SchemaField field) {
        return switch (field.logicalType()) {
            case TEXT_SHORT, TEXT_LONG, RICH_TEXT, EMAIL, PHONE, URL,
                    SELECT, AUTO_NUMBER, BARCODE -> true;
            default -> false;
        };
    }

    private static List<Object> valuesOf(Object value) {
        if (value instanceof List<?> list) {
            return new ArrayList<>(list);
        }
        return value == null ? List.of() : List.of(value);
    }

    private static String groupDisplay(SchemaField field, Object value) {
        if (value == null || String.valueOf(value).isEmpty()) {
            return "未设置";
        }
        return optionsOf(field).stream()
                .filter(option -> option.code().equals(String.valueOf(value)))
                .map(ViewOptionSpec::label)
                .findFirst()
                .orElse(String.valueOf(value));
    }

    private FilterNode filterOf(SchemaView view, Map<String, SchemaField> fieldsById) {
        List<FilterNode> children = new ArrayList<>();
        for (ViewFilter filter : view.filters()) {
            SchemaField field = requireField(fieldsById, filter.fieldId(), view.code());
            children.add(toFilterNode(field.code(), filter));
        }
        return children.isEmpty() ? FilterNode.alwaysTrue() : new FilterNode.And(children);
    }

    private FilterNode toFilterNode(String fieldCode, ViewFilter filter) {
        if (filter.operator() == ConditionOperator.EMPTY
                || filter.operator() == ConditionOperator.NOT_EMPTY) {
            return new FilterNode.IsNull(
                    fieldCode, filter.operator() == ConditionOperator.NOT_EMPTY);
        }
        return new FilterNode.Compare(fieldCode, filter.operator(), valuesOf(filter.value()));
    }

    private List<QueryRequest.SortSpec> sortsOf(
            SchemaView view, Map<String, SchemaField> fieldsById) {
        return view.sorts().stream()
                .map(sort -> new QueryRequest.SortSpec(
                        requireField(fieldsById, sort.fieldId(), view.code()).code(), sort.direction()))
                .toList();
    }

    private List<QueryRequest.SortSpec> aggregateSorts(
            SchemaView view, Map<String, SchemaField> fieldsById) {
        Set<String> groupFieldIds = Set.copyOf(view.groupBy());
        return view.sorts().stream().map(sort -> {
            if (sort.aggregation() != null) {
                return new QueryRequest.SortSpec(sort.aggregation(), sort.direction());
            }
            if (!groupFieldIds.contains(sort.fieldId())) {
                throw new IllegalArgumentException("汇总视图只能按分组字段或汇总列排序: " + view.code());
            }
            return new QueryRequest.SortSpec(
                    requireField(fieldsById, sort.fieldId(), view.code()).code(), sort.direction());
        }).toList();
    }

    private static List<QueryRequest.AggregateSpec> aggregatesOf(
            SchemaView view, Map<String, SchemaField> fieldsById) {
        return view.aggregations().stream()
                .map(aggregate -> new QueryRequest.AggregateSpec(
                        aggregate.function(), aggregate.fieldId() == null
                                ? null : requireField(fieldsById, aggregate.fieldId(), view.code()).code(),
                        aggregate.displayName()))
                .toList();
    }

    private static List<QueryRequest.HavingSpec> havingOf(SchemaView view) {
        return view.having().stream()
                .map(condition -> new QueryRequest.HavingSpec(
                        condition.aggregation(), condition.operator(), condition.value()))
                .toList();
    }

    private List<ViewColumnSpec> resolvedColumns(
            SchemaView view, SchemaTable table, Map<String, SchemaField> fieldsById) {
        if (view.columns().isEmpty()) {
            return table.fields().stream()
                    .filter(field -> !field.deleted())
                    .filter(field -> !field.ui().hiddenInList())
                    .filter(field -> !field.logicalType().computed())
                    .sorted(Comparator.comparingInt(SchemaField::sortOrder))
                    .map(field -> new ViewColumnSpec(
                            field.id(), field.code(), field.displayName(), true, null, field.sortOrder(),
                            field.logicalType().code(), field.constraints().filterable(),
                            field.constraints().sortable(), field.constraints().searchable(), true,
                            optionsOf(field)))
                    .toList();
        }
        return view.columns().stream()
                .sorted(Comparator.comparingInt(ViewColumn::sortOrder))
                .map(column -> {
                    SchemaField field = requireField(fieldsById, column.fieldId(), view.code());
                    return new ViewColumnSpec(
                            field.id(), field.code(), field.displayName(), column.visible(), column.width(),
                            column.sortOrder(), field.logicalType().code(), field.constraints().filterable(),
                            field.constraints().sortable(), field.constraints().searchable(), true,
                            optionsOf(field));
                })
                .toList();
    }

    private static ViewColumnSpec withFieldCapabilities(
            ViewColumnSpec column, SchemaField field, Set<String> hidden) {
        boolean readable = !hidden.contains(field.id()) && !field.logicalType().computed();
        return new ViewColumnSpec(
                column.fieldId(), column.fieldCode(), column.label(), column.visible(), column.width(),
                column.sortOrder(), column.logicalType(), readable && field.constraints().filterable(),
                readable && field.constraints().sortable(), readable && field.constraints().searchable(),
                readable, readable ? optionsOf(field) : List.of());
    }

    private static List<ViewOptionSpec> optionsOf(SchemaField field) {
        List<OptionItem> options;
        if (field.config() instanceof FieldConfig.SelectConfig config) {
            options = config.options();
        } else if (field.config() instanceof FieldConfig.MultiSelectConfig config) {
            options = config.options();
        } else {
            options = List.of();
        }
        if (options == null) {
            return List.of();
        }
        return options.stream().filter(OptionItem::enabled)
                .sorted(Comparator.comparingInt(OptionItem::sortOrder))
                .map(option -> new ViewOptionSpec(option.code(), option.label(), option.color()))
                .toList();
    }

    private static int page(long current) {
        return (int) Math.max(1, Math.min(current, Integer.MAX_VALUE));
    }

    private static int pageSize(long size, int fallback, int maximum) {
        int defaultSize = Math.max(1, Math.min(fallback, maximum));
        return size > 0 ? (int) Math.min(size, maximum) : defaultSize;
    }

    private static SchemaView requireView(SchemaSnapshot snapshot, String viewCode) {
        return snapshot.app().views().stream()
                .filter(view -> !view.deleted())
                .filter(view -> view.code().equals(viewCode))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("视图不存在: " + viewCode));
    }

    private static SchemaTable table(SchemaSnapshot snapshot, String tableId) {
        return snapshot.app().tables().stream()
                .filter(table -> !table.deleted())
                .filter(table -> table.id().equals(tableId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("视图指向的表不存在: " + tableId));
    }

    private static Map<String, SchemaField> fieldsById(SchemaTable table) {
        Map<String, SchemaField> result = new LinkedHashMap<>();
        table.fields().stream().filter(field -> !field.deleted())
                .forEach(field -> result.put(field.id(), field));
        return result;
    }

    private static SchemaField requireField(
            Map<String, SchemaField> fieldsById, String fieldId, String viewCode) {
        SchemaField field = fieldsById.get(fieldId);
        if (field == null) {
            throw new IllegalArgumentException("视图 " + viewCode + " 引用了不存在的字段: " + fieldId);
        }
        return field;
    }

    private SchemaSnapshot requireActive(String appId) {
        Objects.requireNonNull(appId, "appId");
        return snapshotStore.findActive(appId)
                .orElseThrow(() -> new AppNotPublishedException("应用还没有生效版本: " + appId));
    }

    private record Prepared(
            SchemaView view,
            SchemaTable table,
            Map<String, SchemaField> fieldsById,
            List<ViewColumnSpec> columns,
            Map<String, SchemaField> allowedFields) {
    }

    public record RuntimeQuery(
            String keyword,
            List<RuntimeFilter> filters,
            List<RuntimeSort> sorts,
            long current,
            long size) {
        public RuntimeQuery {
            filters = filters == null ? List.of() : List.copyOf(filters);
            sorts = sorts == null ? List.of() : List.copyOf(sorts);
        }

        public static RuntimeQuery empty() {
            return new RuntimeQuery(null, List.of(), List.of(), 1, 0);
        }
    }

    public record RuntimeFilter(String fieldCode, ConditionOperator operator, Object value) {
    }

    public record RuntimeSort(String fieldCode, SortDirection direction) {
        public RuntimeSort {
            direction = direction == null ? SortDirection.ASC : direction;
        }
    }

    public record BoardCardsRequest(Object groupValue, RuntimeQuery query) {
    }

    public record ViewSummary(
            String viewId, String viewCode, String displayName,
            String tableId, String tableCode, String viewType) {
    }

    public record ViewDetail(
            String viewId, String viewCode, String displayName, String tableId, String tableCode,
            String viewType, int pageSize, List<ViewColumnSpec> columns, List<ViewFilterSpec> filters,
            List<ViewSortSpec> sorts, List<ViewGroupSpec> groupBy,
            List<ViewAggregationSpec> aggregations) {
    }

    public record ViewGroupSpec(String fieldId, String fieldCode, String label) {
    }

    public record ViewAggregationSpec(
            AggregateFunction function, String fieldId, String fieldCode, String displayName) {
    }

    public record ViewAggregatePage(
            long total, int current, int size, List<Map<String, Object>> rows) {
    }

    public record ViewOptionSpec(String code, String label, String color) {
    }

    public record ViewColumnSpec(
            String fieldId, String fieldCode, String label, boolean visible, Integer width, int sortOrder,
            String logicalType, boolean filterable, boolean sortable, boolean searchable,
            boolean readable, List<ViewOptionSpec> options) {
    }

    public record ViewFilterSpec(
            String fieldId, String fieldCode, ConditionOperator operator, Object value) {
    }

    public record ViewSortSpec(
            String fieldId, String fieldCode, String aggregation, String direction) {
        public ViewSortSpec(String fieldId, String fieldCode, String direction) {
            this(fieldId, fieldCode, null, direction);
        }
    }

    public record ViewPage(
            long total, int current, int size, List<Map<String, Object>> records) {
    }

    public record BoardGroup(
            Object value, String displayValue, long recordCount, Map<String, Object> aggregations) {
    }

    public record BoardGroupPage(
            long total, int current, int size, List<BoardGroup> groups) {
    }
}

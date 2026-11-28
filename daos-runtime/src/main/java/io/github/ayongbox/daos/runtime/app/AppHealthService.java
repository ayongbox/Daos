package io.github.ayongbox.daos.runtime.app;

import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.SubjectType;
import io.github.ayongbox.daos.core.metadata.field.FieldConfig;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.form.FormField;
import io.github.ayongbox.daos.core.metadata.form.LinkageAction;
import io.github.ayongbox.daos.core.metadata.form.LinkageCondition;
import io.github.ayongbox.daos.core.metadata.form.LinkageRule;
import io.github.ayongbox.daos.core.metadata.form.SchemaForm;
import io.github.ayongbox.daos.core.metadata.form.ValidationRule;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.menu.MenuType;
import io.github.ayongbox.daos.core.metadata.menu.SchemaMenu;
import io.github.ayongbox.daos.core.metadata.permission.DataScope;
import io.github.ayongbox.daos.core.metadata.permission.FieldMask;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.metadata.table.RelationDef;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.view.SchemaView;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 应用健康检查。对草稿做静态体检，帮助搭建者在发布前收口问题：
 * 未绑定数据源的页面、无效字段引用、未完成表单、权限问题与未发布改动。
 *
 * <p>判定以「未删除」对象为准：引用了已删除对象同样视为无效。
 * 元数据构造期已拦截的引用错误（如视图列引用不存在的字段）不在重复检查之列，
 * 这里重点覆盖构造期不校验的引用（字段配置、表单项、权限、页面布局）与软删除后的悬空引用。</p>
 */
public final class AppHealthService {

    /** 公式表达式中的同表字段引用格式：{fieldCode}。 */
    private static final Pattern FORMULA_REF = Pattern.compile("\\{([^}]+)\\}");

    private final MetadataStore metadataStore;
    private final IdentityStore identityStore;
    private final AppService appService;

    public AppHealthService(
            MetadataStore metadataStore,
            IdentityStore identityStore,
            AppService appService) {
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.identityStore = Objects.requireNonNull(identityStore, "identityStore");
        this.appService = Objects.requireNonNull(appService, "appService");
    }

    /**
     * 单条健康问题。targetId/targetName 指向问题所在的结构对象（页面、表、表单、权限或应用本身）。
     */
    public record HealthIssue(String targetId, String targetName, String message) {
    }

    /**
     * 健康检查报告。五个分组各自独立呈现，空列表表示该类目没有问题。
     */
    public record AppHealthReport(
            List<HealthIssue> unboundPages,
            List<HealthIssue> invalidFieldRefs,
            List<HealthIssue> incompleteForms,
            List<HealthIssue> permissionIssues,
            List<HealthIssue> unpublishedChanges,
            String checkedAt) {
    }

    public AppHealthReport health(String tenantId, String appId) {
        if (appId == null || appId.isBlank()) {
            throw new IllegalArgumentException("应用不能为空");
        }
        SchemaApp app = metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用不存在: " + appId));
        Index index = Index.of(app);

        return new AppHealthReport(
                checkUnboundPages(app, index),
                checkInvalidFieldRefs(app, index),
                checkIncompleteForms(app, index),
                checkPermissionIssues(app, index, tenantId),
                checkUnpublishedChanges(app),
                Instant.now().toString());
    }

    // ---------------------------------------------------------------- 页面绑定

    private static List<HealthIssue> checkUnboundPages(SchemaApp app, Index index) {
        List<HealthIssue> issues = new ArrayList<>();
        for (SchemaMenu menu : app.menus()) {
            if (menu.deleted()) {
                continue;
            }
            List<String> problems = new ArrayList<>();

            boolean targetAlive = switch (menu.menuType()) {
                case GROUP -> true;
                case VIEW -> index.views.containsKey(menu.targetId());
                case FORM -> index.forms.containsKey(menu.targetId());
                case TABLE -> index.tables.containsKey(menu.targetId());
            };
            if (!targetAlive) {
                problems.add("页面指向的" + menuTypeName(menu.menuType()) + "不存在或已删除");
            }
            problems.addAll(layoutProblems(menu, index));

            if (!problems.isEmpty()) {
                issues.add(new HealthIssue(menu.id(), menu.displayName(), String.join("；", problems)));
            }
        }
        return issues;
    }

    /**
     * 页面布局块的绑定检查。块结构与前端 pageLayout.ts 契约一致：
     * ext.layout.blocks[]，list/metrics 块绑定 viewId，form 块绑定 formId。
     */
    private static List<String> layoutProblems(SchemaMenu menu, Index index) {
        List<String> problems = new ArrayList<>();
        if (!(menu.ext().get("layout") instanceof Map<?, ?> layout)
                || !(layout.get("blocks") instanceof List<?> blocks)) {
            return problems;
        }
        for (Object item : blocks) {
            if (!(item instanceof Map<?, ?> block)) {
                continue;
            }
            String type = block.get("type") instanceof String value ? value : null;
            if ("list".equals(type) || "metrics".equals(type)) {
                String viewId = block.get("viewId") instanceof String value ? value : null;
                if (viewId == null || viewId.isBlank()) {
                    problems.add(blockTypeName(type) + "块未绑定视图");
                } else if (!index.views.containsKey(viewId)) {
                    problems.add(blockTypeName(type) + "块引用的视图不存在或已删除: " + viewId);
                }
            } else if ("form".equals(type)) {
                String formId = block.get("formId") instanceof String value ? value : null;
                if (formId == null || formId.isBlank()) {
                    problems.add("表单块未绑定表单");
                } else if (!index.forms.containsKey(formId)) {
                    problems.add("表单块引用的表单不存在或已删除: " + formId);
                }
            }
        }
        return problems;
    }

    // ---------------------------------------------------------------- 字段引用

    private static List<HealthIssue> checkInvalidFieldRefs(SchemaApp app, Index index) {
        List<HealthIssue> issues = new ArrayList<>();
        for (SchemaTable table : app.tables()) {
            if (table.deleted()) {
                continue;
            }
            List<String> problems = new ArrayList<>();

            if (notBlank(table.nameFieldId()) && !index.hasField(table.id(), table.nameFieldId())) {
                problems.add("标题字段引用无效: " + table.nameFieldId());
            }
            for (String subtitleFieldId : table.subtitleFieldIds()) {
                if (!index.hasField(table.id(), subtitleFieldId)) {
                    problems.add("副标题字段引用无效: " + subtitleFieldId);
                }
            }
            if (notBlank(table.defaultSortFieldId())
                    && !index.hasField(table.id(), table.defaultSortFieldId())) {
                problems.add("默认排序字段引用无效: " + table.defaultSortFieldId());
            }

            for (SchemaField field : table.fields()) {
                if (field.deleted()) {
                    continue;
                }
                problems.addAll(fieldConfigProblems(table, field, index));
            }
            problems.addAll(relationProblems(table, index));

            if (!problems.isEmpty()) {
                issues.add(new HealthIssue(table.id(), table.displayName(), String.join("；", problems)));
            }
        }

        for (SchemaView view : app.views()) {
            if (view.deleted()) {
                continue;
            }
            List<String> problems = new ArrayList<>();
            for (var column : view.columns()) {
                checkFieldRef(problems, view.tableId(), column.fieldId(), index);
            }
            for (var filter : view.filters()) {
                checkFieldRef(problems, view.tableId(), filter.fieldId(), index);
            }
            for (var sort : view.sorts()) {
                if (sort.fieldId() != null) {
                    checkFieldRef(problems, view.tableId(), sort.fieldId(), index);
                }
            }
            for (String fieldId : view.groupBy()) {
                checkFieldRef(problems, view.tableId(), fieldId, index);
            }
            for (var aggregation : view.aggregations()) {
                if (aggregation.fieldId() != null) {
                    checkFieldRef(problems, view.tableId(), aggregation.fieldId(), index);
                }
            }
            if (!problems.isEmpty()) {
                issues.add(new HealthIssue(view.id(), view.displayName(), String.join("；", problems)));
            }
        }

        for (SchemaForm form : app.forms()) {
            if (form.deleted()) {
                continue;
            }
            List<String> problems = new ArrayList<>();
            walkFormFields(form.fields(), form.tableId(), problems, index);
            for (ValidationRule rule : form.rules()) {
                for (String fieldId : rule.targetFieldIds()) {
                    checkFieldRef(problems, form.tableId(), fieldId, index);
                }
            }
            for (LinkageRule rule : form.linkages()) {
                for (LinkageCondition condition : rule.when()) {
                    checkFieldRef(problems, form.tableId(), condition.fieldId(), index);
                    if (notBlank(condition.valueFieldId())) {
                        checkFieldRef(problems, form.tableId(), condition.valueFieldId(), index);
                    }
                }
                for (LinkageAction action : concat(rule.then(), rule.otherwise())) {
                    if (notBlank(action.fieldId())) {
                        checkFieldRef(problems, form.tableId(), action.fieldId(), index);
                    }
                    for (String fieldId : action.targetFieldIds()) {
                        checkFieldRef(problems, form.tableId(), fieldId, index);
                    }
                }
            }
            if (!problems.isEmpty()) {
                issues.add(new HealthIssue(form.id(), form.displayName(), String.join("；", problems)));
            }
        }
        return issues;
    }

    /** 字段配置里的跨表引用：关联、汇总与公式。 */
    private static List<String> fieldConfigProblems(
            SchemaTable table, SchemaField field, Index index) {
        List<String> problems = new ArrayList<>();
        FieldConfig config = field.config();
        if (config instanceof FieldConfig.RelationConfig relation) {
            SchemaTable target = index.tables.get(relation.targetTableId());
            if (target == null) {
                problems.add("字段 " + field.code() + " 的关联目标表不存在或已删除");
            } else {
                if (notBlank(relation.displayFieldId())
                        && !index.hasField(target.id(), relation.displayFieldId())) {
                    problems.add("字段 " + field.code() + " 的显示字段引用无效: " + relation.displayFieldId());
                }
                // 双向关联的对侧字段按目标表校验，兼容历史上落在本表的旧数据。
                if (notBlank(relation.bidirectionalFieldId())
                        && !index.hasField(target.id(), relation.bidirectionalFieldId())
                        && !index.hasField(table.id(), relation.bidirectionalFieldId())) {
                    problems.add("字段 " + field.code() + " 的双向关联字段引用无效: "
                            + relation.bidirectionalFieldId());
                }
            }
        } else if (config instanceof FieldConfig.RollupConfig rollup) {
            SchemaField relationField = index.field(table.id(), rollup.relationFieldId());
            if (!(relationField != null
                    && relationField.config() instanceof FieldConfig.RelationConfig relation)) {
                problems.add("汇总字段 " + field.code() + " 的关联字段引用无效: " + rollup.relationFieldId());
            } else {
                SchemaTable target = index.tables.get(relation.targetTableId());
                if (target == null || !index.hasField(target.id(), rollup.sourceFieldId())) {
                    problems.add("汇总字段 " + field.code() + " 的来源字段引用无效: " + rollup.sourceFieldId());
                }
            }
        } else if (config instanceof FieldConfig.FormulaConfig formula) {
            String expression = formula.expression() == null ? "" : formula.expression();
            Matcher matcher = FORMULA_REF.matcher(expression);
            while (matcher.find()) {
                String code = matcher.group(1).trim();
                if (!index.hasFieldCode(table.id(), code)) {
                    problems.add("公式字段 " + field.code() + " 引用了不存在的字段: " + code);
                }
            }
        }
        return problems;
    }

    /** 表自身的关联定义引用。 */
    private static List<String> relationProblems(SchemaTable table, Index index) {
        List<String> problems = new ArrayList<>();
        for (RelationDef relation : table.relations()) {
            if (!index.tables.containsKey(relation.sourceTableId())) {
                problems.add("关联 " + relation.code() + " 的来源表不存在或已删除");
            } else if (notBlank(relation.sourceFieldId())
                    && !index.hasField(relation.sourceTableId(), relation.sourceFieldId())) {
                problems.add("关联 " + relation.code() + " 的来源字段引用无效: " + relation.sourceFieldId());
            }
            if (!index.tables.containsKey(relation.targetTableId())) {
                problems.add("关联 " + relation.code() + " 的目标表不存在或已删除");
            } else {
                if (notBlank(relation.targetFieldId())
                        && !index.hasField(relation.targetTableId(), relation.targetFieldId())) {
                    problems.add("关联 " + relation.code() + " 的目标字段引用无效: " + relation.targetFieldId());
                }
                if (relation.bidirectional() && notBlank(relation.reverseFieldId())
                        && !index.hasField(relation.targetTableId(), relation.reverseFieldId())
                        && !index.hasField(table.id(), relation.reverseFieldId())) {
                    problems.add("关联 " + relation.code() + " 的反向字段引用无效: " + relation.reverseFieldId());
                }
            }
        }
        return problems;
    }

    /** 递归检查表单项（含容器 children 与子表单 subformFields）的字段引用。 */
    private static void walkFormFields(
            List<FormField> fields, String tableId, List<String> problems, Index index) {
        for (FormField item : fields) {
            if (notBlank(item.fieldId())) {
                checkFieldRef(problems, tableId, item.fieldId(), index);
            }
            walkFormFields(item.children(), tableId, problems, index);
            if (!item.subformFields().isEmpty() && notBlank(item.subformTableId())) {
                walkFormFields(item.subformFields(), item.subformTableId(), problems, index);
            }
        }
    }

    private static void checkFieldRef(
            List<String> problems, String tableId, String fieldId, Index index) {
        if (notBlank(fieldId) && !index.hasField(tableId, fieldId)) {
            problems.add("引用了不存在或已删除的字段: " + fieldId);
        }
    }

    // ---------------------------------------------------------------- 表单完成度

    private static List<HealthIssue> checkIncompleteForms(SchemaApp app, Index index) {
        List<HealthIssue> issues = new ArrayList<>();
        for (SchemaForm form : app.forms()) {
            if (form.deleted()) {
                continue;
            }
            List<String> problems = new ArrayList<>();
            if (form.fields().isEmpty()) {
                problems.add("表单没有字段");
            }
            if (!index.tables.containsKey(form.tableId())) {
                problems.add("表单指向的数据表不存在或已删除: " + form.tableId());
            }
            subformProblems(form.fields(), problems, index);

            if (!problems.isEmpty()) {
                issues.add(new HealthIssue(form.id(), form.displayName(), String.join("；", problems)));
            }
        }
        return issues;
    }

    /** 子表单未绑定数据表属于表单未完成，单独收集。 */
    private static void subformProblems(List<FormField> fields, List<String> problems, Index index) {
        for (FormField item : fields) {
            if (!item.subformFields().isEmpty()) {
                if (!notBlank(item.subformTableId())) {
                    problems.add("子表单未绑定数据表");
                } else if (!index.tables.containsKey(item.subformTableId())) {
                    problems.add("子表单绑定的数据表不存在或已删除: " + item.subformTableId());
                }
            }
            subformProblems(item.children(), problems, index);
            subformProblems(item.subformFields(), problems, index);
        }
    }

    // ---------------------------------------------------------------- 权限

    private List<HealthIssue> checkPermissionIssues(
            SchemaApp app, Index index, String tenantId) {
        List<HealthIssue> issues = new ArrayList<>();
        List<SchemaPermission> permissions = app.permissions().stream()
                .filter(permission -> !permission.deleted())
                .toList();
        if (permissions.isEmpty()) {
            issues.add(new HealthIssue(app.id(), app.displayName(), "应用没有配置任何权限规则"));
        }

        // 角色与成员绑定是租户级数据，缺少租户上下文时跳过相关检查。
        boolean identityAvailable = notBlank(tenantId);
        List<RoleDefinition> roles = identityAvailable
                ? identityStore.findRoles(tenantId).stream()
                        .filter(role -> !role.deleted())
                        .toList()
                : List.of();
        Set<String> roleIds = roles.stream().map(RoleDefinition::id).collect(Collectors.toSet());
        Set<String> roleCodes = roles.stream().map(RoleDefinition::code).collect(Collectors.toSet());

        for (SchemaPermission permission : permissions) {
            List<String> problems = new ArrayList<>();
            if (identityAvailable
                    && permission.subject().type() == SubjectType.ROLE
                    && !roleIds.contains(permission.subject().id())
                    && !roleCodes.contains(permission.subject().id())) {
                problems.add("权限引用的角色不存在: " + permission.subject().id());
            }

            ResourceRef resource = permission.resource();
            SchemaTable resourceTable = resolveResourceTable(resource, index);
            switch (resource.type()) {
                case TABLE -> checkObjectCode(
                        problems, resource, index.tables.values().stream()
                                .map(SchemaTable::code).collect(Collectors.toSet()), "数据表");
                case VIEW -> checkObjectCode(
                        problems, resource, index.views.values().stream()
                                .map(SchemaView::code).collect(Collectors.toSet()), "视图");
                case FORM -> checkObjectCode(
                        problems, resource, index.forms.values().stream()
                                .map(SchemaForm::code).collect(Collectors.toSet()), "表单");
                default -> {
                    // APP / MENU / FLOW / FILE 不在本次体检范围
                }
            }
            if (resourceTable != null) {
                for (String fieldCode : resource.fieldCodes()) {
                    if (!index.hasFieldCode(resourceTable.id(), fieldCode)) {
                        problems.add("权限引用的字段不存在: " + fieldCode);
                    }
                }
                problems.addAll(dataScopeProblems(permission.dataScope(), resourceTable, index));
                problems.addAll(fieldMaskProblems(permission.fieldMask(), resourceTable, index));
            }

            if (!problems.isEmpty()) {
                issues.add(new HealthIssue(
                        permission.id(), permission.name(), String.join("；", problems)));
            }
        }

        if (identityAvailable) {
            issues.addAll(unboundRoleProblems(app, roles, tenantId));
        }
        return issues;
    }

    private static void checkObjectCode(
            List<String> problems, ResourceRef resource, Set<String> codes, String label) {
        if (notBlank(resource.objectCode()) && !codes.contains(resource.objectCode())) {
            problems.add("权限引用的" + label + "不存在: " + resource.objectCode());
        }
    }

    private static List<String> dataScopeProblems(
            DataScope dataScope, SchemaTable table, Index index) {
        List<String> problems = new ArrayList<>();
        if (dataScope == null) {
            return problems;
        }
        if (notBlank(dataScope.ownerFieldId()) && !index.hasField(table.id(), dataScope.ownerFieldId())) {
            problems.add("数据范围的负责人字段引用无效: " + dataScope.ownerFieldId());
        }
        if (notBlank(dataScope.deptFieldId()) && !index.hasField(table.id(), dataScope.deptFieldId())) {
            problems.add("数据范围的部门字段引用无效: " + dataScope.deptFieldId());
        }
        return problems;
    }

    private static List<String> fieldMaskProblems(
            FieldMask fieldMask, SchemaTable table, Index index) {
        List<String> problems = new ArrayList<>();
        if (fieldMask == null) {
            return problems;
        }
        for (String fieldId : concat(
                fieldMask.hiddenFieldIds(), fieldMask.readonlyFieldIds(), fieldMask.requiredFieldIds())) {
            if (!index.hasField(table.id(), fieldId)) {
                problems.add("字段掩码引用的字段不存在或已删除: " + fieldId);
            }
        }
        return problems;
    }

    /** 应用角色没有任何成员绑定时，相关权限实际无人可享。 */
    private List<HealthIssue> unboundRoleProblems(
            SchemaApp app, List<RoleDefinition> roles, String tenantId) {
        List<HealthIssue> issues = new ArrayList<>();
        List<RoleDefinition> appRoles = roles.stream()
                .filter(role -> Objects.equals(app.id(), role.appId()))
                .toList();
        if (appRoles.isEmpty()) {
            return issues;
        }
        Set<String> boundRoleIds = identityStore.findMembers(tenantId).stream()
                .filter(member -> !member.deleted())
                .flatMap(member -> identityStore.findBindings(tenantId, member.id()).stream())
                .filter(binding -> !binding.deleted())
                .map(binding -> binding.roleId())
                .collect(Collectors.toSet());
        for (RoleDefinition role : appRoles) {
            if (!boundRoleIds.contains(role.id())) {
                issues.add(new HealthIssue(role.id(), role.name(), "应用角色没有任何成员绑定"));
            }
        }
        return issues;
    }

    /**
     * 权限资源对应的表：TABLE/FIELD 直接按表编码解析，
     * VIEW/FORM 经由视图/表单落到其数据表，解析不到时跳过字段级检查。
     */
    private static SchemaTable resolveResourceTable(ResourceRef resource, Index index) {
        return switch (resource.type()) {
            case TABLE, FIELD -> index.tableByCode(resource.objectCode());
            case VIEW -> {
                SchemaView view = index.viewByCode(resource.objectCode());
                yield view == null ? null : index.tables.get(view.tableId());
            }
            case FORM -> {
                SchemaForm form = index.formByCode(resource.objectCode());
                yield form == null ? null : index.tables.get(form.tableId());
            }
            default -> null;
        };
    }

    // ---------------------------------------------------------------- 发布状态

    private List<HealthIssue> checkUnpublishedChanges(SchemaApp app) {
        AppService.ReleaseInfo release = appService.releaseInfo(app);
        if (release.activeReleaseVersion() == 0) {
            return List.of(new HealthIssue(app.id(), app.displayName(), "应用尚未发布"));
        }
        if (release.changedSinceRelease()) {
            return List.of(new HealthIssue(app.id(), app.displayName(), "存在未发布改动"));
        }
        return List.of();
    }

    // ---------------------------------------------------------------- 工具

    private static String menuTypeName(MenuType type) {
        return switch (type) {
            case VIEW -> "视图";
            case FORM -> "表单";
            case TABLE -> "数据表";
            case GROUP -> "分组";
        };
    }

    private static String blockTypeName(String type) {
        return "metrics".equals(type) ? "指标卡" : "数据列表";
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }

    @SafeVarargs
    private static <T> List<T> concat(List<T>... lists) {
        List<T> result = new ArrayList<>();
        for (List<T> list : lists) {
            result.addAll(list);
        }
        return result;
    }

    /** 应用内结构对象的快速索引，仅收录未删除对象。 */
    private static final class Index {

        final Map<String, SchemaTable> tables;
        final Map<String, SchemaView> views;
        final Map<String, SchemaForm> forms;
        private final Map<String, Map<String, SchemaField>> fieldsByTable;

        private Index(
                Map<String, SchemaTable> tables,
                Map<String, SchemaView> views,
                Map<String, SchemaForm> forms,
                Map<String, Map<String, SchemaField>> fieldsByTable) {
            this.tables = tables;
            this.views = views;
            this.forms = forms;
            this.fieldsByTable = fieldsByTable;
        }

        static Index of(SchemaApp app) {
            Map<String, SchemaTable> tables = alive(app.tables(), SchemaTable::id, SchemaTable::deleted);
            Map<String, SchemaView> views = alive(app.views(), SchemaView::id, SchemaView::deleted);
            Map<String, SchemaForm> forms = alive(app.forms(), SchemaForm::id, SchemaForm::deleted);
            Map<String, Map<String, SchemaField>> fieldsByTable = new LinkedHashMap<>();
            for (SchemaTable table : app.tables()) {
                if (table.deleted()) {
                    continue;
                }
                Map<String, SchemaField> fields = new LinkedHashMap<>();
                for (SchemaField field : table.fields()) {
                    if (!field.deleted()) {
                        fields.put(field.id(), field);
                    }
                }
                fieldsByTable.put(table.id(), fields);
            }
            return new Index(tables, views, forms, fieldsByTable);
        }

        SchemaField field(String tableId, String fieldId) {
            Map<String, SchemaField> fields = fieldsByTable.get(tableId);
            return fields == null ? null : fields.get(fieldId);
        }

        boolean hasField(String tableId, String fieldId) {
            return field(tableId, fieldId) != null;
        }

        boolean hasFieldCode(String tableId, String code) {
            Map<String, SchemaField> fields = fieldsByTable.get(tableId);
            return fields != null && fields.values().stream()
                    .anyMatch(field -> field.code().equals(code));
        }

        SchemaTable tableByCode(String code) {
            return code == null ? null : tables.values().stream()
                    .filter(table -> table.code().equals(code))
                    .findFirst().orElse(null);
        }

        SchemaView viewByCode(String code) {
            return code == null ? null : views.values().stream()
                    .filter(view -> view.code().equals(code))
                    .findFirst().orElse(null);
        }

        SchemaForm formByCode(String code) {
            return code == null ? null : forms.values().stream()
                    .filter(form -> form.code().equals(code))
                    .findFirst().orElse(null);
        }

        private static <T> Map<String, T> alive(
                List<T> items, Function<T, String> id, Function<T, Boolean> deleted) {
            Map<String, T> result = new LinkedHashMap<>();
            for (T item : items) {
                if (!deleted.apply(item)) {
                    result.put(id.apply(item), item);
                }
            }
            return result;
        }
    }
}

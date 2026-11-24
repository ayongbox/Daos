package io.github.ayongbox.daos.runtime.permission;

import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditOutcome;
import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.ActionType;
import io.github.ayongbox.daos.core.metadata.common.DataScopeType;
import io.github.ayongbox.daos.core.metadata.common.EffectType;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.core.metadata.common.SubjectType;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.identity.RoleBinding;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.identity.RoleScope;
import io.github.ayongbox.daos.core.metadata.permission.DataScope;
import io.github.ayongbox.daos.core.metadata.permission.FieldMask;
import io.github.ayongbox.daos.core.metadata.permission.PermissionSubject;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.metadata.resource.ResourceActionCatalog;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.identity.IdentityAdminService;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 应用级权限管理。角色与成员的绑定仍走身份仓储，资源动作矩阵、数据范围与字段掩码
 * 写入应用草稿的权限集合，发布后由运行时裁决。
 */
public final class PermissionAdminService {

    private final MetadataStore metadataStore;
    private final IdentityStore identityStore;
    private final IdentityAdminService identityAdminService;
    private final AuditLog auditLog;
    private final Clock clock;

    public PermissionAdminService(
            MetadataStore metadataStore,
            IdentityStore identityStore,
            IdentityAdminService identityAdminService,
            AuditLog auditLog,
            Clock clock) {
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.identityStore = Objects.requireNonNull(identityStore, "identityStore");
        this.identityAdminService = Objects.requireNonNull(identityAdminService, "identityAdminService");
        this.auditLog = Objects.requireNonNull(auditLog, "auditLog");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public Snapshot snapshot(String tenantId, String appId) {
        requireText(tenantId, "tenantId");
        requireText(appId, "appId");
        SchemaApp app = requireDraft(appId);

        Map<String, List<String>> roleMembers = roleMembers(tenantId);
        List<RoleDefinition> roles = appRoles(tenantId, appId);
        List<RoleSummary> roleSummaries = roles.stream()
                .map(role -> {
                    List<String> memberIds = roleMembers.getOrDefault(role.id(), List.of());
                    return new RoleSummary(role.id(), role.code(), role.name(), memberIds.size(), memberIds);
                })
                .toList();

        List<TableView> tables = app.tables().stream()
                .filter(table -> !table.deleted())
                .sorted(Comparator.comparing(SchemaTable::code))
                .map(table -> new TableView(
                        table.code(), table.displayName(),
                        table.fields().stream()
                                .filter(field -> !field.deleted())
                                .sorted(Comparator.comparingInt(SchemaField::sortOrder)
                                        .thenComparing(SchemaField::code))
                                .map(field -> new FieldView(
                                        field.id(), field.code(), field.displayName()))
                                .toList()))
                .toList();

        Set<String> roleIds = roles.stream().map(RoleDefinition::id)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
        Map<String, RuleView> rules = new LinkedHashMap<>();
        for (SchemaPermission permission : app.permissions()) {
            if (!isTableRule(permission, roleIds)) {
                continue;
            }
            String objectCode = permission.resource().objectCode();
            if (objectCode == null || objectCode.isBlank()) {
                for (TableView table : tables) {
                    rules.put(key(permission.subject().id(), table.code()),
                            ruleView(permission, table.code()));
                }
            } else {
                rules.put(key(permission.subject().id(), objectCode),
                        ruleView(permission, objectCode));
            }
        }

        List<Blocker> blockers = new ArrayList<>();
        for (RoleDefinition role : roles) {
            if ("owner".equals(role.code())) {
                continue;
            }
            List<SchemaPermission> roleRules = app.permissions().stream()
                    .filter(permission -> isTableRule(permission, roleIds))
                    .filter(permission -> permission.subject().id().equals(role.id()))
                    .toList();
            if (roleRules.isEmpty()) {
                continue;
            }
            boolean unrestricted = roleRules.stream()
                    .allMatch(permission -> permission.dataScope() == null
                            || permission.dataScope().type() == DataScopeType.ALL);
            if (unrestricted) {
                blockers.add(new Blocker(role.id(), role.name(), null));
            }
        }

        return new Snapshot(
                app.id(), app.code(), app.displayName(),
                roleSummaries, tables, List.copyOf(rules.values()), blockers);
    }

    public RoleSummary createRole(
            String tenantId, String operator, String appId, String code, String name) {
        requireText(appId, "appId");
        RoleDefinition role = identityAdminService.createRole(
                tenantId, operator, appId, code, name, RoleScope.APPLICATION);
        auditLog.record(
                tenantId, appId, operator, AuditAction.CREATE, ResourceType.APP, role.id(),
                AuditOutcome.SUCCESS, "新建应用角色: " + role.code());
        return new RoleSummary(role.id(), role.code(), role.name(), 0, List.of());
    }

    public Snapshot setRoleMembers(
            String tenantId, String operator, String appId, String roleId, List<String> memberIds) {
        SchemaApp app = requireDraft(appId);
        RoleDefinition role = requireAppRole(tenantId, appId, roleId);
        Set<String> target = memberIds == null
                ? new LinkedHashSet<>()
                : new LinkedHashSet<>(memberIds);

        Set<String> current = new LinkedHashSet<>();
        for (OrgMember member : identityStore.findMembers(tenantId)) {
            if (member.deleted()) {
                continue;
            }
            for (RoleBinding binding : identityStore.findBindings(tenantId, member.id())) {
                if (!binding.deleted() && binding.roleId().equals(roleId)) {
                    current.add(member.id());
                }
            }
        }

        for (String memberId : target) {
            if (!current.contains(memberId)) {
                identityAdminService.bindRole(tenantId, operator, memberId, role.id());
            }
        }
        for (String memberId : current) {
            if (!target.contains(memberId)) {
                identityAdminService.unbindRole(tenantId, operator, memberId, role.id());
            }
        }

        Map<String, List<String>> roleMembers = roleMembers(tenantId);
        List<String> bound = roleMembers.getOrDefault(roleId, List.of());
        auditLog.record(
                tenantId, app.id(), operator, AuditAction.UPDATE, ResourceType.APP, role.id(),
                AuditOutcome.SUCCESS, "更新角色成员: " + role.code(),
                Map.of("memberCount", bound.size()));
        return snapshot(tenantId, appId);
    }

    public Snapshot saveRule(
            String tenantId, String operator, String appId, String roleId,
            String tableCode, RuleCommand command) {
        requireText(tableCode, "tableCode");
        SchemaApp app = requireDraft(appId);
        RoleDefinition role = requireAppRole(tenantId, appId, roleId);
        SchemaTable table = app.tables().stream()
                .filter(candidate -> !candidate.deleted() && candidate.code().equals(tableCode))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("表不存在: " + tableCode));

        List<ActionType> actions = parseActions(command.actions());
        Set<String> fieldIds = table.fields().stream()
                .filter(field -> !field.deleted())
                .map(SchemaField::id)
                .collect(LinkedHashSet::new, Set::add, Set::addAll);
        List<String> hiddenFields = requireFields(command.hiddenFieldIds(), fieldIds, "隐藏字段");
        List<String> readonlyFields = requireFields(command.readonlyFieldIds(), fieldIds, "只读字段");
        DataScope dataScope = scope(command.scopeType(), command.ownerFieldId(),
                command.deptFieldId(), command.userIds(), fieldIds);

        SchemaPermission existing = app.permissions().stream()
                .filter(permission -> !permission.deleted())
                .filter(permission -> permission.subject().type() == SubjectType.ROLE)
                .filter(permission -> permission.subject().id().equals(role.id()))
                .filter(permission -> permission.resource().type() == ResourceType.TABLE)
                .filter(permission -> app.code().equals(permission.resource().appCode()))
                .filter(permission -> tableCode.equals(permission.resource().objectCode()))
                .findFirst()
                .orElse(null);

        List<SchemaPermission> permissions = new ArrayList<>(app.permissions());
        if (actions.isEmpty()) {
            if (existing != null) {
                permissions.remove(existing);
            }
        } else {
            SchemaPermission rule = buildRule(
                    app, role, table, existing, actions, dataScope, hiddenFields, readonlyFields, operator);
            if (existing != null) {
                permissions.remove(existing);
            }
            permissions.add(rule);
        }

        String now = now();
        metadataStore.saveDraft(withPermissions(app, permissions, operator, now));
        auditLog.record(
                tenantId, app.id(), operator, AuditAction.UPDATE, ResourceType.APP, role.id(),
                AuditOutcome.SUCCESS, "权限变更: " + role.code() + " · " + table.code(),
                Map.of("table", table.code(), "actions", actions.stream().map(ActionType::code).toList(),
                        "scope", dataScope == null ? "NONE" : dataScope.type().name()));
        return snapshot(tenantId, appId);
    }

    private SchemaPermission buildRule(
            SchemaApp app, RoleDefinition role, SchemaTable table, SchemaPermission existing,
            List<ActionType> actions, DataScope dataScope,
            List<String> hiddenFields, List<String> readonlyFields, String operator) {
        String now = now();
        String code = "role_" + role.code() + "_" + table.code();
        if (existing != null) {
            return new SchemaPermission(
                    existing.id(), app.id(), existing.code(), existing.name(),
                    existing.description(), existing.subject(), existing.resource(), actions,
                    existing.effect(), existing.condition(), dataScope,
                    new FieldMask(hiddenFields, readonlyFields, List.of(), List.of()),
                    existing.priority(), existing.enabled(), existing.effectiveFrom(),
                    existing.effectiveTo(), existing.inherited(), existing.ext(),
                    existing.createdBy(), existing.createdAt(), operator, now,
                    existing.deleted(), existing.schemaVersion());
        }
        return new SchemaPermission(
                Ids.ulid(), app.id(), code, "角色 " + role.name() + " · " + table.displayName(),
                null, new PermissionSubject(SubjectType.ROLE, role.id(), false),
                new ResourceRef(ResourceType.TABLE, app.code(), table.code(), List.of()),
                actions, EffectType.ALLOW, null, dataScope,
                new FieldMask(hiddenFields, readonlyFields, List.of(), List.of()),
                100, true, null, null, false, Map.of(), operator, now, operator, now, false, 1);
    }

    private static List<ActionType> parseActions(List<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return List.of();
        }
        List<ActionType> actions = new ArrayList<>();
        for (String code : codes) {
            ActionType action = ActionType.fromCode(code);
            if (!ResourceActionCatalog.supports(ResourceType.TABLE, action)) {
                throw new IllegalArgumentException("表资源不支持动作: " + code);
            }
            if (!actions.contains(action)) {
                actions.add(action);
            }
        }
        return List.copyOf(actions);
    }

    private static List<String> requireFields(
            List<String> fieldIds, Set<String> allowed, String usage) {
        if (fieldIds == null || fieldIds.isEmpty()) {
            return List.of();
        }
        List<String> result = new ArrayList<>();
        for (String fieldId : fieldIds) {
            if (!allowed.contains(fieldId)) {
                throw new IllegalArgumentException(usage + " 不属于当前表: " + fieldId);
            }
            if (!result.contains(fieldId)) {
                result.add(fieldId);
            }
        }
        return List.copyOf(result);
    }

    private static DataScope scope(
            String scopeType, String ownerFieldId, String deptFieldId,
            List<String> userIds, Set<String> fieldIds) {
        if (scopeType == null || scopeType.isBlank()) {
            return null;
        }
        DataScopeType type;
        try {
            type = DataScopeType.valueOf(scopeType.trim().toUpperCase(java.util.Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("数据范围不合法: " + scopeType);
        }
        List<String> users = userIds == null ? List.of() : List.copyOf(userIds);
        return switch (type) {
            case ALL -> DataScope.all();
            case SELF -> new DataScope(type, requireField(ownerFieldId, fieldIds, "SELF 负责人字段"),
                    null, List.of(), List.of(), List.of(), false, false);
            case DEPT -> new DataScope(type, null,
                    requireField(deptFieldId, fieldIds, "DEPT 部门字段"),
                    List.of(), List.of(), List.of(), false, false);
            case DEPT_TREE -> new DataScope(type, null,
                    requireField(deptFieldId, fieldIds, "DEPT_TREE 部门字段"),
                    List.of(), List.of(), List.of(), true, false);
            case CUSTOM -> {
                if (users.isEmpty()) {
                    throw new IllegalArgumentException("CUSTOM 数据范围至少选择一名成员");
                }
                yield new DataScope(type, requireField(ownerFieldId, fieldIds, "CUSTOM 负责人字段"),
                        null, users, List.of(), List.of(), false, false);
            }
        };
    }

    private static String requireField(String fieldId, Set<String> allowed, String usage) {
        if (fieldId == null || fieldId.isBlank()) {
            throw new IllegalArgumentException(usage + " 不能为空");
        }
        if (!allowed.contains(fieldId)) {
            throw new IllegalArgumentException(usage + " 不属于当前表: " + fieldId);
        }
        return fieldId;
    }

    private static SchemaApp withPermissions(
            SchemaApp app, List<SchemaPermission> permissions, String operator, String now) {
        return new SchemaApp(
                app.id(), app.code(), app.displayName(), app.description(), app.icon(),
                app.status(), app.tables(), app.forms(), app.views(), app.menus(), permissions,
                app.ext(), app.createdBy(), app.createdAt(), operator, now, app.deleted(),
                app.schemaVersion(), app.owner(), app.domain(), app.storageMode(),
                app.shareable(), app.defaultRoleCode(), app.archivedAt());
    }

    private Map<String, List<String>> roleMembers(String tenantId) {
        Map<String, List<String>> members = new HashMap<>();
        for (OrgMember member : identityStore.findMembers(tenantId)) {
            if (member.deleted()) {
                continue;
            }
            for (RoleBinding binding : identityStore.findBindings(tenantId, member.id())) {
                if (!binding.deleted()) {
                    members.computeIfAbsent(binding.roleId(), key -> new ArrayList<>())
                            .add(member.id());
                }
            }
        }
        return members;
    }

    private List<RoleDefinition> appRoles(String tenantId, String appId) {
        return identityStore.findRoles(tenantId).stream()
                .filter(role -> !role.deleted() && role.enabled())
                .filter(role -> role.scope() == RoleScope.APPLICATION)
                .filter(role -> appId.equals(role.appId()))
                .sorted(Comparator.comparing(RoleDefinition::code))
                .toList();
    }

    private RoleDefinition requireAppRole(String tenantId, String appId, String roleId) {
        requireText(roleId, "roleId");
        return appRoles(tenantId, appId).stream()
                .filter(role -> role.id().equals(roleId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("应用角色不存在: " + roleId));
    }

    private SchemaApp requireDraft(String appId) {
        return metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用不存在: " + appId));
    }

    private static boolean isTableRule(SchemaPermission permission, Set<String> roleIds) {
        return !permission.deleted()
                && permission.enabled()
                && permission.subject().type() == SubjectType.ROLE
                && roleIds.contains(permission.subject().id())
                && permission.resource().type() == ResourceType.TABLE;
    }

    private static RuleView ruleView(SchemaPermission permission, String tableCode) {
        DataScope scope = permission.dataScope();
        return new RuleView(
                permission.subject().id(), tableCode,
                permission.actions().stream().map(ActionType::code).toList(),
                scope == null ? null : scope.type().name(),
                scope == null ? null : scope.ownerFieldId(),
                scope == null ? null : scope.deptFieldId(),
                scope == null ? List.of() : scope.userIds(),
                permission.fieldMask().hiddenFieldIds(),
                permission.fieldMask().readonlyFieldIds());
    }

    private static String key(String roleId, String tableCode) {
        return roleId + "/" + tableCode;
    }

    private String now() {
        return Instant.now(clock).toString();
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " 不能为空");
        }
    }

    public record Snapshot(
            String appId,
            String appCode,
            String appName,
            List<RoleSummary> roles,
            List<TableView> tables,
            List<RuleView> rules,
            List<Blocker> blockers) {
    }

    public record RoleSummary(
            String id, String code, String name, int memberCount, List<String> memberIds) {
    }

    public record FieldView(String id, String code, String label) {
    }

    public record TableView(String code, String name, List<FieldView> fields) {
    }

    public record RuleView(
            String roleId,
            String tableCode,
            List<String> actions,
            String scopeType,
            String ownerFieldId,
            String deptFieldId,
            List<String> userIds,
            List<String> hiddenFieldIds,
            List<String> readonlyFieldIds) {
    }

    public record Blocker(String roleId, String roleName, String tableCode) {
    }

    /**
     * 规则保存入参。scopeType 为空表示尚未设置数据范围；actions 为空表示移除该表规则。
     */
    public record RuleCommand(
            List<String> actions,
            String scopeType,
            String ownerFieldId,
            String deptFieldId,
            List<String> userIds,
            List<String> hiddenFieldIds,
            List<String> readonlyFieldIds) {
    }
}

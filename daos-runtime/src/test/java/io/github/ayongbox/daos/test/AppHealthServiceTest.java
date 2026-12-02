package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.ActionType;
import io.github.ayongbox.daos.core.metadata.common.EffectType;
import io.github.ayongbox.daos.core.metadata.common.FieldLogicalType;
import io.github.ayongbox.daos.core.metadata.common.MetadataStatus;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.core.metadata.common.SortDirection;
import io.github.ayongbox.daos.core.metadata.common.StorageMode;
import io.github.ayongbox.daos.core.metadata.common.SubjectType;
import io.github.ayongbox.daos.core.metadata.common.TableKind;
import io.github.ayongbox.daos.core.metadata.common.TableOwnership;
import io.github.ayongbox.daos.core.metadata.field.FieldConfig;
import io.github.ayongbox.daos.core.metadata.field.FieldConstraints;
import io.github.ayongbox.daos.core.metadata.field.FieldUiHint;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.form.FormComponent;
import io.github.ayongbox.daos.core.metadata.form.FormField;
import io.github.ayongbox.daos.core.metadata.form.FormType;
import io.github.ayongbox.daos.core.metadata.form.SchemaForm;
import io.github.ayongbox.daos.core.metadata.identity.MemberStatus;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.identity.RoleScope;
import io.github.ayongbox.daos.core.metadata.menu.MenuType;
import io.github.ayongbox.daos.core.metadata.menu.SchemaMenu;
import io.github.ayongbox.daos.core.metadata.permission.PermissionSubject;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.table.TableOptions;
import io.github.ayongbox.daos.core.metadata.view.SchemaView;
import io.github.ayongbox.daos.core.metadata.view.ViewColumn;
import io.github.ayongbox.daos.core.metadata.view.ViewType;
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.engine.SchemaContentHasher;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AppHealthServiceTest {

    private static final String TENANT = "t1";
    private static final String APP_ID = "app-1";
    private static final String TIMESTAMP = "2026-02-01T00:00:00Z";

    private final InMemoryMetadataStore metadataStore = new InMemoryMetadataStore();
    private final InMemorySnapshotStore snapshotStore = new InMemorySnapshotStore();
    private InMemoryIdentityStore identityStore;
    private AppService appService;
    private AppHealthService healthService;

    @BeforeEach
    void setUp() {
        identityStore = new InMemoryIdentityStore(
                null,
                List.of(new OrgMember(
                        "m-1", TENANT, "alice", "Alice", null, null, null,
                        MemberStatus.ACTIVE, Map.of(), "system", TIMESTAMP,
                        "system", TIMESTAMP, false, 1)),
                List.of(), List.of());
        appService = new AppService(
                metadataStore, identityStore, snapshotStore, Clock.systemUTC());
        healthService = new AppHealthService(metadataStore, identityStore, appService);
    }

    @Test
    void reportsUnboundPagesForLayoutBlocksAndDanglingMenuTargets() {
        SchemaTable table = table("t1", "users", "用户", List.of(text("f1", "name")));
        SchemaView view = view("v1", "all", "全部数据", false);
        SchemaView deletedView = view("v2", "old", "旧视图", true);
        SchemaForm form = form("fm1", "users_form", "t1", List.of(formItem("fi1", "f1")));

        SchemaMenu menuWithBlocks = menu("mn1", "dash", MenuType.VIEW, "v1", Map.of(
                "layout", Map.of("blocks", List.of(
                        Map.of("id", "b1", "type", "metrics"),
                        Map.of("id", "b2", "type", "list", "viewId", "v-ghost"),
                        Map.of("id", "b3", "type", "form", "formId", "fm1")))));
        SchemaMenu menuDangling = menu("mn2", "old_page", MenuType.VIEW, "v2", Map.of());

        metadataStore.saveDraft(app(
                List.of(table), List.of(form), List.of(view, deletedView),
                List.of(menuWithBlocks, menuDangling), List.of()));

        AppHealthService.AppHealthReport report = healthService.health(TENANT, APP_ID);

        assertEquals(2, report.unboundPages().size());
        String dash = messageOf(report.unboundPages(), "mn1");
        assertTrue(dash.contains("指标卡块未绑定视图"), dash);
        assertTrue(dash.contains("数据列表块引用的视图不存在或已删除: v-ghost"), dash);
        assertTrue(messageOf(report.unboundPages(), "mn2").contains("页面指向的视图不存在或已删除"));
    }

    @Test
    void reportsInvalidFieldReferences() {
        SchemaTable table = table(
                "t1", "users", "用户",
                List.of(
                        text("f1", "name"),
                        text("f2", "legacy", true),
                        new SchemaField(
                                "f3", APP_ID, "t1", "company", "company", null,
                                FieldLogicalType.RELATION,
                                new FieldConfig.RelationConfig(
                                        "t-ghost", null, false, 0, null, null, false, null, null),
                                FieldConstraints.defaults(), FieldUiHint.empty(),
                                MetadataStatus.PUBLISHED, false, false, 0, null, Map.of(),
                                "system", TIMESTAMP, "system", TIMESTAMP, false, 1),
                        new SchemaField(
                                "f4", APP_ID, "t1", "cnt", "cnt", null,
                                FieldLogicalType.ROLLUP,
                                new FieldConfig.RollupConfig("f1", "x", "count", null, 2, true),
                                FieldConstraints.defaults(), FieldUiHint.empty(),
                                MetadataStatus.PUBLISHED, false, false, 0, null, Map.of(),
                                "system", TIMESTAMP, "system", TIMESTAMP, false, 1),
                        new SchemaField(
                                "f5", APP_ID, "t1", "total", "total", null,
                                FieldLogicalType.FORMULA,
                                new FieldConfig.FormulaConfig("{missing} * 2", "number", 2, null),
                                FieldConstraints.defaults(), FieldUiHint.empty(),
                                MetadataStatus.PUBLISHED, false, false, 0, null, Map.of(),
                                "system", TIMESTAMP, "system", TIMESTAMP, false, 1)),
                "f2", false);
        SchemaView view = new SchemaView(
                "v1", APP_ID, "t1", "all", "全部数据", null, ViewType.GRID,
                List.of(new ViewColumn("f2", true, 200, 0)),
                List.of(), List.of(), List.of(), List.of(), List.of(),
                20, MetadataStatus.PUBLISHED, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        SchemaForm form = form("fm1", "users_form", "t1", List.of(formItem("fi1", "ghost")));

        metadataStore.saveDraft(app(
                List.of(table), List.of(form), List.of(view), List.of(), List.of()));

        AppHealthService.AppHealthReport report = healthService.health(TENANT, APP_ID);

        assertEquals(3, report.invalidFieldRefs().size());
        String tableProblems = messageOf(report.invalidFieldRefs(), "t1");
        assertTrue(tableProblems.contains("标题字段引用无效: f2"), tableProblems);
        assertTrue(tableProblems.contains("字段 company 的关联目标表不存在或已删除"), tableProblems);
        assertTrue(tableProblems.contains("汇总字段 cnt 的关联字段引用无效: f1"), tableProblems);
        assertTrue(tableProblems.contains("公式字段 total 引用了不存在的字段: missing"), tableProblems);
        String viewProblems = messageOf(report.invalidFieldRefs(), "v1");
        assertTrue(viewProblems.contains("引用了不存在或已删除的字段: f2"), viewProblems);
        String formProblems = messageOf(report.invalidFieldRefs(), "fm1");
        assertTrue(formProblems.contains("引用了不存在或已删除的字段: ghost"), formProblems);
    }

    @Test
    void reportsIncompleteForms() {
        SchemaTable table = table("t1", "users", "用户", List.of(text("f1", "name")));
        SchemaTable deletedTable = table(
                "t2", "orders", "订单", List.of(text("f21", "no")), "f21", true);
        SchemaForm emptyForm = form("fm1", "empty_form", "t1", List.of());
        SchemaForm orphanForm = form("fm2", "orphan_form", "t2", List.of(formItem("fi2", "f21")));
        SchemaForm subformForm = form("fm3", "sub_form", "t1", List.of(
                new FormField(
                        "fi3", null, FormComponent.SUBFORM, "明细", 24, 0, 0,
                        null, null, null, false, false, false, null, null, Map.of(), Map.of(),
                        List.of(), null, List.of(formItem("fi4", "f1")), 0, 0, false, false, false,
                        false, false, Map.of(), null, null, false, false, 0)));

        metadataStore.saveDraft(app(
                List.of(table, deletedTable), List.of(emptyForm, orphanForm, subformForm),
                List.of(), List.of(), List.of()));

        AppHealthService.AppHealthReport report = healthService.health(TENANT, APP_ID);

        assertEquals(3, report.incompleteForms().size());
        assertTrue(messageOf(report.incompleteForms(), "fm1").contains("表单没有字段"));
        assertTrue(messageOf(report.incompleteForms(), "fm2").contains("表单指向的数据表不存在或已删除"));
        assertTrue(messageOf(report.incompleteForms(), "fm3").contains("子表单未绑定数据表"));
    }

    @Test
    void reportsPermissionIssues() {
        metadataStore.saveDraft(app(
                List.of(table("t1", "users", "用户", List.of(text("f1", "name")))),
                List.of(), List.of(), List.of(),
                List.of(
                        permission("p1", "p1",
                                new PermissionSubject(SubjectType.ROLE, "role-ghost", false),
                                new ResourceRef(
                                        ResourceType.TABLE, "demo", "users", List.of("ghost_code"))),
                        permission("p2", "p2",
                                new PermissionSubject(SubjectType.PUBLIC, null, true),
                                new ResourceRef(ResourceType.TABLE, "demo", "nope", List.of())))));
        identityStore.saveRole(new RoleDefinition(
                "r-1", TENANT, APP_ID, "analyst", "分析师", RoleScope.APPLICATION,
                null, true, Map.of(), "system", TIMESTAMP, "system", TIMESTAMP, false, 1));

        AppHealthService.AppHealthReport report = healthService.health(TENANT, APP_ID);

        assertEquals(3, report.permissionIssues().size());
        String p1 = messageOf(report.permissionIssues(), "p1");
        assertTrue(p1.contains("权限引用的角色不存在: role-ghost"), p1);
        assertTrue(p1.contains("权限引用的字段不存在: ghost_code"), p1);
        String p2 = messageOf(report.permissionIssues(), "p2");
        assertTrue(p2.contains("权限引用的数据表不存在: nope"), p2);
        assertTrue(messageOf(report.permissionIssues(), "r-1").contains("应用角色没有任何成员绑定"));
    }

    @Test
    void reportsMissingPermissionRules() {
        metadataStore.saveDraft(app(
                List.of(table("t1", "users", "用户", List.of(text("f1", "name")))),
                List.of(), List.of(), List.of(), List.of()));

        AppHealthService.AppHealthReport report = healthService.health(TENANT, APP_ID);

        assertEquals(1, report.permissionIssues().size());
        assertTrue(report.permissionIssues().get(0).message().contains("应用没有配置任何权限规则"));
    }

    @Test
    void reportsUnpublishedChanges() {
        SchemaApp app = appService.create(
                TENANT, "m-1", "alice", null, "客户管理", null, null);

        AppHealthService.AppHealthReport report = healthService.health(TENANT, app.id());

        assertTrue(report.unboundPages().isEmpty());
        assertTrue(report.invalidFieldRefs().isEmpty());
        assertTrue(report.incompleteForms().isEmpty());
        assertTrue(report.permissionIssues().isEmpty());
        assertEquals(1, report.unpublishedChanges().size());
        assertTrue(report.unpublishedChanges().get(0).message().contains("尚未发布"));

        SchemaApp published = metadataStore.findDraft(app.id()).orElseThrow();
        snapshotStore.append(new SchemaSnapshot(
                "s-1", app.id(), published.code(), 1L, published.schemaVersion(),
                new SchemaContentHasher().hash(published), "alice", TIMESTAMP, null, published));
        snapshotStore.activate(app.id(), "s-1");

        assertTrue(healthService.health(TENANT, app.id()).unpublishedChanges().isEmpty());
    }

    // ---------------------------------------------------------------- fixtures

    private static String messageOf(List<AppHealthService.HealthIssue> issues, String targetId) {
        return issues.stream()
                .filter(issue -> issue.targetId().equals(targetId))
                .map(AppHealthService.HealthIssue::message)
                .findFirst()
                .orElseThrow(() -> new AssertionError("缺少目标 " + targetId + " 的健康问题: " + issues));
    }

    private static SchemaApp app(
            List<SchemaTable> tables,
            List<SchemaForm> forms,
            List<SchemaView> views,
            List<SchemaMenu> menus,
            List<SchemaPermission> permissions) {
        return new SchemaApp(
                APP_ID, "demo", "演示应用", null, null, MetadataStatus.DRAFT,
                tables, forms, views, menus, permissions, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static SchemaTable table(String id, String code, String name, List<SchemaField> fields) {
        return table(id, code, name, fields, null, false);
    }

    private static SchemaTable table(
            String id, String code, String name, List<SchemaField> fields,
            String nameFieldId, boolean deleted) {
        return new SchemaTable(
                id, APP_ID, TableOwnership.APPLICATION, false, StorageMode.PHYSICAL,
                List.of(), null, code, name, null, null, null, null, 0, TableKind.MAIN,
                MetadataStatus.PUBLISHED, false, nameFieldId, List.of(), null, SortDirection.ASC,
                TableOptions.defaults(), fields, List.of(), List.of(), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, deleted, 1);
    }

    private static SchemaField text(String id, String code) {
        return text(id, code, false);
    }

    private static SchemaField text(String id, String code, boolean deleted) {
        return new SchemaField(
                id, APP_ID, "t1", code, code, null, FieldLogicalType.TEXT_SHORT,
                new FieldConfig.TextShortConfig(255, 0, null, null, false),
                FieldConstraints.defaults(), FieldUiHint.empty(), MetadataStatus.PUBLISHED,
                false, false, 0, null, Map.of(), "system", TIMESTAMP, "system", TIMESTAMP,
                deleted, 1);
    }

    private static SchemaView view(String id, String code, String name, boolean deleted) {
        return new SchemaView(
                id, APP_ID, "t1", code, name, null, ViewType.GRID,
                List.of(new ViewColumn("f1", true, 200, 0)),
                List.of(), List.of(), List.of(), List.of(), List.of(),
                20, MetadataStatus.PUBLISHED, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, deleted, 1);
    }

    private static SchemaForm form(String id, String code, String tableId, List<FormField> fields) {
        return new SchemaForm(
                id, APP_ID, tableId, code, code, null, FormType.RECORD, Map.of(),
                fields, List.of(), List.of(), List.of(), MetadataStatus.PUBLISHED, 1, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static FormField formItem(String id, String fieldId) {
        return new FormField(
                id, fieldId, FormComponent.INPUT, fieldId, 24, 0, 0,
                null, null, null, false, false, false, null, null, Map.of(), Map.of(),
                List.of(), null, List.of(), 0, 0, false, false, false, false, false,
                Map.of(), null, null, false, false, 0);
    }

    private static SchemaMenu menu(
            String id, String code, MenuType menuType, String targetId, Map<String, Object> ext) {
        return new SchemaMenu(
                id, APP_ID, code, code, null, menuType, targetId, 0, true,
                MetadataStatus.PUBLISHED, ext, "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static SchemaPermission permission(
            String id, String code, PermissionSubject subject, ResourceRef resource) {
        return new SchemaPermission(
                id, APP_ID, code, code, null, subject, resource,
                List.of(ActionType.READ), EffectType.ALLOW, null, null, null,
                100, true, null, null, false, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }
}

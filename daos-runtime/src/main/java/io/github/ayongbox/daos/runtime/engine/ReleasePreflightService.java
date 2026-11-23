package io.github.ayongbox.daos.runtime.engine;

import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;

import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/** 发布预检：复用应用健康检查与真实迁移编译，不引入第二套结构校验。 */
public final class ReleasePreflightService {

    private final MetadataStore metadataStore;
    private final SnapshotStore snapshotStore;
    private final AppService appService;
    private final AppHealthService healthService;
    private final SchemaEvolutionService evolutionService;
    private final SchemaContentHasher contentHasher = new SchemaContentHasher();
    private final Clock clock;

    public ReleasePreflightService(
            MetadataStore metadataStore,
            SnapshotStore snapshotStore,
            AppService appService,
            AppHealthService healthService,
            SchemaEvolutionService evolutionService) {
        this(metadataStore, snapshotStore, appService, healthService, evolutionService, Clock.systemUTC());
    }

    public ReleasePreflightService(
            MetadataStore metadataStore,
            SnapshotStore snapshotStore,
            AppService appService,
            AppHealthService healthService,
            SchemaEvolutionService evolutionService,
            Clock clock) {
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.appService = Objects.requireNonNull(appService, "appService");
        this.healthService = Objects.requireNonNull(healthService, "healthService");
        this.evolutionService = Objects.requireNonNull(evolutionService, "evolutionService");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public enum CheckStatus {
        PASS,
        WARNING,
        BLOCKER
    }

    public record CheckItem(
            String code,
            String group,
            String name,
            CheckStatus status,
            String message,
            String route,
            String targetId,
            boolean bypassable) { }

    public record CheckGroup(String code, String name, List<CheckItem> checks) {
        public CheckGroup {
            checks = List.copyOf(checks);
        }
    }

    public record PreflightReport(
            String draftHash,
            String activeSnapshotId,
            long activeReleaseVersion,
            long targetVersion,
            boolean hasChanges,
            boolean canPublish,
            MigrationPlan plan,
            List<CheckGroup> groups,
            int warningCount,
            int blockerCount,
            String checkedAt) {
        public PreflightReport {
            groups = List.copyOf(groups);
        }

        public List<CheckItem> allChecks() {
            return groups.stream().flatMap(group -> group.checks().stream()).toList();
        }
    }

    /** 启动任务时同时取得报告和同一次读取的冻结草稿。 */
    public record PreparedRelease(PreflightReport report, SchemaApp draft) { }

    public PreflightReport preflight(String tenantId, String appId, boolean canPublish) {
        return prepare(tenantId, appId, canPublish).report();
    }

    public PreparedRelease prepare(String tenantId, String appId, boolean canPublish) {
        SchemaApp draft = metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用草稿不存在: " + appId));
        SchemaSnapshot active = snapshotStore.findActive(appId).orElse(null);
        AppHealthService.AppHealthReport health = healthService.health(tenantId, appId);
        AppService.ReleaseInfo releaseInfo = appService.releaseInfo(draft);
        String draftHash = contentHasher.hash(draft);

        List<CheckItem> structure = new ArrayList<>();
        List<CheckItem> forms = new ArrayList<>();
        List<CheckItem> pages = new ArrayList<>();
        List<CheckItem> permissions = new ArrayList<>();
        addHealthIssues(structure, "structure", "结构", health.invalidFieldRefs(),
                "model", false, draft);
        addHealthIssues(forms, "form", "表单", health.incompleteForms(), "form", false, draft);
        addHealthIssues(pages, "page", "页面", health.unboundPages(), "page", false, draft);
        addHealthIssues(permissions, "permission", "权限", health.permissionIssues(),
                "app-perm", true, draft);

        MigrationPlan plan = null;
        try {
            plan = evolutionService.preview(draft);
        } catch (RuntimeException error) {
            structure.add(new CheckItem(
                    "structure.compile", "structure", "归一化与迁移编译", CheckStatus.BLOCKER,
                    message(error), "model", appId, false));
        }
        String activeSnapshotId = active == null ? null : active.snapshotId();
        if (plan != null && !Objects.equals(activeSnapshotId, plan.fromSnapshotId())) {
            throw new ReleaseStateException("预检期间生效快照已变化，请重新预检");
        }
        passIfEmpty(structure, "structure", "结构", "structure.pass", "结构引用检查通过", "model", appId);
        passIfEmpty(forms, "form", "表单", "form.pass", "表单完成度检查通过", "form", appId);
        passIfEmpty(pages, "page", "页面", "page.pass", "页面数据源检查通过", "page", appId);
        passIfEmpty(permissions, "permission", "权限", "permission.pass", "权限配置检查通过", "app-perm", appId);

        List<CheckItem> release = List.of(new CheckItem(
                "release.changes", "release", "未发布改动", CheckStatus.PASS,
                active == null ? "首次发布" : releaseInfo.changedSinceRelease() ? "存在未发布改动" : "无未发布改动",
                null, appId, false));
        List<CheckItem> migrations = migrationChecks(plan, releaseInfo.changedSinceRelease() || active == null);

        List<CheckGroup> groups = List.of(
                new CheckGroup("structure", "结构", structure),
                new CheckGroup("form", "表单", forms),
                new CheckGroup("page", "页面", pages),
                new CheckGroup("permission", "权限", permissions),
                new CheckGroup("release", "发布", release),
                new CheckGroup("migration", "迁移", migrations));
        List<CheckItem> all = groups.stream().flatMap(group -> group.checks().stream()).toList();
        int warnings = (int) all.stream().filter(check -> check.status() == CheckStatus.WARNING).count();
        int blockers = (int) all.stream().filter(check -> check.status() == CheckStatus.BLOCKER).count();
        long targetVersion = plan == null ? snapshotStore.latestReleaseVersion(appId) + 1 : plan.toVersion();
        PreflightReport report = new PreflightReport(
                draftHash,
                activeSnapshotId,
                active == null ? 0 : active.releaseVersion(),
                targetVersion,
                active == null || releaseInfo.changedSinceRelease(),
                canPublish,
                plan,
                groups,
                warnings,
                blockers,
                clock.instant().toString());
        return new PreparedRelease(report, draft);
    }

    private static List<CheckItem> migrationChecks(MigrationPlan plan, boolean hasChanges) {
        if (plan == null) {
            return List.of(new CheckItem(
                    "migration.unavailable", "migration", "迁移计划", CheckStatus.BLOCKER,
                    "迁移计划不可用", "migration", null, false));
        }
        if (plan.steps().isEmpty()) {
            return List.of(new CheckItem(
                    "migration.none", "migration", "迁移计划", CheckStatus.PASS,
                    hasChanges ? "无结构 SQL，将发布元数据快照" : "无结构变更",
                    "migration", null, false));
        }
        List<CheckItem> checks = new ArrayList<>();
        for (int index = 0; index < plan.steps().size(); index++) {
            MigrationPlan.MigrationStep step = plan.steps().get(index);
            CheckStatus status = switch (step.operation()) {
                case CREATE_TABLE, ADD_COLUMN, CREATE_INDEX -> CheckStatus.PASS;
                case DROP_TABLE, DROP_COLUMN -> CheckStatus.BLOCKER;
                case ALTER_COLUMN, RENAME_COLUMN, DROP_INDEX -> CheckStatus.WARNING;
            };
            boolean bypassable = status == CheckStatus.BLOCKER;
            String message = step.operation() + " " + step.tableCode() + "." + step.objectName();
            if (step.rollbackSql() == null || step.rollbackSql().isBlank()) {
                status = CheckStatus.BLOCKER;
                bypassable = false;
                message += "；缺少可用 rollback SQL";
            }
            checks.add(new CheckItem(
                    "migration." + (index + 1) + "." + step.operation().name(),
                    "migration", "迁移步骤 " + (index + 1), status, message,
                    "migration", step.tableCode() + "." + step.objectName(), bypassable));
        }
        return checks;
    }

    private static void addHealthIssues(
            List<CheckItem> target,
            String group,
            String groupName,
            List<AppHealthService.HealthIssue> issues,
            String route,
            boolean bypassable,
            SchemaApp draft) {
        Set<String> viewIds = draft.views().stream().map(view -> view.id()).collect(Collectors.toSet());
        Set<String> formIds = draft.forms().stream().map(form -> form.id()).collect(Collectors.toSet());
        for (AppHealthService.HealthIssue issue : issues) {
            String resolvedRoute = route;
            if ("structure".equals(group)) {
                if (viewIds.contains(issue.targetId())) {
                    resolvedRoute = "view";
                } else if (formIds.contains(issue.targetId())) {
                    resolvedRoute = "form";
                }
            }
            target.add(new CheckItem(
                    group + ".issue." + issue.targetId(), group, groupName + " · " + issue.targetName(),
                    CheckStatus.BLOCKER, issue.message(), resolvedRoute, issue.targetId(), bypassable));
        }
    }

    private static void passIfEmpty(
            List<CheckItem> checks,
            String group,
            String name,
            String code,
            String message,
            String route,
            String targetId) {
        if (checks.isEmpty()) {
            checks.add(new CheckItem(code, group, name, CheckStatus.PASS, message, route, targetId, false));
        }
    }

    private static String message(RuntimeException error) {
        return error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
    }
}

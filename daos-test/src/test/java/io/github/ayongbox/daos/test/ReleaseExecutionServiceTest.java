package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.ir.SqlStatement;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.FieldLogicalType;
import io.github.ayongbox.daos.core.metadata.common.MetadataStatus;
import io.github.ayongbox.daos.core.metadata.common.SortDirection;
import io.github.ayongbox.daos.core.metadata.common.StorageMode;
import io.github.ayongbox.daos.core.metadata.common.TableKind;
import io.github.ayongbox.daos.core.metadata.common.TableOwnership;
import io.github.ayongbox.daos.core.metadata.field.FieldConfig;
import io.github.ayongbox.daos.core.metadata.field.FieldConstraints;
import io.github.ayongbox.daos.core.metadata.field.FieldUiHint;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.identity.MemberStatus;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.table.RelationDef;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.table.TableOptions;
import io.github.ayongbox.daos.core.migration.MigrationStatus;
import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.spi.ReleaseTaskStore;
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.ReleaseStateException;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.engine.ddl.DefaultMigrationCompiler;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMigrationStore;
import io.github.ayongbox.daos.runtime.store.InMemoryReleaseTaskStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ReleaseExecutionServiceTest {

    private static final String TENANT = "t1";
    private static final String APP_ID = "app-1";
    private static final String TIMESTAMP = "2026-01-01T00:00:00Z";
    private static final String USERS_TABLE = "app_demo_users";

    private JdbcDataSource dataSource;
    private DataAccessFacade dataAccess;
    private InMemoryMetadataStore metadataStore;
    private InMemorySnapshotStore snapshotStore;
    private InMemoryMigrationStore migrationStore;
    private ReleaseTaskStore taskStore;
    private SchemaEvolutionService evolutionService;
    private ReleasePreflightService preflightService;
    private ReleaseExecutionService executionService;

    @BeforeEach
    void setUp() {
        dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:daos_release_execution_"
                + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
        dataAccess = new DataAccessFacade(dataSource);
        metadataStore = new InMemoryMetadataStore();
        snapshotStore = new InMemorySnapshotStore();
        migrationStore = new InMemoryMigrationStore();
        taskStore = new InMemoryReleaseTaskStore();
        evolutionService = new SchemaEvolutionService(
                metadataStore, snapshotStore, migrationStore,
                new DefaultMigrationCompiler(), dataAccess, new H2Dialect());
        InMemoryIdentityStore identityStore = new InMemoryIdentityStore(
                null,
                List.of(new OrgMember(
                        "m-1", TENANT, "alice", "Alice", null, null, null,
                        MemberStatus.ACTIVE, Map.of(), "system", TIMESTAMP,
                        "system", TIMESTAMP, false, 1)),
                List.of(), List.of());
        AppService appService = new AppService(
                metadataStore, identityStore, snapshotStore, Clock.systemUTC());
        preflightService = new ReleasePreflightService(
                metadataStore, snapshotStore, appService,
                new AppHealthService(metadataStore, identityStore, appService), evolutionService,
                Clock.fixed(Instant.parse(TIMESTAMP), ZoneOffset.UTC));
        executionService = newExecutionService(taskStore, Runnable::run);
    }

    @Test
    void startExecutesRealSqlAndPersistsEveryPhase() {
        metadataStore.saveDraft(app(1, List.of(titleField())));
        ReleasePreflightService.PreflightReport report = preflight();

        ReleaseTask task = start(report);

        assertEquals(ReleaseTask.Status.SUCCEEDED, task.status());
        assertEquals(ReleaseTask.Phase.ACTIVATE, task.phase());
        assertEquals(1, task.currentSqlIndex());
        assertEquals(1, task.totalSql());
        assertEquals(1, task.publishedVersion());
        assertNotNull(task.publishedSnapshotId());
        assertNotNull(task.finishedAt());
        assertEquals(List.of(
                        ReleaseTask.Phase.PREFLIGHT,
                        ReleaseTask.Phase.NORMALIZE,
                        ReleaseTask.Phase.COMPILE,
                        ReleaseTask.Phase.MIGRATE,
                        ReleaseTask.Phase.MIGRATE,
                        ReleaseTask.Phase.ACTIVATE,
                        ReleaseTask.Phase.ACTIVATE),
                task.events().stream().map(ReleaseTask.Event::phase).toList());
        assertTrue(task.events().stream().anyMatch(event ->
                event.statementIndex() != null && event.statementIndex() == 1
                        && event.message().equals("SQL 1/1 执行成功")));
        assertFalse(task.acknowledgements().isEmpty());
        assertTrue(task.acknowledgements().stream().allMatch(item -> item.operator().equals("tester")));
        assertTrue(columnExists("title"));
        assertEquals("首次发布说明", snapshotStore.findActive(APP_ID).orElseThrow().remark());
        assertEquals(MigrationStatus.APPLIED, migrationStore.listByApp(APP_ID).get(0).status());
    }

    @Test
    void startValidatesOptimisticLocksRiskAcknowledgementsAndActiveTasks() {
        List<Runnable> pending = new ArrayList<>();
        executionService = newExecutionService(taskStore, pending::add);
        metadataStore.saveDraft(app(1, List.of(titleField())));
        ReleasePreflightService.PreflightReport report = preflight();
        assertFalse(riskCodes(report).isEmpty());

        assertThrows(ReleaseStateException.class, () -> executionService.start(
                TENANT, APP_ID, "tester", new ReleaseExecutionService.StartCommand(
                        "stale-hash", report.activeSnapshotId(), null, riskCodes(report))));
        assertThrows(ReleaseStateException.class, () -> executionService.start(
                TENANT, APP_ID, "tester", new ReleaseExecutionService.StartCommand(
                        report.draftHash(), "stale-snapshot", null, riskCodes(report))));
        assertThrows(IllegalArgumentException.class, () -> executionService.start(
                TENANT, APP_ID, "tester", new ReleaseExecutionService.StartCommand(
                        report.draftHash(), report.activeSnapshotId(), null, List.of())));
        assertTrue(taskStore.listRunning().isEmpty());

        ReleaseTask running = start(report);
        assertEquals(ReleaseTask.Status.RUNNING, running.status());
        assertThrows(ReleaseStateException.class, () -> start(report));

        executionService.cancel(running.taskId(), "tester");
        pending.forEach(Runnable::run);
        ReleaseTask cancelled = taskStore.findById(running.taskId()).orElseThrow();
        assertEquals(ReleaseTask.Status.CANCELLED, cancelled.status());
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, cancelled.recoveryStatus());
        assertEquals(0, cancelled.currentSqlIndex());
        assertFalse(columnExists("title"));
    }

    @Test
    void zeroSqlMetadataChangePublishesNewVersion() {
        publishV1();
        metadataStore.saveDraft(rename(app(2, List.of(titleField())), "客户管理"));
        ReleasePreflightService.PreflightReport report = preflight();
        assertTrue(report.hasChanges());
        assertTrue(report.plan().steps().isEmpty());

        ReleaseTask task = start(report);

        assertEquals(ReleaseTask.Status.SUCCEEDED, task.status());
        assertEquals(0, task.totalSql());
        assertEquals(0, task.currentSqlIndex());
        assertEquals(2, task.publishedVersion());
        assertEquals("客户管理", snapshotStore.findActive(APP_ID).orElseThrow().app().displayName());
        assertEquals(2, migrationStore.listByApp(APP_ID).size());
        assertEquals(0, migrationStore.listByApp(APP_ID).stream()
                .filter(record -> record.toVersion() == 2).findFirst().orElseThrow().stepCount());
        assertFalse(task.events().stream().anyMatch(event -> event.phase() == ReleaseTask.Phase.MIGRATE));
    }

    @Test
    void zeroSqlMetadataChangeCanStopBeforeActivation() {
        publishV1();
        metadataStore.saveDraft(rename(app(2, List.of(titleField())), "客户管理"));
        ReleasePreflightService.PreflightReport report = preflight();
        assertTrue(report.plan().steps().isEmpty());
        List<Runnable> pending = new ArrayList<>();
        executionService = newExecutionService(taskStore, pending::add);
        ReleaseTask running = start(report);
        executionService.cancel(running.taskId(), "tester");

        pending.forEach(Runnable::run);

        ReleaseTask stopped = taskStore.findById(running.taskId()).orElseThrow();
        assertEquals(ReleaseTask.Status.CANCELLED, stopped.status());
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, stopped.recoveryStatus());
        assertEquals(1, snapshotStore.findActive(APP_ID).orElseThrow().releaseVersion());
        assertEquals("演示应用", snapshotStore.findActive(APP_ID).orElseThrow().app().displayName());
    }

    @Test
    void stopAfterLastStatementCompensatesWithoutActivation() {
        publishV1();
        metadataStore.saveDraft(app(2, List.of(titleField(), summaryField(), ownerField())));
        ReleasePreflightService.PreflightReport report = preflight();
        assertTwoAddColumns(report.plan());
        AtomicBoolean stopOnce = new AtomicBoolean();
        ReleaseExecutionService[] serviceRef = new ReleaseExecutionService[1];
        taskStore = hookAfterSqlSuccess(taskStore, stopOnce, 2, 2,
                task -> serviceRef[0].cancel(task.taskId(), "tester"));
        executionService = newExecutionService(taskStore, Runnable::run);
        serviceRef[0] = executionService;

        ReleaseTask stopped = start(report);

        assertEquals(ReleaseTask.Status.CANCELLED, stopped.status());
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, stopped.recoveryStatus());
        assertEquals(2, stopped.currentSqlIndex());
        assertFalse(columnExists("summary"));
        assertFalse(columnExists("owner"));
        assertEquals(1, snapshotStore.findActive(APP_ID).orElseThrow().releaseVersion());
        assertTrue(stopped.events().stream().noneMatch(event -> event.phase() == ReleaseTask.Phase.ACTIVATE));
    }

    @Test
    void statementFailureCompensatesExecutedSteps() {
        publishV1();
        metadataStore.saveDraft(app(2, List.of(titleField(), summaryField(), ownerField())));
        ReleasePreflightService.PreflightReport report = preflight();
        assertTwoAddColumns(report.plan());
        dataAccess.update(SqlStatement.of(
                "ALTER TABLE \"" + USERS_TABLE + "\" ADD COLUMN \"owner\" VARCHAR(255)"));

        ReleaseTask task = start(report);

        assertEquals(ReleaseTask.Status.FAILED, task.status());
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, task.recoveryStatus());
        assertNull(task.compensationError());
        assertEquals(1, task.currentSqlIndex());
        assertFalse(columnExists("summary"));
        assertTrue(columnExists("owner"));
        assertEquals(1, snapshotStore.findActive(APP_ID).orElseThrow().releaseVersion());
        assertTrue(task.events().stream().anyMatch(event -> event.message().equals("SQL 步骤 1 补偿完成")));
        assertEquals(MigrationStatus.FAILED, migrationStore.listByApp(APP_ID).get(0).status());
    }

    @Test
    void stopAtStatementBoundaryCompensatesAndRetryUsesFrozenDraft() {
        publishV1();
        metadataStore.saveDraft(app(2, List.of(titleField(), summaryField(), ownerField())));
        ReleasePreflightService.PreflightReport report = preflight();
        assertTwoAddColumns(report.plan());
        AtomicBoolean stopOnce = new AtomicBoolean();
        ReleaseExecutionService[] serviceRef = new ReleaseExecutionService[1];
        taskStore = hookAfterSqlSuccess(taskStore, stopOnce, 1, 2,
                task -> serviceRef[0].cancel(task.taskId(), "tester"));
        executionService = newExecutionService(taskStore, Runnable::run);
        serviceRef[0] = executionService;

        ReleaseTask stopped = start(report);

        assertEquals(ReleaseTask.Status.CANCELLED, stopped.status());
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, stopped.recoveryStatus());
        assertTrue(stopped.cancelRequested());
        assertEquals(1, stopped.currentSqlIndex());
        assertFalse(columnExists("summary"));
        assertFalse(columnExists("owner"));
        assertTrue(stopped.events().stream().anyMatch(event -> event.message().contains("请求停止")));
        assertTrue(stopped.events().stream().anyMatch(event -> event.message().equals("SQL 步骤 1 补偿完成")));

        metadataStore.saveDraft(app(3, List.of(
                titleField(), summaryField(), ownerField(), field("f-4", "later"))));
        String activeId = snapshotStore.findActive(APP_ID).orElseThrow().snapshotId();
        ReleaseTask retried = executionService.retry(
                stopped.taskId(), "retry-user", new ReleaseExecutionService.RetryCommand(
                        activeId, "冻结重试", acknowledgementCodes(stopped)));

        assertEquals(ReleaseTask.Status.SUCCEEDED, retried.status());
        assertEquals(stopped.taskId(), retried.retryOf());
        assertEquals("retry-user", retried.operator());
        assertEquals(2, retried.publishedVersion());
        assertEquals(2, snapshotStore.findActive(APP_ID).orElseThrow().app().schemaVersion());
        assertTrue(columnExists("summary"));
        assertTrue(columnExists("owner"));
        assertFalse(columnExists("later"));
    }

    @Test
    void compensationFailureRequiresManualReviewAndRejectsRetry() {
        publishV1();
        metadataStore.saveDraft(app(2, List.of(titleField(), summaryField(), ownerField())));
        ReleasePreflightService.PreflightReport report = preflight();
        assertTwoAddColumns(report.plan());
        dataAccess.update(SqlStatement.of(
                "ALTER TABLE \"" + USERS_TABLE + "\" ADD COLUMN \"owner\" VARCHAR(255)"));
        AtomicBoolean dropOnce = new AtomicBoolean();
        taskStore = hookAfterSqlSuccess(taskStore, dropOnce, 1, 2, task -> dataAccess.update(
                SqlStatement.of("ALTER TABLE \"" + USERS_TABLE + "\" DROP COLUMN \"summary\"")));
        executionService = newExecutionService(taskStore, Runnable::run);

        ReleaseTask failed = start(report);

        assertEquals(ReleaseTask.Status.FAILED, failed.status());
        assertEquals(ReleaseTask.RecoveryStatus.MANUAL_REVIEW, failed.recoveryStatus());
        assertNotNull(failed.compensationError());
        assertTrue(failed.compensationError().contains("步骤 1 补偿失败"));
        String activeId = snapshotStore.findActive(APP_ID).orElseThrow().snapshotId();
        assertThrows(ReleaseStateException.class, () -> executionService.retry(
                failed.taskId(), "tester", new ReleaseExecutionService.RetryCommand(
                        activeId, null, acknowledgementCodes(failed))));
    }

    @Test
    void retryRejectsChangedSourceSnapshot() {
        publishV1();
        metadataStore.saveDraft(app(2, List.of(titleField(), summaryField())));
        List<Runnable> pending = new ArrayList<>();
        executionService = newExecutionService(taskStore, pending::add);
        ReleaseTask running = start(preflight());
        executionService.cancel(running.taskId(), "tester");
        pending.forEach(Runnable::run);
        ReleaseTask stopped = taskStore.findById(running.taskId()).orElseThrow();
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, stopped.recoveryStatus());

        evolutionService.apply(APP_ID, "another-release");
        String changedActiveId = snapshotStore.findActive(APP_ID).orElseThrow().snapshotId();

        assertThrows(ReleaseStateException.class, () -> executionService.retry(
                stopped.taskId(), "tester", new ReleaseExecutionService.RetryCommand(
                        changedActiveId, null, acknowledgementCodes(stopped))));
        assertEquals(2, snapshotStore.findActive(APP_ID).orElseThrow().releaseVersion());
    }

    @Test
    void restartMarksRunningTaskInterruptedAndForbiddenToRetry() {
        metadataStore.saveDraft(app(1, List.of(titleField())));
        List<Runnable> pending = new ArrayList<>();
        executionService = newExecutionService(taskStore, pending::add);
        ReleaseTask running = start(preflight());
        assertEquals(1, pending.size());

        executionService = newExecutionService(taskStore, Runnable::run);

        ReleaseTask interrupted = taskStore.findById(running.taskId()).orElseThrow();
        assertEquals(ReleaseTask.Status.INTERRUPTED, interrupted.status());
        assertEquals(ReleaseTask.RecoveryStatus.MANUAL_REVIEW, interrupted.recoveryStatus());
        assertNotNull(interrupted.finishedAt());
        assertTrue(interrupted.error().contains("服务重启"));
        assertEquals(ReleaseTask.EventLevel.ERROR,
                interrupted.events().get(interrupted.events().size() - 1).level());
        assertThrows(ReleaseStateException.class, () -> executionService.retry(
                interrupted.taskId(), "tester", new ReleaseExecutionService.RetryCommand(
                        null, null, acknowledgementCodes(interrupted))));
        assertTrue(taskStore.listRunning().isEmpty());
    }

    private ReleaseExecutionService newExecutionService(ReleaseTaskStore store, Executor executor) {
        return new ReleaseExecutionService(
                preflightService, evolutionService, snapshotStore, store, executor,
                Clock.fixed(Instant.parse(TIMESTAMP), ZoneOffset.UTC));
    }

    private void publishV1() {
        metadataStore.saveDraft(app(1, List.of(titleField())));
        evolutionService.apply(APP_ID, "tester");
    }

    private ReleasePreflightService.PreflightReport preflight() {
        return preflightService.preflight(TENANT, APP_ID, true);
    }

    private ReleaseTask start(ReleasePreflightService.PreflightReport report) {
        return executionService.start(TENANT, APP_ID, "tester", new ReleaseExecutionService.StartCommand(
                report.draftHash(), report.activeSnapshotId(), "首次发布说明", riskCodes(report)));
    }

    private static List<String> riskCodes(ReleasePreflightService.PreflightReport report) {
        return report.allChecks().stream()
                .filter(check -> check.status() == ReleasePreflightService.CheckStatus.WARNING
                        || (check.status() == ReleasePreflightService.CheckStatus.BLOCKER && check.bypassable()))
                .map(ReleasePreflightService.CheckItem::code)
                .toList();
    }

    private static List<String> acknowledgementCodes(ReleaseTask task) {
        return task.acknowledgements().stream().map(ReleaseTask.Acknowledgement::code).toList();
    }

    private static void assertTwoAddColumns(MigrationPlan plan) {
        assertEquals(2, plan.steps().size());
        assertEquals(MigrationPlan.Operation.ADD_COLUMN, plan.steps().get(0).operation());
        assertEquals(MigrationPlan.Operation.ADD_COLUMN, plan.steps().get(1).operation());
        assertEquals("summary", plan.steps().get(0).objectName());
        assertEquals("owner", plan.steps().get(1).objectName());
    }

    private static ReleaseTaskStore hookAfterSqlSuccess(
            ReleaseTaskStore delegate,
            AtomicBoolean once,
            int statementIndex,
            int totalSql,
            Consumer<ReleaseTask> hook) {
        return new ReleaseTaskStore() {
            @Override
            public void append(ReleaseTask task) {
                delegate.append(task);
            }

            @Override
            public void update(ReleaseTask task) {
                delegate.update(task);
                boolean sqlSucceeded = task.status() == ReleaseTask.Status.RUNNING
                        && task.currentSqlIndex() == statementIndex
                        && !task.events().isEmpty()
                        && task.events().get(task.events().size() - 1).message().equals(
                                "SQL " + statementIndex + "/" + totalSql + " 执行成功");
                if (sqlSucceeded && once.compareAndSet(false, true)) {
                    hook.accept(task);
                }
            }

            @Override
            public Optional<ReleaseTask> findById(String taskId) {
                return delegate.findById(taskId);
            }

            @Override
            public Optional<ReleaseTask> findLatest(String appId) {
                return delegate.findLatest(appId);
            }

            @Override
            public List<ReleaseTask> listRunning() {
                return delegate.listRunning();
            }
        };
    }

    private boolean columnExists(String column) {
        try (Connection connection = dataSource.getConnection();
             var statement = connection.prepareStatement(
                     "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS "
                             + "WHERE TABLE_NAME = ? AND COLUMN_NAME = ?")) {
            statement.setString(1, USERS_TABLE);
            statement.setString(2, column);
            try (ResultSet result = statement.executeQuery()) {
                result.next();
                return result.getInt(1) > 0;
            }
        } catch (SQLException error) {
            throw new IllegalStateException(error);
        }
    }

    private static SchemaApp rename(SchemaApp draft, String displayName) {
        return new SchemaApp(
                draft.id(), draft.code(), displayName, draft.description(), draft.icon(), draft.status(),
                draft.tables(), draft.forms(), draft.permissions(), draft.ext(),
                draft.createdBy(), draft.createdAt(), draft.updatedBy(), draft.updatedAt(),
                draft.deleted(), draft.schemaVersion());
    }

    private static SchemaApp app(int schemaVersion, List<SchemaField> fields) {
        SchemaTable table = new SchemaTable(
                "t1", APP_ID, TableOwnership.APPLICATION, false,
                StorageMode.PHYSICAL, List.of(), null,
                "users", "用户", null, null, null, null, 0,
                TableKind.MAIN, MetadataStatus.PUBLISHED, false, null, List.of(), null,
                SortDirection.ASC, TableOptions.defaults(), fields,
                List.of(), List.<RelationDef>of(), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        return new SchemaApp(
                APP_ID, "demo", "演示应用", null, null, MetadataStatus.DRAFT,
                List.of(table), List.of(), List.of(), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, schemaVersion);
    }

    private static SchemaField titleField() {
        return field("f-1", "title");
    }

    private static SchemaField summaryField() {
        return field("f-2", "summary");
    }

    private static SchemaField ownerField() {
        return field("f-3", "owner");
    }

    private static SchemaField field(String id, String code) {
        return new SchemaField(
                id, APP_ID, "t1", code, code, null,
                FieldLogicalType.TEXT_SHORT,
                new FieldConfig.TextShortConfig(255, 0, null, null, false),
                FieldConstraints.defaults(), FieldUiHint.empty(),
                MetadataStatus.PUBLISHED, false, false, 0, null, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }
}

package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.approval.ApprovalTask;
import io.github.ayongbox.daos.core.attachment.RecordAttachment;
import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditEvent;
import io.github.ayongbox.daos.core.audit.AuditOutcome;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.file.FileObject;
import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.FieldLogicalType;
import io.github.ayongbox.daos.core.metadata.common.MetadataStatus;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.core.metadata.identity.Account;
import io.github.ayongbox.daos.core.metadata.identity.MemberStatus;
import io.github.ayongbox.daos.core.metadata.identity.OrgDepartment;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.identity.RoleBinding;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.identity.RoleScope;
import io.github.ayongbox.daos.core.migration.MigrationRecord;
import io.github.ayongbox.daos.core.migration.MigrationStatus;
import io.github.ayongbox.daos.core.pipeline.Dialect;
import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.core.spi.ReleaseTaskStore;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAccountStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcApprovalStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAttachmentStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAuditStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcFileStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcIdentityStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcMetadataStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcMigrationStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcReleaseTaskStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcSessionStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcSnapshotStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcStoreSchema;
import io.github.ayongbox.daos.runtime.store.jdbc.JsonCodec;

import io.github.ayongbox.daos.web.config.PersistenceConfiguration;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 持久化仓储回归：每个用例写入后重新创建 Store 实例，模拟进程重启后读取。
 */
class JdbcStorePersistenceTest {

    private static final String TENANT = "t1";
    private static final String TIMESTAMP = "2026-01-01T00:00:00Z";

    private JdbcTemplate jdbc;
    private JsonCodec codec;

    @BeforeEach
    void setUp() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:daos_persistence_"
                + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
        new JdbcStoreSchema(dataSource, Dialect.H2);
        jdbc = new JdbcTemplate(dataSource);
        codec = new JsonCodec();
    }

    @Test
    void metadataDraftSurvivesNewStoreInstance() {
        JdbcMetadataStore store = new JdbcMetadataStore(jdbc, codec);
        store.saveDraft(app("app-b", "beta", "Beta"));
        store.saveDraft(app("app-a", "alpha", "Alpha"));
        store.saveDraft(app("app-c", "gamma", "Gamma", true));

        JdbcMetadataStore restarted = new JdbcMetadataStore(jdbc, codec);

        assertEquals("app-a", restarted.findDraft("app-a").orElseThrow().id());
        assertEquals(List.of("alpha", "beta"),
                restarted.findAllDrafts().stream().map(SchemaApp::code).toList());
        assertTrue(restarted.findDraft("app-c").isEmpty());
        assertEquals("app-c", restarted.findAllByCodeIncludingDeleted("gamma").get(0).id());
    }

    @Test
    void snapshotAppendAndActivateSurviveRestart() {
        JdbcSnapshotStore store = new JdbcSnapshotStore(jdbc, codec);
        SchemaApp app = app("app-1", "demo", "Demo");
        store.append(snapshot("s1", 1L, app));
        store.append(snapshot("s2", 2L, app));
        store.activate("app-1", "s2");

        JdbcSnapshotStore restarted = new JdbcSnapshotStore(jdbc, codec);

        assertEquals(2L, restarted.latestReleaseVersion("app-1"));
        assertEquals("s2", restarted.findActive("app-1").orElseThrow().snapshotId());
        assertEquals("Demo", restarted.findById("s1").orElseThrow().app().displayName());
    }

    @Test
    void snapshotRejectsDuplicateIdAndVersion() {
        JdbcSnapshotStore store = new JdbcSnapshotStore(jdbc, codec);
        SchemaApp app = app("app-1", "demo", "Demo");
        store.append(snapshot("s1", 1L, app));

        assertThrows(IllegalStateException.class, () -> store.append(snapshot("s1", 2L, app)));
        assertThrows(IllegalStateException.class, () -> store.append(snapshot("s2", 1L, app)));
        assertEquals(1L, store.latestReleaseVersion("app-1"));
    }

    @Test
    void migrationLedgerRoundTrips() {
        JdbcMigrationStore store = new JdbcMigrationStore(jdbc, codec);
        MigrationRecord record = new MigrationRecord(
                "m1", "app-1", null, 0L, "s1", 1L,
                MigrationStatus.APPLIED, 2, "tester", TIMESTAMP, TIMESTAMP, null);
        store.append(record);
        store.update(record.withStatus(MigrationStatus.FAILED, "2026-01-02T00:00:00Z", "boom"));

        JdbcMigrationStore restarted = new JdbcMigrationStore(jdbc, codec);

        MigrationRecord loaded = restarted.findById("m1").orElseThrow();
        assertEquals(MigrationStatus.FAILED, loaded.status());
        assertEquals("boom", loaded.error());
        assertEquals(List.of("m1"), restarted.listByApp("app-1").stream()
                .map(MigrationRecord::id).toList());
        assertThrows(IllegalStateException.class, () -> restarted.append(record));
    }

    @Test
    void releaseTaskRoundTripsFrozenContextAndProgress() {
        JdbcReleaseTaskStore store = new JdbcReleaseTaskStore(jdbc, codec);
        SchemaApp app = app("app-1", "demo", "Demo");
        MigrationPlan plan = new MigrationPlan(
                "app-1", "s0", 0L, "s1", 1L,
                List.of(new MigrationPlan.MigrationStep(
                        MigrationPlan.Operation.CREATE_TABLE, "users", "users",
                        "CREATE TABLE users (id VARCHAR(64))", "DROP TABLE users")));
        ReleaseTask task = new ReleaseTask(
                "release-1", "app-1", app, plan, "draft-hash", "s0", 1L,
                ReleaseTask.Status.RUNNING, ReleaseTask.Phase.MIGRATE, 1, 1,
                "第一版", "tester", null, false, ReleaseTask.RecoveryStatus.NOT_APPLICABLE,
                null, null, null, null, TIMESTAMP, TIMESTAMP, null,
                List.of(new ReleaseTask.Acknowledgement(
                        "tester", TIMESTAMP, "DROP_TABLE", "确认删除表")),
                List.of(new ReleaseTask.Event(
                        TIMESTAMP, ReleaseTask.EventLevel.INFO, ReleaseTask.Phase.MIGRATE,
                        "第一条 SQL 执行成功", 1)));
        store.append(task);
        store.update(task.withTerminal(
                ReleaseTask.Status.FAILED, ReleaseTask.RecoveryStatus.CLEAN,
                "boom", null, null, null, "2026-01-02T00:00:00Z",
                new ReleaseTask.Event(
                        "2026-01-02T00:00:00Z", ReleaseTask.EventLevel.ERROR,
                        ReleaseTask.Phase.MIGRATE, "发布失败", 1)));

        JdbcReleaseTaskStore restarted = new JdbcReleaseTaskStore(jdbc, codec);

        ReleaseTask loaded = restarted.findById("release-1").orElseThrow();
        assertEquals(ReleaseTask.Status.FAILED, loaded.status());
        assertEquals(ReleaseTask.RecoveryStatus.CLEAN, loaded.recoveryStatus());
        assertEquals("Demo", loaded.draft().displayName());
        assertEquals("CREATE TABLE users (id VARCHAR(64))", loaded.plan().steps().get(0).forwardSql());
        assertEquals("DROP_TABLE", loaded.acknowledgements().get(0).code());
        assertEquals(2, loaded.events().size());
        assertEquals("release-1", restarted.findLatest("app-1").orElseThrow().taskId());
        assertTrue(restarted.listRunning().isEmpty());
        assertThrows(IllegalStateException.class, () -> restarted.append(task));
    }

    @Test
    void releaseRecoveryInitializesSchemaBeforeFirstQuery() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:daos_release_startup_"
                + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
        try (AnnotationConfigApplicationContext context = new AnnotationConfigApplicationContext()) {
            context.registerBean("releaseRecoveryProbe", Object.class, () -> {
                assertTrue(context.getBean(ReleaseTaskStore.class).listRunning().isEmpty());
                return new Object();
            });
            context.registerBean(DataSource.class, () -> dataSource);
            context.registerBean(H2Dialect.class, H2Dialect::new);
            context.register(PersistenceConfiguration.class);

            context.refresh();
        }
    }

    @Test
    void identityAndAccountPersist() {
        JdbcIdentityStore store = new JdbcIdentityStore(jdbc, codec);
        OrgMember member = new OrgMember(
                "m-1", TENANT, "alice", "Alice", null, null, null,
                MemberStatus.ACTIVE, Map.of(), "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        OrgDepartment department = new OrgDepartment(
                "d-1", TENANT, null, "rd", "研发", null, 0, true, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        RoleDefinition role = new RoleDefinition(
                "r-1", TENANT, null, "owner", "Owner", RoleScope.PLATFORM, null, true, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        RoleBinding binding = new RoleBinding(
                "b-1", TENANT, "r-1", "m-1", Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        store.saveMember(member);
        store.saveDepartment(department);
        store.saveRole(role);
        store.saveBinding(binding);

        JdbcIdentityStore restartedIdentity = new JdbcIdentityStore(jdbc, codec);
        assertEquals("Alice", restartedIdentity.findMember(TENANT, "m-1").orElseThrow().displayName());
        assertEquals(1, restartedIdentity.findMembers(TENANT).size());
        assertEquals("研发", restartedIdentity.findDepartments(TENANT).get(0).name());
        assertEquals("owner", restartedIdentity.findRoles(TENANT).get(0).code());
        assertEquals(1, restartedIdentity.findBindings(TENANT, "m-1").size());

        JdbcAccountStore accounts = new JdbcAccountStore(jdbc, codec);
        accounts.save(new Account("acc-1", TENANT, "alice", "Alice", "hash", "m-1", true));

        JdbcAccountStore restartedAccounts = new JdbcAccountStore(jdbc, codec);
        assertEquals("acc-1", restartedAccounts.findByUsername(TENANT, "alice").orElseThrow().id());
        assertEquals("alice", restartedAccounts.findById(TENANT, "acc-1").orElseThrow().username());
        assertThrows(IllegalStateException.class,
                () -> restartedAccounts.save(
                        new Account("acc-2", TENANT, "alice", "Alice2", "hash", "m-2", true)));
    }

    @Test
    void sessionPersistsByTokenHash() {
        JdbcSessionStore store = new JdbcSessionStore(jdbc, codec);
        store.save(new Session(
                "sess-1", TENANT, "acc-1", "alice", "m-1", "hash-1",
                Instant.parse(TIMESTAMP), Instant.parse("2026-01-02T00:00:00Z"),
                "127.0.0.1", "junit"));

        JdbcSessionStore restarted = new JdbcSessionStore(jdbc, codec);
        assertEquals("sess-1", restarted.findByTokenHash("hash-1").orElseThrow().sessionId());

        restarted.delete("sess-1");
        assertTrue(restarted.findByTokenHash("hash-1").isEmpty());
    }

    @Test
    void auditReturnsRecentByTenant() {
        JdbcAuditStore store = new JdbcAuditStore(jdbc, codec);
        store.append(event("e1", TENANT, "2026-01-01T00:00:00Z", Map.of("rows", 1)));
        store.append(event("e2", TENANT, "2026-01-01T01:00:00Z", Map.of("rows", 2)));
        store.append(event("e3", "t2", "2026-01-01T02:00:00Z", Map.of()));

        JdbcAuditStore restarted = new JdbcAuditStore(jdbc, codec);

        List<AuditEvent> recent = restarted.recent(TENANT, 1);
        assertEquals(1, recent.size());
        assertEquals("e2", recent.get(0).id());
        assertEquals(2, restarted.recent(TENANT, 10).stream()
                .map(event -> event.detail().get("rows")).findFirst().orElseThrow());
        assertTrue(restarted.recent(TENANT, 0).isEmpty());
    }

    @Test
    void fileMetadataPersistsAndDeletes() {
        JdbcFileStore store = new JdbcFileStore(jdbc, codec);
        store.save(new FileObject(
                "f-1", TENANT, "app-1", "a.txt", "text/plain", 3, "files/a.txt", "abc", "alice", TIMESTAMP));

        JdbcFileStore restarted = new JdbcFileStore(jdbc, codec);
        assertEquals("a.txt", restarted.findById("f-1").orElseThrow().fileName());

        restarted.delete("f-1");
        assertFalse(restarted.findById("f-1").isPresent());
    }

    @Test
    void approvalAggregateSurvivesNewStoreInstance() {
        DataAccessFacade dataAccess = new DataAccessFacade(jdbc.getDataSource());
        JdbcApprovalStore store = new JdbcApprovalStore(dataAccess, codec);
        ApprovalInstance.StartSnapshot start = new ApprovalInstance.StartSnapshot(
                "snapshot-1", 1, "contracts", "status", FieldLogicalType.SELECT,
                "reason", FieldLogicalType.TEXT_LONG, Map.of("id", "record-1", "version", 1));
        ApprovalInstance instance = new ApprovalInstance(
                "approval-1", TENANT, "app-1", "table-1", "record-1", "采购审批", start,
                "m1", "task-1", ApprovalInstance.Status.PENDING, 0, TIMESTAMP, TIMESTAMP, null);
        ApprovalTask task = new ApprovalTask(
                "task-1", instance.id(), TENANT, "app-1", 1, "m2", ApprovalTask.Status.PENDING,
                null, "2026-01-02T00:00:00Z", TIMESTAMP, null);
        ApprovalEvent event = new ApprovalEvent(
                "event-1", instance.id(), TENANT, "app-1", 1, task.id(),
                ApprovalEvent.Type.STARTED, "m1", "m2", "发起", TIMESTAMP);
        store.create(instance, task, event);

        JdbcApprovalStore restarted = new JdbcApprovalStore(dataAccess, codec);

        assertEquals(instance, restarted.findLatestByRecord(
                TENANT, "app-1", "table-1", "record-1").orElseThrow());
        assertEquals(List.of(task), restarted.findTasks(TENANT, instance.id()));
        assertEquals(List.of(event), restarted.findEvents(TENANT, instance.id()));
        assertTrue(restarted.isParticipant(TENANT, instance.id(), "m2"));
        assertEquals(1, restarted.queryTasks(new ApprovalStore.TaskQuery(
                TENANT, "m2", ApprovalStore.TaskBox.TODO, null, null,
                ApprovalStore.DueFilter.ALL, 1, 20, TIMESTAMP)).total());
        assertEquals(new ApprovalStore.TaskSummary(1, 0, 0),
                restarted.summarize(TENANT, "m2", TIMESTAMP));
    }

    @Test
    void attachmentVersionsSurviveNewStoreInstanceAndKeepCasProtection() {
        JdbcAttachmentStore store = new JdbcAttachmentStore(jdbc, codec);
        RecordAttachment created = RecordAttachment.create(
                "attachment-1", TENANT, "app-1", "table-1", "record-1", "file-v1");
        store.insert(created);
        assertTrue(store.compareAndSet(created.appendVersion("file-v2"), 0));

        JdbcAttachmentStore restarted = new JdbcAttachmentStore(jdbc, codec);
        RecordAttachment loaded = restarted.findById(TENANT, "app-1", created.id()).orElseThrow();

        assertEquals(2, loaded.currentVersion());
        assertEquals(List.of("file-v1", "file-v2"), loaded.versions().stream()
                .map(RecordAttachment.Version::fileId).toList());
        assertEquals(List.of(loaded), restarted.listByRecord(TENANT, "app-1", "table-1", "record-1"));
        assertFalse(restarted.compareAndSet(loaded.appendVersion("file-v3"), 0));
        assertEquals(2, restarted.findById(TENANT, "app-1", created.id()).orElseThrow().currentVersion());
    }

    private static SchemaApp app(String id, String code, String displayName) {
        return app(id, code, displayName, false);
    }

    private static SchemaApp app(String id, String code, String displayName, boolean deleted) {
        return new SchemaApp(
                id, code, displayName, null, null, MetadataStatus.DRAFT,
                List.of(), List.of(), List.of(), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, deleted, 1);
    }

    private static SchemaSnapshot snapshot(String id, long releaseVersion, SchemaApp app) {
        return new SchemaSnapshot(
                id, app.id(), app.code(), releaseVersion, app.schemaVersion(),
                "a".repeat(64), "tester", TIMESTAMP, null, app);
    }

    private static AuditEvent event(
            String id, String tenantId, String occurredAt, Map<String, Object> detail) {
        return new AuditEvent(
                id, tenantId, "app-1", "acc-1", AuditAction.READ, ResourceType.APP,
                "app-1", AuditOutcome.SUCCESS, "ok", "127.0.0.1", "junit", "trace",
                Instant.parse(occurredAt), detail);
    }
}

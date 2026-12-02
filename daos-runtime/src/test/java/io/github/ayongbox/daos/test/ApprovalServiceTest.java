package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.approval.ApprovalTask;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.ir.SqlStatement;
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
import io.github.ayongbox.daos.core.metadata.identity.MemberStatus;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.permission.PermissionSubject;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.metadata.table.RelationDef;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.table.TableOptions;
import io.github.ayongbox.daos.core.pipeline.Dialect;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.approval.ApprovalConflictException;
import io.github.ayongbox.daos.runtime.approval.ApprovalRecordWriter;
import io.github.ayongbox.daos.runtime.approval.ApprovalService;
import io.github.ayongbox.daos.runtime.approval.ApprovalTaskQueryService;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.engine.PublishService;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.identity.PermissionContextFactory;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcApprovalStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcStoreSchema;
import io.github.ayongbox.daos.runtime.store.jdbc.JsonCodec;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ApprovalServiceTest {

    private Fixture fixture;

    @BeforeEach
    void setUp() {
        fixture = new Fixture();
    }

    @Test
    void startAndApproveWriteOnlyApprovalFieldsAndCreateDoneTask() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);

        assertEquals(ApprovalInstance.Status.PENDING, started.instance().status());
        assertEquals(1, started.recordVersion());
        assertTrue(started.capabilities().withdraw());
        assertEquals("PENDING", fixture.row("r1").get("approval_status"));
        assertEquals("合同-r1", fixture.row("r1").get("title"));
        assertEquals(1, fixture.tasks.query(fixture.session("m2"), ApprovalStore.TaskBox.TODO,
                null, null, ApprovalStore.DueFilter.ALL, 1, 20).total());

        ApprovalService.Detail approved = fixture.service.approve(fixture.session("m2"), Fixture.APP_ID,
                started.instance().id(), command(0, 1L, "ok", null));

        assertEquals(ApprovalInstance.Status.APPROVED, approved.instance().status());
        assertNull(approved.currentTask());
        assertEquals(2, approved.events().size());
        assertEquals("APPROVED", fixture.row("r1").get("approval_status"));
        assertEquals(2L, ((Number) fixture.row("r1").get("version")).longValue());
        assertEquals(1, fixture.tasks.query(fixture.session("m2"), ApprovalStore.TaskBox.DONE,
                null, null, ApprovalStore.DueFilter.ALL, 1, 20).total());
        assertThrows(ApprovalConflictException.class, () -> fixture.service.approve(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, 1L, "again", null)));
        assertEquals(2, fixture.store.findEvents(Fixture.TENANT, started.instance().id()).size());
    }

    @Test
    void rejectRequiresReasonAndRejectedRecordCanStartAgain() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        assertThrows(IllegalArgumentException.class, () -> fixture.service.reject(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, 1L, " ", null)));

        ApprovalService.Detail rejected = fixture.service.reject(fixture.session("m2"), Fixture.APP_ID,
                started.instance().id(), command(0, 1L, "资料不完整", null));
        assertEquals(ApprovalInstance.Status.REJECTED, rejected.instance().status());
        assertEquals("资料不完整", fixture.row("r1").get("reject_reason"));

        ApprovalService.Detail restarted = fixture.start("r1", "m3", 2);
        assertEquals(ApprovalInstance.Status.PENDING, restarted.instance().status());
        assertNull(fixture.row("r1").get("reject_reason"));
        assertEquals(1, fixture.store.findEvents(Fixture.TENANT, restarted.instance().id()).size());
    }

    @Test
    void transferMovesTodoAndOriginalTaskBelongsToDone() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        ApprovalService.Detail transferred = fixture.service.transfer(fixture.session("m2"), Fixture.APP_ID,
                started.instance().id(), command(0, null, "请接手", "m3"));

        assertEquals(ApprovalInstance.Status.PENDING, transferred.instance().status());
        assertEquals(1, transferred.instance().version());
        assertEquals("m3", transferred.currentTask().assigneeId());
        List<ApprovalTask> tasks = fixture.store.findTasks(Fixture.TENANT, started.instance().id());
        assertEquals(ApprovalTask.Status.TRANSFERRED, tasks.get(0).status());
        assertEquals("m2", tasks.get(0).actualOperatorId());
        assertEquals(ApprovalTask.Status.PENDING, tasks.get(1).status());
        assertEquals(0, fixture.tasks.query(fixture.session("m2"), ApprovalStore.TaskBox.TODO,
                null, null, ApprovalStore.DueFilter.ALL, 1, 20).total());
        assertEquals(1, fixture.tasks.query(fixture.session("m2"), ApprovalStore.TaskBox.DONE,
                null, null, ApprovalStore.DueFilter.ALL, 1, 20).total());
        assertEquals(1, fixture.tasks.query(fixture.session("m3"), ApprovalStore.TaskBox.TODO,
                null, null, ApprovalStore.DueFilter.ALL, 1, 20).total());
    }

    @Test
    void addSignIsPostSignAndCompletesOnlyAfterTargetApproves() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        ApprovalService.Detail added = fixture.service.addSign(fixture.session("m2"), Fixture.APP_ID,
                started.instance().id(), command(0, null, "后加签", "m3"));

        assertEquals(ApprovalInstance.Status.PENDING, added.instance().status());
        assertEquals(ApprovalTask.Status.ADD_SIGNED,
                fixture.store.findTasks(Fixture.TENANT, started.instance().id()).get(0).status());
        assertEquals("m3", added.currentTask().assigneeId());
        assertEquals("PENDING", fixture.row("r1").get("approval_status"));

        ApprovalService.Detail approved = fixture.service.approve(fixture.session("m3"), Fixture.APP_ID,
                started.instance().id(), command(1, 1L, "同意", null));
        assertEquals(ApprovalInstance.Status.APPROVED, approved.instance().status());
        assertEquals(3, approved.events().size());
        assertEquals(0, fixture.store.findTasks(Fixture.TENANT, started.instance().id()).stream()
                .filter(task -> task.status() == ApprovalTask.Status.PENDING).count());
    }

    @Test
    void withdrawCancelsTaskWithoutCreatingDoneItem() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        assertThrows(AccessDeniedException.class, () -> fixture.service.withdraw(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, 1L, "no", null)));

        ApprovalService.Detail withdrawn = fixture.service.withdraw(fixture.session("m1"), Fixture.APP_ID,
                started.instance().id(), command(0, 1L, "撤回", null));
        assertEquals(ApprovalInstance.Status.WITHDRAWN, withdrawn.instance().status());
        assertEquals("DRAFT", fixture.row("r1").get("approval_status"));
        ApprovalTask task = fixture.store.findTasks(Fixture.TENANT, started.instance().id()).get(0);
        assertEquals(ApprovalTask.Status.CANCELLED, task.status());
        assertNull(task.actualOperatorId());
        assertEquals(0, fixture.tasks.query(fixture.session("m2"), ApprovalStore.TaskBox.DONE,
                null, null, ApprovalStore.DueFilter.ALL, 1, 20).total());
    }

    @Test
    void permissionsParticipantsAndTargetMembershipAreEnforced() {
        fixture.record("r1", "DRAFT");
        assertThrows(AccessDeniedException.class,
                () -> fixture.service.start(fixture.session("m4"), Fixture.APP_ID, start("r1", "m2", 0)));
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        assertThrows(AccessDeniedException.class,
                () -> fixture.service.detail(fixture.session("m3"), Fixture.APP_ID, started.instance().id()));
        assertThrows(AccessDeniedException.class, () -> fixture.service.approve(fixture.session("m1"),
                Fixture.APP_ID, started.instance().id(), command(0, 1L, "not assignee", null)));
        assertThrows(IllegalArgumentException.class, () -> fixture.service.transfer(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, null, "inactive", "m5")));
        assertThrows(IllegalArgumentException.class, () -> fixture.service.transfer(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, null, "other tenant", "other-member")));
        assertThrows(AccessDeniedException.class, () -> fixture.service.transfer(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, null, "no flow", "m4")));
    }

    @Test
    void staleRecordOrInstanceVersionDoesNotAppendEvents() {
        fixture.record("r1", "DRAFT");
        assertThrows(ApprovalConflictException.class,
                () -> fixture.start("r1", "m2", 9));
        assertEquals(0, fixture.count("daos_approval_instance"));
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        assertThrows(ApprovalConflictException.class, () -> fixture.service.approve(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(9, 1L, "bad instance", null)));
        assertThrows(ApprovalConflictException.class, () -> fixture.service.approve(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, 9L, "bad record", null)));
        assertEquals(1, fixture.store.findEvents(Fixture.TENANT, started.instance().id()).size());
        assertEquals("PENDING", fixture.row("r1").get("approval_status"));
    }

    @Test
    void activeInstanceAndSingleTaskConstraintsRejectConflictingWrites() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        assertThrows(ApprovalConflictException.class,
                () -> fixture.start("r1", "m3", 1));
        ApprovalService.Detail transferred = fixture.service.transfer(fixture.session("m2"), Fixture.APP_ID,
                started.instance().id(), command(0, null, "first", "m3"));
        int events = transferred.events().size();
        assertThrows(ApprovalConflictException.class, () -> fixture.service.transfer(fixture.session("m3"),
                Fixture.APP_ID, started.instance().id(), command(0, null, "replay", "m1")));
        assertEquals(events, fixture.store.findEvents(Fixture.TENANT, started.instance().id()).size());
    }

    @Test
    void eventFailureRollsBackRecordInstanceAndCurrentTask() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        fixture.dataAccess.update(SqlStatement.of("DROP TABLE daos_approval_event"));

        assertThrows(RuntimeException.class, () -> fixture.service.approve(fixture.session("m2"),
                Fixture.APP_ID, started.instance().id(), command(0, 1L, "rollback", null)));

        assertEquals("PENDING", fixture.row("r1").get("approval_status"));
        assertEquals(1L, ((Number) fixture.row("r1").get("version")).longValue());
        ApprovalInstance instance = fixture.store.findInstance(Fixture.TENANT, started.instance().id()).orElseThrow();
        assertEquals(0, instance.version());
        assertEquals(ApprovalInstance.Status.PENDING, instance.status());
        assertEquals(ApprovalTask.Status.PENDING,
                fixture.store.findTask(Fixture.TENANT, started.currentTask().id()).orElseThrow().status());
    }

    @Test
    void jdbcStoreRecoversCompleteAggregateAfterRestart() {
        fixture.record("r1", "DRAFT");
        ApprovalService.Detail started = fixture.start("r1", "m2", 0);
        fixture.service.transfer(fixture.session("m2"), Fixture.APP_ID, started.instance().id(),
                command(0, null, "handoff", "m3"));

        JdbcApprovalStore restarted = new JdbcApprovalStore(fixture.dataAccess, new JsonCodec());
        ApprovalInstance instance = restarted.findInstance(Fixture.TENANT, started.instance().id()).orElseThrow();
        assertEquals(1, instance.version());
        assertEquals("合同-r1", instance.title());
        assertEquals(2, restarted.findTasks(Fixture.TENANT, instance.id()).size());
        assertEquals(2, restarted.findEvents(Fixture.TENANT, instance.id()).size());
        assertTrue(restarted.isParticipant(Fixture.TENANT, instance.id(), "m2"));
        assertEquals(1, restarted.queryTasks(new ApprovalStore.TaskQuery(Fixture.TENANT, "m3",
                ApprovalStore.TaskBox.TODO, null, null, ApprovalStore.DueFilter.ALL,
                1, 20, Instant.now().toString())).total());
    }

    private static ApprovalService.StartCommand start(String recordId, String assignee, long version) {
        return new ApprovalService.StartCommand(Fixture.TABLE_ID, recordId, null, assignee, null, version);
    }

    private static ApprovalService.ActionCommand command(
            long instanceVersion, Long recordVersion, String comment, String target) {
        return new ApprovalService.ActionCommand(instanceVersion, recordVersion, comment, target, null);
    }

    static final class Fixture {
        static final String TENANT = "t1";
        static final String APP_ID = "app-1";
        static final String APP_CODE = "demo";
        static final String TABLE_ID = "table-1";
        static final String TIMESTAMP = "2026-01-01T00:00:00Z";

        final DataAccessFacade dataAccess;
        final JdbcApprovalStore store;
        final ApprovalService service;
        final ApprovalTaskQueryService tasks;
        final MetadataStore metadataStore = new InMemoryMetadataStore();
        final SnapshotStore snapshotStore = new InMemorySnapshotStore();
        final InMemoryIdentityStore identityStore;

        Fixture() {
            JdbcDataSource dataSource = new JdbcDataSource();
            dataSource.setURL("jdbc:h2:mem:daos_approval_"
                    + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
            new JdbcStoreSchema(dataSource, Dialect.H2);
            dataAccess = new DataAccessFacade(dataSource);
            dataAccess.update(SqlStatement.of("CREATE TABLE \"app_demo_contracts\" ("
                    + "\"id\" varchar(64) PRIMARY KEY, \"tenant_id\" varchar(64) NOT NULL, "
                    + "\"created_by\" varchar(64), \"created_at\" timestamp, "
                    + "\"updated_by\" varchar(64), \"updated_at\" timestamp, "
                    + "\"version\" bigint NOT NULL DEFAULT 0, \"deleted\" boolean NOT NULL DEFAULT FALSE, "
                    + "\"title\" varchar(255), \"owner\" varchar(64), "
                    + "\"approval_status\" varchar(32), \"reject_reason\" varchar(2000))"));
            metadataStore.saveDraft(app());
            new PublishService(metadataStore, snapshotStore).publish(APP_ID, "tester");
            identityStore = new InMemoryIdentityStore(null, List.of(
                    member("m1", TENANT, MemberStatus.ACTIVE), member("m2", TENANT, MemberStatus.ACTIVE),
                    member("m3", TENANT, MemberStatus.ACTIVE), member("m4", TENANT, MemberStatus.ACTIVE),
                    member("m5", TENANT, MemberStatus.DISABLED),
                    member("other-member", "t2", MemberStatus.ACTIVE)), List.of(), List.of());
            PermissionContextFactory contextFactory = new PermissionContextFactory(identityStore);
            SessionPermissionService permissions = new SessionPermissionService(
                    snapshotStore, metadataStore, contextFactory);
            DataQueryService query = new DataQueryService(
                    snapshotStore, dataAccess, new H2Dialect(), AuditLog.noop());
            store = new JdbcApprovalStore(dataAccess, new JsonCodec());
            ApprovalRecordWriter writer = new ApprovalRecordWriter(snapshotStore, dataAccess, new H2Dialect());
            service = new ApprovalService(store, writer, query, permissions, contextFactory, identityStore,
                    snapshotStore, new AppService(metadataStore, identityStore, snapshotStore, Clock.systemUTC()),
                    dataAccess);
            tasks = new ApprovalTaskQueryService(store);
        }

        void record(String id, String status) {
            dataAccess.update(new SqlStatement("INSERT INTO \"app_demo_contracts\" "
                    + "(\"id\", \"tenant_id\", \"version\", \"deleted\", \"title\", \"owner\", "
                    + "\"approval_status\") VALUES (?, ?, 0, FALSE, ?, 'm1', ?)",
                    List.of(id, TENANT, "合同-" + id, status)));
        }

        ApprovalService.Detail start(String recordId, String assignee, long version) {
            return service.start(session("m1"), APP_ID, ApprovalServiceTest.start(recordId, assignee, version));
        }

        Session session(String memberId) {
            String tenant = memberId.equals("other-member") ? "t2" : TENANT;
            Instant now = Instant.now();
            return new Session("session-" + memberId, tenant, "account-" + memberId, memberId,
                    memberId, "hash-" + memberId, now, now.plusSeconds(3600), null, null);
        }

        Map<String, Object> row(String id) {
            return dataAccess.query(new SqlStatement("SELECT * FROM \"app_demo_contracts\" WHERE \"id\" = ?",
                    List.of(id))).get(0);
        }

        long count(String table) {
            Object value = dataAccess.query(SqlStatement.of("SELECT COUNT(*) AS \"total\" FROM " + table))
                    .get(0).get("total");
            return ((Number) value).longValue();
        }

        private static OrgMember member(String id, String tenant, MemberStatus status) {
            return new OrgMember(id, tenant, id, id, null, null, null, status, Map.of(),
                    "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        }

        private static SchemaApp app() {
            List<SchemaField> fields = List.of(field("f-title", "title"), field("f-owner", "owner"),
                    field("f-status", "approval_status"), field("f-reason", "reject_reason"));
            SchemaTable table = new SchemaTable(TABLE_ID, APP_ID, TableOwnership.APPLICATION, false,
                    StorageMode.PHYSICAL, List.of(), null, "contracts", "合同", null, null, null, null, 0,
                    TableKind.MAIN, MetadataStatus.PUBLISHED, false, "f-title", List.of(), null,
                    SortDirection.ASC, TableOptions.defaults(), fields, List.of(), List.<RelationDef>of(), Map.of(),
                    "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
            List<SchemaPermission> permissions = new ArrayList<>();
            permissions.add(permission("table-read", SubjectType.PUBLIC, null, ResourceType.TABLE,
                    ActionType.READ));
            permissions.add(permission("m1-flow", SubjectType.USER, "m1", ResourceType.FLOW,
                    ActionType.START, ActionType.VIEW, ActionType.WITHDRAW, ActionType.APPROVE,
                    ActionType.REJECT, ActionType.TRANSFER, ActionType.ADD_SIGN));
            for (String member : List.of("m2", "m3")) {
                permissions.add(permission(member + "-flow", SubjectType.USER, member, ResourceType.FLOW,
                        ActionType.VIEW, ActionType.APPROVE, ActionType.REJECT,
                        ActionType.TRANSFER, ActionType.ADD_SIGN));
            }
            return new SchemaApp(APP_ID, APP_CODE, "审批测试", null, null, MetadataStatus.DRAFT,
                    List.of(table), List.of(), List.of(), List.of(), permissions, Map.of(),
                    "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        }

        private static SchemaPermission permission(
                String code, SubjectType subjectType, String subjectId, ResourceType type,
                ActionType... actions) {
            return new SchemaPermission("p-" + code, APP_ID, code, code, null,
                    new PermissionSubject(subjectType, subjectId, true),
                    new ResourceRef(type, APP_CODE, type == ResourceType.TABLE ? "contracts" : null, List.of()),
                    List.of(actions), EffectType.ALLOW, null, null, null,
                    100, true, null, null, false, Map.of(),
                    "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        }

        private static SchemaField field(String id, String code) {
            return new SchemaField(id, APP_ID, TABLE_ID, code, code, null, FieldLogicalType.TEXT_SHORT,
                    new FieldConfig.TextShortConfig(code.equals("reject_reason") ? 2000 : 255,
                            0, null, null, false),
                    new FieldConstraints(false, false, false, false, true, true,
                            false, false, true, null, null, false, null),
                    FieldUiHint.empty(), MetadataStatus.PUBLISHED, false, "f-title".equals(id), 0, null, Map.of(),
                    "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        }
    }
}

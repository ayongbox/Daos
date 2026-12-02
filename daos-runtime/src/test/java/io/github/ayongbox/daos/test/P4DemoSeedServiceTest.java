package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.ir.QueryRequest;
import io.github.ayongbox.daos.core.ir.SqlStatement;
import io.github.ayongbox.daos.core.metadata.identity.MemberStatus;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.pipeline.Dialect;
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.demo.P4DemoSeedService;
import io.github.ayongbox.daos.runtime.approval.ApprovalRecordWriter;
import io.github.ayongbox.daos.runtime.approval.ApprovalService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.businessdomain.InMemoryBusinessDomainStore;
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.engine.ddl.DefaultMigrationCompiler;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.exec.DataWriteService;
import io.github.ayongbox.daos.runtime.file.FileDownloadTokens;
import io.github.ayongbox.daos.runtime.file.FileService;
import io.github.ayongbox.daos.runtime.file.LocalObjectStorageService;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.identity.PermissionContextFactory;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.runtime.store.InMemoryFileStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMigrationStore;
import io.github.ayongbox.daos.runtime.store.InMemoryReleaseTaskStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcApprovalStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAttachmentStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcStoreSchema;
import io.github.ayongbox.daos.runtime.store.jdbc.JsonCodec;
import io.github.ayongbox.daos.runtime.view.ViewService;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class P4DemoSeedServiceTest {

    private static final String TENANT = "tenant-p4";

    @TempDir
    Path storageRoot;

    private Fixture fixture;

    @BeforeEach
    void setUp() {
        fixture = new Fixture(storageRoot, true);
    }

    @Test
    void seedsRealPublishedDataAndSecondRunDoesNotChangeAnything() throws Exception {
        P4DemoSeedService.SeedResult result = fixture.seed.run(TENANT, "m1");
        String appId = result.appId();

        assertTrue(result.newlyCreated());
        assertFalse(result.alreadyDeleted());
        assertEquals("m2", result.approverMemberId());
        assertEquals(1, fixture.snapshotStore.listByApp(appId).size());
        assertEquals(1, fixture.snapshotStore.findActive(appId).orElseThrow().releaseVersion());

        List<Map<String, Object>> purchases = fixture.rows(appId, P4DemoSeedService.PURCHASE_TABLE_ID);
        List<Map<String, Object>> contracts = fixture.rows(appId, P4DemoSeedService.CONTRACT_TABLE_ID);
        assertEquals(21, purchases.size());
        assertEquals(6, contracts.size());
        Map<String, Long> statuses = purchases.stream().collect(Collectors.groupingBy(
                row -> (String) row.get("approval_status"), Collectors.counting()));
        assertEquals(Map.of("DRAFT", 6L, "PENDING", 6L, "APPROVED", 5L, "REJECTED", 4L), statuses);
        for (int index = 1; index <= 6; index++) {
            int recordIndex = index;
            assertEquals("p4_pr_%03d".formatted(12 + index), contracts.stream()
                    .filter(row -> row.get("id").equals("p4_ct_%03d".formatted(recordIndex)))
                    .findFirst().orElseThrow().get("purchase_request_id"));
        }

        ApprovalService.Detail transferred = fixture.approval(appId, 7);
        assertEquals(List.of(ApprovalEvent.Type.STARTED, ApprovalEvent.Type.TRANSFERRED),
                transferred.events().stream().map(ApprovalEvent::type).toList());
        assertEquals("m1", transferred.currentTask().assigneeId());
        ApprovalService.Detail addSigned = fixture.approval(appId, 8);
        assertEquals(List.of(ApprovalEvent.Type.STARTED, ApprovalEvent.Type.ADD_SIGNED),
                addSigned.events().stream().map(ApprovalEvent::type).toList());
        assertEquals("m1", addSigned.currentTask().assigneeId());
        assertEquals(List.of(ApprovalEvent.Type.STARTED, ApprovalEvent.Type.ADD_SIGNED,
                        ApprovalEvent.Type.APPROVED),
                fixture.approval(appId, 13).events().stream().map(ApprovalEvent::type).toList());
        assertEquals(List.of(ApprovalEvent.Type.STARTED, ApprovalEvent.Type.REJECTED),
                fixture.approval(appId, 18).events().stream().map(ApprovalEvent::type).toList());

        PermissionContext permissions = fixture.permissions(appId, "m1");
        ViewService.BoardGroupPage board = fixture.viewService.boardGroups(
                appId, "purchase_list", ViewService.RuntimeQuery.empty(), permissions);
        assertEquals(4, board.total());
        assertEquals(21, board.groups().stream().mapToLong(ViewService.BoardGroup::recordCount).sum());
        ViewService.ViewPage cards = fixture.viewService.boardCards(
                appId, "purchase_list", "PENDING", new ViewService.RuntimeQuery(
                        null, List.of(), List.of(), 1, 2), permissions);
        assertEquals(6, cards.total());
        assertEquals(2, cards.records().size());

        List<RecordAttachmentService.AttachmentView> attachments = fixture.attachmentService.list(
                appId, P4DemoSeedService.CONTRACT_TABLE_ID, "p4_ct_001", permissions);
        assertEquals(2, attachments.size());
        RecordAttachmentService.AttachmentView pdf = attachments.stream()
                .filter(item -> item.currentVersion() == 2).findFirst().orElseThrow();
        assertEquals(List.of("p4-contract-v1.pdf", "p4-contract-v2.pdf"),
                pdf.versions().stream().map(RecordAttachmentService.VersionView::fileName).toList());
        assertNotEquals(pdf.versions().get(0).sha256(), pdf.versions().get(1).sha256());
        RecordAttachmentService.AttachmentView png = attachments.stream()
                .filter(item -> item.currentVersion() == 1).findFirst().orElseThrow();
        assertEquals("image/png", png.versions().get(0).contentType());
        try (InputStream input = fixture.attachmentService.content(appId, pdf.id(), 1, permissions).input()) {
            assertEquals("%PDF-", new String(input.readNBytes(5), StandardCharsets.US_ASCII));
        }

        Fixture.State before = fixture.state(appId);
        assertEquals(new Fixture.State(1, 15, 18, 27, 2, 3, 21, 6), before);
        P4DemoSeedService.SeedResult repeated = fixture.seed.run(TENANT, "m1");
        assertFalse(repeated.newlyCreated());
        assertEquals(appId, repeated.appId());
        assertEquals(before, fixture.state(appId));
    }

    @Test
    void singleMemberTenantUsesStartupMemberAsApprover() {
        Fixture single = new Fixture(storageRoot.resolve("single"), false);
        P4DemoSeedService.SeedResult result = single.seed.run(TENANT, "m1");

        assertEquals("m1", result.approverMemberId());
        assertEquals("m1", single.approval(result.appId(), 7).currentTask().assigneeId());
        assertEquals(24, single.count("daos_approval_event"));
        assertEquals(new Fixture.State(1, 15, 15, 24, 2, 3, 21, 6), single.state(result.appId()));
    }

    @Test
    void rejectsUnmarkedApplicationWithSameCode() {
        fixture.appService.create(TENANT, "m1", "m1", P4DemoSeedService.APP_CODE,
                "用户已有应用", null, null);

        assertThrows(IllegalStateException.class, () -> fixture.seed.run(TENANT, "m1"));
        assertEquals(0, fixture.count("daos_approval_instance"));
    }

    @Test
    void softDeletedSeedIsNotRecreated() {
        P4DemoSeedService.SeedResult created = fixture.seed.run(TENANT, "m1");
        Fixture.State before = fixture.state(created.appId());
        fixture.appService.delete(created.appId(), "m1");

        P4DemoSeedService.SeedResult result = fixture.seed.run(TENANT, "m1");

        assertTrue(result.alreadyDeleted());
        assertFalse(result.newlyCreated());
        assertEquals(created.appId(), result.appId());
        assertEquals(1, fixture.metadataStore.findAllByCodeIncludingDeleted(P4DemoSeedService.APP_CODE).size());
        assertEquals(before, fixture.state(created.appId()));
    }

    private static final class Fixture {
        private static final Clock CLOCK = Clock.fixed(
                Instant.parse("2026-11-24T00:00:00Z"), ZoneOffset.UTC);

        private final InMemoryMetadataStore metadataStore = new InMemoryMetadataStore();
        private final InMemorySnapshotStore snapshotStore = new InMemorySnapshotStore();
        private final InMemoryBusinessDomainStore domainStore = new InMemoryBusinessDomainStore();
        private final InMemoryIdentityStore identityStore;
        private final DataAccessFacade dataAccess;
        private final DataQueryService queryService;
        private final ViewService viewService;
        private final SessionPermissionService permissionService;
        private final AppService appService;
        private final ApprovalService approvalService;
        private final RecordAttachmentService attachmentService;
        private final P4DemoSeedService seed;

        private Fixture(Path root, boolean twoMembers) {
            JdbcDataSource dataSource = new JdbcDataSource();
            dataSource.setURL("jdbc:h2:mem:p4_seed_" + UUID.randomUUID().toString().replace("-", "")
                    + ";DB_CLOSE_DELAY=-1");
            new JdbcStoreSchema(dataSource, Dialect.H2);
            dataAccess = new DataAccessFacade(dataSource);
            H2Dialect dialect = new H2Dialect();
            identityStore = new InMemoryIdentityStore(null,
                    twoMembers ? List.of(member("m1"), member("m2")) : List.of(member("m1")),
                    List.of(), List.of());
            appService = new AppService(metadataStore, identityStore, snapshotStore, domainStore, CLOCK);
            PermissionContextFactory contextFactory = new PermissionContextFactory(identityStore);
            permissionService = new SessionPermissionService(snapshotStore, metadataStore, contextFactory);
            queryService = new DataQueryService(snapshotStore, dataAccess, dialect, AuditLog.noop());
            viewService = new ViewService(snapshotStore, queryService);
            DataWriteService writeService = new DataWriteService(
                    snapshotStore, dataAccess, dialect, AuditLog.noop());
            SchemaEvolutionService evolutionService = new SchemaEvolutionService(
                    metadataStore, snapshotStore, new InMemoryMigrationStore(),
                    new DefaultMigrationCompiler(), dataAccess, dialect);
            ReleasePreflightService preflightService = new ReleasePreflightService(
                    metadataStore, snapshotStore, appService,
                    new AppHealthService(metadataStore, identityStore, appService), evolutionService);
            ReleaseExecutionService executionService = new ReleaseExecutionService(
                    preflightService, evolutionService, snapshotStore,
                    new InMemoryReleaseTaskStore(), Runnable::run, CLOCK);
            JsonCodec codec = new JsonCodec();
            JdbcApprovalStore approvalStore = new JdbcApprovalStore(dataAccess, codec);
            approvalService = new ApprovalService(
                    approvalStore, new ApprovalRecordWriter(snapshotStore, dataAccess, dialect),
                    queryService, permissionService, contextFactory, identityStore, snapshotStore,
                    appService, dataAccess);
            FileService fileService = new FileService(
                    new LocalObjectStorageService(root), new InMemoryFileStore(),
                    new FileDownloadTokens("0123456789abcdef0123456789abcdef"
                            .getBytes(StandardCharsets.UTF_8), CLOCK, Duration.ofMinutes(5)),
                    1024 * 1024, List.of("*/*"), CLOCK);
            attachmentService = new RecordAttachmentService(
                    new JdbcAttachmentStore(new JdbcTemplate(dataSource), codec), fileService, queryService);
            seed = new P4DemoSeedService(
                    appService, metadataStore, identityStore, snapshotStore, domainStore,
                    preflightService, executionService,
                    writeService, queryService, permissionService, approvalService, attachmentService,
                    dataAccess, dialect, CLOCK, Duration.ofSeconds(5));
        }

        private List<Map<String, Object>> rows(String appId, String tableId) {
            List<String> fields = P4DemoSeedService.PURCHASE_TABLE_ID.equals(tableId)
                    ? List.of("request_no", "title", "amount", "approval_status", "reject_reason", "request_date")
                    : List.of("contract_no", "title", "supplier", "amount", "contract_status",
                            "sign_date", "purchase_request_id");
            return queryService.query(appId, tableId,
                    new QueryRequest(fields, null, List.of(), 1, 100), permissions(appId, "m1"));
        }

        private PermissionContext permissions(String appId, String memberId) {
            return permissionService.resolve(session(memberId), appId);
        }

        private ApprovalService.Detail approval(String appId, int recordIndex) {
            return approvalService.byRecord(session("m1"), appId, P4DemoSeedService.PURCHASE_TABLE_ID,
                    "p4_pr_%03d".formatted(recordIndex)).orElseThrow();
        }

        private Session session(String memberId) {
            Instant now = CLOCK.instant();
            return new Session("session-" + memberId, TENANT, "account-" + memberId, memberId,
                    memberId, "hash", now, now.plusSeconds(3600), null, null);
        }

        private State state(String appId) {
            int attachmentVersions = attachmentService.list(appId, P4DemoSeedService.CONTRACT_TABLE_ID,
                            "p4_ct_001", permissions(appId, "m1")).stream()
                    .mapToInt(attachment -> attachment.versions().size()).sum();
            return new State(snapshotStore.listByApp(appId).size(), count("daos_approval_instance"),
                    count("daos_approval_task"), count("daos_approval_event"),
                    count("daos_record_attachment"), attachmentVersions,
                    rows(appId, P4DemoSeedService.PURCHASE_TABLE_ID).size(),
                    rows(appId, P4DemoSeedService.CONTRACT_TABLE_ID).size());
        }

        private long count(String table) {
            return ((Number) dataAccess.query(SqlStatement.of(
                    "SELECT COUNT(*) AS \"total\" FROM " + table)).get(0).get("total")).longValue();
        }

        private static OrgMember member(String id) {
            String now = CLOCK.instant().toString();
            return new OrgMember(id, TENANT, id, id, null, null, null, MemberStatus.ACTIVE,
                    Map.of(), "test", now, "test", now, false, 1);
        }

        private record State(
                long snapshots, long instances, long tasks, long events,
                long attachments, long attachmentVersions, long purchases, long contracts) {
        }
    }
}

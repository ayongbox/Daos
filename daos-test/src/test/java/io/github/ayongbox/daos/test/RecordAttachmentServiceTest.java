package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.attachment.RecordAttachment;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.file.FileObject;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.ActionType;
import io.github.ayongbox.daos.core.metadata.common.DataScopeType;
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
import io.github.ayongbox.daos.core.metadata.identity.RoleBinding;
import io.github.ayongbox.daos.core.metadata.identity.RoleDefinition;
import io.github.ayongbox.daos.core.metadata.identity.RoleScope;
import io.github.ayongbox.daos.core.metadata.permission.DataScope;
import io.github.ayongbox.daos.core.metadata.permission.PermissionSubject;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.metadata.table.RelationDef;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.metadata.table.TableOptions;
import io.github.ayongbox.daos.core.spi.AttachmentStore;
import io.github.ayongbox.daos.core.spi.FileStore;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService.AttachmentContent;
import io.github.ayongbox.daos.runtime.attachment.RecordAttachmentService.AttachmentView;
import io.github.ayongbox.daos.runtime.engine.PublishService;
import io.github.ayongbox.daos.runtime.engine.dialect.PostgresDialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.exec.WriteConflictException;
import io.github.ayongbox.daos.runtime.file.FileDownloadTokens;
import io.github.ayongbox.daos.runtime.file.FileService;
import io.github.ayongbox.daos.runtime.file.LocalObjectStorageService;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.identity.PermissionContextFactory;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.runtime.store.InMemoryAttachmentStore;
import io.github.ayongbox.daos.runtime.store.InMemoryFileStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAttachmentStore;
import io.github.ayongbox.daos.runtime.store.jdbc.JsonCodec;
import io.github.ayongbox.daos.web.auth.DaosPermissionChecker;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RecordAttachmentServiceTest {

    static final String TENANT = "tenant-1";
    static final String APP = "app-1";
    static final String APP_CODE = "demo";
    static final String TABLE = "table-contracts";
    static final String RECORD = "record-1";
    static final String TIMESTAMP = "2026-01-01T00:00:00Z";

    @TempDir
    Path root;

    private Fixture fixture;

    @BeforeEach
    void setUp() {
        fixture = Fixture.create(root);
        fixture.insertRecord(RECORD, "m-1", TENANT);
    }

    @Test
    void createsV1AppendsV2AndReadsEitherImmutableVersion() throws IOException {
        AttachmentView v1 = upload("v1", "contract-v1.pdf", "application/pdf");
        AttachmentView v2 = addVersion(v1.id(), 1, "v2", "contract-v2.pdf", "application/pdf");

        assertEquals(1, v1.currentVersion());
        assertEquals(0, v1.aggregateVersion());
        assertEquals(2, v2.currentVersion());
        assertEquals(1, v2.aggregateVersion());
        assertEquals(List.of(1, 2), v2.versions().stream()
                .map(RecordAttachmentService.VersionView::version).toList());
        assertEquals("contract-v1.pdf", v2.versions().get(0).fileName());
        assertEquals("contract-v2.pdf", v2.versions().get(1).fileName());
        assertEquals(2, v2.versions().get(0).size());
        assertEquals(2, v2.versions().get(1).size());
        assertEquals("alice", v2.versions().get(1).uploader());
        assertFalse(v2.versions().get(0).sha256().isBlank());
        assertFalse(v2.versions().get(0).fileId().equals(v2.versions().get(1).fileId()));

        AttachmentContent old = fixture.service.content(
                APP, v1.id(), 1, fixture.fullContext());
        java.io.InputStream oldInput = old.input();
        try (oldInput) {
            assertEquals("contract-v1.pdf", old.file().fileName());
            assertArrayEquals("v1".getBytes(StandardCharsets.UTF_8), oldInput.readAllBytes());
        }
        AttachmentContent current = fixture.service.content(
                APP, v1.id(), null, fixture.fullContext());
        java.io.InputStream currentInput = current.input();
        try (currentInput) {
            assertEquals("contract-v2.pdf", current.file().fileName());
            assertArrayEquals("v2".getBytes(StandardCharsets.UTF_8), currentInput.readAllBytes());
        }
        assertEquals(1, fixture.service.list(
                APP, TABLE, RECORD, fixture.fullContext()).size());
    }

    @Test
    void staleCurrentVersionConflictsBeforeUpload() {
        AttachmentView v1 = upload("v1", "contract.pdf", "application/pdf");
        int saved = fixture.fileStore.saved.size();

        assertThrows(WriteConflictException.class,
                () -> addVersion(v1.id(), 2, "v2", "contract-v2.pdf", "application/pdf"));

        assertEquals(saved, fixture.fileStore.saved.size());
        assertEquals(1, fixture.store.findById(TENANT, APP, v1.id()).orElseThrow().currentVersion());
    }

    @Test
    void failedInsertCompensatesUploadedFile() {
        AttachmentStore failing = new AttachmentStore() {
            @Override
            public void insert(RecordAttachment attachment) {
                throw new IllegalStateException("insert failed");
            }

            @Override
            public Optional<RecordAttachment> findById(
                    String tenantId, String appId, String attachmentId) {
                return Optional.empty();
            }

            @Override
            public List<RecordAttachment> listByRecord(
                    String tenantId, String appId, String tableId, String recordId) {
                return List.of();
            }

            @Override
            public boolean compareAndSet(
                    RecordAttachment attachment, long expectedAggregateVersion) {
                return false;
            }
        };
        RecordAttachmentService service = fixture.service(failing);

        assertThrows(IllegalStateException.class, () -> upload(service,
                "v1", "contract.pdf", "application/pdf"));

        assertEquals(1, fixture.fileStore.saved.size());
        String fileId = fixture.fileStore.saved.get(0);
        assertEquals(List.of(fileId), fixture.fileStore.deleted);
        assertTrue(fixture.fileStore.findById(fileId).isEmpty());
        assertFalse(fixture.storage.exists(null, fixture.fileStore.allSaved.get(fileId).storageKey()));
    }

    @Test
    void failedCasCompensatesNewFileAndKeepsCurrentVersion() {
        AttachmentView v1 = upload("v1", "contract.pdf", "application/pdf");
        AttachmentStore losingCas = new AttachmentStore() {
            @Override
            public void insert(RecordAttachment attachment) {
                fixture.store.insert(attachment);
            }

            @Override
            public Optional<RecordAttachment> findById(
                    String tenantId, String appId, String attachmentId) {
                return fixture.store.findById(tenantId, appId, attachmentId);
            }

            @Override
            public List<RecordAttachment> listByRecord(
                    String tenantId, String appId, String tableId, String recordId) {
                return fixture.store.listByRecord(tenantId, appId, tableId, recordId);
            }

            @Override
            public boolean compareAndSet(
                    RecordAttachment attachment, long expectedAggregateVersion) {
                return false;
            }
        };
        RecordAttachmentService service = fixture.service(losingCas);

        assertThrows(WriteConflictException.class, () -> addVersion(service,
                v1.id(), 1, "v2", "contract-v2.pdf", "application/pdf"));

        assertEquals(2, fixture.fileStore.saved.size());
        String newFileId = fixture.fileStore.saved.get(1);
        assertEquals(List.of(newFileId), fixture.fileStore.deleted);
        assertTrue(fixture.fileStore.findById(newFileId).isEmpty());
        assertFalse(fixture.storage.exists(
                null, fixture.fileStore.allSaved.get(newFileId).storageKey()));
        assertEquals(1, fixture.store.findById(TENANT, APP, v1.id()).orElseThrow().currentVersion());
    }

    @Test
    void recordScopeAndTenantIsolationApplyToListAndContent() {
        fixture.insertRecord("record-2", "m-2", TENANT);
        AttachmentView own = upload("own", "own.pdf", "application/pdf");
        AttachmentView other = upload(fixture.service, APP, TABLE, "record-2",
                "other", "other.pdf", "application/pdf", fixture.fullContext());

        assertEquals(1, fixture.service.list(APP, TABLE, RECORD, fixture.selfContext("m-1")).size());
        assertThrows(IllegalArgumentException.class, () -> fixture.service.list(
                APP, TABLE, "record-2", fixture.selfContext("m-1")));
        assertThrows(IllegalArgumentException.class, () -> fixture.service.content(
                APP, other.id(), null, fixture.selfContext("m-1")));
        assertThrows(IllegalArgumentException.class, () -> fixture.service.content(
                APP, own.id(), null, fixture.contextWithoutRead()));

        PermissionContext otherTenant = new PermissionContext(
                "tenant-2", "m-1", List.of(), List.of(), List.of(readPermission(null)));
        assertThrows(IllegalArgumentException.class, () -> fixture.service.content(
                APP, own.id(), null, otherTenant));
    }

    @Test
    void jdbcStoreRestoresAggregateAndRejectsStaleCas() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:attachment_store_"
                + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("""
                CREATE TABLE daos_record_attachment (
                  attachment_id VARCHAR(64) NOT NULL,
                  tenant_id VARCHAR(64) NOT NULL,
                  app_id VARCHAR(64) NOT NULL,
                  table_id VARCHAR(64) NOT NULL,
                  record_id VARCHAR(64) NOT NULL,
                  aggregate_version BIGINT NOT NULL,
                  payload CLOB NOT NULL,
                  PRIMARY KEY (attachment_id)
                )
                """);
        jdbc.execute("CREATE INDEX idx_daos_record_attachment_record "
                + "ON daos_record_attachment (tenant_id, app_id, table_id, record_id)");
        JsonCodec codec = new JsonCodec();
        JdbcAttachmentStore store = new JdbcAttachmentStore(jdbc, codec);
        RecordAttachment original = RecordAttachment.create(
                "attachment-1", TENANT, APP, TABLE, RECORD, "file-1");
        store.insert(original);
        RecordAttachment updated = original.appendVersion("file-2");

        JdbcAttachmentStore restarted = new JdbcAttachmentStore(jdbc, new JsonCodec());
        assertFalse(restarted.compareAndSet(updated, 99));
        assertTrue(restarted.compareAndSet(updated, 0));

        RecordAttachment restored = new JdbcAttachmentStore(jdbc, new JsonCodec())
                .findById(TENANT, APP, original.id()).orElseThrow();
        assertEquals(2, restored.currentVersion());
        assertEquals(1, restored.aggregateVersion());
        assertEquals(List.of("file-1", "file-2"), restored.versions().stream()
                .map(RecordAttachment.Version::fileId).toList());
        assertEquals(1, restarted.listByRecord(TENANT, APP, TABLE, RECORD).size());
        assertTrue(restarted.findById("tenant-2", APP, original.id()).isEmpty());
    }

    private AttachmentView upload(String content, String name, String contentType) {
        return upload(fixture.service, content, name, contentType);
    }

    private static AttachmentView upload(
            RecordAttachmentService service, String content, String name, String contentType) {
        return upload(service, APP, TABLE, RECORD, content, name, contentType,
                new PermissionContext(
                        TENANT, "m-1", List.of(), List.of(), List.of(readPermission(null))));
    }

    private static AttachmentView upload(
            RecordAttachmentService service,
            String appId,
            String tableId,
            String recordId,
            String content,
            String name,
            String contentType,
            PermissionContext context) {
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        return service.upload(
                appId, tableId, recordId, name, contentType, bytes.length,
                new ByteArrayInputStream(bytes), "alice", context);
    }

    private AttachmentView addVersion(
            String attachmentId, int expected, String content, String name, String contentType) {
        return addVersion(fixture.service, attachmentId, expected, content, name, contentType);
    }

    private static AttachmentView addVersion(
            RecordAttachmentService service,
            String attachmentId,
            int expected,
            String content,
            String name,
            String contentType) {
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);
        return service.addVersion(
                APP, attachmentId, expected, name, contentType, bytes.length,
                new ByteArrayInputStream(bytes), "alice",
                new PermissionContext(
                        TENANT, "m-1", List.of(), List.of(), List.of(readPermission(null))));
    }

    static final class Fixture {
        DataQueryService queryService;
        FileService fileService;
        InMemoryAttachmentStore store;
        RecordingFileStore fileStore;
        LocalObjectStorageService storage;
        RecordAttachmentService service;
        SessionPermissionService permissionService;
        AppService appService;
        DataAccessFacade dataAccess;

        static Fixture create(Path root) {
            Fixture fixture = new Fixture();
            JdbcDataSource dataSource = new JdbcDataSource();
            dataSource.setURL("jdbc:h2:mem:attachment_service_"
                    + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
            fixture.dataAccess = new DataAccessFacade(dataSource);
            fixture.dataAccess.update(io.github.ayongbox.daos.core.ir.SqlStatement.of("""
                    CREATE TABLE "app_demo_contracts" (
                      "id" varchar(64) PRIMARY KEY,
                      "tenant_id" varchar(64) NOT NULL,
                      "created_by" varchar(64),
                      "created_at" timestamp,
                      "updated_by" varchar(64),
                      "updated_at" timestamp,
                      "version" bigint NOT NULL DEFAULT 0,
                      "deleted" boolean NOT NULL DEFAULT FALSE,
                      "title" varchar(255),
                      "owner" varchar(64)
                    )
                    """));

            MetadataStore metadataStore = new InMemoryMetadataStore();
            SnapshotStore snapshotStore = new InMemorySnapshotStore();
            metadataStore.saveDraft(app());
            new PublishService(metadataStore, snapshotStore).publish(APP, "tester");

            OrgMember alice = member("m-1", "alice");
            OrgMember bob = member("m-2", "bob");
            RoleDefinition fileRole = new RoleDefinition(
                    "r-file", TENANT, APP, "files", "文件权限", RoleScope.APPLICATION,
                    null, true, Map.of(), "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
            RoleBinding binding = new RoleBinding(
                    "b-file", TENANT, "r-file", "m-1", Map.of(),
                    "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
            InMemoryIdentityStore identityStore = new InMemoryIdentityStore(
                    null, List.of(alice, bob), List.of(fileRole), List.of(binding));
            fixture.permissionService = new SessionPermissionService(
                    snapshotStore, metadataStore, new PermissionContextFactory(identityStore));
            fixture.appService = new AppService(
                    metadataStore, identityStore, snapshotStore, Clock.systemUTC());
            fixture.queryService = new DataQueryService(
                    snapshotStore, fixture.dataAccess, new PostgresDialect());

            Clock clock = Clock.fixed(Instant.parse(TIMESTAMP), ZoneOffset.UTC);
            fixture.storage = new LocalObjectStorageService(root);
            fixture.fileStore = new RecordingFileStore();
            fixture.fileService = new FileService(
                    fixture.storage, fixture.fileStore,
                    new FileDownloadTokens(
                            "0123456789abcdef0123456789abcdef".getBytes(StandardCharsets.UTF_8),
                            clock, Duration.ofMinutes(5)),
                    1024, List.of("*/*"), clock);
            fixture.store = new InMemoryAttachmentStore();
            fixture.service = new RecordAttachmentService(
                    fixture.store, fixture.fileService, fixture.queryService);
            return fixture;
        }

        RecordAttachmentService service(AttachmentStore attachmentStore) {
            return new RecordAttachmentService(attachmentStore, fileService, queryService);
        }

        void insertRecord(String id, String owner, String tenant) {
            dataAccess.update(io.github.ayongbox.daos.core.ir.SqlStatement.of(
                    "INSERT INTO \"app_demo_contracts\" "
                            + "(\"id\", \"tenant_id\", \"deleted\", \"version\", \"title\", \"owner\") "
                            + "VALUES (?, ?, ?, ?, ?, ?)",
                    id, tenant, false, 0, id, owner));
        }

        PermissionContext fullContext() {
            return new PermissionContext(
                    TENANT, "m-1", List.of("r-file"), List.of(),
                    List.of(readPermission(null), filePermission()));
        }

        PermissionContext selfContext(String memberId) {
            DataScope scope = new DataScope(
                    DataScopeType.SELF, "f-owner", null, List.of(), List.of(), List.of(), false, false);
            return new PermissionContext(
                    TENANT, memberId, List.of(), List.of(), List.of(readPermission(scope)));
        }

        PermissionContext contextWithoutRead() {
            return new PermissionContext(
                    TENANT, "m-1", List.of("r-file"), List.of(), List.of(filePermission()));
        }

        Session session(String memberId, String username) {
            Instant now = Instant.parse(TIMESTAMP);
            return new Session(
                    "s-" + memberId, TENANT, "acc-" + memberId, username, memberId, "hash",
                    now, now.plusSeconds(3600), null, null);
        }

        DaosPermissionChecker permissionChecker() {
            return new DaosPermissionChecker(permissionService);
        }
    }

    static final class RecordingFileStore implements FileStore {
        private final InMemoryFileStore delegate = new InMemoryFileStore();
        private final List<String> saved = new ArrayList<>();
        private final List<String> deleted = new ArrayList<>();
        private final Map<String, FileObject> allSaved = new LinkedHashMap<>();

        @Override
        public synchronized void save(FileObject file) {
            delegate.save(file);
            saved.add(file.id());
            allSaved.put(file.id(), file);
        }

        @Override
        public synchronized Optional<FileObject> findById(String fileId) {
            return delegate.findById(fileId);
        }

        @Override
        public synchronized void delete(String fileId) {
            delegate.delete(fileId);
            deleted.add(fileId);
        }
    }

    private static SchemaApp app() {
        SchemaTable contracts = new SchemaTable(
                TABLE, APP, TableOwnership.APPLICATION, false,
                StorageMode.PHYSICAL, List.of(), null,
                "contracts", "合同", null, null, null, null, 0,
                TableKind.MAIN, MetadataStatus.PUBLISHED, false, null, List.of(), null,
                SortDirection.ASC, TableOptions.defaults(),
                List.of(field("f-title", "title"), field("f-owner", "owner")),
                List.of(), List.<RelationDef>of(), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        return new SchemaApp(
                APP, APP_CODE, "附件测试", null, null, MetadataStatus.DRAFT,
                List.of(contracts), List.of(),
                List.of(readPermission(null), filePermission()), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static SchemaField field(String id, String code) {
        return new SchemaField(
                id, APP, TABLE, code, code, null,
                FieldLogicalType.TEXT_SHORT,
                new FieldConfig.TextShortConfig(255, 0, null, null, false),
                new FieldConstraints(false, false, false, false, true, true,
                        false, false, true, null, null, false, null),
                FieldUiHint.empty(), MetadataStatus.PUBLISHED, false, false, 0, null, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static SchemaPermission readPermission(DataScope scope) {
        return new SchemaPermission(
                "p-read", APP, "read-contracts", "读取合同", null,
                new PermissionSubject(SubjectType.PUBLIC, null, true),
                new ResourceRef(ResourceType.TABLE, APP_CODE, "contracts", List.of()),
                List.of(ActionType.READ), EffectType.ALLOW, null, scope, null,
                100, true, null, null, false, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static SchemaPermission filePermission() {
        return new SchemaPermission(
                "p-file", APP, "contract-files", "合同文件", null,
                new PermissionSubject(SubjectType.ROLE, "r-file", false),
                new ResourceRef(ResourceType.FILE, APP_CODE, null, List.of()),
                List.of(ActionType.UPLOAD, ActionType.DOWNLOAD), EffectType.ALLOW,
                null, null, null, 100, true, null, null, false, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }

    private static OrgMember member(String id, String username) {
        return new OrgMember(
                id, TENANT, username, username, null, null, null, MemberStatus.ACTIVE,
                Map.of(), "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }
}

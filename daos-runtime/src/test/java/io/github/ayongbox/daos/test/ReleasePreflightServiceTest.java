package io.github.ayongbox.daos.test;

import io.github.ayongbox.daos.core.ir.MigrationPlan;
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
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.engine.ddl.DefaultMigrationCompiler;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMigrationStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ReleasePreflightServiceTest {

    private static final String TENANT = "t1";
    private static final String APP_ID = "app-1";
    private static final String TIMESTAMP = "2026-01-01T00:00:00Z";

    private InMemoryMetadataStore metadataStore;
    private InMemorySnapshotStore snapshotStore;
    private SchemaEvolutionService evolutionService;
    private ReleasePreflightService preflightService;

    @BeforeEach
    void setUp() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:daos_preflight_"
                + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
        metadataStore = new InMemoryMetadataStore();
        snapshotStore = new InMemorySnapshotStore();
        evolutionService = new SchemaEvolutionService(
                metadataStore, snapshotStore, new InMemoryMigrationStore(),
                new DefaultMigrationCompiler(), new DataAccessFacade(dataSource), new H2Dialect());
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
    }

    @Test
    void firstReleaseCompilesRealPlanAndMarksPermissionRiskBypassable() {
        metadataStore.saveDraft(app(1, List.of(titleField(), summaryField())));

        ReleasePreflightService.PreflightReport report = preflightService.preflight(TENANT, APP_ID, true);

        assertTrue(report.hasChanges());
        assertTrue(report.canPublish());
        assertNull(report.activeSnapshotId());
        assertEquals(0, report.activeReleaseVersion());
        assertEquals(1, report.targetVersion());
        assertEquals(MigrationPlan.Operation.CREATE_TABLE, report.plan().steps().get(0).operation());
        assertTrue(report.groups().stream()
                .filter(group -> group.code().equals("permission"))
                .flatMap(group -> group.checks().stream())
                .anyMatch(check -> check.status() == ReleasePreflightService.CheckStatus.BLOCKER
                        && check.bypassable()));
        assertEquals(TIMESTAMP, report.checkedAt());
    }

    @Test
    void unchangedDraftReportsNoChangesAndNoSql() {
        metadataStore.saveDraft(app(1, List.of(titleField())));
        evolutionService.apply(APP_ID, "tester");

        ReleasePreflightService.PreflightReport report = preflightService.preflight(TENANT, APP_ID, false);

        assertFalse(report.hasChanges());
        assertFalse(report.canPublish());
        assertTrue(report.plan().isEmpty());
        assertEquals(1, report.activeReleaseVersion());
        assertEquals(2, report.targetVersion());
        assertEquals("无未发布改动", report.allChecks().stream()
                .filter(check -> check.code().equals("release.changes"))
                .findFirst().orElseThrow().message());
    }

    @Test
    void dropColumnIsABlockerThatCanBeExplicitlyAcknowledged() {
        metadataStore.saveDraft(app(1, List.of(titleField(), summaryField())));
        evolutionService.apply(APP_ID, "tester");
        String activeSnapshotId = snapshotStore.findActive(APP_ID).orElseThrow().snapshotId();
        metadataStore.saveDraft(app(2, List.of(titleField())));

        ReleasePreflightService.PreflightReport report = preflightService.preflight(TENANT, APP_ID, true);

        ReleasePreflightService.CheckItem drop = report.allChecks().stream()
                .filter(check -> check.code().equals("migration.1.DROP_COLUMN"))
                .findFirst().orElseThrow();
        assertEquals(ReleasePreflightService.CheckStatus.BLOCKER, drop.status());
        assertTrue(drop.bypassable());
        assertEquals(activeSnapshotId, report.activeSnapshotId());
        assertEquals(2, report.targetVersion());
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

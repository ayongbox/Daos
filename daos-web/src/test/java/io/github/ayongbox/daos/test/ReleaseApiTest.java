package io.github.ayongbox.daos.test;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import io.github.ayongbox.baseon.core.context.SecurityUtil;
import io.github.ayongbox.baseon.core.model.LoginUser;
import io.github.ayongbox.baseon.core.secure.PermissionChecker;
import io.github.ayongbox.daos.core.auth.Session;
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
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.engine.ddl.DefaultMigrationCompiler;
import io.github.ayongbox.daos.runtime.engine.dialect.H2Dialect;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.identity.InMemoryIdentityStore;
import io.github.ayongbox.daos.runtime.identity.PermissionContextFactory;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.runtime.store.InMemoryMetadataStore;
import io.github.ayongbox.daos.runtime.store.InMemoryMigrationStore;
import io.github.ayongbox.daos.runtime.store.InMemoryReleaseTaskStore;
import io.github.ayongbox.daos.runtime.store.InMemorySnapshotStore;
import io.github.ayongbox.daos.web.auth.DaosPermissionChecker;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;
import io.github.ayongbox.daos.web.release.ReleaseController;
import io.github.ayongbox.daos.web.release.SchemaEvolutionController;
import io.github.ayongbox.daos.web.support.ApiExceptionHandler;

import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 发布版本管理接口的集成测试：带发布说明的多版本发布、版本列表倒序与生效标记、回滚到任意历史版本。
 */
class ReleaseApiTest {

    private static final String TENANT = "t1";
    private static final String TIMESTAMP = "2026-02-01T00:00:00Z";

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private final InMemoryMetadataStore metadataStore = new InMemoryMetadataStore();
    private final List<Runnable> pendingTasks = new ArrayList<>();
    private InMemorySnapshotStore snapshotStore;
    private DaosPermissionChecker permissionChecker;
    private ReleasePreflightService preflightService;
    private ReleaseExecutionService executionService;
    private SchemaEvolutionService evolutionService;
    private AppService appService;
    private MockMvc mvc;
    private Session session;
    private String appId;

    @BeforeEach
    void setUp() {
        JdbcDataSource dataSource = new JdbcDataSource();
        dataSource.setURL("jdbc:h2:mem:daos_release_api_"
                + UUID.randomUUID().toString().replace("-", "") + ";DB_CLOSE_DELAY=-1");
        DataAccessFacade dataAccess = new DataAccessFacade(dataSource);

        InMemoryIdentityStore identityStore = new InMemoryIdentityStore(
                null,
                List.of(new OrgMember(
                        "m-1", TENANT, "alice", "Alice", null, null, null,
                        MemberStatus.ACTIVE, Map.of(), "system", TIMESTAMP,
                        "system", TIMESTAMP, false, 1)),
                List.of(), List.of());
        snapshotStore = new InMemorySnapshotStore();
        SessionPermissionService permissionService = new SessionPermissionService(
                snapshotStore, metadataStore, new PermissionContextFactory(identityStore));
        permissionChecker = new DaosPermissionChecker(permissionService);
        evolutionService = new SchemaEvolutionService(
                metadataStore, snapshotStore, new InMemoryMigrationStore(),
                new DefaultMigrationCompiler(), dataAccess, new H2Dialect());
        appService = new AppService(metadataStore, identityStore, snapshotStore, Clock.systemUTC());
        preflightService = new ReleasePreflightService(
                metadataStore, snapshotStore, appService,
                new AppHealthService(metadataStore, identityStore, appService), evolutionService);
        executionService = new ReleaseExecutionService(
                preflightService, evolutionService, snapshotStore,
                new InMemoryReleaseTaskStore(), pendingTasks::add);

        mvc = MockMvcBuilders.standaloneSetup(
                        new SchemaEvolutionController(
                                metadataStore, evolutionService, permissionChecker),
                        releaseController(permissionChecker))
                .setControllerAdvice(new ApiExceptionHandler())
                .build();

        LoginUser loginUser = new LoginUser();
        loginUser.setUsername("alice");
        SecurityUtil.set(loginUser);

        Instant now = Instant.parse(TIMESTAMP);
        session = new Session(
                "s-1", TENANT, "acc-1", "alice", "m-1", "hash",
                now, now.plusSeconds(3600), null, null);

        appId = appService.create(TENANT, "m-1", "alice", "demo", "演示应用", null, null).id();
    }

    @AfterEach
    void tearDown() {
        SecurityUtil.clear();
    }

    @Test
    void publishWithRemarksThenRollbackToFirstRelease() throws Exception {
        saveDraft(1, List.of(field("f-1", "title")));

        mvc.perform(post("/api/apps/{appId}/schema/migrations", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"remark\":\"第一版\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.toVersion").value(1));

        saveDraft(2, List.of(field("f-1", "title"), field("f-2", "summary")));

        mvc.perform(post("/api/apps/{appId}/schema/migrations", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"remark\":\"第二版\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.toVersion").value(2));

        mvc.perform(get("/api/apps/{appId}/releases", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].releaseVersion").value(2))
                .andExpect(jsonPath("$.data[0].remark").value("第二版"))
                .andExpect(jsonPath("$.data[0].active").value(true))
                .andExpect(jsonPath("$.data[1].releaseVersion").value(1))
                .andExpect(jsonPath("$.data[1].remark").value("第一版"))
                .andExpect(jsonPath("$.data[1].active").value(false));

        MvcResult previewResult = mvc.perform(get(
                        "/api/apps/{appId}/releases/{releaseVersion}/rollback-preview", appId, 1)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeReleaseVersion").value(2))
                .andExpect(jsonPath("$.data.targetReleaseVersion").value(1))
                .andExpect(jsonPath("$.data.steps.length()").value(1))
                .andExpect(jsonPath("$.data.dataLossWarning").isNotEmpty())
                .andReturn();
        String rollbackSql = data(previewResult).path("steps").get(0).path("rollbackSql").asText();
        org.junit.jupiter.api.Assertions.assertTrue(rollbackSql.toLowerCase().contains("summary"));

        String activeSnapshotId = snapshotStore.findActive(appId).orElseThrow().snapshotId();
        mvc.perform(post("/api/apps/{appId}/releases/{releaseVersion}/rollback", appId, 1)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedActiveSnapshotId\":\"" + activeSnapshotId + "\"}"))
                .andExpect(status().isOk());

        mvc.perform(get("/api/apps/{appId}/releases", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].releaseVersion").value(2))
                .andExpect(jsonPath("$.data[0].active").value(false))
                .andExpect(jsonPath("$.data[1].releaseVersion").value(1))
                .andExpect(jsonPath("$.data[1].active").value(true));
    }

    @Test
    void rollbackRejectsStaleActiveSnapshot() throws Exception {
        saveDraft(1, List.of(field("f-1", "title")));
        mvc.perform(post("/api/apps/{appId}/schema/migrations", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk());
        saveDraft(2, List.of(field("f-1", "title"), field("f-2", "summary")));
        mvc.perform(post("/api/apps/{appId}/schema/migrations", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk());

        mvc.perform(post("/api/apps/{appId}/releases/{releaseVersion}/rollback", appId, 1)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedActiveSnapshotId\":\"stale-snapshot\"}"))
                .andExpect(status().isConflict());

        org.junit.jupiter.api.Assertions.assertEquals(
                2, snapshotStore.findActive(appId).orElseThrow().releaseVersion());
    }

    @Test
    void applyAcceptsMissingRequestBody() throws Exception {
        saveDraft(1, List.of(field("f-1", "title")));

        mvc.perform(post("/api/apps/{appId}/schema/migrations", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.toVersion").value(1));

        mvc.perform(get("/api/apps/{appId}/releases", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].remark").doesNotExist());
    }

    @Test
    void taskLifecycleSupportsStopRetryAndRejectsNoChangeRepublish() throws Exception {
        saveDraft(1, List.of(field("f-1", "title")));
        JsonNode report = preflight(mvc);

        JsonNode started = startTask(mvc, report, "任务发布");
        String taskId = started.path("taskId").asText();
        mvc.perform(get("/api/apps/{appId}/releases/tasks/current", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.taskId").value(taskId))
                .andExpect(jsonPath("$.data.status").value("RUNNING"))
                .andExpect(jsonPath("$.data.draft").doesNotExist())
                .andExpect(jsonPath("$.data.plan").doesNotExist())
                .andExpect(jsonPath("$.data.events.length()").value(3));

        mvc.perform(post("/api/apps/{appId}/releases/tasks/{taskId}/cancel", appId, taskId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("RUNNING"))
                .andExpect(jsonPath("$.data.cancelRequested").value(true));
        runPendingTasks();
        JsonNode cancelled = getTask(taskId);
        org.junit.jupiter.api.Assertions.assertEquals("CANCELLED", cancelled.path("status").asText());
        org.junit.jupiter.api.Assertions.assertEquals("CLEAN", cancelled.path("recoveryStatus").asText());

        MvcResult retryResult = mvc.perform(post(
                        "/api/apps/{appId}/releases/tasks/{taskId}/retry", appId, taskId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(retryBody(cancelled, "停止后重试")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("RUNNING"))
                .andExpect(jsonPath("$.data.retryOf").value(taskId))
                .andReturn();
        String retryId = data(retryResult).path("taskId").asText();
        runPendingTasks();
        mvc.perform(get("/api/apps/{appId}/releases/tasks/{taskId}", appId, retryId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.publishedVersion").value(1))
                .andExpect(jsonPath("$.data.remark").value("停止后重试"));

        mvc.perform(post("/api/apps/{appId}/releases/tasks/{taskId}/cancel", appId, retryId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isConflict());
        JsonNode unchanged = preflight(mvc);
        org.junit.jupiter.api.Assertions.assertFalse(unchanged.path("hasChanges").asBoolean());
        mvc.perform(post("/api/apps/{appId}/releases/tasks", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(startBody(unchanged, "重复发布")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void taskEndpointsEnforceDesignAndPublishPermissions() throws Exception {
        saveDraft(1, List.of(field("f-1", "title")));
        MockMvc readOnly = releaseMvc(true, false);
        JsonNode report = preflight(readOnly);
        org.junit.jupiter.api.Assertions.assertFalse(report.path("canPublish").asBoolean());

        readOnly.perform(post("/api/apps/{appId}/releases/tasks", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(startBody(report, "越权发布")))
                .andExpect(status().isForbidden());
        readOnly.perform(post("/api/apps/{appId}/releases/tasks/{taskId}/cancel", appId, "task-x")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isForbidden());
        readOnly.perform(post("/api/apps/{appId}/releases/tasks/{taskId}/retry", appId, "task-x")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"acknowledgedCheckCodes\":[]}"))
                .andExpect(status().isForbidden());
        readOnly.perform(post("/api/apps/{appId}/releases/{releaseVersion}/rollback", appId, 1)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedActiveSnapshotId\":\"snapshot-x\"}"))
                .andExpect(status().isForbidden());

        MockMvc noDesign = releaseMvc(false, false);
        noDesign.perform(get("/api/apps/{appId}/releases/preflight", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isForbidden());
        noDesign.perform(get("/api/apps/{appId}/releases/tasks/current", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isForbidden());
    }

    @Test
    void taskEndpointsRejectCrossApplicationAccessAndActiveConflict() throws Exception {
        saveDraft(1, List.of(field("f-1", "title")));
        JsonNode report = preflight(mvc);
        JsonNode started = startTask(mvc, report, "归属校验");
        String taskId = started.path("taskId").asText();
        String otherAppId = appService.create(
                TENANT, "m-1", "alice", "other", "另一个应用", null, null).id();

        mvc.perform(get("/api/apps/{appId}/releases/tasks/{taskId}", otherAppId, taskId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/apps/{appId}/releases/tasks/{taskId}/cancel", otherAppId, taskId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/apps/{appId}/releases/tasks", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(startBody(report, "并发发布")))
                .andExpect(status().isConflict());
    }

    private ReleaseController releaseController(PermissionChecker checker) {
        return new ReleaseController(
                snapshotStore, evolutionService, checker, preflightService, executionService);
    }

    private MockMvc releaseMvc(boolean design, boolean publish) {
        PermissionChecker restricted = new PermissionChecker() {
            @Override
            public boolean hasPermission(String permission) {
                return permissionChecker.hasPermission(permission);
            }

            @Override
            public boolean hasPermission(String requestedAppId, String permission) {
                if (!design && "app:design".equals(permission)) {
                    return false;
                }
                if (!publish && "app:publish".equals(permission)) {
                    return false;
                }
                return permissionChecker.hasPermission(requestedAppId, permission);
            }
        };
        return MockMvcBuilders.standaloneSetup(releaseController(restricted))
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    private JsonNode preflight(MockMvc target) throws Exception {
        MvcResult result = target.perform(get("/api/apps/{appId}/releases/preflight", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andReturn();
        return data(result);
    }

    private JsonNode startTask(MockMvc target, JsonNode report, String remark) throws Exception {
        MvcResult result = target.perform(post("/api/apps/{appId}/releases/tasks", appId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(startBody(report, remark)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("RUNNING"))
                .andReturn();
        return data(result);
    }

    private JsonNode getTask(String taskId) throws Exception {
        MvcResult result = mvc.perform(get("/api/apps/{appId}/releases/tasks/{taskId}", appId, taskId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, session))
                .andExpect(status().isOk())
                .andReturn();
        return data(result);
    }

    private String startBody(JsonNode report, String remark) throws Exception {
        ObjectNode body = objectMapper.createObjectNode();
        body.put("expectedDraftHash", report.path("draftHash").asText());
        if (report.hasNonNull("activeSnapshotId")) {
            body.put("expectedActiveSnapshotId", report.path("activeSnapshotId").asText());
        } else {
            body.putNull("expectedActiveSnapshotId");
        }
        body.put("remark", remark);
        var acknowledged = body.putArray("acknowledgedCheckCodes");
        for (JsonNode group : report.path("groups")) {
            for (JsonNode check : group.path("checks")) {
                boolean warning = "WARNING".equals(check.path("status").asText());
                boolean bypassableBlocker = "BLOCKER".equals(check.path("status").asText())
                        && check.path("bypassable").asBoolean();
                if (warning || bypassableBlocker) {
                    acknowledged.add(check.path("code").asText());
                }
            }
        }
        return objectMapper.writeValueAsString(body);
    }

    private String retryBody(JsonNode original, String remark) throws Exception {
        ObjectNode body = objectMapper.createObjectNode();
        if (original.hasNonNull("activeSnapshotId")) {
            body.put("expectedActiveSnapshotId", original.path("activeSnapshotId").asText());
        } else {
            body.putNull("expectedActiveSnapshotId");
        }
        body.put("remark", remark);
        var acknowledged = body.putArray("acknowledgedCheckCodes");
        for (JsonNode item : original.path("acknowledgements")) {
            acknowledged.add(item.path("code").asText());
        }
        return objectMapper.writeValueAsString(body);
    }

    private JsonNode data(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("data");
    }

    private void runPendingTasks() {
        List<Runnable> tasks = List.copyOf(pendingTasks);
        pendingTasks.clear();
        tasks.forEach(Runnable::run);
    }

    private void saveDraft(int schemaVersion, List<SchemaField> fields) {
        SchemaApp app = metadataStore.findDraft(appId).orElseThrow();
        SchemaTable table = new SchemaTable(
                "t1", appId, TableOwnership.APPLICATION, false,
                StorageMode.PHYSICAL, List.of(), null,
                "users", "用户", null, null, null, null, 0,
                TableKind.MAIN, MetadataStatus.PUBLISHED, false, null, List.of(), null,
                SortDirection.ASC, TableOptions.defaults(), fields,
                List.of(), List.<RelationDef>of(), Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
        metadataStore.saveDraft(new SchemaApp(
                app.id(), app.code(), app.displayName(), app.description(), app.icon(),
                MetadataStatus.DRAFT, List.of(table), List.of(), app.permissions(), app.ext(),
                app.createdBy(), app.createdAt(), "system", TIMESTAMP, false, schemaVersion));
    }

    private SchemaField field(String id, String code) {
        return new SchemaField(
                id, appId, "t1", code, code, null,
                FieldLogicalType.TEXT_SHORT,
                new FieldConfig.TextShortConfig(255, 0, null, null, false),
                FieldConstraints.defaults(), FieldUiHint.empty(),
                MetadataStatus.PUBLISHED, false, false, 0, null, Map.of(),
                "system", TIMESTAMP, "system", TIMESTAMP, false, 1);
    }
}

package io.github.ayongbox.daos.test;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.ayongbox.daos.web.approval.ApprovalController;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;
import io.github.ayongbox.daos.web.support.ApiExceptionHandler;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ApprovalApiTest {

    private static final String BASE = "/api/apps/" + ApprovalServiceTest.Fixture.APP_ID
            + "/approval-instances";

    private final ObjectMapper objectMapper = new ObjectMapper().findAndRegisterModules();
    private ApprovalServiceTest.Fixture fixture;
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        fixture = new ApprovalServiceTest.Fixture();
        mvc = MockMvcBuilders.standaloneSetup(new ApprovalController(fixture.service, fixture.tasks))
                .setControllerAdvice(new ApiExceptionHandler())
                .build();
    }

    @Test
    void startDetailByRecordAndTaskCenterUseSessionIdentity() throws Exception {
        fixture.record("r1", "DRAFT");
        JsonNode started = start("r1", "m2");
        String instanceId = started.get("instance").get("id").asText();

        assertEquals(1, started.get("recordVersion").asLong());
        assertTrue(started.get("capabilities").get("withdraw").asBoolean());
        assertFalse(started.get("capabilities").get("approve").asBoolean());

        mvc.perform(get(BASE + "/" + instanceId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.id").value(instanceId))
                .andExpect(jsonPath("$.data.currentTask.assigneeId").value("m2"))
                .andExpect(jsonPath("$.data.recordVersion").value(1))
                .andExpect(jsonPath("$.data.capabilities.approve").value(true))
                .andExpect(jsonPath("$.data.capabilities.withdraw").value(false));

        mvc.perform(get(BASE + "/by-record")
                        .param("tableId", ApprovalServiceTest.Fixture.TABLE_ID)
                        .param("recordId", "r1")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.id").value(instanceId));

        mvc.perform(get("/api/my/approval-tasks")
                        .param("box", "TODO")
                        .param("appId", ApprovalServiceTest.Fixture.APP_ID)
                        .param("status", "PENDING")
                        .param("due", "OVERDUE")
                        .param("current", "1")
                        .param("size", "20")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.records[0].task.assigneeId").value("m2"))
                .andExpect(jsonPath("$.data.records[0].instance.id").value(instanceId));

        mvc.perform(get("/api/my/approval-tasks/summary")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.todoCount").value(1))
                .andExpect(jsonPath("$.data.doneCount").value(0))
                .andExpect(jsonPath("$.data.overdueCount").value(1));

        fixture.record("r2", "DRAFT");
        MvcResult empty = mvc.perform(get(BASE + "/by-record")
                        .param("tableId", ApprovalServiceTest.Fixture.TABLE_ID)
                        .param("recordId", "r2")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andReturn();
        JsonNode data = json(empty).get("data");
        assertTrue(data == null || data.isNull());

        mvc.perform(get("/api/my/approval-tasks"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void approveAndRejectWriteBackAndPopulateDoneBox() throws Exception {
        fixture.record("r1", "DRAFT");
        String approvedId = start("r1", "m2").get("instance").get("id").asText();
        mvc.perform(post(BASE + "/" + approvedId + "/approve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":0,\"expectedRecordVersion\":1,"
                                + "\"comment\":\"同意\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.status").value("APPROVED"))
                .andExpect(jsonPath("$.data.recordVersion").value(2))
                .andExpect(jsonPath("$.data.currentTask").doesNotExist())
                .andExpect(jsonPath("$.data.capabilities.approve").value(false));
        assertEquals("APPROVED", fixture.row("r1").get("approval_status"));

        mvc.perform(get("/api/my/approval-tasks").param("box", "DONE")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.records[0].task.actualOperatorId").value("m2"))
                .andExpect(jsonPath("$.data.records[0].task.status").value("APPROVED"));

        fixture.record("r2", "DRAFT");
        String rejectedId = start("r2", "m2").get("instance").get("id").asText();
        mvc.perform(post(BASE + "/" + rejectedId + "/reject")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":0,\"expectedRecordVersion\":1,"
                                + "\"reason\":\"资料不完整\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.status").value("REJECTED"))
                .andExpect(jsonPath("$.data.recordVersion").value(2));
        assertEquals("REJECTED", fixture.row("r2").get("approval_status"));
        assertEquals("资料不完整", fixture.row("r2").get("reject_reason"));

        mvc.perform(get("/api/my/approval-tasks/summary")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.todoCount").value(0))
                .andExpect(jsonPath("$.data.doneCount").value(2));
    }

    @Test
    void transferAndAddSignCreateOnlyOnePendingTaskAndRemainPostSign() throws Exception {
        fixture.record("r1", "DRAFT");
        String instanceId = start("r1", "m2").get("instance").get("id").asText();

        mvc.perform(post(BASE + "/" + instanceId + "/transfer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":0,\"comment\":\"请接手\","
                                + "\"targetMemberId\":\"m3\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.status").value("PENDING"))
                .andExpect(jsonPath("$.data.instance.version").value(1))
                .andExpect(jsonPath("$.data.currentTask.assigneeId").value("m3"));

        mvc.perform(post(BASE + "/" + instanceId + "/add-sign")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":1,\"comment\":\"后加签\","
                                + "\"assigneeId\":\"m1\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m3")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.status").value("PENDING"))
                .andExpect(jsonPath("$.data.instance.version").value(2))
                .andExpect(jsonPath("$.data.currentTask.assigneeId").value("m1"))
                .andExpect(jsonPath("$.data.recordVersion").value(1));
        assertEquals("PENDING", fixture.row("r1").get("approval_status"));
        assertEquals(1, fixture.store.findTasks(ApprovalServiceTest.Fixture.TENANT, instanceId).stream()
                .filter(task -> task.status().name().equals("PENDING")).count());

        mvc.perform(post(BASE + "/" + instanceId + "/approve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":2,\"expectedRecordVersion\":1,"
                                + "\"comment\":\"加签后同意\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.status").value("APPROVED"));
    }

    @Test
    void withdrawCancelsTaskAndRestoresDraft() throws Exception {
        fixture.record("r1", "DRAFT");
        String instanceId = start("r1", "m2").get("instance").get("id").asText();

        mvc.perform(post(BASE + "/" + instanceId + "/withdraw")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":0,\"expectedRecordVersion\":1,"
                                + "\"comment\":\"撤回\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.instance.status").value("WITHDRAWN"))
                .andExpect(jsonPath("$.data.recordVersion").value(2));
        assertEquals("DRAFT", fixture.row("r1").get("approval_status"));

        mvc.perform(get("/api/my/approval-tasks").param("box", "DONE")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(0));
    }

    @Test
    void permissionsNotFoundValidationAndVersionConflictsAreMapped() throws Exception {
        fixture.record("r1", "DRAFT");
        String instanceId = start("r1", "m2").get("instance").get("id").asText();

        mvc.perform(get(BASE + "/missing")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isNotFound());
        mvc.perform(get(BASE + "/" + instanceId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m4")))
                .andExpect(status().isForbidden());
        mvc.perform(get(BASE + "/" + instanceId)
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m3")))
                .andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/" + instanceId + "/approve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":0,\"expectedRecordVersion\":1}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isForbidden());
        mvc.perform(post(BASE + "/" + instanceId + "/transfer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":0,\"targetMemberId\":\"m5\"}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(1001));
        mvc.perform(post(BASE + "/" + instanceId + "/approve")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"expectedInstanceVersion\":9,\"expectedRecordVersion\":1}")
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m2")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value(1006));
        assertEquals(1, fixture.store.findEvents(ApprovalServiceTest.Fixture.TENANT, instanceId).size());
    }

    private JsonNode start(String recordId, String assigneeId) throws Exception {
        MvcResult result = mvc.perform(post(BASE)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "tableId", ApprovalServiceTest.Fixture.TABLE_ID,
                                "recordId", recordId,
                                "title", "合同-" + recordId,
                                "assigneeId", assigneeId,
                                "dueAt", "2020-01-01T00:00:00Z",
                                "expectedRecordVersion", 0)))
                        .requestAttr(SessionAuthInterceptor.SESSION_ATTRIBUTE, fixture.session("m1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(0))
                .andExpect(jsonPath("$.data.instance.status").value("PENDING"))
                .andExpect(jsonPath("$.data.recordVersion").value(1))
                .andReturn();
        return json(result).get("data");
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }
}

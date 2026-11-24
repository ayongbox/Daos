package io.github.ayongbox.daos.web.approval;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.runtime.approval.ApprovalService;
import io.github.ayongbox.daos.runtime.approval.ApprovalTaskQueryService;
import io.github.ayongbox.daos.runtime.auth.AuthenticationException;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;

/** 审批实例、五动作与个人任务中心 REST。身份只从认证会话读取。 */
@RestController
public class ApprovalController {

    private final ApprovalService approvalService;
    private final ApprovalTaskQueryService taskQueryService;

    public ApprovalController(ApprovalService approvalService, ApprovalTaskQueryService taskQueryService) {
        this.approvalService = approvalService;
        this.taskQueryService = taskQueryService;
    }

    public record CreateRequest(
            String tableId,
            String recordId,
            String title,
            String assigneeId,
            String dueAt,
            Long expectedRecordVersion) {
        ApprovalService.StartCommand command() {
            return new ApprovalService.StartCommand(
                    tableId, recordId, title, assigneeId, dueAt, expectedRecordVersion);
        }
    }

    public record ActionRequest(
            Long expectedInstanceVersion,
            Long expectedRecordVersion,
            String comment,
            String reason,
            String targetMemberId,
            String assigneeId,
            String dueAt) {
        ApprovalService.ActionCommand command(boolean rejection) {
            return new ApprovalService.ActionCommand(
                    expectedInstanceVersion, expectedRecordVersion,
                    rejection && reason != null ? reason : comment,
                    targetMemberId != null ? targetMemberId : assigneeId, dueAt);
        }
    }

    @PostMapping("/api/apps/{appId}/approval-instances")
    public R<ApprovalService.Detail> start(
            @PathVariable String appId,
            @RequestBody CreateRequest request,
            HttpServletRequest servletRequest) {
        return R.ok(approvalService.start(session(servletRequest), appId, request.command()));
    }

    @GetMapping("/api/apps/{appId}/approval-instances/{id}")
    public R<ApprovalService.Detail> detail(
            @PathVariable String appId,
            @PathVariable String id,
            HttpServletRequest servletRequest) {
        return R.ok(approvalService.detail(session(servletRequest), appId, id));
    }

    @GetMapping("/api/apps/{appId}/approval-instances/by-record")
    public R<ApprovalService.Detail> byRecord(
            @PathVariable String appId,
            @RequestParam String tableId,
            @RequestParam String recordId,
            HttpServletRequest servletRequest) {
        return R.ok(approvalService.byRecord(session(servletRequest), appId, tableId, recordId).orElse(null));
    }

    @PostMapping("/api/apps/{appId}/approval-instances/{id}/approve")
    public R<ApprovalService.Detail> approve(
            @PathVariable String appId, @PathVariable String id,
            @RequestBody ActionRequest request, HttpServletRequest servletRequest) {
        return R.ok(approvalService.approve(session(servletRequest), appId, id, request.command(false)));
    }

    @PostMapping("/api/apps/{appId}/approval-instances/{id}/reject")
    public R<ApprovalService.Detail> reject(
            @PathVariable String appId, @PathVariable String id,
            @RequestBody ActionRequest request, HttpServletRequest servletRequest) {
        return R.ok(approvalService.reject(session(servletRequest), appId, id, request.command(true)));
    }

    @PostMapping("/api/apps/{appId}/approval-instances/{id}/transfer")
    public R<ApprovalService.Detail> transfer(
            @PathVariable String appId, @PathVariable String id,
            @RequestBody ActionRequest request, HttpServletRequest servletRequest) {
        return R.ok(approvalService.transfer(session(servletRequest), appId, id, request.command(false)));
    }

    @PostMapping("/api/apps/{appId}/approval-instances/{id}/add-sign")
    public R<ApprovalService.Detail> addSign(
            @PathVariable String appId, @PathVariable String id,
            @RequestBody ActionRequest request, HttpServletRequest servletRequest) {
        return R.ok(approvalService.addSign(session(servletRequest), appId, id, request.command(false)));
    }

    @PostMapping("/api/apps/{appId}/approval-instances/{id}/withdraw")
    public R<ApprovalService.Detail> withdraw(
            @PathVariable String appId, @PathVariable String id,
            @RequestBody ActionRequest request, HttpServletRequest servletRequest) {
        return R.ok(approvalService.withdraw(session(servletRequest), appId, id, request.command(false)));
    }

    @GetMapping("/api/my/approval-tasks")
    public R<ApprovalStore.TaskPage> myTasks(
            @RequestParam(defaultValue = "TODO") String box,
            @RequestParam(required = false) String appId,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "ALL") String due,
            @RequestParam(defaultValue = "1") int current,
            @RequestParam(defaultValue = "20") int size,
            HttpServletRequest servletRequest) {
        return R.ok(taskQueryService.query(session(servletRequest),
                parse(ApprovalStore.TaskBox.class, box), appId,
                status == null || status.isBlank() ? null : parse(ApprovalInstance.Status.class, status),
                parse(ApprovalStore.DueFilter.class, due), current, size));
    }

    @GetMapping("/api/my/approval-tasks/summary")
    public R<ApprovalStore.TaskSummary> summary(HttpServletRequest servletRequest) {
        return R.ok(taskQueryService.summary(session(servletRequest)));
    }

    private static Session session(HttpServletRequest request) {
        Session session = (Session) request.getAttribute(SessionAuthInterceptor.SESSION_ATTRIBUTE);
        if (session == null) {
            throw new AuthenticationException("未登录或会话已过期");
        }
        return session;
    }

    private static <E extends Enum<E>> E parse(Class<E> type, String value) {
        try {
            return Enum.valueOf(type, value.trim().toUpperCase(Locale.ROOT));
        } catch (RuntimeException error) {
            throw new IllegalArgumentException("非法审批查询参数: " + value, error);
        }
    }
}

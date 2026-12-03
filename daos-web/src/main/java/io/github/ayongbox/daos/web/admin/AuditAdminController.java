package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.audit.AuditEvent;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.audit.AuditQueryService;
import io.github.ayongbox.daos.runtime.identity.IdentityAdminQueryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import static io.github.ayongbox.daos.web.auth.AdminSessions.session;

/**
 * 审计日志查询与导出。操作人显示名按组织成员补齐。
 */
@Tag(name = "审计日志")
@RestController
@RequestMapping("/api/admin/audit-events")
public class AuditAdminController {

    private final AuditQueryService auditQueryService;
    private final IdentityAdminQueryService identityAdminQueryService;

    public AuditAdminController(
            AuditQueryService auditQueryService,
            IdentityAdminQueryService identityAdminQueryService) {
        this.auditQueryService = Objects.requireNonNull(auditQueryService);
        this.identityAdminQueryService = Objects.requireNonNull(identityAdminQueryService);
    }

    @Operation(summary = "查询审计日志")
    @GetMapping
    public R<PageView> list(
            @RequestParam(required = false) String subjectId,
            @RequestParam(required = false) String subjectUsername,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String keyword,
            @RequestParam(defaultValue = "1") int current,
            @RequestParam(defaultValue = "8") int size,
            HttpServletRequest request) {
        Session session = session(request);
        AuditQueryService.Page page = auditQueryService.query(
                session.tenantId(), subjectId, subjectUsername, action,
                instant(from), instant(to), keyword, current, size);
        NameLookup names = memberNames(session.tenantId());
        return R.ok(new PageView(
                page.total(), page.current(), page.size(),
                page.records().stream().map(event -> AuditEventView.of(event, names)).toList()));
    }

    @Operation(summary = "导出审计日志")
    @GetMapping("/export")
    public ResponseEntity<byte[]> export(
            @RequestParam(required = false) String subjectId,
            @RequestParam(required = false) String subjectUsername,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String keyword,
            HttpServletRequest request) {
        Session session = session(request);
        String csv = auditQueryService.exportCsv(
                session.tenantId(), subjectId, subjectUsername, action,
                instant(from), instant(to), keyword);
        byte[] bytes = ("\uFEFF" + csv).getBytes(StandardCharsets.UTF_8);
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "attachment; filename=\"audit-events.csv\"")
                .body(bytes);
    }

    private NameLookup memberNames(String tenantId) {
        Map<String, String> byId = new HashMap<>();
        Map<String, String> byUsername = new HashMap<>();
        for (IdentityAdminQueryService.MemberRow row
                : identityAdminQueryService.listMembers(tenantId)) {
            byId.put(row.member().id(), row.member().displayName());
            byUsername.put(row.member().username(), row.member().displayName());
        }
        return new NameLookup(byId, byUsername);
    }

    private static Instant instant(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("时间格式不合法: " + value);
        }
    }

    public record PageView(long total, int current, int size, List<AuditEventView> records) {
    }

    private record NameLookup(Map<String, String> byId, Map<String, String> byUsername) {

        String nameOf(AuditEvent event) {
            String name = byId.get(event.subjectId());
            if (name != null) {
                return name;
            }
            if (event.detail() != null) {
                Object username = event.detail().get("username");
                if (username != null) {
                    String matched = byUsername.get(String.valueOf(username));
                    if (matched != null) {
                        return matched;
                    }
                    return String.valueOf(username);
                }
            }
            return event.subjectId();
        }
    }

    public record AuditEventView(
            String id,
            String appId,
            String subjectId,
            String subjectName,
            String action,
            String resourceType,
            String resourceId,
            String outcome,
            String message,
            String clientIp,
            String userAgent,
            String traceId,
            String occurredAt,
            Map<String, Object> detail) {

        static AuditEventView of(AuditEvent event, NameLookup names) {
            return new AuditEventView(
                    event.id(), event.appId(), event.subjectId(), names.nameOf(event),
                    event.action().name(),
                    event.resourceType() == null ? null : event.resourceType().name(),
                    event.resourceId(), event.outcome().name(), event.message(),
                    event.clientIp(), event.userAgent(), event.traceId(),
                    event.occurredAt().toString(), event.detail());
        }
    }
}

package io.github.ayongbox.daos.runtime.audit;

import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditEvent;
import io.github.ayongbox.daos.core.spi.AuditStore;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * 审计查询。仓储只提供按租户倒序的近期事件，这里完成筛选、分页与导出。
 */
public final class AuditQueryService {

    private static final int SCAN_LIMIT = 1000;

    private final AuditStore auditStore;

    public AuditQueryService(AuditStore auditStore) {
        this.auditStore = Objects.requireNonNull(auditStore, "auditStore");
    }

    public Page query(
            String tenantId,
            String subjectId,
            String subjectUsername,
            String action,
            Instant from,
            Instant to,
            String keyword,
            int current,
            int size) {
        List<AuditEvent> matched = filter(
                tenantId, subjectId, subjectUsername, action, from, to, keyword);
        int safeSize = size <= 0 ? 8 : size;
        int safeCurrent = Math.max(current, 1);
        long total = matched.size();
        int start = (safeCurrent - 1) * safeSize;
        List<AuditEvent> records = start >= total
                ? List.of()
                : matched.subList(start, Math.min(start + safeSize, matched.size()));
        return new Page(total, safeCurrent, safeSize, List.copyOf(records));
    }

    public String exportCsv(
            String tenantId,
            String subjectId,
            String subjectUsername,
            String action,
            Instant from,
            Instant to,
            String keyword) {
        List<AuditEvent> events = filter(
                tenantId, subjectId, subjectUsername, action, from, to, keyword);
        StringBuilder csv = new StringBuilder();
        csv.append("时间,操作人,动作,结果,资源,说明,IP,User-Agent,请求ID\n");
        for (AuditEvent event : events) {
            csv.append(quote(event.occurredAt() == null ? "" : event.occurredAt().toString())).append(',')
                    .append(quote(event.subjectId())).append(',')
                    .append(quote(actionLabel(event.action()))).append(',')
                    .append(quote(event.outcome() == null ? "" : outcomeLabel(event.outcome().name()))).append(',')
                    .append(quote(resource(event))).append(',')
                    .append(quote(event.message())).append(',')
                    .append(quote(event.clientIp())).append(',')
                    .append(quote(event.userAgent())).append(',')
                    .append(quote(event.traceId())).append('\n');
        }
        return csv.toString();
    }

    private List<AuditEvent> filter(
            String tenantId,
            String subjectId,
            String subjectUsername,
            String action,
            Instant from,
            Instant to,
            String keyword) {
        String needle = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        boolean subjectFiltered = notBlank(subjectId) || notBlank(subjectUsername);
        List<AuditEvent> matched = new ArrayList<>();
        for (AuditEvent event : auditStore.recent(tenantId, SCAN_LIMIT)) {
            if (subjectFiltered && !matchesSubject(event, subjectId, subjectUsername)) {
                continue;
            }
            if (action != null && !action.isBlank()
                    && (event.action() == null
                    || !action.equalsIgnoreCase(event.action().name()))) {
                continue;
            }
            if (from != null && (event.occurredAt() == null || event.occurredAt().isBefore(from))) {
                continue;
            }
            if (to != null && (event.occurredAt() == null || !event.occurredAt().isBefore(to))) {
                continue;
            }
            if (!needle.isEmpty() && !matchesKeyword(event, needle)) {
                continue;
            }
            matched.add(event);
        }
        return matched;
    }

    private static boolean matchesSubject(
            AuditEvent event, String subjectId, String subjectUsername) {
        if (notBlank(subjectId) && subjectId.equals(event.subjectId())) {
            return true;
        }
        if (notBlank(subjectUsername) && event.detail() != null) {
            Object username = event.detail().get("username");
            return username != null && subjectUsername.equals(String.valueOf(username));
        }
        return false;
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }

    private static boolean matchesKeyword(AuditEvent event, String needle) {
        if (contains(event.message(), needle)
                || contains(event.resourceId(), needle)
                || contains(event.clientIp(), needle)
                || contains(event.userAgent(), needle)
                || contains(event.traceId(), needle)) {
            return true;
        }
        if (event.detail() != null) {
            for (Object value : event.detail().values()) {
                if (value != null && contains(String.valueOf(value), needle)) {
                    return true;
                }
            }
        }
        return false;
    }

    private static boolean contains(String value, String needle) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(needle);
    }

    private static String resource(AuditEvent event) {
        String type = event.resourceType() == null ? "" : event.resourceType().name();
        String id = event.resourceId() == null ? "" : event.resourceId();
        return type.isEmpty() ? id : type + ":" + id;
    }

    private static String actionLabel(AuditAction action) {
        if (action == null) {
            return "";
        }
        return switch (action) {
            case LOGIN -> "登录";
            case LOGOUT -> "登出";
            case CREATE -> "创建";
            case READ -> "读取";
            case UPDATE -> "更新";
            case DELETE -> "删除";
            case PUBLISH -> "发布";
            case GRANT -> "权限变更";
            case EXPORT -> "数据导出";
            default -> action.name();
        };
    }

    private static String outcomeLabel(String outcome) {
        return switch (outcome) {
            case "SUCCESS" -> "成功";
            case "FAILURE" -> "失败";
            default -> outcome;
        };
    }

    private static String quote(String value) {
        String text = value == null ? "" : value;
        return '"' + text.replace("\"", "\"\"") + '"';
    }

    public record Page(long total, int current, int size, List<AuditEvent> records) {
    }
}

package io.github.ayongbox.daos.runtime.tenant;

import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditOutcome;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcTenantSettingsStore;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 租户基础设置读写。租户标识来自会话，不接受修改。
 */
public final class TenantSettingsService {

    private static final Set<String> LANGUAGES = Set.of("简体中文", "English");
    private static final int NAME_MAX_LENGTH = 60;

    private final JdbcTenantSettingsStore store;
    private final AuditLog auditLog;
    private final Clock clock;

    public TenantSettingsService(
            JdbcTenantSettingsStore store, AuditLog auditLog, Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.auditLog = Objects.requireNonNull(auditLog, "auditLog");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public TenantSettings get(String tenantId) {
        return store.find(tenantId).orElseGet(() -> TenantSettings.defaults(tenantId));
    }

    public TenantSettings update(
            String tenantId, String operator, String name, String timezone, String language) {
        String nextName = requireName(name);
        String nextTimezone = requireTimezone(timezone);
        String nextLanguage = requireLanguage(language);
        String now = Instant.now(clock).toString();
        TenantSettings updated = get(tenantId)
                .updated(nextName, nextTimezone, nextLanguage, operator, now);
        store.save(updated);
        auditLog.record(
                tenantId, null, operator, AuditAction.UPDATE, ResourceType.APP, tenantId,
                AuditOutcome.SUCCESS, "更新租户设置",
                Map.of("name", nextName, "timezone", nextTimezone, "language", nextLanguage));
        return updated;
    }

    private static String requireName(String value) {
        String name = value == null ? "" : value.trim();
        if (name.isEmpty()) {
            throw new IllegalArgumentException("租户名称不能为空");
        }
        if (name.length() > NAME_MAX_LENGTH) {
            throw new IllegalArgumentException("租户名称不能超过 " + NAME_MAX_LENGTH + " 个字符");
        }
        return name;
    }

    private static String requireTimezone(String value) {
        String timezone = value == null ? "" : value.trim();
        if (timezone.isEmpty()) {
            throw new IllegalArgumentException("时区不能为空");
        }
        try {
            ZoneId.of(timezone);
        } catch (DateTimeException e) {
            throw new IllegalArgumentException("时区无效: " + timezone);
        }
        return timezone;
    }

    private static String requireLanguage(String value) {
        String language = value == null ? "" : value.trim();
        if (!LANGUAGES.contains(language)) {
            throw new IllegalArgumentException("不支持的默认语言: " + value);
        }
        return language;
    }
}

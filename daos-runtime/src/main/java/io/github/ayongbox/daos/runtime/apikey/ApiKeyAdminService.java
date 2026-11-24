package io.github.ayongbox.daos.runtime.apikey;

import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditOutcome;
import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcApiKeyStore;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 开放 API 密钥管理。明文密钥只返回一次，仓储仅保留摘要。
 */
public final class ApiKeyAdminService {

    public static final Set<String> SCOPES = Set.of(
            "records:read", "records:write", "views:read", "metadata:read");

    private final JdbcApiKeyStore store;
    private final AuditLog auditLog;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public ApiKeyAdminService(JdbcApiKeyStore store, AuditLog auditLog, Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.auditLog = Objects.requireNonNull(auditLog, "auditLog");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public List<ApiKey> list(String tenantId) {
        return store.list(tenantId);
    }

    public CreatedKey create(
            String tenantId, String operator, String name, List<String> scopes) {
        String keyName = requireText(name, "名称");
        List<String> normalized = normalizeScopes(scopes);
        String secret = generateSecret();
        String now = now();
        ApiKey key = new ApiKey(
                Ids.ulid(), tenantId, keyName, prefix(secret), hash(secret),
                normalized, true, operator, now, "", "");
        store.save(key);
        record(tenantId, operator, AuditAction.CREATE, key.id(), "创建开放 API 密钥",
                Map.of("name", keyName, "scopes", normalized));
        return new CreatedKey(key, secret);
    }

    public CreatedKey rotate(String tenantId, String operator, String id) {
        ApiKey current = require(tenantId, id);
        if (current.revoked()) {
            throw new IllegalArgumentException("密钥已吊销，无法轮换");
        }
        String secret = generateSecret();
        ApiKey rotated = current.rotated(prefix(secret), hash(secret));
        store.save(rotated);
        record(tenantId, operator, AuditAction.UPDATE, id, "轮换开放 API 密钥",
                Map.of("name", current.name()));
        return new CreatedKey(rotated, secret);
    }

    public ApiKey revoke(String tenantId, String operator, String id) {
        ApiKey current = require(tenantId, id);
        if (current.revoked()) {
            throw new IllegalArgumentException("密钥已吊销");
        }
        ApiKey revoked = current.revoke(now());
        store.save(revoked);
        record(tenantId, operator, AuditAction.UPDATE, id, "吊销开放 API 密钥",
                Map.of("name", current.name()));
        return revoked;
    }

    private ApiKey require(String tenantId, String id) {
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("id 不能为空");
        }
        return store.find(tenantId, id)
                .orElseThrow(() -> new IllegalArgumentException("API 密钥不存在: " + id));
    }

    private static List<String> normalizeScopes(List<String> scopes) {
        if (scopes == null || scopes.isEmpty()) {
            throw new IllegalArgumentException("至少选择一个权限范围");
        }
        Set<String> values = new LinkedHashSet<>();
        for (String scope : scopes) {
            String value = scope == null ? "" : scope.trim().toLowerCase(Locale.ROOT);
            if (!SCOPES.contains(value)) {
                throw new IllegalArgumentException("不支持的权限范围: " + scope);
            }
            values.add(value);
        }
        return List.copyOf(values);
    }

    private String generateSecret() {
        byte[] buffer = new byte[20];
        random.nextBytes(buffer);
        return "dk_live_" + HexFormat.of().formatHex(buffer);
    }

    private static String prefix(String secret) {
        return secret.substring(0, 16);
    }

    private static String hash(String secret) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(
                    digest.digest(secret.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("密钥摘要计算失败", e);
        }
    }

    private static String requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " 不能为空");
        }
        return value.trim();
    }

    private void record(
            String tenantId, String operator, AuditAction action,
            String resourceId, String message, Map<String, Object> detail) {
        auditLog.record(tenantId, null, operator, action, ResourceType.APP, resourceId,
                AuditOutcome.SUCCESS, message, detail);
    }

    private String now() {
        return Instant.now(clock).toString();
    }

    public record CreatedKey(ApiKey key, String secret) {
    }
}

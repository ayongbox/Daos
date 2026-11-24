package io.github.ayongbox.daos.runtime.apikey;

import java.util.List;
import java.util.Objects;

/**
 * 开放 API 密钥。仅保存 SHA-256 摘要，明文只在创建与轮换时返回一次。
 */
public record ApiKey(
        String id,
        String tenantId,
        String name,
        String prefix,
        String secretHash,
        List<String> scopes,
        boolean enabled,
        String createdBy,
        String createdAt,
        String lastUsedAt,
        String revokedAt) {

    public ApiKey {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(tenantId, "tenantId");
        Objects.requireNonNull(name, "name");
        Objects.requireNonNull(prefix, "prefix");
        Objects.requireNonNull(secretHash, "secretHash");
        scopes = scopes == null ? List.of() : List.copyOf(scopes);
        createdBy = createdBy == null ? "" : createdBy;
        createdAt = createdAt == null ? "" : createdAt;
        lastUsedAt = lastUsedAt == null ? "" : lastUsedAt;
        revokedAt = revokedAt == null ? "" : revokedAt;
    }

    public boolean revoked() {
        return !revokedAt.isBlank();
    }

    public ApiKey rotated(String nextPrefix, String nextHash) {
        return new ApiKey(id, tenantId, name, nextPrefix, nextHash, scopes,
                true, createdBy, createdAt, lastUsedAt, "");
    }

    public ApiKey revoke(String now) {
        return new ApiKey(id, tenantId, name, prefix, secretHash, scopes,
                false, createdBy, createdAt, lastUsedAt, now);
    }
}

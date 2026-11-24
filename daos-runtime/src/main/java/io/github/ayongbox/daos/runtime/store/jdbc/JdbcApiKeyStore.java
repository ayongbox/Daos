package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.runtime.apikey.ApiKey;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

/**
 * 开放 API 密钥仓储。按租户隔离，密钥摘要与元数据统一放在 payload。
 */
public final class JdbcApiKeyStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcApiKeyStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    public List<ApiKey> list(String tenantId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_api_key WHERE tenant_id = ?"
                                + " ORDER BY created_at DESC, key_id DESC",
                        String.class, tenantId)
                .stream()
                .map(payload -> codec.read(payload, ApiKey.class))
                .toList();
    }

    public Optional<ApiKey> find(String tenantId, String id) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_api_key WHERE tenant_id = ? AND key_id = ?",
                        String.class, tenantId, id)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, ApiKey.class));
    }

    public void save(ApiKey key) {
        try {
            int updated = jdbc.update(
                    "UPDATE daos_api_key SET payload = ? WHERE tenant_id = ? AND key_id = ?",
                    codec.write(key), key.tenantId(), key.id());
            if (updated == 0) {
                jdbc.update(
                        "INSERT INTO daos_api_key (tenant_id, key_id, created_at, payload)"
                                + " VALUES (?, ?, ?, ?)",
                        key.tenantId(), key.id(), key.createdAt(), codec.write(key));
            }
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("API 密钥已存在: " + key.id(), e);
        }
    }
}

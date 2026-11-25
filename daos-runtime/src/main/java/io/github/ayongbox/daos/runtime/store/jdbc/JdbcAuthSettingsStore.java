package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.runtime.tenant.AuthSettings;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Optional;

/**
 * 租户认证设置仓储。每个租户一条记录，OIDC 配置随 payload 保存。
 */
public final class JdbcAuthSettingsStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcAuthSettingsStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    public Optional<AuthSettings> find(String tenantId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_auth_setting WHERE tenant_id = ?",
                        String.class, tenantId)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, AuthSettings.class));
    }

    public void save(AuthSettings settings) {
        try {
            int updated = jdbc.update(
                    "UPDATE daos_auth_setting SET payload = ?, updated_at = ?"
                            + " WHERE tenant_id = ?",
                    codec.write(settings), settings.updatedAt(), settings.tenantId());
            if (updated == 0) {
                jdbc.update(
                        "INSERT INTO daos_auth_setting (tenant_id, updated_at, payload)"
                                + " VALUES (?, ?, ?)",
                        settings.tenantId(), settings.updatedAt(), codec.write(settings));
            }
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("认证设置已存在: " + settings.tenantId(), e);
        }
    }
}

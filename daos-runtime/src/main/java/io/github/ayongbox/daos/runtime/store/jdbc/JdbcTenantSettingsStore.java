package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.runtime.tenant.TenantSettings;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.Optional;

/**
 * 租户设置仓储。每个租户一条记录，payload 保存完整设置。
 */
public final class JdbcTenantSettingsStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcTenantSettingsStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    public Optional<TenantSettings> find(String tenantId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_tenant_setting WHERE tenant_id = ?",
                        String.class, tenantId)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, TenantSettings.class));
    }

    public void save(TenantSettings settings) {
        try {
            int updated = jdbc.update(
                    "UPDATE daos_tenant_setting SET payload = ?, updated_at = ?"
                            + " WHERE tenant_id = ?",
                    codec.write(settings), settings.updatedAt(), settings.tenantId());
            if (updated == 0) {
                jdbc.update(
                        "INSERT INTO daos_tenant_setting (tenant_id, updated_at, payload)"
                                + " VALUES (?, ?, ?)",
                        settings.tenantId(), settings.updatedAt(), codec.write(settings));
            }
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("租户设置已存在: " + settings.tenantId(), e);
        }
    }
}

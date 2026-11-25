package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;
import io.github.ayongbox.daos.core.spi.BusinessDomainStore;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

/**
 * 业务域仓储的数据库实现。按「租户 + 业务域编码」覆盖写入，软删除保留历史行。
 */
public final class JdbcBusinessDomainStore implements BusinessDomainStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcBusinessDomainStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    @Override
    public Optional<BusinessDomain> find(String tenantId, String code) {
        return payloads("SELECT payload FROM daos_business_domain WHERE tenant_id = ? AND code = ?",
                tenantId, code)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, BusinessDomain.class));
    }

    @Override
    public List<BusinessDomain> findByTenant(String tenantId) {
        return payloads("SELECT payload FROM daos_business_domain WHERE tenant_id = ?", tenantId)
                .stream()
                .map(payload -> codec.read(payload, BusinessDomain.class))
                .toList();
    }

    @Override
    public void save(BusinessDomain domain) {
        String payload = codec.write(domain);
        int updated = jdbc.update(
                "UPDATE daos_business_domain SET deleted = ?, updated_at = ?, payload = ?"
                        + " WHERE tenant_id = ? AND code = ?",
                domain.deleted(), domain.updatedAt(), payload,
                domain.tenantId(), domain.code());
        if (updated == 0) {
            insert("INSERT INTO daos_business_domain (tenant_id, code, deleted, updated_at, payload)"
                            + " VALUES (?, ?, ?, ?, ?)",
                    domain.tenantId(), domain.code(), domain.deleted(),
                    domain.updatedAt(), payload);
        }
    }

    private void insert(String sql, Object... args) {
        try {
            jdbc.update(sql, args);
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("业务域数据写入冲突", e);
        }
    }

    private List<String> payloads(String sql, Object... args) {
        return jdbc.queryForList(sql, String.class, args);
    }
}

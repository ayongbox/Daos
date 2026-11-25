package io.github.ayongbox.daos.runtime.businessdomain;

import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;
import io.github.ayongbox.daos.core.spi.BusinessDomainStore;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 内存业务域仓储，按「租户 + 业务域编码」覆盖写入。单测用，生产实现见 JdbcBusinessDomainStore。
 */
public final class InMemoryBusinessDomainStore implements BusinessDomainStore {

    private final Map<String, BusinessDomain> domains = new ConcurrentHashMap<>();

    @Override
    public Optional<BusinessDomain> find(String tenantId, String code) {
        return Optional.ofNullable(domains.get(key(tenantId, code)));
    }

    @Override
    public List<BusinessDomain> findByTenant(String tenantId) {
        return domains.values().stream()
                .filter(domain -> domain.tenantId().equals(tenantId))
                .toList();
    }

    @Override
    public void save(BusinessDomain domain) {
        domains.put(key(domain.tenantId(), domain.code()), domain);
    }

    private String key(String tenantId, String code) {
        return tenantId + ":" + code;
    }
}

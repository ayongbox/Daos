package io.github.ayongbox.daos.core.spi;

import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;

import java.util.List;
import java.util.Optional;

/**
 * 业务域仓储。业务域以租户为隔离边界，同一租户内编码唯一。
 */
public interface BusinessDomainStore {

    Optional<BusinessDomain> find(String tenantId, String code);

    List<BusinessDomain> findByTenant(String tenantId);

    /**
     * 按「租户 + 业务域编码」覆盖写入。重复保存视为同一业务域的新版本，软删除的业务域会被复活。
     */
    void save(BusinessDomain domain);
}

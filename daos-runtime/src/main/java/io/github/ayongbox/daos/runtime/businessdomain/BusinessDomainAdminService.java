package io.github.ayongbox.daos.runtime.businessdomain;

import io.github.ayongbox.daos.core.metadata.businessdomain.BusinessDomain;
import io.github.ayongbox.daos.core.spi.BusinessDomainStore;

import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/**
 * 业务域管理。租户级业务域的查询、创建、更新与软删除，编码在租户内唯一且创建后不可修改。
 */
public final class BusinessDomainAdminService {

    private final BusinessDomainStore domainStore;
    private final Clock clock;

    public BusinessDomainAdminService(BusinessDomainStore domainStore) {
        this(domainStore, Clock.systemUTC());
    }

    public BusinessDomainAdminService(BusinessDomainStore domainStore, Clock clock) {
        this.domainStore = Objects.requireNonNull(domainStore, "domainStore");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    /**
     * 返回租户下未删除的业务域，按 sort 升序、同 sort 按 code 稳定排序。
     */
    public List<BusinessDomain> list(String tenantId) {
        requireText(tenantId, "tenantId");
        return domainStore.findByTenant(tenantId).stream()
                .filter(domain -> !domain.deleted())
                .sorted(Comparator.comparingInt(BusinessDomain::sort)
                        .thenComparing(BusinessDomain::code))
                .toList();
    }

    /**
     * 创建业务域。编码已存在且未删除时拒绝；同编码曾被软删除时复活并沿用原审计信息。
     */
    public BusinessDomain create(String tenantId, String operator, String code, String name,
            Integer sortOrder) {
        requireText(tenantId, "tenantId");
        requireText(operator, "operator");
        requireText(code, "code");
        requireText(name, "name");

        Optional<BusinessDomain> existing = domainStore.find(tenantId, code)
                .filter(domain -> !domain.deleted());
        if (existing.isPresent()) {
            throw new IllegalArgumentException("业务域编码已存在: " + code);
        }
        Optional<BusinessDomain> deleted = domainStore.find(tenantId, code);
        String now = now();
        BusinessDomain domain = new BusinessDomain(
                tenantId, code, name,
                sortOrder != null ? sortOrder : deleted.map(BusinessDomain::sort).orElse(0),
                deleted.map(BusinessDomain::createdBy).orElse(operator),
                deleted.map(BusinessDomain::createdAt).orElse(now),
                operator, now, false, 1);
        domainStore.save(domain);
        return domain;
    }

    /**
     * 更新业务域。name / sortOrder 为 null 时沿用原值；编码不可修改。
     */
    public BusinessDomain update(String tenantId, String operator, String code,
            String name, Integer sortOrder) {
        requireText(tenantId, "tenantId");
        requireText(operator, "operator");
        requireText(code, "code");

        BusinessDomain existing = requireActive(tenantId, code);
        String newName = name != null ? name : existing.name();
        if (newName.isBlank()) {
            throw new IllegalArgumentException("业务域名称不能为空");
        }
        BusinessDomain domain = new BusinessDomain(
                tenantId, code, newName,
                sortOrder != null ? sortOrder : existing.sort(),
                existing.createdBy(), existing.createdAt(), operator, now(),
                false, existing.schemaVersion());
        domainStore.save(domain);
        return domain;
    }

    /**
     * 软删除业务域。不校验应用关联，被引用的编码删除后应用暂列未知分组（以编码标识）殿后展示，同编码重建后自动归回。
     */
    public void delete(String tenantId, String operator, String code) {
        requireText(tenantId, "tenantId");
        requireText(operator, "operator");
        requireText(code, "code");

        BusinessDomain existing = requireActive(tenantId, code);
        domainStore.save(new BusinessDomain(
                tenantId, code, existing.name(), existing.sort(),
                existing.createdBy(), existing.createdAt(), operator, now(),
                true, existing.schemaVersion()));
    }

    private BusinessDomain requireActive(String tenantId, String code) {
        return domainStore.find(tenantId, code)
                .filter(domain -> !domain.deleted())
                .orElseThrow(() -> new IllegalArgumentException("业务域不存在: " + code));
    }

    private String now() {
        return Instant.now(clock).toString();
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " 不能为空");
        }
    }
}

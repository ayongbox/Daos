package io.github.ayongbox.daos.core.metadata.businessdomain;

import io.github.ayongbox.daos.core.metadata.common.AuditInfo;

import java.util.Objects;
import java.util.regex.Pattern;

/**
 * 业务域。租户级应用分组维度，应用通过 {@code domain} 引用其 code。
 *
 * <p>code 创建后不可修改（应用以 code 引用）；删除为软删，应用引用的 code 不存在时暂列未知分组（以编码标识）殿后展示，同编码重建后自动归回。</p>
 */
public record BusinessDomain(
        String tenantId,
        String code,
        String name,
        int sort,
        String createdBy,
        String createdAt,
        String updatedBy,
        String updatedAt,
        boolean deleted,
        int schemaVersion) implements AuditInfo {

    private static final Pattern CODE_PATTERN = Pattern.compile("[a-z0-9-]+");

    public BusinessDomain {
        Objects.requireNonNull(tenantId, "tenantId");
        Objects.requireNonNull(code, "code");
        Objects.requireNonNull(name, "name");
        if (!CODE_PATTERN.matcher(code).matches()) {
            throw new IllegalArgumentException("业务域编码不合法: " + code + "，要求 [a-z0-9-]+");
        }
        if (name.isBlank()) {
            throw new IllegalArgumentException("业务域名称不能为空");
        }
        schemaVersion = schemaVersion == 0 ? 1 : schemaVersion;
    }
}

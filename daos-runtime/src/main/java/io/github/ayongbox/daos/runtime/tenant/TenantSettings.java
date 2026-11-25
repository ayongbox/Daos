package io.github.ayongbox.daos.runtime.tenant;

/**
 * 租户基础设置。租户标识创建后不可改，名称、时区与默认语言可维护。
 */
public record TenantSettings(
        String tenantId,
        String name,
        String timezone,
        String language,
        String updatedBy,
        String updatedAt) {

    public static final String DEFAULT_TIMEZONE = "Asia/Shanghai";
    public static final String DEFAULT_LANGUAGE = "简体中文";

    public static TenantSettings defaults(String tenantId) {
        return new TenantSettings(
                tenantId, tenantId, DEFAULT_TIMEZONE, DEFAULT_LANGUAGE, null, null);
    }

    public TenantSettings updated(
            String name, String timezone, String language, String operator, String now) {
        return new TenantSettings(tenantId, name, timezone, language, operator, now);
    }
}

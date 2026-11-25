package io.github.ayongbox.daos.runtime.tenant;

/**
 * 租户认证设置。本地账密固定启用；OIDC 配置仅在启用时要求完整。
 *
 * <p>clientSecret 仅在服务内部持有，管理端响应只暴露是否已配置。</p>
 */
public record AuthSettings(
        String tenantId,
        boolean oidcEnabled,
        String providerName,
        String issuerUrl,
        String clientId,
        String clientSecret,
        String updatedBy,
        String updatedAt) {

    public static AuthSettings defaults(String tenantId) {
        return new AuthSettings(tenantId, false, "", "", "", "", null, null);
    }

    public AuthSettings updated(
            boolean oidcEnabled,
            String providerName,
            String issuerUrl,
            String clientId,
            String clientSecret,
            String operator,
            String now) {
        return new AuthSettings(
                tenantId, oidcEnabled, providerName, issuerUrl, clientId, clientSecret,
                operator, now);
    }

    public boolean hasClientSecret() {
        return clientSecret != null && !clientSecret.isBlank();
    }
}

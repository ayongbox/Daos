package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.tenant.AuthSettings;
import io.github.ayongbox.daos.runtime.tenant.AuthSettingsService;
import io.github.ayongbox.daos.runtime.tenant.AuthSettingsService.TestResult;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Objects;

import static io.github.ayongbox.daos.web.admin.AdminSessions.operator;
import static io.github.ayongbox.daos.web.admin.AdminSessions.session;

/**
 * 租户认证设置。本地账密固定启用，OIDC 配置可读写并支持真实连通性测试。
 *
 * <p>响应永不包含明文 Client Secret，只返回是否已配置。</p>
 */
@RestController
@RequestMapping("/api/admin/auth-settings")
public class AuthSettingsAdminController {

    private static final String CALLBACK_PATH = "/api/auth/oidc/callback";

    private final AuthSettingsService authSettingsService;

    public AuthSettingsAdminController(AuthSettingsService authSettingsService) {
        this.authSettingsService = Objects.requireNonNull(authSettingsService);
    }

    @GetMapping
    public R<AuthSettingsView> get(HttpServletRequest request) {
        Session session = session(request);
        return R.ok(AuthSettingsView.of(
                authSettingsService.get(session.tenantId()), callbackUrl(request)));
    }

    @PutMapping
    public R<AuthSettingsView> update(
            @RequestBody UpdateAuthSettingsRequest body, HttpServletRequest request) {
        Session session = session(request);
        AuthSettings updated = authSettingsService.update(
                session.tenantId(), operator(session), body.oidcEnabled(),
                body.providerName(), body.issuerUrl(), body.clientId(), body.clientSecret());
        return R.ok(AuthSettingsView.of(updated, callbackUrl(request)));
    }

    @PostMapping("/test")
    public R<TestResult> test(@RequestBody TestConnectionRequest body) {
        return R.ok(authSettingsService.testConnection(body.issuerUrl()));
    }

    /**
     * 回调地址按实际访问来源生成，兼容反向代理的 Forwarded 头。
     */
    private static String callbackUrl(HttpServletRequest request) {
        String proto = firstHeader(request, "X-Forwarded-Proto");
        if (proto == null || proto.isBlank()) {
            proto = request.getScheme();
        }
        String host = firstHeader(request, "X-Forwarded-Host");
        if (host == null || host.isBlank()) {
            host = request.getServerName();
            int port = request.getServerPort();
            boolean defaultPort = ("http".equalsIgnoreCase(proto) && port == 80)
                    || ("https".equalsIgnoreCase(proto) && port == 443);
            if (!defaultPort) {
                host = host + ":" + port;
            }
        }
        return proto + "://" + host + CALLBACK_PATH;
    }

    private static String firstHeader(HttpServletRequest request, String name) {
        String value = request.getHeader(name);
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.split(",")[0].trim();
    }

    public record UpdateAuthSettingsRequest(
            boolean oidcEnabled,
            String providerName,
            String issuerUrl,
            String clientId,
            String clientSecret) {
    }

    public record TestConnectionRequest(String issuerUrl) {
    }

    public record AuthSettingsView(
            boolean localPasswordEnabled,
            boolean oidcEnabled,
            String providerName,
            String issuerUrl,
            String clientId,
            boolean hasClientSecret,
            String callbackUrl,
            String updatedBy,
            String updatedAt) {

        static AuthSettingsView of(AuthSettings settings, String callbackUrl) {
            return new AuthSettingsView(
                    true, settings.oidcEnabled(), settings.providerName(), settings.issuerUrl(),
                    settings.clientId(), settings.hasClientSecret(), callbackUrl,
                    settings.updatedBy(), settings.updatedAt());
        }
    }
}

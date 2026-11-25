package io.github.ayongbox.daos.runtime.tenant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditOutcome;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcAuthSettingsStore;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;

/**
 * 租户认证设置读写与 OIDC 连通性测试。
 *
 * <p>本地账密固定启用；OIDC 只保存配置，测试连接会真实请求 IdP 发现文档。</p>
 */
public final class AuthSettingsService {

    private final JdbcAuthSettingsStore store;
    private final AuditLog auditLog;
    private final Clock clock;
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();
    private final ObjectMapper mapper = new ObjectMapper();

    public AuthSettingsService(
            JdbcAuthSettingsStore store, AuditLog auditLog, Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.auditLog = Objects.requireNonNull(auditLog, "auditLog");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public AuthSettings get(String tenantId) {
        return store.find(tenantId).orElseGet(() -> AuthSettings.defaults(tenantId));
    }

    public AuthSettings update(
            String tenantId,
            String operator,
            boolean oidcEnabled,
            String providerName,
            String issuerUrl,
            String clientId,
            String clientSecret) {
        AuthSettings current = get(tenantId);
        String name = providerName == null ? "" : providerName.trim();
        String issuer = issuerUrl == null ? "" : issuerUrl.trim();
        String client = clientId == null ? "" : clientId.trim();
        String secret = clientSecret == null ? "" : clientSecret.trim();

        if (oidcEnabled) {
            if (name.isEmpty()) {
                throw new IllegalArgumentException("提供商名称不能为空");
            }
            if (client.isEmpty()) {
                throw new IllegalArgumentException("Client ID 不能为空");
            }
            issuer = requireIssuer(issuer);
            if (secret.isEmpty() && !current.hasClientSecret()) {
                throw new IllegalArgumentException("首次启用 OIDC 需要填写 Client Secret");
            }
        } else if (!issuer.isEmpty()) {
            issuer = requireIssuer(issuer);
        }

        String nextSecret = secret.isEmpty() ? current.clientSecret() : secret;
        String now = Instant.now(clock).toString();
        AuthSettings updated = current.updated(
                oidcEnabled, name, issuer, client, nextSecret, operator, now);
        store.save(updated);
        auditLog.record(
                tenantId, null, operator, AuditAction.UPDATE, ResourceType.APP, tenantId,
                AuditOutcome.SUCCESS, "更新认证设置",
                Map.of("oidcEnabled", oidcEnabled, "issuerUrl", issuer));
        return updated;
    }

    /**
     * 真实请求 IdP 的 OpenID 发现文档。失败以结果返回，不抛异常。
     */
    public TestResult testConnection(String issuerUrl) {
        String issuer = requireIssuer(issuerUrl);
        URI endpoint = URI.create(issuer + "/.well-known/openid-configuration");
        long started = System.nanoTime();
        try {
            HttpRequest request = HttpRequest.newBuilder(endpoint)
                    .timeout(Duration.ofSeconds(6))
                    .header("Accept", "application/json")
                    .GET()
                    .build();
            HttpResponse<String> response = client.send(
                    request, HttpResponse.BodyHandlers.ofString());
            long latency = elapsedMillis(started);
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                return new TestResult(false, "IdP 返回 HTTP " + response.statusCode(), latency);
            }
            JsonNode document = mapper.readTree(response.body());
            if (!document.hasNonNull("issuer")) {
                return new TestResult(false, "发现文档缺少 issuer 字段", latency);
            }
            if (!document.hasNonNull("authorization_endpoint")) {
                return new TestResult(false, "发现文档缺少 authorization_endpoint 字段", latency);
            }
            return new TestResult(true, "IdP 连接成功", latency);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return new TestResult(false, "连接被中断", elapsedMillis(started));
        } catch (Exception e) {
            String detail = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            return new TestResult(false, "无法连接 IdP：" + detail, elapsedMillis(started));
        }
    }

    private static String requireIssuer(String value) {
        String issuer = value == null ? "" : value.trim();
        if (issuer.isEmpty()) {
            throw new IllegalArgumentException("Issuer URL 不能为空");
        }
        URI uri;
        try {
            uri = URI.create(issuer);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Issuer URL 格式不正确");
        }
        String scheme = uri.getScheme();
        boolean supported = scheme != null
                && (scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"));
        if (!supported || uri.getHost() == null) {
            throw new IllegalArgumentException("Issuer URL 必须是 http/https 绝对地址");
        }
        return issuer.endsWith("/") ? issuer.substring(0, issuer.length() - 1) : issuer;
    }

    private static long elapsedMillis(long startedNanos) {
        return Math.max(0, (System.nanoTime() - startedNanos) / 1_000_000);
    }

    public record TestResult(boolean ok, String message, long latencyMs) {
    }
}

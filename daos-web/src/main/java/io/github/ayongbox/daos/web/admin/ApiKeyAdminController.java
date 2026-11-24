package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.apikey.ApiKey;
import io.github.ayongbox.daos.runtime.apikey.ApiKeyAdminService;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;

import static io.github.ayongbox.daos.web.admin.AdminSessions.operator;
import static io.github.ayongbox.daos.web.admin.AdminSessions.session;

/**
 * 开放 API 密钥管理。明文密钥只在创建与轮换响应中出现一次。
 */
@RestController
@RequestMapping("/api/admin/api-keys")
public class ApiKeyAdminController {

    private final ApiKeyAdminService apiKeyAdminService;

    public ApiKeyAdminController(ApiKeyAdminService apiKeyAdminService) {
        this.apiKeyAdminService = Objects.requireNonNull(apiKeyAdminService);
    }

    @GetMapping
    public R<List<ApiKeyView>> list(HttpServletRequest request) {
        Session session = session(request);
        return R.ok(apiKeyAdminService.list(session.tenantId()).stream()
                .map(ApiKeyView::of)
                .toList());
    }

    @PostMapping
    public R<SecretResponse> create(
            @RequestBody CreateApiKeyRequest body, HttpServletRequest request) {
        Session session = session(request);
        ApiKeyAdminService.CreatedKey created = apiKeyAdminService.create(
                session.tenantId(), operator(session), body.name(), body.scopes());
        return R.ok(new SecretResponse(ApiKeyView.of(created.key()), created.secret()));
    }

    @PostMapping("/{id}/rotate")
    public R<SecretResponse> rotate(
            @PathVariable String id, HttpServletRequest request) {
        Session session = session(request);
        ApiKeyAdminService.CreatedKey rotated = apiKeyAdminService.rotate(
                session.tenantId(), operator(session), id);
        return R.ok(new SecretResponse(ApiKeyView.of(rotated.key()), rotated.secret()));
    }

    @PostMapping("/{id}/revoke")
    public R<ApiKeyView> revoke(
            @PathVariable String id, HttpServletRequest request) {
        Session session = session(request);
        return R.ok(ApiKeyView.of(apiKeyAdminService.revoke(
                session.tenantId(), operator(session), id)));
    }

    public record CreateApiKeyRequest(String name, List<String> scopes) {
    }

    public record SecretResponse(ApiKeyView key, String secret) {
    }

    public record ApiKeyView(
            String id,
            String name,
            String prefix,
            List<String> scopes,
            boolean enabled,
            String createdBy,
            String createdAt,
            String lastUsedAt,
            String revokedAt) {

        static ApiKeyView of(ApiKey key) {
            return new ApiKeyView(
                    key.id(), key.name(), key.prefix(), key.scopes(), key.enabled(),
                    key.createdBy(), key.createdAt(), key.lastUsedAt(), key.revokedAt());
        }
    }
}

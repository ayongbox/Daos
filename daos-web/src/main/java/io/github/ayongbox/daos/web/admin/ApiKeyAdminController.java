package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.runtime.apikey.ApiKey;
import io.github.ayongbox.daos.runtime.apikey.ApiKeyAdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;

import static io.github.ayongbox.daos.web.auth.AdminSessions.operator;
import static io.github.ayongbox.daos.web.auth.AdminSessions.session;

/**
 * 开放 API 密钥管理。明文密钥只在创建与轮换响应中出现一次。
 */
@Tag(name = "密钥管理")
@RestController
@RequestMapping("/api/admin/api-keys")
public class ApiKeyAdminController {

    private final ApiKeyAdminService apiKeyAdminService;
    private final IdentityStore identityStore;

    public ApiKeyAdminController(ApiKeyAdminService apiKeyAdminService, IdentityStore identityStore) {
        this.apiKeyAdminService = Objects.requireNonNull(apiKeyAdminService);
        this.identityStore = Objects.requireNonNull(identityStore);
    }

    /**
     * 解析成员展示名：优先 displayName，其次 username，都缺失回退原成员 id。
     */
    private String resolveName(String tenantId, String memberId) {
        if (memberId == null || memberId.isBlank()) {
            return memberId == null ? "" : memberId;
        }
        return identityStore.findMember(tenantId, memberId)
                .map(ApiKeyAdminController::displayNameOf)
                .orElse(memberId);
    }

    private static String displayNameOf(OrgMember member) {
        if (member.displayName() != null && !member.displayName().isBlank()) {
            return member.displayName();
        }
        return member.username();
    }

    @Operation(summary = "查询密钥列表")
    @GetMapping
    public R<List<ApiKeyView>> list(HttpServletRequest request) {
        Session session = session(request);
        String tenantId = session.tenantId();
        return R.ok(apiKeyAdminService.list(tenantId).stream()
                .map(key -> ApiKeyView.of(key, resolveName(tenantId, key.createdBy())))
                .toList());
    }

    @Operation(summary = "创建密钥")
    @PostMapping
    public R<SecretResponse> create(
            @RequestBody CreateApiKeyRequest body, HttpServletRequest request) {
        Session session = session(request);
        ApiKeyAdminService.CreatedKey created = apiKeyAdminService.create(
                session.tenantId(), operator(session), body.name(), body.scopes());
        return R.ok(new SecretResponse(
                ApiKeyView.of(created.key(), resolveName(session.tenantId(), created.key().createdBy())),
                created.secret()));
    }

    @Operation(summary = "轮换密钥")
    @PostMapping("/{id}/rotate")
    public R<SecretResponse> rotate(
            @PathVariable String id, HttpServletRequest request) {
        Session session = session(request);
        ApiKeyAdminService.CreatedKey rotated = apiKeyAdminService.rotate(
                session.tenantId(), operator(session), id);
        return R.ok(new SecretResponse(
                ApiKeyView.of(rotated.key(), resolveName(session.tenantId(), rotated.key().createdBy())),
                rotated.secret()));
    }

    @Operation(summary = "吊销密钥")
    @PostMapping("/{id}/revoke")
    public R<ApiKeyView> revoke(
            @PathVariable String id, HttpServletRequest request) {
        Session session = session(request);
        ApiKey revoked = apiKeyAdminService.revoke(session.tenantId(), operator(session), id);
        return R.ok(ApiKeyView.of(revoked, resolveName(session.tenantId(), revoked.createdBy())));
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
            String createdByName,
            String createdAt,
            String lastUsedAt,
            String revokedAt) {

        static ApiKeyView of(ApiKey key, String createdByName) {
            return new ApiKeyView(
                    key.id(), key.name(), key.prefix(), key.scopes(), key.enabled(),
                    key.createdBy(), createdByName, key.createdAt(), key.lastUsedAt(), key.revokedAt());
        }
    }
}

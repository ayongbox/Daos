package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.tenant.TenantSettings;
import io.github.ayongbox.daos.runtime.tenant.TenantSettingsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Objects;

import static io.github.ayongbox.daos.web.auth.AdminSessions.operator;
import static io.github.ayongbox.daos.web.auth.AdminSessions.session;

/**
 * 租户设置。租户标识只读，名称、时区与默认语言可维护。
 */
@Tag(name = "租户设置")
@RestController
@RequestMapping("/api/admin/tenant")
public class TenantAdminController {

    private final TenantSettingsService tenantSettingsService;

    public TenantAdminController(TenantSettingsService tenantSettingsService) {
        this.tenantSettingsService = Objects.requireNonNull(tenantSettingsService);
    }

    @Operation(summary = "获取租户设置")
    @GetMapping
    public R<TenantView> get(HttpServletRequest request) {
        Session session = session(request);
        return R.ok(TenantView.of(tenantSettingsService.get(session.tenantId())));
    }

    @Operation(summary = "更新租户设置")
    @PutMapping
    public R<TenantView> update(
            @RequestBody UpdateTenantRequest body, HttpServletRequest request) {
        Session session = session(request);
        TenantSettings updated = tenantSettingsService.update(
                session.tenantId(), operator(session), body.name(), body.timezone(), body.language());
        return R.ok(TenantView.of(updated));
    }

    public record UpdateTenantRequest(String name, String timezone, String language) {
    }

    public record TenantView(
            String tenantId,
            String name,
            String timezone,
            String language,
            String updatedBy,
            String updatedAt,
            QuotaView quota) {

        static TenantView of(TenantSettings settings) {
            return new TenantView(
                    settings.tenantId(), settings.name(), settings.timezone(), settings.language(),
                    settings.updatedBy(), settings.updatedAt(), QuotaView.community());
        }
    }

    /**
     * 社区版档位事实，只读展示；Plus 档位接入时由服务端替换。
     */
    public record QuotaView(
            String edition, String tier, String extensions, String deployment) {

        static QuotaView community() {
            return new QuotaView("社区版", "单实例档位", "无扩展包", "单 JVM · 单实例");
        }
    }
}

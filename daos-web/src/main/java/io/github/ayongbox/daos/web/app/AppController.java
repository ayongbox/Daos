package io.github.ayongbox.daos.web.app;

import io.github.ayongbox.baseon.core.context.SecurityUtil;
import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.baseon.core.secure.PermissionChecker;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.runtime.app.AppHealthService;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 应用列表与创建。创建应用不接受未登录请求，也不依赖应用级权限（此时应用尚不存在）。
 */
@Tag(name = "应用管理")
@RestController
@RequestMapping("/api/apps")
public class AppController {

    private final AppService appService;
    private final AppHealthService appHealthService;
    private final PermissionChecker permissionChecker;

    public AppController(
            AppService appService,
            AppHealthService appHealthService,
            PermissionChecker permissionChecker) {
        this.appService = appService;
        this.appHealthService = appHealthService;
        this.permissionChecker = permissionChecker;
    }

    @Operation(summary = "查询应用列表")
    @GetMapping
    public R<List<AppSummary>> list() {
        return R.ok(appService.listDrafts().stream()
                .map(app -> AppSummary.of(app, appService.releaseInfo(app)))
                .toList());
    }

    @Operation(summary = "创建新应用")
    @PostMapping
    public R<AppSummary> create(@RequestBody CreateAppRequest body, HttpServletRequest request) {
        Session session = session(request);
        SchemaApp app = appService.create(
                session.tenantId(), session.memberId(), session.username(),
                body.code(), body.displayName(), body.description(), body.icon(), body.domain());
        return R.ok(AppSummary.of(app, appService.releaseInfo(app)));
    }

    @Operation(summary = "删除指定应用")
    @DeleteMapping("/{appId}")
    public R<Void> delete(@PathVariable String appId) {
        if (!permissionChecker.hasPermission(appId, "app:delete")) {
            throw new AccessDeniedException("无权限执行 app:delete");
        }
        String operator = SecurityUtil.getUsername();
        appService.delete(appId, operator == null || operator.isBlank() ? "system" : operator);
        return R.ok(null);
    }

    /**
     * 应用设置：基本信息、存储与共享、配额占用、发布摘要与可选角色。
     */
    @Operation(summary = "查询应用设置")
    @GetMapping("/{appId}/settings")
    public R<AppService.AppSettings> settings(
            @PathVariable String appId, HttpServletRequest request) {
        requirePermission(appId, "app:view");
        return R.ok(appService.settings(session(request).tenantId(), appId));
    }

    /** 保存应用设置，要求设计权限；返回落地后的草稿供前端同步。 */
    @Operation(summary = "保存应用设置")
    @PutMapping("/{appId}/settings")
    public R<SchemaApp> saveSettings(
            @PathVariable String appId,
            @RequestBody AppService.SettingsCommand body,
            HttpServletRequest request) {
        requirePermission(appId, "app:design");
        Session session = session(request);
        return R.ok(appService.updateSettings(
                session.tenantId(), appId, session.username(), body));
    }

    /** 归档：应用中心隐藏、运行端只读，可恢复。 */
    @Operation(summary = "归档指定应用")
    @PostMapping("/{appId}/archive")
    public R<SchemaApp> archive(@PathVariable String appId, HttpServletRequest request) {
        requirePermission(appId, "app:design");
        return R.ok(appService.archive(appId, session(request).username()));
    }

    @Operation(summary = "恢复归档应用")
    @PostMapping("/{appId}/restore")
    public R<SchemaApp> restore(@PathVariable String appId, HttpServletRequest request) {
        requirePermission(appId, "app:design");
        return R.ok(appService.restore(appId, session(request).username()));
    }

    /**
     * 应用健康检查：未绑定数据源的页面、无效字段引用、未完成表单、权限问题与未发布改动。
     */
    @Operation(summary = "应用健康检查")
    @GetMapping("/{appId}/health")
    public R<AppHealthService.AppHealthReport> health(
            @PathVariable String appId, HttpServletRequest request) {
        if (!permissionChecker.hasPermission(appId, "app:view")) {
            throw new AccessDeniedException("无权限执行 app:view");
        }
        return R.ok(appHealthService.health(session(request).tenantId(), appId));
    }

    private void requirePermission(String appId, String permission) {
        if (!permissionChecker.hasPermission(appId, permission)) {
            throw new AccessDeniedException("无权限执行 " + permission);
        }
    }

    private static Session session(HttpServletRequest request) {
        Object value = request.getAttribute(SessionAuthInterceptor.SESSION_ATTRIBUTE);
        if (value instanceof Session session) {
            return session;
        }
        throw new IllegalStateException("未登录或会话已过期");
    }

    /**
     * 应用编码对普通用户不可见，可省略；省略时由服务端生成。domain 缺省归「未分类」。
     */
    public record CreateAppRequest(
            String code, String displayName, String description, String icon, String domain) {
    }

    public record AppSummary(
            String id,
            String code,
            String displayName,
            String description,
            String icon,
            String status,
            long activeReleaseVersion,
            boolean changedSinceRelease,
            int tableCount,
            String updatedAt,
            String owner,
            String domain,
            boolean archived) {

        static AppSummary of(SchemaApp app, AppService.ReleaseInfo release) {
            // 旧数据没有 owner 字段，读时回填为创建人，避免存量应用负责人为空。
            String owner = app.owner() == null || app.owner().isBlank() ? app.createdBy() : app.owner();
            boolean archived = app.archivedAt() != null && !app.archivedAt().isBlank();
            return new AppSummary(
                    app.id(), app.code(), app.displayName(), app.description(), app.icon(),
                    app.status().name(), release.activeReleaseVersion(),
                    release.changedSinceRelease(), app.tables().size(), app.updatedAt(),
                    owner, app.domain(), archived);
        }
    }
}

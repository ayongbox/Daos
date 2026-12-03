package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.permission.PermissionAdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;

import static io.github.ayongbox.daos.web.auth.AdminSessions.operator;
import static io.github.ayongbox.daos.web.auth.AdminSessions.session;

/**
 * 应用级权限与角色成员管理。
 */
@Tag(name = "权限管理")
@RestController
@RequestMapping("/api/admin/apps/{appId}/permissions")
public class AppPermissionAdminController {

    private final PermissionAdminService permissionAdminService;

    public AppPermissionAdminController(PermissionAdminService permissionAdminService) {
        this.permissionAdminService = Objects.requireNonNull(permissionAdminService);
    }

    @Operation(summary = "查询权限快照")
    @GetMapping
    public R<PermissionAdminService.Snapshot> snapshot(
            @PathVariable String appId, HttpServletRequest request) {
        Session session = session(request);
        return R.ok(permissionAdminService.snapshot(session.tenantId(), appId));
    }

    @Operation(summary = "创建应用角色")
    @PostMapping("/roles")
    public R<PermissionAdminService.RoleSummary> createRole(
            @PathVariable String appId,
            @RequestBody CreateRoleRequest body,
            HttpServletRequest request) {
        Session session = session(request);
        return R.ok(permissionAdminService.createRole(
                session.tenantId(), operator(session), appId, body.code(), body.name()));
    }

    @Operation(summary = "设置角色成员")
    @PutMapping("/roles/{roleId}/members")
    public R<PermissionAdminService.Snapshot> setMembers(
            @PathVariable String appId,
            @PathVariable String roleId,
            @RequestBody SetMembersRequest body,
            HttpServletRequest request) {
        Session session = session(request);
        return R.ok(permissionAdminService.setRoleMembers(
                session.tenantId(), operator(session), appId, roleId, body.memberIds()));
    }

    @Operation(summary = "保存权限规则")
    @PutMapping("/roles/{roleId}/rules/{tableCode}")
    public R<PermissionAdminService.Snapshot> saveRule(
            @PathVariable String appId,
            @PathVariable String roleId,
            @PathVariable String tableCode,
            @RequestBody PermissionAdminService.RuleCommand body,
            HttpServletRequest request) {
        Session session = session(request);
        return R.ok(permissionAdminService.saveRule(
                session.tenantId(), operator(session), appId, roleId, tableCode, body));
    }

    public record CreateRoleRequest(String code, String name) {
    }

    public record SetMembersRequest(List<String> memberIds) {
    }
}

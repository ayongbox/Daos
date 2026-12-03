package io.github.ayongbox.daos.web.release;

import io.github.ayongbox.baseon.core.context.SecurityUtil;
import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.baseon.core.secure.PermissionChecker;
import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.migration.MigrationRecord;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 应用结构管理：保存草稿、预览迁移、执行发布、回滚与查看历史。
 *
 * <p>设计与回滚要求 {@code app:design} 权限，执行发布要求 {@code app:publish} 权限；
 * 迁移执行与回滚以当前登录用户记录操作人。</p>
 */
@Tag(name = "结构演进")
@RestController
@RequestMapping("/api/apps/{appId}/schema")
public class SchemaEvolutionController {

    private static final String DESIGN_PERMISSION = "app:design";
    private static final String PUBLISH_PERMISSION = "app:publish";

    private final MetadataStore metadataStore;
    private final SchemaEvolutionService evolutionService;
    private final PermissionChecker permissionChecker;

    public SchemaEvolutionController(
            MetadataStore metadataStore,
            SchemaEvolutionService evolutionService,
            PermissionChecker permissionChecker) {
        this.metadataStore = metadataStore;
        this.evolutionService = evolutionService;
        this.permissionChecker = permissionChecker;
    }

    @Operation(summary = "查询应用草稿")
    @GetMapping("/draft")
    public R<SchemaApp> draft(@PathVariable String appId) {
        requireDesign(appId);
        return R.ok(metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用草稿不存在: " + appId)));
    }

    @Operation(summary = "保存应用草稿")
    @PutMapping("/draft")
    public R<Void> saveDraft(@PathVariable String appId, @RequestBody SchemaApp draft) {
        requireDesign(appId);
        if (!appId.equals(draft.id())) {
            throw new IllegalArgumentException("路径 appId 与草稿应用标识不一致");
        }
        metadataStore.saveDraft(draft);
        return R.ok();
    }

    @Operation(summary = "预览迁移计划")
    @GetMapping("/migrations/preview")
    public R<MigrationPlan> preview(@PathVariable String appId) {
        requireDesign(appId);
        return R.ok(evolutionService.preview(appId));
    }

    @Operation(summary = "查询迁移历史")
    @GetMapping("/migrations")
    public R<List<MigrationRecord>> history(@PathVariable String appId) {
        requireDesign(appId);
        return R.ok(evolutionService.history(appId));
    }

    @Operation(summary = "执行结构迁移")
    @PostMapping("/migrations")
    public R<MigrationRecord> apply(
            @PathVariable String appId, @RequestBody(required = false) PublishRequest body) {
        require(appId, PUBLISH_PERMISSION);
        return R.ok(evolutionService.apply(appId, operator(), body == null ? null : body.remark()));
    }

    @Operation(summary = "回滚迁移记录")
    @PostMapping("/migrations/{migrationId}/rollback")
    public R<Void> rollback(@PathVariable String appId, @PathVariable String migrationId) {
        require(appId, PUBLISH_PERMISSION);
        evolutionService.rollback(appId, migrationId, operator());
        return R.ok();
    }

    private void requireDesign(String appId) {
        require(appId, DESIGN_PERMISSION);
    }

    private void require(String appId, String permission) {
        if (!permissionChecker.hasPermission(appId, permission)) {
            throw new AccessDeniedException("无权限执行 " + permission);
        }
    }

    private static String operator() {
        String username = SecurityUtil.getUsername();
        return username == null || username.isBlank() ? "system" : username;
    }
}

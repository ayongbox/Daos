package io.github.ayongbox.daos.web.release;

import io.github.ayongbox.baseon.core.context.SecurityUtil;
import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.baseon.core.secure.PermissionChecker;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.engine.ReleaseExecutionService;
import io.github.ayongbox.daos.runtime.engine.ReleasePreflightService;
import io.github.ayongbox.daos.runtime.engine.SchemaEvolutionService;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;
import io.github.ayongbox.daos.web.auth.SessionAuthInterceptor;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;

/** 发布预检、持久化任务、版本列表及同源回滚预览。 */
@Tag(name = "发布管理")
@RestController
@RequestMapping("/api/apps/{appId}/releases")
public class ReleaseController {

    private static final String DESIGN_PERMISSION = "app:design";
    private static final String PUBLISH_PERMISSION = "app:publish";

    private final SnapshotStore snapshotStore;
    private final SchemaEvolutionService evolutionService;
    private final PermissionChecker permissionChecker;
    private final ReleasePreflightService preflightService;
    private final ReleaseExecutionService executionService;

    /** 兼容只使用版本列表与旧同步回滚的既有测试装配。 */
    public ReleaseController(
            SnapshotStore snapshotStore,
            SchemaEvolutionService evolutionService,
            PermissionChecker permissionChecker) {
        this(snapshotStore, evolutionService, permissionChecker, null, null);
    }

    @Autowired
    public ReleaseController(
            SnapshotStore snapshotStore,
            SchemaEvolutionService evolutionService,
            PermissionChecker permissionChecker,
            ReleasePreflightService preflightService,
            ReleaseExecutionService executionService) {
        this.snapshotStore = snapshotStore;
        this.evolutionService = evolutionService;
        this.permissionChecker = permissionChecker;
        this.preflightService = preflightService;
        this.executionService = executionService;
    }

    @Operation(summary = "查询版本列表")
    @GetMapping
    public R<List<ReleaseView>> list(@PathVariable String appId) {
        require(appId, DESIGN_PERMISSION);
        return R.ok(versions(appId));
    }

    @Operation(summary = "执行发布预检")
    @GetMapping("/preflight")
    public R<ReleasePreflightService.PreflightReport> preflight(
            @PathVariable String appId,
            HttpServletRequest request) {
        require(appId, DESIGN_PERMISSION);
        boolean canPublish = permissionChecker.hasPermission(appId, PUBLISH_PERMISSION);
        return R.ok(requirePreflightService().preflight(session(request).tenantId(), appId, canPublish));
    }

    @Operation(summary = "创建发布任务")
    @PostMapping("/tasks")
    public R<ReleaseTaskView> start(
            @PathVariable String appId,
            @RequestBody StartRequest body,
            HttpServletRequest request) {
        require(appId, PUBLISH_PERMISSION);
        ReleaseTask task = requireExecutionService().start(
                session(request).tenantId(), appId, operator(),
                new ReleaseExecutionService.StartCommand(
                        body.expectedDraftHash(), body.expectedActiveSnapshotId(), body.remark(),
                        body.acknowledgedCheckCodes()));
        return R.ok(ReleaseTaskView.of(task));
    }

    @Operation(summary = "查询当前发布任务")
    @GetMapping("/tasks/current")
    public R<ReleaseTaskView> current(@PathVariable String appId) {
        require(appId, DESIGN_PERMISSION);
        return R.ok(requireExecutionService().findLatest(appId)
                .map(ReleaseTaskView::of)
                .orElse(null));
    }

    @Operation(summary = "查询发布任务详情")
    @GetMapping("/tasks/{taskId}")
    public R<ReleaseTaskView> task(@PathVariable String appId, @PathVariable String taskId) {
        require(appId, DESIGN_PERMISSION);
        return R.ok(ReleaseTaskView.of(requireTask(appId, taskId)));
    }

    @Operation(summary = "取消发布任务")
    @PostMapping("/tasks/{taskId}/cancel")
    public R<ReleaseTaskView> cancel(@PathVariable String appId, @PathVariable String taskId) {
        require(appId, PUBLISH_PERMISSION);
        requireTask(appId, taskId);
        return R.ok(ReleaseTaskView.of(requireExecutionService().cancel(taskId, operator())));
    }

    @Operation(summary = "重试发布任务")
    @PostMapping("/tasks/{taskId}/retry")
    public R<ReleaseTaskView> retry(
            @PathVariable String appId,
            @PathVariable String taskId,
            @RequestBody RetryRequest body) {
        require(appId, PUBLISH_PERMISSION);
        requireTask(appId, taskId);
        ReleaseTask task = requireExecutionService().retry(
                taskId, operator(), new ReleaseExecutionService.RetryCommand(
                        body.expectedActiveSnapshotId(), body.remark(), body.acknowledgedCheckCodes()));
        return R.ok(ReleaseTaskView.of(task));
    }

    @Operation(summary = "预览回滚变更")
    @GetMapping("/{releaseVersion}/rollback-preview")
    public R<SchemaEvolutionService.RollbackPreview> rollbackPreview(
            @PathVariable String appId,
            @PathVariable long releaseVersion) {
        require(appId, DESIGN_PERMISSION);
        return R.ok(evolutionService.rollbackPreview(appId, releaseVersion));
    }

    @Operation(summary = "执行版本回滚")
    @PostMapping("/{releaseVersion}/rollback")
    public R<List<ReleaseView>> rollback(
            @PathVariable String appId,
            @PathVariable long releaseVersion,
            @RequestBody RollbackRequest body) {
        require(appId, PUBLISH_PERMISSION);
        if (body.expectedActiveSnapshotId() == null || body.expectedActiveSnapshotId().isBlank()) {
            throw new IllegalArgumentException("expectedActiveSnapshotId 不能为空");
        }
        evolutionService.rollbackTo(
                appId, releaseVersion, body.expectedActiveSnapshotId(), operator());
        return R.ok(versions(appId));
    }

    private List<ReleaseView> versions(String appId) {
        String activeId = snapshotStore.findActive(appId)
                .map(SchemaSnapshot::snapshotId)
                .orElse(null);
        return snapshotStore.listByApp(appId).stream()
                .map(snapshot -> new ReleaseView(
                        snapshot.releaseVersion(), snapshot.snapshotId(), snapshot.contentHash(),
                        snapshot.createdBy(), snapshot.createdAt(), snapshot.remark(),
                        snapshot.snapshotId().equals(activeId)))
                .toList();
    }

    private ReleaseTask requireTask(String appId, String taskId) {
        ReleaseTask task = requireExecutionService().findById(taskId)
                .orElseThrow(() -> new IllegalArgumentException("发布任务不存在: " + taskId));
        if (!appId.equals(task.appId())) {
            throw new IllegalArgumentException("发布任务不属于当前应用");
        }
        return task;
    }

    private ReleasePreflightService requirePreflightService() {
        return Objects.requireNonNull(preflightService, "发布预检服务未配置");
    }

    private ReleaseExecutionService requireExecutionService() {
        return Objects.requireNonNull(executionService, "发布任务服务未配置");
    }

    private void require(String appId, String permission) {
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

    private static String operator() {
        String username = SecurityUtil.getUsername();
        return username == null || username.isBlank() ? "system" : username;
    }

    public record StartRequest(
            String expectedDraftHash,
            String expectedActiveSnapshotId,
            String remark,
            List<String> acknowledgedCheckCodes) { }

    public record RetryRequest(
            String expectedActiveSnapshotId,
            String remark,
            List<String> acknowledgedCheckCodes) { }

    public record RollbackRequest(String expectedActiveSnapshotId) { }

    public record ReleaseView(
            long releaseVersion,
            String snapshotId,
            String contentHash,
            String createdBy,
            String createdAt,
            String remark,
            boolean active) { }

    /** 不携带冻结 SchemaApp 与 MigrationPlan 的轮询视图。 */
    public record ReleaseTaskView(
            String taskId,
            String appId,
            String draftHash,
            String activeSnapshotId,
            long targetVersion,
            ReleaseTask.Status status,
            ReleaseTask.Phase phase,
            int currentSqlIndex,
            int totalSql,
            String remark,
            String operator,
            String retryOf,
            boolean cancelRequested,
            ReleaseTask.RecoveryStatus recoveryStatus,
            String error,
            String compensationError,
            String publishedSnapshotId,
            Long publishedVersion,
            String createdAt,
            String startedAt,
            String finishedAt,
            List<ReleaseTask.Acknowledgement> acknowledgements,
            List<ReleaseTask.Event> events) {

        public static ReleaseTaskView of(ReleaseTask task) {
            return new ReleaseTaskView(
                    task.taskId(), task.appId(), task.draftHash(), task.activeSnapshotId(),
                    task.targetVersion(), task.status(), task.phase(), task.currentSqlIndex(),
                    task.totalSql(), task.remark(), task.operator(), task.retryOf(),
                    task.cancelRequested(), task.recoveryStatus(), task.error(), task.compensationError(),
                    task.publishedSnapshotId(), task.publishedVersion(), task.createdAt(),
                    task.startedAt(), task.finishedAt(), task.acknowledgements(), task.events());
        }
    }
}

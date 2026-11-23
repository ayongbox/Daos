package io.github.ayongbox.daos.runtime.engine;

import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.migration.MigrationRecord;
import io.github.ayongbox.daos.core.migration.MigrationStatus;
import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.ReleaseTaskStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;

import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.Executor;
import java.util.function.UnaryOperator;

/** 异步发布任务编排。任务落库后才提交执行，所有更新与停止请求共用同一同步入口。 */
public final class ReleaseExecutionService {

    private final ReleasePreflightService preflightService;
    private final SchemaEvolutionService evolutionService;
    private final SnapshotStore snapshotStore;
    private final ReleaseTaskStore taskStore;
    private final Executor executor;
    private final Clock clock;
    private final Object monitor = new Object();

    public record StartCommand(
            String expectedDraftHash,
            String expectedActiveSnapshotId,
            String remark,
            List<String> acknowledgedCheckCodes) {
        public StartCommand {
            acknowledgedCheckCodes = acknowledgedCheckCodes == null ? List.of() : List.copyOf(acknowledgedCheckCodes);
        }
    }

    public record RetryCommand(
            String expectedActiveSnapshotId,
            String remark,
            List<String> acknowledgedCheckCodes) {
        public RetryCommand {
            acknowledgedCheckCodes = acknowledgedCheckCodes == null ? List.of() : List.copyOf(acknowledgedCheckCodes);
        }
    }

    public ReleaseExecutionService(
            ReleasePreflightService preflightService,
            SchemaEvolutionService evolutionService,
            SnapshotStore snapshotStore,
            ReleaseTaskStore taskStore,
            Executor executor) {
        this(preflightService, evolutionService, snapshotStore, taskStore, executor, Clock.systemUTC());
    }

    public ReleaseExecutionService(
            ReleasePreflightService preflightService,
            SchemaEvolutionService evolutionService,
            SnapshotStore snapshotStore,
            ReleaseTaskStore taskStore,
            Executor executor,
            Clock clock) {
        this.preflightService = Objects.requireNonNull(preflightService, "preflightService");
        this.evolutionService = Objects.requireNonNull(evolutionService, "evolutionService");
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.taskStore = Objects.requireNonNull(taskStore, "taskStore");
        this.executor = Objects.requireNonNull(executor, "executor");
        this.clock = Objects.requireNonNull(clock, "clock");
        recoverRunningTasks();
    }

    public ReleaseTask start(String tenantId, String appId, String operator, StartCommand command) {
        Objects.requireNonNull(command, "command");
        requireOperator(operator);
        synchronized (monitor) {
            requireNoActiveTask(appId);
        }

        // 预检会获取 evolutionService 锁，不能在 monitor 内执行，避免与任务回调形成反向锁序。
        ReleasePreflightService.PreparedRelease prepared =
                preflightService.prepare(tenantId, appId, true);
        ReleaseTask task;
        synchronized (monitor) {
            requireNoActiveTask(appId);
            ReleasePreflightService.PreflightReport report = prepared.report();
            if (!Objects.equals(command.expectedDraftHash(), report.draftHash())) {
                throw new ReleaseStateException("草稿已变化，请刷新预检后再发布");
            }
            if (!Objects.equals(command.expectedActiveSnapshotId(), report.activeSnapshotId())) {
                throw new ReleaseStateException("当前生效快照已变化，请刷新预检后再发布");
            }
            String currentActiveId = snapshotStore.findActive(appId)
                    .map(SchemaSnapshot::snapshotId).orElse(null);
            if (!Objects.equals(currentActiveId, report.activeSnapshotId())) {
                throw new ReleaseStateException("当前生效快照已变化，请刷新预检后再发布");
            }
            if (!report.hasChanges()) {
                throw new IllegalArgumentException("草稿没有可发布的改动");
            }
            validateRisks(report.allChecks(), command.acknowledgedCheckCodes());
            List<ReleaseTask.Acknowledgement> acknowledgements = acknowledgements(
                    operator, report.allChecks());
            String now = clock.instant().toString();
            List<ReleaseTask.Event> events = List.of(
                    event(ReleaseTask.Phase.PREFLIGHT, ReleaseTask.EventLevel.INFO, "发布预检完成", null),
                    event(ReleaseTask.Phase.NORMALIZE, ReleaseTask.EventLevel.INFO, "冻结草稿归一化完成", null),
                    event(ReleaseTask.Phase.COMPILE, ReleaseTask.EventLevel.INFO,
                            "迁移计划编译完成，共 " + report.plan().steps().size() + " 条 SQL", null));
            task = new ReleaseTask(
                    Ids.ulid(), appId, prepared.draft(), report.plan(), report.draftHash(),
                    report.activeSnapshotId(), report.targetVersion(), ReleaseTask.Status.RUNNING,
                    ReleaseTask.Phase.MIGRATE, 0, report.plan().steps().size(), command.remark(),
                    operator, null, false, ReleaseTask.RecoveryStatus.NOT_APPLICABLE,
                    null, null, null, null, now, now, null, acknowledgements, events);
            taskStore.append(task);
        }
        submit(task.taskId());
        return requireTask(task.taskId());
    }

    public ReleaseTask retry(String taskId, String operator, RetryCommand command) {
        Objects.requireNonNull(command, "command");
        requireOperator(operator);
        ReleaseTask retry;
        synchronized (monitor) {
            ReleaseTask original = requireTask(taskId);
            boolean retryable = (original.status() == ReleaseTask.Status.FAILED
                    || original.status() == ReleaseTask.Status.CANCELLED)
                    && original.recoveryStatus() == ReleaseTask.RecoveryStatus.CLEAN;
            if (!retryable) {
                throw new ReleaseStateException("仅补偿完整的失败或已停止任务可以重试");
            }
            requireNoActiveTask(original.appId());
            String activeId = snapshotStore.findActive(original.appId())
                    .map(SchemaSnapshot::snapshotId).orElse(null);
            if (!Objects.equals(command.expectedActiveSnapshotId(), activeId)) {
                throw new ReleaseStateException("当前生效快照已变化，请刷新后重试");
            }
            if (!Objects.equals(original.activeSnapshotId(), activeId)) {
                throw new ReleaseStateException("原任务的来源快照已变化，不能自动重试");
            }
            Set<String> acknowledged = new HashSet<>(command.acknowledgedCheckCodes());
            List<String> missing = original.acknowledgements().stream()
                    .map(ReleaseTask.Acknowledgement::code)
                    .filter(code -> !acknowledged.contains(code))
                    .toList();
            if (!missing.isEmpty()) {
                throw new IllegalArgumentException("请重新确认全部风险项: " + String.join(", ", missing));
            }

            long targetVersion = snapshotStore.latestReleaseVersion(original.appId()) + 1;
            MigrationPlan frozenPlan = new MigrationPlan(
                    original.plan().appId(), original.plan().fromSnapshotId(), original.plan().fromVersion(),
                    null, targetVersion, original.plan().steps());
            String now = clock.instant().toString();
            List<ReleaseTask.Acknowledgement> confirmations = original.acknowledgements().stream()
                    .map(item -> new ReleaseTask.Acknowledgement(
                            operator, now, item.code(), item.message()))
                    .toList();
            List<ReleaseTask.Event> events = List.of(
                    event(ReleaseTask.Phase.PREFLIGHT, ReleaseTask.EventLevel.INFO,
                            "重试状态与来源快照校验完成", null),
                    event(ReleaseTask.Phase.NORMALIZE, ReleaseTask.EventLevel.INFO,
                            "复用原任务的冻结草稿", null),
                    event(ReleaseTask.Phase.COMPILE, ReleaseTask.EventLevel.INFO,
                            "复用原任务的冻结迁移计划", null));
            retry = new ReleaseTask(
                    Ids.ulid(), original.appId(), original.draft(), frozenPlan, original.draftHash(),
                    original.activeSnapshotId(), targetVersion, ReleaseTask.Status.RUNNING,
                    ReleaseTask.Phase.MIGRATE, 0, frozenPlan.steps().size(),
                    command.remark() == null ? original.remark() : command.remark(),
                    operator, original.taskId(), false, ReleaseTask.RecoveryStatus.NOT_APPLICABLE,
                    null, null, null, null, now, now, null, confirmations, events);
            taskStore.append(retry);
        }
        submit(retry.taskId());
        return requireTask(retry.taskId());
    }

    public ReleaseTask cancel(String taskId, String operator) {
        synchronized (monitor) {
            ReleaseTask task = requireTask(taskId);
            if (task.status() != ReleaseTask.Status.RUNNING) {
                throw new ReleaseStateException("仅运行中的发布任务可以停止");
            }
            if (task.cancelRequested()) {
                return task;
            }
            ReleaseTask updated = task.withCancel(event(
                    task.phase(), ReleaseTask.EventLevel.WARNING,
                    "操作人 " + operator + " 请求停止，将在当前 SQL 完成后补偿", null));
            taskStore.update(updated);
            return updated;
        }
    }

    public ReleaseTask cancel(String taskId) {
        return cancel(taskId, "system");
    }

    public Optional<ReleaseTask> findLatest(String appId) {
        return taskStore.findLatest(appId);
    }

    public Optional<ReleaseTask> findById(String taskId) {
        return taskStore.findById(taskId);
    }

    /** 服务启动恢复：物理结构状态不明，禁止自动续跑与直接重试。 */
    public final void recoverRunningTasks() {
        synchronized (monitor) {
            for (ReleaseTask task : taskStore.listRunning()) {
                if (task.status() != ReleaseTask.Status.RUNNING) {
                    continue;
                }
                String message = "服务重启导致发布中断，请核对物理结构后从当前草稿重新发布";
                ReleaseTask interrupted = task.withTerminal(
                        ReleaseTask.Status.INTERRUPTED, ReleaseTask.RecoveryStatus.MANUAL_REVIEW,
                        message, null, null, null, clock.instant().toString(),
                        event(task.phase(), ReleaseTask.EventLevel.ERROR, message, null));
                taskStore.update(interrupted);
            }
        }
    }

    private void submit(String taskId) {
        executor.execute(() -> run(taskId));
    }

    private void run(String taskId) {
        ReleaseTask task = requireTask(taskId);
        try {
            MigrationRecord record = evolutionService.applyFrozen(
                    task.draft(), task.plan(), task.operator(), task.remark(), listener(taskId));
            mutate(taskId, current -> current.withTerminal(
                    ReleaseTask.Status.SUCCEEDED, ReleaseTask.RecoveryStatus.NOT_APPLICABLE,
                    null, null, record.toSnapshotId(), record.toVersion(), clock.instant().toString(),
                    event(ReleaseTask.Phase.ACTIVATE, ReleaseTask.EventLevel.INFO,
                            "发布成功，生效版本 v" + record.toVersion(), null)));
        } catch (MigrationExecutionException error) {
            ReleaseTask.Status status = error.migrationStatus() == MigrationStatus.CANCELLED
                    ? ReleaseTask.Status.CANCELLED : ReleaseTask.Status.FAILED;
            String eventMessage = error.getMessage()
                    + (error.compensationError() == null ? "" : "；" + error.compensationError());
            mutate(taskId, current -> current.withTerminal(
                    status, error.recoveryStatus(), error.getMessage(), error.compensationError(),
                    null, null, clock.instant().toString(),
                    event(current.phase(), ReleaseTask.EventLevel.ERROR, eventMessage, currentStatement(current))));
        } catch (ReleaseStateException error) {
            mutate(taskId, current -> current.withTerminal(
                    ReleaseTask.Status.FAILED, ReleaseTask.RecoveryStatus.CLEAN,
                    error.getMessage(), null, null, null, clock.instant().toString(),
                    event(current.phase(), ReleaseTask.EventLevel.ERROR, error.getMessage(), currentStatement(current))));
        } catch (RuntimeException error) {
            mutate(taskId, current -> current.withTerminal(
                    ReleaseTask.Status.FAILED, ReleaseTask.RecoveryStatus.MANUAL_REVIEW,
                    message(error), null, null, null, clock.instant().toString(),
                    event(current.phase(), ReleaseTask.EventLevel.ERROR,
                            "发布异常，需人工核对: " + message(error), currentStatement(current))));
        }
    }

    private SchemaEvolutionService.ExecutionListener listener(String taskId) {
        return new SchemaEvolutionService.ExecutionListener() {
            @Override
            public boolean cancelRequested() {
                synchronized (monitor) {
                    return requireTask(taskId).cancelRequested();
                }
            }

            @Override
            public void beforeStatement(int statementIndex, MigrationPlan.MigrationStep step) {
                mutate(taskId, current -> current.withProgress(
                        ReleaseTask.Phase.MIGRATE, current.currentSqlIndex(),
                        event(ReleaseTask.Phase.MIGRATE, ReleaseTask.EventLevel.INFO,
                                "开始执行 SQL " + statementIndex + "/" + current.totalSql()
                                        + ": " + step.operation() + " " + step.tableCode() + "." + step.objectName(),
                                statementIndex)));
            }

            @Override
            public void afterStatement(int statementIndex, MigrationPlan.MigrationStep step) {
                mutate(taskId, current -> current.withProgress(
                        ReleaseTask.Phase.MIGRATE, statementIndex,
                        event(ReleaseTask.Phase.MIGRATE, ReleaseTask.EventLevel.INFO,
                                "SQL " + statementIndex + "/" + current.totalSql() + " 执行成功", statementIndex)));
            }

            @Override
            public void beforeCompensation(int statementIndex, MigrationPlan.MigrationStep step) {
                mutate(taskId, current -> current.withProgress(
                        ReleaseTask.Phase.MIGRATE, current.currentSqlIndex(),
                        event(ReleaseTask.Phase.MIGRATE, ReleaseTask.EventLevel.WARNING,
                                "开始补偿 SQL 步骤 " + statementIndex, statementIndex)));
            }

            @Override
            public void afterCompensation(int statementIndex, MigrationPlan.MigrationStep step) {
                mutate(taskId, current -> current.withProgress(
                        ReleaseTask.Phase.MIGRATE, current.currentSqlIndex(),
                        event(ReleaseTask.Phase.MIGRATE, ReleaseTask.EventLevel.INFO,
                                "SQL 步骤 " + statementIndex + " 补偿完成", statementIndex)));
            }

            @Override
            public void beforeActivate() {
                mutate(taskId, current -> current.withProgress(
                        ReleaseTask.Phase.ACTIVATE, current.currentSqlIndex(),
                        event(ReleaseTask.Phase.ACTIVATE, ReleaseTask.EventLevel.INFO,
                                "开始发布并激活冻结快照", null)));
            }
        };
    }

    private void mutate(String taskId, UnaryOperator<ReleaseTask> change) {
        synchronized (monitor) {
            ReleaseTask current = requireTask(taskId);
            taskStore.update(change.apply(current));
        }
    }

    private ReleaseTask requireTask(String taskId) {
        return taskStore.findById(taskId)
                .orElseThrow(() -> new IllegalArgumentException("发布任务不存在: " + taskId));
    }

    private void requireNoActiveTask(String appId) {
        boolean active = taskStore.listRunning().stream().anyMatch(task -> task.appId().equals(appId));
        if (active) {
            throw new ReleaseStateException("当前应用已有活动发布任务");
        }
    }

    private static void validateRisks(
            List<ReleasePreflightService.CheckItem> checks,
            List<String> acknowledgedCodes) {
        List<String> structural = checks.stream()
                .filter(check -> check.status() == ReleasePreflightService.CheckStatus.BLOCKER)
                .filter(check -> !check.bypassable())
                .map(ReleasePreflightService.CheckItem::code)
                .toList();
        if (!structural.isEmpty()) {
            throw new IllegalArgumentException("存在必须修复的发布阻断项: " + String.join(", ", structural));
        }
        Set<String> acknowledged = new HashSet<>(acknowledgedCodes);
        List<String> missing = risks(checks).stream()
                .map(ReleasePreflightService.CheckItem::code)
                .filter(code -> !acknowledged.contains(code))
                .toList();
        if (!missing.isEmpty()) {
            throw new IllegalArgumentException("请确认全部警告和风险阻断项: " + String.join(", ", missing));
        }
    }

    private List<ReleaseTask.Acknowledgement> acknowledgements(
            String operator,
            List<ReleasePreflightService.CheckItem> checks) {
        String now = clock.instant().toString();
        List<ReleaseTask.Acknowledgement> result = new ArrayList<>();
        for (ReleasePreflightService.CheckItem check : risks(checks)) {
            result.add(new ReleaseTask.Acknowledgement(operator, now, check.code(), check.message()));
        }
        return result;
    }

    private static List<ReleasePreflightService.CheckItem> risks(
            List<ReleasePreflightService.CheckItem> checks) {
        return checks.stream()
                .filter(check -> check.status() == ReleasePreflightService.CheckStatus.WARNING
                        || (check.status() == ReleasePreflightService.CheckStatus.BLOCKER && check.bypassable()))
                .toList();
    }

    private ReleaseTask.Event event(
            ReleaseTask.Phase phase,
            ReleaseTask.EventLevel level,
            String message,
            Integer statementIndex) {
        return new ReleaseTask.Event(clock.instant().toString(), level, phase, message, statementIndex);
    }

    private static Integer currentStatement(ReleaseTask task) {
        return task.currentSqlIndex() == 0 ? null : task.currentSqlIndex();
    }

    private static void requireOperator(String operator) {
        if (operator == null || operator.isBlank()) {
            throw new IllegalArgumentException("操作人不能为空");
        }
    }

    private static String message(Throwable error) {
        return error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
    }
}

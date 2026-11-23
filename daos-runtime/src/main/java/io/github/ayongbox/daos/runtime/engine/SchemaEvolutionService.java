package io.github.ayongbox.daos.runtime.engine;

import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.ir.NormalizedSchema;
import io.github.ayongbox.daos.core.ir.SqlStatement;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.migration.MigrationRecord;
import io.github.ayongbox.daos.core.migration.MigrationStatus;
import io.github.ayongbox.daos.core.pipeline.ddl.MigrationCompiler;
import io.github.ayongbox.daos.core.pipeline.dialect.SqlDialect;
import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.core.spi.MigrationStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;

import java.time.Clock;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.Optional;

/** 结构演进、冻结发布、补偿与版本回滚。单实例内所有结构变更通过 synchronized 互斥。 */
public final class SchemaEvolutionService {

    public static final String ROLLBACK_DATA_WARNING = "已删除列的数据不可恢复，回滚仅恢复结构并切换生效快照";

    private final MetadataStore metadataStore;
    private final SnapshotStore snapshotStore;
    private final MigrationStore migrationStore;
    private final SchemaNormalizer normalizer;
    private final MigrationCompiler compiler;
    private final PublishService publishService;
    private final DataAccessFacade dataAccess;
    private final SqlDialect dialect;
    private final Clock clock;
    private final SchemaContentHasher contentHasher = new SchemaContentHasher();

    public SchemaEvolutionService(
            MetadataStore metadataStore,
            SnapshotStore snapshotStore,
            MigrationStore migrationStore,
            MigrationCompiler compiler,
            DataAccessFacade dataAccess,
            SqlDialect dialect) {
        this(metadataStore, snapshotStore, migrationStore, compiler, dataAccess, dialect, Clock.systemUTC());
    }

    public SchemaEvolutionService(
            MetadataStore metadataStore,
            SnapshotStore snapshotStore,
            MigrationStore migrationStore,
            MigrationCompiler compiler,
            DataAccessFacade dataAccess,
            SqlDialect dialect,
            Clock clock) {
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.migrationStore = Objects.requireNonNull(migrationStore, "migrationStore");
        this.compiler = Objects.requireNonNull(compiler, "compiler");
        this.dataAccess = Objects.requireNonNull(dataAccess, "dataAccess");
        this.dialect = Objects.requireNonNull(dialect, "dialect");
        this.clock = Objects.requireNonNull(clock, "clock");
        this.normalizer = new SchemaNormalizer();
        this.publishService = new PublishService(metadataStore, snapshotStore, clock);
    }

    /** 每条 SQL 的真实执行回调。statementIndex 从 1 开始。 */
    public interface ExecutionListener {
        ExecutionListener NONE = new ExecutionListener() { };

        default boolean cancelRequested() {
            return false;
        }

        default void beforeStatement(int statementIndex, MigrationPlan.MigrationStep step) { }

        default void afterStatement(int statementIndex, MigrationPlan.MigrationStep step) { }

        default void beforeCompensation(int statementIndex, MigrationPlan.MigrationStep step) { }

        default void afterCompensation(int statementIndex, MigrationPlan.MigrationStep step) { }

        default void beforeActivate() { }

        default void afterActivate(SchemaSnapshot snapshot) { }
    }

    public record RollbackPreview(
            String activeSnapshotId,
            long activeReleaseVersion,
            String activeContentHash,
            String targetSnapshotId,
            long targetReleaseVersion,
            String targetContentHash,
            List<MigrationPlan.MigrationStep> steps,
            String dataLossWarning) {
        public RollbackPreview {
            steps = List.copyOf(steps);
        }
    }

    /** 预览生效快照到当前草稿的差异。 */
    public synchronized MigrationPlan preview(String appId) {
        Objects.requireNonNull(appId, "appId");
        return preview(requireDraft(appId));
    }

    /** 基于传入冻结草稿生成计划，避免预检与执行之间二次读取草稿。 */
    public synchronized MigrationPlan preview(SchemaApp draft) {
        Objects.requireNonNull(draft, "draft");
        return plan(draft);
    }

    public synchronized MigrationRecord apply(String appId, String operator) {
        return apply(appId, operator, null);
    }

    /** 旧同步 API 委托冻结核心；无改动直接拒绝，不产生空台账。 */
    public synchronized MigrationRecord apply(String appId, String operator, String remark) {
        Objects.requireNonNull(appId, "appId");
        requireOperator(operator);
        SchemaApp draft = requireDraft(appId);
        try {
            return applyFrozen(draft, plan(draft), operator, remark, ExecutionListener.NONE);
        } catch (MigrationExecutionException error) {
            if (error.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw error;
        }
    }

    public synchronized MigrationRecord applyFrozen(
            SchemaApp draft,
            MigrationPlan plan,
            String operator,
            String remark) {
        return applyFrozen(draft, plan, operator, remark, ExecutionListener.NONE);
    }

    /**
     * 由冻结草稿和计划驱动的同步核心。逐条自动提交 DDL；失败或停止仅补偿已经成功执行的步骤。
     */
    public synchronized MigrationRecord applyFrozen(
            SchemaApp draft,
            MigrationPlan plan,
            String operator,
            String remark,
            ExecutionListener listener) {
        Objects.requireNonNull(draft, "draft");
        Objects.requireNonNull(plan, "plan");
        Objects.requireNonNull(listener, "listener");
        requireOperator(operator);
        if (!draft.id().equals(plan.appId())) {
            throw new IllegalArgumentException("冻结草稿与迁移计划的应用不一致");
        }

        String appId = draft.id();
        Optional<SchemaSnapshot> active = snapshotStore.findActive(appId);
        String activeId = active.map(SchemaSnapshot::snapshotId).orElse(null);
        if (!Objects.equals(activeId, plan.fromSnapshotId())) {
            throw new ReleaseStateException("当前生效快照已变化，不能执行旧迁移计划");
        }
        if (active.isPresent() && active.get().contentHash().equals(contentHasher.hash(draft))) {
            throw new IllegalArgumentException("草稿没有可发布的改动");
        }

        String startedAt = clock.instant().toString();
        MigrationRecord pending = new MigrationRecord(
                Ids.ulid(), appId, activeId,
                active.map(SchemaSnapshot::releaseVersion).orElse(0L),
                null, plan.toVersion(), MigrationStatus.APPLIED, plan.steps().size(),
                operator, startedAt, startedAt, null);

        List<Integer> executed = new ArrayList<>();
        RuntimeException failure = null;
        boolean cancelled = false;
        List<MigrationPlan.MigrationStep> steps = plan.steps();
        for (int index = 0; index < steps.size(); index++) {
            if (listener.cancelRequested()) {
                cancelled = true;
                break;
            }
            MigrationPlan.MigrationStep step = steps.get(index);
            int statementIndex = index + 1;
            try {
                listener.beforeStatement(statementIndex, step);
                dataAccess.update(SqlStatement.of(step.forwardSql()));
                executed.add(index);
                listener.afterStatement(statementIndex, step);
            } catch (RuntimeException error) {
                failure = error;
                break;
            }
        }

        if (!cancelled && failure == null && listener.cancelRequested()) {
            cancelled = true;
        }

        SchemaSnapshot published = null;
        if (!cancelled && failure == null) {
            try {
                listener.beforeActivate();
                published = publishService.publish(draft, operator, remark);
                listener.afterActivate(published);
            } catch (RuntimeException error) {
                failure = error;
            }
        }

        if (cancelled || failure != null) {
            String compensationError = compensate(plan, executed, listener);
            MigrationStatus terminal = cancelled ? MigrationStatus.CANCELLED : MigrationStatus.FAILED;
            ReleaseTask.RecoveryStatus recovery = compensationError == null
                    ? ReleaseTask.RecoveryStatus.CLEAN : ReleaseTask.RecoveryStatus.MANUAL_REVIEW;
            String errorMessage = cancelled ? "用户请求停止发布" : message(failure);
            migrationStore.append(pending.withStatus(
                    terminal, clock.instant().toString(), errorMessage));
            throw new MigrationExecutionException(
                    errorMessage, failure, terminal, recovery, compensationError);
        }

        MigrationRecord applied = new MigrationRecord(
                pending.id(), appId, activeId,
                pending.fromVersion(), published.snapshotId(), published.releaseVersion(),
                MigrationStatus.APPLIED, plan.steps().size(), operator, startedAt,
                clock.instant().toString(), null);
        migrationStore.append(applied);
        return applied;
    }

    /** 回滚最近一次生效迁移。 */
    public synchronized void rollback(String appId, String migrationId, String operator) {
        Objects.requireNonNull(appId, "appId");
        Objects.requireNonNull(migrationId, "migrationId");
        requireOperator(operator);

        MigrationRecord record = migrationStore.findById(migrationId)
                .filter(item -> item.appId().equals(appId))
                .orElseThrow(() -> new IllegalArgumentException("迁移记录不存在: " + migrationId));
        if (record.status() != MigrationStatus.APPLIED) {
            throw new IllegalStateException("只能回滚已生效的迁移: " + migrationId);
        }
        if (record.fromSnapshotId() == null) {
            throw new IllegalStateException("首次发布不提供自动回滚: " + migrationId);
        }

        SchemaSnapshot current = snapshotStore.findActive(appId)
                .orElseThrow(() -> new IllegalStateException("应用没有生效快照: " + appId));
        if (!current.snapshotId().equals(record.toSnapshotId())) {
            throw new IllegalStateException("只能回滚最近一次生效的迁移: " + migrationId);
        }
        SchemaSnapshot target = snapshotStore.findById(record.fromSnapshotId())
                .orElseThrow(() -> new IllegalStateException("回滚目标快照不存在: " + record.fromSnapshotId()));

        MigrationPlan original = compiler.plan(normalize(target), normalize(current), dialect);
        dataAccess.execute(original.rollbackStatements());
        try {
            snapshotStore.activate(appId, target.snapshotId());
        } catch (RuntimeException error) {
            dataAccess.execute(original.forwardStatements());
            throw error;
        }
        migrationStore.update(record.withStatus(
                MigrationStatus.ROLLED_BACK, clock.instant().toString(), null));
    }

    public synchronized void rollbackTo(String appId, long releaseVersion, String operator) {
        rollbackTo(appId, releaseVersion, null, false, operator);
    }

    /** 带生效快照乐观锁的回滚入口。 */
    public synchronized void rollbackTo(
            String appId,
            long releaseVersion,
            String expectedActiveSnapshotId,
            String operator) {
        rollbackTo(appId, releaseVersion, expectedActiveSnapshotId, true, operator);
    }

    private void rollbackTo(
            String appId,
            long releaseVersion,
            String expectedActiveSnapshotId,
            boolean checkExpected,
            String operator) {
        Objects.requireNonNull(appId, "appId");
        requireOperator(operator);
        RollbackContext context = rollbackContext(appId, releaseVersion);
        if (checkExpected
                && !Objects.equals(expectedActiveSnapshotId, context.active().snapshotId())) {
            throw new ReleaseStateException("当前生效快照已变化，请刷新回滚预览");
        }

        dataAccess.execute(context.plan().rollbackStatements());
        try {
            snapshotStore.activate(appId, context.target().snapshotId());
        } catch (RuntimeException error) {
            dataAccess.execute(context.plan().forwardStatements());
            throw error;
        }
        markRolledBack(appId, context.target().releaseVersion());
    }

    /** 与 rollbackTo 共用计划构造，返回实际将逆序执行的 rollback SQL 所对应步骤。 */
    public synchronized RollbackPreview rollbackPreview(String appId, long releaseVersion) {
        return rollbackContext(appId, releaseVersion).preview();
    }

    /** 与常见 preview 命名保持兼容。 */
    public synchronized RollbackPreview previewRollback(String appId, long releaseVersion) {
        return rollbackPreview(appId, releaseVersion);
    }

    public List<MigrationRecord> history(String appId) {
        Objects.requireNonNull(appId, "appId");
        return migrationStore.listByApp(appId);
    }

    private MigrationPlan plan(SchemaApp draft) {
        Optional<SchemaSnapshot> active = snapshotStore.findActive(draft.id());
        NormalizedSchema from = active.map(this::normalize).orElse(null);
        NormalizedSchema to = normalizeDraft(draft, snapshotStore.latestReleaseVersion(draft.id()) + 1);
        return compiler.plan(from, to, dialect);
    }

    private String compensate(
            MigrationPlan plan,
            List<Integer> executed,
            ExecutionListener listener) {
        for (int position = executed.size() - 1; position >= 0; position--) {
            int index = executed.get(position);
            MigrationPlan.MigrationStep step = plan.steps().get(index);
            int statementIndex = index + 1;
            if (step.rollbackSql() == null || step.rollbackSql().isBlank()) {
                return "步骤 " + statementIndex + " 缺少可用 rollback SQL";
            }
            try {
                listener.beforeCompensation(statementIndex, step);
                dataAccess.update(SqlStatement.of(step.rollbackSql()));
                listener.afterCompensation(statementIndex, step);
            } catch (RuntimeException rollbackError) {
                return "步骤 " + statementIndex + " 补偿失败: " + message(rollbackError);
            }
        }
        return null;
    }

    private RollbackContext rollbackContext(String appId, long releaseVersion) {
        Objects.requireNonNull(appId, "appId");
        SchemaSnapshot active = snapshotStore.findActive(appId)
                .orElseThrow(() -> new IllegalStateException("应用没有生效快照: " + appId));
        if (releaseVersion > active.releaseVersion()) {
            throw new IllegalArgumentException("不能回滚到高于当前生效版本的发布版本");
        }
        SchemaSnapshot target = snapshotStore.listByApp(appId).stream()
                .filter(snapshot -> snapshot.releaseVersion() == releaseVersion)
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("发布版本不存在: v" + releaseVersion));
        if (target.snapshotId().equals(active.snapshotId())) {
            throw new IllegalArgumentException("目标版本已是当前生效版本");
        }

        MigrationPlan plan = compiler.plan(normalize(target), normalize(active), dialect);
        List<MigrationPlan.MigrationStep> reversed = new ArrayList<>(plan.steps());
        Collections.reverse(reversed);
        RollbackPreview preview = new RollbackPreview(
                active.snapshotId(), active.releaseVersion(), active.contentHash(),
                target.snapshotId(), target.releaseVersion(), target.contentHash(),
                reversed, ROLLBACK_DATA_WARNING);
        return new RollbackContext(active, target, plan, preview);
    }

    private void markRolledBack(String appId, long targetVersion) {
        migrationStore.listByApp(appId).stream()
                .filter(record -> record.status() == MigrationStatus.APPLIED)
                .filter(record -> record.toVersion() > targetVersion)
                .forEach(record -> migrationStore.update(record.withStatus(
                        MigrationStatus.ROLLED_BACK, clock.instant().toString(), null)));
    }

    private SchemaApp requireDraft(String appId) {
        return metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalStateException("应用草稿不存在: " + appId));
    }

    private NormalizedSchema normalize(SchemaSnapshot snapshot) {
        return normalizer.normalize(
                snapshot.appCode(), snapshot.snapshotId(), snapshot.releaseVersion(),
                snapshot.app().tables(), snapshot.app().forms());
    }

    private NormalizedSchema normalizeDraft(SchemaApp draft, long releaseVersion) {
        return normalizer.normalize(
                draft.code(), "draft-" + draft.id(), releaseVersion,
                draft.tables(), draft.forms());
    }

    private record RollbackContext(
            SchemaSnapshot active,
            SchemaSnapshot target,
            MigrationPlan plan,
            RollbackPreview preview) { }

    private static void requireOperator(String operator) {
        if (operator == null || operator.isBlank()) {
            throw new IllegalArgumentException("操作人不能为空");
        }
    }

    private static String message(Throwable error) {
        return error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
    }
}

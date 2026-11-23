package io.github.ayongbox.daos.core.release;

import io.github.ayongbox.daos.core.ir.MigrationPlan;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * 一次发布的完整冻结上下文与持久化进度。草稿和计划仅在任务内部保存，Web 轮询使用专用 View。
 */
public record ReleaseTask(
        String taskId,
        String appId,
        SchemaApp draft,
        MigrationPlan plan,
        String draftHash,
        String activeSnapshotId,
        long targetVersion,
        Status status,
        Phase phase,
        int currentSqlIndex,
        int totalSql,
        String remark,
        String operator,
        String retryOf,
        boolean cancelRequested,
        RecoveryStatus recoveryStatus,
        String error,
        String compensationError,
        String publishedSnapshotId,
        Long publishedVersion,
        String createdAt,
        String startedAt,
        String finishedAt,
        List<Acknowledgement> acknowledgements,
        List<Event> events) {

    public enum Status {
        RUNNING,
        SUCCEEDED,
        FAILED,
        CANCELLED,
        INTERRUPTED
    }

    public enum Phase {
        PREFLIGHT,
        NORMALIZE,
        COMPILE,
        MIGRATE,
        ACTIVATE
    }

    public enum RecoveryStatus {
        NOT_APPLICABLE,
        CLEAN,
        MANUAL_REVIEW
    }

    public enum EventLevel {
        INFO,
        WARNING,
        ERROR
    }

    public record Event(
            String occurredAt,
            EventLevel level,
            Phase phase,
            String message,
            Integer statementIndex) {
        public Event {
            Objects.requireNonNull(occurredAt, "occurredAt");
            Objects.requireNonNull(level, "level");
            Objects.requireNonNull(phase, "phase");
            Objects.requireNonNull(message, "message");
        }
    }

    /** 每个风险检查单独留痕，消息取确认当时的预检结果。 */
    public record Acknowledgement(
            String operator,
            String acknowledgedAt,
            String code,
            String message) {
        public Acknowledgement {
            Objects.requireNonNull(operator, "operator");
            Objects.requireNonNull(acknowledgedAt, "acknowledgedAt");
            Objects.requireNonNull(code, "code");
            Objects.requireNonNull(message, "message");
        }
    }

    public ReleaseTask {
        Objects.requireNonNull(taskId, "taskId");
        Objects.requireNonNull(appId, "appId");
        Objects.requireNonNull(draft, "draft");
        Objects.requireNonNull(plan, "plan");
        Objects.requireNonNull(draftHash, "draftHash");
        Objects.requireNonNull(status, "status");
        Objects.requireNonNull(phase, "phase");
        Objects.requireNonNull(operator, "operator");
        Objects.requireNonNull(recoveryStatus, "recoveryStatus");
        Objects.requireNonNull(createdAt, "createdAt");
        Objects.requireNonNull(startedAt, "startedAt");
        acknowledgements = acknowledgements == null ? List.of() : List.copyOf(acknowledgements);
        events = events == null ? List.of() : List.copyOf(events);
        if (currentSqlIndex < 0 || totalSql < 0 || currentSqlIndex > totalSql) {
            throw new IllegalArgumentException("发布 SQL 进度不合法");
        }
    }

    public ReleaseTask withProgress(Phase newPhase, int newCurrentSqlIndex, Event event) {
        return new ReleaseTask(
                taskId, appId, draft, plan, draftHash, activeSnapshotId, targetVersion,
                status, newPhase, newCurrentSqlIndex, totalSql, remark, operator, retryOf,
                cancelRequested, recoveryStatus, error, compensationError,
                publishedSnapshotId, publishedVersion, createdAt, startedAt, finishedAt,
                acknowledgements, append(events, event));
    }

    public ReleaseTask withCancel(Event event) {
        return new ReleaseTask(
                taskId, appId, draft, plan, draftHash, activeSnapshotId, targetVersion,
                status, phase, currentSqlIndex, totalSql, remark, operator, retryOf,
                true, recoveryStatus, error, compensationError,
                publishedSnapshotId, publishedVersion, createdAt, startedAt, finishedAt,
                acknowledgements, append(events, event));
    }

    public ReleaseTask withTerminal(
            Status newStatus,
            RecoveryStatus newRecoveryStatus,
            String newError,
            String newCompensationError,
            String newPublishedSnapshotId,
            Long newPublishedVersion,
            String newFinishedAt,
            Event event) {
        return new ReleaseTask(
                taskId, appId, draft, plan, draftHash, activeSnapshotId, targetVersion,
                newStatus, phase, currentSqlIndex, totalSql, remark, operator, retryOf,
                cancelRequested, newRecoveryStatus, newError, newCompensationError,
                newPublishedSnapshotId, newPublishedVersion, createdAt, startedAt, newFinishedAt,
                acknowledgements, append(events, event));
    }

    private static List<Event> append(List<Event> source, Event event) {
        if (event == null) {
            return source;
        }
        List<Event> result = new ArrayList<>(source.size() + 1);
        result.addAll(source);
        result.add(event);
        return result;
    }
}

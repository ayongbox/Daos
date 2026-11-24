package io.github.ayongbox.daos.core.approval;

import java.util.Objects;

/** 审批任务。仅 PENDING 是活动任务；CANCELLED 不进入实际办理人的已办。 */
public record ApprovalTask(
        String id,
        String instanceId,
        String tenantId,
        String appId,
        int sequence,
        String assigneeId,
        Status status,
        String actualOperatorId,
        String dueAt,
        String createdAt,
        String completedAt) {

    public enum Status {
        PENDING,
        APPROVED,
        REJECTED,
        TRANSFERRED,
        ADD_SIGNED,
        CANCELLED
    }

    public ApprovalTask {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(instanceId, "instanceId");
        Objects.requireNonNull(tenantId, "tenantId");
        Objects.requireNonNull(appId, "appId");
        Objects.requireNonNull(assigneeId, "assigneeId");
        Objects.requireNonNull(status, "status");
        Objects.requireNonNull(createdAt, "createdAt");
        if (sequence < 1) {
            throw new IllegalArgumentException("审批任务序号必须从 1 开始");
        }
        if (status == Status.PENDING && (actualOperatorId != null || completedAt != null)) {
            throw new IllegalArgumentException("待办任务不能包含实际办理人或办理时间");
        }
        if (status != Status.PENDING && status != Status.CANCELLED && actualOperatorId == null) {
            throw new IllegalArgumentException("已办任务必须记录实际办理人");
        }
        if (status != Status.PENDING && completedAt == null) {
            throw new IllegalArgumentException("非待办任务必须记录办理时间");
        }
    }
}

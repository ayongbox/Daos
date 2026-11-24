package io.github.ayongbox.daos.core.approval;

import java.util.Objects;

/** 实例内按 sequence 严格唯一的审批轨迹事件。 */
public record ApprovalEvent(
        String id,
        String instanceId,
        String tenantId,
        String appId,
        int sequence,
        String taskId,
        Type type,
        String operatorId,
        String targetMemberId,
        String comment,
        String createdAt) {

    public enum Type {
        STARTED,
        APPROVED,
        REJECTED,
        TRANSFERRED,
        ADD_SIGNED,
        WITHDRAWN
    }

    public ApprovalEvent {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(instanceId, "instanceId");
        Objects.requireNonNull(tenantId, "tenantId");
        Objects.requireNonNull(appId, "appId");
        Objects.requireNonNull(taskId, "taskId");
        Objects.requireNonNull(type, "type");
        Objects.requireNonNull(operatorId, "operatorId");
        Objects.requireNonNull(createdAt, "createdAt");
        if (sequence < 1) {
            throw new IllegalArgumentException("审批事件序号必须从 1 开始");
        }
    }
}

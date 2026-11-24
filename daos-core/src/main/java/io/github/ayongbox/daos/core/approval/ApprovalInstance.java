package io.github.ayongbox.daos.core.approval;

import io.github.ayongbox.daos.core.metadata.common.FieldLogicalType;

import java.util.Map;
import java.util.Objects;

/** 单活动任务审批实例。版本号从 0 开始，每次状态或当前任务变化时递增。 */
public record ApprovalInstance(
        String id,
        String tenantId,
        String appId,
        String tableId,
        String recordId,
        String title,
        StartSnapshot startSnapshot,
        String initiatorId,
        String currentTaskId,
        Status status,
        long version,
        String createdAt,
        String updatedAt,
        String completedAt) {

    public enum Status {
        PENDING,
        APPROVED,
        REJECTED,
        WITHDRAWN;

        public boolean active() {
            return this == PENDING;
        }
    }

    /** 发起时冻结的记录内容与后续写回所需的最低模型指纹。 */
    public record StartSnapshot(
            String snapshotId,
            long releaseVersion,
            String tableCode,
            String statusFieldId,
            FieldLogicalType statusFieldType,
            String rejectReasonFieldId,
            FieldLogicalType rejectReasonFieldType,
            Map<String, Object> record) {
        public StartSnapshot {
            Objects.requireNonNull(snapshotId, "snapshotId");
            Objects.requireNonNull(tableCode, "tableCode");
            Objects.requireNonNull(statusFieldId, "statusFieldId");
            Objects.requireNonNull(statusFieldType, "statusFieldType");
            Objects.requireNonNull(rejectReasonFieldId, "rejectReasonFieldId");
            Objects.requireNonNull(rejectReasonFieldType, "rejectReasonFieldType");
            record = record == null ? Map.of() : java.util.Collections.unmodifiableMap(
                    new java.util.LinkedHashMap<>(record));
        }
    }

    public ApprovalInstance {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(tenantId, "tenantId");
        Objects.requireNonNull(appId, "appId");
        Objects.requireNonNull(tableId, "tableId");
        Objects.requireNonNull(recordId, "recordId");
        Objects.requireNonNull(title, "title");
        Objects.requireNonNull(startSnapshot, "startSnapshot");
        Objects.requireNonNull(initiatorId, "initiatorId");
        Objects.requireNonNull(status, "status");
        Objects.requireNonNull(createdAt, "createdAt");
        Objects.requireNonNull(updatedAt, "updatedAt");
        if (version < 0) {
            throw new IllegalArgumentException("审批实例版本不能为负数");
        }
        if (status.active() && (currentTaskId == null || currentTaskId.isBlank())) {
            throw new IllegalArgumentException("活动审批实例必须有当前任务");
        }
        if (!status.active() && completedAt == null) {
            throw new IllegalArgumentException("终态审批实例必须有完成时间");
        }
    }
}

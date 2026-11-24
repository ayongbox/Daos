package io.github.ayongbox.daos.runtime.approval;

import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.ir.FilterNode;
import io.github.ayongbox.daos.core.ir.IrColumn;
import io.github.ayongbox.daos.core.ir.IrTable;
import io.github.ayongbox.daos.core.ir.NormalizedSchema;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.ir.SqlStatement;
import io.github.ayongbox.daos.core.metadata.common.ActionType;
import io.github.ayongbox.daos.core.metadata.common.ConditionOperator;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.pipeline.dialect.SqlDialect;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.engine.SchemaNormalizer;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.permission.PermissionRewriter;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * 审批专用记录窄写入口。公开契约不接收字段 Map，SQL 固定只写
 * approval_status、reject_reason 与 version，并复用 READ 数据范围而非 table:update。
 */
public final class ApprovalRecordWriter {

    public static final String STATUS_FIELD = "approval_status";
    public static final String REJECT_REASON_FIELD = "reject_reason";

    private final SnapshotStore snapshotStore;
    private final DataAccessFacade dataAccess;
    private final SqlDialect dialect;
    private final SchemaNormalizer normalizer;
    private final PermissionRewriter permissionRewriter;

    public ApprovalRecordWriter(
            SnapshotStore snapshotStore, DataAccessFacade dataAccess, SqlDialect dialect) {
        this(snapshotStore, dataAccess, dialect, new SchemaNormalizer(), new PermissionRewriter());
    }

    public ApprovalRecordWriter(
            SnapshotStore snapshotStore,
            DataAccessFacade dataAccess,
            SqlDialect dialect,
            SchemaNormalizer normalizer,
            PermissionRewriter permissionRewriter) {
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.dataAccess = Objects.requireNonNull(dataAccess, "dataAccess");
        this.dialect = Objects.requireNonNull(dialect, "dialect");
        this.normalizer = Objects.requireNonNull(normalizer, "normalizer");
        this.permissionRewriter = Objects.requireNonNull(permissionRewriter, "permissionRewriter");
    }

    public ApprovalInstance.StartSnapshot createSnapshot(
            String appId, String tableId, Map<String, Object> record) {
        Loaded loaded = load(appId, tableId);
        return new ApprovalInstance.StartSnapshot(
                loaded.snapshot().snapshotId(), loaded.snapshot().releaseVersion(),
                loaded.table().tableCode(), loaded.statusField().id(), loaded.statusField().logicalType(),
                loaded.rejectReasonField().id(), loaded.rejectReasonField().logicalType(), record);
    }

    public void verifyCompatible(
            String appId, String tableId, ApprovalInstance.StartSnapshot startSnapshot) {
        Loaded loaded = load(appId, tableId);
        if (!loaded.table().tableCode().equals(startSnapshot.tableCode())
                || !loaded.statusField().id().equals(startSnapshot.statusFieldId())
                || loaded.statusField().logicalType() != startSnapshot.statusFieldType()
                || !loaded.rejectReasonField().id().equals(startSnapshot.rejectReasonFieldId())
                || loaded.rejectReasonField().logicalType() != startSnapshot.rejectReasonFieldType()) {
            throw new ApprovalConflictException("审批字段或表结构已不兼容，不能继续办理");
        }
    }

    public long write(
            String appId,
            String tableId,
            String recordId,
            long expectedVersion,
            String approvalStatus,
            String rejectReason,
            ApprovalInstance.StartSnapshot startSnapshot,
            PermissionContext permissions) {
        Loaded loaded = load(appId, tableId);
        verifyCompatible(loaded, startSnapshot);
        PermissionRewriter.WritePermission readScope = permissionRewriter.resolveWrite(
                loaded.schema(), loaded.table(), permissions, ActionType.READ, Instant.now());
        FilterNode where = FilterNode.and(
                new FilterNode.Compare("id", ConditionOperator.EQ, List.of(recordId)),
                new FilterNode.Compare("version", ConditionOperator.EQ, List.of(expectedVersion)),
                readScope.predicate());
        SqlStatement predicate = dialect.query().renderPredicate(where);
        List<Object> parameters = new ArrayList<>();
        parameters.add(approvalStatus);
        parameters.add(rejectReason);
        parameters.addAll(predicate.parameters());
        String sql = "UPDATE " + dialect.quote(loaded.table().physicalName())
                + " SET " + dialect.quote(STATUS_FIELD) + " = ?, "
                + dialect.quote(REJECT_REASON_FIELD) + " = ?, "
                + dialect.quote("version") + " = " + dialect.quote("version") + " + 1"
                + " WHERE " + predicate.sql();
        int affected = dataAccess.update(new SqlStatement(sql, parameters));
        if (affected != 1) {
            throw new ApprovalConflictException("业务记录不存在、不可见或版本已变化: " + recordId);
        }
        return expectedVersion + 1;
    }

    private void verifyCompatible(Loaded loaded, ApprovalInstance.StartSnapshot startSnapshot) {
        if (!loaded.table().tableCode().equals(startSnapshot.tableCode())
                || !loaded.statusField().id().equals(startSnapshot.statusFieldId())
                || loaded.statusField().logicalType() != startSnapshot.statusFieldType()
                || !loaded.rejectReasonField().id().equals(startSnapshot.rejectReasonFieldId())
                || loaded.rejectReasonField().logicalType() != startSnapshot.rejectReasonFieldType()) {
            throw new ApprovalConflictException("审批字段或表结构已不兼容，不能继续办理");
        }
    }

    private Loaded load(String appId, String tableId) {
        SchemaSnapshot snapshot = snapshotStore.findActive(appId)
                .orElseThrow(() -> new ApprovalNotFoundException("应用没有生效版本: " + appId));
        NormalizedSchema schema = normalizer.normalize(
                snapshot.appCode(), snapshot.snapshotId(), snapshot.releaseVersion(), snapshot.app().tables());
        IrTable table;
        try {
            table = schema.requireTable(tableId);
        } catch (IllegalArgumentException error) {
            throw new ApprovalConflictException("审批表已不存在: " + tableId);
        }
        SchemaField status = physicalField(table, STATUS_FIELD);
        SchemaField reason = physicalField(table, REJECT_REASON_FIELD);
        return new Loaded(snapshot, schema, table, status, reason);
    }

    private static SchemaField physicalField(IrTable table, String code) {
        IrColumn column = table.columnsByCode().get(code);
        if (column == null || !column.hasPhysicalColumn() || column.source().deleted()) {
            throw new ApprovalConflictException("审批表缺少兼容物理字段: " + code);
        }
        return column.source();
    }

    private record Loaded(
            SchemaSnapshot snapshot,
            NormalizedSchema schema,
            IrTable table,
            SchemaField statusField,
            SchemaField rejectReasonField) {
    }
}

package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.core.attachment.RecordAttachment;
import io.github.ayongbox.daos.core.spi.AttachmentStore;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

/** 单表附件聚合仓储。关联列用于索引，完整不可变版本列表保存在 payload 中。 */
public final class JdbcAttachmentStore implements AttachmentStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcAttachmentStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    @Override
    public void insert(RecordAttachment attachment) {
        try {
            jdbc.update(
                    "INSERT INTO daos_record_attachment "
                            + "(attachment_id, tenant_id, app_id, table_id, record_id, "
                            + "aggregate_version, payload) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    attachment.id(), attachment.tenantId(), attachment.appId(),
                    attachment.tableId(), attachment.recordId(), attachment.aggregateVersion(),
                    codec.write(attachment));
        } catch (DuplicateKeyException error) {
            throw new IllegalStateException("附件已存在: " + attachment.id(), error);
        }
    }

    @Override
    public Optional<RecordAttachment> findById(
            String tenantId, String appId, String attachmentId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_record_attachment "
                                + "WHERE attachment_id = ? AND tenant_id = ? AND app_id = ?",
                        String.class, attachmentId, tenantId, appId)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, RecordAttachment.class));
    }

    @Override
    public List<RecordAttachment> listByRecord(
            String tenantId, String appId, String tableId, String recordId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_record_attachment "
                                + "WHERE tenant_id = ? AND app_id = ? AND table_id = ? AND record_id = ? "
                                + "ORDER BY attachment_id",
                        String.class, tenantId, appId, tableId, recordId)
                .stream()
                .map(payload -> codec.read(payload, RecordAttachment.class))
                .toList();
    }

    @Override
    public boolean compareAndSet(
            RecordAttachment attachment, long expectedAggregateVersion) {
        int updated = jdbc.update(
                "UPDATE daos_record_attachment SET aggregate_version = ?, payload = ? "
                        + "WHERE attachment_id = ? AND tenant_id = ? AND app_id = ? "
                        + "AND aggregate_version = ?",
                attachment.aggregateVersion(), codec.write(attachment), attachment.id(),
                attachment.tenantId(), attachment.appId(), expectedAggregateVersion);
        return updated == 1;
    }
}

package io.github.ayongbox.daos.runtime.store;

import io.github.ayongbox.daos.core.attachment.RecordAttachment;
import io.github.ayongbox.daos.core.spi.AttachmentStore;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/** 记录附件内存仓储，CAS 与查询在同一监视器下完成。 */
public final class InMemoryAttachmentStore implements AttachmentStore {

    private final Map<String, RecordAttachment> attachments = new HashMap<>();

    @Override
    public synchronized void insert(RecordAttachment attachment) {
        if (attachments.containsKey(attachment.id())) {
            throw new IllegalStateException("附件已存在: " + attachment.id());
        }
        attachments.put(attachment.id(), attachment);
    }

    @Override
    public synchronized Optional<RecordAttachment> findById(
            String tenantId, String appId, String attachmentId) {
        RecordAttachment attachment = attachments.get(attachmentId);
        if (attachment == null
                || !Objects.equals(attachment.tenantId(), tenantId)
                || !Objects.equals(attachment.appId(), appId)) {
            return Optional.empty();
        }
        return Optional.of(attachment);
    }

    @Override
    public synchronized List<RecordAttachment> listByRecord(
            String tenantId, String appId, String tableId, String recordId) {
        return attachments.values().stream()
                .filter(attachment -> Objects.equals(attachment.tenantId(), tenantId))
                .filter(attachment -> Objects.equals(attachment.appId(), appId))
                .filter(attachment -> Objects.equals(attachment.tableId(), tableId))
                .filter(attachment -> Objects.equals(attachment.recordId(), recordId))
                .sorted(Comparator.comparing(RecordAttachment::id))
                .toList();
    }

    @Override
    public synchronized boolean compareAndSet(
            RecordAttachment attachment, long expectedAggregateVersion) {
        RecordAttachment current = attachments.get(attachment.id());
        if (current == null
                || !Objects.equals(current.tenantId(), attachment.tenantId())
                || !Objects.equals(current.appId(), attachment.appId())
                || current.aggregateVersion() != expectedAggregateVersion) {
            return false;
        }
        attachments.put(attachment.id(), attachment);
        return true;
    }
}

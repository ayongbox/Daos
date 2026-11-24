package io.github.ayongbox.daos.core.spi;

import io.github.ayongbox.daos.core.attachment.RecordAttachment;

import java.util.List;
import java.util.Optional;

/** 记录附件聚合仓储。更新必须同时携带聚合版本，防止并发覆盖版本列表。 */
public interface AttachmentStore {

    void insert(RecordAttachment attachment);

    Optional<RecordAttachment> findById(String tenantId, String appId, String attachmentId);

    List<RecordAttachment> listByRecord(
            String tenantId, String appId, String tableId, String recordId);

    boolean compareAndSet(RecordAttachment attachment, long expectedAggregateVersion);
}

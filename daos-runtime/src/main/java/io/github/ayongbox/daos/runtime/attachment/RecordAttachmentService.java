package io.github.ayongbox.daos.runtime.attachment;

import io.github.ayongbox.daos.core.attachment.RecordAttachment;
import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.file.FileObject;
import io.github.ayongbox.daos.core.ir.FilterNode;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.ir.QueryRequest;
import io.github.ayongbox.daos.core.metadata.common.ConditionOperator;
import io.github.ayongbox.daos.core.spi.AttachmentStore;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.exec.WriteConflictException;
import io.github.ayongbox.daos.runtime.file.FileService;

import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

/** 记录附件用例。记录存在性与可见性始终通过 DataQueryService 权限链路校验。 */
public final class RecordAttachmentService {

    private static final Set<String> INLINE_TYPES = Set.of(
            "application/pdf", "image/png", "image/jpeg", "image/webp");

    private final AttachmentStore attachmentStore;
    private final FileService fileService;
    private final DataQueryService queryService;

    public RecordAttachmentService(
            AttachmentStore attachmentStore,
            FileService fileService,
            DataQueryService queryService) {
        this.attachmentStore = Objects.requireNonNull(attachmentStore, "attachmentStore");
        this.fileService = Objects.requireNonNull(fileService, "fileService");
        this.queryService = Objects.requireNonNull(queryService, "queryService");
    }

    public List<AttachmentView> list(
            String appId, String tableId, String recordId, PermissionContext permissions) {
        requireRecord(appId, tableId, recordId, permissions);
        return attachmentStore.listByRecord(
                        permissions.tenantId(), appId, tableId, recordId)
                .stream()
                .map(attachment -> view(permissions.tenantId(), attachment))
                .toList();
    }

    public AttachmentView upload(
            String appId,
            String tableId,
            String recordId,
            String originalName,
            String contentType,
            long declaredSize,
            InputStream input,
            String uploader,
            PermissionContext permissions) {
        requireRecord(appId, tableId, recordId, permissions);
        FileObject file = fileService.upload(
                permissions.tenantId(), appId, originalName, contentType,
                declaredSize, input, uploader);
        RecordAttachment created;
        try {
            created = RecordAttachment.create(
                    Ids.ulid(), permissions.tenantId(), appId, tableId, recordId, file.id());
            attachmentStore.insert(created);
        } catch (RuntimeException failure) {
            compensate(permissions.tenantId(), appId, file.id(), failure);
            throw failure;
        }
        return view(permissions.tenantId(), created);
    }

    public AttachmentView addVersion(
            String appId,
            String attachmentId,
            int expectedCurrentVersion,
            String originalName,
            String contentType,
            long declaredSize,
            InputStream input,
            String uploader,
            PermissionContext permissions) {
        RecordAttachment current = requireAttachment(
                permissions.tenantId(), appId, attachmentId);
        requireRecord(appId, current.tableId(), current.recordId(), permissions);
        if (current.currentVersion() != expectedCurrentVersion) {
            throw new WriteConflictException(
                    "附件当前版本已变为 " + current.currentVersion() + "，请刷新后重试");
        }

        FileObject file = fileService.upload(
                permissions.tenantId(), appId, originalName, contentType,
                declaredSize, input, uploader);
        RecordAttachment updated = current.appendVersion(file.id());
        try {
            if (!attachmentStore.compareAndSet(updated, current.aggregateVersion())) {
                throw new WriteConflictException("附件已被其他请求更新，请刷新后重试");
            }
        } catch (RuntimeException failure) {
            compensate(permissions.tenantId(), appId, file.id(), failure);
            throw failure;
        }
        return view(permissions.tenantId(), updated);
    }

    public AttachmentContent content(
            String appId,
            String attachmentId,
            Integer version,
            PermissionContext permissions) {
        RecordAttachment attachment = requireAttachment(
                permissions.tenantId(), appId, attachmentId);
        requireRecord(appId, attachment.tableId(), attachment.recordId(), permissions);
        int selectedVersion = version == null ? attachment.currentVersion() : version;
        RecordAttachment.Version selected = attachment.version(selectedVersion)
                .orElseThrow(() -> new IllegalArgumentException(
                        "附件版本不存在: " + selectedVersion));
        FileObject file = fileService.require(
                permissions.tenantId(), appId, selected.fileId());
        InputStream input = fileService.open(permissions.tenantId(), appId, selected.fileId());
        return new AttachmentContent(file, input);
    }

    public static boolean supportsInlinePreview(String contentType) {
        if (contentType == null) {
            return false;
        }
        String normalized = contentType.trim().toLowerCase(Locale.ROOT);
        int separator = normalized.indexOf(';');
        if (separator >= 0) {
            normalized = normalized.substring(0, separator).trim();
        }
        return INLINE_TYPES.contains(normalized);
    }

    private RecordAttachment requireAttachment(String tenantId, String appId, String attachmentId) {
        return attachmentStore.findById(tenantId, appId, attachmentId)
                .orElseThrow(() -> new IllegalArgumentException("附件不存在: " + attachmentId));
    }

    private void requireRecord(
            String appId, String tableId, String recordId, PermissionContext permissions) {
        Objects.requireNonNull(permissions, "permissions");
        QueryRequest request = new QueryRequest(
                List.of(),
                new FilterNode.Compare("id", ConditionOperator.EQ, List.of(recordId)),
                List.of(), 1, 1);
        if (queryService.query(appId, tableId, request, permissions).isEmpty()) {
            throw new IllegalArgumentException("记录不存在或不可见: " + recordId);
        }
    }

    private AttachmentView view(String tenantId, RecordAttachment attachment) {
        List<VersionView> versions = attachment.versions().stream()
                .map(version -> {
                    FileObject file = fileService.require(
                            tenantId, attachment.appId(), version.fileId());
                    return new VersionView(
                            version.version(), file.id(), file.fileName(), file.contentType(),
                            file.size(), file.sha256(), file.uploader(), file.createdAt());
                })
                .toList();
        return new AttachmentView(
                attachment.id(), attachment.tableId(), attachment.recordId(),
                attachment.currentVersion(), attachment.aggregateVersion(), versions);
    }

    private void compensate(
            String tenantId, String appId, String fileId, RuntimeException failure) {
        try {
            fileService.delete(tenantId, appId, fileId);
        } catch (RuntimeException cleanupFailure) {
            failure.addSuppressed(cleanupFailure);
        }
    }

    public record AttachmentView(
            String id,
            String tableId,
            String recordId,
            int currentVersion,
            long aggregateVersion,
            List<VersionView> versions) {
        public AttachmentView {
            versions = versions == null ? List.of() : List.copyOf(versions);
        }
    }

    public record VersionView(
            int version,
            String fileId,
            String fileName,
            String contentType,
            long size,
            String sha256,
            String uploader,
            String createdAt) {
    }

    public record AttachmentContent(FileObject file, InputStream input) {
    }
}

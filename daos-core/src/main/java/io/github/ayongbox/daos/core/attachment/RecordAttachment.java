package io.github.ayongbox.daos.core.attachment;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * 记录逻辑附件。版本只保存序号与文件标识，文件名、大小、哈希等事实由 FileObject 提供。
 */
public record RecordAttachment(
        String id,
        String tenantId,
        String appId,
        String tableId,
        String recordId,
        int currentVersion,
        long aggregateVersion,
        List<Version> versions) {

    public RecordAttachment {
        requireText(id, "附件标识");
        requireText(tenantId, "租户");
        requireText(appId, "应用");
        requireText(tableId, "表");
        requireText(recordId, "记录");
        if (currentVersion < 1) {
            throw new IllegalArgumentException("附件当前版本必须大于 0");
        }
        if (aggregateVersion < 0) {
            throw new IllegalArgumentException("附件聚合版本不能为负数");
        }
        versions = versions == null ? List.of() : List.copyOf(versions);
        if (versions.size() != currentVersion) {
            throw new IllegalArgumentException("附件版本列表与当前版本不一致");
        }
        Set<String> fileIds = new HashSet<>();
        for (int index = 0; index < versions.size(); index++) {
            Version version = versions.get(index);
            if (version == null || version.version() != index + 1) {
                throw new IllegalArgumentException("附件版本必须按 1 到当前版本连续排列");
            }
            if (!fileIds.add(version.fileId())) {
                throw new IllegalArgumentException("同一文件不能重复作为附件版本: " + version.fileId());
            }
        }
    }

    public static RecordAttachment create(
            String id,
            String tenantId,
            String appId,
            String tableId,
            String recordId,
            String fileId) {
        return new RecordAttachment(
                id, tenantId, appId, tableId, recordId,
                1, 0, List.of(new Version(1, fileId)));
    }

    public RecordAttachment appendVersion(String fileId) {
        List<Version> appended = new ArrayList<>(versions);
        appended.add(new Version(currentVersion + 1, fileId));
        return new RecordAttachment(
                id, tenantId, appId, tableId, recordId,
                currentVersion + 1, aggregateVersion + 1, appended);
    }

    public Version current() {
        return versions.get(versions.size() - 1);
    }

    public Optional<Version> version(int number) {
        return number < 1 || number > versions.size()
                ? Optional.empty()
                : Optional.of(versions.get(number - 1));
    }

    /** 不可变内容版本，只指向 FileService 管理的文件。 */
    public record Version(int version, String fileId) {
        public Version {
            if (version < 1) {
                throw new IllegalArgumentException("附件版本必须大于 0");
            }
            requireText(fileId, "文件标识");
        }
    }

    private static void requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + "不能为空");
        }
    }
}

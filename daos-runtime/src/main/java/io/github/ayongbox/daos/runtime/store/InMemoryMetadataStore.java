package io.github.ayongbox.daos.runtime.store;

import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.spi.MetadataStore;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 草稿仓储的内存实现。用于单机运行与测试，生产环境由持久化实现替换。
 */
public final class InMemoryMetadataStore implements MetadataStore {

    private final Map<String, SchemaApp> drafts = new HashMap<>();

    @Override
    public synchronized Optional<SchemaApp> findDraft(String appId) {
        return Optional.ofNullable(drafts.get(appId)).filter(app -> !app.deleted());
    }

    @Override
    public synchronized List<SchemaApp> findAllDrafts() {
        return drafts.values().stream()
                .filter(app -> !app.deleted())
                .sorted(Comparator.comparing(SchemaApp::code))
                .toList();
    }

    @Override
    public synchronized List<SchemaApp> findAllByCodeIncludingDeleted(String code) {
        return drafts.values().stream()
                .filter(app -> app.code().equals(code))
                .sorted(Comparator.comparing(SchemaApp::updatedAt).reversed())
                .toList();
    }

    @Override
    public synchronized void saveDraft(SchemaApp app) {
        drafts.put(app.id(), app);
    }
}

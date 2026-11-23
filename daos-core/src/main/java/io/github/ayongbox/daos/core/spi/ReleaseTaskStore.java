package io.github.ayongbox.daos.core.spi;

import io.github.ayongbox.daos.core.release.ReleaseTask;

import java.util.List;
import java.util.Optional;

/** 发布任务仓储。任务以 JSON 整体保存，由执行服务串行化同一任务的更新。 */
public interface ReleaseTaskStore {

    void append(ReleaseTask task);

    void update(ReleaseTask task);

    Optional<ReleaseTask> findById(String taskId);

    Optional<ReleaseTask> findLatest(String appId);

    List<ReleaseTask> listRunning();
}

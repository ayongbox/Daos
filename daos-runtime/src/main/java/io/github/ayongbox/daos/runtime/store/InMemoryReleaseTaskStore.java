package io.github.ayongbox.daos.runtime.store;

import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.spi.ReleaseTaskStore;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/** 单机与测试使用的发布任务内存仓储。 */
public final class InMemoryReleaseTaskStore implements ReleaseTaskStore {

    private final Map<String, ReleaseTask> tasks = new HashMap<>();

    @Override
    public synchronized void append(ReleaseTask task) {
        if (tasks.containsKey(task.taskId())) {
            throw new IllegalStateException("发布任务已存在: " + task.taskId());
        }
        tasks.put(task.taskId(), task);
    }

    @Override
    public synchronized void update(ReleaseTask task) {
        if (!tasks.containsKey(task.taskId())) {
            throw new IllegalStateException("发布任务不存在: " + task.taskId());
        }
        tasks.put(task.taskId(), task);
    }

    @Override
    public synchronized Optional<ReleaseTask> findById(String taskId) {
        return Optional.ofNullable(tasks.get(taskId));
    }

    @Override
    public synchronized Optional<ReleaseTask> findLatest(String appId) {
        return tasks.values().stream()
                .filter(task -> task.appId().equals(appId))
                .max(order());
    }

    @Override
    public synchronized List<ReleaseTask> listRunning() {
        List<ReleaseTask> result = new ArrayList<>();
        for (ReleaseTask task : tasks.values()) {
            if (task.status() == ReleaseTask.Status.RUNNING) {
                result.add(task);
            }
        }
        result.sort(order());
        return result;
    }

    private static Comparator<ReleaseTask> order() {
        return Comparator.comparing(ReleaseTask::createdAt)
                .thenComparing(ReleaseTask::taskId);
    }
}

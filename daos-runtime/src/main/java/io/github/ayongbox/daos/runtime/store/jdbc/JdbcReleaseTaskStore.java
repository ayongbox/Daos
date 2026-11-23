package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.core.release.ReleaseTask;
import io.github.ayongbox.daos.core.spi.ReleaseTaskStore;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

/** 发布任务 JDBC 仓储，完整保留冻结草稿、计划、确认与事件。 */
public final class JdbcReleaseTaskStore implements ReleaseTaskStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcReleaseTaskStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    @Override
    public void append(ReleaseTask task) {
        try {
            jdbc.update(
                    "INSERT INTO daos_release_task (task_id, app_id, created_at, payload)"
                            + " VALUES (?, ?, ?, ?)",
                    task.taskId(), task.appId(), task.createdAt(), codec.write(task));
        } catch (DuplicateKeyException error) {
            throw new IllegalStateException("发布任务已存在: " + task.taskId(), error);
        }
    }

    @Override
    public void update(ReleaseTask task) {
        int updated = jdbc.update(
                "UPDATE daos_release_task SET app_id = ?, created_at = ?, payload = ? WHERE task_id = ?",
                task.appId(), task.createdAt(), codec.write(task), task.taskId());
        if (updated == 0) {
            throw new IllegalStateException("发布任务不存在: " + task.taskId());
        }
    }

    @Override
    public Optional<ReleaseTask> findById(String taskId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_release_task WHERE task_id = ?", String.class, taskId)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, ReleaseTask.class));
    }

    @Override
    public Optional<ReleaseTask> findLatest(String appId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_release_task WHERE app_id = ? "
                                + "ORDER BY created_at DESC, task_id DESC",
                        String.class, appId)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, ReleaseTask.class));
    }

    @Override
    public List<ReleaseTask> listRunning() {
        return jdbc.queryForList("SELECT payload FROM daos_release_task", String.class)
                .stream()
                .map(payload -> codec.read(payload, ReleaseTask.class))
                .filter(task -> task.status() == ReleaseTask.Status.RUNNING)
                .sorted(java.util.Comparator.comparing(ReleaseTask::createdAt)
                        .thenComparing(ReleaseTask::taskId))
                .toList();
    }
}

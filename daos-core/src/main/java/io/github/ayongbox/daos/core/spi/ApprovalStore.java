package io.github.ayongbox.daos.core.spi;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.approval.ApprovalTask;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

/** 审批持久化契约。apply 必须把实例 CAS、任务变化与事件追加作为一个写入单元。 */
public interface ApprovalStore {

    void create(ApprovalInstance instance, ApprovalTask task, ApprovalEvent event);

    Optional<ApprovalInstance> findInstance(String tenantId, String instanceId);

    Optional<ApprovalInstance> findLatestByRecord(
            String tenantId, String appId, String tableId, String recordId);

    default Optional<ApprovalInstance> findActiveByRecord(
            String tenantId, String appId, String tableId, String recordId) {
        return findLatestByRecord(tenantId, appId, tableId, recordId)
                .filter(instance -> instance.status().active());
    }

    Optional<ApprovalTask> findTask(String tenantId, String taskId);

    List<ApprovalTask> findTasks(String tenantId, String instanceId);

    List<ApprovalEvent> findEvents(String tenantId, String instanceId);

    boolean isParticipant(String tenantId, String instanceId, String memberId);

    TaskPage queryTasks(TaskQuery query);

    TaskSummary summarize(String tenantId, String memberId, String now);

    void apply(
            ApprovalInstance instance,
            ApprovalTask currentTask,
            ApprovalTask nextTask,
            ApprovalEvent event,
            long expectedInstanceVersion);

    void appendEvent(ApprovalEvent event);

    enum TaskBox { TODO, DONE }

    enum DueFilter {
        ALL,
        OVERDUE,
        DUE_TODAY,
        NO_DUE
    }

    record TaskQuery(
            String tenantId,
            String memberId,
            TaskBox box,
            String appId,
            ApprovalInstance.Status instanceStatus,
            DueFilter due,
            int current,
            int size,
            String now) {
        public TaskQuery {
            Objects.requireNonNull(tenantId, "tenantId");
            Objects.requireNonNull(memberId, "memberId");
            box = box == null ? TaskBox.TODO : box;
            due = due == null ? DueFilter.ALL : due;
            Objects.requireNonNull(now, "now");
            if (current < 1) {
                current = 1;
            }
            if (size < 1) {
                size = 20;
            }
            if (size > 200) {
                size = 200;
            }
        }

        public int offset() {
            return (current - 1) * size;
        }
    }

    record TaskEntry(ApprovalTask task, ApprovalInstance instance) {
        public TaskEntry {
            Objects.requireNonNull(task, "task");
            Objects.requireNonNull(instance, "instance");
        }
    }

    record TaskPage(long total, int current, int size, List<TaskEntry> records) {
        public TaskPage {
            records = records == null ? List.of() : List.copyOf(records);
        }
    }

    record TaskSummary(long todoCount, long doneCount, long overdueCount) {
    }
}

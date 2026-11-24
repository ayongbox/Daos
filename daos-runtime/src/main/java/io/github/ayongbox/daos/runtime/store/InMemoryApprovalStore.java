package io.github.ayongbox.daos.runtime.store;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.approval.ApprovalTask;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.runtime.approval.ApprovalConflictException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/** 线程安全的单机内存审批仓储，约束语义与 JDBC 实现一致。 */
public final class InMemoryApprovalStore implements ApprovalStore {

    private final Map<String, ApprovalInstance> instances = new HashMap<>();
    private final Map<String, ApprovalTask> tasks = new HashMap<>();
    private final Map<String, ApprovalEvent> events = new HashMap<>();

    @Override
    public synchronized void create(ApprovalInstance instance, ApprovalTask task, ApprovalEvent event) {
        requireSameAggregate(instance, task, event);
        if (instances.containsKey(key(instance.tenantId(), instance.id()))) {
            throw new ApprovalConflictException("审批实例已存在: " + instance.id());
        }
        if (findActiveByRecord(instance.tenantId(), instance.appId(), instance.tableId(), instance.recordId())
                .isPresent()) {
            throw new ApprovalConflictException("同一记录只能有一个活动审批实例");
        }
        if (tasks.values().stream().anyMatch(item -> item.instanceId().equals(instance.id())
                && item.status() == ApprovalTask.Status.PENDING)) {
            throw new ApprovalConflictException("同一实例只能有一个活动任务");
        }
        if (events.values().stream().anyMatch(item -> item.instanceId().equals(event.instanceId())
                && item.sequence() == event.sequence())) {
            throw new ApprovalConflictException("审批事件序号重复: " + event.sequence());
        }
        instances.put(key(instance.tenantId(), instance.id()), instance);
        tasks.put(key(task.tenantId(), task.id()), task);
        events.put(key(event.tenantId(), event.id()), event);
    }

    @Override
    public synchronized Optional<ApprovalInstance> findInstance(String tenantId, String instanceId) {
        return Optional.ofNullable(instances.get(key(tenantId, instanceId)));
    }

    @Override
    public synchronized Optional<ApprovalInstance> findLatestByRecord(
            String tenantId, String appId, String tableId, String recordId) {
        return instances.values().stream()
                .filter(item -> item.tenantId().equals(tenantId))
                .filter(item -> item.appId().equals(appId))
                .filter(item -> item.tableId().equals(tableId))
                .filter(item -> item.recordId().equals(recordId))
                .max(Comparator.comparing(ApprovalInstance::createdAt)
                        .thenComparing(ApprovalInstance::id));
    }

    @Override
    public synchronized Optional<ApprovalTask> findTask(String tenantId, String taskId) {
        return Optional.ofNullable(tasks.get(key(tenantId, taskId)));
    }

    @Override
    public synchronized List<ApprovalTask> findTasks(String tenantId, String instanceId) {
        return tasks.values().stream()
                .filter(item -> item.tenantId().equals(tenantId) && item.instanceId().equals(instanceId))
                .sorted(Comparator.comparingInt(ApprovalTask::sequence))
                .toList();
    }

    @Override
    public synchronized List<ApprovalEvent> findEvents(String tenantId, String instanceId) {
        return events.values().stream()
                .filter(item -> item.tenantId().equals(tenantId) && item.instanceId().equals(instanceId))
                .sorted(Comparator.comparingInt(ApprovalEvent::sequence))
                .toList();
    }

    @Override
    public synchronized boolean isParticipant(String tenantId, String instanceId, String memberId) {
        ApprovalInstance instance = instances.get(key(tenantId, instanceId));
        if (instance == null) {
            return false;
        }
        return instance.initiatorId().equals(memberId) || tasks.values().stream()
                .anyMatch(item -> item.tenantId().equals(tenantId)
                        && item.instanceId().equals(instanceId)
                        && (item.assigneeId().equals(memberId)
                        || Objects.equals(item.actualOperatorId(), memberId)));
    }

    @Override
    public synchronized TaskPage queryTasks(TaskQuery query) {
        List<TaskEntry> matched = tasks.values().stream()
                .filter(task -> task.tenantId().equals(query.tenantId()))
                .filter(task -> query.appId() == null || task.appId().equals(query.appId()))
                .filter(task -> inBox(task, query.memberId(), query.box()))
                .map(task -> new TaskEntry(task, instances.get(key(task.tenantId(), task.instanceId()))))
                .filter(entry -> entry.instance() != null)
                .filter(entry -> query.instanceStatus() == null
                        || entry.instance().status() == query.instanceStatus())
                .filter(entry -> dueMatches(entry.task(), query.due(), query.now()))
                .sorted(query.box() == TaskBox.TODO ? todoOrder() : doneOrder())
                .toList();
        int from = Math.min(query.offset(), matched.size());
        int to = Math.min(from + query.size(), matched.size());
        return new TaskPage(matched.size(), query.current(), query.size(),
                new ArrayList<>(matched.subList(from, to)));
    }

    @Override
    public synchronized TaskSummary summarize(String tenantId, String memberId, String now) {
        long todo = tasks.values().stream()
                .filter(task -> task.tenantId().equals(tenantId))
                .filter(task -> inBox(task, memberId, TaskBox.TODO))
                .count();
        long done = tasks.values().stream()
                .filter(task -> task.tenantId().equals(tenantId))
                .filter(task -> inBox(task, memberId, TaskBox.DONE))
                .count();
        long overdue = tasks.values().stream()
                .filter(task -> task.tenantId().equals(tenantId))
                .filter(task -> inBox(task, memberId, TaskBox.TODO))
                .filter(task -> dueMatches(task, DueFilter.OVERDUE, now))
                .count();
        return new TaskSummary(todo, done, overdue);
    }

    @Override
    public synchronized void apply(
            ApprovalInstance instance,
            ApprovalTask currentTask,
            ApprovalTask nextTask,
            ApprovalEvent event,
            long expectedInstanceVersion) {
        requireSameAggregate(instance, currentTask, event);
        ApprovalInstance stored = instances.get(key(instance.tenantId(), instance.id()));
        ApprovalTask storedTask = tasks.get(key(currentTask.tenantId(), currentTask.id()));
        if (stored == null || storedTask == null || stored.version() != expectedInstanceVersion
                || instance.version() != expectedInstanceVersion + 1
                || stored.status() != ApprovalInstance.Status.PENDING
                || storedTask.status() != ApprovalTask.Status.PENDING) {
            throw new ApprovalConflictException("审批实例或任务已变化，请刷新后重试");
        }
        if (nextTask != null) {
            if (tasks.containsKey(key(nextTask.tenantId(), nextTask.id()))) {
                throw new ApprovalConflictException("审批任务已存在: " + nextTask.id());
            }
            requireSameAggregate(instance, nextTask, event);
        }
        boolean duplicateSequence = events.values().stream()
                .anyMatch(item -> item.tenantId().equals(event.tenantId())
                        && item.instanceId().equals(event.instanceId())
                        && item.sequence() == event.sequence());
        if (duplicateSequence) {
            throw new ApprovalConflictException("审批事件序号重复: " + event.sequence());
        }
        instances.put(key(instance.tenantId(), instance.id()), instance);
        tasks.put(key(currentTask.tenantId(), currentTask.id()), currentTask);
        if (nextTask != null) {
            tasks.put(key(nextTask.tenantId(), nextTask.id()), nextTask);
        }
        events.put(key(event.tenantId(), event.id()), event);
    }

    @Override
    public synchronized void appendEvent(ApprovalEvent event) {
        ApprovalInstance instance = instances.get(key(event.tenantId(), event.instanceId()));
        if (instance == null) {
            throw new IllegalStateException("审批实例不存在: " + event.instanceId());
        }
        boolean duplicate = events.values().stream().anyMatch(item -> item.tenantId().equals(event.tenantId())
                && item.instanceId().equals(event.instanceId()) && item.sequence() == event.sequence());
        if (duplicate || events.containsKey(key(event.tenantId(), event.id()))) {
            throw new ApprovalConflictException("审批事件已存在或序号重复");
        }
        events.put(key(event.tenantId(), event.id()), event);
    }

    private static boolean inBox(ApprovalTask task, String memberId, TaskBox box) {
        if (box == TaskBox.TODO) {
            return task.status() == ApprovalTask.Status.PENDING && task.assigneeId().equals(memberId);
        }
        return task.status() != ApprovalTask.Status.PENDING
                && task.status() != ApprovalTask.Status.CANCELLED
                && memberId.equals(task.actualOperatorId());
    }

    private static boolean dueMatches(ApprovalTask task, DueFilter filter, String now) {
        if (filter == DueFilter.ALL) {
            return true;
        }
        if (task.dueAt() == null) {
            return filter == DueFilter.NO_DUE;
        }
        if (filter == DueFilter.NO_DUE) {
            return false;
        }
        Instant due = Instant.parse(task.dueAt());
        Instant current = Instant.parse(now);
        if (filter == DueFilter.OVERDUE) {
            return due.isBefore(current);
        }
        return LocalDate.ofInstant(due, java.time.ZoneOffset.UTC)
                .equals(LocalDate.ofInstant(current, java.time.ZoneOffset.UTC));
    }

    private static Comparator<TaskEntry> todoOrder() {
        return Comparator.<TaskEntry, String>comparing(entry ->
                        entry.task().dueAt() == null ? "9999" : entry.task().dueAt())
                .thenComparing(entry -> entry.task().createdAt(), Comparator.reverseOrder())
                .thenComparing(entry -> entry.task().id());
    }

    private static Comparator<TaskEntry> doneOrder() {
        return Comparator.<TaskEntry, String>comparing(entry -> entry.task().completedAt(),
                        Comparator.reverseOrder())
                .thenComparing(entry -> entry.task().id(), Comparator.reverseOrder());
    }

    private static void requireSameAggregate(
            ApprovalInstance instance, ApprovalTask task, ApprovalEvent event) {
        if (!task.instanceId().equals(instance.id()) || !event.instanceId().equals(instance.id())
                || !task.tenantId().equals(instance.tenantId())
                || !event.tenantId().equals(instance.tenantId())
                || !task.appId().equals(instance.appId()) || !event.appId().equals(instance.appId())) {
            throw new IllegalArgumentException("审批实例、任务与事件归属不一致");
        }
    }

    private static String key(String tenantId, String id) {
        return tenantId + "\u0000" + id;
    }
}

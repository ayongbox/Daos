package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.approval.ApprovalTask;
import io.github.ayongbox.daos.core.ir.SqlStatement;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.runtime.approval.ApprovalConflictException;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.SqlExecutionException;

import java.sql.Clob;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * JDBC 审批仓储。所有写操作只经 DataAccessFacade，从而复用其线程绑定事务连接；
 * 查询也走同一门面，确保事务内能读到本次工作单元的一致状态。
 */
public final class JdbcApprovalStore implements ApprovalStore {

    private final DataAccessFacade dataAccess;
    private final JsonCodec codec;

    public JdbcApprovalStore(DataAccessFacade dataAccess, JsonCodec codec) {
        this.dataAccess = Objects.requireNonNull(dataAccess, "dataAccess");
        this.codec = Objects.requireNonNull(codec, "codec");
    }

    @Override
    public void create(ApprovalInstance instance, ApprovalTask task, ApprovalEvent event) {
        requireSameAggregate(instance, task, event);
        try {
            insertInstance(instance);
            insertTask(task);
            insertEvent(event);
        } catch (SqlExecutionException error) {
            throw new ApprovalConflictException("审批实例、活动任务或事件序号与现有数据冲突", error);
        }
    }

    @Override
    public Optional<ApprovalInstance> findInstance(String tenantId, String instanceId) {
        return one("SELECT payload AS \"payload\" FROM daos_approval_instance "
                        + "WHERE tenant_id = ? AND instance_id = ?",
                List.of(tenantId, instanceId), ApprovalInstance.class);
    }

    @Override
    public Optional<ApprovalInstance> findLatestByRecord(
            String tenantId, String appId, String tableId, String recordId) {
        return one("SELECT payload AS \"payload\" FROM daos_approval_instance "
                        + "WHERE tenant_id = ? AND app_id = ? AND table_id = ? AND record_id = ? "
                        + "ORDER BY created_at DESC, instance_id DESC",
                List.of(tenantId, appId, tableId, recordId), ApprovalInstance.class);
    }

    @Override
    public Optional<ApprovalInstance> findActiveByRecord(
            String tenantId, String appId, String tableId, String recordId) {
        return one("SELECT payload AS \"payload\" FROM daos_approval_instance "
                        + "WHERE tenant_id = ? AND app_id = ? AND table_id = ? AND record_id = ? "
                        + "AND status = 'PENDING'",
                List.of(tenantId, appId, tableId, recordId), ApprovalInstance.class);
    }

    @Override
    public Optional<ApprovalTask> findTask(String tenantId, String taskId) {
        return one("SELECT payload AS \"payload\" FROM daos_approval_task "
                        + "WHERE tenant_id = ? AND task_id = ?",
                List.of(tenantId, taskId), ApprovalTask.class);
    }

    @Override
    public List<ApprovalTask> findTasks(String tenantId, String instanceId) {
        return many("SELECT payload AS \"payload\" FROM daos_approval_task "
                        + "WHERE tenant_id = ? AND instance_id = ? ORDER BY sequence_no",
                List.of(tenantId, instanceId), ApprovalTask.class);
    }

    @Override
    public List<ApprovalEvent> findEvents(String tenantId, String instanceId) {
        return many("SELECT payload AS \"payload\" FROM daos_approval_event "
                        + "WHERE tenant_id = ? AND instance_id = ? ORDER BY sequence_no",
                List.of(tenantId, instanceId), ApprovalEvent.class);
    }

    @Override
    public boolean isParticipant(String tenantId, String instanceId, String memberId) {
        List<Map<String, Object>> rows = dataAccess.query(new SqlStatement(
                "SELECT i.initiator_id AS \"initiator_id\", t.assignee_id AS \"assignee_id\", "
                        + "t.actual_operator_id AS \"actual_operator_id\" "
                        + "FROM daos_approval_instance i LEFT JOIN daos_approval_task t "
                        + "ON t.instance_id = i.instance_id AND t.tenant_id = i.tenant_id "
                        + "WHERE i.tenant_id = ? AND i.instance_id = ?",
                List.of(tenantId, instanceId)));
        return rows.stream().anyMatch(row -> memberId.equals(text(row.get("initiator_id")))
                || memberId.equals(text(row.get("assignee_id")))
                || memberId.equals(text(row.get("actual_operator_id"))));
    }

    @Override
    public TaskPage queryTasks(TaskQuery query) {
        StringBuilder sql = new StringBuilder(
                "SELECT t.payload AS \"task_payload\", i.payload AS \"instance_payload\" "
                        + "FROM daos_approval_task t JOIN daos_approval_instance i "
                        + "ON i.instance_id = t.instance_id AND i.tenant_id = t.tenant_id "
                        + "WHERE t.tenant_id = ? AND ");
        List<Object> parameters = new ArrayList<>();
        parameters.add(query.tenantId());
        if (query.box() == TaskBox.TODO) {
            sql.append("t.assignee_id = ? AND t.status = 'PENDING'");
        } else {
            sql.append("t.actual_operator_id = ? AND t.status NOT IN ('PENDING', 'CANCELLED')");
        }
        parameters.add(query.memberId());
        if (query.appId() != null && !query.appId().isBlank()) {
            sql.append(" AND t.app_id = ?");
            parameters.add(query.appId());
        }
        if (query.instanceStatus() != null) {
            sql.append(" AND i.status = ?");
            parameters.add(query.instanceStatus().name());
        }
        List<TaskEntry> matched = dataAccess.query(new SqlStatement(sql.toString(), parameters)).stream()
                .map(row -> new TaskEntry(
                        codec.read(text(row.get("task_payload")), ApprovalTask.class),
                        codec.read(text(row.get("instance_payload")), ApprovalInstance.class)))
                .filter(entry -> dueMatches(entry.task(), query.due(), query.now()))
                .sorted(query.box() == TaskBox.TODO ? todoOrder() : doneOrder())
                .toList();
        int from = Math.min(query.offset(), matched.size());
        int to = Math.min(from + query.size(), matched.size());
        return new TaskPage(matched.size(), query.current(), query.size(),
                new ArrayList<>(matched.subList(from, to)));
    }

    @Override
    public TaskSummary summarize(String tenantId, String memberId, String now) {
        List<Map<String, Object>> rows = dataAccess.query(new SqlStatement(
                "SELECT status AS \"status\", assignee_id AS \"assignee_id\", "
                        + "actual_operator_id AS \"actual_operator_id\", due_at AS \"due_at\" "
                        + "FROM daos_approval_task WHERE tenant_id = ? "
                        + "AND (assignee_id = ? OR actual_operator_id = ?)",
                List.of(tenantId, memberId, memberId)));
        long todo = 0;
        long done = 0;
        long overdue = 0;
        for (Map<String, Object> row : rows) {
            String status = text(row.get("status"));
            if ("PENDING".equals(status) && memberId.equals(text(row.get("assignee_id")))) {
                todo++;
                String due = text(row.get("due_at"));
                if (due != null && Instant.parse(due).isBefore(Instant.parse(now))) {
                    overdue++;
                }
            } else if (!"PENDING".equals(status) && !"CANCELLED".equals(status)
                    && memberId.equals(text(row.get("actual_operator_id")))) {
                done++;
            }
        }
        return new TaskSummary(todo, done, overdue);
    }

    @Override
    public void apply(
            ApprovalInstance instance,
            ApprovalTask currentTask,
            ApprovalTask nextTask,
            ApprovalEvent event,
            long expectedInstanceVersion) {
        requireSameAggregate(instance, currentTask, event);
        if (nextTask != null) {
            requireSameAggregate(instance, nextTask, event);
        }
        int updated = dataAccess.update(new SqlStatement(
                "UPDATE daos_approval_instance SET current_task_id = ?, status = ?, version = ?, "
                        + "active_record_key = ?, updated_at = ?, payload = ? "
                        + "WHERE tenant_id = ? AND instance_id = ? AND version = ? AND status = 'PENDING'",
                java.util.Arrays.asList(instance.currentTaskId(), instance.status().name(), instance.version(),
                        instance.status().active() ? instance.recordId() : null,
                        instance.updatedAt(), codec.write(instance), instance.tenantId(), instance.id(),
                        expectedInstanceVersion)));
        if (updated != 1) {
            throw new ApprovalConflictException("审批实例版本或状态已变化，请刷新后重试");
        }
        int taskUpdated = dataAccess.update(new SqlStatement(
                "UPDATE daos_approval_task SET actual_operator_id = ?, status = ?, completed_at = ?, "
                        + "active_instance_key = NULL, payload = ? "
                        + "WHERE tenant_id = ? AND task_id = ? AND instance_id = ? AND status = 'PENDING'",
                java.util.Arrays.asList(currentTask.actualOperatorId(), currentTask.status().name(), currentTask.completedAt(),
                        codec.write(currentTask), currentTask.tenantId(), currentTask.id(),
                        currentTask.instanceId())));
        if (taskUpdated != 1) {
            throw new ApprovalConflictException("当前审批任务已被处理，请刷新后重试");
        }
        try {
            if (nextTask != null) {
                insertTask(nextTask);
            }
            insertEvent(event);
        } catch (SqlExecutionException error) {
            throw new ApprovalConflictException("审批任务或事件序号与现有数据冲突", error);
        }
    }

    @Override
    public void appendEvent(ApprovalEvent event) {
        try {
            insertEvent(event);
        } catch (SqlExecutionException error) {
            throw new ApprovalConflictException("审批事件已存在或序号重复", error);
        }
    }

    private void insertInstance(ApprovalInstance instance) {
        dataAccess.update(new SqlStatement(
                "INSERT INTO daos_approval_instance (instance_id, tenant_id, app_id, table_id, record_id, "
                        + "initiator_id, current_task_id, status, version, active_record_key, "
                        + "created_at, updated_at, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                List.of(instance.id(), instance.tenantId(), instance.appId(), instance.tableId(),
                        instance.recordId(), instance.initiatorId(), instance.currentTaskId(),
                        instance.status().name(), instance.version(),
                        instance.status().active() ? instance.recordId() : null,
                        instance.createdAt(), instance.updatedAt(), codec.write(instance))));
    }

    private void insertTask(ApprovalTask task) {
        dataAccess.update(new SqlStatement(
                "INSERT INTO daos_approval_task (task_id, instance_id, tenant_id, app_id, sequence_no, "
                        + "assignee_id, actual_operator_id, status, due_at, created_at, completed_at, "
                        + "active_instance_key, payload) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                java.util.Arrays.asList(task.id(), task.instanceId(), task.tenantId(), task.appId(),
                        task.sequence(), task.assigneeId(), task.actualOperatorId(), task.status().name(),
                        task.dueAt(), task.createdAt(), task.completedAt(),
                        task.status() == ApprovalTask.Status.PENDING ? task.instanceId() : null,
                        codec.write(task))));
    }

    private void insertEvent(ApprovalEvent event) {
        dataAccess.update(new SqlStatement(
                "INSERT INTO daos_approval_event (event_id, instance_id, tenant_id, app_id, sequence_no, "
                        + "task_id, event_type, operator_id, created_at, payload) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                List.of(event.id(), event.instanceId(), event.tenantId(), event.appId(), event.sequence(),
                        event.taskId(), event.type().name(), event.operatorId(), event.createdAt(),
                        codec.write(event))));
    }

    private <T> Optional<T> one(String sql, List<Object> parameters, Class<T> type) {
        List<T> values = many(sql, parameters, type);
        return values.stream().findFirst();
    }

    private <T> List<T> many(String sql, List<Object> parameters, Class<T> type) {
        return dataAccess.query(new SqlStatement(sql, parameters)).stream()
                .map(row -> codec.read(text(row.get("payload")), type))
                .toList();
    }

    private static String text(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Clob clob) {
            try {
                return clob.getSubString(1, Math.toIntExact(clob.length()));
            } catch (SQLException error) {
                throw new IllegalStateException("读取审批 JSON 失败", error);
            }
        }
        return String.valueOf(value);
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
        return LocalDate.ofInstant(due, ZoneOffset.UTC).equals(LocalDate.ofInstant(current, ZoneOffset.UTC));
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
}

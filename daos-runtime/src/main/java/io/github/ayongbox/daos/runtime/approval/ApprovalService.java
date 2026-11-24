package io.github.ayongbox.daos.runtime.approval;

import io.github.ayongbox.daos.core.approval.ApprovalEvent;
import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.approval.ApprovalTask;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.ir.FilterNode;
import io.github.ayongbox.daos.core.ir.PermissionContext;
import io.github.ayongbox.daos.core.ir.QueryRequest;
import io.github.ayongbox.daos.core.metadata.app.SchemaApp;
import io.github.ayongbox.daos.core.metadata.common.ActionType;
import io.github.ayongbox.daos.core.metadata.common.ConditionOperator;
import io.github.ayongbox.daos.core.metadata.common.EffectType;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.core.metadata.field.SchemaField;
import io.github.ayongbox.daos.core.metadata.identity.OrgMember;
import io.github.ayongbox.daos.core.metadata.permission.ResourceRef;
import io.github.ayongbox.daos.core.metadata.permission.SchemaPermission;
import io.github.ayongbox.daos.core.metadata.table.SchemaTable;
import io.github.ayongbox.daos.core.snapshot.SchemaSnapshot;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.core.spi.IdentityStore;
import io.github.ayongbox.daos.core.spi.SnapshotStore;
import io.github.ayongbox.daos.runtime.app.AppService;
import io.github.ayongbox.daos.runtime.exec.DataAccessFacade;
import io.github.ayongbox.daos.runtime.exec.DataQueryService;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;
import io.github.ayongbox.daos.runtime.identity.PermissionContextFactory;
import io.github.ayongbox.daos.runtime.identity.SessionPermissionService;
import io.github.ayongbox.daos.runtime.permission.PermissionRuleMatcher;

import java.time.Clock;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/** 内置单活动任务审批状态机。所有写动作在 DataAccessFacade 事务中完成。 */
public final class ApprovalService {

    private final ApprovalStore store;
    private final ApprovalRecordWriter recordWriter;
    private final DataQueryService queryService;
    private final SessionPermissionService permissionService;
    private final PermissionContextFactory contextFactory;
    private final IdentityStore identityStore;
    private final SnapshotStore snapshotStore;
    private final AppService appService;
    private final DataAccessFacade dataAccess;
    private final Clock clock;

    public ApprovalService(
            ApprovalStore store,
            ApprovalRecordWriter recordWriter,
            DataQueryService queryService,
            SessionPermissionService permissionService,
            PermissionContextFactory contextFactory,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            AppService appService,
            DataAccessFacade dataAccess) {
        this(store, recordWriter, queryService, permissionService, contextFactory, identityStore,
                snapshotStore, appService, dataAccess, Clock.systemUTC());
    }

    public ApprovalService(
            ApprovalStore store,
            ApprovalRecordWriter recordWriter,
            DataQueryService queryService,
            SessionPermissionService permissionService,
            PermissionContextFactory contextFactory,
            IdentityStore identityStore,
            SnapshotStore snapshotStore,
            AppService appService,
            DataAccessFacade dataAccess,
            Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.recordWriter = Objects.requireNonNull(recordWriter, "recordWriter");
        this.queryService = Objects.requireNonNull(queryService, "queryService");
        this.permissionService = Objects.requireNonNull(permissionService, "permissionService");
        this.contextFactory = Objects.requireNonNull(contextFactory, "contextFactory");
        this.identityStore = Objects.requireNonNull(identityStore, "identityStore");
        this.snapshotStore = Objects.requireNonNull(snapshotStore, "snapshotStore");
        this.appService = Objects.requireNonNull(appService, "appService");
        this.dataAccess = Objects.requireNonNull(dataAccess, "dataAccess");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public record StartCommand(
            String tableId,
            String recordId,
            String title,
            String assigneeId,
            String dueAt,
            Long expectedRecordVersion) {
    }

    public record ActionCommand(
            Long expectedInstanceVersion,
            Long expectedRecordVersion,
            String comment,
            String targetMemberId,
            String dueAt) {
    }

    public record Capabilities(
            boolean approve,
            boolean reject,
            boolean transfer,
            boolean addSign,
            boolean withdraw) {
    }

    public record Detail(
            ApprovalInstance instance,
            ApprovalTask currentTask,
            List<ApprovalEvent> events,
            long recordVersion,
            Capabilities capabilities) {
        public Detail {
            events = events == null ? List.of() : List.copyOf(events);
        }
    }

    public Detail start(Session session, String appId, StartCommand command) {
        Objects.requireNonNull(command, "command");
        requireMember(session);
        appService.requireWritable(appId);
        if (command.expectedRecordVersion() == null) {
            throw new IllegalArgumentException("发起审批必须提供 expectedRecordVersion");
        }
        return dataAccess.inTransaction(() -> {
            PermissionContext context = permissionService.resolve(session, appId);
            SchemaSnapshot snapshot = activeSnapshot(appId);
            requireFlow(context, snapshot.appCode(), ActionType.START);
            SchemaTable table = requireTable(snapshot.app(), command.tableId());
            Map<String, Object> record = readRecord(appId, table, command.recordId(), context)
                    .orElseThrow(() -> new ApprovalNotFoundException("业务记录不存在或不可见"));
            long actualVersion = recordVersion(record);
            if (actualVersion != command.expectedRecordVersion()) {
                throw new ApprovalConflictException("业务记录版本已变化，请刷新后重试");
            }
            String recordStatus = text(record.get(ApprovalRecordWriter.STATUS_FIELD));
            if (!"DRAFT".equalsIgnoreCase(recordStatus) && !"REJECTED".equalsIgnoreCase(recordStatus)) {
                throw new ApprovalConflictException("仅草稿或已驳回记录可以发起审批");
            }
            if (store.findActiveByRecord(session.tenantId(), appId, table.id(), command.recordId()).isPresent()) {
                throw new ApprovalConflictException("同一记录已有活动审批实例");
            }
            validateTarget(session.tenantId(), snapshot, table, command.recordId(), command.assigneeId(), null);
            String dueAt = validDueAt(command.dueAt());
            String now = Instant.now(clock).toString();
            String instanceId = Ids.ulid();
            String taskId = Ids.ulid();
            ApprovalInstance.StartSnapshot startSnapshot = recordWriter.createSnapshot(appId, table.id(), record);
            ApprovalTask task = new ApprovalTask(
                    taskId, instanceId, session.tenantId(), appId, 1, command.assigneeId(),
                    ApprovalTask.Status.PENDING, null, dueAt, now, null);
            ApprovalInstance instance = new ApprovalInstance(
                    instanceId, session.tenantId(), appId, table.id(), command.recordId(),
                    title(command.title(), table, record), startSnapshot, session.memberId(), taskId,
                    ApprovalInstance.Status.PENDING, 0, now, now, null);
            ApprovalEvent event = new ApprovalEvent(
                    Ids.ulid(), instanceId, session.tenantId(), appId, 1, taskId,
                    ApprovalEvent.Type.STARTED, session.memberId(), command.assigneeId(), null, now);
            long newRecordVersion = recordWriter.write(
                    appId, table.id(), command.recordId(), command.expectedRecordVersion(),
                    "PENDING", null, startSnapshot, context);
            store.create(instance, task, event);
            return detail(instance, context, snapshot.appCode(), newRecordVersion);
        });
    }

    public Detail detail(Session session, String appId, String instanceId) {
        requireMember(session);
        ApprovalInstance instance = requireInstance(session.tenantId(), appId, instanceId);
        PermissionContext context = permissionService.resolve(session, appId);
        SchemaSnapshot snapshot = activeSnapshot(appId);
        requireFlow(context, snapshot.appCode(), ActionType.VIEW);
        if (!store.isParticipant(session.tenantId(), instanceId, session.memberId())) {
            throw new AccessDeniedException("仅发起人或审批参与者可以查看审批详情");
        }
        SchemaTable table = requireTable(snapshot.app(), instance.tableId());
        Map<String, Object> record = readRecord(appId, table, instance.recordId(), context)
                .orElseThrow(() -> new AccessDeniedException("业务记录不存在或当前成员不可见"));
        return detail(instance, context, snapshot.appCode(), recordVersion(record));
    }

    public Optional<Detail> byRecord(Session session, String appId, String tableId, String recordId) {
        requireMember(session);
        PermissionContext context = permissionService.resolve(session, appId);
        SchemaSnapshot snapshot = activeSnapshot(appId);
        requireFlow(context, snapshot.appCode(), ActionType.VIEW);
        SchemaTable table = requireTable(snapshot.app(), tableId);
        Map<String, Object> record = readRecord(appId, table, recordId, context)
                .orElseThrow(() -> new ApprovalNotFoundException("业务记录不存在或不可见"));
        Optional<ApprovalInstance> instance = store.findLatestByRecord(
                session.tenantId(), appId, tableId, recordId);
        if (instance.isPresent()
                && !store.isParticipant(session.tenantId(), instance.get().id(), session.memberId())) {
            throw new AccessDeniedException("仅发起人或审批参与者可以查看审批详情");
        }
        return instance.map(item -> detail(item, context, snapshot.appCode(), recordVersion(record)));
    }

    public Detail approve(Session session, String appId, String instanceId, ActionCommand command) {
        return dataAccess.inTransaction(() -> {
            Prepared prepared = prepare(session, appId, instanceId, command, ActionType.APPROVE, true);
            String now = Instant.now(clock).toString();
            ApprovalTask completed = complete(prepared.task(), ApprovalTask.Status.APPROVED,
                    session.memberId(), now);
            ApprovalInstance updated = terminal(prepared.instance(), ApprovalInstance.Status.APPROVED, now);
            ApprovalEvent event = event(prepared, ApprovalEvent.Type.APPROVED, null, command.comment(), now);
            long recordVersion = recordWriter.write(appId, prepared.instance().tableId(),
                    prepared.instance().recordId(), requiredRecordVersion(command), "APPROVED", null,
                    prepared.instance().startSnapshot(), prepared.context());
            store.apply(updated, completed, null, event, prepared.instance().version());
            return detail(updated, prepared.context(), prepared.snapshot().appCode(), recordVersion);
        });
    }

    public Detail reject(Session session, String appId, String instanceId, ActionCommand command) {
        String reason = requiredText(command == null ? null : command.comment(), "驳回原因");
        return dataAccess.inTransaction(() -> {
            Prepared prepared = prepare(session, appId, instanceId, command, ActionType.REJECT, true);
            String now = Instant.now(clock).toString();
            ApprovalTask completed = complete(prepared.task(), ApprovalTask.Status.REJECTED,
                    session.memberId(), now);
            ApprovalInstance updated = terminal(prepared.instance(), ApprovalInstance.Status.REJECTED, now);
            ApprovalEvent event = event(prepared, ApprovalEvent.Type.REJECTED, null, reason, now);
            long recordVersion = recordWriter.write(appId, prepared.instance().tableId(),
                    prepared.instance().recordId(), requiredRecordVersion(command), "REJECTED", reason,
                    prepared.instance().startSnapshot(), prepared.context());
            store.apply(updated, completed, null, event, prepared.instance().version());
            return detail(updated, prepared.context(), prepared.snapshot().appCode(), recordVersion);
        });
    }

    public Detail transfer(Session session, String appId, String instanceId, ActionCommand command) {
        return handoff(session, appId, instanceId, command, false);
    }

    public Detail addSign(Session session, String appId, String instanceId, ActionCommand command) {
        return handoff(session, appId, instanceId, command, true);
    }

    private Detail handoff(
            Session session, String appId, String instanceId, ActionCommand command, boolean addSign) {
        return dataAccess.inTransaction(() -> {
            Prepared prepared = prepare(session, appId, instanceId, command,
                    addSign ? ActionType.ADD_SIGN : ActionType.TRANSFER, false);
            String target = requiredText(command.targetMemberId(), "目标成员");
            validateTarget(session.tenantId(), prepared.snapshot(),
                    requireTable(prepared.snapshot().app(), prepared.instance().tableId()),
                    prepared.instance().recordId(), target, prepared.task().assigneeId());
            String now = Instant.now(clock).toString();
            String dueAt = command.dueAt() == null ? prepared.task().dueAt() : validDueAt(command.dueAt());
            ApprovalTask completed = complete(prepared.task(), addSign
                    ? ApprovalTask.Status.ADD_SIGNED : ApprovalTask.Status.TRANSFERRED, session.memberId(), now);
            int sequence = store.findTasks(session.tenantId(), instanceId).stream()
                    .mapToInt(ApprovalTask::sequence).max().orElse(0) + 1;
            ApprovalTask next = new ApprovalTask(
                    Ids.ulid(), instanceId, session.tenantId(), appId, sequence, target,
                    ApprovalTask.Status.PENDING, null, dueAt, now, null);
            ApprovalInstance updated = new ApprovalInstance(
                    instanceId, session.tenantId(), appId, prepared.instance().tableId(),
                    prepared.instance().recordId(), prepared.instance().title(), prepared.instance().startSnapshot(),
                    prepared.instance().initiatorId(), next.id(), ApprovalInstance.Status.PENDING,
                    prepared.instance().version() + 1, prepared.instance().createdAt(), now, null);
            ApprovalEvent event = event(prepared, addSign
                    ? ApprovalEvent.Type.ADD_SIGNED : ApprovalEvent.Type.TRANSFERRED,
                    target, command.comment(), now);
            store.apply(updated, completed, next, event, prepared.instance().version());
            return detail(updated, prepared.context(), prepared.snapshot().appCode(), prepared.recordVersion());
        });
    }

    public Detail withdraw(Session session, String appId, String instanceId, ActionCommand command) {
        return dataAccess.inTransaction(() -> {
            Prepared prepared = prepare(session, appId, instanceId, command, ActionType.WITHDRAW, true);
            if (!prepared.instance().initiatorId().equals(session.memberId())) {
                throw new AccessDeniedException("仅发起人可以撤回审批");
            }
            String now = Instant.now(clock).toString();
            ApprovalTask cancelled = new ApprovalTask(
                    prepared.task().id(), instanceId, session.tenantId(), appId, prepared.task().sequence(),
                    prepared.task().assigneeId(), ApprovalTask.Status.CANCELLED, null,
                    prepared.task().dueAt(), prepared.task().createdAt(), now);
            ApprovalInstance updated = terminal(prepared.instance(), ApprovalInstance.Status.WITHDRAWN, now);
            ApprovalEvent event = event(prepared, ApprovalEvent.Type.WITHDRAWN, null, command.comment(), now);
            long recordVersion = recordWriter.write(appId, prepared.instance().tableId(),
                    prepared.instance().recordId(), requiredRecordVersion(command), "DRAFT", null,
                    prepared.instance().startSnapshot(), prepared.context());
            store.apply(updated, cancelled, null, event, prepared.instance().version());
            return detail(updated, prepared.context(), prepared.snapshot().appCode(), recordVersion);
        });
    }

    private Prepared prepare(
            Session session,
            String appId,
            String instanceId,
            ActionCommand command,
            ActionType action,
            boolean recordVersionRequired) {
        requireMember(session);
        Objects.requireNonNull(command, "command");
        appService.requireWritable(appId);
        if (command.expectedInstanceVersion() == null) {
            throw new IllegalArgumentException("审批动作必须提供 expectedInstanceVersion");
        }
        if (recordVersionRequired) {
            requiredRecordVersion(command);
        }
        ApprovalInstance instance = requireInstance(session.tenantId(), appId, instanceId);
        PermissionContext context = permissionService.resolve(session, appId);
        SchemaSnapshot snapshot = activeSnapshot(appId);
        requireFlow(context, snapshot.appCode(), action);
        if (instance.status() != ApprovalInstance.Status.PENDING
                || instance.version() != command.expectedInstanceVersion()) {
            throw new ApprovalConflictException("审批实例状态或版本已变化，请刷新后重试");
        }
        if (instance.currentTaskId() == null) {
            throw new ApprovalConflictException("审批当前任务不存在");
        }
        ApprovalTask task = store.findTask(session.tenantId(), instance.currentTaskId())
                .orElseThrow(() -> new ApprovalConflictException("审批当前任务不存在"));
        if (action == ActionType.WITHDRAW) {
            if (!instance.initiatorId().equals(session.memberId())) {
                throw new AccessDeniedException("仅发起人可以撤回审批");
            }
        } else if (!task.assigneeId().equals(session.memberId())) {
            throw new AccessDeniedException("仅当前审批人可以执行该动作");
        }
        if (task.status() != ApprovalTask.Status.PENDING) {
            throw new ApprovalConflictException("审批任务已被处理，请刷新后重试");
        }
        SchemaTable table = requireTable(snapshot.app(), instance.tableId());
        Map<String, Object> record = readRecord(appId, table, instance.recordId(), context)
                .orElseThrow(() -> new AccessDeniedException("业务记录不存在或当前成员不可见"));
        long actualRecordVersion = recordVersion(record);
        if (recordVersionRequired && actualRecordVersion != requiredRecordVersion(command)) {
            throw new ApprovalConflictException("业务记录版本已变化，请刷新后重试");
        }
        recordWriter.verifyCompatible(appId, table.id(), instance.startSnapshot());
        return new Prepared(snapshot, instance, task, context, actualRecordVersion);
    }

    private void validateTarget(
            String tenantId,
            SchemaSnapshot snapshot,
            SchemaTable table,
            String recordId,
            String targetMemberId,
            String currentAssigneeId) {
        String target = requiredText(targetMemberId, "审批人");
        if (target.equals(currentAssigneeId)) {
            throw new IllegalArgumentException("目标成员不能是当前审批人");
        }
        OrgMember member = identityStore.findMember(tenantId, target)
                .orElseThrow(() -> new IllegalArgumentException("目标成员不存在: " + target));
        if (!member.active()) {
            throw new IllegalArgumentException("目标成员必须属于当前租户且处于 ACTIVE 状态");
        }
        PermissionContext targetContext = contextFactory.create(
                tenantId, snapshot.appId(), target, snapshot.app().permissions());
        if (!flowAllowed(targetContext, snapshot.appCode(), ActionType.APPROVE)) {
            throw new AccessDeniedException("目标成员没有 flow:approve 权限");
        }
        if (!tableReadAllowed(targetContext, snapshot.appCode(), table.code())) {
            throw new AccessDeniedException("目标成员没有 table:read 权限");
        }
        if (readRecord(snapshot.appId(), table, recordId, targetContext).isEmpty()) {
            throw new AccessDeniedException("目标成员不可见该业务记录");
        }
    }

    private Optional<Map<String, Object>> readRecord(
            String appId, SchemaTable table, String recordId, PermissionContext context) {
        List<String> fields = table.fields().stream().filter(field -> !field.deleted())
                .map(SchemaField::code).toList();
        QueryRequest request = new QueryRequest(fields,
                new FilterNode.Compare("id", ConditionOperator.EQ, List.of(recordId)),
                List.of(), 1, 1);
        List<Map<String, Object>> rows = queryService.query(appId, table.id(), request, context);
        return rows.stream().findFirst();
    }

    private Detail detail(
            ApprovalInstance instance, PermissionContext context, String appCode, long recordVersion) {
        ApprovalTask current = instance.currentTaskId() == null ? null
                : store.findTask(instance.tenantId(), instance.currentTaskId()).orElse(null);
        List<ApprovalEvent> events = store.findEvents(instance.tenantId(), instance.id());
        boolean currentApprover = instance.status() == ApprovalInstance.Status.PENDING
                && current != null && current.status() == ApprovalTask.Status.PENDING
                && current.assigneeId().equals(context.subjectId());
        boolean initiator = instance.status() == ApprovalInstance.Status.PENDING
                && instance.initiatorId().equals(context.subjectId());
        Capabilities capabilities = new Capabilities(
                currentApprover && flowAllowed(context, appCode, ActionType.APPROVE),
                currentApprover && flowAllowed(context, appCode, ActionType.REJECT),
                currentApprover && flowAllowed(context, appCode, ActionType.TRANSFER),
                currentApprover && flowAllowed(context, appCode, ActionType.ADD_SIGN),
                initiator && flowAllowed(context, appCode, ActionType.WITHDRAW));
        return new Detail(instance, current, events, recordVersion, capabilities);
    }

    private ApprovalInstance requireInstance(String tenantId, String appId, String instanceId) {
        ApprovalInstance instance = store.findInstance(tenantId, instanceId)
                .orElseThrow(() -> new ApprovalNotFoundException("审批实例不存在: " + instanceId));
        if (!instance.appId().equals(appId)) {
            throw new ApprovalNotFoundException("审批实例不属于当前应用: " + instanceId);
        }
        return instance;
    }

    private SchemaSnapshot activeSnapshot(String appId) {
        return snapshotStore.findActive(appId)
                .orElseThrow(() -> new ApprovalNotFoundException("应用没有生效版本: " + appId));
    }

    private static SchemaTable requireTable(SchemaApp app, String tableId) {
        if (tableId == null || tableId.isBlank()) {
            throw new IllegalArgumentException("tableId 不能为空");
        }
        return app.tables().stream().filter(table -> table.id().equals(tableId) && !table.deleted())
                .findFirst().orElseThrow(() -> new ApprovalNotFoundException("审批表不存在: " + tableId));
    }

    private static ApprovalTask complete(
            ApprovalTask task, ApprovalTask.Status status, String operator, String now) {
        return new ApprovalTask(task.id(), task.instanceId(), task.tenantId(), task.appId(), task.sequence(),
                task.assigneeId(), status, operator, task.dueAt(), task.createdAt(), now);
    }

    private static ApprovalInstance terminal(
            ApprovalInstance instance, ApprovalInstance.Status status, String now) {
        return new ApprovalInstance(instance.id(), instance.tenantId(), instance.appId(), instance.tableId(),
                instance.recordId(), instance.title(), instance.startSnapshot(), instance.initiatorId(), null,
                status, instance.version() + 1, instance.createdAt(), now, now);
    }

    private ApprovalEvent event(
            Prepared prepared, ApprovalEvent.Type type, String target, String comment, String now) {
        int sequence = store.findEvents(prepared.instance().tenantId(), prepared.instance().id()).stream()
                .mapToInt(ApprovalEvent::sequence).max().orElse(0) + 1;
        return new ApprovalEvent(Ids.ulid(), prepared.instance().id(), prepared.instance().tenantId(),
                prepared.instance().appId(), sequence, prepared.task().id(), type,
                prepared.context().subjectId(), target, cleanComment(comment), now);
    }

    private static long requiredRecordVersion(ActionCommand command) {
        if (command == null || command.expectedRecordVersion() == null) {
            throw new IllegalArgumentException("该审批动作必须提供 expectedRecordVersion");
        }
        return command.expectedRecordVersion();
    }

    private static long recordVersion(Map<String, Object> record) {
        Object value = record.get("version");
        if (value instanceof Number number) {
            return number.longValue();
        }
        throw new ApprovalConflictException("业务记录缺少有效版本号");
    }

    private static String title(String requested, SchemaTable table, Map<String, Object> record) {
        if (requested != null && !requested.isBlank()) {
            return limit(requested.trim(), 255, "审批标题");
        }
        if (table.nameFieldId() != null) {
            String code = table.fields().stream().filter(field -> field.id().equals(table.nameFieldId()))
                    .map(SchemaField::code).findFirst().orElse(null);
            String value = text(record.get(code));
            if (value != null && !value.isBlank()) {
                return limit(value, 255, "审批标题");
            }
        }
        return limit(table.displayName() + "-" + text(record.get("id")), 255, "审批标题");
    }

    private static String validDueAt(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value).toString();
        } catch (DateTimeParseException error) {
            throw new IllegalArgumentException("dueAt 必须是 ISO-8601 时间", error);
        }
    }

    private static String cleanComment(String value) {
        return value == null || value.isBlank() ? null : limit(value.trim(), 2000, "审批意见");
    }

    private static String requiredText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + "不能为空");
        }
        return limit(value.trim(), 2000, name);
    }

    private static String limit(String value, int max, String name) {
        if (value.length() > max) {
            throw new IllegalArgumentException(name + "长度不能超过 " + max);
        }
        return value;
    }

    private static void requireMember(Session session) {
        if (session == null || session.memberId() == null || session.memberId().isBlank()) {
            throw new AccessDeniedException("登录账号必须关联组织成员");
        }
    }

    private static void requireFlow(PermissionContext context, String appCode, ActionType action) {
        if (!flowAllowed(context, appCode, action)) {
            throw new AccessDeniedException("无权限执行 flow:" + action.code());
        }
    }

    /** 与 DaosPermissionChecker 一致：FLOW 是应用级资源，按应用和动作裁决。 */
    private static boolean flowAllowed(PermissionContext context, String appCode, ActionType action) {
        Instant now = Instant.now();
        boolean allowed = false;
        for (SchemaPermission rule : context.permissions()) {
            if (!rule.enabled() || rule.deleted() || rule.resource().type() != ResourceType.FLOW
                    || !appCode.equals(rule.resource().appCode()) || !rule.actions().contains(action)
                    || !PermissionRuleMatcher.active(rule, now)) {
                continue;
            }
            PermissionRuleMatcher.SubjectMatch match = PermissionRuleMatcher.matchSubject(rule.subject(), context);
            if (match == PermissionRuleMatcher.SubjectMatch.NO_MATCH) {
                continue;
            }
            if (match == PermissionRuleMatcher.SubjectMatch.UNKNOWN) {
                if (rule.effect() == EffectType.DENY) {
                    return false;
                }
                continue;
            }
            if (rule.effect() == EffectType.DENY) {
                return false;
            }
            allowed = true;
        }
        return allowed;
    }

    private static boolean tableReadAllowed(PermissionContext context, String appCode, String tableCode) {
        ResourceRef table = new ResourceRef(ResourceType.TABLE, appCode, tableCode, List.of());
        return new io.github.ayongbox.daos.runtime.identity.ContextPermissionChecker(context)
                .isAllowed(context.subjectId(), table, ActionType.READ);
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private record Prepared(
            SchemaSnapshot snapshot,
            ApprovalInstance instance,
            ApprovalTask task,
            PermissionContext context,
            long recordVersion) {
    }
}

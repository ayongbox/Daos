package io.github.ayongbox.daos.runtime.approval;

import io.github.ayongbox.daos.core.approval.ApprovalInstance;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.core.spi.ApprovalStore;
import io.github.ayongbox.daos.runtime.identity.AccessDeniedException;

import java.time.Clock;
import java.time.Instant;
import java.util.Objects;

/** 我的待办/已办查询。处理人身份只能来自 Session.memberId。 */
public final class ApprovalTaskQueryService {

    private final ApprovalStore store;
    private final Clock clock;

    public ApprovalTaskQueryService(ApprovalStore store) {
        this(store, Clock.systemUTC());
    }

    public ApprovalTaskQueryService(ApprovalStore store, Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public ApprovalStore.TaskPage query(
            Session session,
            ApprovalStore.TaskBox box,
            String appId,
            ApprovalInstance.Status status,
            ApprovalStore.DueFilter due,
            int current,
            int size) {
        requireMember(session);
        return store.queryTasks(new ApprovalStore.TaskQuery(
                session.tenantId(), session.memberId(), box, appId, status, due,
                current, size, Instant.now(clock).toString()));
    }

    public ApprovalStore.TaskSummary summary(Session session) {
        requireMember(session);
        return store.summarize(session.tenantId(), session.memberId(), Instant.now(clock).toString());
    }

    private static void requireMember(Session session) {
        if (session == null || session.memberId() == null || session.memberId().isBlank()) {
            throw new AccessDeniedException("登录账号必须关联组织成员");
        }
    }
}

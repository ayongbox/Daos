package io.github.ayongbox.daos.runtime.approval;

/** 审批实例或任务不存在，或不属于当前租户。 */
public class ApprovalNotFoundException extends RuntimeException {
    public ApprovalNotFoundException(String message) {
        super(message);
    }
}

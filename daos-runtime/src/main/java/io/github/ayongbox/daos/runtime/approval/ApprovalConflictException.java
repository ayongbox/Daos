package io.github.ayongbox.daos.runtime.approval;

/** 审批状态、记录版本或实例版本发生冲突。 */
public class ApprovalConflictException extends RuntimeException {
    public ApprovalConflictException(String message) {
        super(message);
    }

    public ApprovalConflictException(String message, Throwable cause) {
        super(message, cause);
    }
}

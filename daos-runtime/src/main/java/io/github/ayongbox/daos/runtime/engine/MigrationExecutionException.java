package io.github.ayongbox.daos.runtime.engine;

import io.github.ayongbox.daos.core.migration.MigrationStatus;
import io.github.ayongbox.daos.core.release.ReleaseTask;

/** 冻结迁移执行未成功，携带补偿结果供异步任务持久化。 */
public final class MigrationExecutionException extends RuntimeException {

    private final MigrationStatus migrationStatus;
    private final ReleaseTask.RecoveryStatus recoveryStatus;
    private final String compensationError;

    public MigrationExecutionException(
            String message,
            Throwable cause,
            MigrationStatus migrationStatus,
            ReleaseTask.RecoveryStatus recoveryStatus,
            String compensationError) {
        super(message, cause);
        this.migrationStatus = migrationStatus;
        this.recoveryStatus = recoveryStatus;
        this.compensationError = compensationError;
    }

    public MigrationStatus migrationStatus() {
        return migrationStatus;
    }

    public ReleaseTask.RecoveryStatus recoveryStatus() {
        return recoveryStatus;
    }

    public String compensationError() {
        return compensationError;
    }
}

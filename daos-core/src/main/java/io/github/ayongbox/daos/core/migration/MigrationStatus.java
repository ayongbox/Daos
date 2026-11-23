package io.github.ayongbox.daos.core.migration;

/**
 * 迁移台账终态。执行中不落库，用户停止与执行失败分别记录。
 */
public enum MigrationStatus {
    APPLIED,
    ROLLED_BACK,
    FAILED,
    CANCELLED
}

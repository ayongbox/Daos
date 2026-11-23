package io.github.ayongbox.daos.runtime.app;

/**
 * 应用已归档。归档应用的运行端为只读，任何写入都应显式失败并提示原因。
 */
public class AppArchivedException extends RuntimeException {

    public AppArchivedException(String message) {
        super(message);
    }
}

package io.github.ayongbox.daos.runtime.engine;

/** 发布、重试、停止或快照校验与当前状态冲突。Web 层映射为 HTTP 409。 */
public final class ReleaseStateException extends RuntimeException {

    public ReleaseStateException(String message) {
        super(message);
    }
}

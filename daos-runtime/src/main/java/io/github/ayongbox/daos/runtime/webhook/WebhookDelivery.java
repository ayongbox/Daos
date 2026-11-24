package io.github.ayongbox.daos.runtime.webhook;

import java.util.Objects;

/**
 * 一次 Webhook 投递记录。失败累计到 {@link WebhookAdminService#MAX_ATTEMPTS} 次后进入死信。
 */
public record WebhookDelivery(
        String id,
        String eventType,
        String status,
        int attempts,
        String lastError,
        String occurredAt,
        String payload) {

    public static final String SUCCESS = "SUCCESS";
    public static final String FAILED = "FAILED";
    public static final String DEAD = "DEAD";

    public WebhookDelivery {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(eventType, "eventType");
        status = status == null || status.isBlank() ? FAILED : status;
        attempts = Math.max(attempts, 0);
        occurredAt = occurredAt == null ? "" : occurredAt;
        payload = payload == null ? "" : payload;
    }
}

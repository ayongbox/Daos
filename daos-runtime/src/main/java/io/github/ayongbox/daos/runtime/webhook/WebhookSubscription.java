package io.github.ayongbox.daos.runtime.webhook;

import java.util.List;
import java.util.Objects;

/**
 * 应用级 Webhook 订阅。投递记录内嵌保存，数量受单应用使用规模约束。
 */
public record WebhookSubscription(
        String id,
        String tenantId,
        String appId,
        List<String> eventTypes,
        String targetUrl,
        String secret,
        boolean enabled,
        String createdAt,
        String updatedAt,
        List<WebhookDelivery> deliveries) {

    public WebhookSubscription {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(tenantId, "tenantId");
        Objects.requireNonNull(appId, "appId");
        eventTypes = eventTypes == null ? List.of() : List.copyOf(eventTypes);
        targetUrl = Objects.requireNonNull(targetUrl, "targetUrl");
        secret = secret == null ? "" : secret;
        createdAt = createdAt == null ? "" : createdAt;
        updatedAt = updatedAt == null ? "" : updatedAt;
        deliveries = deliveries == null ? List.of() : List.copyOf(deliveries);
    }

    public WebhookSubscription withEnabled(boolean value, String now) {
        return new WebhookSubscription(
                id, tenantId, appId, eventTypes, targetUrl, secret,
                value, createdAt, now, deliveries);
    }

    public WebhookSubscription withDeliveries(List<WebhookDelivery> value, String now) {
        return new WebhookSubscription(
                id, tenantId, appId, eventTypes, targetUrl, secret,
                enabled, createdAt, now, value);
    }
}

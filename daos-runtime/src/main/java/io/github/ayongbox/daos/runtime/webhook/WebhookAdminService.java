package io.github.ayongbox.daos.runtime.webhook;

import io.github.ayongbox.daos.core.audit.AuditAction;
import io.github.ayongbox.daos.core.audit.AuditOutcome;
import io.github.ayongbox.daos.core.common.Ids;
import io.github.ayongbox.daos.core.metadata.common.ResourceType;
import io.github.ayongbox.daos.core.spi.MetadataStore;
import io.github.ayongbox.daos.runtime.audit.AuditLog;
import io.github.ayongbox.daos.runtime.store.jdbc.JdbcWebhookStore;

import java.net.URI;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 应用 Webhook 订阅、测试投递与死信重试。
 */
public final class WebhookAdminService {

    public static final int MAX_ATTEMPTS = 3;
    public static final Set<String> EVENT_TYPES = Set.of(
            "app.released", "flow.instance.ended", "record.changed");

    private final JdbcWebhookStore store;
    private final WebhookDispatcher dispatcher;
    private final MetadataStore metadataStore;
    private final AuditLog auditLog;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public WebhookAdminService(
            JdbcWebhookStore store,
            WebhookDispatcher dispatcher,
            MetadataStore metadataStore,
            AuditLog auditLog,
            Clock clock) {
        this.store = Objects.requireNonNull(store, "store");
        this.dispatcher = Objects.requireNonNull(dispatcher, "dispatcher");
        this.metadataStore = Objects.requireNonNull(metadataStore, "metadataStore");
        this.auditLog = Objects.requireNonNull(auditLog, "auditLog");
        this.clock = Objects.requireNonNull(clock, "clock");
    }

    public List<WebhookSubscription> list(String tenantId, String appId) {
        requireApp(appId);
        return store.list(tenantId, appId);
    }

    public WebhookSubscription create(
            String tenantId, String operator, String appId,
            List<String> eventTypes, String targetUrl, String secret) {
        requireApp(appId);
        List<String> events = normalizeEvents(eventTypes);
        String url = requireUrl(targetUrl);
        String now = now();
        WebhookSubscription subscription = new WebhookSubscription(
                Ids.ulid(), tenantId, appId, events, url,
                secret == null || secret.isBlank() ? randomHex(32) : secret.trim(),
                true, now, now, List.of());
        store.save(subscription);
        record(tenantId, appId, operator, AuditAction.CREATE, subscription.id(),
                "新建 Webhook 订阅", Map.of("events", events, "targetUrl", url));
        return subscription;
    }

    public WebhookSubscription updateEnabled(
            String tenantId, String operator, String appId, String id, boolean enabled) {
        requireApp(appId);
        WebhookSubscription current = require(tenantId, appId, id);
        WebhookSubscription updated = current.withEnabled(enabled, now());
        store.save(updated);
        record(tenantId, appId, operator, AuditAction.UPDATE, id,
                (enabled ? "启用" : "停用") + " Webhook 订阅", Map.of());
        return updated;
    }

    public void delete(String tenantId, String operator, String appId, String id) {
        requireApp(appId);
        WebhookSubscription current = require(tenantId, appId, id);
        store.delete(tenantId, appId, current.id());
        record(tenantId, appId, operator, AuditAction.DELETE, id, "删除 Webhook 订阅", Map.of());
    }

    public WebhookSubscription testDelivery(
            String tenantId, String operator, String appId, String id) {
        requireApp(appId);
        WebhookSubscription current = require(tenantId, appId, id);
        String eventType = current.eventTypes().isEmpty()
                ? "app.released" : current.eventTypes().get(0);
        WebhookDispatcher.Attempt attempt = dispatcher.dispatch(current, eventType);
        WebhookDelivery delivery = new WebhookDelivery(
                Ids.ulid(), eventType,
                attempt.success() ? WebhookDelivery.SUCCESS : WebhookDelivery.FAILED,
                1, attempt.error(), now(), attempt.body());
        WebhookSubscription updated = current.withDeliveries(
                append(current.deliveries(), delivery), now());
        store.save(updated);
        record(tenantId, appId, operator, AuditAction.UPDATE, id, "测试投递 Webhook",
                Map.of("event", eventType, "success", attempt.success()));
        return updated;
    }

    public WebhookSubscription retryDelivery(
            String tenantId, String operator, String appId, String id, String deliveryId) {
        requireApp(appId);
        WebhookSubscription current = require(tenantId, appId, id);
        WebhookDelivery delivery = current.deliveries().stream()
                .filter(item -> item.id().equals(deliveryId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("投递记录不存在: " + deliveryId));

        int attempts = delivery.attempts() + 1;
        WebhookDispatcher.Attempt attempt = dispatcher.dispatch(current, delivery.eventType());
        String status = attempt.success()
                ? WebhookDelivery.SUCCESS
                : attempts >= MAX_ATTEMPTS ? WebhookDelivery.DEAD : WebhookDelivery.FAILED;
        WebhookDelivery retried = new WebhookDelivery(
                delivery.id(), delivery.eventType(), status, attempts,
                attempt.error(), now(), attempt.body());

        List<WebhookDelivery> deliveries = new ArrayList<>();
        for (WebhookDelivery item : current.deliveries()) {
            deliveries.add(item.id().equals(deliveryId) ? retried : item);
        }
        WebhookSubscription updated = current.withDeliveries(deliveries, now());
        store.save(updated);
        record(tenantId, appId, operator, AuditAction.UPDATE, id, "重试 Webhook 投递",
                Map.of("deliveryId", deliveryId, "attempts", attempts, "success", attempt.success()));
        return updated;
    }

    private static List<WebhookDelivery> append(
            List<WebhookDelivery> deliveries, WebhookDelivery delivery) {
        List<WebhookDelivery> result = new ArrayList<>(deliveries);
        result.add(delivery);
        return result;
    }

    private WebhookSubscription require(String tenantId, String appId, String id) {
        if (id == null || id.isBlank()) {
            throw new IllegalArgumentException("webhook id 不能为空");
        }
        return store.find(tenantId, appId, id)
                .orElseThrow(() -> new IllegalArgumentException("Webhook 订阅不存在: " + id));
    }

    private void requireApp(String appId) {
        if (appId == null || appId.isBlank()) {
            throw new IllegalArgumentException("appId 不能为空");
        }
        metadataStore.findDraft(appId)
                .orElseThrow(() -> new IllegalArgumentException("应用不存在: " + appId));
    }

    private static List<String> normalizeEvents(List<String> eventTypes) {
        if (eventTypes == null || eventTypes.isEmpty()) {
            throw new IllegalArgumentException("至少选择一个订阅事件");
        }
        Set<String> events = new LinkedHashSet<>();
        for (String eventType : eventTypes) {
            String value = eventType == null ? "" : eventType.trim().toLowerCase(Locale.ROOT);
            if (!EVENT_TYPES.contains(value)) {
                throw new IllegalArgumentException("不支持的事件类型: " + eventType);
            }
            events.add(value);
        }
        return List.copyOf(events);
    }

    private static String requireUrl(String targetUrl) {
        if (targetUrl == null || targetUrl.isBlank()) {
            throw new IllegalArgumentException("目标 URL 不能为空");
        }
        try {
            URI uri = URI.create(targetUrl.trim());
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if (!scheme.equals("http") && !scheme.equals("https")) {
                throw new IllegalArgumentException("目标 URL 仅支持 http/https");
            }
            return uri.toString();
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("目标 URL 不合法: " + targetUrl);
        }
    }

    private String randomHex(int bytes) {
        byte[] buffer = new byte[bytes];
        random.nextBytes(buffer);
        return HexFormat.of().formatHex(buffer);
    }

    private void record(
            String tenantId, String appId, String operator,
            AuditAction action, String resourceId, String message, Map<String, Object> detail) {
        auditLog.record(tenantId, appId, operator, action, ResourceType.APP, resourceId,
                AuditOutcome.SUCCESS, message, detail);
    }

    private String now() {
        return Instant.now(clock).toString();
    }
}

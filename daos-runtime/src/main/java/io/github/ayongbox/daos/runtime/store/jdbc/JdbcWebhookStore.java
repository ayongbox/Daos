package io.github.ayongbox.daos.runtime.store.jdbc;

import io.github.ayongbox.daos.runtime.webhook.WebhookSubscription;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

/**
 * Webhook 订阅仓储。payload 内嵌投递记录，按租户与应用读取。
 */
public final class JdbcWebhookStore {

    private final JdbcTemplate jdbc;
    private final JsonCodec codec;

    public JdbcWebhookStore(JdbcTemplate jdbc, JsonCodec codec) {
        this.jdbc = jdbc;
        this.codec = codec;
    }

    public List<WebhookSubscription> list(String tenantId, String appId) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_webhook WHERE tenant_id = ? AND app_id = ?"
                                + " ORDER BY updated_at DESC, webhook_id DESC",
                        String.class, tenantId, appId)
                .stream()
                .map(payload -> codec.read(payload, WebhookSubscription.class))
                .toList();
    }

    public Optional<WebhookSubscription> find(String tenantId, String appId, String id) {
        return jdbc.queryForList(
                        "SELECT payload FROM daos_webhook"
                                + " WHERE tenant_id = ? AND app_id = ? AND webhook_id = ?",
                        String.class, tenantId, appId, id)
                .stream()
                .findFirst()
                .map(payload -> codec.read(payload, WebhookSubscription.class));
    }

    public void save(WebhookSubscription subscription) {
        try {
            int updated = jdbc.update(
                    "UPDATE daos_webhook SET payload = ?, updated_at = ?"
                            + " WHERE tenant_id = ? AND webhook_id = ?",
                    codec.write(subscription), subscription.updatedAt(),
                    subscription.tenantId(), subscription.id());
            if (updated == 0) {
                jdbc.update(
                        "INSERT INTO daos_webhook (tenant_id, webhook_id, app_id, updated_at, payload)"
                                + " VALUES (?, ?, ?, ?, ?)",
                        subscription.tenantId(), subscription.id(), subscription.appId(),
                        subscription.updatedAt(), codec.write(subscription));
            }
        } catch (DuplicateKeyException e) {
            throw new IllegalStateException("Webhook 订阅已存在: " + subscription.id(), e);
        }
    }

    public void delete(String tenantId, String appId, String id) {
        jdbc.update(
                "DELETE FROM daos_webhook WHERE tenant_id = ? AND app_id = ? AND webhook_id = ?",
                tenantId, appId, id);
    }
}

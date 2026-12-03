package io.github.ayongbox.daos.web.admin;

import io.github.ayongbox.baseon.core.model.R;
import io.github.ayongbox.daos.core.auth.Session;
import io.github.ayongbox.daos.runtime.webhook.WebhookAdminService;
import io.github.ayongbox.daos.runtime.webhook.WebhookDelivery;
import io.github.ayongbox.daos.runtime.webhook.WebhookSubscription;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Objects;

import static io.github.ayongbox.daos.web.auth.AdminSessions.operator;
import static io.github.ayongbox.daos.web.auth.AdminSessions.session;

/**
 * 应用级 Webhook 订阅管理。签名密钥只在创建响应中明文返回一次。
 */
@Tag(name = "Webhook 管理")
@RestController
@RequestMapping("/api/apps/{appId}/webhooks")
public class WebhookAdminController {

    private final WebhookAdminService webhookAdminService;

    public WebhookAdminController(WebhookAdminService webhookAdminService) {
        this.webhookAdminService = Objects.requireNonNull(webhookAdminService);
    }

    @Operation(summary = "查询订阅列表")
    @GetMapping
    public R<List<WebhookView>> list(@PathVariable String appId, HttpServletRequest request) {
        Session session = session(request);
        return R.ok(webhookAdminService.list(session.tenantId(), appId).stream()
                .map(WebhookView::of)
                .toList());
    }

    @Operation(summary = "创建订阅配置")
    @PostMapping
    public R<CreateResponse> create(
            @PathVariable String appId,
            @RequestBody CreateWebhookRequest body,
            HttpServletRequest request) {
        Session session = session(request);
        WebhookSubscription subscription = webhookAdminService.create(
                session.tenantId(), operator(session), appId,
                body.eventTypes(), body.targetUrl(), body.secret());
        return R.ok(new CreateResponse(WebhookView.of(subscription), subscription.secret()));
    }

    @Operation(summary = "更新订阅状态")
    @PutMapping("/{id}")
    public R<WebhookView> update(
            @PathVariable String appId,
            @PathVariable String id,
            @RequestBody UpdateWebhookRequest body,
            HttpServletRequest request) {
        Session session = session(request);
        if (body.enabled() == null) {
            throw new IllegalArgumentException("enabled 不能为空");
        }
        return R.ok(WebhookView.of(webhookAdminService.updateEnabled(
                session.tenantId(), operator(session), appId, id, body.enabled())));
    }

    @Operation(summary = "删除订阅配置")
    @DeleteMapping("/{id}")
    public R<Void> delete(
            @PathVariable String appId,
            @PathVariable String id,
            HttpServletRequest request) {
        Session session = session(request);
        webhookAdminService.delete(session.tenantId(), operator(session), appId, id);
        return R.ok();
    }

    @Operation(summary = "测试消息投递")
    @PostMapping("/{id}/test")
    public R<WebhookView> test(
            @PathVariable String appId,
            @PathVariable String id,
            HttpServletRequest request) {
        Session session = session(request);
        return R.ok(WebhookView.of(webhookAdminService.testDelivery(
                session.tenantId(), operator(session), appId, id)));
    }

    @Operation(summary = "重试消息投递")
    @PostMapping("/{id}/deliveries/{deliveryId}/retry")
    public R<WebhookView> retry(
            @PathVariable String appId,
            @PathVariable String id,
            @PathVariable String deliveryId,
            HttpServletRequest request) {
        Session session = session(request);
        return R.ok(WebhookView.of(webhookAdminService.retryDelivery(
                session.tenantId(), operator(session), appId, id, deliveryId)));
    }

    public record CreateWebhookRequest(
            List<String> eventTypes, String targetUrl, String secret) {
    }

    public record UpdateWebhookRequest(Boolean enabled) {
    }

    public record CreateResponse(WebhookView subscription, String secret) {
    }

    public record WebhookView(
            String id,
            List<String> eventTypes,
            String targetUrl,
            String secretPreview,
            boolean enabled,
            String createdAt,
            String updatedAt,
            List<DeliveryView> deliveries) {

        static WebhookView of(WebhookSubscription subscription) {
            return new WebhookView(
                    subscription.id(), subscription.eventTypes(), subscription.targetUrl(),
                    mask(subscription.secret()), subscription.enabled(),
                    subscription.createdAt(), subscription.updatedAt(),
                    subscription.deliveries().stream().map(DeliveryView::of).toList());
        }

        private static String mask(String secret) {
            if (secret == null || secret.isBlank()) {
                return "";
            }
            if (secret.length() <= 8) {
                return "••••";
            }
            return secret.substring(0, 4) + "…" + secret.substring(secret.length() - 4);
        }
    }

    public record DeliveryView(
            String id,
            String eventType,
            String status,
            int attempts,
            String lastError,
            String occurredAt,
            String payload) {

        static DeliveryView of(WebhookDelivery delivery) {
            return new DeliveryView(
                    delivery.id(), delivery.eventType(), delivery.status(), delivery.attempts(),
                    delivery.lastError(), delivery.occurredAt(), delivery.payload());
        }
    }
}

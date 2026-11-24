package io.github.ayongbox.daos.runtime.webhook;

import io.github.ayongbox.daos.runtime.store.jdbc.JsonCodec;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;

/**
 * 实际发起一次 HTTP 投递。网络失败与 4xx/5xx 都按失败记录，由服务层累计重试。
 */
public final class WebhookDispatcher {

    private final JsonCodec codec;
    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(1))
            .build();

    public WebhookDispatcher(JsonCodec codec) {
        this.codec = Objects.requireNonNull(codec, "codec");
    }

    public Attempt dispatch(WebhookSubscription subscription, String eventType) {
        String body = codec.write(Map.of(
                "event", eventType,
                "appId", subscription.appId(),
                "subscriptionId", subscription.id(),
                "occurredAt", Instant.now().toString()));
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(subscription.targetUrl()))
                    .timeout(Duration.ofSeconds(3))
                    .header("Content-Type", "application/json")
                    .header("X-Daos-Event", eventType)
                    .POST(HttpRequest.BodyPublishers.ofString(body));
            if (!subscription.secret().isBlank()) {
                builder.header("X-Daos-Signature", signature(subscription.secret(), body));
            }
            HttpResponse<Void> response = client.send(
                    builder.build(), HttpResponse.BodyHandlers.discarding());
            int status = response.statusCode();
            boolean success = status >= 200 && status < 300;
            return new Attempt(success, success ? null : "HTTP " + status, body);
        } catch (Exception e) {
            String message = e.getClass().getSimpleName()
                    + (e.getMessage() == null ? "" : ": " + e.getMessage());
            return new Attempt(false, message, body);
        }
    }

    private static String signature(String secret, String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return "sha256=" + HexFormat.of().formatHex(
                    mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return "";
        }
    }

    public record Attempt(boolean success, String error, String body) {
    }
}

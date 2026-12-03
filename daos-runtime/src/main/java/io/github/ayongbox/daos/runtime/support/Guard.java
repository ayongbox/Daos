package io.github.ayongbox.daos.runtime.support;

/**
 * 服务层参数守卫。
 *
 * <p>HTTP 入口的字段校验由 {@code @Valid} 承担；服务层守卫防的是非 HTTP 调用方
 * （demo 种子、Webhook、开放 API）绕过参数校验直达服务方法。</p>
 */
public final class Guard {

    private Guard() {
    }

    /** 非空文本校验，返回去除首尾空白后的值。 */
    public static String requireText(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException(name + " 不能为空");
        }
        return value.trim();
    }
}

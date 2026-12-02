/**
 * 仓储与扩展点契约：所有持久化访问的接口边界。
 *
 * <p>约束：实现只允许出现在 {@code runtime.store}（InMemory 与 jdbc 双实现），
 * core 自身不提供任何实现，保证契约可独立演进。</p>
 */
package io.github.ayongbox.daos.core.spi;

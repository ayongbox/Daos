/**
 * 三路编译管线契约：DDL、查询、渲染的编译器接口与方言抽象。
 *
 * <p>约束：只定义接口与纯函数，实现位于 {@code runtime.engine}；
 * 编译管线不得访问数据库，保证可快照比对。</p>
 */
package io.github.ayongbox.daos.core.pipeline;

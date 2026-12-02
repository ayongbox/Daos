# 模块地图

- 状态：已接受
- 关联：`docs/architecture/project-layout.md`、`.features/features.md`
- 用途：把 40 项功能落到具体模块与子域，作为排期与代码归属的唯一依据

## 后端

| 模块 | 子域（与代码包名一致） | 覆盖功能 |
|---|---|---|
| `daos-core` | `metadata` | F00-01 元数据模型、F00-03 字典与枚举、F00-04 资源与动作定义 |
| | `pipeline`、`ir`、`snapshot` | F00-02 三路编译管线（契约与 IR），实现位于 `runtime/engine` |
| | `auth`、`tenant` | F01-01 租户上下文契约、F01-06 权限裁决契约、F01-09 数据范围契约 |
| | `spi` | F00-06 扩展装配契约、仓储契约，实现位于 `runtime/store` |
| `daos-runtime` | `identity`、`auth`、`tenant`、`audit`、`businessdomain` | F01-02 组织与成员、F01-03 身份源适配、F01-04 平台级角色、F01-05 应用级角色、F01-07 审计日志、F01-08 配置中心 |
| | `exec`、`engine`、`store` | F02-01 数据服务、F02-02 查询编译执行、F02-03 结构演进 |
| | `attachment`、`file` | F02-06 附件与文件存储 |
| | `app`、`form`、`view`、`menu`、`permission`、`dictionary` | F03-01~F03-04 应用与设计的运行态支撑 |
| | `approval` | F03-08 流程人机交互（审批实现） |
| | `apikey`、`webhook` | F02-07 开放 API 与凭证、F02-04 事件投递（Webhook 部分） |
| | `flow`（规划中） | F03-06 BPMN 引擎封装 |
| | `integration`（规划中） | F02-04 事件总线与 Outbox、F02-05 调度器 |
| `daos-web` | `app`、`release`、`meta` | 应用、发布编排、建模器 API（F03-01 的服务端部分） |
| | `form`、`view`、`menu` | F03-02 表单设计器 API、F03-04 视图与报表 API |
| | `admin`、`auth` | F01 管理界面服务端、认证与会话、F05 运维界面服务端（已实现部分） |
| | `designer`（规划中） | F03-05 BPMN 设计器 API |
| | `ops`（规划中） | F05-01 可观测性接入、F05-03 部署初始化、F05-04 导出与备份入口、F05-05 升级与回滚入口、F05-07 安全基线 |
| `daos-license` | — | F05-02 商业授权与降级、F05-06 商业扩展包交付 |
| `daos-ext-*`（规划中） | — | F04-01 脚本沙箱、F04-02 组件注册、F04-03 集成与通知（商业实现） |
| `daos-test` | — | F00-05 验证套件：越权矩阵、迁移回归、流程回归、金标准用例 |

## 前端

| 包 | 覆盖功能 |
|---|---|
| `packages/metadata` | 元数据与渲染树类型，由 schema v1 生成 |
| `packages/renderer` | F03-03 表单运行时、F03-07 高级字段渲染 |
| `packages/designer` | F03-01 建模画布、F03-02 表单画布、F03-05 流程画布 |
| `apps/console` | F03-04 视图与报表配置、F01-02~F01-07 管理界面、F05 运维界面 |
| `apps/runtime` | F03-03 表单运行页、F03-08 审批处理页 |
| `packages/ui` | UI 规范落地，不承载功能编号 |

## 边界说明

1. `core` 只放契约与纯函数编译，任何实现都不得下沉到 `core`；`auth` 子域只有契约（`Session`/`PasswordHasher`/`PermissionChecker`），实现由 `runtime` 与 `web` 装配层提供。
2. `runtime/identity` 与 `runtime/exec` 同模块不同子域，跨子域调用只走公开接口，不直接引用对方内部实现。
3. `web` 只做 REST 编排与参数校验，不包含编译逻辑；编译由 `runtime/engine` 调用 `core.pipeline` 完成。
4. （规划中）流程引擎的 `ACT_*` 访问只允许出现在 `runtime/flow`，其他模块通过 `runtime/flow` 的接口使用；当前人机交互由 `runtime/approval` 承载。
5. 附件与文件存储只允许通过 `core/spi` 的 `AttachmentStore`/`FileStore`，具体实现在 `runtime/store`。

## 覆盖检查

| 层级 | 功能数 | P0 | P1 | 归属 |
|---|---|---|---|---|
| L0 契约 | 6 | 6 | 0 | core、test |
| L1 地基 | 9 | 8 | 1 | core、runtime/identity、web/admin |
| L2 数据与引擎 | 7 | 4 | 3 | runtime/data、runtime/integration |
| L3 交互闭环 | 8 | 8 | 0 | web、runtime/approval、frontend |
| L4 扩展 | 3 | 0 | 3 | ext-* |
| L5 交付 | 7 | 6 | 1 | web/ops、license |
| 合计 | 40 | 32 | 8 | 与 features.md 一致 |

## 排期含义

| 阶段 | 主要模块 |
|---|---|
| M0 契约冻结 | `core` 全部子域、`daos-test` 骨架 |
| M1 可登录可授权 | `runtime/identity`、`core/auth` |
| M2 可建表可录数 | `runtime/data`、`core/pipeline/ddl` |
| M3 可搭应用 | `web/designer`、`packages/designer`、`packages/renderer` |
| M4 可跑流程 | `runtime/flow`、`web/designer`（流程绑定） |
| M5 可交付 | `web/ops`、`license` |
| M6 可升级 | `license`、`web/ops` |
| M7 可扩展 | `runtime/integration`、`ext-*` |

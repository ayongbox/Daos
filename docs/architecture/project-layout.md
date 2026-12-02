# 工程目录与模块边界

- 状态：已接受
- 关联：ADR-0001、ADR-0002
- 适用范围：后端 Maven 多模块与前端 pnpm workspace

## 设计原则

目录结构承担架构约束，不能只靠自觉。每条目录划分都必须能回答「它阻止了哪种错误」。

## 后端

```text
Daos/
├── pom.xml                        parent，统一版本与插件
├── daos-core/                 契约与编译
│   └── src/main/java/io/github/ayongbox/daos/core/
│       ├── metadata/              应用、表、字段、表单、权限元数据
│       ├── snapshot/              发布快照（不可变）
│       ├── pipeline/              ddl / query / render 三路编译器
│       ├── auth/                  权限裁决契约（仅接口）
│       ├── tenant/                租户上下文契约
│       ├── common/                ULID 等无外部依赖工具
│       └── spi/                   扩展点与仓储契约
├── daos-runtime/              数据服务、查询执行、流程封装（engine / store / exec / permission）
├── daos-web/                  控制台 REST API、装配与启动
├── daos-license/              授权校验与版本能力
├── daos-ext-*/                商业扩展，闭源
├── daos-test/                 集成测试、越权矩阵、金标准用例
├── frontend/                      前端，不进 Maven reactor
└── docs/                          adr / architecture / design
```

### 模块职责

| 模块 | 负责 | 禁止 |
|---|---|---|
| `daos-core` | 元数据模型、三路编译、权限与租户契约、SPI | 依赖 Spring Web、依赖任何 starter 实现、访问数据库 |
| `daos-runtime` | 数据服务、查询编译执行、结构演进、流程封装 | 直接对外暴露 REST、定义新的元数据语义 |
| `daos-web` | REST 接口、参数校验、装配、启动 | 包含业务规则、直接写 SQL |
| `daos-license` | License 验签、Feature 判定、降级 | 依赖具体业务模块 |
| `daos-ext-*` | 商业能力实现 | 依赖 `runtime` 实现、修改社区表结构 |
| `daos-test` | 跨模块集成测试、越权反例、迁移回归 | 被任何生产模块依赖 |

### 依赖方向

```text
web → runtime → core
license → core
ext-* → core（只允许 SPI）
test → 全部（仅测试范围）
```

- 依赖只能单向下行，禁止反向与循环；
- `ext-*` 不得依赖 `runtime`，否则商业实现可绕过数据服务直连数据库；
- `core` 不得依赖任何 Spring Web 与 starter 实现，保证编译管线是纯函数、可快照比对；
- 由 ArchUnit 测试强制，违反即构建失败。

### 包内结构

模块内部按业务子域分包，子域包即领域层；仓储实现集中在 `runtime/store`，作为 infra 层：

```text
<module>/src/main/java/io/github/ayongbox/daos/<module>/
├── <subdomain>/   子域包：core 放契约与纯函数，runtime 放领域服务，web 放控制器与 DTO
├── store/         仅 runtime：仓储实现（InMemory 与 jdbc/ 双实现），core/spi 的唯一实现方
├── config/        仅 web：Spring 装配与启动配置
└── support/       仅 web：全局异常处理等横切支持
```

规则：

- 跨子域调用只走公开服务接口，不穿透对方内部实现；
- `runtime/engine` 不得依赖 `runtime/store`（ArchUnit 强制）：编译与发布编排只产出计划，持久化由调用方装配；
- `web` 子域包只放控制器与请求/响应 DTO，业务规则一律下沉 `runtime`，控制器不写 SQL；
- `core/spi` 定义仓储与扩展点契约，实现只允许出现在 `runtime/store`。

### 测试归属

- 纯单元测试与被测代码同模块（`core`/`runtime`/`web`/`license` 各自的 `src/test`），只依赖本模块及其下游，改一个模块即可独立跑它的测试；
- `daos-test` 只保留需要全模块 classpath 的用例：ArchUnit 架构规则与跨模块集成验证；
- 各模块测试包名统一为 `io.github.ayongbox.daos.test`，跨模块迁移不改包名、不改断言；
- 跨模块共享的测试夹具（如 `ApprovalServiceTest.Fixture`）由 `daos-runtime` 以 test-jar 产出，下游模块以 test scope 依赖，不复制夹具代码。

## 前端

```text
frontend/
├── pnpm-workspace.yaml
├── apps/
│   ├── console/                   控制台：应用管理、三个设计器、权限配置
│   │   └── src/                   按关注点分层，见「控制台 src 分层」
│   └── runtime/                   运行时：表单渲染、列表、审批页
├── packages/
│   ├── metadata/                  元数据 TS 类型，由 schema v1 生成
│   ├── renderer/                  渲染树 → React 组件
│   ├── designer/                  画布与设计器组件（表单 / 建模 / BPMN）
│   ├── ui/                        飞书式 token 与基础组件封装
│   ├── sdk/                       API 客户端，按模块拆分
│   └── shared/                    工具、常量、hooks
└── tooling/                       eslint / tsconfig / vite 共享配置
```

### 包职责

| 包 | 负责 | 禁止 |
|---|---|---|
| `apps/console` | 控制台路由与页面组装 | 直接渲染业务字段、绕过 `renderer` |
| `apps/runtime` | 运行时页面，可独立部署 | 引入 `designer` 或控制台状态 |
| `packages/metadata` | 元数据与渲染树类型定义 | 手写与后端不一致的类型 |
| `packages/renderer` | 消费渲染树输出界面 | 读取设计器状态、感知编辑模式 |
| `packages/designer` | 三个设计器的画布与面板 | 直接调用数据接口写库 |
| `packages/ui` | 设计令牌与基础组件 | 定义业务语义组件 |
| `packages/sdk` | 接口调用、错误处理、鉴权头 | 包含 UI 逻辑 |

### 控制台 src 分层

`apps/console/src` 按关注点分层，页面只做编排，展示型子组件、样式常量、纯逻辑各自成文件。

| 目录 | 关注点 | 内容 |
|---|---|---|
| `api/` | 接口访问 | 按域拆分（`client` `auth` `app` `draft` `release` `form` `view` `approval` `attachment` `org` `dict` `permission` `admin`），`index.ts` 只做门面汇出 |
| `routing/` | 路由映射 | URL 与 NavKey 互转的纯函数，不依赖组件 |
| `shared/` | 跨域共享 | 字段色谱、schema 工厂等无域耦合代码 |
| `shell/` | 外壳与总装配 | 应用编辑/运行外壳、登录页、命令面板、组件画廊 |
| `model/` `form/` `view/` `page/` | 三个设计器 | 各自的画布、面板、抽屉、字段检查器与工厂 |
| `release/` | 发布与版本 | 发布面板、SQL 脚本、任务进度卡片、版本抽屉 |
| `app/` | 应用域 | 应用中心、运行端与菜单分组；`workbench/` 工作台、`create/` 创建向导、`settings/` 应用设置与权限 |
| `admin/` | 平台管理 | 成员、部门、业务域、字典、Webhook、API Key、审计、租户与认证 |
| `runtime/` | 运行态面板 | 记录视图、审批面板、附件面板、任务中心 |

### 关键约束

1. `runtime` 与 `console` 是两个独立 app，不是路由拆分：运行时需独立部署，设计器代码不进入生产运行时产物。
2. `renderer` 与 `designer` 物理分离：`renderer` 只导出 `renderTree(tree, ctx)`，不导出底层组件，从结构上保证「设计器只产元数据、运行时只读渲染树」。
3. `metadata` 包由后端 schema v1 生成，schema 变更时前端类型编译直接失败，不依赖文档同步。
4. 颜色、圆角、阴影只能来自 `packages/ui`，业务包禁止写死色值；`#1677ff` 与 `2px` 圆角在 CI 中作为禁用项扫描。
5. 控制台不使用路径别名，一律相对路径 import；跨目录搬移文件必须同步重算相对路径，以 `pnpm build` 兜底校验。
6. 控制台单文件保持单一关注点：编排与展示分离，`api/` 只按域新增文件，不回流成巨型文件。

## 构建

| 项 | 方式 |
|---|---|
| 后端 | Maven 多模块，`mvn verify` 全量校验，含 ArchUnit |
| 前端 | pnpm workspace，`pnpm -r build`，按包缓存 |
| 前后端 | CI 分两条流水线，schema 变更触发前端类型重新生成 |
| 本地开发 | Docker Compose 起 MySQL 8.0 与 Redis，前端 `apps/console` 代理到 `daos-web` |

## 验收

- ArchUnit 用例覆盖依赖方向与包结构规则；
- 前端构建产物中，`apps/runtime` 不得包含 `packages/designer` 代码；
- 新增模块必须先更新本文档的职责表，再建目录。

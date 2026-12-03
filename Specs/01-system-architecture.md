# 系统架构

状态：目标架构基线

## 组件职责

| 组件          | 建议位置                    | 职责                                              |
| ------------- | --------------------------- | ------------------------------------------------- |
| 工作流前端    | `apps/workflow`             | 编辑器、应用、知识库、插件和执行观测              |
| 其他 Web 应用 | `apps/webapp`               | 按产品需要承担独立 Web 能力，不复制工作流内部实现 |
| API 服务      | `apps/api-server`           | 发布应用调用、API Key 鉴权和工作流执行            |
| 插件市场服务  | `apps/plugin-market-server` | 插件查询、发布和市场服务                          |
| AI 引擎       | `packages/ai-engine`        | 工作流、节点、知识库、日志和模型抽象              |
| 插件协议      | `packages/plugin-core`      | manifest、节点、输出和权限类型                    |
| 插件运行时    | `packages/plugin-runtime`   | 加载、权限代理、沙箱和引擎适配                    |
| 具体插件      | `packages/plugin-*`         | manifest 和节点执行器实现                         |

目录尚未出现时属于目标组件，不应伪造其完成状态。

## 依赖方向

```text
apps/* ───────────────→ packages/ai-engine
   │                           ↑
   └→ packages/plugin-runtime ─┘
                  │
                  └→ packages/plugin-core
                                  ↑
packages/plugin-* ────────────────┘（开发期协议依赖）
```

- 应用可以依赖共享包，共享包不得反向依赖应用。
- `ai-engine` 不依赖 Next.js、NestJS、React 和 Prisma。
- 插件只通过协议和受限服务与宿主交互，不导入宿主内部模块。
- 共享类型放在语义所属的包中，避免为了循环依赖建立无边界 `common` 包。

## 外部服务

- PostgreSQL：业务、权限、插件和执行记录。
- Ollama 或其他模型服务：LLM 与 Embedding。
- Qdrant：向量存储与检索。
- SMTP：邮件等通知能力。
- CDN/对象存储：插件 manifest、执行器和静态资源。

外部服务通过接口和配置隔离，核心领域逻辑不依赖具体本机地址。

## 关键链路

1. 调试执行：前端提交定义 → 服务端鉴权校验 → AI 引擎执行 → 记录日志并返回结果。
2. 发布调用：API Key → 应用与发布版本校验 → 执行指定版本 → 持久化执行结果。
3. 插件执行：安装授权 → 加载匹配版本 → 权限代理 → 注册节点 → 通过统一 Executor 运行。
4. 知识检索：文档切分 → Embedding → 向量/全文索引 → 带租户过滤的检索 → 节点输出。

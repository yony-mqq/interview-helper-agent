# API 与数据 Spec

状态：目标架构基线

## API 边界

- Next.js Route Handler 服务自身前端和服务端能力，NestJS API 承担独立公开服务时，两者不得出现无意识的契约分叉。
- 公开工作流执行接口必须经过 API Key、应用归属和发布状态校验。
- 请求体验证类型、大小、必需字段和输入限制；模型、插件和 HTTP 节点配置由服务端再次验证。
- 成功响应保持统一数据结构，错误至少包含 HTTP 状态、稳定 code、可展示 message 和可选 details。
- SSE 等流式接口在响应头发送后使用事件表达错误，不再写第二份 JSON 响应。

## 核心数据模型

目标模型按领域划分：

- 身份与应用：User、App、ApiKey。
- 工作流：Workflow、PublishedApp、WorkflowExecution、AppExecution。
- 知识库：KnowledgeBase、Document。
- 插件：Plugin、PluginVersion、PluginInstallation。

模型命名以实际 Prisma schema 为准；新增模型前先明确所有者、租户字段、索引和生命周期。

### interview-agent 已实现模型(2026-12-03)

- 会话域:Conversation、Message、ConversationSummary(级联删除,按 userId 归属校验)。
- 访问控制域(表已建,功能待迁入):AccessVerificationCode、InterviewerAccess。
- 缓存:ResponseCache(md5 键,7 天 TTL)。
- 知识库:KnowledgeDocument(knowledgeBaseId + documentId 唯一,记录块数与内容哈希;向量在 Qdrant,删除文档需同步清理两侧)。

### 管理员权限(2026-12-03 已实现)

- 角色模型一期:公开(聊天)与管理员(知识库管理/缓存清理)两级;面试官访问控制待迁入后再细化。
- `AdminGuard` 校验 `x-admin-token` 请求头与环境变量 `ADMIN_TOKEN`(时序安全比较);未配置令牌时受保护接口全部拒绝(失败关闭)。
- 受保护接口:`/api/knowledge/documents` 全部方法、`/api/cache/clear`、`/api/admin/verify`。
- 前端管理入口为隐藏路由 `#/admin`,令牌验证通过前不渲染管理界面。

## 数据约束

- API Key 只保存安全哈希或等价保护形式，不在日志和响应中返回完整凭据。
- 发布版本引用不可变工作流快照，避免后续编辑改变已发布行为。
- 执行记录保存状态、时间、错误和必要日志，但敏感输入输出需要脱敏或加密。
- 文档、索引和向量集合的删除与重建需要一致的状态机。
- 插件安装绑定版本和授权，市场版本状态与可安装状态分开。
- 同一数据库只能有一个权威 schema 来源，禁止多应用复制后独立漂移。

## 状态与一致性

- 执行状态至少区分等待、运行、成功和失败，具体枚举以代码契约为准。
- 多表状态变化使用事务，外部模型或插件调用不伪装成数据库原子操作。
- 所有按 ID 的读取和修改同时验证用户或租户边界。
- 数据迁移必须考虑已有记录、回滚、备份和部署顺序。

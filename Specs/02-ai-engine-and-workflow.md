# AI 引擎与工作流 Spec

状态：目标架构基线

## 核心模型

- `WorkflowDefinition`：ID、名称、节点集合和边集合。
- `WorkflowNode`：稳定 ID、节点类型、展示数据和配置。
- `WorkflowEdge`：source、target 及可选 sourceHandle。
- `WorkflowInput`：本次执行输入。
- `WorkflowResult`：成功状态、输出、错误、executionId、耗时和日志。

目标内置节点包括 start、llm、http、condition、end、knowledge；插件节点通过独立命名空间扩展。

## 工作流验证

- 节点和边 ID 唯一，边的两端必须存在。
- 必须具有合法入口和出口，必需节点配置通过各自 Validator。
- 未显式支持循环时，图必须是 DAG，且执行路径可达。
- condition 的分支句柄必须有效；插件配置同时通过插件 Schema 和执行器校验。

## 执行语义

1. 创建独立 executionId、日志器和执行上下文。
2. 验证定义，失败则不执行任何副作用节点。
3. 构建图并按依赖调度，条件只激活被选中的分支。
4. 执行节点前解析变量，成功后保存输出并触发完成回调。
5. 节点失败时返回结构化错误和日志，不向下游提交伪输出。
6. 汇总最终结果、耗时和日志；外部调用遵守超时与取消。

同一工作流的并发执行不得共享可变变量存储。重试不能默认重放非幂等副作用。

## 变量与日志

- 变量引用明确区分工作流输入和上游节点输出。
- 节点输出 Schema 应可供编辑器展示和运行时校验。
- 日志包含阶段、节点、执行 ID、耗时和错误，敏感配置必须脱敏。
- 实时回调不能改变核心执行结果，回调异常需要有明确处理策略。

## AI 与知识库

- LLM 配置由调用方注入，结构化输出必须校验。
- 知识库由 Chunking、Embedding、Retriever、VectorStore 接口组成。
- 支持 vector、fulltext、hybrid 时统一结果结构和分数语义。
- 每次检索必须限制知识库和租户范围；索引删除与文档状态保持一致。

## 最小验收场景

- 合法顺序工作流成功执行并传递变量。
- 无入口、循环、悬空边和缺少配置时验证失败。
- 条件只执行目标分支，未选中节点没有副作用。
- 单节点失败和超时有明确结果，其他执行上下文不受影响。
- 检索不能返回其他知识库或其他用户的数据。

## interview-agent 实现状态(2026-12-02)

目标工作流引擎尚未实现;当前 `packages/ai-engine` 提供面试问答领域能力:

- **对话编排**:`graph/interviewGraph.ts` 使用 LangGraph 编排 think → retrieve → answer,经 SSE 事件协议(`types/chatEvents.ts`)流式输出。
- **知识库模块**(`src/knowledge/`,复用妙码学院 ai-engine 实现,保留原版权声明,不可开源):
  - 切分:`TextSplitter`(通用边界切分)、`MarkdownSplitter`(按标题切分,携带 headerPath 元数据)。
  - 向量化:`EmbeddingService` 接口,本项目实现为 `QwenEmbeddingService`(text-embedding-v3,DashScope 兼容端点,1024 维)。
  - 存储:`QdrantVectorStore`(@qdrant/js-client-rest ^1.16.2),按 knowledgeBaseId/documentId 过滤,payload 索引。
  - 检索:`VectorRetriever` 与 `HybridRetriever`(向量/全文/混合,RRF 融合;全文提供方接口预留)。
  - 灌入:`ingestDocument`(切分 → 批量向量化 → 分批 upsert)。
- **装配**:`rag/index.ts` 单例工厂,固定知识库 `interview-resume`(可经 KNOWLEDGE_BASE_ID 覆盖);检索始终携带知识库过滤。
- **灌库脚本**:`apps/api-server/scripts/build-knowledge.ts`,读取仓库根 `knowledge/*.md` 覆盖式灌入。
- **记忆管理**(`src/memory/`,移植自源项目):`buildMemoryPlan` 纯函数滑动窗口(4000 token 预算)+ 摘要触发判定;`generateSummary`/`compressSummary` 用轻量模型压缩溢出消息;api-server `MemoryService` 负责取数与摘要持久化(`conversation_summaries`)。
- **模型路由**:`classifyComplexity` 规则分类(问候/简单确认 → qwen-flash,其余 → qwen-plus)。
- **响应缓存**:api-server `CacheService`(md5 键,7 天 TTL,追问类问题不缓存),命中时以 `cache_lookup` 事件快速回放。
- **部署**:应用多阶段 Dockerfile(`pnpm deploy --prod` 产物)+ Compose `--profile app`;api-server 入口先 `prisma migrate deploy`;nginx 反代 `/api` 并关闭 SSE 缓冲。

### 防幻觉策略(2026-12-06)

知识库回答必须可由检索资料支撑,四层约束:

1. **意图分流**:`classifyIntent` 将输入分为 `resume_related` / `social` / `off_topic`;后两类直接返回固定话术,不检索、不调用生成模型。
2. **无依据兜底**:检索无命中时直接返回固定话术(`NO_CONTEXT_REPLY`),不再调用回答模型;禁止"结合对话历史自由发挥"。
3. **严格生成约束**:System Prompt 限定只能使用【知识库资料】,关键结论须标注 `[n]` 引用;回答模型 temperature 0.15;历史对话只用于理解上下文,不能作为事实来源。
4. **检索阈值**:`RAG_SCORE_THRESHOLD` 默认 0.5;当前 embedding 相关分数集中在 0.45-0.55,阈值调整需配合评测集,避免过滤有效资料或引入噪声。

配套:`CACHE_KEY_VERSION` 带版本盐,提示词/检索策略变更后旧缓存自动失效;检索事件输出最高相似度,便于观察与调参。

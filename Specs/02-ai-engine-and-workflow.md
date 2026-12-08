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

### 知识库检索评测契约

- 评测数据集必须区分可回答与不可回答问题；不可回答用例不进入 Recall/Precision 分母，拒答质量单独评估。
- 可回答用例的 `expectedEvidence` 必须是源文档中可定位的事实片段；匹配前进行 Unicode、大小写和空白归一化。
- 单题 Recall@K = Top-K 检索结果覆盖的预期证据数 / 预期证据总数。
- 单题 Precision@K = Top-K 中至少包含一条预期证据的结果数 / 实际返回结果数；没有返回结果时记为 0。
- Hit@K 表示 Top-K 是否覆盖至少一条预期证据；汇总 HitRate 作为题目级命中率。
- 汇总结果必须同时提供宏平均（每题等权）和微平均（按证据或检索结果总量汇总），避免题目证据数量不同造成权重歧义。
- 指标计算必须是无网络、无模型调用的纯函数；真实检索由独立运行器注入 `RetrieverService`。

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
  - 检索评测:`evaluation/retrieval-metrics.ts` 提供证据召回率、结果精确率、Hit@K 及宏/微平均汇总;数据集位于 `evaluation/datasets/`。
- **装配**:`rag/index.ts` 单例工厂,固定知识库 `interview-resume`(可经 KNOWLEDGE_BASE_ID 覆盖);检索始终携带知识库过滤。
- **灌库脚本**:`apps/api-server/scripts/build-knowledge.ts`,读取仓库根 `knowledge/*.md` 覆盖式灌入。
- **记忆管理**(`src/memory/`,移植自源项目):`buildMemoryPlan` 纯函数滑动窗口(4000 token 预算)+ 摘要触发判定;`generateSummary`/`compressSummary` 用轻量模型压缩溢出消息;api-server `MemoryService` 负责取数与摘要持久化(`conversation_summaries`)。
- **模型路由**:`classifyComplexity` 规则分类(问候/简单确认 → qwen-flash,其余 → qwen-plus)。
- **响应缓存**:api-server `CacheService`(md5 键,7 天 TTL,追问类问题不缓存),命中时以 `cache_lookup` 事件快速回放。
- **部署**:应用多阶段 Dockerfile(`pnpm deploy --prod` 产物)+ Compose `--profile app`;api-server 入口先 `prisma migrate deploy`;nginx 反代 `/api` 并关闭 SSE 缓冲。

### 防幻觉策略(2026-12-06)

知识库回答必须可由检索资料支撑,四层约束:

1. **意图分流**:`classifyIntent` 将输入分为 `resume_related` / `social` / `off_topic`;后两类直接返回固定话术,不检索、不调用生成模型。
2. **回答生成**:检索为空或检索异常时直接返回固定话术,禁止调用回答模型;有资料时允许模型整理,但资料未明确写出的信息必须省略。自我介绍使用全量知识库片段,其他问题仍使用 Top-K 检索。
3. **严格生成约束**:System Prompt 限定关键事实只能来自【知识库资料】,`[n]` 只能引用实际存在的资料编号;禁止根据姓名、学校、专业或职业常识补全履历。回答模型 temperature 0.15;历史对话只用于理解上下文,不能作为事实来源。
4. **检索阈值**:`RAG_SCORE_THRESHOLD` 默认 0.5;当前 embedding 相关分数集中在 0.45-0.55,阈值调整需配合评测集,避免过滤有效资料或引入噪声。

配套:`CACHE_KEY_VERSION` 带版本盐,提示词/检索策略变更后旧缓存自动失效;检索事件输出最高相似度,便于观察与调参。

### 检索评测实现与验证(2026-12-07)

- 已新增简历评测集 `resume-rag.json`:38 条用例,其中 34 条可回答、4 条不可回答,包含 103 条原文预期证据。
- 已实现 `evaluateRetrievalResults`、`evaluateRetrievalCase` 和 `summarizeRetrievalEvaluations`,支持 Unicode/大小写/空白归一化、Top-K 截断、未召回证据明细及宏/微平均。
- 不可回答用例不参与 Recall/Precision;其拒答质量和生成答案忠实度尚未实现自动评分。
- 已新增 `source/retriever-evaluator-demo.ts` 离线运行器:每次读取简历并重新切分、调用 Qwen 生成向量,使用进程内余弦相似度向量库和真实 `VectorRetriever`,不连接 Qdrant/Prisma;支持 `--top-k`、`--threshold` 和 `--verbose`。
- 2026-12-07 使用 `text-embedding-v3` 实际评测:简历切分为 12 块,34 条可回答用例、4 条不可回答用例。Top-5、threshold=0.5 时,宏/微 Recall@5 分别为 99.0%/99.0%,宏/微 Precision@5 分别为 36.5%/29.0%,Hit@5 为 100%,证据覆盖 102/103、相关返回块 38/131。
- 同一批数据在 Top-5、threshold=0 时,宏/微 Recall@5 均为 100.0%,宏/微 Precision@5 均为 22.9%,Hit@5 为 100%,证据覆盖 103/103、相关返回块 39/170。阈值提高会过滤低分证据块,但也会减少噪声块、提高精确率。
- 尚未实现连接真实 Qdrant 的批量检索运行器、评测报告文件输出与历史持久化。
- 验证:`pnpm lint`、`pnpm spellcheck`、`pnpm typecheck`、`pnpm test`、`pnpm build` 均通过;ai-engine 共 7 个测试文件、78 个用例通过,其中新增检索指标测试 13 个。

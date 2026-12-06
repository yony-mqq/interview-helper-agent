/**
 * @aiflow/ai-engine 公共导出。
 * 领域包,不依赖 NestJS/React/Prisma;应用层通过这里消费 AI 能力。
 */

// LLM 与模型路由
export { createChatModel } from './llm/chatModel'
export { classifyIntent, intentThought, parseIntentCategory } from './llm/intent'
export type { IntentCategory, IntentResult } from './llm/intent'
export { classifyComplexity, selectModel } from './llm/modelRouter'
export type { Complexity } from './llm/modelRouter'
export { buildSystemPrompt, NO_CONTEXT_REPLY, OFF_TOPIC_REPLY, SOCIAL_REPLY, SYSTEM_PROMPT } from './llm/systemPrompt'

// 对话编排(LangGraph)
export { runInterviewAgent } from './graph/interviewGraph'
export type { ChatInput, ChatStreamEvent } from './types/chatEvents'

// 记忆管理
export { estimateContextTokens, buildMemoryPlan } from './memory/memoryManager'
export type { BuildMemoryPlanInput, MemoryPlan } from './memory/memoryManager'
export { compressSummary, generateSummary } from './memory/summaryGenerator'
export { estimateMessagesTokens, estimateTokens } from './memory/tokenEstimator'
export type { HistoryMessage } from './memory/types'
export {
  CURRENT_INPUT_RESERVE,
  SLIDING_WINDOW_BUDGET,
  SUMMARY_BUDGET,
  SUMMARY_TRIGGER_MESSAGES,
  SUMMARY_TRIGGER_THRESHOLD,
  SYSTEM_PROMPT_RESERVE,
  TOTAL_CONTEXT_BUDGET,
} from './memory/types'

// RAG 装配(千问向量化 + Qdrant + 检索)
export {
  DEFAULT_KNOWLEDGE_BASE_ID,
  getEmbeddingService,
  getRetriever,
  getVectorStore,
  knowledgeBaseId,
  retrieveRelevantChunks,
} from './rag'
export type { RetrievedChunk } from './rag'

// 知识库模块:切分 / 向量化 / 存储 / 检索 / 灌入
export * from './knowledge'

// 向量库文档统计
export { listVectorDocuments } from './rag/listDocuments'
export type { VectorDocumentStat } from './rag/listDocuments'

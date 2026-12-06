/*
 * RAG 装配层
 * 基于 knowledge 模块的接口组装:千问向量化 + Qdrant 存储 + 混合检索器。
 * 本项目为单人简历知识库,固定使用单一知识库 ID,检索始终携带过滤条件。
 */

import { createQwenEmbeddingService } from '../knowledge/embeddings'
import { createHybridRetriever } from '../knowledge/retriever'
import { createQdrantVectorStore } from '../knowledge/store'
import type { EmbeddingService, RetrievalResult, RetrieverService, VectorStoreService } from '../knowledge/types'

/** 默认知识库 ID,可用 KNOWLEDGE_BASE_ID 覆盖 */
export const DEFAULT_KNOWLEDGE_BASE_ID = 'interview-resume'

export function knowledgeBaseId(): string {
  return process.env.KNOWLEDGE_BASE_ID ?? DEFAULT_KNOWLEDGE_BASE_ID
}

let embeddingService: EmbeddingService | null = null
let vectorStore: VectorStoreService | null = null
let retriever: RetrieverService | null = null

/** 千问向量化服务(单例) */
export function getEmbeddingService(): EmbeddingService {
  if (!embeddingService) {
    embeddingService = createQwenEmbeddingService()
  }
  return embeddingService
}

/** Qdrant 向量库(单例),地址与集合名走环境变量 */
export function getVectorStore(): VectorStoreService {
  if (!vectorStore) {
    vectorStore = createQdrantVectorStore({
      url: process.env.QDRANT_URL ?? 'http://localhost:6337',
      collectionName: process.env.QDRANT_COLLECTION ?? 'interview_knowledge',
    })
  }
  return vectorStore
}

/** 混合检索器(单例),一期仅使用向量模式,全文/混合模式预留 */
export function getRetriever(): RetrieverService {
  if (!retriever) {
    retriever = createHybridRetriever(getEmbeddingService(), getVectorStore())
  }
  return retriever
}

/** 检索结果块(面向上层编排的精简结构) */
export interface RetrievedChunk {
  title: string
  content: string
  score: number
  documentId: string
}

/**
 * 按问题检索知识库片段。
 * 相似度阈值默认 0.5(可用 RAG_SCORE_THRESHOLD 调整),低于阈值视为无依据;
 * 向量库不可用或无命中时返回空数组,由上层返回固定兜底话术。
 */
export async function retrieveRelevantChunks(
  query: string,
  topK = 5,
  threshold = Number(process.env.RAG_SCORE_THRESHOLD ?? '0.5')
): Promise<RetrievedChunk[]> {
  try {
    const results: RetrievalResult[] = await getRetriever().retrieve({
      query,
      knowledgeBaseIds: [knowledgeBaseId()],
      mode: 'vector',
      topK,
      threshold,
    })
    return results.map(result => ({
      title: (result.metadata?.documentName as string) ?? result.documentId,
      content: result.content,
      score: result.score,
      documentId: result.documentId,
    }))
  } catch (error) {
    console.warn('[ai-engine] retrieval failed:', error)
    return []
  }
}

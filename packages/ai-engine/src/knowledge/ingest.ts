/*
 * 知识库文档灌入
 * 领域逻辑:文档 → Markdown 切分 → 批量向量化 → 写入向量库。
 * 与具体框架和文件系统无关,输入输出均为纯数据。
 */

import { createMarkdownSplitter } from './chunking'
import type { ChunkWithVector, EmbeddingService, TextSplitterService, VectorStoreService } from './types'

/** 待灌入的文档 */
export interface IngestDocumentInput {
  /** 知识库 ID */
  knowledgeBaseId: string
  /** 文档 ID(同一文档重复灌入时用于覆盖旧向量) */
  documentId: string
  /** 文档名称(存入元数据,检索结果展示用) */
  documentName: string
  /** 文档正文(支持 Markdown) */
  content: string
}

export interface IngestOptions {
  embeddingService: EmbeddingService
  vectorStore: VectorStoreService
  /** 自定义切分器,默认 Markdown 切分 */
  splitter?: TextSplitterService
  chunkSize?: number
  chunkOverlap?: number
  /** 批量写入大小 */
  batchSize?: number
}

export interface IngestResult {
  documentId: string
  chunkCount: number
}

/**
 * 灌入单个文档:切分 → 向量化 → 分批 upsert。
 * 重复灌入前应先调用 vectorStore.deleteByDocumentId 清理旧向量。
 */
export async function ingestDocument(input: IngestDocumentInput, options: IngestOptions): Promise<IngestResult> {
  // 只传显式指定的切分参数,避免 undefined 覆盖切分器默认值
  const chunkingConfig: Partial<{ chunkSize: number; chunkOverlap: number }> = {}
  if (options.chunkSize !== undefined) chunkingConfig.chunkSize = options.chunkSize
  if (options.chunkOverlap !== undefined) chunkingConfig.chunkOverlap = options.chunkOverlap

  const splitter = options.splitter ?? createMarkdownSplitter(Object.keys(chunkingConfig).length > 0 ? chunkingConfig : undefined)

  const chunks = splitter.split(input.content)
  if (chunks.length === 0) {
    return { documentId: input.documentId, chunkCount: 0 }
  }

  const vectors = await options.embeddingService.embedTexts(chunks.map(chunk => chunk.content))
  if (vectors.length !== chunks.length) {
    throw new Error(`Embedding count mismatch: expected ${chunks.length}, got ${vectors.length}`)
  }

  const chunksWithVectors: ChunkWithVector[] = chunks.map((chunk, i) => ({
    ...chunk,
    id: `${input.documentId}::${chunk.index}`,
    documentId: input.documentId,
    knowledgeBaseId: input.knowledgeBaseId,
    vector: vectors[i],
    metadata: {
      ...chunk.metadata,
      documentName: input.documentName,
    },
  }))

  const batchSize = options.batchSize ?? 64
  for (let i = 0; i < chunksWithVectors.length; i += batchSize) {
    await options.vectorStore.upsertVectors(chunksWithVectors.slice(i, i + batchSize))
  }

  return { documentId: input.documentId, chunkCount: chunks.length }
}

/*
 * 通义千问嵌入服务
 * 实现知识模块统一的 EmbeddingService 接口,经 DashScope OpenAI 兼容端点
 * 调用 text-embedding-v3 生成文本嵌入向量(默认 1024 维)。
 */

import { OpenAIEmbeddings } from '@langchain/openai'

import type { EmbeddingConfig, EmbeddingService } from '../types'
import { DEFAULT_QWEN_EMBEDDING_CONFIG } from '../types'

export class QwenEmbeddingService implements EmbeddingService {
  private embeddings: OpenAIEmbeddings
  private config: EmbeddingConfig

  constructor(config?: Partial<EmbeddingConfig>) {
    this.config = { ...DEFAULT_QWEN_EMBEDDING_CONFIG, ...config }

    this.embeddings = new OpenAIEmbeddings({
      model: this.config.model,
      apiKey: process.env.DASHSCOPE_API_KEY ?? '',
      configuration: {
        baseURL: this.config.baseUrl,
      },
    })
  }

  /**
   * 获取单个文本的嵌入向量
   */
  async embedText(text: string): Promise<number[]> {
    if (!text || text.trim().length === 0) {
      throw new Error('Text cannot be empty')
    }

    try {
      return await this.embeddings.embedQuery(text.trim())
    } catch (error) {
      throw new Error(`Failed to embed text: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /**
   * 批量获取文本的嵌入向量
   */
  async embedTexts(texts: string[]): Promise<number[][]> {
    if (!texts || texts.length === 0) {
      return []
    }

    // 过滤空文本
    const validTexts = texts.map(t => t.trim()).filter(t => t.length > 0)

    if (validTexts.length === 0) {
      return []
    }

    try {
      // DashScope 嵌入接口单次最多 10 条,分批调用后拼接
      const BATCH_SIZE = 10
      const vectors: number[][] = []
      for (let i = 0; i < validTexts.length; i += BATCH_SIZE) {
        const batch = validTexts.slice(i, i + BATCH_SIZE)
        vectors.push(...(await this.embeddings.embedDocuments(batch)))
      }
      return vectors
    } catch (error) {
      throw new Error(`Failed to embed texts: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /**
   * 获取向量维度
   */
  getDimensions(): number {
    return this.config.dimensions
  }

  /**
   * 获取模型名称
   */
  getModel(): string {
    return this.config.model
  }

  /**
   * 获取服务地址
   */
  getBaseUrl(): string {
    return this.config.baseUrl
  }
}

/**
 * 创建通义千问嵌入服务实例
 */
export function createQwenEmbeddingService(config?: Partial<EmbeddingConfig>): EmbeddingService {
  return new QwenEmbeddingService(config)
}

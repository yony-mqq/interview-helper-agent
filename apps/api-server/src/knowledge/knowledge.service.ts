import { getEmbeddingService, getVectorStore, ingestDocument, knowledgeBaseId } from '@aiflow/ai-engine'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import crypto from 'crypto'

import { PrismaService } from '../prisma/prisma.service'

/** 文档元数据对外契约 */
export interface KnowledgeDocumentItem {
  id: string
  name: string
  document_id: string
  chunk_count: number
  updated_at: string
}

function md5(text: string): string {
  return crypto.createHash('md5').update(text, 'utf-8').digest('hex')
}

/**
 * 知识库文档管理
 * 文档元数据存 PostgreSQL,向量存 Qdrant;
 * 上传采用覆盖式更新:删除旧向量 → 重新切分入库。
 */
@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  /** 文档列表(按更新时间倒序) */
  async list(): Promise<KnowledgeDocumentItem[]> {
    const docs = await this.prisma.knowledgeDocument.findMany({
      where: { knowledgeBaseId: knowledgeBaseId() },
      orderBy: { updatedAt: 'desc' },
    })
    return docs.map(d => ({
      id: d.id,
      name: d.name,
      document_id: d.documentId,
      chunk_count: d.chunkCount,
      updated_at: d.updatedAt.toISOString(),
    }))
  }

  /**
   * 上传或更新文档。
   * 内容无变化时跳过重新向量化,节省 Embedding 调用。
   */
  async upsert(name: string, content: string): Promise<KnowledgeDocumentItem & { changed: boolean }> {
    const trimmedName = name.trim()
    if (!trimmedName.toLowerCase().endsWith('.md')) {
      throw new BadRequestException('仅支持 .md 文件')
    }
    if (!content.trim()) {
      throw new BadRequestException('文档内容为空')
    }

    const kbId = knowledgeBaseId()
    const documentId = trimmedName.replace(/\.md$/i, '')
    const contentHash = md5(content)

    const existing = await this.prisma.knowledgeDocument.findUnique({
      where: { knowledgeBaseId_documentId: { knowledgeBaseId: kbId, documentId } },
    })
    if (existing?.contentHash === contentHash) {
      return { ...this.toContract(existing), changed: false }
    }

    // 覆盖式更新:先删旧向量,再切分入库
    const embeddingService = getEmbeddingService()
    const vectorStore = getVectorStore()
    await vectorStore.ensureCollection(embeddingService.getDimensions())
    await vectorStore.deleteByDocumentId(documentId)

    const result = await ingestDocument(
      { knowledgeBaseId: kbId, documentId, documentName: trimmedName, content },
      { embeddingService, vectorStore }
    )

    const record = await this.prisma.knowledgeDocument.upsert({
      where: { knowledgeBaseId_documentId: { knowledgeBaseId: kbId, documentId } },
      create: {
        knowledgeBaseId: kbId,
        documentId,
        name: trimmedName,
        chunkCount: result.chunkCount,
        contentHash,
      },
      update: {
        name: trimmedName,
        chunkCount: result.chunkCount,
        contentHash,
      },
    })
    return { ...this.toContract(record), changed: true }
  }

  /** 删除文档:同时清理向量与元数据 */
  async remove(id: string): Promise<void> {
    const doc = await this.prisma.knowledgeDocument.findUnique({ where: { id } })
    if (!doc) {
      throw new NotFoundException('Document not found')
    }
    await getVectorStore().deleteByDocumentId(doc.documentId)
    await this.prisma.knowledgeDocument.delete({ where: { id } })
  }

  private toContract(doc: { id: string; name: string; documentId: string; chunkCount: number; updatedAt: Date }): KnowledgeDocumentItem {
    return {
      id: doc.id,
      name: doc.name,
      document_id: doc.documentId,
      chunk_count: doc.chunkCount,
      updated_at: doc.updatedAt.toISOString(),
    }
  }
}

import { QdrantClient } from '@qdrant/js-client-rest'

/** 向量库中的文档统计 */
export interface VectorDocumentStat {
  documentId: string
  chunkCount: number
}

/**
 * 按知识库统计向量库中的文档与块数。
 * 用于将历史灌入(脚本/外部)的文档回填到元数据表。
 */
export async function listVectorDocuments(options: {
  url?: string
  collectionName?: string
  knowledgeBaseId: string
}): Promise<VectorDocumentStat[]> {
  const client = new QdrantClient({
    url: options.url ?? process.env.QDRANT_URL ?? 'http://localhost:6337',
    checkCompatibility: false,
  })
  const collectionName = options.collectionName ?? process.env.QDRANT_COLLECTION ?? 'interview_knowledge'

  const stats = new Map<string, number>()
  let offset: string | number | undefined

  for (;;) {
    const response = await client.scroll(collectionName, {
      filter: {
        must: [{ key: 'knowledgeBaseId', match: { value: options.knowledgeBaseId } }],
      },
      limit: 100,
      with_payload: ['documentId'],
      offset,
    })

    for (const point of response.points) {
      const documentId = String(point.payload?.documentId ?? '')
      if (documentId) {
        stats.set(documentId, (stats.get(documentId) ?? 0) + 1)
      }
    }

    const nextOffset = response.next_page_offset
    // 仅接受标量偏移,异常结构直接终止翻页
    if (nextOffset === undefined || nextOffset === null || typeof nextOffset === 'object') break
    offset = nextOffset
  }

  return Array.from(stats.entries()).map(([documentId, chunkCount]) => ({ documentId, chunkCount }))
}

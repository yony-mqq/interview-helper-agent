/**
 * 知识库构建脚本
 * 读取仓库根目录 knowledge/ 下的 Markdown 文档,切分 + 向量化后写入 Qdrant。
 * 用法:pnpm knowledge:build(在 apps/api-server 目录)
 * 需要环境变量:DASHSCOPE_API_KEY、QDRANT_URL、QDRANT_COLLECTION(默认值见根目录 .env.example)
 */
import 'dotenv/config'

import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { getEmbeddingService, getVectorStore, ingestDocument, knowledgeBaseId } from '@aiflow/ai-engine'

async function main() {
  const knowledgeDir = resolve(process.cwd(), process.env.KNOWLEDGE_DIR ?? '../../knowledge')
  const kbId = knowledgeBaseId()

  console.log(`[knowledge] 知识库目录: ${knowledgeDir}`)
  console.log(`[knowledge] 知识库 ID: ${kbId}`)

  const embeddingService = getEmbeddingService()
  const vectorStore = getVectorStore()

  // 确保集合存在(维度以嵌入模型为准)
  await vectorStore.ensureCollection(embeddingService.getDimensions())
  console.log(`[knowledge] Qdrant 集合就绪(维度 ${embeddingService.getDimensions()})`)

  const files = (await readdir(knowledgeDir)).filter(f => f.endsWith('.md'))
  console.log(`[knowledge] 发现 ${files.length} 个 Markdown 文档`)

  let totalChunks = 0
  for (const file of files) {
    const documentId = file.replace(/\.md$/, '')
    const content = await readFile(resolve(knowledgeDir, file), 'utf-8')

    // 覆盖式灌入:先删旧向量
    await vectorStore.deleteByDocumentId(documentId)
    const result = await ingestDocument(
      {
        knowledgeBaseId: kbId,
        documentId,
        documentName: file,
        content,
      },
      { embeddingService, vectorStore }
    )
    totalChunks += result.chunkCount
    console.log(`[knowledge] ✓ ${file} → ${result.chunkCount} 块`)
  }

  console.log(`[knowledge] 完成:共灌入 ${totalChunks} 个文本块`)
}

main().catch(error => {
  console.error('[knowledge] 构建失败:', error)
  process.exit(1)
})

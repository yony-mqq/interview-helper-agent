/**
 * 知识库元数据回填脚本
 * 扫描 Qdrant 中已灌入的文档(如 build-knowledge 灌入的),
 * 把未登记的文档写入 knowledge_documents 表,界面即可管理。
 * 用法:pnpm knowledge:sync(在 apps/api-server 目录)
 */
import 'dotenv/config'

import { knowledgeBaseId, listVectorDocuments } from '@aiflow/ai-engine'
import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../src/generated/prisma/client'

async function main() {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL ?? '' })
  const prisma = new PrismaClient({ adapter })

  try {
    const kbId = knowledgeBaseId()
    const stats = await listVectorDocuments({ knowledgeBaseId: kbId })
    console.log(`[sync] Qdrant 中发现 ${stats.length} 个文档`)

    let created = 0
    for (const stat of stats) {
      const existing = await prisma.knowledgeDocument.findUnique({
        where: { knowledgeBaseId_documentId: { knowledgeBaseId: kbId, documentId: stat.documentId } },
      })
      if (existing) continue

      await prisma.knowledgeDocument.create({
        data: {
          knowledgeBaseId: kbId,
          documentId: stat.documentId,
          name: `${stat.documentId}.md`,
          chunkCount: stat.chunkCount,
        },
      })
      created++
      console.log(`[sync] ✓ 登记 ${stat.documentId}.md(${stat.chunkCount} 块)`)
    }
    console.log(`[sync] 完成:新增 ${created} 条,已存在 ${stats.length - created} 条`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch(error => {
  console.error('[sync] 失败:', error)
  process.exit(1)
})

/**
 * 简历 RAG 检索质量离线评测 Demo。
 *
 * 流程：读取简历 -> Markdown 切分 -> Qwen 批量 Embedding -> 内存向量库
 * -> VectorRetriever 检索 -> 计算 Recall/Precision/Hit@K。
 *
 * 不连接 Qdrant、Prisma 或其他数据库；每次运行都会重新为简历生成向量。
 *
 * 用法（在 packages/ai-engine 目录）：
 *   pnpm build
 *   node --env-file=../../.env dist/knowledge/source/retriever-evaluator-demo.js
 *   node --env-file=../../.env dist/knowledge/source/retriever-evaluator-demo.js --top-k=5 --threshold=0
 *   node --env-file=../../.env dist/knowledge/source/retriever-evaluator-demo.js --verbose
 */

import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'

import { z } from 'zod'

import { createMarkdownSplitter } from '../chunking'
import { QwenEmbeddingService } from '../embeddings'
import type { CaseRetrievalEvaluation } from '../evaluation'
import { evaluateRetrievalCase, normalizeEvidenceText, summarizeRetrievalEvaluations } from '../evaluation'
import { createVectorRetriever } from '../retriever'
import type { ChunkWithVector, RetrievalResult, VectorSearchOptions, VectorSearchResult, VectorStoreService } from '../types'

const KNOWLEDGE_BASE_ID = 'resume-evaluation'
const DOCUMENT_ID = 'resume'
const DEFAULT_TOP_K = 5

const evaluationCaseSchema = z.object({
  id: z.string().min(1),
  category: z.string(),
  question: z.string().min(1),
  answerable: z.boolean(),
  expectedEvidence: z.array(z.string()),
  referenceAnswer: z.string(),
})

const evaluationDatasetSchema = z.object({
  schemaVersion: z.number(),
  datasetId: z.string(),
  sourceDocument: z.string(),
  description: z.string(),
  evidencePolicy: z
    .object({
      match: z.string(),
      description: z.string(),
    })
    .optional(),
  cases: z.array(evaluationCaseSchema),
})

interface CliOptions {
  topK: number
  threshold: number
  verbose: boolean
}

interface CaseEvaluationDetail {
  caseId: string
  answerable: boolean
  results: RetrievalResult[]
  evaluation: CaseRetrievalEvaluation
}

/** 仅用于 Demo 的进程内向量库，按 knowledgeBaseId 隔离并执行余弦相似度检索。 */
class InMemoryVectorStore implements VectorStoreService {
  private readonly chunks = new Map<string, ChunkWithVector>()

  async ensureCollection(): Promise<void> {
    // 内存 Map 不需要建集合。
  }

  async upsertVectors(chunks: ChunkWithVector[]): Promise<void> {
    for (const chunk of chunks) {
      this.chunks.set(chunk.id, chunk)
    }
  }

  async deleteByDocumentId(documentId: string): Promise<void> {
    for (const [id, chunk] of this.chunks) {
      if (chunk.documentId === documentId) this.chunks.delete(id)
    }
  }

  async deleteByKnowledgeBaseId(knowledgeBaseId: string): Promise<void> {
    for (const [id, chunk] of this.chunks) {
      if (chunk.knowledgeBaseId === knowledgeBaseId) this.chunks.delete(id)
    }
  }

  async search(options: VectorSearchOptions): Promise<VectorSearchResult[]> {
    const { vector, knowledgeBaseIds, topK, threshold = 0 } = options
    const allowedKnowledgeBases = new Set(knowledgeBaseIds)

    return Array.from(this.chunks.values())
      .filter(chunk => allowedKnowledgeBases.has(chunk.knowledgeBaseId))
      .map(chunk => ({ chunk, score: cosineSimilarity(vector, chunk.vector) }))
      .filter(item => item.score >= threshold)
      .sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index)
      .slice(0, topK)
      .map(({ chunk, score }) => ({
        chunkId: chunk.id,
        content: chunk.content,
        chunkIndex: chunk.index,
        documentId: chunk.documentId,
        knowledgeBaseId: chunk.knowledgeBaseId,
        score,
        metadata: chunk.metadata,
      }))
  }
}

function cosineSimilarity(left: readonly number[], right: readonly number[]): number {
  if (left.length !== right.length) {
    throw new Error(`向量维度不一致：查询向量 ${left.length}，文档向量 ${right.length}`)
  }

  let dotProduct = 0
  let leftNorm = 0
  let rightNorm = 0

  for (let i = 0; i < left.length; i++) {
    dotProduct += left[i] * right[i]
    leftNorm += left[i] * left[i]
    rightNorm += right[i] * right[i]
  }

  const denominator = Math.sqrt(leftNorm) * Math.sqrt(rightNorm)
  return denominator === 0 ? 0 : dotProduct / denominator
}

function getArgValue(name: string): string | undefined {
  const prefix = `--${name}=`
  return process.argv
    .slice(2)
    .find(arg => arg.startsWith(prefix))
    ?.slice(prefix.length)
}

function parsePositiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} 必须是正整数`)
  }
  return parsed
}

function parseThreshold(value: string | undefined): number {
  const raw = value ?? process.env.RAG_SCORE_THRESHOLD ?? '0.5'
  const threshold = Number(raw)
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error('--threshold / RAG_SCORE_THRESHOLD 必须是 0 到 1 之间的数字')
  }
  return threshold
}

function parseCliOptions(): CliOptions {
  return {
    topK: parsePositiveInteger(getArgValue('top-k'), DEFAULT_TOP_K, '--top-k'),
    threshold: parseThreshold(getArgValue('threshold')),
    verbose: process.argv.includes('--verbose'),
  }
}

function createEmbeddingService(): QwenEmbeddingService {
  if (!process.env.DASHSCOPE_API_KEY?.trim()) {
    throw new Error('缺少 DASHSCOPE_API_KEY；请通过环境变量或 Node --env-file 注入，不要把密钥写入代码')
  }

  const model = process.env.EMBEDDING_MODEL?.trim()
  const baseUrl = process.env.DASHSCOPE_BASE_URL?.trim()

  return new QwenEmbeddingService({
    ...(model ? { model } : {}),
    ...(baseUrl ? { baseUrl } : {}),
  })
}

function formatPercent(value: number | null): string {
  return value === null ? 'N/A' : `${(value * 100).toFixed(1)}%`
}

function validateDatasetEvidence(source: string, cases: z.infer<typeof evaluationCaseSchema>[]): void {
  const normalizedSource = normalizeEvidenceText(source)

  for (const testCase of cases) {
    if (!testCase.answerable) continue
    if (testCase.expectedEvidence.length === 0) {
      throw new Error(`可回答用例 ${testCase.id} 缺少 expectedEvidence`)
    }

    for (const evidence of testCase.expectedEvidence) {
      if (!normalizedSource.includes(normalizeEvidenceText(evidence))) {
        throw new Error(`用例 ${testCase.id} 的证据无法在简历原文中定位：${evidence}`)
      }
    }
  }
}

async function main(): Promise<void> {
  const options = parseCliOptions()
  const packageRoot = resolve(__dirname, '../../..')
  const resumePath = resolve(packageRoot, 'src/knowledge/source/马倩倩-简历优化版.md')
  const datasetPath = resolve(packageRoot, 'src/knowledge/evaluation/datasets/resume-rag.json')

  const [source, datasetJson] = await Promise.all([
    readFile(resumePath, 'utf8'),
    readFile(datasetPath, 'utf8').then(content => JSON.parse(content) as unknown),
  ])
  const dataset = evaluationDatasetSchema.parse(datasetJson)

  if (dataset.sourceDocument !== basename(resumePath)) {
    throw new Error(`数据集文档 ${dataset.sourceDocument} 与 Demo 简历 ${basename(resumePath)} 不一致`)
  }
  validateDatasetEvidence(source, dataset.cases)

  console.log('===== 简历检索评测（内存向量库，不连接数据库）=====')
  console.log(`数据集：${dataset.datasetId}，共 ${dataset.cases.length} 条用例`)

  const splitter = createMarkdownSplitter()
  const chunks = splitter.split(source)
  if (chunks.length === 0) throw new Error('简历切分结果为空')

  const embeddingService = createEmbeddingService()
  console.log(`切分完成：${chunks.length} 块；正在调用 ${embeddingService.getModel()} 生成向量...`)
  const vectors = await embeddingService.embedTexts(chunks.map(chunk => chunk.content))
  if (vectors.length !== chunks.length) {
    throw new Error(`Embedding 数量不一致：期望 ${chunks.length}，实际 ${vectors.length}`)
  }

  const vectorStore = new InMemoryVectorStore()
  await vectorStore.upsertVectors(
    chunks.map((chunk, index) => ({
      ...chunk,
      id: `${DOCUMENT_ID}::${chunk.index}`,
      documentId: DOCUMENT_ID,
      knowledgeBaseId: KNOWLEDGE_BASE_ID,
      vector: vectors[index],
      metadata: {
        ...chunk.metadata,
        documentName: dataset.sourceDocument,
      },
    }))
  )

  const retriever = createVectorRetriever(embeddingService, vectorStore)
  const details: CaseEvaluationDetail[] = []

  console.log(`向量生成完成；开始逐题检索（Top-${options.topK}，threshold=${options.threshold}）...\n`)

  for (const [index, testCase] of dataset.cases.entries()) {
    const results = await retriever.retrieve({
      query: testCase.question,
      knowledgeBaseIds: [KNOWLEDGE_BASE_ID],
      mode: 'vector',
      topK: options.topK,
      threshold: options.threshold,
    })
    const evaluation = evaluateRetrievalCase(testCase, results, options.topK)
    details.push({ caseId: testCase.id, answerable: testCase.answerable, results, evaluation })

    const sequence = String(index + 1).padStart(2, '0')
    if (!testCase.answerable) {
      console.log(`[${sequence}] ${testCase.id} | 不可回答，不计分 | 返回 ${results.length} 块`)
      continue
    }

    console.log(
      `[${sequence}] ${testCase.id} | R@${options.topK}=${formatPercent(evaluation.recallAtK)} ` +
        `P@${options.topK}=${formatPercent(evaluation.precisionAtK)} Hit=${evaluation.hitAtK ? 'Y' : 'N'} ` +
        `| 证据 ${evaluation.matchedEvidenceCount}/${evaluation.expectedEvidenceCount} ` +
        `| 相关块 ${evaluation.relevantResultCount}/${evaluation.retrievedCount}`
    )
  }

  const summary = summarizeRetrievalEvaluations(details.map(detail => detail.evaluation))

  console.log('\n===== 汇总结果 =====')
  console.log(`可回答用例：${summary.applicableCaseCount}/${summary.totalCaseCount}；不可回答用例不参与 Recall/Precision`)
  console.log(`宏平均 Recall@${options.topK}（每题等权）：${formatPercent(summary.meanRecallAtK)}`)
  console.log(`宏平均 Precision@${options.topK}（每题等权）：${formatPercent(summary.meanPrecisionAtK)}`)
  console.log(`微平均 Recall@${options.topK}（按证据总量）：${formatPercent(summary.microRecallAtK)}`)
  console.log(`微平均 Precision@${options.topK}（按返回块总量）：${formatPercent(summary.microPrecisionAtK)}`)
  console.log(
    `Hit@${options.topK}：${formatPercent(summary.hitRateAtK)}（${summary.hitCaseCount}/${summary.applicableCaseCount} 题至少命中一条证据）`
  )
  console.log(
    `明细计数：证据 ${summary.totalMatchedEvidence}/${summary.totalExpectedEvidence} 条；` +
      `相关返回块 ${summary.totalRelevantResults}/${summary.totalRetrievedResults} 块`
  )

  if (options.verbose) {
    console.log('\n===== 未覆盖证据 =====')
    let unmatchedCount = 0
    for (const detail of details) {
      for (const evidence of detail.evaluation.unmatchedEvidence) {
        unmatchedCount++
        console.log(`- [${detail.caseId}] ${evidence}`)
      }
    }
    if (unmatchedCount === 0) console.log('无，全部预期证据均已覆盖。')

    console.log('\n===== 各题检索块分数 =====')
    for (const detail of details.filter(item => item.answerable)) {
      const scores = detail.results.map(result => result.score.toFixed(3)).join(', ') || '无结果'
      console.log(`- ${detail.caseId}: ${scores}`)
    }
  }
}

main().catch(error => {
  console.error(`[resume-eval] 运行失败：${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})

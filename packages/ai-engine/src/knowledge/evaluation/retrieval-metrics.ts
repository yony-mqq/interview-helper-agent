import type { RetrievalResult } from '../types'
import type { CaseRetrievalEvaluation, RetrievalEvaluationCase, RetrievalEvaluationMetrics, RetrievalEvaluationSummary } from './types'

const DEFAULT_TOP_K = 5

/** 统一全角/半角、大小写和空白，避免排版差异导致证据漏匹配 */
export function normalizeEvidenceText(text: string): string {
  return text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '')
}

function validateTopK(topK: number): void {
  if (!Number.isInteger(topK) || topK <= 0) {
    throw new RangeError('topK 必须是正整数')
  }
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/**
 * 计算单次检索的证据召回率、结果精确率和 Hit@K。
 * 一个检索块包含任意一条预期证据即视为相关；同一条证据可被多个块命中。
 */
export function evaluateRetrievalResults(
  results: readonly RetrievalResult[],
  expectedEvidence: readonly string[],
  topK = DEFAULT_TOP_K
): RetrievalEvaluationMetrics {
  validateTopK(topK)

  if (expectedEvidence.some(evidence => evidence.trim().length === 0)) {
    throw new Error('expectedEvidence 不能包含空字符串')
  }

  const normalizedEvidence: Array<{ original: string; normalized: string }> = []
  const seenEvidence = new Set<string>()
  for (const evidence of expectedEvidence) {
    const normalized = normalizeEvidenceText(evidence)
    if (seenEvidence.has(normalized)) continue
    seenEvidence.add(normalized)
    normalizedEvidence.push({ original: evidence, normalized })
  }

  const topResults = results.slice(0, topK)

  if (normalizedEvidence.length === 0) {
    return {
      applicable: false,
      topK,
      retrievedCount: topResults.length,
      relevantResultCount: 0,
      expectedEvidenceCount: 0,
      matchedEvidenceCount: 0,
      recallAtK: null,
      precisionAtK: null,
      hitAtK: false,
      unmatchedEvidence: [],
    }
  }

  const matchedEvidenceIndexes = new Set<number>()
  let relevantResultCount = 0

  for (const result of topResults) {
    const content = normalizeEvidenceText(result.content)
    let resultRelevant = false

    normalizedEvidence.forEach((evidence, index) => {
      if (!content.includes(evidence.normalized)) return
      matchedEvidenceIndexes.add(index)
      resultRelevant = true
    })

    if (resultRelevant) relevantResultCount++
  }

  const expectedEvidenceCount = normalizedEvidence.length
  const matchedEvidenceCount = matchedEvidenceIndexes.size
  const retrievedCount = topResults.length

  return {
    applicable: true,
    topK,
    retrievedCount,
    relevantResultCount,
    expectedEvidenceCount,
    matchedEvidenceCount,
    recallAtK: matchedEvidenceCount / expectedEvidenceCount,
    // 无返回时按检索失败记 0，避免把 0/0 当成满分或从汇总中丢失。
    precisionAtK: retrievedCount === 0 ? 0 : relevantResultCount / retrievedCount,
    hitAtK: matchedEvidenceCount > 0,
    unmatchedEvidence: normalizedEvidence.filter((_, index) => !matchedEvidenceIndexes.has(index)).map(evidence => evidence.original),
  }
}

/** 评测单条数据集用例；answerable=false 的用例不参与检索质量指标 */
export function evaluateRetrievalCase(
  testCase: Pick<RetrievalEvaluationCase, 'id' | 'answerable' | 'expectedEvidence'>,
  results: readonly RetrievalResult[],
  topK = DEFAULT_TOP_K
): CaseRetrievalEvaluation {
  const evidence = testCase.answerable ? testCase.expectedEvidence : []
  return {
    caseId: testCase.id,
    ...evaluateRetrievalResults(results, evidence, topK),
  }
}

/** 汇总单题指标，同时保留宏平均、微平均和题目级 HitRate */
export function summarizeRetrievalEvaluations(evaluations: readonly RetrievalEvaluationMetrics[]): RetrievalEvaluationSummary {
  const applicable = evaluations.filter(evaluation => evaluation.applicable)
  const totalExpectedEvidence = applicable.reduce((sum, item) => sum + item.expectedEvidenceCount, 0)
  const totalMatchedEvidence = applicable.reduce((sum, item) => sum + item.matchedEvidenceCount, 0)
  const totalRetrievedResults = applicable.reduce((sum, item) => sum + item.retrievedCount, 0)
  const totalRelevantResults = applicable.reduce((sum, item) => sum + item.relevantResultCount, 0)
  const hitCaseCount = applicable.filter(item => item.hitAtK).length

  const recalls = applicable.flatMap(item => (item.recallAtK === null ? [] : [item.recallAtK]))
  const precisions = applicable.flatMap(item => (item.precisionAtK === null ? [] : [item.precisionAtK]))

  return {
    totalCaseCount: evaluations.length,
    applicableCaseCount: applicable.length,
    hitCaseCount,
    meanRecallAtK: average(recalls),
    meanPrecisionAtK: average(precisions),
    microRecallAtK: totalExpectedEvidence === 0 ? null : totalMatchedEvidence / totalExpectedEvidence,
    microPrecisionAtK: applicable.length === 0 ? null : totalRetrievedResults === 0 ? 0 : totalRelevantResults / totalRetrievedResults,
    hitRateAtK: applicable.length === 0 ? null : hitCaseCount / applicable.length,
    totalExpectedEvidence,
    totalMatchedEvidence,
    totalRetrievedResults,
    totalRelevantResults,
  }
}

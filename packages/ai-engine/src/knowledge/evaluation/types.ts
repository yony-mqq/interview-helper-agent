/** 数据集中的单条评测用例 */
export interface RetrievalEvaluationCase {
  id: string
  category: string
  question: string
  answerable: boolean
  /** 源文档中的关键事实片段；可回答用例至少包含一条 */
  expectedEvidence: string[]
  /** 期望回答，供后续生成质量评测使用 */
  referenceAnswer: string
}

/** 简历 RAG 评测数据集 */
export interface RetrievalEvaluationDataset {
  schemaVersion: number
  datasetId: string
  sourceDocument: string
  description: string
  evidencePolicy?: {
    match: string
    description: string
  }
  cases: RetrievalEvaluationCase[]
}

/** 单题检索指标；不可回答用例的 Recall/Precision 为 null */
export interface RetrievalEvaluationMetrics {
  applicable: boolean
  topK: number
  retrievedCount: number
  relevantResultCount: number
  expectedEvidenceCount: number
  matchedEvidenceCount: number
  recallAtK: number | null
  precisionAtK: number | null
  hitAtK: boolean
  /** 未被 Top-K 结果覆盖的预期证据，便于定位检索缺陷 */
  unmatchedEvidence: string[]
}

/** 带用例 ID 的单题结果 */
export interface CaseRetrievalEvaluation extends RetrievalEvaluationMetrics {
  caseId: string
}

/** 数据集汇总指标，宏平均按题目等权，微平均按总量汇总 */
export interface RetrievalEvaluationSummary {
  totalCaseCount: number
  applicableCaseCount: number
  hitCaseCount: number
  meanRecallAtK: number | null
  meanPrecisionAtK: number | null
  microRecallAtK: number | null
  microPrecisionAtK: number | null
  hitRateAtK: number | null
  totalExpectedEvidence: number
  totalMatchedEvidence: number
  totalRetrievedResults: number
  totalRelevantResults: number
}

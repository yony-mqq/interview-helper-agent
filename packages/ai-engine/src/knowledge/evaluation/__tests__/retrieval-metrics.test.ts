import { describe, expect, it } from 'vitest'

import type { RetrievalResult } from '../../types'
import dataset from '../datasets/resume-rag.json'
import { evaluateRetrievalCase, evaluateRetrievalResults, normalizeEvidenceText, summarizeRetrievalEvaluations } from '../retrieval-metrics'

function createResult(content: string, chunkId = 'chunk-1'): RetrievalResult {
  return {
    chunkId,
    content,
    chunkIndex: 0,
    documentId: 'resume',
    knowledgeBaseId: 'interview-resume',
    score: 0.8,
  }
}

describe('normalizeEvidenceText', () => {
  it('应该统一全半角、大小写和空白', () => {
    expect(normalizeEvidenceText(' \uFF32\uFF45\uFF41\uFF43\uFF54 + Type Script\n')).toBe('react+typescript')
  })
})

describe('evaluateRetrievalResults', () => {
  it('应该在全部证据和检索块都相关时返回满分', () => {
    const results = [
      createResult('熟练 React + TypeScript，主接口耗时由800ms降至300ms', 'chunk-1'),
      createResult('核心链路秒开率从30%提升至85%', 'chunk-2'),
    ]

    const evaluation = evaluateRetrievalResults(
      results,
      ['React + TypeScript', '主接口耗时由800ms降至300ms', '核心链路秒开率从30%提升至85%'],
      5
    )

    expect(evaluation).toMatchObject({
      applicable: true,
      topK: 5,
      retrievedCount: 2,
      relevantResultCount: 2,
      expectedEvidenceCount: 3,
      matchedEvidenceCount: 3,
      recallAtK: 1,
      precisionAtK: 1,
      hitAtK: true,
      unmatchedEvidence: [],
    })
  })

  it('应该按 Top-K 截断，并分别计算证据召回率和结果精确率', () => {
    const results = [
      createResult('熟练 React + TypeScript', 'chunk-1'),
      createResult('这是一段无关内容', 'chunk-2'),
      createResult('掌握 Vue2/Vue3', 'chunk-3'),
    ]

    const evaluation = evaluateRetrievalResults(results, ['React + TypeScript', 'Vue2/Vue3', 'Node.js'], 2)

    expect(evaluation).toMatchObject({
      retrievedCount: 2,
      relevantResultCount: 1,
      expectedEvidenceCount: 3,
      matchedEvidenceCount: 1,
      recallAtK: 1 / 3,
      precisionAtK: 0.5,
      hitAtK: true,
      unmatchedEvidence: ['Vue2/Vue3', 'Node.js'],
    })
  })

  it('应该支持大小写、空白和全半角归一化匹配', () => {
    const evaluation = evaluateRetrievalResults([createResult('react + typescript')], ['\uFF32\uFF45\uFF41\uFF43\uFF54 + TypeScript'])

    expect(evaluation.recallAtK).toBe(1)
    expect(evaluation.precisionAtK).toBe(1)
  })

  it('应该在没有检索结果时返回零召回率和零精确率', () => {
    const evaluation = evaluateRetrievalResults([], ['React', 'NestJS'], 5)

    expect(evaluation).toMatchObject({
      retrievedCount: 0,
      relevantResultCount: 0,
      matchedEvidenceCount: 0,
      recallAtK: 0,
      precisionAtK: 0,
      hitAtK: false,
      unmatchedEvidence: ['React', 'NestJS'],
    })
  })

  it('应该对重复证据去重，避免放大分母', () => {
    const evaluation = evaluateRetrievalResults([createResult('React')], ['React', ' react '])

    expect(evaluation.expectedEvidenceCount).toBe(1)
    expect(evaluation.matchedEvidenceCount).toBe(1)
    expect(evaluation.recallAtK).toBe(1)
  })

  it('应该把空证据集标记为不适用，而不是产生 0/0 指标', () => {
    const evaluation = evaluateRetrievalResults([createResult('任意内容')], [], 5)

    expect(evaluation).toMatchObject({
      applicable: false,
      retrievedCount: 1,
      expectedEvidenceCount: 0,
      recallAtK: null,
      precisionAtK: null,
      hitAtK: false,
    })
  })

  it('应该拒绝空证据字符串和非法 topK', () => {
    expect(() => evaluateRetrievalResults([], [''])).toThrow('expectedEvidence 不能包含空字符串')
    expect(() => evaluateRetrievalResults([], ['React'], 0)).toThrow('topK 必须是正整数')
    expect(() => evaluateRetrievalResults([], ['React'], 1.5)).toThrow('topK 必须是正整数')
  })
})

describe('evaluateRetrievalCase', () => {
  it('应该携带 caseId，并排除不可回答用例', () => {
    const evaluation = evaluateRetrievalCase(
      {
        id: 'negative-case',
        answerable: false,
        expectedEvidence: ['不应参与计算'],
      },
      [createResult('任意内容')]
    )

    expect(evaluation).toMatchObject({
      caseId: 'negative-case',
      applicable: false,
      expectedEvidenceCount: 0,
      recallAtK: null,
      precisionAtK: null,
    })
  })

  it('应该让简历数据集中的可回答用例在理想结果下全部命中', () => {
    for (const testCase of dataset.cases) {
      const evaluation = evaluateRetrievalCase(testCase, [createResult(testCase.expectedEvidence.join('\n'), testCase.id)], 5)

      if (!testCase.answerable) {
        expect(evaluation).toMatchObject({
          caseId: testCase.id,
          applicable: false,
          recallAtK: null,
          precisionAtK: null,
        })
        continue
      }

      expect(evaluation).toMatchObject({
        caseId: testCase.id,
        applicable: true,
        recallAtK: 1,
        precisionAtK: 1,
        hitAtK: true,
      })
    }
  })
})

describe('summarizeRetrievalEvaluations', () => {
  it('应该汇总宏平均、微平均和题目级 HitRate', () => {
    const first = evaluateRetrievalResults([createResult('React')], ['React', 'Vue'])
    const second = evaluateRetrievalResults(
      [createResult('无关内容一', 'chunk-2'), createResult('无关内容二', 'chunk-3')],
      ['Node.js', 'NestJS']
    )
    const excluded = evaluateRetrievalResults([], [])

    const summary = summarizeRetrievalEvaluations([first, second, excluded])

    expect(summary.totalCaseCount).toBe(3)
    expect(summary.applicableCaseCount).toBe(2)
    expect(summary.hitCaseCount).toBe(1)
    expect(summary.meanRecallAtK).toBeCloseTo(0.25)
    expect(summary.meanPrecisionAtK).toBeCloseTo(0.5)
    expect(summary.microRecallAtK).toBeCloseTo(0.25)
    expect(summary.microPrecisionAtK).toBeCloseTo(1 / 3)
    expect(summary.hitRateAtK).toBeCloseTo(0.5)
    expect(summary).toMatchObject({
      totalExpectedEvidence: 4,
      totalMatchedEvidence: 1,
      totalRetrievedResults: 3,
      totalRelevantResults: 1,
    })
  })

  it('应该在没有可回答用例时返回 null 指标', () => {
    const summary = summarizeRetrievalEvaluations([evaluateRetrievalResults([], [])])

    expect(summary).toMatchObject({
      totalCaseCount: 1,
      applicableCaseCount: 0,
      meanRecallAtK: null,
      meanPrecisionAtK: null,
      microRecallAtK: null,
      microPrecisionAtK: null,
      hitRateAtK: null,
    })
  })

  it('应该在所有可回答用例都没有返回结果时把微平均精确率记为 0', () => {
    const evaluation = evaluateRetrievalResults([], ['React'])
    const summary = summarizeRetrievalEvaluations([evaluation])

    expect(summary.microPrecisionAtK).toBe(0)
    expect(summary.meanPrecisionAtK).toBe(0)
  })
})

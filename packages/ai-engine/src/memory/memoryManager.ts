/*
 * 记忆管理(纯逻辑,不依赖存储)
 *
 * 职责:
 * 1. 滑动窗口:从最新消息往前累加 token,超出预算即归入溢出
 * 2. 预算分配:在 System Prompt / 摘要 / 近期对话 / 当前输入之间分配 token
 * 3. 判定溢出是否达到摘要生成阈值,由调用方决定何时生成并持久化摘要
 */

import { estimateMessagesTokens, estimateTokens } from './tokenEstimator'
import type { HistoryMessage } from './types'
import {
  CURRENT_INPUT_RESERVE,
  SUMMARY_BUDGET,
  SUMMARY_TRIGGER_MESSAGES,
  SUMMARY_TRIGGER_THRESHOLD,
  SYSTEM_PROMPT_RESERVE,
  TOTAL_CONTEXT_BUDGET,
} from './types'

export interface BuildMemoryPlanInput {
  /** 全部历史消息(按时间正序,不含当前输入) */
  history: HistoryMessage[]
  /** 已有摘要,无则传 null */
  existingSummary: string | null
  /** 当前用户输入 */
  currentInput: string
}

export interface MemoryPlan {
  /** 当前可用摘要 */
  summary: string
  /** 滑动窗口内的近期完整对话 */
  recentMessages: HistoryMessage[]
  /** 被窗口挤出的消息(达到阈值时应生成摘要) */
  overflowMessages: HistoryMessage[]
  /** 是否需要生成新摘要 */
  needsSummaryUpdate: boolean
  /** 被摘要覆盖的消息总数 */
  overflowCount: number
  /** 当前上下文总 token 估算 */
  totalTokens: number
}

/**
 * 构建记忆计划:滑动窗口 + 预算分配 + 摘要触发判定。
 * 生成/持久化摘要需要 LLM 与存储,由调用方在 needsSummaryUpdate 为 true 时执行。
 */
export function buildMemoryPlan(input: BuildMemoryPlanInput): MemoryPlan {
  const { history, existingSummary, currentInput } = input

  const summary = existingSummary ?? ''
  const summaryTokens = estimateTokens(summary)
  const currentInputTokens = estimateTokens(currentInput)

  // 滑动窗口预算:总预算扣除 system/输入/摘要占用
  const availableWindowBudget = TOTAL_CONTEXT_BUDGET - SYSTEM_PROMPT_RESERVE - currentInputTokens - Math.min(summaryTokens, SUMMARY_BUDGET)

  const { recentMessages, overflowMessages } = buildSlidingWindow(history, Math.max(availableWindowBudget, 500))

  const overflowTokens = estimateMessagesTokens(overflowMessages)
  const needsSummaryUpdate = overflowMessages.length >= SUMMARY_TRIGGER_MESSAGES && overflowTokens >= SUMMARY_TRIGGER_THRESHOLD

  const totalTokens =
    SYSTEM_PROMPT_RESERVE + Math.min(summaryTokens, SUMMARY_BUDGET) + estimateMessagesTokens(recentMessages) + currentInputTokens

  return {
    summary,
    recentMessages,
    overflowMessages,
    needsSummaryUpdate,
    overflowCount: history.length - recentMessages.length,
    totalTokens,
  }
}

/** 滑动窗口:从最新消息往前累加 token,超出预算即归入溢出 */
function buildSlidingWindow(
  history: HistoryMessage[],
  budget: number
): { recentMessages: HistoryMessage[]; overflowMessages: HistoryMessage[] } {
  const recent: HistoryMessage[] = []
  const overflow: HistoryMessage[] = []
  let used = 0

  for (let i = history.length - 1; i >= 0; i--) {
    const tokens = estimateTokens(history[i].content)
    if (used + tokens <= budget) {
      recent.unshift(history[i])
      used += tokens
    } else {
      overflow.unshift(history[i])
    }
  }

  return { recentMessages: recent, overflowMessages: overflow }
}

/** 快速估算组装后的总 token(不含响应),供前置检查 */
export function estimateContextTokens(systemPrompt: string, summary: string, history: HistoryMessage[], currentInput: string): number {
  return estimateTokens(systemPrompt) + estimateTokens(summary) + estimateMessagesTokens(history) + estimateTokens(currentInput)
}

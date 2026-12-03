/** 对话消息(与具体存储无关) */
export interface HistoryMessage {
  role: 'user' | 'assistant'
  content: string
}

/** 上下文总预算(含生成预留) */
export const TOTAL_CONTEXT_BUDGET = 4000

/** System Prompt + 知识库上下文预留 token */
export const SYSTEM_PROMPT_RESERVE = 1200

/** 当前用户输入预留 token */
export const CURRENT_INPUT_RESERVE = 500

/** 摘要最大 token 预算 */
export const SUMMARY_BUDGET = 500

/** 触发摘要生成的最小溢出 token 数 */
export const SUMMARY_TRIGGER_THRESHOLD = 800

/** 触发摘要生成的最小溢出消息数 */
export const SUMMARY_TRIGGER_MESSAGES = 4

/** 滑动窗口可用预算 = 总预算 - system - 当前输入 */
export const SLIDING_WINDOW_BUDGET = TOTAL_CONTEXT_BUDGET - SYSTEM_PROMPT_RESERVE - CURRENT_INPUT_RESERVE

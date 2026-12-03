/**
 * SSE 流式事件协议 —— api-server 与 webapp 之间的公共契约。
 * 与源项目 ReAct 事件流保持对齐:
 *   thought → tool_call → tool_result → content → done
 */
export type ChatStreamEvent =
  | { type: 'thought'; content: string; step: number }
  | { type: 'tool_call'; name: string; input: string }
  | { type: 'tool_result'; name: string; output: string }
  | { type: 'content'; content: string }
  | { type: 'done' }
  | { type: 'error'; message: string }

/** 聊天输入契约 */
export interface ChatInput {
  question: string
  /** 滑动窗口内的近期对话(记忆管理产物) */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>
  /** 长期记忆摘要(记忆管理产物) */
  summary?: string
  /** 模型路由选定的回答模型,默认主模型 */
  model?: string
}

/*
 * 对话摘要生成
 * 用轻量模型把溢出消息压缩成索引级摘要;失败时降级为截取拼接,不阻塞主流程。
 */

import { createChatModel } from '../llm/chatModel'
import type { HistoryMessage } from './types'

const SUMMARY_PROMPT = `请用一段简洁的文字总结以下对话的核心内容。要求:
1. 保留面试官问过的关键问题和候选人的核心回答要点
2. 保留提到的项目名称、技术栈、关键数据
3. 不要展开细节,只保留索引级的信息
4. 控制在 200 字以内
5. 直接输出总结内容,不要任何前缀说明`

/** 从溢出消息生成摘要;失败降级为截取前几条消息要点 */
export async function generateSummary(messages: HistoryMessage[]): Promise<string> {
  const dialogue = messages.map(m => `${m.role === 'user' ? '面试官' : '候选人'}: ${m.content}`).join('\n')

  try {
    const model = createChatModel({ model: process.env.LLM_MODEL_FAST ?? 'qwen-flash', temperature: 0.3 })
    const result = await model.invoke([
      { role: 'system', content: SUMMARY_PROMPT },
      { role: 'user', content: dialogue },
    ])
    const text = typeof result.content === 'string' ? result.content.trim() : ''
    return text || fallbackSummary(messages)
  } catch (error) {
    console.warn('[ai-engine] summary generation failed:', error)
    return fallbackSummary(messages)
  }
}

/** 摘要超长时压缩到预算内;失败降级为硬截断 */
export async function compressSummary(summary: string): Promise<string> {
  try {
    const model = createChatModel({ model: process.env.LLM_MODEL_FAST ?? 'qwen-flash', temperature: 0.3 })
    const result = await model.invoke([
      { role: 'system', content: '请将以下对话摘要压缩到 150 字以内,保留所有关键信息:' },
      { role: 'user', content: summary },
    ])
    const text = typeof result.content === 'string' ? result.content.trim() : ''
    return text || summary.slice(0, 300)
  } catch {
    return summary.slice(0, 300)
  }
}

function fallbackSummary(messages: HistoryMessage[]): string {
  return messages
    .slice(0, 3)
    .map(m => m.content.slice(0, 100))
    .join(';')
}

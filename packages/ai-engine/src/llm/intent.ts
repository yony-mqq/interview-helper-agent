import { createChatModel } from './chatModel'

export type IntentCategory = 'resume_related' | 'social' | 'off_topic'

export interface IntentResult {
  category: IntentCategory
  /** 用于 ReAct 展示的 thought 文本 */
  thought: string
}

const INTENT_CLASSIFY_PROMPT = `你是一个意图分类器。请判断用户输入属于以下哪一类，只输出 JSON，不要其他内容。

分类规则：
1. resume_related — 与候选人简历、项目经验、技术能力、工作经历、面试问题相关，需要检索知识库来回答
2. social — 寒暄、问候、简单确认、礼貌用语、无实质内容的闲聊，不需要检索知识库
3. off_topic — 与候选人简历完全无关的问题（如生活常识、菜谱、天气、娱乐等）

输出格式（严格 JSON）：
{
  "category": "resume_related|social|off_topic",
  "reason": "简要说明判断理由"
}

注意：
- "你好""好的""谢谢""嗯" 属于 social
- "介绍一下你自己""做过什么项目""技术栈是什么" 属于 resume_related
- "红烧肉怎么做""今天天气""推荐部电影" 属于 off_topic`

/** 解析分类结果;解析失败或非法值一律保守回退为 resume_related(会走检索) */
export function parseIntentCategory(text: string): IntentCategory {
  try {
    const parsed = JSON.parse(text.replace(/```json\s*|\s*```/g, '').trim()) as { category?: unknown }
    if (parsed.category === 'social' || parsed.category === 'off_topic' || parsed.category === 'resume_related') {
      return parsed.category
    }
  } catch {
    // 忽略解析错误,走保守回退
  }
  return 'resume_related'
}

/** 根据分类生成可展示的思考文本 */
export function intentThought(category: IntentCategory): string {
  switch (category) {
    case 'social':
      return '识别为社交寒暄类输入，无需检索知识库，直接自然回应。'
    case 'off_topic':
      return '识别为与简历无关的问题，直接拒绝回答。'
    default:
      return '识别为简历相关问题，需要检索知识库辅助回答。'
  }
}

/**
 * 用轻量模型做意图分类:
 * - social / off_topic 走固定话术,不检索、不生成
 * - resume_related 才进入 RAG 流程
 */
export async function classifyIntent(question: string): Promise<IntentResult> {
  try {
    const model = createChatModel({ model: process.env.LLM_MODEL_FAST ?? 'qwen-flash', temperature: 0 })
    const result = await model.invoke([
      { role: 'system', content: INTENT_CLASSIFY_PROMPT },
      { role: 'user', content: question },
    ])
    const text = typeof result.content === 'string' ? result.content : ''
    const category = parseIntentCategory(text)
    return { category, thought: intentThought(category) }
  } catch (error) {
    console.warn('[ai-engine] intent classification failed, fallback to resume_related:', error)
    return { category: 'resume_related', thought: intentThought('resume_related') }
  }
}

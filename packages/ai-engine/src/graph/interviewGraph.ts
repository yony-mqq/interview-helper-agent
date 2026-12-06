import { Annotation, END, START, StateGraph } from '@langchain/langgraph'

import { createChatModel } from '../llm/chatModel'
import { classifyIntent, type IntentCategory } from '../llm/intent'
import { buildSystemPrompt, NO_CONTEXT_REPLY, OFF_TOPIC_REPLY, SOCIAL_REPLY } from '../llm/systemPrompt'
import { retrieveRelevantChunks } from '../rag'
import type { ChatInput, ChatStreamEvent } from '../types/chatEvents'

/**
 * LangGraph 编排的面试问答流水线:
 *   think(意图分类)→ [resume_related] retrieve(知识库检索)→ answer(严格依据资料流式生成)
 *
 * 防幻觉设计:
 * 1. social / off_topic 直接走固定话术,不检索、不调用生成模型
 * 2. 检索无命中时直接返回固定兜底话术,不再让模型"自由发挥"
 * 3. 回答模型只允许依据检索到的资料,并要求标注引用编号
 */
const InterviewState = Annotation.Root({
  question: Annotation<string>,
  thought: Annotation<string>,
  category: Annotation<IntentCategory>,
  context: Annotation<string>,
  topScore: Annotation<number>,
})

type InterviewStateType = typeof InterviewState.State

const graph = new StateGraph(InterviewState)
  .addNode('think', async (state: InterviewStateType) => {
    const intent = await classifyIntent(state.question)
    return { thought: intent.thought, category: intent.category }
  })
  .addNode('retrieve', async (state: InterviewStateType) => {
    const chunks = await retrieveRelevantChunks(state.question, 5)
    const context = chunks.map((chunk, index) => `[${index + 1}] ${chunk.title}\n${chunk.content}`).join('\n\n')
    return { context, topScore: chunks[0]?.score ?? 0 }
  })
  .addConditionalEdges('think', state => (state.category === 'resume_related' ? 'retrieve' : END), {
    retrieve: 'retrieve',
    [END]: END,
  })
  .addEdge(START, 'think')
  .addEdge('retrieve', END)
  .compile()

/**
 * 执行一次完整的面试问答,产出 SSE 事件流。
 */
export async function* runInterviewAgent(input: ChatInput): AsyncGenerator<ChatStreamEvent> {
  yield { type: 'thought', content: '分析面试官问题,准备检索知识库', step: 1 }

  let state: InterviewStateType
  try {
    state = await graph.invoke({
      question: input.question,
      thought: '',
      category: 'resume_related',
      context: '',
      topScore: 0,
    })
  } catch (error) {
    console.error('[ai-engine] graph invoke failed:', error)
    yield { type: 'error', message: '知识库流水线执行失败' }
    return
  }

  yield { type: 'thought', content: state.thought, step: 2 }

  // ── 非简历类问题:固定话术,不检索、不生成 ────────────────
  if (state.category !== 'resume_related') {
    const reply = state.category === 'social' ? SOCIAL_REPLY : OFF_TOPIC_REPLY
    yield { type: 'content', content: reply }
    yield { type: 'done' }
    return
  }

  yield { type: 'tool_call', name: 'knowledge_search', input: input.question }

  // ── 检索无命中:固定兜底,禁止模型自由回答 ────────────────
  if (!state.context) {
    yield { type: 'tool_result', name: 'knowledge_search', output: '未检索到相关内容，返回固定兜底话术' }
    yield { type: 'content', content: NO_CONTEXT_REPLY }
    yield { type: 'done' }
    return
  }

  yield {
    type: 'tool_result',
    name: 'knowledge_search',
    output: `检索到相关文档片段（最高相似度 ${state.topScore.toFixed(2)}）`,
  }

  // ── 严格依据资料生成:低温度 + 引用要求 ──────────────────
  const systemContent = buildSystemPrompt({ summary: input.summary, context: state.context })
  const model = createChatModel({
    ...(input.model ? { model: input.model } : {}),
    temperature: 0.15,
  })

  try {
    const stream = await model.stream([
      { role: 'system', content: systemContent },
      ...(input.history ?? []),
      { role: 'user', content: input.question },
    ])

    for await (const chunk of stream) {
      const text = typeof chunk.content === 'string' ? chunk.content : ''
      if (text) yield { type: 'content', content: text }
    }
  } catch (error) {
    console.error('[ai-engine] llm stream failed:', error)
    yield { type: 'error', message: '模型服务暂时不可用' }
    return
  }

  yield { type: 'done' }
}

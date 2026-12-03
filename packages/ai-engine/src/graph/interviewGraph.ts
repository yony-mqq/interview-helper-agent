import { Annotation, END, START, StateGraph } from '@langchain/langgraph'

import { createChatModel } from '../llm/chatModel'
import { buildSystemPrompt } from '../llm/systemPrompt'
import { retrieveRelevantChunks } from '../rag'
import type { ChatInput, ChatStreamEvent } from '../types/chatEvents'

/**
 * LangGraph 编排的面试问答流水线:
 *   think(意图分析)→ retrieve(知识库检索)→ answer(流式生成)
 * think + retrieve 走图执行,answer 单独流式输出以支持逐字返回。
 * 记忆(历史窗口 + 摘要)与模型路由结果由调用方注入。
 */
const InterviewState = Annotation.Root({
  question: Annotation<string>,
  thought: Annotation<string>,
  context: Annotation<string>,
})

type InterviewStateType = typeof InterviewState.State

const graph = new StateGraph(InterviewState)
  .addNode('think', async (state: InterviewStateType) => {
    // 用轻量模型做意图分析,产出可展示的 thought
    const classifier = createChatModel({
      model: process.env.LLM_MODEL_FAST ?? 'qwen-flash',
      temperature: 0.2,
    })
    let thought = '分析面试官问题,准备检索知识库'
    try {
      const result = await classifier.invoke([
        {
          role: 'system',
          content: '你是面试助手。用一句简短中文说明这个问题的考察点和回答思路,不超过 40 字。',
        },
        { role: 'user', content: state.question },
      ])
      const text = typeof result.content === 'string' ? result.content : ''
      if (text.trim()) thought = text.trim()
    } catch (error) {
      console.warn('[ai-engine] think node failed:', error)
    }
    return { thought }
  })
  .addNode('retrieve', async (state: InterviewStateType) => {
    const chunks = await retrieveRelevantChunks(state.question, 5)
    const context = chunks.map((chunk, index) => `[${index + 1}] ${chunk.title}\n${chunk.content}`).join('\n\n')
    return { context }
  })
  .addEdge(START, 'think')
  .addEdge('think', 'retrieve')
  .addEdge('retrieve', END)
  .compile()

/**
 * 执行一次完整的面试问答,产出 SSE 事件流。
 * 调用方通过 input 注入记忆上下文与路由模型。
 */
export async function* runInterviewAgent(input: ChatInput): AsyncGenerator<ChatStreamEvent> {
  yield { type: 'thought', content: '分析面试官问题,准备检索知识库', step: 1 }

  let state: InterviewStateType
  try {
    state = await graph.invoke({
      question: input.question,
      thought: '',
      context: '',
    })
  } catch (error) {
    console.error('[ai-engine] graph invoke failed:', error)
    yield { type: 'error', message: '知识库流水线执行失败' }
    return
  }

  yield { type: 'thought', content: state.thought, step: 2 }
  yield { type: 'tool_call', name: 'knowledge_search', input: input.question }
  yield {
    type: 'tool_result',
    name: 'knowledge_search',
    output: state.context ? '检索到相关文档片段' : '未检索到相关内容',
  }

  const systemContent = buildSystemPrompt({
    summary: input.summary,
    context: state.context,
    hasNoContext: !state.context,
  })

  const model = createChatModel(input.model ? { model: input.model } : {})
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

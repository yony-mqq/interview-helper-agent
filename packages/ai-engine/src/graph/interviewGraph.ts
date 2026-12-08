import { Annotation, END, START, StateGraph } from '@langchain/langgraph'

import { createChatModel } from '../llm/chatModel'
import { classifyIntent, type IntentCategory } from '../llm/intent'
import { buildSystemPrompt, NO_CONTEXT_REPLY, OFF_TOPIC_REPLY, SOCIAL_REPLY } from '../llm/systemPrompt'
import { retrieveRelevantChunks } from '../rag'
import type { ChatInput, ChatStreamEvent } from '../types/chatEvents'

/** 自我介绍需要覆盖完整履历，不能只依赖 Top-K 相似片段 */
const SELF_INTRODUCTION_TOP_K = 1000

/** 判断是否为自我介绍类问题，避免“介绍项目”等普通问题误走全量检索 */
export function isSelfIntroductionQuestion(question: string): boolean {
  const normalized = question.replace(/\s+/g, '')
  return [
    /自我(?:介绍|推荐)/,
    /(?:介绍|说说|讲讲)(?:一下|下)?(?:你自己|自己|您自己)/,
    /(?:个人|职业|从业)(?:介绍|简介|背景)/,
    /^(?:你|您)(?:是|叫)谁/,
  ].some(pattern => pattern.test(normalized))
}

/** 空上下文不能交给模型自由生成，避免把模型预训练知识当成候选人事实 */
export function hasKnowledgeContext(context: string): boolean {
  return context.trim().length > 0
}

/**
 * LangGraph 编排的面试问答流水线:
 *   think(意图分类)→ [resume_related] retrieve(知识库检索)→ answer(严格依据资料流式生成)
 *
 * 防幻觉设计:
 * 1. social / off_topic 直接走固定话术,不检索、不调用生成模型
 * 2. 自我介绍检索全量知识库,由回答模型统一整理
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
    const chunks = isSelfIntroductionQuestion(state.question)
      ? await retrieveRelevantChunks(state.question, SELF_INTRODUCTION_TOP_K, 0)
      : await retrieveRelevantChunks(state.question, 5)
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

  // 检索为空或检索服务异常时禁止调用模型，否则模型会用预训练知识编造履历。
  if (!hasKnowledgeContext(state.context)) {
    yield { type: 'tool_result', name: 'knowledge_search', output: '未检索到可用的知识库资料，停止生成' }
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
  const systemContent = buildSystemPrompt({
    summary: input.summary,
    context: state.context,
    taskInstruction: isSelfIntroductionQuestion(input.question)
      ? '这是自我介绍请求。请只综合全部【知识库资料】整理完整、连贯的自我介绍，突出技术能力、项目经验和代表性成果。资料未明确写出的学历、公司、项目、技能和成果必须省略，禁止根据姓名、学校或职业常识补全。'
      : undefined,
  })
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

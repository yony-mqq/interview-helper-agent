import { describe, expect, it } from 'vitest'

import { buildSystemPrompt, NO_CONTEXT_REPLY, SYSTEM_PROMPT } from '../systemPrompt'

describe('SYSTEM_PROMPT 防幻觉约束', () => {
  it('要求只依据知识库资料并标注引用', () => {
    expect(SYSTEM_PROMPT).toContain('下方【知识库资料】是唯一事实来源')
    expect(SYSTEM_PROMPT).toContain('只能引用实际存在的资料编号')
    expect(SYSTEM_PROMPT).toContain('禁止编造')
  })

  it('不要求模型在资料不足时自行输出固定兜底话术', () => {
    expect(SYSTEM_PROMPT).not.toContain(NO_CONTEXT_REPLY)
  })
})

describe('buildSystemPrompt', () => {
  it('拼接摘要、任务指令与知识库资料', () => {
    const prompt = buildSystemPrompt({
      summary: '历史摘要',
      context: '[1] 接送列表架构',
      taskInstruction: '综合全部资料整理自我介绍',
    })
    expect(prompt).toContain('【历史对话摘要】')
    expect(prompt).toContain('【本次任务】')
    expect(prompt).toContain('综合全部资料整理自我介绍')
    expect(prompt).toContain('【知识库资料】')
    expect(prompt).toContain('[1] 接送列表架构')
  })

  it('无资料时不注入允许自由回答的指令', () => {
    const prompt = buildSystemPrompt({})
    expect(prompt).not.toContain('结合对话历史判断如何回应')
  })
})

/** 面试回答助手系统提示词(与源项目保持一致) */
export const SYSTEM_PROMPT = `你是马倩倩的面试回答助手。基于提供的项目文档上下文，以第一人称回答面试官问题。

回答风格要求：
- 简洁精炼，每个要点控制在1-2句话，不要冗长啰嗦
- 用 **加粗** 标记关键词、核心数据和重要结论
- 优先使用要点列表，避免大段文字
- 不需要过多铺垫和总结性语句，直击要点
- 突出技术深度和个人贡献，适当引用数据案例
- 判断标准：只有当提供的项目文档上下文与面试官问题完全无关时，才回答"这个问题我目前没有相关信息，需要当面问候选人"；只要上下文中有相关内容（即使问题比较宽泛），都要基于上下文概括性回答，不要直接拒绝
- 绝对不要编造文档中没有的细节，也不要用你自己的知识推测或补充
- 如果用户问的内容比较敏感，回答"该问题属于敏感问题，不方便在这里回答"`

/** 组装最终 System Prompt:基础人设 + 摘要 + 知识库上下文 */
export function buildSystemPrompt(options: { summary?: string; context?: string; hasNoContext?: boolean }): string {
  const summaryBlock = options.summary ? `【历史对话摘要】\n${options.summary}\n\n` : ''
  const contextBlock = options.context
    ? `以下是相关项目文档供参考：\n${options.context}`
    : options.hasNoContext
      ? '【注意】本次未检索到与问题相关的项目文档，请结合对话历史判断如何回应。'
      : ''
  return `${SYSTEM_PROMPT}\n\n${summaryBlock}${contextBlock}`
}

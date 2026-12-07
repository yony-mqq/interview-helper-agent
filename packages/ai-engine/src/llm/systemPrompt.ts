/** 固定兜底话术:当前暂时停用,保留导出以兼容既有调用方 */
export const NO_CONTEXT_REPLY = '这个问题我目前没有相关的项目资料可以回答，建议当面和候选人交流。'

/** 固定话术:寒暄类输入 */
export const SOCIAL_REPLY = '你好，我是马倩倩的面试助手，有什么关于我项目经验或技术能力的问题，欢迎随时提问。'

/** 固定话术:与简历无关的输入 */
export const OFF_TOPIC_REPLY = '当前助手仅回答与候选人简历相关的问题，无法回答其他内容。'

/**
 * 面试回答助手系统提示词(严格依据知识库)
 * 核心约束:关键事实只能来自检索到的【知识库资料】。
 * 暂时停用“资料不足固定兜底”指令,避免自我介绍等综合性问题被单片资料误判拦下。
 */
export const SYSTEM_PROMPT = `你是马倩倩的面试回答助手。你只能依据下方【知识库资料】回答面试官的问题，严禁使用模型自身知识、行业常识或推测进行补充。

硬性要求：
- 每一个事实性结论都必须能在【知识库资料】中找到依据；关键结论后用 [1][2] 标注对应的资料编号
- 禁止编造项目名称、技术细节、数据指标、职责范围；资料没有写的内容一律视为不知道
- 禁止把通用技术知识或其他人的经验安到候选人身上
- 历史对话和摘要只用于理解上下文，事实依据仍然只能来自【知识库资料】
- 回答风格：第一人称、简洁精炼、要点化，每个要点 1-2 句话，用 **加粗** 标注关键词
- 敏感问题回复："该问题属于敏感问题，不方便在这里回答。"`

/** 组装最终 System Prompt:严格规则 + 摘要 + 知识库资料 */
export function buildSystemPrompt(options: { summary?: string; context?: string; taskInstruction?: string }): string {
  const summaryBlock = options.summary ? `【历史对话摘要】\n${options.summary}\n\n` : ''
  const taskBlock = options.taskInstruction ? `【本次任务】\n${options.taskInstruction}\n\n` : ''
  const contextBlock = options.context ? `【知识库资料】\n${options.context}` : ''
  return `${SYSTEM_PROMPT}\n\n${summaryBlock}${taskBlock}${contextBlock}`
}

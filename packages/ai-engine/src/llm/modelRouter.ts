/**
 * 模型路由
 *
 * 根据问题复杂度选择模型:
 * - low  → qwen-flash(成本低,约 qwen-plus 的 1/4)
 * - high → qwen-plus(能力强,兜底保质量)
 *
 * 分类策略:规则匹配为主,零成本、零延迟。
 * 宁可误判为复杂(多花点 Token),也不要漏判为简单(质量下降)。
 */

export type Complexity = 'low' | 'high'

/** 基于关键词和问句特征快速判断问题复杂度 */
export function classifyComplexity(query: string, historyLength: number, retrievedChunks: number): Complexity {
  const q = query.trim()

  // Rule 1: 问候 / 闲聊 → low
  if (/^(你好|hi|hello|在吗|谢谢|再见|ok|好的)$/i.test(q)) {
    return 'low'
  }

  // Rule 2: 简单确认 / 单字回复 → low
  if (q.length <= 5 && /^(嗯|好|知道|了解|明白|可以|是的|没错)$/i.test(q)) {
    return 'low'
  }

  // 其余全部 → high
  return 'high'
}

/** 根据复杂度选择模型名称 */
export function selectModel(complexity: Complexity): string {
  if (complexity === 'low') {
    return process.env.LLM_MODEL_FAST ?? 'qwen-flash'
  }
  return process.env.LLM_MODEL_PRIMARY ?? 'qwen-plus'
}

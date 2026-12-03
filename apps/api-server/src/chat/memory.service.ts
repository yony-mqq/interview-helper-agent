import { buildMemoryPlan, compressSummary, estimateTokens, generateSummary, type HistoryMessage, SUMMARY_BUDGET } from '@aiflow/ai-engine'
import { Injectable } from '@nestjs/common'

import { MessageService } from '../conversation/message.service'
import { PrismaService } from '../prisma/prisma.service'

export interface MemoryContext {
  /** 长期记忆摘要 */
  summary: string
  /** 滑动窗口内的近期完整对话 */
  history: HistoryMessage[]
  /** 被摘要覆盖的消息数量 */
  overflowCount: number
  /** 上下文总 token 估算 */
  totalTokens: number
}

/**
 * 记忆编排服务
 * 滑动窗口保留近期对话 + 摘要保留长期记忆;
 * 溢出消息达到阈值时调用轻量模型生成摘要并持久化。
 */
@Injectable()
export class MemoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messageService: MessageService
  ) {}

  async buildContext(conversationId: string | undefined, currentInput: string): Promise<MemoryContext> {
    if (!conversationId) {
      return { summary: '', history: [], overflowCount: 0, totalTokens: 0 }
    }

    // 读取全部历史(上限 200 条,让滑动窗口自己决定取舍)与现有摘要
    const allHistory = await this.messageService.getHistoryMessages(conversationId, 200)
    const existing = await this.prisma.conversationSummary.findUnique({ where: { conversationId } })

    const plan = buildMemoryPlan({
      history: allHistory,
      existingSummary: existing?.summary ?? null,
      currentInput,
    })

    let summary = plan.summary

    // 溢出达到阈值 → 生成新摘要并持久化
    if (plan.needsSummaryUpdate) {
      try {
        const newSummary = await generateSummary(plan.overflowMessages)
        if (newSummary) {
          summary = existing?.summary ? `${existing.summary}\n\n【新增】${newSummary}` : newSummary
          if (estimateTokens(summary) > SUMMARY_BUDGET) {
            summary = await compressSummary(summary)
          }
          await this.prisma.conversationSummary.upsert({
            where: { conversationId },
            create: {
              conversationId,
              summary,
              messageCount: plan.overflowMessages.length,
              tokenCount: estimateTokens(summary),
            },
            update: {
              summary,
              messageCount: (existing?.messageCount ?? 0) + plan.overflowMessages.length,
              tokenCount: estimateTokens(summary),
            },
          })
          console.log(`[Memory] Summary updated for ${conversationId}, overflow=${plan.overflowMessages.length}`)
        }
      } catch (error) {
        console.warn('[Memory] Summary generation failed, using existing summary:', error)
      }
    }

    return {
      summary,
      history: plan.recentMessages,
      overflowCount: plan.overflowCount,
      totalTokens: plan.totalTokens,
    }
  }
}

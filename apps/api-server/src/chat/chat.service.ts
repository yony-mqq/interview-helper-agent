import { type ChatStreamEvent, classifyComplexity, runInterviewAgent, selectModel } from '@aiflow/ai-engine'
import { Injectable, NotFoundException } from '@nestjs/common'

import { ConversationService } from '../conversation/conversation.service'
import { MessageService } from '../conversation/message.service'
import { CacheService } from './cache.service'
import { MemoryService } from './memory.service'

@Injectable()
export class ChatService {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly messageService: MessageService,
    private readonly cacheService: CacheService,
    private readonly memoryService: MemoryService
  ) {}

  /**
   * 解析会话归属:
   * - 传入 conversationId 时校验归属,不存在则 404
   * - 未传入时自动创建新会话
   * - 未登录(无 userId)时返回 undefined,跳过持久化
   */
  async resolveConversation(userId?: string, conversationId?: string): Promise<string | undefined> {
    if (!userId) return undefined

    if (conversationId) {
      const belongs = await this.conversationService.belongsToUser(conversationId, userId)
      if (!belongs) {
        throw new NotFoundException('Conversation not found')
      }
      return conversationId
    }

    const conversation = await this.conversationService.create(userId)
    return conversation.id
  }

  /** 查询响应缓存(命中则跳过 RAG / Memory / LLM) */
  getCachedResponse(message: string): Promise<string | null> {
    return this.cacheService.getCachedResponse(message)
  }

  /** 构建记忆上下文(滑动窗口 + 摘要) */
  buildMemoryContext(conversationId: string | undefined, message: string) {
    return this.memoryService.buildContext(conversationId, message)
  }

  /** 模型路由:按复杂度选择 flash/plus */
  routeModel(message: string, historyLength: number): string {
    const complexity = classifyComplexity(message, historyLength, 0)
    const model = selectModel(complexity)
    console.log(`[Chat] Model routing: complexity=${complexity}, model=${model}`)
    return model
  }

  /** 发起一次 ReAct 聊天,返回流式事件生成器 */
  streamChat(input: {
    message: string
    history?: Array<{ role: 'user' | 'assistant'; content: string }>
    summary?: string
    model?: string
  }): AsyncGenerator<ChatStreamEvent> {
    return runInterviewAgent({
      question: input.message,
      history: input.history,
      summary: input.summary,
      model: input.model,
    })
  }

  /** 写入响应缓存 */
  setCachedResponse(message: string, content: string, model: string): Promise<void> {
    return this.cacheService.setCachedResponse(message, content, model)
  }

  /** 保存用户消息;首条消息同时替换默认标题 */
  async saveUserMessage(conversationId: string | undefined, message: string): Promise<void> {
    if (!conversationId) return
    await this.messageService.add(conversationId, 'user', message)
    await this.conversationService.updateTitleIfDefault(conversationId, message)
  }

  /** 保存 AI 回复并刷新会话活跃时间(空回复不落库) */
  async saveAssistantReply(conversationId: string | undefined, content: string): Promise<void> {
    if (!conversationId || !content.trim()) return
    await this.messageService.add(conversationId, 'assistant', content)
    await this.conversationService.touch(conversationId)
  }
}

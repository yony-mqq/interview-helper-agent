import { Body, Controller, NotFoundException, Post, Req, Res, UseGuards } from '@nestjs/common'
import type { Request, Response } from 'express'

import { AdminGuard } from '../access/admin.guard'
import { CacheService } from './cache.service'
import { ChatService } from './chat.service'
import { ChatDto } from './dto/chat.dto'

@Controller('chat')
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly cacheService: CacheService
  ) {}

  /**
   * POST /api/chat — SSE 流式聊天接口。
   * 完整链路:会话解析 → 用户消息落库 → 缓存查询 → 记忆构建 → 模型路由 → 流式生成 → 缓存写入 → 回复落库。
   * 会话解析在响应头发出前完成,失败仍可返回 JSON;
   * 响应头发出后,错误一律以 SSE 事件表达,不再写第二份 JSON。
   */
  @Post()
  async chat(@Body() dto: ChatDto, @Req() req: Request, @Res() res: Response): Promise<void> {
    // ── 1. 会话解析 + 记忆构建(先读历史,避免当前消息重复入上下文)──
    let conversationId: string | undefined
    let memory: Awaited<ReturnType<ChatService['buildMemoryContext']>>
    try {
      conversationId = await this.chatService.resolveConversation(dto.user_id, dto.conversation_id)
      memory = await this.chatService.buildMemoryContext(conversationId, dto.message)
      await this.chatService.saveUserMessage(conversationId, dto.message)
    } catch (error) {
      if (error instanceof NotFoundException) {
        res.status(404).json({ error: 'Conversation not found' })
        return
      }
      console.error('[ChatController] conversation resolve error:', error)
      res.status(500).json({ error: 'Internal server error' })
      return
    }

    // SSE 响应显式 200(Nest 对 POST 默认 201)
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    // 关闭 Nginx 代理缓冲,保证流式实时性
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders()

    let disconnected = false
    req.on('close', () => {
      disconnected = true
    })

    const sendEvent = (event: Record<string, unknown>) => {
      if (!disconnected) res.write(`data: ${JSON.stringify(event)}\n\n`)
    }

    try {
      // ── 2. 缓存命中:跳过 RAG / Memory / LLM,快速回放 ──
      const cachedResponse = await this.chatService.getCachedResponse(dto.message)
      if (cachedResponse) {
        sendEvent({ type: 'thought', content: '从缓存中快速回复', step: 1 })
        sendEvent({ type: 'tool_call', name: 'cache_lookup', input: dto.message })
        sendEvent({ type: 'tool_result', name: 'cache_lookup', output: '缓存命中,直接返回' })
        // 模拟打字机效果输出缓存内容
        for (let i = 0; i < cachedResponse.length; i += 3) {
          if (disconnected) break
          sendEvent({ type: 'content', content: cachedResponse.slice(i, i + 3) })
        }
        if (!disconnected) res.write('data: [DONE]\n\n')
        await this.chatService.saveAssistantReply(conversationId, cachedResponse)
        res.end()
        return
      }

      // ── 3. 模型路由 ─────────────────────────────────
      const selectedModel = this.chatService.routeModel(dto.message, memory.history.length)

      console.log(
        `[Chat] Memory assembled: chunks-history=${memory.history.length}, ` +
          `summary=${memory.summary ? 'yes' : 'no'}, overflow=${memory.overflowCount}, estTokens=${memory.totalTokens}`
      )

      // ── 4. 流式生成 ─────────────────────────────────
      let assistantContent = ''
      for await (const event of this.chatService.streamChat({
        message: dto.message,
        history: memory.history,
        summary: memory.summary,
        model: selectedModel,
      })) {
        if (disconnected) break
        if (event.type === 'content') {
          assistantContent += event.content
        }
        sendEvent(event)
      }
      if (!disconnected) res.write('data: [DONE]\n\n')

      // ── 5. 缓存写入 + 回复落库 ──────────────────────
      if (!disconnected && assistantContent.trim()) {
        await this.chatService.setCachedResponse(dto.message, assistantContent, selectedModel)
        await this.chatService.saveAssistantReply(conversationId, assistantContent)
      }
    } catch (error) {
      console.error('[ChatController] stream error:', error)
      sendEvent({ type: 'error', message: '服务暂时不可用,请稍后重试' })
    } finally {
      res.end()
    }
  }
}

/** 缓存管理接口(管理员专用) */
@UseGuards(AdminGuard)
@Controller('cache')
export class CacheController {
  constructor(private readonly cacheService: CacheService) {}

  /** POST /api/cache/clear 清空问答缓存(访问控制接入后补充鉴权) */
  @Post('clear')
  async clear() {
    const deleted = await this.cacheService.clearAllCache()
    return { success: true, deleted }
  }
}

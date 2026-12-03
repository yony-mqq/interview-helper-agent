import { Body, Controller, Delete, Get, NotFoundException, Param, Post, Query } from '@nestjs/common'

import { ConversationService } from './conversation.service'
import { CreateConversationDto, DeleteConversationDto, GetMessagesQueryDto, ListConversationsQueryDto } from './dto/conversation.dto'
import { MessageService } from './message.service'

/**
 * 会话管理接口(契约与源项目一致):
 * 所有按 ID 的操作都先做 user_id 归属校验,防止越权访问。
 */
@Controller('conversations')
export class ConversationController {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly messageService: MessageService
  ) {}

  /** GET /api/conversations?user_id=xxx&limit=20 会话列表(按活跃倒序) */
  @Get()
  async list(@Query() query: ListConversationsQueryDto) {
    const conversations = await this.conversationService.list(query.user_id, query.limit ?? 20)
    return { conversations }
  }

  /** POST /api/conversations 创建新会话 */
  @Post()
  async create(@Body() body: CreateConversationDto) {
    const conversation = await this.conversationService.create(body.user_id, body.title)
    return conversation
  }

  /** GET /api/conversations/:id/messages 会话历史消息 */
  @Get(':id/messages')
  async messages(@Param('id') id: string, @Query() query: GetMessagesQueryDto) {
    if (!(await this.conversationService.belongsToUser(id, query.user_id))) {
      throw new NotFoundException('Conversation not found')
    }
    const messages = await this.messageService.getMessages(id, 50)
    return { messages }
  }

  /** DELETE /api/conversations/:id 删除会话及其消息 */
  @Delete(':id')
  async delete(@Param('id') id: string, @Body() body: DeleteConversationDto) {
    if (!(await this.conversationService.belongsToUser(id, body.user_id))) {
      throw new NotFoundException('Conversation not found')
    }
    const success = await this.conversationService.delete(id)
    if (!success) {
      throw new NotFoundException('Conversation not found')
    }
    return { success: true }
  }
}

import { Injectable } from '@nestjs/common'

import { Role } from '../generated/prisma/enums'
import { PrismaService } from '../prisma/prisma.service'

/** 消息对外契约(与源项目保持一致) */
export interface StoredMessage {
  id: number
  role: 'user' | 'assistant' | 'system'
  content: string
  created_at: string
}

@Injectable()
export class MessageService {
  constructor(private readonly prisma: PrismaService) {}

  /** 写入一条消息 */
  async add(conversationId: string, role: Role, content: string): Promise<void> {
    await this.prisma.message.create({
      data: { conversationId, role, content },
    })
  }

  /** 读取会话历史,仅保留 role/content,供记忆管理构造上下文 */
  async getHistoryMessages(conversationId: string, limit = 200): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
    const messages = await this.getMessages(conversationId, limit)
    return messages.map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))
  }

  /** 读取会话历史(按时间正序,过滤系统消息) */
  async getMessages(conversationId: string, limit = 50): Promise<StoredMessage[]> {
    const messages = await this.prisma.message.findMany({
      where: { conversationId, role: { in: [Role.user, Role.assistant] } },
      orderBy: { createdAt: 'asc' },
      take: limit,
    })
    return messages.map(m => ({
      id: m.id,
      role: m.role,
      content: m.content,
      created_at: m.createdAt.toISOString(),
    }))
  }
}

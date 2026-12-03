import { Injectable } from '@nestjs/common'

import { PrismaService } from '../prisma/prisma.service'

/** 会话列表项(对外契约,与源项目保持 snake_case) */
export interface ConversationItem {
  id: string
  user_id: string
  title: string | null
  created_at: string
  updated_at: string
  message_count?: number
}

@Injectable()
export class ConversationService {
  constructor(private readonly prisma: PrismaService) {}

  /** 创建会话,标题默认取传入文本前 20 字 */
  async create(userId: string, title?: string) {
    const defaultTitle = title ? title.slice(0, 20) : '新对话'
    const conversation = await this.prisma.conversation.create({
      data: { userId, title: defaultTitle },
    })
    return this.toContract(conversation)
  }

  /** 按更新时间倒序列出用户会话(含消息数) */
  async list(userId: string, limit = 20): Promise<ConversationItem[]> {
    const conversations = await this.prisma.conversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      include: { _count: { select: { messages: true } } },
    })
    return conversations.map(c => ({
      ...this.toContract(c),
      message_count: c._count.messages,
    }))
  }

  /** 归属校验:所有按 ID 的读写都必须先过这里 */
  async belongsToUser(id: string, userId: string): Promise<boolean> {
    const count = await this.prisma.conversation.count({ where: { id, userId } })
    return count > 0
  }

  /** 首条消息入库时,用消息前 20 字替换默认标题 */
  async updateTitleIfDefault(id: string, firstMessage: string): Promise<void> {
    await this.prisma.conversation.updateMany({
      where: { id, title: '新对话' },
      data: { title: firstMessage.slice(0, 20) },
    })
  }

  /** 刷新会话活跃时间 */
  async touch(id: string): Promise<void> {
    await this.prisma.conversation.update({ where: { id }, data: { updatedAt: new Date() } })
  }

  /** 删除会话(消息经外键级联删除),返回是否删除成功 */
  async delete(id: string): Promise<boolean> {
    const result = await this.prisma.conversation.deleteMany({ where: { id } })
    return result.count > 0
  }

  private toContract(conversation: {
    id: string
    userId: string
    title: string | null
    createdAt: Date
    updatedAt: Date
  }): ConversationItem {
    return {
      id: conversation.id,
      user_id: conversation.userId,
      title: conversation.title,
      created_at: conversation.createdAt.toISOString(),
      updated_at: conversation.updatedAt.toISOString(),
    }
  }
}

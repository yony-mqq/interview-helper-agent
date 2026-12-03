import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { AccessModule } from './access/access.module'
import { ChatModule } from './chat/chat.module'
import { ConversationModule } from './conversation/conversation.module'
import { HealthController } from './health.controller'
import { KnowledgeModule } from './knowledge/knowledge.module'
import { PrismaModule } from './prisma/prisma.module'

@Module({
  imports: [
    // 兼容从仓库根目录或 apps/api-server 目录两种启动方式
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env', 'apps/api-server/.env'],
    }),
    PrismaModule,
    ChatModule,
    ConversationModule,
    KnowledgeModule,
    AccessModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

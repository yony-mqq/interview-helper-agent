import { Module } from '@nestjs/common'

import { ConversationModule } from '../conversation/conversation.module'
import { CacheService } from './cache.service'
import { CacheController, ChatController } from './chat.controller'
import { ChatService } from './chat.service'
import { MemoryService } from './memory.service'

@Module({
  imports: [ConversationModule],
  controllers: [ChatController, CacheController],
  providers: [ChatService, CacheService, MemoryService],
})
export class ChatModule {}

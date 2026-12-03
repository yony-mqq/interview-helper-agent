import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { PrismaPg } from '@prisma/adapter-pg'

import { PrismaClient } from '../generated/prisma/client'

/**
 * 全局唯一的 Prisma 客户端。
 * Prisma 7 通过 driver adapter(pg)连接 PostgreSQL,连接串走环境变量。
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name)

  constructor() {
    const connectionString = process.env.DATABASE_URL ?? ''
    const adapter = new PrismaPg({ connectionString })
    super({ adapter })
  }

  async onModuleInit() {
    await this.$connect()
    this.logger.log('Prisma connected to PostgreSQL')
  }

  async onModuleDestroy() {
    await this.$disconnect()
  }
}

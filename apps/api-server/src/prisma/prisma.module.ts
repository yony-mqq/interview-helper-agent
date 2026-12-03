import { Global, Module } from '@nestjs/common'

import { PrismaService } from './prisma.service'

/** 全局模块:数据访问统一走 PrismaService */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}

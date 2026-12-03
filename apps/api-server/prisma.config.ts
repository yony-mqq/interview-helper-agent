import 'dotenv/config'

import { defineConfig } from 'prisma/config'

/**
 * Prisma 7 配置:连接串从 schema 迁到这里。
 * PrismaClient 运行时通过 @prisma/adapter-pg 适配器连接(见 PrismaService)。
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
})

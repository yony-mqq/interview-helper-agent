import { Injectable } from '@nestjs/common'
import crypto from 'crypto'

import { PrismaService } from '../prisma/prisma.service'

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 天过期
const MAX_QUERY_LENGTH = 100 // 只缓存短问题
// 提示词/检索策略变更时递增版本号,旧缓存自动失效
const CACHE_KEY_VERSION = process.env.CACHE_KEY_VERSION ?? 'v3'
const ANSWER_POLICY_VERSION = 'v4'

function md5(text: string): string {
  return crypto.createHash('md5').update(text, 'utf-8').digest('hex')
}

/** 带版本盐的缓存键,避免策略升级后继续命中旧答案 */
function cacheKey(query: string): string {
  return md5(`${ANSWER_POLICY_VERSION}:${CACHE_KEY_VERSION}:${query.trim().toLowerCase()}`)
}

/**
 * 结果缓存服务
 * 高频面试问题生成后缓存,相同问题直接命中返回,避免重复调用 LLM。
 */
@Injectable()
export class CacheService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * 判断问题是否适合缓存:
   * - 长度不超过 100 字
   * - 不是追问类问题(不含"为什么""详细"等动态词)
   */
  isCacheable(query: string): boolean {
    const q = query.trim()
    if (q.length > MAX_QUERY_LENGTH) return false
    if (/为什么|怎么|如何|详细|具体|深入|接着|然后|那/.test(q)) return false
    return true
  }

  /** 查询缓存,未命中或过期返回 null */
  async getCachedResponse(query: string): Promise<string | null> {
    if (!this.isCacheable(query)) return null

    const hash = cacheKey(query)
    const cached = await this.prisma.responseCache.findUnique({ where: { queryHash: hash } })
    if (!cached) return null

    // 过期清理
    if (Date.now() - cached.createdAt.getTime() > CACHE_TTL_MS) {
      await this.prisma.responseCache.delete({ where: { queryHash: hash } })
      return null
    }

    await this.prisma.responseCache.update({ where: { queryHash: hash }, data: { hitCount: { increment: 1 } } })
    console.log(`[Cache] Hit for query: "${query.slice(0, 30)}..."`)
    return cached.response
  }

  /** 写入缓存(已存在则覆盖并累计命中数) */
  async setCachedResponse(query: string, response: string, model: string): Promise<void> {
    if (!this.isCacheable(query)) return

    const hash = cacheKey(query)
    await this.prisma.responseCache.upsert({
      where: { queryHash: hash },
      create: { queryHash: hash, query, response, model },
      update: { response, model, hitCount: { increment: 1 } },
    })
  }

  /** 清空全部缓存,返回删除条数 */
  async clearAllCache(): Promise<number> {
    const result = await this.prisma.responseCache.deleteMany()
    return result.count
  }
}

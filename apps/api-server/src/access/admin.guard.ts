import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common'
import crypto from 'crypto'
import type { Request } from 'express'

/** 时序安全的字符串比较,避免计时攻击 */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * 管理员守卫
 * 校验请求头 x-admin-token 与环境变量 ADMIN_TOKEN 是否一致。
 * 失败关闭:未配置 ADMIN_TOKEN 时,受保护接口一律拒绝,避免无锁裸奔。
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const adminToken = process.env.ADMIN_TOKEN
    if (!adminToken) {
      console.warn('[AdminGuard] ADMIN_TOKEN 未配置,管理接口已禁用')
      throw new UnauthorizedException('管理功能未启用')
    }

    const request = context.switchToHttp().getRequest<Request>()
    const provided = request.header('x-admin-token') ?? ''
    if (!provided || !safeEqual(provided, adminToken)) {
      throw new UnauthorizedException('管理员令牌无效')
    }
    return true
  }
}

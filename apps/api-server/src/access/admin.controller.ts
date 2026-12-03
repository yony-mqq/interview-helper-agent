import { Controller, Get, UseGuards } from '@nestjs/common'

import { AdminGuard } from './admin.guard'

@Controller('admin')
export class AdminController {
  /**
   * GET /api/admin/verify — 校验管理员令牌是否有效。
   * 前端隐藏入口(#/admin)输入令牌后调用,200 表示有效。
   */
  @UseGuards(AdminGuard)
  @Get('verify')
  verify() {
    return { valid: true }
  }
}

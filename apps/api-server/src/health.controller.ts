import { Controller, Get } from '@nestjs/common'

@Controller('health')
export class HealthController {
  /** 健康检查(无需认证),部署探活用 */
  @Get()
  check() {
    return { status: 'ok', timestamp: new Date().toISOString() }
  }
}

import { ValidationPipe } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'

import { AppModule } from './app.module'

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)

  // 统一 /api 前缀,与源项目接口路径保持一致
  app.setGlobalPrefix('api')
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }))
  app.enableCors()
  // 语音接口需要较大的 base64 音频载荷
  app.useBodyParser('json', { limit: '10mb' })

  const port = Number(process.env.API_PORT ?? 3001)
  await app.listen(port)
  console.log(`[api-server] running on http://localhost:${port}/api`)
}

void bootstrap()

import { IsOptional, IsString, MaxLength } from 'class-validator'

/** 聊天请求体:全局 ValidationPipe 校验,拒绝未声明字段(字段名与源项目契约一致) */
export class ChatDto {
  @IsString()
  @MaxLength(500, { message: '消息过长,最多 500 字' })
  message!: string

  @IsOptional()
  @IsString()
  user_id?: string

  @IsOptional()
  @IsString()
  conversation_id?: string
}

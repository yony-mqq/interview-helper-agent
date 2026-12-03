import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator'

/** GET /api/conversations 查询参数 */
export class ListConversationsQueryDto {
  @IsString()
  user_id!: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number
}

/** POST /api/conversations 请求体 */
export class CreateConversationDto {
  @IsString()
  user_id!: string

  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string
}

/** GET /api/conversations/:id/messages 查询参数 */
export class GetMessagesQueryDto {
  @IsString()
  user_id!: string
}

/** DELETE /api/conversations/:id 请求体 */
export class DeleteConversationDto {
  @IsString()
  user_id!: string
}

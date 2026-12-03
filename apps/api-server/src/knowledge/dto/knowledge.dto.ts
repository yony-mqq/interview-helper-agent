import { IsString, Matches, MaxLength } from 'class-validator'

/** 上传/更新知识库文档请求体(前端读取 .md 文本后以 JSON 提交) */
export class UpsertDocumentDto {
  @IsString()
  @Matches(/\.md$/i, { message: '仅支持 .md 文件' })
  @MaxLength(200)
  name!: string

  @IsString()
  @MaxLength(500_000, { message: '文档过大,单个文件不超过 500KB' })
  content!: string
}

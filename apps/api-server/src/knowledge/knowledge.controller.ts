import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common'

import { UpsertDocumentDto } from './dto/knowledge.dto'
import { KnowledgeService } from './knowledge.service'

/**
 * 知识库文档管理接口
 * 注意:访问控制接入前,这些接口不做鉴权,不要暴露到公网。
 */
@Controller('knowledge/documents')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  /** GET /api/knowledge/documents 文档列表 */
  @Get()
  async list() {
    const documents = await this.knowledgeService.list()
    return { documents }
  }

  /** POST /api/knowledge/documents 上传/更新文档(覆盖式) */
  @Post()
  async upsert(@Body() body: UpsertDocumentDto) {
    const result = await this.knowledgeService.upsert(body.name, body.content)
    return { document: result, changed: result.changed }
  }

  /** DELETE /api/knowledge/documents/:id 删除文档及其向量 */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    await this.knowledgeService.remove(id)
    return { success: true }
  }
}

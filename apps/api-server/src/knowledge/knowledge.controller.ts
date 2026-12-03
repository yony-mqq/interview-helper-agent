import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common'

import { AdminGuard } from '../access/admin.guard'
import { UpsertDocumentDto } from './dto/knowledge.dto'
import { KnowledgeService } from './knowledge.service'

/**
 * 知识库文档管理接口
 * 全部接口受 AdminGuard 保护(x-admin-token 头,令牌来自环境变量 ADMIN_TOKEN)。
 */
@UseGuards(AdminGuard)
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

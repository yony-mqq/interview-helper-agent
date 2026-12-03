/** 知识库文档元数据(后端契约,snake_case) */
export interface KnowledgeDocument {
  id: string
  name: string
  document_id: string
  chunk_count: number
  updated_at: string
}

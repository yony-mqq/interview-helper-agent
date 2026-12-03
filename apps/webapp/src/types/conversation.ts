/** 会话(与后端 API 契约一致,snake_case) */
export interface Conversation {
  id: string
  user_id: string
  title: string | null
  created_at: string
  updated_at: string
  message_count?: number
}

/** 持久化的消息(后端返回结构) */
export interface StoredMessage {
  id: number
  role: 'user' | 'assistant' | 'system'
  content: string
  created_at: string
}

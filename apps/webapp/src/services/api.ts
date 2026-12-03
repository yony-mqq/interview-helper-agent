import type { ChatStreamEvent } from '@aiflow/ai-engine'

import { API_BASE_URL } from '../config'
import type { Conversation, StoredMessage } from '../types/conversation'
import type { KnowledgeDocument } from '../types/knowledge'
import { getAdminToken } from '../utils/admin'

/** 管理员鉴权失败错误 */
export class UnauthorizedError extends Error {
  constructor(message = '管理员令牌无效') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

// ── 管理员鉴权 ────────────────────────────────────────────

/** 构造管理员请求头(令牌从 localStorage 读取) */
function adminHeaders(): Record<string, string> {
  const token = getAdminToken()
  return token ? { 'x-admin-token': token } : {}
}

/** 校验管理员令牌是否有效 */
export async function verifyAdminToken(token: string): Promise<boolean> {
  const res = await fetch(`${API_BASE_URL}/admin/verify`, {
    headers: { 'x-admin-token': token },
  })
  return res.ok
}

/** SSE 流式聊天客户端 */
export async function streamChat(
  input: { message: string; userId?: string; conversationId?: string | null },
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: input.message,
      user_id: input.userId,
      conversation_id: input.conversationId ?? undefined,
    }),
    signal,
  })

  if (!res.ok || !res.body) {
    throw new Error(`聊天请求失败: ${res.status}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data: ')) continue
      const payload = trimmed.slice('data: '.length)
      if (payload === '[DONE]') continue
      try {
        onEvent(JSON.parse(payload) as ChatStreamEvent)
      } catch {
        // 忽略无法解析的心跳/脏数据行
      }
    }
  }
}

/** 获取会话列表(按活跃倒序) */
export async function fetchConversations(userId: string): Promise<Conversation[]> {
  const res = await fetch(`${API_BASE_URL}/conversations?user_id=${encodeURIComponent(userId)}`)
  if (!res.ok) throw new Error(`获取会话列表失败: ${res.status}`)
  const data = (await res.json()) as { conversations?: Conversation[] }
  return data.conversations ?? []
}

/** 获取会话历史消息 */
export async function fetchMessages(conversationId: string, userId: string): Promise<StoredMessage[]> {
  const res = await fetch(
    `${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}/messages?user_id=${encodeURIComponent(userId)}`
  )
  if (!res.ok) throw new Error(`获取历史消息失败: ${res.status}`)
  const data = (await res.json()) as { messages?: StoredMessage[] }
  return data.messages ?? []
}

/** 删除会话 */
export async function deleteConversation(conversationId: string, userId: string): Promise<boolean> {
  const res = await fetch(`${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  })
  return res.ok
}

// ── 知识库文档管理 ────────────────────────────────────────

/** 获取知识库文档列表(需管理员令牌) */
export async function fetchKnowledgeDocuments(): Promise<KnowledgeDocument[]> {
  const res = await fetch(`${API_BASE_URL}/knowledge/documents`, { headers: adminHeaders() })
  if (res.status === 401) throw new UnauthorizedError()
  if (!res.ok) throw new Error(`获取知识库文档失败: ${res.status}`)
  const data = (await res.json()) as { documents?: KnowledgeDocument[] }
  return data.documents ?? []
}

/** 上传/更新文档(覆盖式,需管理员令牌),返回内容是否有变化 */
export async function uploadKnowledgeDocument(name: string, content: string): Promise<{ changed: boolean }> {
  const res = await fetch(`${API_BASE_URL}/knowledge/documents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...adminHeaders() },
    body: JSON.stringify({ name, content }),
  })
  if (res.status === 401) throw new UnauthorizedError()
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null
    throw new Error(body?.message ?? `上传失败: ${res.status}`)
  }
  const data = (await res.json()) as { changed?: boolean }
  return { changed: data.changed ?? true }
}

/** 删除文档及其向量(需管理员令牌) */
export async function deleteKnowledgeDocument(id: string): Promise<boolean> {
  const res = await fetch(`${API_BASE_URL}/knowledge/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  })
  if (res.status === 401) throw new UnauthorizedError()
  return res.ok
}

import { create } from 'zustand'

import { deleteConversation, fetchConversations, fetchMessages, streamChat } from '../services/api'
import type { Conversation } from '../types/conversation'
import { getUserId } from '../utils/user'

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  /** ReAct 思考过程展示文本(仅 assistant) */
  thought?: string
}

interface ChatState {
  conversations: Conversation[]
  currentConversationId: string | null
  messages: ChatMessage[]
  isLoading: boolean
  loadConversations: () => Promise<void>
  startNewConversation: () => void
  selectConversation: (id: string) => Promise<void>
  removeConversation: (id: string) => Promise<void>
  sendMessage: (text: string) => Promise<void>
}

let idCounter = 0
function nextId(): string {
  idCounter += 1
  return `msg-${idCounter}-${Date.now()}`
}

/**
 * 聊天全局状态。
 * 会话采用"懒创建":点"新对话"只清屏,首条消息发出时由服务端创建会话并截取标题,
 * 随后刷新列表拿到新会话 ID 完成关联。
 */
export const useChatStore = create<ChatState>()((set, get) => ({
  conversations: [],
  currentConversationId: null,
  messages: [],
  isLoading: false,

  async loadConversations() {
    try {
      const conversations = await fetchConversations(getUserId())
      set({ conversations })
    } catch (error) {
      console.error('[chatStore] load conversations error:', error)
    }
  },

  startNewConversation() {
    if (get().isLoading) return
    set({ currentConversationId: null, messages: [] })
  },

  async selectConversation(id: string) {
    if (get().isLoading || id === get().currentConversationId) return
    set({ currentConversationId: id, messages: [], isLoading: true })
    try {
      const stored = await fetchMessages(id, getUserId())
      set({
        messages: stored.map(m => ({
          id: `db-${m.id}`,
          role: m.role as 'user' | 'assistant',
          content: m.content,
        })),
      })
    } catch (error) {
      console.error('[chatStore] load messages error:', error)
    } finally {
      set({ isLoading: false })
    }
  },

  async removeConversation(id: string) {
    const success = await deleteConversation(id, getUserId())
    if (!success) return
    set(state => ({
      conversations: state.conversations.filter(c => c.id !== id),
      ...(state.currentConversationId === id ? { currentConversationId: null, messages: [] } : {}),
    }))
  },

  async sendMessage(text: string) {
    const question = text.trim()
    if (!question || get().isLoading) return

    const userId = getUserId()
    const conversationId = get().currentConversationId

    const assistantId = nextId()
    set(state => ({
      isLoading: true,
      messages: [...state.messages, { id: nextId(), role: 'user', content: question }, { id: assistantId, role: 'assistant', content: '' }],
    }))

    const merge = (updater: (msg: ChatMessage) => ChatMessage) => {
      set(state => ({
        messages: state.messages.map(m => (m.id === assistantId ? updater(m) : m)),
      }))
    }

    try {
      await streamChat({ message: question, userId, conversationId }, event => {
        switch (event.type) {
          case 'thought':
            merge(m => ({ ...m, thought: event.content }))
            break
          case 'content':
            merge(m => ({ ...m, content: m.content + event.content }))
            break
          case 'error':
            merge(m => ({ ...m, content: m.content || `[出错] ${event.message}` }))
            break
          default:
            break
        }
      })
      // 首条消息由服务端创建会话,刷新列表并关联最新会话
      await get().loadConversations()
      if (!conversationId) {
        const latest = get().conversations[0]
        if (latest) set({ currentConversationId: latest.id })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '网络异常,请重试'
      merge(m => ({ ...m, content: m.content || `[出错] ${message}` }))
    } finally {
      set({ isLoading: false })
    }
  },
}))

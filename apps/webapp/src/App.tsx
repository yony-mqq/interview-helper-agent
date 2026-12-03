import { useEffect, useState } from 'react'

import { ChatPanel } from './components/ChatPanel'
import { ConversationList } from './components/ConversationList'
import { KnowledgePanel } from './components/KnowledgePanel'
import { useChatStore } from './stores/chatStore'

type ViewMode = 'chat' | 'knowledge'

/**
 * 应用入口:左侧会话列表 + 右侧主区域(面试对话 / 知识库管理)。
 * 简历页、数字人、登录门后续阶段迁入。
 */
export default function App() {
  const [view, setView] = useState<ViewMode>('chat')
  const { conversations, currentConversationId, loadConversations, startNewConversation, selectConversation, removeConversation } =
    useChatStore()

  useEffect(() => {
    void loadConversations()
  }, [loadConversations])

  return (
    <div className="flex h-screen bg-slate-50">
      <ConversationList
        conversations={conversations}
        currentId={currentConversationId}
        onSelect={id => {
          void selectConversation(id)
          setView('chat')
        }}
        onCreate={() => {
          startNewConversation()
          setView('chat')
        }}
        onDelete={id => void removeConversation(id)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
          <h1 className="text-lg font-semibold text-slate-800">面试 Agent 助手</h1>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView('chat')}
              className={`rounded-md px-3 py-1.5 text-sm ${
                view === 'chat' ? 'bg-white font-medium text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              💬 面试对话
            </button>
            <button
              type="button"
              onClick={() => setView('knowledge')}
              className={`rounded-md px-3 py-1.5 text-sm ${
                view === 'knowledge' ? 'bg-white font-medium text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              📚 知识库管理
            </button>
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-hidden p-4">
          {view === 'chat' ? <ChatPanel /> : <KnowledgePanel />}
        </main>
      </div>
    </div>
  )
}

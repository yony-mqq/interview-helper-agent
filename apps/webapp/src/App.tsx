import { useEffect, useState } from 'react'

import { AdminLogin } from './components/AdminLogin'
import { ChatPanel } from './components/ChatPanel'
import { ConversationList } from './components/ConversationList'
import { KnowledgePanel } from './components/KnowledgePanel'
import { useAdminStore } from './stores/adminStore'
import { useChatStore } from './stores/chatStore'

type ViewMode = 'chat' | 'knowledge'

/**
 * 应用入口:左侧会话列表 + 右侧主区域。
 * 知识库管理为管理员功能:默认隐藏,通过 #/admin 入口验证令牌后可见。
 */
export default function App() {
  const [view, setView] = useState<ViewMode>('chat')
  const [adminLoginOpen, setAdminLoginOpen] = useState(false)
  const { isAdmin, init, logout } = useAdminStore()
  const { conversations, currentConversationId, loadConversations, startNewConversation, selectConversation, removeConversation } =
    useChatStore()

  useEffect(() => {
    void init()
    void loadConversations()
  }, [init, loadConversations])

  // 隐藏管理入口:访问 #/admin 时打开验证界面,并立即从地址栏移除入口痕迹
  useEffect(() => {
    if (window.location.hash === '#/admin') {
      setAdminLoginOpen(true)
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }, [])

  // 已有有效令牌(本地存储验证通过)时,直接进入知识库视图
  useEffect(() => {
    if (isAdmin && adminLoginOpen) {
      setAdminLoginOpen(false)
      setView('knowledge')
    }
  }, [isAdmin, adminLoginOpen])

  // 退出管理模式后回到聊天视图
  useEffect(() => {
    if (!isAdmin && view === 'knowledge') {
      setView('chat')
    }
  }, [isAdmin, view])

  if (adminLoginOpen && !isAdmin) {
    return (
      <div className="flex h-screen bg-slate-50">
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center border-b border-slate-200 bg-white px-6 py-3">
            <h1 className="text-lg font-semibold text-slate-800">面试 Agent 助手</h1>
          </header>
          <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-hidden p-4">
            <AdminLogin onSuccess={() => setView('knowledge')} onCancel={() => setAdminLoginOpen(false)} />
          </main>
        </div>
      </div>
    )
  }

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
          <div className="flex items-center gap-2">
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
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setView('knowledge')}
                  className={`rounded-md px-3 py-1.5 text-sm ${
                    view === 'knowledge' ? 'bg-white font-medium text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  📚 知识库管理
                </button>
              )}
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={logout}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500 hover:border-red-300 hover:text-red-500"
              >
                退出管理
              </button>
            )}
          </div>
        </header>
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-hidden p-4">
          {view === 'knowledge' && isAdmin ? <KnowledgePanel /> : <ChatPanel />}
        </main>
      </div>
    </div>
  )
}

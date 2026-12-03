import type { Conversation } from '../types/conversation'

interface ConversationListProps {
  conversations: Conversation[]
  currentId: string | null
  onSelect: (id: string) => void
  onCreate: () => void
  onDelete: (id: string) => void
}

/** 格式化会话活跃时间:今天显示时分,否则显示月日 */
function formatTime(isoString: string): string {
  const date = new Date(isoString)
  const now = new Date()
  const sameDay = date.toDateString() === now.toDateString()
  return sameDay
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

/**
 * 左侧会话列表:新对话、切换会话、删除会话。
 * 后续阶段会用源项目完整组件(含确认弹窗等)替换此骨架。
 */
export function ConversationList({ conversations, currentId, onSelect, onCreate, onDelete }: ConversationListProps) {
  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="p-3">
        <button
          type="button"
          onClick={onCreate}
          className="w-full rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 hover:border-blue-500 hover:text-blue-600"
        >
          + 新对话
        </button>
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {conversations.length === 0 && <p className="pt-8 text-center text-xs text-slate-400">暂无会话,发送消息自动创建</p>}
        {conversations.map(conversation => {
          const selected = conversation.id === currentId
          return (
            <div
              key={conversation.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(conversation.id)}
              onKeyDown={event => {
                if (event.key === 'Enter') onSelect(conversation.id)
              }}
              className={`group flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                selected ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate">{conversation.title ?? '新对话'}</p>
                <p className="text-xs text-slate-400">
                  {conversation.message_count ?? 0} 条 · {formatTime(conversation.updated_at)}
                </p>
              </div>
              <button
                type="button"
                aria-label="删除会话"
                onClick={event => {
                  event.stopPropagation()
                  onDelete(conversation.id)
                }}
                className="hidden shrink-0 rounded px-1 text-xs text-slate-400 hover:text-red-500 group-hover:block"
              >
                删除
              </button>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

import { useEffect, useRef, useState } from 'react'

import { useChatStore } from '../stores/chatStore'

/**
 * 聊天面板骨架:消息列表 + 输入框。
 * 后续阶段将用源项目迁移的 MessageBubble / ChatInput / 思考过程组件替换。
 */
export function ChatPanel() {
  const { messages, isLoading, sendMessage } = useChatStore()
  const [input, setInput] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSubmit = () => {
    if (!input.trim() || isLoading) return
    void sendMessage(input)
    setInput('')
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && <p className="pt-16 text-center text-sm text-slate-400">向面试官助手提问,基于知识库实时检索回答</p>}
        {messages.map(msg => (
          <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={
                msg.role === 'user'
                  ? 'max-w-[80%] rounded-lg bg-blue-600 px-3 py-2 text-sm text-white'
                  : 'max-w-[80%] whitespace-pre-wrap rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-800'
              }
            >
              {msg.role === 'assistant' && msg.thought && <p className="mb-1 text-xs text-slate-400">💭 {msg.thought}</p>}
              {msg.content || (msg.role === 'assistant' && isLoading ? '…' : '')}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <div className="flex gap-2 border-t border-slate-200 p-3">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              handleSubmit()
            }
          }}
          placeholder="输入面试问题,回车发送"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        <button
          type="button"
          onClick={handleSubmit}
          disabled={isLoading || !input.trim()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          发送
        </button>
      </div>
    </div>
  )
}

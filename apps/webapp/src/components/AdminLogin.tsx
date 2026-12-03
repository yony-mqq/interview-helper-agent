import { useState } from 'react'

import { useAdminStore } from '../stores/adminStore'

interface AdminLoginProps {
  onSuccess: () => void
  onCancel: () => void
}

/**
 * 管理员令牌验证界面(隐藏入口 #/admin 触发)。
 * 令牌由服务端环境变量 ADMIN_TOKEN 配置。
 */
export function AdminLogin({ onSuccess, onCancel }: AdminLoginProps) {
  const login = useAdminStore(state => state.login)
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleSubmit = async () => {
    if (!token.trim() || busy) return
    setBusy(true)
    setError(null)
    const valid = await login(token)
    setBusy(false)
    if (valid) {
      onSuccess()
    } else {
      setError('令牌无效,请检查后重试')
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center">
      <div className="w-80 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-800">管理员验证</h2>
        <p className="mt-1 text-xs text-slate-400">知识库管理仅限本人使用,请输入管理令牌</p>
        <input
          type="password"
          value={token}
          onChange={event => setToken(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') void handleSubmit()
          }}
          placeholder="输入管理令牌"
          autoFocus
          className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
        />
        {error && <p className="mt-2 text-xs text-red-500">{error}</p>}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={busy || !token.trim()}
            className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            {busy ? '验证中…' : '验证'}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-500 hover:bg-slate-50"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  )
}

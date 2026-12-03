import { useEffect, useRef } from 'react'

import { useKnowledgeStore } from '../stores/knowledgeStore'

/** 格式化更新时间 */
function formatTime(isoString: string): string {
  return new Date(isoString).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * 知识库管理面板:查看文档列表、上传/更新 .md 简历文档、删除文档。
 * 上传同名文件覆盖旧版本;内容无变化时自动跳过。
 */
export function KnowledgePanel() {
  const { documents, isLoading, uploading, message, loadDocuments, uploadFiles, removeDocument, clearMessage } = useKnowledgeStore()
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  const isBusy = isLoading || uploading.length > 0

  return (
    <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">简历知识库({documents.length} 篇)</h2>
          <p className="mt-0.5 text-xs text-slate-400">上传同名文件覆盖旧版本,内容无变化时自动跳过</p>
        </div>
        <label className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700">
          {uploading.length > 0 ? `上传中 ${uploading.length} 个…` : '上传 .md 文档'}
          <input
            ref={fileInputRef}
            type="file"
            accept=".md"
            multiple
            className="hidden"
            disabled={isBusy}
            onChange={event => {
              const files = Array.from(event.target.files ?? [])
              void uploadFiles(files)
              event.target.value = ''
            }}
          />
        </label>
      </div>

      {message && (
        <div
          className={`mx-4 mt-3 flex items-center justify-between rounded-lg px-3 py-2 text-xs ${
            message.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'
          }`}
        >
          <span>{message.text}</span>
          <button type="button" onClick={clearMessage} className="ml-2 shrink-0 hover:opacity-70">
            ✕
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4">
        {uploading.length > 0 && <p className="mb-2 text-xs text-blue-600">正在切分并向量化: {uploading.join('、')}</p>}
        {!isLoading && documents.length === 0 && (
          <p className="pt-16 text-center text-sm text-slate-400">知识库为空,上传简历 Markdown 文档开始构建</p>
        )}
        <ul className="divide-y divide-slate-100">
          {documents.map(doc => (
            <li key={doc.id} className="flex items-center gap-3 py-3">
              <span className="text-lg">📄</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">{doc.name}</p>
                <p className="text-xs text-slate-400">
                  {doc.chunk_count} 个文本块 · 更新于 {formatTime(doc.updated_at)}
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (window.confirm(`确认删除「${doc.name}」?将同时删除其向量数据。`)) {
                    void removeDocument(doc.id)
                  }
                }}
                className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500 hover:border-red-300 hover:text-red-500 disabled:opacity-50"
              >
                删除
              </button>
            </li>
          ))}
        </ul>
        {isLoading && <p className="pt-8 text-center text-xs text-slate-400">加载中…</p>}
      </div>
    </div>
  )
}

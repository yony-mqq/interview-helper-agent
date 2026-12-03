import { create } from 'zustand'

import { deleteKnowledgeDocument, fetchKnowledgeDocuments, UnauthorizedError, uploadKnowledgeDocument } from '../services/api'
import type { KnowledgeDocument } from '../types/knowledge'
import { useAdminStore } from './adminStore'

const MAX_FILE_SIZE = 500 * 1024 // 500KB,与后端限制一致

interface FeedbackMessage {
  type: 'success' | 'error'
  text: string
}

interface KnowledgeState {
  documents: KnowledgeDocument[]
  isLoading: boolean
  /** 正在上传中的文件名列表 */
  uploading: string[]
  message: FeedbackMessage | null
  loadDocuments: () => Promise<void>
  uploadFiles: (files: File[]) => Promise<void>
  removeDocument: (id: string) => Promise<void>
  clearMessage: () => void
}

/** 鉴权失效统一处理:提示 + 退出管理模式 */
function handleUnauthorized(set: (partial: Partial<KnowledgeState>) => void): void {
  useAdminStore.getState().logout()
  set({ message: { type: 'error', text: '管理员令牌无效,请通过 #/admin 重新验证' } })
}

/** 知识库文档管理状态 */
export const useKnowledgeStore = create<KnowledgeState>()((set, get) => ({
  documents: [],
  isLoading: false,
  uploading: [],
  message: null,

  async loadDocuments() {
    set({ isLoading: true })
    try {
      const documents = await fetchKnowledgeDocuments()
      set({ documents })
    } catch (error) {
      console.error('[knowledgeStore] load error:', error)
      if (error instanceof UnauthorizedError) {
        handleUnauthorized(set)
      } else {
        set({ message: { type: 'error', text: '加载文档列表失败' } })
      }
    } finally {
      set({ isLoading: false })
    }
  },

  async uploadFiles(files: File[]) {
    if (files.length === 0 || get().uploading.length > 0) return

    const mdFiles = files.filter(f => f.name.toLowerCase().endsWith('.md'))
    if (mdFiles.length === 0) {
      set({ message: { type: 'error', text: '请选择 .md 文件' } })
      return
    }

    set({ uploading: mdFiles.map(f => f.name), message: null })

    let updated = 0
    let unchanged = 0
    const errors: string[] = []

    // 顺序上传,避免并发向量化压力
    for (const file of mdFiles) {
      try {
        if (file.size > MAX_FILE_SIZE) {
          errors.push(`${file.name}(超过 500KB)`)
          continue
        }
        const content = await file.text()
        const result = await uploadKnowledgeDocument(file.name, content)
        if (result.changed) {
          updated++
        } else {
          unchanged++
        }
      } catch (error) {
        console.error(`[knowledgeStore] upload ${file.name} error:`, error)
        if (error instanceof UnauthorizedError) {
          set({ uploading: [] })
          handleUnauthorized(set)
          return
        }
        errors.push(`${file.name}(${error instanceof Error ? error.message : '失败'})`)
      }
    }

    await get().loadDocuments()

    const parts: string[] = []
    if (updated > 0) parts.push(`更新 ${updated} 个`)
    if (unchanged > 0) parts.push(`${unchanged} 个无变化跳过`)
    if (errors.length > 0) parts.push(`失败 ${errors.length} 个: ${errors.join('、')}`)
    set({
      uploading: [],
      message: {
        type: errors.length > 0 ? 'error' : 'success',
        text: parts.length > 0 ? `上传完成: ${parts.join(', ')}` : '没有可上传的文件',
      },
    })
  },

  async removeDocument(id: string) {
    const target = get().documents.find(d => d.id === id)
    if (!target) return

    let success = false
    try {
      success = await deleteKnowledgeDocument(id)
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        handleUnauthorized(set)
        return
      }
    }
    if (success) {
      set(state => ({
        documents: state.documents.filter(d => d.id !== id),
        message: { type: 'success', text: `已删除 ${target.name}` },
      }))
    } else {
      set({ message: { type: 'error', text: `删除 ${target.name} 失败` } })
    }
  },

  clearMessage() {
    set({ message: null })
  },
}))

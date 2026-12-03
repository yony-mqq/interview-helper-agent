import { create } from 'zustand'

import { verifyAdminToken } from '../services/api'
import { clearAdminToken, getAdminToken, setAdminToken } from '../utils/admin'

interface AdminState {
  /** 当前是否处于管理员模式(令牌已验证) */
  isAdmin: boolean
  /** 应用启动时验证本地已存令牌的结果加载 */
  isInitializing: boolean
  /** 启动时校验本地令牌 */
  init: () => Promise<void>
  /** 输入令牌登录管理模式 */
  login: (token: string) => Promise<boolean>
  /** 退出管理模式 */
  logout: () => void
}

/**
 * 管理员状态
 * 令牌只存 localStorage,进入页面时先向后端验证有效性。
 */
export const useAdminStore = create<AdminState>()(set => ({
  isAdmin: false,
  isInitializing: true,

  async init() {
    const token = getAdminToken()
    if (!token) {
      set({ isInitializing: false, isAdmin: false })
      return
    }
    try {
      const valid = await verifyAdminToken(token)
      set({ isAdmin: valid, isInitializing: false })
      if (!valid) clearAdminToken()
    } catch {
      set({ isAdmin: false, isInitializing: false })
    }
  },

  async login(token: string) {
    try {
      const valid = await verifyAdminToken(token.trim())
      if (valid) {
        setAdminToken(token.trim())
        set({ isAdmin: true })
      }
      return valid
    } catch {
      return false
    }
  },

  logout() {
    clearAdminToken()
    set({ isAdmin: false })
  },
}))

const ADMIN_TOKEN_KEY = 'interview_admin_token'

/** 读取本地保存的管理员令牌 */
export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY)
}

/** 保存管理员令牌 */
export function setAdminToken(token: string): void {
  localStorage.setItem(ADMIN_TOKEN_KEY, token)
}

/** 清除管理员令牌(退出管理模式) */
export function clearAdminToken(): void {
  localStorage.removeItem(ADMIN_TOKEN_KEY)
}

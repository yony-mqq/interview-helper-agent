const USER_ID_KEY = 'interview_user_id'

/** 获取本地稳定的用户标识(与源项目一致,基于 localStorage) */
export function getUserId(): string {
  let userId = localStorage.getItem(USER_ID_KEY)
  if (!userId) {
    userId = crypto.randomUUID()
    localStorage.setItem(USER_ID_KEY, userId)
  }
  return userId
}

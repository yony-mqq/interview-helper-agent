/** API 根地址:生产环境可通过 VITE_API_BASE_URL 注入,默认走同源 /api */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

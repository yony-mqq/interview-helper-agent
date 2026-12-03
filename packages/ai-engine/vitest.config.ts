import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 只跑源码目录的测试,排除 dist 编译产物
    include: ['src/**/*.test.ts'],
  },
})

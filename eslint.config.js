const eslint = require('@eslint/js')
const eslintPrettier = require('eslint-plugin-prettier')
const reactHooks = require('eslint-plugin-react-hooks')
const reactRefresh = require('eslint-plugin-react-refresh')
const importSort = require('eslint-plugin-simple-import-sort')
const globals = require('globals')
const tseslint = require('typescript-eslint')

// 忽略构建产物、JavaScript 文件以及工具自动生成的声明文件。
const ignores = [
  '**/dist/**',
  'build',
  '**/*.js',
  '**/*.mjs',
  'eslint.config.js',
  'commitlint.config.js',
  '**/.next/**',
  '**/out/**',
  '**/build/**',
  '**/next-env.d.ts',
  // Prisma 自动生成的客户端代码(不入库、由 prisma generate 产出),不应被 lint/格式化
  '**/generated/**',
]

// Workflow 前端自定义配置：根据该应用的技术栈，启用浏览器全局变量、React Hooks 和组件热更新检查。
// 不同项目或应用可按需调整 files、全局变量、插件和规则。
const workflowConfig = {
  files: ['apps/workflow/**/*.{ts,tsx}'],
  languageOptions: {
    ecmaVersion: 2020,
    globals: globals.browser,
  },
  plugins: {
    'react-hooks': reactHooks,
    'react-refresh': reactRefresh,
  },
  rules: {
    ...reactHooks.configs.recommended.rules,
    // 仅允许组件文件导出组件，常量导出不受限制。
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    'react-hooks/incompatible-library': ['warn', { libraryName: 'react' }],
    'react-hooks/static-components': ['warn', { libraryName: 'react' }],
    // 允许使用 console.log 等方法进行开发调试。
    'no-console': 'off',
  },
}

// API 服务端自定义配置：根据该应用的运行环境和测试方式，提供 Node.js、Jest 全局变量及 TypeScript 解析器。
// 不同项目或应用可独立调整，不影响其他应用的 ESLint 规则。
const apiServerConfig = {
  files: ['apps/api-server/**/*.ts'],
  languageOptions: {
    globals: {
      ...globals.node,
      ...globals.jest,
    },
    parser: tseslint.parser,
  },
  rules: {
    // 服务端不强制显式返回值、模块边界类型和 any 类型限制。
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/interface-name-prefix': 'off',
    '@typescript-eslint/no-explicit-any': 'off',
    'no-console': 'off',
  },
}

// Monorepo 共享包通用配置：packages 目录下的所有子包都需要遵守。
// 统一使用 Node.js 全局变量并允许 console，保证各共享包的代码规范一致。
const packagesConfig = {
  files: ['packages/**/*.{ts,tsx}'],
  languageOptions: {
    globals: globals.node,
  },
  rules: {
    'no-console': 'off',
  },
}

module.exports = tseslint.config(
  {
    ignores,
  },
  {
    // 所有受检查文件共享 ESLint 和 TypeScript 的推荐规则。
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended],
    plugins: {
      prettier: eslintPrettier,
      'simple-import-sort': importSort,
    },
    rules: {
      // 将 Prettier 格式问题作为 ESLint 错误报告，并统一 import 排序。
      'prettier/prettier': 'error',
      'simple-import-sort/imports': 'error',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
  workflowConfig,
  apiServerConfig,
  packagesConfig
)

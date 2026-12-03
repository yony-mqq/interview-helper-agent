# 前端开发规则

修改 React、Next.js、浏览器或前端构建代码前阅读本文件。

## 技术栈与结构

- 先查看应用 `package.json`、现有源码和配置，以实际 React、路由、状态管理、样式和请求方案为准。
- 不因为通用偏好擅自引入 Tailwind CSS、Zustand、Ant Design、Axios 等依赖。
- 沿用应用现有目录；没有约定时，再按 components、pages、services、stores、types、utils 等职责组织。
- 组件文件使用 PascalCase，工具和普通模块使用 camelCase；已有其他一致约定时优先保持一致。

## React 与 TypeScript

- 新组件使用函数组件和 Hooks，不新增类组件。
- Props 使用明确的 `type` 或 `interface` 描述，避免 `React.FC` 和不必要的宽泛类型。
- 遵守 Hooks 调用顺序；渲染阶段保持纯净，副作用放在事件处理器或合适的 Effect 中。
- 不滥用 Effect 同步本可在渲染中计算的状态，避免重复状态和无效请求。
- 优先组件内状态，只有确实跨组件共享时才提升到应用状态。
- 拆分组件以职责清晰为标准，不机械限制函数行数或拆出只使用一次的抽象。

## Next.js 与工作流编辑器

- 使用 App Router 时明确 Server Component、Client Component、Route Handler 和 Server Action 边界。
- Prisma、JWT 密钥、SMTP 密码、服务账号和 Node.js 专用模块只能留在服务端，不得通过共享模块间接进入客户端 bundle。
- 仅需要交互的组件添加 `'use client'`，不要为了让整棵组件树使用 Hooks 而上移客户端边界。
- Route Handler 与 NestJS API 采用一致的认证、输入校验、错误码和数据契约，不让前端猜测响应结构。
- 工作流画布节点和边必须与工作流定义保持同一数据源；拖拽、连接和配置修改后同步校验，不维护多份可漂移状态。
- 节点 ID、边 ID、sourceHandle 和插件完整节点类型是持久化契约，重命名时同时考虑旧工作流兼容和迁移。

## 浏览器与安全

- 用户输入和远程内容默认不可信，不直接使用 `dangerouslySetInnerHTML` 渲染未消毒内容。
- 不在浏览器源码、source map 或客户端环境变量中暴露服务端密钥。
- 不在 localStorage 保存密码和高敏感 Token；认证方案优先使用安全的 httpOnly cookie，并遵循现有架构。
- 请求必须处理加载、失败和取消场景，不静默失败，不重复提交敏感操作。
- 动态 URL、重定向和文件上传需要校验目标、类型和权限。

## UI 与验证

- 保持现有设计系统、样式方案和可访问性约定，不随意写内联样式替代统一方案。
- 交互控件支持键盘操作，表单有关联标签，图片提供合适替代文本。
- 修改交互后运行相关测试、类型检查和构建；条件具备时进行浏览器验证。
- 公共组件已有 Storybook 或文档示例时同步更新；没有相应设施时不擅自引入整套新工具。

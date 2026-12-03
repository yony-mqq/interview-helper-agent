# interview-agent Agent Guide

## 项目说明

interview-agent 是基于 pnpm workspace 的 monorepo。根目录统一管理工程化工具和开发规范，子包只维护自身业务代码、依赖和脚本。

- `apps/`：可独立运行和部署的应用。
- `packages/`：跨应用复用的共享包。
- `docker/`：容器相关配置。
- `.changeset/`：子包版本和发布记录。
- `ENGINEERING.md`：工程化配置与模板复用说明。
- `Specs/`：目标架构、核心领域契约和需求 Spec；实现状态以代码为准。

修改代码前先阅读相关子包的 `package.json` 和现有源码，以实际技术栈和目录结构为准，不假设应用一定使用某个框架或库。

目标系统可以包含 Next.js 前端、NestJS 服务、AI 工作流引擎、知识库和插件系统。上述能力尚未在对应目录出现时，不伪造实现；参考架构只用于约束新代码的边界。

## 环境与依赖

- 使用 Node.js 20 或更高版本，包管理器固定为 pnpm 9.15.9。
- 安装工作区依赖统一使用 pnpm，不要混用 npm、yarn 生成其他锁文件。
- 共享开发工具安装在根目录 `devDependencies`；子包专有依赖安装在对应子包。
- 修改依赖后同步更新 `pnpm-lock.yaml`，不要直接编辑锁文件。
- 不擅自引入新依赖。确有必要时，先说明用途、体积、维护状态和替代方案。
- 根目录 Hooks 中的 `npm run` 仅用于执行已有脚本，不改变项目使用 pnpm 管理依赖的约定。

## 常用命令

- `pnpm install`：安装依赖并初始化 Husky。
- `pnpm lint`：执行完整 ESLint 检查。
- `pnpm lint:staged`：检查并格式化暂存文件。
- `pnpm spellcheck`：执行完整拼写检查。
- `pnpm typecheck`：递归执行子包已有的类型检查脚本。
- `pnpm test`：递归执行子包已有的测试脚本。
- `pnpm build`：递归执行子包已有的构建脚本。
- `pnpm commit`：通过交互式工具创建规范提交。
- `pnpm changeset`：记录子包版本变更。

递归脚本使用 `--if-present`，子包没有对应脚本时会跳过，这不代表该子包已经完成相应验证。

## 修改约定

- 优先进行满足需求的最小修改，不做无关重构、格式化或依赖升级。
- 应用专有代码放在对应 `apps/` 子包；确有复用价值的代码才放入 `packages/`。
- 子包名称使用 `@aiflow/<name>`，内部依赖声明使用 `workspace:*`。
- TypeScript 配置继承 `tsconfig.base.json`，保持严格模式和现有模块解析方式。
- 遵循现有目录和命名风格，不为新子包强行套用其他应用的目录结构。
- 优先简单、直接、可读性高的实现，不编写难以理解的“聪明”代码。
- 新增或修改非显然逻辑时使用简洁中文注释，不为显而易见的代码机械添加注释。
- 避免使用 `any`、非空断言和类型断言绕过类型检查；确有必要时限制范围并说明原因。
- 项目允许 `console.log` 调试，但提交前检查并清理无意义的调试输出。
- 不通过批量禁用 ESLint、TypeScript 或 CSpell 规则掩盖问题。
- 新的项目术语可加入 `.cspell/custom-words.txt`，真实拼写错误必须修正。
- 需求不明确且不同理解会显著影响实现时先提问；可从代码和配置确认的信息不要反复询问。

## 按需加载规则

根目录不包含子目录级 `AGENTS.md`。执行对应任务前，主动读取以下规则并遵守：

- 修改 React、Next.js、浏览器或前端构建代码：`.agents/rules/frontend.md`。
- 修改 API、Node.js 服务端、数据库或鉴权代码：`.agents/rules/backend.md`。
- 修改 Prisma schema、迁移、数据库连接或数据一致性逻辑：`.agents/rules/database.md`。
- 修改工作流定义、执行器、LLM、Ollama、Embedding、Retriever 或 Qdrant：`.agents/rules/ai-engine.md`。
- 修改插件协议、加载器、沙箱、权限、插件市场或具体插件：`.agents/rules/plugin-system.md`。
- 新增、修改或修复测试：`.agents/rules/testing.md`。
- 新增、删除或升级依赖，修改 Node.js/pnpm 版本：`.agents/rules/dependency-upgrades.md`。
- 修改版本号、Changesets、发布配置或执行发布：`.agents/rules/release.md`。
- 开始新需求、调整跨模块契约或验收标准：`.agents/rules/spec-driven-development.md`。

同时涉及多个任务时加载多份规则。规则与现有代码冲突时先指出冲突，不静默扩大修改范围。

## Spec 约束

- 新需求先读 `Specs/README.md` 和相关领域 Spec，再确定实现范围与验收标准。
- 小型局部修复可以直接修改，但跨模块、新公共 API、新节点、新插件权限和数据模型变化必须先更新或补充 Spec。
- Spec 描述目标行为，代码描述当前实现；发现两者不一致时明确指出，不把目标功能描述成已完成。
- 实现完成后同步更新受影响的 Spec、验收结果和必要文档，避免只改代码不改契约。

## 验证要求

- 修改源码后，优先运行受影响子包的 lint、类型检查、测试和构建。
- 修改根工程化配置、共享包或多个子包后，运行根目录相关完整检查。
- 修复 Bug 时优先增加能复现问题的回归测试；没有测试设施时说明原因和替代验证。
- 不以“文件已保存”或“命令已启动”作为验证成功的依据。
- 不隐瞒失败、跳过或未执行的检查；无法验证时明确说明原因。
- 项目中没有任何 ESLint 可匹配文件时，`pnpm lint` 可能报告所有文件被忽略，此时不能声称 lint 已通过。

## Git 与提交

- 提交信息遵循 Conventional Commits，scope 使用实际子包名称或配置中允许的公共 scope。
- 推荐使用 `pnpm commit`，提交前确保 `pre-commit` 和 `commit-msg` 均通过。
- 不默认使用 `--no-verify` 绕过检查，不擅自提交、推送、重置或覆盖用户修改。
- 修改需要发布的共享包行为时，按 `.agents/rules/release.md` 判断是否需要 Changeset。
- 未经用户明确要求，不执行 npm 发布或远程 Git 推送。

## 安全红线

- 不硬编码或提交 API Key、密码、Token、私钥及真实连接信息，不读取或输出无关环境变量。
- 不提交 `.env`、依赖目录、构建产物和本地缓存；示例环境变量放在 `.env.example`。
- 所有外部输入都不可信，按应用边界完成校验、转义、认证和授权。
- 不静默吞掉异常，不在日志、提交信息或回复中泄露敏感数据。
- 不执行破坏性 Git、数据库或文件系统操作，除非用户明确要求且影响范围清楚。

## 输出偏好

- 代码块标注语言类型，说明和代码注释使用中文。
- 优先展示可运行、可验证的完整实现，避免省略关键上下文。
- 汇报结果时列出实际修改和验证结果，区分“已验证”和“建议后续验证”。

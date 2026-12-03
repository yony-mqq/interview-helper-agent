# Monorepo 工程化规范与模板复用指南

本文档记录当前项目已经配置的工程化能力，并说明如何将这套配置沉淀为团队统一的 Monorepo 模板。

## 1. 工程化目标

这套配置主要解决以下问题：

- **代码质量统一**：使用 ESLint 检查代码问题，使用 TypeScript 规则约束 TypeScript 代码。
- **代码格式统一**：使用 EditorConfig 和 Prettier 消除编辑器、操作系统及个人习惯带来的格式差异。
- **拼写质量统一**：使用 CSpell 检查源码中的英文拼写，并通过自定义词典管理项目术语。
- **提交过程自动化**：使用 Husky 和 lint-staged，在提交前只处理本次暂存的文件。
- **提交信息规范化**：使用 Commitizen、cz-git 和 Commitlint 生成并校验 Conventional Commits。
- **版本变更可追踪**：使用 Changesets 管理 monorepo 子包的变更记录、版本号和发布流程。

核心原则是：**通用规则放在仓库根部统一管理，应用特有规则留在对应应用的配置分组中。**

## 2. 目录与基础环境

```text
.
├── apps/                    # 可独立运行的应用
├── packages/                # 被应用或其他包复用的共享子包
│   └── ai-engine/
├── .changeset/              # Changesets 配置与变更记录
├── .cspell/
│   └── custom-words.txt     # 项目自定义词典
├── .husky/
│   ├── pre-commit           # 提交前检查
│   └── commit-msg           # 提交信息校验
├── .editorconfig            # 编辑器基础格式
├── .npmrc                   # pnpm 行为约束
├── .prettierrc              # Prettier 格式规则
├── commitlint.config.js     # Commitlint 与 cz-git 配置
├── cspell.json              # CSpell 配置
├── eslint.config.js         # ESLint Flat Config
├── package.json             # 根脚本、共享开发依赖和 lint-staged
├── pnpm-workspace.yaml      # pnpm workspace 范围
└── tsconfig.base.json       # 子包共享的 TypeScript 基础配置
```

### 2.1 pnpm workspace

`pnpm-workspace.yaml` 当前包含：

```yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

这意味着 `apps` 和 `packages` 的直接子目录都可以成为独立子包。每个子包至少需要一个包含 `name` 的 `package.json`。

将 ESLint、Prettier、TypeScript 等工具安装在根目录的 `devDependencies`，原因是：

- 所有子包使用同一套工具版本，避免规则结果不一致。
- 不需要在每个子包重复安装开发工具。
- 根目录可以统一提供 `lint`、`test`、`build` 等命令。

### 2.2 Node.js 与依赖版本

- `packageManager` 固定为 `pnpm@9.15.9`，建议团队成员通过 Corepack 使用相同版本。
- `engines.node` 当前声明为 `>=20.0.0`，团队可以进一步统一到一个明确的 LTS 大版本。
- `.npmrc` 中的 `engine-strict=true` 会在环境不满足要求时直接报错，避免“有人能安装、有人不能安装”。
- `.npmrc` 中的 `save-exact=true` 会默认保存精确版本，减少依赖升级带来的不确定性。
- `pnpm-lock.yaml` 应提交到仓库，CI 使用冻结锁文件安装。

当前使用 `lint-staged@16.2.7`，是因为最新版对 Node.js 有更高要求，而 16.2.7 与当前环境兼容。升级工具链前应先确认 Node.js 和插件之间的兼容关系。

## 3. 编辑器与代码格式

### 3.1 EditorConfig

`.editorconfig` 用于让支持 EditorConfig 的编辑器在输入代码时就遵循基础约定：

| 配置                       | 当前值  | 作用                       |
| -------------------------- | ------- | -------------------------- |
| `charset`                  | `utf-8` | 统一文件编码               |
| `end_of_line`              | `lf`    | 统一换行符，减少跨系统差异 |
| `insert_final_newline`     | `true`  | 文件末尾保留换行           |
| `indent_style`             | `space` | 使用空格缩进               |
| `indent_size`              | `2`     | 每层缩进两个空格           |
| `tab_width`                | `2`     | Tab 显示宽度为 2           |
| `trim_trailing_whitespace` | `true`  | 删除普通文件行尾空格       |

Markdown 单独关闭了行尾空格清理，因为 Markdown 的行尾两个空格可以表示强制换行。

### 3.2 Prettier

`.prettierrc` 负责完整的代码格式化：

| 配置            | 当前值  | 作用                           |
| --------------- | ------- | ------------------------------ |
| `arrowParens`   | `avoid` | 单参数箭头函数省略参数括号     |
| `endOfLine`     | `lf`    | 格式化输出统一使用 LF          |
| `printWidth`    | `140`   | 行宽目标为 140，超过后尽量换行 |
| `semi`          | `false` | 语句末尾不添加分号             |
| `singleQuote`   | `true`  | 字符串优先使用单引号           |
| `tabWidth`      | `2`     | 每层缩进两个空格               |
| `trailingComma` | `es5`   | 在 ES5 支持的位置保留尾逗号    |

当前 `.prettierrc` 使用 `#` 添加注释。该文件由 Prettier 按兼容的 YAML 方式读取；如果将配置迁移到严格 JSON 文件，必须删除这些注释。

**EditorConfig 与 Prettier 并不重复**：EditorConfig 更偏向编辑器实时行为，Prettier 负责对整个文件进行确定性格式化。

## 4. ESLint 代码规范

`eslint.config.js` 使用 ESLint 9 Flat Config，并采用 CommonJS 的 `require` 和 `module.exports`。因此当前根 `package.json` 不设置 `"type": "module"`。

### 4.1 全局规则

- `@eslint/js`：提供 JavaScript 推荐规则。
- `typescript-eslint`：提供 TypeScript 解析器和推荐规则。
- `eslint-plugin-prettier`：把 Prettier 格式问题显示为 ESLint 问题，便于统一查看。
- `eslint-plugin-simple-import-sort`：统一 import 顺序，减少无意义的 import 调整。
- `no-console: off`：允许开发过程中使用 `console.log` 调试。
- 忽略构建产物、生成声明文件和配置文件，避免检查非业务源码。

### 4.2 按目录划分配置

| 配置分组          | 匹配目录          | 定位                                                    |
| ----------------- | ----------------- | ------------------------------------------------------- |
| `workflowConfig`  | `apps/workflow`   | 浏览器、React Hooks、React Refresh 等前端应用自定义规则 |
| `apiServerConfig` | `apps/api-server` | Node.js、Jest 和 TypeScript 服务端自定义规则            |
| `packagesConfig`  | `packages`        | 所有共享包共同遵守的 monorepo 通用规则                  |

`workflowConfig` 和 `apiServerConfig` 可以根据应用技术栈独立调整；`packagesConfig` 代表共享包的统一基线，不应为了单个包随意改变。

当前 `ignores` 包含 `**/*.js` 和 `**/*.mjs`，主要检查目标是对应目录中的 TypeScript 源码。如果新项目需要检查 JavaScript，应同步调整忽略规则。项目中完全没有可匹配文件时，直接执行 `eslint` 可能提示所有文件均被忽略，这不代表代码检查失败。

## 5. CSpell 拼写检查

`cspell.json` 提供以下能力：

- 忽略大小写，减少同一术语不同大小写写法的重复配置。
- 使用 `.cspell/custom-words.txt` 作为自定义词典。
- 遵守 `.gitignore`，不检查依赖、构建产物等非源码内容。
- 通过 `ignorePaths` 排除不需要拼写检查的文件。

自定义词典只应收录**正确但内置词典无法识别的词**，例如项目名、产品名、库名、专业缩写和合法技术组合词。不要把真实拼写错误加入词典，否则会掩盖问题。

完整检查命令：

```sh
pnpm spellcheck
```

提交前则通过 lint-staged 只检查暂存文件，避免全量扫描。需要注意：`ignorePaths` 仍然优先生效，例如当前 `**/*.md` 被排除，即使 lint-staged 的匹配模式包含 Markdown，也不会检查被配置忽略的 Markdown 文件。

## 6. lint-staged 提交前增量处理

`package.json` 中的 `lint-staged` 配置按文件类型处理 Git 暂存区文件：

| 文件类型                                   | 处理方式                                             |
| ------------------------------------------ | ---------------------------------------------------- |
| HTML、JS、CJS、MJS、TS、TSX、CSS、SCSS、MD | CSpell 拼写检查                                      |
| MD、JSON                                   | Prettier 格式化，启用缓存                            |
| CSS、Less                                  | Prettier 格式化                                      |
| JS、JSX                                    | ESLint 自动修复后执行 Prettier                       |
| TS、TSX                                    | ESLint 自动修复后，以 TypeScript 解析器执行 Prettier |

lint-staged 会把匹配的暂存文件路径传给对应命令，并在工具自动修改文件后重新暂存这些修改。

它适合提交环节的原因：

- 只处理本次提交文件，速度通常比全量检查快。
- 不修改与本次提交无关的文件。
- 能在代码进入仓库前尽早发现问题。

它不能完全替代全量检查。提交前使用 `pnpm lint:staged`，CI 或发布前仍应执行完整 lint、拼写、类型、测试和构建检查。

## 7. Git Hooks 与提交规范

### 7.1 Husky

`prepare` 脚本为：

```json
"prepare": "husky"
```

安装依赖后会自动设置 Git Hooks 路径，团队成员不需要每人手动配置钩子。

当前钩子流程：

```text
git commit / pnpm commit
        │
        ├── pre-commit: npm run lint:staged
        │     └── 暂存文件的 ESLint、Prettier、CSpell 检查
        │
        └── commit-msg: npx --no -- commitlint --edit "$1"
              └── 提交信息格式校验
```

任一钩子返回失败，提交都会被中止。

### 7.2 Commitizen 与 cz-git

执行：

```sh
pnpm commit
```

可以通过交互式界面选择提交类型、范围并填写说明。`package.json` 已将 Commitizen 适配器指定为 `cz-git`，`commitlint.config.js` 中的 `prompt` 提供提交类型、Emoji 和提示文案。

### 7.3 Commitlint

Commitlint 继承 `@commitlint/config-conventional`，要求提交信息符合 Conventional Commits，例如：

```text
feat(ai-engine): add workflow executor
fix(api-server): handle invalid task status
docs: update development guide
```

`commitlint.config.js` 使用 `fast-glob` 自动收集 `packages` 和 `apps` 下的子包名称，作为允许的 `scope`。新增子包后不需要手工维护一份重复列表。

Commitizen 负责“生成规范提交”，Commitlint 负责“最终校验”，两者结合可以避免绕过交互工具后提交不合规的信息。

## 8. Changesets 版本管理

根目录已经配置 Changesets，适合管理多个子包的变更：

```sh
pnpm changeset         # 记录本次子包变更
pnpm version-packages  # 根据变更记录更新版本
pnpm release           # 构建并发布
```

其价值在于明确记录“哪个包发生了什么级别的变化”，而不是在发布时人工猜测版本号。

如果项目中的包全部保持 `private: true`、不发布到 npm，也可以只使用 Changesets 记录变更和更新内部版本；发布到 npm 前还需要完善子包的包名、入口、构建产物、发布权限等内容。

## 9. 常用命令

| 命令               | 用途                               |
| ------------------ | ---------------------------------- |
| `pnpm lint`        | 执行完整 ESLint 检查               |
| `pnpm lint:staged` | 只处理 Git 暂存区文件              |
| `pnpm spellcheck`  | 执行配置范围内的完整拼写检查       |
| `pnpm typecheck`   | 递归执行所有子包已有的类型检查脚本 |
| `pnpm test`        | 递归执行所有子包已有的测试脚本     |
| `pnpm build`       | 递归执行所有子包已有的构建脚本     |
| `pnpm commit`      | 使用交互式工具创建规范提交         |
| `pnpm changeset`   | 添加子包变更记录                   |

递归脚本中的 `--if-present` 表示子包没有对应脚本时跳过，不会因为某个包暂时没有测试或构建脚本而中断整个仓库任务。

## 10. 将当前项目沉淀为团队模板

### 10.1 推荐方式：独立模板仓库

建议将当前项目整理为一个独立仓库，例如 `monorepo-template`，而不是让每个项目直接复制正在开发的业务仓库。

模板仓库应保留：

- 根目录全部工程化配置。
- `package.json`、`pnpm-workspace.yaml` 和锁文件。
- `apps`、`packages` 目录结构。
- 一个最小示例子包，用于演示命名、继承 tsconfig 和脚本约定。
- 本文档及团队开发约定。

模板仓库不应复制：

- `node_modules/`、构建产物和本地缓存。
- `.env` 等包含密钥的文件。
- 原项目的 `.git/` 历史。
- 与模板无关的业务代码和项目术语。

如果团队使用 GitHub，可以将该仓库设置为 **Template repository**，新项目直接通过 **Use this template** 创建，从而保留模板文件但开始独立的提交历史。

### 10.2 新项目接入步骤

1. 从模板仓库创建项目，或复制模板文件到新目录。
2. 修改根 `package.json` 的项目 `name`。
3. 将 `@aiflow/...` 替换为新团队的包名作用域，例如 `@acme/...`。
4. 删除示例子包或按业务创建新子包。
5. 根据应用真实目录调整 `eslint.config.js` 中的 `files`、运行环境、插件和规则。
6. 清理 `.cspell/custom-words.txt`，只保留公共技术词和新项目实际使用的术语。
7. 检查 `.changeset/config.json` 的 `baseBranch` 是否与新项目主分支一致。
8. 检查 Node.js、pnpm 和依赖版本是否符合团队基线。
9. 在新项目根目录安装依赖：

   ```sh
   pnpm install
   ```

   `prepare` 会自动初始化 Husky；如果是手工复制文件且尚未初始化 Git，应先执行 `git init`。

10. 执行最小验证：

    ```sh
    pnpm lint
    pnpm spellcheck
    pnpm typecheck
    pnpm test
    pnpm build
    ```

11. 进行一次测试提交，确认 `pre-commit` 和 `commit-msg` 均能正常执行。

### 10.3 新子包约定

在 `packages` 或 `apps` 下创建目录，并提供最小 `package.json`：

```json
{
  "name": "@your-scope/example",
  "version": "0.0.0",
  "private": true
}
```

子包的 TypeScript 配置可以继承根配置：

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "outDir": "dist"
  },
  "include": ["src"]
}
```

根配置中的 `noEmit: true` 适合统一类型检查；需要实际输出 JavaScript 的子包，应在自身配置中覆盖相关选项，并明确入口和构建方式。

## 11. 团队 CI 与维护建议

建议 CI 至少包含：

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm spellcheck
pnpm typecheck
pnpm test
pnpm build
```

本地 lint-staged 是快速反馈机制，CI 全量检查是仓库质量底线，两者应同时保留。

模板维护建议：

- 工具版本升级集中在模板仓库验证，再同步给业务项目。
- ESLint、TypeScript、Node.js 和插件升级要作为一个整体验证兼容性。
- 不盲目升级 major 版本，升级后必须执行完整检查并测试提交流程。
- 通用规则进入模板；业务特定规则只留在业务项目。
- 将自定义词典、提交 scope 和变更记录作为代码评审的一部分。
- 确认 `.cspellcache` 等本地缓存不会被提交，必要时加入 `.gitignore`。

通过“**模板统一基线 + 项目按需扩展 + CI 全量兜底**”，团队可以在复用工程化配置的同时，保留不同应用的技术栈差异。

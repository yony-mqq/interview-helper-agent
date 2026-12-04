# mqq-aiflow E2E 实现拆解(可复用模式)

> 参考位置:`/Users/maqianqian/Desktop/code/study/项目实战-demo/mqq-aiflow/packages/e2e`
> 技术栈:Playwright 1.49 + TypeScript;6 个 spec,覆盖认证与 5 个用户故事
> 目的:提炼可迁移到 interview-agent 的工程模式,不复用其业务代码

---

## 一、目录结构

```
packages/e2e/
├── package.json              # @aiflow/e2e,脚本:test:e2e / ui / debug / report
├── playwright.config.ts      # 浏览器、并发、重试、报告、webServer
├── tsconfig.json
├── fixtures/
│   ├── auth.ts               # 自定义 test fixture:每用例独立用户
│   └── test-data.ts          # 测试常量 + HAS_REAL_LLM 条件开关
├── helpers/
│   ├── api.helpers.ts        # API 布景(创建 workspace/workflow/知识库/API Key)
│   └── workflow.helpers.ts   # UI 页面对象(画布操作、流式输出读取)
└── specs/
    ├── auth.spec.ts          # 认证与角色
    ├── us1-simple-llm.spec.ts
    ├── us2-knowledge-base.spec.ts
    ├── us3-api-key.spec.ts
    ├── us4-execution-history.spec.ts
    └── us5-plugin-node.spec.ts
```

组织原则:**fixtures 管数据与身份,helpers 管操作,specs 只写场景与断言**。

## 二、配置层拆解(playwright.config.ts)

| 配置                   | 值                            | 设计意图                                         |
| ---------------------- | ----------------------------- | ------------------------------------------------ |
| `testDir`              | `./specs`                     | spec 与工具分层                                  |
| `fullyParallel`        | `true`                        | 用例间无共享状态,可并行                          |
| `forbidOnly`           | CI 下开启                     | 防止 `test.only` 误提交导致漏测                  |
| `retries`              | CI 2 / 本地 0                 | 本地快速暴露不稳定;CI 容忍网络抖动               |
| `workers`              | CI 1 / 本地自动               | CI 单 worker 避免共享外部服务竞争                |
| `reporter`             | html + list + json            | 人看 html、终端看 list、程序读 json              |
| `trace`                | `on-first-retry`              | 只对重试用例采集,控制体积                        |
| `screenshot` / `video` | 失败时 / 首次重试             | 失败可回溯                                       |
| `projects`             | chromium + firefox            | 双浏览器兼容性覆盖                               |
| `webServer`            | api(:3000/health)+ web(:3001) | 测试自动拉起依赖,本地 `reuseExistingServer` 加速 |
| dotenv                 | 加载仓库根 `.env`             | 测试进程可感知真实 LLM 等配置                    |

关键点:`webServer` 让 `pnpm test:e2e` 一条命令完成"起服务 → 跑用例 → 关服务",开发者不需要手工开两个终端。

## 三、Fixture 层

### 3.1 auth fixture(每用例独立用户)

```ts
export const test = base.extend<{ api: ApiHelpers }>({
  api: async ({ request }, use) => {
    const api = new ApiHelpers(request)
    await api.registerAndLogin() // 每个测试独立注册 + 登录
    await use(api)
  },
})
```

- 用户数据天然隔离,用例可并行、无执行顺序依赖
- 登录走 API 而非 UI,省掉每条用例重复操作登录页的时间
- `attachToPage(page)` 把 request 上下文的 cookie 同步到浏览器,UI 用例复用同一身份

### 3.2 test-data fixture(常量 + 能力开关)

```ts
export const HAS_REAL_LLM = Boolean(process.env.LLM_API_KEY)
```

- 测试文案、workspace 名、知识库问题等集中管理
- **有真实 LLM 时**额外断言答案关键词(如 Paris/Ollama);**没有时**只断言工程契约(done 事件、输出非空)
- 同一套用例既能本地无密钥跑通,又能在有密钥时提高断言强度

## 四、Helper 层

### 4.1 ApiHelpers:API 布景(arrange)

封装了 workspace、workflow 草稿、发布、知识库、文档上传、检索、API Key、插件、执行历史等全部布景接口。用例里先用 API 把系统准备到目标状态,再用 UI 验证关键交互——**避免用 UI 重复点击来做数据准备**。

### 4.2 WorkflowHelpers:页面对象与稳定性封装

| 方法               | 做法                                                         | 解决的问题                   |
| ------------------ | ------------------------------------------------------------ | ---------------------------- |
| `addNode`          | 点击后断言节点数 +1,失败重试一次                             | 前端 hydration 偶发丢点击    |
| `connectNodes`     | `locator.dragTo(target)`                                     | 画布连线交互                 |
| `runAndReadOutput` | 输出区域出现后,轮询文本直到 1.5s 内不再变化,同时竞速错误提示 | 流式输出没有"结束标记"可等待 |
| `openEditor`       | 等关键按钮出现再返回                                         | 页面就绪判定                 |

值得注意:`runAndReadOutput` 用 750ms 间隔循环最多 20 次判断文本稳定,是可用的兜底方案,但属于"固定间隔轮询",新项目建议换成 `expect.poll`。

## 五、Spec 编排(用户故事驱动)

| 文件                            | 用例数 | 关键断言                                                                                                                 |
| ------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| `auth.spec.ts`                  | 5      | 注册/登录/me;未认证 401;错误密码 401;Viewer 角色 403;UI 注册跳转                                                         |
| `us1-simple-llm.spec.ts`        | 5      | API 创建+发布版本 1;SSE 含 done(有真实 LLM 时断言 Paris);UI 画布建图/连线/配置/发布/运行;乐观锁旧版本保存 400;编辑器打开 |
| `us2-knowledge-base.spec.ts`    | 4      | 创建知识库;上传后状态 Indexed;语义检索首条包含关键词;RAG 工作流回答引用文档                                              |
| `us3-api-key.spec.ts`           | 4      | key 仅创建时可见、列表只露前缀;带 key 调用成功;缺失/无效 key 被拒                                                        |
| `us4-execution-history.spec.ts` | 1      | 运行后历史含 status 与耗时                                                                                               |
| `us5-plugin-node.spec.ts`       | 4      | 插件进节点注册表;插件节点工作流执行成功;沙箱拒绝 `process`;禁止覆盖内置节点                                              |

每个文件顶部用注释写清用户故事与验收场景,spec 名与 story 一一对应,失败时能直接映射到需求。

## 六、可复用模式(可以直接迁移)

1. **API 布景 + UI 断言**:数据准备走 API(快、稳),关键用户旅程走真实浏览器(可信)
2. **每用例独立身份**:fixture 自动注册登录,无共享账号、无顺序依赖
3. **条件真实 LLM 断言**:`HAS_REAL_LLM` 开关让同一套用例兼顾"无密钥可跑"和"有密钥更严"
4. **SSE 双层验证**:API 层断言事件文本(`"type":"done"`、关键词),UI 层断言流式文本最终出现
5. **流式输出稳定检测**:等待文本停止变化而不是等待某个固定元素,适配无结束标记的流式接口
6. **定向重试**:只给已知易抖动的交互(hydration 点击)加重试,而不是全局放宽容错
7. **安全负向矩阵**:401/403/400、沙箱越权、密钥泄漏、乐观锁冲突,和正向用例同等重要
8. **失败工件齐全**:trace/screenshot/video 只在失败或重试时采集,兼顾可回溯与体积

## 七、不足之处(迁移时改进)

| 问题                                      | 影响                 | 改进方向                                 |
| ----------------------------------------- | -------------------- | ---------------------------------------- |
| 固定 `waitForTimeout(600/750)`            | 慢且不稳             | 换 `expect.poll` / 事件驱动等待          |
| chromium + firefox 双跑                   | CI 时间翻倍          | 主路径 chromium,兼容性按需手动跑 firefox |
| 部分断言偏宽松(`[400,401]`、中文错误文案) | 契约漂移感知弱       | 断言精确状态码 + 稳定错误码              |
| 响应体多处 `unknown/any`                  | 断言可读性差         | 定义测试专用响应类型                     |
| 大部分用例没有清理数据                    | 环境长期运行会累积   | globalSetup/teardown + 专属测试库/集合   |
| 依赖真实 Ollama/LLM                       | 无模型时断言语义变弱 | 区分"确定性契约测试"与"夜间真实模型冒烟" |

## 八、映射到 interview-agent

| 参考模式                | 在 interview-agent 的用法                                                      |
| ----------------------- | ------------------------------------------------------------------------------ |
| auth fixture → API 布景 | 聊天无登录,每用例生成独立 `user_id`(localStorage);管理员用例注入 `ADMIN_TOKEN` |
| ApiHelpers              | 封装会话 CRUD、知识库上传/删除、admin verify、chat SSE 解析                    |
| WorkflowHelpers         | 封装聊天输入、流式回答稳定检测、`#/admin` 登录流程、文件上传                   |
| HAS_REAL_LLM            | 有 `DASHSCOPE_API_KEY` 时断言回答关键词,否则只断言事件契约                     |
| 用户故事组织            | 01-chat / 02-conversations / 03-knowledge-admin / 04-security                  |
| 双浏览器                | 只跑 chromium,移动端 viewport 单独一条                                         |
| 固定 sleep              | 全部替换为 `expect.poll`                                                       |

详细落地方案见 [TESTING.md](./TESTING.md)。

## 九、跨项目复用指南

复用的关键不是复制 spec,而是复制"配置 + fixture + helper"这套骨架;业务断言永远重写。

### 9.1 可复用与必须重写的部分

| 层                                        | 复用方式                                               | 工作量              |
| ----------------------------------------- | ------------------------------------------------------ | ------------------- |
| `package.json` / `tsconfig.json`          | 复制,改包名与脚本                                      | 5 分钟              |
| `playwright.config.ts`                    | 复制,改 `baseURL`、`webServer` 的 command/url          | 10 分钟             |
| reporters / trace / retries / 并行策略    | **原样保留**                                           | 0                   |
| `fixtures/auth.ts` 的"每用例独立身份"模式 | 保留模式,**替换登录/身份实现**                         | 30 分钟             |
| `fixtures/test-data.ts`                   | 重写为目标项目数据                                     | 20 分钟             |
| `helpers/api.helpers.ts`                  | 重写为目标项目 API(可保留类结构与错误处理风格)         | 1-2 小时            |
| `helpers/*.helpers.ts`(页面对象)          | 重写选择器与交互;保留"流式稳定检测/定向重试"等通用函数 | 1-2 小时            |
| `specs/*.ts`                              | 按目标项目用户故事重写                                 | 每条路径 0.5-1 小时 |

经验值:第一个项目落地后,第二个项目复用骨架约半天内能跑通第一条黄金路径。

### 9.2 三步移植流程

**第 1 步:搭骨架**

在新仓库建 `apps/e2e`(或 `packages/e2e`),复制四个基础文件并改包名:

```
apps/e2e/
├── package.json          # @<scope>/e2e
├── tsconfig.json         # extends 根 tsconfig
├── playwright.config.ts  # 改 baseURL/webServer
├── fixtures/
├── helpers/
└── specs/
```

`playwright.config.ts` 需要改的就三处:

```ts
use: { baseURL: process.env.WEB_URL ?? 'http://localhost:<目标前端端口>' },
webServer: [
  { command: 'pnpm --filter <api包> dev', url: 'http://localhost:<端口>/api/health' },
  { command: 'pnpm --filter <web包> dev', url: 'http://localhost:<前端端口>' },
],
```

前提:目标项目要有稳定的 `/api/health`(用于 webServer 就绪探测)和可重复的 `dev` 命令。

**第 2 步:适配身份与 API**

这是移植的主要成本,按目标项目的认证模型二选一:

| 身份模型                                      | fixture 写法                                                          |
| --------------------------------------------- | --------------------------------------------------------------------- |
| Cookie 会话                                   | 复用参考实现:`request` 上下文注册登录 → `attachToPage` 注入 cookie    |
| 前端本地标识(如 interview-agent 的 `user_id`) | `page.addInitScript` 写入 localStorage;API 请求头或请求体携带同一标识 |
| 管理员令牌                                    | fixture 从环境变量读取,`test.skip(!token, '未配置')` 或 CI 强制注入   |

`ApiHelpers` 只封装"布景需要"的接口:创建资源、上传数据、清理数据。不要把所有 API 都搬进来,只搬 spec 里用到的。

**第 3 步:先写一条黄金路径**

不要一上来写 5 个 spec。先选最短的主链路(如"提交 → 得到结果 → 数据可恢复"),把 config + fixture + helper 串通,跑绿后再按用户故事扩展。黄金路径能跑通,说明骨架移植成功;后面的 spec 都是叠加。

### 9.3 多项目长期方案:抽成共享 kit

有两个以上项目复用同一套骨架时,把"纯通用"部分抽成私有包 `@<scope>/e2e-kit`:

```
packages/e2e-kit/
├── src/
│   ├── config.ts        # createPlaywrightConfig(options)
│   ├── sse.ts           # parseSseEvents(text)
│   ├── stream.ts        # waitForStableText(locator, options)
│   ├── auth.ts          # createIdentityFixture(loginFn)
│   └── index.ts
└── package.json
```

示意:

```ts
// config.ts —— 统一 CI 策略、报告器、trace,项目只传差异项
export function createPlaywrightConfig(options: { baseURL: string; webServers: { command: string; url: string }[] }): PlaywrightTestConfig {
  return {
    testDir: './specs',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: process.env.CI ? 1 : undefined,
    reporter: [['html', { open: 'never' }], ['list']],
    use: {
      baseURL: options.baseURL,
      trace: 'on-first-retry',
      screenshot: 'only-on-failure',
    },
    webServer: options.webServers,
  }
}
```

```ts
// stream.ts —— 替代固定 sleep 的流式等待
export async function waitForStableText(locator: Locator, options = {}) {
  const { stableRounds = 2, interval = 300, timeout = 60_000 } = options
  let prev = ''
  let stable = 0
  await expect
    .poll(
      async () => {
        const current = (await locator.innerText()).trim()
        stable = current && current === prev ? stable + 1 : 0
        prev = current
        return stable >= stableRounds
      },
      { timeout, intervals: [interval] }
    )
    .toBe(true)
  return prev
}
```

分发方式:pnpm workspace 内用 `workspace:*`;跨仓库用私有 npm registry(如 Verdaccio)或 Git 依赖。注意 kit 只放与业务无关的工具,**不要**把某个项目的登录接口、选择器、断言塞进去。

### 9.4 让复用成本最低的跨项目约定

如果多个项目都按这套约定写,移植时只需改配置:

1. **交互元素统一加 `data-testid`**,命名用 `<区域>-<动作>`(如 `btn-save`、`auth-email`),避免用文案或 CSS 类定位
2. **每个后端提供 `GET /api/health`**,冻结的探活契约(参考项目的 webServer 依赖它)
3. **环境变量命名统一**:`WEB_URL`、`API_URL`、`E2E_DATABASE_URL`、`ADMIN_TOKEN`、`HAS_REAL_LLM`
4. **API 错误契约稳定**:状态码 + 稳定错误码,测试断言错误码而不是中文文案
5. **测试数据隔离约定**:每项目有 `_e2e` 后缀的独立数据库/集合/知识库 ID
6. **spec 按用户故事命名**,文件头注释写验收场景

### 9.5 移植时的常见坑

- **身份模型是最大变量**:cookie、JWT、localStorage、API Key 的注入方式完全不同,fixture 必须重写而不是机械复制
- **不要复用业务断言**:参考项目断 "Paris/Ollama",换项目必须换成目标业务的稳定关键词,否则测试永远失败或永远空转
- **警惕对生成内容的逐字断言**:LLM 输出每次不同,断言关键词或结构,不断言全文
- **外部依赖要可控**:LLM、第三方 API 用环境开关;数据库/向量库用独立测试实例
- **选择器脆弱**:没有 `data-testid` 的项目,先补 testid 再写 E2E,别用文案选择器硬凑
- **许可注意**:若代码来自课程/授权项目,复用前确认其使用条款(本项目复用的知识模块即"不可开源"),保持仓库私有

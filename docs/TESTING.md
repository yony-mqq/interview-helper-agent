# interview-agent 测试体系(完整落地方案)

> 状态:现状 + 目标方案(2026-12-03)
> 原则来源:`.agents/rules/testing.md`
> 参考:[E2E-REFERENCE.md](./E2E-REFERENCE.md)(mqq-aiflow Playwright 实现拆解)

---

## 一、目标与原则

这套体系服务三个目标:开发时快速反馈、发布前挡住回归、面试时能讲清工程判断。

六条原则:

1. **纯逻辑先测**:记忆预算、模型路由、缓存规则、切分器都是无 I/O 函数,测试成本最低、回归价值最高
2. **信任边界必须测**:会话 `user_id` 归属、管理员 `ADMIN_TOKEN` 守卫,失败必须是 401/404,不能只测成功路径
3. **Mock 只放在不可控边界**:LLM/Embedding 网络调用用 Mock;Postgres/Qdrant 在集成测试里用真实服务(独立库/集合)
4. **E2E 只保关键路径**:4-5 条"坏了就是事故"的用户旅程,其余交给下层
5. **API 布景 + UI 断言**:E2E 的数据准备走 API,关键交互走真实浏览器
6. **不掩盖失败**:不放宽关键断言、不用超时掩盖回归、未运行的测试如实报告

## 二、分层与工具链

| 层级          | 工具                                  | 职责                                           | 运行频率              |
| ------------- | ------------------------------------- | ---------------------------------------------- | --------------------- |
| L0 静态门禁   | ESLint + Prettier、tsc、cspell、build | 语法/类型/格式/拼写/可构建性                   | 每次保存后、每次 push |
| L1 单元       | Vitest(ai-engine、webapp)             | 纯函数、store 状态迁移                         | 每次改动              |
| L2 模块集成   | Vitest(ai-engine)                     | Retriever + Embedding + Store 协作,真实 Qdrant | 每次改动相关模块      |
| L3 API 集成   | Jest + @nestjs/testing + supertest    | 路由、DTO 校验、鉴权、持久化、SSE 契约         | 每次改动 API          |
| L4 E2E        | Playwright(Chromium)                  | 关键用户旅程,真实全栈                          | PR / 发布前           |
| L5 部署后冒烟 | curl / Playwright smoke               | 线上健康检查、一次真实问答                     | 每次部署后            |

### 2.1 为什么这样选

- **ai-engine 与 webapp 用 Vitest**:TS 开箱即用、速度快;ai-engine 的参考实现已带 Vitest 测试(58 用例),沿用成本为零
- **api-server 用 Jest**:Nest 官方模板 + `@nestjs/testing` 默认配套,`ts-jest` 支持装饰器元数据(Nest DI 依赖 `emitDecoratorMetadata`,esbuild 系的 Vitest 不满足)
- **E2E 用 Playwright**:多浏览器、自动等待、trace/video 故障回溯,参考项目已验证

## 三、现状盘点(如实)

### 3.1 已有

| 范围                 | 工具                       | 内容                                                                               |
| -------------------- | -------------------------- | ---------------------------------------------------------------------------------- |
| `packages/ai-engine` | Vitest 5.1.2               | knowledge 模块 4 个测试文件、58 用例(切分/检索/Qdrant 存储),含真实 Qdrant 集成测试 |
| 全仓库               | ESLint/Prettier/tsc/cspell | `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm spellcheck`                     |
| 开发期手工验证       | curl + Docker              | SSE 事件流、会话 CRUD/越权、知识库上传/幂等/删除、管理员 401/200、nginx 代理全链路 |

### 3.2 缺口

- 前端 store/组件无测试
- api-server 无 supertest 接口测试(`@nestjs/testing` 已安装,无 spec)
- 无 Playwright E2E
- 无覆盖率采集
- 无 CI 门禁(部署流水线尚未搭建,见 `docs/DEPLOYMENT.md`)

## 四、各层落地方案

### 4.1 静态门禁(L0)

```bash
pnpm lint          # ESLint + Prettier
pnpm typecheck     # 递归 tsc --noEmit
pnpm build         # ai-engine/vite/nest 构建
pnpm spellcheck    # cspell
```

约定:提交前至少跑受影响子包的 lint + typecheck;跨包改动跑全量。构建失败或类型错误不进入后续测试。

### 4.2 ai-engine 单元测试(L1)

现状 58 用例保留。补齐纯函数层,P0 文件:

| 文件(目标)                                    | 覆盖                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/memory/__tests__/memoryManager.test.ts`  | 空历史、窗口保留、超预算截断保新、摘要阈值触发、摘要参与预算、token 边界     |
| `src/memory/__tests__/tokenEstimator.test.ts` | 纯中文/纯英文/混合/空串                                                      |
| `src/llm/__tests__/modelRouter.test.ts`       | 精确问候→low、单字确认→low、长问题→high、模型映射                            |
| `src/knowledge/__tests__/ingest.test.ts`      | 向量数不一致抛错、空文档 0 块、默认切分参数不被 undefined 覆盖(回归历史 bug) |
| `src/rag/__tests__/retrieval.test.ts`         | Qdrant 不可用时返回空数组(降级)                                              |

示例(表驱动):

```ts
import { describe, expect, it } from 'vitest'
import { buildMemoryPlan } from '../memoryManager'

describe('buildMemoryPlan', () => {
  it('溢出达到阈值时要求生成摘要', () => {
    const history = Array.from({ length: 8 }, (_, i) => ({
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: '这是一个用于占满窗口的中文长段落。'.repeat(30),
    }))
    const plan = buildMemoryPlan({ history, existingSummary: null, currentInput: '继续' })
    expect(plan.needsSummaryUpdate).toBe(true)
    expect(plan.recentMessages.length).toBeLessThan(history.length)
    expect(plan.overflowCount).toBeGreaterThan(0)
  })
})
```

Mock 约定:摘要生成/意图分类的 LLM 调用 `vi.mock('../llm/chatModel')`;切分、预算、路由不 mock。

### 4.3 webapp 单元/组件测试(L1)

新增依赖:Vitest、jsdom、@testing-library/react、@testing-library/jest-dom、@testing-library/user-event。

| 文件(目标)                                           | 覆盖                                                                                                   |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/stores/__tests__/chatStore.test.ts`             | 发送先落用户消息+占位;thought 覆盖、content 累加、error 兜底;首轮后刷新列表并关联最新会话;加载历史映射 |
| `src/stores/__tests__/knowledgeStore.test.ts`        | 多文件顺序上传;非 .md 拒绝;超 500KB 跳过;`changed:false` 计入跳过;401 清除令牌退出管理                 |
| `src/components/__tests__/ChatPanel.test.tsx`        | Enter 发送;空白不发送;loading 禁用                                                                     |
| `src/components/__tests__/ConversationList.test.tsx` | 选中态;删除不触发切换(stopPropagation);空态                                                            |
| `src/__tests__/adminEntry.test.tsx`                  | `#/admin` 打开验证界面并清 hash;未验证不渲染管理页签                                                   |

Mock 边界:`src/services/api.ts` 整体 `vi.mock`,组件测试不访问网络;localStorage 用 jsdom 实现。

### 4.4 模块集成测试(L2,真实 Qdrant)

沿用现有 Qdrant 集成测试模式:

- 专用测试集合(如 `interview_knowledge_test`),`beforeAll` 建集合、`afterAll` 删除
- 真实 `QwenEmbeddingService` 的契约:默认用 Mock;真实 Embedding 只在显式联网集成任务中跑
- 覆盖:切分→入库→检索→删除的一致性;`knowledgeBaseId`/`documentId` 过滤隔离

### 4.5 api-server API 集成(L3)

新增依赖:jest、ts-jest、supertest、@types/supertest。文件放 `apps/api-server/test/*.api-spec.ts`。

环境策略:

| 项      | 方案                                                                           |
| ------- | ------------------------------------------------------------------------------ |
| 数据库  | 独立库 `interview_agent_test`,测试前 `prisma migrate deploy`,`beforeEach` 清表 |
| AI 依赖 | `jest.mock('@aiflow/ai-engine')`,脚本化 async generator(thought→content→done)  |
| 启动    | `Test.createTestingModule({ imports: [AppModule] })` + 全局 ValidationPipe     |
| SSE     | supertest `.buffer(true)` 收集响应体,断言事件顺序与 `[DONE]`                   |

用例清单(对应真实契约):

| 接口                                  | 用例                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------ |
| `POST /api/chat`                      | 空 message 400;超 500 字 400;未知 conversation_id 404;SSE 事件顺序;断连后 assistant 不落库 |
| `GET /api/conversations`              | 缺 user_id 400;只返回本人;updated_at 倒序;含 message_count                                 |
| `GET /api/conversations/:id/messages` | 他人会话 404;正常返回 user/assistant                                                       |
| `DELETE /api/conversations/:id`       | 他人 404;删除后消息级联清理                                                                |
| `POST /api/knowledge/documents`       | 无令牌 401;错令牌 401;非 .md 400;超 500KB 400;同内容 `changed:false`                       |
| `DELETE /api/knowledge/documents/:id` | 无令牌 401;不存在 404;成功双清理                                                           |
| `POST /api/cache/clear`               | 无令牌 401;成功返回删除条数                                                                |
| `GET /api/admin/verify`               | 无/错令牌 401;正确 200                                                                     |
| 缓存 TTL                              | 改写 created_at → 过期清理;`isCacheable` 追问词不缓存                                      |

### 4.6 E2E(L4,Playwright)

新建 `apps/e2e`,结构对齐参考项目:

```
apps/e2e/
├── package.json              # @aiflow/e2e
├── playwright.config.ts
├── fixtures/
│   ├── base.ts               # test + api fixture + 管理员令牌
│   └── test-data.ts          # 测试文档、问题、关键词、HAS_REAL_LLM
├── helpers/
│   ├── api.helpers.ts        # 会话/知识库/admin/SSE 布景
│   └── chat.helpers.ts       # localStorage 身份、流式等待、admin 登录
└── specs/
    ├── 01-chat.spec.ts
    ├── 02-conversations.spec.ts
    ├── 03-knowledge-admin.spec.ts
    └── 04-security.spec.ts
```

**配置要点**(参考实现裁剪):

- 只跑 Chromium;移动端 375×812 单独一条,避免双浏览器翻倍耗时
- CI:`retries: 2`、`workers: 1`、`forbidOnly: true`;本地 `retries: 0`
- `trace: 'on-first-retry'`、`screenshot: 'only-on-failure'`、`video: 'on-first-retry'`
- `webServer` 自动拉起 api-server(:3002/health)与 webapp(:5173)
- 测试进程加载仓库根 `.env`

**数据隔离(关键)**:

```ts
webServer: [
  {
    command: 'pnpm --filter @aiflow/api-server dev',
    url: 'http://localhost:3002/api/health',
    env: {
      DATABASE_URL: E2E_DATABASE_URL, // interview_agent_e2e
      QDRANT_COLLECTION: 'interview_knowledge_e2e',
      KNOWLEDGE_BASE_ID: 'interview-resume-e2e',
    },
  },
]
```

E2E 永不触碰真实简历库;`globalSetup` 负责迁移测试库并清理测试集合。

**用例清单**:

| 文件                         | 用例         | 关键断言                                                                      |
| ---------------------------- | ------------ | ----------------------------------------------------------------------------- |
| `01-chat.spec.ts`            | API 发送问题 | SSE 含 thought/tool_call/tool_result/content 与 `[DONE]`;有真实模型时断关键词 |
|                              | UI 发送问题  | 输入→流式回答出现→会话出现在侧栏→刷新后历史恢复                               |
| `02-conversations.spec.ts`   | 会话隔离     | 只列本人;他人消息 404;删除级联                                                |
|                              | UI 切换      | API 造两个会话→UI 切换→消息对应当前会话                                       |
| `03-knowledge-admin.spec.ts` | 鉴权矩阵     | 无/错令牌 401,正确 200                                                        |
|                              | 知识库 CRUD  | 上传→块数>0→同内容 `changed:false`→删除→列表消失                              |
|                              | UI 管理入口  | `#/admin` 登录→上传文件→列表出现→删除                                         |
| `04-security.spec.ts`        | 负向边界     | cache/clear 401;未知会话 404;hash 入口痕迹清除                                |
| `05-smoke.spec.ts`(可选)     | 部署后冒烟   | 线上 `/api/health`、首页、一次真实问答                                        |

**流式等待写法**(替代固定 sleep):

```ts
await expect.poll(async () => (await assistantBubble.innerText()).trim(), { timeout: 60_000 }).not.toBe('')
// 结束时再断言最终文本稳定
```

### 4.7 部署后冒烟(L5)

独立脚本,不进默认测试套件:

```bash
API_URL=https://api.mqqyony.xyz/api bash scripts/smoke.sh
```

覆盖:`/health`、会话创建、知识库检索(通过一次提问)、管理接口无令牌 401。真实 LLM 调用只在部署后执行一次。

## 五、测试数据与环境隔离

| 层             | 身份/数据                              | 隔离方式                                                  |
| -------------- | -------------------------------------- | --------------------------------------------------------- |
| ai-engine 单元 | 内存数据                               | 无外部依赖                                                |
| ai-engine 集成 | Qdrant                                 | 专用集合,用例结束删除                                     |
| webapp         | API Mock + jsdom localStorage          | 每用例重置                                                |
| api-server     | 独立测试库                             | `interview_agent_test`,迁移后清表                         |
| E2E            | 独立 user_id(localStorage)+ 管理员令牌 | `interview_agent_e2e` 库 + `interview_knowledge_e2e` 集合 |

**红线**:

- 确定性测试不得调用真实 DashScope 产生计费
- 测试不得读写真实简历知识库集合
- 测试令牌/密钥只通过环境变量注入,不写进代码或提交

## 六、开发工作流(日常怎么用)

### 6.1 按改动类型选择测试

| 你改了什么                 | 最低测试要求            | 跑什么                                  |
| -------------------------- | ----------------------- | --------------------------------------- |
| ai-engine 纯函数/切分/预算 | 单元测试(新增或更新)    | `pnpm --filter @aiflow/ai-engine test`  |
| 检索/向量库逻辑            | 集成测试(Qdrant)        | 同上,联网任务                           |
| Nest 接口/DTO/守卫         | supertest 正负向用例    | `pnpm --filter @aiflow/api-server test` |
| store/交互逻辑             | Vitest store/组件测试   | `pnpm --filter @aiflow/webapp test`     |
| 关键用户旅程变化           | 更新对应 E2E            | `pnpm --filter @aiflow/e2e test:e2e`    |
| 修 Bug                     | **先写复现测试**,再修复 | 对应层定向用例                          |
| 跨包/契约变更              | 受影响包全量 + build    | 根目录 `pnpm test` + `pnpm build`       |

### 6.2 一个功能的标准开发循环

1. 在 `Specs/` 或需求里确定验收场景
2. 纯逻辑先写/补单元测试(红 → 绿)
3. API 边界补 supertest(成功 + 401/404/400)
4. 前端 store 补状态迁移测试
5. 只有用户旅程变化才扩展 E2E
6. 提交前:定向测试 → 全量测试 → lint/typecheck → build
7. PR 描述附:新增/修改的测试、未执行的检查及原因

### 6.3 Bug 修复约定

必须先用一个失败的测试复现问题,再修复。历史案例:`ingestDocument` 因显式传 `{ chunkSize: undefined }` 覆盖默认值,导致所有文档 0 块入库——单元断言 `chunkCount > 0` 即可拦截,不需要 E2E。

## 七、运行与调试命令

```bash
# 单元/集成
pnpm --filter @aiflow/ai-engine test
pnpm --filter @aiflow/ai-engine exec vitest          # watch 模式
pnpm --filter @aiflow/ai-engine exec vitest src/memory/__tests__/memoryManager.test.ts

# API 集成
pnpm --filter @aiflow/api-server test
pnpm --filter @aiflow/api-server exec jest test/chat.api-spec.ts

# 前端
pnpm --filter @aiflow/webapp test
pnpm --filter @aiflow/webapp exec vitest             # watch

# E2E
pnpm --filter @aiflow/e2e test:e2e
pnpm --filter @aiflow/e2e test:e2e:ui                # 时间旅行调试
pnpm --filter @aiflow/e2e test:e2e -- --grep "知识库"
pnpm --filter @aiflow/e2e exec playwright show-trace test-results/.../trace.zip

# 全量
pnpm test && pnpm lint && pnpm typecheck && pnpm build
```

## 八、Flaky 治理

1. CI 允许 2 次重试只为吸收网络抖动;**重试通过也算不稳定**,需记录并修复
2. 禁止 `waitForTimeout` 作为主要等待手段;用 `expect.poll`、`toPass`、元素可见性
3. 只对已知易抖动交互做定向重试(参考项目的 hydration 点击),并加注释
4. 失败先看 trace,再决定重跑;不盲目全量重跑
5. 连续 3 次随机失败的用例隔离(quarantine)并建修复任务,不删除断言
6. 真实 LLM 的答案断言放夜间任务,不阻塞每次 PR

## 九、CI 编排

```
1. lint + typecheck                 每次 push
2. 单元(ai-engine、webapp)       service 无关,最快
3. API 集成(Postgres service)      mock AI,测试库
4. 构建                             三包 build
5. E2E(main / 发布前)            docker compose 全栈 + Playwright
6. 部署                             E2E 通过后(见 DEPLOYMENT.md)
7. 部署后冒烟                       health + 一次真实问答
```

CI 环境变量:`DATABASE_URL`(测试库)、`QDRANT_COLLECTION`(测试集合)、`ADMIN_TOKEN`(测试值)、`KNOWLEDGE_BASE_ID`;确定性任务不注入真实 `DASHSCOPE_API_KEY`。

## 十、覆盖率策略

不设武断的全局硬阈值,按风险给指导线:

| 范围                     | 指导线                        |
| ------------------------ | ----------------------------- |
| ai-engine 核心纯函数     | 80%+ 分支                     |
| api-server 鉴权/归属分支 | 成功 + 401 + 404 全覆盖       |
| webapp store             | 核心状态迁移全覆盖            |
| E2E                      | 关键路径全覆盖,不看代码覆盖率 |

先接 `--coverage` 观察趋势,阈值在数据稳定后再定。

## 十一、实施路线

### P0(先做,1-2 天)

- [ ] ai-engine:`memoryManager`、`modelRouter`、`ingestDocument` 单测
- [ ] api-server:Jest + ts-jest + supertest 基建;管理员守卫矩阵、会话归属、知识库幂等
- [ ] webapp:Vitest + RTL 基建;chatStore、knowledgeStore 测试
- [ ] 把 `pnpm test` 接入 api-server/webapp

### P1(2-3 天)

- [ ] 新建 `apps/e2e`:config + fixtures + helpers + 4 个 spec
- [ ] E2E 数据隔离(测试库/集合)与 globalSetup
- [ ] CI:静态 + 单元 + API 集成门禁

### P2(后续)

- [ ] E2E 纳入发布前门禁
- [ ] 覆盖率报告进 CI
- [ ] testcontainers 化 API 集成测试
- [ ] 夜间真实 LLM 冒烟任务
- [ ] 移动端 viewport 与可访问性检查

## 十二、面试可讲点

1. **为什么不是一上来写 E2E**:个人项目维护成本高、定位慢;先把纯函数与信任边界测透,E2E 只保关键旅程
2. **Mock 边界怎么划**:LLM 是网络与计费边界必须 mock;Postgres/Qdrant 可容器化,集成测试用真服务
3. **API 布景 + UI 断言**:数据准备走 API,关键交互走浏览器,兼顾速度与可信度
4. **LLM 测试策略**:确定性契约(事件流)常跑,真实模型关键词断言按环境开关/夜间跑
5. **SSE 双层验证**:supertest 断言事件序列,Playwright 断言流式文本最终出现
6. **安全测试优先**:越权 404、管理员 401 是信任边界,拒绝矩阵与正向用例同等重要
7. **Flaky 治理**:定向重试、trace 驱动、重试通过也记不稳定,不靠超时掩盖

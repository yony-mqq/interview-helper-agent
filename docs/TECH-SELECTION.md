# interview-agent 重构技术选型分析

> 分析日期：2026-12-02

> **实施调整(2026-12-02)**:按用户要求,实际技术栈在本文档基础上调整为——数据库 PostgreSQL 16 + Prisma 7(替代 SQLite)、向量存储 Qdrant(替代内存 vectors.json)、AI 编排层 LangChain + LangGraph、前端状态管理 Zustand、基础设施 Docker Compose 编排。NestJS 采用 ^11 版本。> 源项目：/Users/maqianqian/Desktop/code/interview/interview-agent

## 一、源项目盘点

### 1.1 项目定位

基于 RAG 的面试回答助手：嵌入个人简历页面，面试官提问后，通过知识库检索 + 通义千问大模型，以第一人称流式回答。支持数字人语音对话（ASR/TTS）、多会话记忆、面试官访问控制，并手写实现了 MCP 协议服务端。

### 1.2 现有架构

| 层     | 技术                                                           | 规模                         |
| ------ | -------------------------------------------------------------- | ---------------------------- |
| 前端   | React 18 + TS + Vite 4 + Tailwind 3                            | ~2,200 行，纯 SPA            |
| 后端   | Node 22 + Express 4 + TS (ESM, tsx watch)                      | ~3,400 行                    |
| 数据库 | SQLite (better-sqlite3，原生模块)                              | 7 张表                       |
| AI     | DashScope：qwen-plus/qwen-flash、text-embedding-v3、gte-rerank | OpenAI 兼容协议              |
| 语音   | 阿里云 NLS（ASR 一句话识别 + TTS），支持 SPEECH_MOCK           | base64 音频，请求体上限 10MB |
| 部署   | 前端：阿里云 OSS + CDN 静态托管；后端：轻量服务器 Nginx + PM2  | 域名已备案                   |

### 1.3 核心功能（重构必须对等迁移的能力）

1. **SSE 流式 ReAct 聊天**：`thought → tool_call → tool_result → content → [DONE]` 事件流，含客户端断连检测、缓存命中快速回放
2. **RAG 检索**：启动时加载 2.3MB vectors.json 进内存，余弦相似度粗排（top20）→ DashScope rerank 精排（top5），阈值 0.65
3. **记忆管理**：滑动窗口（4000 token 预算）+ LLM 摘要长期记忆，摘要阈值触发
4. **MCP 服务端**：手写 HTTP 实现（tools/list、tools/call）+ stdio bridge + 内置 client，5 个工具
5. **访问控制**：邮箱验证码（域名白名单 + 频率限制）/ 公司名快捷登录，Bearer session token
6. **会话持久化**：会话/消息/摘要/响应缓存全部落 SQLite
7. **模型路由**：规则分类复杂度 → qwen-flash/qwen-plus；429 指数退避重试
8. **语音**：/speech/asr、/speech/tts

### 1.4 影响选型的关键特征

- **前端 100% 客户端渲染**：聊天、录音、数字人全是浏览器交互；简历页通过直链访问且套登录门，**无 SEO / SSR 诉求**
- **长连接 + 大载荷**：SSE 长流式响应（可达分钟级）、10MB base64 音频上传 —— 需要常驻 Node 进程，与 serverless 不兼容
- **原生模块**：better-sqlite3，部署环境需保证二进制兼容
- **部署在阿里云自有服务器**（国内用户），Vercel 类海外托管不可行
- **现有部署流水线成熟**：OSS 静态前端 + PM2 后端，重构不应无谓推翻
- **无任何测试**，重构是补测试体系的好时机
- **这是面试展示项目**：架构选型的"可讲述性"本身是需求

## 二、三个候选方案对比

| 维度          | A. 纯 Next.js 全栈                                                      | B. Next.js + NestJS     | C. React(Vite) + NestJS                       |
| ------------- | ----------------------------------------------------------------------- | ----------------------- | --------------------------------------------- |
| SSR/SEO 收益  | ❌ 本项目用不上                                                         | ❌ 同样用不上           | —（本就不需要）                               |
| 前端迁移成本  | 高（全部改 App Router 客户端组件 + 路由重组）                           | 高（同左）              | **极低**（组件/hooks 几乎原样搬迁）           |
| 后端结构化    | ❌ route handler 无分层约束，8 个 service 会散进 handler                | ✅ Nest 模块化          | ✅ Nest 模块化                                |
| SSE 流式      | ⚠️ 可行但断连处理/长连接较别扭                                          | ✅ @Sse + RxJS 原生支持 | ✅ 同左                                       |
| 部署          | 前端从"纯静态 OSS"退化为跑 node server（static export 不支持 API 路由） | 两个服务                | **维持现状**：OSS 静态前端 + PM2 后端         |
| 认知/样板成本 | 中                                                                      | 高（两套重框架）        | 中                                            |
| 与现状的映射  | 重写                                                                    | 前端重写+后端重写       | Express→Nest 平滑升级                         |
| 面试叙事      | 一般                                                                    | 强                      | **强**（企业级工程化 + 手写 MCP + SSE ReAct） |

### 结论：**推荐方案 C（React + Vite 前端 + NestJS 后端，pnpm monorepo）**

核心理由：

1. Next.js 的核心价值（SSR/SSG/SEO/文件路由）在本项目**一项都用不上**，反而要放弃已验证的 OSS 静态托管，纯属负收益
2. 项目复杂度全在后端（ReAct 编排、RAG、记忆、MCP、语音、访问控制），Nest 的 DI/模块/Guard/Filter/SSE 正好补 Express 裸奔的结构短板
3. 迁移风险最低：前端几乎平迁，后端 routes→controllers、services→providers 基本 1:1 映射，SQLite 数据原地保留
4. 面试叙事最优：Nest 企业级分层 + 手写 MCP + SSE 流式 ReAct，每个点都讲得出细节

方案 A 适合内容型/SEO 站点；方案 B 只有当未来确实要加 SSR 页面（博客、官网）时才值得，届时再单独评估前端换 Next 即可，后端 Nest 不受影响。

## 三、推荐技术栈明细

| 项       | 选型                                                              | 说明                                                   |
| -------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| 仓库形态 | pnpm workspace monorepo                                           | apps/web + apps/api + packages/shared（共享类型/协议） |
| 前端     | Vite（最新稳定版）+ React 19 + TS 5 + Tailwind（沿用 3 或升 4）   | 组件平迁                                               |
| 后端框架 | NestJS 11（Express adapter）                                      | 无需 Fastify                                           |
| 数据层   | better-sqlite3 + Drizzle ORM（可选，也可沿用手写 DAO）            | schema 不变，数据无缝继承                              |
| 校验     | class-validator + class-transformer（DTO）                        | 替换手写 if/else 校验                                  |
| 配置     | @nestjs/config + .env                                             |                                                        |
| 认证     | 全局 AuthGuard（Bearer session token）                            | 对应 middleware/auth.ts                                |
| SSE      | @Sse + RxJS Observable 包装 AsyncGenerator                        | 对应 ReAct 事件流                                      |
| API 文档 | @nestjs/swagger                                                   | 顺带产出，面试加分                                     |
| 测试     | Vitest（前端）+ Jest（后端 service 单测）+ Playwright（E2E 可选） | 补齐现有 0 测试                                        |
| MCP      | 保留手写实现（HTTP + stdio bridge 独立入口）                      | 项目卖点，不引入 SDK                                   |
| 部署     | 前端维持 OSS+CDN；后端 dist + PM2（可选加 Docker）                | 流水线不变                                             |

## 四、迁移映射（Express → NestJS）

| 源                                                                          | 目标                                                         |
| --------------------------------------------------------------------------- | ------------------------------------------------------------ |
| routes/chat.ts                                                              | ChatModule：ChatController(@Sse) + ChatService（ReAct 编排） |
| services/llm、retriever、embedder、modelRouter                              | RagModule / LlmModule 的 providers                           |
| services/memoryManager、summaryService、messageService、conversationService | MemoryModule + ConversationModule                            |
| routes/conversations.ts                                                     | ConversationController                                       |
| routes/speech.ts + services/speech.ts                                       | SpeechModule                                                 |
| routes/access.ts + accessControlService + emailService                      | AccessModule + 全局 AuthGuard                                |
| middleware/errorHandler.ts                                                  | 全局 ExceptionFilter                                         |
| mcp/\*                                                                      | McpModule（HTTP）+ src/mcp-stdio 独立入口                    |
| db/\*                                                                       | DatabaseModule（better-sqlite3 provider）                    |

## 五、建议实施顺序

1. 搭 monorepo 骨架（pnpm workspace + tsconfig + lint）
2. 后端先行：Database/Access/Conversation/Speech 四个简单模块 → 最后迁 Chat（最复杂）+ MCP
3. 前端平迁：组件/hooks 原样 + API_BASE_URL 配置层
4. 补单测（service 层）+ 一次完整 E2E（登录→提问→流式回答→语音）
5. 部署验证：OSS 上传 + PM2 重启，数据文件原地继承

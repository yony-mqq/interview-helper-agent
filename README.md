# interview-agent(重构版)

基于 RAG + LangGraph 的面试回答助手。前端嵌入简历页,面试官提问后通过知识库检索 + 通义千问,以第一人称流式回答。

## 技术栈

| 层         | 技术                                                       |
| ---------- | ---------------------------------------------------------- |
| 前端       | React 19 + Vite + Tailwind CSS 4 + Zustand(`apps/webapp`)  |
| 后端       | NestJS 11 + SSE 流式(`apps/api-server`)                    |
| AI 引擎    | LangChain + LangGraph,框架无关(`packages/ai-engine`)       |
| 模型       | 通义千问 qwen-plus / qwen-flash(DashScope OpenAI 兼容端点) |
| 业务数据库 | PostgreSQL 16 + Prisma 7(driver adapter: pg)               |
| 向量存储   | Qdrant                                                     |
| 基础设施   | Docker Compose(`docker/docker-compose.yml`)                |

## 目录结构

```
apps/
  webapp/        # React 前端(开发端口 5173,/api 代理到后端)
  api-server/    # NestJS 后端(默认端口 3002)
    prisma/      # 权威 Prisma schema 与迁移
    src/generated/ # Prisma 客户端生成物(不入库)
packages/
  ai-engine/     # LLM / Embedding / 检索 / LangGraph 编排(不依赖 NestJS/React/Prisma)
docker/          # docker-compose:postgres + qdrant
docs/            # 技术选型等文档
Specs/           # 目标架构与领域契约
```

## 部署(Docker)

```bash
# 仅基础设施(本地开发)
docker compose -f docker/docker-compose.yml up -d

# 完整部署(基础设施 + 应用镜像构建)
docker compose -f docker/docker-compose.yml --profile app up -d --build
# webapp: http://localhost:8080(nginx 托管静态资源并反代 /api)
# api-server: http://localhost:3002(启动时自动执行 prisma migrate deploy)

# 知识库灌入(对 compose 的 Qdrant,宿主机端口 6335)
pnpm --filter @aiflow/api-server knowledge:build
```

说明:

- 应用镜像为多阶段构建:依赖安装 → 构建 → `pnpm deploy --prod` 独立产物,运行时仅含生产依赖。
- api-server 入口脚本先执行 `prisma migrate deploy` 再启动,环境变量经 `env_file: ../.env` 注入,`DATABASE_URL`/`QDRANT_URL` 在 compose 中覆盖为容器网络地址。
- nginx 对 `/api/` 关闭 `proxy_buffering` 以支持 SSE 流式。

## 快速开始

```bash
# 1. 安装依赖
pnpm install

# 2. 配置环境变量
cp .env.example .env   # 填入 DASHSCOPE_API_KEY 等

# 3. 启动基础设施
docker compose -f docker/docker-compose.yml up -d
# postgres: localhost:5432 / qdrant: localhost:6335(6333 被其他项目占用)

# 4. 初始化数据库(首次)
cd apps/api-server && pnpm prisma:generate && pnpm prisma:migrate

# 5. 启动后端
pnpm dev               # 或 pnpm build && pnpm start

# 6. 启动前端(新终端,仓库根目录)
pnpm --filter @aiflow/webapp dev
# 访问 http://localhost:5173
```

## 接口

- `GET /api/health` — 健康检查
- `POST /api/chat` — SSE 流式聊天,事件协议见 `packages/ai-engine/src/types/chatEvents.ts`
- `GET/POST /api/conversations`、`GET /api/conversations/:id/messages`、`DELETE /api/conversations/:id` — 会话管理
- `GET/POST /api/knowledge/documents`、`DELETE /api/knowledge/documents/:id` — 知识库文档管理(覆盖式上传)
- `POST /api/cache/clear` — 清空响应缓存

## 知识库维护

```bash
# 界面上传(推荐):前端"📚 知识库管理"页,支持多选 .md
# 命令行批量灌入仓库根 knowledge/ 目录
pnpm --filter @aiflow/api-server knowledge:build
# 将 Qdrant 中已灌入但未登记的文档回填到元数据表
pnpm --filter @aiflow/api-server knowledge:sync
```

知识库管理接口受管理员令牌保护:

- 服务端环境变量 `ADMIN_TOKEN`(未配置时管理接口全部禁用,失败关闭)
- 前端隐藏入口:访问 `/#/admin` 输入令牌后显示"知识库管理"页签
- 请求头 `x-admin-token` 校验,无效返回 401

## 重构进度

- [x] monorepo 骨架(工程化规范、ESLint、Husky)
- [x] NestJS 后端 + Prisma 7 + PostgreSQL(源项目 7 张表已迁移)
- [x] LangGraph 问答流水线 + SSE 流式协议
- [x] React + Tailwind + Zustand 前端骨架
- [x] 会话持久化(会话/消息 CRUD + 聊天落库 + 越权校验)
- [x] 记忆管理(滑动窗口 + 摘要)/ 响应缓存 / 模型路由
- [x] 知识库模块(切分/向量化/存储/检索,复用妙码学院 ai-engine 实现)
- [x] 知识库灌入 Qdrant(Markdown 切分 + text-embedding-v3,150 块)
- [x] 部署 Docker 化(应用镜像 + Compose 一键部署)
- [x] 知识库管理界面(上传/更新/删除简历 .md,覆盖式入库,幂等跳过)
- [x] 管理员权限(ADMIN_TOKEN 守卫 + #/admin 隐藏入口,失败关闭)
- [ ] 访问控制(邮箱验证码 / 公司名登录)迁入
- [ ] 语音(阿里云 NLS)迁入
- [ ] MCP 服务端迁入
- [ ] 简历页与数字人组件迁入

工程规范见 [AGENTS.md](./AGENTS.md) 与 [ENGINEERING.md](./ENGINEERING.md)。

- 技术选型分析:[docs/TECH-SELECTION.md](./docs/TECH-SELECTION.md)
- 部署与 CI/CD 方案:[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)
- 测试体系:[docs/TESTING.md](./docs/TESTING.md)
- E2E 参考实现拆解:[docs/E2E-REFERENCE.md](./docs/E2E-REFERENCE.md)

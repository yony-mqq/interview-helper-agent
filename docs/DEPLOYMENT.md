# interview-agent 部署与 CI/CD 方案

> 状态:方案已定稿,待执行(2026-12-03)
> 用途:在另一个会话中执行生产部署与流水线搭建,本文档自包含所需全部上下文

---

## 一、现状盘点

### 1.1 应用现状

- 全栈 monorepo(pnpm workspace):`apps/webapp`(React+Vite)、`apps/api-server`(NestJS 11 + Prisma 7)、`packages/ai-engine`(LangChain/LangGraph)
- 已具备完整 Dockerfile(多阶段构建)与 `docker/docker-compose.yml`(postgres + qdrant + `--profile app` 应用服务)
- **当前仅本地 Docker 运行,未上云**;本地端口:postgres 5434、qdrant 6337、api 3002、web 8080(5432/6333/6335 被机器上其他项目占用,已避让)

### 1.2 原生产环境(旧项目,待替换)

- 前端:阿里云 OSS(bucket `mqq-resume`)+ CDN,访问地址 `https://www.mqqyony.xyz/app/resume/`
- 后端:阿里云轻量应用服务器,`api.mqqyony.xyz`,Nginx + PM2,Releases/软链版本管理
- 域名 `mqqyony.xyz` 已 ICP 备案

### 1.3 关键运行时依赖

| 服务          | 用途                             | 备注                                        |
| ------------- | -------------------------------- | ------------------------------------------- |
| PostgreSQL 16 | 会话/消息/摘要/缓存/知识库元数据 | Prisma 7 管理迁移                           |
| Qdrant        | 简历知识库向量(150 块,14 文档)   | 客户端锁 1.16.2,`checkCompatibility: false` |
| DashScope API | 千问模型 + embedding             | 需要 DASHSCOPE_API_KEY                      |

---

## 二、目标架构

```
用户浏览器
   │
   ├─① 静态页面 ──→ 阿里云 OSS(存 dist)──→ CDN + HTTPS
   │                 www.mqqyony.xyz/app/resume/
   │
   └─② API 请求 ──→ https://api.mqqyony.xyz (443)
                      │
                 轻量服务器 nginx(SSL 终结)
                      │ 反代 127.0.0.1:3002(proxy_buffering off,SSE)
                      ▼
                 Docker Compose
                 ├─ api-server(Nest 镜像)
                 ├─ postgres:16(仅 Docker 内网,不暴露端口)
                 └─ qdrant(仅 Docker 内网,不暴露端口)
                 数据卷:postgres_data / qdrant_data
```

原则:

- 前端纯静态(无 SSR),沿用 OSS+CDN 模式
- 后端用 Docker Compose 管理三服务;镜像 tag = 版本,替代旧的 releases/软链机制
- Postgres/Qdrant 永不暴露公网端口;安全组只开 80/443/22
- 服务器建议 2C4G(2C2G 可运行但吃紧)

---

## 三、服务器准备(一次性)

1. 安装 Docker + Compose 插件
2. 创建部署目录 `/opt/interview-agent/`
3. 安全组:仅开放 80、443、22(22 建议限源 IP)
4. nginx 安装(若未装)+ `api.mqqyony.xyz` SSL 证书(阿里云免费证书即可)
5. 准备 `/opt/interview-agent/.env`(见第九节清单),权限 `chmod 600`

---

## 四、生产 Compose(在服务器上创建 `/opt/interview-agent/docker-compose.yml`)

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: interview-agent-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-postgres}
      POSTGRES_DB: interview_agent
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U postgres -d interview_agent']
      interval: 5s
      timeout: 3s
      retries: 10
    # 不暴露端口:仅 Docker 内网可访问

  qdrant:
    image: qdrant/qdrant:latest
    container_name: interview-agent-qdrant
    restart: unless-stopped
    volumes:
      - qdrant_data:/qdrant/storage
    healthcheck:
      test: ['CMD-SHELL', "bash -c ':> /dev/tcp/127.0.0.1/6333' || exit 1"]
      interval: 5s
      timeout: 3s
      retries: 10

  api-server:
    image: ${API_IMAGE:-interview-agent-api:latest} # ACR 地址或本地构建
    container_name: interview-agent-api
    restart: unless-stopped
    env_file: .env
    environment:
      DATABASE_URL: postgresql://postgres:${POSTGRES_PASSWORD:-postgres}@postgres:5432/interview_agent
      QDRANT_URL: http://qdrant:6333
      API_PORT: '3002'
      NODE_ENV: production
    ports:
      - '127.0.0.1:3002:3002' # 只绑回环,由 nginx 反代
    depends_on:
      postgres:
        condition: service_healthy
      qdrant:
        condition: service_started

volumes:
  postgres_data:
  qdrant_data:
```

要点:

- api-server 镜像启动时自动执行 `prisma migrate deploy`(入口脚本内置),数据库结构随应用版本走
- 镜像来源二选一:本地/CI 构建后推 ACR(推荐),或服务器上 `docker build`

---

## 五、服务器 Nginx(替换/新增站点配置)

```nginx
server {
    listen 80;
    server_name api.mqqyony.xyz;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name api.mqqyony.xyz;

    ssl_certificate     /etc/nginx/ssl/api.mqqyony.xyz.pem;
    ssl_certificate_key /etc/nginx/ssl/api.mqqyony.xyz.key;

    gzip on;
    gzip_types application/json text/plain;

    location /api/ {
        proxy_pass http://127.0.0.1:3002;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Connection '';

        # SSE 必需:关闭缓冲 + 长超时
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
        chunked_transfer_encoding on;
    }
}
```

---

## 六、首次部署流程

### 6.1 后端

```bash
# 方式一(推荐):镜像由本地/CI 推到 ACR,服务器只 pull
docker login --username=<阿里云账号> registry.cn-beijing.aliyuncs.com
# /opt/interview-agent/.env 里设置 API_IMAGE=registry.cn-beijing.aliyuncs.com/<命名空间>/interview-agent-api:<tag>
cd /opt/interview-agent && docker compose up -d

# 方式二:服务器上构建(需要服务器把代码拉下来)
git clone <gitee 仓库> /opt/interview-agent-src
cd /opt/interview-agent-src
docker build -f apps/api-server/Dockerfile -t interview-agent-api:latest .
# compose 中 API_IMAGE=interview-agent-api:latest
```

验证:`curl -k https://api.mqqyony.xyz/api/health` → `{"status":"ok"}`;`docker logs interview-agent-api` 确认迁移执行。

### 6.2 知识库初始化(首次)

服务器不暴露 Qdrant 端口,**通过管理界面上传**:

1. 打开 `https://www.mqqyony.xyz/app/resume/#/admin`,输入 ADMIN_TOKEN 进入知识库管理
2. 多选仓库 `knowledge/` 目录下 14 个 .md 文件上传(自动切分+向量化)

### 6.3 前端(OSS)

```bash
# 在仓库根目录构建(两个变量决定生产行为)
VITE_BASE_PATH=/app/resume/ \
VITE_API_BASE_URL=https://api.mqqyony.xyz/api \
pnpm --filter @aiflow/webapp build

# 上传(覆盖式)
ossutil cp -rf apps/webapp/dist/ oss://mqq-resume/app/resume/

# 可选:刷新 CDN 缓存(重点刷 index.html)
# aliyun cdn RefreshObjectCaches --ObjectPath "https://www.mqqyony.xyz/app/resume/index.html"
```

缓存策略:`index.html` 设 no-cache/短缓存;`assets/*` 带 hash 可长缓存(30 天)。

---

## 七、回滚

- **后端**:镜像打双 tag(`latest` + git 短哈希)。回滚 = 旧哈希重新打 latest 后 `docker compose up -d`:
  ```bash
  docker tag registry.../interview-agent-api:<旧哈希> registry.../interview-agent-api:latest
  docker compose up -d api-server
  ```
  注意:Prisma 迁移只能前进不能回退,涉及破坏性 schema 变更时要先备份数据库
- **前端**:沿用旧项目 OSS `versions/` 目录模式,或开启 OSS 版本控制;回滚 = 重新上传旧产物

## 八、备份(建议配置)

```bash
# /opt/interview-agent/backup.sh(加入 crontab,每日执行)
docker exec interview-agent-postgres pg_dump -U postgres interview_agent | gzip > /backup/pg_$(date +%F).sql.gz
curl -s -X POST http://localhost:6333/collections/interview_knowledge/snapshots  # qdrant 快照(容器内网)
# 保留最近 14 份
```

---

## 九、环境变量与密钥清单

服务器 `/opt/interview-agent/.env`(chmod 600,不入库):

| 变量                                   | 说明                                                   | 必填        |
| -------------------------------------- | ------------------------------------------------------ | ----------- |
| `DASHSCOPE_API_KEY`                    | 千问/DashScope 密钥                                    | ✅          |
| `ADMIN_TOKEN`                          | 知识库管理接口令牌(长随机串,如 `openssl rand -hex 24`) | ✅ 公网必填 |
| `POSTGRES_PASSWORD`                    | 数据库密码(生产改掉默认值)                             | ✅          |
| `LLM_MODEL_PRIMARY` / `LLM_MODEL_FAST` | qwen-plus / qwen-flash                                 | 可选        |
| `EMBEDDING_MODEL`                      | text-embedding-v3                                      | 可选        |
| `KNOWLEDGE_BASE_ID`                    | 默认 interview-resume                                  | 可选        |
| 语音相关                               | ALIYUN_AK_ID 等(功能未迁入,暂不需要)                   | —           |

CI 平台需要的 Secrets:OSS_ACCESS_KEY_ID/SECRET、ACR 用户名/密码、SERVER_HOST/USER/SSH_KEY。

---

## 十、CI/CD 方案(三选一)

### 方案 A:GitHub Actions(推荐,仓库需镜像到 GitHub 私有库)

- 私有仓库免费额度 **2000 分钟/月**(Linux 1 倍系数);本项目一次发布约 5-7 分钟,每月可发布 280+ 次
- **公开仓库才不限分钟,但本项目必须私有**(妙码授权不可开源 + 简历隐私)

```yaml
# .github/workflows/deploy.yml(骨架,push main 触发)
name: deploy
on:
  push:
    branches: [main]

jobs:
  frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint && pnpm typecheck && pnpm test
      - run: pnpm --filter @aiflow/webapp build
        env:
          VITE_BASE_PATH: /app/resume/
          VITE_API_BASE_URL: https://api.mqqyony.xyz/api
      - uses: manyuanrong/setup-ossutil@v3.0
        with:
          endpoint: oss-cn-beijing.aliyuncs.com
          access-key-id: ${{ secrets.OSS_ACCESS_KEY_ID }}
          access-key-secret: ${{ secrets.OSS_ACCESS_KEY_SECRET }}
      - run: ossutil cp -rf apps/webapp/dist/ oss://mqq-resume/app/resume/

  backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: registry.cn-beijing.aliyuncs.com
          username: ${{ secrets.ACR_USERNAME }}
          password: ${{ secrets.ACR_PASSWORD }}
      - uses: docker/build-push-action@v6
        with:
          context: .
          file: apps/api-server/Dockerfile
          push: true
          tags: |
            registry.cn-beijing.aliyuncs.com/${{ secrets.ACR_NAMESPACE }}/interview-agent-api:latest
            registry.cn-beijing.aliyuncs.com/${{ secrets.ACR_NAMESPACE }}/interview-agent-api:${{ github.sha }}
      - uses: appleboy/ssh-action@v1
        with:
          host: ${{ secrets.SERVER_HOST }}
          username: ${{ secrets.SERVER_USER }}
          key: ${{ secrets.SERVER_SSH_KEY }}
          script: |
            cd /opt/interview-agent
            docker compose pull api-server
            docker compose up -d api-server
```

### 方案 B:Gitee Go(代码只留 Gitee 时)

- 仓库内 `.workflow/` 目录放流水线配置(语法为 Gitee DSL,非 Actions 语法)
- 免费构建额度有限(以 Gitee 现行政策为准),构建机在国内、离阿里云近
- 步骤逻辑与方案 A 相同:测试 → 构建 → 传 OSS / 推 ACR → SSH 重启

### 方案 C:本地一键部署脚本(起步最快,零平台依赖)

```
bash deploy/deploy-all.sh
  ├─ 前端构建 → ossutil 上传
  └─ 后端 docker build → 推 ACR → ssh 服务器 compose pull + up
```

- 优点:5 分钟搭好、不占平台额度;缺点:依赖本机在线、无测试门禁
- 建议:**先 C 跑通链路,稳定后升级 A 或 B**;三者构建逻辑同一套,可平滑迁移

---

## 十一、上线前检查清单

- [ ] 服务器 Docker 环境 + `/opt/interview-agent/.env` 就绪(含 ADMIN_TOKEN)
- [ ] `api.mqqyony.xyz` 证书配置,`curl https://api.mqqyony.xyz/api/health` 通过
- [ ] 知识库经管理界面灌入完成,聊天检索命中正常
- [ ] 前端 `/#/admin` 隐藏入口 + 令牌验证可用;未带令牌调 `/api/knowledge/documents` 返回 401
- [ ] 旧项目下线安排(域名切换、旧服务器保留观察期)
- [ ] 备份脚本 + crontab 生效
- [ ] (后续)CORS 从 `*` 收紧为 `www.mqqyony.xyz` 白名单

## 十二、已知坑位(踩过的)

1. **Prisma 7**:`datasource.url` 已移出 schema,在 `prisma.config.ts`;客户端用 `@prisma/adapter-pg` 驱动适配器;生成物在 `src/generated/prisma`(不入库)
2. **Qdrant 版本**:客户端锁 `@qdrant/js-client-rest@1.16.2`(与参考实现一致),服务端 latest,构造时 `checkCompatibility: false`
3. **镜像构建网络**:Dockerfile 内已设 `registry.npmmirror.com`,国内构建稳定
4. **DashScope embedding**:单批最多 10 条,`QwenEmbeddingService` 内已分批
5. **本地端口**:机器上多项目并存,本地开发用 5434/6337/6338,勿与 5432/6333/6335 混淆
6. **知识库接口**:已受 ADMIN_TOKEN 保护;`ADMIN_TOKEN` 未配置时管理接口全部拒绝(失败关闭)

# 部署资产与运维手册

本目录是 `docs/DEPLOYMENT.md` 中「方案 A:GitHub Actions」的落地实现。
方案文档讲**为什么这么做**,本目录放**实际跑的文件**,两者不一致时以本目录为准并请同步更新文档。

## 一、文件清单

| 文件                              | 作用                                                                                            | 谁在用         |
| --------------------------------- | ----------------------------------------------------------------------------------------------- | -------------- |
| `../.github/workflows/deploy.yml` | 生产发布流水线:质量门禁 → 前端上 OSS / 后端推 ACR → SSH 重启 → 健康检查                         | GitHub Actions |
| `docker-compose.prod.yml`         | 生产 Compose 真源,CI 每次发布同步为服务器上的 `/opt/interview-agent/docker-compose.yml`         | 服务器         |
| `docker-compose.debug.yml`        | 调试覆盖配置:数据库仅绑定服务器回环地址,供本地经 SSH 隧道访问                                   | 服务器         |
| `nginx/api.mqqyony.xyz.conf`      | nginx 站点配置:SSL 终结 + `/api/` 反代 + SSE 关缓冲 + 20m 上传体积;由 compose 挂载进 nginx 容器 | 服务器(容器)   |
| `server-init.sh`                  | 服务器一次性初始化(幂等):装 Docker、建目录、生成 `.env` 模板、检查必填项                        | 服务器         |
| `backup.sh`                       | PostgreSQL 逻辑备份 + Qdrant 集合快照,各保留最近 14 份                                          | 服务器 crontab |
| `deploy-all.sh`                   | 方案 C:本地一键部署兜底,链路与 CI 完全一致                                                      | 本机           |
| `deploy.local.env`                | (不入库)本地部署脚本的密钥与服务器地址                                                          | 本机           |

## 二、发布链路

```
push main / Actions 手动触发
      │
      ├─ preflight  校验 8 个 Secrets 是否齐全,缺哪个报哪个
      ├─ quality    pnpm lint + typecheck + test(失败即中止,不发版)
      ├─ frontend   Vite 构建(VITE_BASE_PATH / VITE_API_BASE_URL)→ ossutil 上传 OSS → 缓存头 → 首页探活
      └─ backend    docker build → 推 ACR(latest + commit sha 双 tag)
                    → scp compose/backup.sh/nginx/ → ssh: compose pull + up -d api-server nginx
                    → nginx 容器由 compose 挂载站点配置启动(SSL 终结 + /api/ 反代)
                    → curl https://api.mqqyony.xyz/api/health 探活(最多重试 6 次)
```

镜像 tag 用不可变的 commit sha,服务器上 `.deployed-image` 文件记录当前在跑的镜像,便于回滚。
数据库迁移由镜像入口脚本 `apps/api-server/docker-entrypoint.sh` 在启动前执行 `prisma migrate deploy`。

## 三、上线前置条件

### 1. GitHub 仓库 Secrets(仓库 → Settings → Secrets and variables → Actions)

| Secret                                        | 说明                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` | 上传前端产物到 bucket `mqq-resume`,建议用只有该 bucket 写权限的 RAM 子账号                   |
| `ACR_USERNAME` / `ACR_PASSWORD`               | 推镜像到 `crpi-xzi35ij8xy0sbok4.cn-beijing.personal.cr.aliyuncs.com`(ACR 控制台设置固定密码) |
| `ACR_NAMESPACE`                               | ACR 命名空间名,镜像最终为 `<registry>/<namespace>/interview-agent-api:<tag>`                 |
| `SERVER_HOST`                                 | 轻量服务器公网 IP 或域名                                                                     |
| `SERVER_USER`                                 | SSH 用户,需能执行 `docker`(在 docker 组内或用 root)                                          |
| `SERVER_SSH_KEY`                              | 该用户的 SSH **私钥**全文(含首尾 BEGIN/END 行)                                               |

仓库必须是 **private**(简历数据与授权限制)。域名、bucket、路径等常量写在 `deploy.yml` 顶部 `env:`,换环境改那里。

### 2. 阿里云侧

- ACR 个人版:创建命名空间(建议私有)+ 镜像仓库 `interview-agent-api`。
- OSS:bucket `mqq-resume`,endpoint `oss-cn-beijing`,前端产物路径 `app/resume/`;建议开启静态网站托管并由 CDN(`www.mqqyony.xyz`)回源。
- CDN 缓存规则:`/app/resume/index.html` 设为不缓存或跟随源站,`/app/resume/assets/*` 可长缓存(产物文件名带 hash)。
- 证书:为 `api.mqqyony.xyz` 申请免费证书,下载 nginx 版,放到仓库 `deploy/nginx/ssl/` 下的 `api.mqqyony.xyz.pem` 与 `.key`(CI 同步后由 compose 挂载进 nginx 容器的 `/etc/nginx/ssl/`)。
- 安全组:只开 80 / 443 / 22(22 建议限制来源 IP);**不要**开放 5432 / 6333。

### 3. 服务器初始化

```bash
# 把仓库里两个文件传上去(或 git clone 到临时目录后复制)
scp deploy/server-init.sh root@<服务器IP>:/root/
ssh root@<服务器IP>
bash /root/server-init.sh          # 幂等,可重复执行
vi /opt/interview-agent/.env       # 填 DASHSCOPE_API_KEY / ADMIN_TOKEN / POSTGRES_PASSWORD
# ADMIN_TOKEN 与 POSTGRES_PASSWORD 建议:openssl rand -hex 24
docker login --username=<阿里云账号> crpi-xzi35ij8xy0sbok4.cn-beijing.personal.cr.aliyuncs.com   # 必须用 CI 的同一个 SSH 用户
# Nginx 已容器化接管:配置由 CI 同步、由 compose 挂载并启动,不再手动 cp 到 /etc/nginx。
# 上线前先释放宿主机 80 / 443,停掉宝塔面板或系统自带的 nginx,避免与 nginx 容器端口冲突:
systemctl stop nginx && systemctl disable nginx    # 宝塔环境请在面板里停止 Nginx 服务
```

`POSTGRES_PASSWORD` 只用字母数字(如 hex 串),含 `@ : /` 会破坏 Compose 里拼接的连接串。
规格建议 2C4G;2C2G 可运行但 postgres + qdrant + node 同时跑会吃紧,必要时加 swap。

## 四、首次上线步骤

1. 确认管理员鉴权相关代码已合入 `main`(知识库接口必须有 `ADMIN_TOKEN` 守卫,否则等于公网裸奔)。
2. 完成上面第三节全部准备。
3. push 到 `main`,或在 Actions → deploy → Run workflow 选 `all` 手动触发。
4. 看流水线四个 job 全绿;`backend` 的健康检查步骤会打印 `{"status":"ok"}`。
5. 灌入知识库:打开 `https://www.mqqyony.xyz/app/resume/#/admin`,输入 `ADMIN_TOKEN`,多选上传仓库 `knowledge/` 目录下 14 个 `.md`。
6. 走一遍验收清单(见第六节)。
7. 配置备份 crontab:
   ```bash
   chmod +x /opt/interview-agent/backup.sh
   /opt/interview-agent/backup.sh          # 先手动跑一次确认能出文件
   crontab -e
   # 30 3 * * * /opt/interview-agent/backup.sh >> /var/log/interview-agent-backup.log 2>&1
   ```

## 五、日常发布与回滚

**发布**:合代码到 `main` 即自动发布。只改文档(`docs/`、`Specs/`、`*.md`)不会触发。

**只发一端**:Actions → deploy → Run workflow → `target` 选 `frontend` 或 `backend`。

**回滚后端**(Prisma 迁移只能前进,涉及破坏性 schema 变更前先跑 `backup.sh`):

```bash
# 方式一:CI 回滚 —— Run workflow 时 image_tag 填旧的 commit sha(不会重新构建,直接用已有镜像)
# 方式二:服务器手工回滚
ssh <用户>@<服务器IP>
cd /opt/interview-agent
cat .deployed-image                                   # 看当前在跑哪个镜像
export API_IMAGE=crpi-xzi35ij8xy0sbok4.cn-beijing.personal.cr.aliyuncs.com/<ns>/interview-agent-api:<旧 sha>
docker compose up -d api-server
```

**回滚前端**:重新上传旧产物(建议发版前保留上一份 `dist`,或在 OSS 上开启版本控制)。

## 六、验收清单

```bash
curl https://api.mqqyony.xyz/api/health                          # {"status":"ok",...}
curl -o /dev/null -w '%{http_code}\n' https://api.mqqyony.xyz/api/knowledge/documents   # 401(未带令牌必须拒绝)
curl -H "x-admin-token: <ADMIN_TOKEN>" https://api.mqqyony.xyz/api/knowledge/documents  # 200
curl -o /dev/null -w '%{http_code}\n' https://www.mqqyony.xyz/app/resume/index.html     # 200
ssh <用户>@<服务器IP> 'cd /opt/interview-agent && docker compose ps && docker logs --tail 50 interview-agent-api'
```

浏览器侧:打开前端发一条消息,确认 SSE 流式逐字输出不断流;`/#/admin` 输入令牌能进知识库管理,退出后 tab 消失。

## 七、本地兜底部署(方案 C)

CI 不可用或需要紧急发版时:

```bash
cat > deploy/deploy.local.env <<'ENV'
OSS_ACCESS_KEY_ID=...
OSS_ACCESS_KEY_SECRET=...
ACR_NAMESPACE=...
ACR_USERNAME=...
ACR_PASSWORD=...
SERVER_HOST=...
SERVER_USER=...
SERVER_SSH_KEY=/Users/xxx/.ssh/id_rsa
ENV
chmod 600 deploy/deploy.local.env      # 已被 deploy/.gitignore 忽略,不要提交

bash deploy/deploy-all.sh              # 前后端都发
bash deploy/deploy-all.sh frontend     # 只发前端
bash deploy/deploy-all.sh backend      # 只发后端
```

依赖本机 `docker`、`ossutil`、`ssh`;Apple Silicon 上脚本已默认 `--platform linux/amd64` 交叉构建。

## 八、常见问题

| 现象                                           | 原因与处理                                                                                                                   |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 流水线 preflight 失败                          | 按报错提示补齐 Secrets                                                                                                       |
| `pnpm install --frozen-lockfile` 失败          | `pnpm-lock.yaml` 与 `package.json` 不同步,本地改依赖后忘了提交锁文件                                                         |
| 推 ACR 报 `denied`                             | 命名空间名不对,或 ACR 密码不是「固定密码」而是临时令牌                                                                       |
| 服务器 `docker compose pull` 报 unauthorized   | 部署用户没执行过 `docker login`,或登录用的不是同一个 SSH 用户                                                                |
| nginx 容器起不来报 `port is already allocated` | 宿主机 80/443 被宝塔或系统 nginx 占用:先 `systemctl stop nginx && systemctl disable nginx` 再 `docker compose up -d nginx`   |
| 健康检查一直失败                               | `docker logs interview-agent-api` 看:多为 `.env` 缺 `DASHSCOPE_API_KEY`、`POSTGRES_PASSWORD` 含特殊字符、或证书/nginx 未生效 |
| 前端页面 404 或资源 403                        | OSS 路径与 `VITE_BASE_PATH` 不一致;检查产物是否在 `oss://mqq-resume/app/resume/` 下                                          |
| 发版后页面还是旧的                             | CDN 缓存了 `index.html`,去 CDN 控制台刷新该 URL,或把缓存规则设为跟随源站                                                     |
| 上传大文档报 413                               | nginx `client_max_body_size` 太小,本目录配置已设为 20m,确认服务器上用的是这份                                                |
| 流式回答卡住不出字                             | nginx 未关 `proxy_buffering`,或走了别的反代层                                                                                |
| 服务器内存不足容器被杀                         | 升配到 2C4G,或给 qdrant 加内存限制并加 swap                                                                                  |

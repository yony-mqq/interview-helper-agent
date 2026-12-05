
#!/usr/bin/env bash
# 服务器一次性初始化(幂等,可重复执行):Docker + 目录 + .env 模板。
# 用法:把本文件传到服务器后以 root 执行   bash server-init.sh
# 不做的事:不改 nginx、不动旧项目、不写任何真实密钥。
set -euo pipefail

DEPLOY_DIR="${DEPLOY_DIR:-/opt/interview-agent}"
BACKUP_DIR="${BACKUP_DIR:-/backup}"
ACR_REGISTRY="${ACR_REGISTRY:-crpi-xzi35ij8xy0sbok4.cn-beijing.personal.cr.aliyuncs.com}"

echo "[init] 1/4 检查 Docker 环境"
if ! command -v docker >/dev/null 2>&1; then
  echo "[init]     未检测到 Docker,使用阿里云镜像源安装..."
  curl -fsSL https://get.docker.com | bash -s -- --mirror Aliyun
  systemctl enable --now docker
fi
echo "[init]     $(docker --version)"
if docker compose version >/dev/null 2>&1; then
  echo "[init]     $(docker compose version --short 2>/dev/null || echo 'compose 插件已安装')"
else
  echo "[init]     ❌ 缺少 compose 插件,请先安装 docker-compose-plugin 后重跑"
  exit 1
fi

echo "[init] 2/4 创建目录 $DEPLOY_DIR 与 $BACKUP_DIR"
mkdir -p "$DEPLOY_DIR" "$BACKUP_DIR"

echo "[init] 3/4 准备 .env(已存在则不覆盖)"
if [ ! -f "$DEPLOY_DIR/.env" ]; then
  cat > "$DEPLOY_DIR/.env" <<'ENV'
# ── 必填:三项都要填,否则服务起不来或管理接口全部拒绝 ──
DASHSCOPE_API_KEY=
ADMIN_TOKEN=
POSTGRES_PASSWORD=

# ── 镜像(CI 发布时会用环境变量覆盖,这里保持默认即可)──
API_IMAGE=interview-agent-api:latest

# ── 模型与知识库 ──
DASHSCOPE_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1
LLM_MODEL_PRIMARY=qwen-plus
LLM_MODEL_FAST=qwen-flash
EMBEDDING_MODEL=text-embedding-v3
RERANK_MODEL=gte-rerank
QDRANT_COLLECTION=interview_knowledge
KNOWLEDGE_BASE_ID=interview-resume

NODE_ENV=production
ENV
  echo "[init]     已生成模板,请填写三项必填值(随机串可用 openssl rand -hex 24)"
else
  echo "[init]     已存在,保持原内容不变"
fi
chmod 600 "$DEPLOY_DIR/.env"

echo "[init] 4/4 检查必填项"
missing=""
for key in DASHSCOPE_API_KEY ADMIN_TOKEN POSTGRES_PASSWORD; do
  if ! grep -q "^${key}=.\+" "$DEPLOY_DIR/.env"; then missing="$missing $key"; fi
done
if [ -n "$missing" ]; then
  echo "[init]     ⚠️ 仍未填写:$missing"
else
  echo "[init]     ✅ 必填项齐全"
fi

cat <<TIP

──────────────── 后续手动步骤 ────────────────
1) 拉取镜像需要登录 ACR(必须用 CI 部署时的同一个 SSH 用户执行,凭据存到该用户的 ~/.docker/config.json):
     docker login --username=<阿里云账号> $ACR_REGISTRY
2) 配置 nginx 站点(已改为容器化接管,不再手动 cp 到 /etc/nginx):
     - 站点配置与证书都由仓库 deploy/nginx/ 提供,CI 每次发布同步到 /opt/interview-agent/nginx/,
       再由 docker compose 挂载进 nginx 容器并启动,无需在本机 nginx 里 reload。
     - 证书放仓库 deploy/nginx/ssl/ 下的 api.mqqyony.xyz.pem 与 .key(容器内映射到 /etc/nginx/ssl/)。
     - 上线前先释放宿主机 80 / 443,避免与 nginx 容器端口冲突:
         systemctl stop nginx && systemctl disable nginx   # 宝塔环境请在面板里停止 Nginx 服务
     - Nginx 由 CI 启动;若需手动验证:cd /opt/interview-agent && docker compose up -d nginx
3) 云安全组仅开放 80 / 443 / 22(22 建议限制来源 IP);确认 Postgres/Qdrant 端口未对公网开放。
4) 备份定时任务:
     chmod +x $DEPLOY_DIR/backup.sh
     crontab -e  →  30 3 * * * $DEPLOY_DIR/backup.sh >> /var/log/interview-agent-backup.log 2>&1
5) 发布由 GitHub Actions 完成;首次发布后验证:
     curl https://api.mqqyony.xyz/api/health
──────────────────────────────────────────────
TIP
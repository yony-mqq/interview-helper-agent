#!/usr/bin/env bash
# 方案 C:本地一键部署(CI 不可用时的兜底,链路与 .github/workflows/deploy.yml 一致)
#   前端 → 构建 → 上传 OSS
#   后端 → 本地构建镜像 → 推 ACR → 同步 compose → SSH 服务器 pull + up → 健康检查
#
# 用法:
#   bash deploy/deploy-all.sh              # 前后端都发
#   bash deploy/deploy-all.sh frontend     # 只发前端
#   bash deploy/deploy-all.sh backend      # 只发后端
#
# 配置来源:环境变量,或 deploy/deploy.local.env(已 gitignore,不要提交)。
# 必需:OSS_ACCESS_KEY_ID / OSS_ACCESS_KEY_SECRET / ACR_NAMESPACE / ACR_USERNAME / ACR_PASSWORD
#       SERVER_HOST / SERVER_USER / SERVER_SSH_KEY(私钥文件路径)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
if [ -f "$SCRIPT_DIR/deploy.local.env" ]; then
  set -a
  # shellcheck source=/dev/null
  . "$SCRIPT_DIR/deploy.local.env"
  set +a
fi

# 默认值与 CI 保持一致,改动请两处同步
OSS_ENDPOINT="${OSS_ENDPOINT:-oss-cn-beijing.aliyuncs.com}"
OSS_BUCKET="${OSS_BUCKET:-mqq-resume}"
OSS_PREFIX="${OSS_PREFIX:-app/resume}"
VITE_BASE_PATH="${VITE_BASE_PATH:-/app/resume/}"
VITE_API_BASE_URL="${VITE_API_BASE_URL:-https://api.mqqyony.xyz/api}"
ACR_REGISTRY="${ACR_REGISTRY:-crpi-xzi35ij8xy0sbok4.cn-beijing.personal.cr.aliyuncs.com}"
API_HEALTH_URL="${API_HEALTH_URL:-https://api.mqqyony.xyz/api/health}"
DEPLOY_DIR="${DEPLOY_DIR:-/opt/interview-agent}"
# 本机若是 Apple Silicon,必须交叉编译出服务器架构的镜像
PLATFORM="${PLATFORM:-linux/amd64}"

DO_FRONTEND=1
DO_BACKEND=1
case "${1:-all}" in
  all) ;;
  frontend) DO_BACKEND=0 ;;
  backend) DO_FRONTEND=0 ;;
  *)
    echo "用法:bash deploy/deploy-all.sh [all|frontend|backend]"
    exit 2
    ;;
esac

require() {
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      echo "❌ 缺少环境变量 $name(可写入 deploy/deploy.local.env)"
      exit 1
    fi
  done
}

GIT_SHA="$(git -C "$REPO_ROOT" rev-parse HEAD)"
IMAGE_TAG="${IMAGE_TAG:-$GIT_SHA}"

if [ "$DO_FRONTEND" = 1 ]; then
  require OSS_ACCESS_KEY_ID OSS_ACCESS_KEY_SECRET
  command -v ossutil >/dev/null 2>&1 || { echo "❌ 未安装 ossutil(或不在 PATH)"; exit 1; }
  echo "→ [1/2] 构建前端(base=$VITE_BASE_PATH api=$VITE_API_BASE_URL)"
  (cd "$REPO_ROOT" && VITE_BASE_PATH="$VITE_BASE_PATH" VITE_API_BASE_URL="$VITE_API_BASE_URL" pnpm --filter @aiflow/webapp build)
  echo "→ [1/2] 上传 OSS oss://$OSS_BUCKET/$OSS_PREFIX/"
  ossutil cp -rf "$REPO_ROOT/apps/webapp/dist/" "oss://$OSS_BUCKET/$OSS_PREFIX/" \
    -e "$OSS_ENDPOINT" -i "$OSS_ACCESS_KEY_ID" -k "$OSS_ACCESS_KEY_SECRET"
  echo "✅ 前端已发布:$VITE_API_BASE_URL 对应的页面路径 /$OSS_PREFIX/"
fi

if [ "$DO_BACKEND" = 1 ]; then
  require ACR_NAMESPACE ACR_USERNAME ACR_PASSWORD SERVER_HOST SERVER_USER
  SERVER_SSH_KEY="${SERVER_SSH_KEY:-$HOME/.ssh/id_rsa}"
  [ -f "$SERVER_SSH_KEY" ] || { echo "❌ SSH 私钥不存在:$SERVER_SSH_KEY"; exit 1; }
  IMAGE_REPO="$ACR_REGISTRY/$ACR_NAMESPACE/interview-agent-api"

  echo "→ [2/2] 构建镜像 $IMAGE_REPO:$IMAGE_TAG($PLATFORM)"
  docker build --platform "$PLATFORM" -f "$REPO_ROOT/apps/api-server/Dockerfile" \
    -t "$IMAGE_REPO:$IMAGE_TAG" -t "$IMAGE_REPO:latest" "$REPO_ROOT"

  echo "→ [2/2] 登录并推送 ACR"
  printf '%s' "$ACR_PASSWORD" | docker login --username "$ACR_USERNAME" --password-stdin "$ACR_REGISTRY"
  docker push "$IMAGE_REPO:$IMAGE_TAG"
  docker push "$IMAGE_REPO:latest"

  echo "→ [2/2] 同步 compose、调试覆盖与备份脚本到 $SERVER_HOST:$DEPLOY_DIR"
  scp -i "$SERVER_SSH_KEY" -o StrictHostKeyChecking=accept-new \
    "$SCRIPT_DIR/docker-compose.prod.yml" "$SERVER_USER@$SERVER_HOST:$DEPLOY_DIR/docker-compose.yml"
  scp -i "$SERVER_SSH_KEY" \
    "$SCRIPT_DIR/docker-compose.debug.yml" "$SERVER_USER@$SERVER_HOST:$DEPLOY_DIR/docker-compose.debug.yml"
  scp -i "$SERVER_SSH_KEY" "$SCRIPT_DIR/backup.sh" "$SERVER_USER@$SERVER_HOST:$DEPLOY_DIR/backup.sh"

  echo "→ [2/2] 服务器拉取镜像并重启 api-server"
  # 这里刻意不加引号:DEPLOY_DIR / IMAGE_REPO / IMAGE_TAG 需要在本机展开后再交给服务器执行
  # shellcheck disable=SC2087
  ssh -i "$SERVER_SSH_KEY" "$SERVER_USER@$SERVER_HOST" bash -s <<REMOTE
set -e
cd "$DEPLOY_DIR"
chmod +x backup.sh
test -f docker-compose.debug.yml
export API_IMAGE='$IMAGE_REPO:$IMAGE_TAG'
export COMPOSE_FILE="docker-compose.yml:docker-compose.debug.yml"
docker compose pull api-server
docker compose up -d api-server
echo "\$API_IMAGE" > .deployed-image
docker image prune -f > /dev/null
docker compose ps
REMOTE

  echo "→ 健康检查 $API_HEALTH_URL"
  for i in 1 2 3 4 5 6; do
    # 先取回响应体再判断:pipefail 下 curl | grep -q 会因 SIGPIPE 误判失败
    body="$(curl -fsS -m 10 "$API_HEALTH_URL" 2>/dev/null || true)"
    case "$body" in
      *'"status":"ok"'*)
        echo "✅ 后端已上线:$IMAGE_REPO:$IMAGE_TAG($body)"
        exit 0
        ;;
    esac
    echo "  第 $i 次探活未通过(响应:${body:-空}),等待 10s..."
    sleep 10
  done
  echo "❌ 健康检查失败,请登录服务器执行:docker logs interview-agent-api"
  exit 1
fi

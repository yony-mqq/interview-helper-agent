#!/usr/bin/env bash
# 每日备份:PostgreSQL 逻辑备份 + Qdrant 集合快照,各自保留最近 KEEP 份。
# 服务器上执行(CI 会把本文件同步到 /opt/interview-agent/backup.sh)。
# crontab 示例:30 3 * * * /opt/interview-agent/backup.sh >> /var/log/interview-agent-backup.log 2>&1
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backup}"
KEEP="${KEEP:-14}"
PG_CONTAINER="${PG_CONTAINER:-interview-agent-postgres}"
API_CONTAINER="${API_CONTAINER:-interview-agent-api}"
QDRANT_CONTAINER="${QDRANT_CONTAINER:-interview-agent-qdrant}"
PG_DB="${PG_DB:-interview_agent}"
COLLECTION="${QDRANT_COLLECTION:-interview_knowledge}"
STAMP="$(date +%F_%H%M%S)"

mkdir -p "$BACKUP_DIR"
echo "[backup] $(date '+%F %T') 开始,输出目录 $BACKUP_DIR"

# 1) PostgreSQL:容器内 pg_dump,管道压缩后落到宿主机
echo "[backup] 1/3 PostgreSQL → pg_$STAMP.sql.gz"
docker exec "$PG_CONTAINER" pg_dump -U postgres "$PG_DB" | gzip > "$BACKUP_DIR/pg_$STAMP.sql.gz"

# 2) Qdrant:端口不对宿主机开放,借 api 容器在 Docker 内网发起快照请求
#    快照生成在 qdrant 容器内,再 docker cp 出来归档
echo "[backup] 2/3 Qdrant 集合快照($COLLECTION)"
if SNAPSHOT="$(docker exec "$API_CONTAINER" node -e "
fetch('http://qdrant:6333/collections/$COLLECTION/snapshots', { method: 'POST' })
  .then(r => r.json())
  .then(d => {
    if (!d.result || !d.result.name) throw new Error(JSON.stringify(d));
    console.log(d.result.name);
  })
  .catch(e => { console.error(e.message); process.exit(1); });
")"; then
  docker cp "$QDRANT_CONTAINER:/qdrant/snapshots/$COLLECTION/$SNAPSHOT" "$BACKUP_DIR/"
  echo "[backup]     快照已保存:$SNAPSHOT"

  # 归档后删除容器内快照,否则历史快照会一直堆在 qdrant 数据卷里撑满磁盘(失败不阻断)
  if docker exec "$API_CONTAINER" node -e "
fetch('http://qdrant:6333/collections/$COLLECTION/snapshots/$SNAPSHOT', { method: 'DELETE' })
  .then(r => process.exit(r.ok ? 0 : 1))
  .catch(() => process.exit(1));
"; then
    echo "[backup]     已清理容器内快照"
  else
    echo "[backup]     ⚠️ 容器内快照清理失败,请手动检查 $QDRANT_CONTAINER:/qdrant/snapshots/$COLLECTION/"
  fi
else
  # 知识库尚未灌入时集合不存在,不应让整个备份失败
  echo "[backup]     ⚠️ 快照失败(集合可能尚未初始化),已跳过"
fi

# 3) 清理旧备份。文件名都带时间戳,字典序即时间序,倒序排列后保留前 KEEP 份
prune() {
  find "$BACKUP_DIR" -maxdepth 1 -type f -name "$1" 2>/dev/null |
    sort -r | tail -n +$((KEEP + 1)) |
    while IFS= read -r old_file; do
      rm -f "$old_file"
      echo "[backup]     删除过期备份:$(basename "$old_file")"
    done
}
echo "[backup] 3/3 清理旧备份,各保留最近 $KEEP 份"
prune 'pg_*.sql.gz'
prune '*.snapshot'

echo "[backup] 完成"

#!/bin/sh
set -e

# 启动前执行数据库迁移(已提交的迁移历史,不交互式确认)
echo "[entrypoint] prisma migrate deploy..."
./node_modules/.bin/prisma migrate deploy

echo "[entrypoint] starting api-server..."
exec node dist/main.js

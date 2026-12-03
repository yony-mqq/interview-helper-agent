# syntax=docker/dockerfile:1
# api-server 生产镜像:多阶段构建,产物为独立部署目录

# ── 阶段 1:安装依赖(仅复制依赖清单,利用构建缓存)──
FROM node:22-alpine AS deps
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/api-server/package.json apps/api-server/
COPY packages/ai-engine/package.json packages/ai-engine/
RUN corepack prepare pnpm@9.15.9 --activate \
  && pnpm config set registry https://registry.npmmirror.com \
  && pnpm install --frozen-lockfile

# ── 阶段 2:构建 ──
FROM deps AS build
COPY . .
RUN pnpm --filter @aiflow/ai-engine build \
  && pnpm --filter @aiflow/api-server exec prisma generate \
  && pnpm --filter @aiflow/api-server build \
  && pnpm --filter @aiflow/api-server deploy --prod /prod/api-server

# ── 阶段 3:运行时(仅生产依赖)──
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /prod/api-server ./
COPY --from=build /repo/apps/api-server/prisma ./prisma
COPY --from=build /repo/apps/api-server/prisma.config.ts ./prisma.config.ts
COPY apps/api-server/docker-entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh
EXPOSE 3002
ENTRYPOINT ["./entrypoint.sh"]

# syntax=docker/dockerfile:1
# webapp 生产镜像:Vite 构建静态产物,nginx 托管并反代 /api

# ── 阶段 1:构建 ──
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/webapp/package.json apps/webapp/
COPY packages/ai-engine/package.json packages/ai-engine/
RUN corepack prepare pnpm@9.15.9 --activate \
  && pnpm config set registry https://registry.npmmirror.com \
  && pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @aiflow/ai-engine build \
  && pnpm --filter @aiflow/webapp build

# ── 阶段 2:nginx 托管 ──
FROM nginx:alpine AS runtime
COPY apps/webapp/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/webapp/dist /usr/share/nginx/html
EXPOSE 80

# syntax=docker/dockerfile:1
# =============================================================================
# HSK 3.0 APP — rag-api (TN.1). Cùng mẫu với backend/Dockerfile: multi-stage,
# base pin theo digest (linux/amd64 + linux/arm64), chạy bằng user node.
# Context build: ai/services/rag-api/ (xem .dockerignore cùng thư mục).
# =============================================================================

FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build \
    && npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim@sha256:a5f4366e834695d5f363b920c104953a535d3a9864d1bdf74566a0ebe01daee5 AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/migrations ./migrations
COPY --from=build --chown=node:node /app/package.json ./package.json
USER node
EXPOSE 3300

# Migrate KHÔNG chạy tự động khi start. Chạy riêng một lần bằng:
#   docker run --rm <img> node dist/scripts/migrate.js
CMD ["node", "dist/src/main.js"]

# --- Build stage ---
FROM node:22-alpine AS builder

WORKDIR /build

# Build shared queue contract first
COPY deploy-app/deploy-queue/package.json deploy-app/deploy-queue/tsconfig.json ./deploy-queue/
COPY deploy-app/deploy-queue/src ./deploy-queue/src
RUN cd deploy-queue && npm install && npm run build

# Build deploy-worker microservice
COPY deploy-app/deploy-worker/package.json deploy-app/deploy-worker/tsconfig.json ./deploy-worker/
RUN cd deploy-worker && npm install
COPY deploy-app/deploy-worker/src ./deploy-worker/src
RUN cd deploy-worker && npm run build && npm prune --omit=dev

# --- Production runtime stage ---
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /build/deploy-queue/package.json ./deploy-queue/package.json
COPY --from=builder /build/deploy-queue/dist ./deploy-queue/dist
COPY --from=builder /build/deploy-worker/package.json ./deploy-worker/package.json
COPY --from=builder /build/deploy-worker/node_modules ./deploy-worker/node_modules
COPY --from=builder /build/deploy-worker/dist ./deploy-worker/dist

WORKDIR /app/deploy-worker
USER node

CMD ["node", "dist/index.js"]

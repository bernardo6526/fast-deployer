# --- Build stage ---
FROM node:22-alpine AS builder

WORKDIR /build

# Build shared queue contract first
COPY deploy-app/deploy-queue/package.json deploy-app/deploy-queue/tsconfig.json ./deploy-queue/
COPY deploy-app/deploy-queue/src ./deploy-queue/src
RUN cd deploy-queue && npm install && npm run build

# Build deploy-api microservice
COPY deploy-app/deploy-api/package.json deploy-app/deploy-api/tsconfig.json ./deploy-api/
RUN cd deploy-api && npm install
COPY deploy-app/deploy-api/src ./deploy-api/src
RUN cd deploy-api && npm run build && npm prune --omit=dev

# --- Production runtime stage ---
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /build/deploy-queue/package.json ./deploy-queue/package.json
COPY --from=builder /build/deploy-queue/dist ./deploy-queue/dist
COPY --from=builder /build/deploy-api/package.json ./deploy-api/package.json
COPY --from=builder /build/deploy-api/node_modules ./deploy-api/node_modules
COPY --from=builder /build/deploy-api/dist ./deploy-api/dist

WORKDIR /app/deploy-api
USER node

EXPOSE 3000

CMD ["node", "dist/index.js"]

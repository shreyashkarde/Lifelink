# ==============================================================================
# LifeLink India — Backend Production Dockerfile (Multi-Stage Node 22 Debian Slim)
# ==============================================================================

# Stage 1: Build & Dependencies
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Install build dependencies and OpenSSL before Prisma Client generation
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# Copy package manifests and Prisma schema
COPY package*.json ./
COPY prisma ./prisma/

# Install all dependencies including devDependencies for TypeScript build
RUN npm ci

# Copy TypeScript source code
COPY tsconfig.json ./
COPY src ./src

# Generate Prisma Client for Debian slim + compile TypeScript
RUN npx prisma generate
RUN npm run build

# Prune devDependencies to keep production layer lean
RUN npm prune --omit=dev

# ------------------------------------------------------------------------------
# Stage 2: Minimal Production Runtime
# ------------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runner

WORKDIR /app

# Install OpenSSL (required by Prisma query engine) and curl for health checks
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=5001

# Create uploads directory and set permissions for unprivileged user
RUN mkdir -p /app/uploads && chown -R node:node /app

# Copy production artifacts from builder
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/package*.json ./

# Switch to unprivileged non-root user
USER node

EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD sh -c 'curl -fsS "http://127.0.0.1:${PORT:-5001}/api/v1/health" || exit 1'

CMD ["node", "dist/server.js"]

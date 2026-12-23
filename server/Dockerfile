# syntax=docker/dockerfile:1

# timeline-ecopr API. Build context: this directory (Coolify base directory /server).
# Runs the TypeScript sources directly with Node 24's built-in type stripping.

ARG NODE_IMAGE=node:24.24.0-alpine

# --- production dependencies only -------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

# --- type check (dev dependencies stay in this stage) -------------------------
FROM ${NODE_IMAGE} AS check
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc -p tsconfig.json

# --- runtime -------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
# Fixed system packages, and no npm, corepack or yarn: the container only runs
# `node`, and their bundled dependencies (tar, ...) are flagged by scanners.
RUN apk upgrade --no-cache && \
    rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
           /usr/local/bin/corepack /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
# Copied from the check stage so the image cannot be built from code that fails tsc.
COPY --from=check /app/src ./src
COPY migrations ./migrations
# Archived IRCC releases stored at boot (src/ircc/seed.ts); see seed/README.md
COPY seed ./seed
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "src/index.ts"]

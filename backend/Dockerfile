# Build context is the repo root (npm workspaces share one root lockfile):
#   docker build -f backend/Dockerfile --build-arg GIT_SHA=<sha> .

FROM node:24-alpine AS deps
WORKDIR /app

# npm workspaces resolve against every workspace's package.json even when
# installing just one workspace's dependency tree, so every workspace is needed
# here even though only backend/ is installed.
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY admin/package.json admin/package.json
COPY e2e/package.json e2e/package.json

# tsx is a runtime dependency (backend/api/index.js requires 'tsx/cjs' to run
# .ts controllers directly) — safe to omit devDependencies.
#
# npm puts most packages in the root node_modules, and some in
# backend/node_modules (for example when another workspace needs another
# version). The runtime stage copies both; `mkdir` keeps its COPY valid when
# the second folder is empty.
#
# @sentry/node also installs build tools: Sentry's bundler plugins and its
# command-line tool (`sentry`, licence FSL-1.1, not open source). The server does
# not load them, so the image does not ship them. CI starts Sentry inside the
# image to prove that.
RUN npm ci --omit=dev --workspace=backend && mkdir -p backend/node_modules \
    && for dir in node_modules backend/node_modules; do \
        rm -rf "$dir/sentry" "$dir/.bin/sentry" "$dir/@sentry/bundler-plugins"; \
    done


FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app

# Alpine package fixes reach node:alpine later than they reach the Alpine mirror, so the
# scan would fail on a fixed OS package (busybox and openssl, 2026-12-02). Upgrade them here.
# The web, landing and admin images do the same.
RUN apk upgrade --no-cache

RUN addgroup -S ladu && adduser -S ladu -G ladu

# The base image bundles npm's own CLI (with its own vendored, independently
# versioned dependencies) even though nothing here ever runs `npm`/`npx` —
# only `node api/index.js` / `node scripts/migrate.js`. Stripping it removes
# that unused code (and the CVEs a security scan finds in it) rather than
# just ignoring the findings.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/backend/node_modules ./backend/node_modules
COPY --from=deps /app/package.json ./package.json

# Only the source the running server needs — no tests/, vitest.config.mts,
# eslint.config.js, drizzle.config.ts, nodemon.json (dev/CI-only).
COPY backend/package.json backend/package.json
COPY backend/tsconfig.json backend/tsconfig.json
COPY backend/app.js backend/app.js
COPY backend/api backend/api
COPY backend/controllers backend/controllers
COPY backend/lib backend/lib
COPY backend/middleware backend/middleware
COPY backend/routes backend/routes
COPY backend/scripts backend/scripts
COPY backend/services backend/services
COPY backend/src backend/src
COPY backend/utils backend/utils

RUN chown -R ladu:ladu /app

ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA

USER ladu
WORKDIR /app/backend
EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:5001/api/health || exit 1

CMD ["node", "api/index.js"]

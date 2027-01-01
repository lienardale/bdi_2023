# One image per brand, and one that only migrates its database:
#
#   docker build --build-arg BRAND=bdi --build-arg GIT_SHA=<sha> --target runner  -t bdi:<sha> .
#   docker build --build-arg BRAND=bdi --build-arg GIT_SHA=<sha> --target migrate -t bdi-migrate:<sha> .
#
# From an ARM Mac, add --platform linux/amd64 for the server. No build step
# needs a database or a secret. scripts/smoke-image.sh tests the result.

# Same Node major as .nvmrc.
FROM node:24-trixie-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Prisma's schema engine, which runs the migrations, links OpenSSL.
FROM base AS openssl
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

FROM openssl AS deps
# `npm ci` ends with `prisma generate`, which reads the schema.
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/
RUN npm ci --no-audit --no-fund

FROM deps AS builder
ARG BRAND
ARG NEXT_PUBLIC_BRAND=$BRAND
RUN case "$BRAND" in bdi|cmbd) ;; *) echo "BRAND must be bdi or cmbd, got '$BRAND'" >&2; exit 1 ;; esac \
  && if [ "$BRAND" != "$NEXT_PUBLIC_BRAND" ]; then echo "BRAND and NEXT_PUBLIC_BRAND must match" >&2; exit 1; fi
COPY . .
RUN npm run build

# Only what the migration needs, at the versions the lockfile pins.
FROM deps AS migrate-deps
RUN node -e " \
    const fs = require('fs'); \
    const pkg = JSON.parse(fs.readFileSync('package.json')); \
    const { prisma, dotenv } = pkg.devDependencies; \
    pkg.dependencies = { prisma, dotenv }; \
    delete pkg.devDependencies; \
    fs.writeFileSync('package.json', JSON.stringify(pkg));" \
  && npm prune --ignore-scripts --no-audit --no-fund

FROM openssl AS migrate
ENV NODE_ENV=production CHECKPOINT_DISABLE=1
COPY --from=migrate-deps /app/node_modules ./node_modules
COPY prisma.config.ts ./
COPY prisma ./prisma
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM base AS runner
ARG GIT_SHA=local
# app/lib/cached-read.ts puts VERCEL_DEPLOYMENT_ID in its cache keys.
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 VERCEL_DEPLOYMENT_ID=$GIT_SHA
# Owned by `node`, which writes the page cache in .next/cache.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
# Next.js remembers in memory only that an admin edit expired a cached page. If
# the files outlived a restart, pages from before the edit would come back.
CMD ["sh", "-c", "rm -rf .next/cache/* && exec node server.js"]

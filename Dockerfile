# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Cue — single-image build. better-sqlite3 ships prebuilt binaries for
# linux-x64/arm64 (glibc and musl), so no compiler toolchain is required.
# ---------------------------------------------------------------------------
FROM node:25-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --ignore-scripts

COPY . .
RUN npm run build

# Separate production dependency tree: guaranteed free of build tooling.
FROM node:25-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts

FROM node:25-alpine AS runtime
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    HOST=0.0.0.0

WORKDIR /app
RUN addgroup -S -g 1001 cue && adduser -S -D -H -u 1001 -G cue cue

COPY --from=prod-deps --chown=cue:cue /app/node_modules ./node_modules
COPY --from=build --chown=cue:cue /app/dist ./dist
COPY --from=build --chown=cue:cue /app/package.json ./package.json

RUN mkdir -p /data && chown cue:cue /data

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

USER cue
VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server/index.js"]

# POYTAXT web app (Stage 7 D). Build from the repo root (VERSION lives there):
#   docker build -f web/Dockerfile --target run   -t poytaxt-web:<version> .
#   docker build -f web/Dockerfile --target tools -t poytaxt-web-tools:<version> .
# "run" is the app (standalone Next server, non-root). "tools" has the full
# toolchain for one-off jobs: `prisma migrate deploy`, `npm run staff:create`.

FROM node:20-alpine AS deps
WORKDIR /repo/web
COPY web/package.json web/package-lock.json web/prisma.config.ts ./
COPY web/prisma ./prisma
RUN npm ci

FROM deps AS build
COPY VERSION /repo/VERSION
COPY web/ ./
ENV NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
# Module-level code wants these to exist while pages are prerendered; nothing
# connects or signs anything during the build. Placeholders only, set for this
# one command (not kept in the image); the real values come from the server's env at runtime.
RUN npx prisma generate && \
    DATABASE_URL=postgresql://build:build@127.0.0.1:1/build \
    BETTER_AUTH_SECRET=build-time-placeholder-never-used-at-runtime-000 \
    ADMIN_ORIGIN=https://admin.build.invalid CABINET_ORIGIN=https://kabinet.build.invalid \
    npm run build

# One-off jobs (migrations, the first superadmin); runs on the internal network only.
FROM build AS tools
ENV DATABASE_URL= NODE_ENV=production
# Fonts for the "sample" label on demo pictures.
RUN apk add --no-cache fontconfig font-dejavu
# The first container to use the media volume decides who owns it.
RUN mkdir -p /data/media && chown node:node /data/media
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000 MEDIA_ROOT=/data/media POYTAXT_CONTAINER=web
COPY --from=build --chown=node:node /repo/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/web/.next/static ./.next/static
COPY --from=build --chown=node:node /repo/web/public ./public
RUN mkdir -p /data/media && chown node:node /data/media
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "server.js"]

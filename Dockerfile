FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup -S app && adduser -S app -G app
# The image has no zone database, so TZ=Asia/Jakarta would be ignored by shell
# and musl dates even though Node's Intl bundle honours it.
RUN apk add --no-cache tzdata
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build --chown=app:app /app/.next ./.next
COPY --from=build --chown=app:app /app/next.config.mjs ./next.config.mjs
COPY --from=build --chown=app:app /app/public ./public
COPY --from=build --chown=app:app /app/drizzle ./drizzle
COPY --from=build --chown=app:app /app/scripts ./scripts
# The bootstrap and database scripts import these type-stripped modules directly
# (no bundler step runs for them), so they must ship in the runtime image too.
COPY --from=build --chown=app:app /app/src/lib/system-config-core.ts ./src/lib/system-config-core.ts
COPY --from=build --chown=app:app /app/src/lib/operational-hours.ts ./src/lib/operational-hours.ts
COPY --from=build --chown=app:app /app/src/lib/server/account-id.ts ./src/lib/server/account-id.ts

RUN mkdir -p /app/.data && chown app:app /app/.data
USER app

EXPOSE 3000
CMD ["npm", "run", "start"]

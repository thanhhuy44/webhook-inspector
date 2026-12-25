# syntax=docker/dockerfile:1

FROM oven/bun:1.4.5 AS builder
WORKDIR /app
ENV NITRO_PRESET=node-server

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM node:26-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Coolify's HTTP healthcheck executes curl/wget inside the container.
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl \
  && rm -rf /var/lib/apt/lists/*

# Keep Bun for migrations and the seed command; Node runs the built server so
# the 64KB transport header limit supports the application's 32KB header cap.
COPY --from=builder /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock drizzle.config.ts tsconfig.json ./
RUN bun install --frozen-lockfile --production --no-cache

# dotenv is a dev dependency used by drizzle.config.ts during migrations.
COPY --from=builder /app/node_modules/dotenv ./node_modules/dotenv
COPY --from=builder /app/.output ./.output
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/src ./src

EXPOSE 3000
CMD ["bun", "run", "start"]

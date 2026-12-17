# Development image for the API (NestJS) and the web app (Next.js).
# The repository is bind-mounted at /app, so code changes hot reload; dependencies live in named
# volumes (see docker-compose.yml). No Node.js or pnpm is needed on the host.
FROM node:24-alpine

RUN corepack enable && corepack prepare pnpm@12.26.0 --activate

# Keep the pnpm store next to node_modules (same volume) so installs can hard-link.
ENV PNPM_HOME=/pnpm \
    npm_config_store_dir=/app/node_modules/.pnpm-store \
    CI=true \
    CHOKIDAR_USEPOLLING=true \
    WATCHPACK_POLLING=true \
    NEXT_TELEMETRY_DISABLED=1

WORKDIR /app

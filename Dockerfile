# The site: Next.js standalone output on Node.
# Pages are not in the image: they live in PAGES_DIR, a volume.
FROM oven/bun:1 AS build
WORKDIR /src
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOSTNAME=0.0.0.0 PAGES_DIR=/data/pages
COPY --from=build /src/.next/standalone ./
COPY --from=build /src/.next/static ./.next/static
# The page directory belongs to the user the service runs as. A bind mount over it must too (uid 1000).
RUN mkdir -p /data/pages && chown -R node:node /data
EXPOSE 8080
USER node
CMD ["node", "server.js"]

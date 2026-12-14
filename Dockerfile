FROM node:24-bookworm AS base
RUN npm install --global pnpm@10
WORKDIR /app
FROM base AS client
COPY finlearn/client/ client/
RUN cd client && pnpm install --frozen-lockfile && pnpm build
FROM base AS server
COPY finlearn/server/ server/
RUN cd server && pnpm install --prod --frozen-lockfile
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=client /app/client/dist client/dist
COPY --from=server /app/server server/
COPY finlearn/production/ production/
ENV NODE_ENV=production
USER node
CMD ["sh", "-c", "node server/seed.js && exec node production/start.mjs"]

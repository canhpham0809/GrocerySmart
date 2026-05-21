FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY mobile/package.json mobile/package.json
RUN npm ci

COPY server server
RUN npm run build --workspace server

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=4000

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY mobile/package.json mobile/package.json
RUN npm ci --omit=dev --workspace server --include-workspace-root=false

COPY --from=build /app/server/dist server/dist

EXPOSE 4000

CMD ["npm", "run", "start", "--workspace", "server"]

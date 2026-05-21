FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY mobile/package.json mobile/package.json
RUN npm ci

COPY server server
COPY mobile mobile
RUN npm run build --workspace server

# Hugging Face Docker Space variables are available as Docker build args.
ARG SUPABASE_URL=https://mswymnlhchaxkbmwdacr.supabase.co
ARG EXPO_PUBLIC_SUPABASE_URL
ARG EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_y5ACy5K4RPBFOGTHTAApYQ_XZzmZYaG
ARG EXPO_PUBLIC_API_URL
RUN EXPO_PUBLIC_SUPABASE_URL="${EXPO_PUBLIC_SUPABASE_URL:-$SUPABASE_URL}" \
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
    EXPO_PUBLIC_API_URL="$EXPO_PUBLIC_API_URL" \
    npm run build:web --workspace mobile

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=4000

WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY mobile/package.json mobile/package.json
RUN npm ci --omit=dev --workspace server --include-workspace-root=false

COPY --from=build /app/server/dist server/dist
COPY --from=build /app/mobile/dist mobile/dist

EXPOSE 4000

CMD ["npm", "run", "start", "--workspace", "server"]

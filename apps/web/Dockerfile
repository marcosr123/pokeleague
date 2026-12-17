FROM node:24-alpine AS build
WORKDIR /workspace
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx nx run web:build:production

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /workspace/dist/apps/web ./dist/apps/web
USER node
EXPOSE 4000
CMD ["node", "dist/apps/web/server/server.mjs"]

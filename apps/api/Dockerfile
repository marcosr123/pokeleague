FROM node:24-alpine AS build
WORKDIR /workspace
COPY package*.json ./
RUN npm ci
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate
RUN npx nx run api:prune

FROM build AS migration
ENV NODE_ENV=production
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
RUN addgroup -S app && adduser -S app -G app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /workspace/dist/apps/api ./dist/apps/api
RUN mkdir -p /app/private-storage && chown -R app:app /app
USER app
EXPOSE 3000
CMD ["node", "dist/apps/api/main.js"]

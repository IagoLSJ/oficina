FROM node:22-alpine AS build
WORKDIR /repo
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build?schema=public
COPY package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm install
COPY apps/api apps/api
COPY packages/shared packages/shared
RUN npm run db:generate -w @oficina/api && npm run build -w @oficina/api

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /repo/apps/api/package.json ./package.json
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/prisma ./prisma
COPY --from=build /repo/node_modules ./node_modules
EXPOSE 3000
CMD ["node", "dist/src/main.js"]

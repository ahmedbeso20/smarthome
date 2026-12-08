# Multi-stage build for Google Cloud Run / AI Studio Deploy
# Runs server.mjs on port 8080 (serves dist/ + HTTP-to-MQTT bridge)
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV PORT=8080
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.mjs ./server.mjs
EXPOSE 8080
CMD ["node", "server.mjs"]

# Servidor de salas, que também entrega a versão web no mesmo endereço.
FROM node:24-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN VITE_SERVIDOR_URL=mesma-origem npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY src ./src
COPY servidor ./servidor
COPY --from=web /app/dist ./dist
USER node
EXPOSE 8787
CMD ["node", "servidor/index.ts"]

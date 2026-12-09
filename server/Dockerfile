# Construit depuis la racine du dépôt (contexte = .), pour accéder au workspace shared.

# --- Étape 1 : compilation ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace shared --workspace server
COPY shared shared
COPY server server
RUN npm run build -w shared && npm run build -w server

# --- Étape 2 : image d'exécution, sans les outils de compilation ---
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace shared --workspace server
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
USER node
EXPOSE 3000
CMD ["node", "server/dist/main.js"]

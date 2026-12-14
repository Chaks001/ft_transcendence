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
# OpenSSL : demandé par le moteur de migrations de Prisma.
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --omit=dev --workspace shared --workspace server
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
# Schéma et migrations : les tables sont créées ou mises à jour à chaque démarrage.
COPY server/prisma server/prisma
COPY server/prisma.config.ts server/
# Dossier des avatars (volume Docker) : il doit appartenir à l'utilisateur node, qui lance le serveur.
RUN mkdir -p /data/avatars && chown node:node /data/avatars
USER node
WORKDIR /app/server
EXPOSE 3000
# `exec` : le serveur remplace le shell, et reçoit lui-même le signal d'arrêt.
CMD ["sh", "-c", "../node_modules/.bin/prisma migrate deploy && exec node dist/main.js"]

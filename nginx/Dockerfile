# Construit depuis la racine du dépôt (contexte = .).

# --- Étape 1 : build du client ---
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace client
COPY shared shared
COPY client client
RUN npm run build -w client

# --- Étape 2 : nginx sert le client et redirige /api et /socket.io vers le serveur ---
FROM nginx:1.30-alpine
RUN apk add --no-cache openssl
# Les fichiers de /etc/nginx/templates passent par envsubst au démarrage (remplace ${HTTPS_PORT}).
COPY nginx/nginx.conf /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY nginx/generate-cert.sh /docker-entrypoint.d/10-generate-cert.sh
RUN chmod +x /docker-entrypoint.d/10-generate-cert.sh
COPY --from=build /app/client/dist /usr/share/nginx/html

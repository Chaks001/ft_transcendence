#!/bin/sh
# Génère un certificat auto-signé au premier démarrage s'il n'existe pas encore.
# Le dossier est un volume Docker : le certificat est conservé entre les redémarrages.
set -e

CERT_DIR=/etc/nginx/certs
if [ ! -f "$CERT_DIR/server.crt" ]; then
  mkdir -p "$CERT_DIR"
  openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
    -keyout "$CERT_DIR/server.key" \
    -out "$CERT_DIR/server.crt" \
    -subj "/CN=localhost"
  echo "Certificat auto-signé généré."
fi

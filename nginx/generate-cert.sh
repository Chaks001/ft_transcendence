#!/bin/sh
# Génère un certificat auto-signé au premier démarrage s'il n'existe pas encore.
# Le dossier est un volume Docker : le certificat est conservé entre les redémarrages.
# Il est refait s'il manque un des deux fichiers, ou s'il expire dans moins d'un jour (il dure un an).
set -e

CERT_DIR=/etc/nginx/certs
CRT="$CERT_DIR/server.crt"
KEY="$CERT_DIR/server.key"
if [ ! -f "$CRT" ] || [ ! -f "$KEY" ] || ! openssl x509 -checkend 86400 -noout -in "$CRT" >/dev/null 2>&1; then
  mkdir -p "$CERT_DIR"
  # subjectAltName : les navigateurs lisent le nom du site ici, plus dans le CN.
  openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
    -keyout "$KEY" \
    -out "$CRT" \
    -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
  echo "Certificat auto-signé généré."
fi

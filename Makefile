# Lancement du projet en une commande : `make`.
# Après un `git clone`, le fichier .env n'existe pas encore : il est créé à partir de .env.example.
# Toutes les commandes en ont besoin : docker-compose.yml s'arrête si les variables de la base manquent.

COMPOSE = docker compose

.PHONY: all up down logs ps re fclean

all: up

.env:
	cp .env.example .env
	@echo "Fichier .env créé à partir de .env.example (changez le mot de passe si besoin)."

## Construit les images et lance le site, le serveur et la base de données.
up: .env
	$(COMPOSE) up -d --build
	@echo "Le jeu est sur https://localhost:$$(grep -E '^HTTPS_PORT=' .env | cut -d= -f2)"

## Arrête les conteneurs (les données de la base sont gardées).
down: .env
	$(COMPOSE) down

## Affiche les journaux des conteneurs en direct.
logs: .env
	$(COMPOSE) logs -f

## État des conteneurs.
ps: .env
	$(COMPOSE) ps

## Reconstruit et relance tout.
re: down up

## Arrête tout et EFFACE la base de données (comptes, scores…) ainsi que les images construites.
fclean: .env
	$(COMPOSE) down -v --rmi local

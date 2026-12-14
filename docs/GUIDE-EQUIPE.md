# Guide de l'équipe

La démo est une base commune : une partie complète se joue déjà, seul ou à plusieurs. Chacun peut reprendre une partie du projet sans gêner les autres.

## Lancer le jeu

```sh
npm install
npm run dev:server      # serveur sur le port 3000
npm run dev:client      # site sur http://localhost:5173
```

Pour tout lancer comme à l'évaluation : `make` (il crée le `.env` s'il manque, puis lance Docker), puis <https://localhost:8443>. Aussi : `make down` (arrêter), `make logs`, `make re` (reconstruire), `make fclean` (arrêter et effacer la base).

Pour essayer à plusieurs sans réunir l'équipe : créez un salon dans le navigateur, puis `node tests/bots.cjs CODE 3` (3 robots qui votent au hasard ; ajoutez `0` ou `1` à la fin pour choisir leur groupe en mode course).

## Où se trouve quoi

| Je veux… | Fichier |
| --- | --- |
| Ajouter ou corriger des questions | `server/src/quiz/questions.json` |
| Changer les durées, les cœurs, l'XP, les noms | `shared/src/rules.ts` |
| Changer les longueurs de partie, les régions, les boss, les groupes de monstres | `GAME_LENGTHS`, `MONSTERS`, `PACK_CHANCE` dans `shared/src/rules.ts` |
| Changer les plans du décor d'une région (forêt, désert) | `BACKDROPS` dans `client/src/game/CorridorScene.ts` ; les images sont préparées par `tools/build_biomes.py` |
| Changer un message entre client et serveur | `shared/src/protocol.ts` (les deux côtés suivent) |
| Changer les règles d'une partie (votes, ange, course) | `server/src/game/run.ts`, `server/src/game/game.ts` |
| Changer les salons (créer, rejoindre, réglages) | `server/src/lobby/lobbies.service.ts` |
| Changer le décor ou les animations du couloir | `client/src/game/CorridorScene.ts` |
| Changer un écran (accueil, salon, partie, fin) | `client/src/screens/` |
| Changer les couleurs, les polices | `client/src/index.css` |
| Changer les sons | `client/src/sound/effects.ts` |
| Changer la musique d'une région ou d'un moment | `client/src/sound/soundtrack.ts` (quelle musique quand), `client/src/sound/music.ts` (fichiers) |

Dans `client/public/assets/decor/`, six images ne sont pas encore utilisées : `coin`, `chest_full_open`, `flask_big_red`, `flask_big_blue`, `crate` et `skull`. Elles sont gardées pour les règles prévues (pièces, marchand, coffres, potions, décor).

## Ajouter des questions

Chaque question a une catégorie (`histoire`, `geographie`, `sciences`, `arts`), une difficulté (`easy`, `normal`, `hard`), la bonne réponse et 3 mauvaises. Le jeu mélange les réponses lui-même.

```json
{ "category": "histoire", "difficulty": "easy", "question": "En quelle année a eu lieu la prise de la Bastille ?", "correct": "1789", "wrong": ["1792", "1776", "1804"] }
```

Le serveur vérifie le fichier au démarrage : une faute (catégorie inconnue, réponse en double…) s'affiche tout de suite avec le numéro de la question. Pour une nouvelle catégorie, ajoutez-la aussi dans `CATEGORIES` (`shared/src/rules.ts`).

## Ajouter un monstre ou un héros

1. Télécharger un pack (vérifier la licence et passer l'antivirus, comme indiqué dans `CREDITS.md`).
2. Ajouter une ligne dans `CHARS` de `tools/build_assets.py` (dossier, largeur d'une image, hauteur voulue, fichiers des animations), puis relancer l'outil : il copie les images et calcule la position des pieds et l'échelle (`client/src/game/art/characters.json`). Pour ne refaire qu'un personnage : `python -I tools/build_assets.py <dossier des packs> . owl`. Une planche tournée vers la gauche va dans `FACING_LEFT`. Seule l'animation de repos est obligatoire.
3. Ajouter le monstre dans `MONSTERS` (`shared/src/rules.ts`) avec son nom, son rang (`minion`, `boss`, `final`), son dessin (`sprite`) et, pour un petit monstre, ses régions (`biomes`) et s'il vient en groupe (`pack`). Un boss se place dans `GAME_LENGTHS`. Pour un héros : `HEROES` et `HERO_NAMES`.
4. `python -I tools/lineup.py . apercu.png` montre tous les personnages côte à côte à leur taille dans le jeu.
5. Ajouter le pack dans `CREDITS.md`.

## Tests

- `npm test` : les règles (majorité, parcours par longueur et région, groupes de monstres, dégâts, ange, course, victoire, défaite), sans réseau.
- `npm run test:e2e` (serveur lancé) : une vraie partie par le réseau (salon, course, votes, reconnexion, fin).
- `npm run simulate` : l'équilibrage. Joue des milliers de parties avec les vraies règles et des joueurs fictifs (précision de 50 à 90 %), puis affiche les victoires, la durée, les cœurs restants, l'XP et l'endroit où les groupes tombent, par longueur et par nombre de joueurs. Options en tête de `tools/simulate.cjs` (ex. `npm run simulate -- --longueur challenge --joueurs 2`). À relancer après chaque changement de `rules.ts`.

## Ce qui reste à faire (par modules)

| Module | Ce qui existe | Ce qui reste |
| --- | --- | --- |
| Frameworks (majeur) | React + NestJS | — |
| WebSockets (majeur) | Socket.IO, reconnexion | — |
| Jeu complet (majeur) | Aventure et course, 3 longueurs, 3 régions | Images de la forêt et du désert, équilibrage |
| Joueurs à distance (majeur) | Salons avec code, reconnexion | — |
| Plus de 2 joueurs (majeur) | 1 à 4 par groupe, 2 groupes | — |
| Gestion des utilisateurs (majeur) | Pseudo seulement | Comptes, profil, avatar, amis |
| ORM (mineur) | PostgreSQL prêt dans Docker | Prisma ou TypeORM, tables |
| Statistiques (mineur) | Résultat de fin de partie | Historique, statistiques par joueur |
| Gamification (mineur) | XP et niveau pendant la partie | XP gardée entre les parties, succès, classement |
| Design system (mineur) | Boutons, panneaux, couleurs communes | Documenter les composants |
| Autres navigateurs (mineur) | — | Tester Firefox et Safari |

Obligatoire aussi : comptes et base de données, pages Privacy Policy et Terms of Service, README en anglais complet (rôles, modules), HTTPS (déjà fait).

## Idées pour la suite

- Un pouvoir par héros, une fois par partie : le mage retire 2 mauvaises réponses, le chevalier bloque un coup, la chasseresse voit les votes des autres avant la fin.
- Vote des catégories par tous les joueurs du salon.
- Musique d'ambiance médiévale (chercher un pack CC0).

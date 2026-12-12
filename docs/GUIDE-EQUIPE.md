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
| Changer un message entre client et serveur | `shared/src/protocol.ts` (les deux côtés suivent) |
| Changer les règles d'une partie (votes, ange, course) | `server/src/game/run.ts`, `server/src/game/game.ts` |
| Changer les salons (créer, rejoindre, réglages) | `server/src/lobby/lobbies.service.ts` |
| Changer le décor ou les animations du couloir | `client/src/game/CorridorScene.ts` |
| Changer un écran (accueil, salon, partie, fin) | `client/src/screens/` |
| Changer les couleurs, les polices | `client/src/index.css` |
| Changer les sons | `client/src/sound/effects.ts` |

Dans `client/public/assets/decor/`, six images ne sont pas encore utilisées : `coin`, `chest_full_open`, `flask_big_red`, `flask_big_blue`, `crate` et `skull`. Elles sont gardées pour les règles prévues (pièces, marchand, coffres, potions, décor).

## Ajouter des questions

Les questions sont rangées par catégorie : un fichier par catégorie dans `server/src/quiz/questions/` (par exemple `morts.json` pour Morts absurdes). Chaque question a une difficulté (`easy`, `normal`, `hard`), la bonne réponse et 3 mauvaises. Le jeu mélange les réponses lui-même.

```json
{ "difficulty": "easy", "question": "Selon la légende, comment est mort le poète grec Eschyle ?", "correct": "Un aigle a lâché une tortue sur sa tête", "wrong": ["Il a avalé une arête de poisson", "Une chèvre l'a poussé d'une falaise", "Il s'est noyé dans une fontaine"] }
```

- **Vrai ou faux** : une seule mauvaise réponse, `"correct": "Vrai", "wrong": ["Faux"]` (ou l'inverse). Les deux choix s'affichent toujours dans l'ordre Vrai, puis Faux.
- **Mauvaises réponses** : du même style que la bonne. Dans « Beurk ! », elles doivent être aussi dégoûtantes ; dans « Morts absurdes », aussi absurdes. Sinon, on trouve la réponse par déduction. Et aucune ne doit être vraie aussi.
- **Image** (facultatif) : `"image": "beurk/wombat.webp"`. Le fichier va dans `client/public/assets/quiz/`, et sa licence dans `CREDITS.md`.

Le serveur vérifie les fichiers au démarrage : une faute (réponse en double, mauvais nombre de réponses…) s'affiche tout de suite avec le nom du fichier et le numéro de la question. `npm test` vérifie aussi que chaque catégorie a les 3 difficultés, qu'aucune question n'est en double et que chaque image existe.

Pour une nouvelle catégorie : créer son fichier, l'ajouter dans `CATEGORIES` (`shared/src/rules.ts`), puis dans `FILES` (`server/src/game/questions.ts`).

## Ajouter un monstre ou un héros

1. Télécharger un pack (vérifier la licence et passer l'antivirus, comme indiqué dans `CREDITS.md`).
2. Ajouter une ligne dans `CHARS` de `tools/build_assets.py` (dossier, largeur d'une image, hauteur voulue, fichiers des animations), puis relancer l'outil : il copie les images et calcule la position des pieds et l'échelle (`client/src/game/art/characters.json`).
3. Ajouter le monstre dans `MONSTERS` (`shared/src/rules.ts`) avec son nom et son rang (`minion`, `boss`, `final`) ; ou le héros dans `HEROES` et `HERO_NAMES`.
4. `python -I tools/lineup.py . apercu.png` montre tous les personnages côte à côte à leur taille dans le jeu.
5. Ajouter le pack dans `CREDITS.md`.

## Tests

- `npm test` : les règles (majorité, parcours, ange, course, victoire, défaite), sans réseau.
- `npm run test:e2e` (serveur lancé) : une vraie partie par le réseau (salon, course, votes, reconnexion, fin).

## Ce qui reste à faire (par modules)

| Module | Ce qui existe | Ce qui reste |
| --- | --- | --- |
| Frameworks (majeur) | React + NestJS | — |
| WebSockets (majeur) | Socket.IO, reconnexion | — |
| Jeu complet (majeur) | Aventure et course | Équilibrage, plus de boss |
| Joueurs à distance (majeur) | Salons avec code, reconnexion | — |
| Plus de 2 joueurs (majeur) | 1 à 5 par groupe, 2 groupes | — |
| Gestion des utilisateurs (majeur) | Pseudo seulement | Comptes, profil, avatar, amis |
| ORM (mineur) | PostgreSQL prêt dans Docker | Prisma ou TypeORM, tables |
| Statistiques (mineur) | Résultat de fin de partie | Historique, statistiques par joueur |
| Gamification (mineur) | XP et niveau pendant la partie | XP gardée entre les parties, succès, classement |
| Design system (mineur) | Boutons, panneaux, couleurs communes | Documenter les composants |
| Autres navigateurs (mineur) | — | Tester Firefox et Safari |

Obligatoire aussi : comptes et base de données, pages Privacy Policy et Terms of Service, README en anglais complet (rôles, modules), HTTPS (déjà fait).

## Idées pour la suite

- Un pouvoir par héros, une fois par partie : le mage retire 2 mauvaises réponses, le chevalier bloque un coup, la chasseresse voit les votes des autres avant la fin.
- Une dizaine de boss, des parcours plus longs, choisis selon la difficulté.
- Vote des catégories par tous les joueurs du salon.
- Musique d'ambiance médiévale (chercher un pack CC0).

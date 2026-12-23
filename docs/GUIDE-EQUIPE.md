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
| Changer les tables de la base | `server/prisma/schema.prisma` (voir « Comptes et base de données ») |
| Changer les comptes (inscription, connexion, avatar, 42) | `server/src/accounts/`, `client/src/screens/Account.tsx` |
| Ajouter un succès, changer un classement | `shared/src/stats.ts` (liste et règles), écran : `client/src/screens/Stats.tsx` |
| Changer les amis, le blocage, les profils publics | `server/src/friends/`, `client/src/screens/Friends.tsx`, `Player.tsx` |
| Changer le chat privé | `server/src/chat/`, `shared/src/chat.ts`, `client/src/net/chat.ts`, `client/src/screens/Chat.tsx` |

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
2. Ajouter une ligne dans `CHARS` de `tools/build_assets.py` (dossier, largeur d'une image, hauteur voulue, fichiers des animations), puis relancer l'outil : il copie les images et calcule la position des pieds et l'échelle (`client/src/game/art/characters.json`). Pour ne refaire qu'un personnage : `python -I tools/build_assets.py <dossier des packs> . owl`. Une planche tournée vers la gauche va dans `FACING_LEFT`. Seule l'animation de repos est obligatoire.
3. Ajouter le monstre dans `MONSTERS` (`shared/src/rules.ts`) avec son nom, son rang (`minion`, `boss`, `final`), son dessin (`sprite`) et, pour un petit monstre, ses régions (`biomes`) et s'il vient en groupe (`pack`). Un boss se place dans `GAME_LENGTHS`. Pour un héros : `HEROES` et `HERO_NAMES`.
4. `python -I tools/lineup.py . apercu.png` montre tous les personnages côte à côte à leur taille dans le jeu.
5. Ajouter le pack dans `CREDITS.md`.

## Comptes et base de données

Le compte est **facultatif** : un invité joue avec un simple pseudo. Un joueur connecté retrouve son pseudo dans le champ de l'accueil.

- **Base** : PostgreSQL, par l'ORM Prisma. Les tables sont décrites dans `server/prisma/schema.prisma`. Au démarrage du conteneur, `prisma migrate deploy` crée ou met à jour les tables.
- **Changer une table** : modifier `schema.prisma`, puis, dans `server/`, avec une base lancée, `DATABASE_URL=… npx prisma migrate dev --name <nom>`. Commiter le nouveau dossier de `prisma/migrations/`. Sans Docker, `npx prisma dev` lance une petite base PostgreSQL locale et affiche son adresse.
- **Mots de passe** : hachés et salés avec scrypt (`server/src/accounts/password.ts`). On ne les garde jamais en clair.
- **Session** : un cookie `session` (httpOnly, Secure, SameSite=Lax). La base ne garde que l'empreinte du jeton.
- **Avatar** : un des 4 héros (colonne `avatarHero`), ou une image envoyée : PNG, JPEG ou WebP, 2 Mo au plus. Le serveur vérifie le vrai type du fichier. Les images sont rangées dans le volume Docker `avatars`. L'image passe devant le héros ; choisir un héros supprime l'image. Sans choix : un héros selon le numéro du compte.
- **API** : `/api/auth/signup`, `login`, `logout`, `me`, `providers`, `42`, `42/callback` ; `/api/users/me` (pseudo), `/api/users/me/avatar` (image), `/api/users/me/hero` (héros) ; `/api/avatars/<fichier>`. Un refus prévu (mot de passe faux, pseudo pris) répond `200` avec `{ ok: false, error }`. Un code d'erreur HTTP s'afficherait en rouge dans la console, et le sujet l'interdit.
- **Connexion 42** : il faut une application sur l'intra (Redirect URI `https://localhost:8443/api/auth/42/callback`) et ses clés dans `.env` (`FT_CLIENT_ID`, `FT_CLIENT_SECRET`, voir `.env.example`). Sans clés, le bouton 42 est caché. Chaque membre de l'équipe doit avoir ces clés dans son propre `.env`. **Le secret de l'intra expire** : il faut alors copier le nouveau dans `.env`.

## Statistiques des parties

- À la fin de chaque partie, le serveur l'enregistre (tables `Match` et `MatchPlayer`), si au moins un joueur a un compte. Un invité apparaît seulement par son pseudo dans l'historique des autres.
- Le jeu sait quel compte joue grâce au cookie de session, envoyé avec la connexion Socket.IO (`lobby/game.gateway.ts`). Après une connexion ou une déconnexion, le client rouvre la connexion au jeu.
- **Succès** : la liste et les règles sont dans `shared/src/stats.ts` (`ACHIEVEMENTS`, `unlockedBy`). Pour en ajouter un : une ligne dans la liste, une règle dans `unlockedBy`, un test dans `tests/stats.cjs`.
- **Classements** : XP totale, victoires, % de victoires (5 parties minimum). Deux joueurs à égalité ont la même place.
- **API** : `GET /api/stats/me` (connecté), `GET /api/stats/leaderboard?by=xp|wins|winRate` (tout le monde). Un invité voit le classement avec le message « Connectez-vous pour gagner de l'XP et apparaître dans le classement », mais il n'y apparaît jamais et n'a pas de statistiques.

## Amis et profils

- Réservé aux comptes. Une demande d'ami s'envoie par pseudo (ou depuis le profil d'un joueur) et doit être acceptée. Si les deux joueurs se demandent l'un l'autre, c'est accepté tout de suite.
- **Table** `Friendship` : une ligne par paire (`askerId` → `askedId`), avec `accepted` (faux : demande en attente).
- **En ligne** : un compte est en ligne tant qu'il a au moins une connexion Socket.IO ouverte (`server/src/friends/presence.service.ts`, en mémoire). Le statut n'est montré qu'aux amis.
- **Temps réel** : quand la liste change ou qu'un ami se connecte ou se déconnecte, le serveur envoie `friends:changed` aux comptes concernés ; le client recharge `GET /api/friends` (`client/src/net/friends.ts`).
- **API** : `GET /api/friends`, `POST /api/friends { username }`, `POST /api/friends/:id/accept`, `DELETE /api/friends/:id` (retirer, refuser ou annuler), pour un compte connecté ; `GET /api/players/:id` (profil public : statistiques, succès, parties), pour tout le monde. L'email d'un joueur n'est jamais renvoyé aux autres.
- **Écrans** : bouton « Amis » dans l'en-tête (avec le nombre de demandes reçues), page « Mes amis », profil d'un joueur (clic sur un nom dans le classement ou dans la liste d'amis).
- **Bloquer** (`Block`) : retire l'amitié et les demandes ; le joueur bloqué ne peut plus écrire ni redemander (on ne lui dit pas qu'il est bloqué). `POST` / `DELETE /api/friends/:id/block`.

## Chat privé

- Seulement **entre amis**, pour les comptes. Bouton « Messages » en bas à droite (avec le nombre de messages non lus), **caché pendant une partie** : le vote doit rester secret. Les messages reçus attendent, avec leur badge.
- **Table** `Message` : expéditeur, destinataire, texte (500 caractères au plus, règles dans `shared/src/chat.ts`), code de salon pour une invitation, date d'envoi, date de lecture.
- **Socket.IO** (`lobby/game.gateway.ts` → `chat/chat.service.ts`) : `chat:send`, `chat:invite` (le code du salon où l'on attend), `chat:read`, `chat:typing`. Le serveur renvoie `chat:message` aux deux comptes (tous leurs onglets), `chat:read` (« Vu ») et `chat:typing` (« … écrit »). Au plus 10 messages par 10 secondes et par compte.
- **Historique** : `GET /api/chat/:ami?before=<id>`, par pages de 50.
- Depuis le chat : voir le profil de l'ami (hors salon), l'inviter dans son salon (bouton « Rejoindre » chez lui), le bloquer.

## Tests

- `npm test` : les règles (majorité, parcours par longueur et région, groupes de monstres, dégâts et parade, ange, course, victoire, défaite), les comptes (mots de passe, formulaires, avatars) et les statistiques (succès, classements), sans réseau.
- `npm run test:e2e` (serveur et base lancés) : une vraie partie par le réseau (salon, course, votes, reconnexion, fin), puis les amis (demandes, statut en ligne, profils) et le chat (messages, historique, lu, invitation, blocage).
- `npm run simulate` : l'équilibrage. Joue des milliers de parties avec les vraies règles et des joueurs fictifs (précision de 50 à 90 %), puis affiche les victoires, la durée, les cœurs restants, l'XP et l'endroit où les groupes tombent, par longueur et par nombre de joueurs. Options en tête de `tools/simulate.cjs` (ex. `npm run simulate -- --longueur challenge --joueurs 2`). À relancer après chaque changement de `rules.ts`.

## Ce qui reste à faire (par modules)

| Module | Ce qui existe | Ce qui reste |
| --- | --- | --- |
| Frameworks (majeur) | React + NestJS | — |
| WebSockets (majeur) | Socket.IO, reconnexion | — |
| Jeu complet (majeur) | Aventure et course, 3 longueurs, 3 régions | Images de la forêt et du désert, équilibrage |
| Joueurs à distance (majeur) | Salons avec code, reconnexion | — |
| Plus de 2 joueurs (majeur) | 1 à 4 par groupe (un par héros), 2 groupes | — |
| Gestion des utilisateurs (majeur) | Comptes (email ou 42), profil, pseudo, avatar (héros ou image envoyée), amis (demande à accepter), statut en ligne, profil public des joueurs | — |
| Interagir avec les autres joueurs (majeur) | Chat privé entre amis, profils, amis | — |
| Chat avancé (mineur) | Blocage, invitation dans un salon, profil depuis le chat, historique gardé, « … écrit » et « Vu » | Notifications de partie dans le chat |
| ORM (mineur) | Prisma 7 : comptes, sessions, parties, succès, amitiés, messages, blocages | — |
| Connexion OAuth 42 (mineur) | Bouton « Se connecter avec 42 » | — |
| Statistiques (mineur) | Parties enregistrées, statistiques, historique, 8 succès, 3 classements | Plus de succès |
| Gamification (mineur) | XP et niveau pendant la partie | XP gardée entre les parties, succès, classement |
| Design system (mineur) | Boutons, panneaux, couleurs communes | Documenter les composants |
| Autres navigateurs (mineur) | — | Tester Firefox et Safari |

Obligatoire aussi : pages Privacy Policy et Terms of Service (faites : `client/src/screens/Legal.tsx`, à mettre à jour si on garde de nouvelles données), README en anglais complet (rôles, modules), HTTPS (déjà fait).

## Idées pour la suite

- Un pouvoir par héros, une fois par partie : le mage retire 2 mauvaises réponses, le chevalier bloque un coup, la chasseresse voit les votes des autres avant la fin.
- Vote des catégories par tous les joueurs du salon.
- Musique d'ambiance médiévale (chercher un pack CC0).

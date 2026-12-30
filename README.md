*This project has been created as part of the 42 curriculum by the ft_transcendence team.*

# Le Donjon du Savoir (The Dungeon of Knowledge)

A cooperative, real-time multiplayer quiz in medieval pixel art. A party of 1 to 4 adventurers travels through the forest and the desert to reach the castle. Every monster asks a general-knowledge question: each player votes **secretly**, and the **majority** answer is the party's answer.

- Right answer → the party strikes the monster: 1 heart, 2 if every player was right.
- Tie that includes the right answer (for example one right, one wrong at 2 players) → parry: nobody loses a heart.
- Wrong answer, any other tie, or no vote → the monster strikes the party: 1 heart, 2 if nobody was right. A boss always strikes for 2.
- Three game lengths: **short** (5 fights in the castle), **medium** (10: forest, then castle), **challenge** (20: forest, desert, castle).
- The forest ends with Le Bocal (a swamp creature), the desert with the fire worm, and the castle with Archimède (in a short game, the fallen king comes first; in challenge mode, Xavier Niel comes last). Small monsters come in groups of 2 or 3 more and more often.
- Small monsters have 1 heart each, bosses 3, final bosses 5. The party starts with 5 hearts.
- In each region, an angel draws one of four outcomes at random: **nothing**, **+1 max heart**, **full heal**, or **every used power is restored**.
- Experience points: right answers, being right against the majority, defeated monsters, victory.

Two modes:

- **Adventure** (`coop`): one party against the dungeon, solo or with friends.
- **Race** (`race`): two parties of real players, same path and same questions. The first to defeat the final boss wins.

The [Privacy Policy](client/src/screens/Legal.tsx) and Terms of Service are linked in the footer of every page outside a running game (`/privacy` and `/terms`).

## Instructions

### With Docker (as in the evaluation)

```sh
make            # creates .env from .env.example if missing, then builds and starts everything
```

Requirements: Docker with Docker Compose v2, and `make`. The `.env` file holds the database password and the optional 42 keys (see `.env.example`).

Other commands: `make down` (stop), `make logs`, `make ps` (container status), `make re` (rebuild), `make fclean` (stop and erase the Docker volumes: database, uploaded avatars and certificate).

Open <https://localhost:8443> (self-signed certificate: accept the browser warning).

### Development

Requirements: Node.js 22+ and a PostgreSQL database (for example `npx prisma dev` in `server/`, which starts a small local one and prints its address).

```sh
npm install
cd server && DATABASE_URL=<address> npx prisma migrate deploy && cd ..   # creates the tables
DATABASE_URL=<address> npm run dev:server   # NestJS on http://localhost:3000
npm run dev:client        # Vite on http://localhost:5173 (proxies /api and /socket.io)
```

### Tests

```sh
npm test           # game rules, account rules and statistics, no network
SERVER_URL=https://localhost:8443 NODE_TLS_REJECT_UNAUTHORIZED=0 npm run test:e2e
                   # full game, friends and chat over the network (the site must be running; creates test accounts)
npm run simulate   # balance: plays thousands of games with the real rules (win rate, duration, where teams fall)
node tests/bots.cjs ABCD 3 [team]         # 3 bot players join lobby ABCD and vote at random
```

## Technical stack

| Part | Technology | Why |
| --- | --- | --- |
| Frontend | React 19, TypeScript, Tailwind CSS 4, Vite | Fast to build screens, typed |
| Game rendering | Phaser 3 (pixel art mode) | Sprite animations, parallax, particles |
| Backend | NestJS 11 (Node.js), TypeScript | Structured server, WebSocket gateway |
| Real time | Socket.IO | Rooms, acknowledgements, automatic reconnection |
| Shared code | `shared/` workspace | Same types and rules on client and server |
| Database | PostgreSQL 17, Prisma 7 (ORM) | Relational data (accounts, sessions); typed queries and versioned migrations |
| Deployment | Docker Compose, nginx (HTTPS) | One command |

The server is authoritative: questions, answers, votes, hearts and timers all live on the server. A client only receives its own party's question, never the correct answer before the reveal, and never the other players' votes before the reveal.

## User accounts

Accounts are optional: a guest can still play with a nickname.

- Sign up with email, nickname and password, or log in with the 42 intra (OAuth 2.0).
- Passwords are hashed and salted with scrypt. The session is an `httpOnly`, `Secure`, `SameSite=Lax` cookie; the database only stores a SHA-256 hash of the session token.
- Profile: change nickname, upload an avatar (PNG, JPEG or WebP, 2 MB max, checked by file signature), or keep the default avatar (a hero from the game).
- Forms are validated in the browser and again on the server, with the same rules (`shared/src/account.ts`).
- 42 login needs `FT_CLIENT_ID` and `FT_CLIENT_SECRET` in `.env` (see `.env.example`). Without them, the 42 button is hidden.

## Game statistics

- Every finished game is saved if at least one player has an account. Guests appear by nickname only; they have no statistics and are not ranked.
- Profile page: games, wins, losses, win rate, correct-answer rate, total XP and level, XP rank, 8 achievements, last 20 games (date, mode, result, teammates, opponents).
- Leaderboards (visible to everyone, with a prompt to log in for guests; only accounts are ranked): total XP, wins, and win rate (5 games minimum). Ties share the same rank.
- Rules for achievements and rankings live in `shared/src/stats.ts` and are unit-tested (`tests/stats.cjs`).

## Database schema

Defined in [server/prisma/schema.prisma](server/prisma/schema.prisma); migrations run when the server container starts.

| Table | Key fields | Relations |
| --- | --- | --- |
| `User` | `id` (Int, PK), `email` (String, unique), `username` (String), `usernameKey` (String, lowercase nickname, unique), `passwordHash` (String, null for 42-only accounts), `fortyTwoId` (Int, unique, nullable), `avatar` (String, uploaded file name, nullable), `avatarHero` (String, chosen hero, nullable), `createdAt` (DateTime) | has many `Session`, `MatchPlayer`, `Achievement`, `Friendship` (both sides), `Message` (sent and received), `Block` (both sides) |
| `Session` | `id` (String, SHA-256 of the cookie token, PK), `userId` (Int), `expiresAt` (DateTime), `createdAt` (DateTime) | belongs to `User` (deleted with it) |
| `Match` | `id` (Int, PK), `mode` (String), `difficulty` (String), `solo` (Boolean), `winnerTeam` (Int, nullable), `durationMs` (Int), `playedAt` (DateTime) | has many `MatchPlayer` |
| `MatchPlayer` | `id` (Int, PK), `matchId` (Int), `userId` (Int, null for guests), `name` (String), `hero` (String), `team` (Int), `won` (Boolean), `bossKill` (Boolean), `xp` (Int), `correct` (Int), `answered` (Int) | belongs to `Match` (deleted with it) and optionally to `User` (set to null if the user is deleted) |
| `Achievement` | `userId` (Int) + `code` (String) (composite PK), `unlockedAt` (DateTime) | belongs to `User` (deleted with it) |
| `Friendship` | `askerId` (Int) + `askedId` (Int) (composite PK), `accepted` (Boolean), `createdAt` (DateTime), `acceptedAt` (DateTime, nullable) | belongs to both `User`s (deleted with either) |
| `Message` | `id` (Int, PK), `senderId` (Int), `receiverId` (Int), `text` (String), `invite` (String, lobby code, nullable), `sentAt` (DateTime), `readAt` (DateTime, nullable) | belongs to both `User`s (deleted with either) |
| `Block` | `blockerId` (Int) + `blockedId` (Int) (composite PK), `createdAt` (DateTime) | belongs to both `User`s (deleted with either) |

## Project layout

```
shared/   types of the messages (protocol.ts) and game settings (rules.ts)
server/   NestJS: lobbies (lobby/), game rules (game/), questions (quiz/questions/, one file per category), accounts (accounts/), friends and online status (friends/), chat (chat/), statistics (stats/), database schema (prisma/)
client/   React screens (screens/), Phaser corridor (game/), network and state (net/), sounds (sound/)
tests/    unit tests (rules, accounts, stats), network tests (e2e, friends, chat), bot players
tools/    asset scripts (build_assets.py, build_biomes.py, lineup.py) and the balance simulation (simulate.cjs)
nginx/    HTTPS reverse proxy
```

## Resources

- [Phaser 3 documentation](https://newdocs.phaser.io/docs/3.90.0), [NestJS WebSockets](https://docs.nestjs.com/websockets/gateways), [Socket.IO](https://socket.io/docs/v4/)
- Assets: see [CREDITS.md](CREDITS.md). Most are CC0 or public domain; the desert background is CC-BY 4.0, the two desert tracks CC-BY 3.0, the owl is free to use (granted by its author), and the fonts are under the SIL Open Font License 1.1.
- AI usage: Claude (Anthropic) was used to scaffold the demo (lobby code reused from our previous prototype, quiz rules, Phaser corridor scene, tests) and to draft the sample questions, which were reviewed by the team.

## Team and modules

To be completed by the team: roles (PO, PM, tech lead, developers), chosen modules and points, and who did what. See `docs/GUIDE-EQUIPE.md`.

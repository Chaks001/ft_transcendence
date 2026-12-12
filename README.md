*This project has been created as part of the 42 curriculum by the ft_transcendence team.*

# Le Donjon du Savoir (The Dungeon of Knowledge)

A cooperative, real-time multiplayer quiz in medieval pixel art. A party of 1 to 5 adventurers walks down a dungeon corridor. Every monster asks a general-knowledge question: each player votes **secretly**, and the **majority** answer is the party's answer.

- Right answer → the party strikes the monster (one heart).
- Wrong answer, tie, or no vote → the monster strikes the party.
- Small monsters have 1 heart, the boss 3, the final boss (the Archmage) 5. The party starts with 5 hearts.
- On the way, an angel offers a gift, chosen by vote: **+1 max heart** or **full heal**.
- Experience points: right answers, being right against the majority, defeated monsters, victory.

Two modes:

- **Adventure** (`coop`): one party against the dungeon, solo or with friends.
- **Race** (`race`): two parties of real players, same path and same questions. The first to defeat the Archmage wins.

## Instructions

### With Docker (as in the evaluation)

```sh
make            # creates .env from .env.example if missing, then builds and starts everything
```

Other commands: `make down` (stop), `make logs`, `make re` (rebuild), `make fclean` (stop and erase the database).

Open <https://localhost:8443> (self-signed certificate: accept the browser warning).

### Development

Requirements: Node.js 22+.

```sh
npm install
npm run dev:server        # NestJS on http://localhost:3000
npm run dev:client        # Vite on http://localhost:5173 (proxies /api and /socket.io)
```

### Tests

```sh
npm test                                  # game rules, no network
npm run test:e2e   # full game over the network (server must be running; other address: SERVER_URL)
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
| Deployment | Docker Compose, nginx (HTTPS), PostgreSQL | One command; the database is ready for user accounts |

The server is authoritative: questions, answers, votes, hearts and timers all live on the server. A client only receives its own party's question, never the correct answer before the reveal, and never the other players' votes before the reveal.

## Project layout

```
shared/   types of the messages (protocol.ts) and game settings (rules.ts)
server/   NestJS: lobbies (lobby/), game rules (game/), questions (quiz/questions/, one file per category)
client/   React screens (screens/), Phaser corridor (game/), sounds (sound/)
tests/    rules tests, network end-to-end test, bot players
tools/    script that prepares the sprite sheets from the downloaded packs
nginx/    HTTPS reverse proxy
```

## Resources

- [Phaser 3 documentation](https://newdocs.phaser.io/docs/3.90.0), [NestJS WebSockets](https://docs.nestjs.com/websockets/gateways), [Socket.IO](https://socket.io/docs/v4/)
- Assets: see [CREDITS.md](CREDITS.md) (all CC0).
- AI usage: Claude (Anthropic) was used to scaffold the demo (lobby code reused from our previous prototype, quiz rules, Phaser corridor scene, tests) and to draft the sample questions, which were reviewed by the team.

## Team and modules

To be completed by the team: roles (PO, PM, tech lead, developers), chosen modules and points, and who did what. See `docs/GUIDE-EQUIPE.md`.

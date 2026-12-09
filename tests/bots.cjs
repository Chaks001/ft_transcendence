// Joueurs-robots pour essayer le jeu à plusieurs sans réunir l'équipe.
// Usage : node tests/bots.cjs <CODE> [nombre=2] [groupe=0|1]
// Ils rejoignent le salon, puis votent au hasard après quelques secondes de « réflexion ».

const { connect, wait } = require('./helpers.cjs');

const NAMES = ['Gauvain', 'Yvain', 'Mordred', 'Bohort', 'Tristan', 'Iseult', 'Viviane', 'Morgane'];
const HEROES = ['knight', 'wizard', 'huntress', 'fighter'];

async function bot(code, index, team) {
  const player = connect();
  await wait(300);
  const reply = await player.ask('lobby:join', { name: NAMES[index % NAMES.length], code });
  if (!reply.ok) return console.log(`${NAMES[index]} : ${reply.error}`);
  await player.ask('lobby:setHero', HEROES[(index + 1) % HEROES.length]);
  if (team !== undefined) await player.ask('lobby:setTeam', team);
  console.log(`${NAMES[index]} a rejoint ${code}`);

  let lastBeat = -1;
  player.socket.on('game:state', async (game) => {
    const mine = game.teams[0];
    if (mine.beat === lastBeat) return;
    lastBeat = mine.beat;
    if (mine.phase !== 'question' && mine.phase !== 'angel') return;
    await wait(2000 + Math.random() * 5000);
    if (mine.phase === 'question') player.socket.emit('game:vote', Math.floor(Math.random() * 4), () => {});
    else player.socket.emit('game:angelVote', Math.random() < 0.5 ? 'heart' : 'heal', () => {});
  });
  player.socket.on('lobby:state', (lobby) => {
    if (!lobby) process.exit(0);
  });
}

const [code, count = '2', team] = process.argv.slice(2);
if (!code) {
  console.log('Usage : node tests/bots.cjs <CODE> [nombre] [groupe]');
  process.exit(1);
}
// Les robots du groupe 1 prennent d'autres noms que ceux du groupe 0.
for (let i = 0; i < Number(count); i++) void bot(code.toUpperCase(), i + (team === '1' ? 4 : 0), team === undefined ? undefined : Number(team));

// Test de bout en bout par le réseau : salon, réglages, course à deux groupes, votes, reconnexion, fin de partie.
// Lancement : serveur démarré, puis `npm run test:e2e` (autre adresse : variable SERVER_URL).

const { randomUUID } = require('node:crypto');
const { SERVER_URL, account, check, connect, finish, until, wait } = require('./helpers.cjs');

// Pseudos d'invités uniques : un vrai compte « Lancelot » créé à la main ne fausse pas la vérification du classement.
const LANCELOT = `Lancelot${randomUUID().slice(0, 4)}`;
const GUENIEVRE = `Guenièvre${randomUUID().slice(0, 4)}`;

async function main() {
  // L'hôte joue avec un compte : sa partie doit être enregistrée dans ses statistiques (les deux autres sont invités).
  const arthur = await account('Arthur');
  const host = connect(undefined, arthur.cookie);
  const guest = connect();
  const third = connect();
  check('connexion des trois joueurs', await until(() => host.id && guest.id && third.id));

  // ---------- Salon ----------
  check('pseudo refusé', (await host.ask('lobby:create', { name: '!' })).ok === false);
  check('création du salon', (await host.ask('lobby:create', { name: 'Arthur' })).ok);
  await until(() => host.lobby);
  const { code } = host.lobby;
  check('code à 4 lettres', /^[A-Z]{4}$/.test(code));
  check('mauvais code refusé', (await guest.ask('lobby:join', { name: LANCELOT, code: 'ZZZZ' })).ok === false);
  check('un invité rejoint', (await guest.ask('lobby:join', { name: LANCELOT, code: code.toLowerCase() })).ok);
  check('un troisième rejoint', (await third.ask('lobby:join', { name: GUENIEVRE, code })).ok);
  await until(() => host.lobby.players.length === 3);

  check("seul l'hôte change les réglages", (await guest.ask('lobby:setSettings', { ...host.lobby.settings, difficulty: 'hard' })).ok === false);
  check('choix du héros', (await guest.ask('lobby:setHero', 'wizard')).ok);
  check('héros inconnu refusé', (await guest.ask('lobby:setHero', 'dragon')).ok === false);
  check('héros déjà pris dans le groupe refusé', (await third.ask('lobby:setHero', 'wizard')).ok === false);
  check('un héros par joueur dans le groupe', new Set(host.lobby.players.map((p) => p.hero)).size === 3);
  check('au moins une catégorie', (await host.ask('lobby:setSettings', { mode: 'coop', length: 'short', categories: [], difficulty: 'easy' })).ok === false);
  check('longueur inconnue refusée', (await host.ask('lobby:setSettings', { mode: 'coop', length: 'infinie', categories: ['morts'], difficulty: 'easy' })).ok === false);
  check('passage en course', (await host.ask('lobby:setSettings', { mode: 'race', length: 'short', categories: ['morts'], difficulty: 'easy' })).ok);
  await until(() => host.lobby.settings.mode === 'race');
  const teams = host.lobby.players.map((p) => p.team);
  check('les joueurs sont répartis en deux groupes', teams.includes(0) && teams.includes(1));
  // On met l'hôte et l'invité ensemble chez les Lions, le troisième chez les Dragons.
  await guest.ask('lobby:setTeam', 0);
  await third.ask('lobby:setTeam', 1);
  await host.ask('lobby:setTeam', 0);
  await until(() => host.lobby.players.filter((p) => p.team === 0).length === 2);
  check('groupes choisis', host.lobby.players.filter((p) => p.team === 1).length === 1);

  // ---------- Partie ----------
  check("l'invité ne peut pas lancer", (await guest.ask('lobby:start')).ok === false);
  check('lancement', (await host.ask('lobby:start')).ok);
  check('tout le monde reçoit la partie', await until(() => host.game && guest.game && third.game));
  check('chacun voit son groupe en premier', host.team().team === 0 && third.team().team === 1);
  check('deux groupes en course', host.game.teams.length === 2);

  check('première question', await until(() => host.team().phase === 'question' && third.team().phase === 'question', 8000));
  const question = host.team().question;
  check('question complète', question && [2, 4].includes(question.choices.length) && question.category === 'morts');
  check('les deux groupes ont la même question', JSON.stringify(third.team().question) === JSON.stringify(question));
  check("on ne voit pas la question de l'autre groupe", host.game.teams[1].question === null);

  check('vote', (await host.ask('game:vote', 2)).ok);
  check('vote invalide refusé', (await host.ask('game:vote', 9)).ok === false);
  check('vote secret : on sait qui a voté, pas quoi', await until(() => guest.team().players.find((p) => p.id === host.id).voted && !('vote' in guest.team().players[0])));
  check("son propre vote est rappelé", host.game.you.vote === 2);

  // L'invité se déconnecte, puis revient avec le même jeton.
  guest.socket.disconnect();
  await wait(300);
  const back = connect(guest.token);
  check('reconnexion : retour dans la partie', await until(() => back.game && back.team().phase === 'question'));
  check('reconnexion : même identifiant', back.id === guest.id);

  // Tout le monde a voté : la question se termine sans attendre les 20 secondes.
  await back.ask('game:vote', 2);
  check('fin anticipée quand tous ont voté', await until(() => host.team().phase === 'reveal', 3000));
  const reveal = host.team().reveal;
  check('révélation : bonne réponse et votes', reveal && reveal.correct >= 0 && reveal.votes[host.id] === 2 && reveal.votes[guest.id] === 2);
  check('révélation : réponse du groupe = majorité', reveal.teamAnswer === 2);
  const hearts = host.team().hearts;
  // Les deux Lions ont voté pareil : coup double, pour eux ou contre eux.
  check('cœurs cohérents avec la réponse', reveal.outcome === (reveal.correct === 2 ? 'hit' : 'hurt') && reveal.damage === 2 && hearts === (reveal.outcome === 'hit' ? 5 : 3));

  // ---------- Fin : les Dragons abandonnent, les Lions gagnent la course ----------
  third.socket.emit('lobby:leave');
  check('fin de partie', await until(() => host.result, 8000));
  check('les Lions gagnent', host.result.winner === 0);
  check('résultat : expérience des joueurs', host.result.players.every((p) => typeof p.xp === 'number'));
  check('résultat : le joueur parti y figure, marqué « parti »', host.result.players.some((p) => p.id === third.id && p.left));
  check('le joueur parti revient à l’accueil', third.lobby === null);
  check('retour au salon après la partie', await until(() => host.lobby.status === 'lobby'));
  check('on peut rejouer', (await host.ask('lobby:setSettings', { mode: 'coop', length: 'challenge', categories: ['morts'], difficulty: 'normal' })).ok);

  // ---------- Statistiques du compte de l'hôte ----------
  // La partie est enregistrée en arrière-plan : on relit les statistiques jusqu'à 3 s, sans compter sur un délai fixe.
  let stats;
  for (const end = Date.now() + 3000; Date.now() < end; await wait(100)) {
    stats = await arthur.api('/api/stats/me');
    if (stats.ok && stats.stats.games > 0) break;
  }
  check('partie enregistrée pour le compte : 1 partie, 1 victoire', stats.ok && stats.stats.games === 1 && stats.stats.wins === 1);
  check('le compte a une place au classement', stats.ok && Number.isInteger(stats.stats.rank));
  const [last] = stats.ok ? stats.history : [];
  check('historique : course gagnée, 1 vote', last && last.mode === 'race' && last.won && last.answered === 1);
  check('historique : les invités y figurent par leur pseudo', last && last.teammates.includes(LANCELOT) && last.opponents.includes(GUENIEVRE));
  const board = await (await fetch(`${SERVER_URL}/api/stats/leaderboard?by=wins`)).json();
  check('classement : les invités n’y sont pas', board.ok && board.leaderboard.entries.length > 0 && !board.leaderboard.entries.some((e) => [LANCELOT, GUENIEVRE].includes(e.username)));

  for (const p of [host, back, third]) p.socket.disconnect();
  finish();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

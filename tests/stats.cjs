// Tests des statistiques, sans base de données : succès, niveau, classements.
// Lancement : npm test.

const assert = require('node:assert/strict');
const shared = require('../shared/dist');
const { matchPlayers } = require('../server/dist/stats/stats.service');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const line = (over = {}) => ({ mode: 'coop', solo: false, won: false, bossKill: false, correct: 3, answered: 5, ...over });
const totals = (over = {}) => ({ games: 1, wins: 0, xp: 0, correct: 0, answered: 0, ...over });

test('succès : une défaite donne seulement « Première aventure »', () => {
  assert.deepEqual(shared.unlockedBy(line(), totals()), ['first-game']);
});

test('succès : victoire en solo contre l’Archimage', () => {
  const codes = shared.unlockedBy(line({ won: true, bossKill: true, solo: true }), totals({ wins: 1 }));
  assert.deepEqual(codes.sort(), ['archmage', 'first-game', 'first-win', 'lone-hero']);
});

test('succès : course gagnée', () => {
  assert.ok(shared.unlockedBy(line({ mode: 'race', won: true }), totals()).includes('race-champion'));
  assert.ok(!shared.unlockedBy(line({ mode: 'race', won: false }), totals()).includes('race-champion'));
});

test('succès : sans faute, avec au moins 5 questions', () => {
  assert.ok(shared.unlockedBy(line({ correct: 5, answered: 5 }), totals()).includes('flawless'));
  assert.ok(!shared.unlockedBy(line({ correct: 4, answered: 4 }), totals()).includes('flawless'));
  assert.ok(!shared.unlockedBy(line({ correct: 6, answered: 7 }), totals()).includes('flawless'));
});

test('succès : habitué (10 parties) et érudit (100 bonnes réponses)', () => {
  assert.ok(!shared.unlockedBy(line(), totals({ games: 9, correct: 99 })).some((c) => c === 'regular' || c === 'scholar'));
  const codes = shared.unlockedBy(line(), totals({ games: 10, correct: 100 }));
  assert.ok(codes.includes('regular') && codes.includes('scholar'));
});

test('succès : chaque code existe dans la liste', () => {
  const known = new Set(shared.ACHIEVEMENTS.map((a) => a.code));
  const all = shared.unlockedBy(line({ mode: 'race', won: true, bossKill: true, solo: true, correct: 5, answered: 5 }), totals({ games: 10, correct: 100 }));
  assert.equal(all.length, shared.ACHIEVEMENTS.length, 'une partie qui remplit toutes les règles débloque les 8 succès');
  for (const code of all) assert.ok(known.has(code), code);
});

test('niveau et statistiques', () => {
  assert.equal(shared.levelOf(0), 1);
  assert.equal(shared.levelOf(99), 1);
  assert.equal(shared.levelOf(250), 3);
  const s = shared.statsOf(totals({ games: 4, wins: 1, xp: 250, correct: 15, answered: 20 }), 2);
  assert.deepEqual([s.losses, s.winRate, s.accuracy, s.level, s.rank], [3, 25, 75, 3, 2]);
  const empty = shared.statsOf(totals({ games: 0 }), null);
  assert.deepEqual([empty.winRate, empty.accuracy], [null, null]);
});

test('classement : égalités à la même place (1, 2, 2, 4)', () => {
  const players = [
    { userId: 1, ...totals({ games: 3, xp: 300 }) },
    { userId: 2, ...totals({ games: 3, xp: 200 }) },
    { userId: 3, ...totals({ games: 5, xp: 200 }) },
    { userId: 4, ...totals({ games: 1, xp: 50 }) },
  ];
  const ranked = shared.rankBy('xp', players);
  assert.deepEqual(ranked.map((r) => [r.userId, r.rank]), [[1, 1], [3, 2], [2, 2], [4, 4]]);
});

test('classement : victoires, et % de victoires avec 5 parties minimum', () => {
  const players = [
    { userId: 1, ...totals({ games: 1, wins: 1 }) },
    { userId: 2, ...totals({ games: 10, wins: 6 }) },
    { userId: 3, ...totals({ games: 5, wins: 4 }) },
    { userId: 4, ...totals({ games: 0 }) },
  ];
  assert.deepEqual(shared.rankBy('wins', players).map((r) => r.userId), [2, 3, 1]);
  const rate = shared.rankBy('winRate', players);
  assert.deepEqual(rate.map((r) => [r.userId, r.value]), [[3, 80], [2, 60]]);
});

test('classement : type inconnu refusé', () => {
  assert.ok(shared.isLeaderboardKind('wins'));
  assert.ok(!shared.isLeaderboardKind('xp; DROP TABLE'));
});

// Résultat d'une course : `victory` dit comment chaque groupe a fini.
const raceResult = (lions, dragons, players) => ({
  mode: 'race',
  winner: lions.won ? 0 : dragons.won ? 1 : null,
  teams: [
    { team: 0, name: 'Lions', step: 5, pathLength: 6, victory: null, ...lions },
    { team: 1, name: 'Dragons', step: 2, pathLength: 6, victory: null, ...dragons },
  ],
  players: players.map((p) => ({ name: p.id, hero: 'knight', xp: 10, correct: 2, answered: 3, left: false, ...p })),
  durationMs: 60_000,
});

test('enregistrement : « Archimage vaincu » seulement si le boss final est battu', () => {
  const players = [{ id: 'a', team: 0 }, { id: 'b', team: 1 }];
  const accounts = new Map([['a', 1], ['b', 2]]);
  // Les Lions sont devant le boss (étape 5 sur 6) quand les Dragons tombent : victoire, mais boss vivant.
  const fell = matchPlayers(raceResult({ won: true, victory: 'rivalFell' }, { won: false }, players), accounts);
  assert.deepEqual(fell.map((p) => [p.userId, p.won, p.bossKill]), [[1, true, false], [2, false, false]]);
  const boss = matchPlayers(raceResult({ won: true, victory: 'boss' }, { won: false }, players), accounts);
  assert.deepEqual(boss.map((p) => [p.userId, p.won, p.bossKill]), [[1, true, true], [2, false, false]]);
});

test('enregistrement : un compte ouvert dans deux onglets ne compte qu’une fois', () => {
  const players = [{ id: 'onglet1', team: 0 }, { id: 'onglet2', team: 0 }, { id: 'invite', team: 0 }, { id: 'parti', team: 0, left: true }];
  const accounts = new Map([['onglet1', 7], ['onglet2', 7], ['invite', null], ['parti', 8]]);
  const lines = matchPlayers(raceResult({ won: true, victory: 'boss' }, { won: false }, players), accounts);
  assert.deepEqual(lines.map((p) => p.userId), [7, null, null, 8]);
  assert.deepEqual(lines.map((p) => p.name), ['onglet1', 'onglet2', 'invite', 'parti'], 'toutes les lignes restent dans l’historique');
  assert.equal(lines[3].won, false, 'partir avant la fin compte comme une défaite');
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed++;
    console.log(`ÉCHEC ${name}\n${error.stack}`);
  }
}
console.log(failed ? `\n${failed} test(s) en échec` : `\n${tests.length} tests réussis (statistiques)`);
process.exit(failed ? 1 : 0);

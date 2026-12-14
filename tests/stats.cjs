// Tests des statistiques, sans base de données : succès, niveau, classements.
// Lancement : npm test.

const assert = require('node:assert/strict');
const shared = require('../shared/dist');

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

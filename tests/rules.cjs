// Tests des règles du quiz, sans navigateur ni réseau : on fait avancer le temps à la main.
// Lancement : npm test (compile shared et server, puis lance ce fichier).

const assert = require('node:assert/strict');
const { Game, makePath } = require('../server/dist/game/game');
const { Run, majority, parried } = require('../server/dist/game/run');
const { QuestionDeck, QUESTION_BANK } = require('../server/dist/game/questions');
const { seededRandom } = require('../server/dist/game/random');
const shared = require('../shared/dist');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const player = (id, team = 0, hero = 'knight') => ({ id, name: id, hero, team, isHost: id === 'a', connected: true });
const settings = (mode = 'coop', length = 'short') => ({ mode, length, categories: shared.CATEGORIES.map((c) => c.id), difficulty: 'normal' });

/** Fait avancer la partie jusqu'à ce que `until` soit vrai (ou échoue au bout de trop d'étapes). */
function advance(game, clock, until) {
  for (let i = 0; i < 10_000; i++) {
    if (until()) return;
    clock.now += 100;
    game.tick(clock.now);
  }
  throw new Error('La partie ne progresse plus');
}

/** Bonne réponse de la question en cours d'un groupe (lue côté serveur). */
const correctOf = (run) => run.deck.get(run.questionNumber - 1).correct;
/** Une mauvaise réponse à la question en cours (2 ou 4 choix). */
const wrongOf = (run) => (correctOf(run) + 1) % run.deck.get(run.questionNumber - 1).choices.length;

test('majorité : seule en tête, sinon personne', () => {
  assert.equal(majority([1, 1, 2]), 1);
  assert.equal(majority([1, 2]), null);
  assert.equal(majority([null, null]), null);
  assert.equal(majority([3, null]), 3);
  assert.equal(majority([0, 0, 1, 1, 2]), null);
});

test('le parcours : décors dans l\'ordre, un ange par décor, les boss au bout de chaque décor', () => {
  const expected = { short: [5, ['castle']], medium: [10, ['forest', 'castle']], challenge: [20, ['forest', 'desert', 'castle']] };
  for (const [length, [fights, biomes]] of Object.entries(expected)) {
    for (let seed = 1; seed < 40; seed++) {
      const path = makePath(length, seededRandom(seed));
      const monsters = path.filter((s) => s.kind === 'monster');
      assert.equal(monsters.length, fights, `${length} : ${fights} combats`);
      assert.deepEqual([...new Set(path.map((s) => s.biome))], biomes);
      for (const biome of biomes) {
        const leg = path.filter((s) => s.biome === biome);
        assert.equal(leg.filter((s) => s.kind === 'angel').length, 1, 'un ange par décor');
        assert.notEqual(leg[0].kind, 'angel', "jamais d'ange avant le premier combat d'un décor");
        assert.notEqual(leg.at(-1).rank, 'minion', 'un boss garde la fin de chaque décor');
      }
      assert.equal(path.at(-1).rank, 'final');
      monsters.forEach((step, i) => {
        if (step.rank === 'minion') assert.ok(shared.MONSTERS[step.monster].biomes.includes(step.biome), `${step.monster} dans ${step.biome}`);
        assert.ok(step.count === 1 || (shared.MONSTERS[step.monster].pack && step.count <= 3), 'groupes de 2 ou 3, seulement pour les monstres qui en forment');
        if (i > 0 && step.rank === 'minion') assert.notEqual(step.monster, monsters[i - 1].monster, "pas deux fois le même monstre d'affilée");
      });
    }
  }
  assert.equal(makePath('challenge', seededRandom(1)).at(-1).monster, 'xavierNiel');
  assert.equal(makePath('medium', seededRandom(1)).at(-1).monster, 'archimede');
});

test('les groupes de monstres sont de plus en plus fréquents', () => {
  let early = 0;
  let late = 0;
  for (let seed = 1; seed < 400; seed++) {
    const minions = makePath('challenge', seededRandom(seed)).filter((s) => s.rank === 'minion');
    early += minions.slice(0, 5).filter((s) => s.count > 1).length;
    late += minions.slice(-6).filter((s) => s.count > 1).length;
  }
  assert.ok(late > early * 2, `forêt ${early} groupes, château ${late}`);
});

test('dégâts selon l\'accord du groupe', () => {
  const run = new Game(settings(), [player('a')], 0, seededRandom(1)).runs[0];
  run.monster = { id: 'rat', count: 1, hearts: 1, maxHearts: 1 };
  assert.equal(run.damage('hit', 3, 3), 2, 'tout le monde juste : coup double');
  assert.equal(run.damage('hit', 2, 3), 1, 'majorité juste : un coup');
  assert.equal(run.damage('hurt', 0, 3), 2, 'tout le monde faux : le monstre frappe deux fois');
  assert.equal(run.damage('hurt', 1, 3), 1, 'majorité fausse, un juste : un seul coup');
  assert.equal(run.damage('hurt', 1, 2), 1, 'égalité : un coup');
  assert.equal(run.damage('hit', 1, 1), 1, 'seul : comme une majorité');
  assert.equal(run.damage('hurt', 0, 1), 1, 'seul : comme une majorité');
  run.monster = { id: 'castleBoss', count: 1, hearts: 3, maxHearts: 3 };
  assert.equal(run.damage('hurt', 2, 3), 2, 'un boss frappe toujours 2');
  assert.equal(run.damage('hurt', 0, 1), 2, 'un boss frappe toujours 2, même seul');
});

test('un groupe de 3 rats : un rat par cœur, coup double quand tout le monde a juste', () => {
  const clock = { now: 0 };
  const path = [{ kind: 'monster', monster: 'rat', rank: 'minion', count: 3, biome: 'castle' }];
  const deck = new QuestionDeck([shared.CATEGORIES[0].id], 'normal', seededRandom(2));
  const run = new Run(0, [player('a'), player('b'), player('c')], path, deck, 0);
  const step = (until) => {
    for (let i = 0; i < 1000 && !until(); i++) run.tick((clock.now += 100));
  };
  step(() => run.phase === 'question');
  assert.deepEqual(run.view(clock.now, true).monster, { id: 'rat', name: 'Rat géant', rank: 'minion', count: 3, hearts: 3, maxHearts: 3 });
  const answer = correctOf(run);
  for (const id of ['a', 'b', 'c']) run.vote(id, answer, clock.now);
  step(() => run.phase === 'reveal');
  assert.equal(run.view(clock.now, true).reveal.damage, 2);
  assert.equal(run.monster.hearts, 1, 'deux rats tombent');
  step(() => run.phase === 'question');
  run.vote('a', correctOf(run), clock.now);
  run.vote('b', correctOf(run), clock.now);
  step(() => run.phase === 'reveal');
  assert.equal(run.monster.hearts, 0);
  step(() => run.finished);
  assert.equal(run.phase, 'won', 'dernière étape du parcours vaincue : victoire');
});

test('la banque de questions est valide', () => {
  assert.ok(QUESTION_BANK.length >= 50);
  const category = shared.CATEGORIES[0].id;
  const deck = new QuestionDeck([category], 'hard', seededRandom(3));
  const first = deck.get(0);
  assert.equal(first.category, category);
  assert.equal(first.difficulty, 'hard');
  assert.ok([2, 4].includes(first.choices.length));
  // La même question est toujours rendue à l'identique (les deux groupes d'une course voient la même chose).
  assert.deepEqual(deck.get(0), first);
  // Au-delà de la pioche, on repart pour un tour.
  for (let i = 0; i < 100; i++) assert.equal(deck.get(i).category, category);
});

test('chaque catégorie a des questions des 3 difficultés', () => {
  for (const { id } of shared.CATEGORIES)
    for (const { id: level } of shared.DIFFICULTIES)
      assert.ok(QUESTION_BANK.some((q) => q.category === id && q.difficulty === level), `${id} : aucune question « ${level} »`);
});

test('pas de question en double', () => {
  const seen = new Set();
  for (const q of QUESTION_BANK) {
    assert.ok(!seen.has(q.question), `question en double : « ${q.question} »`);
    seen.add(q.question);
  }
});

test('chaque image des questions existe', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  for (const q of QUESTION_BANK) {
    if (!q.image) continue;
    const file = path.join(__dirname, '../client/public/assets/quiz', q.image);
    assert.ok(fs.existsSync(file), `image manquante : ${q.image} (question « ${q.question} »)`);
  }
});

test('aventure : toujours juste → victoire', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a'), player('b')], 0, seededRandom(7));
  const [run] = game.runs;
  let questions = 0;
  while (!game.result) {
    advance(game, clock, () => run.phase === 'question' || run.phase === 'angel' || game.result);
    if (game.result) break;
    if (run.phase === 'angel') {
      game.angelVote('a', 'heart', clock.now);
      game.angelVote('b', 'heart', clock.now);
    } else {
      questions++;
      const answer = correctOf(run);
      game.vote('a', answer, clock.now);
      game.vote('b', answer, clock.now);
    }
    advance(game, clock, () => run.phase === 'reveal' || run.phase === 'angelReveal');
  }
  assert.equal(game.result.winner, 0);
  // Tout le monde a juste : chaque bonne réponse retire 2 cœurs au monstre.
  const monsterHearts = run.path.filter((s) => s.kind === 'monster').map((s) => shared.MONSTER_HEARTS[s.rank] * s.count);
  const expected = monsterHearts.reduce((n, h) => n + Math.ceil(h / 2), 0);
  assert.equal(questions, expected, 'deux cœurs de monstre par bonne réponse unanime');
  assert.equal(run.hearts, 6, "5 cœurs + le cœur bonus de l'ange");
  const a = game.result.players.find((p) => p.id === 'a');
  assert.equal(a.correct, questions);
  const totalHearts = monsterHearts.reduce((n, h) => n + h, 0);
  assert.equal(a.xp, questions * shared.XP_CORRECT + totalHearts * shared.XP_PER_MONSTER_HEART + shared.XP_VICTORY);
});

test('parade : une égalité qui contient la bonne réponse', () => {
  assert.equal(parried([1, 2], 1), true, 'à deux : un juste, un faux');
  assert.equal(parried([1, 2, 3], 2), true, 'trois réponses différentes, dont la bonne');
  assert.equal(parried([1, 1, 2, 2], 2), true, 'deux contre deux');
  assert.equal(parried([1, 2, null], 1), true, 'un absent ne compte pas');
  assert.equal(parried([1, 1, 2, 3], 2), false, 'la majorité a faux');
  assert.equal(parried([1, 1, 2, 2], 3), false, 'égalité sans la bonne réponse');
  assert.equal(parried([1, 1], 1), false, "pas d'égalité : c'est un coup réussi");
  assert.equal(parried([null], 1), false, 'personne n’a voté');
  assert.equal(parried([2], 1), false, 'seul : jamais de parade');
});

test('aventure : parade sur égalité, le monstre frappe sur mauvaise réponse, défaite à 0 cœur', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a'), player('b')], 0, seededRandom(8));
  const [run] = game.runs;
  advance(game, clock, () => run.phase === 'question');
  const answer = correctOf(run);
  // Égalité : un juste, un faux. Le groupe pare, personne n'est touché.
  game.vote('a', answer, clock.now);
  game.vote('b', wrongOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.equal(run.hearts, 5);
  assert.equal(run.monster.hearts, run.monster.maxHearts, 'le monstre non plus');
  const view = game.viewFor('a', clock.now).teams[0];
  assert.equal(view.reveal.outcome, 'parry');
  assert.equal(view.reveal.damage, 0);
  assert.equal(view.reveal.teamAnswer, null);
  assert.equal(run.players.get('a').xp, shared.XP_CORRECT);
  // Les deux ont faux : le monstre frappe.
  advance(game, clock, () => run.phase === 'question');
  game.vote('a', wrongOf(run), clock.now);
  game.vote('b', wrongOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.equal(game.viewFor('a', clock.now).teams[0].reveal.outcome, 'hurt');
  assert.equal(run.hearts, 3, 'personne n’avait juste : coup double');
  // Personne ne répond : le monstre frappe à chaque fois, jusqu'à la défaite.
  advance(game, clock, () => game.result);
  assert.equal(game.result.winner, null);
  assert.equal(run.phase, 'lost');
});

test('la question se termine plus tôt quand tous les joueurs présents ont voté', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a'), player('b')], 0, seededRandom(9));
  const [run] = game.runs;
  advance(game, clock, () => run.phase === 'question');
  const start = clock.now;
  game.setConnected('b', false, clock.now);
  game.vote('a', 0, clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.ok(clock.now - start <= shared.ALL_VOTED_MS + 100, 'le joueur coupé ne bloque pas la question');
});

test("l'ange : soin complet choisi par la majorité", () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a'), player('b'), player('c')], 0, seededRandom(10));
  const [run] = game.runs;
  // On arrive jusqu'à l'ange en répondant faux à la première question, puis juste.
  let first = true;
  while (run.phase !== 'angel') {
    advance(game, clock, () => run.phase === 'question' || run.phase === 'angel');
    if (run.phase === 'angel') break;
    const answer = first ? wrongOf(run) : correctOf(run);
    first = false;
    for (const id of ['a', 'b', 'c']) game.vote(id, answer, clock.now);
    advance(game, clock, () => run.phase === 'reveal');
  }
  assert.equal(run.hearts, 3, 'tout le monde faux : 2 cœurs perdus');
  game.angelVote('a', 'heal', clock.now);
  game.angelVote('b', 'heal', clock.now);
  game.angelVote('c', 'heart', clock.now);
  advance(game, clock, () => run.phase === 'angelReveal');
  assert.equal(run.hearts, 5);
  assert.equal(run.maxHearts, 5);
  assert.equal(game.viewFor('a', clock.now).teams[0].angelGift, 'heal');
});

test("course : les deux groupes ont les mêmes questions ; le premier à finir gagne", () => {
  const clock = { now: 0 };
  const game = new Game(settings('race'), [player('a', 0), player('b', 1)], 0, seededRandom(11));
  const [lions, dragons] = game.runs;
  advance(game, clock, () => lions.phase === 'question' && dragons.phase === 'question');
  const viewA = game.viewFor('a', clock.now);
  const viewB = game.viewFor('b', clock.now);
  assert.deepEqual(viewA.teams[0].question, viewB.teams[0].question);
  // Chacun voit d'abord son groupe, et pas la question de l'autre.
  assert.equal(viewB.teams[0].team, 1);
  assert.equal(viewA.teams[1].question, null);

  // Les Lions répondent juste à tout, les Dragons ne répondent jamais.
  while (!game.result) {
    advance(game, clock, () => lions.phase === 'question' || lions.phase === 'angel' || game.result);
    if (game.result) break;
    if (lions.phase === 'angel') game.angelVote('a', 'heal', clock.now);
    else game.vote('a', correctOf(lions), clock.now);
    advance(game, clock, () => lions.phase !== 'question' && lions.phase !== 'angel');
  }
  // Les Dragons tombent avant que les Lions ne finissent : les Lions gagnent la course.
  assert.equal(game.result.winner, 0);
  assert.equal(dragons.phase, 'lost');
});

test('course : un groupe vidé de ses joueurs perd', () => {
  const clock = { now: 0 };
  const game = new Game(settings('race'), [player('a', 0), player('b', 1)], 0, seededRandom(12));
  game.abandon('b', 0);
  assert.equal(game.runs[1].phase, 'lost');
  assert.equal(game.runs[0].phase, 'won');
  advance(game, clock, () => game.result);
  assert.equal(game.result.winner, 0);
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
console.log(failed ? `\n${failed} test(s) en échec` : `\n${tests.length} tests réussis`);
process.exit(failed ? 1 : 0);

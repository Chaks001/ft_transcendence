// Tests des règles du quiz, sans navigateur ni réseau : on fait avancer le temps à la main.
// Lancement : npm test (compile shared et server, puis lance ce fichier).

const assert = require('node:assert/strict');
const { Game, makePath } = require('../server/dist/game/game');
const { majority } = require('../server/dist/game/run');
const { QuestionDeck, QUESTION_BANK } = require('../server/dist/game/questions');
const { seededRandom } = require('../server/dist/game/random');
const shared = require('../shared/dist');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const player = (id, team = 0, hero = 'knight') => ({ id, name: id, hero, team, isHost: id === 'a', connected: true });
const settings = (mode = 'coop') => ({ mode, categories: shared.CATEGORIES.map((c) => c.id), difficulty: 'normal' });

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

test('le parcours : 3 petits monstres, un boss, le boss final et un ange', () => {
  for (let seed = 1; seed < 50; seed++) {
    const path = makePath(seededRandom(seed));
    assert.equal(path.length, 6);
    const ranks = path.filter((s) => s.kind === 'monster').map((s) => s.rank);
    assert.deepEqual(ranks, ['minion', 'minion', 'minion', 'boss', 'final']);
    const angel = path.findIndex((s) => s.kind === 'angel');
    assert.ok(angel >= 2 && angel <= 4, `ange à la place ${angel}`);
    const monsters = path.filter((s) => s.kind === 'monster').map((s) => s.monster);
    assert.equal(new Set(monsters).size, 5, 'pas deux fois le même monstre');
  }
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
  assert.equal(game.result.teams[0].victory, 'boss', 'gagné en battant l’Archimage');
  assert.equal(questions, 1 + 1 + 1 + 3 + 5, 'une bonne réponse par cœur de monstre');
  assert.equal(run.hearts, 6, "5 cœurs + le cœur bonus de l'ange");
  const a = game.result.players.find((p) => p.id === 'a');
  assert.equal(a.correct, 11);
  // 11 bonnes réponses, 11 cœurs de monstres, la victoire.
  assert.equal(a.xp, 11 * shared.XP_CORRECT + 11 * shared.XP_PER_MONSTER_HEART + shared.XP_VICTORY);
});

test('aventure : égalité ou mauvaise réponse → le monstre frappe, défaite à 0 cœur', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a'), player('b')], 0, seededRandom(8));
  const [run] = game.runs;
  advance(game, clock, () => run.phase === 'question');
  const answer = correctOf(run);
  // Égalité : un juste, un faux.
  game.vote('a', answer, clock.now);
  game.vote('b', wrongOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.equal(run.hearts, 4);
  const view = game.viewFor('a', clock.now).teams[0];
  assert.equal(view.reveal.outcome, 'hurt');
  assert.equal(view.reveal.teamAnswer, null);
  // Le joueur qui avait raison contre le groupe gagne un bonus.
  assert.equal(run.players.get('a').xp, shared.XP_CORRECT + shared.XP_AGAINST_MAJORITY);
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
  assert.equal(run.hearts, 4);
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
  // Les Lions battent l'Archimage avant que les Dragons ne tombent : ils gagnent la course.
  assert.equal(game.result.winner, 0);
  assert.equal(dragons.phase, 'lost');
  assert.equal(game.result.teams[0].victory, 'boss');
  assert.equal(game.result.teams[1].victory, null);
});

test('course : si les rivaux tombent, la victoire ne parle pas de l’Archimage', () => {
  const clock = { now: 0 };
  const game = new Game(settings('race'), [player('a', 0), player('b', 1)], 0, seededRandom(11));
  const [lions, dragons] = game.runs;
  // Les Dragons répondent toujours faux, les Lions ne répondent jamais : les Dragons tombent les premiers.
  while (!game.result) {
    advance(game, clock, () => dragons.phase === 'question' || dragons.phase === 'angel' || game.result);
    if (game.result) break;
    if (dragons.phase === 'angel') game.angelVote('b', 'heal', clock.now);
    else game.vote('b', wrongOf(dragons), clock.now);
    advance(game, clock, () => dragons.phase !== 'question' && dragons.phase !== 'angel');
  }
  assert.equal(game.result.winner, 0);
  assert.equal(lions.step < lions.path.length - 1, true, 'les Lions n’ont pas atteint l’Archimage');
  assert.equal(game.result.teams[0].victory, 'rivalFell');
});

test('course : un groupe vidé de ses joueurs perd', () => {
  const clock = { now: 0 };
  const game = new Game(settings('race'), [player('a', 0), player('b', 1)], 0, seededRandom(12));
  game.abandon('b', 0);
  assert.equal(game.runs[1].phase, 'lost');
  assert.equal(game.runs[0].phase, 'won');
  assert.equal(game.viewFor('a', 0).teams[0].victory, 'rivalLeft', 'l’écran de jeu sait que les rivaux sont partis');
  advance(game, clock, () => game.result);
  assert.equal(game.result.winner, 0);
  assert.equal(game.result.teams[0].victory, 'rivalLeft');
});

test('aventure : un joueur qui part reste dans le résultat, marqué « parti »', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a'), player('b')], 0, seededRandom(13));
  game.abandon('b', 0);
  const run = game.runs[0];
  assert.equal(run.players.size, 1, 'b ne vote plus');
  assert.notEqual(run.phase, 'lost', 'a continue seul');
  game.abandon('a', 0);
  assert.equal(run.phase, 'lost', 'groupe vide : défaite');
  const result = game.finishNow(clock.now);
  assert.deepEqual(result.players.map((p) => [p.id, p.left]).sort(), [['a', true], ['b', true]]);
  assert.equal(game.finishNow(clock.now + 5000), result, 'le résultat est calculé une seule fois');
});

test('course : partir compte comme une défaite, même si son groupe gagne', () => {
  const clock = { now: 0 };
  const game = new Game(settings('race'), [player('a', 0), player('b', 1), player('c', 0)], 0, seededRandom(14));
  game.abandon('c', 0);
  game.abandon('b', 0);
  advance(game, clock, () => game.result);
  assert.equal(game.result.winner, 0);
  const left = Object.fromEntries(game.result.players.map((p) => [p.id, p.left]));
  assert.deepEqual(left, { a: false, b: true, c: true });
});

test('partir pendant l’animation de victoire ne retire pas la victoire', () => {
  const clock = { now: 0 };
  const game = new Game(settings('race'), [player('a', 0), player('b', 1)], 0, seededRandom(15));
  game.abandon('b', 0); // les Lions (a) gagnent : leur groupe passe en « won »
  assert.equal(game.runs[0].phase, 'won');
  game.abandon('a', 0); // a part pendant l'animation de fin
  advance(game, clock, () => game.result);
  assert.equal(game.result.players.find((p) => p.id === 'a').left, false);
});

// ---------- Pouvoirs des héros ----------

/** Partie à deux joueurs (a avec le héros `hero`, b chevalier ou mage), arrêtée à la première question. */
function powerGame(hero, { choices = null, other = 'knight' } = {}) {
  // On cherche une graine dont la première question a le bon nombre de réponses (2 ou 4).
  for (let seed = 1; seed < 500; seed++) {
    const clock = { now: 0 };
    const game = new Game(settings(), [player('a', 0, hero), player('b', 0, other)], 0, seededRandom(seed));
    const [run] = game.runs;
    if (choices && run.deck.get(0).choices.length !== choices) continue;
    advance(game, clock, () => run.phase === 'question');
    return { game, run, clock };
  }
  throw new Error('aucune graine ne convient');
}

test('Mage : retire 2 mauvaises réponses, une seule fois', () => {
  const { game, run, clock } = powerGame('wizard', { choices: 4 });
  const correct = correctOf(run);
  // b vote faux avant le sort : si sa réponse est retirée, son vote doit être effacé.
  game.vote('b', wrongOf(run), clock.now);
  assert.equal(game.power('a', clock.now), null);
  const { removed } = game.viewFor('a', clock.now).teams[0].question;
  assert.equal(removed.length, 2);
  assert.ok(!removed.includes(correct), 'la bonne réponse reste');
  assert.equal(new Set(removed).size, 2);
  if (removed.includes(wrongOf(run))) assert.equal(run.players.get('b').vote, null, 'vote pour une réponse retirée effacé');
  assert.ok(game.vote('b', removed[0], clock.now), 'voter pour une réponse retirée est refusé');
  assert.ok(game.power('a', clock.now), 'le pouvoir ne sert qu’une fois');
  assert.equal(game.viewFor('b', clock.now).teams[0].players.find((p) => p.id === 'a').powerUsed, true);
});

test('Mage : impossible sur une question à deux choix', () => {
  const { game, clock } = powerGame('wizard', { choices: 2 });
  assert.ok(game.power('a', clock.now) !== null);
  assert.equal(game.runs[0].players.get('a').powerUsed, false, 'le pouvoir reste disponible');
});

test('Chevalier : le bouclier évite la perte d’un cœur, pour une seule question', () => {
  const { game, run, clock } = powerGame('knight', { other: 'wizard' });
  assert.equal(game.power('a', clock.now), null);
  assert.equal(game.viewFor('b', clock.now).teams[0].question.shield, true, 'tout le groupe voit le bouclier');
  game.vote('a', wrongOf(run), clock.now);
  game.vote('b', wrongOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.equal(run.hearts, 5);
  const { reveal } = game.viewFor('a', clock.now).teams[0];
  assert.equal(reveal.outcome, 'hurt');
  assert.equal(reveal.shield, true);
  // Question suivante : plus de bouclier.
  advance(game, clock, () => run.phase === 'question');
  assert.equal(game.viewFor('a', clock.now).teams[0].question.shield, false);
  game.vote('a', wrongOf(run), clock.now);
  game.vote('b', wrongOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.equal(run.hearts, 4);
});

test('Chasseresse : la flèche touche le monstre même si la réponse est fausse', () => {
  const { game, run, clock } = powerGame('huntress');
  assert.equal(game.power('a', clock.now), null);
  game.vote('a', wrongOf(run), clock.now);
  game.vote('b', wrongOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  const { reveal } = game.viewFor('a', clock.now).teams[0];
  assert.equal(run.hearts, 4, 'la flèche ne protège pas le groupe');
  assert.equal(run.monster.hearts, 0, 'le petit monstre (1 cœur) tombe');
  assert.equal(reveal.killed, true);
  assert.equal(reveal.arrow, true);
  // Le groupe passe au monstre suivant.
  advance(game, clock, () => run.phase === 'walk');
  assert.equal(run.step, 1);
});

test('Chasseresse : avec une bonne réponse, le monstre perd 2 cœurs', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a', 0, 'huntress'), player('b')], 0, seededRandom(21));
  const [run] = game.runs;
  // On répond juste jusqu'au premier boss (3 cœurs).
  while (!(run.phase === 'question' && run.monster && run.monster.maxHearts === 3)) {
    advance(game, clock, () => run.phase === 'question' || run.phase === 'angel');
    if (run.phase === 'angel') {
      advance(game, clock, () => run.phase === 'walk');
      continue;
    }
    if (run.monster.maxHearts === 3) break;
    for (const id of ['a', 'b']) game.vote(id, correctOf(run), clock.now);
    advance(game, clock, () => run.phase === 'reveal');
  }
  assert.equal(game.power('a', clock.now), null);
  for (const id of ['a', 'b']) game.vote(id, correctOf(run), clock.now);
  advance(game, clock, () => run.phase === 'reveal');
  assert.equal(run.monster.hearts, 1);
});

test('Bretteur : la feinte change de question sans perdre de cœur', () => {
  const { game, run, clock } = powerGame('fighter');
  const before = game.viewFor('a', clock.now).teams[0].question;
  game.vote('b', 0, clock.now);
  clock.now += 15_000;
  game.tick(clock.now);
  assert.equal(game.power('a', clock.now), null);
  const view = game.viewFor('a', clock.now).teams[0];
  assert.equal(view.phase, 'question');
  assert.equal(view.question.number, before.number + 1, 'nouvelle question');
  assert.equal(view.phaseRemainingMs, shared.QUESTION_MS, 'chrono relancé');
  assert.equal(run.players.get('b').vote, null, 'votes effacés');
  assert.equal(run.hearts, 5);
});

test('un pouvoir ne se lance que pendant une question', () => {
  const clock = { now: 0 };
  const game = new Game(settings(), [player('a', 0, 'knight')], 0, seededRandom(3));
  assert.equal(game.runs[0].phase, 'walk');
  assert.ok(game.power('a', clock.now));
  assert.ok(game.power('inconnu', clock.now));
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

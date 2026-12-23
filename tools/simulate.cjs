// Simulateur d'équilibrage : joue des milliers de parties avec les vraies règles du serveur
// (parcours, dégâts, anges, cœurs), avec des joueurs fictifs qui trouvent la bonne réponse
// avec une précision donnée. Rien n'est recopié : on pilote le moteur compilé (server/dist).
//
// Lancement : npm run simulate
// Options   : npm run simulate -- --parties 2000 --longueur challenge --joueurs 1,2,4 --precision 0.6,0.8
//             --reponse 8 (secondes pour que tout le groupe ait voté) --ecart 0.2 --graine 1
//
// Modèle des joueurs (simplifié, à garder en tête en lisant les résultats) :
// - « précision 70 % » : un joueur trouve en moyenne 7 questions sur 10 ;
// - chaque question est un peu plus facile ou plus dure que la moyenne (± écart, pareil pour tout le groupe),
//   ce qui fait que les joueurs se trompent un peu ensemble, comme en vrai ;
// - une mauvaise réponse est prise au hasard parmi les autres choix (3, ou 1 pour un Vrai/Faux) ;
// - l'ange lance son dé à 4 faces (rien, cœur bonus, soin complet, pouvoirs retrouvés) ;
// - personne n'utilise de pouvoir : la face « pouvoirs » ne change donc rien ici.

const { makePath } = require('../server/dist/game/game');
const { Run } = require('../server/dist/game/run');
const { QuestionDeck } = require('../server/dist/game/questions');
const { seededRandom } = require('../server/dist/game/random');
const shared = require('../shared/dist');

// ---------- Options ----------

function options(argv) {
  const opts = {
    parties: 2000,
    longueur: Object.keys(shared.GAME_LENGTHS),
    joueurs: [1, 2, 3, 4],
    precision: [0.5, 0.6, 0.7, 0.8, 0.9],
    reponse: 8,
    ecart: 0.2,
    graine: 1,
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, '');
    const value = argv[i + 1];
    if (!(key in opts) || value === undefined) {
      console.error(`Option inconnue ou sans valeur : ${argv[i]}`);
      process.exit(1);
    }
    const list = value.split(',');
    if (key === 'longueur') opts.longueur = list;
    else if (key === 'joueurs' || key === 'precision') opts[key] = list.map(Number);
    else opts[key] = Number(value);
  }
  for (const l of opts.longueur) if (!shared.GAME_LENGTHS[l]) fail(`Longueur inconnue : ${l} (${Object.keys(shared.GAME_LENGTHS).join(', ')})`);
  for (const n of opts.joueurs) if (!Number.isInteger(n) || n < 1 || n > shared.MAX_TEAM_SIZE) fail(`Joueurs : de 1 à ${shared.MAX_TEAM_SIZE}`);
  for (const p of opts.precision) if (!(p >= 0 && p <= 1)) fail('Précision : entre 0 et 1 (0.7 = 70 %)');
  if (!(opts.parties >= 1)) fail('Parties : au moins 1');
  return opts;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

// ---------- Une partie ----------

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Joue une partie complète et renvoie ce qu'il faut pour les statistiques. */
function play({ length, players, accuracy, spread, answerMs, random }) {
  const path = makePath(length, random);
  const deck = new QuestionDeck(shared.CATEGORIES.map((c) => c.id), 'normal', random);
  const ids = Array.from({ length: players }, (_, i) => `j${i}`);
  let now = 0;
  const run = new Run(0, ids.map((id) => ({ id, name: id, hero: 'knight', connected: true })), path, deck, now, random);
  let questions = 0;
  let hits = 0;

  for (let guard = 0; !run.done; guard++) {
    if (guard > 100_000) throw new Error('La partie ne se termine pas');
    if (run.phase === 'question') {
      questions++;
      const { correct, choices } = run.question;
      const p = clamp(accuracy + (random() * 2 - 1) * spread, 0, 1);
      // Le dernier vote arrive entre la moitié et une fois et demie du temps moyen.
      now = run.phaseStart + Math.min(answerMs * (0.5 + random()), shared.QUESTION_MS - 1);
      for (const id of ids) {
        let choice = correct;
        if (random() >= p) {
          // Une mauvaise réponse au hasard parmi les autres choix (3, ou 1 pour un Vrai/Faux).
          choice = Math.floor(random() * (choices.length - 1));
          if (choice >= correct) choice++;
        }
        run.vote(id, choice, now);
      }
      now = run.phaseEnd;
      run.tick(now);
      if (run.reveal?.outcome === 'hit') hits++;
      continue;
    }
    now = run.phaseEnd;
    run.tick(now);
  }

  const won = run.phase === 'won';
  const xp = [...run.players.values()].reduce((sum, p) => sum + p.xp, 0) / players;
  return {
    won,
    questions,
    hits,
    minutes: now / 60_000,
    heartsLeft: run.hearts,
    fallStep: won ? null : path[run.step],
    repeated: questions > deck.firstRound,
    xp,
  };
}

// ---------- Statistiques ----------

function simulate(opts, length, players, accuracy) {
  const stats = { games: 0, wins: 0, questions: 0, hits: 0, minutes: 0, winHearts: 0, repeated: 0, xp: 0, falls: [] };
  for (let i = 0; i < opts.parties; i++) {
    // Une graine par partie : les résultats sont identiques d'une exécution à l'autre.
    const seed = opts.graine * 1_000_003 + i * 7919 + players * 131 + Math.round(accuracy * 1000);
    const r = play({ length, players, accuracy, spread: opts.ecart, answerMs: opts.reponse * 1000, random: seededRandom(seed) });
    stats.games++;
    stats.questions += r.questions;
    stats.hits += r.hits;
    stats.minutes += r.minutes;
    stats.repeated += r.repeated ? 1 : 0;
    stats.xp += r.xp;
    if (r.won) {
      stats.wins++;
      stats.winHearts += r.heartsLeft;
    } else stats.falls.push(r.fallStep);
  }
  return stats;
}

const pct = (x) => `${Math.round(x * 100)} %`;
const pad = (s, n) => String(s).padStart(n);
const fmt = (x, digits = 0) => x.toFixed(digits).replace('.', ',');

function table(title, opts, cells, cell) {
  console.log(`\n${title}`);
  console.log(`${''.padEnd(12)}${opts.precision.map((p) => pad(pct(p), 9)).join('')}`);
  for (const n of opts.joueurs) {
    const label = `${n} joueur${n > 1 ? 's' : ''}`;
    console.log(`${label.padEnd(12)}${opts.precision.map((p) => pad(cell(cells.get(`${n}/${p}`)), 9)).join('')}`);
  }
}

/** Où tombent les groupes : par région, et sur quel boss. */
function falls(opts, cells) {
  const all = [...cells.values()].flatMap((s) => s.falls);
  if (all.length === 0) return '  aucune défaite';
  const byPlace = new Map();
  for (const step of all) {
    const region = shared.BIOME_NAMES[step.biome];
    const where = step.rank === 'minion' ? `${region}, petits monstres` : `${region}, ${shared.MONSTERS[step.monster].name}`;
    byPlace.set(where, (byPlace.get(where) ?? 0) + 1);
  }
  return [...byPlace.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([where, n]) => `  ${pad(pct(n / all.length), 5)}  ${where}`)
    .join('\n');
}

function main() {
  const opts = options(process.argv.slice(2));
  const started = Date.now();
  console.log('Simulateur d\'équilibrage du Donjon du Savoir');
  console.log(
    `${opts.parties} parties par case · difficulté Normale, tous les thèmes · ` +
      `vote du groupe en ~${opts.reponse} s · questions ± ${pct(opts.ecart)} de difficulté`,
  );
  console.log('Précision = part des questions qu\'un joueur trouve seul (70 % = 7 sur 10).');

  for (const length of opts.longueur) {
    const cells = new Map();
    for (const n of opts.joueurs) for (const p of opts.precision) cells.set(`${n}/${p}`, simulate(opts, length, n, p));

    const info = shared.GAME_LENGTHS[length];
    console.log(`\n=== ${info.name} : ${info.description} ===`);
    table('Victoires', opts, cells, (s) => pct(s.wins / s.games));
    table('Durée moyenne d\'une partie (minutes)', opts, cells, (s) => fmt(s.minutes / s.games, 1));
    table('Questions posées en moyenne', opts, cells, (s) => fmt(s.questions / s.games));
    table('Bonnes réponses du groupe (vote majoritaire)', opts, cells, (s) => pct(s.hits / s.questions));
    table('Cœurs restants en cas de victoire', opts, cells, (s) => (s.wins ? fmt(s.winHearts / s.wins, 1) : '–'));
    table('XP gagnée par joueur', opts, cells, (s) => fmt(s.xp / s.games));
    const repeated = [...cells.values()].reduce((sum, s) => sum + s.repeated, 0) / (cells.size * opts.parties);
    if (repeated > 0) console.log(`\nParties où une question revient (pioche épuisée) : ${pct(repeated)}`);
    console.log('\nOù tombent les groupes (toutes les cases ci-dessus ensemble) :');
    console.log(falls(opts, cells));
  }
  console.log(`\nTerminé en ${fmt((Date.now() - started) / 1000, 1)} s.`);
}

// Lancé directement : affiche les tableaux. Importé : sert à tester une variante des règles.
if (require.main === module) main();
module.exports = { play, simulate };

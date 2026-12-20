// Outils communs aux tests réseau : vérifications, attente, joueur connecté au serveur.
const { randomUUID } = require('node:crypto');
const { io } = require('socket.io-client');

const SERVER_URL = process.env.SERVER_URL ?? 'http://localhost:3000';

let failures = 0;

/** Affiche une vérification et retient les échecs. */
function check(label, ok) {
  console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${label}`);
  if (!ok) failures++;
}

/** Affiche le bilan et termine le programme (code 1 en cas d'échec). */
function finish() {
  console.log(failures === 0 ? '\nTOUS LES TESTS PASSENT' : `\n${failures} ÉCHEC(S)`);
  process.exit(failures ? 1 : 0);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Attend qu'une condition soit vraie (vérifiée toutes les 50 ms), ou échoue après `timeoutMs`. */
async function until(condition, timeoutMs = 10_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (condition()) return true;
    await wait(50);
  }
  return false;
}

/**
 * Connecte un joueur, qui retient ce que le serveur lui envoie. Le même jeton permet de revenir dans sa partie.
 * `cookie` : connexion avec un compte (cookie de session reçu par `account`).
 */
function connect(token = randomUUID(), cookie = undefined) {
  // rejectUnauthorized : accepte le certificat auto-signé de docker compose (seulement dans les tests).
  const socket = io(SERVER_URL, {
    auth: { token },
    transports: ['websocket'],
    forceNew: true,
    rejectUnauthorized: false,
    ...(cookie && { extraHeaders: { cookie } }),
  });
  const player = {
    socket,
    token,
    id: null,
    lobby: null,
    game: null,
    result: null,
    /** Envoie une demande et attend la réponse du serveur. */
    ask: (event, ...args) => new Promise((resolve) => socket.emit(event, ...args, resolve)),
    /** Son groupe dans le dernier état reçu. */
    team: () => player.game?.teams[0],
  };
  socket.on('server:welcome', ({ playerId }) => (player.id = playerId));
  socket.on('lobby:state', (lobby) => (player.lobby = lobby));
  socket.on('game:state', (game) => (player.game = game));
  socket.on('game:over', (result) => (player.result = result));
  return player;
}

/** Crée un compte neuf (pseudo `name` suivi de 6 caractères) et renvoie son cookie de session et un appel à l'API. */
async function account(name) {
  // Certificat auto-signé de docker compose (seulement dans les tests).
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  const username = `${name}${randomUUID().slice(0, 6)}`;
  const response = await fetch(`${SERVER_URL}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${username}@test.local`, username, password: 'motdepasse' }),
  });
  const reply = await response.json();
  if (!reply.ok) throw new Error(`inscription refusée : ${reply.error}`);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  /** Appel à l'API avec le cookie du compte. */
  const api = async (path, method = 'GET', body = undefined) => {
    const init = { method, headers: { cookie } };
    if (body) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    return (await fetch(`${SERVER_URL}${path}`, init)).json();
  };
  return { id: reply.me.id, username, cookie, api };
}

module.exports = { SERVER_URL, check, finish, wait, until, connect, account };

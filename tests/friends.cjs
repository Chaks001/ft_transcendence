// Amis par le réseau : demandes, acceptation, refus, retrait, statut en ligne et profil public.
// Lancement (serveur et base lancés) : node tests/friends.cjs   (SERVER_URL pour une autre adresse)
const { randomUUID } = require('node:crypto');
const { io } = require('socket.io-client');
const { check, finish, until } = require('./helpers.cjs');

const SERVER_URL = process.env.SERVER_URL ?? 'http://localhost:3000';
// Certificat auto-signé de docker compose (seulement dans les tests).
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

/** Crée un compte neuf et garde son cookie de session. */
async function account(name) {
  const suffix = randomUUID().slice(0, 6);
  const username = `${name}${suffix}`;
  const response = await fetch(`${SERVER_URL}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${username}@test.local`, username, password: 'motdepasse' }),
  });
  const reply = await response.json();
  if (!reply.ok) throw new Error(`inscription refusée : ${reply.error}`);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  /** Appel à l'API avec le cookie du compte. */
  const api = async (path, method = 'GET', body) => {
    const init = { method, headers: { cookie } };
    if (body) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    return (await fetch(`${SERVER_URL}${path}`, init)).json();
  };
  return { id: reply.me.id, username, cookie, api, changes: 0, socket: null };
}

/** Ouvre le jeu dans un « onglet » du compte : il compte les avis « friends:changed » reçus. */
function online(user) {
  const socket = io(SERVER_URL, {
    auth: { token: randomUUID() },
    transports: ['websocket'],
    forceNew: true,
    extraHeaders: { cookie: user.cookie },
  });
  socket.on('friends:changed', () => user.changes++);
  user.socket = socket;
  return socket;
}

async function main() {
  const alice = await account('Alice');
  const bob = await account('Bob');
  const carol = await account('Carol');

  // ---------- Invité ----------
  const guest = await (await fetch(`${SERVER_URL}/api/friends`)).json();
  check('un invité ne peut pas avoir d’amis', guest.ok === false);

  // ---------- Demande, refus des cas impossibles ----------
  let r = await alice.api('/api/friends', 'POST', { username: 'personne-de-ce-nom' });
  check('pseudo inconnu refusé', r.ok === false && r.error.includes('Aucun joueur'));
  r = await alice.api('/api/friends', 'POST', { username: alice.username });
  check('impossible de s’ajouter soi-même', r.ok === false);
  r = await alice.api('/api/friends', 'POST', {});
  check('pseudo vide refusé', r.ok === false);

  online(bob);
  await until(() => bob.socket.connected);
  r = await alice.api('/api/friends', 'POST', { username: bob.username.toUpperCase() });
  check('demande envoyée (pseudo sans tenir compte des majuscules)', r.ok && r.friends.sent.some((u) => u.id === bob.id));
  check('Bob est prévenu en direct', await until(() => bob.changes >= 1, 3000));
  r = await alice.api('/api/friends', 'POST', { username: bob.username });
  check('même demande deux fois refusée', r.ok === false && r.error.includes('déjà envoyée'));

  r = await bob.api('/api/friends');
  check('Bob voit la demande reçue', r.ok && r.friends.received.some((u) => u.id === alice.id) && r.friends.friends.length === 0);
  check('aucun email dans la liste', !JSON.stringify(r).includes('@'));

  // ---------- Acceptation ----------
  r = await alice.api(`/api/friends/${bob.id}/accept`, 'POST');
  check('Alice ne peut pas accepter sa propre demande', r.ok === false);
  r = await bob.api(`/api/friends/${alice.id}/accept`, 'POST');
  const aliceForBob = r.ok && r.friends.friends.find((f) => f.id === alice.id);
  check('Bob accepte : Alice est son amie', !!aliceForBob && r.friends.received.length === 0);
  check('Alice, sans onglet ouvert, est hors ligne', aliceForBob && aliceForBob.online === false);

  // ---------- Statut en ligne ----------
  const before = bob.changes;
  online(alice);
  check('Bob est prévenu quand Alice se connecte', await until(() => bob.changes > before, 3000));
  r = await bob.api('/api/friends');
  check('Alice apparaît en ligne', r.ok && r.friends.friends.find((f) => f.id === alice.id)?.online === true);
  const second = io(SERVER_URL, { auth: { token: randomUUID() }, transports: ['websocket'], forceNew: true, extraHeaders: { cookie: alice.cookie } });
  await until(() => second.connected);
  second.disconnect();
  await until(() => !second.connected);
  r = await bob.api('/api/friends');
  check('Alice ferme un onglet sur deux : toujours en ligne', r.ok && r.friends.friends.find((f) => f.id === alice.id)?.online === true);
  const beforeLeave = bob.changes;
  alice.socket.disconnect();
  check('Bob est prévenu quand Alice se déconnecte', await until(() => bob.changes > beforeLeave, 3000));
  r = await bob.api('/api/friends');
  check('Alice apparaît hors ligne', r.ok && r.friends.friends.find((f) => f.id === alice.id)?.online === false);

  // ---------- Demande croisée : acceptée tout de suite ----------
  await carol.api('/api/friends', 'POST', { username: alice.username });
  r = await alice.api('/api/friends', 'POST', { username: carol.username });
  check('Alice demande Carol, qui l’avait déjà demandée : amies tout de suite', r.ok && r.friends.friends.some((f) => f.id === carol.id));

  // ---------- Profil public ----------
  r = await (await fetch(`${SERVER_URL}/api/players/${bob.id}`)).json();
  check('profil visible par un invité, sans lien', r.ok && r.profile.user.username === bob.username && r.profile.relation === null);
  check('profil : statistiques présentes, pas d’email', r.ok && r.profile.stats.games === 0 && !JSON.stringify(r).includes('@'));
  r = await alice.api(`/api/players/${bob.id}`);
  check('profil vu par une amie : « friend »', r.ok && r.profile.relation === 'friend' && r.profile.online === true);
  r = await carol.api(`/api/players/${bob.id}`);
  check('profil vu par un inconnu : « none »', r.ok && r.profile.relation === 'none');
  r = await alice.api(`/api/players/${alice.id}`);
  check('son propre profil : « self »', r.ok && r.profile.relation === 'self');
  r = await alice.api('/api/players/abc');
  check('profil inexistant refusé sans erreur 500', r.ok === false);

  // ---------- Retrait et refus ----------
  r = await alice.api(`/api/friends/${bob.id}`, 'DELETE');
  check('Alice retire Bob', r.ok && !r.friends.friends.some((f) => f.id === bob.id));
  r = await bob.api('/api/friends');
  check('le lien disparaît aussi pour Bob', r.ok && r.friends.friends.length === 0);
  await bob.api('/api/friends', 'POST', { username: carol.username });
  r = await carol.api(`/api/friends/${bob.id}`, 'DELETE');
  check('Carol refuse la demande de Bob', r.ok && r.friends.received.length === 0);
  r = await bob.api('/api/friends');
  check('la demande disparaît aussi chez Bob', r.ok && r.friends.sent.length === 0);

  bob.socket.disconnect();
  finish();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

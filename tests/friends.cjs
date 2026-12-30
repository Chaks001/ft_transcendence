// Amis par le réseau : demandes, acceptation, refus, retrait, statut en ligne et profil public.
// Lancement (serveur et base lancés) : node tests/friends.cjs   (SERVER_URL pour une autre adresse)
const { SERVER_URL, account, check, connect, finish, until } = require('./helpers.cjs');

/** Ouvre le jeu dans un « onglet » du compte : il compte les avis « friends:changed » reçus. */
function online(user) {
  user.changes = 0;
  const { socket } = connect(undefined, user.cookie);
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
  const { socket: second } = connect(undefined, alice.cookie);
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

  // ---------- Demandes croisées au même moment : un seul lien, accepté ----------
  // (avant : souvent deux demandes en attente, une dans chaque sens)
  let crossedOk = true;
  for (let round = 0; round < 4; round++) {
    const [dave, erin] = await Promise.all([account('Dave'), account('Erin')]);
    await Promise.all([dave.api('/api/friends', 'POST', { username: erin.username }), erin.api('/api/friends', 'POST', { username: dave.username })]);
    const [d, e] = await Promise.all([dave.api('/api/friends'), erin.api('/api/friends')]);
    const clean = (list, other) => list.friends.some((f) => f.id === other.id) && list.sent.length === 0 && list.received.length === 0;
    if (!(d.ok && e.ok && clean(d.friends, erin) && clean(e.friends, dave))) crossedOk = false;
  }
  check('demandes croisées au même moment : amis, sans demande en attente (4 essais)', crossedOk);

  // ---------- Profil public ----------
  r = await (await fetch(`${SERVER_URL}/api/players/${bob.id}`)).json();
  check('profil visible par un invité, sans lien', r.ok && r.profile.user.username === bob.username && r.profile.relation === null);
  check('un invité ne voit pas si Bob est en ligne', r.ok && r.profile.online === false);
  check('profil : statistiques présentes, pas d’email', r.ok && r.profile.stats.games === 0 && !JSON.stringify(r).includes('@'));
  r = await alice.api(`/api/players/${bob.id}`);
  check('profil vu par une amie : « friend »', r.ok && r.profile.relation === 'friend' && r.profile.online === true);
  r = await carol.api(`/api/players/${bob.id}`);
  check('profil vu par un inconnu : « none », sans le statut en ligne', r.ok && r.profile.relation === 'none' && r.profile.online === false);
  r = await alice.api(`/api/players/${alice.id}`);
  check('son propre profil : « self »', r.ok && r.profile.relation === 'self');
  r = await alice.api('/api/players/abc');
  check('profil inexistant refusé sans erreur 500', r.ok === false);
  r = await alice.api('/api/players/3000000000');
  check('identifiant trop grand pour la base : refusé sans erreur 500', r.ok === false);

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

  // ---------- Avatar : un des 4 héros ----------
  r = await alice.api('/api/auth/me');
  check('sans choix : le héros du numéro de compte', r.me.avatarUrl === null && r.me.avatarHero === ['knight', 'wizard', 'huntress', 'fighter'][alice.id % 4]);
  r = await alice.api('/api/users/me/hero', 'PUT', { hero: 'huntress' });
  check('Alice choisit la Chasseresse', r.ok && r.me.avatarHero === 'huntress' && r.me.avatarUrl === null);
  r = await alice.api('/api/users/me/hero', 'PUT', { hero: 'archmage' });
  check('un monstre n’est pas un héros : refusé sans erreur 500', r.ok === false);
  r = await alice.api('/api/users/me/hero', 'PUT', {});
  check('sans héros : refusé', r.ok === false);
  r = await bob.api(`/api/players/${alice.id}`);
  check('les autres voient son héros', r.ok && r.profile.user.avatarHero === 'huntress');

  bob.socket.disconnect();
  finish();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

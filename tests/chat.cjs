// Chat privé par le réseau : envoi entre amis, historique, messages lus, « en train d'écrire », invitation, blocage.
// Lancement (serveur et base lancés) : node tests/chat.cjs   (SERVER_URL pour une autre adresse)
const { SERVER_URL, account, check, connect, finish, until } = require('./helpers.cjs');

/** Ouvre un « onglet » du compte, qui retient les messages, les « Vu » et les « en train d'écrire » reçus. */
function online(user) {
  const player = connect(undefined, user.cookie);
  user.player = player;
  user.messages = [];
  user.reads = [];
  user.typing = [];
  player.socket.on('chat:message', (m) => user.messages.push(m));
  player.socket.on('chat:read', (r) => user.reads.push(r));
  player.socket.on('chat:typing', (t) => user.typing.push(t));
  return player;
}

/** Envoie un message par Socket.IO et attend la réponse du serveur. */
const say = (user, to, text) => user.player.ask('chat:send', { to, text });

async function main() {
  const alice = await account('Alice');
  const bob = await account('Bob');
  const carol = await account('Carol');
  // Alice et Bob sont amis ; Carol ne connaît personne.
  await alice.api('/api/friends', 'POST', { username: bob.username });
  await bob.api(`/api/friends/${alice.id}/accept`, 'POST');

  online(alice);
  online(bob);
  online(carol);
  const guest = connect();
  await until(() => alice.player.socket.connected && bob.player.socket.connected && carol.player.socket.connected && guest.socket.connected);
  // Le compte est reconnu juste après la connexion (lecture du cookie en base) : on lui laisse un instant.
  await new Promise((r) => setTimeout(r, 300));

  // ---------- Refus ----------
  let r = await guest.ask('chat:send', { to: bob.id, text: 'coucou' });
  check('un invité ne peut pas écrire', r.ok === false);
  r = await say(carol, bob.id, 'salut');
  check('on ne peut écrire qu’à ses amis', r.ok === false && r.error.includes('amis'));
  r = await say(alice, bob.id, '   ');
  check('message vide refusé', r.ok === false);
  r = await say(alice, bob.id, 'x'.repeat(501));
  check('message trop long refusé', r.ok === false && r.error.includes('500'));
  r = await say(alice, bob.id, 42);
  check('texte qui n’est pas une chaîne refusé', r.ok === false);

  // ---------- Envoi en direct ----------
  r = await say(alice, bob.id, '  Bonjour <b>Bob</b> !  ');
  check('Alice écrit à Bob', r.ok === true);
  check('Bob reçoit le message en direct', await until(() => bob.messages.length === 1, 3000));
  const first = bob.messages[0];
  check('texte nettoyé (espaces) mais pas modifié (balises gardées telles quelles)', first?.text === 'Bonjour <b>Bob</b> !');
  check('Alice le reçoit aussi (ses autres onglets)', await until(() => alice.messages.length === 1, 3000));
  check('Carol ne reçoit rien', carol.messages.length === 0);

  // ---------- Non lus, puis lus ----------
  let friends = await bob.api('/api/friends');
  check('Bob a 1 message non lu d’Alice', friends.friends.friends.find((f) => f.id === alice.id)?.unread === 1);
  bob.player.socket.emit('chat:read', { from: alice.id });
  check('Alice est prévenue que Bob a lu (« Vu »)', await until(() => alice.reads.some((x) => x.by === bob.id), 3000));
  friends = await bob.api('/api/friends');
  check('plus de message non lu', friends.friends.friends.find((f) => f.id === alice.id)?.unread === 0);

  // ---------- En train d'écrire ----------
  bob.player.socket.emit('chat:typing', { to: alice.id });
  check('Alice voit que Bob écrit', await until(() => alice.typing.some((t) => t.from === bob.id), 3000));
  carol.player.socket.emit('chat:typing', { to: alice.id });
  await new Promise((res) => setTimeout(res, 300));
  check('un inconnu ne peut pas faire croire qu’il écrit', !alice.typing.some((t) => t.from === carol.id));

  // ---------- Historique ----------
  await say(bob, alice.id, 'Salut Alice');
  let history = await alice.api(`/api/chat/${bob.id}`);
  check('historique : 2 messages, du plus ancien au plus récent', history.ok && history.messages.length === 2 && history.messages[1].text === 'Salut Alice');
  check('le premier message est marqué lu', history.ok && history.messages[0].readAt !== null);
  history = await carol.api(`/api/chat/${alice.id}`);
  check('Carol ne peut pas lire une conversation d’Alice', history.ok === false);
  history = await (await fetch(`${SERVER_URL}/api/chat/${alice.id}`)).json();
  check('un invité non plus', history.ok === false);

  // Pages de 50 : 60 messages en base, lus en deux fois.
  const many = [];
  for (let i = 0; i < 58; i++) {
    // Pas plus de 10 messages par 10 secondes : on attend quand le serveur demande de ralentir.
    let sent = await say(alice, bob.id, `n°${i}`);
    while (!sent.ok && sent.error.includes('Doucement')) {
      many.push('limité');
      await new Promise((res) => setTimeout(res, 1000));
      sent = await say(alice, bob.id, `n°${i}`);
    }
  }
  check('l’envoi est limité (spam)', many.length > 0);
  const page1 = await bob.api(`/api/chat/${alice.id}`);
  const page2 = await bob.api(`/api/chat/${alice.id}?before=${page1.messages[0].id}`);
  check('page 1 : 50 derniers messages, il en reste', page1.messages.length === 50 && page1.more === true);
  check('page 2 : les 10 plus anciens, plus rien après', page2.messages.length === 10 && page2.more === false && page2.messages[0].text.startsWith('Bonjour'));

  // ---------- Invitation dans un salon ----------
  r = await alice.player.ask('chat:invite', { to: bob.id });
  check('pas de salon : pas d’invitation', r.ok === false);
  await alice.player.ask('lobby:create', { name: 'Alice' });
  await until(() => alice.player.lobby !== null);
  const before = bob.messages.length;
  r = await alice.player.ask('chat:invite', { to: bob.id });
  check('Alice invite Bob dans son salon', r.ok === true);
  check('Bob reçoit l’invitation avec le code', await until(() => bob.messages.length > before, 3000) && bob.messages.at(-1).invite === alice.player.lobby.code);
  r = await bob.player.ask('lobby:join', { name: 'Bob', code: bob.messages.at(-1).invite });
  check('Bob rejoint avec le code reçu', r.ok === true);

  // ---------- Blocage ----------
  friends = await bob.api(`/api/friends/${alice.id}/block`, 'POST');
  check('Bob bloque Alice : elle n’est plus son amie, elle est dans ses bloqués', friends.ok && friends.friends.friends.length === 0 && friends.friends.blocked.some((u) => u.id === alice.id));
  r = await say(alice, bob.id, 'Pourquoi ?');
  check('Alice ne peut plus écrire à Bob', r.ok === false);
  r = await alice.api('/api/friends', 'POST', { username: bob.username });
  check('ni lui redemander d’être ami (sans dire qu’elle est bloquée)', r.ok === false && !r.error.includes('bloqu'));
  r = await bob.api('/api/friends', 'POST', { username: alice.username });
  check('Bob doit d’abord la débloquer', r.ok === false && r.error.includes('Débloquez'));
  r = await bob.api(`/api/players/${alice.id}`);
  check('le profil d’Alice indique « blocked » pour Bob', r.ok && r.profile.relation === 'blocked');
  friends = await bob.api(`/api/friends/${alice.id}/block`, 'DELETE');
  check('Bob la débloque', friends.ok && friends.friends.blocked.length === 0);
  r = await alice.api('/api/friends', 'POST', { username: bob.username });
  check('Alice peut de nouveau lui demander d’être ami', r.ok === true);

  for (const user of [alice, bob, carol]) user.player.socket.disconnect();
  guest.socket.disconnect();
  finish();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

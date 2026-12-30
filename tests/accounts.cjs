// Tests des comptes, sans base de données ni réseau : mots de passe, règles des formulaires, avatars, cookies.
// Lancement : npm test.

const assert = require('node:assert/strict');
const { hashPassword, verifyPassword } = require('../server/dist/accounts/password');
const { detectImageType, AVATAR_FILE_PATTERN } = require('../server/dist/accounts/avatars');
const { readCookie } = require('../server/dist/accounts/cookies');
const { field } = require('../server/dist/accounts/accounts.service');
const { isDbId } = require('../server/dist/db-id');
const { LoginLimit, LOGIN_WINDOW_MS, MAX_FAILURES_PER_EMAIL, MAX_FAILURES_PER_IP } = require('../server/dist/accounts/login-limit');
const shared = require('../shared/dist');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('mot de passe : haché, salé, vérifié', async () => {
  const hash = await hashPassword('motdepasse1');
  assert.ok(hash.startsWith('scrypt$'));
  assert.ok(!hash.includes('motdepasse1'));
  assert.notEqual(hash, await hashPassword('motdepasse1'), 'deux empreintes du même mot de passe diffèrent (sel)');
  assert.equal(await verifyPassword('motdepasse1', hash), true);
  assert.equal(await verifyPassword('motdepasse2', hash), false);
  assert.equal(await verifyPassword('motdepasse1', 'nimportequoi'), false);
});

test('entrées piégées : octet NUL et identifiants trop grands (sinon erreur 500 de PostgreSQL)', () => {
  assert.equal(shared.cleanMessage(' a\u0000b\u0007c\td\r\ne '), 'abc\td\ne');
  assert.equal(shared.cleanMessage('\u0000'), '');
  assert.equal(shared.cleanMessage('un\n\n\n\ndeux'), 'un\n\ndeux');
  assert.notEqual(shared.checkUsername('\u0000\u0000'), null);
  for (const ok of [1, 42, 2_147_483_647]) assert.equal(isDbId(ok), true, String(ok));
  for (const bad of [0, -1, 1.5, 2_147_483_648, 3e9, Number.NaN, '1', null, undefined]) assert.equal(isDbId(bad), false, String(bad));
});

test('connexion : trop d’échecs pour un email ou une adresse → refus pendant une minute', () => {
  const clock = { now: 0 };
  const limit = new LoginLimit(() => clock.now);
  for (let i = 0; i < MAX_FAILURES_PER_EMAIL; i++) {
    assert.equal(limit.blocked('a@ex.com', 'ip1'), false, `essai ${i + 1}`);
    limit.failed('a@ex.com', 'ip1');
  }
  assert.equal(limit.blocked('a@ex.com', 'ip2'), true, 'même email, autre adresse : bloqué');
  assert.equal(limit.blocked('b@ex.com', 'ip1'), false, 'autre email, même adresse : pas encore');
  clock.now += LOGIN_WINDOW_MS + 1;
  assert.equal(limit.blocked('a@ex.com', 'ip1'), false, 'une minute plus tard : de nouveau permis');
  // Beaucoup d'emails différents depuis la même adresse.
  for (let i = 0; i < MAX_FAILURES_PER_IP; i++) limit.failed(`x${i}@ex.com`, 'ip3');
  assert.equal(limit.blocked('neuf@ex.com', 'ip3'), true, 'adresse bloquée');
  // Une connexion réussie efface les échecs de l'email.
  limit.failed('c@ex.com', 'ip4');
  limit.succeeded('c@ex.com');
  for (let i = 0; i < MAX_FAILURES_PER_EMAIL - 1; i++) limit.failed('c@ex.com', 'ip4');
  assert.equal(limit.blocked('c@ex.com', 'ip4'), false);
});

test('connexion : des essais envoyés tous en même temps sont comptés dès leur début', () => {
  const clock = { now: 0 };
  const limit = new LoginLimit(() => clock.now);
  // 30 essais commencés avant qu'aucun n'ait fini (le hachage prend environ 200 ms) : seuls les 5 premiers passent.
  const started = Array.from({ length: 30 }, () => limit.begin('d@ex.com', 'ip5'));
  assert.equal(started.filter(Boolean).length, MAX_FAILURES_PER_EMAIL);
  // Une connexion réussie efface les essais de l'email ; une panne retire l'essai compté.
  clock.now += LOGIN_WINDOW_MS + 1;
  const ok = limit.begin('e@ex.com', 'ip6');
  ok.succeeded();
  for (let i = 0; i < MAX_FAILURES_PER_EMAIL - 1; i++) limit.begin('e@ex.com', 'ip6');
  assert.notEqual(limit.begin('e@ex.com', 'ip6'), null, 'le succès a bien effacé l’essai compté');
  const broken = limit.begin('f@ex.com', 'ip7');
  broken.cancel();
  for (let i = 0; i < MAX_FAILURES_PER_EMAIL - 1; i++) limit.begin('f@ex.com', 'ip7');
  assert.notEqual(limit.begin('f@ex.com', 'ip7'), null, 'la panne n’a pas compté');
  // Les succès ne remplissent pas le compteur de l'adresse.
  for (let i = 0; i < MAX_FAILURES_PER_IP * 2; i++) limit.begin(`g${i}@ex.com`, 'ip8').succeeded();
  assert.equal(limit.blocked('h@ex.com', 'ip8'), false);
});

test('mot de passe : un « é » composé autrement reste le même', async () => {
  const hash = await hashPassword('café-café');
  assert.equal(await verifyPassword('café-café', hash), true);
});

test('formulaires : email, pseudo, mot de passe', () => {
  assert.equal(shared.normalizeEmail('  Test@Ex.COM '), 'test@ex.com');
  assert.equal(shared.checkEmail('test@ex.com'), null);
  for (const bad of ['', 'test', 'test@ex', '@ex.com', 'a b@ex.com', `${'a'.repeat(250)}@ex.com`, 'a\u0000@ex.com', 'a@ex\u0007.com']) assert.notEqual(shared.checkEmail(bad), null, JSON.stringify(bad));
  assert.equal(shared.checkEmail('élodie@exemple.fr'), null, 'les lettres accentuées restent acceptées');
  assert.equal(shared.checkUsername('Perceval'), null);
  assert.equal(shared.checkUsername('Hélène-42'), null);
  for (const bad of ['a', 'x'.repeat(17), '<script>', 'a@b']) assert.notEqual(shared.checkUsername(bad), null, bad);
  assert.equal(shared.checkPassword('12345678'), null);
  assert.notEqual(shared.checkPassword('1234567'), null);
  assert.notEqual(shared.checkPassword('x'.repeat(129)), null);
});

test('corps de requête : seuls les textes sont lus', () => {
  assert.equal(field({ email: 'a@b.c' }, 'email'), 'a@b.c');
  assert.equal(field({ email: 42 }, 'email'), '');
  assert.equal(field({ email: ['a'] }, 'email'), '');
  assert.equal(field(null, 'email'), '');
});

test('avatar : le vrai type est lu dans le fichier', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
  assert.equal(detectImageType(png), 'png');
  assert.equal(detectImageType(jpg), 'jpg');
  assert.equal(detectImageType(webp), 'webp');
  assert.equal(detectImageType(Buffer.from('<svg onload=alert(1)>')), null);
  assert.equal(detectImageType(Buffer.from('GIF89a')), null);
  assert.equal(detectImageType(Buffer.alloc(0)), null);
});

test('avatar : seuls les noms créés par le serveur sont servis', () => {
  assert.ok(AVATAR_FILE_PATTERN.test('12-0123456789abcdef.png'));
  for (const bad of ['../.env', '12-0123456789abcdef.svg', '12-xyz.png', '12-0123456789abcdef.png/..']) assert.ok(!AVATAR_FILE_PATTERN.test(bad), bad);
});

test('cookies : lecture', () => {
  const req = (cookie) => ({ headers: { cookie } });
  assert.equal(readCookie(req('a=1; session=abc; b=2'), 'session'), 'abc');
  assert.equal(readCookie(req('mysession=abc'), 'session'), undefined);
  assert.equal(readCookie(req('session=%E0%A4%A'), 'session'), undefined);
  assert.equal(readCookie(req(undefined), 'session'), undefined);
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`  ok  ${name}`);
    } catch (error) {
      failed++;
      console.log(`ÉCHEC ${name}\n${error.stack}`);
    }
  }
  console.log(failed ? `\n${failed} test(s) en échec` : `\n${tests.length} tests réussis (comptes)`);
  process.exit(failed ? 1 : 0);
})();

/* La vraie fin : GROKK.EXE tombe et son dernier râle détruit le site (server/finale.js). Serveur Express réel. */
const test = require('node:test');
const assert = require('node:assert');
const { before, after, beforeEach } = test;
const { Rules, db, game } = require('./helpers');

process.env.ADMIN_PASSWORD = 'test-admin-pass';
const { server, io, battle, scheduleTick } = require('../server/index');
const lore = require('../server/lore');
const finale = require('../server/finale');
const worldboss = require('../server/worldboss');

let base = '';
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => { battle.reset(); io.close(); });
beforeEach(() => { db.state.lore = {}; db.state.worldBoss = null; finale.forget(); for (const k of Object.keys(finale.FILES)) finale.removeFile(k); });

function client() {
  let cookie = '';
  return async (method, url, body, raw) => {
    const headers = cookie ? { Cookie: cookie } : {};
    if (body !== undefined && !raw) headers['Content-Type'] = 'application/json';
    if (raw) headers['Content-Type'] = 'application/octet-stream';
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body), redirect: 'manual' });
    const set = res.headers.getSetCookie();
    if (set.length) cookie = set[0].split(';')[0];
    const text = await res.text();
    let data = {}; try { data = JSON.parse(text); } catch (e) { data = { text }; }
    return { status: res.status, data, location: res.headers.get('location') };
  };
}
const fall = (at = Date.now() - 1000) => { worldboss.state().defeatedAt = at - 14000; lore.state().fall = { at }; };

test('[LORE-17] la chute de GROKK.EXE arme la fin : quelques secondes plus tard, le site est fermé ; l\'admin peut la couper', () => {
  const now = Date.UTC(2026, 11, 31, 11, 10);
  assert.strictEqual(lore.finaleActive(now), false);
  worldboss.state().defeatedAt = now;
  finale.arm(now);
  const at = now + Rules.LORE.fallDelay * 1000;
  assert.strictEqual(finale.fallAt(), at);
  assert.strictEqual(lore.closed(now), false, 'le temps de voir sa chute');
  assert.strictEqual(finale.open(now), true, 'les pages préparent déjà la fin');
  assert.strictEqual(lore.closed(at), true);
  assert.strictEqual(lore.finaleActive(at), true);
  assert.strictEqual(lore.publicView(at).closed, true);
  assert.strictEqual(lore.publicView(now).fallAt, at);
  lore.configure({ finale: 'off' }, at);
  assert.strictEqual(lore.closed(at + 1000), false, 'coupée : le site rouvre');
  assert.strictEqual(lore.publicView(at).fallAt, 0);
  lore.configure({ finale: 'auto' }, at);
  assert.strictEqual(lore.closed(at + 1000), true, 'gardée dans la sauvegarde : un redémarrage n\'y change rien');
  lore.configure({ finale: 'on' }, at + 60000);
  assert.strictEqual(lore.publicView(at + 60000).fallAt, at + 63000, 'à la main : la fin repart pour tout le monde');
  worldboss.reset();
  assert.strictEqual(finale.fallAt(), 0, 'boss remis à zéro : la fin ne compte plus');
});

test('[LORE-17] combat gagné : le dernier combat est gardé et la fin est armée', () => {
  const u = { id: 'fin1', username: 'finaliste', role: 'player', character: game.newCharacter(), createdAt: Date.now() };
  db.state.users.fin1 = u;
  db.state.season = { xmas: 'on' };
  const st = worldboss.state();
  st.maxHp = 1000; st.dealt = 900;
  const f = { key: 'ufin1', userId: 'fin1', name: 'finaliste', bossHit: 100, alive: true };
  battle.emit('worldBossEnd', { mode: 'worldboss', world: { startHp: 100, endHp: 0, maxHp: 1000, dealt: 100, defeated: true }, ranking: [{ rank: 1, key: 'ufin1', name: 'finaliste', dealt: 100, alive: true }], reward: { xp: 1, gold: 1, chests: 0 } }, [f]);
  assert.ok(worldboss.state().defeatedAt);
  assert.ok(finale.fallAt() > Date.now() + 5000 && finale.fallAt() <= Date.now() + Rules.LORE.fallDelay * 1000);
  assert.deepStrictEqual(lore.state().lastFight.fighters, [{ name: 'finaliste', dealt: 100, alive: true }]);
  db.state.season = {};
});

test('[LORE-18] site détruit : pages renvoyées vers l\'écran de fin, actions refusées, rien d\'effacé ; l\'admin garde tout', async () => {
  const player = client(); const admin = client();
  assert.strictEqual((await player('POST', '/api/register', { username: 'dernier', password: 'secret1' })).status, 200);
  await admin('POST', '/api/login', { username: 'admin', password: 'test-admin-pass' });
  const before = JSON.stringify(Object.keys(db.state.users));
  assert.strictEqual((await player('GET', '/character.html')).status, 200);
  fall();
  for (const p of ['/', '/index.html', '/character.html', '/arena.html', '/auth/twitch']) {
    const r = await player('GET', p);
    assert.strictEqual(r.status, 302, p); assert.strictEqual(r.location, '/fin.html');
  }
  assert.strictEqual((await player('GET', '/fin.html')).status, 200);
  assert.strictEqual((await player('GET', '/js/finale.js')).status, 200);
  const no = await player('POST', '/api/chest/open', {});
  assert.strictEqual(no.status, 410); assert.strictEqual(no.data.closed, true);
  assert.strictEqual((await client()('POST', '/api/register', { username: 'tardif', password: 'secret1' })).status, 410);
  assert.strictEqual((await player('GET', '/api/lore')).status, 200);
  assert.strictEqual((await player('GET', '/index.html?admin=1')).status, 200, 'l\'admin peut toujours se connecter');
  assert.strictEqual((await admin('GET', '/admin.html')).status, 200);
  assert.strictEqual((await admin('GET', '/api/admin/players')).status, 200);
  assert.strictEqual(scheduleTick(), null, 'plus de partie au planning');
  assert.strictEqual(JSON.stringify(Object.keys(db.state.users)), before, 'aucun compte effacé');
  await admin('POST', '/api/admin/lore', { finale: 'off' });
  assert.strictEqual((await player('GET', '/character.html')).status, 200, 'coupée : le site rouvre');
});

test('[LORE-19] générique : joueurs avec leur tenue, classements, enquêteurs du plus rapide au plus lent, héros, succès', async () => {
  const c = client(); const admin = client();
  await admin('POST', '/api/login', { username: 'admin', password: 'test-admin-pass' });
  assert.strictEqual((await c('GET', '/api/lore/credits')).status, 403, 'pas avant la chute');
  assert.strictEqual((await admin('GET', '/api/lore/credits')).status, 200, 'l\'admin peut répéter');
  const mk = (id, name, x = {}) => { const ch = game.newCharacter(); Object.assign(ch, x); game.upgrade(ch); db.state.users[id] = { id, username: name, role: 'player', createdAt: 1000, character: ch }; return ch; };
  mk('g1', 'Rapide', { level: 30, cls: 'mage' }).counters.chests = 12;
  mk('g2', 'Lent', { level: 9, cls: 'archer' });
  mk('g3', 'Banni'); db.state.users.g3.banned = true;
  db.state.users.g4 = { id: 'g4', username: 'fantome', ghost: true, role: 'player', character: game.newCharacter() };
  lore.state().solvers = { g2: 2000, g1: 1000 };
  lore.state().firsts = { 2: { uid: 'g2', name: 'Lent', at: 5 }, 1: { uid: 'g1', name: 'Rapide', at: 3 } };
  fall();
  Object.assign(worldboss.state(), { participants: { g2: 10, g1: 500 }, battles: 7 });
  finale.forget();
  const { status, data: D } = await c('GET', '/api/lore/credits');
  assert.strictEqual(status, 200);
  const names = D.players.map((p) => p.name);
  assert.ok(names.includes('Rapide') && names.includes('Lent') && !names.includes('Banni') && !names.includes('fantome'));
  assert.strictEqual(names.at(-1), 'Rapide', 'les plus actifs en dernier');
  const p = D.players.at(-1);
  assert.ok(p.app && p.look && p.cls === 'mage' && p.level === 30);
  assert.deepStrictEqual(D.solversTimes.map((s) => s.name), ['Rapide', 'Lent']);
  assert.deepStrictEqual(D.firsts.map((f) => f.step), [1, 2]);
  assert.deepStrictEqual(D.heroes, [{ name: 'Rapide', dealt: 500 }, { name: 'Lent', dealt: 10 }]);
  assert.strictEqual(D.boards.chests[0].name, 'Rapide');
  assert.strictEqual(D.best.level.name, 'Rapide');
  assert.ok(D.defeated && D.totals.heroes >= 2 && Array.isArray(D.feats));
  assert.deepStrictEqual(D.files, { film: null, musique: null }, 'la fin se joue même sans fichiers');
  assert.ok(!JSON.stringify(D).includes('passwordHash') && !JSON.stringify(D).includes('email'));
});

test('[LORE-20] vidéo et musique : envoyées par l\'admin seul, vérifiées, servies après la chute seulement', async () => {
  const c = client(); const admin = client();
  await admin('POST', '/api/login', { username: 'admin', password: 'test-admin-pass' });
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(500, 7)]);
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(300, 1)]);
  assert.strictEqual((await c('PUT', '/api/admin/fin/film', mp4, true)).status, 403);
  assert.strictEqual((await admin('PUT', '/api/admin/fin/film', mp3, true)).status, 400, 'pas une vidéo');
  assert.strictEqual((await admin('PUT', '/api/admin/fin/autre', mp4, true)).status, 400);
  assert.strictEqual((await admin('PUT', '/api/admin/fin/film', mp4, true)).status, 200);
  assert.strictEqual((await admin('PUT', '/api/admin/fin/musique', mp3, true)).status, 200);
  const st = (await admin('GET', '/api/admin/fin')).data;
  assert.deepStrictEqual(st.sizes, { film: mp4.length, musique: mp3.length });
  assert.strictEqual((await c('GET', '/fin/film.mp4')).status, 404, 'pas avant la chute');
  assert.strictEqual((await admin('GET', '/fin/film.mp4')).status, 200);
  fall();
  assert.strictEqual((await c('GET', st.files.film)).status, 200);
  assert.strictEqual((await c('GET', '/fin/musique.mp3')).status, 200);
  assert.strictEqual((await c('GET', '/fin/..%2fdb.json')).status, 404);
  assert.strictEqual((await admin('DELETE', '/api/admin/fin/film')).data.files.film, null);
});

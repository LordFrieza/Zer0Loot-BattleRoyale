/*
 * Carte du monde : secrets cachés (une récompense chacun), cadeaux du sapin et du bonhomme de neige (décembre, 3 par jour),
 * joueurs en direct (onglet ouvert, partie en cours) et routes HTTP.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game, db } = require('./helpers');
const worldmap = require('../server/worldmap');

const M = Rules.WORLD_MAP;

test('[MAP-1] secrets de la carte : 12 secrets dans le monde, une récompense chacun, succès et chapeau d\'explorateur', () => {
  assert.strictEqual(M.secrets.length, 12);
  assert.strictEqual(new Set(M.secrets.map((s) => s.id)).size, 12);
  assert.ok(M.secrets.every((s) => s.x > 0 && s.x < M.W && s.y > 0 && s.y < M.H && s.r > 0 && s.label && s.desc));
  const c = game.newCharacter();
  assert.deepStrictEqual(c.worldmap.secrets, []);
  const gold = c.gold;
  const r = worldmap.findSecret(c, 'canard');
  assert.deepStrictEqual([r.secret, r.found, r.total, r.reward], ['canard', 1, 12, { gold: 300, chests: 1 }]);
  assert.deepStrictEqual([c.gold, c.chests, c.counters.mapSecrets], [gold + 300, 1, 1]);
  assert.deepStrictEqual(worldmap.findSecret(c, 'canard'), { already: true, secret: 'canard', found: 1 }, 'une seule fois');
  assert.strictEqual(c.gold, gold + 300);
  assert.throws(() => worldmap.findSecret(c, 'licorne'), /Secret inconnu/);
  assert.strictEqual(Rules.cosmeticLocked(c, 'chapeau_explorateur'), true);
  for (const s of M.secrets) worldmap.findSecret(c, s.id);
  assert.strictEqual(c.counters.mapSecrets, 12);
  assert.strictEqual(Rules.cosmeticLocked(c, 'chapeau_explorateur'), false, 'les 12 secrets : chapeau d\'explorateur');
  const ach = Rules.ACHIEVEMENTS.find((a) => a.id === 'mapsecret12');
  assert.ok(Rules.achievementValue(c, ach.metric) >= ach.goal);
  // ancienne sauvegarde
  const old = game.newCharacter();
  delete old.worldmap;
  game.upgrade(old);
  assert.deepStrictEqual(old.worldmap.secrets, []);
  // deux secrets de nuit ont remplacé le nid de Pyrax et la tombe du bug : la trouvaille passe au nouveau secret
  assert.deepStrictEqual(M.secrets.filter((s) => s.night).map((s) => s.id).sort(), ['loupgarou', 'sirene']);
  assert.ok(!M.secrets.some((s) => s.id === 'nid' || s.id === 'bug'));
  const found = game.newCharacter();
  found.worldmap.secrets = ['nid', 'canard', 'bug', 'sirene'];
  found.counters.mapSecrets = 4;
  game.upgrade(found);
  assert.deepStrictEqual(found.worldmap.secrets, ['sirene', 'canard', 'loupgarou'], 'rien n\'est perdu (sans doublon)');
  assert.strictEqual(found.counters.mapSecrets, 3);
  assert.throws(() => worldmap.findSecret(found, 'nid'), /Secret inconnu/);
});

test('[MAP-2] cadeaux de Noël : sapin et bonhomme de neige, chance par clic, 3 cadeaux par jour chacun, seulement en décembre', () => {
  const c = game.newCharacter();
  const day1 = Rules.parisToTs(2026, 12, 2, 12, 0);
  assert.throws(() => worldmap.poke(c, 'tree', false, day1), /pas encore Noël/);
  assert.throws(() => worldmap.poke(c, 'sapin_rose', true, day1), /Rien à secouer/);
  assert.deepStrictEqual(worldmap.poke(c, 'tree', true, day1, () => 0.99), { gift: null, left: 3 }, 'pas de chance');
  assert.deepStrictEqual(worldmap.poke(c, 'tree', true, day1 + 100, () => 0), { gift: null, left: 3 }, 'clics trop rapprochés : pas de tirage');
  let t = day1;
  for (let i = 0; i < 3; i++) {
    t += 1000;
    const r = worldmap.poke(c, 'tree', true, t, () => 0);
    assert.ok(r.gift && (r.gift.gold || r.gift.emeralds || r.gift.item), 'un cadeau comme les merveilles de Noël');
    assert.strictEqual(r.left, 2 - i);
  }
  assert.deepStrictEqual(worldmap.poke(c, 'tree', true, t + 1000, () => 0), { gift: null, left: 0, done: true }, '3 par jour au plus');
  assert.ok(worldmap.poke(c, 'snowman', true, t + 2000, () => 0).gift, 'le bonhomme de neige a son propre compte');
  assert.strictEqual(c.counters.mapGifts, 4);
  // le lendemain (Paris), le compte repart
  assert.ok(worldmap.poke(c, 'tree', true, Rules.parisToTs(2026, 12, 3, 9, 0), () => 0).gift);
});

test('[MAP-3] joueurs en direct : onglet ouvert → lieu et activité, partie en cours prioritaire, bannis et autres rôles exclus', () => {
  const users = {
    a: { id: 'a', role: 'player', username: 'Alice', character: game.newCharacter() },
    b: { id: 'b', role: 'player', username: 'Bob', character: game.newCharacter() },
    z: { id: 'z', role: 'player', username: 'Zed', banned: true, character: game.newCharacter() },
    adm: { id: 'adm', role: 'admin', username: 'Admin', character: game.newCharacter() },
  };
  assert.strictEqual(worldmap.setWhere('s1', 'a', 'peche', 1), true);
  assert.strictEqual(worldmap.setWhere('s2', 'a', 'casino', 2), true, 'le dernier onglet ouvert l\'emporte');
  assert.strictEqual(worldmap.setWhere('s3', 'b', 'carte', 3), true);
  assert.strictEqual(worldmap.setWhere('s4', 'z', 'peche', 4), true);
  worldmap.setWhere('s5', 'adm', 'peche', 5);
  assert.strictEqual(worldmap.setWhere('s6', 'b', '<script>', 6), false, 'onglet inconnu refusé');
  const ctx = {
    users,
    placeOfTab: (tab) => M.tabPlaces[tab],
    describe: (u) => ({ name: u.username }),
    override: (uid) => (uid === 'b' ? { place: 'arene', act: 'en plein combat' } : null),
  };
  let live = worldmap.live(ctx);
  assert.deepStrictEqual(live.map((p) => [p.id, p.place, p.act]).sort(), [['a', 'casino', M.activities.casino], ['b', 'arene', 'en plein combat']]);
  worldmap.leave('s2');
  live = worldmap.live({ ...ctx, override: null });
  assert.deepStrictEqual(live.map((p) => [p.id, p.place]).sort(), [['a', 'peche'], ['b', 'carte']]);
  for (const s of ['s1', 's3', 's4', 's5']) worldmap.leave(s);
  assert.deepStrictEqual(worldmap.live(ctx), []);
  // chaque onglet de la carte a un lieu et une activité
  assert.ok(Object.keys(M.tabPlaces).every((t) => M.places.includes(M.tabPlaces[t]) && M.activities[t]));
});

test('[MAP-4] HTTP : secrets et cadeaux de la carte, liste des joueurs en direct', async () => {
  process.env.ADMIN_PASSWORD = 'test-admin-pass';
  const { server, mapLive } = require('../server/index');
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const post = async (url, body) => {
    const r = await fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body || {}) });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json() };
  };
  const reg = await post('/api/register', { username: 'Carto', password: 'secret1' });
  const id = reg.data.me.id;
  let r = await post('/api/map/secret', { id: 'sirene' });
  assert.deepStrictEqual([r.status, r.data.found, r.data.reward.gold], [200, 1, 300]);
  assert.strictEqual((await post('/api/map/secret', { id: 'zzz' })).status, 400);
  db.state.season = { xmas: 'off' };
  r = await post('/api/map/poke', { target: 'tree' });
  assert.match(r.data.error, /pas encore Noël/);
  db.state.season = { xmas: 'on' };
  r = await post('/api/map/poke', { target: 'snowman' });
  assert.strictEqual(r.status, 200);
  assert.ok('gift' in r.data && r.data.left >= 2);
  worldmap.setWhere('test-socket', id, 'maison');
  assert.deepStrictEqual(mapLive().filter((p) => p.id === id).map((p) => [p.name, p.place, p.act]), [['Carto', 'maison', M.activities.maison]]);
  worldmap.leave('test-socket');
  db.state.season = { xmas: 'auto' };
  server.close();
});

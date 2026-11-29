/*
 * World Boss de décembre (le Père Grokk) : partie de 2 min, vie commune du site, attaques spéciales, chute et récompenses,
 * routes HTTP (saison, admin) et skin de familier.
 */
const test = require('node:test');
const assert = require('node:assert');
const { before, after } = test;
const { Rules, game, db, Battle, base } = require('./helpers');
const worldboss = require('../server/worldboss');

process.env.ADMIN_PASSWORD = 'test-admin-pass';
const { server, io, battle } = require('../server/index');

// Partie de World Boss arrêtée (boucle coupée), vie commune posée comme le fait index.js avant le lancement
function wbBattle(world, n = 2) {
  const b = new Battle();
  b.openQueue(60, 'worldboss');
  clearTimeout(b.queueTimer);
  for (let i = 0; i < n; i++) b.join({ key: `bot${i}`, name: `Héros${i}`, bot: true, cls: 'guerrier', level: 10, look: {}, stats: base({ maxHp: 1e9, damage: 500 }) });
  b.world = world;
  b.start();
  b.stopLoop();
  return b;
}

test('[WB-1] World Boss : le Père Grokk part de la vie commune, phases déjà passées appliquées, partie de 2 min', () => {
  assert.ok(Rules.GAME_MODES.worldboss.coop && Rules.GAME_MODES.worldboss.minPlayers === 1);
  assert.strictEqual(Rules.WORLD_BOSS.maxHp, 1e9);
  assert.strictEqual(Rules.bossInfo('pere_grokk'), Rules.WORLD_BOSS.def);
  assert.ok(!Rules.BOSSES.pere_grokk, 'pas proposé dans le Combat de Boss');
  const b = wbBattle({ hp: 600000, maxHp: 1000000 });
  assert.strictEqual(b.publicQueue().boss, 'pere_grokk');
  assert.deepStrictEqual([b.boss.bossId, b.boss.hp, b.boss.maxHp, b.boss.phase], ['pere_grokk', 600000, 1000000, 1], 'sous 66 % : première phase d\'office');
  const fresh = wbBattle({ hp: 1000000, maxHp: 1000000 });
  assert.ok(b.boss.dmgMult > fresh.boss.dmgMult && fresh.boss.phase === 0);
  assert.strictEqual(wbBattle({ hp: 200000, maxHp: 1000000 }).boss.phase, 2);
  // fin au bout de 2 min (le boss n'est pas mort)
  let end = null;
  fresh.on('worldBossEnd', (r) => { end = r; });
  fresh.time = Rules.WORLD_BOSS.duration;
  fresh.checkWorldBossEnd();
  assert.ok(end && fresh.phase === 'ended' && !end.world.defeated);
});

test('[WB-2] World Boss : onde de choc, cadeaux piégés sur les héros, charge de rennes en ligne', () => {
  const b = wbBattle({ hp: 1e9, maxHp: 1e9 }, 6);
  const kinds = [];
  for (let k = 0; k < 3; k++) {
    b.slams = [];
    b.boss.slamIn = 0;
    b.bossSpecials(0.05, Rules.WORLD_BOSS.def);
    kinds.push([...new Set(b.slams.map((s) => s.kind))].join('+'));
    if (b.slams[0].kind === 'gift') assert.strictEqual(b.slams.length, Rules.WORLD_BOSS.def.gifts.count, 'un cadeau par héros visé (4 au plus)');
    if (b.slams[0].kind === 'reindeer') assert.ok(b.slams[0].line && b.slams[0].w === Rules.WORLD_BOSS.def.reindeer.width && Math.abs(b.slams[0].tx - b.slams[0].x) > 500, 'bande qui traverse l\'arène');
  }
  assert.deepStrictEqual(kinds.sort(), ['gift', 'reindeer', 'slam']);
});

test('[WB-3] World Boss : résultat (PV arrachés, classement aux dégâts) émis par worldBossEnd', () => {
  const b = wbBattle({ hp: 50000, maxHp: 100000 });
  let res = null;
  b.on('worldBossEnd', (r, fighters) => { res = { r, fighters }; });
  const [h0, h1] = b.players;
  b.hit(h1, b.boss, 3000, false);
  b.hit(h0, b.boss, 1000, false);
  assert.ok(h1.bossHit > h0.bossHit && h0.bossHit > 0, 'dégâts au boss comptés par héros');
  b.time = Rules.WORLD_BOSS.duration;
  b.checkWorldBossEnd();
  const w = res.r.world;
  assert.deepStrictEqual([w.startHp, w.maxHp], [50000, 100000]);
  assert.strictEqual(w.dealt, 50000 - w.endHp);
  assert.strictEqual(res.r.ranking[0].key, h1.key);
  assert.deepStrictEqual(res.r.reward, Rules.WORLD_BOSS.reward);
  assert.strictEqual(res.fighters.length, 2);
  // chute : le boss meurt pendant la partie
  const k = wbBattle({ hp: 10, maxHp: 100000 });
  let r2 = null;
  k.on('worldBossEnd', (r) => { r2 = r; });
  k.kill(k.players[0], k.boss);
  k.checkWorldBossEnd();
  assert.ok(r2.world.defeated && r2.world.endHp === 0 && r2.world.dealt === 10);
});

test('[WB-4] World Boss : vie commune persistante, vie max réglable sans perdre les dégâts, chute et récompense unique', () => {
  db.state.worldBoss = null;
  const st = worldboss.state();
  assert.deepStrictEqual([st.maxHp, st.dealt], [1e9, 0]);
  const u1 = { id: 'wb1', username: 'Noëlle', role: 'player', character: game.newCharacter() };
  const u2 = { id: 'wb2', username: 'Rudolph', role: 'player', character: game.newCharacter() };
  db.state.users.wb1 = u1;
  db.state.users.wb2 = u2;
  assert.strictEqual(worldboss.recordBattle({ world: { dealt: 4000 } }, [{ userId: 'wb1', bossHit: 4000 }, { key: 'bot1', bossHit: 99 }]), false);
  assert.deepStrictEqual([worldboss.view().hp, worldboss.state().participants], [1e9 - 4000, { wb1: 4000 }], 'bots non comptés');
  worldboss.setMaxHp(10000);
  assert.deepStrictEqual([worldboss.view().hp, worldboss.view().phase], [6000, 1], 'dégâts gardés : 6 000 / 10 000 (60 %)');
  assert.deepStrictEqual(worldboss.battleStart(), { hp: 6000, maxHp: 10000 });
  assert.throws(() => worldboss.setMaxHp(0), /invalide/);
  // chute
  assert.strictEqual(worldboss.recordBattle({ world: { dealt: 7000 } }, [{ userId: 'wb2', bossHit: 6000 }]), true);
  assert.ok(worldboss.view().defeated && worldboss.view().hp === 0);
  assert.throws(() => worldboss.battleStart(), /déjà vaincu/);
  const gold1 = u1.character.gold;
  const rewarded = worldboss.defeat();
  assert.deepStrictEqual(rewarded.map((u) => u.id).sort(), ['wb1', 'wb2'], 'tous les participants, même hors ligne');
  assert.strictEqual(u1.character.counters.worldBoss, 1);
  assert.strictEqual(u1.character.gold, gold1 + Rules.WORLD_BOSS.defeat.gold);
  assert.ok(u1.character.mail.some((m) => m.kind === 'worldboss'));
  assert.strictEqual(worldboss.defeat().length, 0, 'jamais deux fois');
  const ach = Rules.ACHIEVEMENTS.find((a) => a.id === 'worldboss1');
  assert.ok(Rules.achievementValue(u1.character, ach.metric) >= ach.goal, 'succès « Tombeur du Père Grokk » à récupérer');
  worldboss.reset();
  assert.deepStrictEqual([worldboss.view().hp, worldboss.view().defeated, worldboss.view().participants], [10000, false, 0], 'nouvelle saison : la vie max est gardée');
});

test('[WB-6] récompenses de la chute : peau « Grokk de Noël » (transformation) et skin de familier', () => {
  const c = game.newCharacter();
  const skin = Rules.COSMETICS.grokk_noel;
  assert.deepStrictEqual([skin.slot, skin.transform, skin.unlock.metric], ['body', 'pere_grokk', 'worldBoss']);
  assert.ok(Rules.cosmeticLocked(c, 'grokk_noel'));
  game.addPet(c, 'troll');
  game.addPet(c, 'dragon');
  const troll = c.pets.list.find((p) => p.species === 'troll');
  const dragon = c.pets.list.find((p) => p.species === 'dragon');
  assert.throws(() => game.setPetSkin(c, troll.id, 'noel'), /verrouillé/);
  c.counters.worldBoss = 1;
  assert.ok(!Rules.cosmeticLocked(c, 'grokk_noel'));
  assert.throws(() => game.setPetSkin(c, dragon.id, 'noel'), /ne va pas/);
  assert.deepStrictEqual(game.setPetSkin(c, troll.id, 'noel'), { id: troll.id, skin: 'noel' });
  assert.strictEqual(game.petLook(troll), 'troll:noel');
  game.setPetSkin(c, troll.id, null);
  assert.strictEqual(game.petLook(troll), 'troll');
});

// ---------- HTTP ----------
let baseUrl = '';
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});
after(() => { battle.reset(); io.close(); });

function client() {
  let cookie = '';
  async function call(method, url, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(baseUrl + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.getSetCookie();
    if (set.length) cookie = set[0].split(';')[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  return { get: (url) => call('GET', url), post: (url, body = {}) => call('POST', url, body) };
}

test('[WB-5, XMAS-6] HTTP : saison, réglages admin, fin de partie créditée, articles de Noël hors saison refusés', async () => {
  db.state.worldBoss = null;
  const admin = client();
  assert.strictEqual((await admin.post('/api/login', { username: 'admin', password: 'test-admin-pass' })).status, 200);
  const p = client();
  const reg = await p.post('/api/register', { username: 'Lutin', password: 'secret1' });
  const id = reg.data.me.id;
  await p.post('/api/charter/accept');
  assert.strictEqual((await p.post('/api/admin/worldboss', { maxHp: 5 })).status, 403);
  // saison forcée « off » : boutique de Noël fermée
  let r = await admin.post('/api/admin/worldboss', { season: 'off', maxHp: 20000 });
  assert.deepStrictEqual([r.status, r.data.xmas, r.data.worldBoss.maxHp], [200, false, 20000]);
  assert.strictEqual((await p.get('/api/season')).data.xmas, false);
  db.state.users[id].character.gold = 50000;
  r = await p.post('/api/shop/buy', { id: 'bonnet_noel' });
  assert.match(r.data.error, /saison de Noël/);
  r = await admin.post('/api/admin/worldboss', { season: 'on' });
  assert.strictEqual(r.data.xmas, true);
  assert.strictEqual((await p.post('/api/shop/buy', { id: 'bonnet_noel' })).status, 200);
  assert.strictEqual((await admin.post('/api/admin/worldboss', { season: 'noel' })).status, 400);
  // fin de partie (écouteur d'index.js) : dégâts gardés, récompense, historique
  const gold = db.state.users[id].character.gold;
  battle.emit('worldBossEnd', { world: { startHp: 20000, endHp: 12000, dealt: 8000, maxHp: 20000, defeated: false }, ranking: [{ name: 'Lutin', dealt: 8000 }], reward: { ...Rules.WORLD_BOSS.reward } }, [{ userId: id, key: 'u' + id, name: 'Lutin', bossHit: 8000, alive: true, cls: 'guerrier', look: {} }]);
  const c = db.state.users[id].character;
  assert.strictEqual(c.gold, gold + Rules.WORLD_BOSS.reward.gold);
  assert.strictEqual(c.history[0].details.dealt, 8000);
  const s = (await p.get('/api/season')).data.worldBoss;
  assert.deepStrictEqual([s.hp, s.participants, s.battles, s.season], [12000, 1, 1, true]);
  // la partie suivante le fait tomber : récompense de chute
  battle.emit('worldBossEnd', { world: { startHp: 12000, endHp: 0, dealt: 12000, maxHp: 20000, defeated: true }, ranking: [], reward: { ...Rules.WORLD_BOSS.reward } }, []);
  assert.strictEqual(c.counters.worldBoss, 1, 'participant d\'une partie précédente : récompensé');
  assert.strictEqual((await p.get('/api/season')).data.worldBoss.defeated, true);
  r = await admin.post('/api/admin/queue/open', { seconds: 30, mode: 'worldboss' });
  assert.match(r.data.error, /déjà vaincu/);
  r = await admin.post('/api/admin/worldboss', { reset: true, season: 'auto' });
  assert.deepStrictEqual([r.data.worldBoss.defeated, r.data.worldBoss.hp], [false, 20000]);
});

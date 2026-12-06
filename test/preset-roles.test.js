/*
 * Presets Combat et Chance : rôle d'un preset, équipement mis tout seul au lancement d'une partie (stream, Solo,
 * Entraînement) et avant une action qui dépend de la Chance (coffre, forge).
 */
const test = require('node:test');
const assert = require('node:assert');
const { before, after } = test;
const { Rules, db, game } = require('./helpers');

process.env.ADMIN_PASSWORD = 'test-admin-pass';
const { server, io, battle, solos, trainings } = require('../server/index');

let base = '';
let admin;
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  await admin.post('/api/login', { username: 'admin', password: 'test-admin-pass' });
});
after(() => {
  battle.reset();
  for (const b of solos.values()) { b.stopLoop(); clearTimeout(b.soloTimer); }
  for (const b of trainings.values()) { b.stopLoop(); clearTimeout(b.trainingTimer); }
  io.close();
});

function client() {
  let cookie = '';
  async function call(method, url, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.getSetCookie();
    if (set.length) { const pair = set[0].split(';')[0]; cookie = pair.endsWith('=') ? '' : pair; }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  return { get: (url) => call('GET', url), post: (url, body = {}) => call('POST', url, body) };
}


// Joueur Guerrier avec deux tenues : « Combat » (épée A) et « Chance » (épée B), et l'épée B équipée à la fin.
async function setup(name) {
  const c = client();
  const r = await c.post('/api/register', { username: name, password: 'secret1' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  await c.post('/api/charter/accept');
  await c.post('/api/class', { cls: 'guerrier' });
  const user = db.state.users[r.data.me.id];
  const ch = user.character;
  const swordA = game.makeItem('rare', 'arme', { kind: 'epee' });
  const swordB = game.makeItem('epique', 'arme', { kind: 'epee' });
  ch.inventory.push(swordA, swordB);
  game.equip(ch, swordA.id);
  const combat = (await c.post('/api/preset/save', { name: 'Combat' })).data.preset;
  game.equip(ch, swordB.id);
  const luck = (await c.post('/api/preset/save', { name: 'Chance' })).data.preset;
  return { c, user, ch, swordA, swordB, combat, luck };
}
admin = client();
const weaponOf = (ch) => ch.equipment.arme && ch.equipment.arme.id;


test('[PRE-5] rôles de preset : un seul par rôle, bascule, les deux rôles sur un preset, suppression', async () => {
  const { c, ch, combat, luck } = await setup('pr_roles');
  assert.deepStrictEqual(ch.presetRoles, { combat: null, luck: null });
  await c.post('/api/preset/role', { id: combat.id, role: 'combat' });
  assert.strictEqual(ch.presetRoles.combat, combat.id);
  await c.post('/api/preset/role', { id: luck.id, role: 'combat' });
  assert.strictEqual(ch.presetRoles.combat, luck.id, 'le dernier choisi l\'emporte');
  await c.post('/api/preset/role', { id: luck.id, role: 'luck' });
  assert.deepStrictEqual(ch.presetRoles, { combat: luck.id, luck: luck.id }, 'un preset peut avoir les deux rôles');
  const off = await c.post('/api/preset/role', { id: luck.id, role: 'luck' });
  assert.strictEqual(off.data.id, null, 'le redemander retire le rôle');
  assert.strictEqual((await c.post('/api/preset/role', { id: luck.id, role: 'magie' })).status, 400);
  assert.strictEqual((await c.post('/api/preset/role', { id: 'inconnu', role: 'luck' })).status, 400);
  await c.post('/api/preset/save', { name: 'Chance 2', id: luck.id });
  assert.strictEqual(ch.presetRoles.combat, luck.id, 'la mise à jour garde le rôle');
  await c.post('/api/preset/delete', { id: luck.id });
  assert.strictEqual(ch.presetRoles.combat, null, 'la suppression retire le rôle');
  // Les données publiques du personnage portent les rôles
  assert.ok('presetRoles' in (await c.get('/api/me')).data.character);
});

test('[PRE-7, PRE-8] preset Chance : mis avant un coffre ou une fusion, pas avant une relance ; aucun changement s\'il est déjà en place', async () => {
  const { c, ch, swordA, swordB, combat, luck } = await setup('pr_luck');
  await c.post('/api/preset/role', { id: luck.id, role: 'luck' });
  await c.post('/api/preset/role', { id: combat.id, role: 'combat' });
  await c.post('/api/preset/apply', { id: combat.id });
  assert.strictEqual(weaponOf(ch), swordA.id);
  // Relance : la Chance ne compte pas, rien ne change
  const filler = game.makeItem('rare', 'casque');
  ch.inventory.push(filler);
  ch.gold = 100000;
  assert.strictEqual((await c.post('/api/forge/reroll', { itemId: filler.id, line: 0 })).status, 200);
  assert.strictEqual(weaponOf(ch), swordA.id);
  // Coffre : le preset Chance est mis d'abord
  ch.chests = 2;
  const open = await c.post('/api/chest/open');
  assert.strictEqual(open.status, 200, JSON.stringify(open.data));
  assert.strictEqual(weaponOf(ch), swordB.id);
  assert.deepStrictEqual(open.data.presetSwitch, { role: 'luck', name: 'Chance', changed: 1 });
  // Déjà en place : pas de changement annoncé
  const again = await c.post('/api/chest/open');
  assert.strictEqual(again.data.presetSwitch, undefined);
  // Fusion : de retour sur le preset Combat, la fusion remet le preset Chance
  await c.post('/api/preset/apply', { id: combat.id });
  const three = [0, 1, 2].map(() => game.makeItem('commun', 'gants'));
  ch.inventory.push(...three);
  const fuse = await c.post('/api/forge/fuse', { itemIds: three.map((i) => i.id) });
  assert.strictEqual(fuse.status, 200, JSON.stringify(fuse.data));
  assert.strictEqual(weaponOf(ch), swordB.id);
  assert.strictEqual(fuse.data.presetSwitch.role, 'luck');
});

test('[PRE-6] preset Combat : mis au lancement d\'une partie du stream (même hors ligne), d\'un Solo et d\'un Entraînement', async () => {
  const { c, ch, user, swordA, swordB, combat, luck } = await setup('pr_combat');
  await c.post('/api/preset/role', { id: combat.id, role: 'combat' });
  await c.post('/api/preset/role', { id: luck.id, role: 'luck' });
  // Partie du stream (Combat de Boss)
  await c.post('/api/preset/apply', { id: luck.id });
  await admin.post('/api/admin/queue/open', { seconds: 600, mode: 'boss' });
  assert.strictEqual((await c.post('/api/queue/join')).data.joined, true);
  await c.post('/api/preset/apply', { id: luck.id }); // il remet sa tenue Chance pendant la file
  const start = await admin.post('/api/admin/battle/start');
  battle.stopLoop();
  assert.strictEqual(start.data.ok, true, JSON.stringify(start.data));
  assert.strictEqual(weaponOf(ch), swordA.id, 'preset Combat mis au lancement');
  const fighter = battle.fighters.find((f) => f.key === 'u' + user.id);
  assert.ok(fighter, 'le joueur combat');
  await admin.post('/api/admin/battle/reset');
  // Golden Shower : le preset Chance ; Looteur-Party : rien ne change
  await admin.post('/api/admin/queue/open', { seconds: 600, mode: 'gold' });
  await c.post('/api/queue/join');
  await admin.post('/api/admin/battle/start');
  battle.stopLoop();
  assert.strictEqual(weaponOf(ch), swordB.id, 'preset Chance en Golden Shower');
  await admin.post('/api/admin/battle/reset');
  assert.strictEqual(Rules.presetRoleForMode('party'), null);
  assert.strictEqual(Rules.presetRoleForMode('partytour'), null, 'Tournoi Looteur-Party : rien ne change non plus');
  // Solo (Expédition)
  await c.post('/api/preset/apply', { id: luck.id });
  const solo = await c.post('/api/solo/start', { kind: 'expedition' });
  assert.strictEqual(solo.status, 200, JSON.stringify(solo.data));
  assert.strictEqual(weaponOf(ch), swordA.id, 'preset Combat mis au lancement du Solo');
  await c.post('/api/solo/abandon');
  // Entraînement
  await c.post('/api/preset/apply', { id: luck.id });
  const tr = await c.post('/api/training/start', { opponent: 'dummy', level: 1, cls: 'guerrier' });
  assert.strictEqual(tr.status, 200, JSON.stringify(tr.data));
  assert.strictEqual(weaponOf(ch), swordA.id, 'preset Combat mis au lancement de l\'Entraînement');
  await c.post('/api/training/stop');
  // Sans preset Combat : rien ne change
  await c.post('/api/preset/role', { id: combat.id, role: 'combat' });
  await c.post('/api/preset/apply', { id: luck.id });
  await c.post('/api/training/start', { opponent: 'dummy', level: 1, cls: 'guerrier' });
  assert.strictEqual(weaponOf(ch), swordB.id);
  await c.post('/api/training/stop');
});

/*
 * Saison de Noël : décembre (heure de Paris) ou forcée par l'admin, merveilles rares à attraper (flocon d'or, étoile
 * filante, Père Grokk en traîneau), récompenses, succès et cosmétiques de saison.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game, db } = require('./helpers');
const worldboss = require('../server/worldboss');
const xmas = require('../server/xmas');

const DEC = Rules.parisToTs(2026, 12, 10, 12, 0);
const NOV = Rules.parisToTs(2026, 11, 30, 23, 30);

function player(id) {
  const u = { id, username: id, role: 'player', character: game.newCharacter() };
  game.chooseClass(u.character, 'archer');
  db.state.users[id] = u;
  return u;
}

test('[XMAS-1] saison de Noël : tout décembre (heure de Paris), ou forcée par l\'admin', () => {
  db.state.season = {};
  assert.strictEqual(worldboss.season(DEC), true);
  assert.strictEqual(worldboss.season(NOV), false);
  assert.strictEqual(worldboss.season(Rules.parisToTs(2026, 12, 1, 0, 5)), true, 'dès minuit le 1er décembre à Paris');
  worldboss.setSeason('on');
  assert.strictEqual(worldboss.season(NOV), true);
  worldboss.setSeason('off');
  assert.strictEqual(worldboss.season(DEC), false);
  assert.throws(() => worldboss.setSeason('toujours'), /invalide/);
  worldboss.setSeason('auto');
});

test('[XMAS-2] flocon d\'or ou étoile filante : pour chaque joueur, après 40 à 80 min de présence, pendant la saison', () => {
  xmas.presence.clear();
  xmas.thresholds.clear();
  assert.deepStrictEqual(xmas.tick(['a1'], false, DEC, 5), [], 'hors saison : rien');
  assert.ok(!xmas.thresholds.has('a1'));
  const seen = [];
  let t = 0;
  while (t < 81 * 60) {
    t += 60;
    for (const s of xmas.tick(['a1', 'a2'], true, DEC, 60)) if (s.event.kind !== 'santa') seen.push({ t, uid: s.uid, kind: s.event.kind });
  }
  for (const uid of ['a1', 'a2']) {
    const first = seen.filter((s) => s.uid === uid);
    assert.ok(first.length >= 1, uid);
    assert.ok(first[0].t >= 40 * 60 && first[0].t <= 81 * 60, `${uid} : ${first[0].t} s`);
    assert.ok(['flake', 'star'].includes(first[0].kind));
  }
  // la présence ne compte que pour les joueurs connectés
  const before = xmas.presence.get('a2');
  xmas.tick(['a1'], true, DEC, 60);
  assert.strictEqual(xmas.presence.get('a2'), before);
});

test('[XMAS-3] Père Grokk en traîneau : deux passages par jour à des heures tirées au hasard, pour tous les connectés', () => {
  db.state.xmas = {};
  const day = Rules.parisToTs(2026, 12, 12, 0, 0);
  let S = xmas.santaTimes(day + 1000);
  assert.strictEqual(S.times.length, Rules.XMAS.santa.perDay);
  assert.ok(S.times.every((t) => t >= day && t < day + 24 * 3600 * 1000));
  assert.strictEqual(xmas.santaTimes(day + 5000), S, 'mêmes heures toute la journée (gardées en base)');
  const out = xmas.tick([], true, S.times[0] + 1000, 5);
  const santa = out.filter((o) => o.event.kind === 'santa');
  assert.strictEqual(santa.length, 1);
  assert.strictEqual(santa[0].uid, null, 'pour tout le monde');
  assert.strictEqual(xmas.tick([], true, S.times[0] + 2000, 5).filter((o) => o.event.kind === 'santa').length, 0, 'une seule fois');
  // passage manqué (serveur arrêté) depuis plus de 10 min : sauté
  S = db.state.xmas.santa = { day: S.day, times: [day + 3600e3, day + 7200e3], fired: [true, false] };
  const late = xmas.tick([], true, S.times[1] + 11 * 60 * 1000, 5);
  assert.strictEqual(late.filter((o) => o.event.kind === 'santa').length, 0);
  assert.ok(db.state.xmas.santa.fired.every(Boolean));
  assert.deepStrictEqual(Object.keys(xmas.publicEvent(santa[0].event)).sort(), ['dir', 'id', 'kind', 'life', 'y']);
});

test('[XMAS-4] attraper une merveille : vérifiée par le serveur, récompense au hasard, succès', () => {
  const u = player('xm1');
  const other = player('xm2');
  const ev = xmas.makeEvent('flake', u.id, DEC);
  assert.throws(() => xmas.catchEvent(other, ev.id, DEC), /pas pour toi/);
  assert.throws(() => xmas.catchEvent(u, 'inconnu', DEC), /Trop tard/);
  const c = u.character;
  const before = { gold: c.gold, em: c.emeralds, inv: c.inventory.length };
  const r = xmas.catchEvent(u, ev.id, DEC + 1000);
  assert.strictEqual(r.kind, 'flake');
  const rw = r.reward;
  assert.ok((rw.gold >= 150 && rw.gold <= 450 && c.gold === before.gold + rw.gold) || (rw.emeralds >= 25 && rw.emeralds <= 80 && c.emeralds === before.em + rw.emeralds) || (rw.item && rw.item.rarity === 'epique' && c.inventory.length === before.inv + 1), JSON.stringify(rw));
  assert.deepStrictEqual([c.counters.xmasEvents, c.counters.xmasFlakes], [1, 1]);
  assert.throws(() => xmas.catchEvent(u, ev.id, DEC + 2000), /Trop tard/, 'une seule fois');
  const star = xmas.makeEvent('star', u.id, DEC);
  assert.throws(() => xmas.catchEvent(u, star.id, DEC + (Rules.XMAS.small.life + 3) * 1000), /Trop tard/, 'envolée');
  const star2 = xmas.makeEvent('star', u.id, DEC);
  xmas.catchEvent(u, star2.id, DEC);
  assert.strictEqual(c.counters.xmasStars, 1);
  // tirage des lots : les trois sortes sortent
  const kinds = new Set();
  for (let i = 0; i < 200; i++) { const e = xmas.makeEvent('flake', u.id, DEC); kinds.add(Object.keys(xmas.catchEvent(u, e.id, DEC).reward)[0]); }
  assert.deepStrictEqual([...kinds].sort(), ['emeralds', 'gold', 'item']);
  const a = Rules.ACHIEVEMENTS.find((x) => x.id === 'xmasflake10');
  assert.ok(Rules.achievementValue(c, a.metric) >= a.goal);
});

test('[XMAS-5] Père Grokk attrapé : 10 000 golds et une arme légendaire de sa classe, une fois par joueur et par passage', () => {
  const u = player('xm3');
  const v = player('xm4');
  const ev = xmas.makeEvent('santa', null, DEC);
  const gold = u.character.gold;
  const r = xmas.catchEvent(u, ev.id, DEC);
  assert.strictEqual(u.character.gold, gold + 10000);
  assert.deepStrictEqual([r.reward.item.rarity, r.reward.item.slot, r.reward.item.kind], ['legendaire', 'arme', 'arc'], 'un arc pour un Archiloot');
  assert.throws(() => xmas.catchEvent(u, ev.id, DEC), /Déjà attrapée/);
  xmas.catchEvent(v, ev.id, DEC);
  assert.deepStrictEqual([u.character.counters.xmasSanta, v.character.counters.xmasSanta], [1, 1], 'chacun attrape le même passage');
  assert.ok(!Rules.cosmeticLocked(u.character, 'bonnet_pere_grokk'));
  for (const id of ['santa1', 'santa3', 'xmas1', 'xmas25', 'xmasstar5']) assert.ok(Rules.achievementById(id), id);
});

test('[XMAS-6] cosmétiques de Noël : en boutique pendant la saison, exploits des merveilles ; migration sans perte', () => {
  const seasonal = Object.entries(Rules.COSMETICS).filter(([, it]) => it.season === 'xmas').map(([id]) => id).sort();
  assert.deepStrictEqual(seasonal, ['arc_pain_epices', 'baton_etoile', 'bois_renne', 'bonnet_lutin', 'bonnet_noel', 'dagues_glacon', 'masse_boule', 'pull_noel', 'sucre_orge']);
  assert.ok(seasonal.every((id) => Rules.COSMETICS[id].price > 0));
  const c = game.newCharacter();
  for (const [id, metric] of [['bois_dores', 'xmasStars'], ['aura_flocons', 'xmasFlakes'], ['cape_neige', 'xmasEvents']]) {
    assert.strictEqual(Rules.COSMETICS[id].unlock.metric, metric);
    assert.ok(Rules.cosmeticLocked(c, id));
  }
  for (const k of ['worldBoss', 'xmasEvents', 'xmasFlakes', 'xmasStars', 'xmasSanta']) assert.ok(Rules.COUNTERS.includes(k), k);
  const old = game.newCharacter();
  delete old.counters.xmasEvents;
  old.gold = 777;
  game.upgrade(old);
  assert.deepStrictEqual([old.counters.xmasEvents || 0, old.gold], [0, 777]);
});

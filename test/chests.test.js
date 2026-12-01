const test = require('node:test');
const assert = require('node:assert');
const { Rules, game } = require('./helpers');

test('[CHEST-3] lumières du coffre : blanc, vert (4), bleu (6), violet (11), orange (21)', () => {
  const at = (n) => Rules.chestLightRarity(n);
  assert.strictEqual(at(3), 'commun');
  assert.strictEqual(at(4), 'peu_commun');
  assert.strictEqual(at(6), 'rare');
  assert.strictEqual(at(11), 'epique');
  assert.strictEqual(at(21), 'legendaire');
});

test('[CHEST-2] ouverture : clics requis = meilleure rareté du coffre', () => {
  const c = game.newCharacter();
  c.chests = 50;
  for (let i = 0; i < 50; i++) {
    const r = game.openChest(c);
    assert.strictEqual(r.items.length, Rules.ITEMS_PER_CHEST);
    assert.strictEqual(r.clicks, Rules.RARITY_INFO[r.bestRarity].clicks);
  }
  assert.strictEqual(c.chests, 0);
  assert.strictEqual(c.inventory.length, 150);
});

test('[CHEST-1] achat de coffre : 100 golds', () => {
  const c = game.newCharacter();
  c.gold = 250;
  game.buyChests(c, 2);
  assert.strictEqual(c.gold, 50);
  assert.strictEqual(c.chests, 2);
  assert.throws(() => game.buyChests(c, 1));
});

test('[EQP-1, EQP-2] équiper / retirer', () => {
  const c = game.newCharacter();
  const a = game.makeItem('rare', 'casque');
  const b = game.makeItem('commun', 'casque');
  c.inventory.push(a, b);
  game.equip(c, a.id);
  game.equip(c, b.id);
  assert.strictEqual(c.equipment.casque.id, b.id);
  assert.deepStrictEqual(c.inventory.map((i) => i.id), [a.id]);
  game.unequip(c, 'casque');
  assert.strictEqual(c.inventory.length, 2);
});

test('[CHEST-2] ouverture : lootStats mis à jour à chaque ouverture', () => {
  const c = game.newCharacter();
  c.chests = 10;
  for (let i = 0; i < 10; i++) game.openChest(c);
  const total = Object.values(c.lootStats).reduce((a, b) => a + b, 0);
  assert.strictEqual(total, 10 * Rules.ITEMS_PER_CHEST);
});

test('[EQP-3] recyclage : 3 golds par objet, quelle que soit la rareté', () => {
  const c = game.newCharacter();
  const items = ['commun', 'rare', 'legendaire'].map((r) => game.makeItem(r));
  const kept = game.makeItem('epique');
  c.inventory.push(...items, kept);
  const r = game.recycle(c, items.map((i) => i.id));
  assert.deepStrictEqual(r, { recycled: 3, gold: 9 });
  assert.strictEqual(c.gold, 9);
  assert.deepStrictEqual(c.inventory.map((i) => i.id), [kept.id]);
  assert.throws(() => game.recycle(c, []));
  assert.throws(() => game.recycle(c, ['inconnu']));
});

test('[EQP-3] recyclage : un objet équipé ne peut pas être recyclé', () => {
  const c = game.newCharacter();
  const item = game.makeItem('rare', 'ceinture');
  c.inventory.push(item);
  game.equip(c, item.id);
  assert.throws(() => game.recycle(c, [item.id]));
  assert.strictEqual(c.equipment.ceinture.id, item.id);
  assert.strictEqual(c.gold, 0);
});

test('[CHEST-4] objets de coffre et de fusion marqués « Nouveau » jusqu\'au survol, à l\'équipement ou à la vente', () => {
  const c = game.newCharacter();
  c.chests = 2;
  const { items } = game.openChest(c);
  assert.strictEqual(items.length, Rules.ITEMS_PER_CHEST);
  assert.ok(items.every((it) => it.isNew === true));
  assert.strictEqual(game.markSeen(c, [items[0].id, 'inconnu']), 1);
  assert.strictEqual(items[0].isNew, undefined);
  assert.strictEqual(game.markSeen(c, [items[0].id]), 0, 'déjà vu');
  assert.throws(() => game.markSeen(c, 'pas une liste'), /invalide/);
  game.equip(c, items[1].id);
  assert.strictEqual(c.equipment[items[1].slot].isNew, undefined, 'équipé : plus nouveau');
  assert.strictEqual(items[2].isNew, true);
  // Fusion de la forge : l'objet créé est aussi « Nouveau » (un objet tiré hors coffre/forge ne l'est pas)
  assert.strictEqual(game.makeItem('rare').isNew, undefined);
  const f = game.newCharacter();
  f.gold = 10000;
  for (let i = 0; i < Rules.FUSE_COUNT; i++) f.inventory.push(game.makeItem('commun'));
  const { item } = game.fuse(f, f.inventory.map((i) => i.id));
  assert.strictEqual(item.isNew, true);
  assert.strictEqual(f.inventory.find((i) => i.id === item.id).isNew, true);
});

test('[CHEST-5] coffre doré : 3 objets légendaires garantis, chance ignorée, compté dans les légendaires', () => {
  const c = game.newCharacter();
  game.chooseClass(c, 'archer');
  assert.strictEqual(c.goldChests, 0);
  assert.throws(() => game.openGoldChest(c), /Aucun coffre doré/);
  c.goldChests = 2;
  const chests = c.chests;
  const r = game.openGoldChest(c);
  assert.strictEqual(r.items.length, Rules.GOLD_CHEST.items);
  assert.ok(r.items.every((it) => it.rarity === 'legendaire' && it.isNew));
  assert.deepStrictEqual([r.bestRarity, r.clicks, r.golden], ['legendaire', Rules.GOLD_CHEST.clicks, true]);
  assert.deepStrictEqual([c.goldChests, c.chests, c.counters.legendary, c.lootStats.legendaire], [1, chests, 3, 3], 'les coffres normaux ne bougent pas');
  assert.strictEqual(c.inventory.length, 3);
  // ancienne sauvegarde : 0 coffre doré ; un fantôme apporte les siens
  const old = game.newCharacter();
  delete old.goldChests;
  game.upgrade(old);
  assert.strictEqual(old.goldChests, 0);
});

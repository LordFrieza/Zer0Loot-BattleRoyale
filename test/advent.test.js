/*
 * Calendrier de l'Avent : une case par jour du 1er au 25 décembre (heure de Paris), cases de lancement (1er et 2 décembre
 * 2026) données avec la première case ouverte, cases manquées perdues, Cape de l'Avent le 25.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game } = require('./helpers');

const at = (y, m, d, h = 12) => Rules.parisToTs(y, m, d, h, 0);

function fresh() {
  const c = game.newCharacter();
  game.chooseClass(c, 'mage');
  return c;
}

test('[ADV-1] calendrier ouvert du 1er au 25 décembre (heure de Paris), fermé sinon', () => {
  const c = fresh();
  assert.strictEqual(game.adventState(c, at(2026, 11, 30, 23)).active, false);
  assert.strictEqual(game.adventState(c, at(2026, 12, 1, 0)).active, true, 'dès minuit à Paris');
  assert.strictEqual(game.adventState(c, at(2026, 12, 25, 23)).day, 25);
  assert.strictEqual(game.adventState(c, at(2026, 12, 26, 0)).active, false);
  assert.throws(() => game.openAdvent(c, at(2026, 12, 27)), /1er au 25 décembre/);
  for (let d = 1; d <= 25; d++) assert.ok(Rules.adventText(Rules.ADVENT.days[d]).length > 0, `récompense du ${d}`);
});

test('[ADV-2] ouvrir la case du jour : récompense donnée, une seule fois par jour', () => {
  const c = fresh();
  game.openAdvent(c, at(2027, 12, 1)); // (pas l'année de lancement)
  const before = { gold: c.gold, chests: c.chests, keys: c.bossKeys, emeralds: c.emeralds };
  const r = game.openAdvent(c, at(2027, 12, 13, 9));
  assert.deepStrictEqual(r.days.map((d) => d.day), [13]);
  assert.strictEqual(c.gold - before.gold, Rules.ADVENT.days[13].gold);
  assert.strictEqual(c.chests - before.chests, Rules.ADVENT.days[13].chests);
  assert.strictEqual(c.bossKeys - before.keys, Rules.ADVENT.days[13].keys);
  assert.throws(() => game.openAdvent(c, at(2027, 12, 13, 22)), /déjà ouvert/);
  assert.strictEqual(game.adventState(c, at(2027, 12, 13, 22)).canOpen, false);
  // Potions (plafonnées à 99), tickets, coffre doré
  c.consumables.phenix = 98;
  game.openAdvent(c, at(2027, 12, 19));
  assert.strictEqual(c.consumables.phenix, Rules.CONSUMABLE_STACK_MAX);
  game.openAdvent(c, at(2027, 12, 23));
  assert.strictEqual(c.casinoTickets, Rules.ADVENT.days[23].casinoTickets);
  game.openAdvent(c, at(2027, 12, 24));
  assert.strictEqual(c.goldChests, 1);
  // Nouvelle année : le calendrier repart de zéro
  assert.deepStrictEqual(game.adventState(c, at(2028, 12, 1)).opened, []);
});

test('[ADV-3] cases manquées perdues ; cases de lancement (1er et 2 décembre 2026) données avec la première ouverture', () => {
  const c = fresh();
  const st = game.adventState(c, at(2026, 12, 3));
  assert.deepStrictEqual(st.launch, [1, 2]);
  const gold = c.gold;
  const r = game.openAdvent(c, at(2026, 12, 3));
  assert.deepStrictEqual(r.days.map((d) => d.day), [1, 2, 3]);
  assert.strictEqual(c.gold - gold, Rules.ADVENT.days[1].gold);
  assert.deepStrictEqual(game.adventState(c, at(2026, 12, 4)).launch, [], 'une seule fois');
  // Le 4 est manqué : le 5, seule la case du 5 s'ouvre
  const r5 = game.openAdvent(c, at(2026, 12, 5));
  assert.deepStrictEqual(r5.days.map((d) => d.day), [5]);
  assert.deepStrictEqual(c.advent.opened, [1, 2, 3, 5]);
  // Un joueur qui arrive le 10 reçoit aussi les cases de lancement, mais pas les 3 à 9
  const late = fresh();
  assert.deepStrictEqual(game.openAdvent(late, at(2026, 12, 10)).days.map((d) => d.day), [1, 2, 10]);
  // Hors année de lancement : pas de cases offertes
  assert.deepStrictEqual(game.adventState(fresh(), at(2027, 12, 3)).launch, []);
});

test('[ADV-4] le 25 : Cape de l\'Avent ; 25 cases : « Lutin de l\'Avent » ; anciennes sauvegardes', () => {
  const c = fresh();
  assert.ok(Rules.cosmeticLocked(c, 'cape_avent'));
  for (let d = 1; d <= 25; d++) game.openAdvent(c, at(2027, 12, d));
  assert.ok(c.owned.includes('cape_avent'));
  assert.strictEqual(Rules.cosmeticLocked(c, 'cape_avent'), false);
  assert.strictEqual(c.counters.adventDays, 25);
  const a = Rules.achievementById('advent25');
  assert.ok(Rules.achievementState(c, a).done);
  // Ancienne sauvegarde : calendrier vide, rien d'autre ne change
  const old = fresh();
  delete old.advent;
  old.gold = 1234;
  game.upgrade(old);
  assert.deepStrictEqual(old.advent, { year: null, opened: [] });
  assert.strictEqual(old.gold, 1234);
});

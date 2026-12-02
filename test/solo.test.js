/*
 * Mode Solo (V2) : énergie, Expédition (profondeurs, reliques, butin) et Défi des boss.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game, Battle, base } = require('./helpers');

const H = 3600 * 1000;

function soloBattle(kind, extra = {}, opts = {}) {
  const b = new Battle({ solo: { kind, level: opts.level || 1, difficulty: opts.difficulty || null } });
  b.openQueue(60, kind === 'boss' ? 'boss' : 'dungeon', opts.boss || 'troll');
  clearTimeout(b.queueTimer);
  b.join(Object.assign({ key: 'u1', userId: 1, name: 'Solo', level: opts.level || 1, cls: 'mage', look: {}, stats: base({ maxHp: 1000, speed: 100 }) }, extra));
  b.start(null, null);
  b.stopLoop();
  return b;
}

// Avance jusqu'à l'étape voulue du donjon (en tuant les monstres pour aller vite).
function runUntil(b, pred, max = 20 * 120) {
  for (let i = 0; i < max && b.phase === 'battle' && !pred(b); i++) {
    if (b.dungeon && b.dungeon.stage === 'fight') for (const m of b.monsters) if (m.alive) b.kill(b.players[0], m);
    b.tick(0.05);
  }
}

test('[SOLO-1] énergie : 3 au maximum, +1 toutes les 10 h, une tentative coûte 1', () => {
  assert.deepStrictEqual(Rules.energyState({ value: 3, at: 0 }, 5 * H), { value: 3, at: 5 * H, nextAt: null });
  assert.deepStrictEqual(Rules.energyState({ value: 0, at: 0 }, 9 * H), { value: 0, at: 0, nextAt: 10 * H });
  assert.deepStrictEqual(Rules.energyState({ value: 0, at: 0 }, 25 * H), { value: 2, at: 20 * H, nextAt: 30 * H });
  assert.deepStrictEqual(Rules.energyState({ value: 1, at: 0 }, 99 * H), { value: 3, at: 99 * H, nextAt: null });
  const c = game.newCharacter();
  const t0 = Date.now();
  assert.strictEqual(game.energyOf(c, t0).value, 3);
  game.spendEnergy(c, t0);
  game.spendEnergy(c, t0 + H);
  assert.deepStrictEqual(c.energy, { value: 1, at: t0 }, 'la recharge démarre à la première dépense');
  game.spendEnergy(c, t0 + 2 * H);
  assert.throws(() => game.spendEnergy(c, t0 + 3 * H), /Plus d'énergie : la prochaine revient dans 7 h/);
  assert.strictEqual(game.energyOf(c, t0 + 10 * H).value, 1);
  game.addEnergy(c, 5, t0 + 10 * H);
  assert.strictEqual(c.energy.value, 3, 'jamais au-delà du maximum');
  assert.deepStrictEqual(game.adminGive(c, { energy: 2 }).energy, 2);
  // Ancienne sauvegarde : énergie pleine
  const old = game.newCharacter();
  delete old.energy; delete old.soloActive;
  game.upgrade(old);
  assert.strictEqual(old.energy.value, 3);
  assert.strictEqual(old.soloActive, null);
});

test('[SOLO-2] partie solo : un seul joueur, sans potion, vitesse ×1 / ×2, abandon', () => {
  const b = soloBattle('expedition', { consumable: 'vie' });
  assert.strictEqual(b.players.length, 1);
  assert.strictEqual(b.players[0].consumable, null, 'pas de potion en solo');
  assert.strictEqual(Rules.SOLO.maxDuration, 60 * 60, 'une partie solo dure au plus 60 min réelles');
  assert.strictEqual(b.speed, 1);
  b.setSpeed(2);
  assert.strictEqual(b.speed, 2);
  b.setSpeed(5);
  assert.strictEqual(b.speed, 1, 'vitesse inconnue → ×1');
  assert.strictEqual(b.frame().solo.kind, 'expedition');
  assert.strictEqual(b.publicQueue().solo.kind, 'expedition');
  let res = null;
  b.on('coopEnd', (r) => { res = r; });
  assert.strictEqual(b.abandon(), true);
  assert.strictEqual(b.phase, 'ended');
  assert.deepStrictEqual([res.solo, res.abandoned, res.depth, res.reward], ['expedition', true, 0, null]);
  assert.strictEqual(b.abandon(), false);
  // ×2 : deux pas de simulation par intervalle
  const fast = soloBattle('expedition');
  fast.setSpeed(2);
  let frames = 0;
  fast.on('frame', () => { frames += 1; });
  const t0 = fast.time;
  fast.loopStep();
  assert.strictEqual(frames, 2);
  assert.ok(Math.abs(fast.time - t0 - 0.1) < 1e-9);
});

test('[SOLO-3] expédition : monstres de plus en plus nombreux et forts, ajustement par classe', () => {
  assert.strictEqual(Rules.expeditionRoom(1).length, 2);
  assert.strictEqual(Rules.expeditionRoom(30).length, 6);
  assert.strictEqual(Rules.expeditionRoom(200).length, 12);
  assert.ok(Rules.expeditionRoom(5).some((m) => m.elite), 'un chef toutes les 5 profondeurs');
  assert.ok(!Rules.expeditionRoom(4).some((m) => m.elite));
  const m1 = Rules.expeditionMultipliers(1, 1);
  assert.deepStrictEqual([m1.hp, m1.damage], [0.55, 0.5]);
  const m11 = Rules.expeditionMultipliers(11, 1);
  assert.ok(Math.abs(m11.hp - 0.55 * 1.1 ** 10) < 1e-9);
  assert.ok(Math.abs(m11.damage - 0.5 * 1.07 ** 10) < 1e-9);
  assert.ok(Math.abs(Rules.expeditionMultipliers(1, 11).hp - 0.55 * 1.06) < 1e-9, '+0,6 % par niveau');
  // Classe : un Guerrier a plus de vie et de dégâts pendant l'Expédition
  const g = soloBattle('expedition', { cls: 'guerrier' }).players[0];
  assert.deepStrictEqual([g.maxHp, g.hp, g.damage], [1250, 1250, 135]);
  assert.strictEqual(soloBattle('expedition', { cls: 'archer' }).players[0].maxHp, 1000);
  // Profondeur 1 : 2 monstres affaiblis ; soin de 35 % entre deux profondeurs
  const b = soloBattle('expedition');
  runUntil(b, (x) => x.dungeon.room === 1 && x.dungeon.stage === 'fight');
  assert.strictEqual(b.monsters.length, 2);
  for (const m of b.monsters) assert.strictEqual(m.maxHp, Math.round(Rules.MONSTERS[m.kind].hp * 0.55));
  runUntil(b, (x) => x.dungeon.stage === 'clear');
  assert.strictEqual(b.dungeon.cleared, 1);
  b.players[0].hp = 100;
  runUntil(b, (x) => x.dungeon.room === 2);
  assert.strictEqual(b.players[0].hp, 450);
});

test('[SOLO-4] reliques : 3 au choix toutes les 3 profondeurs, cumulables', () => {
  const b = soloBattle('expedition');
  runUntil(b, (x) => x.dungeon.stage === 'relic');
  assert.strictEqual(b.dungeon.room, 3);
  const opts = b.dungeon.relicChoice;
  assert.strictEqual(opts.length, 3);
  assert.strictEqual(new Set(opts).size, 3);
  assert.ok(!opts.includes('braise'), 'pas de Braise sans ultime');
  assert.strictEqual(b.frame().dungeon.relicChoice.options.length, 3);
  const other = Object.keys(Rules.RELICS).find((id) => !opts.includes(id));
  assert.strictEqual(b.chooseRelic(other), null, 'relique non proposée');
  // Effets appliqués à la main (cumul)
  const p = b.players[0];
  b.dungeon.relicChoice = ['lame_runique'];
  assert.strictEqual(b.chooseRelic('lame_runique'), 'lame_runique');
  assert.strictEqual(b.dungeon.stage, 'exit');
  b.applyRelic('lame_runique'); b.dungeon.relics.push('lame_runique');
  assert.ok(Math.abs(b.buffMult(p, 'damage') - 1.15 * 1.15) < 1e-9, 'cumulables');
  b.applyRelic('pacte');
  assert.ok(Math.abs(b.buffMult(p, 'taken') - 1.15) < 1e-9);
  const crit = p.crit;
  b.applyRelic('oeil_aigle');
  assert.ok(Math.abs(p.crit - crit - 0.08) < 1e-9);
  b.applyRelic('calice');
  assert.ok(Math.abs(b.buffSum(p, 'lifesteal') - 0.06) < 1e-9);
  p.hp = 100;
  b.applyRelic('fiole');
  assert.strictEqual(p.hp, 700);
  assert.strictEqual(Rules.RELICS.tresor, undefined, 'la Carte au trésor (butin ×1,25) a été retirée');
  assert.ok(Object.values(Rules.RELICS).every((r) => !r.effect.reward), 'aucune relique ne change le butin');
  // Plume de phénix : une vie en plus
  b.applyRelic('plume'); b.dungeon.relics.push('plume');
  assert.ok(b.activeRelics().includes('plume'));
  b.kill(null, p);
  assert.deepStrictEqual([p.alive, p.hp, p.extraLives], [true, 500, 0]);
  assert.ok(!b.activeRelics().includes('plume'), 'la plume utilisée disparaît des reliques affichées');
  assert.ok(b.dungeon.relics.includes('plume'), 'mais compte toujours dans le bilan');
  // Délai écoulé : relique au hasard
  const c = soloBattle('expedition');
  runUntil(c, (x) => x.dungeon.stage === 'relic');
  const choice = c.dungeon.relicChoice;
  for (let i = 0; i < 20 * 31 && c.dungeon.stage === 'relic'; i++) c.tick(0.05);
  assert.strictEqual(c.dungeon.relics.length, 1);
  assert.ok(choice.includes(c.dungeon.relics[0]));
});

test('[SOLO-5] expédition : butin selon les profondeurs nettoyées', () => {
  assert.strictEqual(Rules.expeditionReward(0), null);
  // Courbe qui monte vite au début puis s'aplatit : base × n^0,73 ; coffres à 2, 8, 18, 32, 50… (⌊√(n/2)⌋)
  assert.deepStrictEqual(Rules.EXPEDITION.reward, { xp: 60, gold: 47, power: 0.73 });
  assert.deepStrictEqual(Rules.expeditionReward(1), { floors: 1, xp: 60, gold: 47, chests: 0 });
  assert.deepStrictEqual(Rules.expeditionReward(2), { floors: 2, xp: 100, gold: 78, chests: 1 });
  assert.deepStrictEqual(Rules.expeditionReward(10), { floors: 10, xp: 322, gold: 252, chests: 2 });
  assert.deepStrictEqual(Rules.expeditionReward(50), { floors: 50, xp: 1043, gold: 817, chests: 5 });
  assert.deepStrictEqual([8, 18, 32, 72].map((n) => Rules.expeditionReward(n).chests), [2, 3, 4, 6]);
  // Chaque profondeur rapporte moins que la précédente
  for (let n = 2; n <= 100; n++) {
    const gain = Rules.expeditionReward(n).xp - Rules.expeditionReward(n - 1).xp;
    const before = n > 2 ? Rules.expeditionReward(n - 1).xp - Rules.expeditionReward(n - 2).xp : Infinity;
    assert.ok(gain > 0 && gain <= before + 1, `profondeur ${n}`);
  }
  const b = soloBattle('expedition');
  let res = null;
  b.on('coopEnd', (r) => { res = r; });
  runUntil(b, (x) => x.dungeon.room === 2 && x.dungeon.stage === 'fight');
  b.kill(b.monsters[0], b.players[0]);
  b.tick(0.05);
  assert.deepStrictEqual([res.solo, res.victory, res.room, res.depth], ['expedition', false, 2, 1]);
  assert.deepStrictEqual(res.reward, Rules.expeditionReward(1));
  // Record : la fusion d'un fantôme garde le maximum
  assert.ok(Rules.MAX_COUNTERS.includes('expeditionBest'));
});

test('[SOLO-6] défi des boss : boss à ta mesure, renforcé selon la difficulté, butin si victoire', () => {
  assert.deepStrictEqual(Object.keys(Rules.BOSS_CHALLENGE), ['normal', 'heroique', 'legendaire', 'fabuleux', 'mythique', 'divin']);
  const st = Rules.bossStats(1, 'troll', 10);
  const normal = soloBattle('boss', { level: 10 }, { boss: 'troll', difficulty: 'normal', level: 10 });
  assert.deepStrictEqual(Rules.BOSS_SOLO_SCALE, {
    troll: { hp: 1.1, damage: 2.1 }, dragon: { hp: 1.1, damage: 2.4 }, sorcier: { hp: 0.6, damage: 1.1 },
    mimic: { hp: 0.55, damage: 1.45 }, liche: { hp: 0.55, damage: 1.4 }, maexxna: { hp: 0.6, damage: 1.3 },
    ether: { hp: 0.6, damage: 1.3 }, lilith: { hp: 1.1, damage: 1.3 }, daedra: { hp: 0.6, damage: 1.2 },
  });
  assert.deepStrictEqual(['normal', 'heroique', 'legendaire'].map((d) => [Rules.BOSS_CHALLENGE[d].hp, Rules.BOSS_CHALLENGE[d].damage]), [[0.7, 0.7], [1.4, 1.25], [2.4, 1.6]]);
  assert.strictEqual(normal.boss.maxHp, Math.round(st.maxHp * 1.1 * 0.7));
  assert.strictEqual(normal.boss.damage, Math.round(st.damage * 2.1 * 0.7 * 10) / 10);
  const leg = soloBattle('boss', { level: 10 }, { boss: 'troll', difficulty: 'legendaire', level: 10 });
  assert.strictEqual(leg.boss.maxHp, Math.round(st.maxHp * 1.1 * 2.4));
  const sorc = soloBattle('boss', {}, { boss: 'sorcier', difficulty: 'heroique' });
  assert.strictEqual(sorc.boss.maxHp, Math.round(Rules.bossStats(1, 'sorcier', 1).maxHp * 0.6 * 1.4));
  // Ajustement par classe (le joueur seul face au boss) : les classes fragiles à distance sont renforcées
  assert.deepStrictEqual([soloBattle('boss', { cls: 'archer' }).players[0].maxHp, soloBattle('boss', { cls: 'archer' }).players[0].damage], [2000, 150]);
  assert.strictEqual(soloBattle('boss', { cls: 'guerrier' }).players[0].maxHp, 1000);
  const priest = soloBattle('boss', { cls: 'pretre' }).players[0];
  assert.ok(Math.abs(priest.regen - Rules.CLASS_INFO.pretre.combat.regen * 0.4) < 1e-12, 'régénération du Prêtre réduite');
  let res = null;
  leg.on('coopEnd', (r) => { res = r; });
  leg.kill(leg.players[0], leg.boss);
  leg.tick(0.05);
  assert.deepStrictEqual([res.solo, res.victory, res.difficulty, res.boss.id], ['boss', true, 'legendaire', 'troll']);
  assert.deepStrictEqual(res.reward, { xp: 750, gold: 675, chests: 3 });
  // Butin divisé par 2 (et davantage pour les difficultés ultimes) : les joueurs montaient trop vite
  assert.deepStrictEqual(Rules.BOSS_CHALLENGE_ORDER.map((d) => Rules.BOSS_CHALLENGE[d].reward), [
    { xp: 225, gold: 185, chests: 1 }, { xp: 450, gold: 375, chests: 2 }, { xp: 750, gold: 675, chests: 3 },
    { xp: 1300, gold: 1500, chests: 4 }, { xp: 2000, gold: 2800, chests: 6 }, { xp: 3000, gold: 5500, chests: 9 }]);
  normal.on('coopEnd', (r) => { res = r; });
  normal.kill(normal.boss, normal.players[0]);
  normal.tick(0.05);
  assert.deepStrictEqual([res.victory, res.reward], [false, null]);
});

test('[SOLO-9] clés de boss : une au départ, sans limite, trouvées dans les reliques, 1 par défi', () => {
  const c = game.newCharacter();
  assert.strictEqual(c.bossKeys, 1, 'une clé offerte au départ');
  const old = game.newCharacter();
  delete old.bossKeys;
  game.upgrade(old);
  assert.strictEqual(old.bossKeys, 1, 'anciennes sauvegardes : une clé offerte');
  game.spendKey(c);
  assert.strictEqual(c.bossKeys, 0);
  assert.throws(() => game.spendKey(c), /Il te faut une Clé de boss/);
  game.addKeys(c, 250);
  assert.strictEqual(c.bossKeys, 250, 'pas de maximum');
  assert.deepStrictEqual(game.adminGive(c, { keys: 3 }).keys, 3);
  assert.strictEqual(c.bossKeys, 253);
  // La Clé de boss n'est jamais tirée comme une relique ordinaire, seulement à SOLO.keyChance
  assert.strictEqual(Rules.SOLO.keyChance, 0.1, '10 % par choix de reliques');
  assert.ok(Rules.RELICS.cle_boss.rare);
  const real = Math.random;
  try {
    Math.random = () => 0; // tirage forcé : la clé est proposée
    const b = soloBattle('expedition');
    runUntil(b, (x) => x.dungeon.stage === 'relic');
    assert.ok(b.dungeon.relicChoice.includes('cle_boss'));
    assert.strictEqual(new Set(b.dungeon.relicChoice).size, 3);
    assert.strictEqual(b.chooseRelic('cle_boss'), 'cle_boss');
    assert.strictEqual(b.frame().solo.keys, 1);
    let res = null;
    b.on('coopEnd', (r) => { res = r; });
    b.abandon();
    assert.strictEqual(res.keys, 1, 'gardée à la fin de l\'expédition');
    Math.random = () => 0.99; // au-dessus de keyChance : pas de clé
    const n = soloBattle('expedition');
    runUntil(n, (x) => x.dungeon.stage === 'relic');
    assert.ok(!n.dungeon.relicChoice.includes('cle_boss'));
    // Répétition (entraînement) : jamais de clé
    Math.random = () => 0;
    const t = new Battle({ solo: { kind: 'expedition', level: 1, training: true } });
    t.openQueue(60, 'dungeon', 'troll');
    clearTimeout(t.queueTimer);
    t.join({ key: 'u1', userId: 1, name: 'Solo', level: 1, cls: 'mage', look: {}, stats: base({ maxHp: 1000, speed: 100 }) });
    t.start(null, null);
    t.stopLoop();
    runUntil(t, (x) => x.dungeon.stage === 'relic');
    assert.ok(!t.dungeon.relicChoice.includes('cle_boss'));
  } finally {
    Math.random = real;
  }
});

test('[SOLO-8] défi du Magicien : un Prêtre seul ne se purifie pas lui-même (en groupe, si)', () => {
  const B = Rules.BOSSES.sorcier;
  const curseOn = (b) => {
    const p = b.players.find((x) => x.cls === 'pretre');
    b.addBuff(p, 'curse', 8, { curse: true, dot: B.curse.dps, tick: b.time });
    return p;
  };
  // Seul (Défi des boss) : la malédiction reste et fait mal
  const solo = soloBattle('boss', { cls: 'pretre', stats: base({ maxHp: 1000 }) }, { boss: 'sorcier' });
  const p = curseOn(solo);
  const hp = p.hp;
  solo.updateCurses(B);
  assert.ok(p.buffs.some((x) => x.curse), 'pas de purification');
  assert.ok(p.hp < hp, 'la malédiction le blesse');
  // En groupe (Combat de Boss du stream) : le Prêtre se purifie toujours
  const group = new Battle();
  group.openQueue(60, 'boss', 'sorcier');
  clearTimeout(group.queueTimer);
  group.join({ key: 'u1', userId: 1, name: 'P', level: 1, cls: 'pretre', look: {}, stats: base({ maxHp: 1000 }) });
  group.join({ key: 'u2', userId: 2, name: 'G', level: 1, cls: 'guerrier', look: {}, stats: base({ maxHp: 1000 }) });
  group.start(null, null);
  group.stopLoop();
  const gp = curseOn(group);
  group.updateCurses(B);
  assert.ok(!gp.buffs.some((x) => x.curse), 'purifié');
});

test('[SOLO-10] défis ultimes Fabuleux, Mythique, Divin : boss bien plus coriace, attaques plus fréquentes, rage plus tôt, soins réduits', () => {
  const U = ['fabuleux', 'mythique', 'divin'].map((d) => Rules.BOSS_CHALLENGE[d]);
  assert.ok(U.every((D) => D.ultimate));
  assert.deepStrictEqual(U.map((D) => [D.hp, D.damage, D.special, D.attackSpeed, D.enrageAt, D.healTaken]),
    [[38, 5.5, 1.6, 1.35, 100, 0.45], [65, 8, 1.9, 1.55, 85, 0.25], [82, 9.5, 2, 1.65, 80, 0.2]]);
  assert.ok(Object.values(Rules.BOSS_CHALLENGE).every((D) => !D.reward.keys), 'aucune difficulté ne rend de Clé de boss (pas de farm infini)');
  assert.deepStrictEqual(Rules.BOSS_CHALLENGE_ORDER, ['normal', 'heroique', 'legendaire', 'fabuleux', 'mythique', 'divin']);
  assert.deepStrictEqual(['normal', 'legendaire', 'divin', 'inconnu'].map(Rules.challengeRank), [0, 2, 5, 0]);
  const st = Rules.bossStats(1, 'ether', 20);
  const sc = Rules.BOSS_SOLO_SCALE.ether;
  const leg = soloBattle('boss', { level: 20 }, { boss: 'ether', difficulty: 'legendaire', level: 20 });
  const div = soloBattle('boss', { level: 20 }, { boss: 'ether', difficulty: 'divin', level: 20 });
  const D = Rules.BOSS_CHALLENGE.divin;
  assert.strictEqual(div.boss.maxHp, Math.round(st.maxHp * sc.hp * D.hp));
  assert.ok(Math.abs(div.boss.cooldown - leg.boss.cooldown / D.attackSpeed) < 1e-9, 'coups plus rapides');
  assert.ok(Math.abs(div.boss.slamEvery - leg.boss.slamEvery / D.special) < 1e-9, 'attaques spéciales plus fréquentes');
  assert.strictEqual(div.boss.enrageAt, D.enrageAt);
  assert.strictEqual(div.healTaken, D.healTaken);
  // Soins et vol de vie du héros réduits
  const h = div.players[0];
  h.hp = 100;
  div.heal(h, 100);
  assert.strictEqual(h.hp, 100 + 100 * D.healTaken);
  // Les créatures ne prennent que √(×vie) et (×dégâts)^0,7
  assert.ok(Math.abs(div.boss.addScale.hp / leg.boss.addScale.hp - Math.sqrt(D.hp) / Rules.BOSS_CHALLENGE.legendaire.hp) < 1e-9);
  assert.ok(Math.abs(div.boss.addScale.damage / leg.boss.addScale.damage - D.damage ** 0.7 / Rules.BOSS_CHALLENGE.legendaire.damage) < 1e-9);
});

test('[SOLO-11] défis ultimes réussis : compteurs par palier (chaque palier compte pour ceux du dessous), aucune Clé de boss rendue', () => {
  const { soloRewards } = require('../server/index');
  const c = game.newCharacter();
  game.chooseClass(c, 'mage');
  const user = { id: 'solo-ult', username: 'Ult', role: 'player', character: c };
  const keys = c.bossKeys;
  soloRewards(user, { solo: 'boss', victory: true, difficulty: 'mythique', boss: { id: 'lilith' }, reward: { ...Rules.BOSS_CHALLENGE.mythique.reward }, duration: 60 });
  assert.strictEqual(c.bossKeys, keys, 'pas de clé en récompense');
  const k = c.counters;
  assert.deepStrictEqual([k.heroWins, k.legendWins, k.fabuleuxWins, k.mythiqueWins, k.divinWins || 0], [1, 1, 1, 1, 0]);
  assert.strictEqual(c.history[0].gains.keys, undefined);
  // Défaite : ni clé ni compteur
  soloRewards(user, { solo: 'boss', victory: false, difficulty: 'divin', boss: { id: 'lilith' }, reward: null, duration: 60 });
  assert.strictEqual(c.bossKeys, keys);
  assert.strictEqual(k.divinWins || 0, 0);
  // Succès des paliers ultimes
  assert.ok(['fabuleuxWins', 'mythiqueWins', 'divinWins'].every((m) => Rules.ACHIEVEMENTS.some((a) => a.metric === m)));
});

test('[SOLO-12] coupes du Défi des boss : une par difficulté réussie et par boss, reprises des anciennes sauvegardes', () => {
  const { soloRewards } = require('../server/index');
  const c = game.newCharacter();
  game.chooseClass(c, 'mage');
  const user = { id: 'solo-cups', username: 'Cups', role: 'player', character: c };
  assert.deepStrictEqual(c.bossCups, {});
  const win = (difficulty, id = 'troll') => soloRewards(user, { solo: 'boss', victory: true, difficulty, boss: { id }, reward: { ...Rules.BOSS_CHALLENGE[difficulty].reward }, duration: 60 });
  win('divin');
  win('normal');
  win('divin');
  assert.deepStrictEqual(c.bossCups, { troll: ['normal', 'divin'] }, 'difficultés exactes, triées, sans doublon');
  soloRewards(user, { solo: 'boss', victory: false, difficulty: 'heroique', boss: { id: 'troll' }, reward: null, duration: 60 });
  assert.deepStrictEqual(c.bossCups.troll, ['normal', 'divin'], 'défaite : pas de coupe');
  for (const d of Rules.BOSS_CHALLENGE_ORDER) win(d);
  assert.deepStrictEqual(c.bossCups.troll, Rules.BOSS_CHALLENGE_ORDER, 'les 6 coupes : case en or');
  // Ancienne sauvegarde : coupes tirées de l'historique (difficulté exacte) et des compteurs
  const old = game.newCharacter();
  delete old.bossCups;
  old.history = [{ at: 1, mode: 'challenge', outcome: 'win', details: { boss: 'liche', difficulty: 'mythique' } },
    { at: 2, mode: 'challenge', outcome: 'loss', details: { boss: 'liche', difficulty: 'divin' } }];
  Object.assign(old.counters, { soloDragon: 3, heroDragon: 2, legendDragon: 1, fabuleuxWins: 1, soloMimic: 2, heroMimic: 2, legendMimic: 0 });
  game.upgrade(old);
  assert.deepStrictEqual(old.bossCups, { liche: ['mythique'], dragon: ['normal', 'heroique'], mimic: ['heroique'] });
  const old2 = game.newCharacter();
  delete old2.bossCups;
  Object.assign(old2.counters, { soloSorcier: 1, heroSorcier: 1, legendSorcier: 1, fabuleuxWins: 0 });
  game.upgrade(old2);
  assert.deepStrictEqual(old2.bossCups, { sorcier: ['legendaire'] }, 'aucun défi ultime réussi : c\'était du Légendaire');
});

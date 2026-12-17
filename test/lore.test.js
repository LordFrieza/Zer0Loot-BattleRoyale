/*
 * Lore de la fin (GROKK.EXE) : corruption, répliques, énigme de l'Archiviste (étapes chiffrées, réponses, conditions de
 * combat et de Survivor, dates, antidote), fin du monde et messages du tchat.
 * Les vraies réponses ne sont jamais dans les tests (le dépôt est public) : on construit un jeu d'étapes de test.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { Rules, game, db, Battle, base } = require('./helpers');
const lore = require('../server/lore');

const KDF = { N: 1024, r: 8, p: 1 }; // (rapide pour les tests)
const ANSWERS = ['OUVRE', 'UN', 'DEUX', 'TROIS', 'QUATRE', 'CINQ', 'SIX', 'SEPT', 'NEUF', 'ANTIDOTE'];
function steps() {
  const S = [null];
  for (let s = 1; s <= 11; s++) S.push({ title: `Étape ${s}`, text: `texte ${s}` });
  S[3].show = { tab: 'peche', kind: 'bottle', title: 'Bouteille', body: 'indice' };
  S[6].gate = 'survivor';
  S[6].hidden = 'parchemin';
  S[8].gate = 'fight';
  S[8].ask = false;
  return S;
}
let testData = null;
async function useTestData() {
  if (!testData) testData = await lore.build(steps(), ANSWERS, KDF);
  lore.useData(testData);
  db.state.lore = { noLocks: true };
  lore.tries.clear();
}
let seq = 0;
function player() {
  seq += 1;
  const u = { id: 'lo' + seq, username: 'Enquêteur' + seq, role: 'player', character: game.newCharacter() };
  game.acceptCharter(u.character);
  db.state.users[u.id] = u;
  return u;
}
async function reach(u, step) {
  for (let s = u.character.lore.step; s < step; s++) {
    if (s === lore.FIGHT_STEP) { lore.fightGate(u, 10); continue; }
    lore.tries.clear();
    const r = await lore.attempt(u, ANSWERS[s <= lore.FIGHT_STEP ? s : s - 1]);
    assert.ok(r.ok, `étape ${s + 1}`);
  }
}

test('[LORE-1] corruption : monte du 17 au 31 décembre, s\'effondre si GROKK.EXE est tombé', () => {
  const W = Rules.loreWindow();
  assert.deepStrictEqual(Rules.parisParts(W.start), { y: 2026, m: 12, d: 17, h: 0, min: 0, dow: 4 });
  assert.strictEqual(Rules.parisParts(W.end).d, 31);
  assert.strictEqual(Rules.parisParts(W.end).h, 23);
  const before = Rules.loreCorruption(W.start - 86400000);
  const mid = Rules.loreCorruption((W.start + W.end) / 2);
  const end = Rules.loreCorruption(W.end + 1000);
  assert.strictEqual(before, Rules.LORE.minCorruption);
  assert.ok(mid > before && mid < 1);
  assert.strictEqual(end, 1);
  assert.ok(Rules.loreCorruption(W.end, { defeated: true }) < 0.4, 'tombé : la corruption s\'effondre');
  // fin déplacée par l'admin
  assert.strictEqual(Rules.loreCorruption(W.start + 1000, { endAt: W.start + 1000 }), 1);
});

test('[LORE-2] texte glitché et répliques de GROKK.EXE', () => {
  assert.strictEqual(Rules.glitchText('MOI TOUT DETRUIRE', 0), 'MOI TOUT DETRUIRE');
  const g = Rules.glitchText('ABCDEF', 1, () => 0.1);
  assert.notStrictEqual(g, 'ABCDEF');
  assert.strictEqual(Rules.glitchText('A B', 1, () => 0.99).split(' ').length, 2, 'les espaces restent');
  for (const k of ['start', 'fight', 'low', 'win', 'lose', 'down', 'cipher']) assert.ok(Rules.LORE.taunts[k].includes(Rules.loreTaunt(k)));
  assert.ok(Rules.LORE.taunts.start.some((t) => /31 DÉCEMBRE/.test(t)));
  assert.ok(Rules.LORE.taunts.cipher.every((t) => t.includes(Rules.LORE.cipher)));
  const line = Rules.loreChatLine(1, 0.5, 9);
  assert.ok(!line.includes('{') && line.includes('9'));
});

test('[LORE-3] énigme : une bonne réponse déchiffre l\'étape suivante, une mauvaise est refusée', async () => {
  await useTestData();
  const u = player();
  assert.strictEqual(lore.mine(u).wait, 'open');
  const bad = await lore.attempt(u, 'NIMPORTEQUOI');
  assert.ok(!bad.ok && bad.msg);
  assert.strictEqual(u.character.lore.step, 0);
  const r = await lore.attempt(u, '  ouvré ! '); // accents, minuscules, espaces et ponctuation ignorés
  assert.ok(r.ok);
  assert.strictEqual(r.step, 1);
  const me = lore.mine(u);
  assert.deepStrictEqual(me.fragments.map((f) => f.title), ['Étape 1']);
  assert.strictEqual(me.wait, 'answer');
  assert.ok(db.state.lore.keys[1], 'clé gardée par le serveur pour réafficher le journal');
  assert.strictEqual(u.character.counters.loreFragments, 1);
  await reach(u, 3);
  assert.deepStrictEqual(lore.mine(u).show, { tab: 'peche', kind: 'bottle', title: 'Bouteille', body: 'indice' });
  assert.strictEqual(lore.normalize('Ça a l’air réglé-là'), 'CAALAIRREGLELA');
  // Le texte d'une étape n'est lisible qu'avec la bonne clé
  assert.strictEqual(lore.decrypt(testData.steps[5], await lore.deriveKey('FAUX', 5, KDF)), null);
});

test('[LORE-4] étape du combat : frapper GROKK.EXE ouvre le cœur de la bête (ou son cadavre s\'il est déjà tombé)', async () => {
  await useTestData();
  const u = player();
  await reach(u, 8);
  const wait = await lore.attempt(u, 'NEUF');
  assert.ok(!wait.ok && wait.wait === 'fight');
  assert.strictEqual(lore.mine(u).wait, 'fight');
  assert.strictEqual(lore.fightGate(u, 0), null, 'sans dégâts, rien');
  assert.strictEqual(lore.fightGate(u, 120).step, 9);
  assert.strictEqual(lore.mine(u).fragments[8].title, 'Étape 9');
  // Déjà tombé : l'étape 8 atteinte ouvre tout de suite l'étape 9
  const v = player();
  await reach(v, 8);
  db.state.worldBoss = { maxHp: 10, dealt: 10, participants: {}, battles: 1, defeatedAt: Date.now() };
  assert.strictEqual(lore.autoGates(v).step, 9);
  db.state.worldBoss = null;
});

test('[LORE-5] étape du Survivor : le parchemin n\'apparaît qu\'après la vague et le lieu-dit demandés', async () => {
  await useTestData();
  const u = player();
  await reach(u, 6);
  assert.strictEqual(lore.mine(u).fragments[5].hidden, null);
  assert.strictEqual(lore.survivorGate(u, { wave: 30, zones: ['village', 'foret'] }), false, 'sans les Ruines');
  assert.strictEqual(lore.survivorGate(u, { wave: Rules.LORE.survivor.wave - 1, zones: ['ruines'] }), false, 'trop tôt');
  assert.strictEqual(lore.survivorGate(u, { wave: Rules.LORE.survivor.wave, zones: ['village', 'ruines'] }), true);
  assert.strictEqual(lore.mine(u).fragments[5].hidden, 'parchemin');
  // La partie de Survivor note les lieux-dits traversés
  const { SurvivorRun } = require('../server/survivor');
  if (SurvivorRun) {
    const run = new SurvivorRun({ seed: 1 });
    assert.ok(run.finish().zones.includes('village'));
  }
});

test('[LORE-6] étapes datées : le fragment reste scellé avant sa date, le terminal refuse les réponses', async () => {
  await useTestData();
  db.state.lore.noLocks = false;
  const u = player();
  await reach(u, 4);
  const step5 = Rules.parisToTs(...Rules.LORE.unlock[5]);
  lore.tries.clear();
  const r = await lore.attempt(u, ANSWERS[4], step5 - 60000); // la bonne réponse est acceptée…
  assert.ok(r.ok);
  const f = lore.mine(u, step5 - 1000).fragments[4];
  assert.ok(f.locked && f.openAt === step5, '… mais le fragment est scellé');
  assert.strictEqual(lore.mine(u, step5 - 1000).show, null);
  const early = await lore.attempt(u, ANSWERS[5], step5 - 500);
  assert.ok(!early.ok);
  assert.strictEqual(u.character.lore.step, 5);
  assert.strictEqual(lore.mine(u, step5 + 1000).fragments[4].title, 'Étape 5');
});

test('[LORE-7] terminal : 8 essais par minute au plus', async () => {
  await useTestData();
  const u = player();
  for (let i = 0; i < Rules.LORE.tries.max; i++) await lore.attempt(u, 'FAUX' + i, 1000 + i);
  await assert.rejects(lore.attempt(u, 'OUVRE', 2000), /surchauffe/);
  assert.ok((await lore.attempt(u, 'OUVRE', 1000 + 61000)).ok, 'une minute plus tard, ça repart');
  // Charte obligatoire
  const v = { id: 'lonocharte', username: 'X', role: 'player', character: game.newCharacter() };
  await assert.rejects(lore.attempt(v, 'OUVRE'));
});

test('[LORE-8] antidote : énigme résolue, succès « Antivirus », +15 % de dégâts contre le World Boss', async () => {
  await useTestData();
  const u = player();
  await reach(u, 10);
  lore.tries.clear();
  const r = await lore.attempt(u, 'injecter antidote');
  assert.ok(r.ok && r.solved && r.step === 11);
  assert.ok(u.character.lore.solvedAt);
  assert.strictEqual(u.character.counters.loreSolved, 1);
  assert.ok(Rules.ACHIEVEMENTS.find((a) => a.id === 'antidote' && a.metric === 'loreSolved' && a.name === 'Antivirus'));
  assert.ok(lore.publicView().solvers >= 1);
  assert.ok(lore.mine(u).antidote);
  assert.ok(!(await lore.attempt(u, 'ANTIDOTE')).ok, 'plus rien à déchiffrer');
  // Combat : le même coup fait 15 % de plus avec l'antidote
  const hitWith = (antidote) => {
    const b = new Battle();
    b.openQueue(60, 'worldboss');
    clearTimeout(b.queueTimer);
    b.join({ key: 'bot1', name: 'H', bot: true, cls: 'guerrier', level: 10, look: {}, antidote, stats: base({ maxHp: 1e9, damage: 1000 }) });
    b.world = { hp: 1e8, maxHp: 1e8 };
    b.start();
    b.stopLoop();
    b.boss.reduction = 0;
    b.hit(b.players[0], b.boss, 1000);
    return 1e8 - b.boss.hp;
  };
  assert.strictEqual(hitWith(true), Math.round(hitWith(false) * Rules.LORE.antidote.damage));
});

test('[LORE-9] fin du monde : à la date de fin, déclenchée ou annulée par l\'admin ; générique', () => {
  db.state.lore = {};
  const end = lore.endAt();
  assert.strictEqual(end, Rules.loreWindow().end);
  assert.strictEqual(lore.finaleActive(end - 1000), false);
  assert.strictEqual(lore.finaleActive(end + 1000), true);
  lore.configure({ finale: 'off' });
  assert.strictEqual(lore.finaleActive(end + 1000), false);
  lore.configure({ finale: 'on' });
  assert.strictEqual(lore.finaleActive(0), true);
  lore.configure({ finale: 'auto', endAt: Date.UTC(2026, 11, 30) });
  assert.strictEqual(lore.endAt(), Date.UTC(2026, 11, 30));
  assert.throws(() => lore.configure({ finale: 'boom' }));
  assert.throws(() => lore.configure({ endAt: 12 }));
  lore.configure({ endAt: null });
  const cr = lore.credits();
  assert.ok(cr.players >= 0 && 'grokk' in cr && Array.isArray(cr.names));
  assert.ok(Array.isArray(lore.adminView().perStep) && lore.adminView().perStep.length === 12);
});

test('[LORE-10] tchat : GROKK.EXE y laisse des messages corrompus, de plus en plus souvent ; plus rien à la fin', () => {
  db.state.lore = {};
  const W = Rules.loreWindow();
  const t0 = W.start + 3600000;
  assert.strictEqual(lore.chatTick(t0), null, 'pas de message au démarrage');
  assert.strictEqual(lore.chatTick(t0 + 1000), null, 'pas avant l\'heure');
  const next = db.state.lore.chat.at;
  assert.ok(next - t0 >= Rules.LORE.chatEvery[0] * 60000 * 0.5);
  const line = lore.chatTick(next + 1);
  assert.ok(typeof line === 'string' && line.length > 3);
  assert.strictEqual(lore.chatTick(next + 2, false), null, 'hors saison : rien');
  lore.configure({ finale: 'on' });
  assert.strictEqual(lore.chatTick(next + 10e9), null, 'fin du monde : silence');
  lore.configure({ finale: 'auto' });
  // ÉCOUTE : les derniers cris sont gardés
  for (let i = 0; i < 12; i++) lore.shout('cri ' + i);
  assert.strictEqual(lore.state().shouts.length, Rules.LORE.shoutsKept);
  assert.strictEqual(lore.state().shouts.at(-1).text, 'cri 11');
});

test('[LORE-11] combat : GROKK.EXE parle au lancement puis régulièrement ; dernier mot à la fin', () => {
  const b = new Battle();
  b.openQueue(60, 'worldboss');
  clearTimeout(b.queueTimer);
  b.join({ key: 'bot1', name: 'H', bot: true, cls: 'guerrier', level: 10, look: {}, stats: base({ maxHp: 1e12, damage: 1 }) });
  b.world = { hp: 1e9, maxHp: 1e9 };
  b.start();
  b.stopLoop();
  assert.ok(Rules.LORE.taunts.start.includes(b.worldTaunt));
  const said = [];
  b.on('taunt', (t) => said.push(t));
  let end = null;
  b.on('worldBossEnd', (r) => { end = r; });
  while (b.phase === 'battle') b.tick(0.05);
  assert.strictEqual(said[0], b.worldTaunt, 'la première réplique est celle annoncée au lancement');
  assert.ok(said.length >= 3, 'puis toutes les 20 à 32 s');
  assert.ok(end && Rules.LORE.taunts.lose.includes(end.taunt));
});

test('[LORE-12] profils : champ lore ajouté aux anciennes sauvegardes, fusion d\'un fantôme', () => {
  const c = game.newCharacter();
  delete c.lore;
  game.upgrade(c);
  assert.deepStrictEqual(c.lore, { step: 0, solvedAt: null, survivorOk: false });
  c.lore.step = 'x';
  game.upgrade(c);
  assert.strictEqual(c.lore.step, 0);
  assert.ok(Rules.COUNTERS.includes('loreFragments') && Rules.MAX_COUNTERS.includes('loreSolved'));
});

test('[LORE-13] fichier de l\'énigme : 11 étapes chiffrées, aucune lisible sans sa réponse', async () => {
  const file = path.join(__dirname, '..', 'server', 'lore-data.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(data.steps.length, 12);
  assert.ok(data.kdf.N >= 16384, 'dérivation de clé coûteuse (force brute)');
  for (let s = 1; s <= 11; s++) assert.ok(data.steps[s].iv && data.steps[s].tag && data.steps[s].data);
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!/Archiviste|GROKK|indice/i.test(raw), 'aucun texte en clair');
});

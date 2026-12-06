/*
 * Looteur-Party : mode de mini-jeux (server/party.js) où les stats ne comptent pas — file, entrées, mécaniques des
 * 10 mini-jeux, classement, médailles de coopération, récompenses et compteurs.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game, db, Battle, base } = require('./helpers');
const party = require('../server/party');
const { Bets } = require('../server/bets');

const P = Rules.PARTY;
// Joueurs « humains » (pilotés par input) ou bots (IA)
const humans = (n) => Array.from({ length: n }, (_, i) => ({ key: `u${i}`, userId: `id${i}`, name: `Joueur${i}` }));
const bots = (n) => Array.from({ length: n }, (_, i) => ({ key: `bot${i}`, bot: true, name: `Bot${i}` }));
function start(id, players) {
  const S = party.create(id, players);
  S.intro = 0;
  return S;
}
const run = (S, sec, dt = 0.05) => { for (let i = 0; i < sec / dt && !S.done; i++) party.tick(S, dt); };

test('[PARTY-1, PARTY-13] Looteur-Party : 10 mini-jeux de 2 min au plus (Runes de Simon : 5 min), tiré au hasard à l\'ouverture (ou choisi), affiché dans la file, paris sur les jeux où l\'on s\'affronte', () => {
  const M = Rules.GAME_MODES.party;
  assert.ok(M.party && !M.coop && M.minPlayers === 2);
  assert.deepStrictEqual(Rules.PARTY_GAMES, ['lasers', 'tri', 'boule', 'cuisine', 'sol', 'patate', 'runes', 'duel', 'sumo', 'chateau']);
  for (const id of Rules.PARTY_GAMES) {
    const G = P.games[id];
    assert.ok(G.label && G.desc && G.controls && G.duration <= (id === 'runes' ? 300 : 120), id);
  }
  assert.deepStrictEqual(Rules.PARTY_GAMES.filter((id) => P.games[id].coop), ['cuisine', 'chateau']);
  const seen = new Set();
  for (let i = 0; i < 80; i++) {
    const b = new Battle();
    b.openQueue(60, 'party');
    clearTimeout(b.queueTimer);
    seen.add(b.publicQueue().party);
  }
  assert.ok(seen.size >= 6 && [...seen].every((g) => P.games[g]), 'tirage au hasard');
  const b = new Battle();
  b.openQueue(60, 'party', 'duel');
  clearTimeout(b.queueTimer);
  assert.strictEqual(b.publicQueue().party, 'duel', 'choisi par l\'admin');
  assert.strictEqual(new Bets(b).open(), true, 'paris ouverts sur un mini-jeu où l\'on s\'affronte (PARTY-13)');
  const bc = new Battle();
  bc.openQueue(60, 'party', 'cuisine');
  clearTimeout(bc.queueTimer);
  assert.strictEqual(new Bets(bc).open(), false, 'fermés sur un mini-jeu en équipe');
  b.join({ key: 'bot1', bot: true, name: 'B', stats: base(), look: {} });
  assert.throws(() => b.start(), /au moins 2/);
});

test('[PARTY-2] les stats ne comptent pas : même vitesse pour tous, la présentation fige le jeu', () => {
  const b = new Battle();
  b.openQueue(60, 'party', 'runes');
  clearTimeout(b.queueTimer);
  b.join({ key: 'u1', userId: 'a', name: 'Lent', stats: base({ speed: 0 }), look: {} });
  b.join({ key: 'u2', userId: 'b', name: 'Rapide', stats: base({ speed: 400, maxHp: 99999, damage: 9999 }), look: {} });
  b.start();
  b.stopLoop();
  const S = b.party;
  assert.ok(S.intro > 0);
  const [p1, p2] = b.players;
  const x0 = [p1.x, p2.x];
  b.partyInput('u1', { mx: 1, my: 0 });
  b.partyInput('u2', { mx: -1, my: 0 });
  for (let i = 0; i < 10; i++) b.tick(0.05);
  assert.deepStrictEqual([p1.x, p2.x], x0, 'rien ne bouge pendant la présentation');
  S.intro = 0;
  for (let i = 0; i < 10; i++) b.tick(0.05);
  const d1 = Math.abs(p1.x - x0[0]);
  const d2 = Math.abs(p2.x - x0[1]);
  assert.ok(Math.abs(d1 - d2) < 1e-6 && Math.abs(d1 - P.speed * 0.5) < 1, `${d1} / ${d2}`);
  assert.strictEqual(b.frame().party.game, 'runes');
});

test('[PARTY-3] entrées : direction bornée, appuis comptés une fois, bots non pilotables', () => {
  const S = party.create('duel', [...humans(1), ...bots(1)]);
  assert.strictEqual(party.input(S, 'u0', { mx: 5, my: -9, a: 3 }), true);
  const p = S.players[0];
  assert.deepStrictEqual([p.inp.mx, p.inp.my, p.inp.a], [1, -1, 3]);
  party.input(S, 'u0', { a: 1 });
  assert.strictEqual(p.inp.a, 3, 'le compteur ne redescend pas');
  party.input(S, 'u0', { a: 500 });
  assert.strictEqual(p.inp.a, 3, 'pas de saut énorme');
  assert.strictEqual(party.input(S, 'bot0', { mx: 1 }), false);
  assert.strictEqual(party.input(S, 'inconnu', { mx: 1 }), false);
  // appuis pendant la présentation : ignorés
  party.tick(S, 0.05);
  assert.strictEqual(p.seenA, 3);
});

test('[PARTY-4] chaque mini-jeu se joue jusqu\'au bout avec des bots et donne un classement', () => {
  for (const id of Rules.PARTY_GAMES) {
    const S = start(id, bots(4));
    run(S, 130);
    assert.ok(S.done, id);
    const r = party.result(S);
    assert.strictEqual(r.ranking.length, 4, id);
    assert.ok(r.ranking.every((x, i) => x.rank >= 1 && (i === 0 || x.rank >= r.ranking[i - 1].rank)), id);
    assert.ok(JSON.stringify(party.view(S)).length < 6000, `${id} : vue légère`);
    if (P.games[id].coop) assert.ok(['or', 'argent', 'bronze', 'aucune'].includes(r.coop.medal), id);
  }
});

test('[PARTY-5] Laser mortel, Sol fragile, Sumo : élimination, le dernier debout gagne', () => {
  // Laser : touché hors de l'ouverture = éliminé, dans l'ouverture = sauf
  let S = start('lasers', humans(3));
  const [a, b, c] = S.players;
  Object.assign(a, { x: 600, y: 300 }); Object.assign(b, { x: 600, y: 500 }); Object.assign(c, { x: 1100, y: 600 });
  S.d.next = 99;
  S.d.beams = [{ id: 1, axis: 'v', pos: 600, dir: 1, warn: 0, g0: 450, g1: 560 }];
  party.tick(S, 0.01);
  assert.deepStrictEqual([a.alive, b.alive, c.alive], [false, true, true]);
  // Sol fragile : une dalle usée s'effondre sous les pieds
  S = start('sol', humans(2));
  const G = P.games.sol;
  const [p] = S.players;
  Object.assign(p, { x: G.x0 + G.tile * 0.5, y: G.y0 + G.tile * 0.5 });
  S.d.next = 99;
  run(S, G.wear + 0.6);
  assert.strictEqual(p.alive, false, 'resté sur place : tombé');
  assert.ok(S.done, 'il ne reste qu\'un joueur (ou personne)');
  const top = party.result(S).ranking[0];
  assert.ok(S.players.find((x) => x.key === top.key).alive || S.players.every((x) => !x.alive), 'le dernier debout en tête');
  // Sumo : hors du ring = éliminé
  S = start('sumo', humans(2));
  Object.assign(S.players[0], { x: 640 + P.games.sumo.ring.r0 + 30, y: 400 });
  party.tick(S, 0.05);
  assert.strictEqual(S.players[0].alive, false);
  assert.ok(S.done);
});

test('[PARTY-6] Tapis trieur, Dégaine !, Runes de Simon : points, tir trop tôt, vies', () => {
  // Tapis : bon bac +1 (série : bonus), mauvais −1
  let S = start('tri', humans(1));
  const p = S.players[0];
  p.belt = [{ id: 1, kind: 'A', icon: '🗡️', pos: 0.9 }, { id: 2, kind: 'B', icon: '🧪', pos: 0.7 }];
  S.d.next = 99;
  party.input(S, 'u0', { mx: -1 }); party.tick(S, 0.01);
  party.input(S, 'u0', { mx: 0 }); party.tick(S, 0.01);
  party.input(S, 'u0', { mx: -1 }); party.tick(S, 0.01);
  assert.deepStrictEqual([p.score, p.belt.length], [0, 0], '+1 puis −1');
  // Dégaine : une touche pendant l'attente = trop tôt ; au « FEU ! », seule la touche demandée compte ; dernière manche ×2
  const keyMsg = (k, a) => (k === 'tir' ? { a } : { mx: k === 'droite' ? 1 : k === 'gauche' ? -1 : 0, my: k === 'bas' ? 1 : k === 'haut' ? -1 : 0, a: a - 1 });
  S = start('duel', humans(3));
  run(S, 1.3);
  assert.strictEqual(S.d.stage, 'wait');
  assert.ok(S.d.fakes.every((f) => P.games.duel.fakes.includes(f.word)));
  party.input(S, 'u0', { a: 1 }); party.tick(S, 0.05);
  assert.ok(S.players[0].early);
  S.d.stageT = S.d.fireAt; party.tick(S, 0.05);
  assert.strictEqual(S.d.stage, 'fire');
  const want = S.d.want;
  const wrongKey = ['haut', 'bas', 'gauche', 'droite', 'tir'].find((k) => k !== want);
  party.input(S, 'u0', keyMsg(want, 2)); party.input(S, 'u2', keyMsg(wrongKey, 1)); party.tick(S, 0.05);
  assert.ok(S.players[2].wrong, 'mauvaise touche : manche perdue');
  party.input(S, 'u1', keyMsg(want, 1)); party.input(S, 'u2', keyMsg(want, 2)); party.tick(S, 0.05);
  assert.deepStrictEqual([S.players[0].score, S.players[1].score, S.players[2].score, S.d.winner], [0, 1, 0, 'u1']);
  S.d.round = P.games.duel.rounds; S.d.stage = 'fire'; S.d.stageT = 0; S.d.winner = null; S.d.want = 'tir';
  for (const x of S.players) { x.react = null; x.early = false; x.wrong = false; }
  party.input(S, 'u0', { mx: 0, my: 0, a: 9 }); party.tick(S, 0.05);
  assert.strictEqual(S.players[0].score, 2, 'manche décisive : 2 points');
  // Runes : hors de la bonne rune à la fin du temps = une vie en moins, trois erreurs = éliminé
  S = start('runes', humans(2));
  S.d.stage = 'play'; S.d.stageT = 0; S.d.step = 0; S.d.order = S.d.seq.map((_, i) => i);
  const pad = P.games.runes.pads.find((x) => x.id === S.d.seq[0]);
  Object.assign(S.players[0], { x: pad.x, y: pad.y });
  Object.assign(S.players[1], { x: 640, y: 120 });
  S.d.stageT = 99; party.tick(S, 0.01);
  assert.deepStrictEqual([S.players[0].lives, S.players[1].lives], [3, 2]);
  S.players[1].lives = 1; S.d.stage = 'play'; S.d.stageT = 99; S.d.step = 0;
  party.tick(S, 0.01);
  assert.strictEqual(S.players[1].alive, false);
});

test('[PARTY-7] Boule à piques et Patate chaude : écrasés, bombe qui passe au contact et explose', () => {
  let S = start('boule', humans(3));
  const ball = S.players.find((x) => x.isBall);
  const runner = S.players.find((x) => !x.isBall);
  Object.assign(runner, { x: ball.x + 20, y: ball.y });
  party.tick(S, 0.05);
  assert.strictEqual(runner.alive, false);
  assert.strictEqual(ball.score, 12);
  // Patate : passe au contact, explosion = éliminé
  S = start('patate', humans(3));
  const [a, b, c] = S.players;
  patGive(S, a);
  Object.assign(a, { x: 300, y: 300 }); Object.assign(b, { x: 310, y: 300 }); Object.assign(c, { x: 900, y: 500 });
  party.tick(S, 0.05);
  assert.strictEqual(S.d.holder, 'u1');
  S.d.fuse = 0.01; S.d.lastAt = -9;
  Object.assign(b, { x: 600, y: 600 });
  party.tick(S, 0.05);
  assert.strictEqual(b.alive, false);
  assert.strictEqual(S.d.holder, null);
});
function patGive(S, p) { party.GAMES.patate.give(S, p); S.d.lastAt = -9; }

test('[PARTY-6] Tapis trieur : cadeaux contre monstres, monstres cachés dans les 30 dernières secondes, tapis rapide', () => {
  const G = P.games.tri;
  assert.ok(G.speed[0] >= 0.48 && G.every[0] <= 0.8, 'au moins deux fois plus rapide qu\'au départ du mode');
  const S = start('tri', humans(1));
  const kinds = new Set();
  for (let i = 0; i < 300; i++) { const it = party.GAMES.tri.makeItem(S); kinds.add(it.kind); assert.ok(!it.part, 'pas de monstre caché au début'); if (it.kind === 'B') assert.ok(G.monsters.includes(it.look)); }
  assert.deepStrictEqual([...kinds].sort(), ['A', 'B']);
  S.t = G.duration - G.hiddenLast + 1;
  const late = Array.from({ length: 400 }, () => party.GAMES.tri.makeItem(S));
  const hidden = late.filter((it) => it.part);
  assert.ok(hidden.length > 100 && hidden.every((it) => it.kind === 'B' && G.hidden[it.part]), 'monstres déguisés en cadeaux : bac des monstres');
  assert.strictEqual(party.view(S).hidden, true);
  // un monstre caché bien trié rapporte +1 de bonus
  const p = S.players[0];
  p.belt = [{ id: 1, kind: 'B', look: 2, part: 'queue', pos: 0.9 }];
  S.d.next = 99;
  party.input(S, 'u0', { mx: 1 }); party.tick(S, 0.01);
  assert.strictEqual(p.score, 2);
});

test('[PARTY-7] Patate chaude : tapis roulants, chemins plus rapides, obstacles infranchissables ; boule plus grosse', () => {
  assert.strictEqual(P.games.boule.ballRadius, 53);
  const L = P.games.patate.layout;
  const S = start('patate', humans(2));
  S.d.next = 99;
  const [a, b] = S.players;
  // sur un tapis roulant, on est emporté
  const belt = L.belts[0];
  Object.assign(a, { x: belt.x + 100, y: belt.y + belt.h / 2 }); Object.assign(b, { x: 640, y: 660 });
  party.tick(S, 0.1);
  assert.ok(Math.abs(a.x - (belt.x + 100 + belt.dx * belt.v * 0.1)) < 1, 'emporté par le tapis');
  // sur un chemin pavé, on va plus vite
  const path = L.paths[0];
  Object.assign(a, { x: path.x + 20, y: path.y + path.h / 2 });
  party.input(S, 'u0', { mx: 1, my: 0 });
  party.tick(S, 0.1);
  assert.ok(Math.abs(a.x - (path.x + 20 + P.speed * P.games.patate.pathMult * 0.1)) < 1);
  // un obstacle repousse
  const blk = L.blocks[0];
  Object.assign(a, { x: blk.x + blk.w / 2, y: blk.y + 2 });
  party.input(S, 'u0', { mx: 0, my: 0 });
  party.tick(S, 0.05);
  assert.ok(!party.GAMES.patate.blocked(a.x, a.y, P.radius - 1), 'repoussé hors de la caisse');
});

test('[PARTY-6] Runes de Simon : suite de 3 runes dès le départ, montrée plus vite, plus de temps pour courir', () => {
  const G = P.games.runes;
  const S = start('runes', humans(2));
  assert.strictEqual(S.d.seq.length, G.startLength);
  assert.ok(S.d.seq.every((id, i) => i === 0 || id !== S.d.seq[i - 1]), 'jamais deux fois la même d\'affilée');
  assert.ok(party.GAMES.runes.window(S) >= 4.4, 'au moins 4,4 s au départ pour rejoindre une rune');
  S.d.round = 30;
  assert.strictEqual(party.GAMES.runes.window(S), G.window[1]);
  const [on] = party.GAMES.runes.flash(S);
  assert.strictEqual(on, G.flash.min);
  S.d.round = 1;
  assert.strictEqual(party.GAMES.runes.flash(S)[0], G.flash.on);
});

test('[PARTY-6] Runes de Simon : 5 min, et toute la suite change quand elle passe à 6 puis à 11 runes', () => {
  const G = P.games.runes;
  assert.strictEqual(G.duration, 300);
  const S = start('runes', humans(2));
  const R = party.GAMES.runes;
  const lens = [];
  for (let n = S.d.seq.length; n < 12; n++) {
    const before = [...S.d.seq];
    S.events = [];
    R.grow(S);
    const len = S.d.seq.length;
    lens.push(len);
    assert.ok(S.d.seq.every((id, i) => i === 0 || id !== S.d.seq[i - 1]), 'jamais deux fois la même d\'affilée');
    if (len === 6 || len === 11) {
      assert.ok(S.d.fresh && S.events.some((e) => e.t === 'runeNew' && e.len === len), `nouvelle série à ${len}`);
      assert.notDeepStrictEqual(S.d.seq.slice(0, len - 1), before, 'la suite n\'est plus la même');
    } else {
      assert.ok(!S.d.fresh);
      assert.deepStrictEqual(S.d.seq.slice(0, len - 1), before, 'la suite s\'allonge d\'une rune');
    }
  }
  assert.deepStrictEqual(lens, [4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.strictEqual(S.d.series, 3);
  assert.ok(party.view(S).series === 3);
});

test('[PARTY-8] Défense du château : groupes de monstres et hordes toutes les 18 s', () => {
  const C = start('chateau', humans(3));
  run(C, 19);
  assert.ok(C.d.hordes >= 1, 'une horde à 18 s');
  assert.ok(C.d.seq >= 3 + 4 + 3, 'des monstres en nombre');
  assert.strictEqual(P.games.chateau.castleHp, 130);
});

test('[PARTY-8] Cuisine en folie et Défense du château : coopération, médaille de l\'équipe', () => {
  const S = start('cuisine', humans(1));
  const G = P.games.cuisine;
  const L = G.layout;
  const p = S.players[0];
  S.d.orders = [{ id: 99, recipe: 'brochette', until: 999 }];
  S.d.next = 999;
  const act = (pos) => { Object.assign(p, { x: pos.x, y: pos.y + 30 }); party.input(S, 'u0', { a: (p.inp.a || 0) + 1 }); p.actCd = 0; party.tick(S, 0.01); };
  act(L.crates.find((c) => c.id === 'viande'));
  assert.strictEqual(p.hold, 'viande');
  act(L.grills[0]);
  assert.strictEqual(p.hold, null);
  S.d.grills[0].t = G.cook;
  act(L.grills[0]);
  assert.strictEqual(p.hold, 'viande_cuite');
  act(L.plates[0]);
  act(L.crates.find((c) => c.id === 'tomate'));
  act(L.plates[0]);
  act(L.plates[0]);
  assert.strictEqual(p.hold, 'plat:brochette');
  act(L.window);
  assert.deepStrictEqual([S.d.served, S.d.score > 0, p.hold], [1, true, null]);
  assert.strictEqual(party.recipeOf(['tomate', 'salade']), 'salade');
  // médailles : plats servis (selon le nombre de joueurs) ou % de vie du château
  assert.strictEqual(Rules.partyMedal('cuisine', 10, 1), 'or');
  assert.strictEqual(Rules.partyMedal('cuisine', 10, 6), 'bronze', 'à 6 il faut servir plus de plats');
  assert.strictEqual(Rules.partyMedal('chateau', 100), 'or');
  assert.strictEqual(Rules.partyMedal('chateau', 0), 'aucune');
  // Château : un monstre qui atteint les remparts abîme le château ; un coup le tue
  const C = start('chateau', humans(1));
  C.d.next = 999;
  C.d.mobs = [{ id: 1, kind: 'gobelin', x: P.games.chateau.wall + 1, y: 400, hp: 3, maxHp: 3, speed: 60, hit: 0 }, { id: 2, kind: 'rat', x: 700, y: 400, hp: 1, maxHp: 1, speed: 0, hit: 0 }];
  Object.assign(C.players[0], { x: 690, y: 400 });
  party.input(C, 'u0', { a: 1 });
  party.tick(C, 0.05);
  assert.deepStrictEqual([C.d.hp, C.d.kills], [P.games.chateau.castleHp - P.games.chateau.monsters.gobelin.dmg, 1]);
});

test('[PARTY-9] fin : classement ex aequo, récompenses par place ou médaille, compteurs et historique ; pas de potion', async () => {
  // ex aequo : même place
  const S = start('tri', humans(3));
  S.players[0].score = 5; S.players[1].score = 5; S.players[2].score = 1;
  S.done = true;
  const r = party.result(S);
  assert.deepStrictEqual(r.ranking.map((x) => x.rank), [1, 1, 3]);
  assert.deepStrictEqual(Rules.partyReward(1), P.rewards.places[0]);
  assert.deepStrictEqual(Rules.partyReward(5), P.rewards.others);
  assert.deepStrictEqual(Rules.partyReward(3, 'argent'), P.rewards.coop.argent);
  // écouteur partyEnd d'index.js
  const { battle } = require('../server/index');
  const user = { id: 'pty1', username: 'Fêtarde', role: 'player', character: game.newCharacter() };
  db.state.users.pty1 = user;
  const c = user.character;
  c.consumable = 'potion_vie';
  const gold = c.gold;
  battle.mode = 'party';
  battle.emit('start', [{ userId: 'pty1', consumable: 'potion_vie' }]);
  assert.strictEqual(c.consumable, 'potion_vie', 'la potion reste pour la prochaine partie');
  battle.result = { mode: 'party', game: 'tri', ranking: [{ rank: 1, key: 'upty1', name: 'Fêtarde', score: 9 }, { rank: 2, key: 'bot1', name: 'B', score: 3 }] };
  battle.emit('partyEnd', battle.result, [{ key: 'upty1', userId: 'pty1', name: 'Fêtarde', kills: 0, dealt: 0, taken: 0, alive: true }, { key: 'bot1', bot: true }]);
  assert.strictEqual(c.gold, gold + P.rewards.places[0].gold);
  assert.deepStrictEqual([c.counters.partyGames, c.counters.partyWins], [1, 1]);
  assert.strictEqual(c.record.battles, 1, 'compte dans « Batailles jouées »');
  assert.deepStrictEqual([c.history[0].mode, c.history[0].outcome, c.history[0].details.party], ['party', 'win', 'tri']);
  // succès et chapeau de fête (5 victoires)
  for (const id of ['party1', 'party25', 'partywin1', 'partywin10']) assert.ok(Rules.achievementById(id), id);
  assert.ok(Rules.cosmeticLocked(c, 'chapeau_fete'));
  c.counters.partyWins = 5;
  assert.ok(!Rules.cosmeticLocked(c, 'chapeau_fete'));
  battle.mode = 'br';
  battle.result = null;
  require('../server/index').io.close();
});

test('[PARTY-11] succès par mini-jeu : statistiques de fin de partie, compteurs, records, mini-jeux différents gagnés', () => {
  // au moins deux succès par mini-jeu, et des succès du mode entier
  for (const g of Rules.PARTY_GAMES) assert.ok(Rules.ACHIEVEMENTS.filter((a) => a.party === g).length >= 2, g);
  assert.ok(Rules.ACHIEVEMENTS.filter((a) => a.party === 'party').length >= 5);
  // statistiques remontées par le classement
  let S = start('tri', humans(2));
  S.players[0].score = 12; S.players[0].hiddenOk = 3; S.done = true;
  let r = party.result(S);
  assert.deepStrictEqual(r.ranking.find((x) => x.key === 'u0').stats, { score: 12, hidden: 3 });
  S = start('duel', humans(2));
  run(S, 1.3); S.d.stageT = S.d.fireAt; party.tick(S, 0.05);
  const want = S.d.want;
  party.input(S, 'u1', want === 'tir' ? { a: 1 } : { mx: want === 'droite' ? 1 : want === 'gauche' ? -1 : 0, my: want === 'bas' ? 1 : want === 'haut' ? -1 : 0 });
  party.tick(S, 0.05);
  S.done = true;
  assert.deepStrictEqual(party.result(S).ranking.find((x) => x.key === 'u1').stats, { rounds: 1, fast: 1 });
  S = start('patate', humans(3));
  party.GAMES.patate.give(S, S.players[0]); S.d.lastAt = -9; S.d.next = 99;
  Object.assign(S.players[0], { x: 300, y: 300 }); Object.assign(S.players[1], { x: 310, y: 300 }); Object.assign(S.players[2], { x: 900, y: 480 });
  party.tick(S, 0.05); S.done = true;
  assert.strictEqual(party.result(S).ranking.find((x) => x.key === 'u0').stats.passes, 1);
  S = start('boule', humans(2));
  S.t = P.games.boule.duration; S.done = true;
  const runner = party.result(S).ranking.find((x) => !x.ball);
  assert.strictEqual(runner.stats.lasted, true, 'tenu jusqu\'au bout');
  // compteurs tirés du résultat
  assert.deepStrictEqual(Rules.partyCounterUpdates('tri', { stats: { score: 42, hidden: 3 } }, true), { add: { pwTri: 1, pTriHidden: 3 }, max: { pTriBest: 42 } });
  assert.deepStrictEqual(Rules.partyCounterUpdates('chateau', { stats: { kills: 17 } }, false), { add: { pChateauKills: 17 }, max: {} });
  assert.deepStrictEqual(Rules.partyCounterUpdates('runes', { stats: { rounds: 7 } }, false), { add: {}, max: { pRunesBest: 7 } });
  assert.deepStrictEqual(Rules.partyCounterUpdates('boule', { stats: { lasted: true } }, true), { add: { pwBoule: 1, pBouleSurvive: 1 }, max: {} });
  // mini-jeux différents gagnés
  const c = game.newCharacter();
  c.counters.pwLasers = 3; c.counters.pwSumo = 1;
  assert.strictEqual(Rules.achievementValue(c, 'partyAllWon'), 2);
  for (const k of Object.values(Rules.PARTY_WIN_COUNTER)) c.counters[k] = 1;
  assert.strictEqual(Rules.achievementValue(c, 'partyAllWon'), 10);
  assert.ok(Rules.achievementState(c, Rules.achievementById('partyall10')).done);
  // écouteur partyEnd : compteurs et records appliqués
  const { battle, io } = require('../server/index');
  const user = { id: 'pty2', username: 'Trieuse', role: 'player', character: game.newCharacter() };
  db.state.users.pty2 = user;
  user.character.counters.pTriBest = 50;
  battle.mode = 'party';
  battle.result = { mode: 'party', game: 'tri', ranking: [{ rank: 1, key: 'upty2', name: 'Trieuse', score: 30, stats: { score: 30, hidden: 4 } }] };
  battle.emit('partyEnd', battle.result, [{ key: 'upty2', userId: 'pty2', name: 'Trieuse', kills: 0, dealt: 0, taken: 0, alive: true }]);
  const k = user.character.counters;
  assert.deepStrictEqual([k.pwTri, k.pTriHidden, k.pTriBest], [1, 4, 50], 'record gardé s\'il est meilleur');
  battle.mode = 'br'; battle.result = null;
  io.close();
});

test('[PARTY-12] un skin d\'exploit par mini-jeu, l\'aura de la fête pour les avoir tous gagnés ; migration sans perte', () => {
  const skins = Object.entries(Rules.COSMETICS).filter(([, it]) => it.unlock && Rules.PARTY_METRIC_GAME[it.unlock.metric]);
  const games = new Set(skins.map(([, it]) => Rules.PARTY_METRIC_GAME[it.unlock.metric]));
  for (const g of Rules.PARTY_GAMES) assert.ok(games.has(g), g);
  assert.ok(skins.every(([, it]) => it.price === 0));
  const c = game.newCharacter();
  for (const [id] of skins) assert.ok(Rules.cosmeticLocked(c, id), id);
  c.counters.pwDuel = 5;
  assert.ok(!Rules.cosmeticLocked(c, 'chapeau_cowboy'));
  assert.ok(Rules.COSMETICS.aura_fete.legend && Rules.COSMETICS.aura_fete.unlock.metric === 'partyAllWon');
  // anciennes sauvegardes : compteurs à 0 ; fantôme : record au maximum
  const old = game.newCharacter();
  delete old.counters.pTriBest; delete old.counters.pwSol;
  old.gold = 321;
  game.upgrade(old);
  assert.deepStrictEqual([old.counters.pTriBest, old.counters.pwSol, old.gold], [0, 0, 321]);
  assert.ok(Rules.MAX_COUNTERS.includes('pTriBest') && !Rules.MAX_COUNTERS.includes('pTriHidden'));
});

test('[PARTY-7] Patate chaude : les tapis changent de sens toutes les 10 s, chaque passe rallonge la mèche de 3 s', () => {
  const G = P.games.patate;
  const S = start('patate', humans(3));
  S.d.next = 99;
  const [a, b, c] = S.players;
  const belt = G.layout.belts[0];
  Object.assign(b, { x: 640, y: 660 }); Object.assign(c, { x: 900, y: 480 });
  Object.assign(a, { x: belt.x + 200, y: belt.y + belt.h / 2 });
  party.tick(S, 0.1);
  assert.ok(a.x > belt.x + 200, 'premier sens');
  S.t = G.beltFlip + 0.5;
  const evs = [];
  Object.assign(a, { x: belt.x + 200, y: belt.y + belt.h / 2 });
  party.tick(S, 0.1); evs.push(...S.events);
  assert.ok(a.x < belt.x + 200, 'sens inverse après 10 s');
  assert.ok(evs.some((e) => e.t === 'beltFlip'));
  assert.strictEqual(party.view(S).flip, -1);
  // passe : +3 s
  party.GAMES.patate.give(S, a); S.d.lastAt = -9; S.d.fuse = 5; S.d.fuseMax = 10;
  Object.assign(a, { x: 600, y: 300 }); Object.assign(b, { x: 610, y: 300 });
  party.tick(S, 0.05);
  assert.strictEqual(S.d.holder, b.key);
  assert.ok(Math.abs(S.d.fuse - (5 - 0.05 + G.passBonus)) < 1e-6, `mèche : ${S.d.fuse}`);
  // jamais plus de 20 s restantes
  S.d.fuse = 19; S.d.lastAt = -9; S.d.last = null;
  Object.assign(a, { x: 612, y: 300 });
  party.tick(S, 0.05);
  assert.ok(S.d.fuse <= G.fuseCap + 1e-6);
});

test('[PARTY-6] Runes de Simon : dans l\'ordre les deux premières manches, dans le désordre à partir de la 3e', () => {
  const S = start('runes', humans(2));
  S.d.round = 1;
  assert.deepStrictEqual(party.GAMES.runes.order(S), S.d.seq.map((_, i) => i));
  S.d.round = 2;
  assert.deepStrictEqual(party.GAMES.runes.order(S), S.d.seq.map((_, i) => i));
  S.d.round = P.games.runes.shuffleFrom;
  const o = party.GAMES.runes.order(S);
  assert.deepStrictEqual([...o].sort((x, y) => x - y), S.d.seq.map((_, i) => i), 'chaque rune une fois');
  assert.ok(!o.every((v, i) => v === i), 'pas dans l\'ordre');
  // la rune vérifiée est celle demandée
  S.d.order = o; S.d.stage = 'play'; S.d.step = 0; S.d.stageT = 99;
  const pad = P.games.runes.pads.find((x) => x.id === S.d.seq[o[0]]);
  Object.assign(S.players[0], { x: pad.x, y: pad.y });
  Object.assign(S.players[1], { x: 640, y: 120 });
  const lives = S.players[0].lives;
  party.tick(S, 0.01);
  assert.strictEqual(S.players[0].lives, lives);
  assert.strictEqual(party.view(S).shuffled, true);
});

test('[PARTY-13] paris de la Looteur-Party : ex aequo à la 1re place, tous les parieurs sur un premier gagnent', () => {
  const b = new Battle();
  b.openQueue(60, 'party', 'duel');
  clearTimeout(b.queueTimer);
  for (const k of ['bot1', 'bot2', 'bot3']) b.join({ key: k, bot: true, name: k, stats: base(), look: {} });
  const bets = new Bets(b);
  const users = ['pb1', 'pb2', 'pb3'].map((id) => {
    const u = { id, username: id, role: 'player', character: game.newCharacter() };
    u.character.gold = 1000;
    db.state.users[id] = u;
    return u;
  });
  bets.place(users[0], 'bot1', 100);
  bets.place(users[1], 'bot2', 100);
  bets.place(users[2], 'bot3', 200);
  const res = bets.settle(['bot1', 'bot2'], 'bot1 et bot2');
  const by = Object.fromEntries(res.map((r) => [r.userId, r]));
  assert.deepStrictEqual([by.pb1.outcome, by.pb2.outcome, by.pb3.outcome], ['won', 'won', 'lost']);
  assert.deepStrictEqual([by.pb1.payout, by.pb2.payout], [200, 200], 'mises perdues partagées entre les deux premiers');
  assert.deepStrictEqual(users.map((u) => u.character.gold), [1100, 1100, 800]);
});

test('[PARTY-14] Patate chaude : à la fin du temps, la partie finit avec la dernière bombe (sans rallonge ni nouvelle bombe)', () => {
  const G = P.games.patate;
  const S = start('patate', humans(4));
  for (const p of S.players) p.bot = false; // (personne ne bouge : pas de passe involontaire)
  S.players.forEach((p, i) => { p.x = 200 + i * 300; p.y = 200; });
  S.t = G.duration - 0.1;
  patGive(S, S.players[0]);
  S.d.fuse = S.d.fuseMax = 3;
  run(S, 0.5);
  assert.strictEqual(S.done, false, 'le temps est écoulé mais la bombe tourne encore');
  assert.strictEqual(party.view(S).lastBomb, true);
  // une passe pendant la dernière bombe ne rallonge plus la mèche
  const [a, b] = S.players;
  b.x = a.x + 20; b.y = a.y; S.d.lastAt = -9;
  const before = S.d.fuse;
  party.tick(S, 0.05);
  assert.strictEqual(S.d.holder, b.key);
  assert.ok(S.d.fuse < before, 'pas de +3 s');
  b.x = 900; b.y = 600;
  run(S, 5);
  assert.strictEqual(S.done, true, 'fin quand la dernière bombe explose');
  assert.strictEqual(b.alive, false);
  assert.strictEqual(S.d.holder, null, 'pas de nouvelle bombe');
  // sans bombe en main à la fin du temps : fin tout de suite
  const S2 = start('patate', humans(3));
  S2.t = G.duration - 0.02; S2.d.next = 99;
  party.tick(S2, 0.05);
  assert.strictEqual(S2.done, true);
});

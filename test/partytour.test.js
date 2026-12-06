/*
 * Tournoi Looteur-Party (mode `partytour`) : les 10 mini-jeux dans un ordre au hasard, points secrets, classement final,
 * cérémonie des boss (éliminations du dernier au 2e, acclamation), récompenses par place, compteurs, paris.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game, db, Battle, base } = require('./helpers');
const { Bets } = require('../server/bets');

const T = Rules.PARTY_TOUR;
const bot = (i) => ({ key: `bot${i}`, bot: true, name: `Bot${i}`, level: 1, stats: base(), look: {} });
function tour(n = 4) {
  const b = new Battle();
  b.openQueue(60, 'partytour');
  clearTimeout(b.queueTimer);
  for (let i = 0; i < n; i++) b.join(bot(i));
  b.closeQueue();
  b.start((p) => p, null);
  b.stopLoop();
  return b;
}
// Avance la partie à pas fixe ; renvoie les événements vus
function run(b, sec, until = () => false) {
  const seen = [];
  b.on('frame', (f) => seen.push(...f.events));
  for (let i = 0; i < sec / 0.05 && b.phase === 'battle' && !until(); i++) b.tick(0.05);
  b.removeAllListeners('frame');
  return seen;
}

test('[PTOUR-1] Tournoi Looteur-Party : les 10 mini-jeux une fois chacun, dans un ordre au hasard, présentation puis entractes', () => {
  const M = Rules.GAME_MODES.partytour;
  assert.ok(M.party && M.tour && !M.coop && M.minPlayers === 2);
  const orders = new Set();
  for (let k = 0; k < 6; k++) {
    const b = tour(2);
    const o = b.ptour.order;
    assert.deepStrictEqual([...o].sort(), [...Rules.PARTY_GAMES].sort(), 'chaque mini-jeu une fois');
    orders.add(o.join());
  }
  assert.ok(orders.size > 1, 'ordre tiré au hasard');
  const b = tour(3);
  assert.strictEqual(b.ptour.stage, 'intro');
  assert.strictEqual(b.frame().party, null, 'présentation : pas encore de mini-jeu');
  assert.deepStrictEqual(b.publicQueue().ptour, { order: b.ptour.order, index: -1, stage: 'intro' });
  assert.strictEqual(b.partyInput('bot0', { mx: 1 }), false);
  const ev = run(b, T.intro + 0.2);
  assert.strictEqual(b.ptour.stage, 'game');
  assert.ok(ev.some((e) => e.t === 'ptGame' && e.game === b.ptour.order[0] && e.i === 0));
  assert.strictEqual(b.frame().party.game, b.ptour.order[0]);
  assert.strictEqual(b.frame().ptour.index, 0);
  // fin du mini-jeu : entracte, puis le suivant
  b.party.done = true;
  b.tick(0.05);
  assert.strictEqual(b.ptour.stage, 'break');
  assert.strictEqual(b.frame().party, null);
  assert.strictEqual(b.frame().ptour.next, b.ptour.order[1]);
  run(b, T.break + 0.2);
  assert.strictEqual(b.ptour.stage, 'game');
  assert.strictEqual(b.partyGame, b.ptour.order[1]);
});

test('[PTOUR-2] un mini-jeu donne des points selon la place (ex aequo : mêmes points), jamais montrés avant la fin', () => {
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 7, 8, 20].map(Rules.partyTourPoints), [12, 9, 7, 5, 4, 3, 2, 1, 1]);
  const b = tour(4);
  run(b, T.intro + 0.2);
  // classement forcé du premier mini-jeu : deux premiers ex aequo
  const party = require('../server/party');
  const real = party.result;
  party.result = () => ({ game: b.partyGame, ranking: [{ key: 'bot2', rank: 1 }, { key: 'bot0', rank: 1 }, { key: 'bot1', rank: 3 }, { key: 'bot3', rank: 4 }], coop: null });
  b.party.done = true;
  b.tick(0.05);
  party.result = real;
  assert.deepStrictEqual(Object.fromEntries(Object.entries(b.ptour.score).map(([k, s]) => [k, s.points])), { bot0: 12, bot1: 7, bot2: 12, bot3: 5 });
  assert.deepStrictEqual([b.ptour.score.bot0.wins, b.ptour.score.bot1.rankSum], [1, 3]);
  // secrets : ni dans la file ni dans les frames
  const leak = (o) => /points|rankSum|"wins"/.test(JSON.stringify(o));
  assert.ok(!leak(b.publicQueue()) && !leak(b.frame()));
});

test('[PTOUR-3] classement final : points, puis mini-jeux gagnés, puis somme des places, puis au hasard', () => {
  const rows = [
    { key: 'a', points: 40, wins: 1, rankSum: 30 }, { key: 'b', points: 52, wins: 2, rankSum: 20 },
    { key: 'c', points: 40, wins: 3, rankSum: 35 }, { key: 'd', points: 40, wins: 1, rankSum: 25 },
    { key: 'e', points: 10, wins: 0, rankSum: 60 }, { key: 'f', points: 10, wins: 0, rankSum: 60 },
  ];
  const s = Rules.partyTourStandings(rows, () => 0.5);
  assert.deepStrictEqual(s.slice(0, 4).map((r) => r.key), ['b', 'c', 'd', 'a']);
  assert.deepStrictEqual(s.map((r) => r.place), [1, 2, 3, 4, 5, 6], 'chacun sa place');
  const seen = new Set();
  for (let i = 0; i < 30; i++) seen.add(Rules.partyTourStandings(rows)[4].key);
  assert.deepStrictEqual([...seen].sort(), ['e', 'f'], 'égalité parfaite : au hasard');
});

test('[PTOUR-4] cérémonie : éliminations du dernier au 2e par les boss, l\'un après l\'autre, puis l\'acclamation et les résultats', () => {
  const line = Rules.partyTourTimeline(6);
  assert.strictEqual(line.kills, 5);
  assert.ok(line.per >= T.ceremony.per[0] && line.per <= T.ceremony.per[1]);
  assert.ok(line.surround < line.zoom && line.zoom < line.cheer && line.cheer < line.reveal);
  assert.strictEqual(Rules.partyTourTimeline(40).per, T.ceremony.per[0], 'beaucoup de joueurs : élimination plus rapide');
  const b = tour(6);
  let end = null;
  b.on('partyTourEnd', (r, f, played) => { end = { r, played }; });
  const ev = run(b, 3000, () => b.ptour.stage === 'ceremony');
  assert.strictEqual(ev.filter((e) => e.t === 'ptGame').length, 10);
  assert.strictEqual(b.ptour.played.length, 10);
  const C = b.ptour.ceremony;
  const worstFirst = [...b.ptour.standings].reverse().map((s) => s.key);
  assert.deepStrictEqual(C.order, worstFirst.slice(0, 5), 'le moins bon d\'abord, jusqu\'au 2e');
  assert.strictEqual(C.winner, b.ptour.standings[0].key);
  const B = T.ceremony.bosses;
  const s0 = B.indexOf(C.bosses[0]);
  assert.deepStrictEqual(C.bosses, C.order.map((_, i) => B[(s0 + i) % B.length]), 'les boss dans l\'ordre, à partir d\'un boss au hasard');
  assert.deepStrictEqual([...C.lineup].sort(), b.players.map((p) => p.key).sort());
  const fr = b.frame().ptour.ceremony;
  assert.deepStrictEqual([fr.order, fr.winner, fr.n], [C.order, C.winner, 6]);
  const ev2 = run(b, 300);
  const kills = ev2.filter((e) => e.t === 'ptKill');
  assert.deepStrictEqual(kills.map((e) => e.key), C.order);
  assert.ok(ev2.some((e) => e.t === 'ptCheer' && e.key === C.winner));
  assert.strictEqual(b.phase, 'ended');
  assert.ok(Math.abs(C.t - line.reveal) < 0.1, 'résultats à l\'heure prévue');
  assert.ok(end && end.played.length === 10);
  assert.deepStrictEqual(end.r.ranking.map((r) => r.place), [1, 2, 3, 4, 5, 6]);
  assert.strictEqual(end.r.ranking[0].key, C.winner);
  assert.ok(end.r.ranking.every((r) => Object.keys(r.games).length === 10 && typeof r.points === 'number'));
  assert.strictEqual(b.publicQueue().result.mode, 'partytour');
});

test('[PTOUR-5] fin : récompense selon la place, compteurs du tournoi et des mini-jeux, historique ; pas de potion', () => {
  assert.deepStrictEqual(Rules.partyTourReward(1), { xp: 5000, gold: 1000, chests: 25 });
  assert.deepStrictEqual(Rules.partyTourReward(7), { xp: 1900, gold: 350, chests: 9 });
  assert.deepStrictEqual(Rules.partyTourReward(30), { xp: 1500, gold: 250, chests: 7 });
  for (let p = 1; p < 8; p++) assert.ok(Rules.partyTourReward(p).gold > Rules.partyTourReward(p + 1).gold || p === 7, 'de plus en plus grande selon la place');
  for (const id of ['ptour1', 'ptourpodium', 'ptourwin1', 'ptourwin5']) assert.strictEqual(Rules.achievementById(id).party, 'party', id);
  const { battle, io } = require('../server/index');
  const user = { id: 'ptr1', username: 'Reine', role: 'player', character: game.newCharacter() };
  db.state.users.ptr1 = user;
  const c = user.character;
  c.consumable = 'potion_vie';
  battle.mode = 'partytour';
  battle.emit('start', [{ userId: 'ptr1', consumable: 'potion_vie' }]);
  assert.strictEqual(c.consumable, 'potion_vie', 'la potion reste pour la prochaine partie');
  const gold = c.gold;
  const result = { mode: 'partytour', ranking: [{ place: 1, rank: 1, key: 'bot1', name: 'B', points: 80, wins: 5 }, { place: 2, rank: 2, key: 'uptr1', name: 'Reine', points: 70, wins: 3 }] };
  battle.result = result;
  const played = [
    { game: 'runes', ranking: [{ key: 'uptr1', rank: 1, stats: { rounds: 7 } }, { key: 'bot1', rank: 2, stats: {} }], coop: null },
    { game: 'cuisine', ranking: [{ key: 'bot1', rank: 1, stats: {} }, { key: 'uptr1', rank: 2, stats: { served: 4 } }], coop: { medal: 'or' } },
  ];
  battle.emit('partyTourEnd', result, [{ key: 'uptr1', userId: 'ptr1', name: 'Reine', kills: 0, dealt: 0, taken: 0, alive: true }, { key: 'bot1', bot: true }], played);
  assert.strictEqual(c.gold, gold + 800);
  assert.deepStrictEqual([c.counters.ptourGames, c.counters.ptourWins || 0, c.counters.ptourPodiums], [1, 0, 1]);
  assert.deepStrictEqual([c.counters.partyGames, c.counters.partyWins, c.counters.pwRunes, c.counters.pwCuisine], [2, 2, 1, 1], 'mini-jeux gagnés (or en coopération)');
  assert.deepStrictEqual([c.counters.pRunesBest, c.counters.pCuisineServed], [7, 4]);
  assert.deepStrictEqual([c.history[0].mode, c.history[0].outcome, c.history[0].details.rank, c.history[0].details.points], ['partytour', 'end', 2, 70]);
  battle.mode = 'br';
  battle.result = null;
  io.close();
});

test('[PTOUR-6] paris sur le champion pendant la file', () => {
  const b = new Battle();
  b.openQueue(60, 'partytour');
  clearTimeout(b.queueTimer);
  assert.strictEqual(new Bets(b).open(), true);
  b.closeQueue();
  assert.strictEqual(new Bets(b).open(), true, 'file fermée : encore ouverts');
});

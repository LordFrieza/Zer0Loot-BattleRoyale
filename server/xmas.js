/*
 * Merveilles de Noël (saison de décembre, worldboss.season()) : des choses rares traversent l'écran des joueurs
 * connectés, à attraper d'un clic. Le serveur décide de tout (quand, quoi, la récompense) :
 *  - flocon d'or ou étoile filante (Rules.XMAS.small) : pour chaque joueur, après 40 à 80 min de présence sur le site
 *    (temps compté seulement quand il est connecté) ; l'événement n'est envoyé qu'à lui ;
 *  - le Père Grokk en traîneau (Rules.XMAS.santa) : deux fois par jour, à des heures tirées au hasard en début de journée
 *    (heure de Paris, gardées dans db.state.xmas pour survivre à un redémarrage), pour tous les connectés à la fois.
 * Un événement vit quelques secondes ; `catch()` vérifie qu'il est encore là, qu'il est pour ce joueur et qu'il ne l'a pas
 * déjà attrapé, puis tire la récompense (crypto) et compte les succès (xmasEvents, xmasFlakes, xmasStars, xmasSanta).
 */
const crypto = require('crypto');
const Rules = require('../shared/rules');
const db = require('./db');
const game = require('./game');

const X = Rules.XMAS;
const presence = new Map(); // userId → secondes de présence accumulées depuis son dernier flocon / étoile
const thresholds = new Map(); // userId → secondes de présence à atteindre
const events = new Map(); // id → { id, kind, uid (null : pour tous), until, claimed: Set }

const randInt = (a, b) => crypto.randomInt(a, b + 1);
const rand = () => crypto.randomInt(0, 1e9) / 1e9;
const newThreshold = () => randInt(X.small.every[0] * 60, X.small.every[1] * 60);

// Événement public (ce que voit le navigateur)
function publicEvent(ev) {
  return { id: ev.id, kind: ev.kind, life: ev.life, y: ev.y, dir: ev.dir };
}
function makeEvent(kind, uid, now) {
  const life = kind === 'santa' ? X.santa.life : X.small.life;
  const ev = { id: crypto.randomBytes(8).toString('hex'), kind, uid, until: now + (life + 2) * 1000, life, y: Math.round((0.12 + rand() * 0.5) * 100) / 100, dir: rand() < 0.5 ? 1 : -1, claimed: new Set() };
  events.set(ev.id, ev);
  return ev;
}

// Heures de passage du Père Grokk pour le jour (heure de Paris), tirées une fois par jour
function santaTimes(now) {
  if (!db.state.xmas) db.state.xmas = {};
  const day = Rules.parisDay(now);
  const st = db.state.xmas;
  if (!st.santa || st.santa.day !== day) {
    const p = Rules.parisParts(now);
    const start = Rules.parisToTs(p.y, p.m, p.d, 0, 0);
    const times = Array.from({ length: X.santa.perDay }, () => start + randInt(0, 24 * 3600 - 60) * 1000).sort((a, b) => a - b);
    st.santa = { day, times, fired: times.map(() => false) };
    db.save();
  }
  return st.santa;
}

/*
 * Appelé régulièrement (toutes les `dt` secondes) avec les joueurs connectés. Renvoie les événements à envoyer :
 * [{ uid, event }] (uid null : à tous les connectés).
 */
function tick(onlineIds, season, now = Date.now(), dt = 5) {
  for (const [id, ev] of events) if (ev.until < now) events.delete(id);
  if (!season) return [];
  const out = [];
  for (const uid of onlineIds) {
    if (!thresholds.has(uid)) thresholds.set(uid, newThreshold());
    const p = (presence.get(uid) || 0) + dt;
    if (p >= thresholds.get(uid)) {
      presence.set(uid, 0);
      thresholds.set(uid, newThreshold());
      out.push({ uid, event: makeEvent(rand() < X.small.star ? 'star' : 'flake', uid, now) });
    } else presence.set(uid, p);
  }
  const S = santaTimes(now);
  S.times.forEach((t, i) => {
    if (!S.fired[i] && now >= t) {
      S.fired[i] = true;
      db.save();
      if (now - t < 10 * 60 * 1000) out.push({ uid: null, event: makeEvent('santa', null, now) }); // (passage manqué pendant un arrêt : sauté)
    }
  });
  return out;
}

function rollSmall(c) {
  const total = X.rewards.reduce((a, r) => a + r.weight, 0);
  let r = rand() * total;
  const lot = X.rewards.find((x) => (r -= x.weight) < 0) || X.rewards[0];
  if (lot.gold) { const g = randInt(lot.gold[0], lot.gold[1]); c.gold += g; game.addStat(c, 'goldEarned', g); return { gold: g }; }
  if (lot.emeralds) { const e = randInt(lot.emeralds[0], lot.emeralds[1]); c.emeralds += e; game.addStat(c, 'emeraldsEarned', e); return { emeralds: e }; }
  const item = game.makeItem(lot.item, null, { cls: c.cls });
  c.inventory.push(item);
  return { item };
}

// Un joueur clique sur une merveille
function catchEvent(user, id, now = Date.now()) {
  const ev = events.get(String(id || ''));
  if (!ev || ev.until < now) throw new Error('Trop tard, elle s\'est envolée…');
  if (ev.uid && ev.uid !== user.id) throw new Error('Cette merveille n\'était pas pour toi');
  if (ev.claimed.has(user.id)) throw new Error('Déjà attrapée !');
  ev.claimed.add(user.id);
  const c = user.character;
  game.upgrade(c);
  let reward;
  if (ev.kind === 'santa') {
    const R = X.santaReward;
    c.gold += R.gold;
    game.addStat(c, 'goldEarned', R.gold);
    const item = game.makeItem(R.item, 'arme', { cls: c.cls, ownChance: 1 }); // arme légendaire de sa classe
    c.inventory.push(item);
    reward = { gold: R.gold, item };
    game.bump(c, 'xmasSanta');
  } else {
    reward = rollSmall(c);
    game.bump(c, ev.kind === 'star' ? 'xmasStars' : 'xmasFlakes');
  }
  game.bump(c, 'xmasEvents');
  if (ev.uid) events.delete(ev.id);
  return { kind: ev.kind, reward };
}

module.exports = { rollSmall, tick, catchEvent, events, presence, thresholds, santaTimes, makeEvent, publicEvent };

/*
 * Carte du monde : ce que le serveur décide pour la carte (onglet « carte » de la page joueur).
 *  - Secrets cachés (Rules.WORLD_MAP.secrets) : un joueur qui en trouve un (en se déplaçant librement sur la carte) le
 *    signale par `findSecret()` ; chacun ne rapporte qu'une fois (golds + coffre, compteur `mapSecrets`).
 *  - Cadeaux de Noël : en décembre, cliquer sur le grand sapin de la place ou sur le bonhomme de neige donne parfois un
 *    cadeau (`poke()` : chance par clic, 3 cadeaux par jour au plus pour chacun, heure de Paris ; même tirage que les
 *    merveilles de Noël, compteur `mapGifts`).
 *  - Joueurs en direct : chaque page ouverte dit où est son joueur (`where()`, socket `map:where`), et `live()` en tire
 *    la liste affichée sur la carte (lieu + activité), corrigée par ce que le serveur sait déjà (partie du stream, solo).
 * L'état du joueur est dans `character.worldmap = { secrets: [ids], gifts: { day, tree, snowman }, pokeAt }`.
 */
const Rules = require('../shared/rules');
const game = require('./game');
const xmas = require('./xmas');

const M = Rules.WORLD_MAP;

function stateOf(c) {
  game.upgrade(c);
  return c.worldmap;
}

// Secret trouvé : récompense une seule fois
function findSecret(character, id) {
  const sec = M.secrets.find((s) => s.id === id);
  if (!sec) throw new Error('Secret inconnu');
  const W = stateOf(character);
  if (W.secrets.includes(id)) return { already: true, secret: sec.id, found: W.secrets.length };
  W.secrets.push(id);
  character.counters.mapSecrets = W.secrets.length;
  const R = M.secretReward;
  character.gold += R.gold;
  game.addStat(character, 'goldEarned', R.gold);
  character.chests += R.chests;
  return { secret: sec.id, label: sec.label, desc: sec.desc, reward: { ...R }, found: W.secrets.length, total: M.secrets.length };
}

// Clic sur le sapin ou le bonhomme de neige (décembre). Renvoie { gift, left } — gift null : pas cette fois.
function poke(character, target, season, now = Date.now(), roll = Math.random) {
  const T = M.xmas[target];
  if (!T || typeof T !== 'object' || !T.chance) throw new Error('Rien à secouer ici');
  if (!season) throw new Error('Ce n\'est pas encore Noël !');
  const W = stateOf(character);
  const day = Rules.parisDay(now);
  if (!W.gifts || W.gifts.day !== day) W.gifts = { day, tree: 0, snowman: 0 };
  const left = () => Math.max(0, M.xmas.daily - (W.gifts[target] || 0));
  if (!left()) return { gift: null, left: 0, done: true };
  if (W.pokeAt && now - W.pokeAt < M.xmas.cooldownMs) return { gift: null, left: left() }; // (clics trop rapprochés : pas de tirage)
  W.pokeAt = now;
  if (roll() >= T.chance) return { gift: null, left: left() };
  W.gifts[target] = (W.gifts[target] || 0) + 1;
  const reward = xmas.rollSmall(character);
  game.bump(character, 'mapGifts');
  return { gift: reward, left: left(), target };
}

// ---------- Joueurs en direct ----------
const where = new Map(); // id du socket → { uid, tab, at }

function setWhere(socketId, uid, tab, now = Date.now()) {
  const t = String(tab || '');
  if (t !== 'carte' && !M.activities[t]) return false;
  where.set(socketId, { uid, tab: t, at: now });
  return true;
}
function leave(socketId) {
  where.delete(socketId);
}

/*
 * Liste publique des joueurs en ligne et de ce qu'ils font. ctx = {
 *   users (db.state.users), placeOfTab(tab) → lieu, describe(user) → { name, cls, look, app },
 *   override(uid) → { place, act } ou null (partie du stream, solo, Survivor…)
 * }
 */
function live(ctx) {
  const byUser = new Map();
  for (const w of where.values()) {
    const prev = byUser.get(w.uid);
    if (!prev || w.at > prev.at) byUser.set(w.uid, w);
  }
  const out = [];
  for (const [uid, w] of byUser) {
    const user = ctx.users[uid];
    if (!user || user.banned || user.role !== 'player') continue;
    const o = ctx.override ? ctx.override(uid) : null;
    const place = o ? o.place : w.tab === 'carte' ? 'carte' : ctx.placeOfTab(w.tab);
    if (!place) continue;
    out.push({ id: uid, ...ctx.describe(user), place, act: o ? o.act : M.activities[w.tab] || M.activities.carte, at: w.at });
    if (out.length >= M.liveMax) break;
  }
  return out.sort((a, b) => b.at - a.at).map(({ at, ...p }) => p);
}

module.exports = { findSecret, poke, setWhere, leave, live, where };

/*
 * World Boss de décembre : le Père Grokk. Sa vie est commune à tout le site et ne remonte jamais.
 *  - db.state.worldBoss = { maxHp, dealt (dégâts cumulés), participants { userId: dégâts }, battles, defeatedAt }.
 *    Vie restante = maxHp − dealt : l'admin peut baisser (ou monter) maxHp en cours de mois sans perdre les dégâts faits.
 *  - Chaque partie (mode `worldboss` de battle.js, 2 min au plus) part de la vie restante ; à la fin, index.js appelle
 *    `recordBattle()` avec le résultat : les dégâts sont ajoutés, chaque humain présent devient participant.
 *  - À sa chute (vie à 0), `defeat()` récompense TOUS les participants (même hors ligne) : succès « Tombeur du Père
 *    Grokk » (compteur `worldBoss`), qui débloque la peau « Grokk de Noël » et le skin de familier, plus golds et coffres.
 * Saison et visibilité : `Rules` ne connaît pas la base ; la saison de Noël (décembre, ou forcée par l'admin) est dans
 * `season()` (db.state.season.xmas = 'auto' | 'on' | 'off').
 */
const Rules = require('../shared/rules');
const db = require('./db');
const game = require('./game');
const market = require('./market');

const W = Rules.WORLD_BOSS;

function state() {
  if (!db.state.worldBoss) db.state.worldBoss = { maxHp: W.maxHp, dealt: 0, participants: {}, battles: 0, defeatedAt: null };
  return db.state.worldBoss;
}

// Saison de Noël : en décembre (heure de Paris), ou forcée par l'admin (« on » / « off »)
function season(now = Date.now()) {
  const s = (db.state.season && db.state.season.xmas) || 'auto';
  if (s === 'on') return true;
  if (s === 'off') return false;
  return Rules.parisParts(now).m === 12;
}
function setSeason(mode) {
  if (!['auto', 'on', 'off'].includes(mode)) throw new Error('Choix invalide (auto, on ou off)');
  if (!db.state.season) db.state.season = {};
  db.state.season.xmas = mode;
  db.save();
  return { xmas: mode };
}

const hpOf = (st) => Math.max(0, st.maxHp - st.dealt);

// Vue publique (barre de vie en haut du site) ; `liveHp` : vie du boss pendant une partie en cours
function view(liveHp = null, now = Date.now()) {
  const st = state();
  const hp = liveHp != null ? Math.max(0, Math.round(liveHp)) : hpOf(st);
  const ratio = st.maxHp > 0 ? hp / st.maxHp : 0;
  return {
    maxHp: st.maxHp,
    hp,
    ratio,
    phase: ratio <= 0.33 ? 2 : ratio <= 0.66 ? 1 : 0,
    defeated: !!st.defeatedAt,
    defeatedAt: st.defeatedAt,
    battles: st.battles,
    participants: Object.keys(st.participants).length,
    live: liveHp != null,
    season: season(now),
  };
}

// Vie et vie max pour lancer une partie
function battleStart() {
  const st = state();
  if (st.defeatedAt) throw new Error('Le Père Grokk est déjà vaincu : rendez-vous l\'an prochain !');
  return { hp: hpOf(st), maxHp: st.maxHp };
}

// Fin d'une partie : dégâts ajoutés, participants comptés. Renvoie true si le boss vient de tomber.
function recordBattle(result, fighters, now = Date.now()) {
  const st = state();
  st.dealt = Math.min(st.maxHp, st.dealt + Math.max(0, (result.world && result.world.dealt) || 0));
  st.battles += 1;
  for (const f of fighters) {
    if (!f.userId || !db.state.users[f.userId]) continue;
    st.participants[f.userId] = (st.participants[f.userId] || 0) + Math.round(f.bossHit || 0);
  }
  let defeated = false;
  if (!st.defeatedAt && hpOf(st) <= 0) { st.defeatedAt = now; defeated = true; }
  db.save();
  return defeated;
}

// Le Père Grokk est tombé : récompense de tous ceux qui l'ont combattu au moins une fois (même hors ligne)
function defeat(now = Date.now()) {
  const st = state();
  const rewarded = [];
  for (const uid of Object.keys(st.participants)) {
    const user = db.state.users[uid];
    if (!user || !user.character) continue;
    const c = user.character;
    game.upgrade(c);
    if ((c.counters.worldBoss || 0) >= 1) continue; // (déjà récompensé)
    c.counters.worldBoss = 1;
    game.grant(c, { xp: 0, gold: W.defeat.gold, chests: W.defeat.chests });
    market.mail(user, `🎅 Le Père Grokk est tombé ! Merci pour ton aide : +${W.defeat.gold} golds, +${W.defeat.chests} coffres, le succès « Tombeur du Père Grokk », la peau « Grokk de Noël » (boutique) et le skin de familier Grokk de Noël (onglet Familiers).`, { at: now, kind: 'worldboss', gold: W.defeat.gold });
    rewarded.push(user);
  }
  db.save();
  return rewarded;
}

// Admin : nouvelle vie max (les dégâts déjà faits sont gardés), ou remise à zéro (nouvelle saison)
function setMaxHp(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v < 1 || v > 1e13) throw new Error('Vie maximale invalide');
  const st = state();
  st.maxHp = v;
  db.save();
  return view();
}
function reset() {
  db.state.worldBoss = { maxHp: state().maxHp, dealt: 0, participants: {}, battles: 0, defeatedAt: null };
  db.save();
  return view();
}

module.exports = { state, view, season, setSeason, battleStart, recordBattle, defeat, setMaxHp, reset };

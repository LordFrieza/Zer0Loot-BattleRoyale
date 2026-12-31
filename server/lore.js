/*
 * Lore de la fin : GROKK.EXE, le virus qui a infecté le Père Grokk, et l'énigme de l'Archiviste.
 *
 * Corruption : `Rules.loreCorruption` (monte jusqu'à la fin du monde, `endAt`, le 31 décembre à 23 h 59 par défaut).
 * Fin du monde : `finaleActive()` (date passée, ou déclenchée / annulée par l'admin : db.state.lore.finale).
 *
 * Énigme : 11 étapes (character.lore.step = étapes débloquées, 0 = terminal jamais ouvert). Le dépôt du code est public :
 * le texte de chaque étape est CHIFFRÉ (AES-256-GCM) dans lore-data.json avec une clé tirée (scrypt) de la réponse qui
 * l'ouvre. Ni les textes ni les réponses ne sont dans le code : une réponse est juste si elle déchiffre l'étape suivante.
 * Les clés trouvées sont gardées dans la base (db.state.lore.keys, sur le serveur seulement) pour réafficher le journal.
 *   étape 1      : ouverte par le mot du patch note (le terminal)
 *   étapes 2 à 8 : chacune ouverte par la réponse de la précédente
 *   étape 9      : ouverte en frappant GROKK.EXE (World Boss) une fois l'étape 8 atteinte (même mot que l'étape 8)
 *   étapes 10-11 : réponses de l'étape 9 puis 10 ; l'étape 11 = antidote injecté (énigme résolue)
 * Contenu d'une étape (JSON chiffré) : { title, text, show?: { tab, kind, … } (indice affiché dans un onglet du site),
 *   gate?: 'survivor' | 'fight', hidden?: texte montré une fois la condition remplie (survivor), ask?: false (pas de réponse) }.
 * Certaines étapes ne s'affichent qu'à partir d'une date (`Rules.LORE.unlock`) pour que la chasse dure jusqu'à la fin.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Rules = require('../shared/rules');
const db = require('./db');
const game = require('./game');

const L = Rules.LORE;
const STEPS = 11;
const FIGHT_STEP = 8; // l'étape 9 s'ouvre en frappant le World Boss
const DATA_FILE = path.join(__dirname, 'lore-data.json');

let DATA = null;
function load() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { return null; }
}
DATA = load();
const plain = new Map(); // étape → contenu déchiffré (cache)
// Tests : autre jeu d'étapes (construit par build())
function useData(d) { DATA = d; plain.clear(); }

// Réponse normalisée : majuscules sans accents, lettres et chiffres seulement
function normalize(s) {
  return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
// Mot de la réponse qui ouvre l'étape `step` (indice dans la liste des réponses de build())
const answerIndex = (step) => (step <= FIGHT_STEP ? step - 1 : step - 2);

function deriveKey(word, step, kdf = (DATA && DATA.kdf) || { N: 32768, r: 8, p: 1 }) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(normalize(word), `minilooteur-archive-${step}`, 32, { N: kdf.N, r: kdf.r, p: kdf.p, maxmem: 128 * kdf.N * kdf.r * 2 }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}
function encrypt(obj, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') };
}
function decrypt(box, key) {
  if (!box) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
    d.setAuthTag(Buffer.from(box.tag, 'base64'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8'));
  } catch (e) { return null; }
}
// Construit le fichier chiffré : steps[1..11] (contenus) et answers[0..9] (mots qui les ouvrent)
async function build(steps, answers, kdf = { N: 32768, r: 8, p: 1 }) {
  const out = { v: 1, kdf, steps: [null] };
  for (let s = 1; s <= STEPS; s++) out.steps.push(encrypt(steps[s], await deriveKey(answers[answerIndex(s)], s, kdf)));
  return out;
}

function state() {
  if (!db.state.lore) db.state.lore = {};
  const st = db.state.lore;
  if (!st.keys) st.keys = {};
  if (!st.firsts) st.firsts = {};
  if (!st.solvers) st.solvers = {};
  if (!Array.isArray(st.shouts)) st.shouts = [];
  if (!st.finale) st.finale = 'auto';
  if (st.endAt === undefined) st.endAt = null;
  if (!st.chat) st.chat = { at: 0, seq: 0 };
  return st;
}

function stepContent(step) {
  if (plain.has(step)) return plain.get(step);
  const hex = state().keys[step];
  if (!hex || !DATA) return null;
  const p = decrypt(DATA.steps[step], Buffer.from(hex, 'hex'));
  if (p) plain.set(step, p);
  return p;
}

// ---------- Temps et corruption ----------
function endAt() { return state().endAt || Rules.loreWindow().end; }
function defeated() { return !!(db.state.worldBoss && db.state.worldBoss.defeatedAt); }
function corruption(now = Date.now()) { return Rules.loreCorruption(now, { endAt: endAt(), defeated: defeated() }); }
function finaleActive(now = Date.now()) {
  const f = state().finale;
  return f === 'on' || (f === 'auto' && (now >= endAt() || (fallAt() > 0 && now >= fallAt())));
}
// GROKK.EXE tombé : heure de son dernier râle (armée par finale.arm()) ; sans boss vaincu, elle ne compte pas
function fallAt() { const st = state(); return defeated() && st.fall ? st.fall.at : 0; }
// Le site est détruit par ce dernier râle : fermé aux joueurs (rien n'est effacé, l'admin peut le rouvrir)
function closed(now = Date.now()) { return finaleActive(now) && fallAt() > 0 && now >= fallAt(); }
const unlockAt = (step) => (state().noLocks || !L.unlock[step] ? 0 : Rules.parisToTs(...L.unlock[step]));

// ---------- Progression d'un joueur ----------
function loreOf(character) {
  game.upgrade(character);
  return character.lore;
}
// Avance automatique : étape 8 atteinte alors que GROKK.EXE est déjà tombé (ou l'événement fini) → son cœur gît au sol
function autoGates(user, now = Date.now(), season = true) {
  const lo = loreOf(user.character);
  if (lo.step === FIGHT_STEP && (defeated() || !season) && now >= unlockAt(FIGHT_STEP + 1)) return advance(user, FIGHT_STEP + 1, now);
  return null;
}
function advance(user, step, now) {
  const c = user.character;
  const lo = loreOf(c);
  lo.step = step;
  c.counters.loreFragments = Math.max(c.counters.loreFragments || 0, Math.min(step, 10));
  const st = state();
  let first = false;
  if (!st.firsts[step]) { st.firsts[step] = { uid: user.id, name: user.twitchDisplayName || user.username, at: now }; first = true; }
  if (step === STEPS) {
    lo.solvedAt = now;
    c.counters.loreSolved = 1;
    st.solvers[user.id] = now;
  }
  db.save();
  return { step, first, solved: step === STEPS };
}

const tries = new Map(); // userId → instants des derniers essais (anti force brute)
const WRONG = ['ACCÈS REFUSÉ.', 'MAUVAISE CLÉ. GROKK.EXE RICANE.', 'ERREUR : MOT INCONNU.', 'Rien ne se passe… le curseur clignote.', 'H̷A̷ ̷H̷A̷ ̷H̷A̷. RATÉ.', 'Le terminal grésille. Ce n\'est pas ça.'];

// Un mot tapé dans le terminal. Renvoie { ok, step, first, solved, msg }.
async function attempt(user, raw, now = Date.now()) {
  if (!user || user.role !== 'player' || !user.character) throw new Error('Réservé aux joueurs');
  game.requireCharter(user.character);
  const lo = loreOf(user.character);
  if (lo.solvedAt) return { ok: false, msg: 'L\'antidote est déjà injecté. Il n\'y a plus rien à déchiffrer ici.' };
  if (!DATA) throw new Error('Le terminal ne répond pas (archive introuvable)');
  let word = normalize(raw);
  if (!word) throw new Error('Tape un mot');
  if (word.length > 40) throw new Error('Trop long');
  const step = lo.step;
  if (step === FIGHT_STEP) return { ok: false, wait: 'fight', msg: 'Le terminal n\'attend pas de mot. Il attend que tu frappes la bête.' };
  if (step > 0 && now < unlockAt(step)) return { ok: false, msg: 'Ce fragment n\'est pas encore écrit. Patience…' };
  const list = (tries.get(user.id) || []).filter((t) => now - t < L.tries.window * 1000);
  if (list.length >= L.tries.max) throw new Error(`Le terminal surchauffe : ${L.tries.max} essais par minute au plus`);
  list.push(now);
  tries.set(user.id, list);
  const target = step === FIGHT_STEP + 1 ? FIGHT_STEP + 2 : step + 1;
  if (target === STEPS && word.startsWith('INJECTER')) word = word.slice(8);
  const key = await deriveKey(word, target);
  const content = decrypt(DATA.steps[target], key);
  if (!content) return { ok: false, msg: WRONG[Math.floor(Math.random() * WRONG.length)] };
  if (loreOf(user.character).step !== step) return { ok: true, step: loreOf(user.character).step }; // (déjà avancé par un autre onglet)
  const st = state();
  st.keys[target] = key.toString('hex');
  plain.set(target, content);
  if (target === FIGHT_STEP) {
    // L'étape 9 (le cœur de la bête) est chiffrée avec le même mot : sa clé est gardée dès maintenant
    const k9 = await deriveKey(word, FIGHT_STEP + 1);
    if (decrypt(DATA.steps[FIGHT_STEP + 1], k9)) st.keys[FIGHT_STEP + 1] = k9.toString('hex');
  }
  return { ok: true, ...advance(user, target, now) };
}

// Fin d'une partie de World Boss : le joueur à l'étape 8 qui a frappé GROKK.EXE ouvre l'étape 9
function fightGate(user, dealt, now = Date.now()) {
  if (!user || !user.character || !(dealt > 0)) return null;
  const lo = loreOf(user.character);
  if (lo.step !== FIGHT_STEP || !state().keys[FIGHT_STEP + 1]) return null;
  return advance(user, FIGHT_STEP + 1, now);
}
// Fin d'une partie de Survivor : condition de l'étape 6 (vague et lieu-dit atteints)
function survivorGate(user, run) {
  if (!user || !user.character || !run) return false;
  const lo = loreOf(user.character);
  if (lo.step < 6 || lo.survivorOk) return false;
  if ((run.wave || 0) < L.survivor.wave || !(run.zones || []).includes(L.survivor.zone)) return false;
  lo.survivorOk = true;
  db.save();
  return true;
}

// ---------- Vues ----------
function publicView(now = Date.now()) {
  const st = state();
  return {
    virus: L.virus,
    corruption: corruption(now),
    endAt: endAt(),
    startAt: Rules.loreWindow().start,
    finale: finaleActive(now),
    defeated: defeated(),
    fallAt: st.finale === 'off' ? 0 : fallAt(), // dernier râle de GROKK.EXE (0 : pas prévu)
    closed: closed(now),
    now,
    solvers: Object.keys(st.solvers).length,
    // Premiers à atteindre chaque étape (le terminal affiche le tableau des enquêteurs)
    firsts: Object.fromEntries(Object.entries(st.firsts).map(([k, v]) => [k, v.name])),
  };
}
// Le journal du joueur : fragments débloqués (texte), indice affiché dans un onglet, ce que le terminal attend
function mine(user, now = Date.now()) {
  const lo = loreOf(user.character);
  const fragments = [];
  for (let s = 1; s <= lo.step; s++) {
    const p = stepContent(s);
    const open = unlockAt(s);
    if (now < open) { fragments.push({ n: s, locked: true, openAt: open }); continue; }
    if (!p) { fragments.push({ n: s, lost: true }); continue; }
    const f = { n: s, title: p.title, text: p.text };
    if (p.hidden) f.hidden = lo.survivorOk ? p.hidden : null;
    if (p.gate) f.gate = p.gate;
    fragments.push(f);
  }
  const cur = fragments[fragments.length - 1];
  const p = lo.step ? stepContent(lo.step) : null;
  return {
    step: lo.step,
    steps: STEPS,
    solved: lo.solvedAt || null,
    fragments,
    show: cur && !cur.locked && p && p.show ? p.show : null,
    wait: lo.solvedAt ? null : lo.step === FIGHT_STEP ? 'fight' : lo.step === 0 ? 'open' : 'answer',
    survivorOk: !!lo.survivorOk,
    antidote: !!lo.solvedAt,
  };
}
// Les dernières phrases de GROKK.EXE (commande ÉCOUTE du terminal)
function shout(text, now = Date.now()) {
  const st = state();
  st.shouts.push({ text, at: now });
  if (st.shouts.length > L.shoutsKept) st.shouts.splice(0, st.shouts.length - L.shoutsKept);
  db.save();
}

// ---------- Tchat : messages corrompus de GROKK.EXE ----------
function chatTick(now = Date.now(), season = true, rnd = Math.random) {
  if (!season || finaleActive(now)) return null;
  const st = state();
  if (now < st.chat.at) return null;
  const c = corruption(now);
  const [a, b] = L.chatEvery;
  st.chat.at = now + (a + rnd() * (b - a)) * 60000 * (1.3 - c * 0.7);
  if (!st.chat.seq && !st.chat.started) { st.chat.started = true; db.save(); return null; } // (pas de message au démarrage)
  const i = st.chat.seq++;
  const days = Math.max(0, Math.ceil((endAt() - now) / 86400000));
  const line = Rules.loreChatLine(i, c, days);
  db.save();
  return line.includes(L.cipher) ? line : Rules.glitchText(line, 0.06 + c * 0.2, rnd);
}

// ---------- Admin ----------
function configure({ finale, endAt: end, noLocks } = {}, now = Date.now()) {
  const st = state();
  if (finale != null) {
    if (!['auto', 'on', 'off'].includes(finale)) throw new Error('Choix invalide (auto, on ou off)');
    st.finale = finale;
    // Déclenchée à la main alors que GROKK.EXE est tombé : la fin commence tout de suite pour tout le monde
    if (finale === 'on' && defeated()) st.fall = { at: now + 3000 };
  }
  if (end !== undefined) {
    if (end === null || end === '') st.endAt = null;
    else {
      const v = Number(end);
      if (!Number.isFinite(v) || v < Date.UTC(2026, 0, 1) || v > Date.UTC(2030, 0, 1)) throw new Error('Date de fin invalide');
      st.endAt = v;
    }
  }
  if (noLocks != null) st.noLocks = !!noLocks;
  db.save();
  return adminView();
}
function adminView(now = Date.now()) {
  const st = state();
  const perStep = Array(STEPS + 1).fill(0);
  for (const u of Object.values(db.state.users)) if (u.character && u.character.lore) perStep[u.character.lore.step || 0] += 1;
  return {
    ...publicView(now),
    finaleMode: st.finale,
    endAtSet: st.endAt,
    noLocks: !!st.noLocks,
    perStep,
    unlocks: Object.fromEntries(Object.keys(L.unlock).map((s) => [s, unlockAt(+s)])),
    solversList: Object.entries(st.solvers).sort((x, y) => x[1] - y[1]).map(([uid, at]) => { const u = db.state.users[uid]; return { name: u ? u.twitchDisplayName || u.username : '?', at }; }),
    firstsList: Object.entries(st.firsts).map(([s, v]) => ({ step: +s, name: v.name, at: v.at })),
    data: !!DATA,
  };
}

// Générique de fin : quelques chiffres de toute l'aventure
function credits() {
  const users = Object.values(db.state.users).filter((u) => u.role === 'player' && u.character && !u.banned);
  const sum = (f) => users.reduce((a, u) => a + (f(u.character) || 0), 0);
  const games = sum((c) => Object.values((c.lifetime && c.lifetime.modes) || {}).reduce((a, m) => a + (m.games || 0), 0));
  return {
    players: users.filter((u) => !u.ghost).length,
    viewers: users.length,
    games,
    chests: sum((c) => c.counters && c.counters.chests),
    fish: sum((c) => c.counters && c.counters.fishCaught),
    damage: sum((c) => c.lifetime && c.lifetime.damageDealt),
    grokk: (db.state.worldBoss && db.state.worldBoss.dealt) || 0,
    solvers: publicView().solvers,
    names: adminView().solversList.slice(0, 12).map((s) => s.name),
  };
}

module.exports = {
  STEPS, FIGHT_STEP, normalize, deriveKey, encrypt, decrypt, build, useData, state, corruption, finaleActive, fallAt, closed, defeated, endAt,
  attempt, fightGate, survivorGate, autoGates, publicView, mine, shout, chatTick, configure, adminView, credits, tries,
};

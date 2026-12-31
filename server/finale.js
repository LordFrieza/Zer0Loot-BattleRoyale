/*
 * La vraie fin de Minilooteur (31 décembre 2026) : quand GROKK.EXE tombe, son dernier râle détruit le site.
 *  - Déclenchement : arm() à la chute du World Boss → db.state.lore.fall = { at } (gardé après un redémarrage) ;
 *    à `at`, les pages ouvertes jouent la fin (public/js/finale.js) et le site ferme (closed()).
 *  - Site fermé : rien n'est effacé. Les pages mènent à /fin.html (écran de fin, « Revoir la fin ») et les routes des
 *    joueurs répondent 410 ; l'admin garde tout (connexion par /index.html?admin=1). « Coupée » rouvre le site.
 *  - Vidéo et musique de la fin : envoyées par l'admin (jamais dans le dépôt), gardées dans DATA_DIR/fin.
 *    Sans elles, finale.js joue une scène de secours et un générique sans musique.
 *  - data() : tout ce que le générique affiche (joueurs, classements, temps forts, succès, enquêteurs, totaux).
 */
const fs = require('fs');
const path = require('path');
const Rules = require('../shared/rules');
const db = require('./db');
const game = require('./game');
const lore = require('./lore');

const DIR = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'fin');
const FILES = {
  film: { file: 'film.mp4', type: 'video/mp4' },
  musique: { file: 'musique.mp3', type: 'audio/mpeg' },
};
const MAX_SIZE = 120 * 1024 * 1024;

// Le World Boss vient de tomber : la fin commence dans LORE.fallDelay secondes (le temps de voir sa chute)
function arm(now = Date.now(), delay = Rules.LORE.fallDelay) {
  const st = lore.state();
  st.fall = { at: now + delay * 1000 };
  db.save();
  return st.fall;
}
const fallAt = () => lore.fallAt();
const closed = (now = Date.now()) => lore.closed(now);
// La fin peut être regardée (fichiers et données du générique) : dès la chute, pour que les pages se préparent
const open = (now = Date.now()) => closed(now) || (!!fallAt() && lore.state().finale !== 'off') || lore.finaleActive(now);

// ---------- Fichiers ----------
function fileOf(slot) {
  const F = FILES[slot];
  if (!F) return null;
  try {
    const p = path.join(DIR, F.file);
    const s = fs.statSync(p);
    return s.size ? { path: p, type: F.type, size: s.size, at: Math.round(s.mtimeMs), url: `/fin/${F.file}?v=${Math.round(s.mtimeMs)}` } : null;
  } catch (e) { return null; }
}
const files = () => Object.fromEntries(Object.keys(FILES).map((k) => { const f = fileOf(k); return [k, f ? f.url : null]; }));
const slotOf = (name) => Object.keys(FILES).find((k) => FILES[k].file === name) || null;
// Reçoit un fichier (corps brut de la requête) : écrit à côté puis renommé, pour ne jamais laisser un fichier à moitié
function receive(slot, req) {
  return new Promise((resolve, reject) => {
    const F = FILES[slot];
    if (!F) { reject(new Error('Fichier inconnu (film ou musique)')); return; }
    fs.mkdirSync(DIR, { recursive: true });
    const tmp = path.join(DIR, `${F.file}.envoi`);
    const out = fs.createWriteStream(tmp);
    let size = 0; let failed = null;
    const fail = (msg) => { if (failed) return; failed = new Error(msg); out.destroy(); fs.rm(tmp, { force: true }, () => reject(failed)); };
    req.on('data', (d) => { size += d.length; if (size > MAX_SIZE) fail('Fichier trop lourd (120 Mo au plus)'); });
    req.on('aborted', () => fail('Envoi interrompu'));
    out.on('error', () => fail('Écriture impossible sur le serveur'));
    out.on('finish', () => {
      if (failed) return;
      const head = Buffer.alloc(12);
      const fd = fs.openSync(tmp, 'r');
      fs.readSync(fd, head, 0, 12, 0);
      fs.closeSync(fd);
      const ok = slot === 'film' ? head.toString('latin1', 4, 8) === 'ftyp' : head.toString('latin1', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
      if (!ok) { fail(slot === 'film' ? 'Ce n\'est pas une vidéo MP4' : 'Ce n\'est pas un MP3'); return; }
      fs.renameSync(tmp, path.join(DIR, F.file));
      resolve({ slot, size, files: files() });
    });
    req.pipe(out);
  });
}
function removeFile(slot) {
  if (!FILES[slot]) throw new Error('Fichier inconnu (film ou musique)');
  fs.rmSync(path.join(DIR, FILES[slot].file), { force: true });
  return { files: files() };
}

// ---------- Données du générique ----------
const nameOf = (u) => u.twitchDisplayName || u.username;
let cache = null;
function data({ describe, boards, now = Date.now() } = {}) {
  if (cache && now - cache.at < 20000 && now >= cache.at) return { ...cache.data, files: files() };
  const st = lore.state();
  const wb = db.state.worldBoss || {};
  const users = Object.values(db.state.users).filter((u) => u.role === 'player' && u.character && !u.banned);
  for (const u of users) game.upgrade(u.character);
  const games = (c) => Object.values((c.lifetime && c.lifetime.modes) || {}).reduce((a, m) => a + (m.games || 0), 0);
  const cnt = (c, k) => (c.counters && c.counters[k]) || 0;
  const life = (c, k) => (c.lifetime && c.lifetime[k]) || 0;
  const sum = (f) => users.reduce((a, u) => a + (Number(f(u.character)) || 0), 0);
  // Les plus actifs en dernier (juste avant les monstres) ; 90 au plus pour tenir dans la musique
  const weight = (u) => u.character.level * 10 + games(u.character) + ((wb.participants || {})[u.id] ? 200 : 0) + (st.solvers[u.id] ? 300 : 0);
  const seen = users.filter((u) => !u.ghost || games(u.character) > 0 || u.character.level > 1);
  const players = seen.sort((a, b) => weight(b) - weight(a)).slice(0, 90).map((u) => ({ id: u.id, ...describe(u) })).reverse();
  const firsts = Object.entries(st.firsts || {}).map(([step, f]) => ({ step: Number(step), name: f.name, at: f.at })).sort((a, b) => a.step - b.step);
  const solvers = Object.entries(st.solvers || {}).map(([uid, at]) => ({ uid, at })).filter((s) => db.state.users[s.uid]).sort((a, b) => a.at - b.at).map((s) => ({ name: nameOf(db.state.users[s.uid]), at: s.at }));
  const heroes = Object.entries(wb.participants || {}).filter(([uid]) => db.state.users[uid]).map(([uid, dealt]) => ({ name: nameOf(db.state.users[uid]), dealt })).sort((a, b) => b.dealt - a.dealt);
  // Les plus grands succès : les plus rares, avec ceux qui les portent
  const real = users.filter((u) => !u.ghost);
  const feats = [];
  for (const a of Rules.ACHIEVEMENTS) {
    const who = real.filter((u) => { try { return Rules.achievementState(u.character, a).done; } catch (e) { return false; } }).map(nameOf);
    if (who.length && who.length <= 3) feats.push({ name: a.name, icon: a.icon || '🏆', desc: a.desc || a.description || '', gold: a.gold || 0, who });
  }
  feats.sort((a, b) => a.who.length - b.who.length || b.gold - a.gold);
  const first = real.filter((u) => u.createdAt).sort((a, b) => a.createdAt - b.createdAt)[0];
  const best = (f) => { let r = null; for (const u of real) { const v = Number(f(u.character)) || 0; if (v > 0 && (!r || v > r.value)) r = { name: nameOf(u), value: v }; } return r; };
  const out = {
    ...lore.credits(),
    startedAt: first ? first.createdAt : null,
    endedAt: fallAt() || lore.endAt(),
    defeated: !!wb.defeatedAt,
    players, heroes, solversTimes: solvers, firsts,
    last: st.lastFight || null,
    boss: { maxHp: wb.maxHp || 0, battles: wb.battles || 0, defeatedAt: wb.defeatedAt || null },
    boards: Object.fromEntries(Object.entries(boards || {}).map(([k, rows]) => [k, rows.slice(0, 3).map((r) => ({ name: r.name, value: r.value, cls: r.cls }))])),
    feats: feats.slice(0, 14),
    best: {
      playTime: best((c) => life(c, 'playTime')), kills: best((c) => c.record && c.record.kills), wins: best((c) => c.record && c.record.wins),
      casinoBest: best((c) => life(c, 'casinoBest')), species: best((c) => cnt(c, 'fishSpecies')), damage: best((c) => life(c, 'maxDamage')), secrets: best((c) => cnt(c, 'mapSecrets')), level: best((c) => c.level),
    },
    totals: {
      heroes: real.length, viewers: users.length, games: sum(games), playTime: sum((c) => life(c, 'playTime')), kills: sum((c) => c.record && c.record.kills),
      chests: sum((c) => cnt(c, 'chests')), legendary: sum((c) => c.lootStats && c.lootStats.legendaire), fish: sum((c) => cnt(c, 'fishCaught')), damage: sum((c) => life(c, 'damageDealt')),
      gold: sum((c) => c.gold), wagered: sum((c) => life(c, 'casinoWagered')), pets: sum((c) => c.pets && c.pets.list && c.pets.list.length),
    },
  };
  cache = { at: now, data: out };
  return { ...out, files: files() };
}
const forget = () => { cache = null; };

module.exports = { FILES, DIR, arm, fallAt, closed, open, fileOf, files, slotOf, receive, removeFile, data, forget };

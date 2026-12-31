/*
 * Zer0Loot Battle Royale — serveur principal.
 */
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const db = require('./db');
const game = require('./game');
const twitch = require('./twitch');
const { Battle } = require('./battle');
const market = require('./market');
const casino = require('./casino');
const fishing = require('./fishing');
const chat = require('./chat');
const pond = require('./pond');
const worldboss = require('./worldboss');
const lore = require('./lore');
const finale = require('./finale');
const xmas = require('./xmas');
const worldmap = require('./worldmap');
const mailer = require('./mailer');
const account = require('./account');
const survivor = require('./survivor');
const housing = require('./housing');
const schedule = require('./schedule');
const { Bets } = require('./bets');
const Rules = require('../shared/rules');
const FrameSync = require('../shared/framesync');

const PORT = Number(process.env.PORT) || 3000;
const COOKIE = 'zl_session';
const SESSION_TTL = 30 * 24 * 3600 * 1000;

db.load();

// ---------- Comptes & sessions ----------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function checkPassword(password, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

const PRODUCTION = process.env.NODE_ENV === 'production';

function ensureAdmin() {
  const username = process.env.ADMIN_USERNAME || 'admin';
  // En ligne, jamais de mot de passe « admin » : un mot de passe aléatoire est généré et affiché dans les logs.
  const password = process.env.ADMIN_PASSWORD || (PRODUCTION ? crypto.randomBytes(9).toString('base64url') : 'admin');
  let admin = Object.values(db.state.users).find((u) => u.role === 'admin');
  if (!admin) {
    const id = db.newId();
    admin = { id, username, passwordHash: hashPassword(password), role: 'admin', createdAt: Date.now() };
    db.state.users[id] = admin;
    db.flush();
    console.log(`[admin] compte admin créé : ${username}`);
    if (PRODUCTION && !process.env.ADMIN_PASSWORD) console.log(`[admin] mot de passe généré : ${password} (définissez ADMIN_PASSWORD pour le choisir)`);
  } else if (process.env.ADMIN_PASSWORD) {
    admin.username = username;
    admin.passwordHash = hashPassword(password);
    db.save();
  }
  if (!process.env.ADMIN_PASSWORD && !PRODUCTION) {
    console.log('[admin] ⚠️  mot de passe admin par défaut (admin/admin). Définissez ADMIN_PASSWORD en production.');
  }
}
ensureAdmin();

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i <= 0) return;
    const raw = part.slice(i + 1).trim();
    // Un cookie mal encodé (%E0%A4%A…) ne doit jamais faire planter le serveur : on garde la valeur brute.
    let value = raw;
    try { value = decodeURIComponent(raw); } catch { /* valeur brute */ }
    out[part.slice(0, i).trim()] = value;
  });
  return out;
}

function userFromCookie(header) {
  const token = parseCookies(header)[COOKIE];
  const session = token && db.state.sessions[token];
  if (!session || session.expires < Date.now()) return null;
  const user = db.state.users[session.userId];
  return user && !user.banned ? user : null;
}

function createSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  db.state.sessions[token] = { userId: user.id, expires: Date.now() + SESSION_TTL };
  db.save();
  const secure = PRODUCTION ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL / 1000}${secure}`);
}

// ---------- Application ----------

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const battle = new Battle();
const bets = new Bets(battle);

// Paris restés en cours lors d'un arrêt du serveur : la bataille est perdue, on rembourse.
const leftover = bets.refundAll();
if (leftover.length) console.log(`[paris] ${leftover.length} pari(s) remboursé(s) après redémarrage`);

// Mode Solo : une partie interrompue par un redémarrage rend son énergie (ou sa Clé de boss).
function refundSoloRuns() {
  let n = 0;
  for (const u of Object.values(db.state.users)) {
    const c = u.character;
    if (!c || !c.soloActive) continue;
    if (c.soloActive.kind === 'boss') game.addKeys(c, Rules.SOLO.keyCost);
    else game.addEnergy(c, 1);
    c.soloActive = null;
    n += 1;
  }
  if (n) { db.save(); console.log(`[solo] ${n} partie(s) solo interrompue(s) : énergie rendue`); }
  return n;
}
refundSoloRuns();
// Survivor : une partie interrompue par un redémarrage rend ses golds.
{
  const n = survivor.refundActive();
  if (n) console.log(`[survivor] ${n} partie(s) interrompue(s) : golds rendus`);
}

function queueView() {
  return { ...battle.publicQueue(), bets: bets.summary() };
}

// Derrière l'hébergeur (Fly.io…), le HTTPS est géré par un proxy.
app.set('trust proxy', 1);
app.use(express.json());

app.get('/healthz', (req, res) => res.json({ ok: true }));
/*
 * Site détruit par le dernier râle de GROKK.EXE (server/finale.js) : les pages mènent à l'écran de fin et les actions des
 * joueurs sont refusées. L'admin garde tout (connexion : /index.html?admin=1) et rien n'est effacé.
 */
const AFTER_END = ['/api/lore', '/api/lore/credits', '/api/me', '/api/login', '/api/logout', '/api/season'];
app.use((req, res, next) => {
  if (!finale.closed()) return next();
  const u = userFromCookie(req.headers.cookie);
  if (u && u.role === 'admin') return next();
  const p = req.path;
  if (p.startsWith('/api/')) {
    if (AFTER_END.includes(p) || p.startsWith('/api/drawing/')) return next();
    return res.status(410).json({ error: 'Minilooteur a disparu avec GROKK.EXE…', closed: true });
  }
  const page = p === '/' || p.startsWith('/auth/') || p.startsWith('/account/') || (p.endsWith('.html') && p !== '/fin.html' && p !== '/admin.html');
  if (page && !(req.query.admin !== undefined && (p === '/' || p === '/index.html'))) {
    res.set('Cache-Control', 'no-store');
    return res.redirect(302, '/fin.html');
  }
  next();
});
// Vidéo et musique de la fin : pas avant la chute de GROKK.EXE (sauf pour l'admin, qui répète)
app.get('/fin/:file', (req, res) => {
  const f = finale.fileOf(finale.slotOf(req.params.file));
  const u = userFromCookie(req.headers.cookie);
  if (!f || !(finale.open() || (u && u.role === 'admin'))) return res.status(404).json({ error: 'Rien ici… pour l\'instant.' });
  res.sendFile(f.path, { headers: { 'Content-Type': f.type }, maxAge: '1d' });
});
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/shared', express.static(path.join(__dirname, '..', 'shared')));

app.use((req, res, next) => {
  req.user = userFromCookie(req.headers.cookie);
  next();
});

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Non connecté' });
  next();
}
function requirePlayer(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Non connecté' });
  if (req.user.role !== 'player') return res.status(403).json({ error: 'Réservé aux joueurs' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Réservé à l\'admin' });
  next();
}

// Encapsule une action : erreurs → 400, sauvegarde + notification du joueur.
function action(fn) {
  return (req, res) => {
    try {
      const result = fn(req, res);
      db.save();
      if (req.user && req.user.role === 'player') pushMe(req.user);
      res.json(Object.assign({ ok: true }, result || {}));
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  };
}

function meView(user) {
  const base = {
    id: user.id,
    username: user.username,
    role: user.role,
    twitchLogin: user.twitchLogin || null,
    twitchDisplayName: user.twitchDisplayName || null,
    // Sécurité du compte (visible par le joueur seulement) : adresse liée, vérifiée ou en attente de vérification
    email: user.email || null,
    emailVerified: !!user.emailVerified,
    emailPending: user.emailPending || null,
  };
  if (user.role === 'player') {
    base.character = game.publicCharacter(user);
    base.bet = bets.myBet(user.id);
  }
  return base;
}

function pushMe(user) {
  io.to('user:' + user.id).emit('me', meView(user));
}

app.post('/api/register', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !/^[A-Za-z0-9_\-]{3,20}$/.test(username)) {
    return res.status(400).json({ error: 'Pseudo invalide (3 à 20 caractères : lettres, chiffres, _ ou -)' });
  }
  if (!password || password.length < 6) return res.status(400).json({ error: 'Mot de passe trop court (6 caractères minimum)' });
  const existing = db.findUserByName(username);
  if (existing && !existing.ghost) return res.status(400).json({ error: 'Ce pseudo est déjà pris' });
  const id = db.newId();
  const user = {
    id, username, passwordHash: hashPassword(password), role: 'player',
    twitchLogin: null, createdAt: Date.now(), character: game.newCharacter(),
  };
  db.state.users[id] = user;
  createSession(res, user);
  res.json({ ok: true, me: meView(user) });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = username && Object.values(db.state.users)
    .find((u) => !u.ghost && u.username.toLowerCase() === String(username).toLowerCase());
  if (!user || !checkPassword(String(password || ''), user.passwordHash)) {
    return res.status(400).json({ error: 'Identifiants incorrects' });
  }
  if (user.banned) return res.status(403).json({ error: 'Ce compte a été banni' });
  createSession(res, user);
  res.json({ ok: true, me: meView(user) });
});

app.post('/api/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie)[COOKIE];
  if (token) delete db.state.sessions[token];
  db.save();
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

app.get('/api/me', requireUser, (req, res) => res.json(meView(req.user)));

// Liaison « par pseudo » (sans vérification) : seulement en local, ou si ALLOW_DEV_LINK=1.
// En ligne, elle permettrait de se faire passer pour quelqu'un d'autre et de récupérer son loot.
function devLinkAllowed() {
  if (process.env.ALLOW_DEV_LINK === '1') return true;
  return !PRODUCTION && !twitch.oauthEnabled();
}

app.get('/api/config', (req, res) => {
  res.json({ twitch: twitch.status(), devLink: devLinkAllowed(), mail: mailer.configured(), twitchLogin: twitch.oauthEnabled() });
});

// ---------- Sécurité du compte : e-mail, mot de passe oublié ----------
const siteUrl = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const bad = (res, err, status = 400) => res.status(status).json({ error: err.message || String(err) });
function sendVerifyMail(req, user, token) {
  const url = `${siteUrl(req)}/account/verify?token=${token}`;
  const m = mailer.layout('Confirme ton adresse e-mail', [
    `Bonjour ${user.twitchDisplayName || user.username} !`,
    'Clique sur le bouton pour lier cette adresse à ton compte Minilooteur. Elle servira à récupérer ton compte si tu oublies ton mot de passe.',
    'Le lien est valable 24 h. Si tu n\'as rien demandé, ignore simplement cet e-mail.',
  ], { label: 'Confirmer mon adresse', url });
  return mailer.send({ to: user.emailPending, subject: 'Minilooteur : confirme ton adresse e-mail', ...m });
}
// Lier (ou changer) son adresse : mot de passe demandé ; elle n'est liée qu'après le clic sur le lien reçu
app.post('/api/account/email', requirePlayer, async (req, res) => {
  const user = req.user;
  if (!checkPassword(String(req.body.password || ''), user.passwordHash)) return bad(res, new Error('Mot de passe incorrect'));
  try {
    if (!req.body.email) { account.removeEmail(user); pushMe(user); return res.json({ ok: true, removed: true }); }
    if (!mailer.configured()) throw new Error('L\'envoi d\'e-mails n\'est pas encore activé sur le serveur');
    const token = account.startEmailChange(user, req.body.email);
    await sendVerifyMail(req, user, token);
    pushMe(user);
    res.json({ ok: true, pending: user.emailPending });
  } catch (err) { bad(res, err); }
});
app.post('/api/account/email/resend', requirePlayer, async (req, res) => {
  const user = req.user;
  try {
    if (!user.emailPending) throw new Error('Aucune adresse en attente de confirmation');
    if (user.emailToken && Date.now() - (user.emailToken.exp - account.EMAIL_TTL) < 60 * 1000) throw new Error('Patiente une minute avant de renvoyer l\'e-mail');
    await sendVerifyMail(req, user, account.startEmailChange(user, user.emailPending));
    res.json({ ok: true });
  } catch (err) { bad(res, err); }
});
app.get('/account/verify', (req, res) => {
  try {
    const user = account.verifyEmail(String(req.query.token || ''));
    pushMe(user);
    res.redirect('/character.html?email=ok#perso');
  } catch (err) { res.redirect('/character.html?email=expired#perso'); }
});
// Changer son mot de passe (connecté) : les autres sessions sont fermées
app.post('/api/account/password', requirePlayer, (req, res) => {
  const user = req.user;
  if (!checkPassword(String(req.body.current || ''), user.passwordHash)) return bad(res, new Error('Mot de passe actuel incorrect'));
  const pw = String(req.body.password || '');
  if (pw.length < 6) return bad(res, new Error('Mot de passe trop court (6 caractères minimum)'));
  user.passwordHash = hashPassword(pw);
  const mine = parseCookies(req.headers.cookie)[COOKIE];
  for (const [token, s] of Object.entries(db.state.sessions)) if (s.userId === user.id && token !== mine) delete db.state.sessions[token];
  db.save();
  res.json({ ok: true });
});
// Mot de passe oublié : même réponse que le compte existe ou non (on ne révèle rien) ; e-mail seulement à une adresse
// vérifiée, au plus un toutes les 5 min par compte ; 5 demandes par quart d'heure et par adresse IP.
const forgotHits = new Map();
app.post('/api/password/forgot', async (req, res) => {
  const now = Date.now();
  const ip = req.ip || 'x';
  const hits = (forgotHits.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  if (hits.length >= 5) return bad(res, new Error('Trop de demandes, réessaie dans un quart d\'heure'), 429);
  hits.push(now);
  forgotHits.set(ip, hits);
  const answer = { ok: true, message: 'Si un compte avec une adresse e-mail confirmée correspond, un lien vient d\'y être envoyé (pense à regarder dans les indésirables).' };
  const user = account.findForForgot(req.body.login);
  if (!user || !user.emailVerified || !user.email || user.banned || !mailer.configured()) return res.json(answer);
  const token = account.startReset(user, now);
  if (!token) return res.json(answer);
  const url = `${siteUrl(req)}/?reset=${token}`;
  const m = mailer.layout('Mot de passe oublié', [
    `Bonjour ${user.twitchDisplayName || user.username} !`,
    `Quelqu'un (sans doute toi) a demandé à changer le mot de passe du compte « ${user.username} ».`,
    'Clique sur le bouton pour en choisir un nouveau. Le lien est valable 1 h et ne sert qu\'une fois. Si tu n\'as rien demandé, ignore cet e-mail : ton mot de passe ne change pas.',
  ], { label: 'Choisir un nouveau mot de passe', url });
  try { await mailer.send({ to: user.email, subject: 'Minilooteur : réinitialise ton mot de passe', ...m }); } catch (err) { /* même réponse */ }
  res.json(answer);
});
// Nouveau mot de passe avec un lien (e-mail ou admin) : toutes les sessions sont fermées, puis le joueur est connecté
app.post('/api/password/reset', (req, res) => {
  const user = account.findByReset(String(req.body.token || ''));
  if (!user) return bad(res, new Error('Lien expiré ou déjà utilisé : refais une demande'));
  if (user.banned) return bad(res, new Error('Ce compte a été banni'), 403);
  const pw = String(req.body.password || '');
  if (pw.length < 6) return bad(res, new Error('Mot de passe trop court (6 caractères minimum)'));
  user.passwordHash = hashPassword(pw);
  account.clearReset(user);
  for (const [token, s] of Object.entries(db.state.sessions)) if (s.userId === user.id) delete db.state.sessions[token];
  createSession(res, user);
  res.json({ ok: true, me: meView(user) });
});

// ---------- Personnage ----------

app.post('/api/stats/allocate', requirePlayer, action((req) => {
  game.allocate(req.user.character, req.body.stat);
}));

app.post('/api/chest/buy', requirePlayer, action((req) => {
  game.buyChests(req.user.character, req.body.count);
}));

app.post('/api/chest/open', requirePlayer, action(withLuckPreset((req) => game.openChest(req.user.character))));
app.post('/api/chest/open-gold', requirePlayer, action((req) => game.openGoldChest(req.user.character)));

app.post('/api/recycle', requirePlayer, action((req) => game.recycle(req.user.character, req.body.itemIds)));

// ---------- Classe & forge ----------

app.post('/api/class', requirePlayer, action((req) => game.chooseClass(req.user.character, String(req.body.cls || ''))));

app.post('/api/forge/fuse', requirePlayer, action(withLuckPreset((req) => game.fuse(req.user.character, req.body.itemIds))));
app.post('/api/forge/batch', requirePlayer, action(withLuckPreset((req) => game.fuseBatch(req.user.character, req.body.rarity, req.body.count))));

// ---------- Casino ----------
// Un coup de casino : le résultat est décidé ici ; un gros gain met à jour le fil diffusé à tous.
function casinoAction(fn) {
  return action((req) => {
    game.requireCharter(req.user.character); // (le casino est un mode de jeu : charte acceptée)
    const r = fn(req);
    if (r && r.feed) casinoFeedChanged();
    return r;
  });
}
// Un gros gain du casino : fil des gros gains et annonce dans le tchat du site.
function casinoFeedChanged() {
  io.emit('casino', { feed: casino.feed() });
  const f = casino.feed()[0];
  if (!f || Date.now() - f.at > 5000) return;
  const G = Rules.CASINO.games[f.game];
  const where = G ? `${G.icon} ${G.label}` : 'au casino';
  const text = f.text ? `🎰 ${f.name} décroche ${f.text} (${where}) !` : `🎰 ${f.name} gagne ${f.amount} golds (mise ${f.bet}) à la ${where} !`;
  io.to('chat').emit('chat', { add: chat.system(text, 'casino') });
}
// La salle : quelques joueurs (dont soi) qui se promènent entre les tables, le fil des gros gains et ses parties en cours.
let crowdCache = { at: 0, ids: [] };
app.get('/api/casino', requirePlayer, (req, res) => {
  if (Date.now() - crowdCache.at > 60 * 1000) {
    const pool = Object.values(db.state.users).filter((u) => u.character && !u.banned && u.role === 'player' && (!u.ghost || u.character.record.battles > 0));
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    crowdCache = { at: Date.now(), ids: pool.slice(0, Rules.CASINO.crowdMax).map((u) => u.id) };
  }
  const ids = [req.user.id, ...crowdCache.ids.filter((id) => id !== req.user.id)].slice(0, Rules.CASINO.crowdMax);
  const crowd = ids.map((id) => db.state.users[id]).filter((u) => u && u.character).map((u) => ({
    id: u.id, me: u.id === req.user.id, name: u.twitchDisplayName || u.username, cls: u.character.cls || null, look: lookOf(u), app: appOf(u),
  }));
  res.json({ crowd, feed: casino.feed(), sessions: casino.sessionsOf(req.user) });
});
app.post('/api/casino/slots', requirePlayer, casinoAction((req) => casino.slots(req.user, req.body.bet, !!req.body.ticket)));
app.post('/api/casino/roulette', requirePlayer, casinoAction((req) => casino.roulette(req.user, req.body.bets, !!req.body.ticket)));
app.post('/api/casino/gobelets', requirePlayer, casinoAction((req) => casino.gobelets(req.user, req.body.bet, req.body.cup, !!req.body.ticket)));
app.post('/api/casino/caisse', requirePlayer, casinoAction((req) => casino.caisse(req.user)));
app.post('/api/casino/blackjack/deal', requirePlayer, casinoAction((req) => casino.bjDeal(req.user, req.body.bet, !!req.body.ticket)));
app.post('/api/casino/blackjack/hit', requirePlayer, casinoAction((req) => casino.bjHit(req.user)));
app.post('/api/casino/blackjack/stand', requirePlayer, casinoAction((req) => casino.bjStand(req.user)));
app.post('/api/casino/blackjack/double', requirePlayer, casinoAction((req) => casino.bjDouble(req.user)));
app.post('/api/casino/glace/start', requirePlayer, casinoAction((req) => casino.glaceStart(req.user, req.body.bet, req.body.mines, !!req.body.ticket)));
app.post('/api/casino/glace/pick', requirePlayer, casinoAction((req) => casino.glacePick(req.user, req.body.index)));
app.post('/api/casino/glace/cash', requirePlayer, casinoAction((req) => casino.glaceCash(req.user)));
app.post('/api/casino/heaven/start', requirePlayer, casinoAction((req) => casino.heavenStart(req.user, req.body.bet, req.body.auto, !!req.body.ticket)));
// Interrogée plusieurs fois par seconde pendant la montée : on ne sauvegarde et ne renvoie le personnage qu'à la fin.
app.post('/api/casino/heaven/check', requirePlayer, (req, res) => {
  try {
    const r = casino.heavenCheck(req.user);
    if (r.outcome) {
      db.save();
      pushMe(req.user);
      if (r.feed) casinoFeedChanged();
    }
    res.json({ ok: true, ...r });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.post('/api/casino/heaven/cash', requirePlayer, casinoAction((req) => casino.heavenCash(req.user)));
app.post('/api/casino/chaton/start', requirePlayer, casinoAction((req) => casino.chatonStart(req.user, req.body.bet, !!req.body.ticket)));
app.post('/api/casino/chaton/jump', requirePlayer, casinoAction((req) => casino.chatonJump(req.user)));
app.post('/api/casino/chaton/cash', requirePlayer, casinoAction((req) => casino.chatonCash(req.user)));
// ---------- Pêche ----------
// Lancer et ferrer ne changent pas le personnage (pas de sauvegarde) ; la prise passe par action() (sauvegarde + « me »).
function light(fn) {
  return (req, res) => {
    try { res.json({ ok: true, ...fn(req) }); } catch (err) { res.status(400).json({ error: err.message }); }
  };
}
// Étapes du lancer (silhouette, touches, bouchon qui coule, prise ratée) envoyées en direct, jamais à l'avance.
// Étapes du lancer envoyées en direct au pêcheur ; une touche ratée se voit aussi sur l'étang et dans le salon Pêche.
fishing.setNotify((userId, ev) => {
  io.to('user:' + userId).emit('fishing', ev);
  if (ev.k === 'miss' && db.state.users[userId]) {
    pond.act(userId, 'miss');
    fishLine(db.state.users[userId], 'a raté une touche… 💨', 'fishmiss');
  }
});
// Étang partagé (server/pond.js) : liste des pêcheurs et actions, envoyées à la room socket de l'étang.
pond.init({
  emit: (id, event, data) => io.to('pond:' + id).emit(event, data),
  describe: (user) => {
    const c = user.character;
    const P = c.pets;
    const pet = P && P.list && P.list.find((x) => x.id === P.active);
    return { name: user.twitchDisplayName || user.username, cls: c.cls || null, level: c.level, title: game.titleOf(c), look: lookOf(user), app: appOf(user), pet: pet ? game.petLook(pet) : null, boat: { ...((c.boat && c.boat.equip) || Rules.BOAT_DEFAULT) }, streak: (c.fishing && c.fishing.streak) || 0 };
  },
});
const fishSize = (x) => (x >= 100 ? `${String(Math.round(x) / 100).replace('.', ',')} m` : `${String(Math.round(x * 10) / 10).replace('.', ',')} cm`);
// Ligne d'action dans le salon Pêche (`keep` : gardée dans l'historique, sinon seulement diffusée).
function fishLine(user, text, kind, keep = false, extra = {}) {
  io.to('chat').emit('chat', { add: chat.activity(user, text, kind, 'peche', keep, extra) });
}
function fishSys(text, kind = 'fish') {
  io.to('chat').emit('chat', { add: chat.system(text, kind, 'peche') });
}
app.post('/api/fishing/cast', requirePlayer, light((req) => {
  game.requireCharter(req.user.character);
  const r = fishing.cast(req.user);
  pond.act(req.user.id, 'cast');
  return r;
}));
app.post('/api/fishing/hook', requirePlayer, light((req) => {
  const r = fishing.hook(req.user, req.body.id);
  if (r.hooked) pond.act(req.user.id, 'reel');
  else {
    pond.act(req.user.id, 'escape', { reason: r.reason });
    fishLine(req.user, r.reason === 'tot' ? 'a ferré trop tôt, la prise a filé 💨' : 'a ferré trop tard… 💨', 'fishmiss');
  }
  return r;
}));
app.post('/api/fishing/stop', requirePlayer, light((req) => {
  const r = fishing.stop(req.user);
  pond.act(req.user.id, 'stop');
  return r;
}));
// Boutique du ponton : appâts (consommés au lancer) et pièces de barque
app.post('/api/fishing/bait/buy', requirePlayer, action((req) => fishing.buyBait(req.user, String(req.body.id || ''), req.body.n || 1)));
app.post('/api/fishing/bait/use', requirePlayer, action((req) => fishing.useBait(req.user, req.body.id == null ? null : String(req.body.id))));
app.post('/api/fishing/boat/buy', requirePlayer, action((req) => { const r = fishing.buyBoatPart(req.user, String(req.body.part || ''), String(req.body.id || '')); pondRefresh(req.user); return r; }));
app.post('/api/fishing/boat/equip', requirePlayer, action((req) => { const r = fishing.equipBoatPart(req.user, String(req.body.part || ''), String(req.body.id || '')); pondRefresh(req.user); return r; }));
// Météo de la pêche : celle du moment et le planning d'aujourd'hui et de demain (heure de Paris)
app.get('/api/fishing/weather', (req, res) => res.json({ now: Date.now(), weather: Rules.fishWeather(Date.now()), plan: Rules.fishWeatherPlan(Date.now()) }));
app.get('/api/fishing/contest', requirePlayer, (req, res) => res.json(fishing.contestView(Date.now(), req.user.id)));
// Une prise peut changer le classement des pêcheurs : diffusion au plus toutes les 10 s.
let fishBoardAt = 0;
let fishBoardTimer = null;
function fishBoard() {
  if (fishBoardTimer) return;
  const wait = Math.max(0, fishBoardAt + 10000 - Date.now());
  fishBoardTimer = setTimeout(() => { fishBoardTimer = null; fishBoardAt = Date.now(); io.emit('leaderboard', leaderboard()); }, wait);
  if (fishBoardTimer.unref) fishBoardTimer.unref();
}
app.post('/api/fishing/land', requirePlayer, action((req) => {
  fishTick();
  const r = fishing.land(req.user, req.body.id, req.body.toggles);
  const who = req.user.twitchDisplayName || req.user.username;
  const F = r.kind === 'fish' && Rules.FISH[r.id];
  if (r.escaped) {
    pond.act(req.user.id, 'escape', { reason: r.reason, lost: r.lost });
    const big = r.lost && r.lost !== 'commun';
    fishLine(req.user, r.lost === 'tresor' ? 'a laissé filer un trésor en pleine remontée ! 😱' : big ? `a perdu un poisson ${Rules.RARITY_INFO[r.lost].label.toLowerCase()} en pleine remontée 😱` : 'a laissé filer un poisson 😩', 'fishlost', false, { rarity: r.lost });
    return r;
  }
  if (r.kind === 'fish') {
    fishBoard();
    pond.act(req.user.id, 'catch', { fish: { id: r.id, size: r.size } });
    const tags = `${r.isNew ? ' 🆕' : ''}${r.record ? ' 🏆 record' : ''}${F.weather ? ` ${Rules.FISH_WEATHER.kinds[F.weather].icon}` : ''}`;
    fishLine(req.user, `a pêché ${F.name} (${fishSize(r.size)})${tags}`, 'fishcatch', ['rare', 'epique', 'legendaire'].includes(F.rarity), { fish: { id: r.id, size: r.size, rarity: F.rarity } });
    // Série de prises : annoncée tous les 25 poissons d'affilée
    if (r.streak && r.streak % 25 === 0) fishLine(req.user, `enchaîne ${r.streak} poissons d'affilée sans en rater un ! 🔥`, 'fishstreak', true);
    if (r.contest && r.contest.lead) fishSys(`🏆 ${who} prend la tête du concours du jour : ${F.name} de ${fishSize(r.size)} !`, 'contest');
  } else {
    pond.act(req.user.id, 'catch', { treasure: { icon: r.lot.icon, label: r.lot.label } });
    fishLine(req.user, `a remonté un trésor : ${r.lot.icon} ${r.lot.label} !`, 'fishtreasure', true);
  }
  // Les plus belles prises sont aussi annoncées dans le salon Général
  if (F && F.rarity === 'legendaire') io.to('chat').emit('chat', { add: chat.system(`🎣 ${who} a pêché ${F.name}, une créature légendaire de ${String(r.size).replace('.', ',')} cm !`, 'fish') });
  if (r.kind === 'treasure' && r.lot && r.lot.cosmetic) io.to('chat').emit('chat', { add: chat.system(`🎣 ${who} a remonté la Canne à pêche légendaire !`, 'fish') });
  return r;
}));
// Toutes les 5 s (start()) : bancs de poissons qui arrivent, concours du jour qui change de jour (lots par courrier).
function fishTick(now = Date.now()) {
  for (const s of pond.tick(now)) {
    const multi = (pond.view(s.pond) || {}).ponds > 1;
    fishSys(`🐟✨ Un banc de poissons passe sur l'étang${multi ? ` n°${s.pond}` : ''} ! Pendant ${Rules.FISHING.school.duration} s, les poissons rares et les trésors mordent deux fois plus.`, 'school');
  }
  const roll = fishing.contestRollover(now);
  if (roll) {
    const F = Rules.FISH[roll.species];
    if (roll.winners.length) {
      const text = `🏆 Concours de pêche du ${roll.day} (${F.name}) : ${roll.winners.map((w) => `${['🥇', '🥈', '🥉'][w.rank - 1]} ${w.name} (${fishSize(w.size)})`).join(', ')} !`;
      announceSite(text, 'contest');
      fishSys(text, 'contest');
    }
    for (const w of roll.winners) if (db.state.users[w.uid]) notifyMail(db.state.users[w.uid]);
    fishSys(`🎣 Nouveau concours du jour : la plus grande ${F.name} l'emporte !`, 'contest');
  }
  return roll;
}
app.post('/api/casino/course', requirePlayer, casinoAction((req) => casino.course(req.user, req.body.bet, req.body.demon, !!req.body.ticket)));

// ---------- Tchat ----------
// Tout le monde lit (l'arène en direct aussi, sans compte) ; seuls les joueurs écrivent. Chaque message part à tous (`chat`).
app.get('/api/chat', (req, res) => res.json({ messages: chat.history(), rooms: chat.rooms(), online: onlineView() }));
app.post('/api/chat', requirePlayer, (req, res) => {
  try {
    const r = chat.send(req.user, req.body.text, Date.now(), req.body.room || 'general');
    if (r.message) io.to('chat').emit('chat', { add: r.message });
    res.json({ ok: true, ...r });
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.post('/api/admin/chat/delete', requireAdmin, action((req) => { const r = chat.remove(req.body.id); io.to('chat').emit('chat', { del: r.deleted }); return r; }));
app.post('/api/admin/chat/clear', requireAdmin, action((req) => { const r = chat.clear(req.body.room || null); io.to('chat').emit('chat', { clear: true, room: r.room }); return r; }));
app.post('/api/admin/chat/mute', requireAdmin, action((req) => chat.mute(db.state.users[req.body.userId], req.body.minutes)));
// Joueurs connectés (au moins un onglet du site ouvert) : nombre et pseudos, pour le tchat
const online = new Map(); // userId → nombre de connexions
function onlineView() {
  const names = [...online.keys()].map((id) => db.state.users[id]).filter((u) => u && u.role === 'player').map((u) => u.twitchDisplayName || u.username);
  return { n: names.length, names: names.sort((a, b) => a.localeCompare(b)).slice(0, 60) };
}

// ---------- Survivor ----------
// La partie tourne côté serveur (survivor.tickAll, branché dans start()) ; la position arrive par socket (`sv:pos`).
app.get('/api/survivor', requirePlayer, (req, res) => {
  res.json({ ...survivor.stateOf(req.user), board: survivor.leaderboard(req.user.id) });
});
app.post('/api/survivor/start', requirePlayer, action((req) => {
  game.requireCharter(req.user.character);
  const run = survivor.start(req.user, req.body.starter);
  return { frame: run.frame() };
}));
app.post('/api/survivor/choose', requirePlayer, (req, res) => {
  try {
    const r = survivor.current(req.user.id);
    const o = r.run.choose(req.body.index, req.body.id);
    r.seen = Date.now();
    res.json({ ok: true, chosen: o, frame: r.run.frame() });
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.post('/api/survivor/reroll', requirePlayer, (req, res) => {
  try {
    const r = survivor.current(req.user.id);
    r.run.reroll();
    res.json({ ok: true, frame: r.run.frame() });
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.post('/api/survivor/pause', requirePlayer, (req, res) => {
  try {
    survivor.setPause(req.user.id, !!req.body.on);
    res.json({ ok: true });
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.post('/api/survivor/abandon', requirePlayer, action((req) => {
  const result = survivor.abandon(req.user.id);
  if (result && lore.survivorGate(req.user, result)) { result.lore = true; loreChanged(req.user); }
  return { result };
}));
app.post('/api/survivor/meta', requirePlayer, action((req) => survivor.buyMeta(req.user.character, String(req.body.id || ''))));
app.post('/api/survivor/unlock', requirePlayer, action((req) => survivor.buyUnlock(req.user.character, String(req.body.kind || ''), String(req.body.id || ''))));
app.post('/api/survivor/enabled', requirePlayer, action((req) => survivor.setEnabled(req.user.character, String(req.body.id || ''), req.body.on !== false)));
app.post('/api/survivor/starter', requirePlayer, action((req) => survivor.setStarter(req.user.character, String(req.body.id || ''))));
// ---------- Maison ----------
app.get('/api/house', requirePlayer, (req, res) => {
  const H = req.user.character.house;
  res.json({ house: housing.publicHouse(req.user, req.user, appOf, lookOf), owned: H.owned, opts: H.opts, mailDue: Rules.houseMailDue(H.mailAt), mailAt: H.mailAt, emeralds: req.user.character.emeralds });
});
app.get('/api/houses', requirePlayer, (req, res) => res.json({ houses: housing.listHouses(req.query.q, appOf, lookOf) }));
app.get('/api/house/:id', requirePlayer, (req, res) => {
  const owner = db.state.users[req.params.id];
  if (!owner || !owner.character || owner.banned || owner.role !== 'player') return res.status(404).json({ error: 'Maison introuvable' });
  housing.visit(owner, req.user);
  db.save();
  res.json({ house: housing.publicHouse(owner, req.user, appOf, lookOf) });
});
app.post('/api/house/buy', requirePlayer, action((req) => housing.buyFurniture(req.user.character, String(req.body.id || ''), req.body.count)));
app.post('/api/house/layout', requirePlayer, action((req) => housing.saveLayout(req.user.character, req.body.placed)));
app.post('/api/house/style', requirePlayer, action((req) => housing.setStyle(req.user.character, String(req.body.part || ''), String(req.body.id || ''))));
app.post('/api/house/upgrade', requirePlayer, action((req) => housing.upgradeSize(req.user.character)));
app.post('/api/house/mail', requirePlayer, action((req) => housing.collectMail(req.user.character)));
app.post('/api/house/:id/like', requirePlayer, action((req) => housing.toggleLike(req.user, req.params.id)));

// Images et fin de partie, envoyées à la room du joueur.
function survivorTick() {
  survivor.tickAll(
    (userId, frame) => io.to('user:' + userId).emit('svFrame', frame),
    (userId, result) => {
      const user = db.state.users[userId];
      if (user && lore.survivorGate(user, result)) { result.lore = true; loreChanged(user); }
      io.to('user:' + userId).emit('svEnd', result);
      if (user) pushMe(user);
      io.emit('svBoard');
    },
  );
}

app.post('/api/forge/reroll', requirePlayer, action((req) => game.reroll(req.user.character, req.body.itemId, req.body.line)));
app.post('/api/forge/alchemy', requirePlayer, action((req) => game.alchemy(req.user.character, req.body.itemId, req.body.line, req.body.sacrificeId)));

app.post('/api/look', requirePlayer, action((req) => {
  game.setLook(req.user.character, String(req.body.part || ''), req.body.value === null || req.body.value === undefined ? null : String(req.body.value));
}));

// World Boss et saison de Noël (barre de vie du haut du site, décor de décembre)
// ---------- Lore de la fin : GROKK.EXE, corruption, énigme de l'Archiviste, fin du monde (server/lore.js) ----------
function loreChanged(user) {
  io.to('user:' + user.id).emit('loreMe', lore.mine(user));
}
// Premier à atteindre une étape : annonce dans le tchat du site ; antidote injecté : annonce partout
function loreFirst(user, r) {
  const name = user.twitchDisplayName || user.username;
  if (r.solved) {
    announce(`🛡️ ${name} a injecté l'antidote ! GROKK.EXE vacille… (${lore.publicView().solvers} enquêteur${lore.publicView().solvers > 1 ? 's' : ''} ont percé le secret de l'Archiviste)`);
    io.emit('lore', lore.publicView());
  } else if (r.first && r.step > 1) announceSite(`🕵️ ${name} est le premier à atteindre le fragment ${r.step} du journal de l'Archiviste…`, 'grokk');
}
app.get('/api/lore', (req, res) => {
  const user = userFromCookie(req.headers.cookie);
  const out = lore.publicView();
  if (user && user.role === 'player' && user.character) {
    const auto = lore.autoGates(user, Date.now(), worldboss.season());
    if (auto) loreFirst(user, auto);
    out.me = lore.mine(user);
  }
  res.json(out);
});
app.post('/api/lore/answer', requirePlayer, async (req, res) => {
  try {
    const r = await lore.attempt(req.user, req.body.word);
    if (r.ok && r.step) {
      if (r.step === lore.FIGHT_STEP) { const auto = lore.autoGates(req.user, Date.now(), worldboss.season()); if (auto) Object.assign(r, auto); }
      loreFirst(req.user, r);
      pushMe(req.user);
    }
    res.json({ ok: true, ...r, me: lore.mine(req.user) });
  } catch (err) { res.status(400).json({ error: err.message }); }
});
app.get('/api/lore/shouts', requirePlayer, (req, res) => res.json({ shouts: lore.state().shouts }));
// Générique de fin : seulement une fois la fin du monde venue
app.get('/api/lore/credits', (req, res) => {
  const admin = req.user && req.user.role === 'admin'; // (l'admin peut répéter la fin avant l'heure)
  if (!finale.open() && !admin) return res.status(403).json({ error: 'Pas encore…' });
  res.json(finale.data({ describe: finDescribe, boards: leaderboard() }));
});
// Un joueur dans le générique : sa vraie tenue, son titre et son familier
function finDescribe(u) {
  const c = u.character;
  const pet = c.pets && c.pets.list && (c.pets.list.find((x) => x.id === c.pets.follow) || c.pets.list.find((x) => x.id === c.pets.active));
  return { name: u.twitchDisplayName || u.username, cls: c.cls || null, level: c.level, title: game.titleOf(c), app: appOf(u), look: lookOf(u), pet: pet ? game.petLook(pet) : null };
}
// Fichiers de la fin (vidéo, musique) : envoyés tels quels par l'admin, gardés avec la sauvegarde, jamais dans le dépôt
app.get('/api/admin/fin', requireAdmin, (req, res) => res.json({ files: finale.files(), sizes: Object.fromEntries(Object.keys(finale.FILES).map((k) => { const f = finale.fileOf(k); return [k, f ? f.size : 0]; })) }));
app.put('/api/admin/fin/:slot', requireAdmin, (req, res) => {
  finale.receive(String(req.params.slot), req).then((r) => res.json({ ok: true, ...r }), (err) => res.status(400).json({ error: err.message }));
});
app.delete('/api/admin/fin/:slot', requireAdmin, action((req) => finale.removeFile(String(req.params.slot))));
/*
 * Dernier râle : à l'heure prévue, GROKK.EXE annonce la fin et toutes les pages sont prévenues. Le minuteur est remis au
 * démarrage du serveur (start()) si la chute a eu lieu juste avant un redémarrage.
 */
let fallTimer = null;
function scheduleFall(now = Date.now()) {
  clearTimeout(fallTimer);
  const at = finale.fallAt();
  if (!at || at <= now) return false;
  fallTimer = setTimeout(() => {
    if (!finale.closed()) return;
    loreFinale = true;
    announce(`👾 GROKK.EXE : « ${Rules.LORE.rattle} »`);
    io.emit('lore', lore.publicView());
  }, at - now + 30);
  if (fallTimer.unref) fallTimer.unref();
  return true;
}
app.get('/api/admin/lore', requireAdmin, (req, res) => res.json(lore.adminView()));
app.post('/api/admin/lore', requireAdmin, action((req) => {
  const v = lore.configure({ finale: req.body.finale, endAt: req.body.endAt, noLocks: req.body.noLocks });
  finale.forget();
  scheduleFall();
  io.emit('lore', lore.publicView());
  return { lore: v };
}));
// L'admin fait parler GROKK.EXE (chat Twitch et tchat du site)
app.post('/api/admin/lore/shout', requireAdmin, action((req) => {
  const kind = ['start', 'fight', 'cipher', 'low'].includes(req.body.kind) ? req.body.kind : 'start';
  const text = String(req.body.text || '').trim().slice(0, 200) || Rules.loreTaunt(kind);
  lore.shout(text);
  announce(`👾 GROKK.EXE : « ${text} »`);
  return { text };
}));
// Messages corrompus de GROKK.EXE dans le tchat, et passage à la fin du monde (toutes les minutes, dans start())
let loreFinale = null;
function loreTick(now = Date.now()) {
  const line = lore.chatTick(now, worldboss.season(now));
  if (line) { lore.shout(line, now); announceSite(`👾 ${line}`, 'grokk'); }
  const fin = lore.finaleActive(now);
  if (loreFinale !== null && fin !== loreFinale) io.emit('lore', lore.publicView(now));
  loreFinale = fin;
  return line;
}
app.get('/api/season', (req, res) => res.json({ xmas: worldboss.season(), worldBoss: worldboss.view(battle.mode === 'worldboss' && battle.phase === 'battle' && battle.boss ? battle.boss.hp : null) }));
app.post('/api/admin/worldboss', requireAdmin, action((req) => {
  let v = req.body.reset ? worldboss.reset() : null;
  if (req.body.maxHp != null) v = worldboss.setMaxHp(req.body.maxHp);
  if (req.body.hp != null) v = worldboss.setHp(req.body.hp);
  if (req.body.recount) v = worldboss.recount();
  if (req.body.season) worldboss.setSeason(String(req.body.season));
  v = worldboss.view();
  io.emit('worldBoss', v);
  return { worldBoss: v, xmas: worldboss.season() };
}));
// Émotes du tchat achetées à la boutique ; charte du joueur
app.post('/api/emote/buy', requirePlayer, action((req) => game.buyEmote(req.user.character, String(req.body.id || ''))));
app.post('/api/charter/accept', requirePlayer, action((req) => game.acceptCharter(req.user.character)));
const charterUrl = () => `${(process.env.PUBLIC_URL || '').replace(/\/$/, '')}/charte.html`.replace(/^\/charte/, 'le site, page /charte');
app.post('/api/shop/buy', requirePlayer, action((req) => {
  const it = Rules.COSMETICS[String(req.body.id || '')];
  if (it && it.season === 'xmas' && !worldboss.season()) throw new Error('🎄 Article de Noël : disponible seulement pendant la saison de Noël (décembre)');
  return game.buyCosmetic(req.user.character, String(req.body.id || ''));
}));
// Merveilles de Noël : un clic sur un flocon d'or, une étoile filante ou le Père Grokk en traîneau
app.post('/api/xmas/catch', requirePlayer, action((req) => {
  const r = xmas.catchEvent(req.user, req.body.id);
  if (r.kind === 'santa') announceSite(`🎅 ${req.user.twitchDisplayName || req.user.username} a attrapé le Père Grokk dans son traîneau ! +${Rules.XMAS.santaReward.gold} golds et une arme légendaire !`, 'casino');
  return r;
}));
// Toutes les 5 s (start()) : merveilles de Noël pour les joueurs connectés (saison de décembre)
// ---------- Carte du monde : secrets, cadeaux de Noël, joueurs en direct ----------
app.post('/api/map/secret', requirePlayer, action((req) => worldmap.findSecret(req.user.character, String(req.body.id || ''))));
app.post('/api/map/poke', requirePlayer, action((req) => worldmap.poke(req.user.character, String(req.body.target || ''), worldboss.season())));

// Ce que fait un joueur, d'après ce que le serveur sait déjà (prioritaire sur l'onglet ouvert)
function mapOverride(uid) {
  const user = db.state.users[uid];
  const p = battle.participants.get('u' + uid);
  if (p && ['queue', 'ready', 'battle'].includes(battle.phase)) {
    const M = Rules.GAME_MODES[battle.mode] || {};
    const G = (battle.mode === 'party' || (battle.mode === 'partytour' && battle.phase === 'battle' && battle.party)) && Rules.PARTY.games[battle.partyGame];
    const what = G ? `${G.icon} ${G.label}` : `${M.icon || '⚔️'} ${M.label || 'bataille'}`;
    return { place: 'arene', act: battle.phase === 'battle' ? `en plein combat : ${what}` : `dans la file : ${what}` };
  }
  if (solos.has(uid)) return { place: 'donjon', act: '🕳️ explore le donjon en solo' };
  if (trainings.has(uid)) return { place: 'gym', act: '🏋️ s\'entraîne au gymnase' };
  if (user && user.character && user.character.survivorActive) return { place: 'survivor', act: '🧟 survit dans les terres sauvages' };
  return null;
}
function mapLive() {
  return worldmap.live({
    users: db.state.users,
    placeOfTab: (tab) => Rules.WORLD_MAP.tabPlaces[tab] || null,
    describe: (u) => ({ name: u.twitchDisplayName || u.username, cls: u.character.cls || null, look: lookOf(u), app: appOf(u) }),
    override: mapOverride,
  });
}
let mapLiveSent = '';
function mapTick() {
  const list = mapLive();
  const key = JSON.stringify(list);
  if (key === mapLiveSent) return;
  mapLiveSent = key;
  io.to('map').emit('mapLive', list);
}

function xmasTick(now = Date.now()) {
  if (finale.closed(now)) return null;
  const sent = xmas.tick([...online.keys()], worldboss.season(now), now, 5);
  for (const { uid, event } of sent) {
    if (uid) io.to('user:' + uid).emit('xmasEvent', xmas.publicEvent(event));
    else io.emit('xmasEvent', xmas.publicEvent(event));
  }
  return sent;
}
app.post('/api/drawing', requirePlayer, action((req) => game.setDrawing(req.user.character, req.body.pixels)));

// Visage dessiné d'un joueur (public : l'arène le récupère une fois puis le garde en cache).
app.get('/api/drawing/:id', (req, res) => {
  const user = db.state.users[req.params.id];
  const c = user && user.character;
  if (!c || !c.drawing || user.banned) return res.status(404).json({ error: 'Aucun dessin' });
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({ pixels: c.drawing, ver: c.drawingVer });
});

app.post('/api/equip', requirePlayer, action((req) => {
  game.equip(req.user.character, req.body.itemId);
}));

app.post('/api/item/lock', requirePlayer, action((req) => game.toggleLock(req.user.character, String(req.body.itemId || ''))));

// ---------- Familiers (onglet Familier) ----------
app.post('/api/pet/active', requirePlayer, action((req) => game.setActivePet(req.user.character, String(req.body.id || ''))));
app.post('/api/pet/action', requirePlayer, action((req) => game.petAction(req.user.character, String(req.body.kind || ''))));
app.post('/api/pet/feed', requirePlayer, action((req) => game.feedPet(req.user.character, String(req.body.food || ''))));
app.post('/api/pet/food/buy', requirePlayer, action((req) => game.buyPetFood(req.user.character, String(req.body.food || ''), req.body.count)));
app.post('/api/pet/enclos/buy', requirePlayer, action((req) => game.buyEnclos(req.user.character, String(req.body.item || ''))));
app.post('/api/pet/collect', requirePlayer, action((req) => game.collectFinds(req.user.character)));
app.post('/api/pet/rename', requirePlayer, action((req) => game.renamePet(req.user.character, String(req.body.id || ''), req.body.name)));
app.post('/api/pet/skin', requirePlayer, action((req) => game.setPetSkin(req.user.character, String(req.body.id || ''), req.body.skin ? String(req.body.skin) : null)));
app.post('/api/pet/follow', requirePlayer, action((req) => game.setPetFollow(req.user.character, req.body.id ? String(req.body.id) : null)));

// « Tout vu » (bouton du coffre personnel) : toutes les marques « Nouveau ! » retirées d'un coup, fiche renvoyée
app.post('/api/items/seen-all', requirePlayer, action((req) => ({ seen: game.markAllSeen(req.user.character) })));

// Badge « Nouveau ! » vu (survol) : sauvegardé sans renvoyer la fiche (le client a déjà retiré le badge).
app.post('/api/items/seen', requirePlayer, (req, res) => {
  try {
    const seen = game.markSeen(req.user.character, req.body.ids);
    if (seen) db.save();
    res.json({ ok: true, seen });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/unequip', requirePlayer, action((req) => {
  game.unequip(req.user.character, req.body.slot);
}));

// ---------- Presets d'équipement ----------

app.post('/api/preset/save', requirePlayer, action((req) => game.savePreset(req.user.character, req.body.name, req.body.id || null)));
app.post('/api/preset/apply', requirePlayer, action((req) => game.applyPreset(req.user.character, String(req.body.id || ''))));
app.post('/api/preset/delete', requirePlayer, action((req) => game.deletePreset(req.user.character, String(req.body.id || ''))));
// ---------- Calendrier de l'Avent ----------
app.post('/api/advent/open', requirePlayer, action((req) => game.openAdvent(req.user.character)));

app.post('/api/preset/role', requirePlayer, action((req) => game.setPresetRole(req.user.character, String(req.body.id || ''), String(req.body.role || ''))));

// ---------- Consommables ----------

app.post('/api/consumable/buy', requirePlayer, action((req) => game.buyConsumable(req.user.character, String(req.body.id || ''), req.body.count)));
app.post('/api/consumable/equip', requirePlayer, action((req) => {
  game.equipConsumable(req.user.character, req.body.id === null || req.body.id === undefined ? null : String(req.body.id));
}));

// ---------- Arbre de compétences ----------

app.post('/api/talent/learn', requirePlayer, action((req) => game.learnTalent(req.user.character, String(req.body.id || ''))));
app.post('/api/talent/extra', requirePlayer, action((req) => game.learnTalentExtra(req.user.character, String(req.body.id || ''))));
app.post('/api/tactics', requirePlayer, action((req) => game.setTactics(req.user.character, req.body || {})));
app.post('/api/techs', requirePlayer, action((req) => game.setTechniques(req.user.character, req.body.techs)));
app.post('/api/stats/reset', requirePlayer, action((req) => game.resetStats(req.user.character)));
app.post('/api/stats/respec', requirePlayer, action((req) => game.respecStats(req.user.character, req.body.stats)));
app.post('/api/talent/reset', requirePlayer, action((req) => game.resetTalents(req.user.character)));

// ---------- Liaison Twitch ----------

const oauthStates = new Map();

function redirectUri(req) {
  const base = process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`;
  return base.replace(/\/$/, '') + '/auth/twitch/callback';
}

app.get('/auth/twitch', (req, res) => {
  if (!req.user || req.user.role !== 'player') return res.redirect('/');
  if (!twitch.oauthEnabled()) return res.redirect('/character.html?twitch=disabled');
  const state = crypto.randomBytes(16).toString('hex');
  oauthStates.set(state, { userId: req.user.id, expires: Date.now() + 10 * 60 * 1000 });
  res.redirect(twitch.authorizeUrl(redirectUri(req), state));
});

// Se connecter avec Twitch (sans mot de passe) : pour les comptes dont le Twitch est déjà lié
app.get('/auth/twitch/login', (req, res) => {
  if (!twitch.oauthEnabled()) return res.redirect('/?twitch=disabled');
  const state = crypto.randomBytes(16).toString('hex');
  oauthStates.set(state, { login: true, expires: Date.now() + 10 * 60 * 1000 });
  res.redirect(twitch.authorizeUrl(redirectUri(req), state));
});

app.get('/auth/twitch/callback', async (req, res) => {
  const entry = oauthStates.get(req.query.state);
  oauthStates.delete(req.query.state);
  if (entry && entry.login) {
    if (entry.expires < Date.now() || !req.query.code) return res.redirect('/?twitch=error');
    try {
      const profile = await twitch.exchangeCode(req.query.code, redirectUri(req));
      const user = twitchAccount(profile);
      if (!user) return res.redirect('/?twitch=nouser');
      if (user.banned) return res.redirect('/?twitch=banned');
      createSession(res, user);
      return res.redirect('/character.html');
    } catch (err) { return res.redirect('/?twitch=error'); }
  }
  if (!entry || entry.expires < Date.now() || !req.query.code) return res.redirect('/character.html?twitch=error');
  const user = db.state.users[entry.userId];
  if (!user) return res.redirect('/');
  try {
    const profile = await twitch.exchangeCode(req.query.code, redirectUri(req));
    game.linkTwitch(user, profile.login, profile.displayName, profile.id);
    pushMe(user);
    res.redirect('/character.html?twitch=ok');
  } catch (err) {
    res.redirect('/character.html?twitch=error&msg=' + encodeURIComponent(err.message));
  }
});

// Compte (avec mot de passe, pas un fantôme) dont ce Twitch est lié
function twitchAccount(profile) {
  return Object.values(db.state.users).find((u) => u.role === 'player' && !u.ghost && u.passwordHash
    && ((profile.id && u.twitchId === profile.id) || (u.twitchLogin && u.twitchLogin === String(profile.login).toLowerCase()))) || null;
}

// Mode développement : liaison en tapant son pseudo (si l'OAuth Twitch n'est pas configuré).
app.post('/api/twitch/link-dev', requirePlayer, action((req) => {
  if (!devLinkAllowed()) throw new Error('Utilisez la connexion Twitch');
  const login = String(req.body.login || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,25}$/.test(login)) throw new Error('Pseudo Twitch invalide');
  game.linkTwitch(req.user, login, req.body.login.trim());
}));

app.post('/api/twitch/unlink', requirePlayer, action((req) => {
  req.user.twitchLogin = null;
  req.user.twitchDisplayName = null;
  req.user.twitchId = null;
}));

// ---------- File d'attente & bataille ----------

function lookOf(user) {
  const look = {};
  for (const [slot, item] of Object.entries(user.character.equipment)) if (item) look[slot] = item.rarity;
  return look;
}

/*
 * Apparence envoyée aux clients : le dessin n'est pas envoyé à chaque frame, seulement une référence
 * « id.version » que l'arène résout une fois via /api/drawing/:id.
 */
function appOf(user) {
  const c = user.character;
  const app = { ...c.look };
  app.drawing = c.look.drawing && c.drawing ? `${user.id}.${c.drawingVer}` : null;
  return app;
}

function participantFromUser(user) {
  const c = user.character;
  const spec = Rules.specOf(c.cls, c.talents || []);
  return {
    key: 'u' + user.id,
    userId: user.id,
    name: user.twitchDisplayName || user.username,
    level: c.level,
    cls: c.cls || null,
    spec: spec ? { label: spec.spec, icon: spec.icon } : null,
    title: game.titleOf(c),
    app: appOf(user),
    stats: game.derived(c),
    power: game.powerOf(c), // puissance : récompenses équilibrées des modes PvP
    look: lookOf(user),
    ult: Rules.ultOf(c.cls, c.talents || []), // ultime de l'arbre de compétences (null s'il n'en a pas)
    consumable: c.consumableSlot || null, // potion équipée pour cette partie
    tactics: c.tactics || null, // style de combat (posture, cible, recul)
    techs: c.techs || [], // techniques signature
    pet: petFollowOf(c), // compagnon de combat (familier débloqué) : purement cosmétique
    antidote: !!(c.lore && c.lore.solvedAt), // énigme de GROKK.EXE résolue : plus de dégâts contre le World Boss
  };
}

function petFollowOf(c) {
  const P = c.pets;
  if (!P || !P.follow) return null;
  const pet = P.list.find((x) => x.id === P.follow && x.follower);
  return pet ? game.petLook(pet) : null;
}

// Nœuds d'arbre tirés au hasard pour un combattant non humain (bots, mannequins d'entraînement).
function randomTalents(cls, level) {
  const nodes = Rules.talentNodes(cls);
  const owned = [];
  const branch = Math.random() < 0.5 ? 'left' : 'right';
  for (let tier = 0; tier < Rules.TALENT_TIERS.length && owned.length < Rules.talentPoints(level); tier++) {
    const options = nodes.filter((n) => n.branch === branch && n.tier === tier);
    owned.push(options[Math.floor(Math.random() * options.length)].id);
  }
  return owned;
}

// Combattant non humain (jamais sauvegardé) : points, arbre et équipement visuel aléatoires selon le niveau.
function makeNpc(key, name, level, cls) {
  const points = Rules.emptyStats();
  const combatStats = Rules.STATS.filter((s) => s !== 'chance');
  for (let i = 0; i < level - 1; i++) points[combatStats[Math.floor(Math.random() * combatStats.length)]] += 1;
  const talents = randomTalents(cls, level);
  const bonus = Rules.talentBonus(cls, talents);
  for (const st of Rules.STATS) points[st] += bonus[st];
  const look = {};
  for (const slot of Rules.SLOTS) {
    if (Math.random() < 0.4) look[slot] = game.rollRarity(10);
  }
  // Apparence aléatoire (et parfois un cosmétique) pour varier les bots
  const anyOf = (obj) => { const k = Object.keys(obj); return k[Math.floor(Math.random() * k.length)]; };
  const app = { ...Rules.DEFAULT_LOOK };
  for (const part of Object.keys(Rules.APPEARANCE)) app[part] = anyOf(Rules.APPEARANCE[part].options);
  if (Math.random() < 0.35) {
    // Jamais de cosmétique d'exploit, de dessin, d'article « Vide » ni de skin d'une autre classe sur un bot
    const pool = Object.fromEntries(Object.entries(Rules.COSMETICS).filter(([, it]) => !it.unlock && !it.empty && it.slot !== 'drawing' && (!it.cls || it.cls === cls)));
    const id = anyOf(pool);
    app[Rules.COSMETICS[id].slot] = id;
  }
  const spec = Rules.specOf(cls, talents);
  return {
    app,
    key,
    bot: true,
    name,
    level,
    cls,
    spec: spec ? { label: spec.spec, icon: spec.icon } : null,
    stats: Rules.derive(points, {}, cls),
    power: Rules.powerScore(level, Rules.lookGearTotal(look)),
    look,
    ult: Rules.ultOf(cls, talents),
    consumable: Math.random() < 0.3 ? anyOf(Rules.CONSUMABLES) : null,
    techs: randomTechs(cls, level),
  };
}

// Techniques tirées au hasard parmi celles accessibles (bots, mannequins d'entraînement).
function randomTechs(cls, level) {
  const pool = Object.keys(Rules.TECHNIQUES).filter((id) => !Rules.techBlocker(cls, level, id)).sort(() => Math.random() - 0.5);
  return pool.slice(0, Rules.techSlots(level));
}

// Au lancement d'une partie du stream : le preset Combat (ou Chance en Golden Shower) est mis d'abord, même hors ligne.
function refreshParticipant(p) {
  const user = p.userId && db.state.users[p.userId];
  if (!user) return p;
  const role = Rules.presetRoleForMode(battle.mode);
  if (role && autoPresetFor(user, role)) { db.save(); pushMe(user); }
  return participantFromUser(user);
}

// Met le preset Combat ou Chance du joueur s'il en a un (et que ce n'est pas déjà fait), et le prévient.
function autoPresetFor(user, role) {
  const sw = game.autoPreset(user.character, role);
  if (sw) io.to('user:' + user.id).emit('presetSwitch', sw);
  return sw;
}

// Action qui dépend de la Chance (ouverture de coffre, fusion à la forge) : le preset Chance est mis avant.
function withLuckPreset(fn) {
  return (req) => {
    const presetSwitch = autoPresetFor(req.user, 'luck');
    const result = fn(req);
    return presetSwitch ? Object.assign({ presetSwitch }, result || {}) : result;
  };
}

let botCount = 0;
const BOT_NAMES = ['Gobelin', 'Squelette', 'Slime', 'Orc', 'Bandit', 'Loup', 'Kobold', 'Spectre', 'Troll', 'Golem'];
function makeBot() {
  botCount += 1;
  const level = 1 + Math.floor(Math.random() * 6);
  const cls = Rules.CLASSES[Math.floor(Math.random() * Rules.CLASSES.length)];
  return makeNpc('bot' + botCount, BOT_NAMES[botCount % BOT_NAMES.length] + '_' + botCount, level, cls);
}

// clan : équipe demandée en Guerre des clans (!rouge / !bleu) ; un inscrit qui la redemande change d'équipe.
function joinFromTwitch(login, displayName, clan = null, checkCharter = true) {
  if (battle.phase !== 'queue' && !(clan && battle.phase === 'ready')) return { ok: false, reason: 'closed' };
  // Charte du joueur : sans elle, pas d'inscription (et pas de compte fantôme créé) ; !charte l'accepte depuis le chat
  if (checkCharter) {
    const known = db.findUserByTwitch(String(login).toLowerCase());
    if (known && known.banned) return { ok: false, reason: 'banned', user: known };
    if (!known || !game.charterOk(known.character)) return { ok: false, reason: 'charter', user: known || null };
  }
  const user = game.getOrCreateTwitchUser(login, displayName);
  if (user.banned) return { ok: false, reason: 'banned', user };
  if (clan && battle.participants.has('u' + user.id)) return { ok: false, switched: battle.setClan('u' + user.id, clan), user };
  if (battle.phase !== 'queue') return { ok: false, reason: 'closed', user };
  const joined = battle.join({ ...participantFromUser(user), clan });
  return { ok: joined, user };
}

const clanText = (clan) => `${Rules.CLANS.teams[clan].icon} ${Rules.CLANS.teams[clan].label}`;

// ---------- Abonnements Twitch : Rules.SUB_REWARD_GOLD golds pour celui qui s'abonne / offre l'abonnement ----------

function rewardSub(login, displayName, kind) {
  const user = game.getOrCreateTwitchUser(login, displayName);
  if (user.banned) return null;
  const reward = { xp: 0, chests: 0, gold: Rules.SUB_REWARD_GOLD };
  game.grant(user.character, reward);
  game.bump(user.character, 'subs');
  db.save();
  pushMe(user);
  io.to('user:' + user.id).emit('reward', { type: 'sub', reward, levels: 0 });
  const what = kind === 'gift' ? 'ton sub offert' : 'ton abonnement';
  announce(`💜 Merci @${displayName} pour ${what} ! +${Rules.SUB_REWARD_GOLD} golds sur ton perso Zer0Loot.`);
  console.log(`[twitch] sub (${kind}) de ${login} : +${Rules.SUB_REWARD_GOLD} golds`);
  return user;
}

// Commandes du chat Twitch : !join, et les votes du sondage du donjon (!vie, !or… ou !1 / !2).
function chatCommand(command, from) {
  // !charte : le viewer accepte la charte du joueur (compte fantôme créé au besoin), puis peut taper !join
  if (command === '!charte') {
    const user = game.getOrCreateTwitchUser(from.login, from.displayName);
    if (user.banned) return;
    if (game.charterOk(user.character)) { twitch.say(`@${from.displayName} tu as déjà accepté la charte, bon jeu !`); return; }
    game.acceptCharter(user.character);
    db.save();
    pushMe(user);
    twitch.say(`📜 Merci @${from.displayName}, charte acceptée ! Tu peux rejoindre les parties avec !join.`);
    return;
  }
  const clan = battle.mode === 'clans' && Object.keys(Rules.CLANS.teams).find((c) => Rules.CLANS.teams[c].cmd === command);
  if (command === '!join' || clan) {
    const r = joinFromTwitch(from.login, from.displayName, clan || null);
    const p = r.user && battle.participants.get('u' + r.user.id);
    if (r.reason === 'charter') {
      twitch.say(`@${from.displayName} avant de jouer, lis la charte du joueur (${charterUrl()}) et tape !charte pour l'accepter, puis !join 📜`);
      return;
    }
    if (r.ok) {
      const hint = r.user.ghost ? ' Crée ton compte sur le site et lie ton Twitch pour garder ton loot !' : '';
      twitch.say(`@${from.displayName} rejoint ${p && p.clan ? 'les ' + clanText(p.clan) : 'la bataille'} ⚔️${hint}`);
    } else if (r.switched) twitch.say(`@${from.displayName} passe chez les ${clanText(p.clan)} !`);
    else if (r.user && !p && battle.phase === 'queue' && battle.mode === 'tourney') twitch.say(`@${from.displayName} le tableau du tournoi est complet (${Rules.TOURNEY.maxPlayers} joueurs) !`);
    return;
  }
  const login = String(from.login || '').toLowerCase();
  const user = login && db.findUserByTwitch(login);
  if (user && user.banned) return;
  if (battle.mode === 'boss' && Rules.raidDiffFromCommand(command)) { battle.voteDifficulty('t:' + login, command); return; }
  battle.vote('t:' + login, command);
}

// Branché dans start() : l'import de ce module (tests) ne doit pas ouvrir de connexion au chat.
function startTwitch() {
  twitch.startChat(chatCommand, (sub) => rewardSub(sub.login, sub.displayName, sub.kind));
}

app.post('/api/queue/join', requirePlayer, (req, res) => {
  const clan = battle.mode === 'clans' && Rules.CLANS.teams[req.body.clan] ? req.body.clan : null;
  const key = 'u' + req.user.id;
  // Guerre des clans : un inscrit peut changer d'équipe tant que la bataille n'a pas commencé.
  if (clan && battle.participants.has(key) && (battle.phase === 'queue' || battle.phase === 'ready')) {
    return res.json({ ok: true, joined: false, switched: battle.setClan(key, clan), clan });
  }
  if (battle.phase !== 'queue') return res.status(400).json({ error: 'La file n\'est pas ouverte' });
  if (!game.charterOk(req.user.character)) return res.status(400).json({ error: '📜 Accepte d\'abord la charte du joueur (onglet Charte) pour entrer dans un mode de jeu', charter: true });
  const joined = battle.join({ ...participantFromUser(req.user), clan });
  const p = battle.participants.get(key);
  if (!p && battle.mode === 'tourney') return res.status(400).json({ error: `Le tableau du tournoi est complet (${Rules.TOURNEY.maxPlayers} joueurs)` });
  res.json({ ok: true, joined, clan: p && p.clan });
});

app.get('/api/queue', (req, res) => res.json(queueView()));

// Vote de la difficulté du Combat de Boss pendant la file (une voix par personne, partagée avec le chat si le Twitch est lié)
app.post('/api/boss/difficulty', requirePlayer, (req, res) => {
  const voter = req.user.twitchLogin ? 't:' + req.user.twitchLogin : 'u:' + req.user.id;
  const id = battle.voteDifficulty(voter, String(req.body.difficulty || ''));
  if (!id) return res.status(400).json({ error: battle.bossDiffFixed ? 'La difficulté est imposée par le streamer' : 'Aucun vote de difficulté en cours' });
  res.json({ ok: true, difficulty: id });
});

// Vote au sondage du donjon depuis le site : une seule voix par personne, partagée avec le chat si le Twitch est lié.
app.post('/api/poll/vote', requirePlayer, (req, res) => {
  const voter = req.user.twitchLogin ? 't:' + req.user.twitchLogin : 'u:' + req.user.id;
  const id = battle.vote(voter, String(req.body.choice || ''));
  if (!id) return res.status(400).json({ error: 'Aucun sondage en cours pour ce choix' });
  res.json({ ok: true, choice: id });
});

// ---------- Paris ----------

app.post('/api/bet', requirePlayer, action((req) => {
  const bet = bets.place(req.user, String(req.body.target || ''), req.body.amount);
  broadcastQueue();
  return { bet };
}));

app.post('/api/bet/cancel', requirePlayer, action((req) => {
  bets.cancel(req.user);
  broadcastQueue();
}));

function notifyBets(results) {
  for (const r of results) {
    const user = db.state.users[r.userId];
    if (!user) continue;
    if (r.outcome === 'won') {
      game.bump(user.character, 'betsWon');
      const profit = Math.max(0, (r.payout || 0) - (r.amount || 0));
      game.addStat(user.character, 'betGold', profit);
      game.addStat(user.character, 'goldEarned', profit);
    }
    pushMe(user);
    io.to('user:' + user.id).emit('bet', r);
  }
}

battle.on('cleared', () => notifyBets(bets.refundAll()));

// Ouvre la file d'un mode (admin, ou planification automatique) et l'annonce dans le chat.
// Annonce du jeu : dans le chat Twitch et dans le tchat du site (événement `chat`).
function announce(text) {
  twitch.say(text);
  announceSite(text);
}
// Annonce dans le salon Général du tchat du site seulement
function announceSite(text, kind = 'info') {
  io.to('chat').emit('chat', { add: chat.system(text, kind) });
}

function openQueueFor(seconds, mode, boss, difficulty = null) {
  if (mode === 'worldboss') worldboss.battleStart(); // (déjà vaincu : refusé)
  battle.openQueue(seconds, mode, boss || 'troll', difficulty);
  if (mode === 'worldboss') io.emit('worldBoss', worldboss.view());
  const m = Rules.GAME_MODES[mode];
  const against = mode === 'boss' ? ` contre ${Rules.bossInfo(battle.bossId).icon} ${Rules.bossInfo(battle.bossId).name}`
    : mode === 'worldboss' ? ` contre 👾 GROKK.EXE, le Père Grokk infecté (${Math.round(worldboss.view().ratio * 1000) / 10} % de vie)`
    : mode === 'rush' ? ' (les boss s\'enchaînent, de plus en plus forts !)'
    : mode === 'party' ? ` : ${Rules.PARTY.games[battle.partyGame].icon} ${Rules.PARTY.games[battle.partyGame].label} (on joue depuis sa fiche, ZQSD + Espace)`
    : mode === 'partytour' ? ` : les ${Rules.PARTY_GAMES.length} mini-jeux à la suite, puis la cérémonie des boss (on joue depuis sa fiche, ZQSD + Espace)` : '';
  announce(`${m.icon} La file du ${m.label}${against} est ouverte pour ${Math.round(seconds / 60 * 10) / 10} min ! Tapez !join pour participer.`);
  if (mode === 'boss') {
    const D = battle.bossDiffFixed && Rules.BOSS_RAID_DIFF[battle.bossDiffFixed];
    announce(D ? `${D.icon} Difficulté imposée : ${D.label} (récompense ×${String(D.reward).replace('.', ',')}).`
      : `🗳️ Votez la difficulté : ${Rules.BOSS_RAID_ORDER.map((d) => Rules.BOSS_RAID_DIFF[d].cmd).join(' ')} — plus c'est dur, plus ça rapporte !`);
  }
  return { boss: mode === 'boss' ? battle.bossId : null, difficulty: mode === 'boss' ? battle.bossDiffFixed || 'vote' : undefined, party: battle.partyGame || undefined };
}

app.post('/api/admin/queue/open', requireAdmin, action((req) => {
  const seconds = Math.max(10, Math.min(3600, Number(req.body.seconds) || 180));
  scheduleCtl.forget(); // l'admin reprend la main : plus de lancement automatique
  return openQueueFor(seconds, req.body.mode || 'br', req.body.boss || 'troll', req.body.difficulty || null);
}));

app.post('/api/admin/queue/close', requireAdmin, action(() => battle.closeQueue()));

app.post('/api/admin/queue/bots', requireAdmin, action((req) => {
  const count = Math.max(1, Math.min(50, Number(req.body.count) || 5));
  if (battle.phase !== 'queue') throw new Error('Ouvrez la file d\'abord');
  for (let i = 0; i < count; i++) battle.join(makeBot());
}));

app.post('/api/admin/queue/simulate', requireAdmin, action((req) => {
  const login = String(req.body.login || '').trim();
  if (!/^[A-Za-z0-9_]{3,25}$/.test(login)) throw new Error('Pseudo Twitch invalide');
  const r = joinFromTwitch(login.toLowerCase(), login, null, false); // (outil de test de l'admin : sans la charte)
  if (r.reason === 'closed') throw new Error('Ouvrez la file d\'abord');
  return { joined: r.ok };
}));

// Événement de la prochaine bataille, choisi par l'admin (« random » = tiré au lancement).
let pendingEvent = null;

app.get('/api/admin/state', requireAdmin, (req, res) => res.json({ pendingEvent }));

app.post('/api/admin/event', requireAdmin, action((req) => {
  const ev = req.body.event || null;
  if (ev !== null && ev !== 'random' && !Rules.BATTLE_EVENTS[ev]) throw new Error('Événement inconnu');
  pendingEvent = ev;
  return { pendingEvent };
}));

app.post('/api/admin/battle/start', requireAdmin, action(() => startBattle()));

// Lance la partie dont la file est fermée (admin, ou planification automatique à la fin des 5 min de file).
function startBattle() {
  if (battle.mode !== 'br') {
    // Les événements ne concernent que le Battle Royale : celui choisi attend la prochaine bataille royale.
    if (battle.mode === 'worldboss') battle.world = worldboss.battleStart(); // vie commune du Père Grokk
    battle.start(refreshParticipant, null);
    const B = Rules.bossInfo(battle.bossId);
    const RD = Rules.BOSS_RAID_DIFF[battle.bossDiff];
    announce(battle.mode === 'boss' ? `${B.icon} ${B.name} débarque en ${RD.icon} ${RD.label} ! Tous ensemble contre lui ! (récompense ×${String(RD.reward).replace('.', ',')})`
      : battle.mode === 'worldboss' ? `👾 WORLD BOSS ! GROKK.EXE : « ${battle.worldTaunt} » — ${Rules.WORLD_BOSS.duration / 60} min pour lui arracher un maximum de PV !${battle.worldCrowd > 1 ? ` ⚡ ${battle.worldPlayers} héros : tous les dégâts ×${battle.worldCrowd} !` : ''}`
      : battle.mode === 'rush' ? `💀 BOSS RUSH ! Premier boss : ${B.icon} ${B.name}. Entre chaque boss, le chat vote : !1, !2 ou !3 !`
      : battle.mode === 'partytour' ? `🎊 TOURNOI LOOTEUR-PARTY : ${battle.players.length} joueurs, ${Rules.PARTY_GAMES.length} mini-jeux ! Premier : ${Rules.PARTY.games[battle.ptour.order[0]].icon} ${Rules.PARTY.games[battle.ptour.order[0]].label}. Les points restent secrets jusqu'à la cérémonie…`
      : battle.mode === 'party' ? `🎉 LOOTEUR-PARTY : ${Rules.PARTY.games[battle.partyGame].icon} ${Rules.PARTY.games[battle.partyGame].label} ! ${Rules.PARTY.games[battle.partyGame].desc}`
      : battle.mode === 'gold' ? `🪙 RUÉE VERS L'OR ! Il pleut des pièces et des coffres pendant ${Rules.GOLD.duration} s : chacun garde ce qu'il ramasse !`
      : battle.mode === 'clans' ? '⚔️ Guerre des clans : détruisez le cristal adverse ! 🔴 Rouges contre 🔵 Bleus !'
      : battle.mode === 'tourney' ? `🏆 Le TOURNOI commence : ${battle.players.length} combattants, ${battle.tourney.rounds.length} tour${battle.tourney.rounds.length > 1 ? 's' : ''}. Que le meilleur gagne !`
      : battle.mode === 'koth' ? `👑 Roi de la Colline : tenez la colline pendant ${Math.round(Rules.KOTH.duration / 60 * 10) / 10} min ! Les morts reviennent au combat.`
        : '🏰 Les aventuriers entrent dans le donjon… Jusqu\'où irez-vous ?');
    return { event: null, pendingEvent };
  }
  const keys = Object.keys(Rules.BATTLE_EVENTS);
  const ev = pendingEvent === 'random' ? keys[Math.floor(Math.random() * keys.length)] : pendingEvent;
  battle.start(refreshParticipant, ev);
  pendingEvent = null; // un événement ne vaut que pour une bataille
  const info = ev && Rules.BATTLE_EVENTS[ev];
  announce(info ? `🔥 Que le combat commence ! Événement : ${info.icon} ${info.label} !` : '🔥 Que le combat commence !');
  return { event: ev, pendingEvent };
}

// ---------- Planification des parties ----------
const scheduleCtl = {
  phase: () => battle.phase,
  open: (mode, boss, seconds) => openQueueFor(seconds, mode, boss),
  start: () => { if (battle.phase === 'queue') battle.closeQueue(); startBattle(); },
  cancel: (reason, c) => {
    const m = Rules.GAME_MODES[c.mode];
    battle.reset(); // rembourse aussi les paris
    announce(`⏰ ${m.icon} ${m.label} planifié annulé : ${reason}.`);
    console.log(`[planning] ${c.mode} annulé : ${reason}`);
  },
  changed: () => io.emit('schedule', schedule.publicView()),
  forget: () => { if (schedule.current) { schedule.reset(); io.emit('schedule', schedule.publicView()); } },
};
function scheduleTick(now = Date.now()) {
  if (finale.closed(now)) return null; // site détruit : plus de partie
  return schedule.check(scheduleCtl, now);
}
app.get('/api/schedule', (req, res) => res.json(schedule.publicView()));
app.get('/api/admin/schedule', requireAdmin, (req, res) => res.json(schedule.publicView()));
app.post('/api/admin/schedule', requireAdmin, action((req) => { const item = schedule.add(req.body || {}); scheduleCtl.changed(); return { item }; }));
app.post('/api/admin/schedule/:id', requireAdmin, action((req) => { const item = schedule.update(req.params.id, req.body || {}); scheduleCtl.changed(); return { item }; }));
app.post('/api/admin/schedule/:id/delete', requireAdmin, action((req) => { const r = schedule.remove(req.params.id); scheduleCtl.changed(); return r; }));

app.post('/api/admin/poll/close', requireAdmin, action(() => {
  if (!battle.closePoll()) throw new Error('Aucun sondage en cours');
}));

app.post('/api/admin/battle/reset', requireAdmin, action(() => { scheduleCtl.forget(); return battle.reset(); }));

// ---------- Récompenses ----------

// Gains de la partie en cours (pour l'historique) : ce qui a été crédité à chaque joueur pendant la partie.
const battleGains = new Map(); // userId → { xp, gold, chests }
function grantBattle(user, reward) {
  const g = battleGains.get(user.id) || { xp: 0, gold: 0, chests: 0 };
  g.xp += reward.xp || 0;
  g.gold += reward.gold || 0;
  g.chests += reward.chests || 0;
  battleGains.set(user.id, g);
  return game.grant(user.character, reward);
}

// Historique : une ligne par participant humain à la fin d'une partie du stream.
function recordBattle(f, user, outcome, details = {}) {
  const ranking = (battle.result && battle.result.ranking) || [];
  const rank = ranking.findIndex((r) => r.key === f.key) + 1;
  game.recordActivity(user.character, {
    mode: battle.mode, outcome, rank: rank || undefined, total: ranking.length || undefined,
    kills: f.kills, deaths: f.deaths || (f.alive ? 0 : 1), dealt: Math.round(f.dealt), taken: Math.round(f.taken),
    bossDealt: Math.round(f.bossDealt || 0), duration: Math.round(battle.time),
    gains: battleGains.get(user.id) || { xp: 0, gold: 0, chests: 0 }, details,
  });
}

// Événement « Loot double » : XP, golds et coffres ×2 pendant la bataille.
function scaled(reward) {
  const m = battle.event === 'double' ? 2 : 1;
  return { xp: reward.xp * m, gold: reward.gold * m, chests: reward.chests * m };
}


battle.on('kill', (killer, victim) => {
  const user = killer.userId && db.state.users[killer.userId];
  if (!user) return;
  // Les combats sont équilibrés au lancement (bonus du plus faible) : la récompense ne dépend plus de la puissance.
  const reward = scaled(Rules.REWARDS.kill);
  const levels = grantBattle(user, reward);
  user.character.record.kills += 1;
  db.save();
  pushMe(user);
  io.to('user:' + user.id).emit('reward', { type: 'kill', reward, levels });
});

// Séries de kills : coffres bonus (premier kill, double kill, massacre).
battle.on('streak', (fighter, kind) => {
  const user = fighter.userId && db.state.users[fighter.userId];
  if (!user) return;
  if (kind !== 'triple') game.bump(user.character, kind);
  const reward = Rules.REWARDS[kind] && scaled(Rules.REWARDS[kind]);
  if (!reward || !(reward.chests || reward.gold || reward.xp)) { db.save(); pushMe(user); return; }
  const levels = grantBattle(user, reward);
  db.save();
  pushMe(user);
  io.to('user:' + user.id).emit('reward', { type: kind, reward, levels });
});

battle.on('end', (winner, fighters) => {
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    user.character.record.battles += 1;
    const participation = scaled(Rules.REWARDS.participation);
    const participationLevels = grantBattle(user, participation);
    io.to('user:' + user.id).emit('reward', { type: 'participation', reward: participation, levels: participationLevels });
    if (f === winner) {
      const win = scaled(Rules.REWARDS.win);
      const levels = grantBattle(user, win);
      user.character.record.wins += 1;
      if (battle.mode === 'koth') game.bump(user.character, 'kothWins');
      io.to('user:' + user.id).emit('reward', { type: 'win', reward: win, levels });
    }
    // Roi de la Colline : les kills de la partie comptent dans le record (en Battle Royale, ils sont comptés à chaque kill)
    if (battle.mode === 'koth') user.character.record.kills += f.playerKills || 0;
    recordBattle(f, user, f === winner ? 'win' : 'loss', battle.mode === 'koth' ? { score: Math.floor(f.score || 0), hillTime: Math.round(f.hillTime || 0) } : {});
    pushMe(user);
  }
  db.save();
  if (winner && battle.mode === 'koth') announce(`👑 ${winner.name} est le Roi de la Colline avec ${Math.floor(winner.score)} points (${winner.kills} kill(s)) !`);
  else if (winner) announce(`🏆 ${winner.name} remporte le Battle Royale avec ${winner.kills} kill(s) !`);

  const betResults = bets.settle(winner ? winner.key : null, winner ? winner.name : null);
  notifyBets(betResults);
  const br = bets.summary().lastResult;
  if (br && !br.refund && br.winners) {
    announce(`💰 ${br.winners > 1 ? br.winners + ' parieurs se partagent' : '1 parieur remporte'} ${br.distributed} golds de mises perdues !`);
  }
  db.save();
  io.emit('leaderboard', leaderboard());
});

/*
 * Fin d'un mode coopératif : XP de participation pour tous, plus la récompense commune
 * (Troll vaincu, ou palier de salle atteint dans le donjon) pour TOUS les participants, morts ou vivants.
 */
battle.on('coopEnd', (result, fighters) => {
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    game.upgrade(user.character);
    user.character.record.battles += 1;
    const participation = { ...Rules.COOP_PARTICIPATION };
    const participationLevels = grantBattle(user, participation);
    io.to('user:' + user.id).emit('reward', { type: 'participation', reward: participation, levels: participationLevels });
    if (result.mode === 'boss' && result.victory) {
      game.bump(user.character, 'bossWins');
      if (Rules.BOSS_WIN_COUNTER[result.boss.id]) game.bump(user.character, Rules.BOSS_WIN_COUNTER[result.boss.id]);
      // Exploit : boss vaincu seul (aucun autre combattant, bot compris) → débloque sa peau légendaire
      if (fighters.length === 1 && Rules.SOLO_BOSS_COUNTER[result.boss.id]) game.bump(user.character, Rules.SOLO_BOSS_COUNTER[result.boss.id]);
      petDrop(user, result.boss.id);
    }
    if (result.mode === 'rush' && result.rush) user.character.counters.rushBest = Math.max(user.character.counters.rushBest || 0, result.rush.killed);
    if (result.mode === 'dungeon') user.character.counters.dungeonBest = Math.max(user.character.counters.dungeonBest || 0, result.room);
    if (result.reward) {
      const reward = { xp: result.reward.xp, gold: result.reward.gold, chests: result.reward.chests };
      const levels = grantBattle(user, reward);
      io.to('user:' + user.id).emit('reward', { type: result.mode, reward, levels, room: result.room });
    }
    const details = result.mode === 'dungeon' ? { room: result.room }
      : result.mode === 'rush' ? { killed: result.rush.killed, defeated: result.rush.defeated, boss: result.boss.id }
        : { boss: result.boss.id, bossHp: Math.round((result.boss.hp / result.boss.maxHp) * 100), difficulty: result.difficulty };
    recordBattle(f, user, result.mode === 'dungeon' ? 'end' : result.victory ? 'win' : 'loss', details);
    pushMe(user);
  }
  db.save();
  if (result.mode === 'rush') {
    const r = result.reward;
    announce(`💀 Fin du Boss Rush : ${result.rush.killed} boss vaincu${result.rush.killed > 1 ? 's' : ''} !${r ? ` Tous les héros gagnent ${r.chests} coffres, ${r.xp} XP et ${r.gold} golds.` : ' Aucun boss vaincu cette fois…'}`);
  } else if (result.mode === 'boss') {
    announce(result.victory
      ? `🏆 ${result.boss.name} est vaincu en ${Rules.BOSS_RAID_DIFF[result.difficulty || 'normal'].label} ! Tous les participants gagnent ${result.reward.chests} coffres, ${result.reward.xp} XP et ${result.reward.gold} golds !`
      : `💀 ${result.boss.name} a écrasé tout le monde… Retentez votre chance !`);
  } else {
    const r = result.reward;
    announce(`🏰 Le raid s'arrête en salle ${result.room} !${r ? ` Tous les aventuriers gagnent ${[r.chests ? r.chests + ' coffre(s)' : '', r.xp + ' XP', r.gold + ' golds'].filter(Boolean).join(', ')}.` : ' Il faut atteindre la salle 5 pour une récompense.'}`);
  }
  notifyBets(bets.refundAll());
  io.emit('leaderboard', leaderboard());
});

// ---------- Familiers : 5 % de chance par boss vaincu ----------

function petDrop(user, bossId) {
  const r = game.rollPetDrop(user.character, bossId);
  if (!r) return null;
  const name = user.twitchDisplayName || user.username;
  io.to('user:' + user.id).emit('pet', { species: r.pet.species, duplicate: r.duplicate, levels: r.levels });
  if (!r.duplicate) announce(`🐾 Incroyable ! ${name} a obtenu le familier ${Rules.PETS[bossId].name} ! Il l'attend dans son enclos.`);
  return r;
}

// Boss Rush : chaque boss vaincu compte (victoires, familier) dès sa chute.
battle.on('rushBossDown', (info, fighters) => {
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    game.upgrade(user.character);
    game.bump(user.character, 'bossWins');
    if (Rules.BOSS_WIN_COUNTER[info.boss]) game.bump(user.character, Rules.BOSS_WIN_COUNTER[info.boss]);
    petDrop(user, info.boss);
    pushMe(user);
  }
  db.save();
  const B = Rules.bossInfo(info.boss);
  announce(`💥 ${B.icon} ${B.name} est vaincu ! (${info.killed} boss) Votez pour la suite : !1, !2 ou !3`);
});

// ---------- Tournoi ----------

battle.on('tourneyMatch', (m) => {
  if (m.final) return; // le champion est annoncé par tourneyEnd
  const next = Rules.tourneyRoundName(m.next);
  announce(`🏆 ${m.winner.name} élimine ${m.out.map((f) => f.name).join(' et ')} et se qualifie : ${next} !`);
});

// Participation pour tous ; chaque match gagné rapporte plus que le précédent ; le champion gagne un bonus.
battle.on('tourneyEnd', (result, fighters) => {
  const bracket = tourneySnapshot();
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    game.upgrade(user.character);
    user.character.record.battles += 1;
    user.character.record.kills += f.playerKills || 0; // les kills de tous ses matchs comptent dans le classement des kills
    const participation = scaled(Rules.REWARDS.participation);
    const pl = grantBattle(user, participation);
    io.to('user:' + user.id).emit('reward', { type: 'participation', reward: participation, levels: pl });
    const champion = result.winner.key === f.key;
    const reward = scaled(Rules.tourneyReward(f.wins, champion));
    if (reward.xp || reward.gold || reward.chests) {
      const levels = grantBattle(user, reward);
      io.to('user:' + user.id).emit('reward', { type: 'tourney', reward, levels, wins: f.wins, champion });
    }
    const C = user.character.counters;
    C.tourneyBest = Math.max(C.tourneyBest || 0, f.wins);
    if (champion) { user.character.record.wins += 1; game.bump(user.character, 'tourneyWins'); }
    recordBattle(f, user, champion ? 'win' : 'loss', { wins: f.wins, rounds: result.rounds, bracket: { ...bracket, me: battle.players.indexOf(f) } });
    pushMe(user);
  }
  db.save();
  const w = result.winner;
  announce(`🏆 ${w.name} remporte le TOURNOI (${w.wins} victoire${w.wins > 1 ? 's' : ''}) et gagne ${Rules.tourneyReward(w.wins, true).chests} coffres !`);
  notifyBets(bets.settle(w.key, w.name));
  const br = bets.summary().lastResult;
  if (br && !br.refund && br.winners) announce(`💰 ${br.winners > 1 ? br.winners + ' parieurs se partagent' : '1 parieur remporte'} ${br.distributed} golds de mises perdues !`);
  db.save();
  io.emit('leaderboard', leaderboard());
});

/*
 * Image de l'arbre gardée dans l'historique de chaque participant : les joueurs (nom, classe, couleur) et, par tour,
 * les matchs (indices des joueurs, indice du gagnant). Compact : 50 parties au plus par personnage.
 */
function tourneySnapshot() {
  const t = battle.tourney;
  const keys = battle.players.map((p) => p.key);
  const idx = (k) => keys.indexOf(k);
  return {
    players: battle.players.map((p) => ({ n: p.name, c: p.cls || undefined, k: (p.look && p.look.color) || undefined })),
    rounds: t.rounds.map((r) => r.map((m) => [m.slots.map(idx), idx(m.winner)])),
  };
}

// ---------- Ruée vers l'or ----------

// Chacun garde ce qu'il a ramassé (golds, coffres) ; le meilleur ramasseur gagne un coffre de plus.
battle.on('goldEnd', (result, fighters) => {
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    user.character.record.battles += 1;
    const best = result.best && result.best.key === f.key ? Rules.GOLD.bestChests : 0;
    const reward = { xp: Rules.COOP_PARTICIPATION.xp, gold: f.goldGot, chests: f.chestsGot + best };
    game.upgrade(user.character);
    user.character.counters.goldBest = Math.max(user.character.counters.goldBest || 0, f.goldGot);
    const levels = grantBattle(user, reward);
    io.to('user:' + user.id).emit('reward', { type: 'gold', reward, levels, best: !!best });
    recordBattle(f, user, best ? 'win' : 'end', { gold: f.goldGot, chests: f.chestsGot, best: !!best });
    pushMe(user);
  }
  db.save();
  const b = result.best;
  announce(`🪙 Fin du Golden Shower : ${result.totals.gold} golds et ${result.totals.chests} coffre(s) ramassés !${b ? ` Roi du butin : ${b.name} avec ${b.gold} golds (+1 coffre).` : ''}`);
  notifyBets(bets.refundAll());
  io.emit('leaderboard', leaderboard());
});

// ---------- Guerre des clans ----------

// Participation pour tous ; l'équipe gagnante est récompensée, le meilleur combattant gagne un coffre de plus.
battle.on('clansEnd', (result, fighters) => {
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    user.character.record.battles += 1;
    user.character.record.kills += f.playerKills || 0; // combattants abattus (pas les cristaux), pour le classement des kills
    const participation = { ...Rules.REWARDS.participation };
    const pl = grantBattle(user, participation);
    io.to('user:' + user.id).emit('reward', { type: 'participation', reward: participation, levels: pl });
    // L'équipe la plus faible est renforcée au lancement (CLAN-2) : les récompenses ne dépendent plus de la puissance.
    if (f.clan === result.winner) {
      user.character.record.wins += 1;
      game.bump(user.character, 'clansWins');
      const reward = { ...result.reward };
      const levels = grantBattle(user, reward);
      io.to('user:' + user.id).emit('reward', { type: 'clans', reward, levels, clan: result.winner });
    }
    if (result.mvp && result.mvp.key === f.key) {
      game.bump(user.character, 'clansMvp');
      const mvp = { xp: 0, gold: 0, chests: Rules.CLANS.mvpChests };
      grantBattle(user, mvp);
      io.to('user:' + user.id).emit('reward', { type: 'mvp', reward: mvp, levels: 0 });
    }
    recordBattle(f, user, f.clan === result.winner ? 'win' : 'loss', { clan: f.clan, mvp: !!(result.mvp && result.mvp.key === f.key) });
    pushMe(user);
  }
  db.save();
  const T = Rules.CLANS.teams[result.winner];
  announce(`${T.icon} Victoire des ${T.label} ! Chaque membre gagne ${result.reward.xp} XP, ${result.reward.gold} golds et ${result.reward.chests} coffres.${result.mvp ? ` MVP : ${result.mvp.name} (+${Rules.CLANS.mvpChests} coffres).` : ''}`);
  notifyBets(bets.settle('clan:' + result.winner, `les ${T.label}`));
  const br = bets.summary().lastResult;
  if (br && !br.refund && br.winners) announce(`💰 ${br.winners > 1 ? br.winners + ' parieurs se partagent' : '1 parieur remporte'} ${br.distributed} golds de mises perdues !`);
  db.save();
  io.emit('leaderboard', leaderboard());
});

// ---------- Sondage du donjon ----------

const boonText = (id) => { const b = Rules.DUNGEON_BOONS[id]; return `${b.icon} ${b.label} (${b.cmd})`; };

battle.on('pollStart', (poll) => {
  if (poll.rush) {
    announce(`🗳️ Boss vaincu ! Votez pendant ${Rules.RUSH.poll.duration} s : ${poll.options.map((o, i) => `!${i + 1} ${o.icon} ${o.label}`).join(' · ')}`);
    return;
  }
  announce(`🗳️ Salle ${poll.room} franchie ! Votez dans le chat pendant ${Rules.DUNGEON_POLL.duration} s : ${poll.options.map((o) => boonText(o.id)).join(' OU ')}`);
});

// Bonus immédiat (golds, XP, coffre) : pour TOUS les participants humains, morts compris.
battle.on('pollEnd', (result, fighters) => {
  const b = result.info || Rules.DUNGEON_BOONS[result.id]; // Boss Rush : description calculée par la bataille
  if (result.reward) {
    for (const f of fighters) {
      const user = f.userId && db.state.users[f.userId];
      if (!user) continue;
      const levels = grantBattle(user, result.reward);
      io.to('user:' + user.id).emit('reward', { type: 'poll', reward: result.reward, levels, boon: result.id });
      pushMe(user);
    }
    db.save();
  }
  const total = result.counts.reduce((a, c) => a + c.votes, 0);
  const extra = result.revived ? ` ${result.revived.name} revient à la vie !` : '';
  announce(`🗳️ Le chat a choisi ${b.icon} ${b.label} (${total} vote${total > 1 ? 's' : ''}) : ${b.desc}${extra}`);
});

// ---------- Classements ----------

const BOARD_SIZE = 10;

function players() {
  return Object.values(db.state.users).filter((u) => u.role === 'player' && u.character);
}

function leaderboard() {
  const list = players().filter((u) => !u.banned).map((u) => ({
    id: u.id,
    name: u.twitchDisplayName || u.username,
    cls: u.character.cls || null,
    level: u.character.level,
    title: game.titleOf(u.character),
    partyWins: (u.character.counters && u.character.counters.partyWins) || 0, // mini-jeux de Looteur-Party gagnés (or en coopération)
    battles: u.character.record.battles,
    expedition: (u.character.counters && u.character.counters.expeditionBest) || 0, // record de profondeur (mode Solo)
    dungeon: (u.character.counters && u.character.counters.dungeonBest) || 0, // record de salle (Raid de Donjon)
    chests: (u.character.counters && u.character.counters.chests) || 0, // coffres ouverts
    legendary: (u.character.lootStats && u.character.lootStats.legendaire) || 0, // légendaires sortis des coffres
    survivor: (u.character.counters && u.character.counters.svBestWave) || 0, // vague record au Survivor
    fish: (u.character.counters && u.character.counters.fishCaught) || 0, // poissons pêchés
    fishStreak: (u.character.counters && u.character.counters.fishStreak) || 0, // record de série de poissons d'affilée
    jackpots: (u.character.counters && u.character.counters.jackpots) || 0, // jackpots au casino
    casino: u.character.lifetime ? (u.character.lifetime.casinoWon || 0) - (u.character.lifetime.casinoWagered || 0) : 0, // bilan du casino
    casinoLoss: u.character.lifetime ? (u.character.lifetime.casinoWagered || 0) - (u.character.lifetime.casinoWon || 0) : 0, // pertes nettes au casino
    gold: u.character.gold || 0, // fortune actuelle
  }));
  const top = (key) => list.filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key] || b.level - a.level).slice(0, BOARD_SIZE)
    .map((p) => ({ ...p, value: p[key] }));
  return {
    partyWins: top('partyWins'), battles: top('battles'), expedition: top('expedition'), dungeon: top('dungeon'),
    chests: top('chests'), legendary: top('legendary'), survivor: top('survivor'), fish: top('fish'), fishStreak: top('fishStreak'), jackpots: top('jackpots'), casino: top('casino'), casinoLoss: top('casinoLoss'), gold: top('gold'),
  };
}

app.get('/api/leaderboard', (req, res) => res.json(leaderboard()));

// ---------- Succès & titres ----------

app.post('/api/achievements/claim', requirePlayer, action((req) => game.claimAchievement(req.user.character, String(req.body.id || ''))));

app.post('/api/title', requirePlayer, action((req) => {
  game.setTitle(req.user.character, req.body.id || null);
  io.emit('leaderboard', leaderboard());
}));

// ---------- Outils admin : joueurs ----------

app.get('/api/admin/players', requireAdmin, (req, res) => {
  res.json(players().map((u) => {
    game.upgrade(u.character);
    return {
      id: u.id,
      name: u.twitchDisplayName || u.username,
      username: u.username,
      twitch: u.twitchLogin || null,
      ghost: !!u.ghost,
      banned: !!u.banned,
      cls: u.character.cls,
      level: u.character.level,
      gold: u.character.gold,
      chests: u.character.chests,
      emeralds: u.character.emeralds || 0,
      record: u.character.record,
      title: game.titleOf(u.character),
      drawing: u.character.drawing || null, // visage dessiné (modération)
      email: account.maskEmail(u.email), // adresse masquée (aide à la récupération de compte)
      emailVerified: !!u.emailVerified,
    };
  }));
});

// Historique global : les parties de tous les joueurs (filtres : joueur, mode), les plus récentes d'abord.
app.get('/api/admin/history', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const mode = String(req.query.mode || '');
  const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 200));
  const rows = [];
  for (const u of players()) {
    const name = u.twitchDisplayName || u.username;
    if (q && !name.toLowerCase().includes(q) && !(u.twitchLogin || '').includes(q)) continue;
    for (const e of u.character.history || []) {
      if (mode && e.mode !== mode) continue;
      rows.push({ ...e, userId: u.id, name });
    }
  }
  rows.sort((a, b) => b.at - a.at);
  res.json(rows.slice(0, limit));
});

/*
 * Échanges du marché (tous les joueurs), avec des signaux de comportement suspect :
 *  - pair : le même vendeur a vendu au moins 3 fois au même acheteur ;
 *  - cheap : objet épique ou légendaire vendu au prix minimum (cadeau déguisé ?) ;
 *  - pricey : prix au moins 10 fois au-dessus du prix médian de sa rareté.
 */
app.get('/api/admin/market/trades', requireAdmin, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const all = market.trades();
  const pairs = {};
  const byRarity = {};
  for (const t of all) {
    pairs[t.sellerId + '>' + t.buyerId] = (pairs[t.sellerId + '>' + t.buyerId] || 0) + 1;
    (byRarity[t.rarity] = byRarity[t.rarity] || []).push(t.price);
  }
  const median = {};
  for (const [r, list] of Object.entries(byRarity)) { const sorted = [...list].sort((a, b) => a - b); median[r] = sorted[Math.floor(sorted.length / 2)]; }
  const rows = all
    .filter((t) => !q || t.seller.toLowerCase().includes(q) || t.buyer.toLowerCase().includes(q) || t.item.toLowerCase().includes(q))
    .map((t) => {
      const flags = [];
      if (pairs[t.sellerId + '>' + t.buyerId] >= 3) flags.push('pair');
      if ((t.rarity === 'epique' || t.rarity === 'legendaire') && t.price <= Rules.MARKET.minPrice) flags.push('cheap');
      if (median[t.rarity] && byRarity[t.rarity].length >= 5 && t.price >= median[t.rarity] * 10) flags.push('pricey');
      return { ...t, flags, pairCount: pairs[t.sellerId + '>' + t.buyerId] };
    });
  res.json(rows.slice(0, 300));
});

function adminTarget(req) {
  const user = db.state.users[req.params.id];
  if (!user || user.role !== 'player' || !user.character) throw new Error('Joueur introuvable');
  return user;
}

app.post('/api/admin/players/:id/give', requireAdmin, action((req) => {
  const user = adminTarget(req);
  const r = game.adminGive(user.character, req.body || {});
  pushMe(user);
  if (r.pet) io.to('user:' + user.id).emit('pet', { species: r.pet, duplicate: r.duplicate, from: 'admin' });
  else {
    const extra = Object.fromEntries(['energy', 'keys', 'emeralds'].filter((k) => r[k]).map((k) => [k, r[k]]));
    io.to('user:' + user.id).emit('reward', { type: 'gift', reward: r.reward, levels: r.levels, ...extra });
  }
  return r;
}));

// Lien de réinitialisation du mot de passe (48 h, une seule fois) que l'admin transmet au joueur qui a perdu l'accès
app.post('/api/admin/players/:id/reset-link', requireAdmin, (req, res) => {
  const user = db.state.users[req.params.id];
  if (!user || user.role !== 'player' || user.ghost) return bad(res, new Error('Joueur introuvable'), 404);
  const token = account.startReset(user, Date.now(), { admin: true });
  res.json({ ok: true, url: `${siteUrl(req)}/?reset=${token}`, hours: account.ADMIN_RESET_TTL / 3600000, name: user.username });
});
app.post('/api/admin/players/:id/ban', requireAdmin, action((req) => {
  const user = adminTarget(req);
  user.banned = !!req.body.banned;
  if (user.banned) {
    // Déconnexion immédiate et retrait de la file en cours.
    for (const [token, sess] of Object.entries(db.state.sessions)) if (sess.userId === user.id) delete db.state.sessions[token];
    io.to('user:' + user.id).emit('banned');
    if (battle.phase === 'queue' || battle.phase === 'ready') {
      // Son pari et les paris placés sur lui sont remboursés.
      for (const b of Object.values(bets.list)) {
        const bettor = db.state.users[b.userId];
        if (bettor && (b.userId === user.id || b.target === 'u' + user.id)) {
          bets.cancel(bettor);
          pushMe(bettor);
          io.to('user:' + bettor.id).emit('bet', { ...b, payout: b.amount, outcome: 'refund' });
        }
      }
      battle.participants.delete('u' + user.id);
      battle.changed();
    }
  }
  io.emit('leaderboard', leaderboard());
  return { banned: user.banned };
}));

// Modération : efface le visage dessiné d'un joueur.
app.post('/api/admin/players/:id/drawing/clear', requireAdmin, action((req) => {
  const user = adminTarget(req);
  game.clearDrawing(user.character);
  pushMe(user);
}));

app.post('/api/admin/simulate-sub', requireAdmin, action((req) => {
  const login = String(req.body.login || '').trim();
  if (!/^[A-Za-z0-9_]{3,25}$/.test(login)) throw new Error('Pseudo Twitch invalide');
  if (!rewardSub(login.toLowerCase(), login, 'sub')) throw new Error('Ce joueur est banni');
}));

// File diffusée à tous : un changement de phase ou un départ part tout de suite ; une rafale d'inscriptions,
// de paris ou de votes est regroupée (au plus un envoi par QUEUE_EVERY ms, le dernier état part toujours).
const QUEUE_EVERY = 250;
let queueSent = { at: 0, phase: null };
let queueTimer = null;
function sendQueue() {
  if (queueTimer) { clearTimeout(queueTimer); queueTimer = null; }
  queueSent = { at: Date.now(), phase: battle.phase };
  io.emit('queue', queueView());
}
let queueSize = 0; // nombre d'inscrits au dernier changement (envoyé ou non)
function broadcastQueue() {
  const wait = QUEUE_EVERY - (Date.now() - queueSent.at);
  const left = battle.participants.size < queueSize;
  queueSize = battle.participants.size;
  if (battle.phase !== queueSent.phase || left || wait <= 0) { sendQueue(); return; }
  if (!queueTimer) { queueTimer = setTimeout(sendQueue, wait); queueTimer.unref(); }
}
battle.on('queue', broadcastQueue);

// Images de la bataille (20 par seconde) : seulement aux pages qui affichent l'arène (room « arena », arena:join)
// et aux participants humains (fenêtre de la Looteur-Party de leur page joueur), jamais à tout le site ;
// l'apparence des combattants n'est renvoyée qu'une fois par seconde ou quand elle change (shared/framesync.js).
const frameEncoder = FrameSync.createEncoder();
let framePhase = null;
function frameRooms() {
  const rooms = ['arena'];
  for (const p of battle.participants.values()) if (p.userId) rooms.push('user:' + p.userId);
  return rooms;
}
// World Boss : la barre de vie du haut du site suit la partie en direct (une fois par seconde)
let worldBossAt = 0;
battle.on('frame', (f) => {
  if (f.phase !== framePhase) { framePhase = f.phase; frameEncoder.reset(); }
  io.to(frameRooms()).emit('frame', frameEncoder.encode(f));
  if (battle.mode === 'worldboss' && battle.phase === 'battle' && battle.boss && Date.now() - worldBossAt > 1000) {
    worldBossAt = Date.now();
    io.emit('worldBoss', worldboss.view(battle.boss.hp));
  }
});
// World Boss : fin d'une partie (dégâts gardés pour de bon), et peut-être la chute du Père Grokk
battle.on('taunt', (text) => lore.shout(text)); // répliques de GROKK.EXE : commande ÉCOUTE du terminal
battle.on('worldBossEnd', (result, fighters) => {
  // Journal : PV retirés et dégâts comptés aux joueurs (ils doivent correspondre ; un écart signale un bug)
  const counted = (result.ranking || []).reduce((a, r) => a + (r.dealt || 0), 0);
  const w = result.world || {};
  console.log(`[worldboss] partie : ${w.startHp} → ${w.endHp} PV (retirés ${w.dealt}, comptés aux joueurs ${counted}) ; ${(result.ranking || []).map((r) => `${r.name} ${r.dealt}`).join(', ')}`);
  if (w.dealt > counted * 1.05 + 1000) console.warn(`[worldboss] ÉCART : ${w.dealt - counted} PV retirés sans être comptés à un joueur`);
  const defeated = worldboss.recordBattle(result, fighters);
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    game.upgrade(user.character);
    user.character.record.battles += 1;
    const reward = { ...result.reward };
    const levels = grantBattle(user, reward);
    io.to('user:' + user.id).emit('reward', { type: 'worldboss', reward, levels });
    recordBattle(f, user, defeated ? 'win' : 'end', { boss: 'pere_grokk', dealt: Math.round(f.bossHit || 0), worldHp: Math.round((result.world.endHp / result.world.maxHp) * 1000) / 10 });
    // Énigme de GROKK.EXE : frapper la bête ouvre « le cœur de la bête »
    const gate = lore.fightGate(user, f.bossHit || 0);
    if (gate) { loreChanged(user); loreFirst(user, gate); }
    pushMe(user);
  }
  db.save();
  const top = result.ranking[0];
  const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
  if (result.taunt) { lore.shout(result.taunt); announceSite(`👾 GROKK.EXE : « ${result.taunt} »`, 'grokk'); }
  announce(`👾 Fin de la partie contre GROKK.EXE : ${fmt(result.world.dealt)} PV arrachés${top && top.dealt ? ` (meilleur : ${top.name}, ${fmt(top.dealt)})` : ''} ! Il lui reste ${fmt(result.world.endHp)} PV (${Math.round((result.world.endHp / result.world.maxHp) * 1000) / 10} %).`);
  if (defeated) {
    const rewarded = worldboss.defeat();
    for (const u of rewarded) notifyMail(u);
    // Le dernier combat (pour le générique), puis le dernier râle : la fin du monde
    lore.state().lastFight = { at: Date.now(), fighters: (result.ranking || []).map((r) => ({ name: r.name, dealt: r.dealt || 0, alive: !!r.alive })) };
    finale.forget();
    finale.arm();
    scheduleFall();
    announce(`🎄 GROKK.EXE EST TOMBÉ ! Le virus s'effondre et le Père Grokk est libéré ! Les ${worldboss.view().participants} héros qui l'ont combattu gagnent le succès « Tombeur du Père Grokk », la peau Grokk de Noël et son skin de familier !`);
    io.emit('lore', lore.publicView());
  }
  io.emit('worldBoss', worldboss.view());
  notifyBets(bets.refundAll());
  io.emit('leaderboard', leaderboard());
});

// Looteur-Party : récompense au classement (ou selon la médaille de l'équipe en coopération), compteurs, historique
battle.on('partyEnd', (result, fighters) => {
  const G = Rules.PARTY.games[result.game];
  const medal = result.coop ? result.coop.medal : null;
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    game.upgrade(user.character);
    const row = result.ranking.find((r) => r.key === f.key);
    const rank = row ? row.rank : result.ranking.length;
    const reward = Rules.partyReward(rank, medal);
    user.character.record.battles += 1;
    const levels = grantBattle(user, reward);
    game.bump(user.character, 'partyGames');
    const won = medal ? medal === 'or' : rank === 1;
    if (won) game.bump(user.character, 'partyWins');
    // succès propres au mini-jeu (victoires, records, monstres démasqués, plats servis…)
    const cu = Rules.partyCounterUpdates(result.game, row, won);
    for (const [k, n] of Object.entries(cu.add)) game.bump(user.character, k, n);
    for (const [k, v] of Object.entries(cu.max)) user.character.counters[k] = Math.max(user.character.counters[k] || 0, v);
    io.to('user:' + user.id).emit('reward', { type: 'party', reward, levels, rank, medal });
    recordBattle(f, user, won ? 'win' : 'end', { party: result.game, rank, score: row ? row.score : 0, medal: medal || undefined });
    pushMe(user);
  }
  db.save();
  // Paris (mini-jeux où l'on s'affronte) : ceux qui ont misé sur un des premiers (ex aequo compris) gagnent
  if (!medal) {
    const firsts = result.ranking.filter((r) => r.rank === 1);
    notifyBets(bets.settle(firsts.map((r) => r.key), firsts.map((r) => r.name).join(' et ')));
  } else notifyBets(bets.refundAll()); // (jamais de paris en équipe : par sécurité)
  if (medal) {
    const M = Rules.PARTY.medals[medal];
    announce(`🎉 ${G.icon} ${G.label} terminé : ${M.icon} médaille ${M.label.toLowerCase()} pour l'équipe (${result.game === 'cuisine' ? `${result.coop.served} plats servis` : `château à ${result.coop.value} %`}) !`);
  } else {
    const top = result.ranking.filter((r) => r.rank === 1).map((r) => r.name);
    announce(`🎉 ${G.icon} ${G.label} terminé : victoire de ${top.join(' et ')} !`);
  }
  io.emit('leaderboard', leaderboard());
});

/*
 * Tournoi Looteur-Party : à la fin de la cérémonie, récompense selon la place (Rules.partyTourReward), compteurs du
 * tournoi (ptourGames, ptourWins, ptourPodiums) et succès propres à chaque mini-jeu joué (victoires, records…), comme
 * en Looteur-Party ; paris sur le champion.
 */
battle.on('partyTourEnd', (result, fighters, played) => {
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user) continue;
    game.upgrade(user.character);
    const row = result.ranking.find((r) => r.key === f.key);
    const place = row ? row.place : result.ranking.length;
    const reward = Rules.partyTourReward(place);
    user.character.record.battles += 1;
    const levels = grantBattle(user, reward);
    game.bump(user.character, 'ptourGames');
    if (place === 1) game.bump(user.character, 'ptourWins');
    if (place <= 3) game.bump(user.character, 'ptourPodiums');
    for (const g of played) {
      const r = g.ranking.find((x) => x.key === f.key);
      if (!r) continue;
      const won = g.coop ? g.coop.medal === 'or' : r.rank === 1;
      game.bump(user.character, 'partyGames');
      if (won) game.bump(user.character, 'partyWins');
      const cu = Rules.partyCounterUpdates(g.game, r, won);
      for (const [k, n] of Object.entries(cu.add)) game.bump(user.character, k, n);
      for (const [k, v] of Object.entries(cu.max)) user.character.counters[k] = Math.max(user.character.counters[k] || 0, v);
    }
    io.to('user:' + user.id).emit('reward', { type: 'partytour', reward, levels, rank: place, points: row ? row.points : 0 });
    recordBattle(f, user, place === 1 ? 'win' : 'end', { ptour: true, rank: place, points: row ? row.points : 0, wins: row ? row.wins : 0 });
    pushMe(user);
  }
  db.save();
  const top = result.ranking[0];
  notifyBets(top ? bets.settle([top.key], top.name) : bets.refundAll());
  if (top) {
    const podium = result.ranking.slice(1, 3).map((r) => `${r.place === 2 ? '🥈' : '🥉'} ${r.name} (${r.points} pts)`).join(' · ');
    announce(`🎊 Les boss acclament ${top.name}, champion du Tournoi Looteur-Party avec ${top.points} points !${podium ? ` ${podium}` : ''}`);
  }
  io.emit('leaderboard', leaderboard());
});

// Au lancement d'une partie, la potion équipée par chaque joueur est utilisée (elle quitte son emplacement).
battle.on('start', (fighters) => {
  battleGains.clear();
  if (battle.mode === 'gold' || battle.mode === 'party' || battle.mode === 'partytour') return; // pas de combat (mode bonus, mini-jeux) : la potion reste pour la prochaine partie
  for (const f of fighters) {
    const user = f.userId && db.state.users[f.userId];
    if (!user || !f.consumable) continue;
    game.useConsumable(user.character);
    game.addStat(user.character, 'potionsUsed');
    pushMe(user);
  }
  db.save();
});

// ---------- Mode entraînement ----------
/*
 * Duel privé contre un mannequin (classe et niveau au choix) ou contre le « fantôme » d'un autre joueur (son build et
 * son équipement actuels). Simulé sur une Battle à part, diffusé seulement au joueur ; aucune récompense, la potion
 * équipée est utilisée sans être consommée.
 */
const trainings = new Map(); // userId → Battle

function stopTraining(userId) {
  const b = trainings.get(userId);
  if (!b) return;
  b.stopLoop();
  clearTimeout(b.trainingTimer);
  b.removeAllListeners();
  trainings.delete(userId);
}

app.get('/api/training/opponents', requirePlayer, (req, res) => {
  res.json(players()
    .filter((u) => !u.banned && u.id !== req.user.id && u.character.cls)
    .map((u) => ({ id: u.id, name: u.twitchDisplayName || u.username, cls: u.character.cls, level: u.character.level, ghost: !!u.ghost }))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))
    .slice(0, 300));
});

app.post('/api/training/start', requirePlayer, (req, res) => {
  try {
    const user = req.user;
    game.requireCharter(user.character);
    if (!user.character.cls) throw new Error('Choisis d\'abord une classe');
    stopTraining(user.id);
    if (autoPresetFor(user, 'combat')) { db.save(); pushMe(user); } // preset Combat avant de calculer ses stats
    if (trainings.size >= Rules.TRAINING.maxConcurrent) throw new Error('Trop d\'entraînements en cours, réessaie dans un instant');
    // Répétition du mode Solo (Expédition, Défi des boss) ou Boss Rush en solo : sans énergie, sans récompense,
    // rien n'est compté.
    if (req.body.opponent === 'expedition' || req.body.opponent === 'boss' || req.body.opponent === 'rush') {
      const kind = req.body.opponent;
      const bossId = kind === 'boss' ? String(req.body.boss || 'troll') : 'troll';
      if (!Rules.bossInfo(bossId)) throw new Error('Boss inconnu');
      const difficulty = kind !== 'expedition' ? String(req.body.difficulty || 'normal') : null;
      if (kind !== 'expedition' && !Rules.BOSS_CHALLENGE[difficulty]) throw new Error('Difficulté inconnue');
      const b = new Battle({ solo: { kind, level: user.character.level, difficulty, training: true } });
      b.openQueue(60, kind === 'boss' ? 'boss' : kind === 'rush' ? 'rush' : 'dungeon', bossId);
      clearTimeout(b.queueTimer);
      b.join({ ...participantFromUser(user), consumable: null });
      const room = 'user:' + user.id;
      b.on('queue', (q) => io.to(room).emit('trainingQueue', { ...q, training: true }));
      b.on('frame', (f) => io.to(room).emit('trainingFrame', f));
      b.on('coopEnd', () => { clearTimeout(b.trainingTimer); trainings.delete(user.id); });
      b.setSpeed(Rules.SOLO.speeds.includes(Number(req.body.speed)) ? Number(req.body.speed) : 1);
      b.start(null, null);
      trainings.set(user.id, b);
      b.trainingTimer = setTimeout(() => b.abandon(), Rules.TRAINING.soloMaxDuration * 1000);
      b.trainingTimer.unref();
      const B = Rules.bossInfo(bossId);
      res.json({ ok: true, opponent: kind === 'boss'
        ? { name: B.name, level: user.character.level, difficulty }
        : kind === 'rush' ? { name: 'Boss Rush', level: user.character.level, difficulty }
          : { name: 'Expédition', level: user.character.level } });
      return;
    }
    let opponent;
    if (req.body.opponent === 'player') {
      const other = db.state.users[req.body.id];
      if (!other || other.role !== 'player' || !other.character || other.banned) throw new Error('Joueur introuvable');
      if (other.id === user.id) throw new Error('Choisis un autre joueur que toi');
      game.upgrade(other.character);
      opponent = { ...participantFromUser(other), key: 'g' + other.id, userId: null, bot: true };
    } else {
      const level = Math.max(1, Math.min(Rules.TRAINING.maxLevel, Math.floor(Number(req.body.level) || 1)));
      const cls = Rules.CLASSES.includes(req.body.cls) ? req.body.cls : Rules.CLASSES[Math.floor(Math.random() * Rules.CLASSES.length)];
      opponent = makeNpc('mannequin', `Mannequin ${Rules.CLASS_INFO[cls].label}`, level, cls);
      opponent.consumable = null;
    }
    const b = new Battle();
    b.balance = false; // duel d'entraînement : pas de bonus du plus faible
    b.openQueue(60, 'br');
    clearTimeout(b.queueTimer);
    b.join(participantFromUser(user));
    b.join(opponent);
    const room = 'user:' + user.id;
    b.on('queue', (q) => io.to(room).emit('trainingQueue', { ...q, training: true }));
    b.on('frame', (f) => io.to(room).emit('trainingFrame', f));
    b.on('end', () => { clearTimeout(b.trainingTimer); trainings.delete(user.id); });
    b.start(null, null);
    trainings.set(user.id, b);
    // Garde-fou : un entraînement ne dure jamais plus de TRAINING.maxDuration secondes.
    b.trainingTimer = setTimeout(() => {
      if (b.phase !== 'battle') return;
      const alive = b.fighters.filter((f) => f.alive).sort((x, y) => y.hp / y.maxHp - x.hp / x.maxHp);
      b.finish(alive[0] || null);
    }, Rules.TRAINING.maxDuration * 1000);
    res.json({ ok: true, opponent: { name: opponent.name, cls: opponent.cls, level: opponent.level } });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Entraînement en mode Solo : choix de la relique et vitesse, comme une vraie partie solo.
function trainingSolo(req) {
  const b = trainings.get(req.user.id);
  if (!b || !b.solo || b.phase !== 'battle') throw new Error('Aucun entraînement solo en cours');
  return b;
}
app.post('/api/training/relic', requirePlayer, action((req) => {
  const id = trainingSolo(req).chooseRelic(String(req.body.id || ''));
  if (!id) throw new Error('Cette relique n\'est pas proposée');
  return { id };
}));
// Boss Rush d'entraînement : le choix entre deux boss se fait en cliquant (pas de vote du chat).
app.post('/api/training/rush', requirePlayer, action((req) => {
  const id = trainingSolo(req).chooseRush(String(req.body.id || ''));
  if (!id) throw new Error('Ce choix n\'est pas proposé');
  return { id };
}));
app.post('/api/training/speed', requirePlayer, action((req) => {
  const speed = Number(req.body.speed);
  if (!Rules.SOLO.speeds.includes(speed)) throw new Error('Vitesse inconnue');
  trainingSolo(req).setSpeed(speed);
  return { speed };
}));

app.post('/api/training/stop', requirePlayer, (req, res) => {
  stopTraining(req.user.id);
  io.to('user:' + req.user.id).emit('trainingQueue', { phase: 'idle', mode: 'br', training: true, participants: [], result: null });
  res.json({ ok: true });
});


// ---------- Marché entre joueurs ----------

// Prévient un joueur (en direct) qu'il a du courrier, et rafraîchit sa fiche.
function notifyMail(user) {
  pushMe(user);
  const last = user.character.mail[0];
  if (last) io.to('user:' + user.id).emit('mail', last);
}

// Ventes expirées : objets rendus et vendeurs prévenus (avant chaque lecture ou action sur le marché).
function sweepMarket() {
  const touched = market.sweep();
  for (const u of touched) notifyMail(u);
  return touched.length;
}

app.get('/api/market', requirePlayer, (req, res) => {
  sweepMarket();
  const orders = market.list();
  res.json({ orders, mine: orders.filter((o) => o.sellerId === req.user.id).length });
});

app.post('/api/market/sell', requirePlayer, action((req) => {
  sweepMarket();
  const r = market.sell(req.user, String(req.body.itemId || ''), req.body.price);
  io.emit('market');
  return { tax: r.tax, orderId: r.order.id };
}));

app.post('/api/market/buy', requirePlayer, action((req) => {
  sweepMarket();
  const r = market.buy(req.user, String(req.body.orderId || ''));
  notifyMail(r.seller);
  io.emit('market');
  return { item: r.item, price: r.price };
}));

app.post('/api/market/cancel', requirePlayer, action((req) => {
  sweepMarket();
  const r = market.cancel(req.user, String(req.body.orderId || ''));
  io.emit('market');
  return { item: r.item };
}));

app.post('/api/mail/read', requirePlayer, action((req) => market.readMail(req.user)));
app.post('/api/mail/claim', requirePlayer, action((req) => market.claimMail(req.user, String(req.body.id || ''))));

// ---------- Mode Solo (V2) ----------
/*
 * Expédition (profondeurs + reliques) ou Défi des boss, contre 1 énergie. Simulé sur une Battle à part, diffusé
 * seulement au joueur (« soloQueue » / « soloFrame »), sans potion. Les gains sont crédités à la fin.
 */
const solos = new Map(); // userId → Battle

function soloIdle() {
  return { phase: 'idle', mode: 'dungeon', solo: null, participants: [], result: null };
}

function endSolo(userId) {
  const b = solos.get(userId);
  if (!b) return;
  b.stopLoop();
  clearTimeout(b.soloTimer);
  b.removeAllListeners();
  solos.delete(userId);
}

function soloRewards(user, result, f = null) {
  const c = user.character;
  game.upgrade(c);
  c.soloActive = null;
  let levels = 0;
  // Clés de boss trouvées dans l'Expédition (jamais en répétition) : gardées même en cas de défaite
  let keys = result.solo === 'expedition' && !result.training ? Math.max(0, result.keys || 0) : 0;
  if (keys) game.addKeys(c, keys);
  if (result.reward) {
    const reward = { xp: result.reward.xp, gold: result.reward.gold, chests: result.reward.chests };
    levels = game.grant(c, reward);
    io.to('user:' + user.id).emit('reward', { type: 'solo_' + result.solo, reward, levels, depth: result.depth, keys: keys || undefined });
  }
  if (result.solo === 'expedition') {
    c.counters.expeditionBest = Math.max(c.counters.expeditionBest || 0, result.depth || 0);
    if (result.relics && result.relics.length) game.bump(c, 'relics', result.relics.length);
  }
  if (result.solo === 'boss' && result.victory) {
    const id = result.boss.id;
    petDrop(user, id);
    game.bump(c, 'challengeWins');
    game.addBossCup(c, id, result.difficulty); // coupe de cette difficulté (onglet Solo)
    if (Rules.SOLO_BOSS_COUNTER[id]) game.bump(c, Rules.SOLO_BOSS_COUNTER[id]);
    if (Rules.BOSS_WIN_COUNTER[id]) game.bump(c, Rules.BOSS_WIN_COUNTER[id]);
    // Héroïque ou plus : débloque la peau légendaire du boss ; Légendaire ou plus : skins d'exploit (100 victoires)
    const rank = Rules.challengeRank(result.difficulty);
    if (rank >= Rules.challengeRank('heroique')) {
      game.bump(c, 'heroWins');
      if (Rules.HERO_BOSS_COUNTER[id]) game.bump(c, Rules.HERO_BOSS_COUNTER[id]);
    }
    if (rank >= Rules.challengeRank('legendaire')) {
      game.bump(c, 'legendWins');
      if (Rules.LEGEND_BOSS_COUNTER[id]) game.bump(c, Rules.LEGEND_BOSS_COUNTER[id]);
    }
    // Défis ultimes : chaque palier réussi compte aussi pour ceux du dessous
    if (rank >= Rules.challengeRank('fabuleux')) game.bump(c, 'fabuleuxWins');
    if (rank >= Rules.challengeRank('mythique')) game.bump(c, 'mythiqueWins');
    if (rank >= Rules.challengeRank('divin')) game.bump(c, 'divinWins');
  }
  // Historique : expédition (profondeur) ou défi (vie restante du boss)
  game.recordActivity(c, {
    mode: result.solo === 'expedition' ? 'expedition' : 'challenge',
    outcome: result.solo === 'expedition' ? 'end' : result.victory ? 'win' : 'loss',
    kills: f ? f.kills : 0, deaths: f && !f.alive ? 1 : 0, dealt: f ? Math.round(f.dealt) : 0, taken: f ? Math.round(f.taken) : 0,
    bossDealt: f ? Math.round(f.bossDealt || 0) : 0, duration: result.duration,
    gains: { xp: result.reward ? result.reward.xp : 0, gold: result.reward ? result.reward.gold : 0, chests: result.reward ? result.reward.chests : 0, keys: keys || undefined },
    details: result.solo === 'expedition'
      ? { depth: result.depth || 0, relics: (result.relics || []).length, abandoned: !!result.abandoned }
      : { boss: result.boss.id, difficulty: result.difficulty, bossHp: Math.round((result.boss.hp / result.boss.maxHp) * 100), abandoned: !!result.abandoned },
  });
  db.save();
  pushMe(user);
}

app.post('/api/solo/start', requirePlayer, (req, res) => {
  try {
    const user = req.user;
    const c = user.character;
    game.requireCharter(c);
    if (!c.cls) throw new Error('Choisis d\'abord une classe');
    if (solos.has(user.id) || c.soloActive) throw new Error('Tu as déjà une partie solo en cours');
    const kind = String(req.body.kind || '');
    if (!Rules.SOLO_MODES[kind]) throw new Error('Mode solo inconnu');
    const bossId = kind === 'boss' ? String(req.body.boss || 'troll') : null;
    if (kind === 'boss' && !Rules.bossInfo(bossId)) throw new Error('Boss inconnu');
    const difficulty = kind === 'boss' ? String(req.body.difficulty || 'normal') : null;
    if (kind === 'boss' && !Rules.BOSS_CHALLENGE[difficulty]) throw new Error('Difficulté inconnue');
    if (solos.size >= Rules.SOLO.maxConcurrent) throw new Error('Trop de parties solo en cours, réessaie dans un instant');
    if (kind === 'boss') game.spendKey(c);
    else game.spendEnergy(c);
    autoPresetFor(user, 'combat'); // preset Combat avant de calculer ses stats
    c.soloActive = { kind, startedAt: Date.now() };
    db.save();

    const b = new Battle({ solo: { kind, level: c.level, difficulty } });
    b.openQueue(60, kind === 'boss' ? 'boss' : 'dungeon', bossId || 'troll');
    clearTimeout(b.queueTimer);
    b.join({ ...participantFromUser(user), consumable: null });
    const room = 'user:' + user.id;
    b.on('queue', (q) => io.to(room).emit('soloQueue', q));
    b.on('frame', (f) => io.to(room).emit('soloFrame', f));
    b.on('coopEnd', (result, players) => {
      clearTimeout(b.soloTimer);
      soloRewards(user, result, players[0]);
      // La partie reste affichée (résultat) jusqu'à la suivante ; plus rien ne tourne.
      setImmediate(() => { if (solos.get(user.id) === b) { b.removeAllListeners(); solos.delete(user.id); } });
    });
    b.setSpeed(Rules.SOLO.speeds.includes(Number(req.body.speed)) ? Number(req.body.speed) : 1);
    b.start(null, null);
    solos.set(user.id, b);
    // Garde-fou : au-delà de SOLO.maxDuration, la partie s'arrête (l'Expédition garde ses étages).
    b.soloTimer = setTimeout(() => b.abandon(), Rules.SOLO.maxDuration * 1000);
    b.soloTimer.unref(); // n'empêche jamais le processus de s'arrêter
    pushMe(user);
    res.json({ ok: true, energy: game.energyOf(c), bossKeys: c.bossKeys });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

function soloOf(req) {
  const b = solos.get(req.user.id);
  if (!b || b.phase !== 'battle') throw new Error('Aucune partie solo en cours');
  return b;
}

app.post('/api/solo/relic', requirePlayer, action((req) => {
  const id = soloOf(req).chooseRelic(String(req.body.id || ''));
  if (!id) throw new Error('Cette relique n\'est pas proposée');
  return { id };
}));

app.post('/api/solo/speed', requirePlayer, action((req) => {
  const b = soloOf(req);
  const speed = Number(req.body.speed);
  if (!Rules.SOLO.speeds.includes(speed)) throw new Error('Vitesse inconnue');
  b.setSpeed(speed);
  return { speed };
}));

app.post('/api/solo/abandon', requirePlayer, action((req) => {
  soloOf(req).abandon();
}));

app.get('/api/solo/state', requirePlayer, (req, res) => {
  const b = solos.get(req.user.id);
  res.json(b ? { queue: b.publicQueue(), frame: b.frame() } : { queue: soloIdle(), frame: null });
});

// ---------- Temps réel ----------

io.on('connection', (socket) => {
  const user = userFromCookie(socket.request.headers.cookie);
  if (user) socket.join('user:' + user.id);
  // Tchat : seules les pages qui l'affichent s'abonnent (room « chat ») aux messages et à la présence
  socket.on('chat:join', () => { socket.join('chat'); socket.emit('chatOnline', onlineView()); });
  if (user && user.role === 'player') {
    online.set(user.id, (online.get(user.id) || 0) + 1);
    if (online.get(user.id) === 1) io.to('chat').emit('chatOnline', onlineView());
    socket.on('disconnect', () => {
      const n = (online.get(user.id) || 1) - 1;
      if (n > 0) online.set(user.id, n); else { online.delete(user.id); io.to('chat').emit('chatOnline', onlineView()); }
    });
  }
  // Étang partagé de la Pêche : l'onglet Pêche s'inscrit (fish:join) et se désinscrit (fish:leave, ou déconnexion)
  if (user && user.role === 'player') {
    socket.on('fish:join', () => {
      const u = db.state.users[user.id];
      if (!u) return;
      try {
        const r = pond.join(u, socket.id);
        socket.join('pond:' + r.pond);
        socket.emit('pond', pond.view(r.pond));
        if (r.arrived) fishLine(u, 'arrive sur le lac 🛶', 'fishjoin');
      } catch (err) { socket.emit('pondError', err.message); }
    });
    socket.on('fish:leave', () => pondLeave(socket, user.id));
    socket.on('fish:react', (e) => {
      try { pond.react(user.id, String(e)); } catch (err) { socket.emit('pondError', err.message); }
    });
    socket.on('disconnect', () => pondLeave(socket, user.id));
  }
  // Carte du monde : la page dit quel onglet est ouvert (joueurs en direct) ; l'onglet Carte s'abonne à la liste
  if (user && user.role === 'player') {
    socket.on('map:where', (tab) => worldmap.setWhere(socket.id, user.id, tab));
    socket.on('disconnect', () => worldmap.leave(socket.id));
  }
  socket.on('map:join', () => { socket.join('map'); socket.emit('mapLive', mapLive()); });
  socket.on('map:leave', () => socket.leave('map'));
  // Survivor : position du joueur (ZQSD), jusqu'à 30 fois par seconde
  if (user) socket.on('sv:pos', (msg) => survivor.input(user.id, msg));
  if (user) socket.on('party:in', (msg) => battle.partyInput('u' + user.id, msg || {})); // Looteur-Party : direction et appuis
  // Arène (arena.html, admin) : abonnement aux images de la bataille, avec une image complète tout de suite
  socket.on('arena:join', () => { socket.join('arena'); socket.emit('frame', battle.frame()); });
  socket.on('arena:leave', () => socket.leave('arena'));
  socket.emit('queue', queueView());
});

// L'apparence d'un pêcheur a changé (barque) : l'étang est prévenu
function pondRefresh(user) {
  const id = pond.pondOf(user.id);
  if (!id) return;
  const m = pond.memberOf(user.id);
  m.info = pond.describe(user);
  io.to('pond:' + id).emit('pond', pond.view(id));
}
function pondLeave(socket, userId) {
  const id = pond.pondOf(userId);
  const r = pond.leave(userId, socket.id);
  if (id) socket.leave('pond:' + id);
  if (r.left && db.state.users[userId]) fishLine(db.state.users[userId], 'rentre au port ⚓', 'fishjoin');
}

// ---------- Démarrage ----------

// Tout ce qui a des effets de bord permanents (port, chat Twitch, minuteurs, signaux) est ici,
// pour que `require('./index')` reste sans effet dans les tests.
function start(port = PORT) {
  startTwitch();
  setInterval(() => io.emit('twitch', twitch.status()), 5000);
  // Marché : les ventes expirées rendent leurs objets (et préviennent les vendeurs), même si personne n'ouvre le marché.
  setInterval(() => { if (sweepMarket()) io.emit('market'); }, 5 * 60 * 1000);
  // Survivor : 20 pas de simulation par seconde pour toutes les parties en cours.
  setInterval(survivorTick, 50);
  // Planification : ouvre la file à l'heure dite, lance la partie à la fin des 5 min de file.
  setInterval(() => scheduleTick(), 5000);
  setInterval(() => fishTick(), 5000);
  setInterval(() => xmasTick(), 5000);
  scheduleFall(); // chute de GROKK.EXE juste avant un redémarrage : son dernier râle a quand même lieu
  setInterval(() => loreTick(), 60000); // GROKK.EXE dans le tchat, passage à la fin du monde
  setInterval(() => mapTick(), 3000); // joueurs en direct sur la carte du monde

  // Nettoyage des sessions expirées.
  setInterval(() => {
    const now = Date.now();
    for (const [token, s] of Object.entries(db.state.sessions)) if (s.expires < now) delete db.state.sessions[token];
    db.save();
  }, 3600 * 1000);

  process.on('SIGINT', () => { db.flush(); process.exit(0); });
  process.on('SIGTERM', () => { db.flush(); process.exit(0); });

  server.listen(port, '0.0.0.0', () => {
    console.log(`Zer0Loot Battle Royale → http://localhost:${port}`);
  });
}

if (require.main === module) start();

module.exports = {
  survivorTick, scheduleTick, fishTick, xmasTick, loreTick, mapLive, mapTick, app, server, io, battle, bets, start, trainings, solos, refundSoloRuns, chatCommand, soloRewards, twitchAccount };

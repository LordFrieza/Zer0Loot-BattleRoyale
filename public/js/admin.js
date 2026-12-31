/* Page admin : contrôle de la file et de la bataille. */
const $ = (id) => document.getElementById(id);
const socket = io();
new ArenaView($('arena'), socket);
// Tchat des joueurs, en mode modération
Chat.mount($('admin-chat'), 'admin');
Chat.init(socket);
Sound.bindVolume($('sound-ctl'));
$('obs-url').textContent = location.origin + '/arena.html';

const PHASES = { idle: 'En attente', queue: 'File ouverte', ready: 'File fermée', battle: 'Combat', ended: 'Terminé' };
let queue = null;

async function run(url, body = {}) {
  $('error').textContent = '';
  try {
    return await api(url, body);
  } catch (err) {
    $('error').textContent = err.message;
    return null;
  }
}

// ---------- Mode de jeu ----------
let selectedMode = 'br';
let selectedBoss = 'troll';
let selectedDiff = 'vote'; // difficulté du Combat de Boss : votée par le chat, ou imposée
let selectedParty = 'random'; // mini-jeu de Looteur-Party : au hasard, ou choisi
try { if (Rules.GAME_MODES[localStorage.getItem('zl_admin_mode')]) selectedMode = localStorage.getItem('zl_admin_mode'); } catch (e) { /* ignore */ }
try { if (Rules.BOSSES[localStorage.getItem('zl_admin_boss')]) selectedBoss = localStorage.getItem('zl_admin_boss'); } catch (e) { /* ignore */ }

function renderModes() {
  $('mode-btns').innerHTML = Object.entries(Rules.GAME_MODES).map(([k, m]) =>
    `<button class="${selectedMode === k ? 'active' : ''}" data-mode="${k}" style="--c:${m.color}">${m.icon} ${m.label}</button>`).join('');
  $('mode-btns').querySelectorAll('[data-mode]').forEach((b) => {
    b.onclick = () => {
      selectedMode = b.dataset.mode;
      try { localStorage.setItem('zl_admin_mode', selectedMode); } catch (e) { /* ignore */ }
      renderModes();
    };
  });
  // Choix du boss, une fois « Combat de Boss » sélectionné
  $('boss-pick').style.display = selectedMode === 'boss' ? '' : 'none';
  $('boss-pick').innerHTML = '<div class="boss-pick-title">Boss à affronter</div>' + Object.values(Rules.BOSSES).map((B) =>
    `<button class="${selectedBoss === B.id ? 'active' : ''}" data-boss="${B.id}" style="--c:${B.color}" title="${esc(B.desc)}">${B.icon} ${esc(B.name)}</button>`).join('');
  $('boss-pick').insertAdjacentHTML('beforeend', '<div class="boss-pick-title">Difficulté</div>' + [['vote', '🗳️', 'Vote du chat']].concat(Rules.BOSS_RAID_ORDER.map((d) => [d, Rules.BOSS_RAID_DIFF[d].icon, Rules.BOSS_RAID_DIFF[d].label])).map(([d, ic, label]) =>
    `<button class="${selectedDiff === d ? 'active' : ''}" data-diff="${d}" title="${d === 'vote' ? 'Les spectateurs votent pendant la file (!normal, !heroique…)' : `Récompense ×${String(Rules.BOSS_RAID_DIFF[d].reward).replace('.', ',')}`}">${ic} ${label}</button>`).join(''));
  $('boss-pick').querySelectorAll('[data-diff]').forEach((b) => { b.onclick = () => { selectedDiff = b.dataset.diff; renderModes(); }; });
  $('boss-pick').querySelectorAll('[data-boss]').forEach((b) => {
    b.onclick = () => {
      selectedBoss = b.dataset.boss;
      try { localStorage.setItem('zl_admin_boss', selectedBoss); } catch (e) { /* ignore */ }
      renderModes();
    };
  });
  // Choix du mini-jeu, une fois « Looteur-Party » sélectionné
  if (selectedMode === 'party') {
    $('boss-pick').style.display = '';
    $('boss-pick').innerHTML = '<div class="boss-pick-title">Mini-jeu</div>' + [['random', { icon: '🎲', label: 'Au hasard', color: '#ff7ad9', desc: 'Tiré au hasard à l\'ouverture de la file' }]].concat(Object.entries(Rules.PARTY.games)).map(([id, G]) =>
      `<button class="${selectedParty === id ? 'active' : ''}" data-party="${id}" style="--c:${G.color}" title="${esc(G.desc)}">${G.icon} ${esc(G.label)}${G.coop ? ' 🤝' : ''}</button>`).join('');
    $('boss-pick').querySelectorAll('[data-party]').forEach((b) => { b.onclick = () => { selectedParty = b.dataset.party; renderModes(); }; });
  }
  const m = Rules.GAME_MODES[selectedMode];
  let desc = `<b style="color:${m.color}">${m.icon} ${m.label}</b> — ${m.desc}`;
  if (selectedMode === 'party' && Rules.PARTY.games[selectedParty]) desc += `<br><b style="color:${Rules.PARTY.games[selectedParty].color}">${Rules.PARTY.games[selectedParty].label}</b> : ${Rules.PARTY.games[selectedParty].desc}`;
  if (queue && queue.mode === 'party' && queue.party && ['queue', 'ready', 'battle'].includes(queue.phase)) desc += `<br>🎉 Mini-jeu de la file : <b>${Rules.PARTY.games[queue.party].icon} ${Rules.PARTY.games[queue.party].label}</b>`;
  if (selectedMode === 'boss') desc += `<br><b style="color:${Rules.BOSSES[selectedBoss].color}">${Rules.BOSSES[selectedBoss].name}</b> : ${Rules.BOSSES[selectedBoss].desc}`;
  const dv = queue && queue.diffVote;
  if (dv) {
    const L = Rules.BOSS_RAID_DIFF[dv.leading];
    desc += dv.fixed ? `<br>🎚️ Difficulté imposée : <b>${L.icon} ${L.label}</b>` : `<br>🗳️ Vote de la difficulté (${dv.total} voix) : en tête <b>${L.icon} ${L.label}</b> — ${dv.options.filter((o) => o.votes).map((o) => `${Rules.BOSS_RAID_DIFF[o.id].label} ${o.votes}`).join(' · ') || 'aucune voix'}`;
  }
  if (queue && ['queue', 'ready'].includes(queue.phase) && queue.mode === 'boss' && selectedMode === 'boss' && queue.boss !== selectedBoss) {
    desc += `<br>⚠️ La file ouverte est contre <b>${Rules.BOSSES[queue.boss].name}</b> : rouvre la file pour changer de boss.`;
  }
  if (queue && ['queue', 'ready'].includes(queue.phase) && queue.mode !== selectedMode) {
    desc += `<br>⚠️ La file ouverte est en mode <b>${Rules.GAME_MODES[queue.mode].label}</b> : rouvre la file pour changer de mode.`;
  }
  $('mode-desc').innerHTML = desc;
  $('open').textContent = `Ouvrir la file (${m.label})`;
  // Le bouton de lancement suit le mode de la file ouverte (ou le mode choisi s'il n'y a pas de file).
  const live = queue && ['queue', 'ready', 'battle'].includes(queue.phase) ? queue.mode : selectedMode;
  const liveBoss = Rules.BOSSES[queue && queue.boss && ['queue', 'ready', 'battle'].includes(queue.phase) ? queue.boss : selectedBoss];
  $('start').textContent = live === 'boss' ? `${liveBoss.icon} LANCER LE COMBAT CONTRE ${liveBoss.short.toUpperCase()}` : live === 'dungeon' ? '🏰 LANCER LE RAID' : live === 'koth' ? '👑 LANCER LE ROI DE LA COLLINE' : live === 'clans' ? '⚔️ LANCER LA GUERRE DES CLANS' : live === 'gold' ? '🪙 LANCER LA RUÉE VERS L\'OR' : live === 'rush' ? '💀 LANCER LE BOSS RUSH' : live === 'tourney' ? '🏆 LANCER LE TOURNOI' : live === 'partytour' ? '🎊 LANCER LE TOURNOI LOOTEUR-PARTY' : live === 'party' ? '🎉 LANCER LA LOOTEUR-PARTY' : live === 'worldboss' ? '🎅 LANCER LE WORLD BOSS' : '⚔️ LANCER LA BATAILLE';
}

$('open').onclick = async () => (queue && queue.participants.length && queue.phase !== 'ended' && !await confirmBox('Rouvrir la file ? Les inscrits actuels seront retirés.')) || run('/api/admin/queue/open', { seconds: Math.round(Number($('duration').value) * 60), mode: selectedMode, boss: selectedMode === 'party' ? selectedParty : selectedBoss, difficulty: selectedMode === 'boss' ? selectedDiff : undefined });
$('close').onclick = () => run('/api/admin/queue/close');
$('reset').onclick = async () => {
  if (queue && queue.phase === 'battle' && !await confirmBox('Annuler la bataille en cours ? Aucune récompense de victoire ne sera donnée.')) return;
  run('/api/admin/battle/reset');
};
$('add-bots').onclick = () => run('/api/admin/queue/bots', { count: Number($('bots').value) });
$('simulate').onclick = async () => {
  const r = await run('/api/admin/queue/simulate', { login: $('sim-login').value });
  if (r && !r.joined) $('error').textContent = 'Déjà inscrit.';
};

function render() {
  const q = queue;
  $('phase').textContent = PHASES[q.phase];
  $('open').disabled = q.phase === 'battle';
  $('close').disabled = q.phase !== 'queue';
  const mode = Rules.GAME_MODES[q.mode] || Rules.GAME_MODES.br;
  $('start').disabled = !(q.phase === 'queue' || q.phase === 'ready') || q.participants.length < mode.minPlayers;
  renderModes();
  $('add-bots').disabled = q.phase !== 'queue';
  $('simulate').disabled = q.phase !== 'queue';
  renderPoll();
  $('count').textContent = q.participants.length;
  $('plist').innerHTML = q.participants.length
    ? q.participants.map((p) => `<div><span>${p.clan ? Rules.CLANS.teams[p.clan].icon + ' ' : ''}${p.bot ? '🤖' : '👤'} ${p.cls ? Rules.CLASS_INFO[p.cls].icon + ' ' : ''}${esc(p.name)}</span><span class="muted">Niv. ${p.level}</span></div>`).join('')
    : '<span class="muted">Personne pour l\'instant.</span>';
}

// Sondage du donjon en cours : décompte des voix et clôture anticipée.
function renderPoll() {
  const poll = queue && queue.poll;
  $('poll-admin').style.display = poll ? '' : 'none';
  if (!poll) return;
  const total = poll.options.reduce((a, o) => a + o.votes, 0);
  $('poll-admin').innerHTML = `<b>🗳️ ${poll.rush ? `Vote après le boss n°${poll.room}` : `Sondage de la salle ${poll.room}`}</b> <span class="countdown" id="poll-cd"></span>
    ${poll.options.map((o) => { const b = o.label ? o : Rules.DUNGEON_BOONS[o.id]; return `<div style="--c:${b.color}">${b.icon} <b>${b.label}</b> <span class="muted">${b.cmd}</span> — ${o.votes} voix${total ? ` (${Math.round((o.votes / total) * 100)} %)` : ''}</div>`; }).join('')}
    <button class="secondary small" id="poll-close">Clore le sondage maintenant</button>`;
  $('poll-close').onclick = () => run('/api/admin/poll/close');
  tickPoll();
}
function tickPoll() {
  const el = $('poll-cd');
  if (el && queue && queue.poll) el.textContent = formatCountdown(queue.poll.endsAt - Date.now());
}
setInterval(tickPoll, 250);

socket.on('queue', (q) => { queue = q; render(); });

// ---------- World Boss (Père Grokk) et saison de Noël ----------
let wbState = null;
let wbXmas = false;
function renderWorldBossAdmin() {
  const el = $('wb-admin');
  if (!el || !wbState) return;
  const v = wbState;
  const fmtN = (n) => Math.round(n).toLocaleString('fr-FR');
  el.innerHTML = `<p>Vie : <b>${fmtN(v.hp)} / ${fmtN(v.maxHp)}</b> (${(v.ratio * 100).toFixed(3)} %) · ${fmtN(v.battles)} partie(s) · ${fmtN(v.participants)} participant(s)${v.defeated ? ' · <b class="up">VAINCU</b>' : ''}</p>
    <div class="row"><label>Vie maximale <input id="wb-max" type="number" min="1" step="1000000" value="${v.maxHp}" style="width:180px"></label>
      <button class="small" id="wb-max-save">Enregistrer</button>
      <span class="muted">Les dégâts déjà faits sont gardés : baisser la vie max rapproche sa chute.</span></div>
    <div class="row">Saison de Noël (décor, événements rares, barre du boss) :
      ${['auto', 'on', 'off'].map((m) => `<button class="small secondary" data-season="${m}">${m === 'auto' ? 'Auto (décembre)' : m === 'on' ? 'Forcée' : 'Coupée'}</button>`).join('')}
      <span class="muted">En ce moment : <b>${wbXmas ? 'Noël 🎄' : 'hors saison'}</b></span></div>
    <div class="row"><label>Vie restante <input id="wb-hp" type="number" min="1" step="1000" value="${v.hp}" style="width:180px"></label>
      <button class="small" id="wb-hp-save">Corriger</button>
      <span class="muted">PV retirés : <b>${fmtN(v.dealt || 0)}</b> · dégâts comptés aux joueurs : <b>${fmtN(v.counted || 0)}</b></span>
      ${(v.dealt || 0) > (v.counted || 0) * 1.05 + 1000 && !v.defeated ? `<button class="small secondary" id="wb-recount" title="Rend au boss les PV retirés sans qu'aucun joueur ne les ait infligés (bug du poison)">↩️ Recaler sur les dégâts comptés (+${fmtN((v.dealt || 0) - (v.counted || 0))} PV)</button>` : ''}</div>
    <div class="row"><button class="small danger" id="wb-reset">Nouvelle saison (vie pleine, participants effacés)</button></div>
    <p class="muted">Planifie le mode « World Boss » (par exemple 3 fois par jour) avec le planning ci-dessous ; chaque partie dure ${Rules.WORLD_BOSS.duration / 60} min.</p>`;
  $('wb-max-save').onclick = () => api('/api/admin/worldboss', { maxHp: Number($('wb-max').value) }).then((r) => { wbState = r.worldBoss; wbXmas = r.xmas; renderWorldBossAdmin(); toast('🎅 Vie maximale enregistrée'); }).catch((e) => toast('⚠️ ' + e.message));
  el.querySelectorAll('[data-season]').forEach((b) => { b.onclick = () => api('/api/admin/worldboss', { season: b.dataset.season }).then((r) => { wbState = r.worldBoss; wbXmas = r.xmas; renderWorldBossAdmin(); }).catch((e) => toast('⚠️ ' + e.message)); });
  $('wb-hp-save').onclick = () => api('/api/admin/worldboss', { hp: Number($('wb-hp').value) }).then((r) => { wbState = r.worldBoss; renderWorldBossAdmin(); toast('🎅 Vie restante corrigée'); }).catch((e) => toast('⚠️ ' + e.message));
  if ($('wb-recount')) $('wb-recount').onclick = async () => { if (await confirmBox(`Rendre ${fmtN((v.dealt || 0) - (v.counted || 0))} PV au Père Grokk (PV retirés recalés sur les dégâts comptés aux joueurs) ?`)) api('/api/admin/worldboss', { recount: true }).then((r) => { wbState = r.worldBoss; renderWorldBossAdmin(); toast('🎅 Vie recalée'); }).catch((e) => toast('⚠️ ' + e.message)); };
  $('wb-reset').onclick = async () => { if (await confirmBox('Remettre le Père Grokk à pleine vie et effacer les participants ?')) api('/api/admin/worldboss', { reset: true }).then((r) => { wbState = r.worldBoss; renderWorldBossAdmin(); }).catch((e) => toast('⚠️ ' + e.message)); };
}
api('/api/season').then((r) => { wbState = r.worldBoss; wbXmas = r.xmas; renderWorldBossAdmin(); }).catch(() => {});
socket.on('worldBoss', (v) => { wbState = v; renderWorldBossAdmin(); });
// ---------- GROKK.EXE : fin du monde (31 décembre) et enquête de l'Archiviste ----------
let loreState = null;
function renderLoreAdmin() {
  const el = $('lore-admin');
  if (!el || !loreState) return;
  const v = loreState;
  const when = (ts) => new Date(ts).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
  const local = (ts) => { const d = new Date(ts - new Date(ts).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
  const steps = v.perStep.map((n, s) => `<span class="pill" title="Joueurs arrêtés à l'étape ${s}">${s === v.perStep.length - 1 ? '🛡️' : s}: <b>${n}</b></span>`).join(' ');
  el.innerHTML = `<p>Corruption du monde : <b>${Math.round(v.corruption * 100)} %</b>${v.defeated ? ' (GROKK.EXE vaincu)' : ''} · MONDE.SUPPRIMER() le <b>${when(v.endAt)}</b>
      · fin du monde <b>${v.finale ? 'EN COURS' : 'pas encore'}</b> · antidotes injectés : <b>${v.solvers}</b>${v.data ? '' : ' · <b class="down">fichier de l\'énigme absent !</b>'}</p>
    <p>Joueurs par étape de l'enquête : ${steps}</p>
    <p class="muted">Fragments scellés jusqu'à : ${v.noLocks ? '<b>sceaux levés</b>' : Object.entries(v.unlocks).map(([s, t]) => `n°${s} → ${when(t)}`).join(' · ')}</p>
    <div class="row">Fin du monde :
      ${['auto', 'on', 'off'].map((m) => `<button class="small ${v.finaleMode === m ? '' : 'secondary'}" data-finale="${m}">${m === 'auto' ? 'Auto (à la chute de GROKK.EXE)' : m === 'on' ? 'Déclencher maintenant' : 'Coupée'}</button>`).join('')}</div>
    <div class="row"><label>Heure de MONDE.SUPPRIMER() <input id="lore-end" type="datetime-local" value="${local(v.endAt)}"></label>
      <button class="small" id="lore-end-save">Enregistrer</button><button class="small secondary" id="lore-end-reset">Par défaut (31/12 23 h 59)</button></div>
    <div class="row"><label style="display:flex;flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="lore-nolocks" ${v.noLocks ? 'checked' : ''} style="width:auto"> Lever les sceaux de date (tous les fragments lisibles tout de suite)</label></div>
    <div class="row"><input id="lore-shout" maxlength="200" placeholder="Phrase de GROKK.EXE (vide = au hasard)" style="flex:1;min-width:200px">
      <button class="small" id="lore-shout-go">👾 Faire parler GROKK.EXE</button></div>
    ${v.firstsList.length ? `<p class="muted">Premiers : ${v.firstsList.sort((a, b) => a.step - b.step).map((f) => `n°${f.step} ${esc(f.name)}`).join(' · ')}</p>` : ''}
    ${v.solversList.length ? `<p>🛡️ Antivirus : ${v.solversList.map((s) => `<b>${esc(s.name)}</b>`).join(', ')}</p>` : ''}`;
  const post = (body, msg) => api('/api/admin/lore', body).then((r) => { loreState = r.lore; renderLoreAdmin(); if (msg) toast(msg); }).catch((e) => toast('⚠️ ' + e.message));
  el.querySelectorAll('[data-finale]').forEach((b) => { b.onclick = async () => { if (b.dataset.finale !== 'on' || await confirmBox('Déclencher la fin du monde maintenant, sur tous les écrans (et sur le stream) ?')) post({ finale: b.dataset.finale }); }; });
  $('lore-end-save').onclick = () => post({ endAt: new Date($('lore-end').value).getTime() }, '👾 Heure enregistrée');
  $('lore-end-reset').onclick = () => post({ endAt: null }, '👾 Heure par défaut');
  $('lore-nolocks').onchange = (e) => post({ noLocks: e.target.checked });
  $('lore-shout-go').onclick = () => api('/api/admin/lore/shout', { text: $('lore-shout').value }).then((r) => { $('lore-shout').value = ''; toast(`👾 « ${r.text} »`); }).catch((e) => toast('⚠️ ' + e.message));
}
function loadLoreAdmin() { api('/api/admin/lore').then((r) => { loreState = r; renderLoreAdmin(); }).catch(() => {}); }
loadLoreAdmin();
setInterval(loadLoreAdmin, 60000);

// La vraie fin (server/finale.js) : vidéo et musique envoyées depuis l'ordinateur de l'admin, et répétition pour lui seul
function renderFinAdmin(v) {
  const el = $('fin-admin');
  if (!el) return;
  const mo = (n) => `${(n / 1048576).toFixed(1).replace('.', ',')} Mo`;
  const slot = (k, label, accept) => `<div class="row"><label>${label} : ${v.sizes[k] ? `<b>✅ en place (${mo(v.sizes[k])})</b>` : '<b class="down">pas encore envoyée</b>'}
      <input type="file" id="fin-${k}" accept="${accept}"></label> ${v.sizes[k] ? `<button class="small secondary" data-fin-del="${k}">Retirer</button>` : ''}</div>`;
  el.innerHTML = `<h3>🎬 La fin de Minilooteur</h3>
    <p class="muted">Quand GROKK.EXE tombe, son dernier râle détruit le site : film, générique, puis écran de fin. Rien n'est effacé ; « Coupée » (plus haut) rouvre le site.
      Pour te connecter une fois le site détruit : <code>/index.html?admin=1</code></p>
    ${slot('film', '🎬 Vidéo (MP4)', 'video/mp4')}${slot('musique', '🎵 Musique du générique (MP3)', 'audio/mpeg')}
    <div class="row"><a class="button small" href="/fin.html" target="_blank" rel="noopener">▶ Répétition (toi seul)</a><span id="fin-msg" class="muted"></span></div>`;
  for (const k of ['film', 'musique']) {
    $(`fin-${k}`).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      $('fin-msg').textContent = `Envoi de ${f.name} (${mo(f.size)})… ne ferme pas la page.`;
      try {
        const r = await fetch(`/api/admin/fin/${k}`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
        const out = await r.json();
        if (!r.ok) throw new Error(out.error || 'Envoi refusé');
        toast(`🎬 ${f.name} est en place`);
        loadFinAdmin();
      } catch (err) { $('fin-msg').textContent = ''; toast('⚠️ ' + err.message); }
    };
  }
  el.querySelectorAll('[data-fin-del]').forEach((b) => { b.onclick = async () => { if (await confirmBox('Retirer ce fichier de la fin ?')) fetch(`/api/admin/fin/${b.dataset.finDel}`, { method: 'DELETE' }).then(loadFinAdmin); }; });
}
function loadFinAdmin() { api('/api/admin/fin').then(renderFinAdmin).catch(() => {}); }
loadFinAdmin();
socket.on('lore', loadLoreAdmin);
socket.on('twitch', (s) => {
  $('twitch-status').innerHTML = `<span class="status-dot ${s.chatConnected ? 'on' : ''}"></span>Chat #${esc(s.channel)}${s.botCanSpeak ? ' (bot actif)' : ''}`;
});

api('/api/me').then((me) => { if (me.role !== 'admin') location.href = '/character.html'; }).catch(() => { location.href = '/'; });
api('/api/config').then((c) => socket.listeners('twitch')[0](c.twitch));

// ---------- Événement de bataille ----------
let pendingEvent = null;

function renderEvents() {
  const opts = [[null, '🚫 Aucun']].concat(Object.entries(Rules.BATTLE_EVENTS).map(([k, e]) => [k, `${e.icon} ${e.label}`])).concat([['random', '🎲 Random']]);
  $('event-btns').innerHTML = opts.map(([k, label]) => `<button class="${pendingEvent === k ? 'active' : ''}" data-ev="${k === null ? '' : k}">${label}</button>`).join('');
  $('event-btns').querySelectorAll('[data-ev]').forEach((b) => {
    b.onclick = async () => {
      const r = await run('/api/admin/event', { event: b.dataset.ev || null });
      if (r) { pendingEvent = r.pendingEvent; renderEvents(); }
    };
  });
  const ev = pendingEvent && Rules.BATTLE_EVENTS[pendingEvent];
  $('event-desc').innerHTML = pendingEvent === 'random'
    ? 'Prochaine bataille : <b>un événement tiré au hasard</b> parmi les 4.'
    : ev ? `Prochaine bataille : <b>${ev.icon} ${ev.label}</b> — ${ev.desc}` : 'Prochaine bataille : <b>aucun événement</b>.';
}

$('start').onclick = async () => {
  const r = await run('/api/admin/battle/start');
  if (r) { pendingEvent = r.pendingEvent; renderEvents(); }
};

// ---------- Joueurs ----------
let playersList = [];

async function loadPlayers() {
  try {
    playersList = await api('/api/admin/players');
    renderPlayers();
  } catch (e) { /* ignore */ }
}

function renderPlayers() {
  const q = $('players-search').value.trim().toLowerCase();
  const list = playersList
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.twitch || '').includes(q) || p.username.toLowerCase().includes(q))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  $('players-count').textContent = `${playersList.length} joueur(s)`;
  $('players').innerHTML = `<tr><th>Joueur</th><th>Classe</th><th>Niv.</th><th>🪙</th><th><i class="ico-chest"></i></th><th><i class="ico-emerald" title="Émeraudes"></i></th><th>V / K / B</th><th>Donner</th><th></th></tr>`
    + list.map((p) => {
      const ci = p.cls && Rules.CLASS_INFO[p.cls];
      return `<tr class="${p.banned ? 'banned' : ''}" data-id="${p.id}">
        <td><b>${esc(p.name)}</b>${p.twitch ? ` <span class="muted">@${esc(p.twitch)}</span>` : ''}${p.ghost ? '<span class="tag">sans compte</span>' : ''}${p.banned ? '<span class="tag red">banni</span>' : ''}
          ${p.title ? `<div class="muted" style="font-size:11px">« ${esc(p.title)} »</div>` : ''}
          ${p.ghost ? '' : `<div class="row" style="gap:6px;margin-top:4px;font-size:11px"><span class="muted" title="Adresse e-mail du compte (masquée)">✉️ ${p.email ? `${esc(p.email)} ${p.emailVerified ? '✅' : '(non confirmée)'}` : 'aucune adresse'}</span>
            <button class="small secondary" data-resetlink title="Créer un lien (48 h, une seule fois) pour que ce joueur choisisse un nouveau mot de passe">🔑 Lien mot de passe</button></div>`}
          ${p.drawing ? `<div class="row" style="gap:6px;margin-top:4px"><canvas width="36" height="36" class="drawing-thumb" data-pixels="${p.drawing}" title="Visage dessiné"></canvas>
            <button class="small secondary" data-cleardraw title="Effacer ce dessin (modération)">🧽 Effacer le dessin</button></div>` : ''}</td>
        <td>${ci ? `<span style="color:${ci.color}">${ci.icon} ${ci.label}</span>` : '—'}</td>
        <td>${p.level}</td><td>${p.gold}</td><td>${p.chests}</td><td>${p.emeralds || 0}</td>
        <td>${p.record.wins} / ${p.record.kills} / ${p.record.battles}</td>
        <td><div class="row" style="gap:4px;flex-wrap:nowrap">
          <input type="number" min="1" value="100" data-amount>
          <select data-kind><option value="gold">golds</option><option value="chests">coffres</option><option value="xp">XP</option><option value="energy">énergie</option><option value="keys">clés de boss</option><option value="emeralds">émeraudes</option><option value="pet">familier (au hasard)</option></select>
          <button class="small" data-give>Donner</button></div></td>
        <td><button class="small ${p.banned ? 'secondary' : 'danger'}" data-ban="${p.banned ? '0' : '1'}">${p.banned ? 'Débannir' : 'Bannir'}</button></td>
      </tr>`;
    }).join('');
  $('players').querySelectorAll('[data-give]').forEach((b) => {
    b.onclick = async () => {
      const row = b.closest('tr');
      const amount = Number(row.querySelector('[data-amount]').value);
      const kind = row.querySelector('[data-kind]').value;
      const r = await run(`/api/admin/players/${row.dataset.id}/give`, { [kind]: kind === 'pet' ? 'random' : amount });
      if (r) {
        const p = playersList.find((x) => x.id === row.dataset.id);
        toast(`🎁 ${amount} ${kind === 'gold' ? 'golds' : kind === 'chests' ? 'coffre(s)' : kind === 'energy' ? 'énergie(s)' : kind === 'keys' ? 'clé(s) de boss' : kind === 'emeralds' ? 'émeraude(s)' : kind === 'pet' ? 'familier' : 'XP'} donné(s) à ${p.name}`);
        loadPlayers();
      }
    };
  });
  $('players').querySelectorAll('canvas[data-pixels]').forEach((cv) => {
    const ctx = cv.getContext('2d');
    const n = Rules.DRAWING.size;
    const px = cv.width / n;
    ctx.fillStyle = '#f5d3b8';
    ctx.fillRect(0, 0, cv.width, cv.height);
    [...cv.dataset.pixels].forEach((ch, i) => {
      if (ch === '0') return;
      ctx.fillStyle = Rules.DRAWING.palette[Number(ch) - 1];
      ctx.fillRect((i % n) * px, Math.floor(i / n) * px, px, px);
    });
  });
  $('players').querySelectorAll('[data-cleardraw]').forEach((b) => {
    b.onclick = async () => {
      const row = b.closest('tr');
      const p = playersList.find((x) => x.id === row.dataset.id);
      if (!await confirmBox(`Effacer le visage dessiné de ${p.name} ?`)) return;
      const r = await run(`/api/admin/players/${row.dataset.id}/drawing/clear`, {});
      if (r) { toast(`🧽 Dessin de ${p.name} effacé`); loadPlayers(); }
    };
  });
  // Joueur qui a perdu son mot de passe : un lien à lui transmettre (Discord, message privé…)
  $('players').querySelectorAll('[data-resetlink]').forEach((b) => {
    b.onclick = async () => {
      const row = b.closest('tr');
      const p = playersList.find((x) => x.id === row.dataset.id);
      if (!await confirmBox(`Créer un lien de nouveau mot de passe pour ${p.name} ? Transmets-le-lui en privé : il permet de prendre le contrôle du compte.`)) return;
      const r = await run(`/api/admin/players/${row.dataset.id}/reset-link`, {});
      if (!r) return;
      try { await navigator.clipboard.writeText(r.url); } catch (e) { /* pas de presse-papiers */ }
      await alertBox(`Lien pour ${r.name} (valable ${r.hours} h, une seule fois) — copié dans le presse-papiers si possible :\n\n${r.url}`, { title: '🔑 Lien de nouveau mot de passe' });
    };
  });
  $('players').querySelectorAll('[data-ban]').forEach((b) => {
    b.onclick = async () => {
      const row = b.closest('tr');
      const p = playersList.find((x) => x.id === row.dataset.id);
      const ban = b.dataset.ban === '1';
      if (ban && !await confirmBox(`Bannir ${p.name} ? Il ne pourra plus se connecter ni rejoindre les batailles.`)) return;
      const r = await run(`/api/admin/players/${row.dataset.id}/ban`, { banned: ban });
      if (r) { toast(ban ? `⛔ ${p.name} est banni` : `✅ ${p.name} est débanni`); loadPlayers(); }
    };
  });
}

$('players-search').oninput = renderPlayers;
$('players-refresh').onclick = loadPlayers;
$('simulate-sub').onclick = async () => {
  const r = await run('/api/admin/simulate-sub', { login: $('sim-sub').value });
  if (r) { toast(`💜 Sub simulé : +${Rules.SUB_REWARD_GOLD} golds pour ${$('sim-sub').value}`); loadPlayers(); }
};

// ---------- Classements ----------
async function loadLeaderboard(data) {
  try { renderLeaderboard($('leaderboard'), data || await api('/api/leaderboard')); } catch (e) { /* ignore */ }
}
socket.on('leaderboard', (data) => { loadLeaderboard(data); loadPlayers(); });

api('/api/admin/state').then((st) => { pendingEvent = st.pendingEvent; renderEvents(); }).catch(() => {});
renderEvents();
renderModes();
loadPlayers();
loadLeaderboard();


// ---------- Historique global et échanges du marché ----------
$('history-mode').innerHTML = '<option value="">Tous les modes</option>'
  + Object.entries(Rules.GAME_MODES).map(([id, M]) => `<option value="${id}">${M.icon} ${M.label}</option>`).join('')
  + Object.entries(Rules.HISTORY_KINDS).map(([id, K]) => `<option value="${id}">${K.icon} ${K.label}</option>`).join('');

async function loadHistory() {
  try {
    const q = encodeURIComponent($('history-search').value.trim());
    const rows = await api(`/api/admin/history?q=${q}&mode=${$('history-mode').value}&limit=200`);
    $('admin-history').innerHTML = rows.length ? rows.map((e) => historyRowHtml(e, e.name)).join('') : '<div class="muted">Aucune partie enregistrée.</div>';
  } catch (err) { $('admin-history').innerHTML = `<div class="muted">${esc(err.message)}</div>`; }
}

const FLAG_LABEL = { pair: '🔁 même paire', cheap: '🎁 bradé', pricey: '💸 prix fou' };
async function loadTrades() {
  try {
    const q = encodeURIComponent($('trades-search').value.trim());
    let rows = await api(`/api/admin/market/trades?q=${q}`);
    if ($('trades-suspect').checked) rows = rows.filter((t) => t.flags.length);
    $('admin-trades').innerHTML = '<tr><th>Date</th><th>Vendeur</th><th>Acheteur</th><th>Objet</th><th>Prix</th><th>Signaux</th></tr>'
      + (rows.length ? rows.map((t) => `<tr class="${t.flags.length ? 'suspect' : ''}">
        <td>${new Date(t.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
        <td>${esc(t.seller)}</td><td>${esc(t.buyer)}</td>
        <td><b style="color:${Rules.RARITY_INFO[t.rarity].color}">${esc(t.item)}</b></td>
        <td>${t.price.toLocaleString('fr-FR')} 🪙</td>
        <td>${t.flags.map((f) => `<span class="flag">${FLAG_LABEL[f]}${f === 'pair' ? ` ×${t.pairCount}` : ''}</span>`).join('') || '—'}</td></tr>`).join('')
        : '<tr><td colspan="6" class="muted">Aucun échange.</td></tr>');
  } catch (err) { $('admin-trades').innerHTML = `<tr><td>${esc(err.message)}</td></tr>`; }
}

let histTimer = null;
$('history-search').oninput = () => { clearTimeout(histTimer); histTimer = setTimeout(loadHistory, 300); };
$('history-mode').onchange = loadHistory;
$('history-refresh').onclick = loadHistory;
let tradesTimer = null;
$('trades-search').oninput = () => { clearTimeout(tradesTimer); tradesTimer = setTimeout(loadTrades, 300); };
$('trades-suspect').onchange = loadTrades;
$('trades-refresh').onclick = loadTrades;
loadHistory();
loadTrades();

// ---------- Planification des parties ----------
(function () {
  const S = Rules.SCHEDULE;
  const daysBox = $('sched-days');
  daysBox.innerHTML = S.days.map((d, i) => `<label class="sched-day"><input type="checkbox" value="${i + 1}"> ${d.slice(0, 3)}</label>`).join('');
  $('sched-mode').innerHTML = Object.entries(Rules.GAME_MODES).map(([k, m]) => `<option value="${k}">${m.icon} ${m.label}</option>`).join('');
  $('sched-boss').innerHTML = Object.values(Rules.BOSSES).map((B) => `<option value="${B.id}">${B.icon} ${esc(B.name)}</option>`).join('');
  $('sched-mode').onchange = () => { $('sched-boss').style.display = $('sched-mode').value === 'boss' ? '' : 'none'; };
  const label = (it) => {
    const m = Rules.GAME_MODES[it.mode];
    const B = it.mode === 'boss' && Rules.BOSSES[it.boss];
    return `${m.icon} ${m.label}${B ? ` · ${B.icon} ${esc(B.name)}` : ''}`;
  };
  function render(data) {
    const next = data.next[0];
    $('sched-list').innerHTML = (data.live ? `<div class="plan-live">🔴 ${label(data.live)} : file ouverte (lancement automatique à ${new Date(data.live.startAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})</div>` : '')
      + (data.items.length ? data.items.map((it) => `<div class="sched-row ${it.enabled === false ? 'off' : ''}">
        <b>${it.time}</b><span>${it.days.length === 7 ? 'Tous les jours' : it.days.map((d) => S.days[d - 1].slice(0, 3)).join(', ')}</span><span>${label(it)}</span>
        ${next && next.id === it.id ? `<span class="muted">prochain : ${S.days[next.dow - 1].toLowerCase()} ${next.time}</span>` : '<span></span>'}
        <button class="small secondary" data-stoggle="${it.id}" data-on="${it.enabled === false ? 1 : 0}">${it.enabled === false ? '▶ Activer' : '⏸ Désactiver'}</button>
        <button class="small danger" data-sdel="${it.id}">🗑</button></div>`).join('')
        : '<p class="muted">Aucun créneau. Choisis des jours, une heure et un mode, puis ajoute-le.</p>');
    $('sched-list').querySelectorAll('[data-stoggle]').forEach((b) => { b.onclick = () => post(`/api/admin/schedule/${b.dataset.stoggle}`, { enabled: b.dataset.on === '1' }); });
    $('sched-list').querySelectorAll('[data-sdel]').forEach((b) => {
      b.onclick = async () => { if (await confirmBox('Supprimer ce créneau ?')) post(`/api/admin/schedule/${b.dataset.sdel}/delete`, {}); };
    });
  }
  async function post(url, body) {
    try { await api(url, body); } catch (e) { toast('⚠️ ' + e.message); }
  }
  async function load() {
    try { render(await api('/api/admin/schedule')); } catch (e) { /* ignore */ }
  }
  $('sched-add').onclick = async () => {
    const days = [...daysBox.querySelectorAll('input:checked')].map((i) => Number(i.value));
    try {
      await api('/api/admin/schedule', { days, time: $('sched-time').value, mode: $('sched-mode').value, boss: $('sched-boss').value });
      toast('📅 Créneau ajouté');
      daysBox.querySelectorAll('input').forEach((i) => { i.checked = false; });
    } catch (e) { toast('⚠️ ' + e.message); }
  };
  socket.on('schedule', render);
  load();
})();

/*
 * Saison (décembre) :
 *  - barre de vie du World Boss (GROKK.EXE, le Père Grokk infecté) en haut de la page, en direct (#wb-bar, événement socket
 *    `worldBoss`), avec la corruption du monde et le compte à rebours de glitch.js (window.Lore) ;
 *  - décor de Noël quand la saison est ouverte : neige qui tombe, petites étoiles en haut, guirlande lumineuse, sapin et
 *    cadeaux dans un coin (classe `xmas` sur <body>) ;
 *  - merveilles rares (événement socket `xmasEvent`, décidé par le serveur) : flocon d'or, étoile filante ou Père Grokk
 *    en traîneau qui traversent l'écran ; un clic les attrape (/api/xmas/catch) et la récompense s'affiche.
 * Season.init(socket) charge /api/season puis suit les événements. Utilise les globales : api, esc, toast, Rules, Sound.
 */
(function () {
  const S = { wb: null, xmas: false };
  const fmt = (n) => Math.round(n).toLocaleString('fr-FR');

  // Récompenses de la chute (colis de la boîte aux lettres + skins)
  function rewardChips() {
    const D = Rules.WORLD_BOSS.defeat;
    const chips = [
      `<span class="wb-chip gold" title="Nouveau ! Chaque coffre doré contient 3 objets légendaires garantis">✨ <b>${fmt(D.goldChests)}</b> coffres dorés <i>3 légendaires chacun</i></span>`,
      ...[['📦', D.chests, 'coffres'], ['🗝️', D.keys, 'clés de boss'], ['🪙', D.gold, 'or'], ['💎', D.emeralds, 'émeraudes'], ['🎟️', D.casinoTickets, 'tickets de casino']]
        .map(([i, n, l]) => `<span class="wb-chip">${i} <b>${fmt(n)}</b> ${l}</span>`),
      '<span class="wb-chip skin" title="Peau « Grokk de Noël », aura « Aurore boréale », skin de familier Grokk de Noël">🎨 <b>Des skins</b> <i>Grokk de Noël · Aurore boréale · familier</i></span>',
      '<span class="wb-chip skin" title="Succès « Tombeur du Père Grokk » (+2 000 golds), à porter comme titre">🏷️ Titre <b>« Tombeur du Père Grokk »</b></span>',
    ];
    return chips.join('');
  }

  function renderBar() {
    const el = document.getElementById('wb-bar');
    if (!el) return;
    const v = S.wb;
    if (!v || (!v.season && !v.live)) { el.style.display = 'none'; return; }
    el.style.display = '';
    const pct = Math.max(0, Math.min(100, v.ratio * 100));
    const pctText = pct >= 10 ? pct.toFixed(1) : pct.toFixed(3);
    el.className = `wb-bar phase${v.phase}${v.live ? ' live' : ''}${v.defeated ? ' defeated' : ''}`;
    el.innerHTML = `<span class="wb-ico">${v.defeated ? '🛡️' : '👾'}</span><div class="wb-main">
        <div class="wb-top"><b class="wb-exe">World Boss : GROKK.EXE</b> <small class="muted">(le Père Grokk infecté)</small>${v.live ? '<span class="wb-live">● EN COMBAT</span>' : ''}
          <span class="wb-num">${v.defeated ? 'Vaincu ! 🎄' : `${fmt(v.hp)} / ${fmt(v.maxHp)} PV · <b>${pctText} %</b>`}</span></div>
        <div class="wb-track"><div class="wb-fill" style="width:${pct}%"></div><i style="left:66%"></i><i style="left:33%"></i></div>
        ${virusLine(v)}
        ${v.defeated ? '' : `<div class="wb-crowd">⚡ <b>Venez nombreux !</b> ${Rules.WORLD_BOSS.crowd.slice().reverse().map((c) => `dès <b>${c.min} joueurs</b> : dégâts <b>×${c.mult}</b>`).join(' · ')}</div>`}
        ${v.defeated || v.live ? '' : '<div class="wb-next" id="wb-next"></div>'}
        <small class="muted">${v.defeated ? 'Tous ceux qui l\'ont combattu ont reçu leurs récompenses dans leur boîte aux lettres ✉️ (colis, succès, peau et skin de familier).' : `${fmt(v.participants)} héros l'ont déjà combattu · ${fmt(v.battles)} partie${v.battles > 1 ? 's' : ''} · participe au moins une fois pour avoir les récompenses de sa chute !`}</small>
        ${v.defeated ? '' : `<div class="wb-loot"><b>🎁 S'il tombe avant le 31 décembre à minuit, chaque héros qui l'a combattu reçoit :</b>
          ${rewardChips()}<small>Sinon, à minuit, GROKK.EXE exécute MONDE.SUPPRIMER()… et personne ne gagne rien.</small></div>`}
      </div>`;
    renderNext();
  }

  // Corruption du monde et compte à rebours avant MONDE.SUPPRIMER() (glitch.js : window.Lore)
  function virusLine(v) {
    const L = window.Lore && Lore.pub;
    if (!L || !L.endAt) return '';
    return `<div class="wb-virus${v.defeated ? ' calm' : ''}" id="wb-virus">${virusInner()}</div>`;
  }
  function virusInner() {
    const L = window.Lore && Lore.pub;
    if (!L) return '';
    const c = Math.round(Lore.corruption() * 100);
    const left = L.endAt - Date.now();
    return `<span>☣️ Corruption du monde <b>${c} %</b></span><span class="wb-vtrack"><i style="width:${c}%"></i></span>
      <span>${left > 0 ? `MONDE.SUPPRIMER() dans <b class="wb-vcd">${countdown(left)}</b>` : '<b>MONDE.SUPPRIMER() exécuté.</b>'}</span>`;
  }
  setInterval(() => { const el = document.getElementById('wb-virus'); if (el) el.innerHTML = virusInner(); }, 1000);

  // Prochaine session de World Boss (planning de l'admin) : gros compte à rebours dans la barre, mis à jour chaque seconde
  const pad = (n) => String(n).padStart(2, '0');
  function countdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60);
    return d > 0 ? `${d} j ${pad(h)} h ${pad(m)} min` : `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
  }
  function renderNext() {
    const el = document.getElementById('wb-next');
    if (!el) return;
    const sch = window.ZLSchedule && ZLSchedule.data;
    const now = Date.now();
    if (!sch) { el.innerHTML = ''; return; }
    if (sch.live && sch.live.mode === 'worldboss') {
      el.className = 'wb-next open';
      el.innerHTML = `🔴 <b>File ouverte !</b> Tape <b>!join</b> ou clique sur Rejoindre · lancement dans <span class="wb-cd">${countdown(sch.live.startAt - now)}</span>`;
      return;
    }
    const next = Rules.scheduleUpcoming(sch.items || [], now).find((o) => o.mode === 'worldboss' && o.at > now);
    if (!next) { el.className = 'wb-next none'; el.innerHTML = '⏰ Prochaine session : <b>pas encore planifiée</b> (surveille le planning 📅)'; return; }
    const day = new Date(next.at).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'Europe/Paris' });
    const soon = next.openAt - now < 3600000;
    el.className = `wb-next${soon ? ' soon' : ''}`;
    el.innerHTML = `⏰ Prochaine session : <b>${day} à ${next.time}</b> · dans <span class="wb-cd">${countdown(next.at - now)}</span>
      <small>(file ouverte 15 min avant)</small>`;
  }
  setInterval(renderNext, 1000);

  async function load() {
    try {
      const r = await api('/api/season');
      S.xmas = !!r.xmas;
      S.wb = r.worldBoss;
      renderBar();
      if (S.xmas) startXmas(); else stopXmas();
      if (window.Season.onLoad) window.Season.onLoad(r);
    } catch (e) { /* hors ligne */ }
  }

  // ---------- Décor de Noël ----------
  let snow = null;
  function startXmas() {
    if (snow) return;
    document.body.classList.add('xmas');
    const cv = document.createElement('canvas');
    cv.className = 'xmas-snow';
    document.body.appendChild(cv);
    const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, v: 0.25 + Math.random() * 0.5, p: Math.random() * 6 }));
    const stars = Array.from({ length: 18 }, () => ({ x: Math.random(), y: Math.random() * 0.12, p: Math.random() * 6, r: 1 + Math.random() * 1.6 }));
    let last = 0;
    const loop = (t) => {
      if (!snow) return;
      snow.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - (last || t)) / 1000);
      last = t;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const g = cv.getContext('2d');
      g.clearRect(0, 0, w, h);
      // petites étoiles qui scintillent en haut
      for (const st of stars) {
        const a = 0.35 + 0.65 * Math.abs(Math.sin(t / 700 + st.p));
        g.fillStyle = `rgba(255, 244, 190, ${a})`;
        const x = st.x * w; const y = 8 + st.y * h;
        g.beginPath(); g.moveTo(x, y - st.r * 3); g.lineTo(x + st.r * 0.8, y); g.lineTo(x, y + st.r * 3); g.lineTo(x - st.r * 0.8, y); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(x - st.r * 3, y); g.lineTo(x, y + st.r * 0.8); g.lineTo(x + st.r * 3, y); g.lineTo(x, y - st.r * 0.8); g.closePath(); g.fill();
      }
      // flocons qui tombent en se balançant
      g.fillStyle = 'rgba(255, 255, 255, .85)';
      for (const f of flakes) {
        f.y += f.v * dt * 0.12;
        f.x += Math.sin(t / 1400 + f.p) * dt * 0.01;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        g.beginPath(); g.arc(f.x * w, f.y * h, f.r, 0, Math.PI * 2); g.fill();
      }
    };
    snow = { cv, raf: requestAnimationFrame(loop) };
    // guirlande lumineuse en haut de la page, sapin et cadeaux dans le coin
    const garland = document.createElement('div');
    garland.className = 'xmas-garland';
    garland.innerHTML = Array.from({ length: 40 }, (_, i) => `<i style="--d:${(i % 5) * 0.3}s;--c:${['#ff4d4d', '#ffd34a', '#3ad0ff', '#7cff4f', '#ff8ae0'][i % 5]}"></i>`).join('');
    document.body.appendChild(garland);
    const tree = document.createElement('div');
    tree.className = 'xmas-tree';
    tree.innerHTML = '<span class="xt-star">★</span><span class="xt-tree">🎄</span><span class="xt-gifts">🎁🎁</span>';
    document.body.appendChild(tree);
    snow.extra = [garland, tree];
  }
  function stopXmas() {
    if (!snow) return;
    cancelAnimationFrame(snow.raf);
    snow.cv.remove();
    for (const el of snow.extra || []) el.remove();
    snow = null;
    document.body.classList.remove('xmas');
  }

  // ---------- Merveilles rares (flocon d'or, étoile filante, Père Grokk en traîneau) ----------
  function drawWonder(cv, kind, t) {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    const cx = cv.width / 2; const cy = cv.height / 2;
    if (kind === 'flake') {
      g.save(); g.translate(cx, cy); g.rotate(t / 900);
      g.shadowColor = '#ffd34a'; g.shadowBlur = 18; g.strokeStyle = '#ffd34a'; g.lineWidth = 4; g.lineCap = 'round';
      for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -26); g.moveTo(0, -14); g.lineTo(-7, -21); g.moveTo(0, -14); g.lineTo(7, -21); g.stroke(); }
      g.restore();
    } else if (kind === 'star') {
      const grd = g.createLinearGradient(0, cy, cx, cy);
      grd.addColorStop(0, 'rgba(255,240,180,0)'); grd.addColorStop(1, 'rgba(255,240,180,.9)');
      g.fillStyle = grd; g.beginPath(); g.moveTo(0, cy - 3); g.lineTo(cx, cy - 8); g.lineTo(cx, cy + 8); g.lineTo(0, cy + 3); g.fill();
      g.save(); g.translate(cx + 10, cy); g.rotate(t / 500); g.shadowColor = '#fff4b0'; g.shadowBlur = 20; g.fillStyle = '#fff6c8';
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const r = i % 2 ? 7 : 18; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.restore();
    } else {
      // le Père Grokk dans son traîneau, tiré par deux rennes
      g.save(); g.translate(cx, cy + 10);
      g.save(); g.beginPath(); g.rect(-200, -200, 400, 214); g.clip(); // (jambes et ombre cachées dans le traîneau)
      if (window.drawMonster) drawMonster(g, -12, 8, { kind: 'pere_grokk' }, { scale: 0.55, facing: 1, t });
      g.restore();
      g.fillStyle = '#c42a2a'; g.strokeStyle = '#5a0a0a'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-60, 0); g.lineTo(40, 0); g.quadraticCurveTo(50, 22, 30, 26); g.lineTo(-50, 26); g.quadraticCurveTo(-66, 18, -60, 0); g.fill(); g.stroke();
      g.strokeStyle = '#ffd34a'; g.lineWidth = 3; g.beginPath(); g.moveTo(-62, 32); g.lineTo(46, 32); g.quadraticCurveTo(58, 32, 58, 22); g.stroke();
      for (const [x, k] of [[90, 0], [140, 1]]) {
        const leg = Math.sin(t / 60 + k) * 5;
        g.fillStyle = '#8a5a32'; g.beginPath(); g.ellipse(x, 6, 18, 9, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#8a5a32'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 10, 12); g.lineTo(x - 12 - leg, 24); g.moveTo(x + 10, 12); g.lineTo(x + 12 + leg, 24); g.stroke();
        g.beginPath(); g.ellipse(x + 18, -6, 7, 6, -0.3, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#d8c8a0'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 16, -11); g.lineTo(x + 12, -22); g.moveTo(x + 20, -11); g.lineTo(x + 24, -22); g.stroke();
        g.fillStyle = k === 0 ? '#ff2a2a' : '#2a1a10'; g.beginPath(); g.arc(x + 25, -5, k === 0 ? 3 : 1.6, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = 'rgba(255,240,180,.7)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(40, 6); g.lineTo(150, 6); g.stroke();
      g.restore();
      for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(255,240,180,${0.8 - i * 0.09})`; g.fillRect(cx - 80 - i * 14 + Math.sin(t / 80 + i) * 3, cy + 30 + Math.sin(i) * 6, 3, 3); }
    }
  }
  function spawnWonder(ev) {
    const big = ev.kind === 'santa';
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `xmas-wonder ${ev.kind}`;
    el.title = big ? 'Le Père Grokk ! Clique vite !' : ev.kind === 'star' ? 'Une étoile filante ! Clique pour faire un vœu' : 'Un flocon d\'or ! Clique pour l\'attraper';
    const cv = document.createElement('canvas');
    cv.width = big ? 340 : ev.kind === 'star' ? 160 : 70;
    cv.height = big ? 130 : 70;
    el.appendChild(cv);
    el.style.top = `${Math.round(ev.y * 100)}vh`;
    el.style.setProperty('--dur', `${ev.life}s`);
    el.classList.add(ev.dir > 0 ? 'ltr' : 'rtl');
    if (ev.dir < 0) cv.style.transform = 'scaleX(-1)';
    document.body.appendChild(el);
    let raf = 0;
    const loop = (t) => { drawWonder(cv, ev.kind, t); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const done = () => { cancelAnimationFrame(raf); el.remove(); };
    el.addEventListener('animationend', done);
    el.onclick = async () => {
      el.disabled = true;
      try {
        const r = await api('/api/xmas/catch', { id: ev.id });
        const rw = r.reward || {};
        const what = [rw.gold ? `+${fmt(rw.gold)} golds` : '', rw.emeralds ? `+${fmt(rw.emeralds)} {em}` : '', rw.item ? `un objet ${Rules.RARITY_INFO[rw.item.rarity].label.toLowerCase()} !` : ''].filter(Boolean).join(', ');
        toast(`${r.kind === 'santa' ? '🎅 Tu as attrapé le Père Grokk !' : r.kind === 'star' ? '🌠 Vœu exaucé !' : '❄️ Flocon d\'or attrapé !'} ${what}`, 7000);
        if (window.Sound) Sound.play(r.kind === 'santa' ? 'victory' : 'reward');
        el.classList.add('caught');
        setTimeout(done, 600);
        if (typeof refresh === 'function') refresh().catch(() => {});
      } catch (err) { toast('⚠️ ' + err.message); done(); }
    };
  }

  // socket facultatif : sans lui (page d'accueil), seul le décor de Noël s'affiche
  function init(socket) {
    if (socket) {
      socket.on('worldBoss', (v) => { S.wb = v; renderBar(); });
      socket.on('xmasEvent', (ev) => { if (document.visibilityState !== 'hidden') spawnWonder(ev); });
      socket.on('connect', load);
    }
    load();
  }

  window.Season = { init, refresh: renderBar, get xmas() { return S.xmas; }, get worldBoss() { return S.wb; }, onLoad: null };
})();

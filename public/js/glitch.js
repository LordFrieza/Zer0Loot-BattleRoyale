/*
 * GROKK.EXE sur le site (fin décembre 2026) — Lore.init(socket, { page: 'character' | 'index' | 'arena' | 'admin' }).
 *  - Corruption : selon Lore.level() (corruption du monde, divisée par deux pour qui a injecté l'antidote), le site se
 *    dégrade par petites touches : textes brouillés un instant, textures manquantes (damier rose et noir), images
 *    cassées, déchirures, lignes de balayage. Jamais sur un champ de saisie, toujours remis en état, peu fréquent.
 *    (Pas sur l'arène ni sur la page admin.)
 *  - Terminal de l'Archiviste (énigme, server/lore.js) : ouvert en tapant le mot secret au clavier (hors champ de
 *    saisie ; comparé à une empreinte SHA-256, le mot n'est pas dans ce fichier), puis par le petit bouton 📟.
 *    Commandes AIDE, JOURNAL, ÉCOUTE, SCAN, ENQUÊTEURS, EFFACER, QUITTER ; tout autre mot est une réponse.
 *  - Indices des étapes : objet glitché dans l'onglet demandé (bouteille, plaque de roulette, tableau, ligne en morse).
 *  - Fin du monde : écran de plantage, puis la fin (selon que GROKK.EXE est tombé) et le générique, sur toutes les pages.
 * Utilise les globales : api, esc, toast, Rules, Sound (facultatif).
 */
(function () {
  const S = { pub: null, me: null, socket: null, page: 'character', term: null, timer: null, finale: null };
  const DOOR = 'c5c1cf317c25fddb87244789a211f49ad522a61cfc3803c8803e671f50832483';
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (n, ...a) => { if (window.Sound) Sound.play(n, ...a); };
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (n) => Math.round(n || 0).toLocaleString('fr-FR');
  const when = (ts) => new Date(ts).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

  function corruption(now = Date.now()) {
    if (!S.pub || !window.Rules || !Rules.loreCorruption) return 0;
    return Rules.loreCorruption(now, { endAt: S.pub.endAt, defeated: S.pub.defeated });
  }
  const level = () => corruption() * (S.me && S.me.antidote ? 0.5 : 1);
  function countdown(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    return d > 0 ? `${d} j ${pad(h)} h ${pad(m)} min` : `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
  }

  async function load() {
    try {
      const r = await api('/api/lore');
      S.pub = r;
      if (r.me) S.me = r.me;
      applyAll();
    } catch (e) { /* hors ligne */ }
  }
  function applyAll() {
    if (window.Season && Season.refresh) Season.refresh();
    renderDock();
    checkClue();
    // GROKK.EXE tombé : c'est son dernier râle qui finit le monde (film, générique, site détruit : finale.js)
    if (window.Finale) Finale.arm(S.pub, S.page);
    if (S.pub && S.pub.finale && !(window.Finale && S.pub.defeated && S.pub.fallAt)) startFinale();
    else stopFinale();
  }

  // ====================================================================================
  // Corruption du site : petites touches aléatoires
  // ====================================================================================
  const TEXT_SEL = 'h1, h2, h3, h4, button, .tab-btn, label, b, strong, th, td, small, .muted, .pill, .badge, a, p';
  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }
  const busy = () => { const a = document.activeElement; return a && (a.matches('input, textarea, select, [contenteditable]')); };
  function pickText() {
    const list = [...document.querySelectorAll(TEXT_SEL)].filter((el) => el.children.length === 0 && !el.closest('input, textarea, .lore-term, .lore-finale, [data-noglitch]')
      && el.textContent.trim().length > 2 && el.textContent.length < 48 && visible(el));
    return list[Math.floor(Math.random() * list.length)] || null;
  }
  function scramble(el, ms = 700) {
    const orig = el.textContent;
    const bad = Rules.glitchText(orig, 0.55);
    el.textContent = bad;
    el.classList.add('lore-jitter');
    setTimeout(() => {
      if (el.textContent === bad) el.textContent = orig; // (rien n'a été réécrit entre-temps)
      el.classList.remove('lore-jitter');
    }, ms);
  }
  function fixedBox(r, cls, html = '') {
    const d = document.createElement('div');
    d.className = cls;
    d.setAttribute('data-noglitch', '');
    Object.assign(d.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    d.innerHTML = html;
    document.body.appendChild(d);
    return d;
  }
  function missingTexture() {
    const els = [...document.querySelectorAll('canvas, img, .card, .panel, .item, .fish-card')].filter((el) => !el.closest('.lore-term, .lore-finale') && visible(el));
    const el = els[Math.floor(Math.random() * els.length)];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const w = Math.min(r.width, 40 + Math.random() * 120), h = Math.min(r.height, 30 + Math.random() * 90);
    const box = { left: r.left + Math.random() * Math.max(0, r.width - w), top: r.top + Math.random() * Math.max(0, r.height - h), width: w, height: h };
    const d = fixedBox(box, 'lore-missing', w > 90 && h > 30 ? '<span>texture_manquante.png</span>' : '');
    setTimeout(() => d.remove(), 900 + Math.random() * 1800);
  }
  function brokenImage() {
    const els = [...document.querySelectorAll('img, canvas, .card')].filter((el) => !el.closest('.lore-term, .lore-finale') && visible(el));
    const el = els[Math.floor(Math.random() * els.length)];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const d = fixedBox({ left: r.left + 6, top: r.top + 6, width: 150, height: 40 }, 'lore-broken', '<i>🖼️</i><span>image introuvable<br>(grokk.exe l\'a mangée)</span>');
    setTimeout(() => d.remove(), 1600);
  }
  function blocks() {
    const n = 4 + Math.floor(Math.random() * 8);
    const cx = Math.random() * innerWidth, cy = Math.random() * innerHeight;
    const ds = [];
    for (let i = 0; i < n; i++) {
      const s = 6 + Math.random() * 18;
      const d = fixedBox({ left: cx + (Math.random() - 0.5) * 160, top: cy + (Math.random() - 0.5) * 90, width: s, height: s }, 'lore-pixel');
      d.style.background = ['#ff00dc', '#00ffd0', '#5dff8a', '#000', '#fff'][i % 5];
      ds.push(d);
    }
    setTimeout(() => ds.forEach((d) => d.remove()), 260 + Math.random() * 300);
  }
  function scan() {
    const d = fixedBox({ left: 0, top: 0, width: innerWidth, height: innerHeight }, 'lore-scan');
    setTimeout(() => d.remove(), 650);
  }
  function tear() {
    if (reduced) return scan();
    document.body.classList.add('lore-tear');
    setTimeout(() => document.body.classList.remove('lore-tear'), 240);
  }
  function oneGlitch(lv) {
    const r = Math.random();
    if (r < 0.34) { const el = pickText(); if (el) scramble(el); }
    else if (r < 0.58) missingTexture();
    else if (r < 0.7) blocks();
    else if (r < 0.8) brokenImage();
    else if (r < 0.9 || lv < 0.35) scan();
    else tear();
  }
  function scheduleGlitch() {
    clearTimeout(S.timer);
    if (S.page === 'arena' || S.page === 'admin') return;
    const lv = level();
    // de toutes les ~40 s au début à toutes les ~6 s à la fin
    const wait = (40 - 34 * lv) * (0.6 + Math.random() * 0.8) * 1000;
    S.timer = setTimeout(() => {
      if (!document.hidden && !busy() && !(S.pub && S.pub.finale) && lv > 0) {
        oneGlitch(lv);
        if (lv > 0.6 && Math.random() < lv - 0.5) setTimeout(() => oneGlitch(lv), 150);
      }
      scheduleGlitch();
    }, wait);
    document.body.classList.toggle('lore-c2', lv > 0.5);
    document.body.classList.toggle('lore-c3', lv > 0.8);
  }

  // ====================================================================================
  // Terminal de l'Archiviste
  // ====================================================================================
  let keys = '';
  async function sha(s) {
    if (!(window.crypto && crypto.subtle)) return '';
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || busy() || S.term) return;
    if (!/^[a-zA-Z]$/.test(e.key)) return;
    keys = (keys + e.key.toUpperCase()).slice(-12);
    const tail = keys;
    (async () => {
      for (let n = 4; n <= Math.min(12, tail.length); n++) {
        if (await sha('zl-archive:' + tail.slice(-n)) === DOOR) { keys = ''; openTerminal(tail.slice(-n)); return; }
      }
    })();
  }

  function openTerminal(word = null) {
    if (S.term) return;
    const el = document.createElement('div');
    el.className = 'lore-term';
    el.setAttribute('data-noglitch', '');
    el.innerHTML = `<div class="lt-box" role="dialog" aria-label="Terminal de l'Archiviste">
        <div class="lt-head"><span>📟 ARCHIVE — terminal de secours</span><span class="lt-c" id="lt-c"></span><button class="lt-x" title="Fermer (Échap)">✕</button></div>
        <div class="lt-out" id="lt-out"></div>
        <form class="lt-in" id="lt-form"><span>C:\\ARCHIVE&gt;</span><input id="lt-input" autocomplete="off" spellcheck="false" maxlength="60" aria-label="Commande"></form>
      </div>`;
    document.body.appendChild(el);
    S.term = { el, out: el.querySelector('#lt-out'), input: el.querySelector('#lt-input'), queue: Promise.resolve(), ready: Promise.resolve() };
    el.querySelector('.lt-x').onclick = closeTerminal;
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTerminal(); else if (e.key.length === 1) play('key'); });
    // (une commande à la fois, après l'accueil : les réponses ne se mélangent jamais)
    el.querySelector('#lt-form').onsubmit = (e) => {
      e.preventDefault();
      const T = S.term;
      const v = T.input.value;
      T.input.value = '';
      T.ready = T.ready.then(() => (S.term === T ? command(v) : null)).catch(() => {});
    };
    el.addEventListener('mousedown', (e) => { if (e.target === el) closeTerminal(); });
    updateHead();
    S.term.input.focus();
    setTimeout(() => { if (S.term) S.term.input.value = ''; }, 60); // (la dernière lettre du mot secret ne s'écrit pas dans la ligne)
    play('glitch');
    S.term.ready = boot(word).catch(() => {});
  }
  function closeTerminal() {
    if (!S.term) return;
    S.term.el.remove();
    S.term = null;
  }
  function updateHead() {
    const c = S.term && S.term.el.querySelector('#lt-c');
    if (c) c.textContent = `corruption ${Math.round(corruption() * 100)} %`;
  }
  // Écrit une ligne (effet machine à écrire rapide) ; les lignes s'enchaînent dans l'ordre
  function print(text, cls = '', speed = 4) {
    if (!S.term) return Promise.resolve();
    const T = S.term;
    T.queue = T.queue.then(() => new Promise((res) => {
      if (!S.term) return res();
      const p = document.createElement('div');
      p.className = 'lt-line ' + cls;
      T.out.appendChild(p);
      const str = String(text);
      if (speed <= 0 || reduced) { p.textContent = str; T.out.scrollTop = T.out.scrollHeight; return res(); }
      let i = 0;
      const tick = () => {
        i = Math.min(str.length, i + Math.max(1, Math.round(str.length / 90)));
        p.textContent = str.slice(0, i);
        T.out.scrollTop = T.out.scrollHeight;
        if (i < str.length && S.term) setTimeout(tick, speed); else res();
      };
      tick();
    }));
    return T.queue;
  }
  const blank = () => print('', '', 0);

  async function boot(word) {
    await print('ARCHIVE v0.9 — liaison de secours établie…', 'dim', 8);
    if (S.page !== 'character' || !S.me) {
      await print('IDENTIFICATION REQUISE. Connecte-toi avec ton personnage, puis retape le mot.', 'err');
      return;
    }
    if (S.me.step === 0 && word) {
      await print('Clé reconnue. Déchiffrement du premier fragment…', 'dim', 8);
      await answer(word, true);
      return;
    }
    await print(`Bon retour, enquêteur. Fragments déchiffrés : ${S.me.fragments.length} / ${S.me.steps}.`, 'ok');
    await print('Tape AIDE pour la liste des commandes.', 'dim');
    if (S.me.fragments.length) { await blank(); await showFragment(S.me.fragments[S.me.fragments.length - 1]); }
    await waitHint();
  }
  async function waitHint() {
    if (!S.me) return;
    if (S.me.antidote) return print('▶ L\'antidote est injecté. Il n\'y a plus rien à déchiffrer. Merci, enquêteur.', 'ok');
    if (S.me.wait === 'fight') return print('▶ Le terminal n\'attend pas de mot. Il attend que tu frappes la bête (World Boss).', 'warn');
    const last = S.me.fragments[S.me.fragments.length - 1];
    if (last && last.locked) return print(`▶ Le prochain fragment s'écrit encore. Reviens le ${when(last.openAt)}.`, 'warn');
    if (last && last.gate === 'survivor' && !last.hidden) return print('▶ Le terminal attend ce qui remontera des Terres sauvages.', 'warn');
    return print('▶ Le terminal attend ta réponse.', 'dim');
  }
  async function showFragment(f) {
    if (f.locked) return print(`[Fragment ${f.n} — SCELLÉ jusqu'au ${when(f.openAt)}]`, 'warn', 0);
    if (f.lost) return print(`[Fragment ${f.n} — illisible]`, 'err', 0);
    await print(`━━ FRAGMENT ${f.n} · ${f.title} ━━`, 'title', 2);
    for (const line of String(f.text).split('\n')) await print(line, 'frag', 3);
    if (f.hidden) { await blank(); for (const line of String(f.hidden).split('\n')) await print(line, 'frag hid', 3); }
  }
  async function answer(word, first = false) {
    try {
      await print('déchiffrement…', 'dim', 30);
      const r = await api('/api/lore/answer', { word });
      if (r.me) S.me = r.me;
      if (r.ok && r.step) {
        play('decrypt');
        if (!first) await print('✔ CLÉ ACCEPTÉE.', 'ok', 0);
        const f = S.me.fragments.find((x) => x.n === r.step);
        await blank();
        if (f) await showFragment(f);
        if (r.solved) celebrate();
        applyAll();
      } else {
        play('denied');
        await print('✖ ' + (r.msg || 'ACCÈS REFUSÉ.'), 'err', 0);
      }
      await waitHint();
    } catch (e) {
      play('denied');
      await print('✖ ' + e.message, 'err', 0);
    }
  }
  async function command(raw) {
    const v = String(raw || '').trim();
    if (!v) return;
    await print('C:\\ARCHIVE> ' + v, 'cmd', 0);
    const [cmd, ...rest] = norm(v).split(/\s+/);
    switch (cmd) {
      case 'AIDE': case 'HELP': case '?':
        await print('AIDE         cette liste', 'dim', 0);
        await print('JOURNAL [n]  relire les fragments (ou le fragment n)', 'dim', 0);
        await print('ECOUTE       les derniers cris de GROKK.EXE', 'dim', 0);
        await print('SCAN         état du monde et de ton enquête', 'dim', 0);
        await print('ENQUETEURS   les premiers à avoir atteint chaque fragment', 'dim', 0);
        await print('EFFACER      vider l\'écran · QUITTER fermer (Échap)', 'dim', 0);
        await print('Tout autre mot est une réponse. Accents, espaces et majuscules ne comptent pas.', 'dim', 0);
        return;
      case 'JOURNAL': {
        if (!S.me || !S.me.fragments.length) return print('Journal vide.', 'warn', 0);
        const n = Number(rest[0]);
        const list = n ? S.me.fragments.filter((f) => f.n === n) : S.me.fragments;
        if (!list.length) return print('Ce fragment n\'existe pas (encore).', 'warn', 0);
        for (const f of list) { await showFragment(f); await blank(); }
        return;
      }
      case 'ECOUTE': case 'ECOUTER': {
        try {
          const r = await api('/api/lore/shouts');
          if (!r.shouts.length) return print('Silence. Il n\'a encore rien dit.', 'dim', 0);
          for (const s of r.shouts) await print(`[${when(s.at)}] « ${s.text} »`, 'shout', 2);
        } catch (e) { await print('✖ ' + e.message, 'err', 0); }
        return;
      }
      case 'SCAN': {
        const c = corruption();
        const wb = window.Season && Season.worldBoss;
        await print(`Corruption du monde : ${Math.round(c * 100)} %${S.pub.defeated ? ' (le virus s\'effondre)' : ''}`, c > 0.7 ? 'err' : 'warn', 0);
        await print(`MONDE.SUPPRIMER() dans : ${countdown(S.pub.endAt - Date.now())}`, 'warn', 0);
        if (wb) await print(`GROKK.EXE : ${wb.defeated ? 'HORS LIGNE' : `${(wb.ratio * 100).toFixed(wb.ratio < 0.1 ? 3 : 1)} % de vie`}`, 'dim', 0);
        if (S.me) await print(`Ton enquête : ${S.me.fragments.length} / ${S.me.steps} fragments${S.me.antidote ? ' · antidote injecté 🛡️' : ''}`, 'ok', 0);
        await print(`Enquêteurs qui ont injecté l'antidote : ${S.pub.solvers}`, 'dim', 0);
        return;
      }
      case 'ENQUETEURS': case 'CLASSEMENT': {
        const f = S.pub.firsts || {};
        const ks = Object.keys(f).map(Number).sort((a, b) => a - b);
        if (!ks.length) return print('Personne n\'a encore rien trouvé.', 'dim', 0);
        for (const k of ks) await print(`Fragment ${pad(k)} — premier : ${f[k]}`, 'dim', 0);
        return;
      }
      case 'EFFACER': case 'CLEAR': case 'CLS':
        S.term.out.innerHTML = '';
        S.term.queue = Promise.resolve();
        return;
      case 'QUITTER': case 'EXIT': case 'QUIT':
        closeTerminal();
        return;
      case 'GROKK': case 'GROKKEXE':
        return print(Rules.glitchText('MOI TE VOIR. MOI TOUJOURS TE VOIR.', 0.2), 'err', 20);
      case 'ARCHIVISTE':
        return print('…je suis là. Un peu moins chaque jour.', 'dim', 25);
      default:
        if (!S.me) return print('IDENTIFICATION REQUISE.', 'err', 0);
        return answer(v);
    }
  }
  function celebrate() {
    toast('🛡️ ANTIDOTE INJECTÉ ! Tu gagnes le succès « Antivirus » et +15 % de dégâts contre GROKK.EXE.', 9000);
  }

  // Petit bouton pour rouvrir le terminal (après la première ouverture)
  function renderDock() {
    if (S.page !== 'character') return;
    let b = document.getElementById('lore-dock');
    const show = S.me && S.me.step > 0;
    if (!show) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button');
      b.id = 'lore-dock';
      b.className = 'lore-dock';
      b.title = 'Terminal de l\'Archiviste';
      b.setAttribute('data-noglitch', '');
      b.onclick = () => openTerminal();
      document.body.appendChild(b);
    }
    b.textContent = S.me.antidote ? '🛡️' : '📟';
    b.classList.toggle('alert', !S.me.antidote && S.me.wait === 'answer');
  }

  // ====================================================================================
  // Indices des étapes, dans les onglets
  // ====================================================================================
  const CLUE_ICON = { bottle: '🍾', roulette: '🎰', painting: '🖼️', morse: '▮', note: '📜' };
  function checkClue() {
    if (S.page !== 'character') return;
    const show = S.me && S.me.show;
    const cur = document.querySelector('.lore-clue');
    if (!show) { if (cur) cur.remove(); return; }
    const host = document.querySelector(`section.tab[data-tab="${show.tab}"]`);
    if (!host) return;
    if (cur && cur.dataset.key === show.kind + show.tab && cur.parentNode === host) return;
    if (cur) cur.remove();
    host.classList.add('lore-host');
    const el = document.createElement('button');
    el.className = 'lore-clue k-' + show.kind;
    el.dataset.key = show.kind + show.tab;
    el.setAttribute('data-noglitch', '');
    el.title = show.title;
    el.innerHTML = show.kind === 'morse' ? `<span class="lc-l">⚠ ${esc(show.title)}</span> <i class="lc-dot"></i>` : `<span class="lc-i">${CLUE_ICON[show.kind] || '📜'}</span>`;
    el.onclick = () => openClue(show);
    host.prepend(el);
    if (show.kind === 'morse') blinkMorse(el.querySelector('.lc-dot'), show.morse);
  }
  // Clignote un message en morse : point = 1 temps, trait = 3, entre signes 1, entre lettres 3, en boucle après 7
  function blinkMorse(dot, code) {
    const U = 260;
    const seq = [];
    String(code).split(' ').forEach((letter, li) => {
      if (li) seq.push([0, 2 * U]);
      [...letter].forEach((sym, si) => { if (si) seq.push([0, U]); seq.push([1, sym === '-' ? 3 * U : U]); });
    });
    seq.push([0, 7 * U]);
    let i = 0;
    const step = () => {
      if (!dot.isConnected) return;
      const [on, ms] = seq[i];
      dot.classList.toggle('on', !!on);
      i = (i + 1) % seq.length;
      setTimeout(step, ms);
    };
    step();
  }
  function openClue(show) {
    play('glitch');
    const box = document.createElement('div');
    box.className = 'lore-modal';
    box.setAttribute('data-noglitch', '');
    let inner = `<h3>${esc(show.title)}</h3>`;
    const body = (t) => String(t || '').split('\n').map((l) => `<p>${esc(l) || '&nbsp;'}</p>`).join('');
    if (show.kind === 'bottle') inner += `<div class="lm-paper">${body(show.body)}</div>`;
    else if (show.kind === 'roulette') {
      inner += `<div class="lm-plate">${body(show.body)}<div class="lm-groups">${(show.groups || []).map((g) => `<span>${g.map((n) => `<b>${n}</b>`).join('')}</span>`).join('')}</div></div>`;
    } else if (show.kind === 'painting') {
      inner += `<div class="lm-frame"><table class="lm-grid">${(show.grid || []).map((row) => `<tr>${[...row].map((ch) => `<td>${esc(ch)}</td>`).join('')}</tr>`).join('')}</table></div>
        ${body(show.body)}<p class="lm-coords">${(show.coords || []).map(esc).join(' · ')}</p>`;
    } else if (show.kind === 'morse') inner += `${body(show.body)}<div class="lm-morse"><i class="lc-dot big"></i></div>`;
    else inner += body(show.body);
    box.innerHTML = `<div class="lm-box">${inner}<button class="secondary small lm-close">Fermer</button></div>`;
    document.body.appendChild(box);
    const close = () => box.remove();
    box.querySelector('.lm-close').onclick = close;
    box.addEventListener('mousedown', (e) => { if (e.target === box) close(); });
    if (show.kind === 'morse') blinkMorse(box.querySelector('.lc-dot'), show.morse);
  }

  // ====================================================================================
  // Fin du monde
  // ====================================================================================
  function stopFinale() {
    if (S.finale) { S.finale.el.remove(); S.finale = null; }
  }
  function startFinale() {
    if (S.finale || S.page === 'admin') return;
    let seen = false;
    try { seen = sessionStorage.getItem('zl_finale') === '1'; } catch (e) { /* stockage indisponible */ }
    const el = document.createElement('div');
    el.className = 'lore-finale';
    el.setAttribute('data-noglitch', '');
    document.body.appendChild(el);
    S.finale = { el };
    if (seen && S.page !== 'arena') { el.style.display = 'none'; addReturnButton(); return; }
    crash(el);
  }
  function addReturnButton() {
    if (document.getElementById('lore-end-btn')) return;
    const b = document.createElement('button');
    b.id = 'lore-end-btn';
    b.className = 'lore-end-btn';
    b.textContent = '☠️ Revoir la fin du monde';
    b.onclick = () => { if (S.finale) { S.finale.el.style.display = ''; crash(S.finale.el, true); } };
    document.body.appendChild(b);
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function crash(el, quick = false) {
    const defeated = S.pub && S.pub.defeated;
    el.className = 'lore-finale stage-glitch';
    el.innerHTML = '';
    if (!quick) {
      // 1. Le site se déchire
      for (let i = 0; i < 14; i++) { oneGlitch(1); if (i % 3 === 0) play('glitch'); await wait(140); }
      // 2. Neige noire
      el.className = 'lore-finale stage-noise';
      await wait(1400);
    }
    // 3. Écran bleu
    el.className = 'lore-finale stage-bsod';
    el.innerHTML = `<div class="bsod"><p class="big">:(</p>
      <p>MINILOOTEUR.EXE a rencontré une erreur fatale et doit s'arrêter.</p>
      <p>Code d'arrêt : <b>GROKK_EXE_WORLD_DELETE</b> (0x0000DEAD)</p>
      <p id="bsod-p">MONDE.SUPPRIMER() … 0 %</p></div>`;
    const pEl = el.querySelector('#bsod-p');
    const stopAt = defeated ? 31 : 100;
    for (let p = 0; p <= stopAt; p += quick ? 10 : 3) { pEl.textContent = `MONDE.SUPPRIMER() … ${Math.min(p, stopAt)} %`; await wait(60); }
    pEl.textContent = defeated ? `MONDE.SUPPRIMER() … ${stopAt} % — INTERROMPU : processus GROKK.EXE introuvable.` : 'MONDE.SUPPRIMER() … 100 % — terminé.';
    await wait(quick ? 600 : 2200);
    // 4. La fin
    let cr = null;
    try { cr = await api('/api/lore/credits'); } catch (e) { cr = null; }
    try { sessionStorage.setItem('zl_finale', '1'); } catch (e) { /* stockage indisponible */ }
    el.className = 'lore-finale stage-end';
    const names = cr && cr.names && cr.names.length ? `<p class="fin-names">🛡️ Les enquêteurs qui ont injecté l'antidote : <b>${cr.names.map(esc).join('</b>, <b>')}</b>${cr.solvers > cr.names.length ? ` et ${cr.solvers - cr.names.length} autres` : ''}</p>` : '';
    const stats = cr ? `<div class="fin-stats">
        <span><b>${fmt(cr.players)}</b> héros</span><span><b>${fmt(cr.games)}</b> parties</span><span><b>${fmt(cr.chests)}</b> coffres ouverts</span>
        <span><b>${fmt(cr.fish)}</b> poissons pêchés</span><span><b>${fmt(cr.damage)}</b> dégâts infligés</span><span><b>${fmt(cr.grokk)}</b> PV arrachés à GROKK.EXE</span></div>` : '';
    el.innerHTML = `<div class="fin">
      <h1>${defeated ? '🛡️ GROKK.EXE EST TOMBÉ' : '👾 GROKK.EXE A GAGNÉ'}</h1>
      <p class="fin-lead">${defeated
    ? 'La bête est tombée avant minuit. En mourant, le virus n\'a rien pu emporter : vos héros, vos coffres, vos poissons et vos maisons sont sauvés.<br>Pour purger les dernières traces de GROKK.EXE, l\'Archiviste a dû plonger le monde dans un profond sommeil. Minilooteur s\'endort, en paix.'
    : 'Minuit a sonné et GROKK.EXE a exécuté MONDE.SUPPRIMER().<br>À la dernière seconde, l\'Archiviste a coupé le courant : le monde de Minilooteur s\'est figé, en quarantaine. Quelque part, dans une archive scellée, vos souvenirs dorment encore.'}</p>
      <p class="fin-sign">« Ce n'est pas une défaite. C'est une quarantaine. Merci d'avoir joué. » — L'Archiviste</p>
      ${stats}${names}
      <p class="fin-thanks">Merci à toutes et à tous pour ces deux mois d'aventure ❤️</p>
      ${S.page === 'arena' ? '' : '<button class="primary" id="fin-close">Errer dans les ruines</button>'}
    </div>`;
    const btn = el.querySelector('#fin-close');
    if (btn) btn.onclick = () => { el.style.display = 'none'; addReturnButton(); };
  }

  // ====================================================================================
  function init(socket, opts = {}) {
    S.page = opts.page || 'character';
    S.socket = socket;
    if (socket) {
      socket.on('lore', (pub) => { S.pub = Object.assign(S.pub || {}, pub); applyAll(); });
      socket.on('loreMe', (me) => {
        const before = S.me ? S.me.step : 0;
        S.me = me;
        applyAll();
        if (me.step > before) toast('📟 Quelque chose s\'est inscrit dans le terminal de l\'Archiviste…', 7000);
      });
      socket.on('svEnd', (r) => { if (r && r.lore) load(); });
    }
    if (S.page !== 'arena' && S.page !== 'admin') document.addEventListener('keydown', onKey);
    setInterval(() => { checkClue(); updateHead(); }, 1000);
    setInterval(scheduleGlitch, 15 * 60000); // (la corruption monte : on recalcule le rythme)
    load().then(scheduleGlitch);
  }
  // Rechargement par la page (après connexion, ou nouvelles données du joueur)
  window.Lore = {
    init, load, corruption, level, open: () => openTerminal(),
    burst: (n = 1) => { for (let i = 0; i < n; i++) oneGlitch(1); }, // (tests navigateur)
    get pub() { return S.pub; }, get me() { return S.me; },
    countdown,
  };
}());

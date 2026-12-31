/*
 * La vraie fin de Minilooteur (server/finale.js) : GROKK.EXE tombe, et son dernier râle détruit le site.
 *  - Finale.arm(pub)   : appelé par glitch.js à chaque état du lore ; prépare la fin dès la chute (préchargement), la
 *    joue à l'heure dite (`fallAt`), ou envoie vers /fin.html si le site est déjà fermé.
 *  - Finale.play(o)    : film (vidéo envoyée par l'admin, sinon scène de secours) → le site s'écroule → générique dans
 *    le vide, calé sur la musique → le site disparaît. o = { live, from: 'film' | 'credits' }.
 *  - Finale.screen(el) : écran de fin (page /fin.html), avec « Revoir la fin ».
 * Générique : à gauche, tous les joueurs (vraie tenue, familier) dérivent dans un vide infini et se dissolvent, puis les
 * monstres, les boss et GROKK.EXE ; à droite défilent la chute, les enquêteurs, les classements, les temps forts, les
 * succès et les chiffres du monde. Le temps vient de la musique quand elle joue, sinon d'une horloge.
 * Utilise : Rules, drawFighter, drawMonster, drawPet, canvasScale, esc, Sound (facultatif).
 */
(function () {
  const W = 1920; const H = 1080; const TAU = Math.PI * 2;
  const LEN = 170; // s : durée du générique (celle de la musique)
  const S = { box: null, data: null, timer: null, playing: false, armedAt: 0, raf: 0, film: null, song: null, page: 'fin' };
  const cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const seg = (t, a, b) => cl((t - a) / (b - a));
  const sm = (k) => { k = cl(k); return k * k * (3 - 2 * k); };
  const lp = (a, b, k) => a + (b - a) * k;
  const hs = (n, m = 0) => { const x = Math.sin(n * 127.1 + m * 311.7 + 74.7) * 43758.5453; return x - Math.floor(x); };
  const fmt = (n) => Math.round(n || 0).toLocaleString('fr-FR').replace(/\u202f/g, ' ');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sfx = (n) => { if (window.Sound) Sound.play(n); };
  const paris = (ts, o) => new Date(ts).toLocaleString('fr-FR', Object.assign({ timeZone: 'Europe/Paris' }, o));
  const dayTime = (ts) => paris(ts, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
  const day = (ts) => paris(ts, { day: 'numeric', month: 'long', year: 'numeric' });
  const hours = (s) => (s >= 3600 ? `${fmt(s / 3600)} h` : `${fmt(s / 60)} min`);
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const GL = '█▓▒░#@%&01';
  const glitch = (s, p, f) => [...String(s)].map((c, i) => (c !== ' ' && hs(i * 17 + 3, f) < p ? GL[Math.floor(hs(i, f + 3) * GL.length)] : c)).join('');
  const FT = { t: '900 34px Orbitron, Inter, Arial, sans-serif', b: '700 27px Inter, "Segoe UI", Arial, sans-serif', s: '500 23px Inter, "Segoe UI", Arial, sans-serif' };

  // ---------- Données et fichiers ----------
  async function load() {
    const r = await fetch('/api/lore/credits', { cache: 'no-store' });
    if (!r.ok) throw new Error('Pas encore…');
    S.data = await r.json();
    const f = S.data.files || {};
    if (f.film && !S.film) {
      S.film = document.createElement('video');
      Object.assign(S.film, { src: f.film, preload: 'auto', playsInline: true });
      S.film.load();
    }
    if (f.musique && !S.song) { S.song = new Audio(f.musique); S.song.preload = 'auto'; S.song.load(); }
    return S.data;
  }

  // ====================================================================================
  // Déclenchement
  // ====================================================================================
  function arm(pub, page) {
    if (!pub || page === 'admin') return;
    S.page = page;
    const at = pub.defeated ? pub.fallAt : 0;
    if (!at) { clearTimeout(S.timer); S.timer = null; S.armedAt = 0; return; }
    const left = at - (pub.now || Date.now());
    if (S.playing || S.armedAt === at) return;
    // Page chargée longtemps après la chute : directement l'écran de fin
    if (left < -20000) { location.replace('/fin.html'); return; }
    S.armedAt = at;
    clearTimeout(S.timer);
    load().catch(() => {}); // la vidéo et la musique se chargent pendant que GROKK.EXE s'effondre
    if (page === 'index') { S.timer = setTimeout(() => location.replace('/fin.html?auto=1'), Math.max(0, left)); return; }
    S.timer = setTimeout(() => play({ live: true }), Math.max(0, left));
  }

  function makeBox() {
    if (S.box) S.box.remove();
    const el = document.createElement('div');
    el.className = 'fin-world';
    el.setAttribute('data-noglitch', '');
    el.innerHTML = '<canvas class="fw-canvas"></canvas><div class="fw-film"></div>';
    document.body.appendChild(el);
    S.box = el;
    return el;
  }
  // Son bloqué par le navigateur (aucun clic sur la page) : tout joue sans son, avec un gros bouton pour l'activer
  function soundButton(media) {
    if (!S.box || S.box.querySelector('.fw-sound')) return;
    const b = document.createElement('button');
    b.className = 'fw-sound';
    b.textContent = '🔊 Activer le son';
    b.onclick = () => { b.remove(); S.muted = false; for (const m of [S.film, S.song]) if (m) m.muted = false; const m = media(); if (m && m.paused) m.play().catch(() => {}); };
    S.box.appendChild(b);
  }
  async function start(media, get) {
    // réseau trop lent ou fichier abîmé : au bout de 15 s on continue sans lui
    let late = false;
    const go = () => Promise.race([media.play(), wait(15000).then(() => { late = true; throw new Error('trop long'); })]);
    try { media.muted = !!S.muted; await go(); return true; } catch (e) { if (late) return false; /* sinon : lecture refusée avec le son */ }
    try { media.muted = true; S.muted = true; await go(); soundButton(get); return true; } catch (e) { return false; }
  }

  async function play(o = {}) {
    if (S.playing) return;
    S.playing = true;
    const live = !!o.live;
    if (window.Sound && Sound.music && Sound.music.stop) { try { Sound.music.stop(); } catch (e) { /* pas de musique */ } }
    document.dispatchEvent(new CustomEvent('zl-finale'));
    const box = makeBox();
    const quit = (e) => { if (e.key === 'Escape' && !live) S.stop = true; };
    S.stop = false;
    document.addEventListener('keydown', quit);
    document.documentElement.classList.add('fin-on');
    try { if (!S.data) await load(); } catch (e) { S.data = S.data || {}; }
    prepare();
    if (o.from !== 'credits' && !S.stop) {
      await film(box);
      if (live && !S.stop) await collapse(box);
    }
    if (!S.stop) await credits(box, o.from === 'credits' ? null : S.last);
    document.removeEventListener('keydown', quit);
    if (S.film) S.film.pause();
    if (S.song) { S.song.pause(); try { S.song.currentTime = 0; } catch (e) { /* pas chargée */ } }
    S.playing = false;
    document.documentElement.classList.remove('fin-on');
    if (live) { location.replace('/fin.html'); return; }
    box.remove(); S.box = null;
    if (o.done) o.done();
  }

  // ---------- 1. Le film ----------
  async function film(box) {
    const host = box.querySelector('.fw-film');
    S.last = null;
    const v = S.film;
    if (v) {
      host.appendChild(v);
      v.classList.add('fw-video');
      try { v.currentTime = 0; } catch (e) { /* pas chargé */ }
      const ok = await start(v, () => S.film);
      if (ok) {
        await new Promise((res) => {
          let stuck = 0; let last = -1;
          const iv = setInterval(() => {
            // réseau trop lent : on n'attend pas plus de 20 s sans avancer
            stuck = v.currentTime === last ? stuck + 1 : 0; last = v.currentTime;
            if (v.ended || S.stop || v.error || stuck > 80) { clearInterval(iv); res(); }
          }, 250);
        });
        if (v.videoWidth) { S.last = canvas(960, 540); try { S.last.getContext('2d').drawImage(v, 0, 0, 960, 540); } catch (e) { S.last = null; } }
        v.pause(); v.remove();
        return;
      }
      v.remove();
    }
    await rattle(box);
  }
  // Scène de secours (sans vidéo) : GROKK.EXE à genoux, son dernier râle, MONDE.SUPPRIMER()
  function rattle(box) {
    const cv = box.querySelector('canvas');
    const lines = [[1, 3.4, 'NON… NON… MOI PAS MOURIR…'], [3.8, 6.6, 'SI MOI PERDRE…'], [7, 10.2, 'ALORS TOUT LE MONDE PERDRE !']];
    return loop(cv, 16.5, (g, t) => {
      const f = Math.floor(t * 14);
      g.fillStyle = '#080208'; g.fillRect(0, 0, W, H);
      const q = g.createRadialGradient(W / 2, 560, 40, W / 2, 560, 900);
      q.addColorStop(0, `rgba(190,20,60,${0.45 + 0.1 * Math.sin(t * 7)})`); q.addColorStop(1, 'rgba(10,0,14,0)');
      g.fillStyle = q; g.fillRect(0, 0, W, H);
      const sh = t > 10 ? 22 : 4;
      const x = W / 2 + (hs(f, 1) - 0.5) * sh; const y = 620 + (hs(f, 2) - 0.5) * sh;
      drawMonster(g, x, y, { kind: 'pere_grokk' }, { t: t * 1000, scale: 4.6, facing: 1, phase: 2, enraged: true, flash: hs(f, 4) < 0.12 ? 0.8 : 0 });
      for (let i = 0; i < 16; i++) if (hs(i, f) < 0.4) { g.fillStyle = i % 2 ? '#ff00dc' : '#04010a'; g.fillRect(hs(i, f + 9) * W, hs(i, f + 5) * H, 40 + hs(i, 7) * 240, 6 + hs(i, 8) * 36); }
      for (const [a, b, s] of lines) if (t > a && t < b) text(g, glitch(s, 0.07, f), W / 2, 930, { f: '900 58px "Courier New", monospace', c: '#ffffff', st: '#a00028', lw: 12, al: Math.min(seg(t, a, a + 0.15), 1 - seg(t, b - 0.2, b)) });
      if (t > 10.6) {
        const p = Math.min(100, Math.floor(seg(t, 11, 15) * 100));
        text(g, `MONDE.SUPPRIMER() … ${p} %`, W / 2, 930, { f: '900 58px "Courier New", monospace', c: '#7dffa8', st: '#04120a', lw: 12 });
      }
      if (t > 15) { g.fillStyle = `rgba(255,255,255,${sm(seg(t, 15, 15.4)) * (1 - seg(t, 15.7, 16.5))})`; g.fillRect(0, 0, W, H); if (t > 15.4) { g.fillStyle = `rgba(0,0,0,${seg(t, 15.4, 16.3)})`; g.fillRect(0, 0, W, H); } }
      if (f % 9 === 0 && S.f0 !== f) { S.f0 = f; sfx('glitch'); }
    });
  }

  // ---------- 2. Le vrai site s'écroule ----------
  async function collapse(box) {
    box.classList.add('clear');
    const all = [...document.querySelectorAll('header, nav, aside, .modal > *, main > *, section.tab > *, .card, .panel, button, h1, h2, h3, h4, table, img, canvas, .pill, li, .topbar > *, .arena-chat')]
      .filter((el) => !el.closest('.fin-world') && !el.closest('.lore-finale'));
    const seen = all.filter((el) => { const r = el.getBoundingClientRect(); return r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }).slice(0, 220);
    await wait(500);
    for (let i = 0; i < 6; i++) { if (window.Lore) Lore.burst(3); sfx('glitch'); await wait(130); }
    document.body.classList.add('fin-dark');
    seen.sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width);
    seen.forEach((el, i) => {
      const d = (i / seen.length) * 2600 + Math.random() * 300;
      if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
      el.style.willChange = 'transform';
      el.style.transition = `transform ${1 + Math.random() * 0.9}s cubic-bezier(.55,.05,.95,.45) ${d}ms, opacity .5s linear ${d + 900}ms, filter .3s linear ${d}ms`;
    });
    await wait(40);
    for (const el of seen) {
      el.style.transform = `translate(${(Math.random() - 0.5) * 260}px, ${innerHeight * 1.25}px) rotate(${(Math.random() - 0.5) * 90}deg)`;
      el.style.filter = 'hue-rotate(120deg) contrast(1.6)';
      el.style.opacity = '0';
    }
    for (let i = 0; i < 12; i++) { sfx(i % 3 ? 'glitch' : 'slam'); await wait(330); }
    box.classList.remove('clear');
    S.last = null;
  }

  // ====================================================================================
  // 3. Le générique dans le vide
  // ====================================================================================
  function text(g, s, x, y, o = {}) {
    g.save();
    g.font = o.f || FT.b; g.textAlign = o.a || 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (o.al != null) g.globalAlpha *= o.al;
    if (o.st) { g.strokeStyle = o.st; g.lineWidth = o.lw || 8; g.strokeText(s, x, y); }
    g.fillStyle = o.c || '#fff'; g.fillText(s, x, y);
    g.restore();
  }
  function fit(g, s, f, max) {
    g.font = f; s = String(s);
    if (g.measureText(s).width <= max) return s;
    while (s.length > 2 && g.measureText(`${s}…`).width > max) s = s.slice(0, -1);
    return `${s}…`;
  }

  // Images d'un acteur : redessinées ~12 fois par seconde quand il est à l'écran, puis découpées en carrés à sa disparition
  function sprite(a, now) {
    const w = a.w; const h = a.h;
    if (!a.c) a.c = canvas(w, h);
    if (a.at != null && now - a.at < 80) return a.c;
    a.at = now;
    const g = a.c.getContext('2d');
    g.clearRect(0, 0, w, h);
    g.save();
    a.draw(g, now);
    g.restore();
    return a.c;
  }
  const MOBS = ['gobelin', 'slime', 'chauve_souris', 'rat', 'squelette', 'gobelin_violet', 'araignee', 'demon', 'dragonnet', 'chaton', 'gobelin', 'squelette', 'slime', 'demon', 'chauve_souris', 'rat'];
  const LIFT = { troll: 57, pere_grokk: 57, dragon: 50, sorcier: 42, mimic: 46, liche: 44, maexxna: 30, ether: 44, lilith: 40, daedra: 42 };

  let CAST = []; let ROLL = { items: [], h: 0 };
  function prepare() {
    const D = S.data || {};
    CAST = [];
    // Joueurs : 6 places dans le vide, de 7 à 113 s
    const P = D.players || [];
    const dt = P.length ? 104 / P.length : 0;
    const life = cl(dt * 5.6, 6.2, 14);
    const slots = [[260, 380], [960, 760], [610, 330], [250, 790], [990, 350], [620, 800]];
    const big = P.length > 70 ? 3.4 : 4.1;
    P.forEach((p, i) => {
      const [x, y] = slots[i % 6];
      CAST.push({
        t0: 6.5 + i * dt, life, x: x + (hs(i, 1) - 0.5) * 60, y, dx: (hs(i, 2) - 0.5) * 130, dy: -70 - hs(i, 3) * 60,
        r0: (hs(i, 4) - 0.5) * 0.5, dr: (hs(i, 5) - 0.5) * 0.55, w: 420, h: 400, seed: i,
        name: p.name, sub: p.title ? `« ${p.title} »` : (Rules.CLASS_INFO[p.cls] ? `${Rules.CLASS_INFO[p.cls].label} · niveau ${p.level}` : `Niveau ${p.level}`),
        draw(g, now) {
          drawFighter(g, 200, 200, p, { scale: big, facing: i % 2 ? 1 : -1, bob: Math.sin(now / 900 + i) * 3 });
          if (p.pet) drawPet(g, i % 2 ? 80 : 330, 285, p.pet, { facing: i % 2 ? 1 : -1, t: now, size: big * 0.62 });
        },
      });
    });
    // Monstres : une foule qui dérive (109 à 130 s)
    MOBS.forEach((k, i) => CAST.push({
      t0: 108.5 + i * 0.85, life: 8.5, x: 130 + hs(i, 11) * 980, y: 250 + ((i * 0.37) % 1) * 640, dx: 60 - hs(i, 12) * 200, dy: -60 - hs(i, 13) * 90,
      r0: (hs(i, 14) - 0.5) * 1.2, dr: (hs(i, 15) - 0.5) * 1.6, w: 260, h: 260, seed: 200 + i,
      draw(g, now) { drawMonster(g, 130, 140, { kind: k }, { t: now + i * 300, scale: 3.1, facing: i % 2 ? 1 : -1 }); },
    }));
    // Boss, un par un (122 à 150 s)
    Object.keys(Rules.BOSSES).forEach((k, i) => CAST.push({
      t0: 121.5 + i * 2.65, life: 7.6, x: [330, 900, 610][i % 3], y: [640, 520, 600][i % 3], dx: (hs(i, 21) - 0.5) * 120, dy: -90, r0: (hs(i, 22) - 0.5) * 0.24, dr: (hs(i, 23) - 0.5) * 0.3,
      w: 640, h: 560, seed: 300 + i, name: Rules.BOSSES[k].name, boss: true,
      draw(g, now) { drawMonster(g, 320, 520 - (LIFT[k] || 45) * 2.5, { kind: k }, { t: now, scale: 2.5, facing: i % 2 ? -1 : 1, noShadow: true }); },
    }));
    // Le Père Grokk… puis ce qu'il reste de GROKK.EXE, le dernier
    CAST.push({
      t0: 147.5, life: 16.5, x: W / 2, y: 560, dx: 0, dy: -30, r0: -0.05, dr: 0.1, w: 1000, h: 860, seed: 400, last: true, boss: true, name: 'GROKK.EXE',
      draw(g, now) {
        const f = Math.floor(now / 90);
        drawMonster(g, 500, 600, { kind: 'pere_grokk' }, { t: now * 0.4, scale: 4, facing: 1, phase: 2, noShadow: true });
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = 'rgba(60,0,60,.35)'; g.fillRect(0, 0, 1000, 860);
        for (let n = 0; n < 9; n++) if (hs(n, f) < 0.3) { g.fillStyle = n % 2 ? '#ff00dc' : '#0b0212'; g.fillRect(260 + hs(n, f + 1) * 460, 260 + hs(n, f + 2) * 460, 30 + hs(n, 3) * 90, 12 + hs(n, 4) * 34); }
      },
    });
    ROLL = roll(D);
  }

  // Colonne de droite : tout ce qui défile
  function roll(D) {
    const it = []; let y = 0;
    const add = (h, o) => { it.push({ y, h, ...o }); y += h; };
    const gap = (h) => { y += h; };
    const title = (s, note) => { gap(110); add(52, { k: 'title', s }); if (note) add(38, { k: 'note', s: note }); gap(16); };
    const row = (a, b, o = {}) => add(o.h || 42, { k: 'row', a, b, ...o });
    const T = D.totals || {}; const B = D.best || {}; const boss = D.boss || {};
    add(90, { k: 'big', s: 'MINILOOTEUR' });
    if (D.startedAt) add(40, { k: 'note', s: `${day(D.startedAt)} — ${day(D.endedAt || Date.now())}` });
    if (D.heroes && D.heroes.length) {
      title('LA CHUTE DE GROKK.EXE', boss.defeatedAt ? `Tombé le ${dayTime(boss.defeatedAt)}` : '');
      add(38, { k: 'note', s: `${fmt(boss.maxHp)} PV · ${fmt(boss.battles)} combats` }); gap(10);
      D.heroes.forEach((h, i) => row(`${['🥇', '🥈', '🥉'][i] || '⚔️'} ${h.name}`, `${fmt(h.dealt)} PV`, { hot: i < 3 }));
    }
    if (D.last && D.last.fighters && D.last.fighters.length) {
      title('LE DERNIER COMBAT', 'Ils étaient là quand il est tombé');
      D.last.fighters.forEach((f) => row(`${f.alive ? '🛡️' : '🕯️'} ${f.name}`, `${fmt(f.dealt)} PV`));
    }
    if (D.solversTimes && D.solversTimes.length) {
      title('L\'ANTIVIRUS', 'Les plus rapides à percer le secret de l\'Archiviste');
      D.solversTimes.forEach((s, i) => row(`${['🥇', '🥈', '🥉'][i] || '🛡️'} ${s.name}`, dayTime(s.at), { hot: i === 0 }));
    }
    if (D.firsts && D.firsts.length) {
      title('LE JOURNAL DE L\'ARCHIVISTE', 'Premier à atteindre chaque fragment');
      D.firsts.forEach((f) => row(`📜 Fragment ${f.step}`, f.name));
    }
    const moments = [
      B.level && ['⭐ Plus haut niveau', `${B.level.name} · ${fmt(B.level.value)}`], B.wins && ['🏆 Le plus de victoires', `${B.wins.name} · ${fmt(B.wins.value)}`],
      B.kills && ['☠️ Le plus d\'éliminations', `${B.kills.name} · ${fmt(B.kills.value)}`], B.damage && ['💥 Plus gros dégâts d\'une partie', `${B.damage.name} · ${fmt(B.damage.value)}`],
      B.playTime && ['⏳ Le plus longtemps au combat', `${B.playTime.name} · ${hours(B.playTime.value)}`], B.casinoBest && ['🎰 Plus gros gain au casino', `${B.casinoBest.name} · ${fmt(B.casinoBest.value)}`],
      B.species && ['🐟 Pêchédex le plus rempli', `${B.species.name} · ${fmt(B.species.value)}/${(Rules.FISH || []).length || 100}`], B.secrets && ['🗺️ Secrets de la carte', `${B.secrets.name} · ${fmt(B.secrets.value)}`],
    ].filter(Boolean);
    if (moments.length) { title('LES TEMPS FORTS'); moments.forEach(([a, b]) => { add(34, { k: 'small', s: a }); add(48, { k: 'line', s: b }); }); }
    const BO = { partyWins: ['🎉 Looteur-Party', 'mini-jeux'], battles: ['🎖️ Batailles jouées', ''], expedition: ['🕳️ Expédition', 'profondeur '], dungeon: ['🏰 Raid de Donjon', 'salle '], survivor: ['🧟 Survivor', 'vague '], fish: ['🎣 Pêcheurs', 'poissons'], fishStreak: ['🔥 Pêche sans rater', 'd\'affilée'], chests: ['🎁 Coffres ouverts', ''], legendary: ['🌟 Légendaires', ''], jackpots: ['🎰 Jackpots', ''], casino: ['💹 Gagnants du casino', 'golds'], casinoLoss: ['📉 Poissards du casino', 'golds'], gold: ['💰 Les plus riches', 'golds'] };
    const boards = Object.entries(BO).filter(([k]) => D.boards && D.boards[k] && D.boards[k].length);
    if (boards.length) {
      title('LES CLASSEMENTS', 'Pour toujours');
      for (const [k, [label, unit]] of boards) {
        gap(20); add(46, { k: 'sub', s: label });
        D.boards[k].forEach((r, i) => row(`${['🥇', '🥈', '🥉'][i]} ${r.name}`, unit.endsWith(' ') ? unit + fmt(r.value) : `${fmt(r.value)}${unit ? ` ${unit}` : ''}`, { hot: i === 0 }));
      }
    }
    if (D.feats && D.feats.length) {
      title('LES PLUS GRANDS SUCCÈS', 'Une poignée de héros les ont décrochés');
      D.feats.forEach((f) => { add(40, { k: 'sub', s: `${f.icon} ${f.name}` }); add(30, { k: 'small', s: f.desc }); add(50, { k: 'line', s: f.who.join(' · ') }); });
    }
    title('CE QUE FUT CE MONDE');
    [['Héros', fmt(T.heroes)], ['Viewers passés dans l\'arène', fmt(T.viewers)], ['Parties jouées', fmt(T.games)], ['Temps passé au combat', T.playTime ? hours(T.playTime) : ''], ['Dégâts infligés', fmt(T.damage)], ['Éliminations', fmt(T.kills)], ['Coffres ouverts', fmt(T.chests)], ['Objets légendaires', fmt(T.legendary)], ['Poissons pêchés', fmt(T.fish)], ['Familiers adoptés', fmt(T.pets)], ['Golds misés au casino', fmt(T.wagered)], ['Golds emportés par le vide', fmt(T.gold)]]
      .filter(([, v]) => v && v !== '0').forEach(([a, b]) => row(a, b, { h: 46 }));
    gap(130);
    add(60, { k: 'title', s: 'MERCI' });
    add(42, { k: 'line', s: 'À toutes celles et tous ceux' });
    add(42, { k: 'line', s: 'qui ont tapé !join.' });
    return { items: it, h: y };
  }

  function drawRoll(g, t) {
    const X = 1270; const R = 1850; const mid = (X + R) / 2;
    const y0 = H + 40 - sm(seg(t, 4, 9)) * 0 - ((t - 5) / 141) * (ROLL.h + H + 60);
    for (const o of ROLL.items) {
      const y = y0 + o.y + o.h / 2;
      if (y < -50 || y > H + 50) continue;
      const al = Math.min(seg(y, 30, 170), 1 - seg(y, H - 190, H - 40));
      if (al <= 0) continue;
      g.globalAlpha = al;
      if (o.k === 'big') text(g, o.s, mid, y, { f: '900 60px Orbitron, Inter, Arial, sans-serif', c: '#ffffff' });
      else if (o.k === 'title') { text(g, fit(g, o.s, FT.t, R - X), mid, y, { f: FT.t, c: '#ffd76a' }); }
      else if (o.k === 'note') text(g, fit(g, o.s, FT.s, R - X + 40), mid, y, { f: FT.s, c: '#a9b4d6' });
      else if (o.k === 'sub') text(g, fit(g, o.s, FT.b, R - X), mid, y, { f: '800 28px Inter, "Segoe UI", Arial, sans-serif', c: '#9fe3ff' });
      else if (o.k === 'small') text(g, fit(g, o.s, '500 20px Inter, Arial, sans-serif', R - X + 40), mid, y, { f: '500 20px Inter, Arial, sans-serif', c: '#a9b4d6' });
      else if (o.k === 'line') text(g, fit(g, o.s, FT.b, R - X + 40), mid, y, { f: FT.b, c: '#ffffff' });
      else if (o.k === 'row') {
        const f = o.hot ? '800 27px Inter, "Segoe UI", Arial, sans-serif' : '500 25px Inter, "Segoe UI", Arial, sans-serif';
        g.font = f; const wb = g.measureText(o.b).width;
        text(g, fit(g, o.a, f, R - X - wb - 24), X, y, { f, a: 'left', c: o.hot ? '#ffe9a8' : '#e8ecff' });
        text(g, o.b, R, y, { f, a: 'right', c: o.hot ? '#ffe9a8' : '#b9c4ea' });
      }
      g.globalAlpha = 1;
    }
  }

  // Le vide : étoiles qui s'éloignent, débris du site, et une lueur qui s'éteint peu à peu
  function drawVoid(g, t) {
    const fin = seg(t, 120, 166);
    g.fillStyle = '#010104'; g.fillRect(0, 0, W, H);
    const q = g.createRadialGradient(640, 560, 60, 640, 560, 1100);
    q.addColorStop(0, `rgba(52,46,112,${0.5 * (1 - fin * 0.85)})`); q.addColorStop(0.5, `rgba(24,16,58,${0.45 * (1 - fin)})`); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 240; i++) {
      const z = ((hs(i, 31) + t * 0.006) % 1); // (de près vers le lointain)
      const k = 1 / (0.12 + z);
      const x = W / 2 + (hs(i, 32) - 0.5) * W * 0.62 * k; const y = H / 2 + (hs(i, 33) - 0.5) * H * 0.62 * k;
      if (x < 0 || x > W || y < 0 || y > H) continue;
      const a = Math.min(seg(z, 0, 0.1), 1 - seg(z, 0.85, 1)) * (0.35 + 0.65 * hs(i, 34)) * (0.7 + 0.3 * Math.sin(t * 1.4 + i)) * (1 - fin * 0.6);
      if (hs(i, 35) > seg(t, 152, 167) || i % 9 === 0) { g.fillStyle = `rgba(214,224,255,${a})`; const r = 0.8 + 1.5 * k * 0.3; g.fillRect(x, y, r, r); }
    }
    // Débris du site : textures manquantes et morceaux de fenêtres, de plus en plus loin
    for (let i = 0; i < 34; i++) {
      const u = t * 0.011 + hs(i, 41) * 0.5; if (u > 1) continue;
      const k = 1 / (0.35 + u * 3.2); const x = W / 2 + (hs(i, 42) - 0.5) * W * 1.25 * k; const y = H / 2 + (hs(i, 43) - 0.5) * H * 1.25 * k;
      const w = (30 + hs(i, 44) * 90) * k; const h = w * (0.35 + hs(i, 45) * 0.6);
      g.save(); g.translate(x, y); g.rotate(hs(i, 46) * TAU + t * (hs(i, 47) - 0.5) * 0.35); g.globalAlpha = 0.5 * (1 - u) * seg(t, 0, 3);
      if (i % 3 === 0) { g.fillStyle = '#ff00dc'; g.fillRect(-w / 2, -h / 2, w, h); g.fillStyle = '#060208'; g.fillRect(-w / 2, -h / 2, w / 2, h / 2); g.fillRect(0, 0, w / 2, h / 2); }
      else { g.fillStyle = '#1b2140'; g.fillRect(-w / 2, -h / 2, w, h); g.fillStyle = i % 3 === 1 ? '#ffc93d' : '#7c5cff'; g.fillRect(-w / 2, -h / 2, w, h * 0.22); }
      g.restore();
    }
  }

  function drawActor(g, a, t, now) {
    const u = (t - a.t0) / a.life; if (u <= 0 || u >= 1) return;
    const c = sprite(a, now);
    const diss = seg(u, a.last ? 0.62 : 0.66, 1);
    const x = a.x + a.dx * u; const y = a.y + a.dy * u;
    const k = (a.last ? lp(0.94, 0.72, u) : lp(1.04, 0.8, u)) * lp(0.86, 1, sm(seg(u, 0, 0.14)));
    const al = sm(seg(u, 0, 0.13));
    g.save();
    g.translate(x, y); g.rotate(a.r0 + a.dr * u); g.scale(k, k); g.globalAlpha = al;
    if (diss <= 0) g.drawImage(c, -a.w / 2, -a.h / 2);
    else {
      const n = a.boss ? 26 : 18; const sw = c.width / n; const sh = c.height / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const th = (hs(i + a.seed, j) * 0.45 + (1 - i / n) * 0.2); const v = (diss - th) / 0.34;
        if (v >= 1) continue;
        if (v <= 0) { g.globalAlpha = al; g.drawImage(c, i * sw, j * sh, sw, sh, i * sw - a.w / 2, j * sh - a.h / 2, sw + 0.6, sh + 0.6); continue; }
        const e = v * v; const z = 1 - v * 0.7;
        g.globalAlpha = al * (1 - v);
        g.drawImage(c, i * sw, j * sh, sw, sh, i * sw - a.w / 2 + (70 + hs(i, j + 7) * 190) * e, j * sh - a.h / 2 - (20 + hs(i + 5, j) * 200) * e, sw * z, sh * z);
      }
    }
    g.restore();
    if (a.name) {
      const na = Math.min(seg(u, 0.05, 0.18), 1 - seg(u, 0.72, 0.92));
      if (na > 0) {
        const nm = diss > 0 ? glitch(a.name, diss * 0.9, Math.floor(t * 12)) : a.name;
        const yy = y + (a.last ? 425 : a.boss ? 282 : 178) * k;
        text(g, nm, x, yy, { f: a.last ? '900 64px Orbitron, Inter, Arial, sans-serif' : a.boss ? '800 32px Inter, Arial, sans-serif' : '800 31px Inter, "Segoe UI", Arial, sans-serif', c: a.last ? '#ff5f78' : a.boss ? '#ffb8c4' : '#ffffff', st: 'rgba(2,2,8,.85)', lw: 7, al: na });
        if (a.sub) text(g, a.sub, x, yy + 34, { f: '500 22px Inter, "Segoe UI", Arial, sans-serif', c: '#aeb9e0', st: 'rgba(2,2,8,.85)', lw: 5, al: na });
      }
    }
  }

  async function credits(box, last) {
    const cv = box.querySelector('canvas');
    let off = null;
    if (S.song) { try { S.song.currentTime = 0; } catch (e) { /* pas chargée */ } await start(S.song, () => S.song); }
    const song = S.song;
    await loop(cv, LEN, (g, clock, now) => {
      // Horloge : la musique quand elle avance (recalée en douceur), sinon le temps qui passe
      let t = clock;
      if (song && !song.paused && song.currentTime > 0) { const d = song.currentTime - clock; off = off == null || Math.abs(d - off) > 0.35 ? d : off + (d - off) * 0.05; }
      if (off != null) t = clock + off;
      drawVoid(g, t);
      for (const a of CAST) drawActor(g, a, t, now);
      drawRoll(g, t);
      if (last && t < 4) shatter(g, last, t);
      // Dernières paroles de GROKK.EXE, puis plus rien
      if (t > 150 && t < 157.5) text(g, glitch('MOI… AVOIR PEUR… DU NOIR…', 0.05 + seg(t, 155, 157.5) * 0.7, Math.floor(t * 12)), W / 2, 960, { f: '700 40px "Courier New", monospace', c: '#ff9db0', al: Math.min(seg(t, 150, 150.8), 1 - seg(t, 156.5, 157.5)) });
      if (t > 159) text(g, 'Merci d\'avoir joué.', W / 2, 520, { f: '700 54px Inter, "Segoe UI", Arial, sans-serif', c: '#ffffff', al: Math.min(sm(seg(t, 159.5, 162)), 1 - seg(t, 166.8, 168)) });
      if (t > 161.5) text(g, 'MINILOOTEUR', W / 2, 610, { f: '900 34px Orbitron, Inter, Arial, sans-serif', c: '#ffd76a', al: Math.min(sm(seg(t, 161.8, 164)), 1 - seg(t, 166.8, 168)) });
      // Extinction, comme un vieil écran
      const e = seg(t, 167.6, 168.6);
      if (e > 0) {
        g.fillStyle = '#000'; const hh = (H / 2) * sm(seg(e, 0, 0.5)); g.fillRect(0, 0, W, hh); g.fillRect(0, H - hh, W, hh);
        const w = W * (1 - sm(seg(e, 0.45, 1))); g.fillStyle = `rgba(235,240,255,${1 - seg(e, 0.8, 1)})`; if (e > 0.3) g.fillRect((W - w) / 2, H / 2 - 2, w, 4);
      }
      return t < LEN - 0.4;
    });
  }
  // La dernière image du film se brise et tombe dans le vide
  function shatter(g, img, t) {
    const nx = 16; const ny = 9; const sw = img.width / nx; const sh = img.height / ny; const w = W / nx; const h = H / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const v = (t - 0.2 - hs(i, j) * 1.5) / 1.7; if (v >= 1) continue;
      const e = v > 0 ? v * v : 0; const k = 1 - e * 0.8;
      g.save(); g.globalAlpha = 1 - e;
      g.translate((i + 0.5) * w + (W / 2 - (i + 0.5) * w) * e * 0.55, (j + 0.5) * h + (H / 2 - (j + 0.5) * h) * e * 0.4 + e * 160);
      g.rotate((hs(i, j + 3) - 0.5) * 3 * e); g.scale(k, k);
      g.drawImage(img, i * sw, j * sh, sw, sh, -w / 2, -h / 2, w + 0.8, h + 0.8);
      g.restore();
    }
  }
  // Boucle d'image dans le repère 1920 × 1080 ; s'arrête après `dur` s, sur Échap ou quand fn renvoie false
  function loop(cv, dur, fn) {
    return new Promise((res) => {
      const t0 = performance.now(); let lastT = -1;
      const step = (now) => {
        const t = (now - t0) / 1000;
        if (S.stop || t > dur + 25) { res(); return; }
        const k = canvasScale(cv, W, H, 2);
        const g = cv.getContext('2d');
        g.setTransform(k, 0, 0, k, 0, 0);
        const go = fn(g, t, now);
        lastT = t;
        if (go === false || (go === undefined && t > dur)) { res(); return; }
        S.raf = requestAnimationFrame(step);
      };
      S.raf = requestAnimationFrame(step);
      // Page cachée : requestAnimationFrame s'arrête ; on termine quand même à l'heure
      const iv = setInterval(() => { if (lastT >= 0 && document.hidden && (performance.now() - t0) / 1000 > dur) { clearInterval(iv); cancelAnimationFrame(S.raf); res(); } if (S.stop || !S.playing) clearInterval(iv); }, 1000);
    });
  }

  // ====================================================================================
  // 4. L'écran de fin (/fin.html)
  // ====================================================================================
  async function screen(el) {
    S.page = 'fin';
    const q = new URLSearchParams(location.search);
    try { await load(); } catch (e) {
      el.innerHTML = '<h1>Rien à voir ici…</h1><p class="fs-lead">…pour l\'instant.</p><p><a class="fs-link" href="/">Retour à Minilooteur</a></p>';
      return;
    }
    const D = S.data; const T = D.totals || {};
    const at = (D.boss && D.boss.defeatedAt) || D.endedAt;
    el.innerHTML = `<h1>MINILOOTEUR</h1>
      <p class="fs-gone">Ce monde n'existe plus.</p>
      <p class="fs-lead">${D.defeated ? `Le ${esc(paris(at, { day: 'numeric', month: 'long', year: 'numeric' }))}, à ${esc(paris(at, { hour: '2-digit', minute: '2-digit' }).replace(':', ' h '))}, ses héros ont fait tomber GROKK.EXE.<br>Dans son dernier râle, il a tout emporté avec lui.` : 'GROKK.EXE a exécuté MONDE.SUPPRIMER().'}</p>
      <div class="fs-row"><button class="fs-main" id="fs-play">▶ Revoir la fin</button><button class="fs-alt" id="fs-credits">Le générique seul</button></div>
      <p class="fs-stats"><b>${fmt(T.heroes)}</b> héros · <b>${fmt(T.games)}</b> parties · <b>${fmt(T.chests)}</b> coffres ouverts · <b>${fmt(T.fish)}</b> poissons pêchés</p>
      ${D.solversTimes && D.solversTimes.length ? `<p class="fs-names">🛡️ ${D.solversTimes.map((s) => esc(s.name)).join(' · ')}</p>` : ''}
      <p class="fs-thanks">Merci à toutes et à tous.</p>`;
    const go = (from) => { el.classList.add('hidden'); play({ from, done: () => el.classList.remove('hidden') }); };
    el.querySelector('#fs-play').onclick = () => go('film');
    el.querySelector('#fs-credits').onclick = () => go('credits');
    if (q.get('auto')) { history.replaceState(null, '', '/fin.html'); go('film'); }
  }
  // Fond de l'écran de fin : le vide, presque éteint
  function backdrop(cv) {
    const draw = (now) => {
      if (!S.playing && !document.hidden) {
        const k = canvasScale(cv, W, H, 2); const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0);
        const t = now / 1000;
        g.fillStyle = '#010103'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 90; i++) { const x = (hs(i, 51) * W + t * (2 + hs(i, 52) * 4)) % W; g.fillStyle = `rgba(200,212,255,${(0.12 + 0.4 * hs(i, 54)) * (0.6 + 0.4 * Math.sin(t * 0.9 + i * 2))})`; const r = 1 + hs(i, 55) * 1.6; g.fillRect(x, hs(i, 53) * H, r, r); }
      }
      setTimeout(() => requestAnimationFrame(draw), 60);
    };
    requestAnimationFrame(draw);
  }

  window.Finale = {
    arm, play, screen, backdrop, load,
    // (tests navigateur) une image du générique à l'instant t
    peek(cv, t) { if (!CAST.length) prepare(); const g = cv.getContext('2d'); drawVoid(g, t); for (const a of CAST) { a.at = null; drawActor(g, a, t, t * 1000); } drawRoll(g, t); return { cast: CAST.length, roll: ROLL.h }; },
    get state() { const m = (x) => (x ? { t: x.currentTime, paused: x.paused, muted: x.muted } : null); return { playing: S.playing, armedAt: S.armedAt, film: m(S.film), song: m(S.song) }; },
  };
}());

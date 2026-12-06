/*
 * Tournoi Looteur-Party (mode `partytour`), côté navigateur — arène (OBS) et fenêtre de jeu du joueur :
 *  - PartyTour.board(ctx, frame, t) : présentation et entractes (les 10 mini-jeux, ceux déjà joués, le prochain) ;
 *  - PartyTour.ceremony() → { draw(ctx, frame, o) } : la cérémonie sur la scène du théâtre de Lilith, rejouée à partir de
 *    frame.ptour.ceremony (temps du serveur, joueurs éliminés du dernier au 2e, boss de chaque élimination, champion) et
 *    de Rules.partyTourTimeline. Après la fin (phase ended), les boss continuent d'acclamer le champion en fond et les
 *    résultats (o.result = queue.result) s'affichent en transparence ;
 *  - PartyTour.music(frame) : roulement de tambour pendant les éliminations, Commendation Ceremony dès l'acclamation
 *    (PartyTour.music(null) l'arrête).
 * Utilise les globales : Rules, ArenaThemes, drawFighter, drawMonster, Sound (facultatif).
 */
(function () {
  const W = 1280;
  const H = 720;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => { k = clamp(k, 0, 1); return k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; };
  const seg = (f, a, b) => clamp((f - a) / (b - a), 0, 1); // avancée de f entre a et b (0 → 1)
  const hash = (i, k = 1) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const BOSS_K = 0.62; // taille des boss sur scène (par rapport à l'arène)
  const BOSS_DRAW = {
    troll: { scale: 1.35, lift: 40 }, dragon: { scale: 1.2, lift: 34 }, sorcier: { scale: 1.25, lift: 26 }, mimic: { scale: 1.2, lift: 22 },
    liche: { scale: 1.25, lift: 26 }, maexxna: { scale: 1.15, lift: 6 }, ether: { scale: 1.2, lift: 30 }, lilith: { scale: 1.15, lift: 18 }, daedra: { scale: 1.2, lift: 22 },
  };
  // Ce que fait chaque boss à sa victime (texte du bandeau)
  const KILL_TEXT = {
    troll: 'écrase', mimic: 'dévore', dragon: 'carbonise', sorcier: 'change en grenouille', liche: 'congèle',
    maexxna: 'emmaillote', ether: 'emporte', lilith: 'envoie valser', daedra: 'embrase',
  };

  function text(ctx, s, x, y, size, color = '#fff', o = {}) {
    ctx.save();
    ctx.font = `${o.weight || 900} ${size}px ${o.font || 'Orbitron, "Segoe UI", system-ui, sans-serif'}`;
    if (o.maxW) { const w = ctx.measureText(s).width; if (w > o.maxW) ctx.font = `${o.weight || 900} ${Math.floor(size * o.maxW / w)}px ${o.font || 'Orbitron, "Segoe UI", system-ui, sans-serif'}`; }
    ctx.textAlign = o.align || 'center';
    ctx.textBaseline = 'middle';
    if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = o.blur || 18; }
    ctx.lineWidth = Math.max(3, size / 9);
    ctx.strokeStyle = 'rgba(0,0,0,.85)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    ctx.restore();
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  const pxScale = (ctx) => { const m = ctx.getTransform ? ctx.getTransform() : { a: 1 }; return Math.max(1, Math.abs(m.a) || 1); };

  // Décor du théâtre de Lilith (le même que celui de l'arène), mis en cache à la définition du canvas
  const cache = {};
  function theatre(ctx) {
    const k = Math.min(2, pxScale(ctx));
    if (cache.theatre && cache.theatre.k === k) return cache.theatre.c;
    const c = document.createElement('canvas');
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d');
    g.scale(k, k);
    if (window.ArenaThemes && ArenaThemes.has('theatre')) ArenaThemes.paint('theatre', g);
    else { g.fillStyle = '#2a170c'; g.fillRect(0, 0, W, H); }
    cache.theatre = { k, c };
    return c;
  }

  // ---------- Présentation et entractes ----------
  function board(ctx, frame, t) {
    const P = frame.ptour;
    const games = P.order || [];
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#1d0b33'); gr.addColorStop(1, '#3a0f3d');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    // confettis qui tombent
    for (let i = 0; i < 70; i++) {
      const x = hash(i) * W + Math.sin(t / 900 + i) * 30;
      const y = ((hash(i, 2) * H + t * (0.03 + hash(i, 3) * 0.05)) % (H + 20)) - 10;
      ctx.save(); ctx.translate(x, y); ctx.rotate(t / 300 + i);
      ctx.fillStyle = `hsl(${Math.floor(hash(i, 4) * 360)}, 90%, 65%)`; ctx.globalAlpha = 0.55;
      ctx.fillRect(-4, -2, 8, 4); ctx.restore();
    }
    const done = P.stage === 'intro' ? 0 : P.index + 1;
    if (P.stage === 'intro') {
      text(ctx, '🎊 TOURNOI LOOTEUR-PARTY 🎊', W / 2, 92, 54, '#ffd6f6', { glow: '#ff7ad9', maxW: W - 120 });
      text(ctx, `Les ${games.length} mini-jeux, une fois chacun. Chaque place rapporte des points… secrets !`, W / 2, 152, 22, '#fff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif' });
    } else {
      const G = Rules.PARTY.games[games[P.index]];
      text(ctx, `${G ? G.icon : '🎉'} MINI-JEU ${done} / ${games.length} TERMINÉ !`, W / 2, 92, 46, '#ffd6f6', { glow: '#ff7ad9', maxW: W - 120 });
      text(ctx, '🤫 Les points restent secrets jusqu\'à la cérémonie des boss…', W / 2, 152, 22, '#fff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif' });
    }
    // les 10 cartes (2 rangées de 5)
    const cw = 214; const ch = 150; const gap = 22;
    games.forEach((id, i) => {
      const G = Rules.PARTY.games[id];
      const col = i % 5; const row = Math.floor(i / 5);
      const x = W / 2 - (5 * cw + 4 * gap) / 2 + col * (cw + gap);
      const y = 210 + row * (ch + 26);
      const played = i < done;
      const next = i === done;
      ctx.save();
      if (next) { const s = 1 + Math.sin(t / 220) * 0.04; ctx.translate(x + cw / 2, y + ch / 2); ctx.scale(s, s); ctx.translate(-(x + cw / 2), -(y + ch / 2)); ctx.shadowColor = G.color; ctx.shadowBlur = 30; }
      ctx.globalAlpha = played ? 0.45 : 1;
      ctx.fillStyle = played ? 'rgba(20,12,34,.9)' : 'rgba(30,16,52,.95)';
      rr(ctx, x, y, cw, ch, 16); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = next ? 5 : 2; ctx.strokeStyle = next ? '#fff' : G.color; ctx.stroke();
      ctx.font = '46px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(G.icon, x + cw / 2, y + 52);
      ctx.restore();
      ctx.save(); ctx.globalAlpha = played ? 0.5 : 1;
      text(ctx, G.label, x + cw / 2, y + 104, 18, G.color, { maxW: cw - 18, weight: 800, font: '"Segoe UI", system-ui, sans-serif' });
      text(ctx, `${i + 1}`, x + 20, y + 20, 15, '#cfc6ff', { weight: 800 });
      ctx.restore();
      if (played) text(ctx, '✔', x + cw - 24, y + 24, 30, '#7dff9a');
      if (next) text(ctx, 'À SUIVRE', x + cw / 2, y + ch - 18, 15, '#ffd23f');
    });
    if (P.left != null) {
      const nextG = Rules.PARTY.games[games[done]];
      text(ctx, nextG ? `${nextG.icon} ${nextG.label} dans ${Math.ceil(P.left)} s…` : `Cérémonie dans ${Math.ceil(P.left)} s…`, W / 2, 610, 32, '#ffd23f', { glow: '#ff9a00' });
      if (nextG) text(ctx, nextG.controls, W / 2, 660, 18, '#e6dcff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif', maxW: W - 100 });
    }
  }

  // ---------- Cérémonie ----------
  // Places sur scène : une à trois rangées selon le nombre de joueurs
  function layout(lineup) {
    const n = lineup.length;
    const perRow = n <= 9 ? n : n <= 20 ? Math.ceil(n / 2) : Math.ceil(n / 3);
    const rows = Math.ceil(n / perRow);
    const scale = n <= 6 ? 1.35 : n <= 9 ? 1.15 : n <= 16 ? 1 : n <= 30 ? 0.82 : 0.66;
    const gap = Math.min(150, 940 / Math.max(1, perRow));
    const spots = {};
    lineup.forEach((key, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const col = i - row * perRow;
      spots[key] = { x: W / 2 + (col - (inRow - 1) / 2) * gap + (row % 2 ? gap * 0.25 : 0), y: 440 + row * 78 - (rows - 1) * 30, i };
    });
    return { spots, scale };
  }

  function ceremony() {
    const st = { base: null, confetti: [], lastT: 0, shake: 0 };

    // temps de la cérémonie (secondes), interpolé entre deux images du serveur, puis qui continue après la fin
    function clock(C, phase) {
      const now = performance.now();
      if (!st.base || st.base.srv !== C.t) st.base = { srv: C.t, at: now };
      const run = (now - st.base.at) / 1000;
      return C.t + (phase === 'battle' ? Math.min(run, 0.25) : run);
    }

    function draw(ctx, frame, o = {}) {
      const P = frame.ptour;
      const C = P && P.ceremony;
      if (!C) return;
      const T = clock(C, frame.phase);
      const line = Rules.partyTourTimeline(C.n);
      const fighters = Object.fromEntries((frame.fighters || []).map((f) => [f.key, f]));
      const { spots, scale } = layout(C.lineup || C.order.concat([C.winner]));
      const now = o.t || performance.now();
      const dt = clamp((T - st.lastT) || 0.016, 0, 0.1);
      st.lastT = T;
      const out = Object.fromEntries(C.order.map((k, i) => [k, i])); // n° d'élimination de chacun
      const placeOf = (i) => C.n - i; // le 1er éliminé finit dernier

      // --- caméra : zoom inquiétant sur le champion, puis on se recule pour l'acclamation
      const zIn = ease(seg(T, line.zoom, line.cheer));
      const zOut = ease(seg(T, line.cheer, line.cheer + 1.2));
      const zoom = 1 + 0.85 * zIn - 0.85 * zOut * zIn;
      const center = { x: W / 2, y: 470 };
      const fx = clamp(center.x, W / (2 * zoom), W - W / (2 * zoom));
      const fy = clamp(center.y - 60 * zIn * (1 - zOut), H / (2 * zoom), H - H / (2 * zoom));
      st.shake = Math.max(0, st.shake - dt * 2.5);
      ctx.save();
      if (st.shake > 0) ctx.translate((Math.random() - 0.5) * 18 * st.shake, (Math.random() - 0.5) * 18 * st.shake);
      ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-fx, -fy);
      ctx.drawImage(theatre(ctx), 0, 0, W, H);
      if (window.ArenaThemes) ArenaThemes.under('theatre', ctx, now);
      // projecteur sur la scène (ou sur le champion à la fin)
      const lone = T >= line.surround;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const sx = lone ? center.x : W / 2 + Math.sin(now / 1400) * 380;
      const g2 = ctx.createRadialGradient(sx, 470, 10, sx, 470, lone ? 200 : 260);
      g2.addColorStop(0, 'rgba(255,240,200,.28)'); g2.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.ellipse(sx, 470, lone ? 200 : 260, lone ? 110 : 140, 0, 0, TAU); ctx.fill();
      ctx.restore();

      const actors = []; // { y, draw() } triés par profondeur
      const fxTop = []; // effets par-dessus tout le monde

      // --- les joueurs
      for (const key of Object.keys(spots)) {
        const f = fighters[key] || { key, name: '?', look: {} };
        const sp = spots[key];
        const idx = out[key];
        // entrée en scène depuis les coulisses
        const kIn = ease(seg(T, 0.2 + sp.i * 0.08, 0.2 + sp.i * 0.08 + 2.2));
        let x = lerp(sp.x < W / 2 ? -80 : W + 80, sp.x, kIn);
        let y = sp.y;
        if (key === C.winner) {
          const kc = ease(seg(T, line.surround, line.surround + 1.6));
          x = lerp(sp.x, center.x, kc); y = lerp(sp.y, center.y, kc);
        }
        if (idx !== undefined) {
          const t0 = line.killAt(idx);
          const fk = (T - t0) / line.per;
          if (fk >= 0) {
            const vp = victimSpot(sp, fk);
            grave(ctx, sp, placeOf(idx), seg(fk, 0.85, 1.1) * (1 - seg(T, line.surround, line.surround + 1.5)));
            if (fk < 1.05) actors.push({ y: vp.y, draw: () => killScene(ctx, C.bosses[idx], fk, vp, f, scale, now, line.per, fxTop) });
            continue;
          }
        }
        const nervous = T > line.intro && T < line.surround ? Math.sin(now / 45 + sp.i) * 1.2 : 0;
        const champ = key === C.winner && T >= line.surround;
        const sc = champ ? scale * lerp(1, 1.35, ease(seg(T, line.surround, line.surround + 1.6))) : scale;
        actors.push({ y: champ && T >= line.cheer ? 9999 : y, draw: () => player(ctx, x + nervous, y, f, sc, now, sp.i, key === C.winner && T >= line.cheer ? T - line.cheer : null) });
      }

      // --- les boss d'une élimination
      C.order.forEach((key, idx) => {
        const fk = (T - line.killAt(idx)) / line.per;
        if (fk < 0 || fk > 1) return;
        const sp = spots[key];
        if (!sp) return;
        const id = C.bosses[idx];
        const b = bossPath(id, fk, victimSpot(sp, fk));
        actors.push({ y: b.y + 1, draw: () => boss(ctx, id, b.x, b.y, b.facing, now, b.swing, b.alpha) });
        if (id === 'troll' && fk >= 0.52 && fk < 0.56) st.shake = Math.max(st.shake, 0.8);
      });

      // --- final : tous les boss entourent le champion, se penchent… et l'acclament
      if (T >= line.surround) {
        const ids = Rules.PARTY_TOUR.ceremony.bosses;
        const kR = ease(seg(T, line.surround + 0.4, line.zoom));
        const lean = ease(seg(T, line.zoom, line.cheer));
        const cheer = T >= line.cheer ? T - line.cheer : null;
        ids.forEach((id, i) => {
          const a = Math.PI * 0.9 + (i / (ids.length - 1)) * Math.PI * 1.2; // en fer à cheval derrière lui (ouvert vers le public)
          const r = lerp(820, 300, kR) - 80 * lean + (cheer != null ? 15 : 0);
          const bx = center.x + Math.cos(a) * r;
          const by = center.y + Math.sin(a) * r * 0.5 - 10;
          const hop = cheer != null ? -Math.abs(Math.sin(cheer * 5.2 + i)) * 22 : 0;
          const swing = cheer != null ? (Math.sin(cheer * 6 + i) > 0.4 ? 1 : 0) : lean > 0.95 ? 0.5 + Math.sin(now / 90) * 0.5 : 0;
          actors.push({ y: by, draw: () => boss(ctx, id, bx, by + hop, bx < center.x ? 1 : -1, now, swing, 1) });
        });
      }

      actors.sort((a, b) => a.y - b.y).forEach((a) => a.draw());
      fxTop.forEach((fn) => fn());

      // confettis de l'acclamation
      if (T >= line.cheer) {
        for (let i = 0; i < 6; i++) st.confetti.push({ x: center.x + (Math.random() - 0.5) * 500, y: center.y - 380 - Math.random() * 60, vx: (Math.random() - 0.5) * 120, vy: 60 + Math.random() * 120, r: Math.random() * TAU, c: `hsl(${Math.floor(Math.random() * 360)}, 90%, 62%)`, life: 4 });
      }
      st.confetti = st.confetti.filter((c) => (c.life -= dt) > 0).slice(-500);
      for (const c of st.confetti) {
        c.x += c.vx * dt; c.y += c.vy * dt; c.r += dt * 6;
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillStyle = c.c; ctx.globalAlpha = Math.min(1, c.life); ctx.fillRect(-5, -2.5, 10, 5); ctx.restore();
      }
      if (window.ArenaThemes) ArenaThemes.over('theatre', ctx, now);
      ctx.restore();

      // vignette rouge pendant le zoom (on dirait qu'ils vont lui sauter dessus…)
      const dread = zIn * (1 - zOut);
      if (dread > 0) {
        const v = ctx.createRadialGradient(W / 2, H / 2, 150, W / 2, H / 2, 760);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(40,0,10,${0.85 * dread})`);
        ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
        const beat = Math.abs(Math.sin(now / 260)) ** 8;
        ctx.fillStyle = `rgba(120,0,20,${0.12 * dread * beat})`; ctx.fillRect(0, 0, W, H);
      }

      // --- textes
      const winner = fighters[C.winner] || { name: '?' };
      if (T < line.intro) {
        text(ctx, '🎭 LA CÉRÉMONIE DES BOSS', W / 2, 88, 46, '#ffd6f6', { glow: '#ff3fd8' });
        text(ctx, 'Les boss vont éliminer les moins bons… un par un. Qui sera le champion ?', W / 2, 142, 21, '#fff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif', maxW: W - 100 });
      } else if (T < line.surround) {
        const idx = clamp(Math.floor((T - line.intro) / Math.max(0.01, line.per)), 0, C.order.length - 1);
        const fk = (T - line.killAt(idx)) / line.per;
        const B = Rules.BOSSES[C.bosses[idx]];
        const victim = fighters[C.order[idx]] || { name: '?' };
        text(ctx, `Encore ${C.n - idx} en lice…`, W / 2, 70, 22, '#cfc6ff', { weight: 800 });
        if (B && fk >= 0.15) text(ctx, `${B.icon} ${B.short} arrive…`, W / 2, 112, 34, B.color, { glow: B.color });
        if (B && fk >= 0.5) text(ctx, `💀 ${B.short} ${KILL_TEXT[C.bosses[idx]] || 'élimine'} ${victim.name} — ${placeOf(idx)}ᵉ`, W / 2, 160, 26, '#fff', { glow: '#ff3b5c', maxW: W - 80 });
      } else if (T < line.cheer) {
        text(ctx, T < line.zoom ? `Il ne reste que ${winner.name}…` : '…', W / 2, 92, 40, '#ffd6f6', { glow: '#ff3b5c', maxW: W - 100 });
      } else {
        const s = 1 + Math.sin(now / 160) * 0.04;
        ctx.save(); ctx.translate(W / 2, 74); ctx.scale(s, s);
        text(ctx, `🏆 ${winner.name} EST LE CHAMPION ! 🏆`, 0, 0, 44, '#ffd23f', { glow: '#ff9a00', maxW: W - 120 });
        ctx.restore();
        text(ctx, 'Les boss l\'acclament !', W / 2, 124, 22, '#fff', { weight: 800, font: '"Segoe UI", system-ui, sans-serif' });
      }
      // --- résultats en transparence
      const r = o.result && o.result.mode === 'partytour' ? o.result : null;
      if (r && T >= line.reveal - 0.05) results(ctx, r, clamp((T - line.reveal) / 0.8, 0, 1), o.me);
    }
    return { draw };
  }

  // La victime est appelée sur le devant de la scène (sous la lumière) avant que le boss n'arrive
  const FRONT_Y = 622;
  function victimSpot(sp, fk) {
    const k = ease(seg(fk, 0.02, 0.28));
    return { x: lerp(sp.x, clamp(sp.x, 480, W - 330), k), y: lerp(sp.y, FRONT_Y, k) };
  }

  // Un joueur sur scène ; tossT : lancé en l'air par les boss (secondes depuis le début de l'acclamation)
  function player(ctx, x, y, f, scale, now, i, tossT) {
    let lift = 0;
    let rot = 0;
    if (tossT != null) {
      const per = 1.15;
      const k = (tossT % per) / per;
      lift = Math.sin(Math.PI * k) * 250;
      rot = (Math.floor(tossT / per) % 2 ? -1 : 1) * k * TAU;
    }
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(x, y + 30 * scale, (20 - lift / 30) * scale, (7 - lift / 90) * scale, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(x, y - lift);
    if (rot) ctx.rotate(rot);
    drawFighter(ctx, 0, 0, f, { scale, bob: Math.sin(now / 320 + i) * 2, facing: i % 2 ? -1 : 1 });
    ctx.restore();
    if (!lift) text(ctx, f.name || '', x, y + 46 * scale, Math.max(10, 13 * scale), '#fff', { weight: 800, font: '"Segoe UI", system-ui, sans-serif', maxW: 140 });
  }

  function boss(ctx, id, x, y, facing, now, swing = 0, alpha = 1) {
    const D = BOSS_DRAW[id];
    if (!D || !window.drawMonster) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath(); ctx.ellipse(x, y + 4, 60 * BOSS_K * D.scale, 16 * BOSS_K, 0, 0, TAU); ctx.fill();
    drawMonster(ctx, x, y - D.lift * BOSS_K, { kind: id }, { scale: D.scale * BOSS_K, facing, t: now, swing, alpha });
    ctx.restore();
  }

  // Trajet d'un boss pendant une élimination (fk de 0 à 1) : il arrive des coulisses, agit, puis repart
  function bossPath(id, fk, v) {
    const side = v.x < W / 2 ? -1 : 1; // côté par où il arrive (le plus proche de la victime)
    const off = { x: side < 0 ? -170 : W + 170, y: v.y };
    const near = { x: v.x + side * 105, y: v.y + 4 };
    let x; let y; let swing = 0; let alpha = 1;
    const kIn = ease(seg(fk, 0, 0.36));
    const kOut = ease(seg(fk, 0.64, 1));
    x = lerp(lerp(off.x, near.x, kIn), off.x, kOut);
    y = lerp(lerp(off.y, near.y, kIn), off.y, kOut) - (fk < 0.36 || fk > 0.64 ? Math.abs(Math.sin(fk * 40)) * 5 : 0);
    if (id === 'troll') {
      // Grokk saute et retombe de tout son poids sur sa victime
      const j = seg(fk, 0.4, 0.52);
      if (fk >= 0.4 && fk < 0.64) {
        const back = seg(fk, 0.56, 0.64);
        x = lerp(lerp(near.x, v.x, j), near.x, back);
        y = lerp(lerp(near.y, v.y + 6, j), near.y, back) - Math.sin(Math.PI * j) * 170;
      }
    } else if (id === 'ether') {
      // Ether traverse sa victime de part en part et ressort de l'autre côté
      const far = { x: side < 0 ? W + 170 : -170, y: v.y };
      x = fk < 0.36 ? lerp(off.x, near.x, kIn) : lerp(near.x, far.x, ease(seg(fk, 0.36, 1)));
      y = v.y - 10 + Math.sin(fk * 9) * 8;
      alpha = 0.85;
    }
    if (fk >= 0.42 && fk < 0.6 && id !== 'troll') swing = Math.sin(seg(fk, 0.42, 0.6) * Math.PI);
    return { x, y, swing, alpha, facing: x < v.x ? 1 : -1, side };
  }

  // Petite pierre tombale (avec la place) à l'endroit où le joueur a été éliminé
  function grave(ctx, v, place, a) {
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = a * 0.85;
    ctx.fillStyle = '#5a5470'; ctx.strokeStyle = '#2a2638'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(v.x - 13, v.y + 28); ctx.lineTo(v.x - 13, v.y + 4); ctx.arc(v.x, v.y + 4, 13, Math.PI, 0); ctx.lineTo(v.x + 13, v.y + 28); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.globalAlpha = a;
    text(ctx, `${place}ᵉ`, v.x, v.y + 14, 12, '#fff', { weight: 900 });
    ctx.restore();
  }

  // L'élimination d'un joueur par un boss : la victime et l'effet (fk de 0 à 1 ; après 1, il reste la tombe)
  function killScene(ctx, id, fk, v, f, scale, now, per, fxTop) {
    const DEATH = 0.52;
    const shiver = fk > 0.25 && fk < DEATH ? Math.sin(now / 30) * 2.5 : 0;
    const normal = (alpha = 1) => {
      ctx.save(); ctx.globalAlpha = alpha * 0.35; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(v.x, v.y + 30 * scale, 20 * scale, 7 * scale, 0, 0, TAU); ctx.fill(); ctx.restore();
      ctx.save(); ctx.globalAlpha = alpha; drawFighter(ctx, v.x + shiver, v.y, f, { scale }); ctx.restore();
    };
    // cercle de lumière sur la victime appelée devant
    if (fk > 0.05 && fk < 0.75) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const a = Math.min(seg(fk, 0.05, 0.25), 1 - seg(fk, 0.6, 0.75)); const g = ctx.createRadialGradient(v.x, v.y + 20, 5, v.x, v.y + 20, 120); g.addColorStop(0, `rgba(255,236,200,${0.3 * a})`); g.addColorStop(1, 'rgba(255,236,200,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(v.x, v.y + 20, 120, 60, 0, 0, TAU); ctx.fill(); ctx.restore(); }
    const side = v.x < W / 2 ? -1 : 1;
    switch (id) {
      case 'troll': { // écrasé : une crêpe et un nuage de poussière
        if (fk < DEATH) { normal(); break; }
        const k = seg(fk, DEATH, 1);
        ctx.save(); ctx.globalAlpha = 1 - k;
        ctx.translate(v.x, v.y + 26 * scale); ctx.scale(1.6, 0.18); drawFighter(ctx, 0, -20 * scale, f, { scale }); ctx.restore();
        ctx.save(); ctx.strokeStyle = `rgba(210,190,160,${0.7 * (1 - k)})`; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(v.x, v.y + 26, 40 + k * 90, 12 + k * 24, 0, 0, TAU); ctx.stroke(); ctx.restore();
        break;
      }
      case 'mimic': { // aspiré dans la gueule du coffre
        const k = seg(fk, 0.42, DEATH);
        if (k <= 0) { normal(); break; }
        if (k >= 1) { if (fk < 0.7) fxTop.push(() => text(ctx, 'CROC !', v.x + side * 105, v.y - 80, 26, '#ffd23f')); break; }
        const mx = v.x + side * 80; const my = v.y - 26;
        ctx.save(); ctx.translate(lerp(v.x, mx, k), lerp(v.y, my, k)); ctx.rotate(k * 7 * -side); ctx.scale(1 - k * 0.85, 1 - k * 0.85);
        drawFighter(ctx, 0, 0, f, { scale }); ctx.restore();
        break;
      }
      case 'dragon': { // un jet de flammes : il ne reste qu'un tas de cendres fumant
        const fire = seg(fk, 0.4, 0.6);
        if (fk < DEATH) normal(1 - seg(fk, 0.46, DEATH) * 0.6);
        else {
          const k = seg(fk, DEATH, 1);
          ctx.save(); ctx.fillStyle = `rgba(40,30,30,${1 - k * 0.6})`; ctx.beginPath(); ctx.ellipse(v.x, v.y + 26, 22, 9, 0, 0, TAU); ctx.fill(); ctx.restore();
          for (let i = 0; i < 5; i++) { ctx.save(); ctx.globalAlpha = (1 - k) * 0.5; ctx.fillStyle = '#777'; ctx.beginPath(); ctx.arc(v.x + Math.sin(i * 2 + now / 300) * 10, v.y + 10 - k * 80 - i * 14, 8 + i * 2, 0, TAU); ctx.fill(); ctx.restore(); }
        }
        if (fire > 0 && fire < 1) fxTop.push(() => {
          const bx = v.x + side * 80; const by = v.y - 30;
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 26; i++) {
            const q = (i / 26 + now / 400) % 1;
            const x = lerp(bx, v.x, q) + Math.sin(i * 3 + now / 50) * 12 * q;
            const y = lerp(by, v.y, q) + Math.cos(i * 5 + now / 60) * 14 * q;
            const r = 8 + q * 22;
            const g = ctx.createRadialGradient(x, y, 1, x, y, r);
            g.addColorStop(0, 'rgba(255,240,180,.9)'); g.addColorStop(0.5, 'rgba(255,120,30,.6)'); g.addColorStop(1, 'rgba(255,40,0,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
          }
          ctx.restore();
        });
        break;
      }
      case 'sorcier': { // un éclair… et une grenouille qui s'enfuit en sautillant
        if (fk < DEATH) normal();
        if (fk >= 0.46 && fk < 0.56) fxTop.push(() => {
          ctx.save(); ctx.strokeStyle = '#d8c8ff'; ctx.lineWidth = 5; ctx.shadowColor = '#a07bff'; ctx.shadowBlur = 24;
          ctx.beginPath(); let x = v.x + side * 90; let y = v.y - 120; ctx.moveTo(x, y);
          for (let i = 1; i <= 7; i++) { x = lerp(v.x + side * 90, v.x, i / 7) + (Math.random() - 0.5) * 26; y = lerp(v.y - 120, v.y, i / 7); ctx.lineTo(x, y); }
          ctx.stroke(); ctx.restore();
          ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(0, 0, W, H);
        });
        if (fk >= DEATH) {
          const k = seg(fk, DEATH, 1.05);
          ctx.save(); ctx.globalAlpha = 1 - seg(fk, DEATH, 0.7); ctx.fillStyle = '#c9b8ff';
          for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(v.x + Math.cos(i) * 18 * (1 + k), v.y - 5 + Math.sin(i) * 12, 14, 0, TAU); ctx.fill(); }
          ctx.restore();
          const fx = v.x - side * k * 260; const fy = v.y + 20 - Math.abs(Math.sin(k * 14)) * 30;
          ctx.save(); ctx.font = '30px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.globalAlpha = 1 - seg(fk, 0.95, 1.05);
          ctx.fillText('🐸', fx, fy); ctx.restore();
        }
        break;
      }
      case 'liche': { // pris dans un bloc de glace, qui vole en éclats
        const ice = seg(fk, 0.4, 0.5);
        if (fk < DEATH) {
          normal();
          if (ice > 0) { ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = '#a8e4ff'; ctx.strokeStyle = '#e8f8ff'; ctx.lineWidth = 3; const h = 80 * scale * ice; rr(ctx, v.x - 28 * scale, v.y + 30 * scale - h, 56 * scale, h, 6); ctx.fill(); ctx.stroke(); ctx.restore(); }
        } else {
          const k = seg(fk, DEATH, 0.95);
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            ctx.save(); ctx.translate(v.x + Math.cos(a) * k * 120, v.y + Math.sin(a) * k * 70 - Math.sin(Math.PI * k) * 40); ctx.rotate(a + k * 8);
            ctx.globalAlpha = 1 - k; ctx.fillStyle = '#bfefff'; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 4); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill(); ctx.restore();
          }
        }
        break;
      }
      case 'maexxna': { // un fil de soie, un cocon… emporté dans les coulisses
        const web = seg(fk, 0.38, 0.46);
        if (fk < 0.46) normal();
        if (web > 0 && fk < 0.6) fxTop.push(() => { ctx.save(); ctx.strokeStyle = 'rgba(240,240,240,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(v.x + side * 80, v.y - 20); ctx.lineTo(lerp(v.x + side * 80, v.x, web), lerp(v.y - 20, v.y - 10, web)); ctx.stroke(); ctx.restore(); });
        if (fk >= 0.46) {
          const p = bossPath('maexxna', Math.min(1, fk), v);
          const drag = seg(fk, 0.64, 1);
          const cx = lerp(v.x, p.x - side * 70, seg(drag, 0, 0.12)); // traîné derrière l'araignée
          const cy = v.y + 8 + seg(drag, 0, 0.12) * 14;
          const wrap = seg(fk, 0.46, 0.56);
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(seg(drag, 0, 0.12) * Math.PI / 2 * -side);
          ctx.fillStyle = '#ece8df'; ctx.strokeStyle = '#b8b2a4'; ctx.lineWidth = 2;
          ctx.globalAlpha = wrap;
          ctx.beginPath(); ctx.ellipse(0, 0, 18 * scale, 32 * scale, 0, 0, TAU); ctx.fill(); ctx.stroke();
          for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-17 * scale, i * 8 * scale); ctx.quadraticCurveTo(0, i * 8 * scale + 5, 17 * scale, i * 8 * scale); ctx.stroke(); }
          ctx.restore();
        }
        break;
      }
      case 'ether': { // son âme quitte son corps et s'envole
        if (fk < 0.5) { normal(); break; }
        const k = seg(fk, 0.5, 1.05);
        ctx.save(); ctx.globalAlpha = 0.6 * (1 - k);
        drawFighter(ctx, v.x + Math.sin(k * 10) * 16, v.y - k * 200, f, { scale });
        ctx.restore();
        break;
      }
      case 'lilith': { // un coup de griffe : il s'envole hors de la scène
        if (fk < 0.48) { normal(); break; }
        const k = seg(fk, 0.48, 1);
        if (k < 0.35) fxTop.push(() => { ctx.save(); ctx.strokeStyle = `rgba(255,60,90,${1 - k / 0.35})`; ctx.lineWidth = 5; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(v.x - 24, v.y - 40 + i * 14); ctx.lineTo(v.x + 24, v.y - 10 + i * 14); ctx.stroke(); } ctx.restore(); });
        ctx.save(); ctx.translate(v.x - side * k * 760, v.y - Math.sin(Math.PI * Math.min(1, k * 1.2)) * 300 - k * 120); ctx.rotate(-side * k * 12);
        drawFighter(ctx, 0, 0, f, { scale }); ctx.restore();
        break;
      }
      case 'daedra': { // une colonne de feu
        const col = seg(fk, 0.42, 0.62);
        if (fk < 0.5) normal();
        else { const k = seg(fk, 0.5, 1); ctx.save(); ctx.fillStyle = `rgba(30,10,10,${0.7 * (1 - k)})`; ctx.beginPath(); ctx.ellipse(v.x, v.y + 28, 30, 10, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        if (col > 0 && col < 1) fxTop.push(() => {
          const a = Math.sin(Math.PI * col);
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createLinearGradient(v.x, v.y + 30, v.x, v.y - 260);
          g.addColorStop(0, `rgba(255,220,120,${0.9 * a})`); g.addColorStop(0.4, `rgba(255,60,40,${0.7 * a})`); g.addColorStop(1, 'rgba(255,0,80,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.moveTo(v.x - 30, v.y + 30); ctx.quadraticCurveTo(v.x - 40 + Math.sin(now / 60) * 8, v.y - 120, v.x - 10, v.y - 260); ctx.lineTo(v.x + 10, v.y - 260); ctx.quadraticCurveTo(v.x + 40 + Math.cos(now / 70) * 8, v.y - 120, v.x + 30, v.y + 30); ctx.closePath(); ctx.fill();
          ctx.restore();
        });
        break;
      }
      default: if (fk < DEATH) normal();
    }
  }

  // Résultats en transparence (le classement final, les points et la récompense de chacun)
  function results(ctx, r, a, me) {
    const rows = r.ranking;
    const maxRows = 12;
    let shown = rows.slice(0, maxRows);
    const mine = me && rows.find((x) => x.key === me);
    if (mine && mine.place > maxRows) shown = rows.slice(0, maxRows - 1).concat([mine]);
    const rowH = Math.min(38, 420 / Math.max(1, shown.length));
    const h = 120 + shown.length * rowH;
    const x = W / 2 - 360; const y = Math.max(150, H / 2 - h / 2 + 40);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(14,6,28,.72)';
    rr(ctx, x, y, 720, h, 22); ctx.fill();
    ctx.strokeStyle = 'rgba(255,176,240,.7)'; ctx.lineWidth = 3; ctx.stroke();
    text(ctx, '🎊 CLASSEMENT DU TOURNOI 🎊', W / 2, y + 36, 26, '#ffd6f6', { glow: '#ff7ad9' });
    const cols = { place: x + 46, name: x + 90, pts: x + 360, wins: x + 440, gain: x + 696 };
    ctx.globalAlpha = a * 0.8;
    text(ctx, 'points', cols.pts, y + 74, 13, '#cfc6ff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif' });
    text(ctx, '🏆 jeux', cols.wins, y + 74, 13, '#cfc6ff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif' });
    text(ctx, 'récompense', cols.gain, y + 74, 13, '#cfc6ff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif', align: 'right' });
    shown.forEach((row, i) => {
      const yy = y + 104 + i * rowH;
      const k = clamp(a * 1.6 - i * 0.05, 0, 1);
      ctx.globalAlpha = k;
      if (row.key === me) { ctx.fillStyle = 'rgba(255,210,63,.18)'; rr(ctx, x + 14, yy - rowH / 2 + 2, 692, rowH - 4, 10); ctx.fill(); }
      const medal = ['🥇', '🥈', '🥉'][row.place - 1];
      const color = row.place === 1 ? '#ffd23f' : row.place <= 3 ? '#ffe9a8' : '#fff';
      text(ctx, medal || `${row.place}ᵉ`, cols.place, yy, medal ? 22 : 16, color, { weight: 900 });
      text(ctx, row.name, cols.name, yy, 18, color, { weight: 800, font: '"Segoe UI", system-ui, sans-serif', align: 'left', maxW: 220 });
      text(ctx, String(row.points), cols.pts, yy, 18, color, { weight: 900 });
      text(ctx, String(row.wins), cols.wins, yy, 16, '#fff', { weight: 800 });
      const rw = Rules.partyTourReward(row.place);
      text(ctx, `${rw.xp} XP · ${rw.gold} 🪙 · ${rw.chests} 🎁`, cols.gain, yy, 13, '#e6dcff', { weight: 700, font: '"Segoe UI", system-ui, sans-serif', align: 'right' });
    });
    ctx.restore();
  }

  // Musique de la cérémonie : roulement de tambour pendant les éliminations, Commendation Ceremony dès l'acclamation
  let track = null;
  function music(frame) {
    if (!window.Sound || !Sound.music) return;
    const C = frame && frame.mode === 'partytour' && frame.ptour && frame.ptour.ceremony;
    let want = null;
    if (C && (frame.phase === 'battle' || frame.phase === 'ended')) want = C.t < Rules.partyTourTimeline(C.n).cheer ? 'ptourDrum' : 'ptourCheer';
    if (want === track) return;
    const had = track;
    track = want;
    if (want) { Sound.music.stop(0.35); Sound.music.start(want === 'ptourCheer' ? 0.1 : 0.3, want); } else if (had) Sound.music.stop();
  }

  window.PartyTour = { board, ceremony, music, layout, get track() { return track; } };
})();

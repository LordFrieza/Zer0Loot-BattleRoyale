/*
 * Looteur-Party : dessin des mini-jeux (frame.party, simulé par server/party.js), dans le repère 1280 × 720 de l'arène.
 * Partagé par l'arène (vue d'ensemble pour OBS) et par la fiche du joueur (sa vue, avec son personnage mis en avant).
 *   const r = PartyDraw.create();  r.events(frame.events, { me });  r.draw(ctx, frame, { t, dt, me: 'u12', personal: true });
 * Décors : PartyDecor (party-decor.js, chargé avant). Sons : Sound.play('p…') (sound.js), si présent.
 * Utilise les globales : Rules, PartyDecor, drawFighter, drawMonster, Sound.
 */
(function () {
  const W = 1280;
  const H = 720;
  const P = Rules.PARTY;
  const F = P.field;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rr = (ctx, x, y, w, h, r) => PartyDecor.rr(ctx, x, y, w, h, r);

  // Texte contouré. Chaque texte est dessiné une fois dans une petite image en cache (définition ×2), puis recopié :
  // les pseudos de 50 joueurs réécrits 60 fois par seconde coûtaient très cher.
  const labels = new Map();
  function label(ctx, text, x, y, size = 14, color = '#fff', align = 'center') {
    const id = `${size}|${color}|${text}`;
    let c = labels.get(id);
    if (c) { labels.delete(id); labels.set(id, c); }
    else {
      const font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
      const K = 2;
      const pad = Math.max(2, size / 5) + 2;
      ctx.save(); ctx.font = font; const tw = ctx.measureText(text).width; ctx.restore();
      const w = Math.ceil(tw + pad * 2), h = Math.ceil(size * 1.5 + pad * 2);
      const cv = document.createElement('canvas');
      cv.width = w * K; cv.height = h * K;
      const g = cv.getContext('2d');
      g.scale(K, K);
      g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = Math.max(2, size / 5); g.strokeStyle = 'rgba(0,0,0,.75)';
      g.strokeText(text, w / 2, h / 2);
      g.fillStyle = color;
      g.fillText(text, w / 2, h / 2);
      c = { cv, w, h, tw };
      labels.set(id, c);
      if (labels.size > 300) labels.delete(labels.keys().next().value);
    }
    const cx = align === 'left' ? x + c.tw / 2 : align === 'right' ? x - c.tw / 2 : x;
    ctx.drawImage(c.cv, cx - c.w / 2, y - c.h / 2, c.w, c.h);
  }
  function emoji(ctx, e, x, y, size) {
    ctx.save();
    ctx.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e, x, y);
    ctx.restore();
  }

  // Sons : un même effet au plus toutes les 70 ms
  const lastSnd = {};
  function snd(name, gap = 70) {
    if (!window.Sound || !Sound.play) return;
    const now = performance.now();
    if (lastSnd[name] && now - lastSnd[name] < gap) return;
    lastSnd[name] = now;
    try { Sound.play(name); } catch (e) { /* son indisponible */ }
  }

  // ---------- Cadeaux et monstres du Tapis trieur ----------
  const GIFTS = [['#e8343a', '#ffd23f'], ['#3a9a4c', '#e8343a'], ['#3a7ae8', '#ffffff'], ['#b04ae8', '#ffd23f'], ['#ffb000', '#3a7ae8'], ['#ff7ad9', '#ffffff']];
  function drawGift(ctx, x, y, s, look, part, t) {
    const [box, rib] = GIFTS[look % GIFTS.length];
    const w = s; const h = s * 0.82;
    ctx.save();
    ctx.translate(x, y);
    // ce qui dépasse derrière le paquet
    if (part === 'queue') { ctx.strokeStyle = '#e8a0b0'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(w * 0.42, h * 0.3); ctx.bezierCurveTo(w * 0.75, h * 0.35, w * 0.7, h * 0.05 + Math.sin(t / 150) * 4, w * 0.92, h * 0.12); ctx.stroke(); }
    if (part === 'aile') {
      const fl = Math.sin(t / 90) * 0.25;
      ctx.save(); ctx.translate(w * 0.1, -h * 0.45); ctx.rotate(-0.5 + fl);
      ctx.fillStyle = '#3a2a4a'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.45, -h * 0.35); ctx.lineTo(w * 0.4, -h * 0.1); ctx.lineTo(w * 0.3, -h * 0.2); ctx.lineTo(w * 0.22, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // le paquet
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
    ctx.fillStyle = box; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(-w / 2, -h / 2, w, h * 0.12);
    ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fillRect(-w / 2, h * 0.3, w, h * 0.2);
    ctx.fillStyle = rib; ctx.fillRect(-s * 0.07, -h / 2, s * 0.14, h); ctx.fillRect(-w / 2, -s * 0.07, w, s * 0.14);
    // nœud
    ctx.beginPath(); ctx.ellipse(-s * 0.13, -h / 2 - s * 0.05, s * 0.14, s * 0.08, -0.5, 0, TAU); ctx.ellipse(s * 0.13, -h / 2 - s * 0.05, s * 0.14, s * 0.08, 0.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -h / 2, s * 0.06, 0, TAU); ctx.fill();
    // ce qui dépasse devant
    if (part === 'bras') {
      const wave = Math.sin(t / 120) * 0.3;
      ctx.save(); ctx.translate(-w / 2, h * 0.05); ctx.rotate(Math.PI + wave);
      ctx.fillStyle = '#6ac04a'; ctx.strokeStyle = '#2a5a1a'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(0, -s * 0.07, s * 0.36, s * 0.14, s * 0.06) : ctx.rect(0, -s * 0.07, s * 0.36, s * 0.14); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.38, 0, s * 0.1, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f0f0e0'; for (const a of [-0.6, 0, 0.6]) { ctx.beginPath(); ctx.moveTo(s * 0.45 + Math.cos(a) * s * 0.05, Math.sin(a) * s * 0.08); ctx.lineTo(s * 0.56 + Math.cos(a) * s * 0.06, Math.sin(a) * s * 0.12); ctx.lineTo(s * 0.46, Math.sin(a) * s * 0.05); ctx.fill(); }
      ctx.restore();
    }
    if (part === 'bave') {
      ctx.fillStyle = '#7ce84a';
      ctx.beginPath(); ctx.moveTo(-w * 0.3, h / 2); ctx.quadraticCurveTo(-w * 0.2, h / 2 + s * 0.18, -w * 0.1, h / 2); ctx.quadraticCurveTo(w * 0.05, h / 2 + s * 0.1, w * 0.2, h / 2); ctx.closePath(); ctx.fill();
      const dy = ((t / 400) % 1) * s * 0.4;
      ctx.beginPath(); ctx.arc(-w * 0.2, h / 2 + s * 0.16 + dy, s * 0.04, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(124,232,74,.5)'; ctx.fillRect(-w / 2, h * 0.2, w * 0.25, h * 0.3);
    }
    if (part === 'yeux') {
      ctx.fillStyle = '#1a0a0a'; ctx.beginPath(); ctx.ellipse(w * 0.22, h * 0.15, s * 0.16, s * 0.1, 0, 0, TAU); ctx.fill();
      if (Math.floor(t / 900) % 4 !== 0) { ctx.fillStyle = '#ffe14a'; ctx.beginPath(); ctx.arc(w * 0.16, h * 0.15, s * 0.035, 0, TAU); ctx.arc(w * 0.28, h * 0.15, s * 0.035, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
  function drawTriItem(ctx, kind, look, part, x, y, s, t) {
    if (kind === 'A' || part) { drawGift(ctx, x, y, s, look, part || null, t); return; }
    if (window.drawMonster) drawMonster(ctx, x, y + s * 0.32, { kind: look }, { scale: s / 40, facing: -1, t });
  }

  function create() {
    const disp = new Map(); // positions affichées (lissées)
    let fx = []; // effets passagers
    const st = { introSec: null, lit: null, tickAt: 0, tiles: null, falling: new Map(), hidden: false, stage: null };
    const R = {};

    // Événements du serveur : effets et sons (o.me : le joueur de cette vue, pour ses sons à lui)
    R.events = (list, o = {}) => {
      const me = o.me;
      for (const e of list || []) {
        switch (e.t) {
          case 'pOut':
            fx.push({ kind: 'poof', x: e.x, y: e.y, life: 0.8, why: e.why });
            snd(e.why === 'laser' ? 'pZap' : e.why === 'chute' ? 'pFall' : e.why === 'ring' ? 'pSplash' : e.why === 'rune' ? 'pRuneWrong' : 'pOut');
            break;
          case 'boom':
            fx.push({ kind: 'boom', x: e.x, y: e.y, life: 1.3, max: 1.3,
              bits: Array.from({ length: 16 }, (_, i) => ({ a: (i / 16) * TAU + Math.random() * 0.4, v: 160 + Math.random() * 220, s: 3 + Math.random() * 5 })) });
            fx.push({ kind: 'flash', life: 0.22 });
            fx.push({ kind: 'shake', life: 0.45 });
            snd('pBoom');
            break;
          case 'lastBomb': fx.push({ kind: 'banner', text: '💣 TEMPS ÉCOULÉ : DERNIÈRE BOMBE !', color: '#ff9a1f', life: 2.5 }); snd('pHorn', 200); break;
          case 'mobDie': fx.push({ kind: 'poof', x: e.x, y: e.y, life: 0.5, small: true }); snd('pPop', 50); break;
          case 'bump': fx.push({ kind: 'bump', x: e.x, y: e.y, life: 0.4 }); snd('pBump'); break;
          case 'dash': snd('pDash'); break;
          case 'swing': fx.push({ kind: 'swing', key: e.key, life: 0.28 }); if (!me || e.key === me) snd('pSwing', 40); break;
          case 'wallHit': fx.push({ kind: 'wall', y: e.y, life: 0.5 }); snd('pWallHit'); break;
          case 'horde': fx.push({ kind: 'banner', text: '⚠️ UNE HORDE ARRIVE !', color: '#ff6a5a', life: 2 }); snd('pHorn', 500); break;
          case 'triSort':
            fx.push({ kind: 'tri', key: e.key, ok: e.ok, bin: e.bin, item: [e.kind, e.look, e.part], pos: e.pos, life: 0.55, max: 0.55 });
            if (!me || e.key === me) snd(e.ok ? 'pSortOk' : 'pSortKo', me ? 0 : 90);
            break;
          case 'triMiss': if (e.key === me) snd('pMiss'); break;
          case 'crush': snd('pCrush'); fx.push({ kind: 'shake', life: 0.3 }); break;
          case 'cook':
            if (e.what === 'serve') { fx.push({ kind: 'serve', points: e.points, life: 1.4 }); snd('pBell'); } else if (e.what === 'grill') snd('pSizzle'); else if (e.what === 'take' || e.what === 'plate' || e.what === 'dish') { if (!me || e.key === me) snd('pGrab'); } else if (e.what === 'trash') snd('pTrash'); else if (e.what === 'late') snd('pLate');
            break;
          case 'tileFall': snd('pCrack', 120); break;
          case 'pass': snd('pPass'); fx.push({ kind: 'pass', from: e.from, to: e.to, life: 0.35 }); if (e.bonus) fx.push({ kind: 'bonus', key: e.to, text: `+${Math.round(e.bonus)} s`, life: 1.2 }); break;
          case 'beltFlip': snd('pFlip'); fx.push({ kind: 'banner', text: '🔄 LES TAPIS CHANGENT DE SENS !', color: '#ffb000', life: 2 }); break;
          case 'bomb': snd('pFuse'); break;
          case 'runeNew': snd('pHorn'); break;
          case 'runeCheck': if (me) snd(e.wrong.includes(me) ? 'pRuneWrong' : 'pRuneOk'); else snd(e.wrong.length ? 'pRuneWrong' : 'pRuneOk'); break;
          case 'fire': snd('pFire'); break;
          case 'fake': snd('pFake'); break;
          case 'bang': snd('pBang'); fx.push({ kind: 'bang', key: e.key, life: 1.6 }); break;
          case 'early': case 'wrongKey': if (!me || e.key === me) snd('pOops'); fx.push({ kind: 'oops', key: e.key, life: 1 }); break;
          case 'beam': snd('pWarn', 200); break;
          default:
        }
      }
    };

    R.draw = (ctx, frame, o = {}) => {
      const p = frame.party;
      if (!p) return;
      const t = o.t || performance.now();
      const dt = o.dt || 0.016;
      const G = P.games[p.game];
      const byKey = new Map((frame.fighters || []).map((f) => [f.key, f]));
      // positions lissées
      for (const f of frame.fighters || []) {
        const d = disp.get(f.key);
        if (!d) disp.set(f.key, { x: f.x, y: f.y, face: 1 });
        else {
          const k = Math.min(1, dt * 14);
          if (Math.abs(f.x - d.x) > 0.5) d.face = f.x > d.x ? 1 : -1;
          d.x += (f.x - d.x) * k; d.y += (f.y - d.y) * k;
          if (Math.hypot(f.x - d.x, f.y - d.y) > 200) { d.x = f.x; d.y = f.y; }
        }
      }
      // sons qui suivent l'état : compte à rebours, runes, mèche de la bombe, monstres cachés
      if (o.sound !== false) {
        const sec = p.intro > 0 ? Math.ceil(p.intro) : 0;
        if (st.introSec != null && sec !== st.introSec) { if (sec > 0 && sec <= 3) snd('pCount'); if (sec === 0) snd('pGo'); }
        st.introSec = sec;
        if (p.game === 'runes' && p.lit !== st.lit) { if (p.lit) snd(`pRune_${p.lit}`, 0); st.lit = p.lit; }
        if (p.game === 'patate' && p.holder && t - st.tickAt > 650 - p.heat * 520) { st.tickAt = t; snd('pTick', 0); }
        if (p.game === 'tri' && p.hidden && !st.hidden) { snd('pHidden'); fx.push({ kind: 'banner', text: '⚠️ DES MONSTRES SE CACHENT DANS LES PAQUETS !', color: '#ffd23f', life: 3 }); }
        if (p.game === 'tri') st.hidden = p.hidden;
      }
      ctx.save();
      const shake = fx.find((e) => e.kind === 'shake');
      if (shake) ctx.translate((Math.random() - 0.5) * 10 * shake.life * 3, (Math.random() - 0.5) * 10 * shake.life * 3);
      // Tapis trieur : la vue du joueur agrandit son tapis (vue d'ensemble au début et à la fin)
      let focus = 0;
      if (p.game === 'tri' && o.personal && o.me && p.belts.some((b) => b.key === o.me)) {
        const k = p.intro > 0 ? 0 : clamp(Math.min((p.t - 0.3) / 1.4, (p.left - 0.3) / 2.2), 0, 1);
        focus = k * k * (3 - 2 * k);
      }
      const draw = GAMES[p.game];
      PartyDecor.background(ctx, p.game);
      PartyDecor.under(ctx, p.game, t, p);
      const opts = { byKey, disp, me: o.me, G, frame, fx, focus, st, dt, t };
      draw.scene(ctx, p, t, opts);
      if (!draw.ownPlayers) drawPlayers(ctx, p, opts);
      if (draw.over) draw.over(ctx, p, t, opts);
      PartyDecor.over(ctx, p.game, t, p);
      drawFx(ctx, fx, opts, dt);
      fx = fx.filter((e) => e.life > 0);
      ctx.restore();
    };
    R.fx = () => fx;
    return R;
  }

  // ---------- Effets passagers ----------
  function drawFx(ctx, fx, o, dt) {
    for (const e of fx) {
      e.life -= dt;
      if (e.kind === 'poof') {
        ctx.save(); ctx.globalAlpha = clamp(e.life * 1.5, 0, 1);
        for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; const r = (1 - e.life) * (e.small ? 34 : 56); ctx.fillStyle = e.why === 'laser' ? '#ff3b5c' : e.why === 'ring' ? '#8ad8ff' : '#e8e0ff'; ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, (e.small ? 4 : 7) * e.life + 1, 0, TAU); ctx.fill(); }
        ctx.restore();
      } else if (e.kind === 'boom') {
        // grosse explosion : boule de feu, onde de choc, éclats, fumée qui monte, « BOUM ! »
        const k = clamp(1 - e.life / (e.max || 1.3), 0, 1); // 0 → 1
        ctx.save();
        // onde de choc
        ctx.globalAlpha = clamp(1 - k * 1.6, 0, 1);
        ctx.strokeStyle = '#fff2c0'; ctx.lineWidth = 10 * (1 - k) + 2;
        ctx.beginPath(); ctx.arc(e.x, e.y, 30 + k * 260, 0, TAU); ctx.stroke();
        // boule de feu
        const r = 30 + Math.min(1, k * 3) * 120;
        ctx.globalAlpha = clamp(1.2 - k * 1.3, 0, 1);
        const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.2, '#fff6a0'); g.addColorStop(0.5, '#ff8a10'); g.addColorStop(0.8, 'rgba(200,40,0,.65)'); g.addColorStop(1, 'rgba(60,20,0,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.fill();
        // fumée
        ctx.globalAlpha = clamp(0.7 - k * 0.5, 0, 1) * Math.min(1, k * 4);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU;
          ctx.fillStyle = i % 2 ? '#3a3440' : '#4d4652';
          ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * 50 * k, e.y - 70 * k + Math.sin(a) * 30 * k, 22 + 26 * k, 0, TAU); ctx.fill();
        }
        // éclats qui retombent
        ctx.globalAlpha = clamp(1.3 - k, 0, 1);
        for (const b of e.bits || []) {
          const tt = k * 1.1;
          const bx = e.x + Math.cos(b.a) * b.v * tt;
          const by = e.y + Math.sin(b.a) * b.v * tt * 0.7 + 260 * tt * tt;
          ctx.fillStyle = b.s > 5 ? '#ffb030' : '#2a2226';
          ctx.beginPath(); ctx.arc(bx, by, b.s * (1 - k * 0.5), 0, TAU); ctx.fill();
        }
        // « BOUM ! »
        if (k < 0.7) {
          ctx.globalAlpha = clamp(1 - k / 0.7, 0, 1);
          const sz = 34 + k * 40;
          ctx.font = `900 ${sz}px Orbitron, "Segoe UI", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 6; ctx.strokeStyle = '#3a0a00'; ctx.strokeText('BOUM !', e.x, e.y - 90 - k * 30);
          ctx.fillStyle = '#ffd23f'; ctx.fillText('BOUM !', e.x, e.y - 90 - k * 30);
        }
        ctx.restore();
      } else if (e.kind === 'flash') {
        ctx.save(); ctx.globalAlpha = clamp(e.life / 0.22, 0, 1) * 0.55; ctx.fillStyle = '#fff4d0'; ctx.fillRect(-40, -40, 1360, 800); ctx.restore();
      } else if (e.kind === 'bump') {
        ctx.save(); ctx.globalAlpha = clamp(e.life * 2.5, 0, 1); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(e.x, e.y, (1 - e.life) * 70 + 10, 0, TAU); ctx.stroke();
        emoji(ctx, '💥', e.x, e.y - 10, 26); ctx.restore();
      } else if (e.kind === 'swing') {
        // coup d'épée : un arc qui balaie DEVANT le joueur (du haut vers le bas, du côté où il regarde)
        const d = o.disp.get(e.key);
        if (!d) continue;
        const k = 1 - e.life / 0.28;
        const face = d.face || 1;
        const base = face > 0 ? 0 : Math.PI;
        const a0 = base - face * 1.2; const a1 = base - face * 1.2 + face * 2.4 * k;
        const R2 = P.games.chateau.reach * 0.85;
        ctx.save(); ctx.globalAlpha = clamp(e.life * 5, 0, 1);
        ctx.strokeStyle = 'rgba(255,246,192,.9)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(d.x, d.y - 4, R2, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(d.x, d.y - 4, R2, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(d.x + Math.cos(a1) * R2, d.y - 4 + Math.sin(a1) * R2, 5, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (e.kind === 'wall') {
        ctx.save(); ctx.globalAlpha = clamp(e.life * 2, 0, 1); ctx.fillStyle = 'rgba(255,60,60,.5)'; ctx.fillRect(0, e.y - 50, P.games.chateau.wall, 100); ctx.restore();
        emoji(ctx, '💢', P.games.chateau.wall - 10, e.y, 30);
      } else if (e.kind === 'serve') {
        label(ctx, `+${e.points}`, P.games.cuisine.layout.window.x, P.games.cuisine.layout.window.y - 130 - (1.4 - e.life) * 40, 34, '#7dff9a');
      } else if (e.kind === 'banner') {
        const a = clamp(Math.min(e.life, 3 - e.life) * 3, 0, 1);
        ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(10,6,30,.85)'; rr(ctx, 290, 96, 700, 50, 14); ctx.fill(); ctx.strokeStyle = e.color; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
        ctx.save(); ctx.globalAlpha = a; label(ctx, e.text, 640, 121, 22, e.color); ctx.restore();
      } else if (e.kind === 'bonus') {
        const d = o.disp.get(e.key);
        if (d) label(ctx, e.text, d.x + 26, d.y - 96 - (1.2 - e.life) * 30, 18, '#7dff9a');
      } else if (e.kind === 'pass') {
        const a = o.disp.get(e.from); const b = o.disp.get(e.to);
        if (a && b) { ctx.save(); ctx.globalAlpha = clamp(e.life * 3, 0, 1); ctx.strokeStyle = '#ffb000'; ctx.lineWidth = 4; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(a.x, a.y - 60); ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - 120, b.x, b.y - 60); ctx.stroke(); ctx.restore(); }
      }
    }
  }

  // ---------- Joueurs ----------
  function drawPlayers(ctx, p, o) {
    // les éliminés d'abord (au sol, sous les vivants)
    const list = [...p.players].sort((a, b) => (a.alive - b.alive) || (o.disp.get(a.key) || {}).y - (o.disp.get(b.key) || {}).y);
    for (const x of list) {
      const f = o.byKey.get(x.key);
      const d = o.disp.get(x.key);
      if (!f || !d) continue;
      if (p.game === 'boule' && x.key === p.ball) continue; // (la boule est dessinée à part)
      drawOne(ctx, f, d, x, o, p);
    }
  }
  // Joueur éliminé : corps grisé dessiné une seule fois (un filtre posé sur chaque trait, à chaque image, coûte très cher)
  function corpse(f, d) {
    if (!window.drawFighter) return null;
    const face = d.face || 1;
    if (d.corpse && d.corpse.face === face) return d.corpse;
    const K = 1.5, w = 130, h = 130, ox = 65, oy = 95; // (définition réduite : grisé, au sol)
    const raw = document.createElement('canvas');
    raw.width = Math.ceil(w * K); raw.height = Math.ceil(h * K);
    const rg = raw.getContext('2d');
    rg.scale(K, K);
    drawFighter(rg, ox, oy - 10, f, { scale: 0.8, facing: face });
    const cv = document.createElement('canvas');
    cv.width = raw.width; cv.height = raw.height;
    const g = cv.getContext('2d');
    g.filter = 'grayscale(1) brightness(0.75)';
    g.drawImage(raw, 0, 0);
    d.corpse = { cv, w, h, ox, oy, face };
    return d.corpse;
  }
  function drawOne(ctx, f, d, x, o, p) {
    const me = o.me && x.key === o.me;
    const t = o.t;
    // Éliminé : personnage gris couché au sol + pierre tombale (on ne le confond plus avec les vivants)
    if (!x.alive) {
      if (d.outT == null) d.outT = t;
      const k = Math.min(1, (t - d.outT) / 900);
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.translate(d.x, d.y + 10);
      ctx.rotate((Math.PI / 2) * k * (d.face || 1));
      const body = corpse(f, d);
      if (body) ctx.drawImage(body.cv, -body.ox, -body.oy, body.w, body.h);
      ctx.restore();
      if (window.drawTombstone) drawTombstone(ctx, d.x + 16 * (d.face || 1), d.y, k, t, 0.9);
      label(ctx, `☠ ${f.name}`, d.x, d.y - 34, 11, '#8f8f9f');
      return;
    }
    d.outT = null;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 18, 16, 6, 0, 0, TAU); ctx.fill();
    if (me && x.alive) {
      ctx.strokeStyle = '#29e7ff'; ctx.lineWidth = 3; ctx.shadowColor = '#29e7ff'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.ellipse(d.x, d.y + 18, 22, 9, 0, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    if (p.game === 'patate' && p.holder === x.key && x.alive) {
      ctx.fillStyle = `rgba(255,${120 - p.heat * 100},40,${0.25 + 0.2 * Math.sin(t / (120 - p.heat * 80))})`;
      ctx.beginPath(); ctx.ellipse(d.x, d.y + 18, 30, 12, 0, 0, TAU); ctx.fill();
    }
    const bob = x.alive ? Math.abs(Math.sin(t / 110 + d.x * 0.05)) * -2 : 0;
    const swingFx = p.game === 'chateau' && o.fx.find((e) => e.kind === 'swing' && e.key === x.key);
    const swing = swingFx ? Math.sin((1 - swingFx.life / 0.28) * Math.PI) : 0;
    if (window.drawFighter) drawFighter(ctx, d.x, d.y + bob, f, { scale: 0.95, facing: d.face || 1, swing });
    if (p.game === 'duel') cowboyHat(ctx, d.x, d.y + bob - 25, x.key, o);
    ctx.restore();
    label(ctx, me ? '▼ TOI' : f.name, d.x, d.y - 48, me ? 14 : 12, me ? '#29e7ff' : x.alive ? '#fff' : '#999');
    if (p.hold && p.hold[x.key]) {
      const h = p.hold[x.key];
      const C = P.games.cuisine;
      const icon = h.startsWith('plat:') ? C.recipes[h.slice(5)].icon : C.ingredients[h];
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(d.x + 18, d.y - 22, 15, 0, TAU); ctx.fill(); ctx.restore();
      emoji(ctx, icon, d.x + 18, d.y - 22, 22);
    }
    if (p.game === 'patate' && p.holder === x.key && x.alive) drawBomb(ctx, d.x, d.y - 74, p.heat, t);
    if (p.game === 'runes' && p.lives) {
      const n = p.lives[x.key] || 0;
      label(ctx, '❤'.repeat(Math.max(0, n)) + '·'.repeat(Math.max(0, P.games.runes.lives - n)), d.x, d.y - 62, 12, '#ff5a7a');
    }
    if (p.game === 'sumo' && p.cd && p.cd[x.key] > 0 && x.alive) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(d.x, d.y + 18, 26, -Math.PI / 2, -Math.PI / 2 + (1 - p.cd[x.key] / P.games.sumo.dashCd) * TAU); ctx.stroke(); ctx.restore();
    }
  }
  function drawBomb(ctx, x, y, heat, t) {
    const sh = heat > 0.6 ? (Math.random() - 0.5) * 7 * heat : 0;
    ctx.save(); ctx.translate(x + sh, y);
    const g = ctx.createRadialGradient(-5, -5, 2, 0, 0, 16);
    g.addColorStop(0, heat > 0.75 && Math.floor(t / 90) % 2 ? '#ff6a4a' : '#5a5a6a'); g.addColorStop(1, '#141418');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8a8a96'; ctx.fillRect(-5, -19, 10, 6);
    ctx.strokeStyle = '#c8a050'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, -19); ctx.quadraticCurveTo(8, -28, 4 + Math.sin(t / 80) * 2, -34 + heat * 10); ctx.stroke();
    ctx.fillStyle = Math.floor(t / 60) % 2 ? '#fff' : '#ffd23f';
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(4 + Math.cos(i * 1.3 + t / 50) * 6, -34 + heat * 10 + Math.sin(i * 1.3 + t / 50) * 6, 1.6, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  // Chapeau de cowboy (il s'envole quand on perd la manche)
  function cowboyHat(ctx, x, y, key, o) {
    const lost = o.fx.find((e) => e.kind === 'bang' && e.key !== key && e.life > 0.2);
    let dy = 0; let rot = 0;
    if (lost) { const k = 1 - (lost.life - 0.2) / 1.4; dy = -Math.sin(k * Math.PI) * 50; rot = k * 6; }
    ctx.save(); ctx.translate(x, y + dy); ctx.rotate(rot);
    ctx.fillStyle = '#7a4a22'; ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 4.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-10, -13, -3, -12); ctx.lineTo(0, -9); ctx.lineTo(3, -12); ctx.quadraticCurveTo(10, -13, 9, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c8302a'; ctx.fillRect(-9, -4, 18, 3);
    ctx.restore();
  }

  function triLane(p, i) {
    const n = p.belts.length;
    const h = Math.min(96, (F.y1 - F.y0 - 10) / n);
    const top = F.y0 + (F.y1 - F.y0 - h * n) / 2;
    return { x0: 260, x1: 1040, y: top + i * h, h };
  }
  // Bacs du tri : la hotte (cadeaux) et la cage (monstres)
  function drawSack(ctx, x, y, s, flash, t) {
    ctx.save(); ctx.translate(x, y);
    if (flash && !flash.ok) ctx.translate(Math.sin(t / 20) * 3, 0);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(3, s * 0.45, s * 0.5, s * 0.15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = flash ? (flash.ok ? '#3ddc5a' : '#ff3b3b') : '#c8302a';
    ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.2); ctx.quadraticCurveTo(-s * 0.55, s * 0.45, 0, s * 0.48); ctx.quadraticCurveTo(s * 0.55, s * 0.45, s * 0.4, -s * 0.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.ellipse(-s * 0.15, s * 0.1, s * 0.1, s * 0.22, 0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a1010'; ctx.beginPath(); ctx.ellipse(0, -s * 0.2, s * 0.4, s * 0.12, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = Math.max(2, s * 0.06); ctx.beginPath(); ctx.ellipse(0, -s * 0.13, s * 0.42, s * 0.1, 0, 0.2, Math.PI - 0.2); ctx.stroke();
    // petits paquets qui dépassent
    for (const [dx, c] of [[-0.18, '#3a7ae8'], [0.15, '#3a9a4c']]) { ctx.fillStyle = c; ctx.fillRect(dx * s - s * 0.1, -s * 0.36, s * 0.2, s * 0.17); ctx.fillStyle = '#ffd23f'; ctx.fillRect(dx * s - s * 0.02, -s * 0.36, s * 0.04, s * 0.17); }
    ctx.restore();
  }
  function drawCage(ctx, x, y, s, flash, t) {
    ctx.save(); ctx.translate(x, y);
    if (flash && !flash.ok) ctx.translate(Math.sin(t / 20) * 3, 0);
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(3, s * 0.45, s * 0.5, s * 0.15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(30,20,40,.85)'; rr(ctx, -s * 0.42, -s * 0.36, s * 0.84, s * 0.8, s * 0.12); ctx.fill();
    // yeux qui brillent dans la cage
    if (Math.floor(t / 1100) % 3 !== 2) { ctx.fillStyle = '#ff4a4a'; ctx.beginPath(); ctx.arc(-s * 0.1, s * 0.05, s * 0.035, 0, TAU); ctx.arc(s * 0.05, s * 0.05, s * 0.035, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = flash ? (flash.ok ? '#3ddc5a' : '#ff3b3b') : '#9aa0b0'; ctx.lineWidth = Math.max(2, s * 0.06);
    for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(k * s * 0.12, -s * 0.36); ctx.lineTo(k * s * 0.12, s * 0.44); ctx.stroke(); }
    ctx.lineWidth = Math.max(3, s * 0.09); rr(ctx, -s * 0.42, -s * 0.36, s * 0.84, s * 0.8, s * 0.12); ctx.stroke();
    ctx.fillStyle = '#e8b818'; rr(ctx, -s * 0.08, s * 0.02, s * 0.16, s * 0.14, 3); ctx.fill();
    ctx.restore();
  }

  // Grosse touche à presser (Dégaine !)
  const DUEL_KEY = { haut: ['↑', 'Z'], bas: ['↓', 'S'], gauche: ['←', 'Q'], droite: ['→', 'D'], tir: ['🎯', 'ESPACE'] };
  function keyCap(ctx, x, y, s, key, t) {
    const [ic, txt] = DUEL_KEY[key];
    const pop = 1 + Math.sin(t / 60) * 0.04;
    ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; rr(ctx, -s / 2 + 6, -s / 2 + 8, s, s, s * 0.18); ctx.fill();
    ctx.fillStyle = '#fff6e0'; rr(ctx, -s / 2, -s / 2, s, s, s * 0.18); ctx.fill();
    ctx.strokeStyle = '#c8302a'; ctx.lineWidth = 6; ctx.stroke();
    ctx.restore();
    label(ctx, ic, x, y - s * 0.08, s * 0.5, '#c8302a');
    label(ctx, txt, x, y + s * 0.32, s * 0.15, '#5a2a0a');
  }

  // ---------- Objets de chaque jeu ----------
  const GAMES = {
    lasers: {
      scene(ctx, p, t) {
        const beam = (x1, y1, x2, y2, warn) => {
          if (Math.hypot(x2 - x1, y2 - y1) < 2) return;
          ctx.save();
          if (warn) { ctx.setLineDash([14, 10]); ctx.lineDashOffset = -t / 20; ctx.strokeStyle = `rgba(255,80,100,${0.45 + 0.4 * Math.sin(t / 60)})`; ctx.lineWidth = 3; } else {
            ctx.shadowColor = '#ff2a4a'; ctx.shadowBlur = 22; ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 12 + Math.sin(t / 30) * 2;
          }
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          if (!warn) { ctx.shadowBlur = 0; ctx.strokeStyle = '#fff0f3'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
          ctx.restore();
        };
        const post = (x, y, warn) => {
          ctx.save(); ctx.fillStyle = '#2a2a3e'; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
          ctx.fillStyle = warn ? '#ffd23f' : '#ff3b5c'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 12; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); ctx.restore();
        };
        for (const [axis, pos0, warn, g0, g1] of p.beams) {
          const pos = clamp(pos0, axis === 'v' ? F.x0 : F.y0, axis === 'v' ? F.x1 : F.y1);
          if (warn && (pos0 < (axis === 'v' ? F.x0 : F.y0) || pos0 > (axis === 'v' ? F.x1 : F.y1))) {
            // annonce : flèche sur le bord, ouverture déjà marquée
            const x = axis === 'v' ? pos : (g0 + g1) / 2; const y = axis === 'v' ? (g0 + g1) / 2 : pos;
            label(ctx, axis === 'v' ? (pos0 < F.x0 ? '⇨' : '⇦') : (pos0 < F.y0 ? '⇩' : '⇧'), x, y, 34, '#ff5a7a');
          }
          if (axis === 'v') { beam(pos, F.y0, pos, g0, warn); beam(pos, g1, pos, F.y1, warn); post(pos, g0, warn); post(pos, g1, warn); } else { beam(F.x0, pos, g0, pos, warn); beam(g1, pos, F.x1, pos, warn); post(g0, pos, warn); post(g1, pos, warn); }
          // zone sûre entre les bornes
          ctx.save(); ctx.fillStyle = 'rgba(80,255,140,.12)';
          if (axis === 'v') ctx.fillRect(pos - 18, g0, 36, g1 - g0); else ctx.fillRect(g0, pos - 18, g1 - g0, 36);
          ctx.restore();
        }
        if (p.rot) {
          const L = p.rot.len;
          const c = Math.cos(p.rot.a) * L; const s = Math.sin(p.rot.a) * L;
          beam(640 - c, 395 - s, 640 + c, 395 + s, p.rot.warn);
          ctx.save(); ctx.translate(640, 395); ctx.rotate(p.rot.a);
          ctx.fillStyle = '#2a2a3e'; rr(ctx, -26, -26, 52, 52, 10); ctx.fill();
          ctx.fillStyle = '#ff3b5c'; ctx.shadowColor = '#ff3b5c'; ctx.shadowBlur = 24; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
          ctx.restore();
          ctx.save(); ctx.strokeStyle = 'rgba(255,60,90,.18)'; ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(640, 395, L, 0, TAU); ctx.stroke(); ctx.restore();
        }
      },
    },

    tri: {
      ownPlayers: true,
      scene(ctx, p, t, o) {
        const G = P.games.tri;
        const lanes = [];
        p.belts.forEach((b, i) => {
          const me = o.me === b.key;
          const e = o.focus || 0;
          let L = triLane(p, i);
          if (me && e > 0) { const Z = { x0: 300, x1: 930, y: 230, h: 280 }; L = { x0: L.x0 + (Z.x0 - L.x0) * e, x1: L.x1 + (Z.x1 - L.x1) * e, y: L.y + (Z.y - L.y) * e, h: L.h + (Z.h - L.h) * e }; }
          lanes.push({ b, L, me });
          if (!me && e >= 0.99) return;
          ctx.save();
          if (!me) ctx.globalAlpha = 1 - e;
          const mid = L.y + L.h / 2;
          const bh = Math.max(18, L.h * 0.56);
          const zx = L.x0 + (L.x1 - L.x0) * G.zone;
          // châssis et tapis qui défile
          ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, L.x0 + 4, mid - bh / 2 + 6, L.x1 - L.x0, bh, 8); ctx.fill();
          ctx.fillStyle = '#7a7a8a'; rr(ctx, L.x0 - 6, mid - bh / 2 - 5, L.x1 - L.x0 + 12, bh + 10, 10); ctx.fill();
          ctx.save();
          rr(ctx, L.x0, mid - bh / 2, L.x1 - L.x0, bh, 6); ctx.clip();
          ctx.fillStyle = me ? '#34344a' : '#2a2a38'; ctx.fillRect(L.x0, mid - bh / 2, L.x1 - L.x0, bh);
          const off = ((t / 1000) * p.speed * (L.x1 - L.x0)) % 30;
          ctx.fillStyle = 'rgba(255,255,255,.07)';
          for (let x = L.x0 - 30 + off; x < L.x1; x += 30) ctx.fillRect(x, mid - bh / 2, 12, bh);
          // zone de tri
          ctx.fillStyle = 'rgba(255,210,63,.14)'; ctx.fillRect(zx, mid - bh / 2, L.x1 - zx, bh);
          ctx.restore();
          ctx.fillStyle = '#ffd23f'; for (let y = mid - bh / 2; y < mid + bh / 2; y += 8) ctx.fillRect(zx - 1, y, 3, 4);
          // rouleaux
          ctx.fillStyle = '#b8b8c8'; for (let x = L.x0; x <= L.x1; x += (L.x1 - L.x0) / 12) { ctx.beginPath(); ctx.arc(x, mid + bh / 2 + 3, Math.max(2, bh * 0.07), 0, TAU); ctx.fill(); }
          // bacs : hotte et cage
          const bs = Math.min(bh * 1.25, 120);
          const fA = o.fx.find((x) => x.kind === 'tri' && x.key === b.key && x.bin === 'A' && x.life < 0.2);
          const fB = o.fx.find((x) => x.kind === 'tri' && x.key === b.key && x.bin === 'B' && x.life < 0.2);
          drawSack(ctx, L.x1 + 22 + bs * 0.45, mid, bs, fA, t);
          drawCage(ctx, L.x1 + 34 + bs * 1.4, mid, bs, fB, t);
          if (L.h > 60) { label(ctx, '← Q', L.x1 + 22 + bs * 0.45, mid - bs * 0.6, Math.max(10, bs * 0.15), '#ffd23f'); label(ctx, 'D →', L.x1 + 34 + bs * 1.4, mid - bs * 0.6, Math.max(10, bs * 0.15), '#9ff6ff'); }
          // objets
          const s = Math.max(14, bh * 0.82);
          for (const [, kind, look, pos, part] of b.items) drawTriItem(ctx, kind, look, part, L.x0 + pos * (L.x1 - L.x0), mid, s, t);
          // joueur, score
          const f = o.byKey.get(b.key);
          if (f && window.drawFighter && L.h >= 30) drawFighter(ctx, L.x0 - 55, mid + 4, f, { scale: Math.min(1.6, L.h / 70), facing: 1 });
          label(ctx, f ? f.name : '', L.x0 - 100, mid - Math.min(16, L.h / 4), Math.max(9, Math.min(18, L.h / 4)), me ? '#29e7ff' : '#fff', 'right');
          label(ctx, `${b.score} pts${b.combo >= 5 ? ` · série ×${b.combo}` : ''}`, L.x0 - 100, mid + Math.min(16, L.h / 4), Math.max(9, Math.min(16, L.h / 4.5)), '#ffd23f', 'right');
          ctx.restore();
        });
        // objets qui volent vers les bacs
        for (const e of o.fx) {
          if (e.kind !== 'tri') continue;
          const ln = lanes.find((x) => x.b.key === e.key);
          if (!ln || (!ln.me && (o.focus || 0) >= 0.99)) continue;
          const L = ln.L; const mid = L.y + L.h / 2; const bh = Math.max(18, L.h * 0.56); const bs = Math.min(bh * 1.25, 120);
          const k = 1 - e.life / e.max;
          const x0 = L.x0 + (e.pos || 0.6) * (L.x1 - L.x0);
          const x1 = e.bin === 'A' ? L.x1 + 22 + bs * 0.45 : L.x1 + 34 + bs * 1.4;
          const x = x0 + (x1 - x0) * k; const y = mid - Math.sin(k * Math.PI) * (bh * 1.2) + k * bs * 0.1;
          ctx.save(); ctx.translate(x, y); ctx.rotate(k * (e.bin === 'A' ? -4 : 4)); ctx.scale(1 - k * 0.45, 1 - k * 0.45);
          drawTriItem(ctx, e.item[0], e.item[1], e.item[2], 0, 0, Math.max(14, bh * 0.82), t);
          ctx.restore();
          if (k > 0.75) label(ctx, e.ok ? '✔' : '✘', x1, mid - bs * 0.15, Math.max(16, bs * 0.4), e.ok ? '#3ddc5a' : '#ff3b3b');
        }
        if ((o.focus || 0) > 0.5) {
          label(ctx, '← Q : 🎁 les cadeaux dans la hotte        D : 👾 les monstres dans la cage →', 640, 580, 22, '#fff');
          if (p.hidden) label(ctx, '⚠️ Attention aux bras, queues, ailes et yeux qui dépassent des paquets !', 640, 616, 17, '#ffd23f');
          const rank = [...p.belts].sort((a, c) => c.score - a.score).findIndex((b) => b.key === o.me) + 1;
          if (rank) label(ctx, `Ta place : ${rank} / ${p.belts.length}`, 640, 652, 18, '#9ff6ff');
        }
      },
    },

    boule: {
      scene() {},
      over(ctx, p, t, o) {
        const d = o.disp.get(p.ball);
        const f = o.byKey.get(p.ball);
        if (!d) return;
        const r = p.r;
        const sp = Math.hypot(p.vx, p.vy);
        // traînée de poussière
        if (sp > 60) for (let i = 1; i <= 6; i++) { ctx.fillStyle = `rgba(200,170,120,${0.3 - i * 0.04})`; ctx.beginPath(); ctx.arc(d.x - (p.vx / sp) * i * 14, d.y + r * 0.6 - (p.vy / sp) * i * 14, r * 0.35 + i * 3, 0, TAU); ctx.fill(); }
        const spin = (t / 1000) * (p.vx / 25 + p.vy / 50);
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(d.x, d.y + r * 0.85, r * 1.05, r * 0.35, 0, 0, TAU); ctx.fill();
        ctx.translate(d.x, d.y); ctx.rotate(spin);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU;
          const g = ctx.createLinearGradient(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4);
          g.addColorStop(0, '#9a9aaa'); g.addColorStop(1, '#f2f2ff');
          ctx.fillStyle = g; ctx.strokeStyle = '#3a3448'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(Math.cos(a - 0.14) * r * 0.9, Math.sin(a - 0.14) * r * 0.9); ctx.lineTo(Math.cos(a) * r * 1.42, Math.sin(a) * r * 1.42); ctx.lineTo(Math.cos(a + 0.14) * r * 0.9, Math.sin(a + 0.14) * r * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 4, 0, 0, r);
        g.addColorStop(0, '#b0a4d8'); g.addColorStop(0.6, '#5a4a8a'); g.addColorStop(1, '#2a2048');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#1a1030'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0.4, 1.6); ctx.stroke();
        ctx.rotate(-spin);
        // visage du pilote (il regarde où il roule)
        const lx = sp > 5 ? (p.vx / sp) * 4 : 0; const ly = sp > 5 ? (p.vy / sp) * 3 : 0;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-14, -8, 9, 10, 0, 0, TAU); ctx.ellipse(14, -8, 9, 10, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1a0e2a'; ctx.beginPath(); ctx.arc(-14 + lx, -6 + ly, 4.5, 0, TAU); ctx.arc(14 + lx, -6 + ly, 4.5, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#1a0e2a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-22, -22); ctx.lineTo(-7, -16); ctx.moveTo(22, -22); ctx.lineTo(7, -16); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 10, 12, 0.15, Math.PI - 0.15); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillRect(-6, 18, 4, 5); ctx.fillRect(2, 18, 4, 5);
        ctx.restore();
        label(ctx, `🦔 ${o.me === p.ball ? 'TOI' : f ? f.name : ''} · ${p.crush} écrasé${p.crush > 1 ? 's' : ''}`, d.x, d.y - r * 1.45 - 12, 14, o.me === p.ball ? '#29e7ff' : '#e9dcff');
      },
    },

    cuisine: {
      scene(ctx, p, t) {
        const G = P.games.cuisine;
        const L = G.layout;
        L.grills.forEach((g, i) => {
          const s = p.grills[i];
          if (!s) return;
          const icon = s.burn >= 1 ? G.ingredients.charbon : s.p >= 1 ? G.ingredients.viande_cuite : G.ingredients.viande;
          emoji(ctx, icon, g.x, g.y - 8, 40);
          ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.beginPath(); ctx.arc(g.x, g.y - 8, 44, 0, TAU); ctx.stroke();
          ctx.strokeStyle = s.p < 1 ? '#ffb000' : s.burn > 0.6 ? '#ff2a2a' : '#3ddc5a';
          ctx.beginPath(); ctx.arc(g.x, g.y - 8, 44, -Math.PI / 2, -Math.PI / 2 + (s.p < 1 ? s.p : 1 - s.burn) * TAU); ctx.stroke(); ctx.restore();
          if (s.p >= 1 && s.burn < 1) label(ctx, s.burn > 0.6 ? 'ÇA BRÛLE !' : 'CUIT !', g.x, g.y - 62, 13, s.burn > 0.6 ? '#ff5a3a' : '#7dff9a');
          // fumée
          for (let k = 0; k < 4; k++) { ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = s.burn >= 1 ? '#333' : '#fff'; const y = g.y - 30 - ((t / 14 + k * 22) % 50); ctx.beginPath(); ctx.arc(g.x - 18 + k * 12 + Math.sin(y / 9) * 4, y, 6 + ((t / 14 + k * 22) % 50) / 10, 0, TAU); ctx.fill(); ctx.restore(); }
        });
        L.plates.forEach((pl, i) => {
          const items = p.plates[i];
          items.forEach((it, k) => emoji(ctx, G.ingredients[it], pl.x - (items.length - 1) * 17 + k * 34, pl.y - 2, 28));
          const ok = Object.values(G.recipes).find((r) => [...r.items].sort().join() === [...items].sort().join());
          if (ok) label(ctx, `${ok.icon} PRÊT !`, pl.x, pl.y + 34, 13, '#3ddc5a');
        });
        // tickets de commande accrochés au rail
        ctx.save(); ctx.strokeStyle = '#8a8a96'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(340, 10); ctx.lineTo(960, 10); ctx.stroke(); ctx.restore();
        p.orders.forEach((od, i) => {
          const R0 = G.recipes[od.recipe];
          const x = 420 + i * 135; const y = 50;
          const sway = Math.sin(t / 600 + i) * 0.03;
          ctx.save(); ctx.translate(x, 10); ctx.rotate(sway);
          ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(-58, 6, 120, 74);
          ctx.fillStyle = '#fffbea'; ctx.fillRect(-60, 2, 120, 74);
          ctx.fillStyle = '#c8302a'; ctx.fillRect(-60, 2, 120, 5);
          ctx.fillStyle = '#8a8a96'; ctx.fillRect(-8, -4, 16, 10);
          ctx.restore();
          emoji(ctx, R0.icon, x - 34, y - 6, 28);
          R0.items.forEach((it, k) => emoji(ctx, G.ingredients[it], x - 2 + k * 22, y - 6, 17));
          const k = clamp(od.left / G.orderLife, 0, 1);
          ctx.save(); ctx.fillStyle = '#ddd'; ctx.fillRect(x - 50, y + 18, 100, 7); ctx.fillStyle = k > 0.5 ? '#3ddc5a' : k > 0.25 ? '#ffb000' : '#ff3b3b'; ctx.fillRect(x - 50, y + 18, 100 * k, 7); ctx.restore();
          if (k < 0.25 && Math.floor(t / 250) % 2) label(ctx, '⏰', x + 46, y - 22, 16);
        });
      },
    },

    sol: {
      scene(ctx, p, t, o) {
        const G = P.games.sol;
        const st = o.st;
        // dalles qui viennent de tomber : elles sombrent
        if (st.tiles && st.tiles.length === p.tiles.length) for (let i = 0; i < p.tiles.length; i++) if (p.tiles[i] === 'x' && st.tiles[i] !== 'x') st.falling.set(i, t);
        st.tiles = p.tiles;
        for (let i = 0; i < p.tiles.length; i++) {
          const c = i % G.cols; const r = Math.floor(i / G.cols);
          const x = G.x0 + c * G.tile; const y = G.y0 + r * G.tile;
          const s = p.tiles[i];
          if (s === 'x') {
            const ft = st.falling.get(i);
            if (ft != null && t - ft < 700) {
              const k = (t - ft) / 700;
              ctx.save(); ctx.globalAlpha = 1 - k; ctx.translate(x + G.tile / 2, y + G.tile / 2 + k * 10); ctx.scale(1 - k * 0.5, 1 - k * 0.5);
              ctx.fillStyle = '#7ab8d8'; rr(ctx, -G.tile / 2 + 3, -G.tile / 2 + 3, G.tile - 6, G.tile - 6, 8); ctx.fill(); ctx.restore();
              ctx.save(); ctx.strokeStyle = `rgba(255,255,255,${0.7 - k * 0.7})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + G.tile / 2, y + G.tile / 2, 10 + k * 34, 0, TAU); ctx.stroke(); ctx.restore();
            }
            continue;
          }
          const wear = s === 'w' ? 10 : Number(s);
          const blink = s === 'w' && Math.floor(t / 110) % 2;
          const sh = s === 'w' ? Math.sin(t / 25 + i) * 1.5 : 0;
          ctx.save(); ctx.translate(sh, 0);
          // épaisseur
          ctx.fillStyle = blink ? '#a83a3a' : '#3a7aa8'; rr(ctx, x + 3, y + 8, G.tile - 6, G.tile - 6, 9); ctx.fill();
          // dessus
          const gr = ctx.createLinearGradient(x, y, x + G.tile, y + G.tile);
          gr.addColorStop(0, blink ? '#ffb0b0' : `hsl(195, ${80 - wear * 4}%, ${88 - wear * 3.5}%)`);
          gr.addColorStop(1, blink ? '#ff6a6a' : `hsl(200, ${70 - wear * 4}%, ${70 - wear * 3.5}%)`);
          ctx.fillStyle = gr; rr(ctx, x + 3, y + 2, G.tile - 6, G.tile - 8, 9); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x + 10, y + 7, G.tile - 34, 4);
          ctx.fillStyle = 'rgba(255,255,255,.8)'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + 12 + ((i * 17 + k * 23) % (G.tile - 24)), y + 14 + ((i * 29 + k * 31) % (G.tile - 30)), 2, 0, TAU); ctx.fill(); }
          if (wear >= 2) {
            ctx.strokeStyle = blink ? '#5a0a0a' : 'rgba(20,50,90,.75)'; ctx.lineWidth = 1.5 + wear / 5;
            const cx = x + G.tile / 2 + ((i * 7) % 9) - 4; const cy = y + G.tile / 2 - 3;
            const arms = Math.min(6, 1 + Math.floor(wear / 2));
            ctx.beginPath();
            for (let a = 0; a < arms; a++) { const ang = a * 1.7 + i; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * (G.tile * 0.2), cy + Math.sin(ang) * (G.tile * 0.2)); ctx.lineTo(cx + Math.cos(ang + 0.3) * (G.tile * 0.42), cy + Math.sin(ang + 0.3) * (G.tile * 0.36)); }
            ctx.stroke();
          }
          ctx.restore();
        }
      },
    },

    patate: {
      scene() {},
      over(ctx, p, t) {
        // avertissement juste avant que les tapis ne changent de sens
        if (p.flipIn != null && p.flipIn <= 2 && Math.floor(t / 200) % 2) {
          for (const b of P.games.patate.layout.belts) label(ctx, '🔄', b.x + b.w / 2, b.y + b.h / 2, 24, '#ffb000');
        }
      },
    },

    runes: {
      scene(ctx, p, t) {
        const G = P.games.runes;
        const want = p.stage === 'check' && p.check ? p.check.rune : null;
        const GLYPH = { feu: '🔥', eau: '💧', terre: '🌿', foudre: '⚡' };
        for (const pad of G.pads) {
          const lit = p.lit === pad.id || want === pad.id;
          ctx.save();
          if (lit) {
            const g = ctx.createRadialGradient(pad.x, pad.y, 10, pad.x, pad.y, G.padRadius * 1.6);
            g.addColorStop(0, pad.color); g.addColorStop(0.5, pad.color + '88'); g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(pad.x, pad.y, G.padRadius * 1.6, 0, TAU); ctx.fill();
          }
          ctx.globalAlpha = lit ? 0.95 : 0.35 + 0.08 * Math.sin(t / 600 + pad.x);
          ctx.fillStyle = pad.color;
          ctx.beginPath(); ctx.arc(pad.x, pad.y, G.padRadius - 16, 0, TAU); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = lit ? '#fff' : pad.color; ctx.lineWidth = lit ? 6 : 2;
          ctx.save(); ctx.translate(pad.x, pad.y); ctx.rotate(t / (lit ? 400 : 3000)); ctx.setLineDash([18, 10]); ctx.beginPath(); ctx.arc(0, 0, G.padRadius - 6, 0, TAU); ctx.stroke(); ctx.restore();
          ctx.restore();
          emoji(ctx, GLYPH[pad.id], pad.x, pad.y - 10, lit ? 54 : 42);
          label(ctx, pad.label.toUpperCase(), pad.x, pad.y + 40, 15, lit ? '#fff' : '#d8d0ff');
        }
        // pierre d'annonce en haut
        ctx.save(); ctx.fillStyle = 'rgba(14,10,32,.9)'; rr(ctx, 500, 104, 280, 132, 18); ctx.fill(); ctx.strokeStyle = '#9a7bff'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
        label(ctx, `Manche ${p.round} · ${p.len} runes${p.series > 1 ? ` · série ${p.series}` : ''}`, 640, 124, 15, '#cfc6ff');
        if (p.stage === 'show') {
          const pad = p.lit && G.pads.find((x) => x.id === p.lit);
          if (pad) { ctx.save(); ctx.fillStyle = pad.color; ctx.shadowColor = pad.color; ctx.shadowBlur = 30; ctx.beginPath(); ctx.moveTo(640, 145); ctx.lineTo(668, 176); ctx.lineTo(640, 207); ctx.lineTo(612, 176); ctx.closePath(); ctx.fill(); ctx.restore(); emoji(ctx, GLYPH[pad.id], 640, 176, 30); } else if (p.fresh) { label(ctx, '🌀 NOUVELLE SÉRIE !', 640, 168, 24, '#ff9ae0'); label(ctx, 'toute la suite a changé…', 640, 202, 14, '#fff'); } else label(ctx, 'MÉMORISEZ…', 640, 176, 24, '#fff');
        } else if (p.stage === 'play') {
          label(ctx, `RUNE N°${p.ask || p.step + 1} ?`, 640, 168, 30, '#ffd23f');
          if (p.shuffled) label(ctx, '🔀 dans le désordre !', 640, 226, 14, '#ff9ae0');
          const k = clamp(p.left / p.win, 0, 1);
          ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(545, 204, 190, 10); ctx.fillStyle = k > 0.35 ? '#9a7bff' : '#ff3b5c'; ctx.fillRect(545, 204, 190 * k, 10); ctx.restore();
        } else if (p.stage === 'check' && p.check) {
          const pad = G.pads.find((x) => x.id === p.check.rune);
          label(ctx, `C'ÉTAIT : ${pad.label.toUpperCase()}`, 640, 162, 24, pad.color);
          label(ctx, p.check.wrong.length ? `${p.check.wrong.length} erreur${p.check.wrong.length > 1 ? 's' : ''} !` : 'Sans faute !', 640, 202, 16, p.check.wrong.length ? '#ff5a7a' : '#7dff9a');
        }
        (p.done || []).forEach((id, i) => { const pad = G.pads.find((x) => x.id === id); ctx.save(); ctx.fillStyle = pad.color; ctx.beginPath(); ctx.arc(640 - ((p.done.length - 1) * 12) + i * 24, 252, 8, 0, TAU); ctx.fill(); ctx.restore(); });
      },
    },

    duel: {
      scene() {},
      over(ctx, p, t, o) {
        const W2 = W / 2;
        if (p.final && p.stage !== 'next') label(ctx, '🔥 MANCHE DÉCISIVE : ×2 🔥', W2, 125, 22, '#ffe14a');
        else label(ctx, `Manche ${Math.max(1, p.round)} / ${p.rounds}`, W2, 125, 24, '#fff6d0');
        if (p.stage === 'wait') {
          if (p.fake) {
            ctx.save(); ctx.translate(W2, 210); ctx.rotate(Math.sin(t / 40) * 0.06); label(ctx, p.fake, 0, 0, 74, '#ffd23f'); ctx.restore();
            label(ctx, '(pas encore !)', W2, 262, 18, '#fff6d0');
          } else {
            const s = 1 + Math.sin(t / 300) * 0.03;
            ctx.save(); ctx.translate(W2, 210); ctx.scale(s, s); label(ctx, 'PRÊTS…', 0, 0, 64, '#fff'); ctx.restore();
            // cœur qui bat
            const beat = Math.abs(Math.sin(t / 220)) ** 6;
            emoji(ctx, '💓', W2, 268, 26 + beat * 10);
          }
        } else if (p.stage === 'fire') {
          label(ctx, 'FEU !', W2 - 150, 210, 96 + Math.sin(t / 40) * 6, '#ff2a2a');
          if (p.want) keyCap(ctx, W2 + 130, 210, 120, p.want, t);
        } else if (p.stage === 'result') {
          const f = p.winner && o.byKey.get(p.winner);
          label(ctx, f ? `🤠 ${o.me === p.winner ? 'TU GAGNES' : f.name + ' gagne'} la manche !` : 'Personne n\'a dégainé à temps…', W2, 200, 38, '#ffd23f');
          if (p.want) { label(ctx, 'Il fallait :', W2 - 70, 258, 20, '#fff6d0'); keyCap(ctx, W2 + 40, 258, 54, p.want, 0); }
        }
        for (const x of p.players) {
          const d = o.disp.get(x.key);
          const s = p.shots[x.key];
          if (!d || !s) continue;
          label(ctx, `★ ${s.score}`, d.x, d.y + 40, 18, '#ffd23f');
          if (s.early) label(ctx, 'TROP TÔT !', d.x, d.y - 70, 14, '#ff3b3b');
          else if (s.wrong) label(ctx, 'MAUVAISE TOUCHE !', d.x, d.y - 70, 13, '#ff3b3b');
          else if (s.react != null) label(ctx, `${s.react.toFixed(2)} s`, d.x, d.y - 70, 15, p.winner === x.key ? '#7dff9a' : '#fff');
        }
        // coup de feu du gagnant : éclair, fumée, balles vers les autres
        for (const e of o.fx) {
          if (e.kind !== 'bang') continue;
          const d = o.disp.get(e.key);
          if (!d) continue;
          const k = 1 - e.life / 1.6;
          if (k < 0.25) {
            ctx.save(); ctx.globalAlpha = 1 - k * 4; ctx.fillStyle = '#fff6a0'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 30;
            ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; const r = i % 2 ? 10 : 28; ctx.lineTo(d.x + 30 + Math.cos(a) * r, d.y - 12 + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.restore();
            for (const x of p.players) {
              if (x.key === e.key) continue;
              const od = o.disp.get(x.key); if (!od) continue;
              ctx.save(); ctx.strokeStyle = `rgba(255,240,160,${1 - k * 4})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(d.x + 30, d.y - 12); ctx.lineTo(d.x + 30 + (od.x - d.x - 30) * k * 4, d.y - 12 + (od.y - 30 - d.y + 12) * k * 4); ctx.stroke(); ctx.restore();
            }
          }
          ctx.save(); ctx.globalAlpha = clamp(e.life / 1.6, 0, 0.6); ctx.fillStyle = '#ddd';
          for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(d.x + 30 + i * 6, d.y - 20 - k * 60 - i * 8, 6 + k * 14, 0, TAU); ctx.fill(); }
          ctx.restore();
        }
        for (const e of o.fx) if (e.kind === 'oops') { const d = o.disp.get(e.key); if (d) emoji(ctx, '💦', d.x + 20, d.y - 30 - (1 - e.life) * 20, 22); }
      },
    },

    sumo: {
      scene(ctx, p, t) {
        const G = P.games.sumo;
        const c = G.ring;
        ctx.save();
        // argile
        ctx.fillStyle = '#b8864a'; ctx.beginPath(); ctx.arc(c.x, c.y, p.r + 18, 0, TAU); ctx.fill();
        const g = ctx.createRadialGradient(c.x - 60, c.y - 60, 20, c.x, c.y, p.r);
        g.addColorStop(0, '#f0d8a0'); g.addColorStop(1, '#d8b878');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, p.r, 0, TAU); ctx.fill();
        // corde de paille torsadée
        ctx.lineWidth = 14; ctx.strokeStyle = '#c8a050'; ctx.beginPath(); ctx.arc(c.x, c.y, p.r, 0, TAU); ctx.stroke();
        ctx.lineWidth = 14; ctx.strokeStyle = '#8a6a2a'; ctx.setLineDash([6, 8]); ctx.beginPath(); ctx.arc(c.x, c.y, p.r, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        // lignes de départ et cercle intérieur
        ctx.fillStyle = '#fff'; ctx.fillRect(c.x - 48, c.y - 18, 8, 36); ctx.fillRect(c.x + 40, c.y - 18, 8, 36);
        ctx.strokeStyle = 'rgba(120,80,30,.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y, p.r * 0.55, 0, TAU); ctx.stroke();
        // le ring rétrécit : avertissement rouge sur le bord
        if (p.r < G.ring.r0 - 2) { ctx.strokeStyle = `rgba(255,60,60,${0.3 + 0.25 * Math.sin(t / 150)})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(c.x, c.y, p.r - 12, 0, TAU); ctx.stroke(); }
        ctx.restore();
      },
    },

    chateau: {
      scene(ctx, p, t) {
        const G = P.games.chateau;
        // vie du château : bannière sur les remparts
        const k = p.hp / p.maxHp;
        ctx.save(); ctx.fillStyle = 'rgba(10,6,30,.8)'; rr(ctx, 8, F.y0 - 8, 134, 34, 8); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(16, F.y0 + 10, 118, 9);
        ctx.fillStyle = k > 0.6 ? '#3ddc5a' : k > 0.3 ? '#ffb000' : '#ff3b3b'; ctx.fillRect(16, F.y0 + 10, 118 * k, 9); ctx.restore();
        label(ctx, `🏰 ${p.hp} / ${p.maxHp}`, 75, F.y0 + 1, 12);
        // fissures sur les remparts quand ils souffrent
        if (k < 0.7) { ctx.save(); ctx.strokeStyle = 'rgba(30,20,20,.7)'; ctx.lineWidth = 3; for (let i = 0; i < Math.round((1 - k) * 10); i++) { const y = 140 + ((i * 97) % 520); ctx.beginPath(); ctx.moveTo(G.wall - 4, y); ctx.lineTo(G.wall - 22, y + 14); ctx.lineTo(G.wall - 12, y + 30); ctx.stroke(); } ctx.restore(); }
        const mobs = [...p.mobs].sort((a, b) => a[3] - b[3]);
        for (const [, kind, x, y, hp, maxHp, hit] of mobs) {
          ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y + 16, 16, 5, 0, 0, TAU); ctx.fill(); ctx.restore();
          if (window.drawMonster) drawMonster(ctx, x, y, { kind }, { scale: kind === 'troll' ? 0.5 : 1.05, facing: -1, t: t + x * 3, flash: hit ? 1 : 0 });
          if (maxHp > 1) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - 17, y - (kind === 'troll' ? 62 : 40), 34, 5); ctx.fillStyle = '#ff5a5a'; ctx.fillRect(x - 17, y - (kind === 'troll' ? 62 : 40), (34 * hp) / maxHp, 5); ctx.restore(); }
        }
      },
    },
  };

  // Barre du haut : nom du jeu, temps, scores ; carte de présentation pendant l'intro
  function hud(ctx, frame, o = {}) {
    const p = frame.party;
    if (!p) return;
    const G = P.games[p.game];
    const byKey = new Map((frame.fighters || []).map((f) => [f.key, f]));
    const tNow = performance.now();
    ctx.save();
    ctx.fillStyle = 'rgba(8,5,28,.85)';
    rr(ctx, 14, 12, 330, 64, 12); ctx.fill();
    ctx.strokeStyle = G.color; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    label(ctx, `${G.icon} ${G.label}`, 30, 34, 20, G.color, 'left');
    // Tournoi Looteur-Party : n° du mini-jeu (les points restent secrets)
    const T = frame.mode === 'partytour' && frame.ptour;
    if (T) { ctx.save(); ctx.fillStyle = 'rgba(8,5,28,.85)'; rr(ctx, 352, 12, 150, 40, 12); ctx.fill(); ctx.strokeStyle = '#ffb0f0'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); label(ctx, `🎊 ${T.index + 1} / ${T.order.length}`, 427, 33, 17, '#ffd6f6'); }
    const urgent = p.intro <= 0 && p.left <= 10;
    label(ctx, p.intro > 0 ? 'Préparez-vous…' : p.lastBomb ? `💣 Dernière bombe !${G.survival ? ` · ${p.players.filter((x) => x.alive).length} en jeu` : ''}` : `⏱ ${Math.floor(p.left / 60)}:${String(Math.floor(p.left % 60)).padStart(2, '0')}${G.survival ? ` · ${p.players.filter((x) => x.alive).length} en jeu` : ''}`, 30, 60, 15, urgent && Math.floor(tNow / 300) % 2 ? '#ff5a5a' : '#cfc6ff', 'left');
    let lines;
    if (p.game === 'cuisine') lines = [`🍽️ ${p.served} plats servis`, `⭐ ${p.score} points`];
    else if (p.game === 'chateau') lines = [`🏰 ${Math.round((p.hp / p.maxHp) * 100)} %`, `⚔️ ${p.kills} monstres`];
    else lines = [...p.players].sort((a, b) => (G.survival ? (b.alive - a.alive) || b.score - a.score : b.score - a.score)).slice(0, 5).map((x, i) => `${i + 1}. ${(byKey.get(x.key) || {}).name || '?'}${G.survival ? (x.alive ? '' : ' ☠') : ` · ${x.score}`}`);
    if (p.game !== 'tri') {
      const h = 18 + lines.length * 20;
      ctx.save(); ctx.fillStyle = 'rgba(8,5,28,.78)'; rr(ctx, W - 254, 12, 240, h, 12); ctx.fill(); ctx.restore();
      lines.forEach((l, i) => label(ctx, l, W - 240, 30 + i * 20, 14, i === 0 && !G.coop ? '#ffd23f' : '#fff', 'left'));
    }
    if (p.intro > 0) {
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(20,12,48,.96)'; rr(ctx, 220, 150, 840, 420, 26); ctx.fill();
      ctx.strokeStyle = G.color; ctx.lineWidth = 4; ctx.shadowColor = G.color; ctx.shadowBlur = 24; ctx.stroke(); ctx.restore();
      label(ctx, T ? `🎊 TOURNOI LOOTEUR-PARTY · MINI-JEU ${T.index + 1} / ${T.order.length}` : '🎉 LOOTEUR-PARTY', 640, 190, 22, '#ff7ad9');
      label(ctx, `${G.icon} ${G.label.toUpperCase()}`, 640, 244, 46, G.color);
      wrap(ctx, G.desc, 640, 300, 740, 19, '#fff');
      label(ctx, `🎮 ${G.controls}`, 640, 420, 18, '#9ff6ff');
      if (o.personal && p.game === 'boule') label(ctx, o.me === p.ball ? '🦔 C\'EST TOI LA BOULE ! Écrase-les tous !' : `🏃 Fuis ! La boule, c'est ${(byKey.get(p.ball) || {}).name || '?'}`, 640, 456, 20, '#ffd23f');
      const sec = Math.ceil(p.intro);
      const k = p.intro - Math.floor(p.intro);
      ctx.save(); ctx.translate(640, 512); ctx.scale(1 + k * 0.3, 1 + k * 0.3); label(ctx, sec <= 3 ? String(sec) : `Départ dans ${sec}…`, 0, 0, sec <= 3 ? 52 : 26, '#ffd23f'); ctx.restore();
    } else if (p.t < 1) {
      ctx.save(); ctx.globalAlpha = 1 - p.t; label(ctx, 'PARTEZ !', 640, 360, 90, '#ffd23f'); ctx.restore();
    }
  }
  function wrap(ctx, text, x, y, maxW, size, color) {
    ctx.save();
    ctx.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) { const test = cur ? cur + ' ' + w : w; if (ctx.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test; }
    if (cur) lines.push(cur);
    ctx.restore();
    lines.forEach((l, i) => label(ctx, l, x, y + i * (size + 6), size, color));
  }

  window.PartyDraw = { create, hud, W, H, drawGift, drawTriItem };
})();

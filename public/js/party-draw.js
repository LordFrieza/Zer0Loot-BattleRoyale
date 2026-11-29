/*
 * Looteur-Party : dessin des mini-jeux (frame.party, simulé par server/party.js), dans le repère 1280 × 720 de l'arène.
 * Partagé par l'arène (vue d'ensemble pour OBS) et par la fiche du joueur (sa vue, avec son personnage mis en avant).
 *   const r = PartyDraw.create();  r.events(frame.events);  r.draw(ctx, frame, { t, dt, me: 'u12', personal: true });
 * Utilise les globales : Rules, drawFighter, drawMonster.
 */
(function () {
  const W = 1280;
  const H = 720;
  const P = Rules.PARTY;
  const F = P.field;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function label(ctx, text, x, y, size = 14, color = '#fff', align = 'center') {
    ctx.save();
    ctx.font = `800 ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(2, size / 5);
    ctx.strokeStyle = 'rgba(0,0,0,.75)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  function emoji(ctx, e, x, y, size) {
    ctx.save();
    ctx.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e, x, y);
    ctx.restore();
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function create() {
    const disp = new Map(); // positions affichées (lissées)
    let fx = []; // effets passagers
    const R = {};

    R.events = (list) => {
      for (const e of list || []) {
        if (e.t === 'pOut') fx.push({ kind: 'poof', x: e.x, y: e.y, life: 0.8, why: e.why });
        else if (e.t === 'boom') fx.push({ kind: 'boom', x: e.x, y: e.y, life: 0.9 });
        else if (e.t === 'mobDie') fx.push({ kind: 'poof', x: e.x, y: e.y, life: 0.5, small: true });
        else if (e.t === 'bump') fx.push({ kind: 'bump', x: e.x, y: e.y, life: 0.4 });
        else if (e.t === 'swing') fx.push({ kind: 'swing', key: e.key, life: 0.25 });
        else if (e.t === 'triSort') fx.push({ kind: 'tri', key: e.key, ok: e.ok, bin: e.bin, life: 0.6 });
        else if (e.t === 'cook' && e.what === 'serve') fx.push({ kind: 'serve', points: e.points, life: 1.4 });
        else if (e.t === 'bang') fx.push({ kind: 'bang', key: e.key, life: 0.8 });
      }
    };

    R.draw = (ctx, frame, o = {}) => {
      const p = frame.party;
      if (!p) return;
      const t = o.t || performance.now();
      const dt = o.dt || 0.016;
      const G = P.games[p.game];
      const byKey = new Map((frame.fighters || []).map((f) => [f.key, f]));
      const pl = new Map(p.players.map((x) => [x.key, x]));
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
      ctx.save();
      // Tapis trieur : la vue du joueur agrandit son tapis (vue d'ensemble au début et à la fin)
      let focus = 0;
      if (p.game === 'tri' && o.personal && o.me && p.belts.some((b) => b.key === o.me)) {
        const k = p.intro > 0 ? 0 : clamp(Math.min((p.t - 0.3) / 1.4, (p.left - 0.3) / 2.2), 0, 1);
        focus = k * k * (3 - 2 * k);
      }
      const draw = GAMES[p.game];
      draw.floor(ctx, p, t, G);
      draw.scene(ctx, p, t, { byKey, pl, disp, me: o.me, G, frame, fxList: o.fxList, focus });
      // joueurs (sauf jeux qui les placent eux-mêmes)
      if (!draw.ownPlayers) drawPlayers(ctx, p, frame, { byKey, disp, me: o.me, t, game: p.game, hold: p.hold });
      if (draw.over) draw.over(ctx, p, t, { byKey, pl, disp, me: o.me, G, fxList: o.fxList });
      // effets
      for (const e of fx) {
        e.life -= dt;
        if (e.kind === 'poof') {
          ctx.save(); ctx.globalAlpha = clamp(e.life * 1.5, 0, 1);
          for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const r = (1 - e.life) * (e.small ? 30 : 50); ctx.fillStyle = e.why === 'laser' ? '#ff3b5c' : '#e8e0ff'; ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, e.small ? 4 : 7, 0, Math.PI * 2); ctx.fill(); }
          ctx.restore();
        } else if (e.kind === 'boom') {
          ctx.save(); ctx.globalAlpha = clamp(e.life, 0, 1);
          const r = (1 - e.life) * 140 + 20;
          const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
          g.addColorStop(0, '#fff6c0'); g.addColorStop(0.4, '#ff9a1f'); g.addColorStop(1, 'rgba(255,60,0,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else if (e.kind === 'bump') {
          ctx.save(); ctx.globalAlpha = clamp(e.life * 2.5, 0, 1); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(e.x, e.y, (1 - e.life) * 60 + 10, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
        } else if (e.kind === 'swing') {
          const d = disp.get(e.key);
          if (d) { ctx.save(); ctx.globalAlpha = clamp(e.life * 4, 0, 1); ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(d.x, d.y, P.games.chateau.reach * 0.8, -1 + (1 - e.life) * 6, 0 + (1 - e.life) * 6); ctx.stroke(); ctx.restore(); }
        } else if (e.kind === 'serve') {
          label(ctx, `+${e.points}`, P.games.cuisine.layout.window.x, P.games.cuisine.layout.window.y - 70 - (1.4 - e.life) * 40, 30, '#7dff9a');
        }
      }
      fx = fx.filter((e) => e.life > 0);
      ctx.restore();
    };
    R.fx = () => fx;
    return R;
  }

  // ---------- Joueurs ----------
  function drawPlayers(ctx, p, frame, o) {
    const list = [...p.players].sort((a, b) => (o.disp.get(a.key) || {}).y - (o.disp.get(b.key) || {}).y);
    for (const x of list) {
      const f = o.byKey.get(x.key);
      const d = o.disp.get(x.key);
      if (!f || !d) continue;
      if (p.game === 'boule' && x.key === p.ball) continue; // (la boule est dessinée à part)
      drawOne(ctx, f, d, x, o, p);
    }
  }
  function drawOne(ctx, f, d, x, o, p) {
    const me = o.me && x.key === o.me;
    ctx.save();
    if (!x.alive) ctx.globalAlpha = 0.28;
    // ombre et anneau du joueur
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath(); ctx.ellipse(d.x, d.y + 18, 16, 6, 0, 0, Math.PI * 2); ctx.fill();
    if (me && x.alive) {
      ctx.strokeStyle = '#29e7ff'; ctx.lineWidth = 3; ctx.shadowColor = '#29e7ff'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.ellipse(d.x, d.y + 18, 22, 9, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    const bob = x.alive ? Math.abs(Math.sin(o.t / 110 + d.x * 0.05)) * -2 : 0;
    if (window.drawFighter) drawFighter(ctx, d.x, d.y + bob, f, { scale: 0.95, facing: d.face || 1 });
    ctx.restore();
    label(ctx, me ? `▼ TOI` : f.name, d.x, d.y - 46, me ? 14 : 12, me ? '#29e7ff' : x.alive ? '#fff' : '#999');
    if (o.hold && o.hold[x.key]) {
      const h = o.hold[x.key];
      const C = P.games.cuisine;
      const icon = h.startsWith('plat:') ? C.recipes[h.slice(5)].icon : C.ingredients[h];
      emoji(ctx, icon, d.x + 16, d.y - 20, 22);
    }
    if (p.game === 'patate' && p.holder === x.key && x.alive) {
      const shake = p.heat > 0.7 ? (Math.random() - 0.5) * 6 * p.heat : 0;
      emoji(ctx, '💣', d.x + shake, d.y - 70, 30);
      ctx.save(); ctx.fillStyle = p.heat > 0.7 && Math.floor(o.t / 90) % 2 ? '#fff' : '#ffb000';
      ctx.beginPath(); ctx.arc(d.x + 10 + shake, d.y - 84, 3 + Math.random() * 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (p.game === 'runes' && p.lives) {
      const n = p.lives[x.key] || 0;
      label(ctx, '❤'.repeat(Math.max(0, n)) + '·'.repeat(Math.max(0, P.games.runes.lives - n)), d.x, d.y - 60, 12, '#ff5a7a');
    }
    if (p.game === 'sumo' && p.cd && p.cd[x.key] > 0 && x.alive) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(d.x, d.y + 18, 26, -Math.PI / 2, -Math.PI / 2 + (1 - p.cd[x.key] / P.games.sumo.dashCd) * Math.PI * 2); ctx.stroke(); ctx.restore();
    }
  }

  // ---------- Sols ----------
  function plainFloor(c1, c2) {
    return (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, c1); g.addColorStop(1, c2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    };
  }
  function fieldBox(ctx, color, line) {
    ctx.save();
    ctx.fillStyle = color;
    rr(ctx, F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0, 16); ctx.fill();
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.restore();
  }

  function triLane(p, i) {
    const n = p.belts.length;
    const h = Math.min(90, (F.y1 - F.y0 - 10) / n);
    const top = F.y0 + (F.y1 - F.y0 - h * n) / 2;
    return { x0: 250, x1: 1080, y: top + i * h, h };
  }

  const GAMES = {
    lasers: {
      floor(ctx) {
        plainFloor('#14071f', '#05030c')(ctx);
        fieldBox(ctx, '#1b1030', 'rgba(255,59,92,.35)');
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = 1;
        for (let x = F.x0; x < F.x1; x += 40) { ctx.beginPath(); ctx.moveTo(x, F.y0); ctx.lineTo(x, F.y1); ctx.stroke(); }
        for (let y = F.y0; y < F.y1; y += 40) { ctx.beginPath(); ctx.moveTo(F.x0, y); ctx.lineTo(F.x1, y); ctx.stroke(); }
        ctx.restore();
      },
      scene(ctx, p, t) {
        const beam = (x1, y1, x2, y2, warn) => {
          ctx.save();
          if (warn) { ctx.setLineDash([12, 10]); ctx.strokeStyle = `rgba(255,80,100,${0.45 + 0.4 * Math.sin(t / 60)})`; ctx.lineWidth = 3; } else {
            ctx.shadowColor = '#ff2a4a'; ctx.shadowBlur = 18; ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 10;
          }
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          if (!warn) { ctx.shadowBlur = 0; ctx.strokeStyle = '#ffe0e6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
          ctx.restore();
        };
        for (const [axis, pos0, warn, g0, g1] of p.beams) {
          const pos = clamp(pos0, axis === 'v' ? F.x0 : F.y0, axis === 'v' ? F.x1 : F.y1);
          if (axis === 'v') { beam(pos, F.y0, pos, g0, warn); beam(pos, g1, pos, F.y1, warn); } else { beam(F.x0, pos, g0, pos, warn); beam(g1, pos, F.x1, pos, warn); }
          // bornes de l'ouverture
          ctx.save(); ctx.fillStyle = '#ffd23f';
          if (axis === 'v') { ctx.fillRect(pos - 8, g0 - 3, 16, 6); ctx.fillRect(pos - 8, g1 - 3, 16, 6); } else { ctx.fillRect(g0 - 3, pos - 8, 6, 16); ctx.fillRect(g1 - 3, pos - 8, 6, 16); }
          ctx.restore();
        }
        if (p.rot) {
          const L = p.rot.len;
          const c = Math.cos(p.rot.a) * L; const s = Math.sin(p.rot.a) * L;
          beam(640 - c, 395 - s, 640 + c, 395 + s, p.rot.warn);
          ctx.save(); ctx.fillStyle = '#ff3b5c'; ctx.shadowColor = '#ff3b5c'; ctx.shadowBlur = 20; ctx.beginPath(); ctx.arc(640, 395, 14, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
      },
    },
    tri: {
      ownPlayers: true,
      floor(ctx) { plainFloor('#2a1c10', '#120a04')(ctx); },
      scene(ctx, p, t, o) {
        const G = P.games.tri;
        p.belts.forEach((b, i) => {
          const me = o.me === b.key;
          const e = o.focus || 0;
          if (!me && e >= 0.99) return;
          let L = triLane(p, i);
          if (me && e > 0) { const Z = { x0: 250, x1: 1080, y: 250, h: 260 }; L = { x0: L.x0, x1: L.x1, y: L.y + (Z.y - L.y) * e, h: L.h + (Z.h - L.h) * e }; }
          ctx.save();
          if (!me) ctx.globalAlpha = 1 - e;
          const mid = L.y + L.h / 2;
          const bh = Math.max(16, L.h * 0.55);
          // tapis (bandes qui défilent)
          ctx.save();
          ctx.fillStyle = me ? '#3a3a52' : '#2c2c3a';
          rr(ctx, L.x0, mid - bh / 2, L.x1 - L.x0, bh, 6); ctx.fill();
          ctx.clip();
          ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 3;
          const off = (t / 1000 * p.speed * (L.x1 - L.x0)) % 24;
          for (let x = L.x0 - 24 + off; x < L.x1; x += 24) { ctx.beginPath(); ctx.moveTo(x, mid - bh / 2); ctx.lineTo(x + 8, mid + bh / 2); ctx.stroke(); }
          ctx.restore();
          // zone de tri
          const zx = L.x0 + (L.x1 - L.x0) * G.zone;
          ctx.save(); ctx.fillStyle = 'rgba(255,210,63,.13)'; ctx.fillRect(zx, mid - bh / 2, L.x1 - zx, bh);
          ctx.strokeStyle = 'rgba(255,210,63,.6)'; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(zx, mid - bh / 2); ctx.lineTo(zx, mid + bh / 2); ctx.stroke(); ctx.restore();
          // bacs
          const bs = Math.min(bh, 46);
          for (const [bin, dx, col, txt] of [['A', 18, '#ff6a5a', '← A'], ['B', 18 + bs + 8, '#4aa8ff', 'B →']]) {
            const flash = R2.fx(o).find((e) => e.kind === 'tri' && e.key === b.key && e.bin === bin);
            ctx.save(); ctx.fillStyle = flash ? (flash.ok ? '#3ddc5a' : '#ff2a2a') : col;
            rr(ctx, L.x1 + dx, mid - bs / 2, bs, bs, 6); ctx.fill(); ctx.restore();
            label(ctx, txt, L.x1 + dx + bs / 2, mid, Math.max(9, bs * 0.32));
          }
          // objets
          for (const [, , icon, pos] of b.items) emoji(ctx, icon, L.x0 + pos * (L.x1 - L.x0), mid, Math.max(12, bh * 0.75));
          // joueur, score
          const f = o.byKey.get(b.key);
          if (f && window.drawFighter && L.h >= 30) drawFighter(ctx, 200, mid + 4, f, { scale: Math.min(0.9, L.h / 70), facing: 1 });
          label(ctx, f ? f.name : '', 150, mid - Math.min(14, L.h / 4), Math.max(9, Math.min(15, L.h / 4)), me ? '#29e7ff' : '#fff', 'right');
          label(ctx, `${b.score} pts${b.combo >= 5 ? ` · série ×${b.combo}` : ''}`, 150, mid + Math.min(14, L.h / 4), Math.max(9, Math.min(14, L.h / 4.5)), '#ffd23f', 'right');
          ctx.restore();
        });
        if ((o.focus || 0) > 0.5) {
          label(ctx, '← Q : bac A (armes 🗡️)        D : bac B (potions 🧪) →', 640, 580, 22, '#fff');
          const mine = p.belts.find((b) => b.key === o.me);
          const rank = [...p.belts].sort((a, c) => c.score - a.score).findIndex((b) => b.key === o.me) + 1;
          if (mine) label(ctx, `Ta place : ${rank} / ${p.belts.length}`, 640, 625, 18, '#ffd23f');
        }
      },
    },
    boule: {
      floor(ctx) { plainFloor('#1d2a12', '#0b1206')(ctx); fieldBox(ctx, '#3b5a24', 'rgba(255,255,255,.15)'); },
      scene() {},
      over(ctx, p, t, o) {
        const d = o.disp.get(p.ball);
        const f = o.byKey.get(p.ball);
        if (!d) return;
        const r = p.r;
        const spin = (t / 1000) * (p.vx / 30);
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(d.x, d.y + r * 0.8, r, r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
        ctx.translate(d.x, d.y); ctx.rotate(spin);
        ctx.fillStyle = '#c9c4d8'; ctx.strokeStyle = '#3a3448'; ctx.lineWidth = 2;
        for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a - 0.15) * r * 0.9, Math.sin(a - 0.15) * r * 0.9); ctx.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35); ctx.lineTo(Math.cos(a + 0.15) * r * 0.9, Math.sin(a + 0.15) * r * 0.9); ctx.fill(); ctx.stroke(); }
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 4, 0, 0, r);
        g.addColorStop(0, '#9a8cc0'); g.addColorStop(1, '#3d3360');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.rotate(-spin);
        // petit visage du pilote
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-12, -6, 7, 0, Math.PI * 2); ctx.arc(12, -6, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1a0e2a'; ctx.beginPath(); ctx.arc(-10 + Math.sign(p.vx) * 2, -5, 3.5, 0, Math.PI * 2); ctx.arc(14 + Math.sign(p.vx) * 2, -5, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#1a0e2a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 8, 10, 0.2, Math.PI - 0.2); ctx.stroke();
        ctx.restore();
        label(ctx, `🦔 ${o.me === p.ball ? 'TOI' : f ? f.name : ''} · ${p.crush} écrasé${p.crush > 1 ? 's' : ''}`, d.x, d.y - r - 22, 14, o.me === p.ball ? '#29e7ff' : '#d9c8ff');
      },
    },
    cuisine: {
      floor(ctx) {
        plainFloor('#2b1d14', '#130c07')(ctx);
        ctx.save();
        for (let y = F.y0; y < F.y1; y += 40) for (let x = F.x0; x < F.x1; x += 40) { ctx.fillStyle = ((x + y) / 40) % 2 ? '#e9e1d2' : '#c9bfae'; ctx.fillRect(x, y, 40, 40); }
        ctx.restore();
      },
      scene(ctx, p, t) {
        const G = P.games.cuisine;
        const L = G.layout;
        const box = (x, y, w, h, c) => { ctx.save(); ctx.fillStyle = c; ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2; rr(ctx, x - w / 2, y - h / 2, w, h, 8); ctx.fill(); ctx.stroke(); ctx.restore(); };
        for (const c of L.crates) { box(c.x, c.y, 90, 76, '#9a6a3a'); emoji(ctx, G.ingredients[c.id], c.x, c.y - 4, 36); label(ctx, c.id === 'viande' ? 'viande crue' : c.id, c.x, c.y + 30, 11); }
        L.grills.forEach((g, i) => {
          box(g.x, g.y, 110, 80, '#3a3a40');
          ctx.save(); ctx.strokeStyle = '#777'; ctx.lineWidth = 3; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(g.x - 40, g.y + k * 12); ctx.lineTo(g.x + 40, g.y + k * 12); ctx.stroke(); } ctx.restore();
          const s = p.grills[i];
          if (s) {
            const icon = s.burn >= 1 ? G.ingredients.charbon : s.p >= 1 ? G.ingredients.viande_cuite : G.ingredients.viande;
            emoji(ctx, icon, g.x, g.y, 34);
            ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = s.p < 1 ? '#ffb000' : s.burn > 0.6 ? '#ff2a2a' : '#3ddc5a';
            ctx.beginPath(); ctx.arc(g.x, g.y, 46, -Math.PI / 2, -Math.PI / 2 + (s.p < 1 ? s.p : 1 - s.burn) * Math.PI * 2); ctx.stroke(); ctx.restore();
            if (s.p >= 1 && s.burn < 1) for (let k = 0; k < 3; k++) { ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(g.x - 15 + k * 15, g.y - 40 - ((t / 15 + k * 20) % 30), 5, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
          }
          label(ctx, 'GRIL', g.x, g.y + 52, 11, '#ffb000');
        });
        L.plates.forEach((pl, i) => {
          box(pl.x, pl.y, 120, 80, '#8a8a95');
          ctx.save(); ctx.fillStyle = '#fbfbff'; ctx.beginPath(); ctx.ellipse(pl.x, pl.y, 44, 28, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          const items = p.plates[i];
          items.forEach((it, k) => emoji(ctx, G.ingredients[it], pl.x - (items.length - 1) * 16 + k * 32, pl.y, 26));
          const ok = Object.values(G.recipes).find((r) => [...r.items].sort().join() === [...items].sort().join());
          label(ctx, ok ? `${ok.icon} prêt !` : 'ASSIETTE', pl.x, pl.y + 52, 11, ok ? '#3ddc5a' : '#fff');
        });
        box(L.trash.x, L.trash.y, 70, 70, '#444'); emoji(ctx, '🗑️', L.trash.x, L.trash.y, 34);
        box(L.window.x, L.window.y, 110, 200, '#4a2a6a'); label(ctx, 'SERVICE', L.window.x, L.window.y - 80, 14, '#ffd23f'); emoji(ctx, '🛎️', L.window.x, L.window.y, 40);
        // commandes
        p.orders.forEach((od, i) => {
          const R0 = G.recipes[od.recipe];
          const x = 420 + i * 135; const y = 50;
          ctx.save(); ctx.fillStyle = 'rgba(255,248,230,.95)'; rr(ctx, x - 64, y - 36, 128, 72, 10); ctx.fill(); ctx.restore();
          emoji(ctx, R0.icon, x - 38, y - 8, 26);
          R0.items.forEach((it, k) => emoji(ctx, G.ingredients[it], x - 6 + k * 22, y - 8, 17));
          const k = clamp(od.left / G.orderLife, 0, 1);
          ctx.save(); ctx.fillStyle = k > 0.5 ? '#3ddc5a' : k > 0.25 ? '#ffb000' : '#ff3b3b'; ctx.fillRect(x - 56, y + 18, 112 * k, 8); ctx.restore();
        });
      },
    },
    sol: {
      floor(ctx) { plainFloor('#06101e', '#02060d')(ctx); },
      scene(ctx, p, t) {
        const G = P.games.sol;
        for (let i = 0; i < p.tiles.length; i++) {
          const c = i % G.cols; const r = Math.floor(i / G.cols);
          const x = G.x0 + c * G.tile; const y = G.y0 + r * G.tile;
          const s = p.tiles[i];
          if (s === 'x') continue;
          const wear = s === 'w' ? 10 : Number(s);
          const blink = s === 'w' && Math.floor(t / 120) % 2;
          ctx.save();
          ctx.fillStyle = blink ? '#ff6a6a' : `hsl(195, ${70 - wear * 4}%, ${72 - wear * 4}%)`;
          rr(ctx, x + 2, y + 2, G.tile - 4, G.tile - 4, 8); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(x + 8, y + 6, G.tile - 30, 5);
          if (wear >= 3) {
            ctx.strokeStyle = 'rgba(20,40,70,.7)'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(x + G.tile / 2, y + G.tile / 2); ctx.lineTo(x + 12, y + 18); ctx.moveTo(x + G.tile / 2, y + G.tile / 2); ctx.lineTo(x + G.tile - 10, y + G.tile - 20);
            if (wear >= 6) { ctx.moveTo(x + G.tile / 2, y + G.tile / 2); ctx.lineTo(x + G.tile - 14, y + 10); ctx.moveTo(x + G.tile / 2, y + G.tile / 2); ctx.lineTo(x + 10, y + G.tile - 12); }
            ctx.stroke();
          }
          ctx.restore();
        }
      },
    },
    patate: {
      floor(ctx) { plainFloor('#2a1408', '#120803')(ctx); fieldBox(ctx, '#6a4a2a', 'rgba(255,138,58,.4)'); },
      scene() {},
    },
    runes: {
      floor(ctx) { plainFloor('#120a2a', '#06030f')(ctx); fieldBox(ctx, '#1d1440', 'rgba(154,123,255,.35)'); },
      scene(ctx, p, t) {
        const G = P.games.runes;
        const want = p.stage === 'check' && p.check ? p.check.rune : null;
        for (const pad of G.pads) {
          const lit = p.lit === pad.id || want === pad.id;
          ctx.save();
          ctx.globalAlpha = lit ? 1 : 0.55;
          ctx.fillStyle = pad.color;
          if (lit) { ctx.shadowColor = pad.color; ctx.shadowBlur = 40; }
          ctx.beginPath(); ctx.arc(pad.x, pad.y, G.padRadius, 0, Math.PI * 2); ctx.fill();
          ctx.shadowBlur = 0; ctx.globalAlpha = 1;
          ctx.strokeStyle = lit ? '#fff' : 'rgba(255,255,255,.4)'; ctx.lineWidth = lit ? 6 : 3; ctx.stroke();
          ctx.restore();
          emoji(ctx, { feu: '🔥', eau: '💧', terre: '🌿', foudre: '⚡' }[pad.id], pad.x, pad.y - 8, 44);
          label(ctx, pad.label.toUpperCase(), pad.x, pad.y + 40, 15);
        }
        // panneau central
        ctx.save(); ctx.fillStyle = 'rgba(10,6,30,.85)'; rr(ctx, 500, 108, 280, 130, 16); ctx.fill(); ctx.strokeStyle = '#9a7bff'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
        label(ctx, `Manche ${p.round} · ${p.len} runes`, 640, 128, 15, '#cfc6ff');
        if (p.stage === 'show') {
          const pad = p.lit && G.pads.find((x) => x.id === p.lit);
          label(ctx, pad ? pad.label.toUpperCase() : 'MÉMORISEZ…', 640, 175, pad ? 34 : 22, pad ? pad.color : '#fff');
        } else if (p.stage === 'play') {
          label(ctx, `Rune n°${p.step + 1} ?`, 640, 170, 30, '#ffd23f');
          const k = clamp(p.left / p.win, 0, 1);
          ctx.save(); ctx.fillStyle = k > 0.35 ? '#9a7bff' : '#ff3b5c'; ctx.fillRect(545, 208, 190 * k, 10); ctx.restore();
        } else if (p.stage === 'check' && p.check) {
          const pad = G.pads.find((x) => x.id === p.check.rune);
          label(ctx, `C'était : ${pad.label.toUpperCase()}`, 640, 165, 24, pad.color);
          if (p.check.wrong.length) label(ctx, `${p.check.wrong.length} erreur${p.check.wrong.length > 1 ? 's' : ''} !`, 640, 205, 16, '#ff5a7a');
        }
        // suite déjà validée
        (p.done || []).forEach((id, i) => { const pad = G.pads.find((x) => x.id === id); ctx.save(); ctx.fillStyle = pad.color; ctx.beginPath(); ctx.arc(640 - ((p.done.length - 1) * 12) + i * 24, 256, 8, 0, Math.PI * 2); ctx.fill(); ctx.restore(); });
      },
    },
    duel: {
      floor(ctx, p, t) {
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#ff9a4a'); g.addColorStop(0.45, '#ffd08a'); g.addColorStop(0.46, '#d9a45a'); g.addColorStop(1, '#8a5a2a');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.fillStyle = '#fff2b0'; ctx.beginPath(); ctx.arc(1000, 200, 70, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.save(); ctx.fillStyle = '#5a7a3a';
        for (const x of [120, 260, 1150]) { ctx.fillRect(x, 230, 18, 100); ctx.fillRect(x - 24, 260, 24, 12); ctx.fillRect(x - 24, 230, 12, 40); ctx.fillRect(x + 18, 250, 24, 12); ctx.fillRect(x + 30, 220, 12, 40); }
        ctx.restore();
      },
      scene() {},
      over(ctx, p, t, o) {
        const W2 = W / 2;
        if (p.stage === 'wait') label(ctx, 'PRÊTS…', W2, 190, 64, '#fff');
        else if (p.stage === 'fire') label(ctx, 'FEU !', W2, 190, 96 + Math.sin(t / 40) * 6, '#ff2a2a');
        else if (p.stage === 'result') {
          const f = p.winner && o.byKey.get(p.winner);
          label(ctx, f ? `🤠 ${o.me === p.winner ? 'TU GAGNES' : f.name + ' gagne'} la manche !` : 'Personne n\'a tiré…', W2, 190, 40, '#ffd23f');
        }
        label(ctx, `Manche ${Math.max(1, p.round)} / ${p.rounds}`, W2, 120, 22, '#3a1a00');
        for (const x of p.players) {
          const d = o.disp.get(x.key);
          const s = p.shots[x.key];
          if (!d || !s) continue;
          label(ctx, `★ ${s.score}`, d.x, d.y + 40, 18, '#ffd23f');
          if (s.early) label(ctx, 'TROP TÔT !', d.x, d.y - 66, 15, '#ff3b3b');
          else if (s.react != null) label(ctx, `${s.react.toFixed(2)} s`, d.x, d.y - 66, 15, p.winner === x.key ? '#7dff9a' : '#fff');
        }
        for (const e of R2.fx(o)) if (e.kind === 'bang') { const d = o.disp.get(e.key); if (d) emoji(ctx, '💥', d.x + 26, d.y - 10, 30 + (0.8 - e.life) * 30); }
      },
    },
    sumo: {
      floor(ctx, p, t) {
        plainFloor('#0a2a4a', '#04121f')(ctx);
        ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 2;
        for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(640, 400, 340 + ((t / 30 + i * 40) % 480), 0, Math.PI * 2); ctx.stroke(); }
        ctx.restore();
      },
      scene(ctx, p) {
        const G = P.games.sumo;
        ctx.save();
        ctx.fillStyle = '#d8c08a'; ctx.beginPath(); ctx.arc(G.ring.x, G.ring.y, p.r + 14, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#e8d6a6'; ctx.beginPath(); ctx.arc(G.ring.x, G.ring.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke();
        ctx.strokeStyle = 'rgba(120,80,30,.5)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(G.ring.x - 40, G.ring.y - 15); ctx.lineTo(G.ring.x - 40, G.ring.y + 15); ctx.moveTo(G.ring.x + 40, G.ring.y - 15); ctx.lineTo(G.ring.x + 40, G.ring.y + 15); ctx.stroke();
        ctx.restore();
      },
    },
    chateau: {
      floor(ctx) { plainFloor('#3a5a2a', '#1e3214')(ctx); fieldBox(ctx, '#4f7a34', null); },
      scene(ctx, p, t) {
        const G = P.games.chateau;
        // remparts
        ctx.save();
        ctx.fillStyle = '#8a8a96'; ctx.fillRect(0, F.y0 - 20, G.wall, F.y1 - F.y0 + 40);
        ctx.fillStyle = '#6a6a76';
        for (let y = F.y0 - 20; y < F.y1 + 20; y += 30) for (let x = (y / 30) % 2 ? 0 : 20; x < G.wall; x += 40) ctx.fillRect(x, y, 36, 26);
        ctx.fillStyle = '#9a9aa6';
        for (let y = F.y0 - 20; y < F.y1 + 20; y += 40) ctx.fillRect(G.wall - 10, y, 22, 24);
        ctx.restore();
        emoji(ctx, '🏰', 70, 395, 80);
        // vie du château
        const k = p.hp / p.maxHp;
        ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(20, F.y0 - 14, 110, 14); ctx.fillStyle = k > 0.6 ? '#3ddc5a' : k > 0.3 ? '#ffb000' : '#ff3b3b'; ctx.fillRect(20, F.y0 - 14, 110 * k, 14); ctx.restore();
        label(ctx, `${p.hp} / ${p.maxHp}`, 75, F.y0 - 7, 11);
        for (const [, kind, x, y, hp, maxHp, hit] of p.mobs) {
          if (window.drawMonster) drawMonster(ctx, x, y, { kind: kind === 'rat' ? 'rat' : kind }, { scale: kind === 'troll' ? 0.5 : 1.05, facing: -1, t, flash: hit ? 1 : 0 });
          if (maxHp > 1) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - 16, y - 38, 32, 5); ctx.fillStyle = '#ff5a5a'; ctx.fillRect(x - 16, y - 38, 32 * hp / maxHp, 5); ctx.restore(); }
        }
      },
    },
  };
  // (accès aux effets depuis les fonctions de dessin)
  const R2 = { fx: (o) => (o && o.fxList) || [] };

  // Barre du haut : nom du jeu, temps, scores ; carte de présentation pendant l'intro
  function hud(ctx, frame, o = {}) {
    const p = frame.party;
    if (!p) return;
    const G = P.games[p.game];
    const byKey = new Map((frame.fighters || []).map((f) => [f.key, f]));
    ctx.save();
    ctx.fillStyle = 'rgba(8,5,28,.82)';
    rr(ctx, 14, 12, 330, 64, 12); ctx.fill();
    ctx.strokeStyle = G.color; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    label(ctx, `${G.icon} ${G.label}`, 30, 34, 20, G.color, 'left');
    label(ctx, p.intro > 0 ? 'Préparez-vous…' : `⏱ ${Math.floor(p.left / 60)}:${String(Math.floor(p.left % 60)).padStart(2, '0')}${G.survival ? ` · ${p.players.filter((x) => x.alive).length} en jeu` : ''}`, 30, 60, 15, '#cfc6ff', 'left');
    // tableau des scores (coopération : score de l'équipe)
    let lines;
    if (p.game === 'cuisine') lines = [`🍽️ ${p.served} plats servis`, `⭐ ${p.score} points`];
    else if (p.game === 'chateau') lines = [`🏰 ${Math.round((p.hp / p.maxHp) * 100)} %`, `⚔️ ${p.kills} monstres`];
    else lines = [...p.players].sort((a, b) => (G.survival ? (b.alive - a.alive) || b.score - a.score : b.score - a.score)).slice(0, 5).map((x, i) => `${i + 1}. ${(byKey.get(x.key) || {}).name || '?'}${G.survival ? (x.alive ? '' : ' ☠') : ` · ${x.score}`}`);
    if (p.game !== 'tri') {
      const h = 18 + lines.length * 20;
      ctx.save(); ctx.fillStyle = 'rgba(8,5,28,.75)'; rr(ctx, W - 254, 12, 240, h, 12); ctx.fill(); ctx.restore();
      lines.forEach((l, i) => label(ctx, l, W - 240, 30 + i * 20, 14, i === 0 && !G.coop ? '#ffd23f' : '#fff', 'left'));
    }
    if (p.intro > 0) {
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(20,12,48,.95)'; rr(ctx, 240, 170, 800, 360, 24); ctx.fill();
      ctx.strokeStyle = G.color; ctx.lineWidth = 4; ctx.shadowColor = G.color; ctx.shadowBlur = 24; ctx.stroke(); ctx.restore();
      label(ctx, '🎉 LOOTEUR-PARTY', 640, 210, 22, '#ff7ad9');
      label(ctx, `${G.icon} ${G.label.toUpperCase()}`, 640, 262, 44, G.color);
      wrap(ctx, G.desc, 640, 320, 700, 20, '#fff');
      label(ctx, `🎮 ${G.controls}`, 640, 420, 18, '#9ff6ff');
      if (o.personal && o.asym && p.game === 'boule') label(ctx, o.me === p.ball ? '🦔 C\'EST TOI LA BOULE ! Écrase-les tous !' : `🏃 Fuis ! La boule, c'est ${(byKey.get(p.ball) || {}).name || '?'}`, 640, 455, 20, '#ffd23f');
      label(ctx, `Départ dans ${Math.ceil(p.intro)}…`, 640, 495, 26, '#ffd23f');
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

  // Les fonctions de dessin lisent les effets via o.fxList
  const baseCreate = create;
  function createWithFx() {
    const r = baseCreate();
    const draw = r.draw;
    r.draw = (ctx, frame, o = {}) => draw(ctx, frame, { ...o, fxList: r.fx() });
    return r;
  }

  window.PartyDraw = { create: createWithFx, hud, W, H };
})();

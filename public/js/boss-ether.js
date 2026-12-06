/*
 * Ether le Fantôme : un spectre enchaîné. Linceul translucide qui finit en longue queue de brume ondulante (elle
 * traîne derrière lui quand il file), flamme d'âme qui bat dans sa poitrine, visage creux aux orbites lumineuses
 * et traînées de larmes, bouche qui s'étire. Collier de fer cadenassé et menottes aux poignets, d'où pendent des
 * chaînes brisées qui se balancent. Longs bras spectraux aux doigts crochus.
 * Animations : flottement, glissade (penché, queue étirée), griffes (trois traînées lumineuses), hurlement (cast wail :
 * il inspire en se recroquevillant puis hurle bras écartés, mâchoire démesurée, ondes de son), chaîne (cast chain :
 * il fait tournoyer une chaîne au-dessus de lui puis la lance), intangible (presque transparent, il grésille),
 * furie (yeux et aura violets, éclairs sombres), mort (cri, le linceul se déchire en lambeaux qui s'envolent,
 * les fers tombent au sol, et l'âme libérée monte vers le ciel).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 44;

  function ether(ctx, o) {
    const A = U.anim(o, 120);
    const t = A.t;
    const D = A.dying;
    const fury = A.phase >= 2 || A.enraged;
    const C = U.palette(o);
    const OUT = C('#3c4a8a');
    const iron = C('#4a4f63');
    const ghost = C('#eef3ff');
    const ghostD = C('#a9b8f4');
    const eyeCol = fury ? '#ff5ad0' : '#8fd8ff';
    const soulCol = fury ? '#d070ff' : '#9fe0ff';

    // ---------- Pose ----------
    const mv = A.move;
    let bodyY = Math.sin(t * 2 + A.seed) * 6 - 12;
    let lean = mv * 0.18;
    let near = [36, -4]; // main proche (devant)
    let far = [-34, -2];
    let mouth = 0.15 + Math.sin(t * 1.3) * 0.05;
    let squeeze = 1;
    let rings = 0;
    let claw = 0;
    let spin = 0; // chaîne qui tournoie
    let throwK = 0; // chaîne lancée
    let headA = 0;

    const S = U.strike(A, 0.45, 0.6);
    if (S.k > 0) {
      // griffes : la main recule et monte, puis lacère vers l'avant
      near = [lerp(lerp(36, 14, S.wind), 66, S.hit), lerp(lerp(-4, -58, S.wind), 4, S.hit)];
      if (S.rec) near = [lerp(near[0], 36, S.rec), lerp(near[1], -4, S.rec)];
      claw = S.hit * (1 - S.rec);
      lean += 0.2 * claw - 0.08 * S.wind;
      mouth = lerp(mouth, 0.5, S.wind);
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      if (cast.kind === 'wail') {
        const inhale = smooth(seg(p, 0, 0.82));
        const scream = easeOut(seg(p, 0.85, 1));
        squeeze = 1 - 0.1 * inhale + 0.16 * scream;
        near = [lerp(lerp(36, 12, inhale), 56, scream), lerp(lerp(-4, -26, inhale), -56, scream)];
        far = [lerp(lerp(-34, -12, inhale), -56, scream), lerp(lerp(-2, -24, inhale), -54, scream)];
        mouth = lerp(lerp(mouth, 0.05, inhale), 1.6, scream);
        rings = scream > 0 ? scream : inhale * 0.15;
        headA = -0.1 * inhale + 0.15 * scream;
        bodyY -= 6 * inhale;
      } else {
        // chaîne (et autres) : il la fait tournoyer au-dessus de sa tête, puis la lance vers l'avant
        const up = smooth(seg(p, 0, 0.25));
        spin = p < 0.85 ? up : 0;
        throwK = easeOut(seg(p, 0.85, 1));
        near = [lerp(36, 14, up), lerp(-4, -78, up)];
        if (throwK) near = [lerp(14, 60, throwK), lerp(-78, -24, throwK)];
        mouth = 0.4;
        lean += 0.15 * throwK - 0.06 * up;
      }
    }

    // ---------- Mort ----------
    let shriek = 0;
    let tear = 0;
    let fall = 0;
    let rise = 0;
    if (D) {
      shriek = smooth(seg(D, 0, 0.25));
      tear = smooth(seg(D, 0.2, 0.75));
      fall = easeIn(seg(D, 0.25, 0.5));
      rise = smooth(seg(D, 0.45, 1));
      mouth = 1.2 + Math.sin(t * 30) * 0.2;
      near = [lerp(36, 50, shriek), lerp(-4, -60, shriek)];
      far = [lerp(-34, -48, shriek), lerp(-2, -58, shriek)];
      bodyY += Math.sin(t * 50) * 2 * shriek * (1 - tear);
      lean = 0;
    }

    if (!o.noShadow) shadow(ctx, 34 * (1 - tear * 0.6), GROUND, 0.25 * (1 - tear * 0.5));

    // ---------- Fers tombés au sol (mort) ----------
    if (fall > 0) {
      for (const [x0, y0, k] of [[36, -4, 0], [-34, -2, 1], [0, -36, 2]]) {
        const x = x0 + (hash(k) - 0.5) * 20 * fall;
        const y = lerp(bodyY + y0, GROUND - 4 - k, fall);
        if (fall >= 1 && D > 0.5 + k * 0.03) U.dust(ctx, x, GROUND, (D - 0.5) / 0.2, 16, 'rgba(180,190,220,.5)');
        ctx.save(); ctx.translate(x, y); ctx.rotate(fall * (1.2 + k));
        ellipse(ctx, 0, 0, k === 2 ? 10 : 6, k === 2 ? 4 : 3); ctx.lineWidth = 3; ctx.strokeStyle = iron; ctx.stroke();
        links(ctx, iron, 6, 0, Math.PI * 0.1 + fall * 1.5, 4, 0, 5);
        ctx.restore();
      }
    }

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const intang = o.intangible && !D;
    if (intang) {
      ctx.globalAlpha *= 0.38 + Math.sin(t * 7) * 0.08;
      ctx.translate(Math.sin(t * 37) * 1.5, 0);
    }
    ctx.globalAlpha *= 1 - tear;
    ctx.translate(0, bodyY);
    ctx.rotate(lean);

    // halo
    const halo = ctx.createRadialGradient(0, -30, 8, 0, -30, 90);
    halo.addColorStop(0, rgba(fury ? '#b070ff' : '#bcd2ff', 0.35));
    halo.addColorStop(1, rgba(fury ? '#b070ff' : '#bcd2ff', 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(0, -30, 90, 0, TAU); ctx.fill();

    // ---------- Bras lointain ----------
    spectralArm(ctx, C, [-28, -46], far, ghostD, OUT, iron, t, -1, 0, 0, fall > 0);

    // ---------- Linceul et queue de brume ----------
    const trail = mv * 40 + (D ? 0 : 0);
    const L = 80 + trail;
    const N = 16;
    const spine = [];
    let x = 0, y = 6, th = Math.PI / 2;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      spine.push([x, y, th, 33 * Math.pow(1 - u, 1.2) * squeeze + 1.2]);
      th = Math.PI / 2 + u * (1.7 + mv * 0.3) + Math.sin(t * 3 - u * 6) * 0.4 * u;
      x += Math.cos(th) * (L / N);
      y += Math.sin(th) * (L / N) * (1 - mv * 0.4);
    }
    const edge = (sgn) => spine.map(([px, py, a, w]) => [px - Math.sin(a) * w * sgn, py + Math.cos(a) * w * sgn]);
    const upper = edge(1);
    const lower = edge(-1);
    ctx.beginPath();
    ctx.moveTo(upper[0][0], upper[0][1]);
    const q = squeeze;
    ctx.bezierCurveTo(-36 * q, -10, -48 * q, -36, -38 * q, -56);
    ctx.bezierCurveTo(-32 * q, -82, -14 * q, -98, 4, -98);
    ctx.bezierCurveTo(22 * q, -98, 38 * q, -82, 40 * q, -56);
    ctx.bezierCurveTo(48 * q, -36, 38 * q, -10, lower[0][0], lower[0][1]);
    for (const [px, py] of lower) ctx.lineTo(px, py);
    for (let i = upper.length - 1; i >= 0; i--) ctx.lineTo(upper[i][0], upper[i][1]);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, -90, -20, 60);
    bg.addColorStop(0, ghost); bg.addColorStop(0.5, ghostD); bg.addColorStop(1, rgba(ghostD, 0.1));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = rgba(OUT, 0.6); ctx.lineWidth = 2;
    ctx.stroke();
    // plis du linceul
    ctx.strokeStyle = rgba(OUT, 0.25); ctx.lineWidth = 1.5;
    for (const k of [-1, 0, 1]) {
      ctx.beginPath(); ctx.moveTo(k * 14, -20); ctx.quadraticCurveTo(k * 18 + Math.sin(t * 2 + k) * 3, 0, k * 10 - 4, 18); ctx.stroke();
    }
    // lambeaux qui se détachent du bout de la queue
    const tip = spine[N];
    U.rising(ctx, t * 1.2, 5, (k, i, r) => {
      ctx.fillStyle = rgba(ghostD, 0.4 * (1 - k));
      ctx.beginPath(); ctx.arc(tip[0] - k * 16 + r * 6, tip[1] - k * 30, 3 + k * 4, 0, TAU); ctx.fill();
    });
    // flamme d'âme dans la poitrine
    const beat = 1 + Math.max(0, Math.sin(t * 4)) * 0.2;
    glow(ctx, 2, -18, 26 * beat, soulCol, 0.6);
    ctx.fillStyle = rgba('#ffffff', 0.75);
    ctx.beginPath(); ctx.moveTo(2, -28 * beat + 6); ctx.quadraticCurveTo(8, -18, 2, -10); ctx.quadraticCurveTo(-4, -18, 2, -28 * beat + 6); ctx.fill();
    // éclairs sombres de la furie
    if (fury && !D) {
      ctx.strokeStyle = `rgba(60,0,90,${0.5 + Math.sin(t * 20) * 0.3})`; ctx.lineWidth = 1.4;
      const k = Math.floor(t * 8);
      for (let i = 0; i < 3; i++) {
        const a = hash(k + i) * TAU;
        const r0 = 10 + hash(k + i + 9) * 16;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, -40 + Math.sin(a) * r0 * 1.4);
        ctx.lineTo(Math.cos(a) * (r0 + 8) + 3, -40 + Math.sin(a) * (r0 + 8) * 1.4 - 3);
        ctx.lineTo(Math.cos(a) * (r0 + 14), -40 + Math.sin(a) * (r0 + 14) * 1.4);
        ctx.stroke();
      }
    }

    // ---------- Collier de fer, cadenas et chaîne pendante (tombés au sol à la mort) ----------
    if (!fall) {
    ctx.save();
    ctx.translate(2, -38);
    for (const [col, w] of [[C('#1e2130'), 8], [iron, 5]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.ellipse(0, 0, 24 * squeeze, 6, 0, 0.05, Math.PI - 0.05); ctx.stroke();
    }
    ctx.fillStyle = C('#9aa0ad');
    for (const a of [0.5, 1.5, 2.5]) { ctx.beginPath(); ctx.arc(Math.cos(a) * 24 * squeeze, Math.sin(a) * 6, 1.4, 0, TAU); ctx.fill(); }
    links(ctx, iron, -16, 5, Math.PI / 2 + Math.sin(t * 2.2) * 0.3 - lean + mv * 0.6, 6, 0, 6);
    rr(ctx, -21, 3, 10, 9, 2); fillStroke(ctx, volume(ctx, -16, 7, 7, C('#9a8a5a')), C('#1e2130'), 1.2);
    ctx.fillStyle = '#1e2130'; ctx.fillRect(-16.6, 6, 1.4, 3);
    ctx.restore();
    }

    // ---------- Visage ----------
    ctx.save();
    ctx.translate(6, -66);
    ctx.rotate(headA);
    // orbites
    ctx.fillStyle = C('#121833');
    ctx.beginPath(); ctx.ellipse(-10, 0, 6.5, 10, 0.35, 0, TAU); ctx.ellipse(10, 0, 6, 9.5, -0.35, 0, TAU); ctx.fill();
    // joues creuses
    ctx.fillStyle = rgba('#5a68b0', 0.25);
    ctx.beginPath(); ctx.ellipse(-12, 14, 5, 8, 0.2, 0, TAU); ctx.ellipse(13, 14, 4.5, 7, -0.2, 0, TAU); ctx.fill();
    // larmes noires
    ctx.strokeStyle = rgba('#121833', 0.45); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-11, 9); ctx.quadraticCurveTo(-13, 18, -11, 26); ctx.moveTo(11, 9); ctx.quadraticCurveTo(12, 15, 10, 21); ctx.stroke();
    // yeux
    const blink = !D && (t % 5.3) > 5.15 ? 0.15 : 1;
    if (D < 0.6) {
      glow(ctx, 0, 0, 22, eyeCol, 0.6);
      ctx.fillStyle = '#f4fbff';
      ctx.beginPath(); ctx.ellipse(-9, 1, 2.8, 3.2 * blink, 0, 0, TAU); ctx.ellipse(11, 1, 2.6, 3 * blink, 0, 0, TAU); ctx.fill();
    }
    // bouche (s'étire en hurlant)
    const mh = 8 + mouth * 22;
    const mg = ctx.createLinearGradient(0, 14, 0, 14 + mh);
    mg.addColorStop(0, C('#121833')); mg.addColorStop(1, C('#05060f'));
    ctx.fillStyle = mg;
    ctx.beginPath(); ctx.ellipse(1, 15 + mh / 2, 4.5 + mouth * 4, mh / 2, 0, 0, TAU); ctx.fill();
    if (mouth > 0.6) glow(ctx, 1, 15 + mh * 0.6, 8 + mouth * 6, eyeCol, 0.25);
    if (shriek > 0) {
      // le visage se fissure de lumière
      ctx.strokeStyle = rgba('#ffffff', 0.9 * shriek); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(-2, -12); ctx.lineTo(3, -6); ctx.lineTo(0, 6); ctx.moveTo(-2, -12); ctx.lineTo(-12, -16); ctx.stroke();
    }
    ctx.restore();

    // ---------- Bras proche ----------
    spectralArm(ctx, C, [28, -46], near, ghost, OUT, iron, t, 1, spin, throwK, fall > 0);
    if (claw > 0.05) clawTrails(ctx, near, claw, eyeCol);
    if (spin > 0) spinChain(ctx, near, t, spin, iron);
    if (throwK > 0) {
      ctx.save();
      const len = 20 + throwK * 130;
      links(ctx, iron, near[0], near[1], -0.05, Math.round(len / 7), 0, 7);
      glow(ctx, near[0] + len, near[1] - 6, 14, eyeCol, 0.6 * (1 - throwK * 0.5));
      ctx.restore();
    }
    ctx.restore();

    // ---------- Ondes du hurlement ----------
    if (rings > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const k = (t * 1.8 + i / 3) % 1;
        ctx.strokeStyle = rgba(eyeCol, 0.6 * (1 - k) * rings);
        ctx.lineWidth = 3 * (1 - k) + 1;
        ctx.beginPath(); ctx.ellipse(6, bodyY - 30, 20 + k * 110 * rings, 14 + k * 70 * rings, 0, -1.2, 1.2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(6, bodyY - 30, 20 + k * 110 * rings, 14 + k * 70 * rings, 0, Math.PI - 1.2, Math.PI + 1.2); ctx.stroke();
      }
      ctx.restore();
    }

    // ---------- Mort : lambeaux et âme libérée ----------
    if (tear > 0 && tear < 1) {
      ctx.save();
      for (let i = 0; i < 16; i++) {
        const st = hash(i) * 0.4;
        const k = clamp((tear - st) / 0.6);
        if (k <= 0 || k >= 1) continue;
        const px = (hash(i + 3) - 0.5) * 70 + Math.sin(t * 3 + i) * 10 * k;
        const py = bodyY - 40 + (hash(i + 7) - 0.3) * 60 - k * 90;
        ctx.globalAlpha = 1 - k;
        ctx.save(); ctx.translate(px, py); ctx.rotate(Math.sin(t * 4 + i) * 0.8);
        ctx.fillStyle = i % 2 ? ghost : ghostD;
        ctx.beginPath(); ctx.moveTo(-6, -2); ctx.quadraticCurveTo(0, -6, 6, -2); ctx.lineTo(4, 6); ctx.lineTo(0, 3); ctx.lineTo(-4, 7); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    if (rise > 0) {
      const ry = bodyY - 20 - easeIn(rise) * 160;
      const a = rise < 0.85 ? 1 : (1 - rise) / 0.15;
      glow(ctx, 0, ry, 30 + rise * 20, '#e8f6ff', a);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, ry, 6, 0, TAU); ctx.fill();
      // traîne de flamme blanche sous l'âme
      const tg = ctx.createLinearGradient(0, ry, 0, ry + 40);
      tg.addColorStop(0, 'rgba(230,245,255,.9)'); tg.addColorStop(1, 'rgba(230,245,255,0)');
      ctx.fillStyle = tg;
      const sw = Math.sin(t * 6) * 4;
      ctx.beginPath(); ctx.moveTo(-6, ry); ctx.quadraticCurveTo(-4 + sw, ry + 24, sw * 1.5, ry + 42); ctx.quadraticCurveTo(4 + sw, ry + 24, 6, ry); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (o.dazed && !D) U.dizzy(ctx, 6, bodyY - 96, t, 22, 3, '#bfe0ff');
  }

  // Bras spectral : épaule → main, lambeaux qui pendent, menotte au poignet, chaîne brisée, doigts crochus
  function spectralArm(ctx, C, sh, h, col, OUT, iron, t, side, spin, throwK, noIron) {
    const [ex, ey] = ik(sh[0], sh[1], h[0], h[1], 26, 26, side > 0 ? -1 : 1);
    ctx.save();
    ctx.globalAlpha *= side > 0 ? 1 : 0.85;
    ctx.fillStyle = col;
    ctx.strokeStyle = rgba(OUT, 0.55);
    ctx.lineWidth = 1.6;
    // lambeaux de la manche (pendent sous le bras)
    for (let i = 0; i < 3; i++) {
      const u = 0.35 + i * 0.25;
      const x = lerp(sh[0], ex, u), y = lerp(sh[1], ey, u);
      const len = 10 + i * 3 + Math.sin(t * 3 + i + side) * 2;
      ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + Math.sin(t * 2 + i) * 3, y + len); ctx.lineTo(x + 4, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    limb(ctx, sh[0], sh[1], ex, ey, 7.5, 5.5); ctx.fill(); ctx.stroke();
    limb(ctx, ex, ey, h[0], h[1], 5, 3.5); ctx.fill(); ctx.stroke();
    // menotte et chaîne brisée (pend par gravité)
    const wx = lerp(ex, h[0], 0.72), wy = lerp(ey, h[1], 0.72);
    const wa = Math.atan2(h[1] - ey, h[0] - ex);
    if (!noIron) {
      ctx.save(); ctx.translate(wx, wy); ctx.rotate(wa);
      rr(ctx, -3.5, -6, 7, 12, 2); fillStroke(ctx, iron, '#1e2130', 1.2);
      ctx.restore();
    }
    if (!spin && !throwK && !noIron) links(ctx, iron, wx, wy + 4, Math.PI / 2 + Math.sin(t * 2.4 + side) * 0.35, 4, 0, 6);
    // doigts crochus
    ctx.save(); ctx.translate(h[0], h[1]); ctx.rotate(wa);
    for (let i = -1.5; i <= 1.5; i += 1) {
      const fa = i * 0.3;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(fa) * 11, Math.sin(fa) * 11, Math.cos(fa + 0.8) * 15, Math.sin(fa + 0.8) * 15 + 2);
      ctx.strokeStyle = rgba(OUT, 0.6); ctx.lineWidth = 3.6; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  // Maillons d'une chaîne à partir de (x, y), dans la direction a ; bend = courbure progressive
  function links(ctx, iron, x, y, a, n, bend, step) {
    ctx.save();
    ctx.lineWidth = 2.2;
    let px = x, py = y, pa = a;
    for (let i = 0; i < n; i++) {
      px += Math.cos(pa) * step; py += Math.sin(pa) * step;
      pa += bend;
      ctx.save(); ctx.translate(px, py); ctx.rotate(pa);
      ctx.strokeStyle = '#1e2130'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.ellipse(0, 0, 4.2, i % 2 ? 1.2 : 2.6, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = iron; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(0, 0, 4.2, i % 2 ? 1.2 : 2.6, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // Chaîne qui tournoie au-dessus de la main levée
  function spinChain(ctx, h, t, k, iron) {
    const a = t * 12;
    const r = 30 * k;
    ctx.save();
    ctx.translate(h[0], h[1]);
    ctx.scale(1, 0.35);
    for (let i = 0; i < 10; i++) {
      const an = a - i * 0.22;
      const rr2 = r * (i / 10);
      ctx.strokeStyle = '#1e2130'; ctx.lineWidth = 3.4;
      ctx.beginPath(); ctx.ellipse(Math.cos(an) * rr2, Math.sin(an) * rr2, 3.6, 2.2, an, 0, TAU); ctx.stroke();
      ctx.strokeStyle = iron; ctx.lineWidth = 1.8; ctx.stroke();
    }
    ctx.strokeStyle = `rgba(190,220,255,${0.35 * k})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, a - 1.6, a); ctx.stroke();
    ctx.restore();
  }

  // Trois traînées de griffes
  function clawTrails(ctx, h, k, color) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = rgba(color, 0.75 * k);
      ctx.lineWidth = 3 * k + 0.5;
      ctx.beginPath(); ctx.arc(h[0] - 30, h[1] - 30 + i * 7, 44, -0.2, 1.1); ctx.stroke();
    }
    ctx.restore();
  }

  window.BossArt.ether = ether;
})();

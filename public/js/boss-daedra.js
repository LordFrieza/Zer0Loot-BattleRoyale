/*
 * Daedra la Succube : reine démoniaque à la peau rouge, grandes cornes de bélier annelées, longue chevelure noire
 * dont les pointes brûlent, yeux d'or. Grandes ailes de chauve-souris aux nervures de braise, queue fine à pointe
 * en cœur. Corset noir lustré à filigrane d'or et gemme rouge, épaulières à pointes, longs gants, cuissardes à
 * talons et pans de jupe en lambeaux. Fouet de feu à segments, enroulé à ses pieds au repos.
 * Animations : lévitation légère, ailes qui battent, cheveux et queue qui ondulent, braises qui montent, marche
 * (pas, ailes repliées, cheveux au vent), fouet (bras armé au-dessus de la tête, le fouet ondule derrière puis
 * claque loin devant avec un éclair au bout ; cast lash : plus ample), sorts de feu (cast firering / pillar : les
 * deux mains levées, une boule de feu grossit, cercle infernal au sol, puis elle la jette), embrasement (o.enraged
 * ou phase 2+ : cheveux et ailes en flammes, yeux blancs), mort (elle se fige, des fissures de lave la parcourent,
 * les flammes l'engloutissent et elle s'effondre en cendres ; il ne reste que le fouet qui s'éteint).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 42;

  function daedra(ctx, o) {
    const A = U.anim(o, 70);
    const t = A.t;
    const D = A.dying;
    const blaze = A.enraged || A.phase >= 2;
    const C = U.palette(o);
    const OUT = C('#1a0306');
    const SKIN = C('#c8303e');
    const SKIND = C('#8a1624');
    const LATEX = C('#120c16');
    const gold = C('#e0b23a');
    const hair = C('#1a0a12');
    const eyeCol = blaze ? '#fff6d0' : '#ffd84a';

    // ---------- Pose ----------
    const mv = A.move;
    const walk = A.walk;
    let bodyY = Math.sin(t * 2) * 2 - 2;
    let lean = mv * 0.08;
    let wingOpen = 0.35 + Math.sin(t * 2.2) * 0.08 - mv * 0.25;
    let wingFlap = Math.sin(t * 3.2) * 0.12 + mv * Math.sin(t * 9) * 0.1;
    let nearHand = [24, -20]; // main au fouet
    let farHand = [-15, -20]; // main sur la hanche
    let whipMode = 0; // 0 repos, 1 armé, 2 claqué
    let wind = 0;
    let crack = 0;
    let reach = 1;
    let orb = 0;
    let sigil = 0;
    let throwK = 0;
    let headA = 0;

    const S = U.strike(A, 0.42, 0.56);
    if (S.k > 0) {
      wind = S.wind * (1 - S.hit);
      crack = S.hit * (1 - S.rec);
      nearHand = [lerp(lerp(24, 4, S.wind), 34, S.hit), lerp(lerp(-20, -86, S.wind), -40, S.hit)];
      if (S.rec) nearHand = [lerp(nearHand[0], 24, S.rec), lerp(nearHand[1], -20, S.rec)];
      lean += 0.1 * crack - 0.08 * wind;
      wingOpen += 0.3 * wind;
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      if (cast.kind === 'lash') {
        const w = smooth(seg(p, 0, 0.82));
        const h = easeIn(seg(p, 0.82, 0.92));
        const r = smooth(seg(p, 0.92, 1));
        wind = w * (1 - h);
        crack = h * (1 - r * 0.5);
        reach = 1.5;
        nearHand = [lerp(lerp(24, -2, w), 40, h), lerp(lerp(-20, -92, w), -40, h)];
        wingOpen = lerp(wingOpen, 1, w);
        lean += -0.12 * w + 0.22 * h;
        headA = -0.08 * w;
      } else {
        // feu : les deux mains levées, la boule de feu grossit, cercle au sol, puis elle la lance
        const up = smooth(seg(p, 0, 0.3));
        orb = smooth(seg(p, 0.1, 0.85));
        sigil = up;
        throwK = easeOut(seg(p, 0.88, 1));
        farHand = [lerp(-15, -8, up), lerp(-20, -96, up)];
        nearHand = [lerp(24, 12, up), lerp(-20, -94, up)];
        if (throwK) { farHand = [lerp(-8, 30, throwK), lerp(-96, -50, throwK)]; nearHand = [lerp(12, 46, throwK), lerp(-94, -46, throwK)]; }
        wingOpen = lerp(wingOpen, 1.1, up);
        bodyY -= 8 * up * (1 - throwK);
        headA = -0.15 * up + 0.1 * throwK;
      }
    }

    // ---------- Mort ----------
    let cracks = 0;
    let engulf = 0;
    let ash = 0;
    if (D) {
      cracks = smooth(seg(D, 0.05, 0.35));
      engulf = smooth(seg(D, 0.3, 0.65));
      ash = smooth(seg(D, 0.55, 0.95));
      bodyY += Math.sin(t * 45) * 1.5 * cracks * (1 - ash);
      wingOpen = lerp(wingOpen, 1.2, cracks);
      nearHand = [lerp(24, 30, cracks), lerp(-20, -60, cracks)];
      farHand = [lerp(-15, -28, cracks), lerp(-20, -58, cracks)];
      headA = -0.25 * cracks;
      lean = 0;
    }
    const burnt = engulf; // la silhouette noircit
    const tint = (hex) => (burnt > 0 ? mix(hex, '#1a0a08', burnt * 0.85) : hex);

    if (!o.noShadow) shadow(ctx, 34, GROUND, 0.3 * (1 - ash * 0.7));
    // cercle infernal au sol
    if (sigil > 0) hellCircle(ctx, t, sigil, throwK);
    // fouet tombé, qui s'éteint (mort)
    if (D > 0.6) {
      ctx.save(); ctx.globalAlpha *= 1 - seg(D, 0.85, 1) * 0.5;
      whip(ctx, C, [30, GROUND - 2], groundWhip(30, t, 0), t, 1 - seg(D, 0.6, 1), blaze);
      ctx.restore();
    }

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha *= 1 - ash;
    ctx.translate(0, bodyY);
    ctx.translate(0, GROUND); ctx.rotate(lean); ctx.translate(0, -GROUND);

    // ---------- Ailes ----------
    wingPair(ctx, C, OUT, t, wingOpen, wingFlap, blaze, tint, D, false);

    // ---------- Queue ----------
    {
      const n = 26;
      let x = -6, y = 0, a = Math.PI * 0.85;
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        pts.push([x, y]);
        a += -0.055 + Math.sin(t * 3 - u * 4) * 0.055 - mv * 0.01;
        x += Math.cos(a) * 2.1; y += Math.sin(a) * 2.1 - u * 0.7;
      }
      U.chain(ctx, n, (u) => pts[Math.round(u * n)], (u) => 2.6 - u * 1.2, tint(SKIN), OUT, 1.6);
      const [tx, ty] = pts[n];
      const ta = Math.atan2(ty - pts[n - 1][1], tx - pts[n - 1][0]);
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(ta);
      ctx.beginPath(); ctx.moveTo(-2, 0); ctx.bezierCurveTo(2, -9, 12, -7, 10, 0); ctx.bezierCurveTo(12, 7, 2, 9, -2, 0); ctx.closePath();
      fillStroke(ctx, tint(SKIND), OUT, 1.4);
      ctx.restore();
    }

    // ---------- Chevelure (derrière) ----------
    hairBack(ctx, C, t, mv, blaze, hair, tint, D);

    // ---------- Jambes et jupe ----------
    const legs = (far) => {
      const ph = walk + (far ? Math.PI : 0);
      const [sx, sy] = U.stepFoot(ph, 8 * mv, 6 * mv);
      const hip = [far ? -5 : 5, -2];
      const foot = [hip[0] + 2 + sx, GROUND - 4 + sy - bodyY * 0.3];
      const knee = [lerp(hip[0], foot[0], 0.5) + 4, lerp(hip[1], foot[1], 0.48)];
      const col = far ? shade(LATEX, -0.3) : LATEX;
      // cuisse (peau) puis cuissarde
      limb(ctx, hip[0], hip[1], knee[0], knee[1], 5.2, 4.2); fillStroke(ctx, tint(far ? SKIND : SKIN), OUT, 1.6);
      const bootTop = [lerp(hip[0], knee[0], 0.45), lerp(hip[1], knee[1], 0.45)];
      limb(ctx, bootTop[0], bootTop[1], knee[0], knee[1], 5, 4.4); fillStroke(ctx, tint(col), OUT, 1.6);
      limb(ctx, knee[0], knee[1], foot[0], foot[1], 4.4, 3); fillStroke(ctx, tint(col), OUT, 1.6);
      // pied à talon
      ctx.beginPath(); ctx.moveTo(foot[0] - 3, foot[1] - 2); ctx.lineTo(foot[0] + 8, foot[1] + 2); ctx.lineTo(foot[0] + 7, foot[1] + 4); ctx.lineTo(foot[0] - 1, foot[1] + 3); ctx.lineTo(foot[0] - 3, foot[1] + 6); ctx.lineTo(foot[0] - 4, foot[1] + 1); ctx.closePath();
      fillStroke(ctx, tint(col), OUT, 1.4);
      // reflet du latex et liseré d'or
      if (!far) {
        ctx.strokeStyle = 'rgba(220,220,255,.4)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(bootTop[0] + 1, bootTop[1] + 2); ctx.lineTo(foot[0] + 1, foot[1] - 4); ctx.stroke();
      }
      ctx.strokeStyle = tint(gold); ctx.lineWidth = 1.6;
      const ba = Math.atan2(knee[1] - hip[1], knee[0] - hip[0]) + Math.PI / 2;
      ctx.beginPath(); ctx.moveTo(bootTop[0] + Math.cos(ba) * 5, bootTop[1] + Math.sin(ba) * 5); ctx.lineTo(bootTop[0] - Math.cos(ba) * 5, bootTop[1] - Math.sin(ba) * 5); ctx.stroke();
    };
    // pans de jupe en lambeaux (derrière les jambes)
    ctx.beginPath();
    ctx.moveTo(-15, -6);
    for (let i = 0; i <= 6; i++) {
      const x = -17 - mv * 6 + i * 4.5;
      ctx.lineTo(x + Math.sin(t * 3 + i) * 2 - mv * 4, 24 + (i % 2 ? -6 : 4) + Math.sin(t * 2.5 + i * 1.3) * 2);
    }
    ctx.lineTo(13, -6);
    ctx.closePath();
    fillStroke(ctx, tint(C('#2a0812')), OUT, 1.6);
    legs(true);
    legs(false);

    // ---------- Bras lointain (sur la hanche, ou levé) ----------
    arm(ctx, [-12, -45], farHand, tint(SKIND), tint(LATEX), OUT, 1);

    // ---------- Corset ----------
    ctx.beginPath();
    ctx.moveTo(-12, -47); ctx.quadraticCurveTo(0, -42, 12, -47);
    ctx.lineTo(9, -24); ctx.quadraticCurveTo(15, -12, 15, -2); ctx.lineTo(-15, -2); ctx.quadraticCurveTo(-15, -12, -9, -24);
    ctx.closePath();
    const lx = ctx.createLinearGradient(-15, 0, 15, 0);
    lx.addColorStop(0, tint(LATEX)); lx.addColorStop(0.55, tint(C('#3a3046'))); lx.addColorStop(1, tint(LATEX));
    fillStroke(ctx, lx, OUT, 1.8);
    // filigrane d'or
    ctx.strokeStyle = tint(gold); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-9, -24); ctx.quadraticCurveTo(0, -18, 9, -24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-15, -3); ctx.quadraticCurveTo(0, -8, 15, -3); ctx.stroke();
    // laçage
    ctx.strokeStyle = tint(C('#ff4a5a')); ctx.lineWidth = 0.9;
    for (let y = -40; y <= -26; y += 3.5) { ctx.beginPath(); ctx.moveTo(-2.5, y); ctx.lineTo(2.5, y + 2); ctx.moveTo(2.5, y); ctx.lineTo(-2.5, y + 2); ctx.stroke(); }
    // reflet
    ctx.strokeStyle = 'rgba(230,220,255,.35)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(6, -44); ctx.quadraticCurveTo(9, -32, 7, -24); ctx.stroke();
    // col montant et gemme
    ctx.beginPath(); ctx.moveTo(-8, -48); ctx.lineTo(-5, -55); ctx.lineTo(0, -50); ctx.lineTo(5, -55); ctx.lineTo(8, -48); ctx.closePath();
    fillStroke(ctx, tint(LATEX), OUT, 1.2);
    glow(ctx, 0, -45, 10, '#ff2a3a', 0.5 * (1 - burnt));
    ctx.beginPath(); ctx.moveTo(0, -49); ctx.lineTo(3, -45); ctx.lineTo(0, -41); ctx.lineTo(-3, -45); ctx.closePath();
    fillStroke(ctx, tint(C('#ff2a3a')), tint(gold), 1);
    // épaulières à pointes
    for (const k of [-1, 1]) {
      ctx.save(); ctx.translate(k * 13, -46);
      ellipse(ctx, 0, 0, 6, 4.5); fillStroke(ctx, tint(LATEX), OUT, 1.2);
      ctx.beginPath(); ctx.moveTo(k * 1, -3); ctx.lineTo(k * 6, -11); ctx.lineTo(k * 5, -2); ctx.closePath(); fillStroke(ctx, tint(gold), OUT, 1);
      ctx.restore();
    }

    // ---------- Tête ----------
    ctx.save();
    ctx.translate(2, -64);
    ctx.rotate(headA);
    // cou
    limb(ctx, -2, 6, -2, 12, 3, 3.4); fillStroke(ctx, tint(SKIN), OUT, 1.2);
    // visage
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.bezierCurveTo(-10, -13, -2, -16, 3, -15);
    ctx.bezierCurveTo(9, -14, 11, -7, 10, -1);
    ctx.quadraticCurveTo(9, 6, 4, 10);
    ctx.quadraticCurveTo(0, 12, -4, 9);
    ctx.quadraticCurveTo(-9, 4, -9, -4);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 2, -4, 13, tint(SKIN), 0.18, -0.3), OUT, 1.6);
    // yeux, sourcils, lèvres
    const eyeA = D ? 1 - engulf : 1;
    if (eyeA > 0) {
      glow(ctx, 3, -3, 12, eyeCol, 0.45 * eyeA);
      ctx.fillStyle = eyeCol;
      ctx.beginPath(); ctx.ellipse(-1, -3, 2.6, 1.3, -0.25, 0, TAU); ctx.ellipse(7, -3, 2.3, 1.2, 0.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a0204';
      ctx.beginPath(); ctx.ellipse(0, -3, 0.6, 1.2, 0, 0, TAU); ctx.ellipse(7.6, -3, 0.6, 1.1, 0, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-4, -6.5); ctx.lineTo(1.5, -5.2); ctx.moveTo(5, -5.4); ctx.lineTo(10, -6.8); ctx.stroke();
    ctx.fillStyle = tint(C('#4a0610'));
    ctx.beginPath(); ctx.moveTo(0, 5); ctx.quadraticCurveTo(3.5, 3.6, 7, 4.2); ctx.quadraticCurveTo(4, 7, 0, 5); ctx.fill();
    // frange
    ctx.beginPath();
    ctx.moveTo(-11, -2);
    ctx.bezierCurveTo(-13, -16, -2, -21, 6, -18);
    ctx.bezierCurveTo(12, -16, 13, -9, 11, -6);
    ctx.quadraticCurveTo(6, -12, 1, -12);
    ctx.quadraticCurveTo(-5, -11, -7, -4);
    ctx.quadraticCurveTo(-9, 2, -11, -2);
    ctx.closePath();
    fillStroke(ctx, tint(hair), OUT, 1.2);
    ctx.strokeStyle = 'rgba(160,120,200,.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-6, -15); ctx.quadraticCurveTo(0, -18, 6, -16); ctx.stroke();
    // cornes de bélier annelées
    horn(ctx, C, OUT, -5, -12, -1, tint, t);
    horn(ctx, C, OUT, 7, -12, 1, tint, t);
    ctx.restore();

    // ---------- Bras proche et fouet ----------
    let wpts;
    if (crack > 0) wpts = crackWhip(nearHand, crack, reach, t);
    else if (wind > 0) wpts = windWhip(nearHand, wind, t);
    else wpts = restWhip(nearHand, t, bodyY);
    if (!(D > 0.6)) whip(ctx, C, nearHand, wpts, t, 1, blaze);
    arm(ctx, [13, -45], nearHand, tint(SKIN), tint(LATEX), OUT, -1);
    if (crack > 0.3) {
      const [ex, ey] = wpts[wpts.length - 1];
      glow(ctx, ex, ey, 26 * crack, '#ffb347', crack);
      ctx.save(); ctx.strokeStyle = `rgba(255,240,200,${crack})`; ctx.lineWidth = 2;
      for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + t * 5; ctx.beginPath(); ctx.moveTo(ex + Math.cos(a) * 4, ey + Math.sin(a) * 4); ctx.lineTo(ex + Math.cos(a) * 14 * crack, ey + Math.sin(a) * 14 * crack); ctx.stroke(); }
      ctx.restore();
    }

    // ---------- Boule de feu entre ses mains ----------
    if (orb > 0) {
      const ox = lerp((nearHand[0] + farHand[0]) / 2, 120, throwK);
      const oy = lerp((nearHand[1] + farHand[1]) / 2 - 10, -10, throwK);
      fireball(ctx, ox, oy, 8 + orb * 12, t, 1 - throwK * 0.6);
    }

    // ---------- Embrasement ----------
    if (blaze && !D) flames(ctx, t, 0.6, -20, 36, 70);
    // fissures de lave (mort)
    if (cracks > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,170,60,${0.9 * cracks})`;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 7; i++) {
        const x0 = (hash(i) - 0.5) * 24;
        const y0 = -70 + hash(i + 3) * 60;
        const len = 6 + 10 * cracks;
        ctx.beginPath(); ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + (hash(i + 5) - 0.5) * 8, y0 + len * 0.4);
        ctx.lineTo(x0 + (hash(i + 6) - 0.5) * 12, y0 + len);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();

    // ---------- Mort : flammes puis cendres ----------
    if (engulf > 0 && ash < 1) flames(ctx, t, engulf * (1 - ash), -24 + bodyY, 30 + engulf * 10, 90);
    if (ash > 0) {
      ctx.save();
      for (let i = 0; i < 30; i++) {
        const st = hash(i) * 0.5;
        const k = clamp((ash - st) / 0.5);
        if (k <= 0 || k >= 1) continue;
        const x = (hash(i + 2) - 0.5) * 40 + Math.sin(t * 2 + i) * 6 * k;
        const y0 = bodyY - 80 + hash(i + 4) * 120;
        const up = i % 3 === 0;
        const y = up ? y0 - k * 80 : Math.min(GROUND - 2, y0 + k * k * 90);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = up ? '#ffb347' : '#3a2a26';
        ctx.beginPath(); ctx.arc(x, y, up ? 1.8 : 2.4, 0, TAU); ctx.fill();
      }
      ctx.restore();
      // tas de cendres
      ctx.save();
      ctx.globalAlpha = smooth(ash);
      ctx.fillStyle = '#2a201e';
      ctx.beginPath(); ctx.ellipse(0, GROUND - 2, 20 * ash, 5 * ash, 0, Math.PI, 0); ctx.fill();
      glow(ctx, 0, GROUND - 3, 14, '#ff6a1f', 0.4 * (1 - seg(D, 0.9, 1)));
      ctx.restore();
    }
    if (o.dazed && !D) U.dizzy(ctx, 4, bodyY - 100, t, 20, 3);
  }

  // Ailes de chauve-souris : doigts osseux, membrane festonnée, nervures de braise
  function wingPair(ctx, C, OUT, t, open, flap, blaze, tint, D) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 5, -48);
      const s = side < 0 ? -1 : 1;
      const far = side < 0;
      ctx.rotate(s * (0.15 - flap) - (far ? 0.1 : 0));
      const k = 0.55 + open * 0.55;
      ctx.scale(s * k * (far ? 0.85 : 1), k);
      const tips = [[62, -50], [72, -18], [62, 10], [40, 22]];
      // membrane
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(22, -26); ctx.lineTo(tips[0][0], tips[0][1]);
      for (let i = 1; i < tips.length; i++) {
        const [px, py] = tips[i - 1];
        const [x, y] = tips[i];
        ctx.quadraticCurveTo((px + x) / 2 - 10, (py + y) / 2 - 2, x, y);
      }
      ctx.quadraticCurveTo(18, 16, 4, 12);
      ctx.closePath();
      const g = ctx.createRadialGradient(10, -10, 4, 30, -10, 80);
      g.addColorStop(0, tint(C(far ? '#2a0610' : '#4a0a18'))); g.addColorStop(1, tint(C(far ? '#14030a' : '#24050e')));
      fillStroke(ctx, g, OUT, 1.8 / k);
      // os
      ctx.strokeStyle = tint(C('#5a1a22')); ctx.lineWidth = 2.6 / k;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(22, -26); ctx.lineTo(tips[0][0], tips[0][1]); ctx.stroke();
      for (let i = 1; i < tips.length; i++) { ctx.beginPath(); ctx.moveTo(22, -26); ctx.lineTo(tips[i][0], tips[i][1]); ctx.stroke(); }
      // griffe
      ctx.fillStyle = tint(C('#e8d8c0'));
      ctx.beginPath(); ctx.moveTo(20, -27); ctx.lineTo(16, -36); ctx.lineTo(25, -28); ctx.closePath(); ctx.fill();
      // nervures de braise
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(255,${blaze ? 140 : 90},40,${(blaze ? 0.7 : 0.35) + Math.sin(t * 4 + side) * 0.1})`;
      ctx.lineWidth = 1.2 / k;
      for (let i = 1; i < tips.length; i++) {
        const [x, y] = tips[i];
        ctx.beginPath(); ctx.moveTo(lerp(22, x, 0.3), lerp(-26, y, 0.3)); ctx.quadraticCurveTo(lerp(22, x, 0.6) + 4, lerp(-26, y, 0.6) - 4, lerp(22, x, 0.9), lerp(-26, y, 0.9)); ctx.stroke();
      }
      ctx.restore();
      if (blaze && !D) {
        // bords en flammes
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < tips.length; i++) {
          const [x, y] = tips[i];
          const f = 6 + Math.sin(t * 12 + i * 2) * 3;
          ctx.fillStyle = 'rgba(255,120,30,.55)';
          ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.quadraticCurveTo(x, y - f * 2, x + 4, y); ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // Longue chevelure derrière le dos, pointes en feu
  function hairBack(ctx, C, t, mv, blaze, hair, tint, D) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const sw = Math.sin(t * 2.2 + i * 0.9) * (4 + i) - mv * (10 + i * 4);
      const x0 = -6 + i * 3;
      const len = 46 + i * 6;
      ctx.beginPath();
      ctx.moveTo(x0 - 5, -76);
      ctx.bezierCurveTo(x0 - 14, -60, x0 - 10 + sw * 0.5, -40, x0 - 8 + sw, -76 + len);
      ctx.quadraticCurveTo(x0 - 2 + sw, -76 + len - 6, x0 + 4, -62);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -76, 0, -76 + len);
      g.addColorStop(0, tint(hair)); g.addColorStop(0.72, tint(hair)); g.addColorStop(1, D ? tint(hair) : blaze ? '#ffb347' : '#a8241c');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1; ctx.stroke();
      if (!D) {
        // flammèches au bout
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fx = x0 - 8 + sw, fy = -76 + len;
        const f = (blaze ? 9 : 5) + Math.sin(t * 14 + i * 3) * 2;
        ctx.fillStyle = `rgba(255,${blaze ? 170 : 110},40,.6)`;
        ctx.beginPath(); ctx.moveTo(fx - 3, fy - 2); ctx.quadraticCurveTo(fx - 1 - mv * 6, fy + f, fx + 3, fy - 2); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Corne : épaisse à la base, elle part sur le côté puis se relève en croissant, anneaux en relief, pointe claire
  function horn(ctx, C, OUT, x, y, side, tint, t) {
    const n = 14;
    const pts = [];
    const far = side < 0;
    let px = x, py = y;
    let a = side > 0 ? -0.55 : -Math.PI + 0.55;
    for (let i = 0; i <= n; i++) {
      pts.push([px, py]);
      a += side > 0 ? -0.1 : 0.1;
      const st = far ? 1.6 : 1.9;
      px += Math.cos(a) * st; py += Math.sin(a) * st;
    }
    const P = U.chain(ctx, n, (u) => pts[Math.round(u * n)], (u) => 3.6 - u * 2.9,
      (u) => tint(mix(far ? '#2a1c22' : '#4a3640', '#c8b4b8', Math.pow(u, 1.6))), OUT, 1.2);
    ctx.strokeStyle = tint('#1a0e12'); ctx.lineWidth = 0.7;
    for (let i = 2; i < P.length - 4; i += 3) { const [qx, qy, r] = P[i]; ctx.beginPath(); ctx.arc(qx, qy, r * 0.9, 0.3, Math.PI - 0.3); ctx.stroke(); }
  }

  // Bras : épaule → main gantée (gant noir jusqu'au coude)
  function arm(ctx, sh, h, skin, glove, OUT, bend) {
    const [ex, ey] = ik(sh[0], sh[1], h[0], h[1], 15, 15, bend);
    limb(ctx, sh[0], sh[1], ex, ey, 3.4, 3); fillStroke(ctx, skin, OUT, 1.4);
    limb(ctx, ex, ey, h[0], h[1], 3.2, 2.6); fillStroke(ctx, glove, OUT, 1.4);
    ellipse(ctx, h[0], h[1], 3.4, 3.4); fillStroke(ctx, glove, OUT, 1.2);
  }

  // Formes du fouet (liste de points depuis la main)
  function restWhip(h, t, bodyY) {
    const P = [[h[0], h[1]]];
    let x = h[0], y = h[1];
    for (let i = 1; i <= 18; i++) {
      x += Math.sin(t * 1.6 + i * 0.35) * 1.6 + 0.6;
      y += 3.4;
      if (y > GROUND - 2 - bodyY) { y = GROUND - 2 - bodyY; x += 2.6; }
      P.push([x, y]);
    }
    return P;
  }
  function groundWhip(x0, t, k) {
    const P = [];
    for (let i = 0; i <= 18; i++) P.push([x0 + i * 3.6, GROUND - 2 + Math.sin(i * 0.9) * 2]);
    return P;
  }
  function windWhip(h, k, t) {
    // le fouet traîne derrière et au-dessus, en vague
    const P = [[h[0], h[1]]];
    let x = h[0], y = h[1];
    for (let i = 1; i <= 18; i++) {
      const u = i / 18;
      const a = lerp(Math.PI / 2, Math.PI * 1.05, k) + u * 0.9 * k + Math.sin(t * 8 - u * 5) * 0.25;
      x += Math.cos(a) * 3.6; y += Math.sin(a) * 3.6;
      P.push([x, y]);
    }
    return P;
  }
  function crackWhip(h, k, reach, t) {
    // claqué : il se déroule loin devant, une vague court jusqu'au bout
    const P = [[h[0], h[1]]];
    let x = h[0], y = h[1];
    const step = (3.6 + 3.4 * k) * reach;
    for (let i = 1; i <= 18; i++) {
      const u = i / 18;
      const a = 0.25 - u * 0.3 + Math.sin(u * 7 - k * 9) * 0.35 * (1 - k * 0.6);
      x += Math.cos(a) * step; y += Math.sin(a) * step;
      P.push([x, y]);
    }
    return P;
  }
  function whip(ctx, C, h, P, t, heat, blaze) {
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const path = () => { ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]); };
    path(); ctx.strokeStyle = C('#1a0806'); ctx.lineWidth = 4; ctx.stroke();
    path(); ctx.strokeStyle = C('#5a2410'); ctx.lineWidth = 2.4; ctx.stroke();
    if (heat > 0) {
      ctx.globalCompositeOperation = 'lighter';
      path(); ctx.strokeStyle = `rgba(255,${blaze ? 170 : 120},40,${0.6 * heat})`; ctx.lineWidth = 1.4; ctx.stroke();
      const [ex, ey] = P[P.length - 1];
      glow(ctx, ex, ey, 10, '#ff8a2a', 0.7 * heat);
      // braises le long du fouet
      for (let i = 0; i < 4; i++) {
        const j = Math.floor(((t * 3 + i * 0.25) % 1) * (P.length - 1));
        const [px, py] = P[j];
        const k = (t * 2 + i * 0.3) % 1;
        ctx.fillStyle = `rgba(255,170,60,${(1 - k) * heat})`;
        ctx.beginPath(); ctx.arc(px, py - k * 12, 1.4, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }

  function fireball(ctx, x, y, r, t, a) {
    glow(ctx, x, y, r * 2.4, '#ff6a1f', a);
    ctx.save();
    ctx.globalAlpha *= a;
    const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.2, 1, x, y, r);
    g.addColorStop(0, '#fff6d0'); g.addColorStop(0.4, '#ffb347'); g.addColorStop(1, 'rgba(255,60,20,0.2)');
    ctx.fillStyle = g;
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const an = (i / 16) * TAU;
      const rr2 = r * (1 + Math.sin(an * 3 + t * 10) * 0.12);
      ctx.lineTo(x + Math.cos(an) * rr2, y + Math.sin(an) * rr2);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Langues de feu qui montent autour d'elle
  function flames(ctx, t, k, cy, w, h) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const x = (i / 8 - 0.5) * w * 2;
      const f = (0.5 + hash(i) * 0.5) * h * k * (0.8 + Math.sin(t * 9 + i * 1.7) * 0.2);
      const base = cy + 50;
      const g = ctx.createLinearGradient(0, base, 0, base - f);
      g.addColorStop(0, `rgba(255,90,20,${0.55 * k})`); g.addColorStop(1, 'rgba(255,200,80,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - 8, base); ctx.quadraticCurveTo(x + Math.sin(t * 7 + i) * 6, base - f * 0.6, x + Math.sin(t * 5 + i) * 4, base - f); ctx.quadraticCurveTo(x + 4, base - f * 0.5, x + 8, base); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Cercle infernal au sol (sorts de feu)
  function hellCircle(ctx, t, k, throwK) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(0, GROUND - 2);
    ctx.scale(1, 0.3);
    const r = 46 * k;
    ctx.strokeStyle = `rgba(255,90,30,${0.7 * k * (1 - throwK)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, TAU); ctx.stroke();
    // étoile à cinq branches qui tourne
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const a = t * 0.8 + (i * 2 * TAU) / 5 - Math.PI / 2;
      const px = Math.cos(a) * r * 0.8, py = Math.sin(a) * r * 0.8;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  window.BossArt.daedra = daedra;
})();

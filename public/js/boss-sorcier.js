/*
 * Malvorath le Magicien des ténèbres (et ses illusions) : grande silhouette qui lévite, robe violette à broderies d'or
 * et runes lumineuses, bas de robe en lambeaux qui se perd dans une brume violette, haut col pointu, capuche recourbée
 * qui cache le visage (seuls les yeux brillent), longue barbe tressée d'anneaux, mains osseuses, bâton tordu tenant
 * un orbe entouré de runes qui tournent.
 * Animations : lévitation, glissade (penché, robe traînante), coup de bâton (orbe qui éclate), pics d'ombre (cast spike :
 * bras levés, cercle magique sous lui), nova (énergie aspirée puis relâchée), rage (yeux rouges, flammes d'ombre),
 * mort (l'orbe se fissure, la robe se vide et s'envole en fumée, la capuche retombe).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 42;

  function sorcier(ctx, o) {
    const A = U.anim(o, 140);
    const t = A.t;
    const D = A.dying;
    const angry = A.phase > 0 || A.enraged;
    const C = U.palette(o);
    const OUT = C('#0c0512');
    const robe = C('#4b2380');
    const robeD = C('#24103f');
    const gold = C('#d8b04a');
    const bone = C('#cfc3d6');
    const magic = A.enraged || A.phase >= 2 ? '#ff4fd0' : '#b46bff';
    const eyeCol = A.enraged ? '#ff5a7a' : '#e7b8ff';

    // ---------- Pose ----------
    const mv = A.move;
    const float = Math.sin(t * 2.2 + A.seed) * 4;
    let bodyY = float - 6;
    let lean = mv * 0.14;
    let staff = [22, -4, 0.12]; // main du bâton (x, y) et inclinaison
    let freeHand = [-20, -4];
    let orbPow = 0.6 + Math.sin(t * 5) * 0.15;
    let circle = 0; // cercle magique sous ses pieds
    let nova = 0;
    let headA = 0;
    let robeFlare = mv; // robe qui traîne en arrière

    const S = U.strike(A, 0.45, 0.6);
    if (S.k > 0) {
      // coup de bâton : il le ramène, puis le pointe vers l'avant, l'orbe éclate
      staff = [lerp(lerp(22, 6, S.wind), 42, S.hit), lerp(lerp(-4, -22, S.wind), -12, S.hit), lerp(lerp(0.12, -0.5, S.wind), 0.95, S.hit)];
      if (S.rec) staff = staff.map((v, i) => lerp(v, [22, -4, 0.12][i], S.rec));
      orbPow += S.hit * (1 - S.rec) * 1.4;
      freeHand = [lerp(-20, -30, S.wind), lerp(-4, -24, S.wind)];
      lean += 0.1 * S.hit * (1 - S.rec);
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      const up = smooth(seg(p, 0, 0.35));
      if (cast.kind === 'nova') {
        // l'énergie est aspirée (bras croisés), puis relâchée d'un coup
        const pull = smooth(seg(p, 0, 0.85));
        const rel = easeOut(seg(p, 0.88, 1));
        staff = [lerp(22, 6, pull), lerp(-4, -10, pull), lerp(0.12, -0.2, pull)];
        freeHand = [lerp(-20, 8, pull), lerp(-4, -14, pull)];
        if (rel) { staff = [lerp(staff[0], 36, rel), lerp(staff[1], -30, rel), lerp(staff[2], 0.6, rel)]; freeHand = [lerp(freeHand[0], -40, rel), lerp(freeHand[1], -30, rel)]; }
        nova = pull * (1 - rel) + rel;
        orbPow += pull * 0.8;
        bodyY -= 6 * pull;
      } else {
        // pics d'ombre et autres sorts : bâton et main levés, cercle magique
        staff = [lerp(22, 18, up), lerp(-4, -38, up), lerp(0.12, -0.05, up)];
        freeHand = [lerp(-20, -26, up), lerp(-4, -40, up)];
        circle = up;
        orbPow += up * 0.9 + (p > 0.85 ? Math.sin(t * 40) * 0.3 : 0);
        headA = -0.12 * up;
        bodyY -= 8 * up;
      }
    }
    if (angry) orbPow += 0.2;

    // ---------- Mort ----------
    let fade = 1;
    let robeShrink = 0;
    let hoodFall = 0;
    if (D) {
      const shake = seg(D, 0, 0.35);
      const collapse = easeIn(seg(D, 0.3, 0.75));
      bodyY = float * (1 - collapse) - 6 + Math.sin(t * 50) * 2 * shake * (1 - collapse);
      staff = [lerp(22, 30, shake), lerp(-4, -20, shake), lerp(0.12, -0.6, shake)];
      freeHand = [-26, -30 * shake];
      headA = -0.3 * shake;
      robeShrink = collapse;
      orbPow = 1.2 + shake * 1.6;
      fade = 1 - seg(D, 0.55, 0.9);
      hoodFall = seg(D, 0.55, 0.85);
    }

    // ombre (il lévite : petite et douce)
    if (!o.noShadow) shadow(ctx, 30 - float * 0.8, GROUND, 0.3 * (D ? 1 - seg(D, 0.6, 1) * 0.5 : 1));

    // cercle magique au sol
    if (circle > 0) magicCircle(ctx, 0, GROUND - 2, 46 * circle + 8, t, magic, circle);

    // brume violette sous la robe
    if (!D || D < 0.9) {
      U.rising(ctx, t * 0.7, 8, (k, i, r) => {
        const x = -24 + hash(i * 3) * 48 + Math.sin(t * 2 + i) * 4 - mv * 20 * k;
        const y = 32 + bodyY - k * 22;
        ctx.fillStyle = rgba(mix('#6a2aa8', magic, 0.3), 0.28 * (1 - k) * fade);
        ctx.beginPath(); ctx.arc(x, y, 5 + k * 9, 0, TAU); ctx.fill();
      });
    }
    // flammes d'ombre (rage)
    if (angry && !D) {
      U.rising(ctx, t * 1.2, 9, (k, i, r) => {
        const x = -30 + hash(i * 9) * 60;
        ctx.fillStyle = rgba(magic, 0.35 * (1 - k));
        ctx.beginPath(); ctx.ellipse(x + r * 6 * k, 20 + bodyY - k * 90, 3 + (1 - k) * 4, 6 + (1 - k) * 6, 0, 0, TAU); ctx.fill();
      });
    }

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.translate(0, bodyY);
    ctx.rotate(lean);
    ctx.globalAlpha *= fade;

    // ---------- Cape (derrière) ----------
    const wave = Math.sin(t * 2.6) * 5;
    const sq = 1 - robeShrink;
    ctx.beginPath();
    ctx.moveTo(-14, -40);
    ctx.bezierCurveTo(-36, -20, -40 - robeFlare * 14, 10, -36 - robeFlare * 22 + wave, 40 * sq);
    ctx.lineTo(-20 - robeFlare * 12, 34 * sq + wave * 0.3);
    ctx.lineTo(-6, 42 * sq);
    ctx.lineTo(8, 36 * sq);
    ctx.lineTo(24, 40 * sq);
    ctx.bezierCurveTo(30, 10, 28, -20, 14, -40);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, -10, -10, 50, C('#1c0b30'), 0.1, -0.3), OUT, 2.2);
    // doublure rouge sombre visible quand elle flotte
    ctx.fillStyle = rgba(C('#6a1030'), 0.6);
    ctx.beginPath(); ctx.moveTo(-30 - robeFlare * 10, 10); ctx.quadraticCurveTo(-36 - robeFlare * 20 + wave, 30, -34 - robeFlare * 22 + wave, 40 * sq); ctx.lineTo(-22 - robeFlare * 12, 34 * sq); ctx.closePath(); ctx.fill();

    // ---------- Bras arrière (main libre) ----------
    const shB = [-12, -28];
    const [ebx, eby] = ik(shB[0], shB[1], freeHand[0], freeHand[1], 16, 16, 1);
    limb(ctx, shB[0], shB[1], ebx, eby, 7, 6); fillStroke(ctx, robeD, OUT, 2);
    limb(ctx, ebx, eby, freeHand[0], freeHand[1], 6, 8); fillStroke(ctx, robeD, OUT, 2);
    claw(ctx, freeHand[0], freeHand[1], bone, OUT, t, magic, circle + nova);

    // ---------- Robe ----------
    ctx.beginPath();
    ctx.moveTo(-14, -36);
    ctx.lineTo(14, -36);
    ctx.bezierCurveTo(20, -10, 26, 14, 28, 36 * sq);
    // bas en lambeaux
    const hem = [[28, 36], [20, 30], [14, 40], [6, 32], [-2, 42], [-10, 33], [-18, 40], [-26, 31]];
    for (const [hx, hy] of hem) ctx.lineTo(hx - robeFlare * (hx < 0 ? 8 : 4) + Math.sin(t * 3 + hx) * 1.5, hy * sq + Math.sin(t * 3 + hx * 0.3) * 1.5);
    ctx.bezierCurveTo(-26, 10, -20, -12, -14, -36);
    ctx.closePath();
    const rg = ctx.createLinearGradient(0, -36, 0, 44);
    rg.addColorStop(0, shade(robe, 0.1)); rg.addColorStop(0.6, robe); rg.addColorStop(1, robeD);
    fillStroke(ctx, rg, OUT, 2.2);
    // plis
    ctx.strokeStyle = rgba('#12061f', 0.45); ctx.lineWidth = 1.6;
    for (const x of [-12, -2, 10]) { ctx.beginPath(); ctx.moveTo(x * 0.6, -26); ctx.quadraticCurveTo(x + 2, 6, x * 1.3, 34 * sq); ctx.stroke(); }
    // bande dorée et runes qui luisent
    ctx.strokeStyle = gold; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(2, -34); ctx.bezierCurveTo(4, -8, 6, 12, 4, 38 * sq); ctx.stroke();
    ctx.save();
    ctx.shadowColor = magic; ctx.shadowBlur = 6 + orbPow * 4;
    ctx.fillStyle = rgba(mix('#e7c8ff', magic, 0.4), 0.55 + Math.sin(t * 3) * 0.2);
    for (let i = 0; i < 4; i++) rune(ctx, -12 + (i % 2) * 22, -8 + i * 11, 3.2, i);
    ctx.restore();
    // ceinture et fermoir
    rr(ctx, -17, -6, 34, 6, 2); fillStroke(ctx, C('#3a1c10'), OUT, 1.5);
    ctx.save(); ctx.translate(2, -3);
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(5, 0); ctx.lineTo(0, 6); ctx.lineTo(-5, 0); ctx.closePath();
    fillStroke(ctx, volume(ctx, 0, 0, 6, gold), OUT, 1.2);
    ctx.fillStyle = C(magic); ellipse(ctx, 0, 0, 1.8, 1.8); ctx.fill();
    ctx.restore();

    // ---------- Col haut pointu ----------
    ctx.beginPath();
    ctx.moveTo(-22, -30); ctx.lineTo(-28, -56); ctx.lineTo(-12, -40); ctx.lineTo(0, -46); ctx.lineTo(12, -40); ctx.lineTo(24, -54); ctx.lineTo(20, -30); ctx.closePath();
    fillStroke(ctx, volume(ctx, 0, -40, 24, C('#2e1450')), OUT, 2);
    ctx.strokeStyle = gold; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-26, -53); ctx.lineTo(-12, -38); ctx.moveTo(22, -51); ctx.lineTo(12, -38); ctx.stroke();

    // ---------- Tête : capuche, visage dans l'ombre, barbe ----------
    ctx.save();
    ctx.translate(2, -48);
    ctx.rotate(headA);
    if (hoodFall) ctx.globalAlpha *= 1 - hoodFall;
    // barbe tressée (sous la capuche)
    const bs = Math.sin(t * 1.8) * 2;
    ctx.beginPath();
    ctx.moveTo(-8, 2); ctx.quadraticCurveTo(-10, 18, -2 + bs, 34); ctx.lineTo(2 + bs, 44); ctx.lineTo(5 + bs, 34); ctx.quadraticCurveTo(12, 18, 10, 2); ctx.closePath();
    fillStroke(ctx, volume(ctx, 0, 16, 18, C('#aaa3b8'), 0.25, -0.3), OUT, 1.6);
    ctx.strokeStyle = rgba('#5a5468', 0.6); ctx.lineWidth = 1;
    for (const y of [10, 18, 26]) { ctx.beginPath(); ctx.moveTo(-5, y); ctx.quadraticCurveTo(1, y + 4, 7, y); ctx.stroke(); }
    for (const y of [22, 32]) { rr(ctx, -3 + bs * (y / 34), y, 8, 3, 1.5); fillStroke(ctx, gold, OUT, 0.8); }
    // capuche recourbée
    ctx.beginPath();
    ctx.moveTo(-17, 6);
    ctx.bezierCurveTo(-22, -16, -12, -30, 2, -32);
    ctx.bezierCurveTo(10, -40, 18, -50, 30 + Math.sin(t * 1.5) * 2, -56);
    ctx.bezierCurveTo(22, -44, 20, -34, 20, -22);
    ctx.bezierCurveTo(22, -10, 20, 0, 17, 6);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 0, -14, 26, C('#341660')), OUT, 2.2);
    // bord de la capuche doré
    ctx.strokeStyle = gold; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(-14, 4); ctx.bezierCurveTo(-16, -12, -6, -20, 4, -20); ctx.bezierCurveTo(14, -20, 18, -8, 14, 4); ctx.stroke();
    // ouverture sombre
    ctx.beginPath(); ctx.moveTo(-12, 4); ctx.bezierCurveTo(-13, -10, -5, -17, 4, -17); ctx.bezierCurveTo(12, -17, 15, -6, 12, 4); ctx.quadraticCurveTo(0, 8, -12, 4); ctx.closePath();
    const hg = ctx.createRadialGradient(2, -4, 1, 2, -4, 16);
    hg.addColorStop(0, '#000'); hg.addColorStop(1, '#1a0a2a');
    ctx.fillStyle = hg; ctx.fill();
    // yeux lumineux (clignent)
    const blink = ((t + 0.7) % 5) < 0.1 ? 0.2 : 1;
    glow(ctx, 2, -6, 14 + orbPow * 4, eyeCol, 0.7);
    ctx.fillStyle = eyeCol;
    for (const ex of [-3, 7]) { ellipse(ctx, ex, -6, 2.6, 1.6 * blink, ex < 0 ? -0.2 : 0.2); ctx.fill(); }
    ctx.restore();

    // ---------- Bras avant + bâton ----------
    const shF = [12, -30];
    const [sx, sy, sa] = staff;
    drawStaff(ctx, C, OUT, sx, sy, sa, t, orbPow, magic, D);
    const [efx, efy] = ik(shF[0], shF[1], sx, sy, 16, 16, 1);
    limb(ctx, shF[0], shF[1], efx, efy, 8, 7); fillStroke(ctx, volume(ctx, shF[0], shF[1], 14, robe), OUT, 2);
    limb(ctx, efx, efy, sx, sy, 7, 9); fillStroke(ctx, robe, OUT, 2);
    // manchette dorée
    ctx.strokeStyle = gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx + (efx - sx) * 0.3, sy + (efy - sy) * 0.3, 7, 0, TAU); ctx.stroke();
    // doigts osseux sur le bâton
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(sa);
    for (let i = 0; i < 4; i++) { rr(ctx, -5, -4 + i * 2.6, 9, 2.4, 1.2); fillStroke(ctx, bone, OUT, 0.8); }
    ctx.restore();

    // nova : anneau d'énergie
    if (nova > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const r = 20 + nova * 40;
      ctx.strokeStyle = rgba(magic, 0.6 * nova);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -10, r, 0, TAU); ctx.stroke();
      // particules aspirées
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + t * 2;
        const d = (1 - ((t * 1.5 + i / 10) % 1)) * 70;
        ctx.fillStyle = rgba(magic, 0.7 * nova);
        ctx.beginPath(); ctx.arc(Math.cos(a) * d, -10 + Math.sin(a) * d * 0.7, 2, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    // ---------- Mort : la robe se vide en fumée, la capuche tombe au sol ----------
    if (D) {
      if (D > 0.4) {
        U.rising(ctx, t * 0.8, 14, (k, i, r) => {
          const a = k * 6 + i;
          const x = Math.cos(a) * (10 + k * 30) + r * 6;
          const y = bodyY - 10 - k * 120 * seg(D, 0.4, 1);
          ctx.fillStyle = rgba(i % 3 ? '#6a2aa8' : magic, 0.45 * (1 - k) * (1 - seg(D, 0.85, 1)));
          ctx.beginPath(); ctx.arc(x, y, 4 + k * 10, 0, TAU); ctx.fill();
        });
      }
      if (hoodFall > 0) {
        ctx.save();
        ctx.translate(lerp(2, 26, hoodFall), lerp(-54, GROUND - 6, easeIn(hoodFall)));
        ctx.rotate(hoodFall * 1.4);
        ctx.beginPath(); ctx.moveTo(-16, 6); ctx.bezierCurveTo(-20, -12, -10, -26, 2, -26); ctx.bezierCurveTo(12, -34, 18, -40, 28, -44); ctx.bezierCurveTo(20, -32, 20, -20, 18, 6); ctx.closePath();
        fillStroke(ctx, C('#341660'), OUT, 2);
        ctx.restore();
      }
    }
  }

  // Main osseuse aux longs doigts ; une étincelle magique quand elle lance un sort
  function claw(ctx, x, y, bone, OUT, t, magic, pow) {
    ctx.save();
    ctx.translate(x, y);
    if (pow > 0) glow(ctx, 0, -4, 12 + pow * 10, magic, pow);
    ellipse(ctx, 0, 0, 4.5, 4); fillStroke(ctx, bone, OUT, 1.2);
    ctx.strokeStyle = OUT; ctx.lineWidth = 3;
    const curl = pow > 0 ? -0.5 : 0.3;
    for (let i = 0; i < 4; i++) {
      const a = -Math.PI / 2 - 0.6 + i * 0.4;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
      const mx = Math.cos(a) * 8;
      const my = Math.sin(a) * 8;
      ctx.lineTo(mx, my); ctx.lineTo(mx + Math.cos(a + curl) * 5, my + Math.sin(a + curl) * 5);
      ctx.stroke();
    }
    ctx.strokeStyle = bone; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i++) {
      const a = -Math.PI / 2 - 0.6 + i * 0.4;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
      const mx = Math.cos(a) * 8;
      const my = Math.sin(a) * 8;
      ctx.lineTo(mx, my); ctx.lineTo(mx + Math.cos(a + curl) * 5, my + Math.sin(a + curl) * 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bâton tordu, griffe en croissant et orbe entouré de runes
  function drawStaff(ctx, C, OUT, x, y, a, t, pow, magic, D) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    // manche torsadé
    ctx.beginPath();
    ctx.moveTo(-2.5, 34);
    for (let k = 0; k <= 10; k++) ctx.lineTo(-2.5 + Math.sin(k * 1.3) * 1.2, 34 - k * 9.4);
    for (let k = 10; k >= 0; k--) ctx.lineTo(2.5 + Math.sin(k * 1.3) * 1.2, 34 - k * 9.4);
    ctx.closePath();
    fillStroke(ctx, C('#3d2414'), OUT, 1.8);
    ctx.strokeStyle = rgba('#7a4a28', 0.6); ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(-2, 28 - k * 14); ctx.lineTo(2, 22 - k * 14); ctx.stroke(); }
    // griffe en croissant
    ctx.beginPath();
    ctx.moveTo(-3, -58);
    ctx.bezierCurveTo(-18, -64, -18, -84, -6, -92);
    ctx.quadraticCurveTo(-12, -80, -8, -70);
    ctx.quadraticCurveTo(0, -64, 8, -70);
    ctx.quadraticCurveTo(12, -80, 6, -92);
    ctx.bezierCurveTo(18, -84, 18, -64, 3, -58);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 0, -72, 16, C('#4a2c18')), OUT, 1.8);
    // orbe
    const oy = -78;
    const cracked = D > 0.1;
    glow(ctx, 0, oy, 18 + pow * 16, magic, Math.min(1, 0.5 + pow * 0.4));
    const og = ctx.createRadialGradient(-3, oy - 3, 1, 0, oy, 9);
    og.addColorStop(0, '#ffffff');
    og.addColorStop(0.35, mix('#e0b0ff', magic, 0.3));
    og.addColorStop(1, mix('#5a1aa0', magic, 0.2));
    ctx.fillStyle = og;
    ctx.beginPath(); ctx.arc(0, oy, 9, 0, TAU); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.2; ctx.stroke();
    if (cracked) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-5, oy - 6); ctx.lineTo(-1, oy - 1); ctx.lineTo(-4, oy + 3); ctx.moveTo(-1, oy - 1); ctx.lineTo(4, oy + 1); ctx.lineTo(6, oy + 6); ctx.stroke();
    }
    // runes en orbite
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(magic, 0.8);
    for (let i = 0; i < 3; i++) {
      const ang = t * 1.8 + (i / 3) * TAU;
      const rx = Math.cos(ang) * (16 + pow * 3);
      const ry = Math.sin(ang) * 6;
      ctx.globalAlpha = Math.sin(ang) > 0 ? 1 : 0.5;
      rune(ctx, rx, oy + ry, 2.6, i + 3);
    }
    ctx.restore();
    ctx.restore();
  }

  // Petite rune (glyphe) : quatre formes simples
  function rune(ctx, x, y, s, n) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    switch (n % 4) {
      case 0: ctx.moveTo(-s, s); ctx.lineTo(0, -s); ctx.lineTo(s, s); ctx.lineTo(-s * 0.4, 0); break;
      case 1: ctx.moveTo(0, -s); ctx.lineTo(0, s); ctx.moveTo(-s, -s * 0.3); ctx.lineTo(s, s * 0.3); break;
      case 2: ctx.arc(0, 0, s * 0.8, 0, TAU); ctx.moveTo(-s, 0); ctx.lineTo(s, 0); break;
      default: ctx.moveTo(-s, -s); ctx.lineTo(s, -s); ctx.lineTo(-s, s); ctx.lineTo(s, s);
    }
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = ctx.fillStyle;
    ctx.stroke();
    ctx.restore();
  }

  // Cercle magique au sol (vu en perspective), qui tourne
  function magicCircle(ctx, x, y, r, t, color, k) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.32);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(color, 0.75 * k);
    ctx.fillStyle = rgba(color, 0.75 * k);
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, TAU); ctx.stroke();
    ctx.rotate(t * 0.8);
    // étoile à cinq branches
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) { const a = (i * 2 * TAU) / 5 - Math.PI / 2; const px = Math.cos(a) * r * 0.78; const py = Math.sin(a) * r * 0.78; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.stroke();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; rune(ctx, Math.cos(a) * r * 0.89, Math.sin(a) * r * 0.89, 3.5, i); }
    ctx.restore();
    glow(ctx, x, y - 4, r * 0.9, color, 0.5 * k);
  }

  window.BossArt.sorcier = sorcier;
})();

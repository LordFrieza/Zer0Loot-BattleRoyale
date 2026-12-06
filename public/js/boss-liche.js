/*
 * Givrenoire la Liche : un squelette couronné de glace qui lévite dans une robe bleu nuit déchirée, bordée de givre.
 * La robe ouverte laisse voir la cage thoracique et, dedans, le phylactère (un cristal d'âme) qui bat comme un cœur.
 * Épaulières de cristaux, crâne fissuré aux orbites d'où s'échappent des flammes froides, mâchoire qui claque,
 * bras osseux et bâton d'os surmonté d'un crâne gelé et d'un grand cristal flottant. Éclats de glace en orbite
 * dès la phase 2, flammes d'âme vertes à la phase des morts relevés, magie rose en rage.
 * Animations : lévitation, glissade (robe qui traîne, brume), coup de bâton (croissant de glace), nova (les éclats se
 * resserrent puis explosent), aspiration d'âmes (cast soul : main tendue, volutes aspirées), piège de givre (bâton
 * planté, pics de glace qui poussent), mort (le phylactère se fissure et éclate, la robe s'affaisse en un tas d'os,
 * le crâne roule, la couronne se brise).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 44;

  function liche(ctx, o) {
    const A = U.anim(o, 140);
    const t = A.t;
    const D = A.dying;
    const angry = A.phase > 0 || A.enraged;
    const C = U.palette(o);
    const OUT = C('#071220');
    const robe = C('#22406e');
    const robeD = C('#0b1630');
    const ice = C('#c6f2ff');
    const iceD = C('#5fb2e0');
    const bone = C('#e4ecf0');
    const boneD = C('#8fa3b2');
    const soul = A.enraged ? '#ff7ad0' : A.phase >= 2 ? '#7dffb0' : '#7fe8ff';

    // ---------- Pose ----------
    const mv = A.move;
    let bodyY = Math.sin(t * 2 + A.seed) * 4 - 8;
    let lean = mv * 0.12;
    let staff = [28, 4, 0.12]; // main du bâton et inclinaison
    let free = [-22, 0];
    let pow = 0.55 + Math.sin(t * 4) * 0.15;
    let jaw = Math.max(0, Math.sin(t * 1.3 + 1)) > 0.97 ? 0.5 : 0.05; // claquement de temps en temps
    let ring = A.phase >= 1 ? 1 : 0; // éclats en orbite
    let ringR = 46;
    let gather = 0;
    let release = 0;
    let soulPull = 0;
    let trap = 0;
    let slash = 0;
    let headA = 0;

    const S = U.strike(A, 0.45, 0.6);
    if (S.k > 0) {
      // coup de bâton : levé derrière, puis abattu en arc, un croissant de glace suit la pointe
      const rest = [28, 4, 0.12];
      staff = [lerp(lerp(28, 6, S.wind), 40, S.hit), lerp(lerp(4, -30, S.wind), -2, S.hit), lerp(lerp(0.12, -0.8, S.wind), 1.1, S.hit)];
      if (S.rec) staff = staff.map((v, i) => lerp(v, rest[i], S.rec));
      slash = S.hit * (1 - S.rec);
      pow += slash;
      jaw = Math.max(jaw, 0.3 * S.hit * (1 - S.rec));
      lean += 0.12 * slash;
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      const up = smooth(seg(p, 0, 0.3));
      if (cast.kind === 'nova') {
        // bras écartés, les éclats se resserrent en tournant de plus en plus vite, puis tout explose
        gather = smooth(seg(p, 0, 0.88));
        release = easeOut(seg(p, 0.9, 1));
        ring = 1;
        ringR = lerp(46, 22, gather) + release * 60;
        staff = [lerp(28, 32, up), lerp(4, -36, up), lerp(0.12, 0.25, up)];
        free = [lerp(-22, -34, up), lerp(0, -34, up)];
        pow += gather * 0.9;
        jaw = 0.2 + gather * 0.5;
        bodyY -= 8 * up;
        headA = -0.15 * up;
      } else if (cast.kind === 'soul') {
        // la main libre se tend vers l'avant et aspire des volutes d'âmes
        soulPull = up;
        free = [lerp(-22, 34, up), lerp(0, -22, up)];
        staff = [lerp(28, 30, up), lerp(4, 8, up), lerp(0.12, 0.3, up)];
        jaw = 0.15 + up * 0.55 + Math.sin(t * 30) * 0.05 * up;
        lean += 0.12 * up;
      } else {
        // piège de givre (et autres) : bâton levé à deux mains puis planté dans le sol
        const raise = smooth(seg(p, 0, 0.7));
        const plant = easeIn(seg(p, 0.75, 0.9));
        staff = [lerp(28, 10, raise), lerp(4, -34, raise), lerp(0.12, -0.1, raise)];
        free = [lerp(-22, 6, raise), lerp(0, -30, raise)];
        if (plant) { staff = [lerp(staff[0], 26, plant), lerp(staff[1], 10, plant), lerp(staff[2], 0.05, plant)]; free = [lerp(free[0], 18, plant), lerp(free[1], 0, plant)]; }
        trap = seg(p, 0.82, 1);
        pow += raise * 0.7;
        bodyY -= 6 * raise * (1 - plant);
        jaw = 0.1 + raise * 0.3;
      }
    }

    // ---------- Mort ----------
    let crack = 0;
    let burst = 0;
    let collapse = 0;
    let skullK = 0;
    if (D) {
      crack = smooth(seg(D, 0, 0.3));
      burst = seg(D, 0.3, 0.55);
      collapse = easeIn(seg(D, 0.32, 0.7));
      skullK = seg(D, 0.38, 0.85);
      ring = Math.max(0, ring * (1 - burst));
      jaw = 0.6 + Math.sin(t * 40) * 0.2 * (1 - collapse);
      free = [lerp(-34, -34, collapse), lerp(-30, 36, collapse)];
      staff = [lerp(24, 30, collapse), lerp(-10, 30, collapse), lerp(-0.2, 1.4, easeIn(seg(D, 0.3, 0.75)))];
      pow = (1 + crack) * (1 - burst);
      bodyY = lerp(bodyY - 4 * crack + Math.sin(t * 50) * 2 * crack, 0, collapse);
      lean = 0;
    }

    if (!o.noShadow) shadow(ctx, 38 + collapse * 10, GROUND, 0.32);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // ---------- Brume glacée sous la robe ----------
    U.rising(ctx, t * 0.7, 7, (k, i, r) => {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(140,220,255,${0.1 * (1 - k)})`;
      ctx.beginPath(); ctx.ellipse(-26 + i * 9 + Math.sin(t * 2 + i) * 4 - mv * k * 30, GROUND - 6 - k * 10, 14 + k * 14, 3 + k * 3, 0, 0, TAU); ctx.fill();
      ctx.restore();
    });
    // pics de givre du piège
    if (trap > 0) frostSpikes(ctx, C, OUT, trap, t);

    ctx.translate(0, bodyY);
    ctx.rotate(lean);

    // ---------- Éclats en orbite (moitié arrière) ----------
    if (ring > 0) shards(ctx, C, OUT, t, ring, ringR, gather, release, false, soul);

    // ---------- Robe ----------
    ctx.save();
    // la robe s'affaisse à la mort : écrasée contre le sol
    const hem = 40;
    ctx.translate(0, hem); ctx.scale(1 + collapse * 0.35, 1 - collapse * 0.72); ctx.translate(0, -hem);
    const sway = Math.sin(t * 2.6) * 3;
    const trail = mv * 14;
    // cape arrière
    ctx.beginPath();
    ctx.moveTo(-14, -32);
    ctx.bezierCurveTo(-30, -18, -34 - trail, 10, -38 - trail, hem);
    for (let i = 0; i <= 6; i++) {
      const x = -38 - trail + i * ((36 + trail) / 6);
      ctx.lineTo(x + sway * (i % 2 ? 1 : -1), hem + (i % 2 ? -8 : 6) + Math.sin(t * 3 + i) * 2);
    }
    ctx.lineTo(16, -30);
    ctx.closePath();
    fillStroke(ctx, robeD, OUT, 2.2);
    // robe avant (ouverte sur le torse)
    const rg = ctx.createLinearGradient(0, -32, 0, hem);
    rg.addColorStop(0, shade(robe, 0.15)); rg.addColorStop(1, robeD);
    ctx.beginPath();
    ctx.moveTo(-16, -32);
    ctx.lineTo(-9, -32); ctx.lineTo(-5, 6); ctx.lineTo(5, 6); ctx.lineTo(9, -32);
    ctx.lineTo(16, -32);
    ctx.bezierCurveTo(24, -10, 28, 20, 32 - trail * 0.3, hem - 2);
    for (let i = 0; i <= 8; i++) {
      const x = 32 - trail * 0.3 - i * ((62 - trail * 0.6) / 8);
      ctx.lineTo(x + Math.sin(t * 3 + i * 1.7) * 2, hem + (i % 2 ? -7 : 5) + (i % 3) * 2);
    }
    ctx.bezierCurveTo(-28, 20, -24, -10, -16, -32);
    ctx.closePath();
    fillStroke(ctx, rg, OUT, 2.4);
    // givre qui borde la robe et petits cristaux
    ctx.strokeStyle = rgba('#c6f2ff', 0.75); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(-9, -32); ctx.lineTo(-5, 6); ctx.lineTo(5, 6); ctx.lineTo(9, -32); ctx.stroke();
    ctx.strokeStyle = rgba('#d8f6ff', 0.5); ctx.lineWidth = 1.1;
    for (const [x, y, s] of [[-16, 10, 4], [14, 22, 5], [-8, 28, 3.5], [20, 4, 3]]) {
      for (let a = 0; a < 3; a++) { const an = a * Math.PI / 3; ctx.beginPath(); ctx.moveTo(x - Math.cos(an) * s, y - Math.sin(an) * s); ctx.lineTo(x + Math.cos(an) * s, y + Math.sin(an) * s); ctx.stroke(); }
    }
    // ourlet glacé (stalactites)
    ctx.fillStyle = ice;
    for (let i = 0; i < 7; i++) {
      const x = -26 + i * 9;
      const h = 4 + hash(i + 2) * 6;
      ctx.beginPath(); ctx.moveTo(x - 2.5, hem - 3); ctx.lineTo(x, hem - 3 + h); ctx.lineTo(x + 2.5, hem - 3); ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // ---------- Torse : cage thoracique et phylactère ----------
    ctx.save();
    ctx.translate(0, collapse * 46);
    ctx.globalAlpha *= 1 - collapse * 0.6;
    ctx.fillStyle = C('#050a14');
    ctx.beginPath(); ctx.moveTo(-8, -31); ctx.lineTo(-4.5, 5); ctx.lineTo(4.5, 5); ctx.lineTo(8, -31); ctx.closePath(); ctx.fill();
    // phylactère
    if (burst < 1) {
      const beat = 1 + Math.max(0, Math.sin(t * 5)) * 0.25 + crack * 0.4;
      glow(ctx, 0, -12, 22 * beat, soul, 0.75 * (1 - burst));
      ctx.save();
      ctx.translate(0, -12); ctx.scale(beat * 0.9, beat * 0.9);
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, -1); ctx.lineTo(0, 8); ctx.lineTo(-5, -1); ctx.closePath();
      fillStroke(ctx, volume(ctx, 0, 0, 9, C(soul)), OUT, 1);
      if (crack > 0) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-1, -7); ctx.lineTo(1, -2); ctx.lineTo(-2, 2); ctx.lineTo(1, 7 * crack); ctx.stroke();
      }
      ctx.restore();
    }
    // colonne et côtes
    ctx.strokeStyle = bone; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(0, 4); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const y = -26 + i * 6.5;
      const w = 7.5 - i * 0.6;
      ctx.beginPath(); ctx.moveTo(-0.5, y); ctx.quadraticCurveTo(-w - 1, y + 1, -w + 1, y + 5); ctx.moveTo(0.5, y); ctx.quadraticCurveTo(w + 1, y + 1, w - 1, y + 5); ctx.stroke();
    }
    ctx.restore();

    // ---------- Col de fourrure givrée et épaulières de cristal ----------
    ctx.save();
    ctx.translate(0, collapse * 50);
    ctx.globalAlpha *= 1 - collapse * 0.4;
    ctx.beginPath();
    ctx.moveTo(-20, -30);
    for (let i = 0; i <= 8; i++) ctx.lineTo(-20 + i * 5, -30 + (i % 2 ? 6 : -1));
    ctx.lineTo(20, -36); ctx.quadraticCurveTo(0, -42, -20, -36); ctx.closePath();
    fillStroke(ctx, C('#dfeaf2'), OUT, 1.6);
    for (const k of [-1, 1]) {
      ctx.save();
      ctx.translate(18 * k, -33);
      ctx.scale(k, 1);
      // trois cristaux en éventail
      for (const [a, len, w] of [[-1.1, 22, 5], [-0.6, 17, 4.5], [-0.15, 12, 4]]) {
        ctx.save(); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(0, -len); ctx.lineTo(w, 0); ctx.lineTo(0, 3); ctx.closePath();
        const g = ctx.createLinearGradient(-w, 0, w, 0);
        g.addColorStop(0, ice); g.addColorStop(1, iceD);
        fillStroke(ctx, g, OUT, 1.2);
        ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(0, -len + 2); ctx.lineTo(0, 0); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();

    // ---------- Bras gauche (main libre) ----------
    const shL = [-15, -28 + collapse * 58];
    const shR = [15, -28 + collapse * 58];
    const fh = [free[0], free[1]];
    arm(ctx, shL, fh, bone, boneD, OUT, 1);
    hand(ctx, fh[0], fh[1], bone, OUT, soulPull > 0 ? 0 : -1.4, soulPull);
    if (soulPull > 0) soulWisps(ctx, fh[0], fh[1], t, soulPull, soul);

    // ---------- Crâne ----------
    let sx = 2;
    let sy = -46;
    let sa = headA + Math.sin(t * 1.7) * 0.04;
    if (skullK > 0) {
      // le crâne tombe, rebondit et roule vers l'avant
      const k = skullK;
      const fall = easeIn(seg(k, 0, 0.45));
      const roll = easeOut(seg(k, 0.45, 1));
      sx = lerp(2, 14, fall) + roll * 30;
      sy = lerp(-46, GROUND - 10 - bodyY, fall) - Math.sin(roll * Math.PI) * 10;
      sa = fall * 0.6 + roll * 2.6;
    }
    drawSkull(ctx, C, OUT, sx, sy, sa, t, jaw, bone, boneD, soul, A.enraged, crack, D, skullK);

    // ---------- Bras droit et bâton ----------
    drawStaff(ctx, C, OUT, staff[0], staff[1], staff[2], t, pow, soul, burst, ice, iceD, bone, boneD);
    arm(ctx, shR, staff, bone, boneD, OUT, -1);
    hand(ctx, staff[0], staff[1], bone, OUT, staff[2] - 0.6, 0, true);
    if (slash > 0.05) iceSlash(ctx, staff, slash);

    // ---------- Éclats en orbite (moitié avant) ----------
    if (ring > 0) shards(ctx, C, OUT, t, ring, ringR, gather, release, true, soul);
    if (release > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(190,245,255,${0.8 * (1 - release)})`;
      ctx.lineWidth = 6 * (1 - release) + 1;
      ctx.beginPath(); ctx.ellipse(0, 10, 30 + release * 90, 14 + release * 40, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // flammes d'âme vertes (morts relevés)
    if (A.phase >= 2 && !D) {
      U.rising(ctx, t * 1.3, 6, (k, i, r) => {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba(soul, 0.5 * (1 - k));
        const x = r * 25;
        ctx.beginPath(); ctx.moveTo(x - 4 * (1 - k), 30 - k * 60); ctx.quadraticCurveTo(x, 20 - k * 70, x + 4 * (1 - k), 30 - k * 60); ctx.quadraticCurveTo(x, 36 - k * 60, x - 4 * (1 - k), 30 - k * 60); ctx.fill();
        ctx.restore();
      });
    }
    ctx.restore();

    // ---------- Mort : éclats du phylactère ----------
    if (burst > 0 && burst < 1) {
      glow(ctx, 0, bodyY - 12, 40 + burst * 60, soul, 1 - burst);
      ctx.save();
      for (let i = 0; i < 16; i++) {
        const a = hash(i) * TAU;
        const d = easeOut(burst) * (40 + hash(i + 5) * 60);
        const x = Math.cos(a) * d;
        const y = bodyY - 12 + Math.sin(a) * d * 0.7 + burst * burst * 30;
        ctx.globalAlpha = 1 - burst;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a + burst * 6);
        ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(2, 0); ctx.lineTo(0, 4); ctx.lineTo(-2, 0); ctx.closePath();
        fillStroke(ctx, ice, OUT, 0.8);
        ctx.restore();
      }
      ctx.restore();
    }
    if (collapse > 0.6) U.dust(ctx, 0, GROUND, (collapse - 0.6) / 0.4, 44, 'rgba(200,235,255,.6)');
  }

  // Un bras d'os (humérus + radius), coude vers le bas
  function arm(ctx, sh, h, bone, boneD, OUT, bend) {
    const [ex, ey] = ik(sh[0], sh[1], h[0], h[1], 17, 17, bend);
    for (const [ax, ay, bx, by] of [[sh[0], sh[1], ex, ey], [ex, ey, h[0], h[1]]]) {
      limb(ctx, ax, ay, bx, by, 2.4, 2); fillStroke(ctx, bone, OUT, 1.4);
    }
    ctx.fillStyle = boneD;
    ctx.beginPath(); ctx.arc(ex, ey, 2.8, 0, TAU); ctx.fill();
    // manche en lambeaux sur le haut du bras
    ctx.fillStyle = '#16284a';
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
    const mx = lerp(sh[0], ex, 0.55), my = lerp(sh[1], ey, 0.55);
    ctx.beginPath(); ctx.moveTo(sh[0] - 6, sh[1] - 3); ctx.lineTo(sh[0] + 6, sh[1] - 3); ctx.lineTo(mx + 6, my + 2); ctx.lineTo(mx + 2, my - 1); ctx.lineTo(mx - 1, my + 4); ctx.lineTo(mx - 6, my); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // Main osseuse : quatre doigts longs ; spread > 0 = doigts écartés (aspiration)
  function hand(ctx, x, y, bone, OUT, a, spread, grip) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.strokeStyle = OUT; ctx.lineWidth = 3.4;
    const fingers = grip ? [[-0.6, 6], [-0.2, 7], [0.2, 7], [0.6, 6]] : [[-0.5 - spread * 0.4, 9], [-0.15 - spread * 0.1, 10], [0.2 + spread * 0.15, 10], [0.55 + spread * 0.4, 8]];
    const draw = (col, w) => {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      for (const [fa, len] of fingers) {
        const mx = Math.cos(fa) * len * 0.55, my = Math.sin(fa) * len * 0.55;
        const ex = Math.cos(fa + (grip ? 1.2 : 0.4)) * len * 0.5 + mx, ey = Math.sin(fa + (grip ? 1.2 : 0.4)) * len * 0.5 + my;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
      }
    };
    draw(OUT, 3.4); draw(bone, 1.6);
    ctx.fillStyle = bone; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // Crâne allongé (de trois quarts, tourné vers la droite), fissuré, orbites enflammées, mâchoire mobile, couronne de glace
  function drawSkull(ctx, C, OUT, x, y, a, t, jaw, bone, boneD, soul, enraged, crack, D, fallen) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    // mâchoire (sous le crâne), pivot à l'arrière
    ctx.save();
    ctx.translate(-6, 4);
    ctx.rotate(jaw * 0.5);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(16, 2); ctx.quadraticCurveTo(17, 9, 12, 10); ctx.lineTo(3, 9); ctx.quadraticCurveTo(-1, 6, 0, 0); ctx.closePath();
    fillStroke(ctx, bone, OUT, 1.6);
    ctx.fillStyle = C('#f8fbfc');
    for (let i = 0; i < 4; i++) { ctx.fillRect(5 + i * 2.8, 0.5, 1.8, 3); }
    ctx.restore();
    // crâne
    ctx.beginPath();
    ctx.moveTo(-12, 4);
    ctx.bezierCurveTo(-15, -6, -12, -17, 0, -18);
    ctx.bezierCurveTo(12, -18, 16, -8, 15, 0);
    ctx.quadraticCurveTo(15, 4, 12, 6);
    ctx.lineTo(10, 9); ctx.lineTo(1, 9); ctx.lineTo(-4, 6);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 2, -8, 18, bone, 0.15, -0.35), OUT, 1.8);
    // dents du haut
    ctx.fillStyle = C('#f8fbfc'); ctx.strokeStyle = OUT; ctx.lineWidth = 0.6;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.rect(1.5 + i * 2.6, 6, 2, 3); ctx.fill(); ctx.stroke(); }
    // pommette et creux
    ctx.fillStyle = rgba('#5a6e80', 0.5);
    ctx.beginPath(); ctx.ellipse(-6, -2, 4, 5, 0.3, 0, TAU); ctx.fill();
    // fissures givrées
    ctx.strokeStyle = rgba('#203040', 0.8); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-4, -17); ctx.lineTo(-2, -12); ctx.lineTo(-5, -8); ctx.stroke();
    if (crack > 0) { ctx.beginPath(); ctx.moveTo(6, -18); ctx.lineTo(4, -13); ctx.lineTo(8, -9 + crack * 4); ctx.lineTo(5, -4); ctx.stroke(); }
    // cavité nasale
    ctx.fillStyle = '#0a1420';
    ctx.beginPath(); ctx.moveTo(9, -1); ctx.lineTo(11, 3); ctx.lineTo(7.5, 3); ctx.closePath(); ctx.fill();
    // orbites
    ctx.beginPath(); ctx.ellipse(1.5, -7, 4, 4.6, -0.1, 0, TAU); ctx.ellipse(11, -7, 3.2, 4.2, 0.1, 0, TAU); ctx.fill();
    const dead = fallen > 0.3;
    if (!dead) {
      const eye = enraged ? '#ff9ad0' : soul;
      glow(ctx, 6, -8, 16, eye, 0.7);
      // flammes froides qui s'échappent des orbites
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [ex, ey] of [[1.5, -7], [11, -7]]) {
        for (let i = 0; i < 3; i++) {
          const k = (t * 1.6 + i / 3 + ex * 0.1) % 1;
          ctx.fillStyle = rgba(eye, 0.55 * (1 - k));
          ctx.beginPath(); ctx.arc(ex - k * 9, ey - k * 6 + Math.sin(t * 6 + i) * 1.5, 2.2 * (1 - k) + 0.6, 0, TAU); ctx.fill();
        }
      }
      ctx.restore();
      ctx.fillStyle = '#f4ffff';
      ctx.beginPath(); ctx.arc(1.8, -7, 1.6, 0, TAU); ctx.arc(11, -7, 1.3, 0, TAU); ctx.fill();
    }
    // couronne de glace (se brise à la mort)
    const broken = D ? seg(D, 0.35, 0.6) : 0;
    const spikes = [[-10, 10, 0], [-4, 16, 1], [3, 26, 2], [10, 14, 3], [15, 9, 4]];
    ctx.save();
    ctx.translate(2, -15);
    ctx.rotate(-0.08);
    rr(ctx, -13, -2, 30, 5, 2); fillStroke(ctx, C('#7fcdf0'), OUT, 1.2);
    for (const [sx, h, i] of spikes) {
      const off = broken ? [(hash(i) - 0.5) * 50 * broken, -20 * broken + 60 * broken * broken] : [0, 0];
      ctx.save();
      ctx.translate(sx + off[0], -1 + off[1]);
      ctx.rotate(broken * (hash(i + 4) - 0.5) * 6);
      ctx.globalAlpha *= 1 - broken * broken;
      ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(-0.5, -h); ctx.lineTo(1, -h * 0.7); ctx.lineTo(3, 0); ctx.closePath();
      const g = ctx.createLinearGradient(0, -h, 0, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, C('#7fd4ff'));
      fillStroke(ctx, g, OUT, 1);
      ctx.restore();
    }
    if (!broken) { glow(ctx, 3, -20, 10, '#bff6ff', 0.4 + Math.sin(t * 3) * 0.15); }
    ctx.restore();
    ctx.restore();
  }

  // Bâton d'os : fémur noueux, crâne gelé au sommet, ailes de glace et grand cristal flottant
  function drawStaff(ctx, C, OUT, x, y, a, t, pow, soul, burst, ice, iceD, bone, boneD) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    // hampe
    limb(ctx, 0, 38, 0, -50, 2.6, 3);
    fillStroke(ctx, C('#b9c6cf'), OUT, 1.6);
    for (const yy of [24, -6, -36]) { ellipse(ctx, 0, yy, 4, 2.6); fillStroke(ctx, boneD, OUT, 1); }
    // crâne gelé
    ctx.save(); ctx.translate(0, -56);
    ellipse(ctx, 0, 0, 7, 6.5); fillStroke(ctx, bone, OUT, 1.4);
    ctx.fillStyle = '#0a1420';
    ctx.beginPath(); ctx.arc(-2.5, -0.5, 1.8, 0, TAU); ctx.arc(2.5, -0.5, 1.8, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(soul, 0.9);
    ctx.beginPath(); ctx.arc(-2.5, -0.5, 0.8, 0, TAU); ctx.arc(2.5, -0.5, 0.8, 0, TAU); ctx.fill();
    // ailes de glace
    for (const k of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(5 * k, -2); ctx.lineTo(18 * k, -16); ctx.lineTo(13 * k, -6); ctx.lineTo(20 * k, -6); ctx.lineTo(7 * k, 3); ctx.closePath();
      fillStroke(ctx, ice, OUT, 1);
    }
    ctx.restore();
    // grand cristal flottant
    if (burst < 1) {
      const fy = -78 + Math.sin(t * 3) * 3;
      const p = clamp(pow, 0, 2.4);
      glow(ctx, 0, fy, 18 + p * 12, '#9fe8ff', 0.5 + p * 0.2);
      ctx.save();
      ctx.translate(0, fy);
      ctx.rotate(Math.sin(t * 1.5) * 0.15);
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(7, -2); ctx.lineTo(0, 12); ctx.lineTo(-7, -2); ctx.closePath();
      const g = ctx.createLinearGradient(-7, 0, 7, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, ice); g.addColorStop(1, iceD);
      fillStroke(ctx, g, OUT, 1.2);
      ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 12); ctx.moveTo(-7, -2); ctx.lineTo(7, -2); ctx.stroke();
      // petits éclats qui tournent autour
      for (let i = 0; i < 3; i++) {
        const an = t * 2.4 + (i * TAU) / 3;
        const px = Math.cos(an) * 13, py = Math.sin(an) * 5;
        ctx.fillStyle = Math.sin(an) > 0 ? '#ffffff' : rgba('#bff6ff', 0.6);
        ctx.beginPath(); ctx.moveTo(px, py - 3); ctx.lineTo(px + 1.5, py); ctx.lineTo(px, py + 3); ctx.lineTo(px - 1.5, py); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Éclats de glace en orbite ; front = moitié avant (devant le corps)
  function shards(ctx, C, OUT, t, k, r, gather, release, front, soul) {
    const n = 7;
    const speed = 1.2 + gather * 5;
    for (let i = 0; i < n; i++) {
      const an = t * speed + (i * TAU) / n;
      const s = Math.sin(an);
      if ((s > 0) !== front) continue;
      const x = Math.cos(an) * r;
      const y = -10 + s * r * 0.35;
      ctx.save();
      ctx.globalAlpha *= k * (1 - release);
      ctx.translate(x, y);
      ctx.rotate(an + Math.PI / 2);
      const sz = (front ? 1 : 0.8) * (5 + gather * 2);
      ctx.beginPath(); ctx.moveTo(0, -sz * 1.6); ctx.lineTo(sz * 0.6, 0); ctx.lineTo(0, sz * 1.6); ctx.lineTo(-sz * 0.6, 0); ctx.closePath();
      fillStroke(ctx, front ? C('#d6f6ff') : C('#7fbfe0'), OUT, 1);
      ctx.restore();
    }
    if (gather > 0 && front) glow(ctx, 0, -10, 20 + gather * 26, soul, gather * 0.6);
  }

  // Volutes d'âmes aspirées vers la main tendue
  function soulWisps(ctx, hx, hy, t, k, soul) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const u = (t * 0.9 + i / 6) % 1;
      const sx = 120 - u * (120 - hx);
      const sy = -10 + (hash(i) - 0.5) * 60 * (1 - u) + Math.sin(t * 4 + i) * 6 * (1 - u) + (hy + 10) * u;
      ctx.fillStyle = rgba(soul, 0.9 * k * Math.min(1, u * 2));
      ctx.beginPath(); ctx.arc(sx, sy, 5 * (1 - u * 0.6), 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(soul, 0.3 * k * u);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 14 * (1 - u), sy + Math.sin(t * 5 + i) * 4); ctx.stroke();
    }
    glow(ctx, hx, hy, 18, soul, k * 0.8);
    ctx.restore();
  }

  // Croissant de glace qui suit la pointe du bâton
  function iceSlash(ctx, staff, k) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(staff[0], staff[1]);
    ctx.strokeStyle = `rgba(200,245,255,${0.7 * k})`;
    ctx.lineWidth = 7 * k;
    ctx.beginPath(); ctx.arc(0, 0, 52, -2.4, staff[2] - Math.PI / 2 + 0.1); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 52, -2.1, staff[2] - Math.PI / 2 + 0.1); ctx.stroke();
    ctx.restore();
  }

  // Pics de glace qui jaillissent autour de lui (piège de givre)
  function frostSpikes(ctx, C, OUT, k, t) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + 0.3;
      const x = Math.cos(a) * 44;
      const y = GROUND - 4 + Math.sin(a) * 12;
      const h = (14 + hash(i) * 14) * easeOut(clamp(k * 1.6 - i * 0.05));
      if (h <= 0) continue;
      ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x - 1, y - h); ctx.lineTo(x + 1, y - h * 0.8); ctx.lineTo(x + 4, y); ctx.closePath();
      const g = ctx.createLinearGradient(0, y - h, 0, y);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, C('#5fb2e0'));
      fillStroke(ctx, g, OUT, 1);
    }
    glow(ctx, 0, GROUND - 4, 50, '#9fe8ff', 0.4 * (1 - k));
  }

  window.BossArt.liche = liche;
})();

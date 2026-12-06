/*
 * Pyrax le Dragon (et le dragonnet, o.whelp) : dragon rouge vu de profil, quatre pattes griffues, ventre en plaques
 * dorées, crête d'épines, cornes recourbées, grandes ailes membraneuses, queue terminée en fer de lance.
 * Animations : marche en diagonale (pattes opposées), ailes repliées qui respirent, morsure (tête qui recule puis
 * claque), souffle de feu (cast cone : gorge qui rougeoie, tête rejetée en arrière, puis gueule grande ouverte),
 * coup de queue (tail), vol (o.flying : battements, pattes repliées), crachat de boules de feu (fireball),
 * atterrissage (land), rage (fissures de lave, braises), mort (rugissement, s'effondre, la tête retombe).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik, bez, chain } = U;
  const GROUND = 50;

  function dragon(ctx, o) {
    const A = U.anim(o, 120);
    const t = A.t;
    const whelp = !!o.whelp;
    const fly = !!o.flying;
    const D = A.dying;
    const hot = A.phase >= 2 || A.enraged;
    const C = U.palette(o);
    const OUT = C('#22090a');
    const red = C(whelp ? '#e3762e' : A.enraged ? '#c8261e' : '#b8302a');
    const redD = C(whelp ? '#a8481c' : '#761816');
    const redL = C(whelp ? '#ffb15e' : '#e46a4e');
    const belly = C(whelp ? '#ffe09a' : '#f2c164');
    const bellyD = C(whelp ? '#e0a855' : '#c4873a');
    const horn = C('#efe0bd');
    const memb = C(whelp ? '#e0803a' : '#8e1d1b');
    const membL = C(whelp ? '#ffc070' : '#d8573a');

    // ---------- Pose ----------
    const breathe = Math.sin(t * 2) * 1.6;
    const mv = fly ? 0 : A.move;
    const walk = A.walk;
    let bodyY = breathe * 0.4 - Math.abs(Math.sin(walk)) * 2.5 * mv;
    let bodyA = Math.sin(walk) * 0.02 * mv;
    let head = [64, -62 + breathe * 0.8];
    let headA = 0.05;
    let jaw = 0.08;
    let throat = 0; // gorge qui rougeoie (souffle)
    let mouthFire = 0;
    let wingOpen = fly ? 1 : 0.18 + Math.sin(t * 1.3) * 0.04;
    let flap = fly ? Math.sin(t * 7.5 + A.seed) : 0;
    let tailLift = 0;
    let legFold = fly ? 1 : 0;
    let eyeShut = 0;
    let smokeOn = 1;

    const S = U.strike(A, 0.4, 0.55);
    if (S.k > 0) {
      // morsure : la tête recule, gueule ouverte, puis fonce et claque
      head = [head[0] - 12 * S.wind + 30 * S.hit - 18 * S.rec, head[1] - 8 * S.wind + 22 * S.hit - 14 * S.rec];
      jaw += 0.55 * S.wind * (1 - S.hit) + 0.1 * S.hit * (1 - S.rec);
      headA += -0.15 * S.wind + 0.35 * S.hit - 0.2 * S.rec;
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      if (cast.kind === 'cone') {
        const rear = smooth(seg(p, 0, 0.75));
        const blast = easeOut(seg(p, 0.8, 1));
        head = [head[0] - 16 * rear + 30 * blast, head[1] - 20 * rear + 26 * blast];
        headA += -0.45 * rear + 0.7 * blast;
        jaw += 0.15 * rear + 0.65 * blast;
        throat = rear;
        mouthFire = Math.max(rear * 0.4, blast);
        wingOpen = Math.max(wingOpen, 0.5 * rear);
        bodyY -= 3 * rear;
      } else if (cast.kind === 'tail') {
        tailLift = Math.sin(seg(p, 0, 1) * Math.PI) * (p < 0.85 ? 1 : 0.4) + easeIn(seg(p, 0.85, 1)) * -0.8;
        headA += 0.12 * smooth(p);
        head = [head[0] + 4 * p, head[1] + 6 * p];
      } else if (cast.kind === 'fireball') {
        const k = seg(p, 0, 0.3);
        jaw += 0.6 * (1 - k);
        mouthFire = 1 - k;
        headA += 0.35 * (1 - k);
      } else if (cast.kind === 'land') {
        wingOpen = 1;
        flap = -0.8;
        legFold = 0;
      }
    }
    if (fly) { bodyA = -0.08 + Math.sin(t * 7.5) * 0.03; bodyY += Math.sin(t * 7.5 + 1) * 3; tailLift += 0.2; }
    // au repos : bouffée de fumée et coup d'œil de temps en temps
    if (!D && mv < 0.2 && S.k <= 0 && !cast && !fly) {
      const u = (t + A.seed * 0.01) % 7;
      if (u > 5.8) { const y = Math.sin(((u - 5.8) / 1.2) * Math.PI); headA -= y * 0.2; jaw += y * 0.18; }
    }

    // ---------- Mort : rugit vers le ciel, puis s'effondre, la tête retombe au sol ----------
    if (D) {
      const roar = smooth(seg(D, 0, 0.3));
      const fall = easeIn(seg(D, 0.3, 0.62));
      const thud = Math.sin(seg(D, 0.62, 0.74) * Math.PI);
      head = [lerp(lerp(64, 58, roar), 96, fall), lerp(lerp(-62, -84, roar), 30, fall) - thud * 4];
      headA = lerp(-0.7 * roar, 0.15, fall);
      jaw = lerp(0.7 * roar, 0.25, fall);
      bodyY = 20 * fall - thud * 2;
      bodyA = 0.06 * fall;
      legFold = fall;
      wingOpen = lerp(lerp(0.18, 0.8, roar), 0.05, fall);
      flap = lerp(-0.5 * roar, 0.5, fall);
      eyeShut = seg(D, 0.6, 0.8);
      smokeOn = 1 - seg(D, 0.7, 1);
      tailLift = -0.3 * fall;
    }

    if (!fly && !o.noShadow) shadow(ctx, 70 + (D ? 20 * seg(D, 0.3, 0.6) : 0), GROUND, 0.36);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.translate(0, bodyY);
    ctx.rotate(bodyA);

    // ---------- Aile arrière ----------
    wing(ctx, { C, OUT, memb: shade(memb, -0.25), membL: shade(membL, -0.25), bone: redD, open: wingOpen, flap: flap * 0.9 + 0.15, far: true, t });

    // ---------- Queue ----------
    const tw = Math.sin(t * 2.2) * (fly ? 6 : 10);
    const tailBase = [-40, 0];
    const p1 = [-70, 18 + tw * 0.4 - tailLift * 50];
    const p2 = [-100, 28 - tw - tailLift * 90];
    const p3 = [-132, 6 + tw - tailLift * 110];
    const tpos = (u) => bez(tailBase, p1, p2, p3, u);
    const tail = chain(ctx, 26, tpos, (u) => lerp(17, 3.5, u), (u) => mix(red, redD, u * 0.6), OUT, 2.5);
    // dessous clair de la queue (bande continue)
    chain(ctx, 26, (u) => { const [x, y] = tpos(u); return [x + 1, y + lerp(17, 3.5, u) * 0.42]; }, (u) => lerp(17, 3.5, u) * 0.48, (u) => (u > 0.85 ? red : rgba(belly, 0.8)), null);
    // épines de la queue
    for (let i = 2; i < tail.length - 2; i += 3) {
      const [x, y, r] = tail[i];
      const [nx, ny] = tpos(Math.min(1, tail[i][3] + 0.02));
      const a = Math.atan2(ny - y, nx - x) - Math.PI / 2;
      spike(ctx, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, a, 7 * (1 - tail[i][3] * 0.6), redD, OUT);
    }
    // fer de lance au bout
    {
      const [x, y] = tpos(1);
      const [bx, by] = tpos(0.95);
      const a = Math.atan2(y - by, x - bx);
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, -11); ctx.lineTo(22, 0); ctx.lineTo(4, 11); ctx.closePath();
      fillStroke(ctx, volume(ctx, 6, 0, 14, redD), OUT, 2.2);
      ctx.restore();
    }

    // ---------- Pattes arrière (côté éloigné) ----------
    const legP = (hipX, phase, front, far) => {
      const [fx, fy] = U.stepFoot(phase, 13 * mv, 9 * mv);
      const hip = [hipX, 12];
      const footRest = [hipX + (front ? 4 : -2) + fx, GROUND - 6 + fy];
      const tuck = [hipX + (front ? 14 : -18), 30];
      const foot = [lerp(footRest[0], tuck[0], legFold), lerp(footRest[1], tuck[1], legFold) - (D ? 0 : 0)];
      const col = far ? redD : red;
      const [kx, ky] = ik(hip[0], hip[1], foot[0], foot[1], 22, 22, front ? 1 : -1);
      // cuisse
      if (!front) { ellipse(ctx, hip[0] - 2, hip[1] - 2, 17, 20, 0.3); fillStroke(ctx, volume(ctx, hip[0] - 2, hip[1] - 2, 18, col), OUT, 2.5); }
      limb(ctx, hip[0], hip[1], kx, ky, 11, 8); fillStroke(ctx, col, OUT, 2.5);
      limb(ctx, kx, ky, foot[0], foot[1], 8, 7); fillStroke(ctx, col, OUT, 2.5);
      // pied à trois griffes
      ctx.save(); ctx.translate(foot[0], foot[1] + 2);
      rr(ctx, -8, -5, 20, 10, 5); fillStroke(ctx, shade(col, -0.08), OUT, 2.2);
      ctx.fillStyle = horn; ctx.strokeStyle = OUT; ctx.lineWidth = 1.2;
      for (const cx of [4, 9, 14]) { ctx.beginPath(); ctx.moveTo(cx - 2, 2); ctx.quadraticCurveTo(cx + 3, 3, cx + 4, 8); ctx.lineTo(cx, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      ctx.restore();
    };
    legP(-26, walk + Math.PI, false, true);
    legP(24, walk, true, true);

    // ---------- Corps ----------
    ctx.beginPath();
    ctx.moveTo(-46, 4);
    ctx.bezierCurveTo(-50, -22, -20, -34, 6, -32);
    ctx.bezierCurveTo(30, -30, 46, -20, 44, 0);
    ctx.bezierCurveTo(42, 22, 20, 30, -2, 30);
    ctx.bezierCurveTo(-28, 30, -46, 24, -46, 4);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, -4, -10, 52, red, 0.2, -0.42), OUT, 3);
    // écailles (petits arcs en quinconce)
    ctx.strokeStyle = rgba(shade(red, -0.5), 0.45);
    ctx.lineWidth = 1.2;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) {
      const x = -36 + c * 11 + (r % 2) * 5.5;
      const y = -22 + r * 8;
      if (y > 8 && x > -20) continue;
      ctx.beginPath(); ctx.arc(x, y, 4.5, 0.2, Math.PI - 0.2); ctx.stroke();
    }
    // plaques du ventre
    ctx.save();
    ctx.beginPath(); ctx.moveTo(-34, 16); ctx.bezierCurveTo(-20, 32, 26, 32, 42, 8); ctx.lineTo(42, 2); ctx.bezierCurveTo(20, 18, -14, 20, -34, 10); ctx.closePath();
    fillStroke(ctx, belly, OUT, 1.6);
    ctx.clip();
    ctx.strokeStyle = bellyD; ctx.lineWidth = 1.6;
    for (let i = 0; i < 8; i++) { const x = -28 + i * 9.5; ctx.beginPath(); ctx.moveTo(x, 4); ctx.quadraticCurveTo(x + 3, 18, x + 1, 32); ctx.stroke(); }
    ctx.restore();
    // reflet
    ctx.fillStyle = rgba(redL, 0.35);
    ellipse(ctx, -12, -22, 18, 5, -0.15); ctx.fill();
    // fissures de lave (rage)
    if (hot && !D) {
      const pulse = 0.6 + Math.sin(t * 6) * 0.3;
      ctx.save();
      ctx.shadowColor = '#ff8a1f'; ctx.shadowBlur = 8;
      ctx.strokeStyle = `rgba(255,${150 + pulse * 80},40,${0.7 * pulse + 0.2})`;
      ctx.lineWidth = 1.8;
      for (const pts of [[[-30, -14], [-24, -8], [-28, 0], [-20, 6]], [[4, -24], [8, -16], [2, -10]], [[24, -14], [30, -6], [26, 2]]]) {
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      }
      ctx.restore();
    }

    // ---------- Pattes avant (côté proche) ----------
    legP(-22, walk, false, false);
    legP(28, walk + Math.PI, true, false);

    // ---------- Cou ----------
    const neckBase = [32, -14];
    const n1 = [52, -22];
    const n2 = [head[0] - 18, head[1] + 26];
    const n3 = [head[0] - 6, head[1] + 6];
    const npos = (u) => bez(neckBase, n1, n2, n3, u);
    const neck = chain(ctx, 18, npos, (u) => lerp(17, 11, u), red, OUT, 2.5);
    // dessous du cou : plaques claires
    for (let i = 1; i < neck.length - 1; i++) {
      const [x, y, r] = neck[i];
      ctx.fillStyle = i % 2 ? belly : bellyD;
      ctx.beginPath(); ctx.ellipse(x + r * 0.55, y + r * 0.35, r * 0.5, r * 0.32, -0.6, 0, TAU); ctx.fill();
    }
    // gorge qui rougeoie avant le souffle
    if (throat > 0) {
      for (let i = 0; i < neck.length; i += 3) { const [x, y, r] = neck[i]; glow(ctx, x + 3, y + 3, r * (1.2 + throat * 0.6), '#ff6a1f', throat * (0.2 + neck[i][3] * 0.35)); }
    }
    // épines du dos et du cou
    for (let i = 0; i < 6; i++) {
      const x = -36 + i * 12;
      const y = -30 - Math.sin((i / 5) * Math.PI) * 4;
      spike(ctx, x, y, -Math.PI / 2 - 0.35, 11 - Math.abs(i - 2.5) * 1.2, redD, OUT);
    }
    for (let i = 2; i < neck.length - 2; i += 3) {
      const [x, y, r] = neck[i];
      const [nx, ny] = npos(Math.min(1, neck[i][3] + 0.03));
      const a = Math.atan2(ny - y, nx - x) - Math.PI / 2;
      spike(ctx, x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85, a - 0.35, 8, redD, OUT);
    }

    // ---------- Aile avant ----------
    wing(ctx, { C, OUT, memb, membL, bone: red, open: wingOpen, flap, far: false, t });

    // ---------- Tête ----------
    ctx.save();
    ctx.translate(head[0], head[1]);
    ctx.rotate(headA);
    drawHead(ctx, { C, OUT, red, redD, redL, belly, horn, jaw, mouthFire, eyeShut, hot, t, whelp });
    ctx.restore();

    // fumée des naseaux
    if (smokeOn > 0 && !whelp) {
      const nx = head[0] + Math.cos(headA) * 40 - Math.sin(headA) * -6;
      const ny = head[1] + Math.sin(headA) * 40 + Math.cos(headA) * -6;
      U.rising(ctx, t * 1.3, 4, (k, i, r) => {
        ctx.fillStyle = hot ? `rgba(255,${140 - k * 60},40,${0.45 * (1 - k) * smokeOn})` : `rgba(190,190,190,${0.3 * (1 - k) * smokeOn})`;
        ctx.beginPath(); ctx.arc(nx + 6 + k * 18 + r * 3, ny - 4 - k * 22, 2.5 + k * 6, 0, TAU); ctx.fill();
      });
    }
    ctx.restore();

    // braises qui montent (rage)
    if (hot && !D) {
      U.rising(ctx, t * 0.9, 10, (k, i, r) => {
        const x = -60 + hash(i * 5) * 130 + Math.sin(t * 3 + i) * 6;
        const y = 30 - k * 120;
        ctx.fillStyle = `rgba(255,${180 - k * 120},40,${0.8 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(x, y, 1.8 + r, 0, TAU); ctx.fill();
      });
    }
    if (D > 0.62) U.dust(ctx, 90, GROUND - 4, seg(D, 0.62, 1), 50);
  }

  function spike(ctx, x, y, a, len, col, OUT) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.moveTo(-len * 0.45, 0); ctx.quadraticCurveTo(-len * 0.1, len * 0.4, len * 0.25, len); ctx.quadraticCurveTo(len * 0.2, len * 0.3, len * 0.45, 0); ctx.closePath();
    ctx.rotate(0);
    fillStroke(ctx, col, OUT, 1.6);
    ctx.restore();
  }

  /*
   * Aile membraneuse : bras, poignet, quatre doigts et membrane festonnée. open (0 repliée .. 1 déployée),
   * flap (-1 levée .. 1 abaissée). Repère : racine à l'épaule.
   */
  function wing(ctx, w) {
    const { OUT, open, flap, far } = w;
    ctx.save();
    ctx.translate(far ? 2 : -6, -24);
    const fold = 1 - open;
    ctx.rotate(-0.15 + flap * 0.55 + fold * 0.55);
    const big = 1 + open * 0.18;
    ctx.scale(lerp(0.5, 1, open) * big * (far ? 0.92 : 1), lerp(0.62, 1, open) * big * (1 - Math.max(0, flap) * 0.35));
    const wrist = [10, -52];
    const tips = [[40, -88], [-2, -104], [-42, -92], [-74, -56], [-62, -14]];
    // membrane
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(wrist[0], wrist[1]);
    ctx.lineTo(tips[0][0], tips[0][1]);
    for (let i = 1; i < tips.length; i++) {
      const [px, py] = tips[i - 1];
      const [x, y] = tips[i];
      const cx = (px + x) / 2 + (wrist[0] - (px + x) / 2) * 0.28;
      const cy = (py + y) / 2 + (wrist[1] - (py + y) / 2) * 0.28;
      ctx.quadraticCurveTo(cx, cy, x, y);
    }
    ctx.quadraticCurveTo(-34, -4, -22, 6);
    ctx.closePath();
    const g = ctx.createRadialGradient(wrist[0], wrist[1], 6, wrist[0], wrist[1], 110);
    g.addColorStop(0, w.memb);
    g.addColorStop(1, w.membL);
    fillStroke(ctx, g, OUT, 2.4);
    // veines de la membrane
    ctx.strokeStyle = rgba('#3a0606', 0.25); ctx.lineWidth = 1;
    for (let i = 1; i < tips.length; i++) {
      const [x, y] = tips[i];
      ctx.beginPath(); ctx.moveTo(wrist[0] + (x - wrist[0]) * 0.3, wrist[1] + (y - wrist[1]) * 0.3); ctx.quadraticCurveTo((wrist[0] + x) / 2 + 6, (wrist[1] + y) / 2 + 8, x * 0.85 + wrist[0] * 0.15, y * 0.85 + wrist[1] * 0.15); ctx.stroke();
    }
    // os : bras et doigts
    ctx.strokeStyle = OUT; ctx.lineWidth = 6.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(wrist[0], wrist[1]);
    for (const [x, y] of tips.slice(0, 4)) { ctx.moveTo(wrist[0], wrist[1]); ctx.lineTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = w.bone; ctx.lineWidth = 3.5;
    ctx.stroke();
    // griffe du pouce
    ctx.fillStyle = w.C('#efe0bd');
    ctx.beginPath(); ctx.moveTo(wrist[0] + 2, wrist[1] - 2); ctx.quadraticCurveTo(wrist[0] + 10, wrist[1] - 6, wrist[0] + 12, wrist[1] + 2); ctx.lineTo(wrist[0] + 5, wrist[1] + 2); ctx.closePath();
    fillStroke(ctx, w.C('#efe0bd'), OUT, 1.4);
    ctx.restore();
  }

  function drawHead(ctx, h) {
    const { OUT, red, redD, redL, belly, horn, jaw, mouthFire, eyeShut, hot, t, whelp } = h;
    // corne arrière
    hornShape(ctx, -8, -12, -46, -30, -40, -10, horn, OUT, 0.8);
    // mâchoire inférieure
    ctx.save();
    ctx.translate(-6, 6);
    ctx.rotate(jaw);
    ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(40, 0); ctx.quadraticCurveTo(44, 4, 38, 8); ctx.lineTo(4, 12); ctx.quadraticCurveTo(-8, 10, -4, -2); ctx.closePath();
    fillStroke(ctx, volume(ctx, 16, 4, 24, redD), OUT, 2.4);
    ctx.fillStyle = belly;
    ctx.beginPath(); ctx.moveTo(4, 9); ctx.lineTo(36, 6); ctx.lineTo(34, 8); ctx.lineTo(6, 12); ctx.closePath(); ctx.fill();
    // dents du bas
    ctx.fillStyle = '#fffaf0';
    for (let i = 0; i < 5; i++) { const x = 8 + i * 6.5; ctx.beginPath(); ctx.moveTo(x - 2, -1); ctx.lineTo(x, -6); ctx.lineTo(x + 2, -1); ctx.fill(); }
    // langue
    ctx.fillStyle = '#9a1f3a';
    ctx.beginPath(); ctx.moveTo(2, 0); ctx.quadraticCurveTo(20, 2, 30, -2); ctx.quadraticCurveTo(20, 5, 2, 4); ctx.fill();
    ctx.restore();
    // intérieur de la gueule (visible quand elle s'ouvre) et feu
    if (jaw > 0.12) {
      ctx.save();
      ctx.fillStyle = '#3a0608';
      ctx.beginPath(); ctx.moveTo(-6, 4); ctx.lineTo(38, 2); ctx.lineTo(38 * Math.cos(jaw), 6 + 38 * Math.sin(jaw)); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (mouthFire > 0) {
      const mx = 30;
      const my = 6 + Math.sin(jaw) * 14;
      glow(ctx, mx, my, 22 + mouthFire * 26, '#ff9a1f', mouthFire);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const k = (t * 3 + i / 6) % 1;
        ctx.fillStyle = `rgba(255,${220 - k * 140},${80 - k * 60},${mouthFire * (1 - k) * 0.8})`;
        ctx.beginPath(); ctx.arc(mx + k * 26 * mouthFire, my + Math.sin(i * 2.3 + t * 9) * 4 * k, 3 + k * 6 * mouthFire, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // crâne et museau
    ctx.beginPath();
    ctx.moveTo(-16, 6);
    ctx.bezierCurveTo(-20, -10, -10, -20, 6, -18);
    ctx.bezierCurveTo(16, -16, 22, -12, 30, -10);
    ctx.bezierCurveTo(40, -8, 46, -4, 44, 2);
    ctx.quadraticCurveTo(42, 6, 36, 6);
    ctx.lineTo(-16, 6);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 8, -6, 30, red, 0.22, -0.35), OUT, 2.5);
    // dents du haut
    ctx.fillStyle = '#fffaf0'; ctx.strokeStyle = OUT; ctx.lineWidth = 0.8;
    for (let i = 0; i < 5; i++) { const x = 10 + i * 6.5; ctx.beginPath(); ctx.moveTo(x - 2, 5); ctx.lineTo(x, 10 + (i === 1 ? 3 : 0)); ctx.lineTo(x + 2, 5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    // écailles du museau et reflet
    ctx.fillStyle = rgba(redL, 0.45);
    ellipse(ctx, 18, -12, 14, 3, -0.08); ctx.fill();
    // naseau
    ctx.fillStyle = '#2a0606';
    ellipse(ctx, 38, -4, 2.6, 1.6, -0.3); ctx.fill();
    // arcade et œil
    ctx.beginPath(); ctx.moveTo(-6, -14); ctx.quadraticCurveTo(6, -22, 18, -12); ctx.lineTo(16, -9); ctx.quadraticCurveTo(6, -15, -4, -10); ctx.closePath();
    fillStroke(ctx, redD, OUT, 1.6);
    if (eyeShut < 1) {
      ctx.save();
      ellipse(ctx, 7, -7, 6, 4.2 * (1 - eyeShut), -0.15);
      ctx.clip();
      glow(ctx, 7, -7, 12, hot ? '#ff4a1f' : '#ffd23f', 0.8);
      ctx.fillStyle = hot ? '#ff7a2a' : '#ffd84a';
      ellipse(ctx, 7, -7, 6, 4.2, -0.15); ctx.fill();
      ctx.fillStyle = '#1a0600';
      ellipse(ctx, 8, -7, 1.3, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ellipse(ctx, 5, -9, 1.4, 1); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.5;
    ellipse(ctx, 7, -7, 6, Math.max(0.5, 4.2 * (1 - eyeShut)), -0.15); ctx.stroke();
    // collerette d'épines sur la joue
    for (const [x, y, a, l] of [[-12, 2, 2.6, 9], [-14, -4, 2.9, 8], [-10, 8, 2.2, 7]]) spike(ctx, x, y, a + Math.PI / 2, l, redD, OUT);
    // corne avant
    hornShape(ctx, 0, -16, -40, -42, -30, -16, horn, OUT, 1);
    if (!whelp) hornShape(ctx, 20, -14, 14, -28, 12, -16, horn, OUT, 0.5);
  }

  // Corne recourbée de (x0, y0) vers la pointe (tx, ty), courbure par (cx, cy)
  function hornShape(ctx, x0, y0, tx, ty, cx, cy, col, OUT, w) {
    // épaisseur à la base, perpendiculaire à la direction de la corne
    const a = Math.atan2(ty - y0, tx - x0) + Math.PI / 2;
    const bw = 7 * w;
    const nx = Math.cos(a) * bw;
    const ny = Math.sin(a) * bw;
    ctx.beginPath();
    ctx.moveTo(x0 + nx, y0 + ny);
    ctx.quadraticCurveTo(cx + nx * 0.6, cy + ny * 0.6, tx, ty);
    ctx.quadraticCurveTo(cx - nx * 0.5, cy - ny * 0.5, x0 - nx, y0 - ny);
    ctx.closePath();
    const g = ctx.createLinearGradient(x0, y0, tx, ty);
    g.addColorStop(0, shade(col, -0.25)); g.addColorStop(1, col);
    fillStroke(ctx, g, OUT, 1.8);
    ctx.strokeStyle = rgba('#7a6440', 0.5); ctx.lineWidth = 1;
    for (const k of [0.3, 0.5, 0.7]) {
      const x = lerp(x0, tx, k);
      const y = lerp(y0, ty, k);
      ctx.beginPath(); ctx.moveTo(x - 3 * w, y + 2); ctx.lineTo(x + 3 * w, y - 1); ctx.stroke();
    }
  }

  window.BossArt.dragon = dragon;
})();

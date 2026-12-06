/*
 * Grignotor le Mimic : un coffre au trésor vivant. Planches de bois veinées, bandes de fer rivetées, coins dorés,
 * serrure dont le trou luit ; le couvercle s'ouvre sur deux rangées de crocs, une longue langue violette qui bave et
 * deux yeux jaunes tapis au fond, au-dessus d'un tas de pièces. Six pattes d'insecte griffues.
 * Animations : respiration du couvercle, trottinement (pattes en trépied), morsure (le couvercle s'ouvre en grand puis
 * claque), vomi de butin (cast vomit : il se cabre, gueule béante, puis crache ; couleur selon le butin), bond (leap :
 * accroupi puis étiré), rage (lueur rouge, vapeur), mort (couvercle arraché, langue pendante, pièces qui se déversent).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 46;
  const HINGE = [-50, -8];
  // couleurs du butin vomi (Rules.MIMIC.vomit.loot)
  const LOOT_COLOR = { armes: '#c9ccd6', os: '#efe6cf', bile: '#8fe04a', pieces: '#ffd23f' };

  function mimic(ctx, o) {
    const A = U.anim(o, 60);
    const t = A.t;
    const D = A.dying;
    const angry = A.phase > 0 || A.enraged;
    const C = U.palette(o);
    const OUT = C('#1a0d06');
    const wood = C('#8a5a2e');
    const woodD = C('#5a3718');
    const iron = C('#4a4c55');
    const gold = C('#e0b23a');
    const mouthCol = A.enraged ? '#8a0a12' : '#5e0c18';

    // ---------- Pose ----------
    const mv = A.move;
    const walk = A.walk;
    let open = 0.3 + Math.sin(t * 2.6) * 0.06 + (angry ? 0.06 : 0);
    let bodyY = -Math.abs(Math.sin(walk)) * 3 * mv;
    let tilt = Math.sin(walk) * 0.04 * mv;
    let squashY = 1;
    let tongueOut = 1;
    let legSpread = 0; // pattes repliées (-) ou tendues (+)
    let spew = null;
    let eyeMood = 0;

    const S = U.strike(A, 0.45, 0.6);
    if (S.k > 0) {
      // morsure : grande ouverture puis CLAC
      open = lerp(open, 1.15, S.wind);
      open = lerp(open, 0.02, S.hit);
      open = lerp(open, 0.3, S.rec);
      tilt += -0.12 * S.wind + 0.16 * S.hit * (1 - S.rec);
      squashY = 1 + 0.06 * S.wind - 0.1 * S.hit * (1 - S.rec);
      tongueOut = 1 - S.wind;
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      if (cast.kind === 'vomit') {
        const rear = smooth(seg(p, 0, 0.8));
        const throwK = easeOut(seg(p, 0.82, 1));
        open = lerp(open, 1.05, rear);
        tilt += -0.25 * rear + 0.45 * throwK;
        squashY = 1 + 0.08 * rear - 0.12 * throwK;
        const kind = LOOT_COLOR[cast.loot] ? cast.loot : 'pieces';
        spew = { k: Math.max(rear * 0.35, throwK), color: LOOT_COLOR[kind], kind };
        tongueOut = 0.4;
      } else if (cast.kind === 'leap') {
        const crouch = seg(p, 0, 0.15);
        if (p < 0.15) { squashY = 1 - 0.18 * smooth(crouch); legSpread = -1; open = 0.15; }
        else { squashY = 1.08; legSpread = 1; open = 0.55 + Math.sin(t * 20) * 0.15; tilt += -0.1; }
      }
    }
    // au repos : il « goûte » l'air de temps en temps
    if (!D && mv < 0.2 && S.k <= 0 && !cast) {
      const u = (t + A.seed * 0.01) % 6;
      if (u > 4.8) { const y = Math.sin(((u - 4.8) / 1.2) * Math.PI); open += y * 0.25; tongueOut = 1 + y * 0.5; }
    }

    // ---------- Mort ----------
    let lidOff = 0;
    let coins = 0;
    let legsCurl = 0;
    if (D) {
      const shake = seg(D, 0, 0.25);
      const flop = easeOut(seg(D, 0.2, 0.45));
      open = lerp(0.3, 2.3, flop) + Math.sin(t * 40) * 0.05 * shake * (1 - flop);
      tongueOut = 1.6;
      legsCurl = smooth(seg(D, 0.3, 0.6));
      bodyY = 8 * legsCurl;
      tilt = 0.12 * legsCurl;
      coins = seg(D, 0.35, 1);
      lidOff = seg(D, 0.5, 0.75);
      eyeMood = 1;
    }

    if (!o.noShadow) shadow(ctx, 62, GROUND, 0.36);

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // ---------- Pattes (côté éloigné) ----------
    const legs = [[-38, 0], [-6, 1], [26, 0]];
    const drawLeg = (x, ph, far) => {
      const phase = walk + ph * Math.PI + (far ? Math.PI : 0);
      const [fx, fy] = U.stepFoot(phase, 9 * mv, 7 * mv);
      const hip = [x + (far ? 6 : 0), 24 + bodyY];
      let foot = [x + 10 + fx + legSpread * 6 + (far ? 6 : 0), GROUND - 4 + fy - (legSpread < 0 ? -2 : 0)];
      if (legsCurl) foot = [lerp(foot[0], hip[0] + 6, legsCurl), lerp(foot[1], hip[1] + 4, legsCurl)];
      const [kx, ky] = ik(hip[0], hip[1], foot[0], foot[1], 14, 16, -1);
      const col = far ? C('#2a180a') : C('#3e2410');
      limb(ctx, hip[0], hip[1], kx, ky, 4.5, 3.5); fillStroke(ctx, col, OUT, 2);
      limb(ctx, kx, ky, foot[0], foot[1], 3.5, 2); fillStroke(ctx, col, OUT, 2);
      // griffe
      ctx.fillStyle = C('#efe6cf');
      ctx.beginPath(); ctx.moveTo(foot[0] - 2, foot[1] - 1); ctx.quadraticCurveTo(foot[0] + 6, foot[1], foot[0] + 4, foot[1] + 5); ctx.lineTo(foot[0], foot[1] + 2); ctx.closePath();
      fillStroke(ctx, C('#efe6cf'), OUT, 1.2);
      // genou pointu
      ctx.beginPath(); ctx.moveTo(kx - 2, ky - 1); ctx.lineTo(kx + 1, ky - 7); ctx.lineTo(kx + 3, ky); ctx.closePath(); fillStroke(ctx, col, OUT, 1.2);
    };
    for (const [x, ph] of legs) drawLeg(x, ph, true);

    // ---------- Mort : le couvercle arraché vole derrière lui et retombe à plat ----------
    if (lidOff > 0) {
      const k = lidOff;
      ctx.save();
      ctx.translate(lerp(HINGE[0], -170, k), lerp(HINGE[1] + bodyY, GROUND - 4, k) - Math.sin(k * Math.PI) * 60);
      ctx.rotate(lerp(-open, -TAU + 0.12, easeOut(k)));
      drawLid(ctx, C, OUT, wood, iron, gold);
      ctx.restore();
    }

    ctx.translate(0, bodyY);
    // pivot au pied avant pour la bascule
    ctx.translate(40, 30); ctx.rotate(tilt); ctx.scale(1, squashY); ctx.translate(-40, -30);

    // ---------- Intérieur de la gueule (derrière le couvercle) ----------
    const lidA = -open;
    const lidLen = 100;
    // la gueule : bornée à l'ouverture maximale du coffre ; sans couvercle, il ne reste qu'un trou sombre
    const inner = lerp(Math.min(open, 1.25), 0.14, D ? smooth(seg(D, 0.25, 0.5)) : 0);
    const tipX = HINGE[0] + Math.cos(-inner) * lidLen;
    const tipY = HINGE[1] + Math.sin(-inner) * lidLen;
    if (inner > 0.05) {
      const mg = ctx.createLinearGradient(0, tipY, 0, HINGE[1]);
      mg.addColorStop(0, C('#1a0206'));
      mg.addColorStop(1, C(mouthCol));
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.moveTo(HINGE[0], HINGE[1]); ctx.lineTo(tipX, tipY); ctx.lineTo(50, -6); ctx.closePath(); ctx.fill();
      // tas de pièces au fond
      for (let i = 0; i < 9; i++) {
        const x = -40 + i * 9 + (i % 2) * 3;
        const y = -10 - (i % 3) * 2;
        ellipse(ctx, x, y, 5, 2.4); fillStroke(ctx, volume(ctx, x, y, 6, gold), OUT, 0.8);
      }
      // reflet sur une pièce
      ctx.fillStyle = `rgba(255,255,220,${0.5 + Math.sin(t * 4) * 0.5})`;
      U.star(ctx, -22, -14, 3.5, 1, 4); ctx.fill();
      // yeux tapis au fond
      const eyeK = clamp((inner - 0.08) / 0.3);
      if (eyeK > 0) {
        for (const [ex, ey, r] of [[-28, -20, 6.5], [-12, -23, 5.5]]) {
          const yy = HINGE[1] + (ey - HINGE[1]) * Math.min(1, inner * 1.6);
          if (eyeMood) {
            ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(ex - 4, yy - 4); ctx.lineTo(ex + 4, yy + 4); ctx.moveTo(ex + 4, yy - 4); ctx.lineTo(ex - 4, yy + 4); ctx.stroke();
            continue;
          }
          glow(ctx, ex, yy, r * 3, angry ? '#ff3a1c' : '#ffd23f', eyeK * 0.8);
          ctx.fillStyle = angry ? '#ff5a2a' : '#ffe35a';
          ellipse(ctx, ex, yy, r, r * 0.75 * eyeK); ctx.fill();
          ctx.fillStyle = '#1a0600';
          ellipse(ctx, ex + 1.5, yy, 1.4, r * 0.65 * eyeK); ctx.fill();
        }
      }
      // vomi de butin
      if (spew) drawSpew(ctx, spew, t);
    }

    // ---------- Coffre ----------
    // côté (perspective) et façade
    ctx.beginPath(); ctx.moveTo(-50, -8); ctx.lineTo(-56, -4); ctx.lineTo(-56, 28); ctx.lineTo(-50, 34); ctx.closePath();
    fillStroke(ctx, woodD, OUT, 2.2);
    rr(ctx, -50, -8, 100, 42, 4);
    const fg = ctx.createLinearGradient(0, -8, 0, 34);
    fg.addColorStop(0, shade(wood, 0.12)); fg.addColorStop(1, woodD);
    fillStroke(ctx, fg, OUT, 2.6);
    // planches et veinures
    ctx.strokeStyle = rgba('#2a1406', 0.55); ctx.lineWidth = 1.4;
    for (const y of [6, 20]) { ctx.beginPath(); ctx.moveTo(-48, y); ctx.lineTo(48, y); ctx.stroke(); }
    ctx.strokeStyle = rgba('#2a1406', 0.25); ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) { const y = -2 + (i % 3) * 14 + 3; const x = -40 + hash(i) * 60; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 10, y - 2, x + 22, y); ctx.stroke(); }
    // bandes de fer verticales, rivets
    for (const x of [-30, 22]) {
      rr(ctx, x, -8, 9, 42, 2); fillStroke(ctx, volume(ctx, x + 4, 10, 20, iron), OUT, 1.6);
      ctx.fillStyle = C('#9aa0ad');
      for (const y of [-3, 12, 28]) { ctx.beginPath(); ctx.arc(x + 4.5, y, 1.6, 0, TAU); ctx.fill(); }
    }
    // coins dorés
    for (const [x, y, sx, sy] of [[-50, 34, 1, -1], [50, 34, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 12 * sx, y); ctx.lineTo(x + 4 * sx, y + 6 * sy); ctx.lineTo(x, y + 12 * sy); ctx.closePath();
      fillStroke(ctx, volume(ctx, x + 4 * sx, y + 4 * sy, 10, gold), OUT, 1.4);
    }
    // serrure (le trou luit en rage)
    ctx.save(); ctx.translate(2, 6);
    rr(ctx, -8, -9, 16, 18, 3); fillStroke(ctx, volume(ctx, 0, 0, 12, gold), OUT, 1.6);
    if (angry || D) glow(ctx, 0, 1, 10, '#ff3a1c', 0.8);
    ctx.fillStyle = angry ? '#ff4a1f' : '#1a0d06';
    ellipse(ctx, 0, -1, 2.6, 2.6); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-1.6, 0); ctx.lineTo(1.6, 0); ctx.lineTo(2.2, 6); ctx.lineTo(-2.2, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    // crocs du bas, sur le rebord
    ctx.fillStyle = C('#f4ecd6'); ctx.strokeStyle = OUT; ctx.lineWidth = 1;
    for (let i = 0; i < 11; i++) {
      const x = -44 + i * 8.6;
      const h = 7 + (i % 3 === 1 ? 4 : 0);
      ctx.beginPath(); ctx.moveTo(x - 3.6, -7); ctx.quadraticCurveTo(x - 1, -7 - h * 0.6, x, -7 - h); ctx.quadraticCurveTo(x + 1, -7 - h * 0.6, x + 3.6, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    // ---------- Langue ----------
    if (tongueOut > 0.05 && inner > 0.08) {
      const sway = Math.sin(t * 3) * 4;
      const L = tongueOut;
      ctx.beginPath();
      ctx.moveTo(10, -8);
      ctx.bezierCurveTo(30, -14, 44 + 6 * L, -10, 52 + 4 * L, 0);
      ctx.bezierCurveTo(58 + 6 * L, 12 * L, 60 + sway, 20 * L, 54 + sway, 28 * L + 2);
      ctx.quadraticCurveTo(48 + sway, 30 * L + 2, 46 + sway * 0.5, 22 * L);
      ctx.bezierCurveTo(48, 10 * L, 42, 2, 28, -2);
      ctx.quadraticCurveTo(18, -2, 10, -2);
      ctx.closePath();
      fillStroke(ctx, volume(ctx, 40, 4, 20, C('#b03a6a'), 0.3, -0.3), OUT, 2);
      ctx.strokeStyle = rgba('#5a0a2a', 0.6); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(24, -5); ctx.bezierCurveTo(40, -6, 52, 4, 52 + sway * 0.6, 18 * L); ctx.stroke();
      // bave qui goutte
      const dk = (t * 0.8) % 1;
      ctx.fillStyle = 'rgba(200,240,255,.75)';
      ctx.beginPath(); ctx.moveTo(52 + sway, 28 * L); ctx.quadraticCurveTo(54 + sway, 28 * L + dk * 14, 52 + sway, 30 * L + dk * 16); ctx.quadraticCurveTo(50 + sway, 28 * L + dk * 14, 52 + sway, 28 * L); ctx.fill();
    }

    // ---------- Couvercle (encore sur sa charnière) ----------
    if (lidOff <= 0) {
      ctx.save();
      ctx.translate(HINGE[0], HINGE[1]);
      ctx.rotate(lidA);
      drawLid(ctx, C, OUT, wood, iron, gold);
      ctx.restore();
    }

    // vapeur de rage
    if (angry && !D) {
      U.rising(ctx, t * 1.4, 5, (k, i, r) => {
        ctx.fillStyle = `rgba(255,220,220,${0.3 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(tipX + r * 10 + 10, tipY - k * 30, 3 + k * 6, 0, TAU); ctx.fill();
      });
    }
    ctx.restore();

    // ---------- Pattes (côté proche) ----------
    for (const [x, ph] of legs) drawLeg(x, ph, false);

    // ---------- Mort : pièces qui se déversent ----------
    if (coins > 0) {
      for (let i = 0; i < 26; i++) {
        const st = hash(i) * 0.6;
        const k = clamp((coins - st) / 0.4);
        if (k <= 0) continue;
        const vx = 30 + hash(i + 3) * 80;
        const x = 40 + vx * k;
        const y = -6 + bodyY - 40 * k + 60 * k * k * 1.6;
        const yy = Math.min(GROUND - 2 - hash(i + 9) * 6, y);
        ctx.save(); ctx.translate(x, yy); ctx.scale(Math.abs(Math.cos(k * 8 + i)) * 0.8 + 0.2, 1);
        ellipse(ctx, 0, 0, 4, 4); fillStroke(ctx, volume(ctx, 0, 0, 5, gold), OUT, 0.8);
        ctx.restore();
      }
    }
    if (lidOff > 0.85) U.dust(ctx, -120, GROUND, (lidOff - 0.85) / 0.15, 40);
    if (D > 0.6) U.dizzy(ctx, -20, -30 + bodyY, t, 26, 3);
  }

  // Le couvercle, dessiné depuis sa charnière (0, 0) vers la droite : crocs dessous, dôme dessus
  function drawLid(ctx, C, OUT, wood, iron, gold) {
    // crocs du haut (dessous du couvercle)
    ctx.fillStyle = C('#f4ecd6'); ctx.strokeStyle = OUT; ctx.lineWidth = 1;
    for (let i = 0; i < 11; i++) {
      const x = 6 + i * 8.6;
      const h = 7 + (i % 3 === 0 ? 5 : 0);
      ctx.beginPath(); ctx.moveTo(x - 3.6, 1); ctx.quadraticCurveTo(x - 1, 1 + h * 0.6, x, 1 + h); ctx.quadraticCurveTo(x + 1, 1 + h * 0.6, x + 3.6, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    // couvercle bombé
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(100, 2);
    ctx.bezierCurveTo(102, -18, 84, -28, 50, -28);
    ctx.bezierCurveTo(16, -28, -2, -18, 0, 2);
    ctx.closePath();
    const lg = ctx.createLinearGradient(0, -28, 0, 2);
    lg.addColorStop(0, shade(wood, 0.25)); lg.addColorStop(1, wood);
    fillStroke(ctx, lg, OUT, 2.6);
    ctx.strokeStyle = rgba('#2a1406', 0.5); ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(8, -12); ctx.bezierCurveTo(30, -22, 70, -22, 94, -12); ctx.stroke();
    // bandes de fer du couvercle
    for (const x of [20, 72]) {
      ctx.beginPath(); ctx.moveTo(x, 2); ctx.bezierCurveTo(x - 1, -14, x + 1, -24, x + 2, -27); ctx.lineTo(x + 11, -27); ctx.bezierCurveTo(x + 10, -22, x + 9, -12, x + 9, 2); ctx.closePath();
      fillStroke(ctx, volume(ctx, x + 5, -12, 16, iron), OUT, 1.4);
      ctx.fillStyle = C('#9aa0ad');
      for (const y of [-4, -18]) { ctx.beginPath(); ctx.arc(x + 4.8, y, 1.5, 0, TAU); ctx.fill(); }
    }
    // rebord doré et charnière
    rr(ctx, -2, -1, 104, 5, 2); fillStroke(ctx, volume(ctx, 50, 1, 50, gold), OUT, 1.4);
    ellipse(ctx, 2, 0, 4.5, 4.5); fillStroke(ctx, iron, OUT, 1.4);
  }

  // Le butin vomi : un jet qui sort de la gueule, couleur et forme selon l'objet
  function drawSpew(ctx, s, t) {
    const k = s.k;
    glow(ctx, 20, -16, 30 + k * 30, s.color, k);
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const u = (t * 2.2 + i / 14) % 1;
      const x = 10 + u * 90 * k;
      const y = -16 - Math.sin(u * Math.PI) * 18 * k + (hash(i) - 0.5) * 16 * u;
      ctx.globalAlpha = (1 - u) * k;
      ctx.fillStyle = s.color;
      ctx.strokeStyle = 'rgba(0,0,0,.5)';
      ctx.lineWidth = 1;
      if (s.kind === 'pieces') { ellipse(ctx, x, y, 4, 4); ctx.fill(); ctx.stroke(); }
      else if (s.kind === 'os') { ctx.save(); ctx.translate(x, y); ctx.rotate(u * 9 + i); rr(ctx, -6, -1.6, 12, 3.2, 1.6); ctx.fill(); ctx.stroke(); ctx.restore(); }
      else if (s.kind === 'armes') { ctx.save(); ctx.translate(x, y); ctx.rotate(u * 7 + i); ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, -1.5); ctx.lineTo(9, 0); ctx.lineTo(7, 1.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
      else { ellipse(ctx, x, y, 4 + u * 5, 3 + u * 4); ctx.fill(); }
    }
    ctx.restore();
  }

  window.BossArt.mimic = mimic;
})();

/*
 * Lilith le Chat (et ses chatons, o.kitten) : une chatte tricolore magicienne façon Cheshire. Pelage roux, noir et
 * blanc ébouriffé, grosse tête aux joues pelucheuses, immenses yeux jaunes aux pupilles fendues, sourire démesuré,
 * haut-de-forme penché (ruban rose, une carte glissée dedans), collier à grelot doré, longue queue rayée en point
 * d'interrogation au bout touffu. Elle se tient à quatre pattes, chaussettes blanches.
 * Animations : respiration, queue qui ondule, oreille qui frémit, clignement lent, trot (pattes en diagonale), coup
 * de griffe (patte levée puis trois griffures roses), cartes (cast cards : elle se dresse, sort un éventail de cartes
 * puis les lance), bond (cast leap : accroupie, le derrière qui frétille, puis étirée en plein saut), disparition
 * (o.vanish : il ne reste que les yeux et le sourire), étourdie (yeux en spirale), rage (poils hérissés, pupilles en
 * fente rouge), mort (le chapeau tombe, puis elle s'efface de la queue à la tête et seul le sourire reste un instant).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 40;
  const HEAD = [30, -30];

  function lilith(ctx, o) {
    const A = U.anim(o, 52);
    const t = A.t;
    const D = A.dying;
    const kitten = !!o.kitten;
    const angry = A.enraged || A.phase >= 2;
    const C = U.palette(o);
    const OUT = C('#2a160c');
    const OR = C('#c97a35');
    const ORD = C('#8e4f1f');
    const BK = C('#2a201a');
    const WH = C('#f6efe2');
    const pink = C('#ff6fc8');

    // Disparue : seuls les yeux et le sourire flottent (et quelques rayures)
    if (o.vanish && !D) {
      ctx.save();
      const y = -40 + Math.sin(t * 2) * 4;
      ctx.globalAlpha *= 0.8 + Math.sin(t * 5) * 0.15;
      ctx.strokeStyle = rgba('#c97a35', 0.35); ctx.lineWidth = 5;
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.6 + i / 3) % 1;
        ctx.globalAlpha = 0.4 * Math.sin(k * Math.PI);
        ctx.beginPath(); ctx.arc(-20 + i * 14, y + 30 - k * 20, 10, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      }
      ctx.globalAlpha = 0.85 + Math.sin(t * 5) * 0.15;
      face(ctx, C, OUT, 4, y, t, { dil: 0.5, grin: 1.15, blink: 1, angry, scale: 1.1 });
      ctx.restore();
      return;
    }

    // ---------- Pose ----------
    const mv = A.move;
    const walk = A.walk;
    let bodyY = -Math.abs(Math.sin(walk)) * 3 * mv + Math.sin(t * 2.4) * 0.8;
    let bodyA = 0;
    let rear = 0; // dressée sur les pattes arrière
    let crouch = 0;
    let stretch = 0;
    let wiggle = 0;
    let paw = null; // patte avant levée (x, y) dans le repère du corps
    let scratch = 0;
    let fan = 0; // éventail de cartes
    let fling = 0;
    let dil = angry ? 0.15 : 0.35; // dilatation des pupilles
    let grinK = 1;
    let headA = Math.sin(t * 1.1) * 0.05;

    const S = U.strike(A, 0.45, 0.6);
    if (S.k > 0) {
      rear = 0.35 * S.wind * (1 - S.rec);
      paw = [lerp(lerp(26, 30, S.wind), 52, S.hit), lerp(lerp(30, -26, S.wind), 18, S.hit)];
      if (S.rec) paw = [lerp(paw[0], 26, S.rec), lerp(paw[1], 34, S.rec)];
      scratch = S.hit * (1 - S.rec);
      dil = lerp(dil, 0.9, S.wind);
      headA += 0.1 * S.hit;
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      if (cast.kind === 'leap') {
        if (p < 0.15) { crouch = smooth(p / 0.08 > 1 ? 1 : p / 0.08); wiggle = Math.sin(t * 28) * crouch; dil = 1; }
        else { stretch = 1; dil = 1; bodyA = -0.12; }
      } else {
        // cartes (et autres) : dressée, l'éventail apparaît dans sa patte puis les cartes partent
        const up = smooth(seg(p, 0, 0.3));
        rear = 0.6 * up;
        fan = smooth(seg(p, 0.1, 0.5));
        fling = easeOut(seg(p, 0.85, 1));
        paw = [lerp(26, 18, up), lerp(34, -30, up)];
        if (fling) { paw = [lerp(18, 56, fling), lerp(-30, -6, fling)]; fan *= 1 - fling; }
        dil = 0.2;
        grinK = 1.15;
      }
    }

    // ---------- Mort ----------
    let hatFall = 0;
    let fadeTail = 1, fadeBody = 1, fadeHead = 1, fadeGrin = 1;
    let deadEyes = false;
    if (D) {
      const st = seg(D, 0, 0.25);
      bodyY += Math.sin(st * Math.PI * 3) * 3;
      headA = Math.sin(t * 8) * 0.12 * (1 - st);
      hatFall = seg(D, 0.15, 0.45);
      fadeTail = 1 - smooth(seg(D, 0.25, 0.45));
      fadeBody = 1 - smooth(seg(D, 0.35, 0.6));
      fadeHead = 1 - smooth(seg(D, 0.5, 0.75));
      fadeGrin = 1 - smooth(seg(D, 0.85, 1));
      deadEyes = true;
      grinK = 1.1;
    }

    if (!kitten && !o.noShadow) shadow(ctx, 46 * (D ? fadeBody : 1) + 4, GROUND, 0.32 * (D ? Math.max(0.2, fadeBody) : 1));

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!kitten) { ctx.translate(0, GROUND); ctx.scale(1.12, 1.12); ctx.translate(0, -GROUND); }
    // Repère du corps : dressée (pivot aux pattes arrière), accroupie, étirée, derrière qui frétille
    ctx.translate(0, bodyY + crouch * 10 - stretch * 6);
    ctx.translate(-22, 30); ctx.rotate(bodyA - rear * 0.55); ctx.translate(22, -30);
    if (stretch) { ctx.scale(1.15, 0.9); }

    // ---------- Pattes (côté éloigné) ----------
    const legs = (far) => {
      const col = far ? shade(OR, -0.35) : OR;
      const sock = far ? shade(WH, -0.25) : WH;
      // arrière
      {
        const ph = walk + (far ? 0 : Math.PI);
        const [sx, sy] = U.stepFoot(ph, 10 * mv, 7 * mv);
        let foot = [-24 + sx + (far ? 6 : 0) + wiggle * 3, GROUND - bodyY - crouch * 10 + sy - (far ? 2 : 0)];
        if (stretch) foot = [-56, GROUND - 22];
        const hip = [-20 + (far ? 6 : 0), 4];
        const knee = [hip[0] + 10, (hip[1] + foot[1]) / 2 + 2];
        limb(ctx, hip[0], hip[1], knee[0], knee[1], 11, 6); fillStroke(ctx, col, OUT, 2);
        limb(ctx, knee[0], knee[1], foot[0], foot[1] - 3, 6, 5); fillStroke(ctx, col, OUT, 2);
        ellipse(ctx, foot[0] + 3, foot[1] - 2, 7, 4.5); fillStroke(ctx, sock, OUT, 1.6);
      }
      // avant
      if (!(paw && !far)) {
        const ph = walk + (far ? Math.PI : 0);
        const [sx, sy] = U.stepFoot(ph, 10 * mv, 8 * mv);
        let foot = [22 + sx + (far ? 6 : 0), GROUND - bodyY - crouch * 10 + sy - (far ? 2 : 0)];
        if (rear && !far) foot = [foot[0] + 2, foot[1] - rear * 26];
        if (stretch) foot = [64, GROUND - 40];
        const sh = [20 + (far ? 4 : 0), 4];
        limb(ctx, sh[0], sh[1], foot[0], foot[1] - 3, 7, 5); fillStroke(ctx, col, OUT, 2);
        ctx.fillStyle = sock;
        limb(ctx, lerp(sh[0], foot[0], 0.55), lerp(sh[1], foot[1], 0.55), foot[0], foot[1] - 3, 5.5, 5); fillStroke(ctx, sock, OUT, 1.4);
        ellipse(ctx, foot[0] + 3, foot[1] - 2, 7, 4.5); fillStroke(ctx, sock, OUT, 1.6);
      }
    };

    // ---------- Queue rayée en point d'interrogation ----------
    if (fadeTail > 0) {
      ctx.save();
      ctx.globalAlpha *= fadeTail;
      const n = 15;
      const pts = [];
      let x = -32, y = -6;
      let a = -Math.PI * 0.82 - mv * 0.25 - stretch * 0.2 + wiggle * 0.2;
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        pts.push([x, y]);
        a += 0.1 + u * 0.12 + Math.sin(t * 2.6 - u * 3) * 0.06 + (angry ? Math.sin(t * 20 + u * 6) * 0.04 : 0) - mv * 0.05;
        x += Math.cos(a) * 5.2;
        y += Math.sin(a) * 5.2;
      }
      const P = U.chain(ctx, n, (u) => pts[Math.round(u * n)], (u) => (kitten ? 4 : 6.5) - u * 1.5 + (u > 0.86 ? 2.5 * (angry ? 1.4 : 1) : 0) + (angry ? 1 : 0),
        (u) => (u > 0.86 ? BK : Math.floor(u * 8) % 2 ? BK : OR), OUT, 2);
      void P;
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha *= fadeBody;
    legs(true);

    // ---------- Corps ----------
    ctx.save();
    ctx.translate(wiggle * 3, 0);
    const bodyPath = () => {
      ctx.beginPath();
      ctx.moveTo(-36, 4);
      ctx.bezierCurveTo(-40, -20, -12, -26, 8, -22);
      ctx.bezierCurveTo(26, -20, 36, -8, 34, 8);
      ctx.bezierCurveTo(32, 24, 0, 26, -20, 22);
      ctx.bezierCurveTo(-36, 20, -36, 12, -36, 4);
      ctx.closePath();
    };
    bodyPath();
    fillStroke(ctx, volume(ctx, -2, -6, 40, OR, 0.15, -0.3), OUT, 2.4);
    ctx.save();
    bodyPath(); ctx.clip();
    // taches noires et ventre blanc
    ctx.fillStyle = BK;
    ctx.beginPath(); ctx.ellipse(-18, -16, 16, 11, 0.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(6, -22, 8, 6, -0.2, 0, TAU); ctx.fill();
    ctx.fillStyle = WH;
    ctx.beginPath(); ctx.ellipse(16, 16, 24, 14, -0.15, 0, TAU); ctx.fill();
    // rayures rousses foncées
    ctx.strokeStyle = rgba(ORD, 0.7); ctx.lineWidth = 2.4;
    for (const x of [-30, -6, 2]) { ctx.beginPath(); ctx.moveTo(x, -24); ctx.quadraticCurveTo(x + 4, -12, x + 1, -2); ctx.stroke(); }
    ctx.restore();
    // poils hérissés en rage
    if (angry) {
      ctx.fillStyle = OR; ctx.strokeStyle = OUT; ctx.lineWidth = 1.4;
      for (let i = 0; i < 8; i++) {
        const x = -32 + i * 7;
        const y = -20 - Math.sin(i / 7 * Math.PI) * 4;
        ctx.beginPath(); ctx.moveTo(x - 3, y + 3); ctx.lineTo(x + Math.sin(t * 30 + i) * 1, y - 7); ctx.lineTo(x + 3, y + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
    legs(false);
    // patte levée (griffe / cartes)
    if (paw) {
      const sh = [22, 2];
      limb(ctx, sh[0], sh[1], paw[0], paw[1], 7, 5.5); fillStroke(ctx, OR, OUT, 2);
      ellipse(ctx, paw[0], paw[1], 7, 6); fillStroke(ctx, WH, OUT, 1.6);
      if (scratch > 0.2 || fan === 0 && fling === 0 && !cast) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.4;
        for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(paw[0] + 5, paw[1] + k * 3); ctx.lineTo(paw[0] + 10, paw[1] + k * 4 - 1); ctx.stroke(); }
      }
      if (fan > 0) cardFan(ctx, C, OUT, paw, fan, t);
    }
    ctx.restore();

    // ---------- Collier à grelot ----------
    ctx.save();
    ctx.globalAlpha *= fadeHead;
    ctx.strokeStyle = pink; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(HEAD[0] - 2, HEAD[1] + 10, 20, 0.6, 2.4); ctx.stroke();
    const bell = [HEAD[0] - 2 + Math.sin(t * 3) * 1.5, HEAD[1] + 31];
    ellipse(ctx, bell[0], bell[1], 5, 5); fillStroke(ctx, volume(ctx, bell[0], bell[1], 6, C('#ffd23f')), OUT, 1.2);
    ctx.fillStyle = OUT; ctx.fillRect(bell[0] - 2.5, bell[1] + 1, 5, 1.2);
    ctx.restore();

    // ---------- Tête ----------
    ctx.save();
    ctx.translate(HEAD[0], HEAD[1]);
    ctx.rotate(headA);
    if (kitten) ctx.scale(1.12, 1.12);
    ctx.globalAlpha *= fadeHead;
    // oreilles (la gauche, noire, frémit de temps en temps)
    const twitch = !D && (t % 4.2) > 4 ? Math.sin(t * 60) * 0.15 : 0;
    for (const [x, dir, col, tw] of [[-14, -1, BK, twitch], [12, 1, OR, 0]]) {
      ctx.save();
      ctx.translate(x, -16);
      ctx.rotate(dir * 0.22 + tw + (angry ? dir * 0.25 : 0));
      ctx.beginPath(); ctx.moveTo(-10, 2); ctx.quadraticCurveTo(-4, -18, 0, -28); ctx.quadraticCurveTo(6, -16, 10, 2); ctx.closePath();
      fillStroke(ctx, col, OUT, 2);
      ctx.beginPath(); ctx.moveTo(-5, 0); ctx.quadraticCurveTo(-2, -12, 0, -20); ctx.quadraticCurveTo(3, -10, 5, 0); ctx.closePath();
      ctx.fillStyle = C('#f0a0c0'); ctx.fill();
      // touffe
      ctx.strokeStyle = WH; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-1, -2); ctx.lineTo(-3, -10); ctx.moveTo(1, -2); ctx.lineTo(2, -11); ctx.stroke();
      ctx.restore();
    }
    // crâne et joues pelucheuses
    ctx.beginPath();
    ctx.moveTo(-24, -2);
    ctx.bezierCurveTo(-26, -22, -10, -28, 2, -28);
    ctx.bezierCurveTo(16, -28, 28, -20, 27, -4);
    for (let i = 0; i <= 5; i++) {
      const a = -0.1 + i * 0.55;
      const r = i % 2 ? 24 : 28;
      ctx.lineTo(Math.cos(a) * r + 1, Math.sin(a) * r * 0.75 + 4);
    }
    for (let i = 0; i <= 3; i++) {
      const a = Math.PI * 0.75 + i * 0.25;
      const r = i % 2 ? 24 : 29;
      ctx.lineTo(Math.cos(a) * r + 1, Math.sin(a) * r * 0.75 + 2);
    }
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 0, -8, 30, OR, 0.18, -0.25), OUT, 2.4);
    // tache noire sur l'œil gauche et museau blanc
    ctx.save();
    ctx.clip();
    ctx.fillStyle = BK;
    ctx.beginPath(); ctx.ellipse(-14, -14, 14, 13, -0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = WH;
    ctx.beginPath(); ctx.ellipse(4, 12, 20, 13, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(2, -26); ctx.quadraticCurveTo(-3, -12, 2, 0); ctx.quadraticCurveTo(7, -12, 4, -26); ctx.fill();
    ctx.restore();
    ctx.restore();

    // ---------- Visage (reste le dernier à la mort) ----------
    ctx.save();
    ctx.globalAlpha *= D ? fadeGrin : 1;
    const dz = o.dazed && !D;
    face(ctx, C, OUT, HEAD[0], HEAD[1], t, { dil, grin: grinK, blink: (!D && (t % 6.5) > 6.25) ? 0.1 : 1, angry, dazed: dz, dead: deadEyes && fadeHead < 0.95, wink: deadEyes, scale: kitten ? 1.12 : 1, rot: headA, nose: fadeHead });
    ctx.restore();

    // ---------- Haut-de-forme ----------
    if (!kitten) {
      ctx.save();
      if (hatFall > 0) {
        const k = hatFall;
        ctx.translate(lerp(HEAD[0] - 4, 74, k), lerp(HEAD[1] - 30, GROUND - 14, easeIn(k)) - Math.sin(k * Math.PI) * 30);
        ctx.rotate(lerp(-0.3, 1.9, k));
      } else {
        ctx.translate(HEAD[0] - 4, HEAD[1] - 30);
        ctx.rotate(-0.3 + headA + (S.k > 0 ? -0.1 * S.wind : 0) + Math.sin(t * 1.8) * 0.03);
      }
      topHat(ctx, C, OUT, pink, t, angry);
      ctx.restore();
    }

    ctx.restore();

    // ---------- Effets ----------
    if (scratch > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba('#ff8ad8', 0.85 * scratch);
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(48 + i * 8, -20 + i * 2); ctx.lineTo(70 + i * 8, 24 + i * 2); ctx.stroke(); }
      ctx.restore();
    }
    if (fling > 0) flungCards(ctx, C, OUT, fling, t);
    if (o.dazed && !D) U.dizzy(ctx, HEAD[0], HEAD[1] - 58, t, 26, 3);
    if (D && fadeHead < 1 && fadeGrin > 0) {
      // étincelles de l'effacement
      U.rising(ctx, t * 1.5, 8, (k, i, r) => {
        ctx.fillStyle = `rgba(255,190,240,${0.7 * (1 - k) * fadeGrin})`;
        U.star(ctx, r * 40, -k * 60 + 10, 3 * (1 - k) + 1, 1, 4); ctx.fill();
      });
    }
  }

  // Yeux et sourire (dessinés aussi quand elle a disparu)
  function face(ctx, C, OUT, x, y, t, f) {
    ctx.save();
    ctx.translate(x, y);
    if (f.rot) ctx.rotate(f.rot);
    ctx.scale(f.scale || 1, f.scale || 1);
    // nez
    if (f.nose !== 0) {
      ctx.save(); ctx.globalAlpha *= f.nose == null ? 1 : f.nose;
      ctx.fillStyle = C('#e07a9a');
      ctx.beginPath(); ctx.moveTo(1, 2); ctx.lineTo(7, 2); ctx.lineTo(4, 6); ctx.closePath(); ctx.fill();
      // moustaches
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1;
      for (const dy of [5, 9]) {
        ctx.beginPath(); ctx.moveTo(22, dy + 2); ctx.quadraticCurveTo(34, dy - 1, 44, dy + 1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-14, dy + 2); ctx.quadraticCurveTo(-26, dy - 1, -36, dy + 1); ctx.stroke();
      }
      ctx.restore();
    }
    // sourire géant
    const g = f.grin || 1;
    ctx.save();
    ctx.translate(4, 11);
    ctx.scale(g, g);
    ctx.beginPath(); ctx.moveTo(-22, -6); ctx.quadraticCurveTo(0, 20, 22, -6); ctx.quadraticCurveTo(0, 6, -22, -6); ctx.closePath();
    ctx.fillStyle = C('#2a0a18'); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#fffaf0';
    for (let i = 0; i < 9; i++) {
      const tx = -19 + i * 4.75;
      const ty = -3.2 + (1 - Math.pow(tx / 22, 2)) * 3.8;
      ctx.beginPath(); ctx.moveTo(tx - 2, ty - 1); ctx.lineTo(tx, ty + 3.2); ctx.lineTo(tx + 2, ty - 1); ctx.closePath(); ctx.fill();
      const by = ty + 7 + (1 - Math.pow(tx / 22, 2)) * 1.5;
      if (i > 0 && i < 8) { ctx.beginPath(); ctx.moveTo(tx - 1.8, by + 1); ctx.lineTo(tx, by - 2.6); ctx.lineTo(tx + 1.8, by + 1); ctx.closePath(); ctx.fill(); }
    }
    ctx.restore();
    // yeux
    for (const [ex, ey, s] of [[-7, -8, 1], [15, -8, 0.95]]) {
      if (f.dead) {
        // yeux fermés, en arcs heureux
        ctx.strokeStyle = OUT; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ex, ey + 2, 5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        continue;
      }
      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(s, (f.blink || 1) * s);
      glow(ctx, 0, 0, 14, f.angry ? '#ff7a2a' : '#ffd34a', 0.4);
      ctx.beginPath(); ctx.ellipse(0, 0, 7.5, 6, ex < 0 ? -0.2 : 0.2, 0, TAU);
      fillStroke(ctx, volume(ctx, 0, 0, 8, f.angry ? C('#ff9a3a') : C('#ffe14a'), 0.3, -0.2), OUT, 1.6);
      ctx.fillStyle = '#140808';
      if (f.dazed) {
        ctx.strokeStyle = '#140808'; ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let a = 0; a < 10; a += 0.4) { const r = a * 0.55; ctx.lineTo(Math.cos(a + t * 6) * r, Math.sin(a + t * 6) * r * 0.8); }
        ctx.stroke();
      } else {
        const pw = 1.4 + (f.dil || 0) * 3.6;
        ctx.beginPath(); ctx.ellipse(1, 0, pw, 5.2, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.9)';
        ctx.beginPath(); ctx.arc(-2.5, -2.4, 1.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // Haut-de-forme penché, ruban rose et carte glissée dans le ruban
  function topHat(ctx, C, OUT, pink, t, angry) {
    ellipse(ctx, 0, 0, 18, 4.5); fillStroke(ctx, C('#16121c'), OUT, 1.6);
    ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(-12, -22); ctx.quadraticCurveTo(0, -25, 12, -22); ctx.lineTo(11, 0); ctx.quadraticCurveTo(0, 3, -11, 0); ctx.closePath();
    const g = ctx.createLinearGradient(-12, 0, 12, 0);
    g.addColorStop(0, C('#2e2638')); g.addColorStop(0.4, C('#16121c')); g.addColorStop(1, C('#08060c'));
    fillStroke(ctx, g, OUT, 1.6);
    ellipse(ctx, 0, -22, 12, 3); fillStroke(ctx, C('#2e2638'), OUT, 1.2);
    ctx.fillStyle = pink; ctx.fillRect(-11.5, -7, 23, 5);
    // carte
    ctx.save(); ctx.translate(7, -10); ctx.rotate(0.25);
    rr(ctx, -3.5, -6, 7, 10, 1.2); fillStroke(ctx, '#ffffff', OUT, 0.8);
    ctx.fillStyle = '#e0204a'; heart(ctx, 0, -1, 2.2); ctx.fill();
    ctx.restore();
    if (angry) U.rising(ctx, t * 1.6, 3, (k, i, r) => { ctx.fillStyle = `rgba(255,120,220,${0.8 * (1 - k)})`; U.star(ctx, r * 10, -24 - k * 18, 2.5, 1, 4); ctx.fill(); });
  }

  function heart(ctx, x, y, s) {
    ctx.beginPath();
    ctx.moveTo(x, y + s * 1.2);
    ctx.bezierCurveTo(x - s * 1.8, y, x - s * 0.9, y - s * 1.3, x, y - s * 0.4);
    ctx.bezierCurveTo(x + s * 0.9, y - s * 1.3, x + s * 1.8, y, x, y + s * 1.2);
    ctx.closePath();
  }

  // Une carte à jouer (dos rose à motif, ou face avec un symbole)
  function card(ctx, OUT, i) {
    rr(ctx, -5, -7, 10, 14, 1.5); fillStroke(ctx, '#ffffff', OUT, 0.9);
    ctx.fillStyle = i % 2 ? '#e0204a' : '#1a1020';
    if (i % 4 < 2) { heart(ctx, 0, 0, 2.6); ctx.fill(); }
    else { ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.lineTo(3, 0); ctx.lineTo(0, 3.5); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill(); }
  }

  function cardFan(ctx, C, OUT, paw, k, t) {
    ctx.save();
    ctx.translate(paw[0] + 2, paw[1] - 4);
    glow(ctx, 0, -8, 22, '#ff6fc8', 0.5 * k);
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.rotate((i - 2) * 0.32 * k - 0.1);
      ctx.translate(0, -12 * k);
      card(ctx, OUT, i);
      ctx.restore();
    }
    ctx.restore();
  }

  function flungCards(ctx, C, OUT, k, t) {
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const spread = (i - 3) * 0.13;
      const d = 30 + k * 150 * (0.8 + hash(i) * 0.3);
      ctx.save();
      ctx.globalAlpha = 1 - k * 0.7;
      ctx.translate(50 + Math.cos(spread) * d, -10 + Math.sin(spread) * d);
      ctx.rotate(t * 14 + i);
      card(ctx, OUT, i);
      ctx.restore();
    }
    ctx.restore();
  }

  window.BossArt.lilith = lilith;
})();

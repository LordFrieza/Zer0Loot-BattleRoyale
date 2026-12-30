/*
 * Grokk le Troll (et le Père Grokk, World Boss de décembre) : colosse voûté à la peau de pierre moussue, longs bras,
 * mâchoire inférieure avec deux défenses, épaulière de bois et d'os, massue cloutée (sucre d'orge géant à Noël).
 * Animations : respiration, marche lourde, coup de massue (élan, impact, retour), martèlement du sol (cast slam),
 * lancer de rocher (rock), lancer de cadeau (gift), sifflet des rennes (reindeer), rage (vapeur, veines, yeux rouges),
 * bâillement au repos, chute en arrière à la mort.
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik, stepFoot } = U;
  const GROUND = 57;

  function troll(ctx, o) {
    const A = U.anim(o, 92);
    const xmas = !!o.xmas;
    const t = A.t;
    const angry = A.phase > 0 || A.enraged;
    const rageK = A.enraged ? 1 : A.phase >= 2 ? 0.75 : A.phase === 1 ? 0.3 : 0;
    const C = U.palette(o);
    const OUT = C('#1b1810');
    // la peau rougit avec la rage (pas les vêtements)
    const skin = C(U.mix('#7f9a74', '#c4543e', rageK * 0.6));
    const skinD = C(U.mix('#566d52', '#8a3428', rageK * 0.6));
    const skinL = C(U.mix('#a9bf98', '#e08a6a', rageK * 0.6));
    const D = A.dying;

    // ---------- Pose ----------
    const breathe = Math.sin(t * 2.1) * 1.6;
    const walk = A.walk;
    const mv = A.move;
    let bounce = -Math.abs(Math.cos(walk)) * 4 * mv;
    let lean = Math.sin(walk * 2) * 0.015 * mv + mv * 0.05; // penché vers l'avant en marchant
    let headTilt = 0;
    let jaw = 0.05 + (angry ? 0.08 : 0);
    // Bras avant : position de la main [x, y] et angle de la massue (direction du manche vers la tête de la massue)
    // au repos, il s'appuie sur sa massue posée au sol devant lui
    const REST = [46 + mv * 6, 19 + Math.sin(t * 2.1) * 1.2 - mv * 10, 0.8 - mv * 0.36 + Math.sin(walk) * 0.12 * mv];
    const WIND = [14, -70, -2.6];
    const HIT = [70, 14, 0.42];
    const OVER = [24, -84, -1.72];
    let hand = REST.slice();
    // `arc` : la main passe au large de l'épaule en milieu de geste (sinon le bras se replie sur lui-même)
    const toward = (pose, k, arc = 0) => {
      if (k <= 0) return;
      hand = hand.map((v, i) => lerp(v, pose[i], k));
      const out = Math.sin(Math.min(1, k) * Math.PI) * arc;
      hand[0] += out; hand[1] -= out * 0.3;
    };
    let farArm = Math.sin(walk + Math.PI) * 0.45 * mv; // bras arrière qui balance
    let farHold = null; // objet tenu par le bras arrière : 'rock' | 'gift' | 'whistle'
    let squash = 1;

    const S = U.strike(A);
    if (S.k > 0) {
      // élan (massue loin derrière), impact (abattue devant), retour
      toward(WIND, S.wind, 26);
      toward(HIT, S.hit, 20);
      toward(REST, S.rec);
      lean += lerp(0, -0.1, S.wind) + S.hit * 0.22 - S.rec * 0.12;
      jaw += S.hit * (1 - S.rec) * 0.35;
      squash = 1 + S.hit * (1 - S.rec) * 0.05;
    }
    const cast = A.cast;
    if (cast && !D) {
      const p = cast.p;
      if (cast.kind === 'slam') {
        // les deux bras lèvent la massue au-dessus de la tête, puis tout s'abat à l'impact
        const up = smooth(seg(p, 0, 0.55));
        const fall = easeIn(seg(p, 0.86, 1));
        toward(OVER, up, 24);
        toward(HIT, fall, 16);
        farArm = lerp(farArm, -2.7, up * (1 - fall));
        lean += -0.12 * up + fall * 0.3;
        bounce += -up * 6 * (1 - fall) + (p > 0.6 && p < 0.86 ? Math.sin(t * 60) * 0.8 : 0);
        jaw += up * 0.35;
        headTilt = -0.15 * up;
      } else if (cast.kind === 'rock' || cast.kind === 'gift') {
        // lancer : le bras arrière vient de jeter (suivi du geste), puis revient
        const k = seg(p, 0, 0.35);
        farArm = lerp(-2.4, 0.9, easeOut(k)) * (1 - seg(p, 0.35, 0.7));
        lean += 0.12 * (1 - seg(p, 0.2, 0.7));
        farHold = p < 0.04 ? cast.kind : null;
      } else if (cast.kind === 'reindeer') {
        farHold = 'whistle';
        farArm = -1.2;
        headTilt = -0.12;
      }
    }
    // bâillement / grognement au repos (toutes les 9 s)
    if (!D && mv < 0.2 && S.k <= 0 && !cast) {
      const u = (t + A.seed * 0.01) % 9;
      if (u > 7.6) {
        const y = Math.sin(((u - 7.6) / 1.4) * Math.PI);
        jaw += y * 0.5;
        headTilt = -y * 0.22;
        farArm = -y * 0.6;
      }
    }

    // ---------- Mort : chancelle, lâche la massue, tombe en arrière ----------
    let fallA = 0;
    let dropClub = null;
    if (D) {
      const stag = seg(D, 0, 0.28);
      const fall = easeIn(seg(D, 0.28, 0.62));
      const bump = seg(D, 0.62, 0.75);
      lean = Math.sin(stag * Math.PI * 3) * 0.08 * (1 - fall);
      headTilt = -0.3 * stag;
      jaw = 0.45;
      farArm = -1.6 * smooth(stag) - fall;
      toward([58, -50, -1.1], smooth(stag)); // bras en l'air
      fallA = -fall * 1.5 + Math.sin(bump * Math.PI) * 0.06;
      bounce = 0;
      const drop = seg(D, 0.08, 0.4);
      dropClub = { k: drop };
    }

    // ---------- Ombre ----------
    if (!o.noShadow) shadow(ctx, 62 + (D ? seg(D, 0.3, 0.62) * 30 : 0), GROUND, 0.38);

    ctx.save();
    // pivot de la chute : talon arrière
    if (fallA) { ctx.translate(-24, GROUND - 2); ctx.rotate(fallA); ctx.translate(24, -(GROUND - 2)); }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // ---------- Sac de cadeaux (Père Grokk), derrière le dos ----------
    if (xmas) drawSack(ctx, C, OUT, t, breathe + bounce);

    // ---------- Jambes ----------
    const legs = (front) => {
      const ph = walk + (front ? 0 : Math.PI);
      const [fx, fy] = U.stepFoot(ph, 15 * mv, 12 * mv);
      const hipX = front ? 14 : -16;
      const hipY = 22 + bounce * 0.5;
      const footX = hipX + 2 + fx;
      const footY = GROUND - 7 + fy;
      const [kx, ky] = ik(hipX, hipY, footX, footY, 20, 19, -1);
      const col = front ? skin : skinD;
      limb(ctx, hipX, hipY, kx, ky, 12, 10); fillStroke(ctx, col, OUT, 2.5);
      limb(ctx, kx, ky, footX, footY, 10, 9); fillStroke(ctx, col, OUT, 2.5);
      // pied large à trois orteils griffus
      ctx.save();
      ctx.translate(footX, footY + 2);
      rr(ctx, -12, -6, 28, 12, 6); fillStroke(ctx, xmas ? C('#22191a') : shade(col, -0.12), OUT, 2.5);
      if (xmas) { ctx.fillStyle = C('#f4efe6'); rr(ctx, -13, -9, 30, 6, 3); ctx.fill(); }
      else {
        ctx.fillStyle = C('#e8dcc0');
        for (const ox of [9, 14, 18]) { ctx.beginPath(); ctx.moveTo(ox - 2, 3); ctx.lineTo(ox + 3, 6); ctx.lineTo(ox - 2, 6); ctx.closePath(); ctx.fill(); }
      }
      ctx.restore();
    };
    legs(false);

    // ---------- Bras arrière (balance, ou lance un rocher / un cadeau) ----------
    ctx.save();
    ctx.translate(-30, -16 + breathe + bounce);
    ctx.rotate(0.15 + farArm);
    limb(ctx, 0, 0, -4, 30, 13, 11); fillStroke(ctx, skinD, OUT, 2.5);
    limb(ctx, -4, 30, -2, 58, 11, 10); fillStroke(ctx, skinD, OUT, 2.5);
    ellipse(ctx, -1, 62, 12, 10); fillStroke(ctx, shade(skinD, -0.05), OUT, 2.5);
    if (farHold === 'rock') { ellipse(ctx, 0, 70, 17, 14, 0.3); fillStroke(ctx, volume(ctx, 0, 70, 17, C('#8a8479')), OUT, 2.5); }
    if (farHold === 'gift') giftBox(ctx, C, OUT, 0, 72, 0.9);
    ctx.restore();

    // ---------- Corps ----------
    ctx.save();
    ctx.translate(0, breathe * 0.4 + bounce);
    ctx.rotate(lean);
    ctx.scale(1, squash);
    // torse voûté : énorme bosse d'épaules, ventre en avant
    ctx.beginPath();
    ctx.moveTo(-40, 22);
    ctx.bezierCurveTo(-52, 0, -50, -34, -26, -46);
    ctx.bezierCurveTo(-6, -58, 26, -54, 40, -34);
    ctx.bezierCurveTo(52, -16, 48, 14, 34, 26);
    ctx.bezierCurveTo(14, 36, -24, 36, -40, 22);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, -6, -18, 58, skin), OUT, 3);
    // reliefs de muscles et ombre sous les pectoraux
    ctx.strokeStyle = rgba(shade(skin, -0.45), 0.55);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, -30); ctx.quadraticCurveTo(8, -18, 30, -24); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-26, -34); ctx.quadraticCurveTo(-30, -20, -22, -8); ctx.stroke();
    // ventre clair
    ellipse(ctx, 14, 6, 26, 22, -0.1);
    ctx.fillStyle = C('#b5c49c');
    ctx.fill();
    ctx.strokeStyle = rgba(shade(skin, -0.4), 0.45);
    ctx.lineWidth = 1.6;
    for (const yy of [-2, 8, 17]) { ctx.beginPath(); ctx.moveTo(-2, yy); ctx.quadraticCurveTo(14, yy + 4, 30, yy - 1); ctx.stroke(); }
    // nombril
    ctx.fillStyle = rgba('#000000', 0.35);
    ellipse(ctx, 16, 14, 2, 1.4); ctx.fill();
    // taches de mousse et verrues (stables)
    for (let i = 0; i < 9; i++) {
      const x = -36 + hash(i * 3.1) * 70;
      const y = -40 + hash(i * 7.7) * 50;
      if (x > 0 && y > -8) continue;
      ctx.fillStyle = i % 3 ? rgba(shade(skin, -0.35), 0.5) : C('#6e8b4e');
      ellipse(ctx, x, y, 3 + hash(i) * 4, 2 + hash(i + 2) * 3, hash(i + 4) * 3); ctx.fill();
    }
    ctx.fillStyle = rgba(shade(skinL, 0.2), 0.35);
    ellipse(ctx, -18, -36, 14, 6, -0.4); ctx.fill(); // reflet
    // veines de rage
    if (angry) {
      ctx.strokeStyle = rgba('#7a1a14', 0.35 + rageK * 0.4);
      ctx.lineWidth = 1.6;
      for (const [x, y, s] of [[-20, -26, 1], [26, -30, -1], [-36, -8, 1]]) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 5 * s, y + 6); ctx.lineTo(x + 2 * s, y + 11); ctx.lineTo(x + 7 * s, y + 16); ctx.stroke();
      }
    }
    // peintures de guerre (phase 1 et plus)
    if (A.phase >= 1 && !xmas) {
      ctx.fillStyle = rgba(C('#b02418'), 0.75);
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-30 + i * 9, -24); ctx.lineTo(-24 + i * 9, -24); ctx.lineTo(-30 + i * 9, -6); ctx.closePath(); ctx.fill(); }
    }

    if (xmas) drawCoat(ctx, C, OUT, t);
    else drawLoincloth(ctx, C, OUT, walk, mv);

    // épaulière (bois, os et corde) sur l'épaule avant
    if (!xmas) drawPauldron(ctx, C, OUT);
    else { // épaulette de fourrure
      ellipse(ctx, 14, -30, 18, 11, -0.3); fillStroke(ctx, C('#f6f1ea'), OUT, 2);
    }
    // massue posée sur l'épaule (ou levée en arrière) : entre l'épaule et la tête
    if (!dropClub && hand[2] < -1.3) {
      ctx.save();
      ctx.scale(1, 1 / squash); ctx.rotate(-lean); ctx.translate(0, -(breathe * 0.4 + bounce));
      heldClub(ctx, C, OUT, hand, breathe + bounce, xmas, t);
      ctx.restore();
    }
    ctx.restore();

    legs(true);

    // ---------- Bras avant + massue ----------
    if (!dropClub || dropClub.k < 1) frontArm(ctx, C, OUT, { hand, skin, xmas, t, oy: breathe + bounce, lean, club: !dropClub, front: true });
    // tête dessinée en dernier : elle avance devant l'épaule (Troll voûté)
    ctx.save();
    ctx.translate(0, breathe * 0.4 + bounce);
    ctx.rotate(lean);
    ctx.scale(1, squash);
    // ---------- Tête (basse, enfoncée dans les épaules) ----------
    ctx.save();
    ctx.translate(38, -50);
    ctx.rotate(headTilt + (D ? -0.2 : 0));
    drawHead(ctx, C, OUT, { skin, skinD, t, jaw, angry, rageK, xmas, dead: D > 0.62, D });
    ctx.restore();

    ctx.restore();
    ctx.restore();

    // massue lâchée : elle tombe en tournoyant puis rebondit
    if (dropClub) {
      const k = dropClub.k;
      ctx.save();
      const x = 40 + k * 46;
      const y = -60 + easeIn(k) * 108 - Math.sin(seg(D, 0.4, 0.55) * Math.PI) * 10;
      ctx.translate(x, y);
      ctx.rotate(-0.5 + k * 2.2);
      ctx.scale(0.74, 0.74);
      club(ctx, C, OUT, 0, 40, xmas, t);
      ctx.restore();
      if (D > 0.38) U.dust(ctx, 86, GROUND, seg(D, 0.38, 0.75), 30);
    }

    // poussière de la chute, étoiles du KO
    if (D) {
      U.dust(ctx, -70, GROUND, seg(D, 0.6, 1), 80);
      if (D > 0.66) {
        // la tête, une fois le Troll couché sur le dos
        const c = Math.cos(fallA);
        const sn = Math.sin(fallA);
        const hx = -24 + 62 * c + 105 * sn;
        const hy = GROUND - 2 + 62 * sn - 105 * c;
        U.dizzy(ctx, hx, hy - 26, t, 22, 4);
      }
    }

    // vapeur de rage (oreilles, naseaux)
    if (angry && !D) {
      U.rising(ctx, t * 1.6, 6, (k, i, r) => {
        const sx = i % 2 ? 8 : 50;
        ctx.fillStyle = `rgba(255,255,255,${0.32 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(sx + r * 6 + (i % 2 ? -k * 12 : k * 10), -62 - k * 26, 3 + k * 7, 0, TAU); ctx.fill();
      });
    }
  }

  const SHOULDER = [18, -24];
  function heldClub(ctx, C, OUT, hand, oy, xmas, t) {
    ctx.save();
    ctx.translate(hand[0], hand[1] + oy);
    ctx.rotate(hand[2] + Math.PI / 2);
    ctx.scale(0.74, 0.74);
    club(ctx, C, OUT, 0, 14, xmas, t);
    ctx.restore();
  }

  // Bras avant : épaule → coude → main, massue devant si elle est abaissée. Le coude plie toujours du même côté :
  // contre le ventre quand la main est basse, vers l'avant quand elle est levée (l'autre sens casserait le bras)
  function frontArm(ctx, C, OUT, a) {
    const { hand, skin, xmas, t, oy } = a;
    if (a.club && hand[2] >= -1.3) heldClub(ctx, C, OUT, hand, oy, xmas, t);
    const sx = SHOULDER[0];
    const sy = SHOULDER[1] + oy;
    const hx = hand[0];
    const hy = hand[1] + oy;
    const [ex, ey] = ik(sx, sy, hx, hy, 30, 30, -1);
    const sleeve = xmas ? C('#d4262f') : skin;
    limb(ctx, sx, sy, ex, ey, 15, 12); fillStroke(ctx, volume(ctx, sx, sy, 20, sleeve), OUT, 2.5);
    limb(ctx, ex, ey, hx, hy, 12, 10); fillStroke(ctx, skin, OUT, 2.5);
    if (xmas) { // manchette de fourrure
      ctx.save(); ctx.translate(ex + (hx - ex) * 0.25, ey + (hy - ey) * 0.25); ctx.rotate(Math.atan2(hy - ey, hx - ex) + Math.PI / 2);
      rr(ctx, -13, -4, 26, 8, 4); fillStroke(ctx, C('#f6f1ea'), OUT, 1.8); ctx.restore();
    }
    // poing serré sur le manche
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(hand[2] + Math.PI / 2);
    rr(ctx, -10, -9, 20, 18, 8); fillStroke(ctx, volume(ctx, 0, 0, 12, skin), OUT, 2.5);
    ctx.strokeStyle = U.rgba(U.shade(skin, -0.5), 0.6); ctx.lineWidth = 1.4;
    for (const dy of [-4, 1, 6]) { ctx.beginPath(); ctx.moveTo(-8, dy); ctx.lineTo(-2, dy); ctx.stroke(); }
    ctx.restore();
  }

  // Tête : front massif, petits yeux enfoncés, gros nez à anneau, mâchoire en galoche et défenses
  function drawHead(ctx, C, OUT, h) {
    const { skin, skinD, t, jaw, angry, rageK, xmas, dead } = h;
    // oreille arrière
    ctx.beginPath(); ctx.moveTo(-14, -8); ctx.quadraticCurveTo(-34, -22, -36, -12); ctx.quadraticCurveTo(-26, -4, -12, 2); ctx.closePath();
    fillStroke(ctx, skinD, OUT, 2.5);
    ctx.fillStyle = rgba('#3a2416', 0.5);
    ctx.beginPath(); ctx.moveTo(-18, -6); ctx.quadraticCurveTo(-30, -15, -31, -12); ctx.quadraticCurveTo(-24, -7, -16, -2); ctx.fill();
    // anneaux d'oreille
    ctx.strokeStyle = C('#d8b24a'); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-30, -8, 3.5, 0, TAU); ctx.stroke();
    // mâchoire (s'ouvre)
    ctx.save();
    ctx.translate(-4, 8);
    ctx.rotate(jaw);
    rr(ctx, -6, -4, 36, 18, 8); fillStroke(ctx, volume(ctx, 10, 4, 22, shade(skin, -0.08)), OUT, 2.5);
    // intérieur de la bouche
    ctx.fillStyle = C('#3a1410');
    rr(ctx, -2, -4, 30, 5 + jaw * 14, 3); ctx.fill();
    ctx.fillStyle = C('#e6dcbd');
    for (const x of [9, 13, 17]) { ctx.beginPath(); ctx.moveTo(x - 1.6, -3); ctx.lineTo(x, -6); ctx.lineTo(x + 1.6, -3); ctx.fill(); }
    ctx.restore();
    // crâne
    ctx.beginPath();
    ctx.moveTo(-16, 8);
    ctx.bezierCurveTo(-22, -10, -14, -26, 4, -28);
    ctx.bezierCurveTo(22, -30, 34, -18, 32, -2);
    ctx.bezierCurveTo(31, 6, 24, 10, 14, 10);
    ctx.lineTo(-16, 8);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 4, -10, 28, skin), OUT, 2.5);
    // défenses (par-dessus la lèvre, suivent la mâchoire)
    ctx.save();
    ctx.translate(-4, 8);
    ctx.rotate(jaw);
    ctx.fillStyle = C('#efe5c8'); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
    for (const [x, hgt, lean] of [[3, 17, -2], [24, 20, 1]]) {
      ctx.beginPath(); ctx.moveTo(x - 3.5, 1); ctx.quadraticCurveTo(x - 2, -hgt * 0.6, x + lean, -hgt); ctx.quadraticCurveTo(x + 4, -hgt * 0.45, x + 4.5, 1); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(x - 1.5, -hgt * 0.6, 1.2, hgt * 0.4); ctx.fillStyle = C('#efe5c8');
    }
    ctx.restore();
    // crête de cheveux (mèche nouée)
    if (!xmas) {
      ctx.fillStyle = C('#2b2a22');
      ctx.beginPath(); ctx.moveTo(-12, -20); ctx.quadraticCurveTo(-8, -34, 6, -32); ctx.quadraticCurveTo(-2, -38, -16, -40 + Math.sin(t * 2) * 1.5);
      ctx.quadraticCurveTo(-22, -30, -14, -16); ctx.closePath(); ctx.fill();
      ctx.fillStyle = C('#c8a35a'); rr(ctx, -12, -31, 6, 5, 2); ctx.fill();
    }
    // arcade sourcilière massive
    ctx.beginPath(); ctx.moveTo(-6, -12); ctx.quadraticCurveTo(10, -20 - (angry ? -2 : 1), 30, -10); ctx.lineTo(30, -5); ctx.quadraticCurveTo(12, -12, -6, -7); ctx.closePath();
    fillStroke(ctx, shade(skin, -0.18), null);
    // yeux enfoncés
    const blink = !dead && ((t + 1.3) % 4.2) < 0.12;
    for (const [ex, ey] of [[6, -6], [21, -5]]) {
      ctx.fillStyle = C('#1d0e08');
      U.ellipse(ctx, ex, ey, 4.6, blink ? 0.8 : 3.6); ctx.fill();
      if (dead) {
        ctx.strokeStyle = C('#f2ead2'); ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(ex - 3, ey - 3); ctx.lineTo(ex + 3, ey + 3); ctx.moveTo(ex + 3, ey - 3); ctx.lineTo(ex - 3, ey + 3); ctx.stroke();
      } else if (!blink) {
        const col = angry ? '#ff3a1c' : '#ffe27a';
        glow(ctx, ex + 1, ey, angry ? 10 + rageK * 4 : 6, angry ? '#ff2a00' : '#ffd23f', 0.9);
        ctx.fillStyle = C(col);
        U.ellipse(ctx, ex + 0.6, ey, 2.8, 2.4); ctx.fill();
        ctx.fillStyle = '#120806';
        U.ellipse(ctx, ex + 1.3, ey, 1.1, 1.8); ctx.fill();
      }
    }
    // cicatrice sur l'œil avant
    ctx.strokeStyle = rgba('#3a1c14', 0.7); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(18, -14); ctx.lineTo(24, 2); ctx.moveTo(19, -10); ctx.lineTo(22, -11); ctx.moveTo(20, -5); ctx.lineTo(24, -6); ctx.stroke();
    // gros nez busqué et anneau
    ctx.beginPath(); ctx.moveTo(24, -6); ctx.quadraticCurveTo(40, -4, 40, 4); ctx.quadraticCurveTo(38, 9, 28, 8); ctx.quadraticCurveTo(24, 2, 24, -6); ctx.closePath();
    fillStroke(ctx, volume(ctx, 32, 0, 12, shade(skin, -0.02)), OUT, 2.2);
    ctx.fillStyle = rgba('#000000', 0.45);
    U.ellipse(ctx, 34, 6, 2, 1.3); ctx.fill();
    ctx.strokeStyle = C('#d8b24a'); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(36, 10, 4, -0.3, Math.PI + 0.3); ctx.stroke();
    if (xmas) drawBeardHat(ctx, C, OUT, t, jaw);
  }

  function drawLoincloth(ctx, C, OUT, walk, mv) {
    // ceinture de corde et de peau, crâne en boucle, pagne de fourrure qui balance
    const sway = Math.sin(walk) * 3 * mv;
    ctx.beginPath();
    ctx.moveTo(-40, 16); ctx.lineTo(38, 16);
    ctx.lineTo(34 + sway, 40); ctx.lineTo(24 + sway, 35); ctx.lineTo(16 + sway, 44); ctx.lineTo(6 + sway, 36);
    ctx.lineTo(-4 + sway, 45); ctx.lineTo(-14 + sway, 36); ctx.lineTo(-26 + sway, 43); ctx.lineTo(-38 + sway, 34);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, 16, 0, 44);
    g.addColorStop(0, C('#7a5233')); g.addColorStop(1, C('#4c2f1a'));
    fillStroke(ctx, g, OUT, 2.5);
    ctx.strokeStyle = rgba('#2a180c', 0.6); ctx.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) { const x = -32 + i * 10 + sway * 0.6; ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x + 2, 34); ctx.stroke(); }
    // ceinture
    rr(ctx, -42, 11, 82, 9, 4); fillStroke(ctx, C('#5b3920'), OUT, 2);
    ctx.strokeStyle = rgba('#d8c59a', 0.5); ctx.lineWidth = 1;
    for (let x = -38; x < 36; x += 6) { ctx.beginPath(); ctx.moveTo(x, 12); ctx.lineTo(x + 3, 19); ctx.stroke(); }
    // petit crâne
    ctx.save(); ctx.translate(14, 15);
    U.ellipse(ctx, 0, -1, 7, 6.5); fillStroke(ctx, C('#ece2c6'), OUT, 1.6);
    rr(ctx, -4, 3, 8, 4, 1.5); fillStroke(ctx, C('#ece2c6'), OUT, 1.2);
    ctx.fillStyle = C('#2b1a10');
    U.ellipse(ctx, -2.6, -1, 1.8, 2); ctx.fill(); U.ellipse(ctx, 2.6, -1, 1.8, 2); ctx.fill();
    ctx.restore();
    // os pendu
    ctx.save(); ctx.translate(-26, 20); ctx.rotate(0.4 + Math.sin(walk) * 0.2 * mv);
    rr(ctx, -1.6, 0, 3.2, 14, 1.5); fillStroke(ctx, C('#ece2c6'), OUT, 1.2);
    for (const y of [0, 14]) { U.ellipse(ctx, -2, y, 2.4, 2.4); fillStroke(ctx, C('#ece2c6'), OUT, 1); U.ellipse(ctx, 2, y, 2.4, 2.4); fillStroke(ctx, C('#ece2c6'), OUT, 1); }
    ctx.restore();
  }

  function drawPauldron(ctx, C, OUT) {
    ctx.save();
    ctx.translate(14, -32);
    ctx.rotate(-0.35);
    // plaque de bois
    ctx.beginPath(); ctx.moveTo(-20, 6); ctx.quadraticCurveTo(-18, -16, 2, -18); ctx.quadraticCurveTo(22, -16, 22, 6); ctx.quadraticCurveTo(0, 12, -20, 6); ctx.closePath();
    const g = ctx.createLinearGradient(0, -18, 0, 10);
    g.addColorStop(0, C('#9a6b3e')); g.addColorStop(1, C('#5c3a1f'));
    fillStroke(ctx, g, OUT, 2.5);
    ctx.strokeStyle = rgba('#3a220e', 0.6); ctx.lineWidth = 1.2;
    for (const x of [-10, 0, 10]) { ctx.beginPath(); ctx.moveTo(x, -14); ctx.quadraticCurveTo(x + 2, -2, x, 7); ctx.stroke(); }
    // cornes / os pointus
    ctx.fillStyle = C('#ece2c6');
    for (const [x, y, a] of [[-12, -12, -0.7], [2, -17, -0.1], [15, -12, 0.5]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(-3.5, 0); ctx.quadraticCurveTo(-1, -9, 0, -14); ctx.quadraticCurveTo(2, -8, 3.5, 0); ctx.closePath(); fillStroke(ctx, C('#ece2c6'), OUT, 1.6);
      ctx.restore();
    }
    // corde
    ctx.strokeStyle = C('#c9a56a'); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-18, 4); ctx.quadraticCurveTo(-30, 20, -42, 38); ctx.stroke();
    ctx.strokeStyle = rgba('#6a4a22', 0.7); ctx.lineWidth = 1;
    for (let k = 0; k < 6; k++) { const x = -18 - k * 4; const y = 4 + k * 5.6; ctx.beginPath(); ctx.moveTo(x - 1, y - 1); ctx.lineTo(x + 1.5, y + 1.5); ctx.stroke(); }
    ctx.restore();
  }

  // Massue : tronc noueux cerclé de fer, clous ; à Noël, sucre d'orge géant avec un grelot
  function club(ctx, C, OUT, x, y, xmas, t) {
    ctx.save();
    ctx.translate(x, y);
    if (xmas) {
      // bâton rayé
      rr(ctx, -5, -78, 10, 86, 5); fillStroke(ctx, C('#fbf6ef'), OUT, 2.2);
      ctx.save(); ctx.beginPath(); rr(ctx, -5, -78, 10, 86, 5); ctx.clip();
      ctx.fillStyle = C('#d42a2a');
      for (let k = -90; k < 20; k += 12) { ctx.beginPath(); ctx.moveTo(-8, k); ctx.lineTo(8, k - 8); ctx.lineTo(8, k - 2); ctx.lineTo(-8, k + 6); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      // crosse
      ctx.lineWidth = 12; ctx.strokeStyle = OUT;
      ctx.beginPath(); ctx.arc(-14, -78, 14, 0, Math.PI, true); ctx.stroke();
      ctx.lineWidth = 8; ctx.strokeStyle = C('#fbf6ef');
      ctx.beginPath(); ctx.arc(-14, -78, 14, 0, Math.PI, true); ctx.stroke();
      ctx.setLineDash([6, 6]); ctx.strokeStyle = C('#d42a2a');
      ctx.beginPath(); ctx.arc(-14, -78, 14, 0, Math.PI, true); ctx.stroke(); ctx.setLineDash([]);
      // ruban et grelot
      ctx.fillStyle = C('#1f8a3c'); ctx.beginPath(); ctx.moveTo(-6, -60); ctx.lineTo(6, -60); ctx.lineTo(10, -52); ctx.lineTo(-10, -52); ctx.closePath(); ctx.fill();
      const sw = Math.sin(t * 5) * 0.4;
      ctx.save(); ctx.translate(6, -54); ctx.rotate(sw);
      ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 6); ctx.stroke();
      U.ellipse(ctx, 0, 10, 5, 5); fillStroke(ctx, volume(ctx, 0, 10, 5, C('#ffcc33')), OUT, 1.5);
      ctx.restore();
      ctx.restore();
      return;
    }
    // manche
    rr(ctx, -5, -70, 10, 80, 4); fillStroke(ctx, C('#6b4423'), OUT, 2.2);
    // tête de la massue : bois noueux qui s'évase
    ctx.beginPath();
    ctx.moveTo(-8, -54);
    ctx.bezierCurveTo(-20, -70, -22, -104, -4, -114);
    ctx.bezierCurveTo(10, -120, 24, -104, 20, -84);
    ctx.bezierCurveTo(18, -70, 12, -60, 8, -54);
    ctx.closePath();
    const g = ctx.createLinearGradient(-20, 0, 20, 0);
    g.addColorStop(0, C('#a8743f')); g.addColorStop(0.6, C('#7d5129')); g.addColorStop(1, C('#55361a'));
    fillStroke(ctx, g, OUT, 2.5);
    // nœuds et veinures
    ctx.strokeStyle = rgba('#3a220e', 0.6); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-10, -66); ctx.quadraticCurveTo(-14, -88, -4, -106); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(8, -64); ctx.quadraticCurveTo(14, -86, 10, -102); ctx.stroke();
    U.ellipse(ctx, 2, -92, 4, 3); ctx.stroke();
    // cerclage de fer
    for (const y of [-62, -98]) {
      ctx.save(); ctx.translate(0, y);
      rr(ctx, -16, -3.5, 33, 7, 3); fillStroke(ctx, C('#6c6f78'), OUT, 1.8);
      ctx.fillStyle = C('#b9bcc6'); ctx.fillRect(-14, -2.5, 29, 1.5);
      ctx.restore();
    }
    // clous
    for (const [sx, sy, a] of [[-18, -80, Math.PI], [19, -76, 0], [-14, -104, -2.4], [16, -102, -0.6], [2, -116, -1.57], [-20, -92, 3], [21, -90, 0.1]]) {
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(a);
      ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(10, 0); ctx.lineTo(0, 3); ctx.closePath();
      fillStroke(ctx, C('#cfd2da'), OUT, 1.4);
      ctx.restore();
    }
    // éclat de lumière
    ctx.fillStyle = 'rgba(255,240,200,.18)';
    U.ellipse(ctx, -8, -92, 4, 14, 0.2); ctx.fill();
    ctx.restore();
  }

  // ----- Père Grokk -----
  function drawCoat(ctx, C, OUT, t) {
    // manteau rouge sur le torse
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-42, 24);
    ctx.bezierCurveTo(-52, 0, -50, -34, -26, -46);
    ctx.bezierCurveTo(-6, -58, 26, -54, 40, -34);
    ctx.bezierCurveTo(52, -16, 50, 14, 38, 28);
    ctx.lineTo(36, 38); ctx.lineTo(-40, 38);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, -4, -16, 60, C('#d4262f')), OUT, 3);
    // plis
    ctx.strokeStyle = rgba('#6a0c14', 0.45); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-30, -20); ctx.quadraticCurveTo(-34, 4, -26, 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(30, -10); ctx.quadraticCurveTo(34, 10, 28, 30); ctx.stroke();
    // bande de fourrure verticale et bas
    rr(ctx, 2, -46, 13, 82, 6); fillStroke(ctx, C('#f6f1ea'), OUT, 2);
    rr(ctx, -44, 30, 84, 12, 6); fillStroke(ctx, C('#f6f1ea'), OUT, 2);
    ctx.fillStyle = 'rgba(180,170,160,.35)';
    for (let i = 0; i < 9; i++) { U.ellipse(ctx, -38 + i * 9.5, 36 + (i % 2) * 2, 2.5, 1.6); ctx.fill(); }
    // ceinture et boucle
    rr(ctx, -46, 10, 92, 11, 3); fillStroke(ctx, C('#1c1412'), OUT, 2);
    rr(ctx, -2, 7, 20, 17, 3); fillStroke(ctx, volume(ctx, 8, 15, 12, C('#ffcc33')), OUT, 2);
    ctx.fillStyle = C('#1c1412'); ctx.fillRect(3, 12, 10, 7);
    // boutons
    for (const y of [-28, -12]) { U.ellipse(ctx, 8.5, y, 3, 3); fillStroke(ctx, C('#2a1a10'), null); }
    ctx.restore();
  }

  function drawBeardHat(ctx, C, OUT, t, jaw) {
    // barbe en flocons (suit la mâchoire)
    ctx.save();
    ctx.translate(-4, 8); ctx.rotate(jaw * 0.6); ctx.translate(4, -8);
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.bezierCurveTo(-22, 24, -12, 44, 2, 50);
    ctx.quadraticCurveTo(8, 42, 12, 52);
    ctx.quadraticCurveTo(18, 42, 24, 48);
    ctx.bezierCurveTo(36, 34, 38, 14, 32, 2);
    ctx.quadraticCurveTo(10, 14, -14, 2);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 8, 20, 30, C('#fbf8f2'), 0.1, -0.18), OUT, 2);
    ctx.strokeStyle = 'rgba(160,150,150,.5)'; ctx.lineWidth = 1.2;
    for (const x of [-4, 6, 16, 26]) { ctx.beginPath(); ctx.moveTo(x, 14); ctx.quadraticCurveTo(x + 2, 28, x - 1, 40); ctx.stroke(); }
    ctx.restore();
    // moustache
    ctx.fillStyle = C('#fbf8f2'); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(30, 6); ctx.quadraticCurveTo(14, 2, 4, 14); ctx.quadraticCurveTo(14, 14, 30, 10);
    ctx.quadraticCurveTo(44, 16, 50, 10); ctx.quadraticCurveTo(42, 2, 30, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    // nez rouge par-dessus
    ctx.fillStyle = C('#e2554e'); U.ellipse(ctx, 34, 1, 6, 5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)'; U.ellipse(ctx, 32, -1, 2, 1.4); ctx.fill();
    // bonnet à pompon (le pompon balance)
    const sway = Math.sin(t * 2.2) * 4;
    ctx.beginPath();
    ctx.moveTo(-20, -18);
    ctx.bezierCurveTo(-18, -48, 10, -60, 34 + sway, -50);
    ctx.quadraticCurveTo(26, -40, 30, -18);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, 4, -36, 30, C('#d4262f')), OUT, 2.5);
    rr(ctx, -24, -24, 60, 12, 6); fillStroke(ctx, C('#f6f1ea'), OUT, 2);
    U.ellipse(ctx, 36 + sway, -50, 8, 8); fillStroke(ctx, volume(ctx, 36 + sway, -50, 8, C('#fbf8f2')), OUT, 2);
  }

  function giftBox(ctx, C, OUT, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    rr(ctx, -12, -11, 24, 22, 3); fillStroke(ctx, volume(ctx, 0, 0, 14, C('#2f9a52')), OUT, 2);
    ctx.fillStyle = C('#ffcc33'); ctx.fillRect(-2.5, -11, 5, 22); ctx.fillRect(-12, -2.5, 24, 5);
    ctx.beginPath(); ctx.ellipse(-5, -14, 5, 3, -0.5, 0, TAU); ctx.ellipse(5, -14, 5, 3, 0.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawSack(ctx, C, OUT, t, dy) {
    ctx.save();
    ctx.translate(-44, -30 + dy);
    ctx.rotate(-0.25);
    // cadeaux qui dépassent
    giftBox(ctx, C, OUT, -4, -36, 0.8);
    ctx.save(); ctx.translate(14, -32); ctx.rotate(0.3);
    rr(ctx, -8, -10, 16, 18, 2); fillStroke(ctx, C('#3a6ad4'), OUT, 2);
    ctx.fillStyle = C('#fbf8f2'); ctx.fillRect(-1.5, -10, 3, 18);
    ctx.restore();
    // sac de toile
    ctx.beginPath();
    ctx.moveTo(-22, -24); ctx.quadraticCurveTo(0, -34, 24, -24);
    ctx.bezierCurveTo(40, 0, 32, 40, 0, 42);
    ctx.bezierCurveTo(-32, 40, -40, 0, -22, -24);
    ctx.closePath();
    fillStroke(ctx, volume(ctx, -4, 4, 40, C('#a67a4a')), OUT, 2.5);
    ctx.strokeStyle = rgba('#5a3a1a', 0.5); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-14, -18); ctx.quadraticCurveTo(-18, 10, -6, 34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, -18); ctx.quadraticCurveTo(18, 8, 10, 34); ctx.stroke();
    // pièce rapiécée
    rr(ctx, 6, 6, 12, 10, 2); fillStroke(ctx, C('#7d5a8a'), OUT, 1.4);
    ctx.restore();
  }

  window.BossArt.troll = (ctx, o) => troll(ctx, o);
  window.BossArt.pere_grokk = (ctx, o) => troll(ctx, Object.assign({}, o, { xmas: true }));
})();

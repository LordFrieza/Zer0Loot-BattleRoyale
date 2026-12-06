/*
 * Maexxna la Veuve noire (et ses araignées, o.small) : énorme araignée noire aux reflets violets. Abdomen luisant
 * marqué du sablier rouge et de taches rouges le long du dos, filières d'où pendent des fils de soie, céphalothorax
 * cuirassé, huit yeux rouges (deux gros, six petits), pédipalpes qui s'agitent, chélicères aux crochets dégoulinants
 * de venin vert, huit pattes en trois segments, poilues, aux articulations cerclées de rouge.
 * Animations : marche en tétrapode (deux groupes de quatre pattes alternés), respiration de l'abdomen, morsure (elle
 * se cabre pattes avant levées puis plonge, crochets ouverts), jet de venin (cast spray : cabrée, crochets écartés,
 * l'abdomen se contracte puis crache), tir de toile (cast webshot / webrain : l'abdomen se replie vers l'avant et lance
 * une boule de soie), bond (cast leap : accroupie puis toutes pattes tendues), suspendue au plafond (o.flying : tête
 * en bas au bout de son fil), frénésie (lueur rouge, pattes qui tremblent), mort (convulsions, elle se retourne sur
 * le dos, pattes recroquevillées, flaque de venin).
 */
(function () {
  const U = window.BossArtUtil;
  const { TAU, clamp, lerp, smooth, easeIn, easeOut, seg, hash, shade, mix, rgba, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik } = U;
  const GROUND = 30;
  const PIVOT = [0, -16]; // pédicelle : charnière entre abdomen et céphalothorax
  // Pattes : hanche (x), pied au repos (x), hauteur du genou au-dessus de la hanche, groupe de marche
  const LEGS = [
    { hip: 30, foot: 90, h: 34, g: 0 },
    { hip: 24, foot: 50, h: 30, g: 1 },
    { hip: 14, foot: -34, h: 28, g: 0 },
    { hip: 6, foot: -82, h: 32, g: 1 },
  ];

  function maexxna(ctx, o) {
    const A = U.anim(o, 46);
    const t = A.t;
    const D = A.dying;
    const small = !!o.small;
    const frenzy = A.enraged;
    const C = U.palette(o);
    const OUT = C('#000000');
    const body = C(frenzy ? '#24080e' : '#121019');
    const sheen = C(frenzy ? '#6a2030' : '#4a3f63');
    const red = C('#e8203c');
    const venom = '#8bff5a';

    // ---------- Pose ----------
    const mv = A.move;
    let bodyA = 0;
    let bodyY = Math.sin(t * 2) * 1 - Math.abs(Math.sin(A.walk)) * 2 * mv;
    let frontRaise = 0; // pattes avant levées
    let crouch = 0; // accroupie (-) / tendue (+)
    let fang = 0.15 + Math.sin(t * 3) * 0.05; // ouverture des crochets
    let abA = 0; // abdomen replié vers l'avant
    let abSquash = 1 + Math.sin(t * 2.5) * 0.025;
    let spray = 0;
    let web = 0;
    let reach = 0; // pattes tendues vers l'avant (bond)
    const shake = frenzy ? 1 : 0;

    const S = U.strike(A, 0.45, 0.6);
    if (S.k > 0) {
      // morsure : cabrée, pattes avant levées, puis plongeon crochets ouverts
      bodyA = -0.22 * S.wind + 0.3 * S.hit * (1 - S.rec);
      frontRaise = S.wind * (1 - S.hit);
      fang = lerp(fang, 1, S.wind);
      fang = lerp(fang, 0.05, S.hit);
      fang = lerp(fang, 0.15, S.rec);
      bodyY += 4 * S.hit * (1 - S.rec);
    }
    const cast = A.cast;
    if (cast && !D && !o.flying) {
      const p = cast.p;
      if (cast.kind === 'spray') {
        const rear = smooth(seg(p, 0, 0.8));
        const spit = easeOut(seg(p, 0.82, 1));
        bodyA = -0.3 * rear + 0.35 * spit;
        frontRaise = rear * (1 - spit);
        fang = lerp(0.15, 1.2, rear);
        abSquash = 1 - 0.1 * rear + 0.12 * spit;
        spray = Math.max(rear * 0.25, spit);
      } else if (cast.kind === 'webshot' || cast.kind === 'webrain') {
        const curl = smooth(seg(p, 0, 0.8));
        const shot = easeOut(seg(p, 0.82, 1));
        abA = -0.55 * curl * (1 - shot * 0.6);
        bodyA = -0.08 * curl;
        web = curl > 0.5 ? (shot > 0 ? 1 + shot : curl) : 0;
      } else if (cast.kind === 'leap') {
        if (p < 0.7) { crouch = -smooth(seg(p, 0, 0.5)); fang = 0.6; }
        else { crouch = 1; reach = 1; bodyA = -0.15; fang = 1; }
      }
    }

    // ---------- Mort ----------
    let flip = 0;
    let curl = 0;
    let thrash = 0;
    let puddle = 0;
    if (D) {
      thrash = 1 - seg(D, 0.25, 0.4);
      flip = smooth(seg(D, 0.28, 0.55));
      curl = smooth(seg(D, 0.3, 0.7));
      puddle = seg(D, 0.45, 1);
      fang = 0.8;
    }

    // Suspendue au plafond : tête en bas, au bout du fil (accroché à (0, -26) dans le repère du boss)
    const hang = o.flying && !D ? 1 : 0;

    if (!small && !hang && !o.noShadow) shadow(ctx, 80, GROUND, 0.4);
    if (puddle > 0 && !small) {
      ctx.save();
      ctx.globalAlpha = 0.75 * smooth(puddle);
      ctx.fillStyle = 'rgba(90,200,50,.7)';
      ctx.beginPath(); ctx.ellipse(10, GROUND, 30 + puddle * 40, 6 + puddle * 6, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Repère du corps : bascule autour du pédicelle, retournement à la mort, suspension
    const jitter = (thrash > 0 ? Math.sin(t * 60) * 2 * thrash : 0) + (shake ? Math.sin(t * 45) * 0.8 : 0);
    const flipLift = Math.sin(flip * Math.PI) * 30;
    const ox = 0;
    const oy = bodyY + (crouch < 0 ? -crouch * 9 : -crouch * 6) + jitter - flipLift + flip * 14;
    const rot = bodyA + flip * Math.PI;
    ctx.save();
    if (hang) {
      // le fil tient l'abdomen : rotation d'un quart de tour, tête en bas, léger balancement
      ctx.translate(0, -26);
      ctx.rotate(Math.PI / 2 + Math.sin(t * 1.4) * 0.08);
      ctx.translate(72, 30);
    } else {
      ctx.translate(PIVOT[0] + ox, PIVOT[1] + oy);
      ctx.rotate(rot);
      ctx.translate(-PIVOT[0], -PIVOT[1]);
    }
    // inverse du repère (pour poser les pieds au sol)
    const toBody = (x, y) => {
      if (hang) return [x, y];
      const dx = x - PIVOT[0] - ox;
      const dy = y - PIVOT[1] - oy;
      const c = Math.cos(-rot);
      const s = Math.sin(-rot);
      return [dx * c - dy * s + PIVOT[0], dx * s + dy * c + PIVOT[1]];
    };

    // ---------- Pattes ----------
    const legPos = (L, i, far) => {
      const hip = [L.hip - (far ? 4 : 0), -12 + (far ? -2 : 0)];
      const dir = L.foot > L.hip ? 1 : -1;
      // au sol
      const phase = A.walk * 1 + (L.g ^ (far ? 1 : 0)) * Math.PI;
      const [sx, sy] = U.stepFoot(phase, 12 * mv, 10 * mv);
      let fx = L.foot + (far ? 10 * dir : 0) + sx;
      let fy = GROUND - 2 + (far ? -4 : 0) + sy;
      if (crouch < 0) fx += dir * 10 * -crouch;
      if (i === 0 && frontRaise) { fx = lerp(fx, L.foot + 4, frontRaise); fy = lerp(fy, -40 - (far ? 6 : 0), frontRaise); }
      if (i === 1 && frontRaise) { fy = lerp(fy, fy - 14, frontRaise); }
      if (reach) { fx += dir * (i < 2 ? 30 : 10); fy -= i < 2 ? 34 : 6; }
      if (shake && !mv) fy -= Math.max(0, Math.sin(t * 30 + i * 2 + (far ? 1 : 0))) * 2;
      let foot = toBody(fx, fy);
      // suspendue : pattes repliées vers le fil, qui remuent doucement
      if (hang) foot = [hip[0] + dir * (24 + i * 2), hip[1] - 22 - Math.sin(t * 3 + i + (far ? 1.5 : 0)) * 6];
      // mort : pattes recroquevillées (vers le ventre, donc vers le haut une fois retournée)
      if (curl) {
        const tw = Math.sin(t * 25 + i * 1.7) * 4 * (1 - seg(D, 0.7, 1));
        const cf = [hip[0] + dir * (10 + i * 3), hip[1] + 18 + tw];
        foot = [lerp(foot[0], cf[0], curl), lerp(foot[1], cf[1], curl)];
      }
      if (thrash > 0) foot[1] += Math.sin(t * 40 + i * 2.1 + (far ? 1 : 0)) * 8 * thrash;
      return { hip, foot, dir };
    };
    const drawLeg = (L, i, far) => {
      const { hip, foot, dir } = legPos(L, i, far);
      // genou bien au-dessus du corps, comme une vraie araignée (dans le repère du corps)
      const knee = [lerp(hip[0], foot[0], 0.42), Math.min(hip[1], foot[1]) - L.h * (1 - curl * 0.5)];
      // cheville : petit coude près du pied
      const ankle = [lerp(knee[0], foot[0], 0.72) + dir * 3, lerp(knee[1], foot[1], 0.72) - 6];
      const col = far ? C('#050408') : body;
      const w = small ? 1.3 : 1;
      limb(ctx, hip[0], hip[1], knee[0], knee[1], 5 * w, 4.2 * w); fillStroke(ctx, col, OUT, 1.6);
      limb(ctx, knee[0], knee[1], ankle[0], ankle[1], 4 * w, 3 * w); fillStroke(ctx, col, OUT, 1.6);
      limb(ctx, ankle[0], ankle[1], foot[0], foot[1], 3 * w, 1.2); fillStroke(ctx, col, OUT, 1.4);
      if (!far) {
        // reflet sur le fémur
        ctx.strokeStyle = rgba(sheen, 0.8); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(lerp(hip[0], knee[0], 0.15), lerp(hip[1], knee[1], 0.15) - 2); ctx.lineTo(lerp(hip[0], knee[0], 0.8), lerp(hip[1], knee[1], 0.8) - 2); ctx.stroke();
      }
      // genou cerclé de rouge (côté proche)
      if (!far) {
        ctx.strokeStyle = red; ctx.lineWidth = 2 * w;
        const a = Math.atan2(ankle[1] - knee[1], ankle[0] - knee[0]) + Math.PI / 2;
        const kx = lerp(knee[0], ankle[0], 0.12), ky = lerp(knee[1], ankle[1], 0.12);
        ctx.beginPath(); ctx.moveTo(kx + Math.cos(a) * 3.6 * w, ky + Math.sin(a) * 3.6 * w); ctx.lineTo(kx - Math.cos(a) * 3.6 * w, ky - Math.sin(a) * 3.6 * w); ctx.stroke();
      }
      // poils
      if (!small) {
        ctx.strokeStyle = col; ctx.lineWidth = 1.2;
        for (let k = 0; k < 3; k++) {
          const u = 0.3 + k * 0.22;
          const x = lerp(knee[0], ankle[0], u), y = lerp(knee[1], ankle[1], u);
          const a = Math.atan2(ankle[1] - knee[1], ankle[0] - knee[0]) - dir * 1.1;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); ctx.stroke();
        }
      }
    };
    LEGS.forEach((L, i) => drawLeg(L, i, true));

    // ---------- Abdomen ----------
    ctx.save();
    ctx.translate(PIVOT[0] - 2, PIVOT[1] - 2);
    ctx.rotate(-abA);
    ctx.translate(-(PIVOT[0] - 2), -(PIVOT[1] - 2));
    const ax = -36, ay = -28;
    // fils de soie qui pendent des filières
    if (!small && !hang && !D) {
      ctx.strokeStyle = 'rgba(230,230,245,.45)'; ctx.lineWidth = 1;
      for (let i = 0; i < 2; i++) {
        const sw = Math.sin(t * 1.5 + i) * 4;
        ctx.beginPath(); ctx.moveTo(ax - 36, ay + 4 + i * 3); ctx.quadraticCurveTo(ax - 44 + sw, ay + 24, ax - 40 + sw * 1.5, ay + 40 + i * 8); ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(-0.2); ctx.scale(abSquash * 1.12, (2 - abSquash) * 1.12);
    // forme : goutte bombée
    ctx.beginPath();
    ctx.moveTo(36, 8);
    ctx.bezierCurveTo(40, -26, -10, -38, -34, -18);
    ctx.bezierCurveTo(-48, -4, -40, 26, -12, 30);
    ctx.bezierCurveTo(14, 32, 34, 26, 36, 8);
    ctx.closePath();
    const ag = ctx.createRadialGradient(-10, -18, 3, 0, 0, 44);
    ag.addColorStop(0, sheen); ag.addColorStop(0.35, body); ag.addColorStop(1, OUT);
    fillStroke(ctx, ag, OUT, 2.4);
    // taches rouges le long du dos
    ctx.fillStyle = red;
    for (const [x, y, r] of [[-26, -18, 2.6], [-10, -27, 3], [6, -27, 2.4]]) { ctx.beginPath(); ctx.ellipse(x, y, r * 1.3, r, -0.4, 0, TAU); ctx.fill(); }
    // sablier (sur le flanc)
    const hp = 0.7 + (frenzy ? Math.sin(t * 8) * 0.3 : Math.sin(t * 2) * 0.1);
    if (!small) glow(ctx, -8, 8, 22, '#ff2040', 0.35 * hp * (1 - flip * 0.6));
    ctx.fillStyle = red; ctx.strokeStyle = C('#4a0008'); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-17, -2); ctx.lineTo(1, -2); ctx.lineTo(-6, 8); ctx.lineTo(1, 18); ctx.lineTo(-17, 18); ctx.lineTo(-10, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    // reflet brillant
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.beginPath(); ctx.ellipse(-16, -18, 13, 5, -0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath(); ctx.ellipse(-20, -20, 4, 1.6, -0.5, 0, TAU); ctx.fill();
    // filières
    ctx.fillStyle = C('#2a2433');
    ctx.beginPath(); ctx.moveTo(-38, -4); ctx.lineTo(-46, -6); ctx.lineTo(-44, 2); ctx.closePath(); fillStroke(ctx, C('#2a2433'), OUT, 1.2);
    // boule de soie qui se forme puis part
    if (web > 0 && web <= 1) { ellipse(ctx, -48, -4, 3 + web * 6, 3 + web * 6); fillStroke(ctx, 'rgba(240,240,250,.9)', 'rgba(150,150,170,.8)', 1); }
    ctx.restore();
    ctx.restore();

    // pattes proches, devant l'abdomen mais derrière la tête
    LEGS.forEach((L, i) => drawLeg(L, i, false));

    // ---------- Céphalothorax ----------
    ctx.save();
    ctx.translate(18, -14);
    ctx.scale(1.22, 1.22);
    ctx.beginPath();
    ctx.moveTo(-20, 4);
    ctx.bezierCurveTo(-22, -12, -4, -20, 10, -18);
    ctx.bezierCurveTo(22, -16, 26, -6, 24, 4);
    ctx.bezierCurveTo(20, 12, -14, 14, -20, 4);
    ctx.closePath();
    const cg = ctx.createRadialGradient(0, -12, 2, 4, -2, 26);
    cg.addColorStop(0, sheen); cg.addColorStop(0.5, body); cg.addColorStop(1, OUT);
    fillStroke(ctx, cg, OUT, 2.2);
    // crête cuirassée
    ctx.strokeStyle = rgba(sheen, 0.9); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-14, -4); ctx.quadraticCurveTo(0, -16, 16, -10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, -10); ctx.lineTo(-4, -16); ctx.moveTo(4, -13); ctx.lineTo(6, -19); ctx.stroke();
    // yeux : deux gros et six petits
    const eyeA = D ? 1 - seg(D, 0.3, 0.6) : 1;
    if (eyeA > 0) {
      if (!small) glow(ctx, 16, -10, frenzy ? 22 : 14, '#ff1a2a', (frenzy ? 0.8 : 0.5) * eyeA);
      for (const [x, y, r] of [[14, -12, 3.4], [20, -9, 3.8], [9, -13, 1.8], [24, -4, 2], [17, -16, 1.6], [11, -7, 1.6], [22, -14, 1.4], [26, -9, 1.4]]) {
        ctx.fillStyle = mix('#1a0004', '#ff3344', eyeA);
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        if (r > 3) { ctx.fillStyle = `rgba(255,220,220,${0.8 * eyeA})`; ctx.beginPath(); ctx.arc(x - 1, y - 1, r * 0.35, 0, TAU); ctx.fill(); }
      }
    }
    // pédipalpes
    for (const k of [0, 1]) {
      const tw = Math.sin(t * 5 + k * 2) * 0.25 + frontRaise * 0.4;
      ctx.save(); ctx.translate(20 + k * 2, 2); ctx.rotate(0.5 + tw - k * 0.2);
      limb(ctx, 0, 0, 10, 0, 2.6, 2); fillStroke(ctx, k ? body : C('#050408'), OUT, 1.2);
      limb(ctx, 10, 0, 14, 6, 2, 1.6); fillStroke(ctx, k ? body : C('#050408'), OUT, 1.2);
      ctx.restore();
    }
    // chélicères et crochets
    for (const k of [-1, 1]) {
      ctx.save();
      ctx.translate(22, 4 + k * 3);
      ctx.rotate(0.6 + k * (0.15 + fang * 0.35));
      ctx.beginPath(); ctx.ellipse(4, 0, 6, 4, 0, 0, TAU); fillStroke(ctx, k > 0 ? body : C('#050408'), OUT, 1.2);
      // crochet
      ctx.beginPath(); ctx.moveTo(8, -2); ctx.quadraticCurveTo(16, 2, 12, 12); ctx.lineTo(9, 3); ctx.closePath();
      fillStroke(ctx, C('#2b2735'), OUT, 1.1);
      ctx.fillStyle = rgba(venom, 0.8);
      ctx.beginPath(); ctx.arc(12, 11, 1.4, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // venin qui goutte
    if (!small && !D) {
      const drip = (t * (frenzy ? 2.4 : 1.4) + A.seed * 0.01) % 1;
      ctx.fillStyle = rgba(venom, 0.85);
      ctx.beginPath(); ctx.ellipse(30, 18 + drip * 16, 1.6, 2.4 + drip * 2, 0, 0, TAU); ctx.fill();
      glow(ctx, 30, 16, 8, venom, 0.3);
    }
    ctx.restore();

    ctx.restore();

    // ---------- Effets (repère du boss) ----------
    if (spray > 0) venomJet(ctx, spray, t, venom, bodyA);
    if (web > 1) webShot(ctx, web - 1, t);
    if (frenzy && !small && !D) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(-8, -18, 10, -8, -18, 90);
      g.addColorStop(0, 'rgba(255,30,60,0)'); g.addColorStop(0.7, `rgba(255,30,60,${0.12 + Math.sin(t * 8) * 0.05})`); g.addColorStop(1, 'rgba(255,30,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-8, -18, 90, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Jet de venin vert depuis les crochets, vers l'avant
  function venomJet(ctx, k, t, venom, a) {
    ctx.save();
    ctx.translate(44, -2);
    ctx.rotate(a * 0.5);
    glow(ctx, 0, 0, 16 + k * 16, venom, k * 0.8);
    for (let i = 0; i < 18; i++) {
      const u = (t * 2.6 + i / 18) % 1;
      const x = u * 120 * k;
      const y = (hash(i) - 0.5) * 30 * u + u * u * 14;
      ctx.globalAlpha = (1 - u) * k;
      ctx.fillStyle = i % 3 ? venom : '#d4ff9a';
      ctx.beginPath(); ctx.ellipse(x, y, 3 + u * 4, 2 + u * 2, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Boule de soie lancée vers l'avant, avec son fil
  function webShot(ctx, k, t) {
    const x = -20 + k * 140;
    const y = -40 - Math.sin(k * Math.PI) * 20;
    ctx.save();
    ctx.globalAlpha = 1 - k * 0.5;
    ctx.strokeStyle = 'rgba(235,235,245,.7)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-50, -26); ctx.quadraticCurveTo((x - 50) / 2, y - 10, x, y); ctx.stroke();
    ctx.fillStyle = 'rgba(245,245,252,.95)';
    ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(160,160,180,.9)'; ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4 + t * 3; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); ctx.lineTo(x - Math.cos(a) * 9, y - Math.sin(a) * 9); ctx.stroke(); }
    ctx.restore();
  }

  window.BossArt.maexxna = maexxna;
})();

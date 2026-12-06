/*
 * Dessin des monstres du donjon (gobelin, slime, chauve-souris, squelette) et des boss (Troll, Dragon, Magicien des
 * ténèbres, Mimic, Liche de glace, Maexxna, Ether, Lilith, Daedra) avec leurs créatures (œufs, dragonnets, cristaux d'ombre,
 * araignées, cocons, mains spectrales, feux follets, chapeau et chatons, démons et portails).
 * Même repère que drawFighter : (x, y) au centre du corps, ombre au sol vers y + 18.
 * o = { scale, facing (1|-1), bob, flash (0..1), swing (0..1), t (ms, pour les animations), alpha }
 */
(function () {
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shadow(ctx, w, y = 18) {
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.ellipse(0, y, w, w * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function eye(ctx, x, y, r, color = '#fff', pupil = '#111') {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    if (pupil) {
      ctx.fillStyle = pupil;
      ctx.beginPath(); ctx.arc(x + r * 0.3, y, r * 0.5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function flashOver(ctx, flash, draw) {
    if (!flash) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,90,90,${flash * 0.7})`;
    draw();
    ctx.restore();
  }

  // Couronne des chefs (salles 5, 10, 15…)
  function crown(ctx, y) {
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#7a5a00';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-7, y); ctx.lineTo(-7, y - 6); ctx.lineTo(-3.5, y - 3); ctx.lineTo(0, y - 8); ctx.lineTo(3.5, y - 3); ctx.lineTo(7, y - 6); ctx.lineTo(7, y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath(); ctx.arc(0, y - 2, 1.4, 0, Math.PI * 2); ctx.fill();
  }

  // Gobelin violet (venimeux) : même silhouette, peau violette et dague qui goutte de poison.
  function gobelinViolet(ctx, o, elite) {
    gobelin(ctx, o, elite, { skin: elite ? '#7a3db8' : '#a061d8', blade: '#7dff6a', eyes: '#ffe14a' });
    const t = (o.t || 0) / 1000;
    const swing = o.swing || 0;
    ctx.save();
    ctx.translate(9, 1);
    ctx.rotate(-0.9 + swing * 2.1);
    ctx.fillStyle = 'rgba(125,255,106,.85)';
    const drip = (t * 1.6 + (o.seed || 0)) % 1;
    ctx.beginPath(); ctx.arc(0, -4 + drip * 9, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (elite) { // plumes de chaman
      ctx.fillStyle = '#7dff6a';
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(d * 4, -24, 1.6, 4, d * 0.4, 0, Math.PI * 2); ctx.fill(); }
    }
  }

  // Rat pestiféré : petit, rapide, la gueule bave du poison.
  function rat(ctx, o, elite) {
    const t = (o.t || 0) / 1000;
    const run = Math.sin(t * 22 + (o.seed || 0));
    const fur = elite ? '#5a4a3a' : '#7d7266';
    shadow(ctx, 11, 15);
    // queue
    ctx.strokeStyle = '#d9a3a3'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-10, 8); ctx.quadraticCurveTo(-18, 4 + run * 2, -22, 10); ctx.stroke();
    // pattes
    ctx.fillStyle = '#d9a3a3';
    ctx.fillRect(-7 + run * 1.5, 11, 3, 4); ctx.fillRect(4 - run * 1.5, 11, 3, 4);
    // corps
    ctx.fillStyle = fur;
    ctx.beginPath(); ctx.ellipse(-1, 6, 11, 7, 0, 0, Math.PI * 2); ctx.fill();
    // tête pointue
    ctx.beginPath(); ctx.moveTo(6, 1); ctx.quadraticCurveTo(14, 2, 17, 7); ctx.quadraticCurveTo(12, 10, 6, 10); ctx.closePath(); ctx.fill();
    // oreille
    ctx.fillStyle = '#e8a8b0';
    ctx.beginPath(); ctx.ellipse(6, 0, 3, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fur;
    ctx.beginPath(); ctx.ellipse(6.6, 0.6, 1.6, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    // œil rouge, nez, bave verte
    ctx.fillStyle = '#ff3b3b';
    ctx.beginPath(); ctx.arc(11, 4, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8a8b0';
    ctx.beginPath(); ctx.arc(17, 7, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(125,255,106,.9)';
    const drip = (t * 1.3 + (o.seed || 0)) % 1;
    ctx.beginPath(); ctx.arc(15, 10 + drip * 6, 1, 0, Math.PI * 2); ctx.fill();
    if (elite) crown(ctx, -4);
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(-1, 6, 11, 7, 0, 0, Math.PI * 2); ctx.fill(); });
  }

  function gobelin(ctx, o, elite, pal = {}) {
    const skin = pal.skin || (elite ? '#5fa33e' : '#7cbf4f');
    const swing = o.swing || 0;
    shadow(ctx, 11);
    // jambes
    ctx.fillStyle = '#4a3420';
    rr(ctx, -6, 8, 5, 9, 2); ctx.fill();
    rr(ctx, 1, 8, 5, 9, 2); ctx.fill();
    // corps (tunique en loques)
    ctx.fillStyle = '#7a5530';
    ctx.beginPath();
    ctx.moveTo(-8, -4); ctx.lineTo(8, -4); ctx.lineTo(9, 10); ctx.lineTo(5, 8); ctx.lineTo(2, 11); ctx.lineTo(-2, 8); ctx.lineTo(-5, 11); ctx.lineTo(-9, 10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3d2a17';
    ctx.fillRect(-8, 3, 16, 2);
    // tête et grandes oreilles
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.moveTo(-7, -13); ctx.lineTo(-17, -18); ctx.lineTo(-7, -9); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(7, -13); ctx.lineTo(17, -18); ctx.lineTo(7, -9); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -12, 8.5, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = pal.eyes || '#e7ff6a';
    ctx.beginPath(); ctx.ellipse(-3, -13, 2.2, 1.6, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(3.5, -13, 2.2, 1.6, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.fillRect(-3.4, -13.6, 1.2, 1.4); ctx.fillRect(3.3, -13.6, 1.2, 1.4);
    // nez crochu et sourire
    ctx.fillStyle = shade(skin, -0.2);
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(3, -8); ctx.lineTo(-0.5, -8.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#2a3a14'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -8, 3.5, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(-2.5, -5.6, 1.4, 1.6); ctx.fillRect(1.5, -5.6, 1.4, 1.6);
    if (elite) crown(ctx, -19);
    // dague rouillée
    ctx.save();
    ctx.translate(9, 1);
    ctx.rotate(-0.9 + swing * 2.1);
    ctx.fillStyle = '#5a3b1e'; ctx.fillRect(-1.2, -2, 2.4, 5);
    ctx.fillStyle = pal.blade || '#b8b0a0';
    ctx.beginPath(); ctx.moveTo(-1.8, -2); ctx.lineTo(0, -13); ctx.lineTo(1.8, -2); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(9, 1, 3, 0, Math.PI * 2); ctx.arc(-9, 1, 3, 0, Math.PI * 2); ctx.fill();
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, -12, 8.5, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-8, -4, 16, 14); });
  }

  function slime(ctx, o, elite) {
    const t = (o.t || 0) / 1000;
    const squash = 1 + Math.sin(t * 5 + (o.seed || 0)) * 0.08 + (o.swing || 0) * 0.18;
    const base = elite ? '#b05cff' : '#4fd17a';
    shadow(ctx, 15, 17);
    ctx.save();
    ctx.translate(0, 16);
    ctx.scale(1 / squash, squash);
    const g = ctx.createRadialGradient(-5, -18, 2, 0, -10, 22);
    g.addColorStop(0, shade(base, 0.45));
    g.addColorStop(0.6, base);
    g.addColorStop(1, shade(base, -0.35));
    ctx.fillStyle = g;
    ctx.globalAlpha *= 0.92;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.bezierCurveTo(-17, -16, -9, -27, 0, -27);
    ctx.bezierCurveTo(9, -27, 17, -16, 16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha /= 0.92;
    // reflet et bulles
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.ellipse(-7, -19, 3.5, 2, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.beginPath(); ctx.arc(6, -6, 1.8, 0, Math.PI * 2); ctx.arc(-4, -4, 1.2, 0, Math.PI * 2); ctx.fill();
    // yeux
    eye(ctx, -4.5, -13, 3);
    eye(ctx, 4.5, -13, 3);
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -8, 2.5, 0.3, Math.PI - 0.3); ctx.stroke();
    if (elite) crown(ctx, -26);
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, -12, 16, 14, 0, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  function bat(ctx, o, elite) {
    const t = (o.t || 0) / 1000;
    const flap = Math.sin(t * 18 + (o.seed || 0));
    const hover = Math.sin(t * 4 + (o.seed || 0)) * 3;
    const body = elite ? '#5a1f3a' : '#3d2d55';
    // ombre au sol, le corps vole au-dessus
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(0, 18, 9, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(0, -14 + hover);
    ctx.fillStyle = shade(body, -0.15);
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.scale(d, 1);
      ctx.rotate(flap * 0.5);
      ctx.beginPath();
      ctx.moveTo(3, -2);
      ctx.quadraticCurveTo(12, -12, 22, -6);
      ctx.quadraticCurveTo(18, -2, 19, 3);
      ctx.quadraticCurveTo(14, 0, 12, 4);
      ctx.quadraticCurveTo(8, 1, 3, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(0, 0, 6, 7, 0, 0, Math.PI * 2); ctx.fill();
    // oreilles
    ctx.beginPath(); ctx.moveTo(-4, -5); ctx.lineTo(-5, -11); ctx.lineTo(-1, -6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(4, -5); ctx.lineTo(5, -11); ctx.lineTo(1, -6); ctx.closePath(); ctx.fill();
    // yeux rouges et crocs
    ctx.fillStyle = '#ff3b3b';
    ctx.beginPath(); ctx.arc(-2.3, -2, 1.5, 0, Math.PI * 2); ctx.arc(2.3, -2, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(-2, 2); ctx.lineTo(-1.2, 4.5); ctx.lineTo(-0.4, 2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.4, 2); ctx.lineTo(1.2, 4.5); ctx.lineTo(2, 2); ctx.closePath(); ctx.fill();
    if (elite) crown(ctx, -9);
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, 0, 7, 8, 0, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  function squelette(ctx, o, elite) {
    const bone = elite ? '#f3e7c4' : '#e8e2d2';
    const dark = '#2b2620';
    const swing = o.swing || 0;
    shadow(ctx, 11);
    ctx.strokeStyle = bone;
    ctx.lineCap = 'round';
    // jambes
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-3, 6); ctx.lineTo(-4, 17); ctx.moveTo(3, 6); ctx.lineTo(4, 17); ctx.stroke();
    // bassin et colonne
    ctx.fillStyle = bone;
    rr(ctx, -6, 4, 12, 4, 2); ctx.fill();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(0, -6); ctx.stroke();
    // côtes
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const y = -5 + i * 3;
      ctx.beginPath(); ctx.moveTo(-7 + i, y); ctx.quadraticCurveTo(0, y - 2.5, 7 - i, y); ctx.stroke();
    }
    // arc
    ctx.save();
    ctx.translate(9, -1);
    ctx.rotate(-0.15 + swing * 0.3);
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-6, 0, 11, -1.1, 1.1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(-1.5, -9.8); ctx.lineTo(-1.5 - swing * 3, 0); ctx.lineTo(-1.5, 9.8); ctx.stroke();
    ctx.restore();
    // bras
    ctx.strokeStyle = bone; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(-9, 2); ctx.moveTo(5, -5); ctx.lineTo(9, -1); ctx.stroke();
    // crâne
    ctx.fillStyle = bone;
    ctx.beginPath(); ctx.arc(0, -15, 8, 0, Math.PI * 2); ctx.fill();
    rr(ctx, -5, -10, 10, 5, 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.ellipse(-3, -15, 2.3, 2.8, 0, 0, Math.PI * 2); ctx.ellipse(3, -15, 2.3, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = elite ? '#5fd3ff' : '#ff6b3b';
    ctx.beginPath(); ctx.arc(-3, -14.6, 0.9, 0, Math.PI * 2); ctx.arc(3, -14.6, 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(0, -12.5); ctx.lineTo(-1, -10.8); ctx.lineTo(1, -10.8); ctx.closePath(); ctx.fill();
    ctx.fillRect(-3.5, -8.5, 7, 0.8);
    for (let i = -3; i <= 3; i += 1.5) ctx.fillRect(i - 0.3, -9.5, 0.6, 2.5);
    if (elite) crown(ctx, -22);
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.arc(0, -15, 8, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-7, -6, 14, 14); });
  }

  // Dragonnet : un petit dragon (même dessin, réduit) qui sort d'un œuf.
  function dragonnet(ctx, o) {
    ctx.save();
    ctx.scale(0.3, 0.3);
    ctx.translate(0, 4);
    bossArt('dragon')(ctx, Object.assign({}, o, { whelp: true, noShadow: true }));
    ctx.restore();
    shadow(ctx, 16, 17);
  }

  // Œuf de dragon : se fissure à l'approche de l'éclosion (o.crack de 0 à 1).
  function oeuf(ctx, o) {
    const t = (o.t || 0) / 1000;
    const crack = o.crack || 0;
    const wobble = crack > 0.6 ? Math.sin(t * 30) * crack * 0.12 : 0;
    shadow(ctx, 15, 17);
    ctx.save();
    ctx.translate(0, 16);
    ctx.rotate(wobble);
    const g = ctx.createRadialGradient(-5, -26, 3, 0, -16, 26);
    g.addColorStop(0, '#fff1c7');
    g.addColorStop(0.55, '#e7a94a');
    g.addColorStop(1, '#8a4a16');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(0,0,0,.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, -18, 15, 20, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(150,40,20,.55)';
    for (const [x, y, r] of [[-6, -26, 3], [5, -16, 4], [-3, -9, 2.5], [7, -30, 2]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    if (crack > 0.2) {
      ctx.save();
      ctx.shadowColor = '#ff8a1f';
      ctx.shadowBlur = 8 * crack;
      ctx.strokeStyle = `rgba(255,${200 - crack * 120},60,${0.5 + crack * 0.5})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-12, -22); ctx.lineTo(-5, -18); ctx.lineTo(-8, -12); ctx.lineTo(0, -8);
      if (crack > 0.5) { ctx.moveTo(-5, -18); ctx.lineTo(3, -24); ctx.lineTo(10, -20); }
      if (crack > 0.8) { ctx.moveTo(0, -8); ctx.lineTo(6, -6); ctx.lineTo(12, -12); }
      ctx.stroke();
      ctx.restore();
    }
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, -18, 15, 20, 0, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  // Flammèche : petit esprit de feu lâché par le Dragon en vol (cible du corps à corps).
  function flammeche(ctx, o) {
    const t = (o.t || 0) / 1000;
    const flick = Math.sin(t * 14 + (o.seed || 0)) * 2;
    shadow(ctx, 10, 16);
    ctx.save();
    ctx.translate(0, Math.sin(t * 4 + (o.seed || 0)) * 2 - 2);
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -4, 1, 0, -6, 18);
    g.addColorStop(0, '#fff6c0');
    g.addColorStop(0.45, '#ff9a1f');
    g.addColorStop(1, 'rgba(255,40,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -26 - flick);
    ctx.quadraticCurveTo(12, -10, 9, 4);
    ctx.quadraticCurveTo(0, 12, -9, 4);
    ctx.quadraticCurveTo(-12, -10, 0, -26 - flick);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    eye(ctx, -3.5, -4, 2.2, '#3a0d0a', null);
    eye(ctx, 3.5, -4, 2.2, '#3a0d0a', null);
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.arc(0, -4, 10, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  // Cristal de clan (Guerre des clans) : grand cristal aux couleurs de l'équipe (o.color), qui se défend.
  function cristalClan(ctx, o) {
    const t = (o.t || 0) / 1000;
    const c = o.color || '#ff4d6d';
    shadow(ctx, 30, 30);
    ctx.save();
    // socle de pierre
    ctx.fillStyle = '#4a4458';
    ctx.strokeStyle = 'rgba(0,0,0,.5)';
    ctx.lineWidth = 2;
    rr(ctx, -26, 14, 52, 16, 6); ctx.fill(); ctx.stroke();
    ctx.translate(0, Math.sin(t * 2) * 2);
    ctx.save();
    ctx.shadowColor = c;
    ctx.shadowBlur = 22 + Math.sin(t * 4) * 8;
    const g = ctx.createLinearGradient(-20, -70, 20, 14);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, c);
    g.addColorStop(1, shade(c, -0.55));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -74); ctx.lineTo(20, -36); ctx.lineTo(14, 14); ctx.lineTo(-14, 14); ctx.lineTo(-20, -36);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -74); ctx.lineTo(0, 14); ctx.moveTo(-20, -36); ctx.lineTo(20, -36); ctx.stroke();
    // petits éclats en orbite
    for (let i = 0; i < 3; i++) {
      const a = t * 1.6 + i * 2.1;
      ctx.fillStyle = shade(c, 0.4);
      ctx.beginPath(); ctx.arc(Math.cos(a) * 30, -30 + Math.sin(a) * 10, 3, 0, Math.PI * 2); ctx.fill();
    }
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.moveTo(0, -74); ctx.lineTo(20, -36); ctx.lineTo(14, 14); ctx.lineTo(-14, 14); ctx.lineTo(-20, -36); ctx.closePath(); ctx.fill(); });
    ctx.restore();
  }

  // Cristal d'ombre : nourrit le bouclier du Magicien tant qu'il tient debout.
  function cristal(ctx, o) {
    const t = (o.t || 0) / 1000;
    const hover = Math.sin(t * 2.5 + (o.seed || 0)) * 3;
    shadow(ctx, 14, 18);
    ctx.save();
    ctx.translate(0, hover - 4);
    ctx.save();
    ctx.shadowColor = '#b06bff';
    ctx.shadowBlur = 16 + Math.sin(t * 6) * 6;
    const g = ctx.createLinearGradient(-12, -36, 12, 10);
    g.addColorStop(0, '#f0d8ff');
    g.addColorStop(0.45, '#9b59ff');
    g.addColorStop(1, '#3a1470');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -38); ctx.lineTo(12, -16); ctx.lineTo(8, 10); ctx.lineTo(-8, 10); ctx.lineTo(-12, -16);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(0, 10); ctx.moveTo(-12, -16); ctx.lineTo(12, -16); ctx.stroke();
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(12, -16); ctx.lineTo(8, 10); ctx.lineTo(-8, 10); ctx.lineTo(-12, -16); ctx.closePath(); ctx.fill(); });
    ctx.restore();
  }

  // Petite araignée de la nuée de Maexxna.
  function araignee(ctx, o) {
    shadow(ctx, 12, 16);
    ctx.save();
    ctx.translate(2, 10);
    ctx.scale(0.28, 0.28);
    bossArt('maexxna')(ctx, Object.assign({}, o, { small: true, noShadow: true }));
    ctx.restore();
  }

  // Cocon de soie de Maexxna : un héros y est enfermé (on devine sa silhouette), il palpite.
  function cocon(ctx, o) {
    const t = (o.t || 0) / 1000;
    const throb = 1 + Math.sin(t * 5 + (o.seed || 0)) * 0.04;
    shadow(ctx, 16, 18);
    ctx.save();
    ctx.translate(0, -4);
    ctx.scale(throb, 1 / throb);
    const g = ctx.createRadialGradient(-5, -16, 3, 0, -4, 30);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.6, '#e4e0ea');
    g.addColorStop(1, '#a7a0b6');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(80,70,100,.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(0, -4, 17, 26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(70,60,90,.18)';
    ctx.beginPath(); ctx.arc(0, -16, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 2, 8, 12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(150,140,170,.7)';
    ctx.lineWidth = 1;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(-17, -4 + i * 7); ctx.quadraticCurveTo(0, -8 + i * 7 + Math.sin(i) * 3, 17, -2 + i * 7); ctx.stroke();
    }
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, -4, 17, 26, 0, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  // Main spectrale (Ether) : elle jaillit du sol, doigts crochus, et tremble.
  function main(ctx, o) {
    const t = (o.t || 0) / 1000;
    const wob = Math.sin(t * 7 + (o.seed || 0)) * 0.12;
    ctx.fillStyle = 'rgba(40,50,90,.45)';
    ctx.beginPath(); ctx.ellipse(0, 16, 16, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(0, 14);
    ctx.rotate(wob);
    ctx.globalAlpha *= 0.85;
    const g = ctx.createLinearGradient(0, 0, 0, -44);
    g.addColorStop(0, 'rgba(150,170,240,.3)');
    g.addColorStop(1, '#e6ecff');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-7, -26); ctx.lineTo(7, -26); ctx.lineTo(6, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -30, 10, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#eef2ff';
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    for (let k = 0; k < 4; k++) {
      const a = -1.9 + k * 0.42 + Math.sin(t * 6 + k) * 0.08;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 7, -32 + Math.sin(a) * 6);
      ctx.quadraticCurveTo(Math.cos(a) * 14, -38 + Math.sin(a) * 10, Math.cos(a) * 16 + 2, -34 + Math.sin(a) * 15);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(8, -28); ctx.quadraticCurveTo(15, -27, 15, -21); ctx.stroke();
    ctx.restore();
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, -14, 12, 20, 0, 0, Math.PI * 2); ctx.fill(); });
  }

  // Feu follet (Ether) : petite flamme bleue qui erre, avec deux yeux.
  function feuFollet(ctx, o) {
    const t = (o.t || 0) / 1000;
    const f = Math.sin(t * 9 + (o.seed || 0));
    ctx.save();
    ctx.translate(0, -6 + Math.sin(t * 3 + (o.seed || 0)) * 3);
    ctx.shadowColor = '#6fd8ff';
    ctx.shadowBlur = 16;
    const g = ctx.createRadialGradient(0, 2, 1, 0, -2, 16);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#8fe8ff');
    g.addColorStop(1, 'rgba(60,140,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, -20 - f * 3); ctx.quadraticCurveTo(12, -4, 8, 6); ctx.quadraticCurveTo(0, 14, -8, 6); ctx.quadraticCurveTo(-12, -4, 0, -20 - f * 3); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#123';
    ctx.beginPath(); ctx.arc(-3, -4, 1.4, 0, Math.PI * 2); ctx.arc(3, -4, 1.4, 0, Math.PI * 2); ctx.fill();
  }

  // Chaton (chapeau de Lilith) : une Lilith miniature.
  function chaton(ctx, o) {
    shadow(ctx, 11, 14);
    ctx.save();
    ctx.translate(0, 8);
    ctx.scale(0.3, 0.3);
    bossArt('lilith')(ctx, Object.assign({}, o, { kitten: true, dazed: false, vanish: false, noShadow: true }));
    ctx.restore();
  }

  // Chapeau magique (Lilith) : haut-de-forme noir à ruban rose, d'où sortent les chatons.
  function chapeau(ctx, o) {
    const t = (o.t || 0) / 1000;
    const hop = Math.abs(Math.sin(t * 3)) * 4;
    shadow(ctx, 22, 16);
    ctx.save();
    ctx.translate(0, -hop);
    ctx.fillStyle = '#16121c';
    ctx.beginPath(); ctx.ellipse(0, 10, 26, 7, 0, 0, Math.PI * 2); ctx.fill();
    rr(ctx, -16, -30, 32, 40, 4); ctx.fill();
    ctx.fillStyle = '#ff5fd2';
    ctx.fillRect(-16, 0, 32, 6);
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.fillRect(-12, -28, 5, 26);
    ctx.fillStyle = '#ffe680';
    for (let k = 0; k < 4; k++) { const a = t * 2 + k * 1.6; const r = 22 + Math.sin(t * 3 + k) * 4; ctx.beginPath(); ctx.arc(Math.cos(a) * r, -18 + Math.sin(a) * 10, 1.8, 0, Math.PI * 2); ctx.fill(); }
    flashOver(ctx, o.flash, () => { rr(ctx, -16, -30, 32, 40, 4); ctx.fill(); });
    ctx.restore();
  }

  // Démon de feu (Daedra) : petit diablotin rouge aux cornes, entouré de flammes.
  function demon(ctx, o) {
    const t = (o.t || 0) / 1000;
    const hop = Math.abs(Math.sin(t * 8 + (o.seed || 0))) * 3;
    shadow(ctx, 12, 16);
    ctx.save();
    ctx.translate(0, -hop);
    const fl = ctx.createRadialGradient(0, 0, 2, 0, -2, 22);
    fl.addColorStop(0, 'rgba(255,200,80,.6)'); fl.addColorStop(1, 'rgba(255,60,0,0)');
    ctx.fillStyle = fl;
    ctx.beginPath(); ctx.arc(0, -2, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d42a2a';
    ctx.beginPath(); ctx.ellipse(0, 4, 10, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a0606';
    for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * 4, -16); ctx.lineTo(d * 10, -24); ctx.lineTo(d * 7, -14); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath(); ctx.arc(-3, -11, 1.8, 0, Math.PI * 2); ctx.arc(4, -11, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff9a3d';
    for (let k = 0; k < 3; k++) { const p = ((t * 2 + k / 3) % 1); ctx.globalAlpha = 1 - p; ctx.beginPath(); ctx.arc(Math.sin(k * 2 + t * 5) * 7, -18 - p * 14, 3 * (1 - p) + 1, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, -2, 11, 18, 0, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  // Portail infernal (Daedra) : anneau de feu qui tourbillonne et crache des démons.
  function portail(ctx, o) {
    const t = (o.t || 0) / 1000;
    ctx.save();
    ctx.translate(0, -18);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
    g.addColorStop(0, '#1a0004'); g.addColorStop(0.6, '#5a0812'); g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ['#ff4a2a', '#ff9a3d', '#ffd84a'][k];
      ctx.beginPath(); ctx.ellipse(0, 0, 26 - k * 6, 34 - k * 8, 0, t * (2 + k) + k, t * (2 + k) + k + Math.PI * 1.3); ctx.stroke();
    }
    ctx.shadowColor = '#ff4a2a'; ctx.shadowBlur = 16;
    ctx.strokeStyle = '#ff6a3a';
    ctx.beginPath(); ctx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2); ctx.stroke();
    flashOver(ctx, o.flash, () => { ctx.beginPath(); ctx.ellipse(0, 0, 28, 36, 0, 0, Math.PI * 2); ctx.fill(); });
    ctx.restore();
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k))));
    return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('');
  }

  // Les boss sont dessinés par boss-art.js et boss-*.js (chargés après ce fichier) : recherche au moment du dessin.
  const bossArt = (id) => (ctx, o) => window.BossArt && window.BossArt[id] && window.BossArt[id](ctx, o);
  const DRAW = { gobelin, gobelin_violet: gobelinViolet, rat, slime, chauve_souris: bat, squelette, dragonnet, oeuf, cristal, flammeche, cristal_clan: cristalClan, araignee, cocon, main, feu_follet: feuFollet, chaton, chapeau, demon, portail };
  // Les boss ont leur propre échelle (dessin « taille réelle »), les autres suivent m.scale (chefs du donjon).
  const BOSS_KINDS = ['troll', 'pere_grokk', 'dragon', 'sorcier', 'mimic', 'liche', 'maexxna', 'ether', 'lilith', 'daedra'];

  function drawMonster(ctx, x, y, m, o = {}) {
    // Boss : boss-*.js ; créatures et monstres : ce fichier
    const draw = (window.BossArt && window.BossArt[m.kind]) || DRAW[m.kind];
    if (!draw) return;
    ctx.save();
    ctx.translate(x, y + (o.bob || 0));
    const s = (o.scale || 1) * (BOSS_KINDS.includes(m.kind) ? 1 : (m.scale || 1));
    ctx.scale(s * (o.facing || 1), s);
    ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
    draw(ctx, o, !!m.elite);
    ctx.restore();
  }

  window.drawMonster = drawMonster;

  /*
   * Familier : la version miniature d'un boss (même dessin, en petit, avec des joues roses).
   * (x, y) : ses pieds au sol. o = { facing, t, size (1 = taille de l'enclos), flash, swing, sleep }
   */
  const PET_DRAW = {
    troll: { scale: 0.42, lift: 24 }, dragon: { scale: 0.36, lift: 16 }, sorcier: { scale: 0.46, lift: 18 },
    mimic: { scale: 0.42, lift: 16 }, liche: { scale: 0.46, lift: 18 }, maexxna: { scale: 0.4, lift: 6 },
    ether: { scale: 0.42, lift: 20 }, lilith: { scale: 0.42, lift: 14 }, daedra: { scale: 0.44, lift: 18 },
  };
  // species peut porter un skin : « troll:noel » (Grokk de Noël, gagné au World Boss)
  function drawPet(ctx, x, y, speciesSkin, o = {}) {
    const [species, skin] = String(speciesSkin || '').split(':');
    const P = PET_DRAW[species];
    if (!P) return;
    const size = o.size || 1;
    const sc = P.scale * size;
    ctx.save();
    if (o.sleep) { ctx.translate(x, y); ctx.scale(1, 0.92 + Math.sin((o.t || 0) / 600) * 0.03); ctx.translate(-x, -y); }
    drawMonster(ctx, x, y - P.lift * sc, { kind: species === 'troll' && skin === 'noel' ? 'pere_grokk' : species }, { scale: sc, facing: o.facing || 1, t: o.sleep ? 0 : o.t, seed: o.seed || 0, flash: o.flash, swing: o.swing });
    ctx.restore();
  }
  window.drawPet = drawPet;
  window.PET_DRAW = PET_DRAW;
})();

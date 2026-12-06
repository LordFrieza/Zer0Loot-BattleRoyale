/* Dessin d'un petit personnage (arène + aperçu sur la page perso). */
(function () {
  const RC = {
    commun: '#cfcfd6', peu_commun: '#3ddc5a', rare: '#3b8bff', epique: '#b14dff', legendaire: '#ff9a1f',
  };

  function hueOf(name) {
    let h = 0;
    for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const METAL = '#b8b8c8';

  // Objet secondaire (main arrière), dessiné derrière le corps.
  function drawOffhand(ctx, kind, color) {
    ctx.strokeStyle = '#1a1626';
    ctx.lineWidth = 1.5;
    ctx.fillStyle = color;
    switch (kind) {
      case 'bouclier':
        ctx.beginPath();
        ctx.moveTo(-17, -6);
        ctx.lineTo(-7, -8);
        ctx.lineTo(-7, 6);
        ctx.quadraticCurveTo(-12, 13, -17, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      case 'carquois':
        ctx.save();
        ctx.rotate(0.35);
        roundRect(ctx, -12, -18, 7, 20, 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f2f2f2';
        for (let i = 0; i < 3; i++) ctx.fillRect(-12 + i * 2.3, -22, 1.6, 5);
        ctx.restore();
        break;
      case 'grimoire':
        roundRect(ctx, -19, -4, 9, 11, 1.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f5e9c8';
        ctx.fillRect(-11, -3, 1.5, 9);
        break;
      case 'dague':
        ctx.fillStyle = '#5a3b22';
        ctx.fillRect(-12.5, -1, 3, 5);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-13, -1);
        ctx.lineTo(-9, -1);
        ctx.lineTo(-11, -13);
        ctx.closePath();
        ctx.fill();
        break;
      case 'relique':
        ctx.beginPath();
        ctx.arc(-13, 6, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff6c8';
        ctx.fillRect(-13.6, 3, 1.2, 6);
        ctx.fillRect(-15, 5, 4, 1.2);
        break;
      default:
    }
  }

  // Arme (main avant), dans le repère tourné de la main.
  function drawWeapon(ctx, kind, color) {
    switch (kind) {
      case 'epee':
        ctx.fillStyle = '#6b4a2b';
        ctx.fillRect(-1.5, -3, 3, 7);
        ctx.fillStyle = '#e0c060';
        ctx.fillRect(-5, -4, 10, 2.5);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-2, -4);
        ctx.lineTo(2, -4);
        ctx.lineTo(1, -26);
        ctx.lineTo(0, -29);
        ctx.lineTo(-1, -26);
        ctx.closePath();
        ctx.fill();
        break;
      case 'arc':
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-1, -22);
        ctx.quadraticCurveTo(10, -9, -1, 5);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-1, -22);
        ctx.lineTo(-1, 5);
        ctx.stroke();
        break;
      case 'baton':
        ctx.fillStyle = '#7a5530';
        ctx.fillRect(-1.5, -28, 3, 33);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(0, -31, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        break;
      case 'dagues':
        ctx.fillStyle = '#5a3b22';
        ctx.fillRect(-1.5, -2, 3, 6);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-2, -2);
        ctx.lineTo(2, -2);
        ctx.lineTo(0, -16);
        ctx.closePath();
        ctx.fill();
        break;
      case 'masse':
        ctx.fillStyle = '#6b4a2b';
        ctx.fillRect(-1.5, -18, 3, 22);
        ctx.fillStyle = color;
        roundRect(ctx, -5, -27, 10, 10, 3);
        ctx.fill();
        ctx.fillRect(-7, -23, 14, 2);
        ctx.fillRect(-1, -30, 2, 14);
        break;
      default:
        // petit bâton de vagabond
        ctx.fillStyle = '#8a6a44';
        ctx.fillRect(-1.5, -16, 3, 20);
    }
  }

  // ---------- Apparence ----------

  // Assombrit / éclaircit une couleur hexadécimale (amount entre -1 et 1).
  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount));
    return `rgb(${ch[0]},${ch[1]},${ch[2]})`;
  }

  function cosmetic(id) {
    return id && window.Rules && Rules.COSMETICS[id];
  }

  const INK = '#1a1626';

  // Aura animée sous les pieds.
  // Aurore boréale (chute du Père Grokk) : voiles vert / turquoise / violet qui ondulent derrière le héros, étoiles
  function drawAurora(ctx, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cols = ['rgba(90,255,170,', 'rgba(70,220,255,', 'rgba(190,110,255,'];
    for (let b = 0; b < 3; b++) {
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const x = -24 + i * 4;
        const y = -34 - b * 5 + Math.sin(t / 420 + i * 0.7 + b * 1.9) * 4;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let i = 12; i >= 0; i--) {
        const x = -24 + i * 4;
        ctx.lineTo(x, 14 + Math.sin(t / 500 + i * 0.5 + b) * 3);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -40, 0, 16);
      g.addColorStop(0, cols[b] + '0.0)');
      g.addColorStop(0.35, cols[b] + (0.32 + 0.12 * Math.sin(t / 600 + b)) + ')');
      g.addColorStop(1, cols[b] + '0.0)');
      ctx.fillStyle = g;
      ctx.fill();
    }
    // lueur au sol et étoiles qui scintillent
    const gg = ctx.createRadialGradient(0, 17, 2, 0, 17, 26);
    gg.addColorStop(0, 'rgba(120,255,200,.75)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(0, 17, 26, 8, 0, 0, Math.PI * 2); ctx.fill();
    for (let k = 0; k < 5; k++) {
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t / 220 + k * 1.7);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-20 + k * 10 + Math.sin(k * 3) * 3, -38 + (k % 2) * 6, 1.6, 1.6);
    }
    ctx.restore();
  }

  function drawAura(ctx, id) {
    const c = cosmetic(id);
    if (!c) return;
    const t = performance.now();
    if (id === 'aura_or' || id === 'aura_malvorath' || id === 'aura_immortel' || id === 'aura_ether') { drawLegendAura(ctx, id, c, t); return; }
    if (id === 'aura_aurore') { drawAurora(ctx, t); return; }
    const rainbow = id === 'aura_arcenciel' || id === 'aura_fete';
    const col = (k) => (rainbow ? `hsl(${(t / 8 + k * 70) % 360}, 90%, 62%)` : c.color);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.75 + Math.sin(t / 260) * 0.25;
    const g = ctx.createRadialGradient(0, 17, 2, 0, 17, 26);
    g.addColorStop(0, col(0));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha *= 0.85 * pulse;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 17, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha /= 0.85 * pulse;
    // particules qui montent
    for (let k = 0; k < 6; k++) {
      const ph = ((t / 900) + k / 6) % 1;
      const px = Math.sin(k * 2.1 + t / 400) * 13;
      const py = 16 - ph * 34;
      ctx.globalAlpha = (1 - ph) * 0.9;
      ctx.fillStyle = col(k);
      if (id === 'aura_fete') {
        // confettis multicolores qui tournoient
        ctx.save(); ctx.translate(px, py); ctx.rotate(t / 300 + k);
        ctx.fillStyle = ['#ff7ad9', '#ffd23f', '#29e7ff', '#7cff4f', '#ff6a5a', '#b07cff'][k];
        ctx.fillRect(-2, -1, 4 * (1 - ph) + 1, 2.2);
        ctx.restore();
      } else if (id === 'aura_flocons') {
        // petits flocons à six branches qui tourbillonnent
        ctx.save(); ctx.translate(px, py); ctx.rotate(t / 500 + k);
        ctx.strokeStyle = col(k); ctx.lineWidth = 0.8; const r = 3 * (1 - ph) + 1;
        for (let b = 0; b < 3; b++) { ctx.rotate(Math.PI / 3); ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke(); }
        ctx.restore();
      } else if (id === 'aura_foudre' && k % 2) {
        ctx.fillRect(px, py, 1.5, 6);
        ctx.fillRect(px + 1.5, py + 5, 3, 1.5);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, 2.2 * (1 - ph) + 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Auras légendaires (exploits) : pluie de pièces d'or, runes de Malvorath, aura de l'immortel.
  function drawLegendAura(ctx, id, c, t) {
    ctx.save();
    const pulse = 0.75 + Math.sin(t / 260) * 0.25;
    const g = ctx.createRadialGradient(0, 17, 2, 0, 17, 30);
    g.addColorStop(0, c.color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= 0.8 * pulse;
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 17, 30, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha /= 0.8 * pulse;
    ctx.globalCompositeOperation = 'source-over';
    if (id === 'aura_or') {
      // pièces d'or qui tombent en tournoyant
      for (let k = 0; k < 7; k++) {
        const ph = ((t / 1100) + k / 7) % 1;
        const px = Math.sin(k * 2.7) * 15;
        const py = -34 + ph * 52;
        const w = Math.abs(Math.cos(t / 160 + k)) * 2.6 + 0.4;
        ctx.globalAlpha = Math.min(1, (1 - ph) * 2);
        ctx.fillStyle = '#ffd34a'; ctx.strokeStyle = '#a8740a'; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.ellipse(px, py, w, 2.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (id === 'aura_malvorath') {
      // runes violettes qui tournent autour du personnage
      ctx.shadowColor = '#b98cff'; ctx.shadowBlur = 6;
      ctx.strokeStyle = 'rgba(185, 140, 255, .7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, 17, 20, 6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.font = '700 7px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const runes = ['ᚠ', 'ᚱ', 'ᛟ', 'ᛉ', 'ᚦ'];
      for (let k = 0; k < 5; k++) {
        const a = t / 900 + (k / 5) * Math.PI * 2;
        const rx = Math.cos(a) * 18;
        const ry = -2 + Math.sin(a) * 6 + Math.sin(t / 300 + k) * 2;
        ctx.globalAlpha = 0.55 + Math.sin(a) * 0.45;
        ctx.fillStyle = '#d8c2ff';
        ctx.fillText(runes[k], rx, ry);
      }
      ctx.textBaseline = 'alphabetic';
    } else if (id === 'aura_ether') {
      // brume d'Ether : petits fantômes qui montent en ondulant, voile bleuté au sol
      for (let k = 0; k < 5; k++) {
        const ph = ((t / 1400) + k / 5) % 1;
        const px = Math.sin(k * 2.4 + t / 600) * 15;
        const py = 14 - ph * 46;
        ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.85;
        ctx.fillStyle = '#e8eeff';
        ctx.beginPath(); ctx.arc(px, py, 3.2, Math.PI, 0); ctx.lineTo(px + 3.2, py + 3.5);
        for (let w = 0; w < 3; w++) ctx.lineTo(px + 3.2 - (w + 0.5) * 2.13, py + (w % 2 ? 3.5 : 2.2));
        ctx.lineTo(px - 3.2, py + 3.5); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#2a3050';
        ctx.fillRect(px - 1.6, py - 0.6, 1, 1.2); ctx.fillRect(px + 0.6, py - 0.6, 1, 1.2);
      }
    } else {
      // aura de l'immortel : anneau d'émeraude et étincelles qui montent
      ctx.strokeStyle = `rgba(93, 255, 154, ${0.5 + Math.sin(t / 200) * 0.3})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(0, 17, 17 + Math.sin(t / 300) * 2, 5, 0, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 7; k++) {
        const ph = ((t / 800) + k / 7) % 1;
        const px = Math.sin(k * 2.3 + t / 500) * 14;
        const py = 16 - ph * 40;
        ctx.globalAlpha = (1 - ph);
        ctx.fillStyle = k % 2 ? '#5dff9a' : '#ffe680';
        ctx.beginPath(); ctx.moveTo(px, py - 2.2); ctx.lineTo(px + 1.4, py); ctx.lineTo(px, py + 2.2); ctx.lineTo(px - 1.4, py); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }

  // Cape dans le dos (dessinée derrière le corps).
  function drawCape(ctx, id) {
    const c = cosmetic(id);
    if (!c) return;
    if (id === 'ailes_pyrax' || id === 'ailes_daedra') {
      // ailes de dragon (Pyrax) ou de succube (Daedra, membranes sombres aux nervures de feu) qui battent
      const flap = Math.sin(performance.now() / 220) * 0.2;
      // aile du fond (plus sombre, plus haute) puis aile de devant, déployées vers le haut et l'arrière
      for (const [ang, sc, dark] of [[1.05, 0.85, true], [0.55, 1, false]]) {
        ctx.save();
        ctx.translate(-3, -7);
        ctx.rotate(ang + flap);
        ctx.scale(sc, sc);
        ctx.fillStyle = dark ? shade(c.color, -0.3) : c.color; ctx.strokeStyle = shade(c.color, -0.5); ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(-26, -16); ctx.lineTo(-30, -4);
        ctx.quadraticCurveTo(-24, 2, -26, 8); ctx.quadraticCurveTo(-18, 6, -16, 12); ctx.quadraticCurveTo(-10, 6, -4, 10);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1;
        for (const [x, y] of [[-26, -16], [-26, 8], [-16, 12]]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(x, y); ctx.stroke(); }
        ctx.restore();
      }
      return;
    }
    if (id === 'pattes_maexxna') {
      // quatre pattes d'araignée dans le dos, qui remuent
      const t = performance.now();
      ctx.strokeStyle = c.color; ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const side = k % 2 ? 1 : -1;
        const up = k < 2 ? -1 : 1;
        const wig = Math.sin(t / 180 + k) * 2;
        const bx = side * 3;
        const by = -2 + up * 3;
        const kx = bx + side * 13;
        const ky = by + up * 4 - 10 + wig;
        const ex = kx + side * 8;
        const ey = ky + 16;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(kx, ky); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = c.trim; ctx.beginPath(); ctx.arc(kx, ky, 1.3, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }
    const wave = Math.sin(performance.now() / 300) * 1.5;
    ctx.fillStyle = c.color;
    ctx.strokeStyle = c.trim || shade(c.color, -0.4);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-8, -9);
    ctx.lineTo(6, -9);
    ctx.lineTo(2, 17);
    ctx.quadraticCurveTo(-12, 21 + wave, -24 + wave, 15);
    ctx.quadraticCurveTo(-18, 2, -8, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (id === 'cape_artificier') {
      ctx.save(); ctx.clip();
      // rayures de pétards et bas qui fume
      ctx.fillStyle = c.trim; for (let k = 0; k < 4; k++) ctx.fillRect(-22 + k * 7, -9, 2.4, 30);
      ctx.restore();
      const t = performance.now();
      for (let k = 0; k < 4; k++) { const ph = ((t / 500) + k / 4) % 1; ctx.globalAlpha = 1 - ph; ctx.fillStyle = k % 2 ? '#ffd23f' : '#ff6a1f'; ctx.beginPath(); ctx.arc(-22 + wave + Math.sin(k * 2 + t / 200) * 3, 15 - ph * 14, 1.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    if (id === 'cape_avent') {
      // Cape de l'Avent : bleu nuit brodé d'étoiles dorées et de flocons qui scintillent
      ctx.save(); ctx.clip();
      const t = performance.now();
      const stars = [[-17, -2], [-9, 4], [-20, 9], [-4, -4], [-12, 13], [-2, 9]];
      stars.forEach(([x, y], k) => {
        ctx.globalAlpha = 0.55 + Math.sin(t / 260 + k * 1.9) * 0.45;
        if (k % 2) {
          ctx.strokeStyle = '#dff1ff'; ctx.lineWidth = 0.8;
          for (let a = 0; a < 3; a++) { const r = a * Math.PI / 3; ctx.beginPath(); ctx.moveTo(x - Math.cos(r) * 2, y - Math.sin(r) * 2); ctx.lineTo(x + Math.cos(r) * 2, y + Math.sin(r) * 2); ctx.stroke(); }
        } else {
          ctx.fillStyle = c.trim; ctx.beginPath();
          for (let p = 0; p < 10; p++) { const r = p % 2 ? 0.9 : 2.2; const a = -Math.PI / 2 + p * Math.PI / 5; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
          ctx.closePath(); ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    if (id === 'manteau_abysses' || id === 'cape_conquerant') {
      ctx.save();
      ctx.clip();
      if (id === 'manteau_abysses') {
        // étoiles des profondeurs qui scintillent
        const t = performance.now();
        for (let k = 0; k < 7; k++) { ctx.globalAlpha = 0.4 + Math.sin(t / 300 + k * 1.7) * 0.4; ctx.fillStyle = c.trim; ctx.fillRect(-18 + ((k * 7) % 20), -4 + ((k * 11) % 20), 1.3, 1.3); }
      } else {
        // emblème doré du conquérant
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-5, 4); ctx.lineTo(-8, 9); ctx.lineTo(-11, 4); ctx.closePath(); ctx.fill();
        ctx.fillRect(-20, 13, 18, 1.5);
      }
      ctx.restore();
    }
  }

  // Col de la cape, par-dessus le corps.
  function drawCapeCollar(ctx, id) {
    const c = cosmetic(id);
    if (!c || id === 'ailes_pyrax' || id === 'ailes_daedra' || id === 'pattes_maexxna') return;
    ctx.fillStyle = c.color;
    roundRect(ctx, -10, -9, 20, 4, 2);
    ctx.fill();
    ctx.fillStyle = c.trim || '#ffd23f';
    ctx.beginPath(); ctx.arc(6, -7, 1.8, 0, Math.PI * 2); ctx.fill();
  }

  function drawShoes(ctx, id) {
    const c = cosmetic(id);
    if (!c) return;
    ctx.fillStyle = c.color;
    roundRect(ctx, -9, 15, 9, 4.5, 2); ctx.fill();
    roundRect(ctx, 0.5, 15, 9.5, 4.5, 2); ctx.fill();
    if (c.trim) {
      ctx.fillStyle = c.trim;
      ctx.fillRect(-9, 17.5, 9, 1.4);
      ctx.fillRect(0.5, 17.5, 9.5, 1.4);
    }
    if (id === 'bottes_pecheur') {
      // Bottes de pluie montantes, semelle crantée
      ctx.fillStyle = c.color;
      roundRect(ctx, -8.5, 13.5, 8, 6, 2); ctx.fill();
      roundRect(ctx, 0.5, 13.5, 8.5, 6, 2); ctx.fill();
      ctx.fillStyle = shade(c.color, 0.35); ctx.fillRect(-8.5, 13.5, 8, 1.4); ctx.fillRect(0.5, 13.5, 8.5, 1.4);
      ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-6.8, 15.2, 1.2, 2.8); ctx.fillRect(2.2, 15.2, 1.2, 2.8);
    }
    if (id === 'patins_glace') {
      // bottines blanches à lacets et lames qui brillent
      ctx.fillStyle = c.color;
      roundRect(ctx, -8.5, 12.5, 8, 6.5, 2); ctx.fill(); roundRect(ctx, 0.5, 12.5, 8.5, 6.5, 2); ctx.fill();
      ctx.strokeStyle = '#9aa0b0'; ctx.lineWidth = 0.6;
      for (const x of [-6, 3]) for (let y = 13.5; y < 17; y += 1.5) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3, y); ctx.stroke(); }
      ctx.save(); ctx.shadowColor = c.trim; ctx.shadowBlur = 4; ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-9.5, 20.6); ctx.lineTo(0, 20.6); ctx.moveTo(-0.2, 20.6); ctx.lineTo(10.5, 20.6); ctx.stroke(); ctx.restore();
    }
    if (id === 'chaussons_palais') {
      // pompons dorés
      ctx.fillStyle = c.trim;
      ctx.beginPath(); ctx.arc(-3, 14.6, 1.8, 0, Math.PI * 2); ctx.arc(7, 14.6, 1.8, 0, Math.PI * 2); ctx.fill();
    }
    if (id === 'flammes') {
      const f = Math.sin(performance.now() / 90) * 1.5;
      ctx.fillStyle = '#ffd23f';
      for (const fx of [-6, 4]) {
        ctx.beginPath();
        ctx.moveTo(fx - 2, 15);
        ctx.lineTo(fx, 10 + f);
        ctx.lineTo(fx + 2, 15);
        ctx.fill();
      }
    }
  }

  // Yeux, sourcils et bouche (le personnage regarde vers la droite).
  function drawFace(ctx, app) {
    const E1 = 3.2;
    const E2 = 7.6;
    const EY = -16.8;
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    switch (app.eyes) {
      case 'aucun': // yeux invisibles
        break;
      case 'ronds':
        for (const ex of [E1, E2]) {
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(ex, EY, 2.3, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = INK;
          ctx.beginPath(); ctx.arc(ex + 0.7, EY + 0.2, 1.2, 0, Math.PI * 2); ctx.fill();
        }
        break;
      case 'malicieux':
        // yeux mi-clos avec une paupière en biais
        for (const ex of [E1, E2]) {
          ctx.beginPath(); ctx.arc(ex, EY + 0.3, 1.4, 0, Math.PI); ctx.fill();
          ctx.beginPath(); ctx.moveTo(ex - 1.8, EY - 0.2); ctx.lineTo(ex + 1.8, EY + 0.4); ctx.stroke();
        }
        break;
      case 'endormis':
        for (const ex of [E1, E2]) { ctx.beginPath(); ctx.arc(ex, EY - 0.5, 1.5, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
        break;
      case 'colere':
        for (const [ex, d] of [[E1, 1], [E2, -1]]) {
          ctx.beginPath(); ctx.moveTo(ex - 1.5, EY - 0.8 * d); ctx.lineTo(ex + 1.5, EY + 0.8 * d); ctx.lineTo(ex, EY + 1.6); ctx.closePath(); ctx.fill();
        }
        break;
      case 'etoiles':
        ctx.fillStyle = '#ffd23f';
        for (const ex of [E1, E2]) {
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const r = k % 2 ? 1 : 2.6;
            const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
            ctx.lineTo(ex + Math.cos(a) * r, EY + Math.sin(a) * r);
          }
          ctx.closePath(); ctx.fill();
        }
        break;
      case 'croix':
        for (const ex of [E1, E2]) {
          ctx.beginPath(); ctx.moveTo(ex - 1.3, EY - 1.3); ctx.lineTo(ex + 1.3, EY + 1.3);
          ctx.moveTo(ex + 1.3, EY - 1.3); ctx.lineTo(ex - 1.3, EY + 1.3); ctx.stroke();
        }
        break;
      default: // points
        ctx.fillRect(2, -18, 2.5, 3.5);
        ctx.fillRect(6, -18, 2.5, 3.5);
    }

    // sourcils
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    const BY = -20.8;
    switch (app.brows) {
      case 'droits':
        ctx.fillRect(1.8, BY, 3, 1); ctx.fillRect(6.2, BY, 3, 1);
        break;
      case 'fronces':
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(1.6, BY - 0.8); ctx.lineTo(4.8, BY + 0.6); ctx.moveTo(9.4, BY - 0.8); ctx.lineTo(6.2, BY + 0.6); ctx.stroke();
        break;
      case 'inquiets':
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(1.6, BY + 0.6); ctx.lineTo(4.8, BY - 0.8); ctx.moveTo(9.4, BY + 0.6); ctx.lineTo(6.2, BY - 0.8); ctx.stroke();
        break;
      case 'epais':
        ctx.fillRect(1.4, BY - 0.6, 3.8, 2); ctx.fillRect(5.8, BY - 0.6, 3.8, 2);
        break;
      default:
    }

    // bouche
    const MX = 5.6;
    const MY = -11.6;
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = INK;
    switch (app.mouth) {
      case 'sourire':
        ctx.beginPath(); ctx.arc(MX, MY - 1.2, 2.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
        break;
      case 'grand':
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(MX, MY - 0.8, 2.6, 0, Math.PI); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff7a8a';
        ctx.beginPath(); ctx.arc(MX, MY + 0.9, 1.2, 0, Math.PI); ctx.fill();
        break;
      case 'neutre':
        ctx.beginPath(); ctx.moveTo(MX - 1.8, MY); ctx.lineTo(MX + 1.8, MY); ctx.stroke();
        break;
      case 'surprise':
        ctx.beginPath(); ctx.arc(MX, MY, 1.4, 0, Math.PI * 2); ctx.stroke();
        break;
      case 'grimace':
        ctx.fillStyle = '#fff';
        ctx.fillRect(MX - 2.4, MY - 1, 4.8, 2.4);
        ctx.strokeRect(MX - 2.4, MY - 1, 4.8, 2.4);
        ctx.beginPath(); ctx.moveTo(MX, MY - 1); ctx.lineTo(MX, MY + 1.4); ctx.stroke();
        break;
      case 'langue':
        ctx.beginPath(); ctx.arc(MX, MY - 1.2, 2.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
        ctx.fillStyle = '#ff7a8a';
        ctx.beginPath(); ctx.arc(MX + 0.6, MY + 1.3, 1.3, 0, Math.PI); ctx.fill();
        break;
      case 'crocs':
        ctx.beginPath(); ctx.moveTo(MX - 2.4, MY); ctx.lineTo(MX + 2.4, MY); ctx.stroke();
        ctx.fillStyle = '#fff';
        for (const fx of [MX - 1.4, MX + 1.4]) { ctx.beginPath(); ctx.moveTo(fx - 0.8, MY); ctx.lineTo(fx + 0.8, MY); ctx.lineTo(fx, MY + 2); ctx.fill(); }
        break;
      default:
    }
  }

  // Accessoires de visage (lunettes, monocle…).
  function drawFaceItem(ctx, id) {
    const c = cosmetic(id);
    if (!c) return;
    ctx.fillStyle = c.color;
    ctx.strokeStyle = c.color;
    switch (id) {
      case 'lunettes':
        roundRect(ctx, 0.6, -19, 4.4, 3.6, 1.2); ctx.fill();
        roundRect(ctx, 5.6, -19, 4.4, 3.6, 1.2); ctx.fill();
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-8, -17.5); ctx.lineTo(0.6, -17.5); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.4)';
        ctx.fillRect(1.4, -18.4, 1.2, 1); ctx.fillRect(6.4, -18.4, 1.2, 1);
        break;
      case 'visiere_laser': {
        // visière rouge qui balaie
        ctx.save();
        ctx.fillStyle = '#1a1a24'; roundRect(ctx, -1, -20.2, 12.5, 6, 2.5); ctx.fill();
        ctx.shadowColor = c.color; ctx.shadowBlur = 7;
        ctx.fillStyle = c.color; roundRect(ctx, 0, -19, 10.5, 3.6, 1.6); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillRect(0.5 + ((performance.now() / 120) % 9), -18.6, 1.4, 2.8);
        ctx.restore();
        break;
      }
      case 'masque_runique': {
        // demi-masque violet, runes qui luisent
        ctx.save();
        ctx.fillStyle = c.color; ctx.beginPath(); ctx.moveTo(-1, -21); ctx.lineTo(11, -21); ctx.lineTo(11, -14); ctx.quadraticCurveTo(5, -11.5, -1, -14); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#1a0a2a'; ctx.beginPath(); ctx.ellipse(2.8, -17, 1.6, 1.2, 0, 0, Math.PI * 2); ctx.ellipse(7.8, -17, 1.6, 1.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.shadowColor = c.trim; ctx.shadowBlur = 5 + Math.sin(performance.now() / 250) * 3; ctx.strokeStyle = c.trim; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(5.3, -20.5); ctx.lineTo(5.3, -18.5); ctx.moveTo(4.3, -19.5); ctx.lineTo(6.3, -19.5); ctx.moveTo(0.5, -14.6); ctx.lineTo(2, -15.6); ctx.moveTo(10, -14.6); ctx.lineTo(8.6, -15.6); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'monocle':
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(7.6, -16.8, 2.8, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(7.6, -14); ctx.quadraticCurveTo(6, -8, 2, -6); ctx.stroke();
        break;
      case 'bandeau':
        ctx.beginPath(); ctx.ellipse(7.6, -16.8, 2.6, 2.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-9, -21); ctx.lineTo(9.6, -17.5); ctx.stroke();
        break;
      case 'moustache':
        ctx.beginPath();
        ctx.moveTo(5.6, -14.6);
        ctx.quadraticCurveTo(1.5, -16.5, -0.5, -12);
        ctx.quadraticCurveTo(2.8, -12.4, 5.6, -12.8);
        ctx.quadraticCurveTo(8.4, -12.4, 11.2, -12);
        ctx.quadraticCurveTo(9.6, -16.5, 5.6, -14.6);
        ctx.fill();
        break;
      case 'masque_abysses': {
        // masque des profondeurs : demi-masque sombre aux yeux bleus luisants
        ctx.beginPath();
        ctx.moveTo(-9.8, -22); ctx.lineTo(10.2, -22); ctx.lineTo(10, -13); ctx.quadraticCurveTo(5, -10, 0, -13.5); ctx.quadraticCurveTo(-6, -11, -9.8, -14);
        ctx.closePath(); ctx.fill();
        ctx.save();
        ctx.shadowColor = '#5ad8ff'; ctx.shadowBlur = 6;
        ctx.fillStyle = '#7fe8ff';
        ctx.beginPath(); ctx.ellipse(3.2, -17.2, 1.6, 1.1, 0, 0, Math.PI * 2); ctx.ellipse(7.8, -17.2, 1.6, 1.1, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        break;
      }
      case 'sourire_lilith': {
        // le grand sourire du chat de Lilith, et ses yeux dorés qui brillent
        ctx.save();
        ctx.shadowColor = c.trim; ctx.shadowBlur = 5;
        ctx.fillStyle = '#ffd34a';
        ctx.beginPath(); ctx.ellipse(3, -17.4, 1.8, 1.3, 0, 0, Math.PI * 2); ctx.ellipse(8, -17.4, 1.8, 1.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1a0a10';
        ctx.fillRect(2.7, -18.5, 0.6, 2.2); ctx.fillRect(7.7, -18.5, 0.6, 2.2);
        ctx.restore();
        ctx.fillStyle = '#2a0a18';
        ctx.beginPath(); ctx.moveTo(-2, -13.5); ctx.quadraticCurveTo(5.5, -7, 12, -13.5); ctx.quadraticCurveTo(5.5, -10.5, -2, -13.5); ctx.fill();
        ctx.fillStyle = c.color;
        for (let k = 0; k < 6; k++) { const tx = -0.5 + k * 2.1; ctx.beginPath(); ctx.moveTo(tx, -13 + Math.abs(k - 2.5) * -0.2); ctx.lineTo(tx + 1, -11.4 + Math.abs(k - 2.5) * 0.25); ctx.lineTo(tx + 2, -13 + Math.abs(k - 2.5) * -0.2); ctx.closePath(); ctx.fill(); }
        break;
      }
      case 'lunettes_flambeur': {
        // lunettes dorées en forme de pièces, avec un éclat qui passe
        ctx.save();
        ctx.shadowColor = '#ffd34a'; ctx.shadowBlur = 4;
        ctx.beginPath(); ctx.arc(2.8, -17.4, 2.6, 0, Math.PI * 2); ctx.arc(7.9, -17.4, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = '#5a3a08';
        ctx.beginPath(); ctx.arc(2.8, -17.4, 1.6, 0, Math.PI * 2); ctx.arc(7.9, -17.4, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-8, -17.5); ctx.lineTo(0.3, -17.5); ctx.stroke();
        const sh = (performance.now() / 700) % 1;
        ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - sh)})`; ctx.fillRect(1.6 + sh * 6, -18.6, 1.1, 1.1);
        break;
      }
      case 'masque':
        ctx.beginPath();
        ctx.moveTo(-9.6, -14.5);
        ctx.lineTo(10, -14.5);
        ctx.quadraticCurveTo(9.5, -8, 0, -6.2);
        ctx.quadraticCurveTo(-8, -7.5, -9.6, -14.5);
        ctx.fill();
        break;
      default:
    }
  }

  /*
   * Casque : un dôme posé sur le haut du crâne, qui s'arrête au-dessus des sourcils
   * (les yeux et sourcils choisis dans l'apparence restent visibles).
   */
  function drawHelmet(ctx, color) {
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-11, -22.6);
    ctx.quadraticCurveTo(-11, -32.5, 0, -32.5);
    ctx.quadraticCurveTo(11, -32.5, 11, -22.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // bandeau du bord
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.fillRect(-11.4, -24.4, 22.8, 2);
    // reflet / crête
    ctx.fillStyle = 'rgba(255,255,255,.4)';
    ctx.fillRect(-1, -31.5, 2, 7);
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.ellipse(-5, -28.5, 2.2, 3.2, -0.5, 0, Math.PI * 2); ctx.fill();
  }

  // Chapeaux (remplacent l'affichage du casque).
  /*
   * Coupes de cheveux : une calotte qui épouse le crâne (le visage regarde vers la droite : les cheveux descendent
   * derrière, la frange reste au-dessus des yeux), puis la forme propre à la coupe.
   */
  function hairCap(ctx, col, fringe = -20.6) {
    ctx.fillStyle = col;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(10.6, fringe + 1);
    ctx.quadraticCurveTo(11.6, -28.4, 1, -28.8);
    ctx.quadraticCurveTo(-11.2, -29, -11.3, -18);
    ctx.quadraticCurveTo(-11.5, -11, -8.4, -9);
    ctx.quadraticCurveTo(-7, -14, -5.4, -19);
    ctx.quadraticCurveTo(0, fringe - 1.6, 4, fringe - 0.4);
    ctx.quadraticCurveTo(8, fringe, 10.6, fringe + 1);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  function hairShine(ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(-1, -18, 8.5, -2.4, -1.6); ctx.stroke();
  }
  function drawHair(ctx, id, c) {
    const dark = shade(c.color, -0.35);
    switch (id) {
      case 'cheveux_crete': {
        hairCap(ctx, dark, -21.5); // côtés rasés
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-8, -26.5);
        [[-9, -38], [-4, -28.5], [-3, -41], [1, -29], [3, -42], [5, -28.6], [9, -38], [9.5, -27]].forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.quadraticCurveTo(0, -30.5, -8, -26.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        break;
      }
      case 'cheveux_afro': {
        ctx.fillStyle = c.color;
        [[-11, -13, 5.5], [-12.5, -20, 6.5], [-8, -27.5, 7.5], [1, -30.5, 8], [8.5, -27, 6.5], [11, -21.5, 3.5]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); });
        ctx.fillStyle = shade(c.color, 0.25);
        // reflets des boucles : seulement sur la chevelure (jamais sur le visage)
        for (const [x, y] of [[-13, -22], [-11, -28], [-6, -33], [1, -36], [7, -33], [-14, -15], [10, -29], [-3, -35]]) { ctx.beginPath(); ctx.arc(x, y, 1, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'cheveux_bol':
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(11.4, -19.6); ctx.quadraticCurveTo(11.8, -30, 0, -30); ctx.quadraticCurveTo(-12.2, -30, -12, -17);
        ctx.lineTo(-11.4, -12.5); ctx.lineTo(-5, -12.5); ctx.lineTo(-5, -19.6); ctx.closePath(); ctx.fill(); ctx.stroke();
        hairShine(ctx);
        break;
      case 'cheveux_couettes':
        for (const [x, y, r] of [[-15, -12, 0.35], [13, -15, -0.4]]) {
          ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.ellipse(x, y, 3.8, 7.5, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = c.trim; ctx.beginPath(); ctx.arc(x * 0.82, y - 6, 2.2, 0, Math.PI * 2); ctx.fill();
        }
        hairCap(ctx, c.color);
        hairShine(ctx);
        break;
      case 'cheveux_queue':
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-9, -25); ctx.quadraticCurveTo(-22, -22, -18, -4); ctx.quadraticCurveTo(-16, -12, -11, -18); ctx.closePath(); ctx.fill(); ctx.stroke();
        hairCap(ctx, c.color);
        ctx.fillStyle = '#ffd23f'; ctx.fillRect(-13, -24, 4, 3);
        hairShine(ctx);
        break;
      case 'cheveux_emo':
        hairCap(ctx, c.color);
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(-2, -27); ctx.quadraticCurveTo(10, -28, 12, -21); ctx.quadraticCurveTo(11, -16, 9.5, -13.5); ctx.quadraticCurveTo(8, -18.5, 1, -21); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(1, -26); ctx.quadraticCurveTo(8, -25, 10, -17); ctx.stroke();
        break;
      case 'cheveux_banane':
        hairCap(ctx, c.color);
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.ellipse(4, -30, 10, 5.5, -0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.ellipse(4, -30.5, 6.5, 2.6, -0.25, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
        break;
      case 'cheveux_dreads':
        ctx.strokeStyle = c.color; ctx.lineWidth = 3; ctx.lineCap = 'round';
        for (const [x0, x1, y1] of [[-10, -13, -4], [-7, -9, -3], [-11, -16, -8], [-3, -2, -6], [8, 11, -10]]) { ctx.beginPath(); ctx.moveTo(x0, -20); ctx.quadraticCurveTo(x0 - 2, (y1 - 20) / 2, x1, y1); ctx.stroke(); }
        ctx.fillStyle = c.trim;
        for (const [x, y] of [[-12.5, -7], [-9, -6], [-15, -10]]) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill(); }
        hairCap(ctx, c.color);
        break;
      case 'cheveux_chignon':
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(-4, -31, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        hairCap(ctx, c.color);
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-11, -35); ctx.lineTo(3, -28); ctx.stroke();
        hairShine(ctx);
        break;
      case 'cheveux_herisses': {
        ctx.fillStyle = c.color; ctx.strokeStyle = INK; ctx.lineWidth = 1.1;
        ctx.beginPath();
        const spikes = [[11, -20], [15, -27], [8, -27], [9, -37], [2, -29], [-2, -41], [-5, -29], [-12, -36], [-10, -25], [-17, -24], [-11, -18], [-14, -11], [-8, -10]];
        ctx.moveTo(10.6, -19.5);
        spikes.forEach(([x, y]) => ctx.lineTo(x, y));
        ctx.quadraticCurveTo(-6, -16, -4, -20); ctx.quadraticCurveTo(3, -22, 10.6, -19.5);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        break;
      }
      default:
        hairCap(ctx, c.color);
    }
  }

  function drawHat(ctx, id) {
    const c = cosmetic(id);
    if (!c) return;
    if (c.hair) { ctx.save(); drawHair(ctx, id, c); ctx.restore(); return; }
    ctx.fillStyle = c.color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    switch (id) {
      case 'sorcier':
        ctx.beginPath(); ctx.ellipse(0, -24, 14, 3.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-8, -24.5); ctx.quadraticCurveTo(-2, -38, 6, -46); ctx.quadraticCurveTo(4, -36, 8, -24.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffd23f';
        ctx.fillRect(-7.5, -27.5, 15.5, 2.5);
        break;
      case 'chapeau_pecheur': {
        // Bob du pêcheur : bord tombant, ruban et une mouche de pêche piquée dessus
        ctx.beginPath(); ctx.moveTo(-15, -20); ctx.quadraticCurveTo(0, -25, 15, -20); ctx.quadraticCurveTo(0, -18, -15, -20); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-10, -21.5); ctx.quadraticCurveTo(-10, -33, 0, -33); ctx.quadraticCurveTo(10, -33, 10, -21.5); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.trim; ctx.fillRect(-10, -25, 20, 2.6);
        ctx.fillStyle = '#e8343a'; ctx.beginPath(); ctx.arc(6, -27.5, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffd34a'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(6, -27.5); ctx.quadraticCurveTo(9, -29, 8, -31); ctx.stroke();
        break;
      }
      case 'pirate':
        ctx.beginPath(); ctx.moveTo(-15, -22); ctx.quadraticCurveTo(0, -38, 15, -22); ctx.quadraticCurveTo(0, -27, -15, -22); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffd23f';
        ctx.beginPath(); ctx.moveTo(-13, -23); ctx.quadraticCurveTo(0, -28, 13, -23); ctx.lineTo(13, -22); ctx.quadraticCurveTo(0, -26.5, -13, -22); ctx.fill();
        ctx.fillStyle = '#f2f2f2';
        ctx.beginPath(); ctx.arc(0, -30, 2.4, 0, Math.PI * 2); ctx.fill();
        break;
      case 'haut_de_forme':
        ctx.fillRect(-12, -25, 24, 3); ctx.strokeRect(-12, -25, 24, 3);
        ctx.fillRect(-8, -40, 16, 15.5); ctx.strokeRect(-8, -40, 16, 15.5);
        ctx.fillStyle = '#c8323c';
        ctx.fillRect(-8, -29, 16, 3);
        break;
      case 'viking':
        drawHelmet(ctx, c.color);
        ctx.fillStyle = c.color;
        ctx.fillStyle = '#f5ead0';
        for (const d of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(9 * d, -22); ctx.quadraticCurveTo(17 * d, -26, 15 * d, -35); ctx.quadraticCurveTo(13 * d, -27, 6 * d, -25); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        break;
      case 'couronne':
        ctx.shadowColor = '#ffd23f';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        ctx.moveTo(-8.5, -24); ctx.lineTo(-9, -33); ctx.lineTo(-4.5, -28); ctx.lineTo(0, -35); ctx.lineTo(4.5, -28); ctx.lineTo(9, -33); ctx.lineTo(8.5, -24);
        ctx.closePath(); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.stroke();
        ctx.fillStyle = '#e8434f';
        ctx.beginPath(); ctx.arc(0, -27, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3b8bff';
        ctx.beginPath(); ctx.arc(-5, -26.5, 1.2, 0, Math.PI * 2); ctx.arc(5, -26.5, 1.2, 0, Math.PI * 2); ctx.fill();
        break;
      case 'aureole': {
        const bob = Math.sin(performance.now() / 400) * 1.2;
        ctx.save();
        ctx.strokeStyle = c.color;
        ctx.shadowColor = '#fff6b0';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(0, -33 + bob, 8, 2.6, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        break;
      }
      case 'couronne_os':
        ctx.fillStyle = c.color;
        ctx.lineWidth = 0.6;
        for (const x of [-7, -2.5, 2.5, 7]) {
          ctx.beginPath(); ctx.moveTo(x - 2, -25); ctx.lineTo(x, -33 - (Math.abs(x) < 3 ? 2 : 0)); ctx.lineTo(x + 2, -25); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillRect(-9.5, -26, 19, 3.2); ctx.strokeRect(-9.5, -26, 19, 3.2);
        ctx.fillStyle = '#e8434f';
        ctx.beginPath(); ctx.arc(0, -24.5, 1.2, 0, Math.PI * 2); ctx.fill();
        break;
      case 'casque_grokk':
        // casque de troll : dôme de bronze, défenses d'ivoire et clous
        drawHelmet(ctx, c.color);
        ctx.fillStyle = c.trim; ctx.strokeStyle = INK; ctx.lineWidth = 1;
        for (const d of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(8 * d, -24); ctx.quadraticCurveTo(18 * d, -24, 17 * d, -36); ctx.quadraticCurveTo(13 * d, -29, 6 * d, -27); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#c9b48a';
        for (const x of [-5, 0, 5]) { ctx.beginPath(); ctx.arc(x, -28.5 + Math.abs(x) * 0.2, 1.1, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#c4122f'; ctx.beginPath(); ctx.arc(0, -24.5, 1.4, 0, Math.PI * 2); ctx.fill();
        break;
      case 'couronne_givre': {
        // couronne de glace : pics de cristal luisants et flocon
        ctx.save();
        ctx.shadowColor = c.trim; ctx.shadowBlur = 8;
        ctx.fillStyle = c.color; ctx.strokeStyle = c.trim; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-9, -24);
        for (const [x, h] of [[-7, 31], [-4.5, 27], [-2, 35], [0, 28], [2, 37], [4.5, 27], [7, 32]]) ctx.lineTo(x, -h);
        ctx.lineTo(9, -24); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(-6, -27, 1.2, 3); ctx.fillRect(1.4, -31, 1.2, 4);
        const tw = (performance.now() / 500) % (Math.PI * 2);
        ctx.strokeStyle = `rgba(255,255,255,${0.5 + Math.sin(tw) * 0.5})`; ctx.lineWidth = 0.8;
        for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; ctx.beginPath(); ctx.moveTo(11 + Math.cos(a) * 2.5, -33 + Math.sin(a) * 2.5); ctx.lineTo(11 - Math.cos(a) * 2.5, -33 - Math.sin(a) * 2.5); ctx.stroke(); }
        break;
      }
      case 'aureole_celeste': {
        // double auréole qui tourne, avec des étoiles
        const t = performance.now();
        const bob = Math.sin(t / 400) * 1.2;
        ctx.save();
        ctx.shadowColor = '#fff6b0'; ctx.shadowBlur = 12;
        ctx.strokeStyle = c.color; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(0, -34 + bob, 9, 2.8, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(0, -38 + bob, 6, 1.8, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fffbe0';
        for (let k = 0; k < 4; k++) { const a = t / 700 + (k / 4) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * 11, -34 + bob + Math.sin(a) * 3.4, 1, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        break;
      }
      case 'bonnet_noel':
      case 'bonnet_pere_grokk':
      case 'bonnet_lutin': {
        // bonnet de Noël (pointe qui retombe) ou de lutin (pointe dressée, grelot) ; celui du Père Grokk a un liseré d'or
        const elf = id === 'bonnet_lutin';
        const sway = Math.sin(performance.now() / 500) * 1.5;
        ctx.beginPath(); ctx.moveTo(-11, -22);
        if (elf) { ctx.quadraticCurveTo(-4, -31, 5 + sway, -40); ctx.quadraticCurveTo(6, -31, 11, -22); }
        else { ctx.quadraticCurveTo(-6, -38, 6, -37); ctx.quadraticCurveTo(14 + sway, -35, 15 + sway, -27); ctx.quadraticCurveTo(10, -32, 11, -22); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.trim;
        roundRect(ctx, -12.5, -25, 25, 5, 2.4); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(elf ? 5 + sway : 15 + sway, elf ? -40 : -26, elf ? 2 : 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (id === 'bonnet_pere_grokk') { ctx.save(); ctx.shadowColor = '#ffd34a'; ctx.shadowBlur = 8; ctx.fillStyle = '#ffd34a'; ctx.fillRect(-11, -23.4, 22, 1.4); ctx.restore(); }
        break;
      }
      case 'casque_pique': {
        // casque rond à pointes (comme la boule)
        drawHelmet(ctx, c.color);
        ctx.fillStyle = c.trim; ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
        for (const a of [-1.2, -0.6, 0, 0.6, 1.2]) { ctx.save(); ctx.translate(0, -17); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(-2, -9); ctx.lineTo(0, -16); ctx.lineTo(2, -9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
        break;
      }
      case 'toque_chef': {
        // toque de chef bien gonflée
        ctx.fillStyle = c.color;
        roundRect(ctx, -8, -28, 16, 7, 1.5); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(-5, -31, 5, 0, Math.PI * 2); ctx.arc(0, -34, 6, 0, Math.PI * 2); ctx.arc(5, -31, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.color; ctx.fillRect(-7.3, -30, 14.6, 6);
        ctx.strokeStyle = c.trim; ctx.lineWidth = 0.8; for (const x of [-4, 0, 4]) { ctx.beginPath(); ctx.moveTo(x, -27.5); ctx.lineTo(x, -22); ctx.stroke(); }
        break;
      }
      case 'chapeau_cowboy': {
        // chapeau de shérif : bord large, étoile dorée
        ctx.beginPath(); ctx.ellipse(0, -22.5, 16, 3.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-9, -23); ctx.quadraticCurveTo(-10, -35, -3, -34); ctx.lineTo(0, -31); ctx.lineTo(3, -34); ctx.quadraticCurveTo(10, -35, 9, -23); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#3a2210'; ctx.fillRect(-9, -26.5, 18, 2.6);
        ctx.fillStyle = c.trim; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * Math.PI * 2; const r = k % 2 ? 1.1 : 2.6; ctx.lineTo(Math.cos(a) * r, -29 + Math.sin(a) * r); } ctx.closePath(); ctx.fill();
        break;
      }
      case 'chapeau_explorateur': {
        // chapeau d'aventurier : large bord, calotte creusée, bandeau sombre et une petite boussole dorée
        ctx.beginPath(); ctx.ellipse(0, -22.5, 15.5, 3.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-9, -23); ctx.quadraticCurveTo(-10, -33, -4, -34); ctx.quadraticCurveTo(0, -31.5, 4, -34); ctx.quadraticCurveTo(10, -33, 9, -23); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.trim; ctx.fillRect(-9, -26.6, 18, 3);
        ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(5, -25.1, 2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#7a4a10'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(5, -26.6); ctx.lineTo(5, -23.6); ctx.stroke();
        break;
      }
      case 'chapeau_fete': {
        // chapeau pointu de fête à rayures, pompon doré
        ctx.save();
        ctx.beginPath(); ctx.moveTo(-8, -23); ctx.lineTo(1, -44); ctx.lineTo(9, -23); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.clip();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 2.4;
        for (let y = -40; y < -20; y += 6) { ctx.beginPath(); ctx.moveTo(-10, y + 4); ctx.lineTo(12, y - 3); ctx.stroke(); }
        ctx.restore();
        ctx.fillStyle = c.trim; ctx.beginPath(); ctx.arc(1, -45, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#29e7ff'; for (const [x, y] of [[-12, -38], [13, -40], [-14, -28]]) ctx.fillRect(x + Math.sin(performance.now() / 300 + x) * 1.5, y, 2, 2); // confettis
        break;
      }
      case 'bois_renne':
      case 'bois_dores': {
        // bois de renne en serre-tête ; les dorés brillent
        ctx.save();
        if (id === 'bois_dores') { ctx.shadowColor = c.trim; ctx.shadowBlur = 8; }
        ctx.strokeStyle = c.color; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        for (const d of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(6 * d, -23); ctx.quadraticCurveTo(9 * d, -31, 13 * d, -38); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(8.5 * d, -29); ctx.lineTo(14 * d, -31); ctx.moveTo(10.5 * d, -33); ctx.lineTo(8 * d, -38); ctx.moveTo(12 * d, -36); ctx.lineTo(16 * d, -37); ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(0, -16, 11, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
        if (id === 'bois_renne') { ctx.fillStyle = c.trim; ctx.beginPath(); ctx.arc(-6, -24, 1.4, 0, Math.PI * 2); ctx.arc(6, -24, 1.4, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'chat':
        for (const d of [-1, 1]) {
          ctx.fillStyle = c.color;
          ctx.beginPath(); ctx.moveTo(4 * d, -24); ctx.lineTo(9 * d, -33); ctx.lineTo(10 * d, -21); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#ffd0e0';
          ctx.beginPath(); ctx.moveTo(6 * d, -24); ctx.lineTo(8.8 * d, -29.5); ctx.lineTo(9.2 * d, -23); ctx.closePath(); ctx.fill();
        }
        break;
      default:
    }
  }


  // ---------- Skins d'équipement (V2) ----------

  // Skin porté dans un emplacement, ou null (un skin de classe ne s'affiche que pour cette classe).
  function skinOf(app, slot, cls) {
    const c = cosmetic(app[slot]);
    if (!c || c.slot !== slot) return null;
    if (c.cls && c.cls !== cls) return null;
    return c;
  }

  function flicker(speed = 90, amp = 1.5) {
    return Math.sin(performance.now() / speed) * amp;
  }

  // Plastron
  function drawChestSkin(ctx, id, c) {
    ctx.fillStyle = c.color;
    roundRect(ctx, -10, -8, 20, 18, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.save();
    roundRect(ctx, -10, -8, 20, 18, 6);
    ctx.clip();
    switch (id) {
      case 'plastron_dore':
        ctx.fillStyle = c.trim;
        ctx.fillRect(-10, -1, 20, 1.2);
        ctx.fillRect(-10, 4, 20, 1.2);
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(3, -3); ctx.lineTo(0, 0); ctx.lineTo(-3, -3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.fillRect(-7, -7, 3, 14);
        break;
      case 'robe_etoilee':
        ctx.fillStyle = c.trim;
        for (const [sx, sy, r] of [[-5, -3, 1.3], [4, -5, 1], [2, 3, 1.4], [-3, 6, 0.9], [6, 5, 0.8]]) {
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const rr = k % 2 ? r * 0.4 : r * 1.6;
            const a = (k / 8) * Math.PI * 2;
            ctx.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr);
          }
          ctx.closePath(); ctx.fill();
        }
        ctx.fillRect(-10, 8, 20, 2);
        break;
      case 'tenue_ninja':
        ctx.strokeStyle = c.trim;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-10, -6); ctx.lineTo(10, 8); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.08)';
        ctx.fillRect(-1, -8, 2, 18);
        break;
      case 'tunique_foret':
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(0, -1); ctx.lineTo(6, -8); ctx.lineTo(3, -8); ctx.lineTo(0, -4); ctx.lineTo(-3, -8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7a4a26';
        ctx.fillRect(-10, 5, 20, 2.5);
        break;
      case 'smoking':
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(0, 4); ctx.lineTo(4, -8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#c8323c';
        ctx.beginPath(); ctx.moveTo(-3, -7); ctx.lineTo(0, -5.5); ctx.lineTo(-3, -4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(3, -7); ctx.lineTo(0, -5.5); ctx.lineTo(3, -4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(0, 0, 0.8, 0, Math.PI * 2); ctx.arc(0, 2.6, 0.8, 0, Math.PI * 2); ctx.fill();
        break;
      case 'armure_grignotor': {
        // armure-coffre : planches, ferrures dorées et serrure, avec une rangée de dents
        ctx.fillStyle = shade(c.color, -0.25);
        for (const y of [-3, 3]) ctx.fillRect(-10, y, 20, 1);
        ctx.fillStyle = c.trim;
        ctx.fillRect(-10, -8, 2.5, 18); ctx.fillRect(7.5, -8, 2.5, 18);
        roundRect(ctx, -2.5, -1, 5, 5, 1); ctx.fill();
        ctx.fillStyle = INK; ctx.fillRect(-0.5, 0.5, 1, 2);
        ctx.fillStyle = '#f5f0e6';
        for (let x = -7; x <= 5; x += 3) { ctx.beginPath(); ctx.moveTo(x, -8); ctx.lineTo(x + 1.5, -5); ctx.lineTo(x + 3, -8); ctx.closePath(); ctx.fill(); }
        break;
      }
      case 'gilet_pecheur':
        // Gilet de pêche sans manches sur une chemise claire : poches, fermeture, leurre accroché
        ctx.fillStyle = '#efe6d0'; ctx.fillRect(-2.5, -8, 5, 18);
        ctx.fillStyle = c.trim;
        for (const [x, y] of [[-8.5, -4], [3.5, -4], [-8.5, 2.5], [3.5, 2.5]]) { roundRect(ctx, x, y, 5, 4.5, 1); ctx.fill(); }
        ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.7;
        for (const [x, y] of [[-8.5, -4], [3.5, -4], [-8.5, 2.5], [3.5, 2.5]]) { ctx.beginPath(); ctx.moveTo(x, y + 1.6); ctx.lineTo(x + 5, y + 1.6); ctx.stroke(); }
        ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-2.5, -8); ctx.lineTo(-2.5, 10); ctx.moveTo(2.5, -8); ctx.lineTo(2.5, 10); ctx.stroke();
        ctx.fillStyle = '#e8343a'; ctx.beginPath(); ctx.arc(-6, -6, 1.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffd34a'; ctx.beginPath(); ctx.moveTo(-6, -4.8); ctx.lineTo(-5, -2.5); ctx.lineTo(-7, -2.5); ctx.closePath(); ctx.fill();
        break;
      case 'armure_rempart':
        // plastron de pierre taillée, rivets dorés, créneaux en haut
        ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.8;
        for (let y = -8; y < 10; y += 4) for (let x = (y / 4) % 2 ? -12 : -10; x < 10; x += 5) ctx.strokeRect(x, y, 5, 4);
        ctx.fillStyle = shade(c.color, 0.25); for (const x of [-8, -3, 2, 7]) ctx.fillRect(x - 1.5, -8, 3, 2.4);
        ctx.fillStyle = c.trim; for (const [x, y] of [[-7, -2], [7, -2], [-7, 6], [7, 6]]) { ctx.beginPath(); ctx.arc(x, y, 1.1, 0, Math.PI * 2); ctx.fill(); }
        ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(3, 0); ctx.lineTo(0, 5); ctx.lineTo(-3, 0); ctx.closePath(); ctx.fill();
        break;
      case 'pull_noel':
        // pull jacquard : bandes de motifs blancs, sapin vert au milieu
        ctx.fillStyle = c.trim;
        for (const y of [-6, 6]) for (let x = -9; x < 10; x += 3) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 1.5, y - 1.5); ctx.lineTo(x + 3, y); ctx.lineTo(x + 1.5, y + 1.5); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#2a9a4a';
        ctx.beginPath(); ctx.moveTo(0, -3.5); ctx.lineTo(3.6, 3); ctx.lineTo(-3.6, 3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd34a'; ctx.beginPath(); ctx.arc(0, -3.6, 0.9, 0, Math.PI * 2); ctx.fill();
        break;
      default:
    }
    ctx.restore();
  }

  // Pantalon (jambes)
  function drawPantsSkin(ctx, id, c, skin) {
    switch (id) {
      case 'salopette_pecheur':
        // Salopette imperméable : jambes larges, genouillères et boucles dorées
        ctx.fillStyle = c.color;
        roundRect(ctx, -9, 6, 9, 12, 2); ctx.fill();
        roundRect(ctx, 0, 6, 9, 12, 2); ctx.fill();
        ctx.fillStyle = shade(c.color, -0.2);
        roundRect(ctx, -7.5, 11, 6, 3.5, 1.2); ctx.fill();
        roundRect(ctx, 1.5, 11, 6, 3.5, 1.2); ctx.fill();
        ctx.fillStyle = c.trim; ctx.fillRect(-9, 6, 18, 1.6);
        ctx.beginPath(); ctx.arc(-5, 7.2, 1.1, 0, Math.PI * 2); ctx.arc(5, 7.2, 1.1, 0, Math.PI * 2); ctx.fill();
        break;
      case 'kilt':
        ctx.fillStyle = skin;
        roundRect(ctx, -7, 12, 5, 6, 2); ctx.fill();
        roundRect(ctx, 2, 12, 5, 6, 2); ctx.fill();
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(-9, 7); ctx.lineTo(9, 7); ctx.lineTo(10.5, 14); ctx.lineTo(-10.5, 14); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = c.trim;
        ctx.lineWidth = 1.2;
        for (const x of [-6, -1.5, 3, 7.5]) { ctx.beginPath(); ctx.moveTo(x, 7); ctx.lineTo(x + 0.6, 14); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(-10, 10.5); ctx.lineTo(10, 10.5); ctx.stroke();
        break;
      case 'jambieres':
        ctx.fillStyle = c.color;
        roundRect(ctx, -8, 8, 7, 10, 2); ctx.fill();
        roundRect(ctx, 1, 8, 7, 10, 2); ctx.fill();
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.arc(-4.5, 12.5, 2, 0, Math.PI * 2); ctx.arc(4.5, 12.5, 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.4)';
        ctx.fillRect(-7, 9, 1.2, 8); ctx.fillRect(2, 9, 1.2, 8);
        break;
      case 'pantalon_smoking':
        // pantalon noir à pli marqué, bande de satin sur le côté, souliers vernis
        ctx.fillStyle = c.color;
        roundRect(ctx, -8, 8, 7, 10, 1.5); ctx.fill();
        roundRect(ctx, 1, 8, 7, 10, 1.5); ctx.fill();
        ctx.fillStyle = c.trim;
        ctx.fillRect(-8, 8.5, 1.2, 9); ctx.fillRect(6.8, 8.5, 1.2, 9);
        ctx.strokeStyle = 'rgba(255,255,255,.14)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-4.5, 9); ctx.lineTo(-4.5, 17.5); ctx.moveTo(4.5, 9); ctx.lineTo(4.5, 17.5); ctx.stroke();
        ctx.fillStyle = '#0a090e';
        roundRect(ctx, -9, 16, 8.5, 3.5, 1.5); ctx.fill();
        roundRect(ctx, 0.5, 16, 9, 3.5, 1.5); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.45)';
        ctx.fillRect(-7, 16.6, 2.5, 0.9); ctx.fillRect(2.5, 16.6, 2.5, 0.9);
        break;
      default: // pantalon_ninja et autres : couleur + bandes aux chevilles
        ctx.fillStyle = c.color;
        roundRect(ctx, -8, 8, 7, 10, 2); ctx.fill();
        roundRect(ctx, 1, 8, 7, 10, 2); ctx.fill();
        ctx.fillStyle = c.trim || shade(c.color, 0.3);
        ctx.fillRect(-8, 14, 7, 1.5); ctx.fillRect(1, 14, 7, 1.5);
        ctx.fillRect(-8, 16.3, 7, 1); ctx.fillRect(1, 16.3, 7, 1);
    }
  }

  // Ceinture
  function drawBeltSkin(ctx, id, c) {
    switch (id) {
      case 'ceinture_champion':
        ctx.fillStyle = c.color;
        ctx.fillRect(-10, 3.5, 20, 4);
        ctx.fillStyle = c.trim;
        ctx.shadowColor = c.trim; ctx.shadowBlur = 4;
        ctx.beginPath(); ctx.ellipse(0, 5.5, 4.2, 3.2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#c8323c';
        ctx.beginPath(); ctx.arc(0, 5.5, 1.3, 0, Math.PI * 2); ctx.fill();
        break;
      case 'ceinture_crane':
        ctx.fillStyle = c.color;
        ctx.fillRect(-10, 4, 20, 3);
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.arc(0, 5.2, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(-1.6, 6.5, 3.2, 1.6);
        ctx.fillStyle = INK;
        ctx.fillRect(-1.5, 4.4, 1.1, 1.1); ctx.fillRect(0.5, 4.4, 1.1, 1.1);
        break;
      case 'mawashi':
        // large ceinture de sumo, nœud dans le dos et franges (sagari)
        ctx.fillStyle = c.color; ctx.fillRect(-10.5, 2.5, 21, 6);
        ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(-10.5, 2.5, 21, 1.5);
        ctx.strokeStyle = c.trim; ctx.lineWidth = 0.9;
        for (let x = -7; x <= 7; x += 2.3) { ctx.beginPath(); ctx.moveTo(x, 8.5); ctx.lineTo(x + Math.sin(performance.now() / 300 + x) * 0.6, 13); ctx.stroke(); }
        ctx.fillStyle = shade(c.color, -0.25); roundRect(ctx, -12, 3, 4, 5, 1.5); ctx.fill();
        break;
      case 'ceinture_tresor':
        // ceinture garnie de pièces et de gemmes
        ctx.fillStyle = c.color; ctx.fillRect(-10, 4, 20, 3);
        ctx.fillStyle = c.trim;
        ctx.shadowColor = c.trim; ctx.shadowBlur = 4;
        roundRect(ctx, -3, 3, 6, 5, 1.5); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#3ddc5a'; ctx.beginPath(); ctx.arc(0, 5.5, 1.2, 0, Math.PI * 2); ctx.fill();
        for (const [x, col] of [[-7, '#e8434f'], [6.5, '#3b8bff']]) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, 5.5, 1, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = c.trim; ctx.beginPath(); ctx.ellipse(-8, 8.6, 2, 1.2, 0, 0, Math.PI * 2); ctx.fill();
        break;
      default:
        ctx.fillStyle = c.color;
        ctx.fillRect(-10, 4, 20, 3);
        ctx.fillStyle = c.trim || '#ffe9a8';
        ctx.fillRect(-2, 3.5, 4, 4);
        ctx.fillStyle = shade(c.color, -0.2);
        roundRect(ctx, -9, 5, 4.5, 5, 1); ctx.fill();
    }
  }

  // Gants (une main)
  function drawGloveSkin(ctx, id, c, x, y) {
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 0.8; ctx.stroke();
    if (id === 'gants_dores') {
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      ctx.beginPath(); ctx.arc(x - 1.2, y - 1.2, 1, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'gants_feu') {
      ctx.fillStyle = c.trim;
      const f = flicker(80, 1.2);
      ctx.beginPath(); ctx.moveTo(x - 2.5, y - 2); ctx.lineTo(x - 1, y - 7 + f); ctx.lineTo(x + 0.5, y - 3); ctx.lineTo(x + 1.6, y - 6 - f); ctx.lineTo(x + 2.8, y - 1.5); ctx.closePath(); ctx.fill();
    } else if (id === 'gants_massacre') {
      // gantelets du carnage : pointes et lueur rouge
      ctx.save();
      ctx.shadowColor = c.trim; ctx.shadowBlur = 6 + flicker(120, 2);
      ctx.strokeStyle = c.trim; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 3.8, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#d8d8e0';
      for (const a of [-0.9, 0, 0.9]) { ctx.beginPath(); ctx.moveTo(x + Math.cos(a - 1.57) * 3.4, y + Math.sin(a - 1.57) * 3.4); ctx.lineTo(x + Math.cos(a - 1.57) * 6.5, y + Math.sin(a - 1.57) * 6.5); ctx.lineTo(x + Math.cos(a - 1.3) * 3.4, y + Math.sin(a - 1.3) * 3.4); ctx.fill(); }
    } else if (id === 'gants_trieur') {
      // gants dorés avec un petit nœud de ruban
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(x - 1.2, y - 1.2, 1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.trim;
      ctx.beginPath(); ctx.ellipse(x - 1.6, y + 3.4, 1.6, 0.9, -0.5, 0, Math.PI * 2); ctx.ellipse(x + 1.6, y + 3.4, 1.6, 0.9, 0.5, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'griffes') {
      ctx.fillStyle = c.trim;
      for (const dy of [-2, 0, 2]) { ctx.beginPath(); ctx.moveTo(x + 2.5, y + dy - 0.7); ctx.lineTo(x + 7, y + dy); ctx.lineTo(x + 2.5, y + dy + 0.7); ctx.fill(); }
    }
  }

  // Arme (dans le repère tourné de la main)
  function drawWeaponSkin(ctx, id, c) {
    switch (id) {
      case 'epee_feu':
        ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-1.5, -3, 3, 7);
        ctx.fillStyle = c.trim; ctx.fillRect(-5.5, -4.5, 11, 2.5);
        ctx.save();
        ctx.shadowColor = c.color; ctx.shadowBlur = 10;
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(-2.4, -4); ctx.lineTo(2.4, -4); ctx.lineTo(1.2, -27); ctx.lineTo(0, -31); ctx.lineTo(-1.2, -27); ctx.closePath(); ctx.fill();
        ctx.fillStyle = c.trim;
        for (let k = 0; k < 3; k++) {
          const yy = -10 - k * 7;
          const f = flicker(70 + k * 13, 1.6);
          ctx.beginPath(); ctx.moveTo(1.5, yy); ctx.lineTo(4.5 + f, yy - 3); ctx.lineTo(1.2, yy - 4); ctx.fill();
        }
        ctx.restore();
        break;
      case 'hache':
        ctx.fillStyle = c.trim; ctx.fillRect(-1.5, -26, 3, 31);
        ctx.fillStyle = c.color;
        ctx.strokeStyle = INK; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(1, -25); ctx.quadraticCurveTo(12, -27, 12, -18); ctx.quadraticCurveTo(12, -11, 1, -14); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-1, -23); ctx.lineTo(-5, -21); ctx.lineTo(-1, -17); ctx.closePath(); ctx.fill(); ctx.stroke();
        break;
      case 'arc_elfique':
      case 'arc_os':
        ctx.strokeStyle = c.color;
        ctx.lineWidth = id === 'arc_os' ? 3.2 : 2.6;
        ctx.beginPath(); ctx.moveTo(-1, -24); ctx.quadraticCurveTo(13, -9, -1, 7); ctx.stroke();
        if (id === 'arc_elfique') {
          ctx.fillStyle = c.trim;
          for (const [lx, ly, a] of [[2, -20, -0.6], [2.5, 3, 0.6]]) { ctx.save(); ctx.translate(lx, ly); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, 0, 3.2, 1.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
        } else {
          ctx.fillStyle = c.color;
          for (const [lx, ly] of [[-1, -24], [-1, 7], [5.5, -8.5]]) { ctx.beginPath(); ctx.arc(lx, ly, 1.8, 0, Math.PI * 2); ctx.fill(); }
        }
        ctx.strokeStyle = id === 'arc_os' ? c.trim : 'rgba(255,255,255,.85)';
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-1, -24); ctx.lineTo(-1, 7); ctx.stroke();
        break;
      case 'canne_legendaire': {
        // Canne à pêche légendaire : scion doré, moulinet, anneaux, fil et leurre lumineux qui se balance
        ctx.strokeStyle = c.color; ctx.lineCap = 'round';
        ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(0, -12); ctx.stroke();
        ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(1.5, -26, 4, -38); ctx.stroke();
        ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-1.6, 0, 3.2, 6);
        ctx.fillStyle = '#d8d8e0'; ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(-3, -2, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 0.8;
        for (const [x, y] of [[0.3, -18], [1.4, -27], [3, -34]]) { ctx.beginPath(); ctx.arc(x + 1.2, y, 1, 0, Math.PI * 2); ctx.stroke(); }
        const sw = Math.sin(performance.now() / 420) * 3;
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(4, -38); ctx.quadraticCurveTo(6 + sw, -28, 6 + sw, -20); ctx.stroke();
        ctx.save(); ctx.shadowColor = c.trim; ctx.shadowBlur = 10;
        ctx.fillStyle = c.trim; ctx.beginPath(); ctx.ellipse(6 + sw, -18.5, 1.8, 2.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        break;
      }
      case 'baton_lune':
        ctx.fillStyle = '#e8e0f8'; ctx.fillRect(-1.5, -27, 3, 32);
        ctx.save();
        ctx.shadowColor = c.trim; ctx.shadowBlur = 10;
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.arc(0, -32, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath(); ctx.arc(2.6, -33.5, 4.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.arc(3.5, -28, 1.1 + Math.abs(flicker(300, 0.5)), 0, Math.PI * 2); ctx.fill();
        break;
      case 'baton_crane':
        ctx.fillStyle = '#4a3828'; ctx.fillRect(-1.5, -26, 3, 31);
        ctx.save();
        ctx.shadowColor = c.color; ctx.shadowBlur = 9;
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.arc(0, -30, 4.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(-2.6, -27, 5.2, 3);
        ctx.restore();
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.arc(-1.6, -30.5, 1.2, 0, Math.PI * 2); ctx.arc(1.6, -30.5, 1.2, 0, Math.PI * 2); ctx.fill();
        break;
      case 'katana':
        ctx.fillStyle = c.trim; ctx.fillRect(-1.3, -2, 2.6, 8);
        ctx.fillStyle = '#ffc93a'; ctx.fillRect(-3.5, -3, 7, 1.6);
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(-1.3, -3); ctx.quadraticCurveTo(-0.5, -18, 2.5, -32); ctx.quadraticCurveTo(2.2, -18, 1.3, -3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        ctx.fillRect(0.2, -20, 0.6, 15);
        break;
      case 'dagues_ombre':
        ctx.fillStyle = c.trim; ctx.fillRect(-1.5, -2, 3, 6);
        ctx.save();
        ctx.shadowColor = c.color; ctx.shadowBlur = 8;
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(-2.4, -2); ctx.lineTo(2.4, -2); ctx.quadraticCurveTo(3, -10, -0.5, -19); ctx.quadraticCurveTo(0, -10, -2.4, -2); ctx.fill();
        ctx.restore();
        break;
      case 'masse_soleil':
        ctx.fillStyle = '#c9a050'; ctx.fillRect(-1.5, -18, 3, 22);
        ctx.save();
        ctx.shadowColor = c.color; ctx.shadowBlur = 10;
        ctx.fillStyle = c.color;
        ctx.save(); ctx.translate(0, -24); ctx.rotate(performance.now() / 900);
        for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.moveTo(-1.2, -4.5); ctx.lineTo(0, -8.5); ctx.lineTo(1.2, -4.5); ctx.fill(); }
        ctx.restore();
        ctx.beginPath(); ctx.arc(0, -24, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.arc(0, -24, 2.2, 0, Math.PI * 2); ctx.fill();
        break;
      case 'sucre_orge': {
        // épée sucre d'orge : lame blanche rayée de rouge, crosse en guise de garde
        ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-1.5, -3, 3, 7);
        ctx.fillStyle = c.trim; ctx.fillRect(-5, -4.5, 10, 2.4);
        ctx.save();
        ctx.beginPath(); ctx.moveTo(-2.4, -4); ctx.lineTo(2.4, -4); ctx.lineTo(2, -26); ctx.quadraticCurveTo(2, -33, -3, -33); ctx.quadraticCurveTo(-7, -33, -7, -29); ctx.lineTo(-4.6, -29); ctx.quadraticCurveTo(-4.6, -30.6, -3, -30.6); ctx.quadraticCurveTo(-0.4, -30.6, -0.4, -26); ctx.lineTo(-2.4, -4); ctx.closePath();
        ctx.fillStyle = c.color; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.clip();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1.8;
        for (let y = -2; y > -36; y -= 4) { ctx.beginPath(); ctx.moveTo(-8, y); ctx.lineTo(4, y - 4); ctx.stroke(); }
        ctx.restore();
        break;
      }
      case 'arc_pain_epices':
        ctx.strokeStyle = c.color; ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(-1, -24); ctx.quadraticCurveTo(13, -9, -1, 7); ctx.stroke();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 0.9; // glaçage en zigzag
        ctx.beginPath(); for (let k = 0; k <= 8; k++) { const tt = k / 8; const x = (1 - tt) * (1 - tt) * -1 + 2 * (1 - tt) * tt * 13 + tt * tt * -1; const y = (1 - tt) * (1 - tt) * -24 + 2 * (1 - tt) * tt * -9 + tt * tt * 7; ctx.lineTo(x + (k % 2 ? 1 : -1), y); } ctx.stroke();
        ctx.fillStyle = '#e8343a'; for (const [x, y] of [[-1, -24], [-1, 7]]) { ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill(); }
        ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-1, -24); ctx.lineTo(-1, 7); ctx.stroke();
        break;
      case 'baton_etoile':
        ctx.fillStyle = '#7a4a26'; ctx.fillRect(-1.5, -26, 3, 31);
        ctx.fillStyle = c.color; // branches de sapin en spirale
        for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, -6 - k * 5); ctx.lineTo(4, -2 - k * 5); ctx.lineTo(-4, -2 - k * 5); ctx.closePath(); ctx.fill(); }
        ctx.save(); ctx.translate(0, -31); ctx.rotate(Math.sin(performance.now() / 600) * 0.2);
        ctx.shadowColor = c.trim; ctx.shadowBlur = 12; ctx.fillStyle = c.trim;
        ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * Math.PI * 2; const r = k % 2 ? 2.4 : 6; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill();
        ctx.restore();
        break;
      case 'dagues_glacon':
        ctx.fillStyle = '#4a6a8a'; ctx.fillRect(-1.5, -2, 3, 6);
        ctx.save();
        ctx.shadowColor = c.trim; ctx.shadowBlur = 8;
        ctx.fillStyle = c.color; ctx.strokeStyle = c.trim; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(-2.6, -2); ctx.lineTo(2.6, -2); ctx.lineTo(1.4, -9); ctx.lineTo(0.4, -20); ctx.lineTo(-0.8, -11); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(-0.4, -14, 0.7, 10);
        ctx.restore();
        break;
      case 'masse_boule':
        ctx.fillStyle = '#c9a050'; ctx.fillRect(-1.5, -18, 3, 22);
        ctx.fillStyle = c.trim; ctx.fillRect(-2.2, -20.5, 4.4, 3);
        ctx.save(); ctx.shadowColor = c.color; ctx.shadowBlur = 8;
        ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(0, -25.5, 5.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-5.2, -26); ctx.quadraticCurveTo(0, -23, 5.2, -26); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(-2, -28, 1.4, 0, Math.PI * 2); ctx.fill();
        break;
      case 'marteau':
        ctx.fillStyle = '#7a5530'; ctx.fillRect(-1.5, -20, 3, 25);
        ctx.fillStyle = c.color;
        ctx.strokeStyle = INK; ctx.lineWidth = 1;
        roundRect(ctx, -7, -29, 14, 9, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.trim;
        ctx.fillRect(-7, -26, 14, 2.4);
        break;
      default:
    }
  }

  // Objet secondaire (derrière le corps)
  function drawOffhandSkin(ctx, id, c) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5;
    switch (id) {
      case 'bouclier_dragon':
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(-19, -8); ctx.lineTo(-6, -10); ctx.lineTo(-6, 7); ctx.quadraticCurveTo(-12, 15, -19, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = c.trim; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-18, -7); ctx.lineTo(-7, -9); ctx.lineTo(-7, 6.5); ctx.quadraticCurveTo(-12, 13.5, -18, 6.5); ctx.closePath(); ctx.stroke();
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.ellipse(-12.5, 0, 3, 1.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = INK;
        ctx.fillRect(-12.9, -1.6, 0.9, 3.2);
        break;
      case 'carquois_feu':
        ctx.save(); ctx.rotate(0.35);
        ctx.fillStyle = c.color;
        roundRect(ctx, -12, -18, 7, 20, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.trim;
        ctx.fillRect(-12, -14, 7, 1.5); ctx.fillRect(-12, -4, 7, 1.5);
        for (let i = 0; i < 3; i++) {
          const f = flicker(70 + i * 20, 1.2);
          ctx.beginPath(); ctx.moveTo(-12 + i * 2.3, -18); ctx.lineTo(-11.2 + i * 2.3, -24 + f); ctx.lineTo(-10.4 + i * 2.3, -18); ctx.fill();
        }
        ctx.restore();
        break;
      case 'grimoire_maudit':
        ctx.fillStyle = c.color;
        roundRect(ctx, -20, -5, 10.5, 12.5, 1.5); ctx.fill(); ctx.stroke();
        ctx.save();
        ctx.shadowColor = c.trim; ctx.shadowBlur = 6;
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.ellipse(-14.7, 1.2, 2.6, 1.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = INK;
        ctx.beginPath(); ctx.arc(-14.7, 1.2, 0.8, 0, Math.PI * 2); ctx.fill();
        break;
      case 'dague_poison':
        ctx.fillStyle = c.trim;
        ctx.fillRect(-12.5, -1, 3, 5);
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.moveTo(-13.2, -1); ctx.lineTo(-8.8, -1); ctx.lineTo(-11, -14); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(-11, 5 + ((performance.now() / 40) % 8), 0.9, 0, Math.PI * 2); ctx.fill();
        break;
      case 'relique_lune':
        ctx.save();
        ctx.shadowColor = c.color; ctx.shadowBlur = 8;
        ctx.fillStyle = c.color;
        ctx.beginPath(); ctx.arc(-13, 5, 5, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath(); ctx.arc(-11, 3.5, 4.2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.fillStyle = c.trim;
        ctx.beginPath(); ctx.arc(-11, 4.5, 1, 0, Math.PI * 2); ctx.fill();
        break;
      default:
    }
  }

  // Peaux légendaires : détails par-dessus la tête
  function drawBodyExtras(ctx, id, c) {
    switch (id) {
      case 'peau_ether': {
        // ectoplasme : contour lumineux, orbites sombres et bouche ronde de fantôme
        ctx.save();
        ctx.shadowColor = '#b8c8ff'; ctx.shadowBlur = 6;
        ctx.fillStyle = '#20263e';
        ctx.beginPath(); ctx.ellipse(3, -17.2, 1.8, 2.4, 0, 0, Math.PI * 2); ctx.ellipse(8, -17.2, 1.8, 2.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(5.5, -11.5, 1.4, 1.9, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        break;
      }
      case 'peau_lilith': {
        // oreilles de chat (blanc et noir), rayures, moustaches
        for (const [ex, dir] of [[-5, -1], [5, 1]]) {
          ctx.fillStyle = '#1e140c';
          ctx.beginPath(); ctx.moveTo(ex - 4, -24); ctx.lineTo(ex + dir * 1.5, -32); ctx.lineTo(ex + 4, -24); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#f4e6d0';
          ctx.beginPath(); ctx.moveTo(ex - 2, -24.5); ctx.lineTo(ex + dir * 1, -29.5); ctx.lineTo(ex + 2, -24.5); ctx.closePath(); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(30,20,12,.55)'; ctx.lineWidth = 1.2;
        for (const x of [-6, -2, 2]) { ctx.beginPath(); ctx.moveTo(x, -25); ctx.lineTo(x + 1, -21); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 0.5;
        for (const dy of [-12.5, -11]) { ctx.beginPath(); ctx.moveTo(8, dy); ctx.lineTo(14, dy - 0.8); ctx.stroke(); ctx.beginPath(); ctx.moveTo(2, dy); ctx.lineTo(-3, dy - 0.8); ctx.stroke(); }
        break;
      }
      case 'peau_daedra': {
        // petites cornes noires et queue de démon
        ctx.fillStyle = '#16090c'; ctx.strokeStyle = '#000'; ctx.lineWidth = 0.6;
        for (const [hx, d] of [[-3, -1], [6, 1]]) { ctx.beginPath(); ctx.moveTo(hx - 1.6, -24); ctx.quadraticCurveTo(hx + d * 3, -29, hx + d * 1.5, -32); ctx.quadraticCurveTo(hx + d * 1, -28, hx + 1.6, -24); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        const w = Math.sin(performance.now() / 300) * 2;
        ctx.strokeStyle = c.color; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-6, 6); ctx.quadraticCurveTo(-16, 8 + w, -18, -2 + w); ctx.stroke();
        ctx.fillStyle = c.color; ctx.beginPath(); ctx.moveTo(-18, -2 + w); ctx.lineTo(-21, -6 + w); ctx.lineTo(-15.5, -4.5 + w); ctx.closePath(); ctx.fill();
        break;
      }
      case 'peau_ogre':
        ctx.fillStyle = shade(c.color, -0.15);
        ctx.beginPath(); ctx.moveTo(-8, -20); ctx.lineTo(-14, -24); ctx.lineTo(-9, -15); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f5ead0';
        for (const tx of [3.2, 8]) { ctx.beginPath(); ctx.moveTo(tx - 1.2, -10.5); ctx.lineTo(tx, -14.5); ctx.lineTo(tx + 1.2, -10.5); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        ctx.fillRect(1, -22, 9.5, 1.6);
        break;
      case 'peau_dragon':
        ctx.fillStyle = '#ffc93a';
        ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
        for (const [hx, d] of [[-4, -1], [4, 1]]) {
          ctx.beginPath(); ctx.moveTo(hx - 2, -24.5); ctx.quadraticCurveTo(hx - 4 + d, -31, hx - 8, -33); ctx.quadraticCurveTo(hx - 3, -29, hx + 2, -25); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = shade(c.color, -0.3);
        for (const [sx, sy] of [[-5, -19], [-3, -13], [-7, -14], [-2, -22]]) { ctx.beginPath(); ctx.arc(sx, sy, 1.1, 0, Math.PI); ctx.fill(); }
        break;
      case 'peau_mimic': {
        // un couvercle de coffre cerclé d'or, entrouvert sur une rangée de dents, et une langue qui pend
        const open = 0.18 + Math.max(0, Math.sin(performance.now() / 380)) * 0.12;
        ctx.save();
        ctx.translate(-10, -22);
        ctx.rotate(-open);
        ctx.fillStyle = '#8a5a2b';
        ctx.strokeStyle = INK; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -4); ctx.quadraticCurveTo(10, -10, 20, -4); ctx.lineTo(20, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffc93a';
        ctx.fillRect(2, -6, 2, 6); ctx.fillRect(16, -6, 2, 6);
        ctx.fillStyle = '#f5ead0';
        for (let x = 1; x < 19; x += 3.6) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 1.6, 2.6); ctx.lineTo(x + 3.2, 0); ctx.closePath(); ctx.fill(); }
        ctx.restore();
        ctx.fillStyle = '#f5ead0';
        for (let x = -8; x < 8; x += 3.6) { ctx.beginPath(); ctx.moveTo(x, -22); ctx.lineTo(x + 1.6, -24.4); ctx.lineTo(x + 3.2, -22); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#e0607e';
        ctx.beginPath(); ctx.ellipse(5, -8.5, 2, 3.2, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(60,30,10,.25)';
        ctx.fillRect(-10, -18, 20, 1.2);
        break;
      }
      case 'peau_liche': {
        // crâne pâle, couronne de glace, yeux qui brillent d'un bleu froid, volutes de givre
        ctx.fillStyle = 'rgba(170,235,255,.95)';
        ctx.strokeStyle = 'rgba(40,110,160,.85)'; ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(-8, -24); ctx.lineTo(-7, -30); ctx.lineTo(-4, -25.5); ctx.lineTo(0, -33); ctx.lineTo(4, -25.5); ctx.lineTo(7, -30); ctx.lineTo(8.5, -24);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.save();
        ctx.shadowColor = '#5fe0ff'; ctx.shadowBlur = 6;
        ctx.fillStyle = '#9ff0ff';
        ctx.beginPath(); ctx.arc(-1.5, -17, 1.6, 0, Math.PI * 2); ctx.arc(5, -17, 1.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(70,90,110,.6)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-2, -11); ctx.lineTo(7, -11); ctx.stroke();
        for (let x = -1; x < 7; x += 2) { ctx.beginPath(); ctx.moveTo(x, -12.2); ctx.lineTo(x, -9.8); ctx.stroke(); }
        const t = performance.now() / 1000;
        ctx.fillStyle = 'rgba(200,245,255,.7)';
        for (let i = 0; i < 3; i++) { const k = (t * 0.7 + i / 3) % 1; ctx.beginPath(); ctx.arc(-9 + i * 9, -26 - k * 10, 1.2 * (1 - k) + 0.3, 0, Math.PI * 2); ctx.fill(); }
        break;
      }
      case 'peau_maexxna':
        // grappe d'yeux rouges, crochets verts et sablier rouge sur le front
        ctx.save();
        ctx.shadowColor = '#ff1a2a'; ctx.shadowBlur = 4;
        ctx.fillStyle = '#ff3344';
        for (const [ex, ey, r] of [[1, -21, 1.2], [5, -21, 1.2], [-1.5, -18.5, 0.9], [7.5, -18.5, 0.9], [2.5, -24, 0.8], [-3.5, -22, 0.7]]) { ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        ctx.fillStyle = '#e8203c';
        ctx.beginPath(); ctx.moveTo(-4, -25); ctx.lineTo(-1, -25); ctx.lineTo(-2.5, -23); ctx.lineTo(-1, -21); ctx.lineTo(-4, -21); ctx.lineTo(-2.5, -23); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7dff6a';
        ctx.beginPath(); ctx.moveTo(1, -11); ctx.lineTo(2.2, -7); ctx.lineTo(3, -11); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(5, -11); ctx.lineTo(6.2, -7); ctx.lineTo(7, -11); ctx.closePath(); ctx.fill();
        // pattes d'araignée dans le dos
        ctx.strokeStyle = '#15121b'; ctx.lineWidth = 1.6;
        for (const [d, h] of [[-1, 0], [-1, 5], [1, 0], [1, 5]]) {
          ctx.beginPath(); ctx.moveTo(-9 * d * -1 + (d > 0 ? 0 : 0), -4 + h); ctx.lineTo(d * 16, -12 + h); ctx.lineTo(d * 19, 2 + h); ctx.stroke();
        }
        break;
      default:
    }
  }

  // Visage dessiné (cache des dessins des autres joueurs : « id.version » → pixels)
  const drawings = {};
  function drawingPixels(ref) {
    if (!ref || !String(ref).includes('.')) return null; // « id.version » seulement
    const entry = drawings[ref];
    if (entry !== undefined) return entry;
    drawings[ref] = null;
    const id = String(ref).split('.')[0];
    fetch(`/api/drawing/${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d && d.pixels) drawings[ref] = d.pixels;
    }).catch(() => {});
    return null;
  }

  function drawDrawnFace(ctx, pixels, facing) {
    const n = window.Rules ? Rules.DRAWING.size : 12;
    const palette = window.Rules ? Rules.DRAWING.palette : [];
    const size = 18;
    const px = size / n;
    ctx.save();
    ctx.beginPath(); ctx.arc(0, -16, 10, 0, Math.PI * 2); ctx.clip();
    ctx.translate(0, -16);
    ctx.scale(facing, 1); // le dessin n'est jamais en miroir
    for (let i = 0; i < pixels.length; i++) {
      const ch = pixels[i];
      if (ch === '0') continue;
      ctx.fillStyle = palette[Number(ch) - 1] || INK;
      ctx.fillRect(-size / 2 + (i % n) * px, -size / 2 + Math.floor(i / n) * px, px + 0.05, px + 0.05);
    }
    ctx.restore();
  }

  /*
   * f = { name, cls, look: {slot: rarité} (équipement), app: apparence (couleur, visage, cosmétiques) }
   * o = { scale, facing (1|-1), bob, flash (0..1), alpha, swing (0..1) }
   */
  function drawFighter(ctx, x, y, f, o = {}) {
    const s = o.scale || 1;
    const facing = o.facing || 1;
    const look = f.look || {};
    const app = f.app || {};
    // Peau qui transforme tout le personnage (Grokk de Noël, gagné au World Boss) : le boss en petit, massue comprise
    const tf = app.body && window.Rules && Rules.COSMETICS[app.body] && Rules.COSMETICS[app.body].transform;
    if (tf && window.drawMonster) {
      ctx.save();
      ctx.globalAlpha = o.alpha == null ? 1 : o.alpha;
      drawMonster(ctx, x, y + (o.bob || 0) - 4 * s, { kind: tf }, { scale: 0.3 * s, facing, swing: o.swing || 0, t: performance.now(), flash: o.flash });
      ctx.restore();
      return;
    }
    const ci = window.Rules && Rules.CLASS_INFO[f.cls];
    const weaponKind = ci ? ci.weapon : null;
    const offhandKind = ci ? ci.offhand : null;
    const colorOpt = app.color && window.Rules && Rules.APPEARANCE.color.options[app.color];
    const hue = hueOf(f.name);
    const body = skinOf(app, 'body', f.cls);
    const skin = body ? body.color : colorOpt ? colorOpt.hex : `hsl(${hue}, 55%, 62%)`;
    const spectre = body && app.body === 'peau_spectre';
    const cloth = colorOpt ? shade(colorOpt.hex, -0.45) : `hsl(${hue}, 45%, 38%)`;

    ctx.save();
    ctx.translate(x, y + (o.bob || 0));
    ctx.scale(s * facing, s);
    ctx.globalAlpha = (o.alpha == null ? 1 : o.alpha) * (spectre ? 0.72 : 1);

    drawAura(ctx, app.aura);

    // ombre
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.ellipse(0, 18, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    drawCape(ctx, app.cape);

    // jambes / pantalon (une forme spectrale flotte : une traîne au lieu des jambes)
    const pants = skinOf(app, 'pants', f.cls);
    if (spectre) {
      const w = Math.sin(performance.now() / 250) * 2;
      ctx.fillStyle = skin;
      ctx.beginPath(); ctx.moveTo(-9, 6); ctx.lineTo(9, 6); ctx.quadraticCurveTo(6, 14, 2 + w, 20); ctx.quadraticCurveTo(-2, 14, -6 - w, 19); ctx.quadraticCurveTo(-8, 12, -9, 6); ctx.fill();
    } else {
      if (pants && !pants.empty) drawPantsSkin(ctx, app.pants, pants, skin);
      else {
        // (article « Vide » : on cache le pantalon équipé, comme s'il n'y en avait pas)
        ctx.fillStyle = look.pantalon && !pants ? RC[look.pantalon] : '#3a3350';
        roundRect(ctx, -8, 8, 7, 10, 2); ctx.fill();
        roundRect(ctx, 1, 8, 7, 10, 2); ctx.fill();
      }
      drawShoes(ctx, app.shoes);
    }

    // objet secondaire de la classe (couleur de rareté s'il est équipé, ou skin de la classe)
    const offSkin = skinOf(app, 'offhand', f.cls);
    if (offSkin && offSkin.empty) { /* « Vide » : aucun objet secondaire */ } else if (offSkin) drawOffhandSkin(ctx, app.offhand, offSkin);
    else if (offhandKind) drawOffhand(ctx, offhandKind, look.secondaire ? RC[look.secondaire] : METAL);

    // corps / plastron
    const chest = skinOf(app, 'chest', f.cls);
    if (chest && !chest.empty) drawChestSkin(ctx, app.chest, chest);
    else {
      const plastron = chest ? null : look.plastron; // « Vide » : simple tunique
      ctx.fillStyle = body && app.body === 'peau_dragon' && !plastron ? shade(skin, -0.2) : plastron ? RC[plastron] : cloth;
      roundRect(ctx, -10, -8, 20, 18, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    drawCapeCollar(ctx, app.cape);

    // ceinture
    const belt = skinOf(app, 'belt', f.cls);
    if (belt && belt.empty) {
      // « Vide » : aucune ceinture
    } else if (belt) {
      drawBeltSkin(ctx, app.belt, belt);
    } else if (look.ceinture) {
      ctx.fillStyle = RC[look.ceinture];
      ctx.fillRect(-10, 4, 20, 3);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillRect(-2, 3.5, 4, 4);
    }

    // tête + visage
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -16, 10, 0, Math.PI * 2);
    ctx.fill();
    // Visage dessiné : pixels fournis (sa propre fiche, aperçu de la boutique) ou référence « id.version » envoyée par le
    // serveur (arène, maison, pêche…), résolue une fois par /api/drawing/:id. (La référence n'est pas un cosmétique :
    // la vérifier avec skinOf() empêchait le dessin de s'afficher ailleurs que sur sa fiche.)
    const ref = app.drawing && String(app.drawing).includes('.') ? app.drawing : null;
    const drawn = (app.drawing && app.drawingPixels) || (ref ? drawingPixels(ref) : null);
    if (drawn) drawDrawnFace(ctx, drawn, facing);
    else drawFace(ctx, app);
    if (body) drawBodyExtras(ctx, app.body, body);
    drawFaceItem(ctx, app.face);

    // boucles d'oreilles
    if (look.boucles) {
      ctx.fillStyle = RC[look.boucles];
      ctx.beginPath();
      ctx.arc(-6, -10, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // chapeau (cosmétique) sinon casque (équipement)
    if (cosmetic(app.hat) && cosmetic(app.hat).empty) {
      // « Vide » : tête nue, même avec un casque équipé
    } else if (cosmetic(app.hat)) {
      drawHat(ctx, app.hat);
    } else if (look.casque) {
      drawHelmet(ctx, RC[look.casque]);
    }

    // arme de la classe (main avant) avec mouvement d'attaque : au repos, elle est tenue droite, un peu vers
    // l'avant, pour ne jamais passer devant le visage (et les cosmétiques) ; le coup part vers l'avant.
    const swing = o.swing || 0;
    const ranged = weaponKind === 'arc' || weaponKind === 'baton';
    ctx.save();
    ctx.translate(11, 0);
    ctx.rotate(ranged ? 0.15 + swing * 0.4 : 0.25 + swing * 1.45);
    const weaponSkin = skinOf(app, 'weapon', f.cls);
    if (weaponSkin && weaponSkin.empty) { /* « Vide » : mains nues */ } else if (weaponSkin) drawWeaponSkin(ctx, app.weapon, weaponSkin);
    else drawWeapon(ctx, weaponKind, look.arme ? RC[look.arme] : METAL);
    ctx.restore();

    // mains / gants
    const gloves = skinOf(app, 'gloves', f.cls);
    const backHand = (offhandKind !== 'bouclier' || (offSkin && offSkin.empty)) && !(offSkin && app.offhand === 'bouclier_dragon');
    if (gloves && !gloves.empty) {
      drawGloveSkin(ctx, app.gloves, gloves, 11, 1);
      if (backHand) drawGloveSkin(ctx, app.gloves, gloves, -11, 1);
    } else {
      ctx.fillStyle = look.gants && !gloves ? RC[look.gants] : skin; // « Vide » : mains nues
      ctx.beginPath();
      ctx.arc(11, 1, 3.6, 0, Math.PI * 2);
      ctx.fill();
      if (backHand) {
        ctx.beginPath();
        ctx.arc(-11, 1, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // flash de dégâts
    if (o.flash) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,90,90,${o.flash * 0.8})`;
      ctx.beginPath();
      ctx.arc(0, -16, 10, 0, Math.PI * 2);
      ctx.fill();
      roundRect(ctx, -10, -8, 20, 18, 6);
      ctx.fill();
    }
    ctx.restore();
  }

  /*
   * Joueur éliminé (Looteur-Party, arène) : petite pierre tombale « RIP » avec un crâne et un fantôme qui s'envole
   * au début. x, y : pieds du personnage ; k (0 → 1) : avancée de l'apparition ; t : temps en ms.
   */
  function drawTombstone(ctx, x, y, k = 1, t = 0, scale = 1) {
    const e = Math.min(1, Math.max(0, k));
    const rise = 1 - Math.pow(1 - e, 3); // la pierre sort du sol
    ctx.save();
    ctx.translate(x, y + 16);
    ctx.scale(scale, scale);
    // terre retournée
    ctx.fillStyle = 'rgba(60,40,25,.75)';
    ctx.beginPath(); ctx.ellipse(0, 2, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.rect(-30, -60, 60, 62); ctx.clip();
    ctx.translate(0, (1 - rise) * 44);
    const g = ctx.createLinearGradient(-14, -40, 14, 0);
    g.addColorStop(0, '#c9ced8'); g.addColorStop(1, '#7d8494');
    ctx.fillStyle = g; ctx.strokeStyle = '#3c4150'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-13, -26); ctx.arc(0, -26, 13, Math.PI, 0); ctx.lineTo(13, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3c4150'; ctx.font = '900 8px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('RIP', 0, -27);
    ctx.font = '13px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; ctx.fillText('💀', 0, -12);
    ctx.restore();
    // fantôme qui s'envole pendant les premières secondes
    if (e < 1) {
      ctx.globalAlpha = 0.8 * (1 - e);
      ctx.font = '22px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('👻', Math.sin(t / 120) * 6, -40 - e * 60);
    }
    ctx.restore();
  }

  window.drawTombstone = drawTombstone;
  window.drawFighter = drawFighter;
  window.ZLDrawings = drawings;
  window.RARITY_COLORS = RC;
})();

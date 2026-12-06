/*
 * Dessins des boss (refonte graphique) : Grokk le Troll (et le Père Grokk), Pyrax le Dragon, Malvorath le Magicien,
 * Grignotor le Mimic, Givrenoire la Liche, Maexxna, Ether, Lilith et Daedra.
 * Chargé juste après monsters.js : drawMonster() utilise window.BossArt[kind] quand il existe.
 * Même repère que drawMonster : (0, 0) au centre du corps, tourné vers la droite (facing est appliqué avant).
 *
 * Options d'animation (toutes facultatives, les anciens appels restent valables) :
 *   t (ms), seed, flash (0..1, coup reçu), swing (0..1..0, attaque), atk (0..1, avancement de l'attaque),
 *   move (0..1, vitesse de marche), walk (distance parcourue, en px), cast ({ kind, p } : attaque spéciale annoncée,
 *   p de 0 à 1 jusqu'à l'impact), dying (0..1, animation de mort propre au boss), phase, enraged, flying,
 *   intangible, vanish, dazed ; variantes : xmas (Père Grokk), whelp (dragonnet), small (araignée), kitten (chaton).
 */
(function () {
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
  const easeIn = (k) => { k = clamp(k); return k * k * k; };
  const easeOut = (k) => { k = clamp(k); return 1 - (1 - k) * (1 - k) * (1 - k); };
  const back = (k) => { k = clamp(k); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  // morceau [a, b] de k, ramené à 0..1
  const seg = (k, a, b) => clamp((k - a) / (b - a));
  // nombre pseudo-aléatoire stable (décor : verrues, écailles…)
  const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function toHex(r, g, b) {
    return '#' + [r, g, b].map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('');
  }
  // éclaircit (k > 0) ou assombrit (k < 0)
  function shade(hex, k) {
    const [r, g, b] = hexRgb(hex);
    const f = (c) => (k >= 0 ? c + (255 - c) * k : c * (1 + k));
    return toHex(f(r), f(g), f(b));
  }
  function mix(a, b, k) {
    const A = hexRgb(a);
    const B = hexRgb(b);
    return toHex(lerp(A[0], B[0], k), lerp(A[1], B[1], k), lerp(A[2], B[2], k));
  }
  function rgba(hex, a) {
    const [r, g, b] = hexRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }

  /*
   * Palette d'un boss : chaque couleur passe par c() qui ajoute le rouge du coup reçu (flash) et, en option, une teinte
   * (rage). Ainsi tout le dessin rougit d'un coup, sans redessiner la silhouette par-dessus.
   */
  function palette(o, tint, tintK = 0) {
    const f = clamp(o.flash || 0) * 0.6;
    const cache = new Map();
    return (hex) => {
      let v = cache.get(hex);
      if (v) return v;
      v = hex;
      if (tint && tintK > 0) v = mix(v, tint, tintK);
      if (f > 0) v = mix(v, '#ff6a5a', f);
      cache.set(hex, v);
      return v;
    };
  }

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Remplit (et contourne) le chemin courant
  function fillStroke(ctx, fill, line, lw) {
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw || 2.5; ctx.stroke(); }
  }

  function ellipse(ctx, x, y, rx, ry, rot = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU);
  }

  function shadow(ctx, w, y, a = 0.35, h = 0.28) {
    const g = ctx.createRadialGradient(0, y, 0, 0, y, w);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(0.7, `rgba(0,0,0,${a * 0.75})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.fillStyle = g;
    ctx.translate(0, y);
    ctx.scale(1, h);
    ctx.beginPath(); ctx.arc(0, 0, w, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Halo lumineux additif
  function glow(ctx, x, y, r, color, a = 1) {
    if (r <= 0 || a <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, 0.55 * a));
    g.addColorStop(0.45, rgba(color, 0.22 * a));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Dégradé « volume » : lumière en haut à gauche, ombre en bas à droite
  function volume(ctx, x, y, r, base, light = 0.22, dark = -0.38) {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.08, x, y, r * 1.15);
    g.addColorStop(0, shade(base, light));
    g.addColorStop(0.55, base);
    g.addColorStop(1, shade(base, dark));
    return g;
  }

  // Membre effilé (capsule) de (ax, ay) à (bx, by), largeurs wa / wb
  function limb(ctx, ax, ay, bx, by, wa, wb) {
    const a = Math.atan2(by - ay, bx - ax);
    const nx = Math.cos(a + Math.PI / 2);
    const ny = Math.sin(a + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(ax + nx * wa, ay + ny * wa);
    ctx.lineTo(bx + nx * wb, by + ny * wb);
    ctx.arc(bx, by, wb, a + Math.PI / 2, a - Math.PI / 2, true);
    ctx.lineTo(ax - nx * wa, ay - ny * wa);
    ctx.arc(ax, ay, wa, a - Math.PI / 2, a + Math.PI / 2, true);
    ctx.closePath();
  }

  // Articulation à deux segments (genou, coude) : renvoie le point du milieu. bend = 1 ou -1 (sens du pli)
  function ik(ax, ay, bx, by, l1, l2, bend = 1) {
    const dx = bx - ax;
    const dy = by - ay;
    const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
    const a = Math.atan2(dy, dx);
    const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * Math.max(0.01, d)), -1, 1);
    const k = Math.acos(c);
    return [ax + Math.cos(a - bend * k) * l1, ay + Math.sin(a - bend * k) * l1];
  }

  // Pied d'un cycle de marche : phase (radians) → décalage avant/arrière et hauteur levée
  function stepFoot(phase, stride, liftH) {
    return [Math.sin(phase) * stride, -Math.max(0, Math.cos(phase)) * liftH];
  }

  // État d'animation commun à tous les boss
  function anim(o, stride = 70) {
    const t = (o.t || 0) / 1000;
    const move = clamp(o.move || 0);
    const atk = o.atk != null ? clamp(o.atk) : null;
    const cast = o.cast && o.cast.kind ? { kind: o.cast.kind, p: clamp(o.cast.p || 0), loot: o.cast.loot } : null;
    return {
      t, move, atk, cast,
      swing: clamp(o.swing || 0),
      walk: ((o.walk || 0) / stride) * TAU, // phase du pas
      dying: o.dying ? clamp(o.dying) : 0,
      phase: o.phase || 0,
      enraged: !!o.enraged,
      flash: clamp(o.flash || 0),
      seed: o.seed || 0,
    };
  }

  /*
   * Avancement d'une attaque au corps à corps : renvoie { wind, hit, rec } (élan, impact, retour), chacun de 0 à 1.
   * Sans atk (anciens appels qui ne donnent que swing), on part du « bossu » de swing.
   */
  function strike(A, windEnd = 0.42, hitEnd = 0.58) {
    if (A.atk != null && A.atk > 0) {
      const k = A.atk;
      return { wind: smooth(seg(k, 0, windEnd)), hit: easeIn(seg(k, windEnd, hitEnd)), rec: smooth(seg(k, hitEnd, 1)), k };
    }
    const s = A.swing;
    return { wind: smooth(s * 1.4), hit: smooth((s - 0.55) / 0.45), rec: 0, k: s };
  }

  // Étoiles qui tournent au-dessus de la tête (étourdi, KO)
  function dizzy(ctx, x, y, t, r = 18, n = 3, color = '#ffe14a') {
    ctx.save();
    for (let i = 0; i < n; i++) {
      const a = t * 4 + (i / n) * TAU;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r * 0.32;
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(90,60,0,.8)';
      ctx.lineWidth = 1;
      star(ctx, px, py, 5, 2.2);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function star(ctx, x, y, R, r, n = 5, rot = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i / (n * 2)) * TAU;
      const rad = i % 2 ? r : R;
      if (i) ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      else ctx.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    ctx.closePath();
  }

  // Nuage de poussière (impact au sol) : k de 0 à 1
  function dust(ctx, x, y, k, w = 60, color = '#c9b89a') {
    if (k <= 0 || k >= 1) return;
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI + Math.PI;
      const d = w * (0.3 + easeOut(k) * 0.9) * (0.7 + hash(i) * 0.5);
      const px = x + Math.cos(a) * d * 1.3;
      const py = y + Math.sin(a) * d * 0.35;
      ctx.fillStyle = rgba(color, 0.55 * (1 - k));
      ctx.beginPath(); ctx.arc(px, py, 6 + k * 16 * (0.6 + hash(i + 9) * 0.6), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Particules qui montent (braises, vapeur, flocons…) : déterministes à partir du temps
  function rising(ctx, t, n, fn) {
    for (let i = 0; i < n; i++) {
      const k = (t * (0.35 + hash(i) * 0.3) + hash(i + 31)) % 1;
      fn(k, i, hash(i + 7) * 2 - 1);
    }
  }

  // Point d'une courbe de Bézier cubique (p = [x, y])
  function bez(p0, p1, p2, p3, u) {
    const a = 1 - u;
    return [
      a * a * a * p0[0] + 3 * a * a * u * p1[0] + 3 * a * u * u * p2[0] + u * u * u * p3[0],
      a * a * a * p0[1] + 3 * a * a * u * p1[1] + 3 * a * u * u * p2[1] + u * u * u * p3[1],
    ];
  }

  /*
   * Chaîne de cercles (cou, queue, corps segmenté) : contour d'abord, puis remplissage, pour une forme lisse.
   * pos(u) → [x, y], rad(u) → rayon, fill : couleur ou fonction (u) → couleur. Renvoie les points.
   */
  function chain(ctx, n, pos, rad, fill, out, lw = 2.5) {
    const P = [];
    for (let i = 0; i <= n; i++) { const u = i / n; const [x, y] = pos(u); P.push([x, y, rad(u), u]); }
    if (out) {
      ctx.fillStyle = out;
      for (const [x, y, r] of P) { ctx.beginPath(); ctx.arc(x, y, r + lw, 0, TAU); ctx.fill(); }
    }
    for (const [x, y, r, u] of P) {
      ctx.fillStyle = typeof fill === 'function' ? fill(u) : fill;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
    return P;
  }

  const U = { TAU, bez, chain, clamp, lerp, smooth, easeIn, easeOut, back, seg, hash, shade, mix, rgba, palette, rr, fillStroke, ellipse, shadow, glow, volume, limb, ik, stepFoot, anim, strike, dizzy, star, dust, rising };
  const BossArt = { util: U };
  window.BossArt = BossArt;
  // Chaque boss s'enregistre dans BossArt (fichiers boss-*.js ou plus bas dans ce fichier)
  window.BossArtUtil = U;
})();

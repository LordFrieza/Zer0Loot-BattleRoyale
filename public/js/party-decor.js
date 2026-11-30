/*
 * Looteur-Party : décors des 10 mini-jeux (repère 1280 × 720 de l'arène).
 *   PartyDecor.background(ctx, game) : fond fixe, dessiné une fois puis mis en cache à la définition du canvas ;
 *   PartyDecor.under(ctx, game, t, p) : ambiance animée sous les joueurs (lumières, eau, flammes…) ;
 *   PartyDecor.over(ctx, game, t, p) : ce qui passe devant (pétales, poussière, brume).
 * Chargé avant party-draw.js. Utilise les globales : Rules, drawMonster (facultatif).
 */
(function () {
  const W = 1280;
  const H = 720;
  const P = Rules.PARTY;
  const F = P.field;
  const TAU = Math.PI * 2;

  // tirage reproductible (le décor est le même à chaque fois)
  function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function grad(g, y0, y1, stops) {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([k, c]) => gr.addColorStop(k, c));
    return gr;
  }
  function speckle(g, x, y, w, h, n, colors, r, rand) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[Math.floor(rand() * colors.length)];
      g.beginPath(); g.arc(x + rand() * w, y + rand() * h, r * (0.4 + rand()), 0, TAU); g.fill();
    }
  }
  function emoji(g, e, x, y, size) {
    g.save(); g.font = `${size}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, x, y); g.restore();
  }
  function text(g, s, x, y, size, color, stroke = 'rgba(0,0,0,.6)', font = '900') {
    g.save(); g.font = `${font} ${size}px "Segoe UI", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (stroke) { g.lineWidth = Math.max(2, size / 6); g.strokeStyle = stroke; g.strokeText(s, x, y); }
    g.fillStyle = color; g.fillText(s, x, y); g.restore();
  }
  // Sapin vu de dessus (étoile de branches), un peu de neige si `snow`
  function pine(g, x, y, r, rand, snow) {
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + 6, y + 8, r, r * 0.8, 0, 0, TAU); g.fill();
    for (const [k, c] of [[1, '#1f5a2e'], [0.75, '#2a7a3c'], [0.48, '#3a9a4c']]) {
      g.fillStyle = c; g.beginPath();
      for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + rand() * 0.2; const rr2 = r * k * (i % 2 ? 0.7 : 1); g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
      g.closePath(); g.fill();
    }
    if (snow) speckle(g, x - r * 0.7, y - r * 0.7, r * 1.4, r * 1.4, 10, ['rgba(255,255,255,.85)'], 3, rand);
  }
  // Arbre feuillu vu de dessus
  function bush(g, x, y, r, rand, colors = ['#2f6e2a', '#3c8a34', '#4ea33f']) {
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(x + 5, y + 7, r, r * 0.85, 0, 0, TAU); g.fill();
    colors.forEach((c, k) => {
      g.fillStyle = c;
      for (let i = 0; i < 5; i++) { const a = rand() * TAU; const d = r * 0.35 * (1 - k * 0.3); g.beginPath(); g.arc(x + Math.cos(a) * d - k * 3, y + Math.sin(a) * d - k * 3, r * (0.62 - k * 0.12), 0, TAU); g.fill(); }
    });
  }
  function crate(g, x, y, w, h, color = '#a0703c') {
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x + 5, y + 6, w, h);
    g.fillStyle = color; g.fillRect(x, y, w, h);
    g.strokeStyle = '#5a3a1a'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    g.lineWidth = 2;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x, y + (h * i) / 4); g.lineTo(x + w, y + (h * i) / 4); g.stroke(); }
    g.lineWidth = 4; g.beginPath(); g.moveTo(x + 4, y + 4); g.lineTo(x + w - 4, y + h - 4); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, y + 3, w - 6, 4);
  }

  // ---------- Fonds fixes ----------
  const PAINT = {
    // Laboratoire : plaques de métal rivetées, bandes de danger, émetteurs de lasers, consoles
    lasers(g) {
      const rand = rng(11);
      g.fillStyle = grad(g, 0, H, [[0, '#120a20'], [1, '#05030a']]); g.fillRect(0, 0, W, H);
      // mur du haut : panneaux et consoles
      g.fillStyle = grad(g, 0, F.y0, [[0, '#2a2a3e'], [1, '#191928']]); g.fillRect(0, 0, W, F.y0);
      for (let x = 0; x < W; x += 128) { g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, 0, 3, F.y0); g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x + 3, 0, 2, F.y0); }
      for (const x of [380, 560, 740, 920]) {
        g.fillStyle = '#0d0d18'; rr(g, x, 18, 130, 58, 6); g.fill();
        g.strokeStyle = '#3a3a58'; g.lineWidth = 3; g.stroke();
        g.fillStyle = '#0a2238'; g.fillRect(x + 8, 24, 114, 38);
      }
      // murs latéraux : tuyaux
      for (const x of [8, 30, W - 50, W - 28]) {
        g.fillStyle = grad(g, 0, 0, [[0, '#555']]); g.fillStyle = '#3a3a4e'; g.fillRect(x, F.y0, 18, H - F.y0);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 3, F.y0, 4, H - F.y0);
        for (let y = F.y0 + 40; y < H; y += 140) { g.fillStyle = '#5a5a70'; g.fillRect(x - 3, y, 24, 10); }
      }
      // sol : plaques de 80 px
      g.save(); rr(g, F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0, 10); g.clip();
      for (let y = F.y0; y < F.y1; y += 80) {
        for (let x = F.x0; x < F.x1; x += 80) {
          const v = 30 + Math.floor(rand() * 8);
          g.fillStyle = `rgb(${v},${v},${v + 18})`; g.fillRect(x, y, 80, 80);
          g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x, y, 80, 3); g.fillRect(x, y, 3, 80);
          g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x, y + 77, 80, 3); g.fillRect(x + 77, y, 3, 80);
          g.fillStyle = '#56567a';
          for (const [a, b] of [[8, 8], [72, 8], [8, 72], [72, 72]]) { g.beginPath(); g.arc(x + a, y + b, 2.6, 0, TAU); g.fill(); }
          if (rand() < 0.12) { // grille d'aération
            g.fillStyle = '#15151f'; g.fillRect(x + 18, y + 26, 44, 28);
            g.fillStyle = '#3a3a52'; for (let k = 0; k < 6; k++) g.fillRect(x + 20, y + 29 + k * 4, 40, 2);
          }
        }
      }
      g.restore();
      // bandes de danger le long des bords
      g.save(); rr(g, F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0, 10); g.clip();
      const stripe = (x, y, w, h) => {
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        g.fillStyle = '#1a1a1a'; g.fillRect(x, y, w, h); g.fillStyle = '#e8b818';
        for (let k = -40; k < Math.max(w, h) + 40; k += 24) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k + 12, y); g.lineTo(x + k + 12 - h, y + h); g.lineTo(x + k - h, y + h); g.closePath(); g.fill(); }
        g.restore();
      };
      stripe(F.x0, F.y0, F.x1 - F.x0, 12); stripe(F.x0, F.y1 - 12, F.x1 - F.x0, 12);
      g.restore();
      g.strokeStyle = '#ff3b5c'; g.globalAlpha = 0.5; g.lineWidth = 2; rr(g, F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0, 10); g.stroke(); g.globalAlpha = 1;
      // émetteurs (boîtiers le long du bord)
      for (let x = F.x0 + 60; x < F.x1; x += 120) { g.fillStyle = '#2c2c40'; rr(g, x - 14, F.y0 - 16, 28, 16, 4); g.fill(); rr(g, x - 14, F.y1, 28, 16, 4); g.fill(); }
      for (let y = F.y0 + 60; y < F.y1; y += 120) { g.fillStyle = '#2c2c40'; rr(g, F.x0 - 16, y - 14, 16, 28, 4); g.fill(); rr(g, F.x1, y - 14, 16, 28, 4); g.fill(); }
    },

    // Atelier : mur en planches avec étagères de jouets, guirlande, parquet ; goulotte d'arrivée à gauche
    tri(g) {
      const rand = rng(21);
      // parquet
      g.fillStyle = '#6a4424'; g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 26) {
        let x = -rand() * 120;
        while (x < W) {
          const w = 120 + rand() * 120;
          const v = rand();
          g.fillStyle = `hsl(28, ${38 + v * 12}%, ${26 + v * 10}%)`; g.fillRect(x, y, w - 2, 24);
          g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(x, y, w - 2, 3);
          g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + w - 2, y, 2, 24);
          x += w;
        }
      }
      // mur du haut
      g.fillStyle = '#4a2c18'; g.fillRect(0, 0, W, 92);
      for (let x = 0; x < W; x += 34) { g.fillStyle = `hsl(25, 40%, ${22 + rand() * 8}%)`; g.fillRect(x, 0, 32, 92); }
      g.fillStyle = '#2a170a'; g.fillRect(0, 88, W, 8);
      // étagères de cadeaux et jouets
      for (const sy of [28, 70]) {
        g.fillStyle = '#8a5a2e'; g.fillRect(350, sy, 560, 7);
        for (let x = 360; x < 900; x += 34 + rand() * 20) {
          const h = 14 + rand() * 12;
          g.fillStyle = ['#e8343a', '#3a9a4c', '#3a7ae8', '#e8b818', '#b04ae8'][Math.floor(rand() * 5)];
          g.fillRect(x, sy - h, 22, h);
          g.fillStyle = '#fff3c0'; g.fillRect(x + 9, sy - h, 4, h); g.fillRect(x, sy - h / 2 - 2, 22, 4);
        }
      }
      // fenêtre enneigée
      for (const wx of [70, 1080]) {
        g.fillStyle = '#2a170a'; g.fillRect(wx, 12, 130, 70);
        g.fillStyle = grad(g, 16, 78, [[0, '#1a2a5a'], [1, '#5a7ab8']]); g.fillRect(wx + 6, 16, 118, 62);
        speckle(g, wx + 6, 16, 118, 62, 30, ['rgba(255,255,255,.9)'], 1.6, rand);
        g.fillStyle = '#fff'; g.fillRect(wx + 6, 70, 118, 8);
        g.fillStyle = '#2a170a'; g.fillRect(wx + 63, 16, 4, 62); g.fillRect(wx + 6, 45, 118, 4);
      }
      // goulotte (les objets arrivent par la gauche) et grosse pile de paquets
      g.fillStyle = '#3a3a48'; rr(g, 214, 96, 40, H - 110, 12); g.fill();
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(220, 100, 6, H - 120);
      for (let i = 0; i < 9; i++) {
        const x = 20 + rand() * 170; const y = 560 + rand() * 120; const s = 26 + rand() * 22;
        g.fillStyle = ['#e8343a', '#3a9a4c', '#3a7ae8', '#e8b818', '#b04ae8', '#ff7ad9'][i % 6]; g.fillRect(x, y, s, s * 0.8);
        g.fillStyle = '#fff3c0'; g.fillRect(x + s / 2 - 2, y, 4, s * 0.8); g.fillRect(x, y + s * 0.4 - 2, s, 4);
      }
      // enseigne
      g.fillStyle = '#3a2210'; g.fillRect(560, 0, 6, 20); g.fillRect(714, 0, 6, 20);
      g.fillStyle = '#c8a060'; rr(g, 520, 18, 240, 52, 10); g.fill(); g.strokeStyle = '#5a3a1a'; g.lineWidth = 5; g.stroke();
      text(g, '🎁 ATELIER DE TRI 👾', 640, 44, 22, '#5a2a0a', null);
    },

    // Arène de sable : tribunes et spectateurs, mur de pierre, torches
    boule(g) {
      const rand = rng(31);
      g.fillStyle = '#5a3a2a'; g.fillRect(0, 0, W, H);
      // tribunes
      for (let row = 0; row < 4; row++) {
        const y = 6 + row * 22;
        g.fillStyle = row % 2 ? '#7a5a44' : '#6a4a36'; g.fillRect(0, y, W, 22);
      }
      for (let x = 0; x < 60; x += 1) { /* (rangées latérales) */ }
      g.fillStyle = '#6a4a36'; g.fillRect(0, F.y0, F.x0 - 10, H - F.y0); g.fillRect(F.x1 + 10, F.y0, W - F.x1 - 10, H - F.y0);
      // mur de pierre
      g.fillStyle = '#8a7a6a'; rr(g, F.x0 - 14, F.y0 - 14, F.x1 - F.x0 + 28, F.y1 - F.y0 + 28, 22); g.fill();
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},.12)`; const a = rand(); const side = Math.floor(rand() * 4); const x = side < 2 ? F.x0 - 14 + a * (F.x1 - F.x0 + 28) : side === 2 ? F.x0 - 14 : F.x1; const y = side >= 2 ? F.y0 - 14 + a * (F.y1 - F.y0 + 28) : side === 0 ? F.y0 - 14 : F.y1; g.fillRect(x, y, 14, 14); }
      // sable
      g.save(); rr(g, F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0, 14); g.clip();
      g.fillStyle = grad(g, F.y0, F.y1, [[0, '#e2c48a'], [1, '#cfae70']]); g.fillRect(F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0);
      speckle(g, F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0, 900, ['rgba(140,100,50,.25)', 'rgba(255,240,200,.35)', 'rgba(120,80,40,.18)'], 2.2, rand);
      // traces circulaires de râteau
      g.strokeStyle = 'rgba(150,110,60,.18)'; g.lineWidth = 2;
      for (let r = 60; r < 700; r += 26) { g.beginPath(); g.arc(640, 395, r, 0, TAU); g.stroke(); }
      // anciennes marques de la boule
      for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(110,70,30,.25)'; g.lineWidth = 10; g.beginPath(); const x = F.x0 + rand() * 1100; const y = F.y0 + rand() * 560; g.moveTo(x, y); g.quadraticCurveTo(x + 120, y + rand() * 160 - 80, x + 260, y + rand() * 120 - 60); g.stroke(); }
      g.restore();
      // torches aux coins
      for (const [x, y] of [[F.x0 - 7, F.y0 - 7], [F.x1 + 7, F.y0 - 7], [F.x0 - 7, F.y1 + 7], [F.x1 + 7, F.y1 + 7]]) { g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(x, y, 12, 0, TAU); g.fill(); }
      // bannières
      for (const x of [200, 640, 1080]) { g.fillStyle = '#7a1a3a'; g.beginPath(); g.moveTo(x - 24, 0); g.lineTo(x + 24, 0); g.lineTo(x + 24, 80); g.lineTo(x, 66); g.lineTo(x - 24, 80); g.closePath(); g.fill(); emoji(g, '🦔', x, 34, 26); }
    },

    // Cuisine : carrelage, mur à étagères, plans de travail, cageots, fourneaux, comptoir de service
    cuisine(g) {
      const rand = rng(41);
      const C = P.games.cuisine;
      const L = C.layout;
      g.fillStyle = '#2a1a10'; g.fillRect(0, 0, W, H);
      // carrelage
      for (let y = F.y0; y < F.y1; y += 40) for (let x = F.x0; x < F.x1; x += 40) {
        const dark = ((x - F.x0) / 40 + (y - F.y0) / 40) % 2;
        g.fillStyle = dark ? '#c66a4a' : '#efe4cf'; g.fillRect(x, y, 40, 40);
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 3, y + 3, 14, 3);
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y + 38, 40, 2); g.fillRect(x + 38, y, 2, 40);
      }
      // mur du haut : faïence blanche, étagère, casseroles
      g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, W, F.y0);
      for (let y = 0; y < F.y0; y += 16) for (let x = (y / 16) % 2 ? -12 : 0; x < W; x += 24) { g.strokeStyle = 'rgba(0,0,0,.08)'; g.strokeRect(x + 0.5, y + 0.5, 24, 16); }
      g.fillStyle = '#7a4a2a'; g.fillRect(0, 88, W, 12);
      for (const [x, s] of [[150, 26], [230, 20], [960, 24], [1040, 30], [1120, 20]]) {
        g.fillStyle = '#6a6a72'; g.beginPath(); g.arc(x, 40, s, 0, TAU); g.fill();
        g.fillStyle = '#9a9aa2'; g.beginPath(); g.arc(x - 4, 36, s * 0.7, 0, TAU); g.fill();
        g.strokeStyle = '#333'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 40 - s); g.lineTo(x, 6); g.stroke();
      }
      // côtés : plans de travail
      g.fillStyle = '#8a8a96'; g.fillRect(0, F.y0, F.x0, H - F.y0); g.fillRect(F.x1, F.y0, W - F.x1, H - F.y0);
      // cageots d'ingrédients
      for (const c of L.crates) {
        crate(g, c.x - 46, c.y - 38, 92, 76, '#b07a42');
        g.fillStyle = 'rgba(40,20,0,.55)'; g.fillRect(c.x - 40, c.y - 32, 80, 52);
        for (let k = 0; k < 6; k++) emoji(g, C.ingredients[c.id], c.x - 26 + (k % 3) * 26, c.y - 18 + Math.floor(k / 3) * 22, 22);
        g.fillStyle = '#fff3d6'; rr(g, c.x - 36, c.y + 24, 72, 18, 4); g.fill();
        text(g, c.id === 'viande' ? 'VIANDE' : c.id.toUpperCase(), c.x, c.y + 33, 11, '#5a3a1a', null, '800');
      }
      // fourneaux
      for (const gr of L.grills) {
        g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, gr.x - 58, gr.y - 38, 122, 88, 10); g.fill();
        g.fillStyle = '#2a2a30'; rr(g, gr.x - 60, gr.y - 44, 120, 88, 10); g.fill();
        g.fillStyle = '#44444e'; rr(g, gr.x - 52, gr.y - 36, 104, 64, 6); g.fill();
        g.strokeStyle = '#8a8a96'; g.lineWidth = 3;
        for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(gr.x - 46, gr.y - 4 + k * 8); g.lineTo(gr.x + 46, gr.y - 4 + k * 8); g.stroke(); }
        for (const dx of [-30, -10, 10, 30]) { g.fillStyle = '#c8c8d0'; g.beginPath(); g.arc(gr.x + dx, gr.y + 36, 4, 0, TAU); g.fill(); }
      }
      // plans de marbre et assiettes
      for (const pl of L.plates) {
        g.fillStyle = 'rgba(0,0,0,.3)'; rr(g, pl.x - 62, pl.y - 34, 130, 84, 10); g.fill();
        g.fillStyle = '#e8e8ee'; rr(g, pl.x - 64, pl.y - 40, 128, 84, 10); g.fill();
        g.strokeStyle = 'rgba(120,120,140,.35)'; g.lineWidth = 1.5;
        for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(pl.x - 60, pl.y - 30 + rand() * 60); g.bezierCurveTo(pl.x - 20, pl.y - 40 + rand() * 80, pl.x + 20, pl.y - 40 + rand() * 80, pl.x + 60, pl.y - 30 + rand() * 60); g.stroke(); }
        g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(pl.x, pl.y, 46, 28, 0, 0, TAU); g.fill();
        g.strokeStyle = '#c8d8f0'; g.lineWidth = 3; g.beginPath(); g.ellipse(pl.x, pl.y, 38, 22, 0, 0, TAU); g.stroke();
      }
      // poubelle
      const T = L.trash;
      g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(T.x + 4, T.y + 8, 34, 30, 0, 0, TAU); g.fill();
      g.fillStyle = '#5a6a5a'; g.beginPath(); g.arc(T.x, T.y, 32, 0, TAU); g.fill();
      g.fillStyle = '#7a8a7a'; g.beginPath(); g.arc(T.x, T.y, 26, 0, TAU); g.fill();
      g.fillStyle = '#4a5a4a'; g.fillRect(T.x - 12, T.y - 4, 24, 8);
      // comptoir de service
      const Wn = L.window;
      g.fillStyle = '#5a3a6a'; rr(g, Wn.x - 60, Wn.y - 110, 120, 220, 12); g.fill();
      g.fillStyle = '#c8a050'; rr(g, Wn.x - 52, Wn.y - 100, 104, 200, 8); g.fill();
      g.fillStyle = '#e8c878'; g.fillRect(Wn.x - 52, Wn.y - 100, 104, 10);
      text(g, 'SERVICE', Wn.x, Wn.y - 76, 15, '#fff6d0', 'rgba(60,20,40,.9)');
      emoji(g, '🛎️', Wn.x, Wn.y - 10, 42);
      text(g, '⬅ les plats ici', Wn.x, Wn.y + 70, 11, '#5a3a1a', null, '800');
    },

    // Lac gelé : rives enneigées, sapins, eau sombre sous la glace
    sol(g) {
      const rand = rng(51);
      const S = P.games.sol;
      const gx1 = S.x0 + S.cols * S.tile; const gy1 = S.y0 + S.rows * S.tile;
      // neige
      g.fillStyle = grad(g, 0, H, [[0, '#eaf4ff'], [1, '#cfe2f6']]); g.fillRect(0, 0, W, H);
      speckle(g, 0, 0, W, H, 260, ['rgba(160,190,230,.35)', 'rgba(255,255,255,.9)'], 4, rand);
      // eau
      g.fillStyle = grad(g, S.y0, gy1, [[0, '#0a2a4a'], [1, '#04121f']]);
      rr(g, S.x0 - 10, S.y0 - 10, gx1 - S.x0 + 20, gy1 - S.y0 + 20, 26); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 6; g.stroke();
      // rochers et sapins autour
      for (let i = 0; i < 22; i++) {
        const top = i < 11;
        const x = 40 + rand() * 1200; const y = top ? 22 + rand() * 70 : gy1 + 20 + rand() * 20;
        if (rand() < 0.35) { g.fillStyle = '#8a96a6'; g.beginPath(); g.ellipse(x, y, 18, 12, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - 3, y - 5, 12, 5, 0, 0, TAU); g.fill(); } else pine(g, x, y, 24 + rand() * 14, rand, true);
      }
      for (const x of [30, 1250]) for (let y = 150; y < 650; y += 90) pine(g, x + (rand() - 0.5) * 20, y + rand() * 40, 26, rand, true);
    },

    // Place du marché : pavés, étals, fontaine, caisses, tapis roulants, chemins
    patate(g) {
      const rand = rng(61);
      const L = P.games.patate.layout;
      g.fillStyle = '#6a5a4a'; g.fillRect(0, 0, W, H);
      // pavés
      for (let y = 0; y < H; y += 22) for (let x = (y / 22) % 2 ? -14 : 0; x < W; x += 28) {
        const v = rand();
        g.fillStyle = `hsl(30, ${10 + v * 10}%, ${36 + v * 14}%)`; rr(g, x + 1, y + 1, 26, 20, 6); g.fill();
        g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 4, y + 3, 16, 3);
      }
      // étals du marché en haut
      for (let i = 0; i < 6; i++) {
        const x = 40 + i * 205; const c = ['#e8343a', '#3a7ae8', '#3a9a4c', '#e8b818', '#b04ae8', '#ff8a3a'][i];
        g.fillStyle = '#5a3a1a'; g.fillRect(x, 40, 170, 50);
        for (let k = 0; k < 7; k++) { g.fillStyle = k % 2 ? '#fff6e0' : c; g.fillRect(x + k * 24.3, 8, 24.3, 34); }
        g.fillStyle = c; for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(x + 12 + k * 24.3, 42, 12, 0, Math.PI); g.fill(); }
        for (let k = 0; k < 6; k++) emoji(g, ['🍎', '🧀', '🥖', '🐟', '🍇', '🥕'][(i + k) % 6], x + 18 + k * 27, 72, 18);
      }
      // chemins pavés (plus rapides)
      for (const r of L.paths) {
        g.fillStyle = '#d8c8a0'; rr(g, r.x, r.y, r.w, r.h, 8); g.fill();
        g.strokeStyle = '#a89870'; g.lineWidth = 2;
        if (r.w > r.h) for (let x = r.x + 20; x < r.x + r.w; x += 20) { g.beginPath(); g.moveTo(x, r.y + 2); g.lineTo(x, r.y + r.h - 2); g.stroke(); } else for (let y = r.y + 20; y < r.y + r.h; y += 20) { g.beginPath(); g.moveTo(r.x + 2, y); g.lineTo(r.x + r.w - 2, y); g.stroke(); }
      }
      // tapis roulants (base ; les chevrons défilent dans under)
      for (const b of L.belts) {
        g.fillStyle = 'rgba(0,0,0,.35)'; rr(g, b.x + 4, b.y + 6, b.w, b.h, 10); g.fill();
        g.fillStyle = '#7a7a88'; rr(g, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 12); g.fill();
        g.fillStyle = '#262630'; rr(g, b.x, b.y, b.w, b.h, 8); g.fill();
        g.fillStyle = '#c8c8d0';
        if (b.dx) for (let x = b.x + 10; x < b.x + b.w; x += 40) { g.beginPath(); g.arc(x, b.y - 2, 3, 0, TAU); g.arc(x, b.y + b.h + 2, 3, 0, TAU); g.fill(); } else for (let y = b.y + 10; y < b.y + b.h; y += 40) { g.beginPath(); g.arc(b.x - 2, y, 3, 0, TAU); g.arc(b.x + b.w + 2, y, 3, 0, TAU); g.fill(); }
      }
      // caisses et fontaine
      for (const r of L.blocks) {
        if (r.w === r.h && r.w > 80) {
          const cx = r.x + r.w / 2; const cy = r.y + r.h / 2;
          g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(cx + 5, cy + 7, r.w / 2 + 4, 0, TAU); g.fill();
          g.fillStyle = '#9a9aa6'; g.beginPath(); g.arc(cx, cy, r.w / 2 + 4, 0, TAU); g.fill();
          g.fillStyle = '#c8c8d0'; g.beginPath(); g.arc(cx, cy, r.w / 2 - 4, 0, TAU); g.fill();
          g.fillStyle = '#3a8ad8'; g.beginPath(); g.arc(cx, cy, r.w / 2 - 12, 0, TAU); g.fill();
          g.fillStyle = '#9a9aa6'; g.beginPath(); g.arc(cx, cy, 12, 0, TAU); g.fill();
        } else if (rand() < 0.5) crate(g, r.x, r.y, r.w, r.h);
        else { // botte de foin
          g.fillStyle = 'rgba(0,0,0,.3)'; rr(g, r.x + 5, r.y + 6, r.w, r.h, 10); g.fill();
          g.fillStyle = '#e0b84a'; rr(g, r.x, r.y, r.w, r.h, 10); g.fill();
          g.strokeStyle = '#b08a2a'; g.lineWidth = 1.5;
          for (let k = 0; k < 14; k++) { g.beginPath(); const x = r.x + 4 + rand() * (r.w - 8); g.moveTo(x, r.y + 4); g.lineTo(x + rand() * 8 - 4, r.y + r.h - 4); g.stroke(); }
          g.strokeStyle = '#7a4a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(r.x + r.w * 0.3, r.y); g.lineTo(r.x + r.w * 0.3, r.y + r.h); g.moveTo(r.x + r.w * 0.7, r.y); g.lineTo(r.x + r.w * 0.7, r.y + r.h); g.stroke();
        }
      }
      // tonneaux et fleurs sur les côtés
      for (const [x, y] of [[100, 420], [1180, 420], [110, 660], [1170, 660], [100, 140], [1180, 140]]) {
        g.fillStyle = '#7a4a22'; g.beginPath(); g.arc(x, y, 20, 0, TAU); g.fill();
        g.strokeStyle = '#3a2a1a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 14, 0, TAU); g.stroke();
      }
    },

    // Temple : dalles de pierre, grand cercle gravé, colonnes, socles des runes
    runes(g) {
      const rand = rng(71);
      g.fillStyle = '#16122a'; g.fillRect(0, 0, W, H);
      // dalles
      for (let y = F.y0 - 10; y < F.y1 + 10; y += 70) for (let x = F.x0 - 10; x < F.x1 + 10; x += 90) {
        const v = rand();
        g.fillStyle = `hsl(250, ${10 + v * 8}%, ${16 + v * 7}%)`; g.fillRect(x + 2, y + 2, 86, 66);
        g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(x + 2, y + 2, 86, 4);
        if (rand() < 0.25) { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 10 + rand() * 30, y + 6); g.lineTo(x + 30 + rand() * 30, y + 40); g.lineTo(x + 20 + rand() * 50, y + 64); g.stroke(); }
        if (rand() < 0.15) { g.fillStyle = 'rgba(60,140,70,.35)'; g.beginPath(); g.arc(x + rand() * 80, y + rand() * 60, 6 + rand() * 8, 0, TAU); g.fill(); }
      }
      // grand cercle gravé
      g.strokeStyle = 'rgba(154,123,255,.25)'; g.lineWidth = 4;
      for (const r of [240, 200]) { g.beginPath(); g.arc(640, 405, r, 0, TAU); g.stroke(); }
      g.lineWidth = 2;
      for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.beginPath(); g.moveTo(640 + Math.cos(a) * 205, 405 + Math.sin(a) * 205); g.lineTo(640 + Math.cos(a) * 235, 405 + Math.sin(a) * 235); g.stroke(); }
      g.beginPath(); for (let i = 0; i <= 5; i++) { const a = (i * 2 / 5) * TAU - Math.PI / 2; g.lineTo(640 + Math.cos(a) * 190, 405 + Math.sin(a) * 190); } g.stroke();
      // mur du haut, colonnes
      g.fillStyle = grad(g, 0, F.y0, [[0, '#2a2240'], [1, '#1a1430']]); g.fillRect(0, 0, W, F.y0 - 8);
      for (let x = 40; x < W; x += 150) {
        g.fillStyle = '#4a4266'; g.fillRect(x, 0, 40, F.y0);
        g.fillStyle = '#5a5278'; g.fillRect(x - 6, F.y0 - 16, 52, 14); g.fillRect(x - 6, 0, 52, 12);
        g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 4; k++) g.fillRect(x + 6 + k * 9, 12, 3, F.y0 - 28);
      }
      // socles des runes
      for (const pad of P.games.runes.pads) {
        g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(pad.x + 6, pad.y + 8, P.games.runes.padRadius + 8, 0, TAU); g.fill();
        g.fillStyle = '#3a3456'; g.beginPath(); g.arc(pad.x, pad.y, P.games.runes.padRadius + 8, 0, TAU); g.fill();
        g.fillStyle = '#2a2444'; g.beginPath(); g.arc(pad.x, pad.y, P.games.runes.padRadius, 0, TAU); g.fill();
        g.strokeStyle = pad.color; g.globalAlpha = 0.45; g.lineWidth = 3;
        g.beginPath(); g.arc(pad.x, pad.y, P.games.runes.padRadius - 14, 0, TAU); g.stroke();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.beginPath(); g.moveTo(pad.x + Math.cos(a) * (P.games.runes.padRadius - 14), pad.y + Math.sin(a) * (P.games.runes.padRadius - 14)); g.lineTo(pad.x + Math.cos(a) * (P.games.runes.padRadius - 2), pad.y + Math.sin(a) * (P.games.runes.padRadius - 2)); g.stroke(); }
        g.globalAlpha = 1;
      }
      // braseros
      for (const [x, y] of [[100, 405], [1180, 405], [640, 660]]) { g.fillStyle = '#5a4a3a'; g.beginPath(); g.arc(x, y, 18, 0, TAU); g.fill(); g.fillStyle = '#2a1a0a'; g.beginPath(); g.arc(x, y, 12, 0, TAU); g.fill(); }
    },

    // Western : ciel, mesas, façades de la ville, cactus, sable
    duel(g) {
      const rand = rng(81);
      g.fillStyle = grad(g, 0, 330, [[0, '#ff7a3a'], [0.6, '#ffb070'], [1, '#ffd8a0']]); g.fillRect(0, 0, W, 330);
      g.fillStyle = '#fff4c0'; g.beginPath(); g.arc(1010, 210, 64, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,240,180,.25)'; g.beginPath(); g.arc(1010, 210, 100, 0, TAU); g.fill();
      // mesas lointaines
      g.fillStyle = '#c86a4a';
      g.beginPath(); g.moveTo(0, 290); g.lineTo(60, 290); g.lineTo(90, 220); g.lineTo(260, 220); g.lineTo(290, 290); g.lineTo(700, 290); g.lineTo(730, 240); g.lineTo(880, 240); g.lineTo(910, 290); g.lineTo(W, 290); g.lineTo(W, 330); g.lineTo(0, 330); g.closePath(); g.fill();
      g.fillStyle = 'rgba(120,40,30,.35)'; g.fillRect(90, 232, 170, 6); g.fillRect(730, 252, 150, 5);
      // façades de la ville
      const front = (x, w, h, color, sign) => {
        const y = 330 - h;
        g.fillStyle = color; g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(0,0,0,.18)'; for (let k = x; k < x + w; k += 12) g.fillRect(k, y, 2, h);
        g.fillStyle = '#4a2a14'; g.fillRect(x - 6, 330 - 46, w + 12, 8);
        for (let k = x; k <= x + w; k += w / 3) g.fillRect(k - 2, 330 - 40, 4, 40);
        g.fillStyle = '#2a1a0a'; g.fillRect(x + w / 2 - 14, 330 - 38, 28, 38);
        g.fillStyle = '#ffe08a'; g.fillRect(x + 10, y + 22, 18, 16); g.fillRect(x + w - 28, y + 22, 18, 16);
        g.fillStyle = '#f0e0c0'; g.fillRect(x + 10, y + 4, w - 20, 16);
        text(g, sign, x + w / 2, y + 12, 11, '#5a2a0a', null, '900');
      };
      front(40, 170, 110, '#a8703c', 'SALOON');
      front(240, 120, 90, '#8a5a34', 'BANQUE');
      front(900, 130, 100, '#9a6a3a', 'SHÉRIF');
      front(1060, 170, 120, '#b07a44', 'HÔTEL');
      // château d'eau
      g.fillStyle = '#6a4a2a'; g.fillRect(780, 200, 70, 50); for (const x of [784, 838]) g.fillRect(x, 250, 6, 80);
      g.fillStyle = '#5a3a1a'; g.beginPath(); g.moveTo(774, 200); g.lineTo(815, 176); g.lineTo(856, 200); g.closePath(); g.fill();
      // sol
      g.fillStyle = grad(g, 330, H, [[0, '#e0a868'], [1, '#a8703c']]); g.fillRect(0, 330, W, H - 330);
      speckle(g, 0, 330, W, H - 330, 500, ['rgba(120,70,30,.3)', 'rgba(255,230,180,.3)'], 2, rand);
      g.strokeStyle = 'rgba(110,60,20,.25)'; g.lineWidth = 3;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, 360 + i * 60 + rand() * 20); g.bezierCurveTo(400, 350 + i * 60, 800, 380 + i * 60, W, 360 + i * 60 + rand() * 20); g.stroke(); }
      // cactus
      const cactus = (x, y, s) => {
        g.fillStyle = '#3a7a3a'; g.strokeStyle = '#2a5a2a'; g.lineWidth = 2;
        rr(g, x - 8 * s, y - 70 * s, 16 * s, 70 * s, 8 * s); g.fill(); g.stroke();
        rr(g, x - 26 * s, y - 50 * s, 12 * s, 26 * s, 6 * s); g.fill(); g.stroke(); rr(g, x - 26 * s, y - 30 * s, 22 * s, 10 * s, 5 * s); g.fill();
        rr(g, x + 14 * s, y - 60 * s, 12 * s, 30 * s, 6 * s); g.fill(); g.stroke(); rr(g, x + 4 * s, y - 36 * s, 22 * s, 10 * s, 5 * s); g.fill();
      };
      cactus(120, 420, 1.1); cactus(1170, 450, 1.3); cactus(60, 680, 1.5); cactus(1230, 700, 1.4);
      for (let i = 0; i < 10; i++) { g.fillStyle = '#9a7a5a'; g.beginPath(); g.ellipse(rand() * W, 360 + rand() * 340, 6 + rand() * 8, 4 + rand() * 4, 0, 0, TAU); g.fill(); }
    },

    // Dohyo sur l'eau : plateforme en bois, poteaux, lanternes ; le cercle d'argile est dessiné à part (il rétrécit)
    sumo(g) {
      const rand = rng(91);
      const R0 = P.games.sumo.ring;
      g.fillStyle = grad(g, 0, H, [[0, '#0e3a5a'], [1, '#061a2e']]); g.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(60,160,120,.5)'; const x = rand() * W; const y = rand() * H; if (Math.hypot(x - R0.x, y - R0.y) < R0.r0 + 80) continue; g.beginPath(); g.arc(x, y, 10 + rand() * 10, 0.4, TAU - 0.2); g.lineTo(x, y); g.fill(); }
      // plateforme en planches
      g.save(); g.beginPath(); g.arc(R0.x, R0.y, R0.r0 + 46, 0, TAU); g.clip();
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 0, W, H);
      for (let y = R0.y - R0.r0 - 60; y < R0.y + R0.r0 + 60; y += 24) { g.fillStyle = `hsl(30, 40%, ${30 + rand() * 8}%)`; g.fillRect(0, y, W, 22); }
      g.restore();
      g.strokeStyle = '#3a2a14'; g.lineWidth = 8; g.beginPath(); g.arc(R0.x, R0.y, R0.r0 + 46, 0, TAU); g.stroke();
      // poteaux et lanternes aux quatre coins
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2;
        const x = R0.x + Math.cos(a) * (R0.r0 + 40); const y = R0.y + Math.sin(a) * (R0.r0 + 40);
        g.fillStyle = ['#2a6aca', '#e8343a', '#f2f2f2', '#2a2a2a'][i]; g.beginPath(); g.arc(x, y, 16, 0, TAU); g.fill();
        g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.arc(x - 4, y - 4, 6, 0, TAU); g.fill();
      }
      // vagues claires
      g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2;
      for (let r = R0.r0 + 80; r < 900; r += 50) { g.beginPath(); g.arc(R0.x, R0.y, r, 0, TAU); g.stroke(); }
    },

    // Plaine : herbe, route, forêt à droite, remparts et tours à gauche
    chateau(g) {
      const rand = rng(101);
      const C = P.games.chateau;
      g.fillStyle = grad(g, 0, H, [[0, '#4f8a3a'], [1, '#3a6e2a']]); g.fillRect(0, 0, W, H);
      speckle(g, 0, 0, W, H, 900, ['rgba(30,70,20,.3)', 'rgba(120,180,80,.3)'], 3, rand);
      for (let i = 0; i < 60; i++) { emoji(g, ['🌼', '🌸', '🌿'][Math.floor(rand() * 3)], C.wall + 40 + rand() * 1000, F.y0 + rand() * 580, 10 + rand() * 6); }
      // route vers la porte
      g.fillStyle = '#b8945a';
      g.beginPath(); g.moveTo(W, 330); g.bezierCurveTo(900, 300, 600, 460, C.wall, 360); g.lineTo(C.wall, 430); g.bezierCurveTo(600, 530, 900, 370, W, 410); g.closePath(); g.fill();
      speckle(g, C.wall, 330, W - C.wall, 140, 150, ['rgba(110,80,40,.35)'], 2, rand);
      // forêt d'où sortent les monstres
      for (let i = 0; i < 18; i++) bush(g, 1190 + rand() * 110, 90 + rand() * 640, 34 + rand() * 18, rand);
      for (let i = 0; i < 8; i++) bush(g, C.wall + 120 + rand() * 900, rand() < 0.5 ? 40 + rand() * 50 : 690 + rand() * 30, 26 + rand() * 12, rand);
      // remparts
      g.fillStyle = '#7a7a86'; g.fillRect(0, 0, C.wall, H);
      for (let y = 0; y < H; y += 26) for (let x = (y / 26) % 2 ? -18 : 0; x < C.wall; x += 36) { const v = rand(); g.fillStyle = `hsl(240, 5%, ${42 + v * 14}%)`; g.fillRect(x + 1, y + 1, 34, 24); }
      g.fillStyle = '#5a5a66'; g.fillRect(C.wall - 18, 0, 18, H);
      for (let y = 4; y < H; y += 36) { g.fillStyle = '#9a9aa6'; g.fillRect(C.wall - 18, y, 26, 22); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(C.wall + 4, y + 4, 6, 22); }
      // tours
      for (const y of [130, 395, 660]) {
        g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(C.wall - 40, y + 8, 56, 0, TAU); g.fill();
        g.fillStyle = '#8a8a96'; g.beginPath(); g.arc(C.wall - 46, y, 56, 0, TAU); g.fill();
        g.fillStyle = '#6a6a76'; for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; g.beginPath(); g.arc(C.wall - 46 + Math.cos(a) * 50, y + Math.sin(a) * 50, 9, 0, TAU); g.fill(); }
        g.fillStyle = '#a03030'; g.beginPath(); g.arc(C.wall - 46, y, 40, 0, TAU); g.fill();
        g.fillStyle = '#c84040'; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(C.wall - 46, y); g.arc(C.wall - 46, y, 40, (i / 8) * TAU, ((i + 0.5) / 8) * TAU); g.closePath(); g.fill(); }
      }
      // porte
      g.fillStyle = '#3a2a1a'; g.fillRect(C.wall - 22, 360, 24, 70);
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 2; for (let y = 364; y < 430; y += 8) { g.beginPath(); g.moveTo(C.wall - 22, y); g.lineTo(C.wall + 2, y); g.stroke(); }
    },
  };

  // ---------- Ambiance animée (sous les joueurs) ----------
  const UNDER = {
    lasers(ctx, t) {
      // écrans des consoles qui défilent, voyants
      for (const [i, x] of [380, 560, 740, 920].entries()) {
        ctx.save(); ctx.beginPath(); ctx.rect(x + 8, 24, 114, 38); ctx.clip();
        ctx.strokeStyle = 'rgba(60,220,255,.7)'; ctx.lineWidth = 2; ctx.beginPath();
        for (let k = 0; k <= 114; k += 6) ctx.lineTo(x + 8 + k, 43 + Math.sin(k / 9 + t / 300 + i) * 10 * Math.sin(t / 900 + i));
        ctx.stroke(); ctx.restore();
        ctx.fillStyle = Math.floor(t / 400 + i) % 2 ? '#3ddc5a' : '#ff3b5c'; ctx.beginPath(); ctx.arc(x + 118, 70, 3, 0, TAU); ctx.fill();
      }
      // lentilles des émetteurs qui pulsent
      const a = 0.4 + 0.4 * Math.sin(t / 200);
      ctx.fillStyle = `rgba(255,60,90,${a})`;
      for (let x = F.x0 + 60; x < F.x1; x += 120) { ctx.beginPath(); ctx.arc(x, F.y0 - 6, 4, 0, TAU); ctx.arc(x, F.y1 + 6, 4, 0, TAU); ctx.fill(); }
      for (let y = F.y0 + 60; y < F.y1; y += 120) { ctx.beginPath(); ctx.arc(F.x0 - 6, y, 4, 0, TAU); ctx.arc(F.x1 + 6, y, 4, 0, TAU); ctx.fill(); }
      // balayage d'un scanner au sol
      const sy = F.y0 + ((t / 12) % (F.y1 - F.y0));
      const gr = ctx.createLinearGradient(0, sy - 30, 0, sy);
      gr.addColorStop(0, 'rgba(60,200,255,0)'); gr.addColorStop(1, 'rgba(60,200,255,.06)');
      ctx.fillStyle = gr; ctx.fillRect(F.x0, sy - 30, F.x1 - F.x0, 30);
    },
    tri(ctx, t) {
      // guirlande lumineuse sur le mur
      for (let x = 20; x < W; x += 40) {
        const y = 92 + Math.sin(x / 80) * 4;
        const on = (Math.floor(t / 350) + x / 40) % 3 < 2;
        ctx.fillStyle = ['#ff4d4d', '#ffd34a', '#3ad0ff', '#7cff4f'][(x / 40) % 4];
        ctx.globalAlpha = on ? 1 : 0.3;
        ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    boule(ctx, t) {
      // la foule qui s'agite
      const rand = rng(33);
      for (let row = 0; row < 4; row++) for (let x = 12; x < W; x += 22) {
        const c = ['#ffcf9a', '#e0a070', '#a8704a', '#7a4a2a'][Math.floor(rand() * 4)];
        const hop = Math.max(0, Math.sin(t / 160 + x * 0.3 + row)) * 4;
        ctx.fillStyle = ['#e8343a', '#3a7ae8', '#3a9a4c', '#e8b818', '#b04ae8'][Math.floor(rand() * 5)];
        ctx.fillRect(x - 7, 20 + row * 22 - hop, 14, 10);
        ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, 16 + row * 22 - hop, 5, 0, TAU); ctx.fill();
      }
      // flammes des torches
      for (const [x, y] of [[F.x0 - 7, F.y0 - 7], [F.x1 + 7, F.y0 - 7], [F.x0 - 7, F.y1 + 7], [F.x1 + 7, F.y1 + 7]]) flame(ctx, x, y - 6, 1, t);
    },
    cuisine(ctx, t, p) {
      // feu sous les fourneaux qui cuisent
      const L = P.games.cuisine.layout;
      (p && p.grills || []).forEach((gr, i) => {
        if (!gr) return;
        const G = L.grills[i];
        for (let k = 0; k < 5; k++) { ctx.globalAlpha = 0.5; flame(ctx, G.x - 36 + k * 18, G.y + 26, 0.55, t + k * 70); }
        ctx.globalAlpha = 1;
      });
    },
    sol(ctx, t) {
      // reflets de l'eau sous la glace
      const S = P.games.sol;
      ctx.save(); ctx.beginPath(); ctx.rect(S.x0, S.y0, S.cols * S.tile, S.rows * S.tile); ctx.clip();
      ctx.strokeStyle = 'rgba(120,200,255,.18)'; ctx.lineWidth = 2;
      for (let i = 0; i < 18; i++) { const y = S.y0 + ((i * 37 + t / 40) % (S.rows * S.tile)); ctx.beginPath(); for (let x = S.x0; x <= S.x0 + S.cols * S.tile; x += 20) ctx.lineTo(x, y + Math.sin(x / 50 + t / 500 + i) * 5); ctx.stroke(); }
      ctx.restore();
    },
    patate(ctx, t, p) {
      // chevrons des tapis roulants qui défilent (dans le sens actuel : ils s'inversent toutes les 10 s)
      const flip = (p && p.flip) || 1;
      for (const b0 of P.games.patate.layout.belts) {
        const b = { ...b0, dx: b0.dx * flip, dy: b0.dy * flip };
        ctx.save(); rr(ctx, b.x, b.y, b.w, b.h, 8); ctx.clip();
        const len = b.dx ? b.w : b.h;
        const off = ((t / 1000) * b.v) % 40;
        ctx.strokeStyle = 'rgba(255,200,60,.55)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        for (let s = -40 + off; s < len + 40; s += 40) {
          const k = b.dx > 0 || b.dy > 0 ? s : len - s;
          ctx.beginPath();
          if (b.dx) { const x = b.x + k; const dir = b.dx; ctx.moveTo(x - 8 * dir, b.y + 12); ctx.lineTo(x + 6 * dir, b.y + b.h / 2); ctx.lineTo(x - 8 * dir, b.y + b.h - 12); } else { const y = b.y + k; const dir = b.dy; ctx.moveTo(b.x + 12, y - 8 * dir); ctx.lineTo(b.x + b.w / 2, y + 6 * dir); ctx.lineTo(b.x + b.w - 12, y - 8 * dir); }
          ctx.stroke();
        }
        ctx.restore();
      }
      // eau de la fontaine
      const f = P.games.patate.layout.blocks.find((r) => r.w === r.h && r.w > 80);
      if (f) {
        const cx = f.x + f.w / 2; const cy = f.y + f.h / 2;
        ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { const r = 14 + ((t / 30 + i * 10) % 20); ctx.globalAlpha = 1 - (r - 14) / 20; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke(); }
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(200,230,255,.8)'; for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + t / 400; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9 - 4, 2.5, 0, TAU); ctx.fill(); }
      }
    },
    runes(ctx, t) {
      for (const [x, y] of [[100, 405], [1180, 405], [640, 660]]) flame(ctx, x, y - 4, 1.2, t, ['#b07cff', '#e0c8ff']);
      for (let x = 60; x < W; x += 150) flame(ctx, x, F.y0 - 26, 0.8, t + x, ['#ff9a3a', '#ffe08a']);
    },
    duel(ctx, t) {
      // vautours qui tournent
      for (let i = 0; i < 2; i++) {
        const a = t / 2600 + i * 2.6; const x = 560 + Math.cos(a) * 160; const y = 110 + Math.sin(a) * 40;
        const fl = Math.sin(t / 150 + i) * 6;
        ctx.strokeStyle = '#2a1a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 16, y - fl); ctx.quadraticCurveTo(x - 8, y - 6, x, y); ctx.quadraticCurveTo(x + 8, y - 6, x + 16, y - fl); ctx.stroke();
      }
      // virevoltant (toutes les 9 s environ)
      const cyc = (t / 1000) % 9;
      if (cyc < 4) {
        const x = -60 + (cyc / 4) * (W + 120); const y = 610 - Math.abs(Math.sin(cyc * 4)) * 40;
        ctx.save(); ctx.translate(x, y); ctx.rotate(cyc * 7);
        ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 2;
        for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(0, 0, 10 + (i % 3) * 6, i, i + 2.2); ctx.stroke(); }
        ctx.restore();
      }
    },
    sumo(ctx, t) {
      const R0 = P.games.sumo.ring;
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) { const r = R0.r0 + 60 + ((t / 25 + i * 70) % 420); ctx.globalAlpha = 1 - (r - R0.r0 - 60) / 420; ctx.beginPath(); ctx.arc(R0.x, R0.y, r, 0, TAU); ctx.stroke(); }
      ctx.globalAlpha = 1;
      // lueur des lanternes
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2; const x = R0.x + Math.cos(a) * (R0.r0 + 40); const y = R0.y + Math.sin(a) * (R0.r0 + 40);
        ctx.fillStyle = `rgba(255,200,120,${0.18 + 0.08 * Math.sin(t / 300 + i)})`; ctx.beginPath(); ctx.arc(x, y, 30, 0, TAU); ctx.fill();
      }
    },
    chateau(ctx, t) {
      // drapeaux des tours
      const C = P.games.chateau;
      for (const y of [130, 395, 660]) {
        const x = C.wall - 46;
        ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 60); ctx.stroke();
        ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, y - 60);
        for (let k = 0; k <= 30; k += 5) ctx.lineTo(x + k, y - 60 + Math.sin(k / 8 + t / 200) * 3);
        for (let k = 30; k >= 0; k -= 5) ctx.lineTo(x + k, y - 44 + Math.sin(k / 8 + t / 200) * 3);
        ctx.closePath(); ctx.fill();
      }
    },
  };

  // ---------- Devant les joueurs ----------
  const OVER = {
    sumo(ctx, t) {
      // pétales de cerisier
      for (let i = 0; i < 22; i++) {
        const x = (i * 97 + t / 25) % (W + 40) - 20; const y = (i * 53 + t / 18) % (H + 40) - 20;
        ctx.save(); ctx.translate(x, y); ctx.rotate(t / 600 + i);
        ctx.fillStyle = 'rgba(255,190,215,.85)'; ctx.beginPath(); ctx.ellipse(0, 0, 5, 3, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    },
    runes(ctx, t) {
      // brume et lucioles mystiques
      for (let i = 0; i < 16; i++) {
        const x = (i * 131 + Math.sin(t / 1800 + i) * 60 + t / 60) % W; const y = 140 + ((i * 71 + t / 90) % 540);
        ctx.fillStyle = `rgba(200,170,255,${0.35 + 0.3 * Math.sin(t / 300 + i)})`; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, TAU); ctx.fill();
      }
    },
    duel(ctx, t) {
      // poussière qui vole
      for (let i = 0; i < 14; i++) { const x = (i * 113 + t / 6) % (W + 60) - 30; const y = 380 + ((i * 47) % 300) + Math.sin(t / 400 + i) * 6; ctx.fillStyle = 'rgba(255,230,190,.35)'; ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, TAU); ctx.fill(); }
    },
    sol(ctx, t) {
      // neige qui tombe
      for (let i = 0; i < 40; i++) { const x = (i * 67 + Math.sin(t / 900 + i) * 30) % W; const y = (i * 41 + t / 14) % H; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(x, y, 1.5 + (i % 3) * 0.7, 0, TAU); ctx.fill(); }
    },
  };

  function flame(ctx, x, y, s, t, colors = ['#ff6a1f', '#ffd34a']) {
    const f = Math.sin(t / 70) * 2;
    ctx.fillStyle = colors[0]; ctx.beginPath(); ctx.moveTo(x - 8 * s, y); ctx.quadraticCurveTo(x - 6 * s, y - 14 * s, x + f, y - 24 * s); ctx.quadraticCurveTo(x + 6 * s, y - 14 * s, x + 8 * s, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = colors[1]; ctx.beginPath(); ctx.moveTo(x - 4 * s, y); ctx.quadraticCurveTo(x - 3 * s, y - 8 * s, x + f * 0.6, y - 14 * s); ctx.quadraticCurveTo(x + 3 * s, y - 8 * s, x + 4 * s, y); ctx.closePath(); ctx.fill();
  }

  // Fond mis en cache à la définition du canvas (k = échelle courante du contexte)
  const cache = {};
  function background(ctx, game) {
    const k = (ctx.getTransform && ctx.getTransform().a) || 1;
    let c = cache[game];
    if (!c || c.k !== k) {
      const cv = document.createElement('canvas');
      cv.width = Math.round(W * k); cv.height = Math.round(H * k);
      const g = cv.getContext('2d');
      g.scale(k, k);
      (PAINT[game] || ((x) => { x.fillStyle = '#111'; x.fillRect(0, 0, W, H); }))(g);
      c = cache[game] = { k, cv };
    }
    ctx.drawImage(c.cv, 0, 0, W, H);
  }

  window.PartyDecor = {
    background,
    under: (ctx, game, t, p) => { if (UNDER[game]) { ctx.save(); UNDER[game](ctx, t, p); ctx.restore(); } },
    over: (ctx, game, t, p) => { if (OVER[game]) { ctx.save(); OVER[game](ctx, t, p); ctx.restore(); } },
    flame, rr, crate,
  };
})();

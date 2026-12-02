/*
 * Carte du monde (lieu « carte ») : le royaume de Minilooteur, façon carte de vieux RPG, et le menu de tous les lieux.
 *
 * Le monde fait W × H unités (Rules.WORLD_MAP) : village fortifié au centre, montagnes et donjon au nord, rivière et lac
 * à l'ouest, la mer et son île, forêts, champs, cimetière et terres sauvages à l'est. Deux couches :
 *  - le décor fixe (sol, eau, routes, arbres, bâtiments) dessiné une fois dans des tuiles de 512 px mises en cache par
 *    niveau de zoom (+ une vue d'ensemble basse définition sous les tuiles pas encore prêtes), refaites quand le décor
 *    change (jour / crépuscule / nuit, saison de Noël, couleurs de la maison du joueur) ;
 *  - l'animation, redessinée à chaque image et limitée à la vue : fumées, lanternes, torches, enseigne du casino,
 *    moulin, cascade, monstres des terres sauvages, joueurs en direct, son héros et son familier, neige de Noël…
 * Par défaut la carte est dézoomée au maximum et sert de menu (un bouton HTML par lieu). « Se déplacer librement » :
 * glisser (souris ou doigt), zoomer (molette, pincement, boutons), et les secrets cachés deviennent cliquables.
 * En décembre : neige, guirlandes, grand sapin et bonhomme de neige qui donnent des cadeaux (/api/map/poke).
 * Joueurs en direct : socket `mapLive` (onglet Carte abonné par `map:join`) ; chaque page envoie son onglet (`map:where`).
 *
 * WorldMap.init(places, go) / bind(socket) / enter() / leave() / setBadges(b) / where(tab) ; WorldMap.peek() pour les tests.
 * Utilise les globales : me, Rules, skyPhase, api, toast, esc, drawFighter, drawPet, drawMonster, Season (facultatif).
 */
(function () {
  const W = 3000;
  const H = 1900;
  const TAU = Math.PI * 2;

  // ---------- Géographie (repère du monde) ----------
  // Lieux : [x, y du pied, largeur, hauteur de la zone cliquable]
  const SPOTS = {
    hall: [1650, 800, 240, 175], gym: [1360, 885, 180, 135], casino: [1960, 880, 210, 160], maison: [1330, 1080, 170, 150],
    niche: [1365, 1210, 90, 80], heros: [1590, 1100, 70, 110], taverne: [1935, 1125, 185, 150], commerce: [1645, 1295, 310, 110],
    guide: [1650, 1500, 110, 100], arene: [2470, 860, 280, 180], donjon: [830, 485, 290, 230], peche: [770, 1400, 250, 150],
    survivor: [2660, 1440, 340, 240],
  };
  const PLAZA = [1650, 1010];
  const XTREE = { x: 1695, y: 990 }; // grand sapin (Noël) ou fontaine (le reste de l'année)
  const SNOWMAN = { x: 1795, y: 1080 };
  const WALL = { cx: 1650, cy: 1010, rx: 560, ry: 370 };
  const GATE_ANGLES = [-Math.PI / 2, Math.PI / 2, Math.PI, 0];
  const ROADS = [
    { w: 34, pts: [[1650, 640], [1610, 570], [1500, 535], [1380, 520], [1230, 545], [1080, 520], [940, 495], [850, 488]] }, // vers le donjon
    { w: 34, pts: [[1090, 1010], [1010, 1040], [930, 1085], [880, 1170], [830, 1260], [800, 1350]] }, // vers le lac
    { w: 34, pts: [[2210, 1010], [2310, 960], [2400, 900], [2470, 870]] }, // vers l'arène
    { w: 30, pts: [[2470, 870], [2540, 960], [2580, 1080], [2610, 1220], [2650, 1360]] }, // vers les terres sauvages
    { w: 34, pts: [[1650, 1380], [1650, 1450], [1652, 1505]] }, // porte sud → carrefour
    { w: 28, pts: [[1652, 1505], [1560, 1545], [1460, 1565], [1330, 1600], [1200, 1650], [1080, 1700], [960, 1760]] }, // champs, forêt
    { w: 28, pts: [[1652, 1505], [1780, 1525], [1920, 1545], [2080, 1560], [2260, 1560]] }, // cimetière
    { w: 22, pts: [[1080, 520], [1180, 470], [1300, 420], [1400, 400], [1440, 392]] }, // sentier de la cascade
    { w: 22, pts: [[2310, 960], [2380, 820], [2460, 700], [2560, 620], [2660, 575]] }, // sentier de la clairière
    { w: 22, pts: [[1010, 1040], [880, 960], [700, 900], [520, 870], [330, 850]] }, // chemin du phare
  ];
  const RIVER = [[1450, 395], [1430, 470], [1395, 560], [1330, 650], [1220, 740], [1090, 840], [990, 950], [930, 1070], [870, 1180], [780, 1250], [700, 1270]];
  const OUTFLOW = [[380, 1370], [330, 1410], [280, 1430]];
  const LAKE = { cx: 590, cy: 1320, rx: 255, ry: 150 };
  const COAST = [[250, 0], [215, 260], [245, 520], [280, 780], [300, 980], [325, 1150], [320, 1330], [370, 1520], [470, 1680], [620, 1800], [720, 1900]];
  const BRIDGES = [[1392, 524, 0.4], [918, 1093, -0.5]]; // x, y, angle
  const ISLAND = { x: 165, y: 1585, r: 70 };
  const FIELDS = [[1310, 1640, 250, 110, '#c9a24a'], [1610, 1610, 240, 105, '#9bbf5a'], [1350, 1790, 230, 95, '#d6b45a'], [1620, 1760, 160, 90, '#b5cf6a']];
  const CEMETERY = [2270, 1490, 230, 140];
  const WILDS = [[2300, 1180], [2500, 1130], [2760, 1150], [3000, 1100], [3000, 1900], [2240, 1900], [2290, 1640], [2240, 1420]];
  const CLEARINGS = [[2700, 560, 85], [1020, 1705, 60]];
  const NPC_HOUSES = [
    [1230, 905, '#e8dcc0', '#8a4a3a'], [1215, 1200, '#d9c7a8', '#4a6a8a'], [1880, 1265, '#e2d2b8', '#6a4a8a'],
    [2060, 1250, '#f0e6d2', '#b8452e'], [2105, 960, '#dfd0b0', '#3e7a5a'], [1810, 725, '#ece0c8', '#8a3a3a'], [1480, 725, '#e5d7bd', '#5a5a8a'],
    [2120, 1120, '#e9dcc4', '#7a5a2a'],
  ];
  const REGIONS = [
    ['Monts Grokkiens', 1500, 90, 40], ['Mer des Loots', 110, 1050, 30, -Math.PI / 2], ['Lac Miroir', 590, 1205, 24], ['Bois des Murmures', 2620, 300, 30],
    ['Forêt Sombre', 1000, 1560, 26], ['Champs du Bourg', 1500, 1880, 24], ['Bourg de Minilooteur', 1650, 600, 30], ['Cimetière', 2385, 1478, 18],
  ];

  const S = {
    places: [], go: null, socket: null, canvas: null, ctx: null, wrap: null, spotsEl: null, raf: 0, active: false,
    view: { x: 0, y: 0, z: 0.4 }, cw: 0, ch: 0, dpr: 1, phone: false, free: false, badges: {}, hover: null, live: [], tab: null,
    tiles: new Map(), tileOrder: [], variant: '', overview: null, scene: null, dirtySpots: true, last: 0,
    drag: null, pointers: new Map(), dragged: false, fx: [], poking: 0, shake: { tree: 0, snowman: 0 }, tip: null,
  };

  // Pseudo-hasard stable (décor identique d'une fois à l'autre)
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const xmasOn = () => !!(window.Season && Season.xmas);
  const ME = () => (typeof me !== 'undefined' ? me : null); // (me : variable globale de character.js, pas une propriété de window)

  // ---------- Formes utiles ----------
  function smooth(g, pts) {
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    const l = pts[pts.length - 1];
    g.lineTo(l[0], l[1]);
  }
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax; const dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function distLine(pts, x, y) {
    let d = Infinity;
    for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, distSeg(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    return d;
  }
  function coastX(y) {
    for (let i = 0; i < COAST.length - 1; i++) {
      const [ax, ay] = COAST[i]; const [bx, by] = COAST[i + 1];
      if (y >= ay && y <= by) return ax + ((y - ay) / (by - ay || 1)) * (bx - ax);
    }
    return COAST[COAST.length - 1][0];
  }
  function inPoly(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  const inSea = (x, y) => x < coastX(y) + 10;
  const inLake = (x, y, m = 0) => ((x - LAKE.cx) / (LAKE.rx + m)) ** 2 + ((y - LAKE.cy) / (LAKE.ry + m)) ** 2 < 1;
  const inWall = (x, y, m = 0) => ((x - WALL.cx) / (WALL.rx + m)) ** 2 + ((y - WALL.cy) / (WALL.ry + m)) ** 2 < 1;
  const inWilds = (x, y) => inPoly(WILDS, x, y);
  const mountainBase = (x) => 300 + 50 * Math.sin(x / 210) + 30 * Math.sin(x / 77 + 1);
  const onRoad = (x, y, m = 0) => ROADS.some((r) => distLine(r.pts, x, y) < r.w / 2 + m) || distLine(RIVER, x, y) < 30 + m || distLine(OUTFLOW, x, y) < 26 + m;

  // Couleurs selon l'heure et la saison
  function pick(day, dusk, night) { const V = S.V; return V.night ? night : V.dusk ? dusk : day; }
  function shadow(g, x, y, w, h, a = 0.22) { g.fillStyle = `rgba(0,0,0,${a})`; g.beginPath(); g.ellipse(x, y, w, h, 0, 0, TAU); g.fill(); }
  function win(g, x, y, w, h, color = '#ffd77a') {
    const lit = S.V.night || S.V.dusk;
    g.fillStyle = lit ? color : '#9fd3ee';
    g.fillRect(x, y, w, h);
    if (lit) { g.save(); g.globalAlpha = S.V.night ? 0.28 : 0.15; g.fillStyle = color; g.beginPath(); g.arc(x + w / 2, y + h / 2, Math.max(w, h) * 1.3, 0, TAU); g.fill(); g.restore(); }
    g.strokeStyle = 'rgba(40,25,15,.8)'; g.lineWidth = 1.6; g.strokeRect(x, y, w, h);
    g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
  }
  function roofSnow(g, pts) {
    if (!S.V.xmas) return;
    g.fillStyle = pick('#ffffff', '#f4e8f0', '#c8d4ea');
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    g.closePath(); g.fill();
  }

  // ---------- Scène : tout ce qui est posé sur la carte ----------
  // { x, y (pied : ordre de dessin), bb: [x0, y0, x1, y1], s: dessin fixe (tuiles), d: animation (chaque image), only: 'xmas' | 'normal' }
  function buildScene() {
    const r = rng(2024);
    const items = [];
    const add = (o) => { items.push(o); return o; };
    const busy = [];
    const box = (x, y, w, h) => busy.push([x - w / 2, y - h, x + w / 2, y + 8]);
    for (const [x, y, w, h] of Object.values(SPOTS)) box(x, y, w, h);
    for (const [x, y] of NPC_HOUSES) box(x, y, 120, 110);
    box(250, 850, 70, 160); box(1900, 1790, 120, 170); box(1700, 1795, 110, 90); box(XTREE.x, XTREE.y, 160, 240); box(SNOWMAN.x, SNOWMAN.y, 60, 70);
    const isBusy = (x, y, m = 0) => busy.some(([a, b, c, d]) => x > a - m && x < c + m && y > b - m && y < d + m);
    const inField = (x, y, m = 0) => FIELDS.some(([fx, fy, fw, fh]) => x > fx - m && x < fx + fw + m && y > fy - m && y < fy + fh + m);
    const inCem = (x, y, m = 0) => x > CEMETERY[0] - m && x < CEMETERY[0] + CEMETERY[2] + m && y > CEMETERY[1] - m && y < CEMETERY[1] + CEMETERY[3] + m;
    const inClear = (x, y) => CLEARINGS.some(([cx, cy, cr]) => Math.hypot(x - cx, y - cy) < cr);
    const free = (x, y, m = 14) => !inSea(x, y) && !inLake(x, y, 30) && !onRoad(x, y, m) && !isBusy(x, y, m) && !inField(x, y, 10) && !inCem(x, y, 10)
      && !inClear(x, y) && y > mountainBase(x) + 60 && Math.hypot(x - ISLAND.x, y - ISLAND.y) > ISLAND.r;

    // Forêts (denses) et bosquets épars
    const forests = [
      { x0: 2240, y0: 250, x1: 2980, y1: 760, n: 260, pine: 0.75 }, // Bois des Murmures
      { x0: 760, y0: 1470, x1: 1310, y1: 1890, n: 170, pine: 0.45 }, // Forêt Sombre
      { x0: 330, y0: 620, x1: 880, y1: 1110, n: 90, pine: 0.35 }, // bois du phare
      { x0: 1500, y0: 380, x1: 2240, y1: 620, n: 60, pine: 0.6 }, // contreforts
      { x0: 1900, y0: 1450, x1: 2240, y1: 1900, n: 40, pine: 0.3 },
      { x0: 0, y0: 0, x1: W, y1: H, n: 120, pine: 0.4 }, // arbres isolés
    ];
    for (const F of forests) {
      let n = 0; let tries = 0;
      while (n < F.n && tries++ < F.n * 25) {
        const x = F.x0 + r() * (F.x1 - F.x0);
        const y = F.y0 + r() * (F.y1 - F.y0);
        if (!free(x, y) || inWall(x, y, 40) || inWilds(x, y)) continue;
        const s = 0.85 + r() * 0.5;
        const pine = r() < F.pine;
        add({ x, y, bb: [x - 30 * s, y - 75 * s, x + 30 * s, y + 8], s: (g, lod) => (pine ? drawPine(g, x, y, s, lod) : drawTree(g, x, y, s, r2(x, y), lod)) });
        n++;
      }
    }
    // Arbres morts, os et rochers des terres sauvages
    for (let i = 0, tries = 0; i < 46 && tries < 900; tries++) {
      const x = 2250 + r() * 750; const y = 1140 + r() * 760;
      if (!inWilds(x, y) || isBusy(x, y, 10) || onRoad(x, y, 10) || inCem(x, y, 16)) continue;
      const k = r(); const s = 0.8 + r() * 0.6;
      add({ x, y, bb: [x - 40, y - 80, x + 40, y + 10], s: (g, lod) => (k < 0.55 ? drawDeadTree(g, x, y, s) : k < 0.75 ? drawBones(g, x, y, s) : drawRock(g, x, y, s, true)) });
      i++;
    }
    // Rochers, buissons et fleurs dans les prés
    for (let i = 0, tries = 0; i < 140 && tries < 3000; tries++) {
      const x = 40 + r() * (W - 80); const y = 380 + r() * (H - 420);
      if (!free(x, y, 18) || inWilds(x, y) || inWall(x, y, 20)) continue;
      const k = r(); const s = 0.7 + r() * 0.5; const sd = r();
      add({ x, y, bb: [x - 22, y - 26, x + 22, y + 6], only: k < 0.55 ? 'normal' : null, s: (g, lod) => (k < 0.55 ? (lod > 0.45 && drawFlowers(g, x, y, s, sd)) : k < 0.8 ? drawBush(g, x, y, s) : drawRock(g, x, y, s)) });
      i++;
    }
    // Pins sur les contreforts des montagnes
    for (let i = 0, tries = 0; i < 70 && tries < 1500; tries++) {
      const x = 420 + r() * 1900; const y = mountainBase(x) + 20 + r() * 90;
      if (isBusy(x, y, 16) || onRoad(x, y, 16) || Math.abs(x - 1450) < 60) continue;
      const s = 0.7 + r() * 0.35;
      add({ x, y, bb: [x - 26, y - 62, x + 26, y + 8], s: (g, lod) => drawPine(g, x, y, s, lod) });
      i++;
    }
    // Montagnes : pics du fond vers l'avant
    const peaks = [];
    for (let x = 340; x < 2420; x += 95 + r() * 70) peaks.push([x, mountainBase(x) + 40 + r() * 60, 170 + r() * 130, 210 + r() * 130, r()]);
    peaks.push([1180, 430, 320, 330, 0.3]); // le grand pic
    peaks.push([1520, 410, 230, 280, 0.6]); // falaise de la cascade
    for (const [x, y, w, h, sd] of peaks) add({ x, y, bb: [x - w / 2 - 10, y - h - 10, x + w / 2 + 10, y + 10], s: () => drawPeak(_g(), x, y, w, h, sd) });
    // Lampadaires le long des routes
    for (const road of ROADS.slice(0, 7)) {
      for (let i = 1; i < road.pts.length - 1; i += 2) {
        const [x0, y0] = road.pts[i];
        const x = x0 + road.w * 0.8; const y = y0 + 4;
        if (inWall(x, y) || inSea(x, y) || inLake(x, y, 10) || isBusy(x, y, 4)) continue;
        add({ x, y, bb: [x - 30, y - 70, x + 30, y + 6], s: () => drawLampPost(_g(), x, y), d: (g, t) => lampGlow(g, x, y - 40, t) });
      }
    }
    // Village : maisons des villageois (cheminées qui fument, guirlandes à Noël)
    NPC_HOUSES.forEach(([x, y, wall, roof], i) => add({ x, y, bb: [x - 70, y - 140, x + 70, y + 12], s: () => drawCottage(_g(), x, y, wall, roof, i), d: (g, t) => { smoke(g, x + 28, y - 116, t + i * 700); garland(g, [[x - 62, y - 70], [x, y - 116], [x + 62, y - 70]], t, i); } }));
    // Lieux du site
    const P = (id) => SPOTS[id];
    const place = (id, s, d, extra = {}) => { const [x, y, w, h] = P(id); add({ x, y, bb: [x - w / 2 - 40, y - h - 60, x + w / 2 + 40, y + 30], s: () => s(_g(), x, y), d: d ? (g, t) => d(g, x, y, t) : null, place: id, ...extra }); };
    place('hall', drawHall, dynHall);
    place('gym', drawGym, dynGym);
    place('casino', drawCasino, dynCasino);
    place('maison', drawHouse, dynHouse);
    place('niche', drawNiche, dynNiche);
    place('taverne', drawTavern, dynTavern);
    place('commerce', drawMarket, dynMarket);
    place('guide', drawSign, null);
    place('arene', drawArena, dynArena);
    place('donjon', drawDungeon, dynDungeon);
    place('peche', drawDock, dynDock);
    place('survivor', drawWildsCamp, dynWilds);
    // Autres repères du royaume
    add({ x: 250, y: 850, bb: [190, 640, 310, 870], s: () => drawLighthouse(_g(), 250, 850), d: (g, t) => dynLighthouse(g, 250, 850, t) });
    add({ x: 1900, y: 1790, bb: [1800, 1600, 2000, 1800], s: () => drawMill(_g(), 1900, 1790), d: (g, t) => dynMill(g, 1900, 1790, t) });
    add({ x: 1700, y: 1795, bb: [1640, 1700, 1760, 1800], s: () => drawFarm(_g(), 1700, 1795), d: (g, t) => smoke(g, 1722, 1722, t + 300) });
    add({ x: CEMETERY[0] + CEMETERY[2] / 2, y: CEMETERY[1] + CEMETERY[3], bb: [CEMETERY[0] - 10, CEMETERY[1] - 40, CEMETERY[0] + CEMETERY[2] + 10, CEMETERY[1] + CEMETERY[3] + 10], s: () => drawCemetery(_g()) });
    add({ x: ISLAND.x, y: ISLAND.y + 30, bb: [ISLAND.x - 90, ISLAND.y - 110, ISLAND.x + 90, ISLAND.y + 70], s: () => drawIsland(_g()) });
    add({ x: 1450, y: 400, bb: [1400, 230, 1500, 420], s: () => drawFallCliff(_g()), d: (g, t) => dynWaterfall(g, t) });
    add({ x: XTREE.x, y: XTREE.y, bb: [XTREE.x - 90, XTREE.y - 250, XTREE.x + 90, XTREE.y + 20], only: 'xmas', s: () => drawXmasTree(_g()), d: (g, t) => dynXmasTree(g, t) });
    add({ x: XTREE.x, y: XTREE.y, bb: [XTREE.x - 60, XTREE.y - 70, XTREE.x + 60, XTREE.y + 20], only: 'normal', s: () => drawFountain(_g()), d: (g, t) => dynFountain(g, t) });
    add({ x: SNOWMAN.x, y: SNOWMAN.y, bb: [SNOWMAN.x - 40, SNOWMAN.y - 90, SNOWMAN.x + 40, SNOWMAN.y + 10], only: 'xmas', s: null, d: (g, t) => drawSnowman(g, t) });
    // Secrets (dessinés dans le décor : à trouver en zoomant)
    for (const sec of Rules.WORLD_MAP.secrets) {
      const fn = SECRET_DRAW[sec.id];
      if (fn) add({ x: sec.x, y: fn.over ? 401 : sec.y + 1, bb: [sec.x - 50, sec.y - 60, sec.x + 50, sec.y + 30], s: fn.s ? () => fn.s(_g(), sec.x, sec.y) : null, d: fn.d ? (g, t) => fn.d(g, sec.x, sec.y, t) : null });
    }
    items.sort((a, b) => a.y - b.y);
    // taches d'herbe / de neige
    const patches = [];
    for (let i = 0; i < 260; i++) patches.push([r() * W, r() * H, 30 + r() * 80, 10 + r() * 24]);
    return { items, patches };
  }
  function r2(x, y) { return ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1; }

  // Le contexte de dessin courant (les dessins fixes reçoivent le contexte de la tuile en cours)
  let CUR = null;
  const _g = () => CUR;

  // ---------- Sol, eau, routes ----------
  function drawGround(g, rect, lod) {
    const V = S.V;
    const grass = V.xmas ? pick('#eef3fa', '#e6dbe8', '#8f9cbc') : pick('#7cc36a', '#6c9a54', '#23432f');
    g.fillStyle = grass;
    g.fillRect(rect[0] - 4, rect[1] - 4, rect[2] - rect[0] + 8, rect[3] - rect[1] + 8);
    // taches
    g.fillStyle = V.xmas ? (V.night ? 'rgba(255,255,255,.06)' : 'rgba(170,190,220,.22)') : (V.night ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.08)');
    for (const [x, y, w, h] of S.scene.patches) {
      if (x + w < rect[0] || x - w > rect[2] || y + h < rect[1] || y - h > rect[3]) continue;
      g.beginPath(); g.ellipse(x, y, w, h, 0, 0, TAU); g.fill();
    }
    // sous-bois des forêts
    g.fillStyle = V.xmas ? pick('rgba(150,170,200,.18)', 'rgba(150,130,170,.2)', 'rgba(20,30,60,.25)') : pick('rgba(30,80,40,.25)', 'rgba(30,70,40,.28)', 'rgba(0,20,10,.3)');
    for (const [x, y, w, h] of [[2610, 500, 400, 260], [1040, 1690, 290, 220], [610, 870, 270, 230]]) { g.beginPath(); g.ellipse(x, y, w, h, 0, 0, TAU); g.fill(); }
    // champs
    for (const [x, y, w, h, c] of FIELDS) {
      g.fillStyle = V.xmas ? pick('#f4f6fb', '#ece2ec', '#9aa6c4') : V.night ? '#3a4a2a' : c;
      g.fillRect(x, y, w, h);
      g.strokeStyle = V.xmas ? 'rgba(120,100,80,.35)' : V.night ? 'rgba(0,0,0,.25)' : 'rgba(90,60,20,.3)'; g.lineWidth = 3;
      for (let k = 8; k < h; k += 12) { g.beginPath(); g.moveTo(x + 4, y + k); g.lineTo(x + w - 4, y + k); g.stroke(); }
      g.strokeStyle = '#7a5530'; g.lineWidth = 3; g.strokeRect(x, y, w, h);
      if (lod > 0.4) { g.fillStyle = '#7a5530'; for (let k = 0; k <= w; k += 24) { g.fillRect(x + k - 2, y - 6, 4, 10); g.fillRect(x + k - 2, y + h - 4, 4, 10); } }
    }
    // terres sauvages
    g.fillStyle = V.xmas ? pick('#bdb6c3', '#a99aab', '#4e4860') : pick('#6e5a4e', '#5e4a46', '#2e2630');
    g.beginPath(); smooth(g, WILDS.concat([WILDS[0]])); g.closePath(); g.fill();
    if (lod > 0.3) {
      g.strokeStyle = V.night ? 'rgba(0,0,0,.35)' : 'rgba(40,25,20,.35)'; g.lineWidth = 2;
      const rr = rng(77);
      for (let i = 0; i < 60; i++) {
        const x = 2300 + rr() * 700; const y = 1180 + rr() * 700;
        if (!inWilds(x, y)) continue;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 14 - rr() * 28, y + 8 + rr() * 10); g.lineTo(x + 10 - rr() * 20, y + 20 + rr() * 10); g.stroke();
      }
    }
    // montagnes (fond rocheux)
    g.fillStyle = V.xmas ? pick('#b9c2d6', '#a99bb6', '#4d5470') : pick('#8a8396', '#7a6f8a', '#3e3a52');
    g.beginPath(); g.moveTo(320, -10); g.lineTo(2460, -10);
    for (let x = 2460; x >= 320; x -= 40) g.lineTo(x, mountainBase(x) + (x > 2350 || x < 400 ? -120 : 0));
    g.closePath(); g.fill();
    // mer, plage, île
    g.lineJoin = 'round';
    g.strokeStyle = V.xmas ? pick('#efe7d6', '#e1d2cf', '#8e8aa0') : pick('#ecd9a0', '#d8bf8a', '#6d6550'); g.lineWidth = 70;
    g.beginPath(); smooth(g, COAST); g.stroke();
    g.fillStyle = pick('#e9d49a', '#d4b884', '#6a6250');
    g.beginPath(); g.ellipse(ISLAND.x, ISLAND.y, ISLAND.r + 16, ISLAND.r * 0.7 + 12, 0, 0, TAU); g.fill();
    const sea = pick('#3e8fd0', '#36749e', '#14305a');
    g.fillStyle = sea;
    g.beginPath(); g.moveTo(-10, -10); for (const p of COAST) g.lineTo(p[0], p[1]); g.lineTo(-10, H + 10); g.closePath();
    g.save(); g.fill(); g.clip();
    g.strokeStyle = pick('#6cb8e8', '#5a95b8', '#22477a'); g.lineWidth = 46; g.beginPath(); smooth(g, COAST); g.stroke();
    g.strokeStyle = pick('#5aa8de', '#4a86ae', '#1c3d6a'); g.lineWidth = 30;
    g.beginPath(); g.ellipse(ISLAND.x, ISLAND.y, ISLAND.r + 40, ISLAND.r * 0.7 + 34, 0, 0, TAU); g.stroke();
    g.restore();
    g.fillStyle = pick('#e9d49a', '#d4b884', '#6a6250');
    g.beginPath(); g.ellipse(ISLAND.x, ISLAND.y, ISLAND.r, ISLAND.r * 0.7, 0, 0, TAU); g.fill();
    g.fillStyle = V.xmas ? pick('#f2f5fb', '#e6dbe8', '#a3adc8') : pick('#7cc36a', '#6c9a54', '#23432f');
    g.beginPath(); g.ellipse(ISLAND.x + 8, ISLAND.y - 6, ISLAND.r * 0.6, ISLAND.r * 0.4, 0, 0, TAU); g.fill();
    // rivière et lac
    g.lineCap = 'round';
    const water = pick('#4fa3d6', '#4386b0', '#1d3a64');
    const bank = V.xmas ? pick('#d9e4ef', '#cbbfd0', '#6f7a98') : pick('#5c9a4c', '#4e8044', '#1a3424');
    for (const [pts, w] of [[RIVER, 40], [OUTFLOW, 34]]) {
      g.strokeStyle = bank; g.lineWidth = w + 14; g.beginPath(); smooth(g, pts); g.stroke();
      g.strokeStyle = V.xmas ? pick('#a9d6f0', '#98bcd8', '#3a5a86') : water; g.lineWidth = w; g.beginPath(); smooth(g, pts); g.stroke();
    }
    g.fillStyle = bank; g.beginPath(); g.ellipse(LAKE.cx, LAKE.cy, LAKE.rx + 16, LAKE.ry + 14, 0, 0, TAU); g.fill();
    g.fillStyle = water; g.beginPath(); g.ellipse(LAKE.cx, LAKE.cy, LAKE.rx, LAKE.ry, 0, 0, TAU); g.fill();
    g.fillStyle = pick('#79c0e8', '#5e9cc4', '#264a78'); g.beginPath(); g.ellipse(LAKE.cx - 20, LAKE.cy - 10, LAKE.rx * 0.72, LAKE.ry * 0.62, 0, 0, TAU); g.fill();
    if (V.xmas) { // bords gelés
      g.strokeStyle = pick('rgba(235,248,255,.85)', 'rgba(230,225,245,.8)', 'rgba(170,190,225,.7)'); g.lineWidth = 22;
      g.beginPath(); g.ellipse(LAKE.cx, LAKE.cy, LAKE.rx - 10, LAKE.ry - 9, 0, 0, TAU); g.stroke();
    }
    // nénuphars
    if (!V.xmas && lod > 0.35) {
      g.fillStyle = V.night ? '#24543a' : '#3f9a52';
      for (const [dx, dy] of [[-170, 40], [-130, 80], [60, -96], [150, 70], [-40, 110]]) { g.beginPath(); g.arc(LAKE.cx + dx, LAKE.cy + dy, 11, 0.3, TAU - 0.3); g.lineTo(LAKE.cx + dx, LAKE.cy + dy); g.fill(); }
    }
    // routes
    const road = V.xmas ? pick('#dcd5cb', '#cbbcc1', '#6c6878') : pick('#dcbd85', '#c4a273', '#5d5040');
    const edge = V.xmas ? pick('#c4b9ac', '#b2a2a8', '#57536a') : pick('#b9955e', '#a0804f', '#40372d');
    for (const R of ROADS) { g.strokeStyle = edge; g.lineWidth = R.w + 8; g.beginPath(); smooth(g, R.pts); g.stroke(); }
    for (const R of ROADS) { g.strokeStyle = road; g.lineWidth = R.w; g.beginPath(); smooth(g, R.pts); g.stroke(); }
    // ponts
    for (const [x, y, a] of BRIDGES) {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = pick('#9a6a3a', '#87603a', '#4a3828'); g.fillRect(-46, -20, 92, 40);
      g.strokeStyle = pick('#6b4424', '#5a3a20', '#2a1c12'); g.lineWidth = 2;
      for (let k = -42; k < 46; k += 9) { g.beginPath(); g.moveTo(k, -20); g.lineTo(k, 20); g.stroke(); }
      g.fillStyle = pick('#5a3a1e', '#4a3018', '#22160c'); g.fillRect(-48, -24, 96, 5); g.fillRect(-48, 19, 96, 5);
      if (V.xmas) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-48, -25, 96, 3); g.fillRect(-48, 18, 96, 3); }
      g.restore();
    }
    // village : sol pavé, rues, place, remparts
    const pave = V.xmas ? pick('#e3dfe6', '#d4c7d4', '#6e6c86') : pick('#cdbfa4', '#b8a487', '#57506a');
    g.fillStyle = V.xmas ? pick('#e9ecf3', '#ddd2e0', '#7d86a6') : pick('#86c070', '#73a05c', '#284a34');
    g.beginPath(); g.ellipse(WALL.cx, WALL.cy, WALL.rx, WALL.ry, 0, 0, TAU); g.fill();
    g.strokeStyle = pave; g.lineCap = 'butt';
    g.lineWidth = 46; g.beginPath(); g.moveTo(WALL.cx, WALL.cy - WALL.ry); g.lineTo(WALL.cx, WALL.cy + WALL.ry); g.moveTo(WALL.cx - WALL.rx, WALL.cy); g.lineTo(WALL.cx + WALL.rx, WALL.cy); g.stroke();
    g.lineWidth = 26;
    for (const [x, y] of NPC_HOUSES.concat([[1330, 1080], [1960, 880], [1935, 1125], [1360, 885], [1650, 800]])) {
      g.beginPath(); g.moveTo(x, y + 6); g.lineTo(Math.abs(x - WALL.cx) < 260 ? x : WALL.cx + Math.sign(x - WALL.cx) * 40, Math.abs(y - WALL.cy) < 160 ? WALL.cy : y + 6); g.stroke();
    }
    g.fillStyle = pave; g.beginPath(); g.ellipse(PLAZA[0], PLAZA[1], 175, 105, 0, 0, TAU); g.fill();
    g.strokeStyle = V.night ? 'rgba(255,255,255,.08)' : 'rgba(90,70,45,.22)'; g.lineWidth = 2;
    for (let rr = 40; rr <= 160; rr += 30) { g.beginPath(); g.ellipse(PLAZA[0], PLAZA[1], rr, rr * 0.6, 0, 0, TAU); g.stroke(); }
    if (lod > 0.5) {
      g.fillStyle = V.night ? 'rgba(255,255,255,.05)' : 'rgba(80,60,40,.12)';
      const rr = rng(9);
      for (let i = 0; i < 260; i++) { const a = rr() * TAU; const d = Math.sqrt(rr()) * 165; g.fillRect(PLAZA[0] + Math.cos(a) * d, PLAZA[1] + Math.sin(a) * d * 0.6, 7, 4); }
    }
    drawWall(g);
  }
  function drawRegionNames(g) {
    const V = S.V;
    // noms des régions
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [name, x, y, size, rot] of REGIONS) {
      g.save(); g.translate(x, y); if (rot) g.rotate(rot);
      g.font = `italic 700 ${size}px Georgia, "Times New Roman", serif`;
      g.lineWidth = size / 5; g.strokeStyle = V.night ? 'rgba(0,0,0,.6)' : 'rgba(255,248,225,.75)'; g.strokeText(name, 0, 0);
      g.fillStyle = V.night ? 'rgba(230,220,255,.8)' : 'rgba(70,45,25,.85)'; g.fillText(name, 0, 0);
      g.restore();
    }
    g.restore();
    drawCompass(g, 2860, 160);
    drawCartouche(g);
  }

  function drawWall(g) {
    const V = S.V;
    const stone = V.xmas ? pick('#b8b2bf', '#a69aa9', '#58546c') : pick('#a49c8c', '#938878', '#4e4a5c');
    const dark = pick('#6e6658', '#5e5648', '#2e2a3a');
    const seg = (a0, a1, w, col) => {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath();
      for (let a = a0; a <= a1 + 1e-6; a += 0.02) { const x = WALL.cx + Math.cos(a) * WALL.rx; const y = WALL.cy + Math.sin(a) * WALL.ry; if (a === a0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    };
    const gap = 0.075;
    const bounds = [-Math.PI / 2, 0, Math.PI / 2, Math.PI, Math.PI * 1.5];
    g.lineCap = 'butt';
    for (let i = 0; i < 4; i++) { seg(bounds[i] + gap, bounds[i + 1] - gap, 26, dark); seg(bounds[i] + gap, bounds[i + 1] - gap, 20, stone); }
    // créneaux
    g.fillStyle = dark;
    for (let a = 0; a < TAU; a += 0.035) {
      if (GATE_ANGLES.some((ga) => Math.abs(Math.atan2(Math.sin(a - ga), Math.cos(a - ga))) < gap + 0.02)) continue;
      g.fillRect(WALL.cx + Math.cos(a) * WALL.rx - 3, WALL.cy + Math.sin(a) * WALL.ry - 3, 6, 6);
    }
    if (V.xmas) { seg(-Math.PI / 2 + gap, -gap, 6, 'rgba(255,255,255,.9)'); seg(gap, Math.PI / 2 - gap, 6, 'rgba(255,255,255,.9)'); seg(Math.PI / 2 + gap, Math.PI - gap, 6, 'rgba(255,255,255,.9)'); seg(Math.PI + gap, Math.PI * 1.5 - gap, 6, 'rgba(255,255,255,.9)'); }
    // tours et portes
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU + Math.PI / 8;
      tower(g, WALL.cx + Math.cos(a) * WALL.rx, WALL.cy + Math.sin(a) * WALL.ry, stone, dark);
    }
    for (const a of GATE_ANGLES) {
      const x = WALL.cx + Math.cos(a) * WALL.rx; const y = WALL.cy + Math.sin(a) * WALL.ry;
      const dx = -Math.sin(a) * 34; const dy = Math.cos(a) * 34 * (WALL.ry / WALL.rx);
      tower(g, x + dx * (Math.abs(a) === Math.PI / 2 ? 1.4 : 0.3), y + dy, stone, dark, 0.8);
      tower(g, x - dx * (Math.abs(a) === Math.PI / 2 ? 1.4 : 0.3), y - dy, stone, dark, 0.8);
    }
  }
  function tower(g, x, y, stone, dark, s = 1) {
    shadow(g, x, y + 4 * s, 20 * s, 7 * s);
    g.fillStyle = stone; g.fillRect(x - 15 * s, y - 34 * s, 30 * s, 36 * s);
    g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x + 5 * s, y - 34 * s, 10 * s, 36 * s);
    g.fillStyle = dark; for (let i = 0; i < 4; i++) g.fillRect(x - 15 * s + i * 8.6 * s, y - 40 * s, 5 * s, 7 * s);
    g.fillStyle = S.V.night ? '#ffd77a' : '#2a2230'; g.fillRect(x - 3 * s, y - 24 * s, 6 * s, 9 * s);
    if (S.V.xmas) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x - 16 * s, y - 42 * s, 32 * s, 4 * s); g.fillStyle = '#2f7a4c'; g.beginPath(); g.arc(x, y - 12 * s, 5 * s, 0, TAU); g.fill(); g.fillStyle = '#e8343a'; g.fillRect(x - 1.5 * s, y - 8 * s, 3 * s, 4 * s); }
  }

  function drawCompass(g, x, y) {
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(255,248,225,.85)'; g.beginPath(); g.arc(0, 0, 70, 0, TAU); g.fill();
    g.strokeStyle = '#6b4a2a'; g.lineWidth = 3; g.stroke();
    g.beginPath(); g.arc(0, 0, 58, 0, TAU); g.stroke();
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate((i / 8) * TAU);
      g.fillStyle = i % 2 ? '#c9a46a' : (i === 0 ? '#c0392b' : '#6b4a2a');
      g.beginPath(); g.moveTo(0, -(i % 2 ? 36 : 56)); g.lineTo(9, 0); g.lineTo(-9, 0); g.closePath(); g.fill();
      g.restore();
    }
    g.fillStyle = '#4a3018'; g.font = '800 18px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('N', 0, -84); g.fillText('S', 0, 86); g.fillText('E', 86, 0); g.fillText('O', -86, 0);
    g.restore();
  }
  function drawCartouche(g) {
    g.save();
    g.fillStyle = 'rgba(255,244,214,.92)'; g.strokeStyle = '#6b4a2a'; g.lineWidth = 4;
    g.beginPath(); g.roundRect(28, 1700, 330, 120, 14); g.fill(); g.stroke();
    g.beginPath(); g.roundRect(38, 1710, 310, 100, 10); g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#4a3018'; g.textAlign = 'center';
    g.font = 'italic 700 20px Georgia, serif'; g.fillText('Le Royaume de', 193, 1745);
    g.font = '900 34px Georgia, serif'; g.fillText('MINILOOTEUR', 193, 1785);
    g.font = 'italic 13px Georgia, serif'; g.fillText('dressé par le guilde des cartographes', 193, 1804);
    g.restore();
  }

  // ---------- Végétation ----------
  function drawTree(g, x, y, s, seed, lod) {
    const V = S.V;
    shadow(g, x, y, 22 * s, 7 * s, 0.2);
    g.fillStyle = V.night ? '#3e2a18' : '#6b4424'; g.fillRect(x - 4 * s, y - 24 * s, 8 * s, 24 * s);
    if (V.xmas) {
      // arbre chargé de neige : feuillage sombre dessous, neige épaisse dessus
      if (seed < 0.25) {
        // quelques arbres nus, branches enneigées
        g.strokeStyle = V.night ? '#3e2a18' : '#5a3a1e'; g.lineWidth = 3 * s; g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, y - 22 * s); g.lineTo(x, y - 50 * s);
        g.moveTo(x, y - 32 * s); g.lineTo(x - 16 * s, y - 50 * s); g.moveTo(x, y - 38 * s); g.lineTo(x + 15 * s, y - 56 * s);
        g.stroke();
        g.fillStyle = pick('#ffffff', '#f2e6ee', '#c4cfe6');
        for (const [dx, dy, rr] of [[-16, -51, 4], [15, -57, 4.5], [0, -52, 4]]) { g.beginPath(); g.ellipse(x + dx * s, y + dy * s, rr * 1.4 * s, rr * 0.7 * s, 0, 0, TAU); g.fill(); }
        return;
      }
      g.fillStyle = pick('#4e7a6a', '#4a6a64', '#1a3634');
      g.beginPath(); g.arc(x, y - 34 * s, 22 * s, 0, TAU); g.fill();
      g.fillStyle = pick('#ffffff', '#f3e8f0', '#c6d0e8');
      g.beginPath(); g.arc(x - 6 * s, y - 42 * s, 15 * s, Math.PI * 0.95, Math.PI * 2.05); g.arc(x + 8 * s, y - 38 * s, 14 * s, Math.PI * 1.05, Math.PI * 2.1); g.closePath(); g.fill();
      if (lod > 0.3) { g.fillStyle = pick('#dce8f6', '#d8cadf', '#9eabca'); g.beginPath(); g.ellipse(x - 2 * s, y - 24 * s, 16 * s, 4 * s, 0, 0, TAU); g.fill(); }
      return;
    }
    const c = V.night ? ['#1f4a3a', '#2a5d47'] : V.dusk ? ['#3c7a42', '#4e8f4c'] : ['#3f8f4a', '#56aa58'];
    g.fillStyle = c[0]; g.beginPath(); g.arc(x, y - 36 * s, 23 * s, 0, TAU); g.fill();
    if (lod < 0.3) return;
    g.fillStyle = c[1]; g.beginPath(); g.arc(x - 8 * s, y - 42 * s, 13 * s, 0, TAU); g.arc(x + 9 * s, y - 33 * s, 12 * s, 0, TAU); g.fill();
    if (seed > 0.72 && !V.night) { g.fillStyle = '#e8493a'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x - 10 * s + i * 9 * s, y - 32 * s - (i % 2) * 10 * s, 2.6 * s, 0, TAU); g.fill(); } }
  }
  function drawPine(g, x, y, s, lod) {
    const V = S.V;
    shadow(g, x, y, 16 * s, 5 * s, 0.2);
    g.fillStyle = '#5a3a1e'; g.fillRect(x - 3 * s, y - 12 * s, 6 * s, 12 * s);
    const col = V.night ? '#173d33' : V.dusk ? '#2a6a44' : '#2f7a4c';
    for (let i = 0; i < 3; i++) {
      const top = y - (64 - i * 15) * s; const by = y - (12 + (2 - i) * 13) * s; const hw = (14 + i * 6) * s;
      g.fillStyle = col; g.beginPath(); g.moveTo(x, top); g.lineTo(x - hw, by); g.lineTo(x + hw, by); g.closePath(); g.fill();
      if (V.xmas) { g.fillStyle = pick('#ffffff', '#f2e6ee', '#c4cfe6'); g.beginPath(); g.moveTo(x, top); g.lineTo(x - hw * 0.55, top + (by - top) * 0.55); g.quadraticCurveTo(x, top + (by - top) * 0.42, x + hw * 0.55, top + (by - top) * 0.55); g.closePath(); g.fill(); }
    }
  }
  function drawFlowers(g, x, y, s, seed) {
    const cols = ['#ff7eb3', '#ffd34a', '#ffffff', '#b08cff'];
    for (let i = 0; i < 5; i++) {
      const a = seed * 10 + i * 1.3;
      const fx = x + Math.cos(a) * 12 * s; const fy = y + Math.sin(a) * 5 * s;
      g.strokeStyle = '#3f8a3e'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - 7 * s); g.stroke();
      g.fillStyle = S.V.night ? '#7a6a9a' : cols[i % cols.length]; g.beginPath(); g.arc(fx, fy - 8 * s, 3 * s, 0, TAU); g.fill();
    }
    return true;
  }
  function drawBush(g, x, y, s) {
    shadow(g, x, y + 1, 16 * s, 5 * s, 0.18);
    const V = S.V;
    g.fillStyle = V.xmas ? pick('#e8eef8', '#dcd0de', '#97a3c0') : pick('#4e9a48', '#45843f', '#1c3a28');
    g.beginPath(); g.arc(x - 7 * s, y - 7 * s, 9 * s, 0, TAU); g.arc(x + 6 * s, y - 8 * s, 10 * s, 0, TAU); g.arc(x, y - 14 * s, 9 * s, 0, TAU); g.fill();
    if (V.xmas) { g.fillStyle = '#c0392b'; g.beginPath(); g.arc(x + 3 * s, y - 12 * s, 2 * s, 0, TAU); g.arc(x - 5 * s, y - 9 * s, 2 * s, 0, TAU); g.fill(); }
  }
  function drawRock(g, x, y, s, dark) {
    shadow(g, x, y + 2, 14 * s, 4 * s, 0.2);
    g.fillStyle = dark ? pick('#6a6270', '#5a5262', '#2e2a38') : pick('#8d8a96', '#7d7888', '#4a4660');
    g.beginPath(); g.ellipse(x, y - 5 * s, 14 * s, 9 * s, 0, Math.PI, 0); g.lineTo(x + 14 * s, y); g.lineTo(x - 14 * s, y); g.fill();
    g.fillStyle = S.V.xmas ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(x - 2 * s, y - 11 * s, 9 * s, 3.5 * s, 0, 0, TAU); g.fill();
  }
  function drawDeadTree(g, x, y, s) {
    g.strokeStyle = S.V.night ? '#1e1418' : '#3a2b28'; g.lineWidth = 5 * s; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2 * s, y - 54 * s); g.moveTo(x + 1 * s, y - 30 * s); g.lineTo(x - 16 * s, y - 46 * s); g.moveTo(x + 2 * s, y - 42 * s); g.lineTo(x + 16 * s, y - 62 * s); g.moveTo(x - 10 * s, y - 40 * s); g.lineTo(x - 14 * s, y - 58 * s); g.stroke();
    if (S.V.xmas) { g.fillStyle = 'rgba(240,244,252,.85)'; g.beginPath(); g.ellipse(x + 16 * s, y - 63 * s, 5 * s, 2 * s, 0, 0, TAU); g.ellipse(x - 14 * s, y - 59 * s, 4 * s, 2 * s, 0, 0, TAU); g.fill(); }
  }
  function drawBones(g, x, y, s) {
    g.fillStyle = S.V.night ? '#9c95a8' : '#efe6d2';
    g.beginPath(); g.arc(x, y - 6 * s, 6 * s, 0, TAU); g.fill();
    g.fillStyle = '#2a1e1e'; g.fillRect(x - 3 * s, y - 8 * s, 2 * s, 2 * s); g.fillRect(x + 1 * s, y - 8 * s, 2 * s, 2 * s);
    g.strokeStyle = S.V.night ? '#9c95a8' : '#efe6d2'; g.lineWidth = 2.4 * s; g.beginPath(); g.moveTo(x + 8 * s, y - 2 * s); g.lineTo(x + 20 * s, y - 6 * s); g.moveTo(x - 9 * s, y); g.lineTo(x - 18 * s, y - 4 * s); g.stroke();
  }
  function drawPeak(g, x, y, w, h, sd) {
    const V = S.V;
    const rock = V.xmas ? pick('#a9b2c8', '#9a8eaa', '#4a5070') : pick('#8a8396', '#7a6f8a', '#3e3a52');
    const darkR = V.xmas ? pick('#7f879f', '#746886', '#33384f') : pick('#6a6478', '#5d546c', '#2c283c');
    g.fillStyle = rock; g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x - w * 0.08, y - h); g.lineTo(x + w * 0.04, y - h * 0.97); g.lineTo(x + w / 2, y); g.closePath(); g.fill();
    g.fillStyle = darkR; g.beginPath(); g.moveTo(x + w * 0.04, y - h * 0.97); g.lineTo(x + w / 2, y); g.lineTo(x + w * 0.05, y); g.closePath(); g.fill();
    // neige
    const sn = V.xmas ? 0.55 : 0.3 + sd * 0.12;
    g.fillStyle = pick('#ffffff', '#f3e3ec', '#c2cbe2');
    g.beginPath(); g.moveTo(x - w * 0.08, y - h); g.lineTo(x - w * 0.08 - w * 0.42 * sn, y - h + h * sn);
    for (let k = 1; k <= 5; k++) g.lineTo(x - w * 0.08 - w * 0.42 * sn + (k * w * 0.9 * sn) / 5, y - h + h * sn - (k % 2 ? h * 0.07 : 0));
    g.lineTo(x + w * 0.04, y - h * 0.97); g.closePath(); g.fill();
  }

  // ---------- Bâtiments (dessins fixes) ----------
  function drawCottage(g, x, y, wall, roof, i) {
    const V = S.V;
    shadow(g, x, y + 2, 64, 10);
    g.fillStyle = V.night ? shade(wall, -0.45) : wall; g.fillRect(x - 52, y - 66, 104, 66);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x + 18, y - 66, 34, 66);
    g.strokeStyle = 'rgba(90,60,30,.6)'; g.lineWidth = 3; g.strokeRect(x - 52, y - 66, 104, 66);
    if (i % 2) { g.beginPath(); g.moveTo(x - 52, y - 34); g.lineTo(x + 52, y - 34); g.stroke(); }
    g.fillStyle = '#7a4a3a'; g.fillRect(x + 22, y - 116, 12, 30);
    const rc = V.night ? shade(roof, -0.4) : roof;
    g.fillStyle = rc; g.beginPath(); g.moveTo(x - 64, y - 62); g.lineTo(x, y - 116); g.lineTo(x + 64, y - 62); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(x, y - 116); g.lineTo(x + 64, y - 62); g.lineTo(x, y - 62); g.closePath(); g.fill();
    roofSnow(g, [[x - 66, y - 62], [x, y - 118], [x + 66, y - 62], [x + 50, y - 70], [x, y - 108], [x - 50, y - 70]]);
    g.fillStyle = '#6b3f22'; g.beginPath(); g.roundRect(x - 11, y - 34, 22, 34, [10, 10, 0, 0]); g.fill();
    win(g, x - 42, y - 50, 20, 17); win(g, x + 22, y - 50, 20, 17);
    if (V.xmas) { g.fillStyle = '#2f7a4c'; g.beginPath(); g.arc(x, y - 44, 7, 0, TAU); g.fill(); g.fillStyle = '#c0392b'; g.fillRect(x - 2, y - 40, 4, 5); }
  }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => Math.round(clamp(k < 0 ? c * (1 + k) : c + (255 - c) * k, 0, 255));
    return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }
  function drawHouse(g, x, y) {
    const st = (ME() && ME().character.house && me.character.house.style) || {};
    const P = Rules.HOUSE_PARTS || {};
    const wall = (P.murs && P.murs.options[st.murs] && P.murs.options[st.murs].color) || '#efe9dc';
    const roof = (P.toit && P.toit.options[st.toit] && P.toit.options[st.toit].color) || '#b8452e';
    const V = S.V;
    shadow(g, x, y + 2, 80, 12);
    g.fillStyle = '#7a4a3a'; g.fillRect(x + 28, y - 130, 14, 32);
    g.fillStyle = V.night ? shade(wall, -0.45) : wall; g.fillRect(x - 62, y - 80, 124, 80);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x + 22, y - 80, 40, 80);
    const rc = V.night ? shade(roof, -0.4) : roof;
    g.fillStyle = rc; g.beginPath(); g.moveTo(x - 76, y - 76); g.lineTo(x, y - 128); g.lineTo(x + 76, y - 76); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.moveTo(x, y - 128); g.lineTo(x + 76, y - 76); g.lineTo(x, y - 76); g.closePath(); g.fill();
    roofSnow(g, [[x - 78, y - 76], [x, y - 130], [x + 78, y - 76], [x + 60, y - 84], [x, y - 120], [x - 60, y - 84]]);
    g.fillStyle = '#6b3f22'; g.beginPath(); g.roundRect(x - 13, y - 42, 26, 42, [12, 12, 0, 0]); g.fill();
    g.fillStyle = '#ffd34a'; g.beginPath(); g.arc(x + 7, y - 20, 2.2, 0, TAU); g.fill();
    win(g, x - 50, y - 62, 24, 20); win(g, x + 26, y - 62, 24, 20);
    // petite étoile : c'est chez toi
    g.fillStyle = '#ffd23f'; g.font = '16px "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.fillText('⭐', x, y - 96);
    g.fillStyle = '#5a3a1e'; g.fillRect(x + 70, y - 22, 4, 22);
    g.fillStyle = '#3b6fd8'; g.beginPath(); g.roundRect(x + 63, y - 34, 18, 13, 5); g.fill();
    if (V.xmas) { g.fillStyle = '#2f7a4c'; g.beginPath(); g.arc(x, y - 52, 8, 0, TAU); g.fill(); g.fillStyle = '#c0392b'; g.fillRect(x - 2, y - 47, 4, 5); }
    // jardin : clôture
    g.strokeStyle = V.night ? '#5a4030' : '#a8703e'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x - 90, y + 6); g.lineTo(x - 22, y + 6); g.moveTo(x + 22, y + 6); g.lineTo(x + 90, y + 6); g.stroke();
    for (let k = -88; k <= 88; k += 11) { if (Math.abs(k) < 22) continue; g.beginPath(); g.moveTo(x + k, y + 12); g.lineTo(x + k, y - 4); g.stroke(); }
  }
  function drawNiche(g, x, y) {
    const V = S.V;
    shadow(g, x, y, 40, 8);
    g.fillStyle = V.night ? '#6b4a2a' : '#b5773e'; g.fillRect(x - 26, y - 34, 52, 34);
    g.fillStyle = V.night ? '#6a2018' : '#c0392b'; g.beginPath(); g.moveTo(x - 33, y - 32); g.lineTo(x, y - 56); g.lineTo(x + 33, y - 32); g.closePath(); g.fill();
    roofSnow(g, [[x - 34, y - 32], [x, y - 58], [x + 34, y - 32], [x + 24, y - 36], [x, y - 50], [x - 24, y - 36]]);
    g.fillStyle = '#2b1a10'; g.beginPath(); g.arc(x, y - 12, 11, Math.PI, 0); g.lineTo(x + 11, y); g.lineTo(x - 11, y); g.fill();
    g.fillStyle = '#d64545'; g.beginPath(); g.ellipse(x + 34, y - 3, 9, 4, 0, 0, TAU); g.fill();
  }
  function drawHall(g, x, y) {
    const V = S.V;
    const marble = pick('#ece6da', '#ddd0c6', '#8e8aa2');
    shadow(g, x, y + 2, 120, 14);
    g.fillStyle = pick('#cfc8bd', '#bdb2a8', '#6e6a80'); g.fillRect(x - 116, y - 14, 232, 14); g.fillRect(x - 106, y - 24, 212, 10);
    for (let i = 0; i < 6; i++) { const cx = x - 90 + i * 36; g.fillStyle = marble; g.fillRect(cx - 8, y - 100, 16, 76); g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(cx + 3, y - 100, 5, 76); }
    g.fillStyle = 'rgba(40,30,20,.35)'; g.fillRect(x - 70, y - 98, 140, 74);
    g.fillStyle = pick('#d9d1c4', '#c8bcb0', '#7a768e'); g.fillRect(x - 112, y - 112, 224, 14);
    g.fillStyle = marble; g.beginPath(); g.moveTo(x - 118, y - 112); g.lineTo(x, y - 152); g.lineTo(x + 118, y - 112); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(120,100,70,.5)'; g.lineWidth = 2; g.stroke();
    roofSnow(g, [[x - 120, y - 112], [x, y - 154], [x + 120, y - 112], [x + 100, y - 118], [x, y - 146], [x - 100, y - 118]]);
    // bannières
    for (const sx of [-70, 70]) { g.fillStyle = sx < 0 ? '#7b3fe4' : '#c0392b'; g.fillRect(x + sx - 9, y - 96, 18, 40); g.beginPath(); g.moveTo(x + sx - 9, y - 56); g.lineTo(x + sx, y - 48); g.lineTo(x + sx + 9, y - 56); g.fill(); g.fillStyle = '#ffd23f'; g.fillRect(x + sx - 4, y - 84, 8, 8); }
  }
  function drawGym(g, x, y) {
    const V = S.V;
    shadow(g, x, y, 80, 10);
    g.fillStyle = pick('#8fa3b8', '#7e8ea2', '#3e4a5e'); g.fillRect(x - 68, y - 74, 136, 74);
    g.fillStyle = pick('#5d6f86', '#4e5e74', '#2a3446'); g.fillRect(x - 76, y - 86, 152, 14);
    roofSnow(g, [[x - 78, y - 88], [x + 78, y - 88], [x + 76, y - 80], [x - 76, y - 80]]);
    g.fillStyle = '#3a4658'; g.fillRect(x - 18, y - 42, 36, 42);
    win(g, x - 58, y - 60, 28, 20, '#bfe6ff'); win(g, x + 30, y - 60, 28, 20, '#bfe6ff');
    g.fillStyle = '#ffcf3a'; g.beginPath(); g.roundRect(x - 36, y - 110, 72, 22, 6); g.fill();
    g.fillStyle = '#2a1a00'; g.fillRect(x - 18, y - 101, 36, 4); g.fillRect(x - 22, y - 106, 6, 14); g.fillRect(x + 16, y - 106, 6, 14);
  }
  function drawCasino(g, x, y) {
    const V = S.V;
    shadow(g, x, y, 100, 12);
    g.fillStyle = pick('#3b1d5c', '#341a50', '#1e0e34'); g.fillRect(x - 88, y - 110, 176, 110);
    g.fillStyle = '#2a1342'; g.fillRect(x - 96, y - 120, 192, 12);
    roofSnow(g, [[x - 98, y - 122], [x + 98, y - 122], [x + 96, y - 114], [x - 96, y - 114]]);
    g.fillStyle = '#ffcf3a'; g.fillRect(x - 26, y - 52, 52, 52);
    g.fillStyle = '#5a2a10'; g.fillRect(x - 23, y - 49, 22, 49); g.fillRect(x + 1, y - 49, 22, 49);
    g.fillStyle = '#c0182c'; g.beginPath(); g.moveTo(x - 22, y); g.lineTo(x + 22, y); g.lineTo(x + 32, y + 18); g.lineTo(x - 32, y + 18); g.closePath(); g.fill();
    win(g, x - 76, y - 52, 32, 24, '#ff9af0'); win(g, x + 44, y - 52, 32, 24, '#9af0ff');
    g.fillStyle = '#fff'; g.save(); g.translate(x + 74, y - 6); g.rotate(0.3); g.fillRect(-7, -7, 14, 14); g.fillStyle = '#c0182c'; g.beginPath(); g.arc(-3, -3, 1.6, 0, TAU); g.arc(3, 3, 1.6, 0, TAU); g.fill(); g.restore();
  }
  function drawTavern(g, x, y) {
    const V = S.V;
    shadow(g, x, y, 86, 12);
    g.fillStyle = V.night ? '#8a7c62' : '#e9d9b8'; g.fillRect(x - 68, y - 84, 136, 84);
    g.strokeStyle = '#6b4424'; g.lineWidth = 5; g.strokeRect(x - 68, y - 84, 136, 84);
    g.beginPath(); g.moveTo(x - 68, y - 43); g.lineTo(x + 68, y - 43); g.moveTo(x - 22, y - 84); g.lineTo(x - 22, y); g.moveTo(x + 22, y - 84); g.lineTo(x + 22, y);
    g.moveTo(x - 68, y - 84); g.lineTo(x - 22, y - 43); g.moveTo(x + 68, y - 84); g.lineTo(x + 22, y - 43); g.stroke();
    g.fillStyle = V.night ? '#4a2218' : '#7a3b2a'; g.beginPath(); g.moveTo(x - 80, y - 80); g.lineTo(x, y - 126); g.lineTo(x + 80, y - 80); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(x, y - 126); g.lineTo(x + 80, y - 80); g.lineTo(x, y - 80); g.closePath(); g.fill();
    roofSnow(g, [[x - 82, y - 80], [x, y - 128], [x + 82, y - 80], [x + 64, y - 88], [x, y - 118], [x - 64, y - 88]]);
    g.fillStyle = '#5a3418'; g.beginPath(); g.roundRect(x - 13, y - 38, 26, 38, [12, 12, 0, 0]); g.fill();
    win(g, x - 58, y - 34, 26, 20, '#ffc46a'); win(g, x + 32, y - 34, 26, 20, '#ffc46a'); win(g, x - 12, y - 74, 24, 18, '#ffc46a');
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 68, y - 66); g.lineTo(x + 94, y - 66); g.stroke();
    for (const [bx, s] of [[-86, 1], [-72, 0.8]]) {
      g.fillStyle = '#8a5a30'; g.beginPath(); g.ellipse(x + bx, y - 12 * s, 11 * s, 13 * s, 0, 0, TAU); g.fill();
      g.strokeStyle = '#4e3018'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + bx - 10 * s, y - 16 * s); g.lineTo(x + bx + 10 * s, y - 16 * s); g.moveTo(x + bx - 10 * s, y - 7 * s); g.lineTo(x + bx + 10 * s, y - 7 * s); g.stroke();
    }
  }
  function drawMarket(g, x, y) {
    const V = S.V;
    const stalls = [[-110, '#e8493a'], [0, '#3b8bff'], [110, '#3ddc5a']];
    for (const [dx, c] of stalls) {
      const sx = x + dx;
      shadow(g, sx, y, 44, 7);
      g.fillStyle = '#8a5a30'; g.fillRect(sx - 38, y - 28, 76, 28);
      g.fillStyle = '#6b4424'; g.fillRect(sx - 38, y - 66, 4, 38); g.fillRect(sx + 34, y - 66, 4, 38);
      for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#fff' : (V.night ? shade(c, -0.4) : c); g.fillRect(sx - 42 + i * 14.4, y - 74, 14.4, 12); }
      if (V.xmas) { g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(sx - 42, y - 77, 86, 4); }
      const items = dx < 0 ? ['#ffcf3a', '#ffcf3a', '#e8a020'] : dx === 0 ? ['#b14dff', '#3b8bff', '#ff9a1f'] : ['#7fd65a', '#e84a3a', '#ffd34a'];
      items.forEach((ic, i) => { g.fillStyle = ic; g.beginPath(); g.arc(sx - 20 + i * 20, y - 32, 6, 0, TAU); g.fill(); });
    }
    // caisses (et un coffre un peu trop souriant…)
    g.fillStyle = '#a8703e'; g.strokeStyle = '#6b4424'; g.lineWidth = 1.5;
    for (const [cx, cy, w, h] of [[x + 168, y - 18, 22, 18], [x + 172, y - 33, 18, 15], [x + 198, y - 16, 20, 16]]) { g.fillRect(cx, cy, w, h); g.strokeRect(cx, cy, w, h); }
  }
  function drawSign(g, x, y) {
    shadow(g, x, y, 26, 6);
    g.fillStyle = '#6b4424'; g.fillRect(x - 3, y - 76, 6, 76);
    g.fillStyle = '#c8955a';
    const arrow = (y0, dir, text) => {
      g.beginPath();
      if (dir > 0) { g.moveTo(x - 36, y0); g.lineTo(x + 26, y0); g.lineTo(x + 36, y0 + 8); g.lineTo(x + 26, y0 + 16); g.lineTo(x - 36, y0 + 16); }
      else { g.moveTo(x + 36, y0); g.lineTo(x - 26, y0); g.lineTo(x - 36, y0 + 8); g.lineTo(x - 26, y0 + 16); g.lineTo(x + 36, y0 + 16); }
      g.closePath(); g.fill();
      g.fillStyle = '#5a3a1e'; g.font = '800 9px system-ui'; g.textAlign = 'center'; g.fillText(text, x, y0 + 12); g.fillStyle = '#c8955a';
    };
    arrow(y - 72, 1, 'GUIDE'); arrow(y - 52, -1, 'RÈGLES'); arrow(y - 32, 1, 'CHARTE');
    if (S.V.xmas) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x - 36, y - 74, 72, 3); g.fillRect(x - 36, y - 54, 72, 3); }
    g.fillStyle = '#fff6dc'; g.beginPath(); g.moveTo(x + 10, y - 4); g.lineTo(x + 22, y - 8); g.lineTo(x + 34, y - 4); g.lineTo(x + 34, y + 2); g.lineTo(x + 22, y - 2); g.lineTo(x + 10, y + 2); g.closePath(); g.fill();
  }
  function drawArena(g, x, y) {
    const V = S.V;
    shadow(g, x, y + 2, 140, 18);
    const stone = pick('#c8a878', '#b0926a', '#5e5040');
    const dark = pick('#9a7a52', '#86684a', '#3e3428');
    g.fillStyle = dark; g.beginPath(); g.ellipse(x, y - 40, 132, 52, 0, 0, TAU); g.fill();
    g.fillStyle = stone; g.fillRect(x - 132, y - 40, 264, 40);
    g.beginPath(); g.ellipse(x, y, 132, 16, 0, 0, Math.PI); g.fill();
    g.fillStyle = pick('#d9c08e', '#c0a67a', '#6e5e48'); g.beginPath(); g.ellipse(x, y - 44, 104, 36, 0, 0, TAU); g.fill();
    g.fillStyle = V.xmas ? pick('#f2f4fa', '#e6dbe8', '#a3adc8') : pick('#e3c98a', '#c8ae76', '#5e5440'); g.beginPath(); g.ellipse(x, y - 44, 70, 22, 0, 0, TAU); g.fill();
    g.fillStyle = pick('#5a4230', '#4a3628', '#221a14');
    for (let i = 0; i < 11; i++) { const ax = x - 115 + i * 23; g.beginPath(); g.roundRect(ax - 7, y - 32, 14, 28, [7, 7, 0, 0]); g.fill(); }
    if (V.xmas) { g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.beginPath(); g.ellipse(x, y - 40, 132, 52, 0, Math.PI * 1.02, Math.PI * 1.98); g.stroke(); }
  }
  function drawDungeon(g, x, y) {
    const V = S.V;
    const rock = V.xmas ? pick('#8f97ad', '#83789a', '#3e425c') : pick('#6f6a7d', '#625a72', '#34304a');
    shadow(g, x, y + 4, 140, 16);
    g.fillStyle = rock;
    g.beginPath(); g.moveTo(x - 150, y); g.lineTo(x - 100, y - 130); g.lineTo(x - 45, y - 100); g.lineTo(x + 5, y - 190); g.lineTo(x + 65, y - 120); g.lineTo(x + 100, y - 150); g.lineTo(x + 150, y); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.moveTo(x + 5, y - 190); g.lineTo(x + 65, y - 120); g.lineTo(x + 100, y - 150); g.lineTo(x + 150, y); g.lineTo(x + 5, y); g.closePath(); g.fill();
    g.fillStyle = pick('#ffffff', '#f3e3ec', '#c2cbe2');
    g.beginPath(); g.moveTo(x + 5, y - 190); g.lineTo(x - 22, y - 150); g.lineTo(x + 2, y - 158); g.lineTo(x + 26, y - 150); g.closePath(); g.fill();
    if (V.xmas) { g.beginPath(); g.moveTo(x - 100, y - 130); g.lineTo(x - 116, y - 100); g.lineTo(x - 88, y - 108); g.closePath(); g.fill(); }
    // entrée : arche de pierre, crânes
    g.fillStyle = '#0d0a14'; g.beginPath(); g.moveTo(x - 38, y); g.lineTo(x - 38, y - 52); g.quadraticCurveTo(x, y - 100, x + 38, y - 52); g.lineTo(x + 38, y); g.closePath(); g.fill();
    g.strokeStyle = pick('#4c4558', '#40384c', '#22202e'); g.lineWidth = 8; g.stroke();
    g.fillStyle = '#efe6d2'; for (const sx of [-50, 50]) { g.beginPath(); g.arc(x + sx, y - 64, 6, 0, TAU); g.fill(); }
    for (const sx of [-54, 54]) { g.fillStyle = '#5a3a1e'; g.fillRect(x + sx - 2, y - 46, 4, 26); }
    // marches
    g.fillStyle = pick('#8a8494', '#7a7286', '#3e3a50'); g.fillRect(x - 44, y - 4, 88, 6); g.fillRect(x - 50, y + 2, 100, 6);
  }
  function drawDock(g, x, y) {
    const V = S.V;
    // ponton qui part de la rive vers le lac (vers l'ouest)
    g.fillStyle = V.night ? '#5a4030' : '#9a6a3a'; g.fillRect(x - 110, y - 22, 150, 20);
    g.strokeStyle = V.night ? '#3a2818' : '#6b4424'; g.lineWidth = 1.6;
    for (let i = 0; i < 15; i++) { g.beginPath(); g.moveTo(x - 108 + i * 10, y - 22); g.lineTo(x - 108 + i * 10, y - 2); g.stroke(); }
    g.fillStyle = '#5a3a1e'; for (const px of [-106, -60, -14, 30]) g.fillRect(x + px, y - 2, 5, 12);
    if (V.xmas) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x - 110, y - 24, 150, 4); }
    // cabane du pêcheur
    shadow(g, x + 80, y + 2, 40, 7);
    g.fillStyle = V.night ? '#5a4632' : '#a88454'; g.fillRect(x + 50, y - 50, 60, 50);
    g.fillStyle = V.night ? '#3a2a20' : '#6b4a2a'; g.beginPath(); g.moveTo(x + 44, y - 48); g.lineTo(x + 80, y - 74); g.lineTo(x + 116, y - 48); g.closePath(); g.fill();
    roofSnow(g, [[x + 42, y - 48], [x + 80, y - 76], [x + 118, y - 48], [x + 106, y - 52], [x + 80, y - 70], [x + 54, y - 52]]);
    win(g, x + 60, y - 38, 16, 14);
    g.fillStyle = '#4a3018'; g.fillRect(x + 86, y - 30, 14, 30);
    // filets et tonneau
    g.strokeStyle = 'rgba(80,60,40,.6)'; g.lineWidth = 1;
    for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(x + 116 + k * 4, y - 40); g.lineTo(x + 116 + k * 4, y - 8); g.stroke(); }
  }
  function drawWildsCamp(g, x, y) {
    const V = S.V;
    // ruines d'une tour et pierres levées
    g.fillStyle = V.xmas ? pick('#8e8898', '#7e7488', '#3e3a4c') : pick('#6e6470', '#5e5462', '#2e2834');
    g.fillRect(x - 120, y - 120, 46, 120); g.fillRect(x - 74, y - 80, 30, 80);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 90, y - 120, 16, 120);
    for (let i = 0; i < 4; i++) g.fillRect(x - 120 + i * 13, y - 130, 8, 12);
    g.fillStyle = '#120c16'; g.beginPath(); g.roundRect(x - 108, y - 60, 20, 60, [10, 10, 0, 0]); g.fill();
    for (const [sx, h] of [[40, 70], [80, 54], [120, 64]]) { g.fillStyle = V.xmas ? pick('#a49cae', '#948a9e', '#4a4658') : pick('#7a7280', '#6a6270', '#36303e'); g.beginPath(); g.roundRect(x + sx - 12, y - h, 24, h, [8, 8, 2, 2]); g.fill(); }
    // panneau « Danger »
    g.fillStyle = '#5a3a1e'; g.fillRect(x - 20, y - 50, 5, 50);
    g.fillStyle = '#c8955a'; g.fillRect(x - 44, y - 58, 52, 20);
    g.fillStyle = '#a01818'; g.font = '900 10px system-ui'; g.textAlign = 'center'; g.fillText('DANGER', x - 18, y - 44);
  }
  function drawLighthouse(g, x, y) {
    const V = S.V;
    shadow(g, x, y + 2, 34, 8);
    g.fillStyle = pick('#7d7888', '#6d6878', '#3e3a4c'); g.beginPath(); g.ellipse(x, y, 40, 14, 0, 0, TAU); g.fill();
    for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#c0392b' : pick('#f4f0ea', '#e4d8d6', '#8a8898'); g.beginPath(); g.moveTo(x - 22 + i * 1.6, y - i * 36); g.lineTo(x + 22 - i * 1.6, y - i * 36); g.lineTo(x + 20 - (i + 1) * 1.6, y - (i + 1) * 36); g.lineTo(x - 20 + (i + 1) * 1.6, y - (i + 1) * 36); g.closePath(); g.fill(); }
    g.fillStyle = '#2a2230'; g.fillRect(x - 16, y - 200, 32, 22);
    g.fillStyle = V.night || V.dusk ? '#ffe98a' : '#cfe8f5'; g.fillRect(x - 11, y - 196, 22, 15);
    g.fillStyle = '#c0392b'; g.beginPath(); g.moveTo(x - 20, y - 200); g.lineTo(x, y - 222); g.lineTo(x + 20, y - 200); g.closePath(); g.fill();
    roofSnow(g, [[x - 21, y - 200], [x, y - 224], [x + 21, y - 200], [x + 12, y - 204], [x, y - 216], [x - 12, y - 204]]);
  }
  function drawMill(g, x, y) {
    const V = S.V;
    shadow(g, x, y + 2, 46, 9);
    g.fillStyle = V.night ? '#7a6e60' : '#e8dcc4'; g.beginPath(); g.moveTo(x - 34, y); g.lineTo(x - 24, y - 120); g.lineTo(x + 24, y - 120); g.lineTo(x + 34, y); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.1)'; g.beginPath(); g.moveTo(x + 8, y); g.lineTo(x + 10, y - 120); g.lineTo(x + 24, y - 120); g.lineTo(x + 34, y); g.closePath(); g.fill();
    g.fillStyle = V.night ? '#4a2218' : '#8a3a2a'; g.beginPath(); g.moveTo(x - 30, y - 118); g.lineTo(x, y - 152); g.lineTo(x + 30, y - 118); g.closePath(); g.fill();
    roofSnow(g, [[x - 31, y - 118], [x, y - 154], [x + 31, y - 118], [x + 18, y - 124], [x, y - 144], [x - 18, y - 124]]);
    g.fillStyle = '#5a3418'; g.beginPath(); g.roundRect(x - 9, y - 26, 18, 26, [8, 8, 0, 0]); g.fill();
    win(g, x - 7, y - 80, 14, 14);
  }
  function drawFarm(g, x, y) {
    drawCottage(g, x, y, '#e8d8b8', '#8a5a2a', 1);
    // meules de foin
    for (const [dx, dy] of [[-90, -4], [-70, 8], [86, 4]]) { g.fillStyle = S.V.xmas ? '#e8e4dc' : '#e0b84a'; g.beginPath(); g.ellipse(x + dx, y + dy - 12, 16, 14, 0, Math.PI, 0); g.lineTo(x + dx + 16, y + dy); g.lineTo(x + dx - 16, y + dy); g.fill(); }
  }
  function drawCemetery(g) {
    const [x0, y0, w, h] = CEMETERY;
    const V = S.V;
    g.fillStyle = V.xmas ? pick('#dfe2ec', '#cfc4d4', '#6e7290') : pick('#5e7a52', '#506a48', '#1e2e24');
    g.fillRect(x0, y0, w, h);
    g.strokeStyle = '#2a2230'; g.lineWidth = 2;
    for (let k = 0; k <= w; k += 10) { g.beginPath(); g.moveTo(x0 + k, y0 - 12); g.lineTo(x0 + k, y0 + 2); g.moveTo(x0 + k, y0 + h - 10); g.lineTo(x0 + k, y0 + h + 4); g.stroke(); }
    g.beginPath(); g.moveTo(x0, y0 - 8); g.lineTo(x0 + w, y0 - 8); g.moveTo(x0, y0 + h - 4); g.lineTo(x0 + w, y0 + h - 4); g.stroke();
    const rr = rng(31);
    for (let i = 0; i < 12; i++) {
      const tx = x0 + 22 + (i % 6) * 36 + rr() * 8; const ty = y0 + 40 + Math.floor(i / 6) * 60;
      g.fillStyle = pick('#9a96a6', '#8a8496', '#4a4658'); g.beginPath(); g.roundRect(tx - 9, ty - 24, 18, 24, [9, 9, 1, 1]); g.fill();
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(tx - 1, ty - 18, 2, 10); g.fillRect(tx - 4, ty - 15, 8, 2);
      if (V.xmas) { g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(tx, ty - 23, 9, 3, 0, Math.PI, 0); g.fill(); }
    }
  }
  function drawIsland(g) {
    const { x, y } = ISLAND;
    // palmier
    g.strokeStyle = '#7a5530'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - 30, y + 8); g.quadraticCurveTo(x - 40, y - 40, x - 20, y - 76); g.stroke();
    g.fillStyle = S.V.xmas ? '#3f7a5a' : '#2f8a4c';
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.beginPath(); g.ellipse(x - 20 + Math.cos(a) * 22, y - 78 + Math.sin(a) * 9, 24, 7, a, 0, TAU); g.fill(); }
    if (S.V.xmas) { g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(x - 14, y - 84, 18, 4, 0, 0, TAU); g.fill(); }
  }
  function drawFallCliff(g) {
    // falaise et bassin au pied de la cascade
    g.fillStyle = pick('#4fa3d6', '#4386b0', '#1d3a64'); g.beginPath(); g.ellipse(1450, 402, 46, 16, 0, 0, TAU); g.fill();
    g.fillStyle = pick('#6a6478', '#5d546c', '#2c283c'); g.fillRect(1422, 250, 56, 150);
  }
  function drawLampPost(g, x, y) {
    g.fillStyle = '#3a2f3f'; g.fillRect(x - 2, y - 40, 4, 40);
    g.fillStyle = '#2a2230'; g.fillRect(x - 7, y - 50, 14, 11);
    g.fillStyle = S.V.night || S.V.dusk ? '#ffd77a' : '#e9e2c8'; g.fillRect(x - 5, y - 48, 10, 7);
    if (S.V.xmas) { g.fillStyle = '#c0392b'; g.fillRect(x - 6, y - 38, 12, 4); }
  }
  function drawFountain(g) {
    const { x, y } = XTREE;
    const V = S.V;
    shadow(g, x, y + 4, 54, 14);
    g.fillStyle = pick('#b7b4c0', '#a6a2b0', '#6c6a80'); g.beginPath(); g.ellipse(x, y - 4, 50, 22, 0, 0, TAU); g.fill();
    g.fillStyle = pick('#6ec0ee', '#5aa0cc', '#2c4f80'); g.beginPath(); g.ellipse(x, y - 6, 40, 16, 0, 0, TAU); g.fill();
    g.fillStyle = pick('#b7b4c0', '#a6a2b0', '#6c6a80'); g.fillRect(x - 5, y - 44, 10, 38);
    g.beginPath(); g.ellipse(x, y - 44, 18, 6, 0, 0, TAU); g.fill();
  }
  function drawXmasTree(g) {
    const { x, y } = XTREE;
    shadow(g, x, y + 4, 70, 16);
    g.fillStyle = '#6b4424'; g.fillRect(x - 10, y - 30, 20, 30);
    g.fillStyle = '#c0392b'; g.fillRect(x - 22, y - 14, 44, 16);
    const col = pick('#1f6a3e', '#1c5c38', '#0e3424');
    for (let i = 0; i < 4; i++) {
      const top = y - 236 + i * 48; const by = y - 60 + i * 0 - (3 - i) * 40; const hw = 34 + i * 18;
      g.fillStyle = col; g.beginPath(); g.moveTo(x, top); g.lineTo(x - hw, by + 20); g.quadraticCurveTo(x, by + 34, x + hw, by + 20); g.closePath(); g.fill();
      g.fillStyle = pick('#ffffff', '#f2e6ee', '#c4cfe6'); g.beginPath(); g.moveTo(x, top); g.lineTo(x - hw * 0.4, top + (by - top) * 0.4); g.quadraticCurveTo(x, top + (by - top) * 0.32, x + hw * 0.4, top + (by - top) * 0.4); g.closePath(); g.fill();
    }
    // cadeaux au pied
    for (const [dx, w, h, c] of [[-56, 24, 18, '#3b8bff'], [-30, 20, 22, '#ffd23f'], [34, 26, 20, '#b14dff'], [58, 18, 16, '#3ddc5a']]) {
      g.fillStyle = c; g.fillRect(x + dx - w / 2, y + 4 - h, w, h);
      g.fillStyle = '#fff'; g.fillRect(x + dx - 2, y + 4 - h, 4, h); g.fillRect(x + dx - w / 2, y + 4 - h / 2 - 2, w, 4);
    }
  }

  // ---------- Animations (chaque image) ----------
  function smoke(g, x, y, t) {
    for (let i = 0; i < 3; i++) {
      const k = (t / 2400 + i / 3) % 1;
      g.fillStyle = `rgba(230,230,240,${0.42 * (1 - k)})`;
      g.beginPath(); g.arc(x + Math.sin(k * 6 + i) * 6, y - k * 46, 6 + k * 9, 0, TAU); g.fill();
    }
  }
  function lampGlow(g, x, y, t) {
    if (!(S.V.night || S.V.dusk)) return;
    g.save(); g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.2 + Math.sin(t / 400 + x) * 0.04; g.fillStyle = '#ffcf6a';
    g.beginPath(); g.arc(x, y - 4, 34, 0, TAU); g.fill(); g.restore();
  }
  const XLIGHTS = ['#ff3b3b', '#ffd23f', '#3ddc5a', '#3bb8ff', '#ff7ad9'];
  function garland(g, pts, t, seed = 0) {
    if (!S.V.xmas) return;
    g.strokeStyle = 'rgba(30,60,30,.7)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.stroke();
    let k = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]; const [bx, by] = pts[i + 1];
      const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 12));
      for (let j = 0; j < n; j++, k++) {
        const on = Math.sin(t / 300 + k * 1.7 + seed) > -0.2;
        const c = XLIGHTS[(k + seed) % XLIGHTS.length];
        const px = ax + ((bx - ax) * j) / n; const py = ay + ((by - ay) * j) / n + 2;
        g.fillStyle = on ? c : 'rgba(80,80,80,.6)';
        g.beginPath(); g.arc(px, py, on ? 2.6 : 2, 0, TAU); g.fill();
        if (on && (S.V.night || S.V.dusk)) { g.globalAlpha = 0.35; g.beginPath(); g.arc(px, py, 7, 0, TAU); g.fill(); g.globalAlpha = 1; }
      }
    }
  }
  function dynHouse(g, x, y, t) {
    smoke(g, x + 35, y - 132, t);
    garland(g, [[x - 74, y - 76], [x, y - 128], [x + 74, y - 76]], t, 3);
    if (S.badges.maison) { g.fillStyle = '#ff4d6d'; g.fillRect(x + 81, y - 38, 3, 11); g.fillRect(x + 81, y - 38, 8, 5); }
  }
  function dynNiche(g, x, y, t) {
    const P = ME() && ME().character.pets;
    const pet = P && P.list && P.list.find((p) => p.id === P.active);
    if (pet && window.drawPet) drawPet(g, x - 44, y + 4, pet.skin ? `${pet.species}:${pet.skin}` : pet.species, { t, size: 0.6, facing: 1, sleep: S.V.night });
    garland(g, [[x - 33, y - 32], [x, y - 56], [x + 33, y - 32]], t, 1);
  }
  function dynHall(g, x, y, t) {
    const bob = Math.sin(t / 600) * 3;
    g.save(); g.translate(x, y - 176 + bob);
    if (S.V.night || S.V.dusk) { g.globalAlpha = 0.3; g.fillStyle = '#ffe48a'; g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.fill(); g.globalAlpha = 1; }
    g.fillStyle = '#ffcf3a'; g.beginPath(); g.moveTo(-14, -12); g.lineTo(14, -12); g.quadraticCurveTo(13, 8, 0, 10); g.quadraticCurveTo(-13, 8, -14, -12); g.fill();
    g.fillRect(-3, 9, 6, 6); g.fillRect(-9, 14, 18, 4);
    g.strokeStyle = '#ffcf3a'; g.lineWidth = 3; g.beginPath(); g.arc(-15, -5, 6, Math.PI / 2, Math.PI * 1.5); g.stroke(); g.beginPath(); g.arc(15, -5, 6, -Math.PI / 2, Math.PI / 2); g.stroke();
    g.restore();
    garland(g, [[x - 118, y - 112], [x, y - 152], [x + 118, y - 112]], t, 2);
  }
  function dynGym(g, x, y, t) {
    const a = Math.sin(t / 260) * 0.18;
    g.save(); g.translate(x + 96, y); g.rotate(a);
    g.fillStyle = '#6b4424'; g.fillRect(-2, -40, 4, 40);
    g.fillStyle = '#d8b56a'; g.beginPath(); g.ellipse(0, -46, 11, 16, 0, 0, TAU); g.fill(); g.fillRect(-16, -50, 32, 5);
    g.beginPath(); g.arc(0, -66, 7, 0, TAU); g.fill();
    g.strokeStyle = '#c0392b'; g.lineWidth = 2; g.beginPath(); g.arc(0, -46, 6, 0, TAU); g.stroke();
    if (S.V.xmas) { g.fillStyle = '#e8343a'; g.beginPath(); g.moveTo(-7, -70); g.lineTo(0, -84); g.lineTo(7, -70); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -85, 2.5, 0, TAU); g.fill(); }
    g.restore();
    garland(g, [[x - 76, y - 86], [x + 76, y - 86]], t, 4);
  }
  function dynCasino(g, x, y, t) {
    for (let i = 0; i < 20; i++) {
      const on = (Math.floor(t / 200) + i) % 3 === 0;
      g.fillStyle = on ? '#ffe27a' : '#8a6a2a';
      g.beginPath(); g.arc(x - 92 + i * 9.7, y - 114, 2.8, 0, TAU); g.fill();
    }
    const blink = Math.sin(t / 160) > -0.85;
    g.save();
    g.font = '900 26px Orbitron, system-ui'; g.textAlign = 'center';
    g.shadowColor = '#ff3fd8'; g.shadowBlur = blink ? 16 : 2;
    g.fillStyle = blink ? '#ff9af0' : '#7a3a70'; g.fillText('CASINO', x, y - 74);
    g.restore();
  }
  function dynTavern(g, x, y, t) {
    const sw = Math.sin(t / 700) * 0.12;
    g.save(); g.translate(x + 88, y - 66); g.rotate(sw);
    g.fillStyle = '#c8955a'; g.strokeStyle = '#5a3a1e'; g.lineWidth = 2; g.beginPath(); g.roundRect(-14, 4, 28, 26, 4); g.fill(); g.stroke();
    g.fillStyle = '#ffcf3a'; g.fillRect(-7, 10, 11, 15); g.fillStyle = '#fff'; g.fillRect(-8, 8, 13, 4);
    g.strokeStyle = '#ffcf3a'; g.lineWidth = 2.5; g.beginPath(); g.arc(5, 17, 4, -Math.PI / 2, Math.PI / 2); g.stroke();
    g.restore();
    for (let i = 0; i < 3; i++) {
      const k = (t / 2600 + i / 3) % 1;
      const bx = x - 30 + i * 30 + Math.sin(k * 6 + i) * 6; const by = y - 132 - k * 46;
      g.globalAlpha = Math.sin(k * Math.PI);
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(bx - 13, by - 9, 26, 18, 8); g.fill();
      g.beginPath(); g.moveTo(bx - 4, by + 8); g.lineTo(bx - 8, by + 14); g.lineTo(bx + 2, by + 8); g.fill();
      g.fillStyle = ['#ff5a8a', '#3b8bff', '#ff9a1f'][i];
      for (let d = -1; d <= 1; d++) { g.beginPath(); g.arc(bx + d * 6, by, 2, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
    }
    garland(g, [[x - 80, y - 80], [x, y - 126], [x + 80, y - 80]], t, 5);
  }
  function dynMarket(g, x, y, t) {
    if (S.V.xmas) garland(g, [[x - 152, y - 76], [x + 152, y - 76]], t, 6);
  }
  function dynArena(g, x, y, t) {
    for (const sx of [-110, -55, 0, 55, 110]) {
      const fy = y - 96 + Math.abs(sx) * 0.25;
      g.fillStyle = '#4a3a2a'; g.fillRect(x + sx - 1, fy, 2, 36);
      g.fillStyle = sx % 110 ? '#b83cff' : '#29e7ff';
      const w = Math.sin(t / 300 + sx) * 3;
      g.beginPath(); g.moveTo(x + sx + 1, fy); g.lineTo(x + sx + 22 + w, fy + 6); g.lineTo(x + sx + 1, fy + 12); g.closePath(); g.fill();
    }
    const on = Math.floor(t / 600) % 2;
    g.fillStyle = on ? '#ff3a5a' : '#c0203a'; g.beginPath(); g.roundRect(x - 26, y - 116, 52, 16, 4); g.fill();
    g.fillStyle = '#fff'; g.font = '800 11px system-ui'; g.textAlign = 'center'; g.fillText('● LIVE', x, y - 104);
  }
  function dynDungeon(g, x, y, t) {
    if (Math.sin(t / 900) > 0.2) { g.fillStyle = '#ff4d6d'; g.beginPath(); g.arc(x - 7, y - 34, 2.4, 0, TAU); g.arc(x + 7, y - 34, 2.4, 0, TAU); g.fill(); }
    for (const sx of [-54, 54]) {
      const f = Math.sin(t / 90 + sx) * 2;
      g.fillStyle = '#ff9a1f'; g.beginPath(); g.ellipse(x + sx, y - 52 + f * 0.3, 6, 10 + f, 0, 0, TAU); g.fill();
      g.fillStyle = '#ffe27a'; g.beginPath(); g.ellipse(x + sx, y - 50, 3, 6, 0, 0, TAU); g.fill();
      if (S.V.night || S.V.dusk) { g.save(); g.globalAlpha = 0.18; g.fillStyle = '#ff9a1f'; g.beginPath(); g.arc(x + sx, y - 50, 28, 0, TAU); g.fill(); g.restore(); }
    }
    // chauve-souris qui sortent de la grotte
    if (window.drawMonster) { const k = (t / 5000) % 1; drawMonster(g, x - 10 + Math.sin(k * TAU) * 60, y - 90 - k * 40, { kind: 'chauve_souris' }, { scale: 0.45, t }); }
  }
  function dynDock(g, x, y, t) {
    const bob = Math.sin(t / 700) * 2;
    // barque amarrée
    g.fillStyle = '#8a5a30'; g.beginPath(); g.moveTo(x - 150, y - 10 + bob); g.lineTo(x - 100, y - 10 + bob); g.quadraticCurveTo(x - 106, y + 4 + bob, x - 114, y + 4 + bob); g.lineTo(x - 138, y + 4 + bob); g.quadraticCurveTo(x - 146, y + 2 + bob, x - 150, y - 10 + bob); g.fill();
    // canne et bouchon
    g.strokeStyle = '#6b4424'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 96, y - 24); g.quadraticCurveTo(x - 120, y - 60, x - 150, y - 62); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 150, y - 62); g.lineTo(x - 160, y - 30 + bob); g.stroke();
    g.fillStyle = '#e8343a'; g.beginPath(); g.arc(x - 160, y - 30 + bob, 3, 0, TAU); g.fill();
    // poisson qui saute
    const j = (t / 5200) % 1;
    if (j < 0.12) { const k = j / 0.12; g.fillStyle = '#ffb04a'; g.save(); g.translate(LAKE.cx - 80 + k * 50, LAKE.cy - 20 - Math.sin(k * Math.PI) * 30); g.rotate(-0.8 + k * 1.6); g.beginPath(); g.ellipse(0, 0, 9, 4.5, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(-8, 0); g.lineTo(-14, -5); g.lineTo(-14, 5); g.fill(); g.restore(); }
    // reflets du lac
    g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { const k = (t / 3000 + i / 6) % 1; g.globalAlpha = 1 - k; g.beginPath(); g.ellipse(LAKE.cx - 160 + i * 60, LAKE.cy - 50 + (i % 3) * 40, 6 + k * 14, 2 + k * 3, 0, 0, TAU); g.stroke(); }
    g.globalAlpha = 1;
  }
  const WILD_MOBS = [['squelette', 0.6], ['gobelin', 0.55], ['slime', 0.55], ['squelette', 0.5], ['gobelin', 0.5]];
  function dynWilds(g, x, y, t) {
    if (window.drawMonster) {
      WILD_MOBS.forEach(([kind, s], i) => {
        const k = (t / (6000 + i * 900) + i * 0.21) % 1;
        const cx = x - 160 + i * 80 + Math.sin(k * TAU) * 40;
        const cy = y + 60 - (i % 2) * 120 + Math.cos(k * TAU) * 16;
        drawMonster(g, cx, cy, { kind }, { scale: s, t: t + i * 300, facing: Math.cos(k * TAU) > 0 ? 1 : -1 });
      });
      drawMonster(g, x + 30 + Math.sin(t / 700) * 50, y - 140 + Math.sin(t / 300) * 6, { kind: 'chauve_souris' }, { scale: 0.45, t });
    }
    for (let i = 0; i < 5; i++) {
      const k = (t / 9000 + i / 5) % 1;
      g.fillStyle = `rgba(190,150,230,${0.16 * Math.sin(k * Math.PI)})`;
      g.beginPath(); g.ellipse(x - 250 + k * 520, y - 30 - i * 40 + 120, 90, 20, 0, 0, TAU); g.fill();
    }
  }
  function dynLighthouse(g, x, y, t) {
    if (!(S.V.night || S.V.dusk)) return;
    const a = (t / 1600) % TAU;
    g.save(); g.globalCompositeOperation = 'lighter';
    const len = 420;
    const grd = g.createRadialGradient(x, y - 188, 4, x, y - 188, len);
    grd.addColorStop(0, 'rgba(255,240,170,.55)'); grd.addColorStop(1, 'rgba(255,240,170,0)');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(x, y - 188); g.arc(x, y - 188, len, a - 0.14, a + 0.14); g.closePath(); g.fill();
    g.restore();
  }
  function dynMill(g, x, y, t) {
    const a = t / 900;
    g.save(); g.translate(x, y - 108);
    g.strokeStyle = '#5a3a1e'; g.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      g.save(); g.rotate(a + (i * Math.PI) / 2);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -70); g.stroke();
      g.fillStyle = S.V.night ? '#8a8070' : '#f4ecdc'; g.fillRect(2, -68, 16, 52);
      g.strokeStyle = 'rgba(90,60,30,.6)'; g.lineWidth = 1; for (let k = -62; k < -16; k += 9) { g.beginPath(); g.moveTo(2, k); g.lineTo(18, k); g.stroke(); }
      g.strokeStyle = '#5a3a1e'; g.lineWidth = 4;
      g.restore();
    }
    g.fillStyle = '#3a2410'; g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill();
    g.restore();
  }
  function dynWaterfall(g, t) {
    const x = 1450;
    const fall = S.V.xmas ? 'rgba(220,240,255,.85)' : 'rgba(170,220,255,.85)';
    g.fillStyle = fall; g.fillRect(x - 18, 250, 36, 150);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2;
    for (let i = 0; i < 5; i++) { const k = (t / 500 + i / 5) % 1; g.beginPath(); g.moveTo(x - 14 + i * 7, 250 + k * 140); g.lineTo(x - 14 + i * 7, 268 + k * 140); g.stroke(); }
    for (let i = 0; i < 6; i++) { const k = (t / 700 + i / 6) % 1; g.fillStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; g.beginPath(); g.arc(x - 30 + i * 12, 400 - k * 14, 5 + k * 6, 0, TAU); g.fill(); }
  }
  function dynFountain(g, t) {
    const { x, y } = XTREE;
    for (let i = 0; i < 8; i++) {
      const k = (t / 900 + i / 8) % 1; const a = (i / 8) * TAU;
      g.fillStyle = `rgba(200,235,255,${0.8 * (1 - k)})`;
      g.beginPath(); g.arc(x + Math.cos(a) * k * 30, y - 50 + k * 40 - Math.sin(k * Math.PI) * 16, 2.6, 0, TAU); g.fill();
    }
  }
  function dynXmasTree(g, t) {
    const { x, y } = XTREE;
    const sh = S.shake.tree > t ? Math.sin(t / 30) * 3 : 0;
    g.save(); g.translate(sh, 0);
    // boules et guirlandes qui clignotent
    const rr = rng(5);
    for (let i = 0; i < 34; i++) {
      const lvl = Math.floor(rr() * 4);
      const hw = 30 + lvl * 18; const ty = y - 210 + lvl * 48 + rr() * 34;
      const tx = x + (rr() * 2 - 1) * hw * ((ty - (y - 236)) / 230 + 0.25);
      const on = Math.sin(t / 260 + i * 2.1) > -0.3;
      const c = XLIGHTS[i % XLIGHTS.length];
      g.fillStyle = on ? c : 'rgba(70,70,70,.7)';
      g.beginPath(); g.arc(tx, ty, i % 3 ? 3 : 5, 0, TAU); g.fill();
      if (on) { g.globalAlpha = 0.35; g.beginPath(); g.arc(tx, ty, 9, 0, TAU); g.fill(); g.globalAlpha = 1; }
    }
    // étoile au sommet
    const p = 1 + Math.sin(t / 300) * 0.12;
    g.save(); g.translate(x, y - 240); g.scale(p, p);
    g.fillStyle = '#ffd23f'; g.shadowColor = '#ffd23f'; g.shadowBlur = 18;
    g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * TAU; const rad = k % 2 ? 6 : 15; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } g.closePath(); g.fill();
    g.restore();
    g.restore();
  }
  function drawSnowman(g, t) {
    const { x, y } = SNOWMAN;
    const sh = S.shake.snowman > t ? Math.sin(t / 25) * 0.12 : 0;
    g.save(); g.translate(x, y); g.rotate(sh);
    shadow(g, 0, 2, 30, 8);
    const snow = pick('#ffffff', '#f4e8f0', '#cdd6ec');
    g.fillStyle = snow; g.strokeStyle = 'rgba(120,140,170,.6)'; g.lineWidth = 1.5;
    for (const [cy, rad] of [[-20, 22], [-54, 16], [-80, 12]]) { g.beginPath(); g.arc(0, cy, rad, 0, TAU); g.fill(); g.stroke(); }
    g.fillStyle = '#1a1626'; g.beginPath(); g.arc(-4, -83, 1.8, 0, TAU); g.arc(4, -83, 1.8, 0, TAU); g.fill();
    for (const cy of [-60, -52, -44]) { g.beginPath(); g.arc(0, cy, 1.8, 0, TAU); g.fill(); }
    g.fillStyle = '#ff8a1f'; g.beginPath(); g.moveTo(0, -79); g.lineTo(12, -77); g.lineTo(0, -75); g.fill();
    g.fillStyle = '#c0392b'; g.fillRect(-12, -70, 24, 5); g.fillRect(6, -70, 5, 14);
    g.fillStyle = '#1a1626'; g.fillRect(-11, -96, 22, 4); g.fillRect(-7, -112, 14, 16);
    g.strokeStyle = '#5a3a1e'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-14, -56); g.lineTo(-30, -68); g.moveTo(14, -56); g.lineTo(30, -66); g.stroke();
    g.restore();
  }

  // ---------- Secrets (dessins discrets dans le décor) ----------
  const SECRET_DRAW = {
    epee: { s: (g, x, y) => { drawRock(g, x, y + 8, 1.6, false); g.fillStyle = '#c9ced8'; g.fillRect(x - 2, y - 30, 4, 28); g.fillStyle = '#8a6a2a'; g.fillRect(x - 9, y - 32, 18, 4); g.fillRect(x - 2, y - 42, 4, 10); g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x, y - 43, 3, 0, TAU); g.fill(); } },
    bouteille: { d: (g, x, y, t) => { const b = Math.sin(t / 600) * 1.5; g.save(); g.translate(x, y + b); g.rotate(0.5); g.fillStyle = 'rgba(120,200,140,.85)'; g.beginPath(); g.roundRect(-4, -10, 8, 16, 3); g.fill(); g.fillRect(-2, -15, 4, 6); g.fillStyle = '#f4e8c8'; g.fillRect(-2, -6, 4, 8); g.restore(); } },
    tresor: { s: (g, x, y) => { g.strokeStyle = '#a01818'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 9, y - 7); g.lineTo(x + 9, y + 7); g.moveTo(x + 9, y - 7); g.lineTo(x - 9, y + 7); g.stroke(); g.fillStyle = '#8a5a30'; g.fillRect(x + 14, y - 10, 16, 12); g.fillStyle = '#ffd23f'; g.fillRect(x + 14, y - 6, 16, 2); } },
    sirene: { d: (g, x, y, t) => {
      if (!S.V.night) return;
      // rocher éclairé par le phare, sirène qui balance sa queue
      g.fillStyle = '#3a3a4a'; g.beginPath(); g.ellipse(x, y + 4, 26, 10, 0, 0, TAU); g.fill();
      g.fillStyle = '#4a4a5c'; g.beginPath(); g.moveTo(x - 22, y + 4); g.quadraticCurveTo(x - 6, y - 16, x + 18, y + 2); g.fill();
      const sw = Math.sin(t / 500) * 0.35;
      g.save(); g.translate(x + 8, y - 2); g.rotate(sw);
      g.fillStyle = '#2fd3a0'; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(14, 4, 20, -2); g.lineTo(26, -8); g.lineTo(24, 2); g.lineTo(28, 6); g.lineTo(18, 4); g.quadraticCurveTo(10, 8, 0, 6); g.closePath(); g.fill();
      g.restore();
      g.fillStyle = '#2fd3a0'; g.beginPath(); g.ellipse(x + 4, y - 4, 7, 5, 0, 0, TAU); g.fill();
      g.fillStyle = '#f2c9a8'; g.fillRect(x - 1, y - 18, 7, 13);
      g.beginPath(); g.arc(x + 2.5, y - 22, 5, 0, TAU); g.fill();
      g.fillStyle = '#ff6a9a'; g.beginPath(); g.moveTo(x - 3, y - 24); g.quadraticCurveTo(x - 9, y - 12, x - 6, y - 4); g.lineTo(x - 1, y - 14); g.quadraticCurveTo(x + 2, y - 30, x + 8, y - 24); g.closePath(); g.fill();
      if (Math.floor(t / 1800) % 3 === 0) { g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '10px "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.fillText('♪', x + 14 + Math.sin(t / 300) * 3, y - 30 - (t % 1800) / 90); }
      g.globalAlpha = 0.1 + 0.08 * Math.sin(t / 400); g.fillStyle = '#bff8ff'; g.beginPath(); g.arc(x + 2, y - 10, 18, 0, TAU); g.fill(); g.globalAlpha = 1;
    } },
    chat: { d: (g, x, y, t) => { const br = Math.sin(t / 900) * 0.6; g.fillStyle = '#e88a3a'; g.beginPath(); g.ellipse(x, y, 10 + br, 6, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(x - 9, y - 3, 5, 0, TAU); g.fill(); g.beginPath(); g.moveTo(x - 13, y - 6); g.lineTo(x - 12, y - 12); g.lineTo(x - 9, y - 7); g.moveTo(x - 7, y - 7); g.lineTo(x - 5, y - 12); g.lineTo(x - 4, y - 6); g.fill(); g.strokeStyle = '#e88a3a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + 9, y); g.quadraticCurveTo(x + 18, y - 2 + Math.sin(t / 400) * 3, x + 16, y - 9); g.stroke(); if (Math.floor(t / 1500) % 2) { g.fillStyle = '#fff'; g.font = '700 8px system-ui'; g.fillText('z', x - 4, y - 16); } } },
    fantome: { d: (g, x, y, t) => { const a = 0.18 + 0.12 * Math.sin(t / 800); g.globalAlpha = a; g.fillStyle = '#e8f0ff'; g.beginPath(); g.arc(x, y - 16 + Math.sin(t / 500) * 3, 11, Math.PI, 0); g.lineTo(x + 11, y + 2); for (let k = 0; k < 4; k++) g.lineTo(x + 11 - (k + 0.5) * 5.5, y + (k % 2 ? 2 : -3)); g.lineTo(x - 11, y + 2); g.closePath(); g.fill(); g.fillStyle = '#1a1626'; g.fillRect(x - 5, y - 19, 3, 4); g.fillRect(x + 2, y - 19, 3, 4); g.globalAlpha = 1; } },
    canard: { d: (g, x, y, t) => { const b = Math.sin(t / 500) * 1.2; g.fillStyle = '#ffd23f'; g.beginPath(); g.ellipse(x, y + b, 8, 5, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(x - 5, y - 6 + b, 4, 0, TAU); g.fill(); g.fillStyle = '#ff8a1f'; g.fillRect(x - 12, y - 6 + b, 4, 2); g.fillStyle = '#1a1626'; g.fillRect(x - 6, y - 8 + b, 1.5, 1.5); } },
    champignon: { s: (g, x, y) => { g.fillStyle = '#f4ead8'; g.fillRect(x - 4, y - 8, 8, 8); g.fillStyle = '#2fbf4a'; g.beginPath(); g.arc(x, y - 8, 10, Math.PI, 0); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x - 4, y - 12, 2.4, 0, TAU); g.arc(x + 5, y - 11, 2, 0, TAU); g.fill(); g.fillStyle = '#1a1626'; g.fillRect(x - 3, y - 6, 1.5, 3); g.fillRect(x + 1.5, y - 6, 1.5, 3); } },
    toile: { s: (g, x, y) => { g.strokeStyle = 'rgba(240,240,255,.7)'; g.lineWidth = 1; for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; g.beginPath(); g.moveTo(x, y - 20); g.lineTo(x + Math.cos(a) * 26, y - 20 + Math.sin(a) * 26); g.stroke(); } for (const rr of [8, 15, 22]) { g.beginPath(); g.arc(x, y - 20, rr, 0, TAU); g.stroke(); } g.fillStyle = '#1a1626'; g.beginPath(); g.arc(x + 4, y - 16, 3, 0, TAU); g.fill(); } },
    mimic: { d: (g, x, y, t) => { const open = Math.floor(t / 3000) % 4 === 0 ? 3 : 0; g.fillStyle = '#a8703e'; g.fillRect(x - 9, y - 9, 18, 10); g.fillStyle = '#8a5a30'; g.fillRect(x - 9, y - 15 - open, 18, 6); g.fillStyle = '#ffd23f'; g.fillRect(x - 2, y - 10 - open, 4, 3); if (open) { g.fillStyle = '#fff'; for (let k = -7; k < 8; k += 4) { g.beginPath(); g.moveTo(k, 0); } g.fillStyle = '#1a0a10'; g.fillRect(x - 8, y - 9 - open, 16, open); g.fillStyle = '#fff'; for (let k = -7; k < 8; k += 4) g.fillRect(x + k, y - 9 - open, 2, 2); } } },
    statuette: {
      s: (g, x, y) => statuette(g, x, y),
      // derrière la cascade, mais pas invisible : on la devine à travers l'eau (et un reflet doré passe de temps en temps)
      over: true,
      d: (g, x, y, t) => {
        g.save(); g.globalAlpha = 0.32; statuette(g, x, y); g.restore();
        const k = (t % 4200) / 4200;
        if (k < 0.18) { const a = Math.sin((k / 0.18) * Math.PI); g.save(); g.globalAlpha = 0.75 * a; g.fillStyle = '#fff6c8'; g.beginPath(); for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU; const rad = i % 2 ? 1.5 : 5; g.lineTo(x + 4 + Math.cos(an) * rad, y - 16 + Math.sin(an) * rad); } g.closePath(); g.fill(); g.restore(); }
      },
    },
    loupgarou: { d: (g, x, y, t) => {
      if (!S.V.night) return;
      // silhouette sur un rocher, la lune derrière lui, yeux jaunes ; il hurle de temps en temps
      g.globalAlpha = 0.35; g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(x + 10, y - 46, 24, 0, TAU); g.fill(); g.globalAlpha = 1;
      g.fillStyle = '#2a2638'; g.beginPath(); g.ellipse(x, y + 2, 24, 8, 0, 0, TAU); g.fill();
      const howl = Math.floor(t / 2600) % 3 === 0;
      g.fillStyle = '#15121e';
      g.beginPath(); g.ellipse(x - 2, y - 14, 9, 13, 0.15, 0, TAU); g.fill();
      g.save(); g.translate(x + 2, y - 28); g.rotate(howl ? -0.7 : -0.1);
      g.beginPath(); g.ellipse(0, 0, 6, 6, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(3, -2); g.lineTo(13, 0); g.lineTo(4, 4); g.fill();
      g.beginPath(); g.moveTo(-4, -4); g.lineTo(-3, -12); g.lineTo(0, -5); g.moveTo(1, -5); g.lineTo(3, -12); g.lineTo(4, -4); g.fill();
      g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(3, -1, 1.4, 0, TAU); g.fill();
      g.restore();
      g.strokeStyle = '#15121e'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(-8, -6); g.quadraticCurveTo(-18, -2, -16, -14 + Math.sin(t / 400) * 2); g.stroke();
      if (howl) { g.fillStyle = 'rgba(255,246,200,.9)'; g.font = 'italic 700 10px Georgia, serif'; g.textAlign = 'center'; g.fillText('Aouuuh…', x + 26, y - 50 - ((t % 2600) / 2600) * 10); }
    } },
  };

  function statuette(g, x, y) {
    g.fillStyle = '#ffcf3a'; g.fillRect(x - 6, y - 4, 12, 4); g.beginPath(); g.arc(x, y - 14, 7, 0, TAU); g.fill(); g.fillRect(x - 5, y - 10, 10, 8);
    g.fillStyle = '#b8860b'; g.fillRect(x - 3, y - 16, 2, 2); g.fillRect(x + 1, y - 16, 2, 2);
  }

  // ---------- Tuiles du décor fixe ----------
  const TILE = 512;
  const LEVELS = [0.12, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6];
  const bucket = (zd) => LEVELS.find((l) => l >= zd * 0.95) || LEVELS[LEVELS.length - 1];
  function variantKey() {
    const ph = skyPhase();
    const st = (ME() && ME().character.house && me.character.house.style) || {};
    return `${xmasOn() ? 'x' : 'n'}${ph.night ? 'N' : ph.dusk ? 'D' : 'J'}${st.murs || ''}${st.toit || ''}`;
  }
  function renderStatic(g, rect, lod) {
    CUR = g;
    drawGround(g, rect, lod);
    const xm = S.V.xmas;
    for (const it of S.scene.items) {
      if (!it.s) continue;
      if (it.only === 'xmas' && !xm) continue;
      if (it.only === 'normal' && xm) continue;
      const b = it.bb;
      if (b[2] < rect[0] || b[0] > rect[2] || b[3] < rect[1] || b[1] > rect[3]) continue;
      it.s(g, lod);
    }
    drawRegionNames(g);
    // bordure façon parchemin
    g.strokeStyle = 'rgba(70,45,20,.55)'; g.lineWidth = 14; g.strokeRect(7, 7, W - 14, H - 14);
    g.strokeStyle = 'rgba(255,240,200,.5)'; g.lineWidth = 3; g.strokeRect(20, 20, W - 40, H - 40);
    CUR = null;
  }
  function getTile(b, tx, ty) {
    const key = `${b}|${tx}|${ty}`;
    let c = S.tiles.get(key);
    if (c) return c;
    if (S.budget <= 0) return null;
    S.budget -= 1;
    c = document.createElement('canvas');
    c.width = TILE; c.height = TILE;
    const T = TILE / b;
    const g = c.getContext('2d');
    g.setTransform(b, 0, 0, b, -tx * TILE, -ty * TILE);
    renderStatic(g, [tx * T, ty * T, (tx + 1) * T, (ty + 1) * T], b);
    S.tiles.set(key, c);
    S.tileOrder.push(key);
    while (S.tileOrder.length > 140) S.tiles.delete(S.tileOrder.shift());
    return c;
  }
  function ensureVariant() {
    const v = variantKey();
    if (v === S.variant && S.overview) return;
    S.variant = v;
    const ph = skyPhase();
    S.V = { xmas: v[0] === 'x', night: ph.night, dusk: ph.dusk };
    S.tiles.clear(); S.tileOrder = [];
    const b0 = 0.25;
    const o = document.createElement('canvas');
    o.width = Math.round(W * b0); o.height = Math.round(H * b0);
    const g = o.getContext('2d');
    g.setTransform(b0, 0, 0, b0, 0, 0);
    renderStatic(g, [0, 0, W, H], b0);
    S.overview = o;
  }

  // ---------- Vue, zoom, déplacement ----------
  function fitZoom() { return S.phone ? S.ch / H : Math.min(S.cw / W, S.ch / H); }
  function clampView() {
    const v = S.view;
    const zf = fitZoom();
    v.z = clamp(v.z, zf, 3);
    const vw = S.cw / v.z; const vh = S.ch / v.z;
    v.x = vw >= W ? (W - vw) / 2 : clamp(v.x, 0, W - vw);
    v.y = vh >= H ? (H - vh) / 2 : clamp(v.y, 0, H - vh);
    S.dirtySpots = true;
  }
  function home() {
    const z = fitZoom();
    S.view.z = z;
    S.view.x = PLAZA[0] - S.cw / z / 2;
    S.view.y = PLAZA[1] - S.ch / z / 2;
    clampView();
  }
  function zoomAt(f, sx, sy) {
    const v = S.view;
    const wx = v.x + sx / v.z; const wy = v.y + sy / v.z;
    v.z *= f;
    clampView();
    v.x = wx - sx / v.z; v.y = wy - sy / v.z;
    clampView();
  }
  const toWorld = (sx, sy) => [S.view.x + sx / S.view.z, S.view.y + sy / S.view.z];

  function resize() {
    const wrap = S.wrap;
    const cw = wrap.clientWidth;
    if (!cw) return;
    S.phone = cw < 640;
    const ch = S.phone ? Math.round(clamp(cw * 1.25, 420, window.innerHeight * 0.72)) : Math.round((cw * H) / W);
    S.dpr = Math.min(2, window.devicePixelRatio || 1);
    S.canvas.width = Math.round(cw * S.dpr);
    S.canvas.height = Math.round(ch * S.dpr);
    S.canvas.style.height = ch + 'px';
    wrap.style.height = ch + 'px';
    const first = !S.cw;
    S.cw = cw; S.ch = ch;
    if (first || !S.free) home(); else clampView();
    wrap.classList.toggle('phone', S.phone);
  }

  // ---------- Boutons des lieux (HTML) ----------
  function buildSpots() {
    S.spotsEl.innerHTML = S.places.map((p) => `<button type="button" class="map-spot" data-place="${p.id}" title="${esc(p.desc || p.label)}">
        <span class="ms-label"><span class="ms-arrow"></span><span class="ms-ico">${p.icon}</span>${esc(p.label)}<span class="ms-live" data-map-live="${p.id}"></span><span class="tab-badge" data-map-badge="${p.id}"></span></span></button>`).join('');
    S.spotsEl.querySelectorAll('.map-spot').forEach((b) => {
      b.onclick = () => { if (S.dragged) return; S.go(b.dataset.place); };
      b.onmouseenter = () => { S.hover = b.dataset.place; };
      b.onmouseleave = () => { if (S.hover === b.dataset.place) S.hover = null; };
      b.onfocus = b.onmouseenter; b.onblur = b.onmouseleave;
    });
    setBadges(S.badges);
    renderLiveCounts();
    S.dirtySpots = true;
  }
  function placeSpots() {
    const v = S.view;
    const edges = [];
    S.spotsEl.querySelectorAll('.map-spot').forEach((b) => {
      const [x, y, w, h] = SPOTS[b.dataset.place];
      const sx = (x - v.x) * v.z; const sy = (y - v.y) * v.z;
      const sw = w * v.z; const sh = h * v.z;
      const out = sx < 4 || sx > S.cw - 4 || sy - sh * 0.5 < 4 || sy > S.ch + sh * 0.2;
      b.classList.toggle('edge', out);
      if (out) {
        const ex = clamp(sx, 76, S.cw - 76); const ey = clamp(sy - sh * 0.5, 56, S.ch - 44);
        b.style.width = ''; b.style.height = '';
        edges.push({ b, ex, ey, tx: sx, ty: sy - sh * 0.5 });
      } else {
        b.style.left = sx - sw / 2 + 'px'; b.style.top = sy - sh + 'px'; b.style.width = sw + 'px'; b.style.height = sh + 'px';
      }
    });
    // étiquettes de bord : écartées les unes des autres le long de leur bord
    const placed = [];
    for (const e of edges) {
      const lw = (e.b.offsetWidth || 120) + 8; const lh = (e.b.offsetHeight || 26) + 6;
      const horiz = e.ey <= 56 || e.ey >= S.ch - 44; // en haut / en bas : on glisse en x ; sinon en y
      for (let k = 0; k < 12; k++) {
        const hit = placed.find((o) => Math.abs(o.x - e.ex) < (o.w + lw) / 2 && Math.abs(o.y - e.ey) < (o.h + lh) / 2);
        if (!hit) break;
        if (horiz) e.ex = clamp(hit.x + (e.ex >= hit.x ? 1 : -1) * ((hit.w + lw) / 2 + 2), 76, S.cw - 76);
        else e.ey = clamp(hit.y + (e.ey >= hit.y ? 1 : -1) * ((hit.h + lh) / 2 + 2), 56, S.ch - 44);
      }
      placed.push({ x: e.ex, y: e.ey, w: lw, h: lh });
      e.b.style.left = e.ex + 'px'; e.b.style.top = e.ey + 'px';
      e.b.querySelector('.ms-arrow').style.transform = `rotate(${Math.atan2(e.ty - e.ey, e.tx - e.ex)}rad)`;
    }
    S.dirtySpots = false;
  }
  function setBadges(b) {
    S.badges = b || {};
    if (!S.spotsEl) return;
    S.spotsEl.querySelectorAll('[data-map-badge]').forEach((el) => {
      const n = S.badges[el.dataset.mapBadge] || 0;
      el.textContent = n || '';
      el.classList.toggle('on', n > 0);
    });
  }
  function renderLiveCounts() {
    if (!S.spotsEl) return;
    const myId = ME() && ME().id;
    const counts = {};
    for (const p of S.live) if (p.id !== myId) counts[p.place] = (counts[p.place] || 0) + 1;
    S.spotsEl.querySelectorAll('[data-map-live]').forEach((el) => {
      const n = counts[el.dataset.mapLive] || 0;
      el.textContent = n ? `👥 ${n}` : '';
      el.classList.toggle('on', n > 0);
    });
    const list = document.getElementById('map-live-list');
    const others = S.live.filter((p) => p.id !== myId);
    const btn = document.getElementById('map-live-btn');
    if (btn) btn.innerHTML = `🟢 En ligne <b>${others.length}</b>`;
    if (list) {
      const label = (id) => { const p = S.places.find((x) => x.id === id); return p ? `${p.icon} ${p.label}` : '🗺️ Sur la carte'; };
      list.innerHTML = others.length
        ? others.map((p) => `<button type="button" class="ml-row" data-live-place="${esc(p.place)}"><b>${esc(p.name)}</b><span>${esc(p.act)}</span><small>${esc(label(p.place))}</small></button>`).join('')
        : '<p class="muted">Personne d\'autre pour l\'instant… Invite tes amis !</p>';
      list.querySelectorAll('[data-live-place]').forEach((b) => { b.onclick = () => focusPlace(b.dataset.livePlace); });
    }
  }
  function focusPlace(id) {
    const s = SPOTS[id] || [PLAZA[0], PLAZA[1] + 60, 0, 120];
    if (!S.free) setFree(true);
    S.view.z = Math.max(S.view.z, 1.1);
    S.view.x = s[0] - S.cw / S.view.z / 2; S.view.y = s[1] - s[3] / 2 - S.ch / S.view.z / 2;
    clampView();
  }

  // ---------- Joueurs en direct, héros ----------
  const LOOKS = new Map();
  function standPoint(p, i) {
    if (p.place === 'carte' || !SPOTS[p.place]) {
      const a = r2(i * 7.1, 3) * TAU; const d = 60 + r2(i, 9) * 100;
      return [PLAZA[0] + Math.cos(a) * d, PLAZA[1] + 30 + Math.sin(a) * d * 0.5];
    }
    const [x, y, w] = SPOTS[p.place];
    const k = i % 6; const row = Math.floor(i / 6);
    return [x - w * 0.4 + (k * w * 0.8) / 5, y + 26 + row * 26];
  }
  function drawLive(g, t, view) {
    const myId = ME() && ME().id;
    const per = {};
    const shown = [];
    S.live.forEach((p, i) => {
      if (p.id === myId) return;
      const k = per[p.place] = (per[p.place] || 0) + 1;
      const [bx, by] = standPoint(p, p.place === 'carte' ? i : k - 1);
      const wob = Math.sin(t / 900 + i) * 6;
      const x = bx + wob; const y = by;
      if (x < view[0] - 40 || x > view[2] + 40 || y < view[1] - 60 || y > view[3] + 40) return;
      shadow(g, x, y + 2, 9, 3);
      if (window.drawFighter) drawFighter(g, x, y - 16, { name: p.name, cls: p.cls, look: p.look, app: p.app }, { scale: 0.62, facing: Math.sin(t / 1800 + i) > 0 ? 1 : -1, bob: Math.sin(t / 400 + i) * 0.8 });
      shown.push({ x, y, p });
      if (S.view.z >= 0.75) {
        g.font = '700 10px "Segoe UI", system-ui'; g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(p.name, x, y - 38); g.fillStyle = '#fff'; g.fillText(p.name, x, y - 38);
      }
    });
    S.shown = shown;
  }
  function drawHero(g, t) {
    if (!ME() || !window.drawFighter) return;
    const [x, y] = SPOTS.heros;
    const me = ME();
    const c = me.character;
    const look = {};
    for (const [slot, item] of Object.entries(c.equipment || {})) if (item) look[slot] = item.rarity;
    shadow(g, x, y - 18, 22, 6);
    drawFighter(g, x, y - 52, { name: me.twitchDisplayName || me.username, cls: c.cls, look, app: { ...c.look, drawingPixels: c.look && c.look.drawing ? c.drawing : null } }, { scale: 1.45, facing: 1, bob: Math.sin(t / 500) * 1.2 });
    const P = c.pets;
    const fol = P && P.list && P.list.find((p) => p.id === P.follow && p.follower);
    if (fol && window.drawPet) drawPet(g, x + 34, y - 14, fol.skin ? `${fol.species}:${fol.skin}` : fol.species, { t, size: 0.55, facing: -1 });
  }

  // ---------- Effets (cadeaux, secrets trouvés) ----------
  function fxText(x, y, text, color = '#ffd23f') { S.fx.push({ kind: 'text', x, y, text, color, t0: performance.now(), life: 1800 }); }
  function fxGift(x, y) { S.fx.push({ kind: 'gift', x, y, t0: performance.now(), life: 1400 }); }
  function fxSpark(x, y) { S.fx.push({ kind: 'spark', x, y, t0: performance.now(), life: 900 }); }
  function drawFx(g, t) {
    S.fx = S.fx.filter((e) => t - e.t0 < e.life);
    for (const e of S.fx) {
      const k = (t - e.t0) / e.life;
      g.save();
      if (e.kind === 'text') {
        g.globalAlpha = 1 - k; g.font = `900 ${Math.round(20 / Math.max(0.6, S.view.z))}px "Segoe UI", system-ui`; g.textAlign = 'center';
        g.lineWidth = 4 / S.view.z; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(e.text, e.x, e.y - k * 60); g.fillStyle = e.color; g.fillText(e.text, e.x, e.y - k * 60);
      } else if (e.kind === 'gift') {
        const yy = e.y - 120 + Math.min(1, k * 2) * 110 - Math.sin(Math.min(1, k * 2) * Math.PI) * 30;
        g.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1;
        g.fillStyle = '#e8343a'; g.fillRect(e.x - 12, yy - 20, 24, 20); g.fillStyle = '#ffd23f'; g.fillRect(e.x - 2, yy - 20, 4, 20); g.fillRect(e.x - 12, yy - 12, 24, 4);
        g.beginPath(); g.ellipse(e.x - 5, yy - 23, 5, 3, -0.5, 0, TAU); g.ellipse(e.x + 5, yy - 23, 5, 3, 0.5, 0, TAU); g.fill();
      } else {
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; g.globalAlpha = 1 - k; g.fillStyle = i % 2 ? '#ffd23f' : '#fff'; g.beginPath(); g.arc(e.x + Math.cos(a) * k * 46, e.y + Math.sin(a) * k * 46, 3, 0, TAU); g.fill(); }
      }
      g.restore();
    }
  }

  // ---------- Image ----------
  function snowfall(g, t) {
    if (!S.V.xmas) return;
    g.fillStyle = 'rgba(255,255,255,.85)';
    const n = Math.round((S.cw * S.ch) / 9000);
    for (let i = 0; i < n; i++) {
      const sp = 20 + (i % 7) * 6;
      const x = ((i * 97.3 + Math.sin(t / 1300 + i) * 30 + t * 0.008 * (i % 3)) % S.cw + S.cw) % S.cw;
      const y = ((i * 53.7 + (t / 1000) * sp) % (S.ch + 20)) - 10;
      g.globalAlpha = 0.5 + (i % 5) * 0.1;
      g.beginPath(); g.arc(x, y, 1 + (i % 3) * 0.7, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }
  function draw(now) {
    if (!S.active) return;
    S.raf = requestAnimationFrame(draw);
    if (now - S.last < 33) return; // ~30 images/s
    S.last = now;
    ensureVariant();
    const g = S.ctx;
    const v = S.view;
    const zd = v.z * S.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = S.V.night ? '#0c1630' : '#2a5c8c';
    g.fillRect(0, 0, S.canvas.width, S.canvas.height);
    g.setTransform(zd, 0, 0, zd, -v.x * zd, -v.y * zd);
    g.imageSmoothingEnabled = true;
    g.drawImage(S.overview, 0, 0, W, H);
    const b = bucket(zd);
    const T = TILE / b;
    const view = [v.x, v.y, v.x + S.cw / v.z, v.y + S.ch / v.z];
    S.budget = S.tilesReady ? 3 : 6;
    let missing = 0;
    for (let ty = Math.max(0, Math.floor(view[1] / T)); ty * T < Math.min(H, view[3]); ty++) {
      for (let tx = Math.max(0, Math.floor(view[0] / T)); tx * T < Math.min(W, view[2]); tx++) {
        const c = getTile(b, tx, ty);
        if (c) g.drawImage(c, tx * T, ty * T, T + 1 / zd, T + 1 / zd); else missing++;
      }
    }
    S.tilesReady = missing === 0;
    // animations du décor (limitées à la vue)
    const xm = S.V.xmas;
    for (const it of S.scene.items) {
      if (!it.d) continue;
      if (it.only === 'xmas' && !xm) continue;
      if (it.only === 'normal' && xm) continue;
      const bb = it.bb;
      if (bb[2] < view[0] - 60 || bb[0] > view[2] + 60 || bb[3] < view[1] - 160 || bb[1] > view[3] + 60) continue;
      if (S.hover && it.place === S.hover) { g.save(); g.fillStyle = 'rgba(255,230,120,.3)'; g.beginPath(); g.ellipse(it.x, it.y + 4, (bb[2] - bb[0]) * 0.42, 22, 0, 0, TAU); g.fill(); g.restore(); }
      it.d(g, now);
    }
    if (S.hover && !S.scene.items.some((it) => it.place === S.hover && it.d)) {
      const s = SPOTS[S.hover];
      if (s) { g.save(); g.fillStyle = 'rgba(255,230,120,.3)'; g.beginPath(); g.ellipse(s[0], s[1] + 4, s[2] * 0.5, 22, 0, 0, TAU); g.fill(); g.restore(); }
    }
    drawLive(g, now, view);
    drawHero(g, now);
    // secrets trouvés : une petite étoile dorée (en se déplaçant librement)
    if (S.free && ME()) {
      const found = (ME().character.worldmap && ME().character.worldmap.secrets) || [];
      for (const sec of Rules.WORLD_MAP.secrets) {
        if (!found.includes(sec.id)) continue;
        g.fillStyle = '#ffd23f'; g.font = `${Math.round(14 / Math.max(0.5, v.z))}px "Segoe UI Emoji", sans-serif`; g.textAlign = 'center';
        g.fillText('★', sec.x, sec.y - sec.r - 6);
      }
    }
    drawFx(g, now);
    // teinte du soir et de la nuit, neige qui tombe (repère de l'écran)
    g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    if (S.V.dusk) { g.fillStyle = 'rgba(255,120,60,.08)'; g.fillRect(0, 0, S.cw, S.ch); }
    if (S.V.night) { g.fillStyle = 'rgba(10,10,40,.16)'; g.fillRect(0, 0, S.cw, S.ch); }
    snowfall(g, now);
    if (S.dirtySpots) placeSpots();
  }

  // ---------- Souris, doigts, molette ----------
  function hitWorld(wx, wy) {
    if (S.V && S.V.xmas) {
      if (Math.abs(wx - XTREE.x) < 85 && wy > XTREE.y - 250 && wy < XTREE.y + 10) return { kind: 'tree' };
      if (Math.hypot(wx - SNOWMAN.x, wy - (SNOWMAN.y - 50)) < 42) return { kind: 'snowman' };
    }
    if (S.free && S.view.z >= 0.8) {
      for (const sec of Rules.WORLD_MAP.secrets) {
        if (sec.night && !S.V.night) continue; // secrets de nuit : invisibles (et introuvables) le jour
        if (Math.hypot(wx - sec.x, wy - (sec.y - 8)) < sec.r + 6 / S.view.z) return { kind: 'secret', sec };
      }
    }
    return null;
  }
  async function onTap(sx, sy) {
    const [wx, wy] = toWorld(sx, sy);
    const hit = hitWorld(wx, wy);
    if (!hit) return;
    if (hit.kind === 'tree' || hit.kind === 'snowman') {
      const now = performance.now();
      S.shake[hit.kind] = now + 400;
      if (now - S.poking < 260) return;
      S.poking = now;
      const at = hit.kind === 'tree' ? [XTREE.x, XTREE.y - 60] : [SNOWMAN.x, SNOWMAN.y - 60];
      fxSpark(at[0], at[1]);
      try {
        const r = await api('/api/map/poke', { target: hit.kind });
        if (r.gift) {
          fxGift(at[0] + 30, at[1] + 50);
          const txt = r.gift.gold ? `+${r.gift.gold} 🪙` : r.gift.emeralds ? `+${r.gift.emeralds} émeraudes` : '🎁 Objet épique !';
          fxText(at[0], at[1] - 40, txt);
          toast(`🎁 ${hit.kind === 'tree' ? 'Le grand sapin' : 'Le bonhomme de neige'} t'offre un cadeau : ${r.gift.gold ? `${r.gift.gold} golds` : r.gift.emeralds ? `${r.gift.emeralds} {em}` : `${r.gift.item.name}`} ! (${r.left} restant${r.left > 1 ? 's' : ''} aujourd'hui)`);
          if (window.Sound) Sound.play('chestAppear');
        } else if (r.done) {
          if (!S.doneTold) toast(`${hit.kind === 'tree' ? '🎄 Le grand sapin' : '⛄ Le bonhomme de neige'} a déjà donné ses ${Rules.WORLD_MAP.xmas.daily} cadeaux aujourd'hui : reviens demain !`);
          S.doneTold = true; setTimeout(() => { S.doneTold = false; }, 4000);
        }
      } catch (e) { toast(e.message); }
      return;
    }
    if (hit.kind === 'secret') {
      const me = ME();
      const found = (me.character.worldmap && me.character.worldmap.secrets) || [];
      if (found.includes(hit.sec.id)) { fxText(hit.sec.x, hit.sec.y - 30, `★ ${hit.sec.label}`, '#fff'); return; }
      try {
        const r = await api('/api/map/secret', { id: hit.sec.id });
        fxSpark(hit.sec.x, hit.sec.y - 10);
        fxText(hit.sec.x, hit.sec.y - 30, '✨ Secret trouvé !');
        if (!r.already) {
          if (me.character.worldmap) me.character.worldmap.secrets.push(hit.sec.id);
          toast(`🗺️ Secret trouvé (${r.found}/${r.total}) : ${r.label} — ${r.desc} +${r.reward.gold} golds et ${r.reward.chests} coffre !`, 7000);
          if (window.Sound) Sound.play('chestAppear');
          if (window.ZLRefresh) ZLRefresh();
        }
      } catch (e) { toast(e.message); }
    }
  }
  function bindPointer() {
    const wrap = S.wrap;
    wrap.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      S.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      S.dragged = false;
      S.drag = { x: e.clientX, y: e.clientY, vx: S.view.x, vy: S.view.y, moved: 0 };
      if (S.pointers.size === 2) {
        const [a, b] = [...S.pointers.values()];
        S.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.view.z };
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (!S.active || !S.pointers.has(e.pointerId)) {
        // info-bulle des joueurs en direct (souris)
        if (S.active && e.target === S.canvas) hoverTip(e);
        return;
      }
      S.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const canPan = S.free || S.phone;
      if (S.pointers.size === 2 && S.pinch && S.free) {
        const [a, b] = [...S.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const r = S.canvas.getBoundingClientRect();
        const target = clamp(S.pinch.z * (d / S.pinch.d), fitZoom(), 3);
        zoomAt(target / S.view.z, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        S.dragged = true;
        return;
      }
      if (!S.drag || !canPan) return;
      const dx = e.clientX - S.drag.x; const dy = e.clientY - S.drag.y;
      S.drag.moved = Math.max(S.drag.moved, Math.hypot(dx, dy));
      if (S.drag.moved > 6) {
        S.dragged = true;
        S.wrap.classList.add('dragging');
        S.view.x = S.drag.vx - dx / S.view.z; S.view.y = S.drag.vy - dy / S.view.z;
        clampView();
      }
    });
    const up = (e) => {
      if (!S.pointers.has(e.pointerId)) return;
      S.pointers.delete(e.pointerId);
      if (S.pointers.size < 2) S.pinch = null;
      S.wrap.classList.remove('dragging');
      if (S.drag && !S.dragged && e.target === S.canvas) {
        const r = S.canvas.getBoundingClientRect();
        onTap(e.clientX - r.left, e.clientY - r.top);
      }
      S.drag = null;
      setTimeout(() => { S.dragged = false; }, 0);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    wrap.addEventListener('wheel', (e) => {
      if (!S.free) return;
      e.preventDefault();
      const r = S.canvas.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }
  function hoverTip(e) {
    const tip = S.tip;
    if (!tip) return;
    const r = S.canvas.getBoundingClientRect();
    const sx = e.clientX - r.left; const sy = e.clientY - r.top;
    const [wx, wy] = toWorld(sx, sy);
    const near = (S.shown || []).find((o) => Math.hypot(o.x - wx, o.y - 14 - wy) < 18 / Math.min(1, S.view.z));
    const hit = !near && hitWorld(wx, wy);
    S.canvas.style.cursor = near || hit ? 'pointer' : S.free ? 'grab' : '';
    if (near) {
      const placeLbl = S.places.find((x) => x.id === near.p.place);
      tip.innerHTML = `<b>${esc(near.p.name)}</b><br>${esc(near.p.act)}${placeLbl ? `<br><small>${placeLbl.icon} ${esc(placeLbl.label)}</small>` : ''}`;
    } else if (hit && hit.kind !== 'secret') {
      tip.innerHTML = hit.kind === 'tree' ? '🎄 <b>Le grand sapin</b><br>Secoue-le : il cache des cadeaux !' : '⛄ <b>Le bonhomme de neige</b><br>Il a peut-être un cadeau pour toi…';
    } else { tip.style.display = 'none'; return; }
    tip.style.display = 'block';
    tip.style.left = Math.min(sx + 14, S.cw - 190) + 'px';
    tip.style.top = Math.max(4, sy - 10) + 'px';
  }

  // ---------- Mode « Se déplacer librement » ----------
  function setFree(on) {
    S.free = on;
    S.wrap.classList.toggle('free', on);
    const b = document.getElementById('map-free');
    if (b) { b.classList.toggle('on', on); b.innerHTML = on ? '🧭 Se déplacer librement : <b>activé</b>' : '🧭 Se déplacer librement'; }
    if (!on) home();
    S.dirtySpots = true;
  }
  function buildUi() {
    const bar = document.createElement('div');
    bar.className = 'map-tools';
    bar.innerHTML = `<button type="button" class="small" id="map-free" title="Faire glisser la carte, zoomer, chercher les secrets cachés">🧭 Se déplacer librement</button>
      <span class="map-zoom"><button type="button" class="small secondary" id="map-zin" title="Zoomer">＋</button><button type="button" class="small secondary" id="map-zout" title="Dézoomer">－</button>
      <button type="button" class="small secondary" id="map-home" title="Revoir tout le royaume">⟲</button></span>
      <button type="button" class="small secondary" id="map-live-btn" title="Qui est en ligne et que font-ils ?">🟢 En ligne</button>`;
    S.wrap.appendChild(bar);
    const panel = document.createElement('div');
    panel.className = 'map-live-panel'; panel.id = 'map-live-panel';
    panel.innerHTML = '<div class="ml-head">🟢 Joueurs en direct <button type="button" class="small secondary" id="map-live-close">✕</button></div><div id="map-live-list"></div>';
    S.wrap.appendChild(panel);
    const sec = document.createElement('div');
    sec.className = 'map-secrets'; sec.id = 'map-secrets';
    S.wrap.appendChild(sec);
    S.tip = document.createElement('div');
    S.tip.className = 'map-tip';
    S.wrap.appendChild(S.tip);
    document.getElementById('map-free').onclick = () => setFree(!S.free);
    document.getElementById('map-zin').onclick = () => { if (!S.free) setFree(true); zoomAt(1.4, S.cw / 2, S.ch / 2); };
    document.getElementById('map-zout').onclick = () => zoomAt(1 / 1.4, S.cw / 2, S.ch / 2);
    document.getElementById('map-home').onclick = () => { home(); };
    document.getElementById('map-live-btn').onclick = () => panel.classList.toggle('open');
    document.getElementById('map-live-close').onclick = () => panel.classList.remove('open');
    S.canvas.addEventListener('mouseleave', () => { S.tip.style.display = 'none'; });
  }
  function renderSecrets() {
    const el = document.getElementById('map-secrets');
    if (!el || !ME()) return;
    const n = ((ME().character.worldmap && ME().character.worldmap.secrets) || []).length;
    el.innerHTML = `🗺️ Secrets <b>${n} / ${Rules.WORLD_MAP.secrets.length}</b>`;
    el.title = 'Des choses étranges se cachent sur la carte… Active « Se déplacer librement » et zoome pour les trouver !';
  }

  // ---------- API ----------
  function init(places, go) {
    S.places = places.filter((p) => SPOTS[p.id]);
    S.go = go;
    S.canvas = document.getElementById('map-canvas');
    S.ctx = S.canvas.getContext('2d');
    S.spotsEl = document.getElementById('map-spots');
    S.wrap = document.getElementById('map-wrap');
    S.scene = buildScene();
    buildUi();
    buildSpots();
    bindPointer();
    if (window.ResizeObserver) { S.ro = new ResizeObserver(() => { if (S.active) resize(); }); S.ro.observe(S.wrap); }
  }
  function bind(socket) {
    S.socket = socket;
    socket.on('mapLive', (list) => { S.live = Array.isArray(list) ? list : []; renderLiveCounts(); });
    socket.on('connect', () => { if (S.tab) socket.emit('map:where', S.tab); if (S.active) socket.emit('map:join'); });
    if (S.tab) socket.emit('map:where', S.tab);
    if (S.active) socket.emit('map:join');
  }
  function where(tab) {
    S.tab = tab;
    if (S.socket) S.socket.emit('map:where', tab);
  }
  function enter() {
    if (!S.canvas) return;
    S.active = true;
    S.cw = 0;
    resize();
    renderSecrets();
    if (S.socket) S.socket.emit('map:join');
    cancelAnimationFrame(S.raf);
    S.last = 0;
    S.raf = requestAnimationFrame(draw);
  }
  function leave() {
    if (S.active && S.socket) S.socket.emit('map:leave');
    S.active = false;
    cancelAnimationFrame(S.raf);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelAnimationFrame(S.raf); else if (S.active) S.raf = requestAnimationFrame(draw); });
  window.addEventListener('resize', () => { if (S.active) resize(); });

  window.WorldMap = {
    init, bind, enter, leave, setBadges, where, refresh: renderSecrets,
    get active() { return S.active; },
    peek: () => ({ view: { ...S.view }, free: S.free, live: S.live.length, tiles: S.tiles.size, variant: S.variant, cw: S.cw, ch: S.ch }),
    _focus: focusPlace, _center: (x, y) => { if (!S.free) setFree(true); S.view.z = Math.max(S.view.z, 1.6); S.view.x = x - S.cw / S.view.z / 2; S.view.y = y - S.ch / S.view.z / 2; clampView(); }, _setFree: setFree, _zoom: (f) => zoomAt(f, S.cw / 2, S.ch / 2), _tap: onTap, _toScreen: (x, y) => [(x - S.view.x) * S.view.z, (y - S.view.y) * S.view.z],
  };
})();

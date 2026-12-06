/*
 * Looteur-Party : les mini-jeux (Rules.PARTY.games), simulés côté serveur à pas fixe par le mode `party` de battle.js.
 * Les stats des personnages ne comptent pas : même vitesse pour tous, seuls les réflexes comptent.
 *
 *  - create(gameId, players) → état S (les joueurs sont les combattants de la bataille : x, y, alive sont mis à jour ici) ;
 *  - input(S, key, { mx, my, a }) : direction (−1..1) et compteur d'appuis sur la touche d'action (un appui = +1) ;
 *  - tick(S, dt) : présentation (Rules.PARTY.intro s, jeu figé), puis le jeu ; les bots jouent avec leur petite IA ;
 *    S.done passe à true à la fin (temps écoulé, dernier survivant, château tombé…) ;
 *  - view(S) : ce que voient l'arène et les joueurs (frame.party) ;
 *  - result(S) : classement (places ex aequo), score de chacun, médaille de l'équipe en coopération.
 * Tirages : Math.random (comme le combat).
 */
const Rules = require('../shared/rules');

const P = Rules.PARTY;
const F = P.field;
const R = P.radius;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- Outils communs ----------

function clampField(p, box = F) {
  p.x = clamp(p.x, box.x0 + R, box.x1 - R);
  p.y = clamp(p.y, box.y0 + R, box.y1 - R);
}

// Déplacement à la vitesse commune, selon la direction demandée
function walk(p, dt, mult = 1, box = F) {
  const mx = p.inp.mx;
  const my = p.inp.my;
  const m = Math.hypot(mx, my);
  if (m > 0.05) {
    const s = (P.speed * mult * dt) / Math.max(1, m);
    p.x += mx * s;
    p.y += my * s;
    if (Math.abs(mx) > 0.1) p.face = mx > 0 ? 1 : -1;
  }
  if (box) clampField(p, box);
}

// Un nouvel appui sur la touche d'action depuis le dernier tick ?
function pressed(p) {
  const a = p.inp.a || 0;
  if (a > (p.seenA || 0)) { p.seenA = a; return true; }
  return false;
}

// Bot : direction vers un point (avec un léger flottement)
function steer(p, x, y, stopAt = 6) {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < stopAt) { p.inp.mx = 0; p.inp.my = 0; return d; }
  p.inp.mx = dx / d;
  p.inp.my = dy / d;
  return d;
}
const botPress = (p) => { p.inp.a = (p.inp.a || 0) + 1; };

// Bot : parmi 8 directions et l'arrêt, la moins dangereuse un peu plus loin (danger(x, y) : plus c'est grand, pire c'est)
function avoid(S, p, danger, look = 0.35) {
  const step = P.speed * look;
  let best = null;
  for (let i = -1; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = i < 0 ? p.x : clamp(p.x + Math.cos(a) * step, F.x0 + R, F.x1 - R);
    const y = i < 0 ? p.y : clamp(p.y + Math.sin(a) * step, F.y0 + R, F.y1 - R);
    const v = danger(x, y) + (i < 0 ? 0 : 0.5) + (p.botDir === i ? -0.8 : 0) + Math.random() * 0.3;
    if (!best || v < best.v) best = { i, v, a };
  }
  p.botDir = best.i;
  p.inp.mx = best.i < 0 ? 0 : Math.cos(best.a);
  p.inp.my = best.i < 0 ? 0 : Math.sin(best.a);
}
// Danger des bords (pour ne pas se faire coincer)
const edge = (x, y, m = 60) => {
  const d = Math.min(x - F.x0, F.x1 - x, y - F.y0, F.y1 - y);
  return d < m ? (m - d) * 0.6 : 0;
};

function eliminate(S, p, why) {
  if (!p.alive) return;
  p.alive = false;
  p.outAt = S.t;
  S.events.push({ t: 'pOut', key: p.key, why, x: Math.round(p.x), y: Math.round(p.y) });
}
const aliveOf = (S) => S.players.filter((p) => p.alive);
// Jeux de survie : fin quand il reste un seul joueur (aucun si l'on joue seul)
function survivalEnd(S) {
  if (aliveOf(S).length <= (S.players.length > 1 ? 1 : 0)) S.done = true;
}

// Places de départ en cercle
function ring(S, cx = 640, cy = 395, rad = 250) {
  const n = S.players.length;
  S.players.forEach((p, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    p.x = cx + Math.cos(a) * rad * (n > 1 ? 1 : 0);
    p.y = cy + Math.sin(a) * rad * 0.8 * (n > 1 ? 1 : 0);
  });
}

// ---------- 1. Laser mortel ----------
const lasers = {
  setup(S) {
    ring(S, 640, 395, 200);
    S.d = { beams: [], next: 1.2, seq: 0, rot: null };
  },
  speed: (S) => Math.min(460, 300 + S.t * 1.8),
  ROT: 330, // longueur des bras du laser tournant
  // Sur le laser (hors de son ouverture) ?
  onBeam(b, x, y, w, pos = b.pos) {
    const along = b.axis === 'v' ? y : x;
    if (along > b.g0 + R * 0.6 && along < b.g1 - R * 0.6) return false;
    return Math.abs((b.axis === 'v' ? x : y) - pos) < w;
  },
  onRot(a, x, y, w) {
    const dx = x - 640;
    const dy = y - 395;
    if (Math.hypot(dx, dy) > this.ROT) return false;
    return Math.abs(dx * Math.sin(a) - dy * Math.cos(a)) < w;
  },
  tick(S, dt) {
    const d = S.d;
    d.next -= dt;
    if (d.next <= 0) {
      d.next = Math.max(1.5, 3.2 - S.t * 0.025);
      const n = S.t > 40 && Math.random() < 0.3 ? 2 : 1;
      const axis = Math.random() < 0.5 ? 'v' : 'h';
      for (let i = 0; i < n; i++) {
        const fromStart = n === 2 ? i === 0 : Math.random() < 0.5;
        const off = axis === 'v' ? 160 : 110; // (part d'un peu hors du terrain : le temps de rejoindre l'ouverture)
        const pos = axis === 'v' ? (fromStart ? F.x0 - off : F.x1 + off) : (fromStart ? F.y0 - off : F.y1 + off);
        // une ouverture où passer (de plus en plus étroite), ailleurs sur chaque laser
        const lo = axis === 'v' ? F.y0 : F.x0;
        const hi = axis === 'v' ? F.y1 : F.x1;
        const gap = Math.max(120, 210 - S.t * 1.1);
        const at = rnd(lo + 20, hi - 20 - gap);
        d.beams.push({ id: ++d.seq, axis, pos, dir: fromStart ? 1 : -1, warn: 1.2, g0: at, g1: at + gap });
        S.events.push({ t: 'beam', axis });
      }
    }
    // Laser tournant au centre, à partir de 40 s
    if (!d.rot && S.t > 40) d.rot = { a: Math.random() * Math.PI, w: 0.55, warn: 1.6 };
    if (d.rot) {
      if (d.rot.warn > 0) d.rot.warn -= dt;
      else { d.rot.a += d.rot.w * dt; d.rot.w = Math.min(1.25, d.rot.w + dt * 0.01); }
    }
    const sp = this.speed(S);
    for (const b of d.beams) {
      if (b.warn > 0) { b.warn -= dt; continue; }
      b.pos += b.dir * sp * (b.axis === 'h' ? 0.6 : 1) * dt; // (les lasers horizontaux ont moins de chemin : plus lents)
    }
    d.beams = d.beams.filter((b) => (b.dir > 0 ? b.pos <= (b.axis === 'v' ? F.x1 : F.y1) + 5 : b.pos >= (b.axis === 'v' ? F.x0 : F.y0) - 5));
    for (const p of aliveOf(S)) {
      if (p.bot) this.bot(S, p);
      walk(p, dt);
      for (const b of d.beams) if (b.warn <= 0 && this.onBeam(b, p.x, p.y, 7 + R * 0.7)) eliminate(S, p, 'laser');
      if (d.rot && d.rot.warn <= 0 && this.onRot(d.rot.a, p.x, p.y, 7 + R * 0.7)) eliminate(S, p, 'laser');
    }
    survivalEnd(S);
  },
  bot(S, p) {
    const d = S.d;
    const sp = this.speed(S);
    if (Math.random() < 0.08) return; // (petit temps de réaction)
    avoid(S, p, (x, y) => {
      let v = edge(x, y, 110) * 0.5;
      for (const b of d.beams) {
        const c = b.axis === 'v' ? x : y;
        const tt = ((c - b.pos) * b.dir) / (sp * (b.axis === 'h' ? 0.6 : 1)) + Math.max(0, b.warn); // temps avant que le laser n'arrive ici
        if (tt < -0.05) continue; // (déjà passé)
        const along = b.axis === 'v' ? y : x;
        const mid = (b.g0 + b.g1) / 2;
        const need = Math.max(0, Math.abs(along - mid) - (b.g1 - b.g0) / 2 + R * 2.5);
        if (tt < 2.2) v += need * (2.2 - tt) * 1.2 + (tt < 1 ? Math.abs(along - mid) * 0.25 * (1 - tt) : 0); // (bien au milieu de l'ouverture)
        if (this.onBeam(b, x, y, 40, b.warn > 0 ? b.pos : b.pos + b.dir * sp * 0.2)) v += 300;
      }
      if (d.rot) {
        const a = d.rot.a + (d.rot.warn > 0 ? 0 : d.rot.w * 0.35);
        if (this.onRot(a, x, y, 60)) v += 80;
      }
      return v;
    });
  },
  view(S) {
    const d = S.d;
    return { beams: d.beams.map((b) => [b.axis, Math.round(b.pos), b.warn > 0 ? 1 : 0, Math.round(b.g0), Math.round(b.g1)]), rot: d.rot ? { a: Math.round(d.rot.a * 1000) / 1000, warn: d.rot.warn > 0, len: this.ROT } : null };
  },
};

// ---------- 2. Tapis trieur ----------
// Cadeaux (bac A) et monstres (bac B). Dans les 30 dernières secondes, des monstres se cachent dans des cadeaux : seul un
// détail dépasse (bras de gobelin, queue de rat, aile de chauve-souris, bave de slime)… ils vont dans le bac B !
const tri = {
  setup(S) {
    S.d = { next: 0.6, seq: 0, speed: P.games.tri.speed[0] };
    const n = S.players.length;
    S.players.forEach((p, i) => {
      p.belt = []; p.score = 0; p.combo = 0; p.missed = 0; p.lastDir = 0; p.good = 0; p.bad = 0;
      p.x = 640; p.y = F.y0 + 30 + ((F.y1 - F.y0 - 60) * (i + 0.5)) / n;
    });
  },
  // Un objet : { kind: 'A' (cadeau) | 'B' (monstre), look (couleur du paquet ou espèce), part (monstre caché : ce qui dépasse) }
  makeItem(S) {
    const G = P.games.tri;
    const hiddenTime = S.t >= G.duration - G.hiddenLast;
    if (hiddenTime && Math.random() < G.hiddenRate) return { kind: 'B', look: Math.floor(Math.random() * G.giftLooks), part: pick(Object.keys(G.hidden)) };
    if (Math.random() < 0.5) return { kind: 'A', look: Math.floor(Math.random() * G.giftLooks) };
    return { kind: 'B', look: pick(G.monsters) };
  },
  tick(S, dt) {
    const d = S.d;
    const G = P.games.tri;
    d.speed = Math.min(G.speed[1], G.speed[0] + S.t * G.speed[2]);
    d.next -= dt;
    if (d.next <= 0) {
      d.next = Math.max(G.every[1], G.every[0] - S.t * G.every[2]) * rnd(0.75, 1.25);
      const item = { id: ++d.seq, ...this.makeItem(S) };
      for (const p of S.players) p.belt.push({ ...item, pos: 0 }); // le même objet pour tout le monde (équitable)
    }
    for (const p of S.players) {
      for (const it of p.belt) it.pos += d.speed * dt;
      for (const it of p.belt.filter((x) => x.pos >= 1)) { p.combo = 0; p.missed += 1; S.events.push({ t: 'triMiss', key: p.key, id: it.id }); }
      p.belt = p.belt.filter((x) => x.pos < 1);
      if (p.bot) this.bot(S, p);
      const dir = Math.abs(p.inp.mx) > 0.5 ? Math.sign(p.inp.mx) : 0;
      if (dir && dir !== p.lastDir) {
        const front = p.belt.filter((x) => x.pos >= G.zone).sort((a, b) => b.pos - a.pos)[0];
        if (front) {
          const ok = (dir < 0 ? 'A' : 'B') === front.kind;
          if (ok) { p.combo += 1; p.good += 1; p.score += 1 + Math.floor(p.combo / 5) + (front.part ? 1 : 0); if (front.part) p.hiddenOk = (p.hiddenOk || 0) + 1; } else { p.combo = 0; p.bad += 1; p.score -= 1; }
          p.belt = p.belt.filter((x) => x !== front);
          S.events.push({ t: 'triSort', key: p.key, id: front.id, ok, bin: dir < 0 ? 'A' : 'B', kind: front.kind, look: front.look, part: front.part, pos: Math.round(front.pos * 1000) / 1000 });
        }
      }
      p.lastDir = dir;
    }
    if (S.t >= G.duration) S.done = true;
  },
  bot(S, p) {
    const front = p.belt.filter((x) => x.pos >= P.games.tri.zone).sort((a, b) => b.pos - a.pos)[0];
    if (p.lastDir) { p.inp.mx = 0; return; } // (relâche la touche entre deux objets)
    if (!front) return;
    if (front.botAt == null) front.botAt = P.games.tri.zone + rnd(0.03, 0.22);
    if (front.pos < front.botAt) return;
    const right = Math.random() < (front.part ? 0.62 : 0.9); // (les monstres déguisés trompent les bots aussi)
    p.inp.mx = (front.kind === 'A') === right ? -1 : 1;
  },
  view(S) {
    return {
      speed: r2(S.d.speed), hidden: S.t >= P.games.tri.duration - P.games.tri.hiddenLast,
      belts: S.players.map((p) => ({ key: p.key, items: p.belt.map((x) => [x.id, x.kind, x.look, Math.round(x.pos * 1000) / 1000, x.part || 0]), score: p.score, combo: p.combo })),
    };
  },
};

// ---------- 3. Boule à piques ----------
const boule = {
  setup(S) {
    const G = P.games.boule;
    const ball = pick(S.players);
    S.d = { ball: ball.key, crush: 0 };
    ring(S, 640, 395, 260);
    Object.assign(ball, { x: 640, y: 395, vx: 0, vy: 0, isBall: true });
    for (const p of S.players) p.score = 0;
    S.d.r = G.ballRadius;
  },
  ball(S) { return S.players.find((p) => p.key === S.d.ball); },
  tick(S, dt) {
    const G = P.games.boule;
    const b = this.ball(S);
    for (const p of aliveOf(S)) {
      if (p.bot) (p === b ? this.botBall(S, p) : this.botRun(S, p, b));
      if (p !== b) { walk(p, dt, G.runSpeed); continue; }
      if (S.t < G.ballWait) continue; // (les autres prennent leurs distances)
      // La boule : de l'élan, rebonds sur les bords
      const m = Math.hypot(p.inp.mx, p.inp.my);
      if (m > 0.05) { p.vx += (p.inp.mx / Math.max(1, m)) * G.ballAccel * dt; p.vy += (p.inp.my / Math.max(1, m)) * G.ballAccel * dt; }
      const fr = Math.exp(-(m > 0.05 ? 0.6 : 1.8) * dt);
      p.vx *= fr; p.vy *= fr;
      const v = Math.hypot(p.vx, p.vy);
      if (v > G.ballMax) { p.vx *= G.ballMax / v; p.vy *= G.ballMax / v; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      const r = S.d.r;
      if (p.x < F.x0 + r) { p.x = F.x0 + r; p.vx = Math.abs(p.vx) * 0.7; }
      if (p.x > F.x1 - r) { p.x = F.x1 - r; p.vx = -Math.abs(p.vx) * 0.7; }
      if (p.y < F.y0 + r) { p.y = F.y0 + r; p.vy = Math.abs(p.vy) * 0.7; }
      if (p.y > F.y1 - r) { p.y = F.y1 - r; p.vy = -Math.abs(p.vy) * 0.7; }
      if (Math.abs(p.vx) > 5) p.face = p.vx > 0 ? 1 : -1;
    }
    for (const p of aliveOf(S)) {
      if (p === b) continue;
      if (dist(p, b) < S.d.r + R * 0.8) { eliminate(S, p, 'boule'); S.d.crush += 1; b.score += 12; S.events.push({ t: 'crush', key: p.key, by: b.key }); }
    }
    for (const p of aliveOf(S)) if (p !== b) p.score = Math.floor(S.t); // une seconde de survie = 1 point
    const runners = S.players.filter((p) => p !== b);
    if (runners.length && !runners.some((p) => p.alive)) {
      b.score += Math.round((G.duration - S.t) * 0.5) + 10; // tout le monde écrasé : bonus du temps restant
      S.done = true;
    }
    if (S.t >= G.duration) {
      for (const p of runners) if (p.alive) p.score += 15; // survivants jusqu'au bout
      S.done = true;
    }
  },
  botBall(S, p) {
    const prey = aliveOf(S).filter((x) => x !== p).sort((a, c) => dist(a, p) - dist(c, p))[0];
    if (!prey) { p.inp.mx = 0; p.inp.my = 0; return; }
    // Vise la proie (visée remise à jour 4 fois par seconde : la boule a un temps de retard)
    if (!p.botAim || S.t >= p.botAim.at) p.botAim = { x: prey.x + prey.inp.mx * 40, y: prey.y + prey.inp.my * 40, at: S.t + 0.25 };
    steer(p, p.botAim.x - p.vx * 0.15, p.botAim.y - p.vy * 0.15, 0);
  },
  botRun(S, p, b) {
    if (Math.random() < 0.06) return;
    // La boule fonce dessus : pas de côté (perpendiculaire à son élan), du côté du centre
    const dx = p.x - b.x; const dy = p.y - b.y; const d = Math.hypot(dx, dy) || 1;
    const v = Math.hypot(b.vx, b.vy) || 1;
    if (d < 170 && (b.vx * dx + b.vy * dy) / (v * d) > 0.6) {
      let px = -b.vy / v; let py = b.vx / v;
      if ((640 - p.x) * px + (395 - p.y) * py < 0) { px = -px; py = -py; }
      p.inp.mx = px; p.inp.my = py;
      return;
    }
    // Sinon : s'éloigner en tournant autour de l'arène (fuir tout droit finit dans un coin)
    const fx = p.x - (b.x + b.vx * 0.3); const fy = p.y - (b.y + b.vy * 0.3);
    const fd = Math.hypot(fx, fy) || 1;
    if (fd > 380) { steer(p, 640 + (p.x - 640) * 0.5, 395 + (p.y - 395) * 0.5, 40); return; }
    const ax = fx / fd; const ay = fy / fd;
    let tx = -ay; let ty = ax;
    const cx = 640 - p.x; const cy = 395 - p.y; const cd = Math.hypot(cx, cy) || 1;
    // côté où il reste le plus de place avant le mur
    const room = (ux, uy) => Math.min(ux > 0 ? (F.x1 - p.x) / ux : ux < 0 ? (F.x0 - p.x) / ux : 1e9, uy > 0 ? (F.y1 - p.y) / uy : uy < 0 ? (F.y0 - p.y) / uy : 1e9);
    if (room(-tx, -ty) > room(tx, ty)) { tx = -tx; ty = -ty; }
    const wall = clamp(1 - Math.min(p.x - F.x0, F.x1 - p.x, p.y - F.y0, F.y1 - p.y) / 200, 0, 1);
    const mx = ax * (1 - wall) + tx * (0.6 + wall) + (cx / cd) * wall * 0.8;
    const my = ay * (1 - wall) + ty * (0.6 + wall) + (cy / cd) * wall * 0.8;
    const m = Math.hypot(mx, my) || 1;
    p.inp.mx = mx / m; p.inp.my = my / m;
  },
  view(S) {
    const b = this.ball(S);
    return { ball: b.key, r: S.d.r, vx: Math.round(b.vx || 0), vy: Math.round(b.vy || 0), crush: S.d.crush };
  },
};

// ---------- 4. Cuisine en folie (coopération) ----------
const recipeOf = (items) => {
  const key = (l) => [...l].sort().join('+');
  const k = key(items);
  return Object.keys(P.games.cuisine.recipes).find((id) => key(P.games.cuisine.recipes[id].items) === k) || null;
};
const cuisine = {
  setup(S) {
    const G = P.games.cuisine;
    const L = G.layout;
    S.d = {
      grills: L.grills.map(() => ({ item: null, t: 0 })),
      plates: L.plates.map(() => ({ items: [] })),
      orders: [], seq: 0, next: 0, score: 0, served: 0, failed: 0,
    };
    for (let i = 0; i < 2; i++) this.addOrder(S);
    S.d.next = G.orderEvery;
    S.players.forEach((p, i) => { p.hold = null; p.served = 0; p.score = 0; p.x = 640 + (i % 4 - 1.5) * 60; p.y = 560 + Math.floor(i / 4) * 40; p.actCd = 0; });
  },
  maxOrders: (S) => Math.min(5, 2 + Math.ceil(S.players.length / 3)),
  addOrder(S) {
    const G = P.games.cuisine;
    const ids = Object.keys(G.recipes);
    S.d.orders.push({ id: ++S.d.seq, recipe: pick(ids), until: S.t + G.orderLife });
  },
  stations(S) {
    const L = P.games.cuisine.layout;
    return [
      ...L.crates.map((c) => ({ type: 'crate', id: c.id, x: c.x, y: c.y })),
      ...L.grills.map((g, i) => ({ type: 'grill', i, x: g.x, y: g.y })),
      ...L.plates.map((g, i) => ({ type: 'plate', i, x: g.x, y: g.y })),
      { type: 'trash', x: L.trash.x, y: L.trash.y },
      { type: 'window', x: L.window.x, y: L.window.y },
    ];
  },
  act(S, p) {
    const G = P.games.cuisine;
    const st = this.stations(S).map((s) => ({ s, d: Math.hypot(s.x - p.x, s.y - p.y) })).filter((x) => x.d <= G.reach).sort((a, b) => a.d - b.d)[0];
    if (!st) return false;
    const s = st.s;
    const d = S.d;
    const ev = (what, extra = {}) => S.events.push({ t: 'cook', key: p.key, what, ...extra });
    if (s.type === 'crate') {
      if (p.hold) return false;
      p.hold = s.id; ev('take', { item: s.id }); return true;
    }
    if (s.type === 'grill') {
      const g = d.grills[s.i];
      if (p.hold === 'viande' && !g.item) { g.item = 'viande'; g.t = 0; p.hold = null; ev('grill'); return true; }
      if (!p.hold && g.item) { p.hold = g.t >= G.burn ? 'charbon' : g.t >= G.cook ? 'viande_cuite' : 'viande'; g.item = null; g.t = 0; ev('take', { item: p.hold }); return true; }
      return false;
    }
    if (s.type === 'plate') {
      const pl = d.plates[s.i];
      if (p.hold && !p.hold.startsWith('plat:') && p.hold !== 'charbon' && p.hold !== 'viande' && pl.items.length < 3) { pl.items.push(p.hold); p.hold = null; ev('plate'); return true; }
      if (!p.hold && pl.items.length) {
        const r = recipeOf(pl.items);
        if (r) { p.hold = 'plat:' + r; pl.items = []; ev('dish', { recipe: r }); return true; }
        p.hold = pl.items.pop(); ev('take', { item: p.hold }); return true;
      }
      return false;
    }
    if (s.type === 'trash') {
      if (!p.hold) return false;
      p.hold = null; ev('trash'); return true;
    }
    if (s.type === 'window' && p.hold && p.hold.startsWith('plat:')) {
      const r = p.hold.slice(5);
      const o = d.orders.filter((x) => x.recipe === r).sort((a, b) => a.until - b.until)[0];
      if (!o) { ev('nope', { recipe: r }); return false; }
      const R2 = G.recipes[r];
      const tip = o.until - S.t > G.orderLife / 2 ? 10 : 0;
      d.score += R2.points + tip; d.served += 1; p.served += 1; p.score += R2.points + tip;
      d.orders = d.orders.filter((x) => x !== o);
      p.hold = null;
      ev('serve', { recipe: r, points: R2.points + tip });
      if (d.orders.length < 1) this.addOrder(S);
      return true;
    }
    return false;
  },
  tick(S, dt) {
    const G = P.games.cuisine;
    const d = S.d;
    for (const g of d.grills) if (g.item) g.t += dt;
    for (const o of d.orders.filter((x) => x.until <= S.t)) { d.failed += 1; S.events.push({ t: 'cook', what: 'late', recipe: o.recipe }); }
    d.orders = d.orders.filter((x) => x.until > S.t);
    d.next -= dt;
    if ((d.next <= 0 && d.orders.length < this.maxOrders(S)) || !d.orders.length) { this.addOrder(S); d.next = G.orderEvery; }
    for (const p of S.players) {
      p.actCd -= dt;
      if (p.bot) this.bot(S, p, dt);
      walk(p, dt);
      if (pressed(p) && p.actCd <= 0) { this.act(S, p); p.actCd = 0.15; }
    }
    if (S.t >= G.duration) S.done = true;
  },
  // IA des bots : chacun s'occupe d'une assiette et d'une commande
  bot(S, p) {
    const G = P.games.cuisine;
    const L = G.layout;
    const d = S.d;
    const idx = S.players.filter((x) => x.bot).indexOf(p);
    const pi = idx % L.plates.length;
    const plate = d.plates[pi];
    const go = (pos) => {
      const dd = steer(p, pos.x, pos.y + 34, 20);
      if (dd < 40 && p.actCd <= 0 && (p.botWait || 0) <= S.t) { botPress(p); p.botWait = S.t + 0.35; }
    };
    if (p.hold && p.hold.startsWith('plat:')) return go(L.window);
    if (p.hold === 'charbon') return go(L.trash);
    // Commande visée par cette assiette
    const taken = new Set(d.plates.map((x, i) => (i !== pi ? x.plan : null)).filter(Boolean));
    let order = d.orders.find((o) => o.id === plate.plan);
    if (!order) { order = d.orders.find((o) => !taken.has(o.id)) || d.orders[0]; plate.plan = order ? order.id : null; }
    if (!order) return steer(p, 640, 560);
    const need = [...G.recipes[order.recipe].items];
    for (const it of plate.items) { const k = need.indexOf(it); if (k >= 0) need.splice(k, 1); }
    const wrong = plate.items.some((it) => !G.recipes[order.recipe].items.includes(it));
    if (!p.hold && (recipeOf(plate.items) && !need.length)) return go(L.plates[pi]);
    if (!p.hold && wrong) return go(L.plates[pi]); // reprend l'intrus (puis le jette)
    if (p.hold) {
      if (p.hold === 'viande') {
        const gi = d.grills.findIndex((g) => !g.item);
        return gi >= 0 ? go(L.grills[gi]) : go(L.trash);
      }
      if (need.includes(p.hold)) return go(L.plates[pi]);
      return go(L.trash);
    }
    const next = need[0];
    if (!next) return go(L.plates[pi]);
    if (next === 'viande_cuite') {
      const ready = d.grills.findIndex((g) => g.item && g.t >= G.cook && g.t < G.burn);
      if (ready >= 0) return go(L.grills[ready]);
      const burnt = d.grills.findIndex((g) => g.item && g.t >= G.burn);
      if (burnt >= 0) return go(L.grills[burnt]);
      const cooking = d.grills.findIndex((g) => g.item && g.t < G.cook);
      if (cooking >= 0) { steer(p, L.grills[cooking].x, L.grills[cooking].y + 50, 20); return null; }
      return go(L.crates.find((c) => c.id === 'viande'));
    }
    return go(L.crates.find((c) => c.id === next));
  },
  view(S) {
    const G = P.games.cuisine;
    const d = S.d;
    return {
      grills: d.grills.map((g) => (g.item ? { p: r2(Math.min(1, g.t / G.cook)), burn: g.t >= G.burn ? 1 : r2(Math.max(0, (g.t - G.cook) / (G.burn - G.cook))) } : null)),
      plates: d.plates.map((x) => x.items),
      orders: d.orders.map((o) => ({ id: o.id, recipe: o.recipe, left: r1(o.until - S.t) })),
      score: d.score, served: d.served, failed: d.failed,
      hold: Object.fromEntries(S.players.filter((p) => p.hold).map((p) => [p.key, p.hold])),
    };
  },
};

// ---------- 5. Sol fragile ----------
const sol = {
  setup(S) {
    const G = P.games.sol;
    S.d = { wear: new Array(G.cols * G.rows).fill(0), fallAt: new Array(G.cols * G.rows).fill(0), gone: new Array(G.cols * G.rows).fill(false), next: 4 };
    const box = this.box();
    const n = S.players.length;
    S.players.forEach((p, i) => {
      const a = (i / n) * Math.PI * 2;
      p.x = (box.x0 + box.x1) / 2 + Math.cos(a) * (n > 1 ? 220 : 0);
      p.y = (box.y0 + box.y1) / 2 + Math.sin(a) * (n > 1 ? 160 : 0);
    });
  },
  box() {
    const G = P.games.sol;
    return { x0: G.x0, y0: G.y0, x1: G.x0 + G.cols * G.tile, y1: G.y0 + G.rows * G.tile };
  },
  tileAt(x, y) {
    const G = P.games.sol;
    const c = Math.floor((x - G.x0) / G.tile);
    const r = Math.floor((y - G.y0) / G.tile);
    if (c < 0 || r < 0 || c >= G.cols || r >= G.rows) return -1;
    return r * G.cols + c;
  },
  tick(S, dt) {
    const G = P.games.sol;
    const d = S.d;
    // Dalles qui tombent au hasard, de plus en plus souvent
    d.next -= dt;
    if (d.next <= 0) {
      d.next = Math.max(0.35, 1.9 - S.t * 0.016);
      const ok = d.gone.map((g, i) => (!g && !d.fallAt[i] ? i : -1)).filter((i) => i >= 0);
      if (ok.length) d.fallAt[pick(ok)] = S.t + G.warn;
    }
    for (let i = 0; i < d.gone.length; i++) if (!d.gone[i] && d.fallAt[i] && d.fallAt[i] <= S.t) { d.gone[i] = true; S.events.push({ t: 'tileFall', i }); }
    const box = this.box();
    for (const p of aliveOf(S)) {
      if (p.bot) this.bot(S, p);
      walk(p, dt, 1, box);
      const i = this.tileAt(p.x, p.y);
      if (i < 0 || d.gone[i]) { eliminate(S, p, 'chute'); continue; }
      d.wear[i] += dt; // la dalle s'use sous les pieds
      if (d.wear[i] >= G.wear && !d.fallAt[i]) d.fallAt[i] = S.t + 0.35;
    }
    survivalEnd(S);
    if (S.t >= G.duration) S.done = true;
  },
  bot(S, p) {
    const G = P.games.sol;
    const d = S.d;
    if ((p.botNext || 0) > S.t && p.botTile != null && !d.gone[p.botTile] && !d.fallAt[p.botTile]) {
      const c = p.botTile % G.cols; const r = Math.floor(p.botTile / G.cols);
      if (steer(p, G.x0 + (c + 0.5) * G.tile, G.y0 + (r + 0.5) * G.tile, 8) < 10) p.botNext = Math.min(p.botNext, S.t + 0.25);
      return;
    }
    // Choisit une dalle saine, peu usée, entourée de dalles saines, pas trop loin
    let best = null;
    for (let i = 0; i < d.gone.length; i++) {
      if (d.gone[i] || d.fallAt[i]) continue;
      const c = i % G.cols; const r = Math.floor(i / G.cols);
      const x = G.x0 + (c + 0.5) * G.tile; const y = G.y0 + (r + 0.5) * G.tile;
      const dd = Math.hypot(x - p.x, y - p.y);
      if (dd > 260 || dd < 30) continue;
      let around = 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (r + dr) * G.cols + c + dc; if (c + dc >= 0 && c + dc < G.cols && r + dr >= 0 && r + dr < G.rows && !d.gone[j] && !d.fallAt[j]) around += 1; }
      const v = around * 2 - d.wear[i] * 3 - dd / 120 + Math.random();
      if (!best || v > best.v) best = { i, v };
    }
    p.botTile = best ? best.i : null;
    p.botNext = S.t + rnd(0.4, 0.9);
  },
  view(S) {
    const G = P.games.sol;
    const d = S.d;
    // une lettre par dalle : 0-9 usure, w : va tomber, x : tombée
    return { tiles: d.gone.map((g, i) => (g ? 'x' : d.fallAt[i] ? 'w' : String(Math.min(9, Math.floor((d.wear[i] / G.wear) * 10))))).join('') };
  },
};

// ---------- 6. Patate chaude ----------
const patate = {
  setup(S) {
    ring(S, 640, 395, 240);
    S.d = { holder: null, fuse: 0, fuseMax: 0, next: 1.5, last: null, lastAt: 0, flip: 1 };
    this.flip = 1;
  },
  give(S, p) {
    const G = P.games.patate;
    S.d.holder = p.key;
    S.d.fuseMax = S.d.fuse = rnd(G.fuse[0], G.fuse[1]);
    S.events.push({ t: 'bomb', key: p.key });
  },
  tick(S, dt) {
    const G = P.games.patate;
    const d = S.d;
    const alive = aliveOf(S);
    // Fin du temps : on finit avec la bombe en cours (dernière bombe), sans nouvelle bombe ni rallonge de mèche
    const over = S.t >= G.duration;
    if (over && !d.last_) { d.last_ = true; if (d.holder) S.events.push({ t: 'lastBomb' }); }
    if (!d.holder) {
      d.next -= dt;
      if (!over && d.next <= 0 && alive.length) this.give(S, pick(alive));
    } else {
      d.fuse -= dt;
      const h = S.players.find((x) => x.key === d.holder);
      if (d.fuse <= 0) {
        eliminate(S, h, 'bombe');
        S.events.push({ t: 'boom', key: h.key, x: Math.round(h.x), y: Math.round(h.y) });
        d.holder = null; d.next = 2;
      }
    }
    // Les tapis roulants changent de sens toutes les 10 s
    const flip = Math.floor(S.t / G.beltFlip) % 2 ? -1 : 1;
    if (d.flip !== undefined && flip !== d.flip) S.events.push({ t: 'beltFlip', dir: flip });
    d.flip = flip;
    this.flip = flip;
    for (const p of aliveOf(S)) {
      if (p.bot) this.bot(S, p);
      walk(p, dt, (p.key === d.holder ? G.speedMult : 1) * (this.onPath(p.x, p.y) ? G.pathMult : 1));
      this.terrain(p, dt);
    }
    // Passe : au contact (pas de retour immédiat à l'envoyeur)
    const h = d.holder && S.players.find((x) => x.key === d.holder);
    if (h && h.alive && S.t - d.lastAt > 0.5) {
      const to = aliveOf(S).find((o) => o !== h && dist(o, h) < R * 2.2 && !(o.key === d.last && S.t - d.lastAt < 1.2));
      if (to) {
        d.last = h.key; d.lastAt = S.t; d.holder = to.key; h.passes = (h.passes || 0) + 1;
        // chaque passe rallonge la mèche de 3 s (jamais plus de 20 s restantes)
        const add = over ? 0 : Math.max(0, Math.min(G.passBonus, G.fuseCap - d.fuse));
        d.fuse += add; d.fuseMax += add;
        S.events.push({ t: 'pass', from: h.key, to: to.key, bonus: add });
      }
    }
    survivalEnd(S);
    if (over && !d.holder) S.done = true; // (la dernière bombe a explosé, ou il n'y en avait pas)
  },
  // Terrain : tapis roulants (ils emportent), chemins (plus rapides), obstacles (on les contourne)
  inRect: (r, x, y, m = 0) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y - m && y <= r.y + r.h + m,
  onPath(x, y) { return P.games.patate.layout.paths.some((r) => this.inRect(r, x, y)); },
  belt(x, y) { return P.games.patate.layout.belts.find((r) => this.inRect(r, x, y)); },
  blocked(x, y, m = R) { return P.games.patate.layout.blocks.some((r) => this.inRect(r, x, y, m)); },
  terrain(p, dt) {
    const L = P.games.patate.layout;
    const b = this.belt(p.x, p.y);
    const k = this.flip; // (les tapis changent de sens toutes les 10 s)
    if (b) { p.x += b.dx * k * b.v * dt; p.y += b.dy * k * b.v * dt; }
    for (const r of L.blocks) {
      // cercle contre rectangle : on ressort par le point le plus proche
      const cx = clamp(p.x, r.x, r.x + r.w);
      const cy = clamp(p.y, r.y, r.y + r.h);
      const dx = p.x - cx; const dy = p.y - cy; const dd = Math.hypot(dx, dy);
      if (dd >= R) continue;
      if (dd > 0.01) { p.x = cx + (dx / dd) * R; p.y = cy + (dy / dd) * R; } else {
        const opts = [[r.x - R, p.y], [r.x + r.w + R, p.y], [p.x, r.y - R], [p.x, r.y + r.h + R]];
        const o = opts.sort((u, v) => Math.hypot(u[0] - p.x, u[1] - p.y) - Math.hypot(v[0] - p.x, v[1] - p.y))[0];
        p.x = o[0]; p.y = o[1];
      }
    }
    clampField(p);
  },
  bot(S, p) {
    const d = S.d;
    const h = d.holder && S.players.find((x) => x.key === d.holder);
    if (h === p) {
      const prey = aliveOf(S).filter((o) => o !== p && o.key !== d.last).sort((a, b) => dist(a, p) - dist(b, p))[0] || aliveOf(S).filter((o) => o !== p)[0];
      if (prey) steer(p, prey.x + prey.inp.mx * 30, prey.y + prey.inp.my * 30, 0);
      return;
    }
    if (!h || Math.random() < 0.07) { if (!h) avoid(S, p, (x, y) => edge(x, y, 100) + (this.blocked(x, y) ? 400 : 0)); return; }
    avoid(S, p, (x, y) => { const dd = Math.hypot(x - h.x, y - h.y); return (dd < 230 ? (230 - dd) * 1.3 : 0) + edge(x, y, 90) * 1.4 + (this.blocked(x, y) ? 400 : 0) - (this.onPath(x, y) ? 8 : 0); });
  },
  view(S) {
    const d = S.d;
    // la mèche est visible sans le temps exact : elle grésille plus vite à la fin
    return { holder: d.holder, heat: d.holder ? r2(1 - d.fuse / d.fuseMax) : 0, flip: d.flip || 1, flipIn: r1(P.games.patate.beltFlip - (S.t % P.games.patate.beltFlip)), lastBomb: !!d.last_ };
  },
};

// ---------- 7. Runes de Simon ----------
const runes = {
  setup(S) {
    const G = P.games.runes;
    for (const p of S.players) { p.lives = G.lives; p.x = 640 + rnd(-60, 60); p.y = 405 + rnd(-40, 40); }
    S.d = { seq: [], round: 1, stage: 'show', stageT: 0, step: 0, lit: null, check: null, series: 1, fresh: false };
    for (let i = 0; i < G.startLength; i++) this.lengthen(S);
  },
  // jamais deux fois la même rune d'affilée (sinon on ne voit pas qu'elle s'est rallumée)
  lengthen(S) { const last = S.d.seq[S.d.seq.length - 1]; S.d.seq.push(pick(P.games.runes.pads.filter((x) => x.id !== last)).id); },
  // Manche suivante : une rune de plus ; à 6, 11, 16… runes, toute la suite est retirée (nouvelle série que personne ne connaît)
  grow(S) {
    const d = S.d;
    const len = d.seq.length + 1;
    const every = P.games.runes.newSeriesEvery;
    d.fresh = !!every && len > every && (len - 1) % every === 0;
    if (!d.fresh) { this.lengthen(S); return; }
    const old = d.seq.join();
    do { d.seq = []; for (let i = 0; i < len; i++) this.lengthen(S); } while (d.seq.slice(0, len - 1).join() === old);
    d.series += 1;
    S.events.push({ t: 'runeNew', len, series: d.series });
  },
  window: (S) => Math.max(P.games.runes.window[1], P.games.runes.window[0] - S.d.round * P.games.runes.window[2]),
  // Ordre dans lequel les runes sont demandées : dans l'ordre, puis dans le désordre à partir de la 3e manche
  order(S) {
    const d = S.d;
    const idx = d.seq.map((_, i) => i);
    d.shuffled = d.round >= P.games.runes.shuffleFrom && idx.length > 1;
    if (!d.shuffled) return idx;
    let o;
    do { o = [...idx].sort(() => Math.random() - 0.5); } while (o.every((v, i) => v === i));
    return o;
  },
  flash(S) { const f = P.games.runes.flash; return [Math.max(f.min, f.on - (S.d.round - 1) * f.faster), f.off]; },
  inPad(p, id) {
    const pad = P.games.runes.pads.find((x) => x.id === id);
    return Math.hypot(p.x - pad.x, p.y - pad.y) <= P.games.runes.padRadius;
  },
  tick(S, dt) {
    const G = P.games.runes;
    const d = S.d;
    d.stageT += dt;
    if (d.stage === 'show') {
      // chaque rune s'allume brièvement (de plus en plus vite), puis une courte pause
      const [on, off] = this.flash(S);
      const k = Math.floor(Math.max(0, d.stageT) / (on + off));
      d.lit = d.stageT >= 0 && k < d.seq.length && d.stageT - k * (on + off) < on ? d.seq[k] : null;
      if (d.stageT >= d.seq.length * (on + off) + 0.4) { d.stage = 'play'; d.stageT = 0; d.step = 0; d.lit = null; d.order = this.order(S); }
    } else if (d.stage === 'play') {
      if (d.stageT >= this.window(S)) {
        const want = d.seq[d.order[d.step]];
        const wrong = [];
        for (const p of aliveOf(S)) {
          if (this.inPad(p, want)) continue;
          p.lives -= 1;
          wrong.push(p.key);
          if (p.lives <= 0) { p.rounds = d.round - 1; eliminate(S, p, 'rune'); }
        }
        d.check = { rune: want, wrong };
        S.events.push({ t: 'runeCheck', rune: want, wrong });
        d.stage = 'check'; d.stageT = 0;
      }
    } else if (d.stage === 'check' && d.stageT >= 0.7) {
      d.check = null;
      d.step += 1;
      if (d.step >= d.seq.length) { d.round += 1; this.grow(S); d.stage = 'show'; d.stageT = d.fresh ? -2 : -0.8; } else { d.stage = 'play'; d.stageT = 0; }
    }
    for (const p of aliveOf(S)) {
      if (p.bot) this.bot(S, p);
      walk(p, dt);
    }
    survivalEnd(S);
    if (S.t >= G.duration) S.done = true;
  },
  bot(S, p) {
    const G = P.games.runes;
    const d = S.d;
    if (d.stage !== 'play') { if (d.stage === 'show') steer(p, 640, 405, 40); else { p.inp.mx = 0; p.inp.my = 0; } return; }
    if (p.botStep !== `${d.round}:${d.step}`) {
      p.botStep = `${d.round}:${d.step}`;
      const want = d.seq[d.order[d.step]];
      const right = Math.random() < Math.max(0.55, 0.95 - d.round * 0.04 - (d.shuffled ? 0.08 : 0));
      p.botPad = right ? want : pick(G.pads.filter((x) => x.id !== want)).id;
      p.botGo = S.t + rnd(0.15, 0.5);
    }
    if (S.t < p.botGo) return;
    const pad = G.pads.find((x) => x.id === p.botPad);
    steer(p, pad.x + ((p.key.length * 13) % 40) - 20, pad.y + ((p.key.length * 7) % 30) - 15, 25);
  },
  view(S) {
    const d = S.d;
    return {
      stage: d.stage, round: d.round, len: d.seq.length, step: d.step, lit: d.lit,
      left: d.stage === 'play' ? r1(Math.max(0, this.window(S) - d.stageT)) : null, win: r1(this.window(S)),
      check: d.check, lives: Object.fromEntries(S.players.map((p) => [p.key, p.lives])),
      // la suite déjà jouée reste affichée en petit (les runes à venir sont cachées)
      done: d.stage === 'play' || d.stage === 'check' ? d.order.slice(0, d.step).map((i) => d.seq[i]) : [],
      ask: (d.stage === 'play' || d.stage === 'check') && d.order ? d.order[d.step] + 1 : null, // n° de la rune demandée dans la suite
      shuffled: !!d.shuffled,
      fresh: !!d.fresh, series: d.series, // nouvelle série (toute la suite a changé)
    };
  },
};

// ---------- 8. Dégaine ! ----------
// Chaque manche : « Prêts… », de faux signaux pour piéger les nerveux (FOIN !, FEUILLE !…), puis « FEU ! » avec la
// touche à presser (une flèche, ou l'action) : le premier qui presse la BONNE touche marque. Trop tôt ou mauvaise touche :
// manche perdue. La dernière manche compte double.
const DUEL_KEYS = ['haut', 'bas', 'gauche', 'droite', 'tir'];
// Touche pressée ce tick (front montant d'une direction, ou appui sur l'action)
function duelKey(p) {
  const mx = p.inp.mx; const my = p.inp.my;
  const dir = Math.abs(mx) > 0.5 && Math.abs(mx) >= Math.abs(my) ? (mx > 0 ? 'droite' : 'gauche') : Math.abs(my) > 0.5 ? (my > 0 ? 'bas' : 'haut') : null;
  const fresh = dir && dir !== p.lastKey ? dir : null;
  p.lastKey = dir;
  if (pressed(p)) return 'tir';
  return fresh;
}
const duel = {
  setup(S) {
    const n = S.players.length;
    const cols = Math.min(n, 6);
    S.players.forEach((p, i) => {
      const row = Math.floor(i / cols);
      const inRow = Math.min(cols, n - row * cols);
      p.x = 640 + ((i % cols) - (inRow - 1) / 2) * 170;
      p.y = 500 + row * 110;
      p.score = 0; p.best = null; p.react = null; p.lastKey = null;
    });
    S.d = { round: 0, stage: 'next', stageT: 0, fireAt: 0, winner: null, want: null, fakes: [], fake: null };
  },
  tick(S, dt) {
    const G = P.games.duel;
    const d = S.d;
    d.stageT += dt;
    if (d.stage === 'next' && d.stageT >= 1.2) {
      if (d.round >= G.rounds || S.t > G.duration - 7) { S.done = true; return; }
      d.round += 1; d.stage = 'wait'; d.stageT = 0; d.fireAt = rnd(2, 4.8); d.winner = null; d.want = pick(DUEL_KEYS);
      // 0 à 2 faux signaux pendant l'attente (de plus en plus souvent)
      const nf = Math.random() < 0.25 + d.round * 0.08 ? (Math.random() < 0.35 ? 2 : 1) : 0;
      d.fakes = Array.from({ length: nf }, () => ({ at: rnd(0.8, d.fireAt - 0.6), word: pick(G.fakes) })).filter((f) => f.at > 0.5).sort((a, b) => a.at - b.at);
      d.fake = null;
      for (const p of S.players) { p.early = false; p.wrong = false; p.react = null; p.botAt = null; p.botEarly = null; pressed(p); }
    }
    if (d.stage === 'wait') {
      const f = d.fakes.find((x) => d.stageT >= x.at && d.stageT < x.at + 0.7);
      if (f && d.fake !== f.word) S.events.push({ t: 'fake', word: f.word });
      d.fake = f ? f.word : null;
    }
    for (const p of S.players) {
      if (p.bot) this.bot(S, p);
      const key = duelKey(p);
      if (!key) continue;
      if (d.stage === 'wait') {
        if (!p.early) { p.early = true; S.events.push({ t: 'early', key: p.key }); }
      } else if (d.stage === 'fire' && !p.early && !p.wrong && p.react == null) {
        if (key !== d.want) { p.wrong = true; S.events.push({ t: 'wrongKey', key: p.key }); continue; }
        p.react = d.stageT;
        if (!d.winner) {
          const pts = d.round === G.rounds ? 2 : 1; // manche décisive
          d.winner = p.key; p.score += pts; p.rounds = (p.rounds || 0) + 1; if (p.react < 0.35) p.fast = (p.fast || 0) + 1;
          p.best = p.best == null ? p.react : Math.min(p.best, p.react);
          S.events.push({ t: 'bang', key: p.key, react: r2(p.react), pts });
        }
      }
    }
    if (d.stage === 'wait' && d.stageT >= d.fireAt) { d.stage = 'fire'; d.stageT = 0; d.fake = null; S.events.push({ t: 'fire', want: d.want }); }
    if (d.stage === 'fire' && (d.stageT >= 2 || (d.winner && d.stageT >= 0.9))) { d.stage = 'result'; d.stageT = 0; }
    if (d.stage === 'result' && d.stageT >= 1.8) { d.stage = 'next'; d.stageT = 0; }
    if (S.t >= G.duration) S.done = true;
  },
  bot(S, p) {
    const d = S.d;
    p.inp.mx = 0; p.inp.my = 0;
    if (d.stage !== 'wait' && d.stage !== 'fire') return;
    if (p.botAt == null) { p.botAt = rnd(0.28, 0.7); p.botEarly = Math.random() < 0.05 ? rnd(0.5, d.fireAt) : (d.fakes.length && Math.random() < 0.12 ? d.fakes[0].at + 0.25 : null); }
    let key = null;
    if (d.stage === 'wait' && p.botEarly != null && d.stageT >= p.botEarly && !p.early) key = pick(DUEL_KEYS);
    if (d.stage === 'fire' && d.stageT >= p.botAt && p.react == null && !p.wrong) key = Math.random() < 0.9 ? d.want : pick(DUEL_KEYS.filter((k) => k !== d.want));
    if (!key) return;
    if (key === 'tir') botPress(p);
    else { p.lastKey = null; p.inp.mx = key === 'droite' ? 1 : key === 'gauche' ? -1 : 0; p.inp.my = key === 'bas' ? 1 : key === 'haut' ? -1 : 0; }
  },
  view(S) {
    const d = S.d;
    return {
      round: d.round, rounds: P.games.duel.rounds, stage: d.stage, winner: d.winner, fake: d.fake,
      want: d.stage === 'fire' || d.stage === 'result' ? d.want : null, final: d.round === P.games.duel.rounds,
      shots: Object.fromEntries(S.players.map((p) => [p.key, { score: p.score, react: p.react != null ? r2(p.react) : null, early: p.early || undefined, wrong: p.wrong || undefined, best: p.best != null ? r2(p.best) : null }])),
    };
  },
};

// ---------- 9. Sumo glissant ----------
const sumo = {
  setup(S) {
    const G = P.games.sumo;
    ring(S, G.ring.x, G.ring.y, 170);
    for (const p of S.players) { p.vx = 0; p.vy = 0; p.dashCd = 0; p.dashT = 0; }
    S.d = { r: G.ring.r0 };
  },
  radius(S) {
    const G = P.games.sumo;
    const k = clamp((S.t - 10) / (G.duration - 25), 0, 1);
    return G.ring.r0 - (G.ring.r0 - G.ring.r1) * k;
  },
  tick(S, dt) {
    const G = P.games.sumo;
    const c = G.ring;
    S.d.r = this.radius(S);
    const alive = aliveOf(S);
    for (const p of alive) {
      if (p.bot) this.bot(S, p);
      const m = Math.hypot(p.inp.mx, p.inp.my);
      if (m > 0.05) { p.vx += (p.inp.mx / Math.max(1, m)) * 900 * dt; p.vy += (p.inp.my / Math.max(1, m)) * 900 * dt; p.dir = Math.atan2(p.inp.my, p.inp.mx); }
      p.dashCd -= dt; p.dashT -= dt;
      if (pressed(p) && p.dashCd <= 0) {
        const a = p.dir != null ? p.dir : (p.face || 1) > 0 ? 0 : Math.PI;
        p.vx += Math.cos(a) * G.dash; p.vy += Math.sin(a) * G.dash;
        p.dashCd = G.dashCd; p.dashT = 0.3;
        S.events.push({ t: 'dash', key: p.key });
      }
      const fr = Math.exp(-2.6 * dt);
      p.vx *= fr; p.vy *= fr;
      const v = Math.hypot(p.vx, p.vy);
      const max = p.dashT > 0 ? 700 : 250;
      if (v > max) { p.vx *= max / v; p.vy *= max / v; }
    }
    // Chocs : on se repousse, la charge pèse plus lourd
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i]; const b = alive[j];
        const dx = b.x - a.x; const dy = b.y - a.y; const d = Math.hypot(dx, dy) || 0.01;
        if (d >= R * 2) continue;
        const nx = dx / d; const ny = dy / d;
        const ma = a.dashT > 0 ? 2.5 : 1; const mb = b.dashT > 0 ? 2.5 : 1;
        const overlap = R * 2 - d;
        a.x -= nx * overlap * (mb / (ma + mb)); a.y -= ny * overlap * (mb / (ma + mb));
        b.x += nx * overlap * (ma / (ma + mb)); b.y += ny * overlap * (ma / (ma + mb));
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          const jmp = (-(1 + 1.4) * rv) / (1 / ma + 1 / mb);
          a.vx -= (jmp / ma) * nx; a.vy -= (jmp / ma) * ny;
          b.vx += (jmp / mb) * nx; b.vy += (jmp / mb) * ny;
          if (Math.abs(rv) > 200) S.events.push({ t: 'bump', x: Math.round((a.x + b.x) / 2), y: Math.round((a.y + b.y) / 2) });
        }
      }
    }
    for (const p of alive) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (Math.abs(p.vx) > 5) p.face = p.vx > 0 ? 1 : -1;
      if (Math.hypot(p.x - c.x, p.y - c.y) > S.d.r + 6) eliminate(S, p, 'ring');
    }
    survivalEnd(S);
    if (S.t >= G.duration) S.done = true;
  },
  bot(S, p) {
    const G = P.games.sumo;
    const c = G.ring;
    const r = S.d.r;
    const fromC = Math.hypot(p.x - c.x, p.y - c.y);
    const foe = aliveOf(S).filter((o) => o !== p).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (fromC > r * 0.6 || !foe) { steer(p, c.x, c.y, 10); return; }
    // se place entre l'adversaire et le centre, puis le charge vers l'extérieur
    const fc = Math.hypot(foe.x - c.x, foe.y - c.y) || 1;
    const tx = foe.x - ((foe.x - c.x) / fc) * 50;
    const ty = foe.y - ((foe.y - c.y) / fc) * 50;
    steer(p, tx, ty, 4);
    if (dist(p, foe) < 120 && fc > fromC && p.dashCd <= 0 && Math.random() < 0.08) {
      p.inp.mx = (foe.x - p.x) / dist(p, foe); p.inp.my = (foe.y - p.y) / dist(p, foe);
      botPress(p);
    }
  },
  view(S) {
    return { r: Math.round(S.d.r), cd: Object.fromEntries(S.players.filter((p) => p.alive).map((p) => [p.key, r1(Math.max(0, p.dashCd))])) };
  },
};

// ---------- 10. Défense du château (coopération) ----------
const chateau = {
  setup(S) {
    const G = P.games.chateau;
    S.d = { hp: G.castleHp, mobs: [], seq: 0, next: 1.5, kills: 0, points: 0 };
    S.players.forEach((p, i) => { p.x = 260 + (i % 3) * 50; p.y = 200 + Math.floor(i / 3) * 70 + (i % 3) * 20; p.kills = 0; p.score = 0; p.swingCd = 0; p.face = 1; });
  },
  tick(S, dt) {
    const G = P.games.chateau;
    const d = S.d;
    d.next -= dt;
    if (d.next <= 0) {
      const n = S.players.length;
      d.next = Math.max(0.08, (1 / (0.31 * n ** 1.3)) * (1 - (S.t / G.duration) * 0.35)); // (plus on est nombreux, mieux on se répartit le terrain)
      // toutes les 15 s, une horde arrive d'un coup ; sinon des petits groupes, de plus en plus gros
      const horde = Math.floor(S.t / G.hordeEvery) > (d.hordes || 0);
      if (horde) { d.hordes = Math.floor(S.t / G.hordeEvery); S.events.push({ t: 'horde' }); }
      const group = 1 + (Math.random() < Math.min(0.5, S.t / 60) ? 1 : 0) + (S.t > 45 && Math.random() < 0.25 ? 1 : 0);
      const gy = rnd(F.y0 + 40, F.y1 - 40);
      for (let k = 0; k < (horde ? 4 + n : group); k++) {
        const r = Math.random();
        const kind = S.t > 20 && r < 0.16 ? 'troll' : r < 0.45 ? 'rat' : 'gobelin';
        const M = G.monsters[kind];
        const y = horde ? rnd(F.y0 + 30, F.y1 - 20) : clamp(gy + rnd(-45, 45), F.y0 + 30, F.y1 - 20);
        d.mobs.push({ id: ++d.seq, kind, x: F.x1 + 10 + k * 22, y, hp: M.hp, maxHp: M.hp, speed: M.speed * rnd(0.9, 1.15) * (1 + S.t / G.duration * 0.2), hit: 0 });
      }
    }
    for (const m of d.mobs) {
      m.x -= m.speed * dt;
      m.hit = Math.max(0, m.hit - dt);
      if (m.x <= G.wall) {
        m.gone = true;
        d.hp = Math.max(0, d.hp - G.monsters[m.kind].dmg);
        S.events.push({ t: 'wallHit', kind: m.kind, y: Math.round(m.y) });
      }
    }
    for (const p of S.players) {
      p.swingCd -= dt;
      if (p.bot) this.bot(S, p);
      walk(p, dt, 1, { x0: G.wall + 10, y0: F.y0, x1: F.x1, y1: F.y1 });
      if (pressed(p) && p.swingCd <= 0) {
        p.swingCd = G.cooldown;
        S.events.push({ t: 'swing', key: p.key });
        for (const m of d.mobs) {
          if (m.gone || Math.hypot(m.x - p.x, m.y - p.y) > G.reach) continue;
          m.hp -= 1; m.hit = 0.2;
          if (m.hp <= 0) {
            m.gone = true;
            const pts = G.monsters[m.kind].points;
            d.kills += 1; d.points += pts; p.kills += 1; p.score += pts;
            S.events.push({ t: 'mobDie', id: m.id, kind: m.kind, x: Math.round(m.x), y: Math.round(m.y) });
          }
        }
      }
    }
    d.mobs = d.mobs.filter((m) => !m.gone);
    if (d.hp <= 0 || S.t >= G.duration) S.done = true;
  },
  bot(S, p) {
    const G = P.games.chateau;
    const d = S.d;
    const others = S.players.filter((x) => x.bot && x !== p).map((x) => x.botMob);
    const mob = d.mobs.filter((m) => !others.includes(m.id)).sort((a, b) => a.x - b.x)[0] || d.mobs.slice().sort((a, b) => a.x - b.x)[0];
    if (!mob) { steer(p, 330, 395, 20); return; }
    p.botMob = mob.id;
    const dd = steer(p, mob.x - 30, mob.y, 12);
    if (dd < G.reach - 20 && p.swingCd <= 0 && Math.random() < 0.35) botPress(p);
  },
  view(S) {
    const d = S.d;
    return { hp: d.hp, maxHp: P.games.chateau.castleHp, kills: d.kills, points: d.points, mobs: d.mobs.map((m) => [m.id, m.kind, Math.round(m.x), Math.round(m.y), m.hp, m.maxHp, m.hit > 0 ? 1 : 0]) };
  },
};

const GAMES = { lasers, tri, boule, cuisine, sol, patate, runes, duel, sumo, chateau };

// ---------- API ----------

function create(gameId, players) {
  if (!GAMES[gameId]) throw new Error('Mini-jeu inconnu');
  const S = { id: gameId, t: 0, intro: P.intro, players, events: [], done: false, d: null };
  for (const p of players) {
    p.bot = !!p.bot || !p.userId; // (personne pour le piloter : l'IA joue)
    p.inp = { mx: 0, my: 0, a: 0 };
    p.seenA = 0;
    p.alive = true;
    p.outAt = null;
    p.score = 0;
    p.face = 1;
  }
  GAMES[gameId].setup(S);
  for (const p of players) clampField(p, { x0: 0, y0: 0, x1: 1280, y1: 720 });
  return S;
}

// Entrée d'un joueur (socket `party:in`) : direction bornée, compteur d'appuis qui ne fait que monter
function input(S, key, msg = {}) {
  const p = S.players.find((x) => x.key === key);
  if (!p || p.bot) return false;
  const n = (v) => (Number.isFinite(Number(v)) ? clamp(Number(v), -1, 1) : 0);
  p.inp.mx = n(msg.mx);
  p.inp.my = n(msg.my);
  const a = Math.floor(Number(msg.a));
  if (Number.isFinite(a) && a > p.inp.a && (p.inp.a === 0 || a - p.inp.a < 50)) p.inp.a = a; // (premier message : le compteur du navigateur peut partir de plus haut)
  return true;
}

function tick(S, dt) {
  if (S.done) return;
  if (S.intro > 0) {
    S.intro -= dt;
    for (const p of S.players) p.seenA = p.inp.a; // (les appuis pendant la présentation ne comptent pas)
    return;
  }
  S.t += dt;
  GAMES[S.id].tick(S, dt);
}

function view(S) {
  const G = P.games[S.id];
  return {
    game: S.id,
    intro: S.intro > 0 ? r1(S.intro) : 0,
    t: r1(S.t),
    left: r1(Math.max(0, G.duration - S.t)),
    players: S.players.map((p) => ({ key: p.key, score: Math.round(p.score || 0), alive: p.alive, face: p.face || 1 })),
    ...GAMES[S.id].view(S),
  };
}

// Statistiques d'un joueur pour les succès (Rules.partyCounterUpdates)
function statsOf(S, p) {
  const survived = Math.round(p.alive ? S.t : p.outAt || 0);
  switch (S.id) {
    case 'lasers': case 'sol': case 'sumo': return { survived };
    case 'tri': return { score: Math.max(0, p.score || 0), hidden: p.hiddenOk || 0 };
    case 'boule': return p.key === S.d.ball ? { crush: S.d.crush } : { lasted: p.alive && S.t >= P.games.boule.duration - 0.1 };
    case 'cuisine': return { served: p.served || 0 };
    case 'patate': return { passes: p.passes || 0, survived };
    case 'runes': return { rounds: p.alive ? S.d.round - 1 : p.rounds || 0 };
    case 'duel': return { rounds: p.rounds || 0, fast: p.fast || 0 };
    case 'chateau': return { kills: p.kills || 0 };
    default: return {};
  }
}

// Classement final : survie (les derniers debout d'abord, puis le plus tard éliminé) ou score ; ex aequo = même place
function result(S) {
  const G = P.games[S.id];
  const value = (p) => (G.survival ? (p.alive ? 1e6 + (p.lives || 0) : p.outAt || 0) : (p.score || 0) * 1000 - (S.id === 'duel' && p.best != null ? p.best : 9));
  const sorted = [...S.players].sort((a, b) => value(b) - value(a));
  let rank = 0;
  let prev = null;
  const ranking = sorted.map((p, i) => {
    const v = value(p);
    if (prev === null || v !== prev) rank = i + 1;
    prev = v;
    const score = G.survival ? Math.round(p.alive ? S.t : p.outAt || 0) : Math.round(p.score || 0);
    return { rank, key: p.key, name: p.name, score, alive: p.alive, ball: S.id === 'boule' && p.key === S.d.ball ? true : undefined, stats: statsOf(S, p) };
  });
  let coop = null;
  if (G.coop) {
    const val = S.id === 'cuisine' ? S.d.served : Math.round((S.d.hp / G.castleHp) * 100);
    coop = { value: val, score: S.id === 'cuisine' ? S.d.score : S.d.points, medal: Rules.partyMedal(S.id, val, S.players.length), served: S.d.served, kills: S.d.kills, hp: S.id === 'chateau' ? S.d.hp : undefined };
  }
  return { game: S.id, ranking, coop, duration: Math.round(S.t) };
}

module.exports = { GAMES, create, input, tick, view, result, recipeOf };

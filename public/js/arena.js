/*
 * Rendu de l'arène : file d'attente, combat en direct, écran de victoire.
 * Utilisé par la page admin et par /arena.html (source navigateur OBS).
 */
(function () {
  const W = 1280;
  const H = 720;
  const FIGHTER_SCALE = 1.25;
  // Plafonds des effets passagers (au-delà, on garde les plus récents)
  const FX_MAX = { sparks: 500, floaters: 70, projectiles: 160, blasts: 50, beams: 40, pillars: 30, slashes: 40, gushes: 12, spikes: 30, flyingCoins: 120, confetti: 400 };
  const WALL_H = 70; // hauteur du mur du fond dans le donjon
  const TORCHES = [210, 640, 1070];
  /*
   * Ambiances du donjon, une toutes les 5 salles (voir Rules.DUNGEON_THEMES) :
   * cachots, crypte (flammes vertes, toiles), forges (lave), abysses (yeux dans le noir), néant.
   */
  const DUNGEON_PALETTES = [
    { base: '#211d26', floor: [255, 8, 15], wall: [260, 10, 11], moss: 'rgba(90,140,70,.25)', bones: 0.35, glow: '255,170,60', flame: ['#fff3c0', '#ffa030', 'rgba(255,60,0,0)'], vignette: 0.72 },
    { base: '#141a16', floor: [140, 9, 12], wall: [150, 10, 8], moss: 'rgba(110,190,90,.3)', bones: 0.6, glow: '90,255,120', flame: ['#e6ffd0', '#5cff7a', 'rgba(0,160,40,0)'], vignette: 0.8, extra: 'webs' },
    { base: '#1f0e0a', floor: [12, 22, 11], wall: [8, 28, 8], moss: null, bones: 0.25, glow: '255,110,40', flame: ['#fff3c0', '#ff6a20', 'rgba(255,40,0,0)'], vignette: 0.74, extra: 'lava' },
    { base: '#070b18', floor: [222, 28, 8], wall: [228, 30, 6], moss: null, bones: 0.3, glow: '80,150,255', flame: ['#e0f4ff', '#3fa0ff', 'rgba(0,60,255,0)'], vignette: 0.88, extra: 'eyes' },
    { base: '#08040e', floor: [285, 26, 6], wall: [285, 30, 3], moss: null, bones: 0, glow: '200,80,255', flame: ['#ffe0ff', '#c040ff', 'rgba(120,0,255,0)'], vignette: 0.92, extra: 'void' },
  ];
  // Les boss sont dessinés plus grands que les combattants ; lift : décalage pour que leurs pieds touchent le sol.
  const BOSS_DRAW = {
    troll: { scale: 1.35, lift: 40 }, pere_grokk: { scale: 1.35, lift: 40 }, dragon: { scale: 1.2, lift: 34 }, sorcier: { scale: 1.25, lift: 26 },
    mimic: { scale: 1.2, lift: 22 }, liche: { scale: 1.25, lift: 26 }, maexxna: { scale: 1.15, lift: 6 },
    ether: { scale: 1.2, lift: 30 }, lilith: { scale: 1.15, lift: 18 }, daedra: { scale: 1.2, lift: 22 },
  };
  const BOSS_DEATH_T = 2.4; // durée de l'animation de mort d'un boss, avant l'explosion et le butin
  const FLY_HEIGHT = 150; // le Dragon en vol plane au-dessus de son ombre
  const isBossKind = (f) => !!BOSS_DRAW[f.kind];

  // Cadeau piégé du Père Grokk (paquet rouge à ruban doré qui tombe sur sa cible)
  function drawGiftBox(ctx, x, y, k, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.rotate(Math.sin(t / 120) * 0.08);
    ctx.setLineDash([]);
    ctx.fillStyle = '#d42a3a'; ctx.strokeStyle = '#5a0a14'; ctx.lineWidth = 2;
    ctx.fillRect(-14, -24, 28, 24); ctx.strokeRect(-14, -24, 28, 24);
    ctx.fillStyle = '#ffd34a'; ctx.fillRect(-3, -24, 6, 24); ctx.fillRect(-14, -14, 28, 5);
    ctx.beginPath(); ctx.ellipse(-6, -28, 7, 4, -0.5, 0, Math.PI * 2); ctx.ellipse(6, -28, 7, 4, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Un renne qui galope (charge du Père Grokk)
  function drawReindeerSprite(ctx, x, y, dir, t, i) {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    const leg = Math.sin(t / 50 + i) * 6;
    ctx.fillStyle = '#8a5a32'; ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-14, 8); ctx.lineTo(-14 - leg, 22); ctx.moveTo(-6, 8); ctx.lineTo(-6 + leg, 22); ctx.moveTo(10, 8); ctx.lineTo(10 + leg, 22); ctx.moveTo(16, 8); ctx.lineTo(16 - leg, 22); ctx.stroke();
    ctx.fillStyle = '#8a5a32'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(24, -10, 9, 7, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#d8c8a0'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(22, -16); ctx.lineTo(18, -30); ctx.lineTo(12, -34); ctx.moveTo(19, -26); ctx.lineTo(25, -32); ctx.moveTo(27, -16); ctx.lineTo(31, -30); ctx.lineTo(37, -33); ctx.stroke();
    ctx.fillStyle = i === 0 ? '#ff2a2a' : '#2a1a10'; ctx.beginPath(); ctx.arc(32, -8, i === 0 ? 3.5 : 2, 0, Math.PI * 2); ctx.fill(); // le premier a le nez rouge
    ctx.restore();
  }

  function classIcon(cls) {
    const ci = window.Rules && Rules.CLASS_INFO[cls];
    return ci ? ci.icon + ' ' : '';
  }

  // Monstre du donjon ou créature d'un boss (les boss et les illusions du Magicien sont traités à part).
  function isMonster(f) {
    return !!f.kind && !isPlayerLike(f) && !isBossKind(f);
  }
  // Copies du Mimic et serviteurs de la Liche : dessinés comme des héros (teintés).
  function isPlayerLike(f) {
    return f.kind === 'player' || f.kind === 'copie' || f.kind === 'serviteur';
  }
  const TINTS = { copie: 'sepia(0.7) saturate(1.8) hue-rotate(-12deg) brightness(1.08)', serviteur: 'grayscale(0.7) hue-rotate(170deg) saturate(2.2) brightness(1.15)' };
  // Couleur des zones d'impact selon l'attaque
  const SLAM_RGB = {
    void: '170,80,255', rock: '255,150,40', leap: '255,170,60', spike: '120,220,255', nova: '120,220,255', lance: '140,230,255', frosttrap: '140,230,255', webshot: '235,235,245', webrain: '235,235,245', spray: '120,230,70',
    wail: '170,190,255', chain: '190,205,255', soul: '120,255,200', claw: '255,120,200', cards: '255,90,170', pop: '255,130,230',
    gift: '255,90,140', reindeer: '210,150,90', pillar: '255,90,30', lash: '255,60,50', firering: '255,110,30', ringblast: '255,70,20', hellfire: '255,80,20', hellland: '255,130,40',
  };
  const CONE_KINDS = ['cone', 'vomit', 'spray', 'cards', 'lash'];

  function hexRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  }

  // Petit générateur pseudo-aléatoire à graine (même glitch pendant quelques images, sans clignoter à chaque image)
  function seeded(n) {
    let x = (n * 2654435761) >>> 0 || 1;
    return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return (x % 100000) / 100000; };
  }
  // Damier « texture manquante » (rose et noir) mis en cache
  let missingTex = null;
  function missingPattern(ctx) {
    if (!missingTex) {
      const c = document.createElement('canvas');
      c.width = c.height = 16;
      const g = c.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16);
      g.fillStyle = '#ff00dc'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8);
      missingTex = c;
    }
    return ctx.createPattern(missingTex, 'repeat');
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
    return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
  }

  // Coffre ou pièce projeté par l'explosion du Troll.
  function lootPiece(kind, d) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const v = (kind === 'chest' ? 260 : 320) + Math.random() * 260;
    return {
      kind,
      x: d.x, y: d.y - 40,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200,
      ground: d.y + 10 + (Math.random() - 0.5) * 120,
      rot: 0, vr: kind === 'chest' ? (Math.random() - 0.5) * 6 : 0,
      spin: Math.random() * 6, size: 1 + Math.random() * 0.3, rest: false,
    };
  }

  function drawChestIcon(ctx, s = 1) {
    ctx.scale(s, s);
    ctx.strokeStyle = '#2b160a';
    ctx.lineWidth = 1.4;
    ctx.fillStyle = '#b56d38';
    ctx.beginPath(); ctx.moveTo(-13, -2); ctx.lineTo(-13, -6); ctx.quadraticCurveTo(-13, -13, 0, -13); ctx.quadraticCurveTo(13, -13, 13, -6); ctx.lineTo(13, -2); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a4f24';
    ctx.fillRect(-13, -2, 26, 12); ctx.strokeRect(-13, -2, 26, 12);
    ctx.fillStyle = '#f2c94c';
    ctx.fillRect(-13, -3.5, 26, 3);
    ctx.fillRect(-9, -12.5, 3, 22.5); ctx.fillRect(6, -12.5, 3, 22.5);
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(-2.5, -5, 5, 6);
  }

  class ArenaView {
    /*
     * opts.me : fonction qui renvoie la clé du combattant du joueur connecté (« u<id> »), pour l'encart personnel en
     * bas à droite et le repère « TOI » ; sinon on peut régler `meKey` directement (arena.html, d'après /api/me).
     */
    constructor(canvas, socket, opts = {}) {
      this.opts = opts;
      this.meKey = null;
      // Vote au sondage en cliquant sur les cartes (arena.html, joueur connecté) : onVote(id) → Promise
      this.voteEnabled = false;
      this.onVote = null;
      this.pollHit = null;
      this.myVote = null;
      canvas.addEventListener('click', (e) => this.onCanvasClick(e));
      canvas.addEventListener('mousemove', (e) => this.onCanvasMove(e));
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      canvas.width = W;
      canvas.height = H;
      // Performances : halos (shadowBlur) coupés sur les combattants quand l'écran est chargé ou que l'ordinateur peine
      // (noGlow, voir drawBattle), textes et petits dessins mis en cache (labelCache, petSprites, corps des morts)
      this.noGlow = false;
      this.frameMs = 16; // durée moyenne d'une image (lissée)
      this.slow = false;
      this.labelCache = new Map();
      this.petSprites = new Map();
      const blur = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowBlur');
      const view = this;
      if (blur && blur.set) {
        Object.defineProperty(this.ctx, 'shadowBlur', {
          configurable: true,
          get() { return blur.get.call(this); },
          set(v) { blur.set.call(this, view.noGlow ? 0 : v); },
        });
      }
      this.queue = null;
      this.frame = null;
      this.disp = new Map(); // positions affichées (lissées) et effets par combattant
      this.floaters = [];
      this.feed = [];
      this.sparks = [];
      this.projectiles = []; // flèches et boules de feu
      this.blasts = []; // explosions du mage
      this.beams = []; // flèches perforantes
      this.pillars = []; // colonnes de lumière (Prière, Châtiment, Rempart)
      this.slashes = []; // entailles (Exécution)
      this.announces = []; // « PREMIER KILL ! », « DOUBLE KILL ! »…
      this.lastShotSound = 0;
      this.last = performance.now();
      this.bgScale = 1; // définition des fonds en cache (suit celle de l'image, au plus ×2)
      this.bg = this.makeBackground();
      this.dungeonBgs = []; // une image de fond par ambiance, créée à la demande
      this.loadImages();
      this.lastHitSound = 0;
      socket.on('queue', (q) => this.onQueue(q));
      // Images allégées (apparence des combattants une fois par seconde) : on les complète avant l'affichage
      this.sync = window.FrameSync ? FrameSync.createDecoder() : null;
      socket.on('frame', (f) => { if (!this.sync || this.sync.decode(f)) this.onFrame(f); });
      // Vraie connexion Socket.IO (arena.html, admin) : abonnement aux images, renouvelé à chaque reconnexion
      if (socket.io && typeof socket.connected === 'boolean') {
        const join = () => socket.emit('arena:join');
        socket.on('connect', join);
        if (socket.connected) join();
      }
      requestAnimationFrame((t) => this.loop(t));
    }

    // Pré : herbe, dalles et cailloux (Battle Royale et Combat de Boss).
    makeBackground() {
      const c = document.createElement('canvas');
      c.width = Math.round(W * this.bgScale); c.height = Math.round(H * this.bgScale);
      const g = c.getContext('2d');
      g.scale(this.bgScale, this.bgScale);
      const grad = g.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, W * 0.7);
      grad.addColorStop(0, '#2b3a2a');
      grad.addColorStop(1, '#141b16');
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      // dalles
      g.strokeStyle = 'rgba(255,255,255,.035)';
      for (let x = 0; x < W; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      for (let y = 0; y < H; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      // touffes d'herbe et cailloux pseudo-aléatoires
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) {
        const x = rnd() * W;
        const y = rnd() * H;
        if (rnd() < 0.7) {
          g.strokeStyle = `rgba(120,${160 + rnd() * 60},90,.35)`;
          g.beginPath();
          g.moveTo(x, y); g.lineTo(x - 3, y - 7);
          g.moveTo(x, y); g.lineTo(x + 1, y - 9);
          g.moveTo(x, y); g.lineTo(x + 4, y - 6);
          g.stroke();
        } else {
          g.fillStyle = 'rgba(0,0,0,.25)';
          g.beginPath(); g.ellipse(x, y, 4 + rnd() * 5, 3 + rnd() * 3, 0, 0, Math.PI * 2); g.fill();
        }
      }
      // vignette
      const v = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, 'rgba(0,0,0,.65)');
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
      return c;
    }

    // Salle de donjon : dallage de pierre, mur du fond avec torches, portes à gauche et à droite.
    makeDungeonBackground(theme = 0) {
      const P = DUNGEON_PALETTES[theme] || DUNGEON_PALETTES[0];
      const c = document.createElement('canvas');
      c.width = Math.round(W * this.bgScale); c.height = Math.round(H * this.bgScale);
      const g = c.getContext('2d');
      g.scale(this.bgScale, this.bgScale);
      let seed = 11 + theme * 101;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      g.fillStyle = P.base;
      g.fillRect(0, 0, W, H);
      // dalles irrégulières
      const rowH = 46;
      for (let y = WALL_H, row = 0; y < H; y += rowH, row++) {
        let x = row % 2 ? -30 : 0;
        while (x < W) {
          const w = 70 + rnd() * 50;
          const l = P.floor[2] + rnd() * 8;
          g.fillStyle = `hsl(${P.floor[0] + rnd() * 20}, ${P.floor[1]}%, ${l}%)`;
          g.fillRect(x + 2, y + 2, w - 4, rowH - 4);
          g.fillStyle = 'rgba(255,255,255,.04)';
          g.fillRect(x + 2, y + 2, w - 4, 3);
          if (rnd() < 0.18) { // fissure
            g.strokeStyle = 'rgba(0,0,0,.45)';
            g.beginPath(); g.moveTo(x + w * 0.3, y + 6); g.lineTo(x + w * 0.45, y + rowH * 0.5); g.lineTo(x + w * 0.38, y + rowH - 6); g.stroke();
          }
          if (P.moss && rnd() < 0.1) { // mousse
            g.fillStyle = P.moss;
            g.beginPath(); g.ellipse(x + rnd() * w, y + rowH - 6, 12, 4, 0, 0, Math.PI * 2); g.fill();
          }
          x += w;
        }
      }
      // ossements et débris
      for (let i = 0; i < 18; i++) {
        const x = 60 + rnd() * (W - 120);
        const y = WALL_H + 30 + rnd() * (H - WALL_H - 60);
        g.save();
        g.translate(x, y); g.rotate(rnd() * Math.PI);
        g.fillStyle = `rgba(220,210,190,${P.bones})`;
        g.fillRect(-8, -1.5, 16, 3);
        g.beginPath(); g.arc(-8, 0, 2.6, 0, Math.PI * 2); g.arc(8, 0, 2.6, 0, Math.PI * 2); g.fill();
        g.restore();
      }
      // Forges : fissures de lave sur le sol
      if (P.extra === 'lava') {
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 14; i++) {
          let x = rnd() * W;
          let y = WALL_H + rnd() * (H - WALL_H);
          g.strokeStyle = `rgba(255,${90 + rnd() * 60},20,.55)`;
          g.lineWidth = 2 + rnd() * 2;
          g.shadowColor = '#ff5a00';
          g.shadowBlur = 12;
          g.beginPath(); g.moveTo(x, y);
          for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 90; y += (rnd() - 0.5) * 50; g.lineTo(x, y); }
          g.stroke();
        }
        g.restore();
      }
      // Néant : le sol se dissout dans le vide étoilé
      if (P.extra === 'void') {
        const fade = g.createRadialGradient(W / 2, H / 2 + 40, 150, W / 2, H / 2 + 40, W * 0.6);
        fade.addColorStop(0, 'rgba(8,4,14,0)');
        fade.addColorStop(1, 'rgba(8,4,14,.95)');
        g.fillStyle = fade;
        g.fillRect(0, 0, W, H);
        for (let i = 0; i < 160; i++) {
          g.fillStyle = `rgba(${200 + rnd() * 55},${150 + rnd() * 100},255,${0.2 + rnd() * 0.6})`;
          g.fillRect(rnd() * W, rnd() * H, 1.5, 1.5);
        }
      }
      // mur du fond (absent dans le Néant)
      if (P.extra !== 'void') {
        g.fillStyle = `hsl(${P.wall[0]}, ${P.wall[1]}%, ${P.wall[2] - 3}%)`;
        g.fillRect(0, 0, W, WALL_H);
        for (let y = 0, row = 0; y < WALL_H; y += 22, row++) {
          for (let x = row % 2 ? -24 : 0; x < W; x += 48) {
            g.fillStyle = `hsl(${P.wall[0]}, ${P.wall[1]}%, ${P.wall[2] + rnd() * 6}%)`;
            g.fillRect(x + 1.5, y + 1.5, 45, 19);
          }
        }
      }
      // Crypte : toiles d'araignée dans les coins
      if (P.extra === 'webs') {
        g.strokeStyle = 'rgba(220,230,220,.22)';
        g.lineWidth = 1;
        for (const [cx, sx] of [[0, 1], [W, -1]]) {
          for (let a = 0; a <= 5; a++) {
            const ang = (a / 5) * Math.PI / 2;
            g.beginPath(); g.moveTo(cx, WALL_H); g.lineTo(cx + sx * Math.cos(ang) * 150, WALL_H + Math.sin(ang) * 150); g.stroke();
          }
          for (let r = 30; r <= 150; r += 30) {
            g.beginPath();
            for (let a = 0; a <= 5; a++) {
              const ang = (a / 5) * Math.PI / 2;
              const px = cx + sx * Math.cos(ang) * r;
              const py = WALL_H + Math.sin(ang) * r;
              if (a) g.quadraticCurveTo(cx + sx * Math.cos(ang - 0.15) * r * 0.85, WALL_H + Math.sin(ang - 0.15) * r * 0.85, px, py); else g.moveTo(px, py);
            }
            g.stroke();
          }
        }
      }
      const wallShade = g.createLinearGradient(0, WALL_H - 10, 0, WALL_H + 26);
      wallShade.addColorStop(0, 'rgba(0,0,0,.6)');
      wallShade.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = wallShade;
      g.fillRect(0, WALL_H - 10, W, 36);
      // supports de torches
      for (const tx of P.extra === 'void' ? [] : TORCHES) {
        g.fillStyle = '#3b2a1c';
        g.fillRect(tx - 3, 34, 6, 22);
        g.fillStyle = '#6b6b78';
        g.fillRect(tx - 7, 30, 14, 6);
      }
      // portes (entrée à gauche, sortie à droite)
      for (const side of [0, 1]) {
        const x = side ? W - 22 : 0;
        const door = g.createLinearGradient(side ? W : 0, 0, side ? W - 40 : 40, 0);
        door.addColorStop(0, '#000');
        door.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = door;
        g.fillRect(side ? W - 60 : 0, H / 2 - 90, 60, 180);
        g.fillStyle = '#4a4552';
        g.fillRect(x, H / 2 - 98, 22, 10);
        g.fillRect(x, H / 2 + 88, 22, 10);
      }
      // vignette
      const v = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.72);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, `rgba(0,0,0,${P.vignette})`);
      g.fillStyle = v;
      g.fillRect(0, 0, W, H);
      return c;
    }

    // Décor de la partie en cours : celui du boss (le boss affiché pendant le combat, celui de la file avant) ou du mode.
    arenaThemeKey(phase) {
      if (!window.ArenaThemes || !this.queue) return null;
      const q = this.queue;
      const live = (phase === 'battle' || phase === 'ended') && this.frame && this.frame.boss ? this.frame.boss.id : null;
      const key = ArenaThemes.of(q.mode, live || q.boss);
      return key && ArenaThemes.has(key) ? key : null;
    }

    // Un seul décor gardé en cache (refait si le décor ou la définition change)
    themeBackground(key) {
      if (this.themeBg && this.themeBg.key === key) return this.themeBg.canvas;
      const c = document.createElement('canvas');
      c.width = Math.round(W * this.bgScale); c.height = Math.round(H * this.bgScale);
      const g = c.getContext('2d');
      g.scale(this.bgScale, this.bgScale);
      ArenaThemes.paint(key, g);
      this.themeBg = { key, canvas: c };
      return c;
    }

    dungeonBackground(theme) {
      if (!this.dungeonBgs[theme]) this.dungeonBgs[theme] = this.makeDungeonBackground(theme);
      return this.dungeonBgs[theme];
    }

    // Flammes des torches du donjon (animées), aux couleurs de l'ambiance ; yeux dans le noir aux Abysses.
    drawTorches(t, theme = 0) {
      const P = DUNGEON_PALETTES[theme] || DUNGEON_PALETTES[0];
      const ctx = this.ctx;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (P.extra === 'eyes') {
        // paires d'yeux qui clignent sur les bords
        [[70, 260], [1210, 330], [40, 560], [1240, 610], [620, 30], [980, 40]].forEach(([x, y], i) => {
          const open = Math.sin(t / 900 + i * 1.7) > -0.85;
          if (!open) return;
          ctx.fillStyle = `rgba(${i % 2 ? '255,60,60' : '255,220,90'},${0.55 + Math.sin(t / 300 + i) * 0.2})`;
          ctx.beginPath(); ctx.ellipse(x - 6, y, 3, 1.6, 0, 0, Math.PI * 2); ctx.ellipse(x + 6, y, 3, 1.6, 0, 0, Math.PI * 2); ctx.fill();
        });
      }
      const torches = P.extra === 'void'
        ? [[180, 120 + Math.sin(t / 700) * 20], [1100, 140 + Math.cos(t / 800) * 20], [640, 60 + Math.sin(t / 600) * 10]] // flammes flottantes
        : TORCHES.map((x) => [x, 26]);
      torches.forEach(([tx, ty], i) => {
        const fl = 1 + Math.sin(t / 90 + i * 2) * 0.12 + Math.sin(t / 37 + i) * 0.06;
        const glow = ctx.createRadialGradient(tx, ty, 4, tx, ty + 14, 150 * fl);
        glow.addColorStop(0, `rgba(${P.glow},.35)`);
        glow.addColorStop(1, `rgba(${P.glow},0)`);
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(tx, ty + 14, 150 * fl, 0, Math.PI * 2); ctx.fill();
        const flame = ctx.createRadialGradient(tx, ty - 4, 1, tx, ty - 4, 12 * fl);
        flame.addColorStop(0, P.flame[0]);
        flame.addColorStop(0.5, P.flame[1]);
        flame.addColorStop(1, P.flame[2]);
        ctx.fillStyle = flame;
        ctx.beginPath(); ctx.ellipse(tx, ty - 6, 7 * fl, 13 * fl, 0, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    }

    loadImages() {
      const load = (src, key) => {
        const img = new Image();
        img.onload = () => { this[key] = img; };
        img.src = src;
      };
      load('/img/logo.png', 'logoImg');
      // La police des titres doit être demandée explicitement pour être utilisable dans le canvas.
      if (document.fonts) document.fonts.load('900 40px Orbitron').catch(() => {});
    }

    // Logo Zer0Loot centré horizontalement sur x, de hauteur h.
    drawLogo(x, y, h, alpha = 1, blur = 30) {
      if (!this.logoImg) return false;
      const ctx = this.ctx;
      const w = h * this.logoImg.width / this.logoImg.height;
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.shadowColor = 'rgba(184, 60, 255, .8)';
      ctx.shadowBlur = blur;
      ctx.drawImage(this.logoImg, x - w / 2, y - h / 2, w, h);
      ctx.restore();
      return true;
    }

    // Sons liés aux changements de phase (clairons, musique, inscriptions).
    onQueue(q) {
      const prev = this.queue;
      this.queue = q;
      if (!window.Sound) return;
      if (!prev) {
        // Page ouverte en plein combat : on lance directement la musique.
        if (q.phase === 'battle') Sound.music.start(0, q.mode);
        return;
      }
      if (q.phase === 'battle' && prev.phase !== 'battle') {
        const fanfare = Sound.play('battleStart');
        Sound.music.start(Math.max(0, fanfare - 0.25), q.mode);
        const ev = q.event && Rules.BATTLE_EVENTS[q.event];
        if (ev) {
          this.announces.push({ text: `${ev.icon} ${ev.label.toUpperCase()} !`, sub: ev.desc, subSize: 20, color: ev.color, life: 4, age: 0 });
          setTimeout(() => Sound.play('eventStart', q.event), Math.max(0, fanfare * 1000 - 200));
        }
        if (q.mode === 'gold') {
          this.announces.push({ text: '🎉 BONUS GAME ! 🎉', sub: 'Golden Shower : ramassez un max de pièces et de coffres !', subSize: 24, color: '#ffd23f', life: 3.5, age: 0 });
        }
        if (q.mode === 'clans') {
          this.announces.push({ text: '⚔️ GUERRE DES CLANS !', sub: '🔴 Rouges contre Bleus 🔵 : détruisez le cristal adverse !', subSize: 24, color: '#ff6b9a', life: 3.5, age: 0 });
        }
        if (q.mode === 'koth') {
          this.announces.push({ text: '👑 ROI DE LA COLLINE !', sub: 'Tenez la colline pour marquer des points. Seul dessus, c\'est ×3 !', subSize: 24, color: '#ffd23f', life: 3.5, age: 0 });
        }
        if (q.mode === 'rush') {
          this.announces.push({ text: '💀 BOSS RUSH !', sub: 'Les boss s\'enchaînent, de plus en plus forts. Tenez le plus longtemps possible !', subSize: 24, color: '#ff4d6d', life: 3, age: 0 });
        }
        if (q.mode === 'worldboss') {
          const crowd = q.worldCrowd;
          this.announces.push({ text: '👾 WORLD BOSS : GROKK.EXE', sub: crowd ? `${crowd.players} héros contre le virus : tous les dégâts ×${crowd.mult} !` : 'Le Père Grokk est infecté : 2 minutes pour lui arracher un maximum de PV !', subSize: 24, color: '#5dff8a', life: 3.5, age: 0 });
          setTimeout(() => Sound.play('roar', true), Math.max(0, fanfare * 1000 - 300));
        }
        if (q.mode === 'boss') {
          const B = Rules.bossInfo(q.boss) || Rules.BOSS;
          const RD = q.bossDiff && Rules.BOSS_RAID_DIFF[q.bossDiff];
          this.announces.push({ text: `${B.icon} COMBAT DE BOSS !`, sub: `${RD ? `${RD.icon} ${RD.label} · ` : ''}Tous ensemble contre ${B.name} !`, subSize: 26, color: B.color, life: 3.5, age: 0 });
          setTimeout(() => Sound.play('roar', true), Math.max(0, fanfare * 1000 - 300));
        }
      } else if (prev.phase === 'battle' && q.phase !== 'battle') {
        if (q.mode === 'partytour' && q.phase === 'ended') return; // (la musique de la cérémonie continue pendant les résultats)
        Sound.music.stop();
        const r = q.result;
        if (q.phase !== 'ended' || !r) return;
        if ((r.mode === 'boss' && r.victory) || (r.mode === 'worldboss' && r.world && r.world.defeated)) setTimeout(() => Sound.play('victory'), 2600); // après l'explosion du boss
        else if (r.mode === 'boss' || ((r.mode === 'dungeon' || r.mode === 'rush') && !r.reward)) setTimeout(() => Sound.play('defeat'), 350);
        else setTimeout(() => Sound.play('victory'), 350);
      }
      if (window.PartyTour && PartyTour.track && !(q.mode === 'partytour' && (q.phase === 'battle' || q.phase === 'ended'))) PartyTour.music(null);
      if (q.phase === 'queue' && prev.phase !== 'queue') { Sound.play('queueOpen'); Sound.music.preload(q.mode); }
      else if (q.phase === 'queue' && q.participants.length > prev.participants.length) {
        const now = performance.now();
        if (now - (this.lastJoinSound || 0) > 120) { this.lastJoinSound = now; Sound.play('join'); }
      }
    }

    onFrame(f) {
      if (f.party) { // Looteur-Party : effets des mini-jeux (un nouveau dessinateur à chaque mini-jeu du tournoi)
        if (!this.partyR || (this.frame && this.frame.phase !== 'battle' && f.phase === 'battle') || (f.events || []).some((e) => e.t === 'ptGame')) this.partyR = PartyDraw.create();
        this.partyR.events(f.events);
      }
      if (f.mode === 'partytour' && window.PartyTour) { // Tournoi Looteur-Party : cérémonie et sa musique
        if (f.ptour && f.ptour.ceremony && (!this.ptCer || f.ptour.ceremony.t < this.ptCerT)) this.ptCer = PartyTour.ceremony();
        this.ptCerT = f.ptour && f.ptour.ceremony ? f.ptour.ceremony.t : 0;
        PartyTour.music(f);
      }
      if (f.phase === 'battle' && (!this.frame || this.frame.phase !== 'battle')) {
        this.disp.clear(); this.feed = []; this.floaters = []; this.sparks = [];
        // (les annonces ne sont pas effacées : celle de l'événement arrive juste avant cette image)
        this.projectiles = []; this.blasts = []; this.beams = []; this.pillars = []; this.slashes = [];
        this.bossDeath = null; this.loot = []; this.bossHpShown = null;
        this.coins = new Map(); this.flyingCoins = []; this.confetti = [];
      }
      if (f.phase === 'idle') { this.bossDeath = null; this.loot = []; }
      // Nouvelle salle du donjon : on oublie les monstres de la salle précédente.
      if ((f.events || []).some((e) => e.t === 'room')) {
        for (const key of [...this.disp.keys()]) if (key.startsWith('m')) this.disp.delete(key);
        this.projectiles = []; this.blasts = []; this.floaters = [];
        if (window.Sound) Sound.play('roomEnter');
      }
      // Tournoi : nouveau match (positions repartent de zéro), match gagné (annonce, montée dans l'arbre)
      for (const e of f.events || []) {
        if (e.t === 'tourneyMatch') {
          for (const k of e.slots) this.disp.delete(k);
          this.feed = []; this.projectiles = []; this.blasts = []; this.floaters = [];
          const T = this.queue && this.queue.tourney;
          const names = e.slots.map((k) => this.tourneyName(k)).join('  ⚔  ');
          this.announces.push({ text: Rules.tourneyRoundName(T && T.rounds[e.round] ? T.rounds[e.round].length : 1).toUpperCase(), sub: names, subSize: 26, color: '#ffb84d', life: 2.6, age: 0 });
          if (window.Sound) Sound.play('battleStart');
        } else if (e.t === 'tourneyWin') {
          const name = this.tourneyName(e.to);
          this.announces.push({ text: e.final ? `🏆 ${name.toUpperCase()} !` : `${name.toUpperCase()} GAGNE !`, sub: e.final ? 'Champion du tournoi !' : 'Il monte dans l\'arbre…', subSize: 24, color: '#ffc21a', life: 2.4, age: 0 });
          if (window.Sound && !e.final) Sound.play('reward');
        }
      }
      this.frame = f;
      this.frameAt = performance.now();
      const byKey = new Map(f.fighters.map((x) => [x.key, x]));
      for (const fi of f.fighters) {
        if (!this.disp.has(fi.key)) this.disp.set(fi.key, { x: fi.x, y: fi.y, flash: 0, swing: 0, facing: 1, deathT: 0 });
      }
      for (const e of f.events || []) {
        const to = byKey.get(e.to);
        const from = byKey.get(e.from);
        const dTo = this.disp.get(e.to);
        const dFrom = this.disp.get(e.from);
        if (window.Sound && e.crit) Sound.play('crit');
        else if (window.Sound && (e.t === 'hit' || e.t === 'dodge')) {
          const now = performance.now();
          if (now - this.lastHitSound > 90) { this.lastHitSound = now; Sound.play('hit'); }
        }
        if (window.Sound && e.t === 'kill') {
          const now = performance.now();
          if (now - (this.lastKillSound || 0) > 120) { this.lastKillSound = now; Sound.play('kill'); }
        }
        // Projectiles (archer, mage) : purement visuels, les dégâts sont déjà calculés.
        if ((e.t === 'hit' || e.t === 'dodge') && e.proj && from && to) {
          this.projectiles.push({ x0: from.x + (e.proj === 'whip' ? 30 * (to.x > from.x ? 1 : -1) : 0), y0: from.y - (from.kind === 'cristal_clan' ? 50 : e.proj === 'whip' ? 60 : 12), x1: to.x, y1: to.y - 12, t: 0, dur: e.proj === 'fire' || e.proj === 'shadow' || e.proj === 'ice' ? 0.3 : e.proj === 'whip' ? 0.22 : 0.16, kind: e.proj, color: from.clan && Rules.CLANS.teams[from.clan].color });
          const now = performance.now();
          if (window.Sound && now - this.lastShotSound > 110) { this.lastShotSound = now; Sound.play('shoot', e.proj); }
        }
        if (e.t === 'aoe') {
          // Boule de feu du mage, ou coup de massue du Troll (nuage de poussière).
          this.blasts.push({ x: e.x, y: e.y - 8, r: e.r, life: 0.5, color: e.cleave ? 'dust' : undefined });
          if (e.cleave) this.shake = Math.max(this.shake || 0, 0.2);
          if (window.Sound) Sound.play(e.cleave ? 'slam' : 'blast');
        } else if (e.t === 'heal' && to) {
          this.floaters.push({ x: to.x + 14, y: to.y - 40, text: '+' + e.amount, color: '#5dff8a', life: 0.9, size: 15 });
        } else if (e.t === 'thorns' && to) {
          this.floaters.push({ x: to.x - 14, y: to.y - 50, text: '🌵-' + e.dmg, color: '#d38bff', life: 0.9, size: 15 });
        } else if (e.t === 'meteor') {
          this.blasts.push({ x: e.x, y: e.y, r: e.r * 1.3, life: 0.5 });
          this.spark(e.x, e.y, '#ff6b2a', 40);
          this.shake = 0.35;
          const now = performance.now();
          if (window.Sound && now - (this.lastMeteorSound || 0) > 150) { this.lastMeteorSound = now; Sound.play('meteor'); }
        } else if (e.t === 'streak' && to) {
          const info = Rules.STREAK_INFO[e.kind];
          this.announces.push({ text: info.label, sub: to.name, color: info.color, life: 2.4, age: 0 });
          this.spark(to.x, to.y - 10, info.color, 40);
          if (window.Sound) Sound.play('streak', e.kind);
        } else if (e.t === 'slamWarn') {
          if (window.Sound) Sound.play('slamWarn');
          const boss = this.disp.get('boss');
          if (boss) boss.swing = 1;
        } else if (e.t === 'vomitWarn') {
          const L = Rules.MIMIC.vomit.loot[e.loot];
          const boss = this.disp.get('boss');
          if (boss && L) this.floaters.push({ x: boss.x, y: boss.y - 120, text: `🤮 ${L.icon} ${L.label} !`, color: L.color, life: 1.6, size: 18 });
        } else if (e.t === 'slam' && (e.kind === 'vomit' || e.kind === 'spray')) {
          // Le vomi du Mimic ou le venin de Maexxna jaillit en gerbe le long du cône
          const s = (this.frame && this.frame.slams || []).find((x) => x.kind === e.kind) || {};
          const L = e.kind === 'vomit' ? Rules.MIMIC.vomit.loot[e.loot] : { icon: '🟢', color: '#8fe04a' };
          (this.gushes = this.gushes || []).push({ x: e.x, y: e.y, r: e.r, a: s.a || 0, half: s.half || 0.45, icon: L ? L.icon : '💥', color: L ? L.color : '#fff', life: 0.9, seed: Math.random() * 100, bile: e.kind === 'spray' || e.loot === 'bile' });
          this.shake = Math.max(this.shake || 0, 0.3);
          if (window.Sound) Sound.play(e.kind === 'spray' ? 'voidBlast' : 'slam');
        } else if (e.t === 'slam' && ['wail', 'chain', 'soul', 'claw', 'pop', 'wispboom'].includes(e.kind)) {
          // Attaques d'Ether et de Lilith
          const col = { wail: '#c9d4ff', chain: '#dfe6ff', soul: '#8fffd0', claw: '#ff9ae0', pop: '#ffb8ea', wispboom: '#8fe8ff' }[e.kind];
          if (e.kind === 'chain' && e.tx != null) this.beams.push({ path: [{ x: e.x, y: e.y - 40 }, { x: e.tx, y: e.ty - 20 }], width: 6, color: '#c9d4ff', t: 0, dur: 0.5 });
          else this.blasts.push({ x: e.x, y: e.y, r: e.r, life: 0.5, color: e.kind === 'wail' || e.kind === 'soul' || e.kind === 'wispboom' ? 'void' : 'dust' });
          this.spark(e.x, e.y - 10, col, e.kind === 'wail' ? 40 : 22);
          this.shake = Math.max(this.shake || 0, e.kind === 'wail' ? 0.45 : 0.25);
          if (window.Sound) Sound.play(e.kind === 'wail' ? 'roar' : e.kind === 'claw' || e.kind === 'pop' ? 'slam' : 'voidBlast', e.kind === 'wail');
        } else if (e.t === 'slam' && ['cards', 'lash'].includes(e.kind)) {
          // Éventail de cartes de Lilith, fouet infernal de Daedra : gerbe le long du cône
          const s = (this.frame && this.frame.slams || []).find((x) => x.kind === e.kind) || {};
          (this.gushes = this.gushes || []).push({ x: e.x, y: e.y, r: e.r, a: s.a || 0, half: s.half || 0.5, icon: e.kind === 'cards' ? '🃏' : '🔥', color: e.kind === 'cards' ? '#ff8fd8' : '#ff6a2a', life: 0.9, seed: Math.random() * 100 });
          this.shake = Math.max(this.shake || 0, 0.3);
          if (window.Sound) Sound.play(e.kind === 'cards' ? 'cardDeal' : 'fireBreath');
        } else if (e.t === 'slam' && ['pillar', 'firering', 'ringblast', 'hellfire', 'hellland'].includes(e.kind)) {
          // Feu de Daedra
          if (e.kind === 'pillar' && e.tx != null) {
            for (let k = 0; k <= 10; k++) { const x = e.x + (e.tx - e.x) * k / 10; const y = e.y + (e.ty - e.y) * k / 10; if (x > -40 && y > -40 && x < W + 40 && y < H + 40) this.spark(x, y - 20, '#ff8a3a', 10); }
          } else this.blasts.push({ x: e.x, y: e.y, r: e.r * (e.kind === 'firering' ? 1.1 : 1), life: 0.55 });
          this.spark(e.x, e.y - 10, '#ff6a2a', 30);
          this.shake = Math.max(this.shake || 0, e.kind === 'hellland' || e.kind === 'ringblast' ? 0.7 : 0.4);
          if (window.Sound) Sound.play(e.kind === 'pillar' ? 'fireBreath' : 'meteor');
        } else if (e.t === 'slam' && e.kind === 'lance') {
          const tx = e.tx != null ? e.tx : e.x + 600;
          const ty = e.ty != null ? e.ty : e.y;
          this.beams.push({ path: [{ x: e.x, y: e.y - 20 }, { x: tx, y: ty - 20 }], width: 18, color: '#bff6ff', t: 0, dur: 0.5 });
          for (let k = 0; k <= 6; k++) this.spark(e.x + (tx - e.x) * k / 6, e.y + (ty - e.y) * k / 6 - 10, '#dff8ff', 8);
          this.shake = Math.max(this.shake || 0, 0.4);
          if (window.Sound) Sound.play('ult', 'perforante');
        } else if (e.t === 'licheEscape') {
          const boss = this.disp.get('boss');
          if (boss) this.spark(boss.x, boss.y - 40, '#bff6ff', 20);
        } else if (e.t === 'slam' && (e.kind === 'spike' || e.kind === 'nova' || e.kind === 'frosttrap')) {
          this.blasts.push({ x: e.x, y: e.y, r: e.r, life: 0.6, color: 'ice' });
          this.spark(e.x, e.y, '#bff6ff', e.kind === 'nova' ? 50 : 26);
          if (e.kind === 'spike') (this.spikes = this.spikes || []).push({ x: e.x, y: e.y, r: e.r, life: 1 });
          this.shake = Math.max(this.shake || 0, e.kind === 'nova' ? 0.4 : 0.2);
          if (window.Sound) Sound.play('tech', 'nova_givre');
        } else if (e.t === 'slam' && (e.kind === 'webshot' || e.kind === 'webrain')) {
          this.spark(e.x, e.y, '#f4f2ff', 22);
          this.blasts.push({ x: e.x, y: e.y, r: e.r * 0.8, life: 0.4, color: 'dust' });
        } else if (e.t === 'slam' && (e.kind === 'gift' || e.kind === 'reindeer')) {
          // Père Grokk : cadeau piégé qui explose (confettis), charge de rennes qui traverse l'arène
          if (e.kind === 'gift') {
            this.blasts.push({ x: e.x, y: e.y, r: e.r, life: 0.5 });
            for (const c of ['#ff4d8d', '#ffd34a', '#3ad0ff', '#7cff4f']) this.spark(e.x, e.y, c, 10);
            if (window.Sound) Sound.play('meteor');
          } else {
            this.reindeer = { y: e.y, dir: e.tx > e.x ? 1 : -1, t0: performance.now() };
            this.shake = Math.max(this.shake || 0, 0.5);
            if (window.Sound) Sound.play('slam');
          }
        } else if (e.t === 'slam' && e.kind === 'leap') {
          const boss = this.disp.get('boss');
          if (boss) { boss.x = e.x; boss.y = e.y; }
          this.blasts.push({ x: e.x, y: e.y, r: e.r * 1.2, life: 0.6, color: 'dust' });
          this.spark(e.x, e.y, '#d9a441', 40);
          this.shake = Math.max(this.shake || 0, 0.7);
          if (window.Sound) Sound.play('slam');
        } else if (e.t === 'slam') {
          if (e.kind === 'void') {
            this.blasts.push({ x: e.x, y: e.y, r: e.r, life: 0.5, color: 'void' });
            this.spark(e.x, e.y, '#b06bff', 30);
            if (window.Sound) Sound.play('voidBlast');
          } else if (e.kind === 'cone' || e.kind === 'fireball') {
            if (e.kind === 'fireball') this.blasts.push({ x: e.x, y: e.y, r: e.r * 1.3, life: 0.5 });
            this.spark(e.x, e.y, '#ff6b2a', e.kind === 'cone' ? 20 : 30);
            this.shake = Math.max(this.shake || 0, e.kind === 'cone' ? 0.3 : 0.25);
            if (window.Sound) Sound.play(e.kind === 'cone' ? 'fireBreath' : 'meteor');
          } else {
            this.blasts.push({ x: e.x, y: e.y, r: e.r, life: 0.6, color: 'dust' });
            this.spark(e.x, e.y, '#b89a6a', 50);
            this.spark(e.x, e.y, '#8a8a8a', 20);
            this.shake = Math.max(this.shake || 0, e.kind === 'land' ? 0.8 : 0.5);
            if (window.Sound) Sound.play('slam');
          }
          // Souffle de feu : la gerbe de flammes reste visible un instant
          if (e.kind === 'cone') { const s = (this.frame && this.frame.slams || []).find((x) => x.kind === 'cone'); this.flames = { x: e.x, y: e.y, r: e.r, a: s ? s.a : 0, half: s ? s.half : 0.5, life: 0.6 }; }
        } else if (e.t === 'coins') {
          // Ruée vers l'or : les pièces qui viennent d'apparaître dans le ciel
          const now = performance.now();
          if (!this.coins) this.coins = new Map();
          for (const [id, x, y, v] of e.list) this.coins.set(id, { x, y, v, born: now, seed: id * 1.7 });
        } else if (e.t === 'pick' && to) {
          const c = this.coins && this.coins.get(e.id);
          if (c) {
            this.coins.delete(e.id);
            (this.flyingCoins = this.flyingCoins || []).push({ x: c.x, y: c.y, to: e.to, life: 0.35, v: e.v });
          }
          const now = performance.now();
          if (window.Sound && now - (this.lastCoinSound || 0) > 55) { this.lastCoinSound = now; Sound.play('coin'); }
        } else if (e.t === 'pickChest' && to) {
          this.floaters.push({ x: to.x, y: to.y - 80, text: '🎁 +1 coffre !', color: '#ffd23f', life: 1.6, size: 18 });
          this.spark(to.x, to.y - 20, '#ffd23f', 40);
          if (window.Sound) Sound.play('chestPick');
        } else if (e.t === 'pickItem' && to) {
          const K = Rules.GOLD.items.kinds[e.kind];
          this.floaters.push({ x: to.x, y: to.y - 80, text: `${K.icon} ${K.label}${K.gold ? ` +${K.gold}` : ''} !`, color: '#fff3a0', life: 1.6, size: 17 });
          this.spark(to.x, to.y - 20, '#fff3a0', 30);
          if (window.Sound) Sound.play('itemPick');
        } else if (e.t === 'jackpot') {
          this.announces.push({ text: '💥 JACKPOT ! 💥', sub: 'Pluie de pièces ×3 · chaque pièce vaut 2 golds !', subSize: 26, color: '#ffd23f', life: 3.4, age: 0 });
          this.shake = Math.max(this.shake || 0, 0.6);
          if (window.Sound) Sound.play('jackpot');
        } else if (e.t === 'overtime') {
          this.announces.push({ text: '⚡ MORT SUBITE !', sub: 'Les cristaux subissent 3 fois plus de dégâts !', subSize: 24, color: '#ff4d6d', life: 3, age: 0 });
          this.shake = Math.max(this.shake || 0, 0.5);
          if (window.Sound) Sound.play('roar', false);
        } else if (e.t === 'king' && to) {
          this.floaters.push({ x: to.x, y: to.y - 92, text: '👑 Roi de la colline !', color: '#ffd23f', life: 1.6, size: 15 });
        } else if (e.t === 'hillWarn') {
          this.announces.push({ text: 'LA COLLINE VA BOUGER !', sub: 'Dans 5 secondes : suivez les pointillés !', subSize: 22, color: '#ffd23f', life: 2.2, age: 0 });
        } else if (e.t === 'hillMove') {
          this.spark(e.x, e.y, '#ffd23f', 40);
          if (window.Sound) Sound.play('hillMove');
        } else if (e.t === 'respawn' && to) {
          const dd = this.disp.get(e.to);
          if (dd) { dd.x = e.x; dd.y = e.y; dd.deathT = 0; dd.tombT = 0; }
          this.spark(e.x, e.y - 20, '#9ff6ff', 22);
          this.floaters.push({ x: e.x, y: e.y - 70, text: '↻ De retour !', color: '#9ff6ff', life: 1.2, size: 14 });
        } else if (e.t === 'bossFly') {
          const B = this.bossInfo();
          this.announces.push({ text: `🪽 ${B.short.toUpperCase()} S'ENVOLE !`, sub: 'Les tireurs le visent, le corps à corps chasse les flammèches pour le faire tomber !', subSize: 22, color: '#ff9a1f', life: 3.2, age: 0 });
          if (window.Sound) Sound.play('roar', true);
        } else if (e.t === 'bossAway') {
          const B = this.bossInfo();
          this.announces.push({ text: `🥚 ${B.short.toUpperCase()} PART PONDRE !`, sub: `Détruisez les ${e.eggs} œufs avant qu'ils n'éclosent !`, subSize: 24, color: '#ffc21a', life: 3.4, age: 0 });
          if (window.Sound) Sound.play('roar', false);
        } else if (e.t === 'bossReturn') {
          this.announces.push({ text: e.label, sub: e.sub ? e.sub : e.drop ? 'Elle mord désormais plus vite !' : e.hatched ? `${e.hatched} dragonnet${e.hatched > 1 ? 's' : ''} ${e.hatched > 1 ? 'ont' : 'a'} éclos !` : 'Tous les œufs ont été détruits !', subSize: 24, color: '#ff4d6d', life: 3, age: 0 });
          if (e.drop) { const boss = this.disp.get('boss'); if (boss) { boss.x = e.x; boss.y = e.y; } }
          this.shake = Math.max(this.shake || 0, 0.6);
          if (window.Sound) Sound.play('roar', true);
        } else if (e.t === 'tech' && from) {
          // Technique (compétence signature) : son nom au-dessus du personnage, traînée pour les sauts
          const T = Rules.TECHNIQUES[e.id];
          if (T) this.floaters.push({ x: from.x, y: from.y - 92, text: `${T.icon} ${T.label}`, color: '#9ff6ff', life: 1.3, size: 13 });
          if (e.fx !== undefined) {
            this.beams.push({ path: [{ x: e.fx, y: e.fy }, { x: e.x, y: e.y }], width: 5, color: e.id === 'pas_ombre' ? '#8a4dff' : '#9ff6ff', t: 0, dur: 0.35 });
            const dd = this.disp.get(e.from);
            if (dd) { dd.x = e.x; dd.y = e.y; } // pas de glissade : le saut est instantané
            this.spark(e.x, e.y - 10, '#9ff6ff', 14);
          }
          if (e.r) this.blasts.push({ x: e.x, y: e.y, r: e.r, life: 0.5, color: e.id === 'nova_givre' ? 'ice' : undefined });
          if (e.id === 'fleche_recul' && e.to) { const dd = this.disp.get(e.to); if (dd) { dd.x = e.x; dd.y = e.y; } }
          if (window.Sound) Sound.play('tech', e.id);
        } else if (e.t === 'spriteDown') {
          // la flammèche abattue remonte brûler le dragon
          const boss = this.disp.get('boss');
          if (boss) this.beams.push({ path: [{ x: e.x, y: e.y }, { x: boss.x, y: boss.y - FLY_HEIGHT - 20 }], width: 6, color: '#ff9a1f', t: 0, dur: 0.45 });
          this.spark(e.x, e.y - 10, '#ffb347', 18);
        } else if (e.t === 'hatch') {
          this.spark(e.x, e.y - 10, '#ffc46b', 24);
          this.floaters.push({ x: e.x, y: e.y - 40, text: '🐣', color: '#fff', life: 1.4, size: 24 });
        } else if (e.t === 'shieldUp') {
          this.announces.push({ text: '🛡️ BOUCLIER D\'OMBRE !', sub: `Détruisez les ${e.crystals} cristaux pour le briser !`, subSize: 24, color: '#b06bff', life: 3.2, age: 0 });
          if (window.Sound) Sound.play('shieldUp');
        } else if (e.t === 'shieldDown') {
          this.announces.push({ text: 'LE BOUCLIER SE BRISE !', sub: 'À l\'attaque !', subSize: 26, color: '#ffe066', life: 2.4, age: 0 });
          const boss = this.disp.get('boss');
          if (boss) this.spark(boss.x, boss.y - 40, '#d9b3ff', 60);
          if (window.Sound) Sound.play('shieldDown');
        } else if (e.t === 'copies') {
          this.announces.push({ text: `🪞 ${e.name.length > 12 ? e.name.slice(0, 11) + '…' : e.name} EST COPIÉ !`, sub: `${e.count} copies de niveau 1 le protègent : tant qu'elles sont debout, il encaisse moins !`, subSize: 22, color: '#ffd98a', life: 3.2, age: 0 });
          this.spark(e.x, e.y - 30, '#ffd98a', 50);
          this.shake = Math.max(this.shake || 0, 0.4);
          if (window.Sound) Sound.play('shieldUp');
        } else if (e.t === 'freeze' && to) {
          this.floaters.push({ x: to.x, y: to.y - 80, text: '🧊 Gelé !', color: '#bff6ff', life: 1.6, size: 17 });
          this.spark(to.x, to.y - 20, '#dff8ff', 30);
          const boss = this.disp.get('boss');
          if (boss) this.beams.push({ path: [{ x: boss.x, y: boss.y - 90 }, { x: to.x, y: to.y - 20 }], width: 5, color: '#9fe6ff', t: 0, dur: 0.45 });
          if (window.Sound) Sound.play('ult', 'blizzard');
        } else if (e.t === 'raise') {
          this.announces.push({ text: '💀 LES MORTS SE RELÈVENT !', sub: `${e.count} héros tombé${e.count > 1 ? 's combattent' : ' combat'} pour la Liche… Tuez-la et ils s'effondreront !`, subSize: 22, color: '#9fe6ff', life: 3.4, age: 0 });
          for (const key of e.list || []) { const m = byKey.get(key); if (m) { this.pillars.push({ x: m.x, y: m.y, t: 0, color: '#9fe6ff', holy: false }); this.spark(m.x, m.y - 20, '#9fe6ff', 24); } }
          this.shake = Math.max(this.shake || 0, 0.5);
          if (window.Sound) Sound.play('roar', true);
        } else if (e.t === 'spiders') {
          this.floaters.push({ x: W / 2, y: 150, text: `🕷️ ${e.count} araignées surgissent !`, color: '#ff8fa3', life: 1.6, size: 18 });
        } else if (e.t === 'cocoon' && to) {
          this.floaters.push({ x: to.x, y: to.y - 80, text: '🕸️ Cocon !', color: '#f0eaff', life: 1.6, size: 16 });
          this.spark(to.x, to.y - 20, '#ffffff', 26);
        } else if (e.t === 'freed' && to) {
          this.floaters.push({ x: to.x, y: to.y - 80, text: '✨ Libéré !', color: '#fff3a0', life: 1.4, size: 15 });
          this.spark(to.x, to.y - 20, '#f4f2ff', 30);
        } else if (e.t === 'bossCeiling') {
          this.announces.push({ text: '🕸️ MAEXXNA REMONTE AU PLAFOND !', sub: 'Une nuée d\'araignées arrive, la toile et le venin pleuvent !', subSize: 22, color: '#ff8fa3', life: 3.2, age: 0 });
          if (window.Sound) Sound.play('roar', false);
        } else if (e.t === 'rushBoss') {
          // Boss Rush : le boss suivant entre en scène (on oublie l'animation de mort du précédent)
          const nb = byKey.get('boss');
          if (nb) this.disp.set('boss', { x: nb.x, y: nb.y, flash: 0, swing: 0, facing: -1, deathT: 0 });
          this.bossDeath = null;
          this.loot = [];
          this.bossHpShown = null;
          this.rushIntro = { round: e.round, boss: e.boss, t: 0 };
          if (window.Sound) Sound.play('roar', true);
        } else if (e.t === 'clones') {
          this.announces.push({ text: '🪞 IL SE DÉDOUBLE !', sub: 'Trouvez le vrai Magicien parmi ses illusions !', subSize: 24, color: '#b06bff', life: 3, age: 0 });
        } else if (e.t === 'hands') {
          this.floaters.push({ x: W / 2, y: 150, text: `✋ ${e.count > 1 ? `${e.count} mains spectrales jaillissent` : 'Une main spectrale jaillit'} du sol !`, color: '#c9d4ff', life: 1.6, size: 18 });
          if (window.Sound) Sound.play('curse');
        } else if (e.t === 'handDown') {
          this.spark(e.x, e.y - 20, '#dfe6ff', 20);
          this.floaters.push({ x: e.x, y: e.y - 60, text: '−1,2 s', color: '#c9d4ff', life: 1, size: 13 });
        } else if (e.t === 'counter' && from) {
          this.floaters.push({ x: from.x, y: from.y - 120, text: '👻 Riposte !', color: '#c9d4ff', life: 1, size: 14 });
        } else if (e.t === 'shuffleWarn') {
          this.announces.push({ text: '🎩 BONNETEAU !', sub: 'Lilith va échanger vos places…', subSize: 22, color: '#ff8fd8', life: Math.max(1.4, e.duration), age: 0 });
          if (window.Sound) Sound.play('cupShuffle');
        } else if (e.t === 'shuffle') {
          this.shake = Math.max(this.shake || 0, 0.4);
          if (window.Sound) Sound.play('blink');
        } else if (e.t === 'illusionPop') {
          this.spark(e.x, e.y - 30, '#ff9ae0', 26);
          this.floaters.push({ x: e.x, y: e.y - 80, text: '💨 Illusion !', color: '#ffb8ea', life: 1.2, size: 14 });
        } else if (e.t === 'kittens') {
          this.spark(e.x, e.y - 30, '#ffe680', 14);
        } else if (e.t === 'demons') {
          this.floaters.push({ x: W / 2, y: 150, text: `😈 ${e.count} démon${e.count > 1 ? 's' : ''} de feu surgi${e.count > 1 ? 'ssent' : 't'} !`, color: '#ff8a6a', life: 1.6, size: 18 });
        } else if (e.t === 'blink') {
          const dd = this.disp.get(e.to);
          const col = e.shuffle ? '#ff9ae0' : '#b06bff';
          this.spark(e.fx, e.fy - 40, col, 26);
          this.spark(e.x, e.y - 40, e.shuffle ? '#ffd6f3' : '#e3c4ff', 26);
          if (e.shuffle) this.beams.push({ path: [{ x: e.fx, y: e.fy - 20 }, { x: e.x, y: e.y - 20 }], width: 3, color: '#ff9ae0', t: 0, dur: 0.4 });
          if (dd) { dd.x = e.x; dd.y = e.y; }
          if (window.Sound) Sound.play('blink');
        } else if (e.t === 'curse' && to) {
          this.floaters.push({ x: to.x, y: to.y - 80, text: '☠️ Maudit !', color: '#c88bff', life: 1.6, size: 15 });
          if (window.Sound) Sound.play('curse');
        } else if (e.t === 'purify' && to) {
          this.floaters.push({ x: to.x, y: to.y - 80, text: '✨ Purifié !', color: '#ffe8a0', life: 1.6, size: 15 });
          this.spark(to.x, to.y - 20, '#fff2a8', 22);
          if (from) this.beams.push({ path: [{ x: from.x, y: from.y - 10 }, { x: to.x, y: to.y - 10 }], width: 5, color: '#ffe8a0', t: 0, dur: 0.5 });
        } else if (e.t === 'vanish') {
          const dd = this.disp.get(e.to);
          if (dd) this.spark(dd.x, dd.y - 20, '#b06bff', 24);
        } else if (e.t === 'taunt') {
          // Réplique de GROKK.EXE : bulle au-dessus de lui, tapée lettre à lettre
          this.taunt = { text: e.text, age: 0, life: 5.5 };
          if (window.Sound) Sound.play('glitch');
        } else if (e.t === 'bossPhase') {
          this.announces.push({ text: e.label, sub: e.sub || 'Il frappe plus fort et plus vite !', subSize: e.sub ? 22 : 26, color: e.phase > 1 ? '#ff4d6d' : '#ff9a1f', life: 2.8, age: 0 });
          this.shake = Math.max(this.shake || 0, 0.6);
          if (window.Sound) Sound.play('roar', e.phase > 1);
        } else if (e.t === 'bossEnrage') {
          this.announces.push({ text: '🔥 RAGE FINALE !', sub: `${this.bossInfo().short} frappe 3 fois plus fort !`, subSize: 26, color: '#ff2a2a', life: 3, age: 0 });
          this.shake = Math.max(this.shake || 0, 0.8);
          if (window.Sound) Sound.play('roar', true);
        } else if (e.t === 'bossDown') {
          this.bossDeath = { x: e.x, y: e.y, t: 0, exploded: false };
          this.announces = [];
        } else if (e.t === 'roomClear') {
          const reward = Rules.dungeonReward(e.room + 1);
          const next = (e.room + 1) % 5 === 0 && reward ? `Prochaine salle : palier de récompense !` : 'En route vers la salle suivante…';
          if (f.solo) {
            const relic = e.room % Rules.EXPEDITION.relicEvery === 0;
            this.announces.push({ text: `PROFONDEUR ${e.room} NETTOYÉE !`, sub: relic ? '🔮 Une relique apparaît…' : 'On descend encore…', subSize: 24, color: '#b98cff', life: 1.6, age: 0 });
          } else this.announces.push({ text: `SALLE ${e.room} TERMINÉE !`, sub: next, subSize: 24, color: '#3ddc5a', life: 2.4, age: 0 });
          if (window.Sound) Sound.play('roomClear');
        } else if (e.t === 'relic' && Rules.RELICS[e.id]) {
          const R = Rules.RELICS[e.id];
          this.announces.push({ text: `${R.icon} ${R.label.toUpperCase()}`, sub: R.desc, subSize: 24, color: '#ffd98a', life: 2, age: 0 });
          if (window.Sound) Sound.play('reroll');
        } else if (e.t === 'ult' && from) {
          this.onUlt(e, from, byKey);
        } else if (e.t === 'potion' && to) {
          const c = Rules.CONSUMABLES[e.id];
          this.floaters.push({ x: to.x, y: to.y - 88, text: `${c.icon} ${c.label} !`, color: c.color, life: 1.8, size: 16 });
          this.spark(to.x, to.y - 20, c.color, 18);
          if (e.fx !== undefined) {
            this.spark(e.fx, e.fy - 10, '#d38bff', 26);
            const dd = this.disp.get(e.to);
            if (dd) { dd.x = to.x; dd.y = to.y; } // pas de glissade : téléportation
          }
          if (window.Sound) Sound.play('potion', e.id);
        } else if (e.t === 'zoneHit') {
          if (e.kind === 'meteor') {
            this.blasts.push({ x: e.x, y: e.y, r: e.r * 1.4, life: 0.5 });
            this.spark(e.x, e.y, '#ff6b2a', 36);
            this.shake = Math.max(this.shake || 0, 0.4);
            if (window.Sound) Sound.play('meteor');
          } else if (e.kind === 'arrow') {
            this.spark(e.x, e.y, '#e8d7b0', 4);
            const now = performance.now();
            if (window.Sound && now - (this.lastArrowSound || 0) > 90) { this.lastArrowSound = now; Sound.play('hit'); }
          }
        } else if (e.t === 'poll') {
          if (window.Sound) Sound.play('pollOpen');
        } else if (e.t === 'pollEnd') {
          const b = e.info || Rules.DUNGEON_BOONS[e.id];
          this.announces = [];
          this.announces.push({ text: `${b.icon} ${b.label.toUpperCase()} !`, sub: `Le chat a choisi : ${b.desc}`, subSize: 22, color: b.color, life: 3.6, age: 0 });
          if (window.Sound) Sound.play('pollEnd');
        } else if (e.t === 'revive' && to) {
          const dd = this.disp.get(e.to);
          if (dd) { dd.deathT = 0; dd.x = to.x; dd.y = to.y; }
          this.floaters.push({ x: to.x, y: to.y - 88, text: '👼 De retour !', color: '#fff2a8', life: 2.4, size: 18 });
          this.spark(to.x, to.y - 20, '#fff2a8', 30);
        } else if (e.t === 'enrage') {
          this.announces.push({ text: 'LES MONSTRES S\'ÉNERVENT !', sub: 'Ils frappent de plus en plus fort…', subSize: 24, color: '#ff4d6d', life: 2.6, age: 0 });
        }
        if (e.t === 'hit' && to && e.splash) {
          dTo.flash = 1;
          this.floaters.push({ x: to.x + (Math.random() * 16 - 8), y: to.y - 60, text: '-' + e.dmg, color: '#ff9a4a', life: 0.9, size: 16 });
        } else if (e.t === 'hit' && to) {
          dTo.flash = 1;
          if (dFrom) dFrom.swing = 1;
          if (e.crit) {
            this.floaters.push({ x: to.x + (Math.random() * 16 - 8), y: to.y - 70, text: 'CRIT -' + e.dmg + ' !', color: '#ff5a3c', life: 1.3, size: 30 });
            this.spark(to.x, to.y - 10, '#ff7a3c', 22);
          } else {
            this.floaters.push({ x: to.x + (Math.random() * 16 - 8), y: to.y - 66, text: '-' + e.dmg, color: '#ffdf5e', life: 1, size: 22 });
            this.spark(to.x, to.y - 10, '#ffcf6a', 6);
          }
        } else if (e.t === 'dodge' && to) {
          if (dFrom) dFrom.swing = 1;
          this.floaters.push({ x: to.x, y: to.y - 44, text: 'ESQUIVE', color: '#7fd8ff', life: 1, size: 16 });
        } else if (e.t === 'kill' && to) {
          this.spark(to.x, to.y - 10, '#ff4d6d', 26);
          if (to.clone) this.spark(to.x, to.y - 40, '#b06bff', 30);
          else if (!isBossKind(to) && to.kind !== 'oeuf' && to.kind !== 'cristal') this.floaters.push({ x: to.x, y: to.y - 50, text: '💀', color: '#fff', life: 1.4, size: 28 });
          // En coopération, le fil n'affiche que les aventuriers tombés et les chefs vaincus.
          let text = null;
          const ci = (x) => (x && x.clan ? Rules.CLANS.teams[x.clan].icon + ' ' : '');
          if (to.kind === 'cristal_clan') text = `💥 ${to.name} est détruit !`;
          else if (f.mode === 'br' || f.mode === 'koth' || f.mode === 'clans' || !f.mode) text = from ? `${ci(from)}${from.name}  ⚔  ${ci(to)}${to.name}` : `☠ ${to.name} (zone)`;
          else if (to.kind === 'player') text = `☠ ${to.name} est tombé(e)`;
          else if (to.elite && from) text = `👑 ${from.name} a vaincu ${to.name}`;
          if (text) {
            this.feed.unshift({ text, life: 7 });
            this.feed = this.feed.slice(0, 7);
          }
        } else if (e.t === 'win' && to) {
          this.spark(to.x, to.y - 10, '#ffb000', 80);
        }
      }
      // Combattants disparus (monstres des salles passées, créatures du boss) : on oublie leur affichage
      if (this.disp.size > f.fighters.length + 40) for (const key of [...this.disp.keys()]) if (!byKey.has(key) && key !== 'boss') this.disp.delete(key);
      this.trimFx(document.hidden);
    }

    spark(x, y, color, n) {
      n = Math.min(n, FX_MAX.sparks - this.sparks.length); // (plafond : au-delà, les étincelles ne se voient plus)
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 40 + Math.random() * 160;
        this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.6 + Math.random() * 0.5, color });
      }
    }

    loop(t) {
      requestAnimationFrame((tt) => this.loop(tt));
      const gap = t - this.last;
      const dt = Math.min(0.05, gap / 1000);
      this.last = t;
      // Vue cachée (onglet du Solo ou de l'Entraînement fermé, page en arrière-plan) : on ne dessine rien
      if (document.hidden || !this.canvas.getClientRects().length) { this.trimFx(true); return; }
      // Qualité adaptative : si les images mettent plus de 25 ms (moins de 40 par seconde), on coupe les halos
      if (gap > 0 && gap < 250) this.frameMs += (gap - this.frameMs) * 0.05;
      if (!this.slow && this.frameMs > 25) this.slow = true;
      else if (this.slow && this.frameMs < 17) this.slow = false;
      this.draw(dt, t);
    }

    // Effets passagers plafonnés (et vidés quand la vue est cachée) : une rafale de coups ou un onglet en
    // arrière-plan qui reçoit les images sans les dessiner ne doit jamais les faire grossir sans fin.
    trimFx(hidden = false) {
      for (const key of Object.keys(FX_MAX)) {
        const list = this[key];
        if (!Array.isArray(list)) continue;
        if (hidden) { if (list.length) this[key] = []; continue; }
        if (list.length > FX_MAX[key]) this[key] = list.slice(list.length - FX_MAX[key]);
      }
    }

    draw(dt, t) {
      const ctx = this.ctx;
      // Image nette à toute taille (OBS en 1080p, plein écran, écran haute densité) : même repère W × H, plus de pixels
      const k = canvasScale(this.canvas, W, H, 2);
      if (k !== this.bgScale) { this.bgScale = k; this.bg = this.makeBackground(); this.dungeonBgs = []; this.themeBg = null; }
      ctx.setTransform(k, 0, 0, k, 0, 0);
      // Tremblement de l'écran (impact de météore)
      this.shake = Math.max(0, (this.shake || 0) - dt);
      ctx.save();
      if (this.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * this.shake, (Math.random() - 0.5) * 14 * this.shake);
      const phase = (this.queue && this.queue.phase) || 'idle';
      this.pollHit = null; // (zones cliquables du sondage, refaites par drawPoll)
      const dungeon = phase !== 'idle' && this.queue && this.queue.mode === 'dungeon';
      const theme = dungeon && this.frame && this.frame.dungeon ? Rules.dungeonTheme(this.frame.dungeon.room) : 0;
      // Décor du boss ou du mode (forêt de Grokk, colisée du Tournoi…), sinon le pré
      this.themeKey = phase === 'idle' || dungeon ? null : this.arenaThemeKey(phase);
      ctx.drawImage(dungeon ? this.dungeonBackground(theme) : this.themeKey ? this.themeBackground(this.themeKey) : this.bg, 0, 0, W, H);
      if (dungeon) this.drawTorches(t, theme);
      if (this.themeKey) ArenaThemes.under(this.themeKey, ctx, t);
      if (phase !== 'idle' && this.queue && this.queue.mode === 'gold') this.drawGoldSky(t);

      if (phase === 'ended' && this.queue.result && this.queue.result.mode === 'tourney') {
        this.drawResult(t); // (l'arbre occupe tout l'écran)
      } else if ((phase === 'battle' || phase === 'ended') && this.frame && this.frame.mode === 'partytour' && this.frame.ptour && !this.frame.party && window.PartyTour) {
        // Tournoi Looteur-Party : présentation / entracte, puis la cérémonie des boss et les résultats
        if (this.frame.ptour.ceremony && this.ptCer) this.ptCer.draw(ctx, this.frame, { t, result: this.queue.result });
        else PartyTour.board(ctx, this.frame, t);
      } else if ((phase === 'battle' || phase === 'ended') && this.frame && this.frame.party && this.partyR) {
        // Looteur-Party : le mini-jeu (vue d'ensemble), puis le classement
        this.partyR.draw(ctx, this.frame, { t, dt });
        if (phase === 'battle') PartyDraw.hud(ctx, this.frame, {});
        else this.drawPartyResult(t, this.queue.result);
      } else if (phase === 'battle' || (phase === 'ended' && this.frame && this.frame.fighters.length)) {
        this.drawBattle(dt, t);
        if (phase === 'ended') this.drawResult(t);
      } else if (phase === 'queue' || phase === 'ready') {
        this.drawQueue(t, phase);
      } else {
        this.drawIdle(t);
      }
      ctx.restore();
    }

    // Grand titre néon centré ; la taille est réduite si le texte dépasse maxW.
    title(text, y, size, color = '#fff', glow = '#b83cff', maxW = W - 80) {
      const ctx = this.ctx;
      ctx.save();
      const font = (px) => `900 ${px}px Orbitron, "Segoe UI", system-ui, sans-serif`;
      ctx.font = font(size);
      const width = ctx.measureText(text).width;
      if (width > maxW) {
        size = Math.floor(size * maxW / width);
        ctx.font = font(size);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = glow;
      ctx.shadowBlur = 24;
      ctx.lineWidth = Math.max(3, size / 10);
      ctx.strokeStyle = 'rgba(0,0,0,.8)';
      ctx.strokeText(text, W / 2, y);
      ctx.fillStyle = color;
      ctx.fillText(text, W / 2, y);
      ctx.restore();
    }

    drawIdle(t) {
      if (!this.drawLogo(W / 2, H / 2, 260, 1, 30 + Math.sin(t / 600) * 14)) this.title('ZER0LOOT', H / 2, 110, '#fff');
      this.ctx.globalAlpha = Math.random() < 0.015 ? 0.5 : 1; // petit grésillement de néon
      const training = this.queue && this.queue.training;
      const solo = this.queue && this.queue.soloView;
      this.title(solo ? 'MODE SOLO' : training ? 'ENTRAÎNEMENT' : 'MINILOOTEUR', H / 2 + 185, 46, '#fff', '#ff3fd8');
      this.ctx.globalAlpha = 0.6 + Math.sin(t / 500) * 0.3;
      this.title(solo ? 'Choisis une aventure et lance-toi !' : training ? 'Choisis un adversaire et lance le duel' : 'En attente du prochain combat…', H / 2 + 245, 24, '#cfc6ff', '#29e7ff');
      this.ctx.globalAlpha = 1;
    }

    drawQueue(t, phase) {
      const q = this.queue;
      const n = q.participants.length;
      const mode = Rules.GAME_MODES[q.mode] || Rules.GAME_MODES.br;
      if (phase === 'queue') {
        const pulse = 1 + Math.sin(t / 250) * 0.04;
        this.ctx.save();
        this.ctx.translate(W / 2, 70);
        this.ctx.scale(pulse, pulse);
        this.ctx.translate(-W / 2, -70);
        this.title(q.mode === 'clans' ? 'TAPEZ !rouge OU !bleu' : 'TAPEZ !join DANS LE CHAT', 70, 56, '#fff', '#b83cff', W - 360);
        this.ctx.restore();
        const left = q.queueEndsAt ? q.queueEndsAt - Date.now() : 0;
        this.title(formatCountdown(left), 188, 50, left < 10000 ? '#ff4d6d' : '#ffc21a', left < 10000 ? '#ff4d6d' : '#ff9a00');
      } else {
        this.title('FILE FERMÉE', 70, 56, '#fff', '#b83cff', W - 360);
        this.title(q.mode === 'tourney' ? 'Le tournoi va commencer !' : q.mode === 'br' || q.mode === 'koth' ? 'La bataille va commencer !' : 'L\'aventure va commencer !', 188, 30, '#ffc21a', '#ff9a00');
      }
      // Mode de jeu choisi par le streamer
      const QB = q.mode === 'boss' && Rules.bossInfo(q.boss);
      const QP = q.mode === 'party' && Rules.PARTY.games[q.party];
      if (QB) this.title(`${QB.icon} COMBAT DE BOSS : ${QB.name.toUpperCase()}`, 128, 30, QB.color, QB.color, W - 360);
      else if (QP) this.title(`🎉 LOOTEUR-PARTY : ${QP.icon} ${QP.label.toUpperCase()}`, 128, 30, QP.color, '#ff7ad9', W - 360);
      else this.title(`${mode.icon} MODE : ${mode.label.toUpperCase()}`, 128, 30, mode.color, mode.color, W - 360);
      this.drawLogo(100, 80, 110);
      const pot = q.bets && q.bets.pool ? `   ·   💰 ${q.bets.pool} golds pariés sur le site` : '';
      const who = q.mode === 'dungeon' ? 'aventurier' : 'combattant';
      if (q.mode === 'clans') {
        const cnt = (c) => q.participants.filter((p) => p.clan === c).length;
        this.title(`🔴 ${cnt('rouge')} Rouges   ⚔   ${cnt('bleu')} Bleus 🔵${pot}`, 240, 24, '#cfc6ff');
      } else if (q.mode === 'tourney') {
        this.title(`${n} / ${Rules.TOURNEY.maxPlayers} combattants${n >= Rules.TOURNEY.maxPlayers ? ' (complet)' : ''}${pot}`, 240, 24, '#cfc6ff');
      } else this.title(`${n} ${who}${n > 1 ? 's' : ''}${pot}`, 240, 24, '#cfc6ff');

      // Combat de Boss : vote de la difficulté (cartes cliquables) au-dessus des inscrits
      const gridTop = q.diffVote ? this.drawDiffVote(q, t) : 310;
      // Grille des inscrits
      const cols = n > 40 ? 12 : 10;
      const cellW = W / (cols + 1);
      const scale = n > 40 ? 0.9 : 1.2;
      const cellH = 70 * scale;
      const maxRows = Math.max(1, Math.floor((H - gridTop + 20) / cellH));
      const shown = q.participants.slice(-cols * maxRows);
      shown.forEach((p, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = cellW * (col + 1);
        const y = gridTop + row * cellH;
        drawFighter(this.ctx, x, y, p, { scale, bob: Math.sin(t / 300 + i) * 2 });
        this.label((p.clan ? Rules.CLANS.teams[p.clan].icon + ' ' : '') + classIcon(p.cls) + p.name, x, y + 32 * scale, 13, p.clan ? shade(Rules.CLANS.teams[p.clan].color, 0.45) : '#fff');
        if (p.title) this.label(p.title, x, y + 32 * scale + 14, 11, '#ffcf5a');
      });
    }

    /*
     * Vote de la difficulté du Combat de Boss pendant la file : 6 cartes (icône, nom, récompense, voix), la difficulté
     * en tête entourée d'or, la sienne en blanc ; cliquables pour un joueur connecté. Renvoie le haut de la grille des inscrits.
     */
    drawDiffVote(q, t) {
      const ctx = this.ctx;
      const dv = q.diffVote;
      const y0 = 262;
      if (dv.fixed) {
        const D = Rules.BOSS_RAID_DIFF[dv.fixed];
        this.title(`${D.icon} DIFFICULTÉ ${D.label.toUpperCase()} · récompense ×${String(D.reward).replace('.', ',')}`, y0 + 14, 22, '#ffd98a', '#ff9a00');
        return 330;
      }
      this.label(this.voteEnabled ? '🗳️ Votez la difficulté : clique sur une carte, ou tape la commande dans le chat Twitch' : '🗳️ Votez la difficulté dans le chat Twitch : plus c\'est dur, plus ça rapporte !', W / 2, y0, 16, '#fff');
      const ids = Rules.BOSS_RAID_ORDER;
      const cw = 182;
      const ch = 84;
      const gap = 12;
      const x0 = W / 2 - (ids.length * cw + (ids.length - 1) * gap) / 2;
      const top = y0 + 16;
      const key = `diff:${q.boss}:${q.queueEndsAt || 'ready'}`;
      this.pollHit = { key, kind: 'diff', rects: [] };
      const mine = this.myVote && this.myVote.key === key ? this.myVote.id : null;
      const counts = Object.fromEntries(dv.options.map((o) => [o.id, o.votes]));
      ids.forEach((id, i) => {
        const D = Rules.BOSS_RAID_DIFF[id];
        const x = x0 + i * (cw + gap);
        const lead = dv.total > 0 && dv.leading === id;
        const hover = this.voteEnabled && this.pollHover === id;
        this.pollHit.rects.push({ x, y: top, w: cw, h: ch, id });
        ctx.save();
        this.rr(x, top, cw, ch, 12);
        ctx.fillStyle = hover ? 'rgba(40, 28, 90, .95)' : 'rgba(14, 10, 38, .9)';
        ctx.fill();
        const col = i < 3 ? '#ffc21a' : i < 5 ? '#ff7ad9' : '#ff4d6d';
        ctx.strokeStyle = id === mine ? '#ffffff' : lead ? '#ffd23f' : 'rgba(170,150,255,.45)';
        ctx.lineWidth = id === mine ? 4 : lead ? 3.5 : 1.5;
        if (lead) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 14 + Math.sin(t / 200) * 6; }
        ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = col;
        ctx.fillText(`${D.icon} ${D.label}`, x + cw / 2, top + 20);
        ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#cfc6ff';
        ctx.fillText(`récompense ×${String(D.reward).replace('.', ',')} · ${D.cmd}`, x + cw / 2, top + 42);
        ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(`${counts[id] || 0} voix${id === mine ? ' · ✓ toi' : ''}`, x + cw / 2, top + 65);
        ctx.restore();
      });
      if (this.voteNotice && this.voteNotice.until > performance.now()) this.label(this.voteNotice.text, W / 2, top + ch + 14, 15, this.voteNotice.color || '#ffd98a');
      return top + ch + 52;
    }

    // Texte contouré centré. Chaque texte (pseudo, titre, dégâts…) est dessiné une fois dans une petite image
    // gardée en cache (les textes sont ce qui coûte le plus cher à dessiner), puis recopié à chaque image.
    label(text, x, y, size, color) {
      const ctx = this.ctx;
      const font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
      const k = this.bgScale || 1;
      const id = `${size}|${color}|${k}|${text}`;
      let c = this.labelCache.get(id);
      if (c) { this.labelCache.delete(id); this.labelCache.set(id, c); } // (le plus récent à la fin)
      else {
        ctx.font = font;
        const w = Math.ceil(ctx.measureText(text).width) + 8;
        const h = Math.ceil(size * 1.5) + 6;
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
        const g = cv.getContext('2d');
        g.scale(k, k);
        g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.85)';
        g.strokeText(text, w / 2, h / 2);
        g.fillStyle = color;
        g.fillText(text, w / 2, h / 2);
        c = { cv, w, h };
        this.labelCache.set(id, c);
        if (this.labelCache.size > 300) this.labelCache.delete(this.labelCache.keys().next().value);
      }
      ctx.drawImage(c.cv, x - c.w / 2, y - c.h / 2, c.w, c.h);
      // (même état du contexte qu'avant, pour le code qui écrit à la suite)
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,.85)';
      ctx.fillStyle = color;
    }

    drawBattle(dt, t) {
      const ctx = this.ctx;
      const f = this.frame;
      if (!f) return;

      // Zone qui rétrécit
      if (f.storm && f.storm.active) {
        ctx.save();
        ctx.fillStyle = 'rgba(120, 40, 200, 0.28)';
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.arc(f.storm.x, f.storm.y, f.storm.r, 0, Math.PI * 2, true);
        ctx.fill('evenodd');
        ctx.strokeStyle = `rgba(200, 120, 255, ${0.6 + Math.sin(t / 150) * 0.3})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(f.storm.x, f.storm.y, f.storm.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const k = Math.min(1, dt * 14);
      const byKey = new Map(f.fighters.map((x) => [x.key, x]));
      const order = [...f.fighters].sort((a, b) => a.y - b.y);
      const labels = [];

      // Météores : zone d'impact au sol qui se remplit
      for (const m of f.meteors || []) {
        ctx.save();
        ctx.strokeStyle = `rgba(255,80,30,${0.5 + Math.sin(t / 60) * 0.3})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(255,60,20,${0.12 + m.p * 0.25})`;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r * m.p, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      this.drawFireWalls(f, t);
      // Attaques spéciales des boss : zone d'impact au sol qui se remplit (cercle, ou cône pour le souffle du Dragon)
      for (const s of f.slams || []) {
        const blink = 0.55 + Math.sin(t / 60) * 0.3;
        const loot = s.kind === 'vomit' && Rules.MIMIC.vomit.loot[s.loot];
        const rgb = loot ? hexRgb(loot.color) : SLAM_RGB[s.kind] || '255,60,40';
        if (s.kind === 'leap' && s.p < 0.15) continue; // le bond s'annonce un peu après l'élan
        ctx.save();
        ctx.strokeStyle = `rgba(${rgb},${blink})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        if (s.band) {
          // Cercle infernal : anneau de feu annoncé autour du héros
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(s.x, s.y + 10, s.r + s.band / 2, (s.r + s.band / 2) * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(s.x, s.y + 10, s.r - s.band / 2, (s.r - s.band / 2) * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = `rgba(${rgb},${0.15 + s.p * 0.45})`;
          ctx.lineWidth = s.band * s.p;
          ctx.beginPath(); ctx.ellipse(s.x, s.y + 10, s.r, s.r * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
        } else if (s.tx != null && s.w) {
          // Couloir annoncé au sol (lance de givre, chaînes d'Ether, colonnes de feu de Daedra), qui se remplit
          const ang = Math.atan2(s.ty - s.y, s.tx - s.x);
          const len = Math.hypot(s.tx - s.x, s.ty - s.y);
          ctx.translate(s.x, s.y + 10);
          ctx.rotate(ang);
          ctx.strokeRect(0, -s.w / 2, len, s.w);
          ctx.setLineDash([]);
          ctx.fillStyle = `rgba(${rgb},${0.1 + s.p * 0.3})`;
          ctx.fillRect(0, -s.w / 2, len * s.p, s.w);
        } else if (CONE_KINDS.includes(s.kind)) {
          ctx.translate(s.x, s.y + 10);
          ctx.scale(1, 0.75);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, s.r, s.a - s.half, s.a + s.half); ctx.closePath(); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = s.kind === 'cone' ? `rgba(255,90,20,${0.1 + s.p * 0.35})` : `rgba(${rgb},${0.1 + s.p * 0.3})`;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, s.r * s.p, s.a - s.half, s.a + s.half); ctx.closePath(); ctx.fill();
        } else {
          ctx.beginPath(); ctx.ellipse(s.x, s.y + 10, s.r, s.r * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = s.kind === 'void' ? `rgba(110,30,200,${0.15 + s.p * 0.35})` : SLAM_RGB[s.kind] ? `rgba(${rgb},${0.1 + s.p * 0.3})` : `rgba(255,70,30,${0.1 + s.p * 0.3})`;
          ctx.beginPath(); ctx.ellipse(s.x, s.y + 10, s.r * s.p, s.r * 0.75 * s.p, 0, 0, Math.PI * 2); ctx.fill();
          if (s.kind === 'gift') drawGiftBox(ctx, s.x, s.y + 10 - (1 - s.p) * 260, 1 + s.p * 0.2, t);
        }
        ctx.restore();
      }
      // Souffle de feu qui vient de partir
      if (this.flames) {
        const fl = this.flames;
        fl.life -= dt;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(fl.x, fl.y + 10);
        ctx.scale(1, 0.75);
        const g = ctx.createRadialGradient(0, 0, 10, 0, 0, fl.r);
        g.addColorStop(0, `rgba(255,240,170,${fl.life})`);
        g.addColorStop(0.5, `rgba(255,120,30,${fl.life})`);
        g.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, fl.r, fl.a - fl.half, fl.a + fl.half); ctx.closePath(); ctx.fill();
        ctx.restore();
        if (fl.life <= 0) this.flames = null;
      }
      // Vomi du Mimic / venin de Maexxna : objets et gouttes projetés le long du cône
      for (const gu of this.gushes || []) {
        gu.life -= dt;
        const k = 1 - gu.life / 0.9;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, gu.life * 2));
        ctx.font = '22px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        for (let i = 0; i < 14; i++) {
          const ang = gu.a + (((i * 37 + gu.seed) % 100) / 100 - 0.5) * 2 * gu.half;
          const dist = gu.r * Math.min(1, k * (0.6 + ((i * 53 + gu.seed) % 40) / 100));
          const px = gu.x + Math.cos(ang) * dist;
          const py = gu.y + 10 + Math.sin(ang) * dist * 0.75 - Math.sin(Math.min(1, k * 1.4) * Math.PI) * 30;
          if (gu.bile) {
            ctx.fillStyle = gu.color;
            ctx.beginPath(); ctx.arc(px, py, 5 + (i % 3) * 2, 0, Math.PI * 2); ctx.fill();
          } else ctx.fillText(gu.icon, px, py);
        }
        ctx.restore();
      }
      this.gushes = (this.gushes || []).filter((g) => g.life > 0);
      // Pics de glace de la Liche qui jaillissent du sol
      for (const sp of this.spikes || []) {
        sp.life -= dt;
        const up = Math.min(1, (1 - sp.life) * 6);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, sp.life * 2));
        for (let i = 0; i < 7; i++) {
          const ang = i * 0.9 + sp.x;
          const px = sp.x + Math.cos(ang) * sp.r * 0.55 * ((i % 3) / 2);
          const py = sp.y + 12 + Math.sin(ang) * sp.r * 0.35 * ((i % 3) / 2);
          const h = (26 + (i % 3) * 14) * up;
          const g = ctx.createLinearGradient(px, py - h, px, py);
          g.addColorStop(0, '#f2fdff');
          g.addColorStop(1, '#5fb8e8');
          ctx.fillStyle = g;
          ctx.strokeStyle = 'rgba(30,90,140,.6)';
          ctx.beginPath(); ctx.moveTo(px - 6, py); ctx.lineTo(px, py - h); ctx.lineTo(px + 6, py); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
      }
      this.spikes = (this.spikes || []).filter((x) => x.life > 0);

      if (f.koth) this.drawHill(f, t);
      if (f.clans) this.drawBases(t);
      if (f.gold) this.drawGoldLoot(f, t, 'ground');
      this.drawZones(f.zones || [], t, 'ground');
      if (f.webs) this.drawWebs(f.webs, t);
      // Écran chargé (raid, grosse partie) ou ordinateur qui peine : pas de halos sur les combattants
      this.noGlow = this.slow || order.length > 24;
      // Morts d'abord (au sol)
      for (const fi of order) {
        if (fi.alive) continue;
        const d = this.disp.get(fi.key);
        if (!d) continue;
        if (fi.key === 'boss') { this.drawBossDeath(dt, t, d, fi); continue; }
        if (fi.clone || isBossKind(fi) || ['oeuf', 'cristal', 'cocon', 'main', 'feu_follet', 'chapeau', 'portail'].includes(fi.kind)) continue; // illusions, œufs, cristaux, cocons, mains, feux follets, chapeau et portails disparaissent
        d.deathT = Math.min(1, d.deathT + dt * 2);
        ctx.save();
        // mort : grisé et couché au sol (et une pierre tombale pour les héros) : on ne le confond plus avec les vivants
        // (le corps grisé est dessiné une seule fois dans une image en cache : un filtre à chaque image coûte très cher)
        ctx.globalAlpha = 0.45;
        ctx.translate(d.x, d.y);
        ctx.rotate(d.deathT * Math.PI / 2 * (d.facing || 1));
        const body = this.corpse(fi, d, t);
        ctx.drawImage(body.cv, -body.ox, -body.oy, body.w, body.h);
        ctx.restore();
        if (!isMonster(fi) && !TINTS[fi.kind] && window.drawTombstone) {
          d.tombT = Math.min(1, (d.tombT || 0) + dt / 0.9);
          drawTombstone(ctx, d.x + 18 * (d.facing || 1), d.y + 4, d.tombT, t, 0.9);
        }
        // Roi de la Colline, Guerre des clans : compte à rebours avant le retour au combat
        if (fi.respawn !== undefined) this.label(`↻ ${Math.ceil(fi.respawn)} s`, d.x, d.y - 40, 13, '#9ff6ff');
      }

      for (const fi of order) {
        if (!fi.alive) continue;
        const d = this.disp.get(fi.key);
        d.x += (fi.x - d.x) * k;
        d.y += (fi.y - d.y) * k;
        const target = byKey.get(fi.target);
        if (target) d.facing = target.x >= d.x ? 1 : -1;
        else if (Math.abs(fi.x - d.x) > 1) d.facing = fi.x > d.x ? 1 : -1; // entrée / sortie des salles
        d.flash = Math.max(0, d.flash - dt * 5);
        d.swing = Math.max(0, d.swing - dt * (isBossKind(fi) ? 2.2 : 4));
        const swing = d.swing > 0 ? Math.sin((1 - d.swing) * Math.PI) : 0;
        const moving = Math.hypot(fi.x - d.x, fi.y - d.y) > 0.5;
        const bob = moving ? Math.abs(Math.sin(t / 90 + fi.x)) * -3 : Math.sin(t / 400 + fi.y) * 1;
        const lunge = swing * 6 * d.facing;
        if (isBossKind(fi)) {
          this.drawBoss(fi, d, f.boss, swing, t, dt);
        } else if (isMonster(fi)) {
          const nest = f.boss && f.boss.timer && f.boss.timer.kind === 'nest' ? f.boss.timer : null;
          const crack = fi.kind === 'oeuf' && nest ? 1 - nest.left / Rules.BOSSES.dragon.nest.duration : 0;
          const color = fi.clan && Rules.CLANS.teams[fi.clan].color;
          drawMonster(ctx, fi.kind === 'cristal_clan' ? d.x : d.x + lunge, fi.kind === 'cristal_clan' ? d.y : d.y, fi, { scale: FIGHTER_SCALE, facing: fi.kind === 'cristal_clan' ? 1 : d.facing, flash: d.flash, swing, bob: fi.kind === 'cristal_clan' ? 0 : bob, t, seed: fi.x, crack, color });
        } else {
          if (fi.clan) {
            ctx.save();
            ctx.strokeStyle = Rules.CLANS.teams[fi.clan].color;
            ctx.fillStyle = Rules.CLANS.teams[fi.clan].color + '40';
            ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.ellipse(d.x, d.y + 18, 17, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.restore();
          }
          this.drawFx(fi, d.x, d.y, t, 'under');
          const invisible = fi.fx && fi.fx.includes('invisible');
          if (TINTS[fi.kind]) this.drawMinionAura(fi, d.x, d.y, t);
          // Enfermé dans un cocon de Maexxna : on ne voit que le cocon (dessiné par-dessus).
          if (!fi.cocooned) {
            const fo = { scale: FIGHTER_SCALE, facing: d.facing, flash: d.flash, swing, bob, alpha: invisible ? 0.28 + Math.sin(t / 120) * 0.08 : fi.kind === 'serviteur' ? 0.85 : 1 };
            if (TINTS[fi.kind]) this.drawTinted(fi, d.x + lunge, d.y, fo, TINTS[fi.kind]);
            else drawFighter(ctx, d.x + lunge, d.y, fi, fo);
          }
          if (fi.pet && fi.kind === 'player') this.drawPetFollower(fi, d, t);
        }
        if (fi.fx) this.drawFx(fi, d.x, d.y, t, 'over');

        // Pseudo, titre et barre de vie (dessinés après le brouillard ; cachés dedans)
        if (!fi.hidden && !isBossKind(fi) && d.x > -20 && d.x < W + 20) labels.push({ fi, x: d.x, y: d.y });
      }

      this.noGlow = false;

      // Rochers lancés par le Troll, boules de feu crachées par le Dragon en vol
      for (const s of f.slams || []) {
        if ((s.kind !== 'rock' && s.kind !== 'fireball' && s.kind !== 'hellfire' && s.kind !== 'webshot' && s.kind !== 'webrain') || s.fx == null) continue;
        const p = Math.min(1, s.p + (performance.now() - this.frameAt) / 1000 / s.w);
        const rx = s.fx + (s.x - s.fx) * p;
        const ry = s.fy + (s.y - s.fy) * p - Math.sin(p * Math.PI) * (s.kind === 'rock' ? 220 : 60);
        ctx.save();
        ctx.translate(rx, ry);
        if (s.kind === 'webshot' || s.kind === 'webrain') {
          // boule de soie (jet de toile) ou toile qui tombe du plafond
          if (s.kind === 'webrain') {
            ctx.strokeStyle = 'rgba(240,240,250,.55)';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(0, -ry); ctx.lineTo(0, 0); ctx.stroke();
          }
          ctx.fillStyle = 'rgba(245,245,252,.9)';
          ctx.strokeStyle = 'rgba(150,140,170,.8)';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(11, 0); ctx.moveTo(0, -11); ctx.lineTo(0, 11); ctx.moveTo(-8, -8); ctx.lineTo(8, 8); ctx.moveTo(8, -8); ctx.lineTo(-8, 8); ctx.stroke();
        } else if (s.kind === 'fireball' || s.kind === 'hellfire') {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
          g.addColorStop(0, '#fff3b0'); g.addColorStop(0.45, '#ff8a1f'); g.addColorStop(1, 'rgba(255,40,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          continue;
        }
        ctx.rotate(p * 9);
        ctx.fillStyle = '#7d7468';
        ctx.strokeStyle = '#3d3830';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-18, -4); ctx.lineTo(-10, -16); ctx.lineTo(6, -17); ctx.lineTo(18, -6); ctx.lineTo(15, 10); ctx.lineTo(0, 17); ctx.lineTo(-14, 12);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.18)';
        ctx.beginPath(); ctx.arc(-4, -7, 5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      this.drawZones(f.zones || [], t, 'air');
      this.drawBeams(dt);

      // Météores en chute
      for (const m of f.meteors || []) {
        const k2 = 1 - m.p;
        const mx = m.x + 260 * k2;
        const my = m.y - 520 * k2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(mx, my, 2, mx, my, 22);
        g.addColorStop(0, '#fff3b0'); g.addColorStop(0.4, '#ff8a1f'); g.addColorStop(1, 'rgba(255,40,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(mx, my, 22, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,140,40,.45)';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + 60, my - 120); ctx.stroke();
        ctx.restore();
      }

      // Brouillard
      for (const z of f.fogs || []) {
        ctx.save();
        for (let i = 0; i < 4; i++) {
          const ox = Math.sin(t / 1300 + i * 1.7) * z.r * 0.18;
          const oy = Math.cos(t / 1700 + i * 2.3) * z.r * 0.14;
          const g = ctx.createRadialGradient(z.x + ox, z.y + oy, 4, z.x + ox, z.y + oy, z.r * (0.75 + i * 0.12));
          g.addColorStop(0, `rgba(215,222,232,${0.55 * z.a})`);
          g.addColorStop(0.6, `rgba(190,200,215,${0.35 * z.a})`);
          g.addColorStop(1, 'rgba(180,190,205,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(z.x + ox, z.y + oy, z.r * (0.75 + i * 0.12), 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      for (const { fi, x, y } of labels) {
        const ratio = fi.hp / fi.maxHp;
        if (isMonster(fi)) {
          // Monstres : petite barre de vie rouge, nom seulement pour les chefs.
          const top = y - fi.r * FIGHTER_SCALE - (fi.kind === 'chauve_souris' ? 42 : 30);
          if (fi.kind === 'cristal_clan') continue; // sa vie est affichée en haut de l'écran
          const mw = fi.elite ? 56 : 30;
          ctx.fillStyle = 'rgba(0,0,0,.7)';
          ctx.fillRect(x - mw / 2 - 1, top - 1, mw + 2, 6);
          ctx.fillStyle = '#ff4d6d';
          ctx.fillRect(x - mw / 2, top, mw * ratio, 4);
          if (fi.elite) this.label('👑 ' + fi.name, x, top - 11, 13, '#ffb000');
          continue;
        }
        const bw = 40;
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fillRect(x - bw / 2 - 1, y - 49, bw + 2, 7);
        ctx.fillStyle = ratio > 0.5 ? '#3ddc5a' : ratio > 0.25 ? '#ffb000' : '#ff4d6d';
        ctx.fillRect(x - bw / 2, y - 48, bw * ratio, 5);
        // Barre de stamina (ultime) juste sous la vie : brille quand elle est presque pleine.
        if (fi.st !== undefined) {
          ctx.fillStyle = 'rgba(0,0,0,.7)';
          ctx.fillRect(x - bw / 2 - 1, y - 42, bw + 2, 4);
          ctx.save();
          if (fi.st > 0.9) { ctx.shadowColor = '#29e7ff'; ctx.shadowBlur = 8 + Math.sin(t / 80) * 4; }
          ctx.fillStyle = fi.st > 0.9 ? '#9ff6ff' : '#29c7ff';
          ctx.fillRect(x - bw / 2, y - 41.5, bw * fi.st, 2.5);
          ctx.restore();
        }
        if (fi.protect) {
          ctx.save();
          ctx.strokeStyle = `rgba(160,240,255,${0.5 + Math.sin(t / 80) * 0.3})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y - 12, 30, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
        }
        if (f.koth && f.koth.king === fi.key) this.label('👑', x, (fi.title ? y - 67 : y - 58) - 20 + Math.sin(t / 200) * 2, 22, '#ffd23f');
        const nameY = fi.title ? y - 67 : y - 58;
        // Repère « TOI » au-dessus de son propre personnage
        if (fi.key === this.myKey() && fi.alive) {
          const by = nameY - (f.koth && f.koth.king === fi.key ? 44 : 20) + Math.sin(t / 180) * 3;
          ctx.save();
          ctx.shadowColor = '#29e7ff'; ctx.shadowBlur = 10;
          ctx.fillStyle = '#29e7ff';
          ctx.beginPath(); ctx.moveTo(x - 8, by - 6); ctx.lineTo(x + 8, by - 6); ctx.lineTo(x, by + 3); ctx.closePath(); ctx.fill();
          ctx.restore();
          this.label('TOI', x, by - 14, 11, '#9ff6ff');
        }
        const icon = fi.spec ? fi.spec.icon + ' ' : classIcon(fi.cls);
        const potion = fi.potion && Rules.CONSUMABLES[fi.potion] ? ' ' + Rules.CONSUMABLES[fi.potion].icon : '';
        const pts = fi.score !== undefined ? ` · ${fi.score} pts` : fi.gold !== undefined ? ` · 🪙 ${fi.gold}${fi.chests ? ` · 🎁${fi.chests}` : ''}` : '';
        const nameColor = fi.kind === 'copie' ? '#ffd98a' : fi.kind === 'serviteur' ? '#9fe6ff' : fi.clan ? shade(Rules.CLANS.teams[fi.clan].color, 0.5) : '#fff';
        this.label((fi.kind === 'copie' ? '🪞 ' : fi.kind === 'serviteur' ? '💀 ' : icon) + fi.name + potion + (fi.kills ? ` ⚔${fi.kills}` : '') + pts, x, nameY, 12, nameColor);
        if (fi.ice !== undefined) this.label(`🧊 ${Math.ceil(fi.ice)} s`, x, y + 34, 13, '#bff6ff');
        if (fi.cocooned) this.label('🕸️ Brisez le cocon !', x, y + 34, 12, '#f0eaff');
        // Bonus du plus faible (équilibrage par la puissance, Battle Royale et Roi de la Colline)
        else if (fi.boost && fi.ice === undefined) this.label(`⬆️ ×${String(fi.boost).replace('.', ',')}`, x, y + 34, 11, '#9fffb0');
        if (fi.title) this.label(fi.title, x, y - 56, 10, '#ffcf5a');
      }

      // Étincelles
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.sparks) {
        s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 300 * dt; s.life -= dt;
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
      }
      ctx.restore();
      this.sparks = this.sparks.filter((s) => s.life > 0);

      // Projectiles
      for (const p of this.projectiles) {
        p.t += dt;
        const k = Math.min(1, p.t / p.dur);
        const x = p.x0 + (p.x1 - p.x0) * k;
        const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * (p.kind === 'fire' ? 8 : 18);
        const ang = Math.atan2(p.y1 - p.y0, p.x1 - p.x0);
        ctx.save();
        ctx.translate(x, y);
        if (p.kind === 'bone') {
          // flèche d'os du squelette
          ctx.rotate(ang);
          ctx.fillStyle = '#ece4cf';
          ctx.fillRect(-10, -1.2, 18, 2.4);
          ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(6, -3.5); ctx.lineTo(6, 3.5); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.arc(-10, -2, 2, 0, Math.PI * 2); ctx.arc(-10, 2, 2, 0, Math.PI * 2); ctx.fill();
        } else if (p.kind === 'arrow') {
          ctx.rotate(ang);
          ctx.fillStyle = '#e8d7b0';
          ctx.fillRect(-10, -1, 16, 2);
          ctx.fillStyle = '#d0d0e0';
          ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(4, -3); ctx.lineTo(4, 3); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ff6b4a';
          ctx.fillRect(-12, -2.5, 4, 5);
        } else if (p.kind === 'shard') {
          // tir d'un cristal de clan : éclat aux couleurs de l'équipe
          ctx.rotate(ang);
          ctx.fillStyle = p.color || '#fff';
          ctx.shadowColor = p.color || '#fff';
          ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(0, -4); ctx.lineTo(-10, 0); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
        } else if (p.kind === 'ice') {
          // éclat de glace de la Liche
          ctx.rotate(ang);
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = 'rgba(140,220,255,.45)';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-24, 0); ctx.stroke();
          ctx.fillStyle = '#e8fbff';
          ctx.shadowColor = '#7fe8ff';
          ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(0, -5); ctx.lineTo(-8, 0); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill();
        } else if (p.kind === 'whip') {
          // fouet de feu de Daedra : la lanière claque de sa main jusqu'à la cible, braise au bout
          ctx.strokeStyle = '#2a1408';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          const bx = p.x0 - x;
          const by = p.y0 - y;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx / 2 + Math.sin(k * 9) * 18, by / 2 - 30 * (1 - k), 0, 0); ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 12);
          g.addColorStop(0, '#fff2b0'); g.addColorStop(0.5, '#ff6a1f'); g.addColorStop(1, 'rgba(255,40,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
        } else if (p.kind === 'shadow') {
          // trait d'ombre du Magicien : orbe violette avec une traînée
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = 'rgba(160,80,255,.45)';
          ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-Math.cos(ang) * 26, -Math.sin(ang) * 26); ctx.stroke();
          const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 13);
          g.addColorStop(0, '#f4dcff'); g.addColorStop(0.45, '#9b59ff'); g.addColorStop(1, 'rgba(60,0,120,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 11);
          g.addColorStop(0, '#fff6b0'); g.addColorStop(0.4, '#ff9a1f'); g.addColorStop(1, 'rgba(255,60,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
        if (p.kind === 'fire' && Math.random() < 0.6) this.sparks.push({ x, y, vx: (Math.random() - 0.5) * 40, vy: -20, life: 0.3, color: '#ff7a1f' });
      }
      this.projectiles = this.projectiles.filter((p) => p.t < p.dur);

      // Explosions
      for (const b of this.blasts) {
        b.life -= dt;
        const k = 1 - b.life / 0.5;
        ctx.save();
        ctx.globalAlpha = Math.max(0, b.life * 2);
        if (b.color === 'void') {
          // Zone d'ombre du Magicien : implosion violette
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r * (1.1 - k * 0.5));
          g.addColorStop(0, 'rgba(240,210,255,.9)'); g.addColorStop(0.5, 'rgba(150,60,255,.6)'); g.addColorStop(1, 'rgba(60,0,140,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (1.1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
        } else if (b.color === 'ice') {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r * (0.4 + k * 0.7));
          g.addColorStop(0, 'rgba(230,250,255,.9)'); g.addColorStop(0.5, 'rgba(120,200,255,.5)'); g.addColorStop(1, 'rgba(60,140,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.4 + k * 0.7), 0, Math.PI * 2); ctx.fill();
        } else if (b.color === 'dust') {
          // Onde de choc / coup de massue : anneau de poussière au sol
          ctx.strokeStyle = 'rgba(214,190,150,.8)';
          ctx.lineWidth = 10 * (1 - k) + 2;
          ctx.beginPath(); ctx.ellipse(b.x, b.y + 10, b.r * (0.3 + k * 0.8), b.r * 0.75 * (0.3 + k * 0.8), 0, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = 'rgba(180,160,120,.25)';
          ctx.fill();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r * (0.5 + k * 0.6));
          g.addColorStop(0, 'rgba(255,240,180,.9)'); g.addColorStop(0.5, 'rgba(255,120,20,.6)'); g.addColorStop(1, 'rgba(255,40,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.5 + k * 0.6), 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
      this.blasts = this.blasts.filter((b) => b.life > 0);
      this.drawReindeer(ctx);
      this.drawLoot(dt);

      // Textes flottants
      for (const fl of this.floaters) {
        fl.y -= 40 * dt; fl.life -= dt;
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.life * 1.5));
        this.label(fl.text, fl.x, fl.y, fl.size, fl.color);
      }
      ctx.globalAlpha = 1;
      this.floaters = this.floaters.filter((fl) => fl.life > 0);

      // Décor : ce qui passe devant les combattants (neige, braises, feuilles…), sous le HUD
      if (this.themeKey) ArenaThemes.over(this.themeKey, ctx, t);

      // HUD
      const heroes = f.fighters.filter((x) => !isMonster(x) && !isBossKind(x) && !TINTS[x.kind]); // ni copies, ni serviteurs
      const alive = heroes.filter((x) => x.alive).length;
      const total = this.queue && this.queue.participants ? this.queue.participants.length : heroes.length;
      const time = Math.floor(f.time);
      const clock = `⏱ ${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}`;
      ctx.textAlign = 'left';
      let hudY = 84;
      if (f.mode === 'dungeon' && f.dungeon && f.solo) {
        hudY = this.drawExpeditionHud(f, clock);
      } else if (f.mode === 'dungeon' && f.dungeon) {
        this.hudBox(16, 16, 250, 92, '#5fd3ff');
        ctx.font = '900 28px Orbitron, "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#ffc21a';
        ctx.fillText(`🏰 Salle ${Math.max(1, f.dungeon.room)}`, 30, 42);
        ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(`👥 ${alive} / ${total} aventuriers`, 30, 70);
        ctx.fillStyle = f.dungeon.enraged ? '#ff8fa3' : '#cfc6ff';
        ctx.fillText(`${clock}${f.dungeon.enraged ? '  😡 monstres énervés' : ''}`, 30, 95);
        hudY = 112;
        // Bonus votés par le chat (jusqu'au prochain sondage) et « Quitte ou double »
        const dg = f.dungeon;
        const tags = (dg.boons || []).map((id) => ({ text: `${Rules.DUNGEON_BOONS[id].icon} ${Rules.DUNGEON_BOONS[id].label}`, color: Rules.DUNGEON_BOONS[id].color }));
        const fmt = (m) => String(Math.round(m * 100) / 100).replace('.', ',');
        if (dg.rewardMult > 1) tags.push({ text: `💀 Monstres ×${fmt(dg.monsterMult)} · butin ×${fmt(dg.rewardMult)}`, color: '#9b59ff' });
        ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
        for (const tg of tags) {
          this.hudBox(16, hudY, Math.max(250, ctx.measureText(tg.text).width + 30), 30, tg.color);
          ctx.fillStyle = tg.color;
          ctx.fillText(tg.text, 30, hudY + 21);
          hudY += 34;
        }
      } else if (f.mode === 'gold' && f.gold) {
        this.drawGoldHud(f, t);
        hudY = 90;
      } else if (f.mode === 'clans' && f.clans) {
        this.drawClansHud(f, t);
        hudY = 16;
      } else if (f.mode === 'tourney' && f.tourney) {
        hudY = this.drawTourneyHud(f, t);
      } else if (f.mode === 'koth' && f.koth) {
        this.hudBox(16, 16, 250, 64, '#ffd23f');
        ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#ffd23f';
        ctx.fillText('👑 Roi de la Colline', 30, 40);
        ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
        const leftS = Math.ceil(f.koth.left);
        ctx.fillStyle = leftS <= 10 ? '#ff8fa3' : '#cfc6ff';
        ctx.fillText(`⏱ ${Math.floor(leftS / 60)}:${String(leftS % 60).padStart(2, '0')} restantes`, 30, 66);
        // Tableau des scores (top 5)
        const top = f.fighters.filter((x) => x.score !== undefined).sort((a, b) => b.score - a.score || b.kills - a.kills).slice(0, 5);
        this.hudBox(16, 88, 250, 26 + top.length * 22, '#ffd23f');
        ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#ffd23f';
        ctx.fillText('CLASSEMENT', 30, 106);
        top.forEach((x, i) => {
          ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = x.key === f.koth.king ? '#ffd23f' : i === 0 ? '#fff3a0' : '#fff';
          const name = x.name.length > 16 ? x.name.slice(0, 15) + '…' : x.name;
          ctx.fillText(`${i + 1}. ${x.key === f.koth.king ? '👑 ' : ''}${name}`, 30, 128 + i * 22);
          ctx.textAlign = 'right';
          ctx.fillText(`${x.score}`, 254, 128 + i * 22);
          ctx.textAlign = 'left';
        });
        hudY = 88 + 30 + top.length * 22;
      } else if (f.mode === 'boss' || f.mode === 'rush' || f.mode === 'worldboss') {
        this.hudBox(16, 16, 230, 64, f.mode === 'worldboss' ? '#e8343a' : '#7ccf6a');
        ctx.font = '900 24px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(`👥 ${alive} / ${total} debout`, 30, 38);
        ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#cfc6ff';
        if (f.mode === 'worldboss') {
          // World Boss : temps restant de la partie (2 min)
          const left = Math.max(0, Math.ceil(Rules.WORLD_BOSS.duration - f.time));
          ctx.fillStyle = left <= 20 ? '#ff6b6b' : '#cfc6ff';
          ctx.fillText(`⏱ encore ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 30, 66);
        } else ctx.fillText(clock, 30, 66);
        this.drawBossBar(dt, t, f.boss);
        if (f.mode === 'worldboss') this.drawTaunt(dt, t);
        if (f.rush) hudY = this.drawRushHud(f, 88);
      } else {
        this.hudBox(16, 16, 230, 64, '#29e7ff');
        ctx.font = '900 26px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.fillText(`👥 ${alive} en vie`, 30, 38);
        ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = f.storm && f.storm.active ? '#d49bff' : '#cfc6ff';
        ctx.fillText(`${clock}${f.storm && f.storm.active ? '  ⚡ la zone se referme' : ''}`, 30, 66);
      }
      ctx.textAlign = 'left';
      ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
      const ev = f.event && Rules.BATTLE_EVENTS[f.event];
      if (ev) {
        this.hudBox(16, hudY, 230, 30, ev.color);
        ctx.fillStyle = ev.color;
        ctx.fillText(`${ev.icon} ${ev.label}`, 30, hudY + 21);
        hudY += 34;
      }
      const bets = this.queue && this.queue.bets;
      if (bets && bets.pool && this.queue.phase === 'battle') {
        this.hudBox(16, hudY, 230, 30, '#ffc21a');
        ctx.fillStyle = '#ffc21a';
        ctx.fillText(`💰 ${bets.pool} golds en jeu (${bets.bettors} paris)`, 30, hudY + 21);
      }

      // Kill feed
      this.feed.forEach((item, i) => {
        item.life -= dt;
        const a = Math.max(0, Math.min(1, item.life));
        ctx.globalAlpha = a;
        ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
        const w = ctx.measureText(item.text).width + 24;
        const fy = f.mode === 'clans' ? 96 : 16; // sous le bandeau des cristaux en Guerre des clans
        this.hudBox(W - w - 16, fy + i * 30, w, 26, '#ff3fd8');
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'right';
        ctx.fillText(item.text, W - 28, fy + 14 + i * 30);
      });
      ctx.globalAlpha = 1;
      this.feed = this.feed.filter((x) => x.life > 0);
      // Pas d'annonce par-dessus l'écran de victoire.
      if (this.queue && this.queue.phase === 'ended') this.announces = [];
      else this.drawAnnounces(dt);
      if (f.mode === 'dungeon' && f.dungeon && f.phase === 'battle') this.drawRoomTransition(f.dungeon);
      if (f.mode === 'dungeon' && f.dungeon && f.dungeon.poll && f.phase === 'battle') this.drawPoll(f.dungeon.poll, t);
      if (f.tourney && f.phase === 'battle' && f.tourney.stage === 'bracket') this.drawTourneyBracket(t, f.tourney);
      else this.drawMyHud(t, dt);
      if (f.rush && f.phase === 'battle') {
        if (f.rush.stage === 'intro') this.drawRushIntro(f, dt, t);
        if (f.rush.poll && !f.solo) this.drawPoll(f.rush.poll, t, true); // (en solo : cartes cliquables sous l'arène)
      }
    }

    /*
     * Sondage du donjon : deux grandes cartes avec la commande à taper dans le chat, le nombre de voix
     * et une barre de temps (60 s).
     */
    drawPoll(poll, t, rush = false) {
      const ctx = this.ctx;
      const left = Math.max(0, poll.left - (performance.now() - this.frameAt) / 1000);
      const total = poll.options.reduce((a, o) => a + o.votes, 0);
      const best = Math.max(...poll.options.map((o) => o.votes));
      const box = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
      };
      ctx.save();
      ctx.fillStyle = 'rgba(4, 2, 16, .6)';
      ctx.fillRect(0, 0, W, H);
      const pulse = 1 + Math.sin(t / 260) * 0.025;
      ctx.save();
      ctx.translate(W / 2, 92); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -92);
      this.title(rush ? '🗳️ BOSS VAINCU : LE CHAT DÉCIDE !' : '🗳️ LE CHAT DÉCIDE !', 92, 48, '#ffc21a', '#ff9a00');
      ctx.restore();
      this.title(this.voteEnabled ? '👆 Clique sur une carte pour voter (ou tape la commande dans le chat Twitch)' : 'Tapez la commande dans le chat Twitch (ou votez sur le site)', 140, 22, '#fff', '#b83cff');
      const qp = this.queue && this.queue.poll;
      const pollKey = qp ? `${qp.rush ? 'r' : 'd'}${qp.room}` : 'poll';
      this.pollHit = { key: pollKey, rects: [] };
      const mine = this.myVote && this.myVote.key === pollKey ? this.myVote.id : null;

      const n = poll.options.length;
      const cw = n > 2 ? 370 : 470;
      const ch = 380;
      const gap = n > 2 ? 40 : 90;
      const y0 = 175;
      poll.options.forEach((o, i) => {
        const b = o.label ? o : Rules.DUNGEON_BOONS[o.id];
        const x = W / 2 - (n * cw + (n - 1) * gap) / 2 + i * (cw + gap);
        const share = total ? o.votes / total : 0;
        const lead = total > 0 && o.votes === best;
        this.pollHit.rects.push({ x, y: y0, w: cw, h: ch, id: o.id });
        const hover = this.voteEnabled && this.pollHover === o.id;
        ctx.save();
        box(x, y0, cw, ch, 18);
        ctx.fillStyle = hover ? 'rgba(30, 22, 70, .96)' : 'rgba(14, 10, 38, .94)';
        ctx.fill();
        ctx.strokeStyle = o.id === mine ? '#ffffff' : b.color;
        ctx.lineWidth = o.id === mine ? 6 : lead ? 5 : hover ? 4 : 2.5;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = lead || o.id === mine ? 26 + Math.sin(t / 180) * 8 : 12;
        ctx.stroke();
        ctx.restore();
        if (o.id === mine) {
          // Pastille « Ton vote » en haut de la carte
          ctx.save();
          ctx.font = '900 16px Orbitron, "Segoe UI", system-ui, sans-serif';
          const tw = ctx.measureText('✓ TON VOTE').width + 28;
          box(x + cw / 2 - tw / 2, y0 - 16, tw, 32, 16);
          ctx.fillStyle = b.color; ctx.fill();
          ctx.fillStyle = '#10081f'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('✓ TON VOTE', x + cw / 2, y0 + 1);
          ctx.restore();
        }
        ctx.textAlign = 'center';
        ctx.font = '70px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
        ctx.fillText(b.icon, x + cw / 2, y0 + 92);
        ctx.font = `900 ${n > 2 ? 22 : 28}px Orbitron, "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = b.color;
        ctx.fillText(b.label.toUpperCase(), x + cw / 2, y0 + 140);
        // Description sur 3 lignes au plus
        ctx.font = `600 ${n > 2 ? 16 : 18}px "Segoe UI", system-ui, sans-serif`;
        ctx.fillStyle = '#e8e2ff';
        const lines = [];
        let line = '';
        for (const word of b.desc.split(' ')) {
          const next = line ? line + ' ' + word : word;
          if (ctx.measureText(next).width > cw - 50 && line) { lines.push(line); line = word; } else line = next;
        }
        lines.push(line);
        lines.slice(0, n > 2 ? 4 : 3).forEach((l, k) => ctx.fillText(l, x + cw / 2, y0 + 172 + k * (n > 2 ? 20 : 24)));
        // Commande à taper
        ctx.font = `900 ${n > 2 ? 24 : 30}px Orbitron, "Segoe UI", system-ui, sans-serif`;
        const cmd = `${b.cmd}   ou   !${i + 1}`;
        const cwid = ctx.measureText(cmd).width + 40;
        box(x + cw / 2 - cwid / 2, y0 + 254, cwid, 48, 24);
        ctx.fillStyle = b.color;
        ctx.globalAlpha = 0.18;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff';
        // Centrée dans la pastille d'après la hauteur réelle des lettres (Orbitron ou police de secours d'OBS).
        const m = ctx.measureText(cmd);
        ctx.fillText(cmd, x + cw / 2, y0 + 254 + 24 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
        // Voix
        box(x + 30, y0 + 322, cw - 60, 34, 10);
        ctx.fillStyle = 'rgba(255,255,255,.08)';
        ctx.fill();
        if (share > 0) {
          box(x + 30, y0 + 322, Math.max(20, (cw - 60) * share), 34, 10);
          ctx.fillStyle = b.color;
          ctx.fill();
        }
        ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.shadowColor = '#000';
        ctx.shadowBlur = 6;
        ctx.fillText(`${o.votes} voix · ${Math.round(share * 100)} %`, x + cw / 2, y0 + 346);
        ctx.shadowBlur = 0;
      });
      if (n === 2) this.title('OU', y0 + ch / 2 + 14, 40, '#fff', '#ff3fd8');
      if (this.voteNotice && this.voteNotice.until > performance.now()) this.label(this.voteNotice.text, W / 2, y0 + ch + 14, 18, this.voteNotice.color || '#ffd98a');

      // Temps restant
      const bw = 700;
      const bx = W / 2 - bw / 2;
      const by = y0 + ch + 34;
      const p = left / (rush ? Rules.RUSH.poll.duration : Rules.DUNGEON_POLL.duration);
      box(bx, by, bw, 18, 9);
      ctx.fillStyle = 'rgba(255,255,255,.1)';
      ctx.fill();
      box(bx, by, Math.max(18, bw * p), 18, 9);
      ctx.fillStyle = left < 10 ? '#ff4d6d' : '#29e7ff';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
      this.title(`⏳ ${Math.ceil(left)} s · ${total} vote${total > 1 ? 's' : ''}`, by + 60, 26, left < 10 ? '#ff8fa3' : '#fff', '#29e7ff');
      ctx.restore();
    }

    /*
     * Grosse barre de vie du Troll en haut de l'écran, avec les coches à 66 % et 33 %
     * (à chaque coche franchie, il devient plus fort). Une traînée blanche montre les dégâts récents.
     */
    /*
     * Roi de la Colline : la colline au sol (dorée quand un Roi la tient seul, rouge quand elle est disputée),
     * et la prochaine en pointillés avec son compte à rebours.
     */
    drawHill(f, t) {
      const ctx = this.ctx;
      const k = f.koth;
      const h = k.hill;
      const inside = f.fighters.filter((x) => x.alive && x.score !== undefined && Math.hypot(x.x - h.x, x.y - h.y) <= h.r).length;
      const rgb = k.king ? '255,210,63' : inside > 1 ? '255,77,109' : '230,230,255';
      const pulse = 0.5 + Math.sin(t / (k.king ? 160 : 260)) * 0.25;
      ctx.save();
      const g = ctx.createRadialGradient(h.x, h.y + 10, 10, h.x, h.y + 10, h.r);
      g.addColorStop(0, `rgba(${rgb},${0.08 + pulse * 0.12})`);
      g.addColorStop(1, `rgba(${rgb},${0.22 + pulse * 0.15})`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(h.x, h.y + 10, h.r, h.r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(${rgb},${0.7 + pulse * 0.3})`;
      ctx.lineWidth = 4;
      ctx.shadowColor = `rgb(${rgb})`;
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.35;
      ctx.font = '48px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑', h.x, h.y + 10);
      ctx.restore();
      if (k.next) {
        ctx.save();
        ctx.strokeStyle = `rgba(255,210,63,${0.5 + Math.sin(t / 90) * 0.35})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([14, 10]);
        ctx.lineDashOffset = -t / 30;
        ctx.beginPath(); ctx.ellipse(k.next.x, k.next.y + 10, h.r, h.r * 0.75, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        this.label(`👑 dans ${Math.max(0, Math.ceil(k.moveIn))} s`, k.next.x, k.next.y + 10, 18, '#ffd23f');
      }
    }

    // ---------- Ruée vers l'or ----------

    // Ambiance « bonus game » : lumière dorée, rayons qui tournent, étoiles ; arc-en-ciel pendant le JACKPOT.
    drawGoldSky(t) {
      const ctx = this.ctx;
      const jackpot = this.frame && this.frame.gold && this.frame.gold.jackpot;
      ctx.save();
      ctx.fillStyle = jackpot ? `hsla(${(t / 8) % 360},90%,55%,.16)` : 'rgba(255,200,60,.13)';
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(W / 2, -60);
      ctx.rotate(t / 6000);
      for (let i = 0; i < 14; i++) {
        ctx.rotate((Math.PI * 2) / 14);
        ctx.fillStyle = jackpot ? `hsla(${(i * 26 + t / 6) % 360},100%,65%,.07)` : 'rgba(255,230,140,.06)';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-60, 1100); ctx.lineTo(60, 1100); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // étoiles scintillantes
      ctx.save();
      for (let i = 0; i < 26; i++) {
        const x = (i * 197.3) % W;
        const y = (i * 131.7) % H;
        const a = 0.25 + 0.75 * Math.max(0, Math.sin(t / 300 + i * 1.3));
        ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = '#fff6c0';
        ctx.font = '14px "Segoe UI Emoji", sans-serif';
        ctx.fillText('✦', x, y);
      }
      ctx.restore();
    }

    coinSprite(x, y, t, seed, scale = 1, v = 1) {
      const ctx = this.ctx;
      const spin = Math.abs(Math.cos(t / 160 + seed));
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      ctx.fillStyle = v > 1 ? '#ff9a1f' : '#e0a400';
      ctx.beginPath(); ctx.ellipse(0, 0, 8 * Math.max(0.15, spin), 8, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = v > 1 ? '#ffd27a' : '#ffe066';
      ctx.beginPath(); ctx.ellipse(0, 0, 6 * Math.max(0.12, spin), 6, 0, 0, Math.PI * 2); ctx.fill();
      if (spin > 0.5) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(-1.5 * spin, -4, 2 * spin, 3); }
      ctx.restore();
    }

    drawGoldLoot(f, t) {
      const ctx = this.ctx;
      const G = Rules.GOLD;
      const now = performance.now();
      // Pièces : elles tombent du ciel (ombre qui grossit), tournent au sol puis clignotent avant de disparaître
      if (this.coins) {
        for (const [id, c] of this.coins) {
          const age = (now - c.born) / 1000;
          if (age > G.coins.fall + G.coins.life) { this.coins.delete(id); continue; }
          const fall = Math.max(0, 1 - age / G.coins.fall);
          ctx.fillStyle = `rgba(0,0,0,${0.25 * (1 - fall)})`;
          ctx.beginPath(); ctx.ellipse(c.x, c.y + 8, 7 * (1 - fall * 0.6), 2.5, 0, 0, Math.PI * 2); ctx.fill();
          const left = G.coins.fall + G.coins.life - age;
          if (left < 1 && Math.sin(t / 50) < 0) continue;
          this.coinSprite(c.x, c.y - fall * fall * 420, t, c.seed, 1, c.v);
        }
      }
      // Coffres (en parachute) et bonus
      for (const ch of f.gold.chests) {
        const lift = ch.fall * 260;
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath(); ctx.ellipse(ch.x, ch.y + 12, 18, 5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        ctx.translate(ch.x + (ch.fall ? Math.sin(t / 200 + ch.id) * 8 : 0), ch.y - lift);
        if (ch.fall > 0) {
          ctx.fillStyle = '#ff4d6d';
          ctx.beginPath(); ctx.arc(0, -46, 26, Math.PI, 0); ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(0, -46, 26, Math.PI, Math.PI * 1.33); ctx.lineTo(0, -46); ctx.fill();
          ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(-24, -46); ctx.lineTo(-10, -10); ctx.moveTo(24, -46); ctx.lineTo(10, -10); ctx.stroke();
        }
        ctx.shadowColor = '#ffd23f';
        ctx.shadowBlur = 14 + Math.sin(t / 120) * 6;
        ctx.fillStyle = '#8a5a2b';
        ctx.fillRect(-15, -12, 30, 22);
        ctx.fillStyle = '#a8703a';
        ctx.fillRect(-15, -16, 30, 8);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffd23f';
        ctx.fillRect(-15, -9, 30, 3);
        ctx.fillRect(-3, -12, 6, 8);
        ctx.restore();
      }
      for (const it of f.gold.items) {
        const K = G.items.kinds[it.kind];
        const lift = it.fall * 220;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.25)';
        ctx.beginPath(); ctx.ellipse(it.x, it.y + 12, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
        const g = ctx.createRadialGradient(it.x, it.y - lift - 4, 2, it.x, it.y - lift - 4, 30);
        g.addColorStop(0, 'rgba(255,255,255,.7)');
        g.addColorStop(1, 'rgba(255,220,100,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(it.x, it.y - lift - 4, 30, 0, Math.PI * 2); ctx.fill();
        ctx.font = '30px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(K.icon, it.x, it.y - lift - 4 + Math.sin(t / 200 + it.id) * 4);
        ctx.restore();
      }
      // Pièces ramassées qui volent vers le joueur
      if (this.flyingCoins) {
        for (const c of this.flyingCoins) {
          c.life -= 1 / 60;
          const d = this.disp.get(c.to);
          if (!d) continue;
          const k = 1 - c.life / 0.35;
          this.coinSprite(c.x + (d.x - c.x) * k, c.y + (d.y - 30 - c.y) * k - Math.sin(k * Math.PI) * 30, t, 0, 0.8 * (1 - k * 0.5), c.v);
        }
        this.flyingCoins = this.flyingCoins.filter((c) => c.life > 0);
      }
    }

    drawGoldHud(f, t) {
      const ctx = this.ctx;
      const g = f.gold;
      this.hudBox(16, 16, 250, 64, '#ffd23f');
      ctx.font = '900 22px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffd23f';
      ctx.textAlign = 'left';
      ctx.fillText('🪙 Golden Shower', 30, 40);
      const left = Math.ceil(g.left);
      ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = left <= 15 ? '#ff8fa3' : '#fff';
      ctx.fillText(`⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · ${g.rain} pièces/s`, 30, 66);
      // Total ramassé, en gros au centre
      const total = f.fighters.reduce((a, x) => a + (x.gold || 0), 0);
      const pulse = g.jackpot ? 1 + Math.sin(t / 80) * 0.06 : 1;
      ctx.save();
      ctx.translate(W / 2, 46); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -46);
      this.title(`💰 ${total.toLocaleString('fr-FR')} golds ramassés`, 46, 32, g.jackpot ? `hsl(${(t / 5) % 360},100%,65%)` : '#ffe066', '#ff9a00');
      ctx.restore();
      if (g.jackpot) this.title('💥 JACKPOT ×2 💥', 88, 22, '#fff', '#ff3fd8');
      // Top 5 à droite
      const top = f.fighters.filter((x) => x.gold !== undefined).sort((a, b) => b.gold - a.gold || b.chests - a.chests).slice(0, 5);
      this.hudBox(W - 266, 16, 250, 26 + top.length * 22, '#ffd23f');
      ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffd23f';
      ctx.textAlign = 'left';
      ctx.fillText('MEILLEURS RAMASSEURS', W - 252, 34);
      top.forEach((x, i) => {
        ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = i === 0 ? '#ffe066' : '#fff';
        const name = x.name.length > 14 ? x.name.slice(0, 13) + '…' : x.name;
        ctx.textAlign = 'left';
        ctx.fillText(`${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'} ${name}`, W - 252, 56 + i * 22);
        ctx.textAlign = 'right';
        ctx.fillText(`${x.gold} 🪙${x.chests ? ' · ' + x.chests + ' 🎁' : ''}`, W - 26, 56 + i * 22);
      });
      ctx.textAlign = 'left';
    }

    drawGoldResult(t, r) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(20,10,0,.72)';
      ctx.fillRect(0, 0, W, H);
      // confettis
      if (!this.confetti || !this.confetti.length) {
        this.confetti = Array.from({ length: 120 }, () => ({ x: Math.random() * W, y: -Math.random() * H, vy: 60 + Math.random() * 90, h: Math.random() * 360, r: Math.random() * 6, s: 4 + Math.random() * 5 }));
      }
      ctx.save();
      for (const c of this.confetti) {
        c.y += c.vy / 60;
        if (c.y > H + 10) c.y = -10;
        ctx.fillStyle = `hsl(${c.h},90%,60%)`;
        ctx.save(); ctx.translate(c.x + Math.sin(c.y / 30 + c.r) * 8, c.y); ctx.rotate(c.y / 40 + c.r); ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); ctx.restore();
      }
      ctx.restore();
      const s = 1 + Math.sin(t / 300) * 0.04;
      ctx.save();
      ctx.translate(W / 2, 110); ctx.scale(s, s); ctx.translate(-W / 2, -110);
      this.title('🎉 FIN DE LA RUÉE VERS L\'OR ! 🎉', 110, 50, '#ffe066', '#ff9a00');
      ctx.restore();
      this.title(`${r.totals.gold.toLocaleString('fr-FR')} golds et ${r.totals.chests} coffre${r.totals.chests > 1 ? 's' : ''} ramassés · chacun garde son butin !`, 165, 24, '#fff', '#b83cff');
      // Podium
      const podium = [{ i: 1, x: W / 2 - 220, h: 90 }, { i: 0, x: W / 2, h: 130 }, { i: 2, x: W / 2 + 220, h: 60 }];
      for (const p of podium) {
        const e = r.ranking[p.i];
        if (!e) continue;
        const base = 560;
        ctx.fillStyle = ['#ffd23f', '#c9d3e0', '#d08a4a'][p.i];
        ctx.fillRect(p.x - 80, base - p.h, 160, p.h);
        ctx.fillStyle = 'rgba(0,0,0,.25)';
        ctx.fillRect(p.x - 80, base - p.h, 160, 8);
        this.label(['🥇', '🥈', '🥉'][p.i], p.x, base - p.h / 2, 34, '#fff');
        const fighter = this.frame && this.frame.fighters.find((x) => x.key === e.key);
        if (fighter) drawFighter(ctx, p.x, base - p.h - 34, fighter, { scale: p.i === 0 ? 2.2 : 1.8, bob: Math.sin(t / 250 + p.i) * 3 });
        this.label(e.name, p.x, base - p.h - 100 - (p.i === 0 ? 14 : 0), 18, '#fff');
        this.label(`${e.gold} 🪙${e.chests ? ` · ${e.chests} 🎁` : ''}`, p.x, base - p.h - 78 - (p.i === 0 ? 14 : 0), 17, '#ffe066');
      }
      if (r.best) this.title(`👑 Roi du butin : ${r.best.name} (+${Rules.GOLD.bestChests} coffre bonus)`, 610, 22, '#ffd23f', '#ff9a00');
      const rest = r.ranking.slice(3, 8).map((e) => `#${e.rank} ${e.name} ${e.gold} 🪙`).join('   ·   ');
      if (rest) this.label(rest, W / 2, 660, 15, '#ddd');
    }

    // Guerre des clans : les deux camps teintés aux couleurs des équipes.
    drawBases(t) {
      const ctx = this.ctx;
      for (const [c, x0] of [['rouge', 0], ['bleu', W]]) {
        const col = Rules.CLANS.teams[c].color;
        const g = ctx.createLinearGradient(x0, 0, x0 === 0 ? 460 : W - 460, 0);
        g.addColorStop(0, col + '38');
        g.addColorStop(1, col + '00');
        ctx.fillStyle = g;
        ctx.fillRect(x0 === 0 ? 0 : W - 460, 0, 460, H);
      }
    }

    // Bandeau du haut : la vie des deux cristaux face à face, les kills et le temps.
    drawClansHud(f, t) {
      const ctx = this.ctx;
      const k = f.clans;
      const bw = 420;
      const y = 22;
      const T = Rules.CLANS.teams;
      ctx.save();
      ctx.fillStyle = 'rgba(8,5,28,.85)';
      ctx.fillRect(W / 2 - bw - 70, y - 8, 2 * bw + 140, 66);
      for (const [c, dir] of [['rouge', -1], ['bleu', 1]]) {
        const cr = k.crystals[c];
        const ratio = Math.max(0, cr.hp / cr.maxHp);
        const x0 = dir < 0 ? W / 2 - 60 - bw : W / 2 + 60;
        ctx.fillStyle = 'rgba(255,255,255,.1)';
        ctx.fillRect(x0, y, bw, 24);
        ctx.fillStyle = T[c].color;
        ctx.shadowColor = T[c].color;
        ctx.shadowBlur = 10;
        // la barre se vide vers l'extérieur, comme dans un jeu de combat
        if (dir < 0) ctx.fillRect(x0 + bw * (1 - ratio), y, bw * ratio, 24);
        else ctx.fillRect(x0, y, bw * ratio, 24);
        ctx.shadowBlur = 0;
        ctx.font = '900 15px Orbitron, "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#fff';
        ctx.textAlign = dir < 0 ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${T[c].icon} ${T[c].label.toUpperCase()}  ${Math.round(ratio * 100)} %`, dir < 0 ? x0 + 8 : x0 + bw - 8, y + 12);
        ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = T[c].color;
        const alive = f.fighters.filter((x) => x.clan === c && x.alive && x.kind !== 'cristal_clan').length;
        const total = f.fighters.filter((x) => x.clan === c && x.kind !== 'cristal_clan').length;
        const bonus = k.mult[c] > 1 ? `  ·  bonus ×${String(Math.round(k.mult[c] * 100) / 100).replace('.', ',')}` : '';
        ctx.fillText(`⚔ ${k.kills[c]} kills  ·  👥 ${alive}/${total} debout${bonus}`, dir < 0 ? x0 + 8 : x0 + bw - 8, y + 42);
      }
      const left = Math.ceil(k.left);
      ctx.textAlign = 'center';
      ctx.font = '900 22px Orbitron, "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = k.overtime ? (Math.sin(t / 120) > 0 ? '#ff4d6d' : '#ffb000') : '#fff';
      ctx.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, W / 2, y + 12);
      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = k.overtime ? '#ff8fa3' : '#cfc6ff';
      ctx.fillText(k.overtime ? 'MORT SUBITE' : 'VS', W / 2, y + 40);
      ctx.restore();
    }

    drawClansResult(t, r) {
      const ctx = this.ctx;
      const T = Rules.CLANS.teams[r.winner];
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(0, 0, W, H);
      const s = 1 + Math.sin(t / 300) * 0.03;
      ctx.save();
      ctx.translate(W / 2, 140); ctx.scale(s, s); ctx.translate(-W / 2, -140);
      this.title(`${T.icon} VICTOIRE DES ${T.label.toUpperCase()} ! ${T.icon}`, 140, 56, T.color, T.color);
      ctx.restore();
      const pct = (x) => `${Math.round(x * 100)} %`;
      this.title(`Cristal rouge ${pct(r.teams.rouge.crystal)}  ·  ${r.teams.rouge.kills} – ${r.teams.bleu.kills} kills  ·  Cristal bleu ${pct(r.teams.bleu.crystal)}`, 205, 22, '#fff', '#b83cff');
      this.title(`🎁 Chaque ${T.label.slice(0, -1)} : +${r.reward.xp} XP · +${r.reward.gold} golds · +${r.reward.chests} coffre`, 252, 24, '#3ddc5a', '#3ddc5a');
      if (r.mvp) {
        this.title(`🌟 MVP : ${r.mvp.name} — ${r.mvp.dealt.toLocaleString('fr-FR')} dégâts · ${r.mvp.kills} kill(s) · +${Rules.CLANS.mvpChests} coffre`, 300, 22, '#ffd23f', '#ff9a00');
        const fighter = this.frame && this.frame.fighters.find((x) => x.key === r.mvp.key);
        if (fighter) drawFighter(ctx, W / 2, 400, Object.assign({}, fighter), { scale: 2.6, bob: Math.sin(t / 300) * 4, swing: (Math.sin(t / 500) + 1) / 2 });
      }
      r.ranking.slice(0, 5).forEach((p, i) => {
        const icon = Rules.CLANS.teams[p.clan] ? Rules.CLANS.teams[p.clan].icon : '';
        this.label(`#${p.rank}  ${icon} ${p.name}  —  ${p.dealt.toLocaleString('fr-FR')} dégâts · ${p.kills} kill(s) · ${p.deaths} mort(s)`, W / 2, 500 + i * 28, 17, i === 0 ? '#ffe27a' : '#ddd');
      });
      const br = this.queue.bets && this.queue.bets.lastResult;
      if (br) {
        const text = br.refund ? `💰 Personne n'avait parié sur ${br.winnerName} : ${br.pool} golds remboursés`
          : `💰 ${br.winners > 1 ? br.winners + ' parieurs se partagent' : '1 parieur remporte'} ${br.distributed} golds !`;
        this.label(text, W / 2, 700, 20, '#ffb000');
      }
    }

    bossInfo() {
      const b = this.frame && this.frame.boss;
      return Rules.bossInfo(b && b.id) || Rules.bossInfo(this.queue && this.queue.boss) || Rules.BOSS;
    }

    /*
     * Un boss (ou une illusion du Magicien) : le Dragon en vol plane au-dessus de son ombre,
     * le Magicien protégé est enfermé dans une bulle reliée à ses cristaux.
     */
    drawBoss(fi, d, boss, swing, t, dt) {
      const ctx = this.ctx;
      const BD = BOSS_DRAW[fi.kind];
      const real = fi.key === 'boss';
      const state = real && boss ? boss : {};
      // Envol / atterrissage en douceur
      const airborne = (state.flying || state.away) && !state.vanish ? 1 : 0;
      d.air = (d.air || 0) + (airborne - (d.air || 0)) * Math.min(1, dt * 2.5);
      const ceiling = fi.kind === 'maexxna';
      let lift = BD.lift + d.air * (ceiling ? 330 : FLY_HEIGHT);
      // Bond du Mimic : il décrit un arc jusqu'au point d'impact
      const leap = real && state.leaping && (this.frame.slams || []).find((x) => x.kind === 'leap');
      let dx = d.x;
      let dy = d.y;
      if (leap) {
        const p = Math.min(1, leap.p + (performance.now() - this.frameAt) / 1000 / leap.w);
        const k = Math.max(0, (p - 0.15) / 0.85); // petit temps d'élan accroupi
        dx = leap.fx + (leap.x - leap.fx) * k;
        dy = leap.fy + (leap.y - leap.fy) * k;
        lift += Math.sin(k * Math.PI) * 170 - (p < 0.15 ? -6 : 0);
      }
      if (ceiling && d.air > 0.02) {
        // fil de soie jusqu'au plafond
        ctx.save();
        ctx.strokeStyle = 'rgba(235,235,245,.7)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(dx, -10); ctx.lineTo(dx, dy - lift - 30); ctx.stroke();
        ctx.restore();
      }
      if (d.air > 0.02) {
        ctx.save();
        ctx.fillStyle = `rgba(0,0,0,${0.35 * d.air})`;
        ctx.beginPath(); ctx.ellipse(d.x, d.y + 20, 70 * (1 - d.air * 0.3), 18 * (1 - d.air * 0.3), 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (state.shielded) {
        // rayons des cristaux vers le Magicien
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const c of this.frame.fighters) {
          if (c.kind !== 'cristal' || !c.alive) continue;
          const cd = this.disp.get(c.key);
          if (!cd) continue;
          ctx.strokeStyle = `rgba(176,107,255,${0.35 + Math.sin(t / 90 + cd.x) * 0.2})`;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(cd.x, cd.y - 30); ctx.lineTo(d.x, d.y - 50); ctx.stroke();
        }
        ctx.restore();
      }
      if (leap) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath(); ctx.ellipse(dx, dy + 24, 60, 16, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (state.guarded) {
        // reflets dorés des copies qui le protègent
        ctx.save();
        ctx.strokeStyle = `rgba(255,217,138,${0.4 + Math.sin(t / 120) * 0.2})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -t / 30;
        ctx.beginPath(); ctx.ellipse(dx, dy - 20, 92, 70, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Marche : distance parcourue (rythme des pas) et vitesse lissée (0 à l'arrêt, 1 en pleine course)
      if (d.px == null) { d.px = dx; d.py = dy; d.walk = 0; d.move = 0; }
      const stepLen = leap ? 0 : Math.hypot(dx - d.px, dy - d.py);
      d.px = dx; d.py = dy;
      d.walk += stepLen;
      const speed = dt > 0 ? stepLen / dt : 0;
      d.move += (Math.min(1, speed / 45) - d.move) * Math.min(1, dt * 6);
      // Attaque spéciale annoncée : la plus avancée (pose d'incantation du boss)
      let cast = null;
      if (real) for (const sl of this.frame.slams || []) if (!cast || sl.p > cast.p) cast = sl;
      const mo = {
        scale: BD.scale, facing: d.facing, flash: d.flash, swing: leap ? 0.6 : swing, atk: d.swing > 0 ? 1 - d.swing : 0, t, seed: fi.x,
        move: d.move, walk: d.walk, cast: cast ? { kind: cast.kind, p: cast.p, loot: cast.loot } : null,
        phase: state.phase, enraged: state.enraged, flying: d.air > 0.3,
        intangible: state.intangible, vanish: state.vanish, dazed: state.dazed,
      };
      if (fi.kind === 'pere_grokk') this.drawGrokkExe(dx, dy - lift, fi, mo, t);
      else drawMonster(ctx, dx, dy - lift, fi, mo);
      if (real && fi.kind === 'pere_grokk') { d.tauntX = dx; d.tauntY = dy - lift - 190; }
      if (state.shielded) {
        ctx.save();
        const r = 72 + Math.sin(t / 200) * 3;
        const g = ctx.createRadialGradient(d.x, d.y - 40, r * 0.6, d.x, d.y - 40, r);
        g.addColorStop(0, 'rgba(140,60,255,0.05)');
        g.addColorStop(1, 'rgba(190,120,255,0.45)');
        ctx.fillStyle = g;
        ctx.strokeStyle = 'rgba(220,180,255,.8)';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#b06bff';
        ctx.shadowBlur = 18;
        ctx.beginPath(); ctx.arc(d.x, d.y - 40, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }

    // Toiles de Maexxna au sol : rayons et spirale de soie, qui s'effacent avant de disparaître.
    // Murs de feu de Daedra : une rangée de colonnes de flammes (segments) ou un cercle de flammes, qui s'éteignent à la fin
    drawFireWalls(f, t) {
      if (!f.walls) return;
      const ctx = this.ctx;
      ctx.save();
      for (const w of f.walls) {
        const fade = Math.min(1, w.left / 0.8);
        const pts = [];
        if (w.ring) {
          const n = Math.max(12, Math.round((w.r * 2 * Math.PI) / 26));
          for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([w.x + Math.cos(a) * w.r, w.y + Math.sin(a) * w.r * 0.75]); }
        } else {
          const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
          const n = Math.round(len / 26);
          for (let i = 0; i <= n; i++) {
            const x = w.x1 + ((w.x2 - w.x1) * i) / n;
            const y = w.y1 + ((w.y2 - w.y1) * i) / n;
            if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
            pts.push([x, y]);
          }
        }
        // braises au sol
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(60,10,0,${0.45 * fade})`;
        for (const [x, y] of pts) { ctx.beginPath(); ctx.ellipse(x, y + 10, 16, 6, 0, 0, Math.PI * 2); ctx.fill(); }
        // flammes qui dansent
        ctx.globalCompositeOperation = 'lighter';
        pts.forEach(([x, y], i) => {
          const h = (38 + Math.sin(t / 90 + i * 1.7) * 10) * fade;
          const g = ctx.createLinearGradient(x, y + 10, x, y + 10 - h);
          g.addColorStop(0, `rgba(255,220,120,${0.85 * fade})`);
          g.addColorStop(0.5, `rgba(255,100,20,${0.7 * fade})`);
          g.addColorStop(1, 'rgba(255,30,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(x - 12, y + 10);
          ctx.quadraticCurveTo(x - 10 + Math.sin(t / 70 + i) * 4, y + 10 - h * 0.6, x + Math.sin(t / 110 + i * 2) * 5, y + 10 - h);
          ctx.quadraticCurveTo(x + 10 + Math.sin(t / 80 + i) * 4, y + 10 - h * 0.6, x + 12, y + 10);
          ctx.closePath(); ctx.fill();
        });
      }
      ctx.restore();
    }

    drawWebs(webs, t) {
      const ctx = this.ctx;
      ctx.save();
      for (const w of webs) {
        const a = Math.min(1, w.left / 2) * 0.75;
        ctx.save();
        ctx.translate(w.x, w.y + 10);
        ctx.scale(1, 0.72);
        ctx.rotate((w.id || 0) * 0.7);
        ctx.fillStyle = `rgba(230,228,240,${a * 0.12})`;
        ctx.beginPath(); ctx.arc(0, 0, w.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(240,238,250,${a})`;
        ctx.lineWidth = 1.4;
        const spokes = 10;
        for (let i = 0; i < spokes; i++) {
          const ang = (i / spokes) * Math.PI * 2;
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * w.r, Math.sin(ang) * w.r); ctx.stroke();
        }
        for (let ring = 1; ring <= 5; ring++) {
          const rr = (ring / 5) * w.r * 0.95;
          ctx.beginPath();
          for (let i = 0; i <= spokes; i++) {
            const ang = (i / spokes) * Math.PI * 2;
            const sag = 0.9 + 0.1 * Math.sin(i * 1.7 + ring);
            const px = Math.cos(ang) * rr * sag;
            const py = Math.sin(ang) * rr * sag;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        // rosée qui scintille
        ctx.fillStyle = `rgba(255,255,255,${a * (0.5 + Math.sin(t / 200 + w.id) * 0.4)})`;
        for (let i = 0; i < 4; i++) { const ang = i * 1.9 + w.id; ctx.beginPath(); ctx.arc(Math.cos(ang) * w.r * 0.6, Math.sin(ang) * w.r * 0.6, 2, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
      ctx.restore();
    }

    // Aura au sol des copies (dorée) et des serviteurs (glacée)
    drawMinionAura(fi, x, y, t) {
      const ctx = this.ctx;
      ctx.save();
      const color = fi.kind === 'copie' ? '255,210,110' : '140,225,255';
      const g = ctx.createRadialGradient(x, y + 14, 2, x, y + 14, 26);
      g.addColorStop(0, `rgba(${color},${0.45 + Math.sin(t / 150 + x) * 0.15})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y + 16, 26, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Compagnon de combat (familier débloqué) : il trottine à côté de son héros.
    // (6 images d'animation par familier et par sens, dessinées une fois : un familier est un boss en miniature)
    drawPetFollower(fi, d, t) {
      if (!window.drawPet) return;
      const side = -(d.facing || 1);
      const hop = Math.abs(Math.sin(t / 160 + d.x / 30)) * 4;
      const k = this.bgScale || 1;
      const step = Math.floor(t / 166) % 6;
      const id = `${fi.pet}|${d.facing || 1}|${step}|${k}`;
      let sp = this.petSprites.get(id);
      if (!sp) {
        const w = 110, h = 86, ox = 55, oy = 61; // (boîte de tous les familiers, pieds en (ox, oy))
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
        const g = cv.getContext('2d');
        g.scale(k, k);
        drawPet(g, ox, oy, fi.pet, { facing: d.facing || 1, t: step * 166, size: 0.9 });
        sp = { cv, w, h, ox, oy };
        this.petSprites.set(id, sp);
        if (this.petSprites.size > 160) this.petSprites.delete(this.petSprites.keys().next().value);
      }
      this.ctx.drawImage(sp.cv, d.x + side * 30 - sp.ox, d.y + 16 - hop - sp.oy, sp.w, sp.h);
    }

    // Corps d'un combattant tombé : grisé (et teinté pour les serviteurs / copies), dessiné une fois par mort
    corpse(fi, d, t) {
      const k = 1; // (grisé et à demi transparent au sol : la définition de base suffit, et la mémoire reste petite)
      const facing = d.facing || 1;
      if (d.corpse && d.corpse.k === k && d.corpse.facing === facing && d.corpse.key === fi.key) return d.corpse;
      const sc = Math.max(1, fi.scale || 1);
      const w = Math.ceil(170 * sc), h = Math.ceil(170 * sc), ox = w / 2, oy = Math.ceil(120 * sc);
      const raw = this.scratch(w, h, k);
      raw.g.save();
      raw.g.translate(ox, oy);
      if (isMonster(fi)) drawMonster(raw.g, 0, 0, fi, { scale: FIGHTER_SCALE, facing, t });
      else drawFighter(raw.g, 0, 0, fi, { scale: FIGHTER_SCALE, facing });
      raw.g.restore();
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
      const g = cv.getContext('2d');
      g.filter = `${!isMonster(fi) && TINTS[fi.kind] ? TINTS[fi.kind] + ' ' : ''}grayscale(1) brightness(0.55)`;
      g.drawImage(raw.cv, 0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height);
      d.corpse = { cv, w, h, ox, oy, k, facing, key: fi.key };
      return d.corpse;
    }

    // Combattant vivant teinté (serviteur de la Liche, copie du Mimic) : dessiné dans une image à part, puis
    // recopié avec le filtre en une seule opération (un filtre posé sur chaque trait coûte très cher)
    drawTinted(fi, x, y, fo, tint) {
      const k = this.bgScale || 1;
      const w = 200, h = 190, ox = 100, oy = 130;
      const s = this.scratch(w, h, k);
      s.g.save();
      drawFighter(s.g, ox, oy, fi, fo);
      s.g.restore();
      const ctx = this.ctx;
      ctx.save();
      ctx.filter = tint;
      ctx.drawImage(s.cv, 0, 0, s.cv.width, s.cv.height, x - ox, y - oy, w, h);
      ctx.restore();
    }

    /*
     * GROKK.EXE (le Père Grokk infecté) : dessiné une fois dans une toile de travail, puis recopié avec des défauts
     * de virus — tranches décalées, couleurs séparées (rouge / cyan), carrés de texture manquante, lignes de balayage,
     * et des 0 et des 1 qui s'échappent. Les rafales de glitch reviennent toutes les 1 à 3 s.
     */
    drawGrokkExe(x, y, fi, mo, t) {
      const ctx = this.ctx;
      const k = this.bgScale || 1;
      const w = 380, h = 380, ox = 190, oy = 280;
      const s = this.scratch(w, h, k);
      drawMonster(s.g, ox, oy, fi, mo);
      const cw = s.cv.width, ch = s.cv.height;
      const step = Math.floor(t / 70);
      const rnd = seeded(step);
      const burst = Math.sin(t / 410) * Math.sin(t / 1270) > 0.45 || (t % 2600) < 140;
      // silhouettes colorées (une seule toile de plus, refaite à chaque image)
      let g2 = this.grokkCv;
      if (!g2) g2 = this.grokkCv = document.createElement('canvas');
      if (g2.width !== cw || g2.height !== ch) { g2.width = cw; g2.height = ch; }
      const gx = g2.getContext('2d');
      const ghost = (color, dx) => {
        gx.globalCompositeOperation = 'source-over';
        gx.clearRect(0, 0, cw, ch);
        gx.drawImage(s.cv, 0, 0);
        gx.globalCompositeOperation = 'source-in';
        gx.fillStyle = color;
        gx.fillRect(0, 0, cw, ch);
        ctx.drawImage(g2, 0, 0, cw, ch, x - ox + dx, y - oy, w, h);
      };
      ctx.save();
      ctx.globalAlpha = burst ? 0.55 : 0.22;
      ghost('#ff2a4a', burst ? -6 - rnd() * 6 : -2);
      ghost('#29e7ff', burst ? 6 + rnd() * 6 : 2);
      ctx.globalAlpha = 1;
      if (!burst) ctx.drawImage(s.cv, 0, 0, cw, ch, x - ox, y - oy, w, h);
      else {
        // tranches horizontales décalées
        const n = 9;
        for (let i = 0; i < n; i++) {
          const sy = (i / n) * ch, sh = ch / n;
          const off = rnd() < 0.45 ? (rnd() - 0.5) * 46 : 0;
          ctx.drawImage(s.cv, 0, sy, cw, sh, x - ox + off, y - oy + (i / n) * h, w, h / n);
        }
        // carrés de texture manquante sur le corps
        ctx.fillStyle = missingPattern(ctx);
        for (let i = 0; i < 3; i++) {
          if (rnd() < 0.35) continue;
          const sz = 18 + rnd() * 34;
          ctx.fillRect(x - 70 + rnd() * 140, y - 230 + rnd() * 200, sz, sz * (0.5 + rnd()));
        }
      }
      // lignes de balayage vertes
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#5dff8a';
      for (let i = 0; i < 4; i++) ctx.fillRect(x - 120, y - 260 + ((t / 9 + i * 63) % 280), 240, 2);
      // des 0 et des 1 qui s'échappent de lui
      ctx.globalAlpha = 1;
      for (let i = 0; i < 6; i++) {
        const p = ((t / 2600 + i / 6) % 1);
        const r2 = seeded(i * 97 + Math.floor(t / 2600 + i / 6));
        ctx.globalAlpha = 1 - p;
        this.label(r2() < 0.5 ? '0' : '1', x - 90 + r2() * 180, y - 120 - p * 170, 16, '#5dff8a');
      }
      ctx.restore();
    }

    // Bulle de réplique de GROKK.EXE (lettre à lettre, texte qui se brouille par moments)
    drawTaunt(dt, t) {
      const tn = this.taunt;
      if (!tn) return;
      tn.age += dt;
      if (tn.age >= tn.life) { this.taunt = null; return; }
      const d = this.disp.get('boss');
      if (!d || d.tauntX == null) return;
      const ctx = this.ctx;
      const shown = tn.text.slice(0, Math.floor(tn.age * 38));
      // (le mot chiffré de l'énigme reste toujours lisible : seul le reste de la phrase grésille)
      const rnd = seeded(Math.floor(t / 120));
      const lv = Math.sin(t / 500) > 0.8 ? 0.25 : 0.04;
      const text = shown.split(Rules.LORE.cipher).map((part) => Rules.glitchText(part, lv, rnd)).join(Rules.LORE.cipher);
      ctx.save();
      ctx.font = '900 19px "Courier New", ui-monospace, monospace';
      // découpe en lignes de 340 px au plus
      const words = text.split(' ');
      const lines = [];
      let cur = '';
      for (const wd of words) {
        const tryL = cur ? cur + ' ' + wd : wd;
        if (ctx.measureText(tryL).width > 340 && cur) { lines.push(cur); cur = wd; } else cur = tryL;
      }
      if (cur) lines.push(cur);
      const bw = Math.max(120, Math.min(370, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 30));
      const bh = lines.length * 24 + 20;
      const a = Math.min(1, tn.age * 4, (tn.life - tn.age) * 2);
      const bx = Math.max(10, Math.min(W - bw - 10, d.tauntX - bw / 2));
      const by = Math.max(96, d.tauntY - bh);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(4,14,8,.92)';
      ctx.strokeStyle = '#5dff8a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 6);
      ctx.moveTo(d.tauntX - 10, by + bh); ctx.lineTo(d.tauntX, by + bh + 16); ctx.lineTo(d.tauntX + 10, by + bh);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7dff9a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      lines.forEach((l, i) => ctx.fillText(l, bx + 15, by + 22 + i * 24));
      // curseur clignotant
      if (shown.length < tn.text.length || Math.floor(t / 300) % 2) ctx.fillRect(bx + 15 + ctx.measureText(lines[lines.length - 1] || '').width + 3, by + 12 + (lines.length - 1) * 24, 9, 18);
      ctx.restore();
    }

    // Petite toile de travail réutilisée (effacée à chaque emploi), au repère (0,0) en haut à gauche
    scratch(w, h, k) {
      let s = this.scratchCv;
      const cw = Math.ceil(w * k), ch = Math.ceil(h * k);
      if (!s) s = this.scratchCv = { cv: document.createElement('canvas') };
      if (s.cv.width < cw || s.cv.height < ch) { s.cv.width = Math.max(s.cv.width, cw); s.cv.height = Math.max(s.cv.height, ch); s.g = null; }
      if (!s.g) s.g = s.cv.getContext('2d');
      s.g.setTransform(1, 0, 0, 1, 0, 0);
      s.g.clearRect(0, 0, s.cv.width, s.cv.height);
      s.g.setTransform(k, 0, 0, k, 0, 0);
      return s;
    }

    // Boss Rush : numéro du boss, boss vaincus, bonus de la run
    drawRushHud(f, y) {
      const ctx = this.ctx;
      const r = f.rush;
      const tags = r.boons.map((id) => Rules.RUSH_BOONS[id]).filter(Boolean);
      const h = 54 + (tags.length ? 22 * Math.ceil(tags.length / 2) : 0) + (r.mult > 1 ? 22 : 0);
      this.hudBox(16, y, 230, h, '#ff4d6d');
      ctx.textAlign = 'left';
      ctx.font = '900 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ff8fa3';
      ctx.fillText(`💀 Boss n°${r.round}`, 30, y + 22);
      ctx.font = '700 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffe27a';
      ctx.fillText(`🏆 ${r.killed} vaincu${r.killed > 1 ? 's' : ''}  ${r.defeated.map((id) => Rules.bossInfo(id).icon).join('')}`, 30, y + 44);
      let yy = y + 66;
      if (r.mult > 1) { ctx.fillStyle = '#c8a2ff'; ctx.fillText(`💀 Boss ×${String(r.mult).replace('.', ',')}`, 30, yy); yy += 22; }
      ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
      tags.forEach((b, i) => { ctx.fillStyle = b.color; ctx.fillText(`${b.icon} ${b.label}`, 30 + (i % 2) * 108, yy + Math.floor(i / 2) * 22); });
      return y + h + 6;
    }

    // Boss Rush : grande carte « BOSS N » à l'arrivée de chaque boss
    drawRushIntro(f, dt, t) {
      const ctx = this.ctx;
      const r = f.rush;
      const B = Rules.bossInfo(f.boss && f.boss.id) || Rules.BOSS;
      const st = r.stageT + Math.min(0.06, (performance.now() - this.frameAt) / 1000);
      const D = Rules.RUSH.stages.intro;
      const a = st < 0.4 ? st / 0.4 : st > D - 0.5 ? Math.max(0, (D - st) / 0.5) : 1;
      ctx.save();
      ctx.globalAlpha = a;
      const g = ctx.createLinearGradient(0, H / 2 - 120, 0, H / 2 + 120);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(0,0,0,.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, H / 2 - 120, W, 240);
      const k = Math.min(1, st / 0.35);
      ctx.translate(W / 2, H / 2);
      ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
      ctx.translate(-W / 2, -H / 2);
      this.title(`BOSS ${r.round}`, H / 2 - 30, 84, '#ff4d6d', '#ff2a2a');
      this.title(`${B.icon} ${B.name}`, H / 2 + 40, 34, B.color, B.color);
      if (r.round > 1) this.title(`Plus fort que jamais : vie ×${Rules.rushScale(r.round, r.mult).hp.toFixed(2).replace('.', ',')}`, H / 2 + 86, 20, '#fff', '#b83cff');
      ctx.restore();
    }

    drawBossBar(dt, t, boss) {
      if (!boss) return;
      const ctx = this.ctx;
      const bw = 640;
      const bh = 30;
      const x = (W - bw) / 2;
      const y = 50;
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      if (this.bossHpShown == null || this.bossHpShown < ratio) this.bossHpShown = ratio;
      this.bossHpShown += (ratio - this.bossHpShown) * Math.min(1, dt * 2.5);
      const colors = ['#3ddc5a', '#ffb000', '#ff4d6d'];
      const color = boss.enraged ? (Math.sin(t / 90) > 0 ? '#ff2a2a' : '#ff9a1f') : colors[Math.min(2, boss.phase || 0)];

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 22px Orbitron, "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,.85)';
      const B = Rules.bossInfo(boss.id) || Rules.BOSS;
      const RD = boss.diff && Rules.BOSS_RAID_DIFF[boss.diff];
      const virus = boss.id === 'pere_grokk';
      const name = virus ? `👾 ${Rules.glitchText('GROKK.EXE', 0.12 + (Math.sin(t / 700) > 0.7 ? 0.4 : 0), seeded(Math.floor(t / 110)))} (ex-Père Grokk)` : `${B.icon} ${boss.name}`;
      const crowd = virus && this.queue && this.queue.worldCrowd; // coup de pouce : dégâts ×2 / ×3 selon le nombre de joueurs
      const title = `${name}${RD ? `  ${RD.icon} ${RD.label}` : ''}${crowd ? `  ⚡ DÉGÂTS ×${crowd.mult}` : ''}${boss.enraged ? ' — RAGE FINALE' : boss.phase ? ` — PHASE ${boss.phase + 1}` : ''}`;
      ctx.strokeText(title, W / 2, y - 16);
      ctx.fillStyle = boss.enraged ? '#ff6b4a' : '#fff';
      ctx.fillText(title, W / 2, y - 16);
      // cadre
      ctx.fillStyle = 'rgba(8,5,28,.85)';
      ctx.fillRect(x - 4, y - 4, bw + 8, bh + 8);
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 4, y - 4, bw + 8, bh + 8);
      ctx.shadowBlur = 0;
      // traînée des dégâts récents, puis la vie
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillRect(x, y, bw * this.bossHpShown, bh);
      const g = ctx.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, shade(color, 0.3));
      g.addColorStop(1, shade(color, -0.25));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, bw * ratio, bh);
      // coches des étapes du boss (66 % et 33 % pour le Troll…)
      for (const at of B.marks) {
        const cx = x + bw * at;
        const passed = ratio <= at;
        ctx.fillStyle = passed ? 'rgba(0,0,0,.6)' : '#fff';
        ctx.fillRect(cx - 2, y - 8, 4, bh + 16);
        ctx.beginPath(); ctx.moveTo(cx - 7, y - 12); ctx.lineTo(cx + 7, y - 12); ctx.lineTo(cx, y - 4); ctx.closePath(); ctx.fill();
        ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = passed ? '#ff8fa3' : '#fff';
        ctx.fillText(`${Math.round(at * 100)} %`, cx, y + bh + 14);
      }
      // État du boss : en vol, au nid, derrière son bouclier
      let status = null;
      const left = boss.timer ? ` · ${Math.ceil(boss.timer.left)} s` : '';
      if (boss.away && boss.id === 'maexxna') status = { text: `🕸️ AU PLAFOND — toiles et venin pleuvent, tuez les araignées !${left}`, color: '#ff8fa3' };
      else if (boss.vanish) status = { text: '😼 DISPARUE — seul son sourire flotte… elle va frapper dans le dos !', color: '#ff9ae0' };
      else if (boss.away && boss.id === 'daedra') status = { text: `🔥 EMBRASEMENT — colonnes de feu et pluie de flammes !${left}`, color: '#ff7a3a' };
      else if (boss.away) status = { text: `🥚 AU NID — détruisez les œufs !${left}`, color: '#ffc21a' };
      else if (boss.intangible) status = { text: `👻 INTANGIBLE — détruisez les mains spectrales !${left}`, color: '#c9d4ff' };
      else if (boss.dazed) status = { text: `💫 ÉTOURDIE — dégâts subis +${Math.round((Rules.LILITH.illusions.dazedTaken - 1) * 100)} % !`, color: '#ffe14a' };
      else if (boss.timer && boss.timer.kind === 'illusions') status = { text: `🪞 ILLUSIONS — brisez-les toutes avant qu'elles n'explosent !${left}`, color: '#ff9ae0' };
      else if (boss.guarded && boss.id === 'daedra') status = { text: `🌀 PORTAILS INFERNAUX — dégâts subis −${Math.round((1 - Rules.DAEDRA.portals.guard) * 100)} % tant qu'ils tiennent`, color: '#ff8a6a' };
      else if (boss.guarded) status = { text: `🪞 PROTÉGÉ PAR SES COPIES — dégâts subis −${Math.round((1 - Rules.MIMIC.copies.guard) * 100)} %`, color: '#ffd98a' };
      else if (boss.freezeIn !== undefined && boss.freezeIn <= 5) status = { text: `❄️ GEL IMMINENT — dans ${Math.ceil(boss.freezeIn)} s`, color: '#9fe6ff' };
      else if (boss.flying) status = { text: `🪽 EN VOL — seuls les combattants à distance le touchent${left}`, color: '#ff9a1f' };
      else if (boss.shielded) {
        const n = (this.frame.fighters || []).filter((fi) => fi.kind === 'cristal' && fi.alive).length;
        status = { text: `🛡️ BOUCLIER — détruisez les cristaux (${n} restant${n > 1 ? 's' : ''})`, color: '#c88bff' };
      }
      if (status) {
        ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
        const tw = ctx.measureText(status.text).width + 28;
        ctx.fillStyle = 'rgba(8,5,28,.85)';
        ctx.fillRect(W / 2 - tw / 2, y + bh + 22, tw, 26);
        ctx.fillStyle = status.color;
        ctx.fillRect(W / 2 - tw / 2, y + bh + 22, 3, 26);
        ctx.fillText(status.text, W / 2, y + bh + 36);
      }
      ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
      ctx.lineWidth = 3;
      const pctW = ratio * 100; // (World Boss : vie commune du site, avec le pourcentage)
      const hpText = `${boss.hp.toLocaleString('fr-FR')} / ${boss.maxHp.toLocaleString('fr-FR')}${B.world ? ` PV · ${pctW >= 10 ? pctW.toFixed(1) : pctW.toFixed(3)} %` : ''}`;
      ctx.strokeText(hpText, W / 2, y + bh / 2 + 1);
      ctx.fillStyle = '#fff';
      ctx.fillText(hpText, W / 2, y + bh / 2 + 1);
      ctx.restore();
    }

    /*
     * Donjon : fondu au noir quand les aventuriers sortent à droite, grand « SALLE X »,
     * puis retour de la lumière quand ils entrent par la gauche.
     */
    drawRoomTransition(dg) {
      const solo = this.frame && this.frame.solo;
      const S = solo ? Rules.EXPEDITION.stages : Rules.DUNGEON.stages;
      const st = dg.stageT + Math.min(0.06, (performance.now() - this.frameAt) / 1000);
      let black = 0;
      let showText = false;
      let room = dg.room;
      if (dg.stage === 'exit') black = Math.max(0, Math.min(1, (st - (S.exit - 1)) / 0.9));
      else if (dg.stage === 'dark') { black = 1; showText = true; room = dg.room + 1; }
      else if (dg.stage === 'enter') { black = Math.max(0, 1 - st / 0.8); showText = st < 0.8; }
      if (black <= 0) return;
      const ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${black})`;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      if (showText) {
        const k = dg.stage === 'dark' ? Math.min(1, st / 0.35) : 1;
        ctx.globalAlpha = black;
        ctx.translate(W / 2, H / 2);
        ctx.scale(0.7 + 0.3 * k, 0.7 + 0.3 * k);
        ctx.translate(-W / 2, -H / 2);
        if (solo) {
          this.title(`PROFONDEUR ${room}`, H / 2 - 20, 100, '#b98cff', '#7a3cff');
          let sub = room === 1 ? 'L\'expédition commence…' : 'Les monstres sont plus coriaces…';
          if (room % Rules.ELITE.every === 0) sub = '👑 Un chef rôde à cette profondeur !';
          this.title(sub, H / 2 + 60, 28, '#fff', '#b83cff');
          if (room % Rules.EXPEDITION.relicEvery === 0) this.title('🔮 Une relique t\'attend au bout de cet étage', H / 2 + 108, 22, '#ffd98a', '#ff9a00');
          ctx.restore();
          return;
        }
        this.title(`SALLE ${room}`, H / 2 - 20, 110, '#ffc21a', '#ff9a00');
        const zone = Rules.DUNGEON_THEMES[Rules.dungeonTheme(room)];
        const P = DUNGEON_PALETTES[Rules.dungeonTheme(room)];
        const newZone = room > 1 && room % 5 === 1;
        this.title(newZone ? `Nouvelle zone : ${zone.name}` : `— ${zone.name} —`, H / 2 - 105, newZone ? 30 : 22, `rgb(${P.glow})`, `rgb(${P.glow})`);
        const tier = Rules.dungeonReward(room);
        let sub = room === 1 ? 'Le raid commence !' : 'Les monstres sont plus nombreux et plus forts…';
        if (room % Rules.ELITE.every === 0) sub = '👑 Un chef garde cette salle !';
        this.title(sub, H / 2 + 60, 28, '#fff', '#b83cff');
        if (tier && tier.tier === room) {
          const gains = [tier.chests ? `${tier.chests} coffre${tier.chests > 1 ? 's' : ''}` : '', `${tier.xp} XP`, `${tier.gold} golds`].filter(Boolean).join(' · ');
          this.title(`🎁 Palier atteint : ${gains} pour tout le monde`, H / 2 + 110, 24, '#3ddc5a', '#3ddc5a');
        }
      }
      ctx.restore();
    }

    // Le Troll vaincu tremble et clignote, puis explose en laissant tomber coffres et golds.
    drawBossDeath(dt, t, d, fi) {
      const bd = this.bossDeath;
      if (!bd) return; // page ouverte après la fin : on ne rejoue pas l'animation
      const ctx = this.ctx;
      bd.t += dt;
      if (bd.t < BOSS_DEATH_T) {
        // animation de mort propre au boss (dying de 0 à 1), puis la lumière monte avant l'explosion
        const k = bd.t / BOSS_DEATH_T;
        const glowK = Math.max(0, (k - 0.7) / 0.3);
        const jx = (Math.random() - 0.5) * 8 * glowK;
        const jy = (Math.random() - 0.5) * 5 * glowK;
        const BD = BOSS_DRAW[fi.kind];
        drawMonster(ctx, d.x + jx, d.y - BD.lift + jy, fi, { scale: BD.scale, facing: d.facing, t, phase: 2, dying: k, flash: glowK && Math.sin(t / 40) > 0 ? 0.3 + glowK * 0.6 : 0 });
        if (glowK && Math.random() < 0.5) this.spark(d.x + (Math.random() - 0.5) * 80, d.y - 20 + (Math.random() - 0.5) * 60, '#ffe9a0', 2);
        // lumière qui grandit
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(d.x, d.y - 20, 4, d.x, d.y - 20, 60 + glowK * 140);
        g.addColorStop(0, `rgba(255,240,200,${glowK * 0.8})`);
        g.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(d.x, d.y - 20, 60 + glowK * 140, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        return;
      }
      if (!bd.exploded) {
        bd.exploded = true;
        this.shake = 1;
        this.blasts.push({ x: d.x, y: d.y - 20, r: 260, life: 0.5 });
        this.blasts.push({ x: d.x, y: d.y, r: 200, life: 0.6, color: 'dust' });
        for (const c of ['#ffe066', '#ff9a1f', '#ffffff', '#7ccf6a']) this.spark(d.x, d.y - 30, c, 45);
        if (window.Sound) Sound.play('bossExplode');
        // butin : coffres et pièces projetés, qui retombent et rebondissent au sol
        this.loot = [];
        for (let i = 0; i < 9; i++) this.loot.push(lootPiece('chest', d));
        for (let i = 0; i < 45; i++) this.loot.push(lootPiece('coin', d));
      }
      // éclair blanc juste après l'explosion
      if (bd.t < BOSS_DEATH_T + 0.3) {
        ctx.save();
        ctx.fillStyle = `rgba(255,255,255,${(BOSS_DEATH_T + 0.3 - bd.t) / 0.3 * 0.7})`;
        ctx.fillRect(-20, -20, W + 40, H + 40);
        ctx.restore();
      }
    }

    // Charge de rennes du Père Grokk : une harde traverse l'arène en 0,9 s le long de la bande annoncée
    drawReindeer(ctx) {
      const R = this.reindeer;
      if (!R) return;
      const k = (performance.now() - R.t0) / 900;
      if (k > 1.3) { this.reindeer = null; return; }
      const t = performance.now();
      for (let i = 0; i < 6; i++) {
        const lead = (k * 1.4 - i * 0.09);
        const x = R.dir > 0 ? -60 + lead * (W + 120) : W + 60 - lead * (W + 120);
        drawReindeerSprite(ctx, x, R.y - 6 + (i % 2) * 18 - 9, R.dir, t, i);
      }
    }

    drawLoot(dt) {
      const ctx = this.ctx;
      for (const p of this.loot || []) {
        if (!p.rest) {
          p.vy += 900 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          if (p.y >= p.ground) {
            p.y = p.ground;
            if (Math.abs(p.vy) < 90) { p.rest = true; p.vy = 0; p.vx = 0; p.vr = 0; }
            else { p.vy *= -0.45; p.vx *= 0.6; p.vr *= 0.5; }
          }
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.beginPath(); ctx.ellipse(0, p.ground - p.y + 6, p.kind === 'chest' ? 14 : 5, p.kind === 'chest' ? 4 : 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.rotate(p.rot);
        if (p.kind === 'chest') drawChestIcon(ctx, p.size);
        else {
          ctx.scale(Math.abs(Math.cos(p.spin += dt * 9)) * 0.8 + 0.2, 1);
          ctx.fillStyle = '#ffd23f';
          ctx.strokeStyle = '#a07000';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#fff3a0';
          ctx.fillRect(-1, -3, 2, 6);
        }
        ctx.restore();
      }
    }

    // ---------- Ultimes et potions ----------

    // Un ultime est lancé : annonce au-dessus du lanceur + effet propre à l'ultime.
    onUlt(e, from, byKey) {
      const U = Rules.ULTS[e.id];
      const dFrom = this.disp.get(e.from);
      this.floaters.push({ x: from.x, y: from.y - 92, text: `${U.icon} ${U.label.toUpperCase()}${e.enhanced ? ' ★' : ''}`, color: U.color, life: 2, size: e.enhanced ? 22 : 19 });
      this.spark(from.x, from.y - 20, U.color, 30);
      if (window.Sound) Sound.play('ult', e.id);
      const posOf = (key) => byKey.get(key);
      switch (e.id) {
        case 'perforante':
          this.beams.push({ path: e.path, width: e.width, color: U.color, t: 0, dur: 0.75 });
          break;
        case 'blizzard':
          this.blasts.push({ x: e.tx, y: e.ty, r: e.r, life: 0.7, color: 'ice' });
          this.spark(e.tx, e.ty, '#bdf0ff', 50);
          break;
        case 'execution':
          for (const h of e.hops || []) {
            this.spark(h.fx, h.fy - 10, '#7a6a9a', 20);
            this.spark(h.x, h.y - 10, '#ffd23f', 24);
            this.slashes.push({ x: h.x, y: h.y - 14, t: 0, color: U.color });
          }
          if (dFrom && e.hops && e.hops.length) { const last = e.hops[e.hops.length - 1]; dFrom.x = last.x; dFrom.y = last.y; }
          break;
        case 'priere':
        case 'chatiment':
          for (const key of e.targets || []) {
            const tg = posOf(key);
            if (tg) this.pillars.push({ x: tg.x, y: tg.y, t: 0, color: e.id === 'priere' ? '#fff3a0' : '#ffe27a', holy: e.id === 'priere' });
          }
          break;
        case 'rempart':
          for (const key of e.targets || []) { const tg = posOf(key); if (tg) this.pillars.push({ x: tg.x, y: tg.y, t: 0, color: '#ffd23f', holy: true }); }
          break;
        case 'pluie':
          this.floaters.push({ x: e.tx, y: e.ty - 20, text: '🏹🏹🏹', color: '#9be564', life: 1, size: 18 });
          break;
        default:
      }
    }

    // Effets visibles d'un combattant (fx) : sous lui (auras) ou par-dessus (gel, bouclier, tourbillon).
    drawFx(fi, x, y, t, layer) {
      if (!fi.fx) return;
      const ctx = this.ctx;
      const has = (k) => fi.fx.includes(k);
      ctx.save();
      if (layer === 'under') {
        const aura = (color, r) => {
          const g = ctx.createRadialGradient(x, y + 4, 4, x, y + 4, r);
          g.addColorStop(0, color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.ellipse(x, y + 8, r, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
        };
        if (has('potion_berserker')) aura('rgba(255,60,40,.55)', 34);
        if (has('potion_vie')) aura('rgba(80,255,120,.45)', 30);
        if (has('potion_ronces')) aura('rgba(190,80,255,.45)', 30);
        if (has('gold_aimant')) aura(`rgba(200,80,255,${0.35 + Math.sin(t / 90) * 0.15})`, 46);
        if (has('gold_etoile')) aura(`hsla(${(t / 4) % 360},100%,60%,.5)`, 36);
        if (has('curse')) aura(`rgba(120,20,200,${0.5 + Math.sin(t / 100) * 0.15})`, 32); // malédiction du Magicien
        if (has('potion_celerite')) aura('rgba(255,230,60,.45)', 30);
      } else {
        if (has('rempart') || has('potion_defense') || has('priere')) {
          ctx.strokeStyle = has('rempart') ? 'rgba(255,215,80,.85)' : 'rgba(95,211,255,.8)';
          ctx.fillStyle = has('rempart') ? 'rgba(255,215,80,.12)' : 'rgba(95,211,255,.1)';
          ctx.lineWidth = 2.5;
          ctx.shadowColor = ctx.strokeStyle;
          ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.arc(x, y - 10, 30 + Math.sin(t / 150) * 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        if (has('tourbillon')) {
          ctx.strokeStyle = 'rgba(255,90,90,.85)';
          ctx.lineWidth = 4;
          ctx.shadowColor = '#ff4d6d';
          ctx.shadowBlur = 12;
          const a0 = t / 70;
          for (let i = 0; i < 3; i++) {
            ctx.beginPath(); ctx.arc(x, y - 4, 46, a0 + i * 2.09, a0 + i * 2.09 + 1.1); ctx.stroke();
          }
        }
        if (has('stun')) {
          // étourdi : étoiles qui tournent au-dessus de la tête
          ctx.font = '13px "Segoe UI Emoji", sans-serif';
          ctx.textAlign = 'center';
          for (let i = 0; i < 3; i++) {
            const a = t / 160 + i * 2.09;
            ctx.fillText('⭐', x + Math.cos(a) * 16, y - 46 + Math.sin(a) * 5);
          }
        }
        if (has('slow')) {
          ctx.strokeStyle = 'rgba(140,210,255,.8)';
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.ellipse(x, y + 18, 20, 7, 0, 0, Math.PI * 2); ctx.stroke();
        }
        if (has('poison')) {
          ctx.fillStyle = 'rgba(120,230,90,.75)';
          for (let i = 0; i < 3; i++) {
            const k = ((t / 700) + i / 3) % 1;
            ctx.beginPath(); ctx.arc(x - 8 + i * 8, y - 20 - k * 26, 2.5 + k * 2, 0, Math.PI * 2); ctx.fill();
          }
        }
        if (has('saignement')) {
          ctx.fillStyle = 'rgba(220,30,50,.85)';
          for (let i = 0; i < 2; i++) {
            const k = ((t / 600) + i / 2) % 1;
            ctx.beginPath(); ctx.ellipse(x - 6 + i * 12, y - 10 + k * 26, 2, 3, 0, 0, Math.PI * 2); ctx.fill();
          }
        }
        if (has('venin') || has('bile')) {
          ctx.fillStyle = has('bile') ? 'rgba(170,230,60,.8)' : 'rgba(120,230,90,.75)';
          for (let i = 0; i < 3; i++) {
            const k = ((t / 650) + i / 3) % 1;
            ctx.beginPath(); ctx.arc(x - 8 + i * 8, y - 20 - k * 26, 2.5 + k * 2, 0, Math.PI * 2); ctx.fill();
          }
        }
        if (has('bile') || has('givre')) {
          ctx.strokeStyle = has('givre') ? 'rgba(160,230,255,.85)' : 'rgba(170,230,60,.8)';
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.ellipse(x, y + 18, 20, 7, 0, 0, Math.PI * 2); ctx.stroke();
        }
        if (has('toile')) {
          // fils de soie collés au héros
          ctx.strokeStyle = 'rgba(240,238,250,.8)';
          ctx.lineWidth = 1.2;
          for (let i = 0; i < 4; i++) {
            const a0 = i * 1.6 + 0.3;
            ctx.beginPath(); ctx.moveTo(x + Math.cos(a0) * 18, y + 8 + Math.sin(a0) * 10); ctx.quadraticCurveTo(x, y - 6, x - Math.cos(a0) * 16, y - 18 - Math.sin(a0) * 6); ctx.stroke();
          }
        }
        if (has('iceblock')) {
          // Gelé par la Liche : grand bloc de glace translucide qui scintille
          ctx.save();
          const g = ctx.createLinearGradient(x - 24, y - 56, x + 24, y + 22);
          g.addColorStop(0, 'rgba(225,250,255,.7)');
          g.addColorStop(0.5, 'rgba(140,215,255,.45)');
          g.addColorStop(1, 'rgba(90,170,230,.6)');
          ctx.fillStyle = g;
          ctx.strokeStyle = 'rgba(240,252,255,.95)';
          ctx.lineWidth = 2;
          ctx.shadowColor = '#9fe6ff';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(x - 24, y + 22); ctx.lineTo(x - 27, y - 30); ctx.lineTo(x - 14, y - 58); ctx.lineTo(x + 10, y - 60); ctx.lineTo(x + 27, y - 36); ctx.lineTo(x + 24, y + 22);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255,255,255,.7)';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(x - 16, y - 40); ctx.lineTo(x - 8, y - 10); ctx.moveTo(x + 6, y - 50); ctx.lineTo(x + 14, y - 24); ctx.stroke();
          const glint = (t / 900) % 1;
          ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - glint)})`;
          ctx.beginPath(); ctx.arc(x - 18 + glint * 36, y - 44 + glint * 50, 3, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        if (has('frozen')) {
          ctx.fillStyle = 'rgba(170,230,255,.45)';
          ctx.strokeStyle = 'rgba(230,250,255,.9)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x - 18, y + 20); ctx.lineTo(x - 22, y - 30); ctx.lineTo(x - 6, y - 46); ctx.lineTo(x + 14, y - 40); ctx.lineTo(x + 22, y - 10); ctx.lineTo(x + 18, y + 20);
          ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        if (has('potion_celerite')) {
          ctx.strokeStyle = 'rgba(255,230,90,.7)';
          ctx.lineWidth = 2;
          for (let i = 0; i < 3; i++) {
            const yy = y - 20 + i * 10;
            const off = (t / 6 + i * 13) % 26;
            ctx.beginPath(); ctx.moveTo(x - 26 - off, yy); ctx.lineTo(x - 16 - off, yy); ctx.stroke();
          }
        }
        if (has('potion_vie')) {
          ctx.fillStyle = 'rgba(120,255,150,.9)';
          ctx.font = '700 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('+', x + Math.sin(t / 200) * 14, y - 40 - ((t / 15) % 20));
        }
      }
      ctx.restore();
    }

    // Zones des ultimes : nuage de poison (au sol), météores et flèches qui tombent (en l'air).
    drawZones(zones, t, layer) {
      const ctx = this.ctx;
      for (const z of zones) {
        ctx.save();
        if (z.kind === 'poison' && layer === 'ground') {
          for (let i = 0; i < 4; i++) {
            const ox = Math.sin(t / 900 + i * 1.7) * z.r * 0.2;
            const oy = Math.cos(t / 1100 + i * 2.3) * z.r * 0.15;
            const g = ctx.createRadialGradient(z.x + ox, z.y + oy, 4, z.x + ox, z.y + oy, z.r * (0.7 + i * 0.1));
            g.addColorStop(0, `rgba(120,220,80,${0.32 * Math.min(1, z.p * 3)})`);
            g.addColorStop(1, 'rgba(80,160,40,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(z.x + ox, z.y + oy, z.r * (0.7 + i * 0.1), 0, Math.PI * 2); ctx.fill();
          }
        } else if (z.kind === 'meteor' && layer === 'air' && z.p >= 0) {
          ctx.strokeStyle = `rgba(255,80,30,${0.5 + Math.sin(t / 60) * 0.3})`;
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 6]);
          ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          const k2 = 1 - z.p;
          const mx = z.x + 300 * k2;
          const my = z.y - 560 * k2;
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(mx, my, 3, mx, my, 34);
          g.addColorStop(0, '#fff3b0'); g.addColorStop(0.4, '#ff8a1f'); g.addColorStop(1, 'rgba(255,40,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(mx, my, 34, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,140,40,.5)';
          ctx.lineWidth = 12;
          ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + 70, my - 130); ctx.stroke();
        } else if (z.kind === 'arrow' && layer === 'air' && z.p >= 0) {
          const ay = z.y - 260 * (1 - z.p);
          ctx.strokeStyle = '#e8d7b0';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(z.x + 6, ay - 22); ctx.lineTo(z.x, ay); ctx.stroke();
          ctx.fillStyle = '#d0d0e0';
          ctx.beginPath(); ctx.moveTo(z.x, ay + 2); ctx.lineTo(z.x - 3, ay - 5); ctx.lineTo(z.x + 4, ay - 4); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(0,0,0,.25)';
          ctx.beginPath(); ctx.ellipse(z.x, z.y, 6 * z.p, 2 * z.p, 0, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    // Flèche perforante (trajectoire lumineuse), colonnes de lumière (Prière, Châtiment) et entailles (Exécution).
    drawBeams(dt) {
      const ctx = this.ctx;
      for (const b of this.beams) {
        b.t += dt;
        const k = Math.min(1, b.t / (b.dur * 0.45));
        const fade = Math.max(0, 1 - Math.max(0, b.t - b.dur * 0.45) / (b.dur * 0.55));
        // longueur totale parcourue jusqu'ici
        const lens = [];
        let total = 0;
        for (let i = 1; i < b.path.length; i++) { const l = Math.hypot(b.path[i].x - b.path[i - 1].x, b.path[i].y - b.path[i - 1].y); lens.push(l); total += l; }
        let left = total * k;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.lineCap = 'round';
        ctx.strokeStyle = b.color;
        ctx.shadowColor = b.color;
        ctx.shadowBlur = 20;
        ctx.lineWidth = b.width;
        ctx.beginPath();
        ctx.moveTo(b.path[0].x, b.path[0].y - 12);
        let head = b.path[0];
        for (let i = 1; i < b.path.length && left > 0; i++) {
          const seg = Math.min(left, lens[i - 1]);
          const r = seg / lens[i - 1];
          head = { x: b.path[i - 1].x + (b.path[i].x - b.path[i - 1].x) * r, y: b.path[i - 1].y + (b.path[i].y - b.path[i - 1].y) * r };
          ctx.lineTo(head.x, head.y - 12);
          left -= seg;
        }
        ctx.stroke();
        ctx.lineWidth = b.width * 0.35;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.restore();
      }
      this.beams = this.beams.filter((b) => b.t < b.dur);

      for (const p of this.pillars) {
        p.t += dt;
        const a = Math.max(0, 1 - p.t / 0.9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(p.x, 0, p.x, p.y);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(1, p.color);
        ctx.globalAlpha = a * 0.8;
        ctx.fillStyle = g;
        const wdt = p.holy ? 34 : 18;
        ctx.fillRect(p.x - wdt / 2, 0, wdt, p.y + 10);
        ctx.restore();
      }
      this.pillars = this.pillars.filter((p) => p.t < 0.9);

      for (const s of this.slashes) {
        s.t += dt;
        const a = Math.max(0, 1 - s.t / 0.4);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = '#fff';
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 14;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(s.x - 22, s.y - 18); ctx.lineTo(s.x + 22, s.y + 18); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(s.x + 22, s.y - 18); ctx.lineTo(s.x - 22, s.y + 18); ctx.stroke();
        ctx.restore();
      }
      this.slashes = this.slashes.filter((s) => s.t < 0.4);
    }

    // Cadre du HUD : fond sombre avec une barre néon à gauche.
    hudBox(x, y, w, h, color) {
      const ctx = this.ctx;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 5, 28, .72)';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.fillRect(x, y, 3, h);
      ctx.restore();
    }

    // Annonces de séries (une à la fois, au centre en haut).
    drawAnnounces(dt) {
      const a = this.announces[0];
      if (!a) return;
      a.age += dt;
      a.life -= dt;
      const pop = a.age < 0.18 ? 0.6 + (a.age / 0.18) * 0.6 : 1.2 - Math.min(0.2, (a.age - 0.18) * 1.2);
      const ctx = this.ctx;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a.life * 2));
      ctx.translate(W / 2, 140);
      ctx.scale(pop, pop);
      ctx.translate(-W / 2, -140);
      this.title(a.text, 130, 64, a.color, a.color);
      this.title(a.sub, 190, a.subSize || 30, '#ffffff');
      ctx.restore();
      if (a.life <= 0) this.announces.shift();
    }

    // Récompense de victoire (la même pour tous : les combats sont équilibrés au lancement, pas les gains).
    winRewardText(r) {
      const m = this.queue && this.queue.event === 'double' ? 2 : 1;
      const W = Rules.REWARDS.win;
      return `+${W.xp * m} XP · +${W.gold * m} golds · ${W.chests * m} coffres`;
    }

    // Position dans le repère de l'arène (1280 × 720) d'un clic, même si l'image est réduite ou bordée (object-fit)
    toArena(e) {
      const r = this.canvas.getBoundingClientRect();
      const s = Math.min(r.width / W, r.height / H) || 1;
      return { x: (e.clientX - r.left - (r.width - W * s) / 2) / s, y: (e.clientY - r.top - (r.height - H * s) / 2) / s };
    }

    pollCardAt(e) {
      if (!this.pollHit) return null;
      const p = this.toArena(e);
      return this.pollHit.rects.find((c) => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) || null;
    }

    onCanvasMove(e) {
      const c = this.voteEnabled ? this.pollCardAt(e) : null;
      this.pollHover = c ? c.id : null;
      this.canvas.style.cursor = c ? 'pointer' : '';
    }

    // Clic (ou toucher) sur une carte du sondage : on vote sans quitter l'arène
    onCanvasClick(e) {
      const c = this.pollCardAt(e);
      if (!c) return;
      const key = this.pollHit.key;
      if (!this.voteEnabled || !this.onVote) {
        this.voteNotice = { text: '🔑 Connecte-toi sur le site pour voter ici en un clic', until: performance.now() + 3000 };
        return;
      }
      this.myVote = { key, id: c.id };
      if (window.Sound) Sound.play('reward');
      Promise.resolve(this.onVote(c.id, this.pollHit.kind || 'poll')).then(() => {
        this.voteNotice = { text: '✅ Vote enregistré ! Tu peux changer d\'avis jusqu\'à la fin', until: performance.now() + 2500, color: '#9fffb0' };
      }).catch((err) => {
        this.myVote = null;
        this.voteNotice = { text: '⚠️ ' + (err && err.message ? err.message : 'Vote impossible'), until: performance.now() + 3000, color: '#ff8fa3' };
      });
    }

    myKey() {
      return this.opts.me ? this.opts.me() : this.meKey;
    }

    // Rectangle aux coins arrondis (chemin seul)
    rr(x, y, w, h, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    /*
     * Encart personnel, en bas à droite : le portrait, la vie et la barre d'ultime de TON personnage (pour le retrouver
     * dans la mêlée), sa potion, ses effets (gel, cocon, renfort) ; « K.O. » / retour au combat ; au Tournoi, l'attente
     * de son match ou l'élimination.
     */
    drawMyHud(t, dt) {
      const key = this.myKey();
      const f = this.frame;
      const q = this.queue;
      if (!key || !f || !q || q.phase !== 'battle') return;
      const fi = f.fighters.find((x) => x.key === key);
      const part = (q.participants || []).find((p) => p.key === key);
      if (!fi && !part) return; // pas dans cette partie
      const p = fi || part;
      const ctx = this.ctx;
      const ci = Rules.CLASS_INFO[p.cls];
      const accent = (fi && fi.spec && fi.spec.color) || (ci ? ci.color : '#29e7ff');
      const PW = 352;
      const PH = 104;
      const x0 = W - PW - 16;
      const y0 = H - PH - 16;
      // État affiché lissé : la vie descend en douceur, avec une traînée blanche des dégâts récents
      const st = this.myHudState && this.myHudState.key === key ? this.myHudState : (this.myHudState = { key, hp: 1, trail: 1, st: 0 });
      const ratio = fi ? Math.max(0, Math.min(1, fi.hp / fi.maxHp)) : 0;
      st.hp += (ratio - st.hp) * Math.min(1, dt * 12);
      st.trail = ratio > st.trail ? ratio : st.trail + (ratio - st.trail) * Math.min(1, dt * 2.2);
      st.st += (((fi && fi.st) || 0) - st.st) * Math.min(1, dt * 10);
      ctx.save();
      // Cadre
      ctx.shadowColor = accent; ctx.shadowBlur = 18;
      this.rr(x0, y0, PW, PH, 14);
      const bg = ctx.createLinearGradient(x0, y0, x0, y0 + PH);
      bg.addColorStop(0, 'rgba(26,16,60,.92)'); bg.addColorStop(1, 'rgba(10,6,28,.92)');
      ctx.fillStyle = bg; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2; ctx.strokeStyle = accent; ctx.stroke();
      // Liseré néon en haut
      const sh = ctx.createLinearGradient(x0, 0, x0 + PW, 0);
      sh.addColorStop(0, 'rgba(41,231,255,0)'); sh.addColorStop(0.5, 'rgba(41,231,255,.9)'); sh.addColorStop(1, 'rgba(255,63,216,0)');
      ctx.fillStyle = sh; ctx.fillRect(x0 + 18, y0, PW - 36, 2);
      // Portrait
      const dead = fi ? !fi.alive : true;
      this.drawMedal(x0 + 52, y0 + PH / 2, 36, p, { grey: dead ? 1 : 0, ring: dead ? undefined : accent });
      // Nom, classe, niveau
      const tx = x0 + 102;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      let name = p.name;
      while (name.length > 4 && ctx.measureText(name).width > 150) name = name.slice(0, -2) + '…';
      ctx.fillText(name, tx, y0 + 24);
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = accent;
      ctx.textAlign = 'right';
      ctx.fillText(`${fi && fi.spec ? fi.spec.icon + ' ' + fi.spec.spec : ci ? ci.icon + ' ' + ci.label : ''} · Niv. ${p.level}`, x0 + PW - 14, y0 + 23);
      ctx.textAlign = 'left';
      const bw = PW - 102 - 16;
      if (!fi) {
        // Tournoi : pas dans l'arène en ce moment
        const T = q.tourney;
        const out = T && T.rounds.flat().some((m) => (m.out || []).includes(key));
        ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = out ? '#ff8fa3' : '#ffd98a';
        ctx.fillText(T ? (out ? '❌ Éliminé du tournoi' : '⏳ En attente de ton match') : '💀 K.O.', tx, y0 + 58);
        ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#cfc6ff';
        ctx.fillText(T ? (out ? 'Merci d\'avoir combattu !' : 'Regarde l\'arbre : ton tour arrive') : 'Tu es tombé dans une salle précédente', tx, y0 + 80);
        ctx.restore();
        return;
      }
      // Barre de vie
      const hy = y0 + 34;
      const hh = 20;
      this.rr(tx, hy, bw, hh, 6); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill();
      ctx.save();
      this.rr(tx, hy, bw, hh, 6); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(tx, hy, bw * st.trail, hh); // traînée des dégâts
      const hpCol = st.hp > 0.5 ? ['#3ddc5a', '#1f9e3a'] : st.hp > 0.25 ? ['#ffc21a', '#d48a00'] : ['#ff4d6d', '#b81c3c'];
      const hg = ctx.createLinearGradient(0, hy, 0, hy + hh);
      hg.addColorStop(0, hpCol[0]); hg.addColorStop(1, hpCol[1]);
      ctx.fillStyle = hg; ctx.fillRect(tx, hy, bw * st.hp, hh);
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(tx, hy, bw * st.hp, hh / 2.4);
      if (st.hp <= 0.25 && fi.alive) { ctx.fillStyle = `rgba(255,0,40,${0.15 + Math.sin(t / 120) * 0.12})`; ctx.fillRect(tx, hy, bw, hh); }
      ctx.restore();
      this.rr(tx, hy, bw, hh, 6); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)';
      const hpText = `❤️ ${Math.max(0, Math.round(fi.hp))} / ${fi.maxHp}`;
      ctx.strokeText(hpText, tx + bw / 2, hy + hh / 2 + 1); ctx.fillStyle = '#fff'; ctx.fillText(hpText, tx + bw / 2, hy + hh / 2 + 1);
      // Barre d'ultime
      const uy = hy + hh + 8;
      const uh = 12;
      const U = fi.ult && Rules.ULTS[fi.ult];
      this.rr(tx, uy, bw, uh, 5); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill();
      if (U) {
        const ready = st.st >= 0.99;
        ctx.save();
        this.rr(tx, uy, bw, uh, 5); ctx.clip();
        const ug = ctx.createLinearGradient(tx, 0, tx + bw, 0);
        ug.addColorStop(0, '#2a7bff'); ug.addColorStop(1, ready ? '#9ff6ff' : '#29e7ff');
        ctx.fillStyle = ug; ctx.fillRect(tx, uy, bw * st.st, uh);
        if (ready) { ctx.fillStyle = `rgba(255,255,255,${0.2 + Math.sin(t / 90) * 0.15})`; ctx.fillRect(tx, uy, bw, uh); }
        ctx.restore();
        if (ready) { ctx.save(); ctx.shadowColor = '#29e7ff'; ctx.shadowBlur = 12 + Math.sin(t / 80) * 6; this.rr(tx, uy, bw, uh, 5); ctx.strokeStyle = '#9ff6ff'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore(); }
        ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)';
        const ut = `${U.icon} ${U.label}${ready ? ' · PRÊT !' : ` · ${Math.floor(st.st * 100)} %`}`;
        ctx.strokeText(ut, tx + bw / 2, uy + uh / 2 + 1); ctx.fillStyle = ready ? '#ffffff' : '#d6f7ff'; ctx.fillText(ut, tx + bw / 2, uy + uh / 2 + 1);
      } else {
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = 'rgba(207,198,255,.55)';
        ctx.fillText('Pas encore d\'ultime (arbre de compétences)', tx + bw / 2, uy + uh / 2 + 1);
      }
      // Petites étiquettes : potion, kills, effets
      const tags = [];
      if (fi.potion && Rules.CONSUMABLES[fi.potion]) tags.push(Rules.CONSUMABLES[fi.potion].icon + ' prête');
      if (fi.kills) tags.push(`⚔️ ${fi.kills}`);
      if (fi.score !== undefined) tags.push(`👑 ${fi.score} pts`);
      if (fi.gold !== undefined) tags.push(`🪙 ${fi.gold}`);
      if (fi.ice !== undefined) tags.push(`🧊 ${Math.ceil(fi.ice)} s`);
      if (fi.cocooned) tags.push('🕸️ cocon');
      if (fi.boost) tags.push(`⬆️ ×${String(fi.boost).replace('.', ',')}`);
      ctx.textAlign = 'left';
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#cfc6ff';
      ctx.fillText(tags.join('   '), tx, y0 + PH - 12);
      // K.O.
      if (!fi.alive) {
        this.rr(x0, y0, PW, PH, 14); ctx.fillStyle = 'rgba(20,0,8,.55)'; ctx.fill();
        ctx.textAlign = 'center';
        ctx.font = '900 30px Orbitron, "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.strokeText('K.O.', x0 + PW / 2 + 30, y0 + PH / 2 - 6); ctx.fillStyle = '#ff4d6d'; ctx.fillText('K.O.', x0 + PW / 2 + 30, y0 + PH / 2 - 6);
        if (fi.respawn !== undefined) {
          ctx.font = '800 14px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = '#9ff6ff';
          ctx.fillText(`↻ retour dans ${Math.ceil(fi.respawn)} s`, x0 + PW / 2 + 30, y0 + PH / 2 + 22);
        }
      }
      ctx.restore();
    }

    // ---------- Tournoi ----------

    tourneyPlayer(key) {
      return (this.queue && this.queue.participants || []).find((p) => p.key === key) || null;
    }

    tourneyName(key) {
      const p = this.tourneyPlayer(key);
      return p ? p.name : '?';
    }

    // Bandeau pendant un match : tour, adversaires, temps restant (la zone se referme à 30 s).
    drawTourneyHud(f, t) {
      const ctx = this.ctx;
      const T = this.queue && this.queue.tourney;
      const cur = T && T.rounds.flat().find((m) => m.id === (f.tourney.stage === 'fight' ? f.tourney.match : f.tourney.last && f.tourney.last.id));
      const round = cur ? Number(cur.id.split('m')[0].slice(1)) : 0;
      this.hudBox(16, 16, 270, 64, '#ffb84d');
      ctx.font = '900 21px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffb84d';
      ctx.fillText(`🏆 ${Rules.tourneyRoundName(T && T.rounds[round] ? T.rounds[round].length : 1)}`, 30, 40);
      ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
      if (f.tourney.stage === 'fight') {
        const left = Math.ceil(f.tourney.left);
        ctx.fillStyle = f.storm && f.storm.active ? '#d49bff' : '#cfc6ff';
        ctx.fillText(`⏱ ${left} s${f.storm && f.storm.active ? '  ⚡ la zone se referme' : ''}`, 30, 66);
      } else {
        ctx.fillStyle = '#cfc6ff';
        ctx.fillText(`${(T ? T.rounds.flat().filter((m) => m.winner).length : 0)} / ${T ? T.rounds.flat().length : 0} matchs joués`, 30, 66);
      }
      // Adversaires du match en cours, en haut au centre
      if (cur && f.tourney.stage !== 'bracket') {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '900 24px Orbitron, "Segoe UI", system-ui, sans-serif';
        const text = cur.slots.map((k) => this.tourneyName(k)).join('  ⚔  ');
        const w = Math.min(W - 620, ctx.measureText(text).width + 40);
        this.hudBox(W / 2 - w / 2, 14, w, 40, '#ffb84d');
        ctx.fillStyle = '#fff';
        ctx.fillText(text, W / 2, 42, w - 24);
        ctx.restore();
      }
      return 88;
    }

    /*
     * Disposition de l'arbre, de bas en haut : les joueurs du premier tour sur la ligne du bas, chaque match au-dessus
     * de ses deux (ou trois) entrées, la finale tout en haut. Renvoie les positions des feuilles et des matchs.
     */
    tourneyLayout(T, top) {
      const leaves = T.rounds[0].flatMap((m) => m.slots);
      const n = Math.max(1, leaves.length);
      const gap = Math.min(130, (W - 100) / n);
      const yLeaf = H - 110;
      const rowH = (yLeaf - top) / T.rounds.length;
      const R = Math.max(13, Math.min(30, gap * 0.36));
      const pos = { leaf: {}, node: {}, R, gap, yLeaf };
      leaves.forEach((k, i) => { pos.leaf[k] = { x: W / 2 + (i - (n - 1) / 2) * gap, y: yLeaf }; });
      T.rounds.forEach((r, ri) => r.forEach((m) => {
        const kids = ri === 0 ? m.slots.map((k) => pos.leaf[k]) : m.from.map((id) => pos.node[id]);
        pos.node[m.id] = { x: kids.reduce((a, c) => a + c.x, 0) / kids.length, y: yLeaf - (ri + 1) * rowH, kids };
      }));
      return pos;
    }

    // Médaillon : la tête du joueur dans un cercle (grisée s'il est éliminé).
    drawMedal(x, y, R, p, o = {}) {
      const ctx = this.ctx;
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fillStyle = o.out ? '#2a2733' : '#1d1440';
      ctx.fill();
      if (p) {
        ctx.save();
        ctx.clip();
        if (o.grey) ctx.filter = `grayscale(${o.grey}) brightness(${1 - 0.35 * o.grey})`;
        const s = R / 13;
        drawFighter(ctx, x, y + 16 * s + R * 0.22, p, { scale: s });
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(207,198,255,.45)';
        ctx.font = `900 ${Math.round(R)}px "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('?', x, y + 1);
      }
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.lineWidth = o.ring ? 4 : 3;
      ctx.strokeStyle = o.ring || (o.grey ? `rgba(130,125,145,${0.5 + 0.5 * o.grey})` : '#ffc21a');
      ctx.stroke();
      ctx.restore();
    }

    /*
     * Arbre du tournoi : chaque joueur est dessiné à l'endroit le plus haut qu'il a atteint ; le vainqueur du dernier
     * match monte (animation) et le perdant reste sur place, grisé. Le prochain match clignote.
     */
    drawTourneyBracket(t, ft, o = {}) {
      const T = this.queue && this.queue.tourney;
      if (!T) return;
      const ctx = this.ctx;
      ctx.fillStyle = o.result ? 'rgba(8,4,20,.82)' : 'rgba(8,4,20,.78)';
      ctx.fillRect(0, 0, W, H);
      const top = o.result ? 205 : 235;
      const L = this.tourneyLayout(T, top);
      const now = performance.now();
      const last = ft && ft.last;
      if (last && this.tourneyAnimId !== last.id) { this.tourneyAnimId = last.id; this.tourneyAnimAt = now; }
      const p = last ? Math.min(1, (now - (this.tourneyAnimAt || now)) / 1300) : 1;
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const all = T.rounds.flat();
      const byId = Object.fromEntries(all.map((m) => [m.id, m]));
      const outKeys = new Set(all.flatMap((m) => m.out));
      // Où se trouve chaque joueur (le plus haut atteint), et d'où il vient
      const where = {};
      const from = {};
      for (const k of Object.keys(L.leaf)) where[k] = L.leaf[k];
      for (const m of all) if (m.winner) { from[m.winner] = where[m.winner]; where[m.winner] = L.node[m.id]; }
      // Noms des tours, à gauche
      ctx.save();
      ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      T.rounds.forEach((r, ri) => {
        const y = L.node[r[0].id].y;
        ctx.fillStyle = 'rgba(255,184,77,.75)';
        ctx.fillText(Rules.tourneyRoundName(r.length).toUpperCase(), 14, y + 4);
      });
      ctx.restore();
      // Traits : du joueur (ou du match précédent) jusqu'au match
      const pending = ft && ft.stage === 'bracket' ? ft.match : null;
      for (const m of all) {
        const node = L.node[m.id];
        const ri = Number(m.id.split('m')[0].slice(1));
        const childKeys = ri === 0 ? m.slots : m.from.map((id) => byId[id].winner);
        node.kids.forEach((c, i) => {
          const k = childKeys[i];
          const won = m.winner && k === m.winner;
          const lost = m.winner && k !== m.winner;
          const animating = last && last.id === m.id && p < 1;
          ctx.save();
          ctx.lineWidth = won ? 4 : 2.5;
          ctx.strokeStyle = won ? (animating ? `rgba(255,194,26,${0.25 + 0.75 * ease})` : '#ffc21a') : lost ? 'rgba(120,115,135,.55)' : m.id === pending ? `rgba(255,184,77,${0.5 + Math.sin(t / 160) * 0.3})` : 'rgba(170,150,255,.35)';
          const midY = (c.y + node.y) / 2;
          ctx.beginPath();
          ctx.moveTo(c.x, c.y - L.R);
          ctx.lineTo(c.x, midY);
          ctx.lineTo(node.x, midY);
          ctx.lineTo(node.x, node.y + L.R);
          ctx.stroke();
          ctx.restore();
        });
      }
      // Matchs pas encore joués : un « ? » (le prochain clignote)
      for (const m of all) {
        const node = L.node[m.id];
        const isFinal = m === T.rounds[T.rounds.length - 1][0];
        const R = isFinal ? L.R * 1.5 : L.R;
        if (!m.winner || (last && last.id === m.id && p < 1)) {
          const ring = m.id === pending ? `rgba(255,184,77,${0.6 + Math.sin(t / 140) * 0.4})` : 'rgba(170,150,255,.5)';
          this.drawMedal(node.x, node.y, R, null, { ring });
        }
        if (isFinal) {
          ctx.save();
          ctx.font = `${Math.round(R * 1.1)}px "Segoe UI Emoji", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('👑', node.x, node.y - R - R * 0.35);
          ctx.restore();
        }
      }
      // Places laissées vides par ceux qui sont montés plus haut : un cercle en pointillés
      const passed = Object.keys(L.leaf).filter((k) => where[k] !== L.leaf[k]).map((k) => L.leaf[k])
        .concat(all.filter((m) => m.winner && where[m.winner] !== L.node[m.id]).map((m) => L.node[m.id]));
      for (const pt of passed) {
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = 'rgba(255,194,26,.45)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, L.R * 0.8, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // Les joueurs, à leur place
      const champion = T.rounds[T.rounds.length - 1][0].winner;
      for (const k of Object.keys(L.leaf)) {
        const pl = this.tourneyPlayer(k) || { name: '?', look: {} };
        let pt = where[k];
        let grey = outKeys.has(k) ? 1 : 0;
        if (last && p < 1) {
          if (k === last.winner && from[k]) pt = { x: from[k].x + (pt.x - from[k].x) * ease, y: from[k].y + (pt.y - from[k].y) * ease };
          if (last.out.includes(k)) grey = ease;
        }
        const isTop = k === champion && (!last || last.winner !== k || p >= 1);
        const R = isTop ? L.R * 1.5 : L.R;
        const pulse = isTop ? 1 + Math.sin(t / 250) * 0.04 : 1;
        this.drawMedal(pt.x, pt.y, R * pulse, pl, { grey, ring: isTop ? '#ffe27a' : undefined });
      }
      // Noms sous la ligne des joueurs (sur deux lignes en quinconce si l'arbre est serré)
      const tight = L.gap < 74;
      ctx.save();
      ctx.font = `700 ${tight ? 11 : 13}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      Object.keys(L.leaf).forEach((k, i) => {
        const pl = this.tourneyPlayer(k);
        let name = pl ? pl.name : '?';
        const maxW = tight ? L.gap * 1.9 : L.gap - 6;
        while (name.length > 3 && ctx.measureText(name).width > maxW) name = name.slice(0, -2) + '…';
        const y = L.yLeaf + L.R + 14 + (tight && i % 2 ? 16 : 0);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,.85)';
        ctx.strokeText(name, L.leaf[k].x, y);
        ctx.fillStyle = outKeys.has(k) ? '#8d88a0' : '#fff';
        ctx.fillText(name, L.leaf[k].x, y);
      });
      ctx.restore();
      if (o.result) return;
      // Titre : prochain match
      const next = pending && byId[pending];
      this.title('🏆 TOURNOI', 46, 40, '#ffb84d', '#ff9a00');
      if (next) {
        const ri = Number(next.id.split('m')[0].slice(1));
        const names = next.slots.map((k) => this.tourneyName(k)).join('  ⚔  ');
        this.title(`${Rules.tourneyRoundName(T.rounds[ri].length)} · prochain match dans ${Math.ceil(ft.left)} s`, 92, 20, '#cfc6ff');
        this.title(names, 128, 30, '#fff', '#ff3fd8');
      }
    }

    // Fin du tournoi : l'arbre complet, le champion tout en haut, les gains et les paris.
    drawTourneyResult(t, r) {
      const f = this.frame;
      this.drawTourneyBracket(t, { last: f && f.tourney ? f.tourney.last : null, stage: 'ended' }, { result: true });
      const s = 1 + Math.sin(t / 300) * 0.03;
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(W / 2, 46); ctx.scale(s, s); ctx.translate(-W / 2, -46);
      this.title(`🏆 ${r.winner.name.toUpperCase()} REMPORTE LE TOURNOI 🏆`, 46, 40, '#ffc21a', '#ff9a00');
      ctx.restore();
      const g = Rules.tourneyReward(r.winner.wins, true);
      this.title(`${r.winner.wins} victoire${r.winner.wins > 1 ? 's' : ''} · +${g.xp} XP · +${g.gold} golds · +${g.chests} coffres`, 92, 22, '#cfc6ff');
      const br = this.queue.bets && this.queue.bets.lastResult;
      if (br) {
        const text = br.refund
          ? `💰 Personne n'avait parié sur le champion : ${br.pool} golds remboursés`
          : `💰 ${br.winners > 1 ? br.winners + ' parieurs se partagent' : '1 parieur remporte'} ${br.distributed} golds !`;
        this.label(text, W / 2, H - 16, 18, '#ffb000');
      }
    }

    drawResult(t) {
      const r = this.queue && this.queue.result;
      if (!r) return;
      if (r.solo) { this.drawSoloResult(t, r); return; }
      if (r.mode === 'worldboss') { this.drawWorldBossResult(t, r); return; }
      if (r.mode === 'boss' || r.mode === 'dungeon' || r.mode === 'rush') { this.drawCoopResult(t, r); return; }
      if (r.mode === 'clans') { this.drawClansResult(t, r); return; }
      if (r.mode === 'gold') { this.drawGoldResult(t, r); return; }
      if (r.mode === 'tourney') { this.drawTourneyResult(t, r); return; }
      const koth = r.mode === 'koth';
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.fillRect(0, 0, W, H);
      if (r.winner) {
        const s = 1 + Math.sin(t / 300) * 0.03;
        ctx.save();
        ctx.translate(W / 2, 150);
        ctx.scale(s, s);
        ctx.translate(-W / 2, -150);
        this.title(this.queue.training ? '🏋️ FIN DE L\'ENTRAÎNEMENT' : koth ? '👑 ROI DE LA COLLINE 👑' : '🏆 VICTOIRE ROYALE 🏆', 150, 56, '#ffc21a', '#ff9a00');
        ctx.restore();
        this.title(r.winner.name, 240, 64, '#fff', '#ff3fd8');
        this.title(this.queue.training
          ? `remporte le duel en ${formatCountdown(r.duration * 1000)} · aucune récompense en entraînement`
          : `${koth ? `${r.winner.score} points · ` : ''}${r.winner.kills} kill(s) · ${this.winRewardText(r)}`, 305, 24, '#cfc6ff');
        const fighter = this.frame && this.frame.fighters.find((f) => f.key === r.winner.key);
        if (fighter) drawFighter(ctx, W / 2, 420, fighter, { scale: 3, bob: Math.sin(t / 300) * 4, swing: (Math.sin(t / 500) + 1) / 2 });
      }
      const top = r.ranking.slice(1, 6);
      top.forEach((p, i) => {
        this.label(`#${p.rank}  ${p.name}  —  ${koth ? `${p.score} pts · ` : ''}${p.kills} kill(s)`, W / 2, 540 + i * 30, 18, '#ddd');
      });
      const br = this.queue.bets && this.queue.bets.lastResult;
      if (br) {
        const text = br.refund
          ? `💰 Personne n'avait parié sur le gagnant : ${br.pool} golds remboursés`
          : `💰 ${br.winners > 1 ? br.winners + ' parieurs se partagent' : '1 parieur remporte'} ${br.distributed} golds !`;
        this.label(text, W / 2, 700, 20, '#ffb000');
      }
    }

    // Expédition (mode Solo) : profondeur, reliques ramassées, gains déjà assurés.
    drawExpeditionHud(f, clock) {
      const ctx = this.ctx;
      const dg = f.dungeon;
      this.hudBox(16, 16, 270, 96, '#9b59ff');
      ctx.font = '900 26px Orbitron, "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#c9a8ff';
      ctx.fillText(`🕳️ Profondeur ${Math.max(1, dg.room)}`, 30, 44);
      ctx.font = '700 16px "Segoe UI", system-ui, sans-serif';
      const rw = f.solo.reward;
      ctx.fillStyle = '#3ddc5a';
      if (f.solo.training) { ctx.fillStyle = '#ffd98a'; ctx.fillText('🏋️ Entraînement : sans récompense', 30, 72); } else ctx.fillText(rw ? `🎁 ${rw.gold} golds · ${rw.xp} XP${rw.chests ? ` · ${rw.chests} 🎁` : ''}${f.solo.keys ? ` · ${f.solo.keys} 🗝️` : ''}` : '🎁 Nettoie un étage pour gagner', 30, 72);
      ctx.fillStyle = dg.enraged ? '#ff8fa3' : '#cfc6ff';
      ctx.fillText(`${clock}${f.solo.speed > 1 ? `  ⏩ ×${f.solo.speed}` : ''}${dg.enraged ? '  😡' : ''}`, 30, 98);
      let y = 120;
      const relics = dg.relics || [];
      if (relics.length) {
        const counts = {};
        for (const id of relics) counts[id] = (counts[id] || 0) + 1;
        const ids = Object.keys(counts);
        this.hudBox(16, y, 270, 14 + Math.ceil(ids.length / 6) * 36, '#ffd98a');
        ctx.font = '24px "Segoe UI Emoji", "Segoe UI", sans-serif';
        ids.forEach((id, i) => {
          const x = 30 + (i % 6) * 42;
          const yy = y + 34 + Math.floor(i / 6) * 36;
          ctx.fillText(Rules.RELICS[id].icon, x, yy);
          if (counts[id] > 1) { ctx.font = '800 12px "Segoe UI", sans-serif'; ctx.fillStyle = '#ffd98a'; ctx.fillText('×' + counts[id], x + 22, yy + 4); ctx.font = '24px "Segoe UI Emoji", "Segoe UI", sans-serif'; }
        });
        y += 18 + Math.ceil(ids.length / 6) * 36;
      }
      return y;
    }

    drawSoloResult(t, r) {
      const ctx = this.ctx;
      let a = 1;
      if (r.mode === 'boss' && r.victory && this.bossDeath) a = Math.max(0, Math.min(1, (this.bossDeath.t - BOSS_DEATH_T - 1.5) / 0.6));
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(0,0,0,.62)';
      ctx.fillRect(0, 0, W, H);
      const s = 1 + Math.sin(t / 300) * 0.03;
      ctx.save();
      ctx.translate(W / 2, 140); ctx.scale(s, s); ctx.translate(-W / 2, -140);
      if (r.solo === 'expedition') {
        this.title(`🕳️ PROFONDEUR ${r.depth} ATTEINTE`, 140, 56, '#c9a8ff', '#7a3cff');
      } else if (r.solo === 'rush') {
        this.title(`💀 BOSS RUSH : ${r.rush.killed} BOSS VAINCU${r.rush.killed > 1 ? 'S' : ''}`, 140, 52, r.rush.killed ? '#ffc21a' : '#ff4d6d', '#ff2a2a');
      } else {
        const short = (Rules.bossInfo(r.boss.id) || Rules.BOSS).short.toUpperCase();
        if (r.victory) this.title(`🏆 ${short} EST VAINCU ! 🏆`, 140, 56, '#ffc21a', '#ff9a00');
        else this.title(`💀 ${short} A GAGNÉ…`, 140, 56, '#ff4d6d', '#ff2a2a');
      }
      ctx.restore();
      let sub;
      if (r.solo === 'expedition') {
        sub = r.abandoned ? 'Tu es remonté à la surface avec ton butin.' : `Tombé à la profondeur ${r.room} après ${formatCountdown(r.duration * 1000)}.`;
      } else if (r.solo === 'rush') {
        const icons = r.rush.defeated.map((id) => (Rules.bossInfo(id) || Rules.BOSS).icon).join(' ');
        sub = r.abandoned ? `Run abandonnée. ${icons}` : `${icons}${icons ? '  ·  ' : ''}${Rules.bossInfo(r.boss.id).short} t'a arrêté en ${formatCountdown(r.duration * 1000)}.`;
      } else {
        const D = Rules.BOSS_CHALLENGE[r.difficulty];
        sub = r.victory
          ? `Défi ${D.label} ${D.icon} réussi en ${formatCountdown(r.duration * 1000)} !`
          : r.abandoned ? 'Tu as abandonné le défi.' : `Il lui restait ${Math.round((r.boss.hp / r.boss.maxHp) * 100)} % de vie (${D.label}).`;
      }
      this.title(sub, 220, 26, '#fff', '#b83cff');
      if (r.training) {
        this.title('🏋️ Entraînement : aucune récompense, aucune énergie dépensée', 290, 24, '#ffd98a', '#ff9a00');
      } else if (r.reward) {
        const gains = [r.reward.chests ? `+${r.reward.chests} coffre${r.reward.chests > 1 ? 's' : ''}` : '', `+${r.reward.xp} XP`, `+${r.reward.gold} golds`, r.keys ? `+${r.keys} 🗝️ Clé${r.keys > 1 ? "s" : ""} de boss` : ""].filter(Boolean).join(' · ');
        this.title(`🎁 ${gains}`, 290, 34, '#3ddc5a', '#3ddc5a');
      } else {
        this.title(r.solo === 'expedition' ? 'Aucun étage nettoyé : pas de butin cette fois.' : 'Pas de récompense cette fois. Retente ta chance !', 290, 24, '#cfc6ff', '#b83cff');
      }
      if (r.relics && r.relics.length) {
        this.title('Reliques de l\'expédition', 370, 22, '#ffd98a', '#ff9a00');
        ctx.font = '34px "Segoe UI Emoji", "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        const n = r.relics.length;
        r.relics.forEach((id, i) => ctx.fillText(Rules.RELICS[id].icon, W / 2 + (i - (n - 1) / 2) * 46, 420));
      }
      const hero = this.frame && this.frame.fighters.find((x) => x.kind === 'player');
      if (hero) drawFighter(ctx, W / 2, 560, { ...hero }, { scale: 2.6, bob: Math.sin(t / 300) * 4, swing: (Math.sin(t / 500) + 1) / 2 });
      ctx.restore();
    }

    // Écran de fin des modes coopératifs : victoire / défaite commune, récompense et meilleurs combattants.
    // Fin d'un mini-jeu de Looteur-Party : podium (ou médaille de l'équipe en coopération) et classement
    drawPartyResult(t, r) {
      if (!r || r.mode !== 'party') return;
      const ctx = this.ctx;
      const G = Rules.PARTY.games[r.game];
      const byKey = new Map((this.frame.fighters || []).map((f) => [f.key, f]));
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.68)';
      ctx.fillRect(0, 0, W, H);
      this.title(`🎉 ${G.icon} ${G.label.toUpperCase()} : TERMINÉ !`, 70, 40, G.color, '#ff7ad9');
      if (r.coop) {
        const M = Rules.PARTY.medals[r.coop.medal];
        this.title(`${M.icon} MÉDAILLE ${M.label.toUpperCase()}`, 160, 54, r.coop.medal === 'or' ? '#ffd23f' : r.coop.medal === 'argent' ? '#e0e6ff' : r.coop.medal === 'bronze' ? '#e09a5a' : '#cfc6ff', '#ff7ad9');
        this.title(r.game === 'cuisine' ? `${r.coop.served} plats servis · ${r.coop.score} points` : `Château à ${r.coop.value} % · ${r.coop.kills} monstres repoussés`, 230, 26, '#fff', '#b83cff');
        const rw = Rules.partyReward(1, r.coop.medal);
        this.title(`🎁 Pour toute l'équipe : +${rw.xp} XP · +${rw.gold} golds${rw.chests ? ` · +${rw.chests} coffre${rw.chests > 1 ? 's' : ''}` : ''}`, 285, 22, '#3ddc5a', '#3ddc5a');
      } else {
        // podium
        const podium = [[1, 640, 300], [2, 440, 340], [3, 840, 360]];
        for (const [rank, x, y] of podium) {
          const rows = r.ranking.filter((p) => p.rank === rank);
          if (!rows.length) continue;
          ctx.fillStyle = ['#ffd23f', '#d8deea', '#d89a5a'][rank - 1];
          ctx.fillRect(x - 80, y, 160, H - y - 150);
          this.label(['🥇', '🥈', '🥉'][rank - 1], x, y + 30, 34, '#000');
          rows.slice(0, 3).forEach((row, i) => {
            const f = byKey.get(row.key);
            const px = x + (i - (Math.min(3, rows.length) - 1) / 2) * 50;
            if (f && window.drawFighter) drawFighter(ctx, px, y - 34, f, { scale: 1.3, facing: 1 });
            this.label(`${row.name}`, px, y - 92 - (i % 2) * 18, 16, '#fff');
          });
        }
      }
      // classement complet
      const unit = G.survival ? ' s' : ' pts';
      const list = r.ranking.slice(0, 8);
      list.forEach((row, i) => this.label(`${row.rank}. ${row.name}${row.ball ? ' 🦔' : ''} — ${row.score}${unit}`, i < 4 ? 400 : 880, 600 + (i % 4) * 26, 17, row.rank === 1 ? '#ffe27a' : '#ddd'));
      ctx.restore();
    }

    // Fin d'une partie de World Boss : PV arrachés, vie restante du Père Grokk, meilleurs dégâts
    drawWorldBossResult(t, r) {
      const ctx = this.ctx;
      const w = r.world;
      const fmt = (n) => Math.round(n).toLocaleString('fr-FR');
      // GROKK.EXE tombe : on regarde sa chute avant d'afficher les résultats
      const a = w.defeated && this.bossDeath ? Math.max(0, Math.min(1, (this.bossDeath.t - BOSS_DEATH_T - 1.5) / 0.6)) : 1;
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(0, 0, W, H);
      const s = 1 + Math.sin(t / 300) * 0.03;
      ctx.save(); ctx.translate(W / 2, 130); ctx.scale(s, s); ctx.translate(-W / 2, -130);
      if (w.defeated) this.title('🎄 GROKK.EXE EST TOMBÉ ! 🎄', 130, 52, '#ffd34a', '#ff9a00');
      else this.title(`👾 ${fmt(w.dealt)} PV ARRACHÉS À GROKK.EXE !`, 130, 46, '#7dff9a', '#1fae4f');
      ctx.restore();
      const pct = (w.endHp / w.maxHp) * 100;
      this.title(w.defeated ? 'Tous ceux qui l\'ont combattu reçoivent leurs récompenses uniques !' : `Il lui reste ${fmt(w.endHp)} PV (${pct >= 10 ? pct.toFixed(1) : pct.toFixed(3)} %) : on remet ça à la prochaine partie !`, 205, 24, '#fff', '#b83cff');
      if (r.reward) this.title(`🎁 Pour TOUS les participants : +${r.reward.chests} coffre · +${r.reward.xp} XP · +${r.reward.gold} golds`, 260, 26, '#3ddc5a', '#3ddc5a');
      // dernier mot de GROKK.EXE
      if (r.taunt) this.label(`👾 « ${Rules.glitchText(r.taunt, 0.06, seeded(Math.floor(t / 140)))} »`, W / 2, 300, 18, '#7dff9a', '"Courier New", monospace');
      this.title('⚔️ Meilleurs dégâts à GROKK.EXE', 338, 24, '#ffc21a', '#ff9a00');
      r.ranking.slice(0, 5).forEach((p, i) => {
        const medal = ['🥇', '🥈', '🥉'][i] || `#${i + 1}`;
        this.label(`${medal}  ${p.name}  —  ${fmt(p.dealt)} PV${p.alive ? '' : '  ☠'}`, W / 2, 375 + i * 32, 19, i === 0 ? '#ffe27a' : '#ddd');
      });
      ctx.restore();
    }

    drawCoopResult(t, r) {
      const ctx = this.ctx;
      // Victoire contre le boss : on laisse d'abord l'explosion et la pluie de butin se jouer.
      let a = 1;
      if (r.mode === 'boss' && r.victory && this.bossDeath) a = Math.max(0, Math.min(1, (this.bossDeath.t - BOSS_DEATH_T - 1.5) / 0.6));
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(0, 0, W, H);
      const s = 1 + Math.sin(t / 300) * 0.03;
      ctx.save();
      ctx.translate(W / 2, 130);
      ctx.scale(s, s);
      ctx.translate(-W / 2, -130);
      if (r.mode === 'rush') {
        const k = r.rush.killed;
        this.title(`💀 FIN DU BOSS RUSH : ${k} BOSS VAINCU${k > 1 ? 'S' : ''}`, 130, 50, k ? '#ffc21a' : '#ff4d6d', k ? '#ff9a00' : '#ff2a2a');
      } else if (r.mode === 'boss') {
        const short = (Rules.bossInfo(r.boss.id) || Rules.BOSS).short.toUpperCase();
        const RD = r.difficulty && Rules.BOSS_RAID_DIFF[r.difficulty];
        if (RD) this.label(`${RD.icon} ${RD.label.toUpperCase()}${r.victory ? ` · récompense ×${String(RD.reward).replace('.', ',')}` : ''}`, W / 2, 182, 20, '#ffd98a');
        if (r.victory) this.title(`🏆 ${short} EST VAINCU ! 🏆`, 130, 54, '#ffc21a', '#ff9a00');
        else this.title(`💀 ${short} A GAGNÉ…`, 130, 54, '#ff4d6d', '#ff2a2a');
      } else {
        this.title(`🏰 FIN DU RAID : SALLE ${r.room}`, 130, 54, '#5fd3ff', '#29e7ff');
      }
      ctx.restore();

      let sub;
      if (r.mode === 'rush') {
        const icons = r.rush.defeated.map((id) => (Rules.bossInfo(id) || Rules.BOSS).icon).join(' ');
        sub = r.rush.killed ? `${icons}  ·  ${Rules.bossInfo(r.boss.id).short} a fini par avoir raison de l'équipe en ${formatCountdown(r.duration * 1000)}.` : `${Rules.bossInfo(r.boss.id).short} a écrasé l'équipe dès le premier combat…`;
      } else if (r.mode === 'boss') {
        sub = r.victory
          ? `Victoire collective en ${formatCountdown(r.duration * 1000)} !`
          : `Il lui restait ${Math.round((r.boss.hp / r.boss.maxHp) * 100)} % de vie. Personne ne gagne de récompense.`;
      } else {
        sub = r.room > 1 ? `${r.room - 1} salle${r.room > 2 ? 's' : ''} nettoyée${r.room > 2 ? 's' : ''} avant la chute de l'équipe.` : 'L\'équipe est tombée dès la première salle…';
      }
      this.title(sub, 205, 26, '#fff', '#b83cff');
      if (r.reward) {
        const gains = [r.reward.chests ? `+${r.reward.chests} coffre${r.reward.chests > 1 ? 's' : ''}` : '', `+${r.reward.xp} XP`, `+${r.reward.gold} golds`].filter(Boolean).join(' · ');
        this.title(`🎁 Pour TOUS les participants : ${gains}`, 265, 28, '#3ddc5a', '#3ddc5a');
      } else if (r.mode === 'dungeon') {
        this.title('Il faut atteindre la salle 5 pour décrocher une récompense.', 265, 24, '#cfc6ff', '#b83cff');
      }
      this.title(`+${Rules.COOP_PARTICIPATION.xp} XP de participation pour chacun`, 312, 20, '#cfc6ff', '#29e7ff');

      // Meilleurs combattants (dégâts infligés)
      this.title('⚔️ Meilleurs dégâts', 380, 24, '#ffc21a', '#ff9a00');
      r.ranking.slice(0, 5).forEach((p, i) => {
        const medal = ['🥇', '🥈', '🥉'][i] || `#${i + 1}`;
        this.label(`${medal}  ${p.name}  —  ${p.dealt.toLocaleString('fr-FR')} dégâts · ${p.kills} kill(s)${p.alive ? '' : '  ☠'}`, W / 2, 425 + i * 32, 19, i === 0 ? '#ffe27a' : '#ddd');
      });
      ctx.restore();
    }
  }

  window.ArenaView = ArenaView;
})();

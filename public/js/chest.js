/*
 * Ouverture de coffre : clics répétés, lumières qui changent de teinte,
 * particules, sons synthétisés, puis révélation des objets.
 */
(function () {
  const GLOW = {
    commun: '#ffffff', peu_commun: '#3ddc5a', rare: '#3b8bff', epique: '#b14dff', legendaire: '#ff9a1f', dore: '#ffd23f',
  };

  // Sons : voir js/sound.js
  const sfx = {
    hit: (n) => Sound.play('chestHit', n),
    tier: (r) => Sound.play('chestTier', r),
    burst: (r) => Sound.play('chestBurst', r),
    card: (r) => Sound.play('chestCard', r),
  };

  // ---------- Particules ----------
  class Particles {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.list = [];
      this.running = false;
      window.addEventListener('resize', () => this.resize());
      this.resize();
    }
    resize() {
      this.canvas.width = window.innerWidth * devicePixelRatio;
      this.canvas.height = window.innerHeight * devicePixelRatio;
    }
    spawn(x, y, color, count, power = 1) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = (2 + Math.random() * 7) * power;
        this.list.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2 * power,
          life: 1, decay: 0.012 + Math.random() * 0.02, size: 2 + Math.random() * 4 * power,
          color: Math.random() < 0.25 ? '#ffffff' : color, star: Math.random() < 0.3,
        });
      }
      if (!this.running) { this.running = true; requestAnimationFrame(() => this.step()); }
    }
    step() {
      const { ctx } = this;
      const dpr = devicePixelRatio;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (const p of this.list) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.vx *= 0.985; p.life -= p.decay;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        if (p.star) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.life * 6);
          ctx.fillRect(-p.size, -0.8, p.size * 2, 1.6);
          ctx.fillRect(-0.8, -p.size, 1.6, p.size * 2);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0, p.size * p.life), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      this.list = this.list.filter((p) => p.life > 0);
      if (this.list.length) requestAnimationFrame(() => this.step());
      else { this.running = false; ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); }
    }
  }

  // Coffre en bois (normal) ou coffre doré (gold : or massif, bandes d'argent, gemmes serties)
  const CHEST_SVG = (u, gold = false) => `
  <svg viewBox="0 0 210 170">
    <defs>
      <linearGradient id="wood${u}" x1="0" x2="0" y1="0" y2="1">
        ${gold ? '<stop offset="0" stop-color="#ffe680"/><stop offset=".55" stop-color="#e8a817"/><stop offset="1" stop-color="#9a6206"/>'
          : '<stop offset="0" stop-color="#9a5a2c"/><stop offset="1" stop-color="#5c3216"/>'}
      </linearGradient>
      <linearGradient id="woodLid${u}" x1="0" x2="0" y1="0" y2="1">
        ${gold ? '<stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffcf3a"/><stop offset="1" stop-color="#b8780b"/>'
          : '<stop offset="0" stop-color="#b56d38"/><stop offset="1" stop-color="#7a4520"/>'}
      </linearGradient>
      <linearGradient id="metal${u}" x1="0" x2="1">
        ${gold ? '<stop offset="0" stop-color="#8f9bb0"/><stop offset=".5" stop-color="#ffffff"/><stop offset="1" stop-color="#8f9bb0"/>'
          : '<stop offset="0" stop-color="#a88a2a"/><stop offset=".5" stop-color="#ffe27a"/><stop offset="1" stop-color="#a88a2a"/>'}
      </linearGradient>
    </defs>
    <rect class="seam" x="12" y="62" width="186" height="10" rx="3" fill="var(--glow)" opacity="0"/>
    <g class="body">
      <rect x="10" y="70" width="190" height="95" rx="8" fill="url(#wood${u})" stroke="#2b160a" stroke-width="3"/>
      <line x1="10" y1="100" x2="200" y2="100" stroke="#4a280f" stroke-width="2"/>
      <line x1="10" y1="132" x2="200" y2="132" stroke="#4a280f" stroke-width="2"/>
      <rect x="30" y="70" width="16" height="95" fill="url(#metal${u})" stroke="#5a4510" stroke-width="1.5"/>
      <rect x="164" y="70" width="16" height="95" fill="url(#metal${u})" stroke="#5a4510" stroke-width="1.5"/>
      <rect x="10" y="150" width="190" height="15" rx="6" fill="url(#metal${u})" stroke="#5a4510" stroke-width="1.5"/>
    </g>
    <g class="lid">
      <path d="M10 72 L10 40 Q10 8 105 8 Q200 8 200 40 L200 72 Z" fill="url(#woodLid${u})" stroke="#2b160a" stroke-width="3"/>
      <path d="M30 72 L30 20 Q38 12 46 11 L46 72 Z" fill="url(#metal${u})" stroke="#5a4510" stroke-width="1.5"/>
      <path d="M164 11 Q172 12 180 20 L180 72 L164 72 Z" fill="url(#metal${u})" stroke="#5a4510" stroke-width="1.5"/>
      <rect x="10" y="62" width="190" height="10" fill="url(#metal${u})" stroke="#5a4510" stroke-width="1.5"/>
      <rect x="90" y="56" width="30" height="34" rx="5" fill="url(#metal${u})" stroke="#5a4510" stroke-width="2"/>
      <circle cx="105" cy="70" r="5" fill="#2b160a"/>
      <rect x="103" y="72" width="4" height="10" fill="#2b160a"/>
      ${gold ? `<circle cx="38" cy="38" r="5" fill="#ff2d55" stroke="#fff" stroke-width="1.2"/><circle cx="172" cy="38" r="5" fill="#29e7ff" stroke="#fff" stroke-width="1.2"/>
        <polygon points="105,16 112,26 105,36 98,26" fill="#3dff8a" stroke="#fff" stroke-width="1.2"/>
        <circle cx="70" cy="30" r="2" fill="#fff"/><circle cx="140" cy="24" r="2.2" fill="#fff"/>` : ''}
    </g>
    ${gold ? `<g class="gems"><circle cx="38" cy="118" r="5" fill="#b14dff" stroke="#fff" stroke-width="1.2"/><circle cx="172" cy="118" r="5" fill="#ff9a1f" stroke="#fff" stroke-width="1.2"/>
      <circle cx="105" cy="128" r="6" fill="#ff2d55" stroke="#fff" stroke-width="1.4"/></g>` : ''}
    <g class="cracks" stroke="var(--glow)" stroke-width="2.5" fill="none" stroke-linecap="round" style="filter:drop-shadow(0 0 4px var(--glow))">
      <polyline class="crack" points="60,80 70,95 64,108 76,124"/>
      <polyline class="crack" points="150,30 140,44 148,55"/>
      <polyline class="crack" points="130,90 120,104 132,118 124,140"/>
      <polyline class="crack" points="60,25 72,40 66,52"/>
      <polyline class="crack" points="95,110 105,122 98,138"/>
      <polyline class="crack" points="185,95 176,110 186,126"/>
      <polyline class="crack" points="22,90 30,104 22,116"/>
      <polyline class="crack" points="105,18 112,30 104,42"/>
    </g>
  </svg>`;

  let uid = 0;

  class ChestOpener {
    constructor() {
      const el = document.createElement('div');
      el.className = 'chest-overlay';
      el.innerHTML = `
        <canvas class="particles"></canvas>
        <div class="flash"></div>
        <div class="chest-clicks"></div>
        <div class="chest-stage">
          <div class="chest-rays"></div>
          <div class="chest-glow"></div>
          <div class="chest">${CHEST_SVG(++uid)}</div>
        </div>
        <div class="chest-hint"></div>
        <div class="gold-title">✨ COFFRE DORÉ ✨<small>3 objets légendaires garantis</small></div>
        <div class="reveal"></div>
        <div class="reveal-actions">
          <button class="gold next">Ouvrir le suivant</button>
          <button class="secondary close">Fermer</button>
        </div>
        <button class="secondary small mute" style="position:absolute;top:16px;right:16px"></button>`;
      document.body.appendChild(el);
      this.el = el;
      this.chestEl = el.querySelector('.chest');
      this.rays = el.querySelector('.chest-rays');
      this.glow = el.querySelector('.chest-glow');
      this.counter = el.querySelector('.chest-clicks');
      this.hint = el.querySelector('.chest-hint');
      this.flashEl = el.querySelector('.flash');
      this.revealEl = el.querySelector('.reveal');
      this.actions = el.querySelector('.reveal-actions');
      this.stage = el.querySelector('.chest-stage');
      this.particles = new Particles(el.querySelector('.particles'));
      this.bindChest();

      this.golden = false;
      this.chestEl.addEventListener('pointerdown', (e) => { e.preventDefault(); this.click(); });
      el.querySelector('.close').onclick = () => this.close();
      el.querySelector('.next').onclick = () => this.onNext && this.onNext();
      Sound.bindToggle(el.querySelector('.mute'));
      document.addEventListener('keydown', (e) => {
        if (!this.el.classList.contains('open')) return;
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          if (this.result && !this.done) this.click();
          // Coffre ouvert : Espace / Entrée ouvre le suivant, s'il en reste
          else if (this.done && this.actions.classList.contains('show') && this.hasNext && this.onNext) this.onNext();
        }
        if (e.code === 'Escape' && this.done) this.close();
      });
    }

    // Éléments du coffre affiché (refaits quand on passe du coffre normal au coffre doré)
    bindChest() {
      this.cracks = [...this.el.querySelectorAll('.crack')];
      this.seam = this.el.querySelector('.seam');
      this.lid = this.el.querySelector('.lid');
    }

    /*
     * result = { items, bestRarity, clicks, golden? } (golden : coffre doré, ouverture spéciale)
     * opts = { remaining, onNext, onClose, instant } — instant : « Passer l'animation », le loot s'affiche tout de suite
     */
    show(result, opts = {}) {
      clearTimeout(this.burstTimer);
      this.result = result;
      this.hasNext = opts.remaining > 0;
      this.clicks = 0;
      this.done = false;
      this.onNext = opts.onNext;
      this.onClose = opts.onClose;
      const golden = !!result.golden;
      if (golden !== this.golden) {
        this.golden = golden;
        this.chestEl.innerHTML = CHEST_SVG(++uid, golden);
        this.bindChest();
      }
      this.el.classList.toggle('golden', golden);
      this.tier = golden ? 'dore' : 'commun';
      this.setGlow(this.tier, golden ? 0.3 : 0);
      this.chestEl.classList.remove('burst');
      this.chestEl.style.display = '';
      this.stage.style.display = '';
      this.lid.style.transform = '';
      this.cracks.forEach((c) => { c.style.opacity = 0; });
      this.seam.setAttribute('opacity', 0);
      this.counter.textContent = '';
      this.hint.textContent = golden ? 'Un coffre doré ! Clique encore et encore ! (ou Espace)' : 'Clique sur le coffre ! (ou Espace)';
      this.revealEl.innerHTML = '';
      this.revealEl.classList.remove('show');
      this.actions.classList.remove('show');
      const next = this.el.querySelector('.next');
      next.style.display = opts.remaining > 0 ? '' : 'none';
      next.textContent = `Ouvrir le suivant (${opts.remaining} restant${opts.remaining > 1 ? 's' : ''})`;
      this.el.classList.add('open');
      this.rays.style.opacity = 0.15;
      if (opts.instant) this.revealNow();
    }

    // Sans animation : pas de clics, les objets apparaissent d'un coup.
    revealNow() {
      const { bestRarity, items } = this.result;
      this.done = true;
      this.hint.textContent = '';
      this.counter.textContent = '';
      this.stage.style.display = 'none';
      this.setGlow(bestRarity, 0.6);
      sfx.burst(bestRarity);
      this.revealEl.innerHTML = items.map((it) => itemHtml(it, '', window.ZL_CLASS)).join('');
      this.revealEl.classList.add('show');
      [...this.revealEl.children].forEach((card) => card.classList.add('in'));
      this.actions.classList.add('show');
    }

    setGlow(rarity, intensity) {
      const c = GLOW[rarity];
      this.el.style.setProperty('--glow', c);
      this.chestEl.style.setProperty('--glowSize', 6 + intensity * 30 + 'px');
      this.glow.style.opacity = 0.25 + intensity * 0.6;
      this.glow.style.transform = `scale(${1 + intensity * 0.6})`;
      this.rays.style.opacity = 0.15 + intensity * 0.75;
    }

    center() {
      const r = this.chestEl.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    click() {
      if (!this.result || this.done) return;
      this.clicks += 1;
      const need = this.result.clicks;
      // La lumière suit le nombre de clics : blanc, vert (4), bleu (6), violet (11), orange (21).
      // Coffre doré : or, puis orange, puis blanc éclatant, avec un palier tous les 6 clics.
      const tier = this.golden ? ['dore', 'legendaire', 'dore', 'commun'][Math.min(3, Math.floor(this.clicks / 7))]
        : Rules.chestLightRarity(this.clicks);
      const progress = this.clicks / need;
      const intensity = Math.min(1, 0.15 + this.clicks / 30 + progress * 0.25);
      this.setGlow(tier, intensity);

      if (tier !== this.tier || (this.golden && this.clicks % 6 === 0)) {
        this.tier = tier;
        this.flash();
        sfx.tier(this.golden ? 'legendaire' : tier);
        const c = this.center();
        this.particles.spawn(c.x, c.y, GLOW[tier], this.golden ? 110 : 60, this.golden ? 1.8 : 1.4);
      }

      this.counter.textContent = this.clicks;
      this.counter.classList.remove('pop');
      void this.counter.offsetWidth;
      this.counter.classList.add('pop');
      setTimeout(() => this.counter.classList.remove('pop'), 100);

      this.chestEl.style.setProperty('--s', 3 + Math.min(this.clicks, 30) * 0.5);
      this.chestEl.classList.remove('shake');
      void this.chestEl.offsetWidth;
      this.chestEl.classList.add('shake');

      const shown = Math.ceil(progress * this.cracks.length);
      this.cracks.forEach((c, i) => { c.style.opacity = i < shown ? 1 : 0; });
      this.seam.setAttribute('opacity', Math.min(1, progress * 1.2));
      this.lid.style.transform = `translateY(${-progress * 4}px)`;

      const c = this.center();
      this.particles.spawn(c.x, c.y - 20, GLOW[tier], (8 + this.clicks) * (this.golden ? 1.6 : 1), 0.7 + progress * (this.golden ? 1 : 0.6));
      if (this.golden) this.particles.spawn(c.x, c.y - 20, '#ffd23f', 6, 1.2);
      sfx.hit(this.clicks);

      if (this.clicks >= need) this.burst();
    }

    flash() {
      this.flashEl.classList.remove('go');
      void this.flashEl.offsetWidth;
      this.flashEl.classList.add('go');
    }

    burst() {
      this.done = true;
      const { bestRarity, items } = this.result;
      const c = this.center();
      this.hint.textContent = '';
      this.flash();
      sfx.burst(bestRarity);
      this.lid.style.transition = 'transform .5s cubic-bezier(.2,.8,.2,1)';
      this.lid.style.transform = 'translate(0,-120px) rotate(-25deg)';
      this.chestEl.classList.add('burst');
      this.particles.spawn(c.x, c.y, GLOW[bestRarity], 220, 2.2);
      setTimeout(() => this.particles.spawn(c.x, c.y, '#ffffff', 80, 1.6), 120);
      if (this.golden) {
        // triple éclair, explosion d'or et pluie de pièces sur tout l'écran
        setTimeout(() => { this.flash(); sfx.burst('legendaire'); this.particles.spawn(c.x, c.y, '#ffd23f', 320, 2.8); }, 260);
        setTimeout(() => { this.flash(); this.particles.spawn(c.x, c.y, '#ffffff', 160, 2.4); }, 520);
        for (let i = 0; i < 14; i++) setTimeout(() => this.particles.spawn(Math.random() * window.innerWidth, -10, '#ffd23f', 14, 0.6), 200 + i * 90);
      }

      this.burstTimer = setTimeout(() => {
        this.stage.style.display = 'none';
        this.lid.style.transition = '';
        this.counter.textContent = '';
        this.revealEl.innerHTML = items.map((it) => itemHtml(it, '', window.ZL_CLASS)).join('');
        this.revealEl.classList.add('show');
        const cards = [...this.revealEl.children];
        cards.forEach((card, i) => {
          setTimeout(() => {
            card.classList.add('in');
            sfx.card(items[i].rarity);
            const r = card.getBoundingClientRect();
            const idx = Rules.RARITIES.indexOf(items[i].rarity);
            if (idx >= 1) this.particles.spawn(r.left + r.width / 2, r.top + r.height / 2, GLOW[items[i].rarity], 30 * idx, 1 + idx * 0.2);
          }, 250 + i * 380);
        });
        setTimeout(() => this.actions.classList.add('show'), 250 + cards.length * 380);
      }, this.golden ? 1100 : 550);
    }

    close() {
      this.el.classList.remove('open');
      this.result = null;
      if (this.onClose) this.onClose();
    }
  }

  window.ChestOpener = ChestOpener;
  window.ZLParticles = Particles;
})();

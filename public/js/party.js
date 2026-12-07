/*
 * Looteur-Party, côté joueur (fiche personnage) : quand un mini-jeu commence et que le joueur y participe, une fenêtre
 * de jeu s'ouvre par-dessus la page. Elle dessine sa vue (PartyDraw, son personnage mis en avant, zoom du Tapis trieur)
 * et envoie ses commandes au serveur par le socket `party:in` ({ mx, my, a }) : ZQSD / WASD / flèches pour la direction,
 * Espace / E / Entrée pour l'action (a = nombre d'appuis), ou les boutons tactiles (joystick + bouton d'action).
 * Party.init(socket, () => me) ; Party.peek() pour les tests navigateur.
 * Utilise les globales : Rules, PartyDraw, canvasScale, GameScreen (facultatif).
 */
(function () {
  let socket = null;
  let getMe = () => null;
  let frame = null;
  let renderer = null;
  let el = null;
  let canvas = null;
  let hidden = false; // fenêtre réduite par le joueur
  let endedAt = 0;
  const keys = new Set();
  const touch = { mx: 0, my: 0 };
  let presses = 0;
  let lastSent = { mx: 9, my: 9, a: -1, at: 0 };
  let raf = 0;
  let last = 0;

  const myKey = () => { const me = getMe(); return me ? 'u' + me.id : null; };
  // (Tournoi Looteur-Party : la fenêtre reste ouverte entre deux mini-jeux et pendant la cérémonie)
  const isTour = (f) => !!(f && f.mode === 'partytour' && f.ptour);
  const inGame = (f) => f && ((f.party && f.mode === 'party') || isTour(f)) && (f.fighters || []).some((x) => x.key === myKey());
  const keepOpen = () => (isTour(frame) ? 40000 : 9000); // ms après la fin (cérémonie : les résultats et l'acclamation)
  let cer = null; // dessin de la cérémonie du tournoi

  function build() {
    el = document.createElement('div');
    el.className = 'party-ov';
    el.innerHTML = `<div class="party-box">
        <div class="party-head"><b id="party-title">🎉 Looteur-Party</b><span class="muted" id="party-help"></span>
          <button type="button" class="small" id="party-fs" title="Plein écran (F)">⛶ Plein écran</button>
          <button type="button" class="small secondary" id="party-min">Réduire</button></div>
        <div class="party-stage" id="party-stage">
          <canvas id="party-cv" class="fs-canvas" width="1280" height="720"></canvas>
          <button type="button" class="party-fs-exit" id="party-fs-exit" title="Quitter le plein écran">✕</button>
          <div class="party-pad">
            <div class="party-stick" id="party-stick"><i></i></div>
            <button type="button" class="party-act" id="party-act">ACTION</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(el);
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'party-back';
    back.id = 'party-back';
    back.textContent = '🎉 Revenir au mini-jeu';
    document.body.appendChild(back);
    canvas = el.querySelector('#party-cv');
    el.querySelector('#party-min').onclick = () => { if (HAS_GS()) GameScreen.exit(stageEl()); hidden = true; sync(); };
    // plein écran (PC et téléphone) : le jeu prend tout l'écran, les commandes tactiles restent par-dessus
    el.querySelector('#party-fs').onclick = () => toggleFs();
    el.querySelector('#party-fs-exit').onclick = () => { if (HAS_GS()) GameScreen.exit(stageEl()); };
    canvas.addEventListener('dblclick', () => toggleFs());
    back.onclick = () => { hidden = false; sync(); };
    el.querySelector('#party-act').addEventListener('pointerdown', (e) => { e.preventDefault(); presses += 1; send(true); });
    // joystick tactile
    const stick = el.querySelector('#party-stick');
    const knob = stick.querySelector('i');
    const move = (e) => {
      const r = stick.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      touch.mx = Math.abs(dx) > 0.2 ? dx : 0;
      touch.my = Math.abs(dy) > 0.2 ? dy : 0;
      knob.style.transform = `translate(${dx * 30}px, ${dy * 30}px)`;
    };
    stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); move(e); });
    stick.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') move(e); });
    const release = () => { touch.mx = 0; touch.my = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);
  }

  const HAS_GS = () => typeof GameScreen !== 'undefined'; // (const global de common.js : pas sur window)
  const stageEl = () => el && el.querySelector('#party-stage');
  function toggleFs() { if (HAS_GS() && el) GameScreen.toggle(stageEl(), canvas); }

  function sync() {
    if (!el) return;
    if (frame && frame.party) {
      const G = Rules.PARTY.games[frame.party.game];
      const T = isTour(frame) ? frame.ptour : null;
      el.querySelector('#party-title').textContent = T ? `🎊 Tournoi ${T.index + 1}/${T.order.length} · ${G.icon} ${G.label}` : `🎉 ${G.icon} ${G.label}`;
      el.querySelector('#party-help').textContent = `🎮 ${G.controls}`;
    } else if (isTour(frame)) {
      el.querySelector('#party-title').textContent = frame.ptour.ceremony ? '🎭 Tournoi Looteur-Party : la cérémonie des boss' : '🎊 Tournoi Looteur-Party';
      el.querySelector('#party-help').textContent = frame.ptour.ceremony ? '🤞 Pourvu que les boss t\'épargnent…' : '🤫 Les points restent secrets jusqu\'à la cérémonie';
    }
    const active = inGame(frame) && (frame.phase === 'battle' || Date.now() - endedAt < keepOpen());
    el.classList.toggle('open', active && !hidden);
    document.getElementById('party-back').classList.toggle('show', active && hidden);
    document.body.classList.toggle('party-on', active && !hidden);
    if (active && !raf) { last = 0; raf = requestAnimationFrame(loop); }
    if (!active) { keys.clear(); release(); if (HAS_GS() && GameScreen.active === stageEl()) GameScreen.exit(stageEl()); }
    // musique des mini-jeux (Aquatic Race) tant qu'on joue
    const playing = inGame(frame) && frame.phase === 'battle';
    if (window.Sound && Sound.music) {
      const tour = isTour(frame);
      if (tour && window.PartyTour) PartyTour.music(active ? frame : null); // (roulement de tambour, puis l'acclamation)
      if (playing && !music && !(tour && frame.ptour.ceremony)) { music = true; Sound.music.start(0.3, 'party'); }
      if (!playing && music && !(tour && active)) { music = false; Sound.music.stop(); if (window.PartyTour) PartyTour.music(null); }
    }
  }
  let music = false;
  function release() { touch.mx = 0; touch.my = 0; }

  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '') || (e.target && e.target.isContentEditable);
  const DIRS = { z: [0, -1], w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], q: [-1, 0], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
  function onKey(e, down) {
    if (!el || !el.classList.contains('open') || typing(e)) return;
    const k = e.key.toLowerCase();
    if (DIRS[k]) { e.preventDefault(); if (down) keys.add(k); else keys.delete(k); send(); return; }
    if (k === ' ' || k === 'e' || k === 'enter') { e.preventDefault(); if (down && !e.repeat) { presses += 1; send(true); } return; }
    if (k === 'f' && down && !e.repeat) { e.preventDefault(); toggleFs(); }
  }

  function dir() {
    let mx = touch.mx;
    let my = touch.my;
    for (const k of keys) { mx += DIRS[k][0]; my += DIRS[k][1]; }
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    return { mx: Math.round(mx * 100) / 100, my: Math.round(my * 100) / 100 };
  }
  function send(force = false) {
    if (!socket || !frame || frame.phase !== 'battle' || !inGame(frame)) return;
    const d = dir();
    const now = Date.now();
    if (!force && d.mx === lastSent.mx && d.my === lastSent.my && presses === lastSent.a && now - lastSent.at < 400) return;
    lastSent = { ...d, a: presses, at: now };
    socket.emit('party:in', { mx: d.mx, my: d.my, a: presses });
  }

  function loop(t) {
    raf = 0;
    const tourScreen = frame && isTour(frame) && !frame.party && window.PartyTour;
    if (!el || !el.classList.contains('open') || !frame || (!frame.party && !tourScreen)) { if (el && inGame(frame)) raf = requestAnimationFrame(loop); return; }
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    const k = canvasScale(canvas, 1280, 720, 2);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, 1280, 720);
    if (tourScreen) {
      // Tournoi Looteur-Party : entracte, puis la cérémonie (et les résultats, sa ligne en surbrillance)
      if (frame.ptour.ceremony) { if (!cer) cer = PartyTour.ceremony(); cer.draw(ctx, frame, { t, me: myKey(), result: window.lastQueue && window.lastQueue.result }); } else PartyTour.board(ctx, frame, t);
      return;
    }
    renderer.draw(ctx, frame, { t, dt, me: myKey(), personal: true });
    if (frame.phase === 'battle') PartyDraw.hud(ctx, frame, { personal: true, me: myKey(), asym: true });
    else drawEnd(ctx);
    send();
  }

  // Fin : sa place (ou la médaille de l'équipe)
  function drawEnd(ctx) {
    const q = window.lastQueue;
    const r = q && q.result && q.result.mode === 'party' ? q.result : null;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, 1280, 720);
    ctx.font = '900 54px Orbitron, "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23f';
    let text = 'Terminé !';
    if (r && r.coop) text = `${Rules.PARTY.medals[r.coop.medal].icon} Médaille ${Rules.PARTY.medals[r.coop.medal].label.toLowerCase()} !`;
    else if (r) { const row = r.ranking.find((x) => x.key === myKey()); if (row) text = row.rank === 1 ? '🏆 Tu as gagné !' : `Tu finis ${row.rank}${row.rank === 1 ? 'er' : 'e'} !`; }
    ctx.fillText(text, 640, 340);
    ctx.font = '700 22px "Segoe UI", sans-serif'; ctx.fillStyle = '#fff';
    ctx.fillText('Les récompenses arrivent sur ta fiche.', 640, 395);
    ctx.restore();
  }

  function onFrame(f) {
    const was = frame;
    frame = f;
    if (f.party) {
      const fresh = !renderer || (f.phase === 'battle' && (!was || was.phase !== 'battle' || !was.party));
      if (fresh) { renderer = PartyDraw.create(); if (!isTour(f) || !was || was.phase !== 'battle') hidden = false; presses = 0; lastSent = { mx: 9, my: 9, a: -1, at: 0 }; }
      renderer.events(f.events, { me: myKey() });
    }
    if (isTour(f) && f.phase === 'battle' && (!was || was.phase !== 'battle')) { cer = null; hidden = false; }
    if (was && was.phase === 'battle' && f.phase !== 'battle' && (was.party || isTour(was))) endedAt = Date.now();
    if (!el && inGame(f)) build();
    sync();
  }

  function init(s, me) {
    socket = s;
    getMe = me;
    const sync = window.FrameSync ? FrameSync.createDecoder() : null; // (images allégées : apparence une fois par seconde)
    socket.on('frame', (f) => { if (!sync || sync.decode(f)) onFrame(f); });
    socket.on('queue', (q) => { window.lastQueue = q; });
    window.addEventListener('keydown', (e) => onKey(e, true));
    window.addEventListener('keyup', (e) => onKey(e, false));
    window.addEventListener('blur', () => { keys.clear(); send(true); });
    setInterval(() => { if (frame && frame.phase !== 'battle') sync(); }, 1000);
    socket.on('queue', (q) => { if (q && q.phase !== 'ended' && q.phase !== 'battle' && frame && isTour(frame)) { endedAt = 0; sync(); } }); // (nouvelle file : la cérémonie se ferme)
  }

  window.Party = { init, peek: () => ({ open: !!(el && el.classList.contains('open')), game: frame && frame.party && frame.party.game, presses, dir: dir() }) };
})();

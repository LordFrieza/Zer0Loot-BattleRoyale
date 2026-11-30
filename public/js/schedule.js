/*
 * Planning des parties (créneaux choisis par l'admin, heure de Paris) :
 * bandeau à côté de « Arène en direct » (prochain mode et compte à rebours, ou file ouverte) et fenêtre du planning
 * de la semaine. Données : GET /api/schedule et événement socket « schedule ». Dépend de common.js (api, esc).
 */
(function () {
  let data = null;
  let fetchedAt = 0;

  function modeInfo(o) {
    const m = Rules.GAME_MODES[o.mode] || { icon: '🎮', label: o.mode, color: '#fff' };
    const boss = o.mode === 'boss' && o.boss && Rules.BOSSES[o.boss];
    return { icon: m.icon, label: m.label + (boss ? ` · ${boss.icon} ${boss.name}` : ''), short: boss ? `${boss.icon} ${boss.name}` : m.label, color: m.color };
  }
  function dur(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} min${s % 60 && m < 10 ? ` ${String(s % 60).padStart(2, '0')}` : ''}`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} h ${String(m % 60).padStart(2, '0')}`;
    return `${Math.floor(h / 24)} j ${h % 24} h`;
  }
  function render() {
    const chip = document.getElementById('sched-chip');
    if (!chip) return;
    if (!data || (!data.live && !data.next.length)) { chip.style.display = 'none'; return; }
    chip.style.display = '';
    const now = Date.now();
    if (data.live) {
      const i = modeInfo(data.live);
      chip.className = 'sched-chip live';
      chip.innerHTML = `<span class="sched-dot"></span>${i.icon}<span class="wide-only"> ${esc(i.short)} :</span> file ouverte · <b>${dur(data.live.startAt - now)}</b>`;
      chip.title = `${i.label} : la file est ouverte, tape !join (ou Rejoindre) ! Lancement automatique dans ${dur(data.live.startAt - now)}.`;
      return;
    }
    const next = data.next.find((o) => o.at > now - 5000) || data.next[0];
    const i = modeInfo(next);
    chip.className = 'sched-chip';
    chip.innerHTML = `📅 ${i.icon}<span class="wide-only"> ${esc(i.short)}</span> dans <b>${dur(next.at - now)}</b>`;
    chip.title = `Prochaine partie planifiée : ${i.label}, lancement à ${next.time} (heure de Paris), file ouverte dès ${hhmm(toMin(next.time) - Math.round(data.queueSeconds / 60))}. Clique pour voir le planning de la semaine.`;
  }
  async function load() {
    try { data = await api('/api/schedule'); fetchedAt = Date.now(); render(); } catch (e) { /* hors ligne */ }
  }

  // Fenêtre du planning de la semaine, en agenda : une colonne par jour (aujourd'hui en premier), les heures de la journée
  // de haut en bas, chaque créneau placé à son heure de lancement (la file s'ouvre 15 min avant)
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
  const hhmm = (min) => { const v = ((min % 1440) + 1440) % 1440; return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };
  function openPlanning() {
    if (!data) return;
    const PX = 40; // pixels par heure
    const now = Date.now();
    const pn = Rules.parisParts(now);
    const today = pn.dow;
    const order = Array.from({ length: 7 }, (_, k) => ((today - 1 + k) % 7) + 1);
    const items = data.items.filter((it) => it.enabled !== false);
    const mins = items.map((it) => toMin(it.time));
    const h0 = Math.max(0, Math.min(8, mins.length ? Math.floor(Math.min(...mins) / 60) - 1 : 8));
    const h1 = 24;
    const height = (h1 - h0) * PX;
    const qMin = Math.round(data.queueSeconds / 60);
    const blockMin = qMin + 10; // file + partie (environ)
    const y = (min) => ((min - h0 * 60) / 60) * PX;
    const next = data.next[0];
    const hours = Array.from({ length: h1 - h0 + 1 }, (_, i) => `<span style="top:${i * PX}px">${String(h0 + i).padStart(2, '0')}:00</span>`).join('');
    const heads = order.map((dow, k) => `<div class="plan-dh ${k === 0 ? 'today' : ''}">${Rules.SCHEDULE.days[dow - 1]}${k === 0 ? '<small>aujourd\'hui</small>' : ''}</div>`).join('');
    const cols = order.map((dow, k) => {
      const list = items.filter((it) => it.days.includes(dow)).sort((a, b) => toMin(a.time) - toMin(b.time));
      // créneaux trop proches : côte à côte (largeur partagée seulement dans un groupe qui se chevauche)
      const placed = [];
      let lanes = [];
      let group = [];
      const closeGroup = () => { for (const p of group) p.n = lanes.length; group = []; lanes = []; };
      for (const it of list) {
        const top = y(toMin(it.time));
        const h = Math.max(46, (blockMin / 60) * PX);
        if (lanes.length && lanes.every((end) => end <= top)) closeGroup();
        let lane = lanes.findIndex((end) => end <= top);
        if (lane < 0) { lane = lanes.length; lanes.push(0); }
        lanes[lane] = top + h;
        const p = { it, top, h, lane, n: 1 };
        placed.push(p);
        group.push(p);
      }
      closeGroup();
      const blocks = placed.map(({ it, top, h, lane, n }) => {
        const i = modeInfo(it);
        const isNext = next && next.id === it.id && next.dow === dow;
        return `<div class="plan-ev ${isNext ? 'next' : ''}" style="--c:${i.color};top:${top}px;height:${h}px;left:calc(${(lane / n) * 100}% + 3px);width:calc(${100 / n}% - 6px)"
          title="${esc(i.label)} : file ouverte à ${hhmm(toMin(it.time) - qMin)}, lancement à ${it.time}">
          <b>${it.time}</b> <span class="plan-ev-ico">${i.icon}</span><span class="plan-ev-name">${esc(i.short)}</span>
          ${isNext ? `<small>dans ${dur(next.at - now)}</small>` : ''}</div>`;
      }).join('');
      const nowLine = k === 0 && pn.h >= h0 ? `<div class="plan-now" style="top:${y(pn.h * 60 + pn.min)}px"></div>` : '';
      return `<div class="plan-col ${k === 0 ? 'today' : ''}" style="height:${height}px">${blocks}${nowLine}${list.length ? '' : '<div class="plan-empty">Pas de partie</div>'}</div>`;
    }).join('');
    const legend = [...new Map(items.map((it) => [it.mode, modeInfo({ mode: it.mode })])).values()].map((i) => `<span class="plan-leg" style="--c:${i.color}">${i.icon} ${esc(i.label)}</span>`).join('');
    const calendar = `<div class="plan-cal-wrap"><div class="plan-cal" style="--px:${PX}px">
        <div class="plan-dh plan-corner"></div>${heads}
        <div class="plan-hours" style="height:${height}px">${hours}</div>${cols}
      </div></div>`;
    const wrap = document.createElement('div');
    wrap.className = 'modal open zl-dialog plan-modal';
    wrap.innerHTML = `<div class="modal-box"><h2>📅 Planning de la semaine</h2>
      <p class="muted">Heure de Paris. Chaque heure est celle du lancement de la partie : la file s'ouvre ${data.queueSeconds >= 60 ? `${Math.round(data.queueSeconds / 60)} minutes` : `${data.queueSeconds} secondes`} avant (tape <b>!join</b> dans le chat ou clique sur Rejoindre), puis la partie se lance toute seule à l'heure dite.</p>
      ${data.live ? `<div class="plan-live">🔴 ${modeInfo(data.live).icon} <b>${esc(modeInfo(data.live).label)}</b> : file ouverte, lancement dans ${dur(data.live.startAt - Date.now())} !</div>` : ''}
      ${legend ? `<div class="plan-legend">${legend}</div>` : ''}
      ${calendar}
      <div class="zl-dialog-btns"><button class="gold" data-close>Fermer</button></div></div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.querySelector('[data-close]').onclick = close;
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  }

  function init() {
    const chip = document.getElementById('sched-chip');
    if (!chip) return;
    chip.addEventListener('click', openPlanning);
    load();
    setInterval(() => { if (Date.now() - fetchedAt > 10 * 60000) load(); else render(); }, 1000);
    if (typeof socket !== 'undefined') socket.on('schedule', (d) => { data = d; fetchedAt = Date.now(); render(); });
  }
  window.ZLSchedule = { init, load, get data() { return data; } };
  init();
})();

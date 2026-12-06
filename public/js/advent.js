/*
 * Calendrier de l'Avent (décembre) : fenêtre à 25 portes, ouverte toute seule à la première visite du jour tant que
 * la case du jour n'est pas ouverte (puis par le bouton 🎄 du bandeau). La case du jour brille : un clic l'ouvre
 * (POST /api/advent/open, le serveur décide de tout). Les cases passées non ouvertes sont perdues.
 * Utilise les fonctions globales de common.js / character.js : $, esc, toast, act.
 */
const Advent = (() => {
  // Ordre des portes dans la grille, mélangé comme sur un vrai calendrier (toujours le même)
  const ORDER = [7, 18, 3, 24, 12, 1, 15, 21, 9, 5, 19, 11, 25, 2, 16, 8, 22, 14, 4, 20, 10, 23, 6, 17, 13];
  let state = null; // adventState du personnage
  let lastReveal = null; // { days: [{ day, reward }] } : la dernière ouverture, affichée sous la grille

  const autoKey = () => 'zl_advent_auto';
  const storeGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const storeSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* navigation privée */ } };

  // Icône principale d'une récompense
  function iconOf(r) {
    if (r.cosmetic) return '🧥';
    if (r.goldChests) return '👑';
    if (r.potions) { const id = Object.keys(r.potions)[0]; return (Rules.CONSUMABLES[id] && Rules.CONSUMABLES[id].icon) || '🧪'; }
    if (r.keys && !r.gold && !r.chests && !r.casinoTickets) return '🗝️';
    if (r.casinoTickets && !r.gold) return '🎟️';
    if (r.emeralds && !r.gold) return '💎';
    if (r.chests && !r.gold) return '🎁';
    return '🪙';
  }

  function doorState(day) {
    if (state.opened.includes(day)) return 'open';
    if (day === state.day) return 'today';
    if (state.launch.includes(day)) return 'launch';
    return day < state.day ? 'missed' : 'future';
  }

  function render() {
    const box = $('advent-grid');
    if (!box || !state || !state.active) return;
    const big = new Set(Rules.ADVENT.big);
    box.innerHTML = ORDER.map((day) => {
      const st = doorState(day);
      const r = Rules.ADVENT.days[day];
      const inside = st === 'open'
        ? `<span class="adv-ico">${iconOf(r)}</span><span class="adv-gift">${esc(Rules.adventText(r))}</span>`
        : st === 'missed' ? '<span class="adv-ico">❄️</span><span class="adv-gift">Case manquée</span>'
          : st === 'launch' ? '<span class="adv-ico">🎁</span><span class="adv-gift">Offerte avec la case du jour</span>' : '';
      const tip = st === 'today' ? 'Clique pour ouvrir la case du jour !' : st === 'future' ? 'Patience…' : st === 'missed' ? 'Cette case n’a pas été ouverte à temps' : Rules.adventText(r);
      return `<button type="button" class="adv-door adv-${st} ${big.has(day) ? 'adv-big' : ''} ${day === 25 ? 'adv-xmas' : ''}" data-day="${day}" ${st === 'today' ? '' : 'tabindex="-1"'} title="${esc(tip)}">
        <span class="adv-inside">${inside}</span>
        <span class="adv-leaf"><span class="adv-num">${day}</span>${big.has(day) ? '<span class="adv-star">★</span>' : ''}</span>
      </button>`;
    }).join('');
    const today = box.querySelector('.adv-today');
    if (today) today.onclick = () => openToday(today);
    const info = $('advent-info');
    if (lastReveal) {
      info.innerHTML = '<b>🎉 Tu as reçu :</b>' + lastReveal.days.map((d) => `<div class="adv-line"><b>${d.day} déc.</b> ${iconOf(d.reward)} ${esc(Rules.adventText(d.reward))}</div>`).join('')
        + (lastReveal.days.some((d) => d.reward.cosmetic) ? '<div class="adv-line">🧥 La <b>Cape de l’Avent</b> est dans tes cosmétiques (Boutique → Capes) !</div>' : '');
    } else if (state.canOpen) {
      info.innerHTML = `✨ La case du <b>${state.day} décembre</b> t’attend : clique dessus !`
        + (state.launch.length ? `<div class="adv-line">🎁 Cadeau de bienvenue : les cases du ${state.launch.join(' et ')} décembre sont offertes avec elle.</div>` : '');
    } else {
      info.innerHTML = state.day < Rules.ADVENT.lastDay ? '✅ Case du jour ouverte. Reviens demain pour la suivante !' : '🎄 Joyeux Noël ! Le calendrier est terminé.';
    }
  }

  async function openToday(el) {
    el.classList.add('adv-opening');
    el.disabled = true;
    if (window.Sound) Sound.play('reward');
    const r = await act('/api/advent/open', {});
    if (!r) { el.classList.remove('adv-opening'); el.disabled = false; return; }
    lastReveal = r;
    state = r.advent;
    setTimeout(render, 550); // laisse la porte s'ouvrir
  }

  // Appelé à chaque rafraîchissement du personnage
  function update(c) {
    state = c.adventState || { active: false };
    const btn = $('advent-btn');
    if (btn) {
      btn.style.display = state.active ? '' : 'none';
      btn.classList.toggle('has-gift', !!state.canOpen);
      btn.title = state.canOpen ? 'Calendrier de l’Avent : ta case du jour t’attend !' : 'Calendrier de l’Avent';
    }
    if ($('advent-modal').classList.contains('open')) render();
    // Première visite du jour : la fenêtre s'ouvre toute seule (une fois par jour et par navigateur)
    const key = state.active ? `${state.year}-${state.day}` : null;
    if (state.active && state.canOpen && storeGet(autoKey()) !== key) {
      storeSet(autoKey(), key);
      open();
    }
  }

  function open() {
    if (!state || !state.active) return;
    lastReveal = null;
    $('advent-modal').classList.add('open');
    render();
  }

  function close() { $('advent-modal').classList.remove('open'); }

  function init() {
    $('advent-btn').onclick = open;
    $('advent-close').onclick = close;
    $('advent-modal').addEventListener('click', (e) => { if (e.target.id === 'advent-modal') close(); });
  }

  return { init, update, open, iconOf };
})();

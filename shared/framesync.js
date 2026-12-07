/*
 * Images de la bataille allégées (20 par seconde).
 * L'apparence d'un combattant (pseudo, titre, classe, équipement, cosmétiques, familier…) ne change pas pendant
 * une partie : le serveur ne l'envoie que dans une image complète (une par seconde), quand elle change ou pour un
 * nouveau combattant. Les autres images ne portent que ce qui bouge (position, vie, cible…), avec `d: 1`.
 * Le navigateur garde l'apparence de chaque combattant et la remet dans l'image (decode).
 * Module partagé : Node (require('../shared/framesync')) et navigateur (/shared/framesync.js → global FrameSync).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FrameSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Champs d'apparence d'un combattant (fixes pendant la partie)
  const STATIC = ['name', 'title', 'cls', 'look', 'app', 'level', 'kind', 'elite', 'clone', 'r', 'scale', 'clan', 'spec', 'ult', 'pet'];
  const KEY_EVERY = 20; // une image complète toutes les 20 images (1 s)

  // Encodeur (serveur) : une instance par flux d'images.
  function createEncoder(opts = {}) {
    const every = opts.every || KEY_EVERY;
    let seen = new Map(); // clé du combattant → empreinte de son apparence
    let n = 0;
    return {
      // Image complète au prochain envoi (nouvelle partie, nouvel abonné)
      reset() { n = 0; seen = new Map(); },
      encode(frame) {
        if (!frame || !Array.isArray(frame.fighters)) return frame;
        const full = n % every === 0;
        n += 1;
        if (full) seen = new Map();
        const fighters = frame.fighters.map((fi) => {
          const sig = JSON.stringify(STATIC.map((k) => fi[k]));
          if (!full && seen.get(fi.key) === sig) {
            const out = { d: 1 };
            for (const k in fi) if (!STATIC.includes(k)) out[k] = fi[k];
            return out;
          }
          seen.set(fi.key, sig);
          return fi;
        });
        return { ...frame, fighters, full: full || undefined };
      },
    };
  }

  // Décodeur (navigateur) : une instance par vue. decode(frame) remet l'apparence en place (dans l'objet reçu)
  // et renvoie false s'il manque l'apparence d'un combattant (abonné arrivé en cours de partie : on attend
  // l'image complète suivante, au plus 1 s).
  function createDecoder() {
    const cache = new Map();
    return {
      decode(frame) {
        if (!frame || !Array.isArray(frame.fighters)) return true;
        let ok = true;
        for (const fi of frame.fighters) {
          if (fi.d) {
            const s = cache.get(fi.key);
            if (!s) { ok = false; continue; }
            for (const k of STATIC) if (s[k] !== undefined) fi[k] = s[k];
            delete fi.d;
          } else {
            const s = {};
            for (const k of STATIC) if (fi[k] !== undefined) s[k] = fi[k];
            cache.set(fi.key, s);
          }
        }
        if (frame.full) { // (on oublie les combattants partis)
          const keys = new Set(frame.fighters.map((fi) => fi.key));
          for (const k of [...cache.keys()]) if (!keys.has(k)) cache.delete(k);
        }
        return ok;
      },
      size: () => cache.size,
    };
  }

  return { STATIC, KEY_EVERY, createEncoder, createDecoder };
});

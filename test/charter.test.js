/*
 * Charte du joueur : contenu, acceptation (site et chat Twitch), version, migration, fusion d'un fantôme.
 */
const test = require('node:test');
const assert = require('node:assert');
const { Rules, game, db } = require('./helpers');

test('[CHART-1] charte : règles de bienséance (respect, pas de triche, pas d\'entrée calculée à la dernière seconde), acceptée par version', () => {
  const C = Rules.CHARTER;
  assert.ok(C.version >= 1 && C.title && C.intro);
  const titles = C.rules.map((r) => r.title).join(' | ');
  for (const w of [/Respect/, /triche/i, /dernière seconde/, /expérience des autres/]) assert.match(titles, w);
  const last = C.rules.find((r) => /dernière seconde/.test(r.title));
  assert.ok(last.key && /plus fort que toi/.test(last.text) && /plus faibles/.test(last.text), 'mis en avant : l\'entrée calculée pour écraser les plus faibles');
  const c = game.newCharacter();
  assert.strictEqual(c.charter, null);
  assert.strictEqual(game.charterOk(c), false);
  assert.throws(() => game.requireCharter(c), /Accepte d'abord la charte du joueur/);
  const r = game.acceptCharter(c, 1234);
  assert.deepStrictEqual(r.charter, { version: C.version, at: 1234 });
  assert.ok(game.charterOk(c));
  game.requireCharter(c);
  // Nouvelle version : tout le monde la revalide
  c.charter.version = C.version - 1;
  assert.strictEqual(game.charterOk(c), false);
});

test('[CHART-4] migration : charte à accepter et émotes vides pour les anciennes sauvegardes ; fusion d\'un fantôme', () => {
  const old = game.newCharacter();
  delete old.charter;
  delete old.emotes;
  game.upgrade(old);
  assert.deepStrictEqual([old.charter, old.emotes], [null, []]);
  old.emotes = ['riche', 'chaton_love'];
  game.upgrade(old);
  assert.deepStrictEqual(old.emotes, ['riche', 'chauve_souris_cool'], 'ancienne émote Chaton de Lilith remplacée, achat conservé');
  const user = { id: 'chmain', username: 'Sage', role: 'player', character: game.newCharacter() };
  const ghost = { id: 'chghost', username: 'spectre', ghost: true, role: 'player', twitchLogin: 'spectrecharte', character: game.newCharacter() };
  db.state.users[user.id] = user;
  db.state.users[ghost.id] = ghost;
  user.character.emotes = ['riche'];
  ghost.character.emotes = ['riche', 'popcorn'];
  game.acceptCharter(ghost.character, 99);
  game.linkTwitch(user, 'spectrecharte', 'SpectreCharte');
  assert.deepStrictEqual(user.character.emotes, ['riche', 'popcorn']);
  assert.deepStrictEqual(user.character.charter, { version: Rules.CHARTER.version, at: 99 }, 'acceptée sur Twitch (!charte) : gardée');
});

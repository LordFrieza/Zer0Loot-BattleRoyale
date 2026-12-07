/*
 * Images de la bataille allégées (shared/framesync.js) : encodage serveur, décodage navigateur.
 */
const test = require('node:test');
const assert = require('node:assert');
require('./helpers');
const FrameSync = require('../shared/framesync');

const fighter = (key, x, extra = {}) => ({ key, name: 'N' + key, title: 'Le Brave', cls: 'guerrier', look: { arme: 'epique' }, app: { hat: 'couronne' }, level: 3, kind: 'player', r: 16, scale: 1, pet: 'troll', x, y: 10, hp: 50, maxHp: 90, alive: true, ...extra });
const frame = (fighters) => ({ phase: 'battle', fighters, events: [] });

test('[RT-5] FrameSync : image complète une fois sur 20, apparence remise en place par le navigateur', () => {
  const enc = FrameSync.createEncoder();
  const dec = FrameSync.createDecoder();
  const sent = [];
  for (let i = 0; i < 21; i++) sent.push(JSON.parse(JSON.stringify(enc.encode(frame([fighter('u1', i), fighter('bot2', -i)])))));
  assert.deepStrictEqual(sent.map((f) => !!f.full), sent.map((f, i) => i === 0 || i === 20));
  assert.strictEqual(sent[5].fighters[0].d, 1);
  assert.strictEqual(sent[5].fighters[0].app, undefined);
  for (const f of sent) assert.strictEqual(dec.decode(f), true);
  assert.deepStrictEqual(sent[5].fighters[0], fighter('u1', 5), 'apparence remise en place, rien d\'autre');
  assert.deepStrictEqual(sent[7].fighters[1], fighter('bot2', -7));
});

test('[RT-5] FrameSync : nouveau combattant ou apparence changée envoyés en entier ; abonné tardif qui attend l\'image complète', () => {
  const enc = FrameSync.createEncoder();
  enc.encode(frame([fighter('u1', 0)]));
  const added = enc.encode(frame([fighter('u1', 1), fighter('m7', 2, { kind: 'gobelin', name: 'Gobelin' })]));
  assert.strictEqual(added.fighters[0].d, 1);
  assert.strictEqual(added.fighters[1].name, 'Gobelin', 'nouveau combattant : apparence complète');
  const changed = enc.encode(frame([fighter('u1', 2, { app: { hat: 'bonnet' } }), fighter('m7', 2, { kind: 'gobelin', name: 'Gobelin' })]));
  assert.deepStrictEqual(changed.fighters[0].app, { hat: 'bonnet' });
  assert.strictEqual(changed.fighters[1].d, 1);
  // Abonné arrivé en cours de partie : image incomplète ignorée, jusqu'à la suivante qui porte l'apparence
  const late = FrameSync.createDecoder();
  assert.strictEqual(late.decode(JSON.parse(JSON.stringify(enc.encode(frame([fighter('u1', 3, { app: { hat: 'bonnet' } })]))))), false);
  enc.reset();
  const next = JSON.parse(JSON.stringify(enc.encode(frame([fighter('u1', 4)]))));
  assert.strictEqual(next.full, true);
  assert.strictEqual(late.decode(next), true);
  assert.strictEqual(late.size(), 1);
});

const test = require('node:test');
const assert = require('node:assert');
const { Rules, game } = require('./helpers');

// ---------- Apparence & boutique ----------

test('[LOOK-1, LOOK-2, LOOK-3] apparence : options gratuites, cosmétiques à acheter', () => {
  const c = game.newCharacter();
  game.setLook(c, 'color', 'cyan');
  game.setLook(c, 'eyes', 'etoiles');
  // Yeux, sourcils et bouche invisibles
  for (const [part, v] of [['eyes', 'aucun'], ['brows', 'aucun'], ['mouth', 'aucune']]) {
    assert.match(Rules.APPEARANCE[part].options[v].label, /^Invisible/);
    game.setLook(c, part, v);
    assert.strictEqual(c.look[part], v);
  }
  game.setLook(c, 'eyes', 'etoiles');
  game.setLook(c, 'color', null);
  assert.strictEqual(c.look.color, null);
  assert.throws(() => game.setLook(c, 'eyes', 'laser'), /inconnue/);
  assert.throws(() => game.setLook(c, 'nez', 'x'), /inconnue/);
  assert.throws(() => game.setLook(c, 'hat', 'couronne'), /Achète/);
  assert.throws(() => game.setLook(c, 'hat', 'bottes'), /inconnu/);
  assert.throws(() => game.buyCosmetic(c, 'couronne'), /1200 golds/);
  c.gold = 1300;
  assert.deepStrictEqual(game.buyCosmetic(c, 'couronne'), { price: 1200, worn: true });
  assert.strictEqual(c.gold, 100);
  assert.strictEqual(c.look.hat, 'couronne'); // porté directement
  assert.throws(() => game.buyCosmetic(c, 'couronne'), /déjà/);
  game.setLook(c, 'hat', null);
  game.setLook(c, 'hat', 'couronne');
  assert.strictEqual(Rules.achievementState(c, Rules.achievementById('cosmetics1')).done, true);
});

test('[DB-7] apparence : anciennes sauvegardes', () => {
  const c = game.newCharacter();
  delete c.look; delete c.owned;
  game.upgrade(c);
  assert.deepStrictEqual(c.look, Rules.DEFAULT_LOOK);
  assert.deepStrictEqual(c.owned, []);
});

test('[LOOK-5] skins d\'équipement et skins réservés à une classe', () => {
  for (const cls of Rules.CLASSES) {
    const mine = Object.values(Rules.COSMETICS).filter((it) => it.cls === cls && !it.season);
    assert.deepStrictEqual([mine.filter((it) => it.slot === 'weapon').length, mine.filter((it) => it.slot === 'offhand').length], [2, 1], cls);
    // [XMAS-6] plus une arme de Noël par classe, vendue en décembre seulement
    assert.strictEqual(Object.values(Rules.COSMETICS).filter((it) => it.cls === cls && it.season === 'xmas' && it.slot === 'weapon').length, 1, cls);
  }
  for (const slot of ['chest', 'pants', 'gloves', 'belt']) assert.ok(Object.values(Rules.COSMETICS).some((it) => it.slot === slot), slot);
  const c = game.newCharacter();
  game.chooseClass(c, 'mage');
  c.gold = 5000;
  assert.deepStrictEqual(game.buyCosmetic(c, 'epee_feu'), { price: 900, worn: false }, 'acheté mais pas porté par un Mage');
  assert.strictEqual(c.look.weapon, null);
  assert.throws(() => game.setLook(c, 'weapon', 'epee_feu'), /réservé à la classe Guerriloot/);
  assert.deepStrictEqual(game.buyCosmetic(c, 'baton_lune'), { price: 850, worn: true });
  game.buyCosmetic(c, 'plastron_dore');
  assert.strictEqual(c.look.chest, 'plastron_dore');
  game.chooseClass(c, 'guerrier');
  assert.strictEqual(c.look.weapon, null, 'le bâton du mage est retiré');
  assert.ok(c.owned.includes('baton_lune'), 'mais gardé');
  assert.strictEqual(c.look.chest, 'plastron_dore');
  game.setLook(c, 'weapon', 'epee_feu');
  assert.strictEqual(c.look.weapon, 'epee_feu');
});

test('[LOOK-6] cosmétiques d\'exploit : visibles, verrouillés, puis gratuits', () => {
  const exploits = Object.entries(Rules.COSMETICS).filter(([, it]) => it.unlock);
  assert.deepStrictEqual(exploits.map(([id]) => id).sort(),
    ['ailes_daedra', 'ailes_pyrax', 'armure_grignotor', 'armure_rempart', 'aura_aurore', 'aura_champion', 'aura_ether', 'aura_fete', 'aura_flocons', 'aura_immortel', 'aura_malvorath', 'aura_or', 'aureole_celeste', 'bois_dores', 'bonnet_pere_grokk', 'bottes_legende', 'bottes_pecheur', 'canne_legendaire', 'cape_artificier', 'cape_avent', 'cape_conquerant', 'cape_guerre', 'cape_neige', 'casque_grokk', 'casque_pique', 'ceinture_tresor', 'chapeau_cowboy', 'chapeau_explorateur', 'chapeau_fete', 'chapeau_pecheur', 'chaussons_palais', 'couronne_givre', 'couronne_os', 'gants_massacre', 'gants_trieur', 'gilet_pecheur', 'grokk_noel', 'lunettes_flambeur', 'manteau_abysses', 'masque_abysses', 'masque_runique', 'mawashi', 'patins_glace', 'pattes_maexxna', 'peau_daedra', 'peau_dragon', 'peau_ether', 'peau_liche', 'peau_lilith', 'peau_maexxna', 'peau_mimic', 'peau_ogre', 'peau_spectre', 'salopette_pecheur', 'sourire_lilith', 'toque_chef', 'visiere_laser']);
  // Légendes : 20 exploits très longs (dont la canne légendaire de la pêche et l'aura de la fête), tous gratuits et marqués legend
  const legends = exploits.filter(([, it]) => it.legend);
  assert.strictEqual(legends.length, 20);
  assert.ok(legends.every(([, it]) => it.price === 0 && Rules.COUNTERS.concat(['level', 'wins', 'kills', 'partyAllWon']).includes(it.unlock.metric)));
  assert.deepStrictEqual(Object.values(Rules.LEGEND_BOSS_COUNTER).map((m) => Rules.COSMETICS[Object.keys(Rules.COSMETICS).find((id) => Rules.COSMETICS[id].unlock && Rules.COSMETICS[id].unlock.metric === m)].unlock.goal), [100, 100, 100, 100, 100, 100, 100, 100, 100]);
  // Pluie d'or : record de golds possédés, mis à jour à chaque envoi du personnage
  const rich = game.newCharacter();
  rich.gold = 1000000;
  game.trackPeaks(rich);
  rich.gold = 10;
  game.trackPeaks(rich);
  assert.strictEqual(rich.counters.goldPeak, 1000000);
  assert.strictEqual(Rules.cosmeticLocked(rich, 'aura_or'), false);
  assert.strictEqual(Rules.cosmeticLocked(rich, 'aura_immortel'), true);
  assert.deepStrictEqual(Rules.COSMETICS.peau_ogre.unlock, { metric: 'heroTroll', goal: 1, desc: 'Vaincre le Troll en Défi des boss, en Héroïque ou Légendaire' });
  const c = game.newCharacter();
  c.gold = 10000;
  assert.strictEqual(Rules.cosmeticLocked(c, 'peau_ogre'), true);
  assert.throws(() => game.buyCosmetic(c, 'peau_ogre'), /Exploit requis : Vaincre le Troll en Défi des boss/);
  game.bump(c, 'soloTroll');
  assert.strictEqual(Rules.cosmeticLocked(c, 'peau_ogre'), true, 'une victoire seul en Normal ne suffit pas');
  game.bump(c, 'heroTroll');
  assert.strictEqual(Rules.cosmeticLocked(c, 'peau_ogre'), false);
  assert.deepStrictEqual(game.buyCosmetic(c, 'peau_ogre'), { price: 0, worn: true });
  assert.strictEqual(c.gold, 10000);
  assert.strictEqual(c.look.body, 'peau_ogre');
  c.record.wins = 99;
  assert.throws(() => game.buyCosmetic(c, 'aura_champion'), /100 parties/);
  c.record.wins = 100;
  game.buyCosmetic(c, 'aura_champion');
  assert.strictEqual(c.look.aura, 'aura_champion');
});

test('[LOOK-8] visage dessiné : grille validée, version, modération', () => {
  assert.strictEqual(Rules.DRAWING.size, 12);
  assert.strictEqual(Rules.DRAWING.palette.length, 8);
  const c = game.newCharacter();
  const pixels = '8'.repeat(144);
  assert.throws(() => game.setDrawing(c, pixels), /Achète/);
  c.owned.push('dessin');
  assert.throws(() => game.setDrawing(c, '0'.repeat(144)), /vide/);
  assert.throws(() => game.setDrawing(c, '1'.repeat(143)), /invalide/);
  assert.throws(() => game.setDrawing(c, 'a'.repeat(144)), /invalide/);
  assert.throws(() => game.setDrawing(c, null), /invalide/);
  assert.deepStrictEqual(game.setDrawing(c, pixels), { ver: 1 });
  assert.deepStrictEqual([c.drawing, c.look.drawing], [pixels, 'dessin']);
  game.clearDrawing(c);
  assert.deepStrictEqual([c.drawing, c.drawingVer, c.look.drawing], ['', 2, null]);
});

test('[LOOK-8] choisir des yeux, des sourcils ou une bouche retire le visage dessiné (sans l\'effacer)', () => {
  const c = game.newCharacter();
  c.owned.push('dessin');
  const pixels = '0'.repeat(30) + '1111' + '0'.repeat(110);
  game.setDrawing(c, pixels);
  assert.strictEqual(c.look.drawing, 'dessin');
  game.setLook(c, 'color', 'cyan');
  assert.strictEqual(c.look.drawing, 'dessin', 'la couleur ne touche pas au visage');
  for (const [part, value] of [['eyes', 'ronds'], ['brows', 'droits'], ['mouth', 'sourire']]) {
    game.setLook(c, 'drawing', 'dessin');
    game.setLook(c, part, value);
    assert.strictEqual(c.look.drawing, null, part);
    assert.strictEqual(c.drawing, pixels, 'le dessin reste enregistré');
  }
});

test('[LOOK-9] articles « Vide » : 100 golds, cachent la pièce équipée, pour toutes les classes', () => {
  const slots = ['hat', 'chest', 'pants', 'gloves', 'belt', 'weapon', 'offhand'];
  const empties = Object.entries(Rules.COSMETICS).filter(([, it]) => it.empty);
  assert.deepStrictEqual(empties.map(([, it]) => it.slot).sort(), [...slots].sort(), 'un par emplacement d\'équipement');
  assert.ok(empties.every(([, it]) => it.price === 100 && !it.cls && !it.unlock));
  const c = game.newCharacter();
  c.cls = 'guerrier';
  c.gold = 1000;
  const r = game.buyCosmetic(c, 'vide_weapon');
  assert.deepStrictEqual([r.price, r.worn, c.look.weapon, c.gold], [100, true, 'vide_weapon', 900], 'porté par n\'importe quelle classe');
  game.buyCosmetic(c, 'vide_hat');
  assert.strictEqual(c.look.hat, 'vide_hat');
  game.setLook(c, 'hat', null);
  assert.strictEqual(c.look.hat, null);
  assert.throws(() => game.setLook(c, 'chest', 'vide_hat'), /inconnu/);
  // Purement visuel : les stats ne bougent pas
  const helm = game.makeItem('epique', 'casque');
  c.inventory.push(helm);
  game.equip(c, helm.id);
  const before = game.derived(c);
  game.setLook(c, 'hat', 'vide_hat');
  assert.deepStrictEqual(game.derived(c), before);
  // Ils ne comptent pas pour les succès de cosmétiques
  assert.strictEqual(Rules.achievementValue(c, 'cosmetics'), 0);
  game.buyCosmetic(c, 'pirate');
  assert.strictEqual(Rules.achievementValue(c, 'cosmetics'), 1);
});

test('[LOOK-6, LOOK-7] peaux légendaires des nouveaux boss : vaincre le Mimic, la Liche ou Maexxna en Héroïque ou Légendaire', () => {
  for (const [id, boss, metric] of [['peau_mimic', 'mimic', 'heroMimic'], ['peau_liche', 'liche', 'heroLiche'], ['peau_maexxna', 'maexxna', 'heroMaexxna']]) {
    const it = Rules.COSMETICS[id];
    assert.deepStrictEqual([it.slot, it.price, it.unlock.metric, it.unlock.goal], ['body', 0, metric, 1]);
    assert.strictEqual(Rules.HERO_BOSS_COUNTER[boss], metric);
    assert.ok(Rules.COUNTERS.includes(metric));
    const c = game.newCharacter();
    assert.strictEqual(Rules.cosmeticLocked(c, id), true);
    assert.throws(() => game.buyCosmetic(c, id), /Exploit requis/);
    c.counters[metric] = 1;
    assert.strictEqual(Rules.cosmeticLocked(c, id), false);
    game.buyCosmetic(c, id);
    assert.strictEqual(c.look.body, id);
  }
});

test('[LOOK-10] coupes de cheveux : 10 coupes à 500 golds, à la place du casque', () => {
  const hair = Object.entries(Rules.COSMETICS).filter(([, it]) => it.hair);
  assert.strictEqual(hair.length, 10);
  assert.ok(hair.every(([, it]) => it.slot === 'hat' && it.price === 500 && !it.unlock && it.color));
  assert.deepStrictEqual(hair.map(([, it]) => it.label), ['Crête punk', 'Afro', 'Coupe au bol', 'Couettes', 'Queue de cheval', 'Mèche rebelle', 'Banane rock', 'Dreadlocks', 'Chignon', 'Cheveux en pétard']);
  const c = game.newCharacter();
  c.gold = 1200;
  assert.deepStrictEqual(game.buyCosmetic(c, 'cheveux_afro'), { price: 500, worn: true });
  assert.strictEqual(c.look.hat, 'cheveux_afro', 'portée à la place du casque');
  assert.strictEqual(c.gold, 700);
  game.buyCosmetic(c, 'cheveux_crete');
  assert.strictEqual(c.look.hat, 'cheveux_crete', 'une seule coupe (ou un seul chapeau) à la fois');
  assert.ok(c.owned.includes('cheveux_afro') && c.owned.includes('cheveux_crete'));
  game.setLook(c, 'hat', 'cheveux_afro');
  assert.strictEqual(c.look.hat, 'cheveux_afro');
});

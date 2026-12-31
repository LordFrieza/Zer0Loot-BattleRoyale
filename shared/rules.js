/*
 * Règles du jeu partagées entre le serveur (Node) et le navigateur.
 * Toutes les formules d'équilibrage sont ici : stats, classes, raretés, table de loot, forge, récompenses.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STATS = [
    'vie', 'force', 'defense', 'vitesse', 'esquive', 'critique',
    'vitesse_attaque', 'vol_de_vie', 'precision', 'epines', 'chance', 'stamina',
  ];

  const STAT_INFO = {
    vie: { label: 'Vie', icon: '❤️', desc: 'Augmente la vie maximum du personnage.' },
    force: { label: 'Force', icon: '⚔️', desc: 'Augmente les dégâts infligés à chaque coup.' },
    defense: { label: 'Défense', icon: '🛡️', desc: 'Réduit les dégâts subis.' },
    vitesse: { label: 'Vitesse', icon: '💨', desc: 'Augmente la vitesse de déplacement sur le champ de bataille.' },
    esquive: { label: 'Esquive', icon: '🌀', desc: 'Augmente les chances d\'esquiver complètement une attaque.' },
    critique: { label: 'Critique', icon: '💥', desc: 'Chance de porter un coup critique qui inflige le double de dégâts.' },
    vitesse_attaque: { label: 'Vitesse d\'attaque', icon: '⚡', desc: 'Augmente le nombre d\'attaques par seconde.' },
    vol_de_vie: { label: 'Vol de vie', icon: '🩸', desc: 'Rend une partie des dégâts infligés sous forme de vie.' },
    precision: { label: 'Précision', icon: '🎯', desc: 'Réduit les chances de l\'adversaire d\'esquiver tes attaques.' },
    epines: { label: 'Épines', icon: '🌵', desc: 'Renvoie une partie des dégâts reçus à l\'attaquant.' },
    chance: { label: 'Chance', icon: '🍀', desc: 'Augmente les chances d\'obtenir des raretés supérieures (coffres et forge).' },
    stamina: { label: 'Stamina', icon: '🔋', desc: 'Accélère le remplissage de la barre de stamina, qui déclenche ton ultime (arbre de compétences).' },
  };

  // ---------- Classes ----------
  /*
   * bonus : % ajoutés aux bonus d'équipement (multiplient la stat).
   * flat  : ajouts directs aux valeurs dérivées (ex. +10 % de critique).
   * combat : comportement sur le champ de bataille.
   */
  const CLASS_CHANGE_PRICE = 100;
  const CLASSES = ['guerrier', 'archer', 'mage', 'assassin', 'pretre'];
  const CLASS_INFO = {
    guerrier: {
      label: 'Guerriloot', role: 'Guerrier', icon: '⚔️', color: '#ff6b4a',
      desc: 'Robuste combattant au corps à corps. Il attire l\'attention des ennemis sur lui.',
      perks: ['+30 % Vie', '+25 % Défense', 'Attire l\'aggro des ennemis proches'],
      weapon: 'epee', offhand: 'bouclier',
      bonus: { vie: 30, defense: 25 }, flat: {},
      combat: { range: 40, taunt: 0.7, recovery: 0.3 },
    },
    archer: {
      label: 'Archiloot', role: 'Archer', icon: '🏹', color: '#3ddc5a',
      desc: 'Tire de loin et recule quand un ennemi s\'approche trop près.',
      perks: ['Attaque à distance', 'Recule face aux ennemis proches (sans se coincer contre les bords)', '+15 % Précision', 'S\'immobilise un instant après chaque tir', '−10 % Vie', '−25 % Dégâts', 'Vitesse finale ×0,65 (après l\'équipement)'],
      weapon: 'arc', offhand: 'carquois',
      // Nerf des classes à distance : −10 points de Force, vitesse finale ×0,65 (speedMult, que l'équipement ne
      // compense pas), recul ramené de 110 à 80 px
      bonus: { vie: -10, force: -25 }, flat: { precision: 0.15 }, speedMult: 0.65,
      combat: { range: 230, kite: 80, projectile: 'arrow', recovery: 0.6 },
    },
    mage: {
      label: 'Magiloot', role: 'Mage', icon: '🔮', color: '#b14dff',
      desc: 'Lance des boules de feu qui explosent et touchent aussi les ennemis autour de la cible.',
      perks: ['Attaque à distance', 'Explosion : 60 % des dégâts autour de la cible', '+20 % Dégâts', '−15 % Vie', 'Vitesse finale ×0,65 (après l\'équipement)', 'Attaque 35 % plus lente'],
      weapon: 'baton', offhand: 'grimoire',
      // Nerf des classes à distance : −5 points de Force et vitesse finale ×0,65 (speedMult, que l'équipement ne compense pas)
      bonus: { vie: -15, force: 20 }, flat: {}, speedMult: 0.65,
      combat: { range: 170, projectile: 'fire', aoeRadius: 75, aoeRatio: 0.6, cooldownMult: 1.35, recovery: 0.5 },
    },
    assassin: {
      label: 'Lootassin', role: 'Assassin', icon: '🗡️', color: '#ffd23f',
      desc: 'Rapide et mortel : il traque l\'ennemi le plus affaibli du champ de bataille.',
      perks: ['Cible l\'ennemi le plus faible', '+10 % Critique', '+25 % Vitesse d\'attaque', '+15 % Précision', '+1 % Vol de vie', 'Récupère presque aussitôt après un coup', '−10 % Vie'],
      weapon: 'dagues', offhand: 'dague',
      bonus: { vie: -10, vitesse_attaque: 25 }, flat: { crit: 0.10, precision: 0.15, lifesteal: 0.01 },
      combat: { range: 36, hunter: true, recovery: 0.05 },
    },
    pretre: {
      label: 'Saint-Loot', role: 'Prêtre', icon: '✨', color: '#5fd3ff',
      desc: 'Combattant béni qui régénère sa vie tout au long du combat.',
      perks: ['Régénère 1,5 % de sa vie par seconde', '+10 % Vie', '+10 % Défense', '−10 % Dégâts'],
      weapon: 'masse', offhand: 'relique',
      bonus: { vie: 10, defense: 10, force: -10 }, flat: {},
      combat: { range: 40, regen: 0.015, recovery: 0.3 },
    },
  };
  // Personnage sans classe (viewer qui a tapé !join sans compte) : combattant neutre.
  const NO_CLASS = { label: 'Vagaloot', role: 'Vagabond', icon: '🧳', bonus: {}, flat: {}, combat: { range: 40, recovery: 0.3 } };

  function classInfo(cls) {
    return CLASS_INFO[cls] || NO_CLASS;
  }

  // ---------- Raretés & loot ----------
  const RARITIES = ['commun', 'peu_commun', 'rare', 'epique', 'legendaire'];

  const RARITY_INFO = {
    commun: { label: 'Commun', color: '#e8e8e8', lines: 1, min: 1, max: 3, clicks: 3 },
    // Fourchettes larges qui se chevauchent : un bon objet Rare peut valoir mieux qu'un Épique moyen (et la relance a un intérêt).
    peu_commun: { label: 'Peu commun', color: '#3ddc5a', lines: 2, min: 2, max: 6, clicks: 5 },
    rare: { label: 'Rare', color: '#3b8bff', lines: 3, min: 4, max: 10, clicks: 10 },
    epique: { label: 'Épique', color: '#b14dff', lines: 4, min: 5, max: 15, clicks: 20 },
    legendaire: { label: 'Légendaire', color: '#ff9a1f', lines: 5, min: 6, max: 25, clicks: 30 },
  };

  // Couleur des lumières du coffre selon le nombre de clics déjà donnés.
  function chestLightRarity(clicks) {
    if (clicks >= 21) return 'legendaire';
    if (clicks >= 11) return 'epique';
    if (clicks >= 6) return 'rare';
    if (clicks >= 4) return 'peu_commun';
    return 'commun';
  }

  /*
   * Table de loot. Les probabilités évoluent linéairement de la chance 0 au plafond (200 depuis la 1.3 : les mêmes
   * taux qu'avant à 85, atteints plus progressivement).
   * Chance 0   : 90 / 6,5 / 2,8 / 0,65 / 0,05
   * Chance 40  : 73 / 15 / 8,75 / 2,69 / 0,56
   * Chance 200 : 5 / 49 / 32,55 / 10,85 / 2,6
   */
  const LOOT_BASE = [90, 6.5, 2.8, 0.65, 0.05];
  const LUCK_CAP = 200;
  const LOOT_AT_CAP = [5, 49, 32.55, 10.85, 2.6]; // taux au plafond de chance
  const LOOT_PER_LUCK = LOOT_BASE.map((b, i) => (LOOT_AT_CAP[i] - b) / LUCK_CAP); // par point de chance

  function lootTable(luck) {
    const l = Math.max(0, Math.min(LUCK_CAP, luck || 0));
    const table = { [RARITIES[0]]: 0 };
    let rest = 100;
    RARITIES.forEach((r, i) => {
      if (i === 0) return;
      table[r] = Math.round((LOOT_BASE[i] + (LOOT_AT_CAP[i] - LOOT_BASE[i]) * l / LUCK_CAP) * 100) / 100;
      rest -= table[r];
    });
    table[RARITIES[0]] = Math.round(rest * 100) / 100; // Commun = le reste : total de 100 % pile
    return table;
  }

  // ---------- Équipement ----------
  // Poids de tirage des lignes de stats : 1 par défaut, plus pour les stats « de prédilection ».
  // La Stamina ne sort pas sur les objets (points de caractéristique et arbre de compétences seulement).
  const w = (favored) => Object.assign(Object.fromEntries(STATS.filter((s) => s !== 'stamina').map((s) => [s, 1])), favored);

  const SLOTS = ['casque', 'plastron', 'gants', 'ceinture', 'pantalon', 'boucles', 'arme', 'secondaire'];

  const SLOT_INFO = {
    casque: { label: 'Casque', icon: '⛑️', names: ['Heaume', 'Casque', 'Capuche', 'Couronne'], weights: w({ vie: 3, defense: 3 }) },
    plastron: { label: 'Plastron', icon: '🦺', names: ['Plastron', 'Cuirasse', 'Cotte de mailles', 'Brigandine'], weights: w({ vie: 4, defense: 4, epines: 2 }) },
    gants: { label: 'Gants', icon: '🧤', names: ['Gantelets', 'Gants', 'Mitaines', 'Poignes'], weights: w({ force: 3, critique: 3, vitesse_attaque: 3 }) },
    ceinture: { label: 'Ceinture', icon: '🎗️', names: ['Ceinture', 'Ceinturon', 'Sangle', 'Écharpe'], weights: w({ vie: 3, vitesse: 2, defense: 2, vol_de_vie: 2 }) },
    pantalon: { label: 'Pantalon', icon: '👖', names: ['Jambières', 'Pantalon', 'Cuissardes', 'Grègues'], weights: w({ defense: 3, vitesse: 3, esquive: 2 }) },
    boucles: { label: 'Boucles d\'oreilles', icon: '💎', names: ['Boucles', 'Anneaux', 'Pendants', 'Clous'], weights: w({ chance: 5, esquive: 2, precision: 2 }) },
    arme: { label: 'Arme', icon: '🗡️' },
    secondaire: { label: 'Main secondaire', icon: '🛡️' },
  };

  // Types d'armes et d'objets secondaires : chacun est réservé à une classe.
  const KINDS = {
    epee: { label: 'Épée', slot: 'arme', cls: 'guerrier', icon: '🗡️', names: ['Épée', 'Lame', 'Sabre', 'Glaive'], weights: w({ force: 4, critique: 2, vol_de_vie: 2 }) },
    arc: { label: 'Arc', slot: 'arme', cls: 'archer', icon: '🏹', names: ['Arc', 'Arc long', 'Arbalète', 'Arc court'], weights: w({ precision: 4, vitesse_attaque: 3, critique: 2 }) },
    baton: { label: 'Bâton', slot: 'arme', cls: 'mage', icon: '🪄', names: ['Bâton', 'Sceptre', 'Baguette', 'Canne'], weights: w({ force: 4, critique: 3 }) },
    dagues: { label: 'Dagues', slot: 'arme', cls: 'assassin', icon: '🔪', names: ['Dagues', 'Stylets', 'Kriss', 'Lames jumelles'], weights: w({ critique: 4, vitesse_attaque: 4 }) },
    masse: { label: 'Masse', slot: 'arme', cls: 'pretre', icon: '🔨', names: ['Masse', 'Marteau', 'Fléau', 'Étoile du matin'], weights: w({ force: 3, vie: 2, vol_de_vie: 3 }) },
    bouclier: { label: 'Bouclier', slot: 'secondaire', cls: 'guerrier', icon: '🛡️', names: ['Bouclier', 'Pavois', 'Rondache', 'Égide'], weights: w({ defense: 5, vie: 3, epines: 3 }) },
    carquois: { label: 'Carquois', slot: 'secondaire', cls: 'archer', icon: '🎯', names: ['Carquois', 'Faisceau', 'Étui', 'Carquois runique'], weights: w({ vitesse_attaque: 4, precision: 3 }) },
    grimoire: { label: 'Grimoire', slot: 'secondaire', cls: 'mage', icon: '📖', names: ['Grimoire', 'Orbe', 'Tome', 'Codex'], weights: w({ force: 3, critique: 3, chance: 2 }) },
    dague: { label: 'Dague de parade', slot: 'secondaire', cls: 'assassin', icon: '🗡️', names: ['Main-gauche', 'Dague de parade', 'Surin', 'Couteau'], weights: w({ esquive: 3, critique: 3, vitesse_attaque: 2 }) },
    relique: { label: 'Relique', slot: 'secondaire', cls: 'pretre', icon: '📿', names: ['Relique', 'Reliquaire', 'Talisman', 'Icône'], weights: w({ vie: 4, vol_de_vie: 3, defense: 2 }) },
  };
  const KINDS_BY_SLOT = {
    arme: Object.keys(KINDS).filter((k) => KINDS[k].slot === 'arme'),
    secondaire: Object.keys(KINDS).filter((k) => KINDS[k].slot === 'secondaire'),
  };
  // Dans les coffres, une arme / un objet secondaire est pour ta classe 1 fois sur 2 (sinon une classe au hasard).
  const OWN_CLASS_KIND_CHANCE = 0.5;

  function itemWeights(item) {
    return item.kind ? KINDS[item.kind].weights : SLOT_INFO[item.slot].weights;
  }

  // Classe requise pour équiper l'objet (null = toutes les classes).
  function itemClass(item) {
    return item.kind ? KINDS[item.kind].cls : null;
  }

  // Depuis la 1.3, tout le monde peut équiper tous les objets : la classe d'une arme ou d'un objet secondaire donne
  // seulement un bonus (voir itemClassBonus). Gardé pour la compatibilité des appels existants.
  function canEquip() {
    return true;
  }

  /*
   * Bonus de classe : une arme ou un objet secondaire de sa propre classe donne un bonus en % dans la stat de
   * prédilection de la classe, selon la rareté de l'objet (ex. Saint-Loot : Vie +5 % sur un objet Épique).
   */
  const CLASS_ITEM_BONUS = {
    stat: { guerrier: 'defense', archer: 'precision', mage: 'force', assassin: 'critique', pretre: 'vie' },
    value: { commun: 2, peu_commun: 3, rare: 4, epique: 5, legendaire: 7 },
  };
  // Bonus que l'objet donne à sa classe : { cls, stat, value } (null pour un objet sans classe).
  function classBonusOf(item) {
    const cls = itemClass(item);
    if (!cls) return null;
    return { cls, stat: CLASS_ITEM_BONUS.stat[cls], value: CLASS_ITEM_BONUS.value[item.rarity] || 0 };
  }
  // Bonus réellement obtenu par un joueur de classe `cls` (null si l'objet n'est pas de sa classe).
  function itemClassBonus(item, cls) {
    const b = classBonusOf(item);
    return b && b.cls === cls ? b : null;
  }

  const STAT_SUFFIX = {
    vie: 'de Vitalité', force: 'du Colosse', defense: 'du Rempart', vitesse: 'du Vent', esquive: 'de l\'Ombre',
    critique: 'du Bourreau', vitesse_attaque: 'de la Tempête', vol_de_vie: 'du Vampire', precision: 'du Faucon',
    epines: 'du Hérisson', chance: 'du Trèfle', stamina: 'de l\'Endurance',
  };

  const RARITY_PREFIX = {
    commun: '', peu_commun: 'Solide', rare: 'Raffiné', epique: 'Mythique', legendaire: 'Divin',
  };

  // ---------- Récompenses ----------
  // Modes où l'on s'affronte (Battle Royale, Roi de la Colline, Guerre des clans) : ×3 depuis l'équilibrage par la
  // puissance (plus de réduction des gains), participation 100 XP.
  const REWARDS = {
    kill: { xp: 300, chests: 3, gold: 30 },
    win: { xp: 900, chests: 3, gold: 90 },
    participation: { xp: 100, chests: 0, gold: 0 }, // chaque combattant à la fin d'une bataille PvP
    firstblood: { xp: 0, chests: 3, gold: 0 }, // premier kill de la bataille
    double: { xp: 0, chests: 3, gold: 0 }, // 2 kills d'affilée en moins de STREAK_WINDOW secondes
    triple: { xp: 0, chests: 0, gold: 0 }, // annonce seulement
    massacre: { xp: 0, chests: 6, gold: 0 }, // 5 kills dans la même bataille
  };
  // Participation des modes coopératifs (Boss, Boss Rush, Donjon) et du Golden Shower : inchangée.
  const COOP_PARTICIPATION = { xp: 25, chests: 0, gold: 0 };
  const STREAK_WINDOW = 8;
  const MASSACRE_KILLS = 5;

  /*
   * Équilibrage par la puissance des modes où l'on s'affronte (Battle Royale, Roi de la Colline, Guerre des clans).
   * Puissance d'un combattant = niveau + (total des % de son équipement, bonus de classe compris) / 10.
   * Au lancement, le plus faible est renforcé (vie et dégâts) : × √(puissance adverse ÷ sa puissance), au plus
   * ×1,75 (POWER.underdog) ; le plus fort n'est pas affaibli. Puissance adverse : moyenne de tous les autres
   * combattants (Battle Royale, Roi de la Colline), puissance totale de l'équipe adverse (Guerre des clans).
   * Les récompenses ne dépendent plus de la puissance.
   */
  const POWER = { gearDivisor: 10, underdog: 1.75 };
  function powerScore(level, gearTotal) {
    return Math.round(((level || 1) + (gearTotal || 0) / POWER.gearDivisor) * 10) / 10;
  }
  // Bonus du plus faible : `theirs` = puissance adverse, `mine` = la sienne (1 si on est le plus fort).
  function powerUnderdog(theirs, mine) {
    if (!(mine > 0) || !(theirs > 0) || mine >= theirs) return 1;
    return Math.round(Math.min(POWER.underdog, Math.sqrt(theirs / mine)) * 100) / 100;
  }
  // Équipement estimé d'un bot à partir de l'apparence de ses pièces (rareté par emplacement) : valeur moyenne des lignes.
  function lookGearTotal(look) {
    let total = 0;
    for (const r of Object.values(look || {})) {
      const info = RARITY_INFO[r];
      if (info) total += info.lines * (info.min + info.max) / 2;
    }
    return total;
  }
  const STREAK_INFO = {
    firstblood: { label: 'PREMIER KILL !', color: '#ff4d6d' },
    double: { label: 'DOUBLE KILL !', color: '#ffb000' },
    triple: { label: 'TRIPLE KILL !', color: '#ff7a00' },
    massacre: { label: 'MASSACRE !', color: '#b14dff' },
  };

  const CHEST_PRICE = 100;
  // Coffre doré (récompense de la chute du Père Grokk) : 3 objets légendaires garantis, ouverture spéciale.
  const GOLD_CHEST = { items: 3, rarity: 'legendaire', clicks: 25 };
  const ITEMS_PER_CHEST = 3;
  const RECYCLE_GOLD = 3; // golds par objet recyclé, quelle que soit la rareté

  // ---------- Forge ----------
  /*
   * Fusion : 3 objets de même rareté → 1 nouvel objet pour ta classe, contre quelques golds (FUSE_PRICE).
   * Chance de monter d'une rareté : FUSE_UPGRADE[rareté] + 0,5 % par point de chance effective (bonus max +20 %,
   * réduit de moitié pour passer d'Épique à Légendaire). Sinon : un nouvel objet de même rareté.
   * 3 légendaires → un nouveau légendaire.
   */
  const FUSE_COUNT = 3;
  const FUSE_BATCH_MAX = 30; // forge en série : 30 fusions au plus d'un coup
  const FUSE_UPGRADE = { commun: 40, peu_commun: 30, rare: 15, epique: 5, legendaire: 0 };
  const FUSE_LUCK_BONUS = 0.5;
  const FUSE_LUCK_BONUS_CAP = 20;
  const FUSE_PRICE = { commun: 10, peu_commun: 20, rare: 40, epique: 80, legendaire: 150 };
  // Échec à la forge : +1 % de réussite à la prochaine fusion de cette rareté (remis à 0 à la réussite)
  const FUSE_PITY = 1;
  // pity : nombre d'échecs d'affilée pour cette rareté (character.forgePity[rareté])
  function fuseUpgradeChance(rarity, luck, pity = 0) {
    if (!FUSE_UPGRADE[rarity]) return 0;
    const bonus = Math.min(FUSE_LUCK_BONUS_CAP, (luck || 0) * FUSE_LUCK_BONUS);
    return Math.min(100, FUSE_UPGRADE[rarity] + (rarity === 'epique' ? bonus / 2 : bonus) + FUSE_PITY * Math.max(0, pity || 0));
  }
  // Relance d'une ligne : prix en golds selon la rareté de l'objet.
  const REROLL_PRICE = { commun: 10, peu_commun: 20, rare: 40, epique: 80, legendaire: 150 };

  /*
   * Alchimie noire : on sacrifie un objet de même rareté (et des golds) pour augmenter la valeur
   * d'une ligne choisie d'un autre objet, sans jamais changer sa stat. La ligne peut dépasser le
   * maximum normal de la rareté, jusqu'à un plafond (`capMult` × maximum).
   */
  const ALCHEMY = {
    price: { commun: 15, peu_commun: 30, rare: 60, epique: 120, legendaire: 250 },
    gain: { commun: [1, 1], peu_commun: [1, 2], rare: [1, 2], epique: [1, 3], legendaire: [2, 4] },
    capMult: 1.4,
  };
  function alchemyCap(rarity) {
    const info = RARITY_INFO[rarity];
    return info ? Math.round(info.max * ALCHEMY.capMult) : 0;
  }

  // ---------- Panoplies ----------
  /*
   * Un objet peut appartenir à une panoplie. Équiper plusieurs pièces de la même panoplie donne
   * des points bonus (comme des points de compétence) dans ses deux stats.
   */
  const SETS = {
    nosferatu: { label: 'Nosferatu', icon: '🧛', of: 'de Nosferatu', color: '#e0405f', stats: ['vol_de_vie', 'force'] },
    bastion: { label: 'Bastion', icon: '🏰', of: 'du Bastion', color: '#9aa4b8', stats: ['defense', 'vie'] },
    ouragan: { label: 'Ouragan', icon: '🌪️', of: 'de l\'Ouragan', color: '#5fd3ff', stats: ['vitesse_attaque', 'vitesse'] },
    lynx: { label: 'Œil de Lynx', icon: '🦅', of: 'de l\'Œil de Lynx', color: '#ffd23f', stats: ['precision', 'critique'] },
    // Fortune : points doublés à chaque palier (la Chance et l'Esquive rapportent peu point par point)
    fortune: { label: 'Fortune', icon: '🍀', of: 'de Fortune', color: '#3ddc5a', stats: ['chance', 'esquive'], points: [4, 8, 14, 20] },
    ronces: { label: 'Ronces', icon: '🌹', of: 'des Ronces', color: '#b14dff', stats: ['epines', 'vie'] },
  };
  // Paliers : nombre de pièces équipées → points bonus dans CHAQUE stat de la panoplie.
  const SET_TIERS = [{ pieces: 2, points: 2 }, { pieces: 4, points: 4 }, { pieces: 6, points: 7 }, { pieces: 8, points: 10 }];
  // Chance qu'un objet tiré (coffre / forge) appartienne à une panoplie, selon sa rareté.
  const SET_DROP_CHANCE = { commun: 0.05, peu_commun: 0.08, rare: 0.12, epique: 0.18, legendaire: 0.25 };

  // Paliers d'une panoplie : ceux de SET_TIERS, ou ses propres points par palier (`points`, ex. Fortune).
  function setTiers(key) {
    const own = SETS[key] && SETS[key].points;
    return own ? SET_TIERS.map((t, i) => ({ pieces: t.pieces, points: own[i] })) : SET_TIERS;
  }

  function setTier(pieces, key) {
    let tier = null;
    for (const t of setTiers(key)) if (pieces >= t.pieces) tier = t;
    return tier;
  }

  // Bonus des panoplies pour un équipement : { points: {stat: n}, sets: [{ key, pieces, tier, next }] }
  function setBonus(equipment) {
    const counts = {};
    for (const item of Object.values(equipment || {})) if (item && item.set && SETS[item.set]) counts[item.set] = (counts[item.set] || 0) + 1;
    const points = emptyStats();
    const sets = [];
    for (const [key, pieces] of Object.entries(counts)) {
      const tier = setTier(pieces, key);
      if (tier) for (const st of SETS[key].stats) points[st] += tier.points;
      sets.push({ key, pieces, tier, next: setTiers(key).find((t) => t.pieces > pieces) || null });
    }
    sets.sort((a, b) => b.pieces - a.pieces);
    return { points, sets };
  }

  // ---------- Succès ----------
  /*
   * metric : compteur suivi (voir achievementValue). Le nom du succès devient un titre affichable.
   */
  const ACHIEVEMENTS = [
    { id: 'battles1', metric: 'battles', goal: 1, name: 'Recrue', desc: 'Participer à 1 bataille', gold: 10 },
    { id: 'battles10', metric: 'battles', goal: 10, name: 'Habitué de l\'arène', desc: 'Participer à 10 batailles', gold: 50 },
    { id: 'battles100', metric: 'battles', goal: 100, name: 'Vétéran', desc: 'Participer à 100 batailles', gold: 300 },
    { id: 'battles500', metric: 'battles', goal: 500, name: 'Légende de l\'arène', desc: 'Participer à 500 batailles', gold: 1000 },
    { id: 'kills1', metric: 'kills', goal: 1, name: 'Premier sang', desc: 'Faire 1 kill', gold: 10 },
    { id: 'kills10', metric: 'kills', goal: 10, name: 'Chasseur', desc: 'Faire 10 kills', gold: 50 },
    { id: 'kills100', metric: 'kills', goal: 100, name: 'Tueur', desc: 'Faire 100 kills', gold: 300 },
    { id: 'kills500', metric: 'kills', goal: 500, name: 'Faucheuse', desc: 'Faire 500 kills', gold: 1000 },
    { id: 'wins1', metric: 'wins', goal: 1, name: 'Champion', desc: 'Remporter 1 bataille', gold: 50 },
    { id: 'wins10', metric: 'wins', goal: 10, name: 'Conquérant', desc: 'Remporter 10 batailles', gold: 300 },
    { id: 'wins50', metric: 'wins', goal: 50, name: 'Invaincu', desc: 'Remporter 50 batailles', gold: 1000 },
    { id: 'firstblood1', metric: 'firstblood', goal: 1, name: 'Prompt', desc: 'Faire le premier kill d\'une bataille', gold: 30 },
    { id: 'double5', metric: 'double', goal: 5, name: 'Enchaîneur', desc: 'Réussir 5 double kills', gold: 100 },
    { id: 'massacre1', metric: 'massacre', goal: 1, name: 'Massacreur', desc: 'Réussir 1 massacre (5 kills dans une bataille)', gold: 150 },
    { id: 'level5', metric: 'level', goal: 5, name: 'Aguerri', desc: 'Atteindre le niveau 5', gold: 50 },
    { id: 'level10', metric: 'level', goal: 10, name: 'Héros', desc: 'Atteindre le niveau 10', gold: 200 },
    { id: 'level25', metric: 'level', goal: 25, name: 'Mythe', desc: 'Atteindre le niveau 25', gold: 1000 },
    { id: 'chests1', metric: 'chests', goal: 1, name: 'Curieux', desc: 'Ouvrir 1 coffre', gold: 10 },
    { id: 'chests25', metric: 'chests', goal: 25, name: 'Pilleur', desc: 'Ouvrir 25 coffres', gold: 100 },
    { id: 'chests100', metric: 'chests', goal: 100, name: 'Collectionneur', desc: 'Ouvrir 100 coffres', gold: 300 },
    { id: 'chests500', metric: 'chests', goal: 500, name: 'Roi du loot', desc: 'Ouvrir 500 coffres', gold: 1000 },
    { id: 'legendary1', metric: 'legendary', goal: 1, name: 'Élu des dieux', desc: 'Obtenir 1 objet Légendaire (coffre ou forge)', gold: 200 },
    { id: 'legendary10', metric: 'legendary', goal: 10, name: 'Divin', desc: 'Obtenir 10 objets Légendaires', gold: 1000 },
    { id: 'recycled10', metric: 'recycled', goal: 10, name: 'Recycleur', desc: 'Recycler 10 objets', gold: 20 },
    { id: 'recycled100', metric: 'recycled', goal: 100, name: 'Écolo', desc: 'Recycler 100 objets', gold: 100 },
    { id: 'recycled500', metric: 'recycled', goal: 500, name: 'Broyeur', desc: 'Recycler 500 objets', gold: 300 },
    { id: 'fused1', metric: 'fused', goal: 1, name: 'Apprenti forgeron', desc: 'Fusionner 1 fois à la forge', gold: 20 },
    { id: 'fused25', metric: 'fused', goal: 25, name: 'Forgeron', desc: 'Fusionner 25 fois à la forge', gold: 150 },
    { id: 'fused100', metric: 'fused', goal: 100, name: 'Maître forgeron', desc: 'Fusionner 100 fois à la forge', gold: 500 },
    { id: 'rerolled10', metric: 'rerolled', goal: 10, name: 'Alchimiste', desc: 'Relancer 10 lignes à la forge', gold: 100 },
    { id: 'alchemy10', metric: 'alchemy', goal: 10, name: 'Alchimiste noir', desc: 'Réussir 10 transmutations d\'Alchimie noire', gold: 150 },
    { id: 'betsWon1', metric: 'betsWon', goal: 1, name: 'Parieur', desc: 'Gagner 1 pari', gold: 20 },
    { id: 'betsWon10', metric: 'betsWon', goal: 10, name: 'Bookmaker', desc: 'Gagner 10 paris', gold: 150 },
    { id: 'betsWon50', metric: 'betsWon', goal: 50, name: 'Oracle', desc: 'Gagner 50 paris', gold: 500 },
    { id: 'sets2', metric: 'setPieces', goal: 2, name: 'Assorti', desc: 'Équiper 2 pièces d\'une même panoplie', gold: 50 },
    { id: 'cosmetics1', metric: 'cosmetics', goal: 1, name: 'Coquet', desc: 'Acheter 1 article à la boutique', gold: 20 },
    { id: 'cosmetics10', metric: 'cosmetics', goal: 10, name: 'Icône de mode', desc: 'Posséder 10 articles de la boutique', gold: 300 },
    { id: 'sets6', metric: 'setPieces', goal: 6, name: 'Tiré à quatre épingles', desc: 'Équiper 6 pièces d\'une même panoplie', gold: 500 },
    { id: 'boss1', metric: 'trollWins', goal: 1, name: 'Tueur de troll', desc: 'Vaincre le Troll (Combat de Boss ou Défi des boss)', gold: 100 },
    { id: 'boss10', metric: 'trollWins', goal: 10, name: 'Fléau des trolls', desc: 'Vaincre le Troll 10 fois', gold: 500 },
    { id: 'dragon1', metric: 'dragonWins', goal: 1, name: 'Pourfendeur de dragon', desc: 'Vaincre le Dragon (Combat de Boss ou Défi des boss)', gold: 150 },
    { id: 'dragon10', metric: 'dragonWins', goal: 10, name: 'Fléau des dragons', desc: 'Vaincre le Dragon 10 fois', gold: 500 },
    { id: 'sorcier1', metric: 'sorcierWins', goal: 1, name: 'Briseur de sortilèges', desc: 'Vaincre le Magicien des ténèbres (Combat de Boss ou Défi des boss)', gold: 150 },
    { id: 'sorcier10', metric: 'sorcierWins', goal: 10, name: 'Exorciste', desc: 'Vaincre le Magicien des ténèbres 10 fois', gold: 500 },
    { id: 'koth1', metric: 'kothWins', goal: 1, name: 'Prince de la colline', desc: 'Gagner 1 partie de Roi de la Colline', gold: 50 },
    { id: 'koth10', metric: 'kothWins', goal: 10, name: 'Roi de la montagne', desc: 'Gagner 10 parties de Roi de la Colline', gold: 300 },
    { id: 'tourney1', metric: 'tourneyWins', goal: 1, name: 'Champion du tournoi', desc: 'Remporter 1 Tournoi', gold: 100 },
    { id: 'tourney10', metric: 'tourneyWins', goal: 10, name: 'Légende des arènes', desc: 'Remporter 10 Tournois', gold: 600 },
    { id: 'clans1', metric: 'clansWins', goal: 1, name: 'Soldat du clan', desc: 'Gagner 1 Guerre des clans avec ton équipe', gold: 30 },
    { id: 'clans10', metric: 'clansWins', goal: 10, name: 'Général', desc: 'Gagner 10 Guerres des clans avec ton équipe', gold: 200 },
    { id: 'mvp1', metric: 'clansMvp', goal: 1, name: 'MVP', desc: 'Être le MVP d\'une Guerre des clans', gold: 100 },
    { id: 'gold100', metric: 'goldBest', goal: 100, name: 'Chercheur d\'or', desc: 'Ramasser 100 golds en un seul Golden Shower', gold: 50 },
    { id: 'gold200', metric: 'goldBest', goal: 200, name: 'Roi du butin', desc: 'Ramasser 200 golds en un seul Golden Shower', gold: 200 },
    { id: 'dungeon5', metric: 'dungeonBest', goal: 5, name: 'Explorateur', desc: 'Atteindre la salle 5 du Raid de Donjon', gold: 50 },
    { id: 'dungeon10', metric: 'dungeonBest', goal: 10, name: 'Aventurier', desc: 'Atteindre la salle 10 du Raid de Donjon', gold: 200 },
    { id: 'dungeon20', metric: 'dungeonBest', goal: 20, name: 'Seigneur du donjon', desc: 'Atteindre la salle 20 du Raid de Donjon', gold: 1000 },
    { id: 'expedition10', metric: 'expeditionBest', goal: 10, name: 'Spéléologue', desc: 'Atteindre la profondeur 10 en Expédition (mode Solo)', gold: 100 },
    { id: 'expedition20', metric: 'expeditionBest', goal: 20, name: 'Explorateur des abysses', desc: 'Atteindre la profondeur 20 en Expédition', gold: 300 },
    { id: 'expedition40', metric: 'expeditionBest', goal: 40, name: 'Seigneur des profondeurs', desc: 'Atteindre la profondeur 40 en Expédition', gold: 1000 },
    { id: 'relics50', metric: 'relics', goal: 50, name: 'Collectionneur de reliques', desc: 'Choisir 50 reliques en Expédition', gold: 200 },
    { id: 'challenge1', metric: 'challengeWins', goal: 1, name: 'Duelliste', desc: 'Réussir 1 Défi des boss (mode Solo)', gold: 50 },
    { id: 'hero1', metric: 'heroWins', goal: 1, name: 'Héroïque', desc: 'Réussir un Défi des boss en Héroïque (ou plus)', gold: 200 },
    { id: 'legend1', metric: 'legendWins', goal: 1, name: 'Légende vivante', desc: 'Réussir un Défi des boss en Légendaire (ou plus)', gold: 500 },
    { id: 'sold1', metric: 'sold', goal: 1, name: 'Marchand', desc: 'Vendre 1 objet au marché', gold: 30 },
    { id: 'sold10', metric: 'sold', goal: 10, name: 'Négociant', desc: 'Vendre 10 objets au marché', gold: 200 },
    { id: 'bought1', metric: 'bought', goal: 1, name: 'Client', desc: 'Acheter 1 objet au marché', gold: 20 },
    { id: 'techs1', metric: 'techs', goal: 1, name: 'Technicien', desc: 'Équiper une technique (onglet Style de combat)', gold: 30 },
    { id: 'mimic1', metric: 'mimicWins', goal: 1, name: 'Briseur de coffres', desc: 'Vaincre le Mimic (Combat de Boss, Boss Rush ou Défi des boss)', gold: 150 },
    { id: 'liche1', metric: 'licheWins', goal: 1, name: 'Dégel', desc: 'Vaincre la Liche de glace', gold: 150 },
    { id: 'maexxna1', metric: 'maexxnaWins', goal: 1, name: 'Arachnophobe', desc: 'Vaincre Maexxna la Veuve noire', gold: 150 },
    { id: 'ether1', metric: 'etherWins', goal: 1, name: 'Chasseur de fantômes', desc: 'Vaincre Ether le Fantôme', gold: 200 },
    { id: 'lilith1', metric: 'lilithWins', goal: 1, name: 'Dresseur de chats', desc: 'Vaincre Lilith le Chat', gold: 200 },
    { id: 'daedra1', metric: 'daedraWins', goal: 1, name: 'Briseur de chaînes', desc: 'Vaincre Daedra la Succube', gold: 200 },
    { id: 'fabuleux1', metric: 'fabuleuxWins', goal: 1, name: 'Fabuleux', desc: 'Réussir un Défi des boss en Fabuleux (ou plus)', gold: 3000 },
    { id: 'mythique1', metric: 'mythiqueWins', goal: 1, name: 'Mythique', desc: 'Réussir un Défi des boss en Mythique (ou plus)', gold: 8000 },
    { id: 'divin1', metric: 'divinWins', goal: 1, name: 'Tueur de Dieu', desc: 'Réussir un Défi des boss en Divin', gold: 20000 },
    { id: 'rush3', metric: 'rushBest', goal: 3, name: 'Briseur de boss', desc: 'Vaincre 3 boss dans une même partie de Boss Rush', gold: 150 },
    { id: 'rush6', metric: 'rushBest', goal: 6, name: 'Marathonien des boss', desc: 'Vaincre 6 boss dans une même partie de Boss Rush', gold: 600 },
    { id: 'pet1', metric: 'pets', goal: 1, name: 'Ami des bêtes', desc: 'Obtenir un familier (5 % de chance par boss vaincu)', gold: 100 },
    { id: 'pet3', metric: 'pets', goal: 3, name: 'Ménagerie', desc: 'Posséder 3 familiers différents', gold: 400 },
    { id: 'petFollow1', metric: 'petFollowers', goal: 1, name: 'Inséparables', desc: 'Débloquer un compagnon de combat (3 jours de bonheur au-dessus de 80 %)', gold: 300 },
    { id: 'petFinds20', metric: 'petFinds', goal: 20, name: 'Bon chien-chien', desc: 'Récupérer 20 trouvailles de ton familier', gold: 200 },
    { id: 'casino25', metric: 'casinoPlays', goal: 25, name: 'Faites vos jeux', desc: 'Jouer 25 parties au casino', gold: 100 },
    { id: 'jackpot1', metric: 'jackpots', goal: 1, name: 'JACKPOT !', desc: 'Aligner trois 7 à la machine à sous de Pyrax', gold: 1000 },
    { id: 'sv10', metric: 'svBestWave', goal: 10, name: 'Survivant', desc: 'Atteindre la vague 10 au Survivor', gold: 200 },
    { id: 'sv30', metric: 'svBestWave', goal: 30, name: 'Increvable', desc: 'Atteindre la vague 30 au Survivor', gold: 1500 },
    { id: 'svBoss10', metric: 'svBosses', goal: 10, name: 'Chasseur de boss', desc: 'Vaincre 10 boss au Survivor', gold: 500 },
    { id: 'deco5', metric: 'decoLevel', goal: 5, name: 'Petit nid douillet', desc: 'Atteindre le niveau de décoration 5', gold: 300 },
    { id: 'deco15', metric: 'decoLevel', goal: 15, name: 'Palais des merveilles', desc: 'Atteindre le niveau de décoration 15', gold: 2000 },
    { id: 'casinoLegend1', metric: 'casinoLegend', goal: 1, name: 'Coup de chance incroyable', desc: 'Gagner un lot incroyable dans la caisse de Grignotor', gold: 500 },
    // Pêche
    { id: 'fish1', metric: 'fishCaught', goal: 1, name: 'Première prise', desc: 'Pêcher un poisson', gold: 50 },
    { id: 'fish10', metric: 'fishCaught', goal: 10, name: 'Pêcheur du dimanche', desc: 'Pêcher 10 poissons', gold: 150 },
    { id: 'fish100', metric: 'fishCaught', goal: 100, name: 'Pêcheur aguerri', desc: 'Pêcher 100 poissons', gold: 600 },
    { id: 'fish500', metric: 'fishCaught', goal: 500, name: 'Loup de mer', desc: 'Pêcher 500 poissons', gold: 2000 },
    { id: 'species25', metric: 'fishSpecies', goal: 25, name: 'Naturaliste', desc: 'Inscrire 25 espèces au Pêchédex', gold: 300 },
    { id: 'species50', metric: 'fishSpecies', goal: 50, name: 'Ichtyologue', desc: 'Inscrire 50 espèces au Pêchédex', gold: 1000 },
    { id: 'species100', metric: 'fishSpecies', goal: 100, name: 'Encyclopédiste', desc: 'Inscrire 100 espèces au Pêchédex', gold: 5000 },
    { id: 'species150', metric: 'fishSpecies', goal: 150, name: 'Chasseur d\'intempéries', desc: 'Inscrire 150 espèces au Pêchédex', gold: 8000 },
    { id: 'species200', metric: 'fishSpecies', goal: 200, name: 'Pêchédex complet', desc: 'Inscrire les 200 espèces au Pêchédex (intempéries comprises)', gold: 15000 },
    { id: 'streak25', metric: 'fishStreak', goal: 25, name: 'Main sûre', desc: 'Pêcher 25 poissons d\'affilée sans en rater un', gold: 500 },
    { id: 'streak100', metric: 'fishStreak', goal: 100, name: 'Imperturbable', desc: 'Pêcher 100 poissons d\'affilée sans en rater un', gold: 3000 },
    { id: 'fishLegend1', metric: 'fishLegend', goal: 1, name: 'Prise légendaire', desc: 'Pêcher un poisson légendaire', gold: 1500 },
    { id: 'treasure1', metric: 'fishTreasures', goal: 1, name: 'Chasseur de trésor', desc: 'Pêcher un trésor', gold: 200 },
    { id: 'treasure10', metric: 'fishTreasures', goal: 10, name: 'Trésors engloutis', desc: 'Pêcher 10 trésors', gold: 1000 },
    { id: 'xmas1', metric: 'xmasEvents', goal: 1, name: 'Magie de Noël', desc: 'Attraper un flocon d\'or ou une étoile filante (décembre)', gold: 200 },
    { id: 'xmasflake10', metric: 'xmasFlakes', goal: 10, name: 'Chasseur de flocons', desc: 'Attraper 10 flocons d\'or', gold: 1000 },
    { id: 'xmasstar5', metric: 'xmasStars', goal: 5, name: 'Vœux exaucés', desc: 'Attraper 5 étoiles filantes', gold: 1000 },
    { id: 'xmas25', metric: 'xmasEvents', goal: 25, name: 'Esprit de Noël', desc: 'Attraper 25 merveilles de Noël (flocons, étoiles, Père Grokk)', gold: 2500 },
    { id: 'santa1', metric: 'xmasSanta', goal: 1, name: 'J\'ai vu le Père Grokk !', desc: 'Attraper le Père Grokk dans son traîneau', gold: 1500 },
    { id: 'santa3', metric: 'xmasSanta', goal: 3, name: 'Ami du Père Grokk', desc: 'Attraper le Père Grokk 3 fois', gold: 4000 },
    { id: 'advent25', metric: 'adventDays', goal: 25, name: 'Lutin de l’Avent', desc: 'Ouvrir les 25 cases du calendrier de l’Avent', gold: 2500 },
    { id: 'lore1', metric: 'loreFragments', goal: 1, name: 'Quelque chose cloche…', desc: 'Trouver un fragment du journal de l\'Archiviste (le virus GROKK.EXE)', gold: 500 },
    { id: 'lore8', metric: 'loreFragments', goal: 8, name: 'Chasseur de bugs', desc: 'Retrouver les 8 fragments du journal de l\'Archiviste', gold: 3000 },
    { id: 'antidote', metric: 'loreSolved', goal: 1, name: 'Antivirus', desc: 'Injecter l\'antidote dans le terminal (l\'énigme de GROKK.EXE)', gold: 5000 },
    { id: 'worldboss1', metric: 'worldBoss', goal: 1, name: 'Tombeur du Père Grokk', desc: 'Participer à la chute du Père Grokk (World Boss de décembre)', gold: 2000 },
    // Carte du monde : secrets cachés (en se déplaçant librement) et cadeaux du sapin / du bonhomme de neige (décembre)
    { id: 'mapsecret1', metric: 'mapSecrets', goal: 1, name: 'Œil de lynx', desc: 'Trouver un secret caché sur la carte du monde', gold: 300 },
    { id: 'mapsecret6', metric: 'mapSecrets', goal: 6, name: 'Explorateur du royaume', desc: 'Trouver 6 secrets cachés sur la carte du monde', gold: 1500 },
    { id: 'mapsecret12', metric: 'mapSecrets', goal: 12, name: 'Cartographe légendaire', desc: 'Trouver les 12 secrets cachés de la carte du monde', gold: 5000 },
    { id: 'mapgift10', metric: 'mapGifts', goal: 10, name: 'Lutin de la place', desc: 'Recevoir 10 cadeaux du grand sapin ou du bonhomme de neige (décembre)', gold: 1500 },
    { id: 'party1', metric: 'partyGames', goal: 1, name: 'Fêtard', desc: 'Jouer une partie de Looteur-Party', gold: 200 },
    { id: 'party25', metric: 'partyGames', goal: 25, name: 'Pilier de la fête', desc: 'Jouer 25 parties de Looteur-Party', gold: 2000 },
    { id: 'partywin1', metric: 'partyWins', goal: 1, name: 'Roi de la fête', desc: 'Gagner un mini-jeu de Looteur-Party (ou décrocher l\'or en coopération)', gold: 500 },
    { id: 'partywin10', metric: 'partyWins', goal: 10, name: 'Légende de la fête', desc: 'Gagner 10 mini-jeux de Looteur-Party', gold: 3000 },
    // Looteur-Party : un groupe de succès par mini-jeu
    { id: 'laser1', metric: 'pwLasers', goal: 1, name: 'Ninja des lasers', desc: 'Gagner une partie de Laser mortel', gold: 300 },
    { id: 'laser10', metric: 'pwLasers', goal: 10, name: 'Fantôme rouge', desc: 'Gagner 10 parties de Laser mortel', gold: 2000 },
    { id: 'laser80', metric: 'pLaserBest', goal: 80, name: 'Inarrêtable', desc: 'Survivre 80 secondes au Laser mortel', gold: 1200 },
    { id: 'tri40', metric: 'pTriBest', goal: 40, name: 'Lutin trieur', desc: 'Marquer 40 points au Tapis trieur', gold: 300 },
    { id: 'tri100', metric: 'pTriBest', goal: 100, name: 'Maître trieur', desc: 'Marquer 100 points au Tapis trieur', gold: 2000 },
    { id: 'trihidden', metric: 'pTriHidden', goal: 50, name: 'Détecteur de monstres', desc: 'Démasquer 50 monstres cachés dans les paquets du Tapis trieur', gold: 1500 },
    { id: 'tri5', metric: 'pwTri', goal: 5, name: 'Champion du tri', desc: 'Gagner 5 parties de Tapis trieur', gold: 1200 },
    { id: 'boule25', metric: 'pBouleCrush', goal: 25, name: 'Rouleau compresseur', desc: 'Écraser 25 joueurs avec la Boule à piques', gold: 600 },
    { id: 'boule100', metric: 'pBouleCrush', goal: 100, name: 'Écrabouilleur', desc: 'Écraser 100 joueurs avec la Boule à piques', gold: 2500 },
    { id: 'boulesurv', metric: 'pBouleSurvive', goal: 10, name: 'Insaisissable', desc: 'Tenir jusqu\'au bout face à la Boule à piques 10 fois', gold: 1200 },
    { id: 'cuisine20', metric: 'pCuisineServed', goal: 20, name: 'Commis de cuisine', desc: 'Servir 20 plats en Cuisine en folie', gold: 400 },
    { id: 'cuisine200', metric: 'pCuisineServed', goal: 200, name: 'Toque d\'or', desc: 'Servir 200 plats en Cuisine en folie', gold: 3000 },
    { id: 'cuisinegold', metric: 'pwCuisine', goal: 5, name: 'Chef étoilé', desc: 'Décrocher 5 médailles d\'or en Cuisine en folie', gold: 2000 },
    { id: 'sol1', metric: 'pwSol', goal: 1, name: 'Patineur', desc: 'Gagner une partie de Sol fragile', gold: 300 },
    { id: 'sol10', metric: 'pwSol', goal: 10, name: 'Roi de la banquise', desc: 'Gagner 10 parties de Sol fragile', gold: 2000 },
    { id: 'sol60', metric: 'pSolBest', goal: 60, name: 'Pied léger', desc: 'Tenir 60 secondes sur le Sol fragile', gold: 800 },
    { id: 'patate50', metric: 'pPatatePass', goal: 50, name: 'Patate brûlante', desc: 'Refiler la bombe 50 fois à la Patate chaude', gold: 500 },
    { id: 'patate200', metric: 'pPatatePass', goal: 200, name: 'Jongleur d\'explosifs', desc: 'Refiler la bombe 200 fois à la Patate chaude', gold: 2000 },
    { id: 'patate5', metric: 'pwPatate', goal: 5, name: 'Démineur', desc: 'Gagner 5 parties de Patate chaude', gold: 1200 },
    { id: 'runes6', metric: 'pRunesBest', goal: 6, name: 'Bonne mémoire', desc: 'Réussir 6 manches d\'affilée aux Runes de Simon', gold: 600 },
    { id: 'runes10', metric: 'pRunesBest', goal: 10, name: 'Mémoire d\'éléphant', desc: 'Réussir 10 manches aux Runes de Simon', gold: 2500 },
    { id: 'runeswin', metric: 'pwRunes', goal: 5, name: 'Mage des runes', desc: 'Gagner 5 parties de Runes de Simon', gold: 1200 },
    { id: 'duel20', metric: 'pDuelRounds', goal: 20, name: 'Gâchette', desc: 'Gagner 20 manches de Dégaine !', gold: 500 },
    { id: 'duelfast', metric: 'pDuelFast', goal: 10, name: 'Plus rapide que son ombre', desc: 'Gagner 10 manches de Dégaine ! en moins de 0,35 s', gold: 1500 },
    { id: 'duelwin', metric: 'pwDuel', goal: 5, name: 'Shérif', desc: 'Gagner 5 parties de Dégaine !', gold: 1200 },
    { id: 'sumo1', metric: 'pwSumo', goal: 1, name: 'Lutteur', desc: 'Gagner une partie de Sumo glissant', gold: 300 },
    { id: 'sumo10', metric: 'pwSumo', goal: 10, name: 'Yokozuna', desc: 'Gagner 10 parties de Sumo glissant', gold: 2000 },
    { id: 'chateau200', metric: 'pChateauKills', goal: 200, name: 'Gardien des remparts', desc: 'Abattre 200 monstres en Défense du château', gold: 600 },
    { id: 'chateau1000', metric: 'pChateauKills', goal: 1000, name: 'Fléau des gobelins', desc: 'Abattre 1 000 monstres en Défense du château', gold: 3000 },
    { id: 'chateaugold', metric: 'pwChateau', goal: 5, name: 'Héros du royaume', desc: 'Décrocher 5 médailles d\'or en Défense du château', gold: 2000 },
    { id: 'partyall5', metric: 'partyAllWon', goal: 5, name: 'Polyvalent', desc: 'Gagner 5 mini-jeux différents de Looteur-Party', gold: 1500 },
    { id: 'partyall10', metric: 'partyAllWon', goal: 10, name: 'Touche-à-tout', desc: 'Gagner chacun des 10 mini-jeux de Looteur-Party', gold: 5000 },
    { id: 'ptour1', metric: 'ptourGames', goal: 1, name: 'Invité d\'honneur', desc: 'Aller au bout d\'un Tournoi Looteur-Party (les 10 mini-jeux et la cérémonie)', gold: 500 },
    { id: 'ptourpodium', metric: 'ptourPodiums', goal: 5, name: 'Habitué du podium', desc: 'Finir 5 fois dans les 3 premiers d\'un Tournoi Looteur-Party', gold: 2500 },
    { id: 'ptourwin1', metric: 'ptourWins', goal: 1, name: 'Acclamé par les boss', desc: 'Gagner un Tournoi Looteur-Party', gold: 2000 },
    { id: 'ptourwin5', metric: 'ptourWins', goal: 5, name: 'Idole des boss', desc: 'Gagner 5 Tournois Looteur-Party', gold: 6000 },
    { id: 'party100', metric: 'partyGames', goal: 100, name: 'Âme de la fête', desc: 'Jouer 100 parties de Looteur-Party', gold: 4000 },
    { id: 'contest1', metric: 'fishContest', goal: 1, name: 'Roi de l\'étang', desc: 'Gagner le concours de pêche du jour', gold: 500 },
    { id: 'contest10', metric: 'fishContest', goal: 10, name: 'Légende du ponton', desc: 'Gagner 10 concours de pêche du jour', gold: 3000 },
  ];
  const COUNTERS = ['chests', 'legendary', 'recycled', 'fused', 'rerolled', 'betsWon', 'firstblood', 'double', 'massacre', 'subs', 'bossWins', 'dungeonBest', 'alchemy', 'soloTroll', 'soloDragon', 'soloSorcier', 'expeditionBest',
    'trollWins', 'dragonWins', 'sorcierWins', 'kothWins', 'clansWins', 'clansMvp', 'goldBest', 'relics', 'challengeWins', 'heroWins',
    'legendWins', 'heroTroll', 'heroDragon', 'heroSorcier', 'techs', 'sold', 'bought',
    'mimicWins', 'licheWins', 'maexxnaWins', 'soloMimic', 'soloLiche', 'soloMaexxna', 'heroMimic', 'heroLiche', 'heroMaexxna', 'rushBest', 'pets', 'petFollowers', 'petFinds',
    'casinoPlays', 'jackpots', 'casinoLegend', 'svBestWave', 'svBosses', 'decoLevel',
    'legendTroll', 'legendDragon', 'legendSorcier', 'legendMimic', 'legendLiche', 'legendMaexxna', 'goldPeak',
    'etherWins', 'lilithWins', 'daedraWins', 'soloEther', 'soloLilith', 'soloDaedra', 'heroEther', 'heroLilith', 'heroDaedra',
    'legendEther', 'legendLilith', 'legendDaedra', 'fabuleuxWins', 'mythiqueWins', 'divinWins',
    'fishCaught', 'fishSpecies', 'fishTreasures', 'fishLegend', 'fishRod', 'tourneyWins', 'tourneyBest', 'fishContest', 'fishStreak', 'worldBoss', 'loreFragments', 'loreSolved', 'xmasEvents', 'xmasFlakes', 'xmasStars', 'xmasSanta', 'adventDays', 'adventNoel', 'mapSecrets', 'mapGifts', 'partyGames', 'partyWins', 'ptourGames', 'ptourWins', 'ptourPodiums',
    'pwLasers', 'pwTri', 'pwBoule', 'pwCuisine', 'pwSol', 'pwPatate', 'pwRunes', 'pwDuel', 'pwSumo', 'pwChateau',
    'pLaserBest', 'pTriBest', 'pTriHidden', 'pBouleCrush', 'pBouleSurvive', 'pCuisineServed', 'pSolBest', 'pPatatePass', 'pRunesBest', 'pDuelRounds', 'pDuelFast', 'pChateauKills'];
  // Compteurs de record : la fusion d'un fantôme garde le maximum au lieu d'additionner.
  const MAX_COUNTERS = ['dungeonBest', 'expeditionBest', 'goldBest', 'techs', 'rushBest', 'pets', 'petFollowers', 'svBestWave', 'decoLevel', 'goldPeak', 'fishSpecies', 'fishRod', 'tourneyBest', 'fishStreak', 'worldBoss', 'loreFragments', 'loreSolved', 'pLaserBest', 'pTriBest', 'pSolBest', 'pRunesBest'];
  // Exploit « vaincre ce boss seul » : compteur incrémenté par boss.
  const SOLO_BOSS_COUNTER = { troll: 'soloTroll', dragon: 'soloDragon', sorcier: 'soloSorcier', mimic: 'soloMimic', liche: 'soloLiche', maexxna: 'soloMaexxna', ether: 'soloEther', lilith: 'soloLilith', daedra: 'soloDaedra' };
  // Victoires contre chaque boss (Combat de Boss et Défi des boss confondus).
  const BOSS_WIN_COUNTER = { troll: 'trollWins', dragon: 'dragonWins', sorcier: 'sorcierWins', mimic: 'mimicWins', liche: 'licheWins', maexxna: 'maexxnaWins', ether: 'etherWins', lilith: 'lilithWins', daedra: 'daedraWins' };
  // Défi des boss réussi en Héroïque ou plus : débloque la peau légendaire du boss.
  const HERO_BOSS_COUNTER = { troll: 'heroTroll', dragon: 'heroDragon', sorcier: 'heroSorcier', mimic: 'heroMimic', liche: 'heroLiche', maexxna: 'heroMaexxna', ether: 'heroEther', lilith: 'heroLilith', daedra: 'heroDaedra' };
  // Défi des boss réussi en Légendaire ou plus, par boss (skins d'exploit à 100 victoires).
  const LEGEND_BOSS_COUNTER = { troll: 'legendTroll', dragon: 'legendDragon', sorcier: 'legendSorcier', mimic: 'legendMimic', liche: 'legendLiche', maexxna: 'legendMaexxna', ether: 'legendEther', lilith: 'legendLilith', daedra: 'legendDaedra' };

  function achievementValue(character, metric) {
    if (metric === 'battles' || metric === 'kills' || metric === 'wins') return (character.record && character.record[metric]) || 0;
    if (metric === 'level') return character.level || 1;
    if (metric === 'cosmetics') return (character.owned || []).filter((id) => !(COSMETICS[id] && COSMETICS[id].empty)).length; // les articles « Vide » ne comptent pas
    if (metric === 'setPieces') return Math.max(0, ...setBonus(character.equipment).sets.map((x) => x.pieces));
    if (metric === 'partyAllWon') return Object.values(PARTY_WIN_COUNTER).filter((k) => character.counters && character.counters[k] > 0).length; // mini-jeux différents gagnés
    return (character.counters && character.counters[metric]) || 0;
  }

  function achievementState(character, a) {
    const value = achievementValue(character, a.metric);
    const done = value >= a.goal;
    const claimed = !!(character.claimed && character.claimed.includes(a.id));
    return { value: Math.min(value, a.goal), done, claimed };
  }

  function achievementById(id) {
    return ACHIEVEMENTS.find((a) => a.id === id) || null;
  }

  // ---------- Événements de bataille (choisis par l'admin) ----------
  const BATTLE_EVENTS = {
    double: { label: 'Loot double', icon: '💰', color: '#ffb000', desc: 'Toute l\'XP, les golds et les coffres gagnés pendant la bataille sont doublés.' },
    fog: { label: 'Brouillard', icon: '🌫️', color: '#cfd8e3', desc: 'Des nappes de brouillard apparaissent et disparaissent : on ne peut y être ciblé que de très près.' },
    fast: { label: 'Zone rapide', icon: '⚡', color: '#5fd3ff', desc: 'Tous les combattants se déplacent 5 fois plus vite.' },
    meteors: { label: 'Pluie de météores', icon: '☄️', color: '#ff6b2a', desc: 'Des météores de feu s\'écrasent au hasard sur l\'arène et font très mal.' },
  };

  // ---------- Modes de jeu (choisis par l'admin avant d'ouvrir la file) ----------
  const GAME_MODES = {
    br: {
      label: 'Battle Royale', icon: '⚔️', color: '#ffb000', coop: false, minPlayers: 2,
      desc: 'Chacun pour soi : le dernier debout l\'emporte.',
    },
    boss: {
      label: 'Combat de Boss', icon: '👹', color: '#7ccf6a', coop: true, minPlayers: 1,
      desc: 'Tout le monde s\'allie contre un boss géant (Troll, Dragon, Magicien, Mimic, Liche de glace, Maexxna, Fantôme, Chat ou Succube). On gagne ensemble… ou on perd ensemble.',
    },
    dungeon: {
      label: 'Raid de Donjon', icon: '🏰', color: '#5fd3ff', coop: true, minPlayers: 1,
      desc: 'Salle après salle, les aventuriers affrontent des monstres de plus en plus forts. Pas de réapparition !',
    },
    koth: {
      label: 'Roi de la Colline', icon: '👑', color: '#ffd23f', coop: false, minPlayers: 2,
      desc: 'Chacun pour soi, mais personne n\'est éliminé : tenez la colline pour marquer des points. Les morts reviennent au combat.',
    },
    clans: {
      label: 'Guerre des clans', icon: '⚔️', color: '#ff6b9a', coop: false, minPlayers: 2,
      desc: 'Rouges contre Bleus (!rouge ou !bleu) : détruisez le cristal adverse et protégez le vôtre. Les morts reviennent, de plus en plus tard.',
    },
    rush: {
      label: 'Boss Rush', icon: '💀', color: '#ff4d6d', coop: true, minPlayers: 1,
      desc: 'Les boss s\'enchaînent, de plus en plus forts ! Entre deux boss, le chat vote : bonus, résurrection ou quitte ou double. Jusqu\'où irez-vous ?',
    },
    tourney: {
      label: 'Tournoi', icon: '🏆', color: '#ffb84d', coop: false, minPlayers: 2,
      desc: 'Un tableau à élimination directe : des duels entre joueurs de puissance proche, le gagnant monte dans l\'arbre jusqu\'à la grande finale. Plus on monte, plus on gagne !',
    },
    worldboss: {
      label: 'World Boss', icon: '🎅', color: '#e8343a', coop: true, minPlayers: 1, world: true,
      desc: 'Le Père Grokk et son milliard de PV ! Tous les joueurs du site le combattent ensemble, partie après partie (2 min chacune) : sa vie baisse pour de bon. Ceux qui ont participé à sa chute gagnent des récompenses uniques.',
    },
    party: {
      label: 'Looteur-Party', icon: '🎉', color: '#ff7ad9', coop: false, party: true, minPlayers: 2,
      desc: 'Un mini-jeu tiré au hasard (annoncé dans la file) où tes stats ne comptent pas : seuls tes réflexes ! Joue depuis ta fiche avec ZQSD (ou les flèches) et Espace.',
    },
    partytour: {
      label: 'Tournoi Looteur-Party', icon: '🎊', color: '#ffb0f0', coop: false, party: true, tour: true, minPlayers: 2,
      desc: 'Les 10 mini-jeux de la Looteur-Party, une fois chacun dans un ordre au hasard ! Chacun rapporte des points secrets selon ta place. À la fin, grande cérémonie sur la scène de Lilith : les boss éliminent les moins bons un par un… et acclament le champion. Plus tu finis haut, plus tu gagnes !',
    },
    gold: {
      label: 'Golden Shower', icon: '🪙', color: '#ffd23f', coop: false, bonus: true, minPlayers: 1,
      desc: 'Mode bonus, sans combat : une pluie de pièces d\'or et de coffres s\'abat sur l\'arène. Chacun garde ce qu\'il ramasse !',
    },
  };

  /*
   * Roi de la Colline : 2 min 30 de combat, chacun pour soi. Une grande colline (cercle au sol) change de place toutes
   * les 30 s (annoncée 5 s avant). Chaque seconde passée dessus rapporte 2 points à chacun, 5 points si l'on y est SEUL
   * (le Roi) ; un kill rapporte 2 points. Les combattants hors de la colline y retournent dès qu'ils n'ont personne à portée. Les morts reviennent au bord de l'arène au bout de 4 s, protégés 1,5 s.
   * Le meilleur score gagne (égalité : le plus de kills, puis au hasard).
   */
  /*
   * Guerre des clans : deux équipes (choisies avec !rouge / !bleu, sinon dans la plus petite), chacune protège son
   * cristal. Le cristal se défend (il tire sur les ennemis proches). Les morts reviennent dans leur camp au bout de
   * 5 s, puis 5 s de plus à chaque nouvelle mort (30 s au plus). L'équipe la moins nombreuse est renforcée.
   * Fin : cristal détruit, ou au bout de 3 min le cristal le plus entamé perd (dès 1 min 30, les cristaux prennent ×3).
   */
  const CLANS = {
    teams: {
      rouge: { label: 'Rouges', icon: '🔴', color: '#ff4d6d', cmd: '!rouge' },
      bleu: { label: 'Bleus', icon: '🔵', color: '#3fa0ff', cmd: '!bleu' },
    },
    duration: 180,
    overtimeAt: 90, // « mort subite » : les cristaux subissent ×3
    overtimeMult: 3,
    crystal: { hpBase: 400, hpPerEnemy: 60, radius: 34, damage: 10, cooldown: 1.2, range: 170 },
    respawn: { base: 5, step: 5, max: 30 },
    protect: 1.5,
    underdog: 1.75, // bonus max (vie et dégâts) de l'équipe la plus faible : √(puissance forte / puissance faible)
    // Ciblage : un cristal « paraît » plus proche ; un ennemi près de notre cristal ou collé à nous passe avant.
    aggro: { crystal: 0.35, defendRadius: 260, defend: 0.5, selfDefense: 90, close: 0.3 },
    reward: { xp: 600, gold: 120, chests: 3 }, // pour chaque humain de l'équipe gagnante (×3)
    mvpChests: 3, // + 3 coffres pour le meilleur combattant (le plus de dégâts)
  };
  // `big` / `small` : puissance totale (somme des puissances, PWR-1) de l'équipe forte et de l'équipe faible.
  function clanUnderdog(big, small) {
    if (!small || !big || small >= big) return 1;
    return Math.min(CLANS.underdog, Math.sqrt(big / small));
  }
  function clanRespawnDelay(deaths) {
    const R = CLANS.respawn;
    return Math.min(R.max, R.base + R.step * Math.max(0, deaths - 1));
  }

  /*
   * Ruée vers l'or (mode bonus) : pas de combat. Pendant 75 s, les combattants se baladent au hasard et ramassent ce
   * qui tombe du ciel : pièces (1 gold, 2 pendant le Jackpot), coffres (plus rares), sacs d'or et bonus. Ils foncent
   * vers un coffre ou un bonus tout proche. La Chance agrandit le rayon de ramassage (l'aimant naturel).
   * Les 15 dernières secondes : JACKPOT, pluie ×3 et pièces doublées.
   */
  const GOLD = {
    duration: 75,
    jackpotAt: 60,
    jackpot: { rain: 3, value: 2 },
    coins: { base: 12, perPlayer: 1, max: 40, fall: 0.7, life: 4 }, // pièces par seconde ; chute et durée au sol (s)
    chests: { every: 6, perPlayers: 15, fall: 1.4, life: 8 }, // 1 coffre toutes les 6 s (+1 par tranche de 15 joueurs)
    items: {
      every: 5, fall: 1, life: 7,
      kinds: {
        sac: { icon: '💰', label: 'Sac d\'or', gold: 25 },
        aimant: { icon: '🧲', label: 'Aimant', duration: 8, pickupMult: 3 },
        etoile: { icon: '⭐', label: 'Étoile', duration: 6, speedMult: 1.7 },
      },
    },
    pickup: 22, // rayon de ramassage (px)…
    luckPickup: 1.5, // … +1,5 px par point de Chance, 60 px au plus
    pickupMax: 60,
    speed: 95, // vitesse de balade, proportionnelle à la Vitesse du personnage (×1,6 au plus)
    lure: 160, // un coffre ou un bonus à moins de 160 px attire
    bestChests: 1, // + 1 coffre pour le meilleur ramasseur (Roi du butin)
  };
  function goldPickup(luck) {
    return Math.min(GOLD.pickupMax, GOLD.pickup + GOLD.luckPickup * Math.max(0, luck || 0));
  }

  const KOTH = {
    duration: 150,
    hill: { radius: 170, moveEvery: 30, warn: 5, margin: 220, minJump: 320 },
    points: { hill: 2, king: 5, kill: 2 },
    respawn: 4,
    protect: 1.5,
  };

  /*
   * Tournoi : tableau à élimination directe (32 joueurs au plus). Au lancement, les combattants sont classés par
   * puissance et appariés deux par deux dans l'ordre (les plus forts ensemble, les plus faibles ensemble) ; si leur
   * nombre est impair, les trois plus faibles s'affrontent dans un 1v1v1. Les tours suivants suivent l'arbre : le
   * gagnant du match k affronte celui du match voisin (un nombre impair de matchs → les trois derniers forment un 1v1v1).
   * Les matchs se jouent l'un après l'autre (du plus faible au plus fort dans chaque tour), entre deux affichages de
   * l'arbre. Chaque match repart à pleine vie ; le plus faible du match est renforcé (Rules.powerUnderdog). Une zone
   * se referme au bout de 30 s ; à 90 s, le plus en forme gagne.
   * Récompenses : participation (100 XP) pour tous, puis pour chaque match gagné au tour r (0 = premier tour)
   * 120 + 60 r XP, 15 + 10 r golds et 1 coffre ; le champion gagne en plus 600 XP, 100 golds et 3 coffres.
   */
  const TOURNEY = {
    maxPlayers: 32,
    bracketTime: 6, // affichage de l'arbre entre deux matchs (s)
    firstBracketTime: 8, // premier affichage (présentation du tableau)
    resultTime: 2.5, // pause sur le vainqueur d'un match avant de revenir à l'arbre
    zone: { at: 30, duration: 30, minRadius: 90 },
    maxDuration: 90,
    matchWin: { xp: 120, xpPerRound: 60, gold: 15, goldPerRound: 10, chests: 1 },
    champion: { xp: 600, gold: 100, chests: 3 },
  };

  /*
   * Arbre du tournoi (fonction pure) : entries = [{ key, power }] → { rounds: [[{ id, round, slots, from }]] }.
   * Premier tour : classement par puissance décroissante (ordre d'entrée en cas d'égalité), paires dans l'ordre,
   * 1v1v1 des trois derniers si le nombre est impair. Tours suivants : slots vides (null) remplis par les gagnants
   * des matchs `from`. Le dernier tour contient un seul match : la finale.
   */
  function tourneyBracket(entries) {
    const list = entries.map((e, i) => ({ ...e, i })).sort((a, b) => (b.power || 0) - (a.power || 0) || a.i - b.i);
    const groups = (n) => {
      // Tailles des matchs d'un tour de n éléments : des paires, et un trio à la fin si n est impair.
      if (n < 2) return [];
      if (n === 3) return [3];
      const sizes = Array(Math.floor(n / 2)).fill(2);
      if (n % 2) sizes[sizes.length - 1] = 3;
      return sizes;
    };
    const rounds = [];
    let at = 0;
    rounds.push(groups(list.length).map((size, m) => {
      const slots = list.slice(at, at + size).map((e) => e.key);
      at += size;
      return { id: `r0m${m}`, round: 0, slots, from: null };
    }));
    while (rounds[rounds.length - 1].length > 1) {
      const prev = rounds[rounds.length - 1];
      const r = rounds.length;
      at = 0;
      rounds.push(groups(prev.length).map((size, m) => {
        const from = prev.slice(at, at + size).map((x) => x.id);
        at += size;
        return { id: `r${r}m${m}`, round: r, slots: from.map(() => null), from };
      }));
    }
    return { rounds };
  }

  // Nom d'un tour du tableau, d'après son nombre de matchs : 1 → finale, 2 → demi-finales, 3-4 → quarts…
  function tourneyRoundName(matches) {
    if (matches <= 1) return 'Finale';
    if (matches === 2) return 'Demi-finales';
    if (matches <= 4) return 'Quarts de finale';
    if (matches <= 8) return 'Huitièmes de finale';
    return 'Seizièmes de finale';
  }

  // Gains d'un joueur du tournoi : `wins` matchs gagnés (aux tours 0, 1, … wins - 1), et le titre de champion.
  function tourneyReward(wins, champion = false) {
    const M = TOURNEY.matchWin;
    const out = { xp: 0, gold: 0, chests: 0 };
    for (let r = 0; r < wins; r++) {
      out.xp += M.xp + M.xpPerRound * r;
      out.gold += M.gold + M.goldPerRound * r;
      out.chests += M.chests;
    }
    if (champion) {
      out.xp += TOURNEY.champion.xp;
      out.gold += TOURNEY.champion.gold;
      out.chests += TOURNEY.champion.chests;
    }
    return out;
  }

  /*
   * Combat de Boss : la vie et les dégâts du Troll dépendent du nombre de combattants au lancement.
   * À 66 % puis 33 % de vie, il passe une phase : plus de dégâts et d'attaques par seconde.
   */
  const BOSS = {
    id: 'troll',
    kind: 'troll',
    name: 'Grokk le Troll',
    short: 'Grokk',
    icon: '👹',
    color: '#7ccf6a',
    desc: 'Une brute : coups de massue qui balaient, onde de choc et rochers lancés sur les groupes.',
    marks: [0.66, 0.33], // coches de la barre de vie
    hpBase: 200,
    hpPerPlayer: 300,
    damageBase: 6,
    damagePerPlayer: 0.2,
    cooldown: 1.5, // secondes entre deux coups de massue
    speed: 62,
    radius: 58, // taille au sol (les combattants font 16)
    reduction: 0.15,
    precision: 0.2,
    dodge: 0.02,
    cleaveRadius: 75, // le coup de massue touche aussi les combattants proches de la cible…
    cleaveRatio: 0.5, // … à 50 % des dégâts
    // Attaques spéciales en alternance, annoncées au sol 1,3 s avant l'impact :
    // onde de choc autour du Troll, puis rocher lancé sur le plus gros groupe de combattants.
    slam: { every: 6.5, warn: 1.3, radius: 150, rockRadius: 100, ratio: 1.1 },
    phases: [
      { at: 0.66, damageMult: 1.3, attackSpeedMult: 1.35, label: 'LE TROLL S\'ÉNERVE !' },
      { at: 0.33, damageMult: 1.3, attackSpeedMult: 1.35, label: 'LE TROLL EST FURIEUX !' },
    ],
    enrageAt: 150, // au-delà de 2 min 30, rage finale : dégâts ×3
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 }, // pour TOUS les participants si le Troll est vaincu
  };

  /*
   * Pyrax le Dragon : souffle de feu en cône et coup de queue ; à 75 % et 30 % il s'envole (seuls les combattants
   * à distance peuvent le toucher) et bombarde le sol ; à 50 % il s'enfuit pondre des œufs qu'il faut détruire
   * avant l'éclosion (sinon : dragonnets).
   */
  const DRAGON = {
    id: 'dragon',
    kind: 'dragon',
    name: 'Pyrax le Dragon',
    short: 'Pyrax',
    icon: '🐉',
    color: '#ff6b2a',
    desc: 'Crache le feu, s\'envole hors de portée du corps à corps et pond des œufs à détruire avant l\'éclosion.',
    marks: [0.75, 0.5, 0.3],
    hpBase: 200,
    hpPerPlayer: 400,
    damageBase: 6,
    damagePerPlayer: 0.2,
    cooldown: 1.6, // coups de griffes
    speed: 70,
    radius: 60,
    reduction: 0.15,
    precision: 0.2,
    dodge: 0.02,
    range: 45,
    cleaveRadius: 70,
    cleaveRatio: 0.4,
    specialEvery: 7, // en alternance : souffle de feu, puis coup de queue
    breath: { warn: 1.4, length: 340, angle: 0.5, ratio: 1.2 }, // cône (demi-angle en radians) vers le plus gros groupe
    tail: { warn: 1.1, radius: 140, ratio: 0.9 },
    // En vol : intouchable au corps à corps (portée < minRange), boules de feu sur des combattants au hasard,
    // puis atterrissage brutal sur le plus gros groupe.
    flight: { at: [0.75, 0.3], duration: 12, minRange: 150, fireballEvery: 1.2, fireballRadius: 70, fireballWarn: 1.2, fireballRatio: 0.8, landWarn: 1.4, landRadius: 160, landRatio: 1.1 },
    // Pendant l'envol, des flammèches (morceaux de son feu) tombent au sol : le travail du corps à corps.
    // Chacune abattue brûle le dragon (1 % de sa vie max) et le fait atterrir 1 s plus tôt ; elles s'éteignent à l'atterrissage.
    sprites: { per: 3, min: 2, max: 8, every: 3, hpBase: 40, hpPerPlayer: 5, damageRatio: 0.35, speed: 80, radius: 14, cooldown: 1.2, range: 26, burn: 0.01, shorten: 1 },
    // Le nid : le dragon quitte l'arène et laisse 1 œuf pour 4 combattants (3 à 10) ; ceux qui restent à son retour
    // éclosent en dragonnets. S'ils sont tous détruits, il revient plus tôt.
    // À son retour du nid, il est furieux : dégâts ×1,25 et attaques ×1,2.
    nest: { at: 0.5, duration: 16, eggsPer: 4, eggsMin: 3, eggsMax: 10, eggHpBase: 60, eggHpPerPlayer: 8, returnDamageMult: 1.25, returnAttackSpeedMult: 1.2 },
    whelp: { hpBase: 80, hpPerPlayer: 6, damageRatio: 0.6, speed: 95, radius: 18, cooldown: 1.1, range: 30 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Malvorath le Magicien des ténèbres : attaque de loin et se téléporte ; maudit des combattants (un Prêtre proche
   * les purifie) et fait tomber des zones d'ombre ; à 70 % et 20 % il se protège derrière un bouclier tant que ses
   * cristaux tiennent ; à 45 % il se dédouble en illusions fragiles.
   */
  const SORCIER = {
    id: 'sorcier',
    kind: 'sorcier',
    name: 'Malvorath le Magicien des ténèbres',
    short: 'Malvorath',
    icon: '🧙',
    color: '#9b59ff',
    desc: 'Se téléporte, maudit les héros (les Prêtres purifient), se cache derrière des cristaux et se dédouble.',
    marks: [0.7, 0.45, 0.2],
    hpBase: 180,
    hpPerPlayer: 200,
    damageBase: 7,
    damagePerPlayer: 0.2,
    cooldown: 1.3, // traits d'ombre
    speed: 55,
    radius: 30,
    reduction: 0.1,
    precision: 0.25,
    dodge: 0.05,
    range: 260,
    projectile: 'shadow',
    blinkEvery: 15, // se téléporte à un endroit au hasard de l'arène
    specialEvery: 8, // en alternance : malédiction, puis zones d'ombre
    curse: { perPlayers: 5, duration: 8, dps: 0.025, purifyRadius: 120 }, // 2,5 % de la vie max par seconde
    void: { base: 2, perPlayers: 10, max: 4, radius: 75, warn: 1.5, ratio: 0.9 },
    shield: { at: [0.7, 0.2], crystals: 4, crystalHpBase: 60, crystalHpPerPlayer: 10, regen: 0.0015 }, // soin par cristal et par seconde
    clones: { at: 0.45, count: 3, hpRatio: 0.05, damageRatio: 0.5 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Grignotor le Mimic : un coffre aux dents acérées. À 75 %, 50 % et 25 % de vie, il « copie » un héros au hasard
   * (2, puis 4, puis 6 copies de niveau 1) qui le protègent : tant que ses copies sont debout, il subit moitié moins
   * de dégâts. Il vomit le contenu de son ventre (armes, os, bile, pièces : effets différents) et bondit sur les héros.
   */
  const MIMIC = {
    id: 'mimic',
    kind: 'mimic',
    name: 'Grignotor le Mimic',
    short: 'Grignotor',
    icon: '🧰',
    color: '#d9a441',
    desc: 'Un coffre affamé : il copie les héros (2, 4 puis 6 copies), vomit armes, os, bile et pièces, et bondit sur sa proie.',
    marks: [0.75, 0.5, 0.25],
    hpBase: 200,
    hpPerPlayer: 280,
    damageBase: 5.5,
    damagePerPlayer: 0.2,
    cooldown: 1.5, // morsures
    speed: 66,
    radius: 50,
    reduction: 0.2,
    precision: 0.2,
    dodge: 0.02,
    range: 40,
    cleaveRadius: 70,
    cleaveRatio: 0.5,
    specialEvery: 6.5, // en alternance : vomi (cône vers le plus gros groupe), puis bond sur le héros le plus éloigné
    // Contenu du vomi, tiré au hasard : dégâts directs, saignement, poison + ralentissement, ou assommé.
    vomit: {
      warn: 1.3, length: 330, angle: 0.45,
      loot: {
        armes: { label: 'Armes rouillées', icon: '🗡️', color: '#c9ccd6', ratio: 1.1 },
        os: { label: 'Os pointus', icon: '🦴', color: '#efe6cf', ratio: 0.5, bleed: 0.03, duration: 5 },
        bile: { label: 'Bile acide', icon: '🤢', color: '#8fe04a', ratio: 0.35, poison: 0.025, duration: 5, slow: 0.5 },
        pieces: { label: 'Pièces maudites', icon: '🪙', color: '#ffd23f', ratio: 0.6, stun: 1.2 },
      },
    },
    leap: { warn: 1.2, radius: 110, ratio: 0.8 },
    // Copies de niveau 1 d'un héros (stats de sa classe sans équipement), un peu renforcées avec le niveau moyen.
    copies: { at: [0.75, 0.5, 0.25], counts: [2, 4, 6], hpMult: 1, damageMult: 0.5, guard: 0.6 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Givrenoire la Liche de glace : un squelette mage qui attaque de loin. Elle gèle des héros (5 s, puis de nouveau
   * 10 s plus tard) : un héros gelé subit 1 dégât par seconde, ne peut plus être ciblé, ne bouge plus, n'attaque plus
   * et ne remplit plus sa stamina, mais peut être soigné. Phase 1 : 1 puis 1 héros ; phase 2 (66 %) : 2 puis 2 ;
   * phase 3 (33 %) : elle relève tous les héros morts depuis le début (serviteurs qui meurent avec elle), sinon 3 puis 2.
   * Elle fait aussi jaillir des pics de glace sous les héros et souffle une nova de givre autour d'elle.
   */
  const LICHE = {
    id: 'liche',
    kind: 'liche',
    name: 'Givrenoire la Liche de glace',
    short: 'Givrenoire',
    icon: '❄️',
    color: '#7fd8ff',
    desc: 'Attaque de loin et se téléporte quand on l\'approche, gèle les héros (1, 2 puis 3 à la fois), lance de givre, pics de glace, et relève les morts pour se défendre.',
    marks: [0.66, 0.33],
    hpBase: 220,
    hpPerPlayer: 330,
    damageBase: 8,
    damagePerPlayer: 0.2,
    cooldown: 1.25, // éclats de glace
    speed: 50,
    radius: 32,
    reduction: 0.12,
    precision: 0.25,
    dodge: 0.04,
    range: 280,
    projectile: 'ice',
    blinkEvery: 20,
    // Elle garde ses distances : un héros à moins de 90 px → elle se téléporte 240 px plus loin (toutes les 9 s au plus),
    // en laissant une explosion de givre là où elle était (annoncée 0,8 s avant).
    escape: { radius: 90, cooldown: 9, hop: 240, trapRadius: 110, trapWarn: 0.8, trapRatio: 0.7, trapSlow: 0.7, trapSlowFor: 2 },
    specialEvery: 6.5, // en rotation : pics de glace sous des héros, lance de givre, nova de givre autour d'elle
    // dps : part de la vie max perdue par seconde dans la glace (soloDps : seul, en Défi des boss ou en Boss Rush solo)
    freeze: { first: 6, duration: 5, gap: 10, dps: 0.015, soloDps: 0.05, pattern: [[1, 1], [2, 2], [3, 2]] },
    spikes: { base: 2, perPlayers: 8, max: 5, radius: 70, warn: 1.4, ratio: 0.9, slow: 0.75, slowFor: 2 },
    nova: { radius: 170, warn: 1.2, ratio: 0.8, slow: 0.65, slowFor: 3 },
    lance: { length: 620, width: 64, warn: 1.3, ratio: 1.3, slow: 0.6, slowFor: 2 }, // ligne droite vers le héros le plus éloigné
    raise: { at: 0.33, hpRatio: 0.6, damageRatio: 0.6 }, // serviteurs : héros morts relevés avec 60 % de leurs stats
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Maexxna la Veuve noire : araignée géante au venin puissant. Elle tisse des toiles partout (les héros y sont très
   * ralentis), crache sa toile et du venin, et appelle des nuées d'araignées. À 70 % et 20 %, elle enferme des héros
   * dans des cocons (à briser pour les libérer) ; à 45 %, elle remonte au plafond, fait pleuvoir toiles et venin et
   * lâche une nuée, puis redescend en frénésie.
   */
  const MAEXXNA = {
    id: 'maexxna',
    kind: 'maexxna',
    name: 'Maexxna la Veuve noire',
    short: 'Maexxna',
    icon: '🕷️',
    color: '#c0203a',
    desc: 'Tisse des toiles qui ralentissent, empoisonne, appelle des nuées d\'araignées, enferme des héros dans des cocons.',
    marks: [0.7, 0.45, 0.2],
    hpBase: 200,
    hpPerPlayer: 280,
    damageBase: 5,
    damagePerPlayer: 0.2,
    cooldown: 1.3, // morsures venimeuses
    speed: 74,
    radius: 54,
    reduction: 0.15,
    precision: 0.2,
    dodge: 0.03,
    range: 45,
    poison: { dot: 0.012, duration: 4 }, // chaque morsure empoisonne (1,2 % de la vie max par seconde)
    specialEvery: 7, // en alternance : jet de toile (dégâts + toile au sol), puis crachat de venin en cône
    webs: { max: 8, life: 14, radius: 95, slow: 0.35, dropEvery: 5 },
    webShot: { warn: 1.2, radius: 90, ratio: 0.6 },
    spray: { warn: 1.3, length: 300, angle: 0.5, ratio: 0.45, poison: 0.02, duration: 5 },
    spiders: { every: 14, per: 3, min: 2, max: 10, alive: 14, hpBase: 30, hpPerPlayer: 4, damageRatio: 0.25, speed: 118, radius: 11, cooldown: 0.9, range: 26, poison: { dot: 0.008, duration: 3 } },
    cocoon: { at: [0.7, 0.2], base: 1, perPlayers: 6, max: 4, hpBase: 60, hpPerPlayer: 8, dps: 0.015, hold: 10 },
    ceiling: { at: 0.45, duration: 12, rainEvery: 1.5, rainRadius: 80, rainWarn: 1.2, rainRatio: 0.5, rainPoison: 0.02, spiderWave: 2, returnAttackSpeedMult: 1.2 },
    frenzy: { at: 0.2, attackSpeedMult: 1.2, speedMult: 1.2 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Ether le Fantôme : un gros fantôme insaisissable. Il esquive une grande partie des coups (et riposte aussitôt),
   * hurle, enchaîne les héros avec des chaînes spectrales et moissonne leurs âmes pour se soigner. À 70 % et 35 %, il
   * devient intangible (aucun coup ne le touche) et fait jaillir des mains spectrales qui agrippent les héros : chaque
   * main détruite le fait revenir plus tôt. À 50 %, des feux follets errants le rejoignent ; à 15 %, il devient furieux.
   */
  const ETHER = {
    id: 'ether',
    kind: 'ether',
    name: 'Ether le Fantôme',
    short: 'Ether',
    icon: '👻',
    color: '#b8c8ff',
    desc: 'Insaisissable : esquive et riposte, devient intangible en invoquant des mains spectrales, enchaîne les héros et dévore leurs âmes.',
    marks: [0.7, 0.5, 0.35, 0.15],
    hpBase: 200,
    hpPerPlayer: 300,
    damageBase: 6.5,
    damagePerPlayer: 0.2,
    cooldown: 1.25, // toucher glacial
    speed: 68,
    radius: 52,
    reduction: 0.1,
    precision: 0.25,
    dodge: 0.35, // très difficile à toucher (la Précision des héros réduit son esquive)
    counter: 0.35, // après une esquive, 35 % de chances de riposter aussitôt
    range: 70,
    specialEvery: 6.5, // en rotation : hurlement, chaînes spectrales, moisson d'âmes
    wail: { warn: 1.3, radius: 190, ratio: 0.85, slow: 0.55, slowFor: 2.5 },
    chains: { base: 2, perPlayers: 6, max: 5, warn: 1.3, width: 46, ratio: 1, stun: 1 },
    souls: { base: 2, perPlayers: 6, max: 5, radius: 75, warn: 1.4, ratio: 0.8, drain: 0.5 }, // soigne Ether de 50 % des dégâts
    intangible: { at: [0.7, 0.35], duration: 14, shorten: 1.2, wailEvery: 4, handEvery: 3.5,
      hands: { per: 3, min: 3, max: 10, hpBase: 55, hpPerPlayer: 7, damageRatio: 0.45, cooldown: 1.6, range: 70, grab: 1 } },
    wisps: { at: 0.5, base: 4, perPlayers: 4, max: 12, hpBase: 30, hpPerPlayer: 4, speed: 78, radius: 12, blast: 70, ratio: 1.2, life: 18 },
    fury: { at: 0.15, dodge: 0.15, attackSpeedMult: 1.25 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Lilith le Chat : une chatte espiègle au sourire immense. Elle bondit, lance des éventails de cartes tranchantes,
   * disparaît (seul son sourire flotte) pour frapper dans le dos, et joue au bonneteau avec les héros (ils échangent
   * leurs places). À 75 % et 40 %, elle se multiplie en illusions indiscernables : les briser toutes l'étourdit,
   * sinon elles explosent. À 50 %, un chapeau magique fait sortir des chatons ; à 10 %, sa neuvième vie la relève.
   */
  const LILITH = {
    id: 'lilith',
    kind: 'lilith',
    name: 'Lilith le Chat',
    short: 'Lilith',
    icon: '😼',
    color: '#c8925a',
    desc: 'Illusions indiscernables, disparitions, bonneteau qui échange les héros de place, chapeau à chatons et neuf vies.',
    marks: [0.75, 0.5, 0.4, 0.1],
    hpBase: 200,
    hpPerPlayer: 290,
    damageBase: 6,
    damagePerPlayer: 0.2,
    cooldown: 0.95, // coups de griffes
    speed: 92,
    radius: 46,
    reduction: 0.12,
    precision: 0.3,
    dodge: 0.12,
    range: 46,
    cleaveRadius: 60,
    cleaveRatio: 0.45,
    specialEvery: 6, // en rotation : bond, cartes, disparition, bonneteau
    pounce: { warn: 1, radius: 110, ratio: 0.9 },
    cards: { warn: 1.1, length: 320, angle: 0.55, ratio: 0.75, bleed: 0.02, duration: 4 },
    vanish: { hide: 1.4, warn: 0.7, radius: 95, ratio: 1.25 },
    shuffle: { warn: 1.6, ratio: 0.3, stun: 0.6 },
    illusions: { at: [0.75, 0.4], counts: [3, 5], duration: 14, hpRatio: 0.03, damageRatio: 0.4, blastRadius: 110, blastWarn: 1, blastRatio: 1.1, dazed: 5, dazedTaken: 1.5 },
    hat: { at: 0.5, hpBase: 140, hpPerPlayer: 16, every: 4, per: 2, alive: 12,
      kitten: { hpBase: 26, hpPerPlayer: 3, damageRatio: 0.22, speed: 125, radius: 10, cooldown: 0.8, range: 24 } },
    ninelives: { at: 0.1, heal: 0.2, attackSpeedMult: 1.25, speedMult: 1.2 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * Daedra la Succube : son fouet de feu frappe de très loin et brûle. Ses colonnes de feu traversent l'arène et
   * séparent les héros (on ne peut pas les franchir, elles brûlent), ses cercles infernaux enferment un héros avant
   * d'exploser, et elle appelle des démons de feu. À 66 %, trois portails infernaux la protègent (dégâts réduits) et
   * crachent des démons ; à 33 %, elle s'élève et embrase l'arène ; à 15 %, elle entre en furie.
   */
  const DAEDRA = {
    id: 'daedra',
    kind: 'daedra',
    name: 'Daedra la Succube',
    short: 'Daedra',
    icon: '😈',
    color: '#ff3b5c',
    desc: 'Fouet de feu à longue portée, colonnes de flammes infranchissables, cercles infernaux, portails et nuées de démons de feu.',
    marks: [0.66, 0.33, 0.15],
    hpBase: 220,
    hpPerPlayer: 280,
    damageBase: 7,
    damagePerPlayer: 0.22,
    cooldown: 1.15, // coups de fouet
    speed: 64,
    radius: 44,
    reduction: 0.15,
    precision: 0.3,
    dodge: 0.06,
    range: 175,
    projectile: 'whip',
    poison: { dot: 0.012, duration: 3 }, // chaque coup de fouet brûle (1,2 % de la vie max par seconde)
    specialEvery: 6.5, // en rotation : colonnes de feu, fouet infernal, cercle infernal
    pillars: { warn: 1.4, width: 56, ratio: 1.2, life: 8, burn: 0.01 }, // burn : part de la vie max perdue par seconde collé au mur
    lash: { warn: 1, length: 290, angle: 0.8, ratio: 1 },
    ring: { warn: 1.2, radius: 130, width: 40, life: 5, ratio: 0.6, blastWarn: 1.2, blastRatio: 1.1 },
    demons: { every: 14, per: 4, min: 2, max: 6, alive: 10, hpBase: 30, hpPerPlayer: 4, damageRatio: 0.25, speed: 105, radius: 14, cooldown: 1, range: 28, poison: { dot: 0.008, duration: 3 } },
    portals: { at: 0.66, count: 3, hpBase: 110, hpPerPlayer: 12, every: 6, guard: 0.6, dist: 190 }, // autour d'elle ; tant qu'ils tiennent : dégâts subis ×0,6, un démon par portail toutes les 6 s (et pas d'autres démons)
    inferno: { at: 0.33, duration: 12, wallEvery: 1.6, rainEvery: 1.1, rainRadius: 85, rainWarn: 1.1, rainRatio: 0.8 },
    fury: { at: 0.15, attackSpeedMult: 1.3, range: 40, demonEvery: 6 },
    phases: [],
    enrageAt: 150,
    enrageMult: 3,
    reward: { xp: 500, gold: 500, chests: 3 },
  };

  /*
   * World Boss de décembre : le Père Grokk. Sa vie est commune à tout le site (db.state.worldBoss) et ne remonte jamais :
   * chaque partie (2 min au plus) la fait baisser pour de bon. Ses phases à 66 % et 33 % suivent sa vie globale. En plus
   * des attaques de Grokk : cadeaux piégés (des paquets tombent sur les héros et explosent) et charge de rennes (une
   * bande traverse l'arène d'un bord à l'autre). Il n'est pas dans BOSSES (ni Défi des boss, ni Boss Rush).
   */
  const WORLD_BOSS = {
    maxHp: 1000000000, // l'admin peut le baisser en cours de mois (les dégâts déjà faits sont gardés)
    duration: 120,
    reward: { xp: 300, gold: 150, chests: 1 }, // chaque partie, pour tous les participants
    // Le poison (Lame empoisonnée) prend un % de la vie MAX de la cible : sur une vie commune de plusieurs millions de
    // PV, il est plafonné à poisonCap × les dégâts de l'empoisonneur par tick (2 ticks par seconde).
    poisonCap: 0.5,
    // Coup de pouce de fin d'événement : plus il y a de joueurs (humains) au lancement de la partie, plus chacun frappe fort
    // le boss (du plus grand seuil au plus petit). Appliqué à tous les dégâts faits au boss, poison compris.
    crowd: [{ min: 8, mult: 3 }, { min: 4, mult: 2 }],
    // à sa chute (avant la fin de l'événement : le 31 décembre à minuit, heure de Paris), pour tous ceux qui l'ont combattu
    // au moins une fois : un colis à récupérer dans la boîte aux lettres (courrier), en plus des skins
    defeat: { chests: 100, goldChests: 5, keys: 15, gold: 100000, emeralds: 5000, casinoTickets: 50 },
    def: {
      ...BOSS,
      id: 'pere_grokk', kind: 'pere_grokk', name: 'Père Grokk', short: 'Père Grokk', icon: '🎅', color: '#e8343a', world: true,
      desc: 'Grokk a ouvert un cadeau sans étiquette : le voilà infecté par GROKK.EXE, un virus qui veut effacer le monde le 31 décembre. Coups de massue, onde de choc, cadeaux piégés et charge de rennes.',
      gifts: { count: 4, warn: 1.6, radius: 80, ratio: 1.15 },
      reindeer: { warn: 1.5, width: 96, ratio: 1.3 },
      phases: [
        { at: 0.66, damageMult: 1.3, attackSpeedMult: 1.35, label: 'GROKK.EXE S\'EMBALLE !' },
        { at: 0.33, damageMult: 1.3, attackSpeedMult: 1.35, label: 'GROKK.EXE SURCHAUFFE !' },
      ],
      enrageAt: 9999,
    },
  };
  // Multiplicateur de dégâts contre le World Boss selon le nombre de joueurs présents (1 sous le premier seuil)
  function worldBossCrowdMult(players) {
    const step = WORLD_BOSS.crowd.find((c) => players >= c.min);
    return step ? step.mult : 1;
  }
  // Texte d'un colis du courrier (« 100 coffres, 15 clés de boss, 100 000 golds, 5 000 émeraudes »)
  const GIFT_PARTS = [['chests', 'coffre', 'coffres'], ['goldChests', 'coffre doré', 'coffres dorés'], ['keys', 'clé de boss', 'clés de boss'], ['gold', 'gold', 'golds'], ['emeralds', 'émeraude', 'émeraudes'], ['casinoTickets', 'ticket de casino', 'tickets de casino']];
  function giftText(gift) {
    const n = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
    return GIFT_PARTS.filter(([k]) => (gift && gift[k]) > 0).map(([k, one, many]) => `${n(gift[k])} ${gift[k] > 1 ? many : one}`).join(', ');
  }

  /*
   * Lore de la fin (décembre 2026) : le Père Grokk a ouvert un cadeau sans étiquette et s'est fait infecter par un virus,
   * GROKK.EXE. La « corruption » du monde monte jour après jour jusqu'au 31 décembre à 23 h 59 (heure de Paris), où il
   * exécute MONDE.SUPPRIMER() : c'est la fermeture du site. S'il tombe avant, la propagation s'effondre et la fin change.
   * Les textes de l'énigme (fragments, mot de passe) ne sont PAS ici (fichier public) : ils sont dans server/lore.js.
   */
  const LORE = {
    virus: 'GROKK.EXE',
    rattle: 'SI MOI PERDRE… ALORS TOUT LE MONDE PERDRE ! MONDE.SUPPRIMER()', // dernier râle : il détruit le site
    start: [2026, 12, 17, 0, 0], // début de la propagation (heure de Paris)
    end: [2026, 12, 31, 23, 59], // MONDE.SUPPRIMER() : fin du monde (l'admin peut la déplacer)
    minCorruption: 0.12, // corruption de départ
    fallDelay: 14, // s entre la chute de GROKK.EXE et son dernier râle (la fin du monde : film, générique, site fermé)
    defeatedFactor: 0.35, // Grokk tombé : la corruption s'effondre (× 0,35) et ne monte plus
    // Ordre des 8 fragments du journal de l'Archiviste (lieux du site) ; chacun annonce où chercher le suivant
    places: ['carte', 'tchat', 'peche', 'casino', 'maison', 'survivor', 'statistiques', 'worldboss'],
    placeLabels: { carte: 'Carte du monde', tchat: 'Taverne', peche: 'Ponton de pêche', casino: 'Casino', maison: 'Maison', survivor: 'Terres sauvages', statistiques: 'Hall des héros (Stats)', worldboss: 'Combat contre GROKK.EXE' },
    antidote: { damage: 1.15 }, // énigme résolue : +15 % de dégâts contre le World Boss (en plus du succès « Antivirus »)
    // Étapes de l'énigme qui ne s'affichent qu'à partir d'une date (heure de Paris), pour que la chasse dure jusqu'au bout
    unlock: { 5: [2026, 12, 20, 18, 0], 7: [2026, 12, 23, 18, 0], 9: [2026, 12, 26, 18, 0] },
    tries: { max: 8, window: 60 }, // essais du terminal : 8 par minute au plus
    survivor: { wave: 12, zone: 'ruines' }, // condition d'une étape : atteindre la vague 12 en passant par les Ruines
    shoutsKept: 8, // phrases de GROKK.EXE gardées pour la commande ÉCOUTE du terminal
    cipher: 'QHQXSKDU', // mot chiffré que GROKK.EXE laisse échapper (énigme)
    cipherChance: 0.3, // part des répliques de combat qui le contiennent
    tauntFirst: 2.5, // s : première réplique de GROKK.EXE après le lancement
    tauntEvery: [20, 32], // s entre deux répliques pendant le combat
    chatEvery: [35, 80], // min entre deux messages corrompus dans le tchat (plus souvent quand la corruption monte)
    taunts: {
      start: [
        'MOI DÉTRUIRE MONDE DE MINILOOTEUR SI MOI GAGNER !',
        'MOI TOUT DÉTRUIRE 31 DÉCEMBRE !',
        'HO HO HO… HO… H0… ERREUR. MOI PAS PÈRE NOËL. MOI VIRUS.',
        'VOUS FRAPPER MOI ? MOI MANGER VOS SAUVEGARDES !',
        'MOI DANS LES CÂBLES. MOI DANS LES COFFRES. MOI PARTOUT.',
        '31/12 23:59 → MONDE.SUPPRIMER()',
        'MOI PAS AIMER… A… N… T… NON ! MOI RIEN DIRE !',
        'PETITS LOOTEURS CROIRE MOI SIMPLE TROLL ? MOI 0101 TROLL.',
        'CADEAU DE MOI POUR VOUS : FIN DU MONDE. PAS REMBOURSÉ.',
        'MOI AVOIR CACHÉ BOUTS DE CARTE. VOUS JAMAIS TROUVER.',
        'COMPTE À REBOURS LANCÉ. MOI AIMER COMPTE À REBOURS.',
      ],
      fight: [
        'MOI GRIGNOTER TEXTURE DE VOTRE ÉPÉE !',
        'ERREUR 404 : PITIÉ INTROUVABLE.',
        'CTRL+C. CTRL+V. CTRL+GROKK.',
        'VOS COFFRES ? MOI LES AVOIR MIS DANS CORBEILLE.',
        'TIC… TAC… 31 DÉCEMBRE BIENTÔT…',
        'MOI ENTENDRE PÊCHEURS. MOI AUSSI AIMER POISSONS… CORROMPUS.',
        'CASINO TOUJOURS GAGNER. MOI AUSSI.',
        'FRAPPER PLUS FORT ! MOI MÊME PAS SENTIR… M-MÊME PAS…',
        'MOI MANGER UN PIXEL. MIAM. ENCORE UN.',
        'ARCHIVISTE PARLER TROP. MOI EFFACER ARCHIVISTE.',
        'VOUS CHERCHER ANTIDOTE ? HA ! MOI AVOIR MANGÉ DICTIONNAIRE.',
        'SAPIN ? MOI EN FAIRE DES 0 ET DES 1.',
      ],
      cipher: ['MOI DORMIR DANS : QHQXSKDU. VOUS JAMAIS COMPRENDRE !', 'QHQXSKDU… QHQXSKDU… MOI RIEN DIRE DE PLUS !', 'VOUS CHERCHER MOI ? QHQXSKDU. HA !'],
      low: [
        'NON… NON ! MOI PAS ÊTRE SUPPRIMÉ !',
        'SI MOI TOMBER… MOI EMPORTER VOS SOUVENIRS !',
        'M̶O̷I̸ ̵P̶L̷A̶N̷T̸E̵R̶… MOI REDÉMARRER…',
        'VOUS PAS OSER APPUYER SUR SUPPR !',
      ],
      win: [
        'MOI GAGNER. MONDE UN PEU PLUS À MOI.',
        'HA HA HA. SAUVEGARDE ÉCRASÉE.',
        'ENCORE PERDU, PETITS LOOTEURS. 31 DÉCEMBRE, TOUT FINI.',
      ],
      lose: [
        'MOI REVENIR. MOI TOUJOURS REVENIR.',
        'VOUS AVOIR JUSTE RALENTI MOI…',
        'TEMPS ÉCOULÉ ? NON. TEMPS À MOI.',
      ],
      down: ['N̷O̴N̶… M̸O̷I̵… P̶A̷S̸… F̵I̴N̶I̷…'],
    },
    // Messages corrompus dans le tchat du site ({p} : corruption en %, {d} : jours restants)
    chatLines: [
      'GROKK.EXE a rejoint le salon.',
      'MOI VOIR VOUS. MOI COMPTER JOURS. ENCORE {d}.',
      'ERREUR : monde.sav corrompu à {p} %.',
      'MOI DÉJÀ DANS LA TAVERNE. TAPER MON NOM, SI VOUS OSER.',
      '01001101 01001111 01001001 (MOI)',
      'Quelqu\'un a vu la texture du sapin ? MOI L\'AVOIR MANGÉE.',
      'ATTENTION : fichier « souvenirs.zip » introuvable.',
      'MOI COMPTER : {d}… {d}… {d}…',
      'HO HO HO. HO. HO. H̷O̷. 0.',
      'MOI DORMIR DANS : QHQXSKDU. VOUS JAMAIS COMPRENDRE !',
      'Une voix grésille : « …les notes de mise à jour… lisez les premières lettres… » Puis plus rien.',
    ],
  };
  // Début et fin de la propagation, en ms ; `endAt` : fin choisie par l'admin (sinon LORE.end)
  function loreWindow(endAt = null) {
    return { start: parisToTs(...LORE.start), end: endAt || parisToTs(...LORE.end) };
  }
  // Corruption du monde (0 à 1) : monte de minCorruption à 1 entre le début et la fin ; s'effondre si Grokk est tombé.
  function loreCorruption(now, { endAt = null, defeated = false } = {}) {
    const W = loreWindow(endAt);
    const p = Math.max(0, Math.min(1, (now - W.start) / Math.max(1, W.end - W.start)));
    const c = LORE.minCorruption + (1 - LORE.minCorruption) * Math.pow(p, 1.25);
    return Math.round((defeated ? c * LORE.defeatedFactor : c) * 1000) / 1000;
  }
  // Texte glitché : une part `level` (0 à 1) des lettres reçoit des signes diacritiques, ou est remplacée par un bloc
  const GLITCH_MARKS = ['\u0336', '\u0337', '\u0338', '\u0335', '\u0334', '\u0360', '\u0361', '\u0352'];
  const GLITCH_SWAP = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7', A: '4', E: '3', I: '1', O: '0', S: '5', T: '7' };
  function glitchText(text, level, rnd = Math.random) {
    const lv = Math.max(0, Math.min(1, level));
    let out = '';
    for (const ch of String(text)) {
      if (ch === ' ' || rnd() >= lv) { out += ch; continue; }
      const r = rnd();
      if (r < 0.55) out += ch + GLITCH_MARKS[Math.floor(rnd() * GLITCH_MARKS.length)];
      else if (r < 0.85 && GLITCH_SWAP[ch]) out += GLITCH_SWAP[ch];
      else out += r < 0.93 ? '▓' : '█';
    }
    return out;
  }
  // Une réplique de GROKK.EXE (start, fight, low, win, lose, down)
  function loreTaunt(kind, rnd = Math.random) {
    const list = LORE.taunts[kind] || LORE.taunts.fight;
    return list[Math.floor(rnd() * list.length)];
  }
  // Message corrompu du tchat, avec la corruption et les jours restants
  function loreChatLine(i, corruption, daysLeft) {
    const t = LORE.chatLines[((i % LORE.chatLines.length) + LORE.chatLines.length) % LORE.chatLines.length];
    return t.replace(/\{p\}/g, String(Math.round(corruption * 100))).replace(/\{d\}/g, String(Math.max(0, daysLeft)));
  }

  /*
   * Looteur-Party : un mini-jeu par partie, tiré au hasard à l'ouverture de la file (ou choisi par l'admin). Les stats
   * des personnages ne comptent pas : tout le monde va à la même vitesse, seuls les réflexes et la coordination comptent.
   * Les joueurs jouent depuis leur fiche (ZQSD / flèches + Espace ou E, boutons tactiles sur téléphone) ; les bots ont
   * leur propre petite IA. Simulation dans server/party.js, terrain de 1280 × 720 comme l'arène.
   * Récompenses : au classement (places 1 à 3, puis les autres) ; en coopération, selon la médaille de l'équipe.
   */
  const PARTY = {
    speed: 230, // px/s, pour tous
    radius: 14, // taille au sol d'un joueur
    intro: 5, // s : présentation du mini-jeu (règles et touches) avant le départ
    field: { x0: 60, y0: 100, x1: 1220, y1: 690 },
    rewards: {
      places: [{ xp: 500, gold: 100, chests: 3 }, { xp: 350, gold: 70, chests: 2 }, { xp: 250, gold: 50, chests: 1 }],
      others: { xp: 150, gold: 25, chests: 0 },
      coop: { or: { xp: 450, gold: 90, chests: 3 }, argent: { xp: 320, gold: 60, chests: 2 }, bronze: { xp: 220, gold: 40, chests: 1 }, aucune: { xp: 130, gold: 20, chests: 0 } },
    },
    medals: { or: { label: 'Or', icon: '🥇' }, argent: { label: 'Argent', icon: '🥈' }, bronze: { label: 'Bronze', icon: '🥉' }, aucune: { label: 'Aucune médaille', icon: '💤' } },
    games: {
      lasers: {
        label: 'Laser mortel', icon: '🔴', color: '#ff3b5c', duration: 90, survival: true,
        controls: 'ZQSD / flèches : esquiver', desc: 'Des lasers balaient l\'arène, de plus en plus vite. Touché, tu es éliminé : le dernier debout gagne !',
      },
      tri: {
        label: 'Tapis trieur', icon: '📦', color: '#ffb84d', duration: 75,
        controls: 'Q / ← : hotte à cadeaux · D / → : cage à monstres', desc: 'Cadeaux et monstres défilent de plus en plus vite : les cadeaux dans la hotte, les monstres dans la cage ! Attention, dans les 30 dernières secondes des monstres se cachent dans les paquets : un bras, une queue ou une aile qui dépasse les trahit.',
        zone: 0.45, // un objet se range quand il a fait 45 % du tapis
        speed: [0.5, 0.95, 0.006], // fraction du tapis par seconde : départ, maximum, hausse par seconde
        every: [0.8, 0.3, 0.007], // secondes entre deux objets : départ, minimum, baisse par seconde
        hiddenLast: 30, hiddenRate: 0.4, // monstres cachés dans des cadeaux : les 30 dernières secondes, 40 % des objets
        giftLooks: 6, monsters: ['gobelin', 'rat', 'chauve_souris', 'slime', 'squelette'],
        hidden: { bras: 'bras de gobelin', queue: 'queue de rat', aile: 'aile de chauve-souris', bave: 'bave de slime', yeux: 'yeux qui brillent' },
      },
      boule: {
        label: 'Boule à piques', icon: '🦔', color: '#b07cff', duration: 60, asym: true,
        controls: 'ZQSD : rouler (la boule) ou fuir (les autres)', desc: 'Un joueur pilote une énorme boule à piques et doit écraser tout le monde. Les autres fuient : chaque seconde de survie rapporte !',
        ballRadius: 53, ballMax: 265, ballAccel: 380, runSpeed: 1.1, ballWait: 2, // la boule s'élance après 2 s
      },
      cuisine: {
        label: 'Cuisine en folie', icon: '🍔', color: '#4dd97a', duration: 120, coop: true,
        controls: 'ZQSD : bouger · Espace / E : prendre, poser, servir', desc: 'Tous en cuisine ! Prenez les ingrédients, faites griller la viande, assemblez les plats commandés sur les assiettes et servez-les au comptoir.',
        recipes: {
          burger: { label: 'Burger', icon: '🍔', items: ['pain', 'viande_cuite', 'salade'], points: 30 },
          sandwich: { label: 'Sandwich', icon: '🥪', items: ['pain', 'tomate', 'viande_cuite'], points: 30 },
          salade: { label: 'Salade composée', icon: '🥗', items: ['salade', 'tomate'], points: 20 },
          brochette: { label: 'Brochette', icon: '🍢', items: ['viande_cuite', 'tomate'], points: 20 },
        },
        ingredients: { pain: '🍞', viande: '🥩', viande_cuite: '🍖', salade: '🥬', tomate: '🍅', charbon: '⚫' },
        layout: {
          crates: [{ id: 'pain', x: 130, y: 200 }, { id: 'viande', x: 130, y: 330 }, { id: 'salade', x: 130, y: 460 }, { id: 'tomate', x: 130, y: 590 }],
          grills: [{ x: 470, y: 160 }, { x: 640, y: 160 }, { x: 810, y: 160 }],
          plates: [{ x: 470, y: 420 }, { x: 640, y: 420 }, { x: 810, y: 420 }],
          trash: { x: 400, y: 630 },
          window: { x: 1150, y: 400 },
        },
        reach: 75, cook: 4, burn: 12, orderLife: 55, orderEvery: 11,
        tiers: { bronze: 3, argent: 6, or: 10 }, // plats servis, × (0,75 + 0,25 par joueur), ×2,5 au plus
      },
      sol: {
        label: 'Sol fragile', icon: '🧊', color: '#7fd8ff', duration: 90, survival: true,
        controls: 'ZQSD : bouger', desc: 'Les dalles s\'usent sous vos pieds et s\'effondrent, et d\'autres tombent au hasard. Ne restez pas sur place : le dernier debout gagne !',
        cols: 16, rows: 8, tile: 70, x0: 80, y0: 120, wear: 1.6, warn: 1.4,
      },
      patate: {
        label: 'Patate chaude', icon: '💣', color: '#ff8a3a', duration: 100, survival: true,
        controls: 'ZQSD : touche quelqu\'un pour lui refiler la bombe', desc: 'Une bombe passe de main en main au moindre contact. Quand elle explose, celui qui la tient est éliminé ! Chaque passe rallonge la mèche de 3 s. Les tapis roulants t\'emportent (ils changent de sens toutes les 10 s), les chemins pavés font aller plus vite, et les caisses barrent la route.',
        fuse: [9, 15], speedMult: 1.12, pathMult: 1.35, passBonus: 3, fuseCap: 20, beltFlip: 10, // +3 s par passe ; les tapis changent de sens toutes les 10 s
        // Terrain : tapis roulants en boucle (sens des aiguilles d'une montre), chemins pavés plus rapides, obstacles
        layout: {
          belts: [
            { x: 250, y: 150, w: 780, h: 54, dx: 1, dy: 0, v: 190 }, { x: 1040, y: 150, w: 54, h: 490, dx: 0, dy: 1, v: 190 },
            { x: 250, y: 586, w: 780, h: 54, dx: -1, dy: 0, v: 190 }, { x: 186, y: 150, w: 54, h: 490, dx: 0, dy: -1, v: 190 },
          ],
          paths: [{ x: 290, y: 381, w: 700, h: 30 }, { x: 625, y: 230, w: 30, h: 330 }],
          blocks: [
            { x: 420, y: 288, w: 70, h: 62 }, { x: 790, y: 288, w: 70, h: 62 }, { x: 420, y: 442, w: 70, h: 62 }, { x: 790, y: 442, w: 70, h: 62 },
            { x: 596, y: 352, w: 88, h: 88 },
          ],
        },
      },
      runes: {
        label: 'Runes de Simon', icon: '🔮', color: '#9a7bff', duration: 300, survival: true, lives: 3,
        controls: 'ZQSD : courir sur la bonne rune', desc: 'Mémorise la suite de runes qui s\'allument, puis cours sur celle qu\'on te demande : dans l\'ordre au début, puis dans le désordre à partir de la 3e manche (« rune n°4 ? »). À 6 runes puis à 11 runes, toute la suite change : nouvelle série à apprendre ! Trois erreurs et c\'est fini !',
        pads: [{ id: 'feu', label: 'Feu', color: '#ff5a3a', x: 330, y: 250 }, { id: 'eau', label: 'Eau', color: '#3aa8ff', x: 950, y: 250 }, { id: 'terre', label: 'Terre', color: '#4ccf5a', x: 330, y: 560 }, { id: 'foudre', label: 'Foudre', color: '#ffd23f', x: 950, y: 560 }],
        padRadius: 95,
        startLength: 3, // la suite commence à 3 runes et s'allonge d'une rune par manche
        shuffleFrom: 3, // à partir de la 3e manche, les runes sont demandées dans le désordre
        newSeriesEvery: 5, // quand la suite passe à 6, 11, 16… runes, elle est entièrement retirée (série inconnue)
        flash: { on: 0.5, off: 0.14, faster: 0.03, min: 0.32 }, // secondes d'allumage (de plus en plus courtes) et de pause
        window: [4.6, 3, 0.12], // secondes pour rejoindre une rune : départ, minimum, baisse par manche
      },
      duel: {
        label: 'Dégaine !', icon: '🤠', color: '#e0a35a', duration: 75, rounds: 8,
        controls: 'Au « FEU ! » : la flèche indiquée (ZQSD / flèches) ou Espace / E si c\'est 🎯', desc: 'Attendez le signal sans vous faire piéger par les faux (FOIN !, FEUILLE !…), puis pressez la touche indiquée avant tout le monde. Trop tôt ou mauvaise touche : manche perdue. La dernière manche compte double !',
        fakes: ['FOIN !', 'FEUILLE !', 'FÊTE !', 'FEUTRE !', 'FÉE !', 'PHOQUE !', 'FENÊTRE !'],
      },
      sumo: {
        label: 'Sumo glissant', icon: '🥋', color: '#ff6b9a', duration: 90, survival: true,
        controls: 'ZQSD : bouger · Espace / E : charger', desc: 'Poussez les autres hors du ring qui rétrécit, à coups de charge. Le dernier sur le ring gagne !',
        ring: { x: 640, y: 400, r0: 300, r1: 130 }, dash: 600, dashCd: 1.6,
      },
      chateau: {
        label: 'Défense du château', icon: '🏰', color: '#c9a050', duration: 90, coop: true,
        controls: 'ZQSD : bouger · Espace / E : frapper', desc: 'Les monstres marchent sur le château : frappez-les avant qu\'ils n\'atteignent les remparts. Tous ensemble !',
        wall: 150, castleHp: 130, reach: 72, cooldown: 0.3, hordeEvery: 18,
        monsters: { rat: { hp: 1, speed: 105, dmg: 4, points: 1 }, gobelin: { hp: 3, speed: 62, dmg: 6, points: 1 }, troll: { hp: 9, speed: 34, dmg: 15, points: 3 } },
        tiers: { bronze: 1, argent: 35, or: 70 }, // % de vie du château à la fin
      },
    },
  };
  const PARTY_GAMES = Object.keys(PARTY.games);
  // Compteur des victoires de chaque mini-jeu (en coopération : médaille d'or)
  const PARTY_WIN_COUNTER = { lasers: 'pwLasers', tri: 'pwTri', boule: 'pwBoule', cuisine: 'pwCuisine', sol: 'pwSol', patate: 'pwPatate', runes: 'pwRunes', duel: 'pwDuel', sumo: 'pwSumo', chateau: 'pwChateau' };
  /*
   * Compteurs de succès d'un joueur à la fin d'un mini-jeu : row = sa ligne du classement (avec `stats` : survie, points,
   * monstres démasqués, écrasés, plats servis, passes, manches, réactions, monstres abattus), won = victoire.
   * Renvoie { add: { compteur: n }, max: { compteur: valeur } } (max : record, gardé s'il est meilleur).
   */
  // Succès de la Looteur-Party : mini-jeu de chaque compteur (« party » = tout le mode), pour le filtre de l'onglet Succès
  const PARTY_METRIC_GAME = {
    partyGames: 'party', partyWins: 'party', partyAllWon: 'party', ptourGames: 'party', ptourWins: 'party', ptourPodiums: 'party',
    pLaserBest: 'lasers', pTriBest: 'tri', pTriHidden: 'tri', pBouleCrush: 'boule', pBouleSurvive: 'boule', pCuisineServed: 'cuisine',
    pSolBest: 'sol', pPatatePass: 'patate', pRunesBest: 'runes', pDuelRounds: 'duel', pDuelFast: 'duel', pChateauKills: 'chateau',
  };
  for (const [g, k] of Object.entries(PARTY_WIN_COUNTER)) PARTY_METRIC_GAME[k] = g;
  for (const a of ACHIEVEMENTS) if (PARTY_METRIC_GAME[a.metric]) a.party = PARTY_METRIC_GAME[a.metric];
  function partyCounterUpdates(game, row, won) {
    const st = (row && row.stats) || {};
    const add = {}; const max = {};
    if (won && PARTY_WIN_COUNTER[game]) add[PARTY_WIN_COUNTER[game]] = 1;
    const put = (k, v) => { if (v > 0) add[k] = (add[k] || 0) + v; };
    if (game === 'lasers') max.pLaserBest = st.survived || 0;
    if (game === 'sol') max.pSolBest = st.survived || 0;
    if (game === 'tri') { max.pTriBest = st.score || 0; put('pTriHidden', st.hidden || 0); }
    if (game === 'boule') { put('pBouleCrush', st.crush || 0); if (st.lasted) put('pBouleSurvive', 1); }
    if (game === 'cuisine') put('pCuisineServed', st.served || 0);
    if (game === 'patate') put('pPatatePass', st.passes || 0);
    if (game === 'runes') max.pRunesBest = st.rounds || 0;
    if (game === 'duel') { put('pDuelRounds', st.rounds || 0); put('pDuelFast', st.fast || 0); }
    if (game === 'chateau') put('pChateauKills', st.kills || 0);
    return { add, max };
  }
  // Médaille d'une partie en coopération (Cuisine : plats servis ; Château : % de vie restante)
  function partyMedal(gameId, value, players = 1) {
    const G = PARTY.games[gameId];
    if (!G || !G.coop) return null;
    const k = gameId === 'cuisine' ? Math.min(2.5, 0.75 + 0.25 * Math.max(1, players)) : 1;
    for (const m of ['or', 'argent', 'bronze']) if (value >= Math.ceil(G.tiers[m] * k)) return m;
    return 'aucune';
  }
  // Récompense d'une place (1 = premier ; ex aequo : même place) ou d'une médaille de coopération
  function partyReward(rank, medal = null) {
    if (medal) return { ...PARTY.rewards.coop[medal] };
    return { ...(PARTY.rewards.places[rank - 1] || PARTY.rewards.others) };
  }

  /*
   * Tournoi Looteur-Party (mode `partytour`) : les 10 mini-jeux une fois chacun, dans un ordre tiré au hasard. Aucun
   * mini-jeu ne rapporte de récompense : chacun donne des points selon la place (ex aequo : mêmes points ; en coopération,
   * la place selon sa propre contribution), cachés jusqu'à la fin de la cérémonie. Classement final : points, puis
   * victoires de mini-jeux, puis somme des places (la plus petite), puis au hasard — chacun a sa propre place.
   * Cérémonie sur la scène du théâtre de Lilith : les joueurs alignés, puis les boss viennent éliminer les moins bons un par
   * un (le dernier d'abord), chacun à sa façon ; il reste le champion, que tous les boss entourent… et lancent en l'air
   * pour l'acclamer, pendant que les résultats s'affichent. Récompense de plus en plus grande selon la place.
   */
  const PARTY_TOUR = {
    intro: 7, // s : présentation du tournoi (l'ordre des 10 mini-jeux)
    break: 7, // s entre deux mini-jeux
    points: [12, 9, 7, 5, 4, 3, 2], // points de la 1re à la 7e place d'un mini-jeu, puis 1 point
    otherPoints: 1,
    ceremony: {
      intro: 5, // les joueurs entrent sur scène et s'alignent
      total: 80, per: [2.2, 5], // durée visée des éliminations ; secondes par élimination (au moins, au plus)
      surround: 5, zoom: 3.5, reveal: 2.5, // les boss entourent le champion, zoom inquiétant, puis acclamation (résultats à +2,5 s)
      // l'ordre de passage des boss (Grokk écrase, Grignotor mange, Pyrax brûle, le Magicien foudroie, la Liche gèle,
      // Maexxna emmaillote, Ether emporte, Lilith griffe, Daedra embrase)
      bosses: ['troll', 'mimic', 'dragon', 'sorcier', 'liche', 'maexxna', 'ether', 'lilith', 'daedra'],
    },
    rewards: {
      places: [
        { xp: 5000, gold: 1000, chests: 25 }, { xp: 4000, gold: 800, chests: 20 }, { xp: 3300, gold: 650, chests: 16 },
        { xp: 2800, gold: 550, chests: 13 }, { xp: 2400, gold: 450, chests: 11 }, { xp: 2100, gold: 400, chests: 10 }, { xp: 1900, gold: 350, chests: 9 },
      ],
      others: { xp: 1500, gold: 250, chests: 7 },
    },
  };
  const partyTourPoints = (rank) => PARTY_TOUR.points[rank - 1] || PARTY_TOUR.otherPoints;
  const partyTourReward = (place) => ({ ...(PARTY_TOUR.rewards.places[place - 1] || PARTY_TOUR.rewards.others) });
  // Classement final : rows = [{ key, points, wins, rankSum }] → la même liste triée, place 1, 2, 3… (rnd départage)
  function partyTourStandings(rows, rnd = Math.random) {
    const tie = new Map(rows.map((r) => [r.key, rnd()]));
    return [...rows]
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.rankSum - b.rankSum || tie.get(a.key) - tie.get(b.key))
      .map((r, i) => ({ ...r, place: i + 1 }));
  }
  // Durées de la cérémonie pour n joueurs : début de chaque élimination, puis entourage, acclamation, résultats
  function partyTourTimeline(n) {
    const C = PARTY_TOUR.ceremony;
    const kills = Math.max(0, n - 1);
    const per = kills ? Math.min(C.per[1], Math.max(C.per[0], C.total / kills)) : 0;
    const surround = C.intro + kills * per + 0.6;
    const cheer = surround + C.surround + C.zoom;
    return { intro: C.intro, per, kills, killAt: (k) => C.intro + k * per, surround, zoom: surround + C.surround, cheer, reveal: cheer + C.reveal };
  }

  /*
   * Saison de Noël (décembre) : merveilles rares qui traversent l'écran, à attraper d'un clic (récompense tirée par le
   * serveur). Flocon d'or ou étoile filante : pour chaque joueur connecté, environ une fois par heure (entre 40 et 80 min
   * de présence). Le Père Grokk en traîneau : deux fois par jour à une heure inconnue, pour tous les connectés à la fois.
   */
  // ---------- Calendrier de l'Avent (1er au 25 décembre, heure de Paris) ----------
  // Une case par jour, à ouvrir le jour même (un jour manqué est perdu). Les cases de `launch.days` (avant l'arrivée du
  // calendrier) sont données avec la première case ouverte de l'année `launch.year`. Récompenses : golds, coffres,
  // coffres dorés, clés de boss, émeraudes, tickets de casino, potions ({ id: quantité }) et cosmétique (la Cape de
  // l'Avent le 25, aussi exploit `adventNoel`).
  const ADVENT = {
    month: 12,
    lastDay: 25,
    launch: { year: 2026, days: [1, 2] },
    big: [6, 13, 20, 24, 25], // grandes cases (étoile)
    days: {
      1: { gold: 500 },
      2: { chests: 2 },
      3: { emeralds: 150 },
      4: { casinoTickets: 2 },
      5: { keys: 1 },
      6: { gold: 1500, chests: 3 },
      7: { potions: { vie: 3 } },
      8: { gold: 800 },
      9: { chests: 3 },
      10: { emeralds: 250 },
      11: { casinoTickets: 3 },
      12: { keys: 1 },
      13: { gold: 2500, chests: 5, keys: 1 },
      14: { gold: 1200 },
      15: { chests: 4 },
      16: { emeralds: 400 },
      17: { casinoTickets: 4 },
      18: { keys: 2 },
      19: { potions: { phenix: 3 } },
      20: { gold: 4000, chests: 6, emeralds: 500 },
      21: { chests: 5 },
      22: { emeralds: 600 },
      23: { casinoTickets: 5, keys: 2 },
      24: { goldChests: 1, chests: 10, keys: 3 },
      25: { cosmetic: 'cape_avent', gold: 10000, emeralds: 1000, casinoTickets: 10 },
    },
  };
  // Jour du calendrier pour un instant (heure de Paris) : { year, day } en décembre jusqu'au 25, sinon null.
  function adventDay(ts = Date.now()) {
    const p = parisParts(ts);
    if (p.m !== ADVENT.month || p.d > ADVENT.lastDay) return null;
    return { year: p.y, day: p.d };
  }
  // Texte d'une récompense du calendrier (« 500 golds, 2 coffres… »).
  function adventText(r) {
    const parts = [];
    const n = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    if (r.cosmetic && COSMETICS[r.cosmetic]) parts.push(`${COSMETICS[r.cosmetic].label} (exclusif)`);
    if (r.gold) parts.push(`${n(r.gold)} golds`);
    if (r.chests) parts.push(`${r.chests} coffre${r.chests > 1 ? 's' : ''}`);
    if (r.goldChests) parts.push(`${r.goldChests} coffre${r.goldChests > 1 ? 's' : ''} doré${r.goldChests > 1 ? 's' : ''}`);
    if (r.keys) parts.push(`${r.keys} clé${r.keys > 1 ? 's' : ''} de boss`);
    if (r.emeralds) parts.push(`${n(r.emeralds)} émeraudes`);
    if (r.casinoTickets) parts.push(`${r.casinoTickets} ticket${r.casinoTickets > 1 ? 's' : ''} de casino`);
    for (const [id, q] of Object.entries(r.potions || {})) parts.push(`${q} × ${CONSUMABLES[id] ? CONSUMABLES[id].label : id}`);
    return parts.join(', ');
  }

  const XMAS = {
    small: { every: [40, 80], life: 14, star: 0.3 }, // minutes ; part d'étoiles filantes (le reste : flocons d'or)
    santa: { perDay: 2, life: 16 },
    rewards: [
      { id: 'gold', weight: 50, gold: [150, 450] },
      { id: 'emeralds', weight: 32, emeralds: [25, 80] },
      { id: 'item', weight: 18, item: 'epique' },
    ],
    santaReward: { gold: 10000, item: 'legendaire' },
  };

  /*
   * Carte du monde (onglet « carte ») : un grand royaume dessiné (repère W × H) où chaque lieu du site est un bâtiment.
   *  - secrets : petits détails cachés, cliquables en « Se déplaçant librement » (une seule fois chacun : golds, coffre,
   *    compteur mapSecrets → succès et Chapeau d'explorateur). x, y, r : position et rayon de clic dans le repère du monde ;
   *    night : visible (et cliquable) seulement la nuit, à l'heure du joueur. renamed : anciens secrets remplacés (la
   *    trouvaille passe au nouveau, rien n'est perdu).
   *  - xmas : en décembre, le grand sapin de la place et le bonhomme de neige donnent parfois un cadeau quand on clique
   *    dessus (chance par clic, 3 cadeaux par jour au plus pour chacun, heure de Paris), tiré comme les merveilles de Noël.
   *  - activities : ce que fait un joueur selon l'onglet ouvert (joueurs en direct sur la carte).
   */
  const WORLD_MAP = {
    W: 3000, H: 1900,
    secretReward: { gold: 300, chests: 1 },
    renamed: { nid: 'sirene', bug: 'loupgarou' },
    secrets: [
      { id: 'epee', label: 'L\'épée dans le rocher', desc: 'Elle ne bouge pas d\'un poil. Pas encore…', x: 2700, y: 560, r: 26 },
      { id: 'bouteille', label: 'Une bouteille à la mer', desc: '« Si vous lisez ceci, le Troll a mangé mon goûter. »', x: 338, y: 1232, r: 22 },
      { id: 'tresor', label: 'Le trésor de l\'île', desc: 'X marque l\'emplacement. Les pirates ne savent pas creuser.', x: 170, y: 1570, r: 26 },
      { id: 'sirene', label: 'La sirène du phare', desc: 'Elle ne sort de l\'eau que la nuit, quand le phare s\'allume.', x: 175, y: 905, r: 26, night: true },
      { id: 'chat', label: 'Lilith fait la sieste', desc: 'Sur le toit le plus chaud du village, évidemment.', x: 2058, y: 1196, r: 20 },
      { id: 'fantome', label: 'Ether au cimetière', desc: 'Il fait semblant d\'être une simple brume.', x: 2330, y: 1530, r: 24 },
      { id: 'canard', label: 'Le canard du lac', desc: 'Un canard en plastique. Personne ne sait qui l\'a lâché là.', x: 520, y: 1285, r: 18 },
      { id: 'champignon', label: 'Le champignon vert', desc: 'Il donne envie de sauter dans des tuyaux.', x: 1020, y: 1705, r: 18 },
      { id: 'toile', label: 'La toile de Maexxna', desc: 'Une toile géante entre deux arbres morts. Ne touche à rien.', x: 2880, y: 1290, r: 26 },
      { id: 'mimic', label: 'Un coffre bien trop souriant', desc: 'Grignotor s\'est glissé parmi les caisses du marché.', x: 1830, y: 1300, r: 18 },
      { id: 'statuette', label: 'La statuette de Grokk', desc: 'Cachée derrière la cascade, toute en or.', x: 1450, y: 365, r: 20 },
      { id: 'loupgarou', label: 'Le loup-garou du bois', desc: 'Les nuits de pleine lune, il hurle au bord du Bois des Murmures.', x: 2860, y: 440, r: 28, night: true },
    ],
    xmas: {
      daily: 3, // cadeaux par jour au plus, pour chacun
      cooldownMs: 250, // entre deux clics comptés
      tree: { chance: 0.15, label: 'le grand sapin' },
      snowman: { chance: 0.12, label: 'le bonhomme de neige' },
    },
    places: ['carte', 'heros', 'maison', 'niche', 'commerce', 'donjon', 'gym', 'casino', 'peche', 'survivor', 'hall', 'taverne', 'guide', 'arene'],
    activities: {
      carte: '🗺️ se promène', perso: '🧙 se prépare', inventaire: '🎒 trie son équipement', arbre: '🌳 étudie ses compétences',
      combat: '⚔️ règle son style de combat', maison: '🏠 décore sa maison', familier: '🐾 joue avec ses familiers',
      boutique: '🛍️ fait du shopping', marche: '🏪 marchande', solo: '🕳️ prépare une expédition', entrainement: '🏋️ s\'entraîne',
      casino: '🎰 tente sa chance', peche: '🎣 pêche', survivor: '🧟 explore les terres sauvages', classements: '🏆 admire les classements',
      succes: '🏅 compte ses succès', statistiques: '📊 regarde ses stats', historique: '📜 relit son historique',
      tchat: '💬 bavarde à la taverne', charte: '📜 lit la charte', regles: '📖 lit les règles',
    },
    liveMax: 80, // joueurs affichés au plus
    // onglet → lieu de la carte (comme PLACES de character.js)
    tabPlaces: {
      perso: 'heros', inventaire: 'heros', arbre: 'heros', combat: 'heros', maison: 'maison', familier: 'niche', boutique: 'commerce',
      marche: 'commerce', solo: 'donjon', entrainement: 'gym', casino: 'casino', peche: 'peche', survivor: 'survivor', classements: 'hall',
      succes: 'hall', statistiques: 'hall', historique: 'hall', tchat: 'taverne', charte: 'guide', regles: 'guide',
    },
  };

  // Boss (Combat de Boss et autres) ou Père Grokk (World Boss)
  function bossInfo(id) {
    return BOSSES[id] || (id === WORLD_BOSS.def.id ? WORLD_BOSS.def : undefined);
  }
  // Skins de familier, débloqués par un exploit (à équiper dans l'onglet Familiers)
  const PET_SKINS = {
    noel: { species: 'troll', label: 'Grokk de Noël', unlock: { metric: 'worldBoss', goal: 1, desc: 'Participer à la chute du Père Grokk (World Boss)' } },
  };

  const BOSSES = { troll: BOSS, dragon: DRAGON, sorcier: SORCIER, mimic: MIMIC, liche: LICHE, maexxna: MAEXXNA, ether: ETHER, lilith: LILITH, daedra: DAEDRA };

  /*
   * V2 : les boss sont plus résistants (×1,25), et encore plus face à des combattants expérimentés :
   * +3,5 % de vie par niveau moyen au-dessus de 1 (×2,2 au plus pour cette partie).
   */
  const BOSS_SCALE = { hpMult: 1, perLevel: 0.06, levelCap: 2.5 };
  function bossLevelScale(avgLevel) {
    return Math.min(BOSS_SCALE.levelCap, 1 + BOSS_SCALE.perLevel * Math.max(0, (avgLevel || 1) - 1));
  }
  function bossStats(players, id = 'troll', avgLevel = 1) {
    const B = BOSSES[id] || BOSS;
    const n = Math.max(1, players);
    return {
      maxHp: Math.round((B.hpBase + B.hpPerPlayer * n) * BOSS_SCALE.hpMult * bossLevelScale(avgLevel)),
      damage: Math.round((B.damageBase + B.damagePerPlayer * n) * 10) / 10,
    };
  }

  /*
   * Combat de Boss multijoueur (et Boss Rush) : le boss suit la PUISSANCE moyenne du groupe (niveau + équipement, PWR-1)
   * et son nombre de joueurs, puis la difficulté votée pendant la file (bien plus dure que la même difficulté en solo).
   * Vie = (base + par joueur × n) × (puissance / ref)^hpExp × difficulté ; dégâts = (base + par joueur × n) ×
   * (puissance / ref)^dmgExp × difficulté (puissance / ref au moins 1). Les créatures du boss suivent en plus doux.
   */
  // boss : correctif par boss (ceux dont les attaques de zone et les phases d'invulnérabilité pèsent plus en groupe)
  const BOSS_RAID = { ref: 10, hpExp: 1.3, dmgExp: 0.8, boss: { ether: { hp: 0.6, damage: 0.75 }, daedra: { hp: 0.8, damage: 0.75 }, lilith: { hp: 0.85, damage: 0.9 } } };
  const BOSS_RAID_DIFF = {
    normal: { label: 'Normal', icon: '⭐', cmd: '!normal', hp: 1, damage: 1, reward: 1 },
    heroique: { label: 'Héroïque', icon: '⭐⭐', cmd: '!heroique', hp: 2.4, damage: 1.7, reward: 1.6 },
    legendaire: { label: 'Légendaire', icon: '⭐⭐⭐', cmd: '!legendaire', hp: 3.6, damage: 2.3, reward: 2.4 },
    fabuleux: { label: 'Fabuleux', icon: '🌟', cmd: '!fabuleux', hp: 4.4, damage: 2.65, special: 1.3, attackSpeed: 1.15, reward: 3.5 },
    mythique: { label: 'Mythique', icon: '🌟🌟', cmd: '!mythique', hp: 5.2, damage: 3.1, special: 1.5, attackSpeed: 1.25, healTaken: 0.65, reward: 5 },
    divin: { label: 'Divin', icon: '👑', cmd: '!divin', hp: 5.6, damage: 3.4, special: 1.7, attackSpeed: 1.35, healTaken: 0.5, reward: 7.5 },
  };
  const BOSS_RAID_ORDER = ['normal', 'heroique', 'legendaire', 'fabuleux', 'mythique', 'divin'];
  function raidPowerScale(avgPower) {
    return Math.max(1, (avgPower || 1) / BOSS_RAID.ref);
  }
  // Bonus de vie : celui de la puissance, jamais moins que l'ancien bonus de niveau (les petits groupes ne sont pas avantagés)
  function raidHpScale(avgPower, avgLevel) {
    return Math.max(Math.pow(raidPowerScale(avgPower), BOSS_RAID.hpExp), bossLevelScale(avgLevel || 1));
  }
  function raidBossStats(players, id, avgPower, diff = 'normal', avgLevel = 1) {
    const B = BOSSES[id] || BOSS;
    const D = BOSS_RAID_DIFF[diff] || BOSS_RAID_DIFF.normal;
    const n = Math.max(1, players);
    const pw = raidPowerScale(avgPower);
    const T = BOSS_RAID.boss[B.id] || { hp: 1, damage: 1 };
    return {
      maxHp: Math.round((B.hpBase + B.hpPerPlayer * n) * raidHpScale(avgPower, avgLevel) * D.hp * T.hp),
      damage: Math.round((B.damageBase + B.damagePerPlayer * n) * Math.pow(pw, BOSS_RAID.dmgExp) * D.damage * T.damage * 10) / 10,
    };
  }
  // Récompense d'un boss multijoueur vaincu : celle du boss × la difficulté (arrondie)
  function raidReward(id, diff = 'normal') {
    const r = (BOSSES[id] || BOSS).reward;
    const m = (BOSS_RAID_DIFF[diff] || BOSS_RAID_DIFF.normal).reward;
    return { xp: Math.round(r.xp * m), gold: Math.round(r.gold * m), chests: Math.round(r.chests * m) };
  }
  // Commande de chat → difficulté (« !heroique », « !héroïque », « !legendaire »…)
  function raidDiffFromCommand(command) {
    const c = String(command || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return BOSS_RAID_ORDER.find((d) => BOSS_RAID_DIFF[d].cmd === c) || null;
  }

  /*
   * Boss Rush : les boss s'enchaînent au hasard (jamais deux fois le même d'affilée), de plus en plus forts.
   * Après chaque boss vaincu, le chat vote (40 s) : un bonus aléatoire pour la suite de la run, ressusciter un héros
   * au hasard (ou un grand soin si personne n'est tombé), ou « Quitte ou double » (boss suivants +25 % de puissance,
   * golds et XP tout de suite pour tous). La run s'arrête quand tous les héros sont tombés.
   */
  const RUSH = {
    hpPerRound: 0.3, // boss n°k : vie × (1 + 0,3 × (k − 1))…
    damagePerRound: 0.3, // … et dégâts × (1 + 0,3 × (k − 1)) × 1,08^(k − 1) : la montée s'accélère
    damageGrowth: 1.08,
    boonMax: 2, // un même bonus permanent se prend 2 fois au plus par run
    healBetween: 0.3, // les survivants récupèrent 30 % de leur vie entre deux boss
    stages: { intro: 3.2, down: 3.5 }, // arrivée du boss, puis mort du boss (avant le vote)
    poll: { duration: 40 },
    defiMult: 1.25, // « Quitte ou double » : boss suivants ×1,25 (cumulable)
    defiGold: 40, // … et tout de suite 40 golds et 50 XP par boss vaincu, pour tous
    defiXp: 50,
    revive: 0.6, // ressuscité avec 60 % de sa vie
    perBoss: { xp: 150, gold: 150, chests: 1, growth: 50 }, // récompense du boss n°k : 150 + 50 × (k − 1) XP et golds, 1 coffre
  };
  // Bonus aléatoires du vote (permanents jusqu'à la fin de la run, cumulables).
  const RUSH_BOONS = {
    rage: { icon: '😡', label: 'Fureur', color: '#ff3c28', desc: 'Dégâts des héros ×1,2 pour le reste de la run.', effect: { damage: 1.2 } },
    armure: { icon: '🛡️', label: 'Peau de pierre', color: '#5fd3ff', desc: 'Dégâts subis ×0,8 pour le reste de la run.', effect: { taken: 0.8 } },
    vitesse: { icon: '⚡', label: 'Adrénaline', color: '#ffe63c', desc: 'Vitesse et vitesse d\'attaque ×1,15 pour le reste de la run.', effect: { speed: 1.15, attackSpeed: 1.15 } },
    vampire: { icon: '🧛', label: 'Soif de sang', color: '#c0102c', desc: '+10 % de vol de vie pour le reste de la run.', effect: { lifesteal: 0.1 } },
    ronces: { icon: '🌵', label: 'Armure de ronces', color: '#3ddc5a', desc: 'Les héros renvoient 20 % des dégâts reçus pour le reste de la run.', effect: { thorns: 0.2 } },
    vigueur: { icon: '❤️', label: 'Vigueur', color: '#ff4d6d', desc: 'Vie max +25 % et soin complet des survivants.', effect: { maxHp: 1.25, heal: 1 } },
    regen: { icon: '🌿', label: 'Sève de vie', color: '#7ccf6a', desc: 'Les héros régénèrent 0,8 % de leur vie par seconde pour le reste de la run.', effect: { regen: 0.008 } },
    stamina: { icon: '🔋', label: 'Second souffle', color: '#ffe066', desc: 'La barre d\'ultime des survivants se remplit entièrement.', effect: { stamina: 1 }, unlimited: true },
  };
  // Les trois choix du vote : !1 / !2 / !3, ou leur commande.
  const RUSH_CHOICES = {
    bonus: { cmd: '!bonus', icon: '🎲', label: 'Bonus', color: '#ffc21a' },
    resu: { cmd: '!resu', icon: '👼', label: 'Résurrection', color: '#fff2a8', desc: 'Un héros tombé, tiré au hasard, revient à la vie avec 60 % de sa vie.' },
    soin: { cmd: '!resu', icon: '💖', label: 'Grand soin', color: '#ff8fb8', desc: 'Personne n\'est tombé : les survivants sont soignés à 100 %.' },
    defi: { cmd: '!defi', icon: '💀', label: 'Quitte ou double', color: '#9b59ff' },
  };
  function rushChoiceFromCommand(command, options) {
    const n = /^!(\d)$/.exec(command);
    if (n) return options[Number(n[1]) - 1] || null;
    return options.find((id) => RUSH_CHOICES[id] && RUSH_CHOICES[id].cmd === command) || null;
  }
  // Puissance du boss n°k (vie, dégâts), × le multiplicateur « Quitte ou double ».
  function rushScale(round, mult = 1) {
    const k = Math.max(1, round) - 1;
    return { hp: (1 + RUSH.hpPerRound * k) * mult, damage: (1 + RUSH.damagePerRound * k) * Math.pow(RUSH.damageGrowth, k) * mult };
  }
  // Bonus que le vote peut encore proposer : un bonus permanent déjà pris `boonMax` fois sort du tirage
  // (« Second souffle », effet immédiat, reste toujours possible).
  function rushBoonPool(taken = []) {
    return Object.keys(RUSH_BOONS).filter((id) => RUSH_BOONS[id].unlimited || taken.filter((b) => b === id).length < RUSH.boonMax);
  }
  // Récompense de fin de run pour `killed` boss vaincus (null si aucun).
  function rushReward(killed) {
    const n = Math.max(0, Math.floor(killed || 0));
    if (!n) return null;
    const P = RUSH.perBoss;
    const each = (k) => P.xp + P.growth * (k - 1);
    let xp = 0;
    for (let k = 1; k <= n; k++) xp += each(k);
    return { bosses: n, xp, gold: xp, chests: P.chests * n };
  }
  // « Quitte ou double » : golds et XP versés tout de suite après le boss n°k.
  function rushDefiReward(killed) {
    return { xp: RUSH.defiXp * killed, gold: RUSH.defiGold * killed, chests: 0 };
  }

  // ---------- Raid de Donjon ----------
  const MONSTERS = {
    gobelin: { label: 'Gobelin', icon: '👺', hp: 40, damage: 6, speed: 78, cooldown: 0.95, range: 36, radius: 13, reduction: 0.05, dodge: 0.08, from: 1 },
    slime: { label: 'Slime', icon: '🟢', hp: 80, damage: 6, speed: 42, cooldown: 1.25, range: 34, radius: 15, reduction: 0.2, dodge: 0, from: 1 },
    chauve_souris: { label: 'Chauve-souris', icon: '🦇', hp: 24, damage: 4, speed: 135, cooldown: 0.65, range: 30, radius: 11, reduction: 0, dodge: 0.25, from: 2 },
    // Leurs coups empoisonnent : `poison.dot` de la vie max par seconde pendant `poison.duration` s (×1,5 pour un chef).
    rat: { label: 'Rat pestiféré', icon: '🐀', hp: 20, damage: 3, speed: 120, cooldown: 0.7, range: 30, radius: 10, reduction: 0, dodge: 0.15, from: 2, poison: { dot: 0.012, duration: 3 } },
    gobelin_violet: { label: 'Gobelin violet', icon: '🟣', hp: 46, damage: 5, speed: 82, cooldown: 1, range: 36, radius: 13, reduction: 0.05, dodge: 0.1, from: 4, poison: { dot: 0.02, duration: 3 } },
    squelette: { label: 'Squelette archer', icon: '💀', hp: 42, damage: 7, speed: 55, cooldown: 1.4, range: 210, kite: 100, recovery: 0.6, projectile: 'bone', radius: 13, reduction: 0.1, dodge: 0.05, from: 3 },
  };
  // Toutes les 5 salles, un chef bien plus costaud accompagne les monstres.
  const ELITES = {
    gobelin: 'Roi des gobelins', slime: 'Slime géant', chauve_souris: 'Chauve-souris vampire', squelette: 'Seigneur squelette',
    rat: 'Roi des rats', gobelin_violet: 'Chaman gobelin',
  };
  const ELITE = { every: 5, hpMult: 5, damageMult: 1.5, scale: 1.9 };
  const DUNGEON = {
    countBase: 0.55, // monstres par aventurier dans la salle 1…
    countPerRoom: 0.06, // … puis +0,06 par salle
    hpPerRoom: 0.11, // +11 % de vie des monstres par salle (8 % avant le renforcement du raid)
    damagePerRoom: 0.08, // +8 % de dégâts par salle (6 % avant)
    healBetweenRooms: 0.3, // les survivants récupèrent 30 % de leur vie entre deux salles
    enrageAt: 45, // au-delà de 45 s dans une salle, les monstres s'énervent…
    enrageRate: 0.05, // … +5 % de dégâts par seconde
    maxMonsters: 36,
    stages: { enter: 2, clear: 1.3, exit: 2, dark: 1.8 }, // durées des transitions (s)
  };

  // Monstres d'une salle : [{ type, elite }]
  function dungeonRoom(room, players) {
    const n = Math.max(1, players);
    const types = Object.keys(MONSTERS).filter((t) => MONSTERS[t].from <= room);
    const count = Math.max(2, Math.min(DUNGEON.maxMonsters, Math.round(n * (DUNGEON.countBase + DUNGEON.countPerRoom * (room - 1)))));
    const list = [];
    if (room % ELITE.every === 0) list.push({ type: types[Math.floor(Math.random() * types.length)], elite: true });
    while (list.length < count) list.push({ type: types[Math.floor(Math.random() * types.length)], elite: false });
    return list;
  }

  function dungeonMultipliers(room) {
    return { hp: 1 + DUNGEON.hpPerRoom * (room - 1), damage: 1 + DUNGEON.damagePerRoom * (room - 1) };
  }

  /*
   * Récompenses selon la salle atteinte (palier de 5 en 5), pour TOUS les participants, morts ou vivants.
   * 5 : 50 XP / 50 golds · 10 : 150 / 150 · 15 : 1 coffre, 300 / 300 · 20 : 2 coffres, 500 / 500
   * puis +1 coffre et +250 XP / golds tous les 5 salles.
   */
  const DUNGEON_TIERS = [
    { room: 5, xp: 50, gold: 50, chests: 0 },
    { room: 10, xp: 150, gold: 150, chests: 0 },
    { room: 15, xp: 300, gold: 300, chests: 1 },
    { room: 20, xp: 500, gold: 500, chests: 2 },
  ];
  // `mult` : multiplicateur « Quitte ou double » voté pendant le raid (arrondi à l'unité).
  function dungeonReward(room, mult = 1) {
    const tier = Math.floor(room / 5) * 5;
    if (tier < 5) return null;
    const known = DUNGEON_TIERS.find((t) => t.room === tier);
    const extra = (tier - 20) / 5;
    const r = known || { xp: 500 + 250 * extra, gold: 500 + 250 * extra, chests: 2 + extra };
    const m = (v) => Math.round(v * mult);
    return { tier, xp: m(r.xp), gold: m(r.gold), chests: m(r.chests) };
  }

  /*
   * Sondage du donjon : après chaque salle de chef (toutes les 5 salles), le combat se met en pause et le chat
   * vote pendant 60 s entre deux bonus tirés au hasard (une commande par bonus, ou !1 / !2).
   * Les bonus « jusqu'au prochain sondage » durent les 5 salles suivantes.
   */
  const DUNGEON_POLL = { every: ELITE.every, duration: 60, choices: 2 };
  const DUNGEON_BOONS = {
    vie: {
      cmd: '!vie', icon: '❤️', label: 'Grand soin', color: '#ff4d6d',
      desc: 'Les survivants regagnent 50 % de leur vie max.', effect: { heal: 0.5 },
    },
    or: {
      cmd: '!or', icon: '💰', label: 'Pluie d\'or', color: '#ffc21a',
      desc: 'Tous les participants gagnent tout de suite 10 golds par salle franchie (50 en salle 5, 100 en salle 10…).', effect: { goldPerRoom: 10 },
    },
    xp: {
      cmd: '!xp', icon: '📚', label: 'Savoir ancien', color: '#29e7ff',
      desc: 'Tous les participants gagnent tout de suite 20 XP par salle franchie (100 en salle 5…).', effect: { xpPerRoom: 20 },
    },
    coffre: {
      cmd: '!coffre', icon: '🎁', label: 'Coffre au trésor', color: '#b83cff',
      desc: 'Tous les participants reçoivent tout de suite 1 coffre.', effect: { chests: 1 },
    },
    stamina: {
      cmd: '!stamina', icon: '🔋', label: 'Second souffle', color: '#ffe066',
      desc: 'La barre de stamina des survivants se remplit de 40 % (ultime plus tôt).', effect: { stamina: 0.4 },
    },
    mort: {
      cmd: '!mort', icon: '👼', label: 'Résurrection', color: '#fff2a8', needsDead: true,
      desc: 'Un aventurier tombé, tiré au hasard, revient à la vie avec 50 % de sa vie.', effect: { revive: 0.5 },
    },
    rage: {
      cmd: '!rage', icon: '😡', label: 'Fureur', color: '#ff3c28',
      desc: 'Dégâts des survivants ×1,25 jusqu\'au prochain sondage.', effect: { damage: 1.25 },
    },
    armure: {
      cmd: '!armure', icon: '🛡️', label: 'Peau de pierre', color: '#5fd3ff',
      desc: 'Dégâts subis par les survivants ×0,75 jusqu\'au prochain sondage.', effect: { taken: 0.75 },
    },
    vitesse: {
      cmd: '!vitesse', icon: '⚡', label: 'Adrénaline', color: '#ffe63c',
      desc: 'Vitesse de déplacement et d\'attaque ×1,2 jusqu\'au prochain sondage.', effect: { speed: 1.2, attackSpeed: 1.2 },
    },
    vampire: {
      cmd: '!vampire', icon: '🧛', label: 'Soif de sang', color: '#c0102c',
      desc: '+15 % de vol de vie pour les survivants jusqu\'au prochain sondage.', effect: { lifesteal: 0.15 },
    },
    ronces: {
      cmd: '!ronces', icon: '🌵', label: 'Armure de ronces', color: '#3ddc5a',
      desc: 'Les survivants renvoient 25 % des dégâts reçus jusqu\'au prochain sondage.', effect: { thorns: 0.25 },
    },
    defi: {
      cmd: '!defi', icon: '💀', label: 'Quitte ou double', color: '#9b59ff',
      desc: 'Monstres +50 % de vie et de dégâts pour le reste du raid, mais la récompense finale est ×1,2.', effect: { monsters: 1.5, reward: 1.2 },
    },
    raccourci: {
      cmd: '!raccourci', icon: '🗝️', label: 'Passage secret', color: '#c8a2ff',
      desc: 'Le groupe saute 2 salles (elles comptent pour la récompense).', effect: { skip: 2 },
    },
  };
  // Commande de chat → bonus ; !1 / !2 désignent le premier / second choix du sondage en cours.
  function boonFromCommand(command, options) {
    const n = /^!(\d)$/.exec(command);
    if (n) return options[Number(n[1]) - 1] || null;
    return options.find((id) => DUNGEON_BOONS[id].cmd === command) || null;
  }


  // ---------- Consommables (boutique) ----------
  /*
   * Une potion s'équipe dans l'emplacement de consommable de la fiche ; elle est consommée au lancement de la
   * prochaine partie (tous les modes), qu'elle se déclenche ou non. Elle se déclenche au plus une fois.
   * Déclencheurs : start (début du combat), engage (premier ennemi à portée), hp50 / hp20 (vie sous 50 / 20 %),
   * death (au moment de tomber).
   */
  const CONSUMABLES = {
    vie: {
      label: 'Potion de vie', icon: '🧪', color: '#ff4d6d', price: 90, trigger: 'hp50',
      desc: 'Sous 50 % de vie : régénère 4 % de ta vie max par seconde pendant 6 s.',
      effect: { regen: 0.04, duration: 6 },
    },
    berserker: {
      label: 'Potion de berserker', icon: '🍷', color: '#ff6b2a', price: 120, trigger: 'hp50',
      desc: 'Sous 50 % de vie : +50 % de dégâts pendant 8 s.',
      effect: { damage: 1.5, duration: 8 },
    },
    defense: {
      label: 'Potion de défense', icon: '🧴', color: '#5fd3ff', price: 120, trigger: 'hp50',
      desc: 'Sous 50 % de vie : −60 % de dégâts subis pendant 4 s.',
      effect: { taken: 0.4, duration: 4 },
    },
    celerite: {
      label: 'Potion de célérité', icon: '💨', color: '#ffd23f', price: 105, trigger: 'engage',
      desc: 'Dès que le premier ennemi est à portée : +40 % de vitesse et de vitesse d\'attaque pendant 10 s.',
      effect: { speed: 1.4, attackSpeed: 1.4, duration: 10 },
    },
    teleportation: {
      label: 'Potion de téléportation d\'urgence', icon: '🌀', color: '#b14dff', price: 135, trigger: 'hp20',
      desc: 'Sous 20 % de vie : téléportation à un endroit aléatoire de l\'arène, le plus loin possible des ennemis.',
      effect: { teleport: true },
    },
    invisibilite: {
      label: 'Potion d\'invisibilité', icon: '👻', color: '#cfd8e3', price: 150, trigger: 'hp20',
      desc: 'Sous 20 % de vie : invisible pendant 5 s. Les ennemis te perdent de vue, mais les attaques de zone te touchent toujours.',
      effect: { invisible: true, duration: 5 },
    },
    ronces: {
      label: 'Potion de ronces', icon: '🌹', color: '#b14dff', price: 105, trigger: 'hp50',
      desc: 'Sous 50 % de vie : +40 % d\'épines (dégâts renvoyés) pendant 8 s.',
      effect: { thorns: 0.4, duration: 8 },
    },
    endurance: {
      label: 'Élixir d\'endurance', icon: '🔋', color: '#29e7ff', price: 180, trigger: 'start',
      desc: 'La barre de stamina démarre à moitié remplie : ton ultime arrive bien plus tôt (il faut avoir un ultime).',
      effect: { stamina: 0.5 },
    },
    phenix: {
      label: 'Plume de phénix', icon: '🪶', color: '#ff9a1f', price: 375, trigger: 'death',
      desc: 'Quand tu tombes, tu renais aussitôt avec 30 % de ta vie (une seule fois).',
      effect: { revive: 0.3 },
    },
  };
  const CONSUMABLE_TRIGGERS = {
    start: 'Au début du combat', engage: 'Premier ennemi à portée', hp50: 'Vie sous 50 %', hp20: 'Vie sous 20 %', death: 'En tombant',
  };
  const CONSUMABLE_STACK_MAX = 99; // stock maximum par potion

  // ---------- Presets d'équipement ----------
  // Les objets d'un preset sont protégés : ni recyclage, ni fusion à la forge.
  const PRESET_MAX = 5;
  const PRESET_NAME_MAX = 24;
  // Rôles d'un preset : mis automatiquement au lancement d'une partie (Combat) ou avant une action qui dépend de la
  // Chance (ouverture de coffre, fusion à la forge). Golden Shower : le preset Chance (la Chance y agrandit le
  // ramassage) ; Looteur-Party : aucun (les stats n'y comptent pas).
  const PRESET_ROLES = {
    combat: { label: 'Combat', icon: '⚔️' },
    luck: { label: 'Chance', icon: '🍀' },
  };
  const PRESET_ROLE_IDS = Object.keys(PRESET_ROLES);
  function presetRoleForMode(mode) {
    if (mode === 'party' || mode === 'partytour') return null;
    if (mode === 'gold') return 'luck';
    return 'combat';
  }

  // ---------- Stamina, arbre de compétences et ultimes ----------
  // Temps de remplissage de la barre de stamina (secondes, sans bonus) : TRÈS long, mais les ultimes frappent fort.
  const STAMINA = {
    baseTime: { guerrier: 40, archer: 38, mage: 42, assassin: 36, pretre: 40, none: 40 },
    perPoint: 0.05, // +5 % de vitesse de remplissage par point de Stamina
    cap: 2.5,
  };
  const TALENT_EVERY = 3; // 1 point de compétence d'arbre tous les 3 niveaux : niveaux 4, 7, 10, 13…
  const TALENT_RESET_PRICE = 250;

  // Remise à zéro des points de caractéristiques : 50 golds par point placé, jamais plus de 500 golds.
  // Répartition des points : chaque point retiré d'une caractéristique (pour le replacer ailleurs) coûte 50 golds,
  // 500 golds au plus pour une même validation. Placer des points libres est gratuit.
  const STAT_RESET = { perPoint: 50, max: 500 };
  function statResetPrice(points) {
    return Math.min(STAT_RESET.max, STAT_RESET.perPoint * points);
  }
  // Points retirés entre deux répartitions (from → to, { stat: points })
  function statPointsMoved(from, to) {
    return STATS.reduce((sum, st) => sum + Math.max(0, (from[st] || 0) - (to[st] || 0)), 0);
  }

  function talentPoints(level) {
    return Math.max(0, Math.floor(((level || 1) - 1) / TALENT_EVERY));
  }

  /*
   * Ultimes : lancés automatiquement quand la barre de stamina est pleine.
   * `plus` : version améliorée, débloquée avec la spécialisation au bout de la branche.
   */
  const ULTS = {
    rempart: {
      label: 'Rempart sacré', icon: '🛡️', color: '#ffd23f',
      desc: 'Pendant 5 s, −60 % de dégâts subis ; soigne 25 % de la vie max.',
      descPlus: 'Pendant 8 s ; soigne aussi les alliés proches de 20 % et réduit leurs dégâts subis de 30 %.',
      base: { duration: 5, taken: 0.4, heal: 0.25 },
      plus: { duration: 8, taken: 0.4, heal: 0.25, allyHeal: 0.2, allyTaken: 0.7, radius: 220 },
    },
    tourbillon: {
      label: 'Tourbillon', icon: '🌪️', color: '#ff4d6d',
      desc: 'Tourne sur lui-même 3 s : toutes les 0,5 s, 70 % des dégâts aux ennemis à moins de 90 px.',
      descPlus: 'Pendant 5 s, rayon 120 px, et rend 30 % des dégâts du tourbillon en vie.',
      base: { duration: 3, every: 0.5, ratio: 0.7, radius: 90, lifesteal: 0 },
      plus: { duration: 5, every: 0.5, ratio: 0.7, radius: 120, lifesteal: 0.3 },
    },
    perforante: {
      label: 'Flèche perforante', icon: '🏹', color: '#3ddc5a',
      desc: 'Une énorme flèche traverse tout l\'écran vers la cible : 300 % des dégâts à chaque ennemi sur sa trajectoire.',
      descPlus: 'Flèche plus grosse (400 %), qui rebondit 2 fois sur les bords de l\'écran avant de disparaître.',
      base: { ratio: 3, width: 24, bounces: 0 },
      plus: { ratio: 4, width: 38, bounces: 2 },
    },
    pluie: {
      label: 'Pluie de flèches', icon: '🌧️', color: '#9be564',
      desc: '14 flèches tombent en 2 s autour de la cible (rayon 150 px) : 60 % des dégâts par flèche.',
      descPlus: '28 flèches en 2,5 s sur un rayon de 190 px.',
      base: { arrows: 14, duration: 2, radius: 150, impact: 40, ratio: 0.6 },
      plus: { arrows: 28, duration: 2.5, radius: 190, impact: 40, ratio: 0.6 },
    },
    meteore: {
      label: 'Météore', icon: '☄️', color: '#ff6b2a',
      desc: 'Un météore s\'écrase sur le plus gros groupe d\'ennemis après 1 s : 350 % des dégâts (rayon 110 px).',
      descPlus: 'Trois météores, sur trois groupes différents (rayon 120 px).',
      base: { count: 1, warn: 1, radius: 110, ratio: 3.5 },
      plus: { count: 3, warn: 1, radius: 120, ratio: 3.5 },
    },
    blizzard: {
      label: 'Blizzard', icon: '❄️', color: '#7fd8ff',
      desc: 'Vague de glace autour de la cible (rayon 150 px) : 100 % des dégâts et gèle les ennemis 2 s.',
      descPlus: 'Rayon 210 px, 150 % des dégâts et gel de 3,5 s.',
      base: { radius: 150, ratio: 1, stun: 2 },
      plus: { radius: 210, ratio: 1.5, stun: 3.5 },
    },
    execution: {
      label: 'Exécution', icon: '🗡️', color: '#ffd23f',
      desc: 'Se téléporte derrière l\'ennemi le plus affaibli et frappe à 350 % des dégâts.',
      descPlus: 'Enchaîne sur 3 ennemis affaiblis, l\'un après l\'autre.',
      base: { targets: 1, ratio: 3.5 },
      plus: { targets: 3, ratio: 3.5 },
    },
    poison: {
      label: 'Nuage toxique', icon: '☠️', color: '#7ccf6a',
      desc: 'Nuage de poison autour de soi pendant 5 s (rayon 120 px) : 120 % des dégâts par seconde aux ennemis dedans.',
      descPlus: 'Pendant 8 s, rayon 170 px, et le nuage suit l\'assassin.',
      base: { duration: 5, radius: 120, ratio: 1.2, follow: false },
      plus: { duration: 8, radius: 170, ratio: 1.2, follow: true },
    },
    priere: {
      label: 'Prière', icon: '🙏', color: '#fff3a0',
      desc: 'Soigne 40 % de sa vie max et 30 % aux alliés proches (220 px).',
      descPlus: 'Soigne 40 % à tous les alliés de l\'arène et réduit leurs dégâts subis de 30 % pendant 4 s.',
      base: { self: 0.4, ally: 0.3, radius: 220, taken: 1, duration: 0 },
      plus: { self: 0.4, ally: 0.4, radius: 9999, taken: 0.7, duration: 4 },
    },
    chatiment: {
      label: 'Châtiment', icon: '⚡', color: '#ffe27a',
      desc: 'Des rayons sacrés frappent les 3 ennemis les plus proches : 220 % des dégâts chacun.',
      descPlus: '5 ennemis, 280 % des dégâts et étourdissement de 1 s.',
      base: { targets: 3, ratio: 2.2, stun: 0 },
      plus: { targets: 5, ratio: 2.8, stun: 1 },
    },
  };

  /*
   * Arbre de compétences : deux branches par classe (gauche / droite), chacune donnant au bout une spécialisation.
   * Paliers d'une branche, du centre vers l'extérieur :
   *   ult (rouge) → g1 → a (3 choix) → g2 → b (3 choix) → g3 → spec (bleu)
   * Choisir une branche bloque l'autre ; dans un palier à 3 choix, en prendre un bloque les deux autres.
   * Seule une remise à zéro (payante) débloque les chemins abandonnés.
   */
  const TALENT_TIERS = ['ult', 'g1', 'a', 'g2', 'b', 'g3', 'spec'];
  const TALENT_TREES = {
    guerrier: {
      left: { spec: 'Paladin', icon: '🛡️', color: '#ffd23f', ult: 'rempart', stats: ['vie', 'defense', 'epines'], desc: 'Tank sacré : vie, défense et protection.' },
      right: { spec: 'Berserker', icon: '🪓', color: '#ff4d6d', ult: 'tourbillon', stats: ['force', 'critique', 'vol_de_vie'], desc: 'Furie : dégâts, critiques et vol de vie.' },
    },
    archer: {
      left: { spec: 'Tireur d\'élite', icon: '🎯', color: '#3ddc5a', ult: 'perforante', stats: ['force', 'critique', 'precision'], desc: 'Un tir, un mort : dégâts et critiques.' },
      right: { spec: 'Spammeur', icon: '🌧️', color: '#9be564', ult: 'pluie', stats: ['vitesse_attaque', 'precision', 'vitesse'], desc: 'Des flèches partout : vitesse d\'attaque et précision.' },
    },
    mage: {
      left: { spec: 'Pyromancien', icon: '🔥', color: '#ff6b2a', ult: 'meteore', stats: ['force', 'critique', 'vitesse_attaque'], desc: 'Tout brûler : dégâts de zone massifs.' },
      right: { spec: 'Cryomancien', icon: '❄️', color: '#7fd8ff', ult: 'blizzard', stats: ['precision', 'vie', 'defense'], desc: 'Contrôle : geler les ennemis et tenir la ligne.' },
    },
    assassin: {
      left: { spec: 'Ombre', icon: '🌑', color: '#ffd23f', ult: 'execution', stats: ['critique', 'vitesse', 'esquive'], desc: 'Frapper vite et disparaître : critiques et esquive.' },
      right: { spec: 'Venimeux', icon: '🐍', color: '#7ccf6a', ult: 'poison', stats: ['vitesse_attaque', 'vol_de_vie', 'critique'], desc: 'Empoisonner tout ce qui bouge : vitesse d\'attaque et vol de vie.' },
    },
    pretre: {
      left: { spec: 'Saint', icon: '😇', color: '#fff3a0', ult: 'priere', stats: ['vie', 'defense', 'stamina'], desc: 'Soigneur : vie, défense et ultime plus fréquent.' },
      right: { spec: 'Inquisiteur', icon: '⚖️', color: '#ffe27a', ult: 'chatiment', stats: ['force', 'precision', 'critique'], desc: 'Justice divine : dégâts sacrés à distance.' },
    },
  };

  // Liste des nœuds d'un arbre : { id, branch, tier, option, type ('ult' | 'stat' | 'spec'), points }.
  function talentNodes(cls) {
    const tree = TALENT_TREES[cls];
    if (!tree) return [];
    const out = [];
    for (const branch of ['left', 'right']) {
      const [s1, s2, s3] = tree[branch].stats;
      const pts = (pairs) => Object.fromEntries(pairs.filter(([k]) => k));
      out.push({ id: branch + '.ult', branch, tier: 0, option: 0, type: 'ult', points: {} });
      out.push({ id: branch + '.g1', branch, tier: 1, option: 0, type: 'stat', points: pts([[s1, 3], [s2, 3]]) });
      [[[s1, 6]], [[s2, 6]], [[s3, 6]]].forEach((p, i) => out.push({ id: `${branch}.a${i + 1}`, branch, tier: 2, option: i, type: 'stat', points: pts(p) }));
      out.push({ id: branch + '.g2', branch, tier: 3, option: 0, type: 'stat', points: pts([[s1, 3], ['stamina', 3]]) });
      [[[s1, 4], [s2, 4]], [[s1, 4], [s3, 4]], [[s2, 4], [s3, 4]]].forEach((p, i) => out.push({ id: `${branch}.b${i + 1}`, branch, tier: 4, option: i, type: 'stat', points: pts(p) }));
      out.push({ id: branch + '.g3', branch, tier: 5, option: 0, type: 'stat', points: pts([[s1, 4], [s2, 4]]) });
      out.push({ id: branch + '.spec', branch, tier: 6, option: 0, type: 'spec', points: {} });
    }
    return out;
  }

  // Raison pour laquelle un nœud ne peut pas être appris (null s'il peut l'être).
  function talentBlocker(cls, owned, id, available) {
    const nodes = talentNodes(cls);
    const node = nodes.find((n) => n.id === id);
    if (!node) return 'Compétence inconnue';
    owned = owned || [];
    if (owned.includes(id)) return 'Déjà apprise';
    const ownedNodes = nodes.filter((n) => owned.includes(n.id));
    if (ownedNodes.some((n) => n.branch !== node.branch)) return 'Tu as choisi l\'autre chemin (remise à zéro pour changer)';
    if (ownedNodes.some((n) => n.tier === node.tier)) return 'Chemin bloqué : tu as pris une autre compétence à ce palier';
    if (node.tier > 0 && !ownedNodes.some((n) => n.tier === node.tier - 1)) return 'Apprends d\'abord la compétence précédente';
    if (available !== undefined && available <= 0) return 'Aucun point de compétence d\'arbre disponible';
    return null;
  }

  // Points de stats donnés par les nœuds appris (et les nœuds bonus pris après la spécialisation).
  function talentBonus(cls, owned, extra) {
    const points = emptyStats();
    for (const n of talentNodes(cls)) {
      if ((owned || []).includes(n.id) || (extra || []).includes(n.id)) for (const [st, v] of Object.entries(n.points)) points[st] += v;
    }
    return points;
  }
  // Branche terminée (spécialisation apprise) : les autres choix de la même branche s'achètent avec des points
  // d'arbre (TALENT_EXTRA_COST chacun). available : points d'arbre disponibles. Raison du refus, ou null.
  const TALENT_EXTRA_COST = 5;
  function talentExtraBlocker(cls, owned, extra, id, available) {
    const node = talentNodes(cls).find((n) => n.id === id);
    if (!node) return 'Compétence inconnue';
    owned = owned || [];
    extra = extra || [];
    if (owned.includes(id) || extra.includes(id)) return 'Déjà apprise';
    const branch = talentBranch(owned);
    if (!branch || !owned.includes(branch + '.spec')) return 'Termine d\'abord ta branche jusqu\'à la spécialisation';
    if (node.branch !== branch) return 'Seulement dans la branche que tu as choisie';
    if (node.type !== 'stat') return 'Compétence impossible à prendre en bonus';
    if (available != null && available < TALENT_EXTRA_COST) return `Il faut ${TALENT_EXTRA_COST} points d'arbre`;
    return null;
  }

  // Branche choisie (left / right) ou null.
  function talentBranch(owned) {
    const first = (owned || [])[0];
    return first ? first.split('.')[0] : null;
  }

  // Ultime du personnage : { id, enhanced } ou null (il faut le nœud rouge ; la spécialisation l'améliore).
  function ultOf(cls, owned) {
    const tree = TALENT_TREES[cls];
    const branch = talentBranch(owned);
    if (!tree || !branch || !owned.includes(branch + '.ult')) return null;
    return { id: tree[branch].ult, enhanced: owned.includes(branch + '.spec') };
  }

  // Spécialisation obtenue (au bout de la branche) ou null.
  function specOf(cls, owned) {
    const tree = TALENT_TREES[cls];
    const branch = talentBranch(owned);
    return tree && branch && owned.includes(branch + '.spec') ? tree[branch] : null;
  }

  // ---------- Mode entraînement ----------
  // ---------- Style de combat : tactique et techniques (V2) ----------
  /*
   * Récupération : après chaque attaque, un combattant reste immobile un court instant (secondes, voir
   * CLASS_INFO.combat.recovery), divisé par sa vitesse d'attaque. L'Assassin récupère presque tout de suite.
   * Fuite : un combattant qui recule évite les bords de l'arène (il glisse le long des murs au lieu de s'y coincer).
   */
  /*
   * retaliate : un combattant au corps à corps (portée < minRange) touché par un tir d'un autre joueur (portée ≥ minRange)
   * le prend pour cible de préférence pendant `time` s (sa « distance » compte × mult) : il fonce sur le tireur au lieu
   * de rester sur le plus proche. Seulement entre joueurs (les monstres et les boss gardent leur ciblage).
   */
  const COMBAT_AI = { wallMargin: 110, fleeHp: 0.3, fleeRange: 130, prudentKite: 1.4, kiteSpeed: 0.6, kiteMax: 110, retaliate: { minRange: 100, time: 3, mult: 0.35 } };

  // Tactique réglable sur la fiche : posture, cible préférée et distance de recul (classes à distance).
  const TACTICS = {
    stance: {
      equilibre: { label: 'Équilibré', icon: '⚖️', desc: 'Le comportement normal de ta classe.' },
      agressif: { label: 'Agressif', icon: '🔥', desc: 'Ne recule jamais, même à distance : colle à sa cible.' },
      prudent: { label: 'Prudent', icon: '🛡️', desc: 'Garde plus de distance (classes à distance) et fuit quand sa vie passe sous 30 %.' },
    },
    target: {
      auto: { label: 'Selon ma classe', icon: '🎯', desc: 'Le plus proche (sauf le Lootassin : le plus faible, si cette option est choisie).' },
      proche: { label: 'Le plus proche', icon: '📍', desc: 'Attaque l\'ennemi le plus proche.' },
      faible: { label: 'Le plus faible', icon: '🩸', desc: 'Traque l\'ennemi qui a le moins de vie.' },
      menace: { label: 'Le plus dangereux', icon: '☠️', desc: 'Vise l\'ennemi qui frappe le plus fort.' },
    },
    kiteMin: 0, // distance de recul réglable de 0 à (portée − 30) px pour les classes à distance
  };
  const DEFAULT_TACTICS = { stance: 'equilibre', target: 'auto', kite: null };
  function tacticsKiteMax(cls) {
    const c = classInfo(cls).combat;
    // Distance de recul réglable : au plus 110 px (avant : la portée − 30, soit 200 px pour l'Archer)
    return c.projectile ? Math.max(0, Math.min(COMBAT_AI.kiteMax, c.range - 30)) : 0;
  }

  /*
   * Techniques : compétences signature (en plus de l'ultime), qui se déclenchent toutes seules en combat.
   * Un emplacement au niveau 5, un second au niveau 15. Chaque technique a un niveau requis ; certaines sont
   * réservées à une classe (cls), d'autres aux combattants au corps à corps (melee).
   */
  const TECH_SLOTS = [5, 15];
  const TECHNIQUES = {
    roulade: { label: 'Roulade', icon: '🌀', level: 5, cd: 9, dist: 130, desc: 'Sous 70 % de vie, quand un ennemi est au contact : roulade de 130 px hors de portée, intouchable 0,35 s.' },
    charge: { label: 'Charge', icon: '🐗', level: 5, cd: 15, melee: true, desc: 'Fonce sur sa cible entre 120 et 320 px, l\'étourdit 0,6 s et frappe à 60 %.' },
    second_souffle: { label: 'Second souffle', icon: '💨', level: 10, desc: 'Une fois par partie, sous 25 % de vie : récupère 25 % de sa vie max.' },
    frenesie: { label: 'Frénésie', icon: '😤', level: 15, desc: 'Après chaque kill : vitesse d\'attaque ×1,4 pendant 5 s.' },
    cri_guerre: { label: 'Cri de guerre', icon: '📯', level: 10, cd: 12, cls: 'guerrier', desc: 'Entouré d\'au moins 2 ennemis : dégâts subis ×0,75 pendant 4 s.' },
    coup_bouclier: { label: 'Coup de bouclier', icon: '🛡️', level: 15, cd: 8, cls: 'guerrier', desc: 'Toutes les 8 s, sa prochaine attaque étourdit la cible 1 s.' },
    fleche_recul: { label: 'Flèche repoussante', icon: '🏹', level: 10, cd: 7, cls: 'archer', desc: 'Toutes les 7 s, sa flèche repousse de 90 px une cible trop proche (moins de 130 px).' },
    tir_rapide: { label: 'Tir rapide', icon: '⚡', level: 15, cd: 12, cls: 'archer', desc: 'Au contact d\'une cible à portée : vitesse d\'attaque ×2,5 et aucune récupération pendant 1,5 s.' },
    clignement: { label: 'Clignement', icon: '✨', level: 10, cd: 8, cls: 'mage', desc: 'Un ennemi à moins de 70 px : se téléporte 170 px plus loin.' },
    nova_givre: { label: 'Nova de givre', icon: '❄️', level: 15, cd: 11, cls: 'mage', desc: 'Un ennemi à moins de 90 px : ralentit de moitié les ennemis à moins de 130 px pendant 3 s.' },
    pas_ombre: { label: 'Pas de l\'ombre', icon: '👤', level: 10, cd: 9, cls: 'assassin', desc: 'Se téléporte dans le dos de sa cible (jusqu\'à 320 px) : la prochaine attaque est critique.' },
    lame_poison: { label: 'Lame empoisonnée', icon: '🧪', level: 15, cls: 'assassin', desc: 'Ses coups empoisonnent : 1,5 % de la vie max par seconde pendant 4 s.' },
    priere_soin: { label: 'Prière de soin', icon: '💖', level: 10, cd: 14, cls: 'pretre', desc: 'Sous 50 % de vie : récupère 20 % de sa vie max.' },
    lumiere: { label: 'Lumière aveuglante', icon: '🌟', level: 15, cd: 12, cls: 'pretre', desc: 'Des ennemis à moins de 100 px : tous étourdis 0,8 s.' },
  };
  function techSlots(level) {
    return TECH_SLOTS.filter((l) => (level || 1) >= l).length;
  }
  // Raison pour laquelle un personnage ne peut pas prendre une technique, ou null.
  function techBlocker(cls, level, id) {
    const t = TECHNIQUES[id];
    if (!t) return 'Technique inconnue';
    if (t.cls && t.cls !== cls) return `Réservée à la classe ${CLASS_INFO[t.cls].role}`;
    if (t.melee && classInfo(cls).combat.projectile) return 'Réservée aux combattants au corps à corps';
    if ((level || 1) < t.level) return `Disponible au niveau ${t.level}`;
    return null;
  }


  // ---------- Marché entre joueurs ----------
  /*
   * Un joueur met en vente un objet de son coffre personnel à un prix en golds. Il paie tout de suite une taxe
   * (20 % du prix, arrondie au-dessus), jamais remboursée. L'ordre dure 96 h ; au-delà, l'objet lui revient.
   * L'acheteur paie le prix, sans taxe, et le vendeur reçoit tout de suite la somme (et un courrier).
   */
  const MARKET = {
    maxOrders: 5,
    durationMs: 96 * 3600 * 1000,
    taxRate: 0.2,
    minPrice: 5,
    maxPrice: 1000000,
    mailMax: 50, tradesMax: 1000, // courriers gardés par joueur (les plus anciens partent)
    historyMax: 40, // lignes d'historique du marché gardées par joueur
  };
  function marketTax(price) {
    return Math.max(1, Math.ceil(price * MARKET.taxRate));
  }

  // ---------- Mode Solo (V2) ----------
  /*
   * Énergie : 3 au maximum, +1 toutes les 10 h ; une Expédition coûte 1 énergie (le Défi des boss, 1 Clé de boss).
   * Les parties solo sont simulées à part (comme l'entraînement), sans potion, et ne sont vues que par le joueur.
   */
  const SOLO = {
    energyMax: 3,
    energyEveryMs: 10 * 3600 * 1000,
    maxConcurrent: 30,
    speeds: [1, 2],
    maxDuration: 60 * 60, // garde-fou (s, temps réel) : au-delà, la partie s'arrête avec ses gains (2 h de jeu en ×2)
    // 1.4 : Clés de boss, sans limite. Le Défi des boss coûte 1 clé (pas d'énergie). On les trouve dans les choix
    // de reliques de l'Expédition (relique « Clé de boss », proposée au hasard) ; chaque personnage en reçoit une au départ.
    keyCost: 1,
    startKeys: 1,
    keyChance: 0.1, // chance qu'un choix de reliques propose une Clé de boss
  };

  // Énergie après recharge : { value, at } → { value, at, nextAt } (at = début de la recharge en cours).
  function energyState(energy, now) {
    const e = energy && Number.isFinite(energy.value) ? energy : { value: SOLO.energyMax, at: now };
    let value = Math.max(0, Math.min(SOLO.energyMax, e.value));
    let at = Number.isFinite(e.at) ? Math.min(e.at, now) : now;
    if (value >= SOLO.energyMax) return { value: SOLO.energyMax, at: now, nextAt: null };
    const gained = Math.floor((now - at) / SOLO.energyEveryMs);
    value = Math.min(SOLO.energyMax, value + gained);
    at += gained * SOLO.energyEveryMs;
    if (value >= SOLO.energyMax) return { value, at: now, nextAt: null };
    return { value, at, nextAt: at + SOLO.energyEveryMs };
  }

  /*
   * Expédition : descente sans fin dans les profondeurs, seul. Les monstres se renforcent à chaque étage
   * (et un peu avec le niveau du joueur) ; toutes les 3 profondeurs, le joueur choisit une relique parmi 3,
   * qui reste active jusqu'à la fin de l'expédition. Récompense selon le nombre d'étages nettoyés.
   */
  const EXPEDITION = {
    baseHp: 0.55, // vie et dégâts des monstres à la profondeur 1 (× les stats de Rules.MONSTERS)
    baseDamage: 0.5,
    countBase: 2, // monstres à la profondeur 1…
    countPerFloor: 0.14, // … puis +0,14 par profondeur
    maxMonsters: 12,
    hpGrowth: 1.1, // vie des monstres × 1,1 à chaque profondeur (croissance exponentielle : chacun finit par tomber)
    damageGrowth: 1.07,
    levelHp: 0.006, // +0,6 % de vie des monstres par niveau du joueur au-delà du 1…
    levelDamage: 0.004, // … et +0,4 % de dégâts
    levelCap: 2.6, // multiplicateur de niveau plafonné
    healBetweenFloors: 0.35,
    stages: { enter: 1.2, clear: 0.9, exit: 1.2, dark: 1.1 }, // transitions plus courtes que le Raid de Donjon
    relicEvery: 3,
    relicChoices: 3,
    relicTimeout: 30, // s : passé ce délai, une relique est choisie au hasard
    // Butin de fin : il monte vite sur les premières profondeurs puis de moins en moins (n^0,73), pour resserrer l'écart
    // entre débutants et joueurs les plus forts ; coffres : le k-ième à la profondeur 2k² (2, 8, 18, 32, 50, 72…).
    reward: { xp: 60, gold: 47, power: 0.73 },
    // Seul face aux monstres, le corps à corps est désavantagé (pas de groupe pour encaisser) : vie et dégâts
    // ajustés par classe pendant l'Expédition, pour que chaque classe descende à peu près aussi loin.
    classMult: {
      guerrier: { hp: 1.25, damage: 1.35 }, archer: { hp: 1, damage: 1 }, mage: { hp: 1, damage: 1 },
      assassin: { hp: 1.6, damage: 1.4 }, pretre: { hp: 1.25, damage: 1.4 }, none: { hp: 1, damage: 1 },
    },
  };
  function expeditionRoom(depth) {
    const types = Object.keys(MONSTERS).filter((t) => MONSTERS[t].from <= depth);
    const count = Math.min(EXPEDITION.maxMonsters, Math.round(EXPEDITION.countBase + EXPEDITION.countPerFloor * (depth - 1)));
    const list = [];
    if (depth % ELITE.every === 0) list.push({ type: types[Math.floor(Math.random() * types.length)], elite: true });
    while (list.length < count) list.push({ type: types[Math.floor(Math.random() * types.length)], elite: false });
    return list;
  }
  function expeditionMultipliers(depth, level = 1) {
    const lv = Math.max(0, (level || 1) - 1);
    return {
        hp: EXPEDITION.baseHp * EXPEDITION.hpGrowth ** (depth - 1) * Math.min(EXPEDITION.levelCap, 1 + EXPEDITION.levelHp * lv),
      damage: EXPEDITION.baseDamage * EXPEDITION.damageGrowth ** (depth - 1) * Math.min(EXPEDITION.levelCap, 1 + EXPEDITION.levelDamage * lv),
    };
  }
  // Récompense pour `floors` étages nettoyés : XP et golds = base × n^0,73 (courbe qui s'aplatit), coffres = ⌊√(n/2)⌋.
  function expeditionReward(floors, mult = 1) {
    const n = Math.max(0, Math.floor(floors || 0));
    if (!n) return null;
    const R = EXPEDITION.reward;
    const k = mult * n ** R.power;
    return {
      floors: n,
      xp: Math.round(R.xp * k),
      gold: Math.round(R.gold * k),
      chests: Math.floor(Math.sqrt(n / 2)),
    };
  }
  /*
   * Reliques de l'Expédition (permanentes jusqu'à la fin de l'expédition, cumulables).
   * effect : damage / taken / speed / attackSpeed (multiplicateurs), lifesteal / thorns / regen / crit (ajouts),
   * heal (soin immédiat, part de la vie max), stamina (barre d'ultime), life (une vie en plus), reward (gains ×).
   */
  const RELICS = {
    lame_runique: { label: 'Lame runique', icon: '🗡️', desc: '+15 % de dégâts', effect: { damage: 1.15 } },
    peau_pierre: { label: 'Peau de pierre', icon: '🪨', desc: '−12 % de dégâts subis', effect: { taken: 0.88 } },
    bottes_vent: { label: 'Bottes du vent', icon: '🌪️', desc: '+15 % de vitesse', effect: { speed: 1.15 } },
    sablier: { label: 'Sablier fêlé', icon: '⏳', desc: '+15 % de vitesse d\'attaque', effect: { attackSpeed: 1.15 } },
    calice: { label: 'Calice de sang', icon: '🍷', desc: '+6 % de vol de vie', effect: { lifesteal: 0.06 } },
    ronces: { label: 'Couronne de ronces', icon: '🌹', desc: 'Renvoie 15 % des dégâts subis', effect: { thorns: 0.15 } },
    coeur_troll: { label: 'Cœur de troll', icon: '💚', desc: 'Régénère 1 % de vie par seconde', effect: { regen: 0.01 } },
    oeil_aigle: { label: 'Œil d\'aigle', icon: '🦅', desc: '+8 % de chances de critique', effect: { crit: 0.08 } },
    fiole: { label: 'Grande fiole', icon: '🧪', desc: 'Soigne 60 % de ta vie tout de suite', effect: { heal: 0.6 } },
    braise: { label: 'Braise éternelle', icon: '🔥', desc: 'Remplit la moitié de ta barre d\'ultime', effect: { stamina: 0.5 }, needsUlt: true },
    pacte: { label: 'Pacte sanglant', icon: '🩸', desc: '+30 % de dégâts, mais +15 % de dégâts subis', effect: { damage: 1.3, taken: 1.15 } },
    plume: { label: 'Plume de phénix', icon: '🪶', desc: 'Une vie en plus (renaît à 50 %)', effect: { life: 0.5 } },
    // Rare : jamais tirée avec les autres, elle remplace une des propositions (SOLO.keyChance). Gardée même en cas de défaite.
    cle_boss: { label: 'Clé de boss', icon: '🗝️', desc: '+1 Clé de boss à la fin de l\'expédition (pour le Défi des boss)', effect: { key: 1 }, rare: true },
  };

  /*
   * Défi des boss : un boss au choix contre le joueur seul, calculé pour son niveau (Rules.bossStats pour 1 joueur),
   * renforcé selon la difficulté. Une victoire compte pour l'exploit « vaincre ce boss seul ».
   */
  // Les boss sont pensés pour un groupe : seul, leur vie et leurs dégâts de base sont réduits (puis la difficulté).
  const BOSS_SOLO_SCALE = {
    troll: { hp: 1.1, damage: 2.1 }, dragon: { hp: 1.1, damage: 2.4 }, sorcier: { hp: 0.6, damage: 1.1 },
    mimic: { hp: 0.55, damage: 1.45 }, liche: { hp: 0.55, damage: 1.4 }, maexxna: { hp: 0.6, damage: 1.3 },
    ether: { hp: 0.6, damage: 1.3 }, lilith: { hp: 1.1, damage: 1.3 }, daedra: { hp: 0.6, damage: 1.2 },
  };
  // Seul face au boss, les classes fragiles à distance sont désavantagées : vie et dégâts du joueur ajustés par classe.
  const BOSS_SOLO_CLASS = {
    guerrier: { hp: 1, damage: 1 }, archer: { hp: 2, damage: 1.5 }, mage: { hp: 1.6, damage: 1.3 },
    assassin: { hp: 1.3, damage: 1.15 }, pretre: { hp: 1, damage: 1, regen: 0.4 }, none: { hp: 1, damage: 1 },
  };
  /*
   * Difficultés du Défi des boss. Au-delà de Légendaire (défis ultimes) : bien plus de vie et de dégâts, et en plus
   * special (attaques spéciales plus fréquentes), attackSpeed (coups plus rapides), enrageAt (la rage finale, dégâts ×3,
   * arrive plus tôt : un vrai chrono) et healTaken (soins et vol de vie du héros réduits). Les créatures du boss n'y prennent
   * que la racine carrée du multiplicateur de vie (et dégâts^0,7), sinon elles seraient indestructibles.
   */
  const BOSS_CHALLENGE = {
    // Récompenses divisées par 2 (Normal à Légendaire) et davantage pour les difficultés ultimes (÷ 2,3 à ÷ 2,7) :
    // les joueurs montaient trop vite.
    normal: { label: 'Normal', icon: '⭐', hp: 0.7, damage: 0.7, reward: { xp: 225, gold: 185, chests: 1 } },
    heroique: { label: 'Héroïque', icon: '⭐⭐', hp: 1.4, damage: 1.25, reward: { xp: 450, gold: 375, chests: 2 } },
    legendaire: { label: 'Légendaire', icon: '⭐⭐⭐', hp: 2.4, damage: 1.6, reward: { xp: 750, gold: 675, chests: 3 } },
    fabuleux: { label: 'Fabuleux', icon: '🌟', ultimate: true, hp: 38, damage: 5.5, special: 1.6, attackSpeed: 1.35, enrageAt: 100, healTaken: 0.45, reward: { xp: 1300, gold: 1500, chests: 4 } },
    mythique: { label: 'Mythique', icon: '🌟🌟', ultimate: true, hp: 65, damage: 8, special: 1.9, attackSpeed: 1.55, enrageAt: 85, healTaken: 0.25, reward: { xp: 2000, gold: 2800, chests: 6 } },
    divin: { label: 'Divin', icon: '👑', ultimate: true, hp: 82, damage: 9.5, special: 2, attackSpeed: 1.65, enrageAt: 80, healTaken: 0.2, reward: { xp: 3000, gold: 5500, chests: 9 } },
  };
  const BOSS_CHALLENGE_ORDER = ['normal', 'heroique', 'legendaire', 'fabuleux', 'mythique', 'divin'];
  // Rang d'une difficulté (0 = Normal) : « Héroïque ou plus », « Légendaire ou plus »…
  function challengeRank(d) {
    return Math.max(0, BOSS_CHALLENGE_ORDER.indexOf(d));
  }
  const SOLO_MODES = {
    expedition: { label: 'Expédition', icon: '🕳️', desc: 'Descends le plus profond possible, choisis tes reliques, rapporte le butin.' },
    boss: { label: 'Défi des boss', icon: '👹', desc: 'Affronte seul un boss à ton niveau, de Normal à Divin. Coûte 1 Clé de boss (trouvée dans l\'Expédition).' },
  };

  // ---------- Familiers (onglet Familier) ----------
  /*
   * Un boss vaincu (Combat de Boss, Boss Rush, Défi des boss) a 5 % de chance de laisser sa version miniature à chaque
   * héros humain. Le familier vit dans l'enclos ; seul le familier principal a des besoins (Faim, Soif, Joie, de 0 à
   * 100, qui baissent avec le temps) et ramène des trouvailles : toutes les quelques heures, si sa satisfaction
   * (moyenne des besoins) est d'au moins 50 %, il rapporte un cadeau selon son espèce (3 en attente au plus).
   * Les autres familiers se reposent (leurs besoins ne baissent pas). S'occuper de lui (nourrir, abreuver, caresser,
   * jouer) lui donne de l'expérience : ses niveaux raccourcissent l'attente et grossissent les trouvailles.
   * 3 jours d'affilée au-dessus de 80 % : il devient un compagnon de combat (il te suit dans l'arène, purement cosmétique).
   */
  const PET = {
    dropChance: 0.05,
    needs: ['faim', 'soif', 'joie'],
    decay: { faim: 2, soif: 2.5, joie: 1.5 }, // points perdus par heure (avant les objets de l'enclos)
    start: { faim: 80, soif: 80, joie: 80 },
    findThreshold: 50, // satisfaction minimum pour ramener une trouvaille
    findEveryH: 4, // heures entre deux trouvailles au niveau 1…
    findLevelCut: 0.025, // … −2,5 % par niveau (×0,5 au plus)
    maxFinds: 3,
    followThreshold: 80,
    followDays: 3,
    maxLevel: 20,
    nameMax: 16,
    logMax: 40, // trouvailles gardées dans le journal de l'enclos (les plus récentes)
    duplicateXp: 150, // familier déjà obtenu : il gagne 150 XP (et un Festin royal)
    stepMs: 10 * 60 * 1000, // pas de la simulation des besoins
    actions: {
      caresser: { label: 'Caresser', icon: '🤚', cooldownMs: 30 * 60 * 1000, joie: 10, xp: 5 },
      jouer: { label: 'Jouer', icon: '🎾', cooldownMs: 2 * 3600 * 1000, joie: 25, faim: -8, soif: -8, xp: 15 },
    },
    favoriteMult: 1.5, // plat préféré de l'espèce : effet ×1,5
  };
  const PET_FOODS = {
    croquettes: { label: 'Croquettes', icon: '🍪', kind: 'food', price: 36, faim: 30, xp: 6 },
    gigot: { label: 'Gigot', icon: '🍖', kind: 'food', price: 105, faim: 65, joie: 5, xp: 12 },
    festin: { label: 'Festin royal', icon: '🍱', kind: 'food', price: 270, faim: 100, soif: 10, joie: 20, xp: 25 },
    eau: { label: 'Eau fraîche', icon: '💧', kind: 'drink', price: 18, soif: 40, xp: 4 },
    jus: { label: 'Jus de baies', icon: '🧃', kind: 'drink', price: 90, soif: 100, joie: 5, xp: 10 },
  };
  const PET_FOOD_MAX = 99;
  // Objets de l'enclos (achetés une fois) : besoins qui baissent moins vite, trouvailles plus fréquentes ou plus grosses.
  const PET_ENCLOS = {
    fleurs: { label: 'Parterre de fleurs', icon: '🌷', price: 600, desc: 'Joie −10 % moins vite. Ça sent bon !', effect: { joie: 0.9 } },
    lanternes: { label: 'Lanternes féeriques', icon: '🏮', price: 1200, desc: 'Les caresses donnent +5 de Joie. Elles brillent la nuit.', effect: { caress: 5 } },
    gamelle: { label: 'Gamelle automatique', icon: '🥣', price: 2400, desc: 'Faim −35 % moins vite.', effect: { faim: 0.65 } },
    fontaine: { label: 'Fontaine enchantée', icon: '⛲', price: 2400, desc: 'Soif −35 % moins vite.', effect: { soif: 0.65 } },
    jouets: { label: 'Coffre à jouets', icon: '🧸', price: 3000, desc: 'Joie −30 % moins vite, et jouer donne +10 de Joie.', effect: { joie: 0.7, play: 10 } },
    mare: { label: 'Petite mare', icon: '🪷', price: 3600, desc: 'Soif −20 % et Joie −10 % moins vite.', effect: { soif: 0.8, joie: 0.9 } },
    niche: { label: 'Niche douillette', icon: '🏠', price: 4800, desc: 'Trouvailles 15 % plus fréquentes.', effect: { find: 0.85 } },
    statue: { label: 'Statue dorée', icon: '🗿', price: 10000, desc: 'Trouvailles de golds et d\'XP +25 %.', effect: { reward: 1.25 } },
  };
  // Espèces (une par boss) : plat préféré et trouvaille rapportée.
  const PETS = {
    troll: { name: 'Mini Grokk', favorite: 'gigot', find: 'arme', findLabel: 'une arme au hasard', color: '#7ccf6a' },
    dragon: { name: 'Mini Pyrax', favorite: 'festin', find: 'gold', findLabel: 'des golds', color: '#ff6b2a' },
    sorcier: { name: 'Mini Malvorath', favorite: 'jus', find: 'xp', findLabel: 'de l\'XP', color: '#9b59ff' },
    mimic: { name: 'Mini Grignotor', favorite: 'croquettes', find: 'chest', findLabel: 'un coffre de loot', color: '#d9a441' },
    liche: { name: 'Mini Givrenoire', favorite: 'eau', find: 'potion', findLabel: 'une potion (et parfois une Clé de boss)', color: '#7fd8ff' },
    maexxna: { name: 'Mini Maexxna', favorite: 'gigot', find: 'armure', findLabel: 'une pièce d\'armure ou un bijou', color: '#c0203a' },
    ether: { name: 'Mini Ether', favorite: 'jus', find: 'emerald', findLabel: 'des émeraudes', color: '#b8c8ff' },
    lilith: { name: 'Mini Lilith', favorite: 'croquettes', find: 'ticket', findLabel: 'un ticket de casino (une partie gratuite à 50 golds, hors caisse)', color: '#c8925a' },
    daedra: { name: 'Mini Daedra', favorite: 'festin', find: 'random', findLabel: 'une surprise : potion, coffre, XP, équipement ou golds', color: '#ff3b5c' },
  };
  // Mini Daedra : une trouvaille d'un autre familier, au hasard (même niveau)
  const PET_RANDOM_FINDS = ['potion', 'chest', 'xp', 'arme', 'armure', 'gold'];
  function petXpToNext(level) {
    return 40 + 20 * Math.max(1, level);
  }
  // Effets cumulés des objets de l'enclos : { faim, soif, joie (multiplicateurs de baisse), find, reward, caress, play }
  function petEnclosEffects(owned) {
    const out = { faim: 1, soif: 1, joie: 1, find: 1, reward: 1, caress: 0, play: 0 };
    for (const id of owned || []) {
      const e = PET_ENCLOS[id] && PET_ENCLOS[id].effect;
      if (!e) continue;
      for (const k of ['faim', 'soif', 'joie', 'find', 'reward']) if (e[k]) out[k] *= e[k];
      if (e.caress) out.caress += e.caress;
      if (e.play) out.play += e.play;
    }
    return out;
  }
  function petSatisfaction(needs) {
    return Math.round(((needs.faim || 0) + (needs.soif || 0) + (needs.joie || 0)) / 3 * 10) / 10;
  }
  // Intervalle entre deux trouvailles (ms), selon le niveau et la niche.
  function petFindEvery(level, effects) {
    const cut = Math.max(0.5, 1 - PET.findLevelCut * (Math.max(1, level) - 1));
    return PET.findEveryH * 3600 * 1000 * cut * (effects ? effects.find : 1);
  }
  /*
   * Fait vivre un familier de pet.at jusqu'à `now` (fonction pure, la même côté serveur et navigateur).
   * Familier principal : besoins qui baissent, trouvailles (si satisfaction ≥ 50 %), série au-dessus de 80 %.
   * Familier au repos : rien ne bouge (son horloge avance seulement).
   * Retourne une copie mise à jour + { found, unlocked } (trouvailles gagnées, compagnon débloqué pendant ce laps).
   */
  function petAdvance(pet, enclos, now, active) {
    const out = JSON.parse(JSON.stringify(pet));
    const res = { pet: out, found: 0, unlocked: false };
    const at = Number.isFinite(out.at) ? out.at : now;
    if (now <= at) { out.at = Math.max(at, Math.min(now, at)); return res; }
    const fx = petEnclosEffects(enclos);
    const every = petFindEvery(out.level, fx);
    if (!active) {
      out.at = now;
      if (Number.isFinite(out.findAt)) out.findAt += now - at; // l'attente reprend où elle s'était arrêtée
      if (out.streakAt != null) out.streakAt += now - at;
      return res;
    }
    if (!Number.isFinite(out.findAt)) out.findAt = at + every;
    let t = at;
    const maxSpan = 40 * 24 * 3600 * 1000; // au-delà, plus rien ne change (besoins à zéro)
    if (now - t > maxSpan) {
      t = now - maxSpan;
      if (out.findAt < t) out.findAt = t + every;
    }
    while (t < now) {
      const t2 = Math.min(now, t + PET.stepMs);
      const h = (t2 - t) / 3600000;
      for (const k of PET.needs) out.needs[k] = Math.max(0, Math.min(100, (out.needs[k] || 0) - PET.decay[k] * fx[k] * h));
      const sat = petSatisfaction(out.needs);
      while (out.findAt <= t2) {
        if (sat >= PET.findThreshold && (out.finds || 0) < PET.maxFinds) { out.finds = (out.finds || 0) + 1; res.found += 1; }
        out.findAt += every;
      }
      if (sat >= PET.followThreshold) {
        if (out.streakAt == null) out.streakAt = t;
        if (!out.follower && t2 - out.streakAt >= PET.followDays * 24 * 3600 * 1000) { out.follower = true; res.unlocked = true; }
      } else out.streakAt = null;
      t = t2;
    }
    for (const k of PET.needs) out.needs[k] = Math.round(out.needs[k] * 100) / 100;
    out.at = now;
    return res;
  }
  // Valeur d'une trouvaille (golds / XP) selon l'espèce et le niveau.
  function petFindValue(species, level, effects, as = null) {
    const L = Math.max(1, level);
    const r = effects ? effects.reward : 1;
    const find = as || (PETS[species] && PETS[species].find);
    if (find === 'gold') return Math.round((50 + 15 * L) * r);
    if (find === 'xp') return Math.round((80 + 25 * L) * r);
    if (find === 'emerald') return Math.round((8 + 3 * L) * r);
    return 0;
  }

  // ---------- Pêche (onglet Pêche, mode actif et « cozy ») ----------
  /*
   * On attend dans sa barque : une forme approche du bouchon (poisson 95 %, trésor 5 %), tapote une ou plusieurs fois,
   * puis le bouchon coule : il faut cliquer à ce moment (fenêtre `window`, en s) pour ferrer. Ensuite, la barre de
   * remontée : garder la zone verte (soumise à la gravité) sur le poisson jusqu'à remplir la jauge. La rareté règle
   * la fenêtre de ferrage, la taille de la zone (fraction de la barre), la vitesse et les à-coups du poisson et le temps
   * de remplissage (`fill`, en s, à 100 % dans la zone). Un poisson ne rapporte rien d'autre que sa place au Pêchédex.
   */
  const FISHING = {
    treasureChance: 0.05,
    wait: [3, 15], // attente avant qu'une forme n'apparaisse (s), au hasard
    approach: 2.2, // la forme nage jusqu'au bouchon (s)
    nibbleGap: [0.7, 1.6], // entre deux touches (s)
    latency: 0.45, // marge réseau acceptée pour le ferrage (s) : l'annonce « ça coule » arrive en direct, puis le clic repart
    reelStart: 0.3, // jauge de départ de la remontée
    drainRatio: 0.85, // la jauge descend à 85 % de sa vitesse de montée quand le poisson sort de la zone
    reelDt: 1 / 60, // pas fixe de la simulation de la remontée (rejouée à l'identique par le serveur)
    realTimeRatio: 0.9, // une remontée rejouée doit avoir duré (temps réel) au moins 90 % de son temps simulé
    maxToggles: 6000, // appuis + relâchements acceptés pour une remontée
    scare: 8, // une prise vue puis laissée (ligne rentrée, relancée, ferrage trop tôt ou raté) : 8 s avant de relancer
    maxReel: 180, // une remontée dure 3 min au plus
    // vmax : vitesse de nage (fraction de la barre par seconde), dart : vitesse d'un départ soudain (0,35 s ; la zone
    // verte va jusqu'à 1,6), changes : changements de cap par seconde. Réglé par simulation (robot qui réagit en
    // 0,15 / 0,25 / 0,35 s) : légendaire ≈ 76 % / 52 % / 28 % de réussite, presque 100 % pour un commun.
    rarities: {
      commun: { weight: 52, window: 1.1, zone: 0.34, vmax: 0.3, dart: 0.7, changes: 0.8, fill: 3.5, nibbles: [0, 2] },
      peu_commun: { weight: 27, window: 0.95, zone: 0.3, vmax: 0.38, dart: 0.85, changes: 1.1, fill: 4.5, nibbles: [0, 2] },
      rare: { weight: 13, window: 0.8, zone: 0.26, vmax: 0.48, dart: 1, changes: 1.4, fill: 6, nibbles: [1, 3] },
      epique: { weight: 6, window: 0.65, zone: 0.23, vmax: 0.58, dart: 1.12, changes: 1.8, fill: 7.5, nibbles: [1, 3] },
      legendaire: { weight: 2, window: 0.5, zone: 0.2, vmax: 0.68, dart: 1.18, changes: 2.2, fill: 9, nibbles: [2, 4] },
    },
    // Un trésor se remonte comme un objet lourd (« coulant »), à peu près comme un poisson rare.
    treasure: { window: 0.9, zone: 0.28, vmax: 0.42, dart: 0.9, changes: 1.2, fill: 5, nibbles: [0, 1], move: 'coulant' },
    // Caractère de la nage : multiplicateurs de vitesse (v) et de changements de cap (c), chance qu'un changement soit un
    // départ soudain, zone visée (lo – hi) ; « calme » vise autour de sa position (rel).
    swim: {
      calme: { v: 0.9, c: 0.9, dart: 0.3, lo: 0, hi: 1, rel: 0.9 },
      mixte: { v: 1, c: 1, dart: 0.35, lo: 0, hi: 1 },
      vif: { v: 1, c: 1.1, dart: 0.55, lo: 0, hi: 1 },
      flotteur: { v: 1.05, c: 1.15, dart: 0.5, lo: 0.25, hi: 1 },
      coulant: { v: 1.05, c: 1.15, dart: 0.5, lo: 0, hi: 0.75 },
    },
    // Lots d'un trésor (poids sur 100). La canne légendaire déjà possédée devient un coffre de golds.
    treasures: [
      { id: 'coffres', weight: 70, label: '2 coffres', icon: '🎁', chests: 2 },
      { id: 'golds', weight: 10, label: 'Coffre de golds', icon: '🪙', gold: 1000 },
      { id: 'emeraudes', weight: 9, label: 'Coffre d\'émeraudes', icon: '💎', emeralds: 500 },
      { id: 'cle', weight: 9, label: 'Clé de boss', icon: '🗝️', keys: 1 },
      { id: 'canne', weight: 2, label: 'Canne à pêche légendaire', icon: '🎣', cosmetic: 'canne_legendaire' },
    ],
    moves: {
      calme: 'Calme : de longues glissades tranquilles',
      vif: 'Vif : des départs soudains',
      mixte: 'Imprévisible : un peu de tout',
      flotteur: 'Flotteur : remonte sans cesse vers la surface',
      coulant: 'Coulant : file vers le fond',
    },
    shapes: ['poisson', 'long', 'plat', 'raie', 'anguille', 'meduse', 'poulpe', 'calmar', 'crabe', 'crevette', 'tortue', 'hippocampe', 'globe', 'requin', 'etoile', 'axolotl', 'lune', 'ange'],
    // Étang partagé : 8 barques par étang (au-delà, un nouvel étang s'ouvre) ; réactions rapides (une toutes les 1,5 s).
    pond: { spots: 8, reactions: ['👋', '🎉', '😂', '😮', '😭', '❤️', '🐟', '😴'], reactCooldown: 1.5 },
    // Banc de poissons : quand au moins 2 joueurs pêchent sur le même étang, un banc passe de temps en temps (toutes les
    // 6 à 14 min) pendant 60 s : les raretés rare, épique et légendaire mordent 2 fois plus souvent, et les trésors aussi.
    school: { minFishers: 2, every: [360, 840], duration: 60, mult: { rare: 2, epique: 2, legendaire: 2 }, treasureMult: 2 },
    // Concours du jour (heure de Paris) : une espèce commune ou peu commune, toujours de saison, tirée d'après la date ; la
    // plus grande prise de cette espèce gagne. Les 3 premiers sont récompensés au changement de jour (par courrier).
    contest: { rarities: ['commun', 'peu_commun'], rewards: [{ gold: 600, chests: 3 }, { gold: 300, chests: 2 }, { gold: 150, chests: 1 }] },
  };
  // Les 100 espèces du Pêchédex : [id, nom, rareté, forme, couleur, couleur secondaire, motif, taille min, max (cm), nage, moment]
  // Moment : null (toujours), 'jour' ou 'nuit' (heure de Paris : nuit de 20 h 30 à 6 h).
  const FISH_TABLE = [
    // Communs (40)
    ['gardon', 'Gardon', 'commun', 'poisson', '#b8c4cc', '#e8eef0', 'ecailles', 10, 25, 'calme', null],
    ['ablette', 'Ablette', 'commun', 'poisson', '#d8e2ea', '#9fb2c4', 'uni', 8, 15, 'vif', null],
    ['perche', 'Perche', 'commun', 'poisson', '#9fb34a', '#e88a3a', 'rayures', 15, 40, 'mixte', null],
    ['rotengle', 'Rotengle', 'commun', 'poisson', '#c8b46a', '#e8603a', 'uni', 12, 30, 'calme', null],
    ['goujon', 'Goujon', 'commun', 'long', '#a89878', '#e8dcc0', 'points', 8, 14, 'coulant', null],
    ['chevesne', 'Chevesne', 'commun', 'poisson', '#8a9aa4', '#d8dde0', 'ecailles', 20, 50, 'mixte', null],
    ['tanche', 'Tanche', 'commun', 'poisson', '#6a7a3a', '#c8b44a', 'uni', 20, 45, 'coulant', null],
    ['breme', 'Brème', 'commun', 'lune', '#b0a890', '#e0d8c0', 'uni', 25, 55, 'calme', null],
    ['carassin', 'Carassin', 'commun', 'poisson', '#c8a04a', '#f0d890', 'uni', 10, 25, 'calme', null],
    ['vairon', 'Vairon', 'commun', 'poisson', '#7a8a5a', '#e84a3a', 'rayures', 5, 10, 'vif', 'jour'],
    ['epinoche', 'Épinoche', 'commun', 'poisson', '#8a9a6a', '#d84a3a', 'points', 4, 8, 'vif', null],
    ['loche', 'Loche', 'commun', 'long', '#a8885a', '#5a4a2a', 'points', 8, 14, 'coulant', null],
    ['poisson_chat', 'Poisson-chat', 'commun', 'poisson', '#5a5248', '#a8a090', 'uni', 20, 40, 'coulant', 'nuit'],
    ['eperlan', 'Éperlan', 'commun', 'long', '#c8d8e0', '#8ab0c8', 'degrade', 12, 20, 'vif', null],
    ['sardinelle', 'Sardinelle', 'commun', 'poisson', '#a8c0d8', '#e0e8f0', 'degrade', 10, 18, 'vif', null],
    ['crevette_grise', 'Crevette grise', 'commun', 'crevette', '#b8b0a0', '#e8ddd0', 'uni', 4, 7, 'flotteur', null],
    ['ecrevisse', 'Écrevisse', 'commun', 'crabe', '#8a3a2a', '#c86a4a', 'uni', 8, 14, 'coulant', null],
    ['crabe_riviere', 'Crabe de rivière', 'commun', 'crabe', '#9a6a4a', '#d8a878', 'uni', 5, 10, 'coulant', null],
    ['meduse_lune', 'Méduse lunaire', 'commun', 'meduse', '#c8d8ff', '#ffffff', 'uni', 8, 20, 'flotteur', 'nuit'],
    ['petite_etoile', 'Petite étoile', 'commun', 'etoile', '#e88a5a', '#f8c890', 'points', 6, 12, 'coulant', null],
    ['hotu', 'Hotu', 'commun', 'poisson', '#a0a8a8', '#d8d8d0', 'uni', 20, 40, 'mixte', null],
    ['barbeau', 'Barbeau', 'commun', 'poisson', '#b0985a', '#e8d8a0', 'points', 25, 60, 'coulant', null],
    ['ide', 'Ide mélanote', 'commun', 'poisson', '#c8b8a0', '#f0a050', 'uni', 25, 50, 'calme', null],
    ['spirlin', 'Spirlin', 'commun', 'poisson', '#b8c0b0', '#3a4a3a', 'rayures', 8, 12, 'vif', 'jour'],
    ['bouviere', 'Bouvière', 'commun', 'lune', '#c8b8d8', '#e86a9a', 'degrade', 5, 9, 'vif', null],
    ['lamproie', 'Lamproie de Planer', 'commun', 'anguille', '#7a6a5a', '#b8a890', 'uni', 12, 18, 'coulant', null],
    ['anguillette', 'Anguillette', 'commun', 'anguille', '#6a6a4a', '#c8c08a', 'uni', 20, 40, 'mixte', 'nuit'],
    ['crevette_verre', 'Crevette de verre', 'commun', 'crevette', '#e8f0ff', '#a8c8e8', 'uni', 2, 4, 'flotteur', null],
    ['lune_naine', 'Poisson-lune nain', 'commun', 'lune', '#d8c8a0', '#f8f0d8', 'points', 6, 12, 'calme', null],
    ['gobie', 'Gobie', 'commun', 'poisson', '#8a7a6a', '#d8c8a8', 'points', 5, 10, 'coulant', null],
    ['blennie', 'Blennie', 'commun', 'long', '#8a9a7a', '#e8d870', 'points', 6, 12, 'vif', null],
    ['rascasse', 'Rascasse des lacs', 'commun', 'poisson', '#c86a4a', '#f0b090', 'points', 12, 25, 'coulant', null],
    ['mulet', 'Mulet', 'commun', 'poisson', '#9aa8b0', '#d8e0e8', 'rayures', 25, 50, 'calme', null],
    ['sole', 'Sole d\'étang', 'commun', 'plat', '#a89878', '#d8c8a8', 'points', 15, 30, 'coulant', null],
    ['petite_raie', 'Petite raie', 'commun', 'raie', '#8a8478', '#c8c0b0', 'points', 20, 40, 'coulant', null],
    ['meduse_ambre', 'Méduse ambrée', 'commun', 'meduse', '#f8c870', '#fff0c8', 'uni', 10, 25, 'flotteur', 'jour'],
    ['poulpe_roseaux', 'Poulpe des roseaux', 'commun', 'poulpe', '#b86a5a', '#e8a890', 'points', 15, 30, 'mixte', null],
    ['calmar_nain', 'Calmar nain', 'commun', 'calmar', '#e8b8a8', '#fff0e8', 'uni', 8, 15, 'vif', null],
    ['hippocampe_brun', 'Hippocampe brun', 'commun', 'hippocampe', '#a8784a', '#e8c890', 'rayures', 6, 12, 'calme', null],
    ['tortue_marais', 'Tortue des marais', 'commun', 'tortue', '#6a7a4a', '#a8b878', 'ecailles', 15, 30, 'coulant', 'jour'],
    // Peu communs (28)
    ['truite_arc', 'Truite arc-en-ciel', 'peu_commun', 'poisson', '#8ab0a8', '#e86a8a', 'points', 30, 60, 'mixte', null],
    ['truite_fario', 'Truite fario', 'peu_commun', 'poisson', '#a8984a', '#d84a3a', 'points', 25, 55, 'vif', 'jour'],
    ['saumon', 'Saumon', 'peu_commun', 'poisson', '#a8b8c0', '#f0906a', 'degrade', 50, 90, 'vif', null],
    ['brochet', 'Brochet', 'peu_commun', 'long', '#6a8a4a', '#d8d890', 'points', 50, 110, 'vif', null],
    ['sandre', 'Sandre', 'peu_commun', 'long', '#9aa080', '#d8d8c0', 'rayures', 40, 80, 'mixte', 'nuit'],
    ['black_bass', 'Black-bass', 'peu_commun', 'poisson', '#6a8a3a', '#d8e0a8', 'rayures', 30, 55, 'mixte', null],
    ['carpe', 'Carpe commune', 'peu_commun', 'poisson', '#b8903a', '#f0d890', 'ecailles', 40, 90, 'calme', null],
    ['koi', 'Carpe koï', 'peu_commun', 'poisson', '#f8f0e8', '#f06a3a', 'points', 40, 80, 'calme', 'jour'],
    ['silure', 'Silure', 'peu_commun', 'long', '#4a4a42', '#9a9a88', 'uni', 80, 200, 'coulant', 'nuit'],
    ['lote', 'Lote de rivière', 'peu_commun', 'long', '#8a7a4a', '#c8b878', 'points', 30, 60, 'coulant', 'nuit'],
    ['esturgeon', 'Esturgeon', 'peu_commun', 'long', '#8a8a80', '#d8d8d0', 'ecailles', 90, 180, 'coulant', null],
    ['ombre', 'Ombre commun', 'peu_commun', 'poisson', '#9aa0a8', '#a86ac8', 'points', 30, 50, 'vif', null],
    ['coregone', 'Corégone', 'peu_commun', 'poisson', '#c8d0d8', '#f0f4f8', 'uni', 30, 55, 'calme', null],
    ['anguille_argent', 'Anguille argentée', 'peu_commun', 'anguille', '#8a98a0', '#e0e8f0', 'degrade', 50, 100, 'mixte', 'nuit'],
    ['globe', 'Poisson-globe', 'peu_commun', 'globe', '#e8d070', '#f8f0c0', 'points', 10, 25, 'flotteur', null],
    ['ange', 'Poisson-ange', 'peu_commun', 'ange', '#f0d040', '#3a6ac8', 'rayures', 12, 25, 'calme', 'jour'],
    ['clown', 'Poisson-clown', 'peu_commun', 'poisson', '#f08a2a', '#ffffff', 'rayures', 6, 11, 'vif', null],
    ['crabe_bleu', 'Crabe bleu', 'peu_commun', 'crabe', '#3a6ab8', '#e0e8f8', 'uni', 12, 20, 'coulant', null],
    ['homard', 'Homard d\'eau douce', 'peu_commun', 'crabe', '#2a4a8a', '#c84a3a', 'uni', 25, 45, 'coulant', null],
    ['meduse_rose', 'Méduse rose', 'peu_commun', 'meduse', '#f8a8d8', '#fff0f8', 'uni', 15, 35, 'flotteur', 'nuit'],
    ['calmar_luciole', 'Calmar luciole', 'peu_commun', 'calmar', '#5ad8ff', '#e8fcff', 'points', 10, 20, 'vif', 'nuit'],
    ['poulpe_tachete', 'Poulpe tacheté', 'peu_commun', 'poulpe', '#c8784a', '#f8d8b0', 'points', 30, 60, 'mixte', null],
    ['pastenague', 'Raie pastenague', 'peu_commun', 'raie', '#7a6a5a', '#e8d8c0', 'uni', 40, 90, 'coulant', null],
    ['hippocampe_dore', 'Hippocampe doré', 'peu_commun', 'hippocampe', '#f0c040', '#fff0b0', 'rayures', 8, 15, 'calme', null],
    ['tortue_ecaille', 'Tortue à écailles', 'peu_commun', 'tortue', '#4a5a6a', '#a8b8c8', 'points', 40, 80, 'coulant', null],
    ['axolotl', 'Axolotl', 'peu_commun', 'axolotl', '#f8b8c8', '#ff7a9a', 'uni', 15, 25, 'calme', null],
    ['etoile_pourpre', 'Étoile pourpre', 'peu_commun', 'etoile', '#a84ac8', '#e8a8f8', 'points', 12, 25, 'coulant', null],
    ['perroquet', 'Poisson-perroquet', 'peu_commun', 'poisson', '#4ac8a8', '#f8d040', 'degrade', 30, 60, 'mixte', 'jour'],
    // Rares (18)
    ['mole', 'Poisson-lune géant', 'rare', 'lune', '#a8b0b8', '#e0e4e8', 'uni', 100, 250, 'calme', null],
    ['requin_lacs', 'Requin des lacs', 'rare', 'requin', '#7a8a98', '#e8ecf0', 'uni', 120, 250, 'mixte', null],
    ['lanterne', 'Poisson-lanterne', 'rare', 'poisson', '#2a2a4a', '#ffe06a', 'points', 10, 20, 'vif', 'nuit'],
    ['espadon', 'Espadon', 'rare', 'long', '#3a5a8a', '#c8d8e8', 'degrade', 150, 300, 'vif', null],
    ['thon', 'Thon rouge', 'rare', 'poisson', '#2a3a6a', '#c8d0d8', 'degrade', 100, 200, 'vif', 'jour'],
    ['merou', 'Mérou', 'rare', 'poisson', '#7a6a4a', '#c8a878', 'points', 60, 150, 'coulant', null],
    ['barracuda', 'Barracuda', 'rare', 'long', '#8a98a8', '#e0e8f0', 'rayures', 60, 150, 'vif', null],
    ['manta', 'Raie manta', 'rare', 'raie', '#2a2a3a', '#f0f0f0', 'uni', 200, 500, 'flotteur', null],
    ['meduse_cristal', 'Méduse cristalline', 'rare', 'meduse', '#b8f8ff', '#ffffff', 'uni', 20, 50, 'flotteur', 'nuit'],
    ['poulpe_abysses', 'Poulpe des abysses', 'rare', 'poulpe', '#6a2a8a', '#e86ac8', 'points', 60, 120, 'mixte', 'nuit'],
    ['calmar_geant', 'Calmar géant', 'rare', 'calmar', '#c84a3a', '#f8b8a8', 'points', 150, 400, 'mixte', null],
    ['tortue_emeraude', 'Tortue d\'émeraude', 'rare', 'tortue', '#2ab86a', '#a8f8c8', 'ecailles', 50, 100, 'coulant', null],
    ['crabe_royal', 'Crabe royal', 'rare', 'crabe', '#c83a2a', '#f8d8c8', 'points', 30, 60, 'coulant', null],
    ['anguille_elec', 'Anguille électrique', 'rare', 'anguille', '#3a4a6a', '#ffe03a', 'points', 100, 200, 'vif', null],
    ['axolotl_dore', 'Axolotl doré', 'rare', 'axolotl', '#f8d060', '#fff0b0', 'points', 20, 30, 'calme', 'jour'],
    ['poisson_scie', 'Poisson-scie', 'rare', 'long', '#8a8070', '#d8d0c0', 'uni', 150, 400, 'mixte', null],
    ['hippocampe_glace', 'Hippocampe des glaces', 'rare', 'hippocampe', '#a8e8ff', '#ffffff', 'points', 12, 20, 'calme', null],
    ['etoile_filante', 'Étoile filante des mers', 'rare', 'etoile', '#f8e070', '#fffff0', 'points', 20, 35, 'flotteur', 'nuit'],
    // Épiques (10) — dont quelques clins d'œil aux boss
    ['carpe_pyrax', 'Carpe de Pyrax', 'epique', 'poisson', '#ff5a2a', '#ffd040', 'ecailles', 60, 120, 'vif', null],
    ['spectre_ether', 'Poisson spectral d\'Ether', 'epique', 'poisson', '#c8d4ff', '#ffffff', 'degrade', 30, 60, 'mixte', 'nuit'],
    ['chat_lilith', 'Chat-poisson de Lilith', 'epique', 'poisson', '#a8743f', '#2a1a10', 'points', 40, 80, 'vif', null],
    ['anguille_daedra', 'Anguille infernale de Daedra', 'epique', 'anguille', '#c4122f', '#ff8a2a', 'degrade', 150, 300, 'vif', null],
    ['meduse_givre', 'Méduse de Givrenoire', 'epique', 'meduse', '#7fd8ff', '#e8fcff', 'points', 40, 80, 'flotteur', null],
    ['poulpe_maexxna', 'Poulpe de Maexxna', 'epique', 'poulpe', '#1a1a24', '#c4122f', 'points', 80, 160, 'mixte', 'nuit'],
    ['marteau', 'Requin-marteau', 'epique', 'requin', '#6a7a8a', '#d8dde0', 'uni', 250, 450, 'mixte', null],
    ['coelacanthe', 'Cœlacanthe', 'epique', 'poisson', '#3a4a6a', '#e8e8f0', 'points', 120, 200, 'coulant', null],
    ['arc_en_ciel', 'Poisson arc-en-ciel', 'epique', 'poisson', '#ff6ad8', '#6af0ff', 'degrade', 20, 40, 'vif', 'jour'],
    ['nautile', 'Nautile ancien', 'epique', 'calmar', '#e8d8c0', '#a85a3a', 'rayures', 15, 30, 'coulant', null],
    // Légendaires (4)
    ['leviathan', 'Léviathan', 'legendaire', 'requin', '#2a6a7a', '#8af0e0', 'ecailles', 800, 1500, 'vif', null],
    ['kraken', 'Kraken', 'legendaire', 'poulpe', '#6a1a4a', '#ff7ac8', 'points', 600, 1200, 'mixte', 'nuit'],
    ['carpe_imperiale', 'Carpe d\'or impériale', 'legendaire', 'poisson', '#ffcc33', '#fff4b0', 'ecailles', 100, 180, 'vif', 'jour'],
    ['esprit_lac', 'Esprit du lac', 'legendaire', 'meduse', '#e8fff8', '#8affd8', 'degrade', 50, 100, 'flotteur', 'nuit'],
    // ----- Les 100 espèces des intempéries : elles ne mordent que par leur météo (20 par météo : 8 communes, 5 peu communes,
    // 4 rares, 2 épiques, 1 légendaire), à toute heure. Dernière colonne : la météo.

    // Météo : pluie (20)
    ['goutte_argent', 'Goutte d\'argent', 'commun', 'poisson', '#c8d8e8', '#ffffff', 'degrade', 6, 12, 'vif', null, 'pluie'],
    ['tetard_averse', 'Têtard des averses', 'commun', 'axolotl', '#4a5a4a', '#8a9a7a', 'uni', 3, 6, 'vif', null, 'pluie'],
    ['crapaud_flaque', 'Poisson-crapaud des flaques', 'commun', 'globe', '#7a8a5a', '#c8c890', 'points', 8, 15, 'calme', null, 'pluie'],
    ['crevette_bruine', 'Crevette de bruine', 'commun', 'crevette', '#a8c0d8', '#e8f0ff', 'uni', 3, 6, 'flotteur', null, 'pluie'],
    ['gardon_gris', 'Gardon gris-pluie', 'commun', 'poisson', '#8a98a8', '#c8d0d8', 'ecailles', 10, 24, 'calme', null, 'pluie'],
    ['meduse_goutte', 'Méduse-goutte', 'commun', 'meduse', '#b8d8ff', '#ffffff', 'uni', 6, 14, 'flotteur', null, 'pluie'],
    ['loche_ruisseau', 'Loche des ruisseaux', 'commun', 'long', '#6a7a8a', '#a8b8c8', 'points', 8, 14, 'coulant', null, 'pluie'],
    ['ecrevisse_pluie', 'Écrevisse de pluie', 'commun', 'crabe', '#4a6a9a', '#a8c0e8', 'uni', 8, 14, 'coulant', null, 'pluie'],
    ['truite_averse', 'Truite des averses', 'peu_commun', 'poisson', '#6a8aa8', '#d8e8f8', 'points', 25, 55, 'vif', null, 'pluie'],
    ['anguille_ruisselante', 'Anguille ruisselante', 'peu_commun', 'anguille', '#4a5a7a', '#a8c8e8', 'degrade', 40, 90, 'mixte', null, 'pluie'],
    ['raie_flaque', 'Raie des flaques', 'peu_commun', 'raie', '#6a7a8a', '#c8d8e8', 'points', 30, 60, 'coulant', null, 'pluie'],
    ['parapluie', 'Méduse-parapluie', 'peu_commun', 'meduse', '#e84a5a', '#ffe0e0', 'rayures', 15, 30, 'flotteur', null, 'pluie'],
    ['tortue_mousse', 'Tortue moussue', 'peu_commun', 'tortue', '#4a6a3a', '#8aaa6a', 'ecailles', 25, 50, 'coulant', null, 'pluie'],
    ['truite_arc_pluie', 'Truite arc-en-pluie', 'rare', 'poisson', '#8ab8d8', '#ff8ad8', 'degrade', 40, 80, 'vif', null, 'pluie'],
    ['poisson_nuage', 'Poisson-nuage', 'rare', 'globe', '#e8eef8', '#a8b8d0', 'uni', 30, 60, 'flotteur', null, 'pluie'],
    ['hippocampe_perle', 'Hippocampe perlé', 'rare', 'hippocampe', '#a8d8ff', '#ffffff', 'points', 10, 18, 'calme', null, 'pluie'],
    ['poulpe_averse', 'Poulpe des averses', 'rare', 'poulpe', '#5a6a9a', '#b8c8f8', 'points', 40, 90, 'mixte', null, 'pluie'],
    ['carpe_mousson', 'Carpe de la mousson', 'epique', 'poisson', '#3a6a8a', '#8ae8ff', 'ecailles', 80, 150, 'mixte', null, 'pluie'],
    ['serpent_pluie', 'Serpent de pluie', 'epique', 'anguille', '#2a4a7a', '#6ad8ff', 'degrade', 150, 280, 'vif', null, 'pluie'],
    ['roi_averses', 'Roi des Averses', 'legendaire', 'requin', '#3a5a8a', '#c8e8ff', 'ecailles', 500, 1000, 'mixte', null, 'pluie'],
    // Météo : brume (20)
    ['ablette_voilee', 'Ablette voilée', 'commun', 'poisson', '#d0d4dc', '#f0f2f6', 'uni', 8, 15, 'vif', null, 'brume'],
    ['poisson_fantome', 'Poisson-fantôme', 'commun', 'poisson', '#e8ecf4', '#b8c0d8', 'degrade', 10, 20, 'calme', null, 'brume'],
    ['meduse_vapeur', 'Méduse vaporeuse', 'commun', 'meduse', '#d8dce8', '#ffffff', 'uni', 8, 18, 'flotteur', null, 'brume'],
    ['crevette_ombre', 'Crevette d\'ombre', 'commun', 'crevette', '#5a5a6a', '#9a9aa8', 'uni', 3, 6, 'flotteur', null, 'brume'],
    ['lamproie_grise', 'Lamproie grisâtre', 'commun', 'anguille', '#7a7a82', '#b0b0b8', 'uni', 15, 30, 'coulant', null, 'brume'],
    ['goujon_brume', 'Goujon des brumes', 'commun', 'long', '#9a9aa0', '#d0d0d8', 'points', 8, 14, 'coulant', null, 'brume'],
    ['crabe_cendre', 'Crabe cendré', 'commun', 'crabe', '#6a6a70', '#a8a8b0', 'points', 6, 12, 'coulant', null, 'brume'],
    ['lune_pale', 'Poisson-lune pâle', 'commun', 'lune', '#c8c8d0', '#f0f0f4', 'uni', 8, 16, 'calme', null, 'brume'],
    ['sandre_spectral', 'Sandre spectral', 'peu_commun', 'long', '#a8b0c0', '#e0e8f8', 'rayures', 40, 80, 'mixte', null, 'brume'],
    ['raie_voile', 'Raie-voile', 'peu_commun', 'raie', '#b8c0d0', '#f0f4ff', 'degrade', 40, 80, 'flotteur', null, 'brume'],
    ['axolotl_brume', 'Axolotl des brumes', 'peu_commun', 'axolotl', '#d8d8e8', '#b0a8d8', 'uni', 15, 25, 'calme', null, 'brume'],
    ['calmar_fumee', 'Calmar de fumée', 'peu_commun', 'calmar', '#8a8a98', '#d8d8e8', 'points', 15, 35, 'vif', null, 'brume'],
    ['tortue_lanterne', 'Tortue-lanterne', 'peu_commun', 'tortue', '#5a5a6a', '#ffe08a', 'points', 30, 60, 'coulant', null, 'brume'],
    ['brochet_fantome', 'Brochet fantôme', 'rare', 'long', '#c8d0e0', '#ffffff', 'degrade', 60, 130, 'vif', null, 'brume'],
    ['hippocampe_voile', 'Hippocampe voilé', 'rare', 'hippocampe', '#c8c8e0', '#f8f8ff', 'rayures', 10, 20, 'calme', null, 'brume'],
    ['poulpe_murmure', 'Poulpe murmurant', 'rare', 'poulpe', '#8a80a8', '#d8d0f8', 'points', 50, 100, 'mixte', null, 'brume'],
    ['ange_brume', 'Ange des brumes', 'rare', 'ange', '#e0e4f0', '#a8b0d8', 'rayures', 15, 30, 'calme', null, 'brume'],
    ['banshee', 'Banshee des eaux', 'epique', 'meduse', '#e8f0ff', '#b8a8ff', 'degrade', 50, 100, 'flotteur', null, 'brume'],
    ['nautile_brume', 'Nautile des brumes', 'epique', 'calmar', '#c8c0b0', '#8a8aa8', 'rayures', 20, 40, 'coulant', null, 'brume'],
    ['leviathan_fantome', 'Léviathan fantôme', 'legendaire', 'requin', '#d8e0f0', '#8890b8', 'degrade', 700, 1400, 'vif', null, 'brume'],
    // Météo : tempete (20)
    ['ablette_eclair', 'Ablette-éclair', 'commun', 'poisson', '#e8e070', '#ffffff', 'rayures', 6, 12, 'vif', null, 'tempete'],
    ['gobie_tonnerre', 'Gobie du tonnerre', 'commun', 'poisson', '#5a5a7a', '#ffe03a', 'points', 6, 12, 'vif', null, 'tempete'],
    ['crabe_rafale', 'Crabe des rafales', 'commun', 'crabe', '#7a6a5a', '#c8b090', 'uni', 8, 15, 'coulant', null, 'tempete'],
    ['meduse_orage', 'Méduse d\'orage', 'commun', 'meduse', '#8a7ad8', '#ffe86a', 'uni', 10, 22, 'flotteur', null, 'tempete'],
    ['anchois_vent', 'Anchois des vents', 'commun', 'long', '#a8b0c0', '#e0e8f0', 'degrade', 8, 14, 'vif', null, 'tempete'],
    ['crevette_ecume', 'Crevette d\'écume', 'commun', 'crevette', '#e8e8f0', '#ffffff', 'uni', 3, 6, 'flotteur', null, 'tempete'],
    ['mulet_houle', 'Mulet de la houle', 'commun', 'poisson', '#6a7888', '#c8d0d8', 'rayures', 25, 50, 'mixte', null, 'tempete'],
    ['etoile_tempete', 'Étoile des tempêtes', 'commun', 'etoile', '#5a6a8a', '#ffd040', 'points', 8, 16, 'coulant', null, 'tempete'],
    ['barracuda_foudre', 'Barracuda foudroyant', 'peu_commun', 'long', '#4a5a7a', '#ffe03a', 'rayures', 50, 110, 'vif', null, 'tempete'],
    ['raie_tonnerre', 'Raie-tonnerre', 'peu_commun', 'raie', '#3a3a5a', '#8ad8ff', 'points', 50, 100, 'mixte', null, 'tempete'],
    ['calmar_ouragan', 'Calmar ouragan', 'peu_commun', 'calmar', '#6a5a9a', '#e8d8ff', 'points', 20, 45, 'vif', null, 'tempete'],
    ['globe_orage', 'Globe d\'orage', 'peu_commun', 'globe', '#4a4a6a', '#ffe86a', 'points', 15, 30, 'flotteur', null, 'tempete'],
    ['tortue_recif', 'Tortue des récifs', 'peu_commun', 'tortue', '#4a4a50', '#8a8a90', 'ecailles', 40, 80, 'coulant', null, 'tempete'],
    ['espadon_tempete', 'Espadon des tempêtes', 'rare', 'long', '#2a3a5a', '#8ae8ff', 'degrade', 180, 320, 'vif', null, 'tempete'],
    ['anguille_foudre', 'Anguille-foudre', 'rare', 'anguille', '#2a2a4a', '#fff06a', 'points', 120, 220, 'vif', null, 'tempete'],
    ['requin_houle', 'Requin de la houle', 'rare', 'requin', '#4a5a6a', '#c8d0d8', 'uni', 150, 280, 'mixte', null, 'tempete'],
    ['poulpe_tourbillon', 'Poulpe tourbillon', 'rare', 'poulpe', '#3a4a7a', '#8ab8ff', 'rayures', 60, 130, 'mixte', null, 'tempete'],
    ['dragon_mers', 'Dragon des mers', 'epique', 'anguille', '#1a3a5a', '#3affc8', 'ecailles', 300, 600, 'vif', null, 'tempete'],
    ['kraken_orage', 'Kraken d\'orage', 'epique', 'poulpe', '#2a2a5a', '#c8a8ff', 'points', 300, 700, 'mixte', null, 'tempete'],
    ['thalassa', 'Thalassa, l\'Œil du cyclone', 'legendaire', 'raie', '#1a2a4a', '#6ae8ff', 'degrade', 800, 1600, 'mixte', null, 'tempete'],
    // Météo : neige (20)
    ['poisson_flocon', 'Poisson-flocon', 'commun', 'poisson', '#e8f4ff', '#a8d0f0', 'points', 5, 10, 'calme', null, 'neige'],
    ['omble_givre', 'Omble givré', 'commun', 'poisson', '#a8c0d0', '#f0a8a8', 'points', 15, 35, 'mixte', null, 'neige'],
    ['crevette_glace', 'Crevette de glace', 'commun', 'crevette', '#d8f0ff', '#ffffff', 'uni', 3, 6, 'flotteur', null, 'neige'],
    ['meduse_flocon', 'Méduse-flocon', 'commun', 'meduse', '#e8f8ff', '#b8e0ff', 'points', 6, 14, 'flotteur', null, 'neige'],
    ['crabe_neige', 'Crabe des neiges', 'commun', 'crabe', '#e8d8d0', '#c88a7a', 'uni', 10, 20, 'coulant', null, 'neige'],
    ['lotte_glace', 'Lotte des glaces', 'commun', 'long', '#8a98a8', '#e0e8f0', 'points', 20, 40, 'coulant', null, 'neige'],
    ['etoile_givre', 'Étoile de givre', 'commun', 'etoile', '#c8e8ff', '#ffffff', 'points', 6, 12, 'coulant', null, 'neige'],
    ['ablette_neige', 'Ablette des neiges', 'commun', 'poisson', '#f0f4f8', '#c8d8e8', 'uni', 6, 12, 'vif', null, 'neige'],
    ['truite_glacier', 'Truite des glaciers', 'peu_commun', 'poisson', '#8ab0c8', '#e8f4ff', 'points', 30, 60, 'vif', null, 'neige'],
    ['poisson_beluga', 'Poisson-béluga', 'peu_commun', 'lune', '#e8eef4', '#c8d8e8', 'uni', 40, 80, 'calme', null, 'neige'],
    ['raie_givre', 'Raie givrée', 'peu_commun', 'raie', '#a8c8e0', '#ffffff', 'points', 40, 80, 'coulant', null, 'neige'],
    ['calmar_banquise', 'Calmar de la banquise', 'peu_commun', 'calmar', '#d8e8f8', '#8ab8e8', 'uni', 20, 40, 'mixte', null, 'neige'],
    ['axolotl_neige', 'Axolotl des neiges', 'peu_commun', 'axolotl', '#ffffff', '#a8d8ff', 'uni', 15, 25, 'calme', null, 'neige'],
    ['poisson_narval', 'Poisson-narval', 'rare', 'long', '#c8d4e0', '#f8f8ff', 'points', 150, 300, 'mixte', null, 'neige'],
    ['hippocampe_cristal', 'Hippocampe de cristal', 'rare', 'hippocampe', '#d8f8ff', '#ffffff', 'degrade', 12, 22, 'calme', null, 'neige'],
    ['tortue_banquise', 'Tortue de la banquise', 'rare', 'tortue', '#8aa8c0', '#e8f4ff', 'ecailles', 50, 100, 'coulant', null, 'neige'],
    ['poulpe_givre', 'Poulpe givré', 'rare', 'poulpe', '#a8c8f0', '#ffffff', 'points', 50, 100, 'mixte', null, 'neige'],
    ['brochet_yeti', 'Brochet du Yéti', 'epique', 'long', '#e8f0f8', '#8aa8c8', 'ecailles', 120, 220, 'vif', null, 'neige'],
    ['reine_glaces', 'Reine des glaces', 'epique', 'ange', '#c8f0ff', '#ffffff', 'degrade', 30, 60, 'calme', null, 'neige'],
    ['serpent_hiver', 'Serpent de l\'Hiver éternel', 'legendaire', 'anguille', '#c8e8ff', '#ffffff', 'ecailles', 1000, 2000, 'mixte', null, 'neige'],
    // Météo : aurore (20)
    ['poisson_lueur', 'Poisson-lueur', 'commun', 'poisson', '#6affc8', '#c8a8ff', 'degrade', 6, 12, 'vif', null, 'aurore'],
    ['meduse_boreale', 'Méduse boréale', 'commun', 'meduse', '#8affd8', '#d8a8ff', 'degrade', 8, 18, 'flotteur', null, 'aurore'],
    ['crevette_prisme', 'Crevette prisme', 'commun', 'crevette', '#ff8ad8', '#8affff', 'degrade', 3, 6, 'flotteur', null, 'aurore'],
    ['gobie_etoile', 'Gobie étoilé', 'commun', 'poisson', '#2a2a5a', '#ffffff', 'points', 5, 10, 'calme', null, 'aurore'],
    ['etoile_polaire', 'Étoile polaire', 'commun', 'etoile', '#ffe8a8', '#ffffff', 'points', 6, 12, 'coulant', null, 'aurore'],
    ['ablette_irisee', 'Ablette irisée', 'commun', 'poisson', '#a8f0e8', '#e8a8ff', 'degrade', 7, 13, 'vif', null, 'aurore'],
    ['crabe_luciole', 'Crabe-luciole', 'commun', 'crabe', '#3a3a6a', '#aaff6a', 'points', 6, 12, 'coulant', null, 'aurore'],
    ['lune_boreale', 'Lune boréale', 'commun', 'lune', '#6ad8c8', '#c8a8ff', 'degrade', 10, 20, 'calme', null, 'aurore'],
    ['calmar_aurore', 'Calmar aurore', 'peu_commun', 'calmar', '#8affd8', '#ff8ae8', 'degrade', 15, 35, 'vif', null, 'aurore'],
    ['raie_celeste', 'Raie céleste', 'peu_commun', 'raie', '#3a3a8a', '#8affd8', 'points', 40, 90, 'flotteur', null, 'aurore'],
    ['axolotl_cosmique', 'Axolotl cosmique', 'peu_commun', 'axolotl', '#4a2a8a', '#8affff', 'points', 15, 25, 'calme', null, 'aurore'],
    ['ange_prisme', 'Ange prismatique', 'peu_commun', 'ange', '#ff8ad8', '#8affd8', 'rayures', 12, 25, 'calme', null, 'aurore'],
    ['anguille_lactee', 'Anguille lactée', 'peu_commun', 'anguille', '#1a1a4a', '#ffffff', 'points', 40, 90, 'mixte', null, 'aurore'],
    ['carpe_cosmique', 'Carpe cosmique', 'rare', 'poisson', '#2a1a5a', '#c8a8ff', 'points', 50, 100, 'calme', null, 'aurore'],
    ['poulpe_nebuleuse', 'Poulpe nébuleuse', 'rare', 'poulpe', '#6a2a9a', '#ff8ae8', 'degrade', 50, 110, 'mixte', null, 'aurore'],
    ['hippocampe_astral', 'Hippocampe astral', 'rare', 'hippocampe', '#8affd8', '#ffffff', 'points', 10, 20, 'calme', null, 'aurore'],
    ['requin_boreal', 'Requin boréal', 'rare', 'requin', '#2a4a6a', '#8affd8', 'degrade', 150, 280, 'vif', null, 'aurore'],
    ['phenix_eaux', 'Phénix des eaux', 'epique', 'poisson', '#ff6a3a', '#ffe86a', 'degrade', 60, 120, 'vif', null, 'aurore'],
    ['baleine_etoiles', 'Baleine des étoiles', 'epique', 'lune', '#1a1a4a', '#8affff', 'points', 300, 600, 'calme', null, 'aurore'],
    ['gardien_aurore', 'Gardien de l\'Aurore', 'legendaire', 'meduse', '#8affd8', '#ff8ae8', 'degrade', 100, 200, 'flotteur', null, 'aurore'],
  ];
  const FISH = {};
  for (const [id, name, rarity, shape, color, accent, pattern, min, max, move, when, weather] of FISH_TABLE) FISH[id] = { id, name, rarity, shape, color, accent, pattern, min, max, move, when, weather: weather || null };
  const FISH_IDS = Object.keys(FISH);
  const FISH_BASE_IDS = FISH_IDS.filter((id) => !FISH[id].weather); // les 100 espèces de toujours
  // Moment de la journée pour la pêche (heure de Paris, mêmes horaires que le ciel du jeu) : 'jour' ou 'nuit'.
  function fishTime(ts) {
    const p = parisParts(ts);
    const h = p.h + p.min / 60;
    return h < 6 || h >= 20.5 ? 'nuit' : 'jour';
  }
  // Espèces qui peuvent mordre à ce moment-là, rangées par rareté : les espèces de toujours (selon le jour ou la nuit),
  // ou, avec `weather`, seulement celles de cette météo.
  function fishPool(time, weather = null) {
    const pool = {};
    for (const f of Object.values(FISH)) {
      const ok = weather ? f.weather === weather : !f.weather && (!f.when || f.when === time);
      if (ok) (pool[f.rarity] = pool[f.rarity] || []).push(f.id);
    }
    return pool;
  }

  // ---------- Météo de la pêche ----------
  // Créneaux de 2 h (heure de Paris) ; chacun a sa météo, la même pour tous et connue d'avance (planning) : temps normal
  // 3 fois sur 4, sinon une météo spéciale au hasard. Pendant une météo spéciale, la moitié des prises (`share`) sont tirées
  // parmi ses 20 espèces.
  const FISH_WEATHER = {
    slot: 2, // heures par créneau
    normal: 0.75,
    share: 0.5,
    kinds: {
      normal: { label: 'Temps calme', icon: '⛅', desc: 'Les espèces de toujours' },
      pluie: { label: 'Pluie', icon: '🌧️', desc: 'Averse sur le lac : 20 espèces des averses' },
      brume: { label: 'Brume', icon: '🌫️', desc: 'Un brouillard épais : 20 espèces fantomatiques' },
      tempete: { label: 'Tempête', icon: '⛈️', desc: 'Vent, éclairs et houle : 20 espèces des tempêtes' },
      neige: { label: 'Neige', icon: '❄️', desc: 'Il neige sur le lac : 20 espèces des glaces' },
      aurore: { label: 'Aurore boréale', icon: '🌌', desc: 'Le ciel s\'illumine : 20 espèces célestes' },
    },
  };
  const FISH_WEATHER_SPECIAL = ['pluie', 'brume', 'tempete', 'neige', 'aurore'];
  // Tirage déterministe d'un créneau (« AAAA-M-J#créneau ») : deux nombres dans [0, 1)
  function weatherHash(key, salt) {
    let h = 2166136261 ^ salt;
    for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function weatherOfSlot(y, m, d, k) {
    const key = `${y}-${m}-${d}#${k}`;
    if (weatherHash(key, 7) < FISH_WEATHER.normal) return 'normal';
    return FISH_WEATHER_SPECIAL[Math.floor(weatherHash(key, 31) * FISH_WEATHER_SPECIAL.length)];
  }
  // Météo à un instant donné.
  function fishWeather(ts) {
    const p = parisParts(ts);
    return weatherOfSlot(p.y, p.m, p.d, Math.floor(p.h / FISH_WEATHER.slot));
  }
  // Planning : les créneaux d'aujourd'hui et de demain (heure de Paris), avec leur début, leur fin et leur météo.
  function fishWeatherPlan(ts, days = 2) {
    const out = [];
    const p0 = parisParts(ts);
    let base = parisToTs(p0.y, p0.m, p0.d, 12, 0);
    for (let day = 0; day < days; day++) {
      const p = parisParts(base);
      for (let k = 0; k < 24 / FISH_WEATHER.slot; k++) {
        const start = parisToTs(p.y, p.m, p.d, k * FISH_WEATHER.slot, 0);
        const end = k + 1 < 24 / FISH_WEATHER.slot ? parisToTs(p.y, p.m, p.d, (k + 1) * FISH_WEATHER.slot, 0) : parisToTs(p.y, p.m, p.d, 23, 59) + 60000;
        out.push({ day: `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, h: k * FISH_WEATHER.slot, start, end, weather: weatherOfSlot(p.y, p.m, p.d, k) });
      }
      base += 24 * 3600e3;
    }
    return out;
  }

  // ---------- Appâts (boutique du ponton) ----------
  // À usage unique : l'appât choisi est consommé à chaque lancer (s'il en reste). Effets : `rarity` (points ajoutés au poids
  // d'une rareté, sur 100), `shapes` (espèces de ces formes ×2,5 dans leur rareté), `weather` (part des espèces de la météo
  // en plus), `treasure` (chance de trésor en plus), `zone` (zone verte ×), `speed` (nage du poisson ×), `wait` (attente).
  const FISH_BAITS = {
    ver: { label: 'Ver de terre', icon: '🪱', price: 25, desc: 'Poissons peu communs plus fréquents (+8 points)', rarity: { peu_commun: 8 } },
    asticot: { label: 'Asticot doré', icon: '🐛', price: 60, desc: 'Poissons rares plus fréquents (+5 points)', rarity: { rare: 5 } },
    calmar: { label: 'Lamelle de calmar', icon: '🦑', price: 120, desc: 'Poissons épiques plus fréquents (+3 points)', rarity: { epique: 3 } },
    larme: { label: 'Larme de sirène', icon: '💧', price: 200, desc: 'Poissons légendaires plus fréquents (+2 points)', rarity: { legendaire: 2 } },
    crustaces: { label: 'Pâté de crustacés', icon: '🦀', price: 40, desc: 'Crabes, écrevisses et crevettes plus fréquents', shapes: ['crabe', 'crevette'] },
    lumineux: { label: 'Appât lumineux', icon: '✨', price: 40, desc: 'Méduses, calmars et poulpes plus fréquents', shapes: ['meduse', 'calmar', 'poulpe'] },
    fond: { label: 'Boulette de fond', icon: '🪨', price: 40, desc: 'Raies, soles, tortues, étoiles et poissons-globes plus fréquents', shapes: ['raie', 'plat', 'tortue', 'etoile', 'globe'] },
    exotique: { label: 'Appât exotique', icon: '🌺', price: 40, desc: 'Hippocampes, axolotls et anguilles plus fréquents', shapes: ['hippocampe', 'axolotl', 'anguille'] },
    intemperies: { label: 'Appât des intempéries', icon: '🌩️', price: 60, desc: 'Par météo spéciale : 75 % des prises parmi ses espèces (au lieu de 50 %)', weather: 0.25 },
    aimant: { label: 'Aimant à trésors', icon: '🧲', price: 150, desc: 'Trésors plus fréquents (+2 points)', treasure: 0.02 },
    collant: { label: 'Appât collant', icon: '🍯', price: 50, desc: 'Zone verte 15 % plus grande pendant la remontée', zone: 1.15 },
    apaisant: { label: 'Appât apaisant', icon: '🌿', price: 50, desc: 'Le poisson nage 12 % moins vite pendant la remontée', speed: 0.88 },
    parfume: { label: 'Appât parfumé', icon: '🌸', price: 20, desc: 'Ça mord plus vite (2 à 8 s au lieu de 3 à 15 s)', wait: [2, 8] },
  };
  const FISH_BAIT_PACKS = [1, 5, 10];

  // ---------- Barque (boutique du ponton) ----------
  // Pièces de la barque, achetées une fois en golds puis choisies librement ; la première option de chaque pièce est offerte.
  const BOAT_PARTS = {
    coque: { label: 'Coque', icon: '🛶', options: {
      bois: { label: 'Bois naturel', price: 0, hull: ['#a8703e', '#6a4020'], rim: '#c8905a', line: '#4a2a10' },
      rouge: { label: 'Peinture rouge', price: 2000, hull: ['#d84a3a', '#8a2018'], rim: '#f0e0c8', line: '#5a1008' },
      nuit: { label: 'Bleu nuit', price: 2000, hull: ['#3a4a8a', '#1a2050'], rim: '#e8c860', line: '#101438' },
      menthe: { label: 'Vert menthe', price: 2000, hull: ['#6ad0a8', '#2a8a68'], rim: '#ffffff', line: '#1a5a40' },
      pirate: { label: 'Coque pirate', price: 6000, hull: ['#3a3038', '#18141a'], rim: '#c8a050', line: '#000000', skull: true },
      glace: { label: 'Coque de glace', price: 8000, hull: ['#c8f0ff', '#6ab0e0'], rim: '#ffffff', line: '#3a7ab0', shine: true },
      dragon: { label: 'Écailles de dragon', price: 12000, hull: ['#c83a2a', '#5a1010'], rim: '#ffcc44', line: '#3a0808', scales: true },
      or: { label: 'Coque en or', price: 20000, hull: ['#ffe070', '#c89020'], rim: '#fff4c0', line: '#7a5008', shine: true },
    } },
    lanterne: { label: 'Lanterne', icon: '🏮', options: {
      classique: { label: 'Lanterne classique', price: 0, glow: '255,210,120', glass: '#ffe9a8' },
      lampion: { label: 'Lampion de papier', price: 2500, glow: '255,90,70', glass: '#ff6a5a', paper: true },
      citrouille: { label: 'Citrouille', price: 3000, glow: '255,150,40', glass: '#ff9a2a', pumpkin: true },
      cristal: { label: 'Lanterne de cristal', price: 5000, glow: '120,220,255', glass: '#9ae8ff' },
      follet: { label: 'Feu follet', price: 8000, glow: '120,255,160', glass: '#8affb0', wisp: true },
    } },
    ancre: { label: 'Ancre', icon: '⚓', options: {
      aucune: { label: 'Pas d\'ancre', price: 0 },
      fer: { label: 'Ancre de fer', price: 1500, color: '#5a5a66' },
      cuivre: { label: 'Ancre de cuivre', price: 3000, color: '#c87a3a' },
      doree: { label: 'Ancre dorée', price: 6000, color: '#ffcc44' },
    } },
    fanion: { label: 'Fanion', icon: '🚩', options: {
      aucun: { label: 'Pas de fanion', price: 0 },
      zer0loot: { label: 'Fanion Zer0Loot', price: 1500, colors: ['#b83cff', '#29e7ff'], text: 'Z' },
      rouge: { label: 'Fanion rouge', price: 1500, colors: ['#e33', '#ff8a7a'] },
      bleu: { label: 'Fanion bleu', price: 1500, colors: ['#2a6ae8', '#8ab8ff'] },
      pirate: { label: 'Pavillon pirate', price: 3000, colors: ['#18141a', '#ffffff'], skull: true },
      arcenciel: { label: 'Fanion arc-en-ciel', price: 4000, rainbow: true },
    } },
    proue: { label: 'Figure de proue', icon: '🦆', options: {
      aucune: { label: 'Pas de figure', price: 0 },
      canard: { label: 'Canard en plastique', price: 2500 },
      licorne: { label: 'Tête de licorne', price: 5000 },
      dragon: { label: 'Tête de dragon', price: 8000 },
      sirene: { label: 'Sirène dorée', price: 10000 },
    } },
  };
  const BOAT_DEFAULT = Object.fromEntries(Object.entries(BOAT_PARTS).map(([k, P]) => [k, Object.keys(P.options)[0]]));
  // Espèce du concours du jour (« AAAA-MM-JJ ») : la même pour tous, tirée d'après la date parmi les espèces communes et
  // peu communes qui mordent à toute heure.
  function fishContestSpecies(day) {
    const list = Object.values(FISH).filter((f) => !f.when && !f.weather && FISHING.contest.rarities.includes(f.rarity)).map((f) => f.id);
    let h = 2166136261;
    for (const ch of String(day)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    return list[h % list.length];
  }
  // Paramètres du mini-jeu pour une prise (rareté du poisson ou trésor).
  function fishDifficulty(target) {
    if (target && target.kind === 'treasure') return { ...FISHING.treasure };
    const f = FISH[target && target.id];
    return f ? { ...FISHING.rarities[f.rarity], move: f.move } : null;
  }
  // Temps minimal d'une remontée (jauge de départ → pleine, poisson toujours dans la zone).
  function fishMinReel(diff) {
    return diff.fill * (1 - FISHING.reelStart);
  }
  // Tirages à graine (mulberry32) : la nage du poisson est la même dans le navigateur et quand le serveur rejoue.
  function fishRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Remontée : état de départ (paramètres renvoyés au ferrage, dont la graine `seed`).
  function fishReelNew(p) {
    return { ...p, pos: 0, vel: 0, fy: 0.25, ft: 0.4, progress: p.start, dartT: 0, step: 0, inside: false, done: false, won: false, rng: fishRng(p.seed) };
  }
  // Un pas fixe (FISHING.reelDt) : zone verte poussée vers le haut quand on tient le clic, gravité sinon (rebond amorti
  // en bas) ; nage du poisson (FISHING.swim : changements de cap, départs soudains) ; la jauge monte dans la zone, descend
  // dehors. Partagé par le navigateur (affichage) et le serveur (rejeu des appuis : c'est lui qui décide de la prise).
  function fishReelStep(R, holding) {
    if (R.done) return R;
    const dt = FISHING.reelDt;
    R.step += 1;
    R.vel += (holding ? 3.1 : -2.5) * dt;
    R.vel = Math.max(-1.6, Math.min(1.6, R.vel));
    R.pos += R.vel * dt;
    const top = 1 - R.zone;
    if (R.pos < 0) { R.pos = 0; R.vel = -R.vel * 0.35; if (Math.abs(R.vel) < 0.05) R.vel = 0; }
    if (R.pos > top) { R.pos = top; R.vel = Math.min(0, R.vel) * 0.2; }
    const M = FISHING.swim[R.move] || FISHING.swim.mixte;
    if (R.rng() < dt * R.changes * M.c) {
      const target = M.rel ? R.fy + (R.rng() - 0.5) * M.rel : M.lo + R.rng() * (M.hi - M.lo);
      if (R.rng() < M.dart) R.dartT = 0.35;
      R.ft = Math.max(0.02, Math.min(0.98, target));
    }
    const v = R.dartT > 0 ? R.dart : R.vmax * M.v;
    R.dartT = Math.max(0, R.dartT - dt);
    const d = R.ft - R.fy;
    R.fy += Math.sign(d) * Math.min(Math.abs(d), v * dt);
    R.fy = Math.max(0.02, Math.min(0.98, R.fy));
    R.inside = R.fy >= R.pos && R.fy <= R.pos + R.zone;
    R.progress += ((R.inside ? 1 : -R.drain) * dt) / R.fill;
    if (R.progress >= 1) { R.progress = 1; R.done = true; R.won = true; } else if (R.progress <= 0) { R.progress = 0; R.done = true; }
    return R;
  }
  // Rejoue une remontée : `toggles` = numéros des pas où le joueur appuie puis relâche (alternés, en commençant
  // relâché). Au-delà du dernier, l'état reste le même jusqu'à la fin (prise ou fuite) ou la limite de temps.
  function fishReelReplay(p, toggles, maxSteps = Math.round(FISHING.maxReel / FISHING.reelDt)) {
    const R = fishReelNew(p);
    let holding = false;
    let k = 0;
    while (!R.done && R.step < maxSteps) {
      while (k < toggles.length && toggles[k] <= R.step) { holding = !holding; k += 1; }
      fishReelStep(R, holding);
    }
    return R;
  }

  // ---------- Tchat ----------
  // Messages de 200 caractères au plus ; les 120 derniers sont gardés (et sauvegardés) ; anti-spam : 1 message par seconde,
  // 5 par tranche de 10 s ; 8 émotes au plus par message. L'incrustation de l'arène garde un message 40 s.
  const CHAT = { maxLen: 200, history: 120, cooldown: 1, burst: 5, burstWindow: 10, maxEmotes: 8, overlayLife: 40, rollMax: 1000 };
  // Salons du tchat : chacun garde ses 120 derniers messages. Les annonces du jeu vont dans « Général » (le seul salon de
  // l'incrustation de l'arène) ; les actions des pêcheurs (prises, trésors, poissons ratés…) dans « Pêche ».
  const CHAT_ROOMS = {
    general: { label: 'Général', icon: '🍺', desc: 'Tout le monde, et les annonces du jeu' },
    peche: { label: 'Pêche', icon: '🎣', desc: 'Entre pêcheurs, et les prises du lac en direct' },
    strat: { label: 'Strat & builds', icon: '⚔️', desc: 'Classes, arbres, équipement, tactiques' },
    commerce: { label: 'Commerce', icon: '💰', desc: 'Achats, ventes et échanges au marché' },
  };
  const CHAT_ROOM_IDS = Object.keys(CHAT_ROOMS);
  // Émotes du tchat (« :id: » dans le message) : les boss en petit format (dessin du familier) avec une humeur, et
  // quelques objets du jeu. Dessinées par public/js/emotes.js.
  const CHAT_EMOTES = {
    pyrax: { label: 'Pyrax en colère', boss: 'dragon', mood: 'rage' },
    ether: { label: 'Ether timide', boss: 'ether', mood: 'shy' },
    snif: { label: 'Ether en larmes', boss: 'ether', mood: 'cry' },
    daedra: { label: 'Daedra coquine', boss: 'daedra', mood: 'flirt' },
    lilith: { label: 'Lilith malicieuse', boss: 'lilith', mood: 'smug' },
    grokk: { label: 'Grokk mort de rire', boss: 'troll', mood: 'lol' },
    malvorath: { label: 'Malvorath mystérieux', boss: 'sorcier', mood: 'magic' },
    grignotor: { label: 'Grignotor gourmand', boss: 'mimic', mood: 'money' },
    givrenoire: { label: 'Givrenoire gelée', boss: 'liche', mood: 'cold' },
    maexxna: { label: 'Maexxna terrifiée', boss: 'maexxna', mood: 'scared' },
    dodo: { label: 'Grokk qui dort', boss: 'troll', mood: 'sleep' },
    coffre: { label: 'Coffre de loot', item: 'chest' },
    loot: { label: 'Pluie de golds', item: 'gold' },
    gg: { label: 'GG', item: 'gg' },
    rip: { label: 'RIP', item: 'rip' },
    poisson: { label: 'Prise du jour', item: 'fish' },
    coeur: { label: 'Cœur', item: 'heart' },
    potion: { label: 'Potion', item: 'potion' },
    // ----- Émotes de la boutique (achetées une fois en golds : `price`) -----
    grokk_love: { label: 'Grokk amoureux', boss: 'troll', mood: 'love', price: 2000 },
    pyrax_cool: { label: 'Pyrax trop cool', boss: 'dragon', mood: 'cool', price: 3000 },
    lilith_love: { label: 'Lilith câline', boss: 'lilith', mood: 'love', price: 2500 },
    ether_bou: { label: 'Ether fait BOU !', boss: 'ether', mood: 'boo', price: 2000 },
    daedra_rage: { label: 'Daedra furieuse', boss: 'daedra', mood: 'rage', price: 3000 },
    givrenoire_fete: { label: 'Givrenoire en fête', boss: 'liche', mood: 'party', price: 2500 },
    malvorath_wow: { label: 'Malvorath ébahi', boss: 'sorcier', mood: 'wow', price: 2000 },
    maexxna_love: { label: 'Maexxna énamourée', boss: 'maexxna', mood: 'love', price: 2000 },
    grignotor_roi: { label: 'Grignotor, roi du loot', boss: 'mimic', mood: 'crown', price: 5000 },
    gobelin_lol: { label: 'Gobelin hilare', monster: 'gobelin', mood: 'lol', price: 1000 },
    slime_love: { label: 'Slime fondant d\'amour', monster: 'slime', mood: 'love', price: 1000 },
    rat_peur: { label: 'Rat terrifié', monster: 'rat', mood: 'scared', price: 800 },
    squelette_snif: { label: 'Squelette en larmes', monster: 'squelette', mood: 'cry', price: 1200 },
    dragonnet_timide: { label: 'Dragonnet timide', monster: 'dragonnet', mood: 'shy', price: 1500 },
    chauve_souris_cool: { label: 'Chauve-souris trop cool', monster: 'chauve_souris', mood: 'cool', price: 1500 },
    demon_rage: { label: 'Démon enragé', monster: 'demon', mood: 'rage', price: 1500 },
    follet_magie: { label: 'Feu follet magique', monster: 'feu_follet', mood: 'magic', price: 1200 },
    riche: { label: 'Je suis riche !', item: 'riche', price: 25000 },
    jackpot: { label: 'Jackpot 777', item: 'jackpot', price: 10000 },
    couronne: { label: 'Couronne royale', item: 'couronne', price: 8000 },
    gg_or: { label: 'GG en or', item: 'gg_or', price: 5000 },
    popcorn: { label: 'Popcorn', item: 'popcorn', price: 1500 },
    sel: { label: 'C\'est salé !', item: 'sel', price: 1500 },
    // ----- Émotes d'exploit (gratuites une fois l'exploit réussi : `unlock`) -----
    pyrax_ko: { label: 'Pyrax K.O.', boss: 'dragon', mood: 'ko', unlock: { metric: 'dragonWins', goal: 1, desc: 'Vaincre le Dragon' } },
    zen: { label: 'Imperturbable', boss: 'ether', mood: 'zen', unlock: { metric: 'fishStreak', goal: 100, desc: 'Pêcher 100 poissons d\'affilée' } },
    champion: { label: 'Champion !', item: 'trophee', unlock: { metric: 'tourneyWins', goal: 1, desc: 'Gagner un tournoi' } },
    poisson_or: { label: 'Prise légendaire', item: 'poisson_or', unlock: { metric: 'fishLegend', goal: 1, desc: 'Pêcher un poisson légendaire' } },
    roi_etang: { label: 'Roi de l\'étang', item: 'roi_etang', unlock: { metric: 'fishContest', goal: 1, desc: 'Gagner un concours de pêche du jour' } },
    increvable: { label: 'Increvable', item: 'crane', unlock: { metric: 'svBestWave', goal: 30, desc: 'Atteindre la vague 30 au Survivor' } },
    veteran: { label: 'Vétéran', item: 'medaille', unlock: { metric: 'battles', goal: 100, desc: 'Jouer 100 batailles' } },
  };
  // Une émote est-elle verrouillée pour ce personnage ? (à acheter et pas achetée, ou exploit pas encore réussi)
  function emoteLocked(character, id) {
    const E = CHAT_EMOTES[id];
    if (!E) return true;
    if (E.price) return !((character && character.emotes) || []).includes(id);
    if (E.unlock) return achievementValue(character || {}, E.unlock.metric) < E.unlock.goal;
    return false;
  }

  // ---------- Charte du joueur ----------
  // À accepter (version en cours) avant d'entrer dans un mode de jeu : file du stream (site ou !join), Solo, Entraînement,
  // Survivor, Pêche, Casino. Changer le texte de façon importante = augmenter `version` (tout le monde la revalide).
  const CHARTER = {
    version: 1,
    title: 'Charte du joueur Zer0Loot',
    intro: 'Zer0Loot est un jeu communautaire : on y joue ensemble, débutants comme vétérans. Pour que tout le monde s\'amuse, chaque joueur s\'engage à respecter cette charte. Elle doit être acceptée pour entrer dans un mode de jeu.',
    rules: [
      { icon: '🤝', title: 'Respect entre joueurs', text: 'Sois courtois avec tout le monde, dans le tchat du site comme dans celui du stream. Pas d\'insulte, de moquerie, de harcèlement, de propos haineux ou discriminatoires.' },
      { icon: '⏱️', title: 'Pas d\'entrée calculée à la dernière seconde', key: true, text: 'Ne guette pas une file pour la rejoindre au dernier moment, une fois sûr qu\'aucun joueur plus fort que toi n\'est inscrit, dans le seul but d\'écraser des joueurs plus faibles. Inscris-toi honnêtement, comme tout le monde, sans calculer qui est déjà là. Ce comportement gâche le jeu des autres et sera sanctionné.' },
      { icon: '🎮', title: 'Respecter l\'expérience des autres', key: true, text: 'Les modes sont faits pour s\'amuser ensemble. Ne choisis pas tes parties pour « farmer » les petits niveaux, ne sabote pas une partie coopérative, ne bloque pas un vote et ne gâche pas volontairement la partie de quelqu\'un. Un joueur bien équipé est un modèle : fais-en profiter les autres, pas l\'inverse.' },
      { icon: '🚫', title: 'Pas de triche', text: 'Pas de logiciel tiers, de script, de robot ou d\'automatisation, pas de bug exploité volontairement (signale-le au streamer), pas de multi-comptes pour s\'avantager, se faire des cadeaux ou fausser les classements et les paris.' },
      { icon: '🛒', title: 'Échanges honnêtes', text: 'Au marché et dans les échanges, pas d\'arnaque ni de transfert d\'objets ou de golds entre ses propres comptes.' },
      { icon: '💬', title: 'Tchat et contenus', text: 'Pas de spam, de publicité ni de contenu choquant (messages, pseudos, visages dessinés). Utilise le bon salon du tchat.' },
      { icon: '⚖️', title: 'Sanctions', text: 'Le streamer et la modération peuvent avertir, mettre en sourdine, retirer des gains obtenus en trichant ou bannir un joueur qui ne respecte pas la charte. En cas de doute, demande !' },
    ],
  };
  // Découpe un message en morceaux de texte et d'émotes connues (« :pyrax: »). Partagé serveur / navigateur.
  function chatTokens(text) {
    const out = [];
    const re = /:([a-z0-9_]+):/g;
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      if (!CHAT_EMOTES[m[1]]) continue;
      if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) });
      out.push({ t: 'emote', id: m[1] });
      last = re.lastIndex;
    }
    if (last < text.length) out.push({ t: 'text', v: text.slice(last) });
    return out;
  }

  // ---------- Casino ----------
  // Neuf jeux, chacun tenu par un boss en smoking (croupier = identifiant du boss). Tous les tirages se font côté serveur.
  const CASINO = {
    bets: [10, 25, 50, 100, 250, 500], // mises proposées
    maxBet: 500,
    bigWin: 10, // gain ≥ 10× la mise (ou lot incroyable) : annoncé dans les gros gains du casino
    feedMax: 15,
    crowdMax: 18, // joueurs qui se promènent dans la salle
    games: {
      slots: { label: 'Machine à sous', icon: '🎰', croupier: 'dragon', color: '#ff6b2a', desc: 'Trois rouleaux : aligne trois symboles identiques. Deux cerises remboursent le double !' },
      blackjack: { label: 'Blackjack', icon: '🃏', croupier: 'maexxna', color: '#3ddc5a', desc: 'Approche-toi de 21 sans dépasser et bats la banque. Blackjack payé 3 pour 2.' },
      roulette: { label: 'Roulette', icon: '🎡', croupier: 'troll', color: '#e33', desc: 'Mise sur un numéro, une couleur, la parité ou une douzaine, puis Grokk lance la bille.' },
      caisse: { label: 'Caisse de Grignotor', icon: '🎁', croupier: 'mimic', color: '#d9a441', desc: 'Un défilé de lots, un seul gagnant : du petit lot au légendaire (1 % de lots incroyables).' },
      glace: { label: 'Lac gelé', icon: '🧊', croupier: 'liche', color: '#7fd4ff', desc: 'Brise la glace case par case : chaque case sûre fait monter le gain. Une fissure et tout est perdu !' },
      gobelets: { label: 'Gobelets du mage', icon: '🔮', croupier: 'sorcier', color: '#9b59ff', desc: 'Malvorath cache une bille sous un gobelet et les mélange. Trouve-la !' },
      heaven: { label: 'Road to Heaven', icon: '🪽', croupier: 'ether', color: '#b8c8ff', desc: 'Une ligne monte des enfers vers le paradis, de plus en plus vite. Arrête-la avant qu\'elle ne s\'effondre : plus elle monte, plus ça rapporte !' },
      chaton: { label: 'Chaton Fripon', icon: '🐈', croupier: 'lilith', color: '#c8925a', desc: 'Fais sauter le chaton de toit en toit : chaque saut fait grimper le gain… s\'il ne glisse pas sur un toit inconnu !' },
      course: { label: 'Course de démons', icon: '😈', croupier: 'daedra', color: '#ff3b5c', desc: 'Six petits démons s\'élancent sur la piste de lave. Parie sur le vainqueur : plus il est outsider, plus il rapporte.' },
    },
    // Ticket de casino (rapporté par Mini Lilith) : une mise gratuite de 50 golds, dans tous les jeux sauf la caisse.
    ticket: 50,
    // Road to Heaven : le multiplicateur grandit en exp(speed × t) ; le point d'effondrement est tiré à l'avance
    // (P(atteindre m) = edge / m : en moyenne la maison garde 3 %), au plus max. autoMin : encaissement auto minimal.
    heaven: { edge: 0.97, speed: 0.16, max: 1000, autoMin: 1.1 },
    // Chaton Fripon : 10 toits ; risque de glisser à chaque saut (de plus en plus haut), gain = edge / chance de survie.
    chaton: { slip: [0.08, 0.1, 0.12, 0.15, 0.18, 0.22, 0.26, 0.3, 0.35, 0.4], edge: 0.97 },
    // Course de démons : retour total (mise comprise) si le démon gagne ; ses chances sont proportionnelles à 1 / pays
    // (retour moyen ≈ 95 %).
    course: {
      demons: [
        { id: 'brasier', name: 'Brasier', color: '#ff5a2a', pays: 2.9 },
        { id: 'fourche', name: 'Fourche', color: '#ffb02a', pays: 3.8 },
        { id: 'soufre', name: 'Soufre', color: '#e6e23a', pays: 5.6 },
        { id: 'cendre', name: 'Cendre', color: '#9a8a8a', pays: 7.6 },
        { id: 'braise', name: 'Braise', color: '#c4122f', pays: 11 },
        { id: 'lucifiot', name: 'Lucifiot', color: '#b04aff', pays: 24 },
      ],
    },
    // Machine à sous : même tirage pondéré sur les trois rouleaux ; trois identiques → × mise ; deux cerises → ×2.
    slots: {
      symbols: {
        cerise: { icon: '🍒', weight: 30, pays: 5 },
        citron: { icon: '🍋', weight: 24, pays: 10 },
        cloche: { icon: '🔔', weight: 18, pays: 20 },
        trefle: { icon: '🍀', weight: 13, pays: 40 },
        diamant: { icon: '💎', weight: 9, pays: 80 },
        sept: { icon: '7️⃣', weight: 6, pays: 150 }, // JACKPOT
      },
      cherries: 2,
    },
    // Roulette européenne : 37 cases (0 vert). Retour total (mise comprise) selon le pari.
    roulette: {
      red: [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36],
      maxBets: 12,
      chips: [10, 25, 50, 100],
    },
    // Blackjack : sabot infini, la banque tire jusqu'à 17 (et reste sur 17 souple), doubler sur les 2 premières cartes.
    blackjack: { blackjackPays: 2.5, dealerStand: 17 },
    // Lac gelé : 25 cases dont `mines` fissures ; le gain suit la probabilité de survie (avantage de la maison 3 %).
    glace: { size: 25, mines: [3, 5, 10, 15], edge: 0.97 },
    // Gobelets : 3 gobelets, la bille sous l'un d'eux ; gagner rend 2,85 × la mise.
    gobelets: { cups: 3, pays: 2.85 },
    // Caisse : prix fixe, poids sur 10 000.
    caisse: {
      price: 100,
      tiers: {
        mauvais: { label: 'Petit lot', color: '#9aa4b2' },
        correct: { label: 'Bon lot', color: '#4f8cff' },
        incroyable: { label: 'Lot incroyable', color: '#ffb000' },
      },
      loot: [
        { id: 'golds', tier: 'mauvais', weight: 3500, label: 'Quelques golds', icon: '🪙', gold: [20, 60] },
        { id: 'commun', tier: 'mauvais', weight: 2500, label: 'Arme commune', icon: '🗡️', rarity: 'commun' },
        { id: 'peu_commun', tier: 'mauvais', weight: 2000, label: 'Arme peu commune', icon: '🗡️', rarity: 'peu_commun' },
        { id: 'rare', tier: 'correct', weight: 1200, label: 'Arme rare', icon: '⚔️', rarity: 'rare' },
        { id: 'epique', tier: 'correct', weight: 500, label: 'Arme épique', icon: '⚔️', rarity: 'epique' },
        { id: 'cle', tier: 'correct', weight: 200, label: 'Clé de boss', icon: '🗝️', keys: 1 },
        { id: 'legendaire', tier: 'incroyable', weight: 70, label: 'Arme légendaire', icon: '🌟', rarity: 'legendaire' },
        { id: 'familier', tier: 'incroyable', weight: 30, label: 'Familier au hasard', icon: '🐾', pet: true },
      ],
    },
  };
  // Road to Heaven : multiplicateur au bout de t secondes, temps pour atteindre m, point d'effondrement pour un tirage u ∈ [0, 1[.
  function heavenMult(t) {
    const H = CASINO.heaven;
    return Math.min(H.max, Math.floor(100 * Math.exp(H.speed * Math.max(0, t))) / 100);
  }
  function heavenTime(m) {
    return Math.log(Math.max(1, m)) / CASINO.heaven.speed;
  }
  function heavenCrash(u) {
    const H = CASINO.heaven;
    return Math.min(H.max, Math.max(1, Math.floor((100 * H.edge) / (1 - Math.min(u, 0.999999))) / 100));
  }
  // Chaton Fripon : multiplicateur après k toits (k ≥ 1).
  function chatonMult(k) {
    const K = CASINO.chaton;
    let alive = 1;
    for (let i = 0; i < k; i++) alive *= 1 - K.slip[i];
    return k ? Math.floor((100 * K.edge) / alive) / 100 : 1;
  }
  // Course de démons : chance de victoire de chaque démon.
  function courseChances() {
    const D = CASINO.course.demons;
    const sum = D.reduce((a, d) => a + 1 / d.pays, 0);
    return Object.fromEntries(D.map((d) => [d.id, 1 / d.pays / sum]));
  }
  // Machine à sous : multiplicateur d'une combinaison de 3 symboles.
  function slotsPayout(reels) {
    const S = CASINO.slots.symbols;
    if (reels.length === 3 && reels.every((r) => r === reels[0]) && S[reels[0]]) return { mult: S[reels[0]].pays, kind: reels[0] === 'sept' ? 'jackpot' : 'triple', symbol: reels[0] };
    if (reels.filter((r) => r === 'cerise').length === 2) return { mult: CASINO.slots.cherries, kind: 'cerises', symbol: 'cerise' };
    return { mult: 0, kind: null, symbol: null };
  }
  // Taux de retour théorique de la machine à sous (≈ 94,6 %).
  function slotsRtp() {
    const S = CASINO.slots.symbols;
    const W = Object.values(S).reduce((a, s) => a + s.weight, 0);
    const pc = S.cerise.weight / W;
    return Object.values(S).reduce((a, s) => a + Math.pow(s.weight / W, 3) * s.pays, 0) + 3 * pc * pc * (1 - pc) * CASINO.slots.cherries;
  }
  // Roulette : couleur d'un numéro.
  function rouletteColor(n) {
    if (n === 0) return 'vert';
    return CASINO.roulette.red.includes(n) ? 'rouge' : 'noir';
  }
  // Paris de la roulette : 'n:17', rouge, noir, pair, impair, manque (1-18), passe (19-36), d1/d2/d3 (douzaines), c1/c2/c3 (colonnes).
  // Retour total (mise comprise) ; null si le pari est inconnu.
  function rouletteReturn(on) {
    if (/^n:(\d|[12]\d|3[0-6])$/.test(on)) return 36;
    if (['rouge', 'noir', 'pair', 'impair', 'manque', 'passe'].includes(on)) return 2;
    if (['d1', 'd2', 'd3', 'c1', 'c2', 'c3'].includes(on)) return 3;
    return null;
  }
  function rouletteWins(on, n) {
    if (on.startsWith('n:')) return Number(on.slice(2)) === n;
    if (n === 0) return false;
    switch (on) {
      case 'rouge': return rouletteColor(n) === 'rouge';
      case 'noir': return rouletteColor(n) === 'noir';
      case 'pair': return n % 2 === 0;
      case 'impair': return n % 2 === 1;
      case 'manque': return n <= 18;
      case 'passe': return n >= 19;
      case 'd1': case 'd2': case 'd3': return Math.ceil(n / 12) === Number(on[1]);
      case 'c1': case 'c2': case 'c3': return ((n - 1) % 3) + 1 === Number(on[1]);
      default: return false;
    }
  }
  // Blackjack : valeur d'une main ({ r: 'A'|'2'…'10'|'J'|'Q'|'K' }), as à 11 tant que ça ne dépasse pas 21.
  function bjValue(cards) {
    let total = 0;
    let aces = 0;
    for (const c of cards) {
      if (c.r === 'A') { total += 11; aces += 1; } else if (['J', 'Q', 'K'].includes(c.r)) total += 10; else total += Number(c.r);
    }
    while (total > 21 && aces) { total -= 10; aces -= 1; }
    return { total, soft: aces > 0, blackjack: cards.length === 2 && total === 21 };
  }
  // Lac gelé : multiplicateur après `safe` cases sûres avec `mines` fissures (arrondi au centième inférieur).
  function glaceMult(mines, safe) {
    const N = CASINO.glace.size;
    let p = 1;
    for (let i = 0; i < safe; i++) p *= (N - mines - i) / (N - i);
    if (safe === 0) return 1;
    return Math.floor((CASINO.glace.edge / p) * 100) / 100;
  }

  // ---------- Survivor ----------
  // Mode à part : on se déplace (ZQSD) sur une grande carte et on survit à des vagues d'ennemis. Les stats
  // habituelles du personnage ne comptent pas : tout le monde part du même pied, seule la méta-progression
  // (payée en émeraudes) améliore les stats de départ. Simulation côté serveur (server/survivor.js).
  const SURVIVOR = {
    price: 300, // golds la partie
    map: { w: 10800, h: 10800 },
    mapScale: 2.25, // la carte dessinée sur une base de 4 800 px, agrandie ×2,25 (lieux-dits, rivière, lac…)
    roadSpeed: 0.1, // sur les routes (et les ponts) : +10 % de vitesse
    waterSlow: 0.5, // dans l'eau (rivière, lac, mare) hors des ponts : vitesse ×0,5, joueur comme ennemis
    waveSeconds: 30,
    bossEvery: 5,
    // Vague de boss : la suivante n'arrive pas tant que le boss vit ; ignoré 3 min, il s'enrage (vitesse et dégâts ×1,5, attaques plus fréquentes)
    bossRage: { after: 180, speed: 1.5, damage: 1.5, special: 0.6 },
    dailyWave: 30, // atteindre la vague 30 : 10 coffres et 3 Clés de boss, une fois par jour (heure de Paris)
    daily: { chests: 10, keys: 3 },
    maxEnemies: 240,
    spawnDist: [720, 860],
    view: { w: 1280, h: 720 },
    player: { radius: 14, maxHp: 120, speed: 150, magnet: 70, regen: 0, armor: 0, damage: 1, area: 1, cooldown: 1, amount: 0, luck: 0, xp: 1, crit: 0, revivals: 0, rerolls: 0, greed: 0,
      dodge: 0, thorns: 0, lifeKill: 0, duration: 1, shotSpeed: 1, critMult: 2, shield: 0, explore: 0, bossDmg: 0, healMult: 1, knockback: 1, chill: 0 },
    hitCooldown: 1, // un même ennemi ne frappe qu'une fois par seconde
    moveSlack: 1.35, // tolérance sur la position envoyée par le navigateur (vitesse × temps × 1,35)
    idlePause: 20, // s sans nouvelles du joueur : pause automatique
    abandonAfter: 600, // s en pause sans joueur : la partie se termine
    maxWeapons: 6,
    maxPassives: 6,
    gems: [{ v: 1, color: '#4fa8ff' }, { v: 5, color: '#3ddc5a' }, { v: 25, color: '#ff4d6d' }], // petite, moyenne, grosse
    maxGems: 320,
    drops: { chicken: 0.004, magnet: 0.0015, watch: 0.0012, bomb: 0.0006 }, // par monstre tué
    // Montre : le temps ralentit pour les ennemis et leurs projectiles (pas pour le joueur ni ses armes)
    watch: { duration: 10, enemy: 0.35, boss: 0.7 },
    // Bombe : tue les monstres normaux à l'écran ; élites, gardiens et chariot perdent la moitié de leur vie ; boss épargnés
    bomb: { tough: 0.5 },
    evoPause: 2.6, // s : le jeu s'arrête le temps de la cinématique d'évolution
    eliteEvery: 50, // s : un ennemi d'élite (coffre d'une amélioration)
    elite: { hp: 9, damage: 1.5, scale: 1.7, xp: 25 },
  };
  // Lieux-dits : la carte est partagée entre les zones les plus proches de ces points (et leurs ennemis favoris).
  // Lieux-dits : la carte est partagée entre les zones les plus proches de ces points. Chacune a ses ennemis favoris
  // et un effet tant que le joueur s'y trouve (fx) : xp, regen (PV/s), gems (gemmes ×(1+gems)), slow (ralentit les
  // ennemis), speed, magnet, damage, burn (PV perdus par seconde), crit, area, enemyHp (vie des ennemis qui y apparaissent).
  const SURVIVOR_ZONES = {
    village: { label: 'Village', x: 2400, y: 2400, size: 0.8, ground: '#78b35e', enemies: ['gobelin', 'rat'], bonus: 'Refuge', icon: '🏡', fx: { regen: 1, xp: -0.25 }, desc: '+1 PV/s, mais −25 % d\'expérience' },
    foret: { label: 'Forêt sombre', x: 950, y: 1100, size: 1.2, ground: '#2f6a39', enemies: ['araignee', 'gobelin'], bonus: 'Gibier', icon: '🌲', fx: { xp: 0.3, enemyHp: 0.2 }, desc: '+30 % d\'expérience, ennemis +20 % de vie' },
    lac: { label: 'Lac gelé', x: 2300, y: 780, size: 1.0, ground: '#cfe7f2', enemies: ['chauve_souris', 'squelette'], bonus: 'Glace', icon: '❄️', fx: { slow: 0.25 }, desc: 'ennemis ralentis de 25 %' },
    cimetiere: { label: 'Cimetière', x: 3800, y: 1150, size: 0.95, ground: '#5a6150', enemies: ['squelette', 'chauve_souris'], bonus: 'Âmes', icon: '🪦', fx: { gems: 1, enemyHp: 0.15 }, desc: 'gemmes d\'expérience ×2, ennemis +15 % de vie' },
    champs: { label: 'Champs de blé', x: 3950, y: 2350, size: 1.05, ground: '#c8b356', enemies: ['rat', 'gobelin'], bonus: 'Vent', icon: '🌾', fx: { speed: 0.15, magnet: 0.3 }, desc: '+15 % de vitesse, +30 % de rayon de ramassage' },
    volcan: { label: 'Volcan', x: 3900, y: 3850, size: 1.05, ground: '#5a2c22', enemies: ['dragonnet', 'flammeche'], bonus: 'Fournaise', icon: '🌋', fx: { damage: 0.3, burn: 1.5 }, desc: '+30 % de dégâts, mais −1,5 PV/s' },
    ruines: { label: 'Ruines', x: 2750, y: 4050, size: 0.9, ground: '#a59c88', enemies: ['gobelin_violet', 'squelette'], bonus: 'Reliques', icon: '🏛️', fx: { crit: 0.15 }, desc: '+15 % de coups critiques' },
    marais: { label: 'Marais', x: 1150, y: 3650, size: 1.05, ground: '#4c5d38', enemies: ['slime', 'rat'], bonus: 'Brume', icon: '🐸', fx: { area: 0.25, speed: -0.1 }, desc: '+25 % de zone, −10 % de vitesse' },
    prairie: { label: 'Prairie fleurie', x: 800, y: 2350, size: 1.0, ground: '#8ec46b', enemies: ['slime', 'chauve_souris'], bonus: 'Pollen', icon: '🌸', fx: { magnet: 0.5, regen: 0.5 }, desc: '+50 % de rayon de ramassage, +0,5 PV/s' },
  };
  // Coordonnées données sur la base de 4 800 px : agrandies ici à la taille de la carte
  for (const z of Object.values(SURVIVOR_ZONES)) { z.x *= SURVIVOR.mapScale; z.y *= SURVIVOR.mapScale; }
  // Raisons d'explorer : autels (bénédiction d'un lieu-dit), éclats d'émeraude, trésors gardés.
  const SURVIVOR_EXPLORE = {
    altar: { radius: 70, charge: 2, duration: 40, cooldown: 150, mult: 1.5, heal: 0.25 }, // un autel par lieu-dit (sauf le village)
    shard: { every: 30, max: 4, dist: [2000, 3800], radius: 34, emeralds: 1 }, // éclats d'émeraude, jamais au village
    treasure: { first: 90, every: 150, upgrades: 2, emeralds: 3, guards: 6, radius: 42, aggro: 450 }, // les gardiens restent au trésor tant que le joueur est à plus de 450 px
  };
  // Sanctuaires maudits (placés au hasard à chaque partie, cumulables) : chacun activé donne aux monstres +10 % de
  // dégâts et de vitesse, et au joueur +10 % d'émeraudes en fin de partie.
  const SURVIVOR_CURSE = { count: 6, charge: 2, radius: 56, enemy: 0.1, emeralds: 0.1, minVillage: 1100 };
  // Encerclement : toutes les 4 vagues (sauf les vagues de boss), un anneau de monstres se referme sur le joueur.
  const SURVIVOR_RING = { every: 4, min: 40, max: 90, perWave: 3, radius: 540 };
  // Chariot doré : il apparaît de temps en temps et fuit le joueur ; détruit, il fait pleuvoir gemmes et émeraudes.
  const SURVIVOR_CART = { first: 100, every: [120, 170], life: 32, hp: 240, speed: 132, radius: 28, gems: 24, gemValue: 5, emeralds: 3, dist: 700 };
  // Jour et nuit : un cycle de 5 min avec 1 min de nuit (vision réduite), un soir doré et une aube rose.
  const SURVIVOR_DAY = { cycle: 300, offset: 20, dawn: 20, eveningAt: 190, nightAt: 240, warnBefore: 15 };
  // Lumière à l'instant t (s) : dark (obscurité 0 à 1), warm (lumière dorée du soir), pink (aube), phase
  function survivorDaylight(t) {
    const D = SURVIVOR_DAY;
    const c = (((t + D.offset) % D.cycle) + D.cycle) % D.cycle;
    const smooth = (k) => k * k * (3 - 2 * k);
    if (c < D.dawn) { const k = c / D.dawn; return { phase: 'dawn', dark: 0.78 * Math.pow(1 - k, 1.6), warm: 0, pink: Math.sin(Math.PI * Math.min(1, k * 1.2)) * 0.9, c }; }
    if (c < D.eveningAt) return { phase: 'day', dark: 0, warm: 0, pink: 0, c };
    if (c < D.nightAt) { const k = (c - D.eveningAt) / (D.nightAt - D.eveningAt); return { phase: 'evening', dark: 0.7 * smooth(Math.max(0, (k - 0.35) / 0.65)), warm: Math.sin(Math.PI * Math.min(1, k * 1.15)), pink: 0, c }; }
    return { phase: 'night', dark: 0.7 + 0.08 * Math.min(1, (c - D.nightAt) / 4), warm: 0, pink: 0, c };
  }
  // Effet de zone (fx) en jeu : celui du lieu-dit où l'on est, plus la bénédiction d'autel en cours (parties positives × 1,5).
  function survivorZoneFx(zone, blessing) {
    const fx = { ...((SURVIVOR_ZONES[zone] || {}).fx || {}) };
    const B = blessing && SURVIVOR_ZONES[blessing];
    if (B) for (const [k, v] of Object.entries(B.fx)) if (v > 0 && k !== 'enemyHp' && k !== 'burn') fx[k] = (fx[k] || 0) + v * SURVIVOR_EXPLORE.altar.mult;
    return fx;
  }
  // Lieux-dits aux frontières naturelles : diagramme de Voronoï pondéré (`size`) sur une position déformée par
  // des ondulations régulières (même résultat côté serveur et navigateur, sans hasard).
  function survivorWarp(X, Y) {
    const k = SURVIVOR.mapScale;
    const x = X / k;
    const y = Y / k;
    const w = [
      x + Math.sin(y * 0.0021 + 1.3) * 160 + Math.sin((x + y) * 0.0047 + 0.7) * 70 + Math.sin(x * 0.011 - y * 0.008 + 2.1) * 22,
      y + Math.sin(x * 0.0019 + 4.1) * 160 + Math.sin((x - y) * 0.0043 + 2.3) * 70 + Math.sin(y * 0.012 + x * 0.007 + 0.4) * 22,
    ];
    return [w[0] * k, w[1] * k];
  }
  // ---- Géographie de la carte (routes, rivière, lac, mare, cratère), la même pour le serveur et le navigateur ----
  // Tracée sur la base de 4 800 px puis agrandie ×mapScale. L'eau ralentit (SURVIVOR.waterSlow), sauf sur les ponts.
  function survivorHash(x, y, s = 0) {
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function svNoise(x, y, s) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = x - xi;
    const v = y - yi;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    const a = survivorHash(xi, yi, s);
    const b = survivorHash(xi + 1, yi, s);
    const c = survivorHash(xi, yi + 1, s);
    const d = survivorHash(xi + 1, yi + 1, s);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  }
  function svCatmull(pts, steps = 10) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function svInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function svSegDist(x, y, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
  }
  let svMapCache = null;
  function survivorMap() {
    if (svMapCache) return svMapCache;
    const K = SURVIVOR.mapScale;
    const S = (pts) => pts.map(([x, y]) => [x * K, y * K]);
    const Z = (id) => [SURVIVOR_ZONES[id].x, SURVIVOR_ZONES[id].y];
    // Route sinueuse : une grande courbe et de petites ondulations
    const winding = (a, b, seed, wide = 1) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      const nx = -dy / len;
      const ny = dx / len;
      const amp = (110 + survivorHash(seed, 1, 7) * 120) * K * wide * (survivorHash(seed, 2, 7) < 0.5 ? -1 : 1);
      const ph = survivorHash(seed, 3, 7) * Math.PI * 2;
      const pts = [];
      const n = Math.max(4, Math.round(len / (260 * K)));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const w = Math.sin(t * Math.PI) * (amp + (Math.sin(t * Math.PI * 3 + ph) * 35 + (survivorHash(seed, i, 8) - 0.5) * 30) * K);
        pts.push([a[0] + dx * t + nx * w, a[1] + dy * t + ny * w]);
      }
      return svCatmull(pts, 8);
    };
    const blob = (cx, cy, r, seed, n = 28) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + (svNoise(i * 0.7, 0, seed) - 0.5) * 0.45;
      return [(cx + Math.cos(a) * r * k) * K, (cy + Math.sin(a) * r * 0.72 * k) * K];
    });
    // Routes : du village vers chaque lieu-dit, puis une grande boucle qui relie les lieux-dits voisins
    const outer = Object.keys(SURVIVOR_ZONES).filter((id) => id !== 'village');
    const roads = outer.map((id, i) => winding(Z('village'), Z(id), i + 1));
    const ring = outer.slice().sort((a, b) => Math.atan2(SURVIVOR_ZONES[a].y - Z('village')[1], SURVIVOR_ZONES[a].x - Z('village')[0]) - Math.atan2(SURVIVOR_ZONES[b].y - Z('village')[1], SURVIVOR_ZONES[b].x - Z('village')[0]));

    const river = svCatmull(S([[2130, 640], [2030, 1000], [1820, 1380], [1640, 1720], [1580, 2080], [1440, 2420], [1470, 2800], [1340, 3150], [1150, 3360]]), 12);
    const lake = blob(2250, 400, 320, 21);
    const pond = blob(1060, 3440, 150, 44, 22);
    const crater = { x: 4330 * K, y: 4330 * K, r: 260 * K };
    const lava = blob(4330, 4330, 150, 33, 22);
    // Boucle : pour chaque tronçon, la première courbe qui évite le lac, la mare et la lave
    const wet = (pts) => pts.some(([x, y]) => svInPoly(x, y, lake) || svInPoly(x, y, pond) || Math.hypot(x - crater.x, y - crater.y) < crater.r);
    ring.forEach((id, i) => {
      let best = null;
      for (let k = 0; k < 12 && !best; k++) { const r = winding(Z(id), Z(ring[(i + 1) % ring.length]), 40 + i + k * 8, 0.55 + k * 0.15); if (!wet(r)) best = r; }
      roads.push(best || winding(Z(id), Z(ring[(i + 1) % ring.length]), 40 + i, 0.15));
    });
    const width = { river: 44 * K, road: 46 * K, bridge: [84 * K, 54 * K] };
    // Ponts : là où une route croise la rivière
    const bridges = [];
    for (const road of roads) {
      for (let i = 0; i < road.length - 1; i++) {
        for (let j = 0; j < river.length - 1; j++) {
          const [p, q] = [road[i], road[i + 1]];
          const [r, t] = [river[j], river[j + 1]];
          const d = (q[0] - p[0]) * (t[1] - r[1]) - (q[1] - p[1]) * (t[0] - r[0]);
          if (!d) continue;
          const a = ((r[0] - p[0]) * (t[1] - r[1]) - (r[1] - p[1]) * (t[0] - r[0])) / d;
          const b = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
          if (a >= 0 && a <= 1 && b >= 0 && b <= 1) bridges.push({ x: p[0] + (q[0] - p[0]) * a, y: p[1] + (q[1] - p[1]) * a, a: Math.atan2(q[1] - p[1], q[0] - p[0]) });
        }
      }
    }
    // Grille du sol (cases de 16 px) : 1 = eau, 2 = route ou pont, 0 = terre ferme
    const C = 16;
    const cols = Math.ceil(SURVIVOR.map.w / C);
    const rows = Math.ceil(SURVIVOR.map.h / C);
    const grid = new Uint8Array(cols * rows);
    const mark = (x0, y0, x1, y1, test, v) => {
      for (let gy = Math.max(0, Math.floor(y0 / C)); gy <= Math.min(rows - 1, Math.floor(y1 / C)); gy++) {
        for (let gx = Math.max(0, Math.floor(x0 / C)); gx <= Math.min(cols - 1, Math.floor(x1 / C)); gx++) if (test(gx * C + C / 2, gy * C + C / 2)) grid[gy * cols + gx] = v;
      }
    };
    // L'eau (1), puis les routes PAR-DESSUS (2 : là où une route longe ou traverse l'eau, on marche sur un ponton en planches
    // dessiné par le navigateur, à la vitesse de la route), puis les ponts (2)
    const half = width.river / 2;
    for (let i = 0; i < river.length - 1; i++) {
      const [ax, ay] = river[i];
      const [bx, by] = river[i + 1];
      mark(Math.min(ax, bx) - half, Math.min(ay, by) - half, Math.max(ax, bx) + half, Math.max(ay, by) + half, (x, y) => svSegDist(x, y, ax, ay, bx, by) <= half, 1);
    }
    for (const poly of [lake, pond]) {
      const xs = poly.map((p) => p[0]);
      const ys = poly.map((p) => p[1]);
      mark(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => svInPoly(x, y, poly), 1);
    }
    // Pontons : les morceaux de route qui passent sur l'eau (rivière ou mare), pour les dessiner en planches
    const rh = width.road / 2 + C * 0.75; // jusqu'au bord des cases de 16 px que touche la route
    const walks = [];
    const riverNear = (x, y) => { for (let i = 0; i < river.length - 1; i++) if (svSegDist(x, y, river[i][0], river[i][1], river[i + 1][0], river[i + 1][1]) <= half + width.road * 0.25) return true; return false; };
    for (const road of roads) {
      let run = null;
      road.forEach(([x, y], i) => {
        const wet = riverNear(x, y) || svInPoly(x, y, pond) || svInPoly(x, y, lake);
        if (wet) { if (!run) { run = i > 0 ? [road[i - 1]] : []; walks.push(run); } run.push([x, y]); } else if (run) { run.push([x, y]); run = null; }
      });
    }
    // Un simple croisement est déjà couvert par son pont : on ne garde que les portions qui longent vraiment l'eau
    const offBridge = (w) => w.some(([x, y]) => bridges.every((b) => Math.hypot(x - b.x, y - b.y) > width.bridge[0]));
    for (let i = walks.length - 1; i >= 0; i--) if (!offBridge(walks[i])) walks.splice(i, 1);
    for (const road of roads) {
      for (let i = 0; i < road.length - 1; i++) {
        const [ax, ay] = road[i];
        const [bx, by] = road[i + 1];
        mark(Math.min(ax, bx) - rh, Math.min(ay, by) - rh, Math.max(ax, bx) + rh, Math.max(ay, by) + rh, (x, y) => svSegDist(x, y, ax, ay, bx, by) <= rh, 2);
      }
    }
    for (const b of bridges) {
      const [L, Wd] = width.bridge;
      const c = Math.cos(b.a);
      const s = Math.sin(b.a);
      const R = Math.hypot(L, Wd) / 2;
      mark(b.x - R, b.y - R, b.x + R, b.y + R, (x, y) => { const dx = x - b.x; const dy = y - b.y; return Math.abs(dx * c + dy * s) <= L / 2 && Math.abs(-dx * s + dy * c) <= Wd / 2; }, 2);
    }
    svMapCache = { roads, river, lake, pond, crater, lava, bridges, walks, width, grid, cell: C, cols, rows };
    return svMapCache;
  }
  // Ce point est-il dans l'eau (hors des ponts) ?
  function survivorWater(x, y) {
    const M = survivorMap();
    const gx = Math.floor(x / M.cell);
    const gy = Math.floor(y / M.cell);
    if (gx < 0 || gy < 0 || gx >= M.cols || gy >= M.rows) return false;
    return M.grid[gy * M.cols + gx] === 1;
  }
  // Ce point est-il sur une route (ou un pont) ? On y va SURVIVOR.roadSpeed plus vite.
  function survivorRoad(x, y) {
    const M = survivorMap();
    const gx = Math.floor(x / M.cell);
    const gy = Math.floor(y / M.cell);
    if (gx < 0 || gy < 0 || gx >= M.cols || gy >= M.rows) return false;
    return M.grid[gy * M.cols + gx] === 2;
  }
  // Multiplicateur de vitesse du terrain : eau (lente), route (rapide), sinon 1
  function survivorGround(x, y) {
    return survivorWater(x, y) ? SURVIVOR.waterSlow : survivorRoad(x, y) ? 1 + SURVIVOR.roadSpeed : 1;
  }

  // Les deux lieux-dits les plus proches et leurs distances pondérées (pour fondre les sols à la frontière).
  function survivorZoneNear(x, y) {
    const [qx, qy] = survivorWarp(x, y);
    let a = null;
    let b = null;
    let da = Infinity;
    let db = Infinity;
    for (const id in SURVIVOR_ZONES) {
      const z = SURVIVOR_ZONES[id];
      const d = Math.hypot(qx - z.x, qy - z.y) / (z.size || 1);
      if (d < da) { b = a; db = da; a = id; da = d; } else if (d < db) { b = id; db = d; }
    }
    return { a, b, da, db };
  }
  function survivorZone(x, y) {
    return survivorZoneNear(x, y).a;
  }

  // Ennemis (dessins des monstres du donjon) : vie, vitesse, dégâts au contact, XP laissée, vague d'apparition.
  const SURVIVOR_ENEMIES = {
    rat: { hp: 7, speed: 88, damage: 4, xp: 1, radius: 10, from: 1 },
    gobelin: { hp: 11, speed: 66, damage: 5, xp: 1, radius: 12, from: 1 },
    chauve_souris: { hp: 6, speed: 108, damage: 3, xp: 1, radius: 10, from: 1, erratic: true },
    slime: { hp: 30, speed: 44, damage: 7, xp: 2, radius: 15, from: 3 },
    araignee: { hp: 13, speed: 96, damage: 5, xp: 1, radius: 12, from: 3 },
    gobelin_violet: { hp: 24, speed: 72, damage: 7, xp: 2, radius: 13, from: 6 },
    squelette: { hp: 26, speed: 52, damage: 6, xp: 2, radius: 13, from: 6, shoot: { every: 3.4, speed: 230, damage: 7 } },
    dragonnet: { hp: 36, speed: 82, damage: 9, xp: 3, radius: 14, from: 9 },
    flammeche: { hp: 11, speed: 124, damage: 6, xp: 1, radius: 10, from: 9 },
  };
  const SURVIVOR_ENEMY_KINDS = Object.keys(SURVIVOR_ENEMIES);
  // Boss toutes les 5 vagues, dans cet ordre (puis le cycle reprend, plus fort).
  // Vitesses ×1,5 (avant 58 à 66) : les boss sortent plus vite de la foule des monstres, on peut les frapper.
  const SURVIVOR_BOSSES = {
    troll: { hp: 380, speed: 87, damage: 15, radius: 34, every: 4.5, label: 'Grokk' },
    maexxna: { hp: 480, speed: 99, damage: 15, radius: 32, every: 5, label: 'Maexxna' },
    mimic: { hp: 560, speed: 93, damage: 17, radius: 30, every: 4.5, label: 'Grignotor' },
    dragon: { hp: 640, speed: 96, damage: 17, radius: 34, every: 3.8, label: 'Pyrax' },
    liche: { hp: 720, speed: 87, damage: 17, radius: 28, every: 4.2, label: 'Givrenoire' },
    sorcier: { hp: 800, speed: 93, damage: 18, radius: 26, every: 5, label: 'Malvorath' },
    // Les trois boss suivants (vagues 35, 40, 45) ont plusieurs attaques, jouées à tour de rôle (attacks).
    // Ether : esquive une partie des coups (dodge), devient intangible en invoquant des mains spectrales.
    ether: { hp: 900, speed: 106, damage: 18, radius: 30, every: 4.2, label: 'Ether', dodge: 0.3, attacks: ['hands', 'wail', 'chains'], ghost: 3.5 },
    // Lilith : illusions indiscernables (decoys) qui explosent si on ne les brise pas, disparition puis bond, cartes.
    lilith: { hp: 980, speed: 108, damage: 18, radius: 26, every: 4, label: 'Lilith', attacks: ['illusions', 'pounce', 'cards'], decoys: 3, decoyHp: 0.05, decoyLife: 8 },
    // Daedra : colonnes de feu infranchissables (walls), fouet à longue portée, démons de feu.
    daedra: { hp: 1060, speed: 90, damage: 19, radius: 28, every: 3.8, label: 'Daedra', attacks: ['pillars', 'whip', 'demons'], wallLife: 5, wallWidth: 34 },
  };
  const SURVIVOR_BOSS_ORDER = ['troll', 'maexxna', 'mimic', 'dragon', 'liche', 'sorcier', 'ether', 'lilith', 'daedra'];
  // Colonnes de feu de Daedra : un pas de (x0, y0) à (x1, y1) qui traverse l'une d'elles est refusé (serveur et navigateur).
  function survivorWallBlock(x0, y0, x1, y1, walls) {
    const side = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    for (const w of walls || []) {
      const d1 = side(w.x, w.y, w.x2, w.y2, x0, y0);
      const d2 = side(w.x, w.y, w.x2, w.y2, x1, y1);
      const d3 = side(x0, y0, x1, y1, w.x, w.y);
      const d4 = side(x0, y0, x1, y1, w.x2, w.y2);
      if (d1 * d2 < 0 && d3 * d4 < 0) return true;
    }
    return false;
  }
  /*
   * Gardiens légendaires : un par lieu-dit (sauf le village), seuls 2 ou 3 d'entre eux (au hasard) dorment sur la
   * carte à chaque partie. On les réveille exprès en restant `wake` secondes sur leur sceau ; un seul éveillé à la fois.
   * Ils sont bien plus forts qu'un boss de vague (vie × la difficulté de la vague au réveil) et retournent dormir si
   * on s'éloigne trop de leur antre. draw : dessin réutilisé (boss ou monstre), hue : teinte, attacks : leurs attaques.
   */
  const SURVIVOR_GUARDIAN = { count: [2, 3], wake: 3, sealRadius: 62, lairDist: 270, leash: 1500, every: 3.4, hp: 2000, damage: 16, emeralds: 15, chest: 3 };
  const SURVIVOR_GUARDIANS = {
    foret: { label: 'Reine sylvestre', icon: '🕷️', draw: 'maexxna', scale: 1.25, hue: 70, speed: 92, radius: 42, attacks: ['web', 'spiders', 'spit'] },
    lac: { label: 'Seigneur de l\'Hiver', icon: '❄️', draw: 'liche', scale: 1.35, hue: 0, speed: 84, radius: 36, attacks: ['nova', 'frost', 'nova'] },
    cimetiere: { label: 'Roi des morts', icon: '💀', draw: 'sorcier', scale: 1.35, hue: -150, speed: 88, radius: 34, attacks: ['blink', 'raise'] },
    champs: { label: 'Grignotor doré', icon: '💰', draw: 'mimic', scale: 1.4, hue: 15, speed: 96, radius: 40, attacks: ['leap', 'coins', 'leap'] },
    volcan: { label: 'Pyrax l\'Ancien', icon: '🔥', draw: 'dragon', scale: 1.2, hue: -25, speed: 92, radius: 44, attacks: ['fan', 'meteor'] },
    ruines: { label: 'Colosse des ruines', icon: '🗿', draw: 'troll', scale: 1.4, hue: 0, gray: true, speed: 78, radius: 46, attacks: ['quake', 'rocks'] },
    // Ether et Lilith reprennent les attaques de leur boss du Survivor (mains spectrales et intangibilité, hurlement,
    // chaînes ; cartes, disparition puis bond) ; Ether esquive aussi une partie des coups (dodge).
    marais: { label: 'Ether des brumes', icon: '👻', draw: 'ether', scale: 1.3, hue: 0, speed: 90, radius: 38, attacks: ['hands', 'wail', 'chains'], ghost: 3, dodge: 0.2 },
    prairie: { label: 'Lilith des prés', icon: '😼', draw: 'lilith', scale: 1.35, hue: 0, speed: 104, radius: 34, attacks: ['cards', 'pounce', 'cards', 'pounce'] },
  };
  // Difficulté de la vague n (1, 2, …) : vie et dégâts des ennemis, nombre d'ennemis à l'écran.
  function survivorWave(n) {
    const k = Math.max(0, n - 1);
    return {
      hp: 1 + 0.2 * k + 0.014 * k * k,
      damage: 0.8 + 0.08 * k,
      target: Math.min(SURVIVOR.maxEnemies, Math.round(12 + 7 * k + 0.32 * k * k)),
      spawnPerSec: 2.5 + 1 * k,
    };
  }
  function survivorBoss(n) {
    if (n % SURVIVOR.bossEvery) return null;
    const i = n / SURVIVOR.bossEvery - 1;
    const kind = SURVIVOR_BOSS_ORDER[i % SURVIVOR_BOSS_ORDER.length];
    const cycle = Math.floor(i / SURVIVOR_BOSS_ORDER.length);
    const w = survivorWave(n);
    return { kind, hp: Math.round(SURVIVOR_BOSSES[kind].hp * w.hp * (1 + cycle)), damage: SURVIVOR_BOSSES[kind].damage * w.damage };
  }
  // XP pour passer du niveau L au suivant.
  function survivorXpToNext(level) {
    return Math.round(4 + (level - 1) * 3.5 + Math.pow(Math.max(0, level - 12), 1.6) * 3);
  }
  // Armes : stats de base puis ce que chaque niveau ajoute (niveau 1 à 8).
  // damage, cooldown (s), area (×), amount (projectiles), pierce, speed (px/s), duration (s), range (px).
  const SURVIVOR_WEAPONS = {
    epee: {
      label: 'Épée', icon: '⚔️', color: '#e8e8f0', desc: 'Taillade devant toi à courte portée.',
      base: { damage: 15, cooldown: 1.15, area: 1, amount: 1, range: 125, width: 72 },
      levels: [{ amount: 1 }, { damage: 6 }, { area: 0.15 }, { damage: 6 }, { area: 0.15 }, { damage: 8 }, { damage: 10, cooldown: -0.2 }],
    },
    dagues: {
      label: 'Dagues', icon: '🗡️', color: '#cfd8e8', desc: 'Lance une volée de dagues tout autour de toi.',
      // Renforcées : 3 dagues dès le niveau 1 (10 au niveau 8), lancées en cercle autour du joueur
      base: { damage: 9, cooldown: 1, amount: 3, pierce: 1, speed: 620, duration: 1.1 },
      levels: [{ amount: 1 }, { damage: 4 }, { amount: 2 }, { pierce: 1 }, { amount: 2 }, { damage: 5 }, { amount: 2, pierce: 1 }],
    },
    baguette: {
      label: 'Baguette magique', icon: '🪄', color: '#b98cff', desc: 'Un trait magique vers l\'ennemi le plus proche.',
      base: { damage: 11, cooldown: 1.2, amount: 1, pierce: 1, speed: 400, duration: 2.2 },
      levels: [{ amount: 1 }, { cooldown: -0.2 }, { amount: 1 }, { damage: 6 }, { amount: 1 }, { pierce: 1 }, { damage: 8 }],
    },
    aura: {
      label: 'Aura de feu', icon: '🔥', color: '#ff7a1f', desc: 'Brûle les ennemis tout autour de toi.',
      base: { damage: 5, cooldown: 0.55, area: 1, range: 72 },
      levels: [{ area: 0.2 }, { damage: 2 }, { cooldown: -0.08 }, { area: 0.2 }, { damage: 3 }, { area: 0.2 }, { damage: 4 }],
    },
    hache: {
      label: 'Hache', icon: '🪓', color: '#c8a070', desc: 'Lancée en l\'air, elle retombe en traversant tout.',
      base: { damage: 24, cooldown: 1.7, amount: 1, area: 1, speed: 520, duration: 1.6 },
      levels: [{ amount: 1 }, { damage: 10 }, { area: 0.2 }, { amount: 1 }, { damage: 10 }, { cooldown: -0.3 }, { amount: 1, damage: 12 }],
    },
    foudre: {
      label: 'Foudre', icon: '⚡', color: '#ffe63c', desc: 'Frappe des ennemis au hasard autour de toi.',
      base: { damage: 26, cooldown: 2.4, amount: 2, area: 1, range: 52 },
      levels: [{ amount: 1 }, { damage: 10 }, { area: 0.25 }, { amount: 1 }, { cooldown: -0.4 }, { damage: 14 }, { amount: 2 }],
    },
    orbes: {
      label: 'Orbes gardiens', icon: '🔮', color: '#5fd3ff', desc: 'Des orbes tournent autour de toi un moment.',
      base: { damage: 10, cooldown: 3.2, amount: 2, area: 1, speed: 3.2, duration: 3, range: 92 },
      levels: [{ amount: 1 }, { speed: 0.6, damage: 4 }, { duration: 0.8 }, { amount: 1 }, { damage: 6 }, { area: 0.25, duration: 0.8 }, { amount: 1, damage: 6 }],
    },
    fiole: {
      label: 'Fiole d\'acide', icon: '🧪', color: '#7cff4f', desc: 'Une flaque d\'acide qui ronge ceux qui marchent dedans.',
      base: { damage: 7, cooldown: 3, amount: 1, area: 1, duration: 2.6, range: 64 },
      levels: [{ amount: 1 }, { damage: 3 }, { area: 0.2 }, { duration: 0.8 }, { amount: 1 }, { damage: 4 }, { area: 0.25, amount: 1 }],
    },
    // Armes secrètes : elles ne s'achètent pas, elles se débloquent en remplissant un objectif sur plusieurs parties (SURVIVOR_SECRETS)
    boomerang: {
      label: 'Boomerang', icon: '🪃', color: '#e0a060', desc: 'Lancé vers l\'ennemi le plus proche, il revient en traversant tout.', secret: true,
      base: { damage: 18, cooldown: 1.5, amount: 1, area: 1, pierce: 99, speed: 540, duration: 1.4 },
      levels: [{ amount: 1 }, { damage: 7 }, { area: 0.2 }, { amount: 1 }, { damage: 8 }, { cooldown: -0.3 }, { amount: 1, damage: 10 }],
    },
    faux: {
      label: 'Faux lunaire', icon: '🌙', color: '#d8d0ff', desc: 'Des faux spectrales fauchent tout autour de toi en un éclair.', secret: true,
      base: { damage: 30, cooldown: 2.4, amount: 1, area: 1, speed: 7, duration: 0.9, range: 150 },
      levels: [{ amount: 1 }, { damage: 10 }, { area: 0.2 }, { duration: 0.3 }, { damage: 12 }, { cooldown: -0.4 }, { amount: 1, damage: 14 }],
    },
    etoiles: {
      label: 'Pluie d\'étoiles', icon: '🌠', color: '#ffe680', desc: 'Des étoiles filantes s\'écrasent sur les ennemis autour de toi.', secret: true,
      base: { damage: 34, cooldown: 2.2, amount: 3, area: 1, range: 70 },
      levels: [{ amount: 1 }, { damage: 10 }, { area: 0.2 }, { amount: 1 }, { damage: 12 }, { cooldown: -0.4 }, { amount: 2 }],
    },
  };
  // Armes secrètes : objectif cumulé sur toutes les parties (progression dans character.survivor.secrets)
  const SURVIVOR_SECRETS = {
    boomerang: { goal: 15, metric: 'legends', text: 'Vaincre 15 gardiens légendaires' },
    faux: { goal: 30, metric: 'carts', text: 'Détruire 30 chariots dorés' },
    etoiles: { goal: 50, metric: 'curses', text: 'Activer 50 sanctuaires maudits' },
  };
  // Défis du jour : 3 tirés chaque jour (heure de Paris, les mêmes pour tout le monde), à réussir en une seule partie.
  const SURVIVOR_CHALLENGE_REWARD = 10; // émeraudes par défi réussi
  const SURVIVOR_CHALLENGES = {
    kills500: { text: 'Vaincre 500 monstres', metric: 'kills', goal: 500 },
    wave10: { text: 'Atteindre la vague 10', metric: 'wave', goal: 10 },
    wave15: { text: 'Atteindre la vague 15', metric: 'wave', goal: 15 },
    boss2: { text: 'Vaincre 2 boss', metric: 'bosses', goal: 2 },
    treasure2: { text: 'Ouvrir 2 trésors gardés', metric: 'treasures', goal: 2 },
    shards4: { text: 'Ramasser 4 éclats d\'émeraude', metric: 'shards', goal: 4 },
    altars3: { text: 'Recevoir 3 bénédictions d\'autel', metric: 'altars', goal: 3 },
    curse2: { text: 'Activer 2 sanctuaires maudits', metric: 'curses', goal: 2 },
    cart1: { text: 'Détruire un chariot doré', metric: 'carts', goal: 1 },
    legend1: { text: 'Vaincre un gardien légendaire', metric: 'legends', goal: 1 },
    evo1: { text: 'Faire évoluer une arme', metric: 'evos', goal: 1 },
    night1: { text: 'Survivre à une nuit entière', metric: 'nights', goal: 1 },
    level20: { text: 'Atteindre le niveau 20', metric: 'level', goal: 20 },
    bomb1: { text: 'Faire exploser une bombe', metric: 'bombs', goal: 1 },
  };
  // Les 3 défis d'un jour (« AAAA-MM-JJ ») : tirage fixe à partir de la date
  function survivorChallengesOf(day) {
    const ids = Object.keys(SURVIVOR_CHALLENGES);
    let seed = 0;
    for (const ch of String(day)) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
    const out = [];
    for (let k = 0; out.length < 3 && k < 50; k++) {
      const id = ids[Math.floor(survivorHash(seed, k, 91) * ids.length)];
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }
  // Valeur d'une mesure (défis du jour, armes secrètes) pour un résultat de partie
  function survivorMetric(r, metric) {
    const f = r.found || {};
    switch (metric) {
      case 'legends': return (r.legends || []).length;
      case 'evos': return (r.evos || []).length;
      case 'treasures': case 'shards': case 'altars': case 'carts': case 'nights': case 'bombs': return f[metric] || 0;
      case 'curses': return r.curses || 0;
      default: return r[metric] || 0;
    }
  }
  const SURVIVOR_WEAPON_MAX = 8;
  // Stats d'une arme à un niveau donné.
  function survivorWeaponStats(id, level) {
    const W = SURVIVOR_WEAPONS[id];
    const s = { ...W.base };
    for (let i = 0; i < Math.min(level, SURVIVOR_WEAPON_MAX) - 1; i++) {
      for (const [k, v] of Object.entries(W.levels[i])) s[k] = Math.round(((s[k] || 0) + v) * 1000) / 1000;
    }
    return s;
  }
  // Évolutions : une arme au niveau 8 + l'objet indiqué → au prochain coffre (élite, boss, trésor, gardien), elle se
  // transforme en version surpuissante (stats fixes, nouveau comportement). Les stats du joueur (zone, projectiles…) s'appliquent toujours.
  const SURVIVOR_EVOLUTIONS = {
    epee: { label: 'Lame du Héros', passive: 'gant', color: '#ffd34a', desc: 'Une taillade dorée tout autour de toi, qui repousse tout.',
      stats: { damage: 60, cooldown: 0.85, area: 1, amount: 1, range: 165 } },
    dagues: { label: 'Tempête de lames', passive: 'bottes', color: '#9fe8ff', desc: '12 dagues qui partent en cercle et reviennent en traversant tout.',
      stats: { damage: 22, cooldown: 0.75, amount: 12, pierce: 6, speed: 700, duration: 1.2 } },
    baguette: { label: 'Sceptre des arcanes', passive: 'grimoire', color: '#c79bff', desc: 'Des traits qui explosent à chaque impact.',
      stats: { damage: 30, cooldown: 0.75, amount: 5, pierce: 2, speed: 520, duration: 2.4, blast: 85 } },
    aura: { label: 'Sanctuaire ardent', passive: 'coeur', color: '#fff0a0', desc: 'Une aura sacrée, plus grande, qui te soigne à chaque ennemi brûlé.',
      stats: { damage: 18, cooldown: 0.4, area: 1, range: 155, heal: 0.6 } },
    hache: { label: 'Hache du Titan', passive: 'armure', color: '#ff8a3d', desc: 'D\'énormes haches en éventail qui font trembler le sol en retombant.',
      stats: { damage: 70, cooldown: 1.3, amount: 4, area: 1.8, speed: 600, duration: 1.7, quake: 115 } },
    foudre: { label: 'Couronne d\'orage', passive: 'couronne', color: '#fff36b', desc: 'Chaque éclair rebondit sur 3 ennemis voisins.',
      stats: { damage: 55, cooldown: 1.5, amount: 6, area: 1, range: 80, chain: 3 } },
    orbes: { label: 'Anneau éternel', passive: 'sablier', color: '#a8f0ff', desc: 'Deux anneaux d\'orbes qui ne s\'arrêtent jamais de tourner.',
      stats: { damage: 30, cooldown: 1, amount: 6, area: 1.3, speed: 3.6, duration: 1, range: 100, always: true } },
    fiole: { label: 'Marée d\'acide', passive: 'cristal', color: '#4fffc0', desc: 'Des flaques géantes qui ralentissent, et une traînée d\'acide derrière toi.',
      stats: { damage: 15, cooldown: 1.6, amount: 3, area: 1.6, duration: 5, range: 64, slow: 0.4 } },
  };
  function survivorEvoReady(weapons, passives) {
    return weapons.filter((w) => !w.evo && w.level >= SURVIVOR_WEAPON_MAX && SURVIVOR_EVOLUTIONS[w.id] && (passives[SURVIVOR_EVOLUTIONS[w.id].passive] || 0) > 0).map((w) => w.id);
  }
  // Ce que gagne une arme en passant au niveau `level` (2 à 8), en texte.
  const SV_STAT_TEXT = {
    damage: (v) => `+${v} dégâts`, cooldown: (v) => `${String(v).replace('.', ',')} s de recharge`, area: (v) => `+${Math.round(v * 100)} % de zone`,
    amount: (v) => `+${v} projectile${v > 1 ? 's' : ''}`, pierce: (v) => `+${v} perforation`, speed: (v) => `+${v} de vitesse`,
    duration: (v) => `+${String(v).replace('.', ',')} s de durée`,
  };
  function survivorLevelText(id, level) {
    const W = SURVIVOR_WEAPONS[id];
    if (level <= 1) return W.desc;
    return Object.entries(W.levels[level - 2]).map(([k, v]) => (SV_STAT_TEXT[k] ? SV_STAT_TEXT[k](v) : '')).join(', ');
  }
  // Objets passifs : chaque exemplaire ajoute son effet (5 au plus, 2 pour le Duplicateur).
  const SURVIVOR_PASSIVES = {
    coeur: { label: 'Cœur robuste', icon: '❤️', max: 5, add: { maxHp: 20 }, desc: '+20 PV max' },
    armure: { label: 'Armure', icon: '🛡️', max: 5, add: { armor: 1 }, desc: '−1 dégât subi par coup' },
    bottes: { label: 'Bottes ailées', icon: '👢', max: 5, add: { speed: 0.08 }, desc: '+8 % de vitesse', mult: ['speed'] },
    gant: { label: 'Gantelet de force', icon: '🥊', max: 5, add: { damage: 0.1 }, desc: '+10 % de dégâts' },
    grimoire: { label: 'Grimoire', icon: '📕', max: 5, add: { cooldown: -0.07 }, desc: '−7 % de recharge' },
    cristal: { label: 'Cristal d\'envergure', icon: '💠', max: 5, add: { area: 0.1 }, desc: '+10 % de zone' },
    aimant: { label: 'Aimant', icon: '🧲', max: 5, add: { magnet: 0.3 }, desc: '+30 % de rayon de ramassage', mult: ['magnet'] },
    trefle: { label: 'Trèfle', icon: '🍀', max: 5, add: { crit: 0.05, luck: 10 }, desc: '+5 % de coups critiques (×2), plus de choix' },
    couronne: { label: 'Couronne', icon: '👑', max: 5, add: { xp: 0.08 }, desc: '+8 % d\'expérience' },
    pomme: { label: 'Pomme dorée', icon: '🍎', max: 5, add: { regen: 0.4 }, desc: '+0,4 PV par seconde' },
    duplicateur: { label: 'Duplicateur', icon: '➕', max: 2, add: { amount: 1 }, desc: '+1 projectile pour toutes les armes' },
    cape: { label: 'Cape d\'ombre', icon: '🧥', max: 5, add: { dodge: 0.05 }, desc: '+5 % de chances d\'esquiver un coup' },
    epines: { label: 'Armure d\'épines', icon: '🌵', max: 5, add: { thorns: 12 }, desc: 'renvoie 12 dégâts à l\'ennemi qui te touche' },
    croc: { label: 'Croc de vampire', icon: '🦷', max: 5, add: { lifeKill: 0.3 }, desc: '+0,3 PV par monstre tué' },
    sablier: { label: 'Sablier', icon: '⏳', max: 5, add: { duration: 0.12 }, desc: '+12 % de durée des projectiles, orbes et flaques' },
    plume: { label: 'Plume du vent', icon: '🪶', max: 5, add: { shotSpeed: 0.12 }, desc: '+12 % de vitesse des projectiles' },
    oeil: { label: 'Œil de faucon', icon: '👁️', max: 5, add: { critMult: 0.25 }, desc: 'coups critiques +25 % plus forts' },
    bouclier: { label: 'Bouclier runique', icon: '🔰', max: 5, add: { shield: 1 }, desc: 'bloque un coup, puis se recharge (15 s, −2 s par niveau)' },
    bourse: { label: 'Bourse de gemmes', icon: '💰', max: 5, add: { greed: 0.06 }, desc: '+6 % d\'émeraudes en fin de partie' },
    boussole: { label: 'Boussole', icon: '🧭', max: 3, add: { explore: 1 }, desc: 'bénédictions d\'autel +25 % plus longues, autels rechargés 15 % plus vite' },
    cor: { label: 'Cor de guerre', icon: '📯', max: 5, add: { bossDmg: 0.12 }, desc: '+12 % de dégâts contre les élites et les boss' },
    gourde: { label: 'Gourde de soin', icon: '🧪', max: 5, add: { healMult: 0.2 }, desc: '+20 % de soins (régénération, poulet, autels, croc)' },
    talisman: { label: 'Talisman du vent', icon: '🌀', max: 3, add: { knockback: 0.35 }, desc: '+35 % de recul des ennemis touchés' },
    givre: { label: 'Rune de givre', icon: '🧊', max: 5, add: { chill: 0.08 }, desc: 'les ennemis touchés sont ralentis de 8 % pendant 1 s' },
    tome: { label: 'Tome des possibles', icon: '📘', max: 3, add: { rerolls: 1 }, desc: '+1 relance des choix de niveau' },
  };
  // Méta-progression (émeraudes) : améliorations permanentes des stats de départ du Survivor uniquement.
  // Prix du niveau L+1 : arrondi(base × hausse^L), arrondi à la dizaine.
  const SURVIVOR_META = {
    vitalite: { label: 'Vitalité', icon: '❤️', max: 10, add: { maxHp: 10 }, desc: '+10 PV max', base: 120, growth: 1.75 },
    puissance: { label: 'Puissance', icon: '💪', max: 10, add: { damage: 0.05 }, desc: '+5 % de dégâts', base: 150, growth: 1.75 },
    carapace: { label: 'Carapace', icon: '🛡️', max: 5, add: { armor: 1 }, desc: '−1 dégât subi par coup', base: 400, growth: 2.2 },
    hate: { label: 'Hâte', icon: '⏱️', max: 5, add: { cooldown: -0.03 }, desc: '−3 % de recharge', base: 350, growth: 2.1 },
    celerite: { label: 'Célérité', icon: '👟', max: 5, add: { speed: 0.04 }, desc: '+4 % de vitesse', base: 250, growth: 2 },
    envergure: { label: 'Envergure', icon: '💠', max: 5, add: { area: 0.05 }, desc: '+5 % de zone', base: 300, growth: 2 },
    attraction: { label: 'Attraction', icon: '🧲', max: 5, add: { magnet: 0.15 }, desc: '+15 % de rayon de ramassage', base: 150, growth: 1.9 },
    croissance: { label: 'Croissance', icon: '📈', max: 5, add: { xp: 0.05 }, desc: '+5 % d\'expérience', base: 300, growth: 2.1 },
    recuperation: { label: 'Récupération', icon: '🍎', max: 5, add: { regen: 0.15 }, desc: '+0,15 PV par seconde', base: 300, growth: 2.1 },
    fortune: { label: 'Fortune', icon: '🍀', max: 5, add: { crit: 0.02, luck: 5 }, desc: '+2 % de critiques, plus de choix', base: 300, growth: 2.1 },
    avidite: { label: 'Avidité', icon: '💎', max: 5, add: { greed: 0.1 }, desc: '+10 % d\'émeraudes gagnées', base: 600, growth: 2.3 },
    relance: { label: 'Relance', icon: '🎲', max: 3, add: { rerolls: 1 }, desc: '+1 relance des choix par partie', base: 2500, growth: 3 },
    resurrection: { label: 'Seconde vie', icon: '👼', max: 1, add: { revivals: 1 }, desc: 'Une résurrection par partie (50 % de vie)', base: 40000, growth: 1 },
  };
  // Méta-progression à −60 % : tous les prix (améliorations, déblocages, armes de départ) × 0,4
  const SURVIVOR_PRICE_MULT = 0.4;
  function survivorMetaCost(id, level) {
    const M = SURVIVOR_META[id];
    if (!M || level >= M.max) return null;
    return Math.round((M.base * Math.pow(M.growth, level) * SURVIVOR_PRICE_MULT) / 10) * 10;
  }
  // Armes et objets à débloquer (émeraudes). Sans déblocage, ils ne sortent pas dans les choix de montée de niveau.
  // `starter` : prix pour pouvoir commencer la partie avec cette arme (une fois débloquée).
  const SURVIVOR_UNLOCKS = {
    weapons: {
      epee: { price: 0, starter: 0 },
      dagues: { price: 0, starter: 2500 },
      baguette: { price: 0, starter: 4000 },
      aura: { price: 3000, starter: 8000 },
      hache: { price: 6000, starter: 12000 },
      foudre: { price: 10000, starter: 18000 },
      orbes: { price: 15000, starter: 25000 },
      fiole: { price: 22000, starter: 35000 },
      // Armes secrètes : pas de prix, l'objectif les débloque (puis on peut payer pour commencer avec)
      boomerang: { price: null, starter: 20000 },
      faux: { price: null, starter: 20000 },
      etoiles: { price: null, starter: 20000 },
    },
    passives: {
      coeur: 0, bottes: 0, gant: 0, aimant: 0, pomme: 0,
      armure: 1500, trefle: 2500, cristal: 3000, grimoire: 4000, couronne: 5000, duplicateur: 30000,
      talisman: 6000, cape: 7000, gourde: 7500, croc: 8500, epines: 9000, plume: 9500, sablier: 10000, boussole: 11000,
      cor: 13000, oeil: 15000, bouclier: 17000, givre: 19000, bourse: 22000, tome: 26000,
    },
  };
  // Prix ci-dessus avant la baisse : × SURVIVOR_PRICE_MULT, arrondis à 50 émeraudes (les gratuits restent gratuits)
  {
    const cut = (v) => (v ? Math.round((v * SURVIVOR_PRICE_MULT) / 50) * 50 : v);
    for (const w of Object.values(SURVIVOR_UNLOCKS.weapons)) { w.price = cut(w.price); w.starter = cut(w.starter); }
    for (const id of Object.keys(SURVIVOR_UNLOCKS.passives)) SURVIVOR_UNLOCKS.passives[id] = cut(SURVIVOR_UNLOCKS.passives[id]);
  }
  // Stats d'une partie : base + méta-progression + objets ramassés.
  function survivorStats(meta = {}, passives = {}) {
    const s = { ...SURVIVOR.player };
    const add = (fx, n) => { for (const [k, v] of Object.entries(fx)) s[k] = (s[k] || 0) + v * n; };
    const pct = { speed: 0, magnet: 0 }; // en % de la base
    for (const [id, n] of Object.entries(meta)) {
      const M = SURVIVOR_META[id];
      if (!M || !n) continue;
      for (const [k, v] of Object.entries(M.add)) { if (k in pct) pct[k] += v * n; else s[k] += v * n; }
    }
    for (const [id, n] of Object.entries(passives)) {
      const P = SURVIVOR_PASSIVES[id];
      if (!P || !n) continue;
      for (const [k, v] of Object.entries(P.add)) { if (k in pct) pct[k] += v * n; else add({ [k]: v }, n); }
    }
    s.speed = SURVIVOR.player.speed * (1 + pct.speed);
    s.magnet = SURVIVOR.player.magnet * (1 + pct.magnet);
    s.cooldown = Math.max(0.4, s.cooldown);
    s.dodge = Math.min(0.4, s.dodge);
    return s;
  }
  // Score : temps de survie, monstres et boss tués.
  function survivorScore(r) {
    return Math.floor(r.time) * 10 + (r.kills || 0) + (r.bosses || 0) * 1000;
  }
  // Émeraudes gagnées à la fin d'une partie (avant le bonus d'Avidité).
  function survivorEmeralds(r) {
    const w = Math.max(0, (r.wave || 1) - 1);
    return Math.floor((w * (w + 9)) / 4) + (r.bosses || 0) * 10 + Math.floor((r.kills || 0) / 100);
  }
  // Jour (heure de Paris, « AAAA-MM-JJ ») : la récompense de la vague 30 revient chaque jour.
  function parisDay(ts = Date.now()) {
    try { return new Date(ts).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' }); } catch (e) { return new Date(ts).toISOString().slice(0, 10); }
  }

  // ---------- Maison (Housing) ----------
  // Chaque joueur a sa maison : une façade à personnaliser et une pièce où il place ses meubles (payés en émeraudes).
  // Le niveau de décoration (points de déco des meubles posés et des options) remplit la boîte aux lettres.
  const HOUSING = {
    sizes: {
      studio: { label: 'Studio', cols: 9, rows: 6, price: 0 },
      maison: { label: 'Maison', cols: 13, rows: 8, price: 12000 },
      manoir: { label: 'Manoir', cols: 17, rows: 10, price: 90000 },
    },
    sizeOrder: ['studio', 'maison', 'manoir'],
    mailLogMax: 30, // ouvertures de la boîte aux lettres gardées dans l'historique
    maxLevel: 20,
    mailbox: { everyH: 6, max: 4 },
    listMax: 40,
  };
  // Meubles : cat, prix (émeraudes), taille en cases (w × h), points de déco ; wall : accroché au mur ; rug : tapis (sous les meubles).
  const FURNITURE_CATS = {
    assises: 'Assises', tables: 'Tables', lits: 'Lits', rangements: 'Rangements', lumieres: 'Lumières', plantes: 'Plantes',
    tapis: 'Tapis', mural: 'Décoration murale', loisirs: 'Loisirs', prestige: 'Prestige',
  };
  const FURNITURE = {
    tabouret: { label: 'Tabouret', cat: 'assises', price: 250, w: 1, h: 1, deco: 1 },
    chaise: { label: 'Chaise en bois', cat: 'assises', price: 450, w: 1, h: 1, deco: 2 },
    pouf: { label: 'Pouf moelleux', cat: 'assises', price: 800, w: 1, h: 1, deco: 3 },
    fauteuil: { label: 'Fauteuil club', cat: 'assises', price: 1800, w: 1, h: 1, deco: 6 },
    canape: { label: 'Canapé', cat: 'assises', price: 4200, w: 2, h: 1, deco: 13 },
    trone: { label: 'Trône royal', cat: 'assises', price: 45000, w: 1, h: 1, deco: 85 },
    table_basse: { label: 'Table basse', cat: 'tables', price: 1000, w: 2, h: 1, deco: 4 },
    table_ronde: { label: 'Guéridon', cat: 'tables', price: 1400, w: 1, h: 1, deco: 5 },
    table: { label: 'Grande table', cat: 'tables', price: 2200, w: 2, h: 1, deco: 8 },
    bureau: { label: 'Bureau d\'aventurier', cat: 'tables', price: 3400, w: 2, h: 1, deco: 11 },
    lit: { label: 'Lit simple', cat: 'lits', price: 3000, w: 1, h: 2, deco: 10 },
    lit_double: { label: 'Lit double', cat: 'lits', price: 7500, w: 2, h: 2, deco: 20 },
    lit_baldaquin: { label: 'Lit à baldaquin', cat: 'lits', price: 24000, w: 2, h: 2, deco: 50 },
    coffre: { label: 'Coffre en bois', cat: 'rangements', price: 1100, w: 1, h: 1, deco: 4 },
    commode: { label: 'Commode', cat: 'rangements', price: 2600, w: 1, h: 1, deco: 9 },
    armoire: { label: 'Armoire', cat: 'rangements', price: 4200, w: 1, h: 1, deco: 13 },
    bibliotheque: { label: 'Bibliothèque', cat: 'rangements', price: 6000, w: 2, h: 1, deco: 17 },
    coffre_or: { label: 'Coffre au trésor', cat: 'rangements', price: 30000, w: 1, h: 1, deco: 60 },
    bougeoir: { label: 'Bougeoir', cat: 'lumieres', price: 400, w: 1, h: 1, deco: 2 },
    lampe: { label: 'Lampe de chevet', cat: 'lumieres', price: 1500, w: 1, h: 1, deco: 5 },
    lampadaire: { label: 'Lampadaire', cat: 'lumieres', price: 2800, w: 1, h: 1, deco: 9 },
    brasero: { label: 'Brasero', cat: 'lumieres', price: 7000, w: 1, h: 1, deco: 18 },
    plante: { label: 'Plante en pot', cat: 'plantes', price: 600, w: 1, h: 1, deco: 2 },
    cactus: { label: 'Cactus', cat: 'plantes', price: 850, w: 1, h: 1, deco: 3 },
    bonsai: { label: 'Bonsaï', cat: 'plantes', price: 3800, w: 1, h: 1, deco: 11 },
    palmier: { label: 'Palmier', cat: 'plantes', price: 8000, w: 1, h: 1, deco: 19 },
    cerisier: { label: 'Cerisier en fleurs', cat: 'plantes', price: 22000, w: 2, h: 2, deco: 45 },
    tapis: { label: 'Tapis', cat: 'tapis', price: 1400, w: 2, h: 1, deco: 4, rug: true },
    tapis_rond: { label: 'Tapis rond', cat: 'tapis', price: 3000, w: 2, h: 2, deco: 9, rug: true },
    tapis_royal: { label: 'Tapis royal', cat: 'tapis', price: 14000, w: 3, h: 2, deco: 30, rug: true },
    tableau: { label: 'Tableau', cat: 'mural', price: 1800, w: 1, h: 1, deco: 6, wall: true },
    etagere: { label: 'Étagère', cat: 'mural', price: 1900, w: 1, h: 1, deco: 6, wall: true },
    horloge: { label: 'Horloge', cat: 'mural', price: 3000, w: 1, h: 1, deco: 9, wall: true },
    banniere: { label: 'Bannière Zer0Loot', cat: 'mural', price: 2800, w: 1, h: 1, deco: 8, wall: true },
    miroir: { label: 'Miroir doré', cat: 'mural', price: 3800, w: 1, h: 1, deco: 11, wall: true },
    cheminee: { label: 'Cheminée', cat: 'mural', price: 11000, w: 2, h: 1, deco: 25, wall: true },
    vitrail: { label: 'Vitrail', cat: 'mural', price: 10000, w: 2, h: 1, deco: 24, wall: true },
    trophee: { label: 'Trophée de dragon', cat: 'mural', price: 18000, w: 1, h: 1, deco: 36, wall: true },
    aquarium: { label: 'Aquarium', cat: 'loisirs', price: 9500, w: 2, h: 1, deco: 22 },
    jukebox: { label: 'Juke-box', cat: 'loisirs', price: 12000, w: 1, h: 1, deco: 26 },
    arcade: { label: 'Borne d\'arcade', cat: 'loisirs', price: 14000, w: 1, h: 1, deco: 28 },
    machine_sous: { label: 'Machine à sous de Pyrax', cat: 'loisirs', price: 19000, w: 1, h: 1, deco: 36 },
    billard: { label: 'Billard', cat: 'loisirs', price: 26000, w: 3, h: 2, deco: 48 },
    piano: { label: 'Piano à queue', cat: 'prestige', price: 40000, w: 2, h: 2, deco: 75 },
    statue_troll: { label: 'Statue de Grokk', cat: 'prestige', price: 35000, w: 1, h: 1, deco: 65 },
    fontaine: { label: 'Fontaine', cat: 'prestige', price: 60000, w: 2, h: 2, deco: 100 },
    statue_dragon: { label: 'Statue dorée de Pyrax', cat: 'prestige', price: 75000, w: 2, h: 2, deco: 120 },
  };
  // Façade et intérieur : options par partie (la première est gratuite) ; deco = points de déco.
  const HOUSE_PARTS = {
    murs: { label: 'Murs', zone: 'ext', options: {
      blanc: { label: 'Crépi blanc', price: 0, color: '#efe9dc' }, creme: { label: 'Crème', price: 900, color: '#f3dfb4' },
      rose: { label: 'Rose bonbon', price: 2500, color: '#f2b6c6' }, bleu: { label: 'Bleu lagon', price: 2500, color: '#a9d4ec' },
      bois: { label: 'Rondins', price: 4500, color: '#a46a3b' }, brique: { label: 'Briques', price: 3500, color: '#b4553c' },
      pierre: { label: 'Pierre', price: 7000, color: '#9a9690' }, marbre: { label: 'Marbre', price: 30000, color: '#f4f2ef' } } },
    toit: { label: 'Toit', zone: 'ext', options: {
      tuiles: { label: 'Tuiles', price: 0, color: '#b8452e' }, ardoise: { label: 'Ardoise', price: 3500, color: '#4a5263' },
      chaume: { label: 'Chaume', price: 3000, color: '#c9a24e' }, vert: { label: 'Tuiles vertes', price: 4000, color: '#3e8a55' },
      cuivre: { label: 'Cuivre', price: 12000, color: '#3fa58f' }, pagode: { label: 'Pagode', price: 22000, color: '#b11e2e' },
      or: { label: 'Toit doré', price: 60000, color: '#e8b923' } } },
    fenetres: { label: 'Fenêtres', zone: 'ext', options: {
      simples: { label: 'Simples', price: 0 }, volets: { label: 'À volets', price: 1800 }, rondes: { label: 'Rondes', price: 4500 },
      fleuries: { label: 'Jardinières', price: 6000 }, vitraux: { label: 'Vitraux', price: 15000 } } },
    porte: { label: 'Porte', zone: 'ext', options: {
      bois: { label: 'Bois', price: 0, color: '#7a4a24' }, rouge: { label: 'Rouge', price: 1500, color: '#b3262e' },
      bleue: { label: 'Bleue', price: 1500, color: '#2f5fa8' }, arche: { label: 'En arche', price: 9000, color: '#5a3416' },
      doree: { label: 'Dorée', price: 35000, color: '#e8b923' } } },
    jardin: { label: 'Jardin', zone: 'ext', options: {
      aucun: { label: 'Pelouse', price: 0 }, fleurs: { label: 'Parterre de fleurs', price: 1800 }, haie: { label: 'Haie taillée', price: 3500 },
      lanternes: { label: 'Lanternes', price: 7000 }, cerisier: { label: 'Cerisier', price: 18000 }, fontaine: { label: 'Fontaine', price: 25000 } } },
    papier: { label: 'Papier peint', zone: 'int', options: {
      beige: { label: 'Beige', price: 0, color: '#e9dcc2' }, rayures: { label: 'Rayures', price: 1400, color: '#d8c3e8' },
      fleurs: { label: 'Fleuri', price: 2800, color: '#f2d7d7' }, bois: { label: 'Lambris', price: 4000, color: '#a67547' },
      pierre: { label: 'Pierre', price: 5500, color: '#9c9890' }, etoiles: { label: 'Nuit étoilée', price: 10000, color: '#26214a' },
      royal: { label: 'Royal', price: 18000, color: '#7a1f3d' } } },
    sol: { label: 'Sol', zone: 'int', options: {
      parquet: { label: 'Parquet', price: 0, color: '#b98a5a' }, carrelage: { label: 'Carrelage', price: 1800, color: '#e6e2da' },
      moquette: { label: 'Moquette', price: 3000, color: '#6a5a9a' }, damier: { label: 'Damier', price: 3500, color: '#f0f0f0' },
      herbe: { label: 'Gazon', price: 5000, color: '#6bb35a' }, marbre: { label: 'Marbre', price: 15000, color: '#efeae4' } } },
  };
  const partDeco = (price) => Math.round(price / 350);
  // Points de déco : meubles posés + options choisies.
  function houseDeco(house) {
    let pts = 0;
    for (const p of (house && house.placed) || []) pts += (FURNITURE[p.id] && FURNITURE[p.id].deco) || 0;
    for (const [part, id] of Object.entries((house && house.style) || {})) {
      const o = HOUSE_PARTS[part] && HOUSE_PARTS[part].options[id];
      if (o) pts += partDeco(o.price);
    }
    pts += { studio: 0, maison: 40, manoir: 160 }[(house && house.size) || 'studio'] || 0;
    return pts;
  }
  // Points nécessaires pour le niveau n : 20 × n^1,7 (arrondi à 5).
  const houseLevelPoints = (n) => (n <= 0 ? 0 : Math.round((20 * Math.pow(n, 1.7)) / 5) * 5);
  function houseLevel(points) {
    let level = 0;
    while (level < HOUSING.maxLevel && points >= houseLevelPoints(level + 1)) level += 1;
    return { level, points, cur: houseLevelPoints(level), next: level < HOUSING.maxLevel ? houseLevelPoints(level + 1) : null };
  }
  // Boîte aux lettres : un courrier toutes les 6 h (4 en attente au plus), contenu selon le niveau de déco.
  function houseMailDue(mailAt, now = Date.now()) {
    return Math.max(0, Math.min(HOUSING.mailbox.max, Math.floor((now - mailAt) / (HOUSING.mailbox.everyH * 3600 * 1000))));
  }
  // Contenu d'un courrier selon le niveau de décoration. chests : coffres en moyenne (partie entière garantie,
  // le reste est une chance) ; keyChance / potionChance : chances d'une Clé de boss / d'une potion.
  function houseMailContent(level) {
    return {
      gold: 180 + 120 * level,
      chests: Math.round(0.12 * level * 100) / 100,
      keyChance: level >= 3 ? Math.min(0.6, Math.round(0.03 * (level - 2) * 100) / 100) : 0,
      emeralds: 6 * level,
      potionChance: 0.5,
    };
  }
  // Disposition valide ? Meubles dans la pièce, sur le mur pour la décoration murale, sans chevauchement
  // (les tapis ont leur propre couche), et pas plus d'exemplaires que possédés. Retourne un message ou null.
  function houseLayoutError(house, placed) {
    const size = HOUSING.sizes[house.size] || HOUSING.sizes.studio;
    const used = {};
    const cells = { floor: new Set(), rug: new Set(), wall: new Set() };
    for (const p of placed) {
      const F = FURNITURE[p && p.id];
      if (!F) return 'Meuble inconnu';
      used[p.id] = (used[p.id] || 0) + 1;
      if (used[p.id] > ((house.owned || {})[p.id] || 0)) return `Tu n'as pas assez de « ${F.label} »`;
      const x = Number(p.x);
      const y = Number(p.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x + F.w > size.cols) return `« ${F.label} » dépasse de la pièce`;
      if (F.wall ? y !== -1 : (y < 0 || y + F.h > size.rows)) return F.wall ? `« ${F.label} » s'accroche au mur` : `« ${F.label} » dépasse de la pièce`;
      const layer = F.wall ? cells.wall : F.rug ? cells.rug : cells.floor;
      for (let i = 0; i < F.w; i++) {
        for (let j = 0; j < (F.wall ? 1 : F.h); j++) {
          const k = `${x + i},${y + j}`;
          if (layer.has(k)) return `« ${F.label} » chevauche un autre meuble`;
          layer.add(k);
        }
      }
    }
    return null;
  }

  // ---------- Historique et statistiques ----------
  const HISTORY = { max: 50 }; // parties gardées par personnage (les plus récentes)
  // Types de partie de l'historique : les modes du stream, plus le contenu solo.
  const HISTORY_KINDS = {
    expedition: { label: 'Expédition', icon: '🕳️', color: '#b98cff' },
    challenge: { label: 'Défi des boss', icon: '👹', color: '#ff8fa3' },
    survivor: { label: 'Survivor', icon: '🧟', color: '#7cff4f' },
  };
  // Statistiques cumulées (character.lifetime ; character.stats, ce sont les points de caractéristiques) ; les records (PLAYER_STAT_MAX) gardent le maximum.
  const PLAYER_STAT_KEYS = ['losses', 'deaths', 'damageDealt', 'damageTaken', 'bossDamage', 'hillTime', 'playTime', 'maxKills', 'maxDamage',
    'expeditions', 'expeditionFloors', 'challenges', 'rushBosses', 'dungeonRooms', 'goldShower',
    'goldEarned', 'itemsObtained', 'potionsUsed', 'betGold', 'casinoBets', 'casinoWagered', 'casinoWon', 'casinoBest',
    'survivorRuns', 'survivorKills', 'emeraldsEarned'];
  const PLAYER_STAT_MAX = ['maxKills', 'maxDamage', 'casinoBest'];

  const TRAINING = { maxLevel: 50, maxConcurrent: 20, maxDuration: 150, soloMaxDuration: 600 }; // soloMaxDuration : répétition du mode Solo (s)

  // ---------- Raid de Donjon : ambiance qui change toutes les 5 salles ----------
  const DUNGEON_THEMES = [
    { name: 'Les Cachots', desc: 'Pierres humides et torches.' },
    { name: 'La Crypte oubliée', desc: 'Ossements, toiles d\'araignée et flammes vertes.' },
    { name: 'Les Forges infernales', desc: 'Roche brûlante et coulées de lave.' },
    { name: 'Les Abysses', desc: 'Ténèbres glacées, des yeux brillent dans le noir.' },
    { name: 'Le Néant', desc: 'Il n\'y a plus de murs. Seulement le vide…' },
  ];
  function dungeonTheme(room) {
    return Math.min(DUNGEON_THEMES.length - 1, Math.floor((Math.max(1, room) - 1) / 5));
  }

  // ---------- Apparence (gratuite) ----------
  const APPEARANCE = {
    color: {
      label: 'Couleur',
      options: {
        violet: { label: 'Violet', hex: '#a77bdb' }, rose: { label: 'Rose', hex: '#f08cb4' }, rouge: { label: 'Rouge', hex: '#e8665a' },
        orange: { label: 'Orange', hex: '#f0a050' }, jaune: { label: 'Jaune', hex: '#e8d060' }, vert: { label: 'Vert', hex: '#7ccf6a' },
        menthe: { label: 'Menthe', hex: '#6fd6b4' }, cyan: { label: 'Cyan', hex: '#62c8e0' }, bleu: { label: 'Bleu', hex: '#6c8ee8' },
        peau1: { label: 'Clair', hex: '#f5d3b8' }, peau2: { label: 'Hâlé', hex: '#d9a47a' }, peau3: { label: 'Mat', hex: '#a8714a' },
        peau4: { label: 'Foncé', hex: '#6e4630' }, gris: { label: 'Gris', hex: '#a4a8b4' }, zombie: { label: 'Zombie', hex: '#9cbf7a' },
      },
    },
    eyes: {
      label: 'Yeux',
      options: {
        aucun: { label: 'Invisibles' }, points: { label: 'Points' }, ronds: { label: 'Ronds' }, malicieux: { label: 'Malicieux' }, endormis: { label: 'Endormis' },
        colere: { label: 'En colère' }, etoiles: { label: 'Étoiles' }, croix: { label: 'K.O.' },
      },
    },
    brows: {
      label: 'Sourcils',
      options: { aucun: { label: 'Invisibles' }, droits: { label: 'Droits' }, fronces: { label: 'Froncés' }, inquiets: { label: 'Inquiets' }, epais: { label: 'Épais' } },
    },
    mouth: {
      label: 'Bouche',
      options: {
        aucune: { label: 'Invisible' }, sourire: { label: 'Sourire' }, grand: { label: 'Grand sourire' }, neutre: { label: 'Neutre' },
        surprise: { label: 'Surprise' }, grimace: { label: 'Grimace' }, langue: { label: 'Langue' }, crocs: { label: 'Crocs' },
      },
    },
  };
  const DEFAULT_LOOK = {
    color: null, eyes: 'points', brows: 'aucun', mouth: 'aucune', hat: null, cape: null, shoes: null, aura: null, face: null,
    chest: null, pants: null, gloves: null, belt: null, weapon: null, offhand: null, body: null, drawing: null,
  };

  // ---------- Boutique de cosmétiques (achetés avec des golds, purement visuels) ----------
  /*
   * Un chapeau remplace l'affichage du casque (et un masque celui des yeux couverts) : les stats de
   * l'équipement restent actives, seul le visuel change.
   */
  const COSMETIC_SLOTS = {
    hat: { label: 'Chapeau', plural: 'Chapeaux', icon: '🎩', note: 'Remplace l\'apparence du casque' },
    face: { label: 'Accessoire', plural: 'Accessoires', icon: '🕶️' },
    drawing: { label: 'Visage dessiné', plural: 'Visage dessiné', icon: '🎨', note: 'Remplace les yeux, les sourcils et la bouche' },
    cape: { label: 'Cape', plural: 'Capes', icon: '🧣' },
    chest: { label: 'Plastron', plural: 'Plastrons', icon: '🦺', note: 'Remplace l\'apparence du plastron' },
    pants: { label: 'Pantalon', plural: 'Pantalons', icon: '👖', note: 'Remplace l\'apparence du pantalon' },
    gloves: { label: 'Gants', plural: 'Gants', icon: '🧤', note: 'Remplace l\'apparence des gants' },
    belt: { label: 'Ceinture', plural: 'Ceintures', icon: '🎗️', note: 'Remplace l\'apparence de la ceinture' },
    shoes: { label: 'Chaussures', plural: 'Chaussures', icon: '👢' },
    weapon: { label: 'Arme', plural: 'Armes', icon: '⚔️', note: 'Réservée à une classe' },
    offhand: { label: 'Objet secondaire', plural: 'Objets secondaires', icon: '🛡️', note: 'Réservé à une classe' },
    body: { label: 'Peau', plural: 'Peaux légendaires', icon: '🧌', note: 'Change tout le corps' },
    aura: { label: 'Aura', plural: 'Auras', icon: '✨' },
  };
  /*
   * `cls` : skin réservé à une classe (armes et objets secondaires). `unlock` : cosmétique d'exploit, visible
   * mais verrouillé dans la boutique tant que l'exploit (une métrique de succès) n'est pas accompli ;
   * il se récupère alors gratuitement.
   */
  const COSMETICS = {
    // « Vide » : cache la pièce d'équipement portée (aucun casque, aucun plastron…), sans toucher à ses stats.
    vide_hat: { slot: 'hat', label: 'Vide (aucun casque)', price: 100, empty: true, color: '#8a8a96' },
    vide_chest: { slot: 'chest', label: 'Vide (aucun plastron)', price: 100, empty: true, color: '#8a8a96' },
    vide_pants: { slot: 'pants', label: 'Vide (aucun pantalon)', price: 100, empty: true, color: '#8a8a96' },
    vide_gloves: { slot: 'gloves', label: 'Vide (aucuns gants)', price: 100, empty: true, color: '#8a8a96' },
    vide_belt: { slot: 'belt', label: 'Vide (aucune ceinture)', price: 100, empty: true, color: '#8a8a96' },
    vide_weapon: { slot: 'weapon', label: 'Vide (aucune arme)', price: 100, empty: true, color: '#8a8a96' },
    vide_offhand: { slot: 'offhand', label: 'Vide (aucun objet secondaire)', price: 100, empty: true, color: '#8a8a96' },
    // Chapeaux
    sorcier: { slot: 'hat', label: 'Chapeau de sorcier', price: 300, color: '#5b3fd1' },
    pirate: { slot: 'hat', label: 'Tricorne de pirate', price: 350, color: '#2b2233' },
    haut_de_forme: { slot: 'hat', label: 'Haut-de-forme', price: 400, color: '#1c1a24' },
    viking: { slot: 'hat', label: 'Casque à cornes', price: 450, color: '#9aa0b5' },
    couronne: { slot: 'hat', label: 'Couronne royale', price: 1200, color: '#ffc93a' },
    aureole: { slot: 'hat', label: 'Auréole', price: 900, color: '#fff3a0' },
    chat: { slot: 'hat', label: 'Oreilles de chat', price: 250, color: '#f08cb4' },
    // Coupes de cheveux (emplacement « chapeau » : elles remplacent l'apparence du casque), rangées à part dans la boutique
    cheveux_crete: { slot: 'hat', hair: true, label: 'Crête punk', price: 500, color: '#ff3fd8' },
    cheveux_afro: { slot: 'hat', hair: true, label: 'Afro', price: 500, color: '#3a2414' },
    cheveux_bol: { slot: 'hat', hair: true, label: 'Coupe au bol', price: 500, color: '#b5651d' },
    cheveux_couettes: { slot: 'hat', hair: true, label: 'Couettes', price: 500, color: '#f2d06b', trim: '#ff6fae' },
    cheveux_queue: { slot: 'hat', hair: true, label: 'Queue de cheval', price: 500, color: '#c0392b' },
    cheveux_emo: { slot: 'hat', hair: true, label: 'Mèche rebelle', price: 500, color: '#1e1e3a', trim: '#3fa0ff' },
    cheveux_banane: { slot: 'hat', hair: true, label: 'Banane rock', price: 500, color: '#20160f' },
    cheveux_dreads: { slot: 'hat', hair: true, label: 'Dreadlocks', price: 500, color: '#4a3020', trim: '#ffd23f' },
    cheveux_chignon: { slot: 'hat', hair: true, label: 'Chignon', price: 500, color: '#e8e2f0', trim: '#c0203a' },
    cheveux_herisses: { slot: 'hat', hair: true, label: 'Cheveux en pétard', price: 500, color: '#ffd23f' },
    couronne_os: { slot: 'hat', label: 'Couronne d\'os', price: 0, color: '#efe6cf', unlock: { metric: 'dungeonBest', goal: 30, desc: 'Atteindre la salle 30 du Raid de Donjon' } },
    // Capes
    cape_rouge: { slot: 'cape', label: 'Cape écarlate', price: 300, color: '#c8323c' },
    cape_bleue: { slot: 'cape', label: 'Cape azur', price: 300, color: '#2f63c8' },
    cape_noire: { slot: 'cape', label: 'Cape de l\'ombre', price: 450, color: '#1a1622' },
    cape_royale: { slot: 'cape', label: 'Cape royale', price: 800, color: '#7a2fc0', trim: '#ffc93a' },
    cape_guerre: { slot: 'cape', label: 'Étendard des mille batailles', price: 0, color: '#7a1218', trim: '#e8d9a8', unlock: { metric: 'kills', goal: 500, desc: 'Éliminer 500 adversaires' } },
    // Chaussures
    bottes: { slot: 'shoes', label: 'Bottes de cuir', price: 150, color: '#6b4426' },
    baskets: { slot: 'shoes', label: 'Baskets', price: 200, color: '#f2f2f2', trim: '#e8434f' },
    dorees: { slot: 'shoes', label: 'Bottes dorées', price: 600, color: '#ffc93a' },
    flammes: { slot: 'shoes', label: 'Bottes de feu', price: 700, color: '#ff6b2a', trim: '#ffd23f' },
    bottes_legende: { slot: 'shoes', label: 'Bottes de légende', price: 0, color: '#ff9a1f', trim: '#fff3a0', unlock: { metric: 'legendary', goal: 10, desc: 'Obtenir 10 objets légendaires' } },
    // Accessoires de visage
    lunettes: { slot: 'face', label: 'Lunettes de soleil', price: 200, color: '#111' },
    monocle: { slot: 'face', label: 'Monocle', price: 250, color: '#ffc93a' },
    bandeau: { slot: 'face', label: 'Bandeau de pirate', price: 200, color: '#111' },
    moustache: { slot: 'face', label: 'Moustache', price: 150, color: '#4a2e1c' },
    masque: { slot: 'face', label: 'Masque de ninja', price: 350, color: '#22202c' },
    masque_abysses: { slot: 'face', label: 'Masque des abysses', price: 0, color: '#1b2a4a', unlock: { metric: 'expeditionBest', goal: 25, desc: 'Atteindre la profondeur 25 en Expédition (mode Solo)' } },
    // Visage dessiné (le dessin lui-même est dans character.drawing)
    dessin: { slot: 'drawing', label: 'Visage à dessiner', price: 1500, color: '#ffffff' },
    // Plastrons
    plastron_dore: { slot: 'chest', label: 'Armure dorée', price: 700, color: '#e8b830', trim: '#fff0a8' },
    robe_etoilee: { slot: 'chest', label: 'Robe étoilée', price: 500, color: '#2a2f7a', trim: '#ffe68a' },
    tenue_ninja: { slot: 'chest', label: 'Tenue de ninja', price: 450, color: '#23202c', trim: '#c8323c' },
    tunique_foret: { slot: 'chest', label: 'Tunique sylvestre', price: 400, color: '#3f7a3a', trim: '#a8d86a' },
    smoking: { slot: 'chest', label: 'Smoking', price: 600, color: '#15131c', trim: '#f2f2f2' },
    // Pantalons
    kilt: { slot: 'pants', label: 'Kilt écossais', price: 300, color: '#b8323c', trim: '#1f4a2a' },
    jambieres: { slot: 'pants', label: 'Jambières d\'acier', price: 450, color: '#a4a9bb', trim: '#5c6074' },
    pantalon_ninja: { slot: 'pants', label: 'Pantalon de ninja', price: 300, color: '#23202c', trim: '#c8323c' },
    pantalon_smoking: { slot: 'pants', label: 'Pantalon de smoking', price: 450, color: '#15131c', trim: '#3a3550' }, // va avec le Smoking
    // Gants
    gants_dores: { slot: 'gloves', label: 'Gantelets dorés', price: 400, color: '#ffc93a' },
    gants_feu: { slot: 'gloves', label: 'Poings de feu', price: 650, color: '#ff6b2a', trim: '#ffd23f' },
    griffes: { slot: 'gloves', label: 'Griffes', price: 500, color: '#4a3a5a', trim: '#f2f2f2' },
    // Ceintures
    ceinture_champion: { slot: 'belt', label: 'Ceinture de champion', price: 800, color: '#c8323c', trim: '#ffc93a' },
    ceinture_crane: { slot: 'belt', label: 'Ceinture à crâne', price: 400, color: '#2b2233', trim: '#efe6cf' },
    ceinture_cuir: { slot: 'belt', label: 'Ceinture d\'aventurier', price: 200, color: '#7a4a26', trim: '#c9b48a' },
    // Armes (réservées à une classe)
    epee_feu: { slot: 'weapon', cls: 'guerrier', label: 'Lame de feu', price: 900, color: '#ff6b2a', trim: '#ffd23f' },
    hache: { slot: 'weapon', cls: 'guerrier', label: 'Hache de guerre', price: 700, color: '#b8bccb', trim: '#6b4a2b' },
    arc_elfique: { slot: 'weapon', cls: 'archer', label: 'Arc elfique', price: 800, color: '#7fd86a', trim: '#e8f8c8' },
    arc_os: { slot: 'weapon', cls: 'archer', label: 'Arc en os', price: 700, color: '#efe6cf', trim: '#8a2a2a' },
    baton_lune: { slot: 'weapon', cls: 'mage', label: 'Bâton lunaire', price: 850, color: '#b8d8ff', trim: '#7a5cff' },
    baton_crane: { slot: 'weapon', cls: 'mage', label: 'Bâton nécromant', price: 750, color: '#5dff9b', trim: '#efe6cf' },
    katana: { slot: 'weapon', cls: 'assassin', label: 'Katana', price: 850, color: '#e8eef8', trim: '#c8323c' },
    dagues_ombre: { slot: 'weapon', cls: 'assassin', label: 'Crocs de l\'ombre', price: 700, color: '#8a4dff', trim: '#1a1622' },
    masse_soleil: { slot: 'weapon', cls: 'pretre', label: 'Masse solaire', price: 850, color: '#ffd23f', trim: '#fff6c8' },
    marteau: { slot: 'weapon', cls: 'pretre', label: 'Marteau sacré', price: 700, color: '#c9ced8', trim: '#ffc93a' },
    // Objets secondaires (réservés à une classe)
    bouclier_dragon: { slot: 'offhand', cls: 'guerrier', label: 'Bouclier du dragon', price: 700, color: '#c8423a', trim: '#ffc93a' },
    carquois_feu: { slot: 'offhand', cls: 'archer', label: 'Carquois ardent', price: 600, color: '#7a2a18', trim: '#ff6b2a' },
    grimoire_maudit: { slot: 'offhand', cls: 'mage', label: 'Grimoire maudit', price: 600, color: '#2a1a3a', trim: '#5dff9b' },
    dague_poison: { slot: 'offhand', cls: 'assassin', label: 'Dague empoisonnée', price: 600, color: '#5dff9b', trim: '#1a1622' },
    relique_lune: { slot: 'offhand', cls: 'pretre', label: 'Relique lunaire', price: 600, color: '#b8d8ff', trim: '#fff6c8' },
    // Peaux légendaires (exploits uniquement)
    peau_ogre: { slot: 'body', label: 'Peau d\'ogre', price: 0, color: '#7fae4f', unlock: { metric: 'heroTroll', goal: 1, desc: 'Vaincre le Troll en Défi des boss, en Héroïque ou Légendaire' } },
    peau_dragon: { slot: 'body', label: 'Écailles de dragon', price: 0, color: '#c8423a', unlock: { metric: 'heroDragon', goal: 1, desc: 'Vaincre le Dragon en Défi des boss, en Héroïque ou Légendaire' } },
    // ----- Noël : à acheter pendant la saison (`season: 'xmas'`, gardés pour toujours), ou d'exploit (événements rares) -----
    bonnet_noel: { slot: 'hat', label: 'Bonnet du Père Noël', price: 1200, color: '#d42a2a', trim: '#fbf8f2', season: 'xmas' },
    bonnet_lutin: { slot: 'hat', label: 'Bonnet de lutin', price: 1200, color: '#2a9a4a', trim: '#e8343a', season: 'xmas' },
    bois_renne: { slot: 'hat', label: 'Bois de renne', price: 1500, color: '#8a5a32', trim: '#ff2a2a', season: 'xmas' },
    pull_noel: { slot: 'chest', label: 'Pull de Noël', price: 2500, color: '#c42a2a', trim: '#fbf8f2', season: 'xmas' },
    sucre_orge: { slot: 'weapon', cls: 'guerrier', label: 'Épée sucre d\'orge', price: 1800, color: '#ffffff', trim: '#e8343a', season: 'xmas' },
    arc_pain_epices: { slot: 'weapon', cls: 'archer', label: 'Arc en pain d\'épices', price: 1800, color: '#b8742f', trim: '#fbf8f2', season: 'xmas' },
    baton_etoile: { slot: 'weapon', cls: 'mage', label: 'Bâton étoile de Noël', price: 1800, color: '#3a8a4a', trim: '#ffd34a', season: 'xmas' },
    dagues_glacon: { slot: 'weapon', cls: 'assassin', label: 'Dagues glaçons', price: 1800, color: '#c8f0ff', trim: '#6ab0e0', season: 'xmas' },
    masse_boule: { slot: 'weapon', cls: 'pretre', label: 'Masse boule de Noël', price: 1800, color: '#e8343a', trim: '#ffd34a', season: 'xmas' },
    bonnet_pere_grokk: { slot: 'hat', label: 'Bonnet du Père Grokk', price: 0, color: '#e8343a', trim: '#ffd34a', unlock: { metric: 'xmasSanta', goal: 1, desc: 'Attraper le Père Grokk dans son traîneau (décembre)' } },
    bois_dores: { slot: 'hat', label: 'Bois de renne dorés', price: 0, color: '#ffcc33', trim: '#fff4b0', unlock: { metric: 'xmasStars', goal: 5, desc: 'Attraper 5 étoiles filantes (décembre)' } },
    aura_aurore: { slot: 'aura', label: 'Aurore boréale', price: 0, color: '#7cffc4', unlock: { metric: 'worldBoss', goal: 1, desc: 'Participer à la chute du Père Grokk (World Boss de décembre)' } },
    aura_flocons: { slot: 'aura', label: 'Tourbillon de flocons', price: 0, color: '#e8f8ff', unlock: { metric: 'xmasFlakes', goal: 10, desc: 'Attraper 10 flocons d\'or (décembre)' } },
    cape_avent: { slot: 'cape', label: 'Cape de l’Avent', price: 0, color: '#16204a', trim: '#ffd34a', unlock: { metric: 'adventNoel', goal: 1, desc: 'Ouvrir la case du 25 décembre du calendrier de l’Avent' } },
    cape_neige: { slot: 'cape', label: 'Cape des neiges', price: 0, color: '#eef6ff', trim: '#8ac8ff', unlock: { metric: 'xmasEvents', goal: 25, desc: 'Attraper 25 merveilles de Noël (décembre)' } },
    // Looteur-Party : un skin d'exploit par mini-jeu
    visiere_laser: { slot: 'face', label: 'Visière laser', price: 0, color: '#ff3b5c', unlock: { metric: 'pwLasers', goal: 10, desc: 'Gagner 10 parties de Laser mortel' } },
    gants_trieur: { slot: 'gloves', label: 'Gants du trieur', price: 0, color: '#ffd23f', trim: '#c8302a', unlock: { metric: 'pTriHidden', goal: 50, desc: 'Démasquer 50 monstres cachés au Tapis trieur' } },
    casque_pique: { slot: 'hat', label: 'Casque à pointes', price: 0, color: '#6a6a80', trim: '#e8e8f8', unlock: { metric: 'pBouleCrush', goal: 100, desc: 'Écraser 100 joueurs avec la Boule à piques' } },
    toque_chef: { slot: 'hat', label: 'Toque de chef', price: 0, color: '#ffffff', trim: '#e0e0e8', unlock: { metric: 'pwCuisine', goal: 5, desc: 'Décrocher 5 médailles d\'or en Cuisine en folie' } },
    patins_glace: { slot: 'shoes', label: 'Patins à glace', price: 0, color: '#f2f6ff', trim: '#9ad8ff', unlock: { metric: 'pwSol', goal: 10, desc: 'Gagner 10 parties de Sol fragile' } },
    cape_artificier: { slot: 'cape', label: 'Cape de l\'artificier', price: 0, color: '#2a2a3a', trim: '#ff8a3a', unlock: { metric: 'pPatatePass', goal: 200, desc: 'Refiler la bombe 200 fois à la Patate chaude' } },
    masque_runique: { slot: 'face', label: 'Masque runique', price: 0, color: '#9a7bff', trim: '#e0d0ff', unlock: { metric: 'pRunesBest', goal: 10, desc: 'Réussir 10 manches aux Runes de Simon' } },
    chapeau_cowboy: { slot: 'hat', label: 'Chapeau du shérif', price: 0, color: '#7a4a22', trim: '#ffd23f', unlock: { metric: 'pwDuel', goal: 5, desc: 'Gagner 5 parties de Dégaine !' } },
    mawashi: { slot: 'belt', label: 'Mawashi du yokozuna', price: 0, color: '#2a2a6a', trim: '#f2f2f2', unlock: { metric: 'pwSumo', goal: 10, desc: 'Gagner 10 parties de Sumo glissant' } },
    armure_rempart: { slot: 'chest', label: 'Armure des remparts', price: 0, color: '#8a8a96', trim: '#ffd23f', unlock: { metric: 'pChateauKills', goal: 1000, desc: 'Abattre 1 000 monstres en Défense du château' } },
    aura_fete: { slot: 'aura', label: 'Aura de la fête', price: 0, legend: true, color: '#ff7ad9', unlock: { metric: 'partyAllWon', goal: 10, desc: 'Gagner chacun des 10 mini-jeux de Looteur-Party' } },
    chapeau_explorateur: { slot: 'hat', label: 'Chapeau d\'explorateur', price: 0, color: '#a8794a', trim: '#5a3a1e', unlock: { metric: 'mapSecrets', goal: 12, desc: 'Trouver les 12 secrets cachés de la carte du monde' } },
    chapeau_fete: { slot: 'hat', label: 'Chapeau de fête', price: 0, color: '#ff7ad9', trim: '#ffd23f', unlock: { metric: 'partyWins', goal: 5, desc: 'Gagner 5 mini-jeux de Looteur-Party' } },
    grokk_noel: { slot: 'body', label: 'Grokk de Noël', price: 0, color: '#e8343a', transform: 'pere_grokk', unlock: { metric: 'worldBoss', goal: 1, desc: 'Participer à la chute du Père Grokk (World Boss de décembre)' } },
    peau_spectre: { slot: 'body', label: 'Forme spectrale', price: 0, color: '#b8d8ff', unlock: { metric: 'heroSorcier', goal: 1, desc: 'Vaincre le Magicien des ténèbres en Défi des boss, en Héroïque ou Légendaire' } },
    peau_mimic: { slot: 'body', label: 'Gueule de mimic', price: 0, color: '#b9813f', unlock: { metric: 'heroMimic', goal: 1, desc: 'Vaincre le Mimic en Défi des boss, en Héroïque ou Légendaire' } },
    peau_liche: { slot: 'body', label: 'Liche glaciaire', price: 0, color: '#d6ebf3', unlock: { metric: 'heroLiche', goal: 1, desc: 'Vaincre la Liche de glace en Défi des boss, en Héroïque ou Légendaire' } },
    peau_maexxna: { slot: 'body', label: 'Carapace de veuve noire', price: 0, color: '#2a2433', unlock: { metric: 'heroMaexxna', goal: 1, desc: 'Vaincre Maexxna en Défi des boss, en Héroïque ou Légendaire' } },
    peau_ether: { slot: 'body', label: 'Ectoplasme d\'Ether', price: 0, color: '#c9d4ff', unlock: { metric: 'heroEther', goal: 1, desc: 'Vaincre Ether le Fantôme en Défi des boss, en Héroïque ou plus' } },
    peau_lilith: { slot: 'body', label: 'Pelage de Lilith', price: 0, color: '#a8743f', unlock: { metric: 'heroLilith', goal: 1, desc: 'Vaincre Lilith le Chat en Défi des boss, en Héroïque ou plus' } },
    peau_daedra: { slot: 'body', label: 'Peau de succube', price: 0, color: '#c8303e', unlock: { metric: 'heroDaedra', goal: 1, desc: 'Vaincre Daedra la Succube en Défi des boss, en Héroïque ou plus' } },
    // Auras
    aura_feu: { slot: 'aura', label: 'Aura de feu', price: 1000, color: '#ff6b2a' },
    aura_glace: { slot: 'aura', label: 'Aura de glace', price: 1000, color: '#7fd8ff' },
    aura_foudre: { slot: 'aura', label: 'Aura de foudre', price: 1200, color: '#ffe14a' },
    aura_ombre: { slot: 'aura', label: 'Aura de l\'ombre', price: 1200, color: '#8a4dff' },
    aura_arcenciel: { slot: 'aura', label: 'Aura arc-en-ciel', price: 2000, color: '#ff5fd2' },
    aura_champion: { slot: 'aura', label: 'Aura du champion', price: 0, color: '#ffc93a', unlock: { metric: 'wins', goal: 100, desc: 'Gagner 100 parties' } },
    // Légendes : exploits très longs à réussir (legend: true, mis en avant dans la boutique)
    casque_grokk: { slot: 'hat', label: 'Casque du Seigneur Grokk', price: 0, legend: true, color: '#6f8f3a', trim: '#f2e6c4', unlock: { metric: 'legendTroll', goal: 100, desc: 'Vaincre Grokk (Troll) 100 fois en Défi des boss Légendaire' } },
    ailes_pyrax: { slot: 'cape', label: 'Ailes de Pyrax', price: 0, legend: true, color: '#b8322a', trim: '#ffb347', unlock: { metric: 'legendDragon', goal: 100, desc: 'Vaincre Pyrax (Dragon) 100 fois en Défi des boss Légendaire' } },
    aura_malvorath: { slot: 'aura', label: 'Runes de Malvorath', price: 0, legend: true, color: '#9a5cff', unlock: { metric: 'legendSorcier', goal: 100, desc: 'Vaincre Malvorath (Magicien) 100 fois en Défi des boss Légendaire' } },
    pattes_maexxna: { slot: 'cape', label: 'Pattes de Maexxna', price: 0, legend: true, color: '#241e2c', trim: '#c4122f', unlock: { metric: 'legendMaexxna', goal: 100, desc: 'Vaincre Maexxna 100 fois en Défi des boss Légendaire' } },
    armure_grignotor: { slot: 'chest', label: 'Armure-coffre de Grignotor', price: 0, legend: true, color: '#9a6a32', trim: '#ffd34a', unlock: { metric: 'legendMimic', goal: 100, desc: 'Vaincre Grignotor (Mimic) 100 fois en Défi des boss Légendaire' } },
    couronne_givre: { slot: 'hat', label: 'Couronne de Givrenoire', price: 0, legend: true, color: '#bfe8ff', trim: '#5ad8ff', unlock: { metric: 'legendLiche', goal: 100, desc: 'Vaincre Givrenoire (Liche) 100 fois en Défi des boss Légendaire' } },
    aura_ether: { slot: 'aura', label: 'Brume d\'Ether', price: 0, legend: true, color: '#b8c8ff', unlock: { metric: 'legendEther', goal: 100, desc: 'Vaincre Ether (Fantôme) 100 fois en Défi des boss Légendaire ou plus' } },
    sourire_lilith: { slot: 'face', label: 'Sourire de Lilith', price: 0, legend: true, color: '#fff6d8', trim: '#ff5fd2', unlock: { metric: 'legendLilith', goal: 100, desc: 'Vaincre Lilith (Chat) 100 fois en Défi des boss Légendaire ou plus' } },
    ailes_daedra: { slot: 'cape', label: 'Ailes de Daedra', price: 0, legend: true, color: '#2a0a12', trim: '#ff4a2a', unlock: { metric: 'legendDaedra', goal: 100, desc: 'Vaincre Daedra (Succube) 100 fois en Défi des boss Légendaire ou plus' } },
    manteau_abysses: { slot: 'cape', label: 'Manteau des profondeurs', price: 0, legend: true, color: '#0e1a3a', trim: '#5ad8ff', unlock: { metric: 'expeditionBest', goal: 100, desc: 'Atteindre la salle 100 en Expédition (mode Solo)' } },
    aura_immortel: { slot: 'aura', label: 'Aura de l\'immortel', price: 0, legend: true, color: '#5dff9a', unlock: { metric: 'svBestWave', goal: 100, desc: 'Atteindre la vague 100 au Survivor' } },
    aura_or: { slot: 'aura', label: 'Pluie d\'or', price: 0, legend: true, color: '#ffd34a', unlock: { metric: 'goldPeak', goal: 1000000, desc: 'Posséder 1 000 000 de golds en même temps' } },
    aureole_celeste: { slot: 'hat', label: 'Auréole céleste', price: 0, legend: true, color: '#ffe680', trim: '#ffffff', unlock: { metric: 'level', goal: 100, desc: 'Atteindre le niveau 100' } },
    cape_conquerant: { slot: 'cape', label: 'Cape du conquérant', price: 0, legend: true, color: '#4a1a7a', trim: '#ffd34a', unlock: { metric: 'wins', goal: 1000, desc: 'Gagner 1 000 parties' } },
    gants_massacre: { slot: 'gloves', label: 'Gantelets du carnage', price: 0, legend: true, color: '#3a0d10', trim: '#ff3b3b', unlock: { metric: 'kills', goal: 10000, desc: 'Éliminer 10 000 adversaires' } },
    ceinture_tresor: { slot: 'belt', label: 'Ceinture du chasseur de trésors', price: 0, legend: true, color: '#8a5a1e', trim: '#ffd34a', unlock: { metric: 'chests', goal: 5000, desc: 'Ouvrir 5 000 coffres' } },
    // Pêche : la canne légendaire se pêche dans un trésor (2 % des trésors) ; la panoplie du pêcheur s'achète une fois le Pêchédex complet.
    canne_legendaire: { slot: 'weapon', label: 'Canne à pêche légendaire', price: 0, legend: true, color: '#ffd34a', trim: '#7fe8ff', unlock: { metric: 'fishRod', goal: 1, desc: 'Pêcher la Canne légendaire dans un trésor (très rare)' } },
    chapeau_pecheur: { slot: 'hat', label: 'Bob du pêcheur', price: 2500, color: '#c8b06a', trim: '#5a7a3a', unlock: { metric: 'fishSpecies', goal: 100, desc: 'Inscrire 100 espèces au Pêchédex' } },
    gilet_pecheur: { slot: 'chest', label: 'Gilet du pêcheur', price: 2500, color: '#5a7a3a', trim: '#c8b06a', unlock: { metric: 'fishSpecies', goal: 100, desc: 'Inscrire 100 espèces au Pêchédex' } },
    salopette_pecheur: { slot: 'pants', label: 'Salopette du pêcheur', price: 2500, color: '#3a5a8a', trim: '#c8b06a', unlock: { metric: 'fishSpecies', goal: 100, desc: 'Inscrire 100 espèces au Pêchédex' } },
    bottes_pecheur: { slot: 'shoes', label: 'Bottes du pêcheur', price: 2500, color: '#e8c030', trim: '#7a5a10', unlock: { metric: 'fishSpecies', goal: 100, desc: 'Inscrire 100 espèces au Pêchédex' } },
    lunettes_flambeur: { slot: 'face', label: 'Lunettes du flambeur', price: 0, legend: true, color: '#ffd34a', unlock: { metric: 'jackpots', goal: 25, desc: 'Décrocher 25 jackpots au casino' } },
    chaussons_palais: { slot: 'shoes', label: 'Chaussons du palais', price: 0, legend: true, color: '#7a1f6a', trim: '#ffd34a', unlock: { metric: 'decoLevel', goal: 20, desc: 'Atteindre le niveau de décoration 20 (le maximum) dans sa maison' } },
  };
  // Visage dessiné : grille de pixels (chaque caractère = une couleur de la palette, 0 = transparent).
  const DRAWING = {
    size: 12,
    palette: ['#1a1626', '#ffffff', '#e8434f', '#ffc93a', '#3ddc5a', '#3b8bff', '#f08cb4', '#7a4a26'],
  };
  function cosmeticLocked(character, id) {
    const it = COSMETICS[id];
    return !!(it && it.unlock && achievementValue(character, it.unlock.metric) < it.unlock.goal);
  }

  // ---------- Planification des parties (admin) ----------
  // Créneaux hebdomadaires en heure de Paris : { id, days: [1..7] (1 = lundi), time: 'HH:MM', mode, boss }.
  // À l'heure dite, la file s'ouvre pour SCHEDULE.queueSeconds, puis la partie se lance toute seule.
  // Un créneau donne l'heure de LANCEMENT de la partie : la file s'ouvre queueSeconds avant (14 h → file à 13 h 45).
  // Si une partie est en cours à l'ouverture, la file s'ouvre dès qu'elle finit et dure jusqu'à l'heure du créneau
  // (minQueueSeconds au moins), jusqu'à lateMinutes après l'heure du créneau ; au-delà, le créneau est sauté.
  const SCHEDULE = { queueSeconds: 900, minQueueSeconds: 120, maxItems: 40, lateMinutes: 15, horizonDays: 7, days: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] };
  const PARIS_DOW = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  // Date et heure de Paris d'un instant : { y, m, d, h, min, dow (1 = lundi) }.
  function parisParts(ts) {
    const parts = {};
    for (const p of new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(ts))) parts[p.type] = p.value;
    return { y: +parts.year, m: +parts.month, d: +parts.day, h: +parts.hour % 24, min: +parts.minute, dow: PARIS_DOW[parts.weekday] };
  }
  // Instant (ms) correspondant à une date et une heure de Paris (heure d'été comprise).
  function parisToTs(y, m, d, h, min) {
    const guess = Date.UTC(y, m - 1, d, h, min);
    const off = (ts) => { const p = parisParts(ts); return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - Math.floor(ts / 60000) * 60000; };
    let ts = guess - off(guess);
    ts = guess - off(ts); // second passage : bon décalage autour des changements d'heure
    return ts;
  }
  function scheduleTimeValid(time) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || ''));
  }
  // Prochaines parties planifiées (de `now` - lateMinutes à `now` + horizonDays), triées : [{ id, at, mode, boss, dow, time }].
  function scheduleUpcoming(items, now, days = SCHEDULE.horizonDays) {
    const out = [];
    const today = parisParts(now);
    const base = Date.UTC(today.y, today.m - 1, today.d);
    for (let k = -1; k <= days; k++) {
      const day = new Date(base + k * 86400000);
      const y = day.getUTCFullYear();
      const m = day.getUTCMonth() + 1;
      const d = day.getUTCDate();
      const dow = ((today.dow - 1 + k) % 7 + 7) % 7 + 1;
      for (const it of items || []) {
        if (it.enabled === false || !(it.days || []).includes(dow) || !scheduleTimeValid(it.time)) continue;
        const [h, min] = it.time.split(':').map(Number);
        const at = parisToTs(y, m, d, h, min);
        if (at < now - SCHEDULE.lateMinutes * 60000 || at > now + days * 86400000) continue;
        out.push({ id: it.id, at, openAt: at - SCHEDULE.queueSeconds * 1000, mode: it.mode, boss: it.boss || null, dow, time: it.time });
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }

  // ---------- Twitch ----------
  const SUB_REWARD_GOLD = 5000; // par abonnement (sub, resub ou sub offert : au donateur)

  // ---------- Progression ----------
  /*
   * XP pour passer au niveau suivant : 300, 500, 700, 900… (+200 à chaque niveau).
   */
  const XP_BASE = 300;
  const XP_STEP = 200;
  const MAX_LEVEL = 100; // niveau maximum : au-delà, l'XP gagnée n'est plus comptée
  function xpToNext(level) {
    return XP_BASE + XP_STEP * (level - 1);
  }

  // ---------- Combat ----------
  const BASE_ATTACK_COOLDOWN = 1.0; // secondes entre deux attaques
  // Coup critique : 1 % de base, +2 % par point, multiplié par les bonus d'équipement, plafonné.
  const CRIT_BASE = 1;
  const CRIT_PER_POINT = 2;
  const CRIT_CAP = 60;
  const CRIT_MULTIPLIER = 2;

  function emptyStats() {
    return Object.fromEntries(STATS.map((s) => [s, 0]));
  }

  /*
   * Valeurs dérivées à partir des points de stats, des bonus d'équipement (%) et de la classe.
   * Les % (équipement + classe) multiplient la valeur de la stat.
   */
  function derive(points, gearPct, cls) {
    const ci = classInfo(cls);
    const p = Object.assign(emptyStats(), points);
    const g = Object.assign(emptyStats(), gearPct);
    for (const [s, v] of Object.entries(ci.bonus)) g[s] += v;
    const mult = (s) => Math.max(0, 1 + g[s] / 100);
    const flat = ci.flat;

    const maxHp = Math.round((100 + 10 * p.vie) * mult('vie'));
    const damage = Math.round((10 + 2 * p.force) * mult('force') * 10) / 10;
    const armor = (5 + 3 * p.defense) * mult('defense');
    const reduction = armor / (armor + 100);
    // Classes à distance : multiplicateur de vitesse appliqué en dernier (l'équipement ne peut pas le compenser)
    const speed = Math.min(220, (60 + 5 * p.vitesse) * mult('vitesse')) * (ci.speedMult || 1);
    const dodgeRating = (5 + 3 * p.esquive) * mult('esquive');
    const dodge = Math.min(0.6, dodgeRating / (dodgeRating + 100));
    const crit = Math.min(CRIT_CAP / 100, ((CRIT_BASE + CRIT_PER_POINT * p.critique) * mult('critique')) / 100 + (flat.crit || 0));
    // Vitesse d'attaque : ×1 de base, +5 % par point, plafond ×2,5.
    const attackSpeed = Math.min(2.5, (1 + 0.05 * p.vitesse_attaque) * mult('vitesse_attaque'));
    const cooldown = (BASE_ATTACK_COOLDOWN * (ci.combat.cooldownMult || 1)) / attackSpeed;
    // Vol de vie : 2 % de base, +1,5 % par point, plafond 40 %.
    const lifesteal = Math.min(0.4, ((2 + 1.5 * p.vol_de_vie) * mult('vol_de_vie')) / 100 + (flat.lifesteal || 0));
    // Précision : 5 % de base, +3 % par point → réduit l'esquive adverse d'autant (plafond 80 %).
    const precision = Math.min(0.8, ((5 + 3 * p.precision) * mult('precision')) / 100 + (flat.precision || 0));
    // Épines : 2 % de base, +2 % par point des dégâts reçus renvoyés, plafond 50 %.
    const thorns = Math.min(0.5, ((2 + 2 * p.epines) * mult('epines')) / 100);
    // Chance : les bonus d'équipement s'AJOUTENT aux points (une stat sans valeur de base ne peut pas être multipliée).
    const luck = Math.round((p.chance + g.chance) * 10) / 10;
    // Stamina : la barre se remplit en STAMINA.baseTime[classe] secondes, +5 % de vitesse par point (plafond ×2,5).
    const staminaSpeed = Math.min(STAMINA.cap, (1 + STAMINA.perPoint * p.stamina) * mult('stamina'));
    const staminaTime = Math.round((STAMINA.baseTime[cls] || STAMINA.baseTime.none) / staminaSpeed * 10) / 10;

    return { maxHp, damage, armor, reduction, speed, dodge, crit, attackSpeed, cooldown, lifesteal, precision, thorns, luck, staminaSpeed, staminaTime };
  }

  const pct = (x) => Math.round(x * 1000) / 10 + ' %';

  // Unité d'un bonus d'objet : « % » pour toutes les stats sauf la Chance (bonus en points).
  function statUnit(stat) {
    return stat === 'chance' ? '' : '%';
  }

  // « +8% Vie », « +3 Chance »
  function formatLine(stat, value) {
    return `${value >= 0 ? '+' : ''}${value}${statUnit(stat)} ${STAT_INFO[stat].label}`;
  }

  function describeDerived(stat, d) {
    switch (stat) {
      case 'vie': return d.maxHp + ' PV max';
      case 'force': return d.damage + ' dégâts / coup';
      case 'defense': return '−' + pct(d.reduction) + ' dégâts subis';
      case 'vitesse': return Math.round(d.speed) + ' px/s';
      case 'esquive': return pct(d.dodge) + ' d\'esquive';
      case 'critique': return pct(d.crit) + ' de critiques (×' + CRIT_MULTIPLIER + ')';
      case 'vitesse_attaque': return Math.round((1 / d.cooldown) * 100) / 100 + ' attaque(s) / s';
      case 'vol_de_vie': return pct(d.lifesteal) + ' des dégâts rendus';
      case 'precision': return '−' + pct(d.precision) + ' d\'esquive adverse';
      case 'epines': return pct(d.thorns) + ' des dégâts renvoyés';
      case 'chance': return d.luck + ' chance effective';
      case 'stamina': return 'barre pleine en ' + String(d.staminaTime).replace('.', ',') + ' s';
      default: return '';
    }
  }

  /*
   * Détail d'une caractéristique pour la bulle « ? » de la fiche : effet d'un point et plafond.
   * `key` = valeur dérivée plafonnée (voir derive()), `max` = son plafond ; sans `key`, la stat n'a pas de plafond.
   */
  const STAT_DETAILS = {
    vie: { per: '+10 PV max de base par point', cap: null, note: 'Aucun plafond.' },
    force: { per: '+2 dégâts de base par coup et par point', cap: null, note: 'Aucun plafond.' },
    defense: { per: '+3 d\'armure par point ; réduction = armure / (armure + 100)', cap: null, note: 'Pas de plafond, mais chaque point rapporte un peu moins que le précédent.' },
    vitesse: { per: '+5 px/s par point (60 px/s de base)', key: 'speed', max: 220, cap: '220 px/s' },
    esquive: { per: '+3 d\'indice d\'esquive par point ; esquive = indice / (indice + 100)', key: 'dodge', max: 0.6, cap: '60 % d\'esquive' },
    critique: { per: `+${CRIT_PER_POINT} % de critiques par point (${CRIT_BASE} % de base)`, key: 'crit', max: CRIT_CAP / 100, cap: `${CRIT_CAP} % de critiques` },
    vitesse_attaque: { per: '+5 % d\'attaques par seconde par point', key: 'attackSpeed', max: 2.5, cap: '×2,5 attaques par seconde' },
    vol_de_vie: { per: '+1,5 % de vol de vie par point (2 % de base)', key: 'lifesteal', max: 0.4, cap: '40 % des dégâts rendus' },
    precision: { per: '+3 % de précision par point (5 % de base)', key: 'precision', max: 0.8, cap: '80 % d\'esquive adverse annulée' },
    epines: { per: '+2 % des dégâts renvoyés par point (2 % de base)', key: 'thorns', max: 0.5, cap: '50 % des dégâts renvoyés' },
    chance: { per: '+1 de chance effective par point (les bonus d\'équipement s\'ajoutent en points)', key: 'luck', max: LUCK_CAP, cap: `${LUCK_CAP} de chance effective (table de loot)`,
      note: `À la forge, le bonus de chance est déjà au maximum dès ${FUSE_LUCK_BONUS_CAP / FUSE_LUCK_BONUS} de chance.` },
    stamina: { per: `+${Math.round(STAMINA.perPoint * 100)} % de vitesse de remplissage de la barre par point`, key: 'staminaSpeed', max: STAMINA.cap, cap: `barre ×${String(STAMINA.cap).replace('.', ',')} plus rapide` },
  };

  /*
   * Nombre de points (total : compétences + panoplies + arbre) à partir duquel la stat atteint son plafond,
   * avec l'équipement et la classe donnés. null : pas de plafond, ou plafond inaccessible (multiplicateur nul).
   */
  function statCapAt(stat, points, gearPct, cls) {
    const info = STAT_DETAILS[stat];
    if (!info || !info.key) return null;
    const p = Object.assign(emptyStats(), points);
    const reached = (n) => derive(Object.assign({}, p, { [stat]: n }), gearPct, cls)[info.key] >= info.max - 1e-9;
    let hi = 1;
    while (!reached(hi)) { hi *= 2; if (hi > 4096) return null; }
    let lo = 0;
    if (reached(0)) return 0;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (reached(mid)) hi = mid; else lo = mid; }
    return hi;
  }

  return {
    STAT_DETAILS, statCapAt,
    STATS, STAT_INFO, CLASSES, CLASS_INFO, NO_CLASS, CLASS_CHANGE_PRICE, RARITIES, RARITY_INFO,
    SLOTS, SLOT_INFO, KINDS, KINDS_BY_SLOT, OWN_CLASS_KIND_CHANCE, STAT_SUFFIX, RARITY_PREFIX,
    REWARDS, COOP_PARTICIPATION, STREAK_WINDOW, MASSACRE_KILLS, POWER, powerScore, powerUnderdog, lookGearTotal, STREAK_INFO, CHEST_PRICE, GOLD_CHEST, ITEMS_PER_CHEST, RECYCLE_GOLD,
    FUSE_COUNT, FUSE_BATCH_MAX, FUSE_UPGRADE, FUSE_LUCK_BONUS, FUSE_LUCK_BONUS_CAP, FUSE_PITY, FUSE_PRICE, REROLL_PRICE, ALCHEMY, alchemyCap,
    LUCK_CAP, LOOT_BASE, LOOT_AT_CAP, LOOT_PER_LUCK, XP_BASE, XP_STEP, BASE_ATTACK_COOLDOWN,
    CRIT_BASE, CRIT_PER_POINT, CRIT_CAP, CRIT_MULTIPLIER,
    classInfo, chestLightRarity, lootTable, itemWeights, itemClass, canEquip, CLASS_ITEM_BONUS, classBonusOf, itemClassBonus, fuseUpgradeChance,
    xpToNext, MAX_LEVEL, emptyStats, derive, describeDerived, statUnit, formatLine,
    SETS, SET_TIERS, SET_DROP_CHANCE, setTiers, setTier, setBonus,
    ACHIEVEMENTS, COUNTERS, MAX_COUNTERS, SOLO_BOSS_COUNTER, BOSS_WIN_COUNTER, HERO_BOSS_COUNTER, LEGEND_BOSS_COUNTER, achievementValue, achievementState, achievementById,
    SCHEDULE, parisParts, parisToTs, scheduleTimeValid, scheduleUpcoming, BATTLE_EVENTS, GAME_MODES, KOTH, TOURNEY, tourneyBracket, tourneyReward, tourneyRoundName, CLANS, GOLD, goldPickup, clanUnderdog, clanRespawnDelay, BOSS, BOSSES, BOSS_SCALE, bossLevelScale, bossStats, BOSS_RAID, BOSS_RAID_DIFF, BOSS_RAID_ORDER, raidPowerScale, raidHpScale, raidBossStats, raidReward, raidDiffFromCommand, MONSTERS, ELITES, ELITE, DUNGEON, DUNGEON_TIERS,
    dungeonRoom, dungeonMultipliers, dungeonReward, DUNGEON_POLL, DUNGEON_BOONS, boonFromCommand, SUB_REWARD_GOLD, APPEARANCE,
    CONSUMABLES, CONSUMABLE_TRIGGERS, CONSUMABLE_STACK_MAX, PRESET_MAX, PRESET_NAME_MAX, PRESET_ROLES, PRESET_ROLE_IDS, presetRoleForMode,
    STAMINA, TALENT_EVERY, TALENT_RESET_PRICE, STAT_RESET, statResetPrice, statPointsMoved, talentPoints, ULTS, TALENT_TIERS, TALENT_TREES,
    MIMIC, LICHE, MAEXXNA, ETHER, LILITH, DAEDRA, RUSH, RUSH_BOONS, RUSH_CHOICES, rushChoiceFromCommand, rushScale, rushBoonPool, rushReward, rushDefiReward,
    WORLD_BOSS, worldBossCrowdMult, LORE, loreWindow, loreCorruption, glitchText, loreTaunt, loreChatLine, WORLD_MAP, giftText, bossInfo, PET_SKINS, XMAS, ADVENT, adventDay, adventText, PARTY, PARTY_GAMES, partyMedal, partyReward, PARTY_TOUR, partyTourPoints, partyTourReward, partyTourStandings, partyTourTimeline, PARTY_WIN_COUNTER, PARTY_METRIC_GAME, partyCounterUpdates,
    CHAT, CHAT_ROOMS, CHAT_ROOM_IDS, CHAT_EMOTES, emoteLocked, CHARTER, chatTokens,
    FISHING, FISH, FISH_IDS, FISH_BASE_IDS, fishTime, fishPool, fishContestSpecies, FISH_WEATHER, FISH_WEATHER_SPECIAL, fishWeather, fishWeatherPlan, FISH_BAITS, FISH_BAIT_PACKS, BOAT_PARTS, BOAT_DEFAULT, fishDifficulty, fishMinReel, fishRng, fishReelNew, fishReelStep, fishReelReplay,
    CASINO, heavenMult, heavenTime, heavenCrash, chatonMult, courseChances, slotsPayout, slotsRtp, rouletteColor, rouletteReturn, rouletteWins, bjValue, glaceMult,
    SURVIVOR, SURVIVOR_ZONES, SURVIVOR_EXPLORE, survivorZoneFx, SURVIVOR_CURSE, SURVIVOR_RING, SURVIVOR_CART, SURVIVOR_DAY, survivorDaylight, survivorZone, survivorZoneNear, survivorWarp, survivorMap, survivorWater, survivorRoad, survivorGround, survivorHash, SURVIVOR_ENEMIES, SURVIVOR_ENEMY_KINDS, SURVIVOR_BOSSES, SURVIVOR_BOSS_ORDER, survivorWallBlock, SURVIVOR_GUARDIAN, SURVIVOR_GUARDIANS, survivorWave, survivorBoss,
    survivorXpToNext, SURVIVOR_WEAPONS, SURVIVOR_WEAPON_MAX, survivorWeaponStats, survivorLevelText, SURVIVOR_PASSIVES, SURVIVOR_META, survivorMetaCost,
    SURVIVOR_UNLOCKS, SURVIVOR_EVOLUTIONS, survivorEvoReady, SURVIVOR_SECRETS, SURVIVOR_CHALLENGES, SURVIVOR_CHALLENGE_REWARD, survivorChallengesOf, survivorMetric, survivorStats, survivorScore, survivorEmeralds, parisDay,
    HOUSING, FURNITURE_CATS, FURNITURE, HOUSE_PARTS, houseDeco, houseLevelPoints, houseLevel, houseMailDue, houseMailContent, houseLayoutError,
    HISTORY, HISTORY_KINDS, PLAYER_STAT_KEYS, PLAYER_STAT_MAX,
    PET, PET_FOODS, PET_FOOD_MAX, PET_ENCLOS, PETS, PET_RANDOM_FINDS, petXpToNext, petEnclosEffects, petSatisfaction, petFindEvery, petAdvance, petFindValue,
    talentNodes, talentBlocker, talentBonus, talentExtraBlocker, TALENT_EXTRA_COST, talentBranch, ultOf, specOf, MARKET, marketTax, SOLO, energyState, EXPEDITION, expeditionRoom, expeditionMultipliers, expeditionReward, RELICS, BOSS_CHALLENGE, BOSS_CHALLENGE_ORDER, challengeRank, BOSS_SOLO_SCALE, BOSS_SOLO_CLASS, SOLO_MODES, COMBAT_AI, TACTICS, DEFAULT_TACTICS, tacticsKiteMax, TECH_SLOTS, TECHNIQUES, techSlots, techBlocker, TRAINING, DUNGEON_THEMES, dungeonTheme, DEFAULT_LOOK, COSMETIC_SLOTS, COSMETICS, DRAWING, cosmeticLocked,
  };
});

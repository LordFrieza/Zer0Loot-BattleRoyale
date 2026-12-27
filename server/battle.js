/*
 * File d'attente (!join) et simulation du combat, calculée côté serveur
 * puis diffusée en temps réel à l'écran de combat.
 *
 * Trois modes (voir Rules.GAME_MODES) :
 *  - br : Battle Royale, chacun pour soi (chaque combattant est sa propre équipe) ;
 *  - boss : tous les combattants (équipe « heroes ») contre le Troll ;
 *  - dungeon : les combattants enchaînent des salles de monstres, sans réapparition.
 */
const EventEmitter = require('events');
const Rules = require('../shared/rules');
const party = require('./party'); // mini-jeux de Looteur-Party

const ARENA = { w: 1280, h: 720 };
const TICK_MS = 50;
const RADIUS = 16;
const STORM_START = 45;
const STORM_DURATION = 60;
const STORM_MIN_RADIUS = 70;
const STORM_DPS = 0.05; // fraction de la vie max par seconde
const MAX_DURATION = 300;
// Événements de bataille
const FAST_SPEED_MULT = 5;
const FOG_EVERY = 3; // une nouvelle nappe de brouillard toutes les 3 s
const FOG_MAX = 3;
const FOG_LIFE = 9;
const FOG_SEE_RANGE = 80; // dans le brouillard, on n'est ciblable que de près
const METEOR_EVERY = 1.1;
const METEOR_FALL = 1.4; // délai entre l'alerte au sol et l'impact
const METEOR_RADIUS = 70;
const METEOR_DAMAGE = { flat: 12, ratio: 0.15 }; // 12 + 15 % de la vie max, ignore la défense
// Donjon
const DUNGEON_TOP = 100; // le mur du fond occupe le haut de l'écran
const WALK_SPEED = 240; // entrée / sortie des salles
const HEROES = 'heroes';
const MONSTERS = 'monsters';

class Battle extends EventEmitter {
  /*
   * opts.solo : partie du mode Solo (V2), { kind: 'expedition' | 'boss', level, difficulty } — un seul joueur,
   * sans potion ; l'Expédition remplace les salles et le sondage du donjon par des profondeurs et des reliques.
   */
  constructor(opts = {}) {
    super();
    this.solo = opts.solo || null;
    this.speed = 1; // vitesse de la simulation (mode Solo : ×1 ou ×2)
    this.phase = 'idle'; // idle | queue | ready | battle | ended
    this.mode = 'br';
    this.bossId = 'troll'; // boss choisi par l'admin pour le Combat de Boss (voir Rules.BOSSES)
    // Combat de Boss multijoueur : difficulté votée pendant la file (Rules.BOSS_RAID_DIFF), ou imposée par l'admin
    this.bossDiff = 'normal';
    this.bossDiffFixed = null;
    this.diffVotes = new Map(); // votant (« t:login » / « u:id ») → difficulté
    this.event = null; // événement de la bataille en cours (voir Rules.BATTLE_EVENTS)
    this.fogs = [];
    this.meteors = [];
    this.slams = [];
    this.zones = [];
    this.participants = new Map();
    this.queueEndsAt = null;
    this.queueTimer = null;
    this.fighters = [];
    this.players = [];
    this.boss = null;
    this.dungeon = null;
    this.events = [];
    this.time = 0;
    this.interval = null;
    this.result = null;
  }

  publicQueue() {
    return {
      phase: this.phase,
      mode: this.mode,
      boss: this.mode === 'boss' || this.mode === 'worldboss' || (this.mode === 'rush' && this.rush) ? this.bossId : null,
      queueEndsAt: this.queueEndsAt,
      participants: [...this.participants.values()].map((p) => ({
        key: p.key, name: p.name, bot: !!p.bot, level: p.level, cls: p.cls || null, look: p.look, app: p.app || null, title: p.title || null,
        clan: p.clan || undefined, power: p.power || undefined,
      })),
      // L'événement n'est révélé qu'au lancement de la bataille.
      event: this.phase === 'battle' || this.phase === 'ended' ? this.event : null,
      result: this.result,
      poll: this.publicPoll(),
      solo: this.soloInfo(),
      tourney: this.publicTourney(),
      diffVote: this.publicDiffVote(),
      bossDiff: this.mode === 'boss' && !this.solo && (this.phase === 'battle' || this.phase === 'ended') ? this.bossDiff : undefined,
      worldCrowd: this.mode === 'worldboss' && (this.phase === 'battle' || this.phase === 'ended') && this.worldCrowd > 1 ? { mult: this.worldCrowd, players: this.worldPlayers } : undefined,
      party: this.mode === 'party' ? this.partyGame : undefined, // mini-jeu tiré à l'ouverture de la file
      ptour: this.publicPartyTour(), // Tournoi Looteur-Party : ordre des mini-jeux (jamais les points avant la fin)
    };
  }

  changed() {
    this.emit('queue', this.publicQueue());
  }

  openQueue(seconds, mode = 'br', bossId = 'troll', difficulty = null) {
    if (this.phase === 'battle') throw new Error('Une bataille est en cours');
    if (!Rules.GAME_MODES[mode]) throw new Error('Mode de jeu inconnu');
    if (mode === 'boss' && !Rules.bossInfo(bossId)) throw new Error('Boss inconnu');
    if (difficulty && difficulty !== 'vote' && !Rules.BOSS_RAID_DIFF[difficulty]) throw new Error('Difficulté inconnue');
    this.diffVotes = new Map();
    this.bossDiffFixed = mode === 'boss' && difficulty && difficulty !== 'vote' ? difficulty : null;
    this.bossDiff = this.bossDiffFixed || 'normal';
    this.bossId = mode === 'boss' ? bossId : mode === 'worldboss' ? Rules.WORLD_BOSS.def.id : 'troll';
    // Looteur-Party : le mini-jeu choisi par l'admin (3e paramètre), sinon tiré au hasard
    this.partyGame = mode === 'party' ? (Rules.PARTY.games[bossId] ? bossId : Rules.PARTY_GAMES[Math.floor(Math.random() * Rules.PARTY_GAMES.length)]) : null;
    this.party = null;
    this.ptour = null;
    this.rush = null;
    this.stopLoop();
    this.emit('cleared'); // la bataille précédente n'aura pas lieu : paris remboursés
    this.participants.clear();
    this.mode = mode;
    this.event = null;
    this.result = null;
    this.fighters = [];
    this.phase = 'queue';
    this.queueEndsAt = Date.now() + seconds * 1000;
    clearTimeout(this.queueTimer);
    this.queueTimer = setTimeout(() => this.closeQueue(), seconds * 1000);
    this.changed();
  }

  closeQueue() {
    if (this.phase !== 'queue') return;
    clearTimeout(this.queueTimer);
    this.phase = 'ready';
    this.queueEndsAt = null;
    this.changed();
  }

  reset() {
    if (this.phase === 'battle') this.stopLoop();
    clearTimeout(this.queueTimer);
    this.emit('cleared');
    this.event = null;
    this.phase = 'idle';
    this.participants.clear();
    this.queueEndsAt = null;
    this.fighters = [];
    this.players = [];
    this.boss = null;
    this.dungeon = null;
    this.koth = null;
    this.clans = null;
    this.gold = null;
    this.rush = null;
    this.tourney = null;
    this.party = null;
    this.ptour = null;
    this.webs = [];
    this.slams = [];
    this.result = null;
    this.changed();
    this.emit('frame', this.frame());
  }

  /*
   * participant = { key, userId, name, bot, level, stats (dérivées), look }
   * Retourne false si déjà inscrit ou si la file est fermée.
   */
  join(participant) {
    if (this.phase !== 'queue') return false;
    if (this.participants.has(participant.key)) return false;
    if (this.mode === 'tourney' && this.participants.size >= Rules.TOURNEY.maxPlayers) return false; // tableau complet
    // Guerre des clans : l'équipe demandée (!rouge / !bleu), sinon la moins nombreuse.
    if (this.mode === 'clans') participant.clan = Rules.CLANS.teams[participant.clan] ? participant.clan : this.smallerClan();
    else delete participant.clan;
    this.participants.set(participant.key, participant);
    this.changed();
    return true;
  }

  smallerClan() {
    const n = { rouge: 0, bleu: 0 };
    for (const p of this.participants.values()) if (n[p.clan] !== undefined) n[p.clan] += 1;
    if (n.rouge === n.bleu) return Math.random() < 0.5 ? 'rouge' : 'bleu';
    return n.rouge < n.bleu ? 'rouge' : 'bleu';
  }

  // ---------- Vote de la difficulté (Combat de Boss multijoueur) ----------

  // Une voix par personne pendant la file (ouverte ou fermée), la dernière compte. `choice` : identifiant ou commande.
  voteDifficulty(voter, choice) {
    if (this.mode !== 'boss' || this.solo || this.bossDiffFixed || (this.phase !== 'queue' && this.phase !== 'ready')) return null;
    const id = Rules.BOSS_RAID_DIFF[choice] ? choice : Rules.raidDiffFromCommand(choice);
    if (!id) return null;
    this.diffVotes.set(voter, id);
    this.changed();
    return id;
  }

  diffCounts() {
    const counts = Object.fromEntries(Rules.BOSS_RAID_ORDER.map((d) => [d, 0]));
    for (const d of this.diffVotes.values()) counts[d] += 1;
    return counts;
  }

  // Difficulté en tête (égalité : tirée au sort parmi les ex aequo ; sans vote : Normal)
  leadingDiff(random = false) {
    if (this.bossDiffFixed) return this.bossDiffFixed;
    const counts = this.diffCounts();
    const best = Math.max(...Object.values(counts));
    if (!best) return 'normal';
    const top = Rules.BOSS_RAID_ORDER.filter((d) => counts[d] === best);
    return random ? top[Math.floor(Math.random() * top.length)] : top[top.length - 1];
  }

  publicDiffVote() {
    if (this.mode !== 'boss' || this.solo || (this.phase !== 'queue' && this.phase !== 'ready')) return undefined;
    const counts = this.diffCounts();
    return { fixed: this.bossDiffFixed || undefined, leading: this.leadingDiff(), total: this.diffVotes.size, options: Rules.BOSS_RAID_ORDER.map((id) => ({ id, votes: counts[id] })) };
  }

  // Changer d'équipe tant que la file est ouverte ou fermée (pas pendant la bataille).
  setClan(key, clan) {
    const p = this.participants.get(key);
    if (this.mode !== 'clans' || !p || !Rules.CLANS.teams[clan] || (this.phase !== 'queue' && this.phase !== 'ready')) return false;
    if (p.clan === clan) return false;
    p.clan = clan;
    this.changed();
    return true;
  }

  start(refresh, event = null) {
    if (this.phase !== 'queue' && this.phase !== 'ready') throw new Error('Aucune file ouverte');
    const info = Rules.GAME_MODES[this.mode];
    if (this.participants.size < info.minPlayers) {
      throw new Error(info.minPlayers > 1 ? `Il faut au moins ${info.minPlayers} combattants` : 'Il faut au moins 1 combattant');
    }
    clearTimeout(this.queueTimer);
    this.queueEndsAt = null;
    if (this.mode !== 'br') event = null; // les événements ne concernent que le Battle Royale

    // Stats recalculées au lancement ; l'équipe choisie (Guerre des clans) est conservée.
    const list = [...this.participants.values()].map((p) => (refresh ? { ...refresh(p), clan: p.clan } : p));
    this.players = list.map((p) => this.makePlayer(p, event));
    if (this.solo) {
      const table = this.solo.kind === 'expedition' ? Rules.EXPEDITION.classMult : Rules.BOSS_SOLO_CLASS;
      for (const f of this.players) {
        const cm = table[f.cls || 'none'] || table.none;
        f.maxHp = Math.round(f.maxHp * cm.hp);
        f.hp = f.maxHp;
        f.damage *= cm.damage;
        if (cm.regen != null) f.regen *= cm.regen; // Prêtre : régénération réduite face au boss
      }
    }
    this.fighters = [...this.players];
    this.boss = null;
    this.dungeon = null;
    this.koth = null;
    this.clans = null;
    this.gold = null;
    this.rush = null;
    this.tourney = null;
    this.webs = [];
    this.firstBlood = false;
    this.event = event;
    this.fogs = [];
    this.meteors = [];
    this.slams = [];
    this.zones = []; // zones des ultimes (météores, flèches, poison)
    this.nextFog = 0;
    this.nextMeteor = 2;
    this.time = 0;
    this.events = [];
    this.result = null;

    if (this.mode === 'br' || this.mode === 'koth') {
      const positions = spawnPositions(this.players.length);
      this.players.forEach((f, i) => Object.assign(f, positions[i]));
      // Équilibrage par la puissance (comme la Guerre des clans) : chacun face à la puissance moyenne des autres ;
      // le plus faible est renforcé (vie et dégâts). Pas en entraînement (duel contre un mannequin : balance = false).
      if (this.balance !== false && this.players.length > 1) {
        const total = this.players.reduce((a, p) => a + (p.power || 1), 0);
        for (const p of this.players) {
          const others = (total - (p.power || 1)) / (this.players.length - 1);
          const m = Rules.powerUnderdog(others, p.power || 1);
          p.boost = m > 1 ? m : undefined;
          if (m > 1) { p.maxHp = Math.round(p.maxHp * m); p.hp = p.maxHp; p.damage *= m; }
        }
      }
      if (this.mode === 'koth') {
        const K = Rules.KOTH;
        this.koth = { hill: { x: ARENA.w / 2, y: ARENA.h / 2, r: K.hill.radius }, next: null, moveAt: K.hill.moveEvery, king: null };
        for (const f of this.players) f.score = 0;
      }
    } else if (this.mode === 'gold') {
      this.setupGold();
    } else if (this.mode === 'tourney') {
      this.setupTourney();
    } else if (this.mode === 'clans') {
      this.setupClans();
    } else if (this.mode === 'boss') {
      if (!this.solo) this.bossDiff = this.leadingDiff(true); // difficulté votée pendant la file
      this.setupBoss();
    } else if (this.mode === 'worldboss') {
      this.setupWorldBoss();
    } else if (this.mode === 'party') {
      this.party = party.create(this.partyGame, this.players); // (les stats ne servent pas)
    } else if (this.mode === 'partytour') {
      this.setupPartyTour();
    } else if (this.mode === 'rush') {
      this.setupRush();
    } else {
      // Écran noir « SALLE 1 », puis les aventuriers entrent par la gauche.
      this.dungeon = {
        room: 0, stage: 'dark', stageT: (this.solo ? Rules.EXPEDITION.stages : Rules.DUNGEON.stages).dark * 0.35, fightStart: 0, enraged: false,
        poll: null, lastPoll: null, boons: [], monsterMult: 1, rewardMult: 1, // sondages (voir DUNGEON_POLL)
        cleared: 0, relics: [], relicChoice: null, keys: 0, // Expédition (mode Solo) ; keys : Clés de boss trouvées
      };
      this.monsters = [];
      for (const p of this.players) { p.x = -60; p.y = ARENA.h / 2; }
    }

    this.phase = 'battle';
    this.changed();
    this.emit('start', this.players); // (les potions des joueurs sont consommées au lancement)
    this.interval = setInterval(() => this.loopStep(), TICK_MS);
  }

  // Un intervalle de la boucle : plusieurs pas de simulation en accéléré (mode Solo), chacun diffuse sa frame.
  loopStep() {
    for (let i = 0; i < (this.speed || 1) && this.phase === 'battle'; i++) this.tick(TICK_MS / 1000);
  }

  // Résumé du mode Solo pour l'affichage (null hors Solo).
  soloInfo() {
    if (!this.solo) return undefined;
    const d = this.dungeon;
    return {
      kind: this.solo.kind,
      speed: this.speed,
      training: this.solo.training || undefined,
      difficulty: this.solo.difficulty || undefined,
      // Gains déjà assurés (Expédition) : les étages nettoyés
      reward: this.solo.kind === 'expedition' && d ? Rules.expeditionReward(d.cleared, d.rewardMult) : undefined,
      keys: this.solo.kind === 'expedition' && d && d.keys ? d.keys : undefined, // Clés de boss déjà assurées
    };
  }

  setSpeed(speed) {
    this.speed = Rules.SOLO.speeds.includes(speed) ? speed : 1;
    this.changed();
  }

  // Mode Solo : le joueur abandonne (l'Expédition rapporte les étages déjà nettoyés).
  abandon() {
    if (this.phase !== 'battle') return false;
    this.abandoned = true;
    this.finishCoop(false);
    return true;
  }

  makePlayer(p, event) {
    const combat = Rules.classInfo(p.cls).combat;
    const s = p.stats;
    return fighter({
      key: p.key,
      userId: p.userId || null,
      bot: p.bot ? true : undefined,
      name: p.name,
      title: p.title || null,
      app: p.app || null,
      cls: p.cls || null,
      look: p.look,
      level: p.level,
      power: p.power || Rules.powerScore(p.level, 0), // récompenses équilibrées (modes PvP)
      kind: 'player',
      team: Rules.GAME_MODES[this.mode].coop ? HEROES : p.key, // Battle Royale, Roi de la Colline : chacun pour soi
      hp: s.maxHp,
      maxHp: s.maxHp,
      damage: s.damage,
      reduction: s.reduction,
      speed: s.speed * (event === 'fast' ? FAST_SPEED_MULT : 1),
      dodge: s.dodge,
      crit: s.crit || 0,
      cooldown: s.cooldown || Rules.BASE_ATTACK_COOLDOWN,
      lifesteal: s.lifesteal || 0,
      clan: p.clan || null,
      pet: p.pet || null, // compagnon de combat (familier débloqué, purement cosmétique)
      antidote: p.antidote ? true : undefined, // énigme de GROKK.EXE résolue (+15 % de dégâts contre le World Boss)
      luck: s.luck || 0, // Ruée vers l'or : agrandit le rayon de ramassage
      precision: s.precision || 0,
      thorns: s.thorns || 0,
      // Comportement de classe, ajusté par la tactique choisie sur la fiche (posture, cible, distance de recul)
      range: combat.range || 40,
      taunt: combat.taunt || 1,
      kite: kiteFor(p, combat),
      hunter: !!combat.hunter,
      stance: p.tactics && Rules.TACTICS.stance[p.tactics.stance] ? p.tactics.stance : 'equilibre',
      targetPref: p.tactics && Rules.TACTICS.target[p.tactics.target] && p.tactics.target !== 'auto' ? p.tactics.target : (combat.hunter ? 'faible' : 'proche'),
      // Immobile un instant après chaque attaque (moins longtemps avec une bonne vitesse d'attaque)
      recovery: (combat.recovery || 0) / Math.max(0.1, s.attackSpeed || 1),
      techs: (p.techs || []).filter((id) => !Rules.techBlocker(p.cls, p.level, id)),
      regen: combat.regen || 0,
      projectile: combat.projectile || null,
      aoeRadius: combat.aoeRadius || 0,
      aoeRatio: combat.aoeRatio || 0,
      cd: Math.random() * 0.5,
      // Arbre de compétences : spécialisation, ultime et temps de remplissage de la barre de stamina
      spec: p.spec || null,
      ult: p.ult && Rules.ULTS[p.ult.id] ? p.ult : null,
      staminaTime: s.staminaTime || Rules.STAMINA.baseTime.none,
      // Potion équipée pour cette partie (déclenchée au plus une fois)
      // Pas de potion dans le mode bonus (rien à consommer ni à afficher)
      consumable: this.mode !== 'gold' && !this.solo && p.consumable && Rules.CONSUMABLES[p.consumable] ? p.consumable : null,
    });
  }

  // ---------- Combat de Boss ----------

  /*
   * World Boss : le Père Grokk avec la vie commune du site (`this.world` = { hp, maxHp }, posé par index.js avant le
   * lancement). Ses phases déjà passées (vie globale sous 66 % / 33 %) sont appliquées d'office, sans annonce.
   */
  setupWorldBoss() {
    this.setupBoss();
    const b = this.boss;
    const W = this.world || { hp: Rules.WORLD_BOSS.maxHp, maxHp: Rules.WORLD_BOSS.maxHp };
    b.maxHp = Math.max(1, Math.round(W.maxHp));
    b.hp = Math.max(1, Math.min(b.maxHp, Math.round(W.hp)));
    this.worldStartHp = b.hp;
    const B = Rules.WORLD_BOSS.def;
    while (b.phase < B.phases.length && b.hp / b.maxHp <= B.phases[b.phase].at) {
      const ph = B.phases[b.phase];
      b.phase += 1;
      b.dmgMult *= ph.damageMult;
      b.cooldown /= ph.attackSpeedMult;
      b.slamEvery *= 0.8;
    }
    b.nextSpecial = 0;
    // Coup de pouce : ×2 dès 4 joueurs, ×3 dès 8 (joueurs humains présents au lancement, morts compris ensuite)
    this.worldPlayers = this.players.filter((p) => !p.bot).length;
    this.worldCrowd = Rules.worldBossCrowdMult(this.worldPlayers);
    // GROKK.EXE (le Père Grokk infecté) parle : une réplique au lancement, puis toutes les 20 à 32 s
    this.worldTaunt = Rules.loreTaunt('start');
    this.tauntAt = Rules.LORE.tauntFirst;
    this.tauntN = 0;
  }

  // Une réplique de GROKK.EXE (bulle au-dessus de lui dans l'arène, gardée par index.js pour le terminal)
  worldTaunts() {
    if (this.time < this.tauntAt || !this.boss || !this.boss.alive) return;
    const LO = Rules.LORE;
    const low = this.boss.hp / this.boss.maxHp < 0.1;
    const text = this.tauntN === 0 ? this.worldTaunt
      : low && Math.random() < 0.5 ? Rules.loreTaunt('low')
        : Math.random() < LO.cipherChance ? Rules.loreTaunt('cipher') : Rules.loreTaunt('fight');
    this.tauntN += 1;
    this.tauntAt = this.time + LO.tauntEvery[0] + Math.random() * (LO.tauntEvery[1] - LO.tauntEvery[0]);
    this.events.push({ t: 'taunt', text });
    this.emit('taunt', text);
  }

  // World Boss : fin à sa chute, quand tous les héros sont tombés, ou au bout de 2 min
  checkWorldBossEnd() {
    if (!this.boss.alive) { this.clearAdds(); this.finishCoop(true); } else if (!this.players.some((p) => p.alive) || this.time >= Rules.WORLD_BOSS.duration) this.finishCoop(false);
  }

  setupBoss() {
    const positions = spawnPositions(this.players.length, { x0: 60, y0: 70, x1: 470, y1: ARENA.h - 60 });
    this.players.forEach((f, i) => Object.assign(f, positions[i]));
    this.adds = []; // œufs, dragonnets, cristaux, illusions, copies, serviteurs, araignées, cocons
    this.addSeq = 0;
    this.webs = [];
    this.firewalls = []; // colonnes et cercles de feu de Daedra (infranchissables)
    this.spawnBoss(this.bossId);
  }

  /*
   * Fait entrer un boss. `scale` : multiplicateurs supplémentaires { hp, damage } (Boss Rush).
   * Les créatures du boss précédent (Boss Rush) ont déjà disparu.
   */
  spawnBoss(bossId, scale = { hp: 1, damage: 1 }) {
    const B = Rules.bossInfo(bossId);
    const avgLevel = this.players.reduce((a, p) => a + (p.level || 1), 0) / Math.max(1, this.players.length);
    let st = Rules.bossStats(this.players.length, B.id, avgLevel);
    let addScale = { hp: Rules.bossLevelScale(avgLevel) * scale.hp, damage: scale.damage }; // copies du Mimic
    const raid = !this.solo ? Rules.BOSS_RAID_DIFF[this.mode === 'boss' ? this.bossDiff : 'normal'] : null;
    if (raid) {
      // Multijoueur : selon la puissance du groupe et la difficulté votée (Boss Rush : toujours « Normal », puis sa montée)
      const avgPower = this.players.reduce((a, p) => a + (p.power || 1), 0) / Math.max(1, this.players.length);
      const pw = Rules.raidPowerScale(avgPower);
      st = Rules.raidBossStats(this.players.length, B.id, avgPower, this.mode === 'boss' ? this.bossDiff : 'normal', avgLevel);
      const T = Rules.BOSS_RAID.boss[B.id] || { hp: 1, damage: 1 }; // correctif du boss, aussi pour ses créatures
      addScale = { hp: Rules.raidHpScale(avgPower, avgLevel) * Math.sqrt(raid.hp) * T.hp * scale.hp, damage: Math.pow(pw, Rules.BOSS_RAID.dmgExp) * Math.pow(raid.damage, 0.8) * T.damage * scale.damage };
      this.healTaken = raid.healTaken || 1;
    }
    if (this.solo) { // Défi des boss : renforcé selon la difficulté choisie
      const D = Rules.BOSS_CHALLENGE[this.solo.difficulty] || Rules.BOSS_CHALLENGE.normal;
      const sc = Rules.BOSS_SOLO_SCALE[B.id];
      st.maxHp = Math.round(st.maxHp * sc.hp * D.hp);
      st.damage = Math.round(st.damage * sc.damage * D.damage * 10) / 10;
      addScale.hp *= D.ultimate ? Math.sqrt(D.hp) : D.hp;
      addScale.damage *= D.ultimate ? D.damage ** 0.7 : D.damage;
      this.healTaken = D.healTaken || 1; // défis ultimes : soins et vol de vie du héros réduits
    }
    st.maxHp = Math.round(st.maxHp * scale.hp);
    st.damage = Math.round(st.damage * scale.damage * 10) / 10;
    this.fighters = this.fighters.filter((f) => f !== this.boss);
    this.boss = fighter({
      key: 'boss',
      name: B.name,
      kind: B.kind,
      isBoss: true,
      bossId: B.id,
      team: MONSTERS,
      x: ARENA.w * 0.72,
      y: ARENA.h / 2 + 20,
      r: B.radius,
      hp: st.maxHp,
      maxHp: st.maxHp,
      damage: st.damage,
      reduction: B.reduction,
      speed: B.speed,
      dodge: B.dodge,
      crit: 0.05,
      cooldown: B.cooldown,
      precision: B.precision,
      range: B.range || 40,
      kite: B.kite || 0,
      projectile: B.projectile || null,
      poison: B.poison ? { ...B.poison } : null, // morsures venimeuses (Maexxna)
      cleave: B.cleaveRadius ? { r: B.cleaveRadius, ratio: B.cleaveRatio } : false,
      cd: 1,
    });
    const every = B.specialEvery || B.slam.every;
    Object.assign(this.boss, {
      phase: 0,
      enraged: false,
      bornAt: this.time, // la rage finale et la durée maximale comptent depuis son arrivée (Boss Rush)
      addScale,
      flying: false, // Dragon en vol : intouchable au corps à corps
      away: false, // Dragon parti au nid, Maexxna au plafond : intouchable
      shielded: false, // Magicien derrière son bouclier : intouchable
      guarded: false, // Mimic protégé par ses copies : dégâts subis réduits
      leaping: false, // Mimic en plein bond
      flyMinRange: B.flight ? B.flight.minRange : 0,
      slamEvery: every, // attaques spéciales (le nom vient du Troll)
      slamIn: every * 0.7,
      nextSpecial: 0,
      blinkIn: B.blinkEvery || 0,
      script: [], // grandes étapes à franchir selon la vie (vol, nid, bouclier, illusions, copies, cocons…)
      stage: null, // étape en cours : { kind, until, … }
    });
    const b = this.boss;
    // Défis ultimes : attaques spéciales plus fréquentes, coups plus rapides, rage finale plus tôt
    const DC = this.solo ? Rules.BOSS_CHALLENGE[this.solo.difficulty] : raid;
    if (DC && DC.special) { b.slamEvery /= DC.special; b.slamIn = b.slamEvery * 0.7; }
    if (DC && DC.attackSpeed) b.cooldown /= DC.attackSpeed;
    b.enrageAt = (this.solo && DC && DC.enrageAt) || B.enrageAt;
    if (B.flight) for (const at of B.flight.at) b.script.push({ at, kind: 'flight' });
    if (B.nest) b.script.push({ at: B.nest.at, kind: 'nest' });
    if (B.shield) for (const at of B.shield.at) b.script.push({ at, kind: 'shield' });
    if (B.clones) b.script.push({ at: B.clones.at, kind: 'clones' });
    if (B.copies) B.copies.at.forEach((at, i) => b.script.push({ at, kind: 'copies', count: B.copies.counts[i] }));
    if (B.freeze) {
      b.script.push({ at: B.marks[0], kind: 'chill' }); // phase 2 : 2 héros gelés à la fois
      b.script.push({ at: B.raise.at, kind: 'raise' }); // phase 3 : les morts se relèvent (sinon 3 puis 2 gelés)
      b.ice = { next: this.time + B.freeze.first, step: 0, level: 0, last: [] };
      b.copied = [];
    }
    if (B.copies) b.copied = [];
    if (B.cocoon) for (const at of B.cocoon.at) b.script.push({ at, kind: 'cocoon' });
    if (B.ceiling) b.script.push({ at: B.ceiling.at, kind: 'ceiling' });
    if (B.frenzy) b.script.push({ at: B.frenzy.at, kind: 'frenzy' });
    if (B.webs) {
      b.webIn = 2;
      b.spiderIn = B.spiders.every * 0.6;
    }
    // Ether : intangibilité (mains spectrales), feux follets, furie ; il esquive et riposte
    if (B.intangible) for (const at of B.intangible.at) b.script.push({ at, kind: 'intangible' });
    if (B.wisps) b.script.push({ at: B.wisps.at, kind: 'wisps' });
    if (B.fury) b.script.push({ at: B.fury.at, kind: 'fury' });
    b.counter = B.counter || 0;
    // Lilith : illusions, chapeau à chatons, neuvième vie
    if (B.illusions) B.illusions.at.forEach((at, i) => b.script.push({ at, kind: 'illusions', count: B.illusions.counts[i] }));
    if (B.hat) b.script.push({ at: B.hat.at, kind: 'hat' });
    if (B.ninelives) b.script.push({ at: B.ninelives.at, kind: 'ninelives' });
    // Daedra : portails infernaux, embrasement ; démons de feu réguliers
    if (B.portals) b.script.push({ at: B.portals.at, kind: 'portals' });
    if (B.inferno) b.script.push({ at: B.inferno.at, kind: 'inferno' });
    if (B.demons) { b.demonIn = B.demons.every * 0.5; b.demonEvery = B.demons.every; }
    b.script.sort((a, c) => c.at - a.at);
    this.fighters.push(b);
    return b;
  }

  // Intouchable pour cet attaquant ? (Dragon en vol ou parti, Magicien protégé par son bouclier)
  immune(target, attacker) {
    if (target.away || target.shielded || target.intangible || target.protectUntil > this.time) return true;
    // Gelé par la Liche, ou enfermé dans un cocon de Maexxna : on ne peut plus le cibler ni le blesser.
    if (target.iceUntil > this.time || target.cocooned) return true;
    return !!(target.flying && attacker && attacker.range < target.flyMinRange);
  }

  updateBoss(dt) {
    const b = this.boss;
    const B = Rules.bossInfo(b.bossId);
    if (b.alive) {
      // Phases du Troll à 66 % et 33 % de vie
      while (b.phase < B.phases.length && b.hp / b.maxHp <= B.phases[b.phase].at) {
        const ph = B.phases[b.phase];
        b.phase += 1;
        b.dmgMult *= ph.damageMult;
        b.cooldown /= ph.attackSpeedMult;
        b.slamEvery *= 0.8;
        this.events.push({ t: 'bossPhase', phase: b.phase, label: ph.label });
      }
      if (!b.enraged && this.time - (b.bornAt || 0) >= (b.enrageAt || B.enrageAt)) {
        b.enraged = true;
        b.dmgMult *= B.enrageMult;
        this.events.push({ t: 'bossEnrage' });
      }
      // Grandes étapes (une à la fois) quand la vie passe sous un seuil
      if (!b.stage && b.script.length && b.hp / b.maxHp <= b.script[0].at) {
        const step = b.script.shift();
        b.phase += 1;
        if (step.kind === 'flight') this.startFlight(B);
        else if (step.kind === 'nest') this.startNest(B);
        else if (step.kind === 'shield') this.startShield(B);
        else if (step.kind === 'clones') this.splitClones(B);
        else if (step.kind === 'copies') this.spawnCopies(B, step.count);
        else if (step.kind === 'chill') this.licheChill(B);
        else if (step.kind === 'raise') this.licheRaise(B);
        else if (step.kind === 'cocoon') this.spinCocoons(B);
        else if (step.kind === 'ceiling') this.startCeiling(B);
        else if (step.kind === 'frenzy') this.startFrenzy(B);
        else if (step.kind === 'intangible') this.startIntangible(B);
        else if (step.kind === 'wisps') this.spawnWisps(B);
        else if (step.kind === 'fury') this.startFury(B);
        else if (step.kind === 'illusions') this.startIllusions(B, step.count);
        else if (step.kind === 'hat') this.spawnHat(B);
        else if (step.kind === 'ninelives') this.nineLives(B);
        else if (step.kind === 'portals') this.openPortals(B);
        else if (step.kind === 'inferno') this.startInferno(B);
      }
      if (b.vanish) this.updateVanish(B);
      else if (b.stage) this.updateStage(dt, B);
      else this.bossSpecials(dt, B);
      if (b.shuffleAt && this.time >= b.shuffleAt) this.doShuffle(B);
      if (B.wisps) this.updateWisps();
      if (B.hat) this.updateHat(dt, B);
      if (B.demons) this.updateDemons(dt, B);
      if (B.portals) this.updatePortals(dt, B);
      if (b.bossId === 'sorcier') this.updateCurses(B);
      if (B.copies) b.guarded = this.adds.some((a) => a.kind === 'copie' && a.alive);
      if (B.freeze) this.updateFreeze(dt, B);
      if (B.escape) this.licheEscape(dt, B);
      if (B.webs) this.updateWebs(dt, B);
      if (B.cocoon) this.updateCocoons(dt, B);
    }
    this.resolveSlams(dt);
  }

  // Attaques spéciales au sol, annoncées avant l'impact.
  bossSpecials(dt, B) {
    const b = this.boss;
    const heroes = this.players.filter((p) => p.alive);
    if (!heroes.length) return;
    if (B.blinkEvery) {
      b.blinkIn -= dt;
      if (b.blinkIn <= 0) {
        b.blinkIn = B.blinkEvery;
        this.blink(b, { x: 220 + Math.random() * (ARENA.w - 440), y: 230 + Math.random() * (ARENA.h - 320) });
      }
    }
    b.slamIn -= dt;
    if (b.slamIn > 0) return;
    b.slamIn = b.slamEvery;
    const n = b.nextSpecial;
    b.nextSpecial = 1 - n;
    if (B.id === 'pere_grokk') {
      // Père Grokk : onde de choc, cadeaux piégés sur les héros, puis charge de rennes (une bande qui traverse l'arène)
      const k = b.wbStep = ((b.wbStep || 0) + 1) % 3;
      if (k === 1) this.slams.push({ kind: 'slam', x: b.x, y: b.y, r: B.slam.radius, t: B.slam.warn, warn: B.slam.warn, ratio: B.slam.ratio });
      else if (k === 2) {
        const G = B.gifts;
        const targets = [...heroes].sort(() => Math.random() - 0.5).slice(0, G.count);
        for (const h of targets) this.slams.push({ kind: 'gift', x: h.x + (Math.random() - 0.5) * 30, y: h.y + (Math.random() - 0.5) * 30, r: G.radius, t: G.warn, warn: G.warn, ratio: G.ratio });
      } else {
        const R = B.reindeer;
        const spot = densestSpot(heroes, 120);
        const fromLeft = Math.random() < 0.5;
        this.slams.push({ kind: 'reindeer', line: true, x: fromLeft ? 0 : ARENA.w, y: spot.y, tx: fromLeft ? ARENA.w : 0, ty: spot.y, w: R.width, r: 0, t: R.warn, warn: R.warn, ratio: R.ratio });
      }
      b.nextSpecial = 0;
    } else if (B.id === 'troll') {
      // Onde de choc autour de lui, puis rocher sur le plus gros groupe
      if (n === 0) this.slams.push({ kind: 'slam', x: b.x, y: b.y, r: B.slam.radius, t: B.slam.warn, warn: B.slam.warn, ratio: B.slam.ratio });
      else {
        const spot = densestSpot(heroes, B.slam.rockRadius);
        this.slams.push({ kind: 'rock', x: spot.x, y: spot.y, r: B.slam.rockRadius, t: B.slam.warn, warn: B.slam.warn, ratio: B.slam.ratio, fx: b.x, fy: b.y - 60 });
      }
    } else if (B.id === 'dragon') {
      // Souffle de feu en cône vers le plus gros groupe, puis coup de queue autour de lui
      if (n === 0) {
        const spot = densestSpot(heroes, 120);
        const angle = Math.atan2(spot.y - b.y, spot.x - b.x);
        this.slams.push({ kind: 'cone', x: b.x, y: b.y, r: B.breath.length, angle, half: B.breath.angle, t: B.breath.warn, warn: B.breath.warn, ratio: B.breath.ratio });
      } else {
        this.slams.push({ kind: 'tail', x: b.x, y: b.y, r: B.tail.radius, t: B.tail.warn, warn: B.tail.warn, ratio: B.tail.ratio });
      }
    } else if (B.id === 'mimic') {
      if (n === 0) {
        // Vomi : le contenu de son ventre, en cône vers le plus gros groupe
        const V = B.vomit;
        const ids = Object.keys(V.loot);
        const loot = ids[Math.floor(Math.random() * ids.length)];
        const L = V.loot[loot];
        const spot = densestSpot(heroes, 120);
        const angle = Math.atan2(spot.y - b.y, spot.x - b.x);
        this.slams.push({
          kind: 'vomit', cone: true, loot, x: b.x, y: b.y, r: V.length, angle, half: V.angle, t: V.warn, warn: V.warn, ratio: L.ratio,
          bleed: L.bleed, poison: L.poison, duration: L.duration, slow: L.slow, stun: L.stun,
        });
        this.events.push({ t: 'vomitWarn', loot });
      } else {
        // Bond sur le héros le plus éloigné (il atterrit à l'impact)
        const far = heroes.reduce((a, h) => (Math.hypot(h.x - b.x, h.y - b.y) > Math.hypot(a.x - b.x, a.y - b.y) ? h : a), heroes[0]);
        b.leaping = true;
        b.targetKey = null;
        this.slams.push({ kind: 'leap', leap: true, x: far.x, y: far.y, r: B.leap.radius, t: B.leap.warn, warn: B.leap.warn, ratio: B.leap.ratio, fx: b.x, fy: b.y });
      }
    } else if (B.id === 'liche') {
      // Rotation sur trois attaques : pics, lance de givre, nova
      const k = (b.licheTurn = ((b.licheTurn || 0) + 1) % 3);
      b.nextSpecial = 0;
      if (k === 2) {
        // Lance de givre : une ligne droite jusqu'au héros le plus éloigné (et au-delà)
        const L = B.lance;
        const far = heroes.reduce((a, h) => (Math.hypot(h.x - b.x, h.y - b.y) > Math.hypot(a.x - b.x, a.y - b.y) ? h : a), heroes[0]);
        const ang = Math.atan2(far.y - b.y, far.x - b.x);
        this.slams.push({
          kind: 'lance', line: true, x: b.x, y: b.y, tx: b.x + Math.cos(ang) * L.length, ty: b.y + Math.sin(ang) * L.length, w: L.width,
          r: L.length, t: L.warn, warn: L.warn, ratio: L.ratio, slow: L.slow, duration: L.slowFor,
        });
      } else if (k === 1) {
        // Pics de glace sous quelques héros (dégâts + ralentissement)
        const S = B.spikes;
        const count = Math.min(S.max, S.base + Math.floor(heroes.length / S.perPlayers));
        const pick = [...heroes].sort(() => Math.random() - 0.5).slice(0, count);
        for (const h of pick) this.slams.push({ kind: 'spike', x: h.x, y: h.y, r: S.radius, t: S.warn, warn: S.warn, ratio: S.ratio, slow: S.slow, duration: S.slowFor });
      } else {
        const N = B.nova;
        this.slams.push({ kind: 'nova', x: b.x, y: b.y, r: N.radius, t: N.warn, warn: N.warn, ratio: N.ratio, slow: N.slow, duration: N.slowFor, follow: true });
      }
    } else if (B.id === 'maexxna') {
      if (n === 0) {
        // Jet de toile sur le plus gros groupe : dégâts, puis une toile reste au sol
        const W = B.webShot;
        const spot = densestSpot(heroes, W.radius);
        this.slams.push({ kind: 'webshot', web: true, x: spot.x, y: spot.y, r: W.radius, t: W.warn, warn: W.warn, ratio: W.ratio, fx: b.x, fy: b.y - 30 });
      } else {
        const S = B.spray;
        const spot = densestSpot(heroes, 120);
        const angle = Math.atan2(spot.y - b.y, spot.x - b.x);
        this.slams.push({ kind: 'spray', cone: true, x: b.x, y: b.y, r: S.length, angle, half: S.angle, t: S.warn, warn: S.warn, ratio: S.ratio, poison: S.poison, duration: S.duration });
      }
    } else if (B.id === 'ether') {
      // Rotation : hurlement autour de lui, chaînes spectrales vers des héros, moisson d'âmes sous leurs pieds
      const k = (b.turn = ((b.turn || 0) + 1) % 3);
      b.nextSpecial = 0;
      if (k === 1) {
        const W = B.wail;
        this.slams.push({ kind: 'wail', x: b.x, y: b.y, r: W.radius, t: W.warn, warn: W.warn, ratio: W.ratio, slow: W.slow, duration: W.slowFor, follow: true });
      } else if (k === 2) {
        const C = B.chains;
        const count = Math.min(C.max, C.base + Math.floor(heroes.length / C.perPlayers));
        for (const h of [...heroes].sort(() => Math.random() - 0.5).slice(0, count)) {
          const ang = Math.atan2(h.y - b.y, h.x - b.x);
          const len = Math.hypot(h.x - b.x, h.y - b.y) + 90;
          this.slams.push({ kind: 'chain', line: true, x: b.x, y: b.y, tx: b.x + Math.cos(ang) * len, ty: b.y + Math.sin(ang) * len, w: C.width, r: len, t: C.warn, warn: C.warn, ratio: C.ratio, stun: C.stun });
        }
      } else {
        const S = B.souls;
        const count = Math.min(S.max, S.base + Math.floor(heroes.length / S.perPlayers));
        for (const h of [...heroes].sort(() => Math.random() - 0.5).slice(0, count)) this.slams.push({ kind: 'soul', x: h.x, y: h.y, r: S.radius, t: S.warn, warn: S.warn, ratio: S.ratio, drain: S.drain });
      }
    } else if (B.id === 'lilith') {
      // Rotation : bond, éventail de cartes, disparition (frappe dans le dos), bonneteau
      const k = (b.turn = ((b.turn || 0) + 1) % 4);
      b.nextSpecial = 0;
      if (k === 1) {
        const far = heroes.reduce((a, h) => (Math.hypot(h.x - b.x, h.y - b.y) > Math.hypot(a.x - b.x, a.y - b.y) ? h : a), heroes[0]);
        b.leaping = true;
        b.targetKey = null;
        this.slams.push({ kind: 'leap', leap: true, x: far.x, y: far.y, r: B.pounce.radius, t: B.pounce.warn, warn: B.pounce.warn, ratio: B.pounce.ratio, fx: b.x, fy: b.y });
      } else if (k === 2) {
        const C = B.cards;
        const spot = densestSpot(heroes, 120);
        const angle = Math.atan2(spot.y - b.y, spot.x - b.x);
        this.slams.push({ kind: 'cards', cone: true, x: b.x, y: b.y, r: C.length, angle, half: C.angle, t: C.warn, warn: C.warn, ratio: C.ratio, bleed: C.bleed, duration: C.duration });
      } else if (k === 3) {
        const h = heroes[Math.floor(Math.random() * heroes.length)];
        b.vanish = { until: this.time + B.vanish.hide, target: h.key };
        b.away = true;
        b.targetKey = null;
        for (const f of this.fighters) if (f.targetKey === b.key) f.targetKey = null;
        this.events.push({ t: 'vanish', to: b.key, x: Math.round(b.x), y: Math.round(b.y) });
      } else {
        b.shuffleAt = this.time + B.shuffle.warn;
        this.events.push({ t: 'shuffleWarn', duration: B.shuffle.warn });
      }
    } else if (B.id === 'daedra') {
      // Rotation : colonnes de feu à travers l'arène, fouet infernal, cercle infernal autour d'un héros
      const k = (b.turn = ((b.turn || 0) + 1) % 3);
      b.nextSpecial = 0;
      if (k === 1) this.firePillar(B, densestSpot(heroes, 120));
      else if (k === 2) {
        const L = B.lash;
        const spot = densestSpot(heroes, 120);
        const angle = Math.atan2(spot.y - b.y, spot.x - b.x);
        this.slams.push({ kind: 'lash', cone: true, x: b.x, y: b.y, r: L.length, angle, half: L.angle, t: L.warn, warn: L.warn, ratio: L.ratio, poison: B.poison.dot * 1.5, duration: 3 });
      } else {
        const R = B.ring;
        const h = heroes[Math.floor(Math.random() * heroes.length)];
        this.slams.push({ kind: 'firering', band: R.width, x: h.x, y: h.y, r: R.radius, t: R.warn, warn: R.warn, ratio: R.ratio, ringWall: { life: R.life } });
        this.slams.push({ kind: 'ringblast', x: h.x, y: h.y, r: R.radius - R.width / 2, t: R.blastWarn, warn: R.blastWarn, delay: R.warn + R.life - R.blastWarn, ratio: R.blastRatio });
      }
    } else {
      // Malédiction sur quelques combattants, puis zones d'ombre sous leurs pieds
      if (n === 0) this.castCurse(B, heroes);
      else {
        const V = B.void;
        const count = Math.min(V.max, V.base + Math.floor(heroes.length / V.perPlayers));
        const shuffled = [...heroes].sort(() => Math.random() - 0.5).slice(0, count);
        for (const h of shuffled) this.slams.push({ kind: 'void', x: h.x, y: h.y, r: V.radius, t: V.warn, warn: V.warn, ratio: V.ratio });
      }
    }
    this.events.push({ t: 'slamWarn', boss: B.id });
  }

  // Impact des attaques annoncées (cercles, cône du souffle, atterrissage).
  resolveSlams(dt) {
    const b = this.boss;
    for (const s of this.slams) {
      // La nova de la Liche part de là où elle se trouve au moment de l'impact.
      if (s.follow && b.alive) { s.x = b.x; s.y = b.y; }
      if (s.delay > 0) { s.delay -= dt; continue; } // attaque programmée (explosion du cercle infernal)
      s.t -= dt;
      if (s.t > 0) continue;
      this.events.push({ t: 'slam', kind: s.kind, x: Math.round(s.x), y: Math.round(s.y), r: s.r, loot: s.loot, tx: s.tx != null ? Math.round(s.tx) : undefined, ty: s.ty != null ? Math.round(s.ty) : undefined });
      if (s.kind === 'land') this.land(s);
      if (s.leap) { b.leaping = false; b.x = s.x; b.y = s.y; b.slamIn = Math.max(b.slamIn, b.slamEvery * 0.5); }
      if (!b.alive) continue;
      if (s.web) this.addWeb(s.x, s.y);
      // Colonnes et cercles de feu de Daedra : ils restent au sol, infranchissables
      if (s.wall) this.firewalls.push({ id: (this.wallSeq = (this.wallSeq || 0) + 1), x1: s.x, y1: s.y, x2: s.tx, y2: s.ty, w: s.w, until: this.time + s.wall.life, burn: s.wall.burn });
      if (s.ringWall) this.firewalls.push({ id: (this.wallSeq = (this.wallSeq || 0) + 1), ring: true, x: s.x, y: s.y, r: s.r, w: s.band, until: this.time + s.ringWall.life, burn: Rules.DAEDRA.pillars.burn });
      const raw = b.damage * b.dmgMult * s.ratio;
      for (const f of this.players) {
        if (!f.alive || !inSlam(s, f) || this.immune(f, b)) continue;
        if (raw > 0) this.hit(b, f, raw * (0.9 + Math.random() * 0.2), { splash: true });
        if (s.drain) this.heal(b, raw * s.drain); // moisson d'âmes : Ether se soigne
        if (!f.alive) continue;
        // Effets du vomi du Mimic, des pics de la Liche, du venin de Maexxna
        if (s.bleed) this.addBuff(f, 'saignement', s.duration, { poison: s.bleed, tick: this.time + 0.5, src: b });
        if (s.poison) this.addBuff(f, 'venin', s.duration, { poison: s.poison, tick: this.time + 0.5, src: b });
        if (s.slow) this.addBuff(f, s.kind === 'vomit' ? 'bile' : s.kind === 'wail' ? 'effroi' : 'givre', s.duration, { speed: s.slow });
        if (s.stun) this.stun(f, s.stun);
      }
    }
    this.slams = this.slams.filter((s) => s.t > 0 || s.delay > 0);
  }

  updateStage(dt, B) {
    const b = this.boss;
    const st = b.stage;
    const heroes = this.players.filter((p) => p.alive);
    if (st.kind === 'flight') {
      // Il plane au-dessus de l'arène et bombarde des combattants au hasard.
      const dx = st.tx - b.x;
      const dy = st.ty - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 20 || this.time >= st.retarget) {
        // (assez bas pour que le dragon, dessiné haut dans le ciel, reste à l'écran)
        st.tx = 200 + Math.random() * (ARENA.w - 400);
        st.ty = 300 + Math.random() * (ARENA.h - 400);
        st.retarget = this.time + 3;
      } else {
        const step = Math.min(dist, 150 * dt);
        b.x += (dx / dist) * step;
        b.y += (dy / dist) * step;
      }
      if (st.landing) return;
      // Une flammèche de plus toutes les 3 s
      st.spriteIn -= dt;
      if (st.spriteIn <= 0) { st.spriteIn = B.sprites.every; this.spawnSprites(B, 1); }
      st.fireIn -= dt;
      if (st.fireIn <= 0 && heroes.length) {
        st.fireIn = st.fireEvery;
        const h = heroes[Math.floor(Math.random() * heroes.length)];
        const F = B.flight;
        this.slams.push({ kind: 'fireball', x: h.x, y: h.y, r: F.fireballRadius, t: F.fireballWarn, warn: F.fireballWarn, ratio: F.fireballRatio, fx: b.x, fy: b.y - 120 });
      }
      if (this.time >= st.until && heroes.length) {
        // Atterrissage brutal sur le plus gros groupe
        const spot = densestSpot(heroes, B.flight.landRadius);
        st.landing = true;
        st.tx = spot.x;
        st.ty = spot.y;
        this.slams.push({ kind: 'land', x: spot.x, y: spot.y, r: B.flight.landRadius, t: B.flight.landWarn, warn: B.flight.landWarn, ratio: B.flight.landRatio });
        this.events.push({ t: 'slamWarn', boss: B.id });
      }
    } else if (st.kind === 'nest') {
      const eggs = this.adds.filter((a) => a.kind === 'oeuf' && a.alive);
      if (this.time >= st.until || !eggs.length) {
        // Les œufs restants éclosent ; le dragon revient, furieux, et atterrit sur le plus gros groupe.
        for (const egg of eggs) this.hatch(egg, B);
        b.away = false;
        b.dmgMult *= B.nest.returnDamageMult;
        b.cooldown /= B.nest.returnAttackSpeedMult;
        this.events.push({ t: 'bossReturn', hatched: eggs.length, label: 'PYRAX REVIENT, FOU DE RAGE !' });
        b.x = ARENA.w - 160;
        b.y = 180;
        this.startFlight(B, true);
      }
    } else if (st.kind === 'ceiling') {
      // Maexxna au plafond : pluie de toiles et de venin sur des héros au hasard, puis elle redescend, frénétique.
      const C = B.ceiling;
      st.rainIn -= dt;
      if (st.rainIn <= 0 && heroes.length) {
        st.rainIn = C.rainEvery;
        const h = heroes[Math.floor(Math.random() * heroes.length)];
        this.slams.push({ kind: 'webrain', web: true, x: h.x, y: h.y, r: C.rainRadius, t: C.rainWarn, warn: C.rainWarn, ratio: C.rainRatio, poison: C.rainPoison, duration: 4, fx: h.x, fy: -40 });
      }
      if (this.time >= st.until) {
        b.away = false;
        b.stage = null;
        b.cooldown /= C.returnAttackSpeedMult;
        const spot = heroes.length ? densestSpot(heroes, 120) : { x: ARENA.w / 2, y: ARENA.h / 2 };
        b.x = spot.x;
        b.y = spot.y;
        b.slamIn = b.slamEvery * 0.6;
        this.events.push({ t: 'bossReturn', label: 'MAEXXNA REDESCEND, FOLLE DE RAGE !', x: Math.round(b.x), y: Math.round(b.y), drop: true });
        this.slams.push({ kind: 'land', x: b.x, y: b.y, r: 120, t: 0.01, warn: 0.01, ratio: 0.8 });
      }
    } else if (st.kind === 'intangible') {
      // Ether intangible : il hurle régulièrement et de nouvelles mains jaillissent ; il revient à la fin (plus tôt si on détruit les mains)
      const I = B.intangible;
      st.wailIn -= dt;
      if (st.wailIn <= 0 && heroes.length) {
        st.wailIn = I.wailEvery;
        const W = B.wail;
        this.slams.push({ kind: 'wail', x: b.x, y: b.y, r: W.radius, t: W.warn, warn: W.warn, ratio: W.ratio, slow: W.slow, duration: W.slowFor, follow: true });
      }
      st.handIn -= dt;
      if (st.handIn <= 0 && heroes.length) { st.handIn = I.handEvery; this.spawnHands(B, 1); }
      if (this.time >= st.until) {
        for (const a of this.adds) if (a.kind === 'main' && a.alive) { a.alive = false; a.hp = 0; this.events.push({ t: 'vanish', to: a.key }); }
        b.intangible = false;
        b.stage = null;
        b.slamIn = b.slamEvery * 0.5;
        this.events.push({ t: 'bossReturn', label: 'ETHER REPREND FORME !', sub: 'Il redevient vulnérable : frappez-le !', x: Math.round(b.x), y: Math.round(b.y) });
      }
    } else if (st.kind === 'illusions') {
      // Lilith et ses illusions : toutes brisées → elle est étourdie ; sinon elles explosent à la fin
      const I = B.illusions;
      const left = this.adds.filter((a) => a.illusion && a.alive);
      if (!left.length) {
        b.stage = null;
        b.dazedUntil = this.time + I.dazed;
        this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LILITH EST ÉTOURDIE !', sub: `Toutes ses illusions sont brisées : elle subit +${Math.round((I.dazedTaken - 1) * 100)} % de dégâts !` });
      } else if (this.time >= st.until) {
        for (const a of left) {
          this.slams.push({ kind: 'pop', x: a.x, y: a.y, r: I.blastRadius, t: I.blastWarn, warn: I.blastWarn, ratio: I.blastRatio });
          a.alive = false;
          a.hp = 0;
          this.events.push({ t: 'vanish', to: a.key });
        }
        b.stage = null;
        this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LES ILLUSIONS EXPLOSENT !', sub: 'Lilith éclate de rire…' });
      } else this.bossSpecials(dt, B);
    } else if (st.kind === 'inferno') {
      // Daedra s'élève : colonnes de feu qui jaillissent partout et pluie de flammes, puis elle retombe
      const I = B.inferno;
      st.wallIn -= dt;
      if (st.wallIn <= 0 && heroes.length) { st.wallIn = I.wallEvery; this.firePillar(B, heroes[Math.floor(Math.random() * heroes.length)]); }
      st.rainIn -= dt;
      if (st.rainIn <= 0 && heroes.length) {
        st.rainIn = I.rainEvery;
        const h = heroes[Math.floor(Math.random() * heroes.length)];
        this.slams.push({ kind: 'hellfire', x: h.x, y: h.y, r: I.rainRadius, t: I.rainWarn, warn: I.rainWarn, ratio: I.rainRatio, fx: h.x, fy: -40 });
      }
      if (this.time >= st.until) {
        b.away = false;
        b.stage = null;
        const spot = heroes.length ? densestSpot(heroes, 140) : { x: ARENA.w / 2, y: ARENA.h / 2 };
        b.x = spot.x;
        b.y = spot.y;
        b.slamIn = b.slamEvery * 0.6;
        this.events.push({ t: 'bossReturn', label: 'DAEDRA REDESCEND DES FLAMMES !', sub: 'Elle s\'abat sur le plus gros groupe !', x: Math.round(b.x), y: Math.round(b.y), drop: true });
        this.slams.push({ kind: 'hellland', x: b.x, y: b.y, r: 150, t: 0.01, warn: 0.01, ratio: 1 });
      }
    } else if (st.kind === 'shield') {
      const crystals = this.adds.filter((a) => a.kind === 'cristal' && a.alive);
      // Chaque cristal encore debout soigne le Magicien.
      this.heal(b, b.maxHp * B.shield.regen * crystals.length * dt);
      if (!crystals.length) {
        b.shielded = false;
        b.stage = null;
        this.events.push({ t: 'shieldDown' });
      } else this.bossSpecials(dt, B);
    }
  }

  startFlight(B, landingOnly = false) {
    const b = this.boss;
    const F = B.flight;
    const flights = F.at.length - b.script.filter((s) => s.kind === 'flight').length;
    b.flying = true;
    b.targetKey = null;
    b.stage = {
      kind: 'flight', until: landingOnly ? this.time : this.time + F.duration,
      fireIn: 0.8, fireEvery: F.fireballEvery * (flights > 1 ? 0.75 : 1), tx: b.x, ty: b.y, retarget: 0, landing: false,
    };
    if (!landingOnly) {
      this.events.push({ t: 'bossFly', duration: F.duration });
      const S = B.sprites;
      b.stage.spriteIn = S.every;
      this.spawnSprites(B, Math.max(S.min, Math.min(S.max, Math.ceil(this.players.length / S.per))));
    } else b.stage.spriteIn = Infinity;
  }

  spawnSprites(B, count) {
    const S = B.sprites;
    const pos = spawnPositions(count, { x0: 220, y0: 160, x1: ARENA.w - 220, y1: ARENA.h - 80 });
    for (const p of pos) {
      this.addMonster({
        kind: 'flammeche', name: 'Flammèche', x: p.x, y: p.y, r: S.radius,
        hp: Math.round(S.hpBase + S.hpPerPlayer * this.players.length), damage: this.boss.damage * S.damageRatio,
        speed: S.speed, cooldown: S.cooldown, range: S.range,
      });
    }
  }

  land(s) {
    const b = this.boss;
    if (!b.stage || b.stage.kind !== 'flight') return;
    // Les flammèches restantes s'éteignent quand le dragon se pose.
    for (const a of this.adds) if (a.kind === 'flammeche' && a.alive) { a.alive = false; a.hp = 0; this.events.push({ t: 'vanish', to: a.key }); }
    b.flying = false;
    b.stage = null;
    b.x = s.x;
    b.y = s.y;
    b.slamIn = b.slamEvery * 0.6;
  }

  startNest(B) {
    const b = this.boss;
    const N = B.nest;
    const n = this.players.length;
    const count = Math.max(N.eggsMin, Math.min(N.eggsMax, Math.ceil(n / N.eggsPer)));
    b.away = true;
    b.targetKey = null;
    b.x = ARENA.w + 220; // hors de l'arène
    b.y = 160;
    b.stage = { kind: 'nest', until: this.time + N.duration };
    const pos = spawnPositions(count, { x0: 520, y0: 110, x1: ARENA.w - 120, y1: ARENA.h - 80 });
    const hp = Math.round(N.eggHpBase + N.eggHpPerPlayer * n);
    for (const p of pos) this.addMonster({ kind: 'oeuf', name: 'Œuf de dragon', x: p.x, y: p.y, r: 18, hp, inert: true });
    this.events.push({ t: 'bossAway', eggs: count, duration: N.duration });
  }

  hatch(egg, B) {
    const W = B.whelp;
    egg.alive = false;
    egg.hp = 0;
    this.events.push({ t: 'hatch', to: egg.key, x: Math.round(egg.x), y: Math.round(egg.y) });
    this.addMonster({
      kind: 'dragonnet', name: 'Dragonnet', x: egg.x, y: egg.y, r: W.radius,
      hp: Math.round(W.hpBase + W.hpPerPlayer * this.players.length),
      damage: this.boss.damage * W.damageRatio, speed: W.speed, cooldown: W.cooldown, range: W.range,
    });
  }

  startShield(B) {
    const b = this.boss;
    const S = B.shield;
    b.shielded = true;
    b.stage = { kind: 'shield' };
    this.blink(b, { x: ARENA.w / 2, y: ARENA.h / 2 });
    const spots = [[190, 240], [ARENA.w - 190, 240], [190, ARENA.h - 100], [ARENA.w - 190, ARENA.h - 100]].slice(0, S.crystals);
    const hp = Math.round(S.crystalHpBase + S.crystalHpPerPlayer * this.players.length);
    for (const [x, y] of spots) this.addMonster({ kind: 'cristal', name: 'Cristal d\'ombre', x, y, r: 20, hp, inert: true });
    this.events.push({ t: 'shieldUp', crystals: spots.length });
  }

  // Le Magicien se dédouble : des illusions fragiles qui attaquent aussi (moins fort).
  splitClones(B) {
    const b = this.boss;
    const C = B.clones;
    const spots = spawnPositions(C.count + 1, { x0: 300, y0: 230, x1: ARENA.w - 100, y1: ARENA.h - 70 }).sort(() => Math.random() - 0.5);
    this.blink(b, spots[0]);
    for (let i = 1; i <= C.count; i++) {
      this.addMonster({
        kind: 'sorcier', name: b.name, clone: true, x: spots[i].x, y: spots[i].y, r: b.r,
        hp: Math.round(b.maxHp * C.hpRatio), damage: b.damage * C.damageRatio, speed: b.speed, cooldown: b.cooldown,
        range: b.range, kite: b.kite, projectile: b.projectile, dodge: b.dodge, precision: b.precision,
      });
    }
    this.events.push({ t: 'clones', count: C.count });
  }

  // ---------- Mimic : copies de niveau 1 d'un héros ----------

  spawnCopies(B, count) {
    const b = this.boss;
    const heroes = this.players.filter((p) => p.alive);
    if (!heroes.length) return;
    // Un héros pas encore copié si possible
    const fresh = heroes.filter((h) => !b.copied.includes(h.key));
    const pool = fresh.length ? fresh : heroes;
    const h = pool[Math.floor(Math.random() * pool.length)];
    b.copied.push(h.key);
    const C = B.copies;
    const st = Rules.derive(Rules.emptyStats(), {}, h.cls); // niveau 1, sans équipement
    const combat = Rules.classInfo(h.cls).combat;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const hp = Math.round(st.maxHp * C.hpMult * b.addScale.hp);
      this.addMonster({
        kind: 'copie', name: `Copie de ${h.name}`, copyOf: h.key, cls: h.cls, look: h.look, app: h.app, level: 1,
        x: Math.max(40, Math.min(ARENA.w - 40, b.x + Math.cos(a) * (b.r + 40))), y: Math.max(40, Math.min(ARENA.h - 40, b.y + Math.sin(a) * (b.r + 40))),
        hp, damage: st.damage * C.damageMult * b.addScale.damage, speed: st.speed, cooldown: st.cooldown || Rules.BASE_ATTACK_COOLDOWN,
        reduction: st.reduction, dodge: st.dodge, crit: st.crit || 0, precision: st.precision || 0,
        range: combat.range || 40, kite: combat.kite || 0, projectile: combat.projectile || null,
        aoeRadius: combat.aoeRadius || 0, aoeRatio: combat.aoeRatio || 0, recovery: combat.recovery || 0,
      });
    }
    this.events.push({ t: 'copies', count, to: h.key, name: h.name, x: Math.round(b.x), y: Math.round(b.y) });
  }

  // ---------- Liche de glace : gel, phases, serviteurs ----------

  // La Liche garde ses distances : un héros trop près → elle se téléporte loin et laisse une explosion de givre.
  licheEscape(dt, B) {
    const b = this.boss;
    const E = B.escape;
    b.escapeIn = (b.escapeIn || 0) - dt;
    if (b.escapeIn > 0 || b.stage) return;
    const close = this.players.some((p) => p.alive && p.iceUntil <= this.time && Math.hypot(p.x - b.x, p.y - b.y) - b.r - p.r <= E.radius);
    if (!close) return;
    b.escapeIn = E.cooldown;
    this.slams.push({ kind: 'frosttrap', x: b.x, y: b.y, r: E.trapRadius, t: E.trapWarn, warn: E.trapWarn, ratio: E.trapRatio, slow: E.trapSlow, duration: E.trapSlowFor });
    // Un saut court (pas à l'autre bout de l'arène) : le point à E.hop px le plus éloigné des héros
    const heroes = this.players.filter((p) => p.alive);
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = { x: Math.max(60, Math.min(ARENA.w - 60, b.x + Math.cos(a) * E.hop)), y: Math.max(80, Math.min(ARENA.h - 60, b.y + Math.sin(a) * E.hop)) };
      const score = Math.min(...heroes.map((h) => Math.hypot(h.x - p.x, h.y - p.y)));
      if (score > bestScore) { bestScore = score; best = p; }
    }
    this.blink(b, best);
    this.events.push({ t: 'licheEscape' });
  }

  licheChill() {
    const b = this.boss;
    if (b.ice) b.ice.level = 1;
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LE FROID S\'INTENSIFIE !', sub: 'Elle gèle désormais 2 héros à la fois !' });
  }

  licheRaise(B) {
    const b = this.boss;
    const dead = this.players.filter((p) => !p.alive);
    if (!dead.length) {
      if (b.ice) b.ice.level = 2;
      this.events.push({ t: 'bossPhase', phase: b.phase, label: 'L\'HIVER ÉTERNEL !', sub: 'Personne n\'est tombé… elle gèle 3 héros, puis 2 !' });
      return;
    }
    b.ice = null; // elle se concentre sur ses serviteurs
    const R = B.raise;
    const list = [];
    for (const p of dead) {
      const m = this.addMonster({
        kind: 'serviteur', name: `${p.name} (serviteur)`, raisedFrom: p.key, cls: p.cls, look: p.look, app: p.app, level: p.level,
        x: p.x, y: p.y, hp: Math.round(p.maxHp * R.hpRatio), damage: p.damage * R.damageRatio, speed: p.speed * 0.9, cooldown: p.cooldown,
        reduction: p.reduction, dodge: p.dodge, crit: p.crit, precision: p.precision, range: p.range, kite: p.kite, projectile: p.projectile,
        aoeRadius: p.aoeRadius, aoeRatio: p.aoeRatio, recovery: p.recovery, cd: 1.2,
      });
      list.push(m.key);
    }
    this.events.push({ t: 'raise', list, count: list.length });
  }

  updateFreeze(dt, B) {
    const b = this.boss;
    const F = B.freeze;
    // Dégâts du gel : 1 par seconde
    for (const p of this.players) {
      if (!p.alive || p.iceUntil <= this.time) continue;
      p.iceTick = (p.iceTick || 0) + dt;
      if (p.iceTick >= 1) {
        p.iceTick -= 1;
        const dmg = Math.max(1, Math.round(p.maxHp * (this.solo ? F.soloDps : F.dps))); // la glace ronge la vie max chaque seconde
        p.hp -= dmg;
        this.events.push({ t: 'hit', from: b.key, to: p.key, dmg, ice: true });
        if (p.hp <= 0) { p.iceUntil = 0; this.kill(b, p); }
      }
    }
    const ice = b.ice;
    if (!ice || b.stage || this.time < ice.next) return;
    const pattern = F.pattern[Math.min(F.pattern.length - 1, ice.level)];
    const count = pattern[ice.step % pattern.length];
    ice.step += 1;
    ice.next = this.time + F.duration + F.gap;
    const free = this.players.filter((p) => p.alive && p.iceUntil <= this.time && !p.cocooned);
    // « un autre personnage » : ceux qui viennent d'être gelés passent après les autres
    const fresh = free.filter((p) => !ice.last.includes(p.key)).sort(() => Math.random() - 0.5);
    const again = free.filter((p) => ice.last.includes(p.key)).sort(() => Math.random() - 0.5);
    const pick = fresh.concat(again).slice(0, count);
    ice.last = pick.map((p) => p.key);
    for (const p of pick) {
      p.iceUntil = this.time + F.duration;
      p.iceTick = 0;
      p.targetKey = null;
      this.events.push({ t: 'freeze', to: p.key, duration: F.duration });
    }
    // Plus personne ne cible un héros gelé
    for (const f of this.fighters) if (f.targetKey && pick.some((p) => p.key === f.targetKey)) f.targetKey = null;
  }

  // ---------- Maexxna : toiles, araignées, cocons, plafond, frénésie ----------

  addWeb(x, y) {
    const W = Rules.MAEXXNA.webs;
    this.webs.push({ id: (this.webSeq = (this.webSeq || 0) + 1), x, y, r: W.radius, until: this.time + W.life });
    if (this.webs.length > W.max) this.webs.shift();
  }

  updateWebs(dt, B) {
    const b = this.boss;
    const W = B.webs;
    this.webs = this.webs.filter((w) => w.until > this.time);
    // Les toiles collent : les héros dedans sont très ralentis.
    for (const p of this.players) {
      if (!p.alive) continue;
      if (this.webs.some((w) => Math.hypot(p.x - w.x, p.y - w.y) <= w.r)) this.addBuff(p, 'toile', 0.25, { speed: W.slow });
    }
    const heroes = this.players.filter((p) => p.alive);
    if (!heroes.length) return;
    // Elle tisse aussi en passant : une toile sous un héros au hasard
    b.webIn -= dt;
    if (b.webIn <= 0) {
      b.webIn = W.dropEvery;
      const h = heroes[Math.floor(Math.random() * heroes.length)];
      this.addWeb(h.x + (Math.random() - 0.5) * 60, h.y + (Math.random() - 0.5) * 40);
      this.events.push({ t: 'webDrop', x: Math.round(h.x), y: Math.round(h.y) });
    }
    b.spiderIn -= dt;
    if (b.spiderIn <= 0) {
      b.spiderIn = B.spiders.every;
      this.spawnSpiders(B, 1);
    }
  }

  spawnSpiders(B, waves) {
    const S = B.spiders;
    const b = this.boss;
    const alive = this.adds.filter((a) => a.kind === 'araignee' && a.alive).length;
    const count = Math.min(S.alive - alive, Math.max(S.min, Math.min(S.max, Math.ceil(this.players.length / S.per))) * waves);
    if (count <= 0) return;
    const pos = spawnPositions(count, { x0: 80, y0: 80, x1: ARENA.w - 80, y1: ARENA.h - 60 });
    for (const p of pos) {
      this.addMonster({
        kind: 'araignee', name: 'Araignée', x: p.x, y: p.y, r: S.radius,
        hp: Math.round((S.hpBase + S.hpPerPlayer * this.players.length) * b.addScale.hp), damage: b.damage * S.damageRatio,
        speed: S.speed, cooldown: S.cooldown, range: S.range, dodge: 0.1, poison: { ...S.poison },
      });
    }
    this.events.push({ t: 'spiders', count });
  }

  spinCocoons(B) {
    const C = B.cocoon;
    const b = this.boss;
    const heroes = this.players.filter((p) => p.alive && !p.cocooned && p.iceUntil <= this.time);
    const count = Math.min(C.max, C.base + Math.floor(this.players.length / C.perPlayers), heroes.length);
    const pick = heroes.sort(() => Math.random() - 0.5).slice(0, count);
    const hp = Math.round((C.hpBase + C.hpPerPlayer * this.players.length) * b.addScale.hp);
    for (const h of pick) {
      const c = this.addMonster({ kind: 'cocon', name: `Cocon (${h.name})`, x: h.x, y: h.y, r: 20, hp, inert: true, holds: h.key, until: this.time + C.hold });
      h.cocooned = c.key;
      h.targetKey = null;
      h.cocoonTick = 0;
      this.events.push({ t: 'cocoon', to: h.key, cocoon: c.key });
    }
    for (const f of this.fighters) if (f.targetKey && pick.some((p) => p.key === f.targetKey)) f.targetKey = null;
    if (pick.length) this.events.push({ t: 'bossPhase', phase: b.phase, label: 'MAEXXNA TISSE SES COCONS !', sub: 'Brisez les cocons pour libérer vos alliés !' });
  }

  updateCocoons(dt, B) {
    for (const p of this.players) {
      if (!p.cocooned) continue;
      const c = this.adds.find((a) => a.key === p.cocooned);
      // Le cocon finit par céder tout seul (au bout de cocoon.hold secondes)
      if (!p.alive || !c || !c.alive || this.time >= c.until) { this.freeCocoon(p, c); continue; }
      p.x = c.x;
      p.y = c.y;
      p.cocoonTick += dt;
      if (p.cocoonTick >= 0.5) {
        p.cocoonTick -= 0.5;
        const dmg = Math.max(1, Math.round(p.maxHp * B.cocoon.dps * 0.5));
        p.hp -= dmg;
        this.events.push({ t: 'hit', from: this.boss.key, to: p.key, dmg, poison: true });
        if (p.hp <= 0) { p.cocooned = null; this.kill(this.boss, p); if (c.alive) { c.alive = false; c.hp = 0; this.events.push({ t: 'vanish', to: c.key }); } }
      }
    }
  }

  freeCocoon(p, c) {
    if (!p.cocooned) return;
    p.cocooned = null;
    if (c && c.alive) { c.alive = false; c.hp = 0; this.events.push({ t: 'vanish', to: c.key }); }
    if (p.alive) this.events.push({ t: 'freed', to: p.key });
  }

  startCeiling(B) {
    const b = this.boss;
    const C = B.ceiling;
    b.away = true;
    b.targetKey = null;
    b.stage = { kind: 'ceiling', until: this.time + C.duration, rainIn: 1 };
    this.spawnSpiders(B, C.spiderWave);
    this.events.push({ t: 'bossCeiling', duration: C.duration });
  }

  startFrenzy(B) {
    const b = this.boss;
    b.cooldown /= B.frenzy.attackSpeedMult;
    b.speed *= B.frenzy.speedMult;
    b.spiderIn = Math.min(b.spiderIn, 2);
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'MAEXXNA ENTRE EN FRÉNÉSIE !', sub: 'Elle mord plus vite et court plus vite !' });
  }

  // ---------- Ether le Fantôme : intangibilité, mains spectrales, feux follets, furie ----------

  startIntangible(B) {
    const b = this.boss;
    const I = B.intangible;
    b.intangible = true;
    b.stage = { kind: 'intangible', until: this.time + I.duration, wailIn: 2, handIn: I.handEvery };
    for (const f of this.fighters) if (f.targetKey === b.key) f.targetKey = null;
    const H = I.hands;
    this.spawnHands(B, Math.max(H.min, Math.min(H.max, Math.ceil(this.players.length / H.per))));
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'ETHER DEVIENT INTANGIBLE !', sub: 'Détruisez les mains spectrales pour le faire revenir !' });
  }

  // Mains spectrales : elles jaillissent du sol près des héros, ne bougent pas et agrippent (étourdissent) ceux qu'elles frappent
  spawnHands(B, count) {
    const b = this.boss;
    const H = B.intangible.hands;
    const heroes = this.players.filter((p) => p.alive);
    if (!heroes.length) return;
    const hp = Math.round((H.hpBase + H.hpPerPlayer * this.players.length) * b.addScale.hp);
    for (let i = 0; i < count; i++) {
      const h = heroes[Math.floor(Math.random() * heroes.length)];
      const a = Math.random() * Math.PI * 2;
      const d = 30 + Math.random() * 40;
      this.addMonster({
        kind: 'main', name: 'Main spectrale', x: Math.max(40, Math.min(ARENA.w - 40, h.x + Math.cos(a) * d)), y: Math.max(60, Math.min(ARENA.h - 30, h.y + Math.sin(a) * d)),
        r: 16, hp, damage: b.damage * H.damageRatio * b.addScale.damage, speed: 0, cooldown: H.cooldown, range: H.range, grab: H.grab, dodge: 0.1,
      });
    }
    this.events.push({ t: 'hands', count });
  }

  spawnWisps(B) {
    const b = this.boss;
    const W = B.wisps;
    const count = Math.min(W.max, W.base + Math.floor(this.players.length / W.perPlayers));
    const pos = spawnPositions(count, { x0: 80, y0: 90, x1: ARENA.w - 80, y1: ARENA.h - 60 });
    const hp = Math.round((W.hpBase + W.hpPerPlayer * this.players.length) * b.addScale.hp);
    for (const p of pos) {
      this.addMonster({
        kind: 'feu_follet', name: 'Feu follet', x: p.x, y: p.y, r: W.radius, hp, damage: b.damage * W.ratio * b.addScale.damage,
        speed: W.speed, cooldown: 0.3, range: 18, dodge: 0.25, kamikaze: { r: W.blast }, expireAt: this.time + W.life,
      });
    }
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LES FEUX FOLLETS ERRENT…', sub: 'Ils explosent au contact : abattez-les de loin !' });
  }

  updateWisps() {
    for (const a of this.adds) if (a.kind === 'feu_follet' && a.alive && a.expireAt && this.time >= a.expireAt) { a.alive = false; a.hp = 0; this.events.push({ t: 'vanish', to: a.key }); }
  }

  startFury(B) {
    const b = this.boss;
    const F = B.fury;
    if (F.dodge) b.dodge += F.dodge;
    if (F.attackSpeedMult) b.cooldown /= F.attackSpeedMult;
    if (F.range) b.range += F.range;
    if (F.demonEvery) { b.demonEvery = F.demonEvery; b.demonIn = Math.min(b.demonIn || 0, 2); }
    this.events.push({ t: 'bossPhase', phase: b.phase, label: `${B.short.toUpperCase()} ENTRE EN FURIE !`, sub: B.id === 'ether' ? 'Il esquive encore plus et frappe plus vite !' : 'Fouet plus long, plus rapide, et des démons sans arrêt !' });
  }

  // ---------- Lilith le Chat : illusions, disparition, bonneteau, chapeau, neuvième vie ----------

  startIllusions(B, count) {
    const b = this.boss;
    const I = B.illusions;
    const spots = spawnPositions(count + 1, { x0: 240, y0: 200, x1: ARENA.w - 120, y1: ARENA.h - 70 }).sort(() => Math.random() - 0.5);
    this.blink(b, spots[0]);
    for (let i = 1; i <= count; i++) {
      // Indiscernables : même nom, même dessin, même vitesse (seule la vraie Lilith porte la clé « boss »)
      this.addMonster({
        kind: 'lilith', name: b.name, illusion: true, x: spots[i].x, y: spots[i].y, r: b.r,
        hp: Math.round(b.maxHp * I.hpRatio), damage: b.damage * I.damageRatio, speed: b.speed, cooldown: b.cooldown,
        range: b.range, dodge: b.dodge, precision: b.precision, cleave: b.cleave,
      });
    }
    for (const f of this.fighters) if (f.targetKey === b.key) f.targetKey = null;
    b.stage = { kind: 'illusions', until: this.time + I.duration };
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LILITH SE MULTIPLIE !', sub: 'Brisez toutes les illusions avant qu\'elles n\'explosent !' });
  }

  // Disparition : seul son sourire flotte, puis elle surgit dans le dos de sa cible
  updateVanish(B) {
    const b = this.boss;
    if (this.time < b.vanish.until) return;
    const heroes = this.players.filter((p) => p.alive);
    const h = heroes.find((p) => p.key === b.vanish.target) || heroes[0];
    b.vanish = null;
    b.away = false;
    if (!h) return;
    const side = h.x > b.x ? 1 : -1;
    this.blink(b, { x: Math.max(50, Math.min(ARENA.w - 50, h.x + side * 46)), y: h.y });
    const V = B.vanish;
    this.slams.push({ kind: 'claw', x: h.x, y: h.y, r: V.radius, t: V.warn, warn: V.warn, ratio: V.ratio });
    b.slamIn = Math.max(b.slamIn, b.slamEvery * 0.6);
  }

  // Bonneteau : les héros échangent leurs places (et restent un instant sonnés)
  doShuffle(B) {
    const b = this.boss;
    b.shuffleAt = 0;
    const S = B.shuffle;
    const heroes = this.players.filter((p) => p.alive && p.iceUntil <= this.time && !p.cocooned);
    const spots = heroes.map((p) => ({ x: p.x, y: p.y }));
    const order = spots.map((_, i) => i).sort(() => Math.random() - 0.5);
    if (order.length > 1 && order.every((v, i) => v === i)) order.push(order.shift());
    heroes.forEach((p, i) => {
      const to = spots[order[i]];
      this.events.push({ t: 'blink', to: p.key, fx: Math.round(p.x), fy: Math.round(p.y), x: Math.round(to.x), y: Math.round(to.y), shuffle: true });
      p.x = to.x;
      p.y = to.y;
      p.targetKey = null;
      if (b.alive) this.hit(b, p, b.damage * b.dmgMult * S.ratio, { splash: true });
      if (p.alive) this.stun(p, S.stun);
    });
    this.events.push({ t: 'shuffle', count: heroes.length });
  }

  spawnHat(B) {
    const b = this.boss;
    const H = B.hat;
    const hp = Math.round((H.hpBase + H.hpPerPlayer * this.players.length) * b.addScale.hp);
    this.addMonster({ kind: 'chapeau', name: 'Chapeau magique', x: ARENA.w / 2, y: ARENA.h / 2 + 40, r: 24, hp, inert: true });
    b.hatIn = 1.5;
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LE CHAPEAU MAGIQUE !', sub: 'Détruisez-le avant qu\'il ne déborde de chatons !' });
  }

  updateHat(dt, B) {
    const b = this.boss;
    const hat = this.adds.find((a) => a.kind === 'chapeau' && a.alive);
    if (!hat) return;
    b.hatIn -= dt;
    if (b.hatIn > 0) return;
    const H = B.hat;
    b.hatIn = H.every;
    const alive = this.adds.filter((a) => a.kind === 'chaton' && a.alive).length;
    const K = H.kitten;
    for (let i = 0; i < Math.min(H.per, H.alive - alive); i++) {
      const a = Math.random() * Math.PI * 2;
      this.addMonster({
        kind: 'chaton', name: 'Chaton', x: hat.x + Math.cos(a) * 40, y: hat.y + Math.sin(a) * 30, r: K.radius,
        hp: Math.round((K.hpBase + K.hpPerPlayer * this.players.length) * b.addScale.hp), damage: b.damage * K.damageRatio * b.addScale.damage,
        speed: K.speed, cooldown: K.cooldown, range: K.range, dodge: 0.2,
      });
    }
    this.events.push({ t: 'kittens', x: Math.round(hat.x), y: Math.round(hat.y) });
  }

  nineLives(B) {
    const b = this.boss;
    const N = B.ninelives;
    b.hp = Math.min(b.maxHp, b.hp + b.maxHp * N.heal);
    b.cooldown /= N.attackSpeedMult;
    b.speed *= N.speedMult;
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'NEUVIÈME VIE !', sub: `Lilith se relève avec ${Math.round(N.heal * 100)} % de vie, plus vive que jamais !` });
  }

  // ---------- Daedra la Succube : colonnes et cercles de feu, démons, portails, embrasement ----------

  // Colonne de feu : un mur qui traverse toute l'arène en passant par un point (annoncé, puis infranchissable un moment)
  firePillar(B, spot) {
    const P = B.pillars;
    const ang = [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][Math.floor(Math.random() * 4)];
    const L = 1500;
    this.slams.push({
      kind: 'pillar', line: true, x: spot.x - Math.cos(ang) * L, y: spot.y - Math.sin(ang) * L, tx: spot.x + Math.cos(ang) * L, ty: spot.y + Math.sin(ang) * L,
      w: P.width, r: L * 2, t: P.warn, warn: P.warn, ratio: P.ratio, wall: { life: P.life, burn: P.burn },
    });
  }

  // Les murs de feu repoussent les héros du côté d'où ils viennent (on ne les franchit pas) et brûlent ceux qui s'y collent
  updateFirewalls(dt) {
    this.firewalls = this.firewalls.filter((w) => w.until > this.time);
    if (!this.firewalls.length) return;
    for (const p of this.players) {
      if (!p.alive) continue;
      p.wallSide = p.wallSide || {};
      let touching = false;
      for (const w of this.firewalls) {
        const lim = w.w / 2 + p.r;
        if (w.ring) {
          const dx = p.x - w.x;
          const dy = p.y - w.y;
          const d = Math.hypot(dx, dy) || 0.01;
          const gap = d - w.r;
          if (Math.abs(gap) >= lim) { p.wallSide[w.id] = gap > 0 ? 1 : -1; continue; }
          const side = p.wallSide[w.id] || (gap > 0 ? 1 : -1);
          const target = Math.max(1, w.r + side * lim);
          p.x = w.x + (dx / d) * target;
          p.y = w.y + (dy / d) * target;
        } else {
          const ex = w.x2 - w.x1;
          const ey = w.y2 - w.y1;
          const len = Math.hypot(ex, ey) || 1;
          const nx = -ey / len;
          const ny = ex / len;
          const sd = (p.x - w.x1) * nx + (p.y - w.y1) * ny; // distance signée au mur
          if (Math.abs(sd) >= lim) { p.wallSide[w.id] = sd > 0 ? 1 : -1; continue; }
          const side = p.wallSide[w.id] || (sd > 0 ? 1 : -1);
          p.x += nx * (side * lim - sd);
          p.y += ny * (side * lim - sd);
        }
        p.x = Math.max(16, Math.min(ARENA.w - 16, p.x));
        p.y = Math.max(16, Math.min(ARENA.h - 16, p.y));
        touching = touching || w;
      }
      if (!touching) { p.wallTick = 0; continue; }
      p.wallTick = (p.wallTick || 0) + dt;
      if (p.wallTick >= 0.5 && this.boss) {
        p.wallTick -= 0.5;
        const dmg = Math.max(1, Math.round(p.maxHp * touching.burn * 0.5));
        p.hp -= dmg;
        this.events.push({ t: 'hit', from: this.boss.key, to: p.key, dmg, burn: true });
        if (p.hp <= 0) this.kill(this.boss, p);
      }
    }
  }

  updateDemons(dt, B) {
    const b = this.boss;
    if (!this.players.some((p) => p.alive) || b.guarded) return; // les portails ouverts remplacent les démons réguliers
    b.demonIn -= dt;
    if (b.demonIn > 0) return;
    b.demonIn = b.demonEvery || B.demons.every;
    const D = B.demons;
    this.spawnDemons(B, Math.max(D.min, Math.min(D.max, Math.ceil(this.players.length / D.per))));
  }

  spawnDemons(B, count, from = null) {
    const D = B.demons;
    const b = this.boss;
    const alive = this.adds.filter((a) => a.kind === 'demon' && a.alive).length;
    const n = Math.min(D.alive - alive, count);
    if (n <= 0) return;
    const pos = from ? Array.from({ length: n }, (_, i) => from[i % from.length]) : spawnPositions(n, { x0: 80, y0: 80, x1: ARENA.w - 80, y1: ARENA.h - 60 });
    for (const p of pos) {
      this.addMonster({
        kind: 'demon', name: 'Démon de feu', x: p.x + (Math.random() - 0.5) * 30, y: p.y + (Math.random() - 0.5) * 30, r: D.radius,
        hp: Math.round((D.hpBase + D.hpPerPlayer * this.players.length) * b.addScale.hp), damage: b.damage * D.damageRatio * b.addScale.damage,
        speed: D.speed, cooldown: D.cooldown, range: D.range, dodge: 0.08, poison: { ...D.poison },
      });
    }
    this.events.push({ t: 'demons', count: n });
  }

  openPortals(B) {
    const b = this.boss;
    const P = B.portals;
    const hp = Math.round((P.hpBase + P.hpPerPlayer * this.players.length) * b.addScale.hp);
    // En triangle autour d'elle : là où se bat le gros de la troupe
    const off = Math.random() * Math.PI * 2;
    const spots = Array.from({ length: P.count }, (_, i) => {
      const a = off + (i / P.count) * Math.PI * 2;
      return [Math.max(60, Math.min(ARENA.w - 60, b.x + Math.cos(a) * P.dist)), Math.max(90, Math.min(ARENA.h - 50, b.y + Math.sin(a) * P.dist * 0.7))];
    });
    for (const [x, y] of spots) this.addMonster({ kind: 'portail', name: 'Portail infernal', x, y, r: 26, hp, inert: true });
    b.portalIn = 2;
    b.guardMult = P.guard;
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'LES PORTAILS DES ENFERS S\'OUVRENT !', sub: `Daedra subit ${Math.round((1 - P.guard) * 100)} % de dégâts en moins tant qu'ils tiennent !` });
  }

  updatePortals(dt, B) {
    const b = this.boss;
    const portals = this.adds.filter((a) => a.kind === 'portail' && a.alive);
    b.guarded = portals.length > 0;
    if (!portals.length) return;
    b.portalIn -= dt;
    if (b.portalIn > 0) return;
    b.portalIn = B.portals.every;
    this.spawnDemons(B, portals.length, portals.map((p) => ({ x: p.x, y: p.y })));
  }

  startInferno(B) {
    const b = this.boss;
    b.away = true;
    b.targetKey = null;
    b.stage = { kind: 'inferno', until: this.time + B.inferno.duration, wallIn: 0.8, rainIn: 1.2 };
    for (const f of this.fighters) if (f.targetKey === b.key) f.targetKey = null;
    this.events.push({ t: 'bossPhase', phase: b.phase, label: 'DAEDRA EMBRASE L\'ARÈNE !', sub: 'Les colonnes de feu jaillissent de partout !' });
  }

  addMonster(o) {
    this.addSeq += 1;
    const m = fighter(Object.assign({
      key: `a${this.addSeq}`, team: MONSTERS, maxHp: o.hp, damage: 0, reduction: 0, speed: 0, dodge: 0, crit: 0.05,
      cooldown: 1, precision: 0.1, range: 30, cd: 0.6 + Math.random() * 0.6,
    }, o));
    if (o.inert) { m.cd = Infinity; m.damage = 0; } // œufs et cristaux : n'attaquent pas
    this.adds.push(m);
    this.fighters.push(m);
    return m;
  }

  // Téléportation du Magicien (vers un point donné, ou loin des combattants).
  blink(f, to = null) {
    const fx = Math.round(f.x);
    const fy = Math.round(f.y);
    if (to) { f.x = to.x; f.y = to.y; } else this.teleportAway(f);
    f.targetKey = null;
    this.events.push({ t: 'blink', to: f.key, fx, fy, x: Math.round(f.x), y: Math.round(f.y) });
  }

  castCurse(B, heroes) {
    const C = B.curse;
    const free = heroes.filter((h) => !h.buffs.some((x) => x.curse));
    const count = Math.max(1, Math.ceil(heroes.length / C.perPlayers));
    for (const h of free.sort(() => Math.random() - 0.5).slice(0, count)) {
      this.addBuff(h, 'curse', C.duration, { curse: true, dot: C.dps, tick: this.time + 0.5 });
      this.events.push({ t: 'curse', to: h.key });
    }
  }

  // Malédictions : dégâts chaque demi-seconde ; un Prêtre (lui compris) tout proche les purifie.
  updateCurses(B) {
    const priests = this.players.filter((p) => p.alive && p.cls === 'pretre');
    for (const h of this.players) {
      if (!h.alive) continue;
      const curse = h.buffs.find((x) => x.curse);
      if (!curse) continue;
      const priest = priests.find((p) => Math.hypot(p.x - h.x, p.y - h.y) <= B.curse.purifyRadius);
      // Défi des boss (seul) : un Prêtre ne se purifie pas lui-même (sinon le Magicien ne pourrait jamais le blesser).
      const selfOnly = this.solo && priest === h;
      if (priest && !selfOnly) {
        h.buffs = h.buffs.filter((x) => x !== curse);
        this.events.push({ t: 'purify', to: h.key, from: priest.key });
        continue;
      }
      if (this.time < curse.tick) continue;
      curse.tick += 0.5;
      const dmg = Math.max(1, Math.round(h.maxHp * curse.dot * 0.5));
      h.hp -= dmg;
      this.events.push({ t: 'hit', from: this.boss.key, to: h.key, dmg, curse: true });
      if (h.hp <= 0) this.kill(this.boss, h);
    }
  }

  // ---------- Raid de Donjon ----------

  nextRoom() {
    const d = this.dungeon;
    d.room += 1;
    const heroes = this.players.filter((p) => p.alive);
    const slots = spawnPositions(heroes.length, { x0: 80, y0: DUNGEON_TOP + 40, x1: 380, y1: ARENA.h - 50 });
    heroes.forEach((p, i) => {
      const heal = this.solo ? Rules.EXPEDITION.healBetweenFloors : Rules.DUNGEON.healBetweenRooms;
      if (d.room > 1) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * heal);
      p.slot = slots[i];
      p.x = -30 - Math.random() * 90;
      p.y = slots[i].y;
      p.cd = 0.3 + Math.random() * 0.5;
      p.targetKey = null;
    });
    // Le nombre de monstres dépend du nombre d'aventuriers au départ du raid.
    const base = this.solo ? Rules.expeditionMultipliers(d.room, this.solo.level) : Rules.dungeonMultipliers(d.room);
    const mult = { hp: base.hp * d.monsterMult, damage: base.damage * d.monsterMult }; // « Quitte ou double »
    const spec = this.solo ? Rules.expeditionRoom(d.room) : Rules.dungeonRoom(d.room, this.players.length);
    const pos = spawnPositions(spec.length, { x0: 720, y0: DUNGEON_TOP + 40, x1: ARENA.w - 80, y1: ARENA.h - 50 });
    this.monsters = spec.map((s, i) => this.makeMonster(s.type, s.elite, mult, pos[i], i));
    this.fighters = this.players.concat(this.monsters);
    this.zones = [];
    d.stage = 'enter';
    d.stageT = 0;
    d.enraged = false;
    this.events.push({ t: 'room', room: d.room });
  }

  makeMonster(type, elite, mult, pos, idx) {
    const m = Rules.MONSTERS[type];
    const E = Rules.ELITE;
    const maxHp = Math.round(m.hp * mult.hp * (elite ? E.hpMult : 1));
    return fighter({
      key: `m${this.dungeon.room}_${idx}`,
      name: elite ? Rules.ELITES[type] : m.label,
      kind: type,
      elite,
      scale: elite ? E.scale : 1,
      team: MONSTERS,
      x: pos.x,
      y: pos.y,
      r: Math.round(m.radius * (elite ? E.scale : 1)),
      hp: maxHp,
      maxHp,
      damage: m.damage * mult.damage * (elite ? E.damageMult : 1),
      reduction: m.reduction,
      speed: m.speed * (elite ? 0.85 : 1),
      dodge: m.dodge,
      crit: 0.05,
      cooldown: m.cooldown * (elite ? 1.15 : 1),
      precision: 0.1,
      range: m.range,
      kite: m.kite || 0,
      recovery: m.recovery || 0, // comme un joueur archer : immobile un instant après chaque tir
      poison: m.poison ? { dot: m.poison.dot * (elite ? 1.5 : 1), duration: m.poison.duration } : null, // rat, gobelin violet
      projectile: m.projectile || null,
      cd: 0.4 + Math.random() * 0.8,
    });
  }

  // Entrée dans la salle, pause après la victoire, sortie à droite, écran noir.
  tickDungeonStage(dt) {
    const d = this.dungeon;
    const S = this.solo ? Rules.EXPEDITION.stages : Rules.DUNGEON.stages;
    d.stageT += dt;
    const heroes = this.players.filter((p) => p.alive);
    if (d.stage === 'enter') {
      for (const p of heroes) {
        const dx = p.slot.x - p.x;
        const dy = p.slot.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const step = Math.min(dist, WALK_SPEED * dt);
          p.x += (dx / dist) * step;
          p.y += (dy / dist) * step;
        }
      }
      if (d.stageT >= S.enter) this.setStage('fight');
    } else if (d.stage === 'clear') {
      for (const p of heroes) if (p.regen) this.heal(p, p.maxHp * p.regen * dt);
      if (d.stageT >= S.clear) {
        if (this.solo) {
          if (d.room % Rules.EXPEDITION.relicEvery === 0) this.openRelics();
          else this.setStage('exit');
        } else if (d.room % Rules.DUNGEON_POLL.every === 0) this.openPoll();
        else this.setStage('exit');
      }
    } else if (d.stage === 'relic') {
      for (const p of heroes) if (p.regen) this.heal(p, p.maxHp * p.regen * dt);
      if (d.stageT >= Rules.EXPEDITION.relicTimeout) this.chooseRelic(d.relicChoice[Math.floor(Math.random() * d.relicChoice.length)]);
    } else if (d.stage === 'poll') {
      // Les votes sont renvoyés aux pages au plus une fois par seconde.
      if (d.poll.dirty && this.time >= d.poll.pushAt) {
        d.poll.dirty = false;
        d.poll.pushAt = this.time + 1;
        this.changed();
      }
      if (d.stageT >= Rules.DUNGEON_POLL.duration) this.closePoll();
    } else if (d.stage === 'exit') {
      for (const p of heroes) {
        p.x += WALK_SPEED * dt;
        p.y += (ARENA.h / 2 + 20 - p.y) * Math.min(1, dt * 1.5);
        p.targetKey = null;
      }
      if (d.stageT >= S.exit) this.setStage('dark');
    } else if (d.stage === 'dark' && d.stageT >= S.dark) {
      this.nextRoom();
    }
  }

  setStage(stage) {
    this.dungeon.stage = stage;
    this.dungeon.stageT = 0;
    if (stage === 'fight') this.dungeon.fightStart = this.time;
  }

  // ---------- Sondage du donjon (toutes les 5 salles) ----------

  openPoll() {
    if (this.mode === 'rush') return this.openRushPoll();
    const d = this.dungeon;
    // Les bonus du sondage précédent s'arrêtent ici.
    for (const p of this.players) p.buffs = p.buffs.filter((b) => !b.boon);
    d.boons = [];
    const someoneDead = this.players.some((p) => !p.alive);
    const pool = Object.keys(Rules.DUNGEON_BOONS).filter((id) => !Rules.DUNGEON_BOONS[id].needsDead || someoneDead);
    const options = [];
    while (options.length < Rules.DUNGEON_POLL.choices && pool.length) options.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    d.poll = { room: d.room, options, votes: new Map(), dirty: false, pushAt: 0 };
    this.setStage('poll');
    this.events.push({ t: 'poll', options });
    this.emit('pollStart', this.publicPoll());
    this.changed();
  }

  // Boss Rush : bonus tiré au hasard, résurrection (ou grand soin si personne n'est tombé), quitte ou double.
  openRushPoll() {
    const r = this.rush;
    const boons = Rules.rushBoonPool(r.boons);
    const someoneDead = this.players.some((p) => !p.alive);
    const options = ['bonus', someoneDead ? 'resu' : 'soin', 'defi'];
    r.poll = { round: r.round, options, votes: new Map(), boon: boons[Math.floor(Math.random() * boons.length)], dirty: false, pushAt: 0 };
    r.stage = 'poll';
    r.stageT = 0;
    this.events.push({ t: 'poll', options });
    this.emit('pollStart', this.publicPoll());
    this.changed();
  }

  // Sondage en cours : celui du donjon, ou le vote entre deux boss du Boss Rush.
  pollHost() {
    return this.mode === 'rush' ? this.rush : this.dungeon;
  }

  pollCounts() {
    const poll = this.pollHost().poll;
    const votes = [...poll.votes.values()];
    // Boss Rush : chaque choix porte sa description (le bonus et le quitte ou double dépendent de la run).
    if (this.mode === 'rush') return poll.options.map((id) => ({ id, votes: votes.filter((v) => v === id).length, ...this.rushChoiceInfo(id) }));
    return poll.options.map((id) => ({ id, votes: votes.filter((v) => v === id).length }));
  }

  publicPoll() {
    const d = this.pollHost();
    if (this.phase !== 'battle' || !d || d.stage !== 'poll') return null;
    const rush = this.mode === 'rush';
    const left = Math.max(0, (rush ? Rules.RUSH.poll.duration : Rules.DUNGEON_POLL.duration) - d.stageT);
    return { room: rush ? d.round : d.room, rush: rush || undefined, options: this.pollCounts(), endsAt: Date.now() + Math.round(left * 1000) };
  }

  /*
   * Vote d'un spectateur (une voix par personne, le dernier vote compte).
   * `choice` : identifiant du bonus (site) ou commande de chat (!vie, !1…). Retourne le bonus choisi, ou null.
   */
  vote(voter, choice) {
    const d = this.pollHost();
    if (this.phase !== 'battle' || !d || d.stage !== 'poll') return null;
    const options = d.poll.options;
    const command = String(choice || '').toLowerCase();
    const id = options.includes(choice) ? choice
      : this.mode === 'rush' ? Rules.rushChoiceFromCommand(command, options) : Rules.boonFromCommand(command, options);
    if (!id) return null;
    d.poll.votes.set(voter, id);
    d.poll.dirty = true;
    return id;
  }

  // Fin du sondage (minuteur ou admin) : le bonus le plus voté l'emporte, égalité tirée au sort.
  closePoll() {
    const d = this.pollHost();
    if (this.phase !== 'battle' || !d || d.stage !== 'poll') return null;
    const counts = this.pollCounts();
    const top = Math.max(...counts.map((c) => c.votes));
    const best = counts.filter((c) => c.votes === top);
    const id = best[Math.floor(Math.random() * best.length)].id;
    if (this.mode === 'rush') return this.closeRushPoll(id, counts);
    const outcome = this.applyBoon(id);
    d.lastPoll = { room: d.room, id, counts, ...outcome };
    d.poll = null;
    this.events.push({ t: 'pollEnd', id, counts, revived: outcome.revived ? outcome.revived.key : undefined });
    this.emit('pollEnd', d.lastPoll, this.players);
    this.setStage('exit');
    this.changed();
    return d.lastPoll;
  }

  closeRushPoll(id, counts) {
    const r = this.rush;
    const info = this.rushChoiceInfo(id);
    const outcome = this.applyRushChoice(id);
    r.lastPoll = { round: r.round, id, counts, info, ...outcome };
    r.poll = null;
    this.events.push({ t: 'pollEnd', id, counts, info, revived: outcome.revived ? outcome.revived.key : undefined });
    this.emit('pollEnd', r.lastPoll, this.players);
    // Les survivants soufflent un peu, puis le boss suivant arrive.
    for (const p of this.players) if (p.alive) this.heal(p, p.maxHp * Rules.RUSH.healBetween);
    this.nextRushBoss();
    return r.lastPoll;
  }

  applyBoon(id) {
    const d = this.dungeon;
    const e = Rules.DUNGEON_BOONS[id].effect;
    const heroes = this.players.filter((p) => p.alive);
    const out = {};
    if (e.heal) for (const p of heroes) this.heal(p, p.maxHp * e.heal);
    if (e.stamina) for (const p of heroes) if (p.ult) p.stamina = Math.min(1, p.stamina + e.stamina);
    if (e.revive) {
      const dead = this.players.filter((p) => !p.alive);
      const p = dead[Math.floor(Math.random() * dead.length)];
      if (p) {
        const near = heroes.length ? heroes.reduce((a, h) => a + h.x, 0) / heroes.length : 200;
        Object.assign(p, {
          alive: true, hp: Math.round(p.maxHp * e.revive), diedAt: null, diedRoom: null, buffs: [], stunUntil: 0, targetKey: null,
          x: Math.max(40, near - 40), y: DUNGEON_TOP + 60 + Math.random() * (ARENA.h - DUNGEON_TOP - 120),
        });
        this.events.push({ t: 'revive', to: p.key });
        out.revived = { key: p.key, name: p.name };
      }
    }
    const mods = { damage: e.damage, taken: e.taken, speed: e.speed, attackSpeed: e.attackSpeed, lifesteal: e.lifesteal, thorns: e.thorns };
    if (Object.values(mods).some((v) => v)) {
      for (const p of heroes) this.addBuff(p, 'boon_' + id, Infinity, { boon: true, ...mods });
      d.boons.push(id);
    }
    if (e.monsters) d.monsterMult *= e.monsters;
    if (e.reward) d.rewardMult *= e.reward;
    if (e.skip) d.room += e.skip;
    // Récompenses immédiates, créditées par index.js à tous les participants humains (morts compris).
    const reward = { xp: (e.xpPerRoom || 0) * d.room, gold: (e.goldPerRoom || 0) * d.room, chests: e.chests || 0 };
    if (reward.xp || reward.gold || reward.chests) out.reward = reward;
    return out;
  }

  // ---------- Expédition (mode Solo) : reliques ----------

  openRelics() {
    const d = this.dungeon;
    const hero = this.players[0];
    const pool = Object.keys(Rules.RELICS).filter((id) => !Rules.RELICS[id].rare && (!Rules.RELICS[id].needsUlt || (hero && hero.ult)));
    const options = [];
    while (options.length < Rules.EXPEDITION.relicChoices && pool.length) options.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    // Clé de boss : de temps en temps, elle remplace une proposition (jamais en répétition : elle ne rapporterait rien).
    if (!this.solo.training && options.length && Math.random() < Rules.SOLO.keyChance) {
      options[Math.floor(Math.random() * options.length)] = 'cle_boss';
    }
    d.relicChoice = options;
    this.setStage('relic');
    this.events.push({ t: 'relics', options });
    this.changed();
  }

  // Choix du joueur (ou tirage au sort à la fin du délai). Retourne la relique, ou null si refusée.
  chooseRelic(id) {
    const d = this.dungeon;
    if (this.phase !== 'battle' || !d || d.stage !== 'relic' || !d.relicChoice.includes(id)) return null;
    this.applyRelic(id);
    d.relics.push(id);
    d.relicChoice = null;
    this.events.push({ t: 'relic', id });
    this.setStage('exit');
    this.changed();
    return id;
  }

  // Reliques encore actives (affichage) : les Plumes de phénix déjà utilisées n'y sont plus.
  activeRelics() {
    const d = this.dungeon;
    const out = [...d.relics];
    for (let k = 0; k < (d.spentLives || 0); k++) {
      const i = out.lastIndexOf('plume');
      if (i < 0) break;
      out.splice(i, 1);
    }
    return out;
  }

  applyRelic(id) {
    const d = this.dungeon;
    const e = Rules.RELICS[id].effect;
    for (const p of this.players.filter((h) => h.alive)) {
      const mods = { damage: e.damage, taken: e.taken, speed: e.speed, attackSpeed: e.attackSpeed, lifesteal: e.lifesteal, thorns: e.thorns, regen: e.regen };
      if (Object.values(mods).some((v) => v)) this.addBuff(p, `relic_${id}_${d.relics.length}`, Infinity, { relic: true, ...mods });
      if (e.crit) p.crit += e.crit;
      if (e.heal) this.heal(p, p.maxHp * e.heal);
      if (e.stamina && p.ult) p.stamina = Math.min(1, p.stamina + e.stamina);
      if (e.life) { p.extraLives = (p.extraLives || 0) + 1; p.reviveRatio = e.life; }
    }
    if (e.reward) d.rewardMult *= e.reward;
    if (e.key) d.keys += e.key;
  }

  // Au-delà de DUNGEON.enrageAt secondes dans une salle, les monstres frappent de plus en plus fort.
  updateDungeonEnrage() {
    const d = this.dungeon;
    const over = this.time - d.fightStart - Rules.DUNGEON.enrageAt;
    if (over <= 0) return;
    if (!d.enraged) {
      d.enraged = true;
      this.events.push({ t: 'enrage' });
    }
    for (const m of this.monsters) m.dmgMult = 1 + Rules.DUNGEON.enrageRate * over;
  }

  // ---------- Boucle ----------

  // Statistiques de la partie (historique) : dégâts subis par chacun, dégâts infligés aux boss.
  tally() {
    if (!this.events.length) return;
    let byKey = null;
    for (const e of this.events) {
      if ((e.t !== 'hit' && e.t !== 'thorns') || !e.dmg) continue;
      byKey = byKey || new Map(this.fighters.map((f) => [f.key, f]));
      const to = byKey.get(e.to);
      if (to) to.taken += e.dmg;
      const from = e.from && byKey.get(e.from);
      if (from && to && to.isBoss) from.bossDealt += e.dmg;
    }
  }

  stopLoop() {
    clearInterval(this.interval);
    this.interval = null;
  }

  storm() {
    const maxR = Math.hypot(ARENA.w, ARENA.h) / 2;
    if (this.time < STORM_START) return { x: ARENA.w / 2, y: ARENA.h / 2, r: maxR, active: false };
    const t = Math.min(1, (this.time - STORM_START) / STORM_DURATION);
    return { x: ARENA.w / 2, y: ARENA.h / 2, r: maxR - (maxR - STORM_MIN_RADIUS) * t, active: true };
  }

  tick(dt) {
    this.time += dt;
    if (this.mode === 'dungeon' && this.dungeon.stage !== 'fight') this.tickDungeonStage(dt);
    else if (this.mode === 'rush' && this.rush.stage !== 'fight') this.tickRushStage(dt);
    else if (this.mode === 'tourney' && this.tourney.stage !== 'fight') this.tickTourneyStage(dt);
    else if (this.mode === 'gold') this.tickGold(dt);
    else if (this.mode === 'party') this.tickParty(dt);
    else if (this.mode === 'partytour') this.tickPartyTour(dt);
    else this.tickFight(dt);
    this.tally();
    this.emit('frame', this.frame());
    this.events = [];
  }

  tickFight(dt) {
    const alive = this.fighters.filter((f) => f.alive);
    const storm = this.mode === 'br' ? this.storm() : this.tourney ? this.tourneyStorm() : null;

    this.updateEvent(dt, alive);
    if (this.boss) this.updateBoss(dt);
    if (this.dungeon) this.updateDungeonEnrage();
    for (const f of alive) this.updateBuffs(f, dt);
    this.updateZones(dt);

    for (const f of alive) {
      if (!f.alive) continue;
      // Régénération (Prêtre)
      if (f.regen) this.heal(f, f.maxHp * f.regen * dt);
      // Potions déclenchées au début du combat ou selon la vie restante
      if (!f.started) { f.started = true; this.triggerPotion(f, 'start'); }
      this.checkHpPotion(f);
      // Barre de stamina (ultime de l'arbre de compétences)
      const iced = this.time < f.iceUntil || f.cocooned;
      if (f.ult && !iced) f.stamina = Math.min(1, f.stamina + dt / f.staminaTime);
      // Gelé (Blizzard, Châtiment, Liche), dans un cocon, ou boss en plein script (vol, nid, plafond, bond) : ne fait rien.
      if (this.time < f.stunUntil || iced || f.flying || f.away || f.leaping) continue;

      /*
       * Aggro : l'ennemi le plus proche ; un Guerrier « paraît » plus proche (il attire l'aggro).
       * L'Assassin, lui, traque l'ennemi qui a le moins de vie (en préférant les plus proches).
       */
      let best = null;
      let bestScore = Infinity;
      let fallback = null;
      let fallbackScore = Infinity;
      for (const o of alive) {
        // Un ennemi invisible (potion) ne peut pas être ciblé.
        if (o.team === f.team || !o.alive || this.isInvisible(o) || this.immune(o, f)) continue;
        const d = Math.hypot(o.x - f.x, o.y - f.y);
        let score = f.targetPref === 'faible' ? o.hp * (1 + d / 500)
          : f.targetPref === 'menace' ? d * 30 / (30 + 3 * o.damage * o.dmgMult)
            : d * o.taunt;
        // Roi de la Colline : on se bat de préférence pour la colline.
        if (this.koth) score += Math.hypot(o.x - this.koth.hill.x, o.y - this.koth.hill.y) * (f.hunter ? 3 : 1.5);
        // Riposte : le tireur qui vient de nous toucher passe devant les autres
        if (f.provokedBy === o.key && this.time < f.provokedUntil) score *= Rules.COMBAT_AI.retaliate.mult;
        // Guerre des clans : le cristal adverse attire, mais on défend le sien et on répond à qui nous colle.
        if (this.clans) {
          const A = Rules.CLANS.aggro;
          const mine = this.clans.crystals[f.clan];
          if (o.isCrystal) score *= A.crystal;
          if (mine && Math.hypot(o.x - mine.x, o.y - mine.y) < A.defendRadius) score *= A.defend;
          if (d < A.selfDefense) score *= A.close;
        }
        if (score < fallbackScore) { fallbackScore = score; fallback = o; }
        // Brouillard : un ennemi caché n'est visible que de près.
        if (d > FOG_SEE_RANGE && this.inFog(o)) continue;
        if (score < bestScore) { bestScore = score; best = o; }
      }
      best = best || fallback;
      if (!best) {
        f.targetKey = null;
        if (this.koth) this.walkTo(f, this.koth.hill, dt);
        continue;
      }
      f.targetKey = best.key;

      // Techniques (compétences signature) : elles se déclenchent toutes seules quand leur condition est remplie.
      if (f.techs.length) {
        this.useTechniques(f, best, alive);
        if (!f.alive) continue;
      }

      // Barre de stamina pleine : l'ultime part tout seul.
      if (f.ult && f.stamina >= 1) {
        f.stamina = 0;
        this.castUlt(f, best);
        if (!f.alive) continue;
      }

      const dx = best.x - f.x;
      const dy = best.y - f.y;
      const dist = Math.hypot(dx, dy) || 1;
      // Distance « bord à bord » : les gros (Troll, chefs) se touchent de plus loin.
      const reach = dist - (best.r + f.r - 2 * RADIUS);
      // Au contact (la séparation laisse exactement la somme des rayons), on est toujours à portée, même avec
      // une petite portée (chauves-souris).
      const inRange = reach <= f.range || dist <= best.r + f.r + 2;
      const speed = f.speed * this.buffMult(f, 'speed');
      f.cd -= dt;
      if (inRange && !f.engaged) { f.engaged = true; this.triggerPotion(f, 'engage'); }

      // Roi de la Colline : hors de la colline et personne à portée → on y retourne au lieu de courir après les autres.
      const toHill = this.koth && !inRange
        && Math.hypot(f.x - this.koth.hill.x, f.y - this.koth.hill.y) > this.koth.hill.r * 0.8
        && Math.hypot(best.x - this.koth.hill.x, best.y - this.koth.hill.y) > this.koth.hill.r;
      // Posture prudente : sous 30 % de vie, on fuit l'ennemi le plus proche.
      const threat = f.stance === 'prudent' && f.hp / f.maxHp < Rules.COMBAT_AI.fleeHp ? this.nearestEnemy(f, alive, Rules.COMBAT_AI.fleeRange) : null;
      if (this.time < f.recoverUntil) {
        // Récupération : immobile juste après une attaque (fenêtre de vulnérabilité)
      } else if (toHill) {
        this.walkTo(f, this.koth.hill, dt);
      } else if (threat) {
        this.retreat(f, threat, speed * 0.9 * dt);
      } else if (!inRange) {
        const step = Math.min(speed * dt, reach - f.range + 1);
        f.x += (dx / dist) * step;
        f.y += (dy / dist) * step;
      } else if (f.kite && reach < f.kite) {
        // Archer (ou tactique de recul) : recule quand l'ennemi est trop près, en évitant les bords.
        this.retreat(f, best, speed * Rules.COMBAT_AI.kiteSpeed * dt);
      }
      if (inRange && f.cd <= 0) {
        f.cd = f.cooldown / this.buffMult(f, 'attackSpeed');
        this.attack(f, best);
        if (f.recovery && !f.buffs.some((b) => b.noRecovery)) f.recoverUntil = this.time + f.recovery / this.buffMult(f, 'attackSpeed');
      }
    }

    // Séparation pour éviter que les persos se superposent (les plus gros poussent les petits).
    const living = this.fighters.filter((f) => f.alive && !f.flying && !f.away);
    for (let i = 0; i < living.length; i++) {
      for (let j = i + 1; j < living.length; j++) {
        const a = living[i];
        const b = living[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = a.r + b.r;
        if (d < min) {
          const overlap = min - d;
          // Les plus gros poussent les petits ; un cristal ne bouge jamais.
          const ma = a.r * a.r;
          const mb = b.r * b.r;
          const fixedA = a.isCrystal || a.iceUntil > this.time || a.cocooned || a.inert;
          const fixedB = b.isCrystal || b.iceUntil > this.time || b.cocooned || b.inert;
          const shareA = fixedA && fixedB ? 0.5 : fixedA ? 0 : fixedB ? 1 : mb / (ma + mb);
          const shareB = 1 - shareA;
          a.x -= (dx / d) * overlap * shareA; a.y -= (dy / d) * overlap * shareA;
          b.x += (dx / d) * overlap * shareB; b.y += (dy / d) * overlap * shareB;
        }
      }
    }
    const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
    for (const f of living) {
      f.x = Math.max(f.r, Math.min(ARENA.w - f.r, f.x));
      f.y = Math.max(top + f.r, Math.min(ARENA.h - f.r, f.y));
    }

    // Zone (tempête) qui rétrécit pour forcer la fin du combat.
    if (storm && storm.active) {
      for (const f of this.fighters) {
        if (!f.alive) continue;
        if (Math.hypot(f.x - storm.x, f.y - storm.y) > storm.r) {
          const dmg = Math.max(1, f.maxHp * STORM_DPS * dt);
          const aliveCount = this.fighters.filter((x) => x.alive).length;
          if (f.hp - dmg <= 0 && aliveCount <= 1) continue;
          f.hp -= dmg;
          if (f.hp <= 0) this.kill(null, f);
        }
      }
    }

    if (this.koth) this.updateKoth(dt);
    if (this.clans) this.updateClans(dt);
    if (this.firewalls && this.firewalls.length) this.updateFirewalls(dt);

    if (this.mode === 'br') this.checkBrEnd();
    else if (this.mode === 'koth') this.checkKothEnd();
    else if (this.mode === 'clans') this.checkClansEnd();
    else if (this.mode === 'tourney') this.checkTourneyMatchEnd();
    else if (this.mode === 'boss' || this.mode === 'rush') this.checkBossEnd();
    else if (this.mode === 'worldboss') { this.worldTaunts(); this.checkWorldBossEnd(); } else this.checkDungeonEnd();
  }

  // ---------- Tournoi ----------

  setupTourney() {
    for (const f of this.players) Object.assign(f, { baseHp: f.maxHp, baseDamage: f.damage, wins: 0, outRound: null });
    const { rounds } = Rules.tourneyBracket(this.players.map((p) => ({ key: p.key, power: p.power })));
    for (const r of rounds) for (const m of r) { m.winner = null; m.out = []; }
    this.tourney = { rounds, stage: 'bracket', stageT: 0, stageLen: Rules.TOURNEY.firstBracketTime, match: null, matchStart: 0, last: null, played: 0 };
    this.tourney.match = this.nextTourneyMatch();
    this.fighters = []; // personne dans l'arène pendant l'affichage de l'arbre
  }

  // Prochain match : le premier tour qui n'est pas fini, du plus faible (fin du tour) au plus fort.
  nextTourneyMatch() {
    for (const r of this.tourney.rounds) {
      for (let i = r.length - 1; i >= 0; i--) if (!r[i].winner) return r[i];
    }
    return null;
  }

  publicTourney() {
    const t = this.tourney;
    if (!t) return undefined;
    return {
      stage: t.stage,
      match: t.match ? t.match.id : null,
      last: t.last,
      rounds: t.rounds.map((r) => r.map((m) => ({ id: m.id, slots: [...m.slots], from: m.from, winner: m.winner, out: [...m.out] }))),
    };
  }

  tickTourneyStage(dt) {
    const t = this.tourney;
    t.stageT += dt;
    if (t.stage === 'result' && t.stageT >= Rules.TOURNEY.resultTime) {
      if (!t.match) { this.finishTourney(); return; }
      this.fighters = [];
      this.zones = [];
      t.stage = 'bracket';
      t.stageT = 0;
      t.stageLen = Rules.TOURNEY.bracketTime;
      this.changed();
    } else if (t.stage === 'bracket' && t.stageT >= t.stageLen) {
      this.startTourneyMatch();
    }
  }

  // Les combattants du match entrent dans l'arène, à pleine vie ; le plus faible du match est renforcé.
  startTourneyMatch() {
    const t = this.tourney;
    const m = t.match;
    const list = m.slots.map((k) => this.players.find((p) => p.key === k));
    const cx = ARENA.w / 2;
    const cy = ARENA.h / 2;
    const pos = list.length === 2
      ? [{ x: cx - 260, y: cy }, { x: cx + 260, y: cy }]
      : [{ x: cx, y: cy - 190 }, { x: cx - 250, y: cy + 140 }, { x: cx + 250, y: cy + 140 }];
    const total = list.reduce((a, f) => a + (f.power || 1), 0);
    list.forEach((f, i) => {
      const others = (total - (f.power || 1)) / Math.max(1, list.length - 1);
      const boost = this.balance === false ? 1 : Rules.powerUnderdog(others, f.power || 1);
      Object.assign(f, pos[i], {
        alive: true, boost: boost > 1 ? boost : undefined,
        maxHp: Math.round(f.baseHp * boost), damage: f.baseDamage * boost,
        buffs: [], stunUntil: 0, iceUntil: 0, cocooned: null, stamina: 0, cd: Math.random() * 0.5, recoverUntil: 0,
        techCd: {}, targetKey: null, engaged: false, secondWindUsed: false, nextCrit: false, diedAt: null, chain: 0,
        lastKillAt: -Infinity, protectUntil: 0,
      });
      f.hp = f.maxHp;
    });
    this.fighters = list;
    this.zones = [];
    this.slams = [];
    t.stage = 'fight';
    t.stageT = 0;
    t.matchStart = this.time;
    this.events.push({ t: 'tourneyMatch', id: m.id, round: m.round, slots: [...m.slots] });
    this.changed();
  }

  tourneyStorm() {
    const Z = Rules.TOURNEY.zone;
    const maxR = Math.hypot(ARENA.w, ARENA.h) / 2;
    const el = this.time - this.tourney.matchStart;
    if (el < Z.at) return { x: ARENA.w / 2, y: ARENA.h / 2, r: maxR, active: false };
    const k = Math.min(1, (el - Z.at) / Z.duration);
    return { x: ARENA.w / 2, y: ARENA.h / 2, r: maxR - (maxR - Z.minRadius) * k, active: true };
  }

  checkTourneyMatchEnd() {
    const t = this.tourney;
    if (t.stage !== 'fight') return;
    let alive = this.fighters.filter((f) => f.alive);
    if (!alive.length) {
      // Morts simultanées (épines) : le dernier tombé gagne, à 1 PV.
      const last = [...this.fighters].sort((a, b) => b.diedAt - a.diedAt)[0];
      Object.assign(last, { alive: true, hp: 1 });
      alive = [last];
    }
    if (alive.length > 1 && this.time - t.matchStart < Rules.TOURNEY.maxDuration) return;
    // Fin du temps : le plus en forme (part de vie restante) l'emporte.
    const winner = alive.length === 1 ? alive[0] : [...alive].sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
    this.endTourneyMatch(winner);
  }

  endTourneyMatch(winner) {
    const t = this.tourney;
    const m = t.match;
    m.winner = winner.key;
    m.out = m.slots.filter((k) => k !== winner.key);
    winner.wins += 1;
    for (const k of m.out) {
      const f = this.players.find((p) => p.key === k);
      f.outRound = m.round;
      if (f.alive) { f.alive = false; f.hp = 0; f.diedAt = this.time; } // éliminé au temps : il quitte le tableau
    }
    const next = t.rounds[m.round + 1];
    const parent = next && next.find((x) => x.from.includes(m.id));
    if (parent) parent.slots[parent.from.indexOf(m.id)] = winner.key;
    t.played += 1;
    t.last = { id: m.id, round: m.round, winner: winner.key, out: [...m.out], final: !parent };
    this.events.push({ t: 'tourneyWin', to: winner.key, id: m.id, round: m.round, out: [...m.out], final: !parent });
    this.emit('tourneyMatch', { winner, out: m.out.map((k) => this.players.find((p) => p.key === k)), round: m.round, final: !parent, next: next ? next.length : 0 });
    t.match = this.nextTourneyMatch();
    t.stage = 'result';
    t.stageT = 0;
    this.changed();
  }

  finishTourney() {
    this.stopLoop();
    this.phase = 'ended';
    const t = this.tourney;
    const final = t.rounds[t.rounds.length - 1][0];
    const champion = this.players.find((p) => p.key === final.winner);
    const ranking = [...this.players].sort((a, b) => (a === champion ? -1 : b === champion ? 1 : (b.wins - a.wins) || (b.dealt - a.dealt)));
    Object.assign(champion, { alive: true, hp: champion.maxHp, x: ARENA.w / 2, y: ARENA.h / 2 + 60 });
    this.fighters = [champion];
    this.result = {
      mode: 'tourney',
      winner: { key: champion.key, name: champion.name, kills: champion.kills, wins: champion.wins },
      ranking: ranking.map((f, i) => ({ rank: i + 1, key: f.key, name: f.name, kills: f.kills, wins: f.wins })),
      rounds: t.rounds.length,
      duration: Math.round(this.time),
    };
    this.events.push({ t: 'win', to: champion.key });
    this.emit('tourneyEnd', this.result, this.players);
    this.changed();
  }

  // ---------- Ruée vers l'or (mode bonus, sans combat) ----------

  setupGold() {
    const pos = spawnPositions(this.players.length);
    this.players.forEach((f, i) => Object.assign(f, pos[i], { goldGot: 0, chestsGot: 0, itemsGot: 0, wander: null, wanderUntil: 0 }));
    this.gold = { coins: [], chests: [], items: [], seq: 0, coinAcc: 0, chestIn: 2, itemIn: 3, jackpot: false };
  }

  goldRain() {
    const C = Rules.GOLD.coins;
    const rate = Math.min(C.max, C.base + C.perPlayer * this.players.length);
    return this.gold.jackpot ? rate * Rules.GOLD.jackpot.rain : rate;
  }

  dropSpot() {
    return { x: 40 + Math.random() * (ARENA.w - 80), y: 60 + Math.random() * (ARENA.h - 100) };
  }

  // Prochaine destination de balade (au hasard sur l'arène).
  wanderSpot() {
    return this.dropSpot();
  }

  tickGold(dt) {
    const G = Rules.GOLD;
    const g = this.gold;
    if (!g.jackpot && this.time >= G.jackpotAt) {
      g.jackpot = true;
      this.events.push({ t: 'jackpot' });
    }
    for (const f of this.players) this.updateBuffs(f, dt);
    // Ce qui tombe du ciel
    g.coinAcc += this.goldRain() * dt;
    const spawned = [];
    while (g.coinAcc >= 1) {
      g.coinAcc -= 1;
      const p = this.dropSpot();
      const c = { id: ++g.seq, x: p.x, y: p.y, land: this.time + G.coins.fall, die: this.time + G.coins.fall + G.coins.life, v: g.jackpot ? G.jackpot.value : 1 };
      g.coins.push(c);
      spawned.push([c.id, Math.round(c.x), Math.round(c.y), c.v]);
    }
    if (spawned.length) this.events.push({ t: 'coins', list: spawned });
    g.chestIn -= dt;
    if (g.chestIn <= 0) {
      g.chestIn = G.chests.every;
      const n = 1 + Math.floor(this.players.length / G.chests.perPlayers);
      for (let i = 0; i < n; i++) {
        const p = this.dropSpot();
        g.chests.push({ id: ++g.seq, x: p.x, y: p.y, land: this.time + G.chests.fall, die: this.time + G.chests.fall + G.chests.life });
      }
    }
    g.itemIn -= dt;
    if (g.itemIn <= 0) {
      g.itemIn = G.items.every;
      const kinds = Object.keys(G.items.kinds);
      const p = this.dropSpot();
      g.items.push({ id: ++g.seq, kind: kinds[Math.floor(Math.random() * kinds.length)], x: p.x, y: p.y, land: this.time + G.items.fall, die: this.time + G.items.fall + G.items.life });
    }
    g.coins = g.coins.filter((c) => c.die > this.time);
    g.chests = g.chests.filter((c) => c.die > this.time);
    g.items = g.items.filter((c) => c.die > this.time);

    for (const f of this.players) {
      // Balade au hasard ; on fonce vers un coffre ou un bonus tout proche (posé ou sur le point de l'être).
      const lure = [...g.chests, ...g.items]
        .map((o) => ({ o, d: Math.hypot(o.x - f.x, o.y - f.y) }))
        .filter((x) => x.d < G.lure)
        .sort((a, b) => a.d - b.d)[0];
      if (lure) f.wander = { x: lure.o.x, y: lure.o.y };
      else if (!f.wander || this.time >= f.wanderUntil || Math.hypot(f.wander.x - f.x, f.wander.y - f.y) < 10) {
        f.wander = this.wanderSpot(f);
        f.wanderUntil = this.time + 1.5 + Math.random() * 2;
      }
      const speed = G.speed * Math.min(1.6, Math.max(0.8, f.speed / 60)) * this.buffMult(f, 'speed');
      const dx = f.wander.x - f.x;
      const dy = f.wander.y - f.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        const step = Math.min(dist, speed * dt);
        f.x += (dx / dist) * step;
        f.y += (dy / dist) * step;
      }
      // Ramassage (seulement ce qui a touché le sol)
      const reach = Rules.goldPickup(f.luck) * this.buffMult(f, 'pickup');
      const near = (o) => o.land <= this.time && Math.hypot(o.x - f.x, o.y - f.y) <= reach + 6;
      for (const c of g.coins) {
        if (c.taken || !near(c)) continue;
        c.taken = true;
        f.goldGot += c.v;
        this.events.push({ t: 'pick', to: f.key, id: c.id, v: c.v });
      }
      for (const c of g.chests) {
        if (c.taken || !near(c)) continue;
        c.taken = true;
        f.chestsGot += 1;
        this.events.push({ t: 'pickChest', to: f.key, id: c.id });
      }
      for (const it of g.items) {
        if (it.taken || !near(it)) continue;
        it.taken = true;
        f.itemsGot += 1;
        const K = G.items.kinds[it.kind];
        if (K.gold) f.goldGot += K.gold;
        if (K.pickupMult) this.addBuff(f, 'gold_aimant', K.duration, { pickup: K.pickupMult });
        if (K.speedMult) this.addBuff(f, 'gold_etoile', K.duration, { speed: K.speedMult });
        this.events.push({ t: 'pickItem', to: f.key, id: it.id, kind: it.kind });
      }
    }
    g.coins = g.coins.filter((c) => !c.taken);
    g.chests = g.chests.filter((c) => !c.taken);
    g.items = g.items.filter((c) => !c.taken);
    if (this.time >= G.duration) this.finishGold();
  }

  // Fin : chacun garde ce qu'il a ramassé ; classement par golds puis coffres.
  finishGold() {
    this.stopLoop();
    this.phase = 'ended';
    const ranking = [...this.players].sort((a, b) => b.goldGot - a.goldGot || b.chestsGot - a.chestsGot);
    const best = ranking[0] || null;
    this.result = {
      mode: 'gold',
      ranking: ranking.map((f, i) => ({ rank: i + 1, key: f.key, name: f.name, gold: f.goldGot, chests: f.chestsGot, items: f.itemsGot })),
      best: best ? { key: best.key, name: best.name, gold: best.goldGot, chests: best.chestsGot } : null,
      totals: { gold: ranking.reduce((a, f) => a + f.goldGot, 0), chests: ranking.reduce((a, f) => a + f.chestsGot, 0) },
      duration: Math.round(this.time),
    };
    this.emit('goldEnd', this.result, this.players);
    this.changed();
  }

  // ---------- Looteur-Party ----------

  tickParty(dt) {
    const S = this.party;
    party.tick(S, dt);
    if (S.events.length) { this.events.push(...S.events); S.events = []; }
    if (S.done) this.finishParty();
  }

  // Entrée d'un joueur (socket `party:in`) pendant la partie (ou un mini-jeu du Tournoi Looteur-Party)
  partyInput(key, msg) {
    if (this.phase !== 'battle' || (this.mode !== 'party' && this.mode !== 'partytour') || !this.party) return false;
    return party.input(this.party, key, msg);
  }

  // ---------- Tournoi Looteur-Party (Rules.PARTY_TOUR) ----------

  // Les 10 mini-jeux dans un ordre au hasard ; présentation, puis un mini-jeu à la fois (entractes entre deux)
  setupPartyTour() {
    const T = Rules.PARTY_TOUR;
    const order = [...Rules.PARTY_GAMES];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    this.ptour = { order, index: -1, stage: 'intro', stageT: T.intro, played: [], score: {}, ceremony: null };
    for (const p of this.players) this.ptour.score[p.key] = { points: 0, wins: 0, rankSum: 0 };
    this.party = null;
    this.partyGame = order[0];
  }

  tickPartyTour(dt) {
    const T = this.ptour;
    if (T.stage === 'game') {
      const S = this.party;
      party.tick(S, dt);
      if (S.events.length) { this.events.push(...S.events); S.events = []; }
      if (S.done) this.endPartyTourGame();
    } else if (T.stage === 'intro' || T.stage === 'break') {
      T.stageT -= dt;
      if (T.stageT <= 0) this.startPartyTourGame();
    } else if (T.stage === 'ceremony') {
      const C = T.ceremony;
      C.t += dt;
      // les éliminations par les boss (annoncées une à une : le moins bon d'abord)
      while (C.next < C.order.length && C.t >= C.line.killAt(C.next)) {
        this.events.push({ t: 'ptKill', key: C.order[C.next], boss: C.bosses[C.next], i: C.next });
        C.next += 1;
      }
      if (!C.cheered && C.t >= C.line.cheer) { C.cheered = true; this.events.push({ t: 'ptCheer', key: C.winner }); }
      if (C.t >= C.line.reveal) this.finishPartyTour();
    }
  }

  startPartyTourGame() {
    const T = this.ptour;
    T.index += 1;
    this.partyGame = T.order[T.index];
    this.party = party.create(this.partyGame, this.players);
    T.stage = 'game';
    this.events.push({ t: 'ptGame', game: this.partyGame, i: T.index });
    this.changed();
  }

  // Fin d'un mini-jeu : points selon la place (cachés), puis entracte ou cérémonie
  endPartyTourGame() {
    const T = this.ptour;
    const r = party.result(this.party);
    for (const row of r.ranking) {
      const s = T.score[row.key];
      if (!s) continue;
      s.points += Rules.partyTourPoints(row.rank);
      s.rankSum += row.rank;
      if (row.rank === 1) s.wins += 1;
    }
    T.played.push({ game: r.game, ranking: r.ranking.map((x) => ({ key: x.key, rank: x.rank, score: x.score, stats: x.stats })), coop: r.coop ? { medal: r.coop.medal } : null });
    this.party = null;
    for (const p of this.players) { p.alive = true; p.inp = { mx: 0, my: 0, a: 0 }; }
    if (T.index + 1 < T.order.length) { T.stage = 'break'; T.stageT = Rules.PARTY_TOUR.break; this.changed(); return; }
    this.startPartyTourCeremony();
  }

  startPartyTourCeremony() {
    const T = this.ptour;
    const C = Rules.PARTY_TOUR.ceremony;
    const rows = this.players.map((p) => ({ key: p.key, name: p.name, ...T.score[p.key] }));
    T.standings = Rules.partyTourStandings(rows);
    const worstFirst = [...T.standings].reverse();
    const start = Math.floor(Math.random() * C.bosses.length);
    const order = worstFirst.slice(0, -1).map((r) => r.key);
    T.ceremony = {
      t: 0, next: 0, cheered: false, order, winner: T.standings[0].key, line: Rules.partyTourTimeline(this.players.length),
      bosses: order.map((_, i) => C.bosses[(start + i) % C.bosses.length]),
      lineup: [...this.players].sort(() => Math.random() - 0.5).map((p) => p.key), // ordre sur scène : au hasard (rien ne trahit le classement)
    };
    T.stage = 'ceremony';
    for (const p of this.players) p.alive = true;
    this.changed();
  }

  finishPartyTour() {
    const T = this.ptour;
    this.stopLoop();
    this.phase = 'ended';
    const ranking = T.standings.map((s) => ({
      place: s.place, rank: s.place, key: s.key, name: s.name, points: s.points, wins: s.wins,
      games: Object.fromEntries(T.played.map((g) => { const row = g.ranking.find((x) => x.key === s.key); return [g.game, row ? row.rank : null]; })),
    }));
    this.result = { mode: 'partytour', label: Rules.GAME_MODES.partytour.label, games: T.order, ranking, winner: ranking[0] ? ranking[0].key : null };
    this.emit('partyTourEnd', this.result, this.players, T.played);
    this.changed();
  }

  // Vue publique (file) : l'ordre des mini-jeux et l'avancée ; jamais les points avant la fin
  publicPartyTour() {
    if (this.mode !== 'partytour' || !this.ptour) return undefined;
    const T = this.ptour;
    return { order: T.order, index: T.index, stage: T.stage };
  }

  // Ce que voient l'arène et les joueurs (frame.ptour)
  partyTourView() {
    const T = this.ptour;
    if (!T) return null;
    const r1 = (v) => Math.round(v * 10) / 10;
    const v = { stage: T.stage, order: T.order, index: T.index, left: T.stage === 'intro' || T.stage === 'break' ? r1(Math.max(0, T.stageT)) : null, next: T.order[T.index + 1] || null };
    if (T.ceremony) {
      const C = T.ceremony;
      v.ceremony = { t: Math.round(C.t * 100) / 100, order: C.order, bosses: C.bosses, winner: C.winner, lineup: C.lineup, n: this.players.length };
    }
    return v;
  }

  finishParty() {
    this.stopLoop();
    this.phase = 'ended';
    const r = party.result(this.party);
    this.result = { mode: 'party', ...r, label: Rules.PARTY.games[r.game].label };
    this.emit('partyEnd', this.result, this.players);
    this.changed();
  }

  // ---------- Guerre des clans ----------

  setupClans() {
    const C = Rules.CLANS;
    // Une équipe vide (tout le monde du même côté) : on répartit au hasard.
    if (!this.players.some((p) => p.clan === 'rouge') || !this.players.some((p) => p.clan === 'bleu')) {
      [...this.players].sort(() => Math.random() - 0.5).forEach((p, i) => { p.clan = i % 2 ? 'bleu' : 'rouge'; });
    }
    const size = { rouge: 0, bleu: 0 };
    for (const p of this.players) size[p.clan] += 1;
    // Bonus de l'équipe la plus faible : selon la puissance totale de chaque équipe (pas le nombre de joueurs).
    const power = { rouge: 0, bleu: 0 };
    for (const p of this.players) power[p.clan] += p.power || 1;
    const mult = { rouge: Rules.clanUnderdog(power.bleu, power.rouge), bleu: Rules.clanUnderdog(power.rouge, power.bleu) };
    const area = { rouge: { x0: 150, y0: 80, x1: 430, y1: ARENA.h - 80 }, bleu: { x0: ARENA.w - 430, y0: 80, x1: ARENA.w - 150, y1: ARENA.h - 80 } };
    const crystals = {};
    for (const clan of ['rouge', 'bleu']) {
      const team = this.players.filter((p) => p.clan === clan);
      const pos = spawnPositions(team.length, area[clan]);
      team.forEach((p, i) => {
        Object.assign(p, pos[i], { team: clan, deaths: 0 });
        if (mult[clan] > 1) { p.maxHp = Math.round(p.maxHp * mult[clan]); p.hp = p.maxHp; p.damage *= mult[clan]; }
      });
      const hp = C.crystal.hpBase + C.crystal.hpPerEnemy * size[clan === 'rouge' ? 'bleu' : 'rouge'];
      crystals[clan] = fighter({
        key: 'crystal_' + clan, name: `Cristal des ${C.teams[clan].label}`, kind: 'cristal_clan', clan, team: clan, isCrystal: true,
        x: clan === 'rouge' ? 90 : ARENA.w - 90, y: ARENA.h / 2, r: C.crystal.radius, hp, maxHp: hp,
        damage: C.crystal.damage, cooldown: C.crystal.cooldown, range: C.crystal.range, speed: 0, precision: 0.3, projectile: 'shard', cd: 1,
      });
      this.fighters.push(crystals[clan]);
    }
    this.clans = { crystals, kills: { rouge: 0, bleu: 0 }, overtime: false, mult, power, area };
  }

  updateClans() {
    const C = Rules.CLANS;
    const k = this.clans;
    for (const f of this.players) {
      if (f.alive || f.respawnAt == null || this.time < f.respawnAt) continue;
      const a = k.area[f.clan];
      const x = a.x0 + Math.random() * (a.x1 - a.x0);
      const y = a.y0 + Math.random() * (a.y1 - a.y0);
      Object.assign(f, {
        alive: true, hp: f.maxHp, x, y, buffs: [], stunUntil: 0, targetKey: null, cd: 0.5,
        respawnAt: null, diedAt: null, protectUntil: this.time + C.protect,
      });
      this.events.push({ t: 'respawn', to: f.key, x: Math.round(x), y: Math.round(y) });
    }
    if (!k.overtime && this.time >= C.overtimeAt) {
      k.overtime = true;
      this.events.push({ t: 'overtime' });
    }
  }

  // Cristal détruit, ou fin du temps : le cristal le moins entamé gagne (égalité : le plus de kills, puis au hasard).
  checkClansEnd() {
    const { crystals, kills } = this.clans;
    if (!crystals.rouge.alive || !crystals.bleu.alive) {
      this.finishClans(crystals.rouge.alive ? 'rouge' : 'bleu');
      return;
    }
    if (this.time < Rules.CLANS.duration) return;
    const ratio = (c) => crystals[c].hp / crystals[c].maxHp;
    const diff = ratio('rouge') - ratio('bleu');
    const winner = Math.abs(diff) > 1e-9 ? (diff > 0 ? 'rouge' : 'bleu')
      : kills.rouge !== kills.bleu ? (kills.rouge > kills.bleu ? 'rouge' : 'bleu') : (Math.random() < 0.5 ? 'rouge' : 'bleu');
    this.finishClans(winner);
  }

  finishClans(winner) {
    this.stopLoop();
    this.phase = 'ended';
    const C = Rules.CLANS;
    const { crystals, kills } = this.clans;
    const ranking = [...this.players].sort((a, b) => b.dealt - a.dealt);
    const mvp = ranking[0] || null;
    const team = (c) => ({
      crystal: Math.max(0, Math.round((crystals[c].hp / crystals[c].maxHp) * 1000) / 1000),
      kills: kills[c],
      players: this.players.filter((p) => p.clan === c).length,
    });
    this.result = {
      mode: 'clans',
      winner,
      winnerLabel: C.teams[winner].label,
      teams: { rouge: team('rouge'), bleu: team('bleu') },
      mvp: mvp ? { key: mvp.key, name: mvp.name, clan: mvp.clan, dealt: Math.round(mvp.dealt), kills: mvp.kills } : null,
      ranking: ranking.map((f, i) => ({ rank: i + 1, key: f.key, name: f.name, clan: f.clan, kills: f.kills, deaths: f.deaths || 0, dealt: Math.round(f.dealt) })),
      reward: { ...C.reward },
      duration: Math.round(this.time),
    };
    this.events.push({ t: 'clanWin', clan: winner });
    this.emit('clansEnd', this.result, this.players);
    this.changed();
  }

  // ---------- Roi de la Colline ----------

  walkTo(f, p, dt) {
    const dx = p.x - f.x;
    const dy = p.y - f.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    const step = Math.min(dist, f.speed * this.buffMult(f, 'speed') * dt);
    f.x += (dx / dist) * step;
    f.y += (dy / dist) * step;
  }

  updateKoth(dt) {
    const K = Rules.KOTH;
    const k = this.koth;
    // Réapparition au bord de l'arène, protégé un court instant
    for (const f of this.players) {
      if (f.alive || f.respawnAt == null || this.time < f.respawnAt) continue;
      const side = Math.floor(Math.random() * 4);
      const along = Math.random();
      const x = side === 0 ? 50 : side === 1 ? ARENA.w - 50 : 60 + along * (ARENA.w - 120);
      const y = side === 2 ? 50 : side === 3 ? ARENA.h - 50 : 60 + along * (ARENA.h - 120);
      Object.assign(f, {
        alive: true, hp: f.maxHp, x, y, buffs: [], stunUntil: 0, targetKey: null, cd: 0.5,
        respawnAt: null, diedAt: null, protectUntil: this.time + K.protect,
      });
      this.events.push({ t: 'respawn', to: f.key, x: Math.round(x), y: Math.round(y) });
    }
    // La colline change de place (annoncée quelques secondes avant)
    if (!k.next && this.time >= k.moveAt - K.hill.warn) {
      let spot = null;
      for (let i = 0; i < 20 && !spot; i++) {
        const c = { x: K.hill.margin + Math.random() * (ARENA.w - 2 * K.hill.margin), y: K.hill.margin * 0.75 + Math.random() * (ARENA.h - 1.5 * K.hill.margin) };
        if (Math.hypot(c.x - k.hill.x, c.y - k.hill.y) >= K.hill.minJump) spot = c;
      }
      k.next = spot || { x: ARENA.w - k.hill.x, y: ARENA.h - k.hill.y };
      this.events.push({ t: 'hillWarn', x: Math.round(k.next.x), y: Math.round(k.next.y) });
    }
    if (this.time >= k.moveAt) {
      k.hill.x = k.next.x;
      k.hill.y = k.next.y;
      k.next = null;
      k.moveAt += K.hill.moveEvery;
      this.events.push({ t: 'hillMove', x: Math.round(k.hill.x), y: Math.round(k.hill.y) });
    }
    // Points : 1 par seconde sur la colline, 3 si l'on y est seul (le Roi)
    const inside = this.players.filter((f) => f.alive && Math.hypot(f.x - k.hill.x, f.y - k.hill.y) <= k.hill.r);
    const king = inside.length === 1 ? inside[0] : null;
    for (const f of inside) { f.score += (king ? K.points.king : K.points.hill) * dt; f.hillTime += dt; }
    const kingKey = king ? king.key : null;
    if (kingKey !== k.king) {
      k.king = kingKey;
      if (king) this.events.push({ t: 'king', to: king.key });
    }
  }

  // Fin du temps : le meilleur score gagne (égalité : le plus de kills, puis au hasard).
  checkKothEnd() {
    if (this.time < Rules.KOTH.duration) return;
    const sorted = [...this.players].sort((a, b) => Math.floor(b.score) - Math.floor(a.score) || b.kills - a.kills || Math.random() - 0.5);
    const winner = sorted[0];
    if (!winner.alive) { winner.alive = true; winner.hp = winner.maxHp; } // le vainqueur est debout pour la photo
    this.finish(winner);
  }

  checkBrEnd() {
    let remaining = this.fighters.filter((f) => f.alive);
    if (remaining.length === 0 && this.fighters.length) {
      // Morts simultanées (ex. épines) : le dernier tombé est déclaré vainqueur.
      const last = [...this.fighters].sort((a, b) => b.diedAt - a.diedAt)[0];
      last.alive = true;
      last.hp = 1;
      remaining = [last];
    }
    if (remaining.length <= 1 || this.time > MAX_DURATION) {
      const winner = remaining.length === 1
        ? remaining[0]
        : remaining.sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
      this.finish(winner);
    }
  }

  checkBossEnd() {
    if (!this.boss.alive) {
      // Les œufs, dragonnets, cristaux, illusions, copies, serviteurs, araignées et cocons disparaissent avec leur maître.
      this.clearAdds();
      if (this.mode === 'rush') this.rushBossDown();
      else this.finishCoop(true);
    } else if (!this.players.some((p) => p.alive) || this.time - (this.boss.bornAt || 0) > MAX_DURATION) this.finishCoop(false);
  }

  clearAdds() {
    for (const a of this.adds || []) if (a.alive) { a.alive = false; a.hp = 0; this.events.push({ t: 'vanish', to: a.key }); }
    this.webs = [];
    for (const p of this.players) { p.iceUntil = 0; p.cocooned = null; }
  }

  // ---------- Boss Rush ----------

  setupRush() {
    this.rush = {
      round: 0, killed: 0, stage: 'intro', stageT: 0, mult: 1, boons: [], defeated: [], bag: [], last: null,
      poll: null, lastPoll: null,
    };
    const positions = spawnPositions(this.players.length, { x0: 60, y0: 70, x1: 470, y1: ARENA.h - 60 });
    this.players.forEach((f, i) => Object.assign(f, positions[i]));
    this.adds = [];
    this.addSeq = 0;
    this.webs = [];
    this.nextRushBoss();
  }

  // Boss suivant : tiré au hasard (chacun une fois avant de revenir, jamais deux fois de suite), de plus en plus fort.
  nextRushBoss() {
    const r = this.rush;
    if (!r.bag.length) {
      r.bag = Object.keys(Rules.BOSSES).sort(() => Math.random() - 0.5);
      if (r.bag[0] === r.last && r.bag.length > 1) r.bag.push(r.bag.shift());
    }
    const id = r.bag.shift();
    r.last = id;
    r.round += 1;
    this.bossId = id;
    this.slams = [];
    this.zones = [];
    this.firewalls = []; // les murs de feu de Daedra s'éteignent
    this.adds = (this.adds || []).filter((a) => a.alive);
    this.fighters = this.fighters.filter((f) => f === this.boss || f.team === HEROES || f.alive);
    this.spawnBoss(id, Rules.rushScale(r.round, r.mult));
    this.boss.x = ARENA.w * 0.72;
    r.stage = 'intro';
    r.stageT = 0;
    this.events.push({ t: 'rushBoss', round: r.round, boss: id });
    this.changed();
  }

  rushBossDown() {
    const r = this.rush;
    r.killed += 1;
    r.defeated.push(this.boss.bossId);
    r.stage = 'down';
    r.stageT = 0;
    this.slams = [];
    this.emit('rushBossDown', { boss: this.boss.bossId, killed: r.killed, round: r.round }, this.players);
    this.changed();
  }

  tickRushStage(dt) {
    const r = this.rush;
    const S = Rules.RUSH.stages;
    r.stageT += dt;
    const heroes = this.players.filter((p) => p.alive);
    for (const p of heroes) { p.targetKey = null; if (p.regen) this.heal(p, p.maxHp * p.regen * dt); }
    if (r.stage === 'intro') {
      if (r.stageT >= S.intro) {
        r.stage = 'fight';
        r.stageT = 0;
        this.boss.bornAt = this.time;
        this.changed();
      }
    } else if (r.stage === 'down') {
      if (r.stageT >= S.down) this.openPoll();
    } else if (r.stage === 'poll') {
      if (r.poll.dirty && this.time >= r.poll.pushAt) {
        r.poll.dirty = false;
        r.poll.pushAt = this.time + 1;
        this.changed();
      }
      if (r.stageT >= Rules.RUSH.poll.duration) this.closePoll();
    }
  }

  // Boss Rush en solo (entraînement) : le joueur choisit lui-même, le choix s'applique tout de suite.
  chooseRush(id) {
    const r = this.rush;
    if (!this.solo || this.phase !== 'battle' || !r || r.stage !== 'poll' || !r.poll.options.includes(id)) return null;
    r.poll.votes = new Map([['solo', id]]);
    this.closePoll();
    return id;
  }

  // Description d'un choix du vote du Boss Rush (le bonus et le « quitte ou double » dépendent de la run).
  rushChoiceInfo(id) {
    const r = this.rush;
    const C = Rules.RUSH_CHOICES[id];
    const info = { icon: C.icon, label: C.label, color: C.color, desc: C.desc, cmd: C.cmd };
    if (id === 'bonus' && r.poll) {
      const bn = Rules.RUSH_BOONS[r.poll.boon];
      Object.assign(info, { icon: bn.icon, label: `Bonus : ${bn.label}`, color: bn.color, desc: bn.desc });
    } else if (id === 'defi') {
      const g = Rules.rushDefiReward(r.killed);
      const harder = `Les boss suivants ont +${Math.round((Rules.RUSH.defiMult - 1) * 100)} % de vie et de dégâts`;
      info.desc = this.solo ? `${harder}. Juste pour la gloire (entraînement : rien à gagner).` : `${harder}, mais tous les héros gagnent tout de suite ${g.gold} golds et ${g.xp} XP.`;
    } else if (id === 'soin' && this.solo) {
      info.desc = 'Tu es soigné à 100 %.';
    }
    return info;
  }

  applyRushChoice(id) {
    const r = this.rush;
    const out = {};
    const heroes = this.players.filter((p) => p.alive);
    if (id === 'bonus') {
      const boon = r.poll.boon;
      r.boons.push(boon);
      for (const p of heroes) this.applyRushBoon(p, boon, r.boons.length);
      out.boon = boon;
    } else if (id === 'resu') {
      const dead = this.players.filter((p) => !p.alive);
      const p = dead[Math.floor(Math.random() * dead.length)];
      if (p) {
        Object.assign(p, {
          alive: true, hp: Math.round(p.maxHp * Rules.RUSH.revive), diedAt: null, buffs: [], stunUntil: 0, iceUntil: 0, cocooned: null, targetKey: null,
          x: 120 + Math.random() * 260, y: 120 + Math.random() * (ARENA.h - 220),
        });
        r.boons.forEach((boon, i) => this.applyRushBoon(p, boon, i + 1, true)); // il retrouve les bonus de la run
        this.events.push({ t: 'revive', to: p.key });
        out.revived = { key: p.key, name: p.name };
      }
    } else if (id === 'soin') {
      for (const p of heroes) this.heal(p, p.maxHp);
    } else if (id === 'defi') {
      r.mult *= Rules.RUSH.defiMult;
      out.reward = Rules.rushDefiReward(r.killed);
    }
    return out;
  }

  // Bonus permanent du Boss Rush sur un héros (n : numéro du bonus, pour cumuler deux fois le même).
  applyRushBoon(p, id, n, silent = false) {
    const e = Rules.RUSH_BOONS[id].effect;
    const mods = { damage: e.damage, taken: e.taken, speed: e.speed, attackSpeed: e.attackSpeed, lifesteal: e.lifesteal, thorns: e.thorns, regen: e.regen };
    if (Object.values(mods).some((v) => v)) this.addBuff(p, `rush_${id}_${n}`, Infinity, { boon: true, ...mods });
    if (e.maxHp) { const k = p.hp / p.maxHp; p.maxHp = Math.round(p.maxHp * e.maxHp); p.hp = Math.round(p.maxHp * k); }
    if (!silent && e.heal) this.heal(p, p.maxHp * e.heal);
    if (!silent && e.stamina && p.ult) p.stamina = Math.min(1, p.stamina + e.stamina);
  }



  checkDungeonEnd() {
    if (!this.players.some((p) => p.alive)) this.finishCoop(false);
    else if (!this.monsters.some((m) => m.alive)) {
      this.events.push({ t: 'roomClear', room: this.dungeon.room });
      this.dungeon.cleared = this.dungeon.room;
      this.setStage('clear');
    }
  }


  // ---------- Effets temporaires (potions, ultimes) ----------

  addBuff(f, kind, duration, mods = {}) {
    f.buffs = f.buffs.filter((b) => b.kind !== kind);
    f.buffs.push(Object.assign({ kind, until: this.time + duration }, mods));
  }

  // Produit des multiplicateurs actifs (damage, taken, speed, attackSpeed).
  buffMult(f, key) {
    let m = 1;
    for (const b of f.buffs) if (b[key]) m *= b[key];
    return m;
  }

  // Somme des bonus actifs (regen, thorns, lifesteal).
  buffSum(f, key) {
    let total = 0;
    for (const b of f.buffs) if (b[key]) total += b[key];
    return total;
  }

  isInvisible(f) {
    return f.buffs.some((b) => b.invisible);
  }

  updateBuffs(f, dt) {
    f.buffs = f.buffs.filter((b) => b.until > this.time);
    // Poison (Lame empoisonnée) : dégâts chaque demi-seconde, crédités à l'empoisonneur
    for (const b of f.buffs) {
      if (!b.poison || this.time < b.tick) continue;
      b.tick += 0.5;
      let dmg = Math.max(1, Math.round(f.maxHp * b.poison * 0.5));
      // World Boss : vie commune gigantesque → poison plafonné aux dégâts de l'empoisonneur (sinon 1,5 % de 50 M par seconde)
      if (f.isBoss && this.mode === 'worldboss' && b.src) dmg = Math.min(dmg, Math.max(1, Math.round((b.src.damage || 1) * Rules.WORLD_BOSS.poisonCap)));
      if (f.isBoss && this.mode === 'worldboss') dmg = Math.round(dmg * (this.worldCrowd || 1)); // coup de pouce, poison compris
      const real = Math.min(dmg, Math.max(0, f.hp));
      f.hp -= dmg;
      if (b.src) b.src.dealt += dmg;
      if (b.src && f.isBoss) b.src.bossHit = (b.src.bossHit || 0) + real; // (compté au classement des dégâts au boss)
      this.events.push({ t: 'hit', from: b.src ? b.src.key : null, to: f.key, dmg, poison: true });
      if (f.hp <= 0) { this.kill(b.src && b.src.alive ? b.src : null, f); return; }
    }
    const regen = this.buffSum(f, 'regen');
    if (regen) this.heal(f, f.maxHp * regen * dt);
    // Tourbillon : frappe tous les ennemis autour à intervalle régulier.
    const spin = f.buffs.find((b) => b.spin);
    if (spin && this.time >= spin.next) {
      spin.next = this.time + spin.every;
      for (const o of this.fighters) {
        if (!o.alive || o.team === f.team || Math.hypot(o.x - f.x, o.y - f.y) > spin.radius + o.r) continue;
        const crit = Math.random() < f.crit;
        this.hit(f, o, f.damage * f.dmgMult * this.buffMult(f, 'damage') * spin.ratio * (crit ? Rules.CRIT_MULTIPLIER : 1), { crit, splash: true, ult: true });
      }
    }
  }

  // ---------- Style de combat (V2) : fuite, techniques ----------

  nearestEnemy(f, alive, within = Infinity) {
    let best = null;
    let bd = within;
    for (const o of alive) {
      if (o.team === f.team || !o.alive || o.inert || o.isCrystal) continue;
      const d = Math.hypot(o.x - f.x, o.y - f.y) - o.r - f.r;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  // Recule loin de `from` en glissant le long des murs plutôt que de s'y coincer.
  retreat(f, from, step) {
    const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
    const m = Rules.COMBAT_AI.wallMargin;
    let ax = f.x - from.x;
    let ay = f.y - from.y;
    const len = Math.hypot(ax, ay) || 1;
    ax /= len;
    ay /= len;
    // Poussée des murs proches
    let px = 0;
    let py = 0;
    if (f.x < m) px += (m - f.x) / m;
    if (f.x > ARENA.w - m) px -= (f.x - (ARENA.w - m)) / m;
    if (f.y < top + m) py += (top + m - f.y) / m;
    if (f.y > ARENA.h - m) py -= (f.y - (ARENA.h - m)) / m;
    let dx = ax + px * 1.6;
    let dy = ay + py * 1.6;
    if (Math.hypot(dx, dy) < 0.35) {
      // Coincé : on longe le mur, du côté qui ramène vers le centre de l'arène
      const cx = ARENA.w / 2 - f.x;
      const cy = (top + ARENA.h) / 2 - f.y;
      dx = -ay;
      dy = ax;
      if (dx * cx + dy * cy < 0) { dx = -dx; dy = -dy; }
    }
    const d = Math.hypot(dx, dy) || 1;
    f.x += (dx / d) * step;
    f.y += (dy / d) * step;
  }

  // Point d'arrivée d'un saut (roulade, clignement) : loin des ennemis, dans l'arène.
  escapeSpot(f, alive, dist) {
    const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = Math.max(f.r + 10, Math.min(ARENA.w - f.r - 10, f.x + Math.cos(a) * dist));
      const y = Math.max(top + f.r + 10, Math.min(ARENA.h - f.r - 10, f.y + Math.sin(a) * dist));
      let near = Infinity;
      for (const o of alive) if (o.team !== f.team && o.alive && !o.inert) near = Math.min(near, Math.hypot(o.x - x, o.y - y));
      if (near > bestScore) { bestScore = near; best = { x, y }; }
    }
    return best;
  }

  stun(target, duration) {
    target.stunUntil = Math.max(target.stunUntil, this.time + duration * (target.isBoss ? 0.5 : 1));
    target.stunKind = 'stun'; // étourdi (étoiles), pas gelé
  }

  techReady(f, id) {
    return (f.techCd[id] || 0) <= this.time;
  }

  techUsed(f, id, extra = {}) {
    const T = Rules.TECHNIQUES[id];
    if (T.cd) f.techCd[id] = this.time + T.cd;
    this.events.push(Object.assign({ t: 'tech', from: f.key, id }, extra));
  }

  useTechniques(f, best, alive) {
    const ratio = f.hp / f.maxHp;
    const dist = (o) => Math.hypot(o.x - f.x, o.y - f.y) - o.r - f.r;
    const enemiesWithin = (r) => alive.filter((o) => o.team !== f.team && o.alive && !o.inert && dist(o) <= r);
    for (const id of f.techs) {
      if (!this.techReady(f, id)) continue;
      if (id === 'roulade' && ratio < 0.7 && enemiesWithin(25).length) {
        const fx = f.x;
        const fy = f.y;
        const to = this.escapeSpot(f, alive, Rules.TECHNIQUES.roulade.dist);
        Object.assign(f, to);
        f.protectUntil = Math.max(f.protectUntil || 0, this.time + 0.35);
        this.techUsed(f, id, { fx: Math.round(fx), fy: Math.round(fy), x: Math.round(f.x), y: Math.round(f.y) });
      } else if (id === 'charge' && !this.immune(best, f) && dist(best) >= 120 && dist(best) <= 320) {
        const fx = f.x;
        const fy = f.y;
        const dx = best.x - f.x;
        const dy = best.y - f.y;
        const d = Math.hypot(dx, dy) || 1;
        const stop = best.r + f.r + 4;
        f.x = best.x - (dx / d) * stop;
        f.y = best.y - (dy / d) * stop;
        this.stun(best, 0.6);
        this.hit(f, best, f.damage * f.dmgMult * this.buffMult(f, 'damage') * 0.6, {});
        this.techUsed(f, id, { fx: Math.round(fx), fy: Math.round(fy), x: Math.round(f.x), y: Math.round(f.y), to: best.key });
      } else if (id === 'second_souffle' && !f.secondWindUsed && ratio < 0.25) {
        f.secondWindUsed = true;
        this.heal(f, f.maxHp * 0.25);
        this.techUsed(f, id);
      } else if (id === 'cri_guerre' && enemiesWithin(100).length >= 2) {
        this.addBuff(f, 'cri_guerre', 4, { taken: 0.75 });
        this.techUsed(f, id);
      } else if (id === 'tir_rapide' && dist(best) <= f.range) {
        this.addBuff(f, 'tir_rapide', 1.5, { attackSpeed: 2.5, noRecovery: true });
        f.cd = Math.min(f.cd, 0.1);
        this.techUsed(f, id);
      } else if (id === 'clignement' && enemiesWithin(70).length) {
        const fx = f.x;
        const fy = f.y;
        Object.assign(f, this.escapeSpot(f, alive, 170));
        this.techUsed(f, id, { fx: Math.round(fx), fy: Math.round(fy), x: Math.round(f.x), y: Math.round(f.y) });
      } else if (id === 'nova_givre' && enemiesWithin(90).length) {
        for (const o of enemiesWithin(130)) if (!o.isCrystal) this.addBuff(o, 'slow', 3, { speed: 0.5 });
        this.techUsed(f, id, { x: Math.round(f.x), y: Math.round(f.y), r: 130 });
      } else if (id === 'pas_ombre' && !this.immune(best, f) && dist(best) > f.range && dist(best) <= 320) {
        const fx = f.x;
        const fy = f.y;
        const dx = best.x - f.x;
        const dy = best.y - f.y;
        const d = Math.hypot(dx, dy) || 1;
        const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
        f.x = Math.max(f.r, Math.min(ARENA.w - f.r, best.x + (dx / d) * (best.r + f.r + 2)));
        f.y = Math.max(top + f.r, Math.min(ARENA.h - f.r, best.y + (dy / d) * (best.r + f.r + 2)));
        f.nextCrit = true;
        this.techUsed(f, id, { fx: Math.round(fx), fy: Math.round(fy), x: Math.round(f.x), y: Math.round(f.y) });
      } else if (id === 'priere_soin' && ratio < 0.5) {
        this.heal(f, f.maxHp * 0.2);
        this.techUsed(f, id);
      } else if (id === 'lumiere' && enemiesWithin(100).length) {
        for (const o of enemiesWithin(100)) this.stun(o, 0.8);
        this.techUsed(f, id, { x: Math.round(f.x), y: Math.round(f.y), r: 100 });
      }
    }
  }

  // Techniques qui modifient une attaque qui vient de toucher.
  attackTechniques(f, target) {
    if (f.techs.includes('coup_bouclier') && this.techReady(f, 'coup_bouclier')) {
      this.stun(target, 1);
      this.techUsed(f, 'coup_bouclier', { to: target.key });
    }
    if (f.techs.includes('fleche_recul') && this.techReady(f, 'fleche_recul') && !target.isBoss && !target.isCrystal && !target.inert
      && Math.hypot(target.x - f.x, target.y - f.y) < 130) {
      const dx = target.x - f.x;
      const dy = target.y - f.y;
      const d = Math.hypot(dx, dy) || 1;
      const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
      target.x = Math.max(target.r, Math.min(ARENA.w - target.r, target.x + (dx / d) * 90));
      target.y = Math.max(top + target.r, Math.min(ARENA.h - target.r, target.y + (dy / d) * 90));
      this.techUsed(f, 'fleche_recul', { to: target.key, x: Math.round(target.x), y: Math.round(target.y) });
    }
    if (f.techs.includes('lame_poison') && !target.isCrystal && !target.inert) {
      this.addBuff(target, 'poison', 4, { poison: 0.015, tick: this.time + 0.5, src: f });
    }
  }

  // ---------- Potions ----------

  triggerPotion(f, trigger) {
    const c = f.consumable && !f.potionUsed && Rules.CONSUMABLES[f.consumable];
    if (!c || c.trigger !== trigger) return;
    f.potionUsed = true;
    const e = c.effect;
    const ev = { t: 'potion', to: f.key, id: f.consumable };
    if (e.duration) {
      this.addBuff(f, 'potion_' + f.consumable, e.duration, {
        damage: e.damage, taken: e.taken, speed: e.speed, attackSpeed: e.attackSpeed, regen: e.regen, thorns: e.thorns, invisible: e.invisible,
      });
    }
    if (e.stamina && f.ult) f.stamina = Math.max(f.stamina, e.stamina);
    if (e.teleport) {
      ev.fx = Math.round(f.x);
      ev.fy = Math.round(f.y);
      this.teleportAway(f);
    }
    this.events.push(ev);
  }

  checkHpPotion(f) {
    if (!f.alive || !f.consumable || f.potionUsed) return;
    const ratio = f.hp / f.maxHp;
    if (ratio < 0.5) this.triggerPotion(f, 'hp50');
    if (ratio < 0.2) this.triggerPotion(f, 'hp20');
  }

  // Téléportation d'urgence : le point (parmi 30 tirés au hasard) le plus éloigné des ennemis.
  teleportAway(f) {
    const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
    const enemies = this.fighters.filter((o) => o.alive && o.team !== f.team);
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < 30; i++) {
      const p = { x: 40 + Math.random() * (ARENA.w - 80), y: top + 40 + Math.random() * (ARENA.h - top - 80) };
      const score = enemies.length ? Math.min(...enemies.map((o) => Math.hypot(o.x - p.x, o.y - p.y))) : Math.random();
      if (score > bestScore) { bestScore = score; best = p; }
    }
    f.x = best.x;
    f.y = best.y;
  }

  // ---------- Ultimes (arbre de compétences) ----------

  castUlt(f, target) {
    const U = Rules.ULTS[f.ult.id];
    const P = f.ult.enhanced ? U.plus : U.base;
    const ev = { t: 'ult', from: f.key, id: f.ult.id, enhanced: !!f.ult.enhanced, x: Math.round(f.x), y: Math.round(f.y) };
    const enemies = this.fighters.filter((o) => o.alive && o.team !== f.team);
    const allies = this.fighters.filter((o) => o.alive && o.team === f.team);
    const dmg = f.damage * f.dmgMult * this.buffMult(f, 'damage');
    const near = (a, b, r) => Math.hypot(a.x - b.x, a.y - b.y) <= r + (b.r || 0);
    switch (f.ult.id) {
      case 'rempart':
        this.addBuff(f, 'rempart', P.duration, { taken: P.taken });
        this.heal(f, f.maxHp * P.heal);
        if (P.allyHeal) {
          ev.targets = [];
          for (const a of allies) {
            if (a === f || !near(f, a, P.radius)) continue;
            this.heal(a, a.maxHp * P.allyHeal);
            this.addBuff(a, 'rempart', P.duration, { taken: P.allyTaken });
            ev.targets.push(a.key);
          }
          ev.r = P.radius;
        }
        break;
      case 'tourbillon':
        this.addBuff(f, 'tourbillon', P.duration, { spin: true, every: P.every, next: this.time, radius: P.radius, ratio: P.ratio, lifesteal: P.lifesteal });
        ev.r = P.radius;
        break;
      case 'perforante': {
        const top = this.mode === 'dungeon' ? DUNGEON_TOP : 0;
        const path = rayPath(f.x, f.y, target.x - f.x, target.y - f.y, P.bounces, { x0: 0, y0: top, x1: ARENA.w, y1: ARENA.h });
        for (let i = 1; i < path.length; i++) {
          for (const o of enemies) {
            if (o.alive && distToSegment(o, path[i - 1], path[i]) <= P.width / 2 + o.r) this.hit(f, o, dmg * P.ratio, { ult: true });
          }
        }
        ev.path = path.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
        ev.width = P.width;
        break;
      }
      case 'pluie':
        for (let i = 0; i < P.arrows; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * P.radius;
          this.zones.push({
            kind: 'arrow', owner: f, x: target.x + Math.cos(a) * r, y: target.y + Math.sin(a) * r, r: P.impact,
            t: 0.4 + (i / P.arrows) * P.duration, warn: 0.4, dmg: dmg * P.ratio,
          });
        }
        ev.tx = Math.round(target.x);
        ev.ty = Math.round(target.y);
        ev.r = P.radius;
        break;
      case 'meteore': {
        let pool = enemies.slice();
        for (let i = 0; i < P.count && pool.length; i++) {
          const spot = densestSpot(pool, P.radius);
          this.zones.push({ kind: 'meteor', owner: f, x: spot.x, y: spot.y, r: P.radius, t: P.warn, warn: P.warn, dmg: dmg * P.ratio });
          pool = pool.filter((o) => Math.hypot(o.x - spot.x, o.y - spot.y) > P.radius);
        }
        break;
      }
      case 'blizzard':
        ev.tx = Math.round(target.x);
        ev.ty = Math.round(target.y);
        ev.r = P.radius;
        for (const o of enemies) {
          if (!near(target, o, P.radius)) continue;
          this.hit(f, o, dmg * P.ratio, { splash: true, ult: true });
          // Les boss résistent : gel réduit de moitié.
          o.stunUntil = Math.max(o.stunUntil, this.time + P.stun * (o.isBoss ? 0.5 : 1));
          o.stunKind = 'frozen';
        }
        break;
      case 'execution': {
        const victims = enemies.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, P.targets);
        ev.hops = [];
        for (const v of victims) {
          if (!v.alive) continue;
          const side = f.x <= v.x ? -1 : 1;
          ev.hops.push({ fx: Math.round(f.x), fy: Math.round(f.y), x: Math.round(v.x + side * (v.r + f.r)), y: Math.round(v.y), to: v.key });
          f.x = v.x + side * (v.r + f.r);
          f.y = v.y;
          this.hit(f, v, dmg * P.ratio, { crit: true, ult: true });
          if (!f.alive) break;
        }
        break;
      }
      case 'poison':
        this.zones.push({ kind: 'poison', owner: f, x: f.x, y: f.y, r: P.radius, t: P.duration, life: P.duration, tick: 0, dps: dmg * P.ratio, follow: P.follow });
        ev.r = P.radius;
        break;
      case 'priere':
        this.heal(f, f.maxHp * P.self);
        ev.targets = [f.key];
        for (const a of allies) {
          if (a === f || !near(f, a, P.radius)) continue;
          this.heal(a, a.maxHp * P.ally);
          if (P.duration) this.addBuff(a, 'priere', P.duration, { taken: P.taken });
          ev.targets.push(a.key);
        }
        if (P.duration) this.addBuff(f, 'priere', P.duration, { taken: P.taken });
        break;
      case 'chatiment': {
        const victims = enemies.slice().sort((a, b) => Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y)).slice(0, P.targets);
        ev.targets = victims.map((v) => v.key);
        for (const v of victims) {
          this.hit(f, v, dmg * P.ratio, { ult: true });
          if (P.stun) { v.stunUntil = Math.max(v.stunUntil, this.time + P.stun * (v.isBoss ? 0.5 : 1)); v.stunKind = 'stun'; }
        }
        break;
      }
      default:
    }
    this.events.push(ev);
  }

  // Zones des ultimes : impacts différés (météores, pluie de flèches) et nuage de poison.
  updateZones(dt) {
    for (const z of this.zones) {
      z.t -= dt;
      if (z.kind === 'poison') {
        if (z.follow && z.owner.alive) { z.x = z.owner.x; z.y = z.owner.y; }
        z.tick -= dt;
        if (z.tick > 0) continue;
        z.tick += 0.5;
        for (const o of this.fighters) {
          if (o.alive && o.team !== z.owner.team && Math.hypot(o.x - z.x, o.y - z.y) <= z.r + o.r) this.hit(z.owner, o, z.dps * 0.5, { splash: true, ult: true });
        }
      } else if (z.t <= 0) {
        this.events.push({ t: 'zoneHit', kind: z.kind, x: Math.round(z.x), y: Math.round(z.y), r: z.r });
        for (const o of this.fighters) {
          if (o.alive && o.team !== z.owner.team && Math.hypot(o.x - z.x, o.y - z.y) <= z.r + o.r) this.hit(z.owner, o, z.dmg, { splash: true, ult: true });
        }
      }
    }
    this.zones = this.zones.filter((z) => z.t > 0);
  }

  // ---------- Événements ----------

  inFog(f) {
    return this.fogs.some((z) => z.a > 0.35 && Math.hypot(f.x - z.x, f.y - z.y) < z.r);
  }

  updateEvent(dt, alive) {
    if (this.event === 'fog') {
      this.nextFog -= dt;
      if (this.nextFog <= 0 && this.fogs.length < FOG_MAX) {
        this.nextFog = FOG_EVERY;
        this.fogs.push({ x: 100 + Math.random() * (ARENA.w - 200), y: 90 + Math.random() * (ARENA.h - 180), r: 130 + Math.random() * 90, age: 0 });
      }
      for (const z of this.fogs) {
        z.age += dt;
        // apparition 1 s, disparition progressive sur les 3 dernières secondes
        z.a = Math.max(0, Math.min(1, z.age / 1, (FOG_LIFE - z.age) / 3));
      }
      this.fogs = this.fogs.filter((z) => z.age < FOG_LIFE);
    } else if (this.event === 'meteors') {
      this.nextMeteor -= dt;
      if (this.nextMeteor <= 0) {
        this.nextMeteor = METEOR_EVERY;
        // Souvent près d'un combattant (plus spectaculaire), sinon au hasard.
        const near = alive.length && Math.random() < 0.6 ? alive[Math.floor(Math.random() * alive.length)] : null;
        const x = near ? near.x + (Math.random() - 0.5) * 120 : 80 + Math.random() * (ARENA.w - 160);
        const y = near ? near.y + (Math.random() - 0.5) * 120 : 80 + Math.random() * (ARENA.h - 160);
        this.meteors.push({ x: Math.max(30, Math.min(ARENA.w - 30, x)), y: Math.max(30, Math.min(ARENA.h - 30, y)), r: METEOR_RADIUS, t: METEOR_FALL });
      }
      for (const m of this.meteors) {
        m.t -= dt;
        if (m.t <= 0) this.meteorImpact(m);
      }
      this.meteors = this.meteors.filter((m) => m.t > 0);
    }
  }

  meteorImpact(m) {
    this.events.push({ t: 'meteor', x: Math.round(m.x), y: Math.round(m.y), r: m.r });
    for (const f of this.fighters) {
      if (!f.alive || Math.hypot(f.x - m.x, f.y - m.y) > m.r) continue;
      const dmg = Math.round(METEOR_DAMAGE.flat + f.maxHp * METEOR_DAMAGE.ratio);
      const aliveCount = this.fighters.filter((x) => x.alive).length;
      // Comme la zone, un météore ne peut pas tuer le dernier survivant.
      if (f.hp - dmg <= 0 && aliveCount <= 1) continue;
      f.hp -= dmg;
      this.events.push({ t: 'hit', from: null, to: f.key, dmg, meteor: true });
      if (f.hp <= 0) this.kill(null, f);
    }
  }

  attack(attacker, target) {
    const proj = attacker.projectile || undefined;
    // Feu follet d'Ether : il explose au contact
    if (attacker.kamikaze) {
      const K = attacker.kamikaze;
      this.events.push({ t: 'slam', kind: 'wispboom', x: Math.round(attacker.x), y: Math.round(attacker.y), r: K.r });
      for (const o of this.fighters) if (o.alive && o.team !== attacker.team && Math.hypot(o.x - attacker.x, o.y - attacker.y) <= K.r + o.r) this.hit(attacker, o, attacker.damage, { splash: true });
      attacker.alive = false;
      attacker.hp = 0;
      this.events.push({ t: 'vanish', to: attacker.key });
      return;
    }
    // La précision de l'attaquant réduit l'esquive de la cible.
    if (Math.random() < target.dodge * (1 - attacker.precision)) {
      this.events.push({ t: 'dodge', from: attacker.key, to: target.key, proj });
      // Ether : riposte aussitôt après une esquive
      if (target.counter && target.alive && Math.random() < target.counter) { target.cd = Math.min(target.cd, 0.05); this.events.push({ t: 'counter', from: target.key, to: attacker.key }); }
      return;
    }
    const crit = attacker.nextCrit || Math.random() < attacker.crit;
    attacker.nextCrit = false;
    const raw = attacker.damage * attacker.dmgMult * this.buffMult(attacker, 'damage') * (0.85 + Math.random() * 0.3) * (crit ? Rules.CRIT_MULTIPLIER : 1);
    const tx = target.x;
    const ty = target.y;
    this.hit(attacker, target, raw, { crit, proj });
    if (attacker.grab && target.alive) this.stun(target, attacker.grab); // main spectrale : elle agrippe
    if (attacker.techs.length && target.alive) this.attackTechniques(attacker, target);
    // Monstres venimeux (rat, gobelin violet) : chaque coup qui touche empoisonne (sans cumul, la durée repart).
    if (attacker.poison && target.alive && !target.isCrystal && !target.inert) {
      this.addBuff(target, 'poison', attacker.poison.duration, { poison: attacker.poison.dot, tick: this.time + 0.5, src: attacker });
    }
    // Mage : explosion autour de la cible. Troll : son coup de massue balaie les combattants proches.
    const splash = attacker.aoeRadius
      ? { r: attacker.aoeRadius, ratio: attacker.aoeRatio }
      : attacker.cleave ? { r: attacker.cleave.r, ratio: attacker.cleave.ratio } : null;
    if (splash) {
      this.events.push({ t: 'aoe', from: attacker.key, x: Math.round(tx), y: Math.round(ty), r: splash.r, cleave: attacker.cleave ? true : undefined });
      for (const o of this.fighters) {
        if (!o.alive || o === target || o.team === attacker.team) continue;
        if (Math.hypot(o.x - tx, o.y - ty) <= splash.r) {
          this.hit(attacker, o, raw * splash.ratio, { crit, splash: true });
        }
      }
    }
  }

  // Applique des dégâts (après défense), puis vol de vie et épines.
  hit(attacker, target, raw, opts = {}) {
    if (!target.alive || this.immune(target, attacker)) return;
    if (target.isCrystal && this.clans && this.clans.overtime) raw *= Rules.CLANS.overtimeMult; // mort subite
    if (target.guarded) raw *= target.guardMult || Rules.MIMIC.copies.guard; // Mimic protégé par ses copies, Daedra par ses portails
    if (target.dazedUntil > this.time) raw *= Rules.LILITH.illusions.dazedTaken; // Lilith étourdie
    if (attacker.antidote && target.isBoss && this.mode === 'worldboss') raw *= Rules.LORE.antidote.damage; // antidote de l'Archiviste
    if (target.isBoss && this.mode === 'worldboss') raw *= this.worldCrowd || 1; // coup de pouce selon le nombre de joueurs
    const dmg = Math.max(1, Math.round(raw * (1 - target.reduction) * this.buffMult(target, 'taken')));
    target.hp -= dmg;
    attacker.dealt += dmg;
    if (target.isBoss) attacker.bossHit = (attacker.bossHit || 0) + Math.min(dmg, Math.max(0, target.hp + dmg)); // (World Boss : dégâts réels au boss)
    // Riposte : un joueur au corps à corps touché par le tir d'un autre joueur fonce sur le tireur (COMBAT_AI.retaliate).
    const RT = Rules.COMBAT_AI.retaliate;
    if (attacker.kind === 'player' && target.kind === 'player' && attacker.range >= RT.minRange && target.range < RT.minRange) {
      target.provokedBy = attacker.key;
      target.provokedUntil = this.time + RT.time;
    }
    this.events.push({ t: 'hit', from: attacker.key, to: target.key, dmg, crit: !!opts.crit, proj: opts.proj, splash: opts.splash || undefined, ult: opts.ult || undefined });
    const lifesteal = attacker.lifesteal + this.buffSum(attacker, 'lifesteal');
    if (lifesteal && attacker.alive) this.heal(attacker, dmg * lifesteal);
    if (target.hp <= 0) this.kill(attacker, target);
    else this.checkHpPotion(target);
    // Épines : une partie des dégâts reçus est renvoyée à l'attaquant.
    const reflected = Math.round(dmg * (target.thorns + this.buffSum(target, 'thorns')));
    if (reflected >= 1 && attacker.alive && !this.immune(attacker, target)) {
      if (attacker.isBoss) target.bossHit = (target.bossHit || 0) + Math.min(reflected, Math.max(0, attacker.hp)); // épines renvoyées au boss
      attacker.hp -= reflected;
      target.dealt += reflected;
      this.events.push({ t: 'thorns', from: target.key, to: attacker.key, dmg: reflected });
      if (attacker.hp <= 0) this.kill(target, attacker);
    }
  }

  heal(f, amount) {
    if (!f.alive || amount <= 0) return;
    if (this.healTaken && this.healTaken !== 1 && f.team === HEROES) amount *= this.healTaken; // défis ultimes
    const before = f.hp;
    f.hp = Math.min(f.maxHp, f.hp + amount);
    f.healAcc += f.hp - before;
    if (f.healAcc >= 4) {
      this.events.push({ t: 'heal', to: f.key, amount: Math.round(f.healAcc) });
      f.healAcc = 0;
    }
  }

  kill(killer, victim) {
    if (!victim.alive) return;
    // Relique « Plume de phénix » (Expédition) : une vie en plus.
    if (victim.extraLives > 0) {
      victim.extraLives -= 1;
      if (this.dungeon) this.dungeon.spentLives = (this.dungeon.spentLives || 0) + 1; // la plume utilisée disparaît des reliques affichées
      victim.hp = Math.max(1, Math.round(victim.maxHp * (victim.reviveRatio || 0.5)));
      victim.stunUntil = 0;
      this.events.push({ t: 'revive', to: victim.key });
      return;
    }
    // Plume de phénix : renaît une fois au lieu de tomber.
    const potion = victim.consumable && !victim.potionUsed && Rules.CONSUMABLES[victim.consumable];
    if (potion && potion.trigger === 'death') {
      victim.potionUsed = true;
      victim.hp = Math.max(1, Math.round(victim.maxHp * potion.effect.revive));
      this.events.push({ t: 'potion', to: victim.key, id: victim.consumable });
      return;
    }
    victim.alive = false;
    victim.hp = 0;
    victim.diedAt = this.time;
    if (this.dungeon) victim.diedRoom = this.dungeon.room;
    this.events.push({ t: 'kill', from: killer ? killer.key : null, to: victim.key });
    victim.deaths = (victim.deaths || 0) + 1; // (historique ; en Guerre des clans, allonge aussi l'attente)
    if (this.clans && !victim.isCrystal) {
      // Chaque mort allonge l'attente avant de revenir (5 s, 10 s, 15 s… 30 s au plus).
      victim.respawnAt = this.time + Rules.clanRespawnDelay(victim.deaths);
      if (killer && killer.team !== victim.team && this.clans.kills[killer.team] !== undefined) this.clans.kills[killer.team] += 1;
    }
    if (this.koth) {
      victim.respawnAt = this.time + Rules.KOTH.respawn;
      if (killer && killer.team !== victim.team) killer.score += Rules.KOTH.points.kill;
    }
    if (victim === this.boss) this.events.push({ t: 'bossDown', x: Math.round(victim.x), y: Math.round(victim.y), boss: victim.bossId });
    // Cocon de Maexxna brisé : le héros est libéré.
    if (victim.kind === 'cocon' && victim.holds) {
      const held = this.players.find((p) => p.key === victim.holds);
      if (held && held.cocooned === victim.key) { held.cocooned = null; if (held.alive) this.events.push({ t: 'freed', to: held.key }); }
    }
    // Main spectrale détruite : Ether redevient tangible plus tôt.
    if (victim.kind === 'main' && this.boss && this.boss.stage && this.boss.stage.kind === 'intangible') {
      this.boss.stage.until -= Rules.ETHER.intangible.shorten;
      this.events.push({ t: 'handDown', x: Math.round(victim.x), y: Math.round(victim.y) });
    }
    if (victim.illusion) this.events.push({ t: 'illusionPop', x: Math.round(victim.x), y: Math.round(victim.y) });
    // Flammèche abattue pendant l'envol : le dragon brûle et devra se poser plus tôt.
    if (victim.kind === 'flammeche' && this.boss && this.boss.alive && this.boss.flying && this.boss.stage) {
      const S = Rules.BOSSES.dragon.sprites;
      this.boss.hp = Math.max(1, this.boss.hp - this.boss.maxHp * S.burn);
      if (!this.boss.stage.landing) this.boss.stage.until -= S.shorten;
      this.events.push({ t: 'spriteDown', x: Math.round(victim.x), y: Math.round(victim.y), to: 'boss' });
    }
    if (!killer) return;
    killer.kills += 1;
    // Combattants abattus (ni monstre, ni cristal) : ceux qui comptent au classement des kills
    if (victim.kind === 'player' && killer.kind === 'player') killer.playerKills = (killer.playerKills || 0) + 1;
    if (killer.techs.includes('frenesie') && killer.alive) {
      this.addBuff(killer, 'frenesie', 5, { attackSpeed: 1.4 });
      this.events.push({ t: 'tech', from: killer.key, id: 'frenesie' });
    }
    // Récompenses de kill et séries : seulement en Battle Royale (les monstres ne rapportent rien en eux-mêmes).
    if (this.mode !== 'br') return;
    this.emit('kill', killer, victim);
    // Séries : premier kill, double / triple kill (enchaînés en moins de STREAK_WINDOW s), massacre.
    if (!this.firstBlood) {
      this.firstBlood = true;
      this.streak(killer, 'firstblood');
    }
    killer.chain = this.time - killer.lastKillAt <= Rules.STREAK_WINDOW ? killer.chain + 1 : 1;
    killer.lastKillAt = this.time;
    if (killer.chain === 2) this.streak(killer, 'double');
    else if (killer.chain === 3) this.streak(killer, 'triple');
    if (killer.kills === Rules.MASSACRE_KILLS) this.streak(killer, 'massacre');
  }

  streak(fighter, kind) {
    this.events.push({ t: 'streak', kind, to: fighter.key });
    this.emit('streak', fighter, kind);
  }

  finish(winner) {
    this.stopLoop();
    this.phase = 'ended';
    const koth = this.mode === 'koth';
    const ranking = [...this.fighters].sort((a, b) => {
      if (a === winner) return -1;
      if (b === winner) return 1;
      if (koth) return Math.floor(b.score) - Math.floor(a.score) || b.kills - a.kills;
      return (b.diedAt || 0) - (a.diedAt || 0);
    });
    const score = (f) => (koth ? { score: Math.floor(f.score) } : {});
    this.result = {
      mode: koth ? 'koth' : 'br',
      winner: winner ? { key: winner.key, name: winner.name, kills: winner.kills, ...score(winner) } : null,
      ranking: ranking.map((f, i) => ({ rank: i + 1, key: f.key, name: f.name, kills: f.kills, ...score(f) })),
      duration: Math.round(this.time),
    };
    if (winner) this.events.push({ t: 'win', to: winner.key });
    this.emit('end', winner, this.fighters);
    this.changed();
  }

  // Fin d'un mode coopératif : tout le monde gagne (ou perd) ensemble.
  finishCoop(victory) {
    this.stopLoop();
    this.phase = 'ended';
    const ranking = [...this.players].sort((a, b) => b.dealt - a.dealt);
    this.result = {
      mode: this.mode,
      victory,
      ranking: ranking.map((f, i) => ({ rank: i + 1, key: f.key, name: f.name, kills: f.kills, dealt: Math.round(f.dealt), alive: f.alive })),
      duration: Math.round(this.time),
    };
    if (this.solo) {
      this.result.solo = this.solo.kind;
      if (this.abandoned) this.result.abandoned = true;
      if (this.solo.training) this.result.training = true; // entraînement : rien n'est gagné
    }
    if (this.mode === 'rush') {
      const r = this.rush;
      this.result.boss = { id: this.boss.bossId, name: this.boss.name, hp: Math.max(0, Math.round(this.boss.hp)), maxHp: this.boss.maxHp };
      this.result.rush = { killed: r.killed, round: r.round, defeated: [...r.defeated], boons: [...r.boons], mult: Math.round(r.mult * 1000) / 1000 };
      this.result.victory = r.killed > 0;
      this.result.reward = Rules.rushReward(r.killed);
    } else if (this.mode === 'worldboss') {
      const b = this.boss;
      const endHp = Math.max(0, Math.round(b.hp));
      this.result.boss = { id: b.bossId, name: b.name, hp: endHp, maxHp: b.maxHp };
      this.result.world = { startHp: this.worldStartHp, endHp, dealt: Math.max(0, this.worldStartHp - endHp), maxHp: b.maxHp, defeated: endHp <= 0 };
      this.result.ranking = [...this.players].sort((x, y) => (y.bossHit || 0) - (x.bossHit || 0)).map((f, i) => ({ rank: i + 1, key: f.key, name: f.name, dealt: Math.round(f.bossHit || 0), alive: f.alive }));
      this.result.reward = { ...Rules.WORLD_BOSS.reward };
      this.result.taunt = Rules.loreTaunt(endHp <= 0 ? 'down' : this.players.some((p) => p.alive) ? 'lose' : 'win'); // dernier mot de GROKK.EXE
      this.emit('worldBossEnd', this.result, this.players);
      this.changed();
      return;
    } else if (this.mode === 'boss') {
      this.result.boss = { id: this.boss.bossId, name: this.boss.name, hp: Math.max(0, Math.round(this.boss.hp)), maxHp: this.boss.maxHp };
      this.result.reward = victory ? Rules.raidReward(this.boss.bossId, this.bossDiff) : null;
      if (!this.solo) this.result.difficulty = this.bossDiff;
      if (this.solo) {
        const D = Rules.BOSS_CHALLENGE[this.solo.difficulty] || Rules.BOSS_CHALLENGE.normal;
        this.result.difficulty = this.solo.difficulty;
        this.result.reward = victory ? { ...D.reward } : null;
      }
    } else if (this.solo) {
      const d = this.dungeon;
      this.result.room = d.room;
      this.result.depth = d.cleared;
      this.result.relics = [...d.relics];
      this.result.keys = d.keys;
      this.result.reward = Rules.expeditionReward(d.cleared, d.rewardMult);
      if (d.rewardMult !== 1) this.result.rewardMult = Math.round(d.rewardMult * 1000) / 1000;
    } else {
      this.result.room = this.dungeon.room;
      this.result.reward = Rules.dungeonReward(this.dungeon.room, this.dungeon.rewardMult);
      if (this.dungeon.rewardMult !== 1) this.result.rewardMult = Math.round(this.dungeon.rewardMult * 1000) / 1000;
    }
    this.emit('coopEnd', this.result, this.players);
    this.changed();
  }

  frame() {
    const d = this.dungeon;
    // Dans le donjon, les aventuriers tombés dans une salle précédente ne sont plus affichés.
    const shown = d ? this.fighters.filter((f) => f.team !== HEROES || f.alive || f.diedRoom === d.room) : this.fighters;
    const b = this.boss;
    return {
      phase: this.phase,
      mode: this.mode,
      time: Math.round(this.time * 100) / 100,
      arena: ARENA,
      storm: this.phase !== 'battle' ? null : this.mode === 'br' ? this.storm() : this.tourney && this.tourney.stage === 'fight' ? this.tourneyStorm() : null,
      event: this.event || null,
      fogs: (this.fogs || []).map((z) => ({ x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r), a: Math.round(z.a * 100) / 100 })),
      meteors: (this.meteors || []).map((m) => ({ x: Math.round(m.x), y: Math.round(m.y), r: m.r, p: Math.round((1 - m.t / METEOR_FALL) * 100) / 100 })),
      boss: b ? {
        diff: this.mode === 'boss' && !this.solo ? this.bossDiff : undefined, // difficulté votée (Combat de Boss multijoueur)
        key: b.key, id: b.bossId, name: b.name, hp: Math.max(0, Math.round(b.hp)), maxHp: b.maxHp, phase: b.phase, enraged: b.enraged, alive: b.alive,
        flying: b.flying || undefined, away: b.away || undefined, shielded: b.shielded || undefined,
        guarded: b.guarded || undefined, leaping: b.leaping || undefined,
        intangible: b.intangible || undefined, vanish: b.vanish ? true : undefined, dazed: b.dazedUntil > this.time || undefined,
        shuffleIn: b.shuffleAt ? Math.round((b.shuffleAt - this.time) * 10) / 10 : undefined,
        // Liche : prochain gel (secondes) ; nombre de héros gelés
        freezeIn: b.ice ? Math.max(0, Math.round((b.ice.next - this.time) * 10) / 10) : undefined,
        // Compte à rebours de l'étape en cours (vol, nid), pour la barre du boss
        timer: b.stage && b.stage.until > this.time ? { kind: b.stage.kind, left: Math.round((b.stage.until - this.time) * 10) / 10 } : undefined,
      } : null,
      slams: this.slams.filter((s) => !(s.delay > 0)).map((s) => ({
        kind: s.kind, x: Math.round(s.x), y: Math.round(s.y), r: s.r, p: Math.round((1 - s.t / s.warn) * 100) / 100, w: s.warn,
        fx: s.fx != null ? Math.round(s.fx) : undefined, fy: s.fy != null ? Math.round(s.fy) : undefined, loot: s.loot,
        tx: s.tx != null ? Math.round(s.tx) : undefined, ty: s.ty != null ? Math.round(s.ty) : undefined, w: s.w,
        a: s.angle !== undefined ? Math.round(s.angle * 1000) / 1000 : undefined, half: s.half, band: s.band,
      })),
      // Murs de feu de Daedra (segments ou cercles), secondes restantes
      walls: this.firewalls && this.firewalls.length ? this.firewalls.map((w) => (w.ring
        ? { id: w.id, ring: true, x: Math.round(w.x), y: Math.round(w.y), r: w.r, w: w.w, left: Math.round((w.until - this.time) * 10) / 10 }
        : { id: w.id, x1: Math.round(w.x1), y1: Math.round(w.y1), x2: Math.round(w.x2), y2: Math.round(w.y2), w: w.w, left: Math.round((w.until - this.time) * 10) / 10 })) : undefined,
      party: this.party ? party.view(this.party) : null,
      ptour: this.mode === 'partytour' ? this.partyTourView() : undefined,
      gold: this.gold ? {
        chests: this.gold.chests.map((c) => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y), fall: Math.max(0, Math.round((c.land - this.time) * 100) / 100) })),
        items: this.gold.items.map((c) => ({ id: c.id, kind: c.kind, x: Math.round(c.x), y: Math.round(c.y), fall: Math.max(0, Math.round((c.land - this.time) * 100) / 100) })),
        jackpot: this.gold.jackpot,
        left: Math.max(0, Math.round((Rules.GOLD.duration - this.time) * 10) / 10),
        rain: Math.round(this.goldRain()),
      } : null,
      clans: this.clans ? {
        crystals: Object.fromEntries(['rouge', 'bleu'].map((c) => {
          const x = this.clans.crystals[c];
          return [c, { key: x.key, hp: Math.max(0, Math.round(x.hp)), maxHp: x.maxHp, x: Math.round(x.x), y: Math.round(x.y) }];
        })),
        kills: this.clans.kills,
        overtime: this.clans.overtime,
        left: Math.max(0, Math.round((Rules.CLANS.duration - this.time) * 10) / 10),
        mult: this.clans.mult,
      } : null,
      // Tournoi : étape (arbre, match, vainqueur du match) ; l'arbre complet passe par la file (publicQueue)
      tourney: this.tourney ? {
        stage: this.tourney.stage, match: this.tourney.match ? this.tourney.match.id : null,
        left: this.tourney.stage === 'fight'
          ? Math.max(0, Math.round((Rules.TOURNEY.maxDuration - (this.time - this.tourney.matchStart)) * 10) / 10)
          : Math.max(0, Math.round((this.tourney.stageLen - this.tourney.stageT) * 10) / 10),
        last: this.tourney.last,
      } : null,
      koth: this.koth ? {
        hill: { x: Math.round(this.koth.hill.x), y: Math.round(this.koth.hill.y), r: this.koth.hill.r },
        next: this.koth.next ? { x: Math.round(this.koth.next.x), y: Math.round(this.koth.next.y) } : null,
        moveIn: Math.round((this.koth.moveAt - this.time) * 10) / 10,
        left: Math.max(0, Math.round((Rules.KOTH.duration - this.time) * 10) / 10),
        king: this.koth.king,
      } : null,
      dungeon: d ? {
        room: d.room, stage: d.stage, stageT: Math.round(d.stageT * 100) / 100, enraged: d.enraged,
        poll: d.poll ? { options: this.pollCounts(), left: Math.max(0, Math.round((Rules.DUNGEON_POLL.duration - d.stageT) * 10) / 10) } : null,
        boons: d.boons, monsterMult: d.monsterMult, rewardMult: d.rewardMult,
        cleared: this.solo ? d.cleared : undefined,
        relics: this.solo ? this.activeRelics() : undefined,
        relicChoice: d.relicChoice ? { options: d.relicChoice, left: Math.max(0, Math.round((Rules.EXPEDITION.relicTimeout - d.stageT) * 10) / 10) } : undefined,
      } : null,
      solo: this.soloInfo(),
      webs: this.webs && this.webs.length ? this.webs.map((w) => ({ id: w.id, x: Math.round(w.x), y: Math.round(w.y), r: w.r, left: Math.round((w.until - this.time) * 10) / 10 })) : undefined,
      rush: this.rush ? {
        round: this.rush.round, killed: this.rush.killed, stage: this.rush.stage, stageT: Math.round(this.rush.stageT * 100) / 100,
        mult: Math.round(this.rush.mult * 1000) / 1000, boons: this.rush.boons, defeated: this.rush.defeated,
        poll: this.rush.poll ? { options: this.pollCounts(), left: Math.max(0, Math.round((Rules.RUSH.poll.duration - this.rush.stageT) * 10) / 10) } : null,
      } : null,
      zones: (this.zones || []).map((z) => ({
        kind: z.kind, x: Math.round(z.x), y: Math.round(z.y), r: z.r,
        p: z.kind === 'poison' ? Math.round((z.t / z.life) * 100) / 100 : Math.round((1 - z.t / z.warn) * 100) / 100,
      })),
      fighters: shown.map((f) => ({
        key: f.key, name: f.name, title: f.title, cls: f.cls, look: f.look, app: f.app, level: f.level,
        kind: f.kind, elite: f.elite || undefined, clone: f.clone || undefined, r: f.r, scale: f.scale, clan: f.clan || undefined, boost: f.boost || undefined,
        hidden: this.event === 'fog' && f.alive && this.inFog(f),
        x: Math.round(f.x), y: Math.round(f.y),
        hp: Math.max(0, Math.round(f.hp)), maxHp: f.maxHp,
        alive: f.alive, kills: f.kills, target: f.targetKey,
        spec: f.spec || undefined,
        ult: f.ult ? f.ult.id : undefined,
        st: f.ult ? Math.round(f.stamina * 100) / 100 : undefined, // barre de stamina (0 à 1)
        potion: f.consumable && !f.potionUsed ? f.consumable : undefined,
        score: this.koth && f.score !== undefined ? Math.floor(f.score) : undefined, // Roi de la Colline
        gold: this.gold ? f.goldGot : undefined, // Ruée vers l'or
        chests: this.gold ? f.chestsGot : undefined,
        respawn: !f.alive && f.respawnAt != null ? Math.max(0, Math.round((f.respawnAt - this.time) * 10) / 10) : undefined,
        protect: f.protectUntil > this.time || undefined,
        ice: f.iceUntil > this.time ? Math.round((f.iceUntil - this.time) * 10) / 10 : undefined, // gelé par la Liche (secondes restantes)
        cocooned: f.cocooned ? true : undefined,
        pet: f.pet || undefined, // familier qui suit le héros (cosmétique)
        fx: fxOf(f, this.time),
      })),
      events: this.events,
    };
  }
}

// Un combattant est-il dans la zone d'une attaque annoncée ? (cercle, ou cône pour le souffle du Dragon)
function inSlam(s, f) {
  const dx = f.x - s.x;
  const dy = f.y - s.y;
  const dist = Math.hypot(dx, dy);
  if (s.line) return distToSegment(f, { x: s.x, y: s.y }, { x: s.tx, y: s.ty }) <= s.w / 2 + f.r;
  if (s.band) return Math.abs(dist - s.r) <= s.band / 2 + f.r; // anneau (cercle infernal)
  if (s.kind !== 'cone' && !s.cone) return dist <= s.r;
  if (dist > s.r + f.r) return false;
  let diff = Math.abs(Math.atan2(dy, dx) - s.angle);
  if (diff > Math.PI) diff = 2 * Math.PI - diff;
  return dist < f.r * 2 || diff <= s.half;
}

// Distance de recul d'un combattant : celle de sa classe, ajustée par sa tactique (posture, réglage perso).
function kiteFor(p, combat) {
  const t = p.tactics || {};
  if (t.stance === 'agressif') return 0;
  const max = Rules.tacticsKiteMax(p.cls);
  let kite = combat.kite || 0;
  if (max && t.kite !== null && t.kite !== undefined && Number.isFinite(Number(t.kite))) kite = Math.max(0, Math.min(max, Number(t.kite)));
  if (t.stance === 'prudent' && max) kite = Math.min(max, Math.round((kite || 60) * Rules.COMBAT_AI.prudentKite));
  return kite;
}

// Combattant avec les valeurs par défaut.
function fighter(fields) {
  return Object.assign({
    title: null, app: null, cls: null, look: {}, level: 1, userId: null,
    x: 0, y: 0, r: RADIUS, scale: 1, elite: false,
    reduction: 0, dodge: 0, crit: 0, lifesteal: 0, precision: 0, thorns: 0,
    range: 40, taunt: 1, kite: 0, hunter: false, regen: 0, projectile: null, poison: null, aoeRadius: 0, aoeRatio: 0, cleave: false,
    cd: 0, dmgMult: 1, targetKey: null, alive: true, kills: 0, dealt: 0, taken: 0, bossDealt: 0, hillTime: 0,
    chain: 0, lastKillAt: -Infinity, healAcc: 0, diedAt: null, diedRoom: null,
    spec: null, ult: null, staminaTime: 0, stamina: 0, consumable: null, potionUsed: false, started: false, engaged: false,
    buffs: [], stunUntil: 0, iceUntil: 0, cocooned: null,
    stance: 'equilibre', targetPref: 'proche', recovery: 0, recoverUntil: 0,
    techs: [], techCd: {}, nextCrit: false, secondWindUsed: false,
  }, fields);
}

// Effets visibles d'un combattant (pour l'affichage) : potions, ultimes, gel, invisibilité.
function fxOf(f, time) {
  if (!f.alive) return undefined;
  const fx = f.buffs.filter((b) => !b.boon && !b.relic).map((b) => b.kind); // les bonus de sondage s'affichent dans le bandeau du donjon
  if (time < f.stunUntil) fx.push(f.stunKind || 'frozen');
  if (time < f.iceUntil) fx.push('iceblock');
  if (f.buffs.some((b) => b.invisible)) fx.push('invisible');
  return fx.length ? fx : undefined;
}

// Trajectoire d'une flèche qui part de (x, y) dans la direction (dx, dy) jusqu'au bord, avec `bounces` rebonds.
function rayPath(x, y, dx, dy, bounces, b) {
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const pts = [{ x, y }];
  for (let i = 0; i <= bounces; i++) {
    const tx = dx > 0 ? (b.x1 - x) / dx : dx < 0 ? (b.x0 - x) / dx : Infinity;
    const ty = dy > 0 ? (b.y1 - y) / dy : dy < 0 ? (b.y0 - y) / dy : Infinity;
    const t = Math.min(tx, ty);
    x += dx * t;
    y += dy * t;
    pts.push({ x, y });
    if (tx < ty) dx = -dx; else dy = -dy;
  }
  return pts;
}

// Distance d'un point au segment [a, b].
function distToSegment(p, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const l2 = vx * vx + vy * vy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

// Point où sont regroupés le plus de combattants (cible du rocher du Troll).
function densestSpot(list, radius) {
  let best = list[0];
  let bestCount = -1;
  for (const a of list) {
    const count = list.filter((b) => Math.hypot(a.x - b.x, a.y - b.y) <= radius).length;
    if (count > bestCount) { bestCount = count; best = a; }
  }
  return { x: best.x, y: best.y };
}

function spawnPositions(n, rect = { x0: 60, y0: 60, x1: ARENA.w - 60, y1: ARENA.h - 60 }) {
  const w = rect.x1 - rect.x0;
  const h = rect.y1 - rect.y0;
  const minDist = Math.max(34, Math.min(140, Math.sqrt((w * h) / Math.max(1, n)) * 0.6));
  const out = [];
  for (let i = 0; i < n; i++) {
    let p;
    for (let tries = 0; tries < 60; tries++) {
      p = { x: rect.x0 + Math.random() * w, y: rect.y0 + Math.random() * h };
      if (out.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= minDist)) break;
    }
    out.push(p);
  }
  return out;
}

module.exports = { Battle, ARENA };

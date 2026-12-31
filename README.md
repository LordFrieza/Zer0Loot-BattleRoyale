# ⚔️ Zer0Loot Battle Royale

Mini-jeu web relié au chat Twitch de [twitch.tv/zer0loot](https://www.twitch.tv/zer0loot).
Le streamer ouvre une file, les viewers tapent `!join`, puis leurs petits personnages s'affrontent
automatiquement à l'écran. Chaque kill rapporte de l'XP, des golds et des coffres de LOOT.

> 🚀 **Mettre le jeu en ligne 24 h/24** : suis le guide pas à pas [DEPLOIEMENT.md](DEPLOIEMENT.md).

## Lancer le prototype (sur ton PC)

Prérequis : [Node.js](https://nodejs.org) 18 ou plus récent.

```bash
npm install
npm start
```

Ouvre ensuite <http://localhost:3000>.

| Page | Rôle |
|---|---|
| `/` | Connexion / création de compte |
| `/character.html` | Page du joueur : carte du monde et ses lieux (personnage, maison, familiers, marché, donjon, casino, pêche, Survivor…) |
| `/admin.html` | Écran de combat + contrôle de la file (compte admin) |
| `/arena.html` | Arène seule, plein écran : à ajouter dans OBS comme **Source navigateur** (1280×720 ou 1920×1080) |

**Compte admin par défaut : `admin` / `admin`.** Change-le avec la variable `ADMIN_PASSWORD` avant toute mise en ligne.

### Tester sans viewers

Dans la page admin, la section « Tests » permet :
- d'ajouter des **bots** (non sauvegardés) dans la file ;
- de **simuler un `!join`** d'un pseudo Twitch (exactement comme si la personne l'avait tapé dans le chat).

## Configuration (variables d'environnement)

| Variable | Défaut | Description |
|---|---|---|
| `PORT` | `3000` | Port du serveur web |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / `admin` | Compte admin |
| `TWITCH_CHANNEL` | `zer0loot` | Chaîne dont le chat est écouté pour `!join` |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | — | Application Twitch pour le bouton « Se connecter avec Twitch » |
| `PUBLIC_URL` | URL de la requête | URL publique du site (sert à construire l'URL de retour OAuth) |
| `TWITCH_BOT_USERNAME` / `TWITCH_BOT_OAUTH` | — | Optionnel : compte bot qui répond dans le chat |
| `ALLOW_DEV_LINK` | — | `1` pour garder la liaison « par pseudo » même avec l'OAuth configuré |
| `TWITCH_CHAT_DISABLED` | — | `1` pour ne pas se connecter au chat (tests hors ligne) |
| `MAIL_PROVIDER` / `MAIL_API_KEY` | — | Envoi des e-mails (adresse du compte, mot de passe oublié) : `brevo` ou `resend` et sa clé d'API ; sans eux, hors production les e-mails sont seulement écrits dans les logs |
| `MAIL_FROM` / `MAIL_FROM_NAME` | — / `Minilooteur` | Adresse et nom de l'expéditeur des e-mails |
| `DATA_DIR` | `./data` | Dossier de sauvegarde (`db.json`) |
| `NODE_ENV` | — | `production` en ligne (déjà réglé dans le `Dockerfile`) : cookies sécurisés, pas de mot de passe admin par défaut, liaison par pseudo désactivée |

Exemple : `ADMIN_PASSWORD=monSuperMdp npm start`

### Lecture du chat (`!join`)

Aucune configuration n'est nécessaire : le serveur lit le chat de `#zer0loot` en **anonyme**.
Le point vert en haut de la page admin indique que la connexion au chat fonctionne.

### Liaison du compte Twitch (OAuth)

1. Crée une application sur <https://dev.twitch.tv/console/apps>.
2. URL de redirection OAuth : `http://localhost:3000/auth/twitch/callback` (ou `https://ton-domaine/auth/twitch/callback`).
3. Lance le serveur avec `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` (et `PUBLIC_URL` en ligne).

Sans ces variables, la page perso propose une **liaison par pseudo** (mode test, pas de vérification).
Cette liaison est désactivée en production (sauf `ALLOW_DEV_LINK=1`).

### Bot qui répond dans le chat (optionnel)

Avec `TWITCH_BOT_USERNAME` et `TWITCH_BOT_OAUTH` (token `chat:read chat:edit`), le bot annonce l'ouverture
de la file, confirme les `!join` et annonce le vainqueur.

## Règles implémentées

- **File** : l'admin ouvre la file pour X minutes ; `!join` dans le chat (ou le bouton « Rejoindre » du site) inscrit le joueur.
  À la fin du compteur la file se ferme et l'admin lance la bataille quand il veut (2 combattants minimum).
- **Viewers sans compte** : un `!join` crée un personnage rattaché au pseudo Twitch. Quand la personne crée un compte et lie
  son Twitch, elle récupère tout (XP, golds, coffres, objets).
- **Classes** : à la première visite, le joueur choisit sa classe (gratuit), puis peut en changer pour 100 golds.
  | Classe | Combat | Bonus / malus | Arme · secondaire |
  |---|---|---|---|
  | ⚔️ Guerriloot (guerrier) | Corps à corps, attire l'aggro | +30 % Vie, +25 % Défense | Épée · Bouclier |
  | 🏹 Archiloot (archer) | À distance (230 px), recule si un ennemi approche à moins de 80 px | +15 pts Précision, −10 % Vie, −25 % Dégâts, **vitesse finale ×0,65** | Arc · Carquois |
  | 🔮 Magiloot (mage) | À distance (170 px), explosion : 60 % des dégâts autour de la cible | +20 % Dégâts, −15 % Vie, **vitesse finale ×0,65**, attaque 35 % plus lente | Bâton · Grimoire |
  | 🗡️ Lootassin (assassin) | Traque l'ennemi le plus faible | +10 pts Critique, +25 % Vitesse d'attaque, +15 pts Précision, +1 pt Vol de vie, −10 % Vie | Dagues · Dague de parade |
  | ✨ Saint-Loot (prêtre) | Corps à corps, régénère 1,5 % de sa vie / s | +10 % Vie, +10 % Défense, −10 % Dégâts | Masse · Relique |

  Les armes et objets secondaires appartiennent à une classe, mais **tout le monde peut les équiper** : avec un objet de
  sa propre classe, on gagne un **bonus de classe** dans la stat de prédilection (Guerriloot : Défense, Archiloot :
  Précision, Magiloot : Force, Lootassin : Critique, Saint-Loot : Vie) de +2 / +3 / +4 / +5 / +7 % selon la rareté.
  Dans les coffres, ils sont pour ta classe 1 fois sur 2 (sinon une classe au hasard), et toujours à la forge. En changeant
  de classe, l'équipement reste en place et le bonus suit la nouvelle classe.
- **Classes à distance plus lentes** : la vitesse de l'Archiloot et du Magiloot est multipliée par 0,65 **après**
  l'équipement et le plafond de 220 px/s (l'équipement de vitesse ne peut plus l'effacer : au plafond, 143 px/s). En
  reculant, un tireur ne va qu'à 60 % de sa vitesse, et la distance de recul réglable dans la tactique est limitée à
  110 px (200 avant) : le corps à corps finit par les rattraper.
- **Riposte** (entre joueurs) : un combattant au corps à corps touché par le tir d'un Archiloot ou d'un Magiloot fonce
  sur le tireur pendant 3 s au lieu de rester sur l'ennemi le plus proche. Les classes à distance ne peuvent plus
  arroser tranquillement une mêlée sans être inquiétées.
- **Verrou** : le bouton 🔓 / 🔒 d'un objet (coffre ou équipement) le protège comme un objet de preset : il ne peut plus
  être fusionné, sacrifié à l'Alchimie noire, recyclé ni vendu par mégarde (il peut toujours être relancé ou renforcé).
  Les anciennes épées / anciens boucliers (d'avant les classes) sont devenus des objets de Guerrier.
- **Combat** : placements aléatoires, chaque perso prend en aggro l'ennemi le plus proche (sauf l'Assassin).
  Après 45 s, une zone se referme pour éviter les combats interminables. Après chaque attaque, un combattant reste
  **immobile un court instant** (récupération : Archer 0,6 s, Mage 0,5 s, Guerrier et Prêtre 0,3 s, Assassin presque rien ;
  les squelettes archers des donjons aussi, 0,6 s),
  raccourci par la vitesse d'attaque ; en reculant, les classes à distance **longent les murs** au lieu de rester coincées.
- **Style de combat** (onglet du même nom) :
  - **Tactique** : posture (Équilibré, Agressif : ne recule jamais, Prudent : recule plus loin et fuit sous 30 % de vie),
    cible préférée (selon la classe, la plus proche, la plus faible, la plus dangereuse) et distance de recul réglable
    (classes à distance).
  - **Techniques signature** débloquées par le niveau, indépendantes de l'ultime : 1 emplacement au niveau 5, 2 au
    niveau 15, parmi 14 techniques (Roulade, Charge, Second souffle, Frénésie, et 2 par classe : Cri de guerre, Coup de
    bouclier, Flèche repoussante, Tir rapide, Clignement, Nova de givre, Pas de l'ombre, Lame empoisonnée, Prière de
    soin, Lumière aveuglante). Détails : `TECHNIQUES` dans `shared/rules.js`.
- **Récompenses des modes PvP** (Battle Royale, Roi de la Colline, Guerre des clans ; Tournoi : voir plus bas) : kill = 300 XP + 3 coffres + 30 golds ;
  victoire = 900 XP + 3 coffres + 90 golds ; participation = 100 XP pour chaque combattant à la fin de la bataille
  (gagnant compris, pas si l'admin annule). Les mêmes pour tous, quelle que soit la puissance (×2 avec le Loot double).
  Les modes coopératifs et le Golden Shower gardent 25 XP de participation.
- **Combats équilibrés par la puissance** (Battle Royale, Roi de la Colline, Guerre des clans) : chaque combattant a une
  **💪 Puissance** = niveau + total des % de son équipement ÷ 10 (affichée sur la fiche). Au lancement, un combattant
  moins puissant que la moyenne des autres reçoit un bonus de vie et de dégâts de × √(puissance adverse ÷ sa puissance),
  jusqu'à ×1,75 (mention ⬆️ ×… sous son nom sur le stream) ; les plus forts ne sont pas affaiblis. En Guerre des clans,
  c'est l'équipe la plus faible qui est renforcée. Pas de bonus en duel d'entraînement.
- **Séries de kills** (annoncées en grand sur le stream avec un son) : premier kill de la bataille = +3 coffres ;
  double kill (2 kills d'affilée en moins de 8 s) = +3 coffres ; triple kill = annonce seulement ;
  massacre (5 kills dans la bataille) = +6 coffres.
- **Niveaux** : il faut 300 XP pour passer niveau 2, puis 200 XP de plus à chaque niveau (300, 500, 700, 900…) ; chaque niveau donne 1 point de compétence. **Niveau maximum : 100** (au-delà, l'XP n'est
  plus comptée ; la fiche affiche « Niveau maximum »).
- **Coupes de cheveux** (boutique, 500 golds chacune) : Crête punk, Afro, Coupe au bol, Couettes, Queue de cheval,
  Mèche rebelle, Banane rock, Dreadlocks, Chignon, Cheveux en pétard. Comme un chapeau, une coupe remplace l'apparence
  du casque (ses stats restent) ; elles ont leur propre rayon dans la boutique. Sur téléphone, l'aperçu de la boutique
  est un petit bandeau collé en haut qui ne cache plus les articles.
- **Ton encart dans l'arène** : quand tu regardes l'arène connecté à ton compte (« Regarder l'arène », Solo,
  Entraînement), un encart en bas à droite affiche ton portrait, ta vie (avec la traînée des dégâts reçus), ta barre
  d'ultime (« PRÊT ! » quand elle est pleine), ta potion, tes kills et tes effets, ou « K.O. » ; une flèche **TOI**
  marque ton personnage dans la mêlée. Rien ne s'affiche sur l'écran du stream (non connecté) ; `?hud=0` les masque.
- **Répartition des points** (onglet Personnage) : les boutons **+** (placer un point libre) et **−** (retirer un point
  pour le replacer ailleurs) ne changent rien tout de suite : la fiche montre l'effet en direct (ancienne valeur barrée →
  nouvelle valeur, en vert ou en rouge, « aucun effet » au-delà du plafond), puis on **valide** d'un coup ou on annule
  (50 golds par point retiré, 500 golds au plus ; placer des points libres reste gratuit).
- **Plafonds** : la bulle **?** de chaque caractéristique (au survol ou au clic) donne son effet par point, sa valeur
  actuelle et son plafond, avec le nombre de points à partir duquel il est atteint (équipement et classe compris) ;
  un badge **MAX** s'affiche au plafond, en rouge s'il y a des points placés en trop. Plafonds : vitesse 220 px/s,
  esquive 60 %, critique 60 %, vitesse d'attaque ×2,5, vol de vie 40 %, précision 80 %, épines 50 %, chance 200
  (table de loot ; bonus de forge maximal dès 40), stamina ×2,5 ; Vie, Force et Défense n'en ont pas.
- **Stats** (valeurs de base, chaque point en plus, puis × les bonus % d'équipement et de classe) :
  - Vie : 100 PV + 10 par point
  - Force : 10 dégâts + 2 par point
  - Défense : armure 5 + 3 par point → réduction des dégâts `armure / (armure + 100)`
  - Vitesse : 60 px/s + 5 par point (plafond 220), puis ×0,65 pour l'Archiloot et le Magiloot
  - Esquive : 5 + 3 par point → chance d'esquive `valeur / (valeur + 100)`, plafond 60 %
  - Critique : 1 % + 2 % par point, plafond 60 % ; un coup critique inflige le double de dégâts
  - Vitesse d'attaque : 1 attaque / s, +5 % par point, plafond ×2,5
  - Vol de vie : 2 % + 1,5 % par point des dégâts infligés rendus en vie, plafond 40 %
  - Précision : 5 % + 3 % par point → réduit d'autant l'esquive de la cible, plafond 80 %
  - Épines : 2 % + 2 % par point des dégâts reçus renvoyés à l'attaquant, plafond 50 %
  - Chance : points + bonus d'équipement (les lignes de Chance des objets s'ajoutent en points) → table de loot et forge
  - Stamina : +5 % de vitesse de remplissage de la barre de stamina par point (plafond ×2,5). Barre pleine en 40 s
    (Guerrier), 38 s (Archer), 42 s (Mage), 36 s (Assassin), 40 s (Prêtre) sans bonus. Jamais sur les objets.
- **Table de loot** : chance 0 → 90 / 6,5 / 2,8 / 0,65 / 0,05 % ; chance 40 → 73 / 15 / 8,75 / 2,69 / 0,56 % ;
  chance 200 → 5 / 49 / 32,55 / 10,85 / 2,6 %.
  Variation linéaire par point de chance, plafonnée à 200 de chance effective.
- **Objets** : 8 emplacements (casque, plastron, gants, ceinture, pantalon, boucles d'oreilles, arme, main secondaire).
  Commun 1 ligne (+1–3 %), Peu commun 2 (+2–6 %), Rare 3 (+4–10 %), Épique 4 (+5–15 %), Légendaire 5 (+6–25 %).
  Les fourchettes se chevauchent : un très bon objet Rare peut valoir mieux qu'un Épique moyen (rappel dans la Forge).
  Chaque emplacement / type d'arme a ses stats de prédilection (ex. plastron → Vie/Défense/Épines, arc → Précision,
  dagues → Critique/Vitesse d'attaque, boucles → Chance).
- **Forge** :
  - Fusion (10 / 20 / 40 / 80 / 150 golds selon la rareté) : 3 objets de même rareté → 1 nouvel objet, toujours
    équipable par ta classe. Chance de monter d'une rareté : 40 % (Commun), 30 % (Peu commun), 15 % (Rare), 5 % (Épique),
    + 0,5 % par point de chance effective (max +20 %, moitié moins pour un Épique). Sinon, nouvel objet de même rareté.
    Chaque échec ajoute +1 % à la prochaine fusion de cette rareté (les autres raretés ne changent pas) ; une réussite
    remet ce bonus à zéro.
    3 Légendaires → un nouveau Légendaire. Bouton **🎲 Remplir au hasard** (3 objets non protégés de la rareté choisie).
  - Forge en série : jusqu'à 30 fusions d'un coup pour une rareté ; les objets sont tirés au hasard dans le coffre
    (jamais un objet verrouillé ou dans un preset), tout est vérifié avant (objets et golds pour toute la série) ; les
    objets forgés s'affichent ensemble, améliorations en premier.
  - Option **⏩ Passer l'animation** (forge et coffres, mémorisée dans le navigateur) : résultat ou loot affiché tout de
    suite ; Espace / Entrée ouvre le coffre suivant.
  - Relance : remplace une ligne d'un objet (équipé ou non) par une autre stat au hasard, absente de l'objet.
    Prix : 10 / 20 / 40 / 80 / 150 golds selon la rareté.
  - **Alchimie noire** : sacrifie un objet de **même rareté** (+ 15 / 30 / 60 / 120 / 250 golds) pour renforcer une ligne
    choisie d'un autre objet, **sans changer sa stat** : +1 (Commun), +1 à 2 (Peu commun, Rare), +1 à 3 (Épique),
    +2 à 4 (Légendaire). La ligne peut dépasser le maximum de sa rareté jusqu'au plafond de l'alchimie (1,4 × le maximum :
    4 / 8 / 14 / 21 / 35) ; elle porte la marque ⚗️. Animation du chaudron ; succès « Alchimiste noir » (10 transmutations).
- **Coffres** : 3 objets par coffre, achat 100 golds, stockage illimité. Clics pour ouvrir selon la meilleure rareté :
  3 / 5 / 10 / 20 / 30. Lumières : blanc, puis vert (4ᵉ clic), bleu (6ᵉ), violet (11ᵉ), orange (21ᵉ).
  **Coffres dorés** (chute du Père Grokk) : **3 objets légendaires garantis** chacun ; ouverture spéciale en 25 clics
  (coffre en or serti de gemmes, rayons dorés, pluie de pièces, triple éclair).
- **Paris** : dès que la file est ouverte, chaque joueur voit les combattants inscrits dans l'encart « 🎲 Paris » de sa
  page perso et peut miser des golds sur **un** combattant (pas sur lui-même). La mise est retirée immédiatement ; le pari
  peut être modifié ou annulé jusqu'au lancement du combat, où les paris ferment. Si le combattant choisi gagne, le parieur
  récupère sa mise + une part des mises perdues au prorata de sa mise parmi les gagnants (1 contre 9 → 10 % / 90 %),
  répartie en golds entiers sans perte. Si personne n'a parié sur le gagnant, si la bataille est annulée ou si le serveur
  redémarre pendant la file, toutes les mises sont remboursées. La cagnotte s'affiche aussi sur l'écran de stream.
- **Apparence** (onglet Personnage, gratuit) : couleur du personnage (15 teintes ou automatique selon le pseudo),
  8 styles d'yeux, 5 de sourcils, 8 de bouches (chaque partie peut aussi être invisible). Visible sur la fiche, dans l'arène et dans les aperçus.
- **Boutique** (onglet Boutique) : 59 cosmétiques purement visuels achetés avec des golds (150 à 2 000) :
  chapeaux, capes, chaussures, accessoires de visage, auras animées, et des **skins d'équipement** (plastron, pantalon,
  gants, ceinture) qui remplacent l'apparence de la pièce. Les **skins d'arme et d'objet secondaire** sont réservés à une
  classe (2 armes et 1 objet secondaire par classe) : achetables par tous, portés seulement avec la bonne classe.
  Un article **« Vide »** à 100 golds par emplacement (casque, plastron, pantalon, gants, ceinture, arme, objet
  secondaire) cache la pièce équipée (tête nue, simple tunique, mains nues…) sans toucher à ses stats.
  Essayage sur l'aperçu avant achat ; un article acheté se porte / retire gratuitement. **Un chapeau remplace l'apparence
  du casque** (le casque reste équipé et ses bonus actifs). Succès liés : « Coquet » (1 article) et « Icône de mode » (10).
  - **Visage à dessiner** (1 500 golds) : le joueur dessine son visage (grille 12 × 12, 8 couleurs) dans l'onglet
    Personnage ; il remplace yeux, sourcils et bouche en bataille. L'arène ne reçoit qu'une référence et charge le dessin
    une fois ; l'admin peut effacer un dessin inapproprié (liste des joueurs).
  - **Cosmétiques d'exploit**, visibles mais verrouillés 🔒 avec la progression, puis gratuits : peaux légendaires
    d'ogre / de dragon / spectrale / gueule de mimic / liche glaciaire / carapace de veuve noire / ectoplasme d'Ether /
    pelage de Lilith / peau de Daedra (vaincre le boss en **Défi des boss, en Héroïque ou plus**), couronne d'os (salle 30 du
    donjon), étendard des mille batailles (500 kills), bottes de légende (10 légendaires), masque des abysses
    (profondeur 25 en Expédition), aura du champion (100 victoires).
  - **Légendes** (18 cosmétiques d'exploit très longs, mis en avant dans la boutique) : Casque du Seigneur Grokk, Ailes
    de Pyrax, Runes de Malvorath, Pattes de Maexxna, Armure-coffre de Grignotor, Couronne de Givrenoire, et les légendes
    d'Ether (Brume), de Lilith (Sourire) et de Daedra (Ailes) (chacun : vaincre ce boss **100 fois en Défi des boss Légendaire ou plus**), Manteau des profondeurs (salle 100 en Expédition), Aura de
    l'immortel (vague 100 au Survivor), Pluie d'or (posséder 1 000 000 de golds en même temps), Auréole céleste
    (niveau 100), Cape du conquérant (1 000 victoires), Gantelets du carnage (10 000 éliminations), Ceinture du chasseur
    de trésors (5 000 coffres ouverts), Lunettes du flambeur (25 jackpots), Chaussons du palais (décoration niveau 20).
- **Page perso : la carte du monde et ses lieux** : au lieu d'une dizaine d'onglets, une grande **carte du royaume de
  Minilooteur** façon vieux RPG (jour, crépuscule ou nuit selon l'heure réelle) où l'on clique sur un lieu. Au centre, le
  **Bourg de Minilooteur** et ses remparts : la place (fontaine, ou grand sapin à Noël) avec son personnage, la maison du
  joueur (couleurs de ses murs et de son toit) et la **niche** avec son familier, le **Hall des héros**, le **gymnase**, le
  **casino**, la **taverne**, la **place du marché** et les maisons des villageois. Autour : l'**arène** hors des murs, le
  **donjon** creusé dans les Monts Grokkiens et leur cascade, la rivière et ses ponts jusqu'au **Lac Miroir** et son
  **ponton de pêche**, la Mer des Loots, son île et son phare, les champs et le moulin, la Forêt Sombre, le Bois des
  Murmures, le cimetière et les **Terres sauvages**, reliés par des routes ; le **guide** attend au carrefour sous la porte
  sud. Par défaut la carte est entièrement dézoomée et sert de **menu** (un clic sur un lieu). Le bouton **« 🧭 Se déplacer
  librement »** permet de la faire glisser (souris ou doigt), de zoomer (molette, pincement, boutons + / −) et de recentrer
  (⟲) ; les lieux hors de la vue restent accessibles par une étiquette fléchée au bord. **12 secrets** sont cachés dans le
  décor (épée dans le rocher, bouteille à la mer, trésor de l'île, Lilith qui fait la sieste sur un toit, fantôme au
  cimetière, canard du lac… et deux qui ne sortent que **la nuit** : la sirène du phare et le loup-garou du bois) : en se déplaçant librement et en zoomant, un clic dessus rapporte 300 golds et un
  coffre (une fois chacun), avec les succès « Œil de lynx » (1), « Explorateur du royaume » (6) et « Cartographe
  légendaire » (12), et le **Chapeau d'explorateur** pour les 12. Les **joueurs en direct** sont dessinés là où ils sont
  (pêche, casino, maison… ou à l'arène s'ils sont dans la file ou en combat), avec un compteur 👥 sur chaque lieu et la
  liste « 🟢 En ligne » (qui fait quoi ; un clic y emmène). **En décembre**, tout passe en mode Noël : neige, sapins
  enneigés, guirlandes lumineuses, flocons qui tombent, grand sapin décoré et bonhomme de neige sur la place : cliquer
  dessus donne parfois un cadeau (golds, émeraudes ou objet épique ; 3 cadeaux par jour au plus pour chacun ; succès
  « Lutin de la place » à 10). Pour aller droit au but, le menu **▾** (en haut, à côté du bouton 🗺️ Carte) liste tous les lieux d'un
  coup d'œil. Un lieu peut avoir des **sous-onglets** : Personnage (Fiche — case de potion, caractéristiques, apparence et
  visage dessiné ; Équipement — coffres, équipement avec boutons 🔓 verrou et « ✕ Retirer », presets, coffre personnel
  paginé par 20 objets avec filtres par emplacement / rareté / stat / panoplie et badge « Nouveau ! » (bouton « 👁️ Tout vu »
  pour les retirer d'un coup), forge et alchimie ;
  Compétences ; Combat), Place du marché (Boutique, Marché) et Hall des héros (Classements, Succès, Stats, Historique). Les
  pastilles (points à répartir, coffres, succès, courrier…) s'affichent sur les lieux de la carte et du menu. Les anciennes
  adresses (`#solo`, `#casino`…) marchent toujours. Sur grand écran, un **menu latéral** à gauche liste la carte, tous
  les lieux et tous leurs sous-onglets (avec leurs pastilles), chacun à un clic ; le bouton « « Replier le menu » le
  réduit à une colonne d'icônes (le choix est retenu). Il se loge dans la marge de gauche, ou décale la page si elle est
  trop étroite ; il est masqué sur téléphone.
- **Compte et sécurité** (fiche du personnage) : lier une **adresse e-mail** (confirmée par un lien) pour pouvoir
  récupérer son compte, et changer de mot de passe. Sur la page d'accueil, **« Mot de passe oublié ? »** envoie un lien
  (1 h, une seule fois) à l'adresse confirmée ; **« Se connecter avec Twitch »** marche pour les comptes dont le Twitch
  est lié. Sans e-mail, l'admin peut créer un **lien de nouveau mot de passe** (48 h) depuis la liste des joueurs.
- **Charte du joueur** (Guide → Charte, ou `/charte.html` sans compte) : respect, pas de triche, pas d'entrée calculée
  à la dernière seconde pour écraser les plus faibles, respect de l'expérience des autres, échanges honnêtes… Elle **doit
  être acceptée** (version en cours) pour entrer dans un mode de jeu : parties du stream, Solo, Entraînement, Survivor,
  Pêche, Casino. Une fenêtre la présente tant qu'elle ne l'est pas. Sur Twitch, `!join` sans charte est refusé (le bot
  donne le lien) : le viewer tape **`!charte`** pour l'accepter, puis `!join`. Changer `Rules.CHARTER.version` la fait
  revalider par tout le monde.
- **Tchat (la Taverne)** : quatre **salons** en onglets : 🍺 Général (avec les annonces du jeu), 🎣 Pêche (aussi sous l'étang de
  pêche, avec les prises en direct), ⚔️ Strat & builds et 💰 Commerce. On les trouve sur la carte (la Taverne) et dans une
  **bulle 💬** flottante pour discuter sans quitter son activité ; une pastille compte les messages non lus des autres salons. Le pseudo prend la couleur du personnage, avec l'icône de sa classe et son titre.
  **Émotes** des boss dessinées dans le style du jeu (`:pyrax:` en colère, `:ether:` timide, `:snif:` en larmes, `:daedra:`
  coquine, `:lilith:` malicieuse, `:grokk:` mort de rire, `:malvorath:`, `:grignotor:`, `:givrenoire:`, `:maexxna:`,
  `:dodo:`) et du jeu (`:coffre:`, `:loot:`, `:gg:`, `:rip:`, `:poisson:`, `:coeur:`, `:potion:`). Commandes : `/me`, `/roll [max]`,
  `/pile`, `/aide`. En plus des émotes de base, **30 émotes** à débloquer dans le rayon « Émotes du tchat » de la boutique :
  boss et monstres avec une humeur (Grokk amoureux, Pyrax trop cool, Gobelin hilare, Rat terrifié…) et objets (Popcorn,
  Couronne royale, Jackpot 777, « Je suis riche ! » à 25 000 golds…), achetées une fois pour toutes en golds, ou
  **d'exploit**, débloquées toutes seules (Pyrax K.O., Champion !, Prise légendaire, Imperturbable, Vétéran…). Une émote
  qu'on n'a pas reste grisée dans le sélecteur. `@pseudo` interpelle un joueur (pastille, son et alerte). Les grands moments du jeu y sont annoncés
  (file ouverte, vainqueurs, boss vaincus, familiers, jackpots du casino, poissons légendaires…). Le tchat s'affiche aussi
  **en transparence sur l'arène en direct** (`/arena.html?tchat=0` pour le masquer) ; connecté, un bouton 💬 y ouvre une
  barre de saisie (émotes comprises) pour écrire **sans quitter l'arène**, sur PC comme sur téléphone. Pendant un
  sondage (Donjon, Boss Rush), on **vote en cliquant sur une carte** directement dans l'arène. Anti-spam (1 message / s, 5 par 10 s),
  et l'admin modère depuis sa page (supprimer, sourdine, vider le salon).
- **Sur téléphone** : toutes les pages tiennent dans la largeur de l'écran (même avec le texte agrandi) ; le bandeau tient
  sur deux lignes (le son et la déconnexion sont dans le menu ⚙️), les filtres défilent au doigt, l'arbre de compétences
  se dresse à la verticale, la Pêche, le Survivor, l'arène du mode Solo (Expédition, Défi des boss) et celle de l'Entraînement ont un bouton **⛶ plein écran** qui passe en paysage, et l'arène en
  direct garde son format 16/9 (tourner le téléphone pour la voir en grand). Sur PC, rien ne change.
- **Historique** (onglet Historique) : les 50 dernières parties (stream et solo, pas l'entraînement) avec le résultat,
  le rang, les kills, les morts, les dégâts infligés et subis, les dégâts sur les boss, la durée, les gains de la partie et
  un détail propre au mode (points et temps sur la colline, équipe et MVP, golds ramassés, % de vie restant du boss, salle,
  boss vaincus, profondeur…). Une ligne se déplie : niveau, classe, puissance, stats et équipement portés à ce moment-là.
- **Statistiques** (onglet Statistiques) : tout ce que le personnage a accompli (parties et victoires par mode, défaites,
  morts, dégâts, temps de jeu et sur la colline, records, boss vaincus, raids, Boss Rush, Solo, golds gagnés, objets
  obtenus, coffres, forge, marché, paris, potions, collection). Les statistiques détaillées démarrent à la mise à jour ;
  les compteurs plus anciens (batailles, kills, coffres…) remontent au début.
  Pastilles : points à répartir, coffres à ouvrir, points d'arbre, techniques à choisir, énergie, succès à récupérer.
  L'énergie du mode Solo (⚡) et les Clés de boss (🗝️) s'affichent aussi en haut de la page. Lien direct possible (`/character.html#boutique`).
- **Coffre personnel** : case « Afficher les objets des autres classes » (mémorisée) et filtre **🚫 Hors classe** qui
  n'affiche que les armes / objets secondaires des autres classes (pratique pour les recycler en masse). Filtre **par
  stat** (seulement les objets qui ont la Vie, la Force…, triés par la valeur de cette stat) et **par rareté**, combinables
  avec l'emplacement, et bouton **🏪 Vendre** sur chaque objet. Les golds restent affichés en haut de la page, sur tous les onglets.
- **Marché** (onglet Marché) : chaque joueur peut mettre en vente jusqu'à **5 objets** de son coffre personnel (ni équipés,
  ni protégés par un preset), au prix de son choix (5 à 1 000 000 golds). Pour placer la vente, il paie une **taxe de 20 %**
  du prix (jamais remboursée). Une vente dure **96 h** ; sans acheteur, l'objet revient dans son coffre. Acheter ne coûte
  que le prix affiché (**pas de taxe**) ; le vendeur reçoit les golds tout de suite, même s'il n'est pas connecté, et un
  **courrier ✉️** (bouton en haut de la page, avec le nombre de messages non lus). L'onglet montre les ventes en cours (avec
  un bouton pour les retirer), un **historique** (mises en vente, ventes, achats, retraits, expirations) et la liste des
  objets en vente, filtrable par emplacement, rareté, stat et classe, triable par prix, rareté ou date. Succès : Marchand
  (1 vente), Négociant (10 ventes), Client (1 achat).
- **Presets d'équipement** (panneau Équipement) : jusqu'à 5 presets nommés ; « Équiper » remet exactement l'équipement
  sauvegardé (⟳ pour le mettre à jour, 🗑 pour le supprimer). Les objets d'un preset sont **protégés** 🔐 : ni
  recyclage, ni fusion à la forge, tant que le preset existe. Une barre **Tenue** permet d'équiper un preset en un clic
  depuis le mode Solo et depuis la fiche du personnage ; sur la fiche, survoler une tenue affiche tout de suite dans les
  caractéristiques ce qui changerait (avant → après, et la puissance).
  **Preset Combat et preset Chance** : chaque preset a deux boutons, « ⚔️ Utiliser comme preset Combat » et « 🍀 Utiliser
  comme preset Chance » (un seul preset par rôle, le dernier choisi ; un même preset peut avoir les deux ; un second clic
  retire le rôle). Le preset **Combat** est mis tout seul au lancement de chaque partie (parties du stream — même hors
  ligne —, Solo, Entraînement ; pas en Looteur-Party, où les stats ne comptent pas, et le preset Chance en Golden Shower,
  où la Chance agrandit le ramassage). Le preset **Chance** est mis tout seul avant d'ouvrir un coffre ou de fusionner à
  la forge (la relance, l'Alchimie noire et le coffre doré ne dépendent pas de la Chance). Un message prévient à chaque
  changement.
- **Potions** (onglet Boutique, en haut) : 9 consommables payés en golds, stock jusqu'à 99 chacun. On en équipe **une**
  dans la case à côté du personnage ; elle est **consommée au lancement de la prochaine partie** (tous les modes), qu'elle
  se déclenche ou non, et ne se déclenche qu'une fois (une fois par raid dans le donjon). Jamais utilisée en Golden Shower
  (sans combat) ni en Solo :
  | Potion | Prix | Déclencheur | Effet |
  |---|---|---|---|
  | 🧪 Potion de vie | 90 | vie < 50 % | +4 % de vie max par seconde pendant 6 s |
  | 🍷 Potion de berserker | 120 | vie < 50 % | dégâts ×1,5 pendant 8 s |
  | 🧴 Potion de défense | 120 | vie < 50 % | dégâts subis ×0,4 pendant 4 s |
  | 💨 Potion de célérité | 105 | premier ennemi à portée | vitesse et vitesse d'attaque ×1,4 pendant 10 s |
  | 🌀 Téléportation d'urgence | 135 | vie < 20 % | téléportation au plus loin des ennemis |
  | 👻 Potion d'invisibilité | 150 | vie < 20 % | invisible 5 s : plus ciblable (les zones touchent quand même) |
  | 🌹 Potion de ronces | 105 | vie < 50 % | +40 % d'épines pendant 8 s |
  | 🔋 Élixir d'endurance | 180 | début du combat | barre de stamina à 50 % |
  | 🪶 Plume de phénix | 375 | en tombant | renaît avec 30 % de sa vie (pas de kill pour l'adversaire) |
- **Arbre de compétences** (onglet visible mais verrouillé avant le niveau 4 ; tutoriel en fenêtre au déblocage, puis
  derrière le bouton ?) : 1 point d'arbre tous les 3 niveaux (niveaux 4, 7, 10, 13…). Deux chemins par classe, chacun
  menant à une spécialisation ; prendre le premier rond d'un chemin bloque l'autre, et à chaque carrefour on choisit un
  rond sur trois. Remise à zéro : 250 golds (gratuite en changeant de classe). Une branche complète demande 7 points
  (niveau 22) : ultime → stats → carrefour → stats (+3 Stamina) → carrefour → stats → spécialisation.
  Une fois la spécialisation obtenue, les ronds non choisis aux carrefours de **sa** branche se prennent en bonus pour
  **5 points d'arbre** chacun (jamais ceux de l'autre branche ; rendus par la remise à zéro).
  | Classe | Chemin gauche (ultime) | Chemin droit (ultime) |
  |---|---|---|
  | Guerriloot | Paladin — Rempart sacré | Berserker — Tourbillon |
  | Archiloot | Tireur d'élite — Flèche perforante | Spammeur — Pluie de flèches |
  | Magiloot | Pyromancien — Météore | Cryomancien — Blizzard (gel) |
  | Lootassin | Ombre — Exécution | Venimeux — Nuage toxique |
  | Saint-Loot | Saint — Prière (soins) | Inquisiteur — Châtiment |
  L'**ultime** part tout seul quand la **barre de stamina** (barre bleue sous la vie, très longue à remplir) est pleine ;
  la spécialisation renomme la classe et améliore l'ultime (ex. Flèche perforante plus grosse qui rebondit 2 fois).
  Bots et mannequins reçoivent un arbre au hasard selon leur niveau. Détails chiffrés : `ULTS` dans `shared/rules.js`.
- **Entraînement** (onglet Entraînement) : duel privé, visible seulement par le joueur, contre un mannequin (classe et
  niveau 1 à 50 au choix) ou le fantôme d'un autre joueur (son build, son arbre et son équipement actuels). Règles du
  Battle Royale, 2 min 30 maximum, aucune récompense ni statistique ; la potion équipée s'active sans être consommée.
  On peut aussi y **répéter le mode Solo** (Expédition, ou Défi des boss avec boss et difficulté au choix) **sans dépenser
  d'énergie** et sans rien gagner : mêmes règles qu'en Solo (reliques, vitesse ×1 / ×2, pas de potion), 10 min maximum.
  Et faire un **Boss Rush en solo** (difficulté au choix) : entre deux boss, on choisit soi-même en cliquant (bonus,
  grand soin ou quitte ou double, pas de résurrection puisqu'on est seul).
- **Mode Solo** (onglet Solo) : une Expédition coûte **1 ⚡ énergie** (3 au maximum, +1 toutes les 10 h), un Défi des boss
  **1 🗝️ Clé de boss** (sans limite, une offerte au départ, affichées en haut de la page à côté de l'énergie). Partie
  privée, visible seulement par le joueur, en vitesse ×1 ou ×2, sans potion ; on peut abandonner, ou fermer la page (la
  partie continue et les gains arrivent à la fin). Une partie dure au plus **60 min réelles** (soit 2 h de jeu en ×2) : au-delà,
  elle s'arrête avec ses gains. Une partie interrompue par un redémarrage rend son énergie (ou sa clé).
  Chaque case de boss du Défi des boss montre **6 coupes**, une par difficulté réussie (Normal → Divin) ; quand les 6
  sont réussies, la case passe **en or**.
  - **Expédition** : descente sans fin, seul contre des monstres de plus en plus forts (croissance exponentielle). Toutes
    les 3 profondeurs, le joueur choisit **une relique parmi 3** (13 reliques cumulables : dégâts, peau de pierre,
    vitesse, vol de vie, épines, régénération, critique, soin, ultime, pacte sanglant, vie en plus…). Une fois sur
    dix, l'une des propositions est une **Clé de boss** : la prendre la garantit à la fin de l'expédition. Butin pour
    `n` profondeurs nettoyées : `60 × n^0,73` XP, `47 × n^0,73` golds et des coffres aux profondeurs 2, 8, 18, 32, 50, 72…
    (ex. profondeur 1 : 60 XP ; 10 : 322 XP, 252 golds, 2 coffres ; 50 : 1 043 XP, 817 golds, 5 coffres) : les premières
    profondeurs rapportent vite, les suivantes de moins en moins, pour resserrer l'écart entre débutants et meilleurs joueurs. Vie et dégâts ajustés par classe pour que le corps à corps descende aussi loin que les
    classes à distance.
  - **Défi des boss** : l'un des 9 boss (Troll, Dragon, Magicien, Mimic, Liche de glace, Maexxna, Ether, Lilith, Daedra), seul, calculé pour son niveau, en Normal (225 XP, 185 golds,
    1 coffre), Héroïque (450, 375, 2) ou Légendaire (750, 675, 3). Une victoire en Héroïque ou plus débloque la peau légendaire du boss.
    **Difficultés ultimes**, pour les héros entièrement légendaires : **Fabuleux** (vie ×38, dégâts ×5,5 ; 1 300 XP,
    1 500 golds, 4 coffres), **Mythique** (×65, ×8 ; 2 000, 2 800, 6) et **Divin** (×82, ×9,5 ;
    3 000, 5 500, 9 ; jamais de Clé de boss en récompense) : en plus, attaques spéciales ×1,6 à ×2 plus fréquentes, coups ×1,35 à ×1,65 plus rapides,
    rage à 100 / 85 / 80 s et soins du héros réduits (×0,45 / ×0,25 / ×0,2). Un palier réussi compte pour ceux du dessous
    (succès Fabuleux, Mythique, Divin).
    Les boss sont nettement renforcés en solo (le Légendaire est réservé aux meilleurs builds) ; la vie et les dégâts du
    joueur sont ajustés par classe (Archer, Mage et Assassin renforcés, régénération du Prêtre réduite), et un Prêtre seul
    ne purifie pas sa propre malédiction face au Magicien.
- **Modes de jeu** (choisis par l'admin avant d'ouvrir la file ; le Battle Royale reste le mode principal) :
  - **Combat de Boss** (coopératif, dès 1 joueur) : tout le monde contre un boss choisi par l'admin (boutons sous
    « Combat de Boss », avant d'ouvrir la file) : Grokk le Troll, Pyrax le Dragon, Malvorath le Magicien des ténèbres,
    Grignotor le Mimic, Givrenoire la Liche de glace, Maexxna la Veuve noire, Ether le Fantôme, Lilith le Chat ou Daedra
    la Succube. Même récompense pour tous, même rage
    finale à 2 min 30. Chaque boss vaincu a 5 % de chance de laisser son **familier** à chaque héros (voir plus bas).
    **Le boss suit la puissance du groupe** (niveau + équipement) et son nombre de joueurs : vie × (puissance moyenne ÷ 10)^1,3
    et dégâts × (puissance ÷ 10)^0,8 (jamais moins que l'ancien bonus de niveau) ; Ether, Daedra et Lilith ont un petit
    correctif. **Pendant la file, le chat vote la difficulté** (`!normal`, `!heroique`, `!legendaire`, `!fabuleux`,
    `!mythique`, `!divin`, ou en cliquant sur les cartes de l'arène et les boutons de la fiche) ; l'admin peut aussi
    l'imposer. Bien plus dures qu'en solo :

    | Difficulté | Vie | Dégâts | Extra | Récompense |
    |---|---|---|---|---|
    | ⭐ Normal | ×1 | ×1 | | ×1 (500 XP, 500 golds, 3 coffres) |
    | ⭐⭐ Héroïque | ×2,4 | ×1,7 | | ×1,6 |
    | ⭐⭐⭐ Légendaire | ×3,6 | ×2,3 | | ×2,4 |
    | 🌟 Fabuleux | ×4,4 | ×2,65 | spéciales ×1,3, coups ×1,15 | ×3,5 |
    | 🌟🌟 Mythique | ×5,2 | ×3,1 | spéciales ×1,5, coups ×1,25, soins ×0,65 | ×5 |
    | 👑 Divin | ×5,6 | ×3,4 | spéciales ×1,7, coups ×1,35, soins ×0,5 | ×7,5 |

    Simulation, groupe de 6 joueurs niveau 50 très bien équipés : Normal et Héroïque gagnés presque à coup sûr,
    Légendaire ~3 fois sur 4, Fabuleux ~6 fois sur 10, Mythique ~1 fois sur 5, Divin : un exploit. Le Boss Rush suit
    aussi la puissance du groupe (en Normal), puis sa propre montée.
  - **Grokk le Troll** : vie et dégâts selon le nombre
    de combattants au lancement (200 PV + 300 PV par combattant, puis +6 % par niveau moyen des joueurs au-delà du 1, ×2,5 au plus). Coup de massue qui touche les voisins, attaques
    spéciales annoncées au sol (onde de choc, rocher sur le plus gros groupe). Grosse barre de vie avec coches à 66 % et
    33 % : à chaque coche, +30 % de dégâts et +35 % de vitesse d'attaque. Rage finale à 2 min 30 (dégâts ×3).
    Victoire : **3 coffres, 500 XP et 500 golds pour TOUS les participants** (morts compris), avec explosion du Troll
    et pluie de coffres et de golds. Défaite : XP de participation seulement.
  - **Pyrax le Dragon** (200 PV + 400 par combattant) : griffes qui touchent les voisins, souffle de feu en cône vers le
    plus gros groupe et coup de queue tout autour. À **75 %** et **30 %**, il **s'envole** 12 s : seuls les combattants
    à distance (portée ≥ 150 : Archer, Mage) peuvent le toucher, il bombarde le sol de boules de feu et lâche des
    **flammèches** : le corps à corps les chasse, chacune abattue brûle le dragon (1 % de sa vie) et le fait atterrir
    1 s plus tôt. Il atterrit ensuite lourdement sur le plus gros groupe. À **50 %**, il part **pondre** : 1 œuf pour 4 combattants (3 à 10) à détruire en
    16 s, sinon ils éclosent en **dragonnets** ; il revient furieux (dégâts +25 %, attaques +20 %).
  - **Malvorath le Magicien des ténèbres** (180 PV + 200 par combattant) : attaque de loin (traits d'ombre) et se
    téléporte toutes les 15 s. Alterne **malédictions** (2,5 % de la vie par seconde pendant 8 s ; un **Prêtre** à moins
    de 120 px purifie aussitôt, lui compris, sauf seul en Défi des boss) et **zones d'ombre** sous les pieds des combattants. À **70 %** et **20 %**,
    **bouclier** : il est intouchable tant que ses 4 **cristaux** tiennent (et ils le soignent). À **45 %**, il se
    **dédouble** en 3 illusions fragiles qui attaquent aussi : les dégâts de zone font la différence.
  - **Grignotor le Mimic** (200 PV + 280 par combattant) : un coffre aux dents acérées. Il **vomit** en cône le contenu
    de son ventre (armes : gros dégâts ; os : saignement ; bile : poison et ralentissement ; pièces : héros assommés) et
    **bondit** sur le héros le plus éloigné. À **75 %**, **50 %** et **25 %**, il **copie** un héros au hasard : 2, 4 puis
    6 copies de niveau 1 (même classe, même apparence) qui le protègent (−40 % de dégâts subis tant qu'elles sont debout).
  - **Givrenoire la Liche de glace** (220 PV + 330 par combattant) : attaque de loin et **garde ses distances** (un héros
    trop près → elle se téléporte 240 px plus loin, au plus toutes les 9 s, en laissant une explosion de givre). Elle **gèle** des héros 5 s (1 à la
    fois, puis 2 sous 66 %), de nouveau 10 s plus tard. Gelé : il ne bouge plus, n'attaque plus, ne remplit plus sa
    stamina et perd 1,5 % de sa vie max par seconde (5 % seul, en Défi des boss), mais personne ne peut le toucher et on peut le soigner. Pics de glace sous les
    héros, **lance de givre** (un long couloir qui transperce tous ceux qui s'y trouvent) et nova de givre (ralentissement). À **33 %**, elle **relève tous les héros morts** depuis le début (ils
    combattent pour elle et s'effondrent à sa mort) ; si personne n'est tombé, elle gèle 3 héros, puis 2.
  - **Maexxna la Veuve noire** (200 PV + 280 par combattant) : araignée géante aux morsures venimeuses. Elle tisse des
    **toiles** partout (héros ralentis de 65 %), crache sa toile et son venin, appelle des **nuées d'araignées**. À
    **70 %** et **20 %**, elle enferme des héros dans des **cocons** à briser ; à **45 %**, elle remonte au **plafond**
    (pluie de toiles et de venin, grosse nuée) et redescend plus rapide ; **frénésie** sous 20 %.
  - **Ether le Fantôme** (200 PV + 300 par combattant) : insaisissable, il **esquive 35 %** des coups et riposte. Hurlement
    qui ralentit, **chaînes spectrales** qui étourdissent, **moisson d'âmes** qui le soigne. À **70 %** et **35 %**, il devient
    **intangible** 14 s pendant que des **mains spectrales** agrippent les héros (chaque main détruite l'abrège) ; **feux
    follets** explosifs à 50 %, **furie** sous 15 %.
  - **Lilith le Chat** (200 PV + 290 par combattant) : chat de Cheshire aux tours de passe-passe : bond, **éventail de
    cartes** (saignement), **disparition** (seul son sourire flotte) puis griffes dans le dos, **bonneteau** qui échange
    les héros de place. À **75 %** et **40 %**, elle se cache parmi 3 puis 5 **illusions indiscernables** : toutes brisées
    → elle est étourdie (+50 % de dégâts subis), sinon elles explosent. **Chapeau magique** à chatons à 50 %, **neuvième
    vie** à 10 %.
  - **Daedra la Succube** (220 PV + 280 par combattant) : **fouet de feu** à longue portée, **démons de feu** réguliers.
    **Colonnes de feu** qui traversent l'arène et **séparent les héros** (infranchissables, elles brûlent), fouet infernal,
    **cercle infernal** qui enferme puis explose. À **66 %**, 3 **portails** la protègent (−40 % de dégâts) en crachant des
    démons ; à **33 %**, elle **embrase l'arène** 12 s ; **furie** sous 15 %.
  - **Boss Rush** (coopératif, dès 1 joueur) : les boss s'enchaînent au hasard (chacun une fois avant de revenir, jamais
    deux fois de suite), de plus en plus forts : +30 % de vie par boss passé, et des dégâts qui s'accélèrent (× (1 + 0,3 × (k − 1)) ×
    1,08^(k − 1), soit ×3 au 5e boss, ×7,4 au 10e, ×15,3 au 15e). Entre deux boss, le chat
    vote 40 s (`!1`, `!2`, `!3` ou sur le site) : **un bonus** tiré au hasard pour le reste de la run (fureur, peau de
    pierre, adrénaline, vol de vie, ronces, vigueur, sève de vie, second souffle ; un même bonus permanent 2 fois au plus), **une résurrection** (ou un grand soin
    si personne n'est tombé) ou **Quitte ou double** (boss suivants ×1,25, mais golds et XP tout de suite). Fin quand
    tout le monde tombe : pour k boss vaincus, 150 + 200 + 250 + … XP et autant de golds, et 1 coffre par boss, pour tous.
  - **Roi de la Colline** (chacun pour soi, dès 2 joueurs, 2 min 30) : **personne n'est éliminé**. Une colline
    (grand cercle doré) se tient au sol ; chaque seconde dessus rapporte 2 points à chacun, **5 points si l'on y est
    seul** (le Roi 👑), et chaque kill 2 points. Hors de la colline, un combattant sans ennemi à portée y retourne. Toutes les 30 s, la colline change de place (annoncée en pointillés 5 s avant). Les morts
    reviennent au bord de l'arène au bout de 4 s, protégés 1,5 s. Le meilleur score gagne (égalité : le plus de kills) et
    reçoit la récompense de victoire du Battle Royale ; les paris sont ouverts comme en Battle Royale, pas les
    événements de bataille ni les récompenses de kill. Classement en direct dans l'arène.
  - **🎅 World Boss** (décembre, coopératif, dès 1 joueur, 2 min par partie) : le **Père Grokk** (Grokk en manteau rouge)
    et son **milliard de PV**, **communs à tout le site** : chaque partie part de sa vie restante, et les dégâts faits sont
    gardés pour de bon. L'admin le programme dans le planning (par exemple 3 fois par jour) et peut baisser sa vie maximale
    sans perdre les dégâts déjà faits (`POST /api/admin/worldboss`, panneau « World Boss » de l'admin). L'admin peut aussi corriger sa vie restante, ou la recaler sur les dégâts réellement comptés aux joueurs (le panneau affiche « PV retirés » et « dégâts comptés aux joueurs »). Contre lui, le poison de la Lame empoisonnée est plafonné (sinon 1,5 % de sa vie max par seconde) et compté au classement. Phases à 66 % et
    33 % (plus fort, plus rapide), attaques spéciales : onde de choc, **cadeaux piégés** qui tombent sur 4 héros, **charge
    de rennes** qui traverse l'arène. **Coup de pouce** : dès **4 joueurs** présents au lancement, tous les dégâts faits au
    boss sont **×2**, dès **8 joueurs ×3** (poison compris ; les bots ne comptent pas). Chaque partie rapporte 300 XP, 150 golds et 1 coffre à tous les participants. Une
    barre de vie (PV, %, repères des phases) s'affiche tout en haut de la page joueur, en direct pendant les parties, avec
    le **compte à rebours de la prochaine session** du planning.
    Quand il tombe, **tous ceux qui l'ont combattu au moins une fois** (même hors ligne) reçoivent dans leur **boîte aux
    lettres** ✉️ un colis à récupérer (**5 coffres dorés** — 3 légendaires garantis chacun —, **100 coffres, 15 clés de boss,
    100 000 golds, 5 000 émeraudes et 50 tickets de casino**), le succès **« Tombeur du Père Grokk »** (et son titre),
    l'aura **« Aurore boréale »**, la peau **« Grokk de Noël »** (le personnage devient le Père
    Grokk et frappe avec sa massue, purement visuel) et le skin de familier **Grokk de Noël** (onglet Familiers). Le
    bandeau du haut annonce ces récompenses. **L'événement finit le 31 décembre à minuit** (heure de Paris) : plus de
    partie ensuite, et une partie qui se termine après minuit ne compte plus. S'il n'est pas tombé à temps, personne ne
    gagne les récompenses de sa chute. Un colis pas encore récupéré n'est jamais chassé du courrier par les nouveaux
    messages, et celui d'un personnage créé par `!join` le suit quand il rejoint un compte.
  - **🎉 Looteur-Party** (dès 2 joueurs, bots compris) : un **mini-jeu** où les stats ne comptent pas, tiré au hasard
    à l'ouverture de la file (et annoncé dedans) ou choisi par l'admin. Au lancement, une fenêtre de jeu s'ouvre sur la
    fiche de chaque participant : **ZQSD / flèches** pour bouger, **Espace / E** pour l'action (joystick et bouton sur
    téléphone ; bouton « ⛶ Plein écran », touche F ou double-clic pour jouer en grand) ; l'arène montre la vue d'ensemble.
    Chaque jeu a son décor animé et ses sons. Dix mini-jeux de 2 min au plus (5 min pour les Runes de Simon) :
    🔴 **Laser mortel** (esquiver les lasers par leur ouverture, dernier debout), 📦 **Tapis trieur** (les cadeaux dans la
    hotte, les monstres dans la cage, sur un tapis rapide ; dans les 30 dernières secondes des monstres se cachent dans les
    paquets — un bras, une queue, une aile ou des yeux dépassent ; ton tapis s'agrandit, puis tous les scores à la fin),
    🦔 **Boule à piques** (un joueur pilote la grosse boule et écrase les autres, qui marquent en survivant),
    🍔 **Cuisine en folie** (coopération : ingrédients, gril, assiettes, service des commandes), 🧊 **Sol fragile** (les
    dalles s'usent et s'effondrent), 💣 **Patate chaude** (la bombe passe au contact et chaque passe rallonge la mèche de
    3 s ; tapis roulants qui changent de sens toutes les 10 s, chemins pavés plus rapides et caisses sur la place ; à la
    fin du temps, la partie se termine avec la **dernière bombe**, quand elle explose),
    🔮 **Runes de Simon** (5 min au plus : une suite d'au moins 3 runes montrée vite, puis le temps de courir dessus ; dans
    le désordre à partir de la 3e manche ; à 6 runes puis à 11, **toute la suite change** : nouvelle série ; 3 vies), 🤠 **Dégaine !** (méfie-toi des faux signaux, puis presse la touche affichée avant les autres ;
    dernière manche ×2), 🥋 **Sumo glissant** (pousser les autres hors du ring qui rétrécit), 🏰 **Défense du château**
    (coopération contre des groupes de monstres et des hordes). Récompenses : 1er 500 XP, 100 golds, 3 coffres ; 2e 350 XP, 70 golds,
    2 coffres ; 3e 250 XP, 50 golds, 1 coffre ; les autres 150 XP et 25 golds. En coopération, selon la médaille de
    l'équipe (or, argent, bronze). **Paris** ouverts comme en Battle Royale sur les mini-jeux où l'on s'affronte (pas en
    coopération) : miser sur un des premiers (ex aequo compris) rapporte. Pas de potion consommée. Succès « Fêtard », « Roi de la fête »… et le
    chapeau de fête (5 victoires). Chaque mini-jeu a aussi ses propres succès (filtre « 🎉 Looteur-Party » de l'onglet
    Succès : victoires, records de survie ou de points, monstres démasqués, joueurs écrasés, plats servis, passes de la
    bombe, manches de runes, tirs éclair, monstres abattus) et son skin d'exploit : visière laser, gants du trieur, casque
    à pointes, toque de chef, patins à glace, cape de l'artificier, masque runique, chapeau du shérif, mawashi du
    yokozuna, armure des remparts. Gagner les 10 mini-jeux donne « Touche-à-tout » et la légendaire aura de la fête.
  - **🎊 Tournoi Looteur-Party** (dès 2 joueurs, bots compris) : les **10 mini-jeux, chacun une fois, dans un ordre
    tiré au hasard** (présentation de 7 s, puis 7 s d'entracte entre deux jeux avec le tableau des jeux joués et le
    suivant). Aucun mini-jeu ne rapporte de récompense : chacun donne des **points secrets** selon la place (1er 12, 2e 9,
    3e 7, 4e 5, 5e 4, 6e 3, 7e 2, les suivants 1 ; ex aequo : mêmes points ; en coopération, selon le
    score personnel de chacun). Les points ne sont **jamais montrés** avant la toute fin. Classement final : points, puis mini-jeux gagnés,
    puis somme des places, puis au hasard. Ensuite, la **cérémonie** sur la scène du théâtre de Lilith : tous les joueurs
    alignés, puis les boss arrivent un par un et éliminent le **moins bon d'abord**, jusqu'au 2e (Grokk l'écrase de tout
    son poids, Grignotor le gobe, Pyrax le brûle, le Magicien le change en grenouille, la Liche le gèle, Maexxna
    l'emporte dans un cocon, Ether lui prend son âme, Lilith le griffe, Daedra le carbonise) ; une tombe garde sa place.
    Il en reste un : les boss l'entourent lentement, zoom inquiétant… puis ils le lancent en l'air en boucle pour
    l'acclamer, et le **tableau des résultats** apparaît en transparence. Durée : 15 à 20 min. Récompenses selon la place
    (même les derniers gagnent) :

    | Place | XP | Golds | Coffres |
    |---|---|---|---|
    | 1re | 5000 | 1000 | 25 |
    | 2e | 4000 | 800 | 20 |
    | 3e | 3300 | 650 | 16 |
    | 4e | 2800 | 550 | 13 |
    | 5e | 2400 | 450 | 11 |
    | 6e | 2100 | 400 | 10 |
    | 7e | 1900 | 350 | 9 |
    | suivants | 1500 | 250 | 7 |

    **Paris** sur le champion pendant la file. Pas de potion consommée. Chaque mini-jeu joué compte pour les succès de la
    Looteur-Party (parties, victoires, records). Succès du tournoi : « Invité d'honneur » (1 tournoi), « Habitué du
    podium » (5 podiums), « Acclamé par les boss » (1 victoire), « Idole des boss » (5 victoires). Musique : roulement de
    tambour pendant les éliminations, « Commendation Ceremony » dès que les boss acclament le champion.
  - **Tournoi** (dès 2 joueurs, 32 au plus) : un **tableau à élimination directe**. Les combattants sont classés par
    puissance et appariés dans l'ordre (les plus forts ensemble, les plus faibles ensemble) ; avec un nombre impair, les
    trois plus faibles se départagent dans un **1v1v1** (même règle aux tours suivants : 7 joueurs → 2 duels + 1v1v1, puis
    une finale à trois). Les matchs se jouent un par un : entre deux matchs, l'arène montre **l'arbre** (les têtes des
    joueurs, le vainqueur qui **monte** jusqu'à sa nouvelle place, le perdant qui **reste grisé**, le prochain match qui
    clignote). Chaque match repart à pleine vie, le plus faible du match est renforcé (comme en Battle Royale), une zone
    se referme à 30 s et, à 90 s, le plus en forme gagne. Gains : 100 XP de participation, puis pour chaque match gagné au
    tour r (0 = premier tour) **120 + 60 r XP, 15 + 10 r golds et 1 coffre** ; le **champion** gagne en plus 600 XP,
    100 golds et 3 coffres (16 joueurs : 1 540 XP, 220 golds, 7 coffres). On **parie sur le champion**. Pas de
    récompense de kill ni d'événement de bataille. L'historique de chaque participant garde **l'image de l'arbre**.
  - **Guerre des clans** (deux équipes, dès 2 joueurs, 3 min) : **🔴 Rouges contre Bleus 🔵**. On choisit son camp avec
    `!rouge` / `!bleu` dans le chat ou les boutons de la fiche personnage (`!join` place dans l'équipe la moins nombreuse) ;
    on peut changer d'équipe tant que la bataille n'a pas commencé. Chaque équipe a un **cristal** dans son camp (400 PV +
    60 par adversaire), qui tire sur les ennemis proches : détruire le cristal adverse = victoire. Les combattants foncent
    vers le cristal adverse, mais défendent le leur et répondent à qui les colle. Les morts reviennent dans leur camp au
    bout de 5 s, puis **5 s de plus à chaque mort** (30 s au plus). L'équipe la plus faible est renforcée selon la
    **puissance totale** de ses membres (pas leur nombre) : × √(puissance forte ÷ puissance faible), jusqu'à ×1,75 en vie
    et dégâts. À 1 min 30, **mort subite** : les cristaux prennent ×3 ; à 3 min, le cristal le moins entamé
    gagne. Chaque membre de l'équipe gagnante reçoit 600 XP, 120 golds et 3 coffres, le **MVP** (le plus de dégâts) 3 coffres
    de plus. Les **paris** se font sur une équipe.
  - **Golden Shower** (mode bonus, dès 1 joueur, 75 s) : **pas de combat**. Les personnages se baladent au hasard et
    ramassent ce qui tombe du ciel : une pluie de pièces (1 gold chacune), des **coffres** en parachute (plus rares) et
    des bonus (💰 sac de 25 golds, 🧲 aimant, ⭐ étoile de vitesse). La **Chance** agrandit le rayon de ramassage, la
    **Vitesse** fait parcourir plus de terrain. Les 15 dernières secondes : **JACKPOT** (pluie ×3, pièces à 2 golds).
    Ambiance « bonus game » : lumière dorée et rayons, arc-en-ciel pendant le jackpot, compteur géant, podium et
    confettis à la fin. Chacun **garde son butin** (+1 coffre pour le meilleur ramasseur) ; ni paris ni potion consommée.
  - **Raid de Donjon** (coopératif, dès 1 joueur) : salles successives de gobelins, slimes, chauves-souris,
    squelettes archers, et deux monstres **venimeux** dont les coups empoisonnent : le rat pestiféré (dès la salle 2) et
    le gobelin violet (dès la salle 4) ; aussi en Expédition. Ils sont plus nombreux et plus forts à chaque salle, avec un chef 👑 toutes les 5 salles. Entrée par la
    gauche, sortie par la droite, fondu au noir et grand « SALLE X ». L'ambiance change toutes les 5 salles : Cachots,
    Crypte oubliée (flammes vertes, toiles), Forges infernales (lave), Abysses (yeux dans le noir), puis le Néant.
    Pas de réapparition ; les survivants récupèrent
    30 % de vie entre deux salles. Récompense pour tous selon la salle atteinte : 5 → 50 XP / 50 golds, 10 → 150 / 150,
    15 → 1 coffre + 300 / 300, 20 → 2 coffres + 500 / 500, puis +1 coffre et +250 toutes les 5 salles.
  - **Sondage du chat (Donjon)** : après chaque salle de chef (5, 10, 15…), le raid se met en pause **60 s** et tout le
    monde vote (participant ou simple spectateur) entre **2 bonus tirés au hasard** parmi 13, avec la commande du bonus
    dans le chat (`!vie`, `!or`…) ou `!1` / `!2`, ou avec les boutons de la fiche personnage. Une voix par personne (le
    dernier vote compte), égalité tirée au sort ; l'admin peut clore le sondage plus tôt. Grand cartel « LE CHAT
    DÉCIDE ! » dans l'arène avec les voix en direct, annonce dans le chat Twitch si le compte bot est configuré.

    | Bonus | Commande | Effet |
    |---|---|---|
    | ❤️ Grand soin | `!vie` | +50 % de vie max aux survivants |
    | 💰 Pluie d'or | `!or` | 10 golds × salle à tous les participants, tout de suite (50 en salle 5) |
    | 📚 Savoir ancien | `!xp` | 20 XP × salle à tous les participants, tout de suite (100 en salle 5) |
    | 🎁 Coffre au trésor | `!coffre` | 1 coffre à tous les participants, tout de suite |
    | 🔋 Second souffle | `!stamina` | +40 % de barre de stamina aux survivants |
    | 👼 Résurrection | `!mort` | un aventurier tombé (au hasard) revient avec 50 % de vie ; proposé seulement s'il y a un mort |
    | 😡 Fureur | `!rage` | dégâts ×1,25 jusqu'au prochain sondage |
    | 🛡️ Peau de pierre | `!armure` | dégâts subis ×0,75 jusqu'au prochain sondage |
    | ⚡ Adrénaline | `!vitesse` | vitesse et vitesse d'attaque ×1,2 jusqu'au prochain sondage |
    | 🧛 Soif de sang | `!vampire` | +15 % de vol de vie jusqu'au prochain sondage |
    | 🌵 Armure de ronces | `!ronces` | renvoie 25 % des dégâts reçus jusqu'au prochain sondage |
    | 💀 Quitte ou double | `!defi` | monstres +50 % de vie et de dégâts pour le reste du raid, récompense finale ×1,2 (cumulable) |
    | 🗝️ Passage secret | `!raccourci` | le groupe saute 2 salles, qui comptent pour la récompense |

    Les golds, l'XP et le coffre vont à tous les participants humains, morts compris.
  - En coopération, les kills de monstres ne rapportent rien en eux-mêmes ; pas de paris ni d'événements de bataille.
    Difficulté réglée par simulation (des centaines de combats) dans `shared/rules.js` (`BOSS`, `DUNGEON`, `ELITE`).
    5 succès liés (Tueur de troll, Fléau des trolls, Explorateur, Aventurier, Seigneur du donjon).
- **Style néon / jeu vidéo** : logo Zer0Loot (barre du haut, accueil, écrans d'attente de l'arène), fond parquet
  Zer0Loot (`public/img/fond.webp`) assombri avec halos rose / cyan, panneaux translucides à liseré néon, titres en police
  Orbitron (Google Fonts). Les images sont dans `public/img/` (logo, favicon, fond) : il suffit de les remplacer pour
  changer l'identité visuelle. Le champ de bataille garde son décor de pré (herbe et cailloux) ; le donjon a sa salle de
  pierre avec torches.
- **Panoplies** : 6 panoplies (Nosferatu, Bastion, Ouragan, Œil de Lynx, Fortune, Ronces), chacune liée à 2 stats.
  Équiper 2 / 4 / 6 / 8 pièces d'une même panoplie donne +2 / +4 / +7 / +10 points dans ces 2 stats (comme des points de
  compétence) ; la Fortune (Chance et Esquive) donne le double : +4 / +8 / +14 / +20. Chance qu'un objet soit une pièce de panoplie : 5 % (Commun) à 25 % (Légendaire). Fusionner 3 pièces
  d'une même panoplie donne une pièce de cette panoplie.
- **Événements de bataille** (choisis par l'admin avant chaque bataille, annoncés au lancement, puis remis à « Aucun ») :
  Loot double (XP, golds et coffres ×2), Brouillard (nappes qui apparaissent / disparaissent ; on n'y est ciblé que de
  près), Zone rapide (déplacements ×5), Pluie de météores (impacts de 12 + 15 % de la vie max), ou Random.
- **Casino** (onglet Casino, musique « Luigi's Casino ») : une salle animée où se promènent les personnages des autres
  joueurs (et le sien) en lançant des répliques au hasard (« Allez, une dernière… », « Encore une défaite et Don Paolo va
  m'allumer ») — devant une table, ils parlent de ce jeu, et son propre personnage réagit à ses gains —, et neuf jeux tenus par les boss en smoking (mises de 10 à 500 golds, tirages côté serveur, grande fenêtre de jeu) :
  - **Machine à sous de Pyrax** : 3 rouleaux, trois symboles identiques paient ×5 (cerises) à ×150 (trois 7 : JACKPOT),
    deux cerises ×2 (taux de retour ≈ 94,6 %).
  - **Blackjack de Maexxna** : tirer, rester, doubler ; la banque reste sur 17 ; blackjack payé 3 pour 2.
  - **Roulette de Grokk** : européenne (0 à 36), jusqu'à 12 jetons de 10 à 100 golds (500 au total) : numéro ×36,
    douzaine / colonne ×3, rouge / noir, pair / impair, 1-18 / 19-36 ×2.
  - **Caisse de Grignotor** (100 golds) : défilé façon caisse à ouvrir, petits lots 80 % (golds, arme commune ou peu
    commune), bons lots 19 % (arme rare ou épique, Clé de boss), lots incroyables 1 % (arme légendaire, familier).
  - **Lac gelé de Givrenoire** : 25 cases dont 3 / 5 / 10 / 15 fissures ; chaque case sûre fait monter le gain, on
    encaisse quand on veut, une fissure fait tout perdre.
  - **Gobelets du mage Malvorath** : la bille sous l'un des 3 gobelets mélangés, ×2,85.
  - **Road to Heaven d'Ether** : une ligne monte des enfers vers le paradis, de plus en plus vite (×e^(0,16 t)) ; un seul
    bouton, toujours au même endroit, lance la montée puis devient STOP (ou Espace), qui encaisse la mise × le multiplicateur, encaissement automatique possible ; elle peut s'effondrer à tout
    instant (atteindre ×m : 97 % / m de chances) et tout est perdu.
  - **Chaton Fripon de Lilith** : le chaton saute de toit en toit (10 toits, ×1,05 → ×12,12) ; il peut glisser sur un toit
    inconnu (8 % à 40 % de risque, de plus en plus haut) ; on encaisse quand on veut.
  - **Course de démons de Daedra** : 6 petits démons sur une piste de lave, cotes ×2,9 à ×24 (chances ∝ 1 / cote,
    retour ≈ 95 %) ; on parie sur le vainqueur.
  - **Tickets de casino** (rapportés par Mini Lilith) : une mise gratuite de 50 golds dans tous les jeux sauf la caisse.
  Les gros gains (10× la mise ou plus, jackpots, lots incroyables) s'affichent pour tout le monde ; statistiques de
  casino dans l'onglet et dans Statistiques ; 3 succès (25 parties, jackpot, lot incroyable).
- **Survivor** (onglet Survivor, 300 golds la partie) : jeu de survie par vagues sur une grande carte (10 800 × 10 800 px,
  9 lieux-dits : village, forêt sombre, lac gelé, cimetière, champs de blé, volcan, ruines, marais, prairie fleurie, avec
  leurs ennemis favoris, aux frontières naturelles). Carte dessinée au naturel : sol lissé et fondu, routes de terre
  sinueuses vers la clairière de chaque autel et en boucle entre les lieux-dits (+10 % de vitesse sur la route), rivière du lac gelé jusqu'à la mare du marais (avec des ponts), cratère de
  lave. Projectiles animés en douceur ; ceux des ennemis sont rouges (ou colorés pour les boss) avec un contour. On se déplace avec **ZQSD** / les flèches (ou au doigt) ; les armes attaquent seules. Tout est
  simulé par le serveur (la position envoyée est bornée à la vitesse permise). **Les stats habituelles ne comptent pas** :
  base commune (120 PV, vitesse 150…), améliorée seulement par la méta-progression du Survivor. Musique : *Last Battle*
  (`public/audio/survivor.mp3`).
  - **Lieux-dits** : chacun a un effet tant qu'on y est (guide dans le camp, rappel dans le HUD). Village : +1 PV/s mais
    −25 % d'XP (camper au centre ne paie plus) ; forêt +30 % d'XP (ennemis +20 % de vie) ; lac : ennemis ralentis de
    25 % ; cimetière : gemmes ×2 (ennemis +15 % de vie) ; champs +15 % de vitesse et +30 % d'aimant ; volcan +30 % de
    dégâts mais −1,5 PV/s (jamais mortel) ; ruines +15 % de critiques ; marais +25 % de zone (−10 % de vitesse) ; prairie
    +50 % d'aimant et +0,5 PV/s.
  - **Exploration** : un **autel** par lieu-dit (2 s dessus → bénédiction de 40 s : ses bonus × 1,5, partout et sans
    contrepartie, + 25 % des PV ; recharge 150 s), des **éclats d'émeraude** loin du joueur (+1 émeraude chacun, toutes
    les 30 s, 4 au plus) et un **trésor gardé** à 90 s puis toutes les 150 s (une élite et 6 gardiens qui restent à leur
    poste ; 2 améliorations + 3 émeraudes). Mini-carte et flèches au bord de l'écran pour les trouver.
  - Vagues de 30 s (monstres du donjon, de plus en plus nombreux et costauds), un ennemi d'élite toutes les 50 s (coffre
    d'une amélioration), un **boss toutes les 5 vagues** (la vague suivante attend qu'il soit vaincu ; ignoré 3 min, il s'enrage : vitesse et dégâts ×1,5) (Grokk, Maexxna, Grignotor, Pyrax, Givrenoire, Malvorath, Ether,
    Lilith, Daedra, puis le cycle reprend plus fort), avec son attaque spéciale ; vaincu, il laisse un coffre de 3 améliorations.
    Les trois derniers enchaînent plusieurs attaques : Ether esquive 30 % des coups et va 10 % plus vite que les autres, devient intangible en invoquant des
    mains spectrales, hurle et lance des âmes ; Lilith se cache parmi des illusions qui explosent, disparaît puis bondit,
    lance des cartes ; Daedra enferme le joueur entre des **colonnes de feu infranchissables**, fouette de loin et invoque des
    démons de feu.
  - Gemmes d'XP → montée de niveau (partie en pause) : choisir entre 3 (ou 4) améliorations. **8 armes** (Épée, Dagues,
    Baguette magique, Aura de feu, Hache, Foudre, Orbes gardiens, Fiole d'acide ; 8 niveaux chacune, 6 au plus) et
    **25 objets** cumulables (Cœur, Armure, Bottes, Gantelet, Grimoire, Cristal, Aimant, Trèfle, Couronne, Pomme dorée,
    Duplicateur, Cape d'ombre, Armure d'épines, Croc de vampire, Sablier, Plume du vent, Œil de faucon, Bouclier runique,
    Bourse de gemmes, Boussole, Cor de guerre, Gourde de soin, Talisman du vent, Rune de givre, Tome des possibles ;
    6 au plus).
  - **Eau** : la rivière, le lac gelé et la mare divisent la vitesse par deux (joueur et monstres) ; les ponts restent au sec, et un ponton de planches porte la route là où elle longe l'eau (au marais).
  - **Bonus au sol** : poulet (soin), aimant, **Montre** ⏱️ (10 s de temps ralenti pour les monstres et leurs projectiles,
    pas pour le joueur) et **Bombe** 💣 (plus rare : tous les monstres normaux à l'écran explosent ; élites à moitié, boss épargnés).
  - **Évolutions d'armes** : une arme au niveau 8 + son objet → le prochain coffre la transforme (cinématique) : Lame du
    Héros (Épée + Gantelet), Tempête de lames (Dagues + Bottes), Sceptre des arcanes (Baguette + Grimoire), Sanctuaire
    ardent (Aura + Cœur), Hache du Titan (Hache + Armure), Couronne d'orage (Foudre + Couronne), Anneau éternel (Orbes +
    Sablier), Marée d'acide (Fiole + Cristal). Recettes et découvertes dans le camp.
  - **Gardiens légendaires** : 2 ou 3 (au hasard parmi 8, un par lieu-dit) dorment dans leur antre ; on en réveille un en
    restant 3 s sur son sceau (un seul à la fois, il se rendort si on s'éloigne). Vaincu : +15 émeraudes et un coffre de 3.
    Au marais, Ether des brumes (mains spectrales, intangible) ; à la prairie, Lilith des prés (cartes, disparition et bond).
  - **Sanctuaires maudits** (6 au hasard, cumulables) : monstres +10 % de dégâts et de vitesse, émeraudes +10 % chacun.
    **Encerclement** toutes les 4 vagues, **chariot doré** qui fuit (gemmes et 3 émeraudes), **jour et nuit** (cycle de
    5 min, 1 min de nuit à la vision réduite, soir doré et aube rose).
  - **Armes secrètes** (objectifs cumulés sur toutes les parties) : Boomerang (15 gardiens vaincus), Faux lunaire
    (30 chariots dorés), Pluie d'étoiles (50 sanctuaires maudits). **Défis du jour** : 3 par jour, 10 émeraudes chacun.
  - Fin de partie : **émeraudes** selon la vague (⌊(v − 1)(v + 8) / 4⌋ + 10 par boss + 1 par 100 monstres, × sanctuaires), une fois par
    jour **10 coffres + 3 Clés de boss** si la **vague 30** est atteinte, score = 10 × secondes + monstres + 1 000 par boss
    (classement des meilleurs scores).
  - **Méta-progression** (émeraudes) : 13 améliorations des stats de départ (Vitalité, Puissance,
    Carapace, Hâte, Célérité, Envergure, Attraction, Croissance, Récupération, Fortune, Avidité, Relance, Seconde vie),
    déblocage des armes et objets dans les tirages, armes de départ (l'Épée est la seule au début). Tous ces prix ont
    été baissés de 60 % (×0,4, `SURVIVOR_PRICE_MULT`) : Vitalité 1 à 50 émeraudes, Seconde vie 16 000, objets de 600 à
    12 000, Aura 1 200 (3 200 pour commencer avec). Chaque arme et chaque objet débloqué a une **case à cocher** : décoché, il
    n'est plus jamais proposé pendant les parties (montées de niveau et coffres).
- **Pêche** (onglet Pêche, gratuit) : un petit mode tranquille, en musique lo-fi (4 morceaux qui s'enchaînent en boucle). Le
  personnage et son familier sont dans une barque sur un lac (ciel selon l'heure réelle, chalet sur pilotis, nénuphars, famille
  de canards, avion et montgolfière aux banderoles drôles, libellules le jour, lucioles et lanterne la nuit). Un seul bouton
  (clic, Espace ou E) : lancer la ligne ; une silhouette approche du bouchon et le tapote — il faut cliquer quand il **coule**
  (trop tôt ou trop tard : raté) ; puis, dans la barre de remontée, **maintenir** le clic fait monter la zone verte, qui
  retombe avec de l'élan quand on relâche : la garder sur le poisson remplit la jauge, sinon elle se vide. Plus le poisson
  est rare (commun gris, peu commun vert, rare bleu, épique violet, légendaire orange), plus la fenêtre de ferrage est
  courte, la zone petite, la nage vive et la jauge longue à remplir. Un poisson ne rapporte rien d'autre que sa place au
  **Pêchédex** : 100 espèces (poissons, anguilles, méduses, poulpes, calmars, crabes, crevettes, tortues, hippocampes,
  raies, requins, étoiles de mer, axolotls… et quelques clins d'œil aux boss), certaines seulement le jour ou la nuit
  (heure de Paris), avec le nombre de prises et le record de taille ; les espèces manquantes y sont en ombre noire.
  1 fois sur 20, c'est un **trésor** : 2 coffres (70 %), 1 000 golds (10 %), 500 émeraudes (9 %), une Clé de boss (9 %) ou
  la **Canne à pêche légendaire** (2 %, skin d'arme pour toutes les classes). Pêchédex complet : la **panoplie du pêcheur**
  (bob, gilet, salopette, bottes, 2 500 golds pièce) s'achète à la boutique. 10 succès de pêche.
  Anti-triche : le serveur n'annonce rien d'avance (silhouette, touches et bouchon qui coule arrivent en direct par le
  socket), rejoue la remontée à partir des appuis du joueur pour décider de la prise, et une prise vue puis laissée
  (ligne rentrée ou relancée, ferrage raté) fait attendre 8 s avant de relancer.
  **Pêche entre amis** : on pêche sur un **étang partagé** de 8 barques (un nouvel étang s'ouvre quand il est plein). Les
  autres pêcheurs y apparaissent dans leur barque, avec leurs skins, leur familier et leur canne. Ils arrivent et repartent
  en ramant, et on voit leur ligne, leurs remontées et la prise qu'ils brandissent au-dessus de leur tête. Le **tchat** est
  sous l'étang, salon **Pêche** ouvert par défaut. Les actions des pêcheurs y défilent : poisson raté, prise, trésor,
  légendaire… (bouton 📣 pour les masquer). Un message du salon Pêche s'affiche aussi **en bulle** au-dessus de la barque de
  son auteur. Des **réactions rapides** (👋 🎉 😂…) flottent au-dessus de sa barque. À partir de 2 pêcheurs, un **banc de
  poissons** passe de temps en temps (toutes les 6 à 14 min) : pendant 60 s, les poissons rares, épiques, légendaires et les
  trésors mordent deux fois plus. **Concours du jour** : une espèce commune ou peu commune, tirée d'après la date. La plus
  grande prise de cette espèce l'emporte. À minuit (heure de Paris), les 3 premiers reçoivent leur lot par courrier :
  600 golds + 3 coffres, 300 + 2, 150 + 1. Succès « Roi de l'étang » (1 victoire) et « Légende du ponton » (10).
  **Météo** : la journée est découpée en créneaux de 2 h (heure de Paris), chacun avec sa météo, la même pour tous. C'est un
  temps calme 3 fois sur 4, sinon pluie, brume, tempête, neige ou aurore boréale, chacune animée sur le lac (averse, nappes de
  brouillard, éclairs et houle, flocons, rubans de l'aurore). Un planning montre la météo d'aujourd'hui et de demain. Chaque
  météo spéciale amène **20 espèces** qu'on ne pêche que par ce temps, soit **100 espèces des intempéries** : le Pêchédex en
  compte 200. Par météo spéciale, la moitié des prises viennent de ses espèces.
  **Boutique du ponton** (sous l'étang) : 13 **appâts** à usage unique, consommés à chaque lancer :
  - rareté plus fréquente, de 25 à 200 golds (Larme de sirène : +2 points de légendaire) ;
  - certaines formes de poissons plus fréquentes ;
  - plus d'espèces de la météo ou plus de trésors ;
  - remontée facilitée (zone verte plus grande, poisson plus lent) ou touche plus rapide.

  On y personnalise aussi sa **barque** en golds : coque, lanterne, ancre, fanion et figure de proue. On essaie une pièce
  avant de l'acheter, et les autres pêcheurs la voient.
  **Série** 🔥 : chaque poisson pêché d'affilée la fait grimper, un poisson raté ou perdu la remet à zéro. Il y a un classement
  « Pêche streak » et les succès « Main sûre » (25) et « Imperturbable » (100). Après une prise, 1 s de pause : un clic de
  trop ne fait plus disparaître la carte du poisson.
- **Maison** (onglet Maison) : sa propre maison, achetée et décorée en émeraudes. **47 meubles** (assises, tables, lits,
  rangements, lumières, plantes, tapis, décoration murale, loisirs, prestige ; de 250 à 75 000 émeraudes) à placer soi-même
  dans la pièce (glisser-déposer, clic droit pour retourner, double-clic pour ranger), façade (murs, toit, fenêtres, porte,
  jardin) et intérieur (papier peint, sol) à personnaliser, agrandissement (studio 9 × 6 → maison 13 × 8 à 12 000 →
  manoir 17 × 10 à 90 000). Son personnage s'y promène. Les meubles et options donnent des **points de déco** → niveau de
  décoration (20 au plus) → la **boîte aux lettres** reçoit un courrier toutes les 6 h (4 en attente au plus : 180 + 120 × niveau golds,
  6 émeraudes par niveau, 0,12 coffre par niveau, une Clé de boss dès le niveau 3, une potion une fois sur deux). On peut **visiter** les maisons des autres et leur laisser un ❤️.
  **Enclos sur la façade** : à droite de la maison, son enclos à familier en miniature (la déco achetée dans l'onglet
  Familier et le familier principal qui s'y promène), aussi chez les autres joueurs qu'on visite ; un clic sur le sien
  ouvre l'onglet Familier.
  **Façade animée**, au rythme de l'heure réelle (comme l'enclos du Familier) : soleil qui traverse le ciel, crépuscule orangé,
  nuit étoilée avec lune, fenêtres et lanternes allumées qui s'éteignent peu à peu après minuit ; avion publicitaire (« Casino Zer0Loot ! Le casino de la déchéance ! »…), Pyrax, montgolfière,
  chauves-souris dans le ciel, et d'autres joueurs qui passent devant la maison en lâchant des petites phrases.
  **Aperçu avant achat** : un clic sur une option de style pas encore achetée l'affiche sur sa maison (barre « Aperçu »
  avec Acheter / Annuler) ; « 👁️ Essayer » sur un meuble de la boutique le pose dans la pièce pour voir, à acheter et
  garder à cette place ou à annuler.
- **Familiers** (onglet Familier) : un boss vaincu (Combat de Boss, Boss Rush, Défi des boss) a **5 % de chance** de
  laisser sa version miniature à chaque héros (une espèce par boss ; un doublon donne 150 XP au familier et un festin).
  Dans un **enclos animé** (ciel selon l'heure, objets achetés, familier qui se promène et réagit), le familier
  **principal** a faim, soif et envie de jouer (besoins qui baissent avec le temps). Si sa satisfaction est d'au moins
  50 %, il ramène une **trouvaille** toutes les 4 h (plus souvent avec ses niveaux, 3 en attente au plus) : arme (Troll),
  golds (Dragon), XP (Magicien), coffre (Mimic), potion et parfois une Clé de boss (Liche), armure ou bijou (Maexxna),
  émeraudes (Ether), ticket de casino (Lilith) ou, au hasard, la trouvaille d'un autre boss (Daedra).
  On le caresse, on joue avec lui, on le nourrit (épicerie ; chaque espèce a son plat préféré) : il gagne de l'XP et
  des niveaux (20 au plus). Objets d'enclos à acheter une fois (fleurs, lanternes, gamelle, fontaine, coffre à jouets,
  mare, niche, statue). **3 jours d'affilée au-dessus de 80 %** : il devient **compagnon de combat** et suit son héros
  dans l'arène (cosmétique). Les autres familiers se reposent (leurs besoins ne baissent pas). Le compagnon de combat
  et le principal sont **indépendants** : on peut garder un familier 🔒 « en bataille » (par exemple Mini Lilith, pour
  son allure) et mettre un autre familier en principal pour ses trouvailles (Mini Pyrax et ses golds) ; la collection
  propose « ⭐ Choisir comme principal » et « 🔒 ⚔️ Garder en bataille » sur chaque familier.
  Sous l'enclos, le **journal des trouvailles** liste les 40 dernières (quel familier, quoi, quand) avec le total de
  tout ce que les familiers ont rapporté depuis le début (trouvailles, golds, XP, coffres, potions, clés, objets, émeraudes, tickets).
- **Succès** : 88 succès (batailles, kills, victoires, niveaux, coffres, légendaires, recyclage, forge, paris, casino, chaque boss,
  donjon, Roi de la Colline, Guerre des clans et MVP, Golden Shower, Expédition, reliques, Défi des boss, alchimie,
  techniques, panoplies…) avec barre de progression. Terminé → bouton « Récupérer » (golds selon la difficulté) et possibilité de
  porter son nom comme titre, affiché sous le pseudo dans l'arène et dans les classements.
- **Planning des parties** (page admin, section 📅 Planification) : créneaux hebdomadaires en heure de Paris (jours,
  heure, mode de jeu et boss). L'heure choisie est celle du **lancement** : la file s'ouvre **15 minutes avant**
  (annoncée dans le chat ; un créneau à 14 h ouvre la file à 13 h 45), puis la partie se lance toute seule à l'heure
  dite (annulée s'il manque des joueurs). Si une partie est en cours à l'ouverture, la file s'ouvre dès qu'elle finit et
  dure jusqu'à l'heure du créneau (2 min au moins), au plus tard 15 min après celle-ci ; sinon le créneau est sauté.
  Côté joueurs, un bandeau à côté de « Arène en direct » annonce le prochain mode et le temps restant (puis « file
  ouverte » avec le compte à rebours du lancement) ; un clic ouvre le planning de la semaine, présenté en agenda : une colonne par jour, la journée en heures, chaque créneau placé à son heure (couleur du mode, prochain créneau mis en avant, ligne rouge de l'heure actuelle).
- **Classements** (top 10, podium pour le top 3, page perso et page admin) : mini-jeux gagnés (Looteur-Party : 1re
  place, ou médaille d'or en coopération), batailles jouées (tous les modes du stream, Looteur-Party comprise), record de profondeur
  en Expédition, record de salle du Raid de Donjon, record de vague au Survivor, coffres ouverts, légendaires sortis
  des coffres, jackpots au casino, profits positifs au casino (gagné − misé, les plus gros gagnants), profits négatifs au
  casino (misé − gagné, les plus poissards en haut) et joueurs les plus riches (golds possédés en ce
  moment). Chaque classement indique ce qu'il compte.
- **Abonnements Twitch** : chaque sub, resub ou sub offert rapporte 5 000 golds à celui qui s'abonne ou qui offre
  (lu dans le chat ; les viewers sans compte les récupèrent en liant leur Twitch).
- **Outils admin** : liste de tous les joueurs (recherche), don de golds / coffres / XP / énergie / clés de boss / émeraudes / familier, effacement d'un
  visage dessiné, bannissement (déconnexion
  immédiate, retrait de la file, paris remboursés), simulation de `!join` et de sub pour les tests. **Historique global**
  (les parties de tous les joueurs, filtres par joueur et par mode) et **échanges du marché** (vendeur, acheteur, objet,
  prix) avec des signaux de comportement suspect : même vendeur → même acheteur 3 fois ou plus, objet épique ou
  légendaire bradé au prix minimum, prix 10 fois au-dessus du prix habituel de sa rareté.
- **Tirages** : générateur aléatoire cryptographique ; un test statistique (`npm test`) vérifie que les fréquences
  observées correspondent à la table. La page perso affiche l'historique réel des tirages de chaque joueur.
- **Recyclage** : bouton « Recycler » dans le coffre personnel, sélection multiple (ou par rareté), 3 golds par objet
  quelle que soit sa rareté. Les objets équipés ne sont pas recyclables ; confirmation demandée pour Épique/Légendaire.

## Calendrier de l'Avent (1er au 25 décembre)

À la première visite de la page joueur dans la journée, une fenêtre façon calendrier de l'Avent s'ouvre (et le bouton 🎄
du bandeau la rouvre) : 25 portes, la case du jour brille et un clic l'ouvre. **Un jour manqué est perdu.** Les cases du
1er et du 2 décembre 2026 (avant l'arrivée du calendrier) sont offertes avec la première case ouverte.

| Jour | Récompense | Jour | Récompense |
|---|---|---|---|
| 1 | 500 golds | 14 | 1 200 golds |
| 2 | 2 coffres | 15 | 4 coffres |
| 3 | 150 émeraudes | 16 | 400 émeraudes |
| 4 | 2 tickets de casino | 17 | 4 tickets de casino |
| 5 | 1 clé de boss | 18 | 2 clés de boss |
| ⭐ 6 | 1 500 golds + 3 coffres | 19 | 3 Plumes de phénix |
| 7 | 3 Potions de vie | ⭐ 20 | 4 000 golds + 6 coffres + 500 émeraudes |
| 8 | 800 golds | 21 | 5 coffres |
| 9 | 3 coffres | 22 | 600 émeraudes |
| 10 | 250 émeraudes | 23 | 5 tickets + 2 clés |
| 11 | 3 tickets de casino | ⭐ 24 | 1 coffre doré + 10 coffres + 3 clés |
| 12 | 1 clé de boss | 🎁 25 | **Cape de l'Avent** (exclusive) + 10 000 golds + 1 000 émeraudes + 10 tickets |
| ⭐ 13 | 2 500 golds + 5 coffres + 1 clé | | |

Ouvrir les 25 cases donne le succès « Lutin de l'Avent » (et son titre). Valeurs dans `Rules.ADVENT` (`shared/rules.js`).

## Saison de Noël (décembre)

Tout le mois de décembre (heure de Paris ; l'admin peut forcer « on » / « off »), le site passe en mode Noël : neige,
petites étoiles en haut, guirlande lumineuse, sapin et cadeaux. Des **merveilles rares** traversent l'écran, sur
n'importe quel onglet : un clic les attrape (le serveur décide de tout).

- **Flocon d'or** ou **étoile filante** : pour chaque joueur, environ une fois par heure de présence (entre 40 et 80 min).
  Lot au hasard : 150 à 450 golds, 25 à 80 émeraudes ou un objet épique.
- **Le Père Grokk en traîneau** : deux fois par jour, à des heures inconnues, pour tous les connectés. L'attraper
  rapporte **10 000 golds et une arme légendaire de sa classe**.
- Succès : « Magie de Noël », « Chasseur de flocons » (10 flocons), « Vœux exaucés » (5 étoiles), « Esprit de Noël »
  (25 merveilles), « J'ai vu le Père Grokk ! », « Ami du Père Grokk » (3 fois). Exploits : bonnet du Père Grokk, bois de
  renne dorés, tourbillon de flocons, cape des neiges.
- Boutique de saison (en décembre seulement) : bonnet du Père Noël, bonnet de lutin, bois de renne, pull de Noël et une
  arme de Noël par classe (épée sucre d'orge, arc en pain d'épices, bâton étoile, dagues glaçons, masse boule de Noël).

## Fin du monde : GROKK.EXE (17 au 31 décembre 2026)

Le site ferme le 31 décembre 2026 ; le lore en fait la faute du World Boss. Un paquet sans étiquette est apparu le
1er décembre sous le grand sapin, le Père Grokk l'a ouvert… et il est devenu **GROKK.EXE**, un virus qui veut exécuter
`MONDE.SUPPRIMER()` le 31 décembre à 23 h 59.

- **Corruption du monde** (`Rules.loreCorruption`) : de 12 % le 17 décembre à 100 % le 31 au soir, divisée par trois si
  GROKK.EXE tombe. Le site se dégrade par petites touches aléatoires (`public/js/glitch.js`) : textes qui grésillent,
  textures manquantes, images « mangées », déchirures. Jamais sur un champ de saisie, toujours remis en état.
- **Dans l'arène**, GROKK.EXE est dessiné glitché (silhouettes décalées, textures manquantes, chiffres binaires) et
  hurle des répliques au début et pendant chaque combat (« MOI TOUT DÉTRUIRE 31 DÉCEMBRE ! »), reprises dans le chat
  Twitch et le tchat du site. Il vient aussi ricaner dans la Taverne de temps en temps.
- **L'enquête de l'Archiviste** (escape game, 11 fragments) : le gardien des sauvegardes laisse des fragments de son
  journal, un par énigme, à travers tout le site (terminal secret, Pêche, Casino, Maison, Survivor, Statistiques,
  World Boss…). Certains fragments restent scellés jusqu'au 20, 23 et 26 décembre à 18 h. Le dernier donne l'**antidote** :
  +15 % de dégâts contre GROKK.EXE et le succès « Antivirus ».
  - **Les énigmes sont chiffrées** dans `server/lore-data.json` (AES-256-GCM, clé tirée de la réponse par scrypt) : la
    bonne réponse est celle qui déchiffre le fragment suivant. Les réponses ne sont écrites nulle part dans le dépôt
    (public) ; le générateur et les solutions restent chez l'admin.
- **Barre du World Boss** : GROKK.EXE, corruption et compte à rebours de `MONDE.SUPPRIMER()`.
- **Fin du monde** (31 décembre à 23 h 59, ou déclenchée par l'admin) : écran de plantage sur toutes les pages, arène
  comprise, puis l'une des deux fins (GROKK.EXE tombé ou non) et le générique avec les chiffres de l'aventure.
- **La vraie fin** : quand GROKK.EXE tombe, son dernier râle détruit le site 14 s plus tard : film, site qui s'écroule,
  générique dans le vide (tous les joueurs, monstres, boss, classements, temps forts, succès), puis écran de fin
  `/fin.html` avec « Revoir la fin ». Rien n'est effacé ; « Coupée » dans l'admin rouvre le site. La vidéo (MP4) et la
  musique (MP3) s'envoient depuis la page admin (« La fin de Minilooteur ») et restent dans `DATA_DIR/fin`, jamais dans le
  dépôt ; « Répétition » la joue pour l'admin seul. Connexion admin une fois le site détruit : `/index.html?admin=1`.
- **Admin** : panneau « GROKK.EXE » (corruption, joueurs par étape, premiers enquêteurs, fin du monde auto / maintenant
  / coupée, heure de `MONDE.SUPPRIMER()`, lever les sceaux de date, faire parler GROKK.EXE).

## Sons

Les **effets sonores** sont synthétisés dans le navigateur ([`public/js/sound.js`](public/js/sound.js)), sans fichier.
Les **musiques** de partie sont des MP3 dans [`public/audio/`](public/audio/) (128 kbit/s, volume normalisé à -16 LUFS),
jouées en boucle pendant le combat, une par mode :

| Mode | Musique | Fichier |
|---|---|---|
| Battle Royale | « Not dead YET! » (battle theme, remix chiptune) | `battle-royale.mp3` |
| Combat de Boss | BOSSFIGHT — « Milky Ways » | `boss.mp3` |
| Raid de Donjon | Mattashi — « The Final Battle » (Epic 8-Bit Orchestral Battle) | `donjon.mp3` |
| Ruée vers l'or | « YV Remix » | `ruee.mp3` |
| Looteur-Party (tous les mini-jeux) | « Aquatic Race » (Super Mario Galaxy) | `party.mp3` |
| Tournoi Looteur-Party : éliminations de la cérémonie | « Drum Roll Sound Effect » | `party-roulement.mp3` |
| Tournoi Looteur-Party : acclamation et résultats | « Commendation Ceremony » (Mario Kart: Double Dash!!) | `party-ceremonie.mp3` |
| World Boss (le Père Grokk) | « Carol of the Bells » | `worldboss.mp3` |

Le Roi de la Colline, la Guerre des clans et le Tournoi reprennent la musique du Battle Royale.

## Performances (grosses parties)

Le jeu doit tenir un raid de boss ou une Looteur-Party à 50 joueurs sans faire tomber les navigateurs :

- **Réseau** : les images du combat (`frame`, 20 par seconde) ne partent qu'aux pages qui affichent l'arène
  (room `arena`, rejointe par `arena:join`) et aux participants ; les autres pages (marché, pêche, casino…) ne les
  reçoivent plus. Elles sont allégées par `shared/framesync.js` : nom, apparence, classe… ne sont renvoyés que
  lorsqu'ils changent, avec une image complète toutes les 20 images (≈ 5 fois moins de données). La file (`queue`)
  est regroupée à 4 envois par seconde au plus pendant les rafales de `!join`, de paris ou de votes.
- **Rendu** : effets plafonnés, rien n'est dessiné ni accumulé quand la page est cachée, pseudos en cache,
  combattants morts et familiers dessinés depuis une image en cache (le filtre gris coûtait une passe complète par
  forme), halos coupés quand il y a foule ou que l'image ralentit.
- **Sons** : 24 par seconde au plus, jamais deux fois le même en 45 ms, aucun dans un onglet caché.

Mesures (raid de la Liche à 50 joueurs, navigateur sans carte graphique) : 6 → 17 images par seconde, sans
l'effondrement de fin de combat (1,7 image/s avant) ; dessin 27 → 9 ms par image ; 785 → 165 Ko/s par page
d'arène, rien pour les autres pages.

## Dessin et animations des boss

Chaque boss est dessiné à la main en canvas dans son propre fichier (`public/js/boss-<id>.js`, outils communs dans
`public/js/boss-art.js`), avec des animations qui suivent le combat sans rien changer aux règles :

| Boss | Dessin | Animations marquantes |
|---|---|---|
| Grokk le Troll (et le Père Grokk) | Troll massif à la tête enfoncée dans les épaules, massue (bonnet, barbe et sac de cadeaux pour le Père Grokk) | Marche lourde avec poussière, massue levée puis abattue, rocher (ou cadeau) lancé ; à la mort il chancelle, lâche sa massue et tombe en arrière |
| Pyrax le Dragon | Écailles, ailes membraneuses, long cou, cornes, queue | Battements d'ailes et vol, souffle de feu ; à la mort il rugit vers le ciel puis s'effondre, la tête retombant au sol |
| Malvorath le Magicien | Capuche au visage dans l'ombre, barbe, haut col pointu, cape, bâton | Incantations du bâton et de la main libre ; à la mort la robe se vide en fumée et la capuche tombe au sol |
| Grignotor le Mimic | Coffre en planches cerclé de fer, dents, langue, pièces dans la gueule | Morsure, vomi de butin (armes, os, bile, pièces), bond, couvercle arraché à la mort |
| Givrenoire la Liche | Squelette en robe, phylactère dans la cage thoracique, couronne de glace, bâton au crâne gelé | Nova de glace, âmes aspirées, pics de givre, robe qui s'effondre à la mort |
| Maexxna | Grande araignée, sablier rouge, 8 pattes articulées | Démarche en tétrapode, pendue au plafond, jets de venin et de toile, bond, se retourne à la mort |
| Ether le Fantôme | Spectre en linceul, collier de fer et chaîne, bras spectraux | Cri, chaîne lancée, intangibilité, s'efface en laissant s'envoler son âme |
| Lilith le Chat | Chatte calico au haut-de-forme, nœud et grelot | Coups de griffe, éventail de cartes, bond, disparition (ne reste que le sourire), s'efface en gardant son sourire |
| Daedra la Succube | Démone ailée, cornes, corset, fouet | Claquements de fouet, cercles et colonnes de feu, embrasement, se consume en cendres à la mort |

## Décors de l'arène

Chaque boss a son arène (aussi en Boss Rush, où le décor suit le boss en cours, et au Défi des boss), comme certains
modes (`public/js/arena-themes.js`) :

| Partie | Décor |
|---|---|
| Grokk le Troll | Forêt : frondaisons, racines, champignons, feuilles mortes qui tombent, lucioles |
| Pyrax le Dragon | Zone volcanique : basalte fendu, rivières de lave, braises qui montent |
| Malvorath | Sanctuaire : dallage violet, grand cercle de runes qui s'illumine, chandelles |
| Grignotor le Mimic | Salle au trésor : tapis rouge, montagnes d'or qui scintillent, coffres |
| Givrenoire la Liche | Champ de neige, mares gelées, sapins enneigés, blizzard |
| Maexxna | Grotte couverte de toiles, cocons, champignons luminescents, araignées au bout de leur fil |
| Ether le Fantôme | Cimetière dans la brume, tombes, arbres morts, feux follets |
| Lilith le Chat | Scène de théâtre de magie : rideaux rouges, cartes à jouer, poursuites |
| Daedra la Succube | Enfer d'obsidienne : pentacle rougeoyant, chaînes, braseros |
| Tournoi | Colisée : piste de sable, gradins, foule qui s'agite, étendards |
| Guerre des clans | Cour du château : pavés, remparts, herse, bannières rouges et bleues |
| Golden Shower | Nuage dans le ciel : arc-en-ciel, soleil, blocs dorés |
| Roi de la Colline | Sommet au-dessus d'une mer de nuages |

Le Battle Royale garde son pré et le Raid de Donjon ses salles. Les décors restent sombres ou doux au centre pour que
les combats restent lisibles.

Pour changer une musique, il suffit de remplacer le fichier (même nom) ; la liste est dans `TRACKS` (`sound.js`).

**Volume** : en haut des pages perso et admin, deux curseurs, **🔊 Sons** (combats, début et fin de partie, coffres…)
et **🎵 Musique**. Un clic sur l'icône coupe / remet ; bouger le curseur Musique sans partie en cours fait entendre un
extrait. Les réglages sont mémorisés par navigateur. Les fenêtres de coffre et de forge gardent un bouton pour couper
les sons.

| Moment | Son |
|---|---|
| Ouverture de la file / inscription d'un viewer | Cor d'appel / petit « pop » |
| Début de bataille | Clairon médiéval + timbales, puis la musique du mode en boucle (fondu à l'arrêt) |
| Coups, kills | Cliquetis discrets, impact |
| Victoire | Fanfare triomphale + roulement + cymbale |
| Ultime / potion | Montée d'énergie + accord (couleur selon l'ultime) / glouglou + éclat |
| Combat de Boss | Rugissement du Troll (début, changements de phase), alerte et impact des attaques spéciales, explosion + pièces |
| Raid de Donjon | Porte qui grince à chaque salle, petite fanfare de salle terminée, marche funèbre en cas d'échec |
| Équiper / déséquiper | Cliquetis métallique montant / son sourd descendant |
| Ouvrir un coffre / acheter un coffre | Souffle magique / « ka-ching » + pièces |
| Recycler | Broyage + pluie de pièces |
| Point de compétence, récompense reçue | Petit arpège / pièces |

Dans OBS, le son de l'arène passe par la source navigateur `/arena.html` (cocher « Contrôler l'audio via OBS ») ;
le volume s'y règle dans le mixeur d'OBS (la page arène n'a pas de curseurs).

Toutes les valeurs d'équilibrage sont centralisées dans [`shared/rules.js`](shared/rules.js).

## Structure

```
server/
  index.js    serveur Express + Socket.IO, routes, sessions, récompenses
  battle.js   file d'attente et simulation du combat (côté serveur, 20 ticks/s) : tous les modes, boss et Boss Rush
  market.js   marché entre joueurs (ordres, courrier, historique)
  finale.js   la vraie fin : chute de GROKK.EXE, site fermé, fichiers et données du générique
  lore.js     fin du monde GROKK.EXE : corruption, enquête chiffrée (lore-data.json), antidote, générique
  bets.js     paris sur le vainqueur (mises, répartition des gains, remboursements)
  game.js     personnages : XP, coffres, objets, équipement, liaison Twitch
  twitch.js   lecture du chat (tmi.js), bot, OAuth
  db.js       stockage JSON (data/db.json)
shared/rules.js  règles et formules (utilisées par le serveur et le navigateur)
shared/framesync.js  allègement des images du combat (champs fixes envoyés seulement quand ils changent)
public/          pages HTML, CSS et scripts du navigateur (pets.js : onglet Familier et enclos animé)
test/            tests (npm test)
```

## Limites du prototype

- Les tirages enregistrés dans « Tes tirages » ne comptent que les coffres ouverts depuis l'ajout de cette fonctionnalité.
- Stockage dans un fichier JSON : très bien pour tester, à remplacer par une vraie base (SQLite/PostgreSQL) en production.
- La liaison « par pseudo » n'est pas sécurisée : configure l'OAuth Twitch avant d'ouvrir le site au public.

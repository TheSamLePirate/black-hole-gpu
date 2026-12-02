# Plan — le mode Guerre AAA (flotte, interceptions, dégâts, éjection, théâtre France, réseau)

Date : **1ᵉʳ décembre 2026**. Base : `main` à `5ca05fa2`. Demandé par Sam : « Mission war (solo avec ailiers IA et réseau),
décollage porte-avions, destruction de cibles au sol et d'avions de ligne, bateaux, chars, dogfight, appontage (France,
Alpes, Côte d'Azur) ; outil de création de mission et modèles ; interactions F-35 ↔ A320 (formation, détournement,
moteur détruit, incarner un autre avion de la formation par la roue) ; gestion de flotte ; A320 ravitailleur ; A320 en
guerre (cargo, ravitailleur, bombardier) ; dégâts (mitrailleuse, surfaces perdues, feu moteur) ; éjection du F-35 ; tout
en réseau ; de super e2e pour confirmer. »

**Statut : plan écrit le 1ᵉʳ déc. ; W1–W13e faits ; W14 (écrans pro) en cours (2 déc.).**
**Mode de travail : normal** (Sam, 1ᵉʳ déc.) : chaque lot vérifié au fil de l'eau (unitaires, e2e ciblé, captures montrées).

## 1. Décisions de Sam (1ᵉʳ déc. 2026)

| Question | Décision |
|---|---|
| Mode de travail | **Normal** |
| Ordre | **Le socle flotte d'abord** : flotte et incarnation → A320 IA et interceptions → dégâts, éjection, IA de combat → théâtre France → ravitailleur A320 → réseau → éditeur et modèles → gros e2e |
| Avion de ligne réel intercepté (non A320) | **Modèle de vol A320 pour toutes les familles** : il garde son maillage et son indicatif, vole avec le modèle A320 mis à l'échelle de sa masse ; incarné, il a le poste A320 marqué « modèle A320 » |
| Après l'éjection | **Parachute, puis la roue** : caméra sur le parachute jusqu'au sol ou à l'eau, puis incarner un appareil restant de la flotte ; aucun : débriefing. En réseau, les autres voient le parachute |
| Crew (2 déc.) | **« Crew doit être capable de tout faire, sauf le manche »** : toute action du jeu (flotte, ordres, armes, radar, interceptions, missions, ravitaillement, approche…) se commande depuis la console Crew par les mêmes actions métier que la roue et TARS ; seul le pilotage direct reste au pilote |
| Après W12 (2 déc.) | **W13 — écrans du cockpit du F-35 et caméra infrarouge** (ci-dessous) |

## 2. Ce qui existe déjà (inventaire du 1ᵉʳ déc., `5ca05fa2`)

Le combat du F-35 est déjà riche ; le mode Guerre le **réutilise** et ne le réécrit pas.

- **Armes et combat** — `src/game/combat.ts` (`CombatWorld`) : AIM-120, AIM-9X, JSM, SAM, R-73, canon 220 coups, JDAM et
  cratères, leurres, radar/verrouillage, événements ; `src/controller/combat.ts` (pilotage, HUD, boules de feu), viseur
  (`gunsight.ts`), interception (`intercept.ts`), APG-81 (`game/radar.ts`), missiles 3D, unités au sol (`ground-units.ts`).
  Limite : monde de combat plat E/N/U de quelques dizaines de km ; armes du F-35 seulement.
- **Ailiers IA** — `src/controller/wingmen.ts` : 1 à 3 F-35 sur `AiJet` (`src/game/aijet.ts`, point matériel avec l'aéro et
  le F135 réels), modes form/free/break/hold/rtb/cover/attack/engage, ordres (`game/orders.ts`), 8 formations, décollage et
  atterrissage en patrouille. **Ailiers F-35 seulement, chef F-35 seulement.**
- **Ennemis** — `CombatWorld.stepAi` : machine à états sur point matériel (C4 du plan aviation ouvert).
- **Dégâts** — un nombre 0…100 pour le joueur, **sans effet sur le vol** ; épaves (`wreckfall.ts`). Les pannes A320
  (`src/a320/failures.ts` : feu moteur, extinction, hydraulique, lois) ne sont pas reliées aux coups. **Aucune éjection.**
- **Porte-avions** — Ford, Kiev, Implacable (`game/carrier.ts`, `controller/carriers.ts`), catapulte et brins
  (`game/trap.ts`), F-35B vertical (`deckland.ts`), escortes. **Charles de Gaulle : asset fourni, non construit.**
- **Cibles** — drone, chasseur, SAM, char, camion, bunker, avion de ligne, navire ; scénarios `war` et `war-airbase`
  **au Mojave** ; unités au sol immobiles.
- **Trafic réel** — ADS-B (`traffic/feed.ts`, `controller/traffic.ts`), prise en main en mission (`kind:"traffic"`,
  `trafficTaken`) en cible point matériel. **Pas pilotable, pas sur le modèle A320.**
- **A320** — joueur seulement (`fleet.active === "a320"`) ; ravitaillement en vol : ravitailleur IA « TEXACO 11 »
  (point matériel), receveur F-35 seul.
- **Flotte** — `src/fleet.ts` (vaisseaux laissés en orbite / au sol), `switchVessel`, roue générique (`ui/wheel.ts`),
  roue F-35 (`main.ts` `jetWheel`) et A320 (`ui/a320wheel.ts`). **Aucune incarnation d'un ailier, un seul avion simulé
  complètement à la fois, aucun plan de vol pour un avion non piloté.**
- **Missions** — `game/mission.ts` (objectifs, déclencheurs, débriefing), 11 missions (`game/airmissions.ts`, surtout en
  France), éditeur (`game/missionedit.ts`, `ui/missioneditor.ts`).
- **Réseau** — échantillons d'appareils (`net/proto.ts`), événements de combat (`ui/netmatch.ts`), ailiers et formations
  (`ui/netsession.ts`), modes coop/ffa/équipes, combat libre (`controller/fightproxy.ts`).
- **e2e existants** — `f35-combat`, `f35-gunsight`, `missile-cues`, `war-mode`, `war-airbase`, `f35-wingmen`,
  `net-wing-fight`, `traffic-formation`, `aar`, `carriers`, `trap`, `deckland`, `mission`, `missioneditor`, `s1-missions`.

## 3. Architecture retenue

**Une responsabilité commune avant plusieurs lecteurs** (CLAUDE.md) : *la flotte aérienne* (`src/game/airfleet.ts`, pur)
possède la liste des appareils simulés près de la Terre — leur type, indicatif, camp, rôle, modèle de vol, état de dégâts.
Le joueur incarne **un** membre ; les autres sont pilotés par l'IA (`AiJet` à profil : F-35 ou A320). L'incarnation
**échange** : le membre choisi devient l'appareil du joueur (vrai modèle de vol complet : FCS F-35 ou JSBSim/FBW A320), celui
qu'on quitte devient un membre IA à sa pose, sa vitesse, son carburant. Tous continuent d'exister.

- **Repères** : positions fixées à la Terre (ECEF, WGS84 pour hauteurs et contact — CLAUDE.md), comme les ailiers.
- **Un modèle IA à profils** : `AiJet` reçoit un profil (`AIJET_F35`, `AIJET_A320`) : aéro (tables F-35 ou `a320Forces`),
  moteur (F135 ou `CFM56_PAIR`), masses, limites de loi (A320 : 2,5 g, 33° d'inclinaison normale, 67° max). Un avion de
  ligne d'une autre famille prend le profil A320 mis à l'échelle de sa masse (décision de Sam).
- **Les dégâts** ont un propriétaire unique par appareil (`DamageState` par zones) lu par le modèle de vol (joueur et IA),
  le rendu (fumée, feu, pièces), le HUD/ECAM et le réseau.
- **Le réseau** : chaque membre a un propriétaire (le joueur qui le simule) ; l'incarnation en salle passe la propriété.

## 4. Les lots

Chaque lot (mode normal) : tests unitaires du code touché, `tsc`, Biome, `check-wgsl` si shader, `pipeline-inventory
--check` ; **un e2e ciblé** avec captures montrées à Sam ; BH-API, VOL-AVIONS (cours compris), E2E-CATALOGUE tenus.

| Lot | Contenu | Preuve attendue |
|---|---|---|
| **W1 — Flotte et incarnation** | `AiJet` à profils (F-35, A320) ; registre `airfleet` ; avions de ligne IA ajoutés à la flotte ; incarnation par la roue (F-35 et A320) et `__bh.camera.possess` ; ailiers F-35 qui escortent un A320 joueur ; le quitté devient IA à sa pose | e2e `war-fleet` : patrouille F-35 + A320 IA, incarner Deux puis l'A320 puis revenir ; poses continues, tous vivants, formation tenue |
| **W2 — Gestion de flotte** | Ajouter/retirer des appareils (F-35, A320), rôle *ailier* ou *autonome* ; plans de vol (points, altitude, vitesse) et instructions (tenir, suivre, aller à, atterrir à, orbite) pour chaque membre ; panneau de flotte sur la carte | e2e : deux A320 autonomes sur deux plans, incarnation au vol |
| **W3 — Interceptions F-35 ↔ A320** | Depuis l'A320 : « Interception » — une patrouille IA rejoint ; signaux d'interception OACI ; trois issues : **formation**, **détournement** (l'avion de ligne suivi jusqu'à l'aéroport proche, posé), **moteur détruit** (canon sur un moteur → feu, extinction, ECAM). Depuis le F-35 : n'importe quel vol réel pris en main (modèle A320), mêmes trois ordres ; incarner l'avion de ligne en formation | e2e A320 → interceptions (3 issues) ; e2e F-35 sur un vol réel |
| **W4 — Dégâts par zones** | `DamageState` : moteurs (feu, extinction), ailes/ailerons, profondeur, dérive, volets, train, réservoirs (fuite), hydraulique ; coups de canon (zone touchée par le point d'impact), éclats de missile ; effets sur le vol (F-35 : autorité et loi réduites, roulis asymétrique ; A320 : pannes de `failures.ts`) ; fumée, feu, pièces manquantes ; HUD/PCD/ECAM | unitaires zone→effet ; e2e : aile touchée → roulis, feu moteur → alarme et poussée perdue |
| **W5 — Éjection** | Poignée (touche + roue), séquence verrière/siège/fusée, parachute physique (WGS84), avion abandonné en épave ; caméra parachute ; au sol/à l'eau : roue d'incarnation ou débriefing ; réseau | e2e : éjection en vol, parachute posé, incarnation d'un ailier |
| **W6 — IA de combat (C4)** | Adversaires sur `AiJet` (vrai modèle) ; BFM : break, ciseaux, yo-yo, extension, gestion de l'énergie ; niveaux ; ailiers en combat sur la même IA | unitaires de manœuvre ; e2e dogfight 2v2 |
| **W7 — Théâtre France** | Charles de Gaulle construit et placé au large de Toulon ; Alpes et Côte d'Azur : chars et convois mobiles sur routes, DCA/SAM, bases, frégates ciblables ; mission « Guerre Méditerranée » : catapulte → frappes → dogfight → appontage | e2e de mission complète |
| **W8 — A320 ravitailleur** | A320 en ravitailleur (nacelles tuyau-panier) : joueur ravitailleur (orbite automatique ou assistée) avec F-35 IA/joueurs ; A320 IA ravitailleur à la place du point matériel TEXACO | e2e : F-35 ravitaillé par l'A320 IA ; A320 joueur ravitaillant un ailier |
| **W9 — A320 en guerre** | Cargo à protéger/détruire/détourner ; ravitailleur ; bombardier ami/ennemi (largage) ; camps | e2e : escorte cargo attaqué |
| **W10 — Réseau et Crew** | **Tous les appareils du théâtre d'opérations sur le réseau et dans Crew** (demande de Sam, 1ᵉʳ déc.) : membres de la flotte (F-35, A320, avions de ligne pris en main) avec type, indicatif, pose, dégâts par zone, rôle ; ennemis IA, cibles, navires, chars et convois, ravitailleurs, cargos, bombardiers ; parachutes ; tous dans l'image tactique de chacun et dans la console Crew (radar, ND, carte) ; incarnation en salle (propriété passée) ; interceptions | e2e deux machines (ici + kerr-mini), Crew ouvert : chaque appareil du théâtre visible et typé |
| **W11 — Éditeur et modèles** | Éditeur : flotte, rôles, plans de vol, interceptions, cargo/ravitailleur/bombardier, théâtre France ; 6 modèles de missions de guerre | e2e éditeur → mission jouée |
| **W11c — Spectateur et simulation** (demande de Sam, 2 déc.) | « Dans le jeu, les missions peuvent, en option, être suivies en spectateur, chaque avion étant en "pilote automatique war". Dans l'éditeur de mission, on doit pouvoir "simuler la mission", avec les "pilotes automatiques war". » : le pilote automatique de guerre (l'IA qui poursuit les objectifs de la mission : chasse, frappe, escorte, protection, identification, retour et atterrissage) pour chaque appareil, celui du joueur compris ; le spectateur (caméra libre et réalisateur automatique) ; « Simuler » dans l'éditeur (accéléré) avec son résultat | e2e : une mission simulée de bout en bout, son résultat ; captures du spectateur |
| **W11d — Les outils de l'éditeur** (demande de Sam, 2 déc.) | « Dans l'éditeur de mission, tous les outils nécessaires pour prévisualiser, planifier, mesurer, placer des objets… afin de pouvoir facilement créer des missions » : règle (distance WGS84, cap, temps de vol à une vitesse), recherche de lieux et d'aérodromes, placement accroché aux routes de guerre, terrains et porte-avions, annuler/refaire, dupliquer, chronologie des déclencheurs et apparitions, aperçu animé des trajectoires (unités sur leurs routes et plans de vol dans le temps), aperçu dans le jeu (caméra sur un lieu, une unité) | e2e : une mission créée avec ces outils, mesures vérifiées |
| **W12 — Gros e2e de guerre** | Campagne : porte-avions → frappes Alpes → dogfight → appontage ; interception A320 ; ravitaillement ; éjection ; réseau | captures, chiffres, coûts |
| **W13 — Écrans du cockpit F-35 et caméra infrarouge** (demande de Sam, 2 déc.) | Améliorer les écrans du PCD et y ajouter toutes les fonctions utiles ; la caméra infrarouge (EOTS) : suit les cibles, zoom, orientable à la main, bonne qualité. **D'abord une analyse** (qualité et performances : ce qui existe — `f35/pcd.ts`, PLAN-CAPTEURS S0–S9 —, les options de rendu de la vue secondaire et leur coût mesuré), soumise à Sam avant l'implémentation | analyse chiffrée ; e2e cockpit : chaque page, la caméra sur une cible qui bouge, captures ; coût mesuré |

## 4 ter. W14 — les écrans du F-35, interface pro (décision de Sam, 2 déc. 2026)

Sam, après W13e : « Ok, fais tout ça, AAA, interface PRO, cohérente, high tech » — les six pistes proposées, mode normal (chaque lot
vérifié, e2e sur kerr-mini, captures montrées).

| Lot | Contenu | Preuve |
|---|---|---|
| **W14a — Le langage commun du PCD** | `f35/pcd-kit.ts` : un en-tête de page (titre, état en pastille, données à droite), pastilles d'état par gravité (vert, cyan, ambre, rouge), champs étiquetés, tableaux à lignes touchables, barres, cadres à coins ; appliqué aux pages W13–W14 ; l'alerte missile visible sur le bandeau du haut, quelle que soit la page | unitaires ; captures de toutes les pages |
| **W14b — La fusion des capteurs (TRK)** | une page des pistes fusionnées : une ligne par objet, ses sources (radar, liaison, DAS, EOTS, TCAS, AIS, briefing), son état et son âge, une qualité, l'identité ; filtres ; un toucher sélectionne (la sélection unique) | e2e |
| **W14c — La défense** | DAS et RWR : pour chaque missile sur nous, sa manœuvre (missile infrarouge : virage dans le missile et leurres ; radar : faisceau — le cap perpendiculaire le plus proche — et paillettes), son temps d'impact ; la flèche du cap à prendre sur l'écran | e2e : un SA-11 tiré, la manœuvre proposée |
| **W14d — Les systèmes (SYS)** | la silhouette du F-35 par zones de dégâts (W4), feu moteur, fuite, train, ce qui reste (poussée, autorité, facteur de charge) ; l'extincteur | e2e : dégâts infligés, page lue |
| **W14e — La planification d'attaque** | sur l'ATK et TEAM : un temps sur cible (TOT) commun, chaque membre réglé pour y être (vitesse des F-35 IA), son avance ou retard ; le point de largage et le temps jusqu'à lui (TTR) | e2e : deux ailiers à leur TOT |
| **W14f — Le SPI partagé** | le point d'intérêt capteur (le point de l'EOTS, la sélection) envoyé à l'équipe par la liaison ; chacun le voit sur TSD, ATK, TEAM et peut y asservir son EOTS (touche SPI) — pas de flux vidéo : chaque avion regarde le point avec son propre capteur | e2e deux pages |
| **W14g — Le PCD sans souris** | le manche et la manette : choisir le portail (F16, « castle »), la page suivante (F17), le curseur TDC posé sur ce portail sans le regarder ; touches à lier aux boutons d'un HOTAS | e2e : tout fait par les touches |
| **W14h — L'EOTS au regard, à travers l'avion** (Sam, 2 déc.) | « pour l'EOTS en mode TV, un mode suivi du regard caméra : faire bouger la caméra dans la direction du regard, et ainsi voir à travers notre propre avion » : la ligne de visée asservie au regard du pilote (le casque) ; la voie TV montre alors le dehors sans la cellule ni le cockpit (comme le DAS du F-35 dans le casque) | e2e : regard vers le bas à travers le plancher, la vidéo sans le cockpit |

## 4 bis. Journal des lots

- **W1 (1ᵉʳ déc.)** — flotte et incarnation ; flight-lab `war` (2 scénarios) et option temps réel du flight-lab (`--realtime`,
  demande de Sam) ; **TCAS** : les membres de la flotte (`wng:`) exclus des avis (remarque de Sam : des alertes apparaissaient en
  formation) — témoin : sans le filtre, RA sur Deux, Trois et l'A320 pendant une jonction ; avec, aucun (`tests/airfleet.test.ts`).
  **Réseau et Crew dès W1** : l'événement `wng` portait 3 ailiers au plus et aucun type — l'A320 de flotte était coupé ou dessiné en
  F-35 chez les autres ; il porte maintenant toute la flotte (8 places), son type (`t: "a320"`) et son indicatif (`cs`), dessinés
  comme les avions de ligne du trafic ; l'image tactique (que Crew affiche) type chaque membre (« A320 », « F-35 ») et nomme
  l'avion de ligne par son indicatif. Vérifié en unitaire (`wingsOut`, l'image) ; **pas encore vu sur deux machines** (W10).
  **Flight-lab / dashboard** : rejeu 3D et texte pour un LLM (section Replay des rapports), et sa version en direct (demandes de Sam).
  **Tout l'état visuel transmis** (demande de Sam : « surfaces, train, volets, lumières… pour qu'ils soient bien affichés ») :
  `MemberVis` par membre — dessiné ici, envoyé au réseau, enregistré au flight-lab ; Crew reçoit l'image tactique (type, indicatif,
  pose) — **les surfaces et les feux des appareils de la flotte dans Crew (vues 3D/instruments d'un autre appareil) restent à faire en
  W10** ; les feux des membres ne sont pas encore dessinés par l'overlay (celui du trafic ne lit que le flux ADS-B).

- **W2 (1ᵉʳ déc.)** — gestion de flotte : `game/fleetorders.ts` (orbite, aller à, plan de vol par la `Lnav` du joueur, suivre, entrée
  d'approche), `controller/airfleet.ts` (`fleetOrder`, `fleetLand`, `fleetRemove`, rôle *ailier*/*autonome*, plan transmis à
  l'incarnation), `controller/wingmen.ts` (mode `order`, approche vers la piste du membre), panneau Flotte (`ui/fleetpanel.ts` : carte,
  liste, ordres d'un clic), roue (un sous-menu par appareil), outil TARS `fleet`. Unitaires : orbite stable (5 207–5 214 m pour 5 000 —
  4 % au-dessus du rayon, réglage à reprendre), aller à puis orbite, plan de 3 points aux hauteurs (P2 quitté à 4 499 m pour 4 500),
  suivi à 1 974 m pour 2 000, atterrissage arrêté à 17 m de l'axe ; e2e `war-fleet-orders` et flight-lab `war-fleet-orders` sur kerr-mini.

- **W3 (1ᵉʳ déc.)** — interceptions : ordre `intercept` (course, à gauche de la cible, ailes balancées, puis escorte, détournement ou
  passe canon et moteur perdu), `interceptRequest` / `hijack` / `hijackComply` (l'A320 intercepté, l'ordre d'atterrir, l'approche du FMGC ;
  avertissement puis moteur détruit s'il n'obéit pas), `interceptAct` (le F-35 sur un vol réel ou un membre : prendre, formation,
  détourner, moteur), `fleetTakeTraffic` (un vol réel du flux dans la flotte, maillage, indicatif et immatriculation gardés, modèle A320
  mis à l'échelle de sa masse — portance **et** poussée), « modèle A320 » dit à l'incarnation ; roues (secteur Interception), TARS
  (`fleet` : take, intercept_request, intercept, comply). Corrigé en route : la loi d'interception sans l'accélération de la cible (S
  autour d'un avion qui vire), une place « devant » lue comme dépassée, la poussée d'un gros-porteur non mise à l'échelle.
  Vérifié : unitaires `intercept-ops` (7) ; e2e `war-intercept` (détournement → ILS 04R de Nice engagé) ; flight-lab
  `war-intercept-divert` (posé à Nice à 3 m de l'axe).
- **Lot caméra (1ᵉʳ déc., hors W1–W12, demande de Sam : « la visée, des zooms animés, des plans avec plusieurs avions, que chaque vue
  soit cohérente, des vues cockpit F-35 où on voit les instruments, la visée, le HUD — AAA »)** — vue sujet « groupe »
  (`camera/subjectcam.ts` : plusieurs appareils dans un plan, distance tirée de leurs écarts projetés sur les axes de l'œil et de l'objectif
  visé, 80 % du cadre, si bien qu'un zoom avant grossit) ; `camera.inView(ids)` ; réalisateur (`tests/e2e/lib/director.ts`) : plans
  `group`, `cockpit` (HUD et écrans du F-35 gardés dans l'image, seulement le F-35), `from` (zoom animé), `play(shot)`, cohérence (membre
  perdu sauté, groupe de moins de deux → orbite, cadrage vérifié 1,5 s après chaque coupe, regard par les vitres seulement) ; le bandeau
  e2e hors du film. Corrigé en route : **la flotte n'était pas dessinée dans la caméra libre** (`sim.ts` : `wingShips(vc)` placée depuis la
  vue — les plans à deux montraient le pilote seul alors que le cadrage mesuré était juste), le HUD du F-35 resté dans l'A320 incarné, le
  regard du cockpit perdu à la bascule d'appareil. Vérifié : e2e `war-cinema` sur kerr-mini (captures et film). Suite : plan
  cinéma (vidéos scénarisées de qualité promotionnelle).

- **W4 (1ᵉʳ déc.)** — dégâts par zones : modèle pur `src/game/damage.ts` (zones `eng1`/`eng2`/`wingL`/`wingR`/`tail`/`fin`/`body`/`gear`,
  `zoneAt`, `hitZone`, `blastHit`, feu qui ronge le moteur, `extinguish`, `effectsOf` : poussée par moteur, portance perdue par demi-aile,
  autorité par axe et hydraulique, traînée, limite de charge, fuite, train bloqué ; `damageAero` : le roulis par le moment de la demi-aile
  perdue ; `damagePack`/`damageRead` pour la salle ; `smokePoints`). Contrôleur `controller/damage.ts` : l'avion piloté (`craftDamage`)
  et chaque membre (`Wingman.dmg`), transmis à l'incarnation ; F-35 : `AirFlight.damage`, autorité et `gMax` dans `piloting.ts`, poussée
  dans `thrustMax`, fuite, train bloqué (G refusé), extincteur (roue) ; A320 : ses pannes posées depuis l'état (`eng1-fire`, `eng1-fail`,
  `fuel-leak-l/r`, `hyd-g/b-leak`, `fctl-ths`, `fctl-yd`, `gear-ext`), son extincteur par ses propres agents (bouton FIRE, AGENT 1 puis 2 :
  `fire.ts`) ; IA (`AiJet.damage`) : portance, dérive en roulis au-delà de ses ailerons, poussée, charge. Les vrais coups : l'obus touche la
  zone de son point d'impact (`CombatEvent` `at`, `toCraft`), le missile le côté de son éclat (`from`), les ailiers touchés par l'IA ou un
  joueur ; la passe canon de l'interception passe par la zone moteur. Alarmes (`alertsOf` : `dmg-fire`, `dmg-out`, `dmg-wing`, `dmg-fctl`,
  `dmg-leak`, `dmg-gear`, `dmg-g`, avec leurs explications) ; fumée (traînées, **type 10 noir** nouveau) et flammes (reflets) ; salle :
  `wng` `d` ; flight-lab : `fleet[i].dmg`, `own.dmg`. Vérifié : unitaires `damage` (16), `intercept-ops` (6) ; e2e `war-damage` 3/3 sur
  kerr-mini (aile gauche : loi normale tenue à 0,2°, loi directe couchée à −119° en 5 s ; feu : poussée ×0,49, panne, extincteur ; ailier :
  poussée ×0,51, fumée ; A320 : ENG 1 FIRE à l'ECAM, éteint par l'agent 1). **Pas encore** : pièces manquantes à l'image (une aile qui
  disparaît), flammes en vue de spectateur, dégâts de l'avion piloté envoyés à la salle (W10), coût non mesuré.

- **W5 (1ᵉʳ déc.)** — éjection : modèle `src/game/eject.ts` (séquence US16E : verrière 0,2 s, fusée 0,3 s à 16 g, extracteur 0,5 s,
  voile principale dès 1,5 s sous 4 500 m et 110 m/s, remplie en 2,5 s ; chute WGS84 jusqu'au sol ou à la mer ; siège qui tombe à part) ;
  contrôleur `controller/eject.ts` (poignée : ⇧⌫ deux fois, roue › Éjection › S'éjecter !, `__bh.camera.eject()` ; l'avion en épave —
  `wreckfall`, `puppet`, commandes coupées ; les ailiers en orbite au-dessus du pilote ; la caméra derrière l'avion puis sur le pilote —
  vue sujet `ejc:me` ; posé : la roue « Incarner <membre> », `possess` sans appareil laissé derrière ; sans flotte, un débriefing
  d'éjection — écran « PILOTE SAIN ET SAUF » et ses chiffres, sans alarme de perte) ; maillages procéduraux `scripts/build-eject.ts`
  (siège, siège vide, voile, au sol, canot) dessinés comme les missiles ; lueur et fumée de la fusée, colonne de l'épave ; salle (`wng`
  type `ejc`) ; flight-lab `own.eject`. Corrigé en route : le pas de l'éjection non appelé quand l'épave est le `puppet` (lens.ts), l'attente
  après l'atterrissage sur l'horloge du pilote arrêtée, les ailiers suivant l'épave jusqu'au sol (d'où un « Craft lost » vu par Sam), la
  roue restée ouverte, l'écran générique de perte (vu par Sam) remplacé. Vérifié : unitaires `eject` (5) ; e2e `war-eject` 2/2 sur
  kerr-mini (voile 1,5 s, 20 g, 8,1 m/s, en mer, Deux incarné à ~1 100 m ; seul à Canjuers, posé au sol, débriefing). **Limites** : un lac
  n'est pas de l'eau (la mer seulement) ; pas de vent sur la voile ; la verrière n'est pas montrée s'envolant (le F-35 abandonné garde
  la sienne) ; coût non mesuré.

- **W6 (1ᵉʳ déc.)** — IA de combat : cerveau BFM pur `src/game/bfm.ts` (géométrie — distance, ATA, aspect, son ATA, rapprochement —,
  manœuvres `pursuit`, `lead`, `lag`, `highYoyo`, `lowYoyo`, `break`, `scissors`, `extend`, `guns`, `defendMissile`, `recover` ; pilotées
  par le vecteur portance — inclinaison et facteur de charge, `AiCmd.n` nouveau dans `aijet.ts` — ; énergie : charge limitée sous la
  vitesse de virage, vitesse de poursuite sur celle du bandit ; plancher prévu à 8 s ; visée canon au vrai temps de vol des obus et leur
  chute ; niveaux novice / normal / as) ; les chasseurs hostiles de `CombatWorld` sur `AiJet` (vrai modèle) via le plan tangent de
  l'ancrage (`geo`), leurs R-73 comme avant ; les ailiers engagés sur le même cerveau (as), leur canon ; le combat « dogfight » au large de
  Toulon ; `__bh.game.fight(id)`. Demandes de Sam pendant le lot, faites : l'e2e en temps réel (contrôlé : ×0,99), plus cinématique
  (sujets de caméra `cbt:` et `msl:`, vues missiles, vue cockpit des tirs, coupes sur les abattages), **toutes les vues montrent tous les
  détails** (le combat, ses missiles, ses lueurs placés depuis l'œil de la vue — spectateur compris), **le tremblement de la vue qui suit
  un avion** (le cache des sujets réglé sur le temps de la simulation : 0 saut mesuré en 6 s), **les traînées et effets** des ailiers IA
  et des bandits (moteurs, bouts d'ailes, voile de vapeur), **les traînées mal placées** (les points terrestres convertis par le repère
  du jeu, comme ceux des autres joueurs — plus d'axes est-nord-haut refaits à la main ; vérifié à l'image). Vérifié : unitaires `bfm` (12 :
  décisions, combat simulé — l'as offensif 21 s contre 7 au novice —, agresseur du monde de combat derrière le joueur 59 s sur 120) ; e2e
  `war-dogfight` sur kerr-mini (2 contre 2 IA, temps réel, film). **Limites** : la visée — peu de touches au canon en deux minutes, les
  victoires surtout aux AIM-9X ; le joueur n'est pas piloté par l'IA dans l'e2e (il observe) ; coût CPU non mesuré.

- **W7a (1ᵉʳ déc.)** — le *Charles de Gaulle* (R91), premier sous-lot du théâtre France : maillage fourni par Sam converti
  (`scripts/build-carriers.ts` — entrée `cdg`, carte externe ; `assets/carriers/cdg.bin` 3 387 triangles, `cdg-0.jpg`, `cdg.deck.bin`, LFS),
  matériau 87 ; sa zone d'appontage (piste oblique 8,3°, trois brins, la lentille à bâbord), ses deux catapultes, son point d'appontage
  vertical et sa voie de décollage court relevés sur la carte du pont. **Demande de Sam pendant le lot** : « les porte-avions
  sélectionnables comme piste d'atterrissage, approche aux instruments ILS » — un porte-avions en mer à moins de 150 km est en tête des
  terrains de l'approche (code `R91`, `CVN78`…, `carrierByCode`), choisi comme un terrain (`approachSelect`), armé par `ilsStart` /
  F7 : sa récupération aux instruments (Case III du F-35C, appontage vertical du B, refus en A320), au-delà de 35 km l'autopilote y vole
  d'abord (`cvTransit`, angels 6). Vérifié : e2e `war-cdg` sur kerr-mini (20261201-193553, 5/5 — catapulte 99 m et +14,5 m/s ; brin 1
  « Fair » ; le B posé sur le pont ; R91 choisi à 45 km, Case III engagée à 35,0 km). Le titre du pavé avionique du HUD et du PCD
  dit enfin la variante (« F-35B » en dur avant). **Limites** : la Case III n'est pas volée jusqu'aux brins depuis 35 km par l'e2e ;
  coût GPU de la couche de carte ajoutée (≈ 21 Mio calculés) non mesuré. **Suite** : W7b (cibles au sol, convois, frégates).

- **W7b (1ᵉʳ déc.)** — le sol et la mer du théâtre France. **Convois sur de vraies routes** : `scripts/build-war-routes.ts` tire
  d'OpenStreetMap (tuiles OpenFreeMap, couche `transportation_name`, par `ref`) la Route Napoléon (D 4085, Castellane → Senez, 17,4 km)
  et la D 14 de Cuers à Pierrefeu, figées dans `src/game/war-routes.json` ; une unité au sol suit sa route (`TargetSpec.road`,
  `Target.drive`), son convoi s'arrête 25 s quand l'un est touché, un véhicule reste bloqué derrière l'épave de son convoi. **DCA** : le
  type `aaa` (canon automoteur, maillage procédural `gu-aaa`, tourelle et tubes pointés en site et en gisement), rafales d'obus rouges sur
  ce qui vole à moins de 2,5 km, à plus de 15 m du sol et en vue (pas derrière une crête), touchant par zones comme les obus des
  chasseurs ; ses traçantes dans les reflets du combat (toutes les vues). **JDAM** : sur un véhicule qui roule, le point visé anticipé le
  long de sa route d'après le vrai temps de vol de la bombe (`dropAim`, la bombe guidée simulée). **Scénarios** : `alpes-convoi`
  (colonne de 8 dont une DCA, une DCA au col, un SA-11), `cuers-base` (abris, tour, carburant le long de la piste 11/29, deux DCA, un
  SA-11, le convoi de ravitaillement sur la D 14), `fregates` (deux frégates au large de Toulon, JSM). En chemin : les frégates du combat
  posées sur le géoïde (elles l'étaient sur l'ellipsoïde, 48 m sous la mer au large de Toulon : invisibles depuis S1) ; la grille de sol du
  combat relue toutes les 8 s (lue avant le relief fin : 290 m au-dessus de la route dans les Alpes) ; les unités du combat dessinées
  depuis l'œil de la vue (un spectateur loin de l'avion les voit) ; unités au sol et navires sujets de caméra (`cbt:`) ; le réalisateur
  des e2e rejoint un sujet lointain avant d'orbiter. Vérifié : unitaires `war-ground` (9) ; e2e `war-france` sur kerr-mini (colonne
  50 m en 5 s, DCA 18 à 22 obus en l'air tubes à 20–25°, tête détruite par la JDAM et la suivante arrêtée, convoi de Cuers 49 m en 4 s,
  deux frégates en route, JSM en vol). **Limites** : véhicules à plat sur les pentes (pas de tangage le long de la route) ; la grille de
  250 m reste grossière en montagne pour les impacts (la bombe a percuté une crête à 440 m de la cible depuis 1 400 m sol, 3,5 km) ;
  coût CPU/GPU non mesuré. **Suite** : W7c, la mission « Guerre Méditerranée ».

- **W7c–W7d (1ᵉʳ déc.)** — la mission « Guerre Méditerranée » (`guerre-med`, `src/game/airmissions.ts`) et son e2e complet. Départ sur le
  pont du Charles de Gaulle au large de Toulon (`start.carrier: "cdg"`, F-35C, emport air-sol, un ailier), catapulte ; le SA-11 de
  Cuers-Pierrefeu (ses deux canons en bonus) ; puis la colonne de la Route Napoléon (six véhicules sur la vraie route, `road` — les unités
  de mission peuvent désormais rouler sur une route du jeu et être des `aaa`), arrêtée à son char de tête, le canon du col ; alors deux
  chasseurs du nord-est, un dogfight ; enfin l'appontage. Le monde de combat de la mission couvre 100 km (Toulon → Castellane) sur un
  seul repère : positions est-nord tirées de la latitude et de la longitude, hauteurs sur l'ellipsoïde — cohérent pour les cibles, les
  armes et le dessin ; seuls les chasseurs (AiJet) volent dans le plan tangent de l'ancre, juste à quelques dizaines de km (§5 tranché
  pour ce théâtre). **Défaut trouvé et corrigé** : un appontage aux brins ne comptait pas comme « posé » pour les missions — le F-35C
  roule sur un pont qui avance face au vent, sa vitesse air au-dessus de 15 m/s, jamais garé — : l'objectif `land` d'un porte-avions
  n'était atteignable qu'en poser vertical ; désormais roulant sur le pont, brin relâché, il est à bord. **Second défaut** : un ailier au
  départ d'un pont était aligné « sur la piste » à côté du chef — sur la mer — et s'écrasait aussitôt ; il rejoint maintenant en vol,
  après la catapulte. Vérifié : unitaire (la mission
  contrôlée, ses objectifs dans l'ordre) ; e2e `war-mission` sur kerr-mini. **Constat à trancher par Sam** : depuis les six heures à
  1,5 km, un AIM-9X est leurré par les flares d'un bandit une fois sur deux (12 % par flare vue, cumulés ; mesuré 5 sur 10, novice comme
  normal) — un bandit poursuivi en vol réel a esquivé quatre missiles d'affilée ; l'e2e tire donc depuis ses six, en munitions
  illimitées, bandits « faciles ». **Suite** : W8, l'A320 ravitailleur.

- **W8a (1ᵉʳ déc.)** — l'A320 du joueur ravitailleur (`controller/a320tanker.ts`) : deux nacelles tuyau-panier sous ses ailes (`aar-pod`,
  la nacelle du MRTT seule, posée sur l'A320 FlightGear par le décalage mesuré entre les deux maillages), tuyaux déroulés en 8 s, feux ;
  l'hippodrome au pilote automatique (6 100 m, 140 m/s, demi-tour toutes les 150 s) ou à la main ; les F-35 de la flotte envoyés aux
  tuyaux (mode `refuel`) : observation puis pré-contact par la loi de formation, puis le contact volé comme le mode « auto » du joueur —
  tenu derrière le panier jusqu'à l'autorisation du tuyau, au pas dans le panier, le tuyau rentré de 2,2 m —, le transfert (20 kg/s, pris
  dans les réservoirs de l'A320), le dégagement, le retour en formation. Roue de l'A320 › *Ravitailleur* ; `__bh.camera.tankerTrail`,
  `tankerRefuel`, `tank320Info`. Défauts trouvés en route et corrigés : le décalage entre les maillages d'abord inversé (nacelles 5,6 m
  derrière et 4,3 m sous l'aile) ; un « raté » signalé pendant le pré-contact faisait lever une exception à chaque image — le pas de vol
  mis de côté par `game/frame.ts`, le temps figé — ; l'approche finale visait le panier lui-même et ne le traversait jamais. Vérifié : e2e
  `war-tanker` sur kerr-mini (Deux et Trois au contact ensemble, 1 200 kg chacun, dégagés, revenus en formation, le pas de vol jamais mis
  de côté). **Limites** : le plan de contact filmé est mal cadré (la vue extérieure suit le cap du monde, l'A320 en demi-tour) ; un virage
  pendant un contact n'est pas éprouvé ; coût non mesuré. **Suite** : W8b — TEXACO, le ravitailleur IA, en A320 de la flotte (vrai modèle
  de vol, incarnable).

- **W8b (1ᵉʳ déc.)** — TEXACO, le ravitailleur IA, est un A320 de la flotte (`controller/texaco.ts`) : posé par `tankerStart`, il vole
  sur son propre modèle (game/aijet.ts) son hippodrome — branches de 40 km, virages à 25° pris à 3°/s comme le point matériel —, et en
  palier parfaitement tenu pendant qu'il ravitaille (cap, hauteur, vitesse, ailes à plat : la loi de l'A320 faisait bouger le panier de
  quelques décimètres) ; la cible de combat que lisent le ravitaillement et le radar n'est plus que sa doublure, placée là où il sera à la
  fin du pas, sa vitesse celle du repère du combat (deux décalages trouvés en route : une image de retard — 2,3 m —, et 0,3 % sur la vitesse
  par l'échelle du repère — de l'ordre de la vitesse de contact —, qui faisaient manquer le panier). Incarné (`possess`) : le joueur en est
  le commandant — tuyaux déroulés, hippodrome au pilote automatique —, le F-35 qu'il quitte va se ravitailler sur son panier (W8a). Le
  point matériel ne reste qu'en repli, flotte complète. Vérifié : `tests/aar.test.ts` (5/5 avec le nouveau TEXACO) ; e2e `aar` sur
  kerr-mini (3/3, plein fait, aucun avis de résolution TCAS) ; e2e `war-texaco` (le F-35 au contact derrière l'A320 de la flotte, puis
  TEXACO incarné, le F-35 quitté au contact, 333 kg). **Limites** : incarné, l'A320 prend la livrée du joueur (aucune livrée grise pour
  l'A320 FlightGear) ; coût non mesuré. **Suite** : W9, l'A320 en guerre.

- **W9a (2 déc.)** — l'A320 en guerre : le cargo à escorter. La doublure de TEXACO généralisée (`controller/texaco.ts` `standIn`,
  `fleetAirliner`) : un avion de ligne de mission marqué `fleet` vole en A320 de la flotte (son vrai modèle, ordre `goto` vers son
  rendez-vous), sa doublure dans le combat (300 points de vie) prend les coups — les dégâts par zones montrés sur le membre — et, abattue,
  abat le membre ; dessiné par la flotte (`fleetDrawn` faux), une seule piste radar. Un chasseur marqué `prey` va sur cette proie où
  qu'elle soit (plus de patrouille tant qu'elle est à plus de 40 km), son canon et ses missiles sur elle ; les obus ennemis touchent
  désormais les amis dans leur gerbe. Mission « Escorte d'un cargo » (`cargo-escorte`). **Défauts trouvés en route et corrigés** : le
  canon de l'IA tirait dans l'axe du nez, l'incidence au-dessus de la visée (obus 20 à 40 m trop hauts à 500 m — la « visée faible » du
  W6) : il tire désormais dans l'axe de sa trajectoire ; la cadence des leurres de l'IA dépendait de la fréquence d'images (« une
  seconde » testée sur une fenêtre de 0,05 s : deux à trois leurres par seconde en jeu — c'était la cause des AIM-9X leurrés une fois sur
  deux, question laissée à Sam au W7 : un bandit abattu au premier tir depuis) ; replacer le pilote de plus de 3 km vidait toute la flotte
  (le cargo, TEXACO perdus) : seuls les membres en formation sont remis ; la doublure du cargo était entendue par le TCAS en plus de son
  membre (alertes à chaque rapprochement — Sam l'a vu). L'e2e vole la mission depuis le cockpit du F-35 (demande de Sam) et tire comme un
  pilote : piste radar sélectionnée, Tab, arme, repère SHOOT du HUD attendu (la distance dans son domaine), tir. **Limites** : le
  bombardier (largage) et les camps sont à faire (W9b) ; coûts non mesurés.

- **W9b (2 déc.)** — **non réalisé** : le bombardier (largage) a été laissé de côté en séance ; W10 enchaîne. Seul est entré un
  correctif du même passage : un appareil des nôtres détruit (ailier, cargo) est annoncé « Perdu — … » et non plus comme une victoire
  (« Abattu ») au HUD et dans les annonces de menaces (`CombatEvent` `kill.friendly`, `eea94d22`). Les camps restent ceux des unités de
  mission (`side` ami/ennemi/neutre, changés par déclencheur — existants).

- **W10 (2 déc.)** — le théâtre en salle et Crew. **Le théâtre partagé** (`src/ui/nettheatre.ts`) : une mission jouée à plusieurs avait
  chaque page simulant ses propres unités ; le meneur de la mission (la page qui l'a lancée) fait désormais autorité — ses cibles (sol,
  navires, chasseurs, avions de ligne, doublures du cargo et du ravitailleur, celles posées plus tard par un déclencheur ou un mode)
  envoyées à la salle (`thr` qui, 1 fois/s ; `thw` où, 10 fois/s), chez chaque équipier leurs miroirs (une unité de mission appariée par
  son nom de mission, les autres créées ; non pilotés, placés depuis le meneur), un coup porté sur un miroir envoyé au meneur (`thh`) qui
  l'applique, sa destruction revenant à tous ; le cargo d'un équipier n'est plus doublé (son A320 vole dans la flotte du meneur, vu par
  son `wng`, la doublure cachée — `Target.hidden`). **La flotte transmise** : rôle (« AUTO »), type réel d'un vol pris, ravitailleur
  (« A320 TANKER »), le pilote éjecté en tête (il était coupé par les huit places) et visible dans l'image tactique (« PARACHUTE ») ;
  **l'incarnation dite à la salle** (`pos` : le type et l'indicatif de l'appareil piloté — la piste du joueur nommée « A320 CARGO 01 »).
  **L'image tactique typée** : char, camion · convoi, DCA, SA-11, frégate, A320 cargo. **Crew** (décisions de Sam du jour : « tout faire,
  sauf le manche », « chaque fonction de la roue, réglage avions, flotte, dans des super UI AAA ») : la vue **Commande** — Roue (la roue
  du pilote en tuiles, `wheel.run`), Flotte (une carte par appareil, ses ordres, incarner, ajouter, prendre un vol), Avion (34 réglages
  F-35/A320/ailiers, `set.aircraft`), Outils (18 outils du jeu par leur schéma, `tool.run`) ; l'extincteur, l'éjection (confirmée) et les
  tuyaux du ravitailleur A320 deviennent des actions des outils (TARS et Crew). La suite — Crew interface secondaire complète, plusieurs
  tablettes, le vol, le cockpit A320 — est un plan à part : [PLAN-CREW-COCKPIT](PLAN-CREW-COCKPIT.md). Vérifié : unitaires `war-net` (2),
  `crew-game-tools` (5), `crew-actions` (9) ; e2e `war-net` sur kerr-mini (deux pages et une console Crew : miroirs, cargo caché, pistes
  « A320 · AUTO » et « F-35 », BANDIT 1 à 8 m d'une page à l'autre, coup envoyé et appliqué, abattu des deux côtés ; Crew : Deux en
  attente, en formation par la roue, carburant infini basculé, le cargo incarné — Ben voit « A320 CARGO 01 »). En chemin : le cliquet des
  attentes longues (QA-09) cassé par W6–W8 (`war-dogfight`, `war-mission`, `war-france`, `war-texaco` : pauses fixes et une attente de
  150 s) — c'était l'échec de la CI Pages depuis le 1ᵉʳ déc. 18:20 — remplacées par les conditions attendues. **Limites** : les IA du
  meneur ne visent pas les équipiers (pas de pairs dans son monde hors d'un match) ; le coup de l'e2e est injecté dans les coups réseau de
  Ben (le chemin réseau éprouvé, pas une arme) ; deux pages sur une même machine, pas encore ici + kerr-mini ; Crew ne montre pas encore
  les gouvernes et feux des autres appareils ; coût non mesuré. **Suite** : W11 (éditeur et modèles).

- **W11 (2 déc.)** — l'éditeur de missions et les modèles (demandes de Sam pendant le lot : « un éditeur de mission AAA avec toutes les
  options, afin de créer n'importe quelle mission », « avec possibilité de sauvegarder, exporter/importer des missions »). **Unités de
  guerre dans l'éditeur** (W11a) : cargo de la flotte, ravitailleur (unité `tanker` — TEXACO, A320 de la flotte sur son hippodrome ;
  `tankerUnit`, partagé avec la roue, dont le « Ravitaillement » rejoint ce TEXACO-là), chasseur lancé sur une proie, véhicule sur une
  route de guerre (convoi), DCA et char, plan de vol de chaque appareil (outil « point de plan de vol », tracé pointillé), ailiers et
  pont de porte-avions au départ. **Six modèles** (`src/game/war-templates.ts`, aussi dans la liste des missions) : frappe sur la route
  Napoléon, défense de Cuers-Pierrefeu, escorte longue avec ravitaillement, interception d'un avion de ligne, attaque navale depuis le
  Charles de Gaulle, patrouille sur la côte. **Toutes les options** (W11b) : cinq onglets — Carte, Objectifs (points, attente, rôle de
  chaque objectif ; objectifs spéciaux qualification, présentation, route basse, éclipse, formation), Déclencheurs (quand : instant,
  objectif atteint, unité proche, zone ; alors : dire, faire apparaître, dérouter, changer de camp, transpondeur, échec, victoire),
  Départ (carburant, formation, date UTC, vent, nuages, houle, aurore, rôles d'équipe), Bibliothèque (modèles ; mes missions ouvertes,
  volées, exportées, supprimées ; import de fichiers `.json`, tout exporter). **Défaut trouvé et corrigé** : une mission donnée passée
  par l'éditeur voyait ses objectifs renommés (`hold` → `o-tower`) — ses déclencheurs « objectif atteint » et ses attentes ne nommaient
  plus rien ; ils gardent désormais leurs noms (`objIds`), vérifié sur les 21 missions du jeu. Le bombardier (largage) n'est pas fait
  (W9b). Vérifié : unitaires `war-editor` (7), `missionedit`, `mission`, `missions`, `s1-missions`, `i18n` ; e2e `war-editor` sur
  kerr-mini. **Suite** : W11c (spectateur et simulation), W11d (outils de l'éditeur), puis W12.

- **W11c (2 déc.)** — le pilote automatique de guerre et le spectateur (demande de Sam). `controller/warauto.ts` : l'avion du joueur,
  sur son vrai modèle de vol et son propre pilote automatique (cap, altitude, vitesse), vole vers le premier objectif actif de la mission
  et se sert de ses armes comme un pilote, par les commandes mêmes du combat : avion — poursuite avec avance, AIM-120 dans son domaine
  au-delà de l'AIM-9X, AIM-9X plus près ; navire — JSM ; unité au sol — passe à 3 000 m sol, JDAM à la portée de sa chute ;
  escorte/protection — à côté de l'unité, ses bandits engagés ; identification ; zone ; atterrissage — l'approche du terrain ou du
  porte-avions (`ilsStart`) ; leurres sur missile ; les ailiers en « engagez ». **Le spectateur** : « Suivre en spectateur » au
  briefing, « Simuler » dans l'éditeur (×4) ; un réalisateur dans le jeu coupe toutes les 7 s entre l'action (cible d'un missile, épave,
  cible du pilote automatique — poursuite puis orbite) et l'avion (poursuite, cockpit). Le départ d'un pont est volé depuis l'air au-dessus.
  Vérifié : e2e `war-simulate` sur kerr-mini (frappe : char détruit par JDAM puis zone, gagnée en 39 s ; interception : drone abattu à
  l'AIM-120, gagnée ; aucune entrée du joueur). Défaut trouvé : la première coupe sur un char regardait l'horizon à 8 km (un sujet
  immobile ne se poursuit pas) — poursuite puis orbite. **Limites** : pas de combat tournoyant au pilote automatique (les missiles
  suffisent contre l'IA facile ; contre un as, à éprouver) ; les ailiers n'attaquent pas au sol (IA de flotte sans JDAM/JSM) ; ni
  catapulte ni appontage aux brins par le pilote automatique ; ×4 au plus (`AIR_WARP`) ; coût non mesuré.

- **W11d (2 déc.)** — les outils de l'éditeur (demande de Sam). Pur et testé (`src/game/missiontools.ts`) : la règle sur l'ellipsoïde
  WGS84 (segments, caps, total, temps à une vitesse), l'accroche aux routes de guerre (un véhicule posé à moins de 400 m d'une route y est
  placé, son point le long d'elle), le point d'une route, l'aperçu dans le temps (chaque appareil le long de son plan de vol, chaque
  véhicule le long de sa route, un navire sur son cap ; caché avant son apparition), la chronologie. Interface : recherche (code
  d'aérodrome, sites du jeu, puis adresses — « Aller », « Départ ici », « Lieu à atteindre »), outil « Mesurer », aperçu joué à ×30
  (curseur, lecture, arrêt), « Voir dans le jeu » (la vue du jeu sur la sélection, l'éditeur mis de côté, un bouton pour y revenir),
  annuler/refaire (⌘Z, ⇧⌘Z, boutons ; 120 pas), dupliquer une unité, la chronologie en tête des déclencheurs. Vérifié : unitaires
  `missiontools` (4 : Toulon → Nice 126,1 km au cap 58,5°) ; e2e `war-editor-tools` sur kerr-mini (éditeur sur toute la largeur, LFTH
  trouvé, règle 126,13 km, char accroché à 4 964 m de la route Napoléon, dupliqué/annulé/refait, aperçu à T+158 s, chronologie, vue du
  jeu et retour). **Limites** : « Voir dans le jeu » montre le lieu, pas les unités du brouillon ; les erreurs de vérification d'une
  mission restent en anglais ; la saisie d'un champ texte n'est mise dans l'historique qu'au changement suivant.

- **W12 (2 déc.)** — la campagne de guerre sur kerr-mini : 17 e2e de guerre à la suite (flotte, ordres, interceptions, dégâts,
  éjection, dogfight, Charles de Gaulle, théâtre France, mission « Guerre Méditerranée », ravitailleur A320, TEXACO, AAR, cargo,
  réseau et Crew, éditeur, outils, simulation) : **21 tests verts sur 24** au premier passage (`remote-results/20261202-015507-war-fleet/`).
  Trois échecs : `war-fleet-orders` (le tournage cache l'interface : le panneau Flotte n'était plus cliquable — régression du lot caméra ;
  le réalisateur montre désormais l'interface le temps des clics, `Director.ui`), `war-texaco` (mon attente ramenée de 150 à 120 s pour
  le cliquet QA-09 ne suffisait plus : en deux temps, la rejointe puis le contact), `war-cdg` (appontage aux brins « No grade » — à
  revoir). Relancés après correction (voir le journal).

- **W13b (2 déc.)** — l'EOTS en thermique, option (c) choisie par Sam : `src/system/thermal-view.ts` — une seconde vue réduite, seulement
  quand la page EOTS est affichée (cockpit) : le sol (le patch et les anneaux de la frame, tournés vers la ligne de visée depuis le jet,
  leurs propres uniformes — `TerrainRaster.encodeThermal`, points d'entrée `thermalVs`/`thermalFs` : la mer stable, la terre chauffée par
  le Soleil sur ses pentes, refroidie en altitude et la nuit, son grain, l'air avec la distance), les choses chaudes (moteurs, missiles,
  épaves, navires — `shipOthers` — en points chauds de leur taille, contre la profondeur du sol), puis composée sous la symbologie de la page
  (la zone vidéo du canevas laissée transparente, copiée à chaque envoi) avec sa palette blanc-chaud / noir-chaud, son flou d'optique,
  son grain. **Défauts trouvés et corrigés en route** : le scintillement vu par Sam (deux fois) — la symbologie relue sur des pixels déjà
  composés, puis surtout la composition faite après l'image principale (le cockpit lisait la texture sans la vidéo à chaque envoi du
  canevas) : la vue passe désormais avant l'image ; une image délavée (palette écrite linéaire dans une cible sRGB). Vérifié : `check-wgsl`
  88/88 ; e2e `war-eots` ici (vue 964 × 363, 12 points chauds ; frégate verrouillée à 11,2 km : 153 contre 87 pour la mer ; image brute
  enregistrée). **Limites** : les cibles sont des taches chaudes, pas encore leurs silhouettes ; le coût n'est pas mesuré (la vue a sa
  propre soumission, hors du chronomètre GPU de l'image : l'écart lu 22,3 contre 20,4 ms ne vaut rien) ; ni pilotage à la main, ni zoom
  continu (W13a) ; pas de nuages ni de vagues dans le thermique.
  **Puis, demandes de Sam du jour** : « montre aussi l'objet 3D ciblé, en température » — l'objet le plus proche de la ligne de visée
  dessiné par son propre maillage en température (peau tiède, côté au soleil, queue d'un avion la plus chaude) ; « quand une cible
  explose, on doit le voir » — les explosions et les épaves en feu (`combatHeat`) et les lueurs du combat en points très chauds, la ligne
  de visée tenue 6 s sur le point quand le verrou tombe. Vérifié : e2e `war-eots` sur kerr-mini (maillage de la frégate dessiné ; son
  explosion : 1 200 pixels à saturation) ; le scintillement : la composition avant l'image. Coût : premier regard seulement (intervalle
  des images 20,0 contre 20,1 ms sur kerr-mini, calé sur son écran : pas une mesure de marge GPU).
  **Coût mesuré** ensuite par ses propres horodatages (kerr-mini isolé : la vue 3,3–3,6 ms à 20 Hz, la composition ~1,1 ms, faite
  seulement quand l'image ou le canevas change — 1,8 ms à chaque image avant). **Demandes de Sam suivantes** : les avions de ligne (leur
  maillage, leurs deux réacteurs sous les ailes et leurs panaches — e2e `war-eots-airliner`), tous les objets du champ par leurs maillages
  « en plus du point chaud » quand on zoome (jusqu'à 16, ceux de plus de 4 pixels), le niveau automatique (la moyenne de l'image) et le gain
  réglé sur les objets (l'A320 en gris clair, ses réacteurs à blanc).

- **W13a (2 déc.)** — les fonctions de l'EOTS (Sam : « suit les targets, zoom, on peut la diriger » ; « l'angle de vue, la distance, le
  nom de l'objet, les données techniques ») : zoom continu 30° → 0,5° (molette, ZOOM −/+, préréglages WFOV/NFOV) ; **PT TRK** — un clic
  dans la vidéo désigne le sol (la visée marchée sur le relief jusqu'à 60 km), le point fixé sur la Terre (WGS84) suivi en vol ; un glisser
  dirige la visée à la main, la poursuite reprise à son centre ; la visée tenue 6 s quand le verrou tombe ; **désignation** — sans verrou, la
  JDAM vise le point de l'EOTS (comme une tache laser) ; sur la vidéo : relèvement vrai, champ et grossissement, distance, nom et
  identité, altitude, cap, vitesses de la cible, ou le point suivi et ses coordonnées ; TARS et Crew (`pcd` action `eots`). Vérifié : e2e
  `war-eots-track` sur kerr-mini (gestes réels de la souris sur l'écran du cockpit : zoom, point tenu à 0,00 mrad et immobile après 10 s,
  visée dirigée, 6 maillages de la colonne dessinés, JDAM sur le point). **Limites** : pas de commande HOTAS dédiée (la souris, la molette,
  TARS, Crew) ; le relief thermique en facettes à fort zoom (son maillage, sans texture) ; ni nuages ni vagues dans le thermique.

- **W13c (2 déc.)** — la voie **TV** et la **vignette du casque** (analyse W13 §3, repli (b)) : la touche de palette tourne WHOT → BHOT → TV ;
  en TV, la vidéo est l'image principale de l'image précédente recadrée sur la ligne de visée de l'EOTS (sa direction tournée dans la
  caméra principale, exposée comme elle, en gris ; hors de son champ, un gris uni « pas de vidéo »), la vue thermique n'est alors pas
  dessinée ; la touche **HMD** met la vidéo (symbologie comprise) en haut à droite de la vue ; TARS `pcd` `eots` `tv`. Vérifié : e2e
  `war-eots-tv` sur kerr-mini (vidéo TV relue : moyenne 96, écart 10,6 ; derrière : 32 / 4,2 ; vignette dessinée ; retour en blanc-chaud ;
  horodatages juste après : vue 1,27 ms, composite 0,29 ms — quelques échantillons, pas un A/B). **Limites** : la TV ne montre que ce que la
  vue principale montre (le cockpit compris si le regard y est ; pas de détail au-delà de sa résolution — l'option (a) du plan capteurs) ;
  la vignette n'existe que tant que la page EOTS est affichée ; coût de la vignette et de la TV non mesurés à part.

- **Aérodromes dans l'EOTS (2 déc., demande de Sam : « rends les airports visibles dans l'EOTS »)** — les pistes proches (celles du
  traceur, `P.runways`) dans le sol thermique : asphalte plus chaud que l'herbe (jour et nuit), peinture (bords, axe, seuils, plots de
  visée) plus froide au soleil, le taxiway et l'aire d'un aérodrome inventé. Vérifié : e2e `war-eots-airport` sur kerr-mini (LFTH, image
  brute avec/sans pistes : 12,6 % des pixels changés de jour contre 0,2 % en A/A, 12,3 % de nuit). **Limites** : les quatre pistes les plus
  proches de la vue, pas les bâtiments ni les parkings réels ; coût non mesuré (une boucle de 4 pistes par fragment du sol thermique).

- **W13d (2 déc.)** — les pages nouvelles du PCD (analyse W13 §4) et TARS / Crew dans les pages. **ATK** (l'attaque air-sol) : visée
  (le verrou sur une unité au sol ou un navire, le point de l'EOTS, sinon le point de chute), la solution d'une GBU-32 lâchée maintenant
  volée par le guidage des bombes du jeu (`game/attack.ts` : temps de chute, écart, domaine RMIN–RMAX sur la ligne de visée), IN RNG /
  OUT RNG, se rapprocher, le cap ; **demandes de Sam du jour** : « il faut tout voir sur l'ATK, les pistes, les objets… tout », « avec des
  toggles pour ce qu'on veut voir (et la roue) » — la carte en WGS84 (relief, aérodromes et pistes à l'échelle, routes des convois, unités
  et navires, avions, portées des SAM et canons, armes, bombes et cratères, visée EOTS, trace, noms), dix couches par leurs boutons, par le
  secteur « Écrans » de la roue (donc dans Crew, `crewWheel`) et par TARS ; portée automatique ou RNG −/+, la molette. **RWR**
  (`game/rwr.ts`) : les radars qui nous éclairent — veille, poursuite, tir guidé (un missile infrarouge n'y est pas : le DAS le voit) —,
  par gravité sur l'écran, et leur liste. **DAS** : l'alerte missile tout autour, chaque missile sur nous (heure, distance, temps restant,
  leurré), la défense ; **LINK** : la liaison 16 (les membres et les pistes partagées). TARS / Crew : l'outil `pcd` lit une page
  (`read`), presse une touche par son nom (`key`), désigne une piste (`select`). Menu des pages sur quatre colonnes (19 pages). Défaut
  corrigé en route : la touche SLAVE / PT CLR lâchait le point de l'EOTS sur la page mais pas pour la JDAM (`eotsClear`). Vérifié :
  unitaires `pcd`, `war-rwr-attack` ; e2e `war-pcd-pages` vert sur kerr-mini (SA-11 en veille à 50 km, en poursuite à 30 km, puis
  LAUNCH ; DAS : missile à 12 h, 20 km, 12 s ; CM : leurres 30 → 29 ; ATK IN RNG à 8,8 km, domaine 2,3–9,5 km, TOF 39 s, bombe au sol, tour
  détruite ; point EOTS puis PT CLR ; les deux ailiers sur la liaison ; couches par boutons et par la vraie roue — Tab, souris).
  **Limites** : RWR sans masque du relief ; la solution ATK coûte ~2 ms de CPU au plus toutes les 0,5 s quand la page est dessinée
  (mesuré sous bun sur le M1 Max, pas dans le jeu) ; les étiquettes d'unités groupées se masquent entre elles (zoomer) ; coût du PCD dans le
  jeu non remesuré ; les pages de cours (apprendre-avions) ne les montrent pas encore.

- **W13e (2 déc.)** — les cibles de l'équipe (demandes de Sam du jour : « ajoute une possibilité de sélectionner des cibles et de les
  assigner aux membres de l'équipe (IA ou network) » ; « une sélection de cible sur n'importe quel écran est universelle […] ensuite on
  peut faire les différentes actions, avec la roue ou avec l'écran » ; « la carte tactique aussi doit proposer les mêmes choses »). Une
  seule sélection (`pictureSelected`), posée depuis toute page du PCD (ATK, LINK, TEAM rendues touchables), la carte tactique, le casque,
  la vue, TARS ou Crew ; ses actions partout : la page **TEAM** (ASSIGN / CLR par membre, AUTO, CLR ALL, LOCK), la roue (Flotte ▸ Cibles de
  l'équipe ; Écrans ▸ TEAM), la fiche d'une piste sur la carte tactique (verrouiller, → chaque membre, répartir, annuler ; les pistes
  sous le clic proposées), l'outil `fleet` (`team`, `assign`, `assign_auto`, `assign_clear`). `controller/assign.ts` possède les
  assignations ; un F-35 IA part sur sa cible (un avion : son combat ; une unité au sol ou un navire : une passe de bombardement, ses deux
  GBU-32 lâchées par la solution de `game/attack.ts`) ; un joueur reçoit l'événement de salle `assign` (sa cible sélectionnée chez lui,
  annoncée, « TASKED BY » sur sa page TEAM). AUTO garde les choix faits et complète. TSD, ATK et carte tactique marquent les cibles du nom
  de leurs membres. Les étiquettes du PCD se décalent au lieu de se masquer quand elles se chevauchent. Vérifié : unitaires `war-assign`,
  `pcd` ; e2e `war-assign` vert sur kerr-mini (deux pages en salle : SA-11 à Deux, détruit par sa bombe à 12 m ; AAA WEST à Ben,
  sélectionné chez lui ; AUTO ; clic réel sur la carte tactique, fiche, → Trois), `war-pcd-pages` revert. **Limites** : un joueur
  n'est pas piloté (informé seulement) ; les F-35 IA n'ont que deux bombes, puis rejoignent ; la fiche de la carte tactique déborde un
  peu en bas dans le petit panneau ; coût non mesuré (`teamMembers` lu à chaque lecture du PCD et de la carte).

- **W14a–W14d (2 déc.)** — le langage commun (`f35/pcd-kit.ts` : en-têtes, pastilles par gravité, champs, tableaux à lignes
  touchables, barres, cadres à coins ; appliqué à ATK, RWR, DAS, LINK, TEAM et aux pages nouvelles ; le missile sur nous au bandeau du
  haut quelle que soit la page, avec sa manœuvre) ; **TRK** (la fusion : sources, état, âge, qualité — `f35/fusion.ts` —, une ligne
  touchée sélectionne) ; **la défense** (`game/defense.ts` : BREAK et leurres contre un infrarouge, BEAM et paillettes contre un radar ;
  sur le DAS, la RWR, le bandeau ; la flèche du cap ; l'autodirecteur transmis par `radarHud`) ; **SYS** (zones de dégâts, feu, ce qui
  reste en barres, derniers coups, EXT). Vérifié : unitaires (`pcd`, `war-rwr-attack` : qualité, défense) ; e2e `war-pcd-pro` vert sur
  kerr-mini (25 pistes, une ligne touchée sélectionne ; tir du SA-11 : « BEAM R 090 · CHAFF » ; SYS : aile et moteur touchés, feu, EXT).
  **Limites** : les pages anciennes (TSD, FCR, AP…) n'ont pas encore l'en-tête commun ; la qualité de piste est une pondération
  simple ; coût du PCD non remesuré.

- **W14e (2 déc.)** — le temps sur cible : `planTot` (`controller/assign.ts`) — un TOT commun (le plus long trajet des membres + 30 s, ou
  donné), chaque membre son créneau à 15 s dans l'ordre d'arrivée ; relancé, il garde les créneaux donnés et place les nouveaux après ;
  les F-35 IA règlent leur vitesse (170–300 m/s), font un crochet de 70° s'ils sont trop en avance, et larguent quand la bombe éclaterait
  à leur créneau ; TEAM : pastille TOT, chaque membre son créneau / ETA / avance-retard, touches TOT et TOT CLR ; ATK : TOT, le point de
  largage sur la ligne (REL) et « REL IN n S » ; roue (Cibles de l'équipe ▸ Planifier le TOT), outil `fleet` (`tot`, `tot_clear`).
  Vérifié : e2e `war-assign` vert sur kerr-mini — **la bombe de Deux à 4,5 s de son créneau** (avant correction : 55 s d'avance — il
  larguait dès la portée atteinte). Limites : le TOT d'un joueur est affiché, pas imposé ; crochet simple.

- **W14f (2 déc.)** — le SPI partagé (`controller/spi.ts`) : notre point d'intérêt capteur (le point de l'EOTS, sinon la sélection) envoyé
  à la salle (événement `spi`, vérifié à l'arrivée) ; ceux des autres gardés ; sur TSD, ATK (couche EOTS) et TEAM (carré à croix, le
  nôtre vert, ceux de l'équipe magenta) ; touche SPI de l'EOTS : l'EOTS asservi au dernier SPI reçu (et la JDAM sur lui) ; SPI SHR sur
  TEAM, la roue, l'outil `pcd` (`spi_share`, `spi_clear`, `spi_slave`). Pas de flux vidéo : chacun regarde avec son propre capteur.
  Vérifié : e2e `war-assign` vert sur kerr-mini (l'EOTS de Ben à 0,0 m de la tour désignée par Ana). TEAM remise en colonnes.

- **W14g, W14h (2 déc.)** — **sans souris** : F16 choisit un portail à tour de rôle (encadré en cyan), F17 / ⇧F17 sa page, le curseur TDC
  (F15 maintenu, F14 désigne) posé sur le portail choisi sans le regarder (`Pcd.focus`, `focusNext`, `focusPage`, `focusRect`) ; touches
  à lier aux boutons d'un HOTAS. **L'EOTS au regard** (Sam : « voir à travers notre propre avion ») : touche GAZE de l'EOTS — la ligne de
  visée suit l'axe de la vue à chaque image (`renderer.eotsFrame`, repère du sol de la vue principale, `renderer.eotsGaze`), la vidéo dans
  le casque, et notre avion vu à travers (`renderer.seeThrough` : ni coque, ni cockpit, ni verrière, ni leur masque) ; « GAZE ·
  SEE-THROUGH » sur la vidéo. Vérifié : e2e `war-pcd-hotas` vert sur kerr-mini (vraies touches F16, F17, ⇧F17, F15+F14 ; regard sur le
  plancher : sans GAZE le plancher, avec GAZE la côte sous l'avion, vidéo TV moyenne 34 → 74). **Limites** : la manette (pad) n'a pas
  encore ses boutons pour F16/F17 ; en GAZE le PCD disparaît avec le cockpit (la vidéo reste dans le casque) — un mode, pas une vue
  partielle comme le vrai DAS ; coût non mesuré.

- **W14i (2 déc.)** — la cohérence complète : les pages anciennes (TSD, FCR, SMS, AP, MSN, FCS, ENG, FUEL, STOVL, CNI, ADI, CKL, ICAWS)
  sous l'en-tête commun (`Pcd.legacyHead` : leur nom, leurs états en pastilles — portée, mode du radar, MASTER ARM, AP/A-THR/LNAV, état
  de la mission, charge et incidence, postcombustion, carburant bas, mode STOVL, compteurs d'alertes —, leurs données à droite), leur
  corps dessous et limité à lui ; doublons retirés (mode et portée de la FCR, ARM du SMS, compteurs de l'ICAWS) ; ENG en champs étiquetés,
  CNI et STOVL resserrées. L'EOTS (sa vidéo) et l'OBC gardent leur haut. Corrigé en route : le test `f35-pcd` cliquait encore le menu à
  trois colonnes (cassé depuis W13d sans que je l'aie lancé). Vérifié : unitaires `pcd` ; e2e `war-pcd-pro` (toutes les pages
  photographiées deux par deux) et `f35-pcd` verts sur kerr-mini — **coût du PCD mesuré par `f35-pcd` : 0,350 ms par image** (envoi
  0,050, données 0,051), pire 1,60 ms sur 302 images (son plafond : 0,70 ms ; kerr-mini, 2 déc., `48b1b72c`+).

## 5. Risques et limites connus

- **Coût CPU** : chaque membre IA est un point matériel (pas un JSBSim complet) ; le modèle complet est réservé à l'appareil
  incarné. Budget à mesurer à W1 (membres × pas à 60 Hz).
- **Monde de combat plat** (`CombatWorld`) : suffisant sur quelques dizaines de km ; le théâtre France (Toulon → Alpes,
  ~150 km) demande des ancres de combat locales ou un passage du monde de combat en ECEF (à trancher à W7).
- **Coût GPU** des fumées/feux/parachute : non mesuré ; à mesurer au lot qui les ajoute.

# Plan — Vérification réelle : les graphes sont le code, les preuves explorent le vrai jeu

**État (9 décembre 2026)** : ouvert à la demande de Sam (« tout doit être vérifiable et dans de vrais graphes, 100 % AST ;
si c'est possible, il faut le faire »). **V0 à V5d faits le 8 déc. ; V6 à V11 faits le 8–9 déc. — le plan est terminé** (D1–D3 acceptées par Sam, §6). Ce qui reste consigné au cliquet, daté : 3 croisements de la formation, 1 dépassement du panier, 12 transitions de l'interface non marchées (§5 undecies, §5 quindecies). Mode normal.
Le code fait foi ; ce plan dit où il va.

Références : [VERIFICATION-FORMELLE.md](VERIFICATION-FORMELLE.md) (le processus permanent, requalifié au §0 de ce plan),
[CLAUDE.md](../CLAUDE.md) (décision du 6 déc.).

---

## 0. Point de départ : ce que prouvaient les 16 piliers du 6–7 déc. (audit du 8 déc.)

L'audit du 8 déc. a lu chaque vérificateur et les a soumis à des mutations du vrai code. Trois natures très différentes
s'y mêlaient sous le même mot « preuve » :

| Nature | Où | Ce qu'elle garantit vraiment | Sort dans ce plan |
|---|---|---|---|
| **Inventaire AST** | `src/systems/graph/completeness.ts` (META-1..13) | aucun fichier, champ de `CameraController`, listener clavier/molette ou `onEscape` n'existe sans propriétaire déclaré ; certains appels présents dans le corps d'une fonction (META-12/13) | **gardé** : c'est l'index de couverture des étages E1–E4 |
| **Garde textuelle** | `src/war/`, `src/sim/`, `src/systems/`, `src/net/`, `src/activities/`, `src/camera/` `graph/verify.ts` | une sous-chaîne (`"this.aarOff()"`) présente dans un fichier | **requalifiée « garde »**, plus jamais « preuve » ; remplacée domaine par domaine |
| **Modèle écrit à la main** | BFS des piliers 3, 6–8, 10–15 ; drapeaux `clearedOnRelease: true` de `src/sim/graph/current.ts` ; matrice AVD-5 | la cohérence d'un modèle avec lui-même — aucun lien avec le code exécuté ; leurs témoins positifs modifient le modèle, pas le code | **retirés** au lot de remplacement de leur domaine (règle 2 de CLAUDE.md) |

Mesure qui a tranché (copie hors dépôt, HEAD `3eeda2312`) : `aarOff()` rendu inopérant et la garde F-35 de `trapLand`
neutralisée (`&& false`) — **les 16 suites passaient**. Seule la suppression pure d'une ligne gardée était vue (META-13).

## 1. Ce qui est prouvable, et ce qui ne l'est pas

- **Indécidable en général** (théorème de Rice) : aucun outil ne prouve n'importe quelle propriété de n'importe quel code
  TypeScript. Toute « preuve » ici est relative à **une abstraction déclarée** et, pour l'exploration, **une profondeur
  déclarée**. Ces deux hypothèses sont écrites dans le code, à un seul endroit, et affichées avec le résultat.
- **Prouvable fortement** : ce que le type rend irreprésentable (`tsc`), et ce qu'une machine déclarée exécutée par le jeu
  permet ou interdit (le graphe s'extrait de la table que le jeu exécute : il ne peut pas mentir).
- **Prouvable dans les bornes** : les invariants vérifiés sur l'état réel par l'explorateur, pour tout chemin d'actions
  réelles jusqu'à la profondeur d, aux états confondus par l'abstraction près.
- **Hors preuve formelle** : la physique continue, le rendu, la qualité d'image, les performances. Ils relèvent des tests,
  e2e, A/B et mesures — le système le dit au lieu de le cacher.

## 2. Architecture cible : quatre étages sur le vrai code

**E1 — Les machines déclarées sont le code.** Chaque famille d'états du jeu (guidage de l'avion, pile Escape/Pause,
fenêtres, modes de jeu, montures de caméra, activités, session/salon) devient une machine déclarée : états en union
discriminée (un seul champ `guidance: { kind: "ils", … } | { kind: "aar", … } | …` au lieu de 15 champs nullables), table de
transitions, gardes nommées. Le jeu **exécute** cette table ; le graphe s'en extrait par l'AST et par import. Les
exclusions mutuelles deviennent vraies par construction (`tsc`), plus besoin de les chercher.

**E2 — L'explorateur parcourt le vrai code.** `tests/verify/explorer.ts` : en largeur, toutes les séquences d'actions
réelles (les fonctions qu'appellent touches, roues, `__bh` et TARS) appliquées à un monde construit par le jeu lui-même
(le vrai `CameraController`, sans navigateur — 24 tests le faisaient déjà) ; les invariants lus sur l'état vivant après
chaque action et après un moment de vol ; deux chemins au même état abstrait n'en font qu'un. Contre-exemple le plus court,
rejouable. Pour l'UI, le même explorateur sur `__bh.ui` (le registre `src/ui/core/actions.ts`) dans Chrome.

**E3 — Les invariants surveillent le jeu qui tourne.** Les mêmes prédicats (`src/verify/*-invariants.ts`, sans DOM)
exposés par `__bh.verify` ; chaque e2e de parcours (`journey`) échoue sur une violation ; un témoin dans le Labo.

**E4 — Les preuves sont prouvées.** Un banc de mutation (`scripts/mutate.ts`) applique au vrai code : appel supprimé,
garde neutralisée, condition inversée, fonction rendue inopérante ; il compte les mutants tués par E1–E3. Le **score de
mutation par domaine** remplace « 0 violation » comme chiffre de confiance. Un domaine n'est « prouvé » qu'au-dessus de
son seuil (proposé : 90 % des mutants des fonctions couvertes).

**Les parcours utilisateurs** sont des chemins du graphe produit (machines UI × machines du jeu) : leur couverture se
mesure (chaque arête extraite parcourue par l'explorateur ou un e2e `journey`), au lieu d'être une liste écrite à la main.

## 3. Règles de preuve

1. Toute affirmation dit sa nature : **typé** (`tsc`), **machine déclarée**, **exploré** (profondeur, abstraction, états,
   transitions), **observé e2e**, **inventaire AST**, **garde textuelle**, **non vérifié**.
2. Un invariant naît avec ses deux témoins **sur le vrai code** : négatif (le jeu tel quel, ou sa ligne de base datée) et
   positif (une mutation du vrai code, faite dans le test — `CameraController.prototype` remplacé le temps du test).
3. Une ligne de base n'est permise que pour des **défauts réels trouvés**, datés, chacun avec son chemin ; elle ne fait que
   descendre (un défaut corrigé doit en sortir, sinon le test échoue).
4. Une exception à un invariant est écrite dans l'invariant, bornée et vérifiée (exemple : le rendez-vous du ravitaillement
   est une interception de **son** ravitailleur, vers **son** créneau d'observation — `FLT-1`).

## 4. Lots

| Lot | Contenu | État |
|---|---|---|
| **V0** | Audit des 16 piliers (§0), requalification dans VERIFICATION-FORMELLE, ce plan | **fait 8 déc.** |
| **V1** | Explorateur générique sur le vrai code ; invariants FLT-1..6 du guidage avion (`src/verify/flight-*.ts`) ; monde F-35 (Edwards, porte-avions) et 18 actions réelles ; témoins positifs sur mutations réelles (`aarOff` inopérant, garde de `trapLand`) ; 51 causes réelles dans la ligne de base datée | **fait 8 déc.** |
| **V2** | Un arbitre unique du guidage (`src/controller/guidance.ts` : table `GUIDANCE` exécutée par le jeu et lue par la vérification ; `takeGuidance(id)` dans les 18 fonctions de départ : coupe les autres, refuse après éjection, refuse sur l'A320 ceux du F-35 ; compositions voulues : rendez-vous AAR, atterrissage de l'autopilote de guerre) ; les 51 causes corrigées, ligne de base vide ; META-13/MAN-1/WAR-2 ramenées à des gardes d'appel ; VOL-AVIONS à jour | **fait 8 déc.** |
| **V2b** | `defineMachine` locale typée (D2, `src/verify/machine.ts` : états, événements, transitions en données ; `problems()`, `edges()`, `mermaid()`) ; la machine du guidage (`src/verify/machines/guidance.ts`, 21 états) **construite depuis la table de l'arbitre** ; l'explorateur vérifie que chaque pas réel est une arête de la machine (**raffinement**) ; témoins positif (ordre refusé qui lâche les autres : vu par la machine seule) et négatif (machine mal formée signalée). L'union à un seul champ est écartée (§5 ter) | **fait 8 déc.** |
| **V3** | `__bh.verify` (`src/verify/runtime.ts`), le moniteur lu à chaque image (boucle de `main.ts`) et à chaque `__bh.step` : invariants d'état FLT-1/3/5/6 et machine du guidage ; le réglage `verifyWatch` (Labo › Jeu › Vérification), sa ligne en direct et son bouton *Témoin* ; `verifyClean` (`tests/e2e/lib/verify.ts`) dans les 12 e2e `journey` ; e2e `verify-monitor` | **fait 8 déc.** (§5 quater) |
| **V4** | Banc de mutation `scripts/mutate.ts` (D3 : 90 %, la nuit en CI — `.github/workflows/mutation.yml` —, jamais en pre-push ; `--jobs` ; mutants équivalents écartés avec leur raison) — **guidage prouvé à 92,5 %** ; score par domaine dans `check:proofs` et l'onglet Preuves ; **ce qu'il a fait corriger** : une seule autorité « qui peut lancer » (`guidanceRefusal` : éjection, appareil, version B/C, demandée avant tout placement) et « que lâche ⌫ » (`releaseGuidance`), la catapulte qui plaçait un A320 ou un avion abandonné, le changement d'appareil qui gardait la manette ; l'explorateur sur six mondes, leurs ordres qui doivent s'engager | **fait 8 déc.** (§5 sexies) |
| **V5a** | La touche Escape : sa décision en table exécutée (`ui/keys.ts` `ESCAPE_RULES`), la machine déclarée construite depuis elle (`src/verify/machines/escape.ts`), l'explorateur sur le vrai `keys.ts` et le vrai `WindowManager` (`tests/verify/ui-escape.test.ts`, UI-ESC-1..5) ; **ce qu'il a fait corriger** : Escape fermait dans l'ordre d'ouverture — une fenêtre derrière celle cliquée, une fenêtre rouverte restée derrière, une fenêtre ouverte sous la pause ou une modale avant elles — ; il ferme maintenant la surface au premier plan (couche, puis la plus récente) ; garde META-8 : une fenêtre s'inscrit avec son élément | **fait 8 déc.** (§5 septies) |
| **V5b** | Modes de jeu : le vrai planificateur `game/modes.ts` `planMode` (exécuté par `setGameMode`, lu par les onglets de la barre haute) exploré sur tous les états atteignables depuis les départs du jeu, ses étapes par leurs effets déclarés (`src/verify/machines/modes.ts` `MODE_STEP_EFFECTS`, la spécification de `runModeStep`), MODE-1..4 + machine `MODE_MACHINE` | **fait 8 déc.** (§5 octies) ; les effets réels de `runModeStep` : V5c |
| **V5c** | L'e2e `ui-explore` (contract) : chaque surface de `__bh.ui` ouverte, fermée par la vraie touche Escape puis par son action, sa couche réelle ; par paires, Escape ferme celle que le navigateur dessine devant ; les modes par `__bh.mode` contre `MODE_STEP_EFFECTS` ; **ce qu'il a fait corriger** : la couche réelle (z calculé) décide d'Escape pour toute surface inscrite avec son élément (Labo 4, photo 40, assistance visuelle 48, replay et télescope 60), le tiroir du télescope a sa propre entrée, `help-shortcuts`/`hud-details`/caméra/ciel/observer dans le registre, MissionSelect revient d'où il a été ouvert ; les pièges d'écriture de l'e2e consignés (E2E.md règle 17) et gardés (`tests/e2e-ui-guard.test.ts`, `assertInGame`) ; domaine de mutation `escape` | **fait 8 déc.** (§5 nonies) |
| **V5d** | `src/ui/graph/current.ts` (écrit à la main) **tenu aux mesures** de la vraie page : `tests/ui-graph-measured.test.ts` compare, pour chaque surface de `__bh.ui`, son z et son Escape aux mesures de `ui-explore` (`docs/progress/verification/ui-explore.json`), et la présence dans le registre ; un écart corrigé (`observe-panel` : z 60, le tiroir du télescope). **Pas retiré** : le recensement, le tableau de bord et ses tests le lisent ; ses transitions (59), encore déclaratives, vont à V10 | **fait 8 déc.** (tenu aux mesures) ; retrait des transitions : V10 |
| V6 | Modes de jeu et montures de caméra (déclarées, explorées) ; A320 et vaisseaux dans l'explorateur (mondes A320 au sol/en vol, Ranger/Lander/Endurance) | **fait 8 déc.** (hors e2e) : monde `air-A320` (8 déc. : ⌫ désarme NAV/LOC/APPR, « voler vers » arme vraiment la NAV) ; **les vaisseaux** (8 déc., §5 decies : ⌫ en `releaseFlight` dans le contrôleur, le changement de vaisseau ne garde plus l'autopilote) ; **l'A320 au sol** (8 déc. au soir : `a320-ground-explore`, GRD-1…5 ; le repoussage poussait l'A320 repris après un tour en F-35 — corrigé) ; **les montures de caméra** (8 déc. au soir : `mount-explore`, MNT-1…3 ; une vue de l'A320 gardée sur le F-35, et la position de l'A320 repris après une demi-seconde de F-35 devenue NaN — corrigés) |
| V7 | Activités, missions, guerre/formation/AAR à plusieurs appareils (mondes avec scénario) | **fait 9 déc.** (8–9 déc., §5 undecies) : le moteur des missions (`missionStep`, MSN-1..7) et le tuyau du ravitaillement (`aarStep`, AAR-1..8) explorés, domaine de mutation `missions` **99,4 %** avec tous les genres d'objectifs ; l'atterrissage de l'autopilote de guerre (monde `war-land-B`, guidage 94,6 %) ; **la flotte** (`fleet-explore`, banc `fleet` **90,7 %** ; la prise d'un ailier du même type n'emporte plus les automatismes — corrigé) ; **la loi de formation** (2 448 vols, banc `formation` **91,9 %** ; la place dans l'axe rejointe par le côté, sa hauteur gardée devant elle — 9 déc., croisements 11 → 3, FORM-4) ; **le jet derrière le panier** (`aar-law-explore`, 42 vols en boucle fermée ; la visée ralentie avant le pré-contact, 1,5 m au plus devant la pointe — 9 déc., dépassements 4 → 1, e2e `aar` 3/3) ; **le combat** (8 déc. au soir, §5 undecies, quatrième lot : `combat-explore`, CMB-1…3 ; l'A320 pris en plein combat tirait les missiles, leurres et canon du F-35, l'épave éjectée ses leurres et son canon — corrigé, une seule règle `weaponsRefusal` ; WAR-7 renvoie à l'explorateur) |
| V8 | Session, salon, Crew (deux contrôleurs dans un même monde) | **fait 9 déc.** : la formation en salon (`ui/netsession.ts formation`) est une action de l'explorateur de vol (`netform`, une vraie `NetSession`, l'autre pilote une piste simulée 300 m devant) : FLT-1/3/5 et la machine du guidage la jugent sur tous les mondes ; **les ordres de Crew** (8 déc. au soir, §5 quattuordecies : `crew-explore`, CREW-1…6 sur le vrai exécuteur et les vrais outils, F-35B/A320/Ranger ; un « ✓ » rendu pour un mode ou un ILS refusés — corrigé ; NET-4 renvoie à l'explorateur) ; **l'horloge du salon** (une seule règle dans la session, SES-1/2 sur ses 64 états ; NET-2 y renvoie) ; **deux programmes dans un salon par le vrai serveur** (`room-explore`, ROOM-1/2/3/5 : pilote, console, second pilote) ; **deux joueurs en vol ensemble par le serveur** (9 déc. : `room-form-explore`, la formation du pilote sur Bob — le joueur sans écran de `src/net/bot.ts` —, ROOM-6 ; le monde de salon commun `tests/verify/room-world.ts`) ; **l'amarrage de deux vaisseaux en salon** (9 déc. au soir, §5 quattuordecies : `room-dock-explore`, RDOCK-1…4, Bob en Endurance ; tenu au vaisseau d'un joueur parti, liens gardés hors du salon, chacun l'invité de l'autre — corrigés) ; **deux parties complètes du jeu** : l'e2e `net-dock` (deux vraies pages, 6/6 avec ces corrections) — les explorateurs gardent le bot, le contrôleur n'existant qu'une fois par processus ; **la fin d'un match quand son hôte part** (il tournait sans fin chez les autres — corrigé, `hostGone`) |
| V9 | Réglages et actions : graphes extraits des registres (`src/settings.ts`, keymap, `UiActionRegistry`, outils TARS) ; parité UI/`__bh`/TARS vérifiée par appel réel | **fait 9 déc.** (8–9 déc., §5 duodecies) : les 405 réglages à leurs bornes par le vrai vérificateur de TARS contre le schéma de l'UI (PAR-1..4) — **TARS bornait mal les 15 réglages des panneaux dédiés (un voyage à 5 c accepté) : corrigé**, bornes en un seul module ; les 40 surfaces mesurées contre les voies de TARS (SURF-1..3) ; les touches égales par construction ; **l'appel réel en page** (9 déc. au soir : e2e `settings-parity`, PV-1..3 sur 166 lignes des Paramètres — la touche, l'outil de TARS, `__bh` ; le panneau ouvert ne suivait pas un réglage changé par TARS, 155 lignes — corrigé) |
| V10 | Retrait des modèles écrits à la main remplacés (sim/war/systems BFS, drapeaux de `current.ts`) ; les gardes textuelles restantes listées comme telles | **lots 1–3 faits 8 déc.** (§5 terdecies ; lot 3 : BFS de la guerre et des manœuvres retirés, renvois aux explorateurs) : les drapeaux du graphe de simulation remplacés par des renvois vérifiés aux explorateurs, 5 obligations non prouvées au cliquet (les gardes spatiaux prouvés par FLT-7, une commande unique `pilotcmd.ts`), S-P1/S-P2/S-P4/S-P6 retirés, les 16 suites étiquetées par nature ; un défaut corrigé (le FMGC de l'A320 gardé à travers un changement d'appareil) ; **lot 4 fait 9 déc.** : les activités explorées sur le vrai contrôleur (`activities-explore`, ACT-1/ACT-2), une seule autorité (`controller/activity.ts`), 26 paires simultanées et ⌫ pendant une démonstration corrigés, BFS A-P1…A-P4 retiré ; **lot 7 fait 9 déc.** : l'EVA explorée sur le vrai contrôleur (`eva-explore`, EVA-OUT/IN/EXCLUSIVE), une seule autorité pour sortir et monter (la manette et la touche sortaient sans couper l'EOTS, remontaient télescope levé : corrigé), banc `eva` 100 %, BFS EVA-5 retiré ; **lot 8 fait 9 déc.** : les protections volées (`protections-explore`, 44 vols : Auto-GCAS du F-35, stationnaire automatique du Lander) contre leur armement déclaré, banc `protections` 100 %, matrice AVD-5 retirée ; **lot 9 fait 9 déc.** : le PCD du F-35 exploré sur son vrai code (`pcd-explore`, 22 pages, leurs touches, la sortie de l'EOTS sur la tête), BFS F35-5 retiré ; **lot 10 fait 9 déc.** : les phases de l'A320 explorées sur le vrai FMGC (`a320-phases-explore`, machine `a320-phases`, 40 changements de phase), 3 défauts corrigés (remise des gaz relancée à chaque image manettes sur TOGA, atterrissage hors approche gardé en phase de vol, TOGA refusé en phase de remise des gaz), banc `a320-phases` 100 %, BFS A320-5 retiré ; **lot 11 fait 9 déc.** : les cartes et les roues tenues à la vraie page (`ui-explore`, la carte plein écran devenue surface de `__bh.ui`, ses 4 onglets, MAP-TABS/MAP-ESCAPE), 3 défauts corrigés (l'onglet tactique hors de portée de TARS, ⌫ pris par la carte, un refus d'ouverture rendu « ok »), BFS MAP-5 retiré ; le graphe UI cible reste un modèle par nature (la cible de la réorganisation) ; **lot 12 fait 9 déc.** : le graphe de simulation sans obligation ouverte (⌫ de la caméra passé dans le contrôleur et exploré — le voyage de la caméra libre survivait à ⌫ : corrigé —, l'amarrage gardé aux vaisseaux, le Ranger au combat) ni modèle (S-P3 mesurée dans la page, S-P5 = SES-1), BFS CAM-6 retiré ; **lot 13 fait 9 déc.** : le BFS du réseau (N-P1…N-P4) retiré pour SES-1, ROOM-6, ROOM-1 et le nouveau ROOM-7 (le suivi et la cible d'un joueur parti, sur le vrai serveur) — **V10 terminé** : plus aucun modèle écrit à la main sauf la cible UI (par nature) |
| V11 | Couverture des parcours : arêtes du graphe produit parcourues, trous listés | **fait 9 déc.** — **dernier lot** (9 déc. au soir, §5 quindecies) : les 60 transitions de l'interface marchées par leurs vrais déclencheurs dans la page (e2e `ui-walk`, **48/60**, 12 trous datés et motivés, `ui-walk-coverage`) ; les parcours e2e jugés contre la même machine par `__bh.verify` (V3) ; **lot 1 fait 8–9 déc.** (§5 quindecies) : les arêtes des trois machines déclarées que le vrai code parcourt, comptées par leurs explorateurs (`src/verify/coverage.ts`) — Escape 28/28, modes 32/32 (les pas d'environnement n'étaient jugés par rien : jugés), guidage 518/733 (215 trous listés au cliquet, `tests/verify/coverage-baseline.ts`) ; **lot 2 fait 9 déc.** (§5 quindecies) : guidage 523/640, **117 trous** — les mondes au sol en loi d'avion (celui d'avant, en loi de fusée, n'existe pas dans le jeu), un monde juste décollé (`climb-B`), « en l'air » dans l'arbitre (`airborne`, FLT-8 et ses témoins), la machine resserrée sur le code (50 arêtes impossibles) ; **lot 3 fait 9 déc.** : les automatismes volés jusqu'à leur fin (`END_RUNS`, 12 fins, aucun invariant rompu), **106 trous**, `check:explore` 109/109 (le « flake » GRD-5 était une fuite de `fleet.config`) ; **lot 4 fait 9 déc.** : des sondes depuis les états du porte-avions, trois défauts corrigés (les brins et l'appontage vertical acceptés sur le pont, la course de décollage acceptée en mer), la machine connaît les versions du F-35, **85 trous** ; **lot 5 fait 9 déc.** : **598/598, 0 trou** — la machine resserrée sur quatre faits du code, 26 sondes (roulage de l'ILS, arrêt aux brins, ciel côtier), les fins de l'autopilote de guerre ; deux défauts corrigés (le manche ne coupait pas l'orbite ; l'atterrissage refusé de l'autopilote de guerre jamais redemandé) ; banc du guidage 94,8 % avec ces gardes (V10 lot 7) |

## 5. Mesures V1 (8 déc. 2026, M1 Max, HEAD `3eeda2312` + V1, `bun test tests/verify/`)

- Profondeur 2 : **63 états, 216 transitions, 3,9 s** ; profondeur 3 : **188 états, 1 134 transitions, 21 s**.
- **51 causes réelles** (49 à la profondeur 2, 2 de plus à 3), en trois familles :
  - orbite, attente, break et récupération (⇧X) s'engagent par-dessus une autre automatisation, et les autres par-dessus
    elles : aucune ne coupe les autres (`orbitStart`, `holdStart`, `breakStart`, `recoverStart`, et `tankerStart`, `ilsStart`,
    `aeroStart`, `trapLand` envers ces quatre) ;
  - la formation sur un appareil (`formOnAircraft`) pose son interception d'ombre par-dessus un ravitaillement ou un ILS ;
  - après l'éjection, les automatismes du jet abandonné s'engagent encore (aucune fonction de départ ne lit `ejection`).
- **Tiennent dans tout l'espace exploré** : Backspace coupe tout (FLT-2), l'A320 ne porte aucun automatisme du F-35
  (FLT-3), un changement d'appareil n'emporte rien (FLT-4), manette et pose finies (FLT-6) — le travail du 6–7 déc. sur ces
  points est confirmé par l'exploration.
- Témoins positifs : `aarOff()` inopérant → 7 causes nouvelles dont `FLT-2 release` ; garde de `trapLand` retirée →
  `FLT-3 trap`. Les deux passaient les 16 suites de `check:proofs`.
- Non vérifié : l'accessibilité de chaque cause depuis l'UI (une touche peut être bloquée en amont, en éjection par exemple) —
  V3 le dira par les parcours.

## 5 bis. Mesures V2 (8 déc. 2026, M1 Max, HEAD `f153da92d` + V2)

- `bun test tests/verify/flight-explore.test.ts` : profondeur 2 → **39 états, 216 transitions, 3,9 s, 0 cause** (4 tests
  verts) ; profondeur 3 → **63 états, 702 transitions, 14,4 s, 0 cause**. L'espace d'états a fondu (63 → 39 à la profondeur 2,
  188 → 63 à la profondeur 3) : les états cassés, qui se multipliaient, n'existent plus.
- **La régression du 7 déc. corrigée** : `ilsStart` appelait `warAutoSet(false)`, alors que l'autopilote de guerre engage
  lui-même l'ILS pour se poser (`warauto.ts`, `landing = true` puis `ilsStart`) : il se coupait en rentrant. L'arbitre garde
  l'autopilote de guerre quand l'approche est la sienne. Non exploré : le monde de l'explorateur n'a pas de mission (V7).
- Témoins positifs : arbitre rendu inopérant (`takeGuidance` → `null` sans rien couper) → **67 causes** reviennent (FLT-1 et
  FLT-5) ; `aarOff()` inopérant → `FLT-2 release` ; garde de `trapLand` retirée → `FLT-3 trap`.
- `bun run check:proofs` : 0 violation (META-13, MAN-1, WAR-2 vérifient désormais l'appel à l'arbitre — des gardes, pas des
  preuves). Tests ciblés : 229 tests, 39 fichiers, 0 échec (aar, carrier, ils, formation, intercept, orders, aerobatics,
  assistlevel, deckland, trap, missions, war-graph, netsession…). Aucun e2e lancé pour ce lot.
- Changement de comportement voulu (D1) : orbite, attente, break et ⇧X coupent désormais les autres automatismes et sont
  coupés par eux ; la formation sur un appareil coupe ravitaillement et ILS ; après l'éjection, tout départ est refusé avec un
  message. La formation d'un salon reste permise à tout appareil qui vole (`form` n'est pas propre au F-35).

## 5 ter. V2b : la machine déclarée et le raffinement (8 déc. 2026, M1 Max)

- `bun test tests/verify/` : 7 tests verts. Profondeur 2 : 180 pas réels distincts, tous des arêtes de la machine ;
  profondeur 3 : **202**, 0 écart (63 états, 702 transitions, 12,9 s).
- **Ce que la machine a appris à l'explorateur** : à la profondeur 3, `f35:icpt --icpt--> f35:idle`. L'ordre d'interception est
  un **interrupteur** (donné à nouveau, il coupe), comme le ravitailleur sans options et l'autopilote de guerre sans argument.
  La machine le dit désormais (`TOGGLES`). Le code n'a pas changé : c'est la spécification qui était incomplète.
- **Ce que la machine voit et que les invariants ne voient pas** (témoin positif) : un départ qui lâche les autres puis refuse
  (`orbitStart` muté). Le jet perd son automatisme pour rien, sans que FLT-1..6 ne bronche, et la machine le voit (6 pas hors
  de ses arêtes).
- **L'union à un seul champ `guidance` est écartée**, et c'est un écart à l'E1 du §2. Les 15 champs sont lus par environ
  500 lignes du jeu (HUD, sauvegardes, réseau, cockpit) ; deux compositions sont voulues ; l'arbitre rend déjà « deux à la
  fois » inatteignable, ce qui est prouvé par FLT-1. La machine apporte au lecteur le graphe de ce qui peut suivre quoi,
  vérifié sur le vrai code. Si Sam veut quand même l'union (une garantie par `tsc` plutôt que par exploration bornée), c'est
  un lot à part.

## 5 quater. V3 : le moniteur dans le jeu qui tourne (8 déc. 2026)

- **Unitaire, sur le vrai contrôleur** (`tests/verify/runtime.test.ts`, 4 tests verts) :
  - témoin négatif : une orbite puis l'ILS, 70 images surveillées, 0 violation ;
  - témoins positifs : deux automatismes écrits derrière l'arbitre sont signalés (FLT-1, 5 images), et le témoin intégré voit
    les deux défauts sans rien écrire dans le jeu.
- **Dans la vraie page** (`verify-monitor.e2e.test.ts`, kerr-mini, plein écran, run `20261208-162933-verify-monitor`, 3/3) :
  - vol par pas : 62 images, 2 pas de guidage, état final `f35:ils`, 0 violation ;
  - défaut injecté : `FLT-1 … ils + orbit (3 frames)` ;
  - après le relâchement : propre, état `f35:idle` ;
  - Labo ouvert par le vrai chemin (Paramètres → recherche « invariants » → le résultat du Labo) : la ligne dit « Clean — 25
    frames », et le bouton *Witness* cliqué au pointeur répond « witness caught ».
- Les 12 e2e `journey` appellent `verifyClean` (§4 E2E.md règle 16). **Ils n'ont pas été relancés dans ce lot** : leur
  premier passage dira si un parcours sort de la machine.
- **Coût non mesuré** : environ 15 lectures de champs, 4 prédicats et une pose par image. À mesurer au profileur CPU au
  prochain gros e2e ; le moniteur se coupe dans le Labo.

## 5 sexies. V4 : le banc de mutation (8 déc. 2026, M1 Max)

**Ce qu'il mesure.** Chaque mutant est le vrai code avec un défaut qu'une régression pourrait apporter :

- l'appel à l'arbitre retiré d'une fonction de départ (`guidanceRefusal` ou `takeGuidance`) ;
- le « lâcher » d'un propriétaire rendu inopérant ;
- le drapeau F-35 ou la version d'un propriétaire inversé ;
- une garde de l'arbitre désactivée ;
- une instruction du relâchement retirée.

Le mutant est écrit dans une copie de l'arbre, puis la vérification du domaine tourne : les ordres qui doivent s'engager, puis
l'explorateur sur les six mondes, arrêté au premier monde qui trouve une cause, puis le moniteur et la machine. Un mutant que la
vérification laisse passer est un survivant, c'est-à-dire un défaut que les preuves ne voient pas. Les instructions qui ne
construisent que des mots (`let_.push`, `said.add`) sont écartées, parce qu'aucune preuve d'état ne peut les voir.
Témoin négatif : l'arbre non muté passe (sinon, aucun score). Témoin positif : les mutants tués, chacun par sa cause nommée.

**Premier passage : 33,3 %** (32 tués sur 96, `b9ea788f0`, 15:39 UTC). Par opérateur :

| Opérateur | Tués |
|---|---|
| appel retiré | 9/18 |
| lâcher inopérant | 8/15 |
| drapeau d'appareil inversé | 1/15 |
| garde désactivée | 1/4 |
| instruction du relâchement retirée | 13/44 |

L'explorateur V1–V3, un seul monde, n'atteignait ni le pont, ni la catapulte, ni le décollage court, ni la piste. Il n'atteignait
pas non plus le radar : sa cible était dans le dos de l'avion, parce que le 4ᵉ argument de `ourGroundPose` est un temps et non un
cap. Il n'atteignait ni le trafic, ni la guerre. Deux autorités étaient dupliquées : chaque fonction de départ redisait la garde
d'appareil à sa façon, et `release.ts` relistait les automatismes que `jetToggle("ap")` coupait déjà.

**Ce qui a changé** :

- **Une seule autorité** dans la table de l'arbitre :
  - `guidanceRefusal(id)` (éjection, appareil `f35Only` avec le message propre à l'ordre, version `variant`) est demandé en
    premier par les 17 départs ;
  - `takeGuidance(id)` ne fait plus que couper les autres ;
  - `releaseGuidance` sert à ⌫ (`releaseAircraft`) et au changement d'appareil (`clearAircraftModes`) ;
  - `rwy` est au F-35 ;
  - l'APPR de l'A320 (`a320App`) est lu par le propriétaire `ils`.
- **Défauts du jeu corrigés** :
  - `catLaunch` plaçait un A320 voisin sur la navette avant de le refuser, et replaçait l'avion abandonné après l'éjection (un
    nouveau vol, qui effaçait l'éjection) ;
  - un F-35B prenait les brins par un ordre direct (TARS, `__bh`) ;
  - le changement d'appareil « placé par la page » gardait la manette : un A320 pris après une course au décollage arrivait en
    TOGA, son A/THR armé ;
  - deux appels redondants sont retirés, `takeGuidance` dans `aarBegin` (seul appelant : `tankerStart`, qui la prend déjà) et
    dans `catLaunch` (le placement est un nouveau vol, qui lâche tout).
- **L'explorateur sur six mondes** (`tests/verify/flight-world.ts`) :
  - `air-B` : Edwards, le Ford devant, un avion sur le radar et un avion de ligne du trafic réel ;
  - `war-B` : une mission ;
  - `carrier-C`, `carrier-B` : 300 m au-dessus de la mer, le Ford à 9 km ;
  - `deck-B` : sur sa voie de décollage ;
  - `runway-B` : au sol.

  Chaque monde déclare les ordres qui doivent s'engager depuis son départ (`live`), pour qu'une garde devenue trop stricte se
  voie aussi. FLT-3 couvre la version, FLT-4 les tenues et l'AP de l'A320. Témoins :
  - « qui peut lancer » rendu oui-à-tout fait ressortir 35 causes ;
  - un refus sans arbitre sur le pont est vu ;
  - le refus des brins au B, de la catapulte à l'A320, de l'orbite à l'A320.

  **0 cause dans les six mondes**, et 515 pas réels distincts dans la machine du guidage.

**Les passages suivants** (M1 Max, 4 copies de l'arbre, `b9ea788f0` + les changements de ce lot ; `mutation-guidance.json`) :

| Passage | Score | Ce qui l'a fait monter |
|---|---|---|
| 1 (15:39 UTC) | 33,3 % (32/96) | — |
| 2 (16:24 UTC) | 70,2 % (66/94) | l'arbitre seule autorité, six mondes, leurs ordres qui doivent s'engager |
| 3 (16:45 UTC) | 89,2 % (83/93) | la spécification des drapeaux déclarée à part (`src/verify/flight-spec.ts`, 11 drapeaux tués) ; ce que ⌫ dit lâcher ; FLT-5 lit aussi les maintiens ; un mutant équivalent écarté |
| **4 (16:54 UTC)** | **92,5 % (86/93), ≥ 90 % : domaine prouvé** | après chaque ordre de chaque monde, ⌫ puis le changement d'appareil ne doivent rien laisser voler — le décollage de l'A320 et son AP |
| 5 (19:00 UTC, V6) | 93,5 % (87/93) | le monde `air-A320` (AP1, NAV, APPR ; ce qui est armé lu) : le cap tiré après ⌫ tué |
| 6 (18:50 UTC, V7) | 94,6 % (88/93) | le monde `war-land-B` (une mission qui rentre se poser) : la composition `WAR_LANDING` tuée |

Par opérateur au passage 4 : appel à l'arbitre retiré 32/34, lâcher inopérant 15/15, drapeau d'appareil 15/15, version 4/4, garde
5/6, instruction du relâchement 15/19. Le banc entier dure **8 min** (tués vite par `EXPLORE_BAIL`, chaque survivant déroule
toute la vérification).

**Un mutant équivalent**, écarté du score et affiché avec sa raison (`equivalent` du domaine dans `scripts/mutate.ts`) : la garde
`g.id === id || !g.on(this)` de `takeGuidance`. Sans elle, le `off()` de chaque propriétaire est appelé aussi pour ceux qui ne
volent pas (chaque `off()` est sans effet sur un automatisme coupé) et pour l'ordre lui-même, dont le départ réécrit son état juste
après : même état. Chaque entrée de cette liste est une affirmation qu'un lecteur vérifie dans le code.

**Le passage 3 a fait corriger encore une chose dans le jeu** : après l'éjection, le pilote automatique (`jetToggle`), NAV
(`navToggle`, `routeFlyTo`) et le suivi de terrain (`tfStart`) s'engageaient encore sur l'avion abandonné. FLT-5, qui ne lisait
que les ordres du guidage, lit maintenant les maintiens (`holdsOn`) et l'a vu. Ces quatre départs demandent `ejectedRefusal`,
et la garde META-13 les couvre.

**Les 7 survivants, hors de portée de ce domaine, à reprendre** :

- la formation d'un salon (`ui/netsession.ts`, ses deux appels) demande deux contrôleurs : V8 ;
- ~~l'atterrissage de l'autopilote de guerre (composition `WAR_LANDING`) demande une mission qui rentre se poser : V7~~ — tué au
  passage 6 (monde `war-land-B`, §5 undecies) ;
- le roulage de l'A320 (`a320Taxi`, ×2) demande le réseau de roulage d'un aéroport, et le ravitaillement de l'A320 (`tank320`)
  un ravitailleur pour lui : un monde « aéroport » à V6 ;
- `F.hdgPull` après ⌫ sur l'A320 : le cap tiré n'est pas encore lu par `holdsOn` (V6, avec les modes de l'A320).

## 5 septies. V5a : la touche Escape (8 déc. 2026)

**La table.** `ESCAPE_RULES` (`ui/keys.ts`) : la première règle vraie décide — outil intérieur annulé, rien d'ouvert (la touche
passe au clavier, qui ouvre la pause), champ qui garde sa touche (console OBC, écran capturé du cockpit, autre champ), champ
de recherche plein vidé, champ vide quitté et sa surface fermée, sinon la surface au premier plan fermée. Le listener l'exécute
(`escapeKey`) ; la machine `ESCAPE_MACHINE` (4 états : jeu, pause, surfaces, outil ; 5 événements) en est construite.

**L'explorateur** pilote le vrai `keys.ts` et le vrai `WindowManager` (le singleton `wm`) dans `bun test`. Les surfaces y
sont inscrites exactement comme celles du jeu : une fenêtre comme `camerapanel.ts`, une modale comme `kit/index.ts`, la pause
comme le routeur de son menu, un outil intérieur comme `missioneditor.ts`. Elles tournent sur un faux élément qui ne porte que
les membres touchés. Trois fenêtres, une modale, la pause, l'outil ; 10 actions (ouvrir, mettre devant, fermer, outil, Escape).
Invariants :

- UI-ESC-1 : Escape ferme la surface au premier plan (z du WM pour les fenêtres, couche des modales au-dessus) ;
- UI-ESC-2 : une à la fois ; rien d'ouvert → la pause et elle seule ;
- UI-ESC-3 : la pile est exactement les surfaces ouvertes ;
- UI-ESC-4 : dans chaque état, ce qu'Escape fermerait est ce qui est devant ;
- UI-ESC-5 : un outil actif est annulé d'abord, rien ne se ferme.

Plus le raffinement sur la machine. **Profondeur 6 : 246 états, 2 886 transitions, 46 ms, 0 contre-exemple.**

**Ce qu'il a trouvé** sur le code d'avant (pile dans l'ordre d'ouverture, `stack.pop()`) :

- une fenêtre cliquée pour la mettre devant : Escape fermait l'autre, derrière ;
- une fenêtre rouverte par son bouton restait derrière la dernière cliquée (seul le panneau SIG se mettait devant) et Escape la
  fermait d'abord ;
- une fenêtre ouverte pendant la pause ou sous une modale (bande 40–49, sous la couche 50) : Escape la fermait, invisible,
  avant la pause ou la modale.

**Correctif** : Escape ferme l'entrée de plus haute couche, la plus récente à égalité ; la couche d'une fenêtre est son z dans
le WM (`onEscape(close, el)`), celle d'une surface sans élément est celle des modales (50), sauf déclarée (la roue : 40). Une
fenêtre qui s'inscrit est mise devant (`escapeLink`, module sans import : `keys.ts` atteint le WM par ses imports). Les 7
fenêtres passent leur élément ; META-8 le garde (témoin : la fenêtre du ciel sans élément est signalée).

**Témoins** : positif (les fenêtres inscrites sans élément, comme avant : UI-ESC-1 et UI-ESC-4 sur les trois chemins) ; négatif
(A/A : deux explorations identiques, aucun contre-exemple).

**Pas ici** (il faut une page réelle, V5c) : les champs de texte, le câblage de chaque vraie surface, le z réel des surfaces
sans élément (le panneau du Labo, les surcouches du HUD) — la règle « couche 50 par défaut » y est à confirmer.

## 5 octies. V5b : les modes de jeu (8 déc. 2026)

`planMode` est pur. Ses étapes (`openPhoto`, `stopWalking`, `disembark`…) s'exécutent dans `main.ts` (`runModeStep`), qu'on ne
peut lancer que dans une page. Le lot sépare donc les deux :

- **ici, dans `bun test`** (`tests/verify/modes-explore.test.ts`) : le vrai planificateur, chaque étape par son effet déclaré
  (`MODE_STEP_EFFECTS`, lu dans `runModeStep`, `leaveWalk` et l'action `btn-ship`). Trois départs (un appareil en vol, la
  caméra libre sans vaisseau, à pied), avec et sans la trappe à portée ; 10 actions (les 4 modes demandés ; posé, décollé, un
  sol proche ou non, un rendu hors ligne lancé ou non). 48 à 61 états par départ, 0 contre-exemple. Invariants :
  - MODE-1 : un changement accepté mène au mode demandé, sans étape qui échoue ;
  - MODE-2 : refusé seulement quand il le faut (un rendu ; à pied sans sol proche ni appareil posé) ;
  - MODE-3 : le mode photo revient à son mode de base sans rien changer d'autre ;
  - MODE-4 : l'état reste possible (pas à pied et spectateur à la fois, pas de spectateur sans vaisseau piloté, pas de photo
    sans base).
- **dans Chrome (V5c)** : les effets réels de `runModeStep`, comparés aux effets déclarés.

Témoin positif : `stopWalking` qui laisse le marcheur est vu (MODE-1). La machine `MODE_MACHINE` est volontairement large
(tout mode vers tout autre, ou refus) ; les règles précises sont dans les invariants.

## 5 nonies. V5c : l'interface explorée dans la vraie page (8 déc. 2026, kerr-mini)

**L'e2e `ui-explore`** (`tests/e2e/ui-explore.e2e.test.ts`) ouvre chacune des 40 surfaces du registre `__bh.ui` par son action,
la ferme par la vraie touche Escape (CDP), puis par son action ; il lit sa couche réelle (z calculé du plus haut ancêtre
positionné) et l'entrée qu'elle a mise sur la pile (`__bh.ui.escape()`). Par paires (~160), il vérifie qu'Escape ferme celle
que le navigateur dessine devant. Il change enfin de mode par `__bh.mode` et compare l'état réel aux effets déclarés de V5b.
Invariants UIX-1 (un Escape, une surface), UIX-2 (son action la ferme, rien ne reste), UIX-3 (sa couche du bon côté de la
bande des fenêtres), UIX-4 (Escape ferme celle de devant), MODE-R (`runModeStep` = `MODE_STEP_EFFECTS`).

**Quatre passages.** Le premier n'avait jamais quitté l'écran titre (Sam l'a vu à l'écran du mini) : toutes ses mesures
étaient prises par-dessus. Les erreurs d'écriture sont consignées (E2E.md règle 17) et gardées : `assertInGame`
(`tests/e2e/lib/ui.ts`), `tests/e2e-ui-guard.test.ts` (qui a aussitôt attrapé `ui-layout-audit`, qui « fermait » le titre en
cachant son DOM, et le recensement, qui mesurait sous le voile d'entrée). Second passage : modes ✓ (les effets réels de
`runModeStep` sont ceux déclarés), 10 paires fausses ; troisième : 1 paire ; **quatrième (`20261208-185215-ui-explore-4`) : 39/40 surfaces ouvertes, 37 fermées par Escape (les deux
autres n'ont pas d'entrée : `hud-details`, la console OBC ; `sky-events` ne s'ouvre pas sans événement), 165 paires dont 1
fausse, modes 8/8, 0 erreur JS** ; `ui-graph-census` 9/9 (35 surfaces), `ui-layout-audit` 4/4.

**Ouvert** : la paire galerie des scènes + éditeur de missions — un Escape a fermé les deux, alors que la pile n'en ferme qu'un
(l'éditeur, devant). La galerie a un second chemin Escape à elle (`scenes.ts` `onKey`), en double de son entrée sur la pile :
suspect, non prouvé. À reproduire par une sonde ciblée avant toute correction.

**Ce qu'il a fait corriger dans le jeu** :

- la couche d'Escape est le z réel de toute surface inscrite avec son élément (`zOf`, calculé dans la page) — mesuré : le
  Labo à 4 (il passait devant les fenêtres), la barre photo à 40, l'assistance visuelle à 48 (une fenêtre du WM oubliée), le
  replay et le télescope à 60 (sous les modales pour Escape, au-dessus à l'écran) ;
- le tiroir du télescope (les cibles, « observer ») a sa propre entrée : Escape ferme le tiroir, puis le télescope ;
- dans le registre : `help-shortcuts` se disait ouvert dès qu'une modale l'était (`.k-modal`) ; ouvrir `hud-details` levait
  une exception (`btn-info` disparu) ; la caméra et le ciel se fermaient par `closeTop` (la surface de devant, une autre
  quand une était au-dessus) ; « observer » lisait une page remplacée par le télescope ;
- MissionSelect ouvert en jeu (TARS, `__bh`) rouvrait l'écran titre en se fermant.

**Composition écrite** : quitter le replay restaure le jeu d'avant lui et emporte le mode photo ouvert pendant le replay.

**Banc de mutation** : domaine `escape` (36 mutants : règles de `ESCAPE_RULES`, choix du devant, pile, lien du WM, élément de
chaque surface) **100 %** — après l'ajout d'UI-ESC-6 (une fenêtre ouverte vient devant), que le banc a montré manquant.

## 5 decies. V6 : les vaisseaux (8 déc. 2026)

**⌫ dans le contrôleur.** La partie « vol » de `releaseControls` (`main.ts`, une fermeture hors de portée d'un test) est
devenue `releaseFlight` (`controller/release.ts`) : maintien, autopilote, récupérations, puis `releaseAircraft`. `main.ts`
l'appelle et ne garde que ce qui est à la page (mission, cinématique, voyage, aéroport).

**L'explorateur** `tests/verify/vessel-explore.test.ts`, trois mondes (Ranger, Lander, Endurance au-dessus de la Lune ; les deux
autres placés à côté, à prendre) :

- profondeur 1, chacun des 12 autopilotes, 9 maintiens et la récupération, puis un tiers de seconde de vol : VSL-3 (borné :
  autopilote et maintien connus, manette dans [0, 1], position finie), rien ne lève ;
- 198 séquences ciblées « un automatisme, puis ⌫ ou un autre vaisseau » : VSL-1 (⌫ ne laisse rien), VSL-2 (le vaisseau pris ne
  vole rien de l'autre, jugé au changement même) ; témoin positif (l'autopilote remis après le changement : vu).

**Ce qu'il a fait corriger** : changer de vaisseau gardait l'autopilote et le maintien (`pilot.newFlight` ne les remet pas) — le
vol stationnaire ou l'amarrage du Ranger continuaient sur le Lander. Les deux branches de `switchVessel` les remettent à zéro.

**Observé, voulu** : un tiers de seconde après certains changements, la protection de la sphère d'exclusion (`guardTook`,
`kos`) prend le maintien en station — le vaisseau quitté était à 5 m (le placement du monde, pas les 3 km voulus) ; c'est la
protection, comme le GCAS d'un avion, jugée hors de VSL-2.

**L'A320 au sol** (`tests/verify/a320-ground-explore.test.ts`, 8 déc. 2026 au soir, M1 Max). L'A320 est à l'arrêt sur
le sol d'Edwards. L'explorateur enchaîne les actions de son MCDU, de sa roue, de `__bh` et de TARS :

- le tracteur appelé, la poussée, l'arrêt, le dételage (`a320PushCmd`) ;
- le frein de parc, les escaliers, les cales (`a320Service`) ;
- la poussée pour rouler et le retour au ralenti ;
- ⌫ ;
- un tour en F-35 puis l'A320 repris.

Les invariants :

- GRD-1 : l'A320 repris n'est pas poussé par son tracteur ;
- GRD-2 : l'avion roule, aucun service ne reste ;
- GRD-3 : frein de parc ou cales, au ralenti, l'avion ne roule pas ;
- GRD-4 : l'état reste borné ;
- GRD-5 : pendant le tour en F-35, rien de l'A320 au sol ne le pousse.

**Résultats.**

- Profondeur 2 : 21 états en 13 s. Profondeur 3 : 41 états et 231 transitions en 68 s, 0 contre-exemple.
- **Défaut trouvé et corrigé.** La sonde montrait l'A320 repris roulant à 1,53 m/s, toujours en repoussage : l'état
  « pushing » du tracteur survivait au changement d'appareil. `clearAircraftModes` arrête maintenant la poussée
  (`a320Push.stop()`) et laisse la barre attelée.
- **Témoin positif** : `stop` neutralisé, GRD-1 et GRD-5 sont vus.
- **Graphe de simulation** : `ac-a320-ground` a désormais une remise à zéro au changement d'appareil (GRD-1) et un garde
  (GRD-5) prouvés. Le cliquet passe de 5 à 4.
- **Observation, non jugée** : rien n'empêche de rouler sur ses moteurs le tracteur encore attelé (`connected|thr|rolling`).
- **Pas ici** : le roulage guidé par le réseau OSM (son chargement est asynchrone, depuis le réseau) ; les pannes.

**Les montures de caméra** (`tests/verify/mount-explore.test.ts`, 8 déc. 2026 au soir, M1 Max). Depuis le F-35 et depuis
l'A320 en vol, l'explorateur enchaîne :

- le choix d'une vue, comme `setMount` (le poste, la poursuite, le train de l'A320) ;
- les vues suivante et précédente (`cycleMount`) ;
- la remise à zéro (`resetShipView`) ;
- les changements d'appareil dans les deux sens ;
- l'éjection.

Invariants :

- MNT-1 : la vue gardée et la dernière vue de coque appartiennent à l'appareil piloté ;
- MNT-2 : la vue est une de la table ;
- MNT-3 : la place de la caméra est finie.

Profondeur 2 : 41 états ; profondeur 3 : 112 états et 369 transitions ; 0 contre-exemple après les corrections.

- **Défaut 1, corrigé.** La vue du train de l'A320, gardée sur le F-35 : le panneau disait « Train principal » alors que
  l'image était la poursuite (repli de `mountPose`), et « vue précédente » sautait sur `missile`. Correctif : `craftMounts`
  (contrôleur) pose les points d'attache du nouvel appareil et ramène une vue étrangère à la poursuite. Les sept appels à
  `setMountVessel` passent par lui. Témoin positif : l'ancien chemin est vu (`view:gear → switch:f35`).
- **Défaut 2, corrigé, grave.** A320 → F-35 (0,5 s) → A320, et la position de l'A320 repris devenait `NaN`. `fleet.coast`
  rendait, pour un avion laissé à 3 km dans l'air, une position finie mais absurde (10¹⁷⁰), avec une vitesse de 10¹⁷² c :
  la décroissance d'orbite « sur rails » calculée dans l'air bas. Le garde existant ne refusait que `NaN`. Correctif : le
  même repli (« là où il a été laissé ») pour un résultat invraisemblable, plus de 3 fois sa vitesse + 300 km/s ou plus
  loin que ce temps ne le permet. La cause dans `coastRaw` reste : un avion laissé en vol reste suspendu là où il a été
  laissé. FLT-6 ne l'avait pas vu, parce que la clé de l'explorateur de vol, sans la position, fusionnait cet état avec un
  autre déjà visité.
- **Vérifié** : les tests de la flotte (`fleet`, `fleet-coast`, `rails-mean-orbit`, `hole-endurance`, `dock-spin`…),
  52/52.

## 5 undecies. V7 : les missions, le ravitaillement, l'atterrissage de guerre (8 déc. 2026, M1 Max, HEAD `1d9992394` + V7)

**L'atterrissage de l'autopilote de guerre.** Le monde `war-land-B` (`tests/verify/flight-world.ts`) lance une mission dont
l'objectif est de se poser ; l'autopilote de guerre y engage lui-même son approche (ILS, brins, pont). La machine du guidage
(`src/verify/machines/guidance.ts`) déclare ces arêtes : `take:warAuto` et sa fin peuvent mener à `ils`, `trap` ou `deck`.
Le banc du guidage, passage 6 : **94,6 % (88/93)**. La garde `g.id === "warAuto" && this.warAuto?.landing` est tuée.

**Le moteur des missions** (`tests/verify/mission-explore.test.ts`). Il pilote le vrai `missionStep` (`game/mission.ts`, ce que
tournent les missions, la guerre, l'école, les défis et le réseau).

La mission a six objectifs :

- atteindre A ;
- détruire après l'avoir atteint ;
- identifier après l'avoir atteint (optionnel) ;
- escorter (optionnel) ;
- protéger 20 s (exigé) ;
- se poser au terrain après la destruction.

Elle a aussi trois déclencheurs (un temps qui dit un mot ; un objectif fait qui dit un mot, puis fait échouer ; un objectif fait
qui fait gagner) et une limite de 60 s.

Le monde change par 13 actions : voler vers A, le terrain ou le départ ; se poser ; détruire l'une des quatre unités ; amener
l'escorté ; attendre 10 s ou 30 s ; perdre l'avion ; et « frappe », deux choses dans la même image. Le temps n'avance que par
les attentes, si bien que 20 s, 30 s et 60 s tombent exactement.

Invariants :

- MSN-1 : une mission finie est figée ;
- MSN-2 : fait ou échoué le reste ; un objectif « après » n'est pas actif avant son préalable, et l'est dès qu'il est fait ;
- MSN-3 : gagné ⇔ les exigés faits ou un déclencheur de victoire ;
- MSN-4 : chaque « fait » dit une fois, à son heure ;
- MSN-5 : fait ⇔ atteint, jugé par un oracle écrit depuis le monde, pas depuis le code ;
- MSN-6 : échoué ⇔ sa cause, dans les deux sens (l'unité perdue, l'escorte quittée plus de 30 s ; pour la mission : l'avion
  perdu, la limite passée, un exigé échoué, l'échec d'un déclencheur) ;
- MSN-7 : ce qui est dit est ce qui s'est passé (`fail` et `win` à la fin et en dernier, `failedObj`, chaque déclencheur une
  fois et dans le journal).

**Profondeur 5 : 6 343 états, 28 145 transitions, 142 ms, 0 contre-exemple.**

**Le tuyau du ravitaillement** (`tests/verify/aar-explore.test.ts`). Il pilote le vrai `aarStep`, ce que tournent le
ravitaillement du F-35 (`controller/aar.ts`) et les ailiers du ravitailleur A320. Onze manœuvres de la perche durent chacune
quelques secondes d'images de 50 ms :

- tenir le pré-contact ;
- entrer doucement, trop vite, sur le bord, trop à côté ;
- pousser ;
- tenir ;
- pousser jusqu'au fouet ;
- un à-coup d'image de 0,25 s ;
- reculer ;
- glisser de côté ;
- s'éloigner.

Invariants :

- AAR-1 : le carburant ne passe que verrouillé, dans la plage, réservoirs non pleins ; le donné ne fait que croître ;
- AAR-2 : les feux, et « fini » seulement plein et définitif ;
- AAR-3 : contacts comptés ⇔ dits ;
- AAR-4 : après un breakaway, pas de contact avant la nouvelle autorisation ;
- AAR-5, à chaque image : chaque événement dit ⇔ sa transition ;
- AAR-6, les règles du tuyau à chaque image : breakaway ⇔ fouet, 6 s et 15 m avant la nouvelle autorisation, flux ⇔ verrouillé
  et dans la plage, l'enfoncement mesuré depuis le point de rencontre, départ après 2 s ;
- AAR-7 : chaque manœuvre obtient ce que la recette de VOL-AVIONS promet, et la vitesse de rapprochement affichée est celle de
  la perche ;
- AAR-8 : la pointe et le panier affichés.

**Profondeur 6 : 2 267 états, 11 916 transitions, 2 s, 0 contre-exemple.**

Les quatre phases (pré-contact, contact, breakaway, fini) sont atteintes.

**Témoins.** Chaque explorateur a ses témoins positifs : le vrai pas, enveloppé d'un défaut injecté.

- Côté missions : une mission qui continue après la fin, un « fait » dit deux fois, un objectif rouvert, une victoire avec un
  objectif restant, une unité dont la perte n'est pas vue. Chacun est vu par l'invariant visé.
- Côté ravitaillement : du carburant hors contact, le flux laissé ouvert après un débranchement, un « fini » sans plein, un
  breakaway pardonné aussitôt ou au bout d'une seconde. Chacun est vu aussi.
- Témoins négatifs : deux explorations A/A sont identiques et ne trouvent rien.

**Le domaine de mutation `missions`** (`scripts/mutate.ts`) porte sur les gardes désactivées, les instructions retirées et les
inégalités retournées de `missionStep` et `aarStep`.

Ce qui est écarté, avec la raison écrite dans le domaine :

- les inégalités contre une distance ou une mesure continue, qu'un retournement ne change qu'à égalité exacte ;
- les genres d'objectifs que l'explorateur ne pilote pas encore (qualification, route, éclipse, formation, démonstration) ;
- un mutant équivalent : le temps de la phase au contact, que personne ne lit.

Le score est passé de **57,3 % à 99,2 % (121/122)** en trois passages. Le banc complet dure environ 30 s.

Les survivants ont fait ajouter les jugements qui manquaient : une cause qui doit faire échouer, l'activation d'un objectif
« après », les mots dits, la vitesse de rapprochement, l'enfoncement depuis le point de rencontre, le débranchement. Ils ont
aussi fait ajouter les mondes qui manquaient : deux choses dans la même image, un à-coup d'image, un déclencheur qui fait
échouer. Le premier monde rendait la victoire par les objectifs inatteignable : l'intrus à identifier était au terrain où l'on
se pose.

**Le survivant** est `s.lastAlong = null` au contact. Sans cette ligne, la première image verrouillée calcule la vitesse de
rapprochement depuis la mesure libre ; l'affichage diffère de moins de 0,2 m/s pendant 0,3 s. Il n'est pas équivalent, et il
reste compté.

**Rien à corriger dans le jeu** : le moteur des missions et le tuyau tiennent leurs promesses dans tout l'espace exploré.

**Observé, laissé tel quel** : sans le « cleared contact » du ravitailleur, le panier se verrouille quand même, comme un vrai
panier. L'autorisation est un appel du ravitailleur, pas une propriété du coupleur. VOL-AVIONS ne promet une nouvelle
autorisation qu'après un breakaway, ce que tient AAR-4.

### Deuxième lot (8 déc. 2026, 19:30 UTC, M1 Max, HEAD `615dc289b` + ce lot)

**Les autres genres d'objectifs** (`tests/verify/mission-kinds-explore.test.ts`) : la route basse, la formation tenue, l'éclipse,
la démonstration, la qualification, et les déclencheurs sur une zone (`enter`) et une unité proche (`near`). Chaque genre est
jugé par un modèle du monde écrit depuis sa déclaration dans `game/mission.ts`, pas depuis le code :

- KIND-1 : la route est faite à ses deux portes franchies dans l'ordre, basses ; « 1/2 » est dit à la première ;
- KIND-2 : la formation est faite après 10 s tenues sans rupture ;
- KIND-3 : l'éclipse est faite après 10 s de totalité en tout ;
- KIND-4 : un passage de démonstration compte en sortant de la zone, bas, plus d'une seconde dedans, les ailiers en place tout
  du long ;
- KIND-5 : la qualification est faite ou échouée, et la mission avec elle ;
- KIND-6 : chaque déclencheur parle une fois, à sa première occasion.

**Profondeur 7 : 32 926 états, 156 534 transitions, 0,9 s, 0 contre-exemple** ; témoins positifs et A/A.

**Leçon d'abstraction.** La clé de l'explorateur ne retenait d'abord que le modèle du test. Deux chemins au même modèle, mais à
un état différent du moteur (le « depuis » d'un passage de démonstration), ne faisaient qu'un : le banc l'a montré, un
`delete R.since[k]` retiré survivait. La clé contient désormais la mémoire du moteur (`apart`, `since`, `fired`).

**La flotte aérienne** (`tests/verify/fleet-explore.test.ts`). Le monde : le F-35B du joueur, deux ailiers du réglage (2, 3) et
deux appareils de la flotte (Cinq, un F-35 ; Six, un A320), les dégâts actifs.

Ses actions sont celles de la roue, de `__bh.camera` et de TARS :

- les ordres (formation, attente, orbite, suivre, route, rentrer) ;
- retirer, abattre, ajouter un membre ;
- prendre un membre (`possess`), y compris TEXACO et depuis l'éjection ;
- toucher l'avion du joueur ou un membre ;
- les automatismes du joueur (ILS, orbite, ravitaillement, AP) ;
- quelques états construits : un membre posé, le joueur au sol, pas de page, une page qui refuse, le Ranger garé.

Invariants :

- FLEET-1 : le carnet (rôle ⇔ ordre, TEXACO à part ; pas d'hippodrome pour un ailier ; l'IA vole avec les dégâts de son
  appareil) ;
- FLEET-2 : un ordre refusé ne change rien ; un ordre accepté est celui du membre (son mode, sa progression, l'altitude tenue)
  et repart à neuf (ni course ni mémoire de formation reprise) ; un retrait ôte le membre, et un ailier du réglage décompte ce
  réglage ;
- FLEET-3 : une prise garde autant d'appareils, met le pilote dans le type pris et laisse l'appareil quitté à sa place, avec
  ses dégâts et son indicatif. Rien ne suit le pilote : aucun automatisme, aucun maintien. La route du membre devient la sienne,
  guidage construit ; TEXACO pris, le commandant est attendu ; depuis l'éjection, aucun appareil n'est laissé ;
- FLEET-4 : un membre perdu, un appareil non aérien, pas de page : refusé ;
- FLEET-5 : la flotte montrée.

Un test de vivacité exige 18 chemins acceptés ou refusés comme il le faut.

**Profondeur 2 : 249 états, 600 transitions, 35 s, 0 contre-exemple.** Témoin positif : la prise sans effacement, comme avant
le correctif, est vue. Témoin négatif : un A/A.

**Ce qu'il a fait corriger dans le jeu.** Prendre un ailier **du même type** (F-35 → F-35) emportait les automatismes de
l'appareil quitté : un ILS, une orbite, le rendez-vous du ravitaillement ou l'AP continuaient sur l'appareil pris. La page ne
change de véhicule (`switchVessel`, qui efface tout) que si le type change. `possess` efface maintenant lui-même
(`clearAircraftModes`), comme FLT-4 le veut pour tout changement d'appareil. VOL-AVIONS, BH-API et le cours (leçon 12) sont
corrigés : le cours disait déjà que les tenues ne suivaient pas.

**Bancs** :

- `fleet` : 25,0 % → 70,9 % → 83,3 % → **90,7 % (49/54)**, deux équivalents écartés avec leur raison ;
- `missions` étendu à tous les genres : **99,4 % (155/156)**. Les inégalités sur la hauteur au-dessus du sol et la part du
  Soleil cachée sont écartées comme mesures continues.

Survivants assumés de `fleet` :

- `!left && !ejected` : l'avion du joueur sans pose terrestre, hors de ce monde ;
- `damageA320()` : un A320 endommagé pris voit ses pannes appliquées par le pas des dégâts dans les deux secondes (sondé), la
  ligne les applique une image plus tôt ;
- `W.lastP` ×2 : la prise d'un membre lointain ne doit pas passer pour un placement. Mon substitut de page ne déplace pas le
  pilote, donc rien ne le juge ici ;
- `w.td = null` : le point de toucher d'un atterrissage précédent, qu'aucun chemin court n'atteint.

**Observé, laissé** : en vaisseau, la ligne « Vous » de `fleetMembers()` dit « f35 » (son type ne connaît que F-35 et A320).

### Troisième lot : la loi de formation (8 déc. 2026, 19:55 UTC)

`tests/verify/formation-explore.test.ts` fait voler le vrai `formationStep` en boucle fermée, sur le modèle d'avion de
`tests/formation.test.ts`. Le banc de vols couvre toutes les places de toutes les formations, à chaque espacement (8 × 3 × 3),
ralliées de huit directions, de près et de loin, d'en dessus et d'en dessous, derrière un leader droit ou qui vire de 180° à
25°. S'y ajoutent les traversées (à 30 m, du mauvais côté de sa place), les dérives vers lui (à 11,5 m, 0,5°) et les cas
extrêmes (vitesse quasi nulle, leader qui monte ou descend à 40 m/s).

Invariants :

- FORM-1 : les ordres restent dans les bornes de l'avion (inclinaison, pente, vitesse demandée à une seconde de moteur, aérofrein,
  intégrateurs), tous finis ;
- FORM-2 : les boîtes des deux F-35 (envergure, longueur, hauteur) ne se coupent jamais, et une traversée reste hors de la zone
  des ailes que la loi se donne ;
- FORM-3 : la place est atteinte (à 0,5 m pour une place serrée, à 5 m pour une place tactique), une place serrée tenue dans le
  virage, toute place reprise après.

**2 418 vols, 8,7 s, 0 violation hors ligne de base.** Témoin positif : sans zone d'exclusion, les boîtes se coupent ; une
inclinaison non bornée est vue.

**Défaut trouvé, consigné, non corrigé** : à la **place 4 du V et du losange** (juste derrière le leader, quelques mètres
dessous), en ralliant par l'avant ou par-dessus, ou à travers son virage, **les boîtes se coupent, jusqu'à 2,4 m** (11 cas sur
2 418). La zone d'exclusion de la loi ne pousse que sur le côté, et une place dans l'axe n'a pas de côté. Une poussée vers
l'arrière, essayée dans la loi, n'a rien changé : l'automanette (±3 m/s², 0,6 s de retard) arrive trop tard. Elle est retirée.
C'est une loi à reprendre ; ces 11 cas forment une ligne de base datée (`KNOWN_CROSSINGS`), à cliquet : ils peuvent cesser de
se couper, aucun autre ne peut commencer.

**Ce que le banc a appris** :

- FORM-2 n'est juste qu'avec les vraies dimensions de l'avion. Une sphère de 11 m signalait des passages sous le leader qui ne
  le touchaient pas.
- FORM-3 « tenu dans le virage » ne vaut que pour une place serrée. Une place tactique à 1–3 km ne peut pas suivre un virage à
  25° : il lui faudrait 25 à 60 m/s de plus. Elle reprend sa place après.

**Banc `formation`** (avec deux opérateurs nouveaux pour les lois de commande : « borne retirée » et « signe inversé ») :
**72,7 % → 84,8 % → 90,9 % (30/33)**.

Survivants :

- les intégrateurs (`mem`) : ce modèle d'avion n'a pas les biais de l'`AiJet` du jeu, rien ne les rend nécessaires ici ;
- la marge de 20 m de la traversée (deux mutants) : l'ailier reste hors de la zone des ailes même sans elle. C'est une marge de
  conception, pas une garantie vérifiable ici.

**Pas ici** :

- la guerre (cibles, combat) ;
- ~~le ravitaillement vu depuis le contrôleur~~ : exploré le 8 déc. au soir, ci-dessous ;
- les ordres longs (atterrissage complet, interception) au-delà de deux pas.

**Le jet derrière le panier** (`tests/verify/aar-law-explore.test.ts`, 8 déc. 2026 au soir, M1 Max). Le vrai `aarJet`
(modes automatique, assisté, manuel) vole en boucle fermée sur 42 cas : mode × côté du tuyau × 6 000 ou 10 000 m × beau
temps ou vent × geste du pilote. Les gestes : rien ; la manette en automatique ; le manche à fond au contact ; la manette
en arrière pendant le contact ; le manche agité 10 s à l'approche puis lâché.

- **Invariants** :
  - AARL-1, sûr : en vol libre piloté par la loi, la sonde jamais plus de 4 m au-delà du panier (la visée y est bornée à
    2,5 m), le nez jamais à moins de 18 m du centre du ravitailleur ;
  - AARL-2, borné : la pente et la manette demandées restent dans leurs limites ;
  - AARL-3, modes : en automatique, le manche fait passer en manuel et la manette en assisté ; rien d'autre ne change le
    mode ; en manuel, la loi ne demande rien ;
  - AARL-4, vivant : un pilote qui coopère finit plein et autorisé au départ en 420 s.
- **Résultat** : 42 vols, 36 menés au bout (les 6 autres sont les cas du manche à fond, passés en manuel). Pire
  approche du ravitailleur : 30,3 m. Les trois passages ont donné les mêmes chiffres (simulation déterministe : A/A).
- **Témoin positif** : la visée poussée de 8 m à travers le panier à chaque image est vue (AARL-1).
- **Erreurs d'écriture corrigées en chemin (à retenir)** :
  - mon premier pilote poussait encore après un raté (l'autorisation reste donnée), alors que la loi automatique recule et
    attend ;
  - une sonde « au-delà » juste après une rupture ou une déconnexion mesure le panier revenu en arrière du tuyau poussé, pas
    un labourage : 3 s exclues ;
  - un pilote qui agite le manche sans fin ne se connecte jamais, ce qui est réaliste.
- **Défaut consigné, en attente d'une décision de Sam** : la nouvelle approche après une rupture ou une déconnexion par
  vent.
  - Non autorisée, la visée revient à la position d'attente (5 m) à 3 m/s, mais le jet ferme à environ 3,3 m/s : la
    manette sort encore de la rupture.
  - Il dépasse sa propre visée d'environ 10 m : la sonde passe 4 à 5,4 m au-delà du panier, à 2 m de sa ligne, le long du
    nez. Mesure : `auto/left/6000/windy/none`, entre 270 et 281 s.
  - 4 cas datés au cliquet (`KNOWN_OVERSHOOTS`).
  - Piste : ne laisser fermer le jet qu'à la vitesse de sa visée, et reculer plus vite que 1,4 m/s quand le panier vient.
    Elle n'est pas appliquée : c'est une loi réglée à la main (`AAR_LAW`), qui se revole par l'e2e `aar`.
- **Observation, non jugée** : passé en manuel au manche et le manche lâché, le jet garde les tenues d'altitude, de cap et
  de vitesse que la loi avait posées. Sans pilote, il dérive jusqu'à 12,6 m du centre du ravitailleur. Le manuel est au
  pilote ; reste à décider si ces tenues doivent sauter.

### Quatrième lot : le combat (8 déc. 2026, au soir, M1 Max)

`tests/verify/combat-explore.test.ts` explore un combat sur le vrai contrôleur. Le F-35B survole Edwards dans le scénario
« drones », ancré là où il vole. Les détentes passent par `combatTrigger` comme le font les touches, la roue, TARS et
Crew : tir, verrouillage, arme suivante, leurres, plus la rafale de canon de l'outil « armes ». Elles sont mêlées à
l'éjection, à ⌫, au changement d'appareil et à la fin du combat. Profondeur 3 : 12 états, 100 transitions, 8,5 s.

- **CMB-1:STORES-BOUNDED** : chaque emport reste entre zéro et ce qu'en prévoit le chargement.
- **CMB-2:ONLY-THE-JET-FIGHTS** : hors du F-35 piloté (l'A320 pris, ou le pilote sous sa voile), une détente ne lance, ne
  largue et ne dépense rien, et le canon se tait.
- **CMB-3:END-RESETS** : la fin du combat ne laisse rien derrière elle : ni combat, ni source radar, ni masse d'emport, ni
  autopilote de guerre, ni interception, ni point EOTS, ni dégât, ni vue de combat. WAR-7 y renvoie ; avant, il cherchait
  cinq lignes dans `combat.ts`.
- **Témoins** : le compte des leurres inversé (CMB-1), la règle des armes lâchée (CMB-2), la fin du combat qui laisse sa
  source radar (CMB-3).
- **Ce qu'il a fait corriger** : l'A320 pris en plein combat tirait encore les missiles, les leurres et le canon du F-35 ;
  l'épave abandonnée après éjection tirait encore ses leurres et son canon. Une seule règle, `weaponsRefusal` (méthode du
  contrôleur), décide maintenant pour les détentes, pour le canon de l'étape du combat et pour l'outil « armes » de TARS.
  VOL-AVIONS (leçon 15) et le cours illustré sont mis à jour.
- **Pas couvert** :
  - le monde du combat lui-même (guidage des missiles, dégâts reçus, IA des agresseurs) : ce sont les tests de
    `game/combat` ;
  - les matchs en salon ;
  - les autres scénarios.

### Cinquième lot : les deux défauts consignés de la formation et du panier, corrigés (9 déc. 2026, au soir, M1 Max)

**La loi de formation** (`game/formation.ts formationStep`). Une place dans l'axe du leader (la quatrième du V et du
losange, la file), rejointe depuis l'avant de la place :

- l'ailier glisse d'abord sur le côté où il est, hors de la portée des ailes du leader, et ne revient dans l'axe qu'une fois
  derrière la place ;
- il garde sa hauteur tant qu'il est devant la place, et ne rejoint le niveau de la place qu'en passant derrière elle.

La règle de hauteur est une option de `FormGains`, `keepHeight`, active par défaut. Le ravitaillement, qui vole
`formationStep` jusqu'au panier, la coupe. Le `check:explore` complet l'a montré : avec la hauteur gardée, le jet automatique,
côté droit et par vent, restait sous le tuyau sans jamais le toucher (AARL-4, deux cas). Un test du banc vérifie les deux
comportements.

Avant, il reculait dans l'axe même. **Croisements : 11 → 3**, les trois de la place 4 serrée du losange dépassée par
l'arrière (0,2 à 2,1 m), toujours au cliquet (`KNOWN_CROSSINGS`).

Le banc de vols est enrichi, et c'est lui qui a fait voir et tenir la règle de hauteur :

- **des départs « empilés »**, à 40 m au-dessus et au-dessous du leader, pour les places dans l'axe : la file, rejointe
  depuis le dessus, passait par sa dérive (0,6 à 1,5 m) avant la règle de hauteur ;
- **FORM-4:SIDE** : près du leader et franchement devant la place, l'ailier ne traverse pas sa trajectoire ;
- **un biais de l'ailier** (-0,15 m/s² de poussée, un avion un peu plus lourd, comme l'`AiJet` du jeu) ;
- **FORM-3** tenu à 0,25 m pour les places serrées (au lieu de 0,5 m ; la mesure reste dessous).

**2 448 vols, 0 violation hors ligne de base.** Banc `formation` : **91,9 % (34/37)**. Les essais intermédiaires
(86,1 %, 81,0 %, 86,5 %) ont fait retirer les seuils non vérifiables de la première règle de hauteur, et resserrer FORM-3.
Survivants :

- les deux marges de la traversée (inchangées) ;
- l'intégrateur vertical : le banc n'a pas de biais vertical. Un biais de pente faisait toucher la place 4 serrée du
  losange.

**Le jet derrière le panier** (`controller/aar.ts aarJet`) :

- en automatique, la visée ralentit avant de s'arrêter au pré-contact, au plus √(2 × 0,4 × reste) + 0,3 m/s : le jet, qui
  ne freine qu'à la manette, s'arrête avec elle ;
- en assisté, la visée libre va au plus 1,5 m devant la pointe (2,5 m avant). Ce changement a corrigé un cas que la seule
  première correction faisait apparaître, `auto/right/fair/pull-back` à 4,4 m.

**Dépassements : 4 → 1** (`auto/left/6000/windy/pull-back`, 4,3 m, au cliquet `KNOWN_OVERSHOOTS`). 42 vols, 36 menés au
bout. L'e2e `aar` : **3/3** (headless, M1 Max ; contact 139 s avant la fin, 5 947 kg à bord, aucun avis de résolution).

VOL-AVIONS (leçons 9 et 12, et sa référence de l'AAR) et le compte rendu des examens sont à jour.

## 5 duodecies. V9 : la parité des réglages et des actions (8 déc. 2026, M1 Max)

**Les réglages** (`tests/verify/settings-parity.test.ts`). L'UI règle par les contrôles du schéma (`ui/schema.ts`), TARS par
`set_settings`, c'est-à-dire `ai/settings-tools.ts checkSetting` puis le `setSettings` du Labo. Le test juge les 405 réglages
par le vrai vérificateur, à leurs bornes :

- PAR-1 : ce que l'UI peut régler, TARS le peut (min, max, milieu ; chaque option, par valeur et par libellé ; les deux
  bascules ; une couleur ; la valeur par défaut) ;
- PAR-2 : ce que l'UI ne peut pas, TARS non plus (juste hors bornes, option absente, non-couleur, non-bascule) ;
- PAR-3 : un réglage hors du schéma est borné comme son panneau le borne, ou refusé et renvoyé à son panneau ;
- PAR-4 : TARS trouve chaque réglage du schéma par sa clé.

**Ce qu'il a fait corriger.** Les 15 réglages hors du schéma, ceux d'un panneau dédié, étaient acceptés par TARS pour toute
valeur du bon type : un voyage à 5 fois la vitesse de la lumière (`voyageBeta = 5`), une météo « banana ». Les bornes du voyage
sont désormais dans un seul module, `src/settings/bounds.ts`, que lisent le panneau caméra et TARS. Les autres réglages sont
refusés et renvoyés à leur panneau (`OWN_SURFACE`). Les interrupteurs de groupe (`disk`, `jet`, `hotFlow`) restent de simples
booléens. Témoin positif : le vérificateur d'avant est pris par PAR-3, et un vérificateur qui laisse passer un nombre hors bornes
est pris par PAR-2. Témoin négatif : un A/A. `__bh.settings` reste l'état brut, la poignée de l'automatisation, que le test ne
juge pas.

**Les surfaces** (`tests/verify/surfaces-parity.test.ts`). Les 40 surfaces mesurées dans la vraie page
(`ui-explore.json`) sont confrontées aux voies de TARS, lues dans ses outils :

- SURF-1 : chaque surface a sa voie (un panneau d'`interface.open`, `telescope` ou `replay` de l'outil caméra, ou le réglage
  qui la montre, comme `visualAssist`), ou elle est déclarée hors de portée avec sa raison. Seul le Labo l'est : TARS en règle
  chaque clé sans l'ouvrir ;
- SURF-2 : chaque voie existe dans les outils ;
- SURF-3 : chaque panneau que TARS ouvre est une surface mesurée, ou déclaré pour ce qu'il est (`planner`, `title`).

Témoins : une surface sans voie, et une voie vers un panneau absent, sont vues.

**Les touches : égales par construction.** Le catalogue `press_key` de TARS et les liaisons du clavier sont tous deux `KEYMAP`.
Le clavier, les manettes et le `key` de TARS exécutent une même table, `main.ts keyActions: Record<KeyAction, …>`, dont le
vérificateur de types garantit qu'elle couvre toutes les actions. Un test n'y apprendrait rien. Les gardes ACT-3/ACT-4 de
`check:proofs` restent ce qu'elles sont : des gardes textuelles (V10 les listera).

**La parité par appel réel dans la page (9 déc. 2026, au soir, M1 Max, headless).** L'e2e `settings-parity` (`contract`)
ouvre les Paramètres du joueur et prend chaque ligne de chacun de ses 9 onglets :

1. la ligne est changée par la vraie touche → (CDP, ligne focalisée) ;
2. la valeur obtenue est renvoyée à l'outil de TARS, `set_settings`, la fonction même qu'appelle l'agent
   (`__bh.tars.tools()`) ;
3. TARS rend la valeur d'avant ;
4. `__bh.settings` et la ligne ouverte (son `aria-valuetext`, ce que voient un joueur et un lecteur d'écran) sont lus à
   chaque pas.

Ce qui est jugé :

- **PV-1** : ce que la ligne règle, TARS l'accepte tel quel ;
- **PV-2** : ce que TARS règle est l'état ;
- **PV-3** : le panneau ouvert montre ce que TARS a réglé.

**198 lignes, 166 sondées** (les autres sont désactivées dans cet état), 163 bougées par la touche. **PV-1 et PV-2 : 0
écart.**

**Ce qu'il a fait corriger** : PV-3 échouait sur **155 lignes**. Le panneau ne redessinait une ligne que lorsqu'il la
changeait lui-même. Un réglage changé sous le panneau ouvert (par TARS, le Labo, `__bh` ou un préréglage) y gardait son
ancienne valeur. Désormais, chaque ligne affichée compare à chaque image la valeur qu'elle a dessinée à l'état, et se
redessine seulement si elle a changé (`ui/settings/player.ts`). Après correction : **0 écart, 0 erreur JS**. Le run d'avant
la correction sert de témoin positif : le défaut était réel et la sonde l'a vu.

**Pas ici** :

- ~~la parité par appel réel dans la page~~ : faite ci-dessus, pour les Paramètres du joueur. Le Labo (réglages experts)
  n'a pas de lignes à touche : TARS en règle chaque clé (PAR-1..4), et sa vue est un panneau de contrôle à part ;
- les actions métier hors réglages (vol, missions) : leur cohérence est celle des explorateurs V1–V7 ;
- les outils TARS qui ne règlent ni n'ouvrent rien (lecture, attente).

## 5 terdecies. V10, lot 1 : le graphe de simulation renvoie aux explorateurs ; les 16 suites classées (8 déc. 2026, M1 Max)

**Ce qui était faux.** Les 19 machines de `src/sim/graph/current.ts` déclaraient elles-mêmes `clearedOnRelease`,
`resetOnVesselSwitch` et `craftGuarded`, toutes à `true`. SYS-2 et SYS-3 lisaient ces drapeaux : ils ne pouvaient échouer
que si quelqu'un écrivait `false`. Le « 0 violation » comptait des drapeaux, pas des preuves. Le BFS écrit à la main
(`model-check.ts`, S-P1…S-P6) fixait lui-même `autoActive = false` au relâchement et au changement d'appareil. Quant à S-P4,
aucune transition ne pouvait le faire échouer.

**Ce qui le remplace.**

- Chaque obligation (`release`, `vesselSwitch`, `guard`) nomme sa preuve : l'explorateur qui fait tourner le vrai contrôleur
  et l'invariant qu'il vérifie (`{ test, invariant, definedIn? }`). À défaut, elle porte un `{ unproved: "ce qui manque" }`
  explicite.
- `grounding.ts` vérifie que la preuve existe : le fichier de l'explorateur, l'invariant écrit là où il est défini, et
  l'import de ce fichier par l'explorateur.
- SYS-2 et SYS-3 comptent toute obligation non prouvée comme une violation.
- Les F-35 (modes, STOVL, porte-avions, ILS et piste) renvoient à FLT-2, FLT-4 et FLT-3. L'A320 (FMGC, décollage assisté)
  renvoie à FLT-2, FLT-4 et FLT-3, étendu ci-dessous. Les autopilotes, tenues et récupérations spatiaux renvoient à VSL-1 et
  VSL-2. Le combat (pilote automatique de guerre, ravitaillement) renvoie à FLT-2.

**Le cliquet passe de 0 à 8 obligations non prouvées, nommées :**

- Backspace sur la caméra libre, le spectateur et le voyage ;
- Backspace sur le directeur d'aéroport et les caméras ISS ;
- le garde de l'A320 au sol (repoussage, services, MCDU : reste de V6) ;
- trois gardes spatiaux (tenue, autopilote, récupération ⇧X et RCS sur un avion piloté). Leurs entrées sont dans `main.ts`,
  que les tests n'importent pas ;
- l'amarrage et l'anneau ;
- le combat avec un vaisseau spatial piloté.

Le CLI dit désormais « no rule (nothing checked) » pour SYS-4…SYS-11, qui n'ont aucune règle (ils affichaient PASS), et
« declared flag » pour SYS-12.

**Un défaut trouvé en chemin.** FLT-3 lit maintenant, sur le F-35, ce qui appartient à l'A320 : décollage assisté, roulage,
AP et A/THR du FMGC. Dès le premier passage, l'explorateur trouve `[air-A320] ap → switch:f35`.
`clearAircraftModes` ne touchait pas au FMGC : AP1 et NAV armé restaient engagés, et **l'A320 repris après un tour en F-35
revolait sur eux**. FLT-4 ne pouvait pas le voir : `holdsOn` ne lit le FMGC que sur l'A320, et l'aller-retour demande une
profondeur de 3. La sonde a montré `ap → switch:f35 → switch:a320 : a320:ap`, encore engagé 3 s plus tard.

- Correctif : `Fmgc.letGo()` lâche en silence les AP, l'A/THR, NAV, LOC et APPR armés, sans annonce à la reprise.
  `clearAircraftModes` l'appelle.
- Témoin positif : `letGo` neutralisé, l'explorateur voit `FLT-3:CRAFT-GUARD switch:f35`.

**Le BFS écrit à la main** perd S-P1, S-P2 et S-P6 (prouvés par FLT-2/VSL-1, FLT-4/VSL-2/FLEET-3 et FLT-5) ainsi que S-P4
(jamais vérifié). Restent S-P3 et S-P5, étiquetés « modèle, pas le code », avec leurs témoins : une fuite ISS et une pause
de salon injectées sont vues.

**Les 16 suites de `check:proofs`**, chacune avec sa `nature` affichée :

| Nature | Suites |
|---|---|
| inventaire (le vrai code lu et compté) | complétude AST ; réglages et actions (+ ancrage textuel) |
| graphe déclaré, ancrage textuel, tenu aux mesures | UI courante |
| modèle écrit à la main (BFS) | UI cible |
| graphe déclaré, ancrage textuel, renvois aux explorateurs, modèle | simulation |
| graphe déclaré, ancrage textuel, modèle | guerre, activités, réseau, caméra (+ inventaire des montures), les 6 piliers |

Aucune ne fait tourner le jeu ; le message final le dit et renvoie à `check:explore`. Les gardes ACT-3 et ACT-4 et les
« contrats automatiques » de la complétude AST sont des gardes textuelles.

**Vérifié.**

- `tests/sim-graph.test.ts` passe à 7/7 : grounding, intégrité, cliquet, témoin positif (une preuve retirée, un invariant
  inexistant, un explorateur absent, un explorateur qui n'importe pas les invariants) et A/A.
- `flight-explore`, `fleet-explore` et `vessel-explore` : 17/17, en 3 min 41 s.
- Les 10 tests de l'A320 et `visual-assist` : 33/33.
- `check:proofs`, `tsc` : verts.
- **Non relancé** : le banc de mutation `guidance`. Sa nuit suivante comptera `letGo`.

**Lots suivants de V10.**

- Retirer les BFS de guerre et d'activités, que remplacent `formation-explore`, `aar-explore`, `mission-explore` et le
  pilote automatique de guerre de `flight-explore`. Même traitement pour les drapeaux des piliers.
- Les 59 transitions déclaratives du graphe UI (V5d).
- ~~Extraire de `main.ts` les entrées spatiales (`pilotAuto`, `pilotHold`) pour prouver leurs gardes~~ : fait au lot 2,
  ci-dessous.

**Lot 2 (8 déc. 2026) : les gardes spatiaux prouvés.**

- **Avant.** Les tenues et autopilotes d'un vaisseau n'avaient pas de garde commun. Le clavier les refusait sur un avion
  (`jetOnly` de `main.ts`), et TARS levait une erreur. Mais le « engager » du hub et les puces du HUD appelaient
  `pilotAuto` et `pilotHold` sans demander l'appareil.
- **Correctif.** Ces deux fonctions deviennent des commandes du contrôleur (`src/controller/pilotcmd.ts`, `pilotHoldCmd`,
  `pilotAutoCmd`) avec un seul garde. `main.ts` ne fait plus qu'afficher. Engager une fonction de vaisseau sur un avion est
  refusé et dit ; lâcher reste toujours permis. L'atterrissage et le décollage d'un avion restent les siens (pont, ILS,
  piste).
- **FLT-7:NO-SPACECRAFT-ON-AIRCRAFT.** Un avion ne porte ni autopilote orbital, ni tenue d'attitude, ni RCS en
  translation, ni récupération spatiale. Il est lu après chaque pas de l'explorateur, qui reçoit trois actions :
  `space:hold`, `space:auto` et `space:rcs` (la récupération ⇧X y était déjà).
- **Témoin positif.** Les commandes remplacées par l'ancien chemin sans garde, FLT-7 voit `space:hold` et `space:auto`.
- **Graphe de simulation.** Les gardes de `sc-pilot-holds`, `sc-pilot-autos` et `sc-recover-rcs` renvoient à FLT-7. Le
  cliquet passe de **8 à 5** obligations non prouvées.
- **Vérifié.** `flight-explore` : 11/11, en 2 min 52 s. `fleet-explore` et `vessel-explore` : 7/7. `sim-graph` : 7/7.
  `check:proofs` et `tsc` : verts.
- **Non vérifié.** Aucun e2e ne clique les puces du HUD sur un avion. FLT-7 n'est pas ajouté au moniteur en jeu
  (`src/verify/runtime.ts`) : sans e2e de parcours pour l'éprouver, un faux positif casserait les 12 `verifyClean`.

**Lot 3 (8 déc. 2026) : les BFS écrits à la main de la guerre et des manœuvres retirés.**

- **Règle commune.** `src/verify/proof-ref.ts` porte `ProofRef` et `proofRefIssues` : le fichier de l'explorateur, l'id
  écrit, l'import. Le graphe de simulation, la guerre et les manœuvres lisent cette même règle.
- **Guerre.** `runWarModelCheck` (W-P1…W-P4) est retiré : son modèle fixait lui-même l'état relâché, si bien que W-P4 ne
  pouvait pas échouer. `WAR-6:PROVED-BY-EXPLORERS` renvoie à FLT-1, FLT-5, FLT-3 et FLT-2 (`flight-explore`) et à
  FLEET-3:TAKEN (`fleet-explore`). WAR-2/3/4/5/7 sont désormais présentés pour ce qu'ils sont : des gardes textuelles.
- **Manœuvres.** Le BFS de MAN-5 (aucun chevauchement, aucune manœuvre du F-35 sur l'A320) devient
  `MAN-5:PROVED-BY-EXPLORERS`, qui renvoie à FLT-1 et FLT-3.
- **Témoins.** Un renvoi vers un invariant qu'aucun explorateur ne vérifie (`FLT-99:NOWHERE`) est vu, dans la guerre comme
  dans les manœuvres. Le passage normal (A/A) est vert.
- **Gardés comme modèles, faute d'explorateur équivalent** :
  - les activités (A-P1…A-P4 : l'exclusion entre activités vit dans `main.ts`) ;
  - l'EVA ;
  - les cartes et les roues ;
  - l'avionique du F-35 et de l'A320 ;
  - le réseau, qui relève de V8.
- **Mis à jour** : le tableau de bord (`scripts/dashboard/proofs.ts` : cartes simulation, guerre et manœuvres, dont la
  liste S-P devenue fausse), la cartographie de la guerre, les natures dans `check:proofs`.
- **Vérifié** : `war-graph`, `system-pillars`, `sim-graph` (23/23), `check:proofs`, `tsc` et Biome.

**Lot 4 (9 déc. 2026) : les activités explorées sur le vrai contrôleur, une seule autorité.**

- **Explorateur.** `tests/verify/activities-explore.test.ts` lance les activités par les fonctions de départ du contrôleur
  (celles qu'appellent les menus, la roue, TARS et le salon), dans tous les ordres, sur le F-35B en vol :
  - une mission aérienne, un combat, une leçon (canon, démonstration), un défi, une qualification, une figure ;
  - mêlées à « Quitter l'activité » (Pause), ⌫, l'éjection et le passage à l'A320.
  - **Invariants.**
    - **ACT-1:ONE-ACTIVITY** : une activité à la fois. Les compositions voulues sont déclarées dans le test, à part du code :
      le monde de combat fait pour une autre activité (`def.mission`), la figure d'une leçon de voltige, la qualification
      qu'une mission commence.
    - **ACT-2:LEAVE-ALL** : « Quitter l'activité » n'en laisse aucune.
    - FLT-1…7.
- **Premier passage, avant correction.** 26 paires d'activités tournaient ensemble sur le vrai contrôleur : mission et
  leçon, défi et qualification, combat et figure… Chaque menu de `main.ts` n'arrêtait que les activités auxquelles il
  pensait. Et **⌫ pendant une démonstration de leçon** laissait la postcombustion (FLT-2) : TARS vole une leçon par sa
  propre loi (`courseJet`), hors de la table des automatismes. ⌫ coupait les maintiens, et la leçon les remettait à l'image
  suivante.
- **Correctifs** (D1 : le dernier ordre gagne).
  - `src/controller/activity.ts` est la seule autorité : la table des neuf activités (air et espace). `takeActivity` est
    appelé par chaque départ, une fois ses refus passés. `leaveActivities` remplace la liste écrite à la main dans le
    `leaveActivity` de `main.ts`.
  - Une partie commencée par son tout n'arrête rien : la figure d'une leçon, ou la qualification d'une mission
    (`qualStart(…, { ofMission })`).
  - `lessonFlying` (`controller/course.ts`) dit si TARS vole l'étape. ⌫ (`releaseAircraft`) arrête alors la leçon, avec son
    combat et sa figure. `clearAircraftModes` fait de même à l'éjection et au changement d'appareil. Une leçon ne commence
    pas une fois éjecté (« Éjecté : pas de leçon »). `holdsOn` compte `lesson:tars`, ce que lisent FLT-2, FLT-4 et FLT-5.
- **Graphe des activités.**
  - Le BFS écrit à la main (A-P1…A-P4) est retiré.
  - ACTV-2 renvoie à ACT-1, ACTV-3 à FLT-2 (défini dans `src/verify/flight-invariants.ts`). ACTV-5, renommé
    `LEAVE-ALL-ON-THE-REAL-CODE`, renvoie à ACT-2.
  - Les lanceurs de `main.ts` passent en ACTV-4 (atteignabilité), ce qu'ils vérifiaient. ACTV-6 exige que l'entrée de la
    Pause appelle `leaveActivities(camera)`.
  - Témoin du graphe : un renvoi à `ACT-99:NOWHERE`, ou à un explorateur absent, est vu.
- **Témoins sur le vrai code** (règle 3), chacun vu :
  - la ligne du défi rendue aveugle dans la table : ACT-1, sur 5 départs ;
  - `aeroStop` neutralisé : ACT-2 ;
  - `courseOff` neutralisé : FLT-2.
  - Le passage nominal fait le témoin négatif : 26 états, 90 transitions, 0 cause, en 4 s.
- **Vérifié.**
  - L'explorateur des activités : 6/6.
  - 24 fichiers de tests unitaires (leçons, voltige, défis, qualifications, missions, combat, espace, TARS, guerre,
    équipage, graphe) : 158/158.
  - `activities-graph --check` : 0 violation. `tsc` : vert.
  - **Banc de mutation `activities`** : 9/10 au premier passage. Le survivant, la composition « qualification d'une
    mission » relue depuis l'état, ne changeait rien au jeu : toute autre activité arrête d'abord la mission. Elle est
    retirée, avec `activitiesOn` qui n'avait pas d'appelant. Résultat : **8/8 = 100 %**
    (`docs/progress/verification/mutation-activities.json`).
- **Non vérifié.**
  - Aucun e2e ne lance deux activités à la suite dans la vraie page, ni ⌫ pendant une démonstration de l'école.
  - Les activités spatiales sont dans la table, mais l'explorateur ne les lance pas : il lui faudrait un monde de vaisseau.
- **Problème ouvert, antérieur à ce lot : `bun run check:explore` n'est pas stable en série.** Les 20 fichiers enchaînés
  dans un même processus (M1 Max) échouent sur 3 tests : la ligne de base GRD-1/GRD-5 de `a320-ground-explore`, la grille
  `aar-law-explore` (`assisted/left/6000/windy/pull-back` dépasse le panier de 4 m) et le cliquet de couverture de
  `flight-explore` (511 arêtes au lieu de 517).
  - Les mêmes 3 échecs apparaissent sur HEAD sans ce lot (`034a2db40`, copie de travail à part). Chacun passe seul et par
    paires.
  - Le préfixe exact (8 fichiers, puis le sol) échoue une fois sur quatre. Retirer n'importe lequel des 8 fichiers le fait
    passer. Ce n'est donc pas une fuite d'un fichier précis : le résultat dépend du temps réel, c'est-à-dire de la charge.
  - Hypothèse pour le sol, **non démontrée**. Le test neutralise `onJetStart`, si bien que le F-35 naît à la pose de l'A320
    en plein repoussage (≈ 0,85 m/s) et doit s'arrêter en 2 s. L'arrêt dépend du sol chargé, et le relief arrive de façon
    asynchrone. Le trafic tient aussi un budget de temps réel par image (`traffic.ts`).
  - La CI (fichiers en parallèle) ne le voit pas. À traiter au prochain lot : rendre ces trois tests indépendants de
    l'horloge murale (relief attendu explicitement, trafic sur l'horloge de la simulation), puis vérifier par trois passages
    de la série complète.
  - Sous une forte charge CPU (10 processus `yes`), le test au sol passe trois fois sur trois, vitesse nulle. Les explorateurs
    n'émettent qu'une requête (l'index des pistes). La charge et le réseau sont donc écartés, la cause reste ouverte.

**Lot 5 (9 déc. 2026, M1 Max) : le menu du haut mesuré dans la vraie page.** Décision de Sam du jour : ce travail sert à
réorganiser les menus, le menu du haut d'abord, avec des règles parfaites pour l'affichage, les fenêtres et les HUD. D'abord
une cartographie complète et prouvée, ensuite les questions.

- **E2E `topbar-map`** (`contract`, environ 12 min ici).
  - Trois appareils (Ranger, F-35, A320), chacun dans les 4 modes, à 1440 et à 1024 px : 24 inventaires.
  - L'inventaire relève chaque élément montré, dans la barre ou dans ⋯.
  - Chaque entrée reçoit un vrai clic (CDP, en passant par ⋯ s'il le faut), soit 266 clics. Pour chacun : les surfaces
    `__bh.ui`, les fenêtres du WindowManager et les drapeaux du corps ouverts, la couche, la fermeture par Escape, le
    bouton encore atteignable, la fermeture par un second clic, et ce qui reste ouvert.
  - Les entrées qui tournent en boucle (la densité du HUD, l'enregistrement) sont ramenées à leur état de départ.
  - Résultat : 4/4. Rapport condensé par `scripts/topbar-map.ts` dans `docs/progress/verification/topbar-map.json`
    (44 entrées).
- **Rendu adressable.** Chaque élément de la barre porte un identifiant stable : `data-testid` pour les puces `tb-chip-*`,
  `tb-plan`, `tb-density` et `tb-craft-btn` (`flighthud.ts`). Sans eux, l'inventaire sautait les puces du vaisseau.
- **Le graphe déclaré corrigé** (`src/ui/graph/current.ts`).
  - Les 13 pièces du groupe vaisseau ignorées jusque-là sont déclarées, ainsi que les trois éléments de l'heure
    (`time-open` en vaisseau, `time-clock` ailleurs, `time-record`). La surface de Capture est déclarée ; le SIG et les
    événements du ciel reçoivent leur condition (`opensWhen`). Schéma : `crafts`, `opensWhen`, `group`, `readOnly`.
  - L'ancrage dans le code lit aussi `flighthud.ts` et `transport.ts`, gabarits compris.
  - **`tests/topbar-measured.test.ts`** tient le graphe à la mesure : entrées, modes, appareils, surface ouverte, place dans
    ⋯. Témoin négatif : 0 écart. Témoins positifs : un mode, un appareil, une surface, la place dans ⋯ ou une entrée
    manquante faussés sont chacun vus.
- **INV-13 (budget de 14 actions par mode)** : maintenant que le graphe dit vrai, il dépasse en mode vaisseau (26 déclarées,
  21 montrées à 1440 px) et en caméra libre (15). Ce sont deux constats inscrits au cliquet (`tests/ui-graph.test.ts`) et
  laissés à la réorganisation, pas masqués.
- **Constats pour les questions de réorganisation** (mesurés, non corrigés) :
  1. **Capture** démarre un rendu hors ligne. Une fois sa fenêtre fermée par Escape, la page reste figée : caméra coupée,
     modes refusés, et seule la réouverture de la fenêtre permet d'en sortir.
  2. **Le menu ⋯ est sous les fenêtres** : sa couche, 45, est à l'intérieur de la bande des fenêtres (40 à 49). L'entrée du
     ciel de ⋯ se retrouve sous la fenêtre du ciel.
  3. **Le groupe vaisseau est le même sur un avion** : les horloges relativistes (τ du vaisseau, t lointain, τ/t,
     « Terre + »), la stabilisation et le type de HUD (Atmosphère, Espace, Approche) s'affichent sur le F-35 et l'A320. Le
     choix de l'appareil manque sur l'A320. La tenue et l'autopilote n'apparaissent que sur le Ranger.
  4. **L'heure n'est pas le même élément** selon le mode : `time-open` dans la barre de transport en vaisseau, `time-clock`
     ailleurs.
  5. **Un bouton affiché qui refuse** : le SIG en caméra libre avec un avion sur Terre (une bulle dit pourquoi), les
     événements du ciel sans événement.
  6. **Une modale recouvre la barre** : avec l'heure, l'atlas, le lieu, la météo, les éclipses, les scènes, l'aide ou les
     réglages ouverts, leur bouton n'est plus atteignable (couche 50, barre à 30). Les fenêtres à 48 (TARS, caméra, outils,
     ciel, musique) le laissent atteignable, et un second clic les referme.
  7. **Escape** ne ferme pas les détails du HUD ni la console OBC.
  8. **Une fenêtre plus étroite montre plus d'entrées** : à 1024 px la barre passe sur deux rangées (31 éléments en mode
     vaisseau), à 1440 px elle en range davantage dans ⋯.
  9. **Le budget** : 26 actions déclarées en mode vaisseau, pour 14 prévues.
- **Reste pour une carte complète** : les états qui changent la barre au-delà de l'appareil et du mode. Ceux qui la cachent
  (titre, rejeu, banc d'essai, interface masquée, photo sans barre), ceux qui la grisent (la pause), ceux qui la réorganisent
  (mobile, portrait), le salon et la vue aéroport. Ensuite, la carte croisée avec les touches et TARS (V9). Fait en partie
  au lot 6, ci-dessous.

**Lot 6 (9 déc. 2026, M1 Max) : la barre dans les autres états du jeu.**

- **E2E `topbar-states`** (`contract`, environ 2 min, 2/2). Douze états, depuis le Ranger en mode vaisseau : jeu, pause,
  réglages, titre (quitté par son « Continuer »), barre cachée par son bouton, interface cachée (H), télescope, rejeu (après
  quelques secondes de bande), téléphone debout et couché (émulation tactile), vue aéroport (LFPB), et l'état laissé
  après elle. Dans chacun, il relève : barre et poignée dessinées, grisée, entrées montrées, dans ⋯, atteignables. Chaque
  état est quitté jusqu'au jeu (`assertInGame`). Mesure condensée dans `docs/progress/verification/topbar-states.json`.
- **Le graphe déclare ces états** : `CURRENT_UI_GRAPH.topbarStates` (schéma `TopbarStateSpec`). Le test
  `tests/topbar-measured.test.ts` les tient à la mesure : 14/14 avec le menu du haut. Un état faux sur la barre, le grisé,
  la poignée, l'atteignable ou le refus est vu, de même qu'un état manquant.
- **Constats ajoutés pour les questions** :
  10. **Masquer l'interface est impossible tant qu'un appareil vole, même en caméra libre.** H y est une touche de vol
      (`keymap.ts` coupe la couche « scène »), et l'action `btn-hide` n'a aucun élément dans la page : c'est une action
      morte.
  11. **La pause grise la barre, les réglages non**, alors que l'une et l'autre la recouvrent : aucune entrée n'est
      atteignable dans les deux cas.
  12. **Dans la vue aéroport, la barre est cachée sous les bandes « cinéma »** (couche 39 au-dessus de ses 30, sans
      capter le pointeur). Elle est invisible à l'écran (capture `airport.png`) mais ses 20 entrées restent cliquables à
      l'aveugle. Le drapeau `jet-hud` reste posé après la sortie de cette vue.
  13. **Un téléphone montre plus d'entrées qu'un écran de bureau** : 29 debout et 30 couché, contre 21 à 1440 px. La
      barre passe sur plusieurs rangées au lieu de ranger dans ⋯.
  14. **Le télescope laisse toute la barre active** (21 entrées atteignables), alors que la vue aéroport la cache et que le
      rejeu la retire.
- **Non mesuré** : la barre dans un salon (réseau), sur l'écran d'entrée et pendant le banc d'essai.

**Lot 7 (9 déc. 2026) : l'EVA explorée sur le vrai contrôleur, une seule autorité pour sortir et monter.**

Le pilier EVA (EVA-2 à EVA-5) cherchait des lignes dans `main.ts` et parcourait un BFS de six états écrits à la main. Or
seule l'action du menu (et de TARS, de `__bh`) coupait la visée EOTS du regard et du casque avant de sortir, et fermait le
télescope en remontant. La sortie par le **Y de la manette** ou par la **touche** appelait directement
`character.disembark()` : on sortait avec l'EOTS encore sur le regard, et on remontait avec le télescope levé.

**Une seule autorité** : le personnage lui-même (`controller/character.ts`) fait, à chaque sortie, ce qui appartient au
contrôleur (la vue aéroport arrêtée) et prévient la page par un crochet, `camera.onEva("foot" | "ship")`. La page y coupe
ce qui est à elle (EOTS sur le regard, casque, vue de l'ISS). À chaque montée, le personnage ferme le télescope de
l'appareil. L'action du menu n'en fait plus rien en double.

**L'explorateur** `tests/verify/eva-explore.test.ts` (profondeur 3, le Ranger posé sur la Lune, le F-35 posé à Edwards ;
sortir, basculer comme la manette et la touche, monter, finir la marche, s'éloigner et revenir, lever le télescope,
lancer la vraie vue aéroport sur le vrai KEDW, la voltige) juge :
- **EVA-OUT** : à pied par n'importe quel chemin, la page et TARS sont prévenus ;
- **EVA-IN** : à bord par n'importe quel chemin, la page et TARS sont prévenus et le télescope est baissé. La montée
  réussit près de la trappe et seulement là, et rien ne dit « à bord » quand personne ne marche ;
- **EVA-EXCLUSIVE** : jamais à pied dans la vue aéroport.

Témoins : le télescope laissé levé à la montée et le crochet jamais appelé sont tous deux attrapés. Le pas de
l'explorateur est la mise à jour du contrôleur (`update`), comme l'application, et non `fly` : celui-ci n'avance que
l'appareil, et aucune montée ne pouvait réussir. Le télescope de l'appareil entre dans la clé, sinon les états à pied
étaient confondus.

**Le banc de mutation** a un domaine `eva` : 12/12 tués, 4 mutants équivalents déclarés (des bornes à égalité exacte ;
le « posé et à l'arrêt » de la montée, qu'aucun état du jeu ne contredit pendant qu'on marche). Il a d'abord donné
**35 %** et montré deux faiblesses : l'explorateur ne jugeait ni la montée près de la trappe ni les événements de TARS, et
deux lignes ajoutées ici étaient mortes. La voltige est refusée au sol et, à pied, il n'y a pas de vue aéroport à arrêter :
ces deux lignes sont retirées. Le pilier EVA passe à `explorer-ref`.

**Le banc du guidage** sur les gardes V11 (lots 2 à 5) : le premier passage a donné 99/108 (91,7 %). Trois survivants
n'étaient vus que des sondes, que le banc saute : la règle « en l'air » de l'arbitre (aucun monde à profondeur 2 ne fait
rouler un jet) et les appels à l'arbitre de la course de décollage et du décollage du pont. Un test rapide, « V11's guards
at their states » (~10 s), tient chaque garde à son état ; le banc l'exécute et gagne 8 mutants. Résultat : **110/116
(94,8 %)**, les 6 survivants restants étant ceux déjà connus.

**Lot 8 (9 déc. 2026) : les protections volées sur le vrai contrôleur.**

AVD-5 était une matrice de 120 états écrite à la main : ses formules donnaient elles-mêmes la réponse. AVD-1 et AVD-4
cherchaient des mots dans `gcas.ts` et `spaceguard.ts`. Elles sont remplacées par de **vrais vols**
(`tests/verify/protections-explore.test.ts`), jugés contre un armement **déclaré à part** du code :
- **PROT-GCAS** : le F-35 en piqué vers le sol (600 m, 25°, 180 m/s) se redresse seul **exactement** quand l'Auto-GCAS est
  armé (32 piqués : niveau d'aide × réglage × loi normale ou directe × train). L'A320 dans le même piqué ne l'a jamais
  (4 piqués), et la protection d'un vaisseau n'agit jamais sur un avion ;
- **PROT-GROUND** : le Lander en chute vers la Lune passe seul en stationnaire **exactement** quand c'est armé (8 chutes :
  niveau × réglage), et l'Auto-GCAS ne s'y arme jamais.

Les 44 vols concordent avec la spécification. Témoins : le piqué atteint la menace (armé, redressé ; manuel, non). Banc de
mutation, domaine `protections` : **6/6**. Un premier passage à 5/6 montrait que la garde « F-35, en vol » de
`gcasArmed` n'était tenue par rien : aucun avion d'un autre type ne piquait. D'où les piqués de l'A320.

Restent textuels, et dits comme tels : les inhibitions de l'Auto-GCAS par les automatismes (approches, porte-avions,
ravitaillement, formation, voltige) sous AVD-1, le TCAS en TA ONLY au ravitaillement (AVD-2) et l'alpha floor de l'A320
(AVD-3). Le pilier passe à `explorer-ref`.

**Lot 9 (9 déc. 2026) : le PCD du F-35 exploré sur son vrai code.**

Le pilier de l'avionique du F-35 comptait des noms de pages et des chaînes `page === "X"` dans `pcd.ts` (F35-1, F35-2). Son
F35-5 était un BFS de six états où l'état « piégé » n'apparaissait que si on l'injectait soi-même. L'explorateur
`tests/verify/pcd-explore.test.ts` parcourt le vrai `Pcd` à profondeur 2 :
- les 22 pages dans le premier portail, dans tous les ordres ;
- les touches de chaque page, appuyées comme TARS et l'équipage le font (`press`, par la liste des touches actives) ;
- un côté en un ou deux portails, la molette.

Il juge trois invariants :
- **PCD-KEYS** : une touche active n'échoue jamais ;
- **PCD-PAGES** : les 22 pages sont montrées ;
- **PCD-HEAD-EXIT** : quand l'EOTS est sur la tête (regard, casque), la page EOTS offre les touches qui l'en sortent, et
  ces touches le font.

Résultat : 49 états, 828 transitions, 0 cause. Témoin : une touche GAZE à sens unique est attrapée. La sortie de la page
(la pastille et Escape, CAM-10 dans `main.ts`) et la capture du clavier par l'OBC restent des gardes textuelles. Pas de
domaine de mutation pour le PCD dans ce lot.

**Lot 10 (9 déc. 2026) : les phases de vol de l'A320 explorées sur le vrai FMGC.**

Le pilier de l'avionique de l'A320 avait un BFS de dix phases nommées (A320-5) où la « fuite d'arme » n'existait que si on
l'injectait. Une machine déclarée la remplace : `src/verify/machines/a320-phases.ts`, avec 8 phases et 17 événements.
L'explorateur `tests/verify/a320-phases-explore.test.ts` fait passer le vrai `Fmgc` par ce que fait l'avion et par ce
que demande l'équipage :
- les manettes en FLX ou TOGA, le décollage, la hauteur d'accélération ;
- une altitude tenue, une descente, une montée ou un palier de 300 ft tirés au FCU ;
- les volets, APPR armé, l'ILS jusqu'à LAND, la NAV et son point DECEL, un cap tiré ;
- le toucher, puis le ralenti au sol.

Chaque action ne s'applique que là où un avion peut la faire. L'exploration va à profondeur 11 : 5 210 états, 74 443
transitions, 40 changements de phase, environ 5 s. Elle juge quatre invariants :
- **A320-PHASES** : chaque changement de phase est une arête de la machine ;
- **A320-PHASES-COVERED** : chaque arête est prise ;
- **A320-SETTLED** : avion tenu immobile, la phase ne change plus ;
- **A320-GO-AROUND** : TOGA posé en approche, ou avec LAND engagé, remet les gaz une seule fois (SRS, GA TRK, CLB
  armé, APPR désarmé, A/THR engagée), y compris au décollage d'un touch-and-go. Pas de remise des gaz sans TOGA.

Trois défauts corrigés dans `fmgc.ts` :
1. Les manettes laissées sur TOGA relançaient la remise des gaz à chaque image. Le cas : une remise des gaz mise en palier
   volets sortis, l'approche reprise par les volets. L'altitude n'était jamais tenue. La remise des gaz est maintenant
   l'appui sur TOGA, gardé au sol jusqu'au décollage pour le touch-and-go.
2. Un A320 posé hors de la phase d'approche (sans volets, ou un tour de piste en montée) gardait sa phase au sol. Son
   décollage suivant n'en était pas un : pas de phase TAKEOFF, vitesses de la descente.
3. En phase de remise des gaz, une seconde approche jusqu'à LAND refusait TOGA.

Témoins : sur l'ancien FMGC, l'explorateur et les trois tests ciblés échouent. Une remise des gaz neutralisée est
attrapée. Le banc `a320-phases` (règles de phase de `step`, verrou TOGA, corps de `goAround`) tue 50 mutants sur 50,
soit 100 %. Trois équivalents sont déclarés avec leur raison. Le pilier renvoie aussi au sol (`a320-ground-explore`,
GRD-1 à GRD-3), à l'absence d'arme (`combat-explore` CMB-2) et à l'éjection refusée (la machine de guidage,
`flight-explore`). A320-1 et A320-2 (fichiers du poste et du MCDU) restent textuels.

**Lot 11 (9 déc. 2026) : les cartes et les roues tenues à la vraie page.**

Le pilier des cartes et des roues avait un BFS de huit états nommés (MAP-5), dont l'état « bloqué » n'existait que si on
l'injectait. Il lit maintenant le rapport de l'e2e `ui-explore` (classe `contract`), commité dans
`docs/progress/verification/ui-explore.json`, et renvoie à ses invariants :
- **la carte plein écran (M) est une surface de `__bh.ui`** (`map-view`). Jusque-là, rien ne mesurait son Escape ni sa
  fermeture. Elle est sondée comme les 40 autres : ouverte par son action, fermée par la vraie touche Escape et par son
  action, et testée par paires ;
- **MAP-TABS** : chacun de ses quatre onglets est cliqué pour de vrai et montré ; là où il n'est pas disponible, c'est la
  3D qui s'affiche ;
- **MAP-ESCAPE** : depuis chaque onglet, un Escape ferme la carte, sans rien laisser ouvert ;
- **SURF-2** : l'onglet tactique est accessible à TARS.

Défauts corrigés :
1. L'onglet tactique n'était accessible ni à TARS ni à son outil `screen`. Ils ont maintenant `mapTab: "tac"` et
   `map_tactical`.
2. La carte ouverte sur un plan de manœuvre prenait la touche ⌫ pour supprimer un nœud, et les automatismes continuaient.
   Seule la touche Suppr supprime maintenant le nœud ; ⌫ coupe tout, partout (garde textuelle MAP-4).
3. Une surface qui refusait de s'ouvrir répondait « ok » à `__bh` et à TARS, sans rien d'ouvert : le registre jetait la
   raison. C'était le cas des événements du ciel hors de la Terre, que l'e2e ne voyait jamais s'ouvrir, et du replay sans
   bande. `{ ok: false, refused }` porte maintenant la raison (`ui/core/actions.ts`, test unitaire).

Mesures (M1 Max, headless) : 41 surfaces, 40 ouvertes, 164 paires sans erreur, les 8 changements de mode conformes,
3 onglets montrés sur 4. L'onglet tactique demande l'image d'un avion et retombe sur la 3D dans la scène d'Artémis : cela
reste ouvert. Le pilier passe en `declared+textual+measured`.

**Le graphe UI cible** (`ui-target`, P1 à P5) reste un modèle, par nature : c'est la cible de la réorganisation de
l'interface, un dessin de ce qu'elle doit devenir, pas une affirmation sur le code actuel. Le code se juge par le graphe
courant, tenu aux mesures (`ui-graph-measured`).

**Lot 12 (9 déc. 2026) : le graphe de simulation sans obligation ouverte ni modèle, la caméra sans BFS.**

Les quatre obligations du cliquet sont prouvées sur le vrai code, et le cliquet est vide :
- **⌫ et la caméra** (`cam-spectator-free`, `cam-airport-iss`). La partie caméra de ⌫ (les cinématiques, le voyage
  cinématique, le voyage relativiste, le réalisateur d'aéroport) vivait dans `main.ts` `releaseControls`, qu'aucun
  explorateur ne peut exécuter. Elle est passée dans `controller/release.ts` `releaseCamera`. **Défaut corrigé** : le
  voyage de la caméra libre (`travel`) continuait après la touche. Explorateur `camera-release-explore` : le F-35 sur la
  piste d'Edwards, le spectateur, les cinématiques, les trois voyages et le réalisateur d'aéroport, dans tous les ordres.
  **CAM-RELEASE** : rien ne continue après ⌫. Témoin : l'ancien ⌫ de `main.ts` est attrapé. Une caméra de l'ISS est une
  vue choisie, pas un automatisme : ⌫ la garde, comme une monture.
- **L'amarrage, l'anneau et la station réservés aux vaisseaux** (`sc-docking-ring`). Explorateur `craft-guards-explore`,
  sur le F-35 et l'A320 en vol : l'autopilote d'amarrage et le maintien de station, l'anneau, le ravitaillement, ⌫ et le
  changement d'avion. **DOCK-GUARD** tient. Deux témoins sont attrapés : l'ordre sans sa garde, et un F-35 doté d'un anneau.
- **Le combat et l'éjection avec un vaisseau aux commandes** (`cc-combat-war-eject`). Le Ranger est pris en plein combat
  dans `combat-explore` : CMB-2 (ses gâchettes ne dépensent rien) et le nouvel invariant **CMB-4:NO-SEAT** (on n'éjecte
  personne hors du F-35). Témoin : la garde de l'appareil retirée.

**Le modèle écrit à la main du graphe de simulation est retiré** (`model-check.ts` supprimé) :
- S-P5 (en salon, aucun menu ne fige le vol) est SES-1 de `session-explore`, sur la vraie session ;
- S-P3 (la caméra du vaisseau ne porte jamais une caméra de l'ISS) est mesurée dans la vraie page, à l'étape 5 de l'e2e
  `ui-explore` (**ISS-SHIP**) : refusée depuis le vaisseau, acceptée depuis la caméra libre, rendue au retour du vaisseau.

**La caméra** : le BFS de CAM-6 (conducteur × optique × mémento, ses transitions écrites ici) est retiré. Il renvoie aux
preuves sur le vrai code : les montures (MNT-1), ⌫ (CAM-RELEASE), les modes (MODE-1) et le télescope au retour à bord
(EVA-IN).

Mesures (M1 Max) :
- `ui-explore` 5/5 en headless : 41 surfaces, 165 paires sans erreur, ISS-SHIP tenue ;
- `camera-release-explore` à profondeur 2 : 32 états, 0 cause ;
- `craft-guards-explore` : 2 mondes ;
- `combat-explore` : 12 états, 0 cause, 4 témoins attrapés.

Les piliers simulation et caméra passent en `explorer-ref`.

**Lot 13 (9 déc. 2026) : le réseau sans BFS ; V10 terminé.**

Le BFS du graphe réseau (NET-6, de N-P1 à N-P4, ses transitions écrites à la main) est retiré. Il renvoie aux explorateurs
du vrai serveur de salon :
- **N-P1** (aucun menu ne fige le vol d'un salon) : SES-1 ;
- **N-P2 et N-P3** (rien des nôtres ne reste accroché à un joueur parti, par lui ou par nous) : ROOM-6 pour la formation,
  et le nouvel invariant **ROOM-7:LINKS-PRESENT** pour le suivi et la cible. `room-form-explore` y gagne deux actions,
  « suivre Bob » et « viser Bob » : 42 états, 0 cause. Témoin : un suivi jamais relâché est attrapé ;
- **N-P4** (la console de l'équipage va et vient sans rien corrompre) : ROOM-1 de `room-explore`.

Pas encore exploré : deux vaisseaux amarrés en salon, et la fin d'un match réseau quand un joueur part. C'est le reste de
V8.

**V10 est terminé** :
- toutes les suites sauf une renvoient au vrai code ou à la vraie page (`explorer-ref`, `measured`), ou sont des inventaires
  et des gardes textuelles étiquetés comme tels (`scripts/check-proofs.ts`, champ `nature`) ;
- le seul modèle restant est le graphe UI cible (`ui-target`), par nature : la cible de la réorganisation de l'interface,
  pas une affirmation sur le code ;
- les gardes textuelles restantes sont celles que `check:proofs` affiche sous `textual`, chacune nommée dans son pilier.

## 5 quattuordecies. V8 : les ordres de l'équipage sur le vrai contrôleur (8 déc. 2026, M1 Max)

**Ce qui est exploré.** Une console Crew (Ann, membre « instruments ») donne ses ordres au jeu du pilote. Le test
`tests/verify/crew-explore.test.ts` les passe par le vrai code :

- l'exécuteur `ui/crew-exec.ts CrewExec` (expéditeur, verrou, cadence, familles, réponse) ;
- les vrais outils de TARS (`ai/game-tools.ts`), avec l'hôte réduit aux appels du contrôleur que `main.ts` lui donne ;
- le vrai contrôleur des mondes de `flight-world.ts`.

Ces ordres sont mêlés aux actions du pilote : éjection, ⌫, changement d'appareil, ravitaillement, ILS. Pour le Ranger, ce
sont ses tenues et son vol stationnaire. L'explorateur parcourt toutes les suites jusqu'à la profondeur 2 sur trois mondes :
`air-B` (33 états, 210 transitions), `air-A320` (10 états, 105 transitions) et `ranger-moon` (10 états, 60 transitions).
L'explorateur sait désormais attendre une action asynchrone : `exploreAsync` dans `tests/verify/explorer.ts`, un seul
parcours pour deux moteurs, l'un synchrone et l'autre asynchrone.

**Ce qui est jugé.**

- FLT-1…7 et la machine du guidage s'appliquent après chaque ordre : un ordre de l'équipage n'est pas une porte dérobée.
  Le « libérer » de l'équipage, quand il est accepté, est jugé comme ⌫ (FLT-2).
- **CREW-1:ANSWERED-ONCE** : une seule réponse par ordre, avec son id, adressée à son expéditeur.
- **CREW-2:ONCE** : le même ordre renvoyé, par exemple lors d'une reprise à travers le délai de la lumière, n'est ni
  répondu ni exécuté une seconde fois.
- **CREW-3:LOCKED-NOTHING** : sous le verrou du pilote (`netCrewActions`), rien n'agit.
- **CREW-4:REFUSED-NOTHING** : un ordre refusé ne change ni automatisme, ni tenue, ni autopilote.
- **CREW-5:OK-MEANS-DONE** : un « ✓ » veut dire que c'est fait. Ravitaillement, orbite, hippodrome, suivi de terrain, ILS,
  armement de l'approche, libération, manette, tenue et autopilote d'un vaisseau sont jugés par leur effet.
- **CREW-6:PILOT-FIRST** (suite de temps réel, non explorée) : sur la manette, le pilote passe d'abord. Après sa main, l'ordre
  suivant d'Ann est refusé. Une autre tablette est refusée pendant la tenue d'Ann.
- **Témoins positifs** (des mutants du vrai code, remis après) :
  - le portillon qui prend tout pour une répétition : CREW-1 ;
  - le portillon qui oublie les ids : CREW-2 ;
  - l'exécuteur qui lit une copie périmée des réglages : CREW-3 ;
  - l'orbite jugée coupée alors qu'elle vole : CREW-4 ;
  - le ravitaillement non jugé par son effet : CREW-5 ;
  - la garde de la manette qui laisse tout passer : CREW-6.
- **Témoins d'atteinte** : huit ordres doivent engager dès le départ de leur monde. Sans eux, les invariants pourraient
  tenir sur des refus seuls.

**Ce qu'il a fait corriger.**

- Sur l'A320, le refus de l'arbitre (« Tanker: the F-35's », « Orbit: the F-35's… ») revenait en vert sur la console.
  Correctif : un mode du jet est jugé par ce qu'il a engagé (`MODE_ON`, lu dans les propriétaires du guidage).
- Après une éjection, « Ejected: the jet abandoned flies nothing more » revenait en vert pour un ILS demandé par
  l'équipage. Correctif : `approachAnswer`, commune à `ap.ils` et `app.arm`.

**Renvoi dans le graphe réseau.** NET-4 (autorité de l'équipage, garde de la manette) ne vérifiait qu'une chose : que
`lever-guard.ts` dépassait 50 caractères. Il renvoie désormais à CREW-2…6 (`NET_CREW_PROOFS`, `proofRefIssues`), avec un
témoin : un renvoi vers `CREW-99:NOWHERE` est vu.

**Pas couvert.**

- Le routage du salon avant l'exécuteur : la boîte d'arrivée, le délai de la lumière d'une station au sol, la coupure du
  trou de ver (`ui/netsession.ts`). Ses tests unitaires restent `crew-actions` et `net-rooms`.
- Le côté console (`crew/actions.ts`).
- Les outils `tool.run` et `wheel.run`.
- Deux contrôleurs réels dans un salon, et l'horloge du salon sous pause : la suite de V8.

**L'horloge du salon sous les menus.** En salon, l'horloge est commune : aucun menu ne doit arrêter le vol. La règle était
répétée en cinq endroits de `main.ts` (`if (netPanel.net?.room) return` avant la pause, les réglages, l'instructeur, le
titre et le choix des missions). NET-2 ne vérifiait que la présence d'une de ces lignes. Elle a maintenant une seule
place : `game/session.ts` reçoit le salon (`inRoom`) et n'y tient aucun menu. Les cinq gardes sont retirées.
`tests/verify/session-explore.test.ts` explore la vraie session sur les 64 états : salon dedans ou dehors, chaque ensemble
des cinq menus, reprise.

- **SES-1:ROOM-NEVER-HELD** : en salon, ni le vol ni le monde ne sont tenus.
- **SES-2:MENUS-HOLD** : hors salon, le vol est tenu tant qu'un menu le tient, avec un décompte. Un menu fermé derrière un
  autre encore ouvert ne relâche pas le vol.
- **Témoins** : la session sans sa règle de salon (vu par SES-1) ; les menus sans décompte (vu par SES-2).

NET-2 renvoie à SES-1 et vérifie aussi, par une garde textuelle, que `main.ts` donne bien le salon à sa session.
**Un changement de comportement** : un menu ouvert en salon reste inscrit. Si l'on quitte le salon menu ouvert, le vol est
alors tenu, comme hors salon. Avant, il ne l'était pas.

**Deux programmes dans un salon, par le vrai serveur (8 déc. 2026, plus tard).** `tests/verify/room-explore.test.ts` met trois
clients `NetClient` réels dans un même salon, servi par le vrai `server/rooms.ts` sur de vraies WebSockets :

- le jeu du pilote : sa vraie `NetSession`, sur le contrôleur du F-35B ;
- la console Crew d'Ann ;
- Bob, un second pilote.

Leurs actions sont explorées jusqu'à la profondeur 2 (20 états, 63 transitions, 66 s) :

- un ordre d'Ann, le même renvoyé, une rafale de 12 ;
- un ordre de Bob ;
- le verrou et ⌫ du pilote ;
- les départs d'Ann et du pilote.

Les invariants :

- **ROOM-1:ANSWERED-ONCE** : aucun ordre n'est répondu deux fois à la console, et chaque ordre d'Ann reçoit sa réponse
  tant que les deux sont dans le salon. Seule exception, voulue (audit NET-25) : un ordre au-delà de la cadence d'Ann, après
  sa rafale, est abandonné sans réponse.
- **ROOM-2:BURST-BOUNDED** : une rafale n'obtient pas plus de réponses que la boîte d'arrivée n'en laisse passer (8).
- **ROOM-3:CREW-ONLY** : l'ordre d'un autre pilote n'agit sur rien.
- **ROOM-5:LOCKED-NOTHING** : le verrou tient à travers le réseau.
- FLT-1…7 sur le contrôleur du pilote.

Témoins positifs, des mutants du vrai code :

- le portillon qui oublie les ids : ROOM-1 ;
- la boîte d'arrivée qui laisse tout passer : ROOM-2 ;
- l'exécuteur qui prend chaque membre pour une console : ROOM-3 ;
- l'exécuteur qui ne lit pas le verrou : ROOM-5.

Les départs restent dans l'alphabet, mais sans invariant propre : c'est le serveur qui ne relaie plus rien, et ce routage
est vérifié par `net-rooms.test.ts`. Pour tenir, l'explorateur attend désormais une mise en place asynchrone (le salon
créé et rejoint). La page dont la session a besoin (`document`) n'est simulée que pendant son import et ses frames. NET-4
renvoie aussi à ROOM-2 et ROOM-3.

**Deux joueurs en vol ensemble (9 déc. 2026).** `tests/verify/room-form-explore.test.ts` relie, par le vrai serveur, le jeu du
pilote (sa `NetSession`, le F-35B au-dessus d'Edwards) et Bob, le joueur sans écran du réseau (`src/net/bot.ts`). Bob est un
F-35 qui tourne sur un cercle de 3 km à 3 000 m et envoie ses échantillons 30 fois par seconde, comme une page le ferait. Le
pilote prend son aile (la formation du salon), et l'explorateur mêle cela :

- aux ordres du guidage (ravitaillement, ILS) ;
- à ⌫, à l'éjection, au passage sur l'A320 ;
- aux départs de Bob et du pilote.

Profondeur 2 : 27 états, 64 transitions, 53 s, aucune cause.

- **ROOM-6:LEADER-PRESENT** : une formation sur un joueur ne vole que sur un joueur présent dans le salon ; si Bob part, ou
  si l'on part soi-même, elle est lâchée.
- **Témoin positif** : une formation qui n'est pas coupée quand son chef est perdu, ou quand on quitte le salon, est vue
  dans les deux cas.
- FLT-1…7 tiennent, la formation étant un guidage parmi les autres.

Le monde de salon est commun aux deux explorateurs (`tests/verify/room-world.ts`). **Limite** : le contrôleur n'existe qu'une
fois par processus (`fleet` est un module partagé). L'autre joueur est donc le bot du réseau, et non une seconde partie
complète du jeu.

**Deux vaisseaux amarrés en salon (9 déc. 2026, au soir, M1 Max).** `tests/verify/room-dock-explore.test.ts` relie, par le
vrai serveur, le jeu du pilote — sa vraie `NetSession` sur le contrôleur du Ranger, 3 km au-dessus d'Edwards — à Bob, le bot
du réseau, qui vole maintenant une Endurance (`runBot({ kind })`, une option ajoutée au bot). Les actions :

- la capture sur l'Endurance de Bob : `camera.netCapture`, ce qu'appelle `dockCheck` quand les anneaux se rencontrent dans
  ses termes. La géométrie de l'approche n'est pas ce qui est exploré ici, c'est la tenue de compte du salon après elle ;
- le désamarrage (`camera.undock`, la touche U), ⌫ (`releaseFlight`), un changement de vaisseau (`switchVessel("lander")`) ;
- l'amarrage de Bob sur notre Ranger et son désamarrage, par les événements qu'envoie une page ;
- le départ de Bob, notre départ du salon.

Ce qui est jugé, après un moment volé :

- **RDOCK-1:AGREE** : le contrôleur est tenu au vaisseau de Bob (`netDocked`) exactement quand les liens de la session disent
  que nous sommes son invité ;
- **RDOCK-2:PRESENT** : rien n'est amarré à un joueur qu'on n'entend plus dans le salon, ou depuis lui. Le vaisseau qu'un
  joueur absent a laissé au monde (emplacement 200 et plus, R7) compte comme présent : on peut s'y amarrer ;
- **RDOCK-3:NO-CYCLE** : jamais chacun l'invité de l'autre (un seul assemblage, piloté par l'un des deux : le plus léger
  s'accroche, `netGuest`) ;
- **RDOCK-4:CRAFT** : tenu au vaisseau de Bob seulement en pilotant le vaisseau qui s'est amarré.
- **RDOCK-6:HOST** (30 déc.) : le contrôleur se dit hôte (`netHosting`, lu par les exercices) exactement quand un joueur est amarré à notre vaisseau, dans la salle et connecté.
- **RDOCK-7:TOLD** (30 déc.) : les deux connectés, l'hôte nous croit amarrés à lui exactement quand nous le sommes, même relâchés pendant qu'il était coupé (action `bob:blink`).

**Profondeur 2 : 6 états, 40 transitions, ~34 s, 0 cause.**

**Ce qu'il a fait corriger** (`ui/netsession.ts`) :

- Bob parti, notre vaisseau restait tenu au sien et porté 3 s sur ses derniers échantillons, alors que le lien était déjà
  retiré. Il est lâché dès que la session ne l'entend plus.
- Hors du salon, le contrôleur restait tenu et les liens étaient gardés. Ils sont maintenant lâchés avec le salon, comme
  les passagers.
- Un amarrage reçu sur un vaisseau déjà amarré au sien faisait de chacun l'invité de l'autre. Il est refusé.
- La purge des liens retirait aussi un lien vers le vaisseau d'un joueur absent, alors que le contrôleur y restait tenu.
  Ce vaisseau compte maintenant comme présent.
- Un emplacement repris par un autre appareil lâche ce qui était amarré avec l'ancien.

**Témoins** :

- la purge des liens neutralisée (`Map.delete` sans effet sur eux) : un lien vers un joueur parti est vu (RDOCK-2) ;
- un amarrage croisé écrit dans les liens est vu (RDOCK-3) ;
- un tenu d'un autre vaisseau est vu (RDOCK-4).

**Deux parties complètes** : l'e2e `net-dock` fait jouer deux vraies pages dans un salon, Ana et Ben, avec leur Endurance et
leur Ranger. Il passe **6/6** avec ces corrections (M1 Max, headless) : capture, nouvel arrivant informé, assemblage porté,
désamarrage, approche de l'autopilote, rebond, et l'Endurance d'Ana partie sur laquelle Ben s'amarre. Les explorateurs
gardent le bot, parce que le contrôleur n'existe qu'une fois par processus ; deux parties complètes sont du ressort des
e2e, qui en ont. Le graphe réseau renvoie à RDOCK-2 (`NET_ROOM_PROOFS`).

**La fin d'un match quand un joueur part (9 déc. 2026).** Seul l'hôte appelle la fin d'un match : le temps écoulé, le score
atteint, tous arrivés (`ui/netmatch.ts`, `m.host === me`).

- Un pilote qui quitte une course ou un atterrissage : sa ligne reste sans résultat, et la limite de temps termine le
  match. C'est borné (`ScoreSheet.over`).
- **L'hôte qui part** : personne n'appelait plus la fin, et le match tournait sans fin sur les autres pages. **Corrigé** :
  une décision pure, `hostGone` (`ui/netmatch-pure.ts`), appelée en tête du pas du match. L'hôte parti, chaque page encore
  dans le match le termine sur sa propre feuille et le dit.

Ce qui est vérifié : la décision, avec ses témoins (`tests/netmatch-pure.test.ts`) : l'hôte présent, l'hôte parti, l'hôte
lui-même, le combat libre sans hôte, le salon encore inconnu. L'appel en tête du pas est gardé par le texte. Ce n'est pas
exploré : `NetMatch` demande une page, et un match à deux pages dont l'hôte part est l'affaire d'un e2e réseau
(`net-battle`, à étendre).

**Décidé par Sam (9 déc. 2026).**

- **Un « tout lâcher » pour l'équipage sur un avion** (« Non, c'est pas voulu »). `sp.release` appartenait à la famille
  « space » : sur un avion, l'équipage pouvait couper un mode, mais pas tout lâcher, alors que TARS
  (`flight_action release`) et ⌫ le pouvaient. Depuis, la console Crew a un bouton **Tout relâcher**, l'acte `ap.release`
  de la famille « jet », qui passe par le même outil que TARS. L'explorateur l'ajoute à son alphabet (`crew:releaseAll`) et
  le juge comme ⌫ (FLT-2) ; deux tests vérifient qu'il lâche tout, sur le F-35 après un ravitaillement et sur l'A320 après
  son AP.

## 5 quindecies. V11, lot 1 : les arêtes des machines parcourues par le vrai code (8–9 déc. 2026, M1 Max)

**Ce que compte la couverture.** Les explorateurs vérifiaient déjà le **raffinement** : chaque pas du vrai code est une
arête de la machine déclarée (code ⊆ machine). Ce lot mesure l'autre sens : quelles arêtes de la machine le vrai code a
été **vu** parcourir. Une arête jamais parcourue est un **trou**. Soit le comportement n'est jamais exploré, soit la machine
promet plus que le code ne fait.

- `src/verify/coverage.ts` : `edgeKey`, `explaining` (l'événement qui explique un pas réel) et `coverageOf` (couvertes,
  trous, pas égarés).
- Les explorateurs notent chaque arête qu'ils parcourent :
  - `ui-escape` et `modes-explore`, un événement par action ;
  - `flight-explore`, le premier événement de l'action qui explique le pas, puis la « fin » pendant le moment volé.

  Seule l'exploration principale compte, jamais un témoin.

| Machine | Arêtes | Parcourues | Trous | Règle |
|---|---|---|---|---|
| Escape (`ui-escape`, profondeur 4) | 28 | 28 | 0 | toute arête perdue échoue |
| Modes (`modes-explore`, profondeur 5) | 32 | 32 | 0 | toute arête perdue échoue |
| Guidage (`flight-explore`, profondeur 2, tous les mondes) | 691 (733 avant) | 518 | 173 (215 avant) | cliquet daté (`coverage-baseline.ts`) |

**Un trou trouvé, comblé : les modes.** Les pas d'environnement de l'explorateur des modes (un rendu, un sol sous la
caméra, l'appareil au repos…) étaient dans l'alphabet, mais rien ne les jugeait contre la machine : l'événement « env » de
la machine, qui garde le mode, n'était jamais vérifié. Ils le sont désormais (`MCH:modes`), sans défaut. Les 4 trous
« env » sont parcourus.

**La machine resserrée sur le code.** 42 des 49 trous `take:warAuto` étaient des arêtes que le code ne prend jamais. La
machine promettait que l'ordre de l'autopilote de guerre mène tout droit à son approche (ILS, brins, pont), depuis
14 états. En réalité, l'approche commence au pas suivant : c'est l'arête « end » depuis `f35:warAuto`. Ces 42 arêtes sont
retirées de la machine : 733 → 691 arêtes, 215 → 173 trous. Le raffinement tient toujours (`flight-explore` 11/11).

Le moniteur en jeu (`src/verify/runtime.ts machineExplains`) compare l'état d'une image à la suivante. Il accepte désormais
un événement **suivi du pas de l'image** (« end ») : sinon, l'autopilote de guerre qui commence son approche dans la même
image serait un faux positif.

**Les 173 trous du guidage, par famille.** Le détail est dans `coverage-baseline.ts`.

- **`take:warAuto` (7)** : l'ordre de guerre donné pendant un autre automatisme, puis refusé, ou rendu inopérant parce que
  c'est une bascule.
- **`take:X → =` depuis un automatisme en cours (≈ 130)** : l'ordre X refusé pour ses propres conditions (pas de piste,
  pas en l'air, pas de porte-avions…) pendant qu'un autre vole. La machine l'autorise ; les mondes explorés ne réunissent
  pas ces conditions.
- **`end` (16)** : un automatisme qui finit de lui-même (un ILS posé, un ravitaillement plein, une voltige achevée).
  1/3 s de vol par pas ne suffit pas.
- **`other` (13)** : l'AP, le STOVL ou le suivi de terrain qui lâchent un automatisme.
- **`ejected --switch:a320--> a320:idle` (1)** : prendre l'A320 après l'éjection.

**Le cliquet.** Une arête parcourue avant et perdue échoue : le comportement n'est plus exploré. Un trou parcouru
maintenant doit quitter la liste. Le cliquet ne s'applique qu'à la profondeur par défaut et sur tous les mondes, pas sur
l'arrêt anticipé du banc.

**Témoin positif** : l'ordre « photo » retiré de l'alphabet des modes laisse ses 14 arêtes comme trous.

**Reste** :

- combler les familles du guidage avec des mondes : l'autopilote de guerre depuis les autres, les fins, les refus par
  conditions ;
- compter les e2e `journey` et les transitions de l'UI (V10) dans la même mesure ;
- produire un fichier de couverture que le tableau de bord lise. Aujourd'hui, la couverture n'est lue que dans les sorties
  des tests.

### V11, lot 2 : les trous du guidage, de 173 à 117 (9 déc. 2026, M1 Max)

**Un monde que le jeu n'atteint jamais.** En cherchant pourquoi « la course de décollage, puis le ravitaillement refusé »
n'était jamais parcouru, on a trouvé que le monde `runway-B` était un F-35 sous la loi de vol d'une fusée. C'est la valeur
par défaut de l'aide de test (`tests/helpers/flight.ts`), alors que le jeu met toujours un avion en loi d'avion
(`controller/fleet.ts`, et la touche F l'impose). Dans ce monde, le décollage automatique ne cabrait jamais : 226 m/s au
sol, puis la course s'arrêtait. Les fonctions de départ, qui lisent « en l'air » dans la loi d'avion, y étaient aveugles :
le ravitaillement, les figures, l'orbite, l'attente, le break et le rétablissement prenaient l'avion qui roulait. Les
mondes au sol sont maintenant en loi d'avion (`onEdwards`). Le décollage décolle à ~10 s et rend la main aux tenues à
~22 s ; au roulage, les ordres en l'air sont refusés par leurs propres fonctions.

**Une seule autorité pour « en l'air ».** La table de l'arbitre déclare les automatismes qui ne volent qu'en l'air
(`airborne` : ravitaillement, interception, figures, orbite, attente, break, rétablissement), et `guidanceRefusal` les
refuse tant que l'avion roule au sol. La spécification déclarée à part (`flight-spec.ts`, la leçon de FLT-3) les nomme
aussi, et `flight-spec.test` tient les deux ensemble, avec un témoin. L'invariant **FLT-8:AIRBORNE-ONLY** (aucun d'eux ne
vole un avion qui roule au sol) juge l'état réel. Témoins sur le monde aveugle (`onEdwardsRocket`) : la règle retirée, FLT-8
voit les six ; la règle gardée, aucun. Dans le jeu, ce n'est pas une correction visible : les fonctions de départ
refusaient déjà. C'est une garde de plus, à l'endroit où le plan les veut toutes.

**Un monde qui manquait : `climb-B`.** L'avion juste décollé, la course toujours engagée. On le pose dans l'état que le vrai
décollage atteint une seconde après l'envol, plutôt que de rouler à chaque fois : l'explorateur reconstruit son monde à
chacun de ses ~440 pas, et le roulage lui coûtait 175 s. Un test tient les deux états ensemble : même phase, train,
post-combustion et guidage ; 4 contre 9 m, 82 contre 86 m/s. Depuis la course, les six ordres en l'air sont pris, et l'ILS
aussi.

**La machine resserrée sur le code.** Deux promesses que le code ne peut pas tenir sont retirées, et le raffinement les
garde : si le code les reprenait un jour, l'explorateur verrait un pas hors de la machine.
- D'un automatisme qui ne vole qu'en l'air, la course de décollage et le décollage du pont (des départs du sol) ne
  peuvent qu'être refusés : 14 arêtes.
- Le ravitaillement, les figures, le break, l'attente, l'orbite et le rétablissement ne sont refusés qu'hors de l'air (en
  plus de l'A320 et de l'avion éjecté). Demandés pendant qu'un automatisme en l'air vole, ils le prennent : 36 arêtes de
  refus impossibles.

| Mesure | Avant | Après |
|---|---|---|
| Arêtes de la machine | 690 | 640 |
| Parcourues | 517 | 523 |
| Trous | 173 | 117 |
| Mondes | 8 | 9 (`climb-B`) |
| `flight-explore` | 12 tests | 14/14 (FLT-8, sa relâche au sol et `climb-B` témoins compris), ~170 s |

Une arête revient parmi les trous : l'interception qui finit d'elle-même n'était parcourue que dans le monde en loi de
fusée.

**Un vrai défaut du jeu, trouvé par FLT-8 dans l'explorateur de la flotte.** Une orbite engagée en l'air continuait de
voler l'avion une fois au sol. À chaque pas d'un vrai roulage, le pas du jet (`controller/jet.ts`) coupait la formation,
l'interception et le ravitaillement, mais pas l'orbite, l'attente, les figures, le break ni le rétablissement. Il coupe
désormais tous les automatismes `airborne` par une seule fonction de l'arbitre, `releaseAirborne`, et le dit (« Coupé —
au sol : … »). Preuve par le vrai `jetStep` : chacun des six viole FLT-8 avant le pas (témoin), aucun après.

**Des résultats qui dépendaient de l'ordre des fichiers.** Lancés seuls, les explorateurs passaient ; lancés ensemble
(`bun run check:explore`), le vol de `flight-explore` changeait. La cause : `combat.ts` pose la masse des emports
(`fleet.payload.f35`), et rien ne la remettait. Le F-35 des mondes suivants volait plus léger ou plus lourd, et quatre
arêtes d'interception n'étaient parcourues qu'avec ce reste. Une seconde cause : la cadence d'un salon (`clock.ts`,
`roomPace`). La session la rend à sa prochaine image hors du salon, mais les explorateurs de salon ferment la leur sans
cette image, et les fichiers suivants vivaient au rythme du salon : le décollage quittait le sol à 7,6 s au lieu de
10,4 s. Pour la trouver, on a passé chaque fichier lancé avant `flight-explore` devant une petite sonde de décollage ;
seul `room-form-explore` la changeait. Dans le jeu, ce n'est pas un défaut : la session continue ses images. Les mondes
partent maintenant d'un état propre (`cleanFleet` : carburant, emports et cadence du salon, au montage et au démontage).
Chaque fichier suivi de la sonde donne les mêmes chiffres que la sonde seule.

**Le « flake » connu de `check:explore`, GRD-5 (`a320-ground-explore`).** Ce n'est pas le hasard :
**Bun ne lance pas les fichiers par ordre alphabétique**, et GRD-5 échoue chaque fois que `room-form-explore` est passé
avant lui. Lancés en paire, il échoue deux fois sur deux ; seul, jamais. Ce que l'enquête a établi :
- le F-35 repris pendant le repoussage de l'A320 est posé **en l'air** (1,6 m, non posé, train rentré), au lieu d'être
  posé au sol ;
- son Auto-GCAS s'arme et ordonne une ressource à pleine poussée (dégagement −22 m) : 0,94 m/s au bout de 2 s ;
- ni la flotte (`fleet`, comparée entière), ni l'horloge (`clock`), ni le cache du relief du GCAS n'en sont la cause.

**Résolu ensuite, le même jour.** Le repoussage de l'A320 est identique seul et après le salon : l'écart naît au
changement d'appareil. `fleet.config` garde, pour chaque appareil quitté, son train, ses volets et ses freins (audit
FX-14). `room-form-explore` avait laissé le F-35 train rentré. Repris dans le tour de GRD-5, il revenait ainsi : un
instant en l'air, train rentré, son Auto-GCAS s'armait et tirait. `resetFlights` vide maintenant `fleet.config`, comme
les poses garées. GRD-5 passe après `room-form-explore`, deux fois sur deux, alors qu'il échouait à chaque fois avant.
Dans le jeu, ce n'est pas un défaut : la page pose le F-35 repris sur une piste (`onJetStart`), le test l'en dispense.

**Les 117 trous qui restent** (`coverage-baseline.ts`) :
- les fins (17) : il faut voler un automatisme jusqu'à sa fin ;
- `other` (13) ;
- les ordres donnés pendant les automatismes du sol ou du pont : catapulte, décollage du pont, appontage, ILS posé,
  autopilote de guerre (≈ 80) ;
- la formation (≈ 8) et l'A320 pris après l'éjection (1).

**Suite** : des mondes « fin » (un ILS posé, un ravitaillement plein, une figure achevée, chacun volé jusqu'à sa fin à
partir d'un état mesuré, comme `climb-B`) ; les ordres pendant la catapulte et l'appontage ; puis les e2e `journey` et
les transitions de l'UI dans le même compte.

### V11, lot 3 : les automatismes volés jusqu'à leur fin, 117 → 106 trous (9 déc. 2026, M1 Max)

L'explorateur vole 1/3 s après chaque ordre : il ne voit jamais un automatisme finir. `END_RUNS`
(`flight-explore.test.ts`) donne chaque ordre depuis son monde, puis vole par pas de 1/3 s jusqu'à la fin, avec un
plafond. Chaque changement de guidage est jugé par la machine (« end ») et chaque pas par les invariants FLT. Les arêtes
parcourues comptent dans la même couverture.

| Automatisme | Monde | Fin |
|---|---|---|
| break | `air-B` | 18 s |
| rétablissement | `air-B` | 3 s |
| figures (boucle) | `air-B` | 64 s |
| ravitaillement, mode « auto », réservoir presque plein | `air-B` | 154 s |
| ILS du F-35 | `air-B`, sol d'Edwards | 841 s |
| ILS de l'A320 | `air-A320`, sol d'Edwards | 877 s (20/20) |
| course de décollage | `climb-B` | 10 s |
| catapulte | `carrier-C` | 13 s |
| décollage du pont | `deck-B` | 20 s |
| brins (appontage) | `carrier-C` | 116 s |
| appontage vertical | `carrier-B` | 164 s |
| autopilote de guerre → son ILS → posé | `war-land-B`, sol d'Edwards | 659 s |

Aucun invariant n'est rompu le long de ces vols, jusqu'à 15 minutes de vol simulé.

**Ce que ces vols ont appris :**
- **Les mondes n'avaient pas de relief.** Le sol des mondes de l'explorateur est sur l'ellipsoïde. L'A320, descendu sur
  son plan de descente jusqu'à la hauteur de la piste (702 m à Edwards), n'y trouvait pas de piste : remise des gaz, et
  ainsi de suite pendant 25 minutes. Avec un sol plat à la hauteur du terrain, il se pose à 877 s : « ILS KEDW 23L :
  20/20 ». C'est une limite du monde, pas un défaut du jeu.
- **Le ravitaillement « assisté » ne finit pas seul, par conception** : les systèmes tiennent la perche dans l'axe du
  panier, et c'est le pilote qui pousse pour le contact. Sa fin se parcourt en mode « auto », où les systèmes font tout.
- **L'interception, l'orbite et l'attente sont continues** : elles ne finissent que par un autre ordre, ⌫, un
  changement d'appareil ou le sol (FLT-8). Volées 2 à 4 minutes, elles tiennent ; leurs arêtes « end » restent des
  trous, consignés comme tels.

**Restent** 106 trous :
- les ordres donnés pendant la catapulte, le décollage du pont, l'appontage, l'ILS et l'autopilote de guerre ;
- les fins de l'autopilote de guerre vers le pont et les brins (il faut une mission sur porte-avions) ;
- la formation ;
- l'A320 pris après l'éjection.

`flight-explore` passe de ~170 s à ~394 s : les ILS volent 11 à 15 minutes de temps simulé.

### V11, lot 4 : les ordres pendant les automatismes du porte-avions, 106 → 85 trous (9 déc. 2026, M1 Max)

**Des sondes depuis des états intermédiaires** (`PROBES`, `flight-explore.test.ts`). Chaque action est essayée une fois
depuis un état que l'exploration de profondeur 2 n'atteint pas. Pour chaque action, on revole la course jusqu'à cet état :
- la catapulte sur sa navette (+5 s), puis partie de l'étrave (+9 s) ;
- le décollage du pont, encore sur le pont (+8 s), puis en l'air (+14 s) ;
- les brins pris (+112 s) ;
- l'appontage vertical (+160 s).

**Trois défauts du jeu trouvés et corrigés :**
- **les brins (`trapLand`)** étaient acceptés le F-35C posé sur la navette de la catapulte : la catapulte lâchée pour une
  approche sans objet ;
- **l'appontage vertical (`deckLand`)** était accepté le F-35B déjà posé sur le pont : le décollage du pont lâché ;
- **la course de décollage (`runwayTakeoff`)** était acceptée sur un pont de porte-avions, depuis la catapulte comme
  depuis le décollage du pont. Son commentaire disait pourtant « pas sur un pont ». Les touches et TARS demandent
  d'abord le décollage du pont, mais l'appel direct (`__bh`, l'explorateur) la prenait.

Les deux appontages refusent maintenant sur un pont, au roulage ou posés (« Appontage : en vol »). La course de décollage
cède sur un pont (`onCarrier`). Le critère est « sur un pont », pas « sans chiffres de vol » : un premier essai avec ce
dernier refusait l'avion posé sur une courte finale par la mission promo, et `trap.test` l'a vu (corrigé avant le
commit). Tests du porte-avions : 22/22.

**La machine resserrée** : elle connaît les versions du F-35. Dans un automatisme du C (catapulte, brins), le pont et le
décollage du pont du B ne peuvent qu'être refusés, et inversement. La course de décollage n'est jamais en mer : refusée
sous un automatisme du porte-avions, et le décollage du pont refusé sous elle. Résultat : 627 arêtes, 542 parcourues,
**85 trous**. Huit refus reviennent parmi les trous : ils n'étaient parcourus qu'à travers les défauts corrigés. Ce sont
les refus pendant l'appontage vertical une fois posé, et le passage de l'appontage au décollage du pont.

**Restent 85 trous**, surtout :
- les ordres pendant l'ILS au roulage et pendant l'autopilote de guerre (ses fins vers le pont et les brins demandent
  une mission sur porte-avions) ;
- les refus dans la fenêtre étroite entre le toucher et la fin d'un appontage ;
- la formation ; `other` ;
- l'A320 pris après l'éjection.

### V11, lot 5 : le guidage entièrement parcouru, 85 → 0 trou (9 déc. 2026, M1 Max)

**Résultat : 598 arêtes sur 598 parcourues par le vrai code** (`flight-explore`, profondeur 2, tous les mondes, fins et
sondes). Le cliquet `GUIDANCE_HOLES` est vide : une arête qui cesserait d'être parcourue fait échouer le test.

**La machine resserrée sur quatre faits du code** (chacun cité dans `src/verify/machines/guidance.ts`, gardé par le
raffinement : un pas réel hors de la machine fait échouer l'explorateur) :
- **parmi les ordres « autres »** (AP, NAV, suivi de terrain, STOVL, touches du FMGC, fonctions d'un vaisseau, fin des
  modes), **seules la touche AP et la fin des modes lâchent un automatisme** :
  - la touche AP lâche la formation, l'interception, l'attente et le break (`jet.ts` `jetToggle` ; le direct-to de NAV
    l'appelle) ;
  - la fin des modes (`modesOff` : « Modes coupés » du menu, `jet_mode off` de TARS, `ap.mode off` et `tankerOff` de
    Crew) lâche l'orbite et le ravitaillement.

  Les « ou rien » depuis les autres états étaient impossibles. Le premier resserrement oubliait la fin des modes ;
  l'explorateur de Crew l'a attrapé dans la suite complète (« crew:off : f35:orbit → f35:idle », pas réel hors de la
  machine). La fin des modes est maintenant aussi une action des sondes du guidage ;
- **l'autopilote de guerre et la course de décollage, redemandés, se coupent toujours** : leur « arrêt » est demandé avant
  tout refus ;
- **l'ILS ne se pose jamais sur un pont** (l'appontage est celui des brins ou du pont) : le décollage court n'est que refusé
  sous lui ;
- **l'appontage du B et la formation volent toujours en l'air** : l'appontage commence en vol et finit au toucher
  (`deckOff`) ; la formation se rejoint en l'air et se coupe au sol (« Formation off — on the ground », `jetStep`). Les
  9 arêtes d'une formation au sol étaient inatteignables : les sondes sur la piste et sur le pont ont été refusées.

**Des sondes nouvelles** (`PROBES`, 6 → 26) :
- le **roulage après l'ILS** (fenêtre de 817 à 840 s) : les ordres de l'air refusés, la course de décollage acceptée ;
- l'**arrêt aux brins** (2,5 s entre la prise du brin et la note) : la catapulte acceptée ;
- le **ciel côtier** (`PROBE_WORLDS`) : le Ford à 9 km d'Edwards, un terrain pour l'ILS et un pont dans le même ciel,
  une mission. On y essaie les enchaînements ILS ↔ brins ↔ pont ↔ catapulte ↔ autopilote de guerre, au sol et en vol, en
  B et en C ;
- **l'A320 en formation de salon au-dessus de la mer** : son ILS refusé, la formation gardée ;
- la **touche du ravitailleur** redemandée (sans options) : le ravitaillement coupé ;
- **l'A320 pris par le pilote éjecté**, la page le mettant en piste : un nouveau vol, l'éjection finie ;
- la **catapulte refusée sous les brins** tant que la carte du pont n'est pas arrivée.

Une sonde ne revole plus son vol pour chaque action : elle le reprend seulement après une action qui a changé l'état (sa
clé d'explorateur ou le guidage). Le roulage de l'ILS se fait ainsi en 8 vols au lieu de 36. Une sonde qui n'atteint plus
son état devient une cause, au lieu d'être ignorée.

**Des fins nouvelles** (`END_RUNS`) :
- l'**autopilote de guerre** jusqu'à sa zone : mission gagnée, combat fini, coupé (469 s) ;
- son **atterrissage en mer** : les brins (C, 112 s) et le pont (B, 161 s) ;
- l'**interception**, sa cible perdue (155 s) ;
- l'**orbite** et l'**attente**, reprises au manche.

**Deux défauts du jeu trouvés et corrigés :**
- **le manche ne coupait pas l'orbite.** L'orbite vole par sa propre loi (`orbitJet`). Le pas du jet rendait cette loi
  avant d'arriver au test du manche (`modesStep`), qui ne s'exécutait donc jamais : manche tenu 30 s, l'orbite tenait. Le
  test est maintenant dans `orbitJet` (« Orbit off — the stick »). Témoin : la même fin sur l'ancien code, « still after 30 s » ;
- **l'autopilote de guerre ne demandait son atterrissage qu'une fois.** Refusé (le F-35B avec la charge air-air de la
  mission était trop lourd de 585 kg pour le stationnaire au-dessus du pont), il volait ensuite sans fin, l'atterrissage
  jamais commencé. Il redemande maintenant toutes les 5 s, sauf pendant une approche, le transit vers le porte-avions ou
  au sol (`warauto.ts`). Test ciblé (B trop lourd : refusé ; allégé : le pont engagé) ; témoin : il échoue sur l'ancien
  code (`deckRun` reste vide).

**Une fuite entre fichiers de test, corrigée** : dans la suite complète, les vols ILS n'étaient plus les mêmes (le F-35
posé à 508 s au lieu de 841, l'A320 jamais posé, la fenêtre de roulage jamais atteinte). `a320-published-arrival` charge
les vraies tuiles de pistes et d'approches de Californie, qui restent en cache. Lancé après, l'explorateur volait
l'approche publiée vers Victorville (876 m d'altitude), au-dessus d'un sol plat à 702 m : le F-35 tombait de 170 m à
l'arrondi, train cassé. Seul, il volait une piste reconstruite à partir des sites du jeu. L'explorateur charge maintenant
lui-même les tuiles d'Edwards (`loadEdwardsData`), comme le jeu, et ses mondes d'Edwards choisissent KEDW (la roue
« Terrain », `approachSelect`). Le F-35 se pose sur la 23L (roulage de 656 à 680 s) et l'A320 aussi (911 s), quel que soit
l'ordre des fichiers.

**En passant** : un texte de la carte des touches ajouté au lot MH2 (⇧H) n'avait pas de français et citait un nom de plan
(« PLAN-MENU-HAUT MH2 ») ; `i18n.test` l'a vu dans la suite complète. Corrigé.

**Coût** : le test principal passe de ~300 s à ~470–520 s (délai porté à 900 s) ; le fichier, 15 tests, 626 s.

**Ce que ça prouve, et ce qui reste.** Chaque arête de la machine du guidage est prise au moins une fois par le vrai
contrôleur, et chaque pas réel est une arête de la machine. Ce n'est pas une preuve sur tous les états (la profondeur 2,
les mondes et les sondes choisis), mais plus aucun ordre ni aucune fin du guidage n'est resté sans être essayé. Restent :
- le **banc de mutation** sur les gardes ajoutées aux lots 2 à 5 (« en l'air », `releaseAirborne`, les gardes du pont,
  le manche de l'orbite, l'atterrissage redemandé) : `bun scripts/mutate.ts --domain guidance` ;
- les **parcours e2e** (`journey`) et les **transitions de l'interface** dans le même compte ;
- les machines des autres domaines.

### Dernier lot : les transitions de l'interface par leurs vrais déclencheurs (9 déc. 2026, au soir, M1 Max, headless)

**La marche.** L'e2e `ui-walk` (`contract`) prend chacune des **60 transitions** du graphe de l'interface
(`src/ui/graph/current.ts`). Chacune a sa recette dans le test, et une transition sans recette fait échouer la marche : le
graphe et la marche bougent ensemble. Pour chaque transition :

- son départ est atteint : le jeu ; le titre et ses écrans (Plus, À pied, Vaisseau, Avion) ; la pause par la vraie touche
  Escape ; les Paramètres ; un panneau ; la roue du F-35 ;
- son déclencheur est actionné comme le fait un joueur. Un bouton est cliqué par la souris (CDP), à son centre dont on a
  vérifié qu'il reçoit le clic ; un bouton de la barre du haut est cherché dans son menu, ouvert d'abord. Une touche est
  pressée. Un tiroir de la pause est ouvert, puis son entrée. Un secteur de la roue est pointé puis cliqué, au besoin dans
  sa sous-roue ;
- son arrivée est cherchée : l'ancre DOM de la surface affichée, ou le registre et les menus qui la disent ouverte.

Un échec ne lève rien : chaque issue est consignée, parcourue ou trou avec sa raison. Le rapport est copié dans
`docs/progress/verification/ui-walk.json`.

**Le compte.** `tests/verify/ui-walk-coverage.test.ts` lit le rapport, compte les transitions parcourues et tient les trous
à une ligne de base datée (`UI_WALK_HOLES`, `tests/verify/coverage-baseline.ts`) :

- une transition du graphe absente de la marche, ou une transition parcourue qui devient un trou, échoue ;
- un trou parcouru doit sortir de la ligne de base.

Témoins : une transition parcourue retirée, une transition manquante sont vues ; la marche telle quelle passe.

**Mesuré : 48/60 transitions parcourues par leur vrai déclencheur, 0 erreur JS.** Les 12 trous, par raison :

- **le départ de la marche** :
  - l'intro : c'est le démarrage à froid, et la marche démarre dans une scène ;
  - le banc : son déclencheur lance une mesure GPU ;
  - l'aperçu vidéo : il faut qu'un rendu finisse ;
- **non offert dans cet état** (l'Artemis est dans l'espace) :
  - le SIG et les événements du ciel : la barre du haut ne les offre qu'au-dessus de la Terre ;
  - « vivre l'événement » : il faut être sur la Terre ;
  - le panneau de l'heure : son affichage est sous le canvas dans cet état ;
- **non atteint comme le dit le graphe** :
  - « mode:plane » vers les défis : l'onglet Défis du titre ne montre pas de panneau de défis ;
  - l'aéroport : le bouton ouvre d'abord l'écran de lancement de l'aéroport ;
  - Tab maintenu : la roue n'est pas vue à 500 ms ;
  - deux entrées de la roue du F-35 à deux niveaux (Flotte › Gestion de flotte…, Leçons et défis › Vues d'exception) :
    la marche ne descend que d'un niveau.

Ces derniers sont des écarts entre le graphe et la page ou des limites de la marche, consignés, pas des défauts corrigés.

**Les parcours e2e dans le même compte.** Leurs pas sont jugés contre la même machine du guidage, image par image, par le
moniteur `__bh.verify` (V3, `verifyClean` dans les 12 e2e `journey`) : chaque pas réel doit en être une arête. Compter en
plus les arêtes qu'ils parcourent n'apporterait rien : le vrai code les parcourt déjà toutes, **598/598**, dans les
explorateurs. Le compte commun de V11 est donc :

| machine | arêtes parcourues |
|---|---|
| Escape | 28/28 |
| modes | 32/32 |
| guidage | 598/598 |
| phases de l’A320 (V10, lot 10) | toutes celles qui changent la phase (A320-PHASES-COVERED) |
| transitions de l'interface | **48/60**, 12 trous datés |

**Fait.**

- ~~le banc de mutation sur les gardes des lots 2 à 5~~ : banc du guidage à 94,8 % avec ces gardes (V10, lot 7) ;
- ~~les parcours e2e et les transitions de l'interface dans le même compte~~ : ci-dessus ;
- ~~les machines des autres domaines~~ : les phases de l'A320 (V10, lot 10). Les autres domaines sont jugés par leurs
  invariants dans les explorateurs (V7, V8, V10), sans machine déclarée.

## 6. Décisions de Sam

**Les trois décisions ont été acceptées par Sam le 8 déc. 2026** (« D1 : OK, D2 : OK, D3 : OK »).


- **D1 (avant V2)** : la sémantique des automatismes concurrents. Proposition : **le dernier ordre l'emporte** (engager un
  automatisme coupe les autres, comme le font déjà ILS, AAR, interception, voltige, appontage depuis le 7 déc.), sauf le
  rendez-vous du ravitaillement ; **après l'éjection, tout départ d'automatisme est refusé** avec un message.
- D2 : l'outil des machines déclarées (E1) — une petite `defineMachine` locale typée (proposée) ou XState (dépendance à
  examiner selon CLAUDE.md : licence, bundle, Bun).
- D3 : le seuil du score de mutation (proposé 90 %) et la place du banc (CI de nuit, pas pre-push).

**Le menu du haut : décisions de Sam du 9 déc. 2026**, sur la carte mesurée (V10 lots 5 et 6, 14 constats). Les quatre
propositions recommandées sont acceptées.

- **M1, un groupe par appareil.** Chaque appareil a ses propres puces dans le menu du haut. Les avions ont les leurs (AP,
  A/THR, train, NAV…) ; les vaisseaux gardent les horloges relativistes, le SAS, la tenue et l'autopilote. Le choix de
  l'appareil est présent partout, A320 compris. Cela répond au constat 3.
- **M2, un squelette fixe et des menus.** Toujours au même endroit : TARS · modes · heure · caméra | le groupe du mode |
  Monde ▾ (lieu, météo, éclipses, ciel, atlas, scènes, SIG) · Image ▾ (capture, rendu, multi-exposition, observatoire,
  trépied, enregistrer) · Son | Réglages · Aide. Rien ne change de place selon la largeur. Cela répond aux constats 4, 8,
  9 et 13.
- **M3, les couches.** Fenêtres < barre et ses menus déroulants < modales. Une fenêtre ne cache jamais ⋯ ni un menu de la
  barre ; une modale reste au-dessus de tout. Cela répond aux constats 2 et 6.
- **M4, une règle par famille d'états.**
  - Écrans pleins (titre, rejeu, aéroport, studio) : barre cachée, avec sa poignée.
  - Menus (pause, réglages) : barre grisée et inactive.
  - Vues de travail (télescope, photo) : barre active.
  - Cela répond aux constats 11, 12 et 14.
- **M5, Capture.** Escape cache la fenêtre ; le rendu continue jusqu'à l'image enregistrée. Une puce « Rendu 42 % · ✕ »
  reste dans la barre (un clic la rouvre, ✕ arrête le rendu) et, à la fin, le jeu reprend tout seul. Constat 1.
- **M6, les boutons qui refusent sont cachés** quand ils ne peuvent pas servir (choix de Sam, différent de la recommandation
  « grisé avec la raison »). Pour rester d'accord avec M2, le squelette ne bouge jamais : ce sont les entrées *dans* les
  menus (Monde ▾, Image ▾) qui apparaissent ou disparaissent. Constat 5.
- **M7, masquer l'interface.** Une entrée « Masquer l'interface » dans Image ▾, toujours atteignable, et une touche qui ne
  vole pas (⇧H ou F9) ; H reste aux commandes de vol. Constat 10.
- **M8, téléphone.** Un squelette compact sur une seule rangée : TARS, les modes en icônes, l'heure, la caméra, le groupe du
  mode réduit à 2 ou 3 puces, puis Monde ▾, Image ▾, Son et Réglages en icônes. Jamais deux rangées. Constat 13.
- La mise en œuvre est dans [PLAN-MENU-HAUT](PLAN-MENU-HAUT.md).

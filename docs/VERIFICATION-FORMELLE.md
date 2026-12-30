# Vérification formelle, graphes et preuves — Processus permanent

**Décision de Sam (6 décembre 2026) — Règle permanente du projet.**
**Objectif :** rendre **100 % de l'application vérifiable et prouvée formellement**, afin qu'**une personne et un LLM puissent tout gouverner** sans régression silencieuse, sans effet de bord oublié et sans dette cachée.

> **Règle d'or :** Le code ne suffit plus ; toute surface UI, tout réglage, toute action, tout appareil, toute caméra, tout mode de jeu et tout système transverse doit appartenir à un **graphe ancré dans le code réel** et passer ses **invariants formels à 0 violation**.
>
> **Réflexe permanent (bug ou nouveau système) :** À **chaque** système touché et à **chaque** bug découvert, l'agent doit se poser immédiatement la question : *« Y a-t-il déjà un graphe et une vérification formelle pour ça ? »*. Si la réponse est non (ou partielle), il **étend le graphe / crée l'invariant + son témoin positif/négatif** dans le même lot afin que **100 % des systèmes du jeu** soient cartographiés et prouvés formellement, et qu'une classe de bug corrigée ne puisse plus jamais revenir.

> **Requalification (audit du 8 décembre 2026, [PLAN-VERIFICATION-REELLE](PLAN-VERIFICATION-REELLE.md) §0).** Les piliers
> ci-dessous mêlent trois natures : l'**inventaire AST** du pilier 0 (réel), des **gardes textuelles** (une sous-chaîne
> présente dans un fichier) et des **modèles écrits à la main** (BFS des piliers 3, 6–8, 10–15, drapeaux de
> `src/sim/graph/current.ts`), sans lien avec le code exécuté. Leurs « 0 violation » et « 0 contre-exemple » ne prouvent pas
> le comportement du jeu : `aarOff()` rendu inopérant et la garde F-35 de `trapLand` neutralisée passaient les 16 suites.
> **La vérification réelle commence avec l'explorateur sur le vrai code** (`tests/verify/`, lot V1) : 51 défauts réels du
> guidage avion trouvés le 8 déc. et tenus dans une ligne de base datée. Lire « LIVRÉ » ci-dessous comme « garde en place »,
> sauf pour le pilier 0 et l'explorateur.

---

## 1. Principes fondamentaux (pour tout agent LLM)

1. **Ancrage réel obligatoire (*grounding*)** : un graphe ne modélise jamais une intention abstraite. Chaque nœud, réglage, transition ou garde référence un fichier source et une ancre réelle vérifiée automatiquement. Si le code renomme ou supprime une ancre, `--check` échoue immédiatement.
2. **Cliquet zéro-dette (*ratchet*)** : `BASELINE_VIOLATION_IDS = []`. Aucune violation ouverte n'est tolérée. Introduire un nouvel invariant ou une nouvelle fonctionnalité implique soit de la livrer propre (`0 violation`), soit d'ouvrir un lot explicitement daté.
3. **Règle 3 (Témoins positif et négatif)** : toute nouvelle sonde, invariant ou model-checker doit avoir dans sa suite de tests :
   - un **témoin négatif** (un graphe/état sain donne `0 violation`),
   - un **témoin positif** (un défaut injecté est effectivement détecté).
4. **Exécution ultra-rapide en boucle locale** : les vérificateurs de graphes et model-checkers tournent en **< 1 seconde** (sans navigateur). Ils s'exécutent à chaque lot avant tout E2E lourd.
5. **Vérité unique entre joueur, UI, `__bh` et TARS** : une action ou un réglage ne doit jamais avoir deux chemins divergents. UI, raccourci clavier, `__bh` et TARS passent par le même contrat métier.
6. **Honnêteté de preuve** : distinguer strictement :
   - *prouvé formellement* (model-checker exhaustif / invariant statique ancré),
   - *vérifié en unitaire* (`bun test`),
   - *observé en E2E Chrome réel* (`bun run e2e`),
   - *non vérifié*.

---

## 2. Architecture des 16 piliers de preuve (Pilier 0 AST + Piliers 1–15)

| Pilier | Code & Vérificateur | État (7 déc. 2026) | Portée & Invariants |
|---|---|---|---|
| **0. Méta-Preuve de Complétude AST (`Code ⊆ Graphe`)** | `src/systems/graph/completeness.ts` · `bun scripts/completeness-graph.ts --check` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/9 violations** (533 fichiers systèmes, 89 contrôleurs, 440 états `CameraController`, 52 listeners `keydown`/`wheel`, 25 `onEscape()`, 404 réglages) | `META-1..META-9` : **preuve bidirectionnelle AST** (`ts.createSourceFile`) garantissant qu'aucun contrôleur, module métier (`f35`/`camera`/`radar`/`net`/`telescope`/`a320`/`crew`), état mutable, listener clavier/molette ou handler `onEscape()` ne peut exister hors graphe ; contrats automatiques `inhibitsGcas`, `clearsOnBackspace`, `clearsOnCraftSwitch` |
| **1. Graphe UI & Parcours** | `src/ui/graph/` · `bun scripts/ui-graph.ts --check` · `tests/ui-graph*.test.ts` · `tests/e2e/ui-graph-census.e2e.test.ts` · `tests/e2e/ui-layout-audit.e2e.test.ts` | **LIVRÉ — 0/12 violations** (91 éléments d'écran, 6 rails HUD, 6 domaines UI, E2E layout 4/4 = 0 chevauchement) | `INV-1..INV-12` : intégrité, accessibilité/retour, taxonomie des modes, z-index monotones, fenêtrage unifié (`WindowManager`), pile `Escape` 2 niveaux, isolation clavier, cohérence barre haute (`≤ 13` boutons directs), 0 collision d'écran, couverture `__bh`/TARS, ancres invariantes Temps+Caméra, rails HUD flexibles |
| **2. Model-Checker UI (Cible)** | `src/ui/graph/target.ts` · `bun scripts/ui-graph.ts --target --check` | **LIVRÉ — 0/5 violations** (3 738 états / 8 160 transitions, 0 contre-exemple) | `P1..P5` : sûreté écran unique, ordre Z monotone, topbar invariante, symétrie `Escape`, vivacité sans impasse |
| **3. Graphe Simulation & Systèmes** | `src/sim/graph/` · `bun scripts/sim-graph.ts --check` · `tests/sim-graph.test.ts` | **Requalifié le 8 déc. (V10)** : le « 0/12 » comptait des drapeaux posés à `true` par le graphe lui-même. Désormais SYS-2/SYS-3 renvoient aux explorateurs du vrai code (FLT-2/3/4, VSL-1/2) ; **5 obligations non prouvées** au cliquet (gardes spatiaux prouvés par FLT-7) ; SYS-4…SYS-11 sans règle ; le BFS réduit à S-P3/S-P5, un modèle ([PLAN-VERIFICATION-REELLE](PLAN-VERIFICATION-REELLE.md) §5 terdecies) | `SYS-1..SYS-12` : intégrité, relâchement `Backspace` total, isolation F-35/A320/Vaisseaux, sécurité amarrage & physique (0 `NaN`), autorité unique Spectateur, cycle de vie Aéroport/ISS, sécurité Combat/Éjection/Possession, rollback atomique À pied/EVA, horloge de session & salon multijoueur, OBC & audio, parité roues/hubs, parité TARS 100 % |
| **4. Graphe des Réglages (Settings ↔ UI ↔ Labo)** | `src/settings/graph/verify.ts` · `bun scripts/settings-graph.ts --check` · `tests/settings-graph.test.ts` | **LIVRÉ — 0/6 violations** (404 clés AST : Paramètres, Labo, UI dédiées ancrées, interne justifiée) | `SET-1..SET-6` : zéro réglage orphelin, bornes/types vérifiés, consommateur réel ancré, exposition TARS `set_settings` & presets `QUALITY` |
| **5. Graphe des Actions & Contrôles** | `src/actions/graph/verify.ts` · `bun scripts/actions-graph.ts --check` · `tests/actions-graph.test.ts` | **LIVRÉ — 0/5 violations** (131 actions remappables, 114 bindings keymap) | `ACT-1..ACT-5` : IDs uniques & labels FR/EN, 0 conflit de touche par contexte, handlers ancrés, atteignabilité TARS, cohérence stricte avec le mode de jeu |
| **6. Graphe Guerre, Formation, Interception, Détournement & AAR** | `src/war/graph/verify.ts` · `bun scripts/war-graph.ts --check` · `tests/war-graph.test.ts` | **Requalifié le 8 déc. (V10)** : WAR-2/3/4/5/7 sont des gardes textuelles ; le BFS écrit à la main est retiré, WAR-6 renvoie aux explorateurs du vrai contrôleur (FLT-1/2/3/5, FLEET-3, et depuis V7 CMB-1/2 du combat) ; WAR-7 (fin du combat) renvoie à CMB-3 (`tests/verify/combat-explore.test.ts`) | `WAR-1..WAR-7` : grounding 18 modules, exclusion mutuelle AAR/Formation/Interception, `Backspace`, dégâts/éjection/possession, ordres de flotte, reset atomique `combatEnd()` |
| **7. Graphe Activités (Missions, École, Défis, Voltige, Vols d'exception)** | `src/activities/graph/verify.ts` · `bun scripts/activities-graph.ts --check` · `tests/activities-graph.test.ts` | **LIVRÉ — 0/6 violations** ; depuis le 9 déc. 2026 (V10) le comportement est **prouvé sur le vrai contrôleur** par `tests/verify/activities-explore.test.ts` (le BFS écrit à la main A-P1…A-P4 est retiré) | `ACTV-1..ACTV-6` : grounding ; **ACTV-2** exclusivité = ACT-1 (une seule autorité, `controller/activity.ts`, le dernier choix l'emporte) ; **ACTV-3** ⌫ = FLT-2 (une leçon que TARS vole comprise) ; **ACTV-5** Pause « Quitter l'activité » = ACT-2 ; ACTV-4/6 gardes textuelles |
| **8. Graphe Réseau, Multijoueur, Coop & Crew** | `src/net/graph/verify.ts` · `bun scripts/net-graph.ts --check` · `tests/net-graph.test.ts` | **LIVRÉ — 0/6 violations** (3 automates, 18 états BFS / 116 transitions, 0 contre-exemple) | `NET-1..NET-6` : horloge salon jamais figée, nettoyage atomique déconnexion/passation, autorité Crew & `lever-guard` (**NET-4 renvoie depuis V8 à l'explorateur Crew sur le vrai code**, `tests/verify/crew-explore.test.ts`, CREW-1…6 ; NET-2/3/5 restent des gardes textuelles, NET-6 un modèle), coop/match |
| **9. Graphe Caméra Unifiée** | `src/camera/graph/verify.ts` · `bun scripts/camera-graph.ts --check` · `tests/camera-graph.test.ts` | **LIVRÉ — 0/10 violations** (8 pilotes caméra, 19 mounts, `src/camera/unified.ts` + `optics.ts`) | `CAM-1..CAM-10` : autorité unique, optique unifiée, pas de fuite Airport View → À pied (`CAM-9`), isolation molette & sortie garantie EOTS HMD/GAZE (`CAM-10`) |
| **10. Graphe Manœuvres (Approches ↔ AAR 2 sens)** | `src/systems/graph/verify.ts` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/5 violations** (BFS bidirectionnel 0 deadlock) | `MAN-1..MAN-5` : exclusions mutuelles bidirectionnelles ILS/Trap/Deck ↔ AAR F-35 ↔ Tanker MRTT A320 |
| **11. Graphe EVA / À pied (Aller-Retour)** | `src/systems/graph/verify.ts` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/5 violations** | `EVA-1..EVA-5` : transition avion/vaisseau ↔ à pied, ré-embarquement garanti, isolation Airport View |
| **12. Graphe Cartes Tactiques (6) & Roues Radiales** | `src/systems/graph/verify.ts` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/5 violations** | `MAP-1..MAP-5` : 6 cartes (Atlas 3D, Radar, JetMap, GroundTrack, AirportMap, GIS) + roues contextuelles par appareil |
| **13. Graphe Avionique F-35** | `src/systems/graph/verify.ts` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/5 violations** | `F35-1..F35-5` : 22 pages PCD, TDC, molette isolée EOTS/GAZE, capture clavier OBC 3D |
| **14. Graphe Avionique A320** | `src/systems/graph/verify.ts` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/5 violations** | `A320-1..A320-5` : PFD/ND/ECAM, MCDU/FMGC, refus armes/éjection F-35, pushback/services sol & MRTT |
| **15. Graphe Évitement & Protections** | `src/systems/graph/verify.ts` · `tests/system-pillars.test.ts` | **LIVRÉ — 0/5 violations** (matrice exhaustive 120 états) | `AVD-1..AVD-5` : Auto-GCAS/Auto-ACAS (inhibitions train/form/AAR/ILS/Trap/STO/Cat/STOVL/voltige/éjection), TCAS `TA ONLY` en AAR, α-Floor A320 (`AGL > 30 m`), SpaceGuard (`manual` = alerte seule, inhibé si docké/posé/AP) |
| *Taxonomie E2E (transverse)* | `scripts/e2e-taxonomy.ts` · `docs/RAPPORT-TRI-E2E-2026-12-06.md` · `scripts/proof-impact.ts` | **LIVRÉ** (653 E2E classés + sélecteur d'impact par diff) | `TST-1..TST-5` : classification `gate` / `journey` / `functional` / `probe-perf` / `tool-media` |

---

## 3. Contrats cibles par domaine (l'idéal à maintenir)

### 3.1 Réglages (`src/settings.ts` → UI Paramètres / Labo)
- **Aucun réglage caché non déclaré.** Chaque clé de `Settings` appartient à exactement une destination :
  - `player-settings` : visible dans la fenêtre Paramètres (onglet explicite, libellé FR/EN, valeur par défaut, effet vérifié).
  - `lab` : visible dans le panneau Labo (réglage expert, debug, calibration, qualité bas niveau).
  - `internal-state` : état sérialisé de scène/session qui n'est pas un réglage utilisateur (doit être justifié et listé dans le graphe, jamais laissé par oubli).
- Tout réglage modifié depuis Paramètres, Labo, `__bh` ou TARS passe par le même pipeline (`setSettings`) et déclenche les mêmes invalidations (rendu, audio, persistance).

### 3.2 Actions du jeu & Modes de jeu
- Les **5 modes de jeu** (`free`, `plane`, `ship`, `foot`, `airport`) + les surcouches (`photo`, `telescope`, `replay`, `studio`, `pause`, `title`) forment une machine à états unique.
- Chaque action disponible dans un mode est :
  - **cohérente** avec le mode (aucun bouton/raccourci d'avion actif en caméra libre ou sur vaisseau),
  - **accessible** depuis l'UI du mode (barre haute, roue radiale, hub, cockpit ou panneau),
  - **reproductible** via `__bh` et TARS,
  - **proprement annulée/nettoyée** lors d'une transition de mode ou d'un `Escape` / `Backspace`.

### 3.3 Appareils (Avions F-35B/C, A320 & Vaisseaux Ranger, Lander, Endurance)
- L'état complet de chaque appareil (vol, autopilotes, poussée, train, volets, systèmes, armement, carburant/ergols, amarrage, caméra) est :
  - **toujours accessible** en lecture sans effet de bord (`__bh`, TARS, HUD, OBC),
  - **borné et fini** (aucun `NaN`, aucune division par zéro, aucune fuite de variable entre appareils lors d'un `switchVessel()` ou `newFlight()`),
  - **strictement réversible** : `Backspace` (ou bouton de reprise manuelle) coupe **100 %** des automatismes actifs (AP/ATHR/NAV/TO/APP, `warAuto`, catapulte/brin/STO, `spaceRecover`, `cineVoyage`, mode Aéroport).
- Chaque appareil ne reçoit que ses propres commandes (ex. `jetStep` interdit sur A320, `keepKey` interdit sur avion, roues radiales spécifiques par appareil).

### 3.4 UI, HUD, Interfaces de vol et Assistances
- **Une seule autorité de fenêtrage** (`src/ui/wm/` — `WindowManager`) pour toutes les fenêtres flottantes et panneaux.
- **Z-index monotones par couche** (HUD < panneaux < modales < pause < erreur fatale) sans recouvrement non voulu.
- **Pile `Escape` déterministe à 2 niveaux** : ferme d'abord la surcouche/fenêtre active, puis ouvre/ferme le menu Pause (jamais d'état bloqué, jamais de détenteur de pause orphelin dans `Session.holdPause`).
- **Isolation clavier totale** : toute saisie texte ou modale bloque les raccourcis de vol/caméra.
- **Ancres invariantes** : Temps et Caméra restent accessibles de façon uniforme dans la barre haute (`tb-invariant`).

---

## 4. Workflow obligatoire pour chaque session / lot

### 4.1 Avant de coder
1. Lire les dernières entrées de [progress-to-destination.md](../progress-to-destination.md).
2. Vérifier quel(s) graphe(s) couvrent le domaine touché (`src/ui/graph/`, `src/sim/graph/`, futurs `settings`/`actions`).
3. Vérifier l'état courant des preuves :
   ```bash
   bun scripts/ui-graph.ts --check
   bun scripts/sim-graph.ts --check
   ```

### 4.2 Pendant le développement
- **Ajout/modification d'une surface UI, fenêtre, mode, barre haute, raccourci, modale** → mettre à jour `src/ui/graph/current.ts` (et `ui-graph-census.e2e.test.ts` si nouvelle surface majeure) dans le **même lot**.
- **Ajout/modification d'un avion, vaisseau, autopilote, caméra, mode de vol, roue, combat, EVA, session, OBC ou outil TARS** → mettre à jour `src/sim/graph/current.ts` (et le model-checker si nouvel état couplé) dans le **même lot**.
- **Ajout/modification d'un réglage dans `src/settings.ts`** → l'exposer immédiatement dans Paramètres ou Labo (sauf état interne explicite) et l'inscrire au graphe des réglages dès qu'il existe.
- **Ajout d'une nouvelle règle/sonde** → inclure son témoin positif et son témoin négatif (règle 3).

### 4.3 Avant de commiter / conclure un lot

**D'abord les preuves du comportement** (9 déc. 2026, plan terminé) : le registre `src/verify/explorers.ts` dit quel
explorateur garde quel code.

```bash
bun scripts/proof-impact.ts        # ce que le changement touche : explorateurs, suites, tests, e2e
bun run check:impact               # les explorateurs dont le code a changé depuis leur preuve — facultatif : la CI fait foi
bun run check:explore              # tous, côte à côte sur 8 cœurs (≈ 11 min sur le M1 Max) — avant de dire fini un jalon
bun scripts/gate.ts --base origin/main   # les explorateurs que la mise en ligne attendra, ceux prouvés à côté
bun scripts/proof-map.ts           # la carte des preuves de src/ : chaque fichier, ce qui le prouve ; --check au pre-push
```

Chaque fichier passé met à jour `docs/progress/verification/explore-last.json`, à commiter si on l'a passé (le conflit de fusion
qu'il causait à chaque lot n'a plus lieu d'être). Le tableau de bord
le montre (vue *Proofs & Graphs*), et la session suivante sait ainsi ce qui a été prouvé, sur quelle révision.

**La preuve vaut pour un code exact (9 déc. 2026).** Chaque résultat garde l'empreinte (sha1) des fichiers que
l'explorateur lit : ceux de ses gardes, son fichier, ses aides de `tests/verify/` (suivies d'import en import). Un fichier
de ces entrées changé, ajouté ou retiré : la preuve est à refaire (`staleness`, témoins dans
`tests/verify-register.test.ts`). Depuis le 28 déc. 2026 (décision de Sam, [PLAN-VERIFICATION-RAPIDE](PLAN-VERIFICATION-RAPIDE.md) D1, D4), le pre-push ne
l'exige plus : **la CI prouve**. Le site attend les explorateurs que le changement touche depuis la dernière mise en ligne
(`scripts/gate.ts` : ce qu'ils importent vraiment, ce qu'ils gardent) ; le workflow « Proofs » les passe tous sur `main`, et un
rouge y est dit à chaque push. `--coverage` écrit aussi `explore-coverage.json` : les lignes de chaque
fichier de `src/` que les explorateurs exécutent (53,7 % des lignes des 510 fichiers qu'ils chargent, le 9 déc.).

**La carte des preuves** (`src/verify/proof-map.ts`) : chaque fichier de `src/` est classé, dans cet ordre, par la garde
d'un explorateur, l'import direct d'un test unitaire, ou la plus longue entrée de la carte (e2e, données, inventaire). Ce
qui ne l'est par rien est une **dette datée** (sa raison, la preuve à écrire), comptée au cliquet (`DEBT_FILES`) : elle
peut disparaître, aucune ne peut apparaître ; une entrée morte ou une preuve renommée font échouer `--check`. Le 9 déc. :
1 113 fichiers — explorateur 531, unitaire 411, e2e 126, données 37, inventaire 2, dette 6.

**Écrire une preuve nouvelle** :

1. **Un monde.** Le vrai contrôleur dans un état de départ : `tests/verify/flight-world.ts`, `room-world.ts`, ou un
   monde propre au test.
2. **Un alphabet d'actions** par les mêmes entrées que le joueur, TARS et `__bh` : les commandes du contrôleur, les
   outils de TARS, les vrais événements du salon.
3. **Des invariants** lus sur l'état vivant, avec un identifiant cité entre guillemets (`"FORM-4:SIDE"`) : les piliers
   et les graphes renvoient à l'explorateur par cet identifiant (`proofRefIssues`).
4. **Les témoins** : le défaut injecté est vu (positif), l'état sain ne lève rien (négatif). Le run d'avant la correction
   est le premier témoin positif.
5. **Une ligne de base datée et motivée** pour ce qui reste, au cliquet : `KNOWN_*`, `*_HOLES`.
6. **Son entrée dans le registre**, et son domaine de mutation (`scripts/mutate.ts` : la fonction qu'il prouve, sa
   vérification lancée sur son fichier) — ou sa raison dans `NO_MUTATION` ; `tests/mutate.test.ts` refuse un explorateur
   sans l'un ni l'autre.

Pièges déjà rencontrés :

- un état partagé entre fichiers (`fleet.config`, `fleet.free`) fausse l'explorateur suivant : `resetFlights` ;
- un monde refait des milliers de fois ne doit rien laisser derrière lui (écouteurs, minuteries, `BroadcastChannel` jamais
  fermé) : l'explorateur du son montait à 8 Go et a fait tuer toute la suite en CI (code 143, aucun test en échec, 23 déc.) ;
  sa mémoire se lit par `/usr/bin/time -l bun test <fichier>` avant de pousser un explorateur nouveau ;
- un mutant « tué » parce qu'il boucle sans fin n'est vu par aucun test, et il remplit la mémoire du runner (`sound`, 23 déc.) : borner la
  boucle dans le code, puis écrire le test qui voit le défaut ;
- un contrôleur de test est construit sans écran : `headless = false` pour ce qui le demande ;
- une loi partagée (`formationStep`, employée aussi par le ravitaillement) se change pour tous ses appelants : le
  `check:explore` complet l'a montré le 9 déc.

**Puis les gardes et le graphe** :

```bash
bun scripts/ui-graph.ts --check
bun scripts/sim-graph.ts --check
bun test tests/ui-graph.test.ts tests/ui-graph-target.test.ts tests/sim-graph.test.ts
bun run check
```
- Si une surface UI ou un parcours majeur a changé : exécuter `bun run e2e ui-graph-census` (≈ 30 s, 9 étapes, 34 surfaces, 0 erreur JS exigé).
- Consigner l'avancée et le niveau de preuve exact dans [progress-to-destination.md](../progress-to-destination.md).

---

## 5. Taxonomie et assainissement des tests & E2E

Le dépôt compte aujourd'hui **693 fichiers E2E** (`tests/e2e/*.e2e.test.ts`) et **656 fichiers de tests unitaires** (`tests/*.test.ts`). Une part importante des fichiers E2E sont en réalité des outils de capture vidéo (~37), des bancs/sondes de mesure (~44) ou des tests temporaires de jalons passés (~32).

### 5.1 Les 5 classes cibles (classification obligatoire)

| Classe | Emplacement cible | Rôle | Critère Pass / Fail |
|---|---|---|---|
| **`gate`** | `tests/e2e/` (tag `@class: gate`) | Suite socle rapide (< 5 min au total) couvrant UI, modes, vols de base, zéro régression | **Bloquant** : un échec indique un vrai bug produit |
| **`contract`** | `tests/` (unitaires) + `scripts/*-graph.ts` | Preuves formelles, graphes, model-checkers, parité TARS, schémas, physique pure | **Bloquant** (< 5 s, exécuté à chaque commit/check) |
| **`journey`** | `tests/e2e/` (tag `@class: journey`) | Parcours joueur complets (J6, cours `apprendre-*`, missions, multi-systèmes) | **Validation de jalon** : prouve l'expérience bout-en-bout |
| **`probe-perf`** | `tests/e2e/probes/` ou `scripts/probes/` | Benchmarks GPU/CPU, A/B, thermique, temps de compilation, budget mémoire | **Mesure chiffrée** (pas un test fonctionnel ordinaire) |
| **`tool-media`** | `scripts/media/` (hors `tests/e2e/`) | Films promo, captures marketing, galeries, tournages cinématiques | **Outil de production**, jamais mélangé aux tests de régression |

**Budget CPU A320, 7 décembre 2026.** Le test `a320-systems.test.ts` vérifie les sorties électriques et
hydrauliques après 6 000 pas dans la suite parallèle. Le seuil historique de **500 µs par pas** est vérifié ensuite,
dans une invocation dédiée, une fois les autres fichiers de tests terminés
(`A320_SYSTEMS_PERF=1 bun test tests/a320-systems.test.ts -t "6 000 frames"`).
Le workflow Pages applique cette séquence aux PR et aux révisions publiées. Le temps de la suite parallèle reste
informatif, car il comprend la concurrence CPU des autres fichiers.

### 5.2 Critère d'utilité d'un test (règle de tri)
Avant de conserver ou d'écrire un E2E, répondre à 3 questions :
1. **Qu'apprend-on quand il passe ?** (Quel invariant ou parcours utilisateur réel est garanti ?)
2. **Qu'apprend-on quand il échoue ?** (Le diagnostic identifie-t-il la cause sans devoir relire 500 lignes de log ?)
3. **Est-il au bon niveau de la pyramide ?** (Ce qui peut être prouvé en 5 ms par un graphe ou un test unitaire ne doit pas nécessiter 45 s de Chrome.)

Tout test obsolète (ancienne UI remplacée, jalon terminé dont le contrat est désormais couvert par un graphe ou un `gate`) est **mis à jour ou supprimé** (jamais laissé en `test.skip` permanent).

---

## 6. Le tableau de bord des preuves (vue *Proofs & Graphs*, état du 9 déc. 2026)

`bun run dashboard` (`http://localhost:4700/#proofs`) montre les preuves dans l'ordre de ce qu'elles valent ([E2E.md](E2E.md) §8
pour le détail et l'API) :

1. **Vue d'ensemble** — d'abord le comportement : les explorateurs du registre et leur dernier résultat (prouvé, à re-prouver
   parce que le changement les touche ou qu'un commit plus ancien les a prouvés, jamais lancé, en échec), la dernière preuve
   complète, ceux que le changement touche et le temps pour les prouver. Les boutons lancent `check:impact`, `check:explore`
   ou `check:proofs` ; le run se suit dans *Live*, et la vue se relit à sa fin. Ensuite les quatre niveaux de preuve comme un
   processus (explorateurs, banc de mutation, e2e contrats, gardes AST : ce que chacun prouve, sa commande, quand il tourne) et
   le chemin d'un lot jusqu'au jalon, la couverture des machines et de l'interface, les scores de mutation contre leur seuil,
   les lignes de base au cliquet et leurs entrées, les contrats e2e et les chiffres de leurs rapports.
2. **Explorateurs** — chaque explorateur, ses invariants et leur sens (lus dans son en-tête, ses déclarations, le commentaire
   où il les vérifie), ses échecs, ses gardes, ce qui a changé depuis sa preuve, le dernier score de ses domaines de
   mutation (ou pourquoi il est hors banc) ; lançable seul.

   La vue d'ensemble montre aussi la **carte des preuves** (chaque fichier de `src/` par ce qui le prouve, la couverture des
   lignes par dossier, les dettes et leur cliquet) et, pour chaque contrat e2e, **son dernier passage du banc de kerr-mini** (lancé à
   la main depuis le 30 déc. 2026, plus de nuit automatique) et combien des sept derniers ont passé (ramenées au démarrage du tableau de bord puis chaque heure).
3. **Graphes** — les machines déclarées dessinées sur leur couverture par le vrai code (arête tenue en vert, trou au cliquet en
   rouge pointillé), l'interface découpée par écran de départ, le guidage (250 paires d'états) en matrice ; un visualiseur qui
   zoome, déplace, cherche un état et passe en plein écran.
4. **Inventaire & E2E** — l'inventaire AST et les gardes textuelles (dits pour ce qu'ils sont : pas une preuve du
   comportement), les piliers, les réglages, les surfaces, les actions, les e2e par classe.

Un explorateur nouveau y apparaît dès son entrée au registre ; une machine nouvelle s'ajoute à `scripts/dashboard/behaviour.ts`
(`machineTotals`) ; un rapport de contrat nouveau, à sa liste `contracts`.

---

## 7. Commandes de référence

```bash
# Explorateur sur le VRAI code (lots V1–V4) : séquences d'actions réelles depuis six mondes (tests/verify/flight-world.ts : en
# vol, en mission de guerre, porte-avions en F-35B et F-35C, sur son pont, sur la piste), invariants FLT-1..6 lus sur l'état vivant, raffinement de
# la machine déclarée du guidage (src/verify/machines/guidance.ts — chaque pas réel est une de ses arêtes), les ordres qui doivent
# s'engager dans chaque monde, ligne de base datée (vide) et témoins positifs par mutation du code.
# Depuis le 9 déc. 2026 (soir) : 33 explorateurs (registre src/verify/explorers.ts), 152 tests, 11 min sur les 8 cœurs du M1 Max
# (26 min l'un après l'autre ; flight-explore coupé en deux : le test principal 587 s, ses ordres et témoins dans
# flight-orders-explore 271 s, leur bibliothèque commune flight-explore-lib.ts) ; le résultat
# de chaque fichier gardé dans docs/progress/verification/explore-last.json (scripts/explore.ts, rapport JUnit de bun test)
bun run check:explore
bun run check:impact                          # ceux que le changement touche (leurs gardes)
bun scripts/explore.ts formation-explore aar-law   # des explorateurs nommés ; --plan : ce qui tournerait, et son temps
# (dont, depuis V5 : la touche Escape sur le vrai ui/keys.ts et le vrai WindowManager — UI-ESC-1..5 : Escape ferme la surface au
#  premier plan, une à la fois, la pile est exactement les surfaces ouvertes, l'outil intérieur d'abord ; machine
#  src/verify/machines/escape.ts construite depuis ESCAPE_RULES — ~0,3 s, 246 états à la profondeur 6)
EXPLORE_DEPTH=6 bun test tests/verify/ui-escape.test.ts
EXPLORE_DEPTH=3 bun test tests/verify/flight-explore.test.ts -t baseline   # plus profond, les six mondes
# (16 déc. 2026, PLAN-REGLAGES-MACHINES B1 : les clés de noyau du traceur que le joueur atteint — tests/verify/keys-explore.test.ts, monde
#  tests/verify/key-world.ts : réglages des scènes, corps, météo, featuresOf du renderer, conditions de writeParams, composeKernelKey.
#  Depuis le titre du premier lancement, chaque état jugé dans toutes ses vues (météo, aurores, nuit, éclipse, piste), deux appareils
#  (indice raster ou non) : 624 états, exploration close, 160 clés de parcours (107 noyaux) + 1 140 par les réglages du trou noir ;
#  KEY-1…5 avec leurs témoins ; la liste générée src/load/reachable-keys.ts tenue — ~6 s. Domaine de mutation kernel-keys.)
bun test tests/verify/keys-explore.test.ts
bun scripts/reachable-keys.ts --check          # la liste générée à jour (--write la régénère)
# (23 déc. 2026 : le son — tests/verify/sound-explore.test.ts, le vrai moteur, le directeur, la table de mixage, le registre des
#  alarmes, les voix et l'ordinateur de bord sur un graphe Web Audio factice (fake-audio.ts) ; toutes les suites de trois actions
#  parmi 28 (3 275 états, 9 716 transitions), SND-1…7 (src/verify/sound-invariants.ts) et neuf témoins ; ~35 s, 0,5 Go. Domaine sound.)
bun test tests/verify/sound-explore.test.ts    # SOUND_DEPTH=2 : ~10 s ; SOUND_SAY=1 écrit les contre-exemples

# Le banc de mutation (V4, décision D3) : prouve les preuves. Chaque mutant = le vrai code avec un défaut qu'une régression
# pourrait apporter, écrit dans une copie de l'arbre ; la vérification du domaine doit échouer. Score par domaine, prouvé à 90 %, jamais sous son plancher (28 déc. 2026 : floors-mutation.json, relevé par --fetch),
# écrit dans docs/progress/verification/mutation-<domaine>.json et affiché par check:proofs et l'onglet Preuves du Dashboard.
# La nuit en CI (.github/workflows/mutation.yml, 03:15 UTC, un job par domaine : `mutate.ts --ids`) ; jamais en pre-push.
# Un domaine trop long pour un job de 350 min est partagé (`shards` : drone 5, aar-law 3 — 27 déc.) : chaque part juge un mutant
# sur n (`--shard i/n`), le job « score » les rassemble (`--merge`) et refuse de noter si un mutant n'a été jugé par aucune.
# Un domaine marqué `covered` (hélicoptères, 27 déc. 2026) ne lance sur chaque mutant que les tests qui passent par sa ligne, les plus
# courts d'abord : la vérification passe une fois sur le code sain, sa couverture lue ligne à ligne, un long explorateur découpé test
# par test ; un mutant qui boucle sans fin est arrêté au temps de son test. Mêmes 206 verdicts que l'ancien banc sur la partie 1 du
# domaine. Pas pour un domaine dont les tests lisent le code comme un texte ou le lancent dans un autre processus : aucune ligne n'y
# est comptée. Avant de marquer un domaine, comparer ses verdicts des deux façons.
# La couverture de Bun compte parfois 0 sur une ligne exécutée (30 déc. 2026 : `heli/systems.ts:503`, un voyant qu'un test voit s'allumer) :
# un mutant n'est dit survivant qu'après tous les tests qui chargent son fichier, ceux de sa ligne d'abord.
# Après avoir AJOUTÉ des tests : `--survivors` ne rejuge que les survivants du dernier score (refusé si src/ a bougé ou si un test a
# perdu une ligne).
# Un mutant sans effet (`equivalent`) se nomme par le texte de son code et sa raison, jamais par un numéro de ligne : le code bouge, et
# la raison perdue rendait son mutant aux survivants (30 déc. 2026 : 13 raisons perdues, dont 5 des 27 survivants du drone). « … #2 »
# nomme le deuxième du même texte. `tests/mutate.test.ts` refuse une raison qui ne nomme plus aucun mutant ; le banc la dit aussi.
# La copie du banc relie tout ce que contient la racine du dépôt, sauf ce qu'elle nomme (`LEFT_OUT`) : jusqu'au 30 déc. 2026 elle
# n'emportait que des dossiers nommés, `devices/` manquait, et la vérification du pupitre échouait sur le code sain, sans score ni alerte.
# Le résumé de la nuit (`--night <dossier des scores>`, dernier pas du job « score ») nomme tous les domaines sous leur seuil ou leur
# plancher, et ceux qui n'ont pas de score ; le message du pre-push les reprend.
# Un domaine lent commence par un test de règles, une question par ligne du code, en une seconde (30 déc. 2026 : `held-rules`, `craft-taken`,
# `ascent-rules`, `orbiter-rules`) : il voit la plupart des mutants, les vols longs ne jugent que le reste.
# Un choix de tests par leur nom (`-t`) qui ne nomme plus aucun test est refusé par `tests/mutate.test.ts`.
# Depuis le 9 déc. 2026 : 21 domaines, un par explorateur (ou sa raison : NO_MUTATION) ; le score de chacun sur sa carte.
bun scripts/mutate.ts --domain guidance        # 93 mutants, ~8 min sur le M1 Max (4 copies) ; prouvé à 92,5 % le 8 déc.
bun scripts/mutate.ts --domain escape          # la touche Escape (V5c) : 36 mutants, ~1 min ; 100 % le 8 déc.
bun scripts/mutate.ts --domain kernel-keys     # les clés atteignables et le premier lancement (B1, B4) : 35 mutants (+ 1 équivalent), ~2 min ; 100 % le 16 déc.
bun scripts/mutate.ts --domain sound           # une seule sortie, muet, alarmes nommées : 185 mutants ; score dans mutation-sound.json (23 déc.)
bun scripts/mutate.ts --domain heli --survivors --jobs 7    # les hélicoptères : 822 mutants ; les survivants seuls après des tests ajoutés
bun test tests/ui-graph-measured.test.ts       # le graphe de l'interface tenu aux mesures de ui-explore (V5d) — < 1 s
bun scripts/mutate.ts --base origin/main       # les mutants des lignes changées par le lot, dans tous les domaines ; 1 si l'un survit
bun scripts/mutate.ts --list                   # les mutants seulement
# Les contrats e2e, lancés à la main sur kerr-mini (plus de nuit automatique depuis le 30 déc. 2026, E2E.md) ; leurs passages ramenés ici :
bun scripts/nightly-bench.ts fetch             # → docs/progress/verification/nightly-contracts.jsonl, remote-results/nightly-mini/
# L'interface dans la vraie page (V5c) : chaque surface de __bh.ui, Escape réel, paires, modes — kerr-mini, ~3 min
bun scripts/remote.ts run --name ui-explore -- E2E=1 bun test tests/e2e/ui-explore.e2e.test.ts --timeout 600000
bun scripts/mutate.ts --only may: --keep       # un sous-ensemble, la copie gardée pour rejouer un survivant
# Une machine déclarée : src/verify/machine.ts defineMachine (D2) — .problems() (bien formée), .mermaid() (son graphe)

# Suite unifiée des 5 preuves formelles (< 200 ms, exécutée aussi dans `bun run check` et pre-push)
bun run check:proofs

# Sélecteur d'impact automatique à partir du diff git
bun scripts/proof-impact.ts

# Audit & taxonomie des 693 E2E
bun scripts/e2e-taxonomy.ts

# Suites unitaires de preuves (inclut model-checkers 3 738 + 672 états + témoins règle 3)
bun test tests/ui-graph.test.ts tests/ui-graph-target.test.ts tests/sim-graph.test.ts tests/settings-graph.test.ts tests/actions-graph.test.ts

# Recensement E2E Chrome réel (34 surfaces, 9 étapes, 0 erreur JS)
bun run e2e ui-graph-census

# Vérification complète avant push (biome + tsc + 96 WGSL + 5 preuves formelles)
bun run check && bun test
```

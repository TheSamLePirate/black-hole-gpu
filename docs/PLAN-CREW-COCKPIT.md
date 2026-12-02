# Plan — Crew, l'interface secondaire complète (tablettes, poste de pilotage)

Date : **2 décembre 2026**. Base : `main` après W10 du [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md).
**Statut : validé par Sam le 2 déc. 2026 (§4) — mode normal ; commencé après W13/W14 du mode Guerre. CK1 à CK6 faits (2 déc.) ; CK7 « plus tard ».**

## 1. La demande de Sam (2 déc. 2026, pendant W10)

> « Crew doit être capable de tout faire, sauf le manche. »
> « Dans Crew, chaque fonction de la roue, réglage avions, flotte, dans des super UI AAA. »
> « Je veux que Crew puisse être totalement une interface secondaire (voire tertiaire, vu que j'ai plusieurs tablettes) pour
> avoir un contrôle et une UI/UX parfaits pour tous les systèmes de vol, adaptés à chaque situation et chaque avion/vaisseau.
> La seule restriction, c'est qu'on n'a pas le rendu 3D de la vue, mais sinon je veux pouvoir tout faire (vol, commandes,
> autopilotes, plans…) depuis Crew, AAA. Plus tard, dans Crew, on ajoutera chaque commande du cockpit de l'A320 afin de
> pouvoir refaire un "vrai" cockpit avec des tablettes. »
> « Quand je dis sans rendu 3D, c'est surtout sans la vue du jeu, mais on peut se permettre un peu de rendu 3D si besoin. »

**Conséquence sur le contrat de Crew.** Le plan [PLAN-CREW-ACTIONS](PLAN-CREW-ACTIONS.md) (18 oct.) excluait le manche, la
manette, le monde et la session (missions, porte-avions…). W10 a déjà levé, sur décision de Sam, l'exclusion des missions, des
porte-avions et des réglages d'avion (`tool.run`, `set.aircraft`). La phrase « tout faire (vol…) » **pose une question
ouverte** : les commandes de vol directes (manche, palonnier, manette, postcombustion) depuis une tablette. Elle est tranchée
en §4 (question 1) avant le lot qui les toucherait ; d'ici là, la liste `NEVER` (src/net/crewcmd.ts) reste en vigueur.

## 2. Ce qui existe (W10, 2 déc.)

- **Transport et exécution** : `crew-cmd` / `crew-ack` (`src/net/crewcmd.ts`), exécutés chez le pilote par les fonctions des
  outils de TARS (`src/ui/crew-exec.ts`) ; 50 actes nommés (configuration, navigation, autopilote, approche, vaisseau, systèmes,
  armes), plus `tool.run` (18 outils du jeu, liste `CREW_TOOLS`), `wheel.run` (la roue du pilote, sa place et son libellé
  vérifiés) et `set.aircraft` (34 réglages F-35, A320, ailiers).
- **Console** (`src/crew/`) : 13 vues pour l'avion — dont la vue **Commande** (roue, flotte, avion, outils ; `src/crew/command.ts`)
  —, 13 pour le vaisseau, le MCP, l'armement, le calculateur de vol, l'OBC, la radio, les postes au sol et à bord.
- **Données** : l'instantané `instruments` (4 Hz) et l'image tactique ; à la demande, les catalogues `crew-tools`, `crew-wheel`,
  `crew-settings`, `crew-fleet`.

## 3. Les lots proposés

Chaque lot : une responsabilité nommée, ses écrans AAA (thème Crew, tactile, tablette d'abord, 60 images/s de l'interface),
son e2e en cadre Crew (clics réels — `tests/e2e/lib/crew.ts`) avec captures montrées à Sam, CREW.md et BH-API tenus.

| Lot | Contenu | Preuve attendue |
|---|---|---|
| **CK1 — Plusieurs tablettes, un poste** | Chaque console choisit son **poste** (pilote 2, navigateur, systèmes, armes, flotte, radio) et garde ses vues ; disposition par appareil et par phase de vol (sol, décollage, croisière, combat, approche) proposée automatiquement, modifiable, mémorisée par tablette ; reprise après coupure | e2e trois consoles sur un pilote, chacune son poste, sans conflit d'ordres |
| **CK2 — Autopilotes et plans AAA** | FCU/MCP complets (F-35 et A320 : chaque mode, chaque bouton, chaque présélection), plan de vol éditable au doigt sur la carte (points, contraintes, procédures, ILS), approche et attente ; tout ce que le pilote voit dans son PCD/ND | e2e : plan créé et volé, ILS armé, depuis la tablette seule |
| **CK3 — Systèmes par appareil** | Pages systèmes vivantes (carburant, moteurs, hydraulique, électrique, dégâts par zones, pannes et checklists) — F-35, A320, Ranger/Lander/Endurance ; actions des checklists | e2e : une panne traitée de bout en bout depuis Crew |
| **CK4 — Combat et flotte** | Armement (radar, verrouillage, tir, leurres, JDAM, JSM) en interface tactique ; flotte sur carte (ordres au doigt, plans de chaque membre, interceptions, ravitaillement, incarnation) | e2e : une interception et un ravitaillement commandés depuis Crew |
| **CK5 — Le vol depuis la tablette, sauf le manche** (Sam, 2 déc.) | Manette des gaz, postcombustion, aérofreins, volets, train, trims et modes de vol depuis la tablette — **jamais le manche** (ni palonnier) ; latence mesurée, sécurité (un seul poste sur un levier, reprise par le pilote prioritaire) | mesure de latence bout en bout, e2e de vol aux autopilotes et à la manette |
| **CK6 — Un peu de 3D utile** | Vues 3D légères là où elles aident (attitude, formation, approche vue de profil, porte-avions), sans la vue du jeu | captures, coût mesuré sur tablette |
| **CK7 — Le cockpit A320 en tablettes** *(plus tard, demandé par Sam)* | Chaque commande du cockpit de l'A320 (overhead, FCU, EFIS, ECAM, MCDU, piédestal) sur des tablettes disposées comme un vrai poste ; états synchronisés avec le cockpit 3D | e2e : un vol complet commandé depuis les tablettes |

## 3 bis. Journal

- **CK1 (2 déc.)** — les postes d'un avion (`src/crew/post.ts` : copilote, navigateur, systèmes, armes — WSO —, chef de patrouille
  — LEAD —, radio — COMM ; trois postes à bord ajoutés à `station.ts`), leurs vues dans leur ordre, la phase de vol (`phaseOf`) au
  bandeau et la vue du poste pour chaque phase ouverte d'elle-même (bouton AUTO, réglage par tablette), la reprise (poste et vue gardés
  par tablette) ; chez le pilote, les ordres de l'équipage exécutés un à la fois (défaut trouvé : deux ordres simultanés mélangeaient
  leurs réponses). Vérifié : unitaires `crew-post`, `crew-station`, `crew-badge` ; e2e `crew-tablets` (nommé `crew-posts` au commit cbc6ca72, qui avait écrasé l'e2e des postes du Ranger : restauré à CK2) vert sur kerr-mini (trois consoles
  WSO, NAV, LEAD ; au combat WSO et LEAD sur la mission aérienne, NAV sur la carte ; trois ordres simultanés faits et chacun sa réponse ;
  le WSO rechargé revenu sur sa vue radar). Limites : la disposition n'est pas encore « proposée » par appareil au-delà de l'avion (les
  vaisseaux gardent leurs postes K5) ; une tablette ne voit pas encore quels postes tiennent les autres.

- **CK2 (2 déc.)** — **le FCU complet de l'A320 sur la tablette** (`controller/fcu-acts.ts`, ordre `ap.fcu`, bloc `fcu` de
  l'instantané) : la FMA en tête (poussée, vertical et latéral engagés et armés, approche, AP/FD/A/THR), les quatre boutons tournés
  (présélection), poussés (géré) et tirés (sélecté), AP1, AP2, A/THR, LOC, APPR, EXPED, SPD/MACH, TRK-FPA, pas de l'altitude, FD1, FD2 ;
  les mêmes appels au FMGC que le FCU du cockpit 3D, et TARS (`jet_autopilot` `fcu*`, valeur en SI). Le bandeau du PFD de la tablette
  lit la FMA de l'A320 (il lisait les modes du F-35). Le panneau d'autopilote est aussi sous le ND et l'approche ; l'attente sur un
  point du plan (F-35). Le F-35 avait déjà sa page AP entière dans Crew (MCP de PLAN-CREW-ACTIONS A3 : AP, A/THR, LNAV, VNAV, les
  sélecteurs, ILS, orbite, attente, suivi de terrain, remise de gaz), et le plan au doigt (A2 : ajouter, glisser, direct, contraintes,
  supprimer, procédures). Vérifié : unitaires `crew-fcu` (3, sur le banc de vol de l'A320), `crew`, `tars-tools`, gardes e2e ; **e2e
  `crew-fcu-plan` vert deux fois sur kerr-mini** — depuis la tablette seule, par vrais clics : AP1, A/THR, ALT présélectée et tirée
  (OP DES), plan fait et HDG poussé (NAV, le cap rejoint la branche : 31° → 10°), approche LFPO choisie et APPR armé (LOC, G/S) ;
  captures `docs/progress/crew/ck2-*.jpg`. Corrigé en passant : CK1 avait écrasé l'e2e `crew-posts` (les postes du Ranger) — restauré,
  celui de CK1 renommé `crew-tablets`. Limites : l'attente de l'A320 reste celle de son MCDU (la réponse du pilote le dit) ; le
  MCDU lui-même est CK7 ; coût du panneau non mesuré (DOM, 4 Hz).

- **CK3 (2 déc.)** — **les systèmes d'un avion sur la tablette** : le panneau Systèmes sous le synoptique (`controller/jsys-acts.ts`,
  bloc `jsys`). Il montre l'ECAM de l'A320 (voyants maîtres, E/WD, mémos, CLR/RCL/STS/EMER CANC, STATUS, pannes) et donne à chaque
  ligne de procédure faisable un bouton FAIRE (`a320/ecam-acts.ts` : la ligne lue avec son alarme, l'interrupteur du panneau supérieur
  qu'elle nomme ; les manettes au pilote). Il montre aussi les dégâts par zone et l'extincteur (F-35, A320). Le synoptique a les cartes
  de l'A320 : deux moteurs, hydraulique, électrique. TARS a l'outil `ecam`. Les vaisseaux avaient déjà leurs pannes et checklists
  (K6). Vérifié : unitaires `crew-ecam` (3, dont un feu moteur éteint sur le banc de vol de l'A320 par le chemin de l'équipage),
  `crew`, `tars-tools`, gardes e2e ; **e2e `crew-ecam-fire` vert sur kerr-mini**. Le feu du moteur 1 y est traité depuis la tablette
  du mécanicien par vrais clics (ENG MASTER 1, FIRE P/B, AGENT 1), le feu s'éteint, l'alarme quitte les deux ECAM, et STATUS
  s'affiche. Captures `docs/progress/crew/ck3-*.jpg`. Trois défauts trouvés en route et corrigés :
  - Le bouton visé par son rang : la liste se décale quand une ligne est faite, et l'appui tombait sur une autre ligne. Il est
    maintenant repéré par le texte de sa ligne.
  - Une condition « •IF FIRE AFTER 23 S: » prise pour le titre : l'agent 2 n'avait plus de bouton.
  - Un bouton-poussoir relâché au bout de 400 ms de temps réel : l'appui se perdait si la simulation ne tournait pas. Il est relâché
    après la première image des systèmes, y compris pour l'extincteur existant.
  Limites :
  - le chemin de l'agent 2 n'est vérifié qu'en unitaire (l'agent 1 éteint le feu neuf fois sur dix) ;
  - l'extincteur du F-35 depuis la tablette n'a pas d'e2e ;
  - les autres pages SD (bleed, pressurisation, portes, commandes de vol) ne sont pas sur la tablette ;
  - le panneau occupe une grande part de la vue Systèmes ;
  - coût non mesuré.

- **CK4 (2 déc.)** — **la flotte sur la carte de la tablette** :
  - la carte et la Mission aérienne dessinent chaque membre, son ordre et la cible donnée (`crew/draw/fleet.ts` ; `ui/crew-exec.ts`
    `crewFleet` porte désormais `path` et `tgt`) ;
  - ordres au doigt : un membre touché (formation, attente, orbite ici, atterrir, suivre mon plan, la cible du pilote, prendre en
    main), un point touché (envoyer un membre), une piste hostile touchée (la donner à un F-35 de la flotte) ;
  - l'interception et le ravitailleur existaient (menu des contacts, panneau AAR) et sont maintenant vérifiés de bout en bout depuis
    la tablette.
  Vérifié : unitaire `crew-fleet-map` ; **e2e `crew-fleet-map` vert sur kerr-mini**. Depuis la tablette LEAD, par vrais clics dans
  les menus (ouverts comme un toucher les ouvre) : Deux en orbite, Trois envoyé à un point, SUPPLY TRUCK 1 donné à Deux, un A320
  ajouté puis intercepté par le F-35 du pilote, le ravitailleur TEXACO 11 appelé. Captures `docs/progress/crew/ck4-*.jpg`.
  Limites :
  - les menus sont ouverts par l'appel du toucher (`views.onContact`, `onGround`), pas par un toucher réel du canevas ;
  - au zoom 8 de la Mission aérienne, les étiquettes se chevauchent près de l'avion ;
  - il n'y a pas encore de plan de vol par membre édité au doigt (seulement « suivre mon plan ») ;
  - le coût n'est pas mesuré.

- **CK5 (2 déc.)** — **la manette depuis la tablette, jamais le manche** :
  - l'ordre `fly.lever` (position, postcombustion du F-35), la conversion STOVL (`cfg.stovl`) et le bloc MANETTE (F-35 : glissière,
    ±5 %, PC, STOVL ; A320 : IDLE, CL, FLX/MCT, TOGA) ;
  - `throttle` retiré de `NEVER` ; le manche, le palonnier et les touches y restent ;
  - la sécurité (`net/lever-guard.ts`) : un seul poste à la fois (10 s), le pilote d'abord (manette bougée par lui : équipage refusé
    5 s).
  Vérifié :
  - unitaire `crew-lever` ;
  - **e2e `crew-lever` vert sur kerr-mini**, avec dix appuis réels chronométrés : médiane 149 ms jusqu'à la manette du pilote (95ᵉ
    centile 247 ms), aller-retour médiane 478 ms. Les deux autres passages propres donnent 150 et 144 ms ;
  - dans le même e2e : l'A/THR coupée par la manette, Ben refusé (manette tenue par Ana), Ana refusée après la touche X du pilote puis
    acceptée, la PC allumée et éteinte, le STOVL refusé à 240 m/s.
  Captures `docs/progress/crew/ck5-*.jpg`. Les vols aux autopilotes depuis la tablette sont ceux de CK2.
  Limites :
  - la latence est mesurée sur une seule machine (tablettes en cadres de la page du jeu, réseau local de la salle) ; une vraie
    tablette en Wi-Fi n'est pas mesurée ;
  - la reprise par le pilote n'est détectée qu'au prochain ordre de l'équipage ;
  - pas de trims (les commandes électriques trimment seules).

- **CK6 (2 déc.)** — **la vue 3D légère** (`crew/draw/view3d.ts`, vue `v3d` du profil avion, aux postes copilote et LEAD), avec trois
  cadrages : attitude (anneau d'horizon), formation (cadrée sur l'écart des membres), approche (vue de côté, hauteurs ×4). Elle est
  dessinée au canevas, sans la vue du jeu.
  Vérifié : **e2e `crew-3d` vert sur kerr-mini**, avec l'avion en virage, deux ailiers et l'approche de Hyères choisie depuis la
  tablette. Coût mesuré sur environ 110 images par cadrage : médiane 0,1 ms, 95ᵉ centile 0,2 à 0,3 ms, maximum 0,9 ms. La résolution
  du chronomètre du navigateur est de 0,1 ms. Planche `docs/progress/crew/ck6-vue-3d.jpg`.
  Quatre défauts vus sur les captures et corrigés :
  - en formation, la caméra était trop loin ;
  - les noms des ailiers se chevauchaient ;
  - en approche, la vue en plongée faisait passer le relief lointain au-dessus de la pente ;
  - la silhouette en fil de fer se lisait mal.
  Limites :
  - pas de porte-avions dans la vue (aucune donnée de pont dans l'instantané) ;
  - les ailiers sont dessinés au cap du pilote (les lignes de flotte ne portent pas le leur) ;
  - le coût est mesuré sur kerr-mini, pas sur une vraie tablette.

## 4. Décisions de Sam (2 déc. 2026)

| Question | Décision |
|---|---|
| Le vol depuis Crew | **« Tout sauf le manche »** : la manette et les autres commandes de vol oui (CK5), le manche jamais — `NEVER` perd `throttle` au lot CK5, garde le manche (`stick`, `pitch`, `roll`, `yaw`) |
| Ordre | **Après W11, W12 et W13** du mode Guerre, « afin de tout inclure » |
| Mode de travail | **Normal** |

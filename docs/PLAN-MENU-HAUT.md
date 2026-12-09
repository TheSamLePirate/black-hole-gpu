# Plan — le menu du haut réorganisé (9 déc. 2026)

**État en tête** : plan écrit le 9 déc. 2026, **mode normal**. **MH1 à MH5 faits** (9 déc.) ; les questions ouvertes attendent Sam. Le code fait foi.

## 1. D'où il part

La carte mesurée du menu du haut a été prise dans la vraie page :
- `tests/e2e/topbar-map.e2e.test.ts` : 3 appareils × 4 modes × 2 largeurs, 266 clics réels ;
- `tests/e2e/topbar-states.e2e.test.ts` : 12 autres états du jeu ;
- les deux mesures sont condensées dans `docs/progress/verification/topbar-map.json` et `topbar-states.json` ;
- le graphe de l'interface leur est tenu par `tests/topbar-measured.test.ts`.

Elle a relevé 14 constats ([PLAN-VERIFICATION-REELLE](PLAN-VERIFICATION-REELLE.md) §5 terdecies, lots 5 et 6). Sam a tranché
huit décisions, M1 à M8 (même document, §6) :

| | Décision | Constats |
|---|---|---|
| M1 | Un groupe par appareil (puces avion pour les avions, horloges, SAS, tenue et autopilote pour les vaisseaux ; choix de l'appareil partout) | 3 |
| M2 | Squelette fixe : TARS · modes · heure · caméra \| groupe du mode \| Monde ▾ · Image ▾ · Son \| Réglages · Aide | 4, 8, 9, 13 |
| M3 | Couches : fenêtres < barre et ses menus < modales | 2, 6 |
| M4 | Par famille d'états : écrans pleins → barre cachée avec sa poignée ; menus → barre grisée et inactive ; vues de travail → barre active | 11, 12, 14 |
| M5 | Capture : Escape cache la fenêtre, le rendu continue, une puce « Rendu % · ✕ » dans la barre, reprise automatique à la fin | 1 |
| M6 | Une entrée qui ne peut pas servir est cachée, dans les menus seulement (le squelette ne bouge pas) | 5 |
| M7 | « Masquer l'interface » dans Image ▾, et une touche qui ne vole pas | 10 |
| M8 | Téléphone : squelette compact, une seule rangée | 13 |

## 2. La règle de chaque lot

- **Une responsabilité.** `src/ui/topbar.ts` possède la barre et son squelette. Les menus déroulants sont les siens. Le
  contenu du groupe du mode vient de l'appareil (le HUD de vol en fournit les puces).
- **Le graphe dit vrai dans le même lot.** On modifie `src/ui/graph/current.ts` (entrées, `topbarStates`), puis on
  **remesure** : `bun run e2e topbar-map` et `bun run e2e topbar-states`, suivis de `bun scripts/topbar-map.ts`.
  `tests/topbar-measured.test.ts` doit rester vert. Une règle nouvelle reçoit un invariant du graphe (INV-*) avec son
  témoin positif.
- **TARS et `__bh` suivent.** Toute entrée déplacée garde son chemin d'automatisation (INV-10). `docs/BH-API.md` et
  `docs/MENUS.md` sont tenus dans le même lot.
- **Montré à Sam** : captures avant et après, sur les mêmes états.

## 3. Lots

### MH1 — les couches et les familles d'états (M3, M4)

- Une couche réservée à la barre et à ses menus entre la bande des fenêtres et les modales : WindowManager 40–47, barre et
  menus 48–49, modales 50. Fini le ⋯ sous une fenêtre.
- Réglages grisés comme la pause. La vue aéroport cache la barre et montre sa poignée, au lieu de laisser une barre
  invisible et cliquable. Le studio fait de même.
- Bug à corriger : `body.jet-hud` reste posé après la vue aéroport.
- Preuve : `topbarStates` révisés (aéroport : `hidden` et `handle` ; réglages : `dimmed`) et remesurés ; un invariant
  « menu de la barre au-dessus de toute fenêtre », mesuré en ouvrant ⋯ par-dessus une fenêtre au premier plan.

**Fait (9 déc. 2026).**
- Une seule autorité des couches, `src/ui/layers.ts`, lue par le WindowManager, les jetons CSS et les tiers du graphe :
  - fenêtres en 40–47 ;
  - barre et poignée en 48 ;
  - menus de la barre (⋯ et menu de l'heure) en 49 ;
  - modales en 50.
- Le panneau caméra (`#cam-pop`) reste une fenêtre : le WindowManager le passe au premier plan.
- Les familles d'états sont calculées par `barFamily` et publiées sur `body[data-bar-family]`. Chaque famille a une seule
  règle CSS ; les règles éparses du titre, du rejeu et de la pause sont retirées.
- Choix fait en cours de lot, à confirmer par Sam : sur un écran plein, la poignée passe au-dessus (couche 59) et ne
  contient que TARS. Un clic ouvre TARS ; la barre revient avec le jeu. Si le clic ramenait la barre, elle passerait
  sous le titre ou par-dessus les modales.
- Constat corrigé : `jet-hud` après la vue aéroport n'est pas un reste. La caméra libre suit encore le dernier avion
  filmé (`airportStop` garde le spectateur), et c'est son HUD qui s'affiche.
- Preuves :
  - `tests/ui-layers.test.ts` vérifie les jetons et les règles CSS, le vrai WindowManager poussé 200 fois au premier
    plan, l'ordre des tiers et les familles, avec témoins positifs et négatifs ;
  - l'e2e `topbar-states`, test 3, vérifie la règle de chaque famille dans la vraie page (3/3, stable sur deux passages) ;
  - dans `topbar-map`, une entrée de ⋯ sous une fenêtre est désormais une erreur ;
  - `tests/topbar-measured.test.ts` compare la famille et la poignée atteignable.
- Leçon de mesure : pendant la View Transition d'un menu (`ui/menu/router.ts`), le `::view-transition` du navigateur
  couvre la page et tout point touche `<html>`. La mesure attend donc la fin de la transition (vu après la fermeture du
  titre).

### MH2 — Capture et masquer l'interface (M5, M7)

- Capture : Escape cache la fenêtre ; une puce « Rendu % · ✕ » dans le squelette ; à la fin, l'image est enregistrée et le
  jeu reprend tout seul.
- « Masquer l'interface » : une entrée de menu et une touche qui ne vole pas, à choisir parmi les touches libres
  (`src/input/keymap.ts`) et à déclarer dans les raccourcis.
- Preuve : `topbar-map` relève « render:held » à 0 ; `topbar-states` « interface-hidden » entré en vol.

**Fait (9 déc. 2026).**
- **Capture** :
  - `renderdialog.ts` publie l'état du rendu (`onProgress`).
  - La puce « Rendu n % · ✕ » se place dans un emplacement d'état du squelette, `topBar.statusSlot`. Un clic sur la puce
    rouvre la fenêtre ; ✕ arrête le rendu.
  - Une capture convergée et sa fenêtre fermée : le PNG est enregistré, puis le jeu reprend seul (`finishCapture`).
- **Masquer l'interface** :
  - ⇧H, dans la couche système, ne pilote rien ; H reste au RCS (sans Maj).
  - F9, proposé par Sam, est déjà le chargement rapide : ⇧H retenu.
  - L'entrée `btn-hide` est dans ⋯ jusqu'à Image ▾ (MH3). TARS a la même action : `interface { ui }`.
- **Graphe** :
  - nouvel emplacement `status` ;
  - nouveau champ `shownWhen`, pour une entrée présente seulement pendant qu'une chose tourne, prouvée par son e2e et hors
    du budget INV-13 au repos ;
  - nouvelles entrées `tb-render-open`, `tb-render-stop` et `tb-hide-ui` ;
  - l'état « interface cachée » n'est plus refusé.
- **Preuves** :
  - e2e `topbar-capture` 4/4 : puce à 9 %, reprise seule 3,8 s après Escape, PNG relevé, ✕, ⇧H en vol ;
  - e2e `topbar-states` 3/3 ;
  - e2e `topbar-map`, dont le constat « render-held » est devenu une erreur.
  - Mesures (M1 Max, headless, 9 déc.) :
    - `topbar-capture` 5/5 : la puce affiche 9 % ; le jeu reprend seul 3,8 s après Escape. Sur le F-35 piloté (posé sur sa piste), le rendu
      converge en 71,5 s, la puce passe à « Render ✔ », le PNG est enregistré et le jeu reprend 0,5 s après Escape.
    - `topbar-map` 4/4, sans constat restant.
- **Expliqué (relevé de la carte, MH3)** : dans `topbar-map`, la première capture du F-35 et de l'A320 en mode vaisseau
  tournait encore 5 s après Escape. Le rendu n'avait pas convergé : 31 % et 4 % quand la carte a cessé d'attendre, après
  60 s (`done: false`). Il continuait donc, avec sa puce, comme le veut M5 : ce n'est pas un défaut.

### MH3 — le squelette et les menus Monde, Image, Son (M2, M6)

- La barre fixe de M2 ; Monde ▾ et Image ▾ comme menus de la barre, à la couche de MH1. Les entrées qui ne peuvent pas
  servir sont cachées dans les menus seulement (SIG, événements du ciel…).
- Le compteur d'images (`.fps-meter`, couche 70, en haut au centre) recouvre la poignée. On le voit sur les captures
  de MH1, titre et vue aéroport. Il trouve sa place dans le squelette.
- Plus de repli dans ⋯ selon la largeur : le budget INV-13 de 14 est tenu par construction, et les deux entrées du cliquet
  disparaissent.
- Preuve : `topbar-map` montre les mêmes éléments du squelette à 1440 et à 1024 px, dans tous les états ; INV-13 sans
  avertissement.

**Fait (9 déc. 2026).**
- **Menus nommés** : `TopBarAction.menu` range une entrée dans Monde ▾ ou Image ▾, jamais sur la barre. Un seul menu
  déroulant sert ⋯ et les deux menus, à la couche 49.
  - Monde ▾ : le lieu, la météo, les éclipses, la carte du ciel, l'atlas, les scènes, le SIG (le visualiseur en caméra
    libre, « données SIG » avec un appareil) et les événements du ciel.
  - Image ▾ : capture, rendu, multi-exposition, observatoire, trépied et « Masquer l'interface ».
- **Boutons toujours en place** : Son, Aide et Réglages ne passent plus dans ⋯ (`prio: 0`).
- **M6** : une entrée qui ne peut pas servir n'est pas dans son menu (`available`). C'est le cas du visualiseur SIG quand
  un appareil vole, et des événements du ciel hors de la Terre (`SkyEvents.canOpen`). Un menu vide dans un mode dit
  « Rien ici dans ce mode », et son bouton reste.
- **Placements choisis en cours de lot, à confirmer par Sam** : la musique, les détails (I) et la console OBC restent
  dans ⋯. « Son » reste un simple bouton, comme M2 l'écrit.
- **Mesures** :
  - mode libre : 8 entrées sur la barre, sous le budget de 14 ; son entrée du cliquet INV-13 retirée ;
  - mode vaisseau : 20 entrées, qui attendent MH4 ;
  - le choix d'appareil apparaît désormais sur l'A320, avec la place que les menus ont libérée.
- **Graphe** : nouveaux emplacements `world` et `image`, tenus par `topbar-measured`. L'entrée doit être relevée dans ce
  menu par `topbar-map`, qui note désormais le menu de chaque entrée. Deux témoins positifs sont ajoutés.
- **E2E** :
  - `app.click` ouvre le bon menu avant de cliquer une entrée ;
  - `topbar-map` compte une entrée retirée par M6 comme « non proposée » ; il est passé à 4/4 ;
  - `topbar-states` 3/3 et `topbar-capture` 5/5 ;
  - `ui-graph-census` 9/9 au second passage. Au premier, la carte « Aéroport » du titre avait été remplacée pendant
    une View Transition ; le test attend maintenant la fin de la transition.
- **Reste** : le compteur d'images recouvre toujours la poignée, et un menu Son ▾ n'est pas fait (pas décidé).

### MH4 — un groupe par appareil (M1)

- Le groupe du mode fourni par l'appareil. Les avions ont AP, A/THR, train, NAV (F-35 et A320 chacun les leurs) ; les
  vaisseaux, les horloges, le SAS, la tenue et l'autopilote. Le choix de l'appareil partout.
- Chaque puce garde un chemin TARS (INV-10) et un `data-testid`.
- Preuve : `topbar-map` avec `crafts` de chaque puce ; aucune horloge relativiste sur un avion.

**Fait (9 déc. 2026).**
- **Avions** : le groupe porte les puces AP, A/THR, TRAIN et NAV (`flighthud.ts`). Elles passent par les actions des
  touches (`act.key` : `jetSystem` ap, athr, nav ; `gear`) et s'allument quand le système est engagé.
- **Vaisseau** : il garde le type de HUD, le SAS, la tenue, l'autopilote et les horloges. Rien de cela n'apparaît sur
  un avion. Une pièce cachée par son appareil ne va ni dans la barre ni dans ⋯ (`topbar.ts`).
- **Choix d'appareil** : présent sur les trois appareils (mesuré depuis MH3).
- **Graphe** : `crafts` pour chaque puce et horloge, et quatre puces d'avion avec leur chemin TARS (`jet_autopilot`,
  `controls gear`). INV-13 compte par appareil, sans le groupe de l'heure ni les lectures.
- **Mesures** :
  - 15 entrées sur la barre pour chacun des trois appareils, une de plus que le budget de 14. La trajectoire dans la vue
    (⇧Y) et la densité du HUD n'ont pas de place dans le squelette de M2 : question pour Sam, gardée au cliquet.
  - `topbar-map` 4/4 (exécuté dans une fenêtre).
  - nouvel e2e `topbar-crafts` 3/3, en headless forcé. Sur le F-35 en vol, AP engage les tenues (6 500 m) et les
    relâche, A/THR tient 174 m/s, TRAIN bascule. Le Ranger retrouve son groupe.
- **Correction** : les e2e de MH1 à MH3 sont notés « headless » dans ce plan et dans le journal, mais la configuration
  du labo sur ce Mac était revenue à `window`. Ils ont tourné dans une fenêtre. Depuis la consigne de Sam du 9 déc.,
  les e2e d'ici sont lancés avec `E2E_HEADED=0`.

### MH5 — le téléphone (M8)

- Un squelette compact sur une rangée. Mesure par `topbar-states` (téléphone debout et couché) : une seule rangée, entrées
  atteignables.

**Fait (9 déc. 2026).**
- **Une rangée** : sur un écran tactile (`body.mobile`), la barre ne passe plus jamais sur deux rangées (`topbar.ts`,
  `style.css`). Ce qui ne tient pas va dans ⋯.
- **Ce qui cède, dans l'ordre** : les pièces du mode d'abord (horloges, trajectoire, appareil, densité du HUD, puces,
  planificateur ; la densité et le planificateur étaient fixes, ils sont devenus des pièces comme la trajectoire). Puis,
  sur téléphone seulement, deux pièces fixes du squelette (`narrowPrio`) : le Son (le téléphone a ses boutons) et l'aide
  clavier.
- **Le temps debout** : la barre ne garde que lecture/pause ; la date et l'heure, dont la fenêtre porte aussi
  l'accélération du temps, passent dans ⋯ (`yieldOnPhone`) au lieu de disparaître. L'enregistrement direct reste absent
  des écrans tactiles, comme avant MH5.
- **Groupes vides** : un groupe dont toutes les pièces sont parties dans ⋯ ne laisse ni marge ni séparateur
  (`tb-vacant`). La barre se recale dès qu'un appareil montre ou cache une pièce (sinon un groupe resté vide pouvait
  manquer jusqu'à 3 s après un changement d'appareil). Sur téléphone, TARS et les groupes sont plus serrés.
- **Mesures** (`topbar-states`, headless, ce Mac) :
  - test 4 durci : une rangée, dans l'écran, et chaque entrée montrée entière dans la barre et atteignable au doigt.
  - témoins négatifs : avant le correctif, le test échouait (debout, Son, Réglages, ⋯ et le bouton de masquage étaient
    rognés au-delà de 386 px, puis le bouton de masquage à 2 px près ; la date ni sur la barre ni dans ⋯) ;
  - après : 4/4. Debout (390 px), la barre va de 7 à 384 px, hauteur 44, 11 entrées toutes atteignables, 28 dans ⋯
    dont la date. Couché (844 px), 14 entrées, toutes atteignables.
  - `topbar-crafts` 3/3 : son premier passage après MH5 échouait, une lecture des puces juste après `__bh.step` alors
    que le HUD les redessine dix fois par seconde en temps réel ; le test attend l'état (≤ 1 s, ≤ 3 s pour une puce
    allumée). Leçon dans E2E-VOLS §7.
  - `topbar-map`, condensé et confronté au graphe (`tests/topbar-measured.test.ts`), a trouvé deux écarts. (1) Sur un
    avion à 1 440 px, NAV partait dans ⋯ avant le planificateur orbital : les puces d'avion cèdent désormais en dernier
    (NAV 3, A/THR 2, AP et TRAIN 1 ; le planificateur à 4). (2) Un angle mort de la mesure : le choix d'appareil est une
    boîte autour d'un bouton ; partie dans ⋯, la mesure ne la voyait nulle part. `topbar-map` et `topbar-states`
    comptent maintenant dans ⋯ tout élément dont un parent y est parti.
- **Limites** : sur téléphone, la place libre couchée n'est pas reprise par une pièce du mode (le calcul compte encore
  les marges des groupes qui deviendront vides) ; mesuré sur un viewport émulé dans Chrome, pas sur un vrai téléphone.

## 4. Hors du plan

- La barre dans un salon (réseau), sur l'écran d'entrée et pendant le banc d'essai : non mesurée (lot 6), à ajouter à
  `topbar-states` avant MH3.
- Les détails du HUD et la console OBC sans Escape (constat 7) : relèvent des règles d'Escape (V5), à reprendre avec elles.

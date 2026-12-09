# Plan — le menu du haut réorganisé (9 déc. 2026)

**État en tête** : plan écrit le 9 déc. 2026, **mode normal**. Les lots MH1 à MH5 sont à faire. Le code fait foi.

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

### MH2 — Capture et masquer l'interface (M5, M7)

- Capture : Escape cache la fenêtre ; une puce « Rendu % · ✕ » dans le squelette ; à la fin, l'image est enregistrée et le
  jeu reprend tout seul.
- « Masquer l'interface » : une entrée de menu et une touche qui ne vole pas, à choisir parmi les touches libres
  (`src/input/keymap.ts`) et à déclarer dans les raccourcis.
- Preuve : `topbar-map` relève « render:held » à 0 ; `topbar-states` « interface-hidden » entré en vol.

### MH3 — le squelette et les menus Monde, Image, Son (M2, M6)

- La barre fixe de M2 ; Monde ▾ et Image ▾ comme menus de la barre, à la couche de MH1. Les entrées qui ne peuvent pas
  servir sont cachées dans les menus seulement (SIG, événements du ciel…).
- Plus de repli dans ⋯ selon la largeur : le budget INV-13 de 14 est tenu par construction, et les deux entrées du cliquet
  disparaissent.
- Preuve : `topbar-map` montre les mêmes éléments du squelette à 1440 et à 1024 px, dans tous les états ; INV-13 sans
  avertissement.

### MH4 — un groupe par appareil (M1)

- Le groupe du mode fourni par l'appareil. Les avions ont AP, A/THR, train, NAV (F-35 et A320 chacun les leurs) ; les
  vaisseaux, les horloges, le SAS, la tenue et l'autopilote. Le choix de l'appareil partout.
- Chaque puce garde un chemin TARS (INV-10) et un `data-testid`.
- Preuve : `topbar-map` avec `crafts` de chaque puce ; aucune horloge relativiste sur un avion.

### MH5 — le téléphone (M8)

- Un squelette compact sur une rangée. Mesure par `topbar-states` (téléphone debout et couché) : une seule rangée, entrées
  atteignables.

## 4. Hors du plan

- La barre dans un salon (réseau), sur l'écran d'entrée et pendant le banc d'essai : non mesurée (lot 6), à ajouter à
  `topbar-states` avant MH3.
- Les détails du HUD et la console OBC sans Escape (constat 7) : relèvent des règles d'Escape (V5), à reprendre avec elles.

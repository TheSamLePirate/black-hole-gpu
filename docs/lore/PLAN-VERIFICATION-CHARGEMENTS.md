# Plan — la vérification formelle des chargements

**État (15 décembre 2026) : VC0 à VC3 faits. Mode de travail : normal (aucune mention contraire de Sam).** VC0 : les
décisions ci-dessous. VC1 : la carte complétée par lecture. VC2 : l'inventaire par l'arbre syntaxique
(`scripts/load-inventory.ts`). VC3 : le graphe `src/load/graph/` et son contrôle `scripts/load-graph.ts`, **pas encore
branché** (décision 10). Détail en §7. Prochain lot : VC4. La carte de départ est [CARTE-CHARGEMENTS](CARTE-CHARGEMENTS.md).

Ce plan remplace la phase A et l'architecture `UniverseTelemetry` du [méta-plan Lore](META-PLAN-LORE-PARFAIT.md) : on ne décore
pas une attente qu'on ne sait ni nommer ni mesurer. Les « triches » narratives viennent après, sur la carte prouvée.

## 0. Décisions de Sam (15 décembre 2026)

| # | Décision |
|---|---|
| 1 | Quatre classes : invisible (I), visible mais jouable (V), à l'aveugle (A), injouable (B). « À l'aveugle » est une classe à part |
| 2 | Chaque arête se classe à froid et à chaud, sur le M1 Max et kerr-mini ; kerr-pc et l'iPad plus tard |
| 3 | Seuils : un à-coup devient visible à 100 ms ; une image figée devient « à l'aveugle » à 1 s |
| 4 | Du code d'instrumentation dans `src/` est accepté, avec son graphe, sa preuve et sa ligne dans la carte des preuves |
| 5 | Premier parcours : en vaisseau, du titre à Gargantua par le trou de ver |
| 7 | Ce plan est la partie statique et prouvée ; **RM8 de PLAN-REGLAGES-MACHINES reste le lot de mesure**, qui lit le registre de VC5. Les « triches » du Lore sont des réponses candidates à RM11 (D4) |
| 8 | La clé des noyaux sort de `writeParams` en fonction pure (VC4), pour un explorateur sous Bun |
| 9 | Ordre des parcours après le vaisseau : caméra libre, parcours sur la Terre, système solaire |
| 10 | Les contrôles (`load-inventory --check`, `load-graph --check`) ne sont branchés dans `bun run check`, `bun test` ni le pre-push **que quand ils auront fait leurs preuves** (Sam, 15 déc.) |
| 6 | La méthode est celle de [VERIFICATION-FORMELLE](../VERIFICATION-FORMELLE.md) : graphes existants réutilisés, nouveaux graphes, ancrage par AST, parcours de joueur |

## 1. Ce qu'on prouve

Pour chaque **arête** `déclencheur → travail → ce qui est montré` :

- le déclencheur est une transition ou une action du jeu nommée (mode, voyage, téléportation, réglage, seuil d'altitude) ;
- le travail est un chargement, une compilation ou un changement de shader ancré dans le code ;
- la classe **observée** dans la vraie page n'est jamais pire que la classe **déclarée**, à froid et à chaud.

Ordre des classes, de la meilleure à la pire : I < V < A < B.

### Invariants visés

| Id | Invariant |
|---|---|
| LOAD-1 | Les entrées de jeu ne sont bloquées que par les arêtes déclarées B (démarrage, voile d'entrée, perte du GPU) |
| LOAD-2 | Aucune image figée ≥ 1 s pendant que la simulation avance, hors arêtes déclarées A (ligne de base au cliquet : elle ne peut que rétrécir) |
| LOAD-3 | Toute clé de noyau atteinte par un parcours a une anticipation déclarée, ou une couverture (noyau couvrant, remplaçant) |
| LOAD-4 | Aucune création synchrone de pipeline après la première image, hors ligne de base au cliquet (≈ 70 sites aujourd'hui, à compter par l'AST) |
| LOAD-5 | Toute attente V ou A de plus de 3 s émet un état d'attente lisible (ce que le Lore, TARS et l'interface liront) |
| LOAD-6 | Chaque réglage de `src/settings.ts` est étiqueté « recompile », « recharge » ou « rien », et l'étiquette est vraie |
| LOAD-7 | Chaque site de chargement ou de compilation du code appartient à un nœud du graphe (ancrage 100 %) |

## 2. Trois sources de vérité, comme pour le reste du jeu

1. **Le graphe des chargements** (`src/load/graph/`, sur le modèle de `src/ui/graph/` et `src/sim/graph/`) : déclencheurs,
   travaux, couvertures, classes déclarées froid et chaud. Il renvoie aux machines déjà déclarées (`MODE_MACHINE`,
   `src/verify/machines/`) pour ses déclencheurs, sans les recopier.
2. **L'ancrage par AST** : `scripts/pipeline-inventory.ts` liste déjà chaque pipeline et s'il est synchrone. On l'étend aux
   autres sites : `featureKey |=`, `loading.stage/fetch/track`, `new Worker`, téléchargements, `import()` dynamiques. Ce n'est pas
   une preuve du comportement : c'est la garantie que rien n'échappe à la carte.
3. **Le registre à l'exécution** : un seul module note chaque travail (début, fin, déclencheur, ce qui couvrait) et **calcule** la
   classe à partir de signaux existants (`compileReport().standIns`, `loading`, `gameEntry`, `earthTiles`, les tâches longues).
   Les parcours e2e le lisent.

**Limite à ne pas oublier** : Bun n'a pas de GPU. Un explorateur sous Bun peut prouver *quelles* transitions changent la clé des
noyaux, pas combien de temps dure une compilation ni ce qui s'affiche. Ces deux-là ne se prouvent que dans Chrome (e2e `contract`).

## 3. Les lots

| Lot | Contenu | Fini quand | Preuves |
|---|---|---|---|
| **VC0** | Décisions, carte de départ | fait le 15 déc. | — |
| **VC1** | **Compléter la carte par lecture** : les « ? » et « à lire » de la carte (D12, D14, D17–D19, P14–P17, T13, T14, T17, T20), toutes les transitions du jeu (scènes du titre, missions, école, guerre, salons, Studio, drone) | plus aucun « ? » ; chaque ligne a son site dans le code | relecture, liens `fichier:ligne` |
| **VC2** | **Inventaire par AST** : étendre `pipeline-inventory.ts` (ou un `scripts/load-graph.ts` qui le réutilise) aux sites de la §2.2 ; sortie JSON | l'inventaire retrouve tous les sites de la carte, et la carte tous ceux de l'inventaire | `--check` statique < 1 s, test unitaire |
| **VC3** | **Graphe** `src/load/graph/` (schéma, état courant, ancrage, vérification) ; ligne de base datée des arêtes A et des pipelines synchrones tardifs | LOAD-6 et LOAD-7 à 0 violation ; lignes de base au cliquet | `check:proofs`, carte des preuves, tableau de bord |
| **VC4** (première étape faite le 15 déc. 2026 = B1 : `system/kernel-key.ts`, la clé composée des entrées nommées, contrôlée à chaque image ; l'explorateur des clés sous Bun reste à faire) | **Clé des noyaux en fonction pure** : sortir le calcul de `featureKey` de `writeParams` sans changer son résultat ; explorateur qui parcourt modes, voyages, téléportations et réglages et dit quelles transitions changent la clé | l'ensemble des clés atteignables par parcours est connu ; LOAD-3 vérifié sur cet ensemble | explorateur `tests/verify/`, registre, domaine de mutation ; `check-wgsl` et `pipeline-inventory --check` inchangés |
| **VC5** (fait le 15 déc. 2026 = A1 : `load/register.ts`, `__bh.loads`, e2e `load-register` ; Labo à faire en C1) | **Registre à l’exécution** : corriger d'abord `loading.stage()` qui écrase une étape répétée et l'absence d'horodatage (GRAPHICS-PIPELINE §9.5) ; registre exposé par `__bh` et dans Labo ; classe calculée | témoin positif (une compilation retardée exprès est vue A) et témoin négatif (A/A : rien) — règle 3 ; coût par image mesuré | tests unitaires, BH-API, GRAPHICS-PIPELINE §7 et §8 |
| **VC6** (fait le 15 déc. 2026 = A3 : e2e `load-walk`, kerr-mini à vrai froid et à chaud, M1 Max à chaud ; rapport `docs/progress/verification/load-walk-last.json`) | **Premier parcours e2e** `load-walk` : en vaisseau, du titre à Gargantua, à froid et à chaud, M1 Max et kerr-mini | chaque arête du parcours a sa classe observée, comparée à la déclarée ; les écarts sont des défauts datés | e2e `contract`, rapport copié dans `docs/progress/verification/`, captures montrées à Sam |
| **VC7** | **Autres parcours**, dans l'ordre choisi par Sam : (1) caméra libre et téléportations, (2) parcours sur la Terre (avion du titre au vol bas et à l'approche, à pied, drone), (3) système solaire (voyages vers la Lune, Mars, les géantes) ; puis les premiers usages (T17) | les parcours du §6 de la carte couverts | idem VC6 ; un seul e2e lourd en IGN à la fois entre les deux Macs |
| **VC8** | **Carte prouvée et remise** : classement durée × fréquence × classe ; les arêtes A et B remises aux plans propriétaires ; les arêtes restantes deviennent les candidates aux « triches » | chaque arête A ou B a un propriétaire et un plafond, ou une triche proposée à Sam | `check:explore` complet, journal |

VC1 à VC3 sont de la lecture et du statique. VC4 et VC5 touchent `src/`. VC6 et VC7 demandent des e2e et des mesures.

## 4. Articulation avec les plans existants (tranchée par Sam le 15 décembre : décision 7)

- **[PLAN-REGLAGES-MACHINES](../PLAN-REGLAGES-MACHINES.md) prévoit déjà une « carte des attentes » (RM8)**, des anticipations
  (RM9, RM10) et des « stratégies d'attente » (RM11, décision D4 de Sam en suspens). Il n'est pas commencé. Ce plan-ci en est la
  partie statique et prouvée : le graphe, l'ancrage et le registre de VC5 sont ce que RM8 mesurera. **RM8 reste le lot de
  mesure** et lit le registre ; VC6 et VC7 prouvent les classes, RM8 mesure les durées par machine, cache plein et vide.
- **Les « triches » du Lore sont des réponses candidates à RM11/D4**, pas un chantier séparé.
- **Depuis le 15 décembre 2026**, PLAN-REGLAGES-MACHINES §0 quinquies range les lots restants dans ses chantiers, critères inchangés :
  VC5 = A1, VC6 = A3, VC4 = B1 ; VC7 suit A3 ; LOAD-5 = C1 ; VC8 se ferme avec B et C. Sam y a aussi décidé que la simulation est
  figée pendant une attente où le monde ne peut pas s'afficher (D7) et ce que montrent les appareils pendant ce temps (D8).
- Les mesures entrent dans le carnet [reglages-machines](../progress/reglages-machines/README.md) (`attentes-parcours.md`,
  `compilations.md`) et dans GRAPHICS-PIPELINE §5.5 et §7.
- Réduire une attente reste le travail de son plan propriétaire (J7, J8, [PLAN-CHARGEMENT-MONDE](../PLAN-CHARGEMENT-MONDE.md)).

## 5. Ce que ce plan ne fait pas

- Il ne réduit aucune attente et n'écrit aucune réplique : il dit où elles sont et ce qu'elles valent.
- Il ne promet aucun gain de cadence ; le registre doit prouver qu'il ne coûte rien de mesurable.
- Il ne mesure pas kerr-pc ni l'iPad dans ses premiers lots.

## 6. Risques

| Risque | Parade |
|---|---|
| Sortir `featureKey` de `writeParams` change un noyau | égalité de la clé vérifiée sur les scènes existantes avant et après ; `kernel-budget` et `check-wgsl` |
| « À froid » n'est pas reproductible (le cache Metal survit aux profils) | `KC_COLD=1` sur kerr-mini ; le dire dans chaque mesure |
| Le cache de tuiles du lab masque les attentes réseau d'un vrai joueur | parcours aussi cache coupé et réseau bridé, comme le prévoit RM8 |
| Le registre devient un cinquième système de retour | il **remplace** la lecture directe des quatre existants pour le Lore et l'interface ; leur retrait daté dans le plan (règle 2) |
| Classes déclarées trop optimistes | elles sont des hypothèses jusqu'à VC6 ; seule la classe observée compte |

## 7. État des lots

### VC1 — compléter la carte par lecture : fait (15 décembre 2026)

Lecture seule, `main` à `148181651`. Résultat dans [CARTE-CHARGEMENTS](CARTE-CHARGEMENTS.md) §4 à §6 et §8.

- **Trouvé** : dans tout le jeu, trois appelants seulement anticipent un chargement (`travelTo`, `titleHold`, `titleDepart`).
  Le voile n'existe que pour un lancement direct depuis le titre. Une vingtaine de chemins de placement passent par
  `src/game/tools.ts` sans rien anticiper (missions, école, défis, salons, TARS, `__bh`) ; de même les scènes choisies en jeu,
  les sauvegardes, le voyage du vaisseau piloté et la traversée du trou de ver. Aucune pause du jeu n'est posée pour un
  chargement. Un appareil sans maillage est invisible mais pilotable ; le drone est refusé tant que le relief n'est pas connu.
- **Conséquences pour la suite** : VC4 doit explorer les placements de `tools.ts` et `applyPreset`, pas seulement les modes ;
  les 102 scènes ne donnent que huit combinaisons des bits K1–K7 ; les `import()` ne sont pas un sujet (types seulement, sauf
  le Linux embarqué et `net.js`).
- **Non fait** : aucune observation ; les classes restent déclarées. Ce qui reste incertain est en §8 de la carte. « Plus aucun
  ? » n'est donc tenu que pour les déclencheurs : les « ? » restants portent sur des classes, que seuls VC5 à VC7 trancheront.

### VC2 — l'inventaire par l'arbre syntaxique : fait (15 décembre 2026)

`bun scripts/load-inventory.ts` (`--json`, `--check`, `--write`), `tests/load-inventory.test.ts` (7 tests, témoins positifs et
négatifs). Un script à part plutôt qu'une extension de `pipeline-inventory.ts` : celui-ci lit le texte par expressions
régulières et tient GRAPHICS-PIPELINE ; le nouveau lit l'arbre syntaxique (un `import()` de type n'est pas un chargement) et
tient la carte. Les deux comptent les mêmes 158 pipelines.

- **Compté** : 407 sites dans 110 fichiers (détail en annexe B de la carte) ; 0,95 s sur le M1 Max.
- **Trouvé** : la carte écrite à la main oubliait 51 fichiers, un bit et quatre étapes ; ils y sont (D24–D31, P20).
- **Fini** : `--check` passe dans les deux sens. Le critère « tous les sites » est tenu au grain du fichier, du bit et de
  l'étape ; le site par site est le travail du graphe (VC3, LOAD-7).
- **Non fait** : `--check` n'est branché ni dans `bun run check` ni dans le pre-push (VC3, avec le cliquet et la consigne
  dans CLAUDE.md, à valider par Sam).

### VC3 — le graphe des chargements : fait (15 décembre 2026)

- **Le graphe** (`src/load/graph/`) : `schema.ts` (classes I, V, A, B ; travaux, anticipations, transitions, étiquettes des
  réglages), `current.ts` (la carte en données : 30 transitions, 71 travaux, 7 anticipations ; sa ligne de base),
  `verify.ts` (LOAD-0 à LOAD-7, pur), `grounding.ts` (fichiers et ancres). Ligne dans la carte des preuves
  (`src/verify/proof-map.ts`, sorte « inventory »).
- **Le contrôle** : `bun scripts/load-graph.ts --check` joint le graphe et les 407 sites de l'inventaire. Ancrage 100 % ;
  LOAD-0, LOAD-6, LOAD-7 sans erreur ; **57 écarts tenus au cliquet** (`LOAD_BASELINE`) : 6 transitions qui tiennent les
  entrées (LOAD-1), 13 classes « à l'aveugle » déclarées, à froid ou à chaud (LOAD-2), 13 bits de la clé que rien n'anticipe
  (LOAD-3), 25 fonctions qui créent un pipeline synchrone hors d'un constructeur (LOAD-4). Un écart peut sortir, aucun ne
  peut entrer.
- **Ce que vaut chaque règle** : LOAD-0, LOAD-6, LOAD-7 et la cohérence de LOAD-3 (« aucune transition déclarée invisible à
  froid sur un bit qu'elle n'anticipe pas ») sont des erreurs. LOAD-1, LOAD-2 et LOAD-3 jugent des classes **déclarées** ;
  LOAD-4 lit la syntaxe. LOAD-5 n'a pas de règle ici (VC5). Les étiquettes « recharge » de LOAD-6 sont déclarées, pas
  dérivées ; « recompile » est vérifiée contre `featuresOf` lu dans l'arbre syntaxique.
- **Témoins** (`tests/load-graph.test.ts`, 13 tests) : un petit monde propre (témoin négatif) ; chaque règle voit son défaut
  injecté (témoin positif). Le contrôle du vrai code n'est dans `bun test` que sous `KERR_LOAD_GATE=1` (décision 10) ; passé
  ainsi le 15 déc.
- **Vérifié** : Biome, `tsc`, la carte des preuves, `check:proofs`, `check:impact` (flight-explore relancé par la carte des
  preuves touchée, 1/1 en 10 min). **Non fait** : aucune observation ; le contrôle n'est pas branché.

## 8. Questions ouvertes

Aucune au 15 décembre 2026 : les trois questions posées (RM8, clé en fonction pure, ordre des parcours) sont devenues les
décisions 7, 8 et 9.

# Audit de la semaine du 8 au 14 décembre 2026 : qualité du code et cohérence

**État : constat daté du 15 décembre 2026, 00:55 UTC, sur `main` à `1b713b229`.** Le code fait foi ; un constat se
reproduit avant d'être corrigé. Aucun fichier de `src/` ni de `tests/` n'a été modifié par cet audit.

## 1. En bref

La semaine compte 172 commits sur `main` et environ 110 000 lignes ajoutées (827 fichiers, dont 33 800 lignes de
TypeScript dans `src/`). Elle se coupe en deux moitiés de qualité très différente.

- **Du 8 au 12 décembre** (vérification réelle V0–V11, menu du haut MH1–MH5, drone du SIG, drone pilotable DS0–DS14) :
  travail soigné, prouvé, documenté lot par lot. C'est le meilleur niveau du dépôt.
- **Les 13 et 14 décembre** (nuages, géantes, télescope, Edmunds, eaux et rues de Paris) : beaucoup de contenu livré vite,
  par plusieurs sessions en parallèle. `main` est resté rouge environ 20 heures, deux tests de vol ont été rendus verts
  en leur retirant le vent, et la forêt d'Edmunds contient des défauts que ses propres commentaires nient.

Les six points à traiter en premier :

| # | Constat | Preuve |
|---|---|---|
| 1 | L'ILS de l'A320 et le huit cubain échouent avec le vent léger par défaut depuis le lot météo ; les tests ont été corrigés en mettant le vent à 0 | reproduit (§3.1) |
| 2 | `main` rouge du 13 déc. 20:55 au 14 déc. 16:37 UTC, quatre runs de suite ; le site n'a pas été déployé pendant ce temps | runs CI (§3.2) |
| 3 | Le banc de mutation de nuit échoue depuis cinq nuits ; trois domaines sont loin du seuil et `check:proofs` affiche quand même « PASSED » | CI et rapports (§3.3) |
| 4 | Forêt d'Edmunds : les arbres changent tous quand on avance vers le nord ou le sud, le placement bloque l'image jusqu'à 340 ms, l'anneau d'horizon est tronqué | mesuré par un script (§3.4) |
| 5 | Edmunds, géantes et vol orageux tournent loin des cibles (10–16 images/s sur kerr-mini pour Edmunds), sans mesure bornée | journal (§3.5) |
| 6 | La carte des preuves classe « prouvé par test unitaire » tout fichier qu'un test importe, quelle que soit la part testée | lecture du code (§3.6) |

## 2. Ce qui a été regardé, et comment

| Vérification | Résultat |
|---|---|
| `tsc --noEmit` | 0 erreur |
| `biome ci .` | 0 erreur sur les fichiers suivis ; 2 erreurs de format sur deux fichiers non suivis (§4.7) ; 197 avertissements |
| `bun scripts/check-proofs.ts` | passe (16 suites) ; 3 domaines de mutation « NOT proved » |
| `bun scripts/pipeline-inventory.ts --check` | passe (72 libellés, 42 fichiers de pipelines, 22 WGSL) |
| `bun scripts/proof-map.ts --check` | passe (1 184 fichiers, 5 dettes, cliquet à 5) |
| CI `Deploy to GitHub Pages` | verte sur `1b713b229` ; 4 échecs avant (§3.2) |
| CI `Mutation bench` | rouge les nuits des 10, 11, 12 et 13 déc. ; celle du 14 était en cours |
| Deux tests de vol, vent par défaut rendu | échouent (§3.1) |
| Placement de la forêt d'Edmunds, script de sonde | 3 défauts mesurés (§3.4) |

**Non fait :** aucun e2e, aucun `check:explore` complet, aucune mesure GPU, aucune suite `bun test` complète en local (la CI
l'a passée sur ce commit). Le code a été lu par échantillons : en entier pour `edmunds-forest.ts` (hors shaders), les
en-têtes et un tiers de `drone/flight.ts`, le registre des explorateurs, la carte des preuves, `wind.ts`, les diffs des
deux derniers commits. Le télescope, le menu du haut, les nuages et les shaders n'ont été jugés que sur leurs diffs
résumés, leurs tests et leur journal. Les nuits de kerr-mini n'ont pas été consultées sur la machine.

## 3. Constats majeurs

### 3.1 Le vol par vent léger a régressé, et les tests l'ont caché

Le commit `1b713b229` (« stabilize wind in ILS/Cuban eight ») ajoute `c.s.wind = 0` dans `tests/a320-approach.test.ts`
et dans `tests/aerobatics.test.ts`. Son message n'a pas de corps et le journal n'en parle pas.

Reproduit sur `1b713b229`, sur des copies temporaires des deux tests sans cette ligne :

| Test, vent par défaut (niveau 1) | Avant le lot météo (`62746b8e7`) | Aujourd'hui | Aujourd'hui avec l'ancien `wind.ts` |
|---|---|---|---|
| Huit cubain, note sur 20 (seuil 18) | 18,7 | **13,8** (« cap de sortie, hors de son plan ») | 18,7 |
| ILS A320, 28 km, −50° de l'axe | passe | **échoue** : le G/S n'est jamais capturé | passe |

La cause est dans `src/wind.ts` (lot météo `03211e1ce`). Avant, une rafale d'amplitude nulle était quand même tirée
tous les 2 à 10 km et consommait quatre tirages du générateur. Le lot la saute quand `gust ≤ 0`
(`src/wind.ts:142`). La statistique du vent est la même, mais la suite de turbulence n'est plus le même tirage.

Ce que cela veut dire :

- les deux automatismes ne tiennent pas d'un tirage de turbulence à l'autre par vent léger, le réglage par défaut du
  joueur. Le huit cubain passait à 18,7 pour un seuil de 18 : la marge était déjà mince ;
- en jeu la graine vient de la date (`wind.ts:112`), donc un joueur tombe sur ces tirages ;
- les deux tests ne volent plus dans le vent. Le défaut est devenu invisible au lieu d'être corrigé ou inscrit dans une
  ligne de base datée, comme le demande VERIFICATION-FORMELLE (« un défaut gardé pour plus tard entre dans une ligne de
  base »).

**À faire :** rendre le vent aux deux tests, les faire voler sur plusieurs graines, puis corriger le guidage ou inscrire
le défaut au cliquet. Écrire le témoin : une graine qui échoue aujourd'hui.

### 3.2 `main` rouge pendant environ 20 heures

| Run | Commit | Tests en échec |
|---|---|---|
| 49162707393, 13 déc. 20:55 | fusion `feat/nuages-geantes-aaa` (après `feat/nuages-volumetriques`) | ILS A320, huit cubain, témoin ROOM-1, 2 tests i18n |
| 49304539203, 14 déc. 14:05 | `ed979383d` rues et relief | ILS A320, huit cubain, 2 tests i18n |
| 49308294539, 14 déc. 14:23 | `523fbf7d8` | échec (non détaillé ici) |
| 49315867260, 14 déc. 14:59 | `59ea12e9a` | ILS A320, huit cubain, « every world's scene has its gallery entry » |
| 49337233770, 14 déc. 16:37 | `1b713b229` | vert |

- Les branches de nuages sont entrées dans `main` avec cinq tests unitaires en échec. Leur journal le disait : « pas de
  suite complète ». La fusion d'Edmunds, de la BD TOPO et des rues a suivi sur un `main` déjà rouge, et y a ajouté ses
  propres échecs (textes français manquants, compte des scènes).
- Le pre-push (`scripts/pre-push.ts`) passe Biome, `tsc`, `check-wgsl`, la fraîcheur des preuves et la carte. Il ne passe
  pas `bun test`. La suite unitaire ne tourne en entier que dans la CI, qui dure 55 minutes.
- Seul `main` déploie : samlepirate.org est resté sur la version du 13 déc. 20:20 pendant ce temps.
- Le témoin ROOM-1 a échoué une fois puis plus : test instable à surveiller.

**À faire :** avant une fusion dans `main`, lancer `bun test --parallel` (ou au moins les tests des fichiers touchés) ;
ne pas fusionner sur un `main` rouge.

### 3.3 Le banc de mutation est rouge et le tableau dit « PASSED »

| Domaine | Score stocké | Seuil | Date du passage |
|---|---|---|---|
| vessels | 23/60 = 38,3 % | 90 % | 9 déc. |
| combat | 22/46 = 47,8 % | 90 % | 9 déc. |
| rooms | 34/48 = 70,8 % | 90 % | 12 déc. |
| aar-law | échoue en CI | 90 % | — |

- La CI de nuit `Mutation bench` échoue depuis le 10 décembre sur ces quatre domaines. Personne ne l'a relevé dans le
  journal depuis le 12.
- `bun scripts/check-proofs.ts` imprime ces trois « ✗ NOT proved » puis conclut « check:proofs PASSED ». C'est voulu (le
  script juge les inventaires), mais la ligne finale se lit comme un tout vert.
- Le titre du commit `a47213d68` annonce « rooms 89.5 % ». Le rapport stocké dit 70,8 %. Le journal précise que 89,5 %
  est « calculé, pas relancé » : le titre du commit ne le dit pas.
- CLAUDE.md écrit que chaque explorateur a son domaine prouvé à 90 %. Pour ces quatre-là, ce n'est pas encore vrai.

**À faire :** faire finir la ligne de `check:proofs` par le nombre de domaines sous le seuil ; inscrire les quatre
domaines comme dettes datées, ou les monter au seuil.

### 3.4 Forêt d'Edmunds : trois défauts mesurés

Sonde : un script hors dépôt appelle `placeEdmundsTrees` et `placeEdmundsFarTrees` (`src/edmunds-forest.ts`) à 600 m au
nord de Brand's Camp, rayon 6 371 km, sous Bun sur le M1 Max.

**a. Les arbres ne sont pas ancrés au monde.** Le commentaire de `edmunds-forest.ts:112` dit « tree positions NEVER
pop/swim ». La grille est indexée par `lonM = lon · R · cos(lat de la caméra)` (`:114`). Quand la caméra change de
latitude, l'échelle des longitudes change et toute la grille glisse d'est en ouest (environ 22 m pour 150 m parcourus à
4° S, soit deux cellules de 11 m).

| Déplacement de la caméra | Arbres retrouvés à moins de 1 m, parmi ceux à 300 m de la nouvelle position |
|---|---|
| aucun (témoin négatif) | 398 / 398 |
| 150 m vers l'est | 108 / 108 |
| 150 m vers le nord | **15 / 708** |

La forêt est donc refaite au hasard à chaque reconstruction (tous les 140 m) dès qu'on avance vers le nord ou le sud.
Le test unitaire `tests/edmunds-biomes.test.ts` ne vérifie que des comptes d'arbres, pas leur fixité. Le défaut est
toujours présent sur la branche en cours `feat/edmunds-flora-aaa` (`edmunds-forest.ts:150`).

**b. Le placement bloque l'image.** `ensurePatch` et `ensureFarPatch` (`:736`, `:762`) tournent dans l'encodage de la
frame.

| Appel | Durée mesurée (Bun, M1 Max, 5 passages) | Fréquence |
|---|---|---|
| `placeEdmundsFarTrees` (22 000 imposteurs) | 311 – 344 ms | tous les 750 m |
| `placeEdmundsTrees` (2 346 arbres) | 32 – 51 ms | tous les 140 m |

Ces durées sont celles du calcul sous Bun, pas un à-coup mesuré dans Chrome. À 100 m/s, il faut s'attendre à un arrêt
de plus de 300 ms toutes les 7,5 s. C'est contraire à « préparer les données avant la
frame » (CLAUDE.md). Aucun e2e ne mesure un vol au-dessus de la forêt : les vues d'Edmunds sont fixes.

**c. L'anneau d'horizon est tronqué.** L'anneau moyen (430 m – 3,6 km) et l'anneau d'horizon (3,2 – 18 km) partagent
un plafond de 22 000 (`:19`). Les boucles s'arrêtent dès qu'il est atteint (`:305`, `:382`), dans l'ordre du balayage.
Sur la sonde le compte vaut exactement 22 000 : le plafond est atteint, et l'horizon ne reçoit que ce qui reste, d'un
seul côté. L'e2e du 14 déc. montrait déjà `farTrees: 22000` sans que ce soit lu comme une saturation.

**d. Une préparation ratée est relancée à chaque image.** `renderer.ts:10633` appelle `void this.edmundsForest.prepare()`
tant que `ready` et `preparing` sont faux. Si un pipeline ne compile pas, `prepare` lève, remet `preparing` à `null`
(`edmunds-forest.ts:711`) et la frame suivante recommence le chargement et la compilation. Les trois autres passes
d'Edmunds suivent le même schéma. Elles créent aussi leurs pipelines hors de la file de compilation décrite dans
GRAPHICS-PIPELINE.

### 3.5 Les lots graphiques de la fin de semaine sont loin des cibles

Chiffres du journal, non remesurés ici :

| Vue | M1 Max | kerr-mini (cible 25 images/s) |
|---|---|---|
| Edmunds `canyon-free`, après optimisation | 35 images/s, machine chaude | 12 |
| Edmunds `brands-camp` | 45 | 12 |
| Edmunds, fin de suite | 11 – 12 (bridage thermique) | 10 |
| Jupiter, bande SEB (traceur convergent) | 10,0 | 8,5 |
| Vol orageux, complétions GPU/s | 10,8 – 23,5 | 15,8 – 17,7 |

- Le journal le dit honnêtement : « mesures non bornées », « pas de gain de cadence garanti ».
- Le titre du commit `6eebba5e1`, « +48..88% fps », compare au commit précédent, qui avait fait tomber `canyon-free` de
  37 à 20 images/s. Par rapport à l'état d'avant les ombres, `canyon-free` passe de 37 à 35.
- Les règles de méthode du 13 novembre ne sont pas appliquées sur ces lots : pas de gain maximal écrit avant le lot, pas
  de témoin positif et négatif pour la mesure (un compteur d'images/s lu une fois, machine à 94–101 °C).
- La décision du 15 novembre (« pas de compromis d'image pour le mini ») et le palier « borné et soutenu » restent à
  appliquer à Edmunds : aucune mesure ne les juge encore.

### 3.6 « Prouvé par test unitaire » veut dire « importé par un test »

`src/verify/proof-map.ts` classe un fichier en `unit` dès qu'un test unitaire l'importe. Le commit `523fbf7d8` a ainsi
retiré les entrées `e2e` de `camp.ts` (751 lignes), `edmunds-forest.ts` (1 151) et `edmunds-props.ts` (1 130) : ils sont
« promus » parce que `tests/edmunds-biomes.test.ts` (228 lignes) en importe une fonction et deux constantes. Les
classes de rendu de ces fichiers ne sont exercées par aucun test unitaire.

Le même test contient des assertions sur le texte du shader, par exemple
`expect(traceWGSL).toContain("let cliff = smoothstep(0.14, 0.36, EDM_SLOPE);")`. Elles cassent au moindre renommage et ne
disent rien du comportement.

**À faire :** garder l'entrée `e2e` quand le test unitaire ne couvre que des fonctions pures du fichier, ou s'appuyer sur
la couverture de lignes que le tableau de bord mesure déjà.

## 4. Cohérence avec les règles du projet

### 4.1 Journal et page « État courant »

- La page « État courant » de `progress-to-destination.md` porte « dernière mise à jour : 7 déc. 19:29 UTC ». Elle
  devait être mise à jour à chaque lot. Rien de la semaine n'y figure (vérification, drone, nuages, Edmunds).
- Le fichier a deux titres « ## Journal » (lignes 148 et 1305), reste d'une fusion.
- Les entrées du télescope, des eaux, du bâti, des rues et d'Edmunds (13–14 déc.) sont à la fin du fichier
  (lignes 18341 et suivantes) alors que les entrées récentes sont en tête. Deux n'ont pas d'heure (« 14 décembre 2026
  UTC »).
- Les commits `1b713b229` et `59ea12e9a` n'ont ni corps de message ni entrée de journal.

### 4.2 Taille et forme des commits

| Commit | Lignes ajoutées | Contenu annoncé |
|---|---|---|
| `62746b8e7` télescope | 3 545 | parseur, passe GPU, monture, UI, TARS, docs |
| `34b2e2ff8` Edmunds | 2 889 | « Lots 5–8 » |
| `d6f1072f4` nuages | 2 510 | trois sujets |
| `024808a71` Edmunds | 2 251 | « Lots 1–4b » |

Cinq commits d'Edmunds en quatre heures font 7 250 lignes. Un lot par commit rend la relecture et la bissection
possibles ; ici le défaut du vent (§3.1) a dû être cherché par échange de fichier.

Trois styles de message coexistent la même semaine (phrase anglaise du projet, `feat(x): AAA…` avec chiffres en titre,
phrase française). Le premier est celui du dépôt.

### 4.3 Ton et vérité des commentaires

Le code d'Edmunds ajoute 189 lignes contenant « AAA » et 16 commentaires terminés par un point d'exclamation. Certains
affirment ce que le code ne fait pas (« NEVER pop/swim », §3.4a) ou ce qui n'est pas mesuré (« 0 ms steady-state! »,
`edmunds-forest.ts:511`). Le reste du dépôt décrit, cite ses sources et marque « ESTIMATED » : c'est la norme à tenir.

### 4.4 Autorités en double

- La position de Brand's Camp est définie trois fois : `src/terrain.ts:134`, `src/camp.ts:15`, `trace.wgsl`
  (`edmundsRelief`). Un commentaire demande de les garder identiques ; rien ne le vérifie.
- Les rayons de clairière sont des nombres nus en unités de vecteur unitaire (`2.3e-5`, `1.8e-5`, `3.5e-5`, `9.2e-6`)
  répétés dans `terrain.ts`, `edmunds-forest.ts` et `edmunds-props.ts`.
- Le rayon d'Edmunds est écrit `6_371_000` ou `6.371e6` dans `ui/mapview.ts:493`, `ui/atlas.ts:85`, les valeurs par
  défaut de `terrain.ts` et le test, au lieu de venir du corps (`system/bodies.ts`).
- Les règles de biome de la forêt sont recopiées trois fois (proche, moyen, horizon) avec des seuils légèrement
  différents.

### 4.5 Organisation de `src/`

- Quatre fichiers neufs à la racine de `src/` (`camp.ts`, `edmunds-clouds.ts`, `edmunds-forest.ts`,
  `edmunds-props.ts`) alors que le drone et le télescope ont leur dossier.
- Les trois plus gros fichiers continuent de grossir : `main.ts` 13 613 lignes (+1 007 nettes dans la semaine),
  `renderer.ts` 15 336 (+634), `trace.wgsl` 19 704 (+1 340).

### 4.6 Preuves et contrats de nuit

- Dernière nuit de contrats dans le dépôt : 11 déc. 02:51 UTC, commit `d71bd3e6`
  (`docs/progress/verification/nightly-contracts.jsonl`). Les rapports `ui-explore`, `topbar-map`, `topbar-states`
  datent du 9 déc., `ui-walk` du 10. La barre du drone (13 déc.) et le panneau Météo sont postérieurs. La session météo
  a bien relancé ces e2e sur le mini le 13, sans recopier les rapports.
- Edmunds a touché `src/controller/rig.ts` (plancher de la caméra libre, dérive orbitale de 111 km par image corrigée).
  Les explorateurs ont été reprouvés après la fusion, sur `main` (`523fbf7d8`), pas avant. Je n'ai pas trouvé
  d'invariant ni de témoin neuf pour ce défaut de caméra : à vérifier.

### 4.7 État du dépôt et des branches

- Non suivis sur `main` : deux e2e promo (`scripts/media/promo-clouds-earth.e2e.test.ts`,
  `promo-clouds-jupiter.e2e.test.ts`) qui échouent au format Biome et casseraient la CI s'ils étaient commités tels
  quels ; `docs/lore/` et son entrée de journal non commitée ; 33 Mio de modèles de la tour Eiffel, dont un dossier que
  `scripts/build-gis-samples.ts:238` lit (un clone neuf ne peut pas relancer ce script).
- `feat/edmunds-flora-aaa` : 10 commits et 4 700 lignes d'avance, 9 fichiers modifiés non commités. Elle hérite des
  défauts du §3.4.
- `worktree-reglages-machines` : 78 commits d'avance, 135 de retard, arrêtée le 10 déc. Le rattrapage coûtera de plus en
  plus.
- Worktrees à nettoyer : `/private/tmp/kerr-marketing-size-fix` (marqué « prunable »), `feat/telescope-aaa-deep-sky`
  (déjà dans `main`, 1 fichier modifié), `t3/fix-main-ci-failures` (463 commits de retard).

### 4.8 Betaflight : une question pour Sam

`src/drone/fc/` reproduit le PID, le mixeur, les rates et les filtres de Betaflight « bit for bit », « written from the
source », avec la mention « no GPL code here » (`fc/pid.ts:2`, décision DS-S2). Betaflight est sous GPLv3. Une
traduction fidèle écrite en lisant le source peut être tenue pour une œuvre dérivée, quelle que soit la mention. Ce
n'est pas un avis juridique ; le jeu est public (samlepirate.org) et le dépôt n'a pas de fichier de licence. La décision
appartient à Sam.

## 5. Ce qui est bien fait

- **Le drone pilotable et le drone du SIG.** `src/drone/` (11 400 lignes) est pur, en WGS84 de bout en bout (repère
  local ancré, gravité normale de Somigliana), chaque constante a sa source ou son « ESTIMATED ». Mutation : drone
  225/225, race 260/260, dronenet 64/64, track 77/77, lesson 84/84. Vingt e2e, VOL-DRONES et le cours tenus dans les
  mêmes lots.
- **La vérification réelle V0–V11.** Les explorateurs pilotent le vrai code et ont trouvé de vrais défauts, corrigés
  dans le lot (FMGC qui survivait au changement d'appareil, tracteur qui poussait un A320 repris, NaN de caméra, trois
  défauts de remise de gaz). Registre, carte des preuves, empreintes au pre-push, tableau de bord : l'outillage est
  cohérent.
- **L'hygiène des lignes ajoutées.** Sur 33 800 lignes de TypeScript ajoutées dans `src/` : aucun `TODO`/`FIXME`, aucun
  `@ts-ignore`, aucun `biome-ignore`, aucun `console.log`, aucun `any` neuf, 4 `as unknown as`. Aucune altitude prise
  sur une sphère dans le code neuf (les rayons moyens trouvés servent à des distances à plat).
- **La session nuages.** Chaque commit met à jour GRAPHICS-PIPELINE, BH-API, le carnet des réglages et le journal ; les
  limites des mesures sont écrites.
- **Les références.** `pipeline-inventory --check` et `proof-map --check` passent ; tous les documents neufs ont leur
  ligne dans `docs/README.md`.

## 6. Ordre de traitement proposé

1. Rendre le vent aux deux tests de vol et traiter le guidage (§3.1).
2. Faire passer `bun test --parallel` avant toute fusion dans `main` (§3.2).
3. Corriger la forêt d'Edmunds sur la branche en cours avant sa fusion : indexer la grille par latitude et longitude
   fixes, placer hors de la frame (worker ou tranches), séparer les plafonds des deux anneaux, verrouiller l'échec de
   `prepare` ; ajouter le test de fixité (§3.4).
4. Décider du sort des quatre domaines de mutation et de la ligne finale de `check:proofs` (§3.3).
5. Mesurer Edmunds borné et soutenu sur les deux Mac avant d'y ajouter du contenu (§3.5).
6. Remettre à jour la page « État courant » et ranger le journal (§4.1).
7. Trancher Betaflight (§4.8) et le classement `unit` de la carte des preuves (§3.6).

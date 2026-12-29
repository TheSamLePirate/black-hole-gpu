# Apprendre à voler — les examens des cours (6 novembre 2026)

Les cours de [VOL-AVIONS.md](../VOL-AVIONS.md) et [VOL-VAISSEAUX.md](../VOL-VAISSEAUX.md) (partie I) et leurs pages
illustrées ([apprendre-avions.html](../apprendre-avions.html), [apprendre-vaisseaux.html](../apprendre-vaisseaux.html))
ont été éprouvés par des **LLM élèves** qui n'avaient le droit de lire que le cours (ni le code, ni les tests, ni les
autres docs), puis corrigés par des **examinateurs** qui, eux, lisaient le code. Aucun vol n'a été lancé (consigne de la
session : ni test ni e2e) : l'épreuve mesure si le cours suffit à écrire la bonne procédure au clavier et le bon script
`__bh`, pas si le vol réussit en jeu.

## La méthode (à refaire quand le cours change)

1. Un élève par cours, lecture limitée aux deux fichiers du cours. Huit tâches pour les avions (décollage du F-35B,
   palier sous autopilote puis virage à la main, vol bas sur Paris, ILS à Edwards, tour de piste, stationnaire et
   appontage du F-35B, vol complet de l'A320, reprise après un crash) ; neuf pour les vaisseaux (rotation arrêtée et
   rétrograde tenu, Hohmann 400 → 800 km, changement de plan, orbite lunaire, rendez-vous et amarrage à l'ISS, rentrée
   et atterrissage du Ranger, alunissage du Lander avec le LPD, décollage lunaire, reprise après une perte). Pour
   chacune : la procédure au clavier (AZERTY compris), un script `__bh` avec ses critères de réussite, et la liste de
   ce que le cours ne dit pas.
2. Un examinateur par cours, avec le code : chaque appel, unité et signe vérifiés (fichier:ligne), chaque lacune
   répondue, les erreurs du cours relevées.
3. Le cours corrigé, puis un **nouvel** élève repasse le même examen.

## Les résultats

| | 1er examen | après correction (2e élève) |
|---|---|---|
| Avions — lacunes relevées | 38 | ~10 groupes, surtout le vol à la main par script (gains du manche) et l'A320 détaillé |
| Avions — notes / confiance | B+ à C (examinateur) | 30 à 70 % selon la tâche (auto-évaluation) |
| Vaisseaux — lacunes relevées | 49 | ~10 groupes, surtout l'amarrage et la finale à la main |
| Vaisseaux — notes / confiance | A− à D (examinateur) | 30 à 75 % |

**Erreurs du cours trouvées et corrigées** (toutes vérifiées dans le code) :
- `ilsLast.touch.vs` est signé (négatif en descente) : le critère « vs < 3 » était toujours vrai.
- L'A/THR de l'A320 est déjà armé au décollage : ⇧' le coupait.
- `P` ne fait que monter les volets.
- `⌫` ne coupe pas les maintiens du jet.
- Le taux de virage annoncé (3°/s) valait 1,6°/s.
- Le tour de piste de l'école est à droite, avec un dernier virage de 900 m de rayon.
- La finale du Ranger est une pente de 12,6° vers un point visé ≈ 3 km avant le seuil, et non 18° et 2 km.
- U sur la Lune vise ≈ 52 km sans objectif.
- La récupération d'un vaisseau par code passe par `spaceRecoverStart()`.
- `game.warp` est remplacé sous autopilote.
- Il fallait préciser la sémantique de `step` sous accélération du temps, le signe des poussées normales et les
  conventions d'unités et de signes.

## La vérification en jeu (même jour, sur autorisation de Sam)

Les recettes des cours, appliquées telles quelles par deux e2e — `tests/e2e/apprendre-avions.e2e.test.ts` (ce Mac,
fenêtre visible) et `tests/e2e/apprendre-vaisseaux.e2e.test.ts` (kerr-mini, plein écran) :

| Fichier | Résultat | Mesures |
|---|---|---|
| apprendre-avions | **6/6** (deux passages complets identiques) | F-35B en l'air en 11 s, vario +35 m/s ; AP : 3 000 m, 270°, 200 m/s exacts ; virage à la main à 2 999–3 000 m ; ILS Edwards 20/20 (470 m, 0,6 m, −0,8 m/s) ; F-35B posé sur le Ford à 0,5 m, 1,2 m/s, « OK » ; A320 : TOGA, AP1, ILS Le Bourget 20/20 ; crash, écran de perte, reprise |
| apprendre-vaisseaux | **8/8** | rotation arrêtée, rétrograde à 0,0° ; Ap 600 km ; CIRC 587 ± 1 km ; plan +10° pour 1 336,7 m/s ; amarrage ISS 0,08 m/s ; Ranger posé à Edwards 0,2 m/s ; Lander posé à 300,2 m du site (LPD +300 m), 0,8 m/s ; Ranger en orbite lunaire 100,0 ± 0,04 km |

**Ce que le vol réel a corrigé** dans les cours :
- le libellé exact des boutons de l'écran de perte ;
- l'inclinaison qui dépasse d'environ 12° après le relâcher ;
- l'alarme train rentré, normale juste après le décollage ;
- le jugement d'une orbite circulaire par `orbit.circular`, et non par Ap − Pe (la Terre est aplatie) ;
- un **défaut du jeu** : le Lander posé ne décolle pas avec U (noté dans PROBLEMES-A-REGLER) — **réglé le 11 novembre 2026** :
  départ vertical sur sa poussée vectorée jusqu'à 200 m ; revolé par l'e2e (leçon 10 : le Lander posé puis le Ranger, 9/9).

Captures : `docs/progress/apprendre/`, et dans les pages.

**Revérifié le 11 novembre 2026** (ce Mac, fenêtre visible) : `apprendre-vaisseaux` **9/9** en 84 s — les huit recettes comme le
6 novembre, plus le décollage lunaire du **Lander posé** (+10 m en 3 s, orbite 100,0 ± 0,04 km, note 20/20). Le premier passage avait
trouvé une **erreur WebGPU** à chaque image sur la Lune (le groupe 1 du matériau laissé lié au `shadeMark` du sol des mondes
raster, régression du jour), corrigée dans le même lot.

**Le 11 novembre 2026 aussi** : `apprendre-avions` **7/7** en 81 s (ce Mac) — les six recettes, plus le **décollage
automatique par U** du F-35B à Edwards (la vraie touche ; en l'air en 10,8 s, assiette 20,1° au plus, l'axe à 0,3°,
maintiens passés, aucun GCAS). Avant, U sur une piste lançait le décollage orbital, refusé (confirmé en vol : « the
engine (0.6 g) cannot hold the weight on Earth ») ; la leçon 3 du cours disait de ne pas compter sur U.

**Le 13 novembre 2026** (audit 3.3, ce Mac) : le cours décrivait l'écran de perte et F5/F9 tels qu'ils étaient ; il dit
maintenant « Reprendre N s plus tôt » (le vol et l'appareil perdus seulement) et ce que F5/F9 rendent d'un avion.
Revérifié par les e2e `resume-point` (2/2 : le point du Ranger refusé au F-35 placé depuis ; le F-35 repris 15 s plus tôt,
à 2 999 m pour 3 000) et `aircraft-save` (1/1 : carburant 2 499 kg, train sorti, volets ½, aérofrein, ALT 3 000 / A/T 160
rendus par F9). Aucune recette du cours n'a changé : `apprendre-avions` et `apprendre-vaisseaux` non relancés.

**Le 13 novembre 2026, suite** (audit 3.4, 3.5) : **Maj et Alt** ne sont la manette que tenues seules ou avec les touches
de vol (au bout de 0,1 s) — tenues pour un raccourci (⇧P, ⇧V, ⇧L…, Alt et la molette) elles ne la touchent plus ; **F7**
loin d'un porte-avions engage l'approche ILS sur la piste la plus proche, **U** en l'air est refusé et dit. Cours (VOL-AVIONS,
VOL-VAISSEAUX, les deux pages) mis à jour ; **revolés** : `apprendre-avions` **7/7**, `apprendre-vaisseaux` **9/9** (ce Mac) ;
e2e `modifier-keys` 2/2 et `aircraft-autokeys` 3/3.

**Le 13 novembre 2026, plus tard** (audit FX-07) : **l'A320 à la manette** a sa disposition (avant : celle d'un vaisseau — pas de
roulis au stick, X/Y les maintiens orbitaux) ; ce que la page du cours disait (« stick gauche tangage et roulis ») devient vrai pour lui.
**Revérifié** par l'e2e `a320-pad` (1/1 : 15° d'inclinaison en 2 s, Menu « AP1 engaged ») et `jetpad` (F-35, 5/5) ; les recettes du
cours, au clavier, inchangées et non revolées.

**Ce qui reste ouvert** :
- Le vol entièrement à la main par script : il faut écrire un régulateur, et le cours ne donne pas les gains.
- L'amarrage manuel à 6 degrés de liberté.
- Le tour de piste et le vol bas à la main, l'aller vers la Lune planifié, la catapulte et les brins du F-35C, le
  démarrage à froid de l'A320, l'Endurance et Gargantua, les pannes : non volés par les e2e.
- Aucun élève humain n'a encore suivi le cours.

Les copies et les rapports (non commités) étaient dans le dossier de travail de la session :
`learner-*.md`, `exam-*.md`, `learner2-*.md`.

## 2026-11-15 — PLAN-APPROCHES AP1 : le choix de l'approche changé, les leçons ILS revolées

Le choix automatique de l'extrémité et de l'approche (le vent, l'aide réelle de nav.dat, une piste trop juste, le sens d'arrivée)
remplace « la plus longue, face au vent ». `apprendre-avions` revolé en entier, ce Mac, fenêtre visible : **7/7**.
- Leçon 7 (Edwards) : l'**ILS 23L** réel (CAT I) choisi, 20/20, toucher à 270 m, 0,5 m de l'axe, −1,9 m/s.
- Leçon 10 (l'A320 du Bourget) : l'**ILS 07** réel choisi (la 09/27, 1 854 m, écartée pour l'A320 : il s'y était posé trop long et
  avait cassé son train lors d'un premier essai), 20/20, toucher à 666 m, 0,7 m de l'axe.
La page `apprendre-avions.html` dit encore « l'approche ILS du Bourget » sans piste : vraie.


## 2026-11-15 — PLAN-APPROCHES AP2 : la jonction planifiée, la leçon 7 revolée

L'ILS ne vole plus droit vers un point initial fixe à 18,5 km : il planifie sa jonction (dans l'axe depuis l'arrière de la
finale, sinon vent arrière à 6 km de son côté puis base ; 300 m sur le relief). La recette du cours ne change pas (`ilsStart`),
son comportement si : `apprendre-avions` revolé **7/7** — leçon 7 (Edwards, 12 km dans l'axe) ILS 23L 20/20, toucher à 270 m,
0,5 m de l'axe ; leçon 10 (A320, Le Bourget) ILS 07 20/20, 666 m. La page et VOL-AVIONS décrivent la jonction (le schéma dit
« jonction 16 km » au lieu de « IAF 18,5 km »). Les départs de loin sont vérifiés par `approach-join` (Nice, 4/4) et sans
navigateur à Edwards (8/8), pas par le cours.

## 2026-11-15 — PLAN-J6 J6-1 : le décollage automatique arme les choix du pilote, la leçon 3 revolée

Le parcours « décoller puis virer en ville » (e2e `parcours-ville`) a trouvé le F-35, après U, en palier à ~100 m et 210 m/s sur l'axe de
la piste, le pilote automatique réglé pendant la montée (cap, altitude, vitesse) ignoré, jusqu'à une colline : les maintiens engagés
pendant le roulage prenaient le manche du décollage pour celui du pilote et, lâchés à sa fin, tenaient la hauteur du moment. Depuis, les
choix faits pendant le décollage sont **armés** et deviennent ses maintiens à sa fin. Revérifié sur kerr-mini : `apprendre-avions` **7/7**
(leçon 3 : en l'air en 10,8 s, assiette 20,1°, axe 0,3°, 2 200 m / 210 m/s tenus) ; `takeoff-armed` 1/1 (2 500 m, 270°, 150 m/s armés à
16 s, tenus — 1 110 m au-dessus du terrain à 70 s, cap 269°). La page dit l'armement.

## 2026-11-15 — PLAN-APPROCHES AP3a : l'A320 sur la jonction, le cours revolé

Le FMGC de l'A320 vole désormais la jonction planifiée (cap et altitude du FCU, APPR armé sur la dernière branche) ; la leçon 10
(VOL-AVIONS, étape 9) le dit. La recette ne change pas : `apprendre-avions` revolé **7/7** — leçon 10 (Le Bourget) ILS 07 20/20,
toucher à 666 m, 0,7 m de l'axe ; leçon 7 (Edwards) ILS 23L 20/20, 270 m. Les départs de loin : `a320-approach-join` (Nice, 4/4).

## 2026-11-15 — PLAN-J6 J6-3 : le repos au sol jugé dans le plan du sol, le cours revolé

Après le roulage d'un ILS, le F-35 n'atteignait jamais le repos (une vitesse verticale résiduelle de −0,29 m/s dans le test 3D) : il glissait
de 0,27 m/s freins serrés et ⇧K refusait la sortie. Le repos se juge désormais dans le plan du sol. Revérifié sur kerr-mini :
`apprendre-avions` **7/7** (leçon 7, l'ILS d'Edwards, jugé sur son toucher), `landing` 5/5, `parcours-debarquer` 1/1 (ILS 05 de Toulon-Hyères
19,5/20, à l'arrêt 0 m en 10 s, sortie, 2,8 m de marche aller-retour, retour à bord, U : en l'air en 10,2 s). Rien ne change aux recettes du
cours.

**15 novembre 2026, soir — PLAN-APPROCHES AP7b (le directeur de vol, la pente publiée).** Le cours gagne le directeur de vol (leçon 7 :
le repère de guidage du HUD en manuel ; leçon 10, étape 9 bis : l'approche de l'A320 à la main sur les barres du FD, l'AP1 coupé n'étant
plus réengagé) et la pente publiée de chaque approche (3° le plus souvent, 4° à Marseille 31R). Revérifié sur ce Mac : `apprendre-avions`
**7/7** (l'ILS 23L d'Edwards ; LFPB 07 de l'A320 : 20/20, toucher à 669 m, 0,7 m de l'axe, −0,67 m/s), `fd-approach` 2/2 (la recette
« à la main sur le directeur » volée par une main scriptée, F-35 et A320, établis à 11,2 km), `crew-approach` 5/5. Les recettes
existantes ne changent pas ; l'étape 9 bis est nouvelle, volée par `fd-approach`.

**15 novembre 2026, soir — PLAN-APPROCHES AP8 (la roue).** Le chemin de la roue change dans le cours (leçon 7, leçon 10 étape 9 ;
apprendre-avions.html) : Tab › **Approche** (au lieu de Navigation › Approche ILS et de sa sous-roue de pistes). Les recettes de vol
ne changent pas ; `apprendre-avions` n'utilise pas la roue. Revérifié : `approach-wheel` 2/2 et `ils-runway` 1/1 (le choix de la
piste à la roue, en français, à Toulon-Hyères), par entrée réelle.

**16 novembre 2026 — l'alarme du train (GPWS mode 4A), la leçon 3 revolée ; la ligne d'horizon du HUD retirée.** La leçon 3 disait
l'alarme « train rentré trop bas » normale juste après le décollage : elle ne sonne plus pendant la montée initiale (`game/gear-warn.ts` :
train rentré, sous 152 m sol et 98 m/s, en descente, hors montée jusqu'à 457 m). Revolé : `apprendre-avions` « leçons 0 et 3 » 1/1 (ce Mac,
fenêtre visible) — à 223 m, +34,8 m/s, train rentré : plus d'alarme (avant : « MASTER WARNING · GEAR UP · TOO LOW », « Too low, gear! »).
La capture `av-l3-montee.jpg` remplacée ; l'« Auto-GCAS: recovered » qu'on y lit était déjà sur l'ancienne (non lié). Le schéma du HUD
(apprendre-avions.html) perd sa ligne d'horizon (retirée du HUD ce jour, Sam). L'Auto-GCAS qui reprenait la main pendant la montée de la leçon 3
(« fly up », « recovered — yours ») : sa prédiction comptait la hauteur de l'instant de l'envol comme une menace ; corrigé le même jour
(`game/gcas.ts` `gcasThreat` : pas de ressource quand le point le plus bas prédit est l'instant présent et que le jet s'en éloigne —
en montée, ou dans la minute qui suit l'envol sans descendre). Revolé sur kerr-mini (2/2, run `20261116-113827-appr-l3`) : la montée
est le pilote seul, +16 m/s à 117 m/s (le +35 m/s d'avant était la ressource du GCAS) ; capture remplacée, cours (tableau des recettes) à jour.

## 2026-11-24 — le ravitaillement en vol écrit pour d97a6ee4 (recette non revolée)

Le commit d97a6ee4 (21 novembre 2026, « fix(aar): stabilize probe-drogue capture, assisted mode cues, and hose-to-pod
alignment ») a changé la loi du ravitaillement en vol (`controller/aar.ts` : PD vertical amorti `kDz` 1,6 s, `wU` 0,55/s,
`vU` 2,5 m/s ; correction fine bornée à ±0,8 m ; visée auto à −2,5 m avec abandon quand la pointe passe le plan du panier ;
la main rendue en assisté au pré-contact, `arrived`) et les repères du HUD (`symbology.ts`, la ligne de l'assisté) sans
toucher au cours. Ce jour : VOL-AVIONS.md (partie I, leçon 9 : un paragraphe « Ravitaillement en vol » nouveau ;
partie II §4.1 : la loi détaillée) et apprendre-avions.html (leçon 9 : un encadré) écrits d'après le code ; le repère
du HUD affiche désormais les touches de manette réglées par le joueur (⇧ et Alt par défaut) au lieu de « SHIFT » / « ALT »
codés en dur.

**Ouvert** : la recette n'a **pas** été revolée. Ni l'e2e `aar` (automatique, contact et plein) ni une recette en
**assisté** (pré-contact atteint, `arrived`, gaz + jusqu'au contact, repère du HUD lu en FR et en EN, avec une touche de
manette remappée) n'ont été lancés après d97a6ee4 ; aucune capture refaite. Le cours ne cite pas de chiffre mesuré pour
le ravitaillement.

## 2026-11-24 — Vaisseaux, leçon 6 bis : points de Lagrange, orbite Halo, JWST (écrite, pas encore revolée)

La leçon 6 bis (VOL-VAISSEAUX partie I, apprendre-vaisseaux.html `#l6b`) et les lignes de la référence (§4.2 `orbit` vers un
point de Lagrange = l'autopilote Halo, `keep` au point et auprès de JWST ; §4.3 les missions HALO/LIBRATION/SURVOL ; §4.4 les
plafonds d'accélération) sont écrites d'après le code (`lagrange.ts`, `lagrange-plan.ts`, `lowthrust.ts`, `stationkeep.ts`,
`ui/fc/computer.ts`) après la revue de 07021ba5 (la phase des orbites Halo corrigée, les boucles L4/L5 refaites, le champ A_z
borné avec un message). **Aucune de ces recettes n'est revolée par un e2e** : `apprendre-vaisseaux.e2e.test.ts` ne les vole
pas ; `lagrange-jwst.e2e.test.ts` (autopilote Halo tenu 10 jours à la date du jour, ≤ 20 km et ≤ 1 m/s) est modifié mais
pas relancé. Les Δv cités viennent des tests unitaires du planificateur (`tests/lagrange.test.ts`), pas d'un vol en jeu.
Capture de la leçon à faire.

**Complété le 29 décembre 2026** : le planificateur attend maintenant le bon jour et pousse dans le sens de la marche. Volé par le vrai contrôleur, sans
affichage : l'Endurance jusqu'au JWST (3 187 + 484 m/s, 1,6 km, maintien à poste), le Ranger jusqu'aux Halo de L1 et L2 Soleil–Terre et de L1
Terre–Lune, et à L4 Terre–Lune. L'e2e de la leçon et sa capture restent à faire.

## 2026-11-26 — Vaisseaux, leçon 8 : la rentrée guidée et l'approche du Ranger (code changé, recette non revolée)

Le guidage de rentrée s'incline désormais d'abord du côté du site (`EntryGuidance.sided`), et le plané compte son énergie quand il
est passé loin de l'axe ou à court (`controller/computer.ts` approach). VOL-VAISSEAUX (leçon 8, §4.2) et apprendre-vaisseaux.html
(leçon 8) le disent. **Revérifié** : des vols complets de l'orbite à la piste sur kerr-mini (`scripts/live-entry.ts`) — Edwards posé
0,4 m/s et arrêté sur l'axe (il s'écrasait 4 fois sur 4 avant), Le Bourget et Kennedy posés ; le plané au banc sans page
(`tests/entry-glide.test.ts`, 5/5). `apprendre-vaisseaux.e2e.test.ts` relancé sur kerr-mini après le changement : **9/9**, la leçon 8 posée à 0,23 m/s.
**Ouvert** : aucune capture de la leçon refaite pour la page.


## 2026-12-01 — Avions, leçon 12 : la flotte, l'A320 ajouté, changer d'avion en vol (écrite et volée par son e2e)

Leçon 12 nouvelle (VOL-AVIONS partie I, apprendre-avions.html `#l12`) avec PLAN-GUERRE-AAA W1. **Revolé** :
`war-fleet.e2e.test.ts` sur ce Mac (1 pass, 160 s) — l'A320 ajouté tient sa place (< 80 m), Deux incarné à 9 m de sa pose
(ΔV 0,03 m/s), l'A320 puis le F-35 quitté incarnés à 0,0 m (ΔV 0), l'appareil quitté à ≤ 11 m de là où était le pilote, tous vivants,
formation revenue après chaque échange. Une capture gardée (`docs/progress/guerre/w1/w1-formation.jpg`, le plafond de 700 Mo de binaires) ; les autres hors du dépôt. **Ouvert** : la recette passe par `__bh`, pas par les
clics de la roue ; `apprendre-avions.e2e.test.ts` ne vole pas encore la leçon 12 ; l'A320 incarné sans tenue est monté de 3 000 à
3 593 m pendant l'escorte (pas d'AP engagé par la recette).

## 2026-12-01 — Avions, leçon 14 : voler endommagé (écrite et volée par son e2e)

Leçon 14 nouvelle (VOL-AVIONS partie I, apprendre-avions.html `#l14`) avec PLAN-GUERRE-AAA W4. **Revolé** : `war-damage.e2e.test.ts` sur
kerr-mini (3 pass) — l'aile gauche touchée : tenue à plat par la loi normale (0,3° au plus), couchée à −119° en 5 s en loi directe ; le
feu moteur : alarme, poussée ×0,49, panne, extincteur ; l'A320 : ENG 1 FIRE puis éteint par l'agent 1. **Ouvert** : la recette passe par
`__bh` (`damageHit`, `extinguish`), pas par un vrai combat ni la roue ; `apprendre-avions.e2e.test.ts` ne la vole pas.

## 2026-12-01 — Avions, leçon 15 : s'éjecter (écrite et volée par son e2e)

Leçon 15 nouvelle (VOL-AVIONS partie I, apprendre-avions.html `#l15`) avec PLAN-GUERRE-AAA W5. **Revolé** : `war-eject.e2e.test.ts` sur
kerr-mini (2 pass) — en mer avec Deux : voile à 1,5 s, 20 g, 8,1 m/s, posé dans l'eau, Deux en orbite puis incarné ; seul sur le plateau de
Canjuers : posé au sol, le débriefing d'éjection. **Ouvert** : la poignée passée par `__bh.camera.eject()`, pas par ⇧⌫ ni la roue ;
`apprendre-avions.e2e.test.ts` ne la vole pas.

## 2026-12-01 — Avions, leçon 16 : le combat tournoyant (écrite ; ce que fait l'IA, vérifié par son e2e)

Leçon 16 nouvelle (VOL-AVIONS partie I, apprendre-avions.html `#l16`) avec PLAN-GUERRE-AAA W6. Ce qu'elle dit des agresseurs et des ailiers
est vérifié par `war-dogfight.e2e.test.ts` (kerr-mini) et `tests/bfm.test.ts`. **Ouvert** : ses conseils au pilote (vitesse, couper à
l'intérieur) ne sont pas volés par un e2e — le joueur n'y est pas piloté.

## 2026-12-01 — Avions, leçon 8 : le porte-avions comme terrain d'approche aux instruments (écrite et volée par son e2e)

Ajout à la leçon 8 (VOL-AVIONS partie I, apprendre-avions.html `#l8`) avec PLAN-GUERRE-AAA W7 : le porte-avions dans les terrains de
l'approche, la récupération Case III armée par l'approche, le transit au-delà de 35 km. Volé par `war-cdg.e2e.test.ts` (kerr-mini,
20261201-193553) : R91 premier des terrains (45 km), choisi, armé « inbound, 45 km », Case III engagée à 35,0 km. **Ouvert** : la Case III
n'est pas volée jusqu'aux brins depuis 35 km dans cet e2e (les brins le sont depuis une finale à 2,5 km, brin 1, « Fair ») ; le B par
l'approche n'est pas volé.

## 2026-12-01 — Avions, leçon 17 : l'A320 ravitailleur (écrite et volée par son e2e)

Leçon 17 nouvelle (VOL-AVIONS partie I, apprendre-avions.html `#l17`) avec PLAN-GUERRE-AAA W8. Volée par `war-tanker.e2e.test.ts`
(kerr-mini) : l'A320 incarné, tuyaux déroulés, hippodrome au pilote automatique, Deux et Trois au contact ensemble, 1 200 kg chacun,
dégagés et revenus en formation. **Ouvert** : l'hippodrome piloté à la main pendant un contact n'est pas volé ; un virage pendant un
contact n'est pas éprouvé.

## 2026-12-03 — Avions, leçon 8 (F-35C aux brins) : le toucher et les ailiers (corrigé ; vérifié par unitaires et par l'e2e de la mission)

VOL-AVIONS partie I (paragraphe F-35C) et apprendre-avions.html (leçon 8) complétés : au toucher, plein gaz **sec**, nez tenu vers le pont jusqu'à
l'arrêt ; les ailiers rompent en finale et attendent au-dessus du navire. Trois défauts relevés dans les films de `promo-mission` (kerr-mini,
runs 7–9) sont corrigés dans `game/trap.ts`, `controller/trap.ts` et `controller/wingmen.ts` :
- un brin pris faisait cabrer l'avion (pente nulle demandée à pleine puissance) ;
- un rebond après le toucher, relu par le guidage d'approche comme « trop bas tout près », déclenchait un *wave-off* en postcombustion
  au-dessus des brins. Le brin pris quand même, le jet se dressait à 81° et restait posé à 48° ;
- l'ailier suivait son leader jusqu'au pont, à travers l'îlot.

**Vérifié** : `tests/trap.test.ts`, 12/12. Le nouveau test « on the Charles de Gaulle » (finale à 900 m, 72 m/s) donne un nez à 10–17° au plus
et 0° à l'arrêt. Selon l'ordre des suites, le LSO rejette parfois avant le toucher cette passe basse (« Cut ») : le brin est pris quand
même et le nez reste près du pont. Témoin positif : avec l'ancien `trap.ts`, le même test voyait 81°, puis 48° à l'arrêt. L'ailier en attente ne descend pas
sous 594 m. Mission refilmée sur kerr-mini (run 10, `20261203-023312-promo-mission`) : brin pris à 45,4 s, 17 m stables, à plat, à 14 m/s.
**Ouvert** : la passe de ce court final est notée « Cut » (trop basse tout près), ce qui relève de la finale de 900 m et non du toucher ;
l'attente de l'ailier n'est pas filmée.

## 2026-12-08 (nuit) — Vaisseaux : changer de vaisseau ne garde plus l'autopilote (code changé ; vérifié par l'explorateur, recettes non revolées)

L'explorateur des vaisseaux (PLAN-VERIFICATION-REELLE V6, `tests/verify/vessel-explore.test.ts`) a trouvé que changer de
vaisseau emportait l'autopilote et le maintien du vaisseau quitté : le vol stationnaire, l'amarrage, le maintien en station
ou un maintien prograde du Ranger continuaient sur le Lander ou l'Endurance. Le vaisseau pris part maintenant sans rien.
⌫ passe par `releaseFlight` (même effet qu'avant : maintien, autopilote, récupération, puis les modes d'un avion).

Non revolé en e2e : les recettes d'`apprendre-vaisseaux` qui changent de vaisseau en vol.

## 2026-12-08 (nuit) — A320 : ⌫ désarme NAV, LOC et l'approche ; « voler vers » arme vraiment la NAV (code changé ; vérifié par l'explorateur, recettes non revolées)

Le monde A320 de l'explorateur (PLAN-VERIFICATION-REELLE V6 : l'avion vole 6 s avant d'être exploré, son AP1 s'engage alors) a
fait changer deux choses que le joueur peut voir :

- **⌫ désarme aussi ce qui n'est qu'armé** : une NAV armée (ou le LOC, l'approche) survivait à ⌫ et reprenait l'avion un
  instant plus tard. ⌫ tire maintenant le cap dès que quelque chose est armé.
- **« Voler vers » sans plan préalable** (la carte, TARS) disait « NAV armed » sans rien armer : la FMGC lisait encore l'état du
  plan de l'image d'avant. L'AP1 tenait le cap au lieu d'aller au point. La NAV est maintenant armée puis engagée à l'image suivante.

Non revolé en e2e : les recettes A320 de la leçon de navigation (à revoler au prochain passage d'`apprendre-avions`).

## 2026-12-08 (soir) — Avions, leçon 0 et porte-avions : chaque version ses automatismes, le changement d'appareil au ralenti (code changé ; vérifié par l'explorateur, recettes non revolées)

Le banc de mutation (PLAN-VERIFICATION-REELLE V4) a fait changer trois choses que le joueur peut voir :

- **Les brins et la catapulte sont au F-35C, l'appontage vertical et le décollage court au F-35B.** Avant, un ordre direct, de TARS
  ou de `__bh`, posait un B sur les brins ; un A320 près d'un porte-avions était même placé sur la catapulte avant d'être refusé.
- **Après l'éjection, la catapulte est refusée** avant de rien placer. Avant, elle replaçait l'avion abandonné sur la navette, ce qui
  ouvrait un nouveau vol. Le pilote automatique (**U**), NAV, « voler vers » et le suivi de terrain sont aussi refusés après
  l'éjection : l'explorateur, qui lit maintenant les maintiens, les voyait s'engager sur l'avion abandonné.
- **Changer d'appareil remet la manette au ralenti** dans les deux branches du code. L'une gardait la poussée du F-35, si bien
  qu'un A320 pris après une course au décollage arrivait en TOGA, avec son A/THR armé.

Les refus de l'A320 disent leurs propres mots (« Orbite : celle du F-35… »), plus « Celui du F-35 — pas de l'A320 ».

**Vérifié** : l'explorateur parcourt six mondes, de 16 à 46 états chacun, 0 cause ; les ordres de chaque monde s'engagent ; les
6 témoins passent ; 183 tests unitaires ciblés (porte-avions, appontage, catapulte, relâchement, ordres, A320, i18n…).
**Ouvert** : `apprendre-avions.e2e.test.ts` n'est pas relancé. Les recettes des leçons de porte-avions volent la bonne version (B pour
l'appontage, C pour les brins) ; c'est à confirmer en les revolant.

## 2026-12-08 — Avions, leçons 0, 4, 7 et 15 : un seul automatisme à la fois, rien après l'éjection (code changé ; vérifié par l'explorateur, recettes non revolées)

L'arbitre `controller/guidance.ts` (PLAN-VERIFICATION-REELLE V2, décision D1 de Sam) applique désormais « le dernier ordre gagne » à
15 automatismes. Avant, orbite, attente, break et ⇧X ne coupaient rien et n'étaient coupés par rien ; la formation sur un appareil se
posait par-dessus un ravitaillement ; plusieurs automatismes s'engageaient encore sur l'épave après l'éjection. Ces 51 cas
ont été trouvés et sont maintenant refusés sur le vrai contrôleur. Leçon 4 : le cours disait que ⌫ ne coupait pas les maintiens du jet,
c'était faux, il les coupe (FLT-2). La leçon est corrigée.

**Vérifié** : `bun run check:explore` (profondeurs 2 et 3, 0 cause ; témoins positifs), 229 tests unitaires ciblés.
**Ouvert** : `apprendre-avions.e2e.test.ts` n'a pas été relancé. Aucune touche des recettes ne change, mais une recette qui enchaînait
deux automatismes en comptant sur leur cumul se comporte autrement. L'atterrissage de l'autopilote de guerre n'est pas exploré
(il faut un monde avec mission, V7).

## 2026-12-08 — Avions, leçon 9 : les règles du tuyau prouvées ; l'atterrissage de l'autopilote de guerre exploré (code inchangé ; recettes non revolées)

L'explorateur `tests/verify/aar-explore.test.ts` (PLAN-VERIFICATION-REELLE V7, §5 undecies) pilote le vrai `aarStep` à travers les
manœuvres de la leçon 9, enchaînées de toutes les façons sur 6 pas : 2 267 états, 0 contre-exemple. Il vérifie que chaque
manœuvre obtient ce que le cours promet (pré-contact puis autorisation, contact doux, rebond trop vite, bord, flux dans la plage,
breakaway au fouet, recul de 15 m et 6 s, départ plein) ; un banc de mutation le confirme (99,2 %). Le monde `war-land-B`
explore l'atterrissage de l'autopilote de guerre : son approche ILS, brins ou pont est la sienne et ne le coupe pas.

**Vérifié** : la règle du tuyau, sur le vrai code ; rien du cours n'est faux. **Observé, écrit au cours** : sans le « cleared contact »,
le panier se verrouille quand même (comme un vrai). **Ouvert, inchangé** : le pilotage du jet derrière le panier (modes automatique,
assisté et manuel, `controller/aar.ts`) n'est pas exploré, et l'e2e `aar` n'a pas revolé la recette de d97a6ee4.

## 2026-12-08 — Avions, leçon 12 : incarner un ailier du même type n'emporte plus les automatismes (code changé ; vérifié par l'explorateur, recette non revolée)

L'explorateur de la flotte (`tests/verify/fleet-explore.test.ts`, PLAN-VERIFICATION-REELLE V7) a trouvé ceci : prendre un F-35 de
la flotte depuis un F-35 gardait l'ILS, l'orbite, le rendez-vous du ravitaillement ou l'AP de l'appareil quitté. La page ne
change de véhicule, ce qui efface tout, que si le type change. `possess` efface maintenant lui-même. La leçon 12 disait déjà que
les tenues ne suivaient pas ; elle dit maintenant que rien ne suit, même vers le même type (VOL-AVIONS et apprendre-avions.html).

**Vérifié** : l'explorateur (249 états, 0 contre-exemple), 18 chemins de vivacité, le banc `fleet` à 90,7 %. **Ouvert** : l'e2e
`war-fleet` et `apprendre-avions.e2e.test.ts` ne sont pas relancés.

## 2026-12-08 — Avions, leçon 12 et A320 : l'A320 repris ne revole plus sur l'AP qu'on lui a laissé (code changé ; vérifié par l'explorateur, recettes non revolées)

En étendant FLT-3 au FMGC de l'A320 lu sur le F-35 (PLAN-VERIFICATION-REELLE V10), l'explorateur de vol a trouvé
`[air-A320] ap → switch:f35`. Le changement d'appareil (`clearAircraftModes`) ne touchait pas au FMGC : AP1 et NAV armé
restaient engagés, et l'A320 repris après un tour en F-35 revolait sur eux. La sonde l'a montré encore engagé 3 s après la
reprise. VOL-AVIONS affirmait déjà que le changement d'appareil coupait l'AP/A/THR de l'A320 : c'était vrai de ⌫ seulement.
`Fmgc.letGo` le fait maintenant, en silence (aucune alarme de déconnexion à la reprise).

**Vérifié** :
- l'explorateur de vol, 10/10, dont un nouveau témoin positif (`letGo` neutralisé : le défaut revient) ;
- les explorateurs de la flotte et des vaisseaux ;
- les 10 tests de l'A320 (33/33).

**Ouvert** :
- `apprendre-avions.e2e.test.ts` n'est pas relancé ;
- aucune recette du cours ne passe d'un avion à l'autre en vol.

## 2026-12-08 (soir) — Avions, leçon 9 : le pilotage derrière le panier exploré ; un dépassement par vent consigné (code inchangé ; recettes non revolées)

L'entrée « Ouvert, inchangé » ci-dessus est en partie fermée : `tests/verify/aar-law-explore.test.ts` fait voler le vrai
`aarJet` en boucle fermée sur 42 cas : modes, côtés, 6 et 10 km, vent, et gestes du pilote en plein ravitaillement.

- **Tient** :
  - en automatique, la manette fait passer en assisté et le manche à fond en manuel ; rien d'autre ne change le mode ;
  - pente et manette restent bornées ;
  - un pilote qui coopère finit plein et autorisé au départ ;
  - le nez ne passe jamais à moins de 30 m du centre du ravitailleur.
- **Défaut consigné, non corrigé** : par vent, après une rupture ou une déconnexion, la nouvelle approche dépasse sa visée
  d'une dizaine de mètres. La sonde passe 4 à 5,4 m au-delà du panier. La leçon 9 (VOL-AVIONS) le dit maintenant et donne le
  geste : reculer à la position d'attente avant de repartir.
- **Observation** : en manuel, les tenues posées par la loi restent ; manche lâché, le jet peut dériver vers le
  ravitailleur.
- **Ouvert** : l'e2e `aar` n'a toujours pas revolé la recette de d97a6ee4.

## 2026-12-08 (soir) — A320 au sol : le repoussage s'arrête au changement d'appareil (code changé ; vérifié par l'explorateur, recettes non revolées)

`tests/verify/a320-ground-explore.test.ts` (PLAN-VERIFICATION-REELLE V6) a trouvé ceci : passer au F-35 pendant un
repoussage de l'A320, puis reprendre l'A320, et l'avion repartait poussé à 1,5 m/s. Le changement d'appareil arrête
maintenant la poussée ; le tracteur reste attelé, et Fin reprend ou dételle. Les recettes du cours au sol (leçon « Au poste »)
ne changent pas : on ne quitte pas l'avion pendant un repoussage. VOL-AVIONS dit désormais que ⌫ ne touche pas au tracteur
et que le changement d'appareil l'arrête.

**Vérifié** : l'explorateur au sol (41 états à la profondeur 3, 0 contre-exemple), son témoin positif, le graphe de
simulation. **Ouvert** : aucun e2e du repoussage n'est relancé.

## 8 déc. 2026 (au soir) — Leçon 15 : les armes après l'éjection et sur l'A320 (V7, le combat)

La leçon 15 dit maintenant qu'après l'éjection les armes sont refusées (« Éjecté : plus d'armes »). Elles le sont aussi
quand on passe sur l'A320 en plein combat (« Armes : celles du F-35 »). L'explorateur du combat
(`tests/verify/combat-explore.test.ts`) a trouvé que l'A320 tirait les missiles, les leurres et le canon du F-35, et que
l'épave tirait ses leurres et son canon. La recette de la leçon (la poignée, la voile, la roue une fois posé) ne change pas.

**Vérifié** : l'explorateur du combat (12 états, 100 transitions, 0 cause ; trois témoins positifs), `tars-tools`.
**Ouvert** : aucun e2e de combat ni de la leçon 15 n'est relancé.

## 9 déc. 2026 — Leçon 4 : l'autopilote à la souris, depuis la barre du haut (PLAN-MENU-HAUT MH4)

La leçon 4 de VOL-AVIONS et sa page illustrée disent maintenant que la barre du haut d'un avion porte ses puces : AP,
A/THR, TRAIN et NAV. Un clic fait comme la touche, et la puce s'allume quand le système est engagé.

**Vérifié** : l'e2e `topbar-crafts` 3/3 (headless, M1 Max), sur un F-35 en vol au-dessus des Alpes, figé puis avancé
pas à pas :
- AP engage les tenues (6 500 m) puis les relâche ;
- A/THR tient 174 m/s ;
- TRAIN bascule.

**Ouvert** : les recettes de la leçon 4 ne sont pas revolées (inchangées). La capture de la page n'est pas refaite.

## 9 déc. 2026 (après-midi) — Leçon « Autres modes » : le manche coupe l'orbite (V11 lot 5)

Le cours (VOL-AVIONS, « Autres modes ») et sa page disent maintenant que le manche en roulis coupe l'orbite comme l'attente.
L'explorateur l'a trouvé en volant l'orbite jusqu'à sa fin : le manche tenu 30 s ne la coupait pas. L'orbite vole par sa
propre loi (`orbitJet`), et le pas du jet rendait cette loi avant d'arriver au test du manche (`modesStep`) : ce test ne
s'exécutait jamais. Il est maintenant dans `orbitJet`. L'attente et le break, eux, étaient déjà coupés par le manche.

**Vérifié** : l'explorateur (`flight-explore`, la fin « orbit » volée manche tenu : coupée ; avant le correctif, toujours
engagée après 30 s — le même test, sur l'ancien code). **Ouvert** : aucune recette e2e ne vole l'orbite ; la capture de la
page n'est pas refaite.

## 9 déc. 2026 (soir) — Leçon A320 « Remise de gaz » : l'appui sur TOGA, le touch-and-go, la fin du vol (V10 lot 10)

Le cours (VOL-AVIONS, la remise de gaz de l'A320 et le FMGC) dit maintenant ce que fait le FMGC :
- la remise des gaz est l'appui sur TOGA, une seule fois ;
- en touch-and-go, TOGA posé sur la piste remet les gaz au décollage ;
- posé et ralenti, le vol est terminé quelle que soit la phase.

L'explorateur des phases (`a320-phases-explore`) a trouvé trois défauts :
- les manettes laissées sur TOGA relançaient la remise des gaz à chaque image une fois l'approche revenue ;
- un atterrissage hors phase d'approche laissait le vol dans sa phase, et le décollage suivant n'en était pas un ;
- une seconde approche en phase de remise des gaz refusait TOGA.

**Vérifié** : l'explorateur et trois tests ciblés sur le vrai `Fmgc`, qui échouent sur l'ancien code ; les 185 tests A320
(dont les vols ILS et l'approche) passent. **Ouvert** : aucune recette e2e ne vole une remise des gaz de l'A320 ni un
touch-and-go ; la page illustrée ne décrit pas ce détail et n'a pas changé.

## 9 déc. 2026 (soir) — Leçons 9 et 12 : la nouvelle approche du panier et le ralliement d'une place dans l'axe (V7, cinquième lot)

Le cours (VOL-AVIONS) dit maintenant :
- **leçon 9, le ravitaillement** : en assisté, la visée libre ne va plus qu'à 1,5 m devant la pointe (2,5 m avant). La
  visée automatique ralentit avant de s'arrêter au pré-contact. Le « défaut connu » de la nouvelle approche par vent est
  corrigé, sauf un cas : côté gauche, après avoir reculé à la manette en contact, 4,3 m au-delà du panier ;
- **leçon 12, la flotte** : une place dans votre axe (la quatrième du V et du losange, la file) se rejoint par le côté.
  L'ailier ne descend pas, et ne monte pas, à travers votre avion. Il reste un cas : la place 4 serrée du losange,
  dépassée par l'arrière, peut encore toucher votre avion.

**Vérifié** :
- l'explorateur du jet derrière le panier (`aar-law-explore`) : 42 vols, 36 menés au bout ; des 4 dépassements consignés,
  il n'en reste qu'un, 4,3 m ;
- l'explorateur de la loi de formation (`formation-explore`) : 2 448 vols, dont les nouveaux départs « empilés » à 40 m
  au-dessus et au-dessous du leader ; des 11 croisements consignés, il en reste 3 (0,2 à 2,1 m) ; aucun nouveau ;
- l'e2e `aar` (headless, M1 Max) : 3/3 ; contact 139 s avant la fin, 5 947 kg à bord, aucun avis de résolution.

**Ouvert** : aucune recette e2e ne vole un ralliement de patrouille à la place 4 ; les pages illustrées ne décrivent pas
ce détail et n'ont pas changé.

## 11 déc. 2026 — Le cours des drones : la page illustrée et la leçon 8 (PLAN-DRONE-SIM-AAA DS10b, branche `drone-sim`)

- **Nouveau** : [apprendre-drones.html](../apprendre-drones.html), la version illustrée de la partie I de
  [VOL-DRONES](../VOL-DRONES.md) (leçons 0 à 8), écrite depuis ce texte ; ses captures viennent des e2e des lots DS2 à DS10
  (`docs/progress/drone-sim/`) et, pour la leçon 8, de l'e2e `drone-lessons` (`docs/progress/apprendre/drones-*.jpg`).
- **Revolé** : les recettes de la leçon 8 par l'e2e `drone-lessons` (M1 Max sans fenêtre, une manette Xbox simulée tenue par un
  pouce de test) : tenir sa place (100/100), se poser sur la cible (95/100), le premier flip (99/100) ; 27 contrôles.
- **Corrigé en route** : la leçon 3 donnait A/D pour tenir sa place contre le vent — c'est le lacet ; le roulis est Q/E (A/E sur
  AZERTY). La leçon 7 et le §5 plaçaient la ligne de course de l'OSD en haut : elle est en bas au centre depuis ce lot.
- **Ouvert** : les recettes des leçons 0 à 7 ne sont pas revolées par un e2e de ce cours (leurs e2e de lot les ont volées : `drone-flight`,
  `drone-radio`, `drone-crash`, `drone-air`, `drone-tune`, `drone-photo`, `drone-families`, `drone-race`) ; le carré et le slalom
  ne sont volés que par les tests unitaires du jeu (`dronesim-lesson-game` : le carré) ; aucun examen par un LLM élève n'a encore
  été fait sur ce cours.


## 11 déc. 2026 — Le cours des drones : la leçon 9, à plusieurs (PLAN-DRONE-SIM-AAA DS11, branche `drone-sim`)

- **Nouveau** : la leçon 9 de [VOL-DRONES](../VOL-DRONES.md) et de [apprendre-drones.html](../apprendre-drones.html) — le drone
  dans une salle (vu avec son modèle, entendu), la course de drones de salle (le panneau, le compte à rebours, les couloirs, les
  temps confirmés, le classement), la carte DRONE de la console Crew.
- **Revolé** : sa recette « à deux » par l'e2e `drone-room` (deux pages, une manette Xbox simulée par page tenue par un pilote de
  test) : passé, en fenêtres visibles sur le M1 Max (run `20261211-145211`) — Ben 225,60 s, Ana 230,13 s, les deux temps
  confirmés, le même classement chez les deux.
- **Ouvert** : la carte Crew n'est vue que par ses tests unitaires (aucun e2e avec un écran d'équipage suivant un drone) ; les
  captures de la leçon 9 ne sont pas encore dans la page illustrée.

## 11 déc. 2026 — Prendre le drone depuis l'écran titre (DS14, branche `drone-sim`)

- **Nouveau** : la leçon 0 de [VOL-DRONES](../VOL-DRONES.md) dit d'abord « En drone » sur l'écran titre (ou la pause › Changer de
  mode) : l'onglet du drone, sa fiche, où voler, une course ou une leçon — le drone y est posé, désarmé.
- **Revolé** : par l'e2e `title-drone` (kerr-mini) — Paris lancé d'un clic : le 5″ posé à 0,0 m du lieu, cap 314° face à la tour,
  au sol, désarmé.
- **Illustré** : la leçon 0 d'[apprendre-drones.html](../apprendre-drones.html) montre l'écran « En drone » et Paris en FPV,
  captures de l'e2e `title-drone` sur kerr-mini (`docs/progress/drone-sim/ds14-*.jpg`).

## 11 déc. 2026 — La leçon 10 à la Parrot Flypad ; ALT HOLD qui tient à manche centré (branche `drone-sim`)

- **Nouveau** : le geste de la leçon 10 de [VOL-DRONES](../VOL-DRONES.md) à la Flypad (ou tout manche de gaz qui revient au
  centre) — armer manche en bas (A), R1 pour ALT HOLD, lâcher le manche : il s'engage au sol et le drone y reste ; pousser pour
  monter, lâcher pour tenir.
- **Revolé** : par l'e2e `flypad` sur kerr-mini (run `20261211-200309-flypad`, 15 contrôles) — engagé au sol il reste (0,1 m),
  le manche monte à 3,7 m/s (≤ 5), lâché il tient 9,7 → 9,6 m en 3 s.
- **Corrigé** : avant ce lot, ALT HOLD engagé manche centré montait sans fin (le stationnaire pris à 50 % des gaz) ; la recette de
  DS13 à la manette Xbox (gâchette tenue) n'en dépendait pas.
- **Illustré** : la leçon 10 d'[apprendre-drones.html](../apprendre-drones.html) montre le drone en ALT HOLD à la Flypad
  (`docs/progress/drone-sim/ds13-flypad-alt-hold.jpg`, e2e `flypad` sur kerr-mini).

## 11 déc. 2026 — Le cours des drones : la leçon 10, ALT HOLD et la carte ; toute la manette (PLAN-DRONE-SIM-AAA DS13, branche `drone-sim`)

- **Nouveau** : la leçon 10 de [VOL-DRONES](../VOL-DRONES.md) et de [apprendre-drones.html](../apprendre-drones.html) — ALT HOLD
  de Betaflight sur les FPV (T, RB ; le manche des gaz centré tient la hauteur), la carte tactique de l'OSD (M plein écran, L3, la
  croix ← →) ; le tableau de toute la manette en leçon 1 ; l'aide-mémoire des touches et des modes (ALTH).
- **Revolé** : sa recette par l'e2e `drone-pad` étendu (étape 3b), en fenêtre visible sur le M1 Max (run `20261211-174426`,
  30 contrôles) — ALT HOLD engagé à 7,4 m, la hauteur tenue 7,2–7,9 m 5 s la gâchette lâchée, le manche gauche montant à 4,1 m/s ;
  la carte dans son coin (225 px), plein écran sur M (1 050 px) et retour ; la croix ← → 200 → 500 → 100 m ; ↑ ↓ 30° → 35° → 30° ;
  L3, LB, View (ALT HOLD coupé). Les nombres de « réussi quand » (±1 m 10 s, 4–5 m/s) : `tests/dronesim-althold.test.ts`.
- **Ouvert** : R3 (la photo, un téléchargement) n'est pas pressé par l'e2e ; T et M au clavier ne sont volés que par M (T par
  l'explorateur, `droneSystem`).

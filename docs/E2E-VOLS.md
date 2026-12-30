# Les e2e qui volent — placer, attendre, piloter, et pourquoi ils échouent

Complément de [E2E.md](E2E.md) (le labo, lancer, écrire) et de [BH-API.md](BH-API.md) (chaque membre de `__bh`) pour
tout test qui fait voler un appareil : avion (F-35, A320), vaisseau (Ranger, Lander, Endurance), au sol, en vol, en
orbite. La physique de chaque appareil est dans [VOL-AVIONS.md](VOL-AVIONS.md) et [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md).

Ce document vient d'une analyse de l'historique du projet (6 novembre 2026) : **4 034 lancements d'e2e** relevés dans
330 transcriptions de sessions Claude (26 sept. → 6 nov.), leurs résultats et ce qui a été corrigé ensuite ; les
1 084 messages de Sam ; la mémoire des sessions ; la lecture du harnais (`tests/e2e/lib/`) et des 396 fichiers e2e.
Les chiffres sont ceux de cette analyse, avec ses limites (§1.4).

*Rédigé le 6 novembre 2026, code à `6d11d6b5`. Le code fait foi : un écart constaté se corrige ici.*

---

## 0. En bref — les treize règles

1. **Lancer avec `bun run e2e <nom>`** (le préchargement enregistre télémétrie et rapports), jamais `E2E=1 bun test`
   seul pour un vrai essai. **Garder toute la sortie dans un fichier** et y chercher `(fail)` et le résumé ; jamais
   `| tail` : 677 lancements sont restés sans verdict à cause d'un `tail`/`grep`.
2. **Ce Mac : fenêtre visible** (`~/.kerr-lab/config.json` `{"chrome": "window"}`, Sam, 4 nov.) ; **kerr-mini : plein
   écran**. Tests courts (1–2 min), répartis sur les deux machines ; continuer à travailler pendant qu'ils tournent.
3. **Changer d'appareil d'abord, attendre `__bh.fleet.active`, placer ensuite.** Le premier passage à un avion le
   pose sur une piste et écrase un placement fait trop tôt.
4. **Un placement remet tout à zéro** : manette 0, autopilote et maintiens coupés, réservoirs pleins, volets rentrés,
   train décidé à la première image. Régler carburant, volets, train, poussée et autopilotes **après** le placement.
5. **`flyAt` mesure la hauteur sol une seule fois, sur le relief chargé à l'appel.** Placer, geler, attendre 3 s de
   tuiles calmes, replacer (`tests/e2e/lib/place.ts` `placeLow`).
6. **`jetToggle` bascule, il n'enclenche pas**, et il refuse tant que le jet ne vole pas en mode avion. Le garder
   sous condition (`if (c.jetModes.alt === null)`) ou utiliser `apSet({ ap: true, athr: true, alt, spd })`, après
   quelques pas. Sans autothrottle, un jet placé par `flyAt` plane manette à 0 jusqu'au sol.
7. **Un vol jugé = un seul appel `app.js`** : `freeze(true)`, pas fixes `step(1/30)`, sortie sur `ourLanded` ou
   `airFlight.failure`, plafond en pas. Le gel n'arrête ni le rendu ni le chargement ; `step` ne rend rien.
8. **Attendre une condition, jamais une durée** : `app.settled()`, `app.dataSettled()`, `app.waitProgress()`. Plafonds :
   données 30–60 s, un noyau 90 s, une première compilation à froid 180 s, et un échec qui dit ce qui manque.
9. **Hauteurs : savoir quel datum** — `geoNow().alt`, `status().altKm`, `jetModes.alt` sont au-dessus de la mer ; l'AGL
   se lit avec `__bh.sys.heightOverGround` (tableau dans [BH-API.md](BH-API.md#__bh--the-pages-automation-handle)).
10. **Vue cockpit par défaut**, puis `__bh.refresh()` et `__bh.camera.viewReset()` après chaque placement, changement
    d'appareil ou import, et quelques pas avant de photographier.
11. **Un crash met le jeu en pause** (écran « craft lost ») : il bloque les clics suivants. Le détecter, et
    `__bh.game.pause(false)` avant le vol suivant ; ou `damage: false` quand la casse n'est pas le sujet.
12. **Captures à chaque état jugé**, regardées, montrées à Sam dans T3 ; une bannière remplie (`// Duration:`,
    `// Done when:`) ; `expect(app.cdp.errors).toEqual([])`. **La bannière montre le déroulement, pas un résumé**
    (Sam, 17 nov. 2026 : « moins de blabla, plus d'infos sur le déroulement ») : une ligne sur ce que le test prouve,
    puis l'étape en cours numérotée (`Étape 3/7`), son compteur dès qu'elle attend ou boucle (zone x / y, repos s / 600,
    tronçon k / n), les étapes finies avec leur résultat, les valeurs que le test juge et le temps écoulé / estimé
    ([E2E.md](E2E.md), la bannière, point 6). Un avion gelé pendant une attente doit se voir « en attente de … »,
    jamais sembler bloqué.
13. **Un avion d'e2e vole comme un pilote le ferait, et le test l'asserte** (Sam, 16 nov. 2026 : « les tests e2e en avion doivent
    être parfaits »). Jamais d'avion qui plane manette à 0 pendant une attente de données : **geler** (`__bh.freeze(true)`) entre le
    placement et la fin des attentes, puis replacer et engager. Une fois en vol, asserter à chaque phase **ce qui est réellement
    appliqué** : autopilote et autothrottle engagés (`jetModes.alt`/`spd` non nuls), **la poussée** (`pilot.engineNow` > 0 en croisière,
    pas le levier `pilot.throttle`), **le train** selon la phase (sorti et verrouillé avant le toucher, rentré en croisière), la
    vitesse au-dessus du décrochage et une assiette plausible (pas de 50° de cabré à 60 m/s laissé 30 s) ; **au sol, sur la piste,
    l'axe** : aligné avant la mise en puissance (écart de cap et écart latéral à l'axe bornés), tenu pendant le roulage jusqu'à la
    rotation (Sam, 16 nov. : un A320 vu mal aligné au décollage). Un geste manuel (manche,
    manette) se rend : l'avion est repris (autopilote réengagé ou pilotage scripté) et l'état d'après est asserté. Un état absurde
    qui laisse passer le test est un défaut du test.

---

## 1. Le constat : ce que dit l'historique

### 1.1 Les chiffres

| | Valeur |
|---|---|
| Lancements d'e2e et de labo relevés | 4 034 (ce Mac 2 877 · kerr-mini 1 127 · kerr-pc 30) |
| Avec verdict | 3 114, dont **68 % réussis** (923 échecs, 83 erreurs, 4 dépassements) |
| Sans verdict | 677 (sortie coupée par `tail`/`grep`) + 99 illisibles |
| Réussite par type | local 71 % · à distance 64 % · flight lab 32 % · A/B 77 % |
| Réussite par période | 1–10 oct. 57 % · 11–20 oct. 54 % · 21–31 oct. 69 % · 1–6 nov. 83 % |
| **Échec par domaine** | **vol / autopilote / atterrissage 56 %** (312/553) · interface, HUD, son, réseau, TARS 51 % · autres 25 % · rendu et décor 18 % |
| Durée d'un e2e local (selon bun) | médiane 43 s, 90ᵉ centile 5,9 min |
| Lancement détaché sur le mini (mur) | médiane 4,6 min, 90ᵉ centile 19 min |
| Temps cumulé (lancements parallèles comptés chacun) | ≈ 210 h, dont 72 h où l'agent attendait, 55 h dans des lancements ratés, 24 h sans verdict |
| Lancements de plus de 10 min | 228 (95 h ; 77 ratés) |
| Relances du même fichier dans la même session | 73 % des lancements |

L'impression de Sam se vérifie : **les tests qui volent échouent trois fois plus que ceux du rendu.** 40 % des échecs
ont une cause « de vol » (train, crash, autopilote, poussée, temps, position).

### 1.2 Les causes d'échec, classées

Sur 1 010 échecs classés par mots-clés (classement juste à environ 65–70 % sur un contrôle manuel de 45 cas : ordre de
grandeur, pas mesure exacte) :

| Cause | Échecs | Exemple réel |
|---|---|---|
| crash, atterrissage | 127 | `Received: "Ranger: the gear collapsed on Earth at 9 m/s"` |
| réseau multijoueur, TARS | 109 | |
| autopilote, guidage | 101 | `waitFor(__bh.camera.pilot.auto === "circularize"): 10000 ms` |
| exception JS (test ou page) | 96 | `ReferenceError: n is not defined` |
| image, pixels, perf | 91 | |
| bouton non cliquable sous un calque | 81 | `[data-testid=topbar-settings] is not clickable: … div#loading.intro` |
| train, contact sol | 72 | `the gear collapsed on Mars at 163 m/s` |
| position, altitude | 62 | `the tripod … held on its ground — Expected < 1 / Received 1410548` |
| page jamais chargée, compilation | 54 | `waitFor(… firstFrameDoneAt > 0 …): 180000 ms, last false` |
| assertion sans libellé | 49 | |
| tuiles, streaming | 32 | `the orthophotos not all in within 90 s: {"pending":246,…}` |
| temps (gel, pause, accélération) | 25 | `the rain … silent paused` (un crash avait mis en pause) |
| budget de taille des shaders | 21 | `shadeLite: 8055 inlined lines, over its budget of 8030` |
| Chrome / DevTools | 18 | `Chrome's DevTools connection closed` |
| poussée | 15 | |
| dérive des vols de référence | 11 | `entry-glide-edwards.alt: 5.50348 vs 5.50505 (≤ 5.5e-9)` |
| IGN 429 | 5 | |

### 1.3 Ce que les échecs étaient vraiment

- **De vrais défauts du jeu trouvés par les tests** (campagne d'autopilotes du 7 oct.,
  [CAMPAGNE-AUTOPILOTES-2026-10-07.md](CAMPAGNE-AUTOPILOTES-2026-10-07.md)) : entrées Ranger 0/4 → 4/4, planés vers la
  piste 2/7 → 7/7, Lander 0/4 → 4/4, rendez-vous ISS réparé. Les corrections du code dominent pour le train (27 des 60
  épisodes) et les crashs (36/92).
- **Des défauts du test** : dans ~40 % des épisodes, seul le test a été modifié avant la relance. Exemples : des
  degrés pris pour des radians (`geoNow()` rend des degrés), un tiret long dans « Paris – Le Bourget » comparé à un
  tiret court, un texte anglais attendu sur une page en français, `airInfo().agl` (n'existe pas), `c.last?.alt`
  (n'existe pas, 9 fichiers), une regex doublement échappée.
- **De l'instable ou de l'environnement** : 31 % des relances sans aucune modification ont réussi. Chromes orphelins et
  chaleur (2 nov.), GPU partagé avec d'autres applications (3 i/s), mini sans internet, IGN 429.
- **Les causes réglées par le seul test** : exception JS (44/75), position (27/49), non cliquable (32/63), son (11/13),
  temps (14/22). **Par simple relance** : tuiles (12/30), chargement et compilation (10/36) — l'environnement.

### 1.4 Limites de cette analyse

Durées murales prises sur les horodatages des transcriptions (attente de permissions comprises) ; heures additionnées
sur des lancements parallèles ; suivis des tâches détachées du mini rapprochés dans la même session seulement ;
modifications faites par des sous-agents ou par Sam comptées comme « simple relance » ; classement des causes par
mots-clés.

---

## 2. Lancer

```bash
bun run e2e landing                       # ici (fenêtre visible), un fichier ; sortie au terminal
bun run e2e landing > remote-results/landing.log 2>&1; grep -nE "\(fail\)|^ *[0-9]+ (pass|fail)|error:" remote-results/landing.log
bun run e2e --each gear landing runway-wind   # un bun test par fichier, tableau final + JSON
bun run e2e --remote --detach --each --name vols gear landing   # sur kerr-mini, plein écran
bun scripts/lab-monitor.ts                # avant : qui tient le Chrome, la chaleur, les orphelins
```

- `E2E=1 bun test …` (1 688 lancements de l'historique) saute le préchargement : **aucune télémétrie, aucun rapport**,
  seulement l'état « live ». À réserver aux sondes.
- Les variables d'un test (`DEMOS=…`) ne passent pas avec `--remote` : les écrire dans la commande de
  `remote.ts run -- E2E=1 DEMOS=… bun test …` ([E2E.md](E2E.md) §3).
- Un fichier qui touche l'IGN à la fois, sur les deux Macs réunis (même IP publique : 429). Les données Terre des e2e servies depuis le
  disque (PLAN-J8 J8-T, [E2E.md](E2E.md) §4 règle 5) ne touchent plus l'IGN qu'au premier passage d'une zone : la règle tient
  pour une zone neuve, `E2E_EARTH_DATA=off`/`refresh` et les e2e marqués `// Earth data: network`.
- Après une modification de shader : `bun scripts/check-wgsl.ts` avant l'e2e (les tests de budget ne compilent pas).
- Après une modification du test : vérification de types (`bun run typecheck`, ou `bun run check` qui y ajoute Biome et les shaders) avant de lancer.
- Tâche de fond : un titre avec la durée estimée ; jamais d'attente silencieuse de plusieurs minutes.
- Après un échec : relire le message entier, relancer **ce test seul** (`-t "<titre>"`) — l'état fuit d'un test à
  l'autre dans un même fichier —, puis sur l'autre Mac ; classer jeu / test / harnais / environnement.

---

## 3. Le temps

### 3.1 Les commandes

| Appel | Ce qui s'arrête ou avance | Ce qui continue |
|---|---|---|
| `__bh.freeze(true)` | le `sim.step` de la boucle : appareil, autopilotes, mission, personnage, horloges, bande du replay ; le son vivant coupé | le rendu, le streaming des tuiles, les compilations, le réseau, le trafic, la météo |
| `__bh.step(dt)` | une fois l'horloge des images et `sim.step(dt)` ; demande une image (ne la dessine pas) | — **page non gelée : la boucle avance aussi, le vol est intégré deux fois** |
| `__bh.game.pause(on)` | `settings.animate = !on` : le temps de la scène s'arrête, `flyShip` rend la main aussitôt (pas d'autopilote, pas de changement d'appareil) ; `step` n'avance plus l'horloge | le rendu, les compilations, la caméra |
| `__bh.game.warp(x)` | `timeSpeed`, et `animate = true` (**dépause**) ; en air dense, plafonné à ×4 à chaque pas ; les autopilotes ont leurs plafonds | |
| `__bh.setTime(t)` | l'horloge brute [M] ; l'appareil **n'est pas** emporté | |
| `__bh.game.setDate(iso)` / `jumpTo(t)` | l'horloge, l'appareil emporté avec le monde (scènes du système de Gargantua, en vol) ; **le plan de vol est abandonné** | |
| `__bh.setDate(ms)` | le « maintenant » du calendrier (ISS, flotte, placement du Système solaire) | l'horloge de la scène |

La boucle borne son `dt` à 0,1 s : sous 10 i/s le vol avance plus lentement que l'horloge murale. Les sous-pas sont
plafonnés (400 × dt·60, de 1 à 6) ; le pas d'intégration est de 4 ms sur le train, adaptatif en l'air et dans le vide.

### 3.2 Un vol déterministe : un seul appel

```ts
const r = await app.js<{ landed: boolean; fail: string | null; log: string[] }>(`(() => {
  __bh.freeze(true); __bh.settings.wind = 0; __bh.game.glideTo("Edwards");
  const c = __bh.camera;
  for (let i = 0; i < 30 * 170; i++) {           // plafond : 170 s simulées
    __bh.step(1 / 30);
    if (c.ourLanded || c.airFlight.failure) break;
  }
  __bh.freeze(false);
  return { landed: !!c.ourLanded, fail: c.airFlight.failure,
    log: __bh.game.log.events.filter((e) => e.kind === "pilot").map((e) => e.text) };
})()`);
```

(`tests/e2e/landing.e2e.test.ts`.) La boucle de la page tourne entre deux appels `app.js` : un vol découpé en plusieurs
appels n'est plus reproductible. Les vols de référence (`golden`) se comparent ainsi à 1e-9 près. Un atterrissage
complet à Edwards prend ≈ 6 s de mur.

À savoir :
- `step` ne rend pas, et **les tuiles sont demandées par les images rendues, pas par les pas** : un vol pas à pas
  dans un seul appel ne charge aucune tuile nouvelle. Pour un vol jugé, bloquer les tuiles (`tiles: false`) ou les
  avoir toutes avant ; un sol qui change sous l'autopilote change le vol (13 m après 30 s, `rates.e2e.test.ts`).
- Le planificateur tourne dans un worker : son plan arrive entre deux images, pas dans un appel (attendre l'état
  « planifié » avant de juger, `landing.e2e.test.ts` partie désorbitage).
- Juger un contrôleur sur plusieurs graines : `__bh.setTime(t0 + k * 0.37)`.

### 3.3 Quand il faut des images

- Annonces, HUD lu dans le DOM, manette lue une fois par image : par petits paquets de pas avec une image entre
  (`callouts.e2e.test.ts`), ou `requestAnimationFrame` dans un appel `async` (`motion-quality.e2e.test.ts`).
- Filmer image par image : après chaque pas, attendre que `__bh.renderer.completedFrames` ait avancé de ~3, exposition
  tenue (`autoExposureEV`).
- Vol en temps réel par les autopilotes du jeu (une leçon, une mission) : le chien de garde de
  `school-demos.e2e.test.ts` ([E2E.md](E2E.md) §4) — un état lu toutes les 2 s, échec sur une cause (45 s sans
  progrès), état et capture écrits.
- Sam (10 oct.) : les vols destinés à être regardés vont **à vitesse normale**. Pas fixes et tuiles bloquées ont fait
  rendre au flight lab une image toutes les 5 s de vol (5 nov.).

### 3.4 Pièges du temps

- **Geler moteur coupé puis reprendre** : un jet qui tombe (25 oct.).
- **Un saut dans le même tick qu'un dégel ou qu'une date posée** a perdu l'appareil (1 140 K, 293 g : placé avec
  l'horloge d'avant). Laisser passer une image entre la date et le saut (`ortho.e2e.test.ts`).
- **`__bh.setDate` seul** a laissé une partie en 2067 : pour déplacer la scène, `__bh.game.setDate`.
- **`game.setDate` abandonne le plan de vol** : poser la date avant de planifier.
- **Une vue réglée pendant le gel n'est pas appliquée** : quelques pas (ou un dégel bref) avant la capture.
- **Une vue raster gelée ne s'affine jamais** (`lastPhase` reste `realtime` près de la Terre) : pour une image
  convergée, le mode Photo et `lastPhase === "converged"`.
- **L'horloge avance avec le vaisseau** : `sim.step` suit `camera.shipClock()` quand un appareil est piloté.
- **Le harnais force le jour** (`tests/e2e/lib/app.ts`, `DAYLIGHT`) : dans un e2e, `__bh.game.flyAt` et `walk` sur la
  Terre **changent d'abord la date** (fin de matinée solaire locale) s'il y fait nuit ou si le soleil est bas
  (hors 8 h 30–16 h), sauf si le test a posé une date (`game.setDate` ou `__bh.setDate`), dans une salle réseau, ou
  avec `window.__e2eKeepTime`. La scène de l'ISS est mise à un « maintenant » ensoleillé. `orbit`, `land`, `glideTo`
  ne sont pas concernés. `E2E_DAYLIGHT=0` coupe tout cela. Un test de nuit pose sa date ; Sam (21 oct.) : de jour, sauf
  si la nuit est le sujet. Conséquence : un `flyAt` de test peut faire sauter l'horloge (et abandonner un plan).

---

## 4. Attendre

### 4.1 L'échelle de disponibilité

| Étape | Condition | Fournie par |
|---|---|---|
| Page partie, première image | `__bh.renderer.firstFrameDoneAt > 0` et l'écran de chargement levé | `App.boot` / `App.load` (puis `settled(120 s)`) |
| Un appareil piloté | `__bh.camera.piloting` | à ajouter (30–120 s) |
| Le bon appareil | `__bh.fleet.active === "f35"` après `__bh.settings.vessel = "f35"` | à ajouter (30 s) |
| Le sol sous la physique (Ranger à Edwards) | `__bh.relief("earth", 34.905, -117.884) > 100` | à ajouter (60 s) |
| Le noyau de la scène | `__bh.renderer.tracerSettled`, puis `compilesPending === 0` et `compilingNow` vide | `app.settled()` (aussi avant chaque `app.shot()`) |
| Les données du lieu | noyaux + reliefs + orthophotos + décor + cartes fines | `app.dataSettled("…")` |
| Le relief fin, en vol bas | `earthTiles.pending === 0 && earthTiles.finest >= 12`, **tenu 3 s** | `placeLow` |
| L'exposition | `settleExposure()` puis `exposureGap < 0.02` | `app.exposureSettled()` |
| Le cockpit, le pont, l'A320 | `renderer.ship.cabinShown`, `ship.deckMats`, `!!camera.a320Sys`, `a320Maps.albedo.depthOrArrayLayers >= 8` (8 couches depuis la livrée blanche du trafic, couche 3 ; 7 avant) | à ajouter |

`app.waitProgress(cond, label, o)` attend tant que quelque chose avance (tuiles, compilations, décor) : échec après
90 s sans progrès (300 s pendant une compilation), 15 min au plus, ce qui manque écrit toutes les 10 s. C'est la forme
à préférer pour toute attente de données.

### 4.2 Pièges des attentes

- **Un recensement J8-A peut prendre plus de temps que le vol du tronçon.** Sur le M1 Max, la lecture en série
  a dépassé les 300 s de DevTools alors que la page restait réactive. Les lectures se font par groupes bornés
  et la liste des cellules dessinées est relevée au début du recensement.
- **Attendre le géoïde et le relief grossier avant de créer une zone J8-A.** La zone classe son disque à la création.
  Sur le M1 Max en fenêtre, Paris a été classée côtière et a demandé 8 936 chaînes de plus. Le terrain et le
  géoïde chargés, le point le plus bas de la grille de classement était à 22,67 m au-dessus de la mer.
- **`earthTiles.pending` vaut 0 juste après un saut**, avant que les tuiles soient demandées : exiger 3 s de calme.
- **`variantReady` est vrai au démarrage**, avant toute compilation (la clé vaut alors `FEATURES_ALL`) : attendre
  `tracerSettled`.
- **`earthSettled` ne compte pas les orthophotos** : `dataSettled` les compte.
- **`compilingNow` est traduit** : tester sa longueur, pas son texte. Les 8 fichiers `a320-*` attendent encore le
  texte « Compiling the ray tracer » 240 s, erreur avalée : à remplacer par `app.settled()`.
- **Bouger la vue peut relancer une compilation** (bits de vue de la clé : raster, corps, pistes, météo, éclipses,
  surface, décor, aurores). Après un changement de réglage qui touche le noyau : `app.settled()` (ou
  `kernelsSettled` pour une mesure).
- **Deux pages sur un GPU** (tests `net-*`) : attendre `tracerSettled` sur les deux avant de mesurer quoi que ce soit.
- **Une page ouverte sans `#scene=`** reste sur l'écran titre, qui tient le jeu et ses compilations de fond.
- Une vue convergée et immobile ne soumet plus d'image : `__bh.touch()` avant d'attendre des images.
- `__bh.skyLoading` se résout même si le ciel a échoué.
- Plafonds (Sam, 2 nov.) : données 30–60 s, un noyau 90 s, première compilation à froid 180 s, Jupiter de près ≈ 200 s,
  la Terre sur kerr-pc ≈ 2 min. Jamais 240 s puis 600 s de rien. Jamais `.catch(() => {})` sur une attente (94 cas
  dans les tests actuels) : l'erreur doit dire ce qui manque.
- **Jamais de `Bun.sleep` comme synchronisation** (240 fichiers en ont, 74 de 5 s ou plus) : ce qui marche ici casse
  sur le mini.

---

## 5. Placer un appareil

### 5.1 Ce que fait tout placement

Tous les outils (`flyAt`, `glideTo`, `lineUp`, `land`, `hoverOver`, `orbit`, `near`, `wormhole`, `atStand`, `parkAt`)
passent par `placeAt` ([BH-API.md](BH-API.md), section `__bh.game`) :

- de notre côté, une scène avec le trou de ver est obligatoire (`game:artemis`, `game:interstellar`) ;
- **manette 0, maintien et autopilote coupés, plan effacé** (`setPilot`) ;
- **réservoirs pleins, volets rentrés, modèle d'air et météo remis, crash effacé**, train décidé à la première image
  (sorti au sol, rentré en l'air) sauf `camera.gearInit = true` (`newFlight`) ;
- **ne touche pas** : `freeze`, `settings.animate` (une partie en pause le reste), `timeSpeed`, `shipMount`, `vessel`.

Ensuite : `near`, `hoverOver`, `wormhole` enclenchent le vol stationnaire, `glideTo` l'autopilote d'entrée, `flyAt`
rentre le train.

### 5.2 Changer d'appareil

```ts
await app.js(`(() => { __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane"; __bh.settings.wind = 0; return 1; })()`);
await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
```

Le changement se fait **au pas de vol suivant, temps en marche** : page gelée, faire 5 pas (`step(1/30)`) après
l'écriture. Un avion choisi pour la première fois est aligné sur la piste la plus proche (Edwards à défaut), manette
0 ; s'il arrive après votre `flyAt`, l'avion se retrouve au Bourget (6 nov.). Refusé, le réglage revient et la raison
part dans `camera.onPilotMessage`. La scène `game:artemis` démarre avec le **Ranger** : un test a piloté le Ranger par
erreur, s'est écrasé, la scène est revenue en orbite et le test a attendu sans fin (23 oct.).

### 5.3 Un jet en croisière, piloté par ses maintiens

```ts
// F-35 en vol, gelé, holds et autothrottle — f35-challenges.e2e.test.ts
await app.js(`(() => {
  __bh.freeze(true); __bh.game.setDate("2067-06-21T17:30"); __bh.settings.vessel = "f35";
  for (let i = 0; i < 5; i++) __bh.step(1 / 30);          // le changement d'appareil appliqué
  __bh.game.flyAt(34.95, -117.80, 3000, 90, 180);
  for (let i = 0; i < 10; i++) __bh.step(1 / 30);         // en l'air, en mode avion : les maintiens acceptés
  const c = __bh.camera;
  c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 180 });   // alt au-dessus de la mer
  return c.jetModes; })()`);
```

- `apSet` peut être rappelé sans risque ; `jetToggle("ap")` **bascule** (un second appel coupe tout : « broke under
  293 g », 23 oct.). Forme gardée : `if (c.jetModes.alt === null) c.jetToggle("ap"); if (c.jetModes.spd === null) c.jetToggle("athr");`
  — **les bascules d'abord, les consignes après** (consignes posées avant : l'autopilote était coupé).
- Vérifier ce qui est réellement appliqué : `c.pilot.engineNow` (la poussée), pas `c.pilot.throttle` (le levier).
  Écrire `pilot.throttle` pendant que l'autothrottle tient le désenclenche.
- `jetModes.alt` [m au-dessus de la mer], `.hdg` [rad, depuis le nord vrai], `.spd` [m/s vitesse air], `.bankMax`.
- Le maintien de cap s'incline de 30° au plus ; l'autothrottle tape entre 0 et 1 en turbulence (`wind: 0` pour un test
  qui ne porte pas sur le vent).

### 5.4 Un jet bas au-dessus du vrai relief

```ts
import { placeLow } from "./lib/place";
const p = await placeLow(app, [48.815, 2.29, 900, 40, 140]);   // lat, lon, m sol, cap °, m/s
// p = { agl, pitchDeg, bankDeg, finest, reliefIn, mount } ; lève une erreur si l'avion n'est pas à plat à sa hauteur
```

`placeLow` place, gèle, attend `earthTiles.pending === 0 && finest >= 12` pendant 3 s (90 s au plus), replace, fait 3
pas pour appliquer la vue cockpit, puis vérifie inclinaison, assiette et AGL. Sans lui, un `flyAt` sur le relief
grossier a mis le F-35 dans des montagnes, des immeubles, ou à 4 581 m au lieu de 2 439 m (3–4 nov.).

Ensuite, **le protocole de vol stable de Sam** (3 nov., redemandé les 4 et 6 nov.) :
1. tout compilé et chargé (`app.dataSettled`) ;
2. autopilote tenant hauteur et cap, **autothrottle** (p. ex. 140 m/s) ;
3. **train sorti quand on vole bas** — `settings.autoGear = false; c.gearDown = true; c.gearExt = 1; c.gearInit = true`
   — sinon le GCAS ou l'autopilote reprend de la hauteur (le GCAS ne s'arme qu'avec le train rentré) ;
4. 60 images de vol rectiligne pour se stabiliser ;
5. l'état de départ écrit dans le journal du test.

Pour plusieurs cas sur le même départ : placer une fois, attendre, replacer, `__bh.game.snapshot()`, puis
`importSave(json, false)` à chaque cas (`motion-quality.e2e.test.ts`) ; `importSave` remet les modes de
l'autopilote : les réenclencher jusqu'à ce qu'ils tiennent.

### 5.5 L'A320

```ts
await app.js(`(() => { __bh.settings.vessel = "a320"; __bh.settings.a320Start = "cold"; __bh.refresh();
  __bh.game.lineUp("Paris – Le Bourget"); __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`);
await app.waitFor("!!__bh.camera.a320Sys", 30_000);
await app.settled();
```

- Démarrages `a320Start` : `"cold"`, `"apu"`, `"ready"`. Au poste : `await __bh.game.atStand("LFPG", "C07")` (réseau
  OSM requis), puis `pushedBack()` ou le tracteur (touche Fin).
- En l'air (`a320-effects`) : `flyAt(48.90, 2.44, 350, 270, 66)`, train `gearDown/gearExt/gearInit`, volets
  `c.airFlight.cfg.flaps = 1` (levier / 4), `c.pilot.throttle = 0.55`.
- **Son autopilote s'enclenche ≥ 5 s après le décollage et ≥ 100 ft** : voler ≥ 6 s en direct avant
  `camera.ilsStart(icao, { runway })`, qui passe la main à son FMGC (unités : nœuds, pieds, degrés).
- En CONF FULL, les becs et volets mettent ~30 s : sinon la protection d'incidence ignore la trajectoire demandée.
- Aucun e2e ne fait voler son autopilote, son FMS ni une approche : ce sont des tests sans page
  (`tests/a320-ap.test.ts`, `tests/a320-approach.test.ts`). Un nouvel e2e d'approche A320 reprendrait la forme de
  `landing.e2e` autour de `c.a320Approach(...)`.
- Un A320 garé est reposé (`seatOnGear`) quand le relief du tarmac arrive en retard.

### 5.6 Le F-35 sur porte-avions et en STOVL

```ts
await app.js(`__bh.camera.carrierSpawn("ford")`);
await app.waitFor(`!!__bh.camera.carrierNow().length`, 10_000);
await app.js(`(() => { const r = __bh.camera.carrierFinal("ford", 3500, 90); __bh.fleet.fuel.f35 = 1800; return r; })()`);
// F-35B : deckLand("ford"), deckTakeoff() / deckTakeoff("vertical") ; F-35C (f35Variant "C", une image après) : catLaunch(0), trapLand("ford")
```

- Poser sur le pont : sonder `carrierLand(kind, { x, z }).startsWith("On")` jusqu'à ce que la carte du pont soit chargée.
- Vol stationnaire : ≤ 17,8 t, d'où `fuel.f35 = 1800` ; décollage court `6125`.
- `f35Variant` s'applique à l'image suivante : le poser avant l'autopilote de porte-avions et laisser passer une image.
- Ces tests sont en temps réel (« démonstrations » pour Sam) ; la physique est jugée par leurs jumeaux sans page
  (`tests/trap.test.ts`, `tests/quals.test.ts`).

### 5.7 Train, sol, décollage

- Train sorti tout de suite : `c.gearDown = true; c.gearExt = 1; c.gearInit = true` et `settings.autoGear = false`.
  Le train met 8 s par sens ; seul `gearExt ≥ 1` porte l'appareil ; à plat ventre (train pas sorti), patins.
- Au sol : `lineUp(nom)` ou `land(corps, lat, lon)`, puis ~90 pas ; vérifier chaque jambe par
  `__bh.sys.gears()[actif].legs` et `__bh.sys.heightOverGround` (`ground-placement.e2e.test.ts`).
- Manette 0 sur toutes les roues = freinage automatique.
- Décollage d'un jet par script : envelopper `c.pilotInput` pour tirer 0,8 au-dessus de 67 m/s, `throttle = 1`,
  `jetToggle("ab")`, attendre `!c.rolling && !c.ourLanded` (`f35-flight-ops.e2e.test.ts`). **U ne décolle pas un
  F-35** : U lance l'autopilote de décollage orbital, refusé sous un rapport poussée/poids de 1,05 (le F-35 est à ~0,59).
- A320 : `c.a320Park = false; c.pilot.throttle = 1`, attendre `geoNow().gs > 45`.
- **L'axe de piste (règle 13, 16 nov.)** : `lineUp` aligne à 0,00° et 0,0 m ; l'asserter avant la mise en puissance
  (`expectFlightPhase(app, "lineup")`) et pendant le roulage (`AXIS_WATCH_START` / `AXIS_WATCH_READ`, `axisWatchProblems` :
  ≤ 3° et ≤ 6 m jusqu'à la rotation) — `tests/e2e/lib/flight-state.ts`, modèle `takeoff-axis.e2e.test.ts`. **Par vent de
  travers, un pied sur le palonnier** (`AXIS_PILOT_ON` / `AXIS_PILOT_OFF`) : sans, l'A320 se met au vent (la pluie du jeu, 8 m/s
  en rafales de travers au Bourget : 5,9° et 12,9 m à 45 m/s).
- `settings.wind` est un **niveau 0–3**, pas une vitesse : 8 donne un vent NaN qui casse la simulation (moteurs éteints, état
  illisible). Un vent de travers se donne par `weather: "rain"` (8 m/s, rafales 6) ou `"windy"`.
- `HELD` (`lib/held.ts`) après un `flyAt` : poussée et maintiens engagés sans déplacer l'avion (3 pas pour le F-35, 6 s pour
  l'A320 et son AP1) ; `placeJetFrozen` fait 10 pas avant `apSet`.

### 5.8 Atterrir et juger

```ts
const td = r.log.find((l) => l.startsWith("Touchdown"));
const sink = Number(td!.match(/· ([-\d.]+) m\/s down/)![1]);
expect(sink).toBeLessThan(2);
expect(r.log.some((l) => /Hard landing|collapsed|tipped/.test(l))).toBe(false);
```

- Verdict au toucher sur le taux de chute `c` = `settings.crashSpeed` (**4,5 m/s par défaut**) : ≤ ⅔c posé, ≤ c dur,
  au-delà écrasé (F-35C : au moins 8 m/s ; `gearForgiving` ×3).
- Lire l'approche dans `entryRun.app` (`along`, `across`), la piste par `runwayView()` (mettre `c.runwayCache = null`
  avant), le message du pilote par `onPilotMessage`, les notes `ilsLast`, `deckLast`, `trapLast`.
- **Un message de perte peut venir d'un changement de sol** (relief qui arrive : le sol a reculé de 275 m, le ressort du
  train a éjecté le jet, « hull burnt through at 92 650 K », 23 oct.) : regarder le saut d'AGL, pas seulement le texte.
- `glideTo` à 80 km (défaut) est le départ fiable ; plus court, l'appareil arrive bas en énergie et remet les gaz.
- Taux de chute de référence des tests : ≤ 1 m/s par vent calme, ≤ 1,8 m/s par vent fort.

### 5.9 Les vaisseaux

| Besoin | Forme | Fichier modèle |
|---|---|---|
| Orbite | `__bh.game.orbit("earth", { peKm: 300, apKm: 420, inc: 20, nu: 165 })` — hauteurs sur la sphère du rayon équatorial | `assist-burn` |
| Désorbitage sous accélération | `orbit(…)`, `warp(1000)`, `setAuto("entry")`, quelques pas, attendre `entryRun.phase !== "plan"` | `landing` |
| Rentrée | `glideTo("Edwards", 700, 55, 4500)` (Mach 14 à 55 km) | `assist-entry` |
| Amarrage | `__bh.setDate(Date.UTC(2026, 9, 1, 12)); __bh.game.preset("Earth: docking to the ISS")`, puis `c.pilot.auto = "none"; c.pilot.setAuto("dock")`, pas jusqu'à `c.docked` | `dock-undock` |
| Vol stationnaire, alunissage | `hoverOver("moon", 0.674, 23.473, 1.2)` puis `setAuto("land")` et pas jusqu'à `ourLanded` | flight lab `tests/flight/scenarios/vertical.ts` |
| Vols de référence exacts | preset + date fixe + `setTime(0)` + N pas | `golden` + `lib/flights.ts` |

- `setAuto`, `setHold` **basculent** : `c.pilot.auto = "none"` avant `setAuto(x)` pour être sûr d'enclencher.
- Les autopilotes s'enchaînent (circularisation → nœud ; amarrage au-delà de 3 km → rendez-vous) et un toucher les
  termine tous sauf le décollage : attendre l'état final, pas `pilot.auto`.
- CIRC se termine de lui-même de notre côté (« Circular: … ») ; près du trou il tient le cercle sans fin (le couper
  soi-même). L'amarrage refuse
  au-delà de ~3 km.
- `hoverOver` remplit les réservoirs : un appareil trop lourd ne tient plus le stationnaire.
- Le guidage doit tourner sur le temps de la simulation ; un test de mission fixe sa date.
- `requestWarp(speed)` prend un multiple ; `settings.timeSpeed` est en M/s.

---

## 6. Caméra et captures

- La vue principale des e2e est **le cockpit** (depuis le 16 oct.) ; les autres montures pour des plans précis.
  Caméra libre seule quand l'appareil ne doit pas être dans l'image (Sam, 4 nov.).
- Après chaque placement, changement d'appareil ou import :
  `__bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();`, quelques pas, puis **relire
  `settings.shipMount`** (`viewReset` peut ramener la vue extérieure). Une nouvelle monture met ~90 images à se poser.
- Pour une image nette : `dof: false`, `motionBlur: 0`, HUD masqué si besoin, `realtimeSubsampling = 1` ;
  `lookProfile: "neutral"` pour une mesure.
- `app.shot()` attend `app.settled()` ; prendre la capture **avant** l'`expect` qu'elle illustre ; écrire sous
  `remote-results/` (jamais `/tmp`).
- Mesures de couleur sur kerr-mini (écran SDR) : l'écran HDR de ce Mac passe par `hdrMap`. Le mini est à 50 Hz.
- Une fenêtre visible ici est plafonnée à 120 Hz : pour mesurer, sans tête (`bench.ts`, `trace-ab.ts` le sont).

---

## 7. Échecs fréquents : symptôme → cause → remède

| Symptôme | Cause | Remède |
|---|---|---|
| Un A/B de pixels sur un appareil (avec, sans sa coque) donne 24 % d'écart entre deux prises « identiques », jeu en pause (`drone-model`, 10 déc. 2026) ; la poursuite d'un drone prise sans le drone dedans (`drone-photo`, 11 déc. : 20 images après la vue de la nacelle, l'œil encore à 0,3 m de lui ; 1,5 s après, à 1,4 m) | la caméra d'une vue extérieure rejoint sa monture en douceur à l'horloge murale, pause ou non : la première prise tombe pendant le glissement | après un changement de vue, relire `__bh.viewPose()` jusqu'à ce qu'il ne bouge plus, puis prendre les images ; un disque tramé (hélices, mot d'alpha 4 +) change seul d'une image à l'autre : juger la prise répétée relativement aux pixels de l'appareil |
| La poursuite d'un drone montre la coque d'un avion (`drone-families`, 11 déc. 2026) | le drone, pris depuis le siège d'un jet, est posé 3 m devant lui et relancé au même endroit : la poursuite, derrière lui, regarde à travers le jet garé | l'éloigner d'une quinzaine de mètres (manche avant quelques secondes, puis lâché) avant les captures de poursuite |
| La manette réseau (Flypad) ignorée, le drone ne répond pas (`flypad`, 11 déc. 2026) | la page voit aussi une autre manette (la Xbox de Sam branchée) : `pad()` prenait la première | la Flypad est préférée quand elle est liée (`gamepad.ts`) ; un test d'entrée dit quelle manette la page lit (`__bh.flypad.state()`, la liste des manettes) |
| ALT HOLD engagé manche centré monte sans fin (`flypad`, 11 déc. 2026) | la vitesse stationnaire prise à 50 % des gaz ; puis, en unités de sortie, sous la zone morte du manche | `hoverPwmOf` par châssis, en unités du canal ; à la Flypad, engager au sol (en montée rapide il dépasse de ≈ 13 m à 17 m/s : la loi de Betaflight) |
| Le Bourget ne finit pas de charger en 90 s (`flypad`, `drone-pad`, 11 déc. 2026) | ce Mac sous pression thermique « Heavy » (GPU à 33 %, charge 28) | `bun scripts/thermal.ts` avant ; lancer sur kerr-mini plutôt que d'allonger l'attente |
| Le drone tourné à droite au manche semble tourner à gauche (`drone-pad`, 11 déc. 2026 : « −90° », puis « −6° » au run suivant) | son cap lu deux fois seulement, 2 s d'écart, modulo 360° : aux rates de Betaflight par défaut, manche à 0,7, il tourne ≈ 340 °/s — près de deux tours | relever le cap dans la page toutes les 50 ms et additionner ses pas (chacun ramené dans ±180°) ; ou un manche plus doux sur moins d'un demi-tour |
| Le drone armé ne l'est pas, « THROTTLE » (`dronesim-api`, 10 déc.) | les gaz levés dans la même image que l'interrupteur : Betaflight lit l'armement à sa boucle suivante, gaz déjà hauts | armer gaz à 0, attendre `__bh.drone.state().armed`, puis lever les gaz |
| Le drone « ne va pas assez vite » en avant (`drone-flight`, 10 déc.) | en Angle il penche de 60° au plus ; hauteur tenue, sa traînée égale cette poussée vers 17,5 m/s | juger la vitesse contre ce plafond ; pour plus vite, l'Acro (`drone-radio` : 31 m/s à 79° de piqué) |
| En Acro, le drone part sur le dos ou monte à 10 m au lieu de 4 en vitesse (prototype de `drone-radio`, 10 déc.) | le manche commande une vitesse de rotation : la correction de roulis de signe faux diverge ; la poussée va comme le carré des gaz, une avance en 1/cos(θ) les sur-ouvre à 79° et l'intégrale sature | pouce de test : PD sur l'assiette (`0.02·(θ − θc) + 0.002·q`), roulis `−0.02·φ`, gaz `0.3/√cos θ + I + 0.08·e − 0.1·vz` ; le prototyper d'abord en test unitaire (`tests/helpers/flight.ts`, `radioRead` fixé) avant l'e2e |
| La capture en poursuite ne montre que le ciel ; tous les contrôles passent (`drone-pad`, 11 déc.) | le manche droit d'une manette pilotait le drone **et** tournait le regard du pilote (`shipLookPitch`) : le chemin générique des manettes n'était pas écarté pour le regard | regarder chaque capture d'un e2e de vol ; contrôler aussi ce qui ne doit pas bouger (ici le regard, `__bh.settings.shipLookYaw/Pitch`), pas seulement ce qui bouge. Corrigé dans `lens.ts` |
| Une alerte de l'OSD vérifiée « lisible » alors que les bandeaux l'avaient déjà quittée (`drone-crash`, 11 déc.) | un bandeau du jeu dure 2,2 s : un contrôle lancé plus tard ne voit rien à recouvrir | remplir la pile (3 bandeaux) par le canal du pilote (`__bh.camera.onPilotMessage`) juste avant de mesurer, et exiger « 3 bandeaux » dans le message ; témoin : l'ancienne position est couverte |
| La tortue « ne remet pas le drone à l'endroit », ses quatre hélices cassées (`drone-crash`, 10 déc.) | le manche de roulis tenu 2,5 s : Betaflight par défaut (`crashflip_rate` 0) n'atténue rien, le drone passe à l'endroit, tourne à 200 rad/s, décolle et frappe ses hélices | Ce n'était pas le test, mais le réglage : une touche est un manche tenu à fond. Le jeu vole désormais l'édition « race pro » de Betaflight (`crashflip_rate` 30, `GAME_CRASHFLIP_RATE`), qui coupe la puissance une fois à l'endroit ; E se tient 2 s. Relâcher la touche depuis le test ne suffisait pas : aller-retour CDP trop lent pour 2 600 °/s, culbute même relâchée à −33°. Corollaire : retourner le drone sur un sol dégagé, loin d'un houppier, d'une pile de pont ou de l'eau (`solids(70)` donne un point à 4 m de toute boîte) |
| Un choc attendu lu « ground » (`drone-crash`, 10 déc.) | `hits.last` est le dernier contact : après un mur ou un arbre, le drone tombe et ses hélices touchent le sol | lire `state().hits.byMat` (les chocs par matière), pas `last` |
| Une fausse radio ne pilote rien (`drone-radio`, 10 déc.) | la radio ne pilote que le drone piloté, et rien tant que l'écran des manettes est ouvert (`RadioControls.suspended`) ; câblée TAER, son préréglage AETR la lit de travers | prendre le drone après avoir fermé l'écran ; calibrer d'abord (ou lui donner l'ordre AETR) ; lire `__bh.drone.radio().read` pour voir ce qu'elle commande |
| Le drone ne s'arme pas (`drone-model`, 10 déc.) | la grâce de démarrage de Betaflight (5 s) court au temps du drone, qui ne passe pas en pause | throttle à 0, 6 s de pas (`__bh.step`) avant l'interrupteur, puis lire `droneRun.flight.fc.arming.reasons()` |
| Le drone « ne tient pas sa place », dérive de quelques mètres en stationnaire (DS5, 11 déc.) | depuis DS5 le vent du jeu souffle sur le drone, et le réglage par défaut est un vent léger (`settings.wind` 1) : un FPV n'a pas de tenue de position | mettre `wind: 0` et `weather: "fair"` dans les réglages du test quand il juge une position ou une trajectoire ; pour le vent, le lire par `__bh.camera.windNow` |
| Un pilote scripté qui lève l'interrupteur d'armement d'entrée n'arme jamais : `ARMSWITCH` pour toujours (DS10, 11 déc.) | Betaflight refuse d'armer un interrupteur levé pendant un refus (la grâce de démarrage) tant qu'il n'a pas été rabaissé | baisser l'interrupteur tant que `reasons()` donne autre chose que `ARM_SWITCH`, puis le lever (la démonstration de course le fait : `controller/dronerace.ts droneRaceFly`) |
| Une course lancée loin (Champ-de-Mars) depuis le Bourget : les portes posées sur un sol grossier (DS10, 11 déc.) | `race(id)` déplace le drone ; les tuiles du lieu arrivent après | `dataSettled` sur le nouveau lieu, attendre `state().race.ready`, puis `relaunch()` avant de voler (les portes se reposent sur le sol fin tant que la course attend sa ligne) |
| Un test passe seul une fois puis échoue au chargement, « Unexpected escape sequence » sur un `.bin` des assets (`drone-explore`, 11 déc.) | `bun test` avec le cache de transpilation chaud lit parfois un `.bin` comme du JavaScript, selon le contenu du fichier de test | réglé dans `bunfig.toml` (`[loader] ".bin" = "file"`) ; pour vérifier, lancer deux fois avec `BUN_RUNTIME_TRANSPILER_CACHE_PATH=<dossier neuf>` |
| Après ⇧X (la relance), le drone est déjà armé et en l'air quand on lit son état : « posé » échoue (`drone-race`, 11 déc.) | une relance désarme sans redémarrer le contrôleur (`relaunchDisarm`) : pas de grâce de démarrage, un pilote ou la démonstration réarme à l'image suivante | juger la relance par l'endroit où le drone est reposé et le chrono remis à zéro, pas par « au sol » ; la grâce de 5 s ne vaut qu'à la prise du drone |
| L'OSD lu juste après l'événement (l'arrivée) montre encore l'image d'avant (`drone-race`, 11 déc.) | le DOM de l'OSD est redessiné à sa cadence, après l'état du jeu | attendre le texte voulu dans le DOM (`waitOptional`, 3 s), puis le lire |
| Le drone pris depuis le siège du F-35 a sa caméra FPV dans le jet une fois monté à 2 m : écran noir (`drone-lessons`, 11 déc.) | il était posé 3 m devant la caméra du cockpit — sous le nez du jet ; une leçon commencée là y restait | corrigé : pris depuis le siège d'un avion, il est posé 12 m devant (`DRONE_CLEAR_M`), ou à 9, 6, 3 m si un mur y est (`DRONE_CLEAR_STEPS`) ; un e2e qui prend le drone depuis un avion vérifie sa distance au jet |
| Deux pages en salle : le match lancé chez l'un reste « idle » chez l'autre (`drone-room`, 11 déc.) | la frontière d'entrée du réseau (`net/inbound.ts`) gardait sa propre liste des modes de match, sans le nouveau : l'autre page jetait le match | corrigé : la liste est un enregistrement sur `MatchMode` (un mode oublié ne compile pas) ; un e2e à deux pages lit la phase **des deux** pages, pas seulement de l'hôte |
| L'appareil pris par une action asynchrone, puis utilisé dans la même image : « Fly the drone first » (`drone-room`, 11 déc.) | `switchVessel` prend le drone à une image suivante dans une salle (la page en match) ; la course était posée tout de suite | corrigé : la page attend que le drone soit piloté (15 s au plus) avant de le poser ; un test attend l'état (« le drone piloté »), jamais l'action seule |
| Un pilote de test en page franchit les portes en unitaire mais heurte un montant en page (`drone-room`, 11 déc.) | la page tourne à ~20 images/s sur une machine chargée de deux Chrome : les manches corrigent en retard, un virage serré dépasse | lois plus douces dans la page qu'en unitaire, et le geste du joueur après un choc (⇧X, réarmer) ; ses relances comptées et dites |
| Le drone, à peine pris et encore garé, affiche « PROP BROKEN ×4 » et ne décolle pas (`drone-journey`, 11 déc.) | posé avant que son sol soit connu, il tombait dans le vide ; le sol arrivé plus tard, le ressort du contact le projetait et cassait ses hélices. Une révision du relief sous un drone posé faisait de même (+2 m : projeté à 44 m ; +0,3 m : hélices ébréchées) | corrigé dans le jeu (`DroneFlight.followGround`, DS12) : posé sans sol connu, il attend sur place ; le sol connu, il y est posé ; posé, il suit la révision ; en l'air, un sol remonté à travers lui le pose dessus. Témoins dans `dronesim-flight` |
| Le drone pris depuis un F-35 placé par `flyAt` est posé loin de l'endroit visé, sans arbre ni porte autour (`drone-journey`, 11 déc.) | le test attendait le chargement (120 s) **avant** de prendre le drone : le jet, gaz à 0,8, avait volé ~10 km | prendre le drone **juste après** `flyAt`, puis attendre le chargement (il attend son sol, ci-dessus) ; vérifier sa distance au lieu visé |
| Un contrôle « chaque tour au centième » échoue sur des tours de 37,78 s (`drone-journey`, 11 déc.) | le juge interpole l'instant du passage entre deux pas de 8 kHz : un temps n'est pas un nombre arrondi | comparer les tours entre eux (à 2 s près), comme `drone-race` ; le centième est celui de l'affichage |
| Le « ressenti » d'une hélice abîmée mesuré par le RMS des vitesses angulaires à chaque image ne montre rien (`drone-journey`, 11 déc.) | le balourd tourne une fois par tour d'hélice (des centaines de Hz) : lu une fois par image, il se replie | le mesurer au pas du contrôleur (le gyro du `PidController`), pas par image ; noté seulement en attendant |
| Une étape « Armez et décollez » attendue juste après l'armement ne vient pas (`drone-lessons`, 11 déc.) | l'étape finit au-dessus de 1 m, pas à l'armement | lire la condition de l'étape dans `drone/lessons.ts` et voler jusqu'à elle avant de l'attendre |
| Une puce du HUD (AP, A/THR, horloges) lue juste après `__bh.step` montre l'état d'avant, ou n'est pas encore dans la barre après un changement d'appareil (`topbar-crafts`, 9 déc. 2026) | le HUD redessine ses textes et ses puces dix fois par seconde en temps réel (`flighthud.ts`, tâche `text`), pas à chaque `__bh.step` ; vingt pas pris d'affilée passent sans redessin | attendre l'état voulu (`app.waitFor(…, 3_000)`) ou relire jusqu'à 1 s ; ne jamais lire une puce une seule fois après un pas |
| `promo-earth-effects` attend 60 s des tables avant l’image 0 (7 déc. 2026) | Les tables atmosphériques sont construites par tranches dans `writeParams` ; une scène figée qui a convergé peut ne plus y passer. Un booléen global masque la table encore incomplète | pendant la préparation, `touch()` + `film.converge(8)` sans avancer le film ; journaliser chaque table, ses constructeurs et le profil/hauteur du mirage. Plafond maintenu à 60 s ; aperçu HDR10 de 72 images et six plans passé sur kerr-mini (`20261207-143734-effects-air-check`) |
| Un enregistrement (●) prévu pour 10 s en dure 200 : la capture d'écran « pendant » ne revient pas (`studio-rv7-world`, 4 déc. 2026) | `app.shot()` attend `settled()` (jusqu'à 3 min) quand la scène n'est pas l'entrée ; l'enregistrement tourne pendant ce temps | pendant un enregistrement, `app.snap()` (plafond 20 s) |
| L'enregistrement s'arrête tout seul juste après son début (`studio-rv7`, 4 déc.) | ● cliqué garde le focus : la touche Entrée suivante (tir) « clique » le bouton | `document.activeElement.blur()` après le clic, ou `__bh.studio.rec.toggle()` |
| 90 s d'enregistrement sans un tir, deux pages ouvertes (`studio-rv7-world`, 4 déc.) | chaque touche par CDP attend une image de la page ; deux pages sur un GPU : plusieurs secondes par touche. Et un AIM-120 endommage, abat rarement (Sam) | tout le combat dans un script de la page (`camera.combatTrigger("lock" / "weapon" / "fire")` au fil des images, jusqu'à 3 tirs espacés de 1,5 s), arrêt sur événement (`down` + 3 s, 15 s au plus) |
| Un film comparé à l'enregistrement : écarts de 4 à 20 m par blocs, puis 269 m aux tirs (`studio-rv7-world`, 4 déc.) | référence relevée au `requestAnimationFrame` de la page, tantôt avant tantôt après la capture : une image de décalage (missile à 1 000 m/s = 20 m) ; un missile né entre deux images du film apparié à un autre | relever par `__bh.studio.rec.probe(fn)` (appelé à l'image gardée) à chaque image, et comparer chaque image du film à l'enregistrement interpolé à son temps |
| L'avion de la salle à des milliers de km sur une image sur deux du film, les nuages qui sautent (`studio-rv7-world`, 4 déc.) | **le jeu** : la session réseau remettait la scène à l'heure de la salle toutes les 5 s dès que le film avait 30 s de retard | corrigé : la session réseau est mise de côté pendant un film (`filmAway`, comme un onglet caché) |
| Une rentrée depuis l'orbite part trop long ou de côté : rebond vers 88 km, passage à des centaines de km du site, posé ailleurs — promo-ranger run 10, 4 déc. 2026 | la rentrée jouée dans une seule boucle `__bh.step` synchrone (un `app.js`) : le guidage d'inclinaison demande sa réponse au planificateur (un worker) toutes les 2 s de chute et ne la reçoit qu'entre deux évaluations — affamé, il ne s'incline plus | jouer la rentrée par petits pas et attendre la réponse quand `camera.entryRun.pending` (une évaluation `async` qui rend la main, `await new Promise((r) => setTimeout(r, 0))`) ; sans page, `tests/helpers/flight.ts` avec la même attente (PROBLEMES `RENTREE-ECART-LATERAL`) |
| Un film du réalisateur perd l'appareil juste après une touche de vol (l'œil s'envole vers la cible, l'image fige ou montre le sol) — promo-ranger, 3 déc. 2026 | l'œil du réalisateur (`__bh.film.eye`) est la caméra spectateur : les touches de scène y passent avant celles du vol, G y est le « voyage » de la caméra vers sa cible ; et sous l'autopilote de décollage, `setGear` refuse le pilote (l'autopilote rentre le train lui-même) | pendant un film, aucune touche de vol : laisser l'autopilote faire, ou poser l'état (`camera.gearDown`) comme les autres e2e ; lire `camera.gearDown` pour dater l'événement |
| Un replay Airport commence en croisière au lieu du départ historique | `pathOf` ne conserve que les 200 dernières secondes des relevés fournis ; charger cinq minutes futures exclut le début attendu | fournir d’abord le snapshot observé à l’arrêt, puis une fenêtre de relevés contenant l’instant dessiné ; vérifier phase, `gnd`, vitesse et sujet courant avant chaque capture (`airport-experience`, 28 nov. 2026) |
| Une navette posée proprement casse son train au toucher, ou avant la piste (`shuttle-aborts`, 26 déc. 2026) | le vol pas à pas va trente fois plus vite que les tuiles : la piste, mesurée sur un relief encore grossier, est remesurée pendant l'arrondi | corrigé dans le jeu (`runwaysHeldFor`, la piste tenue pendant l'atterrissage) ; relever le sol sous la piste image par image avant d'accuser l'autopilote |
| Le jet plane jusqu'au sol, manette à 0 | `flyAt` laisse la manette à 0 ; l'autothrottle n'a pas pris (refusé avant le premier pas en mode avion, ou basculé deux fois) | quelques pas après `flyAt`, puis `apSet({ ap: true, athr: true, … })` ; vérifier `jetModes.spd !== null` et `pilot.engineNow > 0` |
| L'autopilote se coupe au second appel | `jetToggle` bascule | forme gardée ou `apSet` |
| Un A320 placé à 220 m/s monte seul et son AP1 garde la montée en V/S (9 km atteints) — 1ᵉʳ déc. 2026 | 220 m/s à 3 000 m ≈ 370 kt indiqués, au-delà de la VMO (350 kt) : la protection de grande vitesse cabre, l'AP1 s'engage sur la V/S du moment | formations mixtes et vols A320 à 170 m/s à 3 km (≈ 285 kt) ; vérifier l'altitude tenue, pas seulement `ap` |
| `apSet` juste après un `flyAt` en A320 : AP1 refusé | l'AP1 de l'A320 est refusé dans les 5 s d'un placement | `HELD_JS` (`lib/held.ts` : 6 s de pas, puis `apSet`) ; vérifier `a320Fmgc.ap` |
| Un membre de la flotte envoyé atterrir s'écrase près de la piste ou s'arrête à 5 km au-delà (`war-fleet-orders`, 1ᵉʳ déc.) | sept défauts du code, trouvés un à un par le rejeu et des traces au banc : entrée d'approche à 160 m/s, volets trop tardifs, entrée à 4,3° (plongée à −6°), loi latérale sans amortissement, finale prise trop rapide ou trop haute, butée d'incidence de l'A320 IA à −4° (il remontait de 870 à 2 380 m), gain de pente du F-35 sur l'A320 (oscillation −6° ↔ +1°) | corrigés : arrivée par une porte à 16 km, interception de l'axe façon LOC sur la pente, finale prise lent et à hauteur, roulage guidé ; tests `fleet-orders` (trois arrivées) ; lire `replay.txt` du scénario, puis tracer au banc (`tests/helpers/flight.ts`) phase, distance le long de l'axe, écart, hauteur contre la pente |
| Au départ d'un vol (titre › Vol libre), le cockpit regarde le siège (`shipLookPitch` −85) | une scène chargée juste avant (le décor du titre) visait son astre une image plus tard (`main.ts` `aimAt`, asynchrone) et écrasait le regard remis devant par `setMount` | corrigé le 12 nov. 2026 : `aimAt` abandonnée dès qu'une nouvelle visée, un `setMount` ou un `placeShip` la suit (`aimGen`) ; `title-departure` vérifie le regard au lever du voile |
| La vue « cockpit » reste la poursuite sur la capture | la monture choisie alors que l'horloge est gelée depuis le placement (`flyAt` puis `freeze(true)`) n'est pas appliquée, même après trois `__bh.step` (deux essais, `scene-color`, 12 nov. 2026) | choisir la monture horloge en marche (`freeze(false)`, `shipMount`, `refresh()`, `viewReset()`, ~40 images), puis geler ; vérifier sur la capture |
| `jetToggle` sans effet | pas en mode avion (`flightModeNow() !== "plane"`), au sol, ou page en pause | `settings.flightMode = "plane"`, en l'air, quelques pas, `pause(false)` |
| L'avion cabre et monte tout seul en vol bas | GCAS ou autopilote de remontée (train rentré) | train sorti (`gearDown/gearExt/gearInit`, `autoGear = false`) |
| Avion dans une montagne, retourné, ou 2 000 m trop haut | `flyAt` sur le relief grossier | `placeLow` (placer, 3 s de tuiles calmes, replacer) |
| L'avion se retrouve au Bourget, ou sur une piste | le premier changement vers un avion fait `lineUp` après votre placement | depuis le 28 déc. 2026, un placement (`flyAt`, `placeAt`…) prend d'abord l'appareil choisi ; attendre `fleet.active` reste utile avant de lire son état |
| Le test pilote le Ranger | `game:artemis` démarre avec le Ranger | `settings.vessel`, puis `fleet.active` |
| Un écran, un appareil ou un réglage change sans que le test l'ait demandé, une seule fois | la fenêtre du test est visible : quelqu'un y a cliqué ou tapé (29 déc. 2026, `net-cockpit` : « The helicopter set down again » pendant une attente) | lire `events.jsonl` de l'étape d'avant dans `remote-results/e2e-reports/` avant de chercher un défaut ; rejouer sans toucher la fenêtre |
| Un vol « propre » dont les images portent la fenêtre « CRAFT LOST » (`sea-arrival`, 30 déc. 2026 : toutes les mesures d'une journée) | l'avion continue tout droit entre deux passages, pendant `dataSettled`, et touche le relief ; `failure` n'était lu qu'à la fin de la mesure, et le `flyAt` suivant l'effaçait en laissant la fenêtre : un voile dessiné avec chaque image mesurée | figer le temps dans la page dès la dernière image mesurée ; replacer l'appareil à 1 500 m avant toute attente ; surveiller `.craft-lost` et `failure` **du début à la fin** du test, pas à un instant (`GUARD`, `whole` de `sea-arrival`) ; **regarder les images du run**, pas seulement ses chiffres |
| Rien ne bouge, `body.paused`, écran « craft lost » | un crash a mis en pause ; ou Échap a ouvert le menu pause ; ou un `.k-modal` retiré à la main | détecter `.craft-lost` / `body.paused` ; `game.pause(false)` ; fermer les écrans par leur bouton ; `damage: false` si la casse n'est pas le sujet |
| « … is not clickable: div#loading … / div.craft-lost / div.k-modal » | un calque (chargement, crash, pause) au-dessus | attendre la fin du chargement ; gérer le crash ; jamais `element.click()` |
| `waitFor(…firstFrameDoneAt…): 180000 ms` | la page n'a jamais dessiné : GPU occupé (autre page, orphelin), mini sans internet, chaleur | `lab-monitor`, `--sweep`, `thermal.ts --all` ; relancer seul |
| Tuiles « toujours en attente » / 429 | IGN partagé entre les deux Macs, ou orthophotos lentes | les données Terre depuis le disque (J8-T : `E2E_EARTH_DATA=on`, `earth-sync` entre les Macs) ; une zone neuve : un test IGN à la fois ; `waitProgress` plutôt qu'un plafond fixe |
| Un test hors ligne passe ici et échoue ailleurs ; « not on the disk — <url> » à la fermeture (`E2E_EARTH_DATA=offline`) | la tuile n'a jamais été chargée sur cette machine (le dossier n'a pas été échangé) | la charger une fois en `on`, ou `bun scripts/remote.ts earth-sync` ; un test qui mesure le réseau porte `// Earth data: network` |
| Image noire ou fausse alors que « compilé » | `variantReady` vrai dès le départ ; pastille « Compiling » encore là | `app.settled()` (`tracerSettled` + `compilesPending` + `compilingNow`) |
| Vue A/B : un côté plus sombre | exposition tenue au chargement | `app.exposureSettled()` des deux côtés |
| A/B : B plus rapide | B a chargé moins de tuiles | consigner le nombre de tuiles par côté ; `dataSettled` des deux côtés |
| Vol non reproductible | vol découpé en plusieurs `app.js`, ou page non gelée pendant `step` | un seul appel gelé ; plusieurs graines |
| Vol de référence (`golden`) rouge à 1e-9 | une modification réelle de la physique ou du sol | expliquer, puis réenregistrer (`UPDATE=1`), jamais sans raison |
| Le test passe seul, échoue enchaîné | état laissé par le test précédent (vitesses de rotation, mode, pause) | rendre chaque test indépendant (`newFlight`, placement, `pause(false)`) ; relancer avec `-t` |
| Hélicoptère posé « à 9 m » qui tombe à −560 m | `heli.air` prend une hauteur sur l'**ellipsoïde** ; la mer y est à +48 m en Méditerranée : il était sous l'eau (29 déc. 2026) | ajouter le géoïde (160 m demandés − `renderer.seaSurf.hc` lu), puis tenir par `heli.go({ hover })`, et vérifier `lost` nul |
| Lecture d'altitude fausse | datum confondu (mer, ellipsoïde, sol, sphère) | tableau des hauteurs de [BH-API.md](BH-API.md) ; AGL = `sys.heightOverGround` |
| `airInfo().agl` toujours `undefined` | ce champ n'existe pas | `sys.heightOverGround` |
| `c.last?.alt` sans effet | `camera.last` n'existe pas | `c.jetFigures()?.h` |
| Élévation du Soleil toujours `null` / −99 | `sys.sunElevation`, `renderer.sunElevationDeg` n'existent pas | `camera.skyInfo().sun.altDeg` (géométrique), `.lightAltDeg` (celle qui éclaire) |
| U ne fait pas décoller le F-35 (avant le 11 nov.) | U lançait le décollage orbital | depuis : le décollage automatique sur piste ; dans un test, la vraie touche (`app.press("KeyU")`) |
| Atterrissage dur ou train cassé à vitesse faible pendant une longue attente | le sol a changé sous l'appareil (tuiles arrivées) | sol chargé avant, tuiles bloquées pour un vol jugé |
| Le stationnaire ne tient pas | `hoverOver` a rempli les réservoirs | baisser `fleet.fuel` après le placement |
| Vue extérieure lointaine sans effet, appareil gelé (`freeze(true)`) | le gel arrête aussi le pas de la caméra (rig) : `camera.outside.dist` n'est pas appliqué | appareil **posé** (`game.land`) simulation en marche, ou en vol ; vérifier la distance (référence des tuiles `earthTiles.lon`/`sinLat` contre `geoNow()`) — J2-2, 12 nov. 2026 |
| Vue « extérieur 1,5 km derrière » en vol à quelques mètres de l'appareil | la distance de la caméra extérieure derrière l'appareil n'est pas tenue en vol (4–23 m mesurés) ; devant (`yaw: 180`) elle l'est | mesurer la distance caméra–appareil dans l'e2e ; pour éloigner la caméra en vol, la mettre devant — `j2-contact-camera` |
| `sys.geodetic()` pris pour la place de la caméra | en pilotage elle rend celle de l'appareil (`homePosition`) | la référence des tuiles (`earthTiles.lon`, `.sinLat`) suit la caméra sur la Terre |
| Une vue réglée n'apparaît pas | réglée pendant le gel | quelques pas, relire la monture |
| Le comportement contredit le code | bundle périmé du serveur de dev (`E2E_URL`), ou membre `__bh` non exporté dans `automation.ts` | e2e sans `E2E_URL` (serveur de production propre) ; vérifier l'export |
| Aucune sortie, aucun verdict | sortie coupée par `tail`/`grep` | journal complet dans un fichier, puis `grep` |
| Une variable sans effet sur `--remote` | seul `E2E=1` est transmis | `remote.ts run -- E2E=1 VAR=… bun test …` |
| Erreur WGSL au chargement | shader modifié non vérifié | `bun scripts/check-wgsl.ts` avant l'e2e |
| A/B d'image : A et B se reproduisent chacun mais diffèrent entre eux (RMSE A–B > A–A, luminance décalée) | la capture laissait l'appareil voler N images avant de le geler : la place atteinte dépend du rythme des images, différent d'un côté à l'autre (12 nov. 2026 : 100 m d'écart, LFTH 2,9 contre 3,0 km) | geler dès la pose (`flyAt` puis `freeze(true)` dans le même appel) et écrire la place de l'appareil avec l'image (`j2-page-camera` phase `still`) |
| Passages d'un A/B qui échouent en plein vol (`__bh is not defined`) | une autre session édite `src/` dans le même checkout : le côté servi depuis l'arbre de travail se recharge à chaud | servir le côté B depuis un commit détaché de ses seuls fichiers (`AB_REV_B=<commit>` de `ab-commit.ts`) |
| A/B de temps du fil principal sur le M1 Max sans verdict (GPU p50 25 → 40 ms dès le 2ᵉ passage) | la machine bride en « Heavy » pendant un vol et ne refroidit pas entre deux passages | attendre « Nominal » (`bun scripts/thermal.ts status`) avant chaque passage ; une attente « aucun autre e2e » par `pgrep -f "bun test tests/e2e"` ne doit pas tourner dans une boucle dont la commande contient ce motif (elle se trouve elle-même) |
| Une vue tenue (horloge gelée) ne converge jamais ; une page neuve, un changement mesuré « traîne » ou repart sans cesse (J2-4, 13 nov.) | `__bh.touch()` à chaque image dans l'attente : un toucher est une scène changée, donc une **invalidation globale** par image (`renderer.invalidationsBy.scene`) | attendre les images sans toucher (`completedFrames`, `requestAnimationFrame`, un plafond) ; toucher une fois après un réglage direct ; compter `renderer.invalidationsBy` autour de la mesure |
| `game.land` sur un terrain répond « landed » au lieu de « lined up » (Le Bourget, 937 m de l'axe ; 12–13 nov.) | des coordonnées de site écrites en dur dans le test : les sites ont été posés sur leurs vrais seuils le 2 nov. (fcfd8088), l'ancien point tombe hors de la piste | lire la place dans le jeu (`__bh.sys.runways()` → `R.site.lat/lon`, ou `lineUp(nom)`), jamais un nombre recopié |
| Un état de `tests/hud/states/` chargé ne finit pas son vol : remise de gaz « 1718 m off the axis », Lander à 27 m au lieu de 0,6 m (`report`, 13 nov.) | l'état date d'avant le sol WGS84 + géoïde (23 oct.) et les pistes revues : ses positions ne tombent plus sur le sol ni l'axe d'aujourd'hui | placer par l'API (`hoverOver` + `setAuto("land")`, `glideTo`) plutôt qu'un état ancien ; ou refaire l'état (`snapshot` au bon moment) et noter sa date — **05, 06 et 09 refaits le 14 nov. 2026** : `LAB_STATES=1 bun scripts/flightlab.ts run --only '^entry-bourget-i51$'` sauve un état à chaque changement de phase (`10-entry-glide`, `11-profile-outer` = le final) ; un état pris **en roulage** après le toucher a `ship.landed = null` (son résumé dit pourtant LANDED) : son sol n'est pas sauvé (rechargé temps en marche : non vérifié) ; prendre un état en vol ou arrêté (`landed-true`) |
| Après `importSave` dans un `App.boot()` sans scène de jeu, `freeze(false)` ne fait rien avancer : `__bh.time()` reste fixe, l'autopilote « vole » sans bouger ; seule la vue se recale (une altitude lue qui saute de ~30 m, temps arrêté) | la boucle de cette page ne fait pas avancer la simulation (pas de scène `game:`) | pas à la main (`for (…) __bh.step(1 / 30)`, comme `saves`) ou démarrer sur `hash: "scene=game:artemis"` ; lire `__bh.time()` deux fois avant de conclure qu'un appareil « ne descend pas » |
| « this test timed out after 5000ms » juste après une mesure juste, ou « a beforeEach/afterEach hook timed out » au démarrage (`modifier-keys`, `report`, 13 nov.) | un `test(…)` ou un `beforeAll` sans délai : bun en donne 5 s ; `app.shot`/`snap` attend la fin des compilations (~45 s ici), `App.boot` plus encore | toujours un délai explicite : `}, 60_000)` pour un test, `}, 180_000)` pour le démarrage |
| Un A/B de temps d'image : la première paire d'un passage montre toujours un gros écart (4–6 ms de trop), les suivantes non | le sol et le décor arrivent encore pendant la première paire : l'image ralentit puis accélère, une dérive non linéaire que l'ordre A B B A A B n'annule pas | attendre les données (tuiles, orthos, décor, compilations) avant la première paire ; un A/A dans chaque passage, jamais en premier (14 nov., `perf-ab`) |
| Chaque cran de molette agit deux fois (volets 0,25 → 0,5, portée du ND ×4, vitesse du FCU +8 au lieu de +4) en fenêtre visible seulement (`a320-deck`, 14 nov.) | Chrome sur un écran Retina multiplie le `deltaY` d'un `mouseWheel` CDP par le facteur de l'écran, pas par celui de la page émulée (1) : 50 envoyé, 100 lu | réglé dans `app.mouse("wheel")` : le facteur est étalonné une fois, par un cran que le premier écouteur de la page avale |
| Le ravitaillement automatique n'est jamais autorisé dans le jeu (`aar`, `crew-aar`, 14 nov.), alors que `tests/aar.test.ts` le vole jusqu'au bout | la loi lisait notre vitesse sur le mauvais pas : la place lue est celle du pas d'avant. À pas égaux (1/30 s dans les tests), l'erreur s'annule ; aux images inégales du jeu (8, 16, 25 ms), la vitesse lue alterne 70 et 680 m/s, la manette bat de 0 à 1 | réglé (`controller/aar.ts`, `lastDt`) ; un test sans tête qui vole une loi le fait aussi **sur des pas inégaux** (`steps = [1/120, 1/120, 1/40]`) : les pas égaux cachent ce défaut |
| Un téléchargement (zone hors ligne, tuiles) « pas prêt en 420 s » alors qu'il avançait (`offline-settings`, 15 nov.) | un plafond fixe sur un débit réseau qui varie : l'IGN sert ses dernières tuiles plus lentement que les premières | attendre sur la progression : la dire toutes les 30 s, échouer quand elle s'arrête (150 s) ou au-delà d'un total large, en disant où elle en est |
| Un ordre de la console d'équipage « refusé » sans réponse, le bouton désactivé (« ce simulateur ne reçoit pas d'ordres »), juste après un long `for (…) __bh.step()` d'un seul bloc (`crew-space-actions`, 15 nov.) | des secondes de page figée : le lien de la salle se ferme après, les instruments (événements mous) sont abandonnés jusqu'à son retour, la console tient le simulateur pour muet ; un `.click()` sur un bouton désactivé ne fait rien | attendre que la console reprenne (`actions.can(…)` vrai **et** le bouton actif), puis la réponse au tableau ; découper la boucle n'aide pas ici : la boucle d'images, entre deux blocs, fait perdre l'ISS à l'autopilote d'amarrage (« out of reach ») |
| Après U (le décollage automatique du F-35), le pilote automatique réglé pendant la montée est ignoré : l'avion en palier à ~100 m et 210 m/s sur l'axe de la piste (`parcours-ville`, 15 nov.) | les maintiens engagés pendant le roulage prenaient le manche du décollage pour celui du pilote et, lâchés à sa fin, tenaient la hauteur du moment | corrigé (15 nov.) : les choix faits pendant le décollage sont armés et deviennent ses maintiens à sa fin (`takeoff-armed`) ; un test qui règle l'autopilote juste après U peut le faire, il est appliqué à la fin du décollage |
| L'âge des écrans de l'appareil explose (15 s) dans un relevé qui passe en vue extérieure (`parcours-ville`, 15 nov.) | hors du cockpit, l'écran n'est pas dessiné, donc pas renvoyé : son âge grandit sans que l'information soit périmée pour le pilote | asserter l'âge sur les seuls relevés en monture `cockpit` |
| Une attente de compilation de 240 s jamais atteinte, l'image pourtant prête (`a320-deck`, 14 nov.) | le test attendait que le texte « Compiling the ray tracer » disparaisse : sur une scène immobile, la pastille reste (défaut du moteur, PROBLEMES) | attendre l'état du moteur, sur sa progression : `app.settled()`, jamais le texte d'une pastille |
| Au décollage, l'avion glisse de côté (0,2–0,4 m/s, 8 m à VR à Edwards) cap dans l'axe, les pneus ne sentant rien ; pas en 2067, pas partout (`takeoff-axis`, 16 nov.) | **le jeu** : l'horloge du vol, comptée en M depuis 2067, arrondie à chaque sous-pas (40 ans avant : ~0,1 µs de résolution) — l'avion avançait du pas exact, le monde du pas arrondi ; 14 µs/s × 29,8 km/s de la Terre sur son orbite | corrigé (`controller/motion.ts` : le pas que l'horloge prend vraiment). Un test daté loin de 2067 le montrait, pas les autres |
| Un A320 qui part de l'axe au roulage sous la pluie (`a320-effects`, 16 nov.) | le vent de la pluie (8 m/s, rafales) de travers, personne au palonnier : l'avion se met au vent | `AXIS_PILOT_ON` (le palonnier d'un pilote) et l'axe asserté (`AXIS_WATCH_*`) |
| Après `flyAt` + `HELD`, une approche « pas établie » qui l'était avant (`crew-approach`, 16 nov.) | `HELD` volait 6 s pour engager les maintiens : 600 m plus loin, hors de la pente posée | `HELD` ne déplace plus le F-35 (3 pas, poussée posée) |
| Un témoin « sans ombres » sur la Lune reste presque identique, ou une vue haute passe parce qu'elle est blanche (`sun-shadow-depth`, 21 nov.) | `sunShadowOn=false` reprend la marche du relief et conserve ses ombres ; calcul des horizons encore en cours, exposition et gigue variables, saturation masquant la différence | pour le témoin sans ombres du relief : `liteSkip=4` ; attendre `moonTiles.pending===0` et `horizonMaps.state==='done'`, tenir l'exposition et contrôler la luminance de la capture ; comparer à un A/A. Treize cas GPU contrôlés vérifient séparément la validité du lecteur et ses occultants réels |

| L'AP de l'A320 lu « non engagé » alors qu'il vole (`studio-rv7-a320`, 4 déc.) | lu dans `jetModes` (les maintiens du F-35) ; `a320Fmgc.fma()` rend un objet, pas un texte | `__bh.camera.a320Fmgc.ap1`, `.athr`, et l'FMA composée de `[thrust, vert, lat, ap, athr]` |
| Une grandeur du HUD comparée image à image s'écarte de quelques mètres « par blocs » (`studio-rv7-a320`, 4 déc.) | en jeu elle avance au pas du vol (deux images identiques, puis 9 m) ; relevée une image sur deux et interpolée, la mesure lisse ce que le jeu ne lisse pas | relever **chaque** image gardée (`__bh.studio.rec.probe`) et interpoler entre images consécutives, comme le film |
| L'image reste figée sur la première, `TypeError … reading 'wind'` dans `flyShip` au premier `__bh.step` (`studio-rv8`, 4 déc.) | `settings.weather = "clear"` : ce préréglage n'existe pas (le calme est `"fair"`) ; le pas du vol levait à chaque image | les préréglages de `WEATHER_PRESETS` (`src/weather.ts`) ; depuis le 4 déc. un préréglage inconnu est volé comme `"fair"` |
| Le F-35 ne tourne pas (5° de trajectoire) après `jetModes.hdg = …` (`studio-rv8`, 4 déc.) | écrire la cible n'engage pas le maintien de cap | `camera.apSet({ hdg })` [rad], qui l'engage (BH-API) |
| Une prise de « 10 s » dure 71,6 s (2 237 images) ; puis, la prise bornée, le cap donné à 9,6 s au lieu de 1 s : le virage commence après elle (Sam l'a vu) (`studio-rv8`, 4 déc.) | pendant l'enregistrement, chaque appel CDP du test (`Runtime.evaluate`, `Input.dispatchMouseEvent`) met 2 à 39 s à passer sur la page occupée | jouer tout le scénario de la prise dans la page, sur son horloge : la sonde `rec.probe` donne les caps (`apSet`), tourne la tête (`camera.setLook`, la fonction du glissé), prend l'image du jeu (`renderer.exportPNG`) et arrête la prise ; le test lit ensuite les instants de chaque action et les vérifie (± 0,15 s) |
| Le virage du F-35 à 220 m/s ne fait que 6° de route en 10 s (`studio-rv8`, 4 déc.) | l'autopilote vire à ~0,6–1,5°/s à cette vitesse | prouver le virage par l'inclinaison (`camera.attitudeNow().bank`, ±28–30° vus), la route ≥ 3° en second |
| Un film sur Luxembourg-ville annonce 66 min, la préparation du trajet « ne sert à rien » : le jeu refait 1 421 des 2 001 cellules qu'elle vient de faire (`studio-rv8`, 4 déc.) | le serveur local sert `assets/lux` (38 cellules d'échantillon) ; le reste du pays est fait de remplaçants Overture, jamais gardés dans le cache préparé (`luxStandInCell`) | un e2e qui juge Luxembourg (images, temps, caches) sert le paquet national : `LUX_DATA_DIR=<…>/out/lux-national`, et vérifie `earthTiles.nationalAt === "lux"` |
| Chaque image d'un film tenue au plafond de 30 s par « near scene refreshing » (`studio-rv8`, Luxembourg, 4 déc.) | un délai du jeu compté en temps réel (`STREET_REBUILD_MS` 20 s) alors qu'une image de film dure 20–30 s : une révision des rues, donc une scène complète, à chaque image | tout délai de cadence d'un module lu pendant un film suit l'horloge du film (`frameNow`) ; le prouver par un témoin à l'ancien chemin (`RV8_RHYTHM=wall` : 407 s contre 134–155 s) |
| Deux passages identiques d'un film « préparé » : 101 s puis 160 s (`studio-rv8`, Luxembourg, 4 déc.) | l'attente des tuiles et de la scène proche varie d'un passage à l'autre (59 à 105 s) | un A/B de temps de film se juge sur plusieurs passages par côté et à état de cache égal ; un passage par côté n'est qu'une indication |
| Un relevé par seconde de la scène proche dit « aucune cellule de rue manquante », mais la scène se refait encore et encore (`studio-rv8`, 5 déc.) | l'état est bref : les cellules manquantes sont posées à l'arrivée de la scène et vidées dans la même image (le pool les a déjà) ; un échantillon par seconde ne le voit jamais | relever la valeur à l'événement (`earthScenery.streetMissingDrawn`, posé quand la scène est dessinée), pas seulement l'état courant ; un correctif « qui ne change rien » à l'A/B se relit au relevé (ici : la scène refaite pour les coins du carré des rues, puis pour des cellules jamais gardées) |
| Le même film au Luxembourg : 65 s, puis 155 s (`studio-rv8`, 4 déc.) | le cache disque de l'e2e ne gardait pas les hôtes du Luxembourg (`*geoportail.lu*` hors de `patterns`) : son LiDAR et ses orthophotos venaient d'Internet ; et la machine chauffe d'un passage à l'autre (dessin 20 → 31–40 s) | vérifier qu'une source nationale nouvelle a son hôte dans `earth-cache.ts` (des fichiers apparaissent sous `~/Documents/DEV/earth-data/<hôte>`) ; un A/B en passages alternés A B A B, le premier passage « frais » à part |
| Un e2e « au-dessus de Chamonix » passe, ses chiffres plausibles, et sa planche montre une coque de vaisseau sur les étoiles (`studio-rv4b`, 5 déc.) | `scene=game:artemis` démarre dans l'espace ; l'e2e n'avait pas de `flyAt` et rien n'affirmait le lieu : un calibrage de débit fait sur un ciel presque noir | poser l'appareil (`flyAt`, monture, `viewReset`) et **affirmer le lieu et l'appareil** (lat/lon dans la zone, `fleet.active`, `shipMount`) avant et après chaque film ; regarder la planche avant de croire les chiffres |
| Le second enregistrement d'un e2e échoue : `[data-testid=time-record] is not clickable: div.k-modal…` (`studio-free-camera`, 5 déc.) | après un film, le Studio ouvre l'aperçu de la vidéo dans une fenêtre modale qui couvre ● | fermer l'aperçu (`[data-testid=video-preview-close]`) après chaque film, avant le ● suivant |
| Une capture après un changement de réglage montre la notification « les shaders compilent encore » et une image de remplacement (`sunset-sun-rays`, 5 déc.) | un réglage ou un `renderer.tune` qui change le noyau (`TUNE_GSKIP`, pipeline, ombrage) compile un nouveau variant en dizaines de secondes ; un nombre fixe d'images ne l'attend pas | avant chaque capture, attendre `renderer.frameCompleteness()` : `compiling` à 0 et `standIns` à 0 sur 30 images de suite, avec un compteur et un plafond |
| Un enregistrement accéléré (`game.warp(40)`) au réglage maximal dure 14,8 s pour un ● de 16 s (`studio-free-camera`, 5 déc.) | à ≈ 9 images/s, la dernière image gardée tombe avant l'arrêt ; l'écart grandit avec la lenteur de la vue | une borne de durée plus lâche quand la vue est lente (REC_S − 2,5 s), et le nombre d'images gardées dans le log |
| La capture d'une vue `around` ne montre ni le sien ni l'autre, ou montre le sien de dos (`net-shuttle`, `net-modes`, 28 déc. 2026) | les angles posés dans la même image que le changement de vue sont réécrits (`aroundFromHere`) ; après un placement, la caméra met quelques secondes à rejoindre sa place | `viewAround` et `viewPast` de `lib/view.ts` : la vue d'abord, ses angles trois images plus tard, puis l'attente |
| Un pilote de test en page reste devant une porte, manche poussé, jusqu'à vider sa batterie (`drone-room`, 11 et 28 déc. 2026) | parti de côté, il visait la suite de la porte sans être dans son axe et s'appuyait sur le montant : ses chocs (`state().hits`) et sa place par rapport à la porte le disent | le point d'avant la porte **et** son axe (40 cm) avant de la viser ; « pas passé en 60 s » dit tout de suite, avec la place |
| Un levier « sans paquet » ne retire rien : 1 411 cellules luxembourgeoises chargées quand même (`u0-lux-pack`, 22 déc. 2026, vu par le témoin négatif) | un script d'initialisation (`initScript`) qui remplace `fetch` ne vaut que pour la page : le worker des cellules charge le manifeste avec son propre `fetch` | refuser l'URL au réseau, par CDP `Fetch` sur la page **et** chaque worker, posé avant la première navigation : `App.boot({ earthRefuse: ["/data/lux/manifest.json"] })` ; affirmer `app.earth.counts.refused > 0` à côté du résultat |

---

## 8. Écrire un nouvel e2e qui vole

1. **En-tête** : ce qu'il prouve (sa première phrase, courte, est la seule montrée sur la bannière), puis
   `// Duration: ~N s ici.` et `// Done when: …` en début de ligne (la bannière et le catalogue) ; une ligne dans
   [E2E-CATALOGUE.md](E2E-CATALOGUE.md). **Ses étapes déclarées dès le début, et leur avancement dit en cours de route**
   (règle 12 ; [E2E.md](E2E.md), la bannière, point 6).
2. `App.boot({ hash: "scene=game:artemis", tiles: false })` si les données du sol ne sont pas le sujet ;
   `tiles: true` si l'image doit montrer le vrai sol (Sam : images chargées pour tout test visuel).
3. `waitFor("__bh.camera.piloting")` ; changer d'appareil et attendre `fleet.active`.
4. Placer ; avec `tiles: true`, `placeLow` ou `flyAt` → gel → `dataSettled` → `flyAt` à nouveau.
5. Après le placement : carburant, volets, train, autopilotes (formes gardées ou `apSet`), vue cockpit + `refresh()` +
   `viewReset()`, quelques pas.
6. Verdict physique : **un appel**, gelé, pas fixes, plafond en pas, sortie sur succès ou `airFlight.failure`, objet
   simple rendu ; assertions côté Bun.
7. Besoin d'images : paquets de pas avec une image entre ; temps réel : chien de garde.
8. Captures aux états jugés, avant les `expect` ; sous `remote-results/<fichier>/`.
9. Entrées réelles pour tout geste du joueur (`app.press`, `app.click`, `app.mouse`) ; jamais Échap pour fermer.
10. Attentes plafonnées qui disent ce qui manque ; aucun `.catch(() => {})`, aucun `Bun.sleep`.
11. `expect(app.cdp.errors).toEqual([])` ; `afterAll` : `app?.close(); stopServer();`.
12. Le faire échouer sans le correctif qu'il protège (un test de régression a déjà passé dans les deux cas).
13. L'état de vol asserté à chaque phase (règle 13 du §0) : AP/ATHR engagés, `engineNow`, train, vitesse au-dessus du
    décrochage, assiette ; au sol l'axe de piste (cap et écart latéral) avant la mise en puissance et pendant le roulage ; gelé pendant les attentes ; un geste manuel rendu et l'état d'après vérifié.

### Fichiers modèles

| Besoin | Copier | Durée médiane |
|---|---|---|
| Atterrissage, approche (déterministe) | `landing.e2e.test.ts`, `runway-wind` | 33–41 s |
| Train | `gear.e2e.test.ts` | 21–33 s |
| Jet sur ses maintiens, pas à pas | `f35-challenges`, `f35-nav` | — |
| Jet bas sur le vrai relief | `paris-night-flight`, `motion-quality`, `lib/place.ts` | ~3–4 min |
| Au sol, sur la piste | `runway-placement`, `ground-placement` | 15 s |
| Vol à la main, clics cockpit | `cockpit-flight` | 23 s |
| Manette réelle | `hotas-flight` | 21–29 s |
| Vaisseaux, vols de référence | `golden` + `lib/flights.ts`, `rates` | 11–35 s |
| Amarrage | `dock-undock` | 14–16 s |
| Vol long en temps réel | `school-demos` (chien de garde) | selon la démo |
| Annonces lues sur les images | `callouts` | 29–38 s |

À ne pas copier comme modèles : `a320-*` (attente texte 240 s), `jetmodes`, `gcas`, `deckland`, `trap`, `ils`,
`f35-flight-ops`, `assist-dock` — des démonstrations en temps réel pleines de `Bun.sleep` et d'attentes de 150–420 s,
chacune doublée d'un test sans page qui juge la physique.

---

## 9. Défauts connus dans les tests actuels (relevés le 6 nov.)

- ~~`c.jetModes.alt = c.last?.alt ?? …`, `airInfo().agl` (`cockpit-flight`), `__bh.sys.sunElevation?.()`
  (`coast-survey`)~~ — corrigés le 11 nov. : `c.jetFigures()?.h`, `sys.heightOverGround`, `camera.skyInfo().sun.altDeg`
  (aussi `renderer.sunElevationDeg`, absent, dans `earth-horizons` et `sky-open`) ; `cockpit-flight` revolé (23 s au lieu
  du plafond de 200 s), `runway-mesh` (altitude tenue à 5 m près).
- 8 fichiers `a320-*` : attente du texte « Compiling the ray tracer » 240 s, erreur avalée.
- 94 attentes suivies de `.catch(() => {})` ; 275 attentes de 120 s ou plus ; 74 `Bun.sleep` de 5 s ou plus.
- Entrées synthétiques depuis la page : `KeyboardEvent` (`gear`, `cockpit`), `.click()` (≈ 7 fichiers), Échap pour
  fermer un panneau (`f35-nav`).
- 273 fichiers sur 394 n'affirment pas `cdp.errors` ; presque aucun test de vol n'a ses lignes `Duration:` / `Done when:`.
- `f35-challenges`, `f35-nav` écrivent leurs captures dans `/tmp` par défaut.
- Aucun e2e ne fait voler l'autopilote ou l'approche de l'A320, ni un alunissage pas à pas, ni le STOVL de façon
  déterministe.

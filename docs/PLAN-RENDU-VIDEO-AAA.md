# PLAN-RENDU-VIDEO-AAA — le rendu vidéo du jeu : tout l'écran sauf l'UI, chaque image complète, des paliers de qualité

**Écrit le 4 décembre 2026 (15:10 UTC), à la demande de Sam. État (4 déc., 15:45 UTC) : RV0 fait (constat vu à l'écran, §3) ; RV1
implémenté en partie (compilations et remplaçants comptés, données déplacées ; modèles, KTX2 et météo à faire ; témoins navigateur passés le 4 déc.) ;
RV2 fait (le Studio, 4 déc. 16:00 UTC) ; RV7 fait en premier palier (● → Rendu › un enregistrement, 4 déc. 16:45 UTC, D6) ;
RV4 fait (le son le 4 déc. 17:30 UTC ; le fichier écrit au fil de l'eau, les débits et la suite PNG le 5 déc.) ; RV8 premier lot
mesuré (4 déc. 21:20 UTC : le trajet préparé ne fait pas encore gagner de temps, la qualité du film est la sienne, le film rapide
« shaders seulement » 7,3× plus vite) ; RV12 fait (5 déc. 03:55 UTC : sans appareil, la caméra libre filmée — le Golden Gate au
couchant, le terminateur de la Lune —, une attente parasite sur la Lune corrigée) ; RV3 premier lot (5 déc. : les images tracées
convergées par le Studio, « Scènes tracées » ; la couleur du rendu hors ligne corrigée le même jour, ci-dessous : il prend le profil
d'image de l'écran ; vivantes par défaut, pour le coût — Sam, 5 déc. ; les images hybrides tenues mesurées sans gain et retirées) ;
RV5 premier lot (5 déc. : les paliers Brouillon, Rapide, Équilibré, Maximal et Personnalisé, les réglages du film tenus puis rendus,
le flou de mouvement des films rallumé, la toile tenue dans le budget de pixels du raster ; temps mesurés sur ce Mac) ; RV6 fait
(5 déc. 14:20 UTC : les quatre leviers du Maximal — 8 sous-images accumulées, eau et nuages à pleine cadence, vrai ratio 2 sous un
budget du film et sa vérification mémoire, 64 éch. — mesurés sur ce Mac, ci-dessous) ; RV8 cinquième lot (5 déc. 15:00 UTC : deux
attentes sans gain retirées, Paris de 90,3 à 50,6 s, son image 0 de 30 à 15,7 s ; les tuiles du trajet restent).**
**Mode : normal** (décision de Sam, 4 déc. 2026). **Machine visée : ce Mac (M1 Max).**

Références : [stratégie](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) §7 (architecture), §8 (performance), §19 (expérience complète) ;
[GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) §5.1 (passes par chemin, colonne « Offline »), « Films image par image » ;
[PLAN-VIDEOS-PROMO](PLAN-VIDEOS-PROMO.md) et [VIDEOS-PROMO](VIDEOS-PROMO.md) (l'outil des e2e, ses leçons §8) ;
[PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md) (profils, compilations anticipées) ; [PLAN-MODES-AAA](PLAN-MODES-AAA.md) M8
(le mode photo et ses vidéos) ; [BH-API](BH-API.md) (`__bh.film`, `__bh.render`) ; [E2E](E2E.md), [E2E-VOLS](E2E-VOLS.md).

---

## 0. La demande et les décisions de Sam (4 décembre 2026)

> « Ok, maintenant, on va travailler sur la fonctionnalité rendu hors ligne du jeu (sur ce mac).
> Les rendus hors ligne doivent être parfaits, et faire une vidéo de TOUT ce qu'il y a à l'écran (raster ou tracer), sauf l'UI.
> Le rendu hors ligne doit attendre pour chaque image que les données soient chargées (assemblées) et que les shaders soient compilés.
> De plus il doit y avoir plus de réglages de qualité.
> AAA rendu hors ligne (qui en fait devient un rendu évolué).
> Le but : faire des vidéos du jeu rapidement et en bonne qualité. »

Précisions données pendant l'analyse :

- « L'idée de "hors ligne", c'est pour donner du temps au tracer de converger ; pour le raster, pas besoin de faire ça. »
- « Le rendu vidéo doit prendre tout ce qu'il y a à l'écran sauf l'UI. »
- « Pas de HDR10, ok. »

| # | Question | Décision de Sam |
|---|---|---|
| D1 | Rejouer une partie jouée | **Une bande d'état.** On enregistre en jouant tout ce qui se voit, puis on le rejoue interpolé au pas du film. Le direct « à partir de maintenant » et les plans du réalisateur restent. Pas de resimulation déterministe. |
| D2 | Le HUD et le casque en vue cockpit | **Au choix, gardés par défaut.** Le reste de l'UI est toujours ôté : panneaux, étiquettes, réticules, trajectoire prédite, compteurs. |
| D3 | Le palier « Maximal » | **Les quatre leviers coûteux** : sous-images accumulées (vrai flou de mouvement, anticrénelage), eau et nuages à pleine cadence, ratio 2 (suréchantillonnage), traceur convergé à 64 échantillons par pixel. |
| D4 | Le mode de travail | **Normal** : chaque lot vérifié au fil de l'eau, e2e ciblés sur ce Mac, captures et temps par image montrés. |
| D5 | Le HDR10 | **Non** pour le rendu du joueur. L'outil promo garde le sien (rien n'est retiré). |
| D6 | Le parcours du joueur (4 déc., après RV0) | « Le joueur appuiera sur le bouton rec (en jeu), puis stop le rec, ira dans rendu, sélectionnera l'enregistrement, les réglages et fera le rendu. » **C'est le parcours principal** : il passe par la bande d'état (RV7), **avancée juste après RV2**. Le direct « à partir de maintenant » reste un plan secondaire. Choix pris à la réponse (révisables) : plusieurs enregistrements gardés, datés, conservés après un rechargement, rognables au début et à la fin ; la caméra et les changements de vue rejoués tels que joués, la qualité, la taille et le HUD choisis au rendu. |
| D7 | L'écran pendant le rendu (4 déc.) | « Pendant le rendu, l'interface de rendu doit être cachée, seul l'avancement et un bouton stop, mais le joueur doit voir le rendu se faire. » **Fait en RV2** : `body.studio` cache toute l'interface de la page ; la vue montre chaque image du film telle qu'elle est faite, avec le HUD seulement quand le film l'a ; la barre du Studio (`src/studio/studio-bar.ts`) dit l'image, le temps restant, ce que l'image attend, et porte Stop. |
| D8 | Le panneau texte du HUD dans les films (4 déc., après RV7) | « Faut-il garder le panneau « F-35B · AVIONICS » ? » — « **Non**. » Un film garde la symbologie du casque, pas ses panneaux texte : `drawAvionics` (F-35) et `drawCraftPanel` (les autres appareils) ne sont pas dessinés quand le HUD l'est pour le Studio (`SymFrame.film`, posé par `FlightHud` pendant un film). Même règle pour la fiche de la piste (distance, écart, pente, PAPI, vent ; 4 déc. 21:30 UTC, vue dans le film de l'A320) : son contour, ses portes, ses repères, les marques MLS et l'appel FLARE restent. |

Choix pris à l'écriture, faute de question (révisables) :

- **La sortie se fait dans le navigateur** : H.264 par WebCodecs, son AAC, écrit au fil de l'eau dans un fichier choisi au départ.
  Pas d'outil local à installer ; le jeu publié le fait aussi. Une suite d'images PNG dans un dossier est offerte en plus.
- **Le son du jeu est enregistré image par image** (le chemin de `src/audio/film-sound.ts`) : les sons du monde et la radio.
  Sans les bips de l'interface. La musique est en option, coupée par défaut. À confirmer au lot RV4.

---

## 1. Ce qui existe (inventaire du 4 décembre, `d2c257e5`)

### 1.1 Le rendu du joueur (« Rendu hors ligne », mode photo F4)

- **Le panneau** : `src/renderdialog.ts` (`setupRenderDialog`). Préréglages « Vidéo · Full HD » et « Méga photo 8K ». Il règle la
  résolution (jusqu'à 8K, bornée par `renderer.maxRender`), les échantillons par pixel (16–4096), l'intégrateur des géodésiques
  (Dormand–Prince 1e-6 / 1e-5, RK4 fixe), l'échantillonnage adaptatif (seuil de bruit), l'obturateur [M] et le budget GPU par image.
  Exports PNG, PNG 16 bits, EXR linéaire.
- **La vidéo** (section du même panneau, `runVideo`). Plans : direct (le jeu continue, sans les touches), prise enregistrée
  (`src/take.ts`, le ● de la barre du temps), orbite, plongée, traversée du trou de ver, caméras du réalisateur. Durée, cadence
  24/30/60, temps (comme en direct, figé, autre accélération), obturateur 0 / 180° / 360°, MP4 H.264 ou WebM VP9, brouillon
  640×360 à 4 échantillons. **Chaque image est un rendu hors ligne** (`encodeFrame` → `renderer.startOffline`), relu en 8 bits
  (`exportRGBA`), encodé par WebCodecs (`src/video.ts`, `Mp4Writer`/`WebmWriter` sans dépendance). **Pas de son.** Le fichier est
  téléchargé à la fin ; l'écrivain garde tout le film en mémoire jusque-là.
- **Le rendu hors ligne** (`renderer.ts` `startOffline`, `offlineFrame`) : une cible à part, tracée par bandes avec le noyau de
  qualité (`q`), la passe d'environnement, puis la chaîne post (`encodePost`) dans `renderDisplayed`. **Aucune passe raster** :
  GRAPHICS-PIPELINE §5.1, colonne « Offline » — ni visibilité, Soleil, GTAO, ombres des arbres (C6) ; ni nuages en
  demi-résolution (C11–C12) ; ni astres, étoiles en points, matériau, eau raster (C15–C19) ; ni temporel (E5–E6). Dans
  `dispatchTrace`, ces passes dépendent du paramètre `s` et de `!quality`, que le chemin hors ligne ne donne pas. Les feux du
  trafic, les disques des astres et le masque du cockpit sont réservés à l'image vivante (`t === this.live`). Depuis le
  15 nov. 2026, la Terre proche n'a plus de repli tracé en jeu : **la vidéo du joueur montre donc, près du sol, une autre image
  que l'écran** (sans les cellules de bâtiments, la couche lointaine, les forêts par cellule, l'eau étagée). *Constaté dans le
  code ; pas encore vu à l'écran (lot RV0).*
- **L'attente** : le travail recommence quand des tuiles, des surfaces ou du décor arrivent ; « fini » attend `earthSettled`
  (tuiles, surface, décor, cartes) — pas les cellules, ni la couche lointaine, ni les forêts, ni les rues. Le noyau de qualité est
  attendu ; les autres compilations ne le sont pas.
- **Les accès** : le bouton `btn-render`, la barre du mode photo (`ui/photo.ts`), le replay (`ui/replay.ts` → prise → vidéo),
  TARS (`video.start/state/stop/shots`, `capture.*`), `__bh.render` (une image fixe sauvée par le serveur de dev).
- **e2e** : `photo-video.e2e.test.ts` (un brouillon d'orbite d'une seconde, lu dans l'aperçu).

### 1.2 L'outil des films promo (e2e, hors du jeu)

`tests/e2e/lib/director.ts` (`recordPromo`), `src/automation.ts` (`__bh.film`), `main.ts` (`filmHold`) :

- **L'image vivante, pas à pas** : `film.frame()` avance la simulation de 1/fps s puis laisse passer une seule image (raster et
  traceur, tout ce que montre l'écran). L'horloge du rendu est celle du film (`frameNow`). L'obturateur est une part du pas
  (`renderer.film.shutter`). Le décor proche n'est jamais « rapide ». Le trafic réel suit l'horloge du film.
- **Les attentes** : avant chaque image, `__bh.sys.flightReady()` (tuiles, orthophotos, scène proche, cellules de bâtiments,
  maillages, forêts, rues, couche lointaine, tuiles de la Lune et de Mars), plafonnée et dite dans `cuts.json`. Puis
  `renderer.compilingNow` : les noyaux du traceur, 90 s au plus.
- **La qualité** : ratio de pixels, ombrage (`every`), échelle 1 tenue (`forceScale`), sous-échantillonnage 1, obturateur 90°,
  mélange temporel coupé par scène, images tenues (`film.converge(n)`), convergence tracée (`film.still`, `PROMO_SPP`).
- **La sortie** : PNG par DevTools (base64), puis ffmpeg (H.264 CRF 14, son AAC). Ou HDR10 (`exportHDR`, `src/hdr10.ts`,
  `libx265`). Le son est enregistré image par image (`FilmTape`) puis rejoué hors temps réel.
- **L'UI** : ôtée par `film-clean`, sauf le HUD en vue cockpit (`canvas.fl-hud`) ; en HDR10, `hdrFrame` compose `#overlay`, le
  HUD et la couche d'interface.

### 1.3 L'écart avec la demande

| Exigence | Vidéo du joueur | Outil promo |
|---|---|---|
| Tout l'écran, raster ou traceur | **non** — traceur seul | oui — l'image vivante |
| Sans l'UI (le HUD au choix) | l'export n'a pas d'UI, mais pas de HUD non plus | oui |
| Données attendues à chaque image | en partie (`earthSettled`) | oui (`flightReady`), hors du jeu |
| Compilations attendues | le noyau de qualité seul | les noyaux du traceur ; les pipelines raster non vérifiés |
| Traceur convergé | oui | possible, lent (31 s l'image 720p à 16 échantillons, kerr-mini) |
| Réglages de qualité | ceux du traceur seulement | variables d'environnement d'un test |
| Son | non | oui |
| Rejouer ce qu'on a joué | la prise : caméra, vaisseau, quelques états | non (un découpage écrit) |

**Conclusion.** Le bon cœur existe déjà, mais dans l'outil des e2e : l'image vivante avancée pas à pas, avec ses attentes.
Le chemin du joueur reste utile pour ce que Sam lui donne : **laisser converger le traceur**. Le plan amène le premier dans le jeu,
y branche le second pour les scènes tracées, et fait de l'outil promo un client de la même boucle.

---

## 2. Ce qu'on vise : le Studio, une boucle image par image

```
source            image complète ?          rendu de l'image                 capture             sortie
(prise rejouée,   données (flightReady),    raster/hybride : l'image vivante  l'écran sans l'UI   H.264 + AAC
 direct, plans  → noyaux et pipelines,    → au palier (images tenues,      → (HUD en option),  → écrite au fil
 du réalisateur)  aucun remplaçant dessiné  sous-images) ; tracé : convergé   GPU, réduite        de l'eau
                                            à N échantillons par pixel
```

Les responsabilités (CLAUDE.md, « une responsabilité commune avant plusieurs lecteurs ») :

- **Le monde** dit si les données d'une vue sont là. `flightReady` quitte `automation.ts` pour un module du jeu, lu par le Studio,
  le réalisateur des e2e et les tests.
- **Le renderer** dit si l'image qu'il vient de dessiner est complète : ses noyaux et pipelines compilés, aucun remplaçant
  (`rasterStandIn`, noyau voisin, ciel d'attente). Il possède aussi l'accumulation et la relecture.
- **Le Studio** (`src/studio/`) possède la boucle du film : horloge, pas, tenue de la boucle (l'actuel `filmHold`), attentes,
  capture, encodage, son. `__bh.film` en devient un client mince, le panneau du joueur et TARS aussi.
- **La bande d'état** (la prise étendue) possède ce qui se rejoue. Elle unifie `take.ts` et la bande du replay (`ui/replay.ts`).

## 3. Les lots

Chaque lot : tests unitaires du code touché, `tsc`, Biome, `check-wgsl` si un shader change, `pipeline-inventory --check`.
Puis un e2e ciblé sur ce Mac, captures avant/après et temps par image montrés à Sam (mode normal). Une seule charge IGN à la fois
entre les deux Macs. Pendant une mesure sur ce Mac : pas de push, pas de `tsc` lancé à côté.

### RV0 — Le constat à l'écran (diagnostic, aucun changement du jeu)

- Un e2e sur ce Mac rend une image de la vidéo du joueur et capture l'écran au même instant. Trois scènes : vol bas à Chamonix
  (raster), Toulon au ras de la mer (eau), une scène tracée (Gargantua). Il prouve ou réfute l'écart du §1.1 en images.
- Les temps par image du chemin actuel (hors ligne, 1080p, 64 échantillons) et de l'image vivante pas à pas, sur ce Mac.
- L'inventaire de ce que la prise et le replay enregistrent, comparé à ce qui se voit (appareils, armes, effets, trafic, météo).
- L'inventaire des chargements que `flightReady` ne compte pas encore : modèles 3D du trafic, textures KTX2, météo, pipelines raster.

**Fait le 4 déc. (ce Mac, M1 Max, `13dd200b` + RV1, e2e `studio-rv0`, 1600×900, réussi en 497 s).** Planches
`docs/progress/rendu-video/rv0-*.jpg` (écran à gauche, image hors ligne à droite) ; chiffres `remote-results/studio-rv0/rv0.json`.
- **Toulon au ras de la mer : l'écart est pire que prévu.** L'image hors ligne est **noire sauf le F-35** (ni mer, ni ciel, ni
  côte) et n'a pas reçu un échantillon en 110 s. Écart moyen par bloc à l'écran 107,8 / 255.
- **Chamonix, cockpit** : convergée (62 éch. en 34,8 s), mais une autre image : éclairage et contraste différents, pas de HUD.
  Écart moyen 7,5.
- **Gargantua** : fidèle (8 éch. en 11,6 s, écart moyen 5,6 — le HUD en plus à l'écran). Le chemin hors ligne ne vaut que pour les
  scènes tracées : le Studio raster (RV2) est nécessaire, le traceur convergé (RV3) réservé aux scènes sans raster.
- **L'export de l'image vivante sans UI** (`exportRGBA(true)`) suit l'écran : écart 1,0 (Gargantua), 5,2 (Chamonix), 20,2 à Toulon
  où le HUD de la vue poursuite fait toute la différence. C'est la base de la capture de RV2.
- **L'image vivante pas à pas** (`film.frame`, 24 images) : médiane 104 / 60 / 272 ms, 95ᵉ centile 142 / 530 / 308 ms, maximum
  243 / 745 / 309 ms (Toulon / Chamonix / Gargantua). À Chamonix, des images longues (données qui arrivent pendant le pas) :
  la raison de l'attente par image de RV1.
- **Pas fait dans RV0** (reporté) : les temps du chemin hors ligne en 1080p à 64 échantillons ; l'inventaire de ce que la prise
  enregistre (→ RV7) ; l'inventaire des chargements que `flightReady` ne compte pas (modèles, KTX2, météo → RV1, suite).
- La scène de Toulon a été posée avant le changement d'appareil (vue poursuite au lieu du cockpit) ; l'e2e attend désormais le F-35.

### RV1 — Le contrat « image complète »

**Implémenté en partie le 4 déc. (non mesuré ; témoins unitaires seulement).** `src/gpu-pipelines.ts` compte toutes les
compilations asynchrones du device, par libellé (3 tests : positif, négatif, création qui jette). `renderer.frameCompleteness()`
réunit les noyaux du traceur, ces pipelines, la file des variantes et les remplaçants dessinés. `src/studio/readiness.ts`
`worldReadiness` porte le corps de `flightReady`, déplacé sans changement (`__bh.sys.flightReady` en est un client). Le
réalisateur des e2e lit `frameCompleteness`. **Reste** : modèles et textures des appareils vus, météo du lieu ; le témoin dans le
navigateur (un pipeline retardé, une tuile retenue ; une scène complète A/A) avant que le Studio ne s'y fie.

- `world.readiness(view)` : les raisons de données (le contenu de `flightReady`, déplacé, une seule autorité). Plus les modèles et
  textures des appareils vus, et la météo du lieu.
- `renderer.frameCompleteness()` : les noyaux et pipelines que l'image a demandés et pas eus, les remplaçants dessinés, la
  couverture publiée. Il compte tous les pipelines asynchrones, pas seulement ceux du traceur.
- Règle 3 : un témoin positif (une tuile retenue, un pipeline retardé : la sonde le voit) et un témoin négatif (A/A : rien de signalé
  sur une scène complète) avant que le Studio ne s'y fie.
- Le réalisateur des e2e passe sur ce contrat (`compiled()`, `waitData()`), ses plafonds gardés.

### RV2 — La boucle du Studio dans le jeu (raster et hybride)

- `src/studio/` reprend de `automation.ts` et `main.ts` : `film.start/frame/converge/stop`, l'horloge du film, le trafic sur cette
  horloge, l'obturateur. `__bh.film` en devient un client mince, ses signatures gardées (BH-API à jour).
- La capture se fait **dans la page** : `exportRGBA(shown)`, l'image affichée à la taille de la toile, réduite sur le GPU quand le
  ratio dépasse 1. Plus de PNG par DevTools.
- **Sans l'UI** : seule l'image de `#view` est relue. Le HUD et le HMD du cockpit (`canvas.fl-hud`) sont composés par-dessus quand
  l'option est cochée (D2). `#overlay` (réticules, étiquettes, lunette, mots de la carte du ciel) est ôté. La lunette du télescope
  et l'encart de l'EOTS : à trancher au lot, selon qu'ils sont dans la scène ou non.
- Avant chaque image : RV1 attendu, plafonné, chaque attente dite.
- Le plan « direct » et les plans du réalisateur passent par cette boucle.

**Fait le 4 déc. (ce Mac, M1 Max, e2e `studio-rv2` réussi 2/2).** `src/studio/studio.ts` (`Studio.render` : pas, image tenue jusqu'à
`worldReadiness` prêt et `frameCompleteness` complet, plafond 30 s par image, chaque attente notée ; capture `exportRGBA(shown)` sans
les mots de la carte du ciel, HUD `canvas.fl-hud` composé en vue cockpit ; encodage `VideoWriter.addImage`), `studio-bar.ts` (D7),
la taille de rendu du film imposée par `main.ts` (`studioFrame`), vue et HUD recadrés à sa forme (`body.studio`,
`FlightHud.studioPixels`), l'échelle de rendu tenue à 1. `__bh.studio` ; Rendu › Vidéo y passe pour le direct, l'orbite, le piqué, le
voyage et le réalisateur (la prise reste sur l'ancien chemin jusqu'à RV7). Mesuré (1280×720, 24 i/s, 48 images) : 48/48 images par
film, aucune incomplète ni remplaçant ; médiane 57 / 63 / 48 ms l'image (Chamonix / Toulon / Gargantua), 95ᵉ centile 101 / 854 / 73 ms ;
**la 1ʳᵉ image 18 et 14 s** sur Terre (la scène proche reconstruite après le passage à la taille du film). Planches
`docs/progress/rendu-video/rv2-*.jpg`. Écart écran ↔ 1ʳᵉ image : 0,46 (Gargantua), 13,2 / 20,8 sur Terre (éléments DOM de l'écran ôtés
du film, scène proche reconstruite entre les deux). **Ouvert** : le coût de la 1ʳᵉ image ; une forme sombre en bas à droite du film
au cockpit, absente de l'écran capturé avant (**expliquée en RV7** : l'avant de l'appareil, caché à l'écran par le panneau DOM de la carte) ; le panneau « F-35B · AVIONICS » est dessiné sur le canevas du HUD
(**tranché par Sam le 4 déc. : non** — il n'est plus dessiné dans un film, ni le panneau texte des autres appareils, `SymFrame.film`) ; le HUD du casque bascule au 1ᵉʳ pas quand la vue est changée vol gelé (l'e2e fait
1,5 s de pas gelés après le changement). Le son, le fichier au fil de l'eau : RV4.

### RV3 — Le traceur convergé par image (scènes tracées)

- Dans une image sans raster (espace, Gargantua, Terre au-delà de 100 km, le marcheur) : la scène, à l'instant du pas, convergée
  hors ligne à la taille de la toile (`startOffline`, N échantillons, intégrateur du palier). Puis la chaîne post de l'image
  vivante : vaisseau, station, Endurance, profondeur de champ, reflets. C'est le rôle que Sam donne au « hors ligne ».
- Dans une image hybride (Terre raster et ciel tracé) : n images tenues au même instant (`converge(n)`) affinent ciel, nuages et
  reflets par le mélange temporel. Pas de cible à part.
- Vérifier ce que la cible hors ligne perd face à l'image vivante dans une scène tracée : masque du cockpit, disques, temporel.
  Combler ce qui se voit.

**Fait en premier lot le 5 déc. (ce Mac, M1 Max, e2e `studio-rv3` 1/1).** L'image convergée de `__bh.film.still` (PV5) passe dans
l'horloge du film (`FilmClock.still`, `src/studio/film-clock.ts`) : `__bh.film.still` et le Studio en sont deux clients. Le Studio
(`StudioJob.converge: { spp, capS }`) l'appelle pour chaque image complète sans raster dans la vue (`renderer.rasterInView` faux) ;
une image où le raster dessine (la Terre proche, un corps proche) reste vivante. Une image non convergée dans `capS` (120 s) est prise
vivante et dite. Rendu › Vidéo a « Scènes tracées » : vivantes, convergées à 16 ou à 64 échantillons par pixel (`data-testid=video-traced`).
Le rapport compte `converged`, `convergeMs`, `liveRaster` et `convergeFailed`. Planches `docs/progress/rendu-video/rv3-*.jpg` (vivant |
convergé, entier puis recadré ×4).

| Scène (8 images, 1280×720) | Vivant : médiane par image | Convergé 16 éch. : par image | Grain vivant → convergé | Écart de blocs vivant/convergé |
|---|---|---|---|---|
| Gargantua et l'Endurance | 124 ms | 6,6 s (8/8 convergées) | 1,89 → 0,97 | 4,9 (max 54) |
| L'Endurance à 300 km au-dessus de la Terre | 60 ms (une image à 30 s) | 0,63 s (8/8) | 0,75 → 0,51 | 1,8 |
| Chamonix, cockpit (raster) | 63 ms | 84 ms (0/8 : les 8 laissées vivantes) | — | 0,13 |

- **Ce qui se gagne** : le damier du tracé entrelacé disparaît, l'anneau de photons est net, le grain est divisé par deux. L'Endurance
  et son maillage restent dans l'image convergée (la chaîne post la compose).
- **Ce qui se perd : la couleur.** L'image hors ligne vire au rouge : moins de bleu partout, ciel compris. L'écran, convergé sur le même
  noyau qualité, garde la couleur du temps réel (sonde, planche `rv3-colour-probe.jpg`). La cause n'est pas trouvée
  (PROBLEMES-A-REGLER, « Le rendu hors ligne vire au rouge »). Le défaut de « Scènes tracées » reste donc **vivantes** ; le choix de
  16 par défaut est repoussé à la correction. Le défaut touche aussi les films promo convergés (`film.still`, PV5).
- **La couleur, corrigée** (5 déc. 2026). La cause était le profil d'image, ni le tracé ni le noyau.
  - En vol, l'écran passe par le profil Caméra (`lookProfile` « auto ») ; `writeDisplay` le réservait à la cible vivante, et
    l'image hors ligne sortait en Neutre, plus saturée.
  - La radiance linéaire des deux cibles est la même (disque 0,1867 / 0,1003 / 0,0525).
  - Désormais une image hors ligne prend le profil de la vue vivante quand elle démarre. `OfflineOptions.look` l'impose.
  - Vérifié par sonde au même instant : disque 101,3 / 47,8 / 24,4 à l'écran comme hors ligne.
  - « Scènes tracées » reste à **vivantes** par défaut, pour le coût (Gargantua 6,6 s l'image contre 124 ms). Passer à 16 par défaut
    est le choix de Sam.
- **Les images hybrides tenues : mesurées sans gain, retirées** (5 déc. 2026, ce Mac, e2e `studio-rv3-hold`, non gardé). L'essai :
  `StudioJob.hold`, chaque image vivante complète redessinée n fois à son instant avant d'être gardée, servies une à une (en rafale,
  `converge(4)`, une sur quatre ne se terminait pas : 20 s d'attente par image). Films de 8 images en 1280×720 :

  | Scène | Sans image tenue | 4 images tenues | Écart de blocs |
  |---|---|---|---|
  | Golden Gate au couchant, nuageux, raster au maximum, ×1 | 63 ms, grain 1,90 | 349 ms, grain 2,09 | 0,22 (témoin sans tenue : 0,23) |
  | Chamonix, cockpit du F-35, flou de mouvement 0,5 | netteté du sol 11,23 (sans flou : 12,32) | 12,57 : le flou perdu | — |

  Au sous-échantillonnage ×1, une image vivante est déjà complète : la tenir n'affine rien, coûte 5,5× et efface le flou du pas, une
  image tenue n'ayant pas de mouvement. L'option est retirée (code, dialogue, BH-API) ; le palier « Équilibré » de RV5 perd ses
  « 2 images tenues ». Planches `docs/progress/rendu-video/rv3-hold-golden-gate.jpg` (sans | 4 tenues | témoin) et
  `rv3-hold-chamonix.jpg` (sans flou | flou | flou + 4 tenues). Trouvé en chemin : la mer du Golden Gate restée blanche après un film
  et 20 images à +20 EV (PROBLEMES, cause non trouvée) ; la pose des e2e remet la compensation d'exposition à 0 avant l'automatique.
- **Non fait dans ce lot** : le flou de mouvement
  du flot dans l'image convergée (`shutter` hors ligne à 0) ; 64 échantillons non mesurés ; le masque du cockpit en scène tracée non
  vérifié.
- **Appris** : un second `flyAt` sur un relief désormais chargé ne place pas l'appareil comme le premier, posé sur le relief grossier.
  Pour comparer deux films, poser la scène deux fois avant le premier (l'e2e `again`).

### RV4 — La sortie : un fichier écrit au fil de l'eau, avec le son

- `VideoWriter` écrit en continu : MP4 fragmenté vers un `FileSystemWritableFileStream` choisi au départ (`showSaveFilePicker`).
  La mémoire reste bornée quelle que soit la durée. Téléchargement classique pour un brouillon.
- H.264 High jusqu'en 4K (vérifié dans Chrome 158 sur ce Mac). Un débit par palier, bien au-dessus du 0,25 bit par pixel
  actuel. Le mode `quantizer` de WebCodecs pour H.264 est à vérifier dans la documentation de la version.
- Le son : `FilmTape` rejoué hors temps réel, encodé en AAC par `AudioEncoder` (vérifié ici), multiplexé dans le MP4. Son
  contenu par défaut (§0) confirmé avec Sam sur un premier film.
- Option : une suite PNG dans un dossier (`showDirectoryPicker`), pour un montage ailleurs.

**Fait le 4 déc. (le son).** Les films du Studio ont le son du jeu, en AAC-LC 48 kHz stéréo 192 kb/s, seconde piste du MP4 :
- **Ce qu'on entend** : le contenu par défaut du §0 tel que les films promo l'ont (PV3) — moteurs, vent, cellule, les autres appareils,
  les événements du jeu (bang, transsonique, explosion) ; sans bips, voix, radio, alarmes, musique ni clics. Case « Le son du jeu »
  dans Rendu › Vidéo, cochée par défaut. **À confirmer avec Sam sur ce premier film** (la radio et la musique en option ne sont pas faites).
- **Comment** : un enregistrement garde, à chaque passe de la boucle, les appels au moteur sonore dans l'image qu'il garde ensuite
  (`FilmTape.openAt`, `Recording.sound`, stocké à part dans IndexedDB) ; le film de [début, fin] les rejoue à leurs instants
  (`recordingCalls` : l'état des moteurs avant la coupe posé à 0). Un film « à partir de maintenant » prend la bande de l'horloge du
  film. Le son est rendu après les images sur un moteur hors ligne (`renderCalls`), encodé par `AudioEncoder`, écrit par `Mp4Writer`
  (trak `mp4a`/`esds`, fragments d'~1 s entrelacés avec l'image).
- **Deux défauts trouvés et corrigés par la mesure** (e2e `studio-rv4`, ce Mac) : (1) un fondu d'entrée de 0,6 s (−53 → −27 dBFS),
  le moteur hors ligne partant du silence — corrigé par 1 s de pré-écoute coupée (première fenêtre à −1,1 dB de la suite) ;
  (2) le son en retard de 44 ms, l'amorce de l'encodeur AAC (2 112 échantillons) — corrigé par une liste d'édition (`elst`) ; le
  témoin (`__bh.studio.syncProbe` : bips à 1,000 et 2,050 s, images blanches à 1 et 2 s) lit 0,0 ms et +50,0 ms au décodage ffmpeg.
- **Non vérifié** : la lecture de l'`elst` par le lecteur de Chrome et par QuickTime (ffmpeg seul) ; un film long (mémoire) ; le son
  d'un enregistrement relu après un rechargement ; le WebM (sans son : son écrivain n'a qu'une piste). Le moteur hors ligne rejoue
  l'état des appels, pas les aléas du moteur vivant (bruit, phases) : même mélange, pas le même échantillon.
- **Reste de RV4** : l'écriture au fil de l'eau (`showSaveFilePicker`), les débits par palier (RV5), la suite PNG.

**Fait le 5 déc. (le reste de RV4 : le fichier, les débits, les PNG).** Rendu › Vidéo a trois réglages de plus : « Débit », « Enregistrer
dans », « Aussi les images en PNG ».
- **Le fichier écrit au fil de l'eau, la mémoire bornée** (`src/video-file.ts`) : l'image encodée part à chaque image dans une bobine,
  un fichier du système de fichiers du navigateur (OPFS, `studio/spool-*.bin`) ; l'encodeur attend quand la bobine a plus de 64 Mo en
  écriture. Le son n'existant qu'après les images (il est rendu à la fin), le MP4 fragmenté se monte au bout : ftyp + moov, puis les
  fragments image et son triés par instant, l'image relue de la bobine, vers un puits — le fichier choisi au départ
  (`showSaveFilePicker`, demandé dans le clic de « Rendre »), sinon un fichier du navigateur (les deux derniers gardés, puis
  téléchargé comme avant), sinon la mémoire pour un brouillon. Mêmes octets par tous les chemins (test unitaire `video-file`). Le WebM
  (sans son) reste monté en mémoire.
- **Les débits** : « standard » 0,25 bit par pixel (l'ancien, le brouillon), « élevé » 0,5 (défaut d'un film fini), « très élevé » 1,
  « qualité constante » — le mode `quantizer` de WebCodecs (QP par image, `encode(frame, { avc: { quantizer } })`), pris s'il est
  accepté par `isConfigSupported`, sinon 1 bit par pixel. Bornés entre 4 et 200 Mb/s. Le palier de chaque profil reste à RV5.
- **Le calibrage du quantificateur** (e2e `studio-rv4b`, ce Mac, 1280×720 depuis le cockpit du F-35 à 900 m au-dessus de Chamonix
  sous pilote automatique, 72 images ; PSNR en luminance des images 0 / 36 / 71 contre leurs propres PNG mis en 4:2:0 BT.709) :

  | Débit | Mb/s | PSNR Y (dB) | PSNR RVB (dB) |
  |---|---|---|---|
  | QP 18 | 10,1 | 44,6 / 43,7 / 43,7 | 36,2 |
  | **QP 14** (2 passages) | **20,4–21,0** | **47,5–47,8 / 46,4 / 46,5–47,0** | 36,6–37,0 |
  | QP 10 | 36,1 | 51,0 / 49,4 / 49,6 | 37,1–37,3 |
  | 0,25 bit/pixel (4 passages) | 5,7–6,0 | 38,5–40,9 / 42,8–43,8 / 41,2–42,6 | 33,8–35,9 |
  | 0,5 bit/pixel (4 passages) | 10,9–11,4 | 41,6–43,0 / 43,7–46,7 / 41,9–44,5 | 35,3–36,7 |

  À bits égaux (QP 18 contre 0,5 bit/pixel), le quantificateur garde la première image (44,6 contre 41,6–43,0 dB) : le débit fixe
  affame l'image clé du début. **« Qualité constante » est réglée sur QP 14** : +3 dB sur QP 18 pour deux fois les bits ; QP 10
  en coûte encore 1,8 fois plus pour 3 dB au-delà de ce qui se voit. Le PSNR en RVB plafonne vers 37 dB quel que soit le débit :
  la couleur en 4:2:0 des traits fins du HUD, pas l'encodeur (d'où la mesure en luminance). Un premier calibrage, fait par erreur
  sur un ciel étoilé (l'e2e ne posait pas l'appareil : leçon E2E-VOLS §7), donnait QP 10 à 10 Mb/s ; il est remplacé.
- **La suite PNG** : chaque image donnée à l'encodeur aussi écrite en `frame-00000.png` dans un dossier choisi (`showDirectoryPicker`).
- **Vérifié** : e2e `studio-rv4b` passé à QP 14 (planche `docs/progress/rendu-video/rv4b-rates.jpg` ; trois films de 72 images,
  l'appareil, le lieu et les tenues affirmés avant et après chaque film, médiane 123 ms l'image ; le film B a une image incomplète —
  la forêt de la scène proche, refaite après la remise de l'état, au-delà des 30 s que l'e2e accorde : hors RV4, à voir avec RV8 ; son entrelacé, aucune erreur de décodage, 72 PNG chacun, témoin de
  synchronisation 0 et +50 ms par le chemin disque, aucune bobine laissée) ; tests unitaires `video-file`, `studio-sound`.
  **Non vérifié** : les vrais sélecteurs de fichier et de dossier (un e2e ne peut pas les ouvrir : il passe par des dossiers OPFS) ;
  un film long (la mémoire bornée attendue, pas mesurée) ; le coût d'une image PNG à part ; la lecture du fichier par QuickTime.

### RV5 — Les paliers et les réglages

| Palier | Contenu | Temps par image sur ce Mac (estimé) |
|---|---|---|
| Brouillon | 640×360, ratio 1, données non attendues, traceur temps réel | ~0,1 s |
| Rapide | 1080p, ratio 1, chaque pixel, échelle 1, mélange temporel, données et noyaux attendus, traceur temps réel au sous-échantillonnage 1 | ~0,3–0,5 s |
| Équilibré | 1080p, ratio 2, traceur 16 échantillons dans les scènes tracées (les images tenues retirées : sans gain, mesuré le 5 déc., RV3) | ~1–2 s |
| Maximal | 1080p ou 4K ; sous-images accumulées (4–8), eau et nuages à pleine cadence, ratio 2, traceur 64 échantillons à l'intégrateur de référence (D3) | ~5–20 s ; des minutes dans les scènes tracées en 4K |
| Personnalisé | chaque réglage ci-dessous | — |

Les réglages : résolution, cadence (24/25/30/50/60), ratio, images tenues, sous-images, obturateur, échantillons et intégrateur
du traceur, eau et nuages pleins, portée du détail (`detailReach`), profondeur de champ, reflets d'objectif, look, HUD, son.
Ce sont des réglages du Studio : ils ne passent pas dans le jeu et sont rendus après le film. Le piège `KEEP_ON_PRESET` est
connu (VIDEOS-PROMO §8.2). Les temps sont des estimations tirées des finals promo (720p ratio 2 : 0,35–0,5 s l'image) ; RV0 et
RV11 les mesurent.

**Fait (5 déc. 2026, premier lot ; e2e `studio-rv5`, ce Mac).**

- **Les paliers** (`src/studio/tiers.ts` `TIERS`) : Rendu › Vidéo « Qualité du film » (`data-testid=video-tier`).
  - Un palier pose d'un coup les champs de la qualité : ratio, sous-échantillonnage, attente, scènes tracées et leur intégrateur,
    obturateur, débit, portée du détail.
  - Un champ retouché donne le palier qu'il retrouve, sinon « Personnalisé » (`tierOf`).
  - Une ligne sous le choix dit ce que le palier fait : taille, toile dessinée, pixels, attentes, échantillons, flou.
  - Rapide est le palier par défaut. Il reprend les anciens défauts du dialogue.
- **Le cadre du film reste hors des paliers** : taille (celle de l'image), cadence (25 et 50 ajoutés), HUD (« En vue cockpit », « Dans
  toutes les vues », « Aucun »), look, profondeur de champ, reflets.
- **Les réglages du Studio** : le film les tient sur les réglages du jeu pendant le rendu, puis les rend (`Studio.hold`/`release`). Ce sont
  sa vue (portée, profondeur de champ, reflets, look), la porte du flou et le sous-échantillonnage.
  - Pendant le film, les préférences écrites sont celles du joueur (`Studio.played`, `main.ts` `writePrefs`, même au `pagehide`).
  - L'autosauvegarde attend la fin du film.
  - Un enregistrement filmé n'écrase pas ces réglages (`rec-session.ts` `studioHeld`).
  - Ils passent par les réglages du jeu, que la vue d'un spectateur recopie à chaque image. Avant ce lot, le sous-échantillonnage était
    posé sur la seule copie de la vue.
- **Le flou de mouvement des films** : l'obturateur du film n'agissait pas. La passe `motionBlur` ne tourne que si le réglage du jeu
  `motionBlur` est au-dessus de 0, ce qui n'est pas le cas par défaut. Les films sortaient donc nets quel que soit l'obturateur choisi.
  Le Studio ouvre maintenant cette porte quand l'obturateur dépasse 0 ; la longueur du flou reste celle du film (`shutterShare`).
  - Témoin : le grain du bas de l'image (le sol), Rapide sans puis avec obturateur, sur trois passes : 3,49 → 2,77, 2,71 → 2,50 et
    3,41 → 2,66.
  - Planche `docs/progress/rendu-video/rv5-golden-gate-blur.jpg`.
- **La toile tenue dans le budget du raster** : `TERRAIN_RASTER_MAX_PIXELS` vaut 4,19 Mpx. Au-delà, le raster du sol se met au repos
  et le traceur dessine seul la Terre proche : mer verte, pont absent (vu à la première passe, PROBLEMES-A-REGLER).
  - Le ratio est abaissé jusqu'à ce que la toile tienne : 1,42 au plus en 1080p, une toile de 2717×1528.
  - Un film 4K est dessiné à l'échelle 0,71, remonté par le suréchantillonnage temporel (`fitRatio`, `quality.scale`).
  - Le vrai ratio 2 revient à RV6, avec un budget plus grand pendant le film et sa vérification mémoire.
- **Les images tracées convergées sont rendues à la taille du film** et non plus à celle de la toile : leurs échantillons font leur
  anticrénelage.
- **TARS** : l'outil `video` prend `quality` (quick, balanced ou maximal).

| Palier | Ce qu'il pose | Golden Gate, F-35 cockpit (raster) | Gargantua (traceur) |
|---|---|---|---|
| Brouillon | 640×360, attente des shaders seuls, sans flou, 0,25 bit/px | 46 ms | 28 ms |
| Rapide | 1080p, ratio 1, chaque pixel, données et shaders attendus, obturateur 180°, 0,5 bit/px | 98 ms (4K : 172 ms) | 63 ms (4K : 169 ms) |
| Équilibré | ratio 2 (tenu à 1,42), scènes tracées à 16 éch., portée « très loin », 1 bit/px | 170 ms | 22,0 s (convergée : 21,2 s) |
| Maximal | ratio 2 (tenu à 1,42), 64 éch. à l'intégrateur de référence, portée « très loin », QP 14 | 169 ms | 96,4 s (convergée : 95,3 s) |

Les temps sont des médianes par image sur 6 images de 1920×1080 (le Brouillon en 640×360), sur ce Mac (M1 Max), le 5 déc.
(`remote-results/studio-rv5/rv5.json`). La première image attend les données et les compilations : le 95ᵉ centile vaut 4 à 7 s
au Golden Gate. TARS en Équilibré, sur 24 images : médiane 167 ms, 95ᵉ centile 321 ms. Planches : `rv5-golden-gate.jpg` et
`rv5-gargantua.jpg` (les quatre paliers, puis un recadrage ×4 du centre).

**Limites.**
- Sur une scène raster, Maximal et Équilibré faisaient la même image avant RV6 et ses leviers (sous-images, eau et nuages à pleine
  cadence, vrai ratio 2) : fait le 5 déc., ci-dessous.
- La résolution du film reste celle du rendu d'image, en haut du dialogue.
- Les temps n'ont été mesurés que sur ce Mac.
- La qualité gagnée par palier se voit sur les planches ; aucune sonde ne la chiffre.
- Observation non vérifiée : Gargantua en Équilibré a pris 27,5 s par image convergée avec une toile de 3840×2160, contre 21,2 s avec une
  toile de 2717×1528. Les images vivantes dessinées à la taille de la toile pendant la convergence pourraient lui prendre du GPU.

### RV6 — Les leviers du palier Maximal (D3)

- **Sous-images accumulées** : K pas de 1/(K·fps) par image, chacun rendu sans mélange temporel, avec un décalage de sous-pixel,
  sommés dans une cible `rgba32float`. L'obturateur choisit combien de sous-pas sont exposés. Une passe nouvelle (`studio
  accumulate`), inscrite dans GRAPHICS-PIPELINE. Le flou de mouvement en post est coupé dans ce palier.
- **Eau et nuages à pleine cadence** : la variante sans damier de l'eau (`WATER_HALF` à 0, eau et sa finition) et les nuages
  rafraîchis à chaque image (`csmEvery`, `clvEvery` à 1). Un profil de noyaux du Studio seulement, compilé au départ du rendu et
  attendu. Ce n'est pas l'ancien chemin réintroduit dans le jeu : le jeu garde le demi-rythme (J5-R2).
- **Ratio 2** : la toile au double, réduite sur le GPU par un filtre propre. En 4K, une toile de 7680×4320 : la mémoire se vérifie
  avant le départ (`maxRender`), avec un repli dit à l'écran.
- **Traceur à 64 échantillons**, intégrateur de référence, dans les scènes tracées (RV3).

**Fait le 5 déc. (ce Mac, M1 Max ; e2e `studio-rv6` réussi trois fois, 1/1 chacune).** Ce qui a changé par rapport au dessin
ci-dessus est dit en gras.
- **Sous-images** (`src/studio/accumulate.ts`, `tiers.ts subSteps`, `studio.ts`) : Maximal en prend 8, réglables 1 à 16 dans
  Rendu › Vidéo (« Sous-images »). Le temps fermé de l'obturateur passe avec le premier pas ; les K sous-images couvrent son
  ouverture et la dernière tombe à l'instant de l'image. **Chaque sous-image est rendue entière, son temporel gardé** : un rendu
  sans mélange temporel aurait perdu l'anticrénelage du raster ; chaque sous-image apporte son propre décalage de sous-pixel. Elle
  s'ajoute en lumière linéaire dans un tampon `rgba32` à la taille du film, réduite par aire exacte (le ratio s'y résout aussi) ;
  la moyenne est rendue en 8 bits avec un tramage. **L'accumulation se fait sur l'image affichée** (après le rendu des tons, en
  16 bits) et non dans la lumière de la scène : une haute lumière saturée se moyenne un peu autrement. Le flou en post est coupé.
  Le son du film reste aligné : les sous-pas comptent pour une seule image (`FilmClock.frame({ sub })`, `FilmTape.stepped`). Une
  image tracée convergée (RV3) garde un seul instant : 64 échantillons × 8 sous-images seraient hors de prix.
- **Pleine cadence** : `WATER_HALF` et `WATER_WG_Y` deviennent des `override` du traceur, donnés aux seuls noyaux de l'eau d'une
  variante propre au Studio (`renderer.waterFullRate`). **Les noyaux sont compilés à la première image qui les demande et attendus
  avant le départ du film** (`StudioResult.preroll`) ; entre-temps les noyaux du jeu dessinent, comptés comme remplaçants.
  `csmEvery` et `clvEvery` passent à 1 pendant le film, puis sont rendus. Le jeu garde le demi-rythme.
- **Ratio 2** : pendant un film, `renderer.rasterMaxPixels` vaut `STUDIO_RASTER_MAX_PIXELS` (16,8 Mpx, au plus le plus grand tampon
  de l'appareil). Un film 1080p est dessiné au vrai ratio 2 (3840×2160) ; **un film 4K reste au ratio 1,42** (7680×4320 dépasserait
  le budget et la taille de texture). Vérification mémoire : une `GPUOutOfMemoryError` pendant les deux premières images ramène le
  film au budget du jeu et le dit (`quality.memoryFallback`, note du dialogue).
- **Défaut trouvé et corrigé en route** : une image pouvait être prise sur le noyau demi-cadence de la mer ouverte juste après que
  sa variante pleine cadence avait abouti. Les deux noyaux d'eau se compilent maintenant ensemble, et une image tenue sur un
  remplaçant dont la compilation a abouti est redessinée une fois. À la troisième passe : aucun remplaçant.

| Golden Gate, F-35 cockpit, film 1080p | Toile | Médiane | 95ᵉ c. | Avant la 1ʳᵉ | Mémoire de la page |
|---|---|---|---|---|---|
| Rapide | 1920×1080 | 103 ms | 6,6 s | — | 2 200 → 2 432 Mio |
| Équilibré (vrai ratio 2) | 3840×2160 | 274 ms | 11,8 s | — | 2 199 → 4 617 Mio |
| + 8 sous-images | 3840×2160 | 2 165 ms | 7,9 s | — | — |
| + pleine cadence seule | 3840×2160 | 293–300 ms | 2,5–10,3 s | 2,8–4,2 s | 2 199 → 4 617 Mio |
| Maximal | 3840×2160 | 2 190 ms | 7,6–7,9 s | 0,4 s (noyaux déjà là) | 2 209 → 4 604 Mio |

Médianes sur 6 images, une passe par réglage (deux pour la pleine cadence et le Maximal), sources
`remote-results/studio-rv6/rv6-pass{1,2}.json` et `rv6.json`. Équilibré passe de 170 ms (ratio 1,42, RV5) à 274 ms (ratio 2) : il
dessine deux fois plus de pixels. Ce qui se voit et se lit sur les images (boîtes fixes, recalculées sur les images enregistrées
après correction des boîtes) :
- **le flou vrai** : grain du coteau sous le cockpit 3,78 obturateur fermé → 2,85 à 180°, 8 sous-images dans les deux cas
  (planche `rv6-golden-gate-blur.jpg`, en bas le coteau ×2) ;
- **la mer à pleine cadence** : sur la baie, le rapport des pas horizontal/vertical passe de 1,17 à 1,01, et le pas vertical gagne
  20 %. C'est un indice de l'isotropie, pas une qualité vue : à ×2, les deux images de la baie se ressemblent (`rv6-golden-gate-sea.jpg`) ;
- **le Maximal** contre l'Équilibré : `rv6-golden-gate.jpg` (Équilibré, 8 sous-images, pleine cadence, Maximal ; en bas le pont ×2) ;
- **Gargantua** : en Maximal, 2 images convergées à 63,0 s chacune, à un seul instant (`rv6-gargantua.jpg`). Rapide + 8 sous-images :
  512 ms par image (63 ms sans).
- **Après le film**, le jeu retrouve son rythme et son budget : pleine cadence éteinte, `csmEvery` et `clvEvery` à 4, budget de
  4 194 304 px, flou de mouvement du joueur à 0. Aucune erreur GPU.

**Limites.**
- Mesuré sur ce Mac seulement.
- Les deux passes d'accumulation ne sont pas mesurées à part ; leur coût est sous le bruit d'une sous-image (2 165 / 8 ≈ 271 ms,
  contre 274 ms pour une image Équilibré).
- Le repli mémoire n'a pas été déclenché : aucun refus vu jusqu'à 4,6 Gio. Le témoin positif, avec un refus injecté, reste à faire.
- Le 4K reste au ratio 1,42.
- Le gain de qualité de la pleine cadence n'est chiffré que par une sonde d'isotropie.
- Le passage de `WATER_HALF` en `override` change le texte de tous les modules du traceur : le cache des pipelines se refait à froid
  une fois. Non mesuré.

### RV7 — La bande d'état (D1)

- Une seule bande, la prise étendue et le replay réunis. En jouant, elle enregistre tout ce qui se voit : la vue (montures,
  spectateur, regard, champ) ; l'appareil du joueur et ses pièces animées (train, gouvernes, feux) ; les autres (combat, ailiers,
  trafic réel et simulé, navires, porte-avions) ; les armes et leurs traînées ; les effets (explosions, boules de feu, débris,
  fumées, épaves) ; traînées de condensation et sillages ; heure, météo, exposition ; les événements sonores.
- Mémoire bornée (le format par différences de `take.ts`), durée maximale dite. Le rejeu est interpolé au pas du film, le son
  rejoué depuis ses événements.
- Ce qui n'est pas enregistré n'est pas rejoué. L'inventaire de RV0 dit ce qui manque, et chaque manque est fermé ou écrit.

**Premier palier fait le 4 déc. (ce Mac, M1 Max, e2e `studio-rv7` réussi 1/1) — le parcours D6 de bout en bout.** ● sur la barre du
temps commence un enregistrement, ● l'arrête et le garde ; Rendu › Vidéo › « Un enregistrement (● en jeu) » le choisit (le plus récent
d'abord, rognable début/fin), le rendu le filme par le Studio. `src/studio/recording.ts` (pur : `Recorder` — chaque image dessinée, les
réglages par différences, 10 min au plus —, `RecordingCursor`, `settingsBetween`, tests `tests/studio-recording.test.ts`),
`rec-session.ts` (la capture après `renderer.frame`, la source du Studio : à chaque image du film l'état de l'enregistrement à son
temps, poses et réglages de placement interpolés — jamais à travers un changement de monture ou de lieu —, le HUD et les écrans du
cockpit nourris des chiffres enregistrés, les tuiles autour de l'appareil enregistré, le dessin du vol en direct non appliqué),
`recording-store.ts` (IndexedDB `kerr-studio`, gardé après un rechargement ; les fonctions ôtées à l'écriture), `game/trail-replay.ts`
(les traînées rejouées, extraites du replay S3 : un seul code pour les deux). L'ancienne prise de ● (`take.ts`) ne sert plus qu'au
replay. Pendant un film, les trajectoires prédites dessinées dans la vue sont coupées (interface, D2).
Mesuré (F-35 à Chamonix sous autopilote, 6,07 s enregistrées à ~31 images/s avec l'interface, cockpit puis poursuite à 2,5 s ;
1280×720, 24 i/s) : 146 images, aucune incomplète ni remplaçant ; médiane 83 ms l'image, 95ᵉ centile 636 ms, la 1ʳᵉ 19,9 s (la scène
proche reconstruite à la taille du film, comme RV2) ; 57 s en tout. Écran pendant l'enregistrement ↔ image du film au même instant
(blocs 16×9) : cockpit 19,3 contre 30,1 à l'autre instant, poursuite 21,1 contre 32,8 — chaque vue rejouée à son moment. Planche
`docs/progress/rendu-video/rv7-enregistrement.jpg`. **Vu au passage** : la « forme sombre » du film au cockpit (ouvert en RV2) est la
scène elle-même — l'avant de l'appareil — que le panneau DOM de la carte tactique cache à l'écran.
**Corrigé le 4 déc. (Sam : « les vidéos ne prennent pas le même vol… d'énormes jitter », « la caméra doit être la même »).** Mesuré
par l'e2e `studio-rv7-jitter` (virage de 40° sous AP, la caméra du film image par image contre l'enregistrement) : la vitesse de la
caméra du film allait de 84 à 253 m/s d'une image à l'autre (13–16 % de variation), à une image enregistrée près (3,5 m) ; après :
168,2 m/s, 0,08 %, à 0,06 mm et 7·10⁻¹⁴° de l'enregistrement. Causes : (1) l'horloge de l'enregistrement était l'heure de la capture,
pas le pas de la simulation, et une image non dessinée (plafond de cadence) perdait son pas — l'enregistrement variait de 10 % ;
(2) `whL`, la place de la caméra le long du trou de ver (l'ancre de notre univers, changeante à chaque image), était comparée comme une
constante de lieu : la caméra n'était jamais interpolée, le film sautait d'image enregistrée en image enregistrée. Aussi : sous un
spectateur, le rejeu écrit les réglages dessinés (`camera.viewSettings()`) ; le dialogue choisit l'enregistrement qui vient d'être fait
(il gardait l'ancien — un vol précédent filmé). Aux instants enregistrés la caméra du film est celle du jeu ; entre eux, interpolée
sur la même trajectoire (le film à 24 i/s, le jeu à sa cadence).
**Tout ce qui est dans la vue (4 déc. soir ; Sam : « assure-toi que ça marche avec le jeu en réseau, les avions de ligne réels, les
combats », puis « TOUT ce qui est dans la vue en jeu doit être enregistré »).** L'enregistrement garde aussi les autres de la salle et
ceux à pied, les feux du trafic, le train, les commandes, la planche de bord et les écrans du cockpit, les véhicules au sol et le
pare-brise de l'A320, la pluie vue, la houle, les horloges de la météo (dérive des nuages, mouillure, pluie) ; par leurs changements
(`src/studio/changes.ts`) les pièces mobiles de l'A320, ses écrans, les données et les pages du PCD du F-35. Filmés : les autres
appariés à leur paire (`game/others-between.ts` — le trafic par son identifiant, le reste du plus proche au plus loin, pas dans l'ordre
de la liste), les écrans redessinés depuis les données enregistrées, les champs réécrits juste avant `renderer.frame`. Trois défauts
trouvés par la mesure et corrigés : (1) **la session réseau remettait la scène à l'heure de la salle** toutes les 5 s pendant un film
(Ben à 700–5 530 km sur ces images, les nuages qui sautent entre deux positions — Sam) : elle est mise de côté pendant un film, comme
un onglet caché ; (2) **la dérive des nuages** était recalculée par le film (« pas conformes au jeu », Sam) : rejouée telle
qu'enregistrée (`renderer.wxHeld`) ; (3) **le missile en vol apparié au missile sur le rail** au tir suivant (dessiné à mi-chemin,
120–324 m) : appariement du plus proche d'abord (test unitaire qui échoue sur l'ancien code). Mesuré par l'e2e `studio-rv7-world`
(ce Mac, M1 Max, 4 déc. ~19:50 UTC, 1/1 ; deux pages dans une salle, Paris nuageux, combat libre, 3 AIM-120, Ben abattu ; chaque image
du film contre l'enregistrement interpolé à son temps, relevé à l'image gardée par `__bh.studio.rec.probe`) : Ben à 1,2 cm au plus,
missiles, cibles et rampes d'approche à 1,3 cm, les 10 avions de ligne de chaque image (9–25 km) à 1,3 cm, les nuages à 1,3 cm
(dérivés de 109 m), les pages du PCD identiques 205/205. **Le temps du film** : 343 s pour 8,5 s (brouillon 640×360) — 105 images sur
205 attendent le plafond de 3 s du brouillon sans être complètes (cellules et couche lointaine non résidentes : 109 images ; scène proche
reconstruite en vol : forêt, bâtiments) ; les conditions du test y pèsent (deux pages sur un GPU, réseau des tuiles bloqué), mais le
fond est RV8 : le film connaît sa trajectoire et devrait tout précharger avant la première image. Planche
`docs/progress/rendu-video/rv7-monde.jpg` (images du film ; pas de capture en direct à ce passage).
**L'A320 et son HUD** (4 déc., 20:20 UTC) : l'e2e `studio-rv7-a320` vole l'A320 au large de Toulon comme un pilote (AP1 et A/THR lus
dans son FMGC, tenus avant et après ; le train et le levier des volets par les vraies touches G et P), l'enregistre 9,2 s pendant que
les becs sortent et que le train descend, puis le filme en HD. Mesuré sur ce Mac (M1 Max), 1/1 : becs, volets et train du film à
0,007 de l'enregistrement à chacune des 319 images relevées (témoin sans réécriture : 1) ; 220 images, médiane 61 ms, aucune
incomplète. Deux défauts trouvés en regardant la planche et corrigés : (1) **la fiche texte de la piste** (« RWY 05 · 21,6 km · WIND… »)
était dans le film, par un second appel du HUD de l'A320 qui ne disait pas qu'il dessinait pour un film : ôtée (D8) ; (2) **l'aide de
piste du HUD était celle du vol vivant**, figé où l'enregistrement finit (contour et repères absents ou ailleurs, la fiche lisait
R 6,1 km là où le jeu avait L 2,8 km) : la piste et le futur du HUD (`camera.runwayView`, `futureView`) sont faits une fois par tour
de boucle, gardés dans l'image enregistrée de ce tour, rendus au film interpolés entre les deux images comme la vue
(`RecSession.hudView`, `studio/tree-between.ts`). Mesuré : l'aide du film à 9 cm de l'enregistrement sur 220 images (témoin, l'ancien
comportement : 973 m). La mesure a appris qu'en jeu cette aide avance par marches, au pas du vol (deux images identiques, puis 9 m) ;
le film l'interpole. Planche `docs/progress/rendu-video/rv7-a320.jpg` (en jeu | film, à 1,2, 4,9 et 8,9 s).
**Pas encore rejoué** (rien de gardé) : l'état propre des écrans du Ranger au-delà des chiffres du vol, le marcheur à pied
(`renderer.character`), les changements propres de la météo en temps réel, les étiquettes du trafic (interface), les voix et la
musique. Un enregistrement relu du stockage perd le transport des traînées par l'air (une fonction) :
leurs points restent où ils ont été faits. **Non vérifié** : le rechargement (l'enregistrement listé après écriture, pas relu après un
rechargement), la découpe début/fin à l'écran, un enregistrement passé par plusieurs appareils.

### RV8 — Le trajet préchargé

- Une prise connaît son parcours. Avant la première image : `readiness` sur toute la trace (le `flightReady({ track })` de J8-A),
  les zones hors ligne quand elles couvrent le parcours, les noyaux des environnements traversés compilés d'avance (RM de
  PLAN-REGLAGES-MACHINES). Les finals promo attendaient autant ou plus leurs données que leur rendu (Terre : 1,6–1,8 s d'attente
  par image) : c'est le plus gros gain de vitesse attendu. **Estimé, non mesuré.**

**Premier lot fait et mesuré le 4 déc. (21:20 UTC, ce Mac, M1 Max, e2e `studio-rv8`, données Terre de l'e2e sur disque
`~/Documents/DEV/earth-data` : l'attente réseau n'est pas mesurée, la fabrication des cellules et des scènes l'est).** Le F-35 à 500 m
sur Paris, 220 m/s, une prise de 10,5 s (deux virages à ±30° d'inclinaison, la tête tournée dans chacun), filmée en HD (252 images).
- **Le trajet** : chaque image enregistrée garde la place de la vue (`renderer.viewGeo`) ; `studio/route.ts` (`trackOf`, `routeCells`)
  en tire le trajet et la sélection de cellules de J8-A, déplacée là entière ; `prepareRoute` (`studio/readiness.ts`) fait les cellules
  avant la première image. Chaque attente d'image est comptée par raison (`waitBy`, `summary.waitMs`).
- **Mesuré, même prise et mêmes réglages** :

  | Film de 252 images | Total | Préparation | Attente des images | Dessin | Incomplètes |
  |---|---|---|---|---|---|
  | Référence (sans préparation) | 266 s | — | 225,5 s | 28,5 s | 3 |
  | Trajet préparé | 316 s | 133,4 s (forêts 112,4 s) | 152,9 s | 27,4 s | 0 |
  | Rapide (« les shaders seulement ») | 36,5 s | — | 0 s | 30,2 s | 0 |

  La préparation retire 73 s d'attente (−32 %) et toutes les files de cellules (rues 99 s, cellules 107 s), mais coûte plus qu'elle ne
  rend : les forêts prennent 112 s à préparer pour 13–26 s d'attente évitée. **Reste la mise en résidence de la couche lointaine**
  (« n wanted cells not resident » : 98,5 s préparé, 193 s sans), qui ne dépend pas de la fabrication des cellules. **Prochaines étapes,
  non faites** : les forêts hors de la préparation (ou en parallèle des premières images) ; un budget de mise en résidence propre au
  Studio (aucune cadence à tenir pendant un film) ; refaire l'A/B. La préparation reste allumée par défaut (`__bh.studio.prepRoute`,
  levier de mesure) en attendant ; elle ne fait pas gagner de temps sur ce vol.
- **La qualité du film est celle du rendu (D6)** — Sam, 4 déc. : le jeu joué en basse qualité (raster, sous-échantillonnage ×6, rapport
  de pixels 0,8), le film demandé en haute (raster, ×1, 1,2). Rendu › Vidéo a « Sous-échantillonnage » (×1 … ×8) et « Ratio de pixels »
  (1 … 2) ; le Studio tient `realtimeSubsampling` au sien pendant le film et rend celui du joueur après ; un enregistrement ne le rejoue
  plus (`STUDIO_OWNED`). Mesuré : ×1 et 1536×864 à chacune des 207–280 lectures pendant les films, ×6 et 0,8 rendus ensuite.
- **Le film rapide** (Sam, 4 déc. : « ne pas forcément attendre toutes les données afin de faire des rendus rapides, attendre seulement les
  shaders ») : Rendu › Vidéo « Attendre : toutes les données | les shaders seulement (rapide) » (`wait: "shaders"`) ; chaque image
  n'attend que les compilations, pas de trajet préparé. Mesuré : 7,3× plus vite que la référence, aucune image n'a attendu une donnée ;
  les images ont les données telles qu'elles sont (bâtiments plus grossiers par endroits). Planche
  `docs/progress/rendu-video/rv8-base-vs-fast.jpg` (complet | rapide, à 1, 3,5, 6,5 et 9,5 s) ; `rv8-base.jpg`, `rv8-prep.jpg`.
- **Le regard dans les virages** (Sam, 4 déc.) : enregistré et rejoué, à < 10⁻¹³° de l'enregistrement sur les 252 images (témoin : 28°).
- **Appris** : pendant un enregistrement, chaque appel CDP du test mettait 2 à 39 s à passer ; tout le scénario de la prise est joué
  dans la page, sur son horloge (E2E-VOLS §7). Une tache verte (une image magenta) vue dans un film de référence : le défaut connu
  `BAT-EMISSIF` (PROBLEMES-A-REGLER).

**Deuxième lot, mesuré le 4 déc. (22:45 UTC, ce Mac, M1 Max, e2e `studio-rv8`, mêmes réglages ; données Terre sur disque).**
- **La préparation : toute la couche lointaine (20 km), sans les forêts** (`prepareRoute`). Paris, à état de cache égal : 144,2 s
  (préparation 5,4 s, attente 110,5 s) contre 205,8 s sans (attente 165,3 s) ; l'attente de la couche lointaine 46,9 s contre 101,7 s.
  Un seul passage par côté : à confirmer au gros e2e (RV11).
- **Luxembourg-ville à basse altitude** (Sam, 4 déc.) : F-35 à 300 m, 150 m/s, même prise (`RV8_PLACE=lux`). Le premier passage
  annonçait ≈ 66 min (chaque image tenue au plafond de 30 s). Deux causes :
  1. **La scène proche refaite à chaque image.** Les rues la reconstruisaient au plus toutes les 20 s *du temps réel*
     (`STREET_REBUILD_MS`), alors qu'une image de film en dure 20 à 30 : chaque image déclenchait une scène complète (forêt et paquet,
     ≈ 20 s). Le délai suit maintenant l'horloge du film pendant une capture (`EarthScenery.setRhythm`, réglé par le renderer
     avec `frameNow`) : 20 s du film, comme le joueur les vit. **Témoin mesuré** (`RV8_RHYTHM=wall`, l'ancien chemin par le levier
     de mesure `earthScenery.filmRhythm`) : 406,9 s, 20 révisions de rues, 315,5 s d'images en « near scene refreshing »,
     4 incomplètes ; corrigé : 155,4 s et 133,5 s (deux passages), 1 à 2 révisions, 0–1 incomplète.
  2. **Le test ne volait pas sur le vrai Luxembourg.** Le serveur local sert `assets/lux` (38 cellules d'échantillon) : le reste de
     la ville était fait de remplaçants Overture, jamais gardés dans le cache préparé (`luxStandInCell`), donc refaits par chaque
     pool — 1421 des 2001 cellules lointaines préparées deux fois. Le test exige désormais le paquet national (`LUX_DATA_DIR`) et
     vérifie `nationalAt === "lux"`. En production, le paquet national est servi ; les cellules du pays absentes du paquet restent
     des remplaçants refaits à chaque session (PROBLEMES-A-REGLER, non mesuré en production).
- **Mesuré sur Luxembourg (paquet national)** : référence 155,4 / 133,5 s ; trajet préparé 101,0 s (passage de chauffe) et 159,6 s
  (préparation 8,9 / 21,5 s) — **la préparation ne se distingue pas du bruit entre passages** ; rapide 34,0 s. Ce qui reste attendu :
  les tuiles de relief et les orthophotos (80,5 s cumulées sur le 2ᵉ passage de référence), puis la scène proche (forêt 20 s,
  refontes 18–25 s, paquet 14 s). **Prochaine étape, non faite** : préparer aussi les tuiles et les orthophotos du trajet ; la
  première scène complète faite avant la première image. Planches `docs/progress/rendu-video/rv8-lux-base.jpg`, `rv8-lux-prep.jpg`,
  `rv8-lux-fast.jpg`.

**Troisième lot, mesuré le 4 déc. (23:25 UTC, ce Mac, e2e `studio-rv8` `RV8_PLACE=lux` sans préparation).** Ce que les tuiles
attendent, relevé chaque seconde (`tiles` du rapport) : aucune en file ni en vol ; à l'image 0, 8 tuiles z 14 en « refine » (les
hauteurs nationales, ≈ 25 s) ; ensuite des tuiles reçues en attente de publication (« page »), tenues au budget du jeu (1,5 ms de
publication et 2 ms de départs par image, quand une image de film en coûte plus de 100).
- **Les tuiles sans budget d'image pendant un film** (`earthTiles.film`, posé par le renderer ; levier de mesure
  `earthTiles.filmUnbounded`). **Mesuré**, passages alternés budget du jeu / levé / du jeu / levé (la machine chauffant d'un passage à
  l'autre) : attente des tuiles 97,3 et 111,9 s → 56,4 et 49,5 s ; film 155,8 et 172,7 s → 129,6 et 119,2 s
  (−24 % en moyenne) ; relevés « page » ≈ 1 350 → ≈ 58.
- **Le cache disque de l'e2e ne gardait pas le Luxembourg** (`*geoportail.lu*` absent de ses motifs : le LiDAR de l'ACT et ses
  orthophotos rechargés d'Internet à chaque passage). Corrigé : les écarts de 65 à 155 s entre passages identiques venaient en partie
  de là. Les mesures de Luxembourg d'avant (2ᵉ lot) comprennent donc le réseau.
- **La chaleur** : sur cinq passages enchaînés, le dessin des 252 images passe de 20,4 s (premier) à 31–40 s : un A/B de films se fait
  en passages alternés, jamais un côté après l'autre.
- **Reste, prochaine étape** : l'affinage national de l'image 0 (22–27 s à chaque passage, données sur disque : ce n'est pas le
  réseau) ; les refontes de la scène proche (forêt 26–30 s, refontes 27–31 s par film).

**Quatrième lot, mesuré le 5 déc. (01:40 UTC, ce Mac, e2e `studio-rv8` `RV8_PLACE=lux` trajet préparé, passages alternés).**
- **L'affinage national de l'image 0 était une file affamée**, pas des hauteurs lentes : chaque tuile y passe 1 à 3 s, mais les places
  (`MAX_NATIONAL` 14) allaient toujours aux tuiles les plus fines autour de la caméra ; une tuile z 11 affichée a attendu 179 s. La file
  sert maintenant d'abord les tuiles affichées (dans leur place ou ancres), et une attente compte : une passe de priorité gagnée par
  `NATIONAL_TIMEOUT_MS` d'attente. Relevé : l'attente la plus longue dans la file, 179 s → 24–67 s sur les passages suivants. Chaque
  affinage dit son étape dans `pendingWhy` (« refine z/x/y (queue | heights | streets | water | imagery, t s) »).
- **La scène proche centrée le long du trajet** (`route.ts` `sceneFoci` : le trajet coupé en tronçons dont chaque place est à moins de
  0,6 rayon de scène du centre ; le Studio pose `earthScenery.focus` sur le tronçon de chaque image ; levier de mesure
  `__bh.studio.focusRoute`, témoin `RV8_FOCUS=0`). Sous ce centre : pas de scène rapide (le jeu en laissait trois à l'image 0, ≈ 20 s) ;
  la scène attend que les cellules autour de son premier centre soient faites (`prepareRoute` `near` : bâtiments puis rues dans 3,7 km
  du centre et du début du trajet, 196 cellules, 2–6 s), puis le reste du trajet se prépare pendant qu'elle se fait.
- **Une révision des rues par cellule, une fois** : deux cellules de rues posées sur des remplaçants Overture du Luxembourg ne sont
  jamais gardées (`luxStandIn`) ; chaque scène les lisait absentes, le pool les rendait, et la scène se refaisait toutes les 20 s
  (relevé `streetMissingDrawn` : 2 à chaque scène, sr5 → sr6 → sr7 à l'image 0). Une cellule rendue et encore absente ne redemande plus.
  Vaut aussi en jeu, près des cellules hors du paquet national.
- **Mesuré**, passages alternés sans centre / avec, machine chaude : films 142,8 / 140,4 s → 126,4 / 115,2 s (−15 % en moyenne),
  attente 96,6 / 87,0 s → 73,5 / 51,3 s, image 0 sensiblement égale (23,6–27,7 s contre 25,2 s). Une série antérieure (avant les deux
  derniers correctifs) : 137,7 / 163,9 s → 125,1 / 105,4 s. Les deux séries intermédiaires (rues préparées avant les bâtiments, puis
  un disque de 3,2 km qui laissait les coins du carré des rues) ne distinguaient pas les deux côtés : chacune refaisait la scène.
  Planches `rv8-lux-prep.jpg` (avec) et `rv8-lux-prep-nofocus.jpg` (sans) : mêmes images.
- **Appris** : une rue préparée avant ses cellules de bâtiments sort incomplète (`CellStreetFlag.Built` absent) et se refait ; un relevé
  par seconde manque les états brefs (les cellules manquantes, vidées dans la même image) : relever la valeur à l'événement.
- **Reste** : la première scène complète (≈ 25–30 s à l'image 0 : forêt et paquet) ; une révision encore par film pour les cellules
  jamais gardées (le remède : que le pool dise qu'il ne garde pas une cellule) ; Paris à remesurer ; décider si la préparation reste
  allumée par défaut.

**Cinquième lot, mesuré le 5 déc. (14:30–15:00 UTC, ce Mac, e2e `studio-rv8` sur Paris, trajet préparé).** Paris remesuré : 90,3 s
pour les 252 images (144,2 s le 4 déc. ; les lots 3 et 4 y sont pour beaucoup), dont 60,6 s d'attente. L'image 0 tenait 30 s, au
plafond, et sortait incomplète. Deux attentes sans gain, lues sur les relevés du test :
- **Une cellule lointaine évincée alors qu'elle était encore voulue restait « manquante »** (`building-far.ts` `put`). Le budget de la
  couche (72 Mio) fait de la place aux cellules proches en laissant partir les plus lointaines. Si la cellule partie était encore dans
  l'ensemble voulu, la `readiness` l'attendait jusqu'au recensement suivant (toutes les 2 s), qui la redemandait pour la refuser aussitôt :
  2 à 6 s à six images du film, 20,2 s en tout. Elle est maintenant tenue pour refusée pour le budget, comme une cellule qui ne tient
  pas, et redemandée quand l'œil a bougé de `REFUSED_MOVE_M`. **Mesuré** : 323 évictions de cellules voulues dans le film
  (`evictedWanted`), plus aucune attente de la couche lointaine ; film 90,3 → 70,1 s. Vaut aussi en jeu : ces cellules ne sont plus
  redemandées toutes les 2 s.
- **La scène proche refaite pour le niveau d'une piste lointaine** (`scenery.ts` `levelGradesScene`, `sites.ts`
  `runwayLevelMovesSince`). Les niveaux des pistes du monde se remesurent 5 s, 20 s puis toutes les 10 s après leur arrivée, à mesure
  que le relief s'affine, et la clé de la scène portait la révision globale de ces niveaux. Pendant les 20 s de la première scène,
  un niveau bougeait à Chavenay (LFPX, 23 km, 121,5 → 122,4 m) et la scène était refaite (18 s de plus). La clé porte maintenant une
  génération propre à la scène, qui n'avance que pour un niveau qui touche son sol : dans sa boîte, plus la longueur de la piste et la
  portée du niveau au-delà de ses bouts (`levelPast + levelEase`, 900 m ; l'entonnoir d'approche ne lit pas le niveau). **Mesuré** :
  30 changements écartés, aucune scène refaite ; image 0 de 30,1 s (incomplète) à 15,7 s (complète) ; film 70,1 → 50,6 s.
  Une première version prenait la portée de l'entonnoir (19,6 km) et refaisait encore la scène pour Chavenay (relevé `levelsLast`).
  Vaut aussi en jeu.

| Paris, F-35 à 500 m, 252 images HD | Total | Préparation | Attente | Dessin | Image 0 | Incomplètes |
|---|---|---|---|---|---|---|
| Début de la session | 90,3 s | 6,7 s | 60,6 s | 20,3 s | 30,1 s (plafond) | 1 |
| + cellule évincée tenue pour refusée | 70,1 s | 3,9 s | 43,1 s | 20,4 s | 30,1 s (plafond) | 1 |
| + niveaux des pistes par scène | **50,6 s** | 4,4 s | 23,0 s | 20,3 s | 15,7 s | 0 |
| Témoin sans préparation (`RV8_PREP=0`), deux passages | 53,8 / 55,6 s | — | 29,9 / 32,1 s | 20,6 / 20,4 s | 23,0 / 24,4 s | 0 |

Passages successifs, le temps de dessin constant (20,3–20,6 s) : la chaleur n'y est pas. Les deux correctifs se lisent aussi sur
leurs compteurs. Sources : `remote-results/studio-rv8-prep/report.json` et les rapports copiés de chaque passage.
- **La préparation par défaut : pas tranchée.** Au frais, préparé 50,6 s contre 53,8 et 55,6 s sans : l'image 0 gagne 7 à 9 s, le film
  3 à 5 s. Au chaud (pression thermique « Heavy » après une heure de courses), la préparation a pris 16,4 s au lieu de 4,4 s et le film
  84,9 s. Ce Mac, chaud, ne départage pas ; elle reste allumée. À refaire en passages alternés sur une machine au repos.
- **Luxembourg-ville** (paquet national, même e2e, pression « Heavy ») : 109,9 s (115,2–126,4 s au lot 4, au frais), préparation 32,0 s,
  **image 0 en 1,5 s** (la scène faite pendant la préparation), aucune scène refaite (une piste du Findel, à 1,9 km, la touche : sa
  génération est restée la même pendant le film). Il reste 40,9 s d'attente des tuiles sur 43,9 s : l'affinage national des hauteurs
  (« refine … heights », 1 à 3 s par tuile) à mesure que les fenêtres avancent avec la caméra.
- **Reste** : préparer les tuiles du trajet avant la première image (au Luxembourg, 41 s d'attente) ; la première scène de Paris
  (≈ 15 s, dont la forêt ≈ 10 s) ; décider de la préparation par défaut.

### RV9 — Le Studio côté joueur, TARS, les docs

- Le panneau : source, palier et détails, durée et cadence, HUD, son, brouillon, puis le rendu. Pendant le rendu : image n/N,
  temps restant, ce qui est attendu (« tuiles 12 », « noyau du ciel »), une vignette, pause et arrêt, l'avertissement si l'onglet
  est caché (la boucle s'y arrête). À la fin : le fichier, sa durée, son temps de rendu.
- TARS garde les mêmes actions (`video.start` avec le palier, `state`, `stop`), les mêmes validations. FR et EN.
- Docs : BH-API (`__bh.film`, nouveaux membres), GRAPHICS-PIPELINE (passe d'accumulation, profil de noyaux du Studio, parcours),
  MENUS (le panneau), VIDEOS-PROMO (l'outil sur la nouvelle boucle), E2E-CATALOGUE.

### RV10 — L'outil promo sur la boucle du Studio

- `recordPromo` appelle le Studio : attentes, capture et encodage dans la page. `cuts.json` garde son contenu, plus la machine et
  le commit (absents aujourd'hui). L'HDR10 de l'outil promo reste tel quel (D5).

### RV11 — Le gros e2e de validation, puis le retrait

- **Sam, 4 déc. 2026 : les prochains tests passent aussi au-dessus de Luxembourg-ville à basse altitude, pour voir les POI**, en plus
  des tests prévus ci-dessous.

- Sur ce Mac, aux trois paliers : vol bas Chamonix (raster), Toulon au ras de la mer, Paris de nuit (cellules, lampadaires),
  F-35 en cockpit (HUD gardé, puis ôté), un combat rejoué depuis sa bande, une orbite hybride, Gargantua convergé. Pour chaque
  film : images comparées à l'écran (sonde `export-parity`), temps par image (médiane, p95), attentes, mémoire, fichier lisible
  avec son.
- Le retrait (règle 2), daté dans ce plan : la vidéo par rendu hors ligne pour les scènes raster et les options sans utilisateur.
  Le rendu hors ligne reste pour les images fixes et les scènes tracées.

### RV12 — Sans appareil : la caméra libre filmée (Sam, 5 déc. 2026)

> « Assure-toi que ça fonctionne aussi quand il n'y a pas l'avion : fais une vidéo cinématique du pont de SF au coucher de
> soleil, et du terminateur de la Lune. »

- Le parcours D6 sans appareil (`settings.ship` éteint) : la caméra libre déplacée pendant ●, puis Rendu › Vidéo › l'enregistrement.
  Ce qui doit tenir : l'enregistrement garde la pose de la caméra libre et le film la rejoue ; la scène proche, les tuiles et les ponts
  suivent la vue, pas un appareil absent ; un autre corps (la Lune) filmé de même ; le son sans moteur.
- Les deux films de Sam, en Full HD à qualité constante : le Golden Gate au coucher du soleil (le balayage du Pacifique vers sa rive
  sud, le regard tenu entre ses tours) et le terminateur de la Lune (à 22° S, le Soleil à 2,5°, un vol plané de 30 km à 10 → 7 km).
- e2e `studio-free-camera` : aucun appareil à chaque contrôle, les films entiers, avec son, décodables, en mouvement, éclairés ; la vue
  vivante et le film côte à côte.
- Sam, en cours de route : « ajoute les nuages au coucher de soleil, on aura sûrement les rayons crépusculaires », « mets la météo
  "nuageux" » (`weather: "cloudy"`), et « pour la Lune, utilise le cadrage de la scène du terminateur de la Lune » : la scène « Moon: the
  terminator from orbit » appliquée, sa caméra relue (lieu, regard, roulis, champ sur la figure de la Lune), puis le vol plané de 150 km
  le long de son cap, de 300 à 240 km (`FREE_ONLY=moon` pour ce film seul).

**Fait le 5 déc. 2026 (ce Mac, M1 Max, e2e `studio-free-camera`)** — planches `docs/progress/rendu-video/free-golden-gate.jpg`,
`free-moon-terminator.jpg` :

| Film | Enregistrement | Film (1920×1080, 24 im/s, QP 14) | Temps par image | Attentes |
|---|---|---|---|---|
| Golden Gate, coucher du soleil, « nuageux » | 17,0 s, 504 images gardées | 407 images, 38,2 Mb/s, 95 s (119 s de bout en bout) | médiane 157 ms, p95 311 ms, max 11,2 s | 147 images tenues : tuiles et orthophotos (69 fois, 10,2 s), scène proche refaite (21 s) |
| Terminateur de la Lune, cadrage de la scène | 16,3 s, 671 images gardées | 390 images, 14,0 Mb/s, 28 s (33 s de bout en bout) | médiane 61 ms, p95 73 ms | aucune |

- **Sans appareil, le parcours D6 tient** : aucun appareil à chaque contrôle (avant, après ●, après le film), la caméra libre rejouée
  (le début et la fin des films diffèrent : 13,3 dB et 17,0 dB de PSNR), les fichiers entiers et décodés sans erreur, avec leur piste AAC.
- **Corrigé dans ce lot** : sur la Lune, chaque image d'un film attendait 30 s (le plafond) « 1 tiles failed, drawn from their
  parent's » — une tuile de la Terre en échec au Golden Gate, gardée pour le retour de la caméra et comptée encore. `earthTiles.standIns`
  ne compte plus que les remplaçantes d'un niveau qu'une fenêtre veut (`earth-tiles.ts`) : le même film de la Lune est passé d'environ
  30 s par image (image 4 sur 399 après 133 s) à 30 s pour les 374 images.
- **Ce qui reste, non réglé ici** : la piste son est muette (−200 dB : sans appareil, rien ne joue ; le vent ou l'ambiance d'une caméra
  libre ne sont pas enregistrés) ; les rayons crépusculaires ne se voient pas sous ce ciel (les nuages éclairés par en dessous, oui) ;
  le film est plus sombre que la vue vivante de ce Mac (luminance 39 contre 57 sur la Lune, 113 contre 120 au Golden Gate) et n'a pas
  le Soleil ni sa lueur au couchant — le chemin SDR du film, `PROBLEMES-A-REGLER` « Coucher de soleil en SDR » ; le bâtiment qui brille
  en vert près du pont est le défaut connu « Bâtiments émissifs ».

**Suite, le même jour : le couchant face au Soleil, le Soleil et les rayons** (Sam : « un vrai coucher de soleil, vers le Soleil, du
pont de SF », raster au maximum, nuageux puis beau temps ; « pour la Terre, uniquement le raster ; pour les nuages, le
sous-échantillonnage à ×1 »). Réglage : `earthPipeline` raster, `earthRasterScale` 1, ombrage `every`, `realtimeSubsampling` 1,
`quality` ultra, `detailReach` veryFar, décor high et ses ombres, nuages volumétriques, réfraction.

- **Le film** (`FREE_ONLY=sunset`, `FREE_SKIES`) : la caméra sur la ligne du Soleil, qui passe par le milieu du pont. Elle s'approche de
  3,7 à 2,6 km et descend de 75 à 45 m. Le temps est accéléré ×40 pendant ●, le Soleil passe de ≈ 3° à l'horizon le 10 juil. 2026
  vers 03:15 UTC. Planches `docs/progress/rendu-video/free-golden-gate-sun-cloudy.jpg` et `free-golden-gate-sun-fair.jpg`.
  Sous « nuageux » : 400 images, 175 ms par image (médiane), p95 296 ms, 81 images tenues, aucune incomplète. Par beau temps :
  393 images, 172 ms (médiane), p95 308 ms, aucune incomplète. Les deux films sont entiers et décodés, e2e 1/1 pour chacun.
  La vue vivante tient ≈ 9 images/s à ce réglage.
- **e2e `sunset-sun-rays`** (le diagnostic). La caméra est tournée vers le Soleil à 3° et à 0,55°, sous trois ciels : nuageux, nuageux
  sans l'ombre des nuages dans l'air (`TUNE_GSKIP` 8192), beau temps. Chaque capture attend la fin des compilations
  (`frameCompleteness`). Planches `sunset-sun-3deg.jpg` et `sunset-sun-05deg.jpg`.
  - **Le Soleil est là** : 11 744 au pixel prévu dans l'image linéaire, par beau temps à 3°. Le film SDR le montre en disque blanc.
  - **Le SDR perd la lueur** : AgX punchy contre le `hdrMap` de la vue HDR (`PROBLEMES-A-REGLER`, « Coucher de soleil en SDR »).
  - **Les rayons crépusculaires agissent sans se voir** : 19,7 % de l'image change à 3° (A/A 0,4–0,9 %), mais en ombre large, sans
    faisceau.
- À décider avec Sam : une lueur du SDR, puis des rayons distincts (plus d'échantillons dans la marche de l'air, des nuages épars).

## 4. Les risques

| Risque | Ce qu'on sait | Réponse |
|---|---|---|
| Rejouer à l'identique | la simulation avance par pas variables : relancée au pas du film, elle diverge | bande d'état (D1) ; ce qui n'est pas enregistré est dit |
| « Image complète » | aucun contrat unique aujourd'hui ; pipelines raster, modèles, KTX2, météo non comptés | RV1, avec ses témoins |
| Mémoire | l'écrivain MP4 garde tout le film ; une toile 4K au ratio 2 | écriture en continu (RV4) ; vérification avant le départ (RV6) |
| Onglet caché | `requestAnimationFrame` s'arrête | avertissement, reprise (RV9) |
| Chaleur du M1 Max | un rendu long tient le GPU à fond : plus lent, même image | temps restant recalculé ; rien à brider |
| Navigateur | Chrome 158, ce Mac, headless (4 déc.) : H.264 4K, HEVC 8 bits, AV1 8 bits 1080p, VP9 10 bits, AAC, Opus, `showSaveFilePicker` oui ; HEVC 10 bits et AV1 10 bits 4K non | H.264 + AAC ; le reste non utilisé |
| Divergence promo / joueur | deux boucles aujourd'hui | une seule (RV2, RV10) |

## 5. Ce qui n'est pas établi

- ~~L'écart du §1.1 est lu dans le code, pas vu à l'écran (RV0).~~ Vu le 4 déc. (RV0, §3) ; pire au ras de la mer que prévu.
- Pourquoi l'image hors ligne de Toulon reste noire et à 0 échantillon : non cherché (le chemin est remplacé par RV2 pour les
  scènes raster).
- Tous les temps par palier sont **estimés**. Les seuls chiffres mesurés : les finals promo du 4 déc., 720p au ratio 2 (SDR
  0,35–0,50 s l'image en médiane, machine non consignée ; HDR10 1,2–1,6 s sur kerr-mini) ; PV0, 614 ms l'image en 1080p sur
  kerr-mini ; `film.still`, 31 s l'image en 720p à 16 échantillons sur kerr-mini.
- Le mode `quantizer` de WebCodecs pour H.264, la qualité de VideoToolbox à haut débit : à vérifier (documentation de la version,
  puis mesure).
- Le support WebCodecs en Chrome avec fenêtre (pas headless) n'a pas été vérifié ; la sonde a tourné en headless.

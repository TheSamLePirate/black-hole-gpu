# Étude : la mer proche sur Edmunds (30 décembre 2026)

Demande de Sam : « faire la même mer que sur Terre, voire mieux ». Étude en lecture seule pour la session qui écrira le code, sur `feat/mer-aaa` à `fa3ba91a6` ; les numéros de ligne valent pour ce commit.
**Aucune image, aucun e2e, aucun lancement** (consigne de Sam). Chaque affirmation porte sa source :

- **[lu]** : lu dans le code ;
- **[calculé]** : calculé avec `edmundsSample` (`src/terrain.ts:189`), la fonction que le shader reprend (`trace.wgsl:5046`) ;
- **[à voir]** : supposé, à vérifier à l'image.

## 1. En bref

1. **Le relief décide du chantier.** Sur 30 006 rivages relevés le long de 45 parallèles, la pente des 30 premiers mètres d'eau est soit presque nulle, soit raide [calculé] :

   | Rivages | Nombre | Pente 10ᵉ centile / médiane / 90ᵉ | Remarque |
   |---|---|---|---|
   | Côtes des mers (`landRaw` ≤ 0,05) | 1 000 | 0 / 0,3 / 0,7 % | 2 m d'eau à 1,4 km du bord en médiane ; aucune au-dessus de 1,5 % |
   | Eaux des canyons et des bassins | 29 006 | 11 / 29 / 54 % | 1,4 à 9,9 km de large (10ᵉ–90ᵉ centile), 209 m de fond en médiane |
   | dont pente de plage à rouleaux (1,5 à 6 %) | 701 | | 2 % des rivages, tous dans les terres |

2. **Il n'y a pas de houle.** Edmunds n'a qu'un vent constant de 5,5 m/s (`spectrum.ts:39`), sans houle (`marine.ts:50` : `swell.hs: 0`). La mer proche recevrait 0,65 m de clapot à 4 s : pas de vrais rouleaux.
   Il faut donner une houle à Edmunds, ou laisser agir le réglage `seaState` du joueur, aujourd'hui lu sur Terre seulement (`renderer.ts:6766`).
3. **La mer proche sait déjà presque tout faire.** Ce qui bloque est surtout dans le raccord, pas dans l'eau d'Overclock : une dizaine de tests « est-ce la Terre ? », la marque de l'eau dans l'image, et le plancher de la caméra.
4. **Le chemin le plus court pour le fond existe** : le mode des estrans (`near-coast.ts:150`, `tidal`) prend le relief lui-même comme fond, sans profil deviné. Edmunds connaît son fond partout.

## 2. Rivages de référence

Tous éclairés : Edmunds montre toujours la même face à son étoile (`local-patch.ts:59`), les heures n'y changent rien. « Cap » : direction de l'eau. Tout est [calculé].

| | Lieu (lat, lon) | Cap | Étoile (hauteur, azimut) | Pente 30 m / 100 m | Fond à 10 / 30 / 50 / 100 / 200 / 500 m | 0,8 / 2 / 3 / 5 m d'eau à | Eau libre |
|---|---|---|---|---|---|---|---|
| **A. Plage à rouleaux** | 2.5, 136.98103 | 225° | 47°, 93° | 4,7 / 4,3 % | 0,5 / 1,4 / 2,4 / 4,3 / 9,3 / 34,9 m | 18 / 43 / 64 / 120 m | 6 km devant, 19 km au 260° |
| **B. Côte turquoise** | 0, 195.703053 | 90° | 74°, 270° | 7,8 / 6,3 % | 0,8 / 2,3 / 3,7 / 6,3 / 14 / 9,9 m | 10 / 26 / 40 / 74 m | 9 km devant |
| **C. Grève plate** | 20, 211.337921 | 112,5° | 53°, 241° | 1,0 / 0,7 % | 0,1 / 0,3 / 0,4 / 0,7 / 0,9 / 2,0 m | 133 / 487 / 780 / 1 540 m | plus de 60 km |
| **D. Rivière de canyon** | 10, 210.27922 | 225° | 58°, 253° | 29 / 22 % | 3,0 / 8,6 / 12,8 / 21,6 / 40 / 59 m | 3 / 7 / 10 / 17 m | 0,8 km, l'autre rive |
| **E. Falaise** (témoin) | 20, 207.252704 | 112,5° | 57°, 236° | 102 / 91 % | 9,8 / 31 / 50 / 91 / 138 / 137 m | 1 / 2 / 3 / 6 m | 1,8 km devant |

- **A et B sont les deux lieux du chantier.** B est à 85 m à l'est du préréglage « Edmunds: the turquoise coast » (`settings.ts:1934`), qui se trouve sur un talus de 8 m. A est dans une zone de dunes (`erg` 0,90) : du sable jusqu'à l'eau.
- **Comment les vagues y casseraient** [calculé, nombre d'Iribarren : pente / √(H/L₀)] : au-dessus de 0,5, elles roulent ; au-dessous, elles s'écroulent en mousse ; au-delà de 3,3, elles ne cassent plus.

  | Mer | A | B | C | D |
  |---|---|---|---|---|
  | Clapot d'aujourd'hui (0,65 m, 4 s) | 0,3 : mousse | 0,5 : à la limite | 0,06 : mousse | 1,8 : roulent court |
  | Houle de 1,2 m, 10 s | 0,5 : à la limite | 0,9 : rouleaux | 0,1 : mousse sur des centaines de mètres | 3,3 : montent et redescendent |

  L'eau de D ne laisse pourtant pas la place d'une houle longue (0,8 km), et la mer proche y éteint les rouleaux, comme sur des rochers (§4, ligne 2).
- **Vues comparables à l'Almanarre** (`near-sea.e2e.test.ts:13`, mètres vers l'eau, hauteur, cap tourné, tangage) : bord −3, 2,8, +22°, −9° ; rouleaux 34, 1,6, +60°, −1° ; 40 m −25, 40, +15°, −26°. Sur A, elles valent telles quelles.
  Sur B, prendre les rouleaux à 15 m du bord. Sous l'eau : A à 100 m du bord et −2 m, B à 60 m et −2 m.
  Les hauteurs « bord » et « 40 m » s'ajoutent au sol du lieu (0,1 à 3 m).

## 3. L'eau d'Edmunds aujourd'hui [lu]

- **Géométrie** : l'eau est le relief écrêté à zéro. `edmundsRelief` range la profondeur dans `EDM_DEPTH` (`trace.wgsl:5139`). Le raster dessine ce sol plat ; il n'y a ni surface déplacée (`sea surface` est réservée à la Terre), ni fond.
- **Passes** : `body raster heights`, `body raster visibility`, `body from the Sun`, puis **`body lite (raster)`** (`renderer.ts:9405`, noyau `trace.wgsl:17680`) qui ombre sol et eau ensemble ; ensuite nuages, forêt, décors et camp d'Edmunds.
  À charge, un pixel sur deux ou sur quatre seulement est ombré (`renderer.ts:5294`), les autres sont reconstruits.
- **Vagues** : la même houle FFT à quatre cascades que la Terre, sous 45 km et près des bassins (`renderer.ts:6413`), vent fixe, eau profonde partout (`spectrum.ts:37` : profondeur infinie). Elle ne change que la **normale**.
  Elle s'éteint entre 6 m et 0 m d'eau (`shoreCalm`, `trace.wgsl:5984`) : la mer se calme en arrivant au bord, l'inverse d'un rivage.
- **Couleur** : trois teintes mélangées selon la profondeur (`trace.wgsl:1846` et suivantes), pas une absorption. On ne voit pas le fond.
- **Écume et caustiques** : une bande d'écume là où l'eau a moins de 2,6 m (`:5994`) et des caustiques peintes sur la couleur (`:5992`).
- **Lumière** : étoile, ciel par un dégradé de deux couleurs (`reflSky`, `:6042`), reflet du Soleil. Ni montagnes, ni nuages, ni arches reflétés.
- **Rien d'autre** : pas de sable mouillé au-delà d'un mélange dans les premiers 2,5 m d'eau, pas de vue sous l'eau, pas de sillage, pas d'ombre d'appareil sur l'eau, pas de son.

## 4. Parité avec la Terre

« Tel quel » : rien dans le code de l'effet ne suppose la Terre, une fois l'entrée du §5 faite. Toute la colonne est lue dans le code ; **le rendu de chaque ligne reste à voir**.

| # | Effet de la mer proche sur Terre | Sur Edmunds | Ce qui le bloque ou le change |
|---|---|---|---|
| 1 | Entrée : l'eau est dessinée | **non** | `renderer.ts:14467` refuse tout autre monde, et le raster des mondes ; `:14471` exige `earthGroundOf` ; `seaSurf` n'est rempli que sur Terre (`:6375`) |
| 2 | Rouleaux | adapter | pas de houle (§1) ; `near-sea.ts` `make` : `curl: 1 - rock`, et une pente de 28 % compte pour de la roche à 86 % (`near-coast.ts:50` `rocky`, 2 à 14 m de montée sur 40 m) |
| 3 | Écume des vagues | tel quel | suit la houle donnée |
| 4 | Va-et-vient sur le sable | tel quel | demande un rivage juste au mètre : c'est le cas (§6) |
| 5 | Sable mouillé, plage de synthèse | adapter | en mode estran, le shader ne pose « aucune plage à nous » (`near-sea.wgsl` `N.py.w`, `:136`). Il faut séparer « fond exact » et « pas de plage » ; `marks` manque aussi (§5) |
| 6 | Couleur du sable et de la roche reprise du jeu | tel quel, à voir | `beachIn` lit l'image ; limites réglées pour des sables terrestres (`near-sea.ts` `beachAlbedo`), à revoir pour l'ocre |
| 7 | Couleur et limpidité de l'eau | adapter | `renderer.ts:14513` lirait la carte terrestre `coastKd` aux coordonnées d'Edmunds ; donner une eau propre à Edmunds (`WATERS`, `near-sea.ts:102`) |
| 8 | Herbiers | **à couper** | même ligne : `inMediterranean` serait vrai sur Edmunds vers 43° N, 6° E. Mettre 0 |
| 9 | Fond vu à travers l'eau, roches, blocs | tel quel, mieux | en mode estran, `height` rend le relief lu, sans `ledges` ni bancs de sable (`near-coast.ts:414`) |
| 10 | Caustiques, rayons sous l'eau | tel quel | eau d'Overclock |
| 11 | Vue sous l'eau, ligne d'eau | **non** | `our-surface.ts:341` : hors Terre, le plancher de la caméra est à 1 m au-dessus du sol, donc de l'eau |
| 12 | Raccord avec la mer lointaine (700 à 1 500 m) | adapter | `near-sea.wgsl:118` reconnaît l'eau à sa marque ; `bodyLite` écrit `RASTER_MARK` partout (`trace.wgsl:17736`), eau comprise |
| 13 | Marée | sans objet | un monde qui garde la même face à son étoile, sur une orbite presque ronde, n'a pas de marée qui monte et descend. `seaTide()` est un niveau global de la Terre : passer 0 (`renderer.ts:14500`, `near-sea.ts:340`, `:440`) |
| 14 | Reflet des appareils dans les vagues | tel quel | l'eau d'Overclock reflète la scène à l'écran |
| 15 | Reflet plat au-delà de 700 m | **non** | `shipSea` rend nul hors du côté du Système solaire (`renderer.ts:11853`) |
| 16 | Ombre des appareils sur l'eau et le fond | **non** | s'appuie sur `v.sea`, donc sur la même ligne |
| 17 | Sillages, souffle des moteurs et des rotors | **non** | `renderer.ts:5131` et `seatraffic.ts` : Terre seulement. Pour Edmunds, l'utile est le souffle du Ranger et du Lander (`press`) |
| 18 | Navires, porte-avions, phares, feux de la ville | sans objet | rien de tel sur Edmunds ; à voir : les lampes du camp de Brand si l'eau est proche |
| 19 | Nuit, Lune | adapter | pas de Lune ni de nuit qui tombe : la face obscure est fixe. À la place : étoiles, Gargantua, lueur vivante (`trace.wgsl:6034`) |
| 20 | Pluie, brume, ciel couvert | tel quel, à voir | `nearSeaWeather` (`renderer.ts:14532`) lit la météo de l'image, qu'Edmunds remplit aussi |
| 21 | Ciel reflété, lumière du Soleil | tel quel, à voir | la sonde et la lumière clé existent dans les noyaux de Gargantua. **Attention à la balance des blancs** : `bodyLite` multiplie sol et eau par `wb` (`trace.wgsl:17720`) ; la mer proche ne le fait pas, elle sortirait trop orange |
| 22 | Marcheur dans l'eau, traces, éclaboussures | **non** | `renderer.ts:14433` et `:14392` : Terre seulement ; ailleurs on marche sur l'eau (`main.ts:1656`) |
| 23 | Son des vagues | **non** | `renderer.ts:14443` : muet hors Terre (`H.world`) |
| 24 | Bouger avec les vagues (ce qui flotte) | adapter | `setSeaWave` (`renderer.ts:14564`) compare à `seaHere.lat/lon`, qui valent 0 hors Terre |
| 25 | Réglages (qualité, résolution, état de la mer) | tel quel | `nearSea`, `nearSeaRes` ; `seaState` et `seaFrom` ne sont pas lus hors Terre |

## 5. Le raccord à écrire, dans l'ordre

1. **Source de la côte** : `land` = `h − depth` de `edmundsSample`, `tidal` = vrai, `depth` inutile. Aucun `earthTiles` (`dryAt`, `measuredDepth`, `holdDepths` : `renderer.ts:14554` à `:14574`). `foot` à 2 m suffit : à 0,1 m le relief est le même à 1 cm près sur les cinq lieux [calculé].
2. **Repère** : `coastAnchor` (`near-coast.ts:19`) et `patchGeodetic(near, WGS84_F)` sont ceux de l'ellipsoïde. Edmunds est une sphère du rayon moyen de la Terre : aplatissement 0. La courbure du shader (`1.2742e7`, `near-sea.wgsl:120`, `:276`) est déjà la bonne.
   Un mélange des deux ne pardonne pas : latitudes de l'ellipsoïde et de la sphère diffèrent jusqu'à 0,19°, soit 21 km ; la mer proche lirait un autre rivage.
3. **Marque de l'eau** : dans `bodyLite`, écrire la marque de l'eau quand `EDM_DEPTH > 0` (`rasterMark`, `trace.wgsl:17128`). Sans elle, `sceneIn` prend la mer d'Edmunds pour un sol. **À voir** : à un pixel ombré sur deux ou quatre, les pixels
   reconstruits portent une autre marque ; imposer un pixel sur un près de l'eau, ou marquer aussi ceux-là.
4. **Fonctions de l'état** : `nearSeaView` sans `seaSurf` (hauteur de l'œil au-dessus de zéro), sans marée, sans carte d'eau ni herbiers, avec la houle choisie.
5. **Balance des blancs** : `wb` appliquée à `sunlight` et à la sonde, ou à l'image rendue par la mer proche.
6. **Caméra** : `cameraFloor` (`our-surface.ts:338`) ouvert à Edmunds.
7. Ensuite, un par un : son, marcheur, souffle des moteurs, ombres et reflets lointains.

**À surveiller** : `inMediterranean`, `coastKd` et `earthTiles` répondent sans se plaindre à des coordonnées d'Edmunds. Un oubli ne plante pas, il donne une eau fausse en certains lieux.

## 6. Ce qu'Edmunds permet de mieux que la Terre

- **Un fond vrai partout, au mètre.** Terre et fond sont une seule fonction continue : pas de trait de côte à raccorder, pas de sondages à 115 m, pas de fausses îles, pas de profil deviné. Plusieurs défauts de rivage réglés sur Terre (PROBLEMES-A-REGLER) n'ont pas de cause ici.
- **Rien à télécharger.** Une fenêtre de côte (512 × 512 mesures) coûte **0,5 à 0,8 s** de processeur, à 2 à 3 µs la mesure [calculé, M1 Max, Mac occupé], découpée par images ou confiée au worker. Le fond ne change plus une fois lu : ni eau refaite, ni rivage recalculé quand le relief s'affine.
- **Le même relief pour tous** : contact, vagues, fond, ombres et caméra lisent la même fonction ; un rivage calculé une fois peut être gardé pour toujours.
- **Ce que la Terre n'offre pas** : une étoile basse et fixe, donc une lumière de fin de journée permanente à choisir par le lieu ; Gargantua dans le ciel et dans l'eau ; des murs de canyon de 500 à 800 m reflétés ; une eau turquoise sur sable ocre.

**Ce que le relief ne donne pas** [calculé] : sa couche la plus fine fait environ 50 à 300 m. Sous cette taille, le fond est lisse : ni rides, ni blocs, ni bancs de sable. Et les vraies côtes de mer sont trop plates pour des rouleaux.
Deux voies, au choix de Sam et de la session Overclock :

- **ne pas toucher au relief** : rouleaux sur les 2 % de rivages qui s'y prêtent (A et ceux de son genre) et sur B, mousse sur les grèves plates ; le détail du fond ajouté par la mer proche seule (`ledges`, rides) ;
- **redessiner le profil des côtes** dans `edmundsSample` et `edmundsRelief` à l'identique (pente de 2 à 5 % sur les premiers 200 m) : des plages partout, mais le relief d'Edmunds change pour tous, y compris les lieux connus et les parties sauvegardées.

## 7. À vérifier à l'image, par la session Overclock

1. A et B aux quatre vues de l'Almanarre, avant et après.
2. La teinte de l'eau proche contre celle de la mer lointaine d'Edmunds (balance des blancs, §4 ligne 21).
3. La marque de l'eau quand l'image est ombrée à un pixel sur quatre.
4. La lumière clé et la sonde sur la face éclairée, et près du terminateur.
5. Le sable ocre à travers `beachAlbedo`.
6. C : une grève où l'eau a 1 m de fond à 200 m du bord. Le solveur couvre 64 m autour de l'œil, la mousse ira bien au-delà.
7. Le coût : la mer proche s'ajoute à `body lite`, à la forêt et aux nuages d'Edmunds. Non mesuré.

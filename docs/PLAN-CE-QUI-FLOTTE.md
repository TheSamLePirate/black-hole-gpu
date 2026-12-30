# Ce qui flotte : les appareils posés sur l'eau, les bateaux au mouillage

Plan daté du 30 décembre 2026, branche `feat/flotte` (partie de `feat/mer-edmunds`). État le 30 déc. à 08:30 UTC : **F0 à F2 faits, F3 et F5 en partie**
(ci-dessous, §6), **F4 fait** ; F6 à faire. Mode normal.
Demande de Sam (29 et 30 déc.) : « en plus des marées et ce qui flotte », Ranger ou Lander posé sur l'eau compris, une fois pour les deux
mondes, **pas de bouées**. C'est le lot MP11 de [PLAN-MER-PROCHE-AAA](PLAN-MER-PROCHE-AAA.md).

## 1. Ce qui existe

| Qui | Aujourd'hui | Où |
|---|---|---|
| Navires et bateaux | portés par la mer dessinée (tangage, roulis, hauteur), sillage ; certains à l'ancre | `controller/seatraffic.ts` (`craftAt`), `game/shiptypes.ts` (`rideWaves`), `game/seasim.ts` |
| Hélicoptères | flotteurs sortis : ils tiennent sur un **plan d'eau immobile** ; rentrés : perdus à 0,9 m | `heli/flight.ts` (`FLOATS`, `wet`) |
| Ranger, Lander, F-35, A320, navette | la mer est **un sol dur** : ils s'y posent et y roulent sur leurs roues | `controller/motion.ts`, `gear.ts` |
| Les mêmes sur Edmunds et les mondes de Gargantua | pareil, l'eau est un sol à 0 | `landing.ts` (`stepLocal`, `groundR`) |
| Ranger et Lander sur Miller | montent et descendent avec les vagues géantes, toujours droits | `landing.ts` (`SURF.ocean`) |
| La hauteur d'eau à un endroit | connue sur Terre, à 650 m de la vue ; **nulle sur Edmunds** | `system/our-surface.ts` (`seaWaveAt`), `sea/near-sea.ts` (`waveAt`) |

## 2. Ce que le joueur doit voir

- Un Ranger ou un Lander posé sur l'eau s'enfonce jusqu'à sa ligne de flottaison, monte, descend et penche avec chaque vague, dérive un peu,
  et **redécolle**.
- Un avion amerri glisse, ralentit dans une gerbe, flotte quelques minutes, puis coule. Trop vite, trop raide ou une aile dans l'eau : perdu.
- Un hélicoptère sur ses flotteurs suit les vagues ; sans eux, il coule.
- Des bateaux au mouillage près des plages et dans les calanques, tournés vers le vent.
- L'eau réagit : rides et écume autour de la coque, ombre et reflet au bon endroit, trace en glissant.

## 3. Une seule responsabilité par question

- **`src/sea/float.ts`, pur** : une coque (longueur, largeur, tirant d'eau, temps à flot), la surface d'eau en quelques points → hauteur, tangage,
  roulis et leurs vitesses, lissés par la période propre de la coque ; l'eau embarquée ; la fin. Aucun appareil n'a sa propre formule.
- **La surface** : `seaWaveAt(monde, lat, lon)`, pour la Terre et Edmunds. Là où la mer proche n'est pas dessinée, le niveau moyen et le mouvement
  d'un bateau dans cette mer (`shipMotion`) : la physique ne dépend pas du réglage graphique pour **flotter ou non**, seulement pour l'instant
  exact des vagues.
- **« Est-ce de l'eau ? »** : une fonction pour tous (l'eau du décor, la profondeur mesurée, la marée ; le relief d'Edmunds), celle que
  l'hélicoptère a déjà sur Terre.
- **L'état** : `afloat` dans la simulation, à côté de `landed` ; il se sauvegarde, se partage en réseau et se lit dans `__bh`.

## 4. Lots

| Lot | Contenu | Preuve |
|---|---|---|
| F0 | `sea/float.ts` et ses tests ; `seaWaveAt` sur Edmunds ; la fonction « est-ce de l'eau » commune | tests purs : une vague longue porte, une courte s'évanouit, l'immobile est un plan ; témoin : coque trop lourde vue couler |
| F1 | Hélicoptères : leurs flotteurs sur les vagues | `heli-explore`, e2e à Almanarre |
| F2 | Ranger et Lander posés sur l'eau, Terre et Edmunds : flottaison, dérive, décollage | e2e sur les deux mondes, explorateur du vol |
| F3 | F-35, A320, navette : amerrissage, glissade, à flot, couler ; perdu au-delà des limites | tests des limites, e2e par appareil |
| F4 | Bateaux au mouillage des plages et des calanques | images Port-Pin, Cavalière ; coût mesuré |
| F5 | L'eau autour d'eux : rides, écume, ombre, reflet, son | planche Terre et Edmunds |
| F6 | Réseau, sauvegarde, TARS, aide, cours de pilotage, guides | `net-explore`, relecture des guides |

**À flot, combien de temps ?** Ranger et Lander : tant qu'on veut (coques étanches, le film les pose sur Miller). A320 : une trentaine de minutes
en vrai (US Airways 1549 est restée à flot assez longtemps pour évacuer tout le monde, puis a été remorquée) ; F-35 et navette : quelques minutes,
**estimation** à écrire comme telle dans le code. Une durée raccourcie pour le jeu serait un choix de Sam.

## 6. Fait

**F0, F1, F2** (30 déc. 2026, M1 Max, e2e `craft-afloat`, [les six à flot](progress/flotte/a-flot.jpg)) : chacun posé sur l'eau, 8 s suivies image par image ; « sur la vague » est la hauteur de son point de
référence sur la vague dessinée sous lui, et l'écart ce qu'elle varie en médiane.

| Appareil | sur la vague | écart | la vague monte et descend de | l'appareil de |
|---|---|---|---|---|
| Ranger | −0,63 m | 5 cm | 0,56 m | 0,55 m |
| Lander | −0,62 m | 5 cm | 0,46 m | 0,46 m |
| A320 | −0,69 m | 9 cm | 0,86 m | 0,43 m |
| F-35 | −0,81 m | 6 cm | 0,46 m | 0,42 m |
| H145 sur ses flotteurs | +0,92 m | < 1 cm | 0,58 m | 0,58 m |
| Ranger, lagon d'Edmunds | −0,63 m | 9 cm | pas de houle | 0,28 m |

L'A320, long de 34 m, moyenne la houle : il bouge deux fois moins qu'elle. Sur le lagon, seules restent les vagues du vent, que la carte graphique est seule à connaître : leur balancement est calculé, pas relu.
Le Ranger redécolle en se déjaugeant et le Lander monte sur sa poussée (`tests/craft-afloat.test.ts`, Terre ; le Ranger aussi sur Edmunds).

**F3, en partie** : A320 et F-35 à flot ; l'A320 ralentit, se remplit et coule, ou se brise ; A320, F-35 et Ranger volés au manche de 220 m jusqu'à l'eau (tests, contrôleur réel). **Pas fait** : ces approches dans la
vraie page, la navette essayée.

**F6, en partie** : sauvegarde (l'eau embarquée gardée, les anciennes parties à flot et entières) ; ce que la salle reçoit, prouvé par un test, pas avec deux pages ; un amerrissage n'est pas un atterrissage pour les
missions et les exercices ; HUD « À FLOT ». Les explorateurs touchés étaient verts à e3c3566d7 (22 fichiers, 159 essais) ; à repasser sur le dernier commit.

**F5, en partie** : la coque est dans l'eau dessinée comme celle d'un navire (rides, écume, sillage) ; ombre et reflets vus. **Pas fait** : la gerbe à l'impact, le son.

**F4** (30 déc. 2026, M1 Max, e2e `moorings`, [images](progress/flotte/mouillages.jpg)) : voiliers voiles ferlées et bateaux à moteur à l'ancre, par 3 à 12 m d'eau, à moins de 380 m de la terre et dans un creux de la
côte, 45 m au moins entre deux d'une même case, l'étrave au vent. Un 10 juillet : 10 autour d'En-Vau, 27 à Cavalière, 40 (le plafond) à Porquerolles ; un 10 janvier : 1 à En-Vau. Aucun au-dessus de 1,6 m de mer, ni au-delà de
62° de latitude. Les mêmes pour tous. Les dix plus proches sont dessinés, à 2,5 km au plus, en plus des douze navires ; ni étiquette ni écho radar ; un feu blanc la nuit, **pas regardé**. Edmunds n'en a pas : personne n'y navigue.

**Leur coût** (30 déc. 2026, kerr-mini, 1440 × 810, caméra libre, sans appareil ; runs `20261230-094629-mouillages-1` et `20261230-095104-mouillages-2`) : image entière, médiane en ms, avec puis sans, deux fois :

| Vue | avec | sans | écart moyen |
|---|---|---|---|
| Porquerolles, près | 64,7 / 64,1 | 61,1 / 59,8 | +4,0 |
| Cavalière, large | 74,4 / 74,7 | 71,0 / 72,7 | +2,7 |
| Cavalière, près | 76,8 / 75,1 | 71,3 / 69,0 | +5,8 |
| Porquerolles, large, reprise | 76,0 / 75,4 | 74,1 / 73,7 | +1,8 |
| Porquerolles, près, reprise | 66,6 / 65,8 | 61,5 / 60,8 | +5,1 |

Le nombre n'y est presque pour rien : trois bateaux coûtent autant que dix, à 1,5 ms près. Sans ombre ni reflet il reste 1 à 3,6 ms : la passe des appareils elle-même, absente quand il n'y a ni appareil ni navire à l'image,
donc déjà payée dans une partie ordinaire. **Processeur** : 1,1 à 3,3 ms par image avec, 0,2 sans ; la vague était calculée en dix points sous quarante bateaux. Au-delà de 250 m, un seul point suffit maintenant : **gain
pas encore mesuré**.

**À reprendre** : un appareil laissé à flot quand on en change ne suit plus les vagues ; Miller ne fait pas pencher l'appareil ; la
rediffusion d'un vol ne garde pas l'état « à flot » ; les autres joueurs ne voient pas l'écume autour de la coque.

## 5. Risques

- Le contact au sol sert à tout le vol : une piste, un pont ou un polder ne doivent jamais devenir de l'eau. Le test d'eau passe **après** les
  plateformes et les pistes, et un explorateur le vérifie.
- Une hauteur d'eau relue du GPU arrive avec un léger retard : on lisse, on ne dérive pas la vitesse d'un écart entre deux relectures.
- Coût : cinq lectures de hauteur par appareil et par image, sur le processeur ; à mesurer avec F4, qui ajoute des coques.
- Ailleurs que près de la vue (un appareil de la flotte laissé en mer), la vague exacte n'est pas connue : mouvement calculé, sans saut au retour.

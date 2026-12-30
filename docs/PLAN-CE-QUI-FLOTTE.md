# Ce qui flotte : les appareils posés sur l'eau, les bateaux au mouillage

Plan daté du 30 décembre 2026, branche `feat/flotte` (partie de `feat/mer-edmunds`). État : **plan écrit, rien de codé**. Mode normal.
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

## 5. Risques

- Le contact au sol sert à tout le vol : une piste, un pont ou un polder ne doivent jamais devenir de l'eau. Le test d'eau passe **après** les
  plateformes et les pistes, et un explorateur le vérifie.
- Une hauteur d'eau relue du GPU arrive avec un léger retard : on lisse, on ne dérive pas la vitesse d'un écart entre deux relectures.
- Coût : cinq lectures de hauteur par appareil et par image, sur le processeur ; à mesurer avec F4, qui ajoute des coques.
- Ailleurs que près de la vue (un appareil de la flotte laissé en mer), la vague exacte n'est pas connue : mouvement calculé, sans saut au retour.

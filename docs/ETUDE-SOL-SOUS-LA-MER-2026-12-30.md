# Étude : le sol sous le niveau de la mer (30 décembre 2026)

**Décision de Sam (30 déc. 2026) : « oui mais après Edmund, avec précaution ».** Sur sa propre branche, après la mer d'Edmunds, ce qui
flotte et l'optimisation. D'abord l'étape à −12 m (§4, 2), prouvée et montrée à Sam ; les grands bassins (§4, 3) seulement ensuite.

**État : étude, rien n'est changé dans le code.** Sam, 30 déc. : « la règle `max(H, 0) + N` n'est pas absolue, on peut étudier des
modifs », puis « si on modifie la règle, il faut étudier/analyser les implications ». Le changement, s'il est décidé, se fait sur sa
propre branche, pas avec la mer proche.

## 1. Ce que fait la règle aujourd'hui

Une hauteur lue au-dessus de la mer devient un sol sur l'ellipsoïde par `max(H, 0) + N`. La mer est donc à 0, et **toute terre plus
basse que la mer est remontée à 0**. Lu dans le jeu le 30 déc. : Zuidplas 0 m (≈ −6 m en vrai), Flevoland 0 m (≈ −4 m).

La donnée, elle, est juste : les tuiles gardent leurs hauteurs négatives. C'est la lecture qui les coupe, à peu d'endroits :

| Où | Ce qui coupe |
|---|---|
| `sea/tide.ts standsAt` | le sol de contact (roues, pieds, autopilotes, bâtiments, routes) |
| `trace.wgsl seaClamp` | le sol dessiné, et le cache du relief qui en sort |
| `terrain-cache.ts` (passage d'un relevé) | `max(…, 0)` sur le niveau grossier |
| `terrain-raster.ts` l. 545–553 | l'anneau lointain |
| `trace.wgsl` : `hG = max(…, 0)`, trois fois | la hauteur que lisent les matériaux |
| `terrain.ts tileFallbackSampler`, `bridge-surface-service.ts`, `sources.ts overEllipsoid` | le repli sans tuile, les tabliers de ponts, le registre des sources |

Pour la mer, couper est nécessaire : sous elle, les mêmes tuiles portent le fond. **Il faut donc savoir ce qui est terre.** Le jeu le
sait déjà, depuis les marées : à partir du niveau 12 des tuiles (environ 24 km autour de soi), la carte dit « sec » (`tileDry`,
`dryAt`). Un sol sec garde déjà sa place sous une marée haute, donc **sous** la surface de la mer. Le mécanisme existe ; il s'arrête à 0.

## 2. Ce que la règle coûte aujourd'hui

- **Des aérodromes trop hauts.** Dans nos données (72 621 terrains), 32 ont une piste sous −0,5 m, dont 19 sous −12 m :

  | Terrain | Altitude réelle | Écart dans le jeu |
  |---|---|---|
  | Amsterdam-Schiphol | −3 m | 3 m trop haut |
  | Rotterdam | −5 m | 5 m |
  | Lelystad | −4 m | 4 m |
  | Atyraou, Astrakhan (Caspienne) | −22, −20 m | 20 m environ |
  | Furnace Creek (vallée de la Mort) | −64 m | 64 m |
  | Bar Yehuda (mer Morte) | −386 m | 386 m |

- **Le trafic réel** donne sa hauteur vraie : sur la fin d'une approche à Schiphol, elle passe 3 m sous le sol du jeu. *Déduit du
  code, pas observé.*
- **Les bâtiments de l'IGN** portent l'altitude de leur pied : aux Moëres (Nord), ils s'enfoncent d'autant. *Déduit.*
- **Le paysage est plat** : ni la digue ni la mer plus haute que les champs, qui font un polder.
- La vallée de la Mort, la mer Morte et la dépression de Qattara sont des plaines à 0.

## 3. Ce qu'un changement touche

| Système | Conséquence | Risque |
|---|---|---|
| Contact au sol, sol dessiné | Les deux doivent changer ensemble, avec la même fonction, sinon on flotte ou on s'enfonce | **fort** |
| Frontière sec/mer | Le bit « sec » est par point : à une digue, c'est le relief qui fait la transition ; à un quai bas, une marche de quelques mètres | moyen |
| Lacs et canaux | Ils ne sont pas « secs » : ils resteraient à 0, en plateaux au-dessus des champs. Il faut leur donner la hauteur de leur donnée | **fort** |
| Loin (tuiles sous le niveau 12) | La carte ne dit rien : le sol y reste à 0. Marche de 4 à 6 m à 24 km pour un polder, invisible ; de **430 m** pour la mer Morte | **fort** pour les bassins |
| Arrivée des tuiles | Le sol descend de quelques mètres quand le niveau 12 arrive. Un appareil posé doit suivre, comme il suit déjà le relief qui se précise | moyen |
| Pistes | Le nivellement prend la hauteur mesurée du relief : juste dès que le sol l'est. ILS, PAPI et plans partent de cette hauteur | moyen, à revoler |
| Altimètres | Hauteur sur la mer négative au sol. `ATT`, bandes et bugs doivent l'afficher (Schiphol affiche −3 m en vrai) | faible |
| Air, réfraction, son | Leurs tables bornent déjà la hauteur à 0 : rien ne casse, l'air y est celui de la mer | faible |
| « Sous l'eau » | Un œil à −4 m derrière une digue n'est pas sous l'eau. La mer proche le juge sur son propre plan d'eau ; `shipSea` et l'écoute de la mer sur la seule hauteur | **à corriger d'abord** |
| Hélicoptère sur l'eau | `wet` demande au décor, et à la hauteur seule quand il manque : un champ à −4 m serait de l'eau | à corriger |
| Table du rivage, houle, écume | « Terre » y veut dire « plus de 0,6 m » : un champ bas compte pour de la mer | à corriger |
| Réseau | Les positions échangées sont sur l'ellipsoïde. Deux joueurs de versions différentes ne verraient pas le même sol à Schiphol | faible, passager |
| Sauvegardes | Un appareil posé à Schiphol serait 3 m au-dessus du sol : il tombe d'autant | faible |
| Ombres, horizons, caches | Ils lisent le relief dessiné : ils suivent. Les caches se refont (révision à changer) | faible |
| Tests | Ceux qui posent un sol à 0 ou l'attendent ≥ 0 | à recenser |
| Coût d'image | Une lecture de plus du bit « sec », seulement là où la donnée est sous 0. *Non mesuré* | faible, à mesurer |

## 4. Trois façons de faire

1. **Garder la règle.** Rien ne casse, tout ce du §2 reste. Les champs ne paraissent plus inondés depuis le 30 déc. (PROBLEMES).
2. **Les polders seuls.** Un sol sec garde sa hauteur jusqu'à −12 m ; plus bas, il reste à −12 m, sans falaise au loin. Schiphol,
   Rotterdam, Lelystad, Flevoland, les Moëres et Camargue sont justes. La mer Morte et la vallée de la Mort restent fausses.
3. **Toute la Terre.** En plus, une liste des grands bassins (mer Morte, Caspienne, vallée de la Mort, Salton, Qattara, Danakil,
   Tourfan…) dit au loin, là où la carte se tait, que ce qui est sous 0 y est de la terre. Leurs lacs prennent leur niveau réel.

**Recommandation : la 2, puis la 3 en second lot.** La 2 donne l'essentiel avec un écart borné à 12 m, donc un défaut éventuel borné
aussi. La 3 est le même mécanisme plus une donnée, mais ses hauteurs (jusqu'à −430 m) rendent toute erreur visible : elle se fait quand
la 2 est prouvée.

## 5. Le lot 2, s'il est décidé

1. **Une seule règle, écrite une fois de chaque côté** : `sol = mer ? max(H, 0) : max(H, −12)`, dans `standsAt` et `seaClamp`, avec un
   test qui compare les deux sur les mêmes points. « Mer » vient de la carte ; sans carte, la règle d'aujourd'hui.
2. **Un bit de plus dans la hauteur d'une tuile** : « eau intérieure », pour que lacs et canaux gardent leur propre hauteur.
3. **D'abord les lecteurs** : tout test « plus bas que 0, donc eau » demande à la carte (hélicoptère, écoute, reflets, table du rivage).
4. **Les preuves** : contact et dessin à moins de 5 cm l'un de l'autre à Schiphol, Zuidplas, Flevoland, Texel et aux Moëres ; une
   digue, un canal, un lac ; un atterrissage A320 à Schiphol (ILS, PAPI, radioaltimètre), un hélicoptère posé dans un champ ; la marée
   haute et basse ; la Méditerranée inchangée. Témoin : l'ancienne règle échoue.
5. **La règle de CLAUDE.md et d'AGENTS.md** est réécrite dans le même lot, avec `sources.ts`, VOL-AVIONS et BH-API.

**Non établi** : le coût d'image, le nombre de tests à reprendre, l'état réel des bâtiments aux Moëres et du trafic à Schiphol.

# Les cartes AAA — le panneau, la carte en grand, le globe, le planisphère, la carte tactique

*Plan daté du 29 décembre 2026, branche `feat/cartes-aaa`, demandé par Sam. **Mode speed.** État : C1 à C4 écrits et vus dans le jeu (§5) ; C8
en première version, vu dans le jeu. C5 à C8 faits selon ses décisions du 30 décembre (§6) ; ce qui reste est dit par lot.*

## 1. Ce qui n'allait pas (lu dans le code, vu sur le banc)

| Constat | Où | Lot |
|---|---|---|
| Le fond tactique était l'image d'OpenStreetMap assombrie : l'eau et la terre de la même couleur, aucun relief | `jetmap.ts`, `crew/draw/tiles.ts` | C1 |
| Cap en haut, les noms de villes tournaient avec la carte, jusqu'à être à l'envers | idem | C1 |
| Huit portées fixes, pas de glissement : impossible de regarder ailleurs que sous l'appareil, même en plein écran | `jetmap.ts` | C1, C2 |
| Le bouton « − » rapprochait et « + » éloignait ; la portée choisie aux boutons n'était pas gardée | `jetmap.ts` | C2 |
| En avion, la carte en grand réservait 384 px à gauche et 360 px à droite à l'ordinateur de bord d'un vaisseau, fermé pour un avion, et montrait ses autopilotes d'orbite | `style.css`, `fc/computer.ts` | C2 |
| Aucun rappel, au bord de la carte, d'un point du plan ou d'une cible hors du cadre | `jetmap.ts` | C2 |
| Le planisphère ne se zoomait pas et ne se déplaçait pas ; le globe s'arrêtait net quand on le lâchait | `groundtrack.ts` | C4 |
| La carte tactique n'existait qu'en vol dans l'air : ni au parking, ni au roulage, ni en orbite | `main.ts` | C3 |
| Cinq mots en capitales serrés dans l'en-tête du panneau ; pas de bouton « plein écran » hors de la vue 3D | `flighthud.ts` | C3 |
| Quatre cartes de la Terre qui se recouvrent : tactique, mission, plan de vol, Atlas | `missionmap.ts`, `routepanel.ts`, `atlas.ts` | C5 |

## 2. Le principe

Une carte par question (le système en 3D, le monde en globe ou à plat, le vol sur la carte), **un seul geste pour passer de l'une à
l'autre** : la molette. Le globe et le planisphère de la Terre, zoomés jusqu'au bout, ouvrent la carte à cet endroit ; la carte, dézoomée
jusqu'au bout, rend le globe. Mêmes outils au même endroit, même langage de couleurs : le magenta est le plan, l'ambre ce qui est choisi, le
cyan ce qui est allié ou calculé, le rouge ce qui menace.

## 3. Le moteur de la carte (`src/chart/`, `src/ui/chart/`)

Ce que le worker lit vit dans `src/chart/` (`worker.ts`, `load.ts`, `paint.ts`, `urls.ts`, `planets.ts`, `worlds.ts`) : aucun worker n'embarque l'interface de la page
(`tests/build-entries.test.ts`). Ce qui se dessine sur la page reste dans `src/ui/chart/` (`view.ts`, `ground.ts`, `plan.ts`, `weather.ts`).

- `view.ts` — la vue, sans canvas : zoom continu de 2,2 à 18, toute rotation, suivi de l'appareil sans retard, élan, zoom sous le pointeur.
- `paint.ts` — une tuile peinte : relief ombré et teinté par la hauteur, mers par leur profondeur, forêts, villes, routes, voies, frontières,
  aires, pistes et voies de circulation ; trois fonds (nuit, relief, satellite). Les noms sont rendus à part.
- `load.ts`, `worker.ts` — les fichiers et la peinture, dans un worker (`chart-worker.js`). Sources déjà utilisées par le jeu : tuiles
  vectorielles d'OpenFreeMap (OpenStreetMap, ODbL), hauteurs Terrarium, photos GIBS et EOX. Une tuile vectorielle sert à quatre tuiles peintes.
- `ground.ts` — les tuiles demandées du centre vers les bords, six à la fois ; un parent agrandi en attendant, un fondu à l'arrivée ; l'alerte
  de relief ; les noms, droits, sans chevauchement, les plus importants d'abord.

**Pourquoi pas WebGPU ici :** aucune passe, aucun pipeline, aucune compilation de plus ; la carte marche pareil sans GPU, après une perte du
device et dans la page de l'équipage. Le 3D, le globe et le planisphère gardent leur couche GPU (`map3d/gpu.ts`).

**L'alerte de relief** colore en rouge ce qui atteint la hauteur de l'appareil (+15 m) et en ambre ce qui est jusqu'à 300 m dessous. Près du sol,
cette marge se réduit à 0,6 × la hauteur : un terrain plat ne s'allume pas à l'approche. C'est une aide de jeu, pas un EGPWS certifié.

## 4. Les lots

| Lot | Contenu | État |
|---|---|---|
| C1 | Le moteur, ses trois fonds, l'alerte de relief | écrit ; unitaires `chart` ; banc |
| C2 | La carte en grand : plan et objectifs à gauche, outils à droite, recherche (code OACI/IATA, balise, lieu, coordonnées), fiche de tout lieu cliqué (y aller, l'ajouter), points du plan déplacés à la main, chiffres du vol et du curseur en pied, profil du relief devant | écrit ; banc |
| C3 | Le panneau : vues en icônes, plein écran depuis chaque vue, outils au survol, portée réglée sur la vitesse, flèches de bord ; la carte au parking, au roulage et en orbite (trace au sol, sites, ISS) | écrit |
| C4 | Globe et planisphère : zoom, glissement, élan, rappel ; passage continu à la carte | écrit |
| **C8** | **Les côtés gauche et droit de la carte en grand** (demande de Sam, 29 déc. : « bien trop site internet pour un jeu AAA+ ») — voir §4 bis | fait pour les vaisseaux, les avions, les hélicoptères et toutes les pages ; manette sur la carte écrite |
| C5 | Une seule carte de vol : la carte de mission et le plan de vol dans la carte en grand (`ui/chart/plan.ts`) ; `missionmap.ts` et `routepanel.ts` retirés | fait (décision 2) |
| C6 | La météo sur la carte : pluie ou nuages du jour, vent en barbules, catégorie de chaque terrain, fiche (`ui/chart/weather.ts`) | fait |
| C7 | La Lune et Mars sur le même moteur : mosaïques et relief de la NASA, noms, sites, alerte de relief, « Atterrir ici » (`src/chart/planets.ts`) | fait ; la carte à pied faite (branche `feat/cartes-suite`) ; Miller, Mann et Edmunds faits (`src/chart/worlds.ts`) ; la console de l'équipage et le drone sur la même carte (`src/crew/draw/basemap.ts`, `src/ui/drone-map.ts`), l'ancien fond OpenStreetMap assombri retiré |

## 4 bis. C8 — Les panneaux gauche et droit, dignes d'un jeu

**Le constat.** À gauche, la tablette : huit onglets en capitales, quatre sous-onglets, des formulaires et des boutons encadrés. À droite, l'analyse :
une longue liste « libellé … valeur ». Deux colonnes opaques de 360 et 336 px, pleine hauteur, qui se lisent comme une page web et prennent la moitié
de l'écran à 1440 px.

**Ce que sont ces panneaux** (Sam, 29 déc.) : des **ordinateurs de bord**, des **automatismes** et des **informations**. Ils doivent en avoir l'air et
l'usage : des écrans d'instrument allumés, des commandes qui s'arment et s'engagent avec leur voyant, des grandeurs qui se lisent d'un coup d'œil.

**Ce qu'il faut obtenir :**

1. **La carte d'abord.** Elle garde toute la largeur ; les panneaux flottent dessus, à la taille de ce qu'ils disent, sans colonne vide.
2. **Une instrumentation, pas des formulaires.** L'orbite se lit sur un schéma (périapside, apoapside, position, nœuds), le Δv sur une jauge, le
   temps avant la prochaine manœuvre sur un compte à rebours. Un nombre n'apparaît en texte que s'il se lit mieux ainsi.
3. **Peu à la fois, selon la situation.** En orbite : l'orbite et la prochaine manœuvre. En transfert : la rencontre. En rentrée : le site et le
   couloir. En avion : le plan, le carburant, l'arrivée. Le reste est à un geste.
4. **Les actions sur la carte.** Choisir une cible, un site ou une orbite se fait en cliquant l'objet ; ses manœuvres s'ouvrent à côté de lui, avec
   leur coût, leur durée et leur trajectoire en aperçu.
5. **Une seule matière** avec le HUD et le cockpit : mêmes chiffres, mêmes couleurs de rôle, mêmes icônes ; ni bordures empilées, ni onglets sur deux
   rangs, ni titres en capitales partout.
6. **Du mouvement utile et de quoi jouer sans souris** : ouverture courte depuis l'objet choisi, navigation complète au clavier, à la manette et au
   doigt, cibles de 44 px au tactile.
7. **Rien de perdu.** Chaque fonction de la tablette (ordinateur, vaisseau, systèmes, télémétrie, fiches d'approche, caméra, ciel, journal) garde un
   chemin, le même pour TARS et `__bh`.

**Étapes :** (a) inventaire de chaque élément des deux panneaux, avec son usage et sa place nouvelle ; (b) une maquette par situation, montrée à Sam avant
le code ; (c) le socle commun (panneau flottant, jauge, schéma d'orbite, compte à rebours, fiche d'action) ; (d) les vaisseaux ; (e) avions, hélicoptères et
navette ; (f) retrait de l'ancienne mise en page.

**C'est fini quand :** à 1280×720 la carte garde au moins 65 % de l'écran sans panneau dessus ; aucun panneau vide ou fermé n'est affiché ; chaque
action de l'inventaire est atteinte en deux gestes au plus ; tout se joue à la manette ; `ui-explore`, `ui-walk` et `settings-parity` sont verts.

**Fait (30 déc., première version) :** la tablette a un rail d'icônes nommées à la place des huit onglets (le dernier, le journal, était coupé) ; les
programmes de l'ordinateur tiennent en une liste, chacun avec son schéma et son voyant, un seul ouvert à la fois ; les valeurs se règlent sur un ruban
gradué, à la souris, au doigt ou au clavier ; un automatisme engagé s'allume en vert, dans la liste comme dans la barre du bas ; l'analyse dessine l'orbite
(planète, périapside, apoapside, vaisseau, cible, poussées à venir), la phase de la cible sur un cadran et le Δv sur une jauge ; le détail se déplie.
Les panneaux ont la hauteur de ce qu'ils disent. Code : `src/ui/fc/instruments.ts`, `computer.ts`, `fc.css`, `tablet.ts`.

**Deuxième version (30 déc., décision 1) :** ce qui vient ensuite, en haut, avec son temps restant ; l'orbite sur un écran encastré, et en violet celle
qu'une opération préparée donnerait, avec le nouvel apoapside et le nouveau périapside ; les poussées sur une ligne de temps. Avions et hélicoptères ont
leurs **automatismes** (`ui/fc/air.ts`) à la place d'un ordinateur d'orbite vide. Les sept autres pages ont les mêmes touches, voyants, jauges et écrans
(`ui/fc/onboard.css`). Un lieu cliqué depuis un vaisseau propose **Atterrir ici**.

**Troisième version (30 déc.) :** la manette joue la carte pendant que l'appareil vole (`input/mappad.ts`, testée sans manette réelle) ; autour de Gargantua,
l'orbite est une rosace qui tourne, avec l'horizon et la dernière orbite stable.

**Quatrième version (30 déc.) :** la manette joue aussi l'ordinateur : △/Y lui donne la croix, A et B (`ui/padnav.ts panelKey`) ; haut et bas dans une
colonne, gauche et droite de l'une à l'autre ou pour régler une valeur, la touche choisie allumée ; B rend la manette à la carte. En orbite, le
lancement ferme la liste des programmes au lieu de l'ouvrir. Sous 1 300 px de large, l'analyse attend repliée à son bord (elle reste comme on l'a
laissée) ; sous 800 px de haut, aucun programme ne s'ouvre seul. **Mesuré dans la page à 1280×720** (Ranger en orbite, vue 3D, ce qui est au-dessus à
chaque point d'une grille) : 70,1 % de la fenêtre pour la carte, 53,9 % l'analyse ouverte ; 62,8 % avant les deux derniers points.

**L'inventaire** (30 déc., lu dans le code ; gestes comptés la carte en grand ouverte, jusqu'à voir la fonction) :

| Où | Ce qu'on y fait | Gestes |
|---|---|---|
| Ordinateur · Orbite | circulariser, apoapside, périapside, Hohmann, inclinaison, orbite résonnante, lancement | 1 |
| Ordinateur · Cible | approcher, tenir la position, aligner les plans, rendez-vous, interception, égaler les vitesses, affiner l'approche | 2 |
| Ordinateur · Atterrir | se poser, aligner l'orbite sur le site, rentrée | 2 |
| Ordinateur · Mission | les destinations, leurs trajets préparés | 2 |
| Autour de Gargantua | les mêmes, plus le transfert à faible poussée et le trou de ver | 1 ou 2 |
| Automatismes (avion) | altitude et cap, autopoussée, plan de vol, approche et atterrissage | 1 |
| Automatismes (hélicoptère) | pilote automatique, plan de vol, décoller, se poser, rentrer, stabiliser, protections | 1 |
| Appareil, Systèmes, Télémétrie, Cartes, Caméra, Ciel, Journal | chaque page | 1 |
| Analyse (vaisseaux) | prochaine étape, orbite, cible, Δv, plan ; « Détails » déplie le reste | 0, ou 1 repliée |
| Sur la carte | tout lieu : y aller, l'ajouter au plan, atterrir ici ; toute piste radar : verrouiller, y aller | 2 |

Hors d'un vaisseau, un geste de plus la première fois : le bouton **Tablette**.

**Reste :** une vraie manette en main.

**Déjà fait en chemin (C2) :** hors d'un vaisseau, la tablette est rangée au départ et s'ouvre par son bouton ; l'analyse et les autopilotes d'orbite n'y
apparaissent plus.

## 5. Vérifications

- `tests/chart.test.ts` : aller et retour d'un point à tout zoom et toute rotation, suivi, rappel, zoom sous le pointeur, portées, sources
  identiques à celles du décor, hauteurs, marge de l'alerte, noms sans chevauchement.
- `scripts/map-bench/shoot.ts` : la carte seule sur des données inventées, dans un Chrome sans GPU ; il ne gêne aucun autre test.
- `tests/e2e/cartes.e2e.test.ts` : dans le jeu, en entrées réelles.
  30 déc. 2026, ce Mac mini (M1), sans fenêtre, 1600×1000 : `cartes` 4/4 (C8 compris), `smoke` 17/17, `telemetry` 1/1, `a320-ecam` 3/3 ; la veille, avant C8 :
  `jetmap` 5/5, `jetmap-approach` 3/3. `approach-charts` 1/2 : le test attendait « RWY 22 » pour une piste que `sites.ts` nomme 23L ; attente corrigée, pas relancée.
  Après ces lancements, deux retouches non revues dans le jeu : l'orbite d'une cible inclinée et la barre du bas. Captures : [progress/cartes/](progress/cartes/).
- **Mesuré le même jour, dans le même e2e :** 60,3 images/s de la page sous la carte tactique en grand (3 s, F-35 au-dessus des Alpes) ; un tracé
  de la carte en grand : 4,7 ms en médiane, 5,3 au pire. Avant de presque arrêter la scène cachée derrière la carte (4 images/s), le compteur du
  jeu affichait 12 à 23 images/s sur les captures ; ce n'est pas un A/B, la scène chargeait encore.
- **30 déc., C5 à C8, même machine :** `cartes` 6/6, `cartes-manette` 2/2, `ui-explore` 5/5, `missionmap` 3/3, `f35-nav` 3/3, `tars-reach` 3/3, `guides-defects-2` 5/5 ; `jetmap`, `jetmap-approach`,
  `approach-charts`, `ui-walk`, `ui-graph-census` et `settings-parity` verts ; 48 explorateurs sans échec.
- **Pas vérifié :** la carte de Mars dans le jeu, le M1 Max, l'iPad et le tactile, une vraie manette (simulée dans la page), un vol long, le hors-ligne.

## 6. Décisions de Sam (30 décembre 2026)

1. **Le style de l'ordinateur de bord** : « pas mal, mais fais encore mieux, puis étends-le partout ».
2. **Une seule carte de vol** : la carte de mission et la fenêtre du plan de vol disparaissent au profit de la carte en grand.
3. **Fond par défaut** : nuit.
4. **Au sol sur Terre**, le panneau montre la carte de l'aérodrome.
5. **Ensuite** : la météo d'abord, puis la Lune et Mars.

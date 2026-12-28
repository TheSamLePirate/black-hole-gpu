# Inventaire des scènes, missions, leçons et commandes

5 décembre 2026 · Copie de travail au commit `9127f8723`. Relevé par lecture des déclarations TypeScript et de leurs compositions, complété en suivant les fabriques, alias et lecteurs. Le jeu et les fabriques de missions n’ont pas été exécutés. Les noms techniques permettent de retrouver les entrées même si le libellé traduit change.

## Ce que signifie « mode »

| Point de vue | Valeurs ou construction dans le code |
|---|---|
| Choix du titre | À pied, En avion, En vaisseau, Aéroport, Caméra libre. En avion mène aussi aux leçons, aux défis et aux missions. Les entrées supplémentaires donnent accès à la galerie, au réseau, à la photo, à l’éditeur, aux commandes et au banc de mesure. [Titre](../../src/ui/title/activities.ts) |
| Mode vu par F1–F4, TARS et le HUD | `ship, foot, free, photo`. Un avion piloté est dans `ship`. `free` peut recouvrir un vol en cours. `photoOver` garde le mode d’origine. [Transitions](../../src/game/modes.ts) |
| Activité | Vol libre, marche, visite, observation, mission suivie, mission automatique, campagne, scénario libre, défi, exercice de voltige, école en guidé/démo/essai, visionnage, replay, tournage et rendu. Les écoles, objectifs, chronos et scores ont leurs propres cycles. [Titre](../../src/ui/title/activities.ts), [cours](../../src/game/course.ts), [mission automatique](../../src/mission.ts), [Studio](../../src/studio/studio.ts) |
| Salle et poste local | Six règles de partie `free, coop, ffa, teams, race, landing`. Trois rôles de connexion pilote, spectateur, instruments. Les rôles d’une mission coop et les droits des postes de l’équipage ajoutent un niveau. [Parties](../../src/game/match.ts), [protocole](../../src/net/proto.ts), [coopération](../../src/game/coopmissions.ts) |
| Conduite et présentation | Appareil actif, commandes manuelles/assistées, guidage, monture, sujet filmé, panneau ouvert, source du temps et présence en salle peuvent varier pendant la même activité. [Modes](../../src/game/modes.ts), [temps](../../src/game/session.ts), [montures](../../src/mounts.ts) |

## Les lieux que le titre peut préparer directement

| Depuis le titre | Ce qui détermine le départ | Conséquence pour la couverture |
|---|---|---|
| À pied | Terre, Lune ou Mars. Le titre conserve un lieu par monde. Les valeurs d’origine sont Lac Blanc, Apollo 11 et le site de Curiosity. L’heure est locale et la météo proposée concerne la Terre. L’Atlas élargit la sélection. [Marche](../../src/ui/title/foot.ts#L60) | Un lieu par corps pour les règles de temps et de contact. Ajouter sur Terre un relief et un cas de données absentes. Une autre longitude est utile pour l’heure locale. |
| En avion | F-35B ou A320, terrain parmi les sites à piste ou aéroport cherché par code. Le titre déclare piste, finale et croisière, six choix d’heure, météo et quatre fractions de carburant. Le hub sait aussi préparer le parking A320. Les missions peuvent choisir le F-35C. [Départs](../../src/ui/title/plane.ts#L16), [hub](../../src/ui/flighthub.ts), [variantes B/C](../../src/f35/variant.ts) | Couvrir un terrain embarqué dans les données, un terrain résolu tardivement et une recherche introuvable. Chaque départ doit annoncer la variante et le placement obtenus. |
| En vaisseau | Huit destinations proposées : orbites Terre, Lune et Mars, sol lunaire et martien, près de Saturne et les deux côtés du trou de ver. Le chemin « destination » sélectionne le vaisseau puis le place. Le chemin « scène » applique directement la scène avec son appareil. Les choix au sol sont verrouillés pour un appareil incapable de se poser. [Sélection et lancement](../../src/ui/title/ship.ts#L131) | Choisir le même lieu en Ranger et en Endurance. Tester la différence entre choisir une destination pour son vaisseau et choisir une scène qui impose le sien. |
| Aéroport | L’aéroport est le lieu observé. Huit couches de présentation peuvent être commandées séparément : informations du vol, tableau des mouvements, plan, radio, étiquettes, météo, réalisateur et bandes cinéma. [Interface aéroport](../../src/ui/airportui.ts#L75) | Vérifier trafic disponible, retardé ou vide. Masquer un habillage puis reprendre un sujet doit laisser les commandes de retour accessibles. |
| Caméra libre | Les entrées sélectionnent une scène et demandent le mode libre. La galerie générale a déjà des filtres de groupe et une recherche. [Titre](../../src/ui/title/free.ts), [galerie](../../src/ui/scenes.ts#L112) | Vérifier la distinction entre la visite commencée depuis le titre et la même scène appelée directement, en particulier si elle contient un véhicule. |

## Les 97 scènes nommées d’origine

Les 83 entrées directes et les 14 paysages construits depuis les données ont une correspondance dans `PRESET_INFO`. Les sept groupes concernent le dictionnaire initial. Le titre Caméra libre expose six groupes. Une fiche est un point de départ réutilisable. Les lieux libres de l’Atlas et les créations du joueur étendent cet univers. [Presets](../../src/settings.ts#L1115), [métadonnées](../../src/ui/schema.ts#L5225), [paysages](../../src/system/landscapes.ts), [filtre du titre](../../src/ui/title/free.ts#L58)

### Trous noirs (14)

- Kerr a=0.94, near edge-on
- Cinematic: volumetric disk + jet
- Schwarzschild (no spin → no BZ jet)
- Luminet 1979 (bolometric)
- Hot disk (T = 50 000 K, UV-bright AGN)
- EHT: M87* at 230 GHz (20 µas beam)
- Orbiting hot spot (flare, light echoes)
- Face-on (M87*-like hot flow)
- Jet launch (blazar-like, i=20°)
- Jet side view
- Extreme spin a=0.998, edge-on
- Orbiting at r=8 (aberration)
- Falling in (rain frame)
- Lensing grid + shadow guide

### Gargantua et ses mondes (19)

- Interstellar (no shifts)
- Interstellar: along the disk (the film's close pass)
- Interstellar: the Endurance before Gargantua
- Gargantua: the Ranger by the Endurance
- Mann: the tumbling Endurance
- Gargantua system (10⁸ M☉, a* = 0.998)
- Miller: the water world
- Miller: the shallow sea
- Mann: the ice world
- Mann: the glaciers
- Edmunds: the desert world
- Edmunds: the plains
- Miller: Gargantua over the sea
- Mann: Gargantua over the ice
- Edmunds: Gargantua at dusk
- Gargantua system: departure near Saturn
- Companion star close-up
- The star passing Gargantua
- Gargantua under the distant galaxy

### Vols classés « jeu » (4)

- Ranger: approaching Gargantua
- game:interstellar
- game:artemis
- Mission: through the wormhole to the companion star (automatic flight)

### Trou de ver (6)

- Interstellar: wormhole to Gargantua
- Wormhole: our Milky Way from Gargantua's side
- Cinematic: the liquid wormhole
- Wormhole: long throat (images wrapped around it)
- Wormhole: strong lensing (W = 0.43 ρ)
- The mouth before Gargantua (banking flight)

### Terre (21)

- Earth: the Blue Marble
- Earth: sunset from orbit
- Earth: low orbit over the Amazon
- Earth: the night side, Japan's lights
- Earth: the Himalaya from orbit
- Earth: total eclipse over Burgos, 12 Aug 2026
- Earth: the Moon's shadow from orbit, 12 Aug 2026
- Earth: sunset over the Andes
- Earth: full Moon rising over the Andes
- Earth: crescent Moon at dusk over the Alps
- Earth: first quarter over the Andes
- Earth: moonlit night at Uluru
- Earth: the Milky Way over the Atacama
- Earth: a winter afternoon in Brittany
- Earth: Yosemite Valley from Tunnel View
- Earth: Everest at sunset from Kala Patthar
- Earth: Saint-Jean-de-Valériscle, the Cévennes
- Earth: docking to the ISS
- Earth: the Endurance, 800 km up
- Earth: the Lander, 500 km up
- Earth: the Endurance tumbling, 300 km up

### Système solaire (19)

- Moon: Earthrise
- Moon: an afternoon on the plains
- Moon: the terminator from orbit
- Moon: the half Moon from orbit
- Mercury: from orbit
- Mercury: the cratered plains
- Venus: above the clouds
- Mars: from orbit
- Mars: the blue sunset
- Jupiter: from orbit
- Io: Jupiter in the sky
- Europa: Jupiter over the ice
- Jupiter: the auroras from its shadow
- Saturn: the rings from above
- Saturn: backlit
- Titan: the orange haze
- Uranus: from orbit
- Neptune: from orbit
- Pluto: the heart

### Paysages terrestres (14)

- Earth: the Grand Canyon from Hopi Point
- Earth: the Matterhorn from the Riffelsee
- Earth: Mont Blanc from the Lac Blanc
- Earth: the Geirangerfjord from Flydalsjuvet
- Earth: Reine from Reinebringen
- Earth: Kirkjufell over Kirkjufellsfoss
- Earth: Lauterbrunnen and the Staubbach Falls
- Earth: the Cuernos del Paine
- Earth: Fitz Roy above the Laguna de los Tres
- Earth: Mount Fuji across Lake Kawaguchi
- Earth: Moraine Lake and the Valley of the Ten Peaks
- Earth: the dunes of Sossusvlei
- Earth: Monument Valley's Mittens
- Earth: Mount Moran from Oxbow Bend

## Activités et réutilisations

| Catalogue livré | Entrées | Ce que lance le joueur |
|---|---:|---|
| [Briefings de scènes](../../src/game/missions.ts) | 6 | `game:artemis`, `Earth: docking to the ISS`, `Moon: an afternoon on the plains`, `game:interstellar`, `Ranger: approaching Gargantua`, `Mission: through the wormhole to the companion star (automatic flight)`. Ces six fiches réemploient des scènes ci-dessus. |
| [Missions aériennes](../../src/game/airmissions.ts) | 21 | 15 déclarations en propre et 6 [modèles de théâtre](../../src/game/war-templates.ts) inclus dans les 21. |
| [Missions spatiales](../../src/game/spacemissions.ts) | 12 | 5 indépendantes et 7 chapitres. Le contrôleur suit des objectifs ordonnés et un budget éventuel. |
| [Coopérations spatiales](../../src/game/coopmissions.ts) | 2 | `coop-moon`, `coop-rescue`. Les affectations et progrès des rôles composent le résultat d’équipe. |
| [Scénarios avion](../../src/game/scenarios.ts) | 10 | `drones`, `guns`, `dogfight`, `bvr`, `strike`, `war`, `war-airbase`, `alpes-convoi`, `cuers-base`, `fregates`. Ils configurent la situation de jeu. |
| [Défis avion](../../src/game/challenges.ts) | 6 | `machloop`, `rainbow`, `rogers`, `landing`, `vertical`, `aero`. |
| [Défis spatiaux](../../src/game/spacechallenges.ts) | 7 | `dock-clock`, `lunar-pin`, `mars-pin`, `hoverslam`, `entry-corridor`, `rdv-dv`, `endurance-spin`. |
| [Vues d’exception](../../src/game/views.ts) | 13 | 11 missions construites, 2 renvois vers des défis existants. Voir détail ci-dessous. |
| [École avion](../../src/game/lessons.ts) | 18 | `first`, `circuit`, `landing`, `ils`, `case1`, `formation`, `intercept`, `guns` et 10 figures `loop`, `immelmann`, `splitS`, `aileronRoll`, `barrelRoll`, `cuban8`, `inverted`, `highAlpha`, `reversal`, `spin`. Les mêmes figures sont aussi jouables en voltige. [Figures](../../src/game/aerobatics.ts) |
| [École spatiale](../../src/game/spacecourse.ts) | 15 | `attitude`, `holds`, `orbit-basics`, `hohmann`, `plane`, `rendezvous`, `docking`, `entry`, `glide`, `lunar-descent`, `ascent`, `endurance-dock`, `slingshot`, `relativity`, `emergencies`. |
| [Contenu créé ou partagé](../../src/game/missionedit.ts) | ouvert | Éditeur, contenu sauvegardé, lien de mission, vol partagé et invitation de salle. Vérifier la grammaire des objets et les chemins d’import. Un dénombrement des fichiers intégrés ne couvre pas ce contenu. |

### Les missions aériennes, une par une

Types d’objectifs dans l’ordre de déclaration. Un type répété correspond à plusieurs objectifs. Les conditions `after`, rôles, bonus, minuteries et déclencheurs déterminent leur ordre effectif en vol. Le moteur distingue les états en attente, actif, réussi et échoué. Les qualifications sont construites par `qualMission`. [Spécification des objectifs et déclencheurs](../../src/game/mission.ts#L66), [missions](../../src/game/airmissions.ts#L49), [modèles intégrés](../../src/game/war-templates.ts)

| Identifiant | Types d’objectifs |
|---|---|
| `renegade` | identify, escort, land |
| `corsica-strike` | destroy, destroy, destroy, land |
| `ajaccio-escort` | escort, destroy |
| `vip-escort` | escort, destroy |
| `red-air` | destroy, destroy |
| `antiship` | destroy, land |
| `qual-day` | qual |
| `qual-night` | qual |
| `qual-sea` | qual |
| `display` | show |
| `team-strike` | destroy, destroy, destroy |
| `team-2v2` | destroy, destroy |
| `carrier-defence` | destroy, destroy, protect |
| `guerre-med` | destroy, destroy, destroy, destroy, land |
| `cargo-escorte` | escort, destroy |
| `war-convoi` | destroy, destroy |
| `war-cuers` | protect, destroy |
| `war-ravito` | escort, destroy |
| `war-interception` | identify, escort |
| `war-navale` | destroy, land |
| `war-cap` | destroy, destroy, land |

### Les missions spatiales, une par une

La fiche initialise l’appareil, le lieu et la cible. Une fois la préparation faite, le contrôleur évalue le prédicat courant, cumule sa durée et vérifie les budgets avant de publier le résultat. Cette liste indique précisément ce que la condition observe. [Bibliothèque](../../src/game/spacemissions.ts), [évaluation](../../src/controller/spacemission.ts), [prédicats](../../src/game/spacecourse.ts)

| Mission | Appareil au départ | Prédicats successifs |
|---|---|---|
| `artemis-2` | ranger | nodes → soi → soi |
| `iss` | ranger | targetBelow → docked |
| `moon-landing` | lander | altBelow → landed |
| `mars-landing` | lander | altBelow → landed |
| `rescue` | ranger | docked |
| `c1-launch` | ranger | altAbove → peAbove |
| `c2-endurance` | endurance | ringAbove → nodes |
| `c3-wormhole` | ranger | side |
| `c4-miller` | ranger | altBelow → altAbove |
| `c5-mann` | ranger | docked |
| `c6-slingshot` | endurance | kerrBelow → kerrAbove |
| `c7-edmunds` | ranger | landed |

### Les vols « Vues d’exception »

Chaque fiche propose lieu, moment, météo, photographie et défi. Le choix peut donc être un exercice de pilotage même si le nom évoque une galerie passive. [Fabriques et alias](../../src/game/views.ts#L161)

| Fiche | Activité sous-jacente |
|---|---|
| `view-eclipse` | Mission, objectif `eclipse` |
| `view-moonrise` | Mission, objectif `formation` |
| `view-aurora` | Mission, objectif `route` |
| `view-sunset-carrier` | Mission, objectif `land` |
| `view-grand-canyon` | Mission, objectif `route` |
| `view-monument-valley` | Mission, objectif `route` |
| `view-mach-loop` | Défi existant `machloop` |
| `view-star-wars-canyon` | Défi existant `rainbow` |
| `view-fjords` | Mission, objectif `route` |
| `view-himalaya` | Mission, objectif `route` |
| `view-patagonia` | Mission, objectif `route` |
| `view-iceland` | Mission, objectif `route` |
| `view-storm-carrier` | Mission, objectif `land` |

## Commandes et réglages

La déclaration d’aide regroupe 132 lignes en 12 rubriques. Elle produit 114 règles discrètes dans `BINDINGS`. Le registre des axes ajoute 23 affectations maintenues par défaut. Une touche peut figurer dans plusieurs rubriques, une ligne peut documenter plusieurs gestes, et des événements ont leur gestionnaire propre. Ces chiffres mesurent la surface à expliquer. Les additionner donnerait un nombre trompeur de touches physiques. [Aide et construction des règles](../../src/input/keymap.ts), [axes et remappage](../../src/input/bindings.ts), [traitement de Tab](../../src/main.ts#L6089)

| Rubrique du jeu | Lignes d’aide | Règles discrètes produites |
|---|---:|---:|
| Time — every mode | 3 | 4 |
| The sky — our side | 3 | 2 |
| Camera — every mode but on foot | 12 | 7 |
| The free camera (no ship) | 7 | 5 |
| Scene | 6 | 13 |
| Flying a spacecraft (K) — KSP's layout | 41 | 64 |
| The F-35 on a controller (Xbox 360 · Xbox · PlayStation) | 12 | 0 |
| The A320 on a controller (Xbox 360 · Xbox · PlayStation) | 11 | 0 |
| A spacecraft on a controller (Ranger · Lander · Endurance) | 11 | 0 |
| Controller (Xbox · PlayStation) | 9 | 0 |
| Interface | 14 | 18 |
| On foot | 3 | 1 |

Le zéro des rubriques de manette signifie que leurs lignes expliquent des gestes traités par le chemin manette. L’aide spatial documente aussi bien les axes que les modificateurs, amarrage, caméra, marche et menus. Un joueur débutant a besoin du prochain geste pertinent et du geste de retour à tout instant. Le joueur expert a besoin de chercher un geste par effet et de lire son affectation effective.

Le schéma de réglages contient **384 descripteurs déclarés**, répartis en camera (29), scene (19), matter (45), sky (50), physics (17), render (36), game (188). Ce décompte porte sur les entrées de `SCHEMA`. Le menu filtre ce qui est visible selon l’état, dispose de neuf onglets joueur et cherche déjà dans deux ensembles, joueur et laboratoire. Une évolution peut relier « voir un mirage » à une observation préparée, à l’explication de la météo et aux réglages experts correspondants depuis cette recherche existante. [Schéma](../../src/ui/schema.ts), [composition et recherche](../../src/ui/settings/menu.ts#L330)

**Périmètre du relevé.** Inventaire des catalogues nommés ci-dessus dans cette révision. Les systèmes du jeu génèrent aussi des destinations, événements et objectifs à partir d’une date, d’une position, de données externes ou de l’éditeur. Les scènes rendues, les commandes effectivement découvertes et les combinaisons jouables se constatent à l’exécution. Voir [systèmes et preuves](SYSTEMES-ET-PREUVES.md) et [décisions proposées](CONTRE-ANALYSE.md).

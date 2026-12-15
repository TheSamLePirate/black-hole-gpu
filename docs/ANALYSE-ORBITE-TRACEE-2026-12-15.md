# L'orbite tracée : ce qu'elle dessine, ce que le raster sait déjà faire (A4, 15 décembre 2026)

**État : analyse datée.** Le code fait foi. Ce document est le lot A4 de [PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md)
(§0 quinquies). Il sert de base à la décision D12 de Sam : l'orbite (la Terre vue de plus de 100 km) ne passera au raster que si le
raster a toutes ses fonctions, avec une qualité égale ou meilleure, et qu'il est plus rapide.

Sources :

- lecture du code au commit `536a4e643`. Un agent de lecture a dressé l'inventaire. J'en ai revérifié deux points dans le code : le
  seuil de 100 km avec la limite de 70° de latitude (`renderer.ts`, `terrainRasterEligible`), et l'absence d'`auroraLight` dans les
  noyaux raster (`trace.wgsl`, lignes 16586–19830) ;
- les coûts mesurés de l'annexe C de [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md), environnement `orbit` (« Earth: the Himalaya from
  orbit »), sur le M1 Max et kerr-mini ;
- les temps de compilation du parcours A3 (`docs/progress/verification/load-walk-last.json`).

## 1. Ce qu'est aujourd'hui « le raster » près de la Terre

Le raster n'est pas un second moteur. Sous 100 km, les noyaux raster (`shade`, `shadeLite*`, `shadeWater*`, `clouds`) dessinent et
ombrent le sol **à l'intérieur de la pièce de terrain**. Le noyau tracé `main` dessine toujours :

- le ciel, le limbe, le Soleil, la Lune et les étoiles ;
- le sol **au-delà de la pièce** (`system/tracer-kernels.ts`, `trace.wgsl` vers 14344).

La pièce atteint au plus le niveau 6 du cache : 257 nœuds espacés de 2,45 km, soit environ ±314 km autour de la caméra
(`system/terrain-cache-layout.ts`). Or, depuis 400 km, l'horizon est à environ 2 300 km. Passer l'orbite au raster demande donc
d'abord **une géométrie qui couvre tout le disque visible** (un globe maillé, ou une pièce bien plus grande), pas seulement d'abaisser
un seuil.

## 2. Inventaire des fonctions

| Fonction | Tracé (où, porte) | Raster (pixels de la pièce) | Écart |
|---|---|---|---|
| Air, limbe, anneau bleu | `earthNear` → `earthLook`, `earthAir`, table aérienne `apRead` | partagé : le limbe est du ciel, dessiné par `main` ; les pixels raster reçoivent le même air (`liteFinish` → `apRead`) | aucun |
| Réfraction (Soleil aplati, tables) | `airBend`, `refrBend`/`refrLimb` (tables CPU, `refraction.ts`) | partagé : faite dans `main` | aucun |
| Nuages vus d'en haut | `earthClouds` : couche plate du cube, cirrus à 9 km, couches météo `wxCloud`, rideaux de pluie (`HAS_WX`) | même fonction, par la passe `clouds` → `cloudsBuffered` ; sans la passe, couches météo plates seules | égal quand la passe tourne |
| Ombres des nuages au sol | `earthGround` : carte, couches météo, `cloudShadowAt` | `liteSun`, mêmes trois sources | aucun |
| **Aurores** | `earthLookCompose`, porte `HAS_AURORA` (bit 16384), `auroraLight` | **partiel** : le ciel les a (`main`), mais `liteFinish` n'ajoute jamais `auroraLight` | les aurores devant le sol de nuit manqueraient sur les pixels raster |
| **Éclairs** | canal `boltRadiance` (`HAS_WX`), lueur au sol `flashAt` | **partiel** : la lueur au sol oui (`liteLight`), le canal non | le canal manquerait |
| Lumières des villes | `earthGround` : cube `earthNight`, `tileNightLights`, `cityTint`/`cityCanyon` | oui, plus les lampadaires près de la caméra | aucun |
| Exposition au-dessus de l'air | CPU : `space-eye.ts` (40–100 km), `sky-photometry.ts` | même code pour les deux | aucun |
| Terminateur, lumière à travers l'air | `sunThrough`, `skyFlat`, `nightFloor`, `twilightGround` | `liteSky`, `liteLight` | aucun |
| Ombre de la Lune (éclipse) | `sunSeen` sur la lumière directe et rebondie, dans l'air (`earthAir`) | oui (sol et eau) ; l'air est partagé | aucun |
| Reflet du Soleil, couleur de la mer | `seaShade`, `seaKd490` | `shadeWater` (`seaShade`) ; houle côtière et écume en plus, propres au raster | le raster en fait plus |
| Imagerie | `earthCube` (faces KTX2 BC7/ASTC), tuiles `earthImageryAniso`, `surfaceImage` (sous 20–30 km) | `liteMaterial` : même cube et mêmes tuiles, plus les orthophotos | aucun |
| Relief | carte de normales `earthRelief` (ETOPO), marche vraie `earthMarch` près du sol | maillage seulement dans la pièce | hors de la pièce : tracé |
| Neige, calottes polaires | calottes du cube Blue Marble ; `seasonSnow`, limite des neiges | `seasonSnow` | **le raster n'est pas éligible au-delà de 70° de latitude de la caméra** |
| Clair de Lune au sol | `earthMoonlight` | oui | aucun |
| Lueur de l'air (airglow) | seulement comme lumière de nuit au sol (`nightFloor`) ; aucune couche émissive au limbe trouvée | même chose | aucun (et absente des deux) |
| Étoiles, planètes, Lune derrière le limbe | `main` : `realSky`/`starLayer` | partagé ; sous le raster, étoiles projetées et noyau `discs` | aucun |

## 3. Le passage entre tracé et raster

- `earthPipelineNow` rend le réglage `earthPipeline`, « raster » par défaut. Depuis le 15 nov., il n'y a plus de repli automatique
  sur le tracé.
- `terrainRasterEligible` exige `h < 100 000 m` au-dessus de l'ellipsoïde et une latitude de caméra ≤ 70°. Il exige aussi : la vue
  vivante (pas une sonde), la bande visible, le mode physique, pas de polarisation, pas de réglage de débogage, et pas la marche
  sauf `walkRasterOn`.
- **Aucune hystérésis.** C'est une comparaison simple à chaque image. Une orbite basse qui frôle 100 km basculerait d'image en
  image. `rasterHold` garde seulement une vue fixe sur des images raster : ce n'est pas une bande d'altitude.

## 4. Le coût de présence

- **Les noyaux tracés de l'orbite ne portent pas le code du sol proche.** `HAS_SURFACE` (4096) et `HAS_SCENERY` (8192) ne
  s'allument qu'avec leurs systèmes (sous 20–30 km et 12 km). `HAS_TERRAIN_CACHE`/`HAS_TERRAIN_RASTER` valent 0 au-dessus de
  100 km. `strippedBits` retire le code de Gargantua.
- **Le profil raster force `HAS_WX`, `HAS_AURORA` et `HAS_SHADE` dans tous ses noyaux**, et `main` y garde tout `earthNear` →
  `earthGround` pour le sol au-delà de la pièce. Le coût de cette présence n'est **pas mesuré**. Il demanderait un noyau
  `main` compilé sans le sol, comparé sur une vue où la pièce couvre tout l'écran (méthode M1, coût de présence).
- Le marcheur tracé : depuis la décision de Sam du 15 déc. (plus de mode tracé à la surface), il n'est plus à mesurer.

## 5. Ce que cela dit pour D12 et B6

1. **L'orbite au raster est un chantier de géométrie avant d'être un réglage.** Il faut un globe raster qui couvre le disque
   visible, avec les mêmes données (cube, tuiles, nuit, relief), au lieu de la pièce de ±314 km.
2. **Deux fonctions manquent aux noyaux raster** : les aurores devant le sol (`auroraLight` dans `liteFinish`) et le canal des
   éclairs. Les deux existent déjà en WGSL : il s'agit de les appeler, pas de les écrire.
3. **Au-delà de 70° de latitude**, le raster n'est pas éligible aujourd'hui. Une orbite polaire ne pourrait pas rester en raster.
4. **Il faut une hystérésis** autour de 100 km, quelle que soit la suite.
5. Le gain n'est pas établi. Le coût de l'orbite tracée est dans la matrice (annexe C, environnement `orbit`). Le coût d'un
   globe raster ne l'est pas : rien ne permet encore de dire que B6 rendrait des millisecondes. Règle 1 : le gain maximal de B6 est
   le temps du `trace` de l'orbite, moins le coût du globe raster et de ses noyaux.

**Proposition à Sam (Q24)** : garder l'orbite tracée pour l'instant. Ajouter tout de suite, dans B, l'hystérésis et les deux appels
manquants (aurores, éclairs) aux noyaux raster : ils servent aussi sous 100 km. Ne rouvrir B6 qu'avec un prototype de globe raster
mesuré.

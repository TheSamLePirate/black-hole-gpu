// French for the settings, the scenes and the keyboard sheet (keyed by the English: see src/i18n.ts).
export default {
  "Wind at 10 m": "Vent à 10 m",
  "Wind from": "Provenance du vent",
  "Extra gust speed": "Rafales supplémentaires",
  "Low-level wind shear": "Cisaillement près du sol",
  "Turbulence level": "Niveau de turbulence",
  "Surface visibility": "Visibilité au sol",
  "Fog depth": "Épaisseur du brouillard",
  "Precipitation intensity": "Intensité des précipitations",
  "Lightning activity": "Activité électrique",
  "Martian dust": "Poussière martienne",
  "Surface temperature": "Température au sol",
  "Dew point": "Point de rosée",
  "Sea-level pressure": "Pression au niveau de la mer",
  "Layer 1 base": "Couche 1 · base",
  "Layer 1 thickness": "Couche 1 · épaisseur",
  "Layer 1 coverage": "Couche 1 · couverture",
  "Layer 1 optical density": "Couche 1 · densité optique",
  "Layer 2 base": "Couche 2 · base",
  "Layer 2 thickness": "Couche 2 · épaisseur",
  "Layer 2 coverage": "Couche 2 · couverture",
  "Layer 2 optical density": "Couche 2 · densité optique",
  "Layer 3 base": "Couche 3 · base",
  "Layer 3 thickness": "Couche 3 · épaisseur",
  "Layer 3 coverage": "Couche 3 · couverture",
  "Layer 3 optical density": "Couche 3 · densité optique",
  "Local weather": "Météo locale",
  "Custom weather": "Sur mesure",
  "Crepuscular rays": "Rayons crépusculaires",
  "Cloud shadows in the air. 100% uses physical transmission. Higher values deepen the shadowed shafts.":
    "Ombres des nuages dans l’air. À 100 %, la transmission est physique. Au-delà, les zones d’ombre sont accentuées.",
  "Applies to Custom weather. Heights are above local ground. Zero coverage removes a layer.":
    "En mode Sur mesure. Hauteurs au-dessus du sol. Une couverture nulle retire la couche.",
  Cloudy: "Nuageux",
  Overcast: "Couvert",
  Fog: "Brouillard",
  Rain: "Pluie",
  Storm: "Orage",
  "Strong wind": "Vent fort",
  Dust: "Poussière",
  Random: "Aléatoire",
  hPa: "hPa",
  Cumulus: "Cumulus",
  Cumulonimbus: "Cumulonimbus",
  Cirrus: "Cirrus",
  Mammatus: "Mammatus",
  Stratocumulus: "Stratocumulus",
  Performance: "Performance",

  "Terrain raster pilot": "Terrain par triangles (pilote)",
  "Raster depth": "Profondeur du terrain pilote",
  "Raster normals": "Normales du terrain pilote",
  "Raster / scene depth": "Écart de profondeur avec la scène",
  "Raster pilot level": "Niveau du terrain pilote",
  "Inspect one experimental terrain patch made of triangles. Depth, normals or differences from the current scene are overlaid after rendering; physics and optical calculations keep their current path. Requires real terrain near Earth. Disable the terrain cache lookup for a reference comparison. This diagnostic adds work and keeps rendering while enabled.":
    "Inspecte une portion de terrain expérimentale dessinée par triangles. La profondeur, les normales ou les écarts avec la scène actuelle sont affichés après le rendu ; la physique et les calculs optiques conservent leur chemin actuel. Nécessite le relief réel près de la Terre. Désactivez le cache du relief pour comparer avec la référence. Ce diagnostic ajoute du travail et maintient le rendu actif.",
  "Choose the pilot patch: levels 0 to 7 have north-south vertex spacing of about 1.2 m, 2.4 m, 10 m, 38 m, 153 m, 612 m, 2.45 km and 9.78 km. Each patch spans 128 cells, the coarser levels drawn round it as rings out to the 2.45 km one. Also the raster rendering's own patch (level 0 by default: the finest relief near the camera). Coarse levels may not resolve runway edges.":
    "Choisissez la portion pilote : les niveaux 0 à 7 espacent les sommets nord-sud d’environ 1,2 m, 2,4 m, 10 m, 38 m, 153 m, 612 m, 2,45 km et 9,78 km. Chaque portion couvre 128 cellules, les niveaux plus grossiers dessinés autour en anneaux jusqu’à celui de 2,45 km. C’est aussi la portion du rendu raster (niveau 0 par défaut : le relief le plus fin près de la caméra). Les niveaux grossiers peuvent mal représenter les bords des pistes.",
  Traced: "Tracé",
  Native: "Native",
  "Near Earth rendering": "Rendu de la Terre proche",
  "Raster (sharp)": "Raster (net)",
  "Traced (classic)": "Tracé (classique)",
  "How the ground near the camera is drawn. Raster (the default): the relief, the trees and the buildings drawn as triangles, then every pixel they cover shaded on its own — the same ground, air, clouds, sea and scenery, sharp at every pixel; beyond its rings and in the sky, the rays as before. Traced: one ray a block of pixels, the rest rebuilt between them — lighter on a modest GPU, softer. Where the raster cannot be (walking, offline images, probes, relativistic views, a GPU without 22 sampled textures a stage) the image is traced; on a GPU too slow for it even at its lightest, the game goes back to the traced rendering by itself for the session and says so.":
    "Comment le sol près de la caméra est dessiné. Raster (par défaut) : le relief, les arbres et les bâtiments dessinés par triangles, puis chaque pixel qu’ils couvrent ombré pour lui-même — le même sol, l’air, les nuages, la mer et le décor, nets à chaque pixel ; au-delà de ses anneaux et dans le ciel, les rayons comme avant. Tracé : un rayon par bloc de pixels, le reste reconstruit entre eux — plus léger sur un GPU modeste, plus doux. Là où le raster ne peut pas servir (la marche, les images hors ligne, les sondes, les vues relativistes, un GPU sans 22 textures échantillonnées par étage), l’image est tracée ; sur un GPU trop lent même à son réglage le plus léger, le jeu revient de lui-même au rendu tracé pour la session et le signale.",
  "Raster shading": "Ombrage raster",
  "Auto (this device)": "Auto (selon l’appareil)",
  "With the raster rendering, how many of its pixels are shaded each frame: all of them, one in two (a checkerboard), one in each 2 × 2 square, 4 × 2 or 4 × 4 block, the pattern turned each frame. The outlines stay exact at every pixel; a pixel left this frame is rebuilt from its freshly shaded neighbours on the same surface, then refined by the image's history. Fewer shaded pixels: a faster image, a little softer in fast turns. Auto: chosen for this device from its class, then from the frame time measured against the quality's budget (one in two to one in sixteen), with the realtime subsampling on automatic.":
    "Avec le rendu raster, combien de ses pixels sont ombrés à chaque image : tous, un sur deux (un damier), un par carré de 2 × 2, par bloc de 4 × 2 ou de 4 × 4, le motif tournant à chaque image. Les contours restent exacts à chaque pixel ; un pixel laissé dans l’image est reconstruit à partir de ses voisins ombrés à l’instant sur la même surface, puis affiné par l’historique de l’image. Moins de pixels ombrés : une image plus rapide, un peu plus douce dans les virages rapides. Auto : choisi pour cet appareil selon sa classe, puis selon le temps d’image mesuré face au budget de la qualité (d’un sur deux à un sur seize), le sous-échantillonnage du temps réel en automatique.",
  "Raster scale in motion": "Échelle du raster en mouvement",
  "With the raster rendering, the image in motion rendered under the canvas's pixels and upscaled by the display. Fewer pixels to draw and shade: a faster image, a little softer in motion (75 % with one pixel in four shaded: as sharp as the native image at one in eight over the Alps, about 1.5 dB less at Tarifa, 8 to 11 ms faster). With the dynamic resolution on, the most it may use, the governor lowering it further if need be. The camera held, the full scale to refine.":
    "Avec le rendu raster, l’image en mouvement est rendue sous la résolution du canevas puis agrandie à l’affichage. Moins de pixels à dessiner et à ombrer : une image plus rapide, un peu plus douce en mouvement (75 % avec un pixel sur quatre ombré : aussi nette que l’image native à un sur huit sur les Alpes, environ 1,5 dB de moins à Tarifa, 8 à 11 ms plus rapide). Avec la résolution dynamique, le plus qu’elle peut prendre, le régulateur la baissant au besoin. Caméra immobile, l’échelle pleine pour affiner.",
  "83 %": "83 %",
  "67 %": "67 %",
  "Every pixel": "Chaque pixel",
  "One pixel in two": "Un pixel sur deux",
  "One pixel in four": "Un pixel sur quatre",
  "One pixel in eight": "Un pixel sur huit",
  "One pixel in sixteen": "Un pixel sur seize",
  "Terrain raster hints (experimental)": "Indices raster du relief (expérimental)",
  "Draw the terrain patch as triangles first, and start each camera ray's ground search where the patch says it lands: the exact relief is evaluated there and the search is kept as it was wherever the hint does not bracket the ground. Realtime views only; runways, walking, offline images, probes and relativistic views keep the reference march. The patch is one level (see the pilot level) and covers about 20 km at level 2. Needs real terrain and a GPU with 22 sampled textures per stage; compare image and frame time before keeping it.":
    "Dessine d’abord la portion de terrain par triangles et commence la recherche du sol de chaque rayon de caméra là où la portion dit qu’il tombe : le relief exact y est évalué, et la recherche reste ce qu’elle était partout où l’indice n’encadre pas le sol. Vues en temps réel seulement ; pistes, marche, images hors ligne, sondes et vues relativistes gardent la marche de référence. La portion est d’un seul niveau (voir le niveau pilote) et couvre environ 20 km au niveau 2. Nécessite le relief réel et un GPU à 22 textures échantillonnées par étage ; comparez l’image et le temps de rendu avant de la garder.",
  "Aerial photographs (France, Switzerland)": "Photographies aériennes (France, Suisse)",
  "Ground detail": "Détail du sol",
  "Near the ground, the photographs' texture carried below their own pixel: five scanned materials (grass, soil, gravel, rock, asphalt; ambientCG, CC0) at three scales — 4 m, 32 m, 512 m —, chosen by the photograph's colour, their light and shade only — the photograph's own hue and mean kept —, their relief in the lighting; faded out as they pass under a pixel.":
    "Près du sol, la texture des photographies prolongée sous leur propre pixel : cinq matériaux scannés (herbe, terre, gravier, roche, asphalte ; ambientCG, CC0) à trois échelles — 4 m, 32 m, 512 m —, choisis d'après la couleur de la photographie, dont seuls la lumière et l'ombre s'ajoutent — la teinte et la moyenne de la photographie gardées —, leur relief dans l'éclairage ; estompés quand ils passent sous un pixel.",
  "Street lamps": "Lampadaires",
  "In towns, lamps along the streets — the main roads' on alternate sides, every 28 to 36 m by the road's kind, where buildings stand about them: plausible places, not the real ones —, out to 1.5 km. At night in a lit town their heads glow and their light lies in pools on the streets and pavements under them, in place of an even wash along the streets; farther, the even wash as before.":
    "En ville, des lampadaires le long des rues — en quinconce sur les grands axes, tous les 28 à 36 m selon la route, là où des bâtiments les entourent : des emplacements plausibles, pas les vrais —, jusqu'à 1,5 km. La nuit, dans une ville éclairée, leurs têtes brillent et leur lumière forme des flaques sur la chaussée et les trottoirs, au lieu d'un éclairage uniforme le long des rues ; plus loin, l'éclairage uniforme comme avant.",
  "Low cover from the air (prototype)": "Couvert bas vu d'en l'air (prototype)",
  "Low over the Earth (under 300 m: taxiing, taking off, on final, flying low), grass tufts, bushes and reed clumps standing on the ground out to 240 m where WorldCover says something grows — many tufts and a bush now and then on a meadow or an airfield's grass, bushes on heath and scrub, reeds in wetlands —, coloured from the satellite's image, none on roads, runways, water or buildings: the ground's speed felt past the grass's 30 m. Needs the terrain and the world scenery.":
    "Près de la Terre (sous 300 m : au roulage, au décollage, en finale, en vol rasant), des touffes d'herbe, des buissons et des massifs de roseaux posés sur le sol jusqu'à 240 m, là où WorldCover dit que quelque chose pousse — beaucoup de touffes et un buisson de temps en temps sur un pré ou l'herbe d'un aérodrome, des buissons sur la lande et les broussailles, des roseaux dans les zones humides —, colorés d'après l'image satellite, aucun sur les routes, les pistes, l'eau ou les bâtiments : la vitesse du sol perçue au-delà des 30 m du gazon. Nécessite le relief et le décor du monde.",
  "Shadows lifted from the photographs (prototype)": "Ombres retirées des photographies (prototype)",
  "A prototype: over France, the IGN's finest aerial photographs (0.4–0.8 m a pixel) cleared of the shadows the trees and buildings cast when they were taken, so that only the game's own Sun casts them. Each photograph's Sun is found from the shadows the LiDAR's canopy (trees and buildings measured) would cast; the shaded ground is brightened to its sunlit neighbour's level, roofs and treetops untouched. Each photograph shows as it comes, then relit a moment later; one more request to the Géoplateforme each. Where the LiDAR has not flown, or the photograph's Sun is not found, the photograph as it is. Requires the aerial photographs.":
    "Un prototype : en France, les photographies aériennes les plus fines de l'IGN (0,4 à 0,8 m par pixel) débarrassées des ombres que les arbres et les bâtiments portaient lors de la prise de vue, pour que seul le Soleil du jeu en porte. Le Soleil de chaque photographie est retrouvé à partir des ombres que porterait la canopée du LiDAR (arbres et bâtiments mesurés) ; le sol ombragé est éclairci au niveau de son voisin au soleil, sans toucher aux toits ni à la cime des arbres. Chaque photographie s'affiche telle qu'elle arrive, puis un instant plus tard relevée ; une requête de plus à la Géoplateforme pour chacune. Là où le LiDAR n'est pas passé, ou si le Soleil de la photographie n'est pas retrouvé, la photographie telle quelle. Nécessite les photographies aériennes.",
  "National surveys (France, Switzerland)": "Relevés nationaux (France, Suisse)",
  "Far silhouettes (France)": "Silhouettes lointaines (France)",
  "Overture buildings (outside France)": "Bâtiments Overture (hors de France)",
  "Outside France, the world scenery's buildings near the camera (within about 1.8 km of the scene's centre) from Overture Maps instead of OpenStreetMap's tiles: OpenStreetMap's own buildings joined with the footprints Microsoft's and Google's machine learning found where nobody mapped them, and, where they are mapped, their roofs' shapes, heights, colours and materials, their facades' colours and materials, and the parts of the buildings that have them (a nave, a spire, a tower's setbacks). Overture Maps Foundation, ODbL with OpenStreetMap's. Its tiles weigh three to ten times OpenFreeMap's: a few megabytes a scene, kept in the tiles' cache and in the offline zones. Off: OpenStreetMap's buildings everywhere, as before.":
    "Hors de France, les bâtiments de la scène près de la caméra (à 1,8 km environ du centre de la scène) viennent d’Overture Maps au lieu des tuiles d’OpenStreetMap : les bâtiments d’OpenStreetMap, avec les emprises que l’apprentissage automatique de Microsoft et de Google a trouvées là où personne ne les a cartographiées, et, là où ils le sont, la forme, la hauteur, la couleur et le matériau de leurs toits, la couleur et le matériau de leurs façades, et les parties des bâtiments qui en ont (une nef, une flèche, les retraits d’une tour). Overture Maps Foundation, ODbL avec celle d’OpenStreetMap. Ses tuiles pèsent trois à dix fois celles d’OpenFreeMap : quelques mégaoctets par scène, gardés dans le cache des tuiles et dans les zones hors ligne. Désactivé : les bâtiments d’OpenStreetMap partout, comme avant.",
  "Over metropolitan France and Corsica, with the IGN survey on, the far ground's levels (beyond about 3 km) carry the IGN's surface model less its ground (the LiDAR HD's, RGE ALTI's in its gaps): Paris's towers, the cities' roofs and the forests' tops stand on the horizon, where the world scenery's buildings and trees end. Each texel keeps the highest of four samples, so a tower is not averaged away. The near ground stays bare under the scenery's own buildings and trees. About 1 MB more per far tile.":
    "Sur la France métropolitaine et la Corse, avec le relevé IGN, les niveaux lointains du sol (au-delà de 3 km environ) portent le modèle de surface de l’IGN moins son sol (celui du LiDAR HD, celui de la RGE ALTI dans ses trous) : les tours de Paris, les toits des villes et la cime des forêts se dressent à l’horizon, là où s’arrêtent les bâtiments et les arbres de la scène. Chaque texel garde le plus haut de quatre échantillons : une tour n’est pas noyée dans la moyenne. Le sol proche reste nu sous les bâtiments et les arbres de la scène. Environ 1 Mo de plus par tuile lointaine.",
  "Over metropolitan France and Corsica, the IGN's relief (RGE ALTI, 1 m; the LiDAR HD's terrain, 0.5 m, where flown — Géoplateforme, Licence Ouverte 2.0) instead of the satellite radar's 30 m, and three levels finer near the ground (3 m down to 0.8 m): banks, embankments, cliffs and terraces where they are, the drawn detail left out where the survey says better. The world scenery's trees too: where the LiDAR's canopy height model stands 2 m or more — hedges, woods' edges, clearings where they are —, each as tall as measured; the buildings from the BD TOPO, their footprints and measured heights (OSM's roads and water kept); their feet on the IGN's ground. Where the IGN has none (at sea, abroad), the global data. Over Switzerland and Liechtenstein, swisstopo's swissALTI3D (0.5 m, through its terrain service's meshes, 2 m and finer near the ground) instead, under the scenery's trees and buildings too — their canopy and footprints the land cover's and OSM's there. Requires real terrain.":
    "Sur la France métropolitaine et la Corse, le relief de l’IGN (RGE ALTI, 1 m ; le modèle de terrain du LiDAR HD, 0,5 m, là où il a été levé — Géoplateforme, Licence Ouverte 2.0) au lieu des 30 m du radar satellite, et trois niveaux plus fins près du sol (de 3 m à 0,8 m) : berges, remblais, falaises et terrasses là où ils sont, le détail dessiné écarté là où le relevé dit mieux. Les arbres de la scène mondiale aussi : là où le modèle de hauteur de canopée du LiDAR dépasse 2 m — haies, lisières, clairières à leur place —, chacun à la hauteur mesurée ; les bâtiments de la BD TOPO, leurs emprises et hauteurs mesurées (les routes et l’eau d’OSM gardées) ; leurs pieds sur le sol de l’IGN. Là où l’IGN n’en a pas (en mer, à l’étranger), les données mondiales. Sur la Suisse et le Liechtenstein, swissALTI3D de swisstopo (0,5 m, par les maillages de son service de terrain, 2 m et plus fin près du sol) à la place, sous les arbres et les bâtiments de la scène aussi — leur canopée et leurs emprises y restent celles de la couverture du sol et d’OSM. Nécessite le relief réel.",
  "Over metropolitan France and Corsica, the IGN's aerial photographs (BD ORTHO, 20–50 cm; Géoplateforme, Licence Ouverte 2.0) streamed in near the camera, finer than the satellite's imagery: 0.8 m a pixel down to 0.2 m on four levels, their colours graded to the rest of the Earth. The relief is unchanged. Where the IGN has none (at sea, abroad), the satellite's imagery. Over Switzerland and Liechtenstein, swisstopo's SWISSIMAGE (10–25 cm; geo.admin.ch, free geodata) the same way, graded so too. Requires real terrain.":
    "Sur la France métropolitaine et la Corse, les photographies aériennes de l’IGN (BD ORTHO, 20–50 cm ; Géoplateforme, Licence Ouverte 2.0) chargées près de la caméra, plus fines que l’imagerie satellite : de 0,8 m à 0,2 m par pixel sur quatre niveaux, leurs couleurs accordées au reste de la Terre. Le relief est inchangé. Là où l’IGN n’en a pas (en mer, à l’étranger), l’imagerie satellite. Sur la Suisse et le Liechtenstein, SWISSIMAGE de swisstopo (10–25 cm ; geo.admin.ch, géodonnées libres) de même, accordée de même. Nécessite le relief réel.",
  "Terrain cache (experimental)": "Cache du relief (expérimental)",
  "Prepare filtered terrain heights on the GPU and reuse them while flying. Experimental: compare image quality and frame time before enabling permanently. Runways, walking, offline images and relativistic views keep the reference terrain. Requires real terrain.":
    "Prépare les hauteurs filtrées du relief sur le GPU et les réutilise en vol. Expérimental : comparez l’image et le temps de rendu avant une activation permanente. Les pistes, la marche, les images hors ligne et les vues relativistes conservent le relief de référence. Nécessite le relief réel.",
  "Local source unavailable": "Source locale indisponible",
  Centre: "Centrer",
  "Walking speed": "Vitesse de marche",
  "How fast the astronaut walks, in metres a second (1.4 by default, a brisk walk). The steps quicken with the pace; the stride stays that of the walking clip, so a much faster walk can slide the feet.":
    "Vitesse de l'astronaute à la marche, en mètres par seconde (1,4 par défaut, une marche soutenue). Les pas s'accélèrent avec l'allure ; l'enjambée reste celle du cycle de marche, donc une marche beaucoup plus rapide peut faire glisser les pieds.",
  "Running speed": "Vitesse de course",
  "How fast the astronaut runs, held Shift, in metres a second (4 by default).":
    "Vitesse de l'astronaute en course, Maj maintenu, en mètres par seconde (4 par défaut).",
  "Jump speed": "Vitesse de saut",
  "The speed the astronaut leaves the ground with, in metres a second (3.6 by default). The height reached follows the local gravity: the Moon's jump is six times the Earth's at the same speed.":
    "Vitesse de décollage de l'astronaute, en mètres par seconde (3,6 par défaut). La hauteur atteinte suit la gravité locale : à vitesse égale, le saut sur la Lune va six fois plus haut que sur la Terre.",
  "Camera distance on foot": "Distance de la caméra à pied",
  "How far the camera stands behind the astronaut when it starts walking, in metres (4.5 by default). The mouse wheel changes it while walking; a wall or the ground brings it closer.":
    "Distance de la caméra derrière l'astronaute au début de la marche, en mètres (4,5 par défaut). La molette la modifie à pied ; un mur ou le sol la rapproche.",
  "Grass density": "Densité de l'herbe",
  "Share of the blades drawn, from a quarter to all of them (about 180 a square metre near the astronaut in a meadow, thinned and widened with the distance). Fewer blades run faster on a weak GPU; the change shows at the next frame.":
    "Part des brins dessinés, d’un quart à tous (environ 180 par mètre carré près de l’astronaute dans une prairie, éclaircis et élargis avec la distance). Moins de brins vont plus vite sur un GPU modeste ; le changement se voit à l’image suivante.",
  "Grass reach": "Portée de l'herbe",
  "How far from the astronaut the vegetation is drawn, in metres: the blades sink into the ground over its last 4 m. A shorter reach costs less; beyond it the satellite's ground carries on.":
    "Jusqu’où la végétation est dessinée autour de l’astronaute, en mètres : les brins s’enfoncent dans le sol sur les 4 derniers mètres. Une portée plus courte coûte moins ; au-delà, le sol satellite prend le relais.",
  "Grass sway": "Balancement de l'herbe",
  "How much the vegetation leans and shivers in the weather's wind: 0 keeps it still, 1 is the wind as it blows, 2 doubles it. The astronaut's push and footprints stay.":
    "L’inclinaison et le frémissement de la végétation dans le vent de la météo : 0 la garde immobile, 1 suit le vent tel qu’il souffle, 2 le double. La poussée et les traces de l’astronaute restent.",
  "3D tree distance": "Distance des arbres 3D",
  "How far around the camera full 3D ProcThreeTree trees are drawn on Edmunds before smoothly crossfading into multi-view botanical impostors.":
    "Jusqu’où, autour de la caméra, les arbres ProcThreeTree sont dessinés en 3D complète sur Edmunds avant de se fondre doucement en imposteurs botaniques multivues.",
  "High-detail tree LOD": "Arbres en haut détail",
  "Distance up to which Edmunds trees use their highest-detail Hero 3D mesh (LOD 0) before switching to Mid 3D geometry (LOD 1).":
    "Distance jusqu’à laquelle les arbres d’Edmunds gardent leur maillage 3D le plus détaillé (LOD 0, « Hero ») avant de passer à la géométrie intermédiaire (LOD 1).",
  "Far forest distance": "Distance de la forêt lointaine",
  "Horizon distance in kilometres up to which relightable botanical forest impostors cover Edmunds' valleys and mountainsides.":
    "Distance jusqu’à l’horizon, en kilomètres, sur laquelle les imposteurs botaniques de la forêt, éclairés comme le sol, couvrent les vallées et les versants d’Edmunds.",
  km: "km",
  "Forest density": "Densité de la forêt",
  "Multiplier on Edmunds' 3D forest, understory and far canopy density: higher values pack more trees, lower values boost frame rate.":
    "Multiplicateur de la densité de la forêt 3D d’Edmunds, de son sous-bois et de sa canopée lointaine : plus haut, davantage d’arbres ; plus bas, une meilleure cadence d’images.",
  "Grass on foot": "Herbe à pied",
  "The living ground on foot on Earth: every blade made on the GPU each frame where WorldCover says something grows — meadows with flowers and seed heads, crops in rows with their ears, reeds in wetlands, tufts on scrub and bare ground, a forest floor, moss — coloured by the satellite's image, bare on roads, buildings, water and runways. The weather's wind travels over it, the astronaut pushes it aside and leaves footprints that rise again; lit like the suit, with the trees', the vessel's and the astronaut's shadows. Needs the terrain and the world scenery; nothing runs in flight.":
    "Le sol vivant à pied sur Terre : chaque brin créé sur le GPU à chaque image là où WorldCover dit que quelque chose pousse — prairies fleuries avec leurs épillets, cultures en rangs avec leurs épis, roseaux des zones humides, touffes sur la garrigue et les sols nus, sous-bois, mousse —, teinté par l’image satellite, nu sur les routes, les bâtiments, l’eau et les pistes. Le vent de la météo le parcourt, l’astronaute l’écarte et y laisse des traces de pas qui se relèvent ; éclairé comme la combinaison, avec les ombres des arbres, du vaisseau et de l’astronaute. Demande le relief et le décor mondial ; rien ne tourne en vol.",
  "Disembark / board a landed craft (on foot: approach its access); looking at another player's: take yours back":
    "Sortir / entrer dans un vaisseau posé (à pied : approcher son accès) ; en suivant un autre joueur : reprendre le vôtre",
  "On foot": "À pied",
  "W A S D · Shift": "W A S D · Maj",
  "Walk relative to the camera · run (remappable free-camera movement keys)":
    "Marcher par rapport à la caméra · courir (touches de caméra libre configurables)",
  "Jump with the local gravity": "Sauter avec la gravité locale",
  "Drag · wheel": "Glisser · molette",
  "Orbit the character · camera distance": "Tourner autour du personnage · distance de la caméra",
  "World scenery": "Décor mondial",
  "Scenery shadows": "Ombres du décor",
  "Real forests and OSM buildings, roads, railways, rivers, lakes, paved airfields and 3D bridges through OpenFreeMap. Every tree of a world-fixed 7 m grid where WorldCover says trees grow — its kind from the climate (broadleaf, spruce, pine, palm, poplar, shrubs), its crown carved into leaf clumps near, with dappled shade — no limit on their number. Balanced: 2 km, 5,000 buildings, 16,000 surface features and 128 bridges; high: 3 km, 8,000 buildings, 24,000 surface features and 256 bridges. Shared 16 MiB GPU budget; worker preparation. Streamed below 12 km, between 84° S and 84° N. Enable terrain for volumes and networks. Building heights, road widths and bridge elevation/supports can be estimated. Source tiles simplify OSM and do not expose every tag. © ESA WorldCover / modified Copernicus Sentinel data (2021), CC BY 4.0. © OpenMapTiles, OpenStreetMap (ODbL), OpenFreeMap. High by default; on a modest device (a phone, a tablet, an integrated GPU) with the realtime subsampling on automatic, balanced.":
    "Forêts réelles et bâtiments, routes, voies ferrées, rivières, lacs, aérodromes revêtus et ponts 3D OSM via OpenFreeMap. Chaque arbre d'une grille fixe de 7 m, là où WorldCover dit que des arbres poussent — son espèce selon le climat (feuillus, épicéas, pins, palmiers, peupliers, arbustes), sa couronne creusée en touffes de feuilles de près, avec une ombre tachetée — sans limite de nombre. Équilibré : 2 km, 5 000 bâtiments, 16 000 éléments de surface et 128 ponts ; élevé : 3 km, 8 000 bâtiments, 24 000 éléments de surface et 256 ponts. Budget GPU partagé de 16 Mio ; préparation dans un worker. Chargé sous 12 km d'altitude, entre 84° S et 84° N. Activez le relief pour les volumes et les réseaux. Les hauteurs des bâtiments, largeurs des routes et l'élévation/les appuis des ponts peuvent être estimés. Les tuiles sources simplifient OSM et n'exposent pas toutes les balises. © ESA WorldCover / données Copernicus Sentinel modifiées (2021), CC BY 4.0. © OpenMapTiles, OpenStreetMap (ODbL), OpenFreeMap. Élevé par défaut ; sur un appareil modeste (un téléphone, une tablette, un GPU intégré), le sous-échantillonnage du temps réel en automatique : équilibré.",
  "Trees, buildings and bridges cast shadows on the terrain and each other. One occlusion ray samples the finite solar disc; temporal accumulation softens the penumbra. Skylight remains in shadow. Balanced: receivers within 1.2 km and rays up to 500 m; high: 2 km and 900 m. Fades at the limit to bound GPU cost. Requires world scenery and terrain.":
    "Arbres, bâtiments et ponts projettent leurs ombres sur le terrain et entre eux. Un rayon d’occlusion échantillonne le disque solaire ; l’accumulation temporelle adoucit la pénombre. La lumière du ciel reste présente dans l’ombre. Équilibré : surfaces à moins de 1,2 km et rayons jusqu’à 500 m ; haut : 2 km et 900 m. Atténuation en limite pour borner le coût GPU. Nécessite le décor mondial et le terrain.",
  Camera: "Caméra",
  Scene: "Scène",
  Matter: "Matière",
  Sky: "Ciel",
  Physics: "Physique",
  Render: "Rendu",
  Game: "Jeu",
  Placement: "Placement",
  "Where the camera stands — none of them moves it when chosen. Around: drag turns around the target, right-drag offsets the view, the wheel sets the distance. Follow: moves with the target. Free: flies, carried by the nearest world (with gravity on: falling freely, B). Tripod: stands on the nearest world, turning with it. V cycles them (the ship: its views); the camera panel (the toolbar's camera button) has them all.":
    "Où se tient la caméra — aucun choix ne la déplace. Autour : glisser tourne autour de la cible, glisser-droit décale la vue, la molette règle la distance. Suivre : se déplace avec la cible. Libre : vole, entraînée par le monde le plus proche (gravité activée : en chute libre, B). Trépied : posée sur le monde le plus proche, tourne avec lui. V les fait défiler (le vaisseau : ses vues) ; le panneau caméra (le bouton caméra de la barre d'outils) les propose toutes.",
  View: "Vue",
  Around: "Autour",
  "Circles the target: drag turns about it, the wheel sets the distance; the view keeps it (its lensed, light-delayed image)":
    "Tourne autour de la cible : glisser pivote autour d'elle, la molette règle la distance ; la vue la garde (son image lentillée, retardée par la lumière)",
  Follow: "Suivre",
  "The camera moves with the target (a planet, a moon): drag looks around, the keys move it":
    "La caméra se déplace avec la cible (une planète, une lune) : glisser regarde autour, les touches la déplacent",
  Free: "Libre",
  "Drag turns the camera about itself; the keys fly it, carried by the nearest body":
    "Glisser fait pivoter la caméra sur elle-même ; les touches la font voler, entraînée par le corps le plus proche",
  Tripod: "Trépied",
  "Fixed on the nearest body, turning with it (aimed at the target, or its view fixed to the ground: a time-lapse)":
    "Fixée sur le corps le plus proche, tournant avec lui (pointée sur la cible, ou la vue fixée au sol : un accéléré)",
  "Look at the target": "Regarder la cible",
  "The view locked on the target wherever the camera goes — free, following, falling, on the ship's mounts (the look turns on its mount) or outside it (around the ship: behind it on the target's line). A drag sets where the target sits in the view. Around the target the view is always on it. Shortcut: C.":
    "La vue verrouillée sur la cible où que la caméra aille — libre, en suivi, en chute, sur les supports du vaisseau (le regard pivote sur son support) ou à l'extérieur (autour du vaisseau : derrière lui, dans l'axe de la cible). Glisser place la cible dans la vue. Autour de la cible, la vue reste toujours sur elle. Raccourci : C.",
  Telescope: "Télescope",
  "A long lens: fields down to 0.02° (a 70 m focal length on a 35 mm frame), the view held on the target, the wheel its eased zoom, a reticle with the angular scale, the target's apparent diameter and distance. It sees the wormhole from the Earth — and, zoomed in, the other universe through it. Shortcut: Y.":
    "Un long objectif : champs jusqu'à 0.02° (une focale de 70 m en format 35 mm), la vue tenue sur la cible, la molette pour un zoom adouci, un réticule avec l'échelle angulaire, le diamètre apparent et la distance de la cible. Il voit le trou de ver depuis la Terre — et, en zoomant, l'autre univers à travers lui. Raccourci : Y.",
  Target: "Cible",
  "The body the camera orbits and aims at (Tab cycles, a click on its image selects it — even a lensed secondary image). Orbiting the star follows it along its orbit, co-moving: the camera takes the star's velocity, so the star shows no Doppler shift.":
    "Le corps autour duquel la caméra orbite et qu'elle vise (Tab les fait défiler, un clic sur son image le sélectionne — même une image secondaire lentillée). En orbite autour de l'étoile, la caméra la suit sur son orbite, co-mobile : elle prend la vitesse de l'étoile, qui ne montre donc aucun décalage Doppler.",
  Gargantua: "Gargantua",
  "The black hole": "Le trou noir",
  Star: "Étoile",
  "The companion star: the camera rides with it (co-moving) while time runs":
    "L'étoile compagne : la caméra voyage avec elle (co-mobile) pendant que le temps s'écoule",
  Wormhole: "Trou de ver",
  "The wormhole's mouth (from the other side, it stands for every body beyond it)":
    "L'embouchure du trou de ver (depuis l'autre côté, elle représente tous les corps au-delà)",
  "Centre of mass": "Centre de masse",
  "Gargantua and the star orbit it (when the star has a mass): the camera stays at rest in its frame":
    "Gargantua et l'étoile orbitent autour (quand l'étoile a une masse) : la caméra reste au repos dans son référentiel",
  Miller: "Miller",
  "Gargantua system: the ocean planet at r = 10 M": "Système Gargantua : la planète océan à r = 10 M",
  Mann: "Mann",
  "Gargantua system: the ice planet at r = 40 M": "Système Gargantua : la planète de glace à r = 40 M",
  "Edmunds' star": "Étoile d'Edmunds",
  "Gargantua system: the K2 dwarf at 2 000 AU": "Système Gargantua : la naine K2 à 2 000 ua",
  Edmunds: "Edmunds",
  "Gargantua system: the rocky planet around the K2 star": "Système Gargantua : la planète rocheuse autour de l'étoile K2",
  Sun: "Soleil",
  "Our universe (the solar system, beyond our end of the wormhole)":
    "Notre univers (le Système solaire, au-delà de notre extrémité du trou de ver)",
  Mercury: "Mercure",
  Venus: "Vénus",
  Earth: "Terre",
  Moon: "Lune",
  Mars: "Mars",
  Phobos: "Phobos",
  Deimos: "Déimos",
  Ceres: "Cérès",
  Jupiter: "Jupiter",
  Io: "Io",
  Europa: "Europe",
  Ganymede: "Ganymède",
  Callisto: "Callisto",
  Saturn: "Saturne",
  Mimas: "Mimas",
  Enceladus: "Encelade",
  Tethys: "Téthys",
  Dione: "Dioné",
  Rhea: "Rhéa",
  Titan: "Titan",
  Iapetus: "Japet",
  Uranus: "Uranus",
  Neptune: "Neptune",
  Triton: "Triton",
  Pluto: "Pluton",
  Charon: "Charon",
  ISS: "ISS",
  "The International Space Station, on its real orbit around the Earth":
    "La Station spatiale internationale, sur son orbite réelle autour de la Terre",
  Ranger: "Ranger",
  "The Ranger (when another craft is flown)": "Le Ranger (quand un autre engin est piloté)",
  Lander: "Lander",
  "The Lander (when another craft is flown): 500 km up at the start":
    "Le Lander (quand un autre engin est piloté) : à 500 km d'altitude au départ",
  Endurance: "Endurance",
  "The Endurance (when another craft is flown): 800 km up at the start":
    "L'Endurance (quand un autre engin est piloté) : à 800 km d'altitude au départ",
  "F-35": "F-35",
  "F-35B": "F-35B",
  "The F-35 (when another craft is flown): where it was left": "Le F-35 (quand un autre engin est piloté) : là où on l'a laissé",
  "Field of view": "Champ de vision",
  "Vertical field of view, in the observer's rest frame: 45° is a 29 mm lens on a 35 mm frame, 1° a 1.4 m telephoto, 0.02° the telescope's narrowest (Alt + wheel; the telescope's wheel).":
    "Champ de vision vertical, dans le référentiel propre de l'observateur : 45° correspond à un 29 mm en format 35 mm, 1° à un téléobjectif de 1.4 m, 0.02° au plus étroit du télescope (Alt + molette ; la molette du télescope).",
  Lens: "Objectif",
  "Depth of field": "Profondeur de champ",
  "A thin lens: what is nearer or farther than the focus is blurred by its circle of confusion, from the depth each ray reached before what it shows became opaque (the Ranger stays sharp). Autofocus on the image's centre, or a set distance.":
    "Une lentille mince : ce qui est plus proche ou plus loin que la mise au point est flouté selon son cercle de confusion, d'après la profondeur atteinte par chaque rayon avant que ce qu'il montre ne devienne opaque (le Ranger reste net). Mise au point automatique au centre de l'image, ou distance fixe.",
  Aperture: "Ouverture",
  "The largest blur (the sky's, when focused near), in units of 3 % of the image's height; twice that for what is much nearer than the focus.":
    "Le flou maximal (celui du ciel, avec une mise au point proche), en unités de 3 % de la hauteur de l'image ; le double pour ce qui est bien plus proche que la mise au point.",
  Focus: "Mise au point",
  "Focus distance along the rays (0: autofocus on the depth at the image's centre).":
    "Distance de mise au point le long des rayons (0 : mise au point automatique sur la profondeur au centre de l'image).",
  "Lens flare": "Reflets d'objectif",
  "A camera's flare, as in the film: what burns out beyond white is reflected between the lens elements — tinted ghosts mirrored through the image's centre, and a halo ring, violet at its edge.":
    "Les reflets d'une caméra, comme dans le film : ce qui sature au-delà du blanc se réfléchit entre les lentilles — des fantômes teintés renvoyés en miroir par le centre de l'image, et un anneau de halo, violet sur son bord.",
  "Time runs": "Le temps s'écoule",
  "The scene's time runs: the bodies orbit, the gas flows, the ship flies, the cinematics move. Paused, nothing the time drives changes and the image refines. Every mode; Space, or the time bar.":
    "Le temps de la scène s'écoule : les corps orbitent, le gaz s'écoule, le vaisseau vole, les cinématiques avancent. En pause, rien de ce que le temps anime ne change et l'image s'affine. Tous les modes ; Espace, ou la barre de temps.",
  Time: "Temps",
  "Time warp": "Accélération du temps",
  "Scene time per real second, in units of GM/c³ (≈ 8 min at 10⁸ M☉, 9 h for M87*): the time bar shows it as a multiple of real time. , and . step along the ladder, / is real time; beyond 500 M/s the ship rides on rails.":
    "Temps de la scène par seconde réelle, en unités de GM/c³ (≈ 8 min à 10⁸ M☉, 9 h pour M87*) : la barre de temps l'affiche en multiple du temps réel. , et . parcourent l'échelle, / revient au temps réel ; au-delà de 500 M/s le vaisseau suit des rails.",
  Motion: "Mouvement",
  "Velocity of the camera relative to the local zero-angular-momentum observer. Moving observers see relativistic aberration (the sky crowds forward) and Doppler shifts.":
    "Vitesse de la caméra par rapport à l'observateur local à moment cinétique nul. Les observateurs en mouvement voient l'aberration relativiste (le ciel se resserre vers l'avant) et les décalages Doppler.",
  "Observer motion": "Mouvement de l'observateur",
  "Static (ZAMO)": "Statique (ZAMO)",
  "Zero-angular-momentum observer: at rest relative to the dragged space":
    "Observateur à moment cinétique nul : au repos par rapport à l'espace entraîné",
  "Circular orbit": "Orbite circulaire",
  "Keplerian orbit: strong aberration and Doppler of the whole sky": "Orbite képlérienne : forte aberration et Doppler sur tout le ciel",
  "Free fall (rain frame)": "Chute libre (référentiel de pluie)",
  "Falling from rest at infinity, γ = 1/α": "Chute depuis le repos à l'infini, γ = 1/α",
  "Boost along view": "Boost selon la visée",
  "Arbitrary speed β in the viewing direction": "Vitesse β quelconque dans la direction de visée",
  "Free fall (gravity)": "Chute libre (gravité)",
  "The camera follows its own geodesic (Gravity button, B)": "La caméra suit sa propre géodésique (bouton Gravité, B)",
  "Co-moving with the star": "Co-mobile avec l'étoile",
  "Rigid rotation with the star's orbital Ω (set when orbiting the star)":
    "Rotation rigide à la vitesse orbitale Ω de l'étoile (activée en orbite autour de l'étoile)",
  "At rest (centre of mass)": "Au repos (centre de masse)",
  "At rest in the frame of the centre of mass, in which Gargantua moves (set in free rotation or when orbiting the centre of mass)":
    "Au repos dans le référentiel du centre de masse, où Gargantua est en mouvement (activé en rotation libre ou en orbite autour du centre de masse)",
  "Boost β": "Boost β",
  "Speed of the camera along the viewing direction as a fraction of c.":
    "Vitesse de la caméra selon la direction de visée, en fraction de c.",
  "Velocity: radial": "Vitesse : radiale",
  "The camera's (the ship's) velocity relative to the local static observer, along r̂ (our side: the rep frame's axes).":
    "La vitesse de la caméra (du vaisseau) par rapport à l'observateur statique local, selon r̂ (de notre côté : les axes du repère de représentation).",
  "Velocity: polar": "Vitesse : polaire",
  "Velocity: azimuthal": "Vitesse : azimutale",
  Speed: "Vitesse",
  "Auto-orbit (O): degrees per second. Dive (⇧C): proper time of the falling observer, in M per second. They run with the scene's time (paused, they hold).":
    "Orbite auto (O) : degrés par seconde. Plongée (⇧C) : temps propre de l'observateur en chute, en M par seconde. Elles suivent le temps de la scène (en pause, elles s'arrêtent).",
  Cinematics: "Cinématiques",
  "Journey duration": "Durée du voyage",
  "Length of the cinematic trip (T): line up with the mouth, cross the throat, then approach the black hole (or, from its universe, the way back).":
    "Durée du voyage cinématique (T) : s'aligner sur l'embouchure, traverser la gorge, puis approcher le trou noir (ou, depuis son univers, le chemin du retour).",
  "Thrust (Cinema)": "Poussée (Cinéma)",
  "With gravity on (B), the flight keys fire thrusters: proper acceleration of the camera, ×5 with Shift. Hovering at r against gravity needs about M/r² (0.0025 at 20 M) — and much more near the horizon.":
    "Gravité activée (B), les touches de vol allument les propulseurs : accélération propre de la caméra, ×5 avec Maj. Se maintenir à r contre la gravité demande environ M/r² (0.0025 à 20 M) — et bien plus près de l'horizon.",
  "Free fall": "Chute libre",
  "Show free-fall path": "Afficher la trajectoire de chute libre",
  "With gravity on, the camera's predicted geodesic (no thrust, about one orbital period ahead) is drawn in the render as a glowing dashed tube, lensed like everything else (Einstein arcs behind the hole). Red end: it falls into the horizon.":
    "Gravité activée, la géodésique prévue de la caméra (sans poussée, environ une période orbitale à l'avance) est tracée dans le rendu comme un tube pointillé lumineux, lentillé comme tout le reste (arcs d'Einstein derrière le trou). Extrémité rouge : elle tombe dans l'horizon.",
  "Distance r": "Distance r",
  "Boyer–Lindquist radius of the camera, in units of M = GM/c². Wheel / pinch on the view to zoom.":
    "Rayon de Boyer–Lindquist de la caméra, en unités de M = GM/c². Molette / pincement sur la vue pour zoomer.",
  Position: "Position",
  "Inclination θ": "Inclinaison θ",
  "Polar angle from the spin axis: 0° looks down the jet (face-on), 90° is edge-on in the disk plane.":
    "Angle polaire depuis l'axe de spin : 0° regarde le long du jet (de face), 90° est par la tranche, dans le plan du disque.",
  "Azimuth φ": "Azimut φ",
  "Azimuthal position around the spin axis (rotates the sky and the disk pattern; the metric itself is axisymmetric).":
    "Position azimutale autour de l'axe de spin (fait tourner le ciel et le motif du disque ; la métrique elle-même est axisymétrique).",
  "Position ℓ": "Position ℓ",
  "Proper radial distance through the wormhole: ℓ < 0 on our side, ℓ > 0 in the black hole's universe, |ℓ| < a inside the throat's cylinder.":
    "Distance radiale propre à travers le trou de ver : ℓ < 0 de notre côté, ℓ > 0 dans l'univers du trou noir, |ℓ| < a dans le cylindre de la gorge.",
  "Camera orbits": "Orbite de la caméra",
  "What the orbit controls turn around. Switching keeps the view unchanged; from our side of the wormhole only the wormhole can be orbited.":
    "Ce autour de quoi tournent les commandes d'orbite. Changer garde la vue intacte ; de notre côté du trou de ver, on ne peut orbiter qu'autour du trou de ver.",
  "Drag orbits the mouth; the wheel changes the distance to the throat":
    "Glisser orbite autour de l'embouchure ; la molette change la distance à la gorge",
  "Black hole": "Trou noir",
  "Drag orbits the black hole (only from its universe)": "Glisser orbite autour du trou noir (seulement depuis son univers)",
  Yaw: "Lacet",
  "Turns the camera left/right away from the hole (right-drag on the view).":
    "Tourne la caméra à gauche/droite, en s'écartant du trou (glisser-droit sur la vue).",
  Orientation: "Orientation",
  Pitch: "Tangage",
  "Tilts the camera up/down (right-drag on the view).": "Incline la caméra vers le haut/bas (glisser-droit sur la vue).",
  Roll: "Roulis",
  "Rotates the camera about its view direction (W / X on AZERTY, Z / X on QWERTY).":
    "Fait pivoter la caméra autour de sa direction de visée (W / X en AZERTY, Z / X en QWERTY).",
  "Spin a/M": "Spin a/M",
  "Dimensionless angular momentum a = J/M. Positive: the disk co-rotates with the hole; negative: retrograde disk. 0 is Schwarzschild. Spin shrinks the horizon and the ISCO, flattens one side of the shadow (frame dragging) and powers the Blandford–Znajek jet.":
    "Moment cinétique sans dimension a = J/M. Positif : le disque co-tourne avec le trou ; négatif : disque rétrograde. 0 correspond à Schwarzschild. Le spin rétrécit l'horizon et l'ISCO, aplatit un côté de l'ombre (entraînement des référentiels) et alimente le jet de Blandford–Znajek.",
  Mass: "Masse",
  "Only sets the physical units of the readouts (km, seconds, Kelvin…). General relativity is scale-free: the image in units of M = GM/c² is identical for any mass. 6.5×10⁹ M☉ is M87*, 4.3×10⁶ M☉ is Sgr A*.":
    "Ne fixe que les unités physiques des affichages (km, secondes, kelvins…). La relativité générale est sans échelle : l'image en unités de M = GM/c² est identique pour toute masse. 6.5×10⁹ M☉ correspond à M87*, 4.3×10⁶ M☉ à Sgr A*.",
  "Interstellar's Double Negative wormhole (James, von Tunzelmann, Franklin & Thorne 2015): our universe, with the real sky, on one side; the black hole's universe, with a distant galaxy, on the other. Light and the camera go through it. Fly with W/Z and X, or press T for the journey.":
    "Le trou de ver de Double Negative pour Interstellar (James, von Tunzelmann, Franklin & Thorne 2015) : notre univers, avec le vrai ciel, d'un côté ; l'univers du trou noir, avec une galaxie lointaine, de l'autre. La lumière et la caméra le traversent. Volez avec W/Z et X, ou appuyez sur T pour le voyage.",
  "Interstellar wormhole": "Trou de ver d'Interstellar",
  "Throat radius ρ": "Rayon de la gorge ρ",
  "Radius of the wormhole's spherical cross sections inside its cylindrical interior (1 km in the film; here in units of the black hole's M).":
    "Rayon des sections sphériques du trou de ver dans son intérieur cylindrique (1 km dans le film ; ici en unités du M du trou noir).",
  "Length 2a/ρ": "Longueur 2a/ρ",
  "Length of the cylindrical interior relative to the throat radius. Its total length is this value times the throat radius. The map shows progress inside the cylinder and remains populated through the flared mouths. The film used 0.01; longer tunnels show multiple images of the far side.":
    "Longueur de l'intérieur cylindrique rapportée au rayon de la gorge. Sa longueur totale est cette valeur multipliée par le rayon de la gorge. La carte indique la progression dans le cylindre et reste renseignée dans les embouchures évasées. Le film utilisait 0.01 ; les tunnels plus longs montrent plusieurs images de l'autre côté.",
  "Lensing width W/ρ": "Largeur de lentille W/ρ",
  "Width of the flaring of the mouths, W = 1.42953 M: how gently space turns from the cylinder to the flat exterior, i.e. how strongly the mouth lenses the stars around it (film: 0.05).":
    "Largeur de l'évasement des embouchures, W = 1.42953 M : la douceur avec laquelle l'espace passe du cylindre à l'extérieur plat, c.-à-d. la force avec laquelle l'embouchure dévie les étoiles autour d'elle (film : 0.05).",
  "Far mouth distance": "Distance de l'embouchure lointaine",
  "Distance of the far mouth from the black hole. Inside a sphere around the mouth light follows the wormhole metric, outside it the Kerr metric.":
    "Distance de l'embouchure lointaine au trou noir. Dans une sphère autour de l'embouchure, la lumière suit la métrique du trou de ver ; en dehors, la métrique de Kerr.",
  "Far mouth inclination": "Inclinaison de l'embouchure lointaine",
  "Polar angle of the far mouth from the spin axis: the angle at which the black hole is seen through the wormhole.":
    "Angle polaire de l'embouchure lointaine depuis l'axe de spin : l'angle sous lequel le trou noir est vu à travers le trou de ver.",
  "Far mouth azimuth": "Azimut de l'embouchure lointaine",
  "Mouth in orbit": "Embouchure en orbite",
  "The far mouth as a test particle on a circular equatorial orbit of Kerr at its distance (Ω = 1/(r^3/2 + a)), its axes fixed: light and the camera crossing its gluing sphere are boosted between the mouth's rest frame and the hole's (aberration, Doppler).":
    "L'embouchure lointaine comme particule test sur une orbite équatoriale circulaire de Kerr à sa distance (Ω = 1/(r^3/2 + a)), ses axes fixes : la lumière et la caméra qui traversent sa sphère de raccord subissent un boost entre le référentiel propre de l'embouchure et celui du trou (aberration, Doppler).",
  "Mouth orbital phase": "Phase orbitale de l'embouchure",
  "Azimuth of the orbiting mouth at t = 0.": "Azimut de l'embouchure en orbite à t = 0.",
  "Liquid wormhole": "Trou de ver liquide",
  "An artistic effect, not physics: a liquid surface stretched across the wormhole's throat, covered in tiny ripples. It only shows up close: each ripple fades out once it spans too few pixels, and from afar the wormhole is the physical one. Rays going through are bent by the ripples (the far universe shimmers), some are reflected back (Fresnel: the rim turns into a mirror of the camera's universe), and the light that crosses is slightly tinted, with caustics. Going through the throat yourself leaves a splash. Shortcut: L.":
    "Un effet artistique, pas de la physique : une surface liquide tendue en travers de la gorge du trou de ver, couverte de minuscules ondulations. Il n'apparaît que de près : chaque ondulation s'estompe dès qu'elle couvre trop peu de pixels, et de loin le trou de ver est le physique. Les rayons qui le traversent sont déviés par les ondulations (l'univers lointain miroite), certains sont réfléchis (Fresnel : le bord devient un miroir de l'univers de la caméra), et la lumière qui traverse est légèrement teintée, avec des caustiques. Le traverser soi-même fait des éclaboussures. Raccourci : L.",
  "Liquid wormhole (artistic)": "Trou de ver liquide (artistique)",
  Ripples: "Ondulations",
  "Strength of the ripples (wavelengths of a few hundredths of the throat radius): patchy trains of fine waves, droplets falling now and then, and the splash when you go through. 0: a perfectly still surface.":
    "Force des ondulations (longueurs d'onde de quelques centièmes du rayon de la gorge) : trains irréguliers de vagues fines, gouttelettes tombant de temps à autre, et l'éclaboussure quand on traverse. 0 : une surface parfaitement immobile.",
  Reflectance: "Réflectance",
  "Reflectance at normal incidence (water 0.02, glass 0.04, mercury ≈ 0.7). It rises towards 1 at grazing incidence, near the rim of the sphere (Schlick's Fresnel). 0: no reflection at all, rim included (the default).":
    "Réflectance en incidence normale (eau 0.02, verre 0.04, mercure ≈ 0.7). Elle tend vers 1 en incidence rasante, près du bord de la sphère (Fresnel selon Schlick). 0 : aucune réflexion, bord compris (par défaut).",
  "Liquid colour": "Couleur du liquide",
  "Colour of the liquid: the light that goes through the surface is filtered towards it (more at grazing incidence, where the path through the liquid is longer).":
    "Couleur du liquide : la lumière qui traverse la surface est filtrée vers elle (davantage en incidence rasante, où le trajet dans le liquide est plus long).",
  "Colour density": "Densité de couleur",
  "How strongly the liquid colours the light that goes through it. 0: perfectly clear.":
    "Intensité avec laquelle le liquide colore la lumière qui le traverse. 0 : parfaitement limpide.",
  Glow: "Lueur",
  "Light scattered inside the liquid: a luminous network on the wave crests, where the caustics focus, and a sheen towards the rim. It makes the surface visible against a dark sky. 0 by default.":
    "Lumière diffusée dans le liquide : un réseau lumineux sur les crêtes des vagues, là où les caustiques convergent, et un éclat vers le bord. Rend la surface visible sur un ciel sombre. 0 par défaut.",
  "Glow colour": "Couleur de la lueur",
  "Colour of the light scattered in the liquid (shown when the glow is above 0).":
    "Couleur de la lumière diffusée dans le liquide (visible quand la lueur dépasse 0).",
  "Wave speed": "Vitesse des vagues",
  "Pace of the waves while time runs (slower in slow motion; paused, they hold and the view refines). 0 freezes them.":
    "Rythme des vagues quand le temps s'écoule (plus lent au ralenti ; en pause, elles s'arrêtent et la vue s'affine). 0 les fige.",
  "Peak temperature": "Température maximale",
  "Maximum effective temperature of the Novikov–Thorne disk (T ∝ F^¼). Real AGN disks reach ~10⁵ K (blue-white); ~9000 K maximises visible Doppler colour contrast.":
    "Température effective maximale du disque de Novikov–Thorne (T ∝ F^¼). Les vrais disques d'AGN atteignent ~10⁵ K (blanc bleuté) ; ~9000 K maximise le contraste de couleur Doppler visible.",
  "Accretion disk": "Disque d'accrétion",
  "Outer radius": "Rayon externe",
  "Outer edge of the disk. The inner edge is the ISCO, fixed by the spin.":
    "Bord externe du disque. Le bord interne est l'ISCO, fixée par le spin.",
  "Optical depth τ": "Profondeur optique τ",
  "Vertical optical depth of the gas. Small τ: translucent, the lensed far side and the sky shine through; τ ≳ 10: opaque. A slab crossed at angle μ transmits e^(−τ/μ).":
    "Profondeur optique verticale du gaz. τ faible : translucide, la face lointaine lentillée et le ciel transparaissent ; τ ≳ 10 : opaque. Une couche traversée sous l'angle μ transmet e^(−τ/μ).",
  "Thickness H/R": "Épaisseur H/R",
  "0: infinitely thin slab (fast). > 0: volumetric Gaussian layer with front-to-back absorption and emission along the geodesic (≈40 % slower).":
    "0 : couche infiniment mince (rapide). > 0 : couche gaussienne volumique avec absorption et émission d'avant en arrière le long de la géodésique (≈40 % plus lent).",
  Turbulence: "Turbulence",
  "Fibrous strands, flame-like wisps and dark lanes (the look of Interstellar's Gargantua), carried round on circular Keplerian orbits — each ring at its own rate, no spiral — modulating temperature and density.":
    "Filaments fibreux, volutes en flammes et bandes sombres (l'aspect du Gargantua d'Interstellar), entraînés sur des orbites képlériennes circulaires — chaque anneau à son propre rythme, sans spirale — modulant la température et la densité.",
  Haze: "Brume",
  "A thin scattering mist over the volumetric disk, lit by the disk below it: a faint veil seen from above, a luminous haze over the near side seen along the disk — thickening to the burnt band at its horizon, as in the film.":
    "Une fine brume diffusante au-dessus du disque volumique, éclairée par le disque en dessous : un léger voile vu d'en haut, une brume lumineuse sur la face proche vue le long du disque — s'épaississant jusqu'à la bande brûlée à son horizon, comme dans le film.",
  Smoke: "Fumée",
  "Dark clouds of cool, dense gas above the volumetric disk, orbiting with it: sparse patches seen from above, silhouettes against the luminous haze seen along the disk — the near side's dark clouds in the film.":
    "Nuages sombres de gaz froid et dense au-dessus du disque volumique, en orbite avec lui : taches éparses vues d'en haut, silhouettes sur la brume lumineuse vues le long du disque — les nuages sombres de la face proche dans le film.",
  "Limb darkening": "Assombrissement centre-bord",
  "Chandrasekhar electron-scattering atmosphere I ∝ 1 + 2.06 μ, with the emission angle measured in the fluid frame (thin disk).":
    "Atmosphère à diffusion électronique de Chandrasekhar I ∝ 1 + 2.06 μ, l'angle d'émission étant mesuré dans le référentiel du fluide (disque mince).",
  "Returning radiation": "Rayonnement de retour",
  "Disk light bent back onto the disk by the hole (Cunningham 1976), traced with one extra geodesic per disk hit and re-emitted with the albedo below: brightens the inner disk and the far side, strongest at high spin. Thin disk, quality passes; by default only in offline renders.":
    "Lumière du disque renvoyée sur le disque par le trou (Cunningham 1976), tracée avec une géodésique supplémentaire par impact sur le disque et réémise avec l'albédo ci-dessous : éclaircit le disque interne et la face lointaine, surtout à spin élevé. Disque mince, passes de qualité ; par défaut uniquement en rendu hors ligne.",
  Off: "Désactivé",
  "Softened views": "Vues adoucies",
  "The craft's outside views on its hull follow it as a film camera on a rig does: its jolts smoothed, its steady turns (the Endurance's spin) followed without lag, left behind a little by its accelerations. The craft flies the same: only the camera moves.":
    "Les vues extérieures de l'appareil, fixées sur sa coque, le suivent comme une caméra de cinéma sur son support : ses secousses sont lissées, ses virages réguliers (la rotation de l'Endurance) suivis sans retard, et ses accélérations la laissent un peu en arrière. L'appareil vole de la même façon : seule la caméra bouge.",
  "Camera rig": "Support de caméra",
  "Chase and dorsal": "Poursuite et dorsale",
  "The chase and the dorsal views follow the craft through the rig":
    "Les vues de poursuite et dorsale suivent l'appareil via le support de caméra",
  "Every hull view": "Toutes les vues de coque",
  "Quarter, chase, dorsal, wing, belly, nose too": "Trois-quarts, poursuite, dorsale, aile, ventre, nez aussi",
  "The attach points rigid on the hull": "Les points d'attache rigides sur la coque",
  Binding: "Liaison",
  "How the softened view's offset turns with the craft (Cinemachine's binding modes).":
    "Comment le décalage de la vue adoucie tourne avec l'appareil (modes de liaison de Cinemachine).",
  "Locked to the craft": "Solidaire de l'appareil",
  "The view turns with the craft, its roll too": "La vue tourne avec l'appareil, son roulis aussi",
  "Locked, no roll": "Solidaire, sans roulis",
  "The view turns with the craft's nose, its top kept up": "La vue tourne avec le nez de l'appareil, le haut toujours relevé",
  "World up": "Verticale du monde",
  "The view follows the heading alone: the horizon level": "La vue suit le cap seul : l'horizon reste à niveau",
  World: "Monde",
  "The view's offset fixed in the world: the craft turns in it":
    "Le décalage de la vue fixé dans le monde : l'appareil tourne à l'intérieur",
  "Damping: pitch": "Amortissement : tangage",
  "How long the view takes to follow the craft's pitching (0: rigid). Steady turns are followed without lag; only their changes are smoothed.":
    "Le temps que met la vue à suivre le tangage de l'appareil (0 : rigide). Les virages réguliers sont suivis sans retard ; seuls leurs changements sont lissés.",
  "Damping: yaw": "Amortissement : lacet",
  "How long the view takes to follow the craft's yawing (0: rigid).":
    "Le temps que met la vue à suivre le lacet de l'appareil (0 : rigide).",
  "Damping: roll": "Amortissement : roulis",
  "How long the view takes to follow the craft's roll (0: rigid).":
    "Le temps que met la vue à suivre le roulis de l'appareil (0 : rigide).",
  "Damping: position": "Amortissement : position",
  "The view left behind by the craft's accelerations — the afterburner pulls away, a brake catches up (0: none).":
    "La vue reste en arrière sous les accélérations de l'appareil : la postcombustion s'éloigne, un freinage la rattrape (0 : aucun).",
  Lookahead: "Anticipation",
  "The aim led along the motion: the view looks a little ahead of where the craft goes.":
    "Le point visé est guidé par le mouvement : la vue regarde un peu devant là où va l'appareil.",
  "Composer: screen x": "Composeur : x à l'écran",
  "Where the craft sits across the frame (−0.4 left … 0.4 right of the centre).":
    "Où se place l'appareil dans le cadre (−0,4 à gauche … 0,4 à droite du centre).",
  "Composer: screen y": "Composeur : y à l'écran",
  "Where the craft sits up the frame (−0.4 low … 0.4 high).": "Où se place l'appareil en hauteur dans le cadre (−0,4 bas … 0,4 haut).",
  "Dutch angle": "Angle hollandais",
  "The view rolled about its axis (a dutch tilt).": "La vue est roulée autour de son axe (une inclinaison hollandaise).",
  "Noise profile": "Profil de bruit",
  "The noise on the softened views and the director's shots (Cinemachine's noise profiles), its amplitude and frequency gains below.":
    "Le bruit appliqué aux vues adoucies et aux plans du réalisateur (profils de bruit de Cinemachine), ses gains d'amplitude et de fréquence ci-dessous.",
  Steady: "Stable",
  "Hand-held": "Caméra à l'épaule",
  "A slow drift, a hand on the camera": "Une lente dérive, une main sur la caméra",
  Shake: "Secousse",
  "A firm shake": "Une secousse franche",
  Rumble: "Grondement",
  "An engine's rumble": "Le grondement d'un moteur",
  Vibration: "Vibration",
  "A fine, fast vibration": "Une vibration fine et rapide",
  "Noise amplitude": "Amplitude du bruit",
  "The noise profile's amplitude gain.": "Le gain d'amplitude du profil de bruit.",
  "Noise frequency": "Fréquence du bruit",
  "The noise profile's frequency gain.": "Le gain de fréquence du profil de bruit.",
  Impulses: "Impulsions",
  "The camera jolted by the flight's events — a wheel touching, the touchdown, a sonic boom, the transonic shudder, the docking latches, a crash (0: none).":
    "La caméra secouée par les événements du vol : un train qui touche le sol, l'atterrissage, un bang supersonique, le tremblement transsonique, les verrous d'amarrage, un crash (0 : aucun).",
  Blend: "Fondu",
  "How the camera goes from one view to the next (V, a vessel, the spectator, the director's shots): the curve of its blend — swung round the craft, never through it.":
    "Le passage de la caméra d'une vue à l'autre (V, un vaisseau, le spectateur, les plans du réalisateur) : la courbe de son fondu, qui contourne l'appareil sans jamais le traverser.",
  "Ease in and out": "Accélération et décélération",
  "Ease in": "Accélération",
  "Ease out": "Décélération",
  "Hard in": "Arrivée franche",
  "Hard out": "Départ franc",
  Cut: "Coupe",
  "Blend time": "Durée du fondu",
  "How long a blend between views lasts.": "Durée d'un fondu entre deux vues.",
  "Speed lens": "Objectif de vitesse",
  "The softened views' field widened with the speed through the air and the afterburner (its gain; 0: none).":
    "Le champ des vues adoucies s'élargit avec la vitesse dans l'air et la postcombustion (son gain ; 0 : aucun).",
  "A theme at every moment, and between them one by the flight's context":
    "Un thème à chaque instant, et entre les deux, un thème choisi selon le contexte du vol",
  "A theme at the flight's great moments; silence between": "Un thème aux grands moments du vol ; silence entre les deux",
  Adaptive: "Adaptative",
  "Another melody": "Une autre mélodie",
  "Back to the theme the flight chooses": "Retour au thème que choisit le vol",
  Break: "Pont",
  "Build-up": "Montée",
  Choir: "Chœur",
  "Click: listen · the box: in the playlist": "Clic : écouter · la case : dans la playlist",
  Crossfade: "Fondu enchaîné",
  "Deep space": "Espace lointain",
  Defaults: "Valeurs par défaut",
  Delay: "Écho",
  Dorian: "dorien",
  Drop: "Drop",
  Energy: "Énergie",
  "In the air": "En vol",
  "In the playlist": "Dans la playlist",
  "Intensity & variation": "Intensité et variation",
  Intro: "Intro",
  "Lift-off": "Décollage",
  "Listen to the next theme": "Écouter le thème suivant",
  "Listen to the previous theme": "Écouter le thème précédent",
  "Listen to the theme shown · stop listening": "Écouter le thème affiché · arrêter l'écoute",
  Listening: "Écoute",
  "Low pass": "Rase-mottes",
  Lydian: "lydien",
  Master: "Master",
  Mixer: "Table de mixage",
  Mixolydian: "mixolydien",
  Mode: "Mode",
  Moments: "Moments",
  "Music — the themes, listen, the mode, the mixer, which theme when":
    "Musique — les thèmes, l'écoute, le mode, la table de mixage, quel thème quand",
  "Music: the themes, listen, the mode, the mixer": "Musique : les thèmes, l'écoute, le mode, la table de mixage",
  Mute: "Muet",
  "No music": "Aucune musique",
  "Nothing plays. Click a theme to listen, or choose the adaptive mode.":
    "Rien ne joue. Cliquez sur un thème pour l'écouter, ou choisissez le mode adaptative.",
  Organ: "Orgue",
  Original: "Original",
  Outro: "Outro",
  Phrygian: "phrygien",
  Playlist: "Playlist",
  "Playlist: each theme": "Playlist : chaque thème",
  "Re-entry": "Rentrée",
  Reverb: "Réverbération",
  "Silence — no moment now": "Silence — aucun moment en cours",
  Solo: "Solo",
  "The checked themes in turn, whatever the flight": "Les thèmes cochés à tour de rôle, quel que soit le vol",
  "The flight's": "Celui du vol",
  "The game's choice": "Le choix du jeu",
  "The intensity follows the flight: the engine, the plasma, the speed, the ground near, the load, an alarm":
    "L'intensité suit le vol : le moteur, le plasma, la vitesse, le sol proche, le facteur de charge, une alarme",
  "The music's settings as they came: the mode, the themes, the mixer":
    "Les réglages de la musique tels qu'ils étaient à l'origine : le mode, les thèmes, la table de mixage",
  Themes: "Thèmes",
  Transitions: "Transitions",
  Variation: "Variation",
  Verse: "Couplet",
  "Which theme, when": "Quel thème, quand",
  adaptive: "adaptative",
  bar: "mesure",
  "harmonic minor": "mineur harmonique",
  major: "majeur",
  minor: "mineur",
  "Jet HUD": "HUD de chasseur",
  "Speed vignette": "Vignettage de vitesse",
  "The speed felt in the air: the frame's edges darkened — more fast, low over the ground, with the afterburner. 0: none.":
    "La vitesse ressentie en vol : les bords de l'image assombris — plus vite, près du sol, avec la postcombustion. 0 : aucun.",
  "Grey-out under load": "Voile gris sous facteur de charge",
  "A hard pull narrows and greys the view, as a pilot's: from 5 g, a tunnel at 9 — eased in over a second, out faster.":
    "Une ressource serrée rétrécit et grise la vue, comme pour un pilote : dès 5 g, un tunnel à 9 — installé en une seconde, dissipé plus vite.",
  "Flown as a plane in the air: a fighter's head-up display in green — the airspeed and altitude tapes, Mach, the load and its peak, the incidence, the vertical speed, the radar altitude, the autopilot's and autothrottle's modes and bugs, the throttle and the afterburner.":
    "En vol, piloté en avion : le collimateur tête haute d'un chasseur, en vert — les échelles de vitesse et d'altitude, le Mach, le facteur de charge et son pic, l'incidence, la vitesse verticale, la hauteur radar, les modes et repères du pilote automatique et de l'auto-manette, la manette des gaz et la postcombustion.",
  "In the units chosen (Units)": "Dans les unités choisies (Unités)",
  Units: "Unités",
  "The units shown and said everywhere — the HUDs, the cockpit's displays, the radar, the flight plan, the challenges, the messages and TARS. The physics is the same.":
    "Les unités affichées et dites partout — les HUD, les écrans du cockpit, le radar, le plan de vol, les défis, les messages et TARS. La physique reste la même.",
  Metric: "Métrique",
  "Metres, metres a second, kilometres": "Mètres, mètres par seconde, kilomètres",
  Imperial: "Impérial",
  "As a fighter's: feet, knots, nautical miles, feet a minute": "Comme un chasseur : pieds, nœuds, milles nautiques, pieds par minute",
  "The HUD as in the other modes": "Le HUD comme dans les autres modes",
  Offline: "Hors ligne",
  "Only in offline renders (it multiplies the converged view's cost by ~6)":
    "Uniquement en rendu hors ligne (multiplie le coût de la vue convergée par ~6)",
  Always: "Toujours",
  "Also in the live converged view": "Aussi dans la vue convergée en direct",
  Albedo: "Albédo",
  "Fraction of the returning radiation scattered back (grey, Lambertian in the gas frame); the rest is absorbed.":
    "Fraction du rayonnement de retour rediffusée (grise, lambertienne dans le référentiel du gaz) ; le reste est absorbé.",
  Brightness: "Luminosité",
  "How brightness is computed. Visible: what a human eye would see (exact Planck × CIE 1931). Bolometric: total flux, as in classic GR images.":
    "Mode de calcul de la luminosité. Visible : ce que verrait un œil humain (Planck × CIE 1931 exact). Bolométrique : flux total, comme dans les images classiques de RG.",
  "Visible (CIE)": "Visible (CIE)",
  "Planck spectrum integrated against the eye's colour matching functions":
    "Spectre de Planck intégré sur les fonctions colorimétriques de l'œil",
  Bolometric: "Bolométrique",
  "I ∝ g⁴σT⁴, colour of g·T (Luminet 1979)": "I ∝ g⁴σT⁴, couleur de g·T (Luminet 1979)",
  "Emissivity scale": "Échelle d'émissivité",
  "Artistic multiplier on the disk emission.": "Multiplicateur artistique de l'émission du disque.",
  "Lorentz factor Γ": "Facteur de Lorentz Γ",
  "Bulk Lorentz factor of the outflow. Larger Γ beams the approaching jet (∝ g^{8/3}) and hides the counter-jet; seen close to the axis this makes a blazar.":
    "Facteur de Lorentz global de l'écoulement. Un Γ plus grand focalise le jet qui approche (∝ g^{8/3}) et masque le contre-jet ; vu près de l'axe, cela donne un blazar.",
  "Relativistic jet": "Jet relativiste",
  Width: "Largeur",
  "Scale of the parabolic jet boundary R ∝ z^0.6 (as measured for M87).":
    "Échelle de la frontière parabolique du jet R ∝ z^0.6 (telle que mesurée pour M87).",
  Length: "Longueur",
  Intensity: "Intensité",
  "Synchrotron cutoff ν_c": "Coupure synchrotron ν_c",
  "Exponential cutoff of the synchrotron spectrum j_ν ∝ ν^{1/3} e^{−ν/ν_c}, relative to green light. Low values redden the jet; Doppler shifts move the cutoff.":
    "Coupure exponentielle du spectre synchrotron j_ν ∝ ν^{1/3} e^{−ν/ν_c}, relative à la lumière verte. Des valeurs basses rougissent le jet ; les décalages Doppler déplacent la coupure.",
  "Knots / shocks": "Nœuds / chocs",
  "Contrast of internal shocks and helical filaments. They move at the bulk speed, so light-travel time makes them appear superluminal.":
    "Contraste des chocs internes et des filaments hélicoïdaux. Ils se déplacent à la vitesse globale : le temps de trajet de la lumière les fait donc paraître supraluminiques.",
  "Geometrically thick, optically thin flow (RIAF/ADAF, like M87* and Sgr A*).":
    "Écoulement géométriquement épais et optiquement mince (RIAF/ADAF, comme M87* et Sgr A*).",
  "Hot accretion flow": "Écoulement d'accrétion chaud",
  "Spectral index α": "Indice spectral α",
  "Power law j_ν ∝ ν^−α; colours come from integrating it against the CIE observer.":
    "Loi de puissance j_ν ∝ ν^−α ; les couleurs viennent de son intégration contre l'observateur CIE.",
  "Hot spot": "Point chaud",
  "A hot blob on a circular Keplerian orbit, like the infrared flares of Sgr A* seen by GRAVITY. It is drawn at the retarded time along each ray, so its primary, secondary and photon-ring images appear with their light-travel delays; Doppler boosting makes it flare on the approaching side. Turn on animation to see it orbit.":
    "Une bulle chaude sur une orbite képlérienne circulaire, comme les sursauts infrarouges de Sgr A* vus par GRAVITY. Elle est dessinée au temps retardé le long de chaque rayon : ses images primaire, secondaire et de l'anneau de photons apparaissent avec leurs délais de trajet de la lumière ; l'amplification Doppler la fait s'embraser du côté qui approche. Activez l'animation pour la voir orbiter.",
  "Orbit radius": "Rayon de l'orbite",
  "Boyer–Lindquist radius of the circular orbit (Keplerian angular velocity Ω = 1/(r^1.5 + a)).":
    "Rayon de Boyer–Lindquist de l'orbite circulaire (vitesse angulaire képlérienne Ω = 1/(r^1.5 + a)).",
  "Size σ": "Taille σ",
  Height: "Hauteur",
  "Offset above the equatorial plane (a spot inside the disk plane would be hidden by an opaque disk).":
    "Décalage au-dessus du plan équatorial (un point dans le plan du disque serait caché par un disque opaque).",
  Temperature: "Température",
  "Optical depth": "Profondeur optique",
  "Initial azimuth": "Azimut initial",
  System: "Système",
  "Bodies from a registered system (src/system/bodies.ts), on their real orbits: circular Kerr geodesics around the hole, Keplerian around a star. Planets are spheres lit by the accretion disk (or their star); far away they are smaller than a pixel.":
    "Corps d'un système enregistré (src/system/bodies.ts), sur leurs orbites réelles : géodésiques circulaires de Kerr autour du trou, képlériennes autour d'une étoile. Les planètes sont des sphères éclairées par le disque d'accrétion (ou leur étoile) ; de loin, elles sont plus petites qu'un pixel.",
  "Planetary system": "Système planétaire",
  None: "Aucun",
  "No planets": "Aucune planète",
  "Miller (r = 10 M, 1.3 g), Mann (40 M), the mouth orbiting at 300 M, Edmunds and its K2 star at 2 000 AU — the study's system (10⁸ M☉, a* = 0.998)":
    "Miller (r = 10 M, 1.3 g), Mann (40 M), l'embouchure en orbite à 300 M, Edmunds et son étoile K2 à 2 000 ua — le système de l'étude (10⁸ M☉, a* = 0.998)",
  "Interstellar's ring ship on a circular prograde orbit around the hole, flying along its hub's axis with its ring spinning about it, lit by the disk, as in the film's shots. At its true size (64 m) it would be far below a pixel next to a hole of 10⁸ M☉ (M ≈ 1 AU): it is drawn at a cinematic scale. Not lensed (seen along straight rays from the camera); hidden by the disk's gas in front of it.":
    "Le vaisseau-anneau d'Interstellar sur une orbite prograde circulaire autour du trou, volant selon l'axe de son moyeu, son anneau tournant autour, éclairé par le disque, comme dans les plans du film. À sa taille réelle (64 m), il serait bien plus petit qu'un pixel à côté d'un trou de 10⁸ M☉ (M ≈ 1 ua) : il est dessiné à une échelle cinématographique. Non lentillé (vu le long de rayons droits depuis la caméra) ; caché par le gaz du disque devant lui.",
  "Radius of its circular orbit around the hole (it turns at the Keplerian rate).":
    "Rayon de son orbite circulaire autour du trou (il tourne à la vitesse képlérienne).",
  "Orbit phase": "Phase de l'orbite",
  "Where on its orbit it is at t = 0.": "Sa position sur son orbite à t = 0.",
  "Orbit tilt": "Inclinaison de l'orbite",
  "The orbit's inclination to the disk's plane.": "L'inclinaison de l'orbite sur le plan du disque.",
  "Orbit node": "Nœud de l'orbite",
  "Longitude of the orbit's ascending node: it rises above the disk there, highest 90° later.":
    "Longitude du nœud ascendant de l'orbite : elle passe au-dessus du disque à cet endroit, au plus haut 90° plus loin.",
  Size: "Taille",
  "Its ring's diameter — a cinematic scale.": "Le diamètre de son anneau — une échelle cinématographique.",
  "Spin period": "Période de rotation",
  "One turn of its ring (its artificial gravity), in the scene's time.":
    "Un tour de son anneau (sa gravité artificielle), dans le temps de la scène.",
  "Disk light": "Lumière du disque",
  "Scale on the estimated light of the disk falling on it.": "Échelle de la lumière estimée du disque qu'il reçoit.",
  "A star on a circular orbit in the black hole's equatorial plane (in the black hole's frame; with a supermassive hole the star does the orbiting). Opaque limb-darkened blackbody photosphere, seen at the emission time with its orbital Doppler shift and gravitational redshift, and lensed like everything else.":
    "Une étoile sur une orbite circulaire dans le plan équatorial du trou noir (dans le référentiel du trou noir ; avec un trou supermassif, c'est l'étoile qui orbite). Photosphère de corps noir opaque assombrie au limbe, vue au temps d'émission avec son décalage Doppler orbital et son décalage gravitationnel vers le rouge, et lentillée comme tout le reste.",
  "Companion star": "Étoile compagnon",
  Radius: "Rayon",
  "Artistic: a Sun-like star next to a 10⁸ M☉ hole would be ~0.005 M across.":
    "Artistique : une étoile comme le Soleil à côté d'un trou de 10⁸ M☉ ferait ~0.005 M de diamètre.",
  "Orbital phase": "Phase orbitale",
  "Azimuth of the star at t = 0 (it then moves at the Keplerian angular velocity).":
    "Azimut de l'étoile à t = 0 (elle se déplace ensuite à la vitesse angulaire képlérienne).",
  "Mass of the star in units of the black hole's M. Its weak field Φ = −m/d is added to the Kerr metric: light passing it is bent by 4m/b (the background and Gargantua are lensed around the star, an Einstein ring forms behind it), its own light is redshifted by 1 − m/R, and with gravity on (B) the camera is pulled towards it and can orbit it. A real star next to a supermassive hole would weigh ~10⁻⁸ M (invisible). Gargantua and the star then orbit their centre of mass: the relative orbit has Ω² = (M + m)/D³, Gargantua circles at q D (q = m/(M + m)), its frame falls towards the star (the uniform 'indirect' field is added for light and for the camera) and the distant sky, at rest in the centre-of-mass frame, is aberrated by Gargantua's velocity.":
    "Masse de l'étoile en unités de M du trou noir. Son champ faible Φ = −m/d est ajouté à la métrique de Kerr : la lumière qui la frôle est déviée de 4m/b (le fond et Gargantua sont lentillés autour de l'étoile, un anneau d'Einstein se forme derrière elle), sa propre lumière est décalée vers le rouge de 1 − m/R, et avec la gravité activée (B) la caméra est attirée vers elle et peut l'orbiter. Une vraie étoile à côté d'un trou supermassif pèserait ~10⁻⁸ M (invisible). Gargantua et l'étoile orbitent alors autour de leur centre de masse : l'orbite relative a Ω² = (M + m)/D³, Gargantua décrit un cercle à q D (q = m/(M + m)), son référentiel tombe vers l'étoile (le champ uniforme « indirect » est ajouté pour la lumière et pour la caméra) et le ciel lointain, au repos dans le référentiel du centre de masse, subit l'aberration due à la vitesse de Gargantua.",
  "What lies at infinity. Everything is gravitationally lensed and blue/redshifted for the observer.":
    "Ce qui se trouve à l'infini. Tout est lentillé gravitationnellement et décalé vers le bleu/rouge pour l'observateur.",
  "Celestial sphere": "Sphère céleste",
  "Real sky": "Ciel réel",
  "119 614 Hipparcos/HYG stars + the Gaia DR2 Milky Way (NASA Deep Star Maps 2020)":
    "119 614 étoiles Hipparcos/HYG + la Voie lactée de Gaia DR2 (NASA Deep Star Maps 2020)",
  Procedural: "Procédural",
  "Blackbody stars + procedural Milky Way": "Étoiles de corps noir + Voie lactée procédurale",
  "Distant galaxy": "Galaxie lointaine",
  "The galaxy on the far side of Interstellar's wormhole: nearer its centre, nebulae and dust":
    "La galaxie de l'autre côté du trou de ver d'Interstellar : plus près de son centre, nébuleuses et poussière",
  Grid: "Grille",
  "Latitude/longitude grid: makes the lensing map explicit": "Grille latitude/longitude : rend explicite la carte de la lentille",
  Image: "Image",
  "Your own equirectangular panorama": "Votre propre panorama équirectangulaire",
  "Brightness of the sky relative to the disk (artistic: the real sky is far fainter than an accretion disk).":
    "Luminosité du ciel relative au disque (artistique : le vrai ciel est bien plus faible qu'un disque d'accrétion).",
  "Star brightness": "Luminosité des étoiles",
  "Catalogue stars relative to the Milky Way map. 1 = photometric calibration (a V = 0 star against 20 mag/arcsec² star clouds).":
    "Étoiles du catalogue relativement à la carte de la Voie lactée. 1 = calibration photométrique (une étoile V = 0 contre des nuées stellaires de 20 mag/arcsec²).",
  "Galactic longitude": "Longitude galactique",
  "Galactic longitude seen behind the hole from the default viewpoint (0° = the Galactic Centre in Sagittarius, 180° = anticentre in Auriga/Taurus, −80° = Carina / Southern Cross region).":
    "Longitude galactique vue derrière le trou depuis le point de vue par défaut (0° = le centre galactique dans le Sagittaire, 180° = l'anticentre dans le Cocher/le Taureau, −80° = région de la Carène / Croix du Sud).",
  "Galactic latitude": "Latitude galactique",
  "Galactic latitude behind the hole (−33° ≈ Large Magellanic Cloud at l = 280°).":
    "Latitude galactique derrière le trou (−33° ≈ Grand Nuage de Magellan à l = 280°).",
  "Plane tilt": "Inclinaison du plan",
  "Angle between the galactic plane and the black hole's equatorial plane.":
    "Angle entre le plan galactique et le plan équatorial du trou noir.",
  "Star PSF size": "Taille de la PSF stellaire",
  "Width of the stellar point-spread function in pixels (flux-conserving: lensing still magnifies correctly).":
    "Largeur de la fonction d'étalement du point stellaire en pixels (conserve le flux : la lentille amplifie toujours correctement).",
  "Constellation figures": "Figures des constellations",
  "The 88 constellations' traditional figures, drawn over our sky where it shows (the ground, the Sun and the Moon hide them). Hover one to light it up. Shortcut N (names too).":
    "Les figures traditionnelles des 88 constellations, dessinées sur notre ciel là où il est visible (le sol, le Soleil et la Lune les cachent). Survolez-en une pour l'éclairer. Raccourci N (les noms aussi).",
  "Sky chart": "Carte du ciel",
  "Constellation names": "Noms des constellations",
  "The constellations' names, written in the middle of their figures.": "Les noms des constellations, écrits au milieu de leurs figures.",
  "Star names": "Noms des étoiles",
  "The proper names of the bright stars (102 of them) — the twenty brightest in a wide view, all as you zoom in. Hover a star for its card.":
    "Les noms propres des étoiles brillantes (102) — les vingt plus brillantes en vue large, toutes en zoomant. Survolez une étoile pour afficher sa fiche.",
  "Equatorial grid": "Grille équatoriale",
  "Right ascension and declination of the date (the equator and equinox precessed from J2000), the celestial equator bolder. The step follows the zoom. Shortcut U cycles the grids.":
    "Ascension droite et déclinaison de la date (équateur et équinoxe précessés depuis J2000), l'équateur céleste plus marqué. Le pas suit le zoom. Le raccourci U fait défiler les grilles.",
  "Horizontal grid": "Grille horizontale",
  "Altitude and azimuth of the place under the camera — on or near a planet or a moon (within two of its radii): the horizon, the cardinal points.":
    "Hauteur et azimut du lieu sous la caméra — sur une planète ou une lune ou près d'elle (à moins de deux rayons) : l'horizon, les points cardinaux.",
  Ecliptic: "Écliptique",
  "The Sun's yearly path among the stars (J2000), where the planets wander.":
    "La trajectoire annuelle du Soleil parmi les étoiles (J2000), où errent les planètes.",
  "Chart opacity": "Opacité de la carte",
  "How strongly the chart is drawn over the sky.": "Intensité avec laquelle la carte est dessinée sur le ciel.",
  Shifts: "Décalages",
  "Switch individual effects off to see what each does. Physically everything is on: g = ν_obs/ν_em is exact and I_ν/ν³ is invariant.":
    "Désactivez chaque effet pour voir son rôle. Physiquement, tout est activé : g = ν_obs/ν_em est exact et I_ν/ν³ est invariant.",
  "Frequency shifts": "Décalages de fréquence",
  "Full (Doppler + gravity + beaming)": "Complet (Doppler + gravité + focalisation relativiste)",
  "Gravitational only": "Gravitationnel seulement",
  "Emitters replaced by static observers": "Émetteurs remplacés par des observateurs statiques",
  "Colour shift, no beaming": "Décalage de couleur, sans focalisation",
  "None (Interstellar look)": "Aucun (style Interstellar)",
  Band: "Bande",
  "Millimetre bands trace the hot flow's thermal synchrotron emission with self-absorption, solved at three frequencies at once: dT_b/ds = α_ν(ν/g)(g·T_e − T_b), Kirchhoff's law in the gas frame. The thin disk (~10⁴ K) is a black occulter there, the sky is dark.":
    "Les bandes millimétriques suivent l'émission synchrotron thermique de l'écoulement chaud avec auto-absorption, résolue sur trois fréquences à la fois : dT_b/ds = α_ν(ν/g)(g·T_e − T_b), loi de Kirchhoff dans le référentiel du gaz. Le disque mince (~10⁴ K) y est un occulteur noir, le ciel est sombre.",
  Observation: "Observation",
  Visible: "Visible",
  "CIE 1931 colour of the full spectrum": "Couleur CIE 1931 du spectre complet",
  "230 GHz": "230 GHz",
  "Event Horizon Telescope band: brightness temperature, afmhot scale":
    "Bande de l'Event Horizon Telescope : température de brillance, échelle afmhot",
  "Millimetre false colour: red 86, green 230, blue 345 GHz": "Fausses couleurs millimétriques : rouge 86, vert 230, bleu 345 GHz",
  "τ at 230 GHz": "τ à 230 GHz",
  "Vertical optical depth of the flow at 230 GHz at r = 4 M. Above ~1 the flow hides the photon ring (Sgr A*-like at low frequency).":
    "Profondeur optique verticale de l'écoulement à 230 GHz à r = 4 M. Au-delà de ~1, l'écoulement cache l'anneau de photons (comme Sgr A* à basse fréquence).",
  "Electron temp.": "Temp. électronique",
  "Electron temperature at r = 4 M (θ_e ∝ r^−0.84 elsewhere).": "Température électronique à r = 4 M (θ_e ∝ r^−0.84 ailleurs).",
  "ν_s / 230 GHz": "ν_s / 230 GHz",
  "Characteristic synchrotron frequency ν_s = (2/9)(eB/2πm_ec)θ_e² at r = 4 M, relative to 230 GHz: sets where the spectrum peaks.":
    "Fréquence synchrotron caractéristique ν_s = (2/9)(eB/2πm_ec)θ_e² à r = 4 M, relative à 230 GHz : fixe le pic du spectre.",
  "Jet brightness": "Luminosité du jet",
  "White level": "Niveau de blanc",
  Beam: "Faisceau",
  "Resolution of the interferometer (Gaussian restoring beam, FWHM). The EHT's is ≈ 20 µas at 230 GHz.":
    "Résolution de l'interféromètre (faisceau de restauration gaussien, FWHM). Celle de l'EHT est ≈ 20 µas à 230 GHz.",
  µas: "µas",
  "GM/c² angle": "Angle GM/c²",
  "Angular size of GM/c² for the source: 3.8 µas for M87*, 5.0 µas for Sgr A*.":
    "Taille angulaire de GM/c² pour la source : 3.8 µas pour M87*, 5.0 µas pour Sgr A*.",
  Polarization: "Polarisation",
  "Linear polarization of every emitter, carried to the camera by the Walker–Penrose constant κ = (A − iB)(r − ia cos θ), which is conserved along Kerr null geodesics: gravitational rotation of the polarization plane, relativistic aberration and the observer's motion are all included exactly. Disk: electron-scattering atmosphere (Chandrasekhar, up to 11.7 % at grazing angles, E-vector parallel to the surface). Hot flow and jet: synchrotron, E ⟂ B in the gas frame.":
    "Polarisation linéaire de chaque émetteur, transportée jusqu'à la caméra par la constante de Walker–Penrose κ = (A − iB)(r − ia cos θ), conservée le long des géodésiques nulles de Kerr : rotation gravitationnelle du plan de polarisation, aberration relativiste et mouvement de l'observateur sont tous inclus exactement. Disque : atmosphère à diffusion électronique (Chandrasekhar, jusqu'à 11.7 % aux angles rasants, vecteur E parallèle à la surface). Écoulement chaud et jet : synchrotron, E ⟂ B dans le référentiel du gaz.",
  Show: "Affichage",
  Ticks: "Traits",
  "EVPA ticks over the image (length and colour: polarization fraction)":
    "Traits d'EVPA sur l'image (longueur et couleur : taux de polarisation)",
  "Polarized intensity √(Q² + U²) with ticks": "Intensité polarisée √(Q² + U²) avec traits",
  "Flow field": "Champ de l'écoulement",
  "Magnetic field geometry of the hot accretion flow in the gas frame. The EHT's M87* images favour a spiral field (Event Horizon Telescope Collaboration 2021, Paper VIII).":
    "Géométrie du champ magnétique de l'écoulement d'accrétion chaud dans le référentiel du gaz. Les images de M87* de l'EHT favorisent un champ spiral (Event Horizon Telescope Collaboration 2021, Paper VIII).",
  Spiral: "Spiral",
  "Radial + toroidal (45° pitch), as in magnetically arrested disks":
    "Radial + toroïdal (pas de 45°), comme dans les disques magnétiquement arrêtés",
  Toroidal: "Toroïdal",
  Radial: "Radial",
  Vertical: "Vertical",
  "Synchrotron fraction": "Fraction synchrotron",
  "Intrinsic polarization of the synchrotron emitters (0.75 for an ordered field and electron index p = 3; lower = tangled field).":
    "Polarisation intrinsèque des émetteurs synchrotron (0.75 pour un champ ordonné et un indice électronique p = 3 ; plus bas = champ enchevêtré).",
  "Jet field pitch": "Pas du champ du jet",
  "Angle of the jet's helical field from the flow direction (0° poloidal, 90° toroidal).":
    "Angle du champ hélicoïdal du jet par rapport à la direction de l'écoulement (0° poloïdal, 90° toroïdal).",
  "Tick spacing": "Espacement des traits",
  px: "px",
  "False-colour views of the underlying quantities.": "Vues en fausses couleurs des grandeurs sous-jacentes.",
  Diagnostics: "Diagnostics",
  "Physical image": "Image physique",
  "Redshift map g = ν_obs/ν_em": "Carte du décalage g = ν_obs/ν_em",
  "Disk temperature": "Température du disque",
  "Image order (plane crossings)": "Ordre d'image (traversées du plan)",
  "Integration cost": "Coût d'intégration",
  "Kerr shadow guide": "Guide de l'ombre de Kerr",
  "Overlay of the analytic critical curve (spherical photon orbits, Bardeen 1973) seen through the actual observer frame — it must match the ray-traced shadow edge. Shortcut G.":
    "Superposition de la courbe critique analytique (orbites sphériques de photons, Bardeen 1973) vue à travers le référentiel réel de l'observateur — elle doit coïncider avec le bord de l'ombre tracée. Raccourci G.",
  Exposure: "Exposition",
  EV: "EV",
  "Auto exposure": "Exposition auto",
  "A light meter sets the exposure, as the eye adapts: for the light falling where the camera is (the Sun, a star, the disk), held back when something in view would burn out. Exposure then adds a bias. The sky keeps its look on screen.":
    "Une cellule mesure la lumière et règle l'exposition, comme l'œil s'adapte : pour la lumière qui tombe là où est la caméra (le Soleil, une étoile, le disque), retenue quand un élément visible serait brûlé. L'exposition ajoute ensuite un biais. Le ciel garde son aspect à l'écran.",
  "Tone map": "Mappage tonal",
  "Image profile": "Profil d'image",
  "Outside lens": "Objectif extérieur",
  Rectilinear: "Rectiligne",
  GoPro: "GoPro",
  "GoPro HUD": "HUD GoPro",
  Minimal: "Minimal",
  "With the GoPro lens, the flight's figures: none, or a minimal line — speed, altitude over the sea, heading — in the band's lower margin, as an action camera's data strip, never over the picture.":
    "Avec l'objectif GoPro, les chiffres du vol : aucun, ou une ligne minimale — vitesse, altitude au-dessus de la mer, cap — dans la marge basse du bandeau, comme la bande de données d'une caméra embarquée, jamais sur l'image.",
  "The lens of the views outside the cockpit. GoPro: an action camera's — straight lines in the middle, the edges compressed, 100° across, a cinema band (2.39:1), the HUD hidden. The image is rendered wider and larger, then bent: about 1.5 times the cost of the outside view.":
    "L'objectif des vues hors du cockpit. GoPro : celui d'une caméra embarquée — les lignes droites au centre, les bords comprimés, 100° de champ, un bandeau de cinéma (2,39:1), le HUD masqué. L'image est rendue plus large et plus grande, puis courbée : environ 1,5 fois le coût de la vue extérieure.",
  Neutral: "Neutre",
  "Camera: the image as a camera films a flight — a discreet footage grade (lifted blacks, a gentle curve, a touch less saturation, warm highlights and cool shadows), a light grain, a slight vignette. Neutral: the physical image, untouched. Auto: Camera while flying a craft, Neutral elsewhere (the Lab, science, photos).":
    "Caméra : l'image comme une caméra filme un vol — un étalonnage « footage » discret (noirs relevés, courbe douce, saturation un peu moindre, hautes lumières chaudes et ombres froides), un grain léger, une légère vignette. Neutre : l'image physique, intacte. Auto : Caméra en pilotant un appareil, Neutre ailleurs (le Labo, la science, les photos).",
  "How the scene's radiance becomes the screen's. Film: the look of Interstellar's Gargantua — overexposed by 2 EV over the exposure (the disk's heart burnt out to cream), each channel rolling off on its own (orange turns yellow, then white), saturated orange mid-tones, cool shadows, and the bloom as a strong additive haze over a sharp image.":
    "Comment la radiance de la scène devient celle de l'écran. Film : l'aspect de Gargantua dans Interstellar — surexposé de 2 EV au-delà de l'exposition (le cœur du disque brûlé jusqu'au crème), chaque canal saturant à sa façon (l'orange vire au jaune, puis au blanc), demi-teintes orange saturées, ombres froides, et le halo lumineux comme un voile additif marqué sur une image nette.",
  AgX: "AgX",
  Punchy: "Contrasté",
  ACES: "ACES",
  Linear: "Linéaire",
  Film: "Film",
  "HDR output": "Sortie HDR",
  "Extended-range canvas (rgba16float, tone mapping 'extended'): on EDR/HDR displays (e.g. Apple XDR) the inner disk, the jet and bright stars exceed SDR white instead of being compressed. PNG exports stay SDR; EXR is always scene-linear.":
    "Canevas à plage étendue (rgba16float, mappage tonal 'extended') : sur les écrans EDR/HDR (ex. Apple XDR), le disque intérieur, le jet et les étoiles brillantes dépassent le blanc SDR au lieu d'être compressés. Les exports PNG restent SDR ; l'EXR est toujours linéaire en scène.",
  Auto: "Auto",
  "HDR when the display reports a high dynamic range": "HDR quand l'écran annonce une plage dynamique élevée",
  On: "Activé",
  SDR: "SDR",
  "HDR peak": "Pic HDR",
  "Brightest value sent to the display, in units of SDR white (XDR: ≈ 4 at full brightness indoors, up to 16 with 1600-nit peaks). Highlights roll off smoothly to this level.":
    "Valeur la plus brillante envoyée à l'écran, en unités du blanc SDR (XDR : ≈ 4 à pleine luminosité en intérieur, jusqu'à 16 avec des pics à 1600 nits). Les hautes lumières s'atténuent en douceur jusqu'à ce niveau.",
  "× SDR": "× SDR",
  Bloom: "Halo lumineux",
  "Fraction of the light spread by the lens point-spread function (energy-conserving multi-scale glow).":
    "Fraction de la lumière étalée par la fonction d'étalement du point de l'objectif (lueur multi-échelle conservant l'énergie).",
  "Pixel ratio": "Ratio de pixels",
  "Internal resolution relative to CSS pixels. Higher = sharper and slower.":
    "Résolution interne relative aux pixels CSS. Plus haut = plus net et plus lent.",
  Denoiser: "Débruiteur",
  "Variance-guided edge-avoiding à-trous filter on accumulated images: a pixel whose Monte Carlo estimate is still noisy (relative standard error above 2 %) is averaged with neighbours whose estimates are statistically compatible with it. Converged pixels, stars and the photon ring are never touched; it fades out by itself as the image converges. Also applied to offline renders and exports.":
    "Filtre à-trous guidé par la variance et préservant les contours, sur les images accumulées : un pixel dont l'estimation Monte Carlo est encore bruitée (erreur type relative au-dessus de 2 %) est moyenné avec les voisins dont les estimations lui sont statistiquement compatibles. Les pixels convergés, les étoiles et l'anneau de photons ne sont jamais touchés ; il s'efface de lui-même à mesure que l'image converge. Aussi appliqué aux rendus hors ligne et aux exports.",
  "Converged image": "Image convergée",
  "Denoiser strength": "Intensité du débruiteur",
  "Compatibility threshold of the edge-stopping test, in combined standard errors (1 = 1.5 σ).":
    "Seuil de compatibilité du test d'arrêt aux contours, en erreurs types combinées (1 = 1.5 σ).",
  Subsampling: "Sous-échantillonnage",
  "One ray per N×N pixels while moving. When the camera stops, the image fills in to full resolution over N² frames.":
    "Un rayon pour N×N pixels en mouvement. À l'arrêt de la caméra, l'image se complète jusqu'à la pleine résolution en N² images.",
  Realtime: "Temps réel",
  "Dynamic resolution": "Résolution dynamique",
  "When the realtime subsampling alone cannot keep the frame budget, the render scale is lowered (down to half the pixel ratio) — only where a smaller image is measured to be faster —, and raised again when the GPU has room or when it gains nothing. The Game quality turns it on.":
    "Quand le sous-échantillonnage temps réel ne suffit pas à tenir le budget de trame, l'échelle de rendu est abaissée (jusqu'à la moitié du ratio de pixels) — seulement là où une image plus petite s'avère plus rapide —, puis remontée quand le GPU a de la marge ou n'y gagne rien. La qualité Jeu l'active.",
  "Small machines": "Petites machines",
  "Lightening: pixel budget": "Allègement : budget de pixels",
  "Auto (small machines)": "Auto (petites machines)",
  "Proposed when needed": "Proposé au besoin",
  "The device's pixel budget caps the image's resolution even without dynamic resolution. Auto: on a modest device (a tablet, a phone, an integrated GPU). On the iPad the first image was made at the screen's full 4 million pixels — 210 MB of buffers — before the game's 0.9: the page's memory peak, which iOS judges.":
    "Le budget de pixels de l'appareil plafonne la résolution de l'image même sans résolution dynamique. Auto : sur un appareil modeste (tablette, téléphone, GPU intégré). Sur l'iPad, la première image était faite aux 4 millions de pixels de l'écran — 210 Mo de tampons — avant les 0,9 du jeu : le pic de mémoire de la page, celui que juge iOS.",
  "Lightening: aircraft textures": "Allègement : textures des avions",
  "The aircraft's textures at half their size — the real traffic's liveries at 1024 pixels a side instead of 2048, the F-35's and the A320's maps without their finest level —: a quarter of their memory (on the iPad the traffic's were 107 to 171 MB, the A320's 128). Sharper only within a few metres of an aircraft. Auto: on a modest device. Changed: the textures loaded are made again.":
    "Les textures des avions à la moitié de leur taille — les livrées du trafic réel en 1024 pixels de côté au lieu de 2048, les cartes du F-35 et de l'A320 sans leur niveau le plus fin — : le quart de leur mémoire (sur l'iPad, celles du trafic pesaient 107 à 171 Mo, celles de l'A320 128). Plus nettes seulement à quelques mètres d'un avion. Auto : sur un appareil modeste. Changé : les textures chargées sont refaites.",
  "Lightening: compiled kernels kept": "Allègement : noyaux compilés gardés",
  "The ray tracer's compiled kernels kept for two sets of features instead of four (12 specialised modules instead of 32). On the iPad the browser's graphics process grew by ~100 MB with each set — 190 to 440 MB from space to a low flight over the scenery — and iOS closed it past 300 MB. Going back to a set let go compiles it again. Auto: on a modest device.":
    "Les noyaux compilés du lancer de rayons gardés pour deux jeux de fonctions au lieu de quatre (12 modules spécialisés au lieu de 32). Sur l'iPad, le processus graphique du navigateur grossissait d'environ 100 Mo par jeu — de 190 à 440 Mo de l'espace à un vol bas au-dessus du décor — et iOS le fermait passé 300 Mo. Revenir à un jeu abandonné le recompile. Auto : sur un appareil modeste.",
  "Lightening: no traced refinement near the Earth": "Allègement : pas de raffinement tracé près de la Terre",
  "Near the Earth, a still view — the game paused, the aircraft frozen — keeps the flight's realtime image instead of refining a traced one: the ray tracer's quality kernel is not compiled. On the iPad it was a second set of kernels in the browser's graphics process, which iOS closed past 300 MB once the flight's own set compiled. The photo mode still refines. Auto: on a modest device.":
    "Près de la Terre, une vue immobile — le jeu en pause, l'appareil gelé — garde l'image temps réel du vol au lieu d'affiner une image tracée : le noyau de qualité du lancer de rayons n'est pas compilé. Sur l'iPad, c'était un second jeu de noyaux dans le processus graphique du navigateur, qu'iOS fermait passé 300 Mo une fois celui du vol compilé. Le mode photo affine toujours. Auto : sur un appareil modeste.",
  "Lightening: scenery prepared a little at a time": "Allègement : décor préparé pas à pas",
  "The scenery's cells — near buildings, far buildings, forests, streets — prepared two at a time, the nearest buildings first, and their idle workers closed after 15 s; the scene's download cache kept to 32 MB. Nothing is left out: a dense city arrives over a longer time. On the iPad, arriving over Los Angeles, seven preparations at once took the page from 1.9 to 3.2 GB in 8 s and iOS closed the browser's graphics process. Auto: on a modest device.":
    "Les cellules du décor — bâtiments proches et lointains, forêts, rues — préparées deux à la fois, les bâtiments les plus proches d'abord, et leurs workers inactifs fermés après 15 s ; le cache de téléchargement de la scène limité à 32 Mo. Rien n'est retiré : une ville dense arrive en plus de temps. Sur l'iPad, en arrivant au-dessus de Los Angeles, sept préparations simultanées faisaient passer la page de 1,9 à 3,2 Go en 8 s et iOS fermait le processus graphique du navigateur. Auto : sur un appareil modeste.",
  "Lightening: a smaller city around you": "Allègement : une ville moins étendue autour de soi",
  "The far buildings drawn within 8 km instead of 20, in a 32 MB reserve instead of 72; the far street lamps and cars within 4 km instead of 12. The near buildings, forests and streets are kept. Over a dense city this is content left out at a distance, for the memory of a small machine: on the iPad, Los Angeles's scenery took the page past 3 GB. Proposed: never on by itself — offered to you with the lighter settings when the image runs under its floor (on a small machine with the rest, elsewhere last); « Off » refuses it.":
    "Les bâtiments lointains dessinés jusqu'à 8 km au lieu de 20, dans une réserve de 32 Mo au lieu de 72 ; les réverbères et voitures lointains jusqu'à 4 km au lieu de 12. Les bâtiments proches, les forêts et les rues restent. Au-dessus d'une ville dense, c'est du contenu retiré au loin pour la mémoire d'une petite machine : sur l'iPad, le décor de Los Angeles faisait passer la page au-delà de 3 Go. Proposé : jamais allumé de lui-même — il vous est proposé avec les réglages plus légers quand l'image passe sous son plancher (sur une petite machine avec le reste, ailleurs en dernier) ; « Désactivé » le refuse.",
  "Lightening: the scene built on its own": "Allègement : la scène construite seule",
  "The scenery around you — buildings, forests, streets — is built while no cell is being prepared, and the cells wait for it: the two never take memory at the same time. Nothing is left out: the scenery arrives over a longer time. On the iPad over Los Angeles, the full scene and the near and far cells starting together took 1.6 GB in about six seconds and iOS closed the browser's graphics process. Auto: on a modest device.":
    "Le décor autour de soi — bâtiments, forêts, rues — est construit pendant qu'aucune cellule n'est préparée, et les cellules l'attendent : les deux ne prennent jamais de mémoire en même temps. Rien n'est retiré : le décor arrive en un peu plus de temps. Sur l'iPad au-dessus de Los Angeles, la scène complète et les cellules proches et lointaines lancées ensemble prenaient 1,6 Go en six secondes environ et iOS fermait le processus graphique du navigateur. Auto : sur un appareil modeste.",
  "Lightening: the city's cells one at a time": "Allègement : les cellules de la ville une à une",
  "The scenery's cells — the far buildings, the streets, the near buildings' shapes — are prepared one at a time with a short pause between two, instead of two at once: the memory they take while being prepared never piles up. Nothing is left out: a dense city's far buildings appear more slowly. On the iPad over Los Angeles, without the cells the browser held for five minutes; with their flow it was closed. Auto: on a modest device.":
    "Les cellules du décor — bâtiments lointains, rues, formes des bâtiments proches — sont préparées une à une avec une courte pause entre deux, au lieu de deux à la fois : la mémoire qu'elles prennent pendant leur préparation ne s'empile jamais. Rien n'est retiré : les bâtiments lointains d'une ville dense apparaissent plus lentement. Sur l'iPad au-dessus de Los Angeles, sans les cellules le navigateur tenait cinq minutes ; avec leur flot, il était fermé. Auto : sur un appareil modeste.",
  "Lightening: the full scenery built once": "Allègement : le décor complet construit une fois",
  "The full scenery around you waits until the streets around it are prepared (two minutes at most), then is built once with them; the quick first scenery stays shown meanwhile. Without it, the full scenery is built first, then built whole again when its streets arrive, the old one still held. Nothing is left out: the full scenery arrives later. On the iPad over Los Angeles, that second build closed the browser's graphics process. Auto: on a modest device.":
    "Le décor complet autour de soi attend que les rues alentour soient préparées (deux minutes au plus), puis il est construit une seule fois avec elles ; le premier décor rapide reste affiché en attendant. Sans cela, le décor complet est construit d'abord, puis reconstruit en entier quand ses rues arrivent, l'ancien encore gardé. Rien n'est retiré : le décor complet arrive plus tard. Sur l'iPad au-dessus de Los Angeles, ce second build fermait le processus graphique du navigateur. Auto : sur un appareil modeste.",
  "Lightening: a lighter sky map": "Allègement : une carte du ciel plus légère",
  "The Milky Way's map at 2048 × 1024 pixels instead of 4096 × 2048: 21 MB of graphics memory instead of 85. The night sky's band of stars is a little less sharp; the stars themselves are drawn apart and keep their sharpness. Auto: on a modest device. Changed: the map is made again.":
    "La carte de la Voie lactée en 2048 × 1024 pixels au lieu de 4096 × 2048 : 21 Mo de mémoire graphique au lieu de 85. La bande d'étoiles du ciel nocturne est un peu moins nette ; les étoiles elles-mêmes sont dessinées à part et gardent leur netteté. Auto : sur un appareil modeste. Changé : la carte est refaite.",
  "Lightening: aircraft shadow map": "Allègement : carte d'ombre de l'appareil",
  "Lightening: cockpit screens": "Allègement : écrans du cockpit",
  "Lightening: Earth's night and relief maps": "Allègement : cartes de nuit et de relief de la Terre",
  "Lightening: scenery's worker ended after each scene": "Allègement : travailleur du décor arrêté après chaque scène",
  "The background task that prepares the buildings, streets and forests around you is ended once each scene is ready, and started again for the next one: the memory its work used is given back at once. The next scene reads its map data again from the browser's cache. On the iPad over Los Angeles, a full scene left a quarter of a gigabyte more in the page. Auto: on a modest device.":
    "La tâche de fond qui prépare les bâtiments, les rues et les forêts autour de vous est arrêtée dès que chaque scène est prête, puis relancée pour la suivante : la mémoire de son travail est rendue aussitôt. La scène suivante relit ses données cartographiques dans le cache du navigateur. Sur l'iPad au-dessus de Los Angeles, une scène complète laissait un quart de gigaoctet de plus dans la page. Auto : sur un appareil modeste.",
  "The whole Earth's night lights at 1024 pixels a face instead of 2048, and its relief map at half its width: about 27 MB of graphics memory instead of 107. The cities' lights seen from orbit and the far relief are a little softer; the ground near you comes from its own tiles. Auto: on a modest device.":
    "Les lumières de nuit de toute la Terre à 1024 pixels par face au lieu de 2048, et sa carte du relief à la moitié de sa largeur : environ 27 Mo de mémoire graphique au lieu de 107. Les lumières des villes vues de l'orbite et le relief lointain sont un peu plus doux ; le sol près de vous vient de ses propres tuiles. Auto : sur un appareil modeste.",
  "The A320's cockpit screens at 512 pixels each instead of 1024 (drawn at full size, then reduced): 21 MB of graphics memory instead of 85. Their lines and texts are a little softer up close. On the iPad over Los Angeles, the cockpit view left no memory for the landing. Auto: on a modest device.":
    "Les écrans du cockpit de l'A320 à 512 pixels chacun au lieu de 1024 (dessinés en taille réelle, puis réduits) : 21 Mo de mémoire graphique au lieu de 85. Leurs traits et leurs textes sont un peu plus doux de près. Sur l'iPad au-dessus de Los Angeles, la vue cockpit ne laissait plus de mémoire pour l'atterrissage. Auto : sur un appareil modeste.",
  "The aircraft's and the nearest carrier's shadow maps at 1024 pixels a side instead of 2048: 8 MB of graphics memory instead of 32. The shadows the craft casts on itself and on the ground are a little softer. Auto: on a modest device.":
    "Les cartes d'ombre de l'appareil et du porte-avions le plus proche en 1024 pixels de côté au lieu de 2048 : 8 Mo de mémoire graphique au lieu de 32. Les ombres que l'appareil porte sur lui-même et au sol sont un peu plus douces. Auto : sur un appareil modeste.",
  "Temporal reprojection": "Reprojection temporelle",
  Sharpening: "Netteté",
  "Motion blur": "Flou de mouvement",
  "The camera's motion blur while it turns or flies, as a camera films it: each point smeared along the way it moved on the image during a fixed exposure — this share of a 30-image-a-second frame (0.5: 1/60 s, a film camera's 180° shutter), the same at any frame rate. For replays and videos. The ship stays sharp — it moves with the camera. 0: none (the default).":
    "Le flou de mouvement de la caméra quand elle tourne ou vole, comme une caméra le filme : chaque point étalé le long du chemin qu'il a parcouru sur l'image pendant une pose fixe — cette part d'une image à 30 images par seconde (0,5 : 1/60 s, l'obturateur à 180° d'une caméra de cinéma), la même à toute cadence. Pour les replays et les vidéos. Le vaisseau reste net — il bouge avec la caméra. 0 : aucun (par défaut).",
  "Night vision (Purkinje)": "Vision nocturne (Purkinje)",
  "The eye at night: under a twentieth of white the rods take over, blind to red and keen on blue-green — dark scenes bluer and greyer, a moonlit field as one sees it. 0: none.":
    "L'œil la nuit : sous un vingtième du blanc, les bâtonnets prennent le relais, aveugles au rouge et sensibles au bleu-vert — les scènes sombres plus bleues et plus grises, un champ au clair de lune tel qu'on le voit. 0 : aucun.",
  "Detail distance": "Distance de détail",
  "Ground light": "Lumière du sol",
  Photograph: "Photo",
  Relief: "Relief",
  "The aerial photographs the ground is drawn with are lit already: their Sun's shading on the slopes, their shadows. Lit again by our Sun, their relief is shaded twice — at sunset a slope dark in the photograph and dark again. Auto keeps the photograph's own light while our Sun stands near the one it was taken under (Sentinel-2's mid-morning, the IGN's summer noon) and takes the relief's own lighting back as ours moves away from it or sets. Photograph: the photograph's light alone, as taken. Relief: our Sun's lighting on the relief whole, over the photograph's (as before).":
    "Les photos aériennes qui dessinent le sol sont déjà éclairées : l'ombrage de leur Soleil sur les pentes, leurs ombres. Éclairé encore par notre Soleil, leur relief est ombré deux fois — au couchant une pente sombre sur la photo, et sombre encore. Auto garde la lumière de la photo tant que notre Soleil est proche de celui de la prise de vue (le milieu de matinée de Sentinel-2, le midi d'été de l'IGN) et reprend l'éclairage propre du relief quand il s'en éloigne ou se couche. Photo : la lumière de la photo seule, telle que prise. Relief : l'éclairage de notre Soleil sur tout le relief, par-dessus celui de la photo (comme avant).",
  Far: "Loin",
  "Very far": "Très loin",
  "How far the ground's detail is drawn, and how far ahead where the view looks. The trees, buildings, roads and rivers: their box 1.5 or 2 times wider (balanced 3 or 4 km, high 4.5 or 6 km), their rays as far, their budgets as their area (GPU 36 or 64 MiB, the worker's preparation longer); the relief's tiles over windows twice as wide (GPU 256 MiB rather than 64), led towards the ground looked at up to 12 or 20 km; the tiles round the player kept and the next ones loaded ahead. Sharper far off, more to download, more GPU memory, a slower frame where the scenery fills the view. Very far by default; on a modest device (a phone, a tablet, an integrated GPU) with the realtime subsampling on automatic, normal.":
    "Jusqu'où le détail du sol est dessiné, et jusqu'où devant, là où porte le regard. Les arbres, bâtiments, routes et rivières : leur zone 1,5 ou 2 fois plus large (équilibré 3 ou 4 km, élevé 4,5 ou 6 km), leurs rayons aussi loin, leurs budgets à la mesure de leur surface (GPU 36 ou 64 Mio, la préparation du worker plus longue) ; les tuiles du relief sur des fenêtres deux fois plus larges (GPU 256 Mio au lieu de 64), menées vers le sol regardé jusqu'à 12 ou 20 km ; les tuiles autour du joueur gardées, les suivantes chargées d'avance. Plus net au loin, plus à télécharger, plus de mémoire GPU, une image plus lente là où le décor emplit la vue. Très loin par défaut ; sur un appareil modeste (un téléphone, une tablette, un GPU intégré), le sous-échantillonnage du temps réel en automatique : normale.",
  "Sharpness in motion": "Netteté en mouvement",
  "In turns": "En virage",
  "Turns and low flight": "En virage et en vol bas",
  "Denser rays while the image slides fast — one block finer, 4× to 3× — where the history from the previous frames cannot keep up: in a turn (its line of sight turning fast), and with low flight also while the ground seen below slides fast. Sharper then (a turn over the Alps 30.5 to 32.5 dB against the still image, low over Tarifa 36 to 39 dB), the frame slower while it lasts: about three quarters more for the rays in a turn, nearly twice in low flight.":
    "Des rayons plus denses quand l'image glisse vite — un cran plus fin, de 4× à 3× — là où l'image des trames précédentes ne suit plus : en virage (la ligne de visée tournant vite), et avec le vol bas aussi quand le sol vu en dessous défile vite. Plus net alors (un virage au-dessus des Alpes de 30,5 à 32,5 dB face à l'image arrêtée, à basse altitude au-dessus de Tarifa de 36 à 39 dB), l'image plus lente le temps que cela dure : les rayons coûtent environ trois quarts de plus en virage, presque le double en vol bas.",
  "The image sharpened after the temporal reconstruction (AMD's contrast-adaptive RCAS): edges brought back, no halo, noise left alone where the image is flat. 0: none.":
    "L'image affinée après la reconstruction temporelle (RCAS d'AMD, adaptatif au contraste) : les contours retrouvés, sans halo, le bruit laissé tranquille là où l'image est plate. 0 : aucune.",
  "While the camera moves, the previous frames' image is carried over — found by the camera's turn, exact for the sky and the lensed images — and refined by each new frame's rays: a sharp image in motion from few rays. What moved in the scene is taken from the new frame only.":
    "Pendant que la caméra bouge, l'image des trames précédentes est reportée — retrouvée par la rotation de la caméra, exacte pour le ciel et les images lentillées — et affinée par les rayons de chaque nouvelle trame : une image nette en mouvement avec peu de rayons. Ce qui a bougé dans la scène est pris dans la nouvelle trame seulement.",
  "Cloud cover": "Couverture nuageuse",
  "Atmospheric refraction": "Réfraction atmosphérique",
  Mirages: "Mirages",
  "Warm sea": "Mer chaude",
  Inversion: "Inversion",
  "From the weather": "D'après la météo",
  "The mirage the real weather makes plausible — the sea warmer than the air, an inversion aloft, a calm wind — scaled by it: plausible, never observed (the models resolve no layer of a few tens of metres)":
    "Le mirage que la météo réelle rend plausible — la mer plus chaude que l'air, une inversion en altitude, un vent calme — dosé par elle : plausible, jamais observé (les modèles ne résolvent aucune couche de quelques dizaines de mètres)",
  "The layered model's air alone: the Sun flattened at the horizon, no mirage":
    "L'air du modèle stratifié seul : le Soleil aplati à l'horizon, pas de mirage",
  "The sea several degrees warmer than the air: rays turn back up over it — the setting Sun stretched, an inverted image under it":
    "La mer plus chaude que l'air de plusieurs degrés : les rayons y remontent — le Soleil couchant étiré, une image renversée dessous",
  "A warm layer over cool air near the sea: a duct — the horizon raised, the low rays trapped, the setting Sun lost in it":
    "Une couche chaude sur de l'air frais près de la mer : un conduit — l'horizon relevé, les rayons rasants piégés, le Soleil couchant s'y perd",
  "The air near the sea forced into a mirage's profile — illustrative, not the day's air: each ray from the eye traced through its turning points (a worker, about a second; seven for a duct), the sky near the horizon seen where its ray truly goes. Over the sea, at a low height, towards the setting or rising Sun.":
    "L'air près de la mer forcé dans un profil de mirage — illustratif, pas l'air du jour : chaque rayon de l'œil tracé à travers ses points de retournement (dans un worker, environ une seconde ; sept pour un conduit), le ciel près de l'horizon vu là où va vraiment son rayon. Sur la mer, à basse hauteur, vers le Soleil couchant ou levant.",
  "Worlds' relief": "Le relief des mondes",
  "Long shadows of the relief": "Ombres longues du relief",
  "Near the Moon, its measured relief's horizon is baked in every direction (about 50 MB on the GPU, a few seconds): the long shadows of its ranges and craters' rims at the terminator, the Sun's disc setting behind them, seen from afar. Off: the Sun lights each point down to its own slope.":
    "Près de la Lune, l'horizon de son relief mesuré est cuit dans toutes les directions (environ 50 Mo sur le GPU, quelques secondes) : les ombres longues de ses chaînes et des remparts de ses cratères au terminateur, le disque du Soleil qui se couche derrière, vues de loin. Éteint : le Soleil éclaire chaque point selon sa seule pente.",
  "The Earth's air bends the light from beyond it: the Sun, the Moon, the planets and the stars seen half a degree higher at the horizon (the setting Sun flattened, still seen when it is already below; an eclipsed Moon and the Sun seen together — a selenelion), more in cold, dense air. Off: each where it is.":
    "L'air de la Terre courbe la lumière venue d'au-delà : le Soleil, la Lune, les planètes et les étoiles vus un demi-degré plus haut à l'horizon (le Soleil couchant aplati, encore vu alors qu'il est déjà dessous ; une Lune éclipsée et le Soleil vus ensemble — un sélénélion), davantage dans l'air froid et dense. Éteinte : chacun à sa place.",
  "How much of the Earth's cloud map is drawn: 1, its clouds (NASA's Blue Marble); 0, a clear sky everywhere — an eclipse, a landscape, a view from orbit without them.":
    "Part de la carte des nuages de la Terre qui est dessinée : 1, ses nuages (Blue Marble de la NASA) ; 0, un ciel dégagé partout — une éclipse, un paysage, une vue depuis l'orbite sans eux.",
  "The Earth": "La Terre",
  "Space station": "Station spatiale",
  "The International Space Station (NASA's model) on its real orbit: its latest elements from CelesTrak, propagated with SGP4 — where it really is at the scene's date. Flying +XVV, its solar arrays turned to the Sun. The Ranger can dock at Harmony's ports (IDA-2 forward, IDA-3 zenith), rear first.":
    "La Station spatiale internationale (modèle de la NASA) sur son orbite réelle : ses derniers éléments de CelesTrak, propagés avec SGP4 — là où elle se trouve vraiment à la date de la scène. En vol +XVV, ses panneaux solaires tournés vers le Soleil. Le Ranger peut s'amarrer aux ports d'Harmony (IDA-2 avant, IDA-3 zénith), par l'arrière.",
  "Real terrain": "Relief réel",
  "Satellite ground": "Sol satellite",
  Satellite: "Satellite",
  "Satellite + materials": "Satellite + matériaux",
  "Sentinel-2 annual composite and WorldCover 2021 at about 10 m, streamed below 20 km in two pilot regions: Le Bourget and Cévennes. Satellite preserves the real fields and roads; materials adds subtle class-guided detail near the ground. One regional GPU pack at a time (37.3 MiB compressed, 101.3 MiB RGBA fallback). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021), processed by ESA WorldCover consortium. CC BY 4.0. Terrain elevation and aircraft contacts use their own height data.":
    "Composite annuel Sentinel-2 et WorldCover 2021 à environ 10 m, chargés sous 20 km dans deux régions pilotes : Le Bourget et les Cévennes. Satellite conserve les vrais champs et routes ; matériaux ajoute un détail discret guidé par les classes près du sol. Un pack GPU régional à la fois (37,3 MiB compressés, 101,3 MiB en repli RGBA). © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021), processed by ESA WorldCover consortium. CC BY 4.0. Le relief et les contacts de l'avion utilisent leurs propres données d'altitude.",
  "Near the Earth, its real ground: elevation tiles (SRTM's 30 m and national surveys, Mapzen's terrain tiles on AWS Open Data) streamed in around the camera, eight levels from 2.4 km down to 19 m — the mountains, valleys and cliffs where they are —, with their imagery: NASA's down to 611 m (GIBS: the Blue Marble by day, VIIRS's city lights by night), then the satellite's own down to 19 m (Sentinel-2 cloudless 2021 by EOX, 10 m, CC BY-NC-SA 4.0: forests, fields, rocks seen from the air). Off, or while they load: NOAA's global map (4.9 km) with drawn detail, the global day and night maps.":
    "Près de la Terre, son vrai relief : des tuiles d'altitude (le SRTM à 30 m et des relevés nationaux, les tuiles de terrain de Mapzen sur AWS Open Data) chargées autour de la caméra, huit niveaux de 2,4 km à 19 m — montagnes, vallées et falaises là où elles sont —, avec leur imagerie : celle de la NASA jusqu'à 611 m (GIBS : la Blue Marble de jour, les lumières des villes de VIIRS la nuit), puis celle du satellite jusqu'à 19 m (Sentinel-2 cloudless 2021 d'EOX, 10 m, CC BY-NC-SA 4.0 : forêts, champs, roches vus d'avion). Désactivé, ou pendant le chargement : la carte mondiale de la NOAA (4,9 km) avec du détail dessiné, les cartes mondiales de jour et de nuit.",
  "Cloud formations": "Formations nuageuses",
  "From weather": "Selon la météo",
  Lenticular: "Lenticulaires",
  Supercell: "Supercellule",
  "Sea of clouds": "Mer de nuages",
  "Weather cloud detail": "Détail des nuages météo",
  Cinematic: "Cinématique",
  "Shapes the lowest weather layer and adds relief to the global cloud map. Choose cloudy or stormy weather for full formations. Flight conditions stay unchanged.":
    "Façonne la couche météo la plus basse et le relief de la carte mondiale. Choisir un temps nuageux ou orageux pour les formations complètes. Les conditions de vol restent inchangées.",
  "Performance and Balanced alternate samples during steady flight and update all rays during abrupt turns. Ultra and Cinematic refine nearby mist at higher GPU cost.":
    "Performance et Équilibré alternent les échantillons en vol stable et recalculent tous les rayons en virage brusque. Ultra et Cinématique affinent la brume proche et sollicitent davantage le GPU.",
  "Volumetric clouds": "Nuages volumétriques",
  "Near the Earth, its clouds are a volume — from 1.5 km to a top rising with the cover — marched along each ray: lit through themselves, their silhouettes on the horizon and their shadowed flanks. Off: a textured shell (faster).":
    "Près de la Terre, ses nuages forment un volume — de 1.5 km à un sommet qui monte avec la couverture — parcouru le long de chaque rayon : éclairés à travers eux-mêmes, leurs silhouettes sur l'horizon et leurs flancs ombrés. Désactivé : une coque texturée (plus rapide).",
  "Far-field LUT": "LUT de champ lointain",
  "In scenes with only the hole and its disk, a ray every 8 pixels is traced first; between four that escaped untouched, far beyond the disk, where the lensed sky is smooth, the rays are not traced — their sky is interpolated (under a tenth of a pixel of error). The disk, its images and the photon ring are always traced.":
    "Dans les scènes avec seulement le trou et son disque, un rayon tous les 8 pixels est tracé d'abord ; entre quatre rayons échappés intacts, loin au-delà du disque, où le ciel lentillé est lisse, les rayons ne sont pas tracés — leur ciel est interpolé (moins d'un dixième de pixel d'erreur). Le disque, ses images et l'anneau de photons sont toujours tracés.",
  "Frosted panels": "Panneaux givrés",
  "The interface's panels blur the view behind them. The browser redoes that blur every frame the image changes, beside the tracer's work: off, the panels are tinted glass and the frame rate is higher.":
    "Les panneaux de l'interface floutent la vue derrière eux. Le navigateur refait ce flou à chaque image qui change, en plus du travail du traceur : désactivé, les panneaux sont du verre teinté et la fréquence d'images est plus élevée.",
  "Frame rate cap": "Limite de fréquence d'images",
  "Images rendered per second at most. Auto: the machine's cap where the game knows it (60 on an M1 Max, a steady 30 for a while when it is too hot to follow), else as fast as the screen refreshes. A cap under it leaves the GPU room — steadier frames, a cooler laptop — and the automatic subsampling spends that room on a sharper image.":
    "Nombre maximal d'images rendues par seconde. Auto : la limite de la machine quand le jeu la connaît (60 sur un M1 Max, 30 régulières un moment quand il est trop chaud pour suivre), sinon aussi vite que l'écran se rafraîchit. Une limite en dessous laisse de la marge au GPU — images plus régulières, portable plus frais — et le sous-échantillonnage automatique consacre cette marge à une image plus nette.",
  Display: "Écran",
  "Frame budget": "Budget de trame",
  "GPU time per realtime frame that the automatic subsampling aims for: 30 ms ≈ 30 fps, 60 ms ≈ 15 fps with finer blocks (sharper while moving or while time runs). It is fitted to a whole number of the display's refreshes, a tenth under (16 ms on a 60 Hz screen: 15 ms — one refresh, no 30/60 judder).":
    "Temps GPU par trame temps réel visé par le sous-échantillonnage automatique : 30 ms ≈ 30 fps, 60 ms ≈ 15 fps avec des blocs plus fins (plus net en mouvement ou quand le temps s'écoule). Il est ajusté à un nombre entier de rafraîchissements de l'écran, un dixième en dessous (16 ms sur un écran 60 Hz : 15 ms — un rafraîchissement, pas de saccade 30/60).",
  ms: "ms",
  "Temporal blend": "Mélange temporel",
  "Weight of each new realtime sample (1 = no temporal accumulation). Lower = smoother, more ghosting while animating.":
    "Poids de chaque nouvel échantillon temps réel (1 = pas d'accumulation temporelle). Plus bas = plus lisse, plus d'images fantômes pendant l'animation.",
  "RK4 step ε": "Pas RK4 ε",
  "Relative step size of the realtime integrator (step ≈ ε·(r − r₊)).":
    "Taille de pas relative de l'intégrateur temps réel (pas ≈ ε·(r − r₊)).",
  "Max steps": "Pas max",
  "Samples / pixel": "Échantillons / pixel",
  "Samples accumulated when everything is still (Gaussian-filtered, low-discrepancy jitter).":
    "Échantillons accumulés quand tout est immobile (filtre gaussien, gigue à faible discrépance).",
  "Error-controlled RK4": "RK4 à erreur contrôlée",
  "Step doubling + Richardson extrapolation: every step meets the local error tolerance (5th-order accurate).":
    "Doublement du pas + extrapolation de Richardson : chaque pas respecte la tolérance d'erreur locale (précision d'ordre 5).",
  "RK4 tolerance": "Tolérance RK4",
  "Maximum local relative error per step.": "Erreur relative locale maximale par pas.",
  "Adaptive sampling": "Échantillonnage adaptatif",
  "Stop sampling a pixel once the relative standard error of its mean drops below this value (slide fully left for off).":
    "Arrête d'échantillonner un pixel dès que l'erreur type relative de sa moyenne passe sous cette valeur (curseur tout à gauche : désactivé).",
  "Fixed-step scale (upper bound on the step when error control is on).":
    "Échelle du pas fixe (borne supérieure du pas quand le contrôle d'erreur est activé).",
  "Fly Interstellar's Ranger, the camera on one of its attach points. A real flight model: the ship follows the Kerr geodesic in the scene's time, its main engine and RCS give it a proper acceleration (Thrust, in Flight & gravity), its attitude has inertia (reaction wheels), with SAS, attitude holds and autopilots (hold position, circularize, approach the target). Flight data, attitude ball, map with the predicted free-fall path. The hull is lit by the light the tracer sees around the camera — the lensed disk, Gargantua, the sky — with a shadow from the dominant light. Shortcut: K (⇧K: next attach point); ? lists the flight keys. Model: “Interstellar Ranger One” by Max Vizell (Sketchfab), CC BY 4.0, modified.":
    "Pilotez le Ranger d'Interstellar, la caméra sur l'un de ses points de fixation. Un vrai modèle de vol : le vaisseau suit la géodésique de Kerr dans le temps de la scène, son moteur principal et ses RCS lui donnent une accélération propre (Poussée, dans Vol et gravité), son attitude a de l'inertie (roues de réaction), avec SAS, maintiens d'attitude et pilotes automatiques (maintien de position, circularisation, approche de la cible). Données de vol, boule d'attitude, carte avec la trajectoire de chute libre prédite. La coque est éclairée par la lumière que le traceur voit autour de la caméra — le disque lentillé, Gargantua, le ciel — avec l'ombre de la lumière dominante. Raccourci : K (⇧K : point de fixation suivant) ; ? liste les touches de vol. Modèle : « Interstellar Ranger One » par Max Vizell (Sketchfab), CC BY 4.0, modifié.",
  Craft: "Engin",
  "The craft flown ([ and ] in flight). The others coast on Kepler orbits where they were left, or stay docked: docked craft fly together — the one flown pushes the others, their masses added. Lander: “Endurance Lander from Interstellar” by Crusty Bread (Sketchfab), CC BY 4.0, modified. Endurance: “Interstellar | Endurance” by devPilot (Sketchfab), CC BY 4.0, modified. F-35B: “F-35A Lightning II” by shangus930 (Sketchfab), CC BY 4.0, modified. A320: FlightGear's A320-family (Josh Davidson, Jonathan Redpath and its authors), GPL v2, modified. Space Shuttle: FlightGear's SpaceShuttle (Thorsten Renk, Richard Harrison, Chris Kuhn, Wolf and its authors), GPL, modified. H145: FlightGear's EC145 (Heiko Schulz and its authors), GPL v2, modified. EC130: FlightGear's (Heiko Schulz, Melchior Franz, Michael Habarta), GPL v2, modified.":
    "L'engin piloté ([ et ] en vol). Les autres dérivent sur des orbites de Kepler là où on les a laissés, ou restent amarrés : les engins amarrés volent ensemble — celui qu'on pilote pousse les autres, leurs masses additionnées. Lander : « Endurance Lander from Interstellar » par Crusty Bread (Sketchfab), CC BY 4.0, modifié. Endurance : « Interstellar | Endurance » par devPilot (Sketchfab), CC BY 4.0, modifié. F-35B : « F-35A Lightning II » par shangus930 (Sketchfab), CC BY 4.0, modifié. A320 : l'A320-family de FlightGear (Josh Davidson, Jonathan Redpath et ses auteurs), GPL v2, modifiée. Navette spatiale : la SpaceShuttle de FlightGear (Thorsten Renk, Richard Harrison, Chris Kuhn, Wolf et ses auteurs), GPL, modifiée. H145 : l'EC145 de FlightGear (Heiko Schulz et ses auteurs), GPL v2, modifié. EC130 : celui de FlightGear (Heiko Schulz, Melchior Franz, Michael Habarta), GPL v2, modifié.",
  "Space Shuttle": "Navette spatiale",
  "The Space Shuttle in Earth orbit": "La navette spatiale en orbite terrestre",
  "The Space Shuttle's orbiter 340 km up: a winged spacecraft of 99 t on two small orbital engines ([ ]: the other craft).":
    "L'orbiteur de la navette spatiale à 340 km : un vaisseau ailé de 99 t, sur deux petits moteurs orbitaux ([ ] : les autres engins).",
  "The Space Shuttle (when another craft is flown): 340 km up at the start":
    "La navette spatiale (quand un autre engin est piloté) : à 340 km au départ",
  "The Space Shuttle's orbiter: 99 t, a winged spacecraft — flies its orbit on two small engines, comes home as a glider; 340 km up at the start":
    "L'orbiteur de la navette spatiale : 99 t, un vaisseau ailé — il manœuvre en orbite sur deux petits moteurs et rentre en planeur ; à 340 km au départ",
  "The Ranger: 40 t, the agile one — lands, docks by its rear hatch":
    "Le Ranger : 40 t, l'agile — se pose, s'amarre par son écoutille arrière",
  "The Lander: 160 t, heavy-lift, lands — docks by its dorsal hatch; 500 km up at the start":
    "Le Lander : 160 t, transport lourd, se pose — s'amarre par son écoutille dorsale ; à 500 km d'altitude au départ",
  "The Endurance: 900 t, the ring ship — docks by its hub's ends, never lands; 800 km up at the start":
    "L'Endurance : 900 t, le vaisseau-anneau — s'amarre par les extrémités de son moyeu, ne se pose jamais ; à 800 km d'altitude au départ",
  "The F-35 Lightning II (B or C, its version below): 20 t, a fighter for the Earth's air — chosen, it waits lined up on the nearest runway":
    "Le F-35 Lightning II (B ou C, sa version plus bas) : 20 t, un chasseur pour l'air de la Terre — choisi, il attend aligné sur la piste la plus proche",
  "Heat haze": "Distorsion de chaleur",
  "The jet's hot exhaust bending the light: the background seen through it shimmers, strongest with the afterburner lit.":
    "Les gaz chauds du réacteur courbent la lumière : le décor vu à travers eux ondule, surtout postcombustion allumée.",
  "Flight shake": "Tremblements en vol",
  "Every craft's view shaken by its flight, from the seat and the chase: the runway under the wheels, the buffet near the stall, the transonic buffet through Mach 1, the afterburner's rumble, the touchdown's jolt, the re-entry's plasma. Smooth air does not shake. 0: steady.":
    "La vue de chaque appareil secouée par son vol, du siège et en poursuite : la piste sous les roues, le tremblement à l'approche du décrochage, le tremblement transsonique à Mach 1, le grondement de la postcombustion, le choc du toucher, le plasma de la rentrée. L'air calme ne secoue pas. 0 : stable.",
  "Where the camera is fixed on the hull.": "Où la caméra est fixée sur la coque.",
  "Cockpit, the pilot's seat": "Cockpit, le siège du pilote",
  "Cabin, free — the keys move about it": "Cabine, libre — les touches s'y déplacent",
  "Hull quarter (film)": "Trois-quarts de coque (film)",
  "Chase, above the tail": "Poursuite, au-dessus de la queue",
  "Dorsal, behind the cockpit": "Dorsale, derrière le cockpit",
  Wingtip: "Bout d'aile",
  Belly: "Ventre",
  "Nose, looking back": "Nez, regard vers l'arrière",
  "Docking camera, rear hatch": "Caméra d'amarrage, sas arrière",
  "Outside, around the ship": "Extérieur, autour du vaisseau",
  "Outside, free": "Extérieur, libre",
  "Fly-by, the ship passing": "Survol, le vaisseau qui passe",
  "Docking camera, on the target's port (the ISS, a craft)": "Caméra d'amarrage, sur le port de la cible (l'ISS, un engin)",
  "Ranger engine": "Moteur du Ranger",
  "The Ranger's engine. The path stays exact either way (proper acceleration along the Kerr geodesic); only the engine's performance changes. Crew: a few g converted with the hole's mass (1 g = 1.6 × 10⁻⁵ c²/M at 10⁸ M☉) — Gargantua's pull at 60 M is 17 g, so leaving it takes a spiral.":
    "Le moteur du Ranger. La trajectoire reste exacte dans les deux cas (accélération propre le long de la géodésique de Kerr) ; seules les performances du moteur changent. Équipage : quelques g convertis avec la masse du trou (1 g = 1.6 × 10⁻⁵ c²/M à 10⁸ M☉) — l'attraction de Gargantua à 60 M est de 17 g, donc s'en échapper demande une spirale.",
  Cinema: "Cinéma",
  "The thrust above: thousands of g for a hole of 10⁸ M☉ — a hypothetical engine, g-load not survivable; burns are quasi-impulsive":
    "La poussée ci-dessus : des milliers de g pour un trou de 10⁸ M☉ — un moteur hypothétique, facteur de charge non survivable ; poussées quasi impulsionnelles",
  Crew: "Équipage",
  "0.1–3 g: burns last days, transfers are spirals (the low-thrust autopilot flies them)":
    "0.1–3 g : les poussées durent des jours, les transferts sont des spirales (le pilote automatique à faible poussée les effectue)",
  "Crew engine": "Moteur Équipage",
  "Proper acceleration of the Crew engine, in Earth gravities (what the crew feels at full throttle).":
    "Accélération propre du moteur Équipage, en gravités terrestres (ce que ressent l'équipage plein gaz).",
  "Auto warp for manoeuvres": "Accélération du temps auto en manœuvre",
  "On, executing a plan sets the warp itself: fast through the coasts, slow for the burns. Off, the warp is yours, live (, and . or the time bar), never faster than the autopilot's — a coast faster would pass the burn, a burn faster would overshoot its Δv. Also AUTO on the time bar while a plan is set.":
    "Activée, l'exécution d'un plan règle elle-même l'accélération : rapide pendant les phases balistiques, lente pendant les poussées. Désactivée, l'accélération est à vous, en direct (, et . ou la barre de temps), jamais plus rapide que celle du pilote automatique — une phase balistique plus rapide dépasserait la poussée, une poussée plus rapide dépasserait son Δv. Aussi AUTO sur la barre de temps quand un plan est défini.",
  "Exhaust speed": "Vitesse d'éjection",
  "Effective exhaust speed vₑ (1 c: a photon rocket).": "Vitesse d'éjection effective vₑ (1 c : une fusée à photons).",
  "Mass ratio": "Rapport de masse",
  "Initial mass over dry mass m₀/m_dry: the budget is vₑ ln(m₀/m_dry) of rapidity (≈ Δv for small values).":
    "Masse initiale sur masse à sec m₀/m_dry : le budget est de vₑ ln(m₀/m_dry) en rapidité (≈ Δv pour de petites valeurs).",
  Lighting: "Éclairage",
  "Gain on the light the hull receives. 1 is physical: the hull receives a few hundred times less light than the disk's surface brightness (the disk covers a small part of its sky), so against it the ship is mostly a silhouette with lit edges — the strongest contrasts (default). Films often light it far more.":
    "Gain sur la lumière reçue par la coque. 1 est physique : la coque reçoit quelques centaines de fois moins de lumière que la luminance de surface du disque (le disque couvre une petite partie de son ciel), donc devant lui le vaisseau est surtout une silhouette aux bords éclairés — les contrastes les plus forts (par défaut). Les films l'éclairent souvent bien davantage.",
  "Ranger: appearance": "Ranger : apparence",
  "Hull brightness": "Luminosité de la coque",
  "Albedo of the hull plating (panels vary slightly, seams and wear are darker). The Ranger of the film is a light grey.":
    "Albédo du revêtement de la coque (les panneaux varient légèrement, les joints et l'usure sont plus sombres). Le Ranger du film est gris clair.",
  Metalness: "Métallicité",
  "Metalness of the plating: 0 a painted hull, 1 bare metal (mirror-like, coloured reflections of the disk).":
    "Métallicité du revêtement : 0 une coque peinte, 1 du métal nu (comme un miroir, reflets colorés du disque).",
  "Clear coat": "Vernis transparent",
  "A thin glossy varnish over the paint: sharp reflections of the disk on top of the satin plating, strongest at grazing angles (Fresnel).":
    "Un fin vernis brillant sur la peinture : reflets nets du disque par-dessus le revêtement satiné, plus forts aux incidences rasantes (Fresnel).",
  Roughness: "Rugosité",
  "Roughness scale of the plating: lower is glossier (sharper reflections of the disk).":
    "Échelle de rugosité du revêtement : plus bas, plus brillant (reflets du disque plus nets).",
  "Turn rate": "Vitesse de rotation",
  "Top turning rate of the attitude control (SAS, holds, the autopilots' turns).":
    "Vitesse de rotation maximale du contrôle d'attitude (SAS, maintiens, rotations des pilotes automatiques).",
  "Ranger handling": "Maniabilité du Ranger",
  "The Endurance by Gargantua": "L'Endurance près de Gargantua",
  "The mothership on its orbit about the hole, at its true size: the Ranger 150 m off its fore port at a quarter of light's speed — dock (B: auto-dock), fly the Endurance ([ ]), undock and fly the Ranger back.":
    "Le vaisseau-mère sur son orbite autour du trou, à sa vraie taille : le Ranger à 150 m de son port avant, au quart de la vitesse de la lumière — amarrez-vous (B : amarrage auto), pilotez l'Endurance ([ ]), désamarrez et reprenez le Ranger.",
  "The film's docking at Mann": "L'amarrage du film, à Mann",
  "The Endurance tumbling at 3 rpm on Mann's orbit, the Ranger 150 m off its hub: match its turn about its axis, then dock (B: auto-dock flies its turn ahead).":
    "L'Endurance en vrille à 3 tr/min sur l'orbite de Mann, le Ranger à 150 m de son moyeu : égalez sa rotation autour de son axe, puis amarrez-vous (B : l'amarrage auto vole sa rotation en avance).",
  "Gargantua: the Ranger by the Endurance": "Gargantua : le Ranger près de l'Endurance",
  "Mann: the tumbling Endurance": "Mann : l'Endurance en vrille",
  "How much the Ranger, the Lander and the Endurance help. Manual: no SAS — the stick turns the craft faster and faster, a turn kept until stopped by hand. Realistic: the SAS as the pilot sets it (T). Assisted: the SAS always on; within 1 km of a craft or the station, the RCS let go holds the drift against it at nothing. Beginner: the same within 2 km, at half the turning rates. ⇧X: back to a stable craft in any — the turn stopped, over a ground a hover, in orbit prograde held.":
    "Combien le Ranger, le Lander et l'Endurance aident. Manuel : pas de SAS — le manche fait tourner le vaisseau de plus en plus vite, une rotation garde son élan jusqu'à être arrêtée à la main. Réaliste : le SAS comme le pilote le règle (T). Assisté : le SAS toujours actif ; à moins d'1 km d'un vaisseau ou de la station, le RCS relâché annule la dérive par rapport à lui. Débutant : la même chose à moins de 2 km, à la moitié des vitesses de rotation. ⇧X : retour à un vaisseau stable à tout niveau — la rotation arrêtée, au-dessus d'un sol un vol stationnaire, en orbite le prograde maintenu.",
  "No SAS: a turn kept until stopped by hand": "Pas de SAS : une rotation garde son élan jusqu'à l'arrêt manuel",
  "The SAS as the pilot sets it": "Le SAS comme le pilote le règle",
  "SAS always; the drift held near a craft": "SAS toujours ; la dérive annulée près d'un vaisseau",
  "The same, gentle rates": "La même chose, rotations douces",
  "Infinite propellant": "Ergols infinis",
  "The spacecraft's tanks never empty (with the crew engine's propellant on): every burn free, the mass kept full.":
    "Les réservoirs des vaisseaux ne se vident jamais (avec les ergols du moteur réaliste actifs) : chaque poussée est gratuite, la masse reste pleine.",
  "Turn acceleration": "Accélération en rotation",
  "Angular acceleration of the reaction wheels and the RCS: how fast a turn starts and stops.":
    "Accélération angulaire des roues de réaction et des RCS : la rapidité avec laquelle une rotation démarre et s'arrête.",
  "RCS authority": "Autorité des RCS",
  "RCS translation (IJKL / HN, the autopilots' fine corrections), as a fraction of the main engine's thrust.":
    "Translation RCS (IJKL / HN, corrections fines des pilotes automatiques), en fraction de la poussée du moteur principal.",
  "Free look: yaw": "Vue libre : lacet",
  "The camera turned on its mount (the ship keeps its attitude).": "La caméra tournée sur son support (le vaisseau garde son attitude).",
  "Free look: pitch": "Vue libre : tangage",
  "Crash speed": "Vitesse d'écrasement",
  "Ground & air": "Sol et air",
  "Ballistic coefficient": "Coefficient balistique",
  "m/(C_D A): how hard the air brakes what has no shape of its own (the predictions, the station). The flown craft has its own aerodynamics.":
    "m/(C_D A) : la force avec laquelle l'air freine ce qui n'a pas de forme propre (les prédictions, la station). L'engin piloté a sa propre aérodynamique.",
  "kg/m²": "kg/m²",
  "Flight in the air": "Vol atmosphérique",
  "How the Ranger and the Lander are flown in the air (F cycles; the Endurance flies as a rocket). The physics are the same — the air's lift, drag, heat and moments.":
    "Comment le Ranger et le Lander se pilotent dans l'air (F alterne ; l'Endurance vole comme une fusée). La physique est la même — portance, traînée, échauffement et moments de l'air.",
  Rocket: "Fusée",
  "As in space: the stick turns the craft, the throttle pushes along its nose; the air acts on it":
    "Comme dans l'espace : le manche fait tourner l'engin, les gaz poussent selon son nez ; l'air agit sur lui",
  Plane: "Avion",
  "The control surfaces: the stick asks for turn rates; let go, the flight path and the bank are held, the turns coordinated, the stall kept off":
    "Les gouvernes : le manche demande des vitesses de rotation ; relâché, la trajectoire et l'inclinaison sont maintenues, les virages coordonnés, le décrochage évité",
  Computer: "Ordinateur",
  "The flight computer flies a velocity: the throttle sets the speed (0: a hover), the stick the climb and the heading, roll slides sideways":
    "L'ordinateur de vol pilote une vitesse : les gaz règlent la vitesse (0 : vol stationnaire), le manche la montée et le cap, le roulis fait glisser latéralement",
  Antigravity: "Antigravité",
  "With the flight computer: the hold against gravity and the air is free — no thrust, no propellant (⇧F).":
    "Avec l'ordinateur de vol : le maintien contre la gravité et l'air est gratuit — sans poussée, sans ergols (⇧F).",
  Damage: "Dégâts",
  "The air can destroy the craft: its heat shield or hull past their temperature limits, or a load past its structure. Off: alarms only.":
    "L'air peut détruire l'engin : son bouclier thermique ou sa coque au-delà de leurs limites de température, ou une charge au-delà de sa structure. Désactivé : alarmes seulement.",
  "Ranger status": "État du Ranger",
  "The telemetry panel shows what the ship is doing: the body of its sphere of influence, landed / suborbital / in orbit / escaping, its orbit and the target.":
    "Le panneau de télémétrie montre ce que fait le vaisseau : le corps de sa sphère d'influence, posé / suborbital / en orbite / en évasion, son orbite et la cible.",
  Displays: "Affichages",
  "Future path in the view": "Trajectoire future dans la vue",
  "The cyan tube of the ship's predicted path, drawn in the view (Y while flying). The map shows it either way.":
    "Le tube cyan de la trajectoire prédite du vaisseau, tracé dans la vue (Y en vol). La carte l'affiche dans tous les cas.",
  "Pitch ladder": "Échelle de tangage",
  "Near a world: a ladder every 5° above its horizon (solid) and below it (dashed), drawn in the view where it is — how far the view and the nose are above or below the horizon (no line across the screen for the horizon itself).":
    "Près d'un monde : un barreau tous les 5° au-dessus de son horizon (plein) et en dessous (pointillé), tracé dans la vue là où il est — de combien la vue et le nez sont au-dessus ou au-dessous de l'horizon (sans trait en travers de l'écran pour l'horizon lui-même).",
  "HUD aids": "Aides HUD",
  "Heading tape": "Bande de cap",
  "Near a world: the compass bearing at the top of the view (its north); carets for the nose (amber), the track (green) and the target (orange).":
    "Près d'un monde : le relèvement compas en haut de la vue (son nord) ; des repères pour le nez (ambre), la route (vert) et la cible (orange).",
  "Bank scale": "Échelle d'inclinaison",
  "Near a world: the scale fixed to the craft, its pointer to the sky's up — the bank, red past 60°.":
    "Près d'un monde : l'échelle fixée à l'engin, son index vers le haut du ciel — l'inclinaison, rouge au-delà de 60°.",
  "Radial and normal in the view": "Radial et normal dans la vue",
  "The orbital markers drawn in the view as on the attitude ball: radial out / in (cyan), normal / anti-normal (magenta). (The target has its lock: a ring, its name and distance.)":
    "Les marqueurs orbitaux tracés dans la vue comme sur la boule d'attitude : radial sortant / entrant (cyan), normal / anti-normal (magenta). (La cible a son verrouillage : un anneau, son nom et sa distance.)",
  "Arrows to markers off screen": "Flèches vers les marqueurs hors écran",
  "When the prograde, the burn or the docking port is out of the view, an arrow at the screen's edge points to it (the target's lock has its own).":
    "Quand le prograde, la poussée ou le port d'amarrage sort de la vue, une flèche au bord de l'écran le désigne (le verrouillage de la cible a la sienne).",
  "Angle of attack & sideslip": "Incidence et dérapage",
  "In the air, over the flight path vector: a green bracket on the best lift-to-drag incidence, an amber tick at 85 % of the stall and a red bar at the stall — the nose symbol among them shows the margin; α in figures; the sideslip ball under the flight path.":
    "Dans l'air, sur le vecteur trajectoire : un crochet vert à l'incidence de finesse maximale, un trait ambre à 85 % du décrochage et une barre rouge au décrochage — le symbole du nez entre eux indique la marge ; α en chiffres ; la bille de dérapage sous la trajectoire.",
  "Energy chevron & load": "Chevron d'énergie et facteur de charge",
  "In the air: a chevron beside the flight path vector — above its wings the craft gains speed, below it loses it (the climb angle that speed rate would buy); the load in g against the craft's limit.":
    "Dans l'air : un chevron à côté du vecteur trajectoire — au-dessus de ses ailes l'engin accélère, en dessous il ralentit (l'angle de montée que ce taux de vitesse permettrait) ; la charge en g face à la limite de l'engin.",
  "Flight director": "Directeur de vol",
  "In the air with the flight computer: a magenta cue where it wants the flight path (its climb angle and heading) — put the flight path vector on it. On an ILS approach, flown by the autopilot or by hand, the same cue on the approach's guidance (PLAN-APPROCHES AP7b).":
    "Dans l'air avec l'ordinateur de vol : un repère magenta là où il veut la trajectoire (son angle de montée et son cap) — placez-y le vecteur trajectoire. Sur une approche ILS, volée par le pilote automatique ou à la main, le même repère sur le guidage de l'approche (PLAN-APPROCHES AP7b).",
  "Predicted path in the view": "Trajectoire prédite dans la vue",
  "The ship's predicted free fall drawn in perspective over the view (cyan dashes), hidden where its body stands in front of it — both universes (on Gargantua's side the lensed tube, Y, draws it instead when on).":
    "La chute libre prédite du vaisseau tracée en perspective sur la vue (tirets cyan), masquée là où son corps la cache — dans les deux univers (côté Gargantua, le tube lentillé, Y, la trace à la place quand il est activé).",
  "Places to come": "Positions à venir",
  "Where the ship will be in 10, 30 and 60 s, and a quarter of the orbit on: hollow rings in the view, dated.":
    "Où sera le vaisseau dans 10, 30 et 60 s, et un quart d'orbite plus loin : des anneaux creux dans la vue, datés.",
  "Impact & entry points": "Points d'impact et d'entrée",
  "Where the predicted path meets the ground (a red reticle on the spot, as the ground turns now) or the air's top (amber, the entry), or Gargantua's horizon — with the countdown; off screen, an arrow at the edge.":
    "Où la trajectoire prédite rencontre le sol (un réticule rouge sur le point, selon la rotation actuelle du sol) ou le sommet de l'atmosphère (ambre, l'entrée), ou l'horizon de Gargantua — avec le compte à rebours ; hors écran, une flèche au bord.",
  "Runway & approach": "Piste et approche",
  "A320: runway & glide in the cockpit": "A320 : piste et glide dans le poste",
  "In the A320's cockpit, the F-35's runway aid drawn over the view: the runway's outline, its centreline 15 km back, the glide path's aim point and the craft on it, the offsets, FLARE (the real A320 has no head-up display: an aid of the game's).":
    "Dans le poste de l'A320, l'aide à la piste du F-35 dessinée sur la vue : le contour de la piste, son axe prolongé sur 15 km, le point visé du glide et l'avion dessus, les écarts, FLARE (le vrai A320 n'a pas de collimateur tête haute : une aide du jeu).",
  "All the airport's runways": "Toutes les pistes de l'aéroport",
  Approaches: "Approches",
  kt: "kt",
  "The localizer's ident in Morse": "L'indicatif du localizer en morse",
  "Once the approach's localizer is received, its ident keyed in Morse in the headset (1 020 Hz, about 7 words a minute) — the aid identified before it is flown (PLAN-APPROCHES AP9). The sound on.":
    "Dès que le localizer de l'approche est reçu, son indicatif en morse dans le casque (1 020 Hz, environ 7 mots par minute) — l'aide identifiée avant d'être volée (PLAN-APPROCHES AP9). Le son activé.",
  "Marker beacons": "Radiobalises (markers)",
  "Over the approach's marker beacons (nav.dat's): the outer's 400 Hz dashes, the middle's 1 300 Hz dot-dash, the inner's 3 000 Hz dots, as long as the craft is in their fan.":
    "Au-dessus des radiobalises de l'approche (celles de nav.dat) : les traits à 400 Hz de l'extérieure, le point-trait à 1 300 Hz de la médiane, les points à 3 000 Hz de l'intérieure, tant que l'appareil est dans leur faisceau.",
  "The approach drawn on the maps": "L'approche tracée sur les cartes",
  "The approach chosen (cyan) or flown (magenta) on the tactical map, the HUD's radar and the F-35's TSD: its localizer's cone, its fixes and their altitudes, the join planned, the missed approach, the hold.":
    "L'approche choisie (cyan) ou volée (magenta) sur la carte tactique, le radar du HUD et la TSD du F-35 : le cône de son alignement, ses repères et leurs altitudes, la jonction prévue, la remise de gaz, l'attente.",
  "The approach's vertical profile": "Le profil vertical de l'approche",
  "Under the tactical map, the approach's vertical profile: the relief under the final, the slope, the fixes at their altitudes, the craft (the map's PROF button sets it too).":
    "Sous la carte tactique, le profil vertical de l'approche : le relief sous la finale, la pente, les repères à leurs altitudes, l'appareil (le bouton PROF de la carte le règle aussi).",
  "Most tail wind the automatic choice accepts": "Vent arrière maximal du choix automatique",
  "The automatic choice of an approach leaves out a runway's end with more tail wind than this (10 kt by default, as a controller would); from 5 kt the end into the wind comes first.":
    "Le choix automatique d'une approche écarte une extrémité de piste avec plus de vent arrière que ceci (10 kt par défaut, comme un contrôleur) ; dès 5 kt, l'extrémité face au vent passe d'abord.",
  "Built approaches listed": "Approches construites dans les listes",
  "Besides the real approaches (nav.dat, the FAA's), the ones the game builds for a runway without any (a 3° slope on its axis) in the wheel's and the airfield card's lists. The automatic choice still takes a built one where there is no real one.":
    "En plus des approches réelles (nav.dat, celles de la FAA), celles que le jeu construit pour une piste qui n'en a pas (une pente de 3° dans son axe), dans les listes de la roue et de la fiche du terrain. Le choix automatique prend toujours une approche construite là où il n'y en a pas de réelle.",
  "Besides the runway landed on (always shown), the airport's other runways on the HUD: their outlines toned down, their numbers at their ends — to see which is which at a big airport (PLAN-APPROCHES AP7; on by default, Sam's choice).":
    "En plus de la piste d'atterrissage (toujours affichée), les autres pistes de l'aéroport au HUD : leur contour atténué, leurs numéros à leurs extrémités — pour s'y retrouver dans un grand aéroport (PLAN-APPROCHES AP7 ; activé par défaut, choix de Sam).",
  "The runway in reach (the entry's, or the nearest within 80 km): its outline where it is, its centreline 15 km back, the aim point of the glide path — the flight path vector on it, the craft on its glide path —, the distance and the offset from the axis, the glide path's error on the final, FLARE.":
    "La piste à portée (celle de l'entrée, ou la plus proche à moins de 80 km) : son contour là où elle est, son axe sur 15 km en arrière, le point visé du plan de descente — le vecteur trajectoire dessus, l'engin sur son plan —, la distance et l'écart à l'axe, l'erreur de plan en finale, FLARE.",
  "Vertical landing": "Atterrissage vertical",
  "Low and slow over the ground: a drift scope (the velocity over the ground, heading up), the vertical speed, the height, the stop burn's countdown (when full thrust must start to stop at the ground), the touchdown spot in the view.":
    "Bas et lent au-dessus du sol : un indicateur de dérive (la vitesse sol, cap en haut), la vitesse verticale, la hauteur, le compte à rebours de la poussée d'arrêt (quand la pleine poussée doit commencer pour s'arrêter au sol), le point de toucher dans la vue.",
  "Interface scale": "Échelle de l'interface",
  "The panels, the menus, the dock and the key hints, larger or smaller (the HUD's symbols keep their size).":
    "Les panneaux, les menus, le dock et les aides de touches, plus grands ou plus petits (les symboles du HUD gardent leur taille).",
  Accessibility: "Accessibilité",
  "Marker colours": "Couleurs des marqueurs",
  "The colours of the flight markers (prograde, radial, normal, target, burn, dock).":
    "Les couleurs des marqueurs de vol (prograde, radial, normal, cible, poussée, amarrage).",
  Default: "Par défaut",
  "Okabe–Ito": "Okabe–Ito",
  "A palette told apart with any colour vision (each pair of markers also has its own shape)":
    "Une palette distinguable quelle que soit la vision des couleurs (chaque paire de marqueurs a aussi sa propre forme)",
  "Reduce motion": "Réduire les animations",
  "No blinking alerts or markers, no sliding or fading panels (the system's own setting is followed too).":
    "Pas d'alertes ni de marqueurs clignotants, pas de panneaux qui glissent ou s'estompent (le réglage du système est aussi respecté).",
  "Key hints": "Aides de touches",
  "The keys that matter now — flying by hand, on an autopilot, landed, in the air, docking, on foot — in a strip at the bottom left, shown when the flight's phase changes, fading after a few seconds.":
    "Les touches utiles maintenant — pilotage manuel, pilote automatique, posé, dans l'air, amarrage, à pied — dans un bandeau en bas à gauche, affiché quand la phase de vol change, s'estompant après quelques secondes.",
  "Show licenses on screen": "Afficher les licences à l'écran",
  Verification: "Vérification",
  "Watch the invariants": "Surveiller les invariants",
  "Every frame, the game's own monitor (__bh.verify) checks that at most one automation flies the aircraft, that the A320 carries none of the F-35's, that nothing flies an abandoned jet, and that each change of automation is one the declared machine allows. The line below says what it sees; its witness proves it sees.":
    "À chaque image, le moniteur du jeu (__bh.verify) vérifie qu'un seul automatisme au plus vole l'avion, que l'A320 n'en porte aucun du F-35, que rien ne vole un avion abandonné, et que chaque changement d'automatisme est permis par la machine déclarée. La ligne dessous dit ce qu'il voit ; son témoin prouve qu'il voit.",
  "Not watching": "Pas de surveillance",
  "Clean — {0} frames, now {1}": "Propre — {0} images, maintenant {1}",
  "{0} violation(s): {1}": "{0} violation(s) : {1}",
  Witness: "Témoin",
  Reset: "Remettre à zéro",
  "witness caught: the monitor sees": "témoin détecté : le moniteur voit",
  "witness MISSED: the monitor is blind": "témoin MANQUÉ : le moniteur est aveugle",
  "Show or hide the data source and license attributions at the bottom right of the screen (IGN, OpenStreetMap, ESA, Overture, CAMS, traffic).":
    "Afficher ou cacher les mentions de sources et licences en bas à droite de l'écran (IGN, OpenStreetMap, ESA, Overture, CAMS, trafic).",
  "3D attitude ball (navball)": "Boule d'attitude 3D (navball)",
  "Show or hide the 3D attitude ball (navball) at the bottom center of the flight HUD.":
    "Afficher ou masquer la boule d'attitude 3D (navball) en bas au centre du HUD de vol.",
  "Burn cue": "Repère de poussée",
  "With a flight plan: the next burn — its countdown, its Δv, how long the engine needs —, and the aim: a ring about the manoeuvre marker, green within 2° of the nose, amber within 10°, red beyond; TURN TO THE BURN when it is near and the craft is not turned.":
    "Avec un plan de vol : la prochaine poussée — son compte à rebours, son Δv, la durée nécessaire au moteur —, et la visée : un anneau autour du marqueur de manœuvre, vert à moins de 2° du nez, ambre à moins de 10°, rouge au-delà ; TURN TO THE BURN quand elle est proche et que l'engin n'est pas orienté.",
  "Docking guide": "Guide d'amarrage",
  "Near a free port: gates along its axis (5 to 100 m out) to fly through, a scope looking down the axis — the offset across it, its drift over 10 s —, the range, the closing rate (green slow, amber fast, red too fast that near), the ports' angle.":
    "Près d'un port libre : des portes le long de son axe (de 5 à 100 m) à franchir, un viseur regardant dans l'axe — l'écart latéral, sa dérive sur 10 s —, la distance, la vitesse de rapprochement (vert lente, ambre rapide, rouge trop rapide si près), l'angle entre les ports.",
  "Relativity box": "Encadré relativité",
  "Near Gargantua: the ship's clock rate dτ/dt, its speed against the local observer and γ, the sky ahead's Doppler factor, the orbit's energy (bound and the margin to escape, or escaping), the radius against the ISCO, the photon orbit and the horizon (red inside), the tide per metre; the radial-in marker named: the way to the hole.":
    "Près de Gargantua : le rythme de l'horloge du vaisseau dτ/dt, sa vitesse par rapport à l'observateur local et γ, le facteur Doppler du ciel devant, l'énergie de l'orbite (liée et la marge avant l'évasion, ou en évasion), le rayon comparé à l'ISCO, à l'orbite des photons et à l'horizon (rouge à l'intérieur), la marée par mètre ; le marqueur radial entrant nommé : la direction du trou.",
  "Aids on the cockpit's screens": "Aides sur les écrans du cockpit",
  "Landing gear by itself": "Train d'atterrissage automatique",
  "The gear lowered and raised by itself — below 600 m over the ground, on the ground —, as it was before it was commanded. Off: you lower it (G, the cockpit's GEAR lever, a controller), an alarm sounds if it is up low and slow, and a landing gear up is on the belly. The autopilots lower it themselves either way.":
    "Le train sorti et rentré de lui-même — sous 600 m au-dessus du sol, au sol —, comme avant qu'il ne soit commandé. Désactivé : c'est vous qui le sortez (G, le levier GEAR du cockpit, une manette), une alarme sonne s'il est rentré bas et lent, et un atterrissage train rentré se fait sur le ventre. Les autopilotes le sortent d'eux-mêmes dans tous les cas.",
  "Cabin lighting": "Éclairage de la cabine",
  "The cabin's ceiling lights — the cockpit's CABIN knob (turn it, or the wheel over it). By night — no sunlight on the ship: the Sun set, eclipsed, behind the world — they dim to a third by themselves, the screens then lighting the cabin. 0: off, the screens and the outside alone.":
    "Les plafonniers de la cabine — le bouton CABIN du cockpit (le tourner, ou la molette dessus). De nuit — pas de soleil sur le vaisseau : couché, éclipsé, derrière le monde — ils baissent d'eux-mêmes au tiers, les écrans éclairant alors la cabine. 0 : éteints, les écrans et le dehors seuls.",
  "Night lighting (red)": "Éclairage de nuit (rouge)",
  "The cabin lit red, dim — the eyes kept for the dark outside: the cockpit's NIGHT switch.":
    "La cabine éclairée en rouge, faiblement — les yeux gardés pour le noir du dehors : l'interrupteur NIGHT du cockpit.",
  "Navigation lights": "Feux de navigation",
  "The Ranger's navigation lights — red on the left, green on the right, white aft: the cockpit's NAV switch.":
    "Les feux de navigation du Ranger — rouge à gauche, vert à droite, blanc à l'arrière : l'interrupteur NAV du cockpit.",
  "Strobe lights": "Feux anticollision",
  "The Ranger's white anti-collision flashes: the cockpit's STROBE switch.":
    "Les éclats blancs anticollision du Ranger : l'interrupteur STROBE du cockpit.",
  "Landing lights": "Phares d'atterrissage",
  "The Ranger's landing lights, ahead and down: the cockpit's LAND LT switch.":
    "Les phares d'atterrissage du Ranger, devant et vers le bas : l'interrupteur LAND LT du cockpit.",
  "The cabin's screens get the HUD's aids: the PFD the flight path through the air, the angle-of-attack bracket and stall marks, the energy chevron, the sideslip ball, the flight director and a heading tape; NAV an approach view of the runway with its localizer and glide path deviations; DOCKING the oriented scope, or LANDING near the ground (drift, vertical speed, the stop burn); PLAN the next burn's countdown and aim; CLOCKS dτ/dt near Gargantua.":
    "Les écrans de la cabine reçoivent les aides du HUD : le PFD la trajectoire dans l'air, le crochet d'incidence et les repères de décrochage, le chevron d'énergie, la bille de dérapage, le directeur de vol et une bande de cap ; NAV une vue d'approche de la piste avec ses écarts d'alignement et de plan de descente ; DOCKING le viseur orienté, ou LANDING près du sol (dérive, vitesse verticale, poussée d'arrêt) ; PLAN le compte à rebours et la visée de la prochaine poussée ; CLOCKS dτ/dt près de Gargantua.",
  "Spheres of influence on the map": "Sphères d'influence sur la carte",
  "Circles on the map where each body's sphere of influence ends (r = a (m/M)^0.4).":
    "Des cercles sur la carte là où finit la sphère d'influence de chaque corps (r = a (m/M)^0.4).",
  Sound: "Son",
  "Everything synthesized live: the flight computer's beeps and alarms, the main engine (rumble, roar, ignition), the RCS thrusters (hiss, valve pops, panned to the side that fires), the reaction wheels, life support, the wind in an atmosphere, the interface. The engine is placed where its nozzles are. In vacuum only the hull carries sound: from the cockpit, the cabin and the hull's mounts (dorsal, belly, nose) it is heavy and close, from the outside ones far and muffled. Starts with the first click or key (the browser's rule).":
    "Tout est synthétisé en direct : les bips et alarmes de l'ordinateur de vol, le moteur principal (grondement, rugissement, allumage), les propulseurs RCS (sifflement, claquements de vannes, spatialisés du côté qui tire), les roues de réaction, le support vie, le vent dans une atmosphère, l'interface. Le moteur est placé à ses tuyères. Dans le vide, seule la coque transmet le son : depuis le cockpit, la cabine et les fixations de la coque (dorsale, ventre, nez) il est lourd et proche, depuis celles de l'extérieur lointain et étouffé. Démarre au premier clic ou à la première touche (règle du navigateur).",
  Volume: "Volume",
  "Flight computer": "Ordinateur de vol",
  "SAS, holds, autopilots, warp, targets, manoeuvre countdowns, spheres of influence, alarms.":
    "SAS, maintiens, pilotes automatiques, accélération du temps, cibles, comptes à rebours de manœuvre, sphères d'influence, alarmes.",
  "Engines & RCS": "Moteurs et RCS",
  "Cabin & wind": "Cabine et vent",
  "Headphones (3D sound)": "Casque (son 3D)",
  "Controller vibrations": "Vibrations des manettes",
  "What a controller that can vibrate makes you feel: the engine's thrust, the entry's plasma, the rolling on the runway, each wheel touching, a boom, the transonic shudder, the docking's latches. 0: none. Felt with the sound off too.":
    "Ce qu'une manette capable de vibrer fait sentir : la poussée du moteur, le plasma de la rentrée, le roulage sur la piste, chaque roue qui touche, un bang, les secousses transsoniques, les loquets de l'amarrage. 0 : aucune. Sensible même le son coupé.",
  "With headphones, the sources are placed in 3D (HRTF): the engine behind you, a thruster above, the ship passing a free camera. Off — speakers —, a plain left–right panning. The Doppler of a passing ship is heard either way.":
    "Au casque, les sources sont placées en 3D (HRTF) : le moteur derrière vous, un propulseur au-dessus, le vaisseau qui passe devant une caméra libre. Désactivé — enceintes —, un simple panoramique gauche–droite. L'effet Doppler d'un vaisseau qui passe s'entend dans les deux cas.",
  Interface: "Interface",
  Autosave: "Sauvegarde auto",
  "Keeps the flight in this browser (every setting, the time, the pilot, the plan) and resumes it at the next visit. Named saves, files: the game tools (F10).":
    "Conserve le vol dans ce navigateur (chaque réglage, l'heure, le pilote, le plan) et le reprend à la visite suivante. Sauvegardes nommées, fichiers : les outils de jeu (F10).",
  "Saved games": "Parties sauvegardées",
  Every: "Toutes les",
  "Fly the Ranger: the film's journey, missions": "Pilotez le Ranger : le voyage du film, des missions",
  "Our planet from its ground and its orbits: its air, its night, the Sun, the Moon and the stars":
    "Notre planète depuis son sol et ses orbites : son air, sa nuit, le Soleil, la Lune et les étoiles",
  Landscapes: "Paysages",
  "The Earth's exceptional places rebuilt from real photographs: the same spot, the same direction, the same hour":
    "Les lieux d'exception de la Terre recréés d'après de vraies photographies : le même endroit, la même direction, la même heure",
  "Solar system": "Système solaire",
  "Our worlds from their orbits and their grounds: the Moon, the planets, their moons":
    "Nos mondes depuis leurs orbites et leurs sols : la Lune, les planètes, leurs lunes",
  "Interstellar's black hole, its star and planets: Miller's sea, Mann's ice, Edmunds' desert":
    "Le trou noir d'Interstellar, son étoile et ses planètes : la mer de Miller, la glace de Mann, le désert d'Edmunds",
  "The mouth near Saturn and its lensing": "La bouche près de Saturne et son effet de lentille",
  "Black holes": "Trous noirs",
  "Kerr physics: disks, jets, observers, instruments": "Physique de Kerr : disques, jets, observateurs, instruments",
  "The Blue Marble": "La Bille bleue",
  "The whole day side from 15 000 km: the Americas and the Atlantic under their clouds, the blue of the air along the limb.":
    "Toute la face éclairée depuis 15 000 km : les Amériques et l'Atlantique sous leurs nuages, le bleu de l'air le long du limbe.",
  "Sunset from orbit": "Coucher de soleil depuis l'orbite",
  "400 km over the Indian Ocean, the Sun on the Earth's edge: the thin arc of the air, blue over red, the night below.":
    "400 km au-dessus de l'océan Indien, le Soleil au bord de la Terre : l'arc mince de l'atmosphère, bleu sur rouge, la nuit dessous.",
  "Low orbit over the Amazon": "Orbite basse au-dessus de l'Amazonie",
  "400 km up: the river's sediment, the cumulus in puffs, the haze thickening towards the horizon.":
    "À 400 km d'altitude : les sédiments du fleuve, les cumulus en flocons, la brume qui s'épaissit vers l'horizon.",
  "The night side": "La face nocturne",
  "600 km up south of Japan at midnight: the cities' lights, the dark ocean, the Milky Way over the Earth's edge.":
    "À 600 km d'altitude au sud du Japon, à minuit : les lumières des villes, l'océan sombre, la Voie lactée au-dessus du bord de la Terre.",
  "The Himalaya from orbit": "L'Himalaya depuis l'orbite",
  "400 km over the Ganges plain, looking north: the range in relief under the afternoon Sun, its snow and shadows.":
    "400 km au-dessus de la plaine du Gange, regard vers le nord : la chaîne en relief sous le Soleil de l'après-midi, ses neiges et ses ombres.",
  "Total eclipse over Burgos": "Éclipse totale sur Burgos",
  "12 August 2026, the Sun low over Castile: the Moon's shadow sweeps in, 1 min 42 s of totality — the corona, the prominences, the horizon's glow all round (JPL's DE440 ephemeris).":
    "12 août 2026, le Soleil bas sur la Castille : l'ombre de la Lune arrive, 1 min 42 s de totalité — la couronne, les protubérances, la lueur de l'horizon tout autour (éphémérides DE440 du JPL).",
  "The Moon's shadow from orbit": "L'ombre de la Lune depuis l'orbite",
  "12 August 2026 at greatest eclipse, from 3 000 km over the Labrador Sea: the umbra, 290 km across, darkens the clouds west of Iceland, the penumbra dims the whole Arctic around it (JPL's DE440 ephemeris).":
    "12 août 2026 au maximum de l'éclipse, depuis 3 000 km au-dessus de la mer du Labrador : l'ombre, 290 km de large, assombrit les nuages à l'ouest de l'Islande, la pénombre atténue tout l'Arctique autour (éphémérides DE440 du JPL).",
  "The Endurance in Earth orbit": "L'Endurance en orbite terrestre",
  "Docking to the tumbling Endurance": "Amarrage à l'Endurance en rotation",
  "The Endurance turns about its axis at 3 rpm, 300 km up, the Lander on its aft port: match its turn and dock the Ranger to its hub (B: auto-dock), stop the turn (the SAS), then fly the Endurance ([ ]) up to a 400 km orbit.":
    "L'Endurance tourne sur son axe à 3 tr/min, à 300 km d'altitude, le Lander sur son port arrière : synchronisez-vous sur sa rotation et amarrez le Ranger à son moyeu (B : amarrage auto), stoppez la rotation (le SAS), puis pilotez l'Endurance ([ ]) jusqu'à une orbite de 400 km.",
  "The Endurance 800 km up, the Ranger on its hub's fore port: fly the ring ship ([ ]: the Ranger, the Lander — 500 km up). Docked, the craft fly together, their masses added.":
    "L'Endurance à 800 km d'altitude, le Ranger sur le port avant de son moyeu : pilotez le vaisseau-anneau ([ ] : le Ranger, le Lander — à 500 km). Amarrés, les engins volent ensemble, leurs masses additionnées.",
  "The Lander in Earth orbit": "Le Lander en orbite terrestre",
  "The Lander 500 km up, in the station's plane: fly it, rendezvous with the Endurance 800 km up or the ISS, dock by its dorsal hatch ([ ]: the other craft).":
    "Le Lander à 500 km d'altitude, dans le plan de la station : pilotez-le, rejoignez l'Endurance à 800 km ou l'ISS, amarrez-vous par son écoutille dorsale ([ ] : l'autre engin).",
  "Docking to the ISS": "Amarrage à l'ISS",
  "The space station where it really is right now, its arrays to the Sun: back the Ranger 60 m into Harmony's forward port (I K J L H N: the thrusters; V: the views — the hatch's camera, the station's).":
    "La station spatiale là où elle se trouve en ce moment, ses panneaux face au Soleil : reculez le Ranger de 60 m dans le port avant d'Harmony (I K J L H N : les propulseurs ; V : les vues — la caméra de l'écoutille, celle de la station).",
  "Sunset over the Andes": "Coucher de soleil sur les Andes",
  "Above Mendoza, the Sun going down behind the Cordón del Plata: the ridges in layers in the haze, the glow, the snowy peaks.":
    "Au-dessus de Mendoza, le Soleil se couche derrière le Cordón del Plata : les crêtes étagées dans la brume, la lueur, les sommets enneigés.",
  "Full Moon over the Andes": "Pleine Lune sur les Andes",
  "Santiago at dusk: the full Moon just over the Andes' crest, the city's lights at their foot (a telephoto).":
    "Santiago au crépuscule : la pleine Lune juste au-dessus de la crête des Andes, les lumières de la ville à leur pied (au téléobjectif).",
  "Crescent over the Matterhorn": "Croissant sur le Cervin",
  "From the Riffelsee above Zermatt, 27 February 2028 at dusk: the young Moon's thin crescent just over the Matterhorn's summit (a telephoto).":
    "Depuis le Riffelsee, au-dessus de Zermatt, le 27 février 2028 au crépuscule : le fin croissant de la jeune Lune juste au-dessus du sommet du Cervin (au téléobjectif).",
  "First quarter": "Premier quartier",
  "Aconcagua at dusk from the Horcones valley: the half Moon high over its snow, the first stars, the deep blue of the evening.":
    "L'Aconcagua au crépuscule depuis la vallée de Horcones : la demi-Lune haute au-dessus de ses neiges, les premières étoiles, le bleu profond du soir.",
  "Moonlit night at Uluru": "Nuit de lune à Uluru",
  "Midnight in the desert under the full Moon: silvered clouds, the red ground, the stars through the blue.":
    "Minuit dans le désert sous la pleine Lune : nuages argentés, sol rouge, étoiles à travers le bleu.",
  "The Milky Way over the Atacama": "La Voie lactée sur l'Atacama",
  "Paranal at midnight in April, near the new Moon: the Milky Way's heart rising in the south-east over the desert.":
    "Paranal à minuit en avril, près de la nouvelle Lune : le cœur de la Voie lactée se lève au sud-est sur le désert.",
  "A winter afternoon": "Un après-midi d'hiver",
  "The Pointe du Raz, Brittany, in January: the low Sun on the sea, the cliffs lit from the side, the ships far off.":
    "La pointe du Raz, en Bretagne, en janvier : le Soleil bas sur la mer, les falaises éclairées de côté, les navires au loin.",
  "Yosemite Valley": "La vallée de Yosemite",
  "Tunnel View at 17:30 in August: El Capitan, the valley's floor, Half Dome's ridge far off — the real ground (USGS's 10 m survey), streamed in.":
    "Tunnel View à 17:30 en août : El Capitan, le fond de la vallée, la crête du Half Dome au loin — le vrai relief (relevé USGS à 10 m), chargé en continu.",
  "Everest at sunset": "L'Everest au coucher du soleil",
  "From Kala Patthar, 5 645 m, in October: the last light on Everest, Nuptse and Changtse, the Khumbu below in the shade (SRTM's relief).":
    "Depuis le Kala Patthar, 5 645 m, en octobre : la dernière lumière sur l'Everest, le Nuptse et le Changtse, le Khumbu dans l'ombre en contrebas (relief SRTM).",
  "Saint-Jean-de-Valériscle": "Saint-Jean-de-Valériscle",
  "A summer morning in the Gard, 229 m: the Cévennes' foothills rolling towards Mont Lozère, 39 km to the north-west (EU-DEM's relief).":
    "Un matin d'été dans le Gard, 229 m : les contreforts des Cévennes ondulent vers le mont Lozère, à 39 km au nord-ouest (relief EU-DEM).",
  "The Grand Canyon": "Le Grand Canyon",
  "Hopi Point on the South Rim at 17:55 in September: the evening light on the Tower of Set, Horus, Osiris and Shiva Temples, the canyon two kilometres deep below.":
    "Hopi Point sur la rive sud à 17:55 en septembre : la lumière du soir sur la Tour de Seth, les temples d'Horus, d'Osiris et de Shiva, le canyon profond de deux kilomètres en contrebas.",
  "The Matterhorn": "Le Cervin",
  "From the Riffelsee, 2 757 m, on a June morning: the Matterhorn's east face and Hörnli ridge across the lake, eight kilometres off.":
    "Depuis le Riffelsee, 2 757 m, un matin de juin : la face est du Cervin et l'arête du Hörnli au-delà du lac, à huit kilomètres.",
  "Mont Blanc": "Le Mont Blanc",
  "The Lac Blanc above Chamonix, 2 352 m, at midday in September: the whole massif across the valley — the Aiguille Verte, the Mer de Glace, Mont Blanc 17 km away.":
    "Le lac Blanc au-dessus de Chamonix, 2 352 m, à midi en septembre : tout le massif de l'autre côté de la vallée — l'Aiguille Verte, la Mer de Glace, le Mont Blanc à 17 km.",
  "The Geirangerfjord": "Le Geirangerfjord",
  "Flydalsjuvet in June: Geiranger at the fjord's head 300 m below, the fjord winding away north-west between its walls.":
    "Flydalsjuvet en juin : Geiranger au fond du fjord, 300 m plus bas, le fjord qui serpente vers le nord-ouest entre ses parois.",
  "Reine, the Lofoten": "Reine, les Lofoten",
  "From Reinebringen's summit, 448 m, on a July afternoon: Olstinden across the Reinefjord, Klokketinden beyond the Vorfjord to the right.":
    "Depuis le sommet du Reinebringen, 448 m, un après-midi de juillet : l'Olstinden de l'autre côté du Reinefjord, le Klokketinden au-delà du Vorfjord à droite.",
  Kirkjufell: "Kirkjufell",
  "Kirkjufellsfoss in July at 16:30: the falls in front, Kirkjufell's cone behind, sun and heavy showers over the Snæfellsnes peninsula.":
    "Kirkjufellsfoss en juillet à 16:30 : la cascade devant, le cône du Kirkjufell derrière, soleil et grosses averses sur la péninsule de Snæfellsnes.",
  Lauterbrunnen: "Lauterbrunnen",
  "Lauterbrunnen at midday in September: the Staubbach falling 300 m off the valley's sheer western wall, the glacial trough running south.":
    "Lauterbrunnen à midi en septembre : le Staubbach qui tombe de 300 m depuis la paroi ouest de la vallée, l'auge glaciaire qui file vers le sud.",
  "Torres del Paine": "Torres del Paine",
  "In the Valle del Francés on an April afternoon: the Cuernos del Paine's granite and their black slate caps, a kilometre above.":
    "Dans la vallée du Francés un après-midi d'avril : le granite des Cuernos del Paine et leurs coiffes d'ardoise noire, un kilomètre plus haut.",
  "Fitz Roy": "Le Fitz Roy",
  "Below the Laguna de los Tres at midday in December: the Fitz Roy massif's granite towers, the Laguna Sucia's glacier beneath them.":
    "Sous la Laguna de los Tres à midi en décembre : les tours de granite du massif du Fitz Roy, le glacier de la Laguna Sucia à leurs pieds.",
  "Mount Fuji": "Le mont Fuji",
  "Lake Kawaguchi's shore in March at midday: Fuji's snow cone 17 km to the south over the water and the Ubuyagasaki cape.":
    "La rive du lac Kawaguchi en mars à midi : le cône enneigé du Fuji à 17 km au sud, au-delà de l'eau et du cap Ubuyagasaki.",
  "Moraine Lake": "Moraine Lake",
  "From the Rockpile on a June evening: the turquoise lake below the Valley of the Ten Peaks, Deltaform and Wenkchemna in the low light.":
    "Depuis le Rockpile un soir de juin : le lac turquoise sous la vallée des Dix Pics, le Deltaform et le Wenkchemna dans la lumière rasante.",
  Sossusvlei: "Sossusvlei",
  "From Deadvlei's white pan at 09:49 in August: the red dunes' crests and their shadows, through a long telephoto lens.":
    "Depuis la cuvette blanche de Deadvlei à 09:49 en août : les crêtes des dunes rouges et leurs ombres, au long téléobjectif.",
  "Monument Valley": "Monument Valley",
  "Above the valley on a July afternoon: the West and East Mitten Buttes and Merrick Butte, left to right, on the red desert.":
    "Au-dessus de la vallée un après-midi de juillet : les buttes West Mitten, East Mitten et Merrick, de gauche à droite, sur le désert rouge.",
  "Oxbow Bend": "Oxbow Bend",
  "The Snake River's Oxbow Bend on a July morning: Mount Moran and the Teton Range beyond the still water.":
    "La boucle d'Oxbow Bend sur la Snake River un matin de juillet : le mont Moran et la chaîne des Teton au-delà de l'eau calme.",
  Earthrise: "Lever de Terre",
  "On the Moon's far edge, the gibbous Earth just over the horizon, the ground's craters and stones lit by a low Sun.":
    "Au bord de la face cachée de la Lune, la Terre gibbeuse juste au-dessus de l'horizon, les cratères et les pierres du sol éclairés par un Soleil rasant.",
  "Apollo 11's Earthrise": "Lever de Terre d'Apollo 11",
  "20 July 1969, 110 km over the Moon's eastern limb, the crew's view through the 250 mm lens: the Earth rises over Mare Smythii (photograph AS11-44).":
    "20 juillet 1969, à 110 km au-dessus du limbe est de la Lune, la vue de l'équipage au téléobjectif de 250 mm : la Terre se lève sur la mer de Smyth (photographie AS11-44).",
  "On the Moon": "Sur la Lune",
  "On the lunar plains, a low Sun: craters from kilometres down to metres, the regolith's grain, stones, the black sky.":
    "Sur les plaines lunaires, sous un Soleil bas : des cratères du kilomètre au mètre, le grain du régolithe, des pierres, le ciel noir.",
  "The Moon's terminator": "Le terminateur lunaire",
  "300 km up, looking along the line between day and night: the craters' rims catch the last light.":
    "À 300 km d'altitude, le long de la ligne entre jour et nuit : les rebords des cratères captent la dernière lumière.",
  "The half Moon": "La demi-Lune",
  "4 000 km out: the first quarter from close by, the dark seas along the terminator.":
    "À 4 000 km : le premier quartier vu de près, les mers sombres le long du terminateur.",
  "On Mercury": "Sur Mercure",
  "Mercury's plains in the morning Sun, three times the Moon's: crater upon crater, their shadows sharp.":
    "Les plaines de Mercure sous le Soleil du matin, trois fois plus gros que vu de la Lune : cratère sur cratère, aux ombres nettes.",
  "The battered innermost world, its craters and rays in a Sun seven times fiercer than ours.":
    "Le monde le plus intérieur, criblé, ses cratères et ses rais sous un Soleil sept fois plus ardent que le nôtre.",
  "The sulphuric cloud deck from 15 000 km, its yellowish haze, the thin blue of its limb.":
    "La couche de nuages sulfuriques vue à 15 000 km, sa brume jaunâtre, le mince liseré bleu de son limbe.",
  "The Tharsis volcanoes, Olympus Mons, Valles Marineris' scar, the polar cap and the dust's thin veil.":
    "Les volcans de Tharsis, Olympus Mons, la balafre de Valles Marineris, la calotte polaire et le fin voile de poussière.",
  "The blue sunset": "Le coucher de soleil bleu",
  "On Mars' ground as the Sun sets: the butterscotch sky, and round the Sun the blue its dust throws forwards.":
    "Sur le sol martien au coucher du Soleil : le ciel caramel et, autour du Soleil, le bleu que sa poussière diffuse vers l'avant.",
  "The belts and zones, the Great Red Spot and its wake, from 200 000 km.":
    "Les bandes et les zones, la Grande Tache rouge et son sillage, à 200 000 km.",
  "Jupiter from Io": "Jupiter depuis Io",
  "On Io's sulphur plains, the gibbous Jupiter hanging 20° across in its sky, never setting.":
    "Sur les plaines soufrées d'Io, Jupiter gibbeuse, large de 20° dans le ciel, qui ne se couche jamais.",
  "Jupiter from Europa": "Jupiter depuis Europe",
  "On Europa's young ice, Jupiter low in its sky, three-quarters lit.":
    "Sur la glace jeune d'Europe, Jupiter basse dans le ciel, éclairée aux trois quarts.",
  "Jupiter's auroras": "Les aurores de Jupiter",
  "7 000 km over its night side, in its shadow: the main oval's pink glow round the north pole, the polar emissions inside it, Io's footprint.":
    "À 7 000 km au-dessus de sa face nuit, dans son ombre : la lueur rose de l'ovale principal autour du pôle nord, les émissions polaires à l'intérieur, l'empreinte d'Io.",
  "Saturn's rings": "Les anneaux de Saturne",
  "From above the lit face of the rings: their divisions, the planet's shadow across them, their shadow on its clouds.":
    "Au-dessus de la face éclairée des anneaux : leurs divisions, l'ombre de la planète sur eux, leur ombre sur ses nuages.",
  "Saturn against the Sun": "Saturne à contre-jour",
  "From the night side, the planet a thin crescent, its rings a line of light.":
    "Depuis le côté nuit, la planète en mince croissant, ses anneaux en trait de lumière.",
  "Saturn's largest moon wrapped in its orange haze, the ring of it glowing along the limb.":
    "La plus grande lune de Saturne enveloppée de sa brume orange, dont l'anneau luit le long du limbe.",
  "The pale cyan giant tipped on its side, its pole towards the Sun.":
    "La géante cyan pâle couchée sur le flanc, un pôle tourné vers le Soleil.",
  "The deep blue of methane, its bright cirrus streaks.": "Le bleu profond du méthane, ses traînées de cirrus brillants.",
  "Sputnik Planitia's nitrogen ice — the heart — and the dark red Cthulhu beside it.":
    "La glace d'azote de Sputnik Planitia — le cœur — et, à côté, la sombre Cthulhu rouge.",
  "Miller's planet": "La planète de Miller",
  "The water world a few radii from Gargantua, lit by its disk: shallow seas over pale shoals, the giant waves' trains of foam.":
    "Le monde océan à quelques rayons de Gargantua, éclairé par son disque : mers peu profondes sur hauts-fonds pâles, trains d'écume des vagues géantes.",
  "Miller's shallow sea": "La mer peu profonde de Miller",
  "3 km over the knee-deep ocean: the swell and the wind waves glittering under Gargantua's light.":
    "À 3 km au-dessus d'un océan de quelques dizaines de centimètres : la houle et les vagues de vent scintillent sous la lumière de Gargantua.",
  "Mann's planet": "La planète de Mann",
  "The frozen world: snowfields, blue glacial ice, dark rock ridges.":
    "Le monde gelé : champs de neige, glace glaciaire bleue, crêtes de roche sombre.",
  "Mann's glaciers": "Les glaciers de Mann",
  "Low over the ice: the ridges and snowfields under a deep blue sky.":
    "En rase-mottes sur la glace : les crêtes et les champs de neige sous un ciel d'un bleu profond.",
  "Edmunds' planet": "La planète d'Edmunds",
  "The third world, round the golden K2 star: turquoise inland seas, red mesas, deep canyons, olive-amber oases, volcanic calderas and polar caps under drifting clouds.":
    "Le troisième monde, autour de l'étoile dorée K2 : mers intérieures turquoise, mesas rouges, canyons profonds, oasis olive-ambre, caldeiras volcaniques et calottes polaires sous les nuages.",
  "Edmunds' plains": "Les plaines d'Edmunds",
  "2 km over its canyons, turquoise lakes and golden desert ergs under warm K2 light.":
    "À 2 km au-dessus de ses canyons, lacs turquoise et ergs dorés sous la lumière chaude de son étoile K2.",
  "Brand's camp": "Le camp de Brand",
  "Free camera over humanity's outpost on Edmunds' canyon-rim terrace: pressurized domes, solar arrays, landing pad and Wolf Edmunds' cairn.":
    "Caméra libre au-dessus de l'avant-poste humain sur la terrasse d'Edmunds : dômes pressurisés, panneaux solaires, aire d'atterrissage et cairn de Wolf Edmunds.",
  "Wolf Edmunds' landing site": "Site d'atterrissage de Wolf Edmunds",
  "Free camera over Wolf Edmunds' original sand-buried Lander hull and blinking distress transponder in a red canyon.":
    "Caméra libre au-dessus du Lander ensablé de Wolf Edmunds et de sa balise de détresse clignotante dans un canyon rouge.",
  "Edmunds' canyon oasis": "L'oasis du canyon d'Edmunds",
  "Free camera over a stratified desert canyon: 3D K2 olive-gold forest, natural stone arch, soaring gliders, volumetric clouds and turquoise river.":
    "Caméra libre au-dessus d'un canyon stratifié : forêt 3D olive-or K2, arche naturelle monumentale, planeurs thermiques, nuages volumétriques et rivière turquoise.",
  "Edmunds' obsidian caldera": "La caldeira d'obsidienne d'Edmunds",
  "Free camera inside a dark volcanic basalt caldera with sulfurous turquoise hot springs, rising geyser plumes and science station.":
    "Caméra libre dans une caldeira basaltique sombre aux sources chaudes turquoise-soufre, panaches de geysers et station scientifique.",
  "Edmunds' turquoise coast": "La côte turquoise d'Edmunds",
  "Free camera skimming a sunlit golden sand beach, coastal palms, volumetric clouds and animated FFT waves of an inland lagoon.":
    "Caméra libre longeant une plage dorée, ses palmiers côtiers, ses nuages volumétriques et les vagues FFT animées d'une lagune intérieure.",
  "Edmunds, the surf beach": "Edmunds, la plage à rouleaux",
  "Free camera behind the sand of an open sea: the swell rises, breaks and runs up the beach.":
    "Caméra libre derrière le sable d'une vraie mer : la houle se dresse, casse et remonte la plage.",
  "The companion star": "L'étoile compagne",
  "The star before Gargantua": "L'étoile devant Gargantua",
  "Under the distant galaxy": "Sous la galaxie lointaine",
  "The jet from the side": "Le jet de côté",
  "Lunar take-off": "Décollage lunaire",
  "The Ranger landed on a lunar plain, in the afternoon: take off (U), reach a low orbit, land again if you like.":
    "Le Ranger posé sur une plaine lunaire, l'après-midi : décollez (U), mettez-vous en orbite basse, reposez-vous si le cœur vous en dit.",
  "Gargantua over Miller": "Gargantua au-dessus de Miller",
  "Over Miller's knee-deep sea: Gargantua fills a third of the sky, its disk's near side blazing — the planet moves at half the speed of light.":
    "Au ras de la mer peu profonde de Miller : Gargantua occupe un tiers du ciel, le côté proche de son disque flamboie — la planète file à la moitié de la vitesse de la lumière.",
  "Gargantua over Mann": "Gargantua au-dessus de Mann",
  "On Mann's glacier, Gargantua and its ring of light over the ridges, the ice lit by its disk.":
    "Sur le glacier de Mann, Gargantua et son anneau de lumière au-dessus des crêtes, la glace éclairée par son disque.",
  "Gargantua from Edmunds": "Gargantua depuis Edmunds",
  "At dusk on Edmunds' desert, 2 000 M out: Gargantua a small bright ring over the dust, among the nebulae.":
    "Au crépuscule sur le désert d'Edmunds, à 2 000 M : Gargantua, petit anneau brillant au-dessus de la poussière, parmi les nébuleuses.",
  "Interstellar — the journey": "Interstellar — le voyage",
  "2067, on the pad at the Kennedy Space Center. Take off, reach Saturn and the wormhole behind it, then Gargantua. Real time, real distances.":
    "2067, sur le pas de tir du Kennedy Space Center. Décollez, rejoignez Saturne et le trou de ver derrière elle, puis Gargantua. Temps réel, distances réelles.",
  "Artemis II — around the Moon": "Artemis II — autour de la Lune",
  "400 km above the Earth, the Moon targeted: plan a free return with the flight planner (O) and fly it.":
    "À 400 km au-dessus de la Terre, la Lune en cible : planifiez un retour libre avec le planificateur de vol (O) et pilotez-le.",
  "Mission: through the wormhole": "Mission : à travers le trou de ver",
  "An automatic flight in the Ranger: through the throat to Gargantua's companion star.":
    "Un vol automatique en Ranger : à travers la gorge jusqu'à l'étoile compagne de Gargantua.",
  "Ranger: approaching Gargantua": "Ranger : approche de Gargantua",
  "The Ranger on a circular orbit, Gargantua ahead — K flies it, ⇧K changes the camera.":
    "Le Ranger sur une orbite circulaire, Gargantua devant — K pour piloter, ⇧K change de caméra.",
  "The Gargantua system": "Le système de Gargantua",
  "10⁸ M☉ spinning at a* = 0.998: Miller's and Mann's planets, the orbiting wormhole mouth, the K2 star far out.":
    "10⁸ M☉ en rotation à a* = 0.998 : les planètes de Miller et de Mann, la bouche du trou de ver en orbite, l'étoile K2 au loin.",
  "Departure near Saturn": "Départ près de Saturne",
  "Our side: sunlit Saturn, the wormhole mouth waiting behind it.":
    "Notre côté : Saturne au soleil, la bouche du trou de ver qui attend derrière elle.",
  "Gargantua, as in the film": "Gargantua, comme dans le film",
  "Doppler and redshift switched off, as the film did: the symmetric, golden Gargantua.":
    "Doppler et décalage vers le rouge désactivés, comme dans le film : le Gargantua doré et symétrique.",
  "Along the disk, as in the film": "Le long du disque, comme dans le film",
  "Skimming the disk beside the shadow: the lensed far side rises as a wall of hot strands and smoke, the reference view for the disk's look.":
    "En rase-mottes sur le disque, à côté de l'ombre : le côté opposé lentillé se dresse en mur de filaments chauds et de fumée, la vue de référence pour l'aspect du disque.",
  "The Endurance before Gargantua": "L'Endurance devant Gargantua",
  "The film's wide shot: the ring ship on its orbit above the disk, lit by it — at a cinematic scale.":
    "Le plan large du film : le vaisseau-anneau sur son orbite au-dessus du disque, éclairé par lui — à une échelle cinématographique.",
  "The orange star: granulation, spots, prominences and corona, Gargantua beyond.":
    "L'étoile orange : granulation, taches, protubérances et couronne, Gargantua au-delà.",
  "The star in front of Gargantua, both lensed.": "L'étoile devant Gargantua, toutes deux lentillées.",
  "Gargantua without the wormhole, under the far side's nebulae.": "Gargantua sans le trou de ver, sous les nébuleuses de l'autre côté.",
  "The wormhole to Gargantua": "Le trou de ver vers Gargantua",
  "Interstellar's wormhole from our side: Gargantua, its star and a distant galaxy inside. T: the journey.":
    "Le trou de ver d'Interstellar vu de notre côté : Gargantua, son étoile et une galaxie lointaine à l'intérieur. T : le voyage.",
  "Our Milky Way, from the far side": "Notre Voie lactée, vue de l'autre côté",
  "In Gargantua's universe, facing the mouth: our whole sky inside it.":
    "Dans l'univers de Gargantua, face à la bouche : tout notre ciel à l'intérieur.",
  "The liquid wormhole": "Le trou de ver liquide",
  "An artistic effect: a rippling liquid surface across the throat, a mirror at its rim.":
    "Un effet artistique : une surface liquide ondulante à travers la gorge, un miroir sur son bord.",
  "A long throat": "Une longue gorge",
  "2a = 10ρ: the far side repeats in rings, light wrapping round the throat.":
    "2a = 10ρ : l'autre côté se répète en anneaux, la lumière s'enroule autour de la gorge.",
  "Strong lensing": "Lentillage fort",
  "A gently flaring mouth: strong lensing of our sky around it.":
    "Une bouche légèrement évasée : fort lentillage de notre ciel tout autour.",
  "The mouth before Gargantua": "La bouche devant Gargantua",
  "Free flight with roll: the black mouth in front of Gargantua's shadow.":
    "Vol libre avec roulis : la bouche noire devant l'ombre de Gargantua.",
  "Kerr a = 0.94, near edge-on": "Kerr a = 0.94, presque par la tranche",
  "The default: a fast-spinning hole, translucent disk, jet.": "Par défaut : un trou en rotation rapide, disque translucide, jet.",
  "Volumetric disk & jet": "Disque et jet volumétriques",
  "A thick volumetric disk and a jet — the most detailed look.": "Un disque volumétrique épais et un jet — le rendu le plus détaillé.",
  "Extreme spin, edge-on": "Spin extrême, par la tranche",
  "Thorne's limit a = 0.998, in the disk's plane: a strongly flattened shadow.":
    "Limite de Thorne a = 0.998, dans le plan du disque : une ombre fortement aplatie.",
  Schwarzschild: "Schwarzschild",
  "A non-rotating hole: symmetric shadow, ISCO at 6M, no jet.": "Un trou sans rotation : ombre symétrique, ISCO à 6M, pas de jet.",
  "Luminet 1979": "Luminet 1979",
  "The first computed black-hole image: bolometric, opaque, smooth disk.":
    "La première image calculée d'un trou noir : bolométrique, disque opaque et lisse.",
  "Hot disk — 50 000 K": "Disque chaud — 50 000 K",
  "Realistic AGN temperatures: a blue-white disk.": "Températures réalistes de noyau actif : un disque blanc bleuté.",
  "Face-on hot flow": "Flot chaud de face",
  "Looking down the axis at a thick hot flow: a photon ring like the EHT image.":
    "Dans l'axe, face à un flot chaud épais : un anneau de photons comme sur l'image de l'EHT.",
  "EHT: M87* at 230 GHz": "EHT : M87* à 230 GHz",
  "Millimetre view of an M87*-like hot flow with the EHT beam and polarization ticks.":
    "Vue millimétrique d'un flot chaud façon M87*, avec le faisceau de l'EHT et les traits de polarisation.",
  "Jet launch (blazar)": "Départ du jet (blazar)",
  "Close to the jet's axis: a Doppler-boosted jet, a faint counter-jet.":
    "Près de l'axe du jet : un jet amplifié par effet Doppler, un faible contre-jet.",
  "The jet and counter-jet seen from the side.": "Le jet et le contre-jet vus de côté.",
  "Orbiting hot spot": "Point chaud en orbite",
  "A flare orbiting close to the hole: Doppler flashes and lensed echoes.":
    "Une éruption en orbite près du trou : éclats Doppler et échos lentillés.",
  "Orbiting at r = 8": "En orbite à r = 8",
  "The camera on a circular orbit: the sky aberrated and Doppler-shifted.":
    "La caméra sur une orbite circulaire : le ciel aberré et décalé par effet Doppler.",
  "Falling in": "La chute",
  "A freely falling observer close to the horizon (rain frame).": "Un observateur en chute libre près de l'horizon (référentiel de pluie).",
  "Lensing grid": "Grille de lentillage",
  "A coordinate grid on the sky and the analytic shadow outline.":
    "Une grille de coordonnées sur le ciel et le contour analytique de l'ombre.",
  "Time — every mode": "Temps — tous les modes",
  Space: "Espace",
  "Run / pause (paused: everything the time drives holds, the image refines)":
    "Lecture / pause (en pause : tout ce que le temps anime se fige, l'image s'affine)",
  "Time warp slower · faster · real time (; : ! on AZERTY)": "Accélération du temps : moins · plus · temps réel (; : ! en AZERTY)",
  "● on the time bar": "● sur la barre du temps",
  "Record a take — Render › Video renders it at full quality": "Enregistrer une prise — Rendu › Vidéo la rend en qualité maximale",
  "The sky — our side": "Le ciel — notre côté",
  "Constellations: their figures and names · the bright stars' names":
    "Constellations : leurs figures et leurs noms · noms des étoiles brillantes",
  "Grids in turn: equatorial (of date) · horizontal (on a world) · both · none":
    "Grilles tour à tour : équatoriale (de la date) · horizontale (sur un monde) · les deux · aucune",
  "Sky button": "Bouton Ciel",
  "The sky chart: every switch, the ecliptic, the opacity, go to a constellation or a star; hover a star for its card":
    "La carte du ciel : tous les interrupteurs, l'écliptique, l'opacité, aller à une constellation ou une étoile ; survolez une étoile pour sa fiche",
  "Camera — every mode but on foot": "Caméra — tous les modes sauf à pied",
  "Next · previous view (without the ship: around · follow · free · tripod · free fall; the ship: its views)":
    "Vue suivante · précédente (sans vaisseau : autour · suivre · libre · trépied · chute libre ; avec le vaisseau : ses vues)",
  "Look at the target: the view locked on it, wherever the camera goes":
    "Regarder la cible : la vue verrouillée dessus, où que la caméra aille",
  "Telescope: fields down to 0.02°, held on the target (the wheel zooms)":
    "Télescope : champs jusqu'à 0.02°, maintenu sur la cible (la molette zoome)",
  "Telescope: fields down to 0.02°, held on the target (the wheel zooms) — on foot, the tripod set where you stand first":
    "Télescope : champs jusqu'à 0.02°, maintenu sur la cible (la molette zoome) — à pied, le trépied posé là où vous êtes d'abord",
  "The observatory: what to see from the Earth's ground — when it is up, at its best — and the telescope taken to it":
    "L'observatoire : ce qu'il y a à voir depuis le sol de la Terre — quand c'est levé, au meilleur moment — et le télescope pointé dessus",
  "Tab · ⇧Tab": "Tab · ⇧Tab",
  "Next · previous target (or click it in the view) — held: the radial wheel (views, holds, autopilots)":
    "Cible suivante · précédente (ou cliquez-la dans la vue) — maintenu : la roue radiale (vues, maintiens, pilotes auto)",
  Drag: "Glisser",
  "Around: orbit the target · else: look around (locked: where the target sits)":
    "Autour : orbiter autour de la cible · sinon : regarder autour (verrouillé : où se place la cible)",
  "Right / ⇧ drag": "Glisser-droit / ⇧ glisser",
  "Around: offset the view · Free: roll": "Autour : décaler la vue · Libre : roulis",
  "Wheel · pinch": "Molette · pincement",
  "Around: distance · Free: move forward / back · telescope: zoom": "Autour : distance · Libre : avancer / reculer · télescope : zoom",
  "Alt + wheel": "Alt + molette",
  "Lens (field of view, eased)": "Objectif (champ de vision, adouci)",
  "Double-click": "Double-clic",
  "Fly to a body and frame it · on the sky: recentre / level":
    "Voler vers un corps et le cadrer · sur le ciel : recentrer / mettre à niveau",
  "Next view · recentre / level": "Vue suivante · recentrer / mettre à niveau",
  "Orbit (free: turn) · zoom": "Orbiter (libre : tourner) · zoom",
  "The free camera (no ship)": "La caméra libre (sans vaisseau)",
  "Z Q S D (WASD)": "Z Q S D (WASD)",
  "Fly forward · left · back · right (⇧ faster)": "Avancer · gauche · reculer · droite (⇧ plus vite)",
  "Down · up": "Descendre · monter",
  "Middle click": "Clic milieu",
  "Mouse look, game-style (Esc leaves)": "Vue souris façon jeu (Échap pour quitter)",
  "Free fall along the geodesic (the keys thrust) ⟷ free": "Chute libre le long de la géodésique (les touches poussent) ⟷ libre",
  "Auto-orbit · dive to the horizon · wormhole journey (they run with the time)":
    "Orbite auto · plongée vers l'horizon · voyage par le trou de ver (ils suivent le temps)",
  "Tripod on the ground: the target's world (else the nearest), level, facing the horizon — on foot, where one stands, looking the same way":
    "Trépied au sol : le monde de la cible (sinon le plus proche), à niveau, face à l'horizon — à pied, là où l'on se tient, regardant du même côté",
  "Jet · shadow guide": "Jet · guide de l'ombre",
  "Cinematic mode: liquid wormhole surface": "Mode cinématique : surface liquide du trou de ver",
  "Ranger: camera on the spaceship · next view": "Ranger : caméra sur le vaisseau · vue suivante",
  "Quality (5: realtime max, 6: game)": "Qualité (5 : temps réel max, 6 : jeu)",
  "⌘K / Ctrl+K": "⌘K / Ctrl+K",
  "Search the settings": "Rechercher dans les réglages",
  "Flying a spacecraft (K) — KSP's layout": "Piloter un vaisseau (K) — disposition KSP",
  "Station keeping: held where it is against the station or a craft within 5 km, on the thrusters (docked: undock, back off 30 m, then hold) · RCS mode: the attitude keys turn the craft, or translate it (W S up · down, A D left · right, ⇧ Alt forward · back; Q E still roll)":
    "Maintien à poste : tenu où il est par rapport à la station ou à un vaisseau à moins de 5 km, aux propulseurs (amarré : désamarrer, reculer de 30 m, puis tenir) · Mode RCS : les touches d'attitude font tourner le vaisseau, ou le translatent (Z S haut · bas, Q D gauche · droite, ⇧ Alt avant · arrière ; A E roulent toujours)",
  "Pitch · yaw · roll (Z S · Q D · A E on AZERTY)": "Tangage · lacet · roulis (Z S · Q D · A E en AZERTY)",
  "⇧ · Alt · ↑ ↓": "⇧ · Alt · ↑ ↓",
  "Throttle up · down (held)": "Gaz plus · moins (maintenu)",
  "Full throttle · cut (W · X on AZERTY) — on the entry autopilot's approach, full throttle goes around":
    "Plein gaz · coupure (W · X en AZERTY) — en approche sous autopilote, plein gaz remet les gaz",
  "RCS translation: down/up · left/right · forward/back": "Translation RCS : bas/haut · gauche/droite · avant/arrière",
  "Caps Lock": "Verr. Maj",
  "Precision controls (fine rotation, throttle, RCS)": "Commandes de précision (rotation, gaz, RCS fins)",
  "SAS: stability assist": "SAS : assistance à la stabilité",
  "Roll alignment: wings in the orbital plane while the nose is held": "Alignement en roulis : ailes dans le plan orbital, le nez maintenu",
  "Hold prograde · retrograde · radial ± · normal ± · target (ANTI, NODE on the panel)":
    "Maintien prograde · rétrograde · radial ± · normal ± · cible (ANTI, NODE sur le panneau)",
  "Autopilot: hold position · circularize · approach · orbit the target · land · take off · dock (within 3 km; farther, the whole rendezvous)":
    "Pilote auto : maintien de position · circulariser · approche · orbite de la cible · atterrir · décoller · amarrage (à moins de 3 km ; au-delà, tout le rendez-vous)",
  "3D map (drag: turn · right-drag: pan · wheel: zoom · click: target · double-click: centre) · settings panel":
    "Carte 3D (glisser : tourner · glisser-droit : déplacer · molette : zoom · clic : cible · double-clic : centrer) · panneau de réglages",
  "Camera: next · previous view — on the hull, around the ship, free, fly-by":
    "Caméra : vue suivante · précédente — sur la coque, autour du vaisseau, libre, survol",
  "Camera reset: back to the craft's attach points, looking ahead (the outside views' own places)":
    "Réinitialiser la caméra : retour aux points d'attache de l'engin, regard vers l'avant (les places propres des vues extérieures)",
  "View “Cabin”": "Vue « Cabine »",
  "Inside the Ranger: Z Q S D · A E move the camera about the cabin (⇧ faster), the drag or the arrows turn the look — the ship flies on":
    "Dans le Ranger : Z Q S D · A E déplacent la caméra dans la cabine (⇧ plus vite), le glisser ou les flèches orientent le regard — le vaisseau continue de voler",
  "The craft flown: the Ranger, the Lander, the Endurance (the others coast, turning as they were); the drone flown: its next or previous model (relaunched as it)":
    "L'engin piloté : le Ranger, le Lander, l'Endurance (les autres dérivent, en tournant comme avant) ; le drone piloté : son modèle suivant ou précédent (relancé avec lui)",
  "In the air: fly as a rocket · a plane (let go: the flight path held) · with the flight computer (the stick and throttle set the way and the speed) — antigravity":
    "Dans l'air : voler comme une fusée · un avion (relâché : la trajectoire maintenue) · avec l'ordinateur de vol (le manche et les gaz fixent la direction et la vitesse) — antigravité",
  "Flaps (up · half · full) — the Shuttle's drag chute — · air brake":
    "Volets (rentrés · mi-course · pleins) — le parachute de freinage de la navette — · aérofrein",
  "Landing gear: down · up (8 s; locked down on the ground; an alarm if it is up low and slow)":
    "Train d'atterrissage : sorti · rentré (8 s ; verrouillé sorti au sol ; une alarme s'il est rentré bas et lent)",
  "Entry & landing: from orbit the deorbit burn for a site (the flight computer's LAND tab chooses it), the guided entry, the glide and the landing":
    "Rentrée et atterrissage : depuis l'orbite, la poussée de désorbitation vers un site (choisi dans l'onglet ATTERRIR de l'ordinateur de vol), la rentrée guidée, le plané et l'atterrissage",
  "The future path in the view": "La trajectoire future dans la vue",
  "HUD density: full · minimal · clean view": "Densité du HUD : complète · minimale · vue dégagée",
  "The flight computer's MISSION tab, over the map: a destination, a transfer, a rendezvous, through the wormhole — PLAN, then EXECUTE":
    "L'onglet MISSION de l'ordinateur de vol, sur la carte : une destination, un transfert, un rendez-vous, à travers le trou de ver — PLANIFIER, puis EXÉCUTER",
  "⌫ Backspace": "⌫ Retour arrière",
  "Releases the controls: stops the mission, the hold and the autopilot":
    "Relâche les commandes : arrête la mission, le maintien et le pilote auto",
  Enter: "Entrée",
  "Acknowledges the master caution: the lamp out, the warning silent (in a fight: the weapon released)":
    "Acquitte l'alarme principale : voyant éteint, avertissement coupé (en combat : tire l'arme choisie)",
  "Leave the Ranger": "Quitter le Ranger",
  "Drag · double-click": "Glisser · double-clic",
  "Look around from the attach point · look ahead": "Regarder autour depuis le point d'attache · regarder devant",
  Pad: "Manette",
  "Left stick pitch/yaw · LB RB roll · RT LT throttle · A SAS · X dock · Y target (held: the wheel) · B acknowledge · D-pad ▲▼ pro/retrograde · L3 RCS mode · View camera":
    "Stick gauche tangage/lacet · LB RB roulis · RT LT gaz · A SAS · X amarrage · Y cible (tenu : la roue) · B acquitter · croix ▲▼ pro/rétrograde · L3 mode RCS · View caméra",
  "Controller (Xbox · PlayStation)": "Manette (Xbox · PlayStation)",
  "Left stick": "Stick gauche",
  "Fly: forward · back · sideways (L3 held: boost)": "Voler : avant · arrière · de côté (L3 maintenu : boost)",
  "Right stick": "Stick droit",
  "Around: orbit the target · Free: look": "Autour : orbiter autour de la cible · Libre : regarder",
  "RT · LT  (R2 · L2)": "RT · LT  (R2 · L2)",
  "Up · down": "Monter · descendre",
  "LB · RB  (L1 · R1)": "LB · RB  (L1 · R1)",
  "Fly to the target": "Voler vers la cible",
  "Free fall · auto-orbit · next view": "Chute libre · orbite auto · vue suivante",
  "D-pad ◀ ▶ · ▲ ▼": "Croix ◀ ▶ · ▲ ▼",
  "Previous / next target · closer / farther": "Cible précédente / suivante · plus près / plus loin",
  "R3 · View · Menu": "R3 · Affichage · Menu",
  "Recentre · run / pause time · the pause menu (Share · Options)": "Recentrer · lecture / pause du temps · menu pause (Share · Options)",
  "In the menus": "Dans les menus",
  "D-pad or left stick ▲ ▼ · A choose · B back · Start leaves the pause":
    "Croix ou stick gauche ▲ ▼ · A choisir · B retour · Start quitte la pause",
  "Settings · search them (flying: ⇧M when the flight does not use that key — else Esc › Settings or ⌘K)":
    "Réglages · les rechercher (en vol : ⇧M si le vol n'utilise pas cette touche — sinon Échap › Réglages ou ⌘K)",
  "Game tools (developers: a local build or ?dev) — status, placement, targets, time, performance · the loads debugger (the Labo's ⋯): compiles, predictions, preloads, tiles, workers, memory on a live timeline":
    "Outils de jeu (développeurs : build local ou ?dev) — état, placement, cibles, temps, performances · le débogueur des chargements (le ⋯ du Labo) : compilations, prédictions, préchargements, tuiles, workers, mémoire sur une frise en direct",
  "Details & physical readouts": "Détails et mesures physiques",
  "Hide the interface (⇧H everywhere, flying too) · fullscreen · save PNG (flying, H F P fly: the toolbar's buttons)":
    "Masquer l'interface (⇧H partout, en vol aussi) · plein écran · enregistrer en PNG (en vol, H F P pilotent : boutons de la barre d'outils)",
  Esc: "Échap",
  "Closes the panel on top; with nothing open, the pause menu (the time stops): resume, save, load, settings":
    "Ferme le panneau du dessus ; si rien n'est ouvert, le menu pause (le temps s'arrête) : reprendre, sauvegarder, charger, réglages",
  "Stops a cinematic or a drone's flight played (flying: releases the controls)":
    "Arrête une cinématique ou le vol d’un drone rejoué (en vol : relâche les commandes)",
  "Quick save · quick load": "Sauvegarde rapide · chargement rapide",
  "Undo · redo": "Annuler · rétablir",
  "This sheet": "Cette fiche",
  "Undo: {0}": "Annuler : {0}",
  "Redo: {0}": "Rétablir : {0}",
  "Scene: {0}": "Scène : {0}",
  "{0} settings": "{0} réglages",
  Settings: "Réglages",
  "Search settings…  ⌘K": "Rechercher dans les réglages…  ⌘K",
  Advanced: "Avancé",
  "Could not save presets (storage unavailable)": "Impossible d'enregistrer les préréglages (stockage indisponible)",
  "All the scenes": "Toutes les scènes",
  "Your saved preset. Click to apply.": "Votre préréglage enregistré. Cliquez pour l'appliquer.",
  "Deleted preset “{0}”": "Préréglage « {0} » supprimé",
  "Preset: {0}": "Préréglage : {0}",
  "Saved preset “{0}”": "Préréglage « {0} » enregistré",
  "Save every setting that differs from the defaults as a named preset (stored in this browser).":
    "Enregistrer tous les réglages modifiés comme préréglage nommé (stocké dans ce navigateur).",
  "Save current": "Enregistrer l'actuel",
  "Your own view": "Votre propre vue",
  "Settings edited, or a saved flight": "Réglages modifiés, ou un vol sauvegardé",
  Quality: "Qualité",
  Low: "Basse",
  "Fast preview: large RK4 steps, few samples": "Aperçu rapide : grands pas RK4, peu d'échantillons",
  Medium: "Moyenne",
  Balanced: "Équilibrée",
  High: "Haute",
  "Error-controlled RK4 (1e-5), 64 spp": "RK4 à erreur contrôlée (1e-5), 64 spp",
  Ultra: "Ultra",
  "Error-controlled RK4 (2e-6), 256 spp, fine realtime steps": "RK4 à erreur contrôlée (2e-6), 256 spp, pas temps réel fins",
  "Best interactive image: light realtime rays (small blocks, sharp while moving or animating), render scale ≤ 1.25, ultra refinement when still":
    "Meilleure image interactive : rayons temps réel légers (petits blocs, nets en mouvement ou en animation), échelle de rendu ≤ 1.25, affinage ultra à l'arrêt",
  "Fluid first (≈ 60 fps): a 16 ms frame budget, coarser realtime rays, the render scale lowered when needed (dynamic resolution)":
    "Fluidité d'abord (≈ 60 fps) : budget de trame de 16 ms, rayons temps réel plus grossiers, échelle de rendu abaissée si besoin (résolution dynamique)",
  "{0} quality": "Qualité {0}",
  "No setting matches “{0}”": "Aucun réglage ne correspond à « {0} »",
  "Nothing here.": "Rien ici.",
  "Load equirectangular panorama…": "Charger un panorama équirectangulaire…",
  "Any 2:1 image (JPEG, PNG, AVIF…). It stays in your browser.": "Toute image 2:1 (JPEG, PNG, AVIF…). Elle reste dans votre navigateur.",
  "Enable {0}": "Activer {0}",
  "Reset {0}": "Réinitialiser {0}",
  "Modified — click to reset to default": "Modifié — cliquez pour rétablir la valeur par défaut",
  "Default: {0} · double-click the label to reset": "Par défaut : {0} · double-cliquez sur le libellé pour réinitialiser",
  "Copy share link": "Copier le lien de partage",
  "URL with every non-default setting": "URL avec tous les réglages modifiés",
  "Export settings…": "Exporter les réglages…",
  "Download as JSON": "Télécharger en JSON",
  "Import settings…": "Importer des réglages…",
  "Load a JSON file": "Charger un fichier JSON",
  "Keyboard shortcuts": "Raccourcis clavier",
  "Connect a USB controller…": "Connecter une manette USB…",
  "If the browser does not see it": "Si le navigateur ne la voit pas",
  "Reset everything": "Tout réinitialiser",
  "Restore all defaults (undoable)": "Rétablir toutes les valeurs par défaut (annulable)",
  "All settings reset — ⌘Z to undo": "Tous les réglages réinitialisés — ⌘Z pour annuler",
  "Link copied to the clipboard": "Lien copié dans le presse-papiers",
  "Copy this link:": "Copiez ce lien :",
  "Imported {0}": "{0} importé",
  "Import failed: {0}": "Échec de l'import : {0}",
  "Keyboard & mouse": "Clavier et souris",
  "Controller not detected? Press a button with the page focused. A wired Xbox 360 pad in Chrome, Edge or Arc: ":
    "Manette non détectée ? Appuyez sur un bouton avec la page active. Manette Xbox 360 filaire dans Chrome, Edge ou Arc : ",
  "connect it (USB)": "connectez-la (USB)",
  "Atlas de Kerr — renders & videos ↗": "Atlas de Kerr — rendus et vidéos ↗",
  "Search scenes…": "Rechercher des scènes…",
  "Search scenes": "Rechercher des scènes",
  "Close (Esc)": "Fermer (Échap)",
  Close: "Fermer",
  Scenes: "Scènes",
  Current: "Actuelle",
  // (data the extractor does not see: the gallery's "All" filter, a toggle's default in the footer)
  "Every scene": "Toutes les scènes",
  on: "activé",
  off: "désactivé",
  All: "Toutes",
  // (phase 2: the propellant counted by default)
  Propellant: "Propergol",
  "The Crew engine burns propellant (the Cinema engine has no tank): a relativistic rocket whose tank holds a rapidity budget vₑ ln(m₀/m_dry); every burn spends ∫a dτ of it and the craft lightens (m/m₀ = e^(−w/vₑ)) — the engine's force fixed, its acceleration grows. In the air the ambient pressure on the nozzle lowers the thrust and the Isp. Each craft has its own tank, full again with a new flight. When it is empty the engines stop; the planners show the plan's cost against what is left.":
    "Le moteur Équipage consomme du propergol (le moteur Cinéma n'a pas de réservoir) : une fusée relativiste dont le réservoir contient un budget de rapidité vₑ ln(m₀/m_sec) ; chaque poussée en dépense ∫a dτ et l'engin s'allège (m/m₀ = e^(−w/vₑ)) — la force du moteur restant la même, son accélération augmente. Dans l'air, la pression ambiante sur la tuyère réduit la poussée et l'Isp. Chaque engin a son propre réservoir, plein à chaque nouveau vol. Vide, les moteurs s'arrêtent ; les planificateurs montrent le coût du plan face à ce qui reste.",
  "Coming down onto the ground faster than this is a crash: the gear collapses (a craft without one breaks). Two thirds of it is the gear's limit — between the two, a hard landing that damages it. A real gear: 3 m/s, a collapse near 4.5.":
    "Toucher le sol plus vite que cela est un crash : le train cède (un engin sans train se brise). Les deux tiers sont la limite du train — entre les deux, un atterrissage dur qui l'endommage. Un vrai train : 3 m/s, il cède vers 4,5.",
  "Forgiving landing gear": "Train d'atterrissage indulgent",
  "Gyroscopic attitude near the hole": "Attitude gyroscopique près du trou",
  "Near Gargantua the ship's axes are carried as gyroscopes are (Fermi–Walker transport): a ship that does not turn precesses against the distant stars — the geodetic precession, 59° a turn on an orbit at 10 M, and the hole's frame dragging. Off: its attitude held on the distant stars.":
    "Près de Gargantua, les axes du vaisseau sont transportés comme ceux d'un gyroscope (transport de Fermi–Walker) : un vaisseau qui ne tourne pas précesse par rapport aux étoiles lointaines — la précession géodétique, 59° par tour sur une orbite à 10 M, et l'entraînement du référentiel par le trou. Désactivé : son attitude reste fixe par rapport aux étoiles lointaines.",
  "The landing gear's limits three times a real one's: a landing up to 9 m/s down, a crash past 13.5.":
    "Les limites du train trois fois celles d'un vrai : un atterrissage jusqu'à 9 m/s de descente, un crash au-delà de 13,5.",
  Wind: "Vent",
  Calm: "Calme",
  "No wind, no turbulence": "Ni vent ni turbulence",
  Light: "Léger",
  "4 m/s at 10 m, light turbulence": "4 m/s à 10 m, turbulence légère",
  Moderate: "Modéré",
  "9 m/s at 10 m, moderate turbulence and gusts": "9 m/s à 10 m, turbulence modérée et rafales",
  Strong: "Fort",
  "15 m/s at 10 m, strong turbulence and gusts": "15 m/s à 10 m, forte turbulence et rafales",
  "The air's own motion: a mean wind growing with the height (a jet near 11 km, nothing above 30 km), its direction turning with the place and the day; the Dryden model's turbulence; now and then a gust. The same flight, the same weather.":
    "Le mouvement propre de l'air : un vent moyen qui forcit avec l'altitude (un courant-jet vers 11 km, rien au-dessus de 30 km), sa direction tournant avec le lieu et le jour ; la turbulence du modèle de Dryden ; de temps en temps une rafale. Le même vol, la même météo.",
  "Show the frame rate": "Afficher les FPS",
  "Show the data's loading": "Afficher le chargement des données",
  "Auroras from the real space weather": "Aurores de la vraie météo de l'espace",
  "Magnetosphere diagram": "Schéma de la magnétosphère",
  "The magnetosphere of the planet you are near, drawn as a diagram: field lines on L-shells traced in its real field (IGRF-14 for the Earth, JRM33 and the current disc for Jupiter, Cassini's for Saturn…), the magnetopause and the bow shock about the Sun's direction. A diagram, not a view: the shells are chosen to show the field.":
    "La magnétosphère de la planète proche, en schéma : les lignes de champ sur des coquilles L tracées dans son vrai champ (IGRF-14 pour la Terre, JRM33 et le disque de courant pour Jupiter, celui de Cassini pour Saturne…), la magnétopause et l'onde de choc autour de la direction du Soleil. Un schéma, pas une vue : les coquilles sont choisies pour montrer le champ.",
  "While the scene's time is within three hours of now, the auroras follow the real space weather: NOAA's planetary K index, refreshed every 15 minutes. Offline, in the past or the future, or with this off: the Auroras setting's.":
    "Tant que l'heure de la scène est à moins de trois heures de maintenant, les aurores suivent la vraie météo de l'espace : l'indice Kp planétaire de la NOAA, relu toutes les 15 minutes. Hors ligne, dans le passé ou le futur, ou ceci coupé : le réglage Aurores.",
  "Life at sea": "La vie en mer",
  "Where the AIS shows no ship within 40 km — offline, the open ocean, no relay key —, the sea lives on its own: cargo ships and tankers on the deep water, ferries, fishing and sailing boats near the coasts, ships at anchor off the shore, a warship now and then. In the coves and off the beaches, sailing and motor boats lie at anchor, many in summer, few in winter, none in a heavy sea. The same for everyone in a room; the ships' wakes, lights and radar echoes as real ships'.":
    "Là où l'AIS ne montre aucun navire à moins de 40 km — hors ligne, en plein océan, sans clé du relais —, la mer vit d'elle-même : porte-conteneurs et pétroliers au large, ferries, pêcheurs et voiliers près des côtes, navires au mouillage, un bâtiment de guerre de temps en temps. Dans les criques et devant les plages, voiliers et bateaux à moteur sont à l'ancre : beaucoup l'été, peu l'hiver, aucun par grosse mer. La même pour tous dans un salon ; les sillages, feux et échos radar des navires comme ceux des vrais.",
  "Show the network": "Afficher le réseau",
  "A small square in the top-left corner, live: green while the game downloads (the relief's and photographs' tiles, the scenery, the weather — it flashes at each answer in), amber while data is wanted and nothing downloads (a stall), red when a request failed or the server asked to slow down, grey when nothing is wanted.":
    "Un petit carré en haut à gauche, en temps réel : vert pendant que le jeu télécharge (les tuiles du relief et des photographies, le décor, la météo — il clignote à chaque réponse reçue), ambre quand des données sont attendues et que rien ne télécharge (un blocage), rouge quand une requête a échoué ou que le serveur a demandé de ralentir, gris quand rien n'est attendu.",
  "While the world's data comes in, a small line at the top of the screen says what is still loading: the relief's and the photographs' tiles (how many), the scenery's step (the land cover, the roads and water, the buildings — their tiles in and wanted —, the forest), a world's finer maps, the horizons' bake, and what failed. Hidden when nothing loads.":
    "Pendant que les données du monde arrivent, une petite ligne en haut de l'écran dit ce qui charge encore : les tuiles du relief et des photographies (combien), l'étape du décor (l'occupation du sol, les routes et l'eau, les bâtiments — leurs tuiles reçues sur demandées —, la forêt), les cartes fines d'un monde, le calcul des horizons, et ce qui a échoué. Cachée quand rien ne charge.",
  "A small counter in the top corner: the frames per second and the frame's time, refreshed twice a second.":
    "Un petit compteur dans le coin en haut : les images par seconde et le temps d'une image, mis à jour deux fois par seconde.",
  "Planetary atlas": "Atlas planétaire",
  "Loading planetary atlas…": "Chargement de l’atlas planétaire…",
  "Reference grid — imagery unavailable": "Quadrillage de référence — imagerie indisponible",
  "Pink collision hitboxes": "Volumes de collision roses",
  "Collision hitboxes — waiting for scenery": "Collisions — chargement du décor",
  trees: "arbres",
  buildings: "bâtiments",
  "On foot: show the actual CPU tree trunks, crowns and building collision volumes in pink, including courtyard boundaries. X-ray wireframe within 60 m; diagnostic only, disable after checking alignment.":
    "À pied : affiche en rose les volumes réellement utilisés par les collisions CPU des troncs, couronnes et bâtiments, y compris les cours intérieures. Contours visibles à travers le décor dans un rayon de 60 m ; diagnostic à désactiver après vérification de l’alignement.",
} satisfies Record<string, string>;

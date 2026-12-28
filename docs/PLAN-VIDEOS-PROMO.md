# PLAN-VIDEOS-PROMO — des vidéos promotionnelles PRO avec le réalisateur des e2e

> **État (3 déc. 2026)** : **mode normal**. **PV0 fait** (e2e `promo-engine` réussi sur kerr-mini). **PV1 fait** : programme de plans,
> orbite calculée autour de l'avion, trépied, coupes franches ; défauts de la vue spectateur corrigés. **PV2 fait** : l'avion et un
> lieu cadrés ensemble (plans `poi`, trépied `with`), e2e Golden Gate réussi. **PV3 fait** : le son du jeu (moteurs, vent) enregistré
> image par image, rejoué hors temps réel, mixé dans le MP4 ; e2e voltige F-35 réussi. **PV4 (2 déc., soir UTC)** : les clips de tous les thèmes
> écrits (combat, porte-avions, formation, vol bas, cockpit, dogfight au canon, vallée de Chamonix et grue, piste, A320 en courte finale,
> ponts, mission « Guerre Méditerranée », éditeur de missions) ; l'état de chacun dans le tableau de PV4. **PV6 (3 déc.)** avancé avant
> PV5, à la demande de Sam : l'outil réglable (tous les réglages de rendu, HDR10, cadence du jeu), n'importe quel e2e filmé, le
> lancement depuis le tableau de bord, le guide [VIDEOS-PROMO.md](VIDEOS-PROMO.md) ; état dans sa section. **PV5 ouvert (3 déc.)** : les sept films demandés par Sam écrits (Terre entière, voler partout, A320 à KLAX, F-35 à plusieurs, système solaire, Ranger, Gargantua), le réalisateur étendu (plans `path` et `free`, autres astres, préréglages en plein film) ; état dans sa section. Les e2e de l'outil tournent en
> 720p24, raster à 0,5 (décision de Sam) ; les vidéos livrées restent en 1080p24 à l'échelle 1. L'état de chaque lot est tenu ci-dessous et dans
> [progress-to-destination.md](../progress-to-destination.md).

## Demande et décisions de Sam (2 décembre 2026)

**Demande.**
- « Que des plans exceptionnels (avec toutes les données chargées). »
- Sujets : manœuvres, voltige, vol bas, dogfight, superbes paysages, vols près des plus beaux ponts, missions de guerre.
- Qualité élevée : « raster 100 %, chaque pixel, rendu en ×1, ratio de pixel 1 (ça tournera en faible fps, mais voir le jeu en 24 fps et
  donc la vidéo en 24 fps, en 1080 ou en 720) ».
- « Outil parfait pour créer des vidéos promotionnelles du jeu, avec toutes les options, toggle de l'UI, changer de vue, réalisateur
  cinéma PRO, vue de l'avion + un point d'intérêt (paysage, pont…) ».

**Décisions.**
- **Outil : script seulement.** Des découpages écrits, rendus sur le labo ; pas de panneau en jeu.
- **On améliore le tooling vidéo e2e existant** (« le tooling vidéo e2e qu'on a fait hier doit être amélioré au niveau Vidéos
  promotionnelles PRO full options » ; « on doit utiliser et améliorer le tooling vidéo e2e actuel ») : `tests/e2e/lib/director.ts`
  (`Director`, ses plans, ses coupes, `cuts.json`, l'encodage ffmpeg). Pas d'outil parallèle. Le mode temps réel des e2e et du Flight
  Lab reste tel quel ; le `Director` gagne un mode « promo ».
- **Livrables, première passe** : un clip de 20 à 40 s par thème (voltige, vol bas, dogfight, paysages, ponts, guerre), puis une
  bande-annonce de 60 à 90 s montée à partir d'eux, avec titres.
- **Son** : seulement les sons du jeu (les moteurs, le vent) ; ni annonces, ni alertes, ni musique.
- **Machine** : kerr-mini.

## Ce qui existe (inventaire du 2 décembre)

**Capture et horloge.**
- `Director` (`tests/e2e/lib/director.ts`) filme en temps réel le screencast de DevTools (JPEG 82), cache l'interface (`hide-ui`,
  `film-clean`), coupe entre les vues et encode en 30 i/s (CRF 23). Utilisé par le Flight Lab `--realtime`, les e2e `war-*` et
  `airport-film`.
- Horloge pas à pas : `__bh.freeze(on)` fige la simulation et laisse le rendu converger ; `__bh.step(dt)` avance l'horloge des images,
  la simulation et le rendu. `scripts/camera-video.ts` et `scripts/giant-free-video.ts` filment déjà ainsi, en tracé ou sans contrôle
  de la qualité.
- `__bh.video`, `__bh.render` et la fenêtre de rendu passent par le rendu **hors ligne tracé** ; le raster ne s'en sert jamais
  (`t === this.live`). Ce n'est pas notre voie : Sam veut le raster.

**Réglages de qualité.**
- `__bh.forceScale(1)` force l'échelle de rendu.
- `earthRasterShading: "every"` ombre chaque pixel à chaque image (par défaut `auto` : de 1/2 à 1/16 des pixels).
- `earthRasterScale` vaut 0,75 en mouvement.
- `pixelRatio` est plafonné à 1,25 dans les préréglages.
- `motionBlur` (0,5 = obturateur à 180°), `dof`, `dofFocus`, `dofAperture`.

**Caméras.**
- Le réalisateur du vol (`cine/brain.ts`) et les montures (cockpit, chase, wing, quarter…).
- La caméra libre et ses sujets (`camera/subjectcam.ts` : chase, aboard, tower, around, group).
- Le regard verrouillé (`setLookAt`), `viewAt` et les voyages.

**Contenu.**
- Les figures de voltige de l'autopilote du F-35 (`__bh.flight.f35.figure`).
- Les combats (`f35.fights/fly` : dogfight, BVR, war…).
- Les missions et vues exceptionnelles (`game/views.ts` : Grand Canyon, Mach Loop, Star Wars Canyon, fjords, Himalaya, Patagonie,
  Islande…).
- Les ponts célèbres (`system/bridge-catalogue.ts` : Golden Gate, Normandie, Tancarville, Millau, Brooklyn, Akashi-Kaikyō).
- Les points d'intérêt (`game/pois.ts`, `system/landscapes.ts`).

**Données.** `__bh.sys.flightReady()` dit ce qui manque encore : tuiles, orthophotos, décor proche, forêts, bâtiments lointains. Le
cache disque des e2e (`E2E_EARTH_DATA`) garantit les mêmes données d'un rendu à l'autre.

**Pièges relevés.**
- Le flou de mouvement lit l'heure murale entre deux images (`renderer.shutterShare`).
- Le trafic réel suit l'horloge murale.
- Les attentes du `Director` sont des `setTimeout` en temps réel.
- La capture de la page est en 8 bits.

## Lots

| Lot | Contenu | Preuve |
|---|---|---|
| **PV0** | **Le moteur de capture promo dans le `Director`.**<br>- `record({ promo })` : 24 i/s, 1920×1080 ou 1280×720, `pixelRatio` 1, échelle forcée à 1, `earthRasterShading: "every"`, raster.<br>- Une image rendue par pas de 1/24 s, chaque image en PNG.<br>- Le flou de mouvement sur le pas simulé (180°).<br>- Les données attendues avant chaque plan et à chaque image (`flightReady`, plafonné).<br>- Le trafic sur l'horloge du film.<br>- Encodage H.264 en haute qualité (CRF 14, profil High, 24 i/s). | unitaire (le plan des images, l'encodage) ; e2e court sur kerr-mini : 5 s filmées, 120 images, toutes à 100 %, ombrage complet, aucune donnée en attente ; captures montrées |
| PV1 | **Le découpage scripté.**<br>- Un clip est un fichier de scènes : la mise en place (lieu, heure, météo, appareil, figure, combat, mission) et ses plans, avec leur durée et leurs mouvements de caméra.<br>- Plans : grue, orbite, passage, travelling, téléobjectif, vue cockpit, « avion + point d'intérêt ». Le flou de profondeur fait le point sur le sujet.<br>- Le temps des plans est celui du film, pas des `setTimeout` : les plans et les coupes tombent juste à l'image près. | unitaire (le découpage → le plan des images) ; un clip court rendu |
| PV2 | **« Avion + point d'intérêt »** : l'appareil et un lieu (un pont, un sommet, une ville) cadrés ensemble, la caméra placée au sol ou en vol, le relief et les bâtiments évités | unitaire (le cadrage des deux points) ; captures Golden Gate et Millau |
| PV3 | **Le son du jeu**, seulement les moteurs et le vent.<br>- Chaque image enregistre ce qu'elle donne au moteur de son.<br>- Après la capture, ce son est rejoué dans un `OfflineAudioContext` suspendu à chaque image : synchronisé à l'image près malgré la capture lente.<br>- Bips, alertes, voix, radio, musique et interface coupés.<br>- Mixé dans le MP4 (AAC). | unitaire (le rejeu sur une courte séquence) ; un clip écouté |
| PV4 | **Les clips par thème** : voltige, vol bas, dogfight, paysages, ponts, guerre ; 20 à 40 s chacun, à l'heure dorée quand le sujet s'y prête | les six clips sur kerr-mini, montrés à Sam |
| PV5 | **La bande-annonce** : 60 à 90 s montées à partir des clips, avec fondus, cartons de titres et son enchaîné. **Le texte des titres (nom du jeu, accroches) : à décider par Sam** | la bande-annonce montrée à Sam |
| PV6 | **L'outil réglable et le guide** (élargi le 3 déc. 2026 à la demande de Sam) : chaque film promo tourné avec les réglages de rendu choisis (résolution, HDR10, ratio de pixels, sous-échantillonnage, ombrage raster, échelle en mouvement, cadence forcée ou celle du jeu, reflets) ; n'importe quel e2e filmé (`E2E_RECORD=1`, temps réel) ; tout lançable depuis le tableau de bord (vue « Promo films », versions en file) ; le guide `docs/VIDEOS-PROMO.md` et sa ligne dans la carte des docs | unitaires (réglages, HDR10, réalisateur) ; e2e `promo-engine` tous réglages sur kerr-mini ; un e2e ordinaire filmé ; la page du tableau de bord vue |

## Notes de conception

- **Une image rendue par pas.** Pour chaque image : la simulation avance de 1/24 s, puis l'image est rendue une fois et capturée. Les
  effets temporels (TAAU, reprojection) voient alors le jeu comme s'il tournait à 24 i/s, avec un mouvement juste. Ils ne voient ni
  image figée répétée, ni saut. Avec l'ombrage complet, aucun pixel n'est reconstruit de l'historique.
- **Les données.** Au début d'un plan, on attend `flightReady` (plafonné, chaque manque dit). Image par image, une tuile proche encore
  en attente fait patienter, rendu figé, jusqu'à un plafond. Le dépassement est noté dans `cuts.json` et dans le journal du rendu,
  jamais tu.
- **Le flou de mouvement** prend l'obturateur du film (180° à 24 i/s) au lieu de l'heure murale (`renderer.filmShutter`).
- **Le trafic réel** prend l'horloge du film (`trafficClock`) pendant la capture.
- **La sortie** : les PNG, un MP4 H.264 en haute qualité pour la diffusion, `cuts.json` (plans, données, durée de rendu par image). Le
  maître sans perte (ProRes) n'est pas prévu, sauf si Sam le demande.

## PV0 — fait (2 décembre 2026)

**Ce qui est fait.**
- **Jeu.**
  - `__bh.film` : `start`, `frame`, `converge`, `tripod`, `state`, `stop`.
  - La boucle tenue : une image dessinée seulement quand le film la demande.
  - L'horloge du film pour le rendu (flashs, animations, obturateur) et pour le trafic réel.
  - Le décor proche toujours complet pendant un film.
- **`Director`** (`tests/e2e/lib/director.ts`).
  - `recordPromo()` : la page à 1920×1080, pixel ratio 1, raster à l'échelle 1, chaque pixel ombré, interface cachée.
  - `frame()` : les données attendues, un pas, l'image du pas seule, une capture PNG sans perte.
  - `roll(s)`, et `stop()` : H.264 High, CRF 14, à 24 i/s ; `cuts.json` avec les coupes, les attentes de données et les temps de
    rendu.
  - Ses plans, zooms et coupes sur l'horloge du film, et non sur des `setTimeout`.
  - À chaque coupe, une **pré-roulée** de 0,5 s, jouée sans capture : le ressort de la caméra a le temps de se poser.

**Ce que les e2e ont appris.**
1. Le décor proche enchaînait des scènes « rapides » réduites à plus de 120 m/s : chaque image attendait 20 s. Il est désormais
   complet pendant un film.
2. La première image d'un plan était traînée sur tout l'écran : le flou enregistrait le ressort de la caméra qui rattrapait l'avion
   après la coupe. La pré-roulée l'a supprimé.
3. La carte des nuages de la Terre (`earthClouds`) posait un banc de nuage brun, sans détail, dans la vallée de Chamonix au couchant.
   Chaque scène choisit donc son ciel ; `earthClouds: 0` donne un ciel dégagé.

**Mesuré (kerr-mini).** 614 ms par image en médiane, environ 1 s capture comprise : un clip de 30 s en environ 12 min, plus le
chargement. Preuves : unitaire `director-promo` (2 tests), e2e `promo-engine` (120 images à 1920×1080, raster, chaque pixel, aucune
donnée manquante).

**Reste ouvert.** Le plan « around » du `Director` (orbite fixe autour de l'appareil) ne s'est pas vu dans l'e2e : l'image est restée
derrière l'avion. Ce sera vérifié avec l'orbite animée de PV1.

## PV1 — fait (2 décembre 2026)

**Les plans.**
- `program(shots)` : une suite de plans, chacun tenu sa durée sur l'horloge du film ; le dernier est tenu jusqu'à la fin.
- `orbit` : la caméra libre est posée **à chaque image** par le réalisateur (`__bh.film.eye`), sur l'horizon local de l'avion, de sorte
  qu'elle reste de niveau quand il s'incline.
  - Le cap, l'assiette, la distance (en mètres) et le champ vont d'une valeur à l'autre, adoucis au départ et à l'arrivée.
  - La caméra est placée pour la position de l'avion après le pas de l'image, et sa vitesse est mesurée d'image en image.
- `tripod` : la vue « tower » de la caméra libre, posée en un lieu (`__bh.film.tripod`, WGS84, hauteur sur le sol) et gardée là.
  Elle suit le relief à mesure que les tuiles fines arrivent.
- Les e2e de l'outil tournent en 720p24, raster à 0,5 (décision de Sam) ; `PROMO_FULL=1` donne 1080p24 à l'échelle 1.

**Ce que les e2e ont appris (et qui est corrigé).**
1. **La monture « around » du jeu ne pouvait pas servir.** L'image venait du plan du réalisateur précédent, au pixel près ; d'où
   l'orbite calculée par le réalisateur.
2. **La caméra libre suivait encore le vaisseau.** Elle gardait son propre écart (39 m) et ne prenait de notre calcul que la visée :
   l'avion sortait du cadre et y revenait. `film.eye` lâche désormais ce suivi (`releaseFollow`) et efface tout virage ou toute inertie
   en cours.
3. **L'avion disparaissait pendant l'orbite** (vu par Sam).
   - La caméra était posée pour l'instant suivant avant l'attente des données. Les images dessinées pendant l'attente avaient la caméra
     un pas en avance sur l'avion.
   - L'image capturée prenait alors tout le pas de l'avion pour son mouvement, et le flou l'effaçait.
   - Désormais, la caméra est posée pour l'instant présent pendant l'attente, puis pour le pas juste avant lui.
   - Mesure : l'avion à moins de 0,001 de la demi-largeur du centre, à chaque image ; distance de 40 à 25 m comme demandé.
4. **Le trépied donnait des images noires.**
   - Posé à 3 m dans Chamonix, il tombait parfois dans un bâtiment, selon que celui-ci était déjà chargé.
   - Une image noire (un PNG de 35 à 76 Ko, contre 2,6 Mo pour une image) est maintenant refaite, et le trépied monte de 10 m.
5. **Un audit des vues** (avion piloté, ses effets, les autres objets, depuis la caméra libre) n'a trouvé aucun manque. La caméra libre
   dessine :
   - l'avion piloté et ses flammes, traînées, plasma, feux, leurres, sillage et ombre ;
   - les avions de ligne et leurs feux, les bateaux, les porte-avions, le combat, l'escadrille et les rampes d'approche.

   Il a relevé des défauts, tous corrigés :
   - le train et les gouvernes avançaient sur l'heure murale pendant un film ; ils suivent maintenant le pas du film
     (`filmHold.dt`) ;
   - les leurres et la chaleur d'un combat restaient dessinés hors du vol ;
   - la vue thermique de l'EOTS restait active en caméra libre.

   Restent ouverts : l'ombre de l'avion en retard d'une image depuis la caméra libre (`shadowBound`), et les prises de « Rendu ›
   Vidéo » qui n'enregistrent pas la place de l'avion vu depuis la caméra libre.

**Preuves.** Unitaire `director-promo` (3 tests : moteur, orbite et trépied, image noire), sondes sur kerr-mini (distances et place à
l'écran image par image), e2e `promo-engine` (journal).


## PV2 — fait (2 décembre 2026)

**Les plans « avion + point d'intérêt ».**
- `poi` : l'avion et un lieu (`at` : latitude, longitude, hauteur sur la mer ; le N du géoïde ajouté, WGS84) cadrés ensemble. La caméra
  libre est posée à chaque image derrière l'avion, sur la ligne qui va du lieu à lui :
  - `yaw` tourne autour de l'avion depuis cette ligne (0 : le lieu juste derrière lui) ; `pitch` et `dist` en degrés et en mètres ;
  - la visée est partagée entre les deux (`aim`, 0 l'avion, 1 le lieu) et le champ s'ouvre pour les tenir (`fovMin`…`fovMax`, 20 à
    60° par défaut, avec un cinquième de marge) ;
  - **l'avion est le sujet** : si les deux sont trop écartés pour le champ maximal, la visée revient vers l'avion jusqu'à le garder dans
    les quatre cinquièmes du cadre (`framePair`, noté dans `cuts.json › craftFirst`).
- `tripod` avec `with` : le même cadrage depuis un trépied fixe, le sol sous lui relu à chaque image. Sans `with`, le trépied reste le
  téléobjectif de la vue « tower », sur l'avion seul.
- Valeurs de cap, d'assiette, de distance et de visée animées d'un bout à l'autre du plan, comme pour l'orbite.
- `when(t, js, label)` : une action placée à l'image près sur l'horloge du film (une manœuvre, un tir, une lumière), dite dans le
  journal quand elle part. Dans l'e2e : à 10,6 s, juste avant le tablier, le cap tenu passe à 140° avec 60° d'inclinaison permise
  (30° par défaut, trop sage pour un plan) — le virage à droite au-dessus du pont demandé par Sam.
- **Les voitures du décor restent immobiles pendant un film** : leur horloge (`renderer.rainClock`) ne tourne pas tant que le monde est
  figé. La faire avancer au pas du film a fait flotter des points gris au-dessus des collines lointaines ; le changement est retiré et
  noté dans [PROBLEMES-A-REGLER](PROBLEMES-A-REGLER.md).

**Ce que les e2e ont appris (et qui est corrigé).**
1. **Le jet volait pendant le chargement de la scène** : au début du film, il avait déjà passé le pont. Les scènes promo le figent
   (`__bh.freeze(true)`) dès qu'il est placé ; le film le libère.
2. **Le plan de côté (65 à 85° de la ligne, à hauteur du jet)** : le champ montait à 75°, le jet devenait petit et se confondait avec
   les collines de San Francisco à l'horizon (vu par Sam). Désormais le champ s'arrête à 60° par défaut, et le plan devient un
   trois-quarts arrière pris par-dessous (`pitch` −8°) : le jet se détache sur le ciel, le pont derrière lui.
3. **Le trépied posé à Fort Point même** était contre les murs du fort : les premières images étaient sombres. Posé sur l'eau au large,
   il voit le détroit.
4. **Le trépied en téléobjectif seul** ne montrait que le jet sur un ciel vide. Avec `with`, il cadre le jet et le pont ensemble.
5. **Le dernier plan tenu jusqu'à ce que le jet ait bien dépassé le pont** (Sam) : le film passe à 15 s, le trépied à 8 s ; le jet
   passe au-dessus du milieu du tablier vers 11,2 s.

**Mesuré (kerr-mini, 720p24 à l'échelle 0,5).** 295 ms par image en médiane (p95 329) ; 360 images (15 s), aucune image noire,
aucune donnée abandonnée ; le jet en vol tout le film, ni perdu ni en pause, relevé chaque seconde (146 à 172 m sur la mer, 167 à
170 m/s) ; le virage parti à 10,63 s. Preuves : unitaire `director-promo` (4 tests, dont le cadrage des deux points et la priorité à
l'avion), e2e `promo-poi` (journal `remote-results/20261202-185041-promo-poi-6`), planche
`docs/progress/videos-promo/pv2-golden-gate.jpg`.

**Reste ouvert.**
- Le viaduc de Millau prévu dans la preuve de PV2 n'est pas filmé : il passe au clip « ponts » de PV4.
- Le trépied sur l'eau montre, au pied des collines du Marin, une bande blanche le long du rivage (l'écume du bord, vue de près et de
  très bas). C'est un défaut du rendu du rivage, hors de ce plan ; il est à revoir avant les clips de PV4.
- Des dalles sombres flottent sous le tablier du Golden Gate vues de ce trépied : un artefact du décor, noté dans
  [PROBLEMES-A-REGLER](PROBLEMES-A-REGLER.md) avec sa reproduction et sa sonde (`PROMO_PROBE_LAYERS=1`) ; à traiter plus tard (Sam).

## PV3 — fait (2 décembre 2026)

**Le son du jeu dans le film** ([film-sound.ts](../src/audio/film-sound.ts)) — Sam : « juste les sons du jeu (les moteurs, le vent),
pas les annonces, pas les alertes, pas la musique ».
- **Enregistré image par image.** Le film est capturé bien plus lentement qu'il ne se joue : son son ne peut pas s'entendre pendant la
  capture. Chaque appel au moteur de son (`SoundEngine`) est donc noté contre l'image capturée à laquelle il appartient (`FilmTape`) :
  - les appels continus (`update` : moteurs, vent, cellule ; les moteurs des A320, du trafic, des autres ; le canon) gardent leur
    dernier état de l'image ; les événements (un bang, le tremblement transsonique, une explosion, un tonnerre) sont tous gardés ;
  - bips, voix, radio, alarmes (dont l'alerte missile du combat), musique et clics ne sont pas enregistrés ;
  - la fenêtre : le premier passage de la boucle après le pas d'une image capturée (`film.frame()`), et lui seul. Les pré-roulages du
    directeur (`frame({ take: false })`), les images redessinées pendant l'attente des données (`converge`) n'enregistrent rien.
- **Rejoué hors temps réel.** `__bh.film.audio()` rejoue la bande sur un second moteur de son posé sur un `OfflineAudioContext`
  (`SoundEngine({ offline })`), suspendu au temps de chaque image (arrondi au quantum de 128 échantillons) : synchronisé à l'image près,
  quel que soit le rythme de la capture. Le mélange est celui du joueur (général, moteurs, ambiance), le reste à 0. Sortie : WAV
  16 bits 48 kHz stéréo (`wavOf`), son niveau (`levelOf`).
- **Mixé dans le MP4.** Le directeur (`recordPromo({ audio })`, vrai par défaut) lit le WAV par parts de 4 Mio, l'écrit
  (`film.wav`), note son niveau dans `cuts.json › audio` et le mixe en AAC 256 kb/s.
- **Pendant un film**, le moteur de son du jeu reçoit ses états au pas du film (`poseDt` : seulement quand une image avance), pas à
  l'horloge murale ; la pluie compte comme en mouvement.

**L'e2e `promo-voltige`** : un F-35 au large de Toulon, un soir de juillet à l'heure dorée, 1 200 m au-dessus de la mer (l'air chaud
et dense où ses ailes condensent), vole les programmes de voltige du jeu (`aeroPending`, mode « demo ») placés sur l'horloge du film
par `when` : un tonneau lent, un renversement à 7 g (nappes de vapeur et fils de bout d'aile), un tonneau barriqué face au soleil. Trois
orbites autour du jet.

**Ce que les e2e ont appris (et qui est corrigé).**
1. **L'attente des données réattendait à chaque image ce qu'elle avait abandonné** : au 3ᵉ plan du run 1, 8 tuiles ne sont jamais
   arrivées et chaque image attendait 60 s (Sam : « très lent, voire bloqué sur une image fixe »). Après un abandon, tant que manquent
   les mêmes données, les images suivantes du plan attendent 3 s ; l'attente complète revient à la coupe ou quand ce qui manque change.
   Les tuiles en cause sont désormais nommées dans le journal (`earthTiles.pendingWhy()` : chargement, hauteurs IGN, publication). Au
   run 2 elles sont arrivées (aucun abandon) : la cause du run 1 n'est pas établie.

**Mesuré (kerr-mini, 720p24 à l'échelle 0,5, run 20261202-193356).** 624 images (26 s), 283 ms de rendu par image en médiane (p95 326) ;
test complet 6,5 min, dont 170 s d'attente de données ; aucune image noire ni donnée abandonnée. Le son : 26,00 s, les 624 images
enregistrées (1 872 appels), rendu en 3,4 s, RMS −23,7 dBFS, crête −6,5 dBFS. Le vol : tonneau lent ; renversement à 7,0–7,2 g sous
postcombustion de 7 à 16 s (242 → 135 m/s), jusqu'à 256 segments de traînées ; tonneau barriqué jusqu'à 5,5 g. Preuves : unitaires
`film-sound` (3 tests) et `director-promo` (4), e2e `promo-voltige`, planche `docs/progress/videos-promo/pv3-voltige-f35.jpg`.

**Reste ouvert.**
- Les nappes de vapeur des ailes ressemblent à des dalles qui traînent derrière l'avion : notées dans
  [PROBLEMES-A-REGLER](PROBLEMES-A-REGLER.md) ; Sam : « on améliorera les nappes de vapeur ».
- Aucun rendu en 1080p à l'échelle 1 pour PV3.
- Le son est celui d'une écoute du joueur à la place de la caméra ; aucun effet de distance propre au cinéma (Doppler appuyé, passage).

## PV4 — les clips, en cours (ouvert le 2 décembre 2026)

**Demande de Sam (2 déc., ~19:55 UTC)** : « GO PV4 AAA avec des super mouvements caméra cinématiques, qui mettent en scène la vitesse,
les voltiges, les vues cockpit, les instruments cockpit, les missiles (vue missiles), les explosions, les vols en formation, les dogfights,
les atterrissages, décollages, les porte-avions… ». Mode normal ; chaque clip tourne en e2e sur kerr-mini (720p24 à 0,5) et se montre à
Sam ; les rendus livrés (1080p24 à 1) viennent avec la bande-annonce (PV5).

**PV4-0 — la boîte à outils caméra du directeur** (`tests/e2e/lib/director.ts`, géométrie pure testée en unitaire) :
- **Tout sujet** (`about`) : l'avion du joueur (`self`), un équipier (`wing:k`), un appareil ou une cible d'un combat (`cbt:<id>`,
  `cbt:first` le premier chasseur vivant), un missile (`msl:<id>`, `msl:last` le dernier tiré). Un sujet disparu (missile explosé, avion
  abattu) garde sa dernière place : la caméra reste sur l'explosion. Place, vitesse et axes lus en ECEF (`__bh.film.subject(id)`).
- **Poursuite** (`chase`) : derrière et au-dessus du sujet dans ses axes, la caméra en retard d'un ressort (`lag` [s]) — elle s'écarte
  dans les virages, ce qui montre la vitesse —, l'horizon qui suit une part du roulis (`bank`), un tremblement réglé (`shake`, croît avec
  la vitesse et le facteur de charge).
- **Passage** (`flyby`) : un œil fixe posé à `lead` secondes devant le sujet sur sa trajectoire, décalé de côté et en hauteur (au-dessus
  du sol ou de la mer), qui pivote pour le suivre : le jet arrive, passe en trombe, s'éloigne.
- **Travelling** (`track`) : la caméra vole à côté du sujet à sa vitesse, horizon de niveau, ses décalages animés (le dépasser, glisser
  de l'arrière à l'avant).
- **Deux sujets** (`pair`) : le cadrage de PV2 (`framePair`) entre deux sujets mobiles — le chasseur et sa proie, le missile et sa cible.
- **Cockpit animé** : les regards du pilote (cap, site, champ) animés sur le plan — les instruments, le HUD, l'équipier par la verrière.
- **Roulis de l'œil** (`__bh.film.eye(…, roll)`) et **mise au point** suivie sur le sujet (`dof`).

**Les clips** (20 à 40 s chacun, ordre proposé) :
| Clip | Contenu | Plans phares |
|---|---|---|
| PV4-1 Combat | dogfight au large de Toulon : poursuite du bandit, canon, AIM-9X | vue missile jusqu'à l'impact, explosion tenue, HUD sur la cible |
| PV4-2 Porte-avions | catapultage et appontage (Ford, Charles-de-Gaulle) | trépied au ras du pont, passage sur la crosse, travelling au départ |
| PV4-3 Formation | quatre F-35 en échelon, la rupture | travelling le long de la patrouille, regard du cockpit vers l'équipier |
| PV4-4 Vitesse / vol bas | au ras de la mer puis dans un canyon | passages au sol, poursuite basse, cockpit à 15 m |
| PV4-5 Cockpit et instruments | HUD, PCD, HMD | regards animés, mise au point |
| PV4-6 Décollages et atterrissages | F-35 sous postcombustion, A320 en courte finale | trépied au seuil, travelling au décollage |
| PV4-7 Paysages et ponts | Millau, les Alpes | « avion + lieu », grue |
| (PV3) Voltige | déjà filmée | — |

**Décisions de Sam en cours de PV4 (2 décembre 2026)** :
- Combat (~20:30 UTC) : « assure-toi que le tir est quand le HUD le dit (rouge) et qu'on voie l'explosion de l'ennemi ». Le tir du
  pilote part sur le repère SHOOT rouge (`combatHud(…).shoot`), vérifié par le test (run 5 : repère à 7,54 s, FOX 2 à 8,83 s, repère
  allumé). L'explosion d'un avion abattu est faible **dans le jeu** (éclair de proximité, épave sans feu ni fumée) : entrée
  PROBLEMES-A-REGLER, lot « abattage AAA » proposé à Sam, pas encore décidé.
- (~21:50 UTC) : « tant qu'on teste, on peut se permettre de ne plus attendre le chargement des données pour aller plus vite ; on va
  améliorer les plans : plus cinématographiques, comme le mode réalisateur de la caméra, et du dynamisme. Décollage avec un virage dès
  qu'on a décollé de quelques mètres… c'est un jeu d'avion de chasse, faut que ça déchire ! » Appliqué : le réalisateur n'attend plus
  les données dans les films de test (`dataS`/`shotDataS` à 0 par défaut ; `PROMO_FULL=1` ou `PROMO_WAIT=1` attendent 60/120 s) — ce
  qui manque à la première image d'un plan est seulement noté (`dataWaits[].skipped`). La grammaire visée est celle du réalisateur du
  jeu (`src/cine/brain.ts`) : poursuite proche et large, champ ouvert par la postcombustion ; passage au téléobjectif qui tient le jet à
  40 % de l'image ; caméra au sol lointaine, longue focale. Premier clip refait : la piste (virage à 75° de gauche sous postcombustion
  à 6 m du sol, `breakStart`, finale vue de face).
- (soir) : « aussi des vues des ponts exceptionnels de France » → clip PV4-7 `promo-bridges` : sous le viaduc de Millau (ligne
  choisie dans la page par le relief, travée et cap), puis, coupe dans le lieu et le temps, sous le pont de Normandie à 25 m.
- (soir) : le train rentre « au bon moment » au décollage — à la montée positive (vs > 1,5 m/s), comme le jeu (piste : 8 m ;
  porte-avions : 1 s après la sortie de catapulte). Une demande précédente (« dès que possible ») a été retirée par Sam.
- Porte-avions (Sam, run 6 sur le mini : « l'avion vue cockpit depuis le décollage vole droit ») : la sortie de catapulte n'était
  jamais vue après la coupe au cockpit, donc ni virage ni suite ; corrigé (la sortie lue sur `catRun` en phase `cat` ou `stroke`).

- (le soir) : « oui, améliore l'abattage : des effets, une explosion, des fumées » → l'abattage AAA dans le jeu (GRAPHICS-PIPELINE « Un
  avion abattu ») ; puis « on ne voit pas le modèle 3D du missile toucher le bandit » → la vue du missile tenue jusqu'à l'impact,
  l'explosion au point le plus proche ; « pas de traînée noire » → la fumée des épaves mal placée, corrigée ; « l'e2e s'est bien passé
  visuellement ; pour la vue missile, les 2 dernières secondes, placer la caméra dans l'axe de la vitesse » → fait (run 9).

- (2 déc., ~23:00 UTC) : « Finis PV4 » → les thèmes restants filmés : cockpit et instruments (PV4-5), dogfight au canon (PV4-1b), vallée de
  Chamonix et grue sur le Mont-Blanc (PV4-4b/7), A320 en courte finale à Nice (PV4-6b) ; « aussi, des missions en vidéo (il y a des
  missions et un éditeur de missions) » → la mission « Guerre Méditerranée » filmée du pont à l'appontage (PV4-8) et l'éditeur de
  missions filmé, de la carte à la simulation (PV4-8b).

**Outil, 2 déc. (soir)** : un plan tenu jusqu'à sa coupe (`hold` ≥ 60 s, la plupart des plans des clips) joue ses mouvements (`dist`, `yaw`,
`fov`…) sur `MOVE_SPAN` = 8 s, et non plus sur 99 s : la grue de la vallée restait presque immobile (run 2). Cela change les plans
« hold: 99 » de tous les clips déjà filmés (mouvement plus franc) ; test unitaire avec témoin (`tests/director-promo.test.ts`).

**État des clips (2 décembre, ~23:50 UTC)** :
| Clip | Dernier run | Résultat |
|---|---|---|
| PV4-1 Combat | run 10, kerr-mini, réussi | runs 6–8 : abattage AAA (boule de feu, épave en feu, fumée noire, débris), vue missile jusqu'à l'impact ; run 8 jugé bon visuellement par Sam ; run 9 : les 2 dernières secondes dans l'axe du missile, mais à l'image 443 la caméra traversait la cellule du bandit ; run 10 : coupe à côté du bandit une image avant l'impact (planche `pv4-missile-axe.jpg`). Défaut du jeu noté : la traînée du missile, vue de près, fait une nappe à bords nets |
| PV4-2 Porte-avions | run 7, kerr-mini | v2 : catapulte, virage de dégagement à 75°, train à la montée positive, brin accroché ; scène proche au large jamais prête (PROBLEMES), non attendue |
| PV4-1b Dogfight au canon | run 9, ce Mac, réussi | rencontre de face, combat tournoyant, puis le canon : le jet posé sur les six heures du bandit, tenu droit le temps du placement (2 corrections, 0,94°), son pilote rendu à la détente en « extension » ; tir à 0,14°, abattu 0,5 s plus tard, rafale à 1,36° au plus ; épave suivie. Runs 1–7 ratés : nez au-dessus de la trajectoire (incidence), placement non stabilisé, bandit qui casse dès qu'il a un chasseur dans ses six heures. L'ailier ne tire pas en 60 s : son plan est omis, le clip finit sur l'épave (run 9 : tir à 0,19°, abattu 0,5 s après ; 24,5 s de film). Le sujet `wing:1` ne désignait personne (les ailiers sont numérotés à partir de 2) : clé lue à l'exécution |
| PV4-3 Formation | run 3, kerr-mini, réussi | écart serré au-dessus du Mont-Blanc, cockpit vers les équipiers, face à face au couchant ; la dislocation filmée en poursuite rapprochée |
| PV4-4b/7 Vallée et grue | run 4, kerr-mini, réussi | F-35 de Les Houches à Chamonix (ligne raccourcie : celle vers Argentière coupait un coude, relief 765 m) ; passage vu d'en haut (plus seulement le ciel), grue `dist` 45 → 320 m sur le Mont-Blanc. Run 3 perdu (écran blanc : disque du mini plein, 3,4 Go ; 577 runs supprimés de `kerr-runner`) ; run 4 : la grue monte du jet à la vallée entière ; le passage vu d'en haut tombe côté ombre (sombre) ; la première seconde voilée (données non attendues, film de test) |
| PV4-5 Cockpit et instruments | run 2, ce Mac, réussi | HUD, PCD, HMD, regard vers l'ailier (lacet 108 → 124°), tir du JSM ; défaut du jeu noté : l'EOTS reste gris (PROBLEMES). Le JSM ne laisse plus de corde blanche (turboréacteur), son vol au ras des vagues corrigé |
| PV4-6b A320 courte finale | run 3, kerr-mini, réussi | Nice, piste chargée près du terrain (placé d'abord à 650 m au large) ; passage, aile, cockpit, poursuite sur la baie, trépied dans l'herbe, roulage |
| PV4-8 Mission « Guerre Méditerranée » | run 4, kerr-mini, réussi | pont du Charles de Gaulle, catapulte, SA-11 détruit (vue de la bombe), colonne de la route Napoléon, deux bandits (vue missile), finale, brin pris, arrêt. Missiles ennemis coupés, heure avancée à 17:15Z (vallées à l'ombre). Runs 3 et 4 posés au brin. **Reste une nappe blanche derrière le jet en finale** (défaut du jeu, PROBLEMES, ouvert) : ni missile ni vapeur en vol ; seules les fumées des unités au sol détruites sont blanches et ouvertes ; le run 5 mesure si elles suivent le jet. Appontage cabré une fois sur trois (PROBLEMES) |
| PV4-8b Éditeur de missions | run 4, ce Mac, réussi | la carte sur la Provence (le jeu la renvoyait sur l'avion : réglé), l'aperçu animé de T+0 à T+10 min, l'onglet objectifs, « Simuler » cliqué, puis la mission vue de l'avion, la bombe suivie jusqu'à l'unité détruite ; run 4 : l'ailier filmé, le leader au-delà (au run 3, `wing:1` ne désignait personne) |
| PV4-4 Vol bas | run 5, kerr-mini, réussi | 26–30 m, 267 m/s, téléobjectif, ressource en postcombustion suivie, tonneau de victoire |
| PV4-6 Piste | run 6, kerr-mini, réussi | virage à 75° dès 6 m, train à la montée positive, poursuite inclinée, vue par-dessous |
| PV4-7 Ponts | run 6, ce Mac, réussi | Millau 85 m sous le tablier (plan du cockpit, puis vu d'au-delà du tablier), Normandie à 25 m ; défauts du jeu notés (haubans en pointillés, taches flottantes sous Millau) |

**3 décembre 2026 (~01:40 UTC) — les défauts du jeu relevés par les films, avant PV5** (« Règle les problèmes à régler, le problème de
nappe… pour qu'on puisse faire ensuite une bande-annonce parfaite », Sam ; e2e sur kerr-mini, puis aussi ce Mac quand il s'est libéré).
Détails et preuves dans PROBLEMES-A-REGLER :
- **réglés et revus en film** : la nappe blanche de la finale (fumées des unités au sol en ECEF), l'appontage cabré (run 10 de la
  mission propre), le niveau de la piste 05 de LFTH et les arbres qui flottaient, la scène proche jamais prête autour du porte-avions
  (BD TOPO en mer sautée) ;
- **réglés, vérifiés autrement** : l'ailier qui traversait le porte-avions (unitaire) ; l'EOTS gris (réglage du test, sonde).
- **améliorés** : les nappes de vapeur de la voltige (une par aile, dans son plan, déchirées).
- **corrigés dans le jeu, film à revoir** : couche lointaine des rues posée sur le sol réel (blocs sous Millau, dalles sous le Golden
  Gate, voitures au-dessus des collines).
- **ouverts** :
  - les copies des houppiers dans les panoramiques au long foyer (pas leur mouvement propre, diagnostic en cours) ;
  - la traînée du missile décalée de son corps (entre les deux chaînes vers l'image) ;
  - les haubans en pointillés, le cockpit de nuit, la boule de feu plate.

Leviers de diagnostic du directeur : `PROMO_SHUTTER`, `PROMO_TREE_MOTION=0`. À refilmer pour PV5 : cockpit (EOTS), mission, piste,
porte-avions, ponts.

## PV6 — l'outil réglable, n'importe quel e2e filmé, le tableau de bord (3 décembre 2026)

**Demande de Sam (3 déc.)** : « Avant de faire la bande-annonce, fiabilisons et améliorons l'outil e2e création vidéo promo : s'assurer
qu'on peut l'utiliser avec différents réglages de rendu (résolution 1080p ou 720p, HDR, ratio de pixels, sous-échantillonnage temps réel
auto/1×/2×/3×/4×/6×/8×, ombrage raster, échelle du raster en mouvement, cadence 24 i/s forcée ou vrai fps du jeu, reflets d'objectif
on 0,02 / off 0). De plus, le lancement des e2e promo doit être lançable depuis le dashboard e2e (avec toutes les options) » ; puis
« l'outil e2e promo vidéo doit permettre de prendre n'importe quel e2e et d'en faire une vidéo » ; « tu feras aussi une vidéo d'un e2e
de Jupiter ».

**Fait** (guide : [VIDEOS-PROMO.md](VIDEOS-PROMO.md)) :
- **Les réglages** : une seule spécification lue dans l'environnement et vérifiée (`tests/e2e/lib/promo-settings.ts`, `PROMO_RES`,
  `PROMO_HDR`, `PROMO_PIXEL_RATIO`, `PROMO_SUBSAMPLING`, `PROMO_SHADING`, `PROMO_SCALE`, `PROMO_FPS`, `PROMO_FLARE`), partagée par les
  15 films promo, le réalisateur et le tableau de bord. Le réalisateur (`recordPromo`) les pose avant la compilation du traceur, relit
  chaque seconde réglages, toile, échelle vivante et HDR, et note tout écart (`cuts.json › render.drift`, exigé vide par les films).
- **La cadence du jeu** (`PROMO_FPS=game`) : mesurée au premier plan posé (48 images enchaînées sur 2 s, bornée 5–60), puis le film est
  tourné pas à pas à cette cadence. Défaut trouvé et réglé : mesurée au départ du film, pendant le chargement des tuiles, elle donnait
  8 i/s.
- **HDR10** (`PROMO_HDR=1`) : `renderer.exportHDR` relit l'image affichée en flottant, `__bh.film.hdrFrame` y pose l'interface au blanc
  SDR (203 cd/m²), `src/hdr10.ts` convertit BT.2020 + PQ 10 bits, le réalisateur envoie les images à `libx265` (`film-hdr.mp4`,
  `hvc1`, métadonnées HDR10) et fait un aperçu SDR.
- **N'importe quel e2e filmé** (`E2E_RECORD=1`, `tests/e2e/lib/page-film.ts`) : chaque page qu'un `App` démarre filmée en temps réel
  (screencast DevTools), encodée à la fermeture (`remote-results/recordings/<fichier>/film.mp4`, `film.json`, 8 images). Les réglages
  donnés passent dans le lien de la page (lus à son démarrage, le chargement compris) puis sont reposés après le chargement de la scène.
- **Le tableau de bord** : vue « Promo films » (choix du film, chaque réglage, durée, machine, versions en file ; chaque film fait avec
  ses réglages demandés et tenus, ses vidéos, ses images). Défaut ancien trouvé et réglé : `scripts/e2e.ts --remote` ne transmettait
  aucune variable au mini (le « UPDATE » du tableau de bord y était sans effet) ; il transmet maintenant `PROMO_*`, `E2E_RECORD` et
  les variables autorisées.

**Preuves** :
- unitaires : `tests/promo-settings.test.ts`, `tests/hdr10.test.ts`, `tests/director-promo.test.ts` (23 réussis) ;
- `promo-engine` tous réglages sur kerr-mini (720p HDR10, ratio 1,5, sous-éch. 2×, ombrage ½, raster 0,75, cadence du jeu, reflets) :
  réussi, cadence mesurée 9 i/s (18 images en 2,01 s), 36 images en 4 s, aucun écart de réglage, `film-hdr.mp4` HEVC Main 10
  PQ/BT.2020 (pic 811 cd/m² sur 812 permis), son ;
- `smoke` filmé en temps réel sur kerr-mini (720p, ombrage ¼, reflets, 24 i/s) : 17/17 réussis, 1 404 images en 30,5 s (46 i/s reçues),
  vidéo de 734 images à 24 i/s ; ce film a montré les 5 premières secondes aux réglages du jeu (corrigé ensuite : réglages dans le lien).
- `giant-entry` (Jupiter, entrée Galileo) filmé en temps réel en 1080p sur kerr-mini, à la demande de Sam : réussi (23 vérifications),
  8 940 images reçues en 198 s (45,2 i/s, écart p95 40 ms), vidéo 1080p de 203 s. Deux défauts vus par Sam et dans le film, réglés
  ensuite : la page restait ouverte sur « Craft Lost » pendant l'encodage (≈ 3 min, sans message : « il ne s'arrête pas ») — la capture
  s'arrête, Chrome se ferme, puis l'encodage, annoncé et chronométré, en `veryfast` ; la première minute du film était l'écran titre
  pendant la compilation du traceur — le film commence maintenant à la première image du jeu (`E2E_RECORD_BOOT=1` garde le démarrage).
- `smoke` refilmé après ces correctifs : 17/17, réglages tenus dès la première seconde, 243 images de démarrage coupées, 1 181 images
  gardées, encodé en 3 s après la fermeture de Chrome.
- **lancé depuis la page « Promo films »** (instance de test, clics réels : film `engine`, kerr-mini, ombrage 1 sur 4, reflets) : job
  créé sur le mini, réussi en 94 s, 216 images (9 s), réglages tenus (`drift` vide), la vidéo et ses 8 images lues dans la page. Trois
  défauts trouvés ainsi et réglés : un `.DS_Store` (Finder) dans les résultats du mini faisait échouer toute la liste (la page tournait
  sans fin) — seuls les dossiers sont lus, une erreur est dite ; la durée tapée était perdue (réglages lus au dernier affichage, pas au
  clic) ; un run annulé était étiqueté « réglages non enregistrés (avant PV6) ».

**Limites** : le film temps réel est SDR, sans son ; `PROMO_FPS=game` n'est mesuré qu'une fois (au profil réel, `PROMO_PROFILE=1`, il l'est à chaque plan et en mouvement depuis RM12 de PLAN-REGLAGES-MACHINES, 16 déc. 2026) ; le gain de vitesse de `veryfast` sur
un long film n'est pas mesuré (3 s pour 24 s de 720p). Prochain : PV5, la bande-annonce (titres à demander à Sam).

## PV5 — les sept films et la bande-annonce (ouvert le 3 décembre 2026)

**Demande de Sam (3 déc.)** : « Le titre : KERR. Par : SamLePirate » ; sept films — « la Terre en entier (caméra depuis la vue totale de
la planète vers des points d'intérêt : New York City skyline, SF bridge, mont Fuji… ; mouvements de caméra, temps accéléré pour
certaines vues) », « vol casual partout dans le monde (magnifique) », « voler un vrai A320 (c'est trop réel !!), mais c'est trop cool
d'atterrir à KLAX (temps clair) », « vol F-35 combat à plusieurs — war mode au max, voltiges, explosions, vitesse (truc de fou !!) »,
« les planètes du système solaire : un film où on voyage dans le système solaire (vitesse relativiste activée) pour voir chaque planète
de près (Lune, Jupiter, Saturne, Mars en vue super qualité) », « le vol spatial en navette (Ranger) : décollage, orbite, aller sur la
Lune, atterrissage sur une piste », « le trou de ver et le système de Gargantua (des belles images avec le trou noir en fond, les
animations magnifiques du trou noir de près) » ; « toutes les vidéos doivent être hyper cinématiques, montrer des images riches et
magnifiques » ; « fais-les en 720p, qualité max partout » ; « pour les tests, ajoute l'attente des données ».

**Décisions de Sam (3 déc.)** : sept films et une bande-annonce (puis deux de plus, le soir : les canyons de Mars, le terminateur de la Lune) ; les cartons écrits par moi d'après ses mots, en fondu sur l'image ;
720p, ratio de pixels 2, chaque pixel, 24 i/s, SDR et HDR10 ; les sons du jeu seulement. Les e2e de test attendent les données
(`PROMO_WAIT=1`).

| Film | Fichier | État |
|---|---|---|
| Complément · Effets optiques de la Terre (Sam, 7 déc.) | `promo-earth-effects` : deux vues d’arc-en-ciel, rayons crépusculaires, coucher réfracté, mirages inférieur/supérieur du Soleil ; [recettes et contrôles](VIDEOS-PROMO.md#13-arc-en-ciel-coucher-réfracté-et-mirages-7-décembre-2026) | **Aperçu technique HDR10 passé** (`20261207-143734-effects-air-check`, kerr-mini, 3 s, 72 images, six plans, PROMO_WAIT=0) après correction de l’attente des tables. Film complet 76 s avec données attendues et qualité finale à valider ; arcs partiels sur l’aperçu. |
| 1 · La Terre entière | `promo-earth` (nouveau) | **run 2 réussi** (kerr-mini, 12 s de test, 720p, chaque pixel, échelle 1, données attendues : 288 images, 352 ms l'image en médiane, 862 s d'attente des données, aucun écart de réglage ; planche `docs/progress/promo/pv5-earth-run2.jpg`) ; run 1 (16 s) arrêté à 4,5 s : image vide au départ, attente de 60 s par image (corrigés) ; défaut du jeu relevé : la Terre à côtés plats vue de 5 000–10 000 km (PROBLEMES `TERRE-FACETTES`) ; rendu final à faire |
| 2 · Voler partout | `promo-world` (nouveau : Cervin, Grand Canyon, Fuji, Corcovado, Geirangerfjord, Na Pali) | **essai 1 vert** (3 déc., kerr-mini, PROMO_S=24 : 576 images, 33 noyaux, 0 image retenue, 0 donnée abandonnée, les six sites passés à 0–1,6 km ; [planche](progress/promo/pv5-world-1.jpg)) ; le passage remplacé par un travelling du côté opposé au site, Geiranger à 17:15 UTC ; **essai 2 vert** (ce Mac : 32 noyaux, 0 retenue, 0 donnée abandonnée ; chaque site dans le cadre derrière le jet, Geiranger au soleil ; [planche](progress/promo/pv5-world-2.jpg)) ; défauts `CIEL-POINTS-JOUR`, `FUJI-REFUGES-FLOTTANTS` |
| 3 · A320 à KLAX | `promo-airliner` `PROMO_FIELD=KLAX` (24R, ciel clair, heure dorée) | **essai 1 vert** (3 déc., kerr-mini : 60 s, 1 440 images, 33 noyaux, 0 retenue, 0 donnée abandonnée, toucher à 48 s ; [planche](progress/promo/pv5-klax-1.jpg)) ; la caméra sur l'herbe à 70 m de l'axe, coupée 12 s avant le toucher, la poursuite par-dessous allongée ; **essai 2 vert** (4 déc., ce Mac : 32 noyaux, 0 retenue, 0 donnée abandonnée, toucher à 47,9 s ; [planche](progress/promo/pv5-klax-2.jpg)) mais la caméra sur l'herbe — la tour du jeu sur un point fixe — filme le couchant et les arbres au toucher, l'A320 hors du cadre : elle devient un passage du réalisateur posé sur l'herbe là où le jet sera 12 s plus tard, l'objectif sur lui à chaque image ; **essai 3 vert** (4 déc., ce Mac : 33 noyaux, 0 retenue, 0 donnée abandonnée, toucher à 48,2 s, l'A320 dans le cadre les 12 s du plan ; [planche](progress/promo/pv5-klax-3.jpg), [avant/après](progress/promo/pv5-klax-3-herbe.jpg)) ; défauts `KLAX-ARBRES-HERBE`, `CIEL-POINTS-JOUR` |
| 4 · F-35 à plusieurs | `promo-war` (nouveau : le 2 contre 2 de war-dogfight filmé image par image depuis la rencontre) ; les clips PV4 (formation, voltige, vol bas, dogfight, combat, mission) pour le montage | **essai 1 vert** (3 déc., ce Mac, PROMO_S=20 : 480 images, 33 noyaux, 0 retenue, 0 donnée abandonnée, un abattu ; [planche](progress/promo/pv5-war-1.jpg)) ; l'abattu n'était pas filmé (le réalisateur écartait l'épave qui tombe) : corrigé dans `director.ts` ; **essai 2 vert** (deux abattus filmés : boule de feu, débris, fumée ; [planche](progress/promo/pv5-war-2.jpg)) ; le plan d'ensemble (des points dans un ciel vide) retiré ; défaut `FUMEE-EPAVE-PLATE` |
| 5 · Le système solaire | `promo-planets` (nouveau : voyages relativistes du jeu, Lune, Mars, Jupiter, Saturne de près) | runs 1–4 (kerr-mini, 20 s) : runs 1–2 les mondes vus de loin, immobiles — `film.eye` refusait sans appareil piloté (`ship` éteint), réglé dans le jeu (la caméra principale posée) ; Sam : « approche-toi de bien plus près », « pour Jupiter on peut même aller dans les nuages » → la Lune à 1,5 km sur son terminateur, Mars à 3 km, Jupiter dans sa mer de nuages (60 → 30 km au-dessus de 1 bar ; plus bas, dans le pont : brun uniforme), planche `docs/progress/promo/pv5-planets-jupiter-clouds.jpg` ; run 4 : le voyage vers Saturne ne part pas des nuages (PROBLEMES `VOYAGE-NUAGES-GEANTE`, contourné) ; **run 5 réussi** (783 images, 258 ms en médiane, les quatre voyages arrivés, β 0,93 → 0,996 ; planche `docs/progress/promo/pv5-mars2-planets5.jpg`) ; Sam : « trop vite, surtout proche des planètes et en vue de surface ; certains mouvements inutiles et trop brusques », « on peut descendre aussi bas, mais pas aussi vite » → les plans proches au rythme du film même en test (40 s, Saturne 20 s ; `PROMO_S` ne règle plus que la Terre et les voyages), la chute en 17 s puis ~23 s près du sol (hauteur −⅙/s au plus, sol ≤ 0,07–0,08 rad/s, chiffrés avec `pathAt`), le regard tenu sur un point, la tête plus tournée en voyage ; `pathAt` sans à-coup ni aller-retour (tangentes au temps, bornées) ; les voyages tenus jusqu'à l'arrivée (`D.program`, avant : le cockpit, la poursuite coupaient — 53 images) ; chaque image attend ses noyaux (Sam : « les shaders pleine qualité compilent bien ? » — non : le matériau du sol compilait en pleine descente, dessiné sans lui) ; Mars sur Valles Marineris (Sam : « ok, pour Valles Marineris »), le Soleil à 66° à l'ouest. **Run « full » réussi** (pleine résolution, 3 845 images, 55 noyaux, 0 échec, 2 images retenues 3 s, 0 donnée manquante ; planche `docs/progress/promo/pv5-planets-lent.jpg`) ; **« full2 » réussi** (3 893 images, 47 noyaux, 2 images retenues 8,2 s, 0 donnée manquante ; Mars 72,7° pour 66° ; planche `docs/progress/promo/pv5-planets-lent2.jpg`) : la fin de la Lune dans l'ombre d'un rempart (le Soleil remonté à ~18°), celle de Mars derrière le rebord (posée au-dessus) ; **« full3 » réussi** (3 893 images, 2 retenues 3,1 s, 0 donnée manquante ; planche `docs/progress/promo/pv5-planets-lent3.jpg`) : la Lune éclairée jusqu'au bout, Mars superbe de +10 à +27 s mais le rebord cache encore le fond à la fin (finie à 5 km, le regard sur le fond), les anneaux de Saturne sombres (l'œil mis du côté du Soleil) ; **« full4 » réussi** (3 893 images, 47 noyaux, 2 retenues 3,4 s, 0 donnée manquante ; planche `docs/progress/promo/pv5-planets-lent4.jpg`) : le canyon de Mars visible jusqu'au bout, les anneaux de Saturne éclairés tout le plan — prêt pour le rendu final |
| 8 · Les canyons de Mars | `promo-mars` (nouveau, Sam 3 déc. : « une vidéo des canyons sur Mars, cinématique ») : Valles Marineris en fin d'après-midi, Coprates lu dans MOLA, cinq plans | **run 1 réussi** (kerr-mini, 20 s, 720p, chaque pixel, tuiles de Mars attendues : 479 images, 337 ms en médiane ; planche `docs/progress/promo/pv5-mars-run1.jpg`) ; défauts du jeu au ras de Mars (PROBLEMES `MARS-RAS-DU-SOL`) ; **run 2 réussi** (vol vers l'ouest dans la brume face au Soleil, regard sur la paroi éclairée) — la bande orange sans brume revient au bout du canyon dans cette direction aussi : un défaut du rendu, à régler avant le rendu final ; **run « full » réussi** (pleine résolution, chaque image attend ses noyaux : 960 images, 340 ms en médiane, 18 noyaux, 1 image retenue 14,2 s pour le matériau du sol, 0 donnée manquante ; planche `docs/progress/promo/pv5-mars-full.jpg`) — la bande orange toujours là au ras du canyon ; **5 déc. : la bande réglée dans le moteur** (la sphère de secours du traceur posée dans l'air du canyon, `MARCH_END`), le plan d'ouverture pris côté Soleil (à contre-jour depuis l'est, Mars paraissait floue), essai réussi (1 008 images, 258 ms ; planche `docs/progress/promo/pv5-mars-bande-corrigee.jpg`) ; **final HDR10 fait** (720p, ratio 2 : 1 008 images, 1 265 ms en médiane, 23 min ; `remote-results/mars-final/` ; planche `docs/progress/promo/pv5-mars-final.jpg`) |
| 9 · Le terminateur de la Lune | `promo-moon` (nouveau, Sam 3 déc. : « les images les plus belles possible du terminateur, avec le temps qui passe en accéléré », « les données de la Lune chargées au max ») : lever du Soleil, Copernic, les Apennins, ×3 000–6 000 | **run 1 réussi** (kerr-mini, 20 s : 479 images, 275 ms en médiane ; cinq plans au Soleil demandé à 0,55° près ; l'ombre de Copernic recule jusqu'au rempart en 4,3 s de film ; planche `docs/progress/promo/pv5-moon-run1.jpg`) ; les Apennins sombres, repris vus de l'est ; **run « full » réussi** (pleine résolution : 960 images, 18 noyaux, 0 retenue, 0 donnée manquante ; planche `docs/progress/promo/pv5-moon-full.jpg`) — vus de l'est, le Soleil dans le dos, éclairés à plat ; **« full2 » réussi** (pris en enfilade depuis leur bout sud-ouest, le Soleil à droite : 960 images, 274 ms, 0 retenue, 0 donnée manquante ; planche `docs/progress/promo/pv5-moon-full2.jpg`) — leurs ombres vers l'ouest se voient, mais vus de 26 → 19 km le Soleil à 3° ils restent sombres et modestes (piste : ~8 km, le Soleil à 6°) ; **5 déc. : les Apennins pris au couchant** (le Soleil à 9° à l'ouest, l'escarpement éclairé de côté, les ombres qui s'allongent) ; **final HDR10 fait** (720p, ratio 2 : 1 056 images, 1 181 ms en médiane, 0 donnée attendue, 51,6 s de compilation à la première image ; `remote-results/moon-final/` ; planche `docs/progress/promo/pv5-moon-final.jpg`) |
| 6 · Le Ranger | `promo-ranger` (piste de Kourou–Cayenne, orbite, Lune, Edwards) | essais 1–5 arrêtés (3 déc.) : 1 rebondit sur le pas de tir du Cap → décollage de piste ; 2 la poursuite d'un Ranger à la verticale regardait le sol ; 4 les trépieds à 1–5 km n'en montraient qu'un point ; 5 la touche G (le train) lance aussi le « voyage » de la caméra spectateur, l'œil s'envole à 10,3 s. Sam : plus de plans (2–3,5 s), aucun plan cockpit, le Ranger toujours grand dans l'image, jamais sous le sol. Le réalisateur : repère « à plat » gardé sur la verticale (orbites, travellings, passages), plancher à 3 m ; le train rentré par l'autopilote. Essai 6 : le train rentré seulement à 609 m — l'autopilote de décollage suivait la règle de l'atterrissage (sorti sous 600 m) et refusait G — ; corrigé dans le jeu : rentré dès 15 m au-dessus du sol (`controller/piloting.ts`, `tests/takeoff-flight.test.ts`, 15,8 m ; sans le correctif, 607,6 m). Essai 7 (4 déc., kerr-mini, 114,7 s, 81 noyaux) : décollage juste — le Ranger dans chaque plan, train rentré à 9,9 s, 18 m ([planche](progress/promo/pv5-ranger-7.jpg)) — mais rouge : posé à 108,6 s (0,33 m/s) jugé « pas posé » (`ourLanded` attend l'arrêt ; le test lit maintenant `status()`) ; le voyage vu de sa poursuite secoue le Ranger (`VOYAGE-VAISSEAU-CHASE` : joué hors champ) ; en orbite le Ranger vu de 300 m au lieu de 48 m (l'œil du réalisateur menait d'une image de trop le vaisseau piloté, 320 m à 7,7 km/s) ; à la Lune les yeux calculés (repère WGS84) montraient le cockpit → les vues du jeu ; à Edwards le passage posé 4 s devant le voyait passer à 87 s puis s'éloigner 20 s → neuf plans puis la caméra au sol 12 s devant ([Lune et Edwards](progress/promo/pv5-ranger-7-lune-edwards.jpg)). Essai 8 : le voyage hors champ arrive (8,9 s, β 0,063) ; l'œil du réalisateur sans avance d'une image perd le Ranger dès 30 km (hypothèse fausse, avance remise) ; l'orbite de 400 km passe aux vues du jeu (« autour », poursuite, bout d'aile), la cause du Ranger vu de loin par l'œil calculé en orbite non trouvée. L'orbite et la Lune passent aux vues fixées du vaisseau (`quarter`, `chase`, `wing`, `rear` — « around » posé à ~300 m au lieu de 40). **Essai 9 vert** (4 déc., kerr-mini : 103,4 s, 48 noyaux, 1 image retenue, 0 donnée abandonnée ; décollé à 1,6 m de l'axe, train à 9,9 s, posé à Edwards à 0,34 m/s ; le Ranger dans chaque image, [planche](progress/promo/pv5-ranger-9.jpg)). **Sam (4 déc.) : une vraie rentrée depuis l'orbite** — l'ENTRY du hub jusqu'à la piste, réalisateur, ×1, sans warp, de jour au Bourget : Edwards remplacé par la rentrée vers la 07 du Bourget. Essai 10 : la combustion filmée pendant l'attente (unité de `tBurn`) ; essai 11 écrasé loin de la piste — cause trouvée hors navigateur : la boucle synchrone affamait le guidage (réponses du planificateur jamais lues, E2E-VOLS §7) ; reste un écart latéral du guidage du jeu (`RENTREE-ECART-LATERAL`, contourné de +4°). **Essai 12 vert** (4 déc., kerr-mini, 45 min : 147,4 s de film ; plasma, plané, Le Bourget ; posé à 0,70 m/s à 0,07 m de l'axe) ; des arbres noirs devant la caméra au sol (`BOURGET-ARBRES-CAMERA`, Sam : « ça suffira ») |
| 7 · Trou de ver et Gargantua | `promo-gargantua` (dix scènes du jeu, disque animé, caméra en mouvement) | **4 runs de test réussis** (kerr-mini, 25 s, 720p, chaque pixel ; run 4 : les dix scènes belles, planche `docs/progress/promo/pv5-gargantua-run4.jpg`) ; trois scènes sombres même dans le jeu remplacées ; la coque du Ranger héritée, la trajectoire bleue, l'exposition, la fin du trou de ver réglées ; Miller et Mann floues (vues par Sam) : le mélange temporel — coupé par scène ; ratio 2 sans mélange en essai ; **final HDR10 fait** (4 déc., kerr-mini : 75 s, 1 800 images, 1,56 s l'image en médiane, 34 noyaux, aucun écart de réglage, 803 cd/m² au plus ; [planche](progress/promo/pv5-gargantua-hdr.jpg)) — filmé muet |
| 10 · La vue aéroport | `promo-airport` (nouveau, Sam 4 déc. : « laisse les avions charger 2-3 minutes, garde les UI et le son et la radio (FR) ») : le mode Aéroport en Cinéma, son réalisateur seul, l'interface gardée (en HDR10 incrustée à chaque image), la radio en français dite après la capture et mêlée à son image (VIDEOS-PROMO §10) | outil prêt ; essai RJTT (ce Mac, 6 s, HDR10) : l'interface incrustée, la file remplie après ~2 min 15, aucune ligne radio en 6 s ; essai OMDB : aucune arrivée en 60 s. **Tournage remis à plus tard (Sam, 4 déc.)** — de jour à Roissy |
| Bande-annonce | montage des neuf films, cartons « KERR » / « par SamLePirate » ; Sam (4 déc.) : « super stylé », « la super quality marketing video pour un AAA Game », « garde l'iconographie de l'intro du jeu et du title screen » | **provisoire faite** (4 déc., 119,8 s, 36 plans, bandes 2,2:1, vignette, son du jeu à −15,6 LUFS ; cartons filmés depuis l'intro du jeu par `scripts/promo-intro.ts` : « SAMLEPIRATE présente », un carton par acte — La Terre entière, Tout ce qui vole, Jusqu'à l'orbite, Et retour, Le système solaire, Jusqu'à Gargantua —, le titre KERR et son emblème ; [planche](progress/promo/pv5-trailer-draft.jpg), [cartons](progress/promo/pv5-trailer-cards.jpg)) ; finals Terre, monde, KLAX, le reste en essais ; à remonter sur les rendus HDR10 |

**L'outil (réalisateur, `tests/e2e/lib/director.ts`)** :
- plan **`path`** : la caméra libre seule, sans appareil, sur des clés (Catmull-Rom, hauteur sur une échelle logarithmique — de
  22 000 km à 120 m sans coupe —, un point regardé), autour de la Terre (hauteurs sur la mer + N du géoïde, WGS84) ou d'un autre astre
  (`body` : hauteurs sur sa figure, `__bh.sys.figure` nouveau) ; `__bh.film.eye` prend l'astre (`body`) ;
- plan **`free`** : la caméra du jeu, le réalisateur les mains libres — un voyage (`__bh.goTo`, `__bh.tour`) joué image par image ;
  `every` : un pas de caméra à chaque image (`orbitBy` autour du trou noir, le ℓ du trou de ver) ;
- **`Director.scene(js)`** : un préréglage appliqué en plein film (il remet tous les réglages à leur défaut) puis les réglages du film
  reposés — aucun écart — ; **`Director.compiled()`** : les noyaux du traceur compilés avant l'image suivante (images dessinées, aucune
  capturée, horloge du film tenue), dit toutes les 10 s, **plafond 90 s** — la plus longue mesurée, Jupiter proche à froid à
  l'arrivée d'un voyage, 73,7 s sur kerr-mini (GRAPHICS-PIPELINE, 13 nov.) — au-delà le film échoue en nommant ce qui compile (règle de
  Sam : pas d'attente silencieuse de plusieurs minutes ; remarque de la session de revue) ; aussi appelé pendant les voyages vers les
  planètes, quand le noyau du monde approché compile encore.

**Défauts trouvés et réglés** :
- le film « Terre » filmait des étoiles : la scène `game:artemis` est en 2067 ; ramenée en 2026, la Terre s'est déplacée et l'Artemis
  caché est resté à 16,8 UA — la scène proche suit l'appareil. Il est replacé en orbite basse après chaque changement de date (sonde
  `film.eye` sur kerr-mini, job 20261203-161711) ;
- arrêt du film en erreur quand le film n'a aucun son (appareil caché : crête −∞ dB, `null` en JSON) : « silent » ;
- `flightReady` attendait une « scène proche » au-dessus de 12 km (`altitude`, hors de la Terre, au-delà de 84°, éteinte) : 120 s à la
  première image d'un œil dans l'espace ; ces états ne sont plus des données manquantes (BH-API) ;
- l'attente des données par image (`PROMO_WAIT=1`) comparait ses raisons mot pour mot — chiffres compris (« scène en construction
  depuis 63,5 s », « tuiles 17 ») — : chaque image était « nouvelle », 60 s presque à chaque image au-dessus de New York. Comparées sans
  leurs chiffres, une à une (`whyKeys`, `newWhy`, test unitaire) : le plafond entier seulement pour une raison d'un genre nouveau.
- vu par Sam pendant le run 1 : « pendant le mouvement, c'est blocky, mais juste après c'est net » — les réglages de test (raster à 0,5,
  sous-échantillonnage `auto` qui baisse la résolution dès que la caméra bouge — à chaque image d'un film) ; le run 2 en `PROMO_SUBSAMPLING=1
  PROMO_SCALE=1`, les rendus finaux chaque pixel, échelle 1, ratio 2.
- **Ce qui rend l'image belle** (Sam, 3 déc. : « documente bien ce qui fait que l'image est belle, pour la suite et en général ») :
  [VIDEOS-PROMO](VIDEOS-PROMO.md) §8 — la netteté (chaque pixel, le mélange temporel, l'obturateur, le convergé écarté), la lumière
  (ce que les préréglages portent d'une scène à l'autre, le posemètre, l'ordre des scènes), ce qui sort de l'image (la trajectoire
  prédite), le coût mesuré.
- Gargantua, vu par Sam : la trajectoire bleue du vaisseau (`pathInView`, `hudPath`) coupée dans tous les films ; « on n'attend pas que
  chaque image soit convergée » — le rendu convergé branché (`__bh.film.still`, `PROMO_SPP`) et mesuré : **31 s l'image** à 720p,
  16 échantillons, kerr-mini, soit ~15 h pour 75 s ; Sam : « c'est déjà assez beau en temps réel au max de sous-échantillonnage (×1) » —
  les films restent en temps réel, le convergé pour une image fixe ; « certaines images sont un peu floues […] du flou de la caméra » —
  l'obturateur des films passé de 180° à **90°** ; « le vaisseau sur la mer et sur la glace très flous, sauf le vaisseau » — le
  mélange temporel (PROBLEMES `GARGANTUA-TRAINEE`), coupé par scène (`D.scene(…, { taa: false, shutter: 0 })`). Le premier
  `film.still` attendait un compteur d'images que le rendu offline n'avance pas : 180 s par image (vu par Sam : « le e2e est bloqué »),
  corrigé.
- La CI de main rouge sur un test du réalisateur (le premier plan daté à 0,04 s) : l'heure d'un plan comptée depuis la création du
  réalisateur, pas depuis la première image du film ; réglé (ec8e3969), le test attend 80 ms entre les deux.

**Rendus finaux (4 déc. 2026)** — 720p, ratio 2 (toile 2560×1440), chaque pixel, raster 100 %, données attendues, 24 i/s :
- SDR faits : « voler partout » (vert, 48 s, 386 ms/image en médiane), Terre (vert, 40 s), KLAX (60 s, rouge sur 7 images dont les
  tuiles lointaines arrivaient encore, sans différence visible), système solaire (vert, 44 min, 50 noyaux, 0 donnée abandonnée) ;
  Gargantua échoué sur ce Mac (un noyau du ciel au-delà de 90 s).
- **Sam : « les prochains rendus que tu fais, fais-les tous en HDR »** — la suite en HDR10 (`PROMO_HDR=1`) : Gargantua puis le Ranger
  sur kerr-mini, guerre, KLAX, Terre, planètes, monde sur ce Mac ; une charge IGN à la fois (la guerre à Toulon pendant Gargantua).
- **HDR10 faits (4 déc., tous sur kerr-mini, Sam : « sur le mini, pas sur ce Mac »)** — sept finals, HEVC Main 10 PQ BT.2020,
  le plus brillant 803–811 cd/m² sur 812, avec leur aperçu SDR, dans `remote-results/final/promo-*-hdr/` (non commités) :
  Gargantua (75 s, vert), Ranger (147 s, vert), guerre (40 s, vert), KLAX (60 s ; rouge sur la seule garde des données : deux
  images au plan « depuis l'herbe » ont renoncé à 101 tuiles de relief, images 865–867 complètes à l'œil), Terre (40 s, vert),
  système solaire (183 s, vert ; 12 images sans 8 tuiles de Mars, 2 images retenues 11,9 s pour leurs noyaux), « voler partout »
  (48 s, vert ; 4 images sans 68 tuiles). Les images PNG effacées ici et sur le mini après lecture.
- **L'ombre du Ranger sur la piste de Kourou** (Sam : « le Ranger n'a pas d'ombre sur la piste… ça vient de la caméra ? ») : oui,
  de sa place, pas du rendu. L'e2e `ranger-shadow-camera` (kerr-mini, deux passages) voit l'ombre dans toutes les montures du jeu ;
  à 21:10Z le Soleil est à 7,6° au 292°, l'ombre (22,6 m) part au 112°, et les plans de piste du film regardent le Ranger depuis sa
  gauche, au 113° : le Soleil dans le dos, l'ombre droit derrière la coque. Vue de la droite, elle apparaît (longue, détachée de la
  coque posée sur son train). Remède proposé à Sam, non appliqué : les plans de piste à droite (l'ombre vers l'objectif, le flanc du
  Ranger à contre-jour). Planche `docs/progress/promo/ranger-ombre-cote.jpg`.
- Mars et Lune attendent leurs défauts ouverts (bande orange au ras de Mars, Apennins sombres).

**La bande-annonce provisoire (4 déc. 2026)** — Sam : « fais la bande-annonce provisoire super stylé », « la super quality marketing
video pour un AAA Game », « garde l'iconographie de l'intro du jeu et du title screen ». Montée par `scripts/promo-cut.ts` (des
transitions par plan — fondu, au noir, au blanc, coupe sèche —, bandes 2,2:1, vignette, fondus d'ouverture et de fin, son du jeu
normalisé à −16 LUFS, le son d'un autre film sous un plan muet) ; ses cartons filmés depuis l'intro elle-même par
`scripts/promo-intro.ts` (le balisage `#loading` d'index.html, `src/intro/intro.css`, Rajdhani et l'emblème, ses animations CSS
arrêtées et posées image par image, clip ProRes 4444 avec alpha). Cinq actes en 119,8 s : la Terre, ce qui vole (F-35, A320, combat),
l'orbite et la vraie rentrée du Ranger (essai 12), le système solaire, Gargantua ; « SAMLEPIRATE présente » au début, le titre KERR
avec son emblème et sa ligne à la fin. Le fichier : `remote-results/trailer/kerr-bande-annonce-provisoire.mp4` (non commité, 76 Mo).
Provisoire : six films sur neuf en essais au ratio 1 ; à remonter sur les rendus HDR10.

**La bande-annonce en HDR10 (4 déc. 2026, Sam : « remonte maintenant en HDR »)** — les 36 plans de la provisoire remontés sur les
sept finals HDR10, chacun gardant sa durée (les cartons à la même heure), son point d'entrée replacé sur le même plan du final :
Terre, « voler partout », KLAX et Ranger aux mêmes secondes (le Ranger final à 0,04 s près ; sa fin 1,2 s plus tard, après les
arbres du Bourget), la guerre sur les deux abattus du final (4,4 s, après le triangle brun ouvert), la Lune et Mars pris dans le final
« système solaire », Gargantua sur ses scènes de 7 s ; les cartons refilmés par `promo-intro.ts`. `promo-cut.ts` gagne `hdr` (§9 de
[VIDEOS-PROMO](VIDEOS-PROMO.md) : PQ BT.2020 10 bits tenu, le SDR amené à 203 cd/m² par LUT 3D, HEVC Main 10 et métadonnées HDR10).
Fichiers (non commités) : `remote-results/trailer/kerr-bande-annonce-hdr10.mp4` (119,8 s, 21 Mo, pic de mastering et MaxCLL 812)
et son aperçu SDR `kerr-bande-annonce-sdr-apercu.mp4` (le même montage sur les aperçus SDR) ; planche
`docs/progress/promo/pv5-bande-annonce-hdr10.jpg`. Mesuré dans le fichier : le blanc des cartons à 203–229 cd/m² ; le plasma de la
rentrée du Ranger monte à ~1 000 cd/m² une fois décodé, **déjà dans le final** du Ranger (74–81 s) alors que son MaxCLL dit 812 —
cause non établie (le réalisateur mesure le pic avant l'encodage), à regarder.

**Les amarrages filmés (4–5 déc. 2026, Sam : « docking iss et docking endurance … des vues simples, à vitesse réelle … des longs
mouvements de caméra hyper cinématiques »)** — deux films de plus, `promo-dock-iss` et `promo-dock-endurance` (guide : §11 de
[VIDEOS-PROMO](VIDEOS-PROMO.md)) : les automatismes du jeu à ×1, quatre actes coupés dans le temps, les vues du jeu seules en longs
mouvements (`group`, `subject`, `own around` à plages `[départ, arrivée]`). Ils ont trouvé deux défauts du jeu, corrigés : **l'ISS et le
JWST absents de toute image rendue sous le canevas** (dessinés après le suréchantillonnage temporel, 5f8149ad — Sam : « on voit que
le ranger et pas l'iss ») et **les tuyères RCS jamais allumées pendant l'amarrage** (le pilote demande 0,1–2 % de poussée, sous le
seuil de 3 % — des bouffées maintenant ; Sam : « pas une seule fois on voit les booster du ranger s'allumer »). Essais sur kerr-mini
(720p24, ×0,5) : ISS t6 réussi (101,5 s, 231 ms par image, amarré à 0,08 m/s), Endurance t4 réussi (104,5 s, 232 ms) ; planche
`docs/progress/promo/pv5-amarrage-iss.jpg`. Restent : l'Endurance refilmée avec les correctifs, puis les deux finals HDR10.

## Le film de la navette (demandé par Sam le 27 décembre 2026 — à faire quand la navette est finie)

**Demande.** « Quand la navette sera finie, tu feras sur le mini un film promo parfait, documentaire, sur la navette spatiale, les
lancements, les missions. » Le film commence après la fusion de la navette dans `main`
([PLAN-NAVETTE-HELICOPTERES](PLAN-NAVETTE-HELICOPTERES.md), NH-S8 et NH-S9), pendant que le plan continue sur le M1 Max.

**Cadre.** Rendu sur kerr-mini, avec les règles en place : essais en 720p24 à l'échelle 0,5, rendu livré en 1080p24 à l'échelle 1, en
HDR (`PROMO_HDR=1`), images effacées une fois lues, le MP4 et `cuts.json` gardés.

**À couvrir** (découpage à écrire avant le premier rendu) :
1. le pas de tir 39A, de nuit puis au lever du jour ; le compte à rebours ;
2. le décollage : allumage, eau, fumée, tour dépassée, anneau de vapeur, séparation des boosters, réservoir largué ;
3. l'orbite : les portes de soute, la Terre, le bras et Hubble ;
4. l'ISS : le rendez-vous et l'amarrage ;
5. le poste de pilotage, vu de l'intérieur, écrans vivants ;
6. la rentrée : le plasma, le plané, l'approche, le parachute, la piste.

**Fini quand** : chaque plan est relu image par image (données chargées, aucun artefact), les faits et les chiffres dits à l'écran ont
leur source NASA, et le film est montré à Sam.

### Découpage proposé (27 déc. 2026) — « ATLANTIS »

**L'angle** : un seul orbiteur, celui que le jeu dessine. Atlantis a réparé Hubble une dernière fois (STS-125, mai 2009) et a volé la toute dernière
mission des navettes (STS-135, juillet 2011), du pas 39A à l'ISS, avec un retour de nuit à Kennedy. Le film suit STS-135 dans l'ordre et s'arrête à mi-chemin sur Hubble.
Environ 3 min, 26 plans, légendes en français (le lieu ou l'instant, puis ce qu'on regarde), le son du jeu, la radio de Houston, une musique sobre. Outils :
`scripts/media/promo-shuttle.e2e.test.ts` (écrit depuis : `PROMO_SHUTTLE=<chapitres>`, un dossier par chapitre), `this-is-earth-montage.ts --film atlantis`.

| # | Plan | Durée | Caméra | Légende |
|---|---|---|---|---|
| 1 | Le pas 39A la nuit, les projecteurs | 8 s | grue lente du château d'eau vers la navette | KENNEDY, PAS 39A — juillet 2011 |
| 2 | Le titre, sur le jour qui se lève derrière la pile | 7 s | trépied, longue focale | ATLANTIS |
| 3 | Le bras de l'équipage se retire | 5 s | sur la tour | Quatre astronautes à bord |
| 4 | Le poste, écrans vivants, mains sur les commandes | 7 s | du siège, tête qui glisse vers la fenêtre | T−2 min |
| 5 | L'eau, les étincelles, les trois moteurs, le balancement | 7 s | sous les tuyères, puis de face | T−6 s |
| 6 | Le décollage | 9 s | au ras du pas, la tour dépassée | 2 000 tonnes, 8 juillet 2011 |
| 7 | Le même, de la plage | 7 s | trépied, le son en retard | — |
| 8 | Le roulis, Mach 1, l'anneau de vapeur | 6 s | poursuite | MACH 1 |
| 9 | Les boosters s'écartent | 7 s | caméra du réservoir, puis large | DEUX MINUTES — 45 km |
| 10 | L'horizon courbe, la flamme transparente | 6 s | travelling | — |
| 11 | L'extinction, le réservoir largué | 7 s | sous l'aile | HUIT MINUTES ET DEMIE — en orbite |
| 12 | Les portes de soute s'ouvrent sur la Terre | 9 s | orbite lente | 340 KM |
| 13 | *Fondu au noir.* Hubble dans le soleil | 6 s | longue focale | DEUX ANS PLUS TÔT |
| 14 | Le bras attrape Hubble | 9 s | caméra de la main, puis de la soute | STS-125 — la dernière visite à Hubble |
| 15 | Hubble en soute, vu du poste arrière | 6 s | derrière les vitres | Cinq sorties dans l'espace |
| 16 | Hubble lâché, il s'éloigne | 7 s | large, la nuit qui tombe | HUBBLE — il observe toujours |
| 17 | *Fondu.* L'ISS, un point puis une ville | 8 s | trajectoire d'approche | STS-135 |
| 18 | Le tour sur le dos, les tuiles face à la station | 9 s | de la station | LE RETOURNEMENT — à 180 m |
| 19 | Le contact | 6 s | l'axe du port | 3 cm par seconde |
| 20 | Amarrée, le lever du jour sur les panneaux | 8 s | large | — |
| 21 | Le plasma aux vitres, la nuit | 8 s | du siège | LA RENTRÉE — Mach 25 |
| 22 | La traînée au-dessus du Golfe | 6 s | de dehors | — |
| 23 | Le virage sur le cône, les lumières de la Floride | 6 s | poursuite | Un planeur, une seule approche |
| 24 | L'arrondi dans les projecteurs, le toucher | 9 s | bord de piste | KENNEDY — 21 juillet 2011, 5 h 57 |
| 25 | Le parachute, l'arrêt | 8 s | travelling arrière | — |
| 26 | Le poste s'éteint, lampe après lampe | 8 s | du siège | 135 VOLS — 355 PERSONNES — 14 VIES PERDUES |

Puis le générique et « Do you KERR ? ».

**Sources des chiffres** : [bilan du programme](https://www.nasa.gov/news-release/nasas-proud-space-shuttle-program-ends-with-atlantis-landing/) (135 vols, 355 personnes),
[Atlantis en chiffres](https://www.nasa.gov/topics/shuttle_station/features/135numbers.html), [déroulé d'un lancement](https://spaceflight.nasa.gov/shuttle/reference/basics/launch.html)
(séparation vers 45 km, extinction à 8 min 30), [STS-125](https://www.nasa.gov/history/15-years-ago-sts-125-the-final-hubble-servicing-mission/). À vérifier avant le montage :
l'heure locale du toucher, l'altitude de l'orbite, la distance du retournement, Mach 25, « il observe toujours », les 14 vies perdues (Challenger, Columbia).

### Fait (27 déc. 2026) — le film monté

Six chapitres et 31 plans au lieu de 26 : le lancement à l'aube et la montée de jour, Hubble, l'ISS, la rentrée, la piste. Le mode d'emploi, `PROMO_SHOTS` et
les pièges sont dans [VIDEOS-PROMO](VIDEOS-PROMO.md) §14, les temps de rendu dans [films-rendus](progress/reglages-machines/films-rendus.md).
Écarts avec le découpage : les portes de soute qui s'ouvrent, Hubble lâché et la traînée au-dessus du Golfe ne sont pas filmés.
Les MP4 ne sont pas dans le dépôt : à Sam de dire s'ils vont sur le site.

**Ce que chaque légende affirme, et sa source** (relu le 27 déc.) :

| À l'écran | Source NASA |
|---|---|
| 135 vols, 355 personnes ; 21 juillet 2011, avant l'aube (toucher à 5 h 57, heure de Floride) | [STS-135 en chiffres](https://www.nasa.gov/topics/shuttle_station/features/135numbers_prt.htm), [STS-135](https://www.nasa.gov/mission/sts-135/) |
| Cinq calculateurs, plus de deux mille commandes et affichages (2 020) | [avionique de l'orbiteur](https://spaceflight.nasa.gov/shuttle/reference/shutref/orbiter/avionics/) |
| Deux mille tonnes au décollage (4,5 millions de livres) ; près de 28 000 km/h ; huit minutes et demie | [The Space Shuttle](https://www.nasa.gov/reference/the-space-shuttle/), [Wings in Orbit, ch. 3](https://www.nasa.gov/wp-content/uploads/2023/04/wings-ch3a-pgs53-73.pdf) |
| 45 km à la séparation, mille tonnes de poudre (2 × 1,1 million de livres) | [les boosters](https://www.nasa.gov/space-shuttle-recordation/srb/) |
| Le réservoir, seule grande pièce qui ne revient jamais | [le réservoir externe](https://www.nasa.gov/space-shuttle-recordation/external-tank/) |
| Le bras : quinze mètres (50 pieds 3 pouces), six articulations | [le bras de la navette](https://spaceflight.nasa.gov/shuttle/reference/shutref/orbiter/cw/pdrs.html) |
| Hubble : onze tonnes (24 000 livres au lancement ; 12,2 t après cette visite) | [Hubble by the Numbers](https://science.nasa.gov/mission/hubble/overview/hubble-by-the-numbers/) |
| STS-125, mai 2009, cinquième et dernière visite, cinq sorties | [Servicing Mission 4](https://science.nasa.gov/mission/hubble/observatory/missions-to-hubble/servicing-mission-4/) |
| Le retournement, photographié par la station | [Endeavour's Rendezvous Pitch Maneuver](https://www.nasa.gov/image-article/endeavours-rendezvous-pitch-maneuver/) |
| Trois centimètres par seconde au contact (0,1 pied/s visé ; 0,107 mesuré sur STS-71) | [STS-71](https://www.nasa.gov/mission/sts-71/), [dossier STS-120](https://www.nasa.gov/wp-content/uploads/2023/05/192719main-sts120-presskit.pdf) |
| Jusqu'à 1 650 °C sur le nez et les bords d'attaque (3 000 °F ; la NASA arrondit aussi à 1 600 °C) | [Wings in Orbit, ch. 3](https://www.nasa.gov/wp-content/uploads/2023/04/wings-ch3a-pgs53-73.pdf) |

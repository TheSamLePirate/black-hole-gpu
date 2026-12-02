# PLAN-VIDEOS-PROMO — des vidéos promotionnelles PRO avec le réalisateur des e2e

> **État (2 déc. 2026)** : **mode normal**. **PV0 fait** (e2e `promo-engine` réussi sur kerr-mini). **PV1 commencé** : plans orbite
> animée et trépied, programme de plans, vérifiés en unitaire seulement. L'état de chaque lot est tenu ci-dessous et dans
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
| PV6 | **Le guide** : `docs/VIDEOS-PROMO.md` (écrire un clip, le rendre, ses options), sa ligne dans la carte des docs | relu |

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


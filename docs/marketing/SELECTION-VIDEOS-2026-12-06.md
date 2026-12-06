# KERR — sélection vidéo validée et intégrée

**État : validé par Sam et intégré le 6 décembre 2026.** Sam demande les versions HDR lorsqu'elles existent,
la suppression du son et un HERO à lecture automatique avec effets. Les six sources HDR sont disponibles.
Les masters dans `remote-results/` restent intacts ; seules les copies documentaires sont transformées.

## Films livrés

Métadonnées vérifiées avec `ffprobe`, le 6 décembre 2026 ; détails et empreintes des flux dans
[`video-manifest.json`](video-manifest.json). Les sources retenues sont les versions des 4–5 décembre.
Les vidéos font 1280 × 720, 24 images/s **du fichier vidéo** ; cette cadence ne mesure pas celle du jeu.
Les films promo sont rendus image par image. Les six HDR sont copiés sans réencodage : HEVC Main 10,
`hvc1`, BT.2020/PQ, métadonnées HDR10 conservées, aucune piste audio, `faststart`.

| Film | Source HDR depuis la racine | Durée | Copie HDR muette | Secours SDR muet |
|---|---|---:|---:|---:|
| Bande-annonce KERR | `remote-results/trailer/kerr-bande-annonce-hdr10-ciel.mp4` | 2 min 28,4 s | 26,54 Mio | 26,98 Mio |
| Terre / vol | `remote-results/final2/promo-earth/film-hdr.mp4` | 40 s | 19,51 Mio | 15,74 Mio |
| Aéroport / KLAX | `remote-results/final2/promo-airliner-klax/film-hdr.mp4` | 60 s | 11,36 Mio | 9,98 Mio |
| Lune | `remote-results/moon-final/film-hdr.mp4` | 44 s | 33,05 Mio | 18,42 Mio |
| Mars | `remote-results/mars-final/film-hdr.mp4` | 42 s | 2,44 Mio | 3,88 Mio |
| Gargantua | `remote-results/final2/promo-gargantua/film-hdr.mp4` | 75 s | 12,04 Mio | 9,54 Mio |

La Lune et Mars illustrent les destinations, pas l'interface SIG. KLAX n'est pas présenté comme une démonstration exhaustive
de ses caméras. Aucun film récent identifié ici ne démontre spécifiquement le SIG ou le nouvel observatoire ; leurs sections
gardent les captures du jeu. Vérification visuelle par planches et affiches, lecture et déplacement dans les six films en navigateur ;
pas de visionnage critique intégral de chaque film revendiqué.

## HERO et lecture

- **HERO des deux pages : l'Endurance devant Gargantua**, extrait demandé 10–17 s. La copie de flux conserve les images de bord
  nécessaires au décodage : durée livrée **7,083 s**, **1,92 Mio HDR / 1,37 Mio SDR**. Affiche de secours extraite du même plan.
- Autoplay muet et inline, boucle avec fondu vers l'affiche, vignette/dégradés de contraste ; un seul décodeur vidéo pour le HERO.
- Pause/Lecture accessible (cible ≥ 44 px), pause hors écran et onglet masqué ; pas de téléchargement automatique du HERO
  avec `prefers-reduced-motion` ou `saveData`. Le visiteur peut alors choisir de l'animer.
- HDR en priorité si le décodeur le déclare compatible ; repli SDR après erreur. L'écran peut effectuer sa propre conversion HDR → SDR.
- Films complets sur demande avec commandes natives, `preload="none"`, pause hors écran et un seul film de galerie en lecture.
- Secours SDR depuis les sources SDR : H.264, CRF 22, preset medium, deux threads, sans audio, `faststart` ; pas de fausse conversion SDR en HDR.
- Fichiers sous `docs/video/kerr-*.mp4`, affiches sous `docs/img/marketing/kerr-*-poster.jpg`, pour les chemins déjà copiés par le build Pages.
- Bande-annonce sur les deux pages ; les six films sur Découvrir ; ancien film d'archive retiré de cette page, source conservée.

## Tenue et preuves

`experience.css` et `experience.js` sont les sources communes. `bun docs/marketing/sync-pages.ts` intègre leurs copies
dans les deux HTML via le patch atomique du dépôt : les pages restent autonomes, sans dépendre d'une modification du serveur
ou de la chaîne de publication. Le serveur de développement du jeu filtre toujours `/docs/*` et n'autorise pas les MP4 ;
il n'a pas été modifié dans ce travail documentaire. Vérification sur un serveur statique temporaire limité aux docs, avec Range.

- 14 fichiers vidéo contrôlés : aucune piste audio, `moov` avant `mdat` ; 7 HDR10 correctement signalés.
- Flux vidéo encodés des six HDR complets identiques aux sources (SHA-256), métadonnées d'affichage maître et niveaux de lumière présents.
- Navigateur T3, ce Mac : HERO lu en HDR, six films en HDR et seek vérifié ; pause/reprise et langue, secours SDR après erreur injectée,
  reprise après retour au HERO ; mouvement réduit et économie de données simulés dans des iframes : aucun MP4 du HERO demandé.
- Mise en page à 1280 × 800 et 390 × 844 sans débordement horizontal ; fondus de boucle et cible de pause de 44 px vérifiés.
- Captures et limites : [dossier de preuve](../progress/marketing-2026-12-06/README.md).
- Pas de test physique Safari/iPhone, pas de déploiement, pas de mesure de cadence du jeu.

Contrats consultés : [MDN vidéo](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video),
[MDN autoplay](https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay),
[WebKit : choix du premier format vidéo compatible](https://webkit.org/blog/14445/webkit-features-in-safari-17-0/),
[FFmpeg : copie de flux et suppression de l'audio](https://ffmpeg.org/ffmpeg.html).

## Sources de la mise à jour éditoriale

État du dépôt lu à `d43038e82`, le 6 décembre 2026 : `progress-to-destination.md`,
`PLAN-GIS-VIEWER-AAA.md`, `PLAN-GIS-LUNE-MARS-AAA.md`, `src/gis/`, `src/telescope/`,
`PLAN-AEROPORT-AAA.md`, `PLAN-GUERRE-AAA.md`, `PLAN-CREW-COCKPIT.md`, `VIDEOS-PROMO.md`.
Les pages présentent les fonctions implémentées ; elles ne déclarent pas les plans de qualité ou de performance achevés.

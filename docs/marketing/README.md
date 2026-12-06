# KERR — images marketing

## Pages de présentation (6 décembre 2026)

[`kerr.html`](../kerr.html) est la vitrine FR/EN ; [`decouvrir.html`](../decouvrir.html) développe les expériences.
Leur présentation commune est dans [`experience.css`](experience.css), leur lecteur dans [`experience.js`](experience.js).
Après modification, `bun docs/marketing/sync-pages.ts` synchronise les copies inline des deux pages via le patch atomique du dépôt.
Les HTML restent autonomes pour le build existant. Les captures déjà présentes sont réutilisées,
notamment celles du SIG et du mode Aéroport ; l'image du télescope reste une illustration du manuel, pas une capture du nouvel observatoire.
Les textes intègrent le SIG Terre/Lune/Mars, le ciel profond, la vue Aéroport, Crew et les outils de création.
La [sélection vidéo du 6 décembre](SELECTION-VIDEOS-2026-12-06.md) est validée et intégrée : six films HDR muets,
secours SDR, HERO Endurance/Gargantua en autoplay contrôlable. Sources, tailles et empreintes dans [`video-manifest.json`](video-manifest.json).
Les copies web HDR10 et SDR sont recompressées depuis les masters pour respecter le budget Pages de 900 Mo ;
les masters restent intacts. Le manifest décrit les paramètres et les métadonnées conservées ; il ne revendique plus
l'identité binaire des sorties HDR avec les sources.

## Images historiques

Toutes faites par le jeu lui-même, en temps réel (pipeline raster), sur un MacBook Pro M1 Max, 1920 × 1080 :
`bun scripts/showcase-shots.ts`, puis `python3 scripts/build-showcase.py` (29/10/2026).

- **Affiches** (`poster-*.jpg`) : l'emblème, KERR, une ligne en français et en anglais.
- **Vues** : les F-35 en formation (Mont-Blanc, Corse, Provence, détroit de Gibraltar, Himalaya, Patagonie, fjords,
  Islande, Grand Canyon), l'A320 (au-dessus des nuages, Paris au crépuscule, les Alpes, sur la piste), rayons crépusculaires,
  arc-en-ciel, orage, reflet du soleil sur la mer ; la Lune, Saturne, Gargantua.
- **Planche contact** (`contact-sheet.jpg`) : toutes les prises, météos et heures comprises (celles-ci dans
  `assets/title/`).

Les données au sol : © IGN (BD ORTHO, RGE ALTI, LiDAR HD, BD TOPO — Licence Ouverte 2.0), © ESA WorldCover / Copernicus
(CC BY 4.0), © OpenStreetMap / OpenMapTiles / OpenFreeMap, OurAirports (domaine public).

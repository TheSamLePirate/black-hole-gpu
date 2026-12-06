# Vitrines KERR — 6 décembre 2026

Documentation uniquement : `docs/kerr.html`, `docs/decouvrir.html`, `docs/marketing/experience.css`.
Source lue : `d43038e82`, puis modifications locales de cette session.

## Recompression web après l'échec du budget Pages (16:55 UTC)

- La [CI de `3a182e514`](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/47671994178) valide
  le correctif Crew : **3 510 réussites, 2 476 ignorés, 0 échec**, build et smoke test réussis. Son assemblage Pages
  échoue ensuite à **988 Mo**, au-dessus du plafond de **900 Mo**. Ce n'est pas un nouvel échec de test.
- Copies web réencodées depuis les masters : HDR10 Main 10/PQ x265 CRF 24 medium ; SDR H.264 CRF 24 slow.
  1280 × 720, 24 images/s, six films complets conservés ; HERO exactement 10–17 s, affiche réextraite à 0,5 s.
  Les sources restent intactes. Compression avec perte : la copie binaire des flux HDR du premier lot n'est plus revendiquée.
- Les 14 vidéos passent les contrôles de flux unique sans audio, de durée, de format et de `faststart` ; les sept HDR
  gardent exactement les métadonnées d'affichage maître et les niveaux de lumière d'origine. Le manifest contient
  les empreintes des sources et des nouveaux flux HDR. Décodage intégral avec `ffmpeg -v error -xerror` vérifié séparément.
- Poids des 14 copies : **202 151 508 → 87 394 796 octets**, soit **114,76 Mo retirés**.
  Build complet isolé depuis `3a182e514` avec ces médias : `bun scripts/build-pages.ts` réussi ; somme des fichiers
  **988 170 705 → 873 412 883 octets**, soit **26,59 Mo de marge** sous 900 Mo. Mesure locale du 6 décembre à 16:55 UTC,
  hors métadonnées des répertoires ; l'assemblage Linux et le déploiement restent à constater après le push.
- Comparaison visuelle d'échantillons SDR, dont la Lune ci-dessous. Pas de nouvelle vérification physique de luminance HDR,
  de Safari/iPhone, de cadence du jeu ou de GPU. Le navigateur a vérifié le lecteur dans le premier lot ; pas de changement du lecteur ici.
- Documentation et médias seulement : aucun réglage du produit, seuil CI ou test modifié par ce lot.

![Lune à 18 s, source SDR à gauche et copie web CRF24 à droite ; ce Mac, 6 décembre 2026, base de build 3a182e514.](moon-source-web-comparison.png)

## Après validation : films HDR et HERO (14:38 UTC)

Preuves historiques du premier lot `4bf20b50f` ; le manifest courant décrit désormais la recompression ci-dessus.

- Six films complets, HDR10 conservé, sans audio ; secours SDR compressés, sans audio. Un HERO Endurance/Gargantua de 7,083 s,
  1,92 Mio en HDR, avec poster, autoplay muet, pause, fondus et dégradés de lisibilité.
- [Manifest des fichiers et empreintes](../../marketing/video-manifest.json) : 14/14 vidéo seule et faststart,
  7/7 signalements HDR10 avec métadonnées, 6/6 flux HDR complets inchangés par rapport aux masters.
- Navigateur T3 sur ce Mac, serveur documentaire temporaire : HERO HDR en lecture, six films lus en HDR avec seek,
  pause/reprise et étiquette anglaise, repli SDR après URL défectueuse injectée, retour au HERO observé.
- Mouvement réduit et économie de données simulés à l'initialisation de deux iframes : pas de source sur le HERO,
  aucune requête de son MP4, vidéo en pause. Tests du code de branchement, pas d'un appareil iOS en économie d'énergie.
- Fondus de boucle : classe de vidéo visible au milieu et retirée avant la fin ; contrôle Pause ≥ 44 px.
- 1280 × 800 et 390 × 844 sans débordement horizontal. Captures `hero-browser-hdr.png`, `hero-browser-sdr-fallback.png`,
  `hero-browser-mobile.png` : pages documentaires dans le navigateur, pas une nouvelle campagne du jeu.
  La capture HDR est une image PNG d'écran ; elle ne prouve pas la luminance physique HDR du moniteur.
- Contrôles de syntaxe, identifiants, ressources et synchronisation des copies inline ; `git diff --check`.
- Pas de test physique Safari/iPhone, pas de mesure GPU/thermique, pas de déploiement ou e2e du jeu ; serveur du jeu et build inchangés.

## Première passe : avant validation vidéo

- `decouvrir-apercu.png` et `kerr-apercu.png` : premiers 4 000 pixels d'un aperçu T3 à 728 pixels de large,
  sur ce Mac, le 6 décembre 2026 ; captures de la **page documentaire**, pas d'une nouvelle session de jeu.
- Copies temporaires autonomes : images locales incluses, CSS partagée incorporée, unités `vh/svh` remplacées
  par des pixels (référence 900 px) pour éviter la boucle de hauteur du visualiseur ; scripts omis dans ces copies.
  Les fichiers du site conservent leurs scripts et leurs unités de viewport.
- Mises en page également examinées à 1440 et 390 px : en-têtes et nouveaux chapitres.
- Contrôles statiques : absence d'ID dupliqué, de ressource locale manquante ou d'ancre locale manquante ;
  syntaxe des scripts analysée, `git diff --check` sans erreur.
- Limite de l'aperçu interactif initial : les préchargements météo dynamiques sont refusés par le bac à sable T3.
  Les interactions complètes, le déploiement, les e2e et les performances du jeu n'ont pas été vérifiés.
- Aucun nouveau film intégré ou compressé. La [sélection](../../marketing/SELECTION-VIDEOS-2026-12-06.md)
  attend la validation explicite de Sam.

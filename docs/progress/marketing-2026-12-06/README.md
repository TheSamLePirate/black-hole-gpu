# Vitrines KERR — 6 décembre 2026

Documentation uniquement : `docs/kerr.html`, `docs/decouvrir.html`, `docs/marketing/experience.css`.
Source lue : `d43038e82`, puis modifications locales de cette session.

## Après validation : films HDR et HERO (14:38 UTC)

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

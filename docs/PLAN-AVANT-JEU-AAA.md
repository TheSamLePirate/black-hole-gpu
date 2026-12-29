# Plan — l'avant-jeu : l'écran de démarrage, l'intro, le titre et ses pages

*Daté du 29 décembre 2026, branche `feat/avant-jeu-aaa`, mode normal. Demande de Sam : « améliore le splash screen, l'intro, la page titre et
les pages avant jeu ; AAA, tout ce qui peut améliorer la qualité sans compromettre les performances ». Il prolonge
[PLAN-TITRE-AAA](PLAN-TITRE-AAA.md) (E0 à E11, octobre 2026), dont le parcours, le routeur et les écrans restent.*

## Ce qui n'allait pas (relevé le 29 décembre, e2e `before-game-tour`)

| # | constat |
|---|---|
| 1 | L'intro : un fond de brume, un petit emblème en image ; le nom croise l'emblème en glissant vers le titre |
| 2 | Le titre : les cartes posées sur la scène vivante, sombre et mal cadrée (le poste de pilotage d'une partie sauvée, souvent) |
| 3 | Rien ne grandit avec l'écran : en 2560 × 1080, le menu tenait dans le tiers haut gauche |
| 4 | Les pages : une vignette de 1280 × 720 dans un cadre, la même pour les 21 missions, les 17 leçons et les 17 défis |
| 5 | Les vaisseaux tournaient à 4 images par seconde (une planche de 36 vues de 512 × 288) |
| 6 | Au téléphone : la page « En avion » dépassait en largeur, le pied couvrait les listes ; couché, le titre était illisible |
| 7 | Derrière le titre, le traceur de rayons dessinait 60 images par seconde que personne ne regardait |
| 8 | « Continuer » disait « KERR ORBIT » en français |
| 9 | L'échec au démarrage : un texte rose sur fond noir |

## Ce qui est fait

### AJ1 — Un vrai trou noir, avant même le script du jeu (`src/intro/`)

- [geodesic-table.ts](../src/intro/geodesic-table.ts) : chaque rayon autour d'un trou noir sans rotation (Schwarzschild), résolu une fois sur
  le processeur et rangé dans deux petites tables. Un pixel lit la table : il ne marche pas le long du rayon.
- [hole.ts](../src/intro/hole.ts) : le disque vu en face, courbé au-dessus et au-dessous de l'ombre, et dans l'anneau de photons ; son décalage
  Doppler et gravitationnel ; les étoiles et la Voie lactée (la carte Gaia du jeu) courbées aussi. Image en haute dynamique, halo, film.
- [path.ts](../src/intro/path.ts) : la caméra, fonction pure du temps. Le trait de lumière du carton « SAMLEPIRATE présente » **est** le disque
  vu par la tranche ; la caméra approche, monte, la gravité relève l'arrière du disque au-dessus de l'ombre.
- Le Worker est lancé par `index.html` lui-même : à 20 Mbit/s, le script du jeu n'arrive qu'à 2 s.
- Il se règle seul : au plus 1440 pixels de large pour le trou noir, moins si une image prend plus de 5 ms de GPU ; 30 images par seconde une fois
  la caméra posée ; rien quand une page le couvre, ses images intermédiaires rendues.
- **Le même trou noir reste derrière le titre** jusqu'au lancement. Le traceur, caché dessous, ne dessine plus que 2 images par seconde
  (`titleCovers`, `src/main.ts`) : assez pour que les compilations et les tuiles avancent.
- **Personne devant l'écran** : après 40 s sans un geste, le temps du trou noir ralentit puis s'arrête (`pace`, `path.ts`), et le traceur passe à une
  image toutes les 5 s. Un geste, et tout repart de là.

C'est un trou noir sans rotation, dessiné pour l'intro ; celui du jeu (Kerr) garde son traceur.

### AJ2 — Le titre et ses pages (`src/ui/title/`)

- Une unité, `--r` (`intro.css`) : un pixel du dessin à 1440 × 860, plus grand sur un grand écran, jamais plus petit.
- Le titre : le nom, Continuer, le trou noir dégagé à droite, les cartes en bas ; la carte choisie s'ouvre et dit ce qu'elle contient.
- Les pages : l'image de ce qui a le focus **remplit la page** ([stage.ts](../src/ui/title/stage.ts)), le menu à gauche, les mots en bas. La grande
  image n'est demandée que si le focus reste 140 ms.
- À pied : [globe.ts](../src/ui/title/globe.ts), la Terre, la Lune ou Mars tournées vers le lieu, éclairées à l'heure choisie, les villes allumées
  la nuit. On la fait tourner ; **un clic dessus choisit ce point**. Son shader se compile sans bloquer la page.
- En vaisseau : un film de 288 vues à 24 images par seconde au lieu de 36 à 4, qu'un glissé fait tourner.
- Chaque mission, leçon, défi et aéroport a l'image du lieu où il se joue ([key-art.ts](../src/ui/title/key-art.ts)).
- Téléphone debout et couché, petite fenêtre, écran large : une mise en page pour chacun.

### AJ3 — L'entrée en jeu et l'échec

- L'écran de chargement (`src/ui/entry.ts`) : l'image du lancement en plein écran, son nom, une astuce dont les touches sont dessinées comme des
  touches et qui change toutes les 8 s, l'avancée au bas de l'écran.
- L'échec au démarrage ([startfail.ts](../src/ui/startfail.ts)) : ce qui se passe, quoi faire, la cause repliée, le diagnostic.

## Les images, toutes faites par le jeu

| quoi | rendu par | assemblé par |
|---|---|---|
| les manières de jouer, les avions, heures, météos (`assets/title/*.webp`), les lieux et les aéroports (`assets/far/`) | `scripts/title-keyart.ts` | `scripts/build-title-keyart.py` |
| 29 scènes en grand (`assets/far/far-stage-*.webp`) | `scripts/title-stills.ts` | `scripts/build-title-stills.py` |
| les films des vaisseaux (`assets/far/far-turn-*.mp4`) | `scripts/title-turntables.ts` | le même |
| les globes (`assets/title/globe-*.webp`) | — | `scripts/build-title-globes.py` |
| la Voie lactée (`assets/title/milkyway-soft.webp`) | — | `scripts/build-title-sky.py` |

**Le poids** : le site GitHub Pages est à 895 Mo pour 900. `assets/far/` (5,3 Mo : films, lieux, aéroports, scènes) n'y va pas : `pages.yml` le retire,
l'image du serveur le reprend, et la page de GitHub Pages le demande à samlepirate.org ([far.ts](../src/ui/title/far.ts)). Sans réponse, ou hors
ligne, l'image déjà présente reste. En local, rien n'est jamais demandé au serveur.

Films, globes et scènes sont sous Git LFS. Rien de tout cela n'est dans le précache du Service Worker : une image se télécharge quand on la
regarde.

### AJ4 — Le lot 2 : réglages, pause, repos

- Les réglages et la pause suivent la même unité `--r` : lisibles en 2560 × 1440.
- [hover.ts](../src/ui/menu/hover.ts) : une page ouverte sous un pointeur immobile n'affiche plus une autre ligne que celle du focus.
- En drone et Caméra libre : images refaites en 2560 × 1440. À pied garde celle d'octobre, mieux cadrée que la nouvelle.
- Essayé et écarté : une image par drone. Vus de près au sol, leurs modèles sont trop géométriques ; l'image au crépuscule reste pour les six.

## Décisions prises en route, que Sam peut changer

- **Derrière le titre du démarrage, le trou noir de l'intro et non plus la partie sauvée.** Le plan d'octobre proposait la scène vivante. La partie
  réapparaît dès « Continuer », et le titre ouvert depuis la pause la montre toujours. Pour revenir en arrière : ne pas poser
  `splash.keepBehind` (`src/main.ts`).
- Le nom de l'onglet du navigateur : « KERR — A flight through spacetime ».

## Mesures (29 décembre 2026)

| quoi | machine | avant (`89fb21c96`) | après |
|---|---|---|---|
| titre utilisable, à froid / à chaud (médiane de 3, `boot-time`) | kerr-mini | 461 / 120 ms | 456 / 100 ms |
| première image, à froid / à chaud | kerr-mini | 1 887 / 454 ms | 1 907 / 445 ms |
| chargé avant le titre, sans compression | M1 Max | 12,85 Mo | 12,83 Mo |
| images de la scène dessinées en 3 s sous le titre (`title`) | les deux | non mesuré | 6 |
| GPU, titre ouvert, quelqu'un devant / personne depuis 75 s (médiane) | kerr-mini | 0,1 / 0,1 W | 0,8 / 0,1 W |
| GPU d'une image du trou noir (`intro`) | M1 Max / kerr-mini | — | 1,2 à 1,6 ms / 3,1 ms |

**Le titre animé coûte plus qu'avant** : l'ancienne scène, une fois affinée, ne se redessinait plus ; le trou noir bouge. C'est 0,8 W sur kerr-mini tant que
quelqu'un est là.

Non mesuré : la chaleur sur la durée, Safari, l'iPad, un PC Windows, un vrai téléphone (les tailles d'écran sont simulées).
Les e2e `settings` (2 tests), `gpu-startup` (1) et `menu-ahead` (1) échouaient déjà sur `89fb21c96` : réparés au lot 2 (trois fois le test, une fois le jeu).

![Avant et après](progress/avant-jeu/avant-apres.jpg)

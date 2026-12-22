# Une usine de données sur le serveur 1 : le monde préparé une fois, servi en un seul flux (22 déc. 2026)

**Statut : analyse, rien d'implémenté.** Demandée par Sam le 22 déc. 2026, après son accord pour A (cache des tuiles), B
(TURN de secours) et E (usine de données). Ses questions : fabriquer sur le serveur 1 des données **déjà assemblées**
pour n'avoir **qu'un seul flux** à streamer, avoir **notre propre service de tuiles**, reconstruire **les géométries
manquantes avec l'IA**, et y faire entrer **l'atelier drone** (`~/Documents/DEV/drone-black-hole`).

Sauf mention contraire, les chiffres viennent du dépôt (référence entre parenthèses). Ceux marqués **estimé** sont des
ordres de grandeur à vérifier, pas des mesures. Les serveurs sont décrits dans le carnet de Sam
(`~/Documents/DEV/serveur-samlepirate`, hors dépôt).

## 1. Ce que le client fait aujourd'hui

Le jeu va chercher la Terre chez une quinzaine de fournisseurs, puis l'assemble lui-même, surtout dans ses workers :

| Couche | Fournisseur | Ce que le client en fait |
|---|---|---|
| Relief mondial, France, Suisse, Luxembourg, USA… | AWS Terrarium, IGN WMS-R (RGE ALTI, LiDAR HD, MNS), swisstopo, ACT, Mapterhorn | Décodage (`tile-decode-worker`), hauteurs ramenées à l'ellipsoïde, quantized-mesh rastérisé |
| Images | GIBS, EOX, IGN WMTS, swissimage, geoportail.lu, NAIP | Décodage, couleurs accordées par source (`OrthoFit`), masque d'eau |
| Bâtiments | BD TOPO MVT z15, Overture PMTiles z14, OSM | Enregistrements, toits planifiés, earcut, extrusion, BVH (`cell-prep.ts`, `roofs.ts`, `roof-mesh.ts`) |
| Rues, eau, ponts, pylônes, éoliennes, clôtures | OpenFreeMap, BD TOPO WFS, Overture `base`, cadastre Etalab | Maillages procéduraux, tabliers, lits de rivière |
| Forêt, canopée | WorldCover (Terrascope), IGN MNH | Arbres placés sur la canopée mesurée |

Le décor d'un centre est fait par le worker de décor (`scenery-worker.ts`, phases osm → … → turbines). Quatre pools de
cellules font des **cellules z15** (KBC1 bâtiments lointains, KMC1 maillages proches, KFC1 forêt, KSC5 rues), gardées dans
le Cache Storage du navigateur.

**Ce que ça coûte, mesuré :**

| Coût | Valeur | Source |
|---|---|---|
| Assemblage d'une scène (approche de JFK) | 20–44 s, refait environ toutes les 40 s | ANALYSE-STREAMING §2, 6 nov. |
| Scène complète après un saut | 24–33 s | GRAPHICS-PIPELINE §7 l. 10, 6 nov. |
| Cellule de maillages proches | 254 ms (Toulon), 345 ms (Paris), ≈ 2,75 Ko par bâtiment | GRAPHICS-PIPELINE l. 10b, 17 nov. |
| Cellule de forêt | 120–210 ms | idem |
| Rentrée au Bourget | 3 726 requêtes, 706 Mo | GRAPHICS-PIPELINE l. 10c, 26 nov. |
| Paris à 900 m, à froid | 250 Mo ; vue prête à 90 % en 4,9–6,1 s | PLAN-CHARGEMENT-MONDE CM0/CM2 |
| Bâtiments coupés à Paris | 215–261 k au-delà du plafond de 8 000 / 32 000 par scène | GRAPHICS-PIPELINE l. 10 |
| Décodage Overture sur iPad | la page passe de 1,9 à 3,2 Gio | `cell-workers.ts:20` |

**Ce qui fait mal, documenté :**
- les 429 de la Géoplateforme : au-delà de 40 requêtes par seconde (ANALYSE-IGN-LIDAR) ;
- des trous : Bruxelles sans bâtiments BD TOPO ; le sol du Luxembourg à 0 m sous la source IGN ; 930 erreurs 404 de l'USGS
  en z17–18 ;
- des coutures entre fournisseurs : millésimes et couleurs différents, marches de quelques décimètres (DATA-SOURCES §8) ;
- la mémoire de l'iPad.

## 2. Ce qui existe déjà côté serveur : le Luxembourg montre la voie

- **Le paquet Luxembourg** (PLAN-LUXEMBOURG-AAA, en production depuis le 3 déc.) : tout le pays a été préparé hors
  ligne, dans **les mêmes formats de cellules que le client** (KBC1, KMC1, KFC1, les structures, le réseau au sol
  d'ELLX). Les cellules z15 sont adressées par leur contenu (`x-y-<sha8>.ext`, `immutable`), un `manifest.json` les liste
  (`no-cache`), et le client vérifie chaque SHA-256 (`cell-worker.ts`, `luxCellCurrent`). Le paquet de production pèse
  195,7 Mo ; son prédécesseur, aux mêmes nombres, comptait 3 205 cellules de bâtiments, 238 189 bâtiments et 4 382
  cellules d'arbres. Il a remplacé Overture/OSM, WorldCover et la canopée lue en direct.
- **La Lune, Mars, Mercure, Cérès** : `moon-build.ts` a découpé une seule fois sur le serveur les GeoTIFF de l'USGS en
  tuiles LLD1 (int16, gzip), en 45 min.
- **Un pilote Sentinel-2 en KTX2** pour deux régions (`assets/earth-surface/`). PLAN-TERRE-PHOTOREALISTE note qu'une
  extension au monde « exige un véritable service de tuiles ».

**L'usine de données, c'est donc d'abord généraliser le Luxembourg.** On fait tourner **le même code de cellules** sur
le serveur plutôt que dans le navigateur, et on publie le résultat dans le format que le client lit déjà.

## 3. Ce que dit le plan des services, et pourquoi y revenir

PLAN-SERVICES-SERVEUR-AAA (23 oct., plan) pose trois règles :
- « les rasters ne passent jamais par le serveur » ;
- rien dans la boucle de vol ;
- mesurer avant de construire gros.

Il n'a pas retenu « la fabrication de la géométrie du décor par blocs canoniques », faute de gain démontré.
Ce sont des **décisions par défaut du plan** (§3 : « à changer si tu veux »), pas des décisions de Sam. Elles reposaient
sur un serveur Kimsufi sans CDN, plus lent par cœur que les clients, et sur un gain non mesuré. Trois choses ont changé :

1. **Cloudflare est devant samlepirate.org** depuis le 20 déc. : des fichiers immuables, adressés par contenu, partent de
   ses serveurs, pas du nôtre. Le débit d'origine (93 Mb/s pour le 1, 890 pour le 2) ne compte plus que pour les
   fichiers manquants.
2. **Le gain de la préparation est démontré sur un pays** : le Luxembourg tourne, et les coûts ci-dessus (20–44 s par
   scène, 250–350 ms par cellule, la mémoire de l'iPad) sont mesurés.
3. **Sam a dit oui à A et à E** le 22 déc.

La règle « mesurer avant » reste entière. Le premier lot (§7, U0) mesure ce que le Luxembourg préparé rapporte
vraiment, avant d'étendre quoi que ce soit. La règle « rien dans la boucle de vol » reste aussi : sans le service, le jeu
fait exactement ce qu'il fait aujourd'hui.

## 4. « Un seul flux » : ce que ça peut vouloir dire

**Un seul fournisseur, une seule adresse, une seule façon d'adresser les données. Pas un seul fichier par cellule.**

- *Pourquoi pas un fichier unique* : une cellule ne sert pas à toutes les distances. Les bâtiments lointains (KBC1), les
  maillages proches (KMC1), la forêt et l'ortho changent de niveau de détail à des distances différentes. Un fichier
  unique ferait télécharger le détail proche de cellules vues de loin. HTTP/2 et HTTP/3 (actifs chez Cloudflare)
  rendent bon marché plusieurs petits fichiers d'un même hôte.
- *Ce qu'on gagne vraiment avec un flux à nous* : une seule origine, avec une politique de cache, un budget et une
  reprise après erreur. Un seul millésime par cellule, donc pas de couture entre fournisseurs à l'intérieur. Des
  cellules prêtes à poser : plus d'earcut, d'extrusion ni de fusion de couches dans le navigateur. Une version par
  cellule (le SHA), donc un cache client et Cloudflare toujours justes. Le mode hors ligne (les zones) se réduit à
  « copier des cellules ».
- *Ce qui reste chez les fournisseurs* : les rasters lourds (ortho 20 cm, LiDAR) ne peuvent pas être préparés pour toute la
  France (plusieurs dizaines de To, **estimé**). Ils passent par le cache de tuiles A, qui garde une tuile la première
  fois qu'un joueur la demande. Un même hôte, `tiles.samlepirate.org`, sert donc les deux : **les cellules préparées
  (E) et les rasters gardés (A)**.

```
             ┌──────────── serveur 1 (usine + origine) ─────────────┐
 fournisseurs│  préparation (Bun, le code des cellules du jeu)        │      Cloudflare        joueurs
 IGN, Overture──▶ cellules z15 KBC1/KMC1/KFC1/KSC5 + relief préparé ─┼──▶  (cache, France) ──▶  service worker
 OSM, LiDAR  │  index par page z10 (SHA de chaque cellule)            │                         │ cellule présente : posée
             │  cache A des rasters (IGN WMTS, Terrarium…)            │                         │ absente : fabriquée en local,
             └───────────────────────────────────────────────────────┘                         │ comme aujourd'hui
 GPU ailleurs (M1 Max, louis-pc RTX 4060, L4 Colab/GCP) : IA, drone ──▶ résultats déposés sur le 1
```

## 5. Ce que peut faire le serveur 1, et ce qu'il ne peut pas faire

- **Il a** : 8 fils (Xeon E3-1245 v2, 2012), 32 Go, 413 Go libres, rien d'autre à faire, et il tourne jour et nuit.
- **Il n'a pas** : de GPU. Ses cœurs sont plus lents que ceux d'un M1 (PLAN-SERVICES §1 le disait déjà du Kimsufi).
  Il fabrique donc les cellules plus lentement qu'un Mac, mais sans prendre le Mac, sans pause et pour tous les joueurs à
  la fois.
- **Ordre de grandeur pour la France (estimé, à mesurer en U1)** :
  - environ 700 000 cellules z15 de terre ;
  - à 0,25–0,35 s par cellule de maillages proches (mesuré sur un worker de Mac), environ 50–70 h-cœur de M1. Sur 8 fils
    plus lents, compter **un à trois jours** pour une première France, puis des mises à jour par différence quand la BD
    TOPO change, environ chaque trimestre ;
  - le poids, si l'on extrapole le Luxembourg (≈ 0,8 Ko par bâtiment, arbres compris) aux quelque 30 M de bâtiments de
    la BD TOPO (**estimé**) : **25–80 Go** selon la part de maillages proches. Ça tient dans les 413 Go.
- **Ce qui ne tourne pas sur le 1** : tout ce qui demande un GPU, c'est-à-dire l'IA d'images et les scans du drone (§6).
  Le 1 les met en file, les lance sur une machine à GPU, récupère et range les résultats.

## 6. L'IA et les géométries manquantes : ce qui est réaliste

Trois familles, de la plus sûre à la plus risquée. **Chaque objet fabriqué porte sa provenance**, mesuré ou plausible,
comme les pylônes aujourd'hui (« plausible places, not surveyed », `pylons.ts`). Un invariant vérifie qu'un objet inventé
n'est jamais présenté comme mesuré.

1. **Compléter par la mesure, sans IA**, là où il y a un LiDAR (LiDAR HD de la France, Luxembourg, Suisse) :
   - la hauteur des bâtiments qui n'en ont pas (Overture hors de France) se lit dans le MNS moins le MNT ;
   - la forme des toits (deux pans, quatre pans, plat) s'estime depuis le MNS ;
   - les arbres se placent un par un, comme au Luxembourg.

   C'est lourd, fait une fois, et exactement le travail d'une usine. Gain d'image probable, **non mesuré**.
2. **Détecter ce qui manque** : un bâtiment absent des bases (Bruxelles dans BD TOPO, des hameaux d'OSM) peut être
   détecté sur l'ortho par un modèle de segmentation. Les bases de Microsoft et Google viennent déjà de là, et Overture
   les inclut. Il faut un GPU : le M1 Max, louis-pc ou une L4. Avant d'entraîner ou de lancer quoi que ce soit, mesurer
   ce qu'Overture couvre déjà. Le reste est peut-être faible.
3. **Inventer ce qu'on ne voit pas** : façades, textures, intérieurs de toits, détails générés par IA. C'est
   séduisant, mais c'est le plus incertain : rien ne le vérifie, les styles dérivent, et c'est cher en GPU.
   ANALYSE-TERRE-PHOTOREALISTE a déjà jugé la super-résolution et les NeRF mal adaptés au jeu. **À garder pour plus tard**,
   et seulement en cellules marquées « plausible ».

## 7. Le drone dans l'usine

- **Mesuré** (atelier, `docs/COLAB-GPU-ODM-2026-12-12.md`) : un même projet ODM a pris **plus de 6 h 37 sans finir** sur le
  M1 Max (Docker sur Mac, sans GPU), contre **2 h 29 sur une L4 Colab** (nuage dense : 33 min contre plus de 3 h 38),
  pour environ 7,7 CU. Le serveur 1, sans GPU et avec des cœurs de 2012, serait plus lent que le M1 Max. **Le 1 ne
  calcule pas les scans.**
- **Ce que le 1 peut porter** : la boîte d'arrivée des vols (les vidéos téléversées une fois), la file des travaux ODM
  lancés sur la L4 (le backend « Run on Colab » décrit au §6 du même document), l'archive des projets (21 Go
  aujourd'hui sur le Mac) et le paquet final (KMZ `kerr-drone`, GLB Draco + KTX2).
- **Entrer dans le monde du jeu, pas seulement dans la vue SIG** : un scan peut remplacer les bâtiments du jeu sur son
  emprise (le masquage existe déjà, PLAN-DRONE-AAA). L'usine le découperait en cellules comme le reste.
- **Une limite à décider avec Sam** : les scans montrent **des lieux privés**, et le dépôt du jeu est public (aucune donnée
  réelle de drone n'y entre). Un scan publié dans le flux commun montrerait l'endroit à tous les joueurs. Deux voies :
  un **paquet privé**, servi seulement aux appareils de Sam (un jeton), ou la publication des seuls lieux que Sam choisit.

## 8. Licences des cellules publiées

- BD TOPO, RGE ALTI, LiDAR HD : Licence ouverte Etalab 2.0, citer l'IGN.
- OSM / OpenFreeMap, et les parties d'Overture qui en dérivent : **ODbL**. Une base dérivée publiée reste ODbL (partage à
  l'identique) et cite ses sources.
- Luxembourg : CC0. Le terrain quantized-mesh d'ACT n'est pas un service ouvert déclaré (PLAN-LUXEMBOURG §1) : on garde
  la règle de politesse.
- EOX (CC BY-NC-SA, non commercial), Esri, les tuiles OSM, Google 3D Tiles : **jamais gardés ni redistribués**.

## 9. Proposition de lots

| Lot | Contenu | Preuve attendue |
|---|---|---|
| **U0** | **Mesurer ce que la préparation rapporte**, sur le Luxembourg : un parcours avec le paquet, puis le même avec le manifeste refusé (le client fabrique alors ses cellules). M1 Max et iPad. | Temps jusqu'à la vue complète, requêtes, octets, mémoire de la page, CPU des workers. C'est le plafond de gain (règle 1) : sans lui, on ne va pas plus loin. |
| **U1** | **Le code des cellules sous Bun sur le 1**, pour une zone pilote : Toulon-Hyères (J0) et Paris. Cellules publiées sur `tiles.samlepirate.org`, servies via Cloudflare. | Octet pour octet, une cellule du 1 égale celle que le client fabrique pour la même entrée. Temps par cellule sur le 1. |
| **U2** | **Le client prend une cellule préparée quand elle existe**, sinon il la fabrique comme aujourd'hui. C'est `luxCellCurrent` généralisé, avec un index par page z10 plutôt qu'un manifeste géant. Réglage dans Labo. | Explorateur et invariants : cellule d'une génération à jour, repli sans trou, SHA vérifié. GRAPHICS-PIPELINE (parcours de chargement) et BH-API tenus. |
| **U3** | **La France entière**, puis les mises à jour par différence. | Temps total, poids, part de cellules servies par Cloudflare. |
| **U4** | **Compléter par la mesure** (hauteurs, toits, arbres depuis le LiDAR). | Écart au LiDAR, planches avant/après. |
| **U5** | **Le drone** : boîte d'arrivée, file vers la L4, paquet privé ou public selon Sam. | Un vol bout à bout, temps et coût. |
| **U6** | **Détecter ce qui manque**, en GPU ailleurs, en commençant par mesurer la couverture d'Overture. | Rappel et précision sur une zone de vérité, provenance « plausible ». |

Le cache des rasters (A) se construit à côté, sur le même hôte. Le TURN de secours (B) est indépendant.

## 10. Questions pour Sam

1. **U0 d'abord**, ou directement la zone pilote U1 ?
2. **L'ordre des zones** après le pilote : la France entière, ou d'abord tes zones de jeu (Toulon-Hyères, Paris, les
   Cévennes, Chamonix…) ?
3. **Le drone** : un paquet privé, réservé à tes appareils, ou seulement des lieux que tu choisis de publier ?
4. **L'IA** : s'arrêter aux familles 1 et 2 (mesure et détection), ou garder la 3 (inventer) comme chantier plus tard ?
5. **Où calculer le GPU** : la L4 de Colab (déjà essayée), la L4 de GCP, louis-pc (à demander à son propriétaire), ou le
   M1 Max la nuit ?

## 11. Vers la destination

C'est la ligne de la stratégie (§7, §8) : **préparer les données avant la frame**, borner le réseau, une responsabilité par
module. Le monde prépare ses cellules une fois, pour tous, et le renderer pose des cellules prêtes au lieu de les
fabriquer pendant qu'on vole. Ce qui est réutilisé : les formats KBC1, KMC1, KFC1 et KSC5, le paquet et le manifeste
Luxembourg, le cache A, le cache des e2e (61 Go, pour préremplir et pour mesurer), `cell-prep.ts`. Transition à définir :
le chemin client « fabriquer la cellule » reste le repli, et ne se retire jamais tant que la carte n'est pas complète.

# Analyse W13 — les écrans du F-35 et la caméra infrarouge (EOTS)

Date : **2 décembre 2026**. Base : `main` à `0a495303`. Demande de Sam (2 déc.) : « améliorer les écrans du cockpit du F-35, ajouter
toutes les fonctions utiles, et améliorer l'écran caméra "infrarouge" qui suit les targets, zoom, on peut la diriger, bonne qualité
(on analysera le mieux, en qualité et performances) ». **Statut : tranchée par Sam le 2 déc. (§6) — l'option (c), la chaîne thermique d'abord, mode normal.** Les coûts ci-dessous
marqués « estimé » ne sont pas mesurés.

## 1. Ce qui existe

**Le PCD** (`src/f35/pcd.ts`) : un canevas 2D de 2048 × 768 envoyé à une texture GPU (`ShipRenderer.jetScreenTexture`, mips refaits sur le
GPU), par morceaux, au plus toutes les 66 ms ; quatre portails, chaque moitié entière ou partagée ; 15 pages (TSD, FCR, SMS, EOTS, AP, MSN,
FCS, ENG, FUEL, STOVL, CNI, ADI, CKL, ICAWS, OBC), chacune son rythme (10 Hz pour TSD/FCR/EOTS). Coût mesuré (PLAN-PCD Q1–Q9) : 0,2 à
0,45 ms de CPU par image, l'envoi 0,05 à 0,07 ms ; aucune mesure GPU dédiée.

**L'EOTS** : un **dessin**, pas une caméra (PLAN-PCD Q7 : « sans second rendu GPU ») — ciel froid, sol chaud sous une ligne de crête
calculée sur le CPU, les pistes radar en taches chaudes, un réticule, un grain. Deux champs fixes (30° et 6°), la ligne de visée sur le
verrouillage radar ou le nez ; **ni zoom continu, ni pilotage à la main, ni poursuite d'un point au sol, ni désignation laser.**

**Aucune seconde vue 3D** dans le moteur de rendu : une cible `live` et un rendu hors ligne sans raster (GRAPHICS-PIPELINE §5.1). Le plan
[capteurs / caméra secondaire](PLAN-CAPTEURS-CAMERA-SECONDAIRE.md) (S0–S9) est écrit, rien n'en est fait ; il fixe le budget : **au plus
15 % du temps GPU principal**, rien quand la vue est fermée, pas de second opaque permanent.

## 2. Les trois façons de faire l'image de l'EOTS

| Option | Qualité | Coût | Limites |
|---|---|---|---|
| **(a) Second rendu complet** de la scène depuis le jet vers la cible (S0), basse résolution | Le monde tel qu'on le voit (couleur visible), nuages, eau, tout | estimé 4–6 ms par image à 640×360 sur kerr-mini, ~1,5–2 ms par image principale à une image sur trois | la plus grosse refonte (visibilité du terrain, perspective aérienne, nuages, historique temporel par vue) ; imagerie détaillée pour la caméra principale : floue à 6° à 15 km ; **pas thermique** |
| **(b) Recadrage de l'image principale** | Ce que la caméra principale voit déjà, agrandi ~8× à 6° | quasi nul | seulement ce qui est dans le champ principal ; couleur visible ; un repli, pas un EOTS |
| **(c) Une chaîne thermique réduite** : raster seul (maillage du terrain, décors, avions et navires), ombrage en température (matériau de l'orthophoto, ombre du Soleil, heure, moteurs et panaches chauds), palette blanc-chaud / noir-chaud, bruit, flou | Une vraie image infrarouge, de jour comme de nuit, cibles chaudes nettes ; ce qu'un EOTS montre réellement | **estimé ~1 ms** à 640×360 / 20 Hz | nouveaux points d'entrée de fragments pour le terrain et les décors, une profondeur à sa taille ; pas de nuages ni de mer réaliste au début |

**Recommandation : (c)**, la chaîne thermique réduite — c'est ce qu'est un EOTS (une caméra infrarouge), elle évite de refaire `earth
lite` (12–17 ms à pleine résolution) et la mer, et tient largement dans le budget de 15 %. **(b)** en repli immédiat pour la voie TV (le
« visible ») tant que (a) n'existe pas. (a) reste la voie du plan capteurs pour la caméra visible zoomée, plus tard.

## 3. Ce que l'EOTS ferait (avec (c))

- **Poursuite** : la ligne de visée sur la piste verrouillée, sur un point au sol (« point track », figé sur la Terre — WGS84), sur une
  zone ; reprise après masquage.
- **Pilotage à la main** : la TDC (modèle de déplacement existant), le clavier et le HOTAS, la souris dans la page ; stabilisée sur la
  Terre.
- **Zoom continu** de 30° à 0,5° (puis 0,005° avec le plan capteurs), ses paliers WFOV / MFOV / NFOV.
- **Modes** : blanc-chaud, noir-chaud, TV (repli (b)) ; gain et niveau ; réticule, distance laser, désignation (pour JDAM / JSM).
- **Affichage** : la page EOTS du PCD (portail large 964×363), en option une vignette dans le casque (HMD) ; Crew peut la piloter (plan
  Crew).

## 4. Les fonctions utiles à ajouter au PCD

Relevées dans le code, non promises par un plan :

- **Air-sol** : la page d'attaque — point d'impact de la JDAM (`fallPoint` existe déjà), temps de chute, portée de largage, JSM et son
  trajet ; désignation depuis l'EOTS.
- **Alerte radar (RWR)** et une page **DAS** complète (missiles en approche, menaces sol).
- **Liaison de données** (Link 16 : les pistes des autres, déjà reçues — `l16`).
- **Dégâts** : la page ICAWS existe ; une silhouette par zones (W4) avec les feux.
- **TARS et Crew** dans les pages (aujourd'hui seulement « afficher telle page ») : actions EOTS (orienter, zoomer, poursuivre), TSD
  (désigner), SMS (choisir l'arme).

## 5. Lots proposés (si Sam choisit (c))

| Lot | Contenu | Preuve |
|---|---|---|
| W13a | EOTS dessiné : poursuite d'un point au sol, pilotage TDC/clavier/HOTAS, zoom continu, désignation — sur le dessin actuel | e2e cockpit, captures |
| W13b | La chaîne thermique (c) : sa cible 640×360, terrain + décors + appareils, ombrage en température, palettes ; branchée dans la page EOTS | A/B kerr-mini (sans/avec, EOTS ouverte et fermée), captures jour/nuit |
| W13c | Repli TV (b), vignette HMD | captures, coût |
| W13d | Pages nouvelles : attaque air-sol, RWR, DAS, Link 16 ; TARS et Crew dans les pages | e2e cockpit — **fait le 2 déc.** (`war-pcd-pages`, PLAN-GUERRE-AAA journal) |

## 6. Décisions de Sam (2 déc. 2026)

| Question | Décision |
|---|---|
| L'image de l'EOTS | **(c)** la chaîne thermique réduite |
| Ordre | **La chaîne thermique d'abord** (W13b), puis les fonctions (W13a), le repli et le casque (W13c), les pages (W13d) |
| Mode | **Normal** |

# PLAN-MER-PROCHE-AAA — la mer d'Overclock.js près du rivage, au-dessus et sous l'eau

**État (29 décembre 2026)** : ouvert à la demande de Sam (« beaucoup mieux que la mer du jeu », « tous les effets, vue sous l'eau »,
« qualité et performance »). Branche `feat/mer-aaa`, worktree `black-hole-gpu-mer`. Travail et mesures **sur le M1 Max seulement**
(kerr-mini est pris par une autre session). Rien n'est poussé sur `main` sans l'accord de Sam. Mode normal.

## 1. La cible

De près (caméra à moins de ~250 m de la mer, jusqu'à ~2 km d'elle), la mer du jeu devient celle
d'[Overclock.js](https://github.com/Cookiebubba/Overclock.js) (MIT, `e2c84df`) : houle qui tourne, monte et casse sur le fond, rouleaux,
paquets d'écume, embruns, eau qui monte sur le sable et le laisse mouillé, reflets de ce qui borde l'eau, réfraction du fond, réseau de
lumière ; **sous la surface** : rayons, lumière perdue et diffusée, surface vue d'en dessous, ligne d'eau sur l'objectif. Plus loin et plus
haut, la mer du jeu (FFT, PLAN-MER-WEBGPU) reste, avec un fondu entre les deux.

Démonstration de référence : `~/Documents/DEV/overclock-plage`.

## 2. L'architecture, et pourquoi

- **Le monde reste au jeu** : relief, trait de côte, profondeur, vent, houle (Open-Meteo), Soleil, ciel, horloge, exposition. La mer proche
  les **lit** ; elle ne décide d'aucun sol de contact.
- **Un module à part**, chargé seulement près de la mer (`/near-sea/`), rien de créé sinon : le moteur d'eau vendorisé
  (`vendor/overclock/`, copie faite par `scripts/vendor-overclock.ts`, jamais modifiée à la main) et son hôte (`src/sea/near/`).
- **Three.js r187 hébergé sur notre `GPUDevice`**, pour cette seule passe : les matériaux de l'eau sont écrits en TSL. Ce n'est pas un second
  renderer du monde : la scène du jeu y entre finie (couleur et distance), l'eau en ressort dans `hdr` et `sceneDepth`. C'est un choix de la
  session, réversible ; il s'écarte de §18.7 de la stratégie (pas de Three comme renderer) et doit être confirmé par Sam avant `main`.
  **Transition** : chaque matériau peut passer en WGSL propre ensuite (surface, dessous, sable mouillé, embruns) ; Three part avec le dernier.
- **Repère local** : x est, z sud, y hauteur sur la mer (géoïde), autour d'une ancre géodésique ; la courbure est prise dans y (0,3 m à 2 km).
- **Place dans la frame** : après `occlusion depth` (E9), avant l'appareil (E12a) et `temporal` (E5).

## 3. Coût de départ et plafonds

Mesuré dans la démonstration (M1 Max, 1280 × 720, eau « moyenne », Chrome sans fenêtre, 29 déc., autres programmes ouverts) : 14,5 ms de passes
d'eau au bord, 16,4 ms dans les rouleaux, 8,7 ms sous l'eau, **sans** l'éclairage de la surface. Les plus lourdes : forme de l'eau 2,7–3,0,
simulation 2,0–2,9, visibilité 1,9–2,6, écume 1,1–1,9, réseau de lumière 1,6–3,1. À rendre en échange : notre surface et nos passes d'eau là où
la mer proche dessine. Budget visé : **+6 ms au plus** au bord de l'eau en qualité « Jeu », 0 ms loin de la mer.

## 4. Lots

| Lot | Contenu | État |
|---|---|---|
| MP0 | Vendorisation, module `/near-sea/`, Three sur notre device | en cours |
| MP1 | Entrée et sortie de la scène, caméra, lumière et exposition du jeu | à faire |
| MP2 | Fond et plage : trait de côte, profondeur, sable, raccord au relief | à faire |
| MP3 | Houle, vent et marée du jeu ; fondu avec la mer lointaine | à faire |
| MP4 | Sous l'eau : caméra, finition, ligne d'eau, son | à faire |
| MP5 | Appareils et marcheur dans l'eau : sillage, souffle, flotteurs | à faire |
| MP6 | Performance : mesure par passe, paliers, ce que notre mer ne dessine plus | à faire |
| MP7 | Réglage, `__bh`, TARS, preuves, e2e, docs, planche | à faire |

## 5. Mesures et décisions

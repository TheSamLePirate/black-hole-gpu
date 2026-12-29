# PLAN-MER-PROCHE-AAA — la mer d'Overclock.js près du rivage, au-dessus et sous l'eau

**État (29 décembre 2026)** : la mer est dans le jeu, sur la branche ; reste l'accord de Sam, le coût et de vrais fonds (§5). Ouvert à la demande de Sam (« beaucoup mieux que la mer du jeu », « tous les effets, vue sous l'eau »,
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
  session, réversible ; il s'écarte de §18.7 de la stratégie (pas de Three comme renderer). **Sam l'a accepté le 29 décembre 2026** (« ok garde Three.js »).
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
| MP0 | Vendorisation, module `/near-sea/`, Three sur notre device | fait |
| MP1 | Entrée et sortie de la scène, caméra, lumière et exposition du jeu | fait |
| MP2 | Fond et plage : trait de côte, profondeur, sable, roche, herbiers, raccord au relief | fait ; profondeur estimée par un profil, pas relevée |
| MP3 | Houle et vent du jeu ; fondu avec la mer lointaine (700 à 1 500 m) | fait ; **marée non branchée** (niveau 0) |
| MP4 | Sous l'eau : caméra, finition, ligne d'eau | fait ; **pas de son** |
| MP5 | Marcheur (il entre dans l'eau jusqu'à la taille), sillages des navires, souffle des rotors et des jets | fait ; flotteurs et ditching non branchés |
| MP6 | Performance : profileur juste, mer du jeu non ombrée dessous | **cible manquée** : +8 à +11 ms au lieu de +6 |
| MP7 | Réglage « La mer de près », tests, preuves, e2e, docs | fait ; mutation et explorateur dédiés non écrits |

## 5. Mesures et décisions

**Coût** (M1 Max, 29 déc. 2026, Chrome 1600 × 900, rendu interne 900 × 506, qualité « moyenne », Mac chaud : pression thermique « Heavy » ;
`NEAR_COST=1 bun run e2e near-sea`, temps GPU occupé par image, chevauchements comptés une fois, moyenne de deux allers-retours), **avant** les
lots roche, herbiers et eau remise au repos, non remesurés depuis :

| Vue (Almanarre, houle 1,6 m, 10 s) | Sans | Avec | Écart |
|---|---|---|---|
| Bord de l'eau | 10,2 ms | 19,6 ms | +9,3 |
| Le long du rivage | 10,5 | 19,7 | +9,3 |
| Dans les rouleaux | 10,0 | 17,8 | +7,8 |
| À 40 m de haut | 11,0 | 21,8 | +10,8 |
| Sous l'eau (à −1,9 m, version précédente, deux allers-retours) | 11,3–11,8 | 16,5–18,8 | +4,7 à +7,5 |

**Version finale, autre mesure** (temps d'image GPU médian, une série, Mac chaud) : bord 15,5 → 25,4 ms, sous l'eau 15,6 → 30,1 ms ; au bord, c'était 16,6 → 22,9 avant les roches et les herbiers : ces lots coûtent, combien exactement reste à mesurer. La première version coûtait +18 ms. Les plus lourdes : simulation 2,3–3,3, forme de l'eau 1–5 (à 40 m), visibilité 1–1,6. « Haute » : +7 à +21 ms de
plus que « moyenne » selon la chauffe (une seule série) ; « basse » : proche de « moyenne » au bord, −2 à −3 à 40 m. kerr-mini, iPad, Windows : **non mesurés**.

**Trois défauts trouvés et prouvés** : la sonde de lumière est rangée sur les axes du repère, pas de la caméra (le ciel était lu de travers, l'eau
verte) ; l'eau en mouvement gardait ses colonnes quand le sol changeait dessous (17 m de haut, sans jamais retomber ; l'e2e borne désormais sa
hauteur) ; le relief affiné pendant la création de l'eau était perdu (`tests/near-sea.test.ts`).

**Références** : cap Nègre du Lavandou (photos de Sam et de Wikimedia Commons ; sa parole : « des rochers, avec rapidement du fond »). EMODnet donne
20 m d'eau à 50 m du cap, 28 à 200 m, 52 à 500 m ; notre profil 15, 38. Cavalière : 15,6 m à 200 m, 29 à 500 m ; notre sable y est trop plat.

**Tous les littoraux de France et du monde** (demande de Sam, 29 déc. ; `tests/e2e/near-sea-world.e2e.test.ts`, rivage trouvé par le test) :

| Lieu | Constat (vu en capture) |
|---|---|
| Étretat, Biarritz, Nice, pointe du Raz | bon, sans réglage |
| Nazaré | bon ; liserés clairs au pied des rochers |
| Bora Bora | eau juste, plage et lagon du jeu mal raccordés |
| Copacabana, Reynisfjara | faux : murs du relief mondial, présents aussi mer proche éteinte |
| Pilat, Mont-Saint-Michel, Geiranger, Sydney | **non vus** : le test lisait la côte du lieu d'avant ; corrigé, pas rejoués |

**Lot suivant (MP8, le monde)** : murs du relief mondial, trait de côte OSM ou WorldCover, fonds EMODnet ou GEBCO, marée, puis le coût.

**Reste, par ordre d'intérêt** : 1. ~~l'accord de Sam sur Three.js~~ donné ; 2. le coût, puis kerr-mini ; 3. de vrais fonds (EMODnet, ou Litto3D
du SHOM) au lieu du profil ; 4. la cassure d'En-Vau (PROBLEMES) ; 5. marée, son, flotteurs ; 6. la marche tout en raster (Sam, 29 déc. : « à terme,
elle ne devra plus être tracée du tout ») : ici elle l'est au bord de la mer seulement.

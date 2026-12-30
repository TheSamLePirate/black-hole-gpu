# PLAN-MER-PROCHE-AAA — la mer d'Overclock.js près du rivage, au-dessus et sous l'eau

**État (29 décembre 2026)** : la mer est dans le jeu, sur la branche, avec le trait de côte et les fonds mesurés du monde entier (MP8). Three.js gardé (accord de Sam). Reste le coût (§5) et l'accord de Sam pour `main`. Ouvert à la demande de Sam (« beaucoup mieux que la mer du jeu », « tous les effets, vue sous l'eau »,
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
| MP8 | Trait de côte et fonds mesurés du monde entier | fait (ci-dessous) |
| MP9 | Réglages de la mer dans le panneau météo : état de la mer, sens de la houle, mer de près et sa qualité, vagues du large, vie en mer, remise à zéro | fait |
| MP10 | Marée : vraie, haute, basse ou sans ; estrans découverts et recouverts | fait (ci-dessous) ; coût non mesuré |
| MP11 | Ce qui flotte : bateaux, sillages, appareils posés sur l'eau, objets | navires et sillages faits (ci-dessous). **Après la fusion et après Edmunds** (Sam, 30 déc.) : bateaux au mouillage, appareils posés ou perdus en mer, une fois pour les deux mondes. **Pas de bouées** (Sam) |
| MP12 | Porte-avions dans la mer proche : flottaison, vague d'étrave, sillage | fait |
| MP13 | La nuit : Lune, faisceaux des phares, feux du rivage et des navires sur l'eau | fait : Lune, phares, ville, navires ; avions : non |
| MP14 | La météo : vent, pluie, brume, tempête, mêmes règles que le reste du jeu | fait ; la tempête à juger par Sam |
| MP15 | Le reflet des bateaux et des appareils suit l'eau : déformé et brisé par les vagues, étiré vers l'œil, perdu dans l'écume | fait (30 déc.) |
| MP16 | L'ombre des bateaux et des appareils sur la mer : coque, voiles, mâts, hélicoptère bas ; sur la surface, puis dans l'eau claire et sur le fond | fait (30 déc.) : surface, et fond en eau claire, vu d'au-dessus et de dessous |
| MP17 | Les polders : des champs secs, avec fossés, canaux et lacs, de près comme de haut | fait (30 déc.) ; hauteur réelle sous zéro : oui, en dernier, avec précaution (Sam, 30 déc., [étude](ETUDE-SOL-SOUS-LA-MER-2026-12-30.md)) |

MP10 à MP14 et les réglages : demande de Sam du 29 décembre 2026 (« en plus des marées et ce qui flotte, les phares, les bateaux, porte avions, la nuit, la meteo », « ajouter des reglages pour la mer […] peut etre dans le panneau météo »).

MP15 et MP16 : demande de Sam du 30 décembre 2026 (« les bateaux, leur reflections ne paraissent pas naturel (elles ne suivent pas l'eau). De plus il ne font pas d'ombre sur la mer »).

- **MP15** : l'eau d'Overclock reflète déjà la scène à l'écran avec la pente de ses vagues ; la copie retournée du jeu (`ship.wgsl mirrorVs`, un plan plat) s'y ajoutait. Elle n'est plus dessinée sous 700 m
  (`ship.ts imagedInSea`, `sea.near`) : un dessin de moins. **Limite** : ce qui sort de l'image par le haut n'est reflété que par son bord.
- **MP16** : passe `ship: shadow on the sea` (`seaShadowVs` : chaque sommet descendu le long du Soleil sur la mer au repos, dans une image r8 de la taille de la vue), lue par `sceneOutMain` sous chaque vague, huit lectures par
  pixel d'eau, seulement s'il y a un appareil à moins de 1 500 m et le Soleil à plus de 1,7°. L'ombre ôte les éclats du Soleil et garde le reflet du ciel ; l'eau garde 30 % de lumière au moins (`shadeLeft`, réglé à l'œil).
- **Sur le fond** : la profondeur d'eau de chaque pixel est celle que l'eau range déjà (`looks`) ; l'ombre y est décalée comme se plient le regard et le Soleil en entrant dans l'eau, et s'efface avec la profondeur
  (huit lectures de plus là où le fond se voit). Depuis dessous, elle se perd avec la distance.
- **Preuve** : e2e `near-boats` : sous l'ombre 0,84 de la lumière d'avant, à côté 1,00 ; copies plates 3 → 0 ; ensuite, avec celle du fond : 0,87 et 1,00 vu de 26 m, 0,79 sur le sable vu de dessous. **Coût** : non mesuré.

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
20 m d'eau à 50 m du cap, 28 à 200 m, 52 à 500 m ; notre profil d'alors 15, 38. Cavalière : 15,6 m à 200 m, 29 à 500 m ; notre sable y était trop plat. Depuis MP8, ce sont ces fonds qui sont lus.

**Tous les littoraux de France et du monde** (demande de Sam, 29 déc. ; `tests/e2e/near-sea-world.e2e.test.ts`, rivage trouvé par le test) :

| Lieu | Constat (vu en capture) |
|---|---|
| Étretat, Biarritz, Nice, pointe du Raz | bon, sans réglage |
| Nazaré | bon ; liserés clairs au pied des rochers (non revu depuis MP8) |
| Copacabana, Reynisfjara | **bon depuis MP8** : les murs ont disparu, la plage reprend sa pente ; à Reynisfjara, la bande de sable de la mer proche reste trop claire |
| Bora Bora | lagon à sa vraie profondeur (1 à 2 m) ; la plage porte la photo du lagon, bosselée |
| Sydney (Bondi), Pilat | bon |
| Mont-Saint-Michel | à sec : les grèves sont au-dessus du niveau moyen, et le jeu n'a pas de marée |
| Texel (polders) | mer juste ; **les champs sont secs depuis le 30 déc.**, avec leurs fossés et leurs canaux ([avant et après](progress/mer-proche/polders.jpg)) ; leur vraie hauteur sous zéro : [étude](ETUDE-SOL-SOUS-LA-MER-2026-12-30.md) |
| Geiranger | **non vu** : le point choisi est tenu trop haut par la falaise |

**MP8, le monde** (29 déc. 2026, `src/system/shore-relief.ts`) :

- **La cause des murs** : hors relevés nationaux, le relief est celui d'un radar. Il met 20 à 27 m de terre à 50–200 m au large de Copacabana (les
  immeubles du front de mer, étalés), 26 m devant Reynisfjara, et −206 m sur les îlots de Bora Bora. Rien dans les hauteurs ne le dit.
- **Le trait de côte** : celui d'OpenStreetMap, dans la tuile vectorielle que les rues lisent déjà. À la préparation de chaque tuile de relief (z ≥ 12),
  une fois pour tous les lecteurs : la mer passe sous l'eau, une terre noyée ressort, une plage reprend sa pente. Un relevé national garde ses hauteurs.
- **Les fonds** : EMODnet (115 m) en Europe et aux Antilles, la mosaïque de la NOAA ailleurs. La NOAA seule ne suffisait pas : elle met 57 m d'eau au
  Mont-Saint-Michel. EMODnet répond en 0,3 à 12 s, parfois 502 : rien ne l'attend, les tuiles sont reprises quand les fonds arrivent.
- **La mer proche** prend ces fonds dès 30 m du bord, son profil ne servant plus que tout près. Cap Nègre : 25 m à 200 m, 34 à 300, 50 à 500.
- **Un vieux défaut trouvé au passage** : quand le relief s'affinait, les dalles de l'eau et sa houle n'étaient jamais prévenues. Elles gardaient le relief du
  premier instant : 70 m de terre dans la baie de Cavalière, dessinés en banc de sable. Prouvé (18 % des cellules fausses à Sugiton, 0 sur 1 298 après) ;
  l'e2e l'exige (`bed.off`). Cinq lignes de l'eau vendorisée changent pour cela : `scripts/vendor-overclock.ts OURS`.

**Coût après MP8** (M1 Max, 29 déc., pression thermique « Heavy », temps GPU occupé, trois allers-retours, sans → avec) : bord 12,5 → 20,2 ms, 40 m
12,8 → 23,6, sous l'eau 12,4 → 16,4. Une heure plus tard, Mac plus chaud, les mêmes vues donnent 13,0 → 30,2, 15,5 → 35,4 et 11,4 → 24,6 : **la machine
fait plus varier le chiffre que le code**. La cible de +6 ms n'est tenue que sous l'eau, Mac tiède. Gagné : le sol du jeu n'est plus calculé sous l'eau
de la mer proche. Le reste est dans l'eau elle-même : simulation 2,3 ms, forme de l'eau 1,3 (bord) à 5,1 (40 m), lointain 1,0 à 1,4, écume 0,5 à 1,1.

**MP9, les réglages** (29 déc. 2026) : section « Mer » du panneau météo. Deux réglages nouveaux, `seaState` (selon la météo, calme, 0,6 m, 1,5 m, 3 m, 6 m) et
`seaFrom` (d'où vient la houle), lus par toute la mer du jeu, de près comme au large (`marine.ts pickedSea`). Une houle choisie change l'eau en 7 à 8 s au lieu
de 30. Vu à l'Almanarre : tempête de 6 m, mer plate. L'image de « tempête » au large et le vent qui va avec ne sont pas réglés ici : c'est MP14.

**MP10, la marée** (29 déc. 2026, `src/sea/tide.ts`, e2e `near-tide`, [Mont-Saint-Michel](progress/mer-proche/maree-montsaintmichel.jpg), [Saint-Malo](progress/mer-proche/maree-saintmalo.jpg)) :

- **D'où elle vient** : le niveau de la mer du modèle marin d'Open-Meteo, un mois d'heures par case de 0,25°, décomposé en huit ondes (M2, S2, N2, K1, O1, M4,
  MS4, M6) dont les vitesses sont connues. Elles donnent la marée de n'importe quelle date. Lu le 29 déc. : ±6 m au Mont-Saint-Michel, ±3 m à Brest, ±0,15 m à
  Hyères, ±0,1 m à Bora Bora ; écart restant de 3 à 41 cm, où se trouve la surcote de la météo, qui est laissée de côté, comme le niveau moyen.
- **Un seul niveau pour tous** : la table du géoïde des shaders porte la marée, et chaque hauteur lue dans le relief (`earthH`) compte depuis elle ; le sol de contact,
  les navires, le porte-avions, l'eau des hélicoptères et la mer proche lisent `seaTide()`. Les altitudes affichées restent au-dessus du niveau moyen.
- **Une terre sèche sur la carte** (polder, marais derrière sa dune) garde sa hauteur sous une mer haute. Un relief trop grossier pour connaître le fond reste de la mer.
- **La mer proche** lit sa côte par paliers de 0,5 m et monte entre deux ; un saut de plus d'un mètre refait l'eau, et la mer du jeu reste dessinée en attendant
  (c'était noir pendant plusieurs secondes, vu par Sam ; l'e2e l'interdit). Là où la marée dépasse 1 m, le fond est le relief lui-même, sans plage de synthèse.
- **EMODnet compte depuis les plus basses mers** : ses hauteurs étaient 6 à 7 m trop hautes au Mont. Ramenées au niveau moyen avec l'amplitude du lieu ; ses bancs émergent.
- **La photo aérienne prise à marée haute** met du vert ou du bleu sur le sable découvert : du sable mouillé à la place, là où la photo est couleur d'eau.

**MP11 à MP14, ce qui vit sur cette mer** (29 déc. 2026, e2e `near-life`, [navires](progress/mer-proche/navires.jpg), [temps et nuit](progress/mer-proche/meteo-nuit.jpg),
[un éclat de phare](progress/mer-proche/phare-eclat.jpg)) :

- **Un navire tient sur les vagues dessinées** : dix hauteurs d'eau sous sa coque donnent son assiette (`rideWaves`). Écart mesuré par l'e2e : 0,13 à 0,14 m en moyenne ; il
  refuse plus de 0,35. Un chalutier était avalé par sa propre vague d'étrave : la coque pousse désormais comme une coque, pas comme une boîte.
- **Étrave et sillage** : de l'écume dessinée par la passe finale pour les huit navires en route les plus proches (le solveur d'Overclock ne connaît que 64 m autour de l'œil).
- **La nuit** : chemin de Lune ; les reflets des phares suivent les vagues dessinées. Saint-Mathieu ne tournait pas : le jeu choisissait son feu fixe, de même portée que son éclat ; le feu
  tournant passe devant (19 phares au monde). La lampe et son reflet montent et redescendent avec le faisceau au lieu de s'allumer d'un coup (Sam, 29 déc.) : au plus
  2,3 % de l'éclat d'une image à l'autre, l'e2e refuse plus de 20 %.
- **La ville et les navires sur l'eau** (demande de Sam, 29 déc., [avant et après](progress/mer-proche/ville-nuit.jpg)) : tout ce qui brille dans l'image, lampadaires, fenêtres, quais, est relevé par direction autour
  de l'œil, puis chaque vague renvoie ce qu'elle voit de ce côté, avec la physique des phares. Aucun réglage d'intensité : les lampadaires du jeu valent 12 cd/m² sur un pixel à 3 km, à peu près
  ce que donnerait une vraie lampe de 1 000 cd. Sur l'eau sous la ville, la lumière est multipliée par 2,8 à 4,7 selon l'essai (e2e `near-life`, vue `night`), et par rien là où rien ne brille. Les feux d'un navire comptent
  pour ce que le règlement leur demande (94 cd en tête de mât, 12 aux côtés). Coût : 3 à 4 ms sur M1 Max chargé et chaud, à reprendre (§6, O7).
- **Le temps** : la sonde de lumière du jeu ignorait les nuages de la météo, l'eau d'une tempête était éclairée par un beau temps. Elle les a maintenant ; la mer proche
  accorde en plus son ciel à celui qui est montré, avec le dégradé d'un ciel couvert (trois fois plus clair au zénith). Pluie sur l'eau, brume entre l'œil et l'eau.
- **Coût** (M1 Max parti froid, « Nominal » au départ et « Heavy » à la fin, trois allers-retours, temps GPU occupé, sans → avec) : bord 10,7 → 25,2 ms, 40 m 13,0 → 27,9, sous l'eau 10,4 → 18,1.
  **La cible de +6 ms n'est pas tenue** (+7,7 à +14,9). Au bord : simulation 2,5, forme de l'eau 2,2, lointain 1,9, écume 1,3, dessins de Three 2,6, le reste sous 1 ms chacun.
- **La qualité « basse » ne change presque rien** : +5,7 à +12,8 ms contre +8,1 à +12,7 pour un réglage intermédiaire, même vue, Mac chaud ; les images se valent. Le coût est
  celui de l'image, pas de la simulation. Aucun réglage changé.
- **Un à-coup ôté** : le ciel reflété était refait toutes les 1,5 s, trente dessins, une dizaine de ms d'un coup. Il ne l'est plus que s'il a changé (4 % de lumière, un demi-degré de
  Soleil, 30 s) ; la lecture du sable passe de 2 560 à 640 points. L'image la plus lente vaut 1,12 fois la médiane au lieu de 1,45 (15 s au bord, avant 32,5 / 47,1 ms, après 37,2 / 41,5,
  Mac plus chaud).

**MP15, le son des vagues** (30 déc. 2026, [`AUDIO.md`](AUDIO.md) « Les sources », e2e `near-sound`) :

- **Chaque vague dessinée qui casse est une voix à sa place** : quatre au plus, les plus fortes ; sa hauteur donne son niveau et sa gravité, et le grondement part quand elle tombe, retardé du
  trajet du son (340 m/s). S'y ajoutent le bord de l'eau, le ressac de toute la côte et le clapot du large. Sous l'eau, rien au-dessus de 420 Hz ; le temps arrêté, le silence.
- **Deux défauts trouvés en l'écoutant, qui touchaient aussi l'image** : quand le relief s'affinait, les rouleaux restaient calculés sur l'ancien rivage pendant des minutes, ou disparaissaient.
  1. Un rivage affiné pendant son calcul était jeté à l'arrivée, et plus aucune vague ne cassait : il est gardé jusqu'au suivant (`tests/near-charts.test.ts`), et rien n'est annoncé pendant un calcul.
  2. Le nouveau rivage n'avait que 1,2 ms par image pour prévoir ce qui y casse (plus de 48 s d'attente à 10 images/s) : il a un tiers du temps d'image tant que celui qu'on montre est périmé.
- **Un rivage recalculé coûte 9,4 s de processeur** (5 s le carré de 6 km, 4,6 s celui de 768 m, mesuré hors du jeu sur M1 Max), dans un worker : une minute et plus quand le Mac est surchargé (§6, O12).
- **Mesuré** à l'Almanarre, houle de 1,6 m, vrai graphe audio (M1 Max, 30 déc., [les vues](progress/mer-proche/son-rouleaux.jpg)) : ce qui sort suit les vagues qui cassent à 0,76 sur le sable, 0,91 dans
  les rouleaux, 0,96 sous l'eau ; −42 dB à 90 m de haut, −33 dB au bord ; 7 à 9 vagues annoncées, aucune avant les deux corrections. Une lecture de la mer : moins de 0,05 ms, dix fois par seconde.
- **L'équilibre** : le ressac de fond couvrait les vagues (même niveau partout). Vagues relevées, ressac baissé ; `tests/sea-voice.test.ts` le garde.

**Reste, par ordre d'intérêt** : 1. ~~l'accord de Sam sur Three.js~~ donné ; 2. le coût, à mesurer Mac froid, puis kerr-mini ; 3. ~~de vrais fonds~~
faits ; mieux encore : Litto3D du SHOM (1 à 5 m) sur la France, préparé et servi par nous, ce qui ôterait aussi la dépendance à EMODnet ; 4. la cassure
d'En-Vau (à revoir depuis MP8) ; 5. ~~marée~~ et ~~son~~ faits, flotteurs ; 6. la marche tout en raster (Sam, 29 déc. : « à terme,
elle ne devra plus être tracée du tout ») : ici elle l'est au bord de la mer seulement.

## 6. Optimisations notées, pour plus tard

Décision de Sam, 29 décembre 2026 : « on fera les optimisations plus tard, mais on note tout ». Rien ici n'est commencé. Cible : +6 ms ; mesuré : +14,5 au bord, +14,9 à 40 m,
+7,7 sous l'eau (M1 Max, 900 × 506 internes, §5). « Au plus » : le coût entier du poste au bord de l'eau, qu'aucun lot ne peut dépasser.

| # | Piste | Au plus | Ce qu'on sait | Risque |
|---|---|---|---|---|
| O1 | Calculer l'eau moins finement que l'image, puis la remonter (forme, écume, reflet, grumeaux, dessins de Three) | 7 ms ; à trois quarts de côté, les pixels tombent à 56 %, soit 3 ms si tout suit | le niveau de qualité ne change presque rien : le coût est par pixel | écume et reflets plus doux ; bord de l'eau contre le sable ; à juger par Sam sur images |
| O2 | La simulation : moins de pas par seconde, ou arrêtée quand son carré de 64 m n'occupe presque rien de l'image (vue à 40 m) | 2,5 ms (1,8 à 40 m, 2,8 sous l'eau) | niveau bas : 1,4 | rouleaux saccadés |
| O3 | Le maillage du lointain (`far off`) : tuiles plus larges après 300 m | 1,9 ms | niveau bas : 1,75, donc peu de triangles en cause : à profiler | vagues découpées à l'horizon |
| O4 | Les dessins de Three, sans nom au profileur (« drawing n ») : les nommer, puis fondre le fond et la finition | 2,6 ms | fond et lit 0,5 à 1,2 ; surface 0,8 à 1,4 ; air et finition 0,7 à 1,0 | aucun sur l'image |
| O5 | Le jeu lui-même coûte plus cher quand cette mer est là : `earth lite (raster)` +1,5 à +2,7 ms, sa lumière +0,3 à +1,0 | 3 ms | non expliqué ; peut être un partage d'horodatages qui se chevauchent | — |
| O6 | Ce qui ne se voit pas : caustiques et rides sans Soleil ou en eau profonde, grumeaux sans écume | 1,2 ms | 0,5 ; 0,35 ; 0,35 | à-coup au retour |
| O7 | Un seul passage plein écran pour les reflets de nuit (`lighthouse glints`, `shore lights`), limité aux lignes sous l'horizon | 3 à 4 ms la nuit | `shore lights` : 3,0 à 3,9 ms (part propre, 1 200 × 675, Mac chargé et chaud), relevé 0,03 à 0,06 ; `lighthouse glints` non mesuré. Pistes : lignes sous l'horizon seulement, 9 cases au lieu de 13, moitié de la résolution au loin | reflets plus grossiers au loin |
| O8 | Relever les lumières du rivage une image sur trois | 0,06 ms : sans intérêt | l'anneau est gardé d'une image à l'autre | reflet en retard d'un navire rapide |
| O9 | La lecture du sable (0,6 ms toutes les 0,7 s) : toutes les 3 s une fois le sable connu | régularité seulement | déjà passée de 2 560 à 640 points | aucun |
| O10 | La sonde de lumière porte les nuages de la météo : son coût par temps couvert | non mesuré | — | — |
| O11 | Le module (≈ 849 Ko gzip), ses compilations et la première image au bord de l'eau : les faire en vol, avant le rivage | attente, pas cadence | aucune tâche longue vue à Saint-Malo ; première image non mesurée | — |
| O12 | Les vagues recourbées sur un relief affiné : ne refaire que le carré touché (le large ne change presque pas), et moins souvent pendant un chargement | 5 s de processeur sur 9,4 à chaque fois | mesuré hors du jeu ; dans un worker, aucune image retenue | rouleaux un peu décalés le temps du chargement |

**Comment mesurer** : Mac froid (`bun scripts/thermal.ts` : « Nominal »), allers-retours avec et sans à la suite, `prof.busyMs` ; jamais deux séries à des températures différentes.
kerr-mini fait foi pour la répartition par poste : rien n'y est encore mesuré. Déjà essayé, sans gain : les niveaux de qualité, un réglage intermédiaire (cellules de 25 cm).

## 7. Mesurer, puis optimiser, avant `main`

**Décision de Sam, 30 décembre 2026** : « il faudra mesurer et optimiser avant de fusionner ». Elle remplace « on fera les optimisations plus tard » (§6), dont la liste sert de réserve.

**La mesure** : `NEAR_AB=sea NEAR_COST=0 bun run e2e near-sea`. À chaque vue, mer allumée puis éteinte trois fois de suite, cadence libre ; temps d'une image, de la première finie par le GPU à la dernière, en **millions de cycles GPU par image** (temps × fréquence relevée au même moment) : un Mac chaud ralentit sa puce, pas son compte de cycles ; médiane et p95 entre deux images.
La part propre de chaque passe ne sert qu'à répartir : le GPU entame une image avant d'avoir fini la précédente, et une charge doublée s'y lisait triplée (30 déc.). Témoin négatif : `NEAR_AB=aa`, la mer contre elle-même. Témoins positifs : `dose1`, `dose2`, un calcul inutile qui doit se lire du simple au double ; des arrêts de 60 ms, que le p95 doit voir.

| Quand | Machine | Scènes | Ce qui juge |
|---|---|---|---|
| 30 déc., dès que le Mac est au repos | M1 Max, seul | Almanarre : bord, rouleaux, 40 m, sous l'eau | où passent les ms ; cible +6 ms |
| au « FIN mini », vers 4 h | kerr-mini, seul | les mêmes, puis le cap Nègre (roches) | la répartition par poste ; 30 images/s régulières, plancher 24 |
| après chaque lot | la machine du constat | la vue la plus chère, avant et après à la suite | le gain annoncé avant le lot |
| avant `main` | les deux | toutes, et la nuit (lumières sur l'eau) | cibles, images côte à côte, accord de Sam |

**Départ** (M1 Max, 30 déc. 00:55–01:06 UTC, `9991a94f8` + la sonde, « Heavy » tout du long, GPU 487 à 1 117 MHz, seul travail du Mac avec Ardia, Discord et WindowServer en fond ; bruit ±1,5 Mcycle ;
ms à la pleine vitesse de 1 296 MHz) :

| Vue | Mer éteinte | Mer allumée | Écart | En ms | Eau à 75 % |
|---|---|---|---|---|---|
| Bord | 15,0 | 32,7 | **+17,8** | +13,7 | −2,1 |
| Rouleaux, 34 m | 14,0 | 27,2 | **+13,3** | +10,2 | −1,9 |
| 40 m de haut | 18,3 | 34,0 | **+15,6** | +12,1 | −3,2 |
| Sous l'eau | 12,0 | 22,1 | **+10,1** | +7,8 | −1,8 |

La cible de +6 ms vaut 7,8 Mcycles : il manque 10,0 au bord, 7,8 à 40 m, 5,5 dans les rouleaux, 2,3 sous l'eau.

**Les lots, et ce que chacun peut rendre au plus** (part propre des passes au bord, Mcycles, un majorant puisque les images se chevauchent) :

| Lot | Au plus | Risque sur l'image |
|---|---|---|
| L1 — l'eau calculée sur une image plus petite | 44 % des passes par pixel (7,6) à 75 % : 3,3 ; 64 % à 60 % : 4,9 | éclats du Soleil plus gros |
| L2 — carré de simulation de 43 m au lieu de 64 | 56 % de l'eau en mouvement (3,0) : 1,7 | l'eau ne répond plus au-delà de 21 m |
| L3 — triangles du lointain un tiers plus larges | 44 % de `far off` (3,05) : 1,3 | petites vagues aplaties au loin |
| L4 — rides et caustiques une image sur deux | la moitié de 1,0 : 0,5 | aucun attendu ; sous 1 ms, à prendre pour la régularité seulement |

**Les trois lots réunis** (M1 Max, 30 déc. 01:36–01:47 UTC, provisoire jusqu'à kerr-mini ; ms à 1 296 MHz, ±1,2 ; avant les corrections ci-dessous, à remesurer) :

| Vue | Départ | Eau à 75 % | Eau à 60 % |
|---|---|---|---|
| Bord | +13,7 | +9,6 | +7,6 |
| 40 m de haut | +12,1 | +9,0 | +6,4 |
| Rouleaux | +10,2 | +6,3 | +5,4 |
| Sous l'eau | +7,8 | +4,4 | +3,7 |

**Mesure officielle** (M1 Max, 30 déc. 01:58–02:12 UTC, `ffba55c8a`, Mac calme, « Moderate » puis « Heavy », GPU 617 à 1 296 MHz, à pleine vitesse pour le bord ; ms à 1 296 MHz, ±1,2) ; entre parenthèses l'image entière :

| Vue | Départ | 100 % | **75 % (défaut)** | 60 % |
|---|---|---|---|---|
| Bord | +13,7 | +11,5 (24,1) | **+9,5 (22,1)** | +8,0 (20,1) |
| 40 m de haut | +12,1 | +10,2 (24,5) | **+7,9 (21,7)** | +6,0 (20,0) |
| Rouleaux | +10,2 | +7,9 (19,2) | **+6,5 (18,6)** | +6,6 (17,5) |
| Sous l'eau | +7,8 | +6,3 (16,2) | **+5,8 (15,0)** | +4,6 (14,3) |

La cible de +6 est tenue sous l'eau, à peu près dans les rouleaux ; il manque 2 ms à 40 m et 3,5 au bord. Le tableau précédent, pris avant les corrections, est périmé.


**kerr-mini** (M1, 30 déc. 03:12–03:23 UTC, `76ac97db0`, seul, plein écran 1 920 × 1 080, image interne 1 440 × 810, GPU 1 278 MHz constant ; run `20261230-041233-near-cost-75`) ; ms par image, vue immobile :

| Vue | Sans la mer proche | 100 % | **75 %** | 60 % |
|---|---|---|---|---|
| Bord | 55,3 | 109,7 | **86,8** (+31,6) | 81,8 (+26,6) |
| Rouleaux | 43,8 | 80,8 | **65,2** (+21,4) | 57,6 (+13,4) |
| 40 m de haut | 74,0 | non mesuré | **111,9** (+37,9) | 102,1 (+28,3) |
| Sous l'eau | 39,7 | 64,1 | **54,5** (+14,3) | 50,2 (+10,4) |

**En mouvement, au profil du joueur** (`near-cadence.js`, 75 %, régulateur de définition en marche, resté à 0,75 ; run `20261230-042423-near-cadence`) : bord 11,0 et 11,4 images/s avec, 18,1 et 18,3 sans ;
rouleaux 15,2 et 15,6 avec, 22,6 et 22,3 sans ; cap Nègre au ras des roches 15,9 et 16,2 avec, 20,7 et 20,6 sans, à 48 m 14,2 et 14,3 avec, 18,2 sans. **La cible de 30, plancher 24, n'est tenue ni avec, ni sans** : à ces endroits le jeu seul n'y est déjà pas. Sur cette classe de machine, la mer proche ne peut pas être allumée
par défaut en l'état ; proposition faite à Sam : « Non » par défaut sur ces machines.
**Décision de Sam, 30 décembre 2026 : « pour l'instant, j'accepte les couts, que overclock continue ».** Le réglage par défaut ne change pas ; les coûts, ici et sur M1 Max, sont acceptés
provisoirement : aucune cible n'est déclarée tenue. La part de chaque passe n'est pas lisible ici (images qui se chevauchent).

- **L2 et L3 sont dans le code** (`near-sea.ts NEAR_SEA_SIZES`, `tiles.js HALF`) : aucune perte vue au bord ni à 40 m, environ 1 Mcycle chacun sur sa passe, sous le bruit de l'image entière.
- **L1 est un réglage du joueur** (décision de Sam, 30 déc., sur images : `NEAR_SCALES=1,0.75,0.6 NEAR_FILM=1`) : « Résolution de l'eau », 60, 75 ou 100 %, 75 % par défaut, dans la mer du panneau météo
  (`nearSeaRes`). À 60 % les éclats du Soleil deviennent de gros points.
- **Agrandissement plus serré** (30 déc., `near-sea.ts crisp` = 1,6) : sous 100 %, un pixel de l'eau laisse sa place au suivant plus vite. Netteté par rapport à 100 %, à 75 % : 0,65 → 0,74 au bord, 0,57 → 0,65 à 40 m ;
  à 60 % : 0,59 → 0,65 et 0,47 → 0,52. À 3, plus net encore, mais les éclats prennent des bords droits. Regardé en mouvement (75 %, quatre secondes, au bord) : pas de scintillement en plus. Coût non mesuré (une multiplication
  par pixel). R4 (les éclats à pleine finesse) attend : moins de 1 ms à gagner, beaucoup de code.
- **Corrigé grâce à la revue** : sous TAAU l'eau était rendue au centre des pixels et rangée jusqu'à un demi-pixel à côté ; le ciel dégagé, marqué « eau », perdait son historique ; la mousse proche était
  dessinée deux fois même vue de haut ; la première mer préparait ses rouleaux pour l'instant 0 et s'affichait à l'instant 100 ; le carré réduit coupait la mer à 1,3 km (cases du large élargies).

**Pistes d'une revue du 30 décembre** (fil « Optimisation du rendu de la mer », lecture du code, rien de mesuré ; à prendre après L1 à L3, une par une) :

| # | Piste | Où | Quand cela sert |
|---|---|---|---|
| R1 | Sommets du lointain : rendre 0 avant tout calcul quand le carré est trop large pour porter une ride (niveau > 5, environ 8,8 m), et sortir tôt sur l'eau d'un seul tenant | `picture-wgsl.js waves_at`, `fields.js water_corner_at` | partout ; plafond : une part de `far off` |
| R2 | Le tri de l'écran en groupes de 8 × 8, et les listes en rangées de 32 ou 64 : une seule tuile en lance 256 aujourd'hui | `picture-wgsl.js sort`, `picture.js` | petites images |
| R3 | Une tuile devenue sèche garde son ancienne forme : vérifier la distance du voisin avant de la lire | `picture-wgsl.js heaped`, `wave_stands` | justesse au bord de l'eau |
| R4 | Les étincelles du Soleil calculées à la pleine finesse de l'image, sur l'eau seule | `glitter.js`, `sceneOutMain` | si elles grossissent encore à 60 % |
| R5 | Brume : une conversion d'angle au lieu de neuf, et le filtrage du matériel | `near-sea.wgsl sceneOutMain` | brume seulement |
| R6 | Reflets de nuit : une table par direction et distance, préparée une fois par image | `shore-lights.wgsl` | nuit ; complète O7 |
| R7 | Première mer : amorcer l'eau par tranches bornées, l'ancienne restant affichée (240 envois d'un coup aujourd'hui) | `water.js runAhead` | arrivée au bord de l'eau, pas la cadence |

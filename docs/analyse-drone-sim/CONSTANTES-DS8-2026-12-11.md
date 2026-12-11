> **Annexe de [PLAN-DRONE-SIM-AAA](../PLAN-DRONE-SIM-AAA.md), lot DS8 (familles « tiny whoop », « cinewhoop » et « longue
> portée 7″ »)** : recherche web datée du 11 décembre 2026 UTC. Elle sert aux trois préréglages sans marque du jeu. L'annexe
> cite les produits réels qui servent de sources ; le jeu ne porte aucun nom de marque (plan §6, §11.2 Q5).
> **Règle : aucune constante inventée.** Chaque valeur porte sa source et sa nature, comme dans
> [CONSTANTES-5POUCES](CONSTANTES-5POUCES-2026-12-10.md) et [CONSTANTES-PHOTO](CONSTANTES-PHOTO-2026-12-11.md) :
> - *constructeur* : fiche du fabricant, ou fiche d'un revendeur ou d'une base (fpv-db.com) qui la recopie, dite comme telle ;
> - *mesuré* : banc, article, base de données d'essais indépendante ;
> - *observé* : chiffre de vol d'un essai publié (revue), sans contrôle des conditions ;
> - *dérivé* : calculé ici à partir de lignes sourcées, calcul écrit ;
> - *ESTIMÉ* : hypothèse d'auteur, avec son raisonnement ; à remplacer.
>
> Aucun code n'a été modifié. Les calculs ont été faits en Python (scripts jetables, non commités) ; leurs formules sont
> écrites ici pour être refaits. Des préréglages Betaflight, on ne reprend que des noms de réglages et des nombres (GPL : aucun
> code recopié).

# Constantes physiques du tiny whoop, du cinewhoop et du 7″ longue portée

Les sources et leurs conditions :

- **Bancs des fabricants** : BetaFPV (moteur 0702 2026, recopié par fpv-db.com), T-Motor/T-Hobby (F1404, F1507, V2808, pages
  ligpower.com), EMAX et BrotherHobby (2808, recopiés par fpv-db.com). Ce sont des essais statiques **hélice libre, sans
  conduit**, sur alimentation ou batterie non précisée.
- **Revues d'Oscar Liang** (oscarliang.com) : masses pesées, temps de vol, gaz de stationnaire. *Observé* : vent, style et
  réglages du pilote non contrôlés.
- **UIUC Propeller Database** (volumes 1 et 2) : CT(J), CP(J) de petites hélices de substitution, à bas Reynolds.
- **LiPo Performance Database** (Google Sheet public, la source B1 de CONSTANTES-5POUCES) et **lygte-info.dk** (élément 21700).
- **Littérature des rotors carénés** : Martin & Tung (NASA/AFDD 2004), Hrishikeshavan et al. (JAHS 2011), Pereira (thèse UMD
  2008), Pickles et al. (Exp. Fluids 2023), Modak & Drew (arXiv 2026).
- **Betaflight** : dépôt [firmware-presets](https://github.com/betaflight/firmware-presets) (branche `master`, lu le 11 déc.)
  et sources du micrologiciel (`master`) pour les noms et le comportement des éléments OSD et les valeurs du retour GPS.
- **Conventions** (celles des deux annexes) : ω en rad/s, T = k_T ω², Q = k_Q ω² ; CT = T/(ρ n² D⁴), CP = P/(ρ n³ D⁵), n en tr/s,
  J = V/(n D) ; k_T = CT ρ D⁴/(2π)², k_Q = CP ρ D⁵/(2π)³ ; ρ₀ = 1,225 kg/m³ ; g = 9,80665 m/s² ; FM = CT^1,5/(CP √(π/2)).
  k_T d'un banc : moindres carrés T = k ω² passant par l'origine (méthode de P3). k_Q d'un banc : au plein gaz seulement
  (rapport cyclique ≈ 1), Q = K_t (I − I₀), K_t = 60/(2π KV) (méthode de P11 ; P12 dit pourquoi pas aux gaz partiels).

---

## 1. Tiny whoop 65 mm, 1S

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **W1** Whoop 65 mm de référence (Air65) | **17,25 g sans batterie** (« 17,2 g » dans le texte) ; moteurs 0702SE **23 000 KV** (Freestyle) ou 27 000 KV (Racing) ; hélices 31 mm tripales (HQ 31mm×3 Ultralight, GF 1219S-3 ; la revue les intervertit) ; batterie 1S LiHV 260 ou **300 mAh** ; gyro ICM-42688-P ; Meteor65 (même classe) 22,8 g, 0802SE 19 500 KV, GF 31 mm×3 | [Oscar Liang, Air65](https://oscarliang.com/betafpv-air65/) | constructeur (via revue) |
| **W2** Air65 en vol | vol « agressif » à 50–60 % des gaz : Freestyle **4:00** (260 mAh) / **4:30** (300 mAh) ; Racing 3:40 / 4:00 ; **stationnaire 35 %** (Freestyle) et 30 % (Racing), 300 mAh plein ; ralenti moteur conseillé **7 %** | idem | observé |
| **W3** Recoupement 75 mm (Meteor75 Pro) | 31,1 g sans batterie, **45,3 g** avec 1S 550 mAh ; 1102 22 000 KV ; 45 mm tripales ; empattement 80 mm ; caméra **réglable 20–30°** ; ~4 min dehors, ~5 min dedans ; gyro BMI270 | [Oscar Liang, Meteor75 Pro](https://oscarliang.com/betafpv-meteor75-pro-whoop-analog/) | constructeur, observé |
| **W4** Inclinaison caméra conseillée | « 10–15° … idéal pour les tiny whoops et les espaces confinés » | [Oscar Liang, camera angle](https://oscarliang.com/camera-angle/) | estimé (guide) |
| **W5** Banc 0702 « Freestyle » **25 000 KV**, hélice GF 1207-3P (31 mm, tripale), 1S, 3,93→3,88 V | gaz 20 / 30 / 40 / 50 / 60 / 70 / 80 / 90 / 100 % : courant 0,21 / 0,57 / 0,97 / 1,43 / 1,84 / 2,24 / 2,68 / 3,19 / **3,86 A** ; régime 12 534 / 20 705 / 27 855 / 33 787 / 38 905 / 43 233 / 47 380 / 51 113 / **54 755 tr/min** ; poussée 1,1 / 3,5 / 6,5 / 10,4 / 14,3 / 17,7 / 21,4 / 25,2 / **28,8 g** | [fpv-db, BetaFPV Freestyle 0702](https://fpv-db.com/motors/betafpv-freestyle-0702/) (recopie la fiche « Load Performance » de betafpv.com/products/0702-brushless-motors-2026) | constructeur (via base) |
| **W6** Même moteur | 1,5 g ; Ø9 × 11,95 mm ; arbre 1 mm ; 9N12P (`motor_poles = 12` des préréglages whoop, R4) | idem | constructeur (via base) |
| **W7** Happymodel RS0802 20 000 KV | KV à vide mesuré **20 395** ; **I₀ 0,46 A sous 2 V** ; 2,0 g ; GF 1610 bipale (40 mm), 3,7 V : 6,1 g à 0,5 A … 20,8 g à 2,0 A … **34,8 g à 3,74 A** | [fpv-db, RS0802](https://fpv-db.com/motors/happymodel-rs-0802/) (recopie happymodel.cn) | constructeur (via base) |
| **W8** Masse des hélices | HQ Ultralight 31MM×3 (1,22 × 1,0″) **0,27 g** ; HQ 40MM×2 0,2 g | fpv-db (W5, rubrique « Props in this motor's class ») | constructeur (via base) |
| **W9** Inertie mesurée d'un micro-quadrirotor (Crazyflie 2.0) | **Ixx 1,395·10⁻⁵ ; Iyy 1,436·10⁻⁵ ; Izz 2,173·10⁻⁵ kg·m²** ; bras 39,73 mm ; rayon rotor 23,13 mm ; masse « 0,27 kg » (coquille pour 0,027 ; 0,033 avec module UWB et marqueurs) ; coefficient de poussée 0,2025 | [Luis & Le Ny 2016, Table 2.3.1](https://arxiv.org/pdf/1608.05786) (d'après Förster, ETH 2015) | mesuré (via thèse ; masse de la mesure ambiguë) |

**Lecture.** Le banc W5 est le seul trouvé qui publie le régime d'un moteur de whoop ; les autres (W7, BetaFPV 0802SE)
n'ont que poussée et courant. Le préréglage prend donc ce moteur 25 000 KV et l'hélice de 31 mm, avec la masse de l'Air65 (W1,
moteurs 23 000 KV) : un écart de KV assumé, dit en §8.1.

---

## 2. Cinewhoop 3″, 4S

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **CW1** Cinewhoop 3″ de référence (CineLog30 V3) | SPEEDX2 **1404 3850 KV** ; hélices HQ DT76mm×3 V2 (carénées) ; FC/ESC F722 45 A AIO ; **192 g mesurés sans batterie** (187 annoncés) ; **249 g** avec 4S 550 mAh ; **286 g avec 4S 850 mAh** ; caméra DJI O4 Pro sur silentblocs (inclinaison non chiffrée) | [Oscar Liang, CineLog30 V3](https://oscarliang.com/geprc-cinelog30-v3/) | constructeur, mesuré (pesée de la revue) |
| **CW2** CineLog30 V3 en vol | **7 à 7:30 min** (4S 850) ; 11 min (4S 1500) ; **stationnaire ~23 %** (850), ~33 % (1500) ; fabricant : 8:10 (720 mAh, vol lent) ; « prop wash notable … en virages serrés ou plongeons, typique des cinewhoops » | idem | observé |
| **CW3** Empattement | **128 mm** | [Banggood, titre de la fiche CineLog30 V3](https://www.banggood.com/GEPRC-Cinelog30-V3-128mm-F7-4S-O4-Pro-or-WTFPV-Kit-Whoop-FPV-Racing-Drone-PNP-BNF-with-1404-3850KV-Motor-p-2028291.html) | revendeur (lu dans l'extrait de recherche) |
| **CW4** Moteur 1404 (T-Hobby F1404) | KV 2900 / **3800** / 4600 ; 9,34 g ; résistance 310 / **195** / 138 mΩ ; **I₀ 0,4 / 0,5 / 0,6 A sous 10 V** ; 19 A (60 s) et 304 W en 3800 KV | [ligpower, F1404](https://www.ligpower.com/product/f1404-kv3800-fpv-motor.html) | constructeur |
| **CW5** Moteur 1507 (T-Hobby F1507) | KV **2700** / **3800** ; 15,2 / 15 g ; résistance **131 / 81 mΩ** ; I₀ 0,6 / 0,9 A sous 5 V ; 22 / 23 A (60 s) ; 519 / 372 W | [ligpower, F1507](https://www.ligpower.com/product/f1507-kv2700-fpv-motor.html) | constructeur |
| **CW6** Banc F1507 + **GF3035 tripale** (76,2 mm, hélice libre) | 2700 KV, 6S, 50→100 % : 205,5 g à 29 496 tr/min (3,12 A, 23,40 V) … **687,1 g à 52 194 tr/min (14,24 A, 23,18 V)** ; 3800 KV, 4S : 172,8 g à 27 308 tr/min (4,35 A, 15,24 V) … **549,7 g à 46 701 tr/min (16,43 A, 15,15 V)** ; 11 paliers chacun | idem, tableaux « Test Data » | constructeur |
| **CW7** Banc F1404 3800 KV + HQ 3×3×3, 4S | 187 g à 19 767 tr/min (5,92 A) à 50 % … 301 g à 27 887 tr/min (19,40 A, 15,70 V) à 100 % | CW4 | constructeur, **non retenu** (incohérent, H9) |
| **CW8** Recoupement 3″ 6S (Talon Pro) | 1804 2450 KV ; HQ DT75MM×3 ; 233,5 g sans batterie, 425,6 g avec 6S 1100 ; 6–8 min ; stationnaire **36–38 %** ; pointe **100–110 km/h** ; **« yaw washout » en sortie de plongeon, « problème courant des whoops à conduits »** | [Oscar Liang, Talon Pro](https://oscarliang.com/hglrc-talon-pro-3inch-cinewhoop/) | observé |
| **CW9** Autres cinewhoops 2,5–3″ sur 4S 850 | stationnaire **23–28 %** ; 250–290 g avec O3 et 850 mAh (Bee25, CineApe25, Pavo20 Pro II, CineBot25) | revues Oscar Liang, p. ex. [Bee25](https://oscarliang.com/speedybee-bee25-cinewhoop/) | observé (lu dans l'extrait de recherche) |
| **CW10** Inclinaison caméra cinewhoop | **10–25°** | [RECHERCHE-SIMULATEURS §6](RECHERCHE-SIMULATEURS-2026-12-10.md) (GetFPV, forums) | estimé (guide) |

---

## 3. Longue portée 7″, 6S Li-ion

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **LR1** 7″ de référence (montage « 150 $ ») | cadre Mark4 7″ ; YSIDO **2806.5 1300 KV** ; Gemfan **7040 tripales** ; **473 g sans batterie** ; 6S Li-ion 3 600 mAh ; **18 min 40 s, 16,1 km parcourus, > 5 km de la maison** (vent ~12 km/h, atterri à 2,8 V/élément) ; 14 min 30 s, 13,05 km (vent ~27 km/h) ; « en croisière, le courant est en général **bien sous 15 A** » (réponse de l'auteur, fév. 2025) | [Oscar Liang, 7″ à 150 $](https://oscarliang.com/150-dollar-7inch-fpv-drone/) | observé |
| **LR2** Recoupement 7,5″ (MOZ7 V2) | 336 mm ; 2809 1450 KV ; HQ 7.5×3.7×3 ; **843 g mesurés sans batterie** ; 1 218 g (6S 2200 LiPo) ; **1 265 g (6S 4000 Li-ion 21700 6S1P)** ; 1 480 g (6S 6000 Li-ion 18650 6S2P) ; stationnaire ~30 % (6000), **26 %** (4000) ; **croisière optimale 60–70 km/h à ~35 % des gaz** ; pointe ~110 km/h ; < 16 min et > 15 km (6000, vent 15–20 mph) ; ~20 min (4000) ; GPS : 8 satellites en 1 min 10 s à froid | [Oscar Liang, MOZ7 V2](https://oscarliang.com/geprc-moz7-v2/) | mesuré (pesées), observé |
| **LR3** Recoupement 7,5″ (Chimera7 Pro V2) | 327 mm ; 2809 1250 KV ; 705–725 g sans batterie ; ~1 619 g avec 6S 8000 ; ~30 min de stationnaire annoncé ; 140 km/h annoncé | [iFlight, Chimera7 Pro V2](https://shop.iflight.com/Chimera7-Pro-V2-6S-HD-Pro1881) | constructeur (lu dans l'extrait de recherche) |
| **LR4** Cadre Mark4 7″ | empattement **295 mm** ; 121 g | [hobbyrc, GEPRC Mark4 7″](https://www.hobbyrc.co.uk/geprc-mark4-7-frame-2) | constructeur via revendeur (extrait de recherche) |
| **LR5** Moteur 2808 1300 KV (T-Motor V2808) | **61,1 g** avec câble ; 12N14P ; **I₀ 1,19 A sous 10 V** ; 1 511,9 W, 62,4 A (10 s) | [ligpower, V2808](https://www.ligpower.com/product/v2808-kv1500-fpv-motor.html) | constructeur |
| **LR6** Banc V2808 1300 KV + **GF 7040-3** | 20 / 40 / 60 / 80 / 100 % : 25,2 / 25,1 / 25,0 / 24,8 / **24,5 V** ; 2,0 / 6,5 / 13,4 / 27,9 / **47,4 A** ; 7 976 / 12 281 / 15 926 / 19 724 / **23 322 tr/min** ; 180,5 / 600,9 / 1 075,3 / 1 807,7 / **2 466,8 g** ; 3,53 / 3,67 / 3,22 / 2,62 / 2,13 g/W | idem | constructeur |
| **LR7** Résistance du V2808 1300 KV | « 61 », sans unité (supposée mΩ) | [RaceDayQuads, V2808 1300KV](https://www.racedayquads.com/products/t-motor-v2808-1300kv-motor) | revendeur (extrait de recherche) |
| **LR8** Recoupement EMAX E3/ECO III 2808 1300 KV + AVIA 7035-3, 6S | 53,6 g (sans fil) ; **56 mΩ** ; 300 g à 9 140 tr/min (2,16 A) … 2 010 g à 23 590 tr/min (26,3 A) ; 2 340 g à 100 % (33,8 A) | [fpv-db, EMAX E3 2808](https://fpv-db.com/motors/emax-e3-series-2808/) | constructeur (via base) |
| **LR9** Recoupement BrotherHobby Avenger 2808 1500 KV + HQ 7×3.5×3, 6S | 48 mΩ ; I₀ 1,69 A sous 10 V ; 420 g à 10 211 tr/min (3,2 A) … 2 296 g à 22 117 tr/min (40,8 A) | [fpv-db, Avenger 2808](https://fpv-db.com/motors/brotherhobby-avenger-2808/) | constructeur (via base) |
| **LR10** Essai communautaire 2808 1300 KV + Gemfan 7042 **bipale** | 530 g à 14 533 tr/min, 17,42 A, 23,39 V (gaz 1 700 µs) ; composants non renseignés | [Tyto, test xmre](https://database.tytorobotics.com/tests/xmre/tmotor-f90-1300kv-with-gemfan-7042x2) (traces lues dans la page) | mesuré (communauté ; recoupement seulement) |

---

## 4. Hélices : coefficients

### 4.1 Tirés des bancs (hélice libre)

| Grandeur | Valeur | Origine | Nature |
|---|---|---|---|
| **H1** Whoop, GF 1207-3P, D = 0,031 m | k_T = **8,510·10⁻⁹ N/(rad/s)²** (paliers 30–100 % de W5 ; par palier 7,3 → 8,6·10⁻⁹, en hausse avec le régime) ⇒ **CT₀ 0,297** ; k_Q = K_t (3,86 − 0,46)/ω₁₀₀² = 3,8197·10⁻⁴ · 3,40 / 5 734² = **3,950·10⁻¹¹** ⇒ **CP₀ 0,279** ; Q/T 0,0046 m ; FM 0,46 | W5, W7 (I₀ d'un 0802, faute de celui du 0702) | dérivé |
| **H2** Cinewhoop, GF3035 tripale, D = 0,0762 m | k_T = **2,210·10⁻⁷** (12 paliers des deux bobinages, 2,07 → 2,26·10⁻⁷) ⇒ **CT₀ 0,211** ; k_Q (3800 KV, 100 %) = 2,513·10⁻³ · (16,43 − 0,9) / 4 890,5² = **1,632·10⁻⁹** ⇒ **CP₀ 0,129** (le 2700 KV donne 0,127) ; Q/T 0,0074 m ; FM 0,60 | CW5, CW6 | dérivé |
| **H3** Longue portée, GF 7040-3, D = 0,1778 m | k_T = **4,020·10⁻⁶** (5 paliers de LR6 ; par palier 2,54 / 3,56 / 3,79 / 4,16 / 4,06·10⁻⁶) ⇒ **CT₀ 0,130** ; k_Q = 7,3456·10⁻³ · (47,4 − 1,19) / 2 442,3² = **5,691·10⁻⁸** ⇒ **CP₀ 0,0649** ; Q/T 0,0142 m ; FM 0,57 | LR5, LR6 | dérivé |
| **H4** Recoupements 7″ | EMAX 7035-3 : k_T 3,21–3,29·10⁻⁶, **constant** de 300 à 2 010 g (CT 0,105) ; HQ 7×3.5×3 : 3,6–4,35·10⁻⁶ ; Gemfan 7042 bipale (LR10) : 2,1·10⁻⁶ (CT 0,067) | LR8, LR9, LR10 | dérivé |
| **H5** Fermeture des bancs (R_eff de M20) | whoop : (3,88 − 54 755/25 000)/3,86 = **0,438 Ω** ; cinewhoop F1507 3800 KV : (15,15 − 46 701/3 800)/16,43 = 0,174 Ω (moteur seul 0,081, CW5) ; 7″ : (24,5 − 23 322/1 300)/47,4 = **0,138 Ω** (moteur seul 0,056–0,061, LR7, LR8) | W5, CW6, LR6 | dérivé |

### 4.2 Forme CT(J), CP(J) : substituts UIUC

Ajustement CT/CT₀ = 1 + a J + b J², CP/CP₀ = 1 + c J + d J² (moindres carrés passant par 1 en J = 0 ; CT₀, CP₀ : moyenne des
trois régimes statiques les plus hauts), comme en CONSTANTES-PHOTO §4.

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **H6** GWS DD 3×2 (P/D 0,67) ; pour le whoop (GF 1207 : P/D ≈ 0,58) | statique ≤ 18 937 tr/min : CT₀ 0,1377, CP₀ 0,0689, FM 0,59 ; **a −0,8300, b −1,0377** (résidu 0,020) ; **c −0,3057, d −1,0934** (0,013) ; poussée nulle **J ≈ 0,66** (mesurée entre 0,640 et 0,663) | [gwsdd_3x2_static_0392rd](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_3x2_static_0392rd.txt), [_0397rd_19047](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_3x2_0397rd_19047.txt), [_0398rd_19073](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_3x2_0398rd_19073.txt) | mesuré ; ajustement dérivé |
| **H7** GWS DD 3×3 (P/D 1,0) ; pour le cinewhoop (GF3035 : P/D 1,17) | CT₀ 0,1954, CP₀ 0,1412, FM 0,49 ; **a −0,3560, b −0,8237** (0,012) ; **c −0,3230, d −0,5612** (0,022) ; poussée nulle extrapolée **J ≈ 0,91** (données jusqu'à 0,59 seulement) | [gwsdd_3x3_static_0401rd](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_3x3_static_0401rd.txt), [_0407rd_15063](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_3x3_0407rd_15063.txt) | mesuré ; dérivé |
| **H8** Master Airscrew GF 7×4 (P/D 0,57, celui de la 7040) ; pour le 7″ | CT₀ 0,0872, CP₀ 0,0393, FM 0,52 ; **a −0,7899, b −1,1633** (0,047) ; **c +0,6019, d −2,4885** (0,039) ; poussée nulle **J ≈ 0,65** (mesurée à 0,654) | [magf_7x4_static_2911cm](https://m-selig.ae.illinois.edu/props/volume-1/data/magf_7x4_static_2911cm.txt), [_2915cm_6998](https://m-selig.ae.illinois.edu/props/volume-1/data/magf_7x4_2915cm_6998.txt), [_2914cm_6020](https://m-selig.ae.illinois.edu/props/volume-1/data/magf_7x4_2914cm_6020.txt) | mesuré ; dérivé |
| **H9** Pourquoi CW7 n'est pas retenu | au plein gaz, f.c.é.m. + R I = 27 887/3 800 + 19,40 · 0,195 = **11,1 V pour 15,70 V** fournis (29 % d'écart ; F1507 : 13,6 V pour 15,15 V) ; CT apparent 0,41 à 50 %, poussée qui sature au-delà de 80 % | CW4, CW7 | dérivé |
| **H10** Le régime des moteurs 9N12P | **hypothèse non vérifiée** : un tachymètre réglé sur 14 pôles lirait 6/7 du régime d'un moteur à 12 pôles ; les CT de H1 et CW7 baisseraient alors de (6/7)² = 0,73 (H1 : 0,297 → 0,217, l'ordre d'une tripale de 3 pales dérivée de la bipale Crazyflie, H11). Les bancs 12N14P (CW6, LR6) n'y sont pas exposés | W5, W6, CW4 | ESTIMÉ (à vérifier) |
| **H11** Crazyflie 45 mm, bipale (statique) | CT₀ 0,157, CP₀ 0,104, FM 0,48 (UIUC) ; 0,2025 dans W9 (autre convention, installé) | [cfnq_45t1_static_1320rd](https://m-selig.ae.illinois.edu/props/volume-2/data/cfnq_45t1_static_1320rd.txt) ; W9 | mesuré |

**Lecture.** Les trois CT₀ retenus sont mesurés **hélice libre** : aucun banc carené n'a été trouvé (§6). Le 7″ a le CT le
plus faible aux bas régimes (CT 0,082 à 20 %, 0,13 au-dessus de 60 %) : le stationnaire d'un 7″ est justement à ce bas régime
(§9, point 6).

---

## 5. Batteries

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **B1** 1S 300 mAh (NewBeeDrone Nitro Nectar Gold, 4 échantillons) | **8 g** ; 312 / 301 / 305 / 307 mAh mesurés (moyenne **306**) ; **51,8 / 53,2 / 52,9 / 53,1 mΩ** (moyenne **52,7**) ; 3:07–3:52 à 12 C | [LiPo Performance Database](https://docs.google.com/spreadsheets/d/10-0JsOiuIFB6GCJF4rX_foSdA9Cx5UnjYR3UlZa7gA4) (export CSV du 11 déc.) | mesuré (communauté) |
| **B2** Autres 1S | Happymodel 300 HV : 7 g, 327 mAh, 66,4 mΩ ; RDQ 300 HV : 8 g, 266–284 mAh, 74,9–75,9 mΩ ; RDQ 450 HV : 13 g, 427 mAh, 39,3 mΩ ; Auline 450 : 12,9 g, 498 mAh, 41,4 mΩ ; XILO 550 HV : 14 g, 527 mAh, 38,2 mΩ | idem | mesuré (communauté) |
| **B3** 4S 850 mAh | RDQ 75C : 103 g, 806 mAh, **7,08 mΩ**/élément ; Lumenier N2O 120C : 114 g, 853 mAh, 6,98 ; Auline : 98,9 g, 864 mAh, 6,24 (moyennes **841 mAh, 6,77 mΩ**) | idem | mesuré (communauté) |
| **B4** Pack 4S 850 de CW1 | 286 − 192 = **94 g** | CW1 | dérivé |
| **B5** Élément Li-ion 21700 Molicel P42A, essai indépendant | **66,5 g** ; capacité à 0,2 / 0,5 / 1 / 2 / 3 / **5 A** : 4,031 / 4,009 / 3,990 / 3,962 / 3,943 / **3,924 Ah** ; énergie 14,90 → 14,20 Wh ; **résistance interne calculée 0,02 Ω** ; courbes jusqu'à 30 A | [lygte-info, P42A](https://lygte-info.dk/review/batteries2012/Molicel%20INR21700-P42A%204200mAh%20(Gray)%20UK.html), tableau « info » et figure « Discharge, capacity » | mesuré |
| **B6** P42A, courbe à 0,2 A (≈ tension à vide) | (état de charge %, V) : (100, 4,16) ; (95, 4,09) ; (90, 4,07) ; (85, 4,06) ; (80, 4,02) ; (75, 3,96) ; (70, 3,91) ; (65, 3,87) ; (60, 3,82) ; (55, 3,77) ; (50, 3,73) ; (45, 3,68) ; (40, 3,65) ; (35, 3,61) ; (30, 3,57) ; (25, 3,51) ; (21, 3,46) ; (16, 3,42) ; (11, 3,32) ; (8, 3,24) ; (6, 3,15) ; (3, 3,05) ; (0, 2,80) | B5, figure numérisée au pixel (axes calibrés sur la grille ; ±0,01 V) | dérivé d'une mesure |
| **B7** Élément Molicel P45B, fiche | 4,5 Ah typ., **4,35 Ah min.** ; 3,6 V ; 2,5 V en fin de décharge ; **45 A continus** ; résistance ≤ 8 mΩ (1 kHz, à l'expédition) ; **70,0 g max.** ; Ø21,40 × 70,00 mm | [Molicel, INR21700P45B-01 v0.2](https://www.kronium.cz/uploads/p45b-datasheet.pdf) §2.4, §4 | constructeur |
| **B8** P45B, impédances typiques | AC (30 %) 7 mΩ ; **DC (50 %, 10 A/1 s) 15 mΩ** | [fiche produit Molicel (copie imrbatteries)](https://www.imrbatteries.com/content/molicel_p45b.pdf) | constructeur (lu dans l'extrait de recherche ; le PDF répond 404 au téléchargement) |
| **B9** Pack 6S1P 21700 « 4000 mAh » | 1 265 − 843 = **422 g** (LR2) ; avec 6 × 66,5 g (B5) : 23 g de câblage, gaine et XT60 | LR2, B5 | dérivé |
| **B10** Tension à vide d'un élément LiHV (4,35 V) selon la charge | **non trouvée** | — | à établir |

---

## 6. Le conduit (whoop, cinewhoop)

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **D1** Limite de la quantité de mouvement | rotor caréné à diffuseur droit (σ_D = 1) : **T_caréné/T_libre = 2^(1/3) = 1,26 à puissance égale** ; part idéale du conduit dans la poussée 0,5 | [Hrishikeshavan, Sirohi, Tishchenko, Chopra, JAHS 56 (2011)](https://sites.utexas.edu/sirohi/files/2017/07/015_hrishikeshavan11_jahs.pdf), texte avant l'éq. 11 | théorie |
| **D2** Rotor de MAV caréné, mesuré | **+40 % de charge de puissance** (poussée/puissance) à 2,45 N ; part du conduit **0,3–0,4** (idéal 0,5 : pertes de bout, frottement) ; jeu en bout ≈ **0,015 R** (« plus faible, interférence ») ; à 15 W, +70 g de poussée pour un conduit de 41 g | idem, résumé, Fig. 13–14, conclusions | mesuré |
| **D3** Rotors carénés de 16 cm (17 maquettes) | jusqu'à **+94 % de poussée à puissance égale**, FM max **+75 %** ; meilleur jeu en bout testé **0,1 % de D** ; « jeu < 0,012 R nécessaire » | [Pereira, thèse UMD 2008](https://drum.lib.umd.edu/handle/1903/8752) (résumé) ; [page du projet](https://inderjitchopra.umd.edu/?p=127) ; D1 cite sa conclusion | mesuré (résumés lus ; le PDF n'a pas pu être téléchargé) |
| **D4** Rotor caréné de 10″ en soufflerie, effet du jeu | à 9 000 tr/min, CT total/CT libre ≈ **1,36 (jeu 1 % R)**, **1,30 (2 % R)**, **1,23 (4 % R)** ; conduit ≈ **38 %** de la poussée du rotor libre au jeu de 1 % R ; FM **0,67 (1 % R) → 0,52 (2 %) → 0,47 (4,3 %)**, rotor libre 0,44 | [Martin & Tung, NASA/AFDD 2004](https://rotorcraft.arc.nasa.gov/Publications/files/Martin_2004.pdf), Fig. 6 et 8 (lues sur la figure, ±0,0005 en CT) ; texte p. 3 | mesuré |
| **D5** Même essai, **bas régime** | sous ~**3 500 tr/min** (vitesse en bout ≈ 46 m/s, R = 0,126 m), les pertes visqueuses internes l'emportent : **le conduit donne une déportance nette** par rapport au rotor libre ; « résultat très important pour les micro-drones encore plus petits » | idem, Fig. 6, conclusion 1 | mesuré |
| **D6** Vent de travers, translation | moment de **cabré** (côté au vent qui se lève) croissant avec μ = V/ΩR jusqu'à **μ ≈ 0,13** (instabilité « sévère » pour ces engins) ; une lèvre plus vive le réduit au prix du stationnaire ; **traînée du conduit en translation : non relevée** (aucun chiffre lisible) | idem, Fig. 12–13 | mesuré (forme) ; à établir (traînée) |
| **D7** Petite hélice carenée en translation | le conduit limite la contraction du sillage (sortie/disque ≈ 1,04) ; la poussée baisse aux grands J, en partie par un débit moindre | [Serrano, U. Alberta](https://era.library.ualberta.ca/items/6b2fbd37-b8f7-48aa-9907-e76cb5952bc4) | mesuré (lu dans l'extrait de recherche) |
| **D8** Anneau tourbillonnaire d'un rotor caréné | rotor de 0,1778 m, jeu ≈ 1 mm, 3 980 tr/min : « les rotors carénés entrent dans le VRS **comme les rotors libres** », le conduit **retarde peut-être légèrement** son début ; écoulement très instationnaire, recirculation lâchée de façon apériodique | [Pickles et al., Exp. Fluids 64:69 (2023)](https://eprints.gla.ac.uk/293876/1/293876.pdf), résumé et §4 | mesuré (PIV, LDA ; pas de poussée mesurée) |
| **D9** Conduit de Crazyflie (47 mm) | poussée hors effet de sol « comparable » au drone nu ; ~3 fois plus de force **près du sol**, creux d'aspiration (« suckdown ») aux hauteurs intermédiaires ; **−30 % d'autonomie en vol libre** (+15,8 g) | [Modak & Drew, arXiv 2608.06707](https://arxiv.org/pdf/2608.06707) | mesuré (conduit à tuyère, pas un conduit de whoop) |
| **D10** Hélice de 2″ carénée, essai amateur | 248 g contre 200 g hélice libre (**×1,24**), GF2020-4 ; gaz et jeu non précisés | [r/diydrones, « A small shrouded propeller experiment »](https://www.reddit.com/r/diydrones/comments/pt3bvg/a_small_shrouded_propeller_experiment/) | observé |
| **D11** Propwash des whoops carénés | « yaw washout » en sortie de plongeon (CW8) ; propwash « notable » en virages serrés (CW2) | CW2, CW8 | observé |
| **D12** Jeu en bout des conduits de whoop et de cinewhoop du commerce | **non publié** | — | à établir |

**Lecture.**

- **Le gain d'un conduit dépend du jeu et du nombre de Reynolds.** À l'échelle de 10–25 cm et aux bons régimes : ×1,23 à
  ×1,36 en poussée au même régime selon le jeu (D4), +40 % de charge de puissance (D2), jusqu'à ×1,94 à puissance égale avec un jeu de 0,1 % de D (D3) ; borne idéale
  ×1,26 à puissance égale (D1). Sous une vitesse en bout de ~46 m/s, le conduit de D5 coûte de la poussée.
- **Le whoop du jeu est à cette frontière** : vitesse en bout 42 m/s au stationnaire (§8.1), Reynolds de pale ~6·10³ (corde
  ESTIMÉE 0,2 R) ; le cinewhoop à 68 m/s, Reynolds ~2,6·10⁴. Leurs jeux sont inconnus (D12). Seul D10 (×1,24, 2″) touche
  cette échelle, sans conditions.
- **Retenu : κ_conduit = 1,0** (poussée au même régime, whoop et cinewhoop), **ESTIMÉ**, bornes sourcées **0,9–1,25** ; les
  k_T de §4 sont ceux d'hélices libres. Le contrôle §9 point 1 ne demande aucun gain pour fermer le stationnaire observé du
  whoop. À remplacer par un banc : même moteur, même hélice, avec et sans conduit (§10).
- **Branchement dans `air.ts`** (pour DS8, pas fait ici) : κ_conduit multiplie la poussée de chaque rotor comme les trois
  facteurs actuels ; sa décroissance avec μ (D6, D7) et le moment de cabré (D6) restent à établir ; l'anneau tourbillonnaire
  garde la fenêtre de Johnson (D8 : pas de différence chiffrée) ; l'effet de sol d'un conduit n'est pas celui de Kan (D9 : creux
  d'aspiration) : à établir.

---

## 7. Betaflight : réglages publiés par famille, OSD de retour

Les préréglages sont lus dans [betaflight/firmware-presets](https://github.com/betaflight/firmware-presets) (`master`). Rates
« Actual » : centre = `rc_rate` × 10 °/s, maximum = `srate` × 10 °/s, expo = `expo`/100 ([RECHERCHE-SIMULATEURS §4](RECHERCHE-SIMULATEURS-2026-12-10.md)).

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **R1** Rates par défaut (Actual) | **70 / 670 / 0** ; `thr_mid` 0,50 ; `thr_expo` 0 | RECHERCHE-SIMULATEURS §4 (`controlrate_profile.c`) | constructeur |
| **R2** Rates d'auteur | **tiny whoop** roulis/tangage **250 / 1 100 / 0,55**, lacet 300 / 900 / 0,55 ; « cinématique » 50–150 / 600–800 / 0,6–0,8 ; aucune ligne longue portée ; `thr_mid` = gaz de **croisière** (exemple 0,28 pour un whoop qui plane vers 20 %) ; **`thr_expo` 0,6–0,65 pour les whoops** (0,8 débutants) | [Oscar Liang, rates](https://oscarliang.com/rates/) | estimé (guide) |
| **R3** Whoop 75 mm d'usine (Air75, 4.5) | rates par défaut (R1) ; **`thr_mid` 65, `thr_expo` 35** ; **`dshot_idle_value` 600 (6 %)** ; `motor_poles` 12 ; `tpa_rate` 75 à 1 250 | [presets/4.5/bnf/betafpv_air75.txt](https://github.com/betaflight/firmware-presets/blob/master/presets/4.5/bnf/betafpv_air75.txt) | constructeur (diff d'usine) |
| **R4** Whoops 1S/2S, réglages de tuneurs (2025.12) | UAV Tech « Whoop » : `dyn_idle_min_rpm` 40 (4 000 tr/min) ; option rates « whoop » : lacet 100 / 600 / 0,25, **`thr_mid` 45, `thr_expo` 50** ; Karate « race whoop 65 mm » : `dyn_idle_min_rpm` **120** (whoops de 15–18 g) ou **150** (18 g et plus), `thr_mid` 30 ou 45 avec **`thr_expo` 65**, `vbat_sag_compensation` 100, option « nouveau crash flip » `crashflip_rate` 30 | [UAV_tech_Whoop](https://github.com/betaflight/firmware-presets/blob/master/presets/2025.12/tune/uav_tech/UAV_tech_Whoop.txt), [UAV_tech rates](https://github.com/betaflight/firmware-presets/blob/master/presets/2025.12/rates/UAV_tech.txt), [karate_whoop_2025](https://github.com/betaflight/firmware-presets/blob/master/presets/2025.12/tune/karate/karate_whoop_2025.txt) | estimé (tuneurs publiés) |
| **R5** Cinewhoop d'usine (CineLog30 V3, 4.5) | rates **70 / 670 / 0** ; `thr_mid` 50, `thr_expo` 0 ; `dyn_idle_start_increase` 20 ; `thrust_linear` 40 ; `motor_poles` 12 ; filtre gyro 375–750 Hz | [presets/4.5/bnf/GEPRC_Cinelog30V3.txt](https://github.com/betaflight/firmware-presets/blob/master/presets/4.5/bnf/GEPRC_Cinelog30V3.txt) | constructeur (diff d'usine) |
| **R6** Cinewhoop, tuneur | UAV Tech « Cinewhoop » : `dyn_idle_min_rpm` 35 ; `thrust_linear` 0/20/40 selon l'option ; `vbat_sag_compensation` 100 ; option rates « Cinematic/HD » : expo 0,70, maximum 1 000 | [UAV_tech_Cinewhoop](https://github.com/betaflight/firmware-presets/blob/master/presets/2025.12/tune/uav_tech/UAV_tech_Cinewhoop.txt), R4 | estimé (tuneur) |
| **R7** 6–7″ (750–1 000 g), tuneurs | UAV Tech 6–7″ : `dyn_idle_min_rpm` 35 ; SupaflyFPV 7″ : `dyn_idle_min_rpm` 30, `tpa_rate` 70 à 1 250, trois jeux de rates : **20 / 800 / 0,40** (lacet 20 / 600), 30 / 1 050 / 0,35 (lacet 30 / 900), **250 / 1 080 / 0,45** (lacet 250 / 880) | [UAV_tech_6-7in](https://github.com/betaflight/firmware-presets/blob/master/presets/2025.12/tune/uav_tech/UAV_tech_6-7in.txt), [SupaflyFPV 7″](https://github.com/betaflight/firmware-presets/blob/master/presets/2025.12/tune/supafly_fpv/SupaflyFPV_Freestyle_7_Inch_EasyTune.txt) | estimé (tuneurs) |
| **O1** Élément OSD « direction de la maison » (`OSD_HOME_DIR`, CLI `osd_home_dir_pos`) | une flèche parmi **16 directions** = relèvement de la maison − lacet du drone ; symbole « au-dessus de la maison » à distance nulle ; tiret sans fix GPS ou sans maison | Betaflight `master`, [osd_elements.c](https://github.com/betaflight/betaflight/blob/master/src/main/osd/osd_elements.c) (`osdElementGpsHomeDirection`), [settings.c](https://github.com/betaflight/betaflight/blob/master/src/main/cli/settings.c) | constructeur (comportement lu) |
| **O2** Élément OSD « distance de la maison » (`OSD_HOME_DIST`, CLI `osd_home_dist_pos`) | distance précédée du symbole de la maison ; symbole + tiret sans fix ; **clignote, armé, au-delà de `osd_distance_alarm`** | idem (`osdElementGpsHomeDistance`, alarmes) | constructeur |
| **O3** Statistiques de fin de vol | « MAX DISTANCE », « FLIGHT DISTANCE », « TOTAL DISTANCE », « MAX SPEED » | [osd.c](https://github.com/betaflight/betaflight/blob/master/src/main/osd/osd.c) | constructeur |
| **O4** Retour GPS (multirotor), valeurs par défaut | distance mini de départ **15 m** ; montée initiale 10 m ; **altitude de retour 30 m** ; **vitesse sol 7,5 m/s** ; montée 7,5 m/s ; descente dès **20 m** de la maison, à 1,5 m/s mini ; **8 satellites** mini | [pg/gps_rescue_multirotor.c](https://github.com/betaflight/betaflight/blob/master/src/main/pg/gps_rescue_multirotor.c) | constructeur |
| **O5** Retour GPS sur un 7″ du commerce | livré réglé ; « revoir l'altitude de retour, la vitesse sol, le gaz de stationnaire » | LR2 | observé |

---

## 8. Jeux dérivés pour l'`Airframe` du jeu

Chaque nombre renvoie à sa ligne ; « ESTIMÉ » est dit. ρ = 1,225. Rotors : `quadX(diagonale, 0)` (hauteur au-dessus du centre
de masse non sourcée : 0, comme le 5″). `prop.reverse` 0,5 : l'ESTIMÉ du 5″, faute de mieux (aucune mesure d'hélice inversée pour ces classes ; le turtle du whoop : R4, `crashflip_rate`).
`motor.accelMax`/`decelMax` : **0, à établir** (aucune mesure d'ESC de ces classes). `imu` : la puce ICM-42688-P (W1, LR2 ; non
dite pour CW1) et la forme de vibration du 5″ ramenée au ω de stationnaire de chaque famille : **ESTIMÉ** (aucun journal de ces
classes lu).

### 8.1 « Tiny whoop 65 mm » (1S)

| Paramètre | Valeur retenue | Origine |
|---|---|---|
| Masse | **0,02525 kg** (17,25 + 8) | W1 + B1 (dérivé) |
| Rotors | **`quadX(0.065, 0)`** (moyeux à ±0,023 m) | W1 (classe 65 mm = diagonale moteur à moteur ; constructeur) |
| Hélice | **D = 0,031 m** ; **CT₀ 0,297**, **CP₀ 0,279** ; CT(J)/CT₀ = 1 − 0,8300 J − 1,0377 J² ; CP(J)/CP₀ = 1 − 0,3057 J − 1,0934 J² | H1 ; forme H6 (substitut) |
| k_T, k_Q | **8,510·10⁻⁹ ; 3,950·10⁻¹¹** | H1 |
| Stationnaire | T_h = 0,0619 N (6,31 g) par rotor ; **ω_h = 2 697 rad/s (25 760 tr/min)** ; v_h 5,79 m/s ; vitesse en bout 42 m/s | dérivé |
| Moteur | **KV 25 000** ; **R_m 0,438 Ω** (R_eff, ESC compris) ; **I₀ 0,46 A** ; K_t 3,820·10⁻⁴ | W5 ; H5 ; I₀ : W7, **ESTIMÉ** pour un 0702. Variante qui ferme le stationnaire du banc (§9 point 1) : **I₀ effectif 1,21 A** (dérivé) |
| J_r | **3,4·10⁻⁸ kg·m²** | **ESTIMÉ** : hélice en tige 0,00027 · 0,0155²/3 = 2,2·10⁻⁸ (W8, majorant) + cloche ~0,6 g à 4,5 mm ≈ 1,2·10⁻⁸ (masse ESTIMÉE) ; τ électromécanique ≈ **62 ms** |
| Batterie | **1 élément LiHV, 0,306 Ah, r0 0,0527 Ω, 0,008 kg** | B1 |
| r1, c1 | **0,013 Ω ; 253 F** (τ 3,3 s) | **ESTIMÉ** : polarisation de Bauersfeld (B6, B9 de CONSTANTES-5POUCES) r1 = k V/C = 0,00104846 · 3,8/0,306, hors de son domaine (packs ≥ 1,55 Ah) |
| Tension à vide | table LiPo B13 de CONSTANTES-5POUCES **+ 0,15 V × état de charge** (4,35 V à 100 %, 3,0 V à 0 %) | **ESTIMÉ** (B10 non trouvée) |
| Courant auxiliaire | **0,3 A** | **ESTIMÉ** (caméra, VTX analogique 25 mW, FC ; aucune mesure trouvée) |
| Traînée de rotor | k = 0,4 · m/(4 ω_h) = **9,36·10⁻⁷ N/(rad/s · m/s)** | d = 0,4 s⁻¹ du 5″ (A3) ; borne haute « traînée de quantité de mouvement » d'un rotor caréné : 4 ρ A v_h/m = **0,85 s⁻¹** (dérivé) ; **à établir** |
| Traînée de cellule (`dragAreas`) | **[0,0023 ; 0,0023 ; 0,0023] m²** | **ESTIMÉ** : 0,020 du 5″ × (m/0,65)^(2/3) ; recoupé par la surface frontale ESTIMÉE (80 × 20 mm de conduits + verrière ≈ 0,002 m², Cd 1) |
| Inertie | **[8,8 ; 8,8 ; 13,6]·10⁻⁶ kg·m²** | **ESTIMÉ** : W9 ramené en m L² : (25,25/27) · (32,5/39,73)² = 0,626 (0,512 avec la masse de 33 g) ; recoupé par le 5″ en m^(5/3) : 8,9·10⁻⁶. ±30 % |
| Caméra | **inclinaison 15°**, champ = réglage du jeu (Q8) | W4 (10–15°) ; W3 (20–30° réglables) |
| radius | 0,065/2 + 0,0155 + 0,002 = **0,050 m** | dérivé ; épaisseur du conduit 2 mm **ESTIMÉE** |
| frameBelow | **0,010 m** | **ESTIMÉ** (batterie sous le cadre) |
| Conduit | **κ = 1,0** (aucun gain), bornes 0,9–1,25 | §6, **ESTIMÉ** |
| Réglages de vol par défaut | rates **250 / 1 100 / 0,55** (lacet 300 / 900 / 0,55) ; **`thr_mid` 0,45, `thr_expo` 0,50** ; ralenti DShot 6 % ; `dyn_idle_min_rpm` 120 | R2 ; R4 ; R3 ; R4 |

### 8.2 « Cinewhoop 3″ » (4S)

| Paramètre | Valeur retenue | Origine |
|---|---|---|
| Masse | **0,286 kg** (avec 4S 850 mAh, sans caméra d'action) | CW1 (pesée) |
| Rotors | **`quadX(0.128, 0)`** (moyeux à ±0,045 m) | CW3 |
| Hélice | **D = 0,0762 m** ; **CT₀ 0,211**, **CP₀ 0,129** ; CT(J)/CT₀ = 1 − 0,3560 J − 0,8237 J² ; CP(J)/CP₀ = 1 − 0,3230 J − 0,5612 J² | H2 (GF3035 libre, substitut de la DT76 carénée de CW1) ; forme H7 |
| k_T, k_Q | **2,210·10⁻⁷ ; 1,632·10⁻⁹** | H2 |
| Stationnaire | T_h = 0,7012 N ; **ω_h = 1 781 rad/s (17 010 tr/min)** ; v_h 7,92 m/s ; vitesse en bout 68 m/s | dérivé |
| Moteur | **KV 3 850** ; **R_m 0,195 Ω** ; **I₀ 0,5 A** ; K_t 2,480·10⁻³ | CW1 (KV) ; CW4 (1404 3800 KV : résistance moteur seule, sans ESC ; I₀ sous 10 V) — substitut de même classe |
| J_r | **8·10⁻⁷ kg·m²** | **ESTIMÉ** : hélice tripale ~2 g (masse ESTIMÉE) en tige ≈ 9,7·10⁻⁷ (majorant) ; τ ≈ **21 ms** |
| Batterie | **4 éléments LiPo, 0,841 Ah, r0 = 4 × 0,00677 = 0,0271 Ω, 0,094 kg** | B3 (capacité, résistance moyennes) ; B4 (masse) |
| r1, c1 | **0,0185 Ω ; 179 F** (τ 3,3 s) | **ESTIMÉ** : Bauersfeld, k V/C = 0,00104846 · 14,8/0,841 |
| Tension à vide | table LiPo B13 de CONSTANTES-5POUCES | estimé (comme le 5″) |
| Courant auxiliaire | **0,5 A** | **ESTIMÉ** (unité vidéo numérique ; consommation de l'O4 Pro non publiée) |
| Traînée de rotor | k = 0,4 · m/(4 ω_h) = **1,61·10⁻⁵** | A3 ; borne haute carénée 0,62 s⁻¹ (dérivé) ; à établir |
| dragAreas | **[0,010 ; 0,010 ; 0,010] m²** | **ESTIMÉ** : 0,020 × (m/0,65)^(2/3) = 0,0116 ; surface frontale ESTIMÉE (174 × 40 mm, Cd 1–1,2) ≈ 0,008 ; moyenne |
| Inertie | **[3,5 ; 3,5 ; 5,5]·10⁻⁴ kg·m²** | **ESTIMÉ** : 5″ en m L² (0,1424 ⇒ 2,85 / 5,27·10⁻⁴) ; en m^(5/3) 5,1·10⁻⁴ ; somme de composants (moteurs et hélices aux moyeux, 4 conduits de ~10 g ESTIMÉS, pack de 94 g 3 cm au-dessus) ≈ 3,5 / 4,6·10⁻⁴. ±40 % |
| Caméra | **15°**, champ du jeu | CW10 |
| radius | 0,064 + 0,0381 + 0,003 = **0,105 m** | dérivé ; conduit 3 mm **ESTIMÉ** |
| frameBelow | **0,030 m** | **ESTIMÉ** |
| Conduit | **κ = 1,0**, bornes 0,9–1,25 | §6, **ESTIMÉ** |
| Réglages de vol par défaut | rates **70 / 670 / 0** (usine) ; option cinématique : expo 0,70 ; **`thr_mid` 0,50, `thr_expo` 0** ; `dyn_idle_min_rpm` 35 | R5 ; R6 ; R5 ; R6 |

### 8.3 « Longue portée 7″ » (6S Li-ion)

| Paramètre | Valeur retenue | Origine |
|---|---|---|
| Masse | **0,895 kg** (473 + 422) | LR1 + B9 (dérivé ; deux appareils différents) |
| Rotors | **`quadX(0.295, 0)`** (moyeux à ±0,104 m) | LR4 |
| Hélice | **D = 0,1778 m** ; **CT₀ 0,130**, **CP₀ 0,0649** ; CT(J)/CT₀ = 1 − 0,7899 J − 1,1633 J² ; CP(J)/CP₀ = 1 + 0,6019 J − 2,4885 J² | H3 ; forme H8 (même P/D) |
| k_T, k_Q | **4,020·10⁻⁶ ; 5,691·10⁻⁸** | H3 |
| Stationnaire | T_h = 2,194 N (224 g) ; **ω_h = 739 rad/s (7 055 tr/min)** ; v_h 6,01 m/s | dérivé ; avec le k_T du palier de 20 % (2,54·10⁻⁶) : 930 rad/s |
| Moteur | **KV 1 300** ; **R_m 0,138 Ω** (R_eff) ; **I₀ 1,19 A** ; K_t 7,346·10⁻³ | LR5 ; H5 ; LR5 (sous 10 V) |
| J_r | **1,5·10⁻⁵ kg·m²** | **ESTIMÉ** : tripale ~8 g (masse ESTIMÉE) en tige 2,1·10⁻⁵ (majorant), cloche ≈ 4·10⁻⁶ ; τ ≈ **32 ms** |
| Batterie | **6 éléments Li-ion 21700, 3,92 Ah, r0 = 6 × 0,020 = 0,120 Ω, 0,422 kg** | B5 (capacité à 5 A, résistance calculée) ; B9 |
| r1, c1 | **0,044 Ω ; 226 F** (τ 10 s) | **ESTIMÉ** : polarisation Li-ion de l'Air 3S (CONSTANTES-PHOTO J11 : 27 mΩ pour 4 éléments de 4,276 Ah) ramenée à 3,92 Ah et 6 éléments |
| Tension à vide | table **B6** (courbe à 0,2 A du P42A) | B6 (dérivé d'une mesure) |
| Limite du pack | 45 A continus (B7 ; P42A : idem, B5 officiel) | constructeur ; à faire respecter (§9 point 7) |
| Courant auxiliaire | **0,4 A** | **ESTIMÉ** (VTX, GPS, FC) |
| Traînée de rotor | k = 0,4 · m/(4 ω_h) = **1,21·10⁻⁴** | A3 ; à établir (§9 point 8) |
| dragAreas | **[0,025 ; 0,025 ; 0,025] m²** | **ESTIMÉ** : 0,020 × (m/0,65)^(2/3) = 0,0248 ; la surface frontale ESTIMÉE (pack 65 × 45 mm, corps, moteurs) ne donne que ~0,010 |
| Inertie | **[4,4 ; 4,4 ; 8,0]·10⁻³ kg·m²** | **ESTIMÉ** : 5″ en m L² (2,37 ⇒ 4,7 / 8,8·10⁻³) ; m^(5/3) 3,4·10⁻³ ; somme de composants (moteurs + hélices aux moyeux, pack compact au centre) ≈ 4,0 / 6,8·10⁻³. ±30 % |
| Caméra | **25°**, champ du jeu | **ESTIMÉ** : plage freestyle 20–35° (plan §6) ; aucune source propre au 7″ |
| radius | 0,1475 + 0,0889 = **0,236 m** | dérivé |
| frameBelow | **0,030 m** | **ESTIMÉ** (pack au-dessus) |
| Réglages de vol par défaut | rates **250 / 1 080 / 0,45** (lacet 250 / 880) ; `thr_mid` 0,50, `thr_expo` 0 (R1) ; `dyn_idle_min_rpm` 30 | R7 ; R1 ; R7 |
| OSD et retour | flèche de la maison (16 directions), distance qui clignote au-delà de l'alarme, statistiques de distance ; retour à 30 m, 7,5 m/s, descente dès 20 m | O1–O4 |

---

## 9. Contrôles de cohérence (calcul écrit)

1. **Whoop, stationnaire.** Modèle (§8.1) : I_phase = k_Q ω_h²/K_t + I₀ = 2,87·10⁻⁴/3,820·10⁻⁴ + 0,46 = 1,21 A ;
   U_m = ω_h K_t + R I = 1,03 + 0,53 = 1,56 V ⇒ rapport cyclique **0,41** sous 3,8 V ; **2,0 A batterie (7,6 W)**. Banc W5 :
   6,31 g entre 30 % (3,5 g ; 0,57 A) et 40 % (6,5 g ; 0,97 A) ⇒ **0,945 A par moteur, 3,78 A (14,8 W)** au total. Air65 observé :
   stationnaire 35 % ; **4:30 de vol agressif sur 300 mAh** (W2), soit ≲ 0,27 Ah/0,075 h = 3,6 A moyens. Le banc (hélice libre)
   et le vol réel (caréné, au-dessus du stationnaire) s'accordent à ~20 % **sans gain de conduit** ; le modèle idéal sous-estime
   la puissance d'un facteur ~1,9, comme pour le 5″ (contrôle 3 de CONSTANTES-5POUCES). I₀ effectif qui ferme le banc :
   **1,21 A** (la méthode du drone photo, CONSTANTES-PHOTO §6.1).
2. **Whoop, poussée/poids.** Banc sans affaissement : 4 · 28,8/25,25 = **4,56** (3,88 V). Modèle avec r0 52,7 mΩ : pack plein
   (4,35 V) 51 850 tr/min, 14,0 A (46 C), **4,05** ; à 3,8 V : **3,33**.
3. **Cinewhoop, stationnaire.** ω_h = √(0,7012/2,210·10⁻⁷) = 1 781 rad/s ; I_phase 2,59 A, U_m 4,92 V, rapport cyclique **0,32**
   sous 15,2 V ; **3,35 A (51 W)**. Observé : stationnaire ~23 % (CW2, la courbe des gaz de Betaflight n'est pas un rapport
   cyclique) ; **7–7:30 min** sur 850 mAh en vol mixte ⇒ ~0,84 · 0,85/0,121 h ≈ **5,9 A** moyens. Modèle en stationnaire pur :
   10,5 min (80 % de la capacité, 0,5 A d'auxiliaire). L'écart (×1,5–1,8) est du même ordre qu'au point 1.
4. **Cinewhoop, poussée/poids.** Moteur 1404 (R_m 0,195) + hélice H2, pack 27,1 mΩ : **7,36** à 16,8 V (15,9 A par moteur,
   sous les 19 A de CW4), **6,28** à 15,2 V. Le banc F1507 3800 KV sans pack donne 4 · 549,7/286 = 7,69.
5. **Cinewhoop, plafond de vitesse.** Le Talon Pro (6S) plafonne à **100–110 km/h** (CW8) : une **cible de validation**, pas
   une entrée (le 4S de 8.2 ira moins vite).
6. **Longue portée, stationnaire.** Modèle : ω_h 739 rad/s, I_phase 5,42 A, U_m 6,18 V, rapport cyclique **0,29** sous 21,6 V,
   **6,2 A (134 W)**. Bancs à 224 g par moteur : T-Motor GF 7040-3, entre 20 % (180,5 g ; 51,1 W) et 40 % (600,9 g ; 163,8 W) ⇒
   **62,8 W par moteur, 251 W, 11,6 A** ; EMAX 7035-3 (~5,5 g/W) ⇒ ~40 W par moteur, **~7,4 A**. Observé : MOZ7 V2 (1 265 g)
   plane à 26 % ; le 7″ de LR1 a volé **16,1 km en 18 min 40 s = 51,8 km/h** de moyenne, soit ~3,6 · 0,9/0,311 h ≈ **10,4 A**
   (« bien sous 15 A »). La croisière consomme moins que le stationnaire du banc T-Motor (×0,87 ; l'Air 3S donnait ×0,91,
   CONSTANTES-PHOTO point 9). Le modèle reste sous les deux bancs : son k_T, pris aux hauts régimes, surestime la poussée
   au régime de stationnaire (CT 0,082 au palier de 20 %). Un I₀ effectif seul fermerait le banc T-Motor avec **5,1 A**, trop
   pour être physique : la correction relève de CT(régime), **à établir** (DS8).
7. **Longue portée, poussée/poids.** Banc sans pack : 4 · 2 466,8/895 = **11,0**. Avec r0 = 0,120 Ω : 15 470 tr/min, **86 A**
   demandés au pack, tension aux bornes 14,9 V (2,5 V par élément), **T/W 4,81** ; à 3,72 V par élément : 4,08. Ces 86 A
   dépassent les **45 A continus** des éléments (B5, B7) : un 7″ Li-ion réel ne tient pas le plein gaz ; l'ESC ou le pilote le
   bornent. Le jeu doit en rendre l'effet (chute de tension déjà modélisée ; plafond de courant du pack à établir).
8. **Longue portée, croisière à 14,4 m/s (52 km/h).** Traînée d · m · V + ½ ρ CdA V² : avec d = 0,4 s⁻¹ et 0,025 m² :
   5,16 + 3,15 = 8,30 N ⇒ inclinaison **43°** ; avec 0,010 m² : 36° ; avec d = 0,159 s⁻¹ (c₁/m de l'Air 3S) et 0,010 m² : **21°**.
   La croisière « 60–70 km/h à ~35 % des gaz » (LR2) suggère une inclinaison bien moindre que 43° : la traînée retenue du 7″
   est probablement trop forte. **À établir** par l'e2e de DS8 (vitesse établie contre inclinaison), comme l'ajustement fait sur
   le drone photo.
9. **Autonomies.** Modèle, stationnaire à 80 % de la capacité : whoop **6,4 min**, cinewhoop **10,5 min**, 7″ **28,5 min**. Bancs :
   whoop 3,6 min, 7″ **17,6 min** (90 %). Observés : whoop 4:00–4:30 (W2), cinewhoop 7–7:30 (CW2), 7″ 18:40 en croisière (LR1),
   ~20 min (LR2, 4 000 mAh). Les bancs encadrent mieux les vols que le modèle idéal ; ce sont des **cibles de validation**.
10. **Anneau tourbillonnaire.** v_h = √(T_h/(2ρA)) : whoop **5,79 m/s**, cinewhoop **7,92**, 7″ **6,01**. Noyau de Johnson
    (0,5–1,5 v_h) : 2,9–8,7 / 4,0–11,9 / 3,0–9,0 m/s de descente. Le conduit ne déplace pas cette fenêtre de façon chiffrée (D8).
11. **Constantes de temps électromécaniques** J_r/(K_t²/R + 2 k_Q ω_h) : whoop **62 ms**, cinewhoop **21 ms**, 7″ **32 ms**
    (5″ : 7 ms, M23). Elles reposent sur des J_r ESTIMÉS ; la lenteur du whoop (moteur de faible K_t, R élevée) est cohérente
    avec ses réglages publiés (dynamic idle à 12 000 tr/min, R4) mais n'est pas mesurée.
12. **Retour GPS.** À 7,5 m/s (O4), un retour de 5 km (LR1) dure **11 min** : sur un 7″ Li-ion à ~10 A, **~1,85 Ah**, près de la
    moitié du pack. Le retour par défaut n'est pas dimensionné pour la longue portée ; O5 le dit.

---

## 10. Lacunes (« à établir »)

- **Le conduit** : aucun banc public d'un whoop ou d'un cinewhoop avec et sans conduit au même moteur ; jeux en bout des
  conduits du commerce (D12) ; traînée du conduit en translation et décroissance du gain avec μ (D6, D7) ; effet de sol d'un
  rotor caréné de whoop (D9). **κ = 1,0 est ESTIMÉ.** Piste : un banc de poussée à 31 et 76 mm, même hélice, avec et sans
  conduit, en balayage de régime.
- **CT des hélices de whoop et de cinewhoop carénées** (GF 1207, DT76) : substituts libres (H1, H2) ; doute sur le régime des
  bancs 9N12P (H10) : ±36 % sur CT.
- **CT(régime) du 7″** : k_T du banc 35 % plus faible au palier de 20 % (H3, §9 point 6) ; EMAX (H4) ne le montre pas.
- **Résistance des moteurs 0702 et SPEEDX2 1404**, I₀ du 0702 : substituts (W7, CW4).
- **Inerties** des trois classes : aucune mesure ; ramenées du Crazyflie (W9) et du 5″.
- **Inerties de rotor** (J_r) : masses d'hélice de la DT76 et de la 7040-3, masses de cloche : non publiées.
- **Limites d'ESC** (accelMax, decelMax) : non mesurées pour ces classes.
- **Tension à vide LiHV** (B10) ; polarisation (r1, c1) des trois packs : ESTIMÉES hors du domaine de Bauersfeld.
- **Courants auxiliaires** : aucune mesure (VTX analogique de whoop, unités numériques, GPS).
- **Surfaces de traînée** : ESTIMÉES ; la traînée du 7″ paraît trop forte (§9 point 8).
- **Inclinaison caméra d'un 7″ longue portée** : aucune source propre ; plage freestyle ESTIMÉE.
- **Journaux de vol de ces classes** (vibration du gyro, propwash, stationnaire réel) : aucun lu ; les `imu` sont ESTIMÉS.
- **Libellés du Configurator** pour `OSD_HOME_DIR`/`OSD_HOME_DIST` : seuls les noms du micrologiciel ont été lus (O1, O2).
- **Lu seulement dans des extraits de recherche** : CW3, CW9, LR3, LR4, LR7, B8, D7. Pages refusées (403/429) : betafpv.com,
  rcdrone.top, getfpv.com, tinywhoop.com ; PMC (Sensors 2023, effet du jeu sur un rotor coaxial caréné) ; PDF de Pereira.

## 11. Ce que le jeu a retenu, et ses écarts (DS8, 11 déc. 2026, 9 h UTC)

Les préréglages `whoop-65`, `cinewhoop-3` et `longrange-7` (`src/drone/presets.ts`) reprennent les jeux du §8, sauf :

- **Le whoop : I₀ effectif 1,21 A** (la variante du §8.1 qui ferme le banc W5), pas 0,46 A. Volé par le Betaflight du jeu en
  stationnaire, il tire **3,7 A** (banc : 3,78 A ; 4 min sur 306 mAh, les vols W2 : 4:00–4:30). Sa poussée à fond en est
  sous-estimée : **3,4** fois son poids, contre 4,05 avec l'I₀ physique (§9 point 2).
- **Le 7″ : traînée réduite, ESTIMÉE** — 0,010 m² (la surface frontale estimée) et la traînée de rotor de c₁/m = 0,159 s⁻¹
  (CONSTANTES-PHOTO J6), au lieu de 0,025 m² et 0,4 s⁻¹ qui le faisaient croiser penché de 43° (§9 point 8). À ajuster sur un
  vol réel (vitesse contre inclinaison).
- **Le 7″ en stationnaire** : 6,2 A, **30 min** sur 80 % du pack, où les bancs disent 11,6 A et 17,6 min (§9 points 6, 9) — le
  CT selon le régime reste à établir ; le jeu est optimiste.
- **Le conduit** : aucun effet sur la poussée (κ = 1) ; dessiné seulement.
- **La tension du pack** (`dynamics.ts packVoltage`, pour tous les drones) : résolue avec le courant des moteurs. Le pas
  précédent fermait une boucle de gain r0·Σu²/R_m, 3,5 pour le 7″ à plein gaz : il oscillait entre pleine tension et zéro
  (237 A). À plein manche en Angle, il tire maintenant 32 A sous 19,6 V. La limite de 45 A de ses éléments n'est pas modélisée.

Écarts tenus par `tests/dronesim-presets-ds8.test.ts` ; vol des trois dans la page : l'e2e `drone-families`.

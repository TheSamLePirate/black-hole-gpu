> **Annexe de [PLAN-DRONE-SIM-AAA](../PLAN-DRONE-SIM-AAA.md)** — recherche web datée du 10 décembre 2026 UTC. Elle sert au modèle de vol du quadrirotor FPV (corps rigide, moteur, hélice, batterie). **Règle : aucune constante inventée.** Chaque valeur porte sa source (lien et figure, table ou ligne exacte) et sa nature :
> - *mesuré* : banc de poussée, article, journal de vol ;
> - *constructeur* : fiche du fabricant ou du revendeur ;
> - *estimé* : avis d'auteur, forum, heuristique de simulateur ;
> - *dérivé* : calculé ici à partir de lignes sourcées, avec le calcul écrit.
>
> Aucune mesure n'a été faite par nous et aucun code n'a été modifié. Les dérivations ont été calculées en Python à partir des données publiques téléchargées. Leur calcul est recopié ici pour être refait.

# Constantes physiques d'un quadrirotor FPV 5″ freestyle 6S

Les sources et leurs conditions :

- **Banc Mini Quad Test Bench (MQTB), données brutes téléchargées.** Banc de test « HGLRC Flame HF2207 1775kv » (uid 243) avec l'hélice « HQ v1s 5x4.3x3 PC » (uid 57).
  - Moteur : KV mesuré 1790.
  - ESC : XRotor 40A, firmware BLHeli (« Damped Light »).
  - Alimentation de laboratoire 24 V, journalisation toutes les 4 ms.
  - Air typique : 29–30 inHg, 70–74 °F. On en tire ρ ≈ 1,178 kg/m³ pour 72 °F et 29,5 inHg.
- **Couple et puissance mécanique : base Tyto Robotics.** Ce sont les seules données publiques trouvées pour une tri-pale 5″ moderne.
- **Coefficients sans dimension CT et CP en fonction de J : UIUC Propeller Database, volume 2.** Ce sont de petites hélices imprimées en 3D, à bas Reynolds.
- **Conventions.**
  - ω en rad/s, T = k_T ω², Q = k_Q ω².
  - CT = T/(ρ n² D⁴) et CP = P/(ρ n³ D⁵), avec n en tr/s. Ce sont les définitions de l'UIUC.
  - J = V/(n D).

---

## 1. Moteur (2207 / 2306, ~1700–1950 KV, 6S)

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **M1** KV mesuré d'un 2207 étiqueté 1775 KV | 1790 | tr/min/V | [MQTB, HGLRC Flame 2207-1775KV, « Tested KV »](https://www.miniquadtestbench.com/hglrc-flame-2207-1775kv.html) | mesuré |
| **M2** KV mesuré d'autres 2207 étiquetés 1750 KV | 1840 (T-Motor F60 Pro II), 1780 (DYS Storm) | tr/min/V | [MQTB F60 Pro II 1750](https://www.miniquadtestbench.com/t-motor-f60-proii-1750kv.html), [MQTB DYS Storm 1750](https://www.miniquadtestbench.com/dys-storm-2207-1750kv.html) | mesuré |
| **M3** Masse du moteur M1 (fils de 40 mm) | 31,7 | g | [MQTB Flame, « Weight »](https://www.miniquadtestbench.com/hglrc-flame-2207-1775kv.html) | mesuré |
| **M4** Résistance interne, V2207.5 V2 1750 KV | 74 | mΩ | [T-Motor (ligpower), V2207.5 V2, tableau « Specification », colonne 1750](https://www.ligpower.com/product/v2207_5-v2-fpv-motor.html) | constructeur ; convention (phase-phase ?) non précisée |
| **M5** Résistance interne, même moteur en 1950 KV | 53,5 | mΩ | idem, colonne 1950 | constructeur |
| **M6** Courant à vide I0 (sous 10 V), 1750 KV | 1,15 | A | idem, « Idle Current(10V) » | constructeur |
| **M7** Courant à vide I0 (sous 10 V), F60 Pro V 1750 KV | 1,0 | A | [T-Motor (ligpower), F60PRO V, ligne 1750KV](https://www.ligpower.com/product/f60prov-kv1950-fpv-motor.html) | constructeur |
| **M8** Masse, V2207.5 V2 1750 KV | 34,6 avec câble ; 30,8 sans | g | fiche M4 | constructeur |
| **M9** Puissance et courant maximaux, V2207.5 V2 1750 KV | 794 W / 35,7 A (60 s) | W / A | fiche M4, « Max.Power(60s) » et « Peak Current(60s) » | constructeur |
| **M10** Puissance et courant maximaux, F60 Pro V 1750 KV | 1003 W / 40,5 A (10 s) | W / A | fiche M7 | constructeur |
| **M11** Courant à plein gaz, M1 + HQ 5x4.3x3, 6S | 37,14 (moyenne des maxima) ; pointe 180,93 | A | [MQTB, résultats complets uid 243, tableau « 100% »](https://www.miniquadtestbench.com/assets/components/motordata/motorinfo.php?uid=243) | mesuré (la pointe est un transitoire au démarrage du palier) |
| **M12** Constante de temps du moteur, plateforme 5″ (2306 2400 KV, 5148, 4S) | 39,1 | ms | [Foehn et al., Agilicious (arXiv 2307.06100), légende de la Fig. 3 et §2.2](https://arxiv.org/html/2307.06100v1) | mesuré |
| **M13** `motor_tau` du simulateur UZH (Kingfisher 5″) | 0,033 | s | [uzh-rpg/agile_flight, kingfisher.yaml](https://github.com/uzh-rpg/agile_flight/blob/24f21c4a33fb49f5e29bd3bddaf9a3d659664897/envsim/parameters/quads/kingfisher.yaml) | estimé (paramètre de simulateur) |
| **M14** Échelon ralenti → 100 % (6329 → 35 182 tr/min), M1 + HQ 5x4.3x3 | t10 = 27,5 ; t63 = 54,5 ; t90 = 73,6 | ms depuis l'instant de commande annoncé (12 000 000 µs) | [API brute MQTB, `getchart` motoruid=243 propuid=57 chart=2000](https://datarecorder.miniquadtestbench.com/admin/getdata.php?action=getchart&motoruid=243&propuid=57&chart=2000) | mesuré |
| **M15** Modèle du premier ordre avec retard, ajusté sur M14 | retard 33,5 ms + τ 19,5 ms (écart quadratique 2,9 % de l'échelon) | ms | dérivé de M14 (moindres carrés sur une grille) | dérivé |
| **M16** Échelon ralenti → 50 % | retard 39,0 ms + τ 18,0 ms ; t63 = 61,9 ms | ms | API MQTB `getcustomchart`, fenêtre 4 000 000–4 300 000 µs | mesuré, puis ajusté |
| **M17** Échelon 50 % → ralenti (freinage actif « Damped Light ») | retard 15,0 ms + τ 24,5 ms ; t63 = 41,1 ms | ms | API MQTB, fenêtre 6 000 000–6 300 000 µs | mesuré, puis ajusté |
| **M18** Échelon 100 % → ralenti | retard 11,5 ms + τ 28,0 ms ; t63 = 39,9 ms (une valeur aberrante du capteur à +18 ms) | ms | API MQTB, fenêtre 24 000 000–24 300 000 µs | mesuré, puis ajusté |
| **M19** Accélération angulaire maximale du rotor | montée vers 100 % : 8,2·10⁴ ; descente depuis 50 % : 3,6·10⁴ | rad/s² | dérivé de M14 et M17 (plus grande pente entre deux échantillons de 4 ms) | dérivé |
| **M20** Résistance effective de la chaîne ESC + fils + moteur à plein gaz | (23,43 − 35 197/1790) / 37,14 = **0,101** | Ω | dérivé de M1, M11 et de la tension « Avg Min(V) » 23,43 V de la page uid 243 | dérivé |
| **M21** Même calcul sur les données constructeur (1750 KV, T5143S) | (22,51 − 31 106/1750) / 33,17 = 0,143 | Ω | dérivé de la fiche M4, ligne « 100% » de T5143S | dérivé |
| **M22** Constante de couple K_t = 60/(2π·KV) | 5,335·10⁻³ pour 1790 KV ; 5,457·10⁻³ pour 1750 KV | N·m/A | relation idéale d'un moteur sans balais | dérivé |
| **M23** Constante de temps électromécanique, linéarisée au stationnaire, attaque en tension | J_r / (K_t²/R + 2 k_Q ω_h) = 2,3·10⁻⁶ / (5,335e-3²/0,101 + 2·1,42e-8·1097) ≈ **7 ms** | ms | dérivé de M20, M22, P13 et P4 | dérivé |

**Lecture.**

- Le moteur seul (M23, environ 7 ms) est bien plus rapide que la réponse observée au banc (M14 à M18, t63 entre 40 et 62 ms).
- La réponse observée est donc dominée par l'ESC : rampe de démarrage, limitation de courant, filtrage de la commande. L'alimentation y contribue aussi : sur M14, la tension tombe à 18,97 V au début de l'échelon.
- Un premier ordre seul (M12, 39 ms) est le modèle publié pour un 5″. Le premier ordre avec retard (M15 à M18) le décrit mieux.
- **Non trouvé :** une mesure de montée en régime en DShot avec BLHeli_32 ou AM32 sur 6S. M12 et M14 ont été mesurés en commande d'ESC, l'un en 4S, l'autre en 6S sur alimentation.

---

## 2. Hélice 5″ tri-pale

### 2.1 Poussée et couple statiques

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **P1** Poussée et régime de l'hélice HQ v1s 5x4.3x3, M1, 6S : ralenti / 25 / 50 / 75 / 100 % | 61 g à 6309 tr/min ; 218 g à 12 063 ; 640 g à 20 616 ; 1237 g à 28 750 ; 1822 g (moyenne des maxima) à 35 197 | g, tr/min | [MQTB uid 243, tableaux « 100% » (Avg Max), « 75% », « 50% », « 25% », « IDLE »](https://www.miniquadtestbench.com/assets/components/motordata/motorinfo.php?uid=243) | mesuré |
| **P2** k_T de chaque palier de P1 (T/ω²) | 1,370 ; 1,340 ; 1,347 ; 1,338 ; 1,315 (·10⁻⁶) | N/(rad/s)² | dérivé de P1. Exemple à 50 % : 6,276 N / (2158,9 rad/s)² | dérivé |
| **P3** k_T ajusté sur les paliers 25 à 100 % de P1 (moindres carrés, droite passant par l'origine) | **1,324·10⁻⁶** | N/(rad/s)² | dérivé de P1 | dérivé |
| **P4** CT statique, HQ 5x4.3x3 (D = 0,127 m, ρ = 1,178) | 0,169 à 0,173 | — | dérivé de P1. À 100 % : 17,87 / (1,178 · 586,6² · 0,127⁴) | dérivé |
| **P5** Poussée de l'hélice T5143S avec le moteur V2207.5 V2 1750 KV, 6S, 50 à 100 % | 547 g à 18 761 tr/min … 1508 g à 31 106 tr/min (sous 22,51 V, 33,17 A) | g, tr/min | [T-Motor (ligpower), V2207.5 V2, tableau « Test Data », T5143S 6S](https://www.ligpower.com/product/v2207_5-v2-fpv-motor.html) | constructeur |
| **P6** k_T ajusté sur P5 | 1,401·10⁻⁶ (5,8 % de plus que P3) | N/(rad/s)² | dérivé de P5 | dérivé |
| **P7** Poussée, couple et régime, Azure 5150 (tri-pale 5,1 × 5,0) avec DYS 2207 2600 KV, 4S, à 96 % de gaz | 1,0957 kgf ; 0,1275 N·m ; 22 803 tr/min ; 31,2 A ; mécanique 304,5 W | — | [Tyto Robotics database, test 9ym](https://database.tytorobotics.com/tests/9ym/dys-samguk-wei-azure-power-5150) (RCbenchmark 1585 ; 75 °F, 30 inHg). Tri-pale selon les [fiches revendeur GetFPV](https://www.getfpv.com/azure-power-5150-3-blade-propeller-set-of-4-polestar-blue.html) | mesuré |
| **P8** k_T et k_Q ajustés sur P7 (≥ 15 000 tr/min) | k_T = 1,877·10⁻⁶ ; k_Q = 2,255·10⁻⁸ ; k_Q/k_T = **0,0120 m** | — | dérivé de P7 | dérivé |
| **P9** Évolution de Q/T avec le régime (P7) | 0,0119 m à 22 803 tr/min ; 0,0127 à 15 149 ; 0,0148 à 10 572 | m | dérivé de P7 | dérivé |
| **P10** CT et CP de l'Azure 5150 à 22 803 tr/min | CT = 0,222 ; CP = 0,128 | — | dérivé de P7 (ρ = 1,1915, D = 0,1295 m) | dérivé |
| **P11** Couple de l'hélice HQ 5x4.3x3 à 100 %, par Q = K_t (I − I0) | K_t·(37,14 − 1,0) = 0,193 N·m ; k_Q = **1,42·10⁻⁸** ; Q/T = 0,0108 m | — | dérivé de M1, M7, M11 et P1. Rapport cyclique supposé ≈ 1 à plein gaz, donc courant de phase ≈ courant batterie | dérivé |
| **P12** La même méthode aux paliers partiels n'est pas valable | k_Q apparent de 7,6·10⁻⁹ à 25 % jusqu'à 1,17·10⁻⁸ à 75 % | — | dérivé de P1 et M11 : à rapport cyclique < 1, le courant batterie sous-estime le courant de phase | dérivé (contre-exemple) |
| **P13** Rapport couple/poussée dans les modèles publiés | 0,01 (« cτ », Race Quad) ; 0,016 (`kappa` de Flightmare) ; 0,022 N·m/N (`kappa` du Kingfisher) ; 0,05 (`torque_coeff`) | m | [Foehn et al., Time-optimal planning, Table I](https://arxiv.org/pdf/2108.04537) ; [flightmare quadrotor_env.yaml](https://github.com/uzh-rpg/flightmare/blob/master/flightlib/configs/quadrotor_env.yaml) ; M13 ; [rpg_time_optimal quad.yaml](https://github.com/uzh-rpg/rpg_time_optimal/blob/HEAD/quads/quad.yaml) | estimé (paramètres de modèle ; seul cτ = 0,01 vient d'un appareil mesuré) |
| **P14** Q/T d'une tri-pale 5×3.75 à bas Reynolds | CP/(2π)·D/CT = 0,0128 | m | [UIUC vol. 2, da4052_5x3.75_3b_static_1204ga.txt](https://m-selig.ae.illinois.edu/props/volume-2/data/da4052_5x3.75_3b_static_1204ga.txt), lignes à 6913 et 7947 tr/min | dérivé de mesures |
| **P15** Régime maximal en 6S, 5x4.3x3 | 35 197 (moyenne des maxima, alimentation 23,4 V) ; 31 106 (T5143S, 22,51 V) | tr/min | P1, P5 | mesuré / constructeur |
| **P16** Régime à vide théorique, 1750 KV sous 25,2 V | 1750 · 25,2 = 44 100 | tr/min | dérivé de M4 | dérivé |
| **P17** Masse de l'hélice Azure 5148 (5,1″) | 5 (par hélice) | g | [Agilicious, Table 2](https://arxiv.org/html/2307.06100v1) | constructeur |
| **P18** Inertie rotor + hélice J_r | **2,3·10⁻⁶** (médiane 2,3 ; dispersion 1,8–3,6 entre 44 et 96 ms) | kg·m² | dérivé de M14 : J_r = (K_t·I − k_Q ω²)/(dω/dt), sur la phase d'accélération franche. Avec le courant batterie, c'est une **borne basse**, car le courant de phase est ≥ au courant batterie | dérivé |
| **P19** Borne haute géométrique, hélice seule | tige uniforme : m R²/3 = 0,005 · 0,0635² / 3 = 6,7·10⁻⁶. Cloche non comptée, car sa masse n'est pas publiée | kg·m² | dérivé de P17 | dérivé (majorant grossier) |
| **P20** J_m+p du drone Swift | terme présent dans les équations, **valeur non publiée** | — | [Kaufmann et al., Nature 2023, Methods éq. 2–3](https://www.nature.com/articles/s41586-023-06419-4) | non trouvé |

### 2.2 Chute de CT et CP avec le paramètre d'avance J

Il n'existe pas de données publiques CT(J) d'une hélice FPV 5″ à ~30 000 tr/min. **Non trouvé :**

- l'UIUC ne publie que de petites hélices à moins de 8000 tr/min ;
- MQTB et Tyto ne publient que des essais statiques.

Le plus proche : la tri-pale imprimée DA4052 5×3.75 (P/D = 0,75), à 7044 tr/min.

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **P21** CT(J) et CP(J), DA4052 5×3.75 tri-pale | J = 0,163 / 0,245 / 0,325 / 0,406 / 0,489 / 0,571 / 0,655 / 0,732 ; CT = 0,1390 / 0,1272 / 0,1112 / 0,0919 / 0,0703 / 0,0476 / 0,0234 / 0,0007 ; CP = 0,0860 / 0,0829 / 0,0782 / 0,0706 / 0,0604 / 0,0482 / 0,0340 / 0,0193 | — | [UIUC vol. 2, da4052_5x3.75_3b_1209ga_7044.txt](https://m-selig.ae.illinois.edu/props/volume-2/data/da4052_5x3.75_3b_1209ga_7044.txt) | mesuré |
| **P22** CT statique de la même hélice | 0,139 à 0,152 selon le régime (1478 à 7947 tr/min) | — | [UIUC, …_3b_static_1204ga.txt](https://m-selig.ae.illinois.edu/props/volume-2/data/da4052_5x3.75_3b_static_1204ga.txt) | mesuré |
| **P23** CT(J)/CT statique (0,1493 à 7947 tr/min) | 0,93 / 0,85 / 0,74 / 0,62 / 0,47 / 0,32 / 0,16 / 0,00 aux J de P21 ; poussée nulle vers J ≈ 0,73 | — | dérivé de P21 et P22 | dérivé |
| **P24** J de poussée nulle, bipale 5×4.92 (P/D = 0,98) | ≈ 0,91 (CT = 0,0031 à J = 0,896 ; −0,0053 à 0,938) | — | [UIUC, da4052_5x4.92_1183rd_7050.txt](https://m-selig.ae.illinois.edu/props/volume-2/data/da4052_5x4.92_1183rd_7050.txt) | mesuré |

**Lecture.**

- CT statique : l'HQ 5x4.3 à pleine échelle (P4, 0,17) est au-dessus de la DA4052 à bas Reynolds (P22, 0,15).
- Pour une 5×4.3 (P/D = 0,86), le J de poussée nulle se situe vraisemblablement entre 0,73 (P/D 0,75) et 0,91 (P/D 0,98). C'est une interpolation, pas une mesure.

---

## 3. Batterie LiPo 6S 1100–1300 mAh

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **B1** Tattu R-Line 3.0, 6S 1300 mAh 120C | 209 g ; 1208 mAh mesurés (93 % de l'étiquette) ; **6,1 mΩ par élément** (« wide dispersion of cell IR ») | g, mAh, mΩ | [« LiPo Performance Database » (Google Sheet public, colonnes Weight / Tested Capacity / Cell IR)](https://docs.google.com/spreadsheets/d/10-0JsOiuIFB6GCJF4rX_foSdA9Cx5UnjYR3UlZa7gA4) | mesuré (communauté ; auteur et méthode de la RI non indiqués dans l'export) |
| **B2** RDQ 6S 1300 mAh 100C | 237 g ; 1200 mAh ; 4,3 mΩ par élément | — | idem | mesuré (communauté) |
| **B3** Lumenier N2O 6S 1100 mAh 120C | 190 g ; 1092 mAh ; 6,56 mΩ par élément | — | idem | mesuré (communauté) |
| **B4** RDQ 6S 1250 mAh 80C ; XILO 6S 1250 mAh 75C ; Lumenier N2O 6S 1250 mAh 120C | 210 / 209 / 239 g ; 5,07 / 5,12 / 4,62 mΩ par élément | — | idem | mesuré (communauté) |
| **B5** Résistance interne neuve, ordre de grandeur pour 6S 1300 | 1,5–3 ou 2–4 mΩ par élément (sources non concordantes) | mΩ | [blog uavmodel](https://blog.uavmodel.com/fpv-lipo-internal-resistance-testing-ir-meter-tools-healthy-range-and-cell-matching-2026-guide/) | estimé (blog revendeur, non retenu) |
| **B6** Modèle de Bauersfeld & Scaramuzza 2022 : circuit de Thévenin à une constante de temps | U_bat = ½[(U0 − Ucap) + √((U0 − Ucap)² − 4 R0 P_cell)] (éq. 12) ; dUcap/dt = (k P_cell − Ucap)/τ_RC (éq. 13) ; P_cell = P_mot/(N_cell C_cell) (éq. 14) | — | [arXiv 2109.04741v3, §V, éq. 12–16](https://arxiv.org/pdf/2109.04741v3) (RA-L 7(2), 2022) | mesuré (10 batteries de 4S1P 1,55 Ah à 6S4P 5,2 Ah, 5 à 70 C, ~5000 s ; erreur 1,3 %, soit 43,1 mV) |
| **B7** Tension à vide U0(E) = a0 + a1 E + a2 E² + a3 E³ | a0 = 4,2 V ; a1 = −0,1102178 ; a2 = 0,0103368 ; a3 = −4,3778·10⁻⁴ | — | idem, Table I et éq. 15 | mesuré (ajustement publié) |
| **B8** R0 = max(b0 + b1 · P̄_cell + b2 · C_cell, R_min) | b0 = 0,0015778 ; b1 = −7,7608·10⁻⁵ ; b2 = 0,0069498 ; R_min = 4,5 mΩ | Ω | idem, Table I et éq. 16 | mesuré (ajustement publié) |
| **B9** Constantes du terme de polarisation | τ_RC = 3,3 s ; k = 0,00104846 | s, — | idem, Table I | mesuré (ajustement publié) |
| **B10** Unités de B7 et B8 | **non précisées dans la Table I.** L'exemple du §VII donne P_cell en W/Ah et C_cell en Ah. E en kJ/Ah rend U0 cohérent : 4,20 V au départ, 3,50 V à E = 13,76 kJ/Ah, soit 3,82 Wh/Ah. En Wh/Ah, U0 vaudrait encore 3,9 V après 3,7 Wh/Ah, ce qui est impossible | — | dérivé de B7 | dérivé (interprétation à confirmer, par exemple auprès des auteurs) |
| **B11** U0(E) avec E en kJ/Ah | E = 0 → 4,200 ; 2 → 4,017 ; 4 → 3,896 ; 6 → 3,816 ; 8 → 3,756 ; 10 → 3,694 ; 12 → 3,609 ; 13 → 3,552 ; 13,76 → 3,500 | V | dérivé de B7 | dérivé |
| **B12** R0 pour C_cell = 1,3 Ah | P̄ = 200 W (25,6 W/Ah) → 8,6 mΩ ; 300 W → 7,6 mΩ ; 400 W → 6,6 mΩ ; ≥ 600 W → 4,6 mΩ par élément | mΩ | dérivé de B8. R0 *croît* avec C_cell (b2 > 0), contre l'intuition, mais c'est l'ajustement publié | dérivé |
| **B13** Tension à vide d'un élément LCO/LiPo en fonction de l'état de charge | 4,20 V : 100 % ; 4,10 : 90 ; 4,00 : 78 ; 3,90 : 65 ; 3,80 : 52 ; 3,70 : 38 ; 3,60 : 22 ; 3,50 : 12 ; 3,40 : 5 ; 3,30 : 2 ; 3,00 : 0 | V, % | [applied-ee, « Fuel Gauging & SOC »](https://applied-ee.github.io/embedded/docs/power-battery/li-ion-integration/fuel-gauging-and-soc/) | estimé (table de documentation, source non citée ; repos ≥ 30 min) |
| **B14** Plateforme de validation de B6 | 752 g ; 2400 KV, 2306 ; Azure 5148 ; 4S 1,8 Ah 120C ; **130 W pour le stationnaire** | — | [arXiv 2109.04741v3, §VI et §VII-A](https://arxiv.org/pdf/2109.04741v3) | mesuré |

**Note.** La résistance interne au repos d'un pack neuf, sur B1 à B4, va de 4,3 à 6,6 mΩ par élément. En vol, l'ajustement B8 donne 4,6 à 8,6 mΩ. L'ordre de grandeur concorde.

---

## 4. Cellule : masse, inerties, géométrie, traînée

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **A1** Masse et inertie du drone du jeu de données NeuroBEM (cellule 6″, hélices 5,1″) | 0,772 kg ; diag(J) = [0,0025 ; 0,0021 ; 0,0043] (unité non écrite sur la page) | kg, kg·m² | [rpg.ifi.uzh.ch/neuro_bem/Readme.html](https://rpg.ifi.uzh.ch/neuro_bem/Readme.html) | mesuré ou identifié (méthode non précisée) |
| **A2** Kingfisher (UZH, même plateforme) | m = 0,750 kg ; inertie [0,0025 ; 0,0021 ; 0,0043] kg·m² ; moteurs en (±0,0775 ; ±0,1) m, soit un bras de √(0,0775² + 0,1²) = 0,1265 m ; `thrust_max` 8,5 N par moteur ; ω de 150 à 2800 rad/s ; `linear_drag_coeff` 0,4 | — | [agile_flight, kingfisher.yaml (commit 24f21c4)](https://github.com/uzh-rpg/agile_flight/blob/24f21c4a33fb49f5e29bd3bddaf9a3d659664897/envsim/parameters/quads/kingfisher.yaml) | estimé (fichier de simulateur ; l'inertie est la même que A1) |
| **A3** Configurations de Foehn et al. | Race Quad : m 0,8 kg ; bras 0,15 m ; diag(J) = [1 ; 1 ; 1,7] g·m² ; T par moteur de 0 à 8 N ; cτ 0,01 ; d_drag 0,4 s⁻¹. Standard Quad : 1,0 kg ; [5 ; 5 ; 10] g·m² | — | [arXiv 2108.04537, Table I](https://arxiv.org/pdf/2108.04537) | mesuré (Race Quad : poussée au peson) et estimé |
| **A4** Heuristique d'inertie de Flightmare | J = m l²/12 · diag(4,5 ; 4,5 ; 7) | kg·m² | [flightmare, quadrotor_dynamics.cpp, l. 11](https://github.com/uzh-rpg/flightmare/blob/master/flightlib/src/dynamics/quadrotor_dynamics.cpp) | estimé (heuristique) |
| **A5** Swift (Nature 2023) | 870 g ; ~35 N de poussée statique ; T/W 4,1 ; cellule Armattan Chameleon 6″, Velox 2306, tri-pale 5″. **Inertie et coefficients non publiés** | — | [Kaufmann et al., Nature 620 (2023), « Drone hardware configuration »](https://www.nature.com/articles/s41586-023-06419-4) | mesuré (masse, poussée) ; non trouvé (J) |
| **A6** Agilicious | 750 g ; 4 × 9,5 N de poussée statique continue ; T/W ≈ 5 ; 131 km/h | — | [arXiv 2307.06100, Introduction, §4.2, Table 2, Fig. 2](https://arxiv.org/html/2307.06100v1) | mesuré |
| **A7** Rapport Izz / moyenne(Ixx, Iyy) de quadrirotors | médiane 1,760 ; valeur fixe 1,832 dans la méthode | — | [arXiv 2404.07837, Table II et éq. 92](https://arxiv.org/html/2404.07837v2) | mesuré (compilation d'une littérature surtout Crazyflie) |
| **A8** Empattement d'un cadre freestyle 5″ (ImpulseRC Apex) | 225 mm moteur à moteur ; ~115–125 g | mm, g | [unmannedtechshop, Apex 5″](https://www.unmannedtechshop.co.uk/de/products/impulserc-apex-5-quadcopter-frame) ; [GetFPV Apex 5″](https://www.getfpv.com/impulserc-apex-5-base-frame-kit.html) | constructeur, lu dans les extraits de recherche (les pages complètes ont renvoyé 429 et 403) |
| **A9** Masse en ordre de vol d'un 5″ freestyle | 600–750 g (tableau du guide) ; 620–720 g avec GoPro et batterie | g | [blog uavmodel, guide de dimensionnement des moteurs, 2026-05-20](https://blog.uavmodel.com/fpv-drone-motor-sizing-kv-selection-stator-volume-and-thrust-to-weight-optimization-2026-guide/) ; [blog uavmodel ?p=2934](https://blog.uavmodel.com/?p=2934) | estimé (blog revendeur) |
| **A10** Traînée de rotor linéaire normalisée par la masse, D = diag(dx, dy, dz) | cercle : dx = 0,544, dy = 0,386 ; lemniscate : 0,491 / 0,236 ; cercle à 2,8 m/s : 0,425 / 0,256 ; dz = 0 sans effet ; k_h = 0,009 m⁻¹ | s⁻¹ | [Faessler, Franchi, Scaramuzza, RA-L 2018 (arXiv 1712.02402), §VII-C](https://arxiv.org/pdf/1712.02402) (610 g, hélices 6″, T/W 4) | mesuré (identifié en vol) |
| **A11** Traînée linéaire en soufflerie, quadrirotor tri-pale 5×4 (47 cm, 0,547–1,067 kg) | k = 0,105 + 0,087·m [N/(m/s)], valable de 2 à 9 m/s ; k/m de 0,18 à 0,28 s⁻¹ | — | [Hattenberger, Bronz, Condomines, IMAV 2022, Fig. 6 et 7](https://www.imavs.org/papers/2022/4.pdf) | mesuré |
| **A12** Forme de la traînée de cellule | f_body = −½ c_body ρ \|A · v_rel\| v_rel, où A est le vecteur des surfaces de référence | — | [arXiv 2109.04741v3, éq. 3](https://arxiv.org/pdf/2109.04741v3) | modèle publié ; c_body **non publié** |
| **A13** Surface de référence moyenne d'un petit drone | 200 cm² (0,75 kg, 4S 1,8 Ah, 4 × Ø 5,1″) | cm² | idem, tableau d'en-tête, « Example: Small Drone » | estimé (exemple de l'article) |
| **A14** Cd de cellule d'un « racer classique » | Cd = 1 pour le corps ; 1,5 pour les bras | — | [W. Thielicke, Flite Test, 29/09/2015](https://flitetest.com/articles/aerodynamics-in-racing-multirotors) | estimé (hypothèse d'auteur, non mesurée) |
| **A15** Figure de mérite des hélices | 0,5 à 0,7 ; 0,6 retenu par l'article | — | [arXiv 2109.04741v3, §III-B](https://arxiv.org/pdf/2109.04741v3) | mesuré (références citées) |
| **A16** Surfaces projetées frontale, latérale et dessus d'un 5″ FPV, et Cd mesuré à grande vitesse | **non trouvé.** Essayé : NeuroBEM (pas de traînée de cellule), Bauersfeld 2022 (c_body non chiffré), IMAV 2022 (linéaire, ≤ 9 m/s), Morris & Pretty IDETC (chiffres inaccessibles), Flite Test (hypothèse) | — | — | non trouvé |

**Contrôle d'inertie (dérivé, entrées sourcées).**

- *Moteurs et hélices seuls, en masses ponctuelles :*
  - entrées : 4 × (34,6 g, M8 + 5 g, P17) = 0,1584 kg, au bras 0,1125 m (A8 ÷ 2), en X ;
  - Ixx = Iyy ≥ 0,1584 · 0,1125²/2 = **1,00·10⁻³ kg·m²** ;
  - Izz ≥ 0,1584 · 0,1125² = **2,00·10⁻³ kg·m²** ;
  - ce sont des bornes basses : la batterie, la pile électronique et le cadre s'y ajoutent.
- *Heuristique A4* avec m = 0,65 kg et l = 0,1125 m :
  - m l²/12 = 6,86·10⁻⁴ ;
  - J = [3,09 ; 3,09 ; 4,80]·10⁻³.
  - Sur le Kingfisher (0,75 kg, l = 0,1265 m), A4 donnerait 4,5·10⁻³ en roulis, contre 2,5·10⁻³ publiés en A2. A4 surestime donc d'environ 1,8 fois.

---

## 5. État d'anneau tourbillonnaire et effet de sol

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **V1** Vitesse induite de la théorie de la quantité de mouvement en axial | v = −Vz/2 + √((Vz/2)² + vh²) pour Vz > 0 ; v = −Vz/2 − √((Vz/2)² − vh²) pour Vz < −2 vh ; vh = √(T/(2ρA)) | — | [W. Johnson, NASA/TP-2005-213477, introduction, équations de la théorie de la quantité de mouvement (Fig. 4)](https://rotorcraft.arc.nasa.gov/Publications/files/Johnson%20TP-2005-213477.pdf) | théorie |
| **V2** Zone d'instabilité de l'état d'anneau tourbillonnaire | d(Vz + v)/dVz < 0 pour environ Vz/vh = −0,5 à −1,5 | — | idem, introduction, texte de la Fig. 3 | mesuré (synthèse de 6 campagnes) |
| **V3** Paramètres du modèle de Johnson (vitesses rapportées à vh) | modèle de base : VzA = −1,5 ; VzB = −2,1 ; VxC = 0,75. Modèle VRS : VzD = −0,2 (début) ; VzN = −0,45 avec (V+v)N = 0,85 ; VzX = −1,5 avec (V+v)X = 1,25 ; VzE = −2,0 (fin) ; VxM = 0,95 (vitesse horizontale qui fait sortir de la zone) | — | idem, Table 4 et Fig. 37 ; construction des courbes dans les étapes 3.2.x qui précèdent la Table 4 | mesuré (ajustement publié) |
| **V4** Mise en œuvre temps réel recommandée | calculer v(Vx, Vz) hors ligne en table, puis interpoler ; la vibration se rend en variation de poussée ou d'écoulement induit | — | idem, section « Model for real-time simulation » | recommandation de l'auteur |
| **V5** vh du préréglage (T = 1,594 N par rotor, R = 0,0635 m, ρ = 1,225) | √(1,594 / (2 · 1,225 · 0,01267)) = **7,17 m/s** | m/s | dérivé de V1 et du jeu retenu | dérivé |
| **V6** Plage de l'état d'anneau tourbillonnaire du préréglage | descente de 1,4 à 14,3 m/s (−0,2 à −2,0 vh) ; noyau instable de 3,6 à 10,7 m/s ; sortie dès Vx > 6,8 m/s | m/s | dérivé de V2, V3 et V5 | dérivé |
| **V7** Effet de sol en stationnaire (Cheeseman & Bennett 1955) | T_IGE/T_OGE = 1/(1 − χ), χ = (R/(4h))², hauteur bornée par un minimum et surplus plafonné (α_ge) en pratique | — | original : [ARC R&M 3021 (catalogue Cranfield AERADE)](https://aerade.cranfield.ac.uk/handle/1826.2/3590). Forme vérifiée dans [arXiv 2604.11463, annexe B.3](https://arxiv.org/pdf/2604.11463) | modèle publié (le PDF original n'a pas pu être téléchargé) |
| **V8** Domaine de l'effet de sol | gain notable pour h ≲ 2R ; hors effet de sol à h ≥ 3R (certains auteurs disent 4R) | — | [Tanner et al., NASA 20160006428, Fig. 2 et texte p. 2](https://ntrs.nasa.gov/api/citations/20160006428/downloads/20160006428.pdf) | mesuré (synthèse) |
| **V9** V7 appliqué au préréglage (R = 0,0635 m) | h = 3 cm → ×1,389 ; 5 cm → ×1,112 ; 6,35 cm (h = R) → ×1,067 ; 10 cm → ×1,026 ; 20 cm → ×1,006 | — | dérivé de V7 ; singulier à h = R/4 = 1,6 cm, donc borner h | dérivé |
| **V10** Effet de sol observé sur un multirotor (7″, h_min 7,2 cm) | k_T apparent ~30 % plus grand près du sol | — | [arXiv 2506.19424, Fig. 7](https://arxiv.org/html/2506.19424v1) | mesuré |
| **V11** Effet de sol propre aux multirotors (corrections d, b, K_b de Sanchez-Cuevas 2017) | **non vérifié** : PDF bloqué (Wiley 403, Zenodo 403, scispace) | — | [Int. J. Aerospace Eng. 2017, 1823056 (notice idUS)](https://idus.us.es/handle/11441/94910) | non trouvé |
| **V12** Formule de Cheeseman & Bennett en vol d'avance (souffle incliné) | non vérifiée (original non lu) | — | — | non trouvé |

---

## 6. Rapport poussée/poids de référence

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **W1** T/W « idéal » d'un mini-quad | 8:1 à 9:1 (poussée statique / masse) | — | [MQTB, « How to Make a Miniquad Fast », 24/03/2017](https://miniquadtestbench.com/how-to-make-a-miniquad-fast.html) | estimé (expérience d'auteur, ère 4S) |
| **W2** T/W minimal recommandé | freestyle ≥ 4:1 ; course ≥ 6:1 | — | [blog uavmodel, 2026-05-20](https://blog.uavmodel.com/fpv-drone-motor-sizing-kv-selection-stator-volume-and-thrust-to-weight-optimization-2026-guide/) | estimé (blog revendeur) |
| **W3** T/W de plateformes de recherche 5″ | 4,1 (Swift, A5) ; ≈ 5 (Agilicious, A6) ; ~4 (Foehn, A3 ; Faessler, A10) | — | A3, A5, A6, A10 | mesuré |
| **W4** Fourchette « 8–12:1 » de la demande | seul 8–9:1 (W1) est sourcé ; **la borne 12:1 n'a pas été trouvée** dans une source vérifiée. Le blog unmannedtechshop, cité par un moteur de recherche pour 8–10:1, ne le dit pas : relu, il refuse toute règle par style | — | [unmannedtechshop, blog T/W](https://www.unmannedtechshop.co.uk/blogs/knowledge-base/fpv-drone-thrust-to-weight-ratio-how-to-calculate-twr) | non trouvé |

---

## 7. Jeu retenu pour le préréglage 5″ freestyle

C'est un jeu cohérent, centré sur **un seul banc mesuré** : le banc MQTB uid 243 (2207, 1790 KV mesurés, tri-pale 5×4.3, 6S, données brutes à 4 ms). Il est complété par les autres lignes là où ce banc se tait. Chaque nombre renvoie à sa ligne.

| Paramètre | Valeur retenue | Origine |
|---|---|---|
| Masse totale m | **0,650 kg** | dans la fourchette A9 (600–750 g). Le poste sourcé fait 482–492 g : moteurs 4 × 34,6 = 138,4 (M8) ; hélices 4 × 5 = 20 (P17) ; cadre 115–125 (A8) ; batterie 209 (B1). Les ~160 g restants (FC/ESC, VTX, caméra, récepteur, GoPro éventuelle) ne sont pas ventilés |
| Bras (centre → moteur), X symétrique | **0,1125 m**, moteurs en (±0,0795 ; ±0,0795) m | A8 : 225 / 2 ; 0,1125/√2 = 0,0795 |
| Inertie Ixx = Iyy | **2,0·10⁻³ kg·m²** | A1/A2 ramené à la masse : moyenne(2,5 ; 2,1)·10⁻³ × 0,650/0,750 = 1,99·10⁻³ (géométrie supposée identique) ; ≥ borne basse 1,00·10⁻³ (§4) ; entre A3 (1·10⁻³) et A4 (3,1·10⁻³) |
| Inertie Izz | **3,7·10⁻³ kg·m²** | 4,3·10⁻³ × 0,650/0,750 = 3,73·10⁻³ ; ≥ 2,00·10⁻³ (§4) ; Izz/Ixx = 1,87, contre 1,76–1,83 en A7 |
| Diamètre d'hélice D (rayon R) | **0,127 m (0,0635 m)**, 5×4.3×3 | P1 |
| k_T | **1,324·10⁻⁶ N/(rad/s)²** | P3 (mesuré) ; T5143S donnerait +5,8 % (P6) |
| k_Q | **1,42·10⁻⁸ N·m/(rad/s)²** (Q/T = 0,0107 m) | P11 (dérivé à 100 %) ; recoupé par 0,0120 en P8 (5150, pas plus fort), 0,0128 en P14 (bas Re) et 0,01 en A3 |
| Chute de poussée avec l'avance | CT(J)/CT0 d'après P23 ; J de poussée nulle entre 0,73 et 0,91 (P23, P24) | UIUC à bas Re ; **à remplacer** si des données FPV à pleine échelle apparaissent |
| KV | **1790 tr/min/V** (K_t = 5,335·10⁻³ N·m/A) | M1, M22 ; cohérent avec P1 et P11. Un 1750 « étiqueté » mesure 1780–1840 (M2) |
| R_m (moteur) | **0,074 Ω** | M4 |
| R_eff (ESC + fils + moteur), à mettre dans le modèle U = ω/KV + R·I | **0,101 Ω** | M20 ; ferme le banc (ci-dessous) |
| I0 | **1,15 A** (mesuré sous 10 V) | M6 |
| Dynamique du moteur | **premier ordre τ = 0,039 s** ; variante plus fidèle : retard 0,034 s + τ 0,020 s à la montée, retard 0,012–0,015 s + τ 0,025–0,028 s à la descente | M12 ; variante M15 à M18 |
| Accélération maximale du rotor (limiteur optionnel) | +8,2·10⁴ / −3,6·10⁴ rad/s² | M19 |
| Inertie rotor J_r (gyroscopique, couple de lacet de réaction) | **2,3·10⁻⁶ kg·m²** (borne basse, incertitude ~±50 %) | P18 ; ≤ P19 |
| ω maximal (référence) | 3686 rad/s (35 197 tr/min) au banc sous 23,4 V | P15 |
| Batterie | **6S1P, 1300 mAh nominal (1208 mesurés), 209 g** | B1 |
| R_int | **6,1 mΩ par élément (36,6 mΩ le pack)** en modèle simple ; en modèle complet, B6 à B9 avec R0(P̄) | B1 ; B8 et B12 |
| Tension à vide | U0(E) de B7 (E en kJ/Ah, interprétation B10), ou table B13 | B7, B10, B13 |
| Traînée de rotor linéaire | **dx = dy = 0,4 s⁻¹, dz = 0** (×m pour une force) | A3 (Race Quad, 0,4) et A2 ; dans la plage 0,24–0,54 de A10 et 0,18–0,28 de A11 |
| Traînée de cellule quadratique | **c_body = 1,0 ; A = 0,020 m² isotrope** ⇒ ½ρcA = 0,01225 kg/m | A14 (hypothèse d'auteur) et A13 (exemple). **Estimé** : à remplacer par les surfaces projetées du maillage du drone (A16) |
| Effet de sol | V7 avec R = 0,0635 m, h ≥ ~R/2 (borne), plafond du surplus à fixer par le test | V7 à V9 |
| État d'anneau tourbillonnaire | Johnson, V3 avec vh calculé en ligne (7,2 m/s en stationnaire) | V3, V5, V6 |
| Densité de l'air | ρ du modèle atmosphérique du jeu ; 1,225 kg/m³ au niveau de la mer pour les contrôles ci-dessous | — |

### Contrôles de cohérence (dérivés, calcul écrit)

1. **Fermeture du banc.** On résout le régime permanent ω = (2π/60)·KV·(U − R_eff·I), avec I = k_Q ω²/K_t + I0, sous 23,43 V, sans résistance de pack.
   - Modèle : 35 195 tr/min, 1834 g, 37,3 A.
   - Mesure P1 et M11 : 35 197 tr/min, 1822 g, 37,1 A. ✓
   - Cette fermeture est obtenue par construction de R_eff et de k_Q. Elle vérifie la cohérence interne, pas une prédiction.
2. **Stationnaire.**
   - Par rotor : T_h = 0,650 · 9,80665 / 4 = 1,594 N. Alors ω_h = √(1,594 / 1,324·10⁻⁶) = 1097 rad/s, soit 10 475 tr/min (29,8 % de ω_max).
   - Courant de phase : 4,35 A. Tension moteur : 6,29 V. Rapport cyclique : **0,25** sur 25,2 V, **0,28** sur 22,8 V.
   - Au banc MQTB, 162,5 g correspondent à une commande d'environ **19 %** : interpolation linéaire entre 0 % (0 g) et 25 % (218 g) de P1.
   - Un gaz de stationnaire de 20 à 30 % est **plausible, mais non sourcé** : aucune source vérifiée n'a été trouvée.
3. **Puissance en stationnaire.** Le modèle idéal donne 110 W. Deux autres estimations encadrent le vrai chiffre :
   - plateforme Bauersfeld (B14), ramenée en m^1,5 : 130 · (0,650/0,752)^1,5 = 104 W ;
   - banc MQTB : 80 W par moteur pour 218 g ; ramené à 162,5 g en T^1,5, cela fait ~51 W par moteur, soit ~206 W.
   - **Écart connu.** Le modèle moteur continu idéal ignore les pertes de l'ESC et du fer à faible charge, et la hausse de Q/T à bas régime (P9). Il sous-estime donc probablement la consommation en stationnaire jusqu'à environ 2 fois. Pour corriger, adopter le modèle de rendement de Bauersfeld (éq. 9 de 2109.04741, à identifier sur banc) ou un I0(ω).
4. **T/W.**
   - Au banc sans affaissement de tension : 4 · 1,822 · 9,80665 / (0,650 · 9,80665) = **11,2**.
   - Pack à 25,2 V avec R_pack = 36,6 mΩ, en régime permanent : 31 650 tr/min, 30,4 A par moteur, 20,75 V aux bornes, donc **T/W = 9,1**.
   - Pack à 22,8 V (3,8 V par élément) : **T/W = 7,8**.
   - Données T-Motor T5143S sous 22,51 V : 4 · 1,508/0,650 = **9,3**.
   - Le jeu est donc dans la fourchette sourcée W1 (8–9:1) à pleine charge, et passe sous 8 à mi-pack. C'est l'effet attendu de l'affaissement de tension, qui doit rester visible en jeu.
5. **Courant de pointe.** 4 × 30,4 = 122 A, sous les 156 A du pack (1,3 Ah × 120C, B1) et sous la limite de 35,7 A par moteur (M9, 60 s). Le pic de 37,1 A du banc M11 la dépasse légèrement : c'est cohérent avec une alimentation sans affaissement.
6. **Ordre de grandeur de la vitesse de pointe (indicatif).**
   - À 40 m/s, la traînée vaut ~19,6 N (quadratique : 0,01225 · 40²) + 10,4 N (linéaire : 0,4 · 0,65 · 40).
   - La poussée disponible tombe vers 0,3–0,4 × la poussée statique (J ≈ 0,59, P23).
   - Le plafond se situe donc vers 33–35 m/s (120–125 km/h). C'est compatible avec les 131 km/h d'Agilicious (A6).
   - Cette vérification dépend de c·A estimés (A13, A14). Ce n'est pas une validation.

### Lacunes à combler (non trouvées ou estimées)

- CT(J) et CP(J) d'une hélice FPV 5″ à pleine échelle (> 20 000 tr/min) : P21 et P23 sont à bas Reynolds.
- Mesure directe de l'inertie du rotor (cloche + hélice) : P18 n'est qu'une borne basse dérivée.
- Inertie mesurée d'un 5″ *freestyle* de 600–700 g : le jeu ramène à la masse un 5″ de recherche (A1/A2).
- Surfaces projetées et Cd de cellule mesurés (A16). Piste propre au projet : calculer les surfaces projetées à partir du maillage du drone, puis garder c = 1 (A14) comme hypothèse marquée.
- Unités de la Table I de Bauersfeld (B10).
- Formule multirotor de Sanchez-Cuevas (V11) et Cheeseman & Bennett en vol d'avance (V12).
- Réponse moteur en DShot sur ESC 32 bits (M12 est en 4S, M14 en 6S sur alimentation).
- Coefficients du résidu aérodynamique de Swift (A5, P20) : non publiés.
- Borne « 12:1 » du T/W (W4).

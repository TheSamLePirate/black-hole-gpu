> **Annexe de [PLAN-DRONE-SIM-AAA](../PLAN-DRONE-SIM-AAA.md), jalon DS5 « L'air ».**
> **État : recherche, 11 déc. 2026, aucune implémentation.** Rien de ce qui suit n'est codé. Aucun test, e2e ou banc n'a été lancé.
> Les articles ont été lus en texte intégral quand c'est indiqué ; les autres sont signalés « non consulté ».

# L'air du drone FPV 5″ : sources, modèles et chiffres pour DS5

## 0. Conventions

- **ÉTABLI** : chiffre lu dans la source citée (page, équation, figure ou table).
- **DÉRIVÉ** : calculé ici à partir de chiffres ÉTABLIS et du préréglage `FPV5_FREESTYLE` (`src/drone/presets.ts`). Le calcul est écrit.
- **ESTIMÉ** : extrapolation, avis, choix de conception ou chiffre de seconde main. À remplacer par une mesure.
- Repère : celui de `src/drone/` (corps FLU, z vers le haut, axe des rotors). `Vz` < 0 en descente. `vh` = vitesse induite en
  vol stationnaire, `vh = √(T/(2ρA))`. Toutes les vitesses « /vh » sont sans dimension.
- Le pas de la dynamique est fixe : 2 kHz par défaut, 1 à 8 kHz possibles (plan §4.2). Les budgets ci-dessous visent 8 kHz.

## 1. Grandeurs de référence du 5″ (toutes DÉRIVÉES)

Entrées : m = 0,65 kg, k_T = 1,324·10⁻⁶ N/(rad/s)², D = 0,127 m (R = 0,0635 m), ρ = 1,225 kg/m³
([CONSTANTES-5POUCES](CONSTANTES-5POUCES-2026-12-10.md) P1, P3, §7).

| Grandeur | Calcul | Valeur |
|---|---|---|
| Poussée par rotor en stationnaire | m·g/4 | 1,594 N |
| Aire du disque A | πR² | 0,01267 m² |
| ω en stationnaire | √(T/k_T) | 1097 rad/s |
| Vitesse en bout de pale ΩR | 1097 × 0,0635 | 69,7 m/s |
| **vh en stationnaire** | √(1,594 / (2·1,225·0,01267)) | **7,17 m/s** |
| λh = vh/ΩR | 7,17 / 69,7 | 0,103 |
| vh à 50 % / 25 % de la poussée de stationnaire | vh ∝ √T | 5,07 / 3,58 m/s |

**Lecture.** Le pilote FPV descend souvent gaz bas. vh baisse alors, et les seuils de VRS en m/s baissent avec lui (§5).

---

## 2. Traînée des rotors (force H, traînée induite)

**État du code.** `addRotorDrag` (`aero.ts`) applique déjà −k·ω·v⊥ par rotor, k = 0,4·m/(4·ω_h)
(CONSTANTES A2, A3, A10, A11). DS5 n'a pas à changer sa forme. Il doit en borner la validité.

**Modèle.**
- Forme physique (Bangura et al. 2016, éq. 67–68) : `T = c1 ϖ² [c2 (1 + 3/2 µ²) − λ]` et
  `H = −c1 µ ϖ² [2c3/(c1 c0) − θ0 λ + 2/3 λ²]`, avec µ = V⊥/(ϖR). Comme µ ∝ V⊥/ϖ, **H ∝ ϖ·V⊥ au premier ordre**. C'est la
  forme de `addRotorDrag`. ÉTABLI (forme).
- Gain de poussée en vol de translation (portance de translation) : `c = c_cmd + k_h·v_h²`, v_h la vitesse dans le plan des
  rotors. **k_h = 0,009 m⁻¹** (poussée massique) sur un 610 g à hélices 6″, T/W 4. Les auteurs le jugent d'effet mineur
  (Faessler et al. 2018, éq. 5, §VII-C). ÉTABLI.
- Exemple DÉRIVÉ : à 20 m/s dans le plan, k_h·v² = 3,6 m/s², soit +37 % de g. Ce n'est pas négligeable pour un 5″ rapide.
  L'extrapolation de 3 m/s à 20 m/s reste ESTIMÉE.

**Validité.**
- Faessler a identifié sa traînée sur des cercles à environ 3 m/s (CONSTANTES A10). Hattenberger et al. l'ont mesurée en
  soufflerie de 2 à 9 m/s (A11). ÉTABLI.
- NeuroBEM : les modèles linéaires « montrent un biais croissant aux vitesses élevées » (Bauersfeld et al. 2021, §I). Leur
  appareil (752 g, 5″ tri-pale) a volé jusqu'à 18 m/s. ÉTABLI.
- **Au-delà de 10 m/s, aucune mesure de la traînée de rotor d'un 5″ n'a été trouvée.** La traînée quadratique de la cellule
  domine alors, et son c·A est encore ESTIMÉ (CONSTANTES A13, A14).

**Sources.** Bangura, Melega, Naldi, Mahony 2016 ; Faessler, Franchi, Scaramuzza 2018 ; Hattenberger et al. 2022 ;
Bauersfeld et al. 2021 (NeuroBEM).

**Test proposé.** À 3 m/s en palier sans vent : décélération libre (gaz de stationnaire tenus) ≈ d·v = 0,4 × 3 = 1,2 m/s²
(DÉRIVÉ de A3). Témoin négatif : à vitesse nulle, aucune force H. À 20 m/s, comparer la part rotor / cellule et l'écrire.

---

## 3. Perte de poussée selon J

### 3.1 Flux axial (montée, vol rapide incliné)

**État du code.** `propForces` (`prop.ts`) applique C_T(J) et C_P(J) quadratiques, ajustés sur l'UIUC DA4052 5×3.75 tri-pale à
bas Reynolds (CONSTANTES P21–P24). J < 0 est ramené à 0. C'est la place du VRS (§5).

**Ordres de grandeur DÉRIVÉS.** À 30 m/s, assiette 50°, la composante axiale vaut ≈ 23 m/s. À 35 000 tr/min (583 tr/s),
J = 23/(583 × 0,127) ≈ 0,31, et C_T/C_T0 ≈ 0,80 d'après P23 interpolé.

**Validité.** Données UIUC de 1 478 à 7 947 tr/min, soit 4 à 5 fois sous le régime FPV (CONSTANTES P22). ÉTABLI. Leur
transposition au 5″ à pleine échelle reste ESTIMÉE (CONSTANTES « Lacunes »).

### 3.2 Flux oblique et dans le plan

- Gill & D'Andrea 2019 donnent deux modèles explicites des efforts d'une hélice en flux oblique (poussée, H, couple, moments) :
  BET + quantité de mouvement sous forme fermée (9 paramètres), et un développement d'ordre 2 en (λc, µ) (14 paramètres).
  Mesures : 19 hélices en soufflerie, 0–18 m/s, 150–600 rad/s, angle −10° à 90°, points µ > 0,3 ou λc > 0,3 écartés.
  R² médian > 0,93 pour la poussée, H et le couple. ÉTABLI (résumé de l'article ; tables A1–A6 non recopiées).
- Leurs hélices font 8–9″ et tournent 5 à 6 fois moins vite qu'un 5″ FPV. Leur usage pour nous reste ESTIMÉ.
- Bogaerts 2023 (5″ HQ 5×4.5×3 et 5×5×3, soufflerie axiale −25 à +25 m/s, 3 000–20 000 tr/min) : les dérivées de la poussée
  et du couple par rapport à la vitesse restent positives sur tout le domaine. ÉTABLI (résumé et chap. 6, p. 79). Ce sont les
  **seules mesures en soufflerie d'un rotor 5″ FPV trouvées**. Le mémoire publie des cartes (splines), pas de table numérique.

**Test proposé.** Montée verticale plein gaz : la vitesse limite sort de C_T(J) et de la traînée. Comparer à un journal
Blackbox réel quand il existera (« à mesurer »). Témoin : à J = 0, `propForces` rend exactement k_T·ω².

---

## 4. Effet de sol, de plafond et de mur

**Modèles (rapport T_IGE/T_OGE à puissance ou régime constant, z = hauteur du plan du rotor).**

| Modèle | Forme | Source |
|---|---|---|
| Cheeseman & Bennett (rotor seul, avec vitesse) | `1 / (1 − (R/4z)² / (1 + (V/vi)²))` | Kan et al. 2019, éq. 4. ÉTABLI |
| Hayden (données d'hélicoptère) | `0,9926 + 0,03794 / (z/2R)²` | Kan éq. 5. ÉTABLI |
| Li et al. (correction) | `T_in/T_out = 1 − ρ (R/4z)²`, ρ = 8,6 (Li) ; ρ* = 3,4 (refit de Kan) | Kan éq. 6, p. 4. ÉTABLI |
| Sánchez-Cuevas (multirotor) | `[1 − (R/4z)² − R²z/√(d²+4z²)³ − (R²/2) z/√(2d²+4z²)³ − 2R²z/√(b²+4z²)³·K_b]⁻¹`, **K_b = 2** | Kan éq. 7. ÉTABLI |
| Kan « modèle 1 », basse vitesse (V/vh ≤ 1,2) | `T_IGE/T_h = (1 − 3R/(25z)) / (1 + 3/50 (V/vh)³)` | Kan éq. 11. ÉTABLI |
| Yang et al. (forme simple) | `f_G = g2/(h² + g1) · T` le long de z corps | Yang et al. 2025, éq. 7–8. ÉTABLI (g1, g2 dans leurs annexes, non lus) |
| Plafond | `1 / (1 − (1/a1)(R/(a2 + z))²)`, a1 = 6,924 m⁻¹, a2 = 0,03782 m | Sánchez-Cuevas et al. 2019, §3.1. ÉTABLI tel qu'imprimé |

**Chiffres pour notre géométrie (DÉRIVÉS ; d = 0,159 m entre rotors voisins, b = 0,225 m en diagonale).**

| z/R | z | C&B (V = 0) | Kan modèle 1 | Hayden | Sánchez-Cuevas |
|---|---|---|---|---|---|
| 0,5 | 3,2 cm | 1,33 | 1,32 | 1,60 | 1,47 |
| 1 | 6,4 cm | 1,07 | 1,14 | 1,14 | 1,19 |
| 2 | 12,7 cm | 1,016 | 1,064 | 1,031 | 1,10 |
| 5 | 31,8 cm | 1,003 | 1,025 | 1,0 | 1,03 |

**Résultats de mesure.**
- Kan et al. 2019 (AscTec Hummingbird pour l'ajustement, Crazyflie pour la validation ; 0–8 m/s ; 0,05–0,5 m) :
  l'influence du sol est **visible jusqu'à z = 5R**, bien plus haut que ne le prédit Cheeseman & Bennett. C&B prédit une
  poussée requise trop forte. Aucun des quatre modèles existants ne décrit le vol en translation près du sol (p. 4–5). ÉTABLI.
- Yang et al. 2025 : la force additionnelle reste portée par l'axe z du corps, quelle que soit l'inclinaison (corrélation de
  Spearman 0,0054). L'effet de sol partiel crée un **couple de redressement**, qui ramène l'appareil à plat. ÉTABLI (§V).
- Sánchez-Cuevas 2019 : l'effet de mur est négligeable. L'effet de plafond est brutal et **aspire** le rotor vers la surface
  (§2.2). ÉTABLI (qualitatif). Les constantes a1, a2 viennent d'un rotor non précisé dans ce texte ; leurs unités sont
  incohérentes telles qu'imprimées. Leur usage pour un 5″ est ESTIMÉ.

**Pour notre modèle (ESTIMÉ, choix à faire en DS5).**
- Facteur **par rotor**, à partir de la distance au sol mesurée le long de son axe dans le jeu de collisions (`colliders.ts`) :
  l'effet partiel et le couple de redressement en sortent sans terme ajouté (principe « jamais un interrupteur », plan §1).
- Choisir Kan modèle 1, ou Sánchez-Cuevas : ce sont les seuls ajustés sur des multirotors. C&B sous-estime l'effet au-delà
  de z/R = 1.
- Borner z/R ≥ 0,5 : sous ce seuil, les formules divergent ou ne sont pas mesurées.
- Le plafond se traite de la même manière (sous un pont), à confirmer par une mesure.

**Test proposé.** Stationnaire gaz fixes, descente lente vers le sol : le gain de poussée à z/R = 1 doit tomber dans
[1,07 ; 1,19] (table ci-dessus), et l'effet doit disparaître sous 3 % au-delà de 5R (Kan). Témoin négatif : au-dessus de 1 m,
aucun écart. Témoin d'effet partiel : un seul rotor au-dessus d'un bord de toit produit un couple qui ramène le drone à plat.

---

## 5. Descente dans son sillage : VRS et état de sillage turbulent

### 5.1 Modèle de vitesse induite

- **Johnson 2005 (NASA/TP-2005-213477)** : modèle empirique de la vitesse induite moyenne en VRS. Il est conçu pour
  le temps réel (p. 14, 17), et ses vitesses sont normalisées par vh. ÉTABLI.
  - Courbe de base sans singularité (p. 14) : `Vz + v = Vz (a Vz² − b + c Vx²)` pour `1,5 Vx² + (2Vz + 3)² < 1`, avec
    **a = 0,373, b = 0,991, c = 0,598**.
  - Modèle VRS complet : polynômes de degré 3 par morceaux (Table 3, p. 23), `v = κ (v_base + f Δv_vrs)`.
  - Paramètres (Table 4, p. 24) : `VzA = −1,5 ; VzB = −2,1 ; VxC = 0,75 ; VzD = −0,2 ; VzN = −0,45 ; (V+v)N = 0,85 ;
    VzX = −1,5 ; (V+v)X = 1,25 ; VzE = −2,0 ; VxM = 0,95`.
  - **Le VRS instable s'étend de Vz/vh = −0,45 à −1,5 en descente verticale. Il disparaît au-delà de Vx/vh = 0,95.**
  - κ en stationnaire : 1,10 à 1,15 (p. 3). Le VRS « s'échelonne d'abord avec vh » ; solidité et vrillage sont secondaires (p. 14).
  - **Retard de l'écoulement** (p. 15–16) : `τ d(δv)/dt + δv = v_QS − v_TRIM`, `τ = τ_rev·2π/Ω`, loi générale
    **τ_rev = 0,7/λh** (τ = 14 tours pour le D6075, 9 tours pour le V-22).
  - Mise en œuvre conseillée : table (Vx/vh, Vz/vh) interpolée en temps réel (p. 17). Le bruit qui précède le VRS est un indice
    important. On peut le rendre par une fluctuation de poussée ou de vitesse induite au spectre convenable (p. 17).
- **Polynôme de Leishman**, repris par NeuroBEM (éq. 19, p. 5 ; source citée : Hoffmann et al. 2007), avec x = v_z,descente/vh :
  `ṽi = vh (1 + 1,125x − 1,372x² + 1,718x³ − 0,655x⁴)`, puis `vi = max(ṽi, vh)`. VRS si `0 < v_z/vi < 2` (éq. 18). ÉTABLI.
  Valeurs DÉRIVÉES : vi/vh = 1,39 / 1,82 / 2,08 à x = 0,5 / 1 / 1,5. Le débit à travers le disque (Vz + vi)/vh vaut
  0,89 / 0,82 / 0,58. Le livre de Leishman (*Principles of Helicopter Aerodynamics*) n'a pas été consulté.

**Valeurs DÉRIVÉES pour le 5″.**
- Retard : τ_rev = 0,7/0,103 = 6,8 tours, soit **τ ≈ 39 ms** à ω = 1097 rad/s. C'est l'ordre de la constante du moteur
  (CONSTANTES M12–M18). L'extrapolation d'une loi d'hélicoptère à un rotor de 5″ reste ESTIMÉE.
- Bande du VRS en descente verticale : 3,2 à 10,7 m/s aux gaz de stationnaire ; **1,6 à 5,4 m/s à 25 % de la poussée**.
- Sortie latérale : Vx > 0,95 vh, soit 6,8 m/s aux gaz de stationnaire et 3,4 m/s gaz bas.

### 5.2 Perte de poussée et fluctuations mesurées

| Mesure | Valeur | Source | Statut |
|---|---|---|---|
| Perte de poussée moyenne maximale (multirotor à pas variable, 1,68 kg, R = 0,143 m, vh = 5,12 m/s) | **T_m/T_θ = 0,80 à Vz = −6,5 m/s (Vz/vh ≈ −1,2)** | Veismann et al. 2021, p. 10, fig. 8 (Table 1, p. 8) | ÉTABLI |
| Même campagne en CFD (RotCFD) | perte maximale à Vz/vh = −0,65 | Veismann, p. 13 | ÉTABLI |
| Écart-type normalisé de la poussée | **0,025 en stationnaire → 0,10 en descente** (fenêtre de 10 s, données à 30 Hz, rien au-dessus de 15 Hz) | Veismann, p. 11, fig. 8 | ÉTABLI |
| Oscillations d'attitude, contrôleur à plat | ±10° à 6 m/s de descente | Veismann, p. 10 | ÉTABLI |
| Accord avec Johnson | (vi + vz)/vh mesuré conforme au modèle avec κ = 1,15 | Veismann, fig. 9 | ÉTABLI |
| Rotor 5″ isolé : chute de poussée en VRS | à rapport d'avance constant, **µ = v/(ωR) ≈ 0,14** ; frontières des états sur des droites µ = cte | Bogaerts 2023, p. 39–40, fig. 4.1 (µ = 2v/(ωD), éq. 4.1) | ÉTABLI (amplitude non chiffrée en texte) |
| Même rotor : couple réduit en VRS | oui | Bogaerts, fig. 4.2 | ÉTABLI (qualitatif) |
| Même rotor : fluctuations | dès que la descente commence (pré-VRS), maximales en VRS, croissantes avec ω ; petites en sillage turbulent et en moulinet | Bogaerts, chap. 6, p. 79 | ÉTABLI (qualitatif) |
| Fluctuations d'hélicoptères en VRS (souffleries) | ΔT/T de 30 à 52 % (rotor basculant, plan image) ; jusqu'à 91 % (rotor isolé, 80–90°) ; contours de Washizu à 15 % et 30 % | Johnson, p. 13 | ÉTABLI |
| Frontière d'un petit quad (Parrot Mambo, 63 g, vh = 1,54 m/s) | instable à 0,6 m/s de descente (≈ 0,39 vh) ; zone interdite où ΔT/T ≥ 10 % ; règle d'évitement `|v_H| tan 20° ≥ v_z` | Talaeizadeh et al. 2019, éq. 9, fig. 18 | ÉTABLI (un seul vol, sans statistique) |

**Recoupement DÉRIVÉ.** µ = 0,14 aux gaz de stationnaire du 5″ donne v = 0,14 × 69,7 = 9,8 m/s, soit 1,36 vh. C'est dans
la bande de Johnson (0,45–1,5 vh), près du maximum de perte de Veismann (1,2 vh). En J (UIUC), µ = 0,14 vaut J = π·µ ≈ −0,44.

**Attention à la référence de la perte.** Veismann compare la poussée mesurée à celle qu'un modèle calé en stationnaire prédit
au même pas et au même régime. Le « ≤ 20 % » du plan se lit donc **à régime constant, contre la poussée à J = 0**. C'est la
valeur que `propForces` rend aujourd'hui pour J < 0. Bogaerts trouve qu'au régime fixe la poussée croît en moyenne avec la
vitesse de descente, avec un creux en VRS. La perte se mesure donc contre la courbe sans VRS (`f = 0` chez Johnson), pas
contre la poussée de stationnaire.

**Pour notre modèle (ESTIMÉ).** Par rotor et à chaque pas :
1. vh_i à partir de la poussée courante du rotor.
2. Vz, Vx de l'air au moyeu (vent compris).
3. v_QS par la table de Johnson.
4. Retard du premier ordre, τ ≈ 39 ms à l'échelle de ω.
5. Poussée par un C_T(λ) de type BET (`T ∝ θ0,75/3 − λ/2`) au lieu du C_T(J) seul.

La perte et l'instabilité en sortent alors sans interrupteur. Variante moins coûteuse : un facteur de poussée tabulé sur
(Vz/vh, Vx/vh), calé sur Veismann et Bogaerts. Elle est moins physique, et le retard est alors perdu.

**Tests proposés.**
- Descente verticale régime fixe : poussée moyenne minimale entre 0,80 et 0,90 × la courbe sans VRS. La perte doit être
  maximale vers Vz/vh = −0,65 à −1,36 (CFD de Veismann, Bogaerts), et au plus 20 % (Veismann).
- Témoin négatif : montée, et descente avec Vx > 0,95 vh, sans perte.
- Écart-type de poussée par rotor : 0,10 ± 0,03 de la moyenne en VRS, ≤ 0,03 en stationnaire.

---

## 6. Propwash

**Ce que dit la littérature.**
- Bogaerts 2023 est le seul travail trouvé sur le propwash d'un 5″ freestyle : quad sur cardan, vols avec lest, rotors HQ
  5×4.5×3. Ses conclusions (chap. 6, p. 79) :
  - les fluctuations du rotor isolé n'expliquent qu'**une partie** des oscillations mesurées ;
  - la poussée ne chute jamais par décrochage (∂T/∂ω reste > 0) ;
  - ∂T/∂ω s'effondre entre µ = 0,15 et 0,2, et le gain effectif du contrôleur avec lui ;
  - le modèle complet (11 états) ne devient jamais instable en roulis ni en tangage.
  ÉTABLI.
- Fréquences des oscillations en vol (Bogaerts, Table 5.1, p. 72). ÉTABLI. Aucune corrélation trouvée avec la vitesse de
  descente, le régime ou le lest.

  | Axe | Fréquence centrale | Fréquence de pic |
  |---|---|---|
  | Roulis | 14,7 ± 3,8 Hz | 9,3 ± 4,3 Hz |
  | Tangage | 12,7 ± 4,1 Hz | 7,1 ± 3,4 Hz |
  | Lacet | 23,6 ± 5,9 Hz | 11,2 ± 10,0 Hz |

- Résonances du cadre vers 90 et 150 Hz (Bogaerts §4.6). Le modèle n'est valable que sous 80 Hz. ÉTABLI.
- Le VRS se manifeste par des fluctuations lentes, de l'ordre de plusieurs tours de rotor (Veismann, p. 11 ; Johnson,
  Table 2 : quelques Hz en hélicoptère). ÉTABLI.
- Liftoff a rendu le propwash artificiel, parce que son contrôleur parfait l'effaçait
  ([RECHERCHE-SIMULATEURS](RECHERCHE-SIMULATEURS-2026-12-10.md) §1, annexe point 4). ÉTABLI (témoignage).

**Modèle proposé (ESTIMÉ).** Le propwash n'est pas un effet à part. Il naît de trois sources :
1. le VRS par rotor avec son retard (§5) ; chaque rotor a sa propre Vz au moyeu (ω × r compris), donc l'effet est asymétrique ;
2. une **fluctuation stochastique par rotor**, nulle en montée et en air calme non perturbé, qui croît de 0,025 à 0,10 × T de
   l'entrée au cœur du VRS, puis retombe en sillage turbulent ;
   - son spectre est un bruit filtré, de bande ≈ 2–20 Hz (ESTIMÉ, à partir de Bogaerts Table 5.1 et de Veismann) ;
   - la graine est fixe, pour des vols rejouables (comme `wind.ts`) ;
3. la turbulence locale de l'air (§7, §8), échantillonnée à chaque rotor et non au centre.

La part liée au rotor voisin et au cadre n'a pas de modèle publié pour un 5″ (Bogaerts). Elle reste à mesurer.

**Test proposé (critère du plan).** Mesurer la densité spectrale du gyro filtré entre 5 et 30 Hz.
- Témoin positif : descente verticale gaz bas, à Vz/vh ≈ −1. La puissance gyro doit être au moins 10 fois celle du
  stationnaire (ESTIMÉ ; Veismann mesure un écart-type de poussée ×4, soit une puissance ×16). La fréquence centrale doit être
  dans 13 ± 5 Hz en roulis et tangage (Bogaerts).
- Témoins négatifs : même descente avec Vx > 0,95 vh, montée, stationnaire en air calme. Puissance ≤ 1,5 × le stationnaire.

---

## 7. Vent et turbulence (Dryden)

**Ce qui existe (`src/wind.ts`, à réutiliser).**
- Vent moyen en loi de puissance.
- Turbulence de Dryden basse altitude, MIL-HDBK-1797 : `Lw = h`, `Lu = h/(0,177 + 0,000823h)^1,2` (h en ft),
  `σw = 0,1·W20`, `σu = σw/(0,177 + 0,000823h)^0,4`.
- Rafales en 1 − cos. Graine fixe.
- Chaque composante est un **filtre du premier ordre**, avancé à `max(V, 5 m/s)`. La hauteur est bornée à 1 m.
  `dynamics.ts` reçoit déjà `env.wind` (air relatif au centre).

**Référence (MIL-F-8785C, MIL-HDBK-1797, via la documentation MathWorks).** ÉTABLI.
- `Hu(s) = σu √(2Lu/(πV)) / (1 + (Lu/V)s)`.
- `Hv`, `Hw` du **second ordre** : `σ √(L/(πV)) (1 + √3 (L/V)s) / (1 + (L/V)s)²`. MIL-HDBK-1797 double L sur v et w.
- W20 = 15 / 30 / 45 nœuds pour une turbulence légère / modérée / forte.
- Hypothèse de turbulence figée : l'intensité doit rester petite devant la vitesse de l'appareil.

**Chiffres DÉRIVÉS à basse hauteur.**

| h | Lu | Lw | σu/σw |
|---|---|---|---|
| 3 m (10 ft) | 23 m | 3 m | 1,96 |
| 10 m | 67 m | 10 m | 1,89 |
| 30 m | 153 m | 30 m | 1,72 |

Turbulence légère (W20 = 7,7 m/s) : σw = 0,77 m/s et σu ≈ 1,5 m/s à 3 m.

**Écarts à traiter en DS5 (ESTIMÉS).**
- Un drone en stationnaire viole l'hypothèse figée. Le champ doit défiler à la **vitesse de l'air relatif** (vent moyen
  compris), et non à la vitesse sol avec un plancher de 5 m/s. À vérifier : ce que l'appelant passe comme `V`.
- Les composantes v et w devraient être du second ordre (spécification).
- La spécification ne descend pas sous 10 ft : sous 3 m, le sol et les obstacles (§8) décident.
- Un 5″ fait 0,35 m d'envergure : les termes de gradient (p, q, r) de Dryden sont faibles. Il vaut mieux échantillonner le
  même champ aux quatre moyeux, ce qui sert aussi le §6.

**Test proposé.** Spectre de la vitesse de vent générée contre `Hu`, `Hw` (pente et coupure à V/L) sur 10 min simulées.
Témoin : W20 = 0 donne exactement un air calme. Stationnaire dans un vent de 5 m/s : le spectre défile à 5 m/s.

---

## 8. Sous le vent des obstacles

- Cube posé au sol (Martinuzzi & Tropea 1993, repris par Krajnović & Davidson 2002, Table 2) : décollement en tête à
  X_F = 1,04 H, **recollement derrière le cube à X_R = 1,61 H**, lâcher de tourbillons latéraux à **St = 0,145**
  (f = St·U/H), à Re = 4·10⁴. ÉTABLI.
  - Exemple DÉRIVÉ : immeuble de 10 m, vent de 5 m/s → zone de recirculation ≈ 16 m, tourbillons à 0,07 Hz.
- Haies et brise-vent (Heisler & DeWalle 1988, **non consulté**, cité par des revues de vulgarisation) : vent réduit sur
  10–30 H à l'aval ; zone calme puis zone de sillage plus turbulente que l'écoulement amont ; au-delà de 60 % de densité, la
  turbulence aval augmente. ESTIMÉ (seconde main).
- **Modèle proposé (ESTIMÉ).** Pour chaque collider du voisinage (`colliders.ts`, `world-colliders.ts`), un volume de sillage
  sous le vent, avec trois zones :
  - recirculation sur 1,6 H : vent moyen réduit, voire inversé près du sol ;
  - récupération jusqu'à ≈ 10 H ;
  - turbulence d'intensité accrue sur toute la longueur, tourbillons à St·U/H.
  Les coefficients sont à caler sur une source CFD ou de soufflerie ouverte. Aucune n'a été retenue ici.

**Test proposé.** Stationnaire à 0,5 H derrière un bloc, vent de 5 m/s : vent moyen local < 30 % du vent libre (ESTIMÉ),
écart-type plus fort qu'en champ libre. Témoin : le même point au vent du bloc n'est pas affecté.

---

## 9. Coût en temps réel (8 kHz, 4 rotors)

- NeuroBEM : un modèle polynomial s'évalue en ≈ 1 µs ; le BEM complet en ≈ 100 µs, à cause de la résolution implicite de
  la vitesse induite (p. 9). ÉTABLI. À 8 kHz × 4 rotors, le BEM coûterait 3,2 s de calcul par seconde : il est exclu.
- Johnson recommande une table interpolée (p. 17). Par rotor : une interpolation bilinéaire, un filtre du premier ordre, un
  tirage gaussien filtré. Les effets de sol et de sillage se lisent par une requête au jeu de collisions **par image**, et non
  par pas (plan §4.5). ESTIMÉ : quelques dizaines de ns par rotor et par pas. Non mesuré.

---

## 10. Ce qui manque / à mesurer

| Manque | Pourquoi il compte | Piste |
|---|---|---|
| C_T, C_P d'un 5″ tri-pale à > 20 000 tr/min, J de −0,6 à +0,8 | §3 et §5 reposent sur des données à bas Re ou des cartes sans table | Banc de poussée en soufflerie ; demander les données de Bogaerts (TU Delft) |
| Amplitude de la chute de poussée du 5″ en VRS | Bogaerts la montre en carte, sans chiffre en texte | Relire la fig. 4.1 du mémoire (numérisation) ou demander les données |
| Traînée de rotor d'un 5″ au-delà de 10 m/s | §2 : validité de −k·ω·v⊥ | Journal de vol rapide (Blackbox + GPS) |
| Effet de sol mesuré sur un 5″ (R = 6,35 cm, disque chargé) | Quatre modèles, de 1,07 à 1,19 à z/R = 1 | Vol stationnaire bas, journal du gaz |
| Constantes du plafond pour un 5″ | a1, a2 d'un autre rotor, unités douteuses | Lire Sánchez-Cuevas 2017 (ICUAS, ponts) ; mesure sous un pont |
| Spectre du propwash (gyro) d'un 5″ en vol libre | Bogaerts : sur cardan avec lest | Journaux Blackbox publics en descente gaz bas |
| Part rotor–rotor et cadre dans le propwash | « isolé = une partie » (Bogaerts) | Aucune source trouvée |
| Retard τ de l'écoulement d'un petit rotor | 39 ms extrapolé d'hélicoptères | Échelon de descente sur banc |
| Sillage d'immeuble et de haie : coefficients | §8 entièrement ESTIMÉ | Base CFD ouverte (à chercher) ; Heisler & DeWalle original |
| Licence des données NeuroBEM et Gill & D'Andrea | Seulement si on les intègre | Non vérifiée ; ne rien embarquer avant |

---

## 11. Références

- Bangura M., Melega M., Naldi R., Mahony R. (2016). *Aerodynamics of Rotor Blades for Quadrotors.* arXiv:1601.00733 — lu
  (§4.4, éq. 67–69). https://arxiv.org/abs/1601.00733
- Bauersfeld L., Kaufmann E., Foehn P., Sun S., Scaramuzza D. (2021). *NeuroBEM: Hybrid Aerodynamic Quadrotor Model.* RSS 2021 —
  lu. https://arxiv.org/abs/2106.08015 ; données : https://rpg.ifi.uzh.ch/NeuroBEM.html (licence non vérifiée)
- Bogaerts C.B. (2023). *Towards a Better Understanding of Attitude Oscillations Experienced by Quadcopters In Axial Descent.*
  Mémoire de master, TU Delft — lu (chap. 4–6). https://resolver.tudelft.nl/uuid:e868d941-42e5-46c0-b706-c21a6bece0da
- Cheeseman I., Bennett W. (1955). *The effect of the ground on a helicopter rotor in forward flight.* ARC R&M 3021 —
  non consulté ; formule lue dans Kan et al. et Sánchez-Cuevas et al.
- Faessler M., Franchi A., Scaramuzza D. (2018). *Differential Flatness of Quadrotor Dynamics Subject to Rotor Drag.* RA-L —
  lu. https://arxiv.org/abs/1712.02402
- Gill R., D'Andrea R. (2019). *Computationally Efficient Force and Moment Models for Propellers in UAV Forward Flight
  Applications.* Drones 3(4):77 — lu (résumé détaillé). https://www.mdpi.com/2504-446X/3/4/77
- Hattenberger G., Bronz M., Condomines J.-P. (2022). *Evaluation of drag coefficient for a quadrotor model.* IMAV 2022 — lu
  (via CONSTANTES A11). https://www.imavs.org/papers/2022/4.pdf
- Heisler G.M., DeWalle D.R. (1988). *Effects of windbreak structure on wind flow.* Agric. Ecosyst. Environ. 22/23:41–69 —
  non consulté (seconde main : https://nfs.unl.edu/how-windbreaks-work).
- Johnson W. (2005). *Model for Vortex Ring State Influence on Rotorcraft Flight Dynamics.* NASA/TP-2005-213477 — lu
  (p. 13–17, Tables 3–4). https://rotorcraft.arc.nasa.gov/Publications/files/Johnson%20TP-2005-213477.pdf
- Kan X., Thomas J., Teng H., Tanner H.G., Kumar V., Karydis K. (2019). *Analysis of Ground Effect for Small-scale UAVs in
  Forward Flight.* RA-L — lu. https://par.nsf.gov/servlets/purl/10181219
- Krajnović S., Davidson L. (2002). *Large-Eddy Simulation of the Flow Around a Bluff Body.* AIAA J. 40(5) — lu (Table 2,
  données de Martinuzzi & Tropea 1993). https://www.tfd.chalmers.se/~lada/postscript_files/sinisa-aiaa.pdf
- Leishman J.G. *Principles of Helicopter Aerodynamics* (2ᵉ éd., Cambridge UP) — non consulté ; polynôme lu dans NeuroBEM.
- MathWorks. *Dryden Wind Turbulence Model (Continuous)* (formules de MIL-F-8785C et MIL-HDBK-1797) — lu.
  https://www.mathworks.com/help/aeroblks/drydenwindturbulencemodelcontinuous.html
- Sánchez-Cuevas P.J., Martín V., Heredia G., Ollero A. (2019). *Aerodynamic Effects in Multirotors Flying Close to Obstacles:
  Modelling and Mapping.* ROBOT 2019 — lu (préprint).
  https://zenodo.org/records/3647908/files/Multirotor%20aerodynamic%20effects%20close%20to%20obstacles-preprint.pdf
- Sánchez-Cuevas P.J., Heredia G., Ollero A. (2017). *Characterization of the Aerodynamic Ground Effect and Its Influence in
  Multirotor Control.* Int. J. Aerospace Eng. 2017:1823056 — non consulté (accès refusé) ; formule lue dans Kan et al.
  https://idus.us.es/handle/11441/94910
- Talaeizadeh A., Antunes D., Pishkenari H.N., Alasty A. (2019). *Optimal-time Quadcopter Descent Trajectories Avoiding the
  Vortex Ring and Autorotation States.* arXiv:1909.09069 — lu (résumé détaillé). https://arxiv.org/abs/1909.09069
- Veismann M. et al. (2021). *Axial Descent of Variable-Pitch Multirotor Configurations.* VFS Forum 77 — lu (p. 8–13).
  https://rotorcraft.arc.nasa.gov/Publications/files/77-2021-0193_Veismann.pdf
- Yang T. et al. (2025). *Ground-Effect-Aware Modeling and Control for Multicopters.* arXiv:2506.19424 — lu (§V).
  https://arxiv.org/abs/2506.19424
- UIUC Propeller Data Site, vol. 2 — déjà cité dans [CONSTANTES-5POUCES](CONSTANTES-5POUCES-2026-12-10.md) P21–P24.
  https://m-selig.ae.illinois.edu/props/propDB.html

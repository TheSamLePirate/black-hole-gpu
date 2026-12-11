> **Annexe de [PLAN-DRONE-SIM-AAA](../PLAN-DRONE-SIM-AAA.md), lot DS7 (famille « drone photo »)** — recherche web et analyse
> de journaux datées du 11 décembre 2026 UTC. Elle sert aux deux préréglages sans marque du jeu, **« drone photo 250 g »**
> (classe EASA C0) et **« drone photo 720 g »** (classe C1). L'annexe cite les produits réels qui servent de sources ; le jeu
> ne porte aucun nom de marque (plan §6, §11.2 Q5). **Règle : aucune constante inventée.** Chaque valeur porte sa source et
> sa nature, comme dans [CONSTANTES-5POUCES](CONSTANTES-5POUCES-2026-12-10.md) :
> - *constructeur* : fiche technique ou manuel du fabricant (ou fiche revendeur qui la recopie, dite comme telle) ;
> - *mesuré* : banc, article, base de données d'essais ;
> - *observé* : statistique tirée des **104 journaux de vol DJI Fly de l'Air 3S du propriétaire** (§3), sans contrôle des
>   conditions (vent, réglages « gain et expo » du pilote inconnus) ;
> - *dérivé* : calculé ici à partir de lignes sourcées, calcul écrit ;
> - *ESTIMÉ* : hypothèse d'auteur, avec son raisonnement ; à remplacer.
>
> Aucun code n'a été modifié. Les statistiques des journaux ont été calculées en lecture seule (Bun et Python, scripts jetables
> non commités) ; leurs filtres sont écrits en §3 pour être refaits. Les journaux ne sont pas publics : aucune coordonnée ni
> aucun numéro de série n'est recopié ici.

# Constantes physiques des drones photo 250 g et 720 g

Les sources et leurs conditions :

- **DJI, fiches techniques et manuels.** [Mini 4 Pro, manuel EN v1.0 (2023-12-21)](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf)
  (« Specifications » p. 104–106, « C0 Certification » p. 115) ; [Mini 4 Pro specs](https://www.dji.com/mini-4-pro/specs) ;
  [Air 3S, manuel EN (2026-04-23)](https://dl.djicdn.com/downloads/DJI_Air_3S/UM/20260423/DJI_Air_3S_um_en.pdf)
  (§5.1 « Flight Mode », §7.11 « C1 Certification » p. 87–88) ; [Air 3S specs](https://www.dji.com/air-3s/specs) ;
  [Air 3 specs](https://www.dji.com/air-3/specs).
- **Fiches revendeur recopiant DJI** (Clifton Cameras), pour les modèles dont la page DJI ne se charge plus en texte :
  [Mini 3 Pro](https://www.cliftoncameras.co.uk/uploads/specifications/DJI%20Mini%203%20Pro%20Drone%20%20Specifications.pdf),
  [Air 3S « Full Spec »](https://cliftoncameras.co.uk/uploads/downloads/Product%20Specifications/DJI/DJI%20Air%203S%20Full%20Spec.pdf),
  [Air 2S](https://www.cliftoncameras.co.uk/uploads/specifications/Clifton%20Cameras%20DJI%20Air%202S%20Drone%20Product%20Specifications.pdf).
- **Journaux de vol du propriétaire** (Air 3S) : 104 journaux DJI Fly v14 déchiffrés le 9 déc. 2026 dans son atelier, hors
  de ce dépôt (privés : seuls des agrégats entrent ici, aucune position, date de vol ni lieu) ; 10 Hz ; tension et courant de la batterie, tensions des 4 éléments, `chargeLevel`, vitesses N/E/vertical,
  roulis/tangage/lacet, `flycState`, manches bruts. **Pas de régime moteur** dans ces trames.
- **Hélices de substitution : UIUC Propeller Database**, volumes 1 et 2 (hélices APC « Slow Flyer » et GWS à P/D ≈ 0,5–0,6,
  le même rapport que les hélices DJI ; §4). **Aucune donnée CT/CP publiée des hélices DJI 6030F ou 8747F n'a été trouvée.**
- **Conventions** (celles de CONSTANTES-5POUCES) : ω en rad/s, T = k_T ω², Q = k_Q ω² ; CT = T/(ρ n² D⁴), CP = P/(ρ n³ D⁵),
  n en tr/s, J = V/(n D) ; k_T = CT ρ D⁴/(2π)², k_Q = CP ρ D⁵/(2π)³ ; ρ₀ = 1,225 kg/m³ ; g = 9,80665 m/s².

---

## 1. Classe 250 g (C0) — DJI Mini 4 Pro, recoupé par Mini 3 Pro et Mini 4K

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **C0-1** Masse au décollage | < 249 (« standard aircraft weight », batterie standard, hélices, carte microSD) ; MTOM C0 = 249 | g | [manuel Mini 4 Pro, Specifications, note [1]](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf) ; « MTOM Statement » p. 115 | constructeur |
| **C0-2** Dimensions | plié 148×94×64 ; déplié 298×373×101 (L×l×h). Le manuel écrit « without propellers », la page specs « with propellers » | mm | manuel p. 104 ; [specs](https://www.dji.com/mini-4-pro/specs) | constructeur (**contradiction** ; « avec hélices » est le plus vraisemblable : le Mini 3 Pro, de taille pliée voisine, mesure 171×245 sans hélices et 251×362 avec, C0-21) |
| **C0-3** Empattement (diagonale moteur à moteur) | **non publié** pour le Mini 4 Pro | mm | — | à établir |
| **C0-4** Hélice | 6030F : 152,4 × 76,2 mm (diamètre × pas, soit 6″ × 3″, P/D 0,50), **0,9 g** pièce ; bipale | — | manuel, « List of Items Including Qualified Accessories » (réf. MT3M3VD-PPS, hélices du Mini 3 Pro) ; modèle 6030F : [droneeverything, DJI Propeller Guide](https://www.droneeverything.net/dji-propeller-guide/) | constructeur ; revendeur pour le nom 6030F |
| **C0-5** Régime maximal de l'hélice | **10 700** | tr/min | manuel, « C0 Certification », « Maximum Propeller Speed » | constructeur |
| **C0-6** Moteur (KV, stator, résistance) | **non publié** ; aucun démontage chiffré trouvé ; les quatre moteurs sont identiques (annonce de pièce détachée) | — | [eBay, moteur d'origine Mini 4 Pro](https://www.ebay.com/itm/355498251663) (lu dans l'extrait de recherche) | à établir |
| **C0-7** Batterie standard | Li-ion, **2 590 mAh, 7,32 V nominal, 8,6 V en fin de charge, 18,96 Wh, 77,9 g** (BWX140-2590-7.32) | — | manuel p. 106 ; [specs](https://www.dji.com/mini-4-pro/specs) | constructeur |
| **C0-8** Éléments en série | **2** (7,32/2 = 3,66 V ; 8,6/2 = 4,30 V par élément : Li-ion haute tension) | — | dérivé de C0-7 | dérivé |
| **C0-9** Batterie Plus (hors Europe) | Li-ion 3 850 mAh, 7,38 V, 8,5 V, 28,4 Wh, ~121 g ; masse au décollage > 249 g | — | [specs](https://www.dji.com/mini-4-pro/specs) | constructeur |
| **C0-10** Temps de vol / stationnaire (batterie standard) | **34 min** (vol à 21,6 km/h constant) ; **30 min** en stationnaire ; de 100 % à 0 %, sans vent, 20 m d'altitude | min | manuel, Specifications et notes [4], [5] | constructeur |
| **C0-11** Distance maximale | 18 km à 40,7 km/h (batterie standard) ; 25 km à 44,3 km/h (Plus) | km | manuel p. 104 | constructeur |
| **C0-12** Vitesse horizontale max | **S 16 ; N 12 ; C 12** (niveau de la mer, sans vent ; « soumise aux restrictions locales ») | m/s | manuel p. 104 et note [2] | constructeur |
| **C0-13** Montée / descente max | **S 5 / 5 ; N 5 / 5 ; C 3 / 3** | m/s | manuel p. 104 | constructeur |
| **C0-14** Inclinaison max | **35°** (« Max Pitch Angle ») ; en mode N avec la vision : **30°** et 12 m/s | ° | manuel p. 104 ; texte « Normal Mode » | constructeur |
| **C0-15** Vitesse angulaire max (lacet) | **non publiée** pour le Mini 4 Pro ; réglable dans DJI Fly (« Gain and Expo Tuning » : vitesse angulaire max, douceur du lacet, sensibilité du freinage) | °/s | manuel, « Gain and Expo Tuning » | à établir (recoupement C0-23) |
| **C0-16** Résistance au vent | 10,7 | m/s | manuel p. 104 | constructeur |
| **C0-17** Précision du stationnaire | vertical et horizontal : ±0,1 m (vision), ±0,5 m (GNSS) | m | manuel p. 104 | constructeur |
| **C0-18** Distance de freinage | Sport : réserver **30 m** sans vent ; 10 m en montée/descente (S ou N) ; au-dessus de 3 000 m : 20 m vertical, 25 m horizontal | m | manuel, « Sport Mode » et consignes de vol | constructeur (consigne de sécurité, pas une mesure) |
| **C0-19** Nacelle 3 axes | mécanique : tangage −135…+80°, roulis −135…+45°, lacet −30…+30° ; commandable : tangage **−90…+60°**, roulis −90° ou 0° (prise verticale) ; vitesse de commande max (tangage) **100 °/s** ; vibration angulaire ±0,01° | ° | manuel p. 106 | constructeur |
| **C0-20** Caméra principale | 1/1,3″ ; **FOV 82,1°** (diagonal) ; **24 mm** équivalent ; f/1,7 | — | manuel p. 105 | constructeur |
| **C0-21** Mini 3 Pro (recoupement) | < 249 g ; plié 145×90×62 ; déplié 171×245×62, avec hélices 251×362×70 ; **diagonale 247 mm** ; même hélice 6030F | mm | [fiche Mini 3 Pro (Clifton, recopie DJI)](https://www.cliftoncameras.co.uk/uploads/specifications/DJI%20Mini%203%20Pro%20Drone%20%20Specifications.pdf) ; C0-4 | constructeur (via revendeur) |
| **C0-22** Mini 3 Pro : vitesses et inclinaisons | vitesse S 16 / N 10 / C 6 m/s ; montée S 5 / N 3 / C 2 ; descente S 5 / N 3 / C 1,5 ; **inclinaison S avant 40°, arrière 35° ; N 25° ; C 25°** | — | idem | constructeur (via revendeur) |
| **C0-23** Mini 3 Pro : vitesse angulaire max par défaut | **S 130 ; N 75 ; C 30 °/s**, réglable jusqu'à 250 °/s dans l'app | °/s | idem | constructeur (via revendeur) |
| **C0-24** Mini 3 Pro : batterie | 2 453 mAh, 7,38 V, 8,5 V, 80,5 g ; 34 min de vol à 21,6 km/h, 30 min de stationnaire | — | idem | constructeur (via revendeur) |
| **C0-25** Mini 4K (recoupement) | hélice **4726FM** (celle du Mini 2) | — | [droneeverything](https://www.droneeverything.net/dji-propeller-guide/) | revendeur |

---

## 2. Classe 720 g (C1) — DJI Air 3S, recoupé par Air 3 et Air 2S

| Grandeur | Valeur | Unité | Source (lien) | Nature |
|---|---|---|---|---|
| **C1-1** Masse au décollage | **724** ; MTOM C1 = 740 | g | [specs Air 3S](https://www.dji.com/air-3s/specs) ; [manuel §7.11](https://dl.djicdn.com/downloads/DJI_Air_3S/UM/20260423/DJI_Air_3S_um_en.pdf) | constructeur |
| **C1-2** Dimensions | plié (sans hélices) 214,19×100,63×89,17 ; **déplié (sans hélices) 266,11×325,47×106,00** (L×l×h) | mm | [specs Air 3S](https://www.dji.com/air-3s/specs) | constructeur |
| **C1-3** Empattement | **non publié** (Air 3 et Air 3S) ; cadre en X allongé à bras repliables de type Mavic | mm | specs Air 3 et Air 3S | à établir (estimation en D1) |
| **C1-4** Hélice | **8747F : 221 × 120 mm** (8,7″ × 4,7″, P/D 0,543), **6,4 g** pièce ; bipale ; aussi sur l'Air 3 | — | manuel Air 3S, « List of Items, including qualified accessories » ; [droneeverything](https://www.droneeverything.net/dji-propeller-guide/) | constructeur |
| **C1-5** Régime maximal de l'hélice | **8 600** | tr/min | manuel Air 3S §7.11, « Maximum Propeller Speed » | constructeur |
| **C1-6** Puissance acoustique | 81 | dB | idem, « Sound Power Level » | constructeur |
| **C1-7** Moteur | **non publié** ; aucun démontage chiffré trouvé | — | — | à établir |
| **C1-8** Batterie | **Li-ion 4S, 4 276 mAh, 14,6 V nominal, 17,2 V en fin de charge (4,30 V par élément), 62,5 Wh, ~247 g** (BWX234-4276-14.6) | — | [specs Air 3S](https://www.dji.com/air-3s/specs) ; manuel « List of Items » | constructeur |
| **C1-9** Temps de vol / stationnaire | **45 min** (vol à 32,4 km/h constant) ; **41 min** en stationnaire ; de 100 % à 0 %, niveau de la mer, sans vent | min | [fiche Air 3S (Clifton, recopie DJI)](https://cliftoncameras.co.uk/uploads/downloads/Product%20Specifications/DJI/DJI%20Air%203S%20Full%20Spec.pdf), notes de bas de ligne | constructeur (via revendeur) |
| **C1-10** Distance maximale | 32 km à 48,6 km/h constant | km | idem | constructeur (via revendeur) |
| **C1-11** Vitesse horizontale max | **21** (niveau de la mer, sans vent, mode Sport, mesurée en soufflerie) ; 27 avec 6 m/s de vent arrière ; **19 en UE**. Modes N et C : **non publiés** | m/s | [specs Air 3S](https://www.dji.com/air-3s/specs) | constructeur ; N et C : observés en J4 |
| **C1-12** Montée / descente max | **10 / 10** (un seul chiffre, sans détail par mode) | m/s | idem | constructeur ; par mode : observé en J4 |
| **C1-13** Inclinaison max | **36°** | ° | idem ; « Max Pitch Angle » (fiche Clifton) | constructeur |
| **C1-14** Vitesse angulaire max (lacet) | **non publiée** | °/s | — | à établir ; observée en J4 |
| **C1-15** Résistance au vent | 12 | m/s | specs | constructeur |
| **C1-16** Précision du stationnaire | vertical ±0,1 m (vision), ±0,5 m (satellites) ; horizontal ±0,3 m (vision), ±0,5 m (satellites) | m | specs | constructeur |
| **C1-17** Freinage | Sport : réserver **30 m** sans vent ; 10 m en montée/descente (S ou N) | m | manuel §5.1 | constructeur (consigne) |
| **C1-18** Nacelle | mécanique : tangage −135…+70°, roulis −50…+50°, lacet −27…+27° ; commandable : tangage **−90…+60°**, lacet −5…+5° (roulis non commandable) ; vitesse de commande (tangage) **100 °/s** ; vibration ±0,0037° | ° | specs | constructeur |
| **C1-19** Caméras | grand-angle 1″, 50 MP, **FOV 84°**, **24 mm** éq., f/1,8 ; télé 1/1,3″, 48 MP, FOV 35°, 70 mm éq., f/2,8 | — | specs | constructeur |
| **C1-20** Modes (manuel) | Normal, Sport (évitement coupé), Cine (Normal à vitesse limitée) ; ATTI automatique quand vision et GNSS manquent (« ne peut ni tenir sa place ni freiner seul ») | — | manuel §5.1 | constructeur |
| **C1-21** Air 3 (recoupement) | 720 g ; déplié 258,8×326×105,8 ; 21 m/s (19 UE) ; 10/10 m/s ; 35° ; 46 min de vol (28,8 km/h), 42 min de stationnaire ; batterie Li-ion 4S **4 241 mAh, 14,76 V, 17 V, 62,6 Wh, ~267 g** | — | [specs Air 3](https://www.dji.com/air-3/specs) | constructeur |
| **C1-22** Air 2S (recoupement de forme) | 595 g ; déplié 183×253×77 ; **diagonale 302 mm** ; vitesse angulaire max **S 250 ; N 90 °/s** (C 60 °/s selon une page DJI citée par la recherche) ; inclinaison S 35°, N 25° (35° par vent fort) ; batterie LiPo 3S 3 500 mAh, 11,55 V, 40,42 Wh, 198 g | — | [fiche Air 2S (Clifton)](https://www.cliftoncameras.co.uk/uploads/specifications/Clifton%20Cameras%20DJI%20Air%202S%20Drone%20Product%20Specifications.pdf) | constructeur (via revendeur) |
| **C1-23** Affirmation antérieure « N 12 / S 21 m/s » pour l'Air 3S | **non confirmée** : la fiche DJI ne donne que 21 (19 UE) ; les journaux (J4) montrent un plafond N ≈ 15 m/s | m/s | [RECHERCHE-SIMULATEURS §2](RECHERCHE-SIMULATEURS-2026-12-10.md) (dronesgator, non vérifié) | contradiction signalée |

---

## 3. Journaux de vol de l'Air 3S du propriétaire (104 vols)

**Méthode.** Lecture des trames JSON déchiffrées (10 Hz). « En vol » = `isMotorOn` et non `isOnGround`. `zSpeed` est positif
vers le bas (vérifié : corrélation négative avec la dérivée de `height` sur 844 607 paires). Vitesse horizontale = |(xSpeed,
ySpeed)| (sol, vent compris). Les modes sont lus dans `flycState` : `GPSAtti` et `GPSGentle` se comportent comme **Normal**,
`GPSSport` comme **Sport**, `Tripod` comme **Cine** (attribution d'après leurs plafonds, pas d'après une documentation DJI).
Les plafonds dépendent des réglages « gain et expo » du pilote, non lus : ils décrivent **ce drone tel qu'il a été réglé**.
ρ : altitude médiane des stationnaires 276 m (`altitude` = décollage DJI + hauteur ; le décollage DJI est faux de ±47 m,
atelier §6.1), soit ρ_ISA ≈ 1,193 kg/m³.

| Grandeur | Valeur | Unité | Filtre / calcul | Nature |
|---|---|---|---|---|
| **J1** Puissance électrique en stationnaire | médiane **96,7 W** (p10 88,8 ; p90 106,7) ; courant médian **6,43 A** sous ~15,1 V ; 256 840 trames | W | manches à ±10 du neutre (1024) sauf lacet, v_h < 0,3 m/s, \|v_z\| < 0,2 m/s, hauteur > 10 m ou `vpsHeight` > 3 m | observé |
| **J2** Stationnaire selon l'altitude | < 300 m : 96,1 W ; 300–800 : 96,4 ; 800–1 300 : 98,8 ; 1 300–1 800 : 101,4 ; 1 800–3 000 : 104,1 W | W | J1 par tranche de `altitude` | observé |
| **J3** Stationnaire selon la charge | 80–100 % : 96,7 W (15,87 V, 6,08 A) ; 60–80 : 97,5 ; 40–60 : 96,4 ; 20–40 : 95,9 ; 0–20 : 96,1 W (13,15 V, 7,34 A) | — | J1 par tranche de `chargeLevel` | observé (puissance constante, courant croissant : le contrôle tient la poussée) |
| **J4** Plafonds par mode (p99 / max) | **Normal** : v_h 15,0 / 18,4 ; montée 6,0 / 9,9 ; descente 6,0 / 9,8 ; inclinaison 30,7–31,1° / 50–53° ; lacet p99 **59–60 °/s**. **Sport** : v_h **18,5 / 19,7** ; montée **10,0** / 10,2 ; descente **9,9** / 10,0 ; inclinaison **37,5°** / 53° ; lacet p99 **99 °/s** (p99,9 113). **Cine** : v_h 4,9 / 14,3 ; montée 3,0 / 3,1 ; descente 2,6 / 3,1 ; inclinaison 15,5° / 35° ; lacet p99 **25 °/s** | m/s, ° | toutes trames en vol par `flycState` ; lacet = \|Δψ\|/0,1 s ; inclinaison = arccos(cos φ cos θ) | observé (les max isolés incluent rafales et transitoires) |
| **J5** Décélération au lâcher des manches, v_h > 8 m/s | Sport : médiane **6,3**, p95 **9,6**, p99 10,7 ; Normal : 4,5–5,0 / 8,0 / 9–10 | m/s² | manches roulis/tangage à ±20 du neutre ; (v_h(t−0,1) − v_h(t))/0,1 | observé |
| **J6** Traînée horizontale identifiée en vol stabilisé | linéaire seule : **c = 0,187 N/(m/s)** ; linéaire + quadratique : **c₁ = 0,115 N/(m/s), c₂ = 0,00484 N/(m/s)²** ; résidu rms 0,31 N ; vent implicite par vol p10/p50/p90 = 0,3 / 1,7 / 4,3 m/s ; moitiés paires/impaires des vols : c₁ 0,1156 / 0,1134, c₂ 0,00487 / 0,00485 | — | 59 820 trames stabilisées (fenêtre 1 s : \|Δv_N\|, \|Δv_E\| ≤ 0,15 m/s, \|v_z\| ≤ 0,2, \|Δψ\| ≤ 5°), 101 vols. Poussée horizontale = −m g (z_b,N, z_b,E)/z_b,D (Euler ZYX, poussée selon −z_b, vol en palier) ; moindres carrés F_h = c₁ v + c₂ \|v\| v + b_vol, avec un vent constant par vol (b_vol = −c w) | dérivé de journaux (hypothèses : vent constant par vol, attitude DJI = axe de poussée) |
| **J7** Puissance en montée verticale ≥ 9,5 m/s | médiane **221 W** (757 trames, v_h < 1) | W | — | observé |
| **J8** Descente verticale : activité d'attitude et puissance | v_z vers le bas, v_h < 1 m/s : stationnaire 2,2 °/s (médiane de \|Δ(φ,θ)\|/0,1 s), 96 W ; 0,3–2 m/s : 5,4 °/s, 96 W ; **2–4 m/s : 11,2 °/s**, 92 W ; **4–5,5 m/s : 11,3 °/s**, 78 W ; 5,5–7 m/s : 7,1 °/s, 66 W ; > 7 m/s : 5,0 °/s, 47 W | — | quantification des journaux : 0,1 m/s, 0,1° | observé ; 49 % des trames à > 9 m/s de descente sont verticales (v_h < 1) |
| **J9** Courant et puissance de pointe | courant p99 17,5 ; p99,9 22,6 ; max **26,7 A** ; puissance p99 251 ; p99,9 327 ; max **402 W** | A, W | toutes trames en vol | observé |
| **J10** Chute de tension sur un échelon de courant | −ΔV/ΔI du pack : médiane **0,0288 Ω** (p25 0,0233 ; p75 0,0373) ; 5 110 échelons | Ω | trames consécutives (0,1 s) avec \|ΔI\| > 4 A | observé (inclut un éventuel décalage d'échantillonnage V/I) |
| **J11** Polarisation après un échelon depuis le stationnaire | 4 événements (+5,37 A en moyenne, tenus 15 s) : tension corrigée de R·I, en V pack, à 1 / 3 / 5 / 8 / 10 / 15 s : −0,011 / −0,033 / −0,064 / −0,106 / −0,122 / −0,153 | V | stationnaire stable 3 s (\|ΔI\| ≤ 1 A), saut > 5 A, courant tenu à ±2 A pendant 15 s | observé (4 événements seulement) |
| **J12** Tension au repos avant décollage (moteurs au ralenti, ~0,8 A) par charge | médianes par élément : 20–29 % : 3,499 ; 30–39 : 3,608 ; 40–49 : 3,747 ; 50–59 : 3,837 ; 60–69 : 3,905 ; 70–79 : 4,015 ; 80–89 : 4,055 ; 90–98 : 4,112 ; 99–100 : **4,207 V** (min–max 4,09–4,235) ; 104 vols | V | première trame de chaque journal | observé |
| **J13** « Tension à vide » en vol stationnaire, bas de charge | (V + 0,0288 · I)/4 : 5–10 % : 3,157 ; 10–15 : 3,242 ; 15–20 : 3,343 ; 20–25 : 3,433 ; 25–30 : 3,491 V | V | stationnaire (J1 sans filtre de manches) | observé (contient encore la polarisation, ~0,01–0,06 V par élément à ces charges) |
| **J14** Capacité annoncée par la BMS (`fullCapacity`) | p10 4 006 ; **médiane 4 285** ; p90 4 396 | mAh | toutes trames | observé |
| **J15** Énergie par vol complet | ex. 99 → 13 % : 3 734 mAh, **51,4 Wh**, 30,6 min, 101 W moyens ; 98 → 12 % : 3 791 mAh, 52,4 Wh, 31,1 min ; 57 vols > 30 % de charge : 93–135 W moyens | — | ∫ V I dt en vol | observé |
| **J16** Courant au sol, moteurs au ralenti | p10 0,775 ; **médiane 0,825** ; p90 0,909 A (~16,9 V à 99 %) | A | première trame, `isMotorOn` et `isOnGround` | observé (avionique + 4 moteurs au ralenti : majorant du courant auxiliaire) |
| **J17** Manche de tangage → vitesse (Normal, `GPSAtti` ; Sport) | manche 0,2 / 0,3 / 0,4 / 0,5 / 0,6 / 0,7 / 0,8 / 1 : **0,8 / 1,7 / 3,1 / 4,2 / 6,7 / 7,9 / 10,4 / 14,7 m/s** (Normal) ; 0,1 / 0,4 / 0,5 / 0,6 / 1 : 0,9 / 5,8 / 7,1 / 10,7 / **18,1 m/s** (Sport). Plein manche latéral (Normal) : **9,4 m/s** (56 trames) | m/s | manche = (brut − 1024)/660 ; manche tenu à ±0,03 depuis 2 s, les autres à ±0,05, vitesse dans l'axe du drone stable à ±0,3 m/s sur 1 s ; médiane par décile de manche (≥ 20 trames) | observé (courbe proche de v_max · s^1,7 ; « gain et expo » du pilote inconnus) |
| **J18** Manche des gaz → vitesse verticale | Normal : 0,3 / 0,5 / 0,7 / 0,8 / 1 : 0,5 / 1,4 / 3,0 / 3,6 / **5,9 m/s** en montée, symétrique en descente (−0,5 : −1,3 ; −1 : −5,9) ; Sport : 0,5 / 0,8 / 1 : 2,7 / 6,5 / **9,9** ; Cine : 1 : **2,9**, −1 : −2,4 ; neutre ±0,1 : 0 | m/s | même filtre, v_z stable | observé (≈ v_max · s², zone morte ±0,1) |
| **J19** Manche de lacet → vitesse de lacet, plein manche | Normal **57–60 °/s** ; Sport **103 °/s** ; Cine **24 °/s** ; mi-manche (0,5) Normal ≈ 10 °/s | °/s | manche tenu 2 s, Δψ sur 1 s | observé (très non linéaire : ≈ s^2,5) |
| **J20** Freinage au lâcher du manche de tangage (de plein à neutre, v_h > 3 m/s) | Normal : 71 freinages, depuis **8,9 m/s** médian : arrêt (< 0,3 m/s) en **1,8–2,3 s**, sur **9–13 m**, moitié de vitesse à 1,1–1,3 s, décélération de pointe **7,1–7,3 m/s²**, inclinaison de pointe **31°** ; Sport : 13 freinages depuis **15,9 m/s** : **2,5 s**, **23 m**, pointe **8,6 m/s²**, **37°** | — | trames suivantes tant que le manche reste au neutre et le mode inchangé | observé |
| **J21** Accélération depuis l'arrêt, plein manche de tangage | Normal : 16 départs : 3,3–3,8 m/s à 1 s, 63 % de la vitesse finale à **2,3–2,8 s**, 90 % à **4,1–6,1 s**, vitesse finale 14,7–15,0 m/s, tangage de pointe **30–31°** ; Sport : 1 départ (18,2 m/s ; 4,9 m/s à 1 s ; 35°) | — | départ v_h < 0,3 m/s, manche tenu > 0,9 au moins 6 s | observé |
| **J22** Inclinaison au plein manche tenu | Normal : tangage médian 19–22° (p95 30°), roulis 23–26° (p95 30°) ; Sport : 27,5° (p95 35,6°), 29° (p95 35,8°) ; Cine : 4–5° (p95 11°) | ° | manche > 0,95 dans un axe, < 0,05 dans l'autre | observé |

**Lecture.**

- **Plafonds réels** (J4) : Sport plafonne à 19 m/s (limite UE de C1-11) et 10 m/s vertical (C1-12) ; Normal à ~15 m/s et
  6 m/s vertical ; Cine à ~5 m/s et 3 m/s. Le lacet : ~25 / 60 / 100 °/s (C / N / S), l'ordre de l'Air 2S (C1-22 : 60 / 90 /
  250 °/s par défaut) et du Mini 3 Pro (C0-23 : 30 / 75 / 130). Ce sont les réglages de ce pilote, pas des défauts DJI.
- **État d'anneau tourbillonnaire visible** (J8) : l'activité d'attitude est maximale entre 2 et 5,5 m/s de descente
  verticale (≈ 0,46–1,26 v_h, avec v_h = 4,35 m/s en D1), ×5 par rapport au stationnaire, puis retombe au-delà. C'est la
  fenêtre du modèle de Johnson (CONSTANTES-5POUCES V2/V3 : noyau −0,5…−1,5 v_h). L'appareil réel la traverse sans perte de
  contrôle et **descend à 10 m/s à la verticale** (2,3 v_h).
- **Freinage Sport** (J5) : 9,6 m/s² au p95 dépasse g·tan 36° = 7,1 m/s² ; l'écart est la traînée (J6 : ~2,8 N à 15 m/s,
  soit ~3,9 m/s² sur 0,724 kg).

---

## 4. Hélices : coefficients CT(J), CP(J) de substitution (UIUC)

Les hélices DJI sont des bipales minces à faible pas (P/D 0,50 pour la 6030F, 0,54 pour la 8747F). Les plus proches de la base
UIUC ont le même P/D et un nombre de Reynolds voisin (la 8747F en stationnaire tourne à ~4 300 tr/min, D1 ; la 6030F à ~5 400,
D0). Ajustement : CT/CT₀ = 1 + a J + b J², CP/CP₀ = 1 + c J + d J², moindres carrés passant par 1 en J = 0 ; CT₀, CP₀ =
moyennes des trois régimes statiques les plus hauts.

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **U1** APC SF 9×4.7 (P/D 0,52) : statique 6 285–6 768 tr/min | **CT₀ 0,1195 ; CP₀ 0,0483** ; FM = CT^1,5/(CP √(π/2)) = **0,683** ; Q/T = 0,0643·D | [UIUC vol. 1, apcsf_9x4.7_static_kt1032.txt](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x4.7_static_kt1032.txt) | mesuré ; FM dérivé |
| **U2** APC SF 9×4.7 en avance, 6 815 tr/min | J 0,092…0,474 : CT 0,1076…0,0379 ; CP 0,0462…0,0315 ; ajustement **a = −0,9398, b = −1,0338** (résidu max 0,006) ; **c = −0,2370, d = −1,0050** (0,013) ; poussée nulle à J ≈ 0,63 (extrapolé) | [UIUC, apcsf_9x4.7_kt1037_6815.txt](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_9x4.7_kt1037_6815.txt) | mesuré ; ajustement dérivé |
| **U3** GWS SF 9×4.7 (même géométrie nominale, autre fabricant) | CT₀ 0,1195 ; CP₀ 0,0490 ; FM 0,673 ; a = −1,0569, b = −1,4715 ; c = −0,3172, d = −1,3253 ; poussée nulle à J ≈ 0,54 | [UIUC, gwssf_9x4.7_static_kt0965.txt](https://m-selig.ae.illinois.edu/props/volume-1/data/gwssf_9x4.7_static_kt0965.txt), [gwssf_9x4.7_kt0970_6820.txt](https://m-selig.ae.illinois.edu/props/volume-1/data/gwssf_9x4.7_kt0970_6820.txt) | mesuré ; dérivé |
| **U4** APC SF 8×3.8 (P/D 0,475) | CT₀ 0,1125 ; CP₀ 0,0476 ; FM 0,632 ; a = −0,7692, b = −1,1260 ; c = −0,0767, d = −1,1778 ; poussée nulle à J ≈ 0,66 | [UIUC, apcsf_8x3.8_static_2777rd.txt](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_8x3.8_static_2777rd.txt), [apcsf_8x3.8_2781rd_7013.txt](https://m-selig.ae.illinois.edu/props/volume-1/data/apcsf_8x3.8_2781rd_7013.txt) | mesuré ; dérivé |
| **U5** GWS DD 5×3 (P/D 0,60), statique 8 447–9 477 tr/min | **CT₀ 0,1123 ; CP₀ 0,0456** ; FM **0,659** | [UIUC vol. 2, gwsdd_5x3_static_0323rd.txt](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_5x3_static_0323rd.txt) | mesuré ; FM dérivé |
| **U6** GWS DD 5×3 en avance, 9 047 tr/min | J 0,062…0,628 ; ajustement **a = −1,1218, b = −1,0068** (résidu 0,009) ; **c = −0,2530, d = −1,5272** (0,006) ; poussée nulle mesurée entre J = 0,563 (CT 0,0058) et 0,595 (−0,0032) | [UIUC vol. 2, gwsdd_5x3_0330rd_9047.txt](https://m-selig.ae.illinois.edu/props/volume-2/data/gwsdd_5x3_0330rd_9047.txt) | mesuré ; dérivé |
| **U7** CT d'une hélice DJI 9450 (Phantom) au banc | « CT passe de 0,12 à 0,13 entre 4 000 et 7 000 tr/min » | [Acta Acustica 2025, 9, 16 (banc VKI)](https://acta-acustica.edpsciences.org/articles/aacus/full_html/2025/01/aacus240083/aacus240083.html) | mesuré, **lu dans l'extrait de recherche** (page 403 ; convention de CT non vérifiée) |
| **U8** Régime de stationnaire d'un DJI Mini 2 (hélice 4726F, D ≈ 0,119 m) | raie micro-Doppler à **340 Hz** = 2 × la fréquence de rotation (bipale), soit **170 tr/s = 10 200 tr/min** à vide ; 430 Hz avec 120 g de charge ; f = 340 + 90·w/120 Hz | [arXiv 2510.22846, §III et éq. 1](https://arxiv.org/pdf/2510.22846) | mesuré (radar, chambre anéchoïque) |
| **U9** CT « installé » implicite de U8 | T = 0,249·g/4 = 0,6105 N ; CT = 0,6105/(1,225 · 170² · 0,1194⁴) = **0,085** | dérivé de U8 (masse 249 g supposée, ρ = 1,225) | dérivé ; 25–30 % sous U1/U5 |

**Lecture.**

- U1 à U6 donnent un CT₀ de 0,112–0,120 et une FM de 0,63–0,68 pour P/D 0,5–0,6. U9 suggère qu'une hélice DJI **montée sur
  le drone** produit moins (corps sous le souffle, pales souples, ρ réelle) : de l'ordre de 0,085. L'écart (×0,7) change le
  régime de stationnaire de +19 % et la poussée maximale de −30 %. C'est la plus grande incertitude de ce jeu (§7).
- **Non trouvé :** CT(J), CP(J) mesurés des hélices 6030F, 8747F ou 4726F ; une base Tyto ou un banc publié pour ces
  références (recherche sur la base [Tyto Robotics](https://database.tytorobotics.com/) sans résultat DJI).

---

## 5. Littérature : inertie, coefficients identifiés, batterie

| Grandeur | Valeur | Source (lien) | Nature |
|---|---|---|---|
| **R1** Inertie mesurée d'un Mavic, Mini ou Air | **non trouvée** (recherche : pendule bifilaire, identification, Gazebo/PX4) ; seul un hexa M600 est publié (0,15 / 0,20 / 0,70 kg·m², roulis jugé douteux par les auteurs) | [MATEC 2022, RAPDASA](https://www.matec-conferences.org/articles/matecconf/pdf/2022/17/matecconf_rapdasa2022_05001.pdf) | non trouvé (hors classe) |
| **R2** Méthode bifilaire, à refaire sur l'appareil du propriétaire | J = m g D² T²/(16 π² L) (formule courante ; l'extrait cité donne 16πL, à vérifier) | [arXiv 2403.00128](https://arxiv.org/pdf/2403.00128) ; [IMAV 2023, tenseur d'inertie](https://www.imavs.org/papers/2023/6.pdf) | méthode publiée |
| **R3** Traînée linéaire normalisée d'un quadrirotor 0,55–1,07 kg en soufflerie | k/m de 0,18 à 0,28 s⁻¹ (2–9 m/s) | CONSTANTES-5POUCES **A11** ([IMAV 2022](https://www.imavs.org/papers/2022/4.pdf)) | mesuré ; J6 donne c/m = 0,187/0,724 = **0,26 s⁻¹**, dans la plage |
| **R4** Résistance interne au 1 kHz d'un élément Li-ion grand public de 3,5 Ah (ordre de grandeur) | ≤ 35 mΩ (spécification initiale ; mesures amateurs ~20 mΩ) | [Samsung INR18650-35E, fiche v1.1](https://cdn.shopify.com/s/files/1/0613/3327/4870/files/35eDatasheet.pdf) | constructeur (élément d'un autre format : **ordre de grandeur seulement**) |
| **R5** Modèle de batterie de Bauersfeld (B6–B9 de CONSTANTES-5POUCES) | ajusté sur des LiPo de puissance ≤ 1,55 Ah par élément : **non applicable** aux éléments Li-ion de 2,6–4,3 Ah (b₂·C hors domaine) | [arXiv 2109.04741v3](https://arxiv.org/pdf/2109.04741v3) | limite signalée |
| **R6** Résistance interne et tension par état de charge des packs DJI | **non publiées** ; seuls des forums rapportent des tensions isolées | [mavicpilots, Mini 4 battery](https://mavicpilots.com/threads/lowest-cell-voltage-on-the-mini-4-battery.146177/latest) | non trouvé ; Air 3S : J10–J13 |

---

## 6. Jeux dérivés pour l'`Airframe` du jeu

Chaque nombre renvoie à sa ligne ; « ESTIMÉ » est dit. ρ = 1,225 sauf mention.

### 6.1 « drone photo 720 g » (D1, d'après l'Air 3S)

| Paramètre | Valeur retenue | Origine |
|---|---|---|
| Masse | **0,724 kg** | C1-1 |
| Rotors | **x = ±0,125 m, y = ±0,153 m** (diagonale 0,395 m) ; `quadX(0.4328, h, 0.817)` (a = 0,153 m, étirement 0,125/0,153) ; hauteur h et sens de rotation **à établir** | **ESTIMÉ** : enveloppe dépliée 266×325 mm (C1-2) moins un diamètre de cloche ~28 mm donne x = 119, y = 149 mm (diagonale 381) ; la même méthode sous-estime la diagonale publiée de l'Air 2S de 7 % (C1-22 : 282 contre 302, cloche ~22 mm) ; retenu à mi-chemin, ×1,04 (choix d'auteur). **À mesurer à la règle sur l'appareil du propriétaire** |
| Hélice | **D = 0,221 m** ; CT₀ **0,1195**, CP₀ **0,0483** ; CT(J)/CT₀ = 1 − 0,9398 J − 1,0338 J² ; CP(J)/CP₀ = 1 − 0,2370 J − 1,0050 J² | C1-4 ; U1, U2 (substitut APC SF 9×4.7) |
| k_T, k_Q | k_T = 0,1195 · 1,225 · 0,221⁴ / (2π)² = **8,845·10⁻⁶ N/(rad/s)²** ; k_Q = 0,0483 · 1,225 · 0,221⁵ / (2π)³ = **1,2575·10⁻⁷ N·m/(rad/s)²** (Q/T = 0,0142 m) | dérivé de U1 |
| Stationnaire | T_h = 0,724 · g / 4 = 1,7750 N ; ω_h = √(1,7750 / 8,845·10⁻⁶) = **448 rad/s (4 278 tr/min)** ; P_méca = k_Q ω_h³ = 11,30 W par rotor, 45,2 W au total | dérivé |
| Régime max, T/W | ω_max = 8 600 tr/min = 900,6 rad/s (C1-5) ⇒ T_max = 7,174 N par rotor ⇒ **T/W = 4,04** (avec le CT₀ de U1 ; **2,9** avec le CT « installé » de U9) | dérivé |
| Moteur (KV, R_m, I₀) | **ESTIMÉ : KV 666 tr/min/V, R_m 0,20 Ω, I₀ 1,36 A** | résolution de deux contraintes avec R_m fixé à 0,2 Ω (ESTIMÉ) : (a) puissance batterie de stationnaire au niveau de la mer = (95,4 − 7,6)/4 = 21,96 W par moteur (J1 ramené en ρ^−½ : 96,7 · √(1,193/1,225) = 95,4 W ; auxiliaire 7,6 W, ci-dessous) ; (b) 8 600 tr/min atteints à u = 1 sous 14,6 V (C1-8). Avec R_m = 0,1 / 0,3 Ω : KV 624 / 723, I₀ 1,42 / 1,28 A. I₀ est une **perte effective** (fer, ESC) qui ferme le rendement de stationnaire (η = 11,30/21,96 = 0,51) ; le modèle moteur à R constant ne peut pas fermer ce rendement avec un I₀ de banc (avec I₀ ≤ 0,5 A, il faut R_m ≈ 0,54 Ω et KV ≈ 1 500, et 950 W à plein régime, deux fois J9) |
| Contrôle du moteur retenu | stationnaire : I_phase 3,12 A, rapport cyclique **0,48**, 1,50 A batterie par moteur ; à 8 600 tr/min : I_phase 8,5 A, ~495 W batterie pour les quatre (J9 : 402 W au maximum observé) | dérivé |
| Inertie rotor J_r | **2,0·10⁻⁵ kg·m²** | **ESTIMÉ** : hélice seule en tige uniforme m R²/3 = 0,0064 · 0,1105²/3 = 2,6·10⁻⁵ (majorant, la masse des pales est près du moyeu) ; cloche inconnue |
| Constante de temps électromécanique | J_r / (K_t²/R_m + 2 k_Q ω_h) = 2,0·10⁻⁵ / (0,01434²/0,2 + 2 · 1,2575·10⁻⁷ · 448) ≈ **17,5 ms** | dérivé |
| accelMax / decelMax | **0 (sans borne)** | à établir (aucune mesure de l'ESC DJI) |
| Batterie | **4 éléments, capacityAh 4,285**, masse 0,247 kg | C1-8 ; capacité : J14 (médiane BMS, cohérente avec J15 : 3 734 mAh pour 86 % de charge ⇒ 4 342 mAh pour 100 %) |
| r0 | **0,0288 Ω** le pack (7,2 mΩ par élément) | J10 (observé, échelons de 0,1 s) |
| r1, c1 | **r1 ≈ 0,027 Ω, τ ≈ 10 s ⇒ c1 ≈ 370 F** | **ESTIMÉ** sur J11 : dérive de charge retirée (dOCV/dSOC ≈ 0,032 V/% le pack, ~0,078 %/s à 12 A ⇒ 0,0025 V/s), restent −0,008 / −0,025 / −0,051 / −0,085 / −0,096 / −0,114 V à 1 / 3 / 5 / 8 / 10 / 15 s ; R1 ΔI (1 − e^(−t/τ)) avec τ = 10 s donne 0,147 V d'asymptote, soit 0,147/5,37 = 27 mΩ ; seulement 4 événements |
| Tension à vide par élément (soc %, V) | (0, **3,10** ESTIMÉ) ; (7,5, 3,19) ; (12,5, 3,27) ; (17,5, 3,37) ; (25, 3,50) ; (35, 3,61) ; (45, 3,75) ; (55, 3,84) ; (65, 3,91) ; (75, 4,02) ; (85, 4,06) ; (95, 4,11) ; (100, 4,21) | 25–100 % : J12 (repos, centres des tranches) ; 7,5–17,5 % : J13 + 0,03 V de polarisation (ESTIMÉ) ; 0 % : extrapolation ESTIMÉE. Le « % » est celui de la BMS DJI, dont le 0 % n'est pas un pack vide |
| Courant auxiliaire | **0,5 A** (7,6 W sous 15,1 V) | **ESTIMÉ**, borné par J16 (0,825 A au sol, ralenti des moteurs compris) |
| Traînée de rotor (`rotorDrag`) | k = c₁ / (4 ω_h) = 0,1149 / (4 · 448) = **6,41·10⁻⁵ N/(rad/s · m/s)** | J6 (terme linéaire de l'ajustement à deux termes) |
| Traînée de cellule (`dragAreas`, Cd·A) | avant = côté = **0,0081 m²** (2 c₂/ρ = 2 · 0,00484/1,19) ; dessus **0,020 m²** | avant/côté : J6 (ρ des journaux ≈ 1,19 supposée) ; dessus : **ESTIMÉ** (rapport des surfaces de l'enveloppe, dessus 0,266 × 0,325 / face 0,325 × 0,106 ≈ 2,5) |
| Inertie (Ixx, Iyy, Izz) | **[4,2 ; 4,8 ; 8,2]·10⁻³ kg·m²** | **ESTIMÉ** : corps en parallélépipède plein 0,214 × 0,1006 × 0,0892 m (plié, C1-2) de 0,584 kg, plus 4 masses de coin de 35 g (moteur ~25 g ESTIMÉ, hélice 6,4 g, bout de bras) aux rotors ci-dessus. Incertitude ±30 % ; à mesurer (R2) |
| Caméra | champ horizontal **71,5°** (4:3 ; vidéo 16:9 pleine largeur : vertical 44,1°) ; inclinaison : nacelle, 0° au neutre, commandable −90…+60° à ≤ 100 °/s | dérivé de C1-19 (diagonale 84°, 24 mm éq.) ; C1-18 |
| radius | 0,395/2 + 0,1105 = **0,308 m** | dérivé des rotors ESTIMÉS et de C1-4 |
| frameBelow | **0,05 m** | **ESTIMÉ** (hauteur pliée 89 mm, pieds compris ; centre de masse supposé vers mi-hauteur) ; à établir sur le modèle 3D |
| Limites des modes | Cine : 5 m/s, 3/3 m/s, 25 °/s ; Normal : 15 m/s, 6/6 m/s, 30°, 60 °/s ; Sport : 19 m/s (UE ; 21 hors UE), 10/10 m/s, 36°, 100 °/s | J4 (réglages du propriétaire) ; C1-11 à C1-13 |

### 6.2 « drone photo 250 g » (D0, d'après le Mini 4 Pro)

| Paramètre | Valeur retenue | Origine |
|---|---|---|
| Masse | **0,249 kg** | C0-1 (MTOM C0) |
| Rotors | **x = ±0,078 m, y = ±0,117 m** (diagonale 0,281 m) ; `quadX(0.331, h, 0.667)` ; hauteur et sens **à établir** | **ESTIMÉ** : enveloppe avec hélices 298×373 (C0-2) moins un diamètre d'hélice ⇒ x = 72,8, y = 110,3 mm (diagonale 264) ; la même méthode sous-estime la diagonale du Mini 3 Pro de 6 % (C0-21 : 232 contre 247), d'où ×1,066 |
| Hélice | **D = 0,1524 m** ; CT₀ **0,1123**, CP₀ **0,0456** ; CT(J)/CT₀ = 1 − 1,1218 J − 1,0068 J² ; CP(J)/CP₀ = 1 − 0,2530 J − 1,5272 J² | C0-4 ; U5, U6 (substitut GWS DD 5×3, P/D 0,60 contre 0,50) |
| k_T, k_Q | k_T = 0,1123 · 1,225 · 0,1524⁴/(2π)² = **1,880·10⁻⁶** ; k_Q = 0,0456 · 1,225 · 0,1524⁵/(2π)³ = **1,851·10⁻⁸** (Q/T = 0,0098 m) | dérivé de U5 |
| Stationnaire | T_h = 0,6105 N ; ω_h = **570 rad/s (5 442 tr/min)** ; P_méca 3,43 W par rotor, 13,7 W au total | dérivé |
| Régime max, T/W | 10 700 tr/min = 1 120,5 rad/s (C0-5) ⇒ T_max 2,360 N ⇒ **T/W = 3,87** (≈ 2,9 avec le CT « installé » de U9) | dérivé |
| Puissance de stationnaire | **37,9 W** = 18,96 Wh / 0,5 h | dérivé de C0-7 et C0-10. Contrôle sur l'Air 3S : la même lecture donne 62,5/(41/60) = 91,5 W contre 95,4 W observés au niveau de la mer (J1), soit +4 % ; l'énergie de 100 à 0 % vaut ~96 % du nominal (J15 : 59,8 Wh pour 62,5) |
| Moteur | **ESTIMÉ : KV 1 720, R_m 0,20 Ω, I₀ 1,32 A** | même méthode qu'en D1 : (a) (37,9 − 2,9)/4 = 8,75 W par moteur ; (b) 10 700 tr/min à u = 1 sous 7,32 V ; avec R_m 0,1 / 0,3 Ω : KV 1 574 / 1 933. Stationnaire : rapport cyclique 0,50, 1,20 A batterie par moteur ; plein régime : ~161 W pour les quatre |
| J_r | **1,5·10⁻⁶ kg·m²** | **ESTIMÉ** : tige 0,0009 · 0,0762²/3 = 1,7·10⁻⁶ (majorant de l'hélice) ; τ électromécanique ≈ 8,6 ms |
| Batterie | **2 éléments, 2,59 Ah, 0,0779 kg** | C0-7, C0-8 |
| r0 | **0,024 Ω** le pack | **ESTIMÉ** : 7,2 mΩ par élément de l'Air 3S (J10) × 4,276/2,59 (résistance inverse de la capacité, même chimie supposée) = 11,9 mΩ, × 2 |
| r1, c1 | **r1 ≈ 0,022 Ω, c1 ≈ 450 F** (τ 10 s) | **ESTIMÉ** : J11 ramené de la même façon |
| Tension à vide | la table de D1 | **ESTIMÉ** : même chimie Li-ion 4,30 V supposée (C0-8, C1-8) |
| Courant auxiliaire | **0,4 A** (2,9 W) | **ESTIMÉ** : même part de la puissance de stationnaire que D1 (7,6/95,4 = 8 %) |
| rotorDrag | k = (0,1149/0,724) · 0,249 / (4 · 570) = **1,73·10⁻⁵** | **ESTIMÉ** : c₁/m de J6 (0,159 s⁻¹) supposé commun aux deux classes |
| dragAreas | avant = côté **0,0040 m²** ; dessus **0,010 m²** | **ESTIMÉ** : J6 ramené en m^(2/3) (0,0081 · (0,249/0,724)^(2/3) = 0,0040) ; dessus ×2,5 comme D1 |
| Inertie | **[8,7 ; 7,3 ; 14,6]·10⁻⁴ kg·m²** | **ESTIMÉ** : corps 0,148 × 0,094 × 0,064 m de 0,201 kg, plus 4 coins de 12 g (moteur, hélice 0,9 g) aux rotors ci-dessus |
| Caméra | champ horizontal **69,7°** (4:3) ; nacelle −90…+60° à ≤ 100 °/s, roulis −90° (vertical) | dérivé de C0-20 (82,1° diagonal) ; C0-19 |
| radius | 0,281/2 + 0,0762 = **0,217 m** | dérivé |
| frameBelow | **0,03 m** | **ESTIMÉ** (hauteur pliée 64 mm) |
| Limites des modes | Cine : 12 m/s, 3/3 m/s ; Normal : 12 m/s, 5/5 m/s, 30° ; Sport : 16 m/s, 5/5 m/s, 35° ; lacet C / N / S : **30 / 75 / 130 °/s** | C0-12 à C0-14 ; lacet : C0-23 (Mini 3 Pro, faute de valeur du Mini 4 Pro) |

---

## 7. Contrôles de cohérence (calcul écrit)

1. **Stationnaire de l'Air 3S, puissance contre temps.** 62,5 Wh / 41 min = 91,5 W (C1-8, C1-9) ; observé 96,7 W à ρ 1,193,
   95,4 W ramené au niveau de la mer (J1). Écart +4 %, cohérent avec un pack en service (J15 : 59,8 Wh disponibles de 100 à
   0 %, ce qui donnerait 37,6 min à 95,4 W). ✓
2. **Effet de l'altitude.** À ~2 200 m, ρ ≈ 0,98 ; la quantité de mouvement prédit P ∝ ρ^−½ : 96,1 · √(1,19/0,98) = 106 W ;
   observé 104,1 W (J2). ✓
3. **Rendement global de stationnaire.** Puissance idéale 4 T_h^1,5/√(2ρA) : 30,9 W (Air 3S, A = 0,03836 m²) et 9,0 W
   (Mini, A = 0,01824 m²). Rapportée à la puissance batterie : **0,32** (30,9/95,4) et **0,24** (9,0/37,9). Avec la FM des
   substituts (0,68 ; 0,66), le rendement moteur + ESC + avionique vaut ~0,47 et ~0,36. Plausible (petits moteurs à faible
   charge), **non vérifié** : aucun rendement de moteur DJI n'est publié.
4. **Montée verticale à 10 m/s (Air 3S).** Puissance utile ajoutée ≈ T·V = 7,10 · 10 = 71 W ; observé 221 − 97 = 124 W de
   plus (J7, J1), soit un rendement marginal de 0,57, du même ordre que le point 3. ✓
5. **Vitesse de pointe de l'Air 3S.** Traînée J6 ramenée à ρ = 1,225 : à 21 m/s, 0,1149 · 21 + 0,00498 · 21² = 4,61 N ⇒
   inclinaison nécessaire atan(4,61/7,10) = **33,0°** < 36° (C1-13) ✓ ; à 19 m/s : 29,3°. Débit axial 21 · sin 33° = 11,4 m/s ;
   en résolvant T = 2,12 N par rotor avec CT(J) de U2, n = 121 tr/s (**7 280 tr/min < 8 600**), J = 0,43, dans la plage
   mesurée de U2 (≤ 0,47). ✓
6. **Freinage Sport.** À 15 m/s, traînée 0,1149·15 + 0,00484·225 = 2,81 N ; décélération p95 9,6 m/s² (J5) ⇒ poussée
   horizontale 0,724 · 9,6 − 2,81 = 4,14 N ⇒ inclinaison atan(4,14/7,10) = 30° ≤ 36°. ✓ Distance depuis 19 m/s à 7–9,6 m/s² :
   19–26 m, sous les 30 m de consigne (C1-17). ✓
7. **T/W et plafonds.** L'inclinaison maximale (36°, 35°) demande T/W ≥ 1/cos θ = 1,24 et 1,22 ; la montée de 10 m/s demande
   T/W ≈ 1 + traînée verticale/mg. Les T/W dérivés (4,0 ; 3,9 avec les CT de banc ; ~2,9 avec U9) laissent tous la marge. La
   puissance maximale observée (402 W, J9) est loin des ~495 W que les quatre moteurs prendraient à 8 600 tr/min : le
   drone réel n'y va pas en vol normal, ce qui ne permet pas de trancher entre les deux CT.
8. **Mini 250 g à 16 m/s.** Traînée ESTIMÉE 0,0395·16 + ½·1,225·0,0040·16² = 1,26 N ⇒ inclinaison 27° < 35–40° (C0-14,
   C0-22) : la vitesse Sport est un plafond logiciel, pas une limite d'inclinaison. Cohérent, mais repose sur des traînées
   ESTIMÉES.
9. **Puissance en translation.** DJI : à 9 m/s, 41/45 = **0,91** × le stationnaire ; à 13,5 m/s (32 km en 39,5 min),
   **1,04** × (C1-9, C1-10). Mini : à 6 m/s, 30/34 = **0,88** ; à 11,3 m/s, **1,13** (C0-10, C0-11). Ce sont des **cibles de
   validation** pour le modèle (portance de translation), pas des entrées.
10. **Anneau tourbillonnaire.** v_h = √(T_h/(2ρA)) = **4,35 m/s** (Air 3S) et **3,70 m/s** (Mini). Fenêtre de Johnson
    0,2–2,0 v_h : 0,9–8,7 m/s (Air 3S) ; noyau 0,5–1,5 v_h : 2,2–6,5 m/s. J8 place l'agitation maximale à 2–5,5 m/s ✓, et le
    drone réel garde son contrôle à 6 et 10 m/s de descente verticale : le modèle DS5 ne doit pas rendre ces descentes
    d'usine incontrôlables.

---

## 8. Lacunes (« à établir »)

- **Régime moteur réel en stationnaire et CT installé des hélices DJI** : 4 300 ou 5 100 tr/min pour l'Air 3S selon le CT
  (U1 ou U9). Pistes : un enregistrement audio du stationnaire (fréquence de passage des pales = 2 n), ou le journal `.DAT`
  de l'appareil s'il contient le régime.
- **CT(J), CP(J) des hélices 6030F et 8747F** : seuls des substituts UIUC existent (§4).
- **KV, résistance, I₀ des moteurs DJI** : non publiés ; les jeux de D0 et D1 sont ESTIMÉS sous la contrainte du
  stationnaire et du régime maximal.
- **Empattement, position verticale des rotors, sens de rotation** des deux appareils : ESTIMÉS sur l'enveloppe ; à mesurer
  à la règle sur l'Air 3S du propriétaire (moyeu à moyeu, avant/arrière et gauche/droite).
- **Inerties** : aucune mesure publiée (R1). Pendule bifilaire (R2) sur l'Air 3S.
- **Vitesses angulaires max du Mini 4 Pro et de l'Air 3S** : non publiées ; Air 3S observée (J4) aux réglages du pilote.
- **Vitesses Normal et Cine de l'Air 3S** : non publiées ; observées (J4).
- **Batterie du Mini 4 Pro** (résistance, tension par charge) et **pente basse de la tension de l'Air 3S** (sous 20 %,
  0 % BMS) : estimées ou extrapolées.
- **Polarisation** (r1, τ) : 4 événements seulement (J11).
- **Courant de l'avionique** : majorant seulement (J16).
- **Traînée verticale (dessus)** et **traînée du Mini** : ESTIMÉES.
- **Limites de l'ESC** (accelMax, decelMax) : non mesurées.
- **Capteurs inertiels** des drones DJI (bruit, vibration) : non recherchés ici.
- **Hypothèses de J6** : vent constant par vol, axe de poussée = attitude DJI. Une identification plus propre utiliserait des
  allers-retours à vitesse constante (vent annulé), à faire avec le propriétaire.

## 9. Ce que le jeu a retenu, et ses écarts aux vols (DS7, 11 déc. 2026, 07 h UTC)

Les préréglages `photo-720` et `photo-250` (`src/drone/presets.ts`) reprennent les jeux du §6, sauf :

- **Traînée du dessus du 720 g : 0,004 m²**, pas 0,020 (§6.1). Avec 0,020, l'axe de poussée penché en croisière présentait trop
  de surface : le jeu volait 13 m/s pour **deux fois** la puissance du stationnaire, quand les journaux disent 1,04 fois. La valeur
  retenue est **ajustée** pour que la traînée totale suive J6 (traînée/poids : 9 m/s 0,206 contre 0,201 ; 13,5 m/s 0,373 contre
  0,343 ; 19 m/s 0,682 contre 0,549) ; elle reste ESTIMÉE. Le 250 g : 0,002 (même rapport).
- **L'écoulement de Glauert** (`prop.ts edgewiseInflow`, pour tous les drones du jeu) : en translation, la vitesse induite baisse
  (vᵢ² = (√(Vₑ⁴ + 4vₕ⁴) − Vₑ²)/2) et J est lu à la vitesse axiale moins cette baisse. C'était la première cause de l'écart de
  puissance : les CT(J) de l'UIUC (§4) sont mesurés en écoulement axial.

**Le pilote du drone photo** (`src/drone/photo.ts`) est réglé pour voler les lois J17–J22 du 720 g ; ses formes de courbes sont
reprises pour le 250 g (ESTIMÉ), avec ses vitesses du §1. Les écarts du jeu, vol simulé du 720 g sans vent (`tests/dronesim-photo.test.ts`,
qui les tient dans les bandes ci-dessous) :

| Loi (mode normal sauf dit) | Jeu | Vols de l'Air 3S (§3) |
|---|---|---|
| Vitesse à 1 s, manche avant à fond | 3,84 m/s | 3,3–3,8 m/s (J21) |
| t63 / t90 de l'accélération | 2,39 s / 4,01 s | 2,3–2,8 s / 4,1–6,1 s (J21) |
| Vitesse établie | 14,95 m/s | 14,7–15,0 m/s (J4) |
| Inclinaison de pointe | 30° | 30,7–31,1° au p99 (J4) |
| Freinage depuis 9,3 m/s | 2,22 s, 12,25 m, 7,59 m/s² au plus | 1,8–2,3 s, 9–13 m, 7,1–7,3 m/s² (J20) |
| Sport : vitesse établie | 18,85 m/s | 18,1–18,5 m/s (J4) |
| Sport : freinage depuis 15,8 m/s | 2,68 s, 22,9 m | 2,5 s, 23 m (J5, J20) |
| Montée, descente, lacet, côté (trois modes) | à moins de 5 % | J18, J19, J4 |
| Errance en place tenue (GNSS bruité, sans vent) | 0,55 m | ±0,5 m par satellites (C1-16, fiche) |

Ce sont des vols du jeu contre des statistiques de vols réels sans contrôle du vent ni des réglages « gain et expo » du pilote :
**observé**, pas une validation de l'aérodynamique.

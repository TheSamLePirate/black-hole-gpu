# Les géantes gazeuses : leurs nuages, leur air, la descente

Résumé du système tel qu'il est au 1er novembre 2026 (PLAN-PLANETES-AAA : P9 étapes G1 à G9, P10, P11 entière). Le
détail des mesures et du chemin parcouru : [progress/planetes-aaa/P9.md](progress/planetes-aaa/P9.md) (le mouvement et
le relief), [P10.md](progress/planetes-aaa/P10.md) (Saturne, les figures aplaties),
[P11.md](progress/planetes-aaa/P11.md) (la descente).

**Où on en est.** Jupiter et Saturne sont complètes, de l'orbite à 22 bar et au-delà :
- les nuages qui bougent (G1–G8) et leur relief au terminateur (G9) ;
- les figures aplaties (P10) ;
- l'air mesuré, les nuages en volume, leur lumière, les éclairs, le cockpit, la chaleur de l'entrée, l'écrasement (P11) ;
- la caméra libre qui y descend, et un fondu continu entre la carte vue de haut et le volume (P11, après D6).

Les tours convectives vues d'orbite et la comparaison avec JunoCam (G9) sont faites le 1er novembre. Restent : quatre
décisions en attente (§ 13) ; Uranus et Neptune, laissées de côté.

## En une phrase

Une géante est une **carte de couleur** (une photo réelle de la planète) que le traceur **relit à un autre endroit** à
chaque pixel. Les nuages ne sont pas simulés en direct ; on calcule seulement **où était, il y a τ secondes, la matière
qui est ici maintenant**, et on lit la carte à cet endroit. Les vents, les tourbillons nommés et une turbulence de près
ne font que déplacer cette lecture. Tout est **une pure fonction de la date** : la même date donne la même image, après
un saut dans le temps, en réseau comme en e2e.

Trois façons de la dessiner, selon où est la caméra :
- **de loin**, un disque (`planetShade`) ;
- **sous son air**, le pont nuageux comme une surface en relief (`otherGround`, G9) ;
- **dans ses nuages**, un volume marché (`giantInside`, P11).

Entre les deux dernières, un fondu sur 450 km de hauteur (§ 9).

## Les quatre échelles du mouvement

| Échelle | Ce qui bouge | Comment | Où |
|---|---|---|---|
| **La planète entière** | les bandes glissent vers l'est, chacune à sa vitesse | vents zonaux mesurés par Cassini, tous les 2,5° de latitude (G1) | `giantWind`, `giantFlow` |
| **Les tourbillons nommés** | la Grande Tache rouge, l'Ovale BA (Jupiter) ; le cyclone polaire et l'hexagone (Saturne) | rotation sur leur ellipse, à leurs vitesses publiées (G8c) | `giantVortex`, `giantFlow` |
| **Sous le texel de la carte** | tourbillons et filaments plus fins que la photo | une tuile de turbulence simulée une fois sur le GPU, lue à trois échelles (G8a, G8b) | `giantTurb`, `giantTileAt` |
| **Les détails propres à Saturne** | l'allée sombre de l'hexagone, l'œil du cyclone et son anneau clair | dessinés par le traceur (la carte de Saturne n'en a pas) | fin de `giantAlbedo` |

## 1. Les cartes

- Jupiter et Saturne ont une carte de base (2 048 px, KTX2 compressée) et une **carte fine** chargée à l'approche
  (`src/system/hd-maps.ts`, `HD_SETS` : `assets/planets-hd/jupiter-color.jpg`, `saturn-color.jpg`). Celle de Jupiter
  vient de 2018 (Juno, Cassini) : la Grande Tache et l'Ovale BA y sont à leur place d'alors.
- Uranus et Neptune n'ont que leur carte de base, fixe : ni carte fine ni vents (décision : plus tard).

## 2. Les vents zonaux (G1)

- `src/system/giant-winds.ts` : 73 valeurs par planète, du pôle sud au pôle nord, en m/s vers l'est, Système III :
  - Jupiter : ses jets alternés, 170 m/s à 24° N ;
  - Saturne : son grand jet équatorial, 450 m/s.
- Elles vivent dans les tables du traceur (`gpu-tables.ts`, `TABLE_WIND`). Un tableau constant indexé à l'exécution était
  recopié à chaque appel ; le passage en table a rendu Jupiter plus rapide.
- `giantWind(m, lat)` rend le vent et son **cisaillement** (sa variation sur 2,5°), interpolés sans marche.
- **Le problème de l'étirement.** Si on décalait la carte de `u·t` sans fin, les bandes se déchireraient à leurs bords au
  bout de quelques heures. La parade (`giantAlbedo`) :
  - la carte est lue **deux fois**, à deux phases d'un cycle de 10 h de temps de jeu (`GIANT_CYCLE` = 36 000 s) décalées
    d'un demi-cycle ;
  - les deux lectures sont fondues en triangle : quand l'une arrive au bout de son cycle (très décalée), son poids est
    nul, et elle repart de zéro ;
  - c'est la technique des textures advectées (Neyret) : le mouvement se voit, l'étirement jamais.

## 3. Les tourbillons nommés (G8c)

`giantVortex` fait tourner la matière sur l'ellipse du tourbillon, à une vitesse angulaire tirée de sa vitesse
tangentielle :
- un pic à 0,8 du rayon ;
- un cœur plus lent (en r²) ;
- un effacement jusqu'à 1,3 rayon.

L'intérieur du tourbillon ne suit plus le vent zonal, et la tuile de turbulence s'y calme.

- **Jupiter** :
  - **la Grande Tache rouge**, 22° S, 126,4° E de la carte, 18° × 10,5° : 180 m/s sur son anneau rapide (Wong et al.
    2021), ~3,4 jours pour un tour ;
  - **l'Ovale BA**, 32,1° S, 57,7° W : 135 m/s à son bord (Hueso et al. 2009) ;
  - ce sont deux anticyclones : ils tournent dans le sens inverse des aiguilles d'une montre dans l'hémisphère sud.
- **Saturne** :
  - **le cyclone polaire nord** : un jet ~150 m/s vers 88° N, vers l'est ;
  - **l'hexagone** : une onde de Rossby de nombre 6 sur le jet de 76° N, fixe en Système III à sa dérive près
    (+0,0128°/jour, Sánchez-Lavega et al. 2014) ;
  - la matière suit les côtés de l'hexagone (`saturnHexRho`) ; le traceur assombrit l'allée du jet et dessine l'œil du
    cyclone et son anneau clair.

## 4. La turbulence de près (G8a, G8b)

Sous le texel de la carte fine (55 km sur Jupiter), une photo ne montre plus rien. Une **tuile de turbulence** y prend le
relais.

### La simulation, une fois (`src/system/giant-tile.ts`)

- Un écoulement 2D sur **plan β** (la rotation de la planète, qui crée jets et tourbillons) :
  - équations en tourbillon / fonction de courant sur un carré périodique de 128², pseudo-spectral ;
  - FFT de Stockham de 128 points en mémoire partagée, désaliasée aux 2/3 ;
  - pas d'Adams–Bashforth 2, filtre spectral d'ordre 8.
- Quatre jets forcés (U0 sin 4y) sont instables : leurs flancs s'enroulent en tourbillons et en filaments.
- Le déroulé : une graine fixe, 200 pas d'amorce, puis une fenêtre de **128 images**. Chaque texel stocke :
  - **r, g** : le **déplacement intégré** depuis le début de la fenêtre, moins la dérive zonale de sa ligne (les vents
    restent ceux de Cassini). C'est une intégrale de la vitesse, sans divergence : rien ne s'étire ni ne pulse ;
  - **b** : un colorant transporté par l'écoulement, le contraste fin ;
  - **a** : la vorticité.
- **La cuisson** se fait une fois, sur le GPU, la première fois qu'une géante est à portée de ses cartes fines
  (`renderer.bakeGiantTile`) : ~25 ms sur ce Mac, ~30–36 ms sur kerr-mini. La même graine donne la même tuile (pas
  d'atomiques, sommes fixes).
- **Sa place** : la seconde moitié de la texture de bruit 3D (`noiseTex`, `rgba16float`, 128 × 128 × 260, tranches 131
  à 258, `src/noise3d.ts`). Le temps est sur z, donc le filtrage matériel interpole entre les images.
  - Le 7ᵉ calque de `mapHi` prévu au plan était impossible : ce tableau est compressé en BC7 ou ASTC sRGB sur toutes les
    machines du labo.
  - Coût : aucune liaison de plus, +16 Mo de mémoire GPU.

### La lecture, à chaque pixel (`giantTurb`, `giantTileAt`)

- **Trois échelles**, de périodes 16, 3 et 0,6 texels de la carte (des tourbillons d'un texel, d'un cinquième, d'un
  vingt-cinquième).
- **Le renouvellement** : la grande échelle se renouvelle avec les phases des vents (10 h), les autres 4 et 16 fois plus
  souvent (les petits tourbillons tournent plus vite). Chacune a ses deux phases fondues et un décalage tiré à chaque
  cycle.
- **La pose sur la sphère** : la tuile est posée sur des **bandes de 6° de latitude**, chacune avec un nombre entier de
  périodes autour de la planète, fondues à leurs bords. Près des pôles, elle est posée sur un plan polaire.
- **Contre la répétition** : la place de la tuile est déformée d'une demi-période par un bruit lent pris sur la sphère.
  Sans ce bruit, ses jets roulés en rangées d'« écailles » trahissaient la répétition à 8 000 km.
- **L'intensité** suit le **cisaillement des vents** : 0,25 au cœur des bandes, 1 aux flancs des jets.
- **Quand elle s'allume** : seulement sous le texel de la carte, chaque échelle quand ses tourbillons font deux pixels.
  Elle ne s'allume donc jamais depuis l'orbite.
- **Quand le temps va plus vite que ~1 000 ×**, elle se fige au milieu de sa fenêtre : les phases scintilleraient.

## 5. Le relief des sommets de nuages (G9)

Une hauteur de 10⁻⁴ à 10⁻³ du rayon est invisible à midi, mais son ombre fait h / tan(e) : 12 km sous un Soleil à 2° en
donnent 340. Le relief est donc calculé **au terminateur seulement**. Il est lu au même endroit déplacé que la couleur :
les ombres suivent les nuages.

- **Les zones et les bandes** : les cartes de Hubble OPAL dans la bande du méthane (FQ889N : un nuage haut est clair),
  Jupiter avril 2018, Saturne 2024, moyennées par degré de latitude (`scripts/build-giant-tops.py` →
  `system/giant-tops.ts`, `TABLE_TOPS`). Écart type ~3 km sur Jupiter, 5 sur Saturne. Leurs détails ne sont pas repris :
  les ovales dérivent d'une année à l'autre, et la carte couleur est d'une autre date.
- **Les détails** : la luminance de la carte couleur autour de sa moyenne de latitude (clair = haut). La Grande Tache et
  l'Ovale BA sont des dômes (+8 km au cœur) ; l'œil du cyclone polaire de Saturne est creux (`giantHeight`).
- **Sous le texel** : la tuile stocke dans son 4ᵉ canal la fonction de courant de ses tourbillons ψ′. La hauteur
  géostrophique en découle, h = f ψ / g : un anticyclone haut, un cyclone creux, éteinte près de l'équateur.
- **L'éclairage** (`otherGround`) : la pente incline la normale de l'ellipsoïde vers le Soleil ; les ombres portées
  viennent d'une marche de cinq pas vers le Soleil. Tout s'allume sous μ₀ 0,35 et tant que la carte résout le relief ; la
  bande du terminateur s'allume aussi vue d'orbite.
- **Pas de brume ajoutée par-dessus** (G9d écartée) : les cartes sont des photos, leur brume y est déjà.
- **Les tours convectives** (G9e, `giantTowers`, 1er novembre) : les « pop-up clouds » de JunoCam, des dômes clairs de
  12 à 42 km de rayon et 8 à 22 km de haut, dans les bandes turbulentes (le cisaillement du vent), jamais dans le cœur
  calme d'un tourbillon nommé. Une tour au plus par cellule de 0,25° de la matière, emportée avec la couleur, qui vit un
  cycle des vents. Trop fines pour la marche de la carte, elles sont testées comme des objets le long du chemin du
  Soleil : leur pente, leur ombre portée, leur flanc à l'ombre éclairé par le pont autour. Visibles seulement sous un
  Soleil bas, comme sur l'image JunoCam du 19 mai 2017 (12 858 km) qu'elles reprennent ;
  [P9.md § G9e](progress/planetes-aaa/P9.md).

## 6. Le chemin d'un pixel

```mermaid
flowchart TD
  P[pixel sur la géante : sa direction nrm, la date tS] --> W[giantWind : vent et cisaillement à sa latitude]
  W --> J{deux phases du cycle de 10 h}
  J --> F[giantFlow : où était la matière il y a τ — vent zonal, puis tourbillon nommé]
  F --> T{sous le texel de la carte ?}
  T -- oui --> G[giantTurb : 3 échelles de la tuile → décalage de la lecture + colorant]
  T -- non --> M
  G --> M[planetMapAt : la carte lue à l'endroit déplacé]
  M --> B[les deux phases fondues]
  B --> H[Saturne : l'allée de l'hexagone, l'œil du cyclone]
  H --> S[planetShade / otherGround : l'éclairage, le relief de G9 au terminateur]
  S --> V{la caméra à moins de 450 km au-dessus du pont ?}
  V -- oui --> X[giantInside : le volume, mêlé à la surface selon la distance — giantNearMix]
  V -- non --> Z[l'image]
  X --> Z
```

- **De loin**, la planète est un disque dessiné par `planetShade`.
- **De près, sous son air**, elle est dessinée par `otherGround`, le chemin de Mars.
- `giantAlbedo` sert les deux. Avant G8, `otherGround` lisait la carte fixe, si bien que les nuages ne bougeaient que vus
  de loin.
- **Le budget des noyaux.** Chaque appel est une copie que le compilateur construit. Pour ne pas grossir les autres
  noyaux, le mouvement n'est compilé que dans ceux qui peuvent montrer une géante en grand :
  - pas les noyaux des sondes de lumière, ni celui de la Terre, ni ceux de Vénus et des mondes sans air ordinaires
    (`NEAR_DETAIL && NEAR_KIND != 1, 3, 6`) ;
  - seulement quand l'horloge de la scène tourne (`P.near5.w > 0`).
- **La lecture de l'empreinte du pixel.** `giantAlbedo` lit l'empreinte du pixel elle-même (`mapLodV`), et non
  `mapLod()`. Ce dernier est borné au texel de la carte grossière (220 km), ce qui empêchait tout détail fin de
  s'allumer.

## 7. L'air des géantes (P11 D1)

- **Le profil** (`aero.ts`, `GIANT_AIR`, les modèles `jupiter` et `saturn`) : hydrostatique, intégré depuis 1 bar dans
  les deux sens sur les températures mesurées. Les sources : la sonde Galileo pour Jupiter (166 K à 1 bar, 429 K à
  22 bar), Lindal et al. 1985 et Cassini pour Saturne (135 K à 1 bar). Il couvre de 10⁻¹⁰ à 10⁴ bar, l'adiabatique
  prolongée au fond. Les hauteurs sous le niveau de 1 bar sont négatives. Les gaz : H₂/He, 2,22 et 2,07 g/mol.
- **Les vents** de G1 entrent dans la vitesse relative à l'air, au CPU (`giant-winds.ts giantWindAt`).
- **La chaleur de l'entrée** : la convection de Sutton–Graves, plus le rayonnement de la couche de choc d'hydrogène,
  q = C Rₙ ρ^1,2 (V / 47,4 km/s)^10. Cette loi est calée sur le pic de Galileo, 30 kW/cm². Aucun vaisseau du jeu n'a de
  bouclier ablatif : avec les dégâts, une entrée depuis l'espace est perdue.
- **L'écrasement** : chaque vaisseau a sa pression de rupture (`VesselAero.pMax` : Ranger 150 bar, Lander 140,
  Endurance 3, F-35 et A320 6), réduite de moitié à la température limite de sa coque (`crushLimit`).
- **Le plancher** : un centième du rayon sous l'ellipsoïde de 1 bar pour la caméra, deux centièmes pour un vaisseau, sur
  la figure aplatie (`ellipsoid.ts deepShare`, `deepFloorR`).

## 8. Les nuages en volume (P11 D2–D4)

- **Les trois ponts** (`giantLayer`, et leur jumeau `giant-clouds.ts GIANT_LAYERS`) :

  | | ammoniac | hydrosulfure d'ammonium | eau |
  |---|---|---|---|
  | Jupiter | +12 km | −19 km | −52 km |
  | Saturne | −18 km | −89 km | −189 km |

  Ils sont modelés par le Perlin–Worley des nuages de la Terre, sur la couverture de la carte ; près de la caméra, une
  érosion cinq fois plus fine.
- **Les ponts à leur pression** (PLAN-GEANTES-VOLUME V4, la formule d'Alex) : ces hauteurs sont celles de l'équateur.
  Ailleurs, toute hauteur que fixe l'air (les ponts, les brumes, les orages, le mur de l'œil, l'échelle de hauteur de
  l'air, le profil de `aero.ts`) est multipliée par s(φ) = g_éq / g(φ), la gravité normale de Somigliana sur l'ellipsoïde
  de 1 bar (J2 de Juno et de Cassini) : 0,859 au pôle de Jupiter, 0,753 à celui de Saturne (`giantLevel` dans le shader,
  `giantLevelScale` et `giantLevel` dans le jumeau, `airLevelOver` pour l'air du vol). Avant, l'espace aplati seul les
  mettait à 0,935 et 0,902. Le shader lit s(φ) une fois par rayon, à la latitude de la caméra (il varie de ~1 % sur les
  1 500 km de la marche).
- **Les orages** : des colonnes nées au pont d'eau qui traversent les ponts et s'étalent en enclume ~25 km au-dessus de
  l'ammoniac. Ils sont plus rares sur Saturne, et absents de l'œil.
- **L'œil** (`giantEye`) : le vortex polaire nord de Saturne (~2 000 km) et le cyclone polaire central de Jupiter. Un
  puits clair, un mur en gradins strié par les vents.
- **Le vent** (PLAN-GEANTES-VOLUME V7a) : le volume est emporté par le vent zonal comme la surface — ses bruits lus là où
  était la matière, deux phases à un demi-cycle de 10 h, chaque rayon en lisant une selon son poids (l'accumulation fait
  le fondu) ; le vent de la latitude de la caméra et son cisaillement ; figé au-delà de ×1 000 à ×3 000. L'œil garde son
  repère. Coût : +4–5 % dedans. Les tourbillons nommés aussi (V7b : la Grande Tache, l'Ovale BA, le jet polaire de Saturne
  et le mur de son œil), le rayon tourné une fois vers le repère de la matière. Les éclairs ne se voient que de nuit.
- **Les tirages** (V6) : la gigue de la marche et le choix de phase viennent d'un bruit bleu (`blueDraws`, la dernière
  tranche de `noiseTex`), un canal par usage.
- **La marche** : jusqu'à 1 500 km, en 112 pas au plus — 6 % de la distance dans le clair, 1,5 % dans un nuage, avec une
  gigue à chaque pas. Un rayon à court de pas qui file vers le fond est arrêté par le fond.
- **La lumière** (D3) :
  - la marche vers le Soleil, puis le pont le plus proche au-dessus lu là où le rayon le traverse : rayons dans la brume,
    ponts tachetés d'ombre ;
  - la lumière roussie par les brumes ;
  - la lumière du ciel donnée par la transmission diffuse de la colonne au-dessus.
- **Les éclairs** (D4, `giantFlashes`) : une pure fonction de l'horloge de la scène. Quatre flux de demi-secondes ;
  chaque flux cherche l'orage le plus fort autour de son point. Seul le plus brillant est dessiné. Depuis V1, la recherche
  se fait une fois par image au CPU (le jumeau, dans le renderer) ; le shader reçoit l'éclair dans `P.wx[6]`.
- **Le puits de l'œil** (V2) : la part moyenne des ponts au-dessus d'un point y est celle de l'œil, là où la colonne vers
  le Soleil traverse chaque pont (`giantEyeX`) : le puits n'est plus assombri par des ponts absents.
- **Les anneaux vus d'en dessous** : composés derrière le volume, à travers ce qu'il laisse passer, jamais à travers la
  planète.

## 9. Du dessus au dedans : la continuité

- **Avant**, le volume prenait toute l'image d'un coup, 30 km au-dessus de l'ammoniac : les nuages apparaissaient en une
  image.
- **Désormais**, à moins de 450 km au-dessus du sommet du pont, la surface de G9 et le volume sont tracés tous deux, et
  mêlés rayon par rayon (`giantInsideW`, `giantNearMix`).
  - La part du volume dépend de la distance où le rayon rencontre le sommet du pont : entière jusqu'à 150 km, nulle
    au-delà de 450.
  - Les nuages proches sortent du pont en descendant ; les lointains se fondent dans la carte.
  - Sous le sommet du pont, le volume seul.
- **De si haut**, la marche commence à l'entrée de la coquille du volume (le sommet des nuages + 70 km).
- **L'horizon du pont** (V3) : un rayon qui touche le pont au-delà de 450 km mais dont le point tangent passe au-dessus de
  1 bar prend la part du ciel ; sinon il montrait le limbe de l'air de G9, une ligne bleutée à l'horizon. La marche va
  jusqu'à l'horizon du pont.
- **Correction de la ligne d'horizon avec les formations Cloud Lab (13 décembre 2026, branche `feat/nuages-geantes-aaa`, commit `b99643a26`)** :
  - *Symptôme* : dès que la caméra volait entre 17 km et 65 km d'altitude (au-dessus du sommet moyen NH₃ `giantDeckTop = 17 km`, mais au niveau ou juste au-dessus des sommets réels Cloud Lab — collier de la Grande Tache Rouge, supercellules à +44 km, mur polaire à +55 km), une ligne sombre ou une coupure nette d'environ 2 pixels apparaissait à l'horizon (captures `01-grs-collar`, `02-eq-zone-supercells` et `05-north-polar-eyewall` de `jupiter-cloud-lab.e2e.test.ts`).
  - *Cause mathématique* (`src/shaders/trace.wgsl`, `giantInsideW`) :
    1. Le test `if (hc <= top) { return 1.0; }` utilisait `top = giantDeckTop(m)` (17 km). Dès `hc > 17 km`, la caméra quittait le régime 100 % volumétrique.
    2. Sur un rayon rasant l'horizon (`d ≈ 1 500 km >> GI_FAR`), le poids de distance `1.0 - smoothstep(GI_NEAR, GI_FAR, d)` tombait à `0.0`. Le poids final reposait alors uniquement sur `wSky * smoothstep(0.0, 4e3, hTan)`, qui chutait de `1.0` (volume `giantInside`) à `0.0` (surface orbitale `otherGround`, beaucoup plus sombre au terminateur polaire ou différente en luminance) sur **seulement 4 km de hauteur tangente** (`hTan`), soit ~2 pixels à l'écran.
    3. De plus, entre 17 et 55 km, `0 < w < 1` forçait le **double tracé** (`giantInside` + `otherGround`) sur chaque pixel.
  - *Correctif* (`src/shaders/trace.wgsl:13778-13840`) :
    1. **Enveloppe volumétrique active `giantCloudEnvelope(m) = giantDeckTop(m) + 38e3`** (~55 km sur Jupiter) : tant que `hc <= giantCloudEnvelope(m)`, `giantInsideW` renvoie strictement `1.0` — tout le champ (nuages proches, horizon lointain et ciel) est rendu en continu par `giantInside`, sans aucune couture avec la surface orbitale et sans double tracé.
    2. **Transition orbitale élargie** au-dessus de 55 km : la bande de fondu du limbe passe de 4 km à **60 km** (`smoothstep(-25e3, 35e3, hTan)`), et la plage de distance `GI_NEAR / GI_FAR` passe de `150 / 450 km` à **`250 / 950 km`** (et `giantInsideOn` utilise `giantCloudEnvelope(m) + GI_FAR`).
  - *Effet vérifié* : disparition complète de la ligne sombre à l'horizon sur la capture polaire (`docs/progress/nuages-geantes/05-north-polar-eyewall.png`), et réduction d'un facteur ~3 du temps GPU sous 55 km sur M1 Max en traceur convergent (GRS `163 → 52,9 ms`, EZ `109 → 34,7 ms`, pôle Nord `525 → 155,8 ms`, 0 erreur GPU sur M1 Max et `kerr-mini`).

## 10. Le jeu dans les géantes (P11 D5–D6)

- **Le panneau AIR** (`game/craftpanel.ts giantAirPanel`) : pression, température, hauteur sur 1 bar, le pont, le Soleil
  qui reste, le vent, le flux thermique, la COQUE (la part de ce qu'elle tient). Métrique par défaut, psi et °F en option.
- **Les annonces** : chaque pont, 1, 10 et 22 bar (là où Galileo s'est tue), le Soleil disparu, la pression sur la coque
  à 80 %. En français et en anglais.
- **Le tonnerre** : `system/giant-clouds.ts` refait au CPU les éclairs du shader à la milliseconde. Il porte les ponts,
  la lumière qui passe et un port du bruit Perlin–Worley. Chaque éclair est entendu après son vol à la vitesse du son de
  l'hydrogène, ~1 km/s.
- **Le vol** : le stationnaire tient sa place portée par la rotation (`hoverOver`, hauteur sur 1 bar, négative dedans).
- **La caméra libre** : sa vitesse va comme la distance au sommet des nuages (3 km au moins) ; sous les ponts, au plus
  comme la distance au plancher, où elle s'arrête (`rig.ts`, `giantTop`). Avant, la caméra se réglait sur la sphère
  équatoriale et restait bloquée 170 km au-dessus des nuages de Jupiter.
- **Le film** : `scripts/giant-free-video.ts`, la caméra libre de l'orbite aux nuages, en 720p image par image.

## 11. Les anneaux de Saturne (pour mémoire)

- **Le profil** : une carte radiale de 2 048 texels (35 km). Sous ce texel, le profil de l'occultation radio de Cassini
  prend le relais, au kilomètre, de 69 800 à 140 900 km (`TABLE_RING`, G3).
- **La lumière** :
  - une diffusion à deux lobes (blocs de glace vers la source, poussière vers l'avant) ;
  - le pic d'opposition ;
  - l'ombre de la planète sur les anneaux, l'ombre des anneaux sur la planète ;
  - leur lumière sur la face de nuit (`ringShine`, dix lectures d'anneau par pixel).
- **Le détail** (G4) : les sillages de l'anneau A (opacité ±30 % selon l'angle de vue) et les rayons de l'anneau B, qui
  tournent en 10,66 h.
- **De près** (G5), à moins de 20 km du plan : des blocs de glace un à un dans une nappe de ±15 m, sur trois grilles,
  jusqu'à 2 km.

## 12. Ce que ça coûte (kerr-mini, médianes)

| Vue | ms | La Terre, même vue |
|---|---|---|
| Jupiter en orbite | 20,5 | 20,2 |
| Jupiter de près (Grande Tache, tuile allumée) | 19,5 | — |
| Saturne en orbite | 21,4 (58,5 avant P10) | 20,1 |
| Saturne en vue ciné | 26,0 (64,0 avant P10) | 41,6 |
| La Grande Tache au terminateur, 25 000 / 5 000 km (G9, toutes portes ouvertes) | 17,5 / 19,8 | 40 (en vol bas) |
| Jupiter dedans, −3 km (P11), en jeu / à qualité fixe | 25,1 / 39,9 | 29,9 / 33,4 (vol bas, nuages coupés) |
| Saturne dans l'œil, −25 km (P11), en jeu / à qualité fixe | 24,2 / 38,1 | idem |

Dans la bande du fondu (§ 9), le coût reste au plus celui de la vue dedans. Sur ce Mac : 11,2 ms à 600 km (la surface
seule), 15,7 à 250 km, 16,5 à 100 km, 27,1 à 40 km, 28,8 à −3 km (le volume seul). Les autres vues sont inchangées à
±2 % (A/B sur le mini).

Le mouvement des nuages ne coûte presque rien : Jupiter est même devenue plus rapide avec G8. Saturne coûtait 2,8 fois la
Terre en orbite : pas ses anneaux, mais la région du trou de ver où la caméra se trouve (chaque rayon intégré pas à pas),
corrigé en P10 — [progress/planetes-aaa/P10.md](progress/planetes-aaa/P10.md).

## 13. Les limites connues et les décisions en attente

- **La tuile** fait 128² : tout près (3 000 km), elle donne un voile marbré plutôt que des filaments nets.
- **Les tourbillons nommés** ne suivent pas leur dérive sur des années. La carte (2018) les porte à leur place d'alors ;
  les déplacer laisserait leur fantôme dans la photo.
- **L'orientation de l'hexagone** est une référence choisie plus sa dérive publiée : la carte de Saturne ne le montre pas.
- **La saison de Saturne** : en 2067, la date des scènes, le Soleil rase ses anneaux (l'équinoxe de 2068) ; ses vitrines
  sont en octobre 2026 (P10), le Soleil ~7° sous les anneaux. L'hexagone se voit en 2076.
- **La forme** : depuis P10, Saturne et Jupiter sont des ellipsoïdes à 1 bar (aplaties de 9,8 % et 6,5 %), au rendu et
  au vol.
- **L'éclairage du disque** : sous leur air (`earthLookFar` → `otherGround`, de loin comme de près), la loi de Minnaert
  (k 0,88 : l'assombrissement vers le bord) et une brume d'hydrogène mince. Le chemin des sondes et des noyaux sans air
  (`planetShade`) garde un éclairage de Lambert.
- **Uranus et Neptune** : leur carte fixe seulement. Elles ne sont pas aplaties : `flatteningOf` ne connaît que la Terre,
  Jupiter et Saturne.
- **G9** : à 12 858 km, la zone tropicale sud de JunoCam montre une texture fine (filaments, vagues) que la carte du jeu
  n'a pas ; les tours n'en sont qu'une partie.
- **Le volume** :
  - le dessous des orages reste plat sous le plafond ;
  - les éclairs lointains font un voile gris ;
  - au fond du puits de Saturne, des stries claires vers le Soleil : des rayons crépusculaires dans la brume, la lumière
    passée par les trous du mur (voulus, D3) ; leurs bords restent nets ;
  - entre ~2 000 et 300 km d'altitude, la carte reste floue (son texel : 55 km).
- **Les messages de perte du vaisseau** (`flightair.ts`) restent en anglais.
- **À décider** :
  - ~~la hauteur des ponts près des pôles~~ : ils suivent la pression depuis le 1er novembre (0,753 de la hauteur
    équatoriale au pôle de Saturne, au lieu de 0,902 dans l'espace aplati), l'air compris : PLAN-GEANTES-VOLUME V4 ;
  - ~~les nuages du volume figés~~ : emportés par le vent zonal et les tourbillons nommés depuis le 1er–2 novembre
    (V7a, V7b) ;
  - un bouclier ablatif pour un vaisseau ;
  - côté projet d'Alex : un format commun des tourbillons, l'aplatissement d'Uranus et Neptune.
- **Le plan de reprise** des trouvailles de vr-solar-system (l'éclair au CPU, le puits de l'œil, la ligne d'horizon, les
  ponts à leur pression, le volume emporté par le vent…) : [PLAN-GEANTES-VOLUME.md](PLAN-GEANTES-VOLUME.md) ; V1 à V4 et V7a faits
  le 1er novembre ([le compte rendu](progress/geantes-volume.md)).

## Les tests

- **`tests/e2e/giant-tile.e2e.test.ts`** :
  - deux cuissons identiques au bit ;
  - un écoulement sans divergence en début de fenêtre ;
  - les bruits de la première moitié de la texture intacts.
- **`tests/e2e/giants-flow.e2e.test.ts`** : 11 vues, chacune comparée à un tour de rotation d'écart (la même face sous
  le même Soleil : seuls les nuages ont bougé). La Grande Tache revenue à sa date après un saut donne **0,000/255**
  d'écart.
- **Unitaires** :
  - `tests/aero-giants.test.ts` : l'air ; l'entrée de Galileo rejouée avec la sonde elle-même (252 g pour 228 mesurés),
    son flux (~30 kW/cm²) ; la profondeur où cède chaque coque ;
  - `tests/giant-clouds.test.ts` : le jumeau CPU égal au shader, le panneau AIR, les annonces ;
  - `tests/kernel-budget.test.ts` : les noyaux sous leur budget.
- **e2e de P11** :
  - `giant-lightning` : les éclairs du jumeau, retrouvés par le GPU ;
  - `giant-descent` : de +25 km à 22 bar, le panneau, les annonces ;
  - `giant-crush` : l'alarme, puis la coque écrasée ;
  - `giant-entry` : la trajectoire de Galileo par le Ranger — ~366 g, 1 bar en 98 s ; avec les dégâts, la coque brûlée ;
  - `giant-poles` : les deux géantes de 4 rayons, le limbe sur leur figure à 0,004 près, pas de bande de brume ;
  - `giant-free-camera` : la caméra libre sous 1 bar, arrêtée au plancher.

---

## In English (summary)

A giant is a **real colour map** that the tracer reads **somewhere else** at each pixel. Nothing is simulated live: it
works out where the matter now here was τ seconds ago, and reads the map there. Everything is a pure function of the
date, so the same date gives the same image.

The scales of motion:
- **Zonal winds.** Cassini's profiles, every 2.5° (`giant-winds.ts`, `TABLE_WIND`). The map is read at two phases of a
  10 h cycle, half a cycle apart, and faded (Neyret's advected textures), so it never stretches.
- **Named vortices.** The Great Red Spot (180 m/s) and the Oval BA (135 m/s) turn on their ellipses. Saturn's polar
  cyclone and its hexagon are drawn by the tracer, since the map has neither.
- **Turbulence below the map's texel.** A 128² β-plane flow is simulated once on the GPU (pseudo-spectral FFT, ~30 ms).
  It stores the integrated displacement, a dye and the vorticity in the 3D noise texture's second half, with time along
  z. It is read at three scales, laid on 6° bands, warped against repetition, scaled by the wind shear, and switched on
  only where its eddies span two pixels.

`giantAlbedo` serves both the distant disc (`planetShade`) and the near view under the air (`otherGround`).

Cost: Jupiter is on the Earth's budget; Saturn too since P10 (21.4 ms in orbit, the Earth 20.1 — its cost was the wormhole
region the camera sits in, not its rings). Since P10 both giants are oblate ellipsoids, in rendering and in flight.

G9 gives the cloud tops relief at the terminator only, where shadows (h / tan e) make it visible. The heights come from
Hubble OPAL's methane-band zones and belts, the map's luminance, the vortices as domes, and the tile's geostrophic
height (h = f ψ / g). The light tilts the ellipsoid's normal and casts shadows with a five-step march.

P11, the descent:
- **The air.** Hydrostatic profiles from Galileo and Cassini, from 10⁻¹⁰ to 10⁴ bar, plus Cassini's winds.
- **Heat and crushing.** The entry heat includes the hydrogen shock layer's radiation, fitted on Galileo's 30 kW/cm².
  Each craft has its own crush pressure.
- **The volume** (`giantInside`). Three decks with storms and Saturn's polar eye, lit through the decks above.
  Lightning is a pure function of the clock, and a CPU twin plays its thunder.
- **The cockpit.** An AIR panel and the calls.
- **The free camera.** It now flies down into the clouds; its speed goes as the distance to the cloud tops.
- **The continuity.** Within 450 km of the deck's top, the volume and G9's surface are mixed ray by ray, by the distance
  at which the ray meets the deck. Near clouds come out of the deck as the camera comes down, far ones melt into the map.

Inside cost on the mini: 25 ms in play (the Earth's low flight 30), ~39 ms at a fixed quality.

G9's convective towers (JunoCam's pop-up clouds: bright domes with their shadows under a low Sun, carried with the
clouds, none in a named vortex's calm core) and the JunoCam comparison were done on 1 November.

PLAN-GEANTES-VOLUME (1 November, from Alex's sessions 4p–4t): V1 the lightning searched once a frame on the CPU (−2 to
−3 % inside); V2 the eye's well no longer darkened by decks that are not there; V3 no more line at the deck's horizon in
the fade band; V4 every height the air sets scaled by s(φ) = g_eq / g(φ) (Somigliana, Alex's formula: 0.859 at Jupiter's
poles, 0.753 at Saturn's), the flight's air read at that level too; V7a the volume carried by the zonal wind (two phases
half a 10 h cycle apart, each ray reading one by its weight — reading both cost +36–45 % during a fade —, +4–5 %). Still
pending: an ablative shield, V7b (the named vortices inside).

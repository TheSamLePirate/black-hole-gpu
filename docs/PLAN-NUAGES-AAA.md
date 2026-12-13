# Plan — nuages, brouillard, pluie et orage de qualité AAA, au meilleur coût (21 octobre 2026)

Branche `plan-rendu-raster-aaa`. Suite de [PLAN-RENDU-RASTER-AAA.md](PLAN-RENDU-RASTER-AAA.md) (étape 3 : atmosphère et
nuages). Progression : [progress/raster-aaa/NUAGES.md](progress/raster-aaa/NUAGES.md).

## Évolution du 13 décembre 2026 — formations volumétriques

Le code courant est décrit dans [GRAPHICS-PIPELINE §5.1](GRAPHICS-PIPELINE.md#51-quels-groupes-de-passes-pour-quel-chemin).
Les lots historiques ci-dessous décrivent les étapes antérieures. L'atlas partagé est une implémentation indépendante,
inspirée de la séparation forme, érosion et lumière de [Cloud Lab](https://github.com/lovisdotio/cloud-lab).

**[Panneau Météo](progress/nuages-volumetriques/meteo-fr.png).** Ouvrir Météo depuis le HUD ou Pause → Monde, choisir Nuageux puis une formation.
Le panneau reprend les valeurs de Paramètres, y compris les quatre niveaux de détail, la couverture de la carte
mondiale et le volume de cette carte. Le bouton de réinitialisation ne touche qu'à ces quatre réglages des nuages.
Les couches locales indiquent leur base, leur sommet en mètres au-dessus du sol et leur couverture. Le volet
Vent, atmosphère et aurores regroupe le vent par temps clair, le balancement de l'herbe, la réfraction, les
mirages et les aurores (météo spatiale en direct et Kp de secours). Les préréglages continuent de piloter les
précipitations, les rafales, la visibilité et la structure des couches. Modifier la forme ne modifie pas ces valeurs.
Pour les tours, utiliser Orage pour donner la hauteur voulue à la couche. Pour les bancs et les lobes sous la couche,
utiliser Couvert. La forme seule ne déplace ni la base ni le sommet météorologique et ne change pas la physique
de vol. Les couches supérieures suivent toujours la météo. Avec la carte mondiale seule, l'effet se limite au relief
du volume dans les régions où la carte porte des nuages. L'option Détail des nuages météo règle le compromis temporel
et spatial. Les profils Ultra et Cinématique sont destinés aux machines disposant d'une marge GPU ou à la photo.

**Vol, 13 décembre 2026, base d6f1072f4.** [Équilibré en sortie de balayage](progress/nuages-volumetriques/m1-flight-storm-balanced-recovery.png)
et [Performance au bord de la couche](progress/nuages-volumetriques/m1-flight-cloudy-performance-pan.png).
La caméra peut alterner les diagonales en vol régulier. Le quart reste réservé aux mouvements lents en Performance.
En contre-jour, du grain reste visible sur le bord éclairé. Les marches proches privilégient les premiers mètres
sur les rayons rasants. Le sommet de la supercellule varie selon le champ de développement local.
La carte des ombres défile par texels entiers dans le plan solaire, avec rafraîchissement immédiat des bords entrants. Le vent n'invalide plus
une carte entière à chaque changement de case de 100 m.

[Mesures et données de vol](GRAPHICS-PIPELINE.md#84-coûts-de-référence-publiés-passes-de-calcul).
Les quatre passes coûtent moins en médiane sur les trajets par pas, avec des exceptions par phase.
En vol continu, les 60 images/s du M1 Max et les 25 du mini restent à atteindre. Le profil Performance
n'accélère pas systématiquement le jeu. Conserver Équilibré par défaut. Pour la suite, isoler les rafraîchissements
complets des ombres sur mini et mesurer le reste de l'image sur une boucle soutenue, à température stabilisée.

**Résultats du 13 décembre, jusqu'à v6.** [Mer de nuages](progress/nuages-volumetriques/m1-v6-sky-sea.png),
[cumulus](progress/nuages-volumetriques/m1-v3-sky-cumulus.png),
[stratocumulus](progress/nuages-volumetriques/m1-v6-sky-stratocumulus.png),
[carte à 30 km](progress/nuages-volumetriques/m1-v3-map-30000.png). Pour le vol, commencer en Équilibré.
[Performance](progress/nuages-volumetriques/m1-v6-towers-auto-performance-1.png) peut ajouter du grain dans un
contre-jour par rapport à [Équilibré](progress/nuages-volumetriques/m1-v6-towers-auto-balanced-2.png).
Sous les mammatus, les bandes anguleuses [avant](progress/nuages-volumetriques/m1-v3-sky-mammatus.png)
ne se voient plus sur la [reprise](progress/nuages-volumetriques/m1-v6-sky-mammatus.png). La supercellule à 7 100 m
garde une zone très lumineuse vers l'horizon, avec davantage de relief dans sa partie basse
([avant](progress/nuages-volumetriques/m1-v3-sky-supercell.png), [après](progress/nuages-volumetriques/m1-v6-sky-supercell.png)).
Le [balayage](progress/nuages-volumetriques/m1-v6-pan-turn.png) force un calcul complet et
[l'arrêt](progress/nuages-volumetriques/m1-v6-pan-rest.png) réactive le damier. Ce test contrôle la décision à chaque
pas, sans prouver l'absence de traînées dans toutes les conditions.
Les [stries du prototype](progress/nuages-volumetriques/m1-v2-sky-cirrus.png) ont disparu sur la
[vue reprise](progress/nuages-volumetriques/m1-v3-sky-cirrus.png).

**Contrôle visuel reproductible, M1 Max 1280×800.** Sur les PNG du 13 décembre, utiliser les valeurs de
l'image affichée Y = 0,213 R + 0,715 V + 0,072 B, sur 255. Dans le ciel de l'orage Performance, pour x dans
[915,1215[ et y dans [42,250[, prendre la moyenne des écarts absolus entre Y et la moyenne de ses quatre
voisins à deux pixels sur chaque axe. Résidu de 1,93 [avant](progress/nuages-volumetriques/m1-v3-towers-auto-performance-1.png)
et 0,87 [après](progress/nuages-volumetriques/m1-v6-towers-auto-performance-1.png). A/A nul. Ajouter six niveaux
quand (x+y) modulo 4 vaut 0 ou 1 donne 6,08 sur la seconde vue. En Équilibré, ce résidu passe de 0,43 à 0,55.
Le résidu inclut la texture du nuage et le bruit, il ne mesure ni le scintillement ni la fidélité.
Sur la supercellule, un pixel sur deux par axe dans [50,1230[ × [70,720[, l'écart entre les quantiles 95 % et
5 % passe de 91,92 à 99,99, et la part de Y ≥ 250 de 1,76 % à 0,23 %. Un aplat à 128 donne zéro pour les
deux mesures. L'exposition automatique et la géométrie changent ensemble.

**Reprise en vol et en galerie** ([M1 Max 133239](progress/nuages-volumetriques/m1-flight-gallery.json)).
[Cumulus](progress/nuages-volumetriques/m1-flight-sky-cumulus.png),
[cumulonimbus](progress/nuages-volumetriques/m1-flight-sky-cumulonimbus.png),
[mer de nuages](progress/nuages-volumetriques/m1-flight-sky-sea.png).
Même protocole, résidus de 0,80 en [Performance](progress/nuages-volumetriques/m1-flight-towers-auto-performance-1.png)
et 0,53 en [Équilibré](progress/nuages-volumetriques/m1-flight-towers-auto-balanced-2.png).
La [supercellule](progress/nuages-volumetriques/m1-flight-sky-supercell.png) reste très claire à l'horizon.
Le contraste P95−P5 redescend à 93,35, avec 0,32 % de pixels à 250 ou plus. La variation de hauteur est
conservée pour diversifier la forme. Aucun gain de contraste établi sur cette vue.

**Reprise du 13 décembre à 13:51 UTC** ([rapport M1 Max](progress/nuages-volumetriques/m1-scroll-sky.json)).
Le sommet de la [supercellule](progress/nuages-volumetriques/m1-scroll-sky-supercell.png) reste désormais
entre 84 et 100 % de la hauteur de couche, contre 72 à 100 % avant. Même vue et protocole, P95−P5 à
112,84 et 0,06 % des pixels à 250 ou plus. L'horizon reste clair. La comparaison porte sur deux captures
avec exposition automatique, elle ne permet pas de généraliser à toutes les heures. [Mammatus](progress/nuages-volumetriques/m1-scroll-sky-mammatus.png)
et supercellule ont aussi été vérifiés avec et sans caches de lumière et d'ombres.

**Limites.** La géométrie se répète avec des perturbations ancrées au monde et emportées par le vent. La colonne
préparée estime l'ouverture vers les deux hémisphères et la masse locale. Le cache solaire du jeu reste responsable
de l'éclairage directionnel. Il n'y a pas de solveur de convection ni de suivi individuel des cellules sur la planète.
Les lenticulaires ne sont pas déclenchés automatiquement par le relief et le cisaillement. L'option Supercellule
dessine un mur et une couronne, sans créer de circulation dans le modèle de vol. Le rejet des zones vides s'appuie
sur le masque météo. Il ne garantit aucune distance de saut à travers la densité érodée.

## La demande (21/10/2026)

> « Améliore les nuages, best techno possible pour le meilleur rendu au meilleur coût performance (brouillard, pluie et orage
> aussi), illumination et ombres correctes. »

## L'état de départ (inventaire du 21/10/2026)

Quatre représentations, composées par `earthLook` (trace.wgsl) en une seule couverture, une radiance et une distance :

- `cloudVolume` : la couche de la carte (cube : alpha, ou les nuages du jour GIBS), 1,5–4,5 km, 16 échantillons
  quadratiques, une même gigue ; densité = couverture 2D × fBm de bruit haché (jusqu'à 6 octaves) × trois `dnoise`.
- `wxCloud` : jusqu'à trois couches de la météo (préréglages, METAR, Open-Meteo) dans 250 km, 16 échantillons chacune.
- la couche plate de la carte (orbite, loin) et les cirrus (une coquille à 9 km).
- **Lumière** : pas de marche vers le Soleil — l'épaisseur optique solaire est une colonne verticale de la couverture 2D
  (ni ombre entre cumulus, ni cœur sombre) ; deux lobes de Henyey-Greenstein, octaves de diffusion multiple (Wrenninge),
  « powder » ; l'ambiante une couleur constante (ni ciel réel, ni sol renvoyé).
- **Ombres** : au sol, la couverture 2D projetée depuis 6 km (la couche est à 1,5–4,5 km : décalées au Soleil bas) et les
  couches météo en 2D ; **l'avion, les personnages, l'herbe ignorent les couches météo** (la lumière clé et la sonde lisent
  la seule coquille de la carte) ; l'air et le brouillard jamais ombrés (pas de rayons crépusculaires).
- **Brouillard** : une nappe à altitude fixe au-dessus de la mer, éclairée uniformément ; la brume selon la visibilité.
- **Pluie** : traînées en écran, gouttes sur la verrière, sol mouillé, son (PLAN-PLUIE) ; **aucun rideau de pluie dans le
  volume, aucun éclair**, l'orage une couche uniforme épaisse.
- **Coût** : dans le pipeline raster, chaque pixel ombré marche jusqu'à quatre volumes (16 à 48 échantillons) ; pas de
  passe propre aux nuages, ni de saut d'espace vide, ni de reprojection propre (les nuages reprojetés avec la profondeur
  du sol : traînées en parallaxe).

## Les techniques retenues

La référence de l'industrie pour des nuages volumétriques en temps réel qu'on traverse en vol : **Nubis** (Guerrilla —
Schneider, SIGGRAPH 2015, 2017, 2022 ; *Nubis³*, 2023), **Hillaire** (Frostbite 2016 ; ciel et atmosphère 2020), Microsoft
Flight Simulator. Leurs principes, adaptés à ce moteur :

1. **Une passe de nuages à part, à demi-résolution, reprojetée** — le levier de coût. Un seul milieu (carte, couches
   météo et cirrus réunis) marché une fois par pixel de demi-résolution, borné par la profondeur opaque du raster ; sortie :
   lumière diffusée, transmittance et profondeur du nuage ; un historique propre aux nuages, reprojeté avec **leur**
   profondeur ; la gigue en bruit bleu spatio-temporel. Les noyaux d'ombrage lisent ce tampon (remonté en résolution selon
   la profondeur) au lieu de marcher.
2. **Une vraie lumière** — rendue abordable par (1) : une marche vers le Soleil (quelques échantillons en cône, pas
   croissants), la diffusion multiple en octaves, l'effet « powder », **une ambiante physique du ciel partagée** par le sol, le
   décor et les nuages (le ciel clair calculé chaque image par le modèle de l'air, en harmoniques sphériques, à plusieurs
   altitudes — demande du 21/10), la lumière renvoyée par le sol sous les bases.
3. **Une carte de transmittance des nuages vue du Soleil** — une seule source d'ombre pour tout : le sol, les arbres,
   l'avion et la lumière clé, le cockpit, **les rayons crépusculaires** (la table de perspective aérienne la lit par tranche),
   l'ombre lointaine des nuages sur eux-mêmes.
4. **Des formes et des types** : cumulus, stratocumulus, stratus, cumulonimbus (enclume), profils verticaux par type ;
   bruits 3D cuits (Perlin-Worley, détail Worley, distorsion « curl ») à la place du bruit haché ; une évolution lente.
5. **Orage, pluie, brouillard** : rideaux de précipitation dans le volume sous les bases, éclairs (la lumière dans le nuage,
   le ciel et le sol, le tonnerre retardé), brouillard de vallée suivant le relief et ombré, mouillage progressif.

## Étapes (chacune mesurée en vol, image et coût, contre la précédente)

| | Étape | Contenu | Preuve |
|---|---|---|---|
| N0 | **Référence** | scènes météo figées et en mouvement (cumulus, couvert, orage, brouillard ; Tarifa, Alpes) dans les tests de vol ; coût et image actuels | mesures enregistrées |
| N1 | **La passe de nuages** | demi-résolution, un milieu unique, bornée par la profondeur raster, historique et profondeur propres, gigue en bruit bleu ; les noyaux lisent le tampon | coût des nuages divisé, image égale ou meilleure, en mouvement sans traînées |
| N2 | **La lumière** | marche vers le Soleil, ambiante du ciel réel, sol renvoyé | cœurs sombres, liserés argentés, contre-jour ; coût borné |
| N3 | **La carte d'ombres des nuages** | transmittance vue du Soleil ; sol, décor, avion, lumière clé, rayons crépusculaires | ombres au bon endroit au Soleil bas ; l'avion à l'ombre sous un couvert |
| N4 | **Formes et types** | types de nuages, profils, bruits cuits, évolution | cumulus bourgeonnants, stratus, cumulonimbus et enclume |
| N5 | **Orage, pluie, brouillard** | rideaux, éclairs et tonnerre, brouillard de vallée ombré, mouillage progressif | une cellule orageuse lisible au loin, le brouillard dans les vallées |
| N6 | **La mer** (demande du 21/10) | la mer en raster (FFT existantes), son reflet du ciel physique et des nuages, l'écume, la transmission et la couleur de l'eau selon la profondeur, l'état de la mer selon le vent de la météo ; au meilleur coût | une mer crédible au Soleil bas, sous un couvert, par vent fort |

Invariants du dépôt : WGS84 partout, aucun phénomène existant supprimé (éclipses dans les nuages, nuages du jour, METAR),
réglages accessibles à TARS, le chemin tracé gardé comme référence.

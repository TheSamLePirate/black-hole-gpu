# Fiche : le zoom net en photo, en film, au drone (Z4, seconde moitié ; 2 janvier 2027)

**Statut : A et B accordés le 2 janvier ; A fait ([avant et après](progress/cadrages/film-zoom-avant-apres.jpg)), B après la mesure du §4.3.** Accord de Sam sur le lot : « ok pour tout ». Suite de [la première moitié](ETUDE-IMAGES-ZOOM-2027-01-01.md).

**En bref.** La photo enregistrée est déjà nette. Deux choses ne le sont pas : le « Rendu » d'une image, et le relief d'un film, déformé par un défaut déjà en ligne. Le drone et la caméra secondaire n'ont rien à
corriger.

## 1. Ce qui marche déjà

Essayé dans la vraie page (MacBook, Cervin, champ 9°, tuiles du disque) ; [planche](progress/cadrages/zoom-photo-film-etat.jpg).

| D'où vient l'image | Photos fines | Relief fin | État |
|---|---|---|---|
| Vue du jeu | oui | oui | bon |
| Image enregistrée en PNG (le bouton du mode photo appelle la même fonction, lu dans le code) | oui | oui | bon |
| **« Rendu » d'une image**, hors ligne | **non** | **non** | même flou avec et sans le zoom net |
| **Film du Studio**, coupé net de 45° à 9° | oui, dès la première image | **déformé** | grands triangles jusqu'à la 30ᵉ et dernière image |
| Drone vu de dehors | même chemin que la vue | même chemin | le champ suit le zoom (6° dessinés) ; pas d'image comparée |
| Caméra du drone | sans objet | sans objet | champ fixe : 78° en FPV, 43 et 44° sur les drones photo ; le zoom net commence sous 15° |
| Caméra secondaire | sans objet | sans objet | **elle n'existe pas** : [son plan](PLAN-CAPTEURS-CAMERA-SECONDAIRE.md) n'est pas commencé |

**Causes, lues et mesurées**
- **Film** : au départ, l'horloge passe de celle de la page à celle du film, qui était 5,6 s en arrière. Le fondu de la grille du zoom vaut alors 7,9 au lieu de 0 à 1, et les hauteurs sont extrapolées. D'après la formule, il
  s'arrange quand l'horloge du film a rattrapé son retard (pas essayé). *Corrigé en codant A* : le relief ordinaire suit l'horloge de la page, il n'est pas touché ;
  les ombres d'horizon de la Lune et des planètes l'étaient.
- **Rendu d'une image** : il passe par l'ancien calcul, rayon par rayon, qui ne lit ni les photos fines ni la grille du zoom.

## 2. Ce que je propose

| | Lot | Ce que Sam verrait | Mon temps, estimé |
|---|---|---|---|
| A | **Horloge du film** : un fondu reste entre 0 et 1, et une horloge qui recule le termine au lieu de l'allonger ; pour la grille du zoom et les ombres d'horizon de la Lune et des planètes | des films au zoom avec le bon relief | 20 min |
| B | **« Rendu » d'une image près du sol** : fait par le dessin du jeu, comme une image de film (plusieurs sous-images moyennées), et non plus par l'ancien calcul. L'espace et le trou noir ne changent pas | un rendu aussi net que l'écran | 1 h |
| — | Drone, caméra secondaire | rien à faire maintenant | 0 |

- **B suit la décision de Sam** : près du sol, le dessin du jeu seul, jamais l'ancien calcul.
- **Rien n'est ajouté au programme du sol** (`trace.wgsl` inchangé). S'il fallait y toucher, j'arrête et je le dis.
- **Pour Sam, plus tard** : un téléobjectif sur les drones photo serait une nouveauté du jeu, pas une correction. Un 70 mm voit 16,5° de haut : le seuil du zoom net (15°) serait à revoir aussi.

## 3. Plafonds

| | Plafond |
|---|---|
| Image du jeu, avec et sans zoom | **0 ms** : aucun programme changé. Vérifié à la définition du joueur (2250 × 1461), loin et au zoom, avec témoin |
| Film | 0 ms par image |
| Rendu d'une image (B), 1 600 × 900, 8 sous-images | **10 s**, une fois les données arrivées |
| Taille du rendu (B) | 16,8 millions de points, le budget d'un film. Au-delà (8K) : agrandi, et la boîte le dit |
| Mémoire graphique (B) | celle d'un film de même taille, rendue à la fin |
| Réseau | rien de plus que la vue : 128 tuiles au plus par visée |

**Arrêt** : un plafond dépassé, ou une image moins bonne que l'ancien rendu quelque part : les chiffres et les images d'abord.

## 4. Ce qui le prouvera

1. **A** : un essai où l'horloge recule (l'ancien code y donne plus de 1) ; le même film refait, première et dernière image comparées à la vue ; un film sans zoom identique à avant.
2. **B** : rendu et écran côte à côte au Cervin, sur une plage et dans une ville ; l'espace identique au point près à l'ancien ; annuler, mettre en pause et enregistrer marchent encore.
3. **Rattrapage de la première moitié** : elle a été mesurée à 1 500 points de large. Je mesure son coût sans zoom et au zoom à 2250 × 1461, puisque le programme du sol paie le code qu'il contient.

kerr-mini et iPad : « non mesuré ». Aucune charge de l'IGN prévue : le Cervin et les tuiles du disque suffisent.

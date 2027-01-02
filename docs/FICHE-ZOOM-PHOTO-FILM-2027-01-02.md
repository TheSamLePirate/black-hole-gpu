# Fiche : le zoom net en photo, en film, au drone (Z4, seconde moitié ; 2 janvier 2027)

**Statut : A en ligne le 2 janvier (`252df8a11`, [avant et après](progress/cadrages/film-zoom-avant-apres.jpg)) ; B fait, pas encore envoyé : ses images attendent Sam (§5).** Accord de Sam sur le lot : « ok pour tout ». Suite de [la première moitié](ETUDE-IMAGES-ZOOM-2027-01-01.md).

**En bref.** La photo enregistrée est déjà nette. Deux choses ne le sont pas : le « Rendu » d'une image, et le relief d'un film, déformé par un défaut déjà en ligne. Le drone et la caméra secondaire n'ont rien à
corriger.

## 1. Ce qui marche déjà

Essayé dans la vraie page (MacBook, Cervin, champ 9°, tuiles du disque) ; [planche](progress/cadrages/zoom-photo-film-etat.jpg).

| D'où vient l'image | Photos fines | Relief fin | État |
|---|---|---|---|
| Vue du jeu | oui | oui | bon |
| Image enregistrée en PNG, hors du mode photo | oui | oui | bon |
| Mode photo, vue immobile | **non** | **non** | *corrigé le 2 janvier :* je l'avais dite bonne ; l'ancien calcul y reprend l'image au bout d'un moment (lu dans le code, pas comparé en image) |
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

## 5. B : ce qui est fait

**Planches** : près du sol, [écran, ancien et nouveau rendu](progress/cadrages/rendu-image-avant-apres.jpg) (Cervin, Golden Gate, San Francisco, Pacifique) ; vue de haut, avec nuages et terres, de
[30 à 45 km](progress/cadrages/terre-de-haut-30-45km.jpg), de [50 à 100 km](progress/cadrages/terre-de-haut-50-100km.jpg), à [400 km et la Terre entière](progress/cadrages/terre-de-haut-400km-entiere.jpg).

**La limite : 50 km d'altitude** (`tiers.ts STILL_GAME_TOP_KM`), décision de Sam du 2 janvier 2027. « Faut prendre le meilleur » : les deux rendus comparés sur les mêmes vues, de 3 km à la Terre entière.

| Altitude | Le meilleur | Pourquoi |
|---|---|---|
| 0 à 12 km | dessin du jeu, nettement | l'ancien n'a ni bâtiments, ni câbles de pont, ni lumières de nuit ; eau d'une autre couleur, encore noir après 90 s au Cervin |
| 25 à 50 km | dessin du jeu | l'ancien perd tout le reflet du Soleil bas sur la mer et montre les carrés de la photo dans la baie de San Francisco ; il a seulement des nuages lointains un peu plus nets |
| 95 à 100 km | partagé | le dessin du jeu garde le reflet du Soleil, mais la mer lointaine y fait des marches nettes, à peine visibles à 50 km |
| 400 km, Terre entière | ancien | l'écran y passe déjà par l'ancien calcul ; le Studio y sort une image floue (essayé, écarté) |

Au-dessus de la limite, rien ne change : à 106 km, ancien et nouveau « Rendu » sont identiques au point près. Un autre monde que la Terre (Lune, Mars) : le dessin du jeu partout où l'écran l'utilise ; pas essayé en image.

**Ce qu'il a fallu corriger en route**
- L'image attend la mer proche, que rien n'attendait : l'eau sortait grise. Le moteur suit l'horloge de la page pendant l'attente, puis elle se fige ; l'heure du jeu ne bouge pas.
- L'attente dure tant que des données arrivent : deux minutes au plus, arrêt après 30 s sans rien de nouveau, et la fenêtre le dit.
- Les lampes de nuit prennent la même part de l'image qu'à l'écran, quelle que soit la taille demandée ; sinon elles éclairaient plusieurs fois moins. Une image garde 70 % de la lumière de l'écran à San Francisco et 76 % à New York (51 % avant ce réglage, à San Francisco).
- Lancé du mode photo, le rendu garde le dessin du jeu. Une vidéo demandée pendant qu'une image est affichée prend sa place.
- L'EXR près de la mer échouait, sur la vue du jeu aussi : corrigé.

**Plafonds** (M1 Max) : 1 600 × 900 et 8 sous-images, données arrivées : 1 à 3 s, un cas à 7,7 s au couchant (10 permis ; durées relevées pendant les essais, pas une mesure au calme). 4K : 5 s, dessiné à 71 % de la taille × 2, sans erreur
de la carte. Jeu et films : un facteur 1 de plus sur la taille des lampes dans le programme du décor, `trace.wgsl` inchangé ; mesuré à 2250 × 1461, San Francisco de nuit : −0,16 ms par image (témoin A/A 0,08, recompilation −0,16), donc rien. L'EXR sort à la taille dessinée (3 200 × 1 800 pour 1 600 × 900).

**Gardes** : `tests/studio-still.test.ts` ; `tests/e2e/render-still.e2e.test.ts` (l'image à 0,9–1,1 sur 255 de l'écran, l'ancien calcul à 13 ; mode photo, pause, reprise, arrêt, vidéo, 4K, EXR et 16 bits, 49 et 51 km).

**Une plaque grise sur la mer**, Toulon à 25 km, dans le nouveau rendu seul : la photo aérienne de l'IGN est vide au large, en blanc pur, et ce blanc est pris pour la couleur de la mer (tuile 13/4237/3007 relue sur le
disque ; aucune tuile ne manquait). Le rendu, plus fin que l'écran, va la chercher. Pas corrigé : registre.
kerr-mini, iPad et Lune : non essayés.

## 6. Où la Terre proche passe encore par l'ancien calcul

Par lecture du code le 2 janvier, rien n'est corrigé ici.

| Où | Ce que voit le joueur |
|---|---|
| **Mode photo**, vue immobile, et son PNG (`main.ts` `rasterHold`) | l'image nette est reprise par l'ancien calcul au bout d'un moment |
| À pied, loin de la mer | sol par l'ancien calcul |
| Vidéo d'une prise (« take »), surimpression de poses | chaque image par l'ancien calcul |
| Au-delà de 70° de latitude | sol par l'ancien calcul, au jeu et au « Rendu » |
| Réglage « Traced (classic) » | le joueur peut encore le choisir |
| Carte graphique sous 22 textures par programme, ou vue de plus de 4,2 millions de points | ancien calcul en permanence |
| Relief réel coupé, polarisation, autre bande que le visible | ancien calcul |
| Sonde de lumière | rien : elle n'éclaire que les reflets |

# Fiche : un relief plus fin au zoom (Z2 ; 2 janvier 2027)

**Statut : proposée, rien n'est codé.** Suite de [Z1](ETUDE-ZOOM-2027-01-01.md). Sam choisit sur les images du §5.

**En bref.** Au zoom, le sol visé passe d'un point tous les 38 m à un point tous les 9,6 m : des arêtes quatre fois plus découpées. Cette grille aurait ses propres hauteurs, pour le dessin seul. Elle peut donc aussi effacer les fines
lignes est-ouest de l'IGN, sans bouger le sol que touchent les appareils.

## 1. Ce que le joueur verrait

- **Où** : un relief visé entre 5 et 20 km environ, champ sous 15°, en vue libre, photo, film et « Rendu ». Là où le relevé est fin : France, Suisse, Luxembourg, États-Unis, Japon, Nouvelle-Zélande, et l'Europe que couvre Mapterhorn. Ailleurs, rien de plus :
  la donnée mondiale n'a pas ces détails.
- **Quoi** : la silhouette d'une crête, et la lumière sur ses pentes. L'éclairage du sol prend déjà sa pente sur les points de la grille dessinée (lu dans `terrain-raster-hint.ts`).
- **Gain au mieux, calculé** : longueur d'un segment droit à l'écran, à 9 km, image de 2250 × 1461 (sol dessiné sur 1 095 lignes).

| Champ | Aujourd'hui, 38 m | Z2, 9,6 m |
|---|---|---|
| 9° | 30 points | 7 |
| 3° | 89 | 22 |
| 1° | 267 | 67 |

- **Ce que Z2 ne fera pas** : à 1 ou 2°, les segments se verront encore. L'étude promettait mieux, c'était trop. Il faudrait alors 2,4 m et le LiDAR de l'IGN : un autre lot.
- **Aucun gain de vitesse** : ce lot se justifie par l'image seule.

## 2. Comment

- **Une seconde grille de 257 × 257 points**, tous les 9,6 m, dans celle de Z1 : un carré de 2,5 km du nord au sud, 1,7 km d'est en ouest à notre latitude. Autour, la grille à 38 m reste.
- **Ses hauteurs à elle**, calculées à partir de quelques tuiles du lieu visé, rangées à part. Ni les autres grilles, ni le programme qui éclaire le sol, ni `trace.wgsl` ne changent.
- **Même règle que Z1** : rien n'existe avant le premier zoom ; le sol d'avant reste dessiné jusqu'à l'arrivée des tuiles, puis un fondu de 0,8 s.

## 3. Plafonds

| | Plafond | Repère |
|---|---|---|
| Image sans zoom, 2250 × 1461 | **0 ms** : ni passe, ni tampon, ni demande | tenu par Z1 |
| Image au zoom, 2250 × 1461 | **+0,5 ms**, témoin A/A à côté | Z1 : +0,3 ms, sous le bruit, à 1 500 points de large |
| Calcul des hauteurs, à chaque visée nouvelle | 1 ms, une fois | Z1 : 0,3 ms |
| Mémoire | **6 Mo**, rendus après 60 s sans zoom | Z1 : 3 Mo, et 1,5 Mo par anneau |
| Réseau | **9 tuiles par visée**, 30 par minute, une fois la visée posée 0,5 s | une tuile de l'IGN : 262 Ko avant compression |
| IGN | la file commune de 20 demandes par seconde, après tout le reste ; aucune si la tuile est déjà là | un seul refus arrête les demandes de la visée |

kerr-mini et iPad : « non mesuré » tant qu'ils ne sont pas rendus.

## 4. Ce qui ne doit pas bouger

| | Pourquoi c'est un risque | La preuve, avant tout dessin |
|---|---|---|
| **Contact au sol** (roues, patins, marcheur, pilotes automatiques) | si les tuiles visées entraient dans la réserve commune, le sol sous un autre appareil changerait parce qu'on le regarde | mêmes hauteurs au bit près, en cent lieux, zoom éteint, allumé, visée ailleurs ; et aucun lecteur du contact ne connaît la grille (l'essai de Z1 étendu) |
| **Hauteur des pistes** | les pistes du monde prennent la médiane du relief chargé dessous, remesurée toutes les 10 s | les niveaux de dix pistes, avec et sans visée dessus |
| **Sauvegardes** | un appareil posé est rechargé sur le sol lu | aller et retour d'une partie posée en pente, zoom allumé |
| **Ce qui est posé sur le sol dessiné** (arbres, bâtiments, ponts, rivages) | sur une arête affinée, un arbre ou un toit peut flotter ou s'enfoncer | la pose des arbres lointains lit déjà la grille du zoom de Z1 ; celle des bâtiments, à vérifier. Comparer l'image entière. Un rivage ou un pont qui bouge : arrêt |

**Étape 1, faite le 2 janvier** ([zoom-contact](../tests/zoom-contact.test.ts), chaque preuve avec son témoin) :

- **Contact** : cent lieux, quatre vues chacun (sans zoom, zoom sur un sommet, zoom sur l'appareil, regard ailleurs). L'écart est de quelques nanomètres, l'arrondi du calcul. Ce n'est donc pas « au bit près ».
- **Un défaut trouvé et corrigé**, sans rapport avec le zoom lui-même : au bord d'un relevé, le sol touché dépendait de la vue ([registre](PROBLEMES-A-REGLER.md)).
- **Pistes** : leur hauteur dépend déjà un peu de la vue, sous le seuil de 0,3 m qui les déplace, sauf exception. Laissé tel quel, au registre.
- **Sauvegarde** : un appareil posé sur une pente de plus de 10 % revient au même point, à 2 mm près au-dessus du sol, sous les quatre vues.
- **File de demandes** : à 250 m/s, les tuiles sous l'appareil ne sont jamais demandées plus tard avec le zoom, et ne manquent pas davantage. Témoin : si le zoom prenait les places de la file commune, le sol manquerait.

## 5. Les fines lignes est-ouest de l'IGN

**La cause, déjà établie** : l'IGN a un point tous les 9,54 m du nord au sud ; nous en demandons un tous les 6,66 m, et certaines rangées se répètent. **Mesuré le 2 janvier sur 537 tuiles déjà sur le disque, rien demandé** : du nord au sud, le relief est
environ trois fois plus cassé que d'est en ouest, à tous les niveaux de 12 à 15.

**Corriger partout ou au zoom seul ?** Un adoucissement de toute la France déplacerait aussi le sol touché :

| Déplacement par l'adoucissement, niveau 14 | Médiane | 99 % des points | Maximum |
|---|---|---|---|
| Terrain plat (pente sous 2 %) | 1,5 cm | 7 cm | 1,35 m |
| Tout terrain | 8 cm | 1,8 m | 17,7 m, au bord des falaises |

**Je conseille : au zoom seul**, dans les hauteurs propres à la nouvelle grille. Le sol touché ne bouge pas. En contrepartie, les lignes restent là où la grille ordinaire est dessinée ; on ne les a vues qu'à longue focale.

**Les images pour que Sam choisisse**, même vue, même lumière, avec un détail agrandi deux fois. Lieux : les glaciers du Mont Blanc depuis Chamonix (9° et 4°), et une arête rocheuse, où l'on verrait une perte de détail.

| | Image | Données | Ce qu'on risque |
|---|---|---|---|
| A | comme aujourd'hui, à 9,6 m | aucune de plus | les lignes, plus visibles qu'à 38 m |
| B | **adoucie** du nord au sud, sur un point et demi | aucune de plus | un peu de mollesse sur les arêtes |
| C | demandée **au pas de l'IGN**, 9,54 m, puis interpolée en douceur | la même zone en 30 % de points en moins, mais 9 tuiles à redemander par visée | des demandes que le jeu ne garde pas pour le reste ; l'origine de la grille de l'IGN à retrouver |

Mon pari : C garde les arêtes, B suffit peut-être sur la neige. L'image tranchera. Si B et C se valent, B, car elle ne demande rien au réseau.

## 6. L'ordre des essais

| | Essai | Ce qui arrête |
|---|---|---|
| 1 | Les preuves du §4, sur le code d'aujourd'hui, avant d'ajouter la grille | une hauteur de contact qui dépend déjà de la visée : je répare et je le dis |
| 2 | Cervin et Yosemite à 9 et 3°, tuiles du disque : avant, après | pas de différence visible à 3° |
| 3 | A, B et C au Mont Blanc ; **C demande au plus 18 tuiles à l'IGN, avec ton accord** | Sam choisit, ou garde A |
| 4 | Visée qui bouge, zoom et retour, vol bas, film et « Rendu » | un trou, un saut, un arbre qui flotte |
| 5 | Mesures à 2250 × 1461, au calme, A/A et témoin positif | un plafond dépassé |
| 6 | Images avant et après à Sam, puis envoi | — |

**Mon temps, estimé** : 2 h 15, sans compter la file, la CI ni les accords. Repère : Z4, première moitié, en a pris 1 h 30.

**À décider par Sam, à l'étape 3** : A, B ou C. **Par la coordination** : les 18 tuiles de l'IGN.

# Canigou depuis Marseille — vérification du 7 décembre 2026

**Conclusion : le modèle du jeu permet une émergence du sommet, mais le rendu observé ne reproduit pas encore une silhouette identifiable.** Aucun correctif du renderer n'est livré dans ce lot. Le test média conserve son échec optique.

Point de vue : Notre-Dame-de-la-Garde, 43,28398° N, 5,37131° E, œil à 162 m MSL. Sommet utilisé : 42,51889° N, 2,45667° E, 2 784,66 m MSL. Les deux positions passent par WGS84 et le géoïde EGM2008 du jeu. Distance oblique : **252,80 km**, cap **251,35°**. La référence physique est la [note IMCCE sur le Canigou depuis Notre-Dame-de-la-Garde](https://www.imcce.fr/newsletter/docs/Canigou_NDG.pdf) ; nos coordonnées et notre profil d'air ne sont pas exactement ceux de ses tables.

## Dates calculées pour 2027

| Date | Heure UTC | Heure à Marseille | Écart horizontal Soleil–sommet |
|---|---|---|---|
| 10 février 2027 | ≈ 17:03 | ≈ 18:03 CET | −0,130° |
| **31 octobre 2027** | **≈ 16:33** | **≈ 17:33 CET** | **−0,023°** |

Le 31 octobre est le coucher le mieux centré parmi ces deux occurrences ; le 10 février est le prochain. Calcul du centre solaire à la hauteur apparente du sommet, avec les éphémérides et l'air du jeu, pas une prévision de visibilité réelle. Air illustratif après mistral : 8 °C, point de rosée −4 °C, 1 022 hPa. Les minutes dépendent de cet air, de l'œil et du point du massif visé. Il faut un air transparent sur tout le trajet. Le phénomène n'implique pas que la montagne soit visible seulement deux jours par an : ce sont les alignements du coucher derrière le sommet.

## Calcul et observation sont deux preuves différentes

- Sans réfraction : sommet environ **7,85′ sous l'horizon marin** calculé.
- Air standard du jeu : environ **1,18′ au-dessus** ; air illustratif froid : **3,28′**, soit une émergence projetée d'environ **241 m** à la distance du sommet.
- Table publiée dans la page : relèvement **1 018,91 m**, calcul CPU **1 018,74 m**. C'est l'accord de deux lecteurs du même modèle, pas une validation physique indépendante.
- Captures au vrai champ vertical de 2°, canevas 1280×720 : le bas du Soleil reste presque rectiligne. Aucun profil de Canigou identifié. La vue large montre les îles au premier plan, pas la preuve du massif.
- Fenêtre projetée entre sommet et mer : luminance SDR 27,46 avec relèvement, 28,91 sans ; différence **5,0 %**, sous le seuil diagnostique de 20 %. Répétition A/A : **0,34 %**, sous 3 %. Le test échoue sur le contraste. La sonde de silhouette n'a pas encore son témoin positif indépendant : ces valeurs ne certifient pas une occultation montagneuse.
- Sans toute réfraction, le Soleil change aussi de hauteur : cette image ne peut pas isoler le seul relief. Le témoin utile conserve la réfraction du ciel et coupe seulement `liftOn`.

## Sources et reproduction

Run **kerr-mini `20261207-201653-canigou-view`**, arbre `3eeda2312` + changements locaux. Test 92,7 s ; 105,8 s pour le lancement complet. 0 erreur GPU déclarée. 5 476 fichiers Terre du disque, aucun téléchargement. Ce n'est pas une mesure de cadence. Les captures et [le rapport brut](canigou.json) de ce run sont conservés ici : [relèvement actif](temoin-releve.png), [sans relèvement du terrain](temoin-sans-relevement.png), [vue large 12°](large-12deg.png).

Commande : `bun run e2e --remote --name canigou-view canigou-marseille`.
Options : `CANIGOU_DAY=2027-02-10`, `CANIGOU_FOV`, `CANIGOU_OUT`.
Code : [outil média](../../../scripts/media/canigou-marseille.e2e.test.ts), [calculs](../../../tests/e2e/lib/canigou-marseille.ts), [tests unitaires](../../../tests/canigou-marseille.test.ts).

Les premiers essais étaient invalides pour juger la silhouette : `viewAt` demandait un zoom progressif, puis le gel empêchait ce zoom de quitter 60° ; le mode kiosk gardait aussi la résolution native. Corrigé par `film.eye` et une taille CDP explicite. La caméra est replacée après chaque saut de date pour garder le même lieu terrestre. L'air est préparé à 60° avant le zoom. L'attente explicite des compilations avant de chronométrer la construction de l'air a été ajoutée après le run optique, puis vérifiée en navigateur par la sonde de données ci-dessous. [Planche des résultats](result.html).

## Couverture du relief : hypothèse vérifiée après la remarque de Sam

Sonde dédiée `CANIGOU_PROBE=1`, **kerr-mini `20261207-202441-canigou-tiles`**, 7 décembre, même arbre local : [mesures brutes](tile-profile.json). Deux vues successives, Marseille puis près du sommet, même point géodésique et mêmes empreintes demandées à `earthTiles.heightAt(q, foot, true)` :

| Caméra | Empreinte demandée | Niveau le plus fin disponible au sommet | Résolution effective | Hauteur MSL échantillonnée |
|---|---|---|---|---|
| Marseille | 12 m | **z7** | **901 m** | **2 403 m** |
| Près du Canigou | 12 m | z14, partiellement pondéré avec le niveau voisin | 12,46 m | **2 774 m** |

**Les tuiles fines ne sont effectivement pas publiées au Canigou depuis Marseille**, malgré `detailReach=veryFar` et l'attente de données terminée. Il reste du relief grossier, pas une absence totale de relief. Les fenêtres publiées sont dans le JSON. La lecture shader et son équivalent CPU replient vers ces niveaux disponibles : `earthH` / `heightAt`. Les fenêtres suivent principalement la caméra ; le décalage vers le regard est borné en nombre de tuiles, il ne déplace pas toute la fenêtre fine au massif visé à 253 km.

Le déficit de **371 m** dépasse l'émergence attendue de 241 m. En remplaçant seulement la hauteur du sommet par l'échantillon de 2 403 m dans le même modèle, le point passe **1,77′ sous l'horizon marin** (environ 130 m cachés), contre +3,14′ pour l'échantillon local à 2 774 m. À une empreinte de 1 200 m, proche de la préparation de l'anneau lointain, la hauteur est 2 478 m : encore −0,78′ dans le modèle. Cela suffit à invalider la prémisse du test optique initial (sommet dessiné à 2 785 m). La hauteur interpolée réellement consommée dans le cache GPU raster n'a pas été lue : l'absence de tuiles fines est prouvée, pas l'intégralité de la chaîne d'occultation.

La sonde de données passe, **elle ne déclare pas le phénomène reproduit**. 5 assertions, 143 s pour le lancement complet ; 6 447 fichiers Terre du disque, 2 593 récupérés et conservés, 0 échec final du fournisseur. L'attente locale a affiché transitoirement une tuile en échec avant sa reprise. Cette comparaison a aussi revérifié en navigateur l'attente des compilations avant construction de l'air.

Commande dédiée (les variables `CANIGOU_*` ne sont pas automatiquement transmises par `e2e --remote`) :

```sh
bun scripts/remote.ts run --name canigou-tiles -- 'CANIGOU_PROBE=1 E2E=1 bun test --preload ./tests/e2e/lib/preload.ts scripts/media/canigou-marseille.e2e.test.ts --timeout 600000'
```

## Limite restante

Le calcul vise un sommet ponctuel connu ; il ne lit pas le profil complet du massif. Les anneaux raster atteignent le niveau 6 (environ 300 km, nœuds de l'ordre de 2,4 km), donc une ancienne mention de 155 km ne prouve pas une exclusion du Canigou. **Une portée géométrique de 300 km ne garantit ni les tuiles fines ni la conservation des crêtes.** Avant une nouvelle conclusion sur la réfraction, il faut préserver le profil lointain effectivement visible, puis lire sa hauteur/profondeur consommée et valider la silhouette par un témoin positif connu. Aucun chargement de massif ciblé ni correctif de LOD produit implémenté dans cette session. Aucun gain revendiqué.

Contrôles rapides : tests unitaires ciblés, typage, Biome, preuves formelles et inventaire pipeline. Le média est `tool-media`, pas un gate de régression. Aucun réglage, action ou graphe produit modifié ; aucune garantie de visibilité formelle ajoutée au système de rendu.

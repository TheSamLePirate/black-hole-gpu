# Étude : un relief fin au zoom (1er janvier 2027)

**Statut : la première étape (Z1) est faite et mesurée le 1er janvier 2027 (`feat/zoom-relief`, GRAPHICS-PIPELINE, ligne C6b-2). Le texte qui suit est
l'étude d'avant.** Demande de Sam : « corriger la cause, en plus, ça nous
permettra de vraiment utiliser le zoom ». Le défaut : [le Cervin à 9 km, champ de 9°](progress/cadrages/essai-2-cervin.jpg), silhouette en
segments droits de 60 à 80 pixels ([registre](PROBLEMES-A-REGLER.md)).

**En bref.** Le sol dessiné choisit sa finesse par la distance seule, jamais par le zoom. La donnée fine du Cervin est déjà chargée. Une grille de
plus, posée là où l'on regarde et seulement au zoom, suffit pour cette vue. Sans zoom, elle n'existe pas : coût nul, vérifié par un test.

## 1. Ce qui choisit la finesse

| Élément | Choisi par | Tient compte du zoom ? |
|---|---|---|
| Forme du sol (grilles de 257 × 257 points centrées sur la caméra) | la distance : un point tous les 38 m jusqu'à 4,9 km, puis 153 m jusqu'à 19,6 km, puis 611 m | **non, c'est le défaut vu** |
| Relevé d'altitude chargé (tuiles) | l'altitude de la caméra et l'angle d'un pixel ; fenêtre décalée vers le regard, mais qui doit contenir la caméra | en partie : juste sous la caméra, limité au loin |
| Images du sol (orthophotos) | la même règle | en partie |
| Bâtiments | la distance : détaillés à moins de 1,5 km, simplifiés jusqu'à 20 km (8 km en léger) | non |
| Arbres | la distance : arbres un par un tout près, forêt jusqu'à 7 km | non |
| Ponts et monuments | la distance : 45 km ; câbles électriques 2,5 km | non |

Les champs possibles vont jusqu'à 1° en caméra libre et 0,02° au télescope. Le drone a un champ fixe par modèle. La caméra secondaire et les
capteurs sont encore un [plan](PLAN-CAPTEURS-CAMERA-SECONDAIRE.md) : ils profiteront de la même grille s'ils passent par le même sol.

## 2. La plus petite correction

**Une neuvième grille, « de zoom », à part des huit autres** : 257 × 257 points tous les 38 m, soit un carré de 9,8 km, centrée sur le sol visé.

- **Quand** : champ étroit et sol visé au-delà de la grille de 38 m ordinaire. Deux seuils pour ne pas clignoter (par exemple allumée sous 15°, éteinte
  au-dessus de 20°, à régler sur images).
- **Raccord** : le carré est découpé dans la grille large, avec quelques mailles de recouvrement, et son bord glisse sur les triangles larges. C'est
  le raccord déjà en place entre les grilles actuelles, mais avec un trou qui n'est plus centré : deux trous si le carré touche deux grilles.
- **Rotation rapide, changement de zoom** : la grille large reste dessinée tant que la fine n'est pas prête, puis fondu (0,8 s aujourd'hui pour les
  autres). En tournant vite, on voit donc la finesse actuelle, jamais un trou.
- **Lecteurs à tenir d'accord** : l'ombre du relief, l'occlusion, l'eau et le rivage lisent la même hauteur. Une crête affinée dont l'ombre reste
  large se verrait ; arbres et bâtiments lointains posés sur l'ancien sol pourraient flotter de quelques mètres. À juger sur l'image entière.

**Limite** : 38 m à 9 km et 9° de champ donnent encore des segments de 15 à 20 pixels, quatre fois plus courts. À 1° de champ, il faut 9,6 m (lot 2).

## 3. Coût attendu

| | Sans zoom | Au zoom, lot 1 |
|---|---|---|
| Temps d'image | **nul** : ni passe, ni dessin, ni requête (test sur la liste des passes, les tampons et les tuiles demandées) | **estimé : 0,5 à 1,5 ms** sur kerr-mini, moins sur M1 Max |
| Quand la visée change | rien | un calcul de 66 000 hauteurs, une fois par déplacement de la grille, non mesuré |
| Mémoire | nulle, allouée au premier zoom | quelques Mo (hauteurs 264 Ko, deux fois pour le fondu ; 131 000 triangles) |
| Réseau | inchangé | inchangé au lot 1 |

- L'estimation vient d'un seul repère : toute la passe du relief coûtait 1,4 ms sur kerr-mini (1440 × 810, vue de mer). Elle est à mesurer, sur
  machine froide. Le mini est réservé : sa ligne restera « non mesurée » jusqu'à son retour.
- Cibles : 60 images/s sur M1 Max ; 30 sur le mini, plancher 24.
- **Noyaux** : au lot 1, le calcul des hauteurs et la passe qui dessine le sol. Le traceur n'a pas à changer. À confirmer en premier : le
  noyau qui éclaire le sol reconnaît chaque grille à un numéro ; il en reste de libres, mais s'il faut le recompiler, je le dirai avant.

## 4. Le sol touché ne dépend pas de la caméra

La grille de zoom n'est lue que par le dessin. Appareils, marcheur et pilotes automatiques gardent leur hauteur actuelle, lue dans les relevés
chargés autour de chaque appareil. Un test le tiendra : même hauteur de contact, zoom allumé, éteint, et visée ailleurs. Le lot 2 est le plus
délicat : s'il déplace les relevés chargés, ceux des appareils doivent rester (ils ont déjà leur réserve à part).

## 5. Les lots

| Lot | Ce que Sam verrait | Réseau |
|---|---|---|
| **Z1. La grille de zoom** | **le Cervin, vue A : une arête découpée au lieu de grands segments** ; de même tout relief entre 5 et 20 km | aucun |
| **Z2. Plus fin, plus loin** | le même sommet à 1° ou 2° de champ, rochers compris où le relevé les contient ; grille de 9,6 m et relevés chargés là où l'on vise | tuiles de plus à chaque visée, dans le budget commun ; IGN seulement avec accord |
| **Z3. Villes, arbres, ponts** | une ville lointaine au zoom avec ses toits, pas des blocs | données de bâtiments de plus, avec un plafond |
| **Z4. Images du sol et toutes les caméras** | un sol net au zoom, puis le même résultat en photo, au drone et dans la caméra secondaire quand elle existera | images de plus, même budget |

Chaque lot s'arrête à une image montrée à Sam et à une mesure. Z1 suffit à décider : si l'arête est belle et le coût tenu, on continue ; sinon, on
retire la grille sans rien laisser derrière.

**Recommandation : faire Z1 seul**, sur une branche à part, puis décider de la suite sur ses images.

*Lu dans* `src/system/terrain-cache-layout.ts`, `terrain-cache.ts`, `terrain-raster.ts`, `earth-tiles.ts` (`update`, `updateOrtho`, `groundAt`),
`building-cells.ts`, `building-far.ts`, `scenery-worker.ts`, `src/camera/optics.ts` ; avis de la session Overclock sur le raccord.

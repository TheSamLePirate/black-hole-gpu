# Entrelacement et performances : raster, traceurs et scènes

**5 décembre 2026 — analyse statique, sans changement du moteur ni nouvelle mesure GPU.**

Lecture de `67728ce75` et de la copie de travail présente au début de la session (modifications locales, notamment Studio et streaming, conservées). Les mesures ci-dessous sont **des archives datées**, pas un profil du code courant. Les propositions ne sont ni implémentées ni validées par ce rapport. Aucun jeu, e2e, benchmark ou campagne thermique n'a été lancé.

Références : [pipeline actuel](GRAPHICS-PIPELINE.md), [stratégie WebGPU AAA](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) §§7–8, 20, 24, [J5](PLAN-J5-GENERALISATION.md), [contrats T/Q/H/R](PLAN-REFRACTION-HORIZONS.md) et [C0](progress/refraction-horizons/C0.md).

## 1. Réponse aux deux questions

**Dessiner une ligne sur deux peut réduire le coût de certains shaders, mais ne constitue pas un gain gratuit de qualité, et ne divise pas le temps de l'image par deux. Je déconseille d'en faire le fonctionnement général du jeu.** En vol, les détails fins, les silhouettes, les reflets et les images gravitationnelles se prêtent mal à une ligne gardée de l'image précédente.

**Oui, il reste des pistes pour gagner en performances à qualité conservée.** Priorité au travail inutile supprimé : rejeter des objets réellement cachés, ne lancer un matériau que sur ses pixels, préparer les attributs réutilisés, réduire les accès mémoire redondants, et utiliser les caches avec une validité explicite. Les résultats restent à mesurer par scène ; le dépôt a déjà réalisé beaucoup des premières optimisations évidentes.

Trois distinctions déterminent le choix :

1. **Même calcul, moins de travail inutile** : meilleur candidat pour une image conservée, à vérifier numériquement et en mouvement.
2. **Approximation sous une erreur visible bornée** : demi-précision ciblée, LUT, LOD, réutilisation temporelle ; peut être imperceptible, sans garantie universelle.
3. **Moins d'information fraîche** : une ligne sur deux, moins de pas, moins d'ombres, résolution réduite ; c'est un compromis à démontrer ou un réglage qualité, pas une optimisation sans perte par définition.

La destination reste le WebGPU AAA : 60 images réelles/s sur M1 Max à terme, 25 régulières sur kerr-mini, avec des paliers bornés et soutenus. Augmenter les soumissions ou afficher plus souvent un historique ancien ne suffit pas.

## 2. Ce que fait réellement ce moteur

### 2.1 Le raster est un chemin hybride

Sur la Terre, la visibilité des maillages est rasterisée ; une bonne partie de l'ombrage reste calculée par des noyaux issus du traceur :

```text
Relief/imagerie préparés + cache du sol + décor
  → visibilité raster : distances, profondeur, identité, mouvement
  → air, ombres et lumière des nuages, nuages à demi-résolution
  → traceur pour le ciel et les zones restant à sa charge
  → matériau du sol → lumière → finition air/nuages
  → surface de la mer → liste des tuiles d'eau → eau → finition/reflets
  → reconstruction, appareils/composites, temporel/TAAU, optique, affichage
```

Le socle actuel du sol dense est **différé en calcul**, conformément à la décision ultérieure de Sam, même si les premiers paragraphes de la stratégie de novembre évoquent encore du forward. Repasser tout ce sol en forward ne constitue pas une optimisation acquise : l'essai J1 avait précisément conduit au choix actuel. Les grands triangles et les transparences gardent leur intérêt en forward.

Points d'entrée : [`dispatchTrace` et `encodeLite`](../src/renderer.ts), [`withLiteDeferred`, `withLiteSplit`, `withWaterReflDeferred`](../src/system/tracer-source.ts), [`shadeLite`, `shadeLiteLight`, `shadeLiteFinish`, `shadeWater`, `shadeWaterFinish`](../src/shaders/trace.wgsl).

Sur les autres mondes éligibles, [`BodyRaster`](../src/system/body-raster.ts) produit les hauteurs et la visibilité, puis `bodyLite` ombre les surfaces. Ce chemin couvre notamment des mondes sans air et Mars/Titan/Vénus sous les conditions de `bodyRasterEligible`. Il ne transforme pas les volumes de Jupiter en terrain raster.

### 2.2 Les traceurs n'ont pas tous le même travail

- **Terre et mondes proches tracés** : marche de relief, surfaces, décor selon la variante, atmosphère et volumes. La marche terrestre conserve normalement ce chemin ; `walkRasterOn` reste un levier de diagnostic, pas une bascule à recommander sans revalidation.
- **Kerr/Gargantua** : intégration des géodésiques, intersections avec disque et corps, transport dans les volumes, fréquence/énergie et éventuellement polarisation. `stepSizeAt` adapte déjà les pas ; le chemin qualité peut activer l'intégrateur adaptatif.
- **Trou de ver Dneg** : intégration dans un plan, raccords aux deux univers, objets rencontrés, éventuelle surface liquide réfléchissante/réfringente ; ce n'est pas un simple reflet de texture.
- **Géantes gazeuses** : `giantInside` marche dans les couches, évalue densité, lumière vers le Soleil, brume, vent et tempêtes. Le code courant prévoit jusqu'à 112 itérations de cette marche, avec sorties anticipées ; 112 n'est pas un nombre d'étapes mesuré par pixel.
- **Photo/hors ligne** : échantillonnage et convergence, avec débruitage dans certains chemins. Son objectif est la fidélité de chaque image exportée ; l'entrelacement de deux instants différents y est inadapté.

Le temps réel possède déjà `FLAG_INTERLEAVED` : un rayon par bloc, décalé dans le bloc suivant les images, puis reconstruction. Les blocs de côté 1, 2, 3, 4, 6, 8 ne signifient pas « une ligne sur N » : un bloc de côté N couvre N² pixels. Il faut relever ensemble résolution interne, bloc du traceur et cadence du matériau raster.

### 2.3 Ce qui est déjà réparti dans l'espace ou dans le temps

| Domaine | Code courant lu | Conséquence pour cette analyse |
|---|---|---|
| Sol terrestre | `earthRasterShading="auto"` fixe normalement le matériau à chaque pixel une fois le chemin prêt ; « demi » utilise le motif raster dans matériau, lumière et finition | Le demi-rythme existe déjà comme choix explicite |
| Eau terrestre | `WATER_HALF=true`, groupes 8×4, damier alterné, traitement du voisin pour les bords ; eau et finition lancées sur les tuiles d'eau | L'idée de ne payer qu'une moitié a déjà été exploitée et retenue |
| Sol des autres corps | `rasterRate` limité à 4 au plus dans `bodyRasterNow` | Une répartition temporelle existe ; le cran 1/16 terrestre n'y est pas appliqué aveuglément |
| Nuages terrestres | Demi-largeur × demi-hauteur ; historique propre | Déjà quatre fois moins de texels que l'image interne |
| Amortissement supplémentaire des nuages | Un texel sur quatre de cette petite image **si activé**, mais `cloudAmortize=false` par défaut | Le code existe ; il ne faut pas le présenter comme actif normalement |
| Ombre et volume de lumière des nuages | `csmEvery=4`, `clvEvery=4` ; rafraîchissement réparti, complet si leur repère change | Il existe déjà de l'entrelacement dans des données de lumière, distinct de l'image finale |
| Ciel, Soleil/Lune et sondes | LUT lointaine sous conditions ; disques stabilisés entrelacés dans certains cas ; sonde env amortie | Une nouvelle optimisation doit apporter quelque chose au-delà de ces chemins |
| Décor | Tri GPU, listes indirectes, LOD, cellules proches, représentations lointaines et imposteurs | « Ajouter du culling/LOD » sans préciser lequel répéterait de l'existant |
| Compilation | Spécialisation par fonctionnalités et corps proche, retrait des branches mortes, file/caches, anticipation | Le gros fichier WGSL n'est pas compilé tel quel dans chaque variante |

Sources : `writeParams`, `encodeLite`, `encodeCloudHistory`, champs `cloudAmortize/csmEvery/clvEvery` de [`renderer.ts`](../src/renderer.ts), `rasterPixel`, `main`, `clouds`, `shadeWater` de [`trace.wgsl`](../src/shaders/trace.wgsl), [`tracer-kernels.ts`](../src/system/tracer-kernels.ts).

## 3. Une ligne sur deux : bénéfice et limites

### 3.1 Il faut préciser comment remplir la moitié manquante

| Méthode | Résultat et défaut possible |
|---|---|
| Garder la ligne de l'image précédente à la même adresse | Deux poses et deux instants mélangés : effet de peigne, contours doublés |
| Interpoler les lignes de l'image courante | Moins de définition verticale ; lignes fines perdues ou instables |
| Reprojeter puis reconstruire | Meilleure option, mais exige profondeur/mouvement/confiance et traitement des découvertes |
| Damier 2D alterné avec reconstruction | Répartition moins directionnelle qu'une ligne sur deux ; ne supprime pas le manque d'information |
| Réduire uniformément l'image puis TAAU | Échantillonnage plus régulier ; peut coûter moins, mais risque de perdre le détail fin |

À 60 images présentées/s, une ligne calculée une image sur deux ne reçoit un calcul neuf que 30 fois/s. À 25, c'est 12,5 fois/s. La reprojection peut en corriger la position entre-temps ; elle ne recalcule ni une nouvelle lumière, ni une surface découverte, ni le contenu animé. Après une coupure caméra ou un saut d'horloge, il faut du neuf.

L'entrelacement n'améliore pas intrinsèquement la qualité. Si son économie permet une cadence réellement supérieure, le mouvement global peut devenir plus confortable ; il faut alors comparer ce bénéfice aux défauts de reconstruction à budget total égal.

### 3.2 Le plafond du gain n'est pas 50 % de l'image entière

Avec un coût total T, un poste ciblé C et un surcoût net de reconstruction R :

**T nouveau ≈ T − C/2 + R**, seulement si le coût du poste suit effectivement le nombre d'échantillons.

Le plafond idéal de l'économie est C/2 ; la visibilité, le streaming, les autres effets, la composition et l'affichage continuent. Si la frame est limitée par le CPU ou par une attente, la baisse GPU ne se convertit pas nécessairement en cadence.

**Exemple fictif, pas une mesure du jeu :** T=40 ms, C=20 ms, R=2 ms donne 32 ms, soit 31,25 images/s au lieu de 25 ; pas 50. Pour un poste de 4 ms avec ce même surcoût, le gain net est nul.

Même cette formule peut être trop optimiste. L'essai J5 sur l'eau a montré que faire sortir la moitié des fils d'un groupe de 64 ne rendait presque rien. Le gain est arrivé avec un lancement compact, groupes de 32 fils et un pixel utile par fil. Un `if (y % 2...) return` dans un plein écran n'est donc pas une preuve de demi-coût.

### 3.3 Raster : conserver la visibilité fraîche

Je conserverais la profondeur, les identités, les mouvements et la couverture opaques à chaque image interne. Ils permettent d'éviter que l'eau, un nuage ou un appareil lisent une surface déjà quittée. Entrelacer la **visibilité** compromet plusieurs consommateurs en même temps et ne rend ni le travail sommets ni les chargements proportionnellement moins chers.

Si une sous-fréquence est utilisée, elle doit viser un **ombrage sélectionné**, avec reconstruction. Éviter les bandes horizontales sur un simulateur où horizons, pistes, haubans et lignes de relief sont essentiels. Garder neufs les contours, les découvertes, les petites lumières, les transparences réactives et les instruments.

Le projet connaît déjà cette difficulté : le demi-rythme du matériau a gagné du temps mais peigné les houppiers ; son maintien comme choix du joueur est cohérent avec les preuves disponibles.

### 3.4 Traceur : un meilleur candidat au calcul parcimonieux, sans règle universelle

Un rayon coûteux peut justifier une reconstruction plus sophistiquée. Le moteur le fait déjà par blocs. Le prochain pas utile serait une **sélection des pixels qui ont besoin d'un calcul neuf**, plutôt qu'un second masque de lignes ajouté au masque existant.

Pour le ciel lointain, une rotation pure de caméra à position et état physique fixes se reprojette bien. Pour un déplacement près de Gargantua, une orbite, un passage de gorge ou un changement de métrique, le chemin du photon change : la reprojection rectiligne par profondeur n'est pas suffisante. [`reprojDir`](../src/shaders/post.wgsl) traite rotation, déplacement rectiligne et mouvement rigide du corps proche ; ce n'est pas un transport temporel général de géodésiques courbes.

## 4. Verdict par scène

| Scène / effet | Une ligne sur deux ? | Piste préférable à qualité conservée ou contrôlée |
|---|---|---|
| Terre en vol bas, sol raster | Déconseillé par défaut : pistes, routes et arbres sensibles au mouvement | Travail invisible, accès aux matériaux, noyaux spécialisés, profondeur fraîche |
| Terre à pied, chemin tracé | Ne pas ajouter un second entrelacement sans comprendre le bloc actuel | Réduire les restes tracés ; revisiter le raster à pied après les avancées J9, contact et image vérifiés |
| Lune, Mars, mondes rocheux raster | Peu d'intérêt comme mécanisme supplémentaire ; cadence raster déjà disponible | Préparation des hauteurs/normales, ombres, distinction des matériaux et de l'air selon le monde |
| Terre ou planète vue de loin | Mauvais aux limbes, éclipses et anneaux fins | Réutiliser les disques/LUT existants, bornes de domaine et filtrage angulaire correct |
| Nuages terrestres | Pas à activer globalement : rémanence déjà constatée | Saut des espaces vides avec bornes fiables ; caches de densité/lumière cohérents ; fraîcheur aux bords |
| Jupiter/Saturne au milieu des nuages | Possible seulement avec un historique propre au volume, à démontrer | Champ préparé et accélération du vide, éclairage partagé, advection et raccords de niveaux |
| Gargantua, disque mince et anneau critique | Déconseillé autour des structures fines ; coût et qualité très non uniformes | Géodésiques réutilisées dans leur domaine, traitement conservateur des cellules critiques |
| Disque épais, fumée, jets | Déconseillé comme réduction uniforme : émission vive et matière animée | Bornes de volumes, réutilisation d'extinction, intégration et échantillons adaptés à l'empreinte |
| Trou de ver, loin de la gorge | Certaines zones lisses peuvent être amorties ; déjà des raccourcis | Cartes de transport bornées, rejet des rayons hors région, parcours des corps accéléré |
| Trou de ver, gorge et liquide | Très risqué : plusieurs images, réflexions/réfractions et raccords | Calcul neuf aux changements de branche ; caches distincts par côté et état |
| Ombres | Entrelacer la couleur finale ne règle pas leur coût ; cartes déjà partiellement amorties | Rafraîchissement sur invalidation, cascades et horizons valides ; ombres de contact fraîches |
| Mer, rivière et reflets | Eau déjà en damier à moitié ; éviter de la diviser encore arbitrairement | Hiérarchie de profondeur pour SSR, index du monde partagé, réutilisation du transport réfléchissant |
| Appareils, HUD, instruments | Mauvais : lisibilité et réactivité prioritaires | LOD et regroupement des objets secondaires, attributs préparés, MSAA conservé tant que sa relève n'est pas validée |
| Photo / Studio hors ligne | Non entre deux instants exportés | Répartition des échantillons **du même instant**, convergence et préparation hors frame |

## 5. Les pistes que je retiendrais

### 5.1 Étendre la classification par travail utile

**Constat code.** `encodeWaterTiles` compacte déjà les tuiles d'eau et pilote les trois noyaux concernés en indirect. Les passes de matériau, de lumière et de finition du sol utilisent encore des dispatchs rectangulaires (`encodeLite`). Le tri d'objets du décor est surtout géométrique : champ de vue, taille projetée, représentations proches/lointaines. Ce n'est pas une hiérarchie générale d'occlusion écran dans les fonctions lues.

**Proposition.** Réutiliser le principe, à deux niveaux :

- **Objets** : tester des enveloppes conservatrices contre une profondeur hiérarchique opaque pour éviter des lots réellement cachés. Une pyramide de l'image précédente demande des marges et un repli pour découvertes ; une profondeur du terrain de l'image courante évite une partie de ce risque. Ni une couronne proxy ni un nuage translucide ne doivent devenir un occulteur opaque abusif. Les objets hors caméra qui portent une ombre restent dans les listes du Soleil.
- **Ombrage** : classer les tuiles et, si nécessaire, les pixels par famille de travail : sol, feuilles, façades, surfaces réactives. Un noyau plus petit traite sa responsabilité, sans faire disparaître les matériaux mixtes aux limites. Commencer par une famille coûteuse et bien identifiable.

**Pourquoi l'image peut être conservée.** On calcule les mêmes pixels visibles et les mêmes modèles ; on évite d'exécuter un gros noyau sans contribution. La preuve dépend de la conservativité du rejet et de l'identité des sorties.

**Risque.** Classification, atomiques, listes, mémoire supplémentaire et plus de dispatchs peuvent coûter davantage que les branches retirées. Les petites familles et les tuiles toutes mixtes peuvent ne rien rendre. Ne pas lancer un chantier de « tout découper » sans plafond mesuré.

### 5.2 Préparer les attributs et réduire les lectures répétées

**Constat code.** Le renderer possède déjà caches de terrain, pages d'imagerie filtrables, mips, cellules de maillage, index de reflets et chaînes de préparation en workers. `BodyRaster` ne recalcule pas tous ses niveaux immobiles à chaque frame ; ses niveaux sont invalidés par clé, avec traitement spécifique des vagues.

**Proposition.** Dans les matériaux encore coûteux, relever ce qui est retrouvé plusieurs fois : sélection de page, coordonnées de face, identifiant de matériau, échelle locale, normales de relief, données de façade, indices de cellules. Préparer les invariants à la publication de la ressource et les partager entre image, ombres et reflets.

Il faut distinguer invariant réel et donnée qui dépend de la vue : LOD/filtrage anisotrope, empreinte, lumière, vent et réfraction ne se figent pas dans un bake universel. Chaque cache porte sa révision de données, sa résolution et son repère. Le sol de contact reste au monde, en WGS84 avec séparation h ellipsoïdal / MSL / géoïde ; une optimisation de caméra ne choisit pas sa hauteur.

**Intérêt.** C'est une voie de réduction de calcul qui ne demande pas de perdre un échantillon de l'image. Le coût net comprend l'augmentation des données, leur transfert et leur invalidation. Aucun gain chiffré nouveau ici.

### 5.3 Réduire le volume des intermédiaires, avec un contrat de précision

**Constat code.** Le matériau différé utilise quatre textures `rgba32float` ; cela représente **64 octets par pixel interne pour ce seul enregistrement**, avant `liteOut`, profondeur, mouvement, historiques, etc. C'est un calcul de format, pas une mesure de bande passante. Les trois premières textures sont aussi réutilisées pour l'enregistrement des reflets d'eau : on ne peut pas les compacter en oubliant ce lecteur.

**Proposition.** Séparer ce qui a besoin de précision de position/distance de ce qui représente couleur, normale, rugosité ou poids. Évaluer des encodages bornés et des formats plus compacts, puis la demi-précision dans les calculs qui le tolèrent. Ne jamais convertir en bloc les profondeurs, identités/générations, coordonnées planétaires, états géodésiques ou sentinelles numériques.

Une texture HDR en 16 bits ne prouve pas que le shader calcule en 16 bits. La recherche de `enable f16`/types `f16` n'a pas trouvé de chemin de calcul dédié dans les shaders lus. Leur usage demande la fonctionnalité `shader-f16` du device et une variante de repli ; les conversions et le graphe complet doivent être examinés. Le [standard WGSL](https://www.w3.org/TR/WGSL/#extension-f16) définit cette activation. [Apple](https://developer.apple.com/videos/play/tech-talks/111373/) décrit l'intérêt possible sur registres, mémoire et occupation ; cela ne garantit pas un gain donné sur nos machines.

**Priorité.** Bon candidat transversal après attribution du coût mémoire. C'est une approximation numérique à valider sur nuit, HDR, Soleil, matériaux humides et longues distances, pas une promesse d'image identique bit à bit.

### 5.4 Air et nuages : accélérer la marche avant de raréfier l'image

**Déjà fait.** Nuages à demi-résolution, historique, carte d'ombre, volume de lumière, transmittance du ciel et table aérienne. `cloudAmortize` est un essai conservé mais éteint ; remettre ce levier en route ne constitue pas une nouveauté sans perte.

**Terre.** Un champ grossier de densité/occupation pourrait éviter des évaluations fines dans le vide, avec une borne conservatrice de densité et des intervalles de couche corrects. Les détails et changements météo doivent invalider ce champ ; une moyenne de densité n'est pas une borne supérieure, ni une distance sûre pour sauter. En matière, conserver les pas nécessaires aux contours et à la lumière proche.

**Géantes.** Candidat plus structurant : préparer champ de densité et accélération du vide, éventuellement lumière, dans des volumes autour de l'œil. Réutiliser les modèles actuels de couches, vents, vortex, couleurs et éclairs. Les niveaux doivent partager la même grande forme ; les fins détails ne doivent pas changer l'altitude des nuages au passage d'un niveau à l'autre. Réprojeté, le volume doit suivre son advection, pas seulement la caméra. Entrée par le dessus, traversée, espace entre couches et sortie demandent chacun une preuve.

La piste est cohérente avec les champs préparés de [Nubis³](https://www.guerrilla-games.com/read/nubis-cubed), qui décrit notamment accélération de marche et échantillonnage de lumière ; cette publication n'établit aucun gain dans notre moteur. La dernière note d'Alex, lue sur `origin/master` après `fetch` (commit `bdef39c`), signale aussi des trous et enclumes incohérents entre champs de résolutions différentes. Son code Unity/PCVR est une source de leçons, pas un composant directement importable.

**Éviter un faux raccourci.** Extraire la lumière des nuages dans une passe n'est pas automatiquement rentable. J5-1 avait borné à ~2,7 ms le seul effet de présence du code sous orage ; stocker les échantillons à transmettre était estimé autour de 130 Mo. Il faut gagner plus que les écritures/lectures et conserver les ombres proches. Ce chiffre est une archive de diagnostic du 15 novembre, pas un budget actuel.

### 5.5 Ombres : garantir les caches et accélérer les parcours

**Déjà fait.** Cartes de Soleil, ombres des arbres/bâtiments, horizons de relief, marches de complément et cartes des nuages partiellement rafraîchies. `earthTerrainShadow` vérifie même certaines ombres du raster sur le relief exact : enlever cette vérification sans autre garantie pourrait regonfler les ombres des buttes.

**Proposition.** Travailler sur les invalidations et mises à jour de régions : Soleil incident, ancrage, génération des hauteurs, publication des maillages, mouvement des porteurs d'ombre, météo et saut d'horloge. Réutiliser une région seulement tant qu'elle reste valide. Accélérer les parcours avec les données déjà disponibles ; garder les ombres de contact et mobiles fraîches là où leur mouvement est visible.

**Limite.** Une carte plus petite, une marche plus courte ou une ombre moins souvent mise à jour sans borne d'erreur change l'image. Ne pas confondre une région cachée à la caméra avec une région sans influence lumineuse.

### 5.6 Reflets : améliorer la recherche de rencontre et partager les index

**Déjà fait.** L'eau est étagée ; les reflets ont leur enregistrement, et la lecture de pixels d'eau écrits par d'autres groupes est évitée. La mer utilise `seaSSR`, actuellement une marche de 20 étapes suivie de 4 raffinements en cas de rencontre. L'eau calme peut aussi marcher sur le relief et interroger le monde proche. L'index de cellules proches de `nearMirror` possède déjà des rejets par sphère et hauteur et évite des tests répétés de murs.

**Proposition.** Tester une profondeur hiérarchique adaptée à la recherche SSR : traverser rapidement les régions sans surface rencontrable et affiner aux candidats. Réutiliser, si les domaines et formats conviennent, la hiérarchie d'occlusion ; ne pas garantir qu'un seul niveau ou sens min/max suffit aux deux usages. Garder un traitement explicite des bords, de l'épaisseur des objets et des surfaces absentes de l'écran.

Pour les reflets du monde hors écran, étendre les index de géométrie réellement utiles et les partager avec les requêtes secondaires. Le SSR seul ne remplace pas un bâtiment qui n'existe pas dans l'image principale.

Le cache temporel d'un reflet doit distinguer mouvement de l'eau, normale, rugosité, point rencontré et mouvement de ce point. Le vecteur de mouvement du sol sous l'eau n'est pas celui du reflet. Une sonde de ciel ne remplace pas sans perte un miroir local net ; elle convient aux contributions plus larges déjà filtrées.

### 5.7 Kerr et Dneg : optimiser le transport, pas effacer l'anneau

**Déjà fait.** Spécialisation des variantes, pas adaptés, fusion de segments presque rectilignes pour les rencontres de corps, tests d'échappement, raccourci faible champ côté Dneg, LUT de fond lointain avec critères de propreté et de régularité. Attention : cette LUT est désactivée par `LUT_BLOCKERS` pour plusieurs fonctionnalités, notamment corps/trou de ver/volumes concernés ; elle ne couvre pas aujourd'hui toutes les scènes proposées ici.

**Proposition raisonnable.** Classer ou regrouper les rayons selon leur travail utile, puis tester une carte de transport réutilisable dans les zones régulières. Conserver intégration complète aux limites de branche, aux rencontres de disque/corps, aux bords de gorge et à l'anneau critique. Le regroupement peut réduire la divergence, mais les files et rechargements d'état peuvent annuler le gain : pas de refonte « wavefront » générale sans mesure.

Une interpolation de quatre coins lisses ne constitue pas à elle seule une preuve d'absence d'une structure fine à l'intérieur. Il faut des critères conservateurs ou un raffinement de contrôle, et comparer directions, destinations, temps de parcours, décalages de fréquence et radiance. La métrique, le spin, la pose, l'énergie du photon, le côté de gorge et l'état de la matière participent à la validité selon ce qui est stocké.

**Recherche plus lourde.** Des tables de transport sont une vraie piste : [Bruneton](https://ebruneton.github.io/black_hole_shader/) démontre cette approche pour un trou noir **non rotatif**. Ce n'est pas une solution interchangeable avec notre Kerr rotatif, Dneg, disque volumique, jets et corps à distance finie. Le nombre de paramètres et les changements de branche rendent la généralisation beaucoup plus coûteuse à concevoir et valider. Je la classerais comme étude ultérieure, pas comme premier gain rapide.

Les réductions uniformes de pas, de précision ou de rebonds peuvent déplacer un anneau, rater une image secondaire ou modifier le transport. Elles sont incompatibles avec une promesse de fidélité non vérifiée. Le calcul du transport reste en précision adaptée ; réserver `f16` éventuel à des quantités radiométriques bornées.

### 5.8 Reconstruction, appareils et chargement

Le moteur possède déjà profondeur, identité/génération, mouvement des mobiles et une partie des mouvements de végétation. Il faut consolider cette base avant d'augmenter la parcimonie : découvertes, feuillages, feux, panaches, eau, nuages et changements d'exposition. Une confiance par domaine doit pouvoir forcer un calcul neuf, sans étaler l'ancien sur les pixels découverts.

La [documentation temporelle AMD FSR 2](https://github.com/GPUOpen-LibrariesAndSDKs/FidelityFX-SDK/blob/main/Kits/FidelityFX/docs/techniques/super-resolution-temporal.md) explique pourquoi mouvement, profondeur et masques de réactivité sont complémentaires, notamment pour transparences et reflets. C'est une référence de contrat, pas une proposition d'installer FSR dans ce projet WebGPU. Une meilleure reconstruction peut préserver davantage de détail au même coût ; elle ne crée pas une garantie de qualité à n'importe quel taux de sous-échantillonnage.

Sur les appareils, conserver l'antialiasing requis et chercher d'abord attributs invariants, objets secondaires, regroupements et LOD existants. L'essai MSAA 4×→1× de J5 gagnait du temps mais laissait des bords en escalier : ce n'est pas une économie sans perte. La visibilité des instruments et leur âge restent prioritaires.

Enfin, anticiper compilations, décodages et publications améliore les attentes et les saccades sans baisser l'image. La file, les workers et le préchauffage existent déjà ; cibler leurs manques observés. Cela ne réduit pas nécessairement le coût GPU d'une scène stabilisée. Les réglages du Studio ne doivent pas être appliqués au jeu : attendre chaque image et lever un budget de publication pendant un film répond à un autre contrat.

## 6. Les archives qui orientent réellement la décision

Ces valeurs n'appartiennent pas à une même campagne et **ne s'additionnent pas**. Leur validité se limite aux scènes et états consignés. Quand le passage source ne donne pas le SHA précis de la mesure, il est indiqué comme non précisé ; le commit de la décision ne le remplace pas.

| Essai archivé | Conditions et source | Résultat et qualité | Lecture pour aujourd'hui |
|---|---|---|---|
| Eau + finition à moitié | kerr-mini, J0, 15 nov. 07:41 UTC ; [J5-5b](PLAN-J5-GENERALISATION.md), SHA de run non précisé dans ce passage | ~48,1 ms contre ~55,6 ; ~7,4 ms gagnées ; captures côte/îles jugées identiques ; glint intense/houle proche pas couverts par ce constat | Voie déjà retenue, pas un nouveau gain disponible |
| Sol en « demi » | kerr-mini, J0 et Maures, 15 nov. 10:32 UTC ; [J5-6](PLAN-J5-GENERALISATION.md), décision/implémentation conservée `db50c54e` ; SHA exact de chaque run non précisé | J0 −1,9 à −3,2 ms ; Maures −5,7 à −6,3 ; houppiers peignés en mouvement | Gain réel dans l'archive, compromis réel ; réglage laissé au joueur |
| Nuages amortis en mouvement | kerr-mini ; archive résumée à `renderer.cloudAmortize`, date/SHA du run non explicités dans ce commentaire | 52→47,9 ms ; référence de qualité dégradée de 0,97 dB et pixels fantômes +44 % | Réglage éteint ; preuve suffisante contre la présentation « gratuit » ; pas une mesure actuelle |
| Reflets proches accélérés | kerr-mini, 25 nov. 19:02 UTC, `b94d93be`, run `20261125-200215-seine-mirror-cheap`, [pipeline §miroir](GRAPHICS-PIPELINE.md) | Grenelle : surcoût de la fonction +2,1 ms, essai précédent +5,2 ; recherche accélérée, reflet conservé dans les contrôles | Exemple utile de gain par meilleure recherche, déjà intégré |
| Ombres des nuages déplacées hors du noyau : plafond | kerr-mini, orage, 15 nov. 05:17 UTC ; [J5-1](PLAN-J5-GENERALISATION.md), SHA de run non précisé | Travail coupé à l'exécution ≈−6 ms ; compilé hors ≈−8,7 ; ≈2,7 ms de différence de présence du code | Plafond de diagnostic historique, **pas** gain obtenu par un nouveau découpage |

Les vieilles répartitions M0b du 2 novembre sont en partie périmées, notamment pour l'eau. Elles ne justifient pas de promettre aujourd'hui la moitié de 12–17 ms en supprimant des lignes. Le [pipeline §8](GRAPHICS-PIPELINE.md) avertit aussi que les horodatages de passes de rendu Apple se chevauchent : leur somme ne donne pas le coût de la frame.

## 7. Ordre conseillé pour un futur travail

| Ordre | Lot proposé | Plafond à écrire avant de commencer | Critère de qualité |
|---|---|---|---|
| 0 | Relever la répartition actuelle sur des scènes représentatives, aux réglages fixes | Attribution par poste sur le commit testé ; aucun gain présupposé | Scène complète et données prêtes, mêmes états, même résolution/bloc/cadence |
| 1 | Un seul cas de rejet conservateur ou de matériau classé | Coût mesuré du travail réellement évitable, moins coût du classement | Zéro contenu visible perdu, mêmes ombres, pas de trou à la découverte |
| 2 | Attributs préparés et accès redondants du poste dominant | Temps attribué aux lectures/calculs visés | Matériau, filtrage, datums et publication inchangés |
| 3 | Compaction d'un intermédiaire / précision bornée | Coût mémoire et shader mesuré, pas un ratio d'octets converti en fps | Nuit/HDR, profondeur et identités exactes là où nécessaire |
| 4 | Hiérarchie de recherche pour reflets ou occupation des volumes | Coût actuel du parcours sur la scène visée | Reflets hors écran conservés ; nuages fins et bords non sautés |
| 5 | Optimisation spécifique Kerr/Dneg ; transport tabulé si justifié | Coût géodésiques/rencontres de cette scène | Anneau, branches, fréquence et temps de parcours conformes à une référence convergée |
| Option qualité | Cadence adaptative locale de l'ombrage | Économie nette, y compris reconstruction et pixels refaits | Découvertes/contours neufs, séquences sans peigne, traînées ni scintillement |

Cet ordre se choisit après le lot 0 : une scène de nuages géants n'a pas les priorités d'une ville sèche. Un poste plafonné sous 1 ms peut mériter un lot pour l'expérience ou la qualité, mais il faut le dire. Aucun calendrier, gain total ou nouveau jalon n'est approuvé par cette analyse.

## 8. Comment établir « sans baisse visuelle »

Protocole proposé, **non exécuté** :

1. Fixer commit et modifications locales, matériel, navigateur/backend, sortie/interne, bloc du traceur, cadence raster/eau/nuages, météo/date, caméra, ressources résidentes et état thermique. Conserver la cadence bornée dans l'essai soutenu.
2. Rejouer la même trajectoire et les mêmes états, pas deux vols vivants légèrement différents. A/B alternés et A/A pour le bruit. Une nouvelle sonde doit voir un défaut injecté et rester nulle sur le témoin négatif avant de guider une décision.
3. Relever coût total des images complétées, p50/p95/p99, régularité, CPU, mémoire, uploads et attentes ; attribuer le GPU avec des mesures adaptées. Distinguer travail soumis, terminé et présenté. Ne pas sommer les horodatages de rendu Apple.
4. Comparer à cadence et qualité fixes, puis à budget égal : l'optimisation est-elle moins chère pour la même image, ou donne-t-elle une meilleure image dans le même temps ?
5. Regarder les séquences et les premiers instants après découverte : panoramique, translation, virage, coupure, accélération temporelle, météo et publication. Une image immobile convergée ne valide pas le vol.
6. Contrôler par régions : haubans/feuillages/pistes et nuit terrestre ; terminateur et anneaux des planètes ; Soleil derrière nuages et entrée en cumulonimbus ; couches des géantes ; anneau de Gargantua et disque animé ; gorge Dneg et liquide ; reflets au bord de l'écran et objet hors écran. Inclure appareils et HUD.
7. Choisir la référence par phénomène. Pour le transport : intégration convergée, puis directions/fréquence/temps autant que couleur. Pour l'image finale : même modèle matériel, HDR avant tone mapping et sortie montrée. Le mode photo ne fait pas automatiquement autorité sur le raster : ses chemins et approximations diffèrent.
8. Montrer captures synchronisées, recadrages fins, différences et courbes dans T3 ; juger aussi à l'œil. Un PSNR global ou une netteté moyenne peuvent masquer précisément le contour qui gêne le pilote.

Les futurs tests suivent [E2E](E2E.md) et [E2E-VOLS](E2E-VOLS.md), avec un Chrome de test par machine et les règles de charge IGN. Rien de cette campagne n'est lancé pour rédiger le rapport.

## 9. Décision proposée

**Ne pas ouvrir un chantier « entrelacer toute l'image ».** Conserver les réglages existants et la visibilité fraîche. Chercher d'abord, par scène, ce qui ne contribue pas à l'image, ce qui est recalculé inutilement et ce qui traverse trop de mémoire. Envisager ensuite un ombrage parcimonieux local, explicitement validé en mouvement.

Le meilleur bénéfice possible de cette analyse est de guider ces lots vers les responsabilités déjà construites : surface commune, données préparées, lumière partagée, transport spécialisé et historiques valides. Elle n'annonce aucun gain de cadence acquis.

### Pistes de lecture vérifiées

- [`renderer.ts`](../src/renderer.ts) : `writeParams`, `dispatchTrace`, `encodeLite`, `encodeWaterTiles`, `encodeCloudHistory`, `rasterRateFor`, `cloudAmortize`.
- [`trace.wgsl`](../src/shaders/trace.wgsl) : `main`, `rasterPixel`, `shadeWater`, `clouds`, `stepSizeAt`, `traceLook`, `dnegTrace`, `giantInside`, `earthTerrainShadow`, `seaSSR`, `waterMirror`, `nearMirror`, `farLut`.
- [`post.wgsl`](../src/shaders/post.wgsl) : `reprojDir`, `temporal`, `taau`, `cloudTemporal`.
- [`tracer-source.ts`](../src/system/tracer-source.ts), [`tracer-kernels.ts`](../src/system/tracer-kernels.ts), [`body-raster.ts`](../src/system/body-raster.ts), [`scenery-raster.ts`](../src/system/scenery-raster.ts).
- [WebGPU : dispatch indirect](https://www.w3.org/TR/webgpu/#dom-gpucomputepassencoder-dispatchworkgroupsindirect), contrat déjà utilisé par l'eau ; [WGSL : f16](https://www.w3.org/TR/WGSL/#extension-f16).
- [Apple : performance des shaders Metal](https://developer.apple.com/videos/play/tech-talks/111373/) ; principes à évaluer via WebGPU, sans transposer automatiquement les fonctions propres à Metal.
- [AMD : contrats d'une reconstruction temporelle](https://github.com/GPUOpen-LibrariesAndSDKs/FidelityFX-SDK/blob/main/Kits/FidelityFX/docs/techniques/super-resolution-temporal.md).
- [Guerrilla : Nubis³](https://www.guerrilla-games.com/read/nubis-cubed) ; [Bruneton : transport tabulé pour trou noir non rotatif](https://ebruneton.github.io/black_hole_shader/).

**Vérifications de cette session :** lecture croisée code/docs/archives et documentation primaire externe. Pas de nouveau test de qualité, de performance, de shaders ou de comportement en jeu ; pas de modification des contrats de rendu. Le contrôle statique d'inventaire et sa régénération sont consignés dans le journal de session.

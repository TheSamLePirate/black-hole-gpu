# Lean 4 pour vérifier les parcours de black-hole-gpu

5 décembre 2026 · Analyse statique du dépôt à `4d0687003`, avec consultation de la copie de travail. Aucun modèle Lean compilé, aucun test ni benchmark lancé.

## Décision proposée

**Lean a une utilité ciblée pour certains contrats du moteur. Pour réduire le risque de régression des parcours joueur, je commencerais par explorer davantage de séquences sur le code TypeScript avec Bun et je garderais les e2e J6 comme validation du parcours complet.** Une preuve Lean devient intéressante quand un invariant doit tenir pour toute séquence admissible, ou pour toutes les valeurs d’un domaine mathématique bien défini, et que d’autres parties du moteur s’appuient sur cet invariant.

## Ce que les tests font déjà

| Niveau | Exemples dans le dépôt | Couverture obtenue |
|---|---|---|
| Contrôles statiques | `bun run check` lance Biome, TypeScript et `check-wgsl` | Règles de code, types et validation statique des shaders selon ces outils |
| Tests Bun | `session.test.ts`, tests de sauvegarde, de contact au sol, d’ellipsoïde et d’arrivées de tuiles | Comportement des fonctions réelles sur les cas exercés |
| E2E J6 | Décollage et ville, météo dégradée, débarquement, sauvegarde/reprise, caméra et photo, perte GPU solo et salle, TARS, montée en orbite | Parcours exécutés dans le navigateur, avec des assertions sur l’état de vol, les commandes, les données et le rendu selon le scénario |

Le [bilan J6](PLAN-J6-PARCOURS.md) décrit des défauts découverts lors de ces parcours. Dans [`parcours-gpu`](../tests/e2e/parcours-gpu.e2e.test.ts), le test provoque une perte de périphérique, échantillonne le temps simulé toutes les 25 ms et examine la nouvelle génération, le relief, les instruments, l’autopilote et la luminance après reprise. [Le scénario en salle](../tests/e2e/parcours-gpu-salle.e2e.test.ts) vérifie la resynchronisation réseau. [`parcours-tars`](../tests/e2e/parcours-tars.e2e.test.ts) simule déjà une réponse tardive lors d’un changement d’appareil. La question est donc celle des ordres d’événements et des valeurs encore inexplorés autour de ces parcours. [Catalogue e2e](E2E-CATALOGUE.md), [configuration des contrôles](../package.json), [test de session](../tests/session.test.ts).

## Ce que Lean ajouterait

Lean vérifie une proposition énoncée précisément. Pour un protocole, on peut définir les états initiaux et les transitions, puis prouver par induction qu’un invariant est vrai au départ et préservé à chaque transition. La conclusion porte alors sur toutes les suites finies permises par le modèle, quelle que soit leur longueur. Pour le jeu livré, la question supplémentaire est de savoir si les événements et les transitions du TypeScript correspondent au modèle. Une preuve sur une réécriture indépendante du protocole laisse ce lien à établir. Des tests différentiels ou des traces apportent de la confiance sur les comportements comparés. Une garantie générale sur le code demanderait une preuve de correspondance ou une implémentation issue du modèle avec une chaîne d’intégration dont les hypothèses sont explicites. [Référence Lean](https://lean-lang.org/doc/reference/latest), [induction et récursion](https://lean-lang.org/theorem_proving_in_lean4/Induction-and-Recursion/).

### Candidat côté joueur · reprise GPU

La boucle interroge `session.runs` et le traitement de la perte pose `session.gpuHeld`. La reprise observe `firstFrameDoneAt` et `lost` sur le renderer courant. `firstFrameDoneAt` est renseigné dans le chemin de complétion de travaux GPU. C’est un signal interne. L’affichage effectivement visible et sa qualité restent des questions de navigateur et de rendu. Prouver la priorité des cinq indicateurs de `Session.holder()` serait peu rentable à elle seule. Avec des dépendances stables, ses cinq booléens ne donnent que 32 configurations à couvrir dans Bun. Le cas intéressant est la succession des événements asynchrones qui modifient ces indicateurs. [Gestion de la reprise et boucle](../src/main.ts), [état de session](../src/game/session.ts), [renderer](../src/renderer.ts).

**Invariant proposé à vérifier**. Après que le jeu a traité une perte GPU, le pas normal du vol reste bloqué tant que la génération de reprise active et encore valide n’a pas signalé sa première complétion admissible. Une complétion ancienne ou dupliquée ne peut pas lever ce blocage. Une pause utilisateur reste une raison indépendante de bloquer le vol. Le modèle doit distinguer le pas normal, l’avance manuelle d’automatisation et le temps de salle. Ce sont des conditions proposées pour un pilote, sans diagnostic de défaut actuel.

Séquence discriminante à rejouer. Perte de la génération 7, démarrage de la 8, nouvelle perte, attente de la 9, puis livraison tardive d’un signal de la 8. Le signal de la 8 laisse le vol bloqué. Celui de la 9 peut lever le blocage GPU, tandis qu’une pause encore active continue de bloquer le pas normal. Il faut aussi exercer une reprise réussie en l’absence de pause et un échec qui conduit au rechargement proposé. Cette dernière branche distingue la **sûreté** (« aucune reprise prématurée ») de la **vivacité** (« une issue est finalement atteinte »). La vivacité exige des hypothèses sur les événements qui finissent par arriver ou une transition d’expiration réellement branchée. Une borne de délai ou une première image visible se valide en situation.

### Autres contrats candidats

| Contrat | Apport possible | Validation qui reste nécessaire |
|---|---|---|
| Publication du relief par génération | Prouver qu’une transition de publication n’expose qu’un ensemble cohérent de niveaux et conserve la couverture déclarée jusqu’à son remplacement. Le contrat C0 offre une formulation de départ à rapprocher du code en vigueur. | Tester l’arrivée désordonnée des données sur les vrais lecteurs, observer le contact et les coutures dans WebGPU. |
| Surface triangulée de C0 | Prouver que les deux interpolants coïncident sur la diagonale pour toute hauteur des sommets. Sur `fx + fy = 1`, chacun se réduit à `fx·h10 + fy·h01`. Le premier résultat seul vaut peu de maintenance. Une preuve plus générale peut devenir utile si plusieurs profils, rapports de niveaux et transitions réutilisent le même contrat. | Vérifier les coordonnées réellement lues, les arrondis CPU/WGSL et l’erreur visuelle en mouvement. |
| TARS et changement d’appareil | Prouver qu’une action associée à un contexte invalidé ne produit pas d’effet métier. Inclure un retour A → B → A si le contrat exige de distinguer deux prises de contrôle du même appareil. | Tester la correspondance avec le dispatch réel, le refus visible et l’interprétation du langage naturel. |
| Sauvegardes et datums | Exprimer des règles de préservation de l’état déclaré, de migration ou de passage entre hauteur ellipsoïdale WGS84 et altitude mer. | Tester les formats historiques, l’échec du stockage, les données du géoïde et la précision numérique des conversions réellement exécutées. |

Sources projet. [C0, surface et générations](progress/refraction-horizons/C0.md), [stratégie §§19.3, 19.8–19.9, 19.13 et 20](ANALYSE-STRATEGIE-RENDU-2026-11-03.md), [géodésie](../src/system/ellipsoid.ts), [parcours de reprise](../tests/e2e/parcours-reprise.e2e.test.ts).

## Ordre d’essai recommandé

1. **Bun sur le code réel.** Pour la reprise GPU, identifier le point où le jeu autorise effectivement le pas normal. Tester autour de ce point en contrôlant les résolutions et rejets asynchrones. Commencer par une énumération finie de séquences courtes, rejouables, entre perte, complétion, échec et pause. Un générateur de commandes et un ordonnanceur de promesses deviennent utiles si le nombre de combinaisons le justifie. [Tests à base de modèle avec fast-check](https://fast-check.dev/docs/advanced/model-based-testing/).
2. **Exploration du protocole si les entrelacements dominent.** Un petit modèle TLA+/TLC peut explorer les états atteignables d’une configuration finie et produire un contre-exemple à rejouer dans Bun. Il est adapté quand la question principale est « dans quel ordre ces événements peuvent-ils bloquer ou débloquer le jeu ? ». L’exhaustivité porte sur la configuration modélisée. [Outils TLA+](https://lamport.azurewebsites.net/tla/tools.html?unhideBut=hide-tlc&unhideDiv=tlc).
3. **Pilote Lean si la généralité a une valeur concrète.** Choisir un seul invariant que le projet doit préserver à travers les prochaines évolutions, avec des générations arbitraires ou une règle de surface réutilisée par plusieurs lecteurs. Énoncer les hypothèses, auditer les dépendances de la preuve avec `#print axioms` et vérifier qu’elle ne s’appuie pas sur `sorryAx` ou un axiome qui suppose la conclusion. Comparer les transitions au comportement TypeScript, puis vérifier le raccordement par les e2e existants. Un témoin positif retire temporairement la garde de génération et doit faire échouer le contrôle correspondant. Le témoin négatif rejoue à l’identique une exécution saine. [Axiomes dans Lean](https://lean-lang.org/doc/reference/latest/Axioms), [parcours de reprise GPU](../tests/e2e/parcours-gpu.e2e.test.ts).

Le pilote mérite d’être conservé si la preuve couvre des cas qui échappent à l’exploration bornée, si le raccordement au moteur est testable à chaque évolution et si le coût de maintien des deux représentations reste justifié. Pour la qualité d’image en mouvement, la cadence, le confort caméra, la réponse des commandes et le temps de chargement, les preuves décisives restent les observations et mesures sur les parcours WebGPU représentatifs.

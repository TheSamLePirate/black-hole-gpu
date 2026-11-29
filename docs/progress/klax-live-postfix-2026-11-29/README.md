# KLAX après correctifs — capture intégrale du 29 novembre 2026

**État : campagne achevée ; tous les avions reçus sont couverts, mais plusieurs défauts empêchent encore des vols parfaits. Aucune correction physique pendant cette campagne.**

Version observée : `0e7f9fc1429e1de07dc90cbbe857e7ab53d55b9a`. Chrome visible sur MacBook Pro, 1440×900. Fenêtre : **00:52:15.760–01:02:19.818 UTC**, **604,058 s**, après au moins 125 s d'historique. Rayon demandé par le jeu : **120 km autour de KLAX** ; comprend les terrains voisins. Ce relevé couvre ce que le relais livre au jeu, pas les avions absents des fournisseurs ADS-B.

## Complétude vérifiée par identité

| Couche | Résultat |
|---|---:|
| Identités distinctes reçues | **263** |
| Véhicules de surface C2 reçus | **4** : B07, B08, B06, B03 |
| Identités avion présentées | **259** |
| Avions reçus non présents dans les états du jeu | **0** |
| Identités présentées sans rapport reçu | **0** |
| Appareils passés à moins de 5 km du centre de KLAX | **43** |
| Types déclarés distincts, valeur inconnue comprise | **89** |
| Maillages distincts | **5** ; 18 identités sans maillage d’avion de ligne |
| Réponses trafic conservées, échauffement/AIS compris | **124**, toutes HTTP 200 |
| États avion reçus distincts (ID + époque) | **4 512**, tous adsb.lol |
| Instantanés de tous les avions | **602** |
| Enregistrements internes par avion | **118 839** |
| Événements estimés distincts observés dans la fenêtre | **1 595** |
| Intentions voix/radio | **53** |
| Captures d'écran | **61** |

La différence exacte entre les 263 identités reçues et les 259 rendues est l'ensemble des quatre véhicules C2. Le filtre des véhicules fonctionne ; aucune omission d'avion n'est masquée par un sous-échantillon. [Preuve de complétude](completeness.json).

Différé configuré : **120 s** ; effectif médian **120,037 s**, maximum **121,742 s**. Les données sont reçues immédiatement, puis présentées au temps retardé. La sonde ne perd aucun élément de son tampon (`dropped=0`) ; zéro erreur CDP ou erreur d'échantillonnage.

## Toutes les données conservées

- `network.jsonl` : URL, heures de requête/réception, statut et **corps intégral des réponses reçues par le client**, y compris traces focalisées et AIS. Les échecs de fetch sont désormais enregistrés explicitement ; aucun dans cette fenêtre.
- `samples.jsonl` : pour **chaque identité**, rapports courants/précédents, historique normalisé complet disponible, états présentés avec position ECEF WGS84, vitesse vectorielle, altitude ellipsoïdale/MSL, hauteur sol, attitude, phase, train, piste, provenance, contact, configuration estimée, événements ; météo, réseau de taxiways, files, réalisateur, bandeau, intentions radio, file des voix et vue.
- `airport.audit()` : ajustement avant contraintes, couverture temporelle, atterrissage reconstruit, pose avant piste, placement de piste et état final. Toutes les identités parcourues, au maximum une mesure par avion/seconde acceptée. Pas une nouvelle autorité de simulation.
- CSV : `raw-source-states.csv`, `source-states.csv`, `tracks.csv` (position géodétique, MSL/ellipsoïde, vitesse, route, vario, attitude, piste/axe/train/phase/provenance), `stages.csv`, [inventaire par vol](flights.csv).
- [Analyse générale](analysis.json), [comparaison source/jeu](comparison.json), [séquences](sequences.json), [audit détaillé de chaque vol](detail.json), **`alerts.jsonl` intégral**, [cas reproductibles](cases.json), [cas visuels avec données correspondantes](visual-cases.json).
- [61 captures et SHA-256](captures.json), [planche des 61 vues](all-61-captures.jpg), [rapport interactif avec sélecteur de tous les vols](report.html), [journal e2e](capture.log).

Les fichiers lourds JSONL, CSV détaillés et PNG restent locaux et sont inclus dans l'archive complète ; les résumés et la planche peuvent être suivis dans Git. Ils ne sont pas remplacés par quelques vols d'exemple.

## Satellite et relief réels

`tiles:true`, terrain et orthophotos activés, surface satellite, décor high, cache réel + réseau. Avant capture : **relief z17, satellite z18, zéro tuile en attente et zéro repli**.

Cache : **8 983 objets / 686,0 Mio** servis du disque, **271 objets / 9,3 Mio** téléchargés et conservés, **aucun échec**. Pendant les changements de vue : relief z15…17 ; satellite fin z0…18, absent dans **27/602** prélèvements ; jusqu'à 356 tuiles de relief et 66 photos en attente. Aucun repli sur une tuile échouée signalé. Satellite/relief restent activés, mais la résidence complète de la fenêtre fine n'est pas permanente.

## Ce qui est effectivement confirmé après les correctifs

- **Départs présents** : **8 identités** apparaissent dans la file Départs, sur **364/602** relevés : UAL2377, SKW5744, SKW5698, SKW4102, MSR984, SKW4754, DAL718, AAL2966. Les intentions radio contiennent leurs autorisations de décollage. Les deux E75L filmés sont accompagnés depuis le sol jusqu'à la montée ; AAL2966 est également filmé au départ.
- **Aucun saut kilométrique détecté**, aucun repli `c…` ancré dans le futur, aucune pénétration numérique de la surface de contact sous −0,5 m et aucune alerte de train non verrouillé sous 25 m pendant les phases testées. Ce sont des résultats sur cette fenêtre, pas des garanties universelles.
- Quatre véhicules C2 reçus, **aucun rendu en avion**. Aucune activité SIM n'est présentée pendant cette capture.
- Quatre sujets filmés : SKW5698 (~209 relevés), SKW4102 (~76), AAL1021 (~244), AAL2966 (~73). Les autres appareils restent intégralement dans la télémétrie, sans prétendre que toutes leurs surfaces sont photographiées sous tous les angles.

Les deux campagnes réelles ont des vols et des données différents : comparer leurs compteurs n'est pas un A/B causal des correctifs.

## Défauts restants, avec les cas précis

### P0 — AAL1021 : faux retours en l'air au roulage et cabré réarmé

A321 N583UW, KLAX 24R. Les réponses reçues ne contiennent **qu'une transition air→sol**, encadrée par :

| Époque Unix retardée | État reçu | Vitesse | Route | Altitude reçue |
|---|---|---:|---:|---:|
| 1795913885.009 | air | 60,704 m/s | 262,69° | 0 m |
| 1795913924.449 | sol | 11,061 m/s | 262,69° | 0 m |

L'intervalle source vaut **39,44 s** ; il ne donne pas l'instant exact du toucher. Le jeu présente pourtant **3 touchers et 2 retours en l'air** :

| Temps dessiné | Sol présenté | Vitesse | Hauteur sol |
|---|---|---:|---:|
| 1795913877.215 | vrai | 70,051 m/s | 0 m |
| 1795913885.766 | faux | 60,626 m/s | **0 m** |
| 1795913897.459 | vrai | 42,824 m/s | 0 m |
| 1795913923.791 | faux | **11,477 m/s** | **0,000050 m** |
| 1795913924.777 | vrai | 12,194 m/s | 0 m |

Les drapeaux de contact ne sont pas stabilisés sur la séquence d'atterrissage acceptée. Ils réinitialisent `tdAt`, donc le toucher, la dérotation, les spoilers et les inverseurs. À la capture **48 (~480 s)** : **11,19° de cabré**, train verrouillé, 41,21 m/s et contact sol ; `sinceTd` est revenu à **1,677 s**, alors que le premier toucher présenté remonte à plus de 20 s. Le journal répète touchdown/spoilers. [Image](frame-048.png), [données correspondantes](visual-cases.json).

Le rendu « nose-up » visible est cohérent avec le mauvais état simulé ; ce n'est pas uniquement une erreur de caméra. La source peut être imprécise près du sol, mais le retour en l'air à 11,5 m/s pour 50 micromètres n'est pas un envol crédible d'A321. SKW6336 et UAL2191 présentent aussi des oscillations de contact à examiner.

### P0 — La séquence départ/arrivée n'est pas encore possédée en commun

**SKW5744**, E75L N617UX : dernier rapport sol à 5,042 m/s et route 168,75° (virage d'alignement) ; premier rapport air **46,711 s** après, à 61,682 m/s et route 262,82°, altitude 0 et vario 0. Le jeu fait taxi→takeoff→**approach pendant 4 relevés, landing pendant 4**→climb. Il apparaît **3 relevés en Départs mais 11 en Arrivées**. À la sortie du sol présentée : 44,992 m/s et 6,027 m de hauteur. La garde de 45 m/s est presque satisfaite à l'arrondi près ; elle n'est ni une VR par modèle ni une protection de séquence. La courbe verticale peut encore redonner une descente à la rotation.

**AAL1459**, B738 N943AN : vraie arrivée, 78,813 m/s avant le sol, 37,554 m/s au rapport sol suivant **27,708 s** plus tard. Après touchdown/landing, le jeu passe **7 relevés en takeoff**, puis revient landing. À 1795913591.724 : sol, 38,884 m/s, phase takeoff. La file conserve correctement cet appareil comme arrivée, ce qui démontre la divergence entre les lecteurs.

**7 relevés de file arrivée avec phase climb**, sur trois départs : UAL2377 (1), MSR984 (1), SKW4754 (5). `arrivalsOf` peut accepter un avion déjà en montée lorsque son vario instantané est faible ; la fusion des files donne la priorité à l'arrivée. La mémoire de séquence et la phase doivent précéder cette géométrie instantanée.

### P1 — Roulage : vitesse et mouvement encore irréguliers

**23 comparaisons position/vitesse** dépassent 30 m/s d'écart ; le plus gros cas est **N179LC**, C162 près d'un terrain voisin : ~179 m en 1,518 s, soit 118,124 m/s géométriques contre 5,790 m/s annoncés. Aucun saut kilométrique, mais ce petit saut demeure visible potentiellement.

**163 prélèvements sur 31 représentations d'avions de transport** dépassent **8 m/s² d'accélération vectorielle** ; maximum **38,133 m/s² sur SKW5744** en course au décollage. Exemples au roulage : SKW4001, SKW4754, FLE1888, KAL011. Ce seuil est une alerte de cohérence, pas une accélération longitudinale certifiée : il inclut les changements brusques de direction et de fit. Les rotations de vitesse et les raccords de roulage restent à borner physiquement.

18 états `parked` ont une vitesse >5 m/s : N179LC (16), N32169 (2), avions légers des terrains voisins. Une alerte d'écart à la largeur de piste concerne **N32169 à KSMO**, pas KLAX : centre final à 29,169 m de l'axe pour une demi-largeur de 23 m, au-delà de la marge de dépistage de 5 m.

### P1 — Source incomplète, faible vitesse et confiance

**518 prélèvements de représentations de transport** volent sous 45 m/s à plus de 5 m du sol. **493** concernent des rapports sans indicatif ni type ; on ne peut pas certifier qu'il s'agit réellement d'avions de ligne. **24** concernent VOI1862 (A20N), à environ **75 km de KLAX**, minimum 1,345 m/s ; le dernier concerne SKW5744 à 44,992 m/s, au seuil à l'arrondi près. La donnée de type inconnue et l'affectation d'une silhouette de transport produisent donc aussi des défauts visuels.

Derniers rapports : âge médian **18,508 s**, p95 **97,179 s**, maximum **194,437 s**. **3 858 prélèvements sur 88 identités** ont un dernier rapport plus ancien que les 120 s de différé : le retard ne garantit alors plus l'encadrement par une observation future. La sonde trouve 107 879 cas encadrés, 3 885 après le dernier point et 7 075 avant le premier (sur 118 839 enregistrements). Un nouveau vol dans la zone n'a pas automatiquement deux minutes d'historique.

176 désaccords entre l'état sol présenté et deux rapports normalisés encadrants de même état ; ce chiffre localise les contraintes/reconstructions, sans qualifier chaque désaccord d'erreur réelle. La provenance `observed` reste insuffisante pour certifier une pose : AAL1021 oscille déjà sous ce marqueur.

### P1 — Représentation par type et lisibilité visuelle

**162 identités** utilisent une silhouette partagée incompatible avec une fidélité exacte au type reçu (dépistage fondé sur les mappings actuels). Entre autres, E75L/E190 et ATR utilisent CRJ900, A380/A350/A330 et plusieurs Boeing utilisent A320 étiré ; des avions légers/inconnus reçoivent aussi des silhouettes génériques. Cela ne change pas les positions, mais empêche des avions visuellement exacts : moteurs, proportions, train et ailes ne sont pas ceux du type réel.

Visible dès **frame-000**, SKW5698 E75L utilise les moteurs arrière du CRJ. Les **frames 48 et 51** montrent des objets du décor au premier plan qui masquent partiellement le sujet ; les lumières de piste et certaines surfaces très blanches réduisent la lisibilité au coucher du soleil. Ce sont des défauts de parcours caméra/rendu, à traiter distinctement de la reconstruction. Les captures ne permettent pas de certifier chaque occlusion, surface ou animation de tous les appareils.

## Réalisateur, radio et limites de la sonde

La caméra suit quatre séquences longues, dont deux départs de régionaux et l'arrivée AAL1021. La présence de huit départs distincts en file et de leurs autorisations radio réfute l'absence totale de départs sur cette fenêtre. Une caméra ne peut pas filmer simultanément tous les événements des 259 avions.

53 intentions voix/radio conservées, file des voix également ; pas d'écoute certifiée de l'audio. Les événements et actionneurs restent **estimés**, pas reçus en télémétrie de train/volets/N1. Les faux contacts répètent certains effets ; le maintien d'une même phase dans tous les lecteurs reste prioritaire.

**Correction de portée de la sonde caméra** : `viewPose()` conserve la configuration et l'époque de vue, mais pas à lui seul les axes finaux de la caméra Airport. La géolocalisation du contrôleur ne remplace pas non plus sa pose finale. Une sonde diagnostique du `renderer.lastCam` a été ajoutée **344,040 s après le début** : **259 prélèvements** avec axes rendus pour les ~259 dernières secondes. Les réglages, sujets, plans et images existent sur toute la campagne ; les axes finaux de la première partie ne sont pas reconstitués ni prétendus enregistrés. Même limite pour l'ancien rapport sur `viewPose`.

Dans les prélèvements d'axes disponibles, hors changement de sujet/plan détecté et hors transition affichée : vitesse angulaire médiane **0,635°/s**, p95 **12,357°/s**, maximum **70,135°/s**. À revoir sur une capture plus rapide ; la mesure à 1 Hz ne prouve pas à elle seule un mouvement saccadé ou un montage incorrect.

Un faux positif a été exclu : à un changement de sujet, le bandeau portait encore AAL1021 alors que l'état de sélection était déjà AAL2966. **1 décalage de sujet**, **0 contradiction bandeau/phase** après rapprochement du bon indicatif ; ne pas confondre ce décalage avec une mauvaise phase de départ.

## Temps, validation et limites des chiffres

- Instantanés : intervalle médian **1 s**, maximum **1,949 s**. Captures : intervalle médian **10,0115 s**, maximum **19,744 s** ; retard maximal sur le planning **18,015 s**, puis rattrapage. Horaires et empreintes de chaque PNG conservés.
- E2E final **1/1, 5 assertions**, zéro erreur CDP ; TypeScript, Biome du test, compilation Python et inventaire du pipeline passent. Aucun changement de physique, aucun nouveau test de vol piloté, aucune CI ou suite globale lancée.
- Témoins de distance : A/A = **0 m**, injection **25 m** retrouvée. Cohérence vitesse : translation uniforme A/A = **0**, saut injecté de **100 m** retrouvé à **100 m/s** sur 1 s. Ils calibrent les métriques, pas la sémantique des phases.
- Les réponses conservées sont celles du **client normalisées par le relais**, pas les trames ADS-B ni le JSON fournisseur avant normalisation. Type présent sur 4 303/4 512 états, immatriculation sur 4 411, cap sur 584 ; roll et taux de virage non fournis de manière exploitable. Fuel, origine/destination et qualité NAC/SIL ne figurent pas dans ces réponses : aucune valeur inventée.
- Comparateur linéaire source→jeu : médiane **23,155 m**, p95 **230,766 m**, maximum **1 048,785 m en 3D** ; ce n'est pas une erreur par rapport à une vérité terrain indépendante. Aucune telle vérité n'est disponible ici.
- Les transitions source qui chevauchent les bords de fenêtre sont marquées `leftCensored/rightCensored`. Aucune phase au premier rapport air hors capture n'est imputée à l'état final disponible : WJA1025, par exemple, commence son départ dans la fenêtre mais son premier rapport air correspond à un temps dessiné après sa fin.
- Aucune mesure de gain GPU/CPU revendiquée ; la collecte complète des historiques et les captures ont un coût non isolé. Le PASS signifie que la collecte s'est déroulée, pas que les vols sont parfaits.

## Prochain lot recommandé

1. **Une seule séquence observée et stable arrivée/départ/contact**, possédée par la simulation. Une arrivée acceptée ne devient pas un départ parce qu'un fit réaccélère ; un départ ne devient pas une arrivée parce que son altitude/vario est faible. Les lecteurs de file, caméra, radio et effets doivent lire ce contrat.
2. **Contact et dérotation stabilisés** : ne réarmer touchdown, spoilers, reverse et cabré qu'après un envol physiquement confirmé. Rejouer AAL1021, SKW6336 et UAL2191, y compris le régime à quelques micromètres au-dessus du sol.
3. **Roulage et rotation par profil** : continuité position/vitesse/accélération, courbure et freinage bornés ; interpolation du virage d'alignement, vitesse de rotation dépendant du modèle et de la confiance des données. Rejouer SKW5744 et AAL1459 avant une nouvelle observation réelle.
4. **Données et silhouettes explicites** : distinguer altitude/vario absent, nul ou incertain ; conserver la qualité fournisseur quand disponible ; ne pas présenter un type inconnu ou un appareil léger comme un transport exact. Les modèles E175, ATR, A350/A380/B787 natifs restent un chantier de contenu.
5. **Caméra et lecture de l'action** : éviter les obstacles au cadrage, puis vérifier les transitions et la lumière sur un enregistrement d'axes complet dès le départ.

Reproduction : `KLAX_AUDIT_ROOT=docs/progress/<nouvelle-campagne> bun run e2e airport-klax-live` ; copier le journal en `capture.log`, puis lancer les scripts `klax-live-{manifest,analysis,compare,sequences,detail,cases,visual-cases,completeness,report}.py` avec la même variable. Les preuves de complétude et les constats éditoriaux par campagne sont conservés à côté des sorties numériques.

# KLAX — audit du trafic et des départs, 28 novembre 2026

**Conclusion : des défauts mesurables subsistent.** Le flux du relais perd des débuts de départ, les traces ont un contrat d’altitude incorrect, et le reconstructeur spécifique ne traite pas tout intervalle sol→air. Le statut « observed » ne signifie pas que la trajectoire affichée traverse exactement les relevés.

Version auditée : `3f60ff0c`, MacBook Pro local, WebGPU Apple. **Aucun correctif au moteur de production dans cet audit.** Les scripts, données et replays constituent des preuves et des outils d’analyse.

## Collecte réellement effectuée

- Relais du jeu : **6 min 0,176 s**, 25 requêtes / 25 réponses HTTP 200, 21:40:16.825–21:46:17 UTC (13:40–13:46 PST à Los Angeles), centre 33.9425° N / −118.4081°, rayon 45 km.
- Comparaison directe adsb.lol : **5 min 0,303 s**, 21 requêtes / 21 réponses HTTP 200, 21:40:50.094–21:45:50.397 UTC, rayon 25 NM (46,3 km).
- Période visée entre requêtes : 15 s. Horaires d’émission/réception, latences, codes HTTP et réponses brutes conservés. 107 identifiants via le relais, 153 via le direct ; ces comptes ne sont pas directement comparables, les fenêtres/rayons initiaux diffèrent et certaines cibles sont des véhicules de service.
- Comparaison homogène des nombres par réponse : zone commune de 45 km, 21 paires de réponses, écart temporel au plus 5,313 s.

## Chiffres sur cet échantillon

| Mesure | Relais, OpenSky | adsb.lol direct |
|---|---:|---:|
| Relevés reçus, répétitions comprises | 1 833 | 2 266 |
| Relevés distincts (id + heure à la milliseconde) | 927 | 2 036 |
| Répétitions | 906 (49,4 %) | 230 (10,2 %) |
| Intervalle médian entre positions distinctes | 26 s | 15,057 s |
| Intervalle p95 | 40 s | 25,157 s |
| Âge médian des positions à réception, toutes cibles | 15,961 s | 0,977 s |
| Âge médian des positions au sol | 41,928 s | 5,859 s |
| Âge p95 des positions au sol | 305,961 s | 50,270 s |
| Cibles au sol par réponse, médiane en zone commune | 11 | 34 |
| Type ICAO présent, relevés distincts | 0 / 927 | 1 943 / 2 036 |
| Immatriculation présente | 0 / 927 | 2 001 / 2 036 |
| Cap du nez présent, au sol | 0 / 99 | 324 / 512 |

Ces âges précèdent le différé de présentation du jeu. Les médianes/p95 d’âge portent sur les états de chaque réponse (y compris répétés), et les intervalles sur les horodatages distincts de chaque cible. Le maximum d’intervalle peut dépasser la durée de collecte quand le premier relevé reçu est déjà ancien. Les comparaisons décrivent cette fenêtre et cette région, pas la disponibilité mondiale des fournisseurs.

Dans la zone de pistes, les transitions capturées sont : arrivée VIR7B (24R), arrivée AAL2473 (25L), départ UAL1962 (25R), et **transition ambiguë** de DAL1647 (24L). Le dernier point de DAL1647 indique 68,5 kt, +0,325 m/s, NACp/NACv/SIL à zéro : il ne suffit pas à certifier un envol. Les nombreuses autres cibles du rayon sont analysées et exportées, sans les attribuer arbitrairement à KLAX.

## UAL1962 — départ complet disponible seulement en direct dans cette fenêtre

Identifiant `a87319`, immatriculation transmise `N64322`, type ICAO non fourni. Le jeu choisit son A320 de repli ; aucun type réel n’est déduit de cette représentation.

| Relevé direct | Latitude | Longitude | Vitesse sol | Altitude MSL | Écart latéral à 25R | Écart de route à l’axe vrai |
|---|---:|---:|---:|---:|---:|---:|
| 21:43:04.085 UTC, sol | 33.939375 | −118.384752 | 81,0 kt | indisponible | 0,11 m | 1,47° |
| 21:43:19.826 UTC, sol | 33.938324 | −118.395174 | 131,0 kt | indisponible | 1,48 m | 0,05° |
| 21:43:35.611 UTC, vol | 33.936768 | −118.410530 | 177,1 kt | 180,62 m | 2,85 m | 0,49° |

Le dernier point sol et le premier en vol sont séparés de **15,785 s** ; l’instant réel de rotation n’est pas mesuré entre eux.

Le relais de zone ne commence à fournir cet avion qu’à **21:43:45 UTC**, déjà en montée. La trace focalisée demandée séparément commence à 21:43:42, sans points au sol : elle ne restitue pas le taxi/la course manqués. Cela limite les séquences que le réalisateur peut réellement reconstruire.

### Reconstructeur et replay mesurés

L’intervalle représente 1 430,15 m le long de la piste, entre 67,39 et 91,11 m/s. La courbe cubique utilisée par `observedDeparture` demanderait une accélération initiale de **5,817 m/s²**, au-delà de sa garde de **4 m/s²** : ce chemin spécifique est rejeté, le fit général reste utilisé. Le test isolé emploie les pistes du dépôt et une hauteur de repos représentative, explicitée dans `details.json` ; ce n’est pas une mesure de masse ou de performance certifiée.

Le replay du moteur, avec le géoïde et le sol du jeu chargés, produit sa première frame « en vol » environ **0,10 s après le dernier point sol**. C’est un choix du modèle dans un intervalle non observé, pas une preuve que l’avion réel a quitté la piste à cet instant.

Au premier relevé en vol, comparaison quasi simultanée (écart de temps 0,015 s) :

- écart horizontal : **70,67 m** ;
- altitude du rendu : **−10,05 m** par rapport au relevé converti en MSL ;
- vitesse sol : **181,87 contre 177,10 kt**, soit **+4,77 kt** ;
- vitesse 3D actuellement affichée par la fiche : **184,40 kt**, soit **+7,30 kt** par rapport à la vitesse sol reçue — les deux grandeurs doivent être distinguées ;
- décalage latéral final du rendu à l’axe : **0,052 m** (0,111 m au dernier point sol), le défaut principal ici porte donc sur l’avancement, la montée et le timing.

Les 70,67 m sont un écart aux observations, pas une erreur géographique absolue mesurée. Les données elles-mêmes ont leurs incertitudes. Tous les points du replay figurent dans [rendered-positions.csv](rendered-positions.csv).

## Ce que signifie « reconstruit » dans le code actuel

`controller/traffic.ts` marque `reconstructed` lorsqu’il raccorde un trajet au sol (y compris un arrêt stabilisé), reconstitue une arrivée, extrapole plus de deux secondes après le dernier relevé, ou affiche avant le début de l’historique. `synthetic` est réservé aux mouvements générés par le jeu.

**Même `observed` peut contenir une trajectoire ajustée entre relevés.** Le replay UAL1962 direct ci-dessus est ainsi marqué `observed`. Le point vert est une indication de provenance, pas une garantie de précision. Il faudrait distinguer mesure reçue, interpolation, raccord de piste et extrapolation, avec âge, couverture et confiance.

## Autres défauts confirmés

1. **Datum des traces OpenSky.** `fromOpenSkyTrack` décrit des altitudes barométriques MSL, mais n’ajoute pas `baro:true`. Le client les traite alors comme géométriques. Témoin déterministe à KLAX : une entrée MSL de 1 000 m devrait devenir 964,195 m sur l’ellipsoïde ; l’adaptateur laisse 1 000 m selon le contrat de conversion du jeu, soit **35,805 m de décalage**. La trace UAL1962 recueillie comporte aussi un point en l’air à 0 m et des paliers de 304 m ; elle ne doit pas écraser sans contrôle des points géométriques de meilleure qualité.
2. **Véhicules au sol.** B07 (`a53b77`) apparaît dans 13 relevés distincts avec catégorie **C2**, véhicule de service au sol. `airframeOf('', 'C2')` retourne actuellement `a320t`. Il faut conserver sa nature et l’exclure des vols de ligne.
3. **Qualité perdue.** NACp, NACv, SIL, NIC, type de position et champs TIS-B existent dans les données directes, mais n’entrent pas dans le `Plane` normalisé actuel. Le point ambigu de DAL1647 illustre pourquoi cette qualité doit accompagner toute décision de décollage.
4. **Défaut de couverture à l’arrêt.** Aucun cap du nez dans les états OpenSky reçus ; la direction d’un avion arrêté ne peut pas être établie avec certitude par une vitesse nulle ou une route absente. Cela compromet la reconnaissance de l’alignement.

La disponibilité directe d’adsb.lol ne démontre pas la cause des replis du serveur : IP, quotas, délais et concurrence diffèrent. Le health contient des compteurs cumulés, pas le statut HTTP de chaque erreur. Instrumenter le dernier échec et le budget fournisseur avant d’en attribuer la cause.

## Données et méthode reproductible

- [report.html](report.html) : sélection de chaque cible, cartes de trajectoire, altitude/vitesse/alignement, table horodatée et inspection de tous les champs bruts.
- [positions.csv](positions.csv), [positions.json](positions.json) : 2 963 observations distinctes, tous aéronefs/cibles capturés ; coordonnées, datum brut, MSL calculé, géoïde, vitesse, route/cap, V/S, sol, projections sur pistes et champs bruts conservés dans JSON.
- [raw.jsonl](raw.jsonl), [direct-raw.jsonl](direct-raw.jsonl) : toutes les réponses, sans déduplication ; [capture-meta.json](capture-meta.json), [direct-meta.json](direct-meta.json), [runways.json](runways.json).
- [summary.json](summary.json), [details.json](details.json) : quantiles, couverture des champs, cas, calibration et défauts.
- [replay.json](replay.json), [rendered-positions.csv](rendered-positions.csv), [replay-input.json](replay-input.json) : trois scénarios à 0,1 s par point ; identifiants isolés pour éviter la contamination des mémoires, types non remplacés et informations bornées à leur disponibilité à l’instant retardé. Replays : UAL1962 direct, UAL1962 relais, VIR7B direct.

Commande depuis la racine : `bun scripts/audit/klax-traffic.ts`, puis `bun run e2e airport-klax-audit`, `bun scripts/audit/klax-details.ts`, `bun scripts/audit/klax-report.ts`. Les entrées de replay sont figées dans ce dossier. Le passage de l’e2e signifie que l’audit s’exécute et exporte ses frames sans erreur GPU, **pas que les trajectoires sont validées**.

Calibration avant publication : témoin A/A nul, déplacement injecté de 25 m retrouvé à 25,000 m, erreur de route injectée de 30° retrouvée. Grille EGM2008 du jeu explicitement chargée ; pas de repli silencieux à N=0. Les altitudes source au sol non disponibles restent vides en MSL ; aucun avion n’est placé artificiellement à 0 m MSL pour l’analyse. Le repère de piste de l’opération est conservé pour les courbes lorsqu’une transition l’identifie ; sinon la piste proche est une simple candidate.

Origine/destination commerciale, carburant restant, masse, clairances, commandes réelles de volets/train : **absents de ces données**. Pas de valeur inventée. Les modèles de configuration du jeu restent des estimations.

Sources : [OpenSky REST](https://openskynetwork.github.io/opensky-api/rest.html) (unités/datum des états et traces), [adsb.lol API](https://www.adsb.lol/docs/open-data/api), [readsb JSON](https://github.com/wiedehopf/readsb/blob/dev/README-json.md), [catégories d’émetteur](https://support.adsbexchange.com/hc/en-us/articles/44705224053517-Emitter-Category-ADS-B-DO-260B-2-2-3-2-5-2). Attribution : OpenSky Network et adsb.lol (ODbL). Axes de pistes : OurAirports via la base du dépôt.

## Priorités issues de l’audit

1. Corriger et tester les datums des traces, la gestion des altitudes manquantes et l’exclusion des véhicules C1/C2 des avions de ligne.
2. Préserver les indicateurs de qualité, le type/cap disponibles et la couverture au sol ; instrumenter et budgéter les fournisseurs du relais.
3. Réconcilier positions/vitesses contradictoires avant de rejeter la reconstruction de départ ; garder sol/vol, altitude et dérivée de position cohérents. Tester UAL1962 comme cas réel régressif.
4. Refuser de présenter un début de départ inconnu comme une séquence complète établie ; exposer les lacunes et extrapolations dans la fiche/réalisation.

Pas de garantie « parfaite » sans vérité terrain indépendante et sans campagne plus longue/multi-aéroports. Cet audit donne des défauts reproductibles et des priorités concrètes.

Captures : replay ultérieur, éclairage choisi pour la lisibilité ; l’horloge civile de l’UI est celle de la capture. Les heures des relevés et courbes sont celles de la collecte. Dernier replay avec captures cadrées : `remote-results/e2e-reports/20261128-220106-MacBook-Pro-de-olivier`, 1 test / 4 assertions, sans erreur GPU. Le terrain n’est pas validé par cet audit (chargements incomplets signalés sur certaines images).

L’écart d’alignement des courbes est celui de la **route au sol** à l’axe vrai ; pendant un pushback ou un virage de taxi, ce n’est pas le cap du nez. Le cap transmis, lorsqu’il existe, est exporté séparément. Les conversions barométriques suivent le contrat MSL actuel du jeu ; aucun calage indépendant QNH/GNSS n’est revendiqué.

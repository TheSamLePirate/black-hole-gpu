# KLAX — dix minutes synchronisées en jeu, 29 novembre 2026

**État : observation achevée et analysée ; comportements incorrects confirmés, pas corrigés dans ce lot.**
Base `3f60ff0c2bd95b5daab6ca5058885b6c9041e215`, MacBook Pro local, Chrome visible, 1440×900. Modifications locales : défaut de différé à 120 s, sonde d'audit bornée et test. Aucun changement de physique pendant la campagne.

## Acquisition et preuves

Du **00:15:52.223 au 00:25:55.089 UTC**, soit **602,866 s**. Historique réel constitué pendant au moins 125 s avant la capture. 599 instantanés à 1 Hz nominal, 61 captures à 10 s nominal ; aucune erreur CDP et aucun débordement du tampon interne.

- **294 identités présentées**, rayon demandé 120 km autour de KLAX : ce nombre comprend les terrains voisins et 2 identités SIM, pas seulement les mouvements de KLAX.
- **123 réponses trafic HTTP 200**, échauffement et AIS compris ; **4 718 états avion reçus distincts**, tous adsb.lol dans cette fenêtre, dont 1 914 états dans les 45 km. Le relais est celui du jeu, sans réponses trafic substituées.
- **126 854 enregistrements internes** : rapport utilisé, couverture, ajustement, pose avant contraintes de piste, placement piste, état final. Historiques normalisés complets et réponses client intégrales conservés séparément.
- **2 163 événements estimés distincts**, 33 intentions de voix/radio ; journal d'actionneurs, file des voix, réalisateur, bandeau, transition et pose caméra conservés.
- Différé configuré : **120 s** ; effectif médian **120,039 s**, maximum **121,598 s**, selon horloge du trafic et instant de prélèvement. Les données sont reçues en direct, puis dessinées au temps retardé.
- Intervalle télémétrique médian 1 s, maximum **2,612 s**. Captures : médiane **9,9665 s**, maximum **18,494 s** ; retard maximal sur le planning 19,361 s, puis rattrapage. Les captures ne sont donc pas présentées comme strictement espacées de 10,000 s.

Sources : [manifest](run.json), [captures, horaires et SHA-256](captures.json), [journal e2e](capture.log), [analyse](analysis.json), [comparaison](comparison.json), [séquences](sequences.json), [cas reproductibles](cases.json), [inventaire de tous les vols](flights.csv), [rapport interactif](report.html), [planche de captures](proof-contact-sheet.jpg).

## Satellite et relief réels

`tiles:true`, `earthTerrain:true`, `earthOrtho:true`, surface satellite, décor high. Cache réel + réseau : **9 567 objets / 835,2 Mio servis du disque**, **704 téléchargements / 25,1 Mio conservés**, **0 échec** du cache réseau. Contrôle initial : relief z17 et satellite z18, zéro tuile de repli ; 11 tuiles de relief nouvelles étaient déjà demandées au moment du prélèvement après l'attente de chargement.

Pendant les déplacements : relief z12…17, satellite fin z0…18, **27/599 prélèvements sans fenêtre satellite fine valide**, maximum 477 tuiles de relief et 64 photos en attente ; zéro tuile de repli signalée. Les réglages sont restés actifs ; la résidence complète n'est pas garantie pendant chaque changement de caméra. Météo réelle couverte : plusieurs captures sont dans la brume/les nuages.

Un premier contrôle préalable a **échoué**, car le harnais bloque S3/GIBS sans `tiles:true` : satellite z18, relief z0. Corrigé avant la campagne finale ; [échec conservé](preflight-failed-summary.json). Il ne valide aucun vol ni aucune donnée de relief.

## Défauts confirmés

### 1. Repli vers un atterrissage futur : téléportation et faux stationnement

**23 échantillons d'incohérence cinématique >1 000 m/s sur 10 identités** ; 301 échantillons dépassent 30 m/s après comparaison sur l'horloge acceptée du trafic. Ces seuils sont des alertes de cohérence position/vitesse, pas une mesure d'erreur par rapport au vol réel.

Exemple **AAL1110**, A21N : approche puis saut d'environ **16 km** vers `parked`, encore étiqueté `observed`. À l'instant dessiné **1795911299.053**, le dernier rapport reçu est à **1795911410.259**, le toucher reconstruit à **1795911473.690** ; l'ajustement utilise pourtant la clé de repli **`c1795911518.2832794`**, point au sol futur. L'état final garde encore une vitesse proche de 100 m/s alors que sa position devient presque fixe.

Cause dans `src/controller/traffic.ts` : `pathOf` ne garde que les 200 dernières secondes autour du dernier point, y compris les points ajoutés par `landingOf`. Le temps retardé peut sortir de cette fenêtre. Si `flightAt` ne couvre plus ce temps, le repli choisit `H.hist.at(-1)` dès que `H.key` existe, même **avant `H.from`**. L'avion au sol futur est alors utilisé à la place du rapport contemporain. Le budget de fit et les lacunes peuvent également activer ce même repli ; la sonde ne sépare pas leurs fréquences respectives.

Les cas isolés comprennent JSX1071, THY9, UAL374, AAL1110, UAL199, VAR455, N484VC et N523ER. Le plus gros échantillon est JSX1071 : déplacement ~15,82 km en 0,889 s contre une vitesse d'état de 98,4 m/s. [Données avant/après](cases.json).

### 2. Le départ est parfois annoncé comme un atterrissage

**UAE9GR**, A388, suit une séquence de départ réelle : 26,49 m/s au dernier rapport sol, 79,84 m/s au premier rapport air, intervalle **31,61 s**. Le réalisateur le garde environ **114 s**, avec alignement, aile, rotation et montée. Mais **8 prélèvements** montrent simultanément un bandeau départ et une phase `landing`, au moment de l'envol. La file géométrique n'a aucune contradiction stricte, car ses filtres excluent ces phases : **0 conflit dans la file ne prouve donc pas la bonne catégorisation**.

`observedDeparture` rejette notamment un premier rapport air dont le vario est inférieur à 1 m/s (ici 0). Le fit général reprend alors la main, sans contrat explicite de séquence départ/arrivée.

**EJM34**, GL5T : premier état en jeu hors sol **0,474 s** après le dernier rapport sol, à seulement **5,29 m/s (10,3 kt)** et **7,98 m** au-dessus du sol, phase `landing` ; le rapport air suivant n'arrive que **29,849 s** après le sol. **DAL1897** montre également une sortie du sol trop tôt dans son intervalle de 33,951 s. Les derniers rapports sol sont respectivement à 1,65 et 12,09 m/s : la garde `a.gs < 15` rejette le reconstructeur spécifique, laissant l'interpolation sol→air lever l'avion dès le début de l'intervalle. L'heure réelle de rotation reste inconnue ; ces vitesses de sustentation sont néanmoins incohérentes pour ces appareils.

### 3. La provenance n'est pas un certificat de fidélité

**283 comparaisons** contredisent le drapeau sol des deux rapports normalisés encadrants, sur plusieurs vols ; **148** enregistrements changent de sol entre ajustement et état final. Cela localise des désaccords, sans déclarer chaque contrainte de piste incorrecte. Certains sauts et faux stationnements restent marqués `observed`, car le marqueur dépend de l'origine du chemin et de `H.from`, pas de la fidélité de l'état rendu.

### 4. Catégories et données manquantes

Trois identités de catégorie **C2**, **B10/B03/B08**, sans type reçu, sont présentées parmi le trafic ; leur catégorie doit être traitée comme véhicule de surface, pas comme avion de ligne par défaut. Le relais fournit type sur 4 389/4 718 états, immatriculation sur 4 492, cap sur 661 ; aucun roll ni taux de virage exploitable dans cette fenêtre. Fuel, origine et destination ne figurent pas dans ces réponses : aucune valeur inventée.

## Réalisateur, événements, radio

Six sujets successifs : SKW6430 (déjà suivi au début), FFT3155, AAL1110, UAE9GR, THY9, UAL374 ; **59 configurations sujet/plan**. UAE9GR est accompagné depuis l'alignement jusqu'à la montée ; EJM34 et DAL1897 décollent hors sujet pendant une séquence d'arrivée conservée. Une caméra unique ne peut montrer simultanément toutes les actions : ces omissions ne suffisent pas à qualifier la priorité de défectueuse.

49/2 163 événements sont sur le sujet filmé lors de leur première lecture ; ce ratio porte sur tous les avions du rayon et n'est pas un score de réalisation. Les effets et animations consomment les mêmes phases estimées : un faux toucher peut produire de faux événements de train, volets ou spoilers. Les 33 intentions radio et états de file sont enregistrés ; l'audio n'a pas été validé à l'écoute. Pour UAE9GR, les intentions contiennent attente, alignement et autorisation de décollage ; la phase d'atterrissage transitoire est donc en contradiction avec sa propre séquence départ.

## Corrections à réaliser, dans cet ordre

1. Borner la reconstruction autour du **temps dessiné**, conserver ses rapports encadrants et interdire tout repli sur un point futur au sol. Rejouer d'abord les cas ci-dessus.
2. Posséder explicitement la séquence arrivée/départ sur les observations ordonnées ; garder le sol pendant la course et placer une rotation physiquement possible dans l'intervalle source. Le manque de vario/altitude doit être explicite, pas remplacé par une certitude.
3. Faire lire cette même séquence par phase, provenance, file, réalisateur, actionneurs, effets et radio ; corriger les catégories C2 et les datums OpenSky déjà relevés dans l'audit précédent.
4. Vérifier en replay puis sur une nouvelle fenêtre réelle avec satellite/relief, dont la résidence pendant les coupes reste un sujet distinct.

## Vérifications et limites

E2E final 1/1, 5 assertions ; 22 tests ciblés / 1 057 assertions, TypeScript, Biome et inventaire pipeline passent. Sonde opt-in bornée, sans perte enregistrée ; témoins numériques **A/A = 0 m**, injection 25 m retrouvée à **24,99999999986 m**. Ces témoins calibrent la distance, pas la catégorisation sémantique.

Aucune vérité terrain indépendante. Les réponses client sont normalisées par le relais, pas les messages radio ADS-B ni le JSON fournisseur avant normalisation. Le comparateur linéaire source→état final (médiane 23,70 m, p95 260,55 m, maximum 17 496,60 m en 3D) **n'est pas une erreur de position réelle**. Historiques/états à 1 Hz, événements issus d'un journal borné ; aucune prétention de capturer chaque frame interne. Le coût de cette collecte intégrale n'est pas mesuré, aucun gain de cadence revendiqué. Pas de suite globale ni de CI lancée.

Les fichiers volumineux JSONL, CSV de trajectoires/couches et 61 captures sont conservés localement et dans l'archive livrée ; seuls les résumés et la planche sont destinés au suivi Git. Scripts reproductibles : `scripts/audit/klax-live-{analysis,compare,sequences,cases,manifest,report}.py` après `bun run e2e airport-klax-live` et copie du journal en `capture.log`.

# PLAN-AEROPORT-AAA — les atterrissages du trafic réel, et la vue Aéroport

> **État (26 nov. 2026)** : le mode Aéroport (V6–V12) est sur `main`, en mode normal. V6 à V11 sont faits, vérifiés en unitaire et
> vus sur ce Mac en headless avec le vrai trafic de KLAX ; les radios n'ont pas encore été écoutées. V12 (e2e sur le mini) reste à faire. Les lots L1–L5 / V1–V5 ci-dessous datent de la branche `worktree-airliners-runway` (29 oct.), jamais
> fusionnée : L1–L5 sont arrivés sur `main` par d'autres chemins (`traffic/landing.ts`, `traffic/runway-phase.ts`) ; V1–V2 ont été
> repris le 26 nov. (V6).

(2026-10-29, suite de la branche `worktree-airliners-runway` : plancher sur la piste, atterrissage reconstitué sur
l'axe pendant le trou des reports ADS-B, caméra libre sur le trafic.)

## But

1. **L'atterrissage d'un avion de ligne réel, de qualité AAA** — vu de près, il doit se poser comme un vrai :
   approche stabilisée sur le plan de descente, arrondi, toucher sur le train principal, dérotation, spoilers et
   inverseurs, freinage, sortie de piste en courbe, fumée des pneus.
2. **La vue Aéroport** — pour un aéroport choisi, la caméra regarde chaque avion qui s'y pose, l'un après l'autre,
   filmé par un réalisateur au choix.

## Décisions (par défaut — à corriger par l'utilisateur)

- Tout aéroport du monde (base OurAirports du jeu) : par son code OACI/IATA, ou le plus proche de la vue.
- La vue Aéroport est une vue de la caméra libre (spectateur, F3) : l'appareil piloté reste où il est ; le flux
  ADS-B est centré sur l'aéroport tant que la vue est active (et non sur l'appareil piloté).
- Le trafic reste dessiné une minute derrière le temps réel (réglage existant) : la file des arrivées connaît la
  minute qui vient.
- Réalisateurs : **Auto** (montage selon la phase), **Tour** (téléobjectif depuis la tour), **Seuil** (spotter sous
  l'approche, l'avion passe au-dessus), **Bord de piste** (zone de toucher, objectif qui suit), **Poursuite**,
  **Cockpit**, **Drone** (grue lente autour). Les caméras au sol restent du même côté de l'axe (règle des 180°).
- Le rig complet de l'A320 (train, volets, spoilers, inverseurs, phares) pour les avions de la famille A320 proches
  de la vue ; les autres types gardent leur mesh simple (et leur attitude AAA).
- FR + EN partout (i18n), unités du jeu (unitsFor).

## Phases

| Phase | Contenu | Vérification |
|---|---|---|
| L1 | Profil vertical : plan de descente 3° vers le point d'aboutissement (300 m), arrondi depuis 15 m (taux de chute → ~0,8 m/s), dans l'atterrissage reconstitué | unitaire : taux de chute au toucher, pas de marche |
| L2 | Attitude : assiette d'approche, cabré de l'arrondi, toucher sur le train principal, dérotation de la roulette de nez sur ~4 s | unitaire : assiette au toucher, dérotation continue |
| L3 | Rig A320 des avions de ligne proches (≤ 4 km de la vue) : train sorti sous 600 m, volets FULL, phares, spoilers au sol déployés au toucher, inverseurs jusqu'à 70 kt, N1 | e2e : props lus |
| L4 | Roulage : inverseurs + autobrake (~2,6 m/s²) jusqu'à 35 m/s, freinage doux jusqu'au roulage, sortie de piste en courbe (rayon ~150 m) vers le taxiway | unitaire : décélération, courbe continue |
| L5 | Fumée des pneus au toucher (traînées type 8), aux roues principales | e2e : image |
| V1 | Réalisateur pur (`src/cine/airport.ts`) : plans Tour/Seuil/Bord/Poursuite/Cockpit/Drone, montage Auto par phase, focale à ressort, tremblé caméra à la main | unitaire : chaque plan cadre l'avion, coupes ≥ 3 s |
| V2 | File des arrivées (`src/controller/airportview.ts`) : avions alignés sur une piste de l'aéroport, ETA, le suivant après le roulage ; flux centré sur l'aéroport | unitaire : ordre par ETA, bascule |
| V3 | Panneau caméra › Aéroport (code, réalisateur, file, suivant), bandeau « broadcast » (indicatif, type, immatriculation, piste, ETA) | e2e : vrais clics |
| V4 | `__bh.airport` ; e2e vidéo 720p à Roissy, réalisateur Auto, plusieurs atterrissages | kerr-mini |
| V5 | docs/CAMERA.md (FR + EN) | — |

## État (2026-10-29)

Tout est fait : L1–L5 (8af6ecff), V1–V5 (741789dd + correctifs). e2e `airport-view` sur kerr-mini : une arrivée réelle
à Roissy filmée en 720p par le Réalisateur (BTI3FL A220-300, 09L : tour → poursuite → seuil → bord de piste →
poursuite ; roues jamais sous le sol ; 0 image de roulage rapide hors piste sur 713 ; bandeau 100 %).

Leçons : un film image par image (≈ 1 s réelle par image) laisse le temps réel filer — le flux ADS-B doit être gelé
après avoir couvert la durée du film (son historique d'un quart d'heure et la fenêtre du chemin lissé perdraient les
reports de l'instant dessiné) ; l'ETA d'un atterrissage reconstitué se compare à l'instant dessiné (horloge du trafic
moins son différé), pas à l'horloge du trafic ; un avion aligné mais trop haut pour sa distance (≥ 5°) n'arrive pas.

Limites : la fumée des pneus n'apparaît qu'à moins de 8 km de l'appareil piloté (repère des traînées) ; les types hors
famille A320 gardent leur mesh simple (CRJ-900 pour les A220) ; la livrée de l'A320 est celle du joueur.


## Le mode Aéroport (26 nov. 2026 — demandes de Sam)

« Crée un mode de jeu : vue Aéroport. On sélectionne un aéroport et on regarde les avions de ligne décoller et atterrir, un mode
super réalisateur. » Puis : « dans ce mode, pas de HUD ni d'UI (à part le menu du haut qui se masque comme d'habitude) ; une UI avec
la liste des avions, les files (sélectionnables pour voir leurs infos et les suivre) ; le mode super réalisateur cinématographique ;
le bandeau télé ; les sons des radios (générés à partir des données) ».

Choix par défaut (à corriger par Sam) :

- **Le trafic est réel** (ADS-B : adsb.lol, OpenSky en secours ; `server/traffic.ts`), dessiné une minute derrière le temps réel.
  Aucun avion de ligne simulé : un aéroport sans trafic réel reste vide. **L'heure du jeu est réglée sur l'instant dessiné** au
  démarrage du mode (maintenant moins le différé) : la lumière est celle du lieu ; de nuit, il fait nuit.
- La vue reste celle de la caméra libre (spectateur) ; l'appareil piloté reste où il est.

| Lot | Contenu | Vérification | État |
|---|---|---|---|
| V6 | Reprise sur `main` de `cine/airport.ts` et `controller/airportview.ts` (la branche avait 1 692 commits de retard) ; `subjectView: "airport"` ; `__bh.airport` ; panneau caméra › Aéroport | `tests/airport-view.test.ts` (7) | **fait** |
| V7 | **Les décollages** : `departuresOf` (aligné sur la piste au sol, roulage de décollage, montée initiale dans l'axe), une seule file triée par secondes avant l'événement (`movementsOf`) ; plans **Rotation** (bord de piste là où il tourne) et **Montée initiale** (sous l'axe après le bout de piste) ; Auto : tour → rotation → montée → poursuite ; un départ arrêté plus d'une minute cède à un mouvement dû dans les 20 s | unitaire `departuresOf`, `movementsOf` (un roulage de décollage était pris pour une arrivée au roulage — corrigé) ; vu à KLAX (un départ en file) | **fait** (non filmé de bout en bout) |
| V8 | **L'interface du mode** : `body.airport-mode` cache HUD et panneaux (ce que H cache, sauf la barre du haut) et les étiquettes de l'overlay, le marqueur du vaisseau du HUD ; `ui/airportui.ts` : l'aéroport, le réalisateur, la fiche de l'avion filmé (indicatif, compagnie, immatriculation, type, phase, altitude, vitesse, vario, piste, compte à rebours), les files **Arrivées / Départs / Autour de l'aéroport**, chaque ligne cliquée suivie (cliquée à nouveau : rendue au réalisateur), repliable ; **le bandeau télé** (DÉPARTS / ARRIVÉES, indicatif · type, immatriculation · piste · compte à rebours, plan en cours) | vu à KLAX (captures : A319 Delta en finale en poursuite, A321 Air Canada au toucher en bord de piste, 7 arrivées et 27 avions autour) | **fait** |
| V9 | **Le réalisateur Cinéma** (le mode par défaut) : les plans de chaque phase tirés tour à tour, tenus 6 à 12 s (jamais deux fois le même de suite) — approche lointaine : tour, aile, poursuite, cockpit, drone ; finale : poursuite, aile, tour ; toujours le seuil en courte finale et le toucher au bord de piste ; un départ : alignement (derrière lui en bout de piste), tour, cockpit, puis rotation, montée initiale, poursuite, aile, drone — ; deux plans nouveaux, **Aile** (en formation) et **Alignement** ; plans d'attente (un avion qui roule, filmé) quand aucun mouvement n'est en file ; **bandes cinéma** 2,39:1 (oui par défaut) ; la fiche donne la phase du mouvement | unitaire : Cinéma filme un atterrissage (20 plans en 170 s, 5 sortes, ≥ 3 s, seuil et toucher tenus), chaque plan cadre l'avion ; vu à KLAX (B747 cargo : tour → aile → seuil → toucher → poursuite ; 737 en formation) | **fait** |
| V10 | **Les radios** (`src/traffic/atc.ts`) : les échanges tour / équipages faits à partir des mouvements, chacun une fois, en phraséologie OACI anglaise — arrivée : appel en finale, « cleared to land », collationnement ; dégagement, « contact Ground » ; départ : prêt au point d'attente, « line up and wait », « cleared for takeoff » au roulage, « contact Departure » en montée —, indicatifs en radiotéléphonie (60 compagnies, sinon épelés), pistes et chiffres un par un ; dits par la file des voix (`audio/voice.ts` : la tour — Deepgram en bande radio quand joignable, sinon la voix du système —, les équipages par une autre voix, locuteur `pilot`), squelch et souffle ; les trois dernières lignes dans le panneau. **4 déc. 2026 (Sam : « la radio (FR) »)** : la radio en français — réglage `atcRadio` (Réglages › Trafic : Auto / Français / Anglais) ; `auto` parle français entre un aérodrome LF… et un équipage français (AFR, HOP, TVF, FBU, CRL, FPO, AIB, SIM, FWI ou immatriculation F-), anglais sinon, comme en France ; la phraséologie française (« Roissy Tour, Air France douze trente-quatre, en finale cinq nautiques, piste vingt-six gauche », « autorisé atterrissage », « alignez-vous et attendez », « contactez le Sol, au revoir »), les nombres dits par paires, les pistes en mots ; chaque ligne porte sa langue jusqu'à la voix (`VoiceLine.lang`) ; dans un film, gardée avec son image et dite après (VIDEOS-PROMO §10). **4 déc. 2026, soir (Sam : « la voix radio en robot, inécoutable »)** : les équipages en anglais tombaient sur la 7ᵉ voix anglaise du Mac par ordre alphabétique, « Bubbles » (une voix gadget ; le français, avant, sur une voix Eloquence) — les voix des rôles se tirent maintenant parmi les naturelles de la langue (`radioVoices` : jamais une voix gadget, les synthétiques datées Eddy/Flo/Grandma…/Junior/Kathy/Ralph seulement faute de deux naturelles), une par avion (`VoiceLine.voiceKey`, `voiceHash`) ; les équipages passent par Aura comme la tour quand Deepgram est joignable (`CREW_VOICES` : Hector en français ; Apollo, Arcas, Draco, Callista, Atlas en anglais — les mêmes que les films) ; la tour sans Deepgram prend Jacques/Thomas, Samantha/Daniel, plus Eddy | unitaire `airport-atc` (mots, ordre, une fois ; nombres et pistes en français, la règle de langue, les échanges à LFPG en `auto` et à KLAX en `fr`) ; unitaire `voice` (la liste des voix du Mac : Bubbles, Cellos, Zarvox, Eddy écartés) ; vu à KLAX (lignes envoyées à la voix ; **non écouté** : headless) ; voix du film synthétisées et mêlées (essai local, 4 déc.) | unitaire `airport-atc` (mots, ordre, une fois ; nombres et pistes en français, la règle de langue, les échanges à LFPG en `auto` et à KLAX en `fr`) ; vu à KLAX (lignes envoyées à la voix ; **non écouté** : headless) ; voix du film synthétisées et mêlées (essai local, 4 déc.) | **fait** (écoute en jeu à faire) |
| V11 | **Le mode à l'écran titre** : 5ᵉ carte « Aéroport » (entre En vaisseau et Caméra libre) ; son écran propose 12 grands aéroports avec leur heure locale (jour/nuit) et une recherche (code ou nom, `airportSearch`) ; lancé : une scène avec appareil si aucun n'est piloté (la caméra libre en sort), puis la vue en Cinéma (`TitleGame.airport`) | `title-activities` (5 modes, aéroports, heure locale) ; vu (headless, ce Mac) : titre à 5 cartes, recherche « nice » → LFMN, KLAX lancé (Cinéma, 7 en file, radio) | **fait** |
| V12 | e2e sur kerr-mini (affiché) : un aéroport chargé, un atterrissage et un décollage filmés par le Réalisateur, la file cliquée, captures | kerr-mini | à faire |

### Les avions de ligne parfaits (26 nov. 2026 — Sam : « assure-toi que les avions de ligne ont tous les effets et soient parfaits au
décollage, à l'atterrissage », « et les effets atmosphériques »)

Inventaire du 26 nov. : l'atterrissage du trafic avait son traitement AAA (L1–L5 : plan, arrondi, toucher, dérotation, spoilers,
inverseurs, freinage) ; le décollage aucun ; les effets atmosphériques de l'A320 (vapeur, tourbillons, fumée des pneus, gerbes, flux des
inverseurs) étaient réservés à l'A320 piloté, les traînées du trafic à moins de 30 km de l'appareil piloté — dans la vue Aéroport (un
vaisseau en orbite) : aucun.

| Lot | Contenu | Vérification | État |
|---|---|---|---|
| V13 | **Le décollage du trafic** : rotation au roulage (assiette 0 → 9° de VR − 10 à VR − 4 m/s), assiette limitée à 4°/s (plus de saut à l'envol), train rentré à la montée confirmée (10 m, était 150 m), aligné sur la piste : volets 1+F et phares | `traffic-runway` (rotation 9°, ≤ 4°/s, train à 10–80 m) | **fait** |
| V14 | **Les effets du trafic** : `trafficConfig` partagé gréement/effets ; les effets de l'A320 (`a320/effects.ts`) générés pour les 6 avions de ligne en mouvement les plus proches (celui filmé d'abord), à leur taille, dans la météo du lieu ; **la vue Aéroport gare un A320 au parking** de l'aéroport (le repère des effets, la météo et les distances sont ceux de l'appareil piloté) | observé à KLAX (headless) : tourbillons en approche, fumée des pneus au toucher (ASA412) ; vapeur et gerbes non vues (temps sec ce matin-là : leur seuil d'humidité, de pluie) | **fait** |
| V15 | Le gréement complet (volets, becs, train, spoilers, inverseurs, N1, phares) pour **l'avion filmé quelle que soit sa distance** (les autres : 4 au plus, à moins de 4 km de l'œil) ; feux 3D (cônes, halos dans la brume) : à faire | unitaire trafic | **fait** (gréement) ; feux 3D à faire |
| V16 | **Le son du trafic** (`audio/engine.ts` `trafficFrame`, `traffic.ts` `trafficSounds`) : deux voix, les avions en mouvement les plus proches de l'œil (l'avion filmé d'abord), chacune un grondement et le sifflement de la soufflante (~30 × N1 Hz), plus fort et plus clair à l'inversion, l'air qui étouffe les aigus avec la distance, le Doppler | vu à KLAX (headless : deux voix, distances, N1, vitesse radiale) ; **non écouté** | **fait** (écoute à faire) |
| V17 | **La météo sur le trafic** : la dérive au vent de travers — le nez sur le cap rapporté par l'ADS-B, la route sur sa trajectoire (le vrai crabe du moment), 20° au plus, réponse amortie 3 s et limitée à 2°/s, décrabage progressif entre 15 et 1 m AGL puis amorti au sol ; piste mouillée et pluie (gerbes : V14 selon la pluie du lieu) | `traffic-runway` (crabe 10,0° du bon côté), `traffic-attitude` (limite de vitesse, convergence, décrabage sans saut) | **fait** (crabe) |

26 novembre 2026, complément V17 : le panneau aéroport affiche la météo simulée (préréglage,
vent/rafales à 10 m, visibilité, couches AGL, température et QNH si disponibles) et le METAR brut
de la station choisie, consulté indépendamment du mode météo. Chargement et absence de bulletin sont explicites ;
le bulletin garde son groupe horaire UTC. Cache METAR existant conservé (30 min, échec 5 min).
La section météo reste visible quand les listes sont repliées. Le crabe est une attitude de restitution ADS-B,
pas une nouvelle simulation aérodynamique du trafic ; aucune dérive inventée sans cap rapporté.

## V18–V24 — Expérience enrichie (Sam, 26–27 novembre 2026)

Choix : compléter l'activité quand les données manquent ; météo réelle de l'aéroport faisant autorité.
Les observations gardent priorité, aucun mouvement complémentaire n'est attribué à un vrai vol.

- **V18, chronologie** : cap, route, vitesse et roulis interpolés sur l'instant retardé ; cap absent conservé nul,
  correction du parseur `null → 0`. Position ADS-B non dérivée une seconde fois par le vent. La vitesse publiée
  estime le déplacement dessiné, filtré et borné en accélération pour éviter le bruit des différences finies.
- **V19, météo/crabe** : météo réelle forcée dans ce mode, préréglage précédent restauré à la sortie. Vent
  local estimé avec le profil vertical existant, vitesse dans l'air = sol − vent. Crabe amorti, décrabage selon
  le temps estimé avant le contact (vitesse de lacet plafonnée à 6°/s dans cette phase). Légère aile au vent.
- **V20, familles/contact** : profils light/regional/narrow/heavy, rotations et vitesses de roulis distinctes,
  vitesse équivalente estimée pour le rig, roulette selon courbure/empattement, contacts indépendants des trois
  trains et compression d'impact amortie ; fumée des pneus pilotée par ces contacts.
- **V21, roulage observé** : réseau `airportnet` partagé, raccordement des trous entre rapports au sol sur un
  chemin faisable, virages arrondis ; sans réseau, trajet déconnecté ou vitesse impossible : observations conservées.
- **V22, activité complémentaire** : un seul avion explicitement `SIM` à la fois, réseau et poste cartographiés
  requis ; recul, pause, taxi, point d'arrêt, piste libre durablement selon les positions observées et leur projection,
  alignement par le réseau, accélération puis montée. Pas de traversée de piste pendant le taxi libre. Piste trop
  courte ou raccordement inconnu : attente. Priorité aux observations, arrêt devant un conflit ; retrait de l'acteur complémentaire si une nouvelle observation apparaît à moins de 60 m au sol. Bouton du panneau,
  `__bh.airport.activity` et TARS `airport_activity` permettent l'inspection et l'arrêt de cette activité.
- **V23, feux/effets** : feux retirés du canvas, nouvelle passe `traffic lamps` après la profondeur des avions et les historiques temporels,
  source et halo occultés ; secteurs directionnels. Transformation d'attache partagée entre feux et traînées,
  modèle statique/rig, échelle et décalage vertical compris ; sujet d'attente (`filler`) conservé aussi.
- **V24, caméra** : hauteur minimale au-dessus du relief ; en Auto/Cinéma, sujet masqué durablement : essai
  d'un autre point de vue pendant quelques secondes. Un plan choisi manuellement reste choisi.

Preuves : tests `traffic-experience`, `traffic-attitude`, `traffic-runway`, `traffic-selection`, `airport-view`,
`tars-tools` ; e2e `traffic-lamps` (occlusion WebGPU) et `airport-experience` (météo, modèles, sources, sortie du mode).
Les résultats exacts de livraison sont consignés dans le journal.

Limites : profils visuels plausibles, pas des performances certifiées ; réseau OSM parfois absent/incomplet ;
activité complémentaire limitée aux routes effectivement connectées, une seule réservation synthétique ;
prévision des conflits fondée sur les données reçues, sans connaissance des clairances du vrai contrôle aérien.
Les silhouettes A320/CRJ restent utilisées pour les types sans modèle dédié.
Le vent en altitude reste estimé ; les balises/feux du trafic n'éclairent pas physiquement le sol.

### Boeing — 27 novembre 2026

B738, B744, B772 et B77W utilisent désormais quatre extérieurs FGAddon distincts, avec cartes
neutralisées, couleurs de compagnie, attaches propres au modèle et quatre moteurs pour le 747.
Sources, auteurs, licences et conversion : `assets/traffic/boeing/README.md`. Les autres variantes
737/747/777 sont des représentations mises à l’échelle ; les 757/767/787 gardent le fallback.
Trains, volets, spoilers, gouvernes et fans articulés par les fichiers FlightGear (27 nov., seconde passe). Aucun cockpit Boeing
ni modèle de vol nouveau. Pas de coût GPU mesuré ni de validation artistique exhaustive AAA.

### Qualité des avions et émissions — 27 novembre, seconde passe

CRJ900 remplacé par l’extérieur articulé FGAddon (63 nœuds, ~50 714 triangles). Boeing :
80/132/100/104 nœuds pour B738/B744/B772/B77W. La livrée ne remplace plus l’adresse du gréement
de l’A320. Les LOD gardent les frontières de pièces mobiles, les normales suivent leurs rotations.
Vitrage/chrome Boeing distingués, peinture moins métallique et trains plus mats.
Les feux du CRJ reprennent ses positions XML.

Traînées corrigées dans le repère WGS84 et occultées par toutes les silhouettes articulées avant
composition de la profondeur de scène. Émissions de volets liées à leurs triangles et articulations.
E2E `airliner-fx` : un seul avion à l’image, condensation humide et croisière par modèle ;
`traffic-trails` : occlusion GPU avec témoin visible et bord partiellement masqué.
Limites : certains canaux sans observation ADS-B (compression des amortisseurs, flexion sous charge,
timonerie asservie) restent au repos ; les animations importées ici sont rotate/translate/spin.
Les silhouettes de substitution des familles non livrées et les cockpits restent hors de ce lot.
Le terme AAA demeure une destination, pas une certification artistique exhaustive ou de cadence.

### 28 novembre 2026 — interface observatoire et météo choisie

Le panneau Airport propose météo réelle ou météo du jeu (préréglages communs ; vent réglable pour le temps clair). La boucle Airport ne réimpose plus `real`. Le trafic supplémentaire lit la météo choisie ; le rendu et la physique gardent leur autorité commune. La météo précédente est restaurée à la sortie. Les réglages restent accessibles par TARS `set_settings` (`weather`, `wind`).

Habillage observatoire sombre, météo graphique (direction du vent, ciel, visibilité, température/QNH si disponibles), METAR dépliable distinct des conditions effectivement simulées. Horloge civile réelle de l’aéroport, fuseau IANA par `tz-lookup` CC0 puis `Intl` pour le changement saisonnier (frontières géographiques approximatives de la bibliothèque). Fiche du vol filmé aussi pour les plans d’attente : télémétrie principale, phase, hauteur sol, dimensions, train, provenance et âge du relevé. Commandes réalisateur dépliables. Aucun itinéraire ou horaire commercial inventé.

#### Révision visuelle — 28 novembre, retour de Sam

La colonne de cartes a été retirée : overlay aux quatre bords de l’image, typographie et ambre du HUD (`--font`, `--mono`, `--hud-font`, `--accent`), fonds en dégradés discrets et traits fins. Identité/heure à gauche, météo à droite, télémétrie du vol en bas à gauche, listes d’arrivées/départs/proximité par onglets en bas à droite ; réalisateur au bord inférieur. Le bandeau historique est masqué pour éviter une seconde identité du même vol. Les faits secondaires du vol sont dépliables. Icônes météo vectorielles, pas d’emoji. Sous 620 px, repli en disposition verticale scrollable.

#### Commandes complètes toujours accessibles — 28 novembre

La barre inférieure reste visible, même lorsque les listes sont repliées : Cinéma, Auto et les dix angles fixes, descriptions au survol et état sélectionné, mode réalisateur / angle effectivement filmé, mouvement suivant, libération du suivi, bandes cinéma et trafic complémentaire. Bouton « Réglages caméra » vers le panneau caméra commun (objectifs et autres réglages existants), au-dessus de l’overlay. Le réalisateur conserve l’autorité sur le cadrage de ses plans. Les zones télémétrie/mouvements sont relevées pour laisser cette barre accessible.

### 28 novembre — reconstruction après cinq minutes de trafic observé

[Compte rendu et relevés sélectionnés](progress/airport-motion/README.md) : 21 réponses autour de Heathrow, 300 s. Reconstruction explicite du roulage/décollage entre observations connues, arrêts stabilisés, attitude liée à la courbure corrigée, propriétés retardées alignées sur la même limite de lacune de 120 s que la trajectoire. Les taxiways, approches et atterrissages réutilisent les lecteurs existants ; aucun départ sans future observation en l’air n’est créé. Limites et preuves dans le compte rendu.

### 28 novembre — fiche détaillée et priorité éditoriale

Fiche du vol : données disponibles regroupées (identité, position WGS84, cap/route, vitesse air estimée, assiette/inclinaison/crabe, taux de virage, hauteur sol, dimensions, train actuel/commandé, âge et temps depuis toucher). Pas de destination/horaire inventé. La provenance reconstruite devient un point vert accessible avec infobulle, dans la fiche et les listes.
Auto et Cinéma préemptent un sujet éloigné (>35 s de son événement) pour un mouvement imminent (−8…18 s ; départ déjà en mouvement >25 m/s), sans toucher au suivi épinglé ni abandonner un événement critique. Auto reçoit aussi les plans d’attente mobiles ; les plans de respiration Cinéma sont allongés, les finales lointaines privilégient tour/chasse/drone.

### 28 novembre — clics et transitions entre vols

Le rafraîchissement de l’overlay est suspendu pendant un geste pointeur/clavier et repris après le relâchement, afin de ne pas détruire sa cible entre appui et clic. Annulation/blur libèrent la garde. Changement de sujet manuel ou automatique : fondu noir de 1,1 s, indicatif/compagnie/type/immatriculation disponibles ; la caméra garde le sujet précédent 220 ms puis coupe sous le noir. Aucun splash aux changements d’angle du même vol.
Vues Aile/Chasse plus amorties ; drone : grue et avancée progressives bornées sur huit secondes, orbite latérale limitée, hauteur bornée. Le sol conserve sa garde existante.

### 28 novembre — audit de la collecte ADS-B / AIS (analyse, pas de fournisseur ajouté)

Le client interroge le relais toutes les 15 s pour l’air et les traces suivies, 10 s pour la mer (`traffic/feed.ts`). Le serveur (`server/traffic.ts`) mutualise les tuiles, cache l’air 15 s, espace globalement adsb.lol de 10 s et utilise OpenSky en secours. Les clés OpenSky OAuth2 et AIS sont côté serveur ; aucune clé adsb.lol n’est transmise par ce code. AISStream est déjà un WebSocket serveur, mais seul le dernier état est servi au polling client.

Audit du serveur public : compteurs cumulés 1 064 collectes ADS-B réussies, 3 216 en erreur/repli, 3 208 OpenSky réussies, 8 erreurs ; AIS connecté, 111 101 messages, 291 états de navires conservés. Ce n’est ni un taux de disponibilité sur une durée connue ni une preuve que toutes les erreurs sont des quotas. Le cache 15 s + polling 15 s peut faire relire le même snapshot et contribuer aux intervalles de 30 s ; à instrumenter avant d’attribuer tout le délai au fournisseur.

Pistes : conserver les champs ADS-B/Mode S actuellement jetés (IAS/TAS/Mach, navigation, squawk, qualité), configurer et budgéter les accès, distribuer des deltas mutualisés, enrichir la route séparément. [adsb.lol documente désormais une clé et des quotas](https://www.adsb.lol/docs/open-data/api) ; son [endpoint routeset](https://github.com/adsblol/api/blob/main/src/adsb_api/utils/api_routes.py) propose des routes plausibles, pas un plan de vol confirmé. Sonde locale : HTTP 201 sans JSON exploitable, donc disponibilité non validée. [OpenSky](https://github.com/openskynetwork/opensky-api/blob/master/docs/free/rest.rst) calcule certains vols après coup, pas une destination prévue fiable en direct. [FR24](https://fr24api.flightradar24.com/docs/endpoints/flight-summary) et [FlightAware](https://www.flightaware.com/commercial/aeroapi/) proposent un enrichissement commercial (origine/destination, événements ; capacités et droits selon contrat). Pour un flux continu, FlightAware Firehose est une option à évaluer.

AIS : destination déjà lue ; ETA, IMO, indicatif, tirant d’eau, statut et taux de virage peuvent enrichir le modèle quand les messages les fournissent. Certaines classes de messages ne sont pas souscrites actuellement, bien que le parseur en reconnaisse davantage. [Référence AIS](https://www.navcen.uscg.gov/ais-frequently-asked-questions), [AISStream](https://aisstream.io/documentation). Origine : historique/escales, pas un champ dynamique universel. Fuel restant réel et charge réelle : pas disponibles dans les flux standards actuellement utilisés ; toute estimation de consommation doit être séparée d’une mesure. Aucune nouvelle clé ni offre payante activée par cet audit.

Sonde directe supplémentaire, même session : HTTP 200 sur adsb.lol autour de Heathrow (rayon 10 NM), 33 objets retournés. Champs présents/non nuls : squawk 27/33, cap vrai 29/33, IAS 8/33, TAS 7/33, Mach 8/33, roll 7/33, QNH navigation 7/33, altitude MCP 7/33, modes navigation 1/33. Ces chiffres décrivent un snapshot, pas une garantie de couverture. La présence actuelle de données supplémentaires est donc observée, au-delà du seul schéma fournisseur.


### 28 novembre — réalisateur par séquences complètes (remplace la préemption ci-dessus)

Auto et Cinéma engagent désormais un sujet jusqu’à la fin de son mouvement observé (`AirportSequence`), indépendamment de sa présence dans la file géométrique des pistes. Une finale reste filmée pendant le toucher, le freinage, puis jusqu’à un arrêt tenu (au moins 8 s au sol et 4 s arrêté) ou 12 s après la sortie de piste ; plafond 120 s de roulage. Un départ garde le sujet pendant l’attente alignée, l’accélération, la rotation et la montée jusqu’à 1 200 m sol ou 60 s en l’air, même dans le virage de SID. Départ interrompu : arrêt tenu 6 s après une course observée ; remise de gaz : montée accompagnée 30 s. La disparition effective du trafic libère le sujet. Les commandes Suivant et suivi manuel restent prioritaires et utilisent les mêmes actions que TARS.

À chaque frontière de séquence : événement imminent, puis départ aligné, puis autre arrivée. La préemption d’une séquence en cours et l’abandon d’un départ après une minute d’attente sont retirés. Un avion stationné vu pour la première fois n’est plus exclu par `sinceTd` : ce compteur peut être initialisé par le lecteur d’attitude sans toucher observé ; les phases d’atterrissage et la mémoire des arrivées restent les gardes.

Découpage des départs : alignement vu de derrière (avion visible), poursuite/Aile pendant le début de course, plan latéral près du point d’envol estimé depuis la position/vitesse/ETA, montée initiale puis poursuite. La hauteur observée fait aussi avancer les plans quand un relevé saute une phase. Poursuite : avancée progressive bornée sur 12 s ; pointage des caméras mobiles amorti dans le repère de la caméra, sans retard de translation dépendant de la vitesse ; drone et poursuite du même côté de l’axe. La fiche et le bandeau lisent le mouvement réellement présenté, y compris après la sortie de piste.

Limites : séquences disponibles à partir de l’entrée dans le mode et des observations reçues ; pas de retour en arrière ni de début inventé. Un départ sélectionné et longtemps immobilisé garde le suivi jusqu’au départ ou à une action utilisateur. Un seul mouvement est filmé à la fois : un événement simultané peut donc être manqué. Les taxis ne sont pas prolongés jusqu’au parking. Aucun changement au pipeline GPU ni gain de cadence revendiqué.


Preuves de ce lot : 18 tests ciblés/horloge (997 assertions), deux e2e Airport (66 assertions, zéro erreur CDP/GPU), TypeScript/Biome et 86 shaders passent. [Captures de jour et limites](progress/airport-motion/README.md#réalisateur-continu--28-novembre-2026). La suite globale intermédiaire a vu le témoin de départ avant sa correction et un timeout Lander ; les deux cas repassent ciblés, sans revendiquer une CI complète finale.


## Analyse du 28 novembre 2026 — observatoire aéroportuaire (proposition, non implémentée)

Périmètre : enrichir le mode existant, conserver ses douze modes caméra, météo réelle/jeu, horloge civile, fiche du vol, transitions et suivi engagé. L’état historique du 26 novembre en tête ne décrit pas les derniers gréements : les ajouts datés et le code font foi. Cette section propose les prochains lots, sans les déclarer livrés.

### Constats du code

- `game/airportnet.ts` possède déjà pistes, graphe de taxiways/taxilanes nommés, points d’attente, stands/gates et source cartographique. `airportfetch.ts` fournit ce réseau. Il ne contient pas les polygones des terminaux. La couverture varie : la mini-carte doit se dégrader vers les seules pistes, sans inventer une route au sol.
- `controller/traffic.ts` expose phase, train actuel/commandé, hauteur, vitesse, attitude, piste et provenance. `trafficConfig` estime volets, N1, inverseurs, spoilers et feux ; `trafficAnimation` amortit ces états pour les surfaces et émissions. Les seuils de phase/hauteur ne sont pas des commandes avion observées.
- `a320/effects.ts` décrit déjà condensation, vortex d’entrée moteur, fumée des pneus et spray. Les attaches et l’occlusion ont été travaillées. Avant d’ajouter un effet, vérifier son activation, sa visibilité et sa cohérence pour chaque représentation ; ne pas créer une seconde chaîne d’effets Airport.
- Le réalisateur engage déjà des séquences ; il ne dispose pas d’un journal commun des actions de configuration et des événements. Les listes et fiches ne remplacent pas une chronologie.

### AV1 — Plan d’aéroport Canvas intégré au HUD

Petit instrument escamotable, ambre du sujet filmé, fond discret, traits hiérarchisés ; aucune décoration radar tournante. Pistes avec identifiants/seuils, taxiways nommés à zoom suffisant, points d’attente, stands ; silhouettes d’avions orientées et traînée courte au sol. Piste du vol sélectionné mise en évidence ; flèche/étiquette pour une finale hors cadre. Orientation nord par défaut, option axe de piste. Cliquer un avion utilise `airportFollow`, jamais une nouvelle autorité de sélection. Survol ou sélection affiche indicatif, phase, vitesse et hauteur ; zoom/panoramique et recentrage automatique seulement hors interaction utilisateur. Filtres arrivées/départs/sol/SIM, état de fraîcheur, crédit de la source.

Réutiliser les coordonnées locales WGS84 du réseau, conserver les altitudes dans leur contrat existant. Géométrie statique préparée et mise en cache par révision ; couche mobile séparée, résolution bornée avec le DPR, libellés désencombrés, rafraîchissement mobile indépendant du DOM. Terminals/aires : seulement après raccordement à une source existante vérifiée. Pas de requête cartographique dans la boucle de dessin. Alternative DOM accessible pour choisir les vols et utiliser TARS.

### AV2 — État présenté et journal d’événements communs (socle prioritaire)

Consolider les lecteurs existants : un état présenté par avion et par instant retardé, partagé par animation, effets, carte, fiche, réalisateur et radio. Journal borné avec identité de vol, type d’événement, temps accepté, provenance et confiance. Transitions persistantes et hystérésis : pas de faux toucher ni de notification répétée sur un relevé qui oscille. Initialiser un avion déjà configuré sans annoncer de faux déploiement. Pause, saut temporel et relecture doivent avoir une politique explicite de remise à zéro/rejeu.

Événements : descente, entrée en approche, configuration volets, commande/mouvement/verrouillage du train, arrondi, toucher principal puis nez, spoilers, inverseurs, décélération, sortie de piste, taxi, arrêt ; au départ pushback/taxi lorsqu’établis, attente, alignement, mise en puissance estimée, course, rotation, envol, rentrée du train et des volets, montée ; remise de gaz et décollage interrompu. Ne pas annoncer V1, autorisation ATC réelle ou freinage mesuré sans donnée correspondante. La radio actuelle reste une mise en scène.

Afficher une frise compacte limitée à l’événement présent et aux étapes utiles ; détails dépliables. Commande de train distincte de position actuelle et de verrouillage. Les informations déduites restent identifiables ; volets/N1/inverseurs actuels estimés, aucune prétention de télémétrie réelle. Anticipation depuis les observations futures disponibles dans le différé, bornée à leur couverture ; au-delà, estimation discrète, aucune promesse de séquence complète si la source manque.

### AV3 — Effets contextuels et détails de mouvement

Auditer d’abord les effets livrés sur A320, CRJ et Boeing, par conditions sèche/humide, proche/loin, vue Aile/Tour. Priorités proposées : fumée brève au vrai contact des roues, spray lié à l’eau de piste et au vent, condensation liée aux conditions/charge, souffle/miroitement thermique si le pipeline existant peut le recevoir proprement. Ni condensation permanente ni fumée systématique. Poussière seulement si surface et contexte connus.

Détails à examiner par gréement : rotation et braquage des roues, amortisseurs au toucher, dérotation du nez, volets/slats progressifs selon type, spoilers, inverseurs, flexion des ailes et allumage des feux. Certaines animations existent déjà : compléter les canaux manquants et leurs profils, ne pas les réimplémenter. Vérifier que les effets restent attachés, occultés par l’avion et le décor, sans flash au changement de LOD/sujet. Coûts à mesurer avant d’adopter un nouveau passage thermique ; aucun budget gagné supposé.

### AV4 — Réalisateur et son pilotés par les événements

Utiliser AV2 pour préparer le plan avant rotation/toucher et garder l’action lisible : ne pas couper pendant le contact, la rentrée du train ou le déploiement des inverseurs. Éviter le gros plan indisponible ou masqué ; sélectionner selon taille apparente, visibilité et terrain. Garder le mouvement complet engagé. Une action secondaire enrichit le cadrage sans multiplier les coupes.

Ambiance aéroport : distance et directivité des moteurs/inverseurs, contact pneus, roulement, pluie/vent ; mix radio qui laisse entendre les moments forts. Réutiliser l’audio spatial du trafic. Prévoir un mode spectateur calme et un mode spotter sans musique/annonces ajoutées.

### AV5 — Propositions complémentaires

- Relecture glissante d’un événement manqué pendant qu’un autre vol est suivi ; mémoire bornée, trafic/météo/horloge de relecture cohérents, indication claire du temps affiché. Plus complexe qu’un simple retour arrière de caméra.
- Liste des moments à venir avec niveau de confiance et possibilité de réserver le prochain sujet ; résoudre ainsi les événements simultanés sans casser la séquence engagée.
- Mode pédagogique optionnel expliquant l’action en une ligne, unités et vocabulaire adaptés ; aucune surcharge en mode cinéma.
- Favoris de points spotter, aéroports et filtres de types/compagnies ; retour à un point de vue personnel et mode photo propre.
- Météo sur les axes de piste : composante traversière, vent/rafales, visibilité et âge du METAR ; piste observée utilisée distincte d’une piste seulement suggérée par le vent.
- Qualité du flux : zone mal couverte, âge des observations, début/fin de reconstruction ; si un avion disparaît, transition propre plutôt qu’immobilisation prolongée inexpliquée.

### Ordre et critères proposés

1. AV2 + version minimale AV1 : même avion sélectionné sur carte, fiche et caméra ; train/volets cohérents au même instant.
2. AV3 : audit puis compléments des effets/gréements sur les familles livrées.
3. AV4 : plans et mix audio déclenchés par les actions communes.
4. AV5 : relecture et réservation des événements, puis personnalisation.

Preuves à produire lors de l’implémentation : séquences arrivée/départ par type représenté, conditions humide/sèche, vue éloignée et rapprochée ; absence de doubles événements aux lacunes et sauts temporels ; occlusion et attaches des effets ; carte cliquable sans gêner le HUD ni le tactile ; comportement sans réseau cartographique. Mesurer séparément coût CPU carte, ressources et coût GPU des nouveaux effets sur les machines cibles. Analyse de code seulement à ce stade : aucun test, capture de prototype, campagne ou gain de qualité/performance nouveau revendiqué.


### 28 novembre 21:31 UTC — AV1–AV3 livrés : carte, état présenté et effets coordonnés

- **AV1 implémenté** : `ui/airportmap.ts`, Canvas persistant à 10 Hz maximum et DPR ≤2, réseau réel existant + pistes de repli, points d’attente/stands, silhouettes, sujet ambre, trace récente et indicateur hors cadre ; zoom, déplacement, recentrage, filtre sol, repli (initial sur écran bas). Sélection via `airportFollow`, alternative accessible par les listes. Étiquettes désencombrées et espace réservé entre carte et fiche ; télémétrie avant journal, détails scrollables. Géométrie mise en cache à changement du réseau/code. Les terminaux/polygones et une orientation suivant l’axe ne sont pas ajoutés.
- **AV2 implémenté** : `trafficPresentation` prépare tous les avions au temps retardé dessiné ; lecteurs de gréement, effets, son, fiche et télémétrie TARS réutilisent la configuration. `traffic/events.ts` conserve 12 événements estimés par avion, trois visibles : phases stabilisées 0,6 s, rotation, envol, toucher stabilisé 0,2 s, abaissement du nez, train commandé/arrivé, volets en mouvement/en position, spoilers, inverseurs, remise de gaz/décollage interrompu. Initialisation silencieuse, absence de doublon au même instant, remise à zéro au retour temporel ou lacune >20 s. Un événement par trajet de volets, pas à chaque degré. Les effets réinitialisent leur mémoire de contact aux mêmes sauts.
- **AV3 amélioré** : positions d’actionneurs communes aux A320/FGAddon et aux attaches d’effets. Volets à vitesse estimée par famille (15/22/30/35 s pour un trajet complet), slats et inverseurs A320 mappés aux positions communes ; N1 et inverseurs progressifs également dans les effets/audio. Condensation calculée avec vitesse air, charge alaire de la famille et charge en virage ; spray avec vitesse sol et roues chargées uniquement. Pas de fumée de toucher au premier affichage d’un avion déjà roulant. Vitesse verticale des effets sur la normale WGS84. Attaches/occlusion existantes préservées ; aucune passe thermique ni nouvelle géométrie générale ajoutée.
- **Preuves** : 109 tests ciblés, 38 056 assertions, zéro échec ; trois scénarios e2e Airport passent (fichier complet : 76 assertions) : clic sur silhouette Canvas et suivi partagé, carte rendue/sujet cohérent, absence de chevauchement carte/fiche, quatre Boeing, douze modes caméra, replay départ SWR46K et arrivée BAW93DU avec un seul toucher et configuration partagée. Replays A320 représentatifs, type absent des relevés. Recontrôles ciblés après ajustements de présentation/horloge. TypeScript/Biome et 86 shaders passent. Rapports locaux `20261128-212724-MacBook-Pro-de-olivier` (complet), `20261128-212900-MacBook-Pro-de-olivier` (recontrôle arrivée/départ).
- **Limites** : configuration et événements estimés, pas des commandes ADS-B reçues ; charge/angles par profils visuels, pas données certifiées. Météo de surface utilisée pour l’humidité/pluie ; stockage d’eau sur la piste non ajouté. Pas de nouveau miroitement thermique, replay utilisateur, réservation de sujet ni nouveau montage réalisateur AV4/AV5. Aucun coût CPU/GPU mesuré ni certification de qualité/cadence globale revendiquée. Décor incomplet signalé sur certaines captures, hors de ce lot.


### 28 novembre — audit KLAX après six minutes observées

[Audit chiffré, données et replays](progress/airport-klax-2026-11-28/README.md) : relais enregistré 360,176 s (25 réponses), adsb.lol direct 300,303 s (21 réponses), 2 963 états distincts. Zone commune 45 km : médiane 11 cibles au sol par réponse du relais contre 34 en direct. Âge médian au sol : 41,9 s contre 5,9 s. Le relais n’a fourni ni type ni immatriculation et a manqué les points au sol d’UAL1962 ; trace focalisée interrogée séparément, sans récupération du début manqué.

Replays sur `3f60ff0c` : départ UAL1962, données directes/relais, arrivée VIR7B. Intervalle sol→air UAL1962 de 15,785 s ; reconstructeur spécifique rejeté par sa garde d’accélération (5,817 m/s² pour une limite de 4). Fit général : 70,67 m d’écart au premier relevé en vol, −10,05 m MSL, +4,77 kt de vitesse sol ; alignement latéral du rendu bon sur les deux points contrôlés. L’heure réelle de rotation n’est pas connue dans l’intervalle source.

Défauts confirmés : marqueur `baro` absent des traces OpenSky (35,805 m de différence de datum à KLAX) ; catégorie C2 de B07 rendue par défaut en A320 ; indicateurs de qualité du point final DAL1647 (NACp/NACv/SIL=0) perdus par normalisation ; libellé `observed` appliqué à certains fits et non à des positions exactes. Audit seulement : aucun correctif produit ni garantie de perfection ; priorités et limites dans le rapport. L’e2e passe en tant qu’outil d’enregistrement, pas comme validation des trajectoires.

## Audit synchronisé KLAX — 29 novembre 2026

[602,866 secondes en jeu, 61 captures et toutes les couches enregistrées](progress/klax-live-10min/README.md). Relief/satellite réels, historique constitué, différé par défaut porté à 120 s. 294 identités présentées, 4 718 états reçus distincts ; sonde opt-in `airport.audit()` à 1 Hz, bornée et drainante.

Défauts confirmés : repli sur un point au sol futur lorsque la fenêtre de fit ne couvre plus le temps retardé (AAL1110 ~16 km) ; départ UAE9GR suivi en continu mais phase landing transitoire ; sorties du sol à vitesse incompatible sur EJM34/DAL1897 lorsque les gardes rejettent la reconstruction dédiée. Provenance observed insuffisante ; catégories C2 encore présentes. Physique non corrigée dans ce lot. Priorités et cas reproductibles dans le rapport.

E2E final 1/1, 22 tests ciblés, TypeScript/Biome/inventaire passent. Captures nominales à 10 s, intervalle maximum mesuré 18,494 s ; 27/599 fenêtres satellite fines absentes temporairement pendant les déplacements. Pas de vérité terrain indépendante ni de coût GPU mesuré.

## Correctifs de reconstruction — 29 novembre 2026

La fenêtre du fit conserve désormais l'instant retardé et sa future borne (au plus un point après +60 s) ; le repli utilise `reportAt` au même instant, jamais l'arrêt futur par défaut. Un intervalle observé sol→air accélérant conserve une intention de départ et reste au sol sous 45 m/s pour les avions maillés ; ce seuil conservateur n'est pas une vitesse de rotation par modèle. La phase climb persiste à vario nul après takeoff/climb, mais une descente franche redevient approach. Les catégories de véhicules C sont exclues des avions ; les traces OpenSky portent leur datum barométrique. Les vitesses de rotation exactes et la preuve prolongée de tous les types restent ouvertes.

## Contre-vérification réelle après correctifs — 29 novembre 2026

[Capture intégrale et diagnostic](progress/klax-live-postfix-2026-11-29/README.md), commit `0e7f9fc1` : 604,058 s, 263 identités reçues = 259 avions présentés + 4 véhicules C2 exclus. Aucun avion reçu manquant. 602 instantanés, 118 839 enregistrements internes, 61 PNG, satellite/relief réels ; E2E 1/1 / 5 assertions, zéro erreur CDP.

Huit départs en file, aucun saut kilométrique détecté. Restent : AAL1021 (3 touchers, 2 faux retours en l’air ; cabré 11,19° à 41,21 m/s au sol), SKW5744 départ→approach/landing, AAL1459 rollout→takeoff ; sept relevés de trois départs dans la file arrivée. Le propriétaire commun de séquence/contact reste nécessaire. 23 alertes position/vitesse, 163 accélérations vectorielles >8 m/s² à dépister ; cinq maillages pour 89 types déclarés/inconnus, silhouettes génériques à remplacer progressivement.

Complétude vérifiée par ensembles d’identités ; métriques calibrées A/A et injection. Les axes rendus n’existent que pour les 259 derniers prélèvements de cette campagne (ajout de sonde à +344,04 s) : `viewPose` seul n’était pas ces axes. Télémétrie 1 Hz nominal (gap max 1,949 s), screenshots à 10 s nominal (intervalle max 19,744 s). Aucune vérité terrain indépendante ni promesse de vols parfaits. Physique inchangée pendant la campagne.

## Contacts et séquences stabilisés — 29 novembre 2026

[Lot et preuves](progress/airport-contact-fixes/README.md) : contact conservé sur une chronologie continue ; phase de départ gardée dans l'intervalle observé puis 60 s après le premier rapport air admissible ; arrivée au roulage prioritaire sur l'accélération instantanée ; climb/takeoff exclus de la file d'arrivées. Raccord vertical progressif selon le profil, rayon de taxi 6…30 m adapté à la vitesse. Ancien seuil abrupt réfuté par un saut de 16,21 m, corrigé avant validation (témoin à 0,01 m).

Replay avec disponibilité des rapports respectée (première présence à 1 Hz), 10 Hz : AAL1021 1 toucher/0 retour air/0° après dérotation, SKW5744 taxi→takeoff→climb, AAL1459 approach→landing→taxi. E2E 1/1, 9 assertions, satellite/relief réels ; 42 tests ciblés. Pas de nouvelle observation réelle prolongée ni de mesure du gain global de roulage/CPU/GPU. Profils estimés, séquences atypiques et données incertaines restent à étendre.


## Analyse et plan AAA — 2 décembre 2026 (Sam : « analyse complètement le airport view […] ce travail a été effectué par un agent pas très performant […] améliore Airport view, AAA »)

**Mode de travail : normal.** Sources :
- une carte du flux de données, du relais jusqu'à l'image, établie par un agent et revérifiée sur les points clés ;
- un film de référence en raster temps réel (e2e `airport-film`, EGLL, 180 s, kerr-mini) ;
- le premier rejeu 3D des avions de ligne (lot R0 ci-dessous).

### Constats

**Données.**
- **D1. Un avion peut disparaître en courte finale ou au roulage.** Un avion non entendu est abandonné après 120 s
  (`traffic/feed.ts` `FEED.keep`). C'est exactement le différé par défaut (`trafficDelay` 120 s), alors qu'un atterrissage
  reconstitué demande environ 60 s de plus après le dernier rapport.
- **D2. Un avion peut rester figé en l'air.** Le relais ressert une tuile périmée avec une heure neuve (`server/traffic.ts`), ce qui
  rafraîchit `heard` sur les doublons ; et l'extrapolation est bornée à 30 s. L'avion n'expire donc jamais.
- **D3. Des champs absents deviennent des zéros.** Une route absente devient 0 (nord), une vitesse verticale absente 0. Le lissage les
  prend pour des mesures : avions au sol tournés au nord, montées aplaties.
- **D4. Avec OpenSky (le secours), tout devient un A320.** Les catégories arrivent sous la forme `catN`, inconnue de `airframeOf`, et
  sans type : hélicoptères et véhicules au sol compris.
- **D5. Les traces readsb mêlent les références d'altitude.** Avant la première altitude géométrique, une altitude barométrique est
  prise pour géométrique.
- **D6. Le relais est saturé.** Une seule porte de 10 s vers adsb.lol pour tout le relais, des tuiles de rayon + 40 km. Mesuré dans le
  rejeu : **un rapport toutes les 30 s** pour l'avion filmé (8 en 210 s).
- **D7. Au lancement du mode, les deux premières minutes sont reconstituées.** L'historique part du lancement et l'instant dessiné est
  120 s en arrière. Observé : six avions passent ensemble de « reconstructed » à « observed » à 123 s.
- **D8. Des phases oscillent.** BAW344 cruise → landing → climb ; SHT5W taxi → takeoff → taxi (rejeu EGLL).
- **D9. Une remise de gaz n'est jamais refilmée.** `S.done` n'est jamais vidé.
- **D10. Les pistes sont associées en quatre endroits, avec des seuils différents** (`landing.ts`, `runway-phase.ts`,
  `airportview.ts`, `observed-motion.ts`), sur trois représentations de piste.

**Réalisateur.**
- **R1. Un départ aligné qui attend est filmé tout le temps de l'attente.** Dans le film de référence, ASA100 est filmé deux minutes
  à « 29 s » de son événement, en alternant Aile et Poursuite, sans couper vers un autre mouvement.
- **R2. La poursuite d'un avion à l'arrêt le voit à des centaines de mètres**, au lieu d'être juste derrière lui.
- **R3. Des caméras au sol sont mal placées** (dernière rangée de la planche) : au ras d'un relief lointain en pics blancs, ou derrière
  un bâtiment. Les places sont des constantes géométriques (tour à 520 m de l'axe et 42 m de haut, spotter à 1,7 m), sans vérifier la
  vue avant la coupe. Seul un masquage de plus de 2 s est corrigé, après coup.
- **R4. `cine/airport.ts` n'emploie rien de l'outillage commun** (`cine/follow.ts`) : ni fondus enchaînés entre plans mobiles, ni
  impulsions (le toucher ne secoue pas la caméra), ni profils de bruit, ni avance de cadrage. Il n'emploie pas non plus la profondeur de
  champ existante (`dof`) pour les longs foyers.
- **R5. Le répertoire de plans est court.** Il manque la finale de face au téléobjectif (l'effet de compression), le gros plan des
  roues au toucher, le travelling latéral (voiture caméra) au roulage et le plan large d'ensemble.

**Image et coût.**
- **I1. Livrées et maquettes.** La livrée existe en couleurs (51 compagnies), mais beaucoup d'indicatifs secondaires n'en avaient pas
  (SHT, RUK, KLC…). Surtout, tous les gros-porteurs sans maquette dédiée étaient dessinés comme des A320 agrandis (A330, A350, A380,
  787, 767, MD-11).
- **I2. Coût : 8,8 à 9,7 images/s par moments** (GPU 84 à 92 ms, kerr-mini, rejeu R0) pour une médiane de 24 images/s. Non encore
  décomposé.

### Lots

| Lot | Contenu | Preuve |
|---|---|---|
| **R0** | **Le rejeu 3D des avions de ligne** (demande de Sam : « chaque position brute/interpolée/reconstruite dans le visualiseur 3D ») : la sonde `trafficAudit` à 2 Hz, la couche `traffic` de l'échantillonneur, les traces `air:` (pose dessinée) et `fit:` (chemin interpolé) et les rapports bruts du rejeu ; dans le tableau de bord, l'avion filmé ou choisi suivi, ses trois couches et son état ; le texte pour un LLM | unitaire `flight-replay` ; rejeu réel EGLL (65 avions de ligne, 388 rapports) |
| AAA-1 | Données : D1 à D9 (rétention, tuile périmée, champs absents, types OpenSky, datum des traces, relais, historique au lancement, hystérésis des phases, remises de gaz) ; D10 : une seule association de piste | unitaires ; rejeu avant/après sur aéroport réel |
| AAA-2 | Réalisateur : R1 à R5 (départ qui attend, poursuite, places vérifiées avant la coupe, outillage commun et profondeur de champ, plans nouveaux) | film avant/après, planches, rejeu |
| AAA-3 | Image et coût : livrées, décomposition du coût du mode, puis correction | captures ; mesures sur kerr-mini |
| **AAA-UI** | **L'interface** (demande de Sam, 2 déc. : « améliore l'ui/ux de la vue airport view, fais la AAA, avec des toggles, une super manière de montrer les infos des vols, avions, leur status ») : bandeau télé du vol filmé, tableau des mouvements, étiquettes 3D, calques basculables ; et D10 | unitaires ; e2e `airport-ui` sur kerr-mini, captures |

### R0 — fait (2 déc. 12:41 UTC)

Ce qui est enregistré :
- **Sonde.** `trafficAudit` a une cadence réglable (`__bh.airport.audit(on, rateHz)`). `__bh.airport.brief()` donne un état léger : le
  centre, le plan, l'avion filmé, la file.
- **Échantillonneur** (`tests/flight/lib/sampler.ts`, champ `traffic`). Tant que la vue est active, pour chaque avion à moins de 45 km et
  sous 6 km de hauteur, ou en file :
  - le dernier rapport reçu (heure, position, au sol, barométrique, source) ;
  - la position du chemin interpolé à l'instant dessiné ;
  - la pose dessinée (phase, provenance, train, piste, atterrissage reconstitué) ;
  - le plan du réalisateur et l'avion filmé.

Le rejeu (`tests/flight/lib/replay.ts`) en tire :
- les traces `air:<id>` (pose dessinée) et `fit:<id>` (chemin interpolé), sans trous ;
- chaque rapport brut une seule fois, placé à son instant ;
- l'état de chaque avion : écart de l'interpolé au dessiné, avance du dernier rapport sur l'instant dessiné ;
- les moments : phases, provenances, toucher, envol, avion filmé, plans ;
- l'origine à l'aéroport ;
- une section « Airliners » dans le texte.

Le visualiseur (`scripts/dashboard/ui/replay.ts`) suit l'avion filmé (ou un avion choisi, ou tous) et montre ses trois couches. Les
autres avions sont estompés.

Preuves :
- **unitaire** `flight-replay` 5/5 ;
- **observé** : l'e2e `airport-film` à EGLL sur kerr-mini, avec le préchargement du télémètre : 398 échantillons, 65 avions de ligne, 388
  rapports, 79 événements. Capture `docs/progress/airport-aaa/r0-replay-egll-swr3ct.jpg`.

Limites :
- la télémétrie ne s'enregistre qu'avec le préchargement (`--preload ./tests/e2e/lib/preload.ts`) ;
- 19,5 Mo pour 3 min 40 à Heathrow ;
- un rapport au sol n'a pas d'altitude : il est dessiné à la hauteur interpolée.


### AAA-1, AAA-2 et la flotte diverse — faits (2 déc. 13:38 UTC)

**Données (AAA-1).**
- **D1** : un avion est gardé jusqu'au différé plus 120 s après son dernier rapport (`keepFor`).
- **D2** : une tuile resservie périmée ne garde plus ses avions.
- **D3** : une route ou une vitesse verticale absentes sont marquées par le relais (`noTrk`, `noVs`) et déduites du rapport précédent.
- **D4** : les catégories OpenSky sont converties en catégories ADS-B (`openSkyCategory`).
- **D5** : les altitudes barométriques d'une trace sont marquées comme telles avant la première géométrique.
- **D6** : la tuile du relais vit 10 s au lieu de 15, et la vue Aéroport interroge toutes les 10 s. Un intervalle de 15 s sur une
  tuile de 15 s donnait un rapport sur deux périmé.
- **D7** :
  - le relais garde 5 min de rapports par tuile et les donne à la première requête d'une page (`since`) ;
  - les traces des avions en file sont demandées une à une, sans jamais attendre la porte des tuiles ;
  - un avion n'est plus dessiné plus de 20 s avant son premier rapport (`BACK_MAX`).
- **D8** : il suffisait de corriger D7 (la reconstitution vers l'arrière inventait les phases).
- **D9** : un avion filmé peut être refilmé deux minutes plus tard (remise de gaz, second mouvement).

**Réalisateur (AAA-2).**
- **R1** : coupe vers un autre mouvement pendant l'attente du sujet.
- **R2** : la poursuite était correcte (œil à 112 m en médiane) ; le plan trop lointain était l'alignement.
- **R3** : les caméras au sol sont rehaussées à 3–4 m. Leur place est essayée contre le relief avant la coupe et décalée le long de la
  piste si elle est masquée. L'évitement ne fait plus de va-et-vient, et un départ dans les nuages termine sa séquence.
- **R4** : soubresaut au toucher, espace devant les avions rapides, profondeur de champ sur les longs foyers au sol.
- **R5** : quatre plans nouveaux (De face, Train principal, Voiture caméra, Plan large).
- **Demande de Sam**, « vues générales avec plusieurs avions, vie de l'aéroport » : quatre plans d'ensemble (Panorama, Finales en file,
  Aire de trafic, Point d'attente), cadrés sur les avions qui entrent dans le champ (`framedTogether`).

**Flotte diverse** (demande de Sam).
- Les biréacteurs gros-porteurs sont dessinés en 777, les quadriréacteurs en 747, le 757 en 737, chacun à sa longueur.
- La table des livrées passe de 51 à 96 compagnies, plus 19 indicatifs rattachés à leur marque.

**Preuves.**
- **Unitaires** : `traffic-data` 7, `airport-view` 21, `flight-replay` 5, `traffic-livery` 8, plus les tests trafic.
- **Films en raster temps réel sur kerr-mini, avec le rejeu 3D** :

  | Film | Rapports, intervalle médian (9ᵉ décile) | Images/s |
  |---|---|---|
  | EGLL, référence (pluie) | 30 s | 22 |
  | EGLL, après AAA-1 | 20 s (42 s) | — |
  | KATL, final, ciel clair, 300 s | 20,1 s (30,2 s), sur 1 639 intervalles | 26,8 (médiane 30, 10ᵉ centile 24, minimum 18 ; image par seconde de la télémétrie) |

- **KATL** : 4 vols filmés de bout en bout, 14 plans différents, 83 coupes dont 5 à moins de 2,5 s. 122 avions de ligne : 48 dessinés
  en A320 (la vraie famille A320), 37 en CRJ, 31 en 737, 5 en 777, 1 en 747. 81 avec leur livrée.
- **Planches** : `docs/progress/airport-aaa/avant-egll-planche.jpg`, `pendant-egll-pluie-planche.jpg`, `apres-katl-planche.jpg`.

**Ce qui reste.**
- **Des arbres sur l'aérodrome**, devant les caméras au sol. Les cellules de forêt J8-8b n'excluent pas le contour de l'aérodrome
  (`forest-exclusions.ts`). Corriger demande d'invalider leur cache et peut-être les zones hors ligne : **décision de Sam**. Recommandé :
  une bande sans arbres d'au moins 150 m de chaque côté de l'axe des pistes (la bande de piste réglementaire), pour les arbres seulement.
- **Des arbres lointains détourés de blanc** au ras du sol (pluie, crépuscule, et aussi ciel clair) : domaine du rendu, non traité.
- **Un ciel noir** sur une image du film KATL, probablement la première image d'un plan : non diagnostiqué.
- **Les intervalles de rapport restent de 20 s** : la porte globale de 10 s vers adsb.lol est partagée par toutes les tuiles. Il
  faudrait une clé adsb.lol ou un autre fournisseur (décision de Sam, payant ou non).
- **Le démarrage à froid** reste maigre sur un relais neuf (celui de kerr-mini) ; le relais de production garde l'historique de ses
  tuiles.
- ~~**D10** (une seule association de piste) n'est pas faite.~~ Faite le 2 déc. (ci-dessous).
- **Coût de la profondeur de champ** : non isolé.

### AAA-UI et D10 — faits (2 déc. 2026, voir l'horodatage du commit)

**D10, une seule association de piste et un seul sens par mouvement** (demande de Sam : « fais-le maintenant »).
- **Cause du cas observé.** DAL2691, à KATL, était une **arrivée** entendue pour la première fois en roulant sur la piste. Dessiné
  jusqu'à 20 s avant ce premier rapport (`BACK_MAX`), il était porté en arrière à la vitesse du rapport. Le traceur de phase l'a
  lu comme une course au décollage, et la vue l'a classé en départ. La séquence a gardé ce sens : la course a été filmée en Rotation
  puis en Montée initiale.
- **Corrections.**
  - Chaque avion porte la piste que lui donne le propriétaire du placement (`traffic/runway-phase.ts`, champ `runway.way`). La vue
    n'essaie que cette piste-là (`waysFor` : même sens, seuil le plus proche à moins de 400 m) ; aucune piste pour un avion placé sur
    un autre aéroport. Elle reprend sa propre géométrie seulement quand le propriétaire n'en donne aucune : finale au-delà de 15 km ou
    de 1 200 m de haut, départ aligné à l'arrêt.
  - Un avion dessiné avant son premier rapport (`unheard`) n'entre dans aucune file tant que son mouvement n'a pas été entendu.
  - Une séquence dont le sujet est vu dans l'autre sens pendant 2 s (`FLIP`) change d'étiquette, avec les compteurs de ce sens. Les
    plans suivants prennent le bon répertoire.
  - Ce changement n'a lieu **que sur une preuve en l'air** : une descente en finale pour devenir une arrivée, une montée pour devenir
    un départ ; jamais au sol. La première version changeait aussi au sol. Sam l'a vu sur l'e2e : DAL1004, un départ (« holding short
    08R, ready for departure »), était lu un instant comme un atterrissage pendant sa course au décollage. Il a été rebasculé en
    arrivée, et le bandeau a affiché « FINAL · TOUCHDOWN 0:00 » pendant toute sa montée.
  - Le bandeau ne garde plus « FINALE 0:00 » quand une arrivée est encore en l'air après son heure de toucher : il affiche « EN L'AIR »,
    sans compte à rebours.
  - Un départ qui avance au pas sur la piste, sans être encore dans sa phase de décollage, reste « ALIGNÉ », sans « rotation dans
    0:49 » inventé.
  - Une arrivée au sol suppose un toucher **vu** (`touchedDown`), c'est-à-dire une trajectoire dessinée passant de l'air au sol. Avant,
    un avion dessiné d'abord au sol recevait un `sinceTd` compté depuis sa première image. Le même DAL1004, en roulage vers son
    alignement, figurait ainsi au tableau comme une arrivée « VACATING −0:28 ».
  - **Reste ouvert** : la pose de DAL1004 elle-même, à 88 m/s et 0 m de hauteur pendant une minute, non diagnostiquée (la télémétrie
    de ce run n'avait pas la couche trafic).
- **Preuve.** Quatre tests unitaires dans `airport-view` (dont DAL1004 au sol, jamais rebasculé) : la piste du propriétaire plutôt que la voisine parallèle à 230 m, aucun
  mouvement pour un avion non entendu, le changement d'étiquette en finale après 2 s et pas avant, et DAL1004 jamais rebasculé au sol. L'e2e `airport-ui` compte les changements de
  sens pendant 90 s (résultat dans le journal).

**L'interface, refaite comme un habillage de retransmission** (`ui/airportui.ts`, `ui/airportui.css`, `ui/airportstatus.ts`,
`traffic/airlines.ts`, étiquettes dans `ui/overlay.ts`).
- **Identité de l'aéroport**, en haut à gauche : son code, son nom, « EN DIRECT » suivi du différé du trafic, l'heure locale de
  l'instant montré (heure réelle moins le différé), et une puce météo (symbole, vent, température, visibilité) qui ouvre le calque
  météo.
- **Calques basculables**, en haut à droite, mémorisés dans le navigateur : Vol, Mouvements, Plan, Radio, Étiquettes, Météo,
  Réalisation, Bandes. Le bouton « Épuré » ne garde que l'image, le bandeau et le pupitre ; un second appui rend les calques d'avant.
- **Bandeau du vol filmé**, en bas à gauche, comme un tiers inférieur de télévision :
  - un liseré à la couleur de la compagnie ;
  - une puce de statut colorée (APPROCHE, FINALE, ATTERRI, DÉGAGEMENT, ALIGNÉ, DÉCOLLAGE, MONTÉE INITIALE) ;
  - le mouvement et sa piste, et la source des données (« ADS-B · âge du relevé », « RECONSTITUÉ » ou « SYNTHÉTIQUE ») ;
  - l'indicatif, puis la compagnie, l'avion en clair et l'immatriculation, et les marques d'un régional (« Delta Connection ») ;
  - un compte à rebours nommé (« TOUCHER DANS 0:17 », « ROTATION DANS », « POSÉ IL Y A ») ;
  - la frise des étapes du mouvement : approche, finale, toucher, freinage, dégagement ; ou alignement, roulage, rotation, montée ;
  - les trois chiffres principaux, puis le cap, la hauteur, la distance au seuil ou la position sur la piste, et le train ;
  - la configuration estimée, le journal des actions et les détails, repliés.
- **Tableau des mouvements**, en bas à droite, façon aérogare. Trois onglets avec leur nombre : arrivées, départs, autour de
  l'aéroport. Chaque ligne porte la couleur de la compagnie, l'indicatif, la compagnie et le type, la piste, une puce de statut et le
  compte à rebours. Le vol filmé est marqué « À L'ÉCRAN » ; cliquer une ligne suit son vol.
- **Étiquettes 3D au-dessus des avions**, dessinées par la surcouche existante et masquées derrière les bâtiments et le relief comme
  les étiquettes du trafic. Chaque plaque porte la couleur de la compagnie, l'indicatif, le type, le statut et le compte à rebours. Le
  vol filmé est cerclé d'ambre.
- **Les mêmes mots partout.** `ui/airportstatus.ts` (`movementStatus`) est pur : le bandeau, le tableau et les étiquettes lisent les
  mêmes statuts.
- **Noms en clair.** 122 compagnies, avec les marques des régionaux américains, et 73 types d’avions (`traffic/airlines.ts`).
- **Transition entre vols.** L'écran noir « PROCHAIN VOL » montre aussi la compagnie, l'avion en clair et un trait à la couleur de
  la compagnie.
- **Ce qui est vérifié** : les unitaires (`airport-status` 4, `airport-view` 25) et l'e2e `airport-ui` sur kerr-mini (journal).
  L'e2e `airport-experience`, mis à jour pour ouvrir le calque météo, n'a pas été relancé.
- **Non mesuré** : le coût par image des étiquettes, une vingtaine de plaques dessinées en 2D sur la surcouche, seulement quand elles
  changent.

### Les feux des avions sur leurs maquettes — 2 déc. 2026

**Demande de Sam** : « la lumière rouge des avions est sur le flanc gauche de la carlingue, pas en bout de l'aile gauche… make it
perfect pour tous les avions, sur toutes les vues ».

**Mesure.** Le nouveau test `tests/traffic-lights-mesh.test.ts` mesure chaque feu des sept maquettes (A320 du trafic, CRJ900, 737-800,
777-200, 777-300ER, 747-400, A320 détaillé) par sa distance au triangle le plus proche de la maquette dessinée. Il vérifie aussi que les
feux de navigation sont au bout de l'envergure. Avant correction, il trouvait :
- **CRJ900** :
  - feux de navigation 1,6 m sous le saumon, à la hauteur de l'emplanture, sans le dièdre. Vus de profil, ils tombaient sur le flanc du
    fuselage : c'est le défaut vu par Sam, sur le CRJ d'Endeavor dans l'e2e de KATL ;
  - feu de queue 2,3 m derrière le cône de queue ;
  - feux anticollision 1,1 à 1,5 m dans la cabine ou sous le ventre ;
  - points des voiles de condensation sous l'aile.
- **777-200 et 777-300ER** : feu de queue 1,4 m derrière le cône.
- **747-400** : feu de queue 2,5 m derrière le cône, feu anticollision supérieur 0,8 m dans la bosse.
- **A320 du trafic** : feu anticollision supérieur 0,46 m dans le fuselage, inférieur 0,18 m sous le ventre.

**Correction.** Les points sont recalés sur la géométrie : le bord d'attaque du saumon, la pointe du cône de queue, le dessus et le
dessous du fuselage (par un rayon vertical). Les 35 feux sont maintenant à moins de 16 cm de la peau. Les feux de navigation sont entre
93 et 100 % de la demi-envergure : rouge à gauche, vert à droite, dans leurs secteurs de visibilité réglementaires (110°, inchangés).
Les feux dessinés en 2D sur la surcouche et les lampes du GPU lisent les mêmes points, la correction vaut donc pour les deux et pour
toutes les vues.

**Ce que Sam voyait ensuite** (« la rouge est presque tout le temps sur le flanc… en fonction de la vue, les lampes changent de
position »).
- **Mesure dans le navigateur.** L'e2e `airport-lights` compare, à chaque plan, les lampes envoyées au GPU aux saumons de l'instance de
  maquette envoyée avec elles. Distance trouvée : **0,00 m**, le rouge au saumon gauche, le vert au droit. Les positions étaient donc
  justes.
- **Première cause, la principale : les secteurs vus du mauvais endroit.** Le rouge, le vert et le blanc de queue ne s'allument que dans
  leurs secteurs (110°, 110°, 140°), et ce secteur était calculé depuis `E.p0`, l'origine du repère de la vue. Dans la vue aéroport,
  l'œil en est décalé : `renderer` ajoute ce décalage aux maquettes et aux lampes, mesuré à environ 160 m (la caméra « train principal »
  à quelques mètres de l'avion, `|rel|` = 162 m). Les feux s'allumaient donc comme vus depuis ce point fixe, pas depuis la caméra. Un
  B752 aligné, filmé de face, n'avait ni rouge ni vert. Selon la vue, le rouge manquait là où il fallait et apparaissait du mauvais
  côté. Correction : secteurs, distance et sons calculés dans le repère de la caméra avec le même œil que le dessin (`viewEye` dans
  `main.ts`, paramètre `eye` de `trafficOverlay` et `trafficSounds`). Les sons des avions étaient eux aussi placés depuis ce point.
- **Seconde cause : l'occultation.** Le shader des lampes (`traffic-lights.wgsl`) cachait une lampe dès qu'une surface était 8 cm plus près
  qu'elle. Or un feu de saumon est posé sur le bord d'attaque arrondi de sa propre aile, et la profondeur est lue à résolution réduite :
  selon l'angle, sa propre aile le cachait. De face, ni le rouge ni le vert ne s'affichaient. Selon la vue, l'un apparaissait et pas
  l'autre.
- **Ce qui est normal.** Vu de profil, le saumon de l'aile proche se projette devant le flanc du fuselage, et son feu aussi. Sur la
  capture du B739 de profil, le vert est exactement à la base du winglet. Les feux blancs aux saumons sont les flashs anticollision (et,
  sur les Boeing, les feux de position arrière) : ils sont réels.
- **Correction de l'occultation.** Une lampe n'est cachée que par une surface plus proche d'au moins 0,6 m, ou de 0,4 % de la distance au-delà de
  150 m. Le fuselage et l'autre aile la cachent toujours, sa propre peau jamais.

**Preuves.**
- Le test des feux sur les maquettes ; il aurait échoué avant la correction (sept écarts).
- La mesure lampes / maquette dans l'e2e `airport-lights` (journal).
- Un e2e de nuit, `airport-lights` (Atlanta, la nuit donnée par la date du jeu) : six plans proches en tour, dans le journal.


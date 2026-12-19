# La documentation du projet — la carte

Ce dossier contient plus de 110 documents et plusieurs sous-dossiers. Cette page dit **où lire quoi selon la
tâche**, la nature de chaque document (manuel du joueur, référence du code, guide de test, plan, analyse, journal)
et **quel document mettre à jour quand le code change**. Elle s'adresse à Sam et aux agents (Claude, Codex…).

Règle générale : **le code fait foi.** Une référence (`BH-API.md`, `GRAPHICS-PIPELINE.md`, les fiches `systemes/`,
`VOL-AVIONS.md`, `VOL-VAISSEAUX.md`) décrit le code à sa date ; un plan décrit une intention à sa date ; une analyse ou un
audit est un constat daté. En cas de désaccord, vérifier dans le code et corriger la référence.

*Mise à jour : 6 novembre 2026.*

---

## 1. Par où commencer, selon la tâche

| Je dois… | Lire d'abord | Puis |
|---|---|---|
| Commencer une session (toute tâche) | [CLAUDE.md](../CLAUDE.md), les dernières entrées de [progress-to-destination.md](../progress-to-destination.md) | [ANALYSE-STRATEGIE-RENDU-2026-11-03.md](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) §1, §20 et la section utile |
| Vérifier formellement l'UI, les systèmes, les réglages ou classer les tests/E2E | [VERIFICATION-FORMELLE.md](VERIFICATION-FORMELLE.md), puis [PLAN-VERIFICATION-REELLE.md](PLAN-VERIFICATION-REELLE.md) (ce qui prouve vraiment : l'explorateur sur le vrai code) | `tests/verify/`, `src/verify/`, `src/ui/graph/`, `src/sim/graph/` |
| Toucher au rendu, au chargement, à la compilation | [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) | [systemes/02-pipeline-rendu.md](systemes/02-pipeline-rendu.md), [PLAN-REFRACTION-HORIZONS.md](PLAN-REFRACTION-HORIZONS.md), [PERFORMANCE.md](PERFORMANCE.md) |
| **Apprendre à piloter** (humain ou LLM) | les cours illustrés [apprendre-avions.html](apprendre-avions.html), [apprendre-vaisseaux.html](apprendre-vaisseaux.html) et [apprendre-drones.html](apprendre-drones.html) | leur texte de référence : la partie I de [VOL-AVIONS.md](VOL-AVIONS.md), de [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md) et de [VOL-DRONES.md](VOL-DRONES.md) |
| Comprendre comment volent les avions (F-35, A320, trafic) et leurs systèmes | [VOL-AVIONS.md](VOL-AVIONS.md) | [F35.md](F35.md) (manuel), [PLAN-A320.md](PLAN-A320.md), [PLAN-A320-VOL-AAA.md](PLAN-A320-VOL-AAA.md) (vol, autopilote, poste, roue, assistances — 26 nov. 2026), [aviation/](aviation/fr/f35.md) ; le mode Aéroport (trafic réel filmé) : [PLAN-AEROPORT-AAA.md](PLAN-AEROPORT-AAA.md), [audit KLAX du 28 novembre : données et replays](progress/airport-klax-2026-11-28/README.md), [audit synchronisé dix minutes, satellite/relief, 29 novembre](progress/klax-live-10min/README.md), [vérification des premiers correctifs](progress/airport-fixes-2026-11-29/result.html), [nouvelle capture intégrale après correctifs : 259 avions, contacts et phases à corriger](progress/klax-live-postfix-2026-11-29/README.md), [correctifs contact/séquences et replays causaux](progress/airport-contact-fixes/README.md) |
| Comprendre comment volent les vaisseaux (Ranger, Lander, Endurance) | [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md) | [VAISSEAUX.md](VAISSEAUX.md) (manuel), [systemes/04](systemes/04-vol-commandes-camera.md), [05](systemes/05-pilote-autopilotes-atmosphere.md), [06](systemes/06-planification-trajectoires.md) |
| Piloter un drone (FPV, whoop, longue portée, drone photo) — plan du 10 déc. 2026, DS0 à DS9 faits — le FPV 5″, le tiny whoop, le cinewhoop, le 7″ longue portée et deux drones photo (`src/drone/`) | [VOL-DRONES.md](VOL-DRONES.md) (le cours et la référence), [PLAN-DRONE-SIM-AAA.md](PLAN-DRONE-SIM-AAA.md) | [la recherche sourcée](analyse-drone-sim/RECHERCHE-SIMULATEURS-2026-12-10.md) (concurrents, Betaflight, physique, radios, validation) ; [les constantes du 5″, sourcées ligne par ligne](analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md) (moteur, hélice, batterie, inerties, traînées, VRS, effet de sol ; le préréglage `src/drone/presets.ts` y renvoie) ; [le banc de DS1 contre le SITL de Betaflight](analyse-drone-sim/BANC-SITL-DS1-2026-12-10.md) (le contrôleur de vol porté au bit près, en boucle fermée face au firmware, le levier 1–8 kHz) ; [le gyro bruité et les vibrations du châssis, sourcés](analyse-drone-sim/CAPTEURS-2026-12-10.md) (fiches des capteurs, réglages de Betaflight, un journal blackbox public mesuré ; `src/drone/sensors.ts` y renvoie) ; [l'air de DS5, sourcé](analyse-drone-sim/AIR-DS5-SOURCES-2026-12-11.md) (recherche seule : VRS de Johnson, pertes mesurées par la NASA, un 5″ en soufflerie, effet de sol, traînée des rotors, Dryden ; ce qui reste à mesurer) ; [les constantes du whoop, du cinewhoop et du 7″](analyse-drone-sim/CONSTANTES-DS8-2026-12-11.md) (bancs de moteurs et d'hélices, batteries mesurées, le conduit, les réglages publiés, l'OSD de retour ; §11 ce que le jeu a retenu) ; [les constantes des drones photo 250 g et 720 g](analyse-drone-sim/CONSTANTES-PHOTO-2026-12-11.md) (fiches, hélices de substitution UIUC, et les lois de vol relevées en agrégats sur les 104 vols de l'Air 3S de Sam : plafonds par mode, manches → vitesses, freinages, puissance, batterie) ; le drone rejoué du SIG : [PLAN-DRONE-AAA.md](PLAN-DRONE-AAA.md) (branche `sig-drone`) |
| Écrire ou lancer un e2e | [E2E.md](E2E.md) | [E2E-VOLS.md](E2E-VOLS.md) (vols, temps, attentes, échecs fréquents), [BH-API.md](BH-API.md), [E2E-CATALOGUE.md](E2E-CATALOGUE.md) |
| Piloter la page depuis un test ou la console | [BH-API.md](BH-API.md) | [E2E-VOLS.md](E2E-VOLS.md) §2 (les recettes), [GAME-TOOLS.md](GAME-TOOLS.md) |
| Lancer sur le Mac mini | [REMOTE-TESTS.md](REMOTE-TESTS.md) | skill `remote-e2e`, [THERMAL.md](THERMAL.md) |
| Régler la qualité selon la machine et le lieu, anticiper les compilations, mesurer les attentes | [PLAN-REGLAGES-MACHINES.md](PLAN-REGLAGES-MACHINES.md) | [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) §5, §7, §8, [WEBGPU-MATERIELS.md](WEBGPU-MATERIELS.md), [VIDEOS-PROMO.md](VIDEOS-PROMO.md) §8 |
| Mesurer des performances | [PERFORMANCE.md](PERFORMANCE.md), [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) §10 | [THERMAL.md](THERMAL.md), [perf/](perf/audit-plan.md), [benchmark-analyse/](benchmark-analyse/README.md) |
| Campagne d'autopilotes | [FLIGHTLAB.md](FLIGHTLAB.md) | [CAMPAGNE-AUTOPILOTES-2026-10-07.md](CAMPAGNE-AUTOPILOTES-2026-10-07.md) |
| Le rendu vidéo du joueur (rendu hors ligne, Studio, paliers de qualité, prise rejouée) | [PLAN-RENDU-VIDEO-AAA.md](PLAN-RENDU-VIDEO-AAA.md) | `src/renderdialog.ts`, `src/video.ts`, `src/take.ts`, [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) §5.1, [VIDEOS-PROMO.md](VIDEOS-PROMO.md) |
| Le visualiseur SIG (WMS, WMTS, XYZ, KML en caméra libre ; proxy `/gis-proxy`) | [PLAN-GIS-VIEWER-AAA.md](PLAN-GIS-VIEWER-AAA.md) (§9 : l'avancement) | `src/gis/*`, `src/ui/gis-panel.ts`, `server/gis-proxy.ts`, [BH-API.md](BH-API.md) `__bh.gis`, [TARS.md](TARS.md) (outil `gis`) |
| Faire des vidéos promotionnelles (clips par thème, bande-annonce), filmer n'importe quel e2e | [VIDEOS-PROMO.md](VIDEOS-PROMO.md) (réglages, lancement, sorties), [PLAN-VIDEOS-PROMO.md](PLAN-VIDEOS-PROMO.md) | le réalisateur des e2e `tests/e2e/lib/director.ts`, `lib/page-film.ts`, [E2E.md](E2E.md) (filmer un vol, le tableau de bord) |
| Toucher à la Terre, au relief, aux tuiles | [systemes/03-univers-ephemerides.md](systemes/03-univers-ephemerides.md), CLAUDE.md « The Earth is WGS84 » | [ANALYSE-IGN-LIDAR.md](ANALYSE-IGN-LIDAR.md), [DATA-SOURCES-MONDE.md](DATA-SOURCES-MONDE.md), [FORETS-BATIMENTS-WORLDWIDE.md](FORETS-BATIMENTS-WORLDWIDE.md), [PLAN-LUXEMBOURG-AAA.md](PLAN-LUXEMBOURG-AAA.md) |
| Vérifier le Canigou depuis Marseille et calculer son alignement solaire | [progress/canigou-marseille/README.md](progress/canigou-marseille/README.md) (constat daté, calculs et captures ; silhouette non reproduite) | `scripts/media/canigou-marseille.e2e.test.ts`, `tests/e2e/lib/canigou-marseille.ts` |
| Améliorer les ponts et les routes, leur continuité et leurs supports | [PLAN-PONT-ROUTES-AAA.md](PLAN-PONT-ROUTES-AAA.md) | [J8 §3 bis](PLAN-J8-BATIMENTS.md#3-bis-j8-rp--les-routes-et-les-ponts-aaa), [détails en vol bas](PLAN-DETAILS-VOL-BAS-FABLEFLIGHT.md), [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) ; plans historiques confrontés au code |
| Toucher à TARS | [TARS.md](TARS.md), [systemes/10-tars-agent.md](systemes/10-tars-agent.md) | [PLAN-TARS-AGENT.md](PLAN-TARS-AGENT.md) |
| Travailler sur le Lore & l'UX des chargements (« Univers paresseux ») | [lore/README.md](lore/README.md), [lore/BIBLE-NARRATIVE-LORE.md](lore/BIBLE-NARRATIVE-LORE.md) | [lore/ANALYSE-CHARGEMENTS-COHERENCE.md](lore/ANALYSE-CHARGEMENTS-COHERENCE.md), [lore/META-PLAN-LORE-PARFAIT.md](lore/META-PLAN-LORE-PARFAIT.md) (contesté le 15 déc.), [lore/CARTE-CHARGEMENTS.md](lore/CARTE-CHARGEMENTS.md) (chaque chargement, compilation et changement de shader classé invisible, visible, à l'aveugle ou injouable), [lore/PLAN-VERIFICATION-CHARGEMENTS.md](lore/PLAN-VERIFICATION-CHARGEMENTS.md) (vérification formelle des chargements, lots VC0–VC8, proposé) |
| Savoir ce qui est cassé | [PROBLEMES-A-REGLER.md](PROBLEMES-A-REGLER.md) (à jour), [l'audit du 10 nov.](audit-2026-11-10/README.md) (230 constats par domaine, à reproduire avant correction), [l'audit du 24 nov.](AUDIT-2026-11-24.md) (le code depuis `d5a28dea` : J9, ponts, Lagrange/JWST, OBC/Wisp), [ERRORS-TO-FIX.md](ERRORS-TO-FIX.md) (18 oct.) | les sections « Pièges et limites » de `systemes/`, « Limites » de VOL-AVIONS / VOL-VAISSEAUX |
| Déployer | [DEPLOY.md](DEPLOY.md) | [ASSETS.md](ASSETS.md) |
| Échanger avec le projet d'Alex | CLAUDE.md « Projet parallèle », [agent/](agent/) | [UNITY-SOLAR-SYSTEM.md](UNITY-SOLAR-SYSTEM.md) |

---

## 2. Les documents par nature

### 2.1 Règles et pilotage du projet (à la racine)

| Document | Rôle |
|---|---|
| [CLAUDE.md](../CLAUDE.md) | Règles permanentes : destination WebGPU AAA, journal, pipeline, Bun, WGS84, projet d'Alex, résultats montrés dans T3, carte de la doc |
| [AGENTS.md](../AGENTS.md) | Point d'entrée court pour tout agent : où sont les règles, les e2e, `__bh` |
| [README.md](../README.md) | Présentation, installation, liste des fonctions du jeu, liens vers les docs |
| [progress-to-destination.md](../progress-to-destination.md) | Journal obligatoire des avancées vers la destination (une entrée datée par lot) |
| `.claude/skills/e2e-campaign/SKILL.md`, `.claude/skills/remote-e2e/SKILL.md` | Les skills des agents : écrire/lancer des e2e, lancer à distance |

### 2.2 Manuels du joueur (ce que fait le jeu, côté joueur)

Anglais et français (`.fr.md`) quand les deux existent. Ils décrivent les touches, les écrans, les modes ; pas le code.

| Document | Sujet |
|---|---|
| [comment-jouer.html](comment-jouer.html), [decouvrir.html](decouvrir.html), [kerr.html](kerr.html) | Pages publiées avec le site ; vitrine KERR FR/EN et découverte détaillée actualisées le 6 décembre 2026 (SIG planétaire, observatoire, aéroports, Crew) |
| [F35.md](F35.md) / [F35.fr.md](F35.fr.md) | Le F-35B et le F-35C : touches, loi de vol, autopilote, radar, armes, porte-avions, école |
| [VAISSEAUX.md](VAISSEAUX.md) / [VAISSEAUX.fr.md](VAISSEAUX.fr.md) | Ranger, Lander, Endurance : assistance, touches, autopilotes, protections, école, missions |
| [CAMERA.md](CAMERA.md) / [CAMERA.fr.md](CAMERA.fr.md) | Caméra libre, voyages, vues autour de tout appareil |
| [MENUS.md](MENUS.md) / [MENUS.fr.md](MENUS.fr.md) | Intro, titre, lancement, pause, réglages |
| [NETWORK.md](NETWORK.md) / [NETWORK.fr.md](NETWORK.fr.md) | Jouer ensemble |
| [RADAR.md](RADAR.md) / [RADAR.fr.md](RADAR.fr.md) | Radar, image tactique, pistes |
| [SCANNER.md](SCANNER.md) / [SCANNER.fr.md](SCANNER.fr.md) | Le scanner (⇧@) : l'onde, le scan tenu, ses cinq modes, son bandeau, ses réglages, TARS |
| [HUD.md](HUD.md), [COCKPIT.md](COCKPIT.md), [HOTAS.md](HOTAS.md), [MAP.md](MAP.md) | HUD, cockpit interactif, manettes, carte 3D |
| [TARS.md](TARS.md), [AUDIO.md](AUDIO.md), [SOUND.md](SOUND.md) | Voix, musique, TARS ; son spatial et synthèse |
| [CREW.md](CREW.md) | La console équipage (`crew/`), son API `__crew` |
| [GAME-TOOLS.md](GAME-TOOLS.md) | Fenêtre des outils (F2), placement, date, sauvegardes, `__bh.game` |
| [aviation/](aviation/fr/f35.md) (en, fr) | Base de connaissances aviation de TARS (11 pages) |
| [spatial/](spatial/fr/orbits.md) (en, fr) | Base de connaissances spatiale de TARS (orbites, manœuvres, rentrée, rendez-vous, relativité, pannes) |

### 2.3 Références du code (comment ça marche, à garder vraies)

| Document | Sujet | Mise à jour obligatoire quand… |
|---|---|---|
| [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) | Chaque passe, cible, profil, compilation, parcours joueur, mesures | une passe, un pipeline, une cible, une table, la cascade ou le chargement change (CLAUDE.md ; `bun scripts/pipeline-inventory.ts --check`) |
| [VERIFICATION-FORMELLE.md](VERIFICATION-FORMELLE.md) | Processus permanent de vérification formelle : graphes UI/Sim/Réglages/Actions, invariants, model-checkers, taxonomie E2E | un graphe, un invariant, un réglage, une surface UI, un automate système ou la taxonomie des tests change (`ui-graph --check`, `sim-graph --check`) |
| [PLAN-MENU-HAUT.md](PLAN-MENU-HAUT.md) | Plan daté (9 déc. 2026) : le menu du haut réorganisé d'après sa carte mesurée (e2e `topbar-map`, `topbar-states`) — décisions de Sam M1–M8, lots MH1–MH5 | un lot MH est fait, la barre ou ses états changent (remesurer, `tests/topbar-measured.test.ts`) |
| [PLAN-VERIFICATION-REELLE.md](PLAN-VERIFICATION-REELLE.md) | Plan daté (8 déc. 2026, terminé le 9 déc.) : audit des 16 piliers, machines déclarées, explorateur sur le vrai code, moniteur d'invariants, banc de mutation ; lots V0–V11, décisions D1–D3 ; écarts restants au cliquet | un lot V est fait, un invariant `src/verify/` ou la ligne de base `tests/verify/*-baseline.ts` change (`bun run check:explore`) |
| [BH-API.md](BH-API.md) | `__bh`, la poignée d'automatisation : chaque membre, ses unités | un membre de `__bh` est ajouté, retiré ou change de signature (`bh-api.e2e.test.ts`, `bun scripts/bh-api.ts --check`) |
| [VOL-AVIONS.md](VOL-AVIONS.md) | Partie I : le cours de pilotage des avions (12 leçons) ; partie II : modèles de vol, commandes, systèmes, définitions, limites, pilotage depuis `__bh` — version illustrée [apprendre-avions.html](apprendre-avions.html) | un modèle de vol, un système, une limite, un mode d'autopilote ou un outil de placement d'avion change |
| [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md) | Partie I : le cours de pilotage des vaisseaux (14 leçons) ; partie II : physique, commandes, autopilotes, systèmes, limites, pilotage depuis `__bh` — version illustrée [apprendre-vaisseaux.html](apprendre-vaisseaux.html) | idem pour les vaisseaux |
| [VOL-DRONES.md](VOL-DRONES.md) | Partie I : le cours de pilotage du drone (9 leçons : le prendre et l'armer, la radio et l'Acro, les chocs et la tortue, l'air, les réglages, le drone photo, les autres familles, les courses, les leçons en vol et le défi noté) — version illustrée [apprendre-drones.html](apprendre-drones.html) ; partie II : l'appareil, la physique, le contrôleur Betaflight, les commandes, l'OSD, les vues, `__bh.drone` et TARS, les limites (branche `drone-sim`, 10 déc. 2026) | idem pour le drone piloté |
| [systemes/](systemes/README.md) 01–11 | Une fiche par système (traceur, rendu, univers, commandes, pilote, trajectoires, modèles 3D, interface, jeu/audio/build, TARS, ajouts) — rédigées le 2 oct., complétées le 10 oct. | une refonte d'un système : corriger la fiche ou y signaler l'écart |
| [HORIZONS.md](HORIZONS.md), [GEANTES-GAZEUSES.md](GEANTES-GAZEUSES.md), [THIRD-PERSON-IMPLEMENTATION.md](THIRD-PERSON-IMPLEMENTATION.md) | Ombres longues du relief ; nuages et air des géantes ; exploration à pied | le système décrit change |
| [WEBGPU-MATERIELS.md](WEBGPU-MATERIELS.md) | Quels appareils jouent, avec quoi | un palier matériel ou un repli change |
| [DATA-SOURCES-MONDE.md](DATA-SOURCES-MONDE.md), [ASSETS.md](ASSETS.md) | Sources de données du monde ; assets, LFS, taille | une source ou un pack ajouté |
| [DEPLOY.md](DEPLOY.md) | Pages et serveur | la CI ou le déploiement change |

### 2.4 Tester et mesurer

| Document | Sujet |
|---|---|
| [E2E.md](E2E.md) | Le guide des e2e : le labo, lancer, écrire, les règles, la procédure de campagne, le dépannage, le tableau de bord |
| [E2E-VOLS.md](E2E-VOLS.md) | Les e2e qui volent : placer un appareil, temps (gel, pas, pause, accélération), attentes (compilation, tuiles), autopilotes, poussée, train ; les échecs fréquents relevés dans l'historique et leurs causes |
| [E2E-CATALOGUE.md](E2E-CATALOGUE.md) | Chaque fichier e2e : ce qu'il prouve, sa durée |
| [BH-API.md](BH-API.md) | (voir 2.3) |
| [REMOTE-TESTS.md](REMOTE-TESTS.md) | kerr-mini : `scripts/remote.ts`, files d'attente, résultats (kerr-pc retiré du parc le 16 déc. 2026) |
| [FLIGHTLAB.md](FLIGHTLAB.md) | Campagnes d'autopilotes notées (`scripts/flightlab.ts`) |
| `scripts/patch.ts` (outil, pas un document) | Modifications scriptées tout ou rien, tolérantes au reformatage de Biome : à utiliser plutôt qu'un remplacement Python (CLAUDE.md « Modifications scriptées ») |
| [PLAN-VIDEOS-PROMO.md](PLAN-VIDEOS-PROMO.md) | Plan daté (2 déc. 2026) : vidéos promotionnelles par le réalisateur des e2e, capture raster pas à pas en 24 i/s |
| [PLAN-RENDU-VIDEO-AAA.md](PLAN-RENDU-VIDEO-AAA.md) | Plan daté (4 déc. 2026, non commencé, mode normal) : le rendu vidéo du joueur (le « Studio ») — tout l'écran sauf l'UI, raster et traceur, chaque image complète (données, noyaux), le traceur convergé, des paliers de qualité, une bande d'état pour rejouer une partie, H.264 + son écrits dans le navigateur ; l'inventaire du rendu hors ligne et de l'outil promo, lots RV0–RV11 |
| [PLAN-GIS-VIEWER-AAA.md](PLAN-GIS-VIEWER-AAA.md) | Plan daté (5 déc. 2026, en cours, mode speed) : le jeu en visualiseur SIG 3D en caméra libre sans appareil — WMS/WMTS/XYZ, KML/KMZ, GeoJSON, objets 3D, bâtiments sélectionnables, hors ligne ; revue contradictoire (§8), décisions de Sam, lots G0–G7 ; G0 et G1 faits (§9) |
| [PLAN-GIS-LUNE-MARS-AAA.md](PLAN-GIS-LUNE-MARS-AAA.md) | Plan daté (6 déc. 2026, proposé) : contre-analyse de `sources_sig_lune_mars.md` (sondage réel + comparaison au fond natif), catalogue scientifique & missions Lune/Mars vérifié, audit du couplage Terre et lots LM0–LM6 pour la parité SIG complète sur Lune et Mars |
| [PLAN-REGLAGES-MACHINES.md](PLAN-REGLAGES-MACHINES.md) | Plan daté (4 déc. 2026, réorienté le 15 déc. : jouable partout, chantiers A → B + C → D ; A en cours) : les meilleurs réglages par machine et par environnement (banc de coût, sondes de qualité, votes de Sam, optimiseur, profils dans le jeu), compilations et chargements anticipés, carte des attentes, films promo au profil réel ; ses questions Q0–Q15. Son carnet [progress/reglages-machines/](progress/reglages-machines/README.md) : chaque session y note ce qu'elle voit d'utile au plan (CLAUDE.md, section temporaire) |
| [PLAN-CLOTURES-PISCINES-AAA.md](PLAN-CLOTURES-PISCINES-AAA.md) | Plan daté (19 déc. 2026, mode normal) : les murs, clôtures, haies, soutènements, remparts et piscines d'Overture « base » (OSM) près du sol — leur géométrie sur le sol de la scène, leurs matériaux et motifs dans la passe des maillages, l'eau des piscines ; lots CP0–CP4, suites CP5–CP6 (contact, couche lointaine, complément cadastre/LiDAR) |
| [PLAN-SCANNER-AAA.md](PLAN-SCANNER-AAA.md) | Plan daté (18 déc. 2026, mode speed) : le scanner du jeu né de la grille de l'étage 0 — ⇧@, l'onde et le scan tenu, cinq modes (structure, chargement, topographie, identification, espace), la roue, `__bh.scanner` et TARS ; lots SC0–SC9 |
| [VIDEOS-PROMO.md](VIDEOS-PROMO.md) | Guide (3 déc. 2026) : filmer le jeu — les films promo image par image et n'importe quel e2e en temps réel, leurs réglages de rendu (`PROMO_*`, HDR10), le lancement en ligne de commande et depuis le tableau de bord, ce qui sort |
| [IPAD-TESTS.md](IPAD-TESTS.md) | L'iPad branché au mini |
| [progress/reglages-machines/RAPPORT-IPAD-2026-12-10.md](progress/reglages-machines/RAPPORT-IPAD-2026-12-10.md) | Rapport daté (10 déc. 2026) : tout ce qui a été fait sur l'iPad, où on en est (0/17 atterrissages à KLAX, la page de Safari est la charge), la recherche sur WebGPU/jetsam/WebKit, les solutions classées et la suite |
| [progress/reglages-machines/ipad-runs.md](progress/reglages-machines/ipad-runs.md) | Registre des essais sur l'iPad (généré par `bun scripts/ipad-runs.ts --write`) : issues par test, chaque e2e avec son étape atteinte, sa mémoire, sa cause ; notes à la main dans `ipad-runs-notes.json` |
| [THERMAL.md](THERMAL.md) | Le service thermique : à vérifier avant toute mesure |
| [PERFORMANCE.md](PERFORMANCE.md) | Analyse de performance (27 sept., complétée), profileurs, Kerr Bench |
| [perf/](perf/audit-plan.md), [benchmark-analyse/](benchmark-analyse/README.md), `bench-result-externes/` | Mesures et analyses de bench datées |

### 2.5 Stratégie et analyses (constats datés)

| Document | Statut |
|---|---|
| [Contre-analyse des parcours joueur](analyse-parcours-joueur/CONTRE-ANALYSE.md), [inventaire du code](analyse-parcours-joueur/INVENTAIRE-CODE.md), [systèmes et preuves](analyse-parcours-joueur/SYSTEMES-ET-PREUVES.md), [recherches](analyse-parcours-joueur/RECHERCHES.md) | 5 décembre 2026. Lecture statique des scènes, missions, commandes et interfaces. Critères proposés pour vérifier les objectifs, la visibilité des phénomènes et le retour au poste. [Première analyse des parcours](analyse-parcours-joueur/README.md), [place de Lean](ANALYSE-LEAN-VERIFICATION-PARCOURS-2026-12-05.md). |
| [ANALYSE-ENTRELACEMENT-PERFORMANCES-2026-12-05.md](ANALYSE-ENTRELACEMENT-PERFORMANCES-2026-12-05.md), [synthèse interactive](progress/entrelacement-2026-12-05.html) | Analyse statique datée : une ligne sur deux, damier et reconstruction ; état réel des chemins raster/traceurs, essais J5 déjà menés, pistes de performance par scène et protocole de preuve ; aucun gain nouveau mesuré |
| [ANALYSE-PHARES-2026-12-19.md](ANALYSE-PHARES-2026-12-19.md) | **Les phares du monde (19 déc.)** : sources publiques comptées (Wikidata CC0 11 601, OSM ODbL 15 498 dont 2 160 à secteurs ; NGA/USCG, propriétaires exclus), ce que la chaîne des grues et la passe `traffic lamps` apportent, le feu exact (rythme, secteurs, portées d'Allard et réfractée), les pinceaux, les tours ; lots PH0–PH8 proposés, questions à Sam | analyse datée, rien d'implémenté |
| [ANALYSE-ORBITE-TRACEE-2026-12-15.md](ANALYSE-ORBITE-TRACEE-2026-12-15.md) | **L'orbite tracée (A4, 15 déc.)** : ce que la Terre vue de plus de 100 km dessine, ce que le raster sait déjà faire (aurores et canal des éclairs absents de ses noyaux, pièce de ±314 km, pas d'hystérésis à 100 km, pas de raster au-delà de 70°) ; base de la décision D12 ; lecture du code, coûts tirés de la matrice A2 | analyse datée |
| [ANALYSE-STRATEGIE-RENDU-2026-11-03.md](ANALYSE-STRATEGIE-RENDU-2026-11-03.md) | **Référence stratégique permanente** (décision de Sam du 3 nov.) ; [REFONTE-WEBGPU-2026-11-03.html](REFONTE-WEBGPU-2026-11-03.html) et [STRATEGIE-WEBGPU-AAA-LIBRAIRIES-2026-11-03.html](STRATEGIE-WEBGPU-AAA-LIBRAIRIES-2026-11-03.html) en sont des présentations |
| `ANALYSE-*.md` (chargement GPU, IGN/LiDAR, Paris, pipeline Terre, Terre photoréaliste, Terre raster 28 oct. et 2 nov., Terre Unreal) | Constats datés ; vérifier dans le code avant d'en reprendre un diagnostic |
| `CHALLENGE-*.md` | Contre-analyses d'une analyse ou d'un plan |
| [RECHERCHE-DONNEES-SCIENTIFIQUES-AAA-2026-11-03.md](RECHERCHE-DONNEES-SCIENTIFIQUES-AAA-2026-11-03.md) | Données scientifiques et géographiques candidates |
| [UNITY-SOLAR-SYSTEM.md](UNITY-SOLAR-SYSTEM.md) | Note pour un portage Unity (référence de pratiques, pas un chantier) |

### 2.6 Plans (`PLAN-*.md`)

Un plan décrit des phases et les décisions de Sam à sa date ; son en-tête ou sa section d'état dit ce qui est fait.
Les plans terminés restent comme historique des décisions. Avant de reprendre une phase, lire l'état en tête du plan et
`git log -- <fichiers du plan>`. Les plans en cours le 6 novembre 2026 : [PLAN-REFRACTION-HORIZONS](PLAN-REFRACTION-HORIZONS.md)
(et [C0](progress/refraction-horizons/C0.md)), [PLAN-NUIT-URBAINE](PLAN-NUIT-URBAINE.md),
[PLAN-AURORES-MAGNETOSPHERES](PLAN-AURORES-MAGNETOSPHERES.md), [PLAN-CAPTEURS-CAMERA-SECONDAIRE](PLAN-CAPTEURS-CAMERA-SECONDAIRE.md)
(rien d'implémenté), [PLAN-PLANETES-AAA](PLAN-PLANETES-AAA.md), [PLAN-AVIATION-AAA](PLAN-AVIATION-AAA.md),
[PLAN-IMAGE-VIPER11](PLAN-IMAGE-VIPER11.md), [PLAN-SERVICES-SERVEUR-AAA](PLAN-SERVICES-SERVEUR-AAA.md) et
[PLAN-LINUX-OBC](PLAN-LINUX-OBC.md) (l'ordinateur de bord Linux embarqué AAA, nov. 2026), [PLAN-DRONE-AAA](PLAN-DRONE-AAA.md)
(les vols, photos et scans d'un drone dans le SIG, avec l'atelier hors dépôt ; plan du 10 déc. 2026, branche `sig-drone`, rien
d'implémenté). Abandonné : PLAN-ELECTRON (pas de fichier). Les autres sont terminés ou absorbés ; leur état figure en tête.

### 2.7 Suivi, journaux, historique

| Document | Rôle |
|---|---|
| [TEST-PAUSE-MENU-SUSPENDU-2026-12-06.md](TEST-PAUSE-MENU-SUSPENDU-2026-12-06.md) | Un test Pause temporairement ignoré à la demande de Sam : cause, couverture perdue et réactivation ; second échec CI Crew et stabilisation du test d'envoi synchrone sans autre `skip` |
| [progress-to-destination.md](../progress-to-destination.md) | Journal de la destination (depuis le 3 nov.) |
| [AAA-PROGRESS.md](AAA-PROGRESS.md) | Suivi d'exécution AAA (oct.) |
| [progress/](progress/) | Dont [observation du trafic et reconstruction différée](progress/airport-motion/README.md) ; [avions de ligne, émissions et occlusion](progress/airliner-quality/README.md) ; une planche de captures par phase de plan (`progress/<plan>/`) |
| [progress/apprendre-a-voler-examens.md](progress/apprendre-a-voler-examens.md) | Les examens des cours de pilotage par des LLM élèves : la méthode (à refaire quand un cours change), les résultats, ce qui reste ouvert |
| [PROBLEMES-A-REGLER.md](PROBLEMES-A-REGLER.md), [ERRORS-TO-FIX.md](ERRORS-TO-FIX.md), [CORRECTIONS-DETAILS-SOL-VOL.md](CORRECTIONS-DETAILS-SOL-VOL.md), [BUG-IAU-RATE-LIBRATION.md](BUG-IAU-RATE-LIBRATION.md) | Problèmes ouverts et corrigés |
| [AUDIT-2026-11-24.md](AUDIT-2026-11-24.md) | **Audit du 24 novembre 2026** : le code écrit depuis `d5a28dea` (J9, ponts et routes, Lagrange/JWST, OBC et relais Wisp) — critiques, importants, règles du projet ; lecture du code, aucun e2e ; corrections lancées le jour même | analyse datée |
| [AUDIT-SEMAINE-2026-12-15.md](AUDIT-SEMAINE-2026-12-15.md) | **Audit de la semaine du 8 au 14 décembre 2026** (constat daté du 15 déc.) : qualité du code et cohérence des 172 commits — le vol par vent léger caché par les tests, `main` rouge 20 h, le banc de mutation, la forêt d'Edmunds, la carte des preuves ; contrôles statiques, deux tests de vol et une sonde relancés, aucun e2e |
| [audit-2026-11-10/](audit-2026-11-10/README.md) | **Audit total du 10 novembre 2026** : la synthèse, huit rapports par domaine (chargement, rendu, architecture, réseau, TARS, vol, plans, tests) et [les priorités](audit-2026-11-10/09-priorites-todo.md) ; constat daté, rien reproduit en jeu |
| [J0-CONTRAT.md](J0-CONTRAT.md), [progress/j0/](progress/j0/) | **J0** : le contrat d'acceptation (profil, palier 25 ms sur M1 Max, scène de référence Toulon-Hyères, mesures, ablations par poste, propriétaires) et ses fiches de mesure ; à relire avant tout lot qui prétend changer la cadence ou la qualité | ; [la boucle CPU par fonction, kerr-mini, 14 nov.](progress/j0/FICHE-CPU-kerr-mini-2026-11-14.md)
| [ANALYSE-MER-LITTORAL-VEGETATION-2026-11-10.md](ANALYSE-MER-LITTORAL-VEGETATION-2026-11-10.md), [progress/mer-vegetation/](progress/mer-vegetation/) | Analyse de web-ocean et BakedVoxelLighting (10 nov.) : ce que nous reprenons pour la mer, le littoral et la végétation, mesures comparées, captures ; plans touchés : PLAN-REFRACTION-HORIZONS §0.4, stratégie §23 |
| [PLAN-MER-WEBGPU.md](PLAN-MER-WEBGPU.md) | **La mer au niveau de web-ocean dans notre monde** (décision de Sam du 10 nov. : avant J1) : lots S0–S6 et le littoral L1–L3 (champ de houle côtier, déferlement), architecture (FFT, surface maillée, ombrage, écume, ciel reflété), mesures |
| [PLAN-VEGETATION-V2.md](PLAN-VEGETATION-V2.md), [progress/vegetation/](progress/vegetation/) | **Les arbres lointains en imposteurs ré-éclairables** (V2 de l'analyse du 10 nov., lancé le 11) : arbres modélisés procéduralement (V2a), cuisson hémi-octaédrique (V2b), dessin et au-delà de 6,25 km (V2c–V2e), contrats des vues |
| [PLAN-J1-OPAQUE-FORWARD.md](PLAN-J1-OPAQUE-FORWARD.md) | **J1, l'opaque terrestre en forward** (stratégie §15, « J1 suit la mer ») — **terminé le 12 nov.** : l'existant relevé dans le code, lots J1-0 à J1-7 (description de frame figée, sorties de surface — profondeur gardée, identité, mouvement —, bibliothèque de matériaux, forward du terrain, appareil dans la scène, export, bascule), contrats et questions à Sam, leçons |
| [PLAN-J2-PAGES-RECONSTRUCTION.md](PLAN-J2-PAGES-RECONSTRUCTION.md) | **J2, pages d'imagerie filtrables et reconstruction** (stratégie §15) — **plan du 12 nov., validé par Sam ; terminé le 13 nov.** (J2-0 → J2-8 ; [fiche J0 de sortie](progress/j0/FICHE-kerr-mini-2026-11-13-sortie.md)) ([fiche de référence J2-0](progress/j2/FICHE-J2-0-2026-11-12.md), [fiche J2-1](progress/j2/FICHE-J2-1-2026-11-12.md) — table de pages, tuile de la caméra, mips groupés, e2e `j2-page-camera`, [fiche J2-2](progress/j2/FICHE-J2-2-2026-11-12.md) — le sol de contact au monde quelle que soit la caméra, e2e `j2-contact-camera`, les pointes du fil principal localisées, [fiche « pointes »](progress/j2/FICHE-J2-pointes-2026-11-12.md) — le travail des tuiles borné à 2 ms par image (démarrages, halo, publication), [fiche J2-C](progress/j2/FICHE-J2-C-2026-11-13.md) — l'étude BC7, [fiche J2-5](progress/j2/FICHE-J2-5-2026-11-13.md) — la désocclusion, levier éteint sans gain mesuré, [fiche J2-3](progress/j2/FICHE-J2-3-2026-11-13.md) — le fondu de bord de l'imagerie à l'empreinte (`earthTiles.edgeFoot`), la fuite toujours nulle, les coutures par la géométrie, [progress/j2/](progress/j2/) : fuite, coutures, netteté par image, publication, points blancs — e2e `j2-probes`, `scripts/j2-fiche.ts`) : l'existant relevé (imagerie et relief d'`earth-tiles.ts` après T9, publication, invalidations, `shade`/`temporal`/`taau`/échelle, ce que J1 laisse), lots J2-0 à J2-8 (+ J2-C en option), la sortie en mesures, contrats, bibliothèques, risques, questions |
| [PLAN-J3-LUMIERE-COCKPIT.md](PLAN-J3-LUMIERE-COCKPIT.md), [progress/j3/](progress/j3/) | **J3, lumière, ombres et cockpit cohérents** (stratégie §15, après l'eau étagée et les tuiles — §24) — **plan proposé le 13 nov., mené selon ses recommandations** (§10 : J3-0 mesures, J3-1 la lumière commune, J3-2 l'air sur l'appareil, J3-3 les ombres par propriétaire) : l'existant, les lots J3-0…J3-R, la sortie en mesures, les questions ; ses fiches (réglages, âge des instruments, Paris, [matériaux des bâtiments](progress/j3/INVENTAIRE-MATERIAUX-BATIMENTS-2026-11-13.md), [meshoptimizer évalué pour J3-6](progress/j3/FICHE-J3-6-MESHOPT-2026-11-14.md)) | plan |
| [Formations météo](PLAN-NUAGES-AAA.md) · [panneau](progress/nuages-volumetriques/meteo-sur-mesure.png) · [vol M1 Max](progress/nuages-volumetriques/m1-flight-live.json) · [mini](progress/nuages-volumetriques/mini-flight-live.json) | Plan historique et captures du test `cloud-forms`. Contrat courant dans GRAPHICS-PIPELINE §5.1. | évolution des volumes |
| [PLAN-J4-VOLUMES.md](PLAN-J4-VOLUMES.md) | **J4, l'eau et les volumes à budgets propres** (stratégie §15, après J3) : les scènes de traversée de nuages et de météo lourde, le contrat des volumes (vent, confiance, saut du vide), les caches de lumière, la passe d'eau propre, la végétation lointaine ; état en tête, avancement au §10 | plan |
| [PLAN-J5-GENERALISATION.md](PLAN-J5-GENERALISATION.md) | **J5, la généralisation contrôlée, après une J4 hors budget** (stratégie §15) : les postes lourds mesurés, les arbitrages d'image chiffrés (petits arbres, MSAA de l'appareil, houle), le noyau des nuages découpé, les autres corps, la marche et les transitions, HDR/SDR/exports, le retrait des chemins redondants ; état en tête, avancement au §5 | plan |
| [PLAN-J6-PARCOURS.md](PLAN-J6-PARCOURS.md) | **J6, les parcours complets** (stratégie §19.13) : les neuf parcours de référence joués d'un bout à l'autre par un e2e chacun, leurs conditions assertées, ce qu'ils trouvent corrigé ; l'inventaire de ce qui est déjà couvert ; état en tête, avancement au §5 | plan |
| [PLAN-J7-FLUIDITE.md](PLAN-J7-FLUIDITE.md), [progress/j7/](progress/j7/) | **J7, la fluidité, le sol des approches, puis les 40 ms du mini** (écrit par la session d'analyse le 16 nov.) : la sonde des images bloquées, le détail du relief aplani sous les trouées d'approche (OIFK), la météo compilée avant son arrivée, le retour par F1, la santé (pastille, `gpu-startup`, bouton météo), le repos au sol, la fiche des plafonds du mini ; état en tête, avancement au §6 ; [la fiche des à-coups des parcours (J7-0)](progress/j7/FICHE-A-COUPS-2026-11-16.md) | plan |
| [PLAN-J8-BATIMENTS.md](PLAN-J8-BATIMENTS.md) | **J8, tous les bâtiments de la vue** (écrit par la session d'analyse le 16 nov., priorité de Sam) : une couche de bâtiments par cellules z 15 préparées en workers et mises en cache, dessinées par le GPU jusqu'à la limite du pixel ; le trou de 2 à 7 km ; la scène proche allégée ; les cellules dans les zones hors ligne ; hors de France ; état en tête, avancement au §8 | plan |
| [PLAN-J9-ARBRES-PROCHES.md](PLAN-J9-ARBRES-PROCHES.md) | **J9, les arbres proches en vraie géométrie** (préparé le 20 nov., Sam) : état des jalons confronté au dépôt, modèles V2 et cellules J8 réutilisés, contrats de surface/occlusion/LOD/vent/ombres/PWA, lots J9-0 à J9-R et acceptation ; référence mini, modèles inspectés et assets partagés ; J9-0 à J9-R livrés le 20 nov. (vraie géométrie allumée par défaut) ; l'audit du 24 nov. a trouvé l'ancien chemin non retiré et des mesures M1 Max prises sous bridage thermique — corrections en cours, voir l'en-tête du plan | plan |
| [PLAN-PONT-ROUTES-AAA.md](PLAN-PONT-ROUTES-AAA.md) | **Ponts et routes AAA** (21 nov., demandé par Sam) : analyse du code après J8, corridors et ouvrages versionnés, supports à plusieurs niveaux, géométrie continue, chaussée commune, trafic/mobilier, structures, raster/ombres, LOD/PWA ; PR0–PR8 et PR-R, preuves et critères. PR0 à PR-R livrés les 21 nov. ; l'audit du 24 nov. a trouvé des défauts (pont coupé en bord de tuile, contact en marches, LOD non branché) — corrections et revêtement/ponts remarquables en cours, voir l'en-tête du plan | plan |
| [progress/pont-routes-aaa/FICHE-REVUE-A-B.md](progress/pont-routes-aaa/FICHE-REVUE-A-B.md) | Fiche de la revue A1–A10 et de la demande B du 24 nov. (revêtement, routes intelligentes, ponts remarquables) : corrections, preuves, mesuré/non mesuré, vues à juger | fiche datée |
| [PLAN-DETAILS-VOL-BAS-FABLEFLIGHT.md](PLAN-DETAILS-VOL-BAS-FABLEFLIGHT.md) | **Détails en vol bas, référence FableFlight** (16 nov.) : dossier local et liens au commit étudié ; routes, véhicules, stationnement, lampadaires et feux ; lots VB0–VB8 complémentaires à J8-L, rattachés à PLAN-J8 comme groupe J8-VB (revu par la session d'analyse : les voies et largeurs de la BD TOPO déjà téléchargée, la cellule « rue » de J8-L, le coût en cumul) ; contrats de préparation/rendu/PWA, estimations de coût distinctes des mesures et critères de validation ; plan écrit, aucune implémentation | plan |
| [PLAN-GUERRE-AAA.md](PLAN-GUERRE-AAA.md), [progress/guerre/](progress/guerre/) | **Le mode Guerre AAA** (1ᵉʳ déc., demandé par Sam) : inventaire du combat existant, décisions de Sam (mode normal, socle flotte d'abord, modèle A320 pour tout avion de ligne intercepté, parachute puis roue après l'éjection), lots W1 (flotte et incarnation) à W12 (gros e2e de guerre) : interceptions F-35 ↔ A320, dégâts par zones, éjection, IA de combat, théâtre France (Charles de Gaulle, Alpes, Côte d'Azur), A320 ravitailleur et en guerre, réseau, éditeur et modèles | plan |
| [ANALYSE-W13-PCD-EOTS-2026-12-02.md](ANALYSE-W13-PCD-EOTS-2026-12-02.md) | **Écrans du F-35 et caméra infrarouge** (W13, 2 déc.) : le PCD et l'EOTS aujourd'hui (un dessin, aucune seconde vue 3D), trois façons de faire l'image (second rendu, recadrage, chaîne thermique réduite — recommandée), fonctions à ajouter, lots, questions à Sam | analyse datée |
| [PLAN-CREW-COCKPIT.md](PLAN-CREW-COCKPIT.md) | **Crew, l'interface secondaire complète** (2 déc., demandé par Sam) : plusieurs tablettes, chacune son poste, tout faire sauf la vue du jeu — autopilotes et plans, systèmes, combat et flotte, vol depuis la tablette (à confirmer), un peu de 3D utile, puis le cockpit A320 en tablettes ; lots CK1–CK7, questions à Sam | plan |
| [PLAN-LUXEMBOURG-AAA.md](PLAN-LUXEMBOURG-AAA.md), [progress/luxembourg/](progress/luxembourg/) | **Le Luxembourg AAA** (25 nov., demandé par Sam) : le code des sources nationales (France, Suisse, USA, monde) confronté au Luxembourg — la source IGN y pose le sol à 0 m (RGE ALTI rempli de 0, boîte rectangulaire avant Mapterhorn) ; les données ACT en CC0 vérifiées (terrain LiDAR 2024 en quantized-mesh, MNT/MNS 2024 en COG par plages, ortho 10 cm été/hiver 2025 en Web Mercator jusqu'à z 21, bâtiments LOD 2.2, chaque arbre, ponts, lignes HT) ; lots LU-0 (correctif, aussi Belgique et voisins) à LU-7, LU-H (serveur de Sam), gros e2e LU-F ; **validé par Sam le 25 nov., mode speed, pas commencé** | plan |
| [ANALYSE-STREAMING-2026-11-06.md](ANALYSE-STREAMING-2026-11-06.md), [PLAN-CHARGEMENT-MONDE.md](PLAN-CHARGEMENT-MONDE.md) | Le chargement du monde : l'analyse et le plan ST0–ST10 (décor) ; le plan CM0–CM9 (tuiles), proposé le 10 nov. ; CM0 (mesure par tuile, e2e `tile-arrival` avec SW et liaison bridée), CM1 (plus de trou définitif) et CM2 (deux budgets de la Géoplateforme dans le SW) faits le 12 nov. ; CM3 (préchargement du départ) mesuré, en attente d'une décision de Sam |
| [PLAN-RESEAU-DURCISSEMENT.md](PLAN-RESEAU-DURCISSEMENT.md) | Durcir le réseau (RD0–RD7) : validation, droits, reprise, serveur ; proposé le 10 nov., rien d'implémenté |
| [PLAN-APPROCHES.md](PLAN-APPROCHES.md) | **Les approches et les pistes AAA, pilote + crew** (Sam, 15 nov.) : les vraies données gratuites (ILS mondiaux de nav.dat GPL de FlightGear, FAA CIFP, approches construites ailleurs), le choix automatique selon le vent, l'aide réelle et le sens d'arrivée, un planificateur d'approche commun F-35/A320, la sélection et le tracé sur la carte tactique, le radar, la TSD, le ND, la console crew et la roue, le directeur de vol, toutes les pistes au HUD ; lots AP0–AP10 + AP-R ; proposé, rien d'implémenté |
| `AUDIT-*.md`, `REVIEW-*.md`, [MERGE-PERF-RENDER.md](MERGE-PERF-RENDER.md) | Audits et revues datés |
| [E2E-CAMPAIGN-2026-10-13.md](E2E-CAMPAIGN-2026-10-13.md), [CAMPAGNE-AUTOPILOTES-2026-10-07.md](CAMPAGNE-AUTOPILOTES-2026-10-07.md) | Comptes rendus de campagnes |
| [agent/](agent/) | Notes pour le Claude d'Alex (`<sujet>_<AAAA-MM-JJ-HH-MM-SS>.md`, UTC) |
| [marketing/](marketing/README.md), [video/](video/), [img/](img/) | Matériel de présentation ; [six films HDR muets et HERO validés le 6 décembre, recompressés pour le budget Pages](marketing/SELECTION-VIDEOS-2026-12-06.md), [manifest vidéo](marketing/video-manifest.json) ; `marketing/experience.css` et `experience.js`, synchronisés inline par `marketing/sync-pages.ts` ; [aperçus et preuves](progress/marketing-2026-12-06/README.md) |

---

## 3. Quel document mettre à jour quand…

| Changement | Documents à mettre à jour dans le même lot |
|---|---|
| Une passe, un pipeline, une cible, une table, la cascade, le chargement | [GRAPHICS-PIPELINE.md](GRAPHICS-PIPELINE.md) (+ `pipeline-inventory.ts --check` puis `--write`) |
| Une surface UI, fenêtre, mode, réglage, action, appareil, caméra, autopilote ou système transverse | [VERIFICATION-FORMELLE.md](VERIFICATION-FORMELLE.md) : mettre à jour `src/ui/graph/` ou `src/sim/graph/` (+ `--check` à 0 violation) |
| Un membre de `__bh` ajouté, retiré ou modifié | [BH-API.md](BH-API.md) (chemin complet en titre ou ligne de tableau) |
| Un outil de placement, un autopilote, un mode, une limite de vol, une touche de vol | [VOL-AVIONS.md](VOL-AVIONS.md), [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md) ou [VOL-DRONES.md](VOL-DRONES.md) (le cours et la référence) et sa page illustrée (`apprendre-*.html`) ; le manuel joueur ([F35.md](F35.md), [VAISSEAUX.md](VAISSEAUX.md)) si le joueur le voit ; [E2E-VOLS.md](E2E-VOLS.md) si une recette de test change |
| Une touche ou une commande | le manuel joueur (EN et FR), [HOTAS.md](HOTAS.md) si la manette est concernée |
| Un nouveau fichier e2e | son commentaire d'en-tête (`Duration:`, `Done when:`, et `// Earth data: network` s'il mesure les téléchargements — J8-T), une ligne dans [E2E-CATALOGUE.md](E2E-CATALOGUE.md) |
| Le harnais e2e (`tests/e2e/lib`, `scripts/e2e.ts`, `remote.ts`) — dont les données Terre sur disque (`lib/earth-cache.ts`, `earth-sync`, `scripts/play-cached.ts` qui les sert à un Chrome de jeu, `scripts/earth-peer.ts` + `lib/earth-peers.ts` qui les partagent entre les Macs) | [E2E.md](E2E.md), [REMOTE-TESTS.md](REMOTE-TESTS.md), les skills `.claude/skills/*` |
| Les films (`lib/director.ts` `recordPromo`, `lib/page-film.ts`, `lib/promo-settings.ts`, `src/hdr10.ts`, la vue « Promo films » du tableau de bord) | [VIDEOS-PROMO.md](VIDEOS-PROMO.md), [E2E.md](E2E.md) §8, [PLAN-VIDEOS-PROMO.md](PLAN-VIDEOS-PROMO.md) |
| Une leçon d'e2e (un échec compris) | [E2E-VOLS.md](E2E-VOLS.md) §6 (le tableau des échecs) ou [E2E.md](E2E.md) §7 |
| Une fonction accessible à TARS | [TARS.md](TARS.md), `tests/tars-tools.test.ts` |
| Un problème constaté non corrigé | [PROBLEMES-A-REGLER.md](PROBLEMES-A-REGLER.md) |
| Une avancée vers la destination | [progress-to-destination.md](../progress-to-destination.md) |
| Une phase de plan terminée | l'état en tête du plan, sa planche dans `progress/`, le journal si elle sert la destination |
| Un nouveau document | une ligne dans cette carte |

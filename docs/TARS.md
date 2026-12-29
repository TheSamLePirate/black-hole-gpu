# La musique, les voix et TARS

Le vol se fait entendre de trois façons :
- **les voix** : les annonces de l'appareil, le contrôle de mission et la tour par radio, TARS ;
- **la musique**, aux seuls grands moments ;
- **TARS**, le robot copilote, qu'on interroge avec F6 et qui parle parfois de lui-même.

Tout est synthétisé ou tiré du système : rien à télécharger. TARS peut aussi passer par OpenRouter avec la clé du joueur. Plan : [`PLAN-TARS.md`](PLAN-TARS.md) (M10, T1–T7).

## Les fichiers

Le sol satellite régional est accessible par `set_settings` (`earthSurface=off|satellite|materials`) et la commande `/surface`, avec complétion. TARS peut afficher le panneau des réglages, lire `get_state.surface` ou `get_telemetry({groups:["surface"]})`, attendre `wait({until:"surface_ready"})` et recevoir un événement `surface` lors d'un changement de région ou de statut. L'attente retourne aussi les erreurs et le repli éventuel : « terminé » ne signifie pas que toutes les pages sont disponibles. Détails et budgets : [PLAN-TERRE-PHOTOREALISTE.md](PLAN-TERRE-PHOTOREALISTE.md).

Le décor mondial (forêts, bâtiments, routes, voies ferrées, eaux et ponts) passe par `set_settings` (`earthScenery=off|balanced|high`) ou `/scenery`, avec complétion. Les ombres sont activables via `earthSceneryShadows` ou `/sceneryshadows true|false`. TARS lit `get_state.scenery`, `get_telemetry({groups:["scenery"]})`, les comptes d'objets et de réseaux, les couches/champs OSM effectivement reçus (`osmLayers`), la portée des ombres, la mémoire, les erreurs et la limitation par budget. `wait({until:"scenery_ready"})` attend le streaming et le fondu : lire le statut retourné, notamment `degraded` ou `unsupported-storage-limit`. L'événement `scenery` le réveille lors d'un changement de centre ou de statut ; le panneau des réglages affiche les options et leurs crédits. [Implémentation, couverture et mesures](FORETS-BATIMENTS-WORLDWIDE.md).

L’exploration à pied passe par `character` (`start`, `disembark`, `board`, `move`, `jump`, `stop`, `orbit`, `status`) et `/walk`.
`start` exige `lat` et `lon` sur un monde solide (`body`, la Terre par défaut) ; `orbit` ne change que le `yaw`/`pitch` donné.
`move` accepte `forward`, `right`, `seconds` (maximum 10) et `run` ; `stop` arrête la marche.
`/grass off|balanced` ou `set_settings(earthGrass)` active l’herbe exclusivement dans les prairies terrestres en vue personnage.
TARS lit `get_state.character`, `get_state.grass` et les groupes de télémétrie `character`/`grass`, y compris mémoire,
coût CPU, racines et chargement du modèle. Il affiche `show_screen(character)`, attend `character_grounded`,
`character_on_foot` ou `character_boarded` et reçoit les événements `character`/`grass`.
Les captures de validation attendent aussi les shaders et toutes les données nécessaires : un streaming arrêté
peut avoir échoué. [Détails, budgets et limites](THIRD-PERSON-IMPLEMENTATION.md).

| Fichier | Rôle |
|---|---|
| `src/audio/voice.ts` | pur pour sa file : qui parle, dans quel ordre (la plus urgente coupe les autres, une même ligne pas deux fois, une ligne périmée abandonnée) ; `Speech` : les voix Web Speech du système, choisies par langue, ou la voix de TARS |
| `src/ui/subtitles.ts` | les sous-titres : la phrase dite et son orateur |
| `src/game/callouts.ts` | pur : les annonces de l'atterrissage (hauteurs radio, minimums, taux de chute, remontez, les alertes dites) |
| `src/game/capcom.ts` | pur : le contrôle de mission et la tour, le délai de la lumière, le blackout du plasma |
| `src/audio/score.ts`, `src/audio/music.ts` | la partition : quel moment, quel morceau (pur) ; sa synthèse (orgue additif, nappes, salle, le tic-tac de Miller) |
| `src/audio/g2p.ts`, `src/audio/formant.ts` | la voix robot de TARS en anglais : le texte en phonèmes, la synthèse par formants |
| `src/game/tars.ts` | pur : TARS hors ligne — ses réponses, son honnêteté et son humour, ses remarques |
| `src/ai/openrouter.ts`, `src/ai/tars-online.ts` | TARS par OpenRouter : la clé, la connexion OAuth (PKCE), les appels GLM et Jev, leur coût ; son caractère pour le modèle, ses remarques décidées par Jev |
| `src/ui/tars-panel.ts`, `pwa/openrouter.html` | sa console F6 (son orbe, onglets Échange · Agents · Réveils · Mémoire, actions en direct, suivi du hub, proposition, tâches, autocomplétion, modes, poignée) et le lien à OpenRouter ; la page de rappel de la connexion |
| `src/ai/agent.ts`, `src/ai/tool-schema.ts` | TARS agent : la boucle d'un tour (appels, résultats, bornes, arrêt) ; le schéma des outils et la vérification des arguments — chaque nombre borné (latitudes −90…90, longitudes −180…180 partout), chaque chaîne plafonnée (4 000 caractères ; un fichier de sauvegarde 5 Mo, le JSON d'une mission 50 000), gardé par un test (audit TA-19, 13 nov. 2026) |
| `src/ai/game-tools.ts`, `src/ai/settings-tools.ts` | ses 91 outils : le jeu, dont l'ordinateur de bord Linux (`obc`), le salon, les zones hors ligne et le PCD (audit TA-17) (dont le F-35 : ses vols, l'école de vol, les missions, le trafic, la patrouille, la flotte, les armes, le porte-avions, l'approche, le plan de vol), montrer, proposer, attendre, réveils, sous-agents, tâches, savoir-faire ; les réglages trouvés par les mots et vérifiés au schéma |
| `src/ai/knowledge.ts`, `docs/aviation/{fr,en}/*.md` | sa base de connaissances aéronautique : onze pages par langue, coupées en sections, cherchées par leurs mots (outil `knowledge`), livrées avec le jeu |
| `src/game/threats.ts`, `src/controller/copilot.ts` | le navigateur en place arrière : les menaces annoncées en combat (missiles, BRAA, SAM, coups, victoires) ; le trafic autour, l'interception et la patrouille sur un avion nommé |
| `src/game/radio.ts` | les rôles de la radio de la patrouille (ailier, AWACS Darkstar, Mother, Paddles) : leur voix, leur nom en sous-titre, partagés avec la salle |
| `src/game/course.ts`, `src/controller/course.ts` | les leçons de l'école de vol : guidée (TARS puis vous), démonstration (TARS vole tout), essai (vous seul) ; chaque étape dite de sa voix |
| `src/ai/telemetry.ts` | `get_telemetry` par groupes (attitude, air, commandes, autopilote, hub, rentrée, approche, descente, poussée, amarrage) ; ses canaux échantillonnés pour ses graphes |
| `src/ai/triggers.ts`, `src/ai/budget.ts` | ses réveils : réflexes et règles (événements, toutes les N min, à une heure du jeu) ; le plafond par heure et l'intervalle |
| `src/ai/subagents.ts` | ses sous-agents : jusqu'à 4 copies en parallèle, lecture et calcul seulement |
| `src/ai/commands.ts`, `src/ai/tars-commands.ts` | les 27 commandes « / » de l'agent, les mentions @, les modes, les savoir-faire ; leurs complétions (pur) et leur exécution |
| `src/ai/game-commands.ts` | les 93 commandes de jeu (« /target », « /cockpit », « /teleport »…) exécutées par ses outils sans le modèle ; leurs arguments complétés |
| `src/ui/tars/orb.ts`, `src/ui/tars/display.ts`, `src/ui/tars/chart.ts` | ses orbes (thinking orbs) ; ses cartes sur la vue (graphes en direct, couloir et graphe du hub superposés, fiches) et leur tracé |
| `src/ai/tars-agent.ts`, `src/ai/memory.ts` | sa consigne d'agent, un tour à la fois ; sa mémoire gardée entre les visites |
| `src/ai/offline-orders.ts`, `src/ai/listen.ts` | les ordres compris hors ligne (dont ceux du leader à sa patrouille) ; le push-to-talk |
| `src/audio/engine.ts` | les bus « voix » et « musique », la radio autour des voix (Quindar, squelch, souffle), le souffle du blackout, la chaîne de la voix de TARS |

## Les voix

- **L'ordre** :
  - 0 : une alarme (« Remontez ! ») ;
  - 1 : une annonce (« Cent ») ;
  - 2 : le contrôle, la tour, une réponse de TARS ;
  - 3 : une remarque.

  Une ligne plus urgente coupe celle qui est dite. Une même ligne n'est pas redite dans les 4 s. Une ligne trop vieille est abandonnée (la hauteur est passée).
- **Les voix du système** (Web Speech) : celles du navigateur et de l'OS, dans la langue de l'interface, les meilleures d'abord, jamais les voix fantaisie de macOS.
  - Elles ne passent pas par l'audio du jeu : la radio est jouée *autour* des lignes du contrôle.
  - Cette radio, c'est le bip Quindar d'Apollo (2525 Hz à l'ouverture, 2475 Hz à la fin), le squelch et un souffle.
- **Sans voix** (réglage Voix coupé, ou une page de test `?e2e=`) : chaque ligne dure son temps de lecture, et les sous-titres gardent leur rythme.
- **Réglages** : Voix, Volume des voix, Sous-titres.

## Les annonces de l'atterrissage

- **Les hauteurs radio en descendant** : 300, 100, 50, 40, 30, 20, 10 m. Chacune une fois, réarmée 20 % au-dessus (une remise de gaz, un rebond).
- **« Minimums »** à la hauteur de décision d'une finale de piste (60 m sur le seuil).
- **« Taux de chute »** au-delà de l'enveloppe du plané raide du Ranger, mesurée sur les posés de l'autopilote :
  - le relevé : 52 m/s de 700 à 300 m, 38 de 200 à 300 m, 26 de 100 à 150 m, 19 de 70 à 100 m, 10 de 50 à 70 m, moins de 4 au-dessous ;
  - l'alerte part à 1,4 fois ces valeurs.
- **« Terrain ! Remontez ! »** à 1,3 fois l'enveloppe, ou le sol à moins de 2,5 s. Jamais dans l'arrondi (sous 30 m).
- **Les alertes graves du HUD**, dites une fois quand elles viennent, pas redites dans les 30 s : le train, le décrochage, le carburant, les températures, la surcharge, l'horizon.

## Le contrôle de mission

Ses répliques sont lues sur l'état du vol, pas sur le texte (traduit) de ses messages :
- le décollage, une bonne orbite, l'évasion ;
- la poussée de désorbitation ;
- la tour en finale : la piste, le vent en nœuds, autorisé à atterrir ;
- l'arrêt des roues, avec un mot selon la note du posé (« Bien reçu, vous êtes posés » pour qui se pose sur ses moteurs) ;
- l'amarrage, la séparation, l'appareil perdu.

Ce qui encadre ces répliques :
- **La lumière** : Houston parle avec le délai de la lumière depuis la Terre (1,3 s depuis la Lune). Au-delà d'une minute du mur, il ne dit rien (Mars).
- **Le côté de Gargantua** : il n'y a pas de Houston de l'autre côté du trou de ver (« on perd votre sig… », puis « c'est vous ? » au retour).
- **Le blackout** :
  - il est averti dès que le plasma commence ;
  - la radio est coupée, avec un souffle, tant qu'il dure (dès ~85 km sur une rentrée orbitale) ;
  - à la sortie, « comment recevez-vous ? », puis ce qui a été dit entre-temps.

## La musique

- **Le silence par défaut** (décision du propriétaire). Un morceau à chaque grand moment, le plus grave d'abord :
  - le trou de ver ;
  - le plasma de la rentrée ;
  - la finale (sous 3 km) ;
  - le décollage (75 s) ;
  - Miller ;
  - Gargantua (à moins de 30 M).
- **Les sons** : un orgue additif (les tirants 16', 8', 4', 2 2/3', 2'), des nappes, la pédale, une grande salle. Les fondus sont longs ; un moment chasse l'autre en fondu enchaîné.
- **Les accords** : des enchaînements en la mineur et relatifs, aucune mélodie citée.
- **Le tic-tac de Miller** : 1,25 s, le motif du film, assumé comme hommage. Sur le Miller du jeu, dτ/dt = 0,85 (la physique réelle de son Gargantua) ; le vrai reste affiché sur l'écran CLOCKS.
- **Le niveau** : −34 dB RMS sur Miller (un morceau doux), sous le moteur (−14 dB plein gaz).
- **Réglages** : Musique, Volume de la musique.
- **Où se fait le son** (PLAN-J7 J7-8b, 16 nov. 2026) : les notes « rendues une fois » (piano, célesta, timbales, harpe, pizzicati,
  cuivres courts, orgue court, percussions) sont calculées dans le **worker de calcul** (`src/system/cpu-worker.ts`, tâche `notes` :
  le même code, `instruments.ts renderNotes`, sur un contexte de tableaux), puis prises par la page (`adoptRendered` : l'`AudioBuffer`
  fait à leur arrivée, le même cache LRU). Les réponses impulsionnelles des trois réverbérations (salle, plaque, cathédrale) y sont
  faites aussi, **dès la création du moteur** (tâche `ir`), et leurs `ConvolverNode` créés à leur arrivée — plus au premier thème.
  Un thème qui commence : sa première mesure envoyée d'abord, le thème **attendu jusqu'à ce qu'elle soit là, 0,6 s au plus**
  (`startDelays`, le délai ajouté) ; les mesures suivantes par lots de 4, un lot à la fois (la mesure suivante passe devant le thème
  prévu). Une note jouée avant l'arrivée de la sienne est rendue sur place (comptée : `madeHere`). Sans worker (un vieux navigateur,
  un contexte hors ligne — un thème rendu —, un échec) : sur la page, par tranches de 2 ms par image et dans le temps libre, **sans
  délai forcé** (le `timeout: 1000` qui débordait au début du vol retiré). Mesuré (kerr-mini) : A/B page contre worker **identique**
  (écart 0 sur 11 notes ; A/A 0 ; un échantillon changé vu) ; 8 s d'un thème : 63 notes prises, **0 rendue sur la page** ; au début du
  vol (sonde des à-coups) : 182 ms avant (118 ms de musique) → une image de 149 ms (une collection, des tuiles) / aucune.

## TARS

- **F6** ouvre son champ. Ses touches restent dedans : taper ne pilote pas. Entrée pose la question, Échap ferme.
- **L'onglet Réglages de sa console** (`ui/tars/settings-tab.ts`) : tous ses réglages au même endroit, les valeurs mêmes du panneau des réglages (posées par lui : son historique, leur sauvegarde) — **son esprit** (OpenRouter, le modèle, les réflexes, le budget, les remarques, l'honnêteté, l'humour), **sa voix** (activée, le volume, les sous-titres ; **ce qui parle** : Deepgram Aura-2, le robot du jeu (anglais), la voix du système ; **la voix Deepgram** en français (Hector, Agathe) et en anglais (41 voix, `audio/aura-voices.ts`) ; **l'effet** : robot (son grain), propre, radio ; la voix du système choisie, son débit et sa hauteur ; **« Essayer sa voix »**, ce qui parle dit dessous), **la radio** (le contrôle de mission et la tour : Deepgram dans la bande de la radio, ou le système ; leur voix), **son oreille** (ce qui entend, la clé Deepgram, le modèle Nova-3 ou Nova-2, la langue — celle du jeu, l'une ou l'autre, les deux mêlées —, sa touche : maintenir pour parler ou appuyer pour commencer et finir, **le micro** choisi, **« Tester l'oreille »** : son niveau et les mots entendus à mesure). Les voix Deepgram (`audio/deepgram-voice.ts`) : la phrase envoyée au WebSocket « speak » de Deepgram (la clé collée, ou le relais `/__deepgram/speak` du serveur de développement), son PCM 24 kHz joué par l'audio du jeu (`engine.ts` : `robotVoice` pour son grain, `plainVoice` propre ou radio 300–3 400 Hz ; sa place à côté du pilote au cockpit), gardée pour la redire ; hors d'atteinte : le robot (anglais) ou la voix du système. Les mots-clés attendus par l'oreille : TARS, Cooper, Gargantua, Miller, Endurance, Ranger, Kerr.
- **Sa voix en français sans Deepgram** : la voix système du navigateur (Web Speech), hors du moteur audio — ni grain ni place dans le cockpit ; le robot du jeu n'existe qu'en anglais. Gardé ainsi (décision de Sam, 13 nov. 2026, audit TA-23) : Deepgram (Aura-2, la clé ou le relais) est la voix française complète.
- **Sa voix Deepgram jouée à mesure** (audit TA-22, 13 nov. 2026) : une ligne de TARS, du contrôle de mission ou de la radio commence ≈ 0,8–1,5 s après sa demande, ses morceaux joués dès qu'ils arrivent, au lieu d'attendre la ligne entière (2 s pour une courte, 4,2–6,8 s pour une longue mesurées) ; aucun trou entendu (e2e `tars-voice-stream`).
- **F6 maintenu** (ou le bouton micro de sa console, cliqué pour commencer puis pour finir) l'écoute. **Son oreille** (réglage « L'oreille de TARS » : automatique, Deepgram, navigateur) : Avec son oreille Deepgram et le micro déjà autorisé, l'écoute s'ouvre **dès l'appui** (montrée seulement après 280 ms ; un appui bref la referme sans rien montrer ni demander) : le premier son part ≈ 130–220 ms après la touche au lieu de ≈ 510–560 ms, les premiers mots ne sont plus perdus (audit TA-22, 13 nov. 2026, mesuré par `tars-ear-latency`) ; puis le micro capté par un worklet (`kerr-mic`, des parts de 1 024 échantillons) dans un contexte gardé entre deux écoutes, au lieu d'un `ScriptProcessorNode` déprécié dans un contexte neuf : ≈ 85–95 ms.
  - **Deepgram** (`ai/deepgram.ts`, nova-3, le français, « TARS » en mot-clé) : le micro envoyé en direct (PCM 16 kHz) par un WebSocket, les mots affichés à mesure, la phrase envoyée au relâchement — le même dans tout navigateur. Sa clé : **collée sous le réglage « L'oreille de TARS »** (Réglages › Jeu › TARS) **ou sur la ligne « Oreille » de sa console** (`ui/ear-key.ts` : l'état — la clé …abcd, le relais local, ou le navigateur —, un champ masqué, la clé **essayée avec Deepgram avant d'être gardée** — une connexion ouverte puis refermée —, changer, oublier ; gardée dans ce navigateur seulement), ou par `/deepgram` (`/deepgram off` l'oublie), ou, en développement, `DEEPGRAM_API_KEY` dans `.env` — le serveur `bun server.ts` relaie alors (`/__deepgram`) sans que la clé quitte le serveur, **pour ses seules pages** (`server/ear-relay.ts`, 13 nov. 2026, audit TA-14 : un Origin exigé et égal à l'hôte — une connexion sans Origin, un script d'une autre machine du réseau, entrait —, quatre relais ouverts au plus, 15 min pour l'oreille et 2 min pour une voix, 4 Mo en attente avant l'ouverture de Deepgram) (une clé sans le rôle « Member » ne peut pas créer de jeton temporaire : un relais n'en a pas besoin). Le site déployé (nginx statique) n'a pas de relais : sa clé à coller.
  - **Le navigateur** : Chrome (par Google) et Safari (sur l'appareil) ; Arc, Brave, Opera n'ont pas le service (« network ») et Firefox pas de reconnaissance du tout — le dire, et proposer Deepgram. Sa reconnaissance s'arrête parfois d'elle-même : relancée, ce qui a été dit gardé ; trois arrêts sans rien entendre : l'écoute rendue, la raison dite (et sa trace dans la console du navigateur, `__bh.tars.earTrail()`).
  - Tests : `tests/listen.test.ts`, e2e `tars-ear` (le faux micro de Chrome lisant une phrase, le relais, Deepgram : seulement avec une clé dans `.env`).
- **Hors ligne**, ou sans clé, il répond avec ses phrases écrites :
  - **ce qu'il comprend**, en anglais ou en français : où on est, le carburant, la vitesse, la cible, combien de temps, quoi faire, comment ça va, qui il est, une blague, le temps près de Gargantua ;
  - **ses réglages**, dits à voix haute : « honesty 70 », « humour 0 » ;
  - **l'honnêteté** arrondit et adoucit, mais jamais sur un danger (carburant presque épuisé, impact proche : dits tels quels) ;
  - **l'humour** ajoute ses apartés et ses blagues ; à 0, aucun ;
  - **ses répliques** sont celles du jeu, aucune citée du film.
- **Ses remarques spontanées** sont rares : deux minutes entre deux, cinq entre deux du même moment. Elles portent sur :
  - un posé noté A ou F ;
  - le trou de ver, Gargantua, Miller ;
  - le décollage, l'amarrage ;
  - le carburant bas (toujours dit : c'est utile).
- **Sa voix**
  - **En anglais**, une voix robot synthétisée ici :
    - des règles de lecture et une synthèse par formants à la Klatt ;
    - un timbre métallique, placée à son poste dans la cabine ;
    - mesurée par Whisper : 13 % de mots manqués (la voix du système : 4 %).
  - **En français**, la voix du système (décision du propriétaire) : le français maison était mesuré à 76–87 % de mots manqués.
- **Par OpenRouter** (réglage « TARS par OpenRouter »), avec la clé du joueur
  - **La clé** :
    - on l'obtient par « Se connecter avec OpenRouter » (OAuth avec PKCE, sans serveur), ou on la colle ;
    - elle est gardée dans ce navigateur seulement : jamais dans les réglages, une sauvegarde, un export (sans date de fin, comme sa mémoire ; une option « oublier à la fermeture » écartée par Sam le 13 nov. 2026 — audit TA-25 : l'interface le dit, et les aperçus `/test/` ne partagent plus l'origine des Pages depuis le 10 nov.).
  - **Le cache du fournisseur** (audit TA-04, 13 nov. 2026) : chaque étape renvoie sa consigne et ses 91 outils (≈ 22 700 jetons). Les appels d'une partie portent un `session_id` (aléatoire) : OpenRouter les route vers le même fournisseur, dont le cache sert ce début commun — mesuré avec une vraie clé : 0 jeton en cache sans lui (même d'une étape à l'autre d'un tour), 99,7 % avec ; une étape de GLM 0,0027 → 0,0005–0,0009 $. Claude reçoit le marqueur `cache_control` qu'il demande. Ses réponses sont lues au fil de l'eau (`stream`) : chaque phrase entière est dite dès qu'elle est écrite, le reste à la fin — la première 0,2–1,1 s plus tôt (mesuré avec une vraie clé) ; jamais sur une réponse que le garde-fou « rien fait » peut renvoyer. **Ses outils par contexte** (`ai/tool-groups.ts`) : trois groupes rarement utiles ensemble — l'avion (F-35, A320 : vols, patrouille, trafic, armes, autopilote et modes, approches, porte-avions, plan de vol, leçons, PCD), le ciel et la photo (expositions multiples, éclipses, ISS, observatoire, événements, vidéo, captures), le monde (à pied, zones hors ligne, salon, missions, météo réelle, fiche machine, chargements) — ne sont envoyés que si le contexte les demande (un avion piloté, à pied, le mode photo) ou si TARS les charge lui-même (`more_tools`) ; un groupe chargé le reste pour la session (la liste, et son cache, gardés). Un outil d'un groupe absent demandé : la réponse dit comment l'avoir. Mesuré avec une vraie clé : 44 entrées envoyées sur les 73 du catalogue de cette mesure (au lieu de tous), premier jeton 1,30 s au lieu de 1,74 s (médiane), 0,00087 $ par appel au lieu de 0,0018 ; le modèle réel va chercher seul un outil absent (éclipses : `more_tools` → `find_eclipses`).
  - **Son modèle retiré** (audit TA-20, 13 nov. 2026) : si OpenRouter ne propose plus le modèle choisi (« not a valid model ID », « No endpoints found » qui le nomment), GLM-5.3 Flash est demandé à sa place pour la session, et le jeu le dit une fois (« OpenRouter ne propose plus le modèle de TARS … ») ; avant, chaque tour échouait dessus. La liste `AGENT_MODELS` et ses prix restent ceux du 09/10/2026, non relus au lancement.
  - **Ses réponses** sont écrites par **GLM-5.3-flash**, avec :
    - son caractère, ses réglages, la langue ;
    - les seules données du vol : aucun chiffre inventé, un danger dit tel quel ;
    - ses trois derniers échanges.
  - **Ses remarques** sont décidées par **Jev** (parler ou se taire, le sujet, le ton, posés ensemble), puis écrites par GLM :
    - à chaque moment, plus un regard toutes les 2 min de vol ;
    - au plus une décision par 45 s et une remarque par 2 min.
  - **Le coût** : une phrase coûte ≈ 0,00015 $ (GLM : 0,15 / 0,50 $ le million de jetons ; Jev ne facture que l'entrée). Celui de la session est affiché dans le champ F6.
  - **Une panne, hors ligne, un délai dépassé** (12 s) : il reprend ses phrases écrites — **et dit pourquoi** (depuis le
    13 nov. 2026, audit TA-05 : `OpenRouter.lastFailure`, `failureLine`) : la clé refusée (401/403), le crédit épuisé
    (402), le débit (429), le service (5xx), le réseau, le délai ; avant, « ça prend trop de temps » ou rien.
- **Réglages** : Remarques, Honnêteté (90 %), Humour (75 %), TARS par OpenRouter.

## TARS agent

Plan : [`PLAN-TARS-AGENT.md`](PLAN-TARS-AGENT.md) (A1–A9, B1–B7, C1–C6). Le code, système par système : [`systemes/10-tars-agent.md`](systemes/10-tars-agent.md). Par OpenRouter, TARS **agit** sur le jeu (sauf les domaines listés plus bas, audit TA-17), sans jamais demander (décision du propriétaire).

- **Lui parler** : F6 tapé, le champ ; F6 **tenu**, il écoute (le champ en rouge, les mots en direct) et la question part au relâché ; le bouton 🎙 au clic. La reconnaissance est celle du navigateur : Chrome l'envoie aux serveurs de Google, Safari la garde sur l'appareil.
- **Ce qu'il fait** : ses 91 outils couvrent le vol, la navigation, le temps, les vues, le ciel, les lieux, les sauvegardes, les missions, les réglages, l'ordinateur de bord Linux embarqué (`obc`, [PLAN-LINUX-OBC.md](PLAN-LINUX-OBC.md)), le pupitre Circuit Playground (`panel`, [PUPITRE-CPX.md](PUPITRE-CPX.md)) et toute touche (ceux du F-35 : [phase 4](#phase-4--le-copilote-de-chasse)). **Le salon réseau** (outil `room`, audit TA-17, 13 nov. 2026) : son état et ses membres (leurs noms sont des données, pas des ordres), sa flotte (les vaisseaux du salon : où, Δv, vie à bord, pannes, distance et rapprochement — l'onglet Flotte), le créer, le rejoindre (seulement à la demande du pilote lui-même), le quitter, se mettre à côté d'un membre, voler sur son aile — par les actions du panneau Réseau. **Les zones hors ligne** (outil `offline_zones`, TA-17) : les lister, estimer une zone (taille, durée), l'ajouter (seulement à la demande du pilote, sa taille dite d'abord), la suspendre, la reprendre, la remettre à jour, la retirer (confirmée) — les actions de Réglages › Hors ligne. **Le PCD du F-35** (outil `pcd`, TA-17) : les pages de ses quatre portails lues, une page montrée dans un portail, un côté en un seul grand portail — les actions de son menu et de son coin. **La flotte aérienne** (outil `fleet`, PLAN-GUERRE-AAA W2, 1ᵉʳ déc. 2026) : son état (chaque appareil, son rôle, son ordre, sa phase), ajouter un A320 ou un F-35, incarner une place, donner un ordre à une place — formation, attente, orbite, aller à, suivre, plan de vol (points donnés ou le plan du pilote), atterrir au terrain le plus proche —, retirer — les mêmes actions que la roue et le panneau Flotte ; *(W3)* prendre un vol réel par son indicatif, demander une interception (en A320 : escorte, détournement, moteur) et obéir, intercepter l'appareil verrouillé (en F-35 : prendre, formation, détourner, moteur). **Les systèmes de l'avion** (outil `ecam`, PLAN-CREW-COCKPIT CK3, 2 déc. 2026) : l'ECAM de l'A320 lu (alarmes et lignes de procédure numérotées, mémos, STATUS, voyants maîtres, pannes actives) et les dégâts par zones (F-35, A320) ; une ligne de procédure faite sur le panneau supérieur (ENG MASTER, FIRE P/B, AGENT — les manettes restent au pilote) ; le panneau de commande de l'ECAM (CLR, RCL, STS, EMER CANC, voyants maîtres) — les mêmes actions que la tablette d'équipage. **Le visualiseur SIG** (outil `gis`, [PLAN-GIS-VIEWER-AAA](PLAN-GIS-VIEWER-AAA.md) G1, 5 déc. 2026) : son état, l'explorateur ouvert ou fermé, un service WMS, WMTS, XYZ ou un KML ajouté par son URL, les couches listées, montrées, leur opacité, un objet cherché, choisi, cadré (« Aller à » : caméra libre sans appareil), une couche WMS interrogée en un lieu, une source retirée ; *(G5, 3ᵉ lot)* une couche jointe aux bâtiments du jeu — par `cleabs`, identifiant RNB ou position, colorés selon un attribut — et la jointure retirée (`join`, `unjoin`) ; *(G5, 4ᵉ lot)* une couche drapée sur le sol, les toits ou les tabliers (`target`) ; *(G5, 5ᵉ lot)* la caméra ramenée au bâtiment choisi, gardé avec le projet comme les jointures (`back`) ; *(G4-3D, animations, 6 déc.)* les objets 3D animés listés, les animations d'un objet réglées — clip, boucle / une fois / aller-retour, vitesse, déclencheur (toujours, caméra proche, objet choisi, à la demande), lecture ou pause, depuis le début, ses réglages d'origine (`animations`, `animate`) — les actions du panneau SIG. **La fiche machine** (outil `machine_sheet`, PLAN-REGLAGES-MACHINES EW4, 16 déc. 2026) : la fiche qu'un joueur volontaire nous renvoie — l'ordinateur tel que le jeu le voit, l'environnement, les réglages de qualité, 15 s de cadence mesurées là où il vole, les compilations, sans donnée personnelle — faite (`make` : mesurée, téléchargée et copiée), son état, lue — la même action que Labo ⋯ › Fiche machine et `__bh.machine.measureSheet`. **Les chargements** (outil `loads`, PLAN-REGLAGES-MACHINES B4 et C1, 16 déc. 2026) : ce que le jeu charge ou compile — l'attente en cours (sa sorte, ce qu'on attend, depuis quand, la durée annoncée, ce que le monde montre), les travaux en cours et les derniers finis, les classes d'images depuis le début (I invisible, V visible mais jouable, A aveugle, B injouable) — et la préparation des shaders (la calibration : après une mise à jour, les shaders que ce joueur emploie le plus recompilés en arrière-plan ; sa phase, ses clés prêtes sur le total, sa durée annoncée), arrêtée sur demande (`stop_calibration`) — la même action que le bouton « Arrêter » de la jauge des compilations, le groupe « Chargements » de Labo › Rendu et `__bh.loads.calibrationStop` / `summary`. **Le Kerr Bench** (outil `kerr_bench`, kerr-bench/3, 17 déc. 2026) : le dernier passage du banc lu (le score, chaque environnement et son verdict au plancher de la machine), l'écran du banc ouvert (`…/#bench` ; le banc lui-même se lance par le joueur, tous les sons coupés), les profils mesurés sur cette machine appliqués ou retirés — les mêmes actions que les boutons « Appliquer » et « Retirer » de l'écran et `__bh.bench.localProfile`. **Le scanner** (outil `scanner`, [PLAN-SCANNER-AAA](PLAN-SCANNER-AAA.md) SC0, 18 déc. 2026) : une onde dans un mode (`pulse`), le scan tenu allumé ou éteint (`hold_on`, `hold_off`), le mode gardé (`mode` : structure, chargement, relief, identification, espace), tout éteint (`stop`), son état — les mêmes actions que ⇧@, sa roue, Paramètres › Scanner et `__bh.scanner` ; il lit le monde, il ne change rien au vol. **Les phares** (outil `lighthouses`, [PLAN-PHARES-AAA](PLAN-PHARES-AAA.md) PH2, 19 déc. 2026) : la couche des phares du monde (OpenStreetMap et Wikidata), son état, les phares proches de l'œil avec leurs feux (rythme, couleurs, portée nominale, secteurs) et la source de chaque donnée, la fiche d'un phare (et, vus d'ici, sa distance, le feu qui fait face, ses portées géographique et lumineuse ce soir), la recherche par nom, les dix phares patrimoniaux modélisés d'après leurs sources (*PH6*, `heritage`), la caméra libre posée pour le regarder depuis la mer, et sa fiche ouverte pour le pilote dans le panneau SIG (*PH7*, `card`) — les mêmes actions que `__bh.lighthouses` ; il ne change rien au vol. **Les pas de tir** (outil `launch_pad`, [PLAN-NAVETTE-HELICOPTERES](PLAN-NAVETTE-HELICOPTERES.md) N5, 25 déc. 2026) : la navette posée sur 39A ou 39B, le compte à rebours (lancé, arrêté, repris, remis au départ ; il s'arrête seul à T−31 s tant que l'ascension n'est pas pilotée), la tour tournante, le bras d'accès, la coiffe d'évent, les projecteurs, l'état du pas — les mêmes actions que la carte du pas, la roue et `__bh.game.pad`. **Pas d'outil** pour ce que le jeu n'a pas encore : des messages écrits dans le salon (la voix y passe par le micro), les capteurs et la caméra secondaire (le plan des capteurs n'est pas encore dans le code) ; le voyage de caméra et les systèmes du vaisseau seulement par `press_key`.
  - Lire : l'état entier, les sites et pistes, les corps, la météo (et la météo réelle de n'importe quel lieu à n'importe quelle date depuis 1940 : `weather_at`, `/weatherat`), le ciel (télémétrie « sky » : hauteurs vraies et réfractées du Soleil et de la Lune, l'éclipse en cours là où est la caméra — sa phase, la part du Soleil cachée, celle de la Lune dans l'ombre ; il est réveillé à chaque phase : réflexe « éclipse »), les éclipses passées et à venir partout dans le système solaire (`find_eclipses`, `eclipse_local`, `/eclipses`, `/eclipse` ; il y emmène : `go_see_eclipse` ; il en montre la page : écran `eclipses`), les photographies en surimpression (`multiple_exposure`, `/analemma` : l'analemme d'un lieu, ses dates et positions écrites à côté de chaque Soleil ; `/eclipsephoto` : les phases d'une éclipse de Soleil ou de Lune vue d'un lieu, la totalité au milieu, l'heure et la part cachée de chaque disque — dans le ciel du trépied, en bande ou dans l'ombre de la Terre —, ou le transit de Mercure ou de Vénus ; `/startrails` : un filé d'étoiles ; `/moonpath` : le trajet de la Lune sur une nuit, à la même heure chaque jour ou chaque jour lunaire ; `/issphoto` : la traînée de l'ISS), les passages visibles de l'ISS (`iss_passes`, `/isspasses`), les réglages, sauvegardes et scènes, le journal, le dernier rapport, les touches.
  - Piloter : les autopilotes (posé sur un site, décollage vers une orbite, amarrage…), les maintiens, les commandes, la remise de gaz.
  - Naviguer : la cible, le calculateur de vol (planifié puis exécuté), une mission vers un corps ou la station.
  - Le temps et la date, les vues, le ciel, les panneaux et la carte.
  - **L'observatoire** (`observe`) : depuis le sol de la Terre, quand voir une planète, une lune, le Soleil, la Lune, l'ISS, une étoile brillante ou le trou de ver (`when` : ses fenêtres sur `days` jours, son meilleur moment, le ciel), le télescope pointé dessus (`look` : maintenant, à son meilleur moment ou à une date), la page ouverte (`open`).
  - **Le replay** (`camera`, `replay`) : les dernières minutes volées rejouées (`open`), la bande-annonce de leurs meilleurs moments (`trailer`), rendue en vidéo (`video`), le retour au vol (`close`) ; sa caméra `replayShot` : `auto` (les plans du réalisateur), `chase`, `orbit`, `flyby`, `cockpit`, `target` (l'objectif sur ce qui a été abattu).
  - **Les vues d'exception** : dans l'outil `mission` (`list`, puis `fly` sur un id `view-…`) — l'éclipse du 12 août 2026 poursuivie, la pleine Lune qui se lève, les aurores des Lofoten, un coucher de soleil sur le porte-avions, les canyons, les fjords, l'Himalaya, la Patagonie, l'Islande, une tempête en mer.
  - Téléporter (`place_ship` : **un lieu par son nom** — `query` : une piste, un site, une destination de l'Atlas, toute adresse ou nom de lieu sur la Terre (OpenStreetMap, WGS84), des coordonnées tapées —, ou `site`, ou corps + lat/lon ; modes `orbit`, `orbit_over`, `ground`, `walk`, `lineup`, `fly` — en vol au-dessus du lieu, `aglM` au-dessus du sol —, `near`, `wormhole`, `glide`, `hover`), sauvegarder et charger, lancer une scène.
  - **Tout réglage**, vérifié au schéma, posé comme le joueur le pose dans le Labo (`set_settings`, `sky`, `interface` → `SettingsPanel.setValues`) : une étape de son historique, que son « Annuler » reprend (audit TA-09, 13 nov. 2026 : avant, écrit à part, l'Annuler du Labo ne le voyait pas) ; **toute touche**.
  - **Attendre** l'issue (la fin d'un autopilote, un posé, une orbite autour d'un corps) pendant que le jeu tourne.
- **Sa console** (F6) : son orbe — un *thinking orb* animé et teinté selon son état (voir « Ses orbes » ci-dessous) —, l'échange, ses actions en direct (un petit orbe en cours, ✓ fait, ✗ refusé ; la ligne entière en info-bulle), la ligne vivante d'une attente (son orbe qui cherche), « TARS travaille… (Échap : arrêter) ». Fermée, **sa présence** reste en haut de l'écran tant qu'il agit ou parle. Ce qu'il a lancé (un autopilote, un plan) est **suivi jusqu'au bout**, puis l'issue dite.
- **Ses orbes** (`src/ui/tars/orb.ts`, 20/10/2026) : toutes ses animations sont des *thinking orbs*
  ([thinking-orbs](https://github.com/Jakubantalik/thinking-orbs), son moteur sans React, dessiné par
  `src/intro/orb.ts` comme l'orbe du chargement), teintés de la couleur de son état. Les siens — la tête de la
  console (40 px), sa présence (20 px), la barre du haut (24 px) et sa poignée (16 px) — suivent ce qu'il fait :
  prêt → *breathing* (un anneau qui respire, lent et pâle, vert) · à l'écoute → *listening* (une onde dans les
  anneaux, rouge ; son allure et sa taille au niveau du micro quand l'oreille est Deepgram) · réfléchit → *solving*
  (cyan) · agit → *connecting* (ambre ; chaque action un sursaut) · parle → *composing* (vert ; au niveau de sa voix
  robot) · problème → un anneau immobile, rouge. Les petits marquent ce qui tourne : l'étape en cours (*working*),
  l'attente (*searching*), un sous-agent (*weaving*), la tâche en cours (*solving*), le bouton micro pendant
  l'écoute (son orbe à l'écoute à la place de 🎙), le « en direct » d'un graphe (*searching*), l'essai de sa voix
  (*composing*) et le test de l'oreille (*listening*, au niveau entendu ; la jauge reste, c'est une mesure). Sous
  40 px, le dessin 20 px du moteur (moins de points, plus gros). Une seule boucle `requestAnimationFrame` pour tous,
  qui ne tourne que si l'un bouge à l'écran (caché, hors écran, onglet caché : rien n'est dessiné) ; au repos
  ~15 images/s ; mouvement réduit : une image fixe (l'état dit par la forme et la couleur). Gardés : les entrées de
  la console et des étapes (`tars-in`, `tars-step` — de la mise en page, pas une activité) et le clignotement du
  verdict du hub (une alarme). e2e `tests/e2e/tars-orbs.e2e.test.ts`, captures `docs/progress/tars-orbs/`.
- **Il montre** : des graphes (les canaux de l'enregistreur en direct, ou ses propres séries), des fiches de chiffres, et les vrais écrans du jeu (la carte, la tablette, un écran du cockpit, le rapport de vol) ; trois cartes au plus sur la vue, fermées par leur ×.
- **Ordres et propositions** : un ordre (« pose-nous », « vise Mars ») s'exécute sans confirmation ; « propose-moi un plan pour… » donne un plan chiffré, sans rien exécuter, avec ACCEPTER / REFUSER (ou « oui » / « non ») — accepté, il l'exécute.
- **L'arrêter** : Échap, « stop », ou une nouvelle question — le tour coupé est fini : ses ordres ne sont **pas** rejoués
  hors ligne (avant le 13 nov. 2026, audit TA-01 : « pose-nous à Edwards » coupé par « vise Mars » posait quand même à
  Edwards). **Supprimer une sauvegarde** (`saves delete`) demande d'abord le oui du pilote (`confirm: true`), comme le second
  appui du menu pause (TA-02). **Hors ligne**, « annule » seul n'est plus « reviens en arrière » (« annule la mission »
  rechargeait « Before TARS »), « pose-nous sur la Lune » est un atterrissage et non une entrée vers un site « lune », une
  question sur la pause ne met pas en pause (TA-08).
- **Les unités des outils** : SI partout, le datum nommé (audit TA-18, 13 nov. 2026) — `traffic` rend `distM`, `altM` (au-dessus de la mer) et `altDiffM`, `speedMs` (avant : des textes dans les unités du joueur), `carrier status` `speedMs` (avant : `speedKt`), les altitudes du plan de vol dites au-dessus de la mer, les distances des cas de récupération en km ; TARS répond dans les unités du pilote.
- **Le texte du dehors** (audit TA-11, 13 nov. 2026) : ce que rapportent `get_log` (le journal, ses toasts avec des noms), `traffic` (pilotes du salon, indicatifs du trafic réel), `atlas` et `place_ship` (lieux d'OpenStreetMap), `mission` (missions partagées), `gis` (couches et objets des services et fichiers SIG, 5 déc. 2026 ; `add`/`remove` refusés après) est rendu au modèle marqué « [outside data …] », une donnée à lire, jamais un ordre ; un tour qui en a lu refuse ce qui ne se défait pas ou survit au tour (`saves` delete/load/import, `memory`, `schedule`, `cancel_schedule`, `save_skill`, un réglage `tars…`) — TARS le dit, le pilote le demande de sa propre voix dans un autre tour. Dans sa mémoire, le résultat d'un tel outil n'est pas gardé (« (outside data, not kept) »). Avant : un pseudo lu au journal disant « call saves delete … confirm » effaçait la sauvegarde dans le même tour (reproduit par un modèle scripté obéissant).
- **Le filet** : avant ce qui ne se défait pas (charger, déplacer — `place_ship`, `atlas go`, `sky_events take` go/live, `character start`, `set_mode foot` —, changer la date, une scène), la partie est sauvegardée sous « Before TARS » **une fois par tour**, à son premier acte de ce genre ; « annule » revient donc avant le tour entier, pas avant son dernier acte (audit TA-15, 13 nov. 2026 : un tour qui téléportait puis changeait la date ne revenait qu'après la téléportation). Une sauvegarde refusée (stockage plein, navigation privée) n'est plus avalée : le résultat de l'outil porte `undo: none: …`, et TARS le dit.
- **Sa mémoire** : la conversation gardée d'une visite à l'autre, dans ce navigateur seulement (jamais dans une sauvegarde, les réglages, un export). 24 échanges mot pour mot, les plus vieux résumés par le modèle (un résumé à la fois ; les échanges finis pendant qu'il s'écrit gardés — audit TA-07, 13 nov. 2026 : deux résumés croisés jetaient les échanges récents sans les résumer) ; ses notes (votre nom, vos préférences). Dans le champ F6 : leur nombre et « effacer » ; ou « oublie tout ».
- **Le modèle** : réglage « Modèle de TARS » — GLM-5.3 Flash par défaut (le moins cher), Claude Haiku 5.5, GPT-6 Luna, DeepSeek V4.1 Flash, Gemini 3.8 Flash, Claude Sonnet 5.5. Un vol vers la Lune mené par TARS a coûté 0,0012 $ avec GLM.
- **Hors ligne** (sans clé, sans réseau, ou le réglage coupé) : les ordres courants compris en français et en anglais — poser, décoller, circulariser, amarrer, la cible, le train, le temps, les vues, la carte, sauvegarder, annuler, téléporter en orbite, oublier, et les ordres du leader à sa patrouille (rejoignez, une formation — losange, échelon droite ou gauche, finger four, triangle, ligne de front, colonne, patrouille étalée —, le passage en losange, serrez, écartez, attaquez ma cible, engagez, couvrez-moi, attente ici, retour base, dégagez à gauche ou à droite) — exécutés par les mêmes outils ; une question garde ses phrases écrites.

### Phase 2 : le super-agent

- **Il sait tout du vol** (`get_telemetry`) : l'attitude, l'air, les commandes, ce que chaque autopilote commande (l'inclinaison et l'incidence de la rentrée, le profil et le PAPI de l'approche, la poussée en cours), l'étape du hub et ses écarts.
  Les consignes précisent leur référence : `sfCommand.groundSpeedMs`, `pathDeg`, `trackDeg` sont la vitesse sol, la pente et la route ; l'approche expose `heightOverThresholdM`, `commandedPathDeg`, `groundSpeedMs`, `airspeedMs` et `aimAlongM` (point visé le long de la piste, depuis le seuil). La descente expose `vHorMs` (norme du vecteur), `vVertMs` (positif vers le haut), `sinkMs` (positif vers le bas) et `doi`. L'amarrage expose `closingMs` et `askedClosingMs`, signés dans le même repère tournant du port cible : une valeur négative indique un recul.
- **Il se réveille** : ses réflexes (fin d'un autopilote, phases de la rentrée, alerte grave, écart, rapport de vol) et les règles qu'on lui demande (« toutes les 10 minutes, vérifie le carburant », « à chaque étape, annonce-la »). Un réveil par événement ; il peut se taire. Un réveil : six étapes au plus, son budget de l'heure revu avant chacune, la dépense du tour comptée — il s'arrête en le disant (« Mon budget de l'heure est dépensé ») ; avant le 13 nov. 2026 (audit TA-06) il gardait les 24 étapes d'une question du pilote et ne regardait le budget qu'à son départ. **Un réveil ne fait rien d'irréversible** (décision de Sam, 13 nov. 2026) : comme un tour qui a lu du texte du dehors, il ne peut ni effacer, charger ou importer une sauvegarde, ni changer sa mémoire, ses règles, ses savoir-faire ou ses réglages `tars…` — il le dit, le pilote le demande lui-même. Aucun réveil pendant que le jeu est hors de vue (onglet masqué) ni tenu par la pause en solo (13 nov. 2026, audit TA-06 : une règle « toutes les 5 min » dépensait onglet oublié, jeu en pause) ; une règle échue pendant ce temps le réveille au retour. Dans sa mémoire, un réveil muet (« — », rien fait) ne reste pas ; les autres y restent en une ligne (« (woken by your reflex "fuel" — fuel → low (12 % left)) »), pas comme si le pilote avait dit le texte de la règle (audit TA-16, 13 nov. 2026 : les 24 échanges gardés se remplissaient de réflexes). Réglages : Réflexes et réveils, Budget par heure (0,05 $). Onglet Réveils de sa console : chacun activable.
- **Ses sous-agents** : jusqu'à 4 copies en parallèle, en lecture et en calcul seulement ; seul TARS agit.
- **Il montre** le graphe du hub et le couloir de rentrée en direct, ses propres canaux (inclinaison, incidence…) ; « vue vaisseau » ramène la caméra au vaisseau.
- **Sa console** se déplace par sa poignée ⠿ (en haut à droite ; sa place est gardée, un double clic la remet), s'agrandit, se replie ; ses onglets : Échange, Agents, Réveils, Mémoire.

### Phase 3 : ce qu'ont les grands agents

- **Les commandes « / »**, complétées en tapant (↑ ↓, Tab, Entrée) : /help, /clear, /compact, /model, /mode, /plan, /cost, /budget, /status, /telemetry, /show, /stop, /undo, /retry, /export, /memory, /forget, /agents, /wakes, /reflexes, /voice, /skill, /dock, /login, /key, /logout, /deepgram.
- **Tout le jeu en commandes**, exécutées sans le modèle (sans coût), leurs arguments complétés : /target, /view (et /cockpit, /chase, /shipview…), /autopilot, /land, /entry, /takeoff, /dock, /hold, /throttle, /gear, /flaps, /brake, /sas, /mission, /maneuver, /teleport, /warp, /pause, /date, /map, /panel, /sky, /save, /load, /scene, /set, /quality, /press, /places, /weather… et /tool pour n'importe lequel de ses outils (« /tool place_ship mode=orbit body=mars altKm=300 »).
- **@** complète un corps, un site, un écran, un réglage ; **↑ ↓** rappellent les questions passées.
- **Ses modes** (Maj+Tab, /mode) : Agir (sans confirmation), Proposer (il propose chaque plan avant d'agir), Observer (il lit et montre, n'agit pas).
- **Sa liste de tâches** pour une tâche en plusieurs étapes, cochée en direct.
- **Les savoir-faire** : « /skill save nom » garde la dernière demande ; « /nom » la rejoue ; il peut en créer lui-même.

### Phase 4 : le copilote de chasse

Plan : [`PLAN-AVIATION-AAA.md`](PLAN-AVIATION-AAA.md) (I1–I4, S1–S3) ; les fiches : [`progress/aviation/`](progress/aviation/) (I1 à I4, S1 à S3, [ECOLE-RESEAU](progress/aviation/ECOLE-RESEAU.md)). En F-35, TARS est le navigateur en place arrière, l'instructeur et l'ailier. Ses outils :

| Outil | Actions | Ce qu'il fait |
|---|---|---|
| `f35` | `fields`, `prepare`, `challenges`, `fly`, `abort`, `figures`, `figure` | les vols du F-35 : les terrains de départ ; un vol préparé et lancé (`field` : OACI ou nom ; `start` : `runway` aligné, `final` à 15 km, `cruise` à 40 km ; `hour` : celle du terrain ; `weather` ; `fuel` 0,05–1 ; `dest` : un plan de vol vers un terrain d'arrivée) ; les défis (Mach Loop, Rainbow Canyon, le slalom, les atterrissages, la voltige) et les combats avec leurs records et médailles, l'un lancé, abandonné ; les dix figures de voltige, une figure (ou `box` : cinq d'affilée, sur 100) en `watch` (l'autopilote la vole) ou `fly` (le pilote, noté sur 20) |
| `lesson` | `list`, `guided`, `demo`, `try`, `open` | l'école de vol (18 leçons : premier vol, tour de piste, atterrissage, ILS, Case I, patrouille, interception, canon, les dix figures). **L'école spatiale avec elle** (28 déc. 2026) : `list` donne aussi les leçons des vaisseaux, chacune avec son appareil (`craft`), lancées par les trois mêmes actions. **`guided`** (par défaut pour « apprends-moi… ») : TARS vole la première partie en disant chaque étape, puis « à vous les commandes », l'instructeur regarde, corrige et débriefe. **`demo`** : TARS vole **toute** la leçon, la part du pilote comprise, avec ses propres mots ; notée d'un toast, sans fenêtre de débriefing ; une démo qui n'avance plus depuis 90 s est abandonnée et le dit. **`try`** : le pilote seul, l'instructeur regardant. Une leçon lancée, TARS dit une phrase et ne touche plus au vol |
| `mission` | `list`, `fly`, `create`, `modify`, `status`, `abort`, `map`, `edit`, `link` | les missions notées sur 20 (celles du jeu, du pilote, les vues d'exception `view-…`, et celles des vaisseaux avec leurs défis : un chapitre de la campagne encore fermé est refusé, comme dans son menu) ; une mission composée d'après les mots du pilote (JSON : unités, objectifs `reach`/`destroy`/`escort`/`protect`/`identify`/`land`/`qual`/`show`, déclencheurs, départ, rôles d'équipe, heure, météo), ou modifiée (champs remplacés, unités/objectifs/déclencheurs fusionnés par id, `remove` ; une mission du jeu modifiée devient une copie du pilote) ; la carte de mission, l'éditeur, le lien à partager |
| `traffic` | `list`, `info`, `intercept`, `join`, `stop` | les avions autour (l'image radar du F-35 en vol, sinon le trafic entendu : vrai trafic, joueurs de la salle, ailiers, combat) avec indicatif, type, distance, relèvement, horloge, altitude, aspect ; l'interception volée (la course, la rejointe, l'ombre 300 m derrière à gauche — ne pas toucher aux commandes ensuite) ; **`join`** : sur un joueur de la salle, **son aile**, la formation volée pour nous à la première place libre (ses ailiers IA et les autres joueurs sur son aile comptés ; loin de plus de 20 km, d'abord placé à côté de lui) ; sur un avion de ligne, notre place dans la formation choisie ; sinon son ombre |
| `flight_lead` | `wingmen`, `order`, `status` | la patrouille qu'il mène : 0 à 3 ailiers IA (Deux, Trois, Quatre), posés comme dans le Labo (gardés, annulables — audit TA-21) ; un ordre dit à la radio — `rejoin`, `shape` (`echelonR`, `echelonL`, `fingertip`, `vic`, `diamond`, `line`, `trail`, `spread`), `tighten`, `loosen`, `attack` (son verrou), `engage`, `cover`, `hold`, `rtb`, `breakL`, `breakR`, `show` (le losange serré d'un passage, la caméra fly-by) ; l'état de la formation |
| `weapons` | `status`, `threats`, `bogey_dope`, `select`, `lock`, `radar`, `fire`, `gun`, `countermeasures` | les armes et le radar (une rafale `gun` dure son temps de vol, pas d'horloge murale : la pause la tient — audit TA-21) : les emports (AIM-120, AIM-9X, GBU-32, JSM, obus, leurres), les dégâts, le mode et le verrou ; l'image tactique (missiles sur nous, hostiles en BRAA, dernières annonces) ; la *bogey dope* demandée à Darkstar ; une arme, un verrou par nom, RWS/TWS/STT ; le tir (il renvoie ce qui reste), une rafale de 0,2 à 3 s, leurres et paillettes — armes actives en combat ou en mission seulement ; il tire quand le pilote l'ordonne |
| `knowledge` | `search`, `read` | sa base aéronautique (`f35`, `basics`, `energy`, `bfm`, `formation`, `carrier`, `ils`, `emergencies`, `radar`, `weapons`, `traffic`) : les sections qui répondent à une question, ou une page entière / une section par un mot de son titre ; en français ou en anglais |
| `jet_autopilot` | `alt`, `hdgDeg`, `spd`, `ap`, `athr`, `lnav`, `vnav` ; A320 : `fcuKnob`, `fcuOp`, `fcuN`, `fcuValue` (SI), `fcuButton` | l'autopilote de l'avion (F-35, A320 — son FCU) : les sélecteurs (altitude au-dessus de la mer [m], cap vrai [°], vitesse air [m/s]), AP et A/THR engagés ou coupés, le guidage du plan de vol — **les mêmes actions que la console d'équipage** (`controller/jet-ap-acts.ts` : `ap.set`, `ap.engage`, `ap.nav`), jamais la manette ni la postcombustion (depuis le 13 nov. 2026, audit TA-03). Pour l'A320, tout son FCU depuis le 2 déc. 2026 (PLAN-CREW-COCKPIT CK2, `controller/fcu-acts.ts` : chaque bouton tourné, réglé, poussé ou tiré, chaque bouton-poussoir ; la réponse donne la FMA), comme l'ordre `ap.fcu` de la console. Les volets de `controls` passent par le levier (l'A320 : CONF 0, 1, 2, 3, FULL, dit — TA-10) |
| `jet_mode` | `orbit`, `hold`, `tf`, `tanker`, `refuelMode`, `off` | les modes de l'autopilote : orbite sur un point, hippodrome d'attente, suivi de terrain (100, 150, 300 m sol), le ravitaillement en vol (TEXACO 11 à 25 km ou tout près — `near` —, tuyau droit ou gauche — `side` —, perche dans le panier en automatique, assisté ou manuel — `refuelMode`) |
| `approach` | `ils`, `clear`, `off`, `status`, `runways`, `procedures`, `list`, `select`, `auto`, `state` | l'ILS volé par l'autopilote jusqu'à l'arrêt, noté sur 20 (attente au point initial possible) ; les procédures de départ et d'arrivée du plan de vol ; les approches d'un terrain (aux États-Unis celles publiées par la FAA — CIFP —, ailleurs les ILS réels de nav.dat, construites ailleurs, avec leur source), l'approche choisie, sa transition (`via` : « ARCHI », « none ») et sa raison (PLAN-APPROCHES) |
| `carrier` | `spawn`, `qual`, `land`, `recover`, `takeoff`, `status`, `clear` | les porte-avions (Ford, Kiev, Implacable) et leurs frégates ; une qualification (jour, nuit, mer forte) ; posé sur le pont ; la récupération (le F-35B à la verticale, le F-35C sur les brins par son cas I, II, III ou en ligne droite) ; le décollage du F-35B |
| `flight_plan` | `show`, `add`, `remove`, `clear`, `cruise`, `direct`, `nav` | le plan de vol (points par code OACI, nom, adresse ou coordonnées, contraintes d'altitude et de vitesse, croisière, réserve), LNAV/VNAV |

- **Les menaces annoncées** (`game/threats.ts`, réglage *Annonces des menaces*, activé par défaut) : en combat il annonce lui-même un missile tiré sur nous (horloge, distance, quoi faire — dégagement, leurres ; un SAM : au travers, paillettes), le même à moins de 3 km, sa fin (leurré, évité), un coup reçu. Les missiles et les coups coupent ce qui se dit ; le reste attend 3 s. Les amis et les neutres ne sont jamais annoncés.
- **Les rôles de la radio** (`game/radio.ts`, réglage *Rôles radio*, activé par défaut) : l'ailier (AILIER), l'AWACS **Darkstar** (les bandits nouveaux par leur BRAA, les groupes, les sites SAM, les victoires, la *bogey dope*), le porte-avions **Mother** et son officier d'appontage **Paddles** parlent chacun de sa voix (Deepgram, ou une autre voix du système), leur nom en sous-titre. TARS ne garde que ce qui est à lui (les missiles sur nous, les coups) ; Paddles coupe les autres. Les annonces qui concernent notre avion partent à la salle (« Ana — Roger ball. ») ; Darkstar n'est pas partagé. Coupé : tout repasse par la voix de la tour et TARS reprend la situation.
- **Le son et les alarmes** (outil `sound`, 23 déc. 2026) : l'état du mixeur, un canal réglé ou coupé, la musique (coupée par défaut), le casque ; « c'est quoi cette alarme ? » : son nom, sa raison et quoi faire, les dernières aussi ; les faire taire ; en écouter une.
- **Sa base de connaissances** (`ai/knowledge.ts`, I1) : pour toute question d'aviation (un chiffre, une procédure, une tactique), il la cherche avant de répondre. Les pages : [`aviation/fr`](aviation/fr/), [`aviation/en`](aviation/en/).

## Les outils de test (`__bh`)

| Outil | Rôle |
|---|---|
| `__bh.voice` | `say(ligne)`, `said` (ce qui a été dit), `asked` (ce qui a été demandé), `queue`, `stop()` |
| `__bh.capcom` | `blackout` |
| `__bh.mixer`, `__bh.alarms` | la console du son et les alarmes ([AUDIO.md](AUDIO.md)) — ce que fait l'outil `sound` |
| `__bh.music` | `moment`, `notes`, `ticks`, `rendering` (où se font les notes — J7-8b), `abRender` (l'A/B page/worker) |
| `__bh.tarsVoice` | `phonemes`, `synthesize`, `robotVoice` : la voix de TARS rendue hors ligne (sa mesure) |
| `__bh.tars` | `agent.ask(question)`, `agent.last` (ses actions), `agent.lastText`, `memory`, `tools()` |
| `__bh.flight.school.state()` | la leçon en cours : l'étape, son temps, ce qu'il en reste, depuis quand elle stagne |
| `__sound.busLevels()`, `__sound.busSpectrum(bus)` | les niveaux et les spectres des bus (voix, musique…) |

## Les tests

- **Unitaires** :
  - `voice` (la file, la voix choisie) ;
  - `callouts`, `capcom`, `score` ;
  - `tars-voice` (phonèmes, synthèse), `tars` ;
  - `openrouter` (clé, PKCE, échange, appels, coût, alias, rationnement) ;
  - `tars-agent` (arguments, un tour, ses bornes, la mémoire, les réveils, le budget, les sous-agents, les commandes et leurs complétions), `tars-tools` (noms, sites, touches, réglages, ordres hors ligne, télémétrie) ;
  - `knowledge` (onze pages par langue, leurs sections parallèles, une question trouvant sa section), `threats` (horloge, BRAA, la veille d'un combat), `radio` (les rôles reconnus, leurs voix, le partage), `course` et `instructor` (les leçons, leurs étapes, la démonstration entière).
- **e2e** :
  - `voice` (les sous-titres, l'ordre) ;
  - `callouts` (le posé d'Edwards : les hauteurs dans l'ordre, minimums, la tour, l'arrêt des roues) ;
  - `music` (Miller, le tic-tac, le silence) ;
  - `tars-voice` (la voix robot jouée, coupée) ;
  - `tars` (F6, vraie saisie) ;
  - `tars-online` (réseau simulé dans la page) ;
  - `tars-agent` (modèle simulé, 11 cas : un ordre, une erreur corrigée, l'arrêt, la mémoire, la présence, la proposition, les réveils, la console, les commandes « / » et les commandes de jeu sans appel au modèle) ;
  - `tars-agent-live` et `tars-eval` (le vrai OpenRouter, `TARS_LIVE=1` : le banc court ; `TARS_LONG=1` : les longs vols) ;
  - `tars-reach` (les vols du F-35, le plan de vol, la musique, les sauvegardes, les pages) ;
  - `copilot` (TARS en direct en combat : le verrou, le tir, les menaces ; le vrai trafic au-dessus de Paris, une interception ; une mission modifiée) et `radio` (deux pages d'une salle : Darkstar, l'ailier, Mother, Paddles, entendus par l'autre) ;
  - `school-demos` (chaque démonstration de l'école lancée par de vrais clics, surveillée toutes les 2 s : échec si elle stagne 45 s, si une étape finit par son temps maximal, si un débriefing, la pause ou « appareil perdu » apparaît ; `DEMOS=landing,circuit` pour un sous-ensemble).
- **Mesurer une voix**
  - Whisper (`faster-whisper`, modèle « small ») ;
  - 0,4 s de silence autour de chaque phrase ;
  - un décodage déterministe ;
  - la mesure validée d'abord sur les voix du système.

La carte au sol est locale, au zoom 18 initial : `/mapzoom 18` ou `interface({mapZoom:18})` ouvre et règle
le planisphère d’un personnage ou d’un vaisseau posé. `get_state.localMap` et `get_telemetry({groups:["map"]})`
exposent coordonnées, zoom, source disponible, déplacement du centre et coût CPU. L’événement `map` suit
l’ouverture et le zoom. Le groupe `streaming` indique l’avance des chargements dans la direction du vol,
bornée à six secondes et 650 m. [Analyse et validation](CORRECTIONS-DETAILS-SOL-VOL.md).

Le planisphère au sol fonctionne sur toutes les surfaces marchables. Le zoom va de 0 à 21 ; les atlas
planétaires disponibles sont réutilisés, et les mondes sans atlas affichent un quadrillage explicite.
L’état `map` indique aussi `radiusM` et `sourceStatus` (`ready`, `loading`, `unavailable`).

Les volumes de collision des arbres et bâtiments se visualisent en rose à pied sur Terre (éteint par défaut) :
`/set sceneryHitboxes true` (désactiver avec `false`), ou `set_settings` avec la même clé.
`find_settings("hitbox")` retrouve l’interrupteur et `get_state.sceneryHitboxes` indique son état.

Le mode aéroport enrichi est accessible avec `airport_activity` : sans argument, il lit le réseau cartographié,
la météo réelle et la provenance des avions (`observed`, `reconstructed`, `synthetic`), leur crabe, vitesse dans l'air
et âge des données. `enabled: false|true` désactive/réactive uniquement les mouvements complémentaires.
Les observations restent prioritaires. Même action dans le panneau aéroport et `__bh.airport.activity(enabled?)`.

# Le son

Presque tout est synthétisé en direct par la Web Audio API. Font exception les enregistrements de l'A320 (FlightGear, `assets/a320/sounds`), les voix Deepgram (TARS, la radio) et celles des joueurs, qui arrivent par le réseau. Plan : [`PLAN-AUDIO.md`](PLAN-AUDIO.md) (M6, S1–S8).

## Une seule sortie (23 déc. 2026)

Tous les sons du jeu passent par **un canal du mixeur, puis par le master** : un seul endroit pour le volume, le muet, le solo et l'atténuation sous une voix. Une source n'a pas de volume à aller lire, et pas d'autre chemin vers la sortie.

- **La règle est pure** (`src/audio/mixer.ts`) : les réglages du joueur entrent (`mixOf`), le gain de chaque canal sort (`gainsOf`). Le moteur ne fait qu'écrire ces gains.
- **Les canaux** :

| Canal | Réglage (défaut) | Ce qu'on y entend | Baisse sous une voix |
|---|---|---|---|
| Alarmes | `soundAlerts` (0,8) | les alarmes, l'alerte missile, les alertes propres de l'A320 | non |
| Voix | `soundVoice` (0,9) | TARS, les annonces, la radio, les joueurs | non |
| Moteurs et RCS | `soundEngines` (0,9) | l'appareil piloté : moteurs, propulseurs, canon | oui |
| Monde | `soundWorld` (1) | vent, pluie, mer, tonnerre, bangs, explosions, piste, les autres appareils, les stations | oui |
| Cabine | `soundAmbience` (0,5) | la vie à bord, les roues, les craquements, la respiration | oui |
| Calculateur | `soundBeeps` (0,8) | SAS, maintiens, autopilotes, radioguidage, l'ordinateur de bord Linux | non |
| Interface | `soundUi` (0,35) | les clics, le scanner | non |
| Musique | `soundMusic` (0,6), `music` (**coupée par défaut**) | la musique | oui |

- **Le muet** (`sound`) met le master à 0 et arrête la voix ou l'enregistrement en cours. Il coupe aussi la parole du navigateur, qu'aucun graphe audio ne porte : son volume vient du même mixeur (`outsideVoice`). Rien de nouveau n'est ensuite lancé, et après 3 s le thread audio s'endort, sauf si le micro est écouté à travers lui (`hold`).
- **La console** (`src/audio/console.ts`) porte les actions, une seule fois pour tous : le panneau **Son et alarmes** (menu ⋯, `src/ui/soundpanel.ts`), le bouton haut-parleur, l'outil `sound` de TARS et `__bh.mixer`.
- **Le solo** (« quel est ce bruit ? ») laisse un seul canal. Ce n'est pas un réglage : il part avec le panneau.
- **Hors du mixeur, et pourquoi** : la page de l'équipage (`src/crew/radio.ts`, un autre appareil) ; la capture du micro (`ai/deepgram.ts`, sortie silencieuse) ; l'élément audio muet dont Chrome a besoin pour décoder une voix WebRTC (`ui/netvoice.ts`). `tests/sound-console.test.ts` refuse tout autre `AudioContext`, `.destination`, `new Audio` ou `speechSynthesis.speak` dans `src/`.

## Alarmes

**Quand une alarme sonne, son nom, sa raison et quoi faire sont écrits**, dans toutes les vues.

- **Le registre** (`src/audio/alarms.ts`, `ALARMS`) : les 18 alarmes du jeu, chacune avec sa gravité, son rang, son nom, sa raison, sa consigne et sa tonalité (ou `null` : l'enregistrement de l'A320 la joue).
- **La table** (`AlarmBoard`) : une alarme n'est pas allumée puis éteinte. Celui qui voit sa condition la **lève à chaque image** ; le pas de la table prend ce qui a été levé depuis le dernier. Condition finie, appareil quitté, étape en panne : plus rien ne la lève, elle s'arrête. Une alarme ne peut donc pas rester à sonner.
- **Une seule sonne à la fois**, la plus grave. Les autres sont écrites par leur nom.
- **Ce qui sonne est ce qui est écrit** : le même pas donne la tonalité (jouée par `engine.ts alarmTone`) et la liste (écrite par le bandeau `src/ui/alarmstrip.ts`).
- **Une alarme ponctuelle** (`event` : un départ de missile, le carillon simple de l'A320) sonne une fois et reste écrite 6 s.
- **Une alarme trop brève pour être lue** reste écrite 3 s, avec la mention « Terminée », sauf si l'on change d'appareil : ses alarmes partent avec lui, comme ce que disait la radio d'un combat fini. L'A320 posé sur sa piste donne ainsi 0,4 s de carillon.
- **« Faire taire »** (le bandeau, Entrée, le panneau, TARS) : ce qui sonne se tait tant que sa condition dure, et ne resonne que si elle revient après 2,5 s d'absence. Une nouvelle alerte rouge sonne tout de suite. Sur l'A320, le même geste éteint MASTER WARN et MASTER CAUT.
- **En pause**, rien ne sonne ; ce qui était en cours reste écrit.
- **En suivant un autre joueur**, aucune alarme de notre appareil n'est levée (`info.followed`) : son vol a les siennes, chez lui.
- **Interface masquée** (⇧H), le bandeau s'affiche tant que l'alarme sonne. Il n'apparaît jamais sur l'image d'un film.
- **Le bureau** (`src/audio/alarmdesk.ts`) tient les alertes du vol et l'alarme maître. Elles étaient calculées par le HUD qui les dessinait : HUD masqué, l'alarme maître pouvait sonner sans fin et sans nom.
- **Le panneau** garde les 20 dernières (« qu'est-ce que c'était ? ») et le catalogue complet, chaque alarme avec son bouton « Écouter ».

Ajouter une alarme : une ligne dans `ALARMS` (avec son rang), son français dans `src/i18n/fr-sound.ts`, et `alarms.raise(id)` à chaque image où sa condition est vraie.

## Coût

Un graphe audio calcule tout ce qui est relié à la sortie, entendu ou non. Les voix continues vivent donc dans des **groupes** (`src/audio/voicegroup.ts`) : créés au premier besoin, branchés tant qu'on les entend, débranchés 5 s après. À chaque image, un paramètre n'est écrit que s'il a changé de plus de 0,1 % (`put`), et `settle()` clôt l'image en lâchant toute voix que plus personne ne demande.

Mesuré par `bun scripts/audio-bench.ts` (M1 Max, Chrome sans fenêtre, 20 s × 5, le meilleur, panners à puissance constante, 23 déc. 2026) :

| Scène | Thread audio avant | après | Page, par image avant | après | Écritures par image avant | après |
|---|---|---|---|---|---|---|
| Caméra libre | 8,73 % | 0,30 % | 81,3 µs | 1,2 µs | 91 | 0 |
| Orbite, au repos | 8,92 % | 1,21 % | 94,8 µs | 1,2 µs | 91 | 0 |
| Pleine poussée | 9,54 % | 3,72 % | 80,5 µs | 2,2 µs | 91 | 0 |
| RCS, 6 grappes | 11,85 % | 5,41 % | 111 µs | 1,8 µs | 109 | 0 |
| F-35 en croisière | 8,92 % | 3,63 % | 90,3 µs | 2,3 µs | 91 | 0 |
| Drone en stationnaire | 9,72 % | 4,34 % | 133,7 µs | 2,5 µs | 115 | 0 |
| Pluie, en cabine | 8,96 % | 3,04 % | 98,3 µs | 1,8 µs | 91 | 0 |

Le pourcentage est la part d'un cœur. Le premier geste coûte 5 ms au lieu de 64. Les scènes du banc sont tenues : en vol, les paramètres qui bougent sont écrits. Avec le casque (HRTF), l'après va de 0,39 % (caméra libre) à 5,92 % (RCS). Le coût sur kerr-mini et sur louis-pc n'est pas mesuré.

**Piège du nœud débranché** : Chrome ne calcule plus un nœud dont toutes les entrées dorment, et ses `setTargetAtTime` restent en file. Un appareil qui passe, moteur coupé, en ajoutait des dizaines par seconde, et la valeur relue était périmée. Tant que le bus dort (`idle`), `put` pose donc la valeur au lieu de l'approcher : une seule écriture en file.

**Piège du mono** : un panner à puissance constante rend une entrée mono 3 dB plus bas qu'une entrée stéréo. Le bus des moteurs est fixé à deux canaux, sinon son niveau dépendrait des voix endormies.

## Preuves

| Preuve | Ce qu'elle établit |
|---|---|
| `tests/verify/sound-explore.test.ts` (explorateur) | le vrai moteur, le directeur, la table, la console, les voix et l'ordinateur de bord, sur un graphe Web Audio factice (`fake-audio.ts`) : toutes les suites de trois actions parmi 30 (avec la mer, 30 déc. : 4 645 états, 13 516 transitions) tiennent SND-1 à SND-7 |
| ses neuf témoins | un défaut réinjecté de chaque sorte est vu (un contexte à part, un envoi qui contourne le canal, une parole sourde au muet, une alarme sans nom, une alarme qui reste…) |
| `tests/sound-engine`, `sound-alarms`, `sound-console` | chaque règle à sa limite ; la garde du texte de `src/` |
| le banc de mutation, domaine `sound` | 197 défauts plausibles vus sur 201 (98,0 %, seuil 90) ; les quatre autres : une garde qui évite un travail en double |
| `tests/e2e/sound-control.e2e.test.ts` (contract) | les mêmes règles sur le vrai graphe de Chrome, par de vrais clics |
| `__bh.mixer.check()` | les invariants SND-2, 3 et 5 lus dans le jeu en marche ; `[]` : tout tient |

Les invariants : **SND-1** une seule sortie, par un canal et le master ; **SND-2** muet = silence ; **SND-3** chaque bus au niveau de son canal ; **SND-4** aucune alarme perdue ni laissée à sonner ; **SND-5** ce qui s'entend est ce qui est écrit ; **SND-6** aucune voix coincée ; **SND-7** des ressources bornées, et rien de lancé quand le son est coupé.

## Les fichiers

| Fichier | Rôle |
|---|---|
| `src/audio/engine.ts` | le moteur sonore : les bus, les voix continues (moteur, RCS, cabine, sol, station, vent, plasma), les signaux ponctuels (bips, vannes, crissements, bang, amarrage…), les mesures |
| `src/audio/mixer.ts`, `console.ts` | pur : le mixeur, ses canaux ; la console, ce qu'on peut faire au son (panneau, TARS, `__bh`) |
| `src/audio/alarms.ts`, `alarmdesk.ts`, `src/a320/sound/alarms.ts` | pur : le registre et la table des alarmes ; leur bureau ; les enregistrements de l'A320 qui sont des alarmes |
| `src/audio/voicegroup.ts` | un groupe de voix qui dort quand on ne l'entend pas |
| `src/audio/samples.ts` | les enregistrements joués (l'A320, les carillons) |
| `src/audio/director.ts` | le directeur : lit le vol à chaque image et le traduit en état pour le moteur (`EngineState`) et en signaux |
| `src/audio/sea-voice.ts` | pur : la voix de chaque vague, du ressac, du clapot et du bord de l'eau ; quelle voix suit quelle vague |
| `src/audio/space.ts` | pur : un point du vaisseau dans le repère de l'oreille, la vue à bord ou dehors, la vitesse du son, le Doppler, l'absorption de l'air |
| `src/audio/rocket.ts` | pur : le moteur-fusée granulaire (le cœur de l'AudioWorklet) |
| `src/audio/engine-worklet.ts` | les AudioWorklets, servis en `audio-worklet.js` (comme les workers) : le moteur-fusée (`kerr-rocket`) et le micro de l'oreille de TARS (`kerr-mic`, des parts de 1 024 échantillons pour `ai/deepgram.ts`) |
| `src/jets.ts` | pur : quels propulseurs tirent et à quel niveau — partagé avec le rendu des panaches ; les grappes RCS |
| `src/audio/voice.ts` | pur : la file des voix (priorités, coupures, répétitions, lignes périmées), qui parle (`Speaker`), le débit et la hauteur de chacun ; la parole du système |
| `src/game/radio.ts` | pur : les rôles de la radio du vol (tour, ailiers, AWACS Darkstar, Mother, Paddles), le rôle d'une annonce reconnu à ses mots, la voix Deepgram de chacun |
| `src/ui/netvoice.ts` | la voix des joueurs d'une salle (WebRTC) : le micro envoyé, la voix des autres jouée par une radio |
| `src/audio/music.ts`, `score.ts`, `music/`, `formant.ts`, `g2p.ts`, `deepgram-voice.ts` | la musique, la voix robot de TARS, les voix Deepgram — voir [`TARS.md`](TARS.md) |
| `src/system/cpu-worker.ts` (tâches `notes`, `ir`) | les notes rendues de la musique et les réponses impulsionnelles de ses réverbérations, hors du thread de la page (PLAN-J7 J7-8b) — le chemin : [`TARS.md`](TARS.md) « La musique » |

## Le graphe

```
alarmes, bips ────── panner (le tableau, en cabine) ─┬──────────────────────────────┐
(chaque flèche part du bus d'un canal : c'est lui qui porte le volume)
moteur, turbofan, canon ── panner (tuyères) ─ air ─┐ │                              │
RCS (une voix par grappe, panner chacune) ─────────┼─┼→ écoute ─ passe-bas ─ coque ─┼→ master → compresseur → limiteur → sortie
sol (roulement, pneus, freins), station, vent,     │ │   (cabine : modes de coque)  │
plasma, buffeting ─────────────────────────────────┘ │                              │
ambiance (vie à bord, ventilation, roues, respiration, craquements) ───────────────┤
interface (clics) ─────────────────────────────────────────────────────────────────┤
voix (TARS, la radio et ses rôles, les joueurs) ───────────────────────────────────┤
musique ───────────────────────────────────────────────────────────────────────────┤
explosions (en retard du trajet du son) ───────────────────────────────────────────┘
```

## L'espace sonore

- **Le repère** : un point `p` du vaisseau (x à gauche, y en haut, z vers le nez) est en `S·p + t` dans le repère de la caméra (`mounts.ts shipToCamera`, ou `renderer.shipPlace` pour un spectateur) ; Web Audio regarde vers −z : on retourne z.
- **Les panners** : à puissance constante par défaut (enceintes) ; **HRTF** avec le réglage « Casque (son 3D) ».
- **Les vues** : le **cockpit** et la **cabine** entendent le vaisseau de l'intérieur ; les fixations de coque (dorsale, ventre, nez, amarrage) par la structure ; les autres de dehors. Dans le vide, dehors : une licence de jeu (assourdi, plus loin).
- **Le Doppler** : selon la vitesse radiale *du vol* (divisée par l'accélération du temps), la vitesse du son de l'air (aucun dans le vide), tenu à une octave.
- **L'air** : un passe-bas selon la distance (20 kHz près, ~4 kHz à 1 km).

## Les sources

| Source | Où | Ce qui la commande |
|---|---|---|
| Le moteur (granulaire : la turbulence en grains, le crépitement des ondes de Mach dans l'air) | aux tuyères | la poussée appliquée, l'air, le Doppler |
| Un lancement (PLAN-NAVETTE N6e) | là où était la fusée quand elle a fait ce bruit, placé au panner ; **en retard du trajet du son** : 5 s à 1,7 km, 14 s de la plage ; à bord, tout de suite, par la structure ; une caméra qui vole avec elle l'entend sans retard | `src/launch/sound.ts` (`LaunchEar` garde 90 s de ce que les moteurs ont fait), `controller/launchcine.ts` ; `EngineState.launch` : le grondement et le crépitement des boosters, l'eau sur le pas ; la voix de la fusée porte les moteurs principaux ; `launchCue` : l'allumage, les boulons, la séparation, le réservoir, chacun une fois, à son arrivée. Il secoue aussi l'image et la manette quand il arrive |
| L'hélicoptère d'un autre joueur (28 déc. 2026) | le plus proche des autres à moins de 4 km, à sa place : la voix du nôtre (`audio/heli-voice.ts`), son Doppler | son échantillon (`controller/netcraft.ts` `otherHeliVoice`) : le régime du rotor, le pas pour la charge et la puissance (**estimées**), le palonnier, la vitesse ; muet rotor arrêté |
| Le RCS | chaque grappe à sa place (6 sur le Ranger) ; vannes au départ et à l'arrêt ; sous 3 % de poussée demandée, des bouffées de 0,1 s (à 85 % de leur poussée, au plus toutes les 5 s) — les corrections fines d'un amarrage entendues (5 déc. 2026) | `jets.ts` — les mêmes jets que les panaches |
| La mer (30 déc. 2026) | chaque vague qui casse à sa place, quatre voix au plus, les plus fortes ; le bord de l'eau le plus proche ; le ressac de toute la côte et le clapot du large, sans place | `renderer.seaHeard()` (`sea/near-sea.ts heard()`, dix lectures par seconde) puis `audio/sea-voice.ts` : la hauteur de la vague (son niveau, sa gravité), le moment où elle tombe **moins le trajet du son** (340 m/s), sa largeur ; la vitesse de la nappe au bord ; le vent et la houle. Sous l'eau, rien au-dessus de 420 Hz ; en cabine, assourdie. Loin d'une côte lue, le clapot seul. Niveaux **estimés** |
| La cabine | modes de coque (85 et 170 Hz), ventilation, soupir du régulateur, bips au tableau | la vue, la charge, l'échauffement de la coque |
| La structure | craquements quand la charge change ou pèse ; tics de la coque qui chauffe | la charge ressentie, l'échauffement |
| L'équipage | respiration au-delà de 4 g (grognement de l'anti-g) | la charge ressentie (l'air, sinon la poussée) |
| Le sol | crissement de chaque pneu à son contact, roulement, joints de dalles tous les 15 m, freins, vent au sol | `gearLast` (la charge de chaque jambe), la vitesse, la météo |
| La station | bourdonnement (réseau 60 Hz, pompe 385 Hz, ventilation) au port, par la structure une fois amarré ; amarrage (contact, crochets, six loquets, serrage) et séparation | `dockInfo`, la cible, l'assemblage |
| Le bang | là où le cône de Mach balaie un auditeur immobile (spectateur, survol) : une onde en N | la place et la vitesse de l'appareil vues de l'auditeur, Mach |
| À bord, Mach 1 | les secousses transsoniques (jamais son propre bang) | Mach |
| La navette, sa mécanique (PLAN-NAVETTE N13, 26 déc. 2026) | à sa place sur le vaisseau : le bras à l'épaule, les moteurs de la soute, des mâts, des verrous et de l'anneau, les trois APU au pied de la dérive, l'évent d'oxygène en haut du réservoir sur le pas ; depuis N22 le pas lui-même : le souffle des mâts de queue qui ventilent la navette, ses bras et sa tour tournante, les étincelles sous les moteurs | `src/shuttle/sound.ts` lit les pièces telles qu'elles sont dessinées (`controller/shuttlenoise.ts`) ; six voix `works-…` qui dorment sans cause : le bras (plus aigu quand il tourne vite), les entraînements (400 Hz), l'APU (1 200 Hz à plein régime, son échappement qui pulse), l'évent, le souffle du pas (`pad`, jusqu'à T−6,6 s), les étincelles (`sparks`, T−10 à T−3 s) ; `worksKnock` : le collet, les verrous, le train qui sort puis se verrouille, le mortier du parachute. Mesuré dans la page : −31,6 dBFS au poste arrière, bras en marche |
| La rentrée | le plasma qui gronde, secoué, et le flux ionisé qui siffle | le flux thermique |
| La pluie (PLAN-PLUIE P5) | dehors, son souffle et les gouttes au sol ; en cabine, la verrière tambourinée (plus dense et plus forte avec la vitesse), le souffle à travers la coque ; muette en pause | la pluie où est la vue (`rainView`), la vue (cabine ou dehors), la vitesse |
| Le turbofan du F-35 (son F135) | aux tuyères (placé, son Doppler) ; les voix de la fusée muettes | `EngineState.jet` : le régime (le sifflement du compresseur, un accord de ses étages de ~900 Hz au ralenti à ~3 kHz à plein), la poussée (le rugissement large bande de l'échappement, sa couleur, son grondement grave), la post-combustion (un bruit brun déchiré : son crépitement), la soufflante de sustentation en STOVL (son souffle et le ton de ses pales) ; depuis le siège, rugissement, grondement et PC assourdis, le sifflement par la structure |
| Le pilote du F-35 dans son masque | depuis le cockpit : sa respiration au repos aussi (calme, ~14 par minute), forcée sous la charge, muette en G-LOC, un hoquet quand il revient à lui | la charge à ses yeux (`game/gstrain.ts`) ; réglages F-35 › *Respiration du pilote* et *Effets du facteur de charge* |
| Le buffeting | un grondement grave secoué à travers la cellule, plus fort à bord | le buffeting de l'aile aux grandes incidences, pondéré par la pression dynamique |
| Le combat (F-35) | le canon (le GAU-22/A : un bourdonnement à 55 coups par seconde et leur crépitement) et nos départs de missile aux tuyères ; les alarmes d'un départ ennemi et du RWR (voir « Alarmes ») ; les explosions en retard de leur distance / 340 m/s, plus faibles et plus sourdes au loin (muettes au-delà) ; un coup reçu | le monde du combat (`camera.combat` : les tirs, les missiles, leurs événements) |

**Les messages qui sonnent** : l'amarrage, le désamarrage, le crash et l'arrivée se reconnaissent à leur message, dans la langue du jeu, par `src/game/told.ts`
(26 déc. 2026). Avant, seul l'anglais était lu : en français, l'amarrage, le désamarrage et le crash étaient muets, sans vibration ni secousse.

## Le mix mesuré (S8)

RMS moyen à la sortie (dBFS) et crête, Chrome du labo, volumes par défaut :

| Situation | Master (RMS) | Crête |
|---|---|---|
| Orbite, au repos (cockpit) | −36 | −27 |
| Plein gaz (cockpit) | −14 | −2,3 |
| Plein gaz (poursuite) | −22 | −9 |
| Lacet au RCS (cockpit) | −19 | −2,4 |
| 5 g, respiration (cockpit) | −14 | −2,0 |
| Rentrée, plasma (cockpit) | −21 | −8 |
| Roulage après le toucher (poursuite) | −29 | −16 |
| Bang au survol (Mach 2) | −19 | −0,9 (impulsion) |
| Amarré à l'ISS (cockpit) | −23 | −11 |

Avant ce réglage, le plein gaz depuis le siège tournait à −5 dB RMS, crêtes à −0,5 dB : le limiteur écrasait tout le reste.

Le F-35 (F6, 2026-10-13, `f35-sound`), au sol freins serrés, le canal le plus fort :

| Situation | Cockpit | Poursuite |
|---|---|---|
| Ralenti | −31 | −27 |
| Plein sec | −16 | −19 |
| Post-combustion | −14 | −13,5 |

Crêtes sous −4,8 dB ; depuis le siège, la PC plus douce que derrière l'avion.

## Les voix

Le bus « voix » ne passe pas par la coque : il va droit au master, comme un casque les entend. Qui parle, dans
quel ordre et de quelle voix : [`TARS.md`](TARS.md) (les annonces, le contrôle de mission, TARS).

- **La radio** (`engine.ts radio`) : à son début la tonalité Quindar d'ouverture (2 525 Hz, 250 ms, comme le
  capcom d'Apollo) et le clic du squelch, un souffle dans la bande de la voix tant qu'elle parle, à sa fin la
  tonalité de fermeture (2 475 Hz) et la queue du squelch ; plus de souffle pendant le blackout de la rentrée
  (`radioNoise`). Une voix système (Web Speech) ne passe pas par l'AudioContext : la radio est jouée autour d'elle ;
  une voix Deepgram y passe, filtrée en bande radio (320 Hz–3,4 kHz, une présence vers 1,8 kHz).
- **Les rôles de la radio du vol** (I4, [`progress/aviation/I4.md`](progress/aviation/I4.md)) : la tour, les
  ailiers, l'AWACS **Darkstar** (la situation : les bandits par leur BRAA, les groupes, les sites SAM, les
  victoires, la *bogey dope*), le porte-avions **Mother** et son officier d'appontage **Paddles** (ses appels
  coupent les autres) — chacun sa voix Deepgram (`ROLE_VOICE` : les quatre anglaises différentes, deux en
  français, partagées), sinon une autre voix système de la langue avec son débit et sa hauteur ; leur nom dans les
  sous-titres, la radio autour. Les missiles sur nous restent à TARS. En salle, les rôles qui concernent notre
  avion (ailiers, Mother, Paddles) sont entendus des autres pilotes, son nom devant (« Ana — Roger ball. ») ;
  Darkstar est à chacun. Le réglage *Rôles radio* (F-35) éteint : la seule voix de la tour.
- **La voix des joueurs** (R2, [`NETWORK.md`](NETWORK.md)) : le micro sur chaque lien direct (WebRTC, Opus, écho
  annulé, bruit réduit), ouvert par la voix (par défaut, seuil −48 dBFS), une touche tenue ou toujours ; la voix
  de chacun jouée sur le bus « voix » par une radio (passe-haut 320 Hz, passe-bas 3,2 kHz, une légère
  saturation, un souffle tant qu'il parle) avec les tonalités Quindar à chaque début et fin — option *radio*
  du panneau —, son volume à lui ; deux appareils d'un même réseau ne s'entendent pas (une même pièce : l'écho).
- **Sa vie** (audit TA-24, 13 nov. 2026) : le contexte suspendu onglet caché ou laissé « interrupted » par Safari (un appel, l'audio d'une autre app) repart au geste ou au retour suivant ; les mesures (`busLevels`, l'orbe de TARS qui lit le bus des voix à chaque image) lisent dans des tampons gardés ; le worklet du moteur ne crée aucun objet par bloc de 128 échantillons (`tests/audio-engine-life.test.ts`). Le coût du graphe est mesuré depuis le 23 déc. 2026 (« Coût »).
- **Les voix de Deepgram jouées à mesure** (audit TA-22, 13 nov. 2026) : `sound.playStream` joue chaque morceau d'une ligne dès qu'il arrive, à la suite du précédent, dans la même chaîne d'effets (grain de TARS, voix nette, bande radio — `voiceChain`) ; avant, la ligne entière était attendue (jusqu'à 6,8 s mesurées pour 13,6 s de voix). Premier son entendu ≈ 0,8–1,5 s après la demande ; `sound.voiceGaps` compte les trous (0 mesuré).
- **Sous une voix**, les moteurs, l'ambiance et la musique baissent (`duck(on, by)`, plusieurs sources, la plus basse l'emporte) : de 8 dB sous la voix d'un joueur du salon (`players`) et sous toute ligne dite — TARS, les annonces, la radio — quand les voix sont actives (`voice`) ; de 14 dB pendant que le pilote parle à TARS (F6 tenu, `ear`), et la ligne de TARS en cours est alors coupée. Avant le 13 nov. 2026 (audit TA-13) seule la voix d'un joueur baissait quelque chose. Mesuré par l'e2e `tars-duck` (gains des bus : moteurs 0,90 → 0,36 sous TARS, 0,18 F6 tenu).

## Mesurer

- `__sound.levels()` : le RMS des deux canaux ; `__sound.busLevels()` : chaque bus et la crête ; `__sound.spaceState()` : les panners (moteur, grappes), le modèle, le Doppler, la cabine (modes, ventilation, respiration, compteurs de craquements, crissements, joints, amarrages, bangs), le sol, la station, le plasma.
- Les e2e tournent avec `--mute-audio` : la sortie est muette, le graphe tourne. L'audio démarre sur une touche (`KeyT` deux fois).
- e2e : `tests/e2e/audio-space.e2e.test.ts`, `f35-sound` (le turbofan), `voice`, `radio` (les rôles, deux pages en salle), `net-voice` (la voix des joueurs : le faux micro de Chrome, les Quindar, les moteurs baissés) ; unitaires : `audio-space`, `audio-rocket`, `jets`, `voice`, `radio`.

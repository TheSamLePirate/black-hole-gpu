# Plan — la navette, les hélicoptères et le drone dans une salle

**État (29 décembre 2026) : A1 à A6 faits et vérifiés ; A7 (notre appareil tenu pendant un suivi, §5) : en cours.** Mode : **normal**. Branche `feat/reseau-appareils`.
Il prolonge [PLAN-RESEAU.md](PLAN-RESEAU.md) (R0–R8), [PLAN-NAVETTE-HELICOPTERES.md](PLAN-NAVETTE-HELICOPTERES.md) et
[PLAN-DRONE-SIM-AAA.md](PLAN-DRONE-SIM-AAA.md) (DS11). Le code fait foi.

**Demande de Sam (28 déc. 2026).** « assure toi que tout fonctionne bien avec le réseau (navette spatiale, hélicoptères, drone),
fonctionnent bien et sont bien intégrés. AAA »

## 1. La matrice, telle que lue dans le code le 28 décembre 2026

Chaque case dit ce que **les autres joueurs** voient ou ce que le pilote peut faire dans une salle.
**OK** : marche (preuve) · **DÉFAUT** : faux ou trompeur · **ABSENT** · **s.o.** : sans objet (raison). Le lot est entre crochets.
« lu » : établi par lecture du code, pas encore vu en jeu ; la colonne se met à jour quand un lot le prouve.

| Fonction | Navette | H145 / EC130 | Drone |
|---|---|---|---|
| Pose et mouvement | OK, comme le Ranger (e2e `net-shuttle`, `net-launch`) | OK (échantillon ; e2e `net-heli`, `net-follow`) | OK (e2e `drone-room`, DSIM-7) |
| Visuel complet | OK depuis A1 : soute, train, gouvernes, aérofrein, parachute, bras et sa charge, antenne (`tests/shuttle-net.test.ts`, e2e `net-shuttle`) | pales, portes, charge, flotteurs OK (`tests/heli-net.test.ts`) ; feux et projecteur depuis A3 (`tests/netlamps.test.ts` ; e2e `net-heli`) | OK (châssis, moteurs, hélices) |
| Moteurs, flammes | OK depuis A1 : chaque moteur a son niveau ; une poussée orbitale n'allume que les deux moteurs orbitaux (e2e `net-shuttle`) | s.o. (turbines sans flamme) | s.o. |
| Son | OK depuis A2 : le lancement s'entend à sa distance, 1,5 s après à 520 m (e2e `net-launch` ; pas écouté à l'oreille) | OK depuis A3 : le rotor à moins de 4 km, à sa place (e2e `net-heli` ; pas écouté à l'oreille) | OK (< 300 m) |
| Étiquettes, radar, carte | OK (étiquette, cible, carte 3D) | OK ; sa propre SER depuis A3 | OK ; sa propre SER depuis A3 |
| Collisions et crash | OK dans l'air ; en orbite, contact d'amarrage | OK (coque) ; perdu, reposé sur la piste la plus proche ; reposé par son pilote avant (⇧X), il y reste depuis A5 (e2e `net-modes`) | OK (coque) ; perdu, il se relance seul |
| « Me placer à côté » | OK depuis A2 : au pied du pas, à 520 m ; en navette, sur l'autre pas ; pendant la montée, un refus qui dit pourquoi (e2e `net-launch`) | OK depuis A5 : en vol à son côté, le levier où il s'équilibre ; un appareil trop rapide est refusé avec la raison (e2e `net-follow`) | OK depuis A5 : posé au sol à côté de l'autre, ou sous lui |
| Formation | s.o. : elle plane, moteurs éteints ; refusée, avec la raison (`tests/net-helm.test.ts`) | OK depuis A5 : tenue à 2 m en croisière, 5 m en virage (`tests/heli-form.test.ts`, RHELI-2) | s.o. : deux drones se suivent à vue ; les courses ont leurs couloirs |
| Course (portes) | s.o. : pas de parcours de portes à 400 km/h de finesse 4 | s.o. : les portes sont réglées pour 240 m/s ; son exercice « circuit », noté au temps, se propose à la salle | OK (course de drones) |
| Atterrissage noté | OK depuis A6 : défi « Le seul atterrissage de la navette », proposé à la salle (`tests/shuttle-contest.test.ts`) | OK depuis A6 : leçons et secours proposés à tous, leurs notes au tableau (e2e `net-modes`) | s.o. |
| Coop et missions ensemble | OK depuis A6 : « Une visite à la navette » (e2e `net-modes`) | un secours se vole seul, vu de tous depuis A4 ; pas de secours à deux équipages | s.o. |
| Sauvetage vu par les autres | s.o. | OK depuis A4 : la personne, le radeau, la fumée, la lampe, l'aire, le projecteur (`tests/helinet.test.ts`, RHELI-1, 3, 5 ; e2e `net-heli`) | s.o. |
| Amarrage | navette et ISS : OK (position partagée) ; navette et vaisseaux : OK depuis A2, soute fermée le port est fermé et le dit (`tests/netport.test.ts`, e2e `net-shuttle`, `net-dock`) | s.o. | s.o. |
| Pas de tir, montée | OK depuis A2 : un seul occupant par pas, tours, compte à rebours dans l'étiquette, eau, moteurs, décollage, fumée, largages (RPAD-1…6, e2e `net-launch`) | s.o. | s.o. |
| Passager, à pied | montée à bord OK (`ACCESS`) ; vues OK ; visuel suivi OK depuis A5 | montée OK ; visuel suivi OK depuis A5 | s.o. : on ne monte pas dans un drone |
| Spectateur, téléphone | OK depuis A5 : sa soute, son bras, son réservoir, ses flammes (e2e `net-follow`) | OK depuis A5 : son rotor, sa charge, ses feux (RHELI-4 ; e2e `net-follow`) | OK : son châssis, ses rotors entendus, notre écran de vol retiré (e2e `net-follow`) ; ses hélices, un disque flou et des pales fixes, comme sur tout drone du jeu |
| Passation des commandes | OK depuis A5 : soute, bras, réservoirs, systèmes passent avec elle (`tests/net-helm.test.ts`, 3 200 caractères sur 16 384) | s.o. : passation en vaisseau, dans l'espace | s.o. |
| Voix | OK (indépendante de l'appareil, `net-voice`) | OK | OK |
| Reprise après coupure | OK : l'état lent (bras, pas de tir) est redit toutes les 5 s | OK ; le secours est redit toutes les 5 s | OK |
| Monde gardé | OK (échantillon, soute et train compris) | OK posé ; laissé en vol : non montré (règle NET-18) | OK posé ; idem |
| « Revenir à mon appareil » | OK : sa place, et depuis le 28 déc. sa soute, son bras, ce qu'il tient, ses réservoirs et ses systèmes, gardés par le navigateur pour les huit dernières salles (`tests/net-helm.test.ts`, e2e `net-shuttle`) ; depuis un autre appareil, ils repartent de zéro | OK depuis A5 : repris en vol à 49 m de là où il était (e2e `net-follow`) | OK depuis A5 : reposé où il était (e2e `net-follow`) |
| Alarmes en suivant un autre | OK : aucune des nôtres sur son vol (`tests/follow-alarms.test.ts`, RHELI-7, SND-4 ; e2e `net-follow`) | OK, idem | OK, idem |
| Notre appareil perdu, un autre suivi | OK : notre écran de perte quitte sa vue et revient avec nos commandes, sur notre appareil toujours perdu (RHELI-8 ; e2e `net-cockpit`) | OK, idem | s.o. : un drone n'a pas cet écran |
| Ses écrans de bord, vus de son siège | OK : ils ne sont pas envoyés, et le disent (« NON REÇU ») ; ni nos chiffres, ni les pages de l'appareil d'avant (e2e `net-cockpit`) | OK, idem, H145 et EC130 | s.o. |
| « Au sol » dit à la salle | OK : roues, ou moins de 3 m | OK : ses patins, et non plus « moins de 3 m » (`tests/net-ground.test.ts`) | OK, idem : en course à 1,5 m, il était dit posé |
| Horloge et accélération | OK (le compte à rebours suit l'horloge de la salle) | OK (limite de l'air) | OK |

## 2. Principes

1. **Rien ne casse chez une page ou un serveur anciens.** L'échantillon reste à 104 octets et à la version 2 du protocole. Un
   bloc nouveau prend les octets que cet appareil n'emploie pas. Les événements nouveaux sont ignorés par qui ne les connaît pas.
2. **Ce qui change à chaque image va dans l'échantillon ; l'état lent, dans un événement** redit de temps en temps, donc
   retrouvé par un arrivant ou après une coupure.
3. **Une donnée reçue est lue avant d'être crue** : chaque événement nouveau a son lecteur (`readArmShown`, `readPadTold`…), dans son
   propre module et non dans `src/net/inbound.ts`, qui est dans l'image du serveur : il tirerait le jeu avec lui.
4. **Le même code dessine le nôtre et celui des autres** (`gearOf`, `padParts`, `LaunchFx`) : pas de second modèle.

## 3. Les lots, du plus gênant au moins gênant

| Lot | Contenu | Preuve | État |
|---|---|---|---|
| **A1** | **La navette vue comme elle est** : bloc visuel dans l'échantillon (soute, train, élevons, volet, aérofrein, parachute, réservoir, boosters, chaque moteur) ; flammes justes ; état lent (bras, antenne, charge) par événement | unitaires du protocole (`tests/shuttle-net.test.ts`), e2e `net-shuttle` | **fait** |
| **A2** | **Le lancement vu par les autres** : un seul occupant par pas de tir, tours et compte à rebours, réservoir et boosters, largages, fumée et son ; « à côté » d'une navette sur son pas ; port fermé avec la soute | RPAD-1…6 (`room-pads-explore`, 23 mutants sur 23 vus), unitaires, e2e `net-launch` | **fait** |
| **A3** | **L'hélicoptère entendu et vu la nuit** : rotor placé, feux, projecteur ; surface radar de chaque appareil | `tests/netlamps.test.ts`, e2e `net-heli` | **fait** |
| **A4** | **Le secours vu par la salle** : la personne, le radeau, la fumée, la lampe, l'aire ; redit à un arrivant | `tests/helinet.test.ts`, RHELI-1, 3, 5 à 7 (`room-heli-explore`), e2e `net-heli` | **fait** |
| **A5** | **Suivre, se placer, se relayer** : l'appareil suivi posé comme le sien, « à côté », « revenir à mon appareil », passation de la navette, formation (hélicoptère sur hélicoptère, refus clair en navette) | `tests/heli-form.test.ts`, `tests/net-helm.test.ts`, RHELI-2, 4, e2e `net-follow` | **fait** |
| **A6** | **Les modes** : exercices d'hélicoptère proposés à la salle et au tableau ; concours de plané en navette ; une mission coop avec la navette | `tests/netspace.test.ts`, `tests/shuttle-contest.test.ts`, e2e `net-modes` | **fait** |

## 4. Compatibilité et serveur

- **Le serveur de salles en ligne** (`/health` : version 2, build `4bda5fb`, lu le 28 déc.) connaît déjà les sortes `shuttle`,
  `h145` et `ec130`. Il relaie les octets de l'échantillon et les événements nouveaux sans les lire : **aucun nouveau serveur
  n'est nécessaire**.
- `proto.ts` et `inbound.ts` sont dans son image : leur fusion dans `main` le **redéploie d'elle-même** (`rooms.yml`), ce qui
  coupe un instant les salles ouvertes ; les pages reprennent leur place seules.

## 5. A7 : notre appareil tenu pendant qu'on en suit un autre

**État : plan relu et accepté le 29 décembre 2026, voie 3 (l'échange). A7a, A7b et A7c faits.** La cause (§5.1) est partie seule.

**Décision de Sam (29 déc. 2026)** : quand un joueur en suit un autre, son propre appareil en vol est tenu par son pilote automatique.
Vrai modèle de vol, visible des autres, repris là où il est arrivé, relief évité, une ligne brève avec la touche pour reprendre, ⌫ coupe
tout. Le serveur de salons ne change pas sans accord.

### 5.1 La cause, déjà réglée à part

Un appareil laissé bas restait fixe par rapport au Soleil, et la Terre s'en éloignait. `fix/appareil-laisse` (`1243ed4e1`) le garde
au-dessus de son sol. Il y est immobile : c'est le repli de A7, pas A7.

### 5.2 Qui le fait voler

Aujourd'hui, suivre quelqu'un change **notre** contrôleur : il prend la sorte de son appareil et sa place. Notre vol n'a plus personne.

Le mode spectateur a déjà deux contrôleurs : le principal vole, un second, sans écran, porte la vue. Trois façons d'en partir :

| Voie | Pour | Contre |
|---|---|---|
| **1. Comme le spectateur** : le principal garde notre vol, le second porte la vue | rien à déplacer | le poste, le HUD, les écrans, le son et le rendu lisent le contrôleur principal et `fleet.active` (620 lectures, 118 fichiers) : on perdrait la vue depuis son siège, ou on toucherait à tout |
| **2. Par une sauvegarde** : `captureCraft`, puis `restoreCraft` dans le second | existe déjà | la sauvegarde ne garde ni les systèmes de l'A320, ni une approche, une formation ou un ravitaillement en cours |
| **3. L'échange (proposée)** : notre vol entier passe dans le second contrôleur, qui le fait voler sans écran ; le principal montre l'autre, comme aujourd'hui | rien n'est perdu, les vues de l'autre ne changent pas, le retour est l'échange inverse, donc sans saut | la flotte est commune aux deux : il faut deux états de flotte, et mettre le nôtre en place le temps de notre pas de vol |

**Essai de la voie 3, sans navigateur** (sonde non gardée, 29 déc.) : 5 s de vol, 10 s dans le second contrôleur pendant que le principal montre
un autre appareil, 5 s rendu. Écart avec le même vol jamais échangé : **2 nm** pour un F-35 (un F-35 ou une navette suivis) et pour un A320 (un
H145 suivi).
- Ce que l'essai ne dit pas : rien sur l'hélicoptère, le drone, la navette, l'approche, le combat, ni la page.
- Le témoin sans flotte séparée n'a presque rien changé (42 nm au plus) : il ne prouve pas que la séparation est complète. Ce sera à HELD-2.
- À l'intérieur du contrôleur, un seul objet garde l'adresse de son contrôleur : le personnage à pied (`character.c`). Il reste avec le
  principal.

**Où.** `src/game/heldcraft.ts` : `begin` (échange), `step(dt)`, `end` (échange inverse), sans page, donc explorable. Il est appelé par `setFollow`
et `unfollow`, puis à chaque image juste avant `puppetStep`. `simPeer` n'est qu'un outil des e2e : il n'a pas de vrai vol.
- L'état commun à séparer est déjà recensé par les explorateurs (`HELD`, `tests/helpers/flight.ts`) : flotte, version du F-35, montures. L'horloge reste
  commune.
- Les messages du second contrôleur (`onPilotMessage`, comptes rendus, radio, sons) ne vont pas à l'écran : seuls la perte et les dangers du §5.4 sortent.
- Le sol sous l'appareil : `EarthTiles.setAnchors` garde déjà les tuiles autour d'un appareil loin de la caméra (sous 1 500 m, quatre au plus). Le
  nôtre y est ajouté, en premier.

**Coût, mesuré sur kerr-mini** (29 déc. 2026, F-35, pendant l'e2e `net-held`, machine non isolée) : le pas de vol tenu prend **0,97 ms** en moyenne, 1,6 ms au
pire, sans GPU. Pendant un suivi, la page ne vole plus l'autre appareil : son étape de vol passe de **1,49 ms** (nous aux commandes) à **1,14 ms** en tout. Sous le
seuil de 1 ms, donc aucun allègement de plus. Le radar et les montures de vue de l'appareil tenu ne tournent pas : personne ne les voit.
- **Repris au calme** (même jour, seul travail de la machine) : 0,96 ms en moyenne, 1,4 ms au pire ; l'étape de vol passe de 1,29 ms à 1,12 ms.
- Le sol gardé (`setAnchors`) : 7 tuiles tenues pour les deux appareils, 144 chargements demandés pour elles en 100 s de vol à 210 m/s.
- Rien quand on ne suit personne.

### 5.3 Ce que « tenu » veut dire

Un pilote automatique engagé **le reste, avec ses consignes** : c'est le même contrôleur. Sinon :

| Appareil | Ce qu'il fait |
|---|---|
| F-35, A320 | cap, altitude et vitesse du moment (`apSet`, FMGC) ; ailes remises à plat d'abord. F-35 en vol vertical : son stationnaire |
| H145, EC130 | le stationnaire s'il volait à moins de 5 m/s, sinon cap, hauteur et vitesse |
| Drone photo | sa place |
| Pilote éjecté, équipage évacué | il continue de descendre, vu des autres ; la roue de la flotte ou le bilan attendent le retour |
| Drone FPV | à plat, hauteur tenue (ALT HOLD). Il n'a pas de tenue de place : il **dérive avec le vent**, et la ligne le dit |
| Ranger, Lander | en orbite, son orbite et son attitude ; dans l'air, le stationnaire (`hover`), ou cap et altitude en mode avion |
| Endurance | son orbite, son anneau |
| Navette | montée ou rentrée : son guidage continue. En finale à la main : l'atterrissage automatique prend le relais s'il le peut ; sinon on ne peut pas suivre, et on dit pourquoi |
| Posé, à quai, sur le pas de tir | y reste ; un compte à rebours en cours continue |
| Près de Gargantua | sa géodésique, comme aujourd'hui |

Un passager confié (`handedOver`), un appareil posé qu'on quitte pour monter chez l'autre : inchangés. Dans un match, abattu, on suit son vainqueur : rien
à tenir. Mais le panneau permet aussi de suivre quelqu'un en plein combat : l'appareil est alors tenu, et reste une cible (§5.4).
La même règle vaut pour un appareil **de même sorte** que celui suivi : les deux états de flotte sont séparés.

### 5.4 Les dangers

| Danger | Conduite |
|---|---|
| Relief devant | regardé 60 s en avant sur la route. Il monte pour passer 300 m au-dessus, garde sa nouvelle altitude ; s'il ne peut pas monter assez, il tourne en rond là où il est. Loin de l'appareil, le relief vient de la carte mondiale, moins fine : c'est la raison des 300 m. L'hélicoptère a déjà sa protection (`keepClear`), le F-35 son Auto-GCAS |
| Carburant, batterie | ligne à 10 min, puis à 3 min ; hélicoptère et drone se posent d'eux-mêmes s'il y a un sol. Un avion n'est pas posé seul : à sec, il plane et peut se perdre |
| Missile | une ligne « missile sur votre appareil » avec la touche pour reprendre. Le jeu n'a ni leurres ni évasion automatiques : rien d'inventé ici |
| Amarrage, ravitaillement en cours | l'automatique les finit ; à la main, il s'écarte d'abord et tient sa place |
| Collision en vol | jugée sur notre vraie place (aujourd'hui, coupée pendant le suivi) |
| Perte malgré tout | vraie perte, dite en une ligne par `OwnLoss` ; l'écran attend le retour |

### 5.5 Ce que voit le joueur

- En suivant : « Votre F-35 : pilote automatique, 1 500 m, cap 090. **⇧K** : reprendre » ; 6 s, une fois. Une ligne de plus pour un danger, jamais sur la vue de
  l'autre en permanence.
- **⇧K** (dans une salle, déjà « descendre de l'appareil d'un autre » ; K seul change de vue) reprend : l'image revient dans notre appareil, là où il est arrivé,
  commandes au neutre, pilote automatique engagé jusqu'au premier geste. Le bouton « Arrêter de suivre » fait de même.
- **⌫** pendant le suivi ne laisse pas un appareil sans pilote : il nous y ramène **et** coupe tout, avec la phrase habituelle « Vous avez les commandes ».
- Les mêmes actions pour TARS et `__bh.net` (`follow`, `takeBack`, `held()` : consigne, altitude, danger). Français et anglais, unités du joueur.
- **Avec ce lot** (décidé) : les bilans de mission et de l'instructeur, et la roue après une éjection, passent par `OwnLoss`, élargi à « nos écrans » : écartés pendant
  le suivi, rendus au retour. La copie de l'appareil suivi et le faux « atterrissage 20/20 » viennent du changement de sorte du contrôleur principal :
  l'échange doit les supprimer. À prouver, pas supposé.

### 5.6 Dans la salle

- Nos échantillons continuent, lus sur le second contrôleur (aujourd'hui l'envoi s'arrête pendant le suivi).
- « Pilote automatique » dans l'étiquette : un champ `ap` dans l'événement `tel`, qui accepte déjà jusqu'à 32 nombres nommés. **Ni l'échantillon ni le serveur ne changent** ;
  une page ancienne l'ignore.
- `proto.ts` et `inbound.ts` ne sont pas touchés : le serveur de salons ne se redéploie pas.

### 5.7 Les preuves

`tests/verify/room-held-explore.test.ts` : une salle, notre appareil (F-35, A320, H145, drone, Ranger en orbite, navette, posé), des suites de : suivre, changer de suivi, reprendre,
⌫, l'autre part, perte, montagne devant. Registre, domaine de mutation et carte des preuves dans le même lot.

| Règle | Ce qu'elle dit | Témoin positif |
|---|---|---|
| HELD-1 | d'une image à l'autre, jamais plus loin que sa vitesse ne le permet, début et fin du suivi compris | la place de l'autre rendue au lieu de la nôtre |
| HELD-2 | le vol tenu est celui d'un vol jamais échangé, mêmes consignes, à 1 cm près en 60 s ; carburant et réglages de l'autre jamais dans les nôtres | la flotte non séparée, carburant suivi différent |
| HELD-3 | jamais sous le sol sans perte dite | la garde du relief coupée devant une montagne |
| HELD-4 | rendu là où il est, pilote automatique engagé ; ⌫ : tout coupé, aux commandes | l'automatique coupé au retour |
| HELD-5 | la salle reçoit nos échantillons, à notre place et de notre sorte ; la sorte annoncée, les équipiers et la mission partagée sont les nôtres (§5.9) | l'envoi arrêté, la sorte de l'autre envoyée ou annoncée, les équipiers ou la mission tus |
| HELD-6 | aucun de nos écrans sur sa vue, aucun perdu au retour | le bilan de mission laissé |
| HELD-9 | un avion tenu en l'air n'est jamais plus de 6 s sans pilote automatique | l'autopilote refusé, sans nouvel essai |
| HELD-7 | après le suivi, aucun appareil de plus dans notre flotte, aucun compte rendu d'atterrissage | la copie laissée |

Témoin négatif : les mêmes suites sans défaut, et les explorateurs `room-*` et `flight-explore` inchangés. Puis `net-held` sur kerr-mini, à deux joueurs : l'autre voit notre F-35
avancer et monter au-dessus d'une crête, on reprend à la place vue par lui, à 5 m près ; captures. Le coût mesuré au même passage.

### 5.8 Ajouts de la relecture (coordinateur, 29 déc. 2026)

1. **Les ordres venus d'ailleurs.** Pendant le suivi, le contrôleur principal montre l'autre joueur. Un ordre de Crew, de TARS, de Linux, de `__bh` ou d'une
   touche de vol n'agit donc sur rien d'utile. Il est **refusé avec sa raison** (« Votre appareil est tenu par son pilote automatique : ⇧K pour le
   reprendre »). Passent : regarder, demander un état, reprendre (⇧K), tout couper (⌫). Règle **HELD-8** ; témoin : un ordre exécuté sur la marionnette.
2. **La sauvegarde.** `tools.snapshot`, donc la sauvegarde automatique, celle d'une page fermée et celle d'une perte du GPU, lit l'appareil tenu.
   Aucun point de reprise n'est pris pendant le suivi : le contrôleur principal porte un numéro de vol à lui. Un test : la page fermée pendant le suivi rouvre dans
   notre appareil.
3. **Toutes les sorties** rendent l'appareil là où il est : salle quittée, connexion perdue, joueur parti, match commencé, scène, placement ou partie chargée. Un joueur
   suivi dont la place n'arrive plus reste où on l'a vu : le contrôleur principal n'a rien à voler.
4. **L'air est celui de sa place.** Vent, météo et pression sont calculés à la place de l'appareil qui vole. La météo réelle chargée au moment du
   suivi reste la sienne ; la page charge celle de l'autre.
5. **Le coût** : le pas de vol, et les tuiles de plus que `setAnchors` demande.

**Changé en codant** : on ne peut pas commencer à suivre quelqu'un pendant un combat (« votre appareil a besoin de vous »). L'appareil tenu ne sait ni esquiver ni
tirer, et le combat est attaché au contrôleur principal. L'éjecté, le piéton et le passager gardent le chemin d'avant : rien n'y vole.

### 5.9 Ce qui est dit de notre appareil, message par message (revue du 29 déc. 2026)

La question : quels messages de la session lisent le contrôleur de la page alors qu'ils parlent de **notre** appareil ? Tout passe désormais par
`NetSession.ours` (notre contrôleur et notre flotte, que nous volions ou qu'il soit tenu).

| Message | Avant | Maintenant |
|---|---|---|
| `pos` (sorte, indicatif) | celle de l'appareil suivi | la nôtre |
| `wng` (équipiers IA, éjecté) | rien | envoyés |
| `fml` (place en patrouille), `formWithMe` | ceux de la page | les nôtres |
| `msn`, `mst`, `thr`, `thw`, `thh` (mission et théâtre partagés) | arrêtés, dans les deux sens | envoyés et appliqués à la nôtre |
| `msn` d'un autre joueur | nous plaçait dans sa mission, donc coupait le suivi | attend le retour (répété toutes les 10 s) |
| `coopst`, `rpt`, `wingCrash` (rôle, note, équipier perdu) | perdus | transmis (`HeldCraft` `TOLD`) |
| `hitWing` (tir sur un équipier) | perdu | appliqué |
| `bump`, `dock`, départ d'un joueur amarré | sur l'appareil suivi | sur le nôtre |
| `xask`, `xgive`, `xtgt`, `xplan` (carburant, cible, plan) | sur l'appareil suivi | sur le nôtre |
| `order`, `assign`, `spi` (ordre d'un chef, cible, point désigné) | sur l'appareil suivi | sur le nôtre |
| `sorder`, `helm-ask` (ordre à un vaisseau, passer les commandes) | exécutés sur l'appareil suivi | refusés avec la raison (HELD-8) |
| `stel` (vaisseau dans la flotte de la salle) | arrêté | envoyé, calculé sur le nôtre |
| `l16` (pistes du radar) | celles du radar de l'autre, données pour les nôtres | rien pendant un suivi |
| `cv` (porte-avions), pas de tir des autres | perdus au suivi ou au retour | communs aux deux |
| « Près de lui » | décidé avec la sorte de l'appareil suivi | notre appareil rendu d'abord |
| État gardé de la navette | pas écrit | écrit |
| Instruments envoyés à Crew | rien n'est envoyé | ceux de l'appareil tenu, quatre fois par seconde, avec `held` : la console écrit « Tenu par son pilote automatique : le pilote suit un autre joueur ». Son radar ne tourne que si une console le lit |
| Mission, défi et leçon de vaisseau (`coopst`) | leur horloge s'arrêtait | elle continue, sur l'état de l'appareil tenu |
| Phases notées (montée, rentrée) | celles de l'appareil suivi pouvaient être prises pour les nôtres (lu dans le code) | les nôtres seules |
| Combat libre (`cs`, `hit`) | pas de combat | **inchangé**, au registre des problèmes |

### 5.10 Découpage

| Lot | Contenu | Livrable seul |
|---|---|---|
| **A7a** (fait) | l'échange, deux états de flotte, l'envoi à la salle, le retour, ⇧K et ⌫, la ligne ; avions et vaisseaux ; tout posé. HELD-1, 2, 4, 5, 7 | oui : l'essentiel de la demande |
| **A7b** (fait ; navette en rentrée et près de Gargantua non essayées, drone à court de batterie non traité) | hélicoptères, drone, navette en montée et en rentrée ; relief, carburant, missile, amarrage, collision. HELD-3 | oui, après A7a. D'ici là, ces appareils gardent la tenue immobile de §5.1, et la ligne le dit |
| **A7c** (fait) | nos écrans par `OwnLoss` (HELD-6), « pilote automatique » dans l'étiquette, TARS, documents, e2e `net-held` complet | oui |

Le relief (A7b) suit A7a de près : entre les deux, un avion tenu bas vers une montagne n'aurait que l'Auto-GCAS du F-35, l'A320 rien. **A7a et A7b sont donc à publier ensemble**,
relus séparément.

**Fichiers partagés** : `src/main.ts` (accroches), `src/fleet.ts`, `src/renderer.ts` (une ligne, `setAnchors`), `src/controls.ts`. Rien chez CREW ni UNKERNEL ; à signaler à CREW : leurs écrans
montrent l'appareil suivi, comme aujourd'hui.

## 6. Questions et décisions

- **Décidé** (Sam, 29 déc. 2026) : l'appareil est tenu par son pilote automatique pendant le suivi (§5).
- **Tranché à la relecture** (coordinateur, 29 déc. 2026 ; Sam peut revenir dessus) : ⇧K reprend, pilote automatique encore engagé ; ⌫ pendant le suivi ramène à
  notre appareil et coupe tout ; l'avion à court de carburant le dit à 10 min puis à 3 min, sans atterrissage automatique.

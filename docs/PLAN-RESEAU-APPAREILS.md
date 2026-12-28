# Plan — la navette, les hélicoptères et le drone dans une salle

**État (28 décembre 2026) : A1 et A2 faits et vérifiés ; A3 à A6 en cours.** Mode : **normal**. Branche `feat/reseau-appareils`.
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
| Pose et mouvement | OK, comme le Ranger (e2e `net-shuttle`, `net-launch`) | OK (échantillon ; e2e à faire) | OK (e2e `drone-room`, DSIM-7) |
| Visuel complet | OK depuis A1 : soute, train, gouvernes, aérofrein, parachute, bras et sa charge, antenne (`tests/shuttle-net.test.ts`, e2e `net-shuttle`) | pales, portes, charge, flotteurs OK (`tests/heli-net.test.ts`) ; **ABSENT** : feux, projecteur [A3] | OK (châssis, moteurs, hélices) |
| Moteurs, flammes | OK depuis A1 : chaque moteur a son niveau ; une poussée orbitale n'allume que les deux moteurs orbitaux (e2e `net-shuttle`) | s.o. (turbines sans flamme) | s.o. |
| Son | OK depuis A2 : le lancement s'entend à sa distance, 1,5 s après à 520 m (e2e `net-launch` ; pas écouté à l'oreille) | **ABSENT** : rotor muet (poussée mise à 0) [A3] | OK (< 300 m) |
| Étiquettes, radar, carte | OK (étiquette, cible, carte 3D) | OK (étiquette, radar) ; SER prise pour celle d'un F-35 (0,005 m²) [A3] | OK ; même SER, trop forte pour un drone [A3] |
| Collisions et crash | OK dans l'air ; en orbite, contact d'amarrage | OK (coque) ; **à vérifier** : la remise en vol après une perte [A5] | OK (coque) ; perdu, il se relance seul |
| « Me placer à côté » | OK depuis A2 : au pied du pas, à 520 m ; en navette, sur l'autre pas ; pendant la montée, un refus qui dit pourquoi (e2e `net-launch`) | **à vérifier** : rotor lancé, vitesse et cap repris [A5] | **à vérifier** : un drone placé près d'un autre [A5] |
| Formation | **DÉFAUT** : proposée à un planeur sans poussée [A5] | **ABSENT** : refusée (« un appareil qui vole : F-35, Ranger ») [A5] | s.o. : deux drones se suivent à vue ; les courses ont leurs couloirs |
| Course (portes) | s.o. : pas de parcours de portes à 400 km/h de finesse 4 | **ABSENT** : forcée en F-35 (`beginOwn`) [A6] | OK (course de drones) |
| Atterrissage noté | **ABSENT** : forcé en F-35, alors que son plané est noté en solo [A6] | **ABSENT** : ses leçons et secours notés restent hors du tableau de la salle [A6] | s.o. |
| Coop et missions ensemble | **ABSENT** : aucune mission coop avec elle [A6] | **ABSENT** : un secours se vole seul, invisible aux autres [A4] | s.o. |
| Sauvetage vu par les autres | s.o. | **ABSENT** : ni la personne, ni le radeau, ni la fumée, ni la lampe, ni le projecteur [A4] | s.o. |
| Amarrage | navette et ISS : OK (position partagée) ; navette et vaisseaux : OK depuis A2, soute fermée le port est fermé et le dit (`tests/netport.test.ts`, e2e `net-shuttle`, `net-dock`) | s.o. | s.o. |
| Pas de tir, montée | OK depuis A2 : un seul occupant par pas, tours, compte à rebours dans l'étiquette, eau, moteurs, décollage, fumée, largages (RPAD-1…6, e2e `net-launch`) | s.o. | s.o. |
| Passager, à pied | montée à bord OK (`ACCESS`) ; vues OK ; visuel suivi **DÉFAUT** [A5] | montée OK ; suivi **DÉFAUT** : rotor arrêté [A5] | s.o. : on ne monte pas dans un drone |
| Spectateur, téléphone | **DÉFAUT** : l'appareil suivi montre *notre* soute, *nos* gouvernes [A5] | **DÉFAUT** : rotor arrêté, portes et charge absentes [A5] | **DÉFAUT** probable : le puppet devient un drone posé, moteurs arrêtés [A5] |
| Passation des commandes | **DÉFAUT** : soute, train et systèmes remis au départ [A5] | s.o. : passation en vaisseau, dans l'espace | s.o. |
| Voix | OK (indépendante de l'appareil, `net-voice`) | OK | OK |
| Reprise après coupure | OK : l'état lent (bras, pas de tir) est redit toutes les 5 s | OK pour la pose ; le secours doit être redit [A4] | OK |
| Monde gardé | OK (échantillon, soute et train compris) | OK posé ; laissé en vol : non montré (règle NET-18) | OK posé ; idem |
| « Revenir à mon appareil » | **à vérifier** [A5] | **à vérifier** [A5] | **à vérifier** [A5] |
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
| **A3** | **L'hélicoptère entendu et vu la nuit** : rotor placé, feux, projecteur ; surface radar de chaque appareil | unitaires, e2e `net-heli` | à faire |
| **A4** | **Le secours vu par la salle** : la personne, le radeau, la fumée, la lampe, l'aire ; redit à un arrivant | unitaires, ROOM-11, e2e `net-rescue` | à faire |
| **A5** | **Suivre, se placer, se relayer** : l'appareil suivi posé comme le sien, « à côté », « revenir à mon appareil », passation de la navette, formation (hélicoptère sur hélicoptère, refus clair en navette) | unitaires, ROOM-12, e2e `net-follow` | à faire |
| **A6** | **Les modes** : exercices d'hélicoptère proposés à la salle et au tableau ; concours de plané en navette ; une mission coop avec la navette | unitaires, e2e | à faire |

## 4. Compatibilité et serveur

- **Le serveur de salles en ligne** (`/health` : version 2, build `4bda5fb`, lu le 28 déc.) connaît déjà les sortes `shuttle`,
  `h145` et `ec130`. Il relaie les octets de l'échantillon et les événements nouveaux sans les lire : **aucun nouveau serveur
  n'est nécessaire**.
- `proto.ts` et `inbound.ts` sont dans son image : leur fusion dans `main` le **redéploie d'elle-même** (`rooms.yml`), ce qui
  coupe un instant les salles ouvertes ; les pages reprennent leur place seules.

## 5. Questions et décisions

Aucune pour l'instant.

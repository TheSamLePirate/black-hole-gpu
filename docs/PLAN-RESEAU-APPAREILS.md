# Plan — la navette, les hélicoptères et le drone dans une salle

**État (28 décembre 2026) : A1 à A6 faits et vérifiés.** Mode : **normal**. Branche `feat/reseau-appareils`.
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

## 5. Questions et décisions

Aucune pour l'instant.

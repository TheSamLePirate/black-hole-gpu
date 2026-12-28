# Plan — Crew pour tous les appareils, dans tous les modes de vol

Date : **28 décembre 2026**. Branche `feat/crew-tous-appareils`, depuis `df547e3f7`. Mode de travail : **normal**.
**État : matrice de départ écrite ; lots en cours (journal en §6).**

## 1. La demande de Sam

> « assure toi que tout crew a bien toutes les fonctionnalités pour tous les appareils, tous les modes de vols. AAA »

Décisions déjà prises, gardées ici : tout sauf le manche (jamais tangage, roulis, lacet) ; les gaz et les autres leviers sont permis ;
chaque poste peut tout ordonner, il ne change que l'accueil et l'ordre des panneaux ; « à bord » d'un vaisseau demande l'accord du
pilote ; pas de vue du jeu, un peu de 3D est permis ; un ordre de Crew est l'action de la roue et de TARS, avec ses validations.

## 2. Ce que la console recevait le 28 décembre (observé)

Le vrai contrôleur, sans page, chaque appareil pris et volé quelques secondes ; l'instantané lu comme la console le lit.

| Appareil | Ce que Crew montrait | Verdict |
|---|---|---|
| H145, EC130 | le profil « vaisseau » : Orbite, Boule, Amarrage, Δv ; les tuiles Périapside, Ergols ; l'ordinateur de vol d'un vaisseau. **427 m/s affichés pour 45 m/s volés** (la vitesse inertielle), « PULL UP » allumé posé au sol, carburant 100 % quoi qu'il reste | faux |
| Drone | le même profil « vaisseau », le même « PULL UP » au sol ; sa vraie carte cachée dans une vue Systèmes que ce profil n'a pas | faux |
| Navette en montée | les vues d'orbite, et **le panneau du F-35** (AP, postcombustion, STOVL) sous les vues ; gaz 0 %, pas de compte ni d'étage | faux |
| Navette en orbite | l'orbite, l'amarrage et l'EECOM justes ; **7 de ses pannes refusées par le schéma de l'ordre** (`sys.fix` ne connaissait que les six pannes des autres vaisseaux) | en partie |
| F-35, A320 au sol | la famille « espace » ouverte et « avion » fermée : l'ordinateur de vol d'un vaisseau sous le PFD d'un avion à l'arrêt | faux |
| Ranger dans l'air | ses vues d'orbite seulement : ni PFD, ni ND, ni approche | en partie |
| Vaisseau qui se pose sur un monde qui tourne | vitesse horizontale prise dans le repère inertiel : 382 m/s posé à Edwards | faux |
| À pied, spectateur | rien n'est envoyé (`netsession.instruments` s'arrête dès que `piloting` est faux) : « position ancienne » | absent |

## 3. La matrice

**✓** là et juste · **◐** en partie · **✗** absent · **✗!** faux · **—** sans objet (raison en §4).
La première marque est l'état du 28 décembre à `df547e3f7` ; après « → », le lot qui le règle.

| Fonction Crew | F-35B/C | A320 | H145 | EC130 | Drone course | Drone photo | Navette | Ranger | Lander | Endurance | À pied | Spectateur |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Profil, vues et tuiles à lui | ✓ | ✓ | ✗! → L1 | ✗! → L1 | ✗! → L1 | ✗! → L1 | ◐ → L1 | ◐ → L1 | ✓ | ✓ | ✗ → L4 | ✗ → L4 |
| Phase de vol suivie | ✓ | ✓ | ✗! → L1 | ✗! → L1 | ✗! → L1 | ✗! → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | — | — |
| Postes adaptés | ✓ | ✓ | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ◐ → L1 | ✓ | ✓ | ✓ | — | — |
| Instruments de vol | ✓ | ✓ | ✗! → L2 | ✗! → L2 | ◐ → L4 | ◐ → L4 | ◐ → L3 | ◐ → L1 | ✓ | ✓ | ✗ → L4 | ✗ → L4 |
| Systèmes | ✓ | ✓ | ✗ → L2 | ✗ → L2 | ◐ → L4 | ◐ → L4 | ◐ → L3 | ✓ | ✓ | ✓ | — | — |
| Alarmes : texte, pourquoi, quoi faire | ◐ → L1 | ◐ → L1 | ✗! → L1 | ✗! → L1 | ✗! → L1 | ✗! → L1 | ◐ → L1 | ◐ → L1 | ◐ → L1 | ◐ → L1 | — | — |
| Pannes et check-lists | ✓ | ✓ | ✗ → L2 | ✗ → L2 | — | — | ✗! → L1 | ✓ | ✓ | ✓ | — | — |
| Pilotes automatiques et modes | ✓ | ✓ | ✗ → L2 | ✗ → L2 | ✗ → L4 | ✗ → L4 | ◐ → L3 | ✓ | ✓ | ✓ | — | — |
| La même chose au sol | ✗! → L1 | ✗! → L1 | ✗ → L2 | ✗ → L2 | ✗ → L4 | ✗ → L4 | ✗ → L3 | ✓ | ✓ | — | — | — |
| Plan de vol au doigt | ✓ | ✓ | ✗ → L2 | ✗ → L2 | — | — | — | ◐ → L1 | — | — | — | — |
| Approches | ✓ | ✓ | — | — | — | — | ◐ → L3 | ◐ → L1 | — | — | — | — |
| Carte et ND | ✓ | ✓ | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✓ | ✓ | ✗ → L4 | ✗ → L4 |
| Radar | ✓ | ✓ | — | — | — | — | ✓ | ✓ | ✓ | ✓ | — | — |
| Commandes et leviers | ✓ | ◐ → L5 | ✗ → L2 | ✗ → L2 | ✗ → L4 | ✗ → L4 | ✗ → L3 | ✓ | ✓ | ✓ | ✗ → L4 | — |
| Combat, ravitaillement, flotte aérienne | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — |
| Rendez-vous, amarrage, plein | — | — | — | — | — | — | ◐ → L3 | ✓ | ✓ | ✓ | — | — |
| Lancement, montée, abandons, évacuation | — | — | — | — | — | — | ✗ → L3 | ✓ | ✓ | — | — | — |
| Rentrée, plané, piste | — | — | — | — | — | — | ✗ → L3 | ◐ → L1 | — | — | — | — |
| Soute, bras, télévision | — | — | — | — | — | — | ✗ → L3 | — | — | — | — | — |
| Crochet, treuil, projecteur, flotteurs | — | — | ✗ → L2 | ✗ → L2 | — | — | — | — | — | — | — | — |
| Batterie, retour au départ | — | — | — | — | ◐ → L4 | ◐ → L4 | — | — | — | — | — | — |
| École, missions, secours, courses | ◐ → L5 | ◐ → L5 | ✗ → L2 | ✗ → L2 | ✗ → L4 | ✗ → L4 | ✗ → L5 | ✗ → L5 | ✗ → L5 | ✗ → L5 | — | — |
| Roue et outils du jeu (vue Commande) | ✓ | ✓ | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L1 | ✗ → L4 | — |
| OBC Linux | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Voix, messages | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Changement d'appareil, perte de liaison, attente | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ → L4 | ✗ → L4 |

## 4. Les « sans objet », et pourquoi

- **Combat, armes, ravitaillement en vol** : le F-35 seul porte des armes et une sonde ; l'A320 a sa flotte et son rôle de ravitailleur.
- **Approches aux instruments d'un hélicoptère** : son autopilote va à un aérodrome, à un lieu ou à un navire et s'y pose (`go`,
  `field`, `ship`) ; le jeu ne lui donne pas d'ILS.
- **Radar** : ni les hélicoptères ni les drones n'en ont dans le jeu ; leur carte montre le trafic.
- **Retour automatique d'un drone** : le jeu n'en a pas (`__bh.drone`, TARS et la roue non plus). Crew montre la distance et la direction
  du retour, et ne commande rien que le pilote n'ait.
- **Pannes d'un drone** : ses dégâts sont ses hélices, montrées ; aucune check-list dans le jeu.
- **Manche, palonnier, sticks, marche à pied** : décision de Sam. À pied, Crew fait monter à bord ou descendre, jamais marcher.
- **Changer d'appareil, heure, météo, sauvegardes** : dans `NEVER` (`src/net/crewcmd.ts`) depuis W10 ; la roue du pilote y donne accès
  là où elle les offre.
- **Le lancement de SOHO** est un documentaire filmé, pas un appareil piloté.

## 5. Les lots

| Lot | Contenu | Preuve |
|---|---|---|
| **L1 — Chaque appareil, sa console** | une table unique `src/crew/craft-table.ts` (vues, tuiles, panneaux, phases, postes de chaque `VesselId`) ; profils avion, hélicoptère, drone, navette, vaisseau, à pied ; familles d'ordres par appareil ; mesures justes (vitesse sol, gaz, carburant, alarmes du HUD) ; les 13 pannes acceptées ; chargement séparé des vues par appareil | un test qui échoue quand un appareil n'a pas sa ligne ; témoins |
| **L2 — Hélicoptères** | vues Vol (hélico), Stationnaire et treuil, Machine ; panneaux autopilote, voler tout seul, travail, moteurs et interrupteurs, secours | unitaires, explorateur, e2e aux vrais boutons |
| **L3 — Navette** | vues Lancement, Rentrée, Orbiteur, Bras ; compte, abandons, évacuation, propulsion, DAP, soute, bras, télévision, « Tout automatique » | idem |
| **L4 — Drones, à pied, spectateur** | vue OSD avec retour et course ; armement, modes, nacelle, courses, leçons ; vue À pied ; état « spectateur » | idem |
| **L5 — École et missions pour tous, reste des avions** | vue École : leçons, missions, secours, courses, exercice en cours ; leviers propres à l'A320 | idem |
| **L6 — Preuves et documents** | explorateur Crew sur tous les appareils (CREW-7 et suivants), e2e, captures grand et petit écran, CREW.md, VOL-*, carte des preuves, mutation | bilan |

## 6. Journal

- **28 déc. 2026, L1 fait** (jusqu'à 680c15c3a). Une table unique donne à chaque appareil sa console ; mesures, alarmes et pannes justes.
  Preuves : `tests/crew-coverage.test.ts` (9), `tests/verify/crew-explore.test.ts` (20), e2e réel `crew-all-craft` (5 sur 5). L'e2e a
  trouvé un défaut que rien ne voyait : la check-list se reconstruisait à chaque coche et l'appui suivant se perdait ; corrigé.
  Vu sur les captures, à reprendre : la tenue de vitesse du H145 manque au bandeau des modes, « RA » passe sous le « 20 » au téléphone (L2) ;
  une distance interplanétaire touche son libellé dans l'ordinateur de vol (L3).
- **28 déc. 2026, L2 fait** (jusqu'à a321eef23). Les hélicoptères ont leurs ordres, leur vue Stationnaire et leur part de console chargée à part.
  Preuves : `tests/crew-heli.test.ts` (10), e2e `crew-heli` (5 sur 5) et `crew-parts` (3 sur 3). Les captures ont montré quatre défauts,
  corrigés : « NAV » et « recherche en carré » dits d'un projecteur allumé, une alarme qui décalait les vues sous le doigt, une boîte
  ouverte qui cachait ses voisines au téléphone, des réponses du jeu restées en anglais.

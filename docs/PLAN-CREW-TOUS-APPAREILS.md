# Plan — Crew pour tous les appareils, dans tous les modes de vol

Date : **28 décembre 2026**. Branche `feat/crew-tous-appareils`, depuis `df547e3f7`. Mode de travail : **normal**.
**État : L1 à L5 en ligne ; L6, le dernier, fait (journal en §6). La matrice, relue et corrigée le 29 décembre, garde huit
cases « en partie », dites en §3.**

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
Départ, le 28 décembre à `df547e3f7` : 109 cases fausses, absentes ou en partie (le détail est dans l'historique de ce fichier). État après
L1 à L5 : ci-dessous, ses preuves en §6. « Spectateur » : le pilote qui regarde son appareil du dehors, ses mesures continuent ; un membre
de la salle entré comme spectateur ne vole rien, la console ne le suit pas. Un pilote sans appareil : la console le dit.

| Fonction Crew | F-35B/C | A320 | H145 | EC130 | Drone course | Drone photo | Navette | Ranger | Lander | Endurance | À pied | Spectateur |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Profil, vues et tuiles à lui | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Phase de vol suivie | ✓ | ✓ | ◐ | ◐ | ◐ | ◐ | ✓ | ✓ | ◐ | ◐ | — | — |
| Postes adaptés | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Instruments de vol | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Systèmes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Alarmes : texte, pourquoi, quoi faire | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Pannes et check-lists | ✓ | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | ✓ | — | — |
| Pilotes automatiques et modes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| La même chose au sol | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — |
| Plan de vol au doigt | ✓ | ✓ | ✓ | ✓ | — | — | — | ✓ | — | — | — | — |
| Approches | ✓ | ✓ | — | — | — | — | ✓ | ✓ | — | — | — | — |
| Carte et ND | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Radar | ✓ | ✓ | — | — | — | — | ✓ | ✓ | ✓ | ✓ | — | — |
| Commandes et leviers | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Combat, ravitaillement, flotte aérienne | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — |
| Rendez-vous, amarrage, plein | — | — | — | — | — | — | ✓ | ✓ | ✓ | ✓ | — | — |
| Lancement, montée, abandons, évacuation | — | — | — | — | — | — | ✓ | ✓ | ✓ | — | — | — |
| Rentrée, plané, piste | — | — | — | — | — | — | ✓ | ✓ | — | — | — | — |
| Soute, bras, télévision | — | — | — | — | — | — | ✓ | — | — | — | — | — |
| Crochet, treuil, projecteur, flotteurs | — | — | ✓ | ◐ | — | — | — | — | — | — | — | — |
| Batterie, retour au départ | — | — | — | — | ✓ | ✓ | — | — | — | — | — | — |
| École, missions, secours, courses | ✓ | ◐ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Roue et outils du jeu (vue Commande) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| OBC Linux | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| Voix, messages | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Changement d'appareil, perte de liaison, attente | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

**Corrigée le 29 décembre 2026** : quatre lignes disaient plus que la console ne fait.
- **Phase de vol** : F-35 et A320 changent de vue avec elle, la navette et le Ranger changent de tuiles (montée, dans l'air). Pour les
  hélicoptères, les drones, le Lander et l'Endurance, la console dit seulement « posé » ou « en vol ».
- **École de l'A320** : le jeu n'a aucun exercice pour lui. La vue ne montre que l'exercice en cours, s'il y en a un.
- **Treuil** : le H145 seul en a un ; l'EC130 a le crochet, le projecteur et les flotteurs.

Un pilote qui quitte son appareil : sa dernière console reste, badge « SANS APPAREIL », sans mesures figées (avant, celle du F-35).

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
- **28 déc. 2026, L3, L4, L5 faits.** Navette : lancement, rentrée, bras, orbiteur. Drones : OSD, armement, modes, caméra, courses et leçons.
  À pied : où est le pilote, où est son appareil, monter et descendre. École de chaque appareil, leviers de l'A320, réglages de chaque appareil.
  Trouvé en chemin, par les captures ou par l'explorateur, et corrigé : à pied, le jeu n'envoyait rien à la console ; l'École gardait
  jusqu'à 8 s les listes de l'appareil quitté ; un mot anglais (« asked ») sous le compte suspendu ; des boutons sans objet.
- **28 déc. 2026, L6 en cours.** L'explorateur `crew-craft-explore` presse chaque bouton des panneaux d'hélicoptère, de navette et de drone
  sur le vrai contrôleur (neuf scènes). Son premier passage vert ne prouvait rien : les ordres partaient trop vite et étaient refusés. Il dit
  désormais combien sont faits, et exige les trois quarts. Réparé, il a trouvé dix défauts ; les drones pressés deux fois de suite, un de plus
  (un mode « ✓ » que la démonstration reprenait aussitôt). Tous corrigés. 1 600 appuis en 17 s.
  La vue Commande est prouvée par `tests/crew-command.test.ts` : 874 valeurs envoyées par ses pages, toutes acceptées par le vérificateur du
  pilote. Deux dettes de la carte des preuves en moins (`crew/command.ts`, `crew/commands.ts`).
  Banc de mutation `crew-craft` : 23 sur 24 (95,8 %).
- **28 déc. 2026, L6 fait.** Finitions : l'avis d'un exercice dit son nom, pas son identifiant ; plus de carte « Temps » vide ; le résultat d'un
  défi dans la langue de la console. Trois défauts du jeu trouvés par la console et réglés : un défi, une mission ou un combat continuait
  dans l'appareil suivant (ACT-3) ; un défi, une mission ou une leçon lancés depuis un autre appareil posaient le F-35 sur une piste (mesuré :
  92 km du départ, 0,0 après) ; à pied, l'altitude était donnée sur l'ellipsoïde (667 m pour 699 à Edwards).
  Reste noté, pas réglé ici ([PROBLEMES-A-REGLER](PROBLEMES-A-REGLER.md)) : un défi lancé depuis Gargantua, et deux essais
  déjà rouges sur `main` (`f35-challenges`, `flight-transitions-fuzz`). L'armement des spoilers sol de l'A320, noté puis réparé le même
  jour côté jeu, a rendu son bouton à la console.

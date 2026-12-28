# Le pupitre Circuit Playground : un petit poste de pilotage sur la carte de Sam

*28 décembre 2026. État : les cinq lots sont écrits (programme sur la carte de Sam, protocole, carte virtuelle, cinq pages par appareil, les pages des modes, vingt-trois événements, inclinaison et sons) ; Sam a essayé le lot 1 sur la vraie carte le 28 décembre (« tout marche bien ») ; restent à essayer avec elle les pages des modes, le manche et les sons. Mode d'emploi : [PUPITRE-CPX](PUPITRE-CPX.md). Mode de travail : lots courts, chacun publié seul.*

Demandes de Sam, mot pour mot : « on fait un super programme pour Adafruit circuit playground express super intégré au jeu » et « Chaque
appareil et chaque mode doit avoir plein de visuels interactifs sur le adafruit ».

La carte : Adafruit Circuit Playground Express (USB 239A:8018). Dix voyants de couleur en anneau, deux boutons, un interrupteur, sept
pastilles tactiles (A1 à A7), un accéléromètre, un capteur de lumière, un haut-parleur. Micro et infrarouge : écartés.

## 1. Le principe

- **La carte affiche et envoie des gestes, le jeu décide.** Les visuels sont des données du jeu (`src/pupitre/`) : une page est une ligne de
  table, dessinée par une fonction pure qui rend dix couleurs. Ajouter une page ne demande jamais de reprogrammer la carte.
- **Les gestes passent par le chemin des manettes** (`src/input/devices.ts`, `KeyAction`) : mêmes actions que les touches, mêmes refus.
- **Trois vues d'une même chose** : la vraie carte, la carte virtuelle des Paramètres (cliquable, sans matériel), la fausse carte des tests.
- **Éteint par défaut.** Le port s'ouvre par un clic du joueur ; le Linux n'est pas nécessaire. Un seul propriétaire du port à la fois.

## 2. La grammaire, la même partout

| Geste | Effet |
|---|---|
| **B** court | page suivante ; **B** long : retour à la page que le jeu choisit seul (« auto ») |
| **A** court | l'action de la page ; s'il y a une alarme, l'acquitter d'abord |
| **A** long | rend les commandes, comme ⌫ |
| **Interrupteur** | à gauche « je regarde » : aucun geste ne commande l'appareil ; à droite « je pilote » |
| **Pastilles A1 à A7** | A1 train ou patins, A2 volets ou portes, A3 lumières, A4 frein ou crochet, A5 et A6 moins et plus de la page, A7 homme mort du manche |
| **Inclinaison** | seulement si l'option est allumée, l'interrupteur à droite et A7 touchée ; A7 lâchée ou carte muette : neutre |

| Couleur | Sens |
|---|---|
| blanc | repère, pointeur, geste reçu (tout de suite, par la carte elle-même) |
| vert | normal, accepté par le jeu |
| bleu | navigation, ciel, information |
| ambre | attention, limite proche, **refusé** (deux battements lents) |
| rouge | alarme, et rien d'autre |
| violet | trou noir, temps ralenti |

Pas plus de trois clignotements par seconde (photosensibilité), sauf choix explicite du joueur ; intensité modérée, suivie du capteur de lumière.

## 3. Les appareils : leurs pages

Chaque page donne : ce qu'on voit, puis *ce que fait A*. A5 et A6 règlent la valeur de la page quand elle en a une.

| Appareil | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| **F-35B/C** | Horizon qui penche ; *pilote automatique* | Poussée, postcombustion en ambre ; *automanette* | Incidence et G, limite en ambre ; *aérofrein* | Finale : axe, pente, trois verts du train ; *train* | Combat : verrouillage, arme, menace par sa direction ; *leurres* |
| **A320** | Horizon ; *AP* | Poussée des deux moteurs, une moitié chacun ; *A/THR* | FCU : cap choisi et cap tenu ; *mode géré* | Finale : axe, pente, volets, train ; *train* | Sol : spoilers armés, freins, portes ; *spoilers sol* |
| **H145** | Dérive au sol, le point au centre à l'arrêt ; *stationnaire* | Rotor et deux couples ; *pilote automatique* | Horizon et vario ; *tenir l'altitude* | Câble : charge, tension, longueur ; *crochet* | Hauteur radio, vortex en ambre ; *projecteur* |
| **EC130** | Dérive au sol ; *stationnaire* | Rotor et couple ; *pilote automatique* | Horizon et vario ; *tenir l'altitude* | Câble et charge ; *crochet* | Hauteur radio, autorotation ; *projecteur* |
| **Ranger** | Attitude : nez et sens de marche ; *SAS* | Orbite : la place entre périgée et apogée ; *circulariser* | Poussée et carburant ; *poussée prévue* | Descente : hauteur, vitesse verticale, dérive ; *train* | Bord : batterie, oxygène ; *mode RCS* |
| **Lander** | Attitude ; *SAS* | Orbite ; *circulariser* | Poussée et carburant ; *poussée prévue* | Descente ; *se poser* | Bord ; *mode RCS* |
| **Endurance** | L'anneau qui tourne, à sa vraie vitesse ralentie ; *anneau plus ou moins* | Orbite ; *circulariser* | Attitude ; *SAS* | Amarrage : axe, roulis, vitesse ; *amarrer* | Bord : batterie, équipage ; *mode RCS* |
| **Navette** | Phase : compte, montée, orbite, rentrée ; *lancer ou retenir le compte* | Montée : poussée, réservoir, boosters ; *caméra suivante* | Orbite : OMS gauche, droite, RCS ; *pilote orbital* | Rentrée : échauffement, roulis, couloir ; *aérofrein* | Bord : soute, piles, circuits hydrauliques ; *portes de la soute* |
| **Drone de course** | Horizon FPV ; *armer* | Batterie par cellule ; *mode de vol* | Quatre moteurs, un quart chacun ; *mode tortue* | Course : prochaine porte, tour, écart au record ; *recommencer* | Maison : direction, distance ; *tenir l'altitude* |
| **Drone photo** | Horizon et nacelle ; *photo* | Batterie ; *mode de vol* | Nacelle : son angle ; *nacelle à zéro* | Maison : direction, distance ; *rentrer* | Vent et dérive ; *tenir l'altitude* |

## 4. Les modes : ce que le jeu met en avant seul

| Mode | Page mise en avant | Interaction | Événements brefs par-dessus |
|---|---|---|---|
| Au sol | état prêt : train, volets, freins | A : l'action de départ de l'appareil | moteur lancé, porte fermée |
| Décollage | poussée qui remplit l'anneau, vitesse qui monte | A1 rentre le train | roues quittées, train rentré |
| Croisière | horizon, cap en bleu | A5 et A6 : cap choisi | point de route franchi |
| Approche, atterrissage | axe et pente, trois verts | A : train ; A4 : aérofrein | toucher : onde blanche, note du poser |
| Combat | menace par sa direction, verrouillage | A : leurres. Aucun tir depuis la carte | tir, missile en approche, touché, abattu |
| Ravitaillement | place derrière le panier, contact | A : pilote de ravitaillement | contact, plein |
| Voltige | figure en cours, G | A : recommencer | figure réussie, note |
| Amarrage | axe, roulis, vitesse de rapprochement | A : amarrage automatique | arrimé : anneau vert qui se ferme |
| Lancement de la navette | compte à rebours, puis réservoir | A : lancer, retenir | allumage, séparation des boosters, coupure |
| Rentrée | plasma, silence radio | A5 et A6 : aérofrein | radio perdue, radio revenue |
| Sauvetage, treuil | tension du câble, balancement | A : treuil ; A4 : crochet | chargé, déposé |
| Course de drones | prochaine porte, tour | A : recommencer | porte franchie, tour, record |
| École | la jauge de la leçon, son but | A : aide ; B long : recommencer | but atteint, note |
| Défis et missions | avancement, objectif suivant | A : objectif | réussi, manqué, médaille |
| À pied | boussole vers l'appareil, distance | A : monter à bord ; A3 : lampe | à portée de porte, embarqué |
| Caméra libre, spectateur | boussole de la vue, vitesse | A : revenir à bord ; inclinaison : tourner la vue (option) | retour à bord |
| Suivre un autre joueur | sa direction et son allure ; aucune de nos alarmes | A : joueur suivant | il décolle, il se pose |
| Salle | les joueurs autour, un point chacun | A : saluer par le message prêt | arrivée, départ, message |
| Pause | respiration lente, bleue | A : reprendre | reprise |
| Menu, écran-titre | l'anneau de Gargantua qui tourne | A : valider ; B : suivant ; l'inclinaison fait couler la lumière | jeu lancé |
| Crash, éjection | rouge qui s'éteint en trois secondes, puis veille | A : reprendre le vol | éjection, parachute |
| Trou noir, Gargantua | temps ralenti : l'anneau violet tourne moins vite | A : cible ; A5 et A6 : temps du jeu | horizon proche, trou de ver franchi |
| Photo | cadre et exposition | A : déclencher ; A5 et A6 : exposition | photo prise |
| Sans le jeu | veille calme ; A et B changent la lumière | tout reste local | — |

Aucune case n'est « sans objet » : un appareil sans rapport avec un mode (un drone n'a pas d'amarrage) n'y entre pas, la page suit le mode.

**Le garde** : la table des appareils est un `Record<VesselId, …>` et celle des modes un `Record<PupitreMode, …>` ; un appareil ou un mode
ajouté sans sa ligne ne compile pas, et un test refuse moins de quatre pages ou une page sans action.

## 5. Le protocole

Lignes courtes en ASCII, 115200 bauds : `>TYPE champs*CC`, `CC` étant la somme CRC-8 du corps. La carte se présente (nom, version,
identifiant), le jeu répond ; chacun bat au moins une fois par seconde. Une ligne fausse, trop longue ou inconnue est ignorée et comptée.

- vers le jeu : présentation, état (boutons, pastilles, interrupteur, inclinaison, lumière), 20 fois par seconde au plus ;
- vers la carte : dix couleurs, 20 fois par seconde au plus et seulement si elles changent ; effet bref ; intensité ; son.
- **Silence de 2 s** : la carte efface l'affichage et le montre ; le jeu lâche tout ce que la carte tenait. Rien ne reste tenu.

Le code du protocole de la carte est un en-tête C++ pur, compilé aussi sur l'ordinateur ; lui et le TypeScript passent les mêmes vecteurs.

## 6. Preuves

- fausse carte et vecteurs communs ; explorateur : débranchée, rebranchée, muette, bavarde, lignes fausses, changement d'appareil, ⌫,
  interrupteur ; aucun ordre ne reste tenu, aucun affichage périmé, jamais plus de trois clignotements par seconde ;
- témoins positifs : ordre tenu après débranchement, clignotement trop rapide, page sans action ;
- coût par image mesuré sur machine calme (cible : moins de 0,1 ms) ; éteint : rien ;
- une planche des visuels par lot, tirée de la carte virtuelle (`docs/progress/pupitre-cpx/`), puis l'essai réel avec Sam.

## 7. Lots

1. Programme de la carte, protocole, fausse carte, carte virtuelle, panneau des Paramètres.
2. F-35, A320, H145, EC130.
3. Navette, Ranger, Lander, Endurance, trou noir.
4. Drones, à pied, École, combat, salle, menus.
5. Finitions, sons, manche par inclinaison, mode d'emploi illustré.

**Avant d'écrire sur la carte** : son contenu actuel (Circuit Playground Firmata 2.5) est copié depuis le chargeur (`CURRENT.UF2`), avec
taille, empreinte et commande de remise en place. Sans cette copie, rien n'est écrit.

**Outils** : arduino-cli 1.6.1 et le cœur Adafruit SAMD, dans un dossier à part (`~/.kerr-lab/cpx-tools`), rien d'installé pour tout le Mac.

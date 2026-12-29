# Le pupitre Circuit Playground : l'installer, le brancher, s'en servir

La petite carte ronde d'Adafruit (**Circuit Playground Express**) devient un poste de pilotage du jeu : ses dix voyants montrent le vol, ses
boutons et ses pastilles commandent l'appareil. Sans la carte, le même pupitre est dessiné et cliquable dans **Paramètres › Commandes ›
Circuit Playground**. Le plan et les choix : [PLAN-PUPITRE-CPX](PLAN-PUPITRE-CPX.md).

## 1. Mettre le programme sur la carte (une seule fois)

1. Brancher la carte à l'ordinateur par USB.
2. Presser **deux fois vite** le petit bouton **RESET**, au centre. Les dix voyants passent au vert et un disque **CPLAYBOOT** apparaît.
3. **Garder ce que la carte avait** : copier `CURRENT.UF2`, sur ce disque, dans un dossier à soi. Le recopier plus tard sur CPLAYBOOT remet
   la carte comme avant.
4. Copier sur CPLAYBOOT le programme du jeu : [pupitre-cpx.uf2](../devices/circuit-playground/pupitre-cpx.uf2) (45 Ko), aussi téléchargeable
   depuis l'écran du jeu. La carte redémarre seule et montre un anneau violet qui tourne.

macOS peut dire que le disque a été « mal éjecté » : c'est la carte qui a redémarré, tout va bien.

## 2. La connecter au jeu

Il faut **Chrome ou Edge sur un ordinateur** (Safari, Firefox et l'iPad n'ont pas de port série : le jeu le dit, la carte dessinée y marche).

1. Dans le jeu : **Échap**, **Paramètres**, **Commandes**, **Circuit Playground**, puis **Connecter la carte…**
2. Chrome ouvre une petite fenêtre : choisir **Circuit Playground Express**, puis **Connexion**. Personne d'autre que vous ne peut le faire.
3. **Essayer les voyants** allume les dix un par un, puis tous en rouge, vert et bleu.

« Reprendre la carte toute seule » (éteint au départ) la reconnecte ensuite au démarrage du jeu et quand on la rebranche.

## 3. S'en servir

| Geste | Effet |
|---|---|
| **B** | page suivante ; **maintenu** : le jeu choisit de nouveau la page |
| **A** | ce que la page annonce ; s'il y a une alarme, l'acquitter d'abord ; **maintenu** : rendre les commandes, comme ⌫ |
| **Interrupteur à gauche** | « je regarde » : rien ne commande l'appareil, les pages tournent |
| **Interrupteur à droite** | « je pilote » |
| **A1 à A4** | les commandes de l'appareil : train, volets, phares, aérofrein… (l'écran des Paramètres les nomme) |
| **A5, A6** | moins, plus de ce que la page montre ; maintenus, ils répètent. Sans valeur à régler : la force des voyants |
| **A7** tenue | piloter en penchant la carte, si l'option est allumée (ci-dessous) |

- Un éclat **blanc** près du doigt : la carte a senti le geste. **Vert** : le jeu l'a pris. **Ambre**, deux battements : refusé.
- **Rouge** : une alarme, et rien d'autre. Quatre voyants seulement : la page reste lisible sur les autres.
- Aucun voyant ne clignote plus de trois fois par seconde.
- Aucun tir depuis la carte : la page de combat ne lance que les leurres.

**Piloter en penchant la carte** (Paramètres › Commandes, éteint au départ) : interrupteur à droite, un doigt **reste** sur A7. La position de la
carte à cet instant est le milieu, sur la table ou dans la main. Côté droit vers le bas : virer à droite ; côté USB vers le haut : cabrer. Le doigt
levé, l'interrupteur bougé, la carte débranchée, ⌫ ou un autre appareil : plus aucun ordre, jusqu'à un nouvel appui. Pas pour les drones, qui ont leurs propres manches.

**Les sons** (éteints au départ) : la carte dit d'un bip court une action prise, d'un plus grave un refus, et marque l'alarme nouvelle, le poser,
l'amarrage, l'étape franchie.

**Sans le jeu**, la carte reste jolie et utile : **B** change de scène (anneau, respiration, **niveau à bulle**, lampe), **A** change de
couleur. Si le jeu se tait deux secondes, elle le montre en ambre puis revient à ses scènes. Débranchée ou muette, le jeu lâche tout ce
qu'elle tenait.

## 4. Les pages

Cinq par appareil, dessinées avec des chiffres de démonstration : [planche animée](progress/pupitre-cpx/planche.html). Le jeu met en avant
celle qui convient au moment : la finale en approche, la phase de vol au lancement de la navette.

Certains modes ont la leur, avant celles de l'appareil : les **menaces** en combat (de l'ambre du côté d'où elles viennent, battant pour un missile),
le **panier** en ravitaillement et le **port** à l'amarrage (ramener le point au centre), la figure, la leçon, les objectifs, le sauvetage, la course,
le temps ralenti près de Gargantua, le chemin de l'appareil à pied. Et vingt-trois événements passent un instant par-dessus : train sorti, posé,
étage largué, arrimé, étape franchie, touché, réussi… Toutes sur la [planche des modes](progress/pupitre-cpx/planche-modes.html) ; quatre modes
vraiment joués, la vue du jeu et la carte ensemble : [planche en jeu](progress/pupitre-cpx/planche-en-jeu.html).

## 5. Si quelque chose ne va pas

| Ce qu'on voit | Que faire |
|---|---|
| « Cette carte n'a pas le programme du jeu » | refaire l'étape 1 |
| « Ce port est pris » | l'ordinateur de bord Linux lit la carte : l'y déconnecter. Un seul des deux à la fois |
| Voyants ambre qui respirent | le jeu ne parle plus : onglet fermé, ou caché longtemps |
| Une pastille répond mal | débrancher et rebrancher sans la toucher : la carte mesure son repos au démarrage |

## 6. Pour qui touche au code

| Fichier | Rôle |
|---|---|
| `devices/circuit-playground/pupitre/panel.h` | tout ce que fait la carte, sans matériel : compilé aussi sur l'ordinateur par les tests |
| `devices/circuit-playground/pupitre/pupitre.ino` | les broches, l'accéléromètre, les pastilles, le son |
| `devices/circuit-playground/build.sh` | construit le `.uf2` (outils à part, versions fixées ; deux constructions donnent le même fichier) |
| `src/pupitre/board.ts` | le jumeau de `panel.h` : la carte dessinée, la fausse carte des tests |
| `src/pupitre/protocol.ts`, `link.ts`, `web-serial.ts` | les lignes, une carte sur un port, le port du navigateur |
| `src/pupitre/crafts.ts`, `modes.ts`, `draw.ts` | **les pages** : une ligne de table par appareil et par mode, dessinée par une fonction pure |
| `src/pupitre/moments.ts`, `events.ts` | les pages propres à un mode ; ce qui vient de se passer, lu entre deux relevés |
| `src/pupitre/stick.ts`, `sounds.ts` | la carte penchée ; ses quelques sons |
| `src/pupitre/pupitre.ts`, `flash-guard.ts` | la grammaire des gestes, la réponse du jeu, la limite des éclats |
| `src/pupitre/host.ts`, `page.ts`, `sense.ts` | le pupitre dans la page : ses cartes, ce qu'il demande, ce qu'il lit |

Ajouter un appareil ou un mode sans sa ligne ne compile pas. Une page ne demande jamais de reprogrammer la carte. Toucher à `panel.h` : changer
son jumeau, lancer `build.sh`, puis `bun test tests/pupitre`. Preuves : `tests/pupitre*.test.ts`, `tests/verify/pupitre-explore.test.ts`
(CPX-1 à 8), e2e `pupitre`. Planche : `bun scripts/pupitre-plate.ts`.

**Licences** des morceaux du programme : cœur Arduino SAMD d'Adafruit (LGPL 2.1 ou plus), bibliothèques Adafruit NeoPixel (LGPL 3) et Adafruit
FreeTouch (MIT). Les sources et la construction sont ici.

## Essayé sur la vraie carte

- **28 décembre 2026, vers 23 h 50 (heure de Paris)**, M1 Max, la carte de Sam, avec le premier lot du jeu (`25d4b6baf`). Sam : « 1 : ok c'est
  le bon coté / 2 : tout marche bien ». Le **sens de l'inclinaison** est donc le bon, et la connexion, les voyants, les pages, l'interrupteur
  et les actions marchent avec le jeu. Rien de signalé sur l'intensité ni sur les pastilles : les valeurs d'origine sont gardées.
- **Pas encore essayés avec la carte** : les pages propres aux modes, piloter en penchant la carte, ses sons.

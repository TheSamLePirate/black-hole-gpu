# Analyse — où part le temps de développement, et comment le reprendre (1er janvier 2027)

**État** : analyse demandée par Sam, en lecture seule. Aucun test, e2e ni build lancé ; rien de changé dans le code. Les lots du §5 sont des
propositions, reprises et précisées dans [PLAN-ORCHESTRATEUR-E2E](PLAN-ORCHESTRATEUR-E2E.md), qui fait foi pour la suite. Suite de [PLAN-VERIFICATION-RAPIDE](PLAN-VERIFICATION-RAPIDE.md) (28 décembre), dont elle mesure l'effet.

## 1. En bref

1. **La CI n'est plus le frein.** Site en ligne en 17 min (médiane, 58 runs verts depuis le 28 déc.) contre 58 min la semaine d'avant ; 10 runs rouges sur 77.
2. **Le frein est le GPU du Mac** : une seule file pour trois usages incompatibles (essais de fonction, images, mesures de vitesse), et trop de
   créneaux perdus. Le 1er janvier de 13:48 à 16:57 : 40 créneaux, 160 min de GPU, **20 ratés (96 min)**.
   46 min n'ont rien produit du tout ; d'autres créneaux ratés ont quand même donné des images utiles.
3. **Un essai rouge sur trois environ montre un vrai défaut du jeu.** Les autres : essai mal écrit, garde d'inventaire, délai ou machine.
4. **On mesure plus fin que le bruit** : un seuil de 0,3 ms, avec des lancements séparés qui varient de 1,4 ms.
5. **Les règles vivent dans des textes et des messages, pas dans les outils.** Le même blocage de file a frappé trois sessions le même jour.

## 2. Sources et limites

- Base de T3 Code : 454 fils des projets du jeu, de Kerr Rust et des serveurs ; environ 124 000 commandes. « Avant » : 16 nov. → 27 déc. ; « depuis » : 28 déc. → 1er janv.
- 1 000 runs GitHub (15 nov. → 1er janv.), jobs détaillés des 147 derniers, journaux des runs rouges.
- Journal des verdicts e2e des deux Macs (depuis le 28 déc.), 1 794 enregistrements d'e2e du MacBook (18 déc. → 1er janv.), dossier de coordination.
- Limites : les sessions parallèles s'additionnent. Le classement des commandes se fait par mots-clés. Le temps où une session est arrêtée en attendant une
  tâche de fond n'est pas compté. Les deux périodes ne portent pas sur le même travail. La cause des e2e rouges est lue par moi dans le message suivant de l'agent.

## 3. Ce que disent les mesures

### 3.1 Le temps actif des sessions du jeu

| Poste | Avant (394 h) | Depuis (96 h) |
|---|---:|---:|
| e2e, images, mesures | 20,5 % | 32,3 % |
| Attentes (`sleep`) | 6,4 % | 9,4 % |
| Preuves (explorateurs, mutation) | 4,7 % | 6,5 % |
| Tests unitaires | 5,4 % | 4,6 % |
| Types, Biome, shaders | 3,6 % | 4,6 % |
| CI et push | 2,7 % | 2,0 % |
| **Vérifier et attendre, en tout** | **43 %** | **59 %** |
| Modèle (réfléchir, écrire) | 39,0 % | 18,5 % |
| Autres (lecture, scripts, git, images) | 17,8 % | 22,0 % |

Depuis le 28 déc., suivre un e2e ou un job distant (journaux, état, `tail`) a pris 15,0 h de commandes, le lancer 14,1 h. 1 509 commandes contiennent un `sleep`.

### 3.2 La file du MacBook, le 1er janvier

| Cause | Fait |
|---|---|
| Verrou pris deux fois | `lab-run` tient la file, l'e2e qu'il lance attend la même file. Overclock 12 min, Cartes environ 6 min, Film trois créneaux (29 min) dans 1 h 30 de boucle muette, plus un de 5 min rendu sans mesure (code 75). Corrigé par Cartes (`562eba058`), pas encore sur `main` |
| Délai compté pendant l'attente | Essai complet des câbles : 7 min écoulées dans la file, rien de dessiné. Inscrit au registre, ouvert |
| `--max` trop court | Littoral : coupé à 7 min avant sa dernière vue |
| Scène mal choisie | Nuit à Étretat, crépuscule à Bora Bora, Porto et Canaille mal cadrés, Everest dans l'ombre, arbres devant Half Dome |
| Image prise pendant le chargement | Zoom, « avant » inutilisable ; puis 30 fichiers chargés pendant la mesure |
| Import oublié, correctif à moitié appliqué | Mann, Miller, zoom |

Presque tout cela se voit **sans GPU**, avant de prendre la file.

### 3.3 Les e2e

- 836 fichiers ; **153 différents** lancés depuis le 28 déc. Le tri du 28 déc. en compte 478 endormis et attend toujours Sam.
- 864 verdicts sur les deux Macs : 193 rouges (22 %), 7,1 h sur 27,5. Ne sont pas comptés : 668 départs lancés directement, sans
  verdict, et les créneaux de `lab-run`. Durée médiane d'un fichier : 76 s. `near-sea` : 94 lancements ; `near-life` : 37.
- Causes, sur deux échantillons (130 sorties rouges depuis le 14 déc., 77 attribuables) : défaut du jeu 25, essai faux ou périmé 23, garde d'inventaire
  ou de taille 17, délai, charge ou machine 12.
- GPU du MacBook, 18 déc. → 1er janv. (84 h d'enregistrements) : **sondes, A/B et mesures 37 h**, essais de fonction 36,5 h, films et captures 10 h.

### 3.4 La précision des mesures

- Câbles, même vue, lancements séparés : 22,9 et 21,7 ms (nouveau code), 23,0 et 23,1 (ancien). Écart de 1,4 ms entre passages qui devraient être proches.
- Seuil demandé au littoral : 0,3 ms. Cette méthode ne peut pas le juger.
- Les A/B alternés déjà décrits dans GRAPHICS-PIPELINE descendent souvent à 0,0–0,2 ms d'écart A/A, mais pas toujours (jusqu'à 1 ms, et plus en vol).

### 3.5 La CI et la mutation

- Partie de tests la plus longue : 12,3 min ; moyenne des huit : 8,7. L'équilibre peut rendre 3,6 min au plus.
- 11 tests différents ont rougi les runs depuis le 28 déc. ; **9 durent moins de 0,6 s**. Ils pouvaient être vus avant `main`.
- 16 mises en ligne sur 77 ne changeaient que des tests, des docs ou des scripts. **Corrigé** : le site publie une partie de `docs/` (guides, images) ;
  2 des 16 en touchaient, et la liste exacte des entrées reste à établir ([audit](AUDIT-CI-E2E-2027-01-01.md) §7).
- `main` n'est pas protégée : tout part directement dessus, et le rouge se voit après.
- La mutation est prévue à 03:15 UTC ; GitHub l'a lancée entre 09:16 et 11:20 UTC chaque jour depuis le 20 déc. Elle dure 3 à 6 h, donc **en plein travail**, avec
  jusqu'à 10 des 20 machines du compte. 139 heures de machine en cinq passages.

### 3.6 La documentation et la coordination

- `progress-to-destination.md` : 2,7 Mo. Dans les sorties de commande depuis le 28 déc., il apparaît 70 fois en conflit de fusion ; le registre, deuxième, 16 fois.
- 184 commits sur 790 touchent le journal, 169 le registre, 106 le catalogue des e2e.
- BH-API et GRAPHICS-PIPELINE pèsent 0,6 Mo chacun : une session ne peut pas les « lire avant de travailler ».
- 1 046 messages entre sessions en cinq jours, contre 387 de Sam. Une bonne part répartit la file, les tours d'envoi et les accords.

## 4. Les principes proposés

1. **Le GPU ne sert qu'à ce que le processeur ne peut pas dire.** Tout le reste est vérifié avant la file.
2. **Un échec ne se relance pas à l'identique.** Deuxième rouge du même code : arrêt et message, jamais de boucle.
3. **La preuve est proportionnée au risque**, et un outil dit laquelle.
4. **Une mesure annonce d'abord ce qu'elle sait voir.** Sous ce seuil, elle n'est pas lancée.
5. **`main` n'est jamais rouge** : la CI juge la branche, puis elle entre seule.
6. **Une règle répétée deux fois devient du code.**

## 5. Les lots, dans l'ordre

### Lot 1 — la file ne perd plus de créneau
- Mettre `562eba058` sur `main` et réinstaller `file-labo`.
- Faire partir tous les délais une fois la place obtenue, e2e direct compris.
- Disjoncteur : même commande et même code déjà rouges, la file refuse (sauf `--again "raison"`). Aucune sortie en 60 s : alerte à la session.
- `--max` proposé d'après les durées connues.
- **Plafond** : les 96 min du 1er janvier, dont 46 à coup sûr. **Preuve** : un témoin par cas.

### Lot 2 — le contrôle avant la file : `bun run e2e --check <nom>`
Sans Chrome, en quelques secondes visées : types et imports du fichier, gardes des e2e, membres `__bh` existants, hauteur du Soleil, œil au-dessus du sol, relief
devant la cible, tuiles en cache, somme des attentes contre `--max`. La file le lance seule et refuse un essai qui ne passe pas.
**Plafond** : une part des deux tiers de rouges qui ne sont pas des défauts du jeu ; à mesurer.

### Lot 3 — trois files au lieu d'une

| Classe | Machine | Règle |
|---|---|---|
| Fonction (menus, vol, réseau) | partagée | un Chrome par Mac ; deux à la fois seulement plus tard, si des verdicts doublés le prouvent |
| Image | un GPU, sans calme exigé | paquets courts, les plus courts d'abord |
| Mesure | seule, froide | groupées dans un ou deux créneaux par jour, jamais au fil de l'eau |

Et une **page chaude** pour chercher une image : un Chrome gardé ouvert, où l'agent change vue et shader sans tout relancer. Elle ne rend aucun verdict ; l'e2e passe une fois, à la
fin. Gain non mesuré ; `near-sea` et ses 94 lancements sont le bon essai.

### Lot 4 — mesurer moins, et juste
- Un seul instrument : A/B alternés dans le même lancement, temps GPU par passe. Il donne l'écart A/A d'abord.
- Résultat en trois mots : « plus lent », « pas plus lent que X », « non concluant ». Pas de conclusion sous trois fois le bruit.
- Par lot, mesurer seulement si un chemin chaud est touché. Le cumul des petits coûts se juge une fois par semaine sur J0, contre la semaine d'avant.
- **Plafond** : 37 h de GPU en deux semaines.

### Lot 5 — la preuve selon le risque : `bun scripts/lot.ts`
Il lit le changement et écrit la liste fermée de ce qui est exigé.

| Classe | Exemple | Exigé |
|---|---|---|
| D | docs, tests, outils | gardes ; pas de redéploiement si rien de publié ne change |
| V | une image, un panneau | tests proches, un e2e, une planche |
| S | vol, réseau, sauvegardes | V, et les explorateurs touchés |
| P | noyau, passe, grille du sol | V, et une mesure |

Les explorateurs, les invariants et leurs témoins restent : ils prouvent le comportement, et la CI les porte.

### Lot 6 — une branche entre seule dans `main`
- Branche → PR → CI → fusion automatique → mise en ligne. La file de fusion de GitHub demande une organisation ; la fusion automatique marche sur un dépôt public personnel.
- `gate.ts` sert aussi aux PR (aujourd'hui elles repassent tout) ; un arbre déjà prouvé n'est pas rejoué après la fusion.
- Le hook local garde Biome, types et gardes. Le tour d'envoi n'est plus géré par messages.
- Rééquilibrer les huit machines : 3,6 min au plus.

### Lot 7 — alléger ce que chaque lot traîne
- Journal : un fichier par entrée (`docs/journal/…`), l'index est généré. Les conflits disparaissent par construction.
- Même chose pour le registre (une fiche par défaut) et le catalogue (généré depuis l'en-tête des e2e).
- BH-API et GRAPHICS-PIPELINE : un sommaire court et des fiches par passe ou par espace.
- E2e : un socle d'environ 30, les endormis rangés hors du chemin des gardes, retrouvables.
- Mutation : chaque jour les domaines changés, la totalité une fois par semaine.

### Ce que je ne ferais pas
- **Ajouter des machines de CI** : elle n'est plus le frein.
- **Louer des GPU avant les lots 1 et 2** : avec 22 à 50 % d'échecs, on paierait beaucoup d'essais ratés. Ensuite oui, pour les classes fonction et image ; les mesures restent sur les Macs.
- **Ajouter des preuves ou relever la mutation** maintenant.
- **Plus de deux sessions qui dessinent sur le même Mac.** Une troisième avance sur du code ou des données.

## 6. Comment savoir si ça marche

| Indicateur | Aujourd'hui | Visé |
|---|---:|---:|
| Créneaux GPU ratés | 50 % (1er janv.) | 10 % |
| e2e rouges | 22 % | 10 % |
| Vérifier et attendre, part du temps actif | 59 % | 35 % |
| Push → site en ligne | 17 min | 12 min |
| Runs rouges sur `main` | 10 sur 77 | 0 |
| Conflits du journal (sorties relevées en 5 jours) | 70 | 0 |

Les valeurs visées sont des objectifs, pas des prévisions. Un script lit ces six chiffres chaque semaine ; un lot qui ne bouge pas le sien est retiré.

## 7. Décisions de Sam : oui aux quatre (1er janvier 2027)

1. Ranger les e2e endormis hors du chemin (rien d'effacé) ?
2. Protéger `main` et passer par des PR fusionnées seules ?
3. Mesurer la vitesse seulement quand un chemin chaud est touché, et le cumul chaque semaine ?
4. Mutation : domaines changés chaque jour, la totalité chaque semaine ?

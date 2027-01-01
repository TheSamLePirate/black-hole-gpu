# La file du labo, pour un projet qui n'est pas le jeu

`~/.kerr-lab/bin/file-labo` fait passer sur un Mac un seul travail graphique à la fois, tous projets confondus. Il suffit de Bun ; rien du dépôt du jeu n'est
nécessaire. Cette page est copiée à côté de l'outil sur chaque Mac.

## Les règles

1. **Tout ce qui dessine passe par la file** : une fenêtre, un rendu hors écran, un essai avec la carte graphique. Aucun autre verrou à côté : deux verrous, et deux projets dessinent ensemble.
2. **Chaque lancement est borné** : `--max <minutes>` (30 sans rien dire). Au bout, le programme et tout ce qu'il a lancé sont arrêtés.
3. **Un essai ordinaire n'attend que son tour.** Aucun calme demandé, aucune attente de plus.
4. **Une mesure de vitesse se lance avec `--calm`** : son tour venu, elle attend que le processeur se calme (5 min au plus, sinon code 75).
5. **Le travail lourd du processeur** (compilation, tests, crochet de commit, serveur, foule simulée) se lance avec `--after-measure` : il attend la fin d'une mesure, et rien d'autre.
6. **Quand quelqu'un joue ou regarde, `--now "<qui>"`** : départ immédiat. Une mesure en cours est marquée gâchée (code 78), et personne d'autre ne démarre avant la fin.
7. **Le même échec deux fois de suite est refusé** (code 77) tant que ni le code suivi par git, ni le programme nommé dans la commande, ni ses options n'ont changé. `--again "<raison>"` le rejoue.
8. **Plusieurs essais qui vont ensemble font un seul paquet** : un script, un seul `file-labo` autour, l'un après l'autre.
9. **On lance sur le Mac où l'on est.** Une machine réservée refuse ce qui vient d'un autre Mac, pas ce qui s'y lance sur place.
10. **On n'arrête pas le travail d'un autre.** L'attente dit qui tient le Mac, et depuis quand.

## Cinq exemples

```sh
file-labo --label "moteur: vol" --max 2 -- build/vol play --seconds 20                  # un essai : son tour, puis part
file-labo --label "moteur: vitesse" --max 3 --calm -- build/vol bench --seconds 20      # une mesure : seule, au calme
file-labo --label "moteur: paquet" --max 10 -- sh essais.sh                             # plusieurs essais, un seul tour
file-labo --after-measure -- make -j8                                                   # compiler sans gâcher une mesure
file-labo --label "moteur: partie" --now "Sam joue" -- build/vol                        # devant quelqu'un : tout de suite
```

Par ssh, le chemin entier : `ssh <mac> '~/.kerr-lab/bin/file-labo --label … -- …'`.

## Les codes de sortie

Celui du programme, sauf : `2` demande mal écrite · `75` jamais assez calme, rien lancé · `76` un outil attendait le verrou de son propre paquet · `77` refusé, même échec ou
machine réservée · `78` mesure gâchée par un autre lancement · `124` arrêté au bout de `--max`.

## Ce que l'outil ne voit pas

- Une bibliothèque, un shader compilé ou des données ignorés par git et non nommés dans la commande : s'ils ont changé, `--again "<raison>"`.
- Un dossier sans git : aucun refus du même échec.
- Un travail lancé sans `file-labo`. Un serveur ou une foule déjà en route avant une mesure la gêne : l'arrêter avant.

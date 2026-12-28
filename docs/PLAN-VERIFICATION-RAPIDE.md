# Plan — des vérifications rapides, et une CI verte

**État (28 décembre 2026)** : ouvert à la demande de Sam (« ça prend beaucoup de temps, et assez souvent il y a des problèmes de CI »).
Lots 1, 2, 3 (en partie), 4, 6 et 8 faits le même jour ; décisions de Sam (§5) : D1, D2 et D4 en place, D3 et D5 refusées. Restent les suites du §4. Le code fait foi.

Ce plan ne retire aucune preuve : il les rend moins chères et dit leur résultat plus tôt. Le processus reste
[VERIFICATION-FORMELLE.md](VERIFICATION-FORMELLE.md), les explorateurs ceux de [PLAN-VERIFICATION-REELLE.md](PLAN-VERIFICATION-REELLE.md).

## 1. Ce que disent les journaux (mesuré)

Sources : les 1 000 derniers runs GitHub (14 nov. → 28 déc., dont 956 du site), les journaux de 230 jobs rouges, 63 831 commandes des sessions
Claude et Codex dans T3 Code (16 nov. → 28 déc.), 2 039 lancements d'e2e retrouvés dans les transcriptions.

**La CI**

| Mesure | Valeur |
|---|---|
| Runs du site jugés (verts ou rouges) | 648, dont 232 rouges (36 %) |
| Temps cumulé avec `main` rouge | 384 h, en 65 épisodes |
| Rouges poussés par-dessus un `main` déjà rouge, sans cause neuve | 149 sur 232 |
| Durée médiane d'un run vert | 16 min mi-novembre, 59 min la semaine du 21 déc., 17 à 31 min depuis les huit machines (27 déc.) |
| Du début du job au premier test rouge | 10 min en médiane |

Ce qui a rougi les 232 runs :

| Cause | Runs |
|---|---|
| Gardes seules (horloge murale, traductions, crédits, catalogue des e2e, budgets de noyaux…) | 90 |
| Tests unitaires | 50 |
| Une garde et un autre test | 43 |
| Format Biome | 18 |
| Explorateurs seuls | 18 |
| Taille du site, image du serveur, journal perdu | 8 |
| Un e2e ou une sonde qui casse dès son import | 5 |

Depuis le 10 décembre les gardes seules ne font plus que 7 rouges sur 71 ; les tests unitaires, 23. Un délai de test dépassé apparaît dans 25 runs,
et il est la seule cause de 19 : surtout `flight-explore` (8) et `entry` (8), lents sur la machine de la CI, sans défaut trouvé.

**Le banc de mutation** : 18 nuits rouges sur 19 terminées. Deux causes : des domaines sous le seuil de 90 % (sept la nuit du 27 déc., de
24 % à 87 %) et des jobs coupés à 350 min. Aucun code ne rapporte ces scores : le tableau de bord et `check:proofs` lisent les fichiers
commités, plus anciens et souvent meilleurs.

**Le temps des sessions** (≈ 550 h actives, sessions parallèles additionnées) : e2e, films et mesures 32 % ; réflexion du modèle 24 % ;
preuves 9 % ; tsc, Biome et shaders 4 % ; tests unitaires 4 % ; attente de la CI 3 % ; push 2,5 %. Les tests unitaires ne sont donc pas le
premier poste ; les A/B, les films et les longs vols en temps réel le sont.

**Les e2e** : 801 fichiers. Sur les 688 de plus de 14 jours, 211 ont été vus relancés après leurs trois premiers jours. Aucun e2e du jeu ne garde un push
ni une mise en ligne. Leur verdict n'est enregistré nulle part.

## 2. Pourquoi

1. **La vérification locale n'était pas celle de la CI.** Le hook laissait les tests à la CI, et un test lancé seul ne passe pas par
   `--parallel`. `main` était rouge le 28 déc. pour cela : un `await` au niveau d'un module, vert seul, rouge en parallèle.
2. **On ne voyait pas que `main` était rouge**, et une seule étape de la CI portait dix contrôles sous un seul nom.
3. **La machine de la CI n'est pas le Mac** : 3 à 7 fois plus lente, cœurs partagés, sans `ffmpeg`, réseau Linux. Les tests qui lisaient l'horloge murale ou
   tenaient de justesse dans leur délai y échouaient ; ils ont été corrigés un par un.
4. **Le fichier le plus long fixe la durée.** `orbiter-explore` (12 min) occupait seul la première des huit machines pendant 15 à 28 min.
5. **Les explorateurs rejouent tout.** Chaque transition reconstruit le monde et refait le chemin depuis le début.
6. **Des outils lents ou bloqués** : `check-wgsl` attendait le Chrome d'un e2e (28 refus de 4 min), `check-repo-size` lançait un git par
   fichier LFS (71 s), `Bun.$` se fige parfois à côté d'autres processus.

## 3. Fait le 28 décembre

**Lot 1 — avant le push**

| Changement | Avant | Après (M1 Max) |
|---|---|---|
| `scripts/push-tests.ts` : 20 gardes et les tests les plus proches du changement (120 s de CI au plus), dans le mode de la CI | rien | 12 à 18 s |
| `kernel-budget` : chaque noyau modélisé une fois, mêmes 299 tests, mêmes tailles | 93,5 s | 5,6 s |
| `check-repo-size` : un seul git pour les 2 892 pointeurs LFS | 71 s | 6,6 s |
| `check-wgsl` : des shaders identiques déjà compilés par ce Chrome | 8,4 s, plus l'attente du verrou | 1,0 s |
| `tsc` incrémental (`.tsbuildinfo`, hors dépôt ; la CI repart de zéro) | 29 à 33 s | 5 à 15 s |
| Le hook entier, à chaud | 79 s | 26 s, tests compris |

- La dernière ligne du hook nomme le contrôle fautif, et il dit si `main` est rouge et depuis quand.
- La CI a une étape par contrôle, les gardes d'abord.
- Une garde interdit l'`await` au niveau d'un module qu'un test importe.
- **Rejoué sur l'historique** : sur les 93 runs qui ont introduit un test rouge, 41 auraient été arrêtés avant le push (31 entièrement), plus les 18
  du format Biome. Les autres venaient des explorateurs, de tests longs ou de la machine de la CI.
- **La table des durées** (`test-times.json`) doit suivre les tests neufs : `shuttle-auto` (375 s en CI) n'y était pas, il a pesé 125 s dans un hook et
  déséquilibré les huit machines. Relue le 28 déc. (`bun scripts/test-parts.ts --learn <dossier>`) ; à automatiser avec le lot 4.
- **Un défaut du lot lui-même, corrigé** : lancés par un push depuis un worktree, les tests héritaient du `GIT_DIR` de git, et le `git init` d'un test a
  passé le vrai dépôt en `core.bare = true` pendant quelques minutes. Rétabli, rien de perdu ; `scripts/lib/git-env.ts` et son témoin l'empêchent.
- Témoins : le défaut du 28 déc. remis en place est refusé ; le bon commit passe.

**Lot 2 — les explorateurs remettent leur monde en place** (`tests/verify/snapshot.ts`, option `held` d'un explorateur)

Le monde est noté au bout de chaque chemin et remis avant chaque action, au lieu d'être refait. Un état gardé dans une variable de module
échappe à cette copie ; d'où trois garde-fous :

- un explorateur ne s'en sert que s'il le demande ;
- une transition sur 50 est aussi rejouée, et l'exploration échoue si l'état ou le verdict diffère ;
- `EXPLORE_TWIN=1` compare tout le graphe d'objets à chaque transition, `EXPLORE_REPLAY=1` refait tout à l'ancienne.

`orbiter-explore` est le seul activé : ses cinq espaces sont identiques champ par champ sur toutes les transitions de la profondeur 2. À sa profondeur réelle (3), les
106 400 transitions donnent la même empreinte que le rejeu intégral : mêmes états, mêmes chemins, mêmes verdicts.

| Espace (M1 Max, les cinq côte à côte) | Tout rejoué | Monde remis en place |
|---|---|---|
| Systèmes, en orbite | 574,3 s | 134,4 s |
| Systèmes, en rentrée | 176,3 s | 47,5 s |
| Viseurs d'étoiles et centrales | 62,0 s | 16,4 s |
| Panneaux, en rentrée | 50,6 s | 14,0 s |
| Panneaux, en orbite | 34,7 s | 12,3 s |

Une autre charge tournait pendant la fin du premier rejeu (574 s), qui en est un peu gonflé.

**Lot 3 — trois explorateurs de plus** (`vessel`, `launchpad`, `shuttle-arm`), chacun avec la même empreinte que le rejeu intégral. Sur `shuttle-arm`,
seul mesuré dans des conditions voisines : 221 s au lieu de 399 (M1 Max chargé, un ordre de grandeur). `fleet` et `shuttle-dock` ont été refusés :
le contrôle intégré a arrêté le premier ; pour le second, l'empreinte d'un de ses trois espaces diffère (62 états au lieu de 64), à cause d'un état de module
non nommé. **Le moteur du jeu lui-même n'a plus de réserve** : profilé, le vol simulé est plat, 8 % au plus à prendre dans les éphémérides, déjà mémorisées.

**Lot 6 — la mutation des lignes changées** (`bun scripts/mutate.ts --base origin/main`) : seuls les mutants posés sur les lignes du lot sont jugés, dans tous
les domaines ; code de sortie 1 si l'un survit, aucun score écrit. Témoins sur `soho/visit.ts` : une ligne à survivant connu sort en 1, une ligne
prouvée en 0, en une minute à elles deux. Un domaine aux preuves longues reste long : 6 min pour un seul mutant de `bailout`, dont 200 s à vérifier l'arbre intact.
La nuit juge toujours tout.

**Lot 8 — le journal des verdicts e2e** (`scripts/lib/e2e-journal.ts`, lu par `bun scripts/e2e-verdicts.ts`)

- Chaque lancement laisse une ligne par fichier, gardée pour de bon : commit, machine, durée, premier test en échec et sa raison. Le début est écrit
  par le test lui-même, le verdict par `bun run e2e`. Un lancement direct ou coupé reste donc visible, sans verdict. kerr-mini tient le sien (`--fetch`).
- `--triage` écrit la liste de tri : [tri-e2e.md](progress/verification/tri-e2e.md), 804 fichiers, dont 478 endormis (342 jamais vus au-delà de leurs trois
  premiers jours, 136 sans lancement retrouvé) et 34 dont le dernier verdict connu est rouge. **Rien n'est supprimé : Sam choisit.**
- Les 35 mesures et films qui ne disaient pas leur durée la disent ; une garde l'exige. Un e2e qui dépasse deux fois la durée écrite le signale.
- Trouvé en l'essayant : les e2e de `probes/` et de `scripts/media/` s'annonçaient tous « unknown » au moniteur et au bandeau. Corrigé.

**Lot 4 — les machines de la CI bien remplies** (`scripts/test-parts.ts`)

- La cause n'était pas la taille des fichiers : Bun les lance **par ordre alphabétique**. Les plus longs, `verify/shuttle-…`, partaient en dernier et
  finissaient seuls : 16 min sur une machine, 7 à 12 sur les sept autres.
- Chaque machine lance maintenant ses fichiers du plus long au plus court, quatre à la fois, chacun dans son processus ; les courts vont par lots.
- Treize fichiers longs sont coupés par test (`APART`), sans être réécrits : chaque test long part seul, et un dernier lancement prend tous ceux que les
  autres ne nomment pas. Un test ajouté ou renommé n'est donc jamais perdu. Un test que juge un autre reste avec lui (`TOGETHER` : la couverture de
  `drone-explore`, vue rouge au premier essai). Les 77 explorations ont les mêmes états et transitions que les fichiers entiers.
- Mesuré, tous les explorateurs retenus : 7 min 47 en moyenne par machine au lieu de 8 min 51 ; la plus lente ne gagnait rien (11 min 17, `drone-explore`
  entier). Coupé depuis, sur `main` (`eadcfca2d`) : le workflow « Proofs », tous les explorateurs, 8 min 12 au lieu de 10 min 51 ; le site en ligne
  8 min 58 après le push, 7 explorateurs retenus.
- `bun scripts/test-parts.ts --learn` relit les durées des derniers runs verts, seul ; le hook le demande quand la table a plus de dix jours.

**Encore refusés pour les instantanés, et pourquoi** : le vol, le combat et l'amarrage atteignent les mêmes états abstraits, mais leurs mondes diffèrent (systèmes de l'A320 dans un module,
hauteurs de la loi de vol, historique du trafic). Il faut d'abord nommer ces variables dans `held`, le mode jumeau à l'appui.

## 4. La suite, par gain attendu

| Lot | Contenu | Gain | Risque |
|---|---|---|---|
| 3, suite | **Instantanés pour le vol, l'amarrage, les ordres, le combat, la flotte** : nommer l'état de module, mode jumeau vert, puis activer | Prototype : ×2 à ×6 sur ces fichiers, mais inexact ; à remesurer | Un état oublié : le contrôle d'une transition sur 50 |

| 8, suite | **Le tri lui-même**, une fois la liste vue par Sam | Moins d'e2e à tenir | Trier n'est pas supprimer |

## 5. Décisions de Sam (28 décembre 2026)

- **D1 — oui : la mise en ligne attend les tests unitaires et les explorateurs touchés**, les autres sont prouvés à côté. Fait : le job « gate » de
  `pages.yml` (`scripts/gate.ts`) compare à la dernière version en ligne, pas au dernier push ; un explorateur est touché par ses vrais imports ou ses
  gardes, et un fichier qu'on ne sait pas suivre (un asset, un verrou) les touche tous. Rejoué sur les 60 dernières mises en ligne : 19 n'en auraient
  attendu aucun, et le temps de preuve retenu aurait été 3 341 s de CI en moyenne sur 6 800. Le workflow « Proofs » les passe tous sur `main`.
- **D2 — oui : un plancher par domaine de mutation.** Jamais sous son meilleur score ; 90 % reste le but. Fait : `floors-mutation.json`, relevé par
  `bun scripts/mutate.ts --fetch`, qui ramène aussi les scores de la nuit. Sept domaines partent sous le but : vessels 22,2 %, aar-law 36,6 %,
  combat 47,8 %, ascent 70,4 %, orbiter 83,7 %, craft-guards 86,7 %, rooms 87,2 %. Sur du code identique, les scores des nuits du 27 et du 28 sont
  les mêmes : aucune tolérance n'est nécessaire. Trouvé au passage : `orbiter` n'était plus jugé depuis l'ajout des viseurs d'étoiles (un seuil d'états
  écrit pour la profondeur 3, le banc allant à 2), et son ancien fichier passait pour le score de la nuit. Les deux sont corrigés.
- **D3 — non** : pas de fumée e2e sur kerr-mini après chaque push. Le lot 7 est retiré.
- **D4 — oui : la CI prouve, plus le Mac.** Le pre-push n'exige plus `check:impact` ; il dit quels explorateurs la mise en ligne attendra, et si le site,
  les preuves ou la mutation sont rouges sur `main`. `KERR_SKIP_PROOFS` n'existe plus.
- **D5 — non** : rien sur le serveur 1. Mesuré le 28 déc. : une machine de CI sur huit, 99 °C à 4 processus, aucun GPU.

## 6. Refaire les mesures

- Tests proches d'un changement : `bun run check:tests` (`--list` pour voir sans lancer). Gardes seules : `bun run check:guards`.
- Le hook, sans pousser : `bun run check:push`.
- Un explorateur candidat aux instantanés : `EXPLORE_TWIN=1 bun test tests/verify/<nom>.test.ts`, puis `EXPLORE_DIGEST=1` avec et sans
  `EXPLORE_REPLAY=1` : la même empreinte.
- La CI : `gh run list --workflow pages.yml --limit 1000 --json …`, puis les journaux des jobs rouges. Piège : `bun test` répète les échecs en fin de
  journal, sous le dernier fichier affiché ; ne lire les noms de fichiers qu'avant la ligne « N tests failed ».

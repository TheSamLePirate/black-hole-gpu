# Plan — des vérifications rapides, et une CI verte

**État (28 décembre 2026)** : ouvert à la demande de Sam (« ça prend beaucoup de temps, et assez souvent il y a des problèmes de CI »).
Lots 1 et 2 faits le même jour. Les lots 3 à 8 sont proposés ; ceux du §5 attendent une décision de Sam. Le code fait foi.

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

**Non activé, et pourquoi** : le vol, le combat et l'amarrage atteignent les mêmes états abstraits, mais leurs mondes diffèrent (systèmes de l'A320 dans un module,
hauteurs de la loi de vol, historique du trafic). Il faut d'abord nommer ces variables dans `held`, le mode jumeau à l'appui.

## 4. La suite, par gain attendu

| Lot | Contenu | Gain | Risque |
|---|---|---|---|
| 3 | **Instantanés pour le vol, l'amarrage, les ordres, le combat** : nommer l'état de module, mode jumeau vert, puis activer | Prototype : ×2 à ×6 sur ces fichiers, mais inexact ; à remesurer | Un état oublié : le contrôle d'une transition sur 50 |
| 4 | **Découper les fichiers de plus de 300 s** (`launchpad`, `aar-law` et sa grille de 42 vols, `a320-approach-join`) | Borne de la CI ; estimé vers 8 à 10 min | Faible |
| 5 | **Preuves gardées par empreinte dans la CI** : un explorateur dont les entrées réelles n'ont pas changé n'est pas rejoué ; tout, chaque nuit | Calculé : 27 % de la suite rejouée en moyenne par commit | Les gardes déclarées sont fausses dans les deux sens (`orbiter-explore` : 9 fichiers gardés, 579 chargés) : partir des imports réels d'abord |
| 6 | **Mutation par changement** : les mutants des lignes changées, verdicts gardés, le reste par semaine ; scores de la nuit rapportés | D'heures à minutes (estimé) | Valider le mode `covered` domaine par domaine |
| 7 | **Une fumée e2e sur kerr-mini après chaque push** : `smoke`, `landing`, `saves`, `gpu-recovery`, `pwa`, `a11y`, `bh-api`, `settings-parity`, `ui-graph-census` | Estimé 3 min ; première garde du jeu affiché | Cinq de ces tests n'ont pas tourné depuis le 16 nov. : les remettre au vert d'abord |
| 8 | **Un journal des verdicts e2e** (fichier, commit, machine, durée, cause), puis le tri des 477 fichiers jamais vus relancés ; un budget de minutes écrit pour chaque A/B et chaque film | Le premier poste de temps (32 %) devient pilotable | Trier n'est pas supprimer : Sam voit la liste |

## 5. Décisions à prendre (Sam)

- **D1 — Qu'est-ce qui bloque la mise en ligne ?** Aujourd'hui : tout. Proposé : les contrôles rapides, les gardes, les tests unitaires et les
  explorateurs touchés ; les autres explorateurs tournent à côté, et un rouge là ouvre une alerte au lieu de retenir le site.
- **D2 — Le seuil de mutation** (décision D3 du 8 déc. : 90 %). Proposé : un cliquet par domaine, jamais sous son dernier score, 90 % restant la
  cible. Une nuit rouge redevient alors une information.
- **D3 — La fumée e2e sur kerr-mini** après chaque push (lot 7).
- **D4 — Prouver sur GitHub plutôt que sur le Mac.** Le pre-push exige que les explorateurs touchés aient été passés en local (jusqu'à 11 min sur 8 cœurs),
  et la CI les repasse tous ensuite, avant de publier. Proposé : ne plus les exiger au push ; la CI fait foi. Le Mac est soulagé d'autant ; en échange, un
  défaut vu seulement par un explorateur se lit en ligne au bout de 10 à 20 min.
- **D5 — Le serveur 1** (question de Sam, 28 déc.), mesuré le jour même dans son conteneur de dev : 4 cœurs de 2012, tests ≈ 15 % plus lents
  qu'une des huit machines de GitHub, **99 °C à 4 processus**, aucun GPU. Il n'accélérerait donc pas la mise en ligne et ne peut pas faire d'e2e. Il convient à ce qui est
  long et sans urgence : le banc de mutation en continu (sans la coupure à 350 min, verdicts gardés d'une nuit à l'autre), les explorateurs à une
  profondeur de plus, le rejeu intégral de référence. Conditions : refroidissement vérifié avec OVH, 2 processus au plus d'ici là ; **jamais un runner
  GitHub** (le dépôt est public : une pull request y exécuterait son code), mais une tâche qui va chercher `main` toute seule.

## 6. Refaire les mesures

- Tests proches d'un changement : `bun run check:tests` (`--list` pour voir sans lancer). Gardes seules : `bun run check:guards`.
- Le hook, sans pousser : `bun run check:push`.
- Un explorateur candidat aux instantanés : `EXPLORE_TWIN=1 bun test tests/verify/<nom>.test.ts`, puis `EXPLORE_DIGEST=1` avec et sans
  `EXPLORE_REPLAY=1` : la même empreinte.
- La CI : `gh run list --workflow pages.yml --limit 1000 --json …`, puis les journaux des jobs rouges. Piège : `bun test` répète les échecs en fin de
  journal, sous le dernier fichier affiché ; ne lire les noms de fichiers qu'avant la ligne « N tests failed ».

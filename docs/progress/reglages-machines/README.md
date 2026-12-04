# Carnet de PLAN-REGLAGES-MACHINES

Ouvert le 4 décembre 2026 (décision de Sam). Le plan [PLAN-REGLAGES-MACHINES](../../PLAN-REGLAGES-MACHINES.md) n'est pas encore
mis en œuvre. Ce carnet rassemble, d'ici là et pendant le plan, **ce que les sessions et les agents voient au passage** : de
quoi commencer les investigations et les optimisations sur des données, pas sur des souvenirs.

## Qui écrit, quand

Toute session ou tout agent qui recueille une information utile au plan, même hors de son sujet (CLAUDE.md et AGENTS.md,
section « Carnet du plan des réglages par machine »). On note ce qu'on a déjà mesuré ou vu dans son travail ; on ne lance pas
de mesure pour remplir le carnet.

## Les fichiers

| Fichier | Ce qu'on y note | Lots du plan qui s'en serviront |
|---|---|---|
| [couts-reglages.md](couts-reglages.md) | le coût d'un réglage, d'une passe ou d'un profil | RM2, RM5 |
| [temps-image.md](temps-image.md) | un temps d'image ou une cadence sur une scène, avec la machine et son état thermique | RM2, RM6 |
| [compilations.md](compilations.md) | un noyau ou un pipeline compilé : clé, sorte, durée, à froid ou à chaud, déclencheur, bloquant ou non | RM8, RM9, RM10 |
| [attentes-parcours.md](attentes-parcours.md) | une attente de tuiles, de décor ou de noyau, ou un à-coup, dans un parcours | RM8, RM11 (décision D4) |
| [qualite-image.md](qualite-image.md) | un défaut ou une beauté d'image liés à un réglage ; un chiffre de sonde de qualité | RM3, RM4, RM5 |
| [films-rendus.md](films-rendus.md) | les chiffres d'un film promo ou d'un rendu (`cuts.json`, `film.json`) | RM12 |
| [machines.md](machines.md) | un comportement propre à une machine (limites, chaleur, cache, écran, pilote) | RM7, RM13 |

En cas de doute, choisir le fichier le plus proche ; une même observation peut renvoyer à une autre par un lien.

## Le format d'une ligne

Une ligne par observation, ajoutée en bas du tableau du fichier ; on n'efface ni ne réécrit celles des autres (une correction
s'ajoute en nouvelle ligne).

| Colonne | Contenu |
|---|---|
| Date (UTC) | `AAAA-MM-JJ HH:MM` |
| Machine | `M1 Max` (ce Mac), `kerr-mini`, `kerr-pc`, `iPad`… ; navigateur si ce n'est pas Chrome |
| Commit | le commit mesuré (court) |
| Source | le test, la commande ou le run (`tests/e2e/…`, `scripts/…`, `remote-results/…`), sinon « lecture du code » |
| État | **mesuré** (un chiffre d'un outil), **observé** (vu à l'écran ou en capture), **estimé** (déduit, non mesuré) |
| Ce qui a été vu | le fait, ses réglages et sa vue (lieu, heure, météo, vue cockpit ou extérieure), le chiffre avec son unité, une capture ou un lien |

Les règles du projet valent ici : une mesure porte sa machine, sa date et son commit ; rien d'estimé n'est présenté comme
mesuré ; un chiffre « frais » sur une machine chaude ou à cadence libre le dit (paliers bornés et soutenus, décision du 13 nov.).

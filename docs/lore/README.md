# KERR — Dossier Lore & UX des Limites Physiques

*Créé le 14 décembre 2026 — Session d'analyse et de conception (aucune modification de code).*

Ce dossier rassemble la **bible narrative**, l'**analyse technique des chargements, compilations et cohérences** du dépôt réel, et le **méta-plan** pour atteindre la destination **« Lore parfait »** :

1. **Minimiser** les moments où le jeu charge ou compile sans que le joueur puisse jouer.
2. **Intégrer** les chargements et limites WebGPU inévitables dans l'ADN du jeu, en transformant chaque contrainte technique en mécanique physique, philosophique et humoristique portée par **l'Univers** (le moteur du jeu, administrateur système blasé sous pression), **TARS** (espion en `read-only` sur ses logs) et l'**ordinateur de bord Linux embarqué (`src/obc/`)**.

---

## Contenu du dossier

| Document | Rôle |
|---|---|
| [BIBLE-NARRATIVE-LORE.md](BIBLE-NARRATIVE-LORE.md) | **Bible narrative & UX complète** : le concept fondateur (« L'Univers est un observateur paresseux / administrateur système sous pression »), le corpus scientifique et philosophique complet, l'arc narratif du joueur, le rôle de TARS, les « triches » par véhicule, la banque de répliques & logs Linux, et les mécaniques UX (Jauge de Cohérence, SAS Linux, Caméra Scientifique). |
| [ANALYSE-CHARGEMENTS-COHERENCE.md](ANALYSE-CHARGEMENTS-COHERENCE.md) | **Analyse technique et UX du jeu réel** : inventaire factuel des chargements, compilations, ordres d'exécution, caches et durées mesurées (M1 Max, `kerr-mini`, `kerr-pc`, iPad Pro M1), défauts de cohérence constatés, cartographie des surfaces narratives déjà implémentées dans `src/`, et tri entre attentes éliminables et attentes inévitables. |
| [META-PLAN-LORE-PARFAIT.md](META-PLAN-LORE-PARFAIT.md) | **Méta-plan vers la destination « Lore parfait »** : architecture cible (`UniverseTelemetry` → TARS, OBC Linux, HUD, Optique), lots ordonnés **L0 à L8**, articulation avec les plans existants (`PLAN-REGLAGES-MACHINES`, `PLAN-CHARGEMENT-MONDE`, `PLAN-LINUX-OBC`, `PLAN-TARS-AGENT`, `VERIFICATION-FORMELLE`), critères d'acceptation et décisions ouvertes pour Sam. |
| [CARTE-CHARGEMENTS.md](CARTE-CHARGEMENTS.md) | **Carte des chargements, compilations et changements de shader** (15 déc. 2026, premier jet, lecture statique) : chaque déclencheur classé invisible, visible mais jouable, à l'aveugle ou injouable, à froid et à chaud ; ce qui reste à lire est dit. |
| [PLAN-VERIFICATION-CHARGEMENTS.md](PLAN-VERIFICATION-CHARGEMENTS.md) | **Plan de vérification formelle des chargements** (15 déc. 2026, proposé) : décisions de Sam, invariants LOAD-1…7, graphe, ancrage par AST, registre à l'exécution, parcours e2e ; lots VC0–VC8. Remplace la phase A et `UniverseTelemetry` du méta-plan. |

**Contre-analyse du 15 décembre 2026.** Le méta-plan L0–L8 et l'analyse du 14 décembre ont été relus contre le code. Trois
affirmations de l'analyse sont fausses ou non établies : le voile d'entrée n'est pas muet (titre, étape et durée, message
« première fois » après 12 s, astuce — `src/ui/entry.ts`) ; TARS a déjà ses remarques spontanées et leur cadence
(`src/game/tars.ts` `remark`) ; « terminal fluide grâce au Worker » n'est pas prouvé (la VM est en worker, le dessin non
vérifié). Plusieurs répliques de la bible n'ont aucun signal réel derrière elles (`cache_hit`, `prediction_miss`, durées
annoncées). Sam a choisi de cartographier et prouver les chargements d'abord.

---

## Liens avec les références du projet

- Pipeline graphique, compilations et parcours joueur mesurés : [GRAPHICS-PIPELINE.md](../GRAPHICS-PIPELINE.md) §5, §7, §9
- Carnet des attentes et compilations récentes : [progress/reglages-machines/attentes-parcours.md](../progress/reglages-machines/attentes-parcours.md), [compilations.md](../progress/reglages-machines/compilations.md)
- Ordinateur de bord Linux embarqué (déjà implémenté) : [PLAN-LINUX-OBC.md](../PLAN-LINUX-OBC.md)
- TARS (voix, personnalité `honesty`/`humour`, outils) : [TARS.md](../TARS.md)
- Stratégie WebGPU AAA (§19 expérience complète) : [ANALYSE-STRATEGIE-RENDU-2026-11-03.md](../ANALYSE-STRATEGIE-RENDU-2026-11-03.md)
- Vérification formelle (réglages, graphes, parité `__bh`/TARS) : [VERIFICATION-FORMELLE.md](../VERIFICATION-FORMELLE.md)

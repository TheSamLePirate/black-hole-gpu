# Méta-Plan : Vers la destination « Lore Parfait »

*Plan proposé le 14 décembre 2026 — Aucun code implémenté. Mode de travail à valider par Sam (normal par défaut).*

**État au 15 décembre 2026 : contesté, en attente.** Sam a choisi de cartographier et de prouver les chargements avant toute
couche narrative : [CARTE-CHARGEMENTS](CARTE-CHARGEMENTS.md) et [PLAN-VERIFICATION-CHARGEMENTS](PLAN-VERIFICATION-CHARGEMENTS.md)
remplacent la phase A (L0) et l'architecture `UniverseTelemetry` (§2). Les lots L1–L8 restent des idées, à reprendre sur la carte
prouvée ; la contre-analyse est résumée dans le [README](README.md).

---

## 1. Objectif et principes non négociables

Atteindre une expérience où **aucun chargement ne ressemble plus à un bug ni à une attente morte** :
1. **D'abord réduire techniquement les temps morts** (ne pas utiliser le Lore comme cache-misère sur un bug évitable).
2. **Ensuite transformer 100 % des attentes WebGPU/streaming inévitables** en une couche narrative, scientifique et UX cohérente.

### Contraintes projet à respecter (CLAUDE.md)
* **Zéro régression de cadence :** la couche Lore ne doit coûter **< 0,1 ms CPU/frame** (mise à jour événementielle / 2–4 Hz, jamais de DOM ou de regex par frame).
* **Réglage explicite et réversible :** un réglage `loreMode` (ex. `full` / `minimal` / `off` — mode « Simulation pure ») dans `src/settings.ts`, exposé dans **Paramètres**, `__bh` et **TARS**, et enregistré dans les graphes de vérification formelle (`src/ui/graph/`, `src/sim/graph/`).
* **Priorité absolue à la sécurité de vol :** une réplique Lore de TARS est toujours en **priorité 3** (`src/audio/voice.ts`), jamais prioritaire sur une alarme (0), un callout (1) ou une réponse directe (2), et avec un **cooldown anti-spam** strict (ex. ≥ 45 s entre deux remarques spontanées, jamais la même deux fois dans la session).
* **Parité FR/EN** via `src/i18n.ts`.

---

## 2. Architecture cible : `UniverseTelemetry`

Un seul module pur, sans DOM (`src/lore/universe-telemetry.ts`), agrège les états déjà calculés par le moteur et émet des **événements typés** (jamais de parsing de texte) :

```mermaid
flowchart LR
    L["LoadTracker (src/loading.ts)"] --> UT["UniverseTelemetry (pur, 2-4 Hz)"]
    R["Renderer (compiles, tiles, scenery)"] --> UT
    Q["Tier & QualityPolicy (render scale)"] --> UT
    S["Simulation (mode, warp, wormhole, flightPlan)"] --> UT

    UT --> TARS["TARS (src/game/tars.ts · prio 3 · honesty/humour)"]
    UT --> OBC["OBC Linux (/obc/universe/excuses.log & state.json)"]
    UT --> HUD["Jauge Cohérence du Réel + Voile d'entrée diégétique"]
    UT --> OPT["Caméra Scientifique (SENSOR GAIN + grain léger)"]
```

Événements typés émis :
`compile_start`, `compile_done`, `tile_streaming`, `cache_hit`, `prediction_miss`, `flightplan_followed`, `render_scale_drop`, `wormhole_transit`, `teleport_fake_god`, `warp_overload`, `tier_detected`, `mode_awakening` (passage À pied → Vol/Caméra libre).

---

## 3. Lots d'exécution ordonnés (L0 à L8)

### Phase A — Réduire les temps morts évitables (prérequis techniques)

| Lot | Titre | Contenu | Articulation plans existants |
|---|---|---|---|
| **L0** | **Suppression des attentes inutiles** | (1) Bloquer la reconstruction complète du décor sur simple rotation caméra en pause (`drone-model` 10/12). (2) Auditer et convertir les délais `performance.now()` restants sur l'horloge simulée. (3) Geler `sim.step` pendant `recoverGpu` en solo. (4) Pré-compiler les variantes météo avant leur arrivée (J7). | [PLAN-J7-FLUIDITE](../PLAN-J7-FLUIDITE.md), [PLAN-CHARGEMENT-MONDE](../PLAN-CHARGEMENT-MONDE.md), [PLAN-REGLAGES-MACHINES](../PLAN-REGLAGES-MACHINES.md) |

### Phase B — Socle Lore & Télémétrie unifiée

| Lot | Titre | Contenu | Preuves attendues |
|---|---|---|---|
| **L1** | **Contrat `UniverseTelemetry` + Réglages** | Créer `src/lore/universe-telemetry.ts` (calcul du score `coherencePct` 0–100 %, détection `cache_hit` / `prediction_miss` / `render_scale_drop` / `teleport_fake_god`, tampon circulaire d'excuses). Ajouter `loreMode` dans `src/settings.ts` + Paramètres + `__bh` + TARS + graphes formels. | Tests unitaires purs + `bun run check:proofs` (0 violation) + `proof-map.ts`. |
| **L2** | **TARS espion `read-only` + Banque FR/EN** | Brancher `UniverseTelemetry` sur `src/game/tars.ts`. Intégrer la banque de répliques (corpus scientifique, philosophique, Multivers matériel, plan de vol, Gargantua) modulée par `honesty`/`humour`, avec cooldown anti-spam et déduplication. | Tests unitaires déterministes (seeded) + vérification priorité voix 3 (`voice.ts`). |
| **L3** | **OBC Linux : `/obc/universe/` & SAS de décompression** | Exposer `/obc/universe/excuses.log` (et symlink `/var/log/universe/excuses.log`) + `/obc/universe/state.json` dans `src/obc/bridge.ts` via `atomicWrite`. Enrichir le voile d'entrée (`src/ui/entry.ts`) pour afficher en direct le flux de logs diégétiques (calibrage optique, décohérence, montage IGN) au lieu d'une carte statique. | Test unitaire `bridge.ts` + E2E OBC existant. |

### Phase C — UX des Limites Physiques & Immersion

| Lot | Titre | Contenu | Preuves attendues |
|---|---|---|---|
| **L4** | **Jauge de Cohérence du Réel (HUD / SIG / Caméra Libre)** | Widget HUD discret (`Échelle : Orbitale / Régionale / Terrestre — Cohérence XX %`, ou libellé `Dignité de l'Univers` en mode `loreMode = "full"`), géré proprement dans le graphe UI, masquable et non intrusif en vol. | `ui-graph --check` + E2E `ui-walk` / `settings-parity`. |
| **L5** | **Effet « Caméra Scientifique » (Masquage du downgrade)** | Quand `dynamicResolutionOn` abaisse le render scale sous 0,85 (orage, Gargantua, petit tier), activer un léger grain capteur optionnel (passe post existante, coût quasi nul) + mention HUD `SENSOR GAIN: +XdB [AUTO-DENOISE]`. | Vérification `check-wgsl` + `pipeline-inventory --check` + mesure coût GPU. |
| **L6** | **Arc Narratif de l'Observateur (Phase 1 → 2 → 3)** | Détecter la première transition À pied → Cockpit/Vol/Caméra libre (persistée en `localStorage`, réinitialisable) pour jouer la réplique d'éveil de TARS. Ajouter la gestion diégétique du `KERNEL PANIC` sur Time Warp extrême. | Test unitaire machine à états + explorateur (`tests/verify/`). |
| **L7** | **« Triches » de l'Univers par véhicule (optionnelles & interruptibles)** | (1) **Trou de ver / Vaisseaux** : volets optiques blindés pendant la purge Sol ↔ Gargantua, cockpit & terminal Linux 100 % actifs. (2) **A320** : suggestion diégétique MCDU/ECAM lors d'un chargement d'aéroport dense. (3) **F-35B** : incrustation micro-replay `FlightTape` en cas de décrochage LiDAR extrême. | Tests de réversibilité (`Escape` / `Backspace` coupe tout immédiatement). |

### Phase D — Validation Finale

| Lot | Titre | Contenu | Preuves attendues |
|---|---|---|---|
| **L8** | **Validation « Lore Parfait » (E2E + Vérification formelle)** | E2E dédié `lore-journey` couvrant : boot froid → éveil → téléportation `FAKE-GOD` → lecture `/var/log/universe/excuses.log` dans l'OBC → `loreMode = "off"` (silence total). Passage complet `bun run check && bun test && bun run check:impact`. | 0 régression FPS, 0 violation graphe, parité FR/EN. |

---

## 4. Décisions ouvertes pour Sam avant L1

1. **Réglage par défaut (`loreMode`) :** doit-il être actif par défaut (`full`), discret par défaut (`minimal` : logs techniques + jauge sans blagues), ou opt-in ?
2. **Libellé de la jauge :** préfères-tu *« Cohérence du Réel »* (ton scientifique, cohérent avec `minimal`) ou *« Dignité de l'Univers »* (ton méta/humour en `full`) — ou un basculement automatique selon `tars.humour` ?
3. **Intrusivité des « triches » (L7) :** OK pour la règle stricte « aucune prise de contrôle forcée en vol, uniquement des suggestions / volets optiques en transit trou de ver, toujours interruptibles par `Escape`/`Backspace` » ?
4. **Voix de TARS :** les répliques Lore passent-elles par la synthèse vocale locale (`formant.ts` / Web Speech) + sous-titres dès L2, ou sous-titres + terminal d'abord ?

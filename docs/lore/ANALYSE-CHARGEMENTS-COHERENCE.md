# Analyse technique : Chargements, Compilations, Ordre & Cohérence

*Constats établis le 14 décembre 2026 à partir du code source (`src/`), de [GRAPHICS-PIPELINE.md](../GRAPHICS-PIPELINE.md) et des carnets [progress/reglages-machines/](../progress/reglages-machines/README.md). Aucun code modifié, aucune nouvelle mesure lancée.*

---

## 1. Chronologie réelle du démarrage et des chargements

Le parcours complet est documenté dans [GRAPHICS-PIPELINE.md §7](../GRAPHICS-PIPELINE.md#7-le-parcours-joueur--chargements-compilations-ce-quon-voit) et instrumenté par [src/boot-timeline.ts](../../src/boot-timeline.ts), [src/loading.ts](../../src/loading.ts) et [src/gpu-diagnostics.ts](../../src/gpu-diagnostics.ts).

| Phase | Étape | Ce qui se passe | Bloquant ? | Durées mesurées (source) |
|---|---|---|---|---|
| **Boot** | 0–2. Bundle, JS, DOM Titre | Téléchargement bundle (~2,1 Mo dont ~270 ko WGSL), worker d'intro (`intro-worker.js`), construction du DOM du titre avant le GPU. | Oui (bundle) puis Non | `main` 175 ms froid / 60 ms chaud (M1 Max, 18/10) ; `title` 170–180 ms froid / 40 ms chaud (`kerr-mini`). |
| **Boot GPU** | 3. `Renderer.create` | Adaptateur, device, **≈ 55 pipelines synchrones**, post (×18) + display (×2) async attendus, validation de 9 modules, `bakeNoise3d` + colonnes nuageuses (13/12). | **Oui** (1re image + tâches 200–380 ms sur le fil principal) | `renderer` 677 ms froid (M1 Max, E0). Pipelines hors traceur : **jamais mesurés individuellement**. |
| **Boot Données** | 4. Éphémérides & Ciel | DE440 d'abord, puis ciel Gaia (3,5 Mo), étoiles (3,4 Mo), JUP365 (7,5 Mo). | Scène attend DE440 | Titre 1,7 s à 20 Mbit/s (E0b). |
| **1re Image** | 5–6. Scène Titre (clé 736) | Cascade `main` → `env` du titre, puis `lut`/`aerial`. Intro levée après 1,5–6,5 s (plafond 12 s). | **Oui** jusqu'à 1re image | `first-image` 1,06 s froid / 0,39 s chaud (`kerr-mini`, E11) ; **23,5 s à froid sur iPad Pro M1** (09/12, `compilations.md`) ; **20,4 s `main` + 11,4 s `env` à froid** cache Metal vidé sur `kerr-mini` (12/11, `kernel-compile`). |
| **Attente Titre** | 7. Titre ouvert ≥ 8 s | `prewarmEarthFlight` (`main.ts`) lance la pré-compilation du vol terrestre (non urgente) + CM3 (`renderer.departure`) précharge les cartes globales `high` et tuiles du lieu choisi. | Non | Non mesuré séparément. |
| **Entrée Mode** | 8. Voile d'entrée (`src/ui/entry.ts`) | Attend le noyau de la scène (`scene-tracer`, plafond **90 s**) + CM3 attend le sol du départ (niveaux `z ≤ 10`, plafond **15 s**). | **Oui** (voile plein écran, joueur inactif) | Entrée orbite 2,1 s ; vol libre Edwards/Le Bourget 3,3–3,7 s avec CM3 (M1 Max, 12/11). |
| **Arrivée Terre** | 9. Tuiles (relief + ortho) | Cartes globales med/high, tuiles relief `z6–17`, IGN (WMS-R 25/s, 10 en vol ; WMTS 16 en vol), ortho. Ciel d'attente si `main` non compilé. | Non (mais sol grossier / flou) | Paris 900 m froid : 90 % en 4,9–6,1 s (relief IGN 22–23 s avec SW, 7–8 s sans ; 20 Mbit/s : > 60 s). Luxembourg z 14 affinage national : 22–27 s (04/12). |
| **Décor proche** | 10–10b. Bâtiments, forêts, rues | Worker décor (`scenery-worker.ts`) : scène rapide (35 %) puis complète ; cellules J8 (`kerr-cells-v1`, `kerr-street-v6`, `kerr-forest-v1`, `kerr-mesh-v1`). | Non (pop-in / fondu 600 ms) | Scène complète **17–40 s** (Paris 31,6 s, Luxembourg 17–21 s, 04–14/12) ; révision rues +30 s ; Paris haute densité : 42–81 s jusqu'à stabilisation (14/12, `ville-charge`). |
| **Météo / Orage** | 11. Shaders météo | Compilation des variantes météo (`clouds`, `shadeWater*`, `wxShape`) au changement de météo ou d'état d'orage. | Non (mais attente visuelle) | **41–81 s** sur M1 Max / `kerr-mini` après modif shader (13/12, `attentes-parcours.md`). |
| **Voyage Corps** | 12. Autre planète / Trou de ver | `NEAR_KIND` change → nouvelle clé (`prewarmNear` lancé dès le départ du voyage depuis 13/11). | Parfois (ancienne clé couvre si possible) | Lune 7,9 s, Trou de ver 8,6 s (`kerr-mini`, 27/10) ; **Jupiter proche à froid : 203–219 s (M1 Max, 6/11), 60 s (`kerr-mini`, 13/11), 47 s avec `prewarmNear`**. |
| **Windows (Dawn)** | Tous gros noyaux | Cache Dawn ≈ 10 Mo : **aucun gain à la relance** sur les gros noyaux (`main` 80 → 79 s sur `kerr-pc`, 28/10). | Oui au 1er rendu | Tout prêt 208–220 s sur `kerr-pc` (28/10, périmé mais structurel). |

---

## 2. Défauts de cohérence et « temps morts » évitables constatés

L'analyse des carnets récents (décembre 2026) et du code fait ressortir **6 problèmes de cohérence majeurs** qui créent des attentes inutiles avant même de parler de Lore :

1. **Reconstructions redondantes du décor proche (y compris en pause !)**
   * *Constat mesuré (10/12, `drone-model` & `drone-photos`)* : en pause à 8,7 m au Bourget, tourner la caméra vers l'arrière déclenche un réassemblage complet du décor (`Scenery · assembling`, chute à 8 FPS / 129 ms). Sur Paris, le décor est refait 1 à 2 fois en entier par vue (attente totale 62–126 s) à cause des clés de scène (`sr` rues, `lv` niveaux relief).
   * *Action technique prioritaire* : ne pas reconstruire tout le décor sur une simple rotation caméra en pause ; privilégier l'assemblage incrémental par cellules (J8-8 / J8-8b).
2. **Temps réel (`performance.now()`) vs Temps simulé dans les modules de données**
   * *Constat mesuré (04/12, `studio-rv8`)* : `STREET_REBUILD_MS` (20 s) mesuré en temps mur se déréglait sur machine lente ou en film. D'autres délais en `performance.now()` restent à auditer.
3. **Voile d'entrée (`src/ui/entry.ts`) passif et muet jusqu'à 90 s**
   * Pendant les 3 à 90 s d'attente (`scene-tracer` + CM3 `EARTH_WAIT_MS = 15_000`), le joueur voit une carte statique (`en-card`) sans interactivité ni explication narrative, alors que le cockpit/terminal ou un SAS diégétique pourrait déjà être vivant.
4. **Hétérogénéité des retours de chargement**
   * Le jeu a **quatre systèmes de feedback séparés** qui ne se parlent pas :
     * `src/loading.ts` (`LoadTracker` : barre d'intro puis petite pastille)
     * `src/ui/entry.ts` (voile d'entrée de mode)
     * `src/renderer.ts` (`compileReport()`, `earthTiles.pending`, `earthScenery.stats()`, `compilesPending`)
     * `src/ui/gpu-tip.ts` & pastille santé (F1 / Labo)
   * Résultat : le joueur voit parfois une pastille, parfois un voile, parfois rien du tout pendant que le sol est flou ou que les nuages compilent 50 secondes.
5. **Reprise après perte GPU (`recoverGpu`) non couplée à `sim.step`**
   * Relevé dans [ANALYSE-STRATEGIE-RENDU §19.8](../ANALYSE-STRATEGIE-RENDU-2026-11-03.md) : en solo, la simulation peut continuer d'avancer pendant la reconstruction GPU sans image utile.
6. **Déconnexion totale entre le pipeline de chargement, TARS et l'OBC Linux**
   * `src/game/tars.ts` (`TarsState`) connaît l'altitude, le carburant, le mode (`ship`, `foot`, `free`, `photo`), `dtau`, mais **ne reçoit aucune donnée de chargement, de compilation, de cache hit, de `tier` matériel ou de `dynamicResolution`**.
   * `src/obc/bridge.ts` expose `/obc/telemetry.json`, `/obc/tau`, `/obc/status.json` au vrai Linux embarqué, mais **n'expose aucun flux système de l'Univers** (`/obc/universe/excuses.log`, état des tuiles/shaders).

---

## 3. Classement des pires attentes (Fréquence × Durée × Frustration)

| Rang | Situation | Durée typique | Fréquence | Peut-on l'éliminer ? | Rôle du Lore |
|---|---|---|---|---|---|
| **1** | **Premier lancement à froid** (compilation `main`/`env` titre + Terre) | 20–90 s (mini/iPad/PC) | 1× par machine ou par MAJ shader | Partiellement (pré-compilation async, caches) — **inévitable à froid en WebGPU** | **Critique** : Intro / Calibration optique + TARS + logs boot de l'Univers. |
| **2** | **Téléportation / Changement d'aéroport / Caméra Libre & SIG** | 5–60 s (tuiles IGN + décor proche) | Très haute | Partiellement (CM3, `arrival-prefetch`, cache SW 10 Go) — **inévitable sur zone froide** | **Critique** : Mode `FAKE-GOD`, Jauge de Cohérence du Réel (12 % → 100 %), répliques TARS. |
| **3** | **Vol rapide basse altitude (F-35 / Drone) hors couloir** | Pop-in / décor en retard (10–40 s) | Haute | Partiellement (cellules J8, couloir prédictif) — **inévitable sur virage brutal** | **Fort** : `[PREDICTION_MISS]`, Heisenberg, Flashback/Replay tactique. |
| **4** | **Changement de météo / Orage dense / Gargantua** | 40–80 s compile météo + baisse render scale | Moyenne | Partiellement (pré-compile météo J7) — **baisse render scale inévitable sur petits GPUs** | **Fort** : Diffusion de Mie, *Caméra Scientifique* (`SENSOR GAIN`), Multivers matériel. |
| **5** | **Voyage interplanétaire (Jupiter) / Trou de Ver** | 8–60 s (jusqu'à 203 s Jupiter froid) | Moyenne | Partiellement (`prewarmNear` réduit déjà de 74 → 47 s) — **inévitable à froid** | **Fort** : Volets blindés, purge buffer Sol, Terminal Linux SAS actif à 60 FPS. |
| **6** | **Time Warp extrême / Reprise GPU** | Instantané / 0,4–2 s | Basse | Oui (bornage propre, pause session) | **Bonus savoureux** : `KERNEL PANIC: Spacetime refresh rate exceeded`. |

---

## 4. Cartographie des surfaces narratives déjà prêtes dans le code

Bonne nouvelle : **l'infrastructure nécessaire au Lore existe déjà à ~80 % dans `src/`**.

| Surface | Fichiers existants | Ce qui existe déjà | Point d'accroche Lore |
|---|---|---|---|
| **TARS hors ligne & voix** | [src/game/tars.ts](../../src/game/tars.ts), [src/audio/voice.ts](../../src/audio/voice.ts), [src/audio/g2p.ts](../../src/audio/g2p.ts), [src/ui/subtitles.ts](../../src/ui/subtitles.ts) | Personnalité `honesty` / `humour` (0–100 %), file de voix à 4 priorités (0 alarme → 3 remarque), synthèse vocale robot TARS, sous-titres. | Étendre `TarsState` avec un bloc `universe?: UniverseTelemetry` ; déclencher des remarques priorité 3 (jamais prioritaires sur une alarme vol) avec cooldown strict. |
| **Ordinateur de bord Linux (OBC)** | [src/obc/bridge.ts](../../src/obc/bridge.ts), [src/obc/runtime.ts](../../src/obc/runtime.ts) | Vrai Linux 7.x `aarch64` Alpine 3.24 en Web Worker, montage 9p `/obc`, multi-écran (Ranger, F-35 PCD, A320 MCDU/LECAM, HUD `xterm.js`, Crew). | Ajouter dans `bridge.ts` un fichier virtuel `/obc/universe/excuses.log` (et lien `/var/log/universe/excuses.log`) + `/obc/universe/state.json` mis à jour par `atomicWrite`. Coût CPU quasi nul. |
| **Multivers matériel & Qualité dynamique** | [src/tier.ts](../../src/tier.ts), [src/quality-policy.ts](../../src/quality-policy.ts) | Niveaux `0..4`, `capMpx`, `dynamicResolutionOn`, `effectiveQuality`, `earthMapQuality`. | Lire `tier.level` et le ratio de render scale courant pour les répliques Multivers Matériel et le badge `SENSOR GAIN`. |
| **Suivi des chargements** | [src/loading.ts](../../src/loading.ts), [src/ui/entry.ts](../../src/ui/entry.ts), [src/boot-timeline.ts](../../src/boot-timeline.ts) | `LoadTracker` sans DOM (pattern pub/sub), `entry.ts` avec phase `in`/`out`, `EARTH_WAIT_MS`. | Connecter un agrégateur `UniverseTelemetry` sur `LoadTracker` + `renderer` (`compilesPending`, `earthTiles`, `earthScenery`). |
| **Temps & Trou de ver** | [src/clock.ts](../../src/clock.ts), [src/wormhole.ts](../../src/wormhole.ts) | `warpFactor`, `stepWarp`, `tunnelState` (`dneg`). | Détecter `warpFactor` extrême (Kernel Panic) et l'entrée dans le tunnel (`WORMHOLE_TRANSIT`). |
| **i18n** | [src/i18n.ts](../../src/i18n.ts) | Traductions FR/EN structurées (`t`, `tf`). | Toutes les chaînes Lore (logs, TARS, jauge) passent par `i18n` FR + EN. |
| **Vérification formelle** | `src/ui/graph/`, `src/sim/graph/`, `src/settings.ts` | Règle permanente : tout réglage dans `src/settings.ts` doit être dans l'UI (Paramètres ou Labo), accessible à `__bh` et TARS, fenêtres gérées par `WindowManager` et pile `Escape`. | Tout réglage Lore (`loreMode`, `sensorGrain`, `coherenceHud`) devra être déclaré dans les graphes et testé par `check:proofs` / `check:impact`. |

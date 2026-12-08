# Cartographie complète & Preuves formelles — Guerre, Activités & Réseau (Piliers 6, 7, 8)

**Date :** 6 décembre 2026 · **Statut :** 100 % ancré, prouvé à **0 violation** (`bun run check:proofs` : **8/8 suites PASS, 51 invariants, 0 contre-exemple BFS**).

---

## 1. Pilier 6 — Guerre, Combat, Formation, Interception, Détournement & AAR (`WAR-1..6`)

- **Code vérificateur :** `src/war/graph/verify.ts` · `scripts/war-graph.ts` · `tests/war-graph.test.ts`
- **Model-checker BFS :** retiré le 8 déc. 2026 (PLAN-VERIFICATION-REELLE V10). Il fixait lui-même ses réponses ; W-P1…W-P4
  sont prouvés sur le vrai contrôleur par `tests/verify/flight-explore.test.ts` (FLT-1, FLT-5, FLT-3, FLT-2). `WAR-6`
  vérifie que ces renvois sont réels. WAR-2/3/4/5/7 restent des gardes textuelles.

### Automates couplés (5)
| Automate | États | Fichiers source ancrés |
|---|---|---|
| `war-theatre` | `peace · alert · combat · dogfight · bfm · victory · withdrawn` | `src/game/combat.ts`, `bfm.ts`, `attack.ts`, `defense.ts`, `aijet.ts`, `src/controller/combat.ts` |
| `intercept-escort-hijack` | `idle · radarLock · intercept · shadow · escort · hijackDivert · possess` | `src/game/intercept.ts`, `src/controller/intercept.ts`, `src/game/radar.ts`, `gunsight.ts` |
| `formation-fleet` | `solo · forming · inFormation · wingOrders · broken` | `src/game/formation.ts`, `formations.ts`, `fleetorders.ts`, `src/controller/formation.ts`, `airfleet.ts`, `orders.ts` |
| `aar-tanker` | `idle · tankerPending · join · preContact · contact · transfer · breakaway` | `src/game/aar.ts`, `src/controller/aar.ts` |
| `damage-eject-possess` | `nominal · zoneDamaged · critical · canopy · seat · chute · landed · possessed` | `src/game/damage.ts`, `eject.ts`, `src/controller/eject.ts` |

### Correctifs appliqués lors de l'audit
- **Exclusion mutuelle stricte AAR ↔ Formation ↔ Interception** : `aarBegin()` (`src/controller/aar.ts`) coupe désormais `formOff()` et `icptOff()`, et `icptStart()` (`src/controller/intercept.ts`) coupe `formOff()` et `aarOff()`.

---

## 2. Pilier 7 — Activités : Missions, École/Leçons, Défis, Voltige & Vols d'exception (`ACTV-1..5`)

- **Code vérificateur :** `src/activities/graph/verify.ts` · `scripts/activities-graph.ts` · `tests/activities-graph.test.ts`
- **Model-checker BFS :** `16` états atteignables, `144` transitions, **`0` contre-exemple** (`A-P1..A-P4`)

### Automates couplés (5)
| Automate | États | Fichiers source ancrés |
|---|---|---|
| `air-missions` | `idle · briefing · active · stepDone · won · failed · debrief` | `src/game/airmissions.ts`, `missionedit.ts`, `src/ui/airmission.ts` |
| `space-missions` | `idle · briefing · active · objectiveDone · completed · aborted` | `src/game/missions.ts`, `src/ui/spacemissions.ts` |
| `flight-school-lessons` | `idle · catalog · lessonActive · evaluating · passed · debrief` | `src/game/lessons.ts`, `course.ts`, `instructor.ts`, `src/ui/instructor.ts` |
| `challenges-aerobatics` | `idle · challengeActive · figureDemo · figureJudge · scored · aborted` | `src/game/challenges.ts`, `aerobatics.ts`, `src/controller/aerobatics.ts`, `spacechallenge.ts`, `src/ui/challengepanel.ts` |
| `exceptional-flights` | `idle · framing · flying · paused · returned` | `src/ui/views.ts`, `src/ui/missions.ts` |

### Correctifs appliqués lors de l'audit
- **Relâchement `Backspace` & changement d'appareil sur la voltige** : `clearAircraftModes()` et `releaseAircraft()` (`src/controller/release.ts`) coupent désormais `this.aeroStop()` afin qu'une démonstration de figure de voltige ne continue jamais à piloter l'avion après `Backspace` ou `switchVessel()`.

---

## 3. Pilier 8 — Réseau, Multijoueur, Coop & Tablettes Crew (`NET-1..6`)

- **Code vérificateur :** `src/net/graph/verify.ts` · `scripts/net-graph.ts` · `tests/net-graph.test.ts`
- **Model-checker BFS :** `18` états atteignables, `116` transitions, **`0` contre-exemple** (`N-P1..N-P4`)

### Automates couplés (3)
| Automate | États | Fichiers source ancrés |
|---|---|---|
| `room-lifecycle` | `offline · connecting · joined · reconnecting · left` | `src/net/client.ts`, `clock.ts`, `proto.ts`, `transport.ts` |
| `net-coop-flight` | `solo · followingPeer · netDocked · netMatch · coopMission · controlsHandedOver` | `src/ui/netsession.ts`, `netmatch.ts`, `nettheatre.ts`, `src/game/coopmissions.ts`, `match.ts`, `src/net/spacefleet.ts` |
| `net-crew-console` | `disconnected · instruments · stale · pttActive · handover` | `src/net/crewcmd.ts`, `lever-guard.ts`, `instruments.ts`, `src/crew/post.ts`, `src/crew/main.ts`, `src/ui/netvoice.ts` |

### Propriétés prouvées
- **`N-P1`** : L'horloge d'un salon multijoueur n'est jamais figée par Pause, Titre ou Réglages (`!netPanel.net?.room`).
- **`N-P2 / N-P3`** : Aucun lien réseau (`follow`, `netDocked`, `netMatch`) ne survit hors-ligne ; la déconnexion / passation nettoie atomiquement `follow`, `netUndock()` et `puppet`.
- **`N-P4`** : Tablettes Crew multi-postes (`CK1`) isolées avec `lever-guard.ts`, détection de données périmées et voix WebRTC/PTT.
  *(V8, 8 déc. 2026)* L'autorité de l'équipage est prouvée sur le vrai exécuteur par `tests/verify/crew-explore.test.ts`
  (CREW-1…6 : réponse unique, ordre jamais rejoué, verrou du pilote, refus sans effet, « ✓ » vrai, le pilote d'abord sur la
  manette) ; NET-4 y renvoie (`NET_CREW_PROOFS`) au lieu de mesurer la taille de `lever-guard.ts`.

/**
 * Dashboard backend for the "Proofs & Graphs" view (`/api/proofs`).
 * Aggregates all 5 formal proof verifiers, human-readable explanations of every
 * invariant & proven property, the 77-surface UI/HUD breakdown, the 401-key
 * Settings matrix, the 131-action Controls summary, the UI Mermaid graph,
 * and the 653-file E2E taxonomy.
 */
import { runAllProofs, type ProofResult } from "../check-proofs";
import { auditAllE2e, type E2eAuditEntry, type E2eClass } from "../e2e-taxonomy";
import { CURRENT_UI_GRAPH } from "../../src/ui/graph/current";
import { toMermaid } from "../../src/ui/graph/verify";
import { verifySettingsGraph } from "../../src/settings/graph/verify";
import { verifyActionsGraph } from "../../src/actions/graph/verify";
import { cameraGraphToMermaid } from "../../src/camera/graph/verify";

export interface PillarGuide {
  id: string;
  title: string;
  shortTitle: string;
  whatItProves: string;
  howItWorks: string;
  metrics: string;
  properties: string[];
  invariants: { id: string; desc: string }[];
  mermaid: string;
}

const UI_TARGET_MERMAID = `flowchart LR
  Title["Écran Titre"] -->|Lancer| Game["Jeu (6 modes : plane, space, foot, free, airport, studio)"]
  Game -->|Bouton / Raccourci| Win["Fenêtre WindowManager (z:200..299)"]
  Game -->|Modal / Palette| Modal["Modale (z:400)"]
  Game -->|Escape niveau 1| Close["Ferme outil / saisie / fenêtre"]
  Close --> Game
  Game -->|Escape niveau 2| Pause["Menu Pause (z:600, 5 tiroirs)"]
  Pause -->|Escape / Reprendre| Game
  Pause -->|Titre| Title
  Game -.->|Invariant P3| Topbar["Topbar Invariante : Heure + Caméra"]`;

const SIM_MERMAID = `flowchart TD
  subgraph AC["Avions (F-35B/C & A320)"]
    F35["F-35B/C (modes, STOVL, porte-avions, ILS)"]
    A320["A320-214 (FMGC, Easy T/O, Sol/Pushback)"]
  end
  subgraph SC["Vaisseaux (Ranger / Lander / Endurance)"]
    Holds["Holds & Autopilotes (SAS, Orbit, Land, Dock)"]
    Ring["Amarrage & Centrifugeuse Endurance"]
  end
  subgraph CAM["Caméras & Modes"]
    Mount["Mounts & Spectateur (autorité unique)"]
    Spec["Aéroport / ISS Live / Photo / Télescope / Replay"]
  end
  subgraph CC["Transverses"]
    Sess["Session (pause refcountée + horloge salon)"]
    TARS["TARS 100% & OBC & Audio"]
  end
  BS["⛔ Backspace / releaseControls()"] -->|Coupe 100%| AC
  BS -->|Coupe 100%| SC
  BS -->|Coupe 100%| CAM
  TARS -->|Contrats uniques| AC
  TARS -->|Contrats uniques| SC
  TARS -->|Contrats uniques| CAM`;

const WAR_MERMAID = `flowchart LR
  Peace["Paix / Patrouille"] --> Combat["Théâtre & Dogfight / BFM"]
  Combat --> WarAuto["Pilote Auto Guerre"]
  Peace --> Form["Vol en Formation & Flotte"]
  Peace --> Icpt["Interception / Escorte / Détournement A320"]
  Peace --> AAR["Ravitaillement en vol (AAR / Tanker)"]
  Form -.->|Exclusion mutuelle W-P1| AAR
  Icpt -.->|Exclusion mutuelle W-P1| AAR
  Form -.->|Exclusion mutuelle W-P1| Icpt
  Combat --> Eject["Dégâts -> Éjection -> Parachute"]
  Eject -->|Incarnation| Possess["Possession autre appareil (modes remis à 0)"]
  BS["⛔ Backspace"] -->|Coupe 100%| Peace`;

const ACTIVITIES_MERMAID = `flowchart LR
  Free["Vol Libre"] <-->|Exclusivité A-P1| AirM["Missions Air & Éditeur"]
  Free <-->|Exclusivité A-P1| SpaceM["Missions Espace"]
  Free <-->|Exclusivité A-P1| School["École & Leçons (Instructeur)"]
  Free <-->|Exclusivité A-P1| Chal["Défis Air / Espace"]
  Free <-->|Exclusivité A-P1| Aero["Voltige (Demo / Judge)"]
  Free <-->|Exclusivité A-P1| Exc["Vols d'Exception"]
  BS["⛔ Backspace / Abandon"] -->|aeroStop + reset propre| Free`;

const NET_MERMAID = `flowchart LR
  Off["Hors ligne (Pause locale OK)"] -->|Créer / Rejoindre| Room["Salon Multijoueur (horloge jamais figée N-P1)"]
  Room --> Follow["Formation sur pair"]
  Room --> Dock["Amarrage réseau (netDocked)"]
  Room --> Match["Match / Théâtre / Missions Coop"]
  Room --> Crew["Tablettes Crew CK1 (postes + lever-guard + WebRTC PTT)"]
  Room -->|Quitter / Déconnexion atomique N-P3| Clean["follow=null · netUndock · puppet=null"]
  Clean --> Off`;

export const PILLAR_GUIDES: PillarGuide[] = [
  {
    id: "ui-graph",
    title: "1. Graphe UI, HUDs & Parcours",
    shortTitle: "UI & HUDs",
    metrics: "78 surfaces · 11 invariants",
    mermaid: "",
    whatItProves: "Chaque écran, fenêtre, modale, barre, roue et HUD est ancré dans le code réel, sans collision ni impasse.",
    howItWorks: "Vérification statique bidirectionnelle (Code ↔ Graphe) + 11 invariants structurels + E2E Chrome live (ui-graph-census).",
    properties: [
      "77 surfaces ancrées (12 pleins écrans, 9 HUDs, 12 overlays, 25 modales, 5 popovers, 4 fenêtres WM, 4 barres, 3 embarqués, 2 tiroirs, 1 roue)",
      "0 erreur de grounding (chaque fichier, sélecteur DOM et ancre existe réellement)",
    ],
    invariants: [
      { id: "INV-1", desc: "Intégrité du graphe (aucun ID dupliqué ni référence pendante)" },
      { id: "INV-2", desc: "Atteignabilité & retour symétrique vers le jeu ou le Titre" },
      { id: "INV-3", desc: "Taxonomie cohérente des modes (free, plane, ship, foot, airport, studio)" },
      { id: "INV-4", desc: "Z-index strictement monotones par couche (HUD < panneaux < modales < pause)" },
      { id: "INV-5", desc: "Fenêtrage unifié sous WindowManager AAA (drag, resize, focus, persistance)" },
      { id: "INV-6", desc: "Pile Escape à 2 niveaux déterministe (outil/champ d'abord, puis fenêtre, puis Pause)" },
      { id: "INV-7", desc: "Isolation clavier totale (aucune fuite de touche de vol depuis une modale ou saisie)" },
      { id: "INV-8", desc: "Cohérence de la barre haute avec le mode actif" },
      { id: "INV-9", desc: "Zéro collision de zone d'écran entre HUDs et panneaux" },
      { id: "INV-10", desc: "Couverture automation 100 % (__bh.ui + TARS interface)" },
      { id: "INV-11", desc: "Ancres invariantes Heure + Caméra au même emplacement dans tous les modes" },
    ],
  },
  {
    id: "ui-target",
    title: "2. Model-Checker UI Exhaustif",
    shortTitle: "Model-Check UI",
    metrics: "3 738 états · 8 160 transitions",
    mermaid: UI_TARGET_MERMAID,
    whatItProves: "Aucune séquence d'ouvertures/fermetures/changements de mode ne peut bloquer le joueur ou casser la pile Escape.",
    howItWorks: "Exploration BFS exhaustive de l'espace (mode × écrans × fenêtres × saisie × outil) sur 8 160 transitions.",
    properties: [
      "P1 Sûreté écran unique : jamais 2 pleins écrans superposés",
      "P2 Ordre Z monotone sur toute pile active",
      "P3 Topbar invariante Heure + Caméra toujours présentes",
      "P4 Symétrie Escape / Retour à 2 niveaux (profondeur max 6)",
      "P5 Vivacité sans impasse (retour au jeu toujours garanti)",
    ],
    invariants: [],
  },
  {
    id: "sim-graph",
    title: "3. Graphe Simulation, Appareils & Systèmes",
    shortTitle: "Simulation",
    metrics: "19 automates · 672 états · 12 invariants",
    mermaid: SIM_MERMAID,
    whatItProves:
      "F-35B/C, A320, Ranger, Lander, Endurance, Caméras, Combat, EVA, Salon multijoueur, OBC et TARS sont cohérents et réversibles.",
    howItWorks: "19 automates couplés ancrés dans le code + 12 invariants SYS-1..12 + model-checker BFS (672 états / 9 968 transitions).",
    properties: [
      "S-P1 Relâchement total : Backspace coupe 100 % des automatismes (F-35, A320, vaisseaux, cinématique, aéroport)",
      "S-P2 Isolation stricte : aucun mode d'avion ne fuit sur un autre appareil ou sur vaisseau",
      "S-P3 Autorité Spectateur unique : CameraPanel, Photo, Roue et TARS partagent le même contrôleur",
      "S-P4 Pause refcomptée : aucun détenteur orphelin ; en salon multijoueur l'horloge ne se fige pas",
      "S-P5 Éjection / Possession / EVA atomiques avec rollback propre",
      "S-P6 Parité TARS 100 % sur tous les appareils et systèmes",
    ],
    invariants: [
      { id: "SYS-1", desc: "Intégrité des 19 automates et grounding 100 %" },
      { id: "SYS-2", desc: "Complétude du relâchement Backspace / reprise manuelle" },
      { id: "SYS-3", desc: "Isolation F-35 / A320 / Vaisseaux (switchVessel, newFlight, jetStep)" },
      { id: "SYS-4", desc: "Sécurité physique & amarrage (0 NaN, amarrage vaisseau↔vaisseau)" },
      { id: "SYS-5", desc: "Autorité unique de la vue Spectateur" },
      { id: "SYS-6", desc: "Cycle de vie propre des modes Aéroport & ISS Live" },
      { id: "SYS-7", desc: "Sécurité Combat / Éjection / Possession / warAuto" },
      { id: "SYS-8", desc: "Rollback atomique du personnage À pied / EVA" },
      { id: "SYS-9", desc: "Horloge de session, pause refcomptée & garde multijoueur" },
      { id: "SYS-10", desc: "Intégrité OBC (train/volets réels) & Audio/Voix" },
      { id: "SYS-11", desc: "Parité roues radiales & FlightHub (F-35, A320, Ranger, Lander, Endurance)" },
      { id: "SYS-12", desc: "Couverture TARS 100 % avec gardes d'appareil" },
    ],
  },
  {
    id: "settings-graph",
    title: "4. Graphe des 402 Réglages",
    shortTitle: "402 Réglages",
    metrics: "402 clés · 6 invariants · 0 orphelin",
    mermaid: "",
    whatItProves:
      "Zéro réglage fantôme ou mort : chacune des 401 clés de src/settings.ts est exposée dans Paramètres, Labo, UI dédiée ou déclarée interne.",
    howItWorks:
      "Audit statique de defaultSettings(), SETTING_KIND, SCHEMA, GROUP_SWITCH, PLAYER_MENU, LAB_ONLY et des consommateurs réels.",
    properties: [
      "196 réglages dans Paramètres joueur (+ Labo)",
      "193 réglages experts dans le Labo",
      "11 réglages dans des panneaux dédiés ancrés (Météo, Voyage, Caméra, ISS, PCD)",
      "1 état interne hérité explicitement justifié (flowPeriod) · 0 orphelin · 0 réglage mort",
    ],
    invariants: [
      { id: "SET-1", desc: "Couverture UI exhaustive (0 réglage orphelin)" },
      { id: "SET-2", desc: "Intégrité SETTING_KIND / SCHEMA / PLAYER_MENU / LAB_ONLY" },
      { id: "SET-3", desc: "Valeurs par défaut bornées [min, max] et types valides" },
      { id: "SET-4", desc: "Consommateur réel dans le code (0 réglage mort)" },
      { id: "SET-5", desc: "Ancrage réel sur disque des UI dédiées" },
      { id: "SET-6", desc: "Cohérence presets QUALITY et atteignabilité TARS set_settings" },
    ],
  },
  {
    id: "actions-graph",
    title: "5. Graphe des 131 Actions & Raccourcis",
    shortTitle: "131 Actions",
    metrics: "131 actions · 114 touches · 5 invariants",
    mermaid: "",
    whatItProves:
      "Aucune touche en conflit dans un même mode, libellés FR/EN complets, handlers ancrés et actions cohérentes avec le mode de jeu.",
    howItWorks: "Analyse de remappables() (131 actions), BINDINGS (114 raccourcis), contextes d'activation et outils TARS.",
    properties: [
      "131 actions remappables avec labels FR + EN vérifiés",
      "0 conflit de raccourci non déclaré (1 seul override explicite : Espace saute à pied)",
      "Aucune fuite de commande de vol vers le mode À pied",
    ],
    invariants: [
      { id: "ACT-1", desc: "IDs uniques et libellés FR/EN non vides" },
      { id: "ACT-2", desc: "Zéro conflit de raccourci par défaut dans un même contexte" },
      { id: "ACT-3", desc: "Ancrage réel des handlers dans main.ts / game-tools.ts" },
      { id: "ACT-4", desc: "Atteignabilité TARS (KEYMAP, flight_action, set_settings, controls, interface)" },
      { id: "ACT-5", desc: "Cohérence stricte entre groupe d'action et mode de jeu" },
    ],
  },
  {
    id: "war-graph",
    title: "6. Guerre, Formation, Interception, Détournement & AAR",
    shortTitle: "Guerre & AAR",
    metrics: "5 automates · 17 états BFS · 6 invariants",
    mermaid: WAR_MERMAID,
    whatItProves:
      "Combat/BFM, interception/détournement F-35 ↔ A320, formation, ordres de flotte, ravitaillement AAR et éjection/possession sans deadlock.",
    howItWorks: "5 automates tactiques ancrés dans le code réel + 6 invariants WAR-1..6 + model-checker BFS exhaustif (W-P1..W-P4).",
    properties: [
      "W-P1 Exclusion mutuelle stricte entre AAR, Formation et Interception",
      "W-P2 Aucune automatisation active pendant l'éjection",
      "W-P3 Aucun mode F-35 (AAR, intercept, warAuto) ne fuit sur A320",
      "W-P4 Backspace coupe 100 % des modes tactiques en 1 étape",
    ],
    invariants: [
      { id: "WAR-1", desc: "Grounding 100 % des 18 modules combat/formation/intercept/AAR/éjection" },
      { id: "WAR-2", desc: "Exclusion mutuelle AAR ↔ Formation ↔ Interception" },
      { id: "WAR-3", desc: "Relâchement Backspace complet (warAuto, form, icpt, AAR)" },
      { id: "WAR-4", desc: "Sécurité dégâts / éjection / possession" },
      { id: "WAR-5", desc: "Ordres de flotte & gardes appareil (breakStart hors A320)" },
      { id: "WAR-6", desc: "Model-checker BFS exhaustif : 0 contre-exemple" },
      { id: "WAR-7", desc: "Sortie combat atomique : reset warAuto, icpt, eotsPoint, damageRepair & vue combat" },
    ],
  },
  {
    id: "activities-graph",
    title: "7. Missions, École, Défis, Voltige & Vols d'exception",
    shortTitle: "Activités",
    metrics: "5 automates · 16 états BFS · 5 invariants",
    mermaid: ACTIVITIES_MERMAID,
    whatItProves:
      "Missions air/espace, leçons, défis, figures de voltige (demo/judge) et vols d'exception s'enchaînent sans superposition ni état orphelin.",
    howItWorks: "5 automates d'activités ancrés + 5 invariants ACTV-1..5 + model-checker BFS exhaustif (A-P1..A-P4).",
    properties: [
      "A-P1 Exclusivité mutuelle : jamais 2 activités ou HUDs d'objectifs superposés",
      "A-P2 Aucun HUD d'activité orphelin une fois l'activité terminée",
      "A-P3 Backspace coupe aussi les démonstrations de voltige (aeroStop)",
      "A-P4 Vivacité : toute activité revient proprement au vol libre",
    ],
    invariants: [
      { id: "ACTV-1", desc: "Grounding 100 % des modules missions, école, défis, voltige, vols d'exception" },
      { id: "ACTV-2", desc: "Ancrage des lanceurs exclusifs dans main.ts" },
      { id: "ACTV-3", desc: "Relâchement Backspace & abandon propre (inclut aeroStop)" },
      { id: "ACTV-4", desc: "Atteignabilité TARS & __bh" },
      { id: "ACTV-5", desc: "Model-checker BFS exhaustif : 0 contre-exemple" },
      { id: "ACTV-6", desc: "Sortie propre leçon/mission (courseOff complet + bouton Pause « Quitter l'activité »)" },
    ],
  },
  {
    id: "net-graph",
    title: "8. Réseau, Multijoueur, Coop & Tablettes Crew",
    shortTitle: "Réseau & Crew",
    metrics: "3 automates · 18 états BFS · 6 invariants",
    mermaid: NET_MERMAID,
    whatItProves:
      "Salons multijoueur, formation/combat/défis/amarrage réseau et tablettes Crew multi-postes sans gel d'horloge ni fuite à la déconnexion.",
    howItWorks: "3 automates réseau/coop/Crew ancrés + 6 invariants NET-1..6 + model-checker BFS exhaustif (N-P1..N-P4).",
    properties: [
      "N-P1 L'horloge d'un salon multijoueur n'est jamais figée par Pause/Titre",
      "N-P2 Aucun lien réseau (formation, amarrage, match) ne survit hors-ligne",
      "N-P3 Déconnexion / passation de commandes atomique (follow=null, netUndock)",
      "N-P4 Tablettes Crew multi-postes isolées avec garde manette (lever-guard)",
    ],
    invariants: [
      { id: "NET-1", desc: "Grounding 100 % des modules net/, netsession, netmatch, coop, crew/" },
      { id: "NET-2", desc: "Garde horloge de salon (!netPanel.net?.room)" },
      { id: "NET-3", desc: "Nettoyage complet à la déconnexion & passation" },
      { id: "NET-4", desc: "Autorité Crew & garde manettes (lever-guard.ts)" },
      { id: "NET-5", desc: "Atteignabilité TARS room & coop" },
      { id: "NET-6", desc: "Model-checker BFS exhaustif : 0 contre-exemple" },
    ],
  },
  {
    id: "camera-graph",
    title: "9. Caméra Unifiée, Optique, Télescope & Réalisateur",
    shortTitle: "Caméra Unifiée",
    metrics: "8 drivers · 19 mounts · 38 états BFS · 10 invariants",
    mermaid: cameraGraphToMermaid(),
    whatItProves:
      "Tous les moteurs caméra (FreeRig, 19 Mounts, Réalisateur 6 plans, Aéroport 20 modes, SubjectCam/ISS, Voyages, Promo Director) s'excluent mutuellement, le Télescope verrouille son FOV (0.02°), la formule focale↔FOV est unique et CameraMemento conserve le suivi sidéral.",
    howItWorks:
      "8 PoseDrivers + 3 modes optiques + Memento explorés en BFS (38 états, 360 transitions) + grounding réel dans camrig.ts, lens.ts, main.ts et camerapanel.ts.",
    properties: [
      "Exclusion mutuelle : exactement 1 PoseDriver actif à chaque image",
      "Verrou optique télescope : ni lensApply() ni R3 zoom n'écrasent le champ télescope (0.02°–20°)",
      "Conservation CameraMemento : rig.star, northUp et teleSaved préservés sur Photo / Multi-expo / Studio / ISS",
      "CameraPanel cohérent : 4 onglets (Vue, Optique, Réalisateur, Cible & Voyage) + toggleTelescope()",
    ],
    invariants: [
      { id: "CAM-1", desc: "Exclusivité mutuelle des 8 PoseDrivers et réversibilité nominale" },
      { id: "CAM-2", desc: "Verrou optique télescope ancré dans camrig.ts et lens.ts" },
      { id: "CAM-3", desc: "Bijection unique fovToFocalMm ↔ focalMmToFov et bornes [0.02°,20°]/[1°,150°]" },
      { id: "CAM-4", desc: "Conservation sidérale (rig.star, northUp) dans viewHold/viewBack" },
      { id: "CAM-5", desc: "Grounding 100 % des 19 mounts, 6 plans Réalisateur et 20 modes Aéroport" },
      { id: "CAM-6", desc: "Model-checker BFS exhaustif : 0 impasse, retour garanti" },
      { id: "CAM-7", desc: "Cohérence CameraPanel (toggleTelescope, cineShot, 4 onglets)" },
      { id: "CAM-8", desc: "Parité automatisation __bh & TARS camera" },
      { id: "CAM-9", desc: "Mode Aéroport : Esc → Pause (jamais quitter) & exclusion stricte À pied" },
      { id: "CAM-10", desc: "EOTS Head Display (GAZE/HMD) : molette isolée + sortie Esc/bouton garantie" },
    ],
  },
];

export interface ProofsSnapshot {
  generatedAt: string;
  ok: boolean;
  totalMs: number;
  proofs: ProofResult[];
  guides: PillarGuide[];
  uiSurfaces: {
    total: number;
    byKind: Record<string, number>;
    huds: { id: string; kind: string; file: string; zIndex: number }[];
    mermaid: string;
  };
  settings: {
    totalKeys: number;
    counts: Record<string, number>;
    byKind: Record<string, number>;
    violations: number;
  };
  actions: {
    totalRemappables: number;
    totalBindings: number;
    byGroup: Record<string, number>;
    violations: number;
  };
  e2e: {
    total: number;
    counts: Record<E2eClass, number>;
    gateFiles: string[];
    entries: Pick<E2eAuditEntry, "file" | "name" | "cls" | "expects" | "tests" | "skipped" | "reasons" | "action">[];
  };
}

let cached: ProofsSnapshot | null = null;

export async function getProofsSnapshot(refresh = false): Promise<ProofsSnapshot> {
  if (cached && !refresh) return cached;
  const [suite, settings, actions, e2e] = await Promise.all([
    runAllProofs(),
    Promise.resolve(verifySettingsGraph({ skipConsumerScan: true })),
    Promise.resolve(verifyActionsGraph({ skipGrounding: true })),
    Promise.resolve(auditAllE2e()),
  ]);

  const byKind: Record<string, number> = {};
  for (const s of CURRENT_UI_GRAPH.surfaces) byKind[s.kind] = (byKind[s.kind] ?? 0) + 1;
  const huds = CURRENT_UI_GRAPH.surfaces
    .filter((s) => s.kind === "hud" || /hud|subtitle|hint|cockpit-tip/i.test(s.id))
    .map((s) => ({ id: s.id, kind: s.kind, file: s.file, zIndex: s.zIndex ?? 0 }));

  const uiMermaid = toMermaid(CURRENT_UI_GRAPH);
  const settingsMermaid = `flowchart LR
  S["src/settings.ts (${settings.totalKeys} clés)"] --> P["Paramètres Joueur (${settings.counts["player-settings"] ?? 0})"]
  S --> L["Labo Expert (${settings.counts.lab ?? 0})"]
  S --> D["UI Dédiées ancrées (${settings.counts["dedicated-ui"] ?? 0})"]
  S --> I["Interne justifiée (${settings.counts["internal-state"] ?? 0})"]
  P --> TARS["TARS set_settings & QUALITY"]
  L --> TARS`;
  const actionsMermaid = `flowchart LR
  K["src/input/keymap.ts (${actions.totalBindings} touches)"] --> R["remappables() (${actions.totalRemappables} actions FR/EN)"]
  ${Object.entries(actions.byGroup)
    .map(([g, n], i) => `R --> G${i}["${g} (${n})"]`)
    .join("\n  ")}
  R --> T["TARS KEYMAP / flight_action / interface"]`;

  const guides = PILLAR_GUIDES.map((g) => ({
    ...g,
    mermaid:
      g.id === "ui-graph" ? uiMermaid : g.id === "settings-graph" ? settingsMermaid : g.id === "actions-graph" ? actionsMermaid : g.mermaid,
  }));

  const snap: ProofsSnapshot = {
    generatedAt: new Date().toISOString(),
    ok: suite.ok,
    totalMs: suite.totalMs,
    proofs: suite.results,
    guides,
    uiSurfaces: {
      total: CURRENT_UI_GRAPH.surfaces.length,
      byKind,
      huds,
      mermaid: uiMermaid,
    },
    settings: {
      totalKeys: settings.totalKeys,
      counts: settings.counts,
      byKind: settings.byKind,
      violations: settings.violations.length,
    },
    actions: {
      totalRemappables: actions.totalRemappables,
      totalBindings: actions.totalBindings,
      byGroup: actions.byGroup,
      violations: actions.violations.length,
    },
    e2e: {
      total: e2e.total,
      counts: e2e.counts,
      gateFiles: e2e.entries.filter((e) => e.cls === "gate").map((e) => e.name),
      entries: e2e.entries.map(({ file, name, cls, expects, tests, skipped, reasons, action }) => ({
        file,
        name,
        cls,
        expects,
        tests,
        skipped,
        reasons,
        action,
      })),
    },
  };
  cached = snap;
  return snap;
}

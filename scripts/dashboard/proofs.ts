/**
 * Dashboard backend for the "Proofs & Graphs" view (`/api/proofs`).
 * Aggregates all 5 formal proof verifiers, human-readable explanations of every
 * invariant & proven property, the 77-surface UI/HUD breakdown, the 401-key
 * Settings matrix, the 131-action Controls summary, the UI Mermaid graph,
 * and the 653-file E2E taxonomy.
 */
import { type MutationScore, runAllProofs, type ProofResult } from "../check-proofs";
import { auditAllE2e, type E2eAuditEntry, type E2eClass } from "../e2e-taxonomy";
import { CURRENT_UI_GRAPH } from "../../src/ui/graph/current";
import { toMermaid } from "../../src/ui/graph/verify";
import { verifySettingsGraph } from "../../src/settings/graph/verify";
import { verifyActionsGraph } from "../../src/actions/graph/verify";
import { cameraGraphToMermaid } from "../../src/camera/graph/verify";
import { verifySystemPillar } from "../../src/systems/graph/verify";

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
  Free["Vol Libre"] <-->|ACT-1 takeActivity| AirM["Missions Air & Éditeur"]
  Free <-->|ACT-1 takeActivity| SpaceM["Missions Espace"]
  Free <-->|ACT-1 takeActivity| School["École & Leçons (Instructeur)"]
  Free <-->|ACT-1 takeActivity| Chal["Défis Air / Espace"]
  Free <-->|ACT-1 takeActivity| Aero["Voltige (Demo / Judge)"]
  Free <-->|placement, hors table| Exc["Vols d'Exception"]
  BS["⛔ Backspace"] -->|FLT-2 : leçon que TARS vole arrêtée| Free
  Leave["Pause › Quitter l'activité"] -->|ACT-2 leaveActivities| Free`;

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
    id: "completeness-graph",
    title: "0. Méta-Preuve de Complétude AST (Code ⊆ Graphe · 100 %)",
    shortTitle: "Méta-Complétude",
    metrics: "533 fichiers (100 % 1-à-1) · 440 états · 52 listeners · 25 Escape · 13 invariants",
    mermaid: `flowchart LR
  AST["TypeScript AST (src/)"] --> M1["META-1/9: 89 contrôleurs + 58 modules domaine (f35/camera/radar/net/telescope) · 533 fichiers"]
  AST --> M2["META-2/6: 86 états contrôleurs + 354 champs controls.ts"]
  AST --> M3["META-3/8: 52 listeners keydown/wheel + 25 handlers onEscape() + 11 sous-dossiers UI"]
  AST --> M4["META-4: 404 clés Settings (100 % extraites par AST)"]
  M2 --> M5["META-5/7: Contrats inhibitsGcas · Backspace · CraftSwitch vérifiés dans le code"]`,
    whatItProves:
      "Prouve le sens inverse (Code ⊆ Graphe) par extraction TypeScript AST : aucun contrôleur, état mutable, module métier, listener clavier/molette, handler onEscape() ou réglage ne peut exister dans le code sans appartenir à un pilier.",
    howItWorks:
      "Parse les fichiers .ts via ts.createSourceFile, extrait tous les fichiers systèmes, tous les champs d'état CameraController, tous les addEventListener(keydown|wheel), tous les onEscape() et l'interface Settings, et exige une correspondance 1-à-1 bidirectionnelle.",
    properties: [
      "Tout nouveau fichier src/controller/*.ts ou module f35/camera/radar/net/telescope sans pilier fait échouer META-1/META-9",
      "Tout nouvel état CameraController non déclaré fait échouer META-2/META-6",
      "Tout listener keydown/wheel ou onEscape() orphelin fait échouer META-3/META-8",
      "Tout contrat inhibitsGcas / clearsOnBackspace / clearsOnCraftSwitch est vérifié automatiquement dans gcas.ts et release.ts (META-5/META-7)",
    ],
    invariants: [
      { id: "META-1", desc: "100 % des 89 contrôleurs et 533 fichiers systèmes possédés par un pilier (bidirectionnel)" },
      { id: "META-2", desc: "100 % des 86 états mutables declare module CameraController enregistrés (bidirectionnel)" },
      { id: "META-3", desc: "100 % des 52 listeners keydown/wheel catalogués (0 hijacker orphelin)" },
      { id: "META-4", desc: "Extraction AST complète de l'interface Settings (404 clés)" },
      { id: "META-5", desc: "Contrat automatique inhibitsGcas vérifié dans gcasArmed() (incl. aar, stoRun, catRun, ejection)" },
      { id: "META-6", desc: "Extraction AST des 354 champs de class CameraController (controls.ts) + contrats ancrés" },
      { id: "META-7", desc: "Contrats automatiques clearsOnBackspace & clearsOnCraftSwitch vérifiés dans release.ts / main.ts" },
      { id: "META-8", desc: "100 % des 25 handlers onEscape() et des 11 sous-dossiers src/ui/ catalogués (bidirectionnel)" },
      { id: "META-9", desc: "100 % 1-à-1 des modules f35/, camera/, radar/, net/, telescope/ et sous-dossiers a320/ & crew/" },
      { id: "META-10", desc: "100 % 1-à-1 des 354 champs de class CameraController (controls.ts, 0 champ non classé)" },
      { id: "META-11", desc: "100 % 1-à-1 des 235 fichiers racine src/ui/*.ts, src/a320/*.ts et src/game/*.ts" },
      { id: "META-12", desc: "Contrat comportemental AST : Pause leaveActivity() reset 100 % des 10 activités (incl. spaceCourse & qual)" },
      { id: "META-13", desc: "Contrat comportemental AST : corps de aarBegin/deckLand/trapLand/ilsStart mutuellement exclusifs" },
    ],
  },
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
    metrics: "19 automates · 34/34 obligations prouvées par les explorateurs",
    mermaid: SIM_MERMAID,
    whatItProves:
      "F-35B/C, A320, Ranger, Lander, Endurance, Caméras, Combat, EVA, Salon multijoueur, OBC et TARS sont cohérents et réversibles.",
    howItWorks:
      "19 automates déclarés et ancrés dans le code ; SYS-2/SYS-3 renvoient aux explorateurs qui les prouvent sur le vrai contrôleur (FLT-2/3/4/7, VSL-1/2, CAM-RELEASE, DOCK-GUARD, CMB-4) — V10, 8–9 déc. ; S-P3 mesurée dans la vraie page (ISS-SHIP), S-P5 explorée sur la vraie session (SES-1) ; SYS-4…11 sans règle.",
    properties: [
      "Backspace coupe les automatismes des avions, des vaisseaux et de la caméra (cinématiques, voyages, réalisateur d'aéroport) — FLT-2, VSL-1, CAM-RELEASE",
      "Changer d'appareil n'emporte rien — FLT-4, VSL-2, FLEET-3",
      "Chaque appareil ses fonctions seulement — FLT-3 (F-35/A320), FLT-7 (rien d'un vaisseau sur un avion)",
      "Rien ne pilote un avion abandonné — FLT-5",
      "Amarrage, anneau et ravitaillement réservés aux vaisseaux — DOCK-GUARD ; combat et éjection jamais d'un vaisseau — CMB-2, CMB-4",
      "S-P3 : la caméra du vaisseau ne garde pas une caméra ISS — ISS-SHIP (vraie page)",
      "S-P5 : en salon, une pause de menu ne fige pas la simulation — SES-1 (vraie session)",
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
    metrics: "5 automates · 5 propriétés prouvées par les explorateurs · 7 invariants",
    mermaid: WAR_MERMAID,
    whatItProves:
      "Combat/BFM, interception/détournement F-35 ↔ A320, formation, ordres de flotte, ravitaillement AAR et éjection/possession sans deadlock.",
    howItWorks:
      "5 automates déclarés ; WAR-2/3/4/5/7 sont des gardes textuelles ; WAR-6 vérifie que les explorateurs du vrai contrôleur prouvent ce que le BFS écrit à la main affirmait (retiré le 8 déc., V10).",
    properties: [
      "W-P1 Exclusion mutuelle AAR, Formation, Interception — FLT-1 (flight-explore)",
      "W-P2 Aucune automatisation pendant l'éjection — FLT-5",
      "W-P3 Aucun mode F-35 (AAR, intercept, warAuto) sur l'A320 — FLT-3",
      "W-P4 Backspace coupe tous les modes — FLT-2",
      "Prendre un ailier n'emporte rien de l'appareil quitté — FLEET-3 (fleet-explore)",
    ],
    invariants: [
      { id: "WAR-1", desc: "Grounding 100 % des 18 modules combat/formation/intercept/AAR/éjection" },
      { id: "WAR-2", desc: "Exclusion mutuelle AAR ↔ Formation ↔ Interception" },
      { id: "WAR-3", desc: "Relâchement Backspace complet (warAuto, form, icpt, AAR)" },
      { id: "WAR-4", desc: "Sécurité dégâts / éjection / possession" },
      { id: "WAR-5", desc: "Ordres de flotte & gardes appareil (breakStart hors A320)" },
      { id: "WAR-6", desc: "Model-checker BFS exhaustif : 0 contre-exemple" },
      { id: "WAR-7", desc: "Fin du combat sans reste : renvoi vérifié à l'explorateur du combat (CMB-3, tests/verify/combat-explore)" },
    ],
  },
  {
    id: "activities-graph",
    title: "7. Missions, École, Défis, Voltige & Vols d'exception",
    shortTitle: "Activités",
    metrics: "5 automates · explorateur du vrai contrôleur · 6 invariants",
    mermaid: ACTIVITIES_MERMAID,
    whatItProves:
      "Missions air/espace, leçons, défis, figures de voltige (demo/judge) et vols d'exception s'enchaînent sans superposition ni état orphelin.",
    howItWorks:
      "5 automates d'activités ancrés + 6 invariants ACTV-1..6 ; ACTV-2/3/5 renvoient à l'explorateur des activités sur le vrai contrôleur (tests/verify/activities-explore, V10 9 déc. — le BFS écrit à la main A-P1..A-P4 est retiré).",
    properties: [
      "ACT-1 Une activité à la fois — le dernier choix l'emporte (une seule autorité : controller/activity.ts), sauf la figure d'une leçon de voltige et la qualification d'une mission",
      "ACT-2 Pause « Quitter l'activité » n'en laisse aucune",
      "FLT-2 ⌫ coupe tout, une leçon que TARS vole comprise (avant : la leçon remettait ses maintiens à l'image suivante)",
    ],
    invariants: [
      { id: "ACTV-1", desc: "Grounding 100 % des modules missions, école, défis, voltige, vols d'exception" },
      { id: "ACTV-2", desc: "Exclusivité des activités : renvoi vérifié à ACT-1 (explorateur)" },
      { id: "ACTV-3", desc: "Backspace : renvoi vérifié à FLT-2 (explorateur des activités)" },
      { id: "ACTV-4", desc: "Atteignabilité TARS & __bh, lanceurs de main.ts (garde textuelle)" },
      { id: "ACTV-5", desc: "Pause « Quitter l'activité » : renvoi vérifié à ACT-2 (explorateur)" },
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
      "CREW-1…6 (V8, explorateur sur le vrai exécuteur) : un ordre répondu une fois, le verrou du pilote, un refus sans effet, un « ✓ » vrai, le pilote d'abord sur la manette",
    ],
    invariants: [
      { id: "NET-1", desc: "Grounding 100 % des modules net/, netsession, netmatch, coop, crew/" },
      {
        id: "NET-2",
        desc: "Aucun menu n'arrête le vol d'un salon : renvoi vérifié à l'explorateur de la session (SES-1, tests/verify/session-explore, 64 états)",
      },
      { id: "NET-3", desc: "Nettoyage complet à la déconnexion & passation" },
      { id: "NET-4", desc: "Autorité Crew & garde manette : renvois vérifiés à l'explorateur Crew (CREW-2…6, tests/verify/crew-explore)" },
      { id: "NET-5", desc: "Atteignabilité TARS room & coop" },
      { id: "NET-6", desc: "Les liens du salon et la console, explorés par le vrai serveur : SES-1, ROOM-6, ROOM-7, ROOM-1" },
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
      {
        id: "CAM-6",
        desc: "Retour garanti, prouvé sur le vrai code : montures (MNT-1), ⌫ (CAM-RELEASE), modes (MODE-1), télescope (EVA-IN)",
      },
      { id: "CAM-7", desc: "Cohérence CameraPanel (toggleTelescope, cineShot, 4 onglets)" },
      { id: "CAM-8", desc: "Parité automatisation __bh & TARS camera" },
      { id: "CAM-9", desc: "Mode Aéroport : Esc → Pause (jamais quitter) & exclusion stricte À pied" },
      { id: "CAM-10", desc: "EOTS Head Display (GAZE/HMD) : molette isolée + sortie Esc/bouton garantie" },
    ],
  },
  {
    id: "maneuvers-graph",
    title: "10. Manœuvres : Approches (ILS/Trap/STOVL) ↔ Ravitaillement (2 sens)",
    shortTitle: "Approches & AAR",
    metrics: "6 manœuvres · 2 sens AAR · 5 invariants",
    mermaid: verifySystemPillar("maneuvers-graph").mermaid,
    whatItProves:
      "Approches ILS/RNAV, appontage porte-avions, STOVL, AAR F-35 récepteur et AAR A320 MRTT tanker s'excluent mutuellement et rendent la main sur Backspace.",
    howItWorks:
      "Gardes textuelles dans ils.ts, trap.ts, jetmodes.ts, a320tanker.ts, approach-wheel.ts et jetmap.ts (MAN-1..4) ; MAN-5 renvoie à FLT-1 et FLT-3 de l'explorateur (le BFS écrit à la main retiré le 8 déc., V10).",
    properties: [
      "Exclusion mutuelle stricte ILS ↔ Trap ↔ AAR récepteur ↔ AAR MRTT ↔ Voltige",
      "Garde appareil : aucune manœuvre F-35-only (Trap/STOVL/AAR récepteur) sur A320",
      "Retour 1-étape au vol libre sur Backspace",
    ],
    invariants: [
      { id: "MAN-1", desc: "Exclusion mutuelle dans ilsStart, trapLand et aarBegin" },
      { id: "MAN-2", desc: "A320 MRTT bidirectionnel gardé et exclusif d'ILS" },
      { id: "MAN-3", desc: "Synchronisation Roue Approches & Map tactique" },
      { id: "MAN-4", desc: "Relâchement Backspace complet de toutes les manœuvres" },
      { id: "MAN-5", desc: "Prouvé sur le vrai contrôleur : FLT-1 (exclusion), FLT-3 (garde A320)" },
    ],
  },
  {
    id: "eva-foot-graph",
    title: "11. Transition Avion / Vaisseau ↔ À pied (EVA) & Retour",
    shortTitle: "À pied (EVA)",
    metrics: "disembark / board / walkHere · 5 invariants",
    mermaid: verifySystemPillar("eva-foot-graph").mermaid,
    whatItProves:
      "Passer d'un avion/vaisseau posé à pied (disembark) et remonter à bord (board) nettoie les modes cockpit (EOTS/voltige/aéroport) et les modes sol (télescope).",
    howItWorks: "Grounding dans character.ts, modes.ts, airportview.ts et main.ts + BFS EVA-1..5.",
    properties: [
      "disembark coupe EOTS GAZE/HMD, voltige et vue aéroport",
      "board ferme le télescope et la vue aéroport",
      "Exclusion stricte À pied ↔ Vue Aéroport",
    ],
    invariants: [
      { id: "EVA-1", desc: "Grounding character.ts & planMode()" },
      { id: "EVA-2", desc: "Nettoyage cockpit au débarquement (disembark)" },
      { id: "EVA-3", desc: "Nettoyage sol à l'embarquement (board)" },
      { id: "EVA-4", desc: "Exclusion mutuelle À pied ↔ Vue Aéroport" },
      { id: "EVA-5", desc: "BFS aller-retour complet sans impasse" },
    ],
  },
  {
    id: "maps-wheels-graph",
    title: "12. Cartes Tactiques (6 moteurs) & Roues Radiales",
    shortTitle: "Cartes & Roues",
    metrics: "6 moteurs carte · 2 roues · 5 invariants",
    mermaid: verifySystemPillar("maps-wheels-graph").mermaid,
    whatItProves:
      "La Map tactique (jetmap), Map 3D, Atlas 2D, Flight Computer, AirportMap, le plan de vol de la carte et les Roues radiales sont ancrés, isolés clavier et sortables par Esc.",
    howItWorks: "Grounding des 6 moteurs de carte et 2 roues radiales + BFS MAP-1..5.",
    properties: [
      "Les 6 moteurs de carte et 2 roues sont 100 % ancrés dans le code",
      "Isolation Escape et clavier garantie",
      "Map tactique synchronisée avec approches et routes",
    ],
    invariants: [
      { id: "MAP-1", desc: "Grounding des 6 moteurs de carte" },
      { id: "MAP-2", desc: "Grounding RadialWheel & approachWheel" },
      { id: "MAP-3", desc: "Fonctions approche & route sur Map tactique" },
      { id: "MAP-4", desc: "Participation à la pile Escape" },
      { id: "MAP-5", desc: "BFS sans état bloqué" },
    ],
  },
  {
    id: "f35-avionics-graph",
    title: "13. Avionique F-35 : 22 pages PCD, TDC, EOTS/GAZE & OBC 3D",
    shortTitle: "Avionique F-35",
    metrics: "22 pages PCD · 6 molettes · 5 invariants",
    mermaid: verifySystemPillar("f35-avionics-graph").mermaid,
    whatItProves:
      "Les 22 pages du PCD F-35, leurs molettes (TSD/FCR/EOTS/ATK/LINK/OBC), l'EOTS HMD/GAZE et la capture clavier OBC 3D sont cohérents et réversibles.",
    howItWorks: "Extraction réelle des 22 pages PcdPage dans src/f35/pcd.ts + vérifications EOTS/OBC + BFS F35-1..5.",
    properties: [
      "Les 22 pages PCD sont ancrées et atteignables",
      "EOTS HMD/GAZE : molette isolée + sortie garantie Esc/pastille",
      "Capture clavier OBC 3D isolée avec badge de libération",
    ],
    invariants: [
      { id: "F35-1", desc: "Grounding des 22 pages PcdPage" },
      { id: "F35-2", desc: "Gestionnaires molette TSD/FCR/EOTS/ATK/LINK" },
      { id: "F35-3", desc: "Sécurité sortie EOTS Head Display" },
      { id: "F35-4", desc: "Isolation capture clavier OBC 3D" },
      { id: "F35-5", desc: "BFS avionique F-35 sans piège" },
    ],
  },
  {
    id: "a320-avionics-graph",
    title: "14. Avionique A320 : PFD/ND/ECAM, MCDU, FMGC, Sol & MRTT",
    shortTitle: "Avionique A320",
    metrics: "DU · MCDU · FMGC · Sol · MRTT · 5 invariants",
    mermaid: verifySystemPillar("a320-avionics-graph").mermaid,
    whatItProves:
      "Tous les écrans/boutons A320 (PFD/ND/ECAM, MCDU, FMGC, FCU, Overhead, Pushback/Services, MRTT) sont ancrés sans aucune fuite d'arme ni d'éjection F-35.",
    howItWorks: "Grounding des modules src/a320/ et src/controller/a320*.ts + BFS cycle complet Porte → Croisière/MRTT → ILS.",
    properties: [
      "Cockpit 3D (deck/deckctl/deckpick), FBW, FADEC, MCDU et ECAM ancrés",
      "Aucune fuite d'éjection ou d'armement F-35 sur A320",
      "Cycle complet Porte → Pushback → Taxi → Décollage → Croisière/MRTT → Descente → ILS",
    ],
    invariants: [
      { id: "A320-1", desc: "Grounding cockpit 3D, FBW et FADEC" },
      { id: "A320-2", desc: "Grounding FMGC, MCDU et ECAM" },
      { id: "A320-3", desc: "Garde stricte anti-éjection / anti-armes F-35" },
      { id: "A320-4", desc: "Grounding opérations sol (pushback & services)" },
      { id: "A320-5", desc: "BFS phases de vol A320 complet" },
    ],
  },
  {
    id: "avoidance-protections-graph",
    title: "15. Systèmes d'Évitement & Protections (GCAS/ACAS, TCAS, α-Floor, SpaceGuard)",
    shortTitle: "Évitement & Prot.",
    metrics: "4 protections · 120 états matrice · 5 invariants",
    mermaid: verifySystemPillar("avoidance-protections-graph").mermaid,
    whatItProves:
      "Auto-GCAS/ACAS (F-35), TCAS TA/RA (TA ONLY en AAR), Alpha-Floor (A320 Normal Law) et SpaceGuard (Vaisseaux + corridor d'amarrage) ne s'activent QUE sur le bon appareil, selon les réglages (f35AutoProtect, tcas, spaceAutoProtect, assistLevel) et jamais dans les phases inhibées.",
    howItWorks:
      "Grounding dans gcas.ts, radar.ts, a320/fbw.ts et spaceguard.ts + exploration exhaustive de la matrice 120 états (3 appareils × 4 niveaux × 2 réglages × 5 phases).",
    properties: [
      "F-35 Auto-GCAS/ACAS inhibé en manuel, loi directe, AAR, approche, train sorti et voltige",
      "TCAS passe automatiquement en TA ONLY pendant l'AAR et l'éloignement du tanker",
      "A320 Alpha-Floor uniquement en Normal Law en vol (> 30 m AGL)",
      "SpaceGuard respecte le corridor d'amarrage (kosCorridor) et n'agit jamais en manuel",
    ],
    invariants: [
      { id: "AVD-1", desc: "Gardes appareil/réglage/phase d'Auto-GCAS & Auto-ACAS (incl. AAR & voltige)" },
      { id: "AVD-2", desc: "Inhibition TCAS TA ONLY pendant AAR (aarTaOnly)" },
      { id: "AVD-3", desc: "Garde A320 Alpha-Floor (Normal Law & hors sol)" },
      { id: "AVD-4", desc: "Gardes SpaceGuard (vaisseau, réglage, kosCorridor)" },
      { id: "AVD-5", desc: "Matrice exhaustive 120 états : 0 activation illégale" },
    ],
  },
];

export interface ProofsSnapshot {
  generatedAt: string;
  ok: boolean;
  totalMs: number;
  proofs: ProofResult[];
  /** the mutation bench's last scores per domain (scripts/mutate.ts — what proves the proofs; PLAN-VERIFICATION-REELLE V4) */
  mutation: MutationScore[];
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
    mutation: suite.mutation,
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

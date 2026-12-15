// The loadings' graph (docs/lore/PLAN-VERIFICATION-CHARGEMENTS.md, VC3): what in the game starts a loading, a shader compile or
// a shader change (a transition), what work it starts (a kernels' key bit, a pipeline, data), what asks for it ahead (an
// anticipation), and what the player is declared to suffer — cold and warm, in four classes. Pure TypeScript, no DOM: verified
// in Bun (verify.ts), grounded against src/ (grounding.ts) and against the sites the syntax tree finds
// (scripts/load-inventory.ts — the CLI, scripts/load-graph.ts, joins them).
//
// The classes are Sam's (15 Dec 2026), from the best to the worst:
//   I  invisible            nothing shows it; a hitch under 100 ms
//   V  visible but playable a provisional state shown (coarse ground, a stand-in, a fade, a pill) or a hitch ≥ 100 ms
//   A  blind                the image frozen ≥ 1 s while the simulation goes on: the controls answer, nothing is seen
//   B  unplayable           the game's inputs held (the entry's veil, the intro, the GPU's recovery)
// A class here is DECLARED, read in the code: what the player sees is observed by the runtime register and the e2e walks
// (VC5–VC7), never by this graph.

export type LoadClass = "I" | "V" | "A" | "B";
export const CLASS_RANK: Readonly<Record<LoadClass, number>> = { I: 0, V: 1, A: 2, B: 3 };

export type LoadInvariantId =
  | "LOAD-0:GRAPH-INTEGRITY"
  | "LOAD-1:INPUTS-HELD-ONLY-WHERE-DECLARED"
  | "LOAD-2:BLIND-ONLY-WHERE-DECLARED"
  | "LOAD-3:KEY-ANTICIPATED"
  | "LOAD-4:NO-LATE-SYNC-PIPELINE"
  | "LOAD-5:WAIT-STATE-EMITTED"
  | "LOAD-6:SETTINGS-LABELLED"
  | "LOAD-7:EVERY-SITE-MAPPED";

/** A place in a source: `anchor` must be found, as written, in `file` (a path from the repository's root). */
export interface CodeAnchor {
  file: string;
  anchor: string;
}

export type WorkFamily = "key" | "pipeline" | "data";

/** A work a transition may start — the map's K (the kernels' key), P (pipelines off the tracer) and D (data, workers) rows. */
export interface LoadWork {
  /** the map's id: K1…K22, P1…P20, D1…D31 */
  id: string;
  family: WorkFamily;
  label: string;
  /** the files of src/ whose sites it owns (each file the syntax tree finds a site in belongs to one work at least) */
  files: readonly string[];
  /** key: the bit as the inventory reads it (scripts/load-inventory.ts keyBit: "512", "FEATURE_TERRAIN_CACHE",
   *  "NEAR_KIND_SHIFT") */
  bits?: readonly string[];
  /** key: the inventory's sites with no bit it owns, by the start of their text ("tuneKey =", "costViewMode =") */
  keySites?: readonly string[];
  /** the loading stages (src/loading.ts ids) it tells the player of */
  stages?: readonly string[];
}

/** Something asked ahead so that a work is done before it is needed. */
export interface Anticipation {
  id: string;
  label: string;
  at: CodeAnchor;
  /** the works it covers */
  covers: readonly string[];
  /** the inventory's `prewarm` sites it owns, by the start of their text ("prewarmNear()", "renderer.departure = …") */
  sites?: readonly string[];
}

/** A transition of the game that may start works, and what the player suffers — declared. */
export interface LoadTransition {
  /** the map's id: T1…T29, T4b */
  id: string;
  label: string;
  /** the function it goes through */
  at: CodeAnchor;
  works: readonly string[];
  /** the anticipations that serve it (none: it asks nothing ahead) */
  ahead: readonly string[];
  /** it raises the entry's veil (src/ui/entry.ts GameEntry.play) */
  veil?: boolean;
  /** B only: what holds the inputs (the veil, the session's holder, a reload) */
  holds?: string;
  cold: LoadClass;
  warm: LoadClass;
  /** a class read with doubt (the map's « ? »): the walks settle it first */
  unsure?: boolean;
  note?: string;
}

/** What the settings do to the loadings (LOAD-6): only the labels other than « none » are listed. */
export interface SettingsLabels {
  /** the settings that change the kernels' key or rebuild a whole module */
  recompile: readonly string[];
  /** the settings that reload data (tiles, maps, scenery) */
  reload: readonly string[];
}

export interface LoadGraph {
  version: string;
  capturedAt: string;
  works: LoadWork[];
  anticipations: Anticipation[];
  transitions: LoadTransition[];
  settings: SettingsLabels;
  /** the files with sites that are no loading of the player's journey (tests' captures, outside pages), and why */
  outOfJourney: readonly { file: string; why: string }[];
}

/** One site the syntax tree found (scripts/load-inventory.ts Site, the fields the graph reads). */
export interface InventorySite {
  kind: "pipeline" | "module" | "key" | "prewarm" | "stage" | "veil" | "worker" | "fetch" | "import";
  file: string;
  line: number;
  within: string;
  atCreation: boolean;
  async?: boolean;
  what: string;
}

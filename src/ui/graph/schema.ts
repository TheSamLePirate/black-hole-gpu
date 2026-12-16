// Formal data model of the UI graph (modes, surfaces, topbar, transitions, keyboard, automation).
// Pure TypeScript, zero DOM dependencies: verified statically in Bun and grounded against src/ by
// scripts/ui-graph.ts. Serves as the living reference before and during the UI overhaul.

import { type BarFamily, Z } from "../layers.ts";

export type TopbarModeId = "ship" | "foot" | "free" | "photo" | "plane" | "drone" | "space" | "airport" | "studio";
export type TitleModeId = "foot" | "plane" | "drone" | "ship" | "airport" | "free" | "space" | "studio";
export type PauseModeId = "foot" | "plane" | "drone" | "ship" | "free" | "airport" | "space" | "studio";
export type ImplicitModeId =
  | "intro"
  | "title"
  | "pause"
  | "settings"
  | "airport"
  | "replay"
  | "studio"
  | "telescope"
  | "bench"
  | "mapview"
  | "offline";

export type AnyModeId = TopbarModeId | TitleModeId | ImplicitModeId;

export type SurfaceKind = "fullscreen" | "modal" | "window" | "drawer" | "popover" | "bar" | "hud" | "overlay" | "wheel" | "embedded";

export type ZTier = "hud" | "chrome" | "panel" | "window" | "popover" | "bar" | "modal" | "screen" | "alert" | "toast" | "tip";

/** (the windows and popovers under the top bar and its menus, under the modals: Sam's M3, ui/layers.ts Z) */
export const Z_TIER_RANGE: Record<ZTier, readonly [number, number]> = {
  hud: [1, 2],
  chrome: [3, 35],
  panel: [4, 38],
  window: [39, Z.windowMax],
  popover: [39, Z.windowMax],
  bar: [Z.bar, Z.barMenu],
  modal: [50, 59],
  screen: [50, 59],
  alert: [60, 69],
  toast: [70, 71],
  tip: [72, 79],
} as const;

export const Z_TIER_RANGE_TARGET: Record<ZTier, readonly [number, number]> = {
  hud: [10, 19],
  chrome: [100, 149],
  panel: [150, 199],
  window: [200, 299],
  popover: [350, 389],
  bar: [390, 399],
  modal: [400, 449],
  screen: [500, 549],
  alert: [600, 699],
  toast: [700, 749],
  tip: [800, 849],
} as const;

export type ResizeKind = "none" | "1-corner" | "toggle" | "5-edge+split" | "8-edge";
export type WindowImpl = "none" | "kit-modal" | "wm" | "obc" | "gis" | "tars" | "flighthud";
export type PersistenceKind = "none" | "store" | "raw-localStorage";
export type EscapeBehavior = "stack" | "mode-pause" | "input-only" | "pty-forward" | "shadowed" | "none" | "n/a";
export type SizePolicy = "fullscreen" | "fixed" | "responsive" | "resizable" | "auto-pill" | "bar";
export type WindowGridPolicy = "wm-grid" | "safe-hud" | "modal-center" | "chrome-anchor" | "fullscreen-layer";

export interface UserControlSpec {
  /** Whether the user can collapse/fold this HUD/panel in place. */
  collapsible: boolean;
  /** Whether the user can hide/toggle this surface (via button, shortcut, or setting). */
  hideable: boolean;
  /** Associated key in src/settings.ts (Paramètres / Labo), or null if none exists. */
  settingKey: string | null;
}

export type HudRailId = "rail-tl" | "rail-tc" | "rail-tr" | "rail-bl" | "rail-bc" | "rail-br";

export interface ScreenLayoutSpec {
  sizePolicy: SizePolicy;
  appearCondition: string;
  windowGrid: WindowGridPolicy;
  /** Unified CSS flex rail preventing geometric overlap in fixed screen zones (UX-2 / INV-9). */
  railId?: HudRailId;
  /** Explicit reactive state dependencies driving visibility/content (INV-15). */
  stateDeps?: readonly string[];
  /** Explicit user-control contract (collapsible / hideable / settingKey — INV-14). */
  userControl?: UserControlSpec;
}
export type ScreenZone =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"
  | "center"
  | "fullscreen"
  | "embedded";

export interface WindowingSpec {
  draggable: boolean;
  resizable: ResizeKind;
  implementation: WindowImpl;
  persistence: PersistenceKind;
  reclampOnResize: boolean;
  bringToFront: boolean;
  gridSnap?: boolean;
}

export interface AutomationBinding {
  /** Path on window.__bh (e.g. "__bh.flight.route"), or null if absent. */
  bh: string | null;
  /** TARS tool / interface key (e.g. "interface.open:route"), or null if absent. */
  tars: string | null;
}

export interface SurfaceSideEffects {
  /** Whether opening this surface pauses/holds the simulation. */
  pausesSim: "always" | "solo-only" | "never";
  /** body.* CSS classes added while this surface is open. */
  bodyClasses?: readonly string[];
}

export interface UiSurface {
  id: string;
  label: string;
  /** Primary source file relative to repo root (verified on disk). */
  file: string;
  /** Exact DOM id, data-testid, or CSS class present in source (verified by grounding). */
  domAnchor: string;
  kind: SurfaceKind;
  screenZone: ScreenZone;
  /** Actual numeric z-index observed in CSS/TS (null if canvas/inherits parent). */
  zIndex: number | null;
  expectedTier: ZTier;
  windowing: WindowingSpec;
  escape: EscapeBehavior;
  /** Topbar/game modes where this surface can appear ("all" = any active game mode). */
  modesAllowed: readonly TopbarModeId[] | "all";
  /** Whether the surface is an interactive tool/dialog/screen expected to be reachable & closeable. */
  userFacing: boolean;
  /** Whether this surface stays permanently mounted as passive HUD/chrome (not opened/closed as a dialog). */
  passiveChrome?: boolean;
  /** Observable runtime side effects (sim pause, body classes). */
  sideEffects?: SurfaceSideEffects;
  /** Automation reachability on __bh and TARS. */
  automation: AutomationBinding;
  /** The surface's own actions by id (§3.2: one business action by the interface, __bh and TARS) — grounded (grounding.ts R1d): the
   *  control `data-testid="<domAnchor>-<id>"` in its file (except "read", a reading with no control), the __bh path's members in
   *  src/automation.ts, the TARS tool's name in src/ai/game-tools.ts. */
  actions?: Readonly<Record<string, AutomationBinding>>;
  /** Optional map engine if this surface hosts a map. */
  mapEngine?: string;
  /** Optional explicit geometry, visibility condition, and window-grid contract (INV-12). */
  layout?: ScreenLayoutSpec;
  /** Optional factual note grounded in code. */
  note?: string;
}

export interface TopbarAction {
  id: string;
  domId: string;
  label: string;
  /** (world, image: the bar's named menus, Monde ▾ and Image ▾ — PLAN-MENU-HAUT MH3, Sam's M2) */
  slot:
    | "left"
    | "modes"
    | "invariant"
    | "status"
    | "ship-modes"
    | "free"
    | "time"
    | "ship-clocks"
    | "ship-acts"
    | "acts"
    | "world"
    | "image"
    | "more";
  /** On the bar only while this holds (the render's chip: a render running, its box closed) — absent from the bar's
   *  resting map (topbar-map), proved by its own e2e (named here). */
  shownWhen?: string;
  /** Modes in which the button is currently shown in #topbar. */
  shownInModes: readonly TopbarModeId[];
  /** Modes in which the action actually makes sense semantically. */
  semanticModes: readonly TopbarModeId[];
  shortcut?: string;
  /** Surface id opened/toggled by this button, if any. */
  opensSurface?: string;
  /** When it opens its surface only under a condition (measured: the click opened nothing otherwise), that condition. */
  opensWhen?: string;
  /** The crafts it shows for, when not every one (measured by tests/e2e/topbar-map.e2e.test.ts: Ranger, F-35, A320). */
  crafts?: readonly ("ranger" | "f35" | "a320")[];
  /** A group of the bar, not an element (its domId a class: the time's group, anchored in every mode). */
  group?: boolean;
  /** A reading, not an action (the ship's clocks): no automation owed (INV-10). */
  readOnly?: boolean;
  prio?: number;
  automation: AutomationBinding;
}

export interface KeyRuleNode {
  id: string;
  key: string;
  file: string;
  phase: "capture" | "bubble";
  stopsPropagation: boolean;
  hasTypingGuard: boolean;
  documentedInKeymap: boolean;
  /** If this handler leaks into another layer or is shadowed by an earlier capture listener. */
  conflict?: {
    kind: "leaks-to-lower-layer" | "shadowed-by-capture" | "missing-typing-guard" | "shortcut-collision";
    withId: string;
    detail: string;
  };
}

export type TransitionTriggerKind = "button" | "shortcut" | "escape" | "wheel" | "auto" | "bh" | "tars";

export interface UiTransition {
  id: string;
  /** Source node id ("boot", "game", a mode id, or a surface id). */
  from: string;
  /** Target node id ("game", a mode id, or a surface id). */
  to: string;
  trigger: string;
  triggerKind: TransitionTriggerKind;
  reversible: boolean;
  /** Where Back/Escape returns, if known. */
  returnTo?: string;
}

export interface ScreenCollision {
  id: string;
  zone: ScreenZone;
  mode: string;
  surfaces: readonly [string, string, ...string[]];
  detail: string;
}

export interface MenuBranch {
  id: string;
  parent: "title" | "pause" | "player-settings" | "lab-panel";
  label: string;
  items: readonly string[];
  /** an item's other ways in (§3.2: the same action by the interface, __bh and TARS), by its id — grounded (grounding.ts R1c) */
  automation?: Readonly<Record<string, AutomationBinding>>;
}

/** The top bar in one of the game's states (V10 lot 6: measured by tests/e2e/topbar-states.e2e.test.ts). */
export interface TopbarStateSpec {
  /** the state, as the e2e names it (play, pause, settings, title, bar-hidden, interface-hidden, telescope, replay, …) */
  state: string;
  /** the bar drawn, or not */
  bar: "shown" | "hidden";
  /** drawn dimmed (a filter: the pause) */
  dimmed?: boolean;
  /** its handle drawn (the bar hidden by its button, or out under a full screen) — and a click reaches it */
  handle?: boolean;
  /** the state's family (Sam's M4, ui/layers.ts barFamily): its rule in style.css */
  family: BarFamily;
  /** its entries a click reaches: all of them, or none (a menu over them) */
  reachable: "all" | "none";
  /** the state cannot be entered from the interface here (why) */
  refused?: string;
  /** what the measure alone does not say (a cover the pointer goes through, a flag left) */
  note?: string;
}

export interface UiGraph {
  version: string;
  capturedAt: string;
  /** The top bar in the game's states (measured, V10 lot 6). */
  topbarStates?: readonly TopbarStateSpec[];
  taxonomies: {
    title: readonly TitleModeId[];
    pause: readonly PauseModeId[];
    topbar: readonly TopbarModeId[];
    implicit: readonly ImplicitModeId[];
  };
  /** All document.body CSS classes used to drive UI visibility/state. */
  bodyFlags: readonly string[];
  /** Complete menu trees (Title sub-screens, Pause drawers, Settings tabs, Labo sections). */
  menus: readonly MenuBranch[];
  surfaces: readonly UiSurface[];
  topbar: readonly TopbarAction[];
  transitions: readonly UiTransition[];
  keyRules: readonly KeyRuleNode[];
  screenCollisions: readonly ScreenCollision[];
  mapEngines: readonly { id: string; file: string; hosts: readonly string[]; exclusiveFeatures: readonly string[] }[];
  wheels: readonly { id: string; file: string; missingSectors: readonly string[] }[];
}

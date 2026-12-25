// The page's layers (PLAN-MENU-HAUT MH1, Sam's decision M3 of 9 Dec 2026): the windows < the top bar and its
// drop-down menus < the modals. One authority: the WindowManager's band, the CSS tokens (style.css :root --z-window-max,
// --z-bar, --z-bar-menu, --z-modal) and the UI graph's tiers (ui/graph/schema.ts) read these numbers; tests/ui-layers.test.ts
// holds the CSS to them.

export const Z = {
  /** the WindowManager's band: a window brought to the front never passes windowMax */
  windowMin: 40,
  windowMax: 47,
  /** the top bar and its handle */
  bar: 48,
  /** the bar's drop-down menus (⋯, the time's menu, the camera's panel): above every window */
  barMenu: 49,
  /** the modals (and the full screens' own layers) */
  modal: 50,
  /** the handle over a full screen (title, replay, studio): TARS reachable there, under the alerts (60) */
  fullHandle: 59,
} as const;

/** The bar's family of states (Sam's decision M4): one rule each, in style.css under body[data-bar-family]. */
export type BarFamily = "play" | "work" | "menu" | "full";

/** Full screens hide the bar and show its handle; menus dim it, inactive; work views keep it active. */
export function barFamily(classes: ReadonlySet<string>, settingsOpen: boolean): BarFamily {
  if (["title-open", "replay", "airport-mode", "studio", "soho-visit"].some((c) => classes.has(c))) return "full";
  if (classes.has("paused") || settingsOpen) return "menu";
  if (classes.has("telescope-open") || classes.has("photo")) return "work";
  return "play";
}

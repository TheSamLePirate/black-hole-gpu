// The top bar (PLAN-MODES-AAA M1): the app's one bar, on screen in every mode — the four modes (F1 ship, F2 on
// foot, F3 the free camera, F4 photo), the mode's own group (the ship's chips, clocks, craft and view; the
// walker's place; the free camera's view), the time (the transport bar), the actions, TARS's orb (always
// there, breathing at rest, moving with what he does) and a button to hide it — a slim handle, TARS in it,
// brings it back. The actions that do not fit the window's width go, the least used first, into a ⋯ menu.

import type { GameMode } from "../game/modes";
import { GAME_MODES } from "../game/modes";
import { t } from "../i18n";
import { store } from "../util/storage";
import { el as h } from "./kit";
import { type BarFamily, barFamily } from "./layers";
import { TarsOrb } from "./tars/orb";

/** The four modes' line icons (24 × 24). */
const MODE_ICONS: Record<GameMode, string> = {
  ship: '<path d="M12 3.5l2.2 6.5 6.3 3.2-6.3 1.6L12 20.5l-2.2-5.7-6.3-1.6 6.3-3.2z"/><circle cx="12" cy="12" r="1.3" class="f"/>',
  foot: '<circle cx="12.5" cy="4.6" r="1.9" class="f"/><path d="M9.5 21l2.2-6.2 2.8 2.4V21M11.7 14.8l.9-5.8 3.4 3 2.5.6M12.6 9L9 10.6 7.6 13.6"/>',
  free: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><path d="M6.2 6.2l1.6 1.6M16.2 16.2l1.6 1.6M17.8 6.2l-1.6 1.6M7.8 16.2l-1.6 1.6" opacity=".6"/>',
  photo:
    '<circle cx="12" cy="12" r="8"/><path d="M12 4l3.2 6.4M20 12l-6.6 1.6M16 18.9l-4.6-5.3M6.8 18.1l2.6-6.4M4.4 9.6l6.6 0.6M13.6 4.2L10.8 10.6" opacity=".85"/>',
};
const MODE_NAMES: Record<GameMode, () => string> = {
  ship: () => t("Ship"),
  foot: () => t("On foot"),
  free: () => t("Free camera"),
  photo: () => t("Photo"),
};
const MODE_TIPS: Record<GameMode, () => string> = {
  ship: () => t("Ship: fly the craft — its HUD, its autopilots, its views (F1)"),
  foot: () => t("On foot: out of the landed craft, or set down on the world under the camera (F2)"),
  free: () => t("Free camera: anywhere in the system — the ship, if one flies, flies on (F3)"),
  photo: () => t("Photo: the view alone — the lens, the exposure, renders and videos (F4)"),
};
/** The bar's own actions' icons (24 × 24, stroked with the text's colour; `f`: filled). */
export const TB_ICONS = {
  /** an eye struck through: the interface hidden (Sam's M7) */
  hideUi: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/><path d="M4 20L20 4"/>',
  gis: '<path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13" opacity=".6"/>',
  place: '<path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/>',
  weather: '<path d="M7 17h10a4 4 0 0 0 .6-7.96A5.5 5.5 0 0 0 7.1 9.6 3.75 3.75 0 0 0 7 17z"/><path d="M9 20l-1 2M13 20l-1 2M17 20l-1 2"/>',
  eclipse: '<circle cx="12" cy="12" r="7.5"/><path d="M14.6 5.2a7.5 7.5 0 0 1 0 13.6A7.5 7.5 0 0 0 14.6 5.2z" class="f"/>',
  sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" class="f"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" class="f"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  mixer: '<path d="M6 3v18M12 3v18M18 3v18" opacity=".5"/><path d="M3.5 15h5M9.5 8h5M15.5 13h5" stroke-width="3"/>',
  atlas: '<path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2z"/><path d="M9 4.5v13M15 6.5v13"/>',
  tripod: '<path d="M12 4.5v5M12 9.5l-6 10M12 9.5l6 10M12 9.5v10"/><rect x="8.5" y="3" width="7" height="4" rx="1" class="f"/>',
  skyEvents:
    '<path d="M4.5 19a7.5 7.5 0 0 1 15 0M7.5 19a4.5 4.5 0 0 1 9 0"/><circle cx="12" cy="19" r="1.1" class="f"/><path d="M17.5 3.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" class="f"/>',
  /** the observatory: a telescope on its tripod, a star */
  observe:
    '<path d="M5 12.5l11-5 1.6 3.4-11 5z"/><path d="M10.5 14.5l-3 6M10.5 14.5l3 6"/><path d="M19 3.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" class="f"/>',
  /** a multiple exposure: three discs stacked along an arc over a horizon */
  multiExposure:
    '<path d="M3.5 19.5h17"/><circle cx="6.5" cy="14.5" r="1.6" class="f"/><circle cx="12" cy="9.5" r="1.6" class="f"/><circle cx="17.5" cy="14.5" r="1.6" class="f"/><path d="M6.5 14.5Q12 4.5 17.5 14.5" stroke-dasharray="1.2 2"/>',
  capture:
    '<path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10.5H4z"/><circle cx="12" cy="13.5" r="3.6"/><circle cx="12" cy="13.5" r="1.2" class="f"/>',
  render: '<rect x="3.5" y="5" width="17" height="12" rx="1.5"/><path d="M8 21h8M12 17v4M9.5 8.5v5l4.5-2.5z"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="1.1" class="f"/>',
  tools: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.6 2.6-2.8-.6-.6-2.8z"/>',
  obc: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 9.5l3 2.5-3 2.5M12 14.5h5"/>',
} as const;
export const MODE_KEYS: Record<GameMode, string> = { ship: "F1", foot: "F2", free: "F3", photo: "F4" };
/** A mode's name, translated (TARS, the toasts, the API). */
export const modeName = (m: GameMode) => MODE_NAMES[m]();

const HIDDEN_KEY = "kerr.topbar.hidden";

/** The bar's named menus (PLAN-MENU-HAUT MH3, Sam's M2): fixed in the skeleton, their entries inside. */
export type TopMenu = "world" | "image";
const MENU_NAMES: Record<TopMenu, () => string> = { world: () => t("World"), image: () => t("Picture") };
const MENU_TIPS: Record<TopMenu, () => string> = {
  world: () => t("The world: the place, the weather, the eclipses, the sky, the atlas, the scenes, the GIS"),
  image: () => t("The picture: capture, render, multiple exposure, observatory, tripod, the interface hidden"),
};
const MENU_ICONS: Record<TopMenu, string> = {
  world:
    '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.3 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.3-3.8-8.5s1.2-6.1 3.8-8.5z"/>',
  image: '<rect x="3.5" y="6" width="17" height="13" rx="2"/><circle cx="12" cy="12.5" r="3.4"/><path d="M8.5 6l1.4-2.2h4.2L15.5 6"/>',
};

/** An action of the bar: an icon button (or a button already on the page, adopted with its id). */
export interface TopBarAction {
  id: string;
  label: string;
  /** an icon's inner SVG (24 × 24), or the button itself (the page's, its listeners kept) */
  icon?: string;
  button?: HTMLButtonElement;
  key?: string;
  /** its tooltip (else its label): a page's button's own, in English, replaced */
  tip?: string;
  run?: () => void;
  /** how readily it goes into the ⋯ menu when the bar is too wide: 0 never, 1 … 9 (9 first) */
  prio: number;
  /** (Sam's M8, PLAN-MENU-HAUT MH5) its `prio` on a touch screen, when it differs: a fixed piece of the skeleton that
   *  a phone's one row cannot hold (the sound: the phone's own buttons; the keyboard's help) */
  narrowPrio?: number;
  /** UX-1 (INV-13): always kept in the ⋯ "More / Tools" menu so the main bar stays ≤ 14 items */
  secondary?: boolean;
  /** the modes it shows in (all when absent) */
  modes?: GameMode[];
  testid?: string;
  /** (Sam's M2) in one of the bar's named menus — Monde ▾, Image ▾ —, never on the bar itself */
  menu?: TopMenu;
  /** (Sam's M6) whether it can serve now: when not, it is not in its menu (the skeleton itself never moves) */
  available?: () => boolean;
}

/**
 * Which items go into the ⋯ menu so that the bar fits: the highest `prio` first (0: never), among equals the
 * last one; `more` is the ⋯ button's width, counted once anything goes. Pure (tests/topbar.test.ts).
 */
export function overflowed(fixed: number, items: { w: number; prio: number }[], max: number, more: number): boolean[] {
  const out = items.map(() => false);
  let width = fixed + items.reduce((a, i) => a + i.w, 0);
  const order = items
    .map((it, i) => ({ ...it, i }))
    .filter((it) => it.prio > 0)
    .sort((a, b) => b.prio - a.prio || b.i - a.i);
  let any = false;
  for (const it of order) {
    if (width + (any ? more : 0) <= max) break;
    out[it.i] = true;
    width -= it.w;
    any = true;
  }
  return out;
}

/** Whether something of `el` is drawn: a button or a leaf with a width (a wrapper's own padding is not content). */
function drawn(el: Element): boolean {
  if (el.getBoundingClientRect().width === 0) return false;
  if (el.tagName === "BUTTON" || !el.children.length) return true;
  for (const c of el.children) if (drawn(c)) return true;
  return false;
}

/**
 * A piece of a mode's own group on the bar (the flight HUD's clocks, the craft and the views): it stays on the bar
 * while the window has room, and goes into the ⋯ menu when not, by its `prio` like an action. Its `control` is what
 * the menu's item clicks; without one the item only reads, with the `value` the bar shows (a clock's reading).
 */
export interface BarPiece {
  id: string;
  el: HTMLElement;
  label: string;
  prio: number;
  key?: string;
  control?: HTMLElement;
  value?: HTMLElement;
}

/** An item of the bar: an action or a piece, what the ⋯ menu shows of it. */
interface BarItem {
  id: string;
  el: HTMLElement;
  label: string;
  prio: number;
  narrowPrio?: number;
  secondary?: boolean;
  key?: string;
  modes?: GameMode[];
  control?: HTMLElement;
  value?: HTMLElement;
  menu?: TopMenu;
  available?: () => boolean;
}

export interface TopBarDeps {
  /** a tab clicked: the host changes the mode (or says why not) */
  setMode(m: GameMode): void;
  /** TARS's emblem clicked: his console */
  tars(): void;
}

const svg = (body: string, cls = "tb-ic") => {
  const s = h("span", cls);
  s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  return s;
};

export class TopBar {
  readonly el = h("header", "tb");
  /** the ship's groups (the flight HUD's chips, clocks, craft and views) */
  readonly shipModes = h("div", "tb-group tb-ship tb-ship-modes");
  readonly shipClocks = h("div", "tb-group tb-ship tb-ship-clocks");
  readonly shipActs = h("div", "tb-group tb-ship tb-ship-acts");
  /** the free camera's group (GIS button in free mode) */
  readonly freeSlot = h("div", "tb-group tb-free");
  /** permanent invariant slot (Heure + Caméra, always anchored in the exact same position in every mode — Lot L4) */
  readonly invariantSlot = h("div", "tb-group tb-invariant");
  /** the time: the transport bar */
  readonly time = h("div", "tb-group tb-time");
  /** what runs on behind the game, in the skeleton (PLAN-MENU-HAUT MH2, Sam's M5): the offline render's chip */
  readonly statusSlot = h("div", "tb-group tb-status");
  readonly orb = new TarsOrb(24);
  private handleOrb = new TarsOrb(16);
  private tabs = new Map<GameMode, HTMLButtonElement>();
  private context = h("div", "tb-group tb-context");
  private ctxTitle = h("b");
  private ctxSub = h("span");
  private acts = h("div", "tb-group tb-acts");
  private items: BarItem[] = [];
  /** the ⋯ menu's live values (a clock's reading), refreshed with the fit */
  private liveValues: (() => void)[] = [];
  private more = h("button", "tb-btn tb-more") as HTMLButtonElement;
  private menu = h("div", "tb-menu");
  /** the named menus' buttons (Monde ▾, Image ▾), and the one the drop-down shows now */
  private menuBtns = new Map<TopMenu, HTMLButtonElement>();
  private menuFor: TopMenu | "more" = "more";
  private handle = h("button", "tb-handle") as HTMLButtonElement;
  private tarsBtn = h("button", "tb-tars") as HTMLButtonElement;
  private hideBtn = h("button", "tb-btn tb-hide") as HTMLButtonElement;
  /** pushes the actions to the bar's right end: what changes width in the middle no longer moves them */
  private spacer = h("div", "tb-spacer");
  /** the bar's width, only ever grown while its layout stays the same (its signature): the actions and the tabs
   *  stay where they are when a clock's or a chip's text changes width — a real click lands where it was aimed */
  private holdW = 0;
  private fitAt = 0;
  /** which items are hidden by their mode or craft, as a hash: a change refits at once */
  private hidSig = 0;
  private lastFit = "";
  /** something on the bar changed size since the last fit (its groups observed): measured again */
  private dirty = true;
  /** the bar's bottom as published in --tb-bottom (the panels under it are placed from it) */
  private bottom = -1;
  mode: GameMode = "free";
  hidden = false;
  /** the family of the game's state (Sam's M4, ui/layers.ts): published as body[data-bar-family], style.css's rules */
  family: BarFamily = "play";

  constructor(d: TopBarDeps) {
    this.el.id = "topbar";
    this.el.setAttribute("role", "toolbar");
    this.el.setAttribute("aria-label", t("The game's bar"));
    this.el.dataset.testid = "topbar";
    // TARS: his orb, always there (breathing at rest)
    this.tarsBtn.type = "button";
    this.tarsBtn.append(this.orb.el, h("span", "tb-tars-name", "TARS"));
    this.tarsBtn.dataset.tip = t("TARS: ask him anything, or ask him to do it (F6: tap to write, hold to speak)");
    this.tarsBtn.dataset.testid = "topbar-tars";
    this.tarsBtn.onclick = () => d.tars();
    // the modes
    const tabs = h("div", "tb-group tb-modes");
    tabs.setAttribute("role", "tablist");
    for (const m of GAME_MODES) {
      const b = h("button", "tb-tab") as HTMLButtonElement;
      b.type = "button";
      b.setAttribute("role", "tab");
      b.dataset.mode = m;
      b.dataset.testid = `mode-${m}`;
      b.dataset.tip = MODE_TIPS[m]();
      b.dataset.key = MODE_KEYS[m];
      // (the photo tab keeps the old toolbar button's id: the links and the tests that open the photo mode)
      if (m === "photo") b.id = "btn-photo";
      b.append(svg(MODE_ICONS[m]), h("span", "tb-tab-name", MODE_NAMES[m]()));
      b.onclick = () => d.setMode(m);
      this.tabs.set(m, b);
      tabs.append(b);
    }
    this.context.append(this.ctxTitle, this.ctxSub);
    this.context.dataset.testid = "topbar-context";
    // the ⋯ menu: the actions that do not fit
    this.more.type = "button";
    this.more.append(
      svg(
        '<circle cx="5" cy="12" r="1.6" class="f"/><circle cx="12" cy="12" r="1.6" class="f"/><circle cx="19" cy="12" r="1.6" class="f"/>',
      ),
    );
    this.more.dataset.tip = t("More");
    this.more.dataset.testid = "topbar-more";
    this.more.onclick = () => this.toggleMenu();
    this.menu.hidden = true;
    this.menu.setAttribute("role", "menu");
    addEventListener("pointerdown", (e) => {
      const t = e.target as Node;
      if (this.menu.hidden || this.menu.contains(t) || this.more.contains(t)) return;
      for (const b of this.menuBtns.values()) if (b.contains(t)) return;
      this.menu.hidden = true;
    });
    // the named menus (Sam's M2): always there, in the same place, their entries inside
    const menus = h("div", "tb-group tb-menus");
    for (const m of ["world", "image"] as const) {
      const b = h("button", "tb-btn tb-menubtn") as HTMLButtonElement;
      b.type = "button";
      b.dataset.testid = `topbar-menu-${m}`;
      b.dataset.tip = MENU_TIPS[m]();
      b.setAttribute("aria-haspopup", "menu");
      b.append(svg(MENU_ICONS[m]), h("span", "tb-tab-name", MENU_NAMES[m]()), h("span", "tb-caret", "▾"));
      b.onclick = () => this.toggleMenu(m);
      this.menuBtns.set(m, b);
      menus.append(b);
    }
    // hide, and the handle that brings it back (TARS still in it)
    this.hideBtn.type = "button";
    this.hideBtn.append(svg('<path d="M7 14l5-5 5 5"/>'));
    this.hideBtn.dataset.tip = t("Hide the bar (the handle at the top brings it back)");
    this.hideBtn.dataset.testid = "topbar-hide";
    this.hideBtn.onclick = () => this.hide(true);
    this.handle.type = "button";
    this.handle.append(this.handleOrb.el, svg('<path d="M7 10l5 5 5-5"/>'));
    this.handle.dataset.tip = t("Show the bar");
    this.handle.dataset.testid = "topbar-handle";
    // (over a full screen the handle is TARS's alone — the bar comes back with the game —; else it brings the bar back)
    this.handle.onclick = () => (this.family === "full" ? d.tars() : this.hide(false));
    this.el.append(
      this.tarsBtn,
      tabs,
      this.time,
      this.invariantSlot,
      this.statusSlot,
      this.shipModes,
      this.freeSlot,
      this.context,
      this.shipClocks,
      this.spacer,
      this.shipActs,
      menus,
      this.acts,
      this.more,
      this.hideBtn,
    );
    document.body.append(this.el, this.handle, this.menu);
    document.body.classList.add("has-topbar");
    this.hide(store.get(HIDDEN_KEY) === "1", false);
    // (the state's family follows the page's own marks: the body's classes, the settings' dialog appended to it)
    this.syncFamily();
    if (typeof MutationObserver !== "undefined")
      new MutationObserver(() => this.syncFamily()).observe(document.body, {
        attributes: true,
        attributeFilter: ["class"],
        childList: true,
      });
    this.setMode("free");
    addEventListener("resize", () => {
      this.holdW = 0;
      this.fit(true);
    });
    // (measured again only when something on it changed size — a chip's text, a clock, a mode's group —, not
    // twice a second for nothing: each measure forces up to three layouts)
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        this.dirty = true;
      });
      ro.observe(this.el);
      for (const g of this.el.children) ro.observe(g);
    }
  }

  /** The orbs in TARS's state (his console mirrors his to them). */
  get orbs() {
    return [this.orb, this.handleOrb];
  }

  /** An action on the bar; a button of the page is moved in with its id and listeners. */
  add(a: TopBarAction) {
    let b = a.button;
    if (!b) {
      b = h("button") as HTMLButtonElement;
      b.type = "button";
      b.id = a.id;
      b.append(svg(a.icon ?? ""));
      if (a.run) b.onclick = a.run;
    }
    b.classList.add("tb-btn", "tb-act");
    b.dataset.tip = a.tip ?? a.label;
    if (a.key) b.dataset.key = a.key;
    if (a.testid) b.dataset.testid = a.testid;
    b.setAttribute("aria-label", a.label);
    // (in a named menu: never on the bar — tb-over, the menu that holds it named for the tests' real clicks)
    if (a.menu) b.classList.add("tb-over", "tb-in-menu"), (b.dataset.inMenu = `topbar-menu-${a.menu}`);
    this.items.push({
      id: a.id,
      el: b,
      label: a.label,
      prio: a.prio,
      narrowPrio: a.narrowPrio,
      secondary: a.secondary,
      key: a.key,
      modes: a.modes,
      control: b,
      menu: a.menu,
      available: a.available,
    });
    this.acts.append(b);
    this.fit(true);
    return b;
  }

  /** The mode's pieces that may go into the ⋯ menu when narrow (in the ship mode: the flight HUD's). */
  overflowable(pieces: BarPiece[]) {
    for (const p of pieces) {
      p.el.id = p.id;
      this.items.push({
        id: p.id,
        el: p.el,
        label: p.label,
        prio: p.prio,
        key: p.key,
        modes: ["ship"],
        control: p.control,
        value: p.value,
      });
    }
    this.fit(true);
  }

  /** A piece of a group always on the bar (the time's: the date, the live recording) that stays fixed on a computer and
   *  that a phone's one row may send into ⋯ (Sam's M8, MH5): there, its label in the menu, a click there its click. */
  yieldOnPhone(p: { id: string; el: HTMLElement; label: string; narrowPrio: number }) {
    this.items.push({ id: p.id, el: p.el, label: p.label, prio: 0, narrowPrio: p.narrowPrio, control: p.el });
    this.fit(true);
  }

  /** An action's icon changed (the sound's: on, muted), and whether it is lit. */
  setIcon(id: string, icon: string, off = false) {
    const it = this.items.find((i) => i.id === id);
    if (!it || it.el.dataset.icon === icon) return;
    it.el.dataset.icon = icon;
    it.el.classList.toggle("off", off);
    it.el.replaceChildren(svg(icon));
  }

  /** The mode shown: its tab lit, its groups. */
  setMode(m: GameMode) {
    this.mode = m;
    this.el.dataset.mode = m;
    document.body.dataset.mode = m;
    // Always close the overflow menu and reset held width when switching modes so stale
    // mode items or widths never linger across mode transitions (INV-8).
    this.menu.hidden = true;
    this.holdW = 0;
    for (const [k, b] of this.tabs) {
      b.classList.toggle("on", k === m);
      b.setAttribute("aria-selected", String(k === m));
    }
    for (const it of this.items) it.el.classList.toggle("tb-off", !!it.modes && !it.modes.includes(m));
    this.fit(true);
  }

  /** The mode's line (on foot: the world and the place; the photo mode: what it does). Empty: none. */
  setContext(title: string, sub = "") {
    if (this.ctxTitle.textContent !== title) this.ctxTitle.textContent = title;
    if (this.ctxSub.textContent !== sub) this.ctxSub.textContent = sub;
    this.context.classList.toggle("empty", !title);
  }

  /** No craft in the scene: the Ship tab says what it does there, its name in full — « Take a craft ». */
  setTake(on: boolean) {
    const b = this.tabs.get("ship")!;
    if (b.classList.contains("tb-take") === on) return;
    b.classList.toggle("tb-take", on);
    b.querySelector(".tb-tab-name")!.textContent = on ? t("Take a craft") : MODE_NAMES.ship();
  }

  /** A tab's state: refused now (dimmed, the reason in its tip). */
  setAvailable(m: GameMode, why: string | null) {
    const b = this.tabs.get(m);
    if (!b) return;
    b.classList.toggle("tb-na", !!why);
    const own = b.classList.contains("tb-take") ? t("Take a craft here, where the camera is, and fly it (F1)") : MODE_TIPS[m]();
    const tip = why ? `${own} — ${why}` : own;
    if (b.dataset.tip !== tip) b.dataset.tip = tip;
  }

  /** The state's family now (M4): a full screen hides the bar and shows its handle (TARS's), a menu dims the bar and
   *  takes its clicks, a work view keeps it — style.css, body[data-bar-family]. */
  private syncFamily() {
    const b = document.body;
    const f = barFamily(new Set(b.classList), !!b.querySelector(":scope > .pls-root"));
    if (f === this.family && b.dataset.barFamily === f) return;
    const wasFull = this.family === "full";
    this.family = f;
    b.dataset.barFamily = f;
    this.menu.hidden = true;
    this.handle.dataset.tip = f === "full" ? t("TARS (the bar comes back with the game)") : t("Show the bar");
    // (back from a full screen: measured again at once, its entries where they belong)
    if (wasFull && !this.hidden) this.fit(true);
  }

  /** Hidden: the handle alone (TARS in it); remembered. */
  hide(on: boolean, save = true) {
    this.hidden = on;
    this.el.hidden = on;
    this.handle.hidden = !on;
    this.menu.hidden = true;
    document.body.classList.toggle("topbar-hidden", on);
    if (save) store.set(HIDDEN_KEY, on ? "1" : "0");
    if (!on) this.fit(true);
    else this.publishBottom();
  }

  /** The bar's bottom (hidden: the handle's) in --tb-bottom on the page's root: the panels under the bar are
   *  placed from it (style.css), so a bar wrapped on two or three rows no longer covers them. (offsetTop: the
   *  bar's own place, not its entrance animation's) */
  private publishBottom() {
    const e = this.hidden ? this.handle : this.el;
    const b = Math.ceil(e.offsetTop + e.offsetHeight);
    if (b === this.bottom) return;
    this.bottom = b;
    document.documentElement.style.setProperty("--tb-bottom", `${b}px`);
  }

  /** The actions that fit shown, the rest in the ⋯ menu (measured now, or — called every frame — at most twice a
   *  second when something on the bar changed size, and every few seconds anyway: an action in ⋯ whose content
   *  shrank resizes nothing on the bar). */
  fit(now = false) {
    const at = performance.now();
    if (this.hidden || this.family === "full") return;
    // (a piece shown or hidden by its craft — an aircraft's chips, a spacecraft's clocks — refits now: a group left vacant
    //  would otherwise stay out of the bar until the next periodic fit, up to 3 s — MH5)
    let hid = 0;
    for (let i = 0; i < this.items.length; i++) if (this.items[i]!.el.hidden) hid = (hid * 31 + i + 1) | 0;
    if (hid !== this.hidSig) (this.hidSig = hid), (now = true);
    if (!now && at - this.fitAt < (this.dirty ? 500 : 3000)) return;
    this.fitAt = at;
    this.dirty = false;
    // (a piece its craft does not show — a spacecraft's clocks on an aircraft, MH4 — is neither on the bar nor in ⋯)
    for (const { el } of this.items) if (el.hidden) el.classList.remove("tb-over");
    const shown = this.items.filter(({ el, secondary, menu }) => !el.classList.contains("tb-off") && !el.hidden && !secondary && !menu);
    const secondaryShown = this.items.filter(({ el, secondary, menu }) => !el.classList.contains("tb-off") && !!secondary && !menu);
    for (const { el } of secondaryShown) el.classList.add("tb-over");
    // (measured at its own width: the held one would read as content; every group back, to be measured)
    this.el.style.minWidth = "";
    for (const g of this.el.querySelectorAll<HTMLElement>(".tb-vacant")) g.classList.remove("tb-vacant");
    // (what yields, in turn, until the bar fits the window: the actions and the mode's least used pieces into ⋯;
    // then the names shortened — tb-compact —; then the groups on rows of their own — tb-wrap. Measured, not
    // guessed from the width: a mode's groups, a scene's chips and the language change what fits)
    this.el.classList.remove("tb-compact", "tb-wrap");
    let r = this.layout(shown);
    if (!r.fits) {
      this.el.classList.add("tb-compact");
      r = this.layout(shown);
    }
    // (a touch screen: one row always — Sam's M8, PLAN-MENU-HAUT MH5 —; what does not fit stays in ⋯)
    if (!r.fits && !document.body.classList.contains("mobile")) {
      this.el.classList.add("tb-wrap");
      r = this.layout(shown);
    }
    const over = r.over;
    shown.forEach(({ el }, i) => el.classList.toggle("tb-over", over[i]!));
    // (a group whose pieces all went into ⋯ leaves no padding nor separator behind: a phone's row has no room — M8)
    for (const g of this.el.querySelectorAll<HTMLElement>(":scope > .tb-group")) g.classList.toggle("tb-vacant", !drawn(g));
    this.more.hidden = !over.some(Boolean) && secondaryShown.length === 0;
    const sig = over.join() + this.el.className + this.mode;
    if (sig !== this.lastFit) {
      this.lastFit = sig;
      this.holdW = 0;
      if (!this.menu.hidden) this.fillMenu();
    }
    // (wrapped, the rows are centred on their own: nothing held)
    if (!this.el.classList.contains("tb-wrap")) {
      this.holdW = Math.min(innerWidth - 16, Math.max(this.holdW, this.el.getBoundingClientRect().width));
      this.el.style.minWidth = `${Math.ceil(this.holdW)}px`;
    } else this.holdW = 0;
    this.publishBottom();
    if (!this.menu.hidden) for (const live of this.liveValues) live();
  }

  /** Which of the items go into ⋯ for the bar as it is styled now, and whether it then fits. */
  private layout(shown: BarItem[]): { over: boolean[]; fits: boolean } {
    for (const { el } of shown) el.classList.remove("tb-over");
    this.more.hidden = false;
    // (the content's own width: the bar's box is capped at the window's)
    const W = Math.max(this.el.getBoundingClientRect().width, this.el.scrollWidth);
    const max = innerWidth - 16;
    const widths = shown.map(({ el }) => el.getBoundingClientRect().width + 2);
    // (wrapped — tb-wrap, or upright on a touch screen —, each group on its row: the actions' row alone must fit,
    // with ⋯ and the hide button; the mode's pieces keep their own rows)
    const wrap = getComputedStyle(this.el).flexWrap === "wrap";
    const moreW = this.more.getBoundingClientRect().width;
    const fixed = wrap ? this.hideBtn.getBoundingClientRect().width + 24 : W - widths.reduce((a, w) => a + w, 0) - moreW;
    const touch = document.body.classList.contains("mobile");
    const items = shown.map(({ prio, narrowPrio, el }, i) =>
      wrap && !el.classList.contains("tb-btn") ? { w: 0, prio: 0 } : { w: widths[i]!, prio: touch ? (narrowPrio ?? prio) : prio },
    );
    const over = overflowed(fixed, items, max, 36);
    const left = fixed + items.reduce((a, it, i) => a + (over[i] ? 0 : it.w), 0) + (over.some(Boolean) ? 36 : 0);
    return { over, fits: wrap || left <= max };
  }

  /** The drop-down: ⋯'s (what does not fit, the secondary actions) or a named menu's; a second click closes it. */
  private toggleMenu(which: TopMenu | "more" = "more") {
    if (!this.menu.hidden && this.menuFor === which) return void (this.menu.hidden = true);
    this.menuFor = which;
    this.menu.dataset.for = which;
    this.menu.hidden = false;
    this.fillMenu();
    const r = (which === "more" ? this.more : this.menuBtns.get(which)!).getBoundingClientRect();
    this.menu.style.top = `${Math.round(r.bottom + 8)}px`;
    this.menu.style.left = `${Math.round(Math.max(8, Math.min(innerWidth - 248, r.right - 240)))}px`;
  }

  private fillMenu() {
    this.menu.replaceChildren();
    this.liveValues = [];
    const which = this.menuFor;
    for (const it of this.items) {
      if (!it.el.classList.contains("tb-over") || it.el.classList.contains("tb-off") || it.el.hidden) continue;
      // (⋯ holds what is in no named menu; a named menu its own entries — those that can serve now: Sam's M6)
      if ((it.menu ?? "more") !== which) continue;
      if (it.available && !it.available()) continue;
      const i = h("button", "tb-mi") as HTMLButtonElement;
      i.type = "button";
      i.setAttribute("role", "menuitem");
      i.dataset.action = it.id;
      const ic = it.el.querySelector("svg")?.cloneNode(true);
      const box = h("span", "tb-ic");
      if (ic) box.append(ic);
      const name = h("span", "tb-mi-name", it.label);
      i.append(box, name, h("kbd", "", it.key ?? ""));
      if (it.value) {
        // (a reading: shown beside the label, as the bar shows it, and read only)
        const v = h("b", "tb-mi-value");
        i.append(v);
        const value = it.value;
        this.liveValues.push(() => {
          if (v.textContent !== value.textContent) v.textContent = value.textContent;
        });
      }
      if (it.control) {
        const control = it.control;
        i.onclick = () => {
          this.menu.hidden = true;
          control.click();
        };
      } else i.disabled = true;
      this.menu.append(i);
    }
    // (a named menu with nothing to offer in this mode and this state: it says so, it does not vanish — the skeleton holds)
    if (which !== "more" && !this.menu.children.length) this.menu.append(h("div", "tb-mi-empty", t("Nothing here in this mode")));
  }
}

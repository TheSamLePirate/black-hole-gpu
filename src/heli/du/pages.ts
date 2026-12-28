// The H145's displays' own state (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): each one's page, its range, its brightness, its options, and what
// its bezel's keys do now — drawn beside them (index.ts), pressed (src/heli/deckgame.ts). The two touch navigators' pages the same. Pure.

export const PAGES = ["FND", "NAVD", "VMS", "DMAP", "OBC"] as const;
export type Page = (typeof PAGES)[number];
export interface Mfd {
  on: boolean;
  page: Page;
  /** the map's range [km across its half] — its heading or north up —, what it shows */
  range: number;
  north: boolean;
  terrain: boolean;
  traffic: boolean;
  fields: boolean;
  /** 0.2 … 1 */
  bright: number;
}
export const RANGES = [2, 4, 8, 15, 30, 60] as const;
const mfd = (page: Page): Mfd => ({ on: true, page, range: 8, north: false, terrain: true, traffic: true, fields: true, bright: 1 });
/** a navigator's: its map, its flight plan, its radio */
export const NAV_PAGES = ["MAP", "PLAN", "COM"] as const;
export interface Gtn {
  /** (the EC130's own has one more: the Linux on-board computer's) */
  page: (typeof NAV_PAGES)[number] | "OBC";
  range: number;
  /** its frequencies [MHz], active and standby */
  com: [number, number];
  nav: [number, number];
}
export interface HeliPages {
  mfd: [Mfd, Mfd, Mfd];
  gtn: [Gtn, Gtn];
}
/** the pilot's own the flight page, the middle one the vehicle's, the copilot's the map */
export const freshPages = (): HeliPages => ({
  mfd: [mfd("FND"), mfd("VMS"), mfd("NAVD")],
  gtn: [
    { page: "MAP", range: 8, com: [118.1, 121.5], nav: [110.3, 113.0] },
    { page: "PLAN", range: 15, com: [123.5, 130.0], nav: [109.9, 115.4] },
  ],
});

/** what a key asks of the game (deckgame.ts) */
export type KeyAsk = "std" | "baro+" | "baro-" | "mode" | "ap" | "hover" | "plan" | "takeoff" | "land" | ObcKey | null;
/** … of the Linux on-board computer (docs/PLAN-LINUX-OBC.md, lot OBC-24): started, its console of the craft, its picture */
export type ObcKey = "obc:boot" | "obc:tui" | "obc:fb";
export interface Key {
  /** its label, its lit state */
  text: string;
  on?: boolean;
  do(m: Mfd): KeyAsk | void;
}
const page = (p: Page, m: Mfd): Key => ({
  text: p,
  on: m.page === p,
  do: (x) => {
    x.page = p;
    return p === "OBC" ? "obc:boot" : null;
  },
});
const ranged = (d: 1 | -1): Key => ({ text: d > 0 ? "RNG +" : "RNG -", do: (m) => void (m.range = rangeStep(m.range, d)) });
const flag = (text: string, k: "north" | "terrain" | "traffic" | "fields", m: Mfd): Key => ({
  text,
  on: m[k],
  do: (x) => void (x[k] = !x[k]),
});
const ask = (text: string, a: Exclude<KeyAsk, null>): Key => ({ text, do: () => a });
export function rangeStep(r: number, d: number): number {
  const k = RANGES.indexOf(r as 2);
  return RANGES[Math.min(Math.max((k < 0 ? 2 : k) + d, 0), RANGES.length - 1)]!;
}
/** The keys of a display as its page has them: by their name on the bezel (T1 … T6 over it, L and R beside, B under). */
export function keysOf(m: Mfd): Record<string, Key> {
  const K: Record<string, Key> = Object.fromEntries(PAGES.map((p, k) => [`T${k + 1}`, page(p, m)]));
  if (m.page === "FND") {
    Object.assign(K, { R1: ask("STD", "std"), R2: ask("BARO +", "baro+"), R3: ask("BARO -", "baro-") });
    Object.assign(K, {
      B1: ask("MODE", "mode"),
      B2: ask("AP", "ap"),
      B3: ask("T/O", "takeoff"),
      B4: ask("HOV", "hover"),
      B5: ask("LAND", "land"),
    });
    K.B6 = ask("FPLN", "plan");
  } else if (m.page === "OBC") {
    Object.assign(K, { B1: ask("ORDERS", "obc:tui"), B3: ask("PICTURE", "obc:fb") });
  } else if (m.page !== "VMS") {
    Object.assign(K, { L1: ranged(1), L2: ranged(-1), L3: flag("N UP", "north", m) });
    Object.assign(K, { R1: flag("TERR", "terrain", m), R2: flag("TFC", "traffic", m), R3: flag("APT", "fields", m) });
  }
  return K;
}
/** A key pressed: what it asks of the game; false: nothing is on that key now. */
export function pressKey(m: Mfd, key: string): KeyAsk | false {
  if (key === "PWR") {
    m.on = !m.on;
    return null;
  }
  if (!m.on) return false;
  if (key === "BRT" || key === "LUM") {
    m.bright = key === "BRT" ? Math.min(m.bright + 0.1, 1) : Math.max(m.bright - 0.1, 0.2);
    return null;
  }
  // (its contrast: the full one, a night's)
  if (key === "CTRS") {
    m.bright = m.bright > 0.6 ? 0.5 : 1;
    return null;
  }
  const k = keysOf(m)[key];
  return k ? (k.do(m) ?? null) : false;
}

/** A navigator touched at u, v (0 … 1, from its upper left): its lower bar its pages, its map's sides its range, its radio's its numbers. */
export function touchGtn(g: Gtn, u: number, v: number): "swap" | "plan" | "page" | "range" | null {
  if (v > 0.87) {
    g.page = NAV_PAGES[Math.min(Math.floor(u * NAV_PAGES.length), NAV_PAGES.length - 1)]!;
    return "page";
  }
  if (g.page === "MAP" && u > 0.82) {
    if (v > 0.3 && v < 0.6) {
      g.range = rangeStep(g.range, v < 0.45 ? 1 : -1);
      return "range";
    }
  }
  if (g.page === "PLAN" && v > 0.72) return "plan";
  if (g.page === "COM") {
    if (v < 0.42) swap(g.com);
    else if (v < 0.8) swap(g.nav);
    return "swap";
  }
  return null;
}
export const swap = (f: [number, number]) => void f.reverse();
/** Its standby frequency tuned: whole megahertz, or the 25 kHz steps. */
export function tune(g: Gtn, mhz: number, khz: number) {
  const whole = Math.floor(g.com[1] + 1e-6);
  const steps = Math.round((g.com[1] - whole) / 0.025);
  const w = 118 + ((((whole - 118 + mhz) % 19) + 19) % 19);
  g.com[1] = Math.round((w + ((((steps + khz) % 40) + 40) % 40) * 0.025) * 1000) / 1000;
}

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import type { Pcd, PcdData, PcdPage } from "../../src/f35/pcd";
import { PCD_H, PCD_W } from "../../src/f35/pcd-size";
import { type ExploreAction, explore } from "./explorer";

// The F-35's panoramic display explored on its REAL code (docs/PLAN-VERIFICATION-REELLE.md, lot V10 — the avionics pillar's
// F35-1/F35-2 counted page names and `page === "X"` strings in pcd.ts, its F35-5 a hand-written BFS of six named states): the
// pages shown in a portal in every order, each one's keys pressed (TARS's and the crew's `press`, the same act as a touch), the
// side shown as one portal or two, the wheel on the portal. Judged:
//   PCD-KEYS — a key the display lists as active never throws when pressed (TARS and the crew press by the list);
//   PCD-PAGES — every page of PCD_PAGES is shown (none listed that cannot be reached);
//   PCD-HEAD-EXIT — whenever the EOTS is on the head (the gaze, the helmet), the EOTS page offers the keys that let it go, and
//   pressing them does (the page's own exit — the pill, Escape: main.ts CAM-10 — stays a textual guard);
//   PCD-REDRAW — (9 Dec 2026, the mutation bench's pcd domain: 1 of 12 mutants seen before) a portal whose page, half or menu
//   changes, or that shows a page whose key was pressed, is drawn at once (forced) and its change flashed (lastChange) — else
//   the display shows the old page until its period;
//   PCD-MENU — a page shown closes the pages' menu; PCD-OBC — the OBC page shown with the computer off boots it (the VM stood
//   in: the call is what is judged); PCD-ATK — an ATK layer pressed by its name (TARS: « hide the roads ») turns it over.

setDefaultTimeout(600_000);
const D = Math.PI / 180;

// (the canvas stood in — anything asked answers; another file's stand-in given back after — as tests/pcd.test.ts)
const before = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
afterAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = before;
});
let PcdC: typeof Pcd;
let PAGES: readonly PcdPage[];
// (the OBC's boot stood in — the real one starts a Linux VM in a Web Worker —: counted)
let boots = 0;
let obcOff: () => boolean = () => true;
let unboot = () => {};
afterAll(() => unboot());
beforeAll(async () => {
  const { obc } = await import("../../src/obc/runtime");
  const real = obc.boot;
  obc.boot = (async () => {
    boots++;
    return obc.status();
  }) as typeof obc.boot;
  unboot = () => void (obc.boot = real);
  obcOff = () => obc.status().phase === "off";
  const any: unknown = new Proxy(() => {}, {
    get: (_t, k) => (k === "width" ? 10 : k === "data" ? new Uint8ClampedArray(64 * 64 * 4) : k === Symbol.toPrimitive ? undefined : any),
    apply: () => any,
  });
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : any),
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    getContext() {
      return ctx;
    }
  };
  ({ Pcd: PcdC, PCD_PAGES: PAGES } = await import("../../src/f35/pcd"));
});

const data = () =>
  ({
    time: new Date(0),
    lat: 34.9,
    lon: -117.9,
    alt: 3000,
    agl: 2300,
    heading: 40 * D,
    pitch: 0,
    bank: 0,
    track: 40 * D,
    tas: 200,
    gs: 200,
    vs: 0,
    mach: 0.6,
    g: 1,
    gPeak: 1,
    alpha: 0.05,
    wind: null,
    throttle: 0.7,
    spool: 0.7,
    ab: 0,
    thrust: 80000,
    flow: 1,
    fuel: 6000,
    fuelFull: 8000,
    mass: 20000,
    surfaces: null,
    gear: 0,
    flaps: 0,
    brake: 0,
    onGround: false,
    stovl: null,
    liftMax: 1,
    ap: { alt: null, hdg: null, spd: null },
    fields: [],
    route: null,
    bingo: null,
    alerts: [],
  }) as PcdData;

/** The display, its readings in (one frame). */
function fresh(): Pcd {
  const p = new PcdC();
  p.frame(0, data);
  return p;
}
const slot0 = (p: Pcd) => p.pages[0]!;
const active = (p: Pcd) => p.keyList(slot0(p)).filter((k) => k.active);

const ACTIONS = (): ExploreAction<Pcd>[] => [
  ...PAGES.map((pg) => ({ id: `show:${pg}`, run: (p: Pcd) => p.show(0, pg) })),
  { id: "full", run: (p) => p.full(0, true) },
  { id: "split", run: (p) => p.full(0, false) },
  // (the k-th key the page in the first portal lists as active — none: nothing)
  ...Array.from({ length: 10 }, (_, k) => ({
    id: `press:${k}`,
    run: (p: Pcd) => {
      const K = active(p)[k];
      return K ? p.press(slot0(p), K.label) : null;
    },
  })),
  // (the first portal's title touched, as a finger does: its pages' menu opened — or closed)
  {
    id: "menu",
    run: (p: Pcd) => {
      const f = p.portals().find((P) => P.slot === 0)!.frame;
      return p.touch((f.x + f.w / 2) / PCD_W, (f.y + 20) / PCD_H);
    },
  },
  // (an ATK layer by its name, as TARS presses it — not a key of the page's foot)
  { id: "atk:ROADS", run: (p) => (slot0(p) === "ATK" ? p.press("ATK", "ROADS") : null) },
  { id: "wheel+", run: (p) => p.wheel(0.15, 0.4, 1) },
  { id: "wheel-", run: (p) => p.wheel(0.15, 0.4, -1) },
];

type Inside = { forced: Set<string>; lastChange: unknown };
/** What a portal shows: its page, whole or half, its menu open */
const looks = (p: Pcd) => new Map(p.portals().map((P) => [P.key, JSON.stringify([p.pages[P.slot], P.full, p.menu === P.slot])]));
interface Before {
  looks: Map<string, string>;
  state: string;
  page0: PcdPage;
  flash: unknown;
  boots: number;
  roads: boolean;
}
const beforeOf = (p: Pcd): Before => ({
  looks: looks(p),
  state: JSON.stringify({ ...p.viewState(), pages: null, halves: null, menu: null }),
  page0: slot0(p),
  flash: (p as unknown as Inside).lastChange,
  boots,
  roads: p.atkShow.ROADS,
});
/** PCD-REDRAW, PCD-MENU, PCD-OBC, PCD-ATK right after an action (the frame clears what it drew) */
function afterAct(p: Pcd, action: string, b: Before): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const { forced, lastChange } = p as unknown as Inside;
  const now = looks(p);
  const owed = new Set([...now].filter(([k, v]) => b.looks.get(k) !== v).map(([k]) => k));
  // (a flash for what the portal shows — a page, a half, a key's effect —; the pages' menu opened or closed is drawn, not flashed:
  // pcd.ts touch's redraw(false))
  const page = (v?: string) => (v ? JSON.stringify(JSON.parse(v).slice(0, 2)) : v);
  const flashOwed = [...now].some(([k, v]) => page(b.looks.get(k)) !== page(v));
  // (a key pressed that changed the display's state: the portals showing its page are owed a drawing)
  const pressed = action.startsWith("press:") || action.startsWith("atk:");
  if (pressed && JSON.stringify({ ...p.viewState(), pages: null, halves: null, menu: null }) !== b.state)
    for (const P of p.portals()) if (p.pages[P.slot] === b.page0) owed.add(P.key);
  const pressedChanged = pressed && JSON.stringify({ ...p.viewState(), pages: null, halves: null, menu: null }) !== b.state;
  const late = [...owed].filter((k) => !forced.has(k));
  if (late.length) out.push({ id: "PCD-REDRAW", why: `${late.join(", ")} changed, not drawn at once` });
  if ((flashOwed || pressedChanged) && lastChange === b.flash)
    out.push({ id: "PCD-REDRAW", why: "a portal changed, its change not flashed" });
  if (action.startsWith("show:") && p.menu !== null) out.push({ id: "PCD-MENU", why: `the menu ${p.menu} left open` });
  if (action === "show:OBC" && obcOff() && boots === b.boots)
    out.push({ id: "PCD-OBC", why: "the OBC page shown, the computer not booted" });
  if (action === "atk:ROADS" && b.page0 === "ATK" && p.atkShow.ROADS === b.roads) out.push({ id: "PCD-ATK", why: "ROADS not turned over" });
  return out;
}

/** The EOTS on the head let go by its page's keys — tried on the display itself, its state put back after. */
function headExit(p: Pcd): string | null {
  if (!p.eots.gaze && !p.eots.hmd) return null;
  const saved = structuredClone(p.viewState());
  try {
    p.show(0, "EOTS");
    for (const label of ["GAZE", "HMD"] as const) {
      const K = p.keyList("EOTS").find((k) => k.label === label);
      if (!K?.active) return `no active ${label} key on the EOTS page`;
      if (K.on) p.press("EOTS", label);
    }
    return p.eots.gaze || p.eots.hmd ? "the EOTS page's keys did not let the head go" : null;
  } finally {
    p.setViewState(saved);
  }
}

describe("V10 — the F-35's panoramic display, explored on its real code", () => {
  test("the pages in every order, their keys, the portals, the wheel — PCD-KEYS, PCD-PAGES, PCD-HEAD-EXIT", () => {
    const causes = new Map<string, string[]>();
    const shown = new Set<string>();
    let path: string[] = [];
    let heads = 0;
    const r = explore<Pcd>({
      setup: () => {
        path = [];
        return fresh();
      },
      actions: ACTIONS().map((a) => ({ id: a.id, run: (p: Pcd) => (path.push(a.id), a.run(p)) })),
      key: (p) =>
        JSON.stringify([slot0(p), p.halves[0], p.menu, p.eots.gaze, p.eots.hmd, p.eots.tv, p.eots.whot, p.eots.fov, p.eots.slave]),
      before: beforeOf,
      check: (p, action, before) => {
        shown.add(slot0(p));
        const out: { id: string; why: string }[] = before && !action.endsWith(":settled") ? afterAct(p, action, before as Before) : [];
        if (p.eots.gaze || p.eots.hmd) heads++;
        const why = headExit(p);
        if (why) out.push({ id: "PCD-HEAD-EXIT", why });
        for (const x of out) if (!causes.has(`${x.id} ${action}`)) causes.set(`${x.id} ${action}`, [...path, `(${x.why})`]);
        return out;
      },
      settle: (p) => void p.frame(1000, data),
      depth: Number(process.env.EXPLORE_DEPTH ?? 2),
    });
    const missing = PAGES.filter((pg) => !shown.has(pg));
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${heads} steps with the EOTS on the head; ` +
        `${shown.size}/${PAGES.length} pages shown; ${causes.size} cause(s)` +
        [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join("") +
        r.thrown.map((x) => `\n    ! PCD-KEYS ${x.path.join(" › ")}: ${x.error}`).join(""),
    );
    // (a listed active key never throws; every page shown)
    expect({ "PCD-KEYS": r.thrown, "PCD-PAGES": missing }).toEqual({ "PCD-KEYS": [], "PCD-PAGES": [] });
    // PCD-HEAD-EXIT (and the head reached — else it proves nothing)
    expect([...causes.keys()]).toEqual([]);
    expect(heads).toBeGreaterThan(0);
  });

  test("witnesses of PCD-REDRAW and PCD-MENU: a page shown not drawn at once, its menu left open — seen; the real show — clean", () => {
    const p = fresh();
    p.frame(1000, data);
    let b = beforeOf(p);
    p.show(0, "FUEL");
    expect(afterAct(p, "show:FUEL", b)).toEqual([]);
    p.frame(2000, data);
    // (the portals' drawing forgotten: what show did before a page change was flashed)
    const inside = p as unknown as Inside;
    b = beforeOf(p);
    const add = inside.forced.add;
    inside.forced.add = function (this: Set<string>) {
      return this;
    };
    try {
      p.show(0, "ENG");
    } finally {
      inside.forced.add = add;
    }
    expect(afterAct(p, "show:ENG", b).map((x) => x.id)).toContain("PCD-REDRAW");
    p.frame(3000, data);
    b = beforeOf(p);
    p.show(0, "FCR");
    p.menu = 0;
    expect(afterAct(p, "show:FCR", b).map((x) => x.id)).toContain("PCD-MENU");
  });

  test("witness: an EOTS page whose GAZE key cannot let the gaze go is caught", () => {
    const p = fresh();
    p.show(0, "EOTS");
    p.press("EOTS", "GAZE");
    expect(p.eots.gaze).toBe(true);
    expect(headExit(p)).toBeNull();
    // (the key turned one-way — its act only sets the gaze: the exit is gone)
    const real = p.keyList.bind(p);
    const realPress = p.press.bind(p);
    p.press = (page, label) => (page === "EOTS" && label === "GAZE" ? ((p.eots.gaze = true), "GAZE ON") : realPress(page, label));
    expect(headExit(p)).toMatch(/did not let the head go/);
    void real;
  });
});

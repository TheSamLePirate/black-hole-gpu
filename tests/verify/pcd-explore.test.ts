import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import type { Pcd, PcdData, PcdPage } from "../../src/f35/pcd";
import { type ExploreAction, explore } from "./explorer";

// The F-35's panoramic display explored on its REAL code (docs/PLAN-VERIFICATION-REELLE.md, lot V10 — the avionics pillar's
// F35-1/F35-2 counted page names and `page === "X"` strings in pcd.ts, its F35-5 a hand-written BFS of six named states): the
// pages shown in a portal in every order, each one's keys pressed (TARS's and the crew's `press`, the same act as a touch), the
// side shown as one portal or two, the wheel on the portal. Judged:
//   PCD-KEYS — a key the display lists as active never throws when pressed (TARS and the crew press by the list);
//   PCD-PAGES — every page of PCD_PAGES is shown (none listed that cannot be reached);
//   PCD-HEAD-EXIT — whenever the EOTS is on the head (the gaze, the helmet), the EOTS page offers the keys that let it go, and
//   pressing them does (the page's own exit — the pill, Escape: main.ts CAM-10 — stays a textual guard).

setDefaultTimeout(600_000);
const D = Math.PI / 180;

// (the canvas stood in — anything asked answers; another file's stand-in given back after — as tests/pcd.test.ts)
const before = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
afterAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = before;
});
let PcdC: typeof Pcd;
let PAGES: readonly PcdPage[];
beforeAll(async () => {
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
  { id: "wheel+", run: (p) => p.wheel(0.15, 0.4, 1) },
  { id: "wheel-", run: (p) => p.wheel(0.15, 0.4, -1) },
];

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
      check: (p, action) => {
        shown.add(slot0(p));
        const out: { id: string; why: string }[] = [];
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

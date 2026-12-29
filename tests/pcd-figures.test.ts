import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { pcdData } from "../src/f35/cockpit";
import { parseF35 } from "../src/f35/model";
import { applyF35Variant } from "../src/f35/variant";
import { fleet } from "../src/fleet";
import { approachSpeed } from "../src/game/trap";
import { VESSELS } from "../src/vessels";
import { resetFlights } from "./helpers/flight";
import { f35World } from "./verify/flight-world";

// The panoramic display's figures (the guides' findings, 29 Dec 2026): no page ever writes NaN, Infinity or undefined — a flight plan made
// and not followed wrote « NaN KM » on the TSD —, the flight's strip stands where the dashboard's face shows it, the approach's checklist
// asks the speed the approach is flown at.

type Page = { OffscreenCanvas?: unknown; ImageData?: unknown };
const { OffscreenCanvas: canvasBefore, ImageData: imageBefore } = globalThis as Page;
afterAll(() => {
  Object.assign(globalThis as Page, { OffscreenCanvas: canvasBefore, ImageData: imageBefore });
});
afterEach(() => {
  applyF35Variant("B");
  resetFlights();
});
/** every text written on the display */
const said: string[] = [];
beforeAll(() => {
  const any: unknown = new Proxy(() => {}, {
    get: (_t, k) => (k === "width" ? 10 : k === "data" ? new Uint8ClampedArray(64 * 64 * 4) : k === Symbol.toPrimitive ? undefined : any),
    apply: () => any,
  });
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (k === "fillText" ? (s: string) => said.push(String(s)) : k in t ? t[k as string] : any),
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  (globalThis as Page).ImageData = class {
    data: Uint8ClampedArray;
    constructor(
      public width: number,
      public height: number,
    ) {
      this.data = new Uint8ClampedArray(4 * width * height);
    }
  };
  (globalThis as Page).OffscreenCanvas = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    getContext() {
      return ctx;
    }
  };
});
const BAD = /NaN|Infinity|undefined|null/;

/** the display drawn on every page from the F-35's own data; what is wrong in what it wrote */
async function wrong(edit?: (d: NonNullable<ReturnType<typeof pcdData>>) => void) {
  const { Pcd, PCD_PAGES } = await import("../src/f35/pcd");
  const { c, s } = world();
  const p = new Pcd();
  const bad: string[] = [];
  for (const page of PCD_PAGES) {
    p.pages[0] = page;
    said.length = 0;
    const d = pcdData(c, s, null, [], new Date(Date.UTC(2026, 11, 29, 10)))!;
    edit?.(d);
    // (enough frames, a second apart, for each part to have its turn)
    for (let i = 0; i < 12; i++) p.frame(performance.now() + 1000 * i, () => d);
    for (const t of new Set(said)) if (BAD.test(t)) bad.push(`${page}: ${t}`);
  }
  return bad;
}
let made: ReturnType<typeof f35World> | null = null;
const world = () => {
  made ??= f35World();
  const c = made.c;
  // (a plan made, not followed: LNAV off)
  c.nav.route = {
    ...c.nav.route,
    wps: [
      { name: "EDW", lat: 34.905, lon: -117.884 },
      { name: "WP1", lat: 35.4, lon: -117.2 },
      { name: "WP2", lat: 35.9, lon: -116.6 },
    ],
  } as typeof c.nav.route;
  c.nav.on.l = false;
  return { c, s: c.s };
};

test("no page writes NaN, Infinity, undefined — a flight plan made and not followed", async () => {
  made = null;
  const { c, s } = world();
  const rt = pcdData(c, s, null, [], new Date(0))!.route!;
  expect(rt.l).toBe(false);
  // (the way to the point there all the same: some 80 km)
  expect(rt.dist).toBeGreaterThan(50e3);
  expect(rt.dist).toBeLessThan(120e3);
  expect(await wrong()).toEqual([]);
  // (a distance not known at all: dashes)
  expect(await wrong((d) => (d.route!.dist = Number.NaN))).toEqual([]);
  // (the witness: a figure not guarded is seen — the bearing's)
  expect((await wrong((d) => (d.lat = Number.NaN))).length).toBeGreaterThan(0);
}, 60_000);

test("the strip under the portals stands inside the dashboard's face, at every height it is drawn", async () => {
  const { NOTCH } = await import("../src/f35/pcd");
  const { PCD_W } = await import("../src/f35/pcd-size");
  const u = Bun.gunzipSync(await Bun.file(`${import.meta.dir}/../assets/f35/f35.bin`).bytes());
  const m = parseF35(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer);
  const at = (i: number, k: number) => m.verts[10 * i + k]!;
  // (material 36: the display's face; where a line across it at v is glass)
  const tris: number[][] = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const v = [m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!];
    if (v.every((i) => Math.round(at(i, 6)) === 36)) tris.push(v);
  }
  const covered = (x: number, v: number) =>
    tris.some((t) => {
      const xs: number[] = [];
      for (let k = 0; k < 3; k++) {
        const a = t[k]!,
          b = t[(k + 1) % 3]!;
        if (at(a, 9) <= v !== at(b, 9) <= v) xs.push(at(a, 8) + ((v - at(a, 9)) / (at(b, 9) - at(a, 9))) * (at(b, 8) - at(a, 8)));
      }
      return xs.length === 2 && x >= Math.min(...xs) - 1e-3 && x <= Math.max(...xs) + 1e-3;
    });
  const whole = (from: number, to: number) =>
    [0.86, 0.9, 0.95].every((v) => covered(from, v) && covered((from + to) / 2, v) && covered(to, v));
  expect(whole(NOTCH[0] / PCD_W, NOTCH[1] / PCD_W)).toBe(true);
  // (the witness: where it was drawn, its first column cut)
  expect(whole(0.295, 0.615)).toBe(false);
});

test("the approach's checklist asks a speed the automatic approach flies under, full tanks or light, B or C", async () => {
  for (const v of ["B", "C"] as const) {
    applyF35Variant(v);
    for (const fuel of [0.15, 1]) {
      const mass = VESSELS.f35.mass - VESSELS.f35.fuelKg! * (1 - fuel);
      const flown = approachSpeed(mass, VESSELS.f35.aero!.wing!.S) + 4;
      said.length = 0;
      const { Pcd } = await import("../src/f35/pcd");
      made = null;
      const { c, s } = world();
      applyF35Variant(v);
      const d = { ...pcdData(c, s, null, [], new Date(0))!, mass, onGround: false, units: "metric" as const };
      const p = new Pcd();
      p.pages[0] = "CKL";
      for (let i = 0; i < 12; i++) p.frame(performance.now() + 1000 * i, () => d);
      const line = said.find((t) => /SPEED < \d+/.test(t))!;
      expect(line).toBeDefined();
      const asked = Number(/< (\d+)/.exec(line)![1]);
      console.log(`  F-35${v}, ${Math.round(100 * fuel)} % fuel: flown ${flown.toFixed(1)} m/s, the list asks under ${asked.toFixed(1)}`);
      expect(asked).toBeGreaterThan(flown);
      expect(asked).toBeLessThan(flown + 10);
    }
  }
  expect(fleet.active).toBe("f35");
}, 60_000);

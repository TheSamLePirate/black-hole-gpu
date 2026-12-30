import { CraftParts, PARTS, siteChanged } from "../src/crew/craft/index";
import { expect, test } from "bun:test";
import { askEntry, buildCrew } from "../scripts/build-crew";
import { TalkGate } from "../src/crew/ptt";
import { readInstruments } from "../src/net/instruments";
import { sampleGeo, relative, type CrewCraft } from "../src/crew/model";
import { emptyVisual, type CraftSample } from "../src/net/proto";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

test("PTT: permission arriving after release never transmits; reconnect also requires a fresh press", () => {
  const changes: boolean[] = [];
  const gate = new TalkGate((v) => changes.push(v));
  gate.press("finger");
  gate.release("finger");
  gate.availability(true, true);
  expect(gate.active).toBe(false);
  gate.press("finger");
  expect(gate.active).toBe(true);
  gate.availability(true, false);
  expect(gate.active).toBe(false);
  gate.availability(true, true);
  expect(gate.active).toBe(false);
  expect(changes).toEqual([true, false]);
});

test("PTT: independent pointers, accessible toggle and interrupted gestures close correctly", () => {
  const gate = new TalkGate(() => {});
  gate.availability(true, true);
  gate.press("finger1");
  gate.press("finger2");
  gate.release("finger1");
  expect(gate.active).toBe(true);
  gate.cancel();
  expect(gate.active).toBe(false);
  gate.toggle();
  expect(gate.active).toBe(true);
  gate.availability(false, true);
  expect(gate.active).toBe(false);
  gate.availability(true, true);
  expect(gate.active).toBe(false);
  gate.toggle();
  gate.toggle();
  expect(gate.active).toBe(false);
});

test("untrusted instruments: invalid versions, non-finite readings, geographic bounds and collection limits", () => {
  expect(readInstruments({ v: 2, t: 1, metrics: {} })).toBeNull();
  expect(readInstruments({ v: 1, t: NaN, metrics: {} })).toBeNull();
  const data = readInstruments({
    v: 1,
    t: 42,
    body: "earth",
    metrics: { alt: 123, heat: Infinity, invented: 5 },
    geo: { lat: 100, lon: 0, heading: 0 },
    route: Array.from({ length: 100 }, () => ({ lat: 48, lon: 2, name: "test" })),
    ahead: [],
    radar: {
      mode: "TWS",
      contacts: [
        { e: NaN, n: 3, dz: 4 },
        { id: "one", name: "contact", e: 20, n: 100, dz: 5, locked: true },
      ],
    },
  });
  expect(data?.metrics).toEqual({ alt: 123 });
  expect(data?.geo).toBeNull();
  expect(data?.route).toHaveLength(64);
  expect(data?.radar?.contacts).toHaveLength(1);
  expect(data?.radar?.contacts[0]?.locked).toBe(true);
});

const sample = (lat: number, lon: number): CraftSample => ({
  slot: 0,
  seq: 0,
  t: 0,
  frame: 0,
  body: 0,
  kind: 3,
  flags: 0,
  p: geodeticToCart(WGS84_A, WGS84_F, (lat * Math.PI) / 180, (lon * Math.PI) / 180, 1500),
  v: [0, 0, 0],
  q: [0, 0, 0, 1],
  w: [0, 0, 0],
  a: [0, 0, 0],
  vis: emptyVisual(),
});
const craft = (s: CraftSample): CrewCraft => ({
  member: { slot: 0, name: "Pilot", colour: "#ffffff", role: "pilot", device: "p" },
  kind: "f35",
  sample: s,
  geo: sampleGeo(s),
  body: "earth",
  age: 0,
  snapshot: null,
  metrics: {},
});
test("geographic fallback respects WGS84 at Paris and the poles and rejects inertial/Gargantua frames", () => {
  for (const [lat, lon] of [
    [48.85, 2.35],
    [89.99, -70],
    [-89.99, 150],
  ]) {
    const s = sample(lat!, lon!);
    const g = sampleGeo(s)!;
    expect(g.lat).toBeCloseTo(lat!, 7);
    expect(g.lon).toBeCloseTo(lon!, 7);
    expect(sampleGeo({ ...s, frame: 1 })).toBeNull();
    expect(sampleGeo({ ...s, frame: 2 })).toBeNull();
  }
  const a = craft(sample(48, 2)),
    b = craft(sample(48, 2.01));
  expect(relative(a, b)?.e).toBeGreaterThan(700);
  expect(relative(a, b)?.distance).toBeLessThan(800);
  expect(relative(a, craft({ ...b.sample, body: 1 }))).toBeNull();
});

/** what a script asks at its start: itself and all it imports at once (never what it imports when asked: `import()`) */
async function start(outputs: Bun.BuildArtifact[], entry: Bun.BuildArtifact) {
  const by = new Map(outputs.map((o) => [o.path.split("/").at(-1)!, o]));
  const seen = new Set<Bun.BuildArtifact>();
  const go = async (o: Bun.BuildArtifact) => {
    if (seen.has(o)) return;
    seen.add(o);
    for (const m of (await o.text()).matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) if (by.has(m[1]!)) await go(by.get(m[1]!)!);
  };
  await go(entry);
  return [...seen];
}

test("the console's page made to ask its start: a wrong script replaced, the rest of the page kept, two scripts refused", () => {
  const page = `<link href="./a.css"><script type="module" crossorigin src="./index-shared.js"></script><p>./index-shared.js</p>`;
  expect(askEntry(page, "index-start.js")).toBe(
    `<link href="./a.css"><script type="module" crossorigin src="./index-start.js"></script><p>./index-shared.js</p>`,
  );
  expect(askEntry(askEntry(page, "index-start.js"), "index-start.js")).toBe(askEntry(page, "index-start.js"));
  expect(() => askEntry(page + page, "index-start.js")).toThrow("2 scripts");
  expect(() => askEntry("<p></p>", "index-start.js")).toThrow("0 scripts");
});

test("crew build stays independent: a small start, each craft's part apart, no shader files, workers, images or simulator engine", async () => {
  // (as the site builds it)
  expect(await Bun.file("scripts/build-pages.ts").text()).toContain('await buildCrew("_site/crew", subpath);');
  const build = await buildCrew("/tmp/kerr-crew-build-test");
  expect(build.outputs.every((o) => /\.(html|js|css)$/.test(o.path))).toBe(true);
  const scripts = build.outputs.filter((o) => o.path.endsWith(".js"));
  const src = /<script[^>]+src="\.\/([^"]+\.js)"/.exec(build.page)![1]!;
  // (the page asks the console's start, not a piece it shares with a part — Bun 1.3.14 wrote one, scripts/build-crew.ts)
  expect(build.start.path.endsWith(`/${src}`)).toBe(true);
  expect(build.start.size).toBeGreaterThan(200_000);
  const first = await start(scripts, scripts.find((o) => o.path.endsWith(`/${src}`))!);
  // (its budget, what the console asks to open: the instruments, the actions, the globe's renderer, the coasts — 197 KB minified; the
  // spacecraft console, its 3D map, its views and stations (PLAN-VAISSEAUX K2–K5) — 257 KB on 2026-10-18, ~70 KB gzipped; the
  // tactical picture (PLAN-RADAR-AAA: the common symbology, the world's airfields, the compact picture's decoder and
  // the track store) — 326 KB on 2026-10-21; Lagrange L1–L5, 3D Richardson Halo loops & JWST — 366 KB on 2026-11-22;
  // 371.2 KB before and 374.2 KB after the console took the game's own pairs and orbits on 2026-11-24 — the barycentre,
  // the mean motions' table, the libration model of lagrange-math.ts: 0.8 KB of margin left; 387.4 KB on 2026-12-02 with the
  // « Commande » view — the pilot's wheel, the fleet, the aircraft's settings, the game's tools by their schemas, Sam's « Crew doit
  // être capable de tout faire, sauf le manche » (PLAN-GUERRE-AAA W10; PLAN-CREW-COCKPIT will grow it): 4.6 KB of margin;
  // 396.4 KB on 2026-12-02 with PLAN-CREW-COCKPIT CK1–CK2 — the aircraft's posts and phases, the A320's whole FCU and its FMA —:
  // 5.6 KB of margin; 403.4 KB with CK3 — the aircraft's systems, the A320's ECAM and its actions, the damage. PLAN-CREW-COCKPIT grows it
  // through CK7 (the A320's cockpit on tablets): the ceiling set for the plan, each lot's size said here; since 28 Dec 2026
  // (PLAN-CREW-TOUS-APPAREILS) a craft's own part is apart, asked when that craft is followed: the ceiling is the start's)
  const size = first.reduce((a, o) => a + o.size, 0);
  const apart = scripts.filter((o) => !first.includes(o));
  console.log(`  the console's start: ${size} bytes in ${first.length} script(s); apart: ${apart.map((o) => o.size).join(", ")}`);
  expect(size).toBeLessThan(440_000);
  // (one part a craft that has one, the world's outlines: each a tenth of the start at most)
  expect(apart.length).toBeGreaterThan(Object.keys(PARTS).length);
  for (const o of apart) expect(o.size).toBeLessThan(45_000);
  // (their addresses beside the page's: under GitHub Pages' folder as at the root)
  for (const o of scripts) {
    const t = await o.text();
    for (const m of t.matchAll(/import\("([^"]+)"\)/g)) expect(m[1]).toMatch(/^\.\/[\w-]+\.js$/);
    // (WebGPU only for the globe's photographed Earth, its shader inline — asked once the globe is shown: the e2e counts it)
    expect(t).not.toMatch(/audio-worklet|basis_transcoder|\.wgsl|ktx2|scenery-worker|plan-worker/);
  }
});

test("a craft's part: fetched once, asked again after a failure; the site updated, the network out — told apart", async () => {
  const seen: string[] = [];
  let up = false,
    calls = 0;
  let newer: boolean | null = null;
  const P = new CraftParts(
    (p) => seen.push(`${p}:${P.state(p)}`),
    async () => newer,
    {
      heli: async () => {
        calls++;
        if (!up) throw new TypeError("Failed to fetch dynamically imported module");
        return { part: {} };
      },
    },
  );
  expect(P.state(null)).toBe("none");
  expect(P.state("shuttle")).toBe("none");
  await P.want("heli");
  expect(P.state("heli")).toBe("offline");
  expect(P.get("heli")).toBeNull();
  newer = true;
  await P.want("heli");
  expect(P.state("heli")).toBe("outdated");
  up = true;
  await Promise.all([P.want("heli"), P.want("heli")]);
  expect(P.get("heli")).not.toBeNull();
  await P.all();
  expect(calls).toBe(3);
  expect(seen).toEqual(["heli:offline", "heli:outdated", "heli:ready"]);
  const site = (body: string, ok = true) => (async () => ({ ok, text: async () => body })) as unknown as typeof fetch;
  expect(await siteChanged("/crew/", "./a.js", site('<script src="./a.js">'))).toBe(false);
  expect(await siteChanged("/crew/", "./a.js", site('<script src="./b.js">'))).toBe(true);
  expect(await siteChanged("/crew/", "./a.js", site("", false))).toBeNull();
  expect(await siteChanged("/crew/", "./a.js", (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch)).toBeNull();
});

test("instruments v1 grows by optional blocks: flight, autopilot, plan, systems, alerts, traffic and zones bounded", () => {
  const data = readInstruments({
    v: 1,
    t: 3,
    body: "earth",
    metrics: {},
    flight: { pitch: 0.1, bank: -0.2, hdg: 1, tas: 200, agl: NaN, wind: { spd: 5, from: 4 } },
    auto: { mode: "plane", assist: "realistic", alt: 9000, hdg: null, spd: "x", lnav: true, vnav: 1, hub: { title: "T", bar: 0.5 } },
    nav: { active: 400, dist: 1000, brg: 0.5, ete: Infinity },
    sys: { engine: "F135", fuelKg: 5000, gear: 1, gearDown: true },
    warn: Array.from({ length: 40 }, () => "STALL"),
    traffic: Array.from({ length: 300 }, (_, i) => ({
      id: `t${i}`,
      name: "AFR1",
      kind: "boat",
      side: "traffic",
      lat: 48,
      lon: 2,
      alt: 3000,
      hdg: 1,
      spd: 200,
    })),
    zones: [
      { lat: 45, lon: 5, r: 32_000, name: "SA-6", kind: "threat" },
      { lat: 95, lon: 0, r: 1 },
    ],
  })!;
  expect(data.flight?.tas).toBe(200);
  expect(data.flight?.agl).toBeUndefined();
  expect(data.flight?.wind).toEqual({ spd: 5, from: 4 });
  expect(data.auto?.spd).toBeNull();
  expect(data.auto?.vnav).toBe(false);
  expect(data.auto?.hub?.bar).toBe(0.5);
  expect(data.nav?.active).toBe(63);
  expect(data.nav?.ete).toBeNull();
  expect(data.sys?.gearDown).toBe(true);
  expect(data.warn).toHaveLength(12);
  expect(data.traffic).toHaveLength(128);
  expect(data.traffic![0]!.kind).toBe("air");
  expect(data.zones).toEqual([{ lat: 45, lon: 5, r: 32_000, name: "SA-6", kind: "threat", waiting: false }]);
  // an older pilot's snapshot: the blocks absent, nothing invented
  const old = readInstruments({ v: 1, t: 1, metrics: {}, route: [], ahead: [] })!;
  expect(old.flight).toBeNull();
  expect(old.traffic).toBeUndefined();
});

test("WGS84 geodesy for the crew's displays: distances and azimuths on the ellipsoid, offsets by its radii", async () => {
  const { wgs84Inverse, wgs84Offset } = await import("../src/system/ellipsoid");
  // Paris–Lyon (the geodesic on WGS84: 391.5 km), a degree of latitude at the equator (110 574 m) and at the pole (111 694 m)
  const pl = wgs84Inverse(48.8566, 2.3522, 45.764, 4.8357);
  expect(Math.abs(pl.d - 391_500)).toBeLessThan(600);
  expect(Math.abs(wgs84Inverse(-0.5, 0, 0.5, 0).d - 110_574)).toBeLessThan(5);
  expect(Math.abs(wgs84Inverse(88.5, 0, 89.5, 0).d - 111_694)).toBeLessThan(5);
  expect(Math.abs(wgs84Inverse(48, 2, 48.1, 2).az)).toBeLessThan(1e-9);
  expect(Math.abs(wgs84Inverse(0, 2, 0, 3).az - Math.PI / 2)).toBeLessThan(1e-9);
  // 10 km east then measured back
  const q = wgs84Offset(48.85, 2.35, 10_000, 0);
  expect(Math.abs(wgs84Inverse(48.85, 2.35, q.lat, q.lon).d - 10_000)).toBeLessThan(2);
  const n = wgs84Offset(48.85, 2.35, 0, 10_000);
  expect(Math.abs(wgs84Inverse(48.85, 2.35, n.lat, n.lon).d - 10_000)).toBeLessThan(1);
});

test("the map: Web Mercator round trips, the land's rings closed and Antarctica through its pole", async () => {
  const { mercX, mercY, unMercX, unMercY, metresPerPx } = await import("../src/chart/mercator");
  expect(unMercX(mercX(2.35))).toBeCloseTo(2.35, 9);
  expect(unMercY(mercY(48.85))).toBeCloseTo(48.85, 9);
  expect(metresPerPx(0, 0)).toBeCloseTo(156_543.03, 1);
  const { LAND } = await import("../src/crew/draw/land");
  expect(LAND.length).toBeGreaterThan(100);
  const south = LAND.find((r) => r.pts.some((p) => p[1] === -90))!;
  expect(south.hi - south.lo).toBeGreaterThan(355);
  // (the longitudes continuous along every ring, but for the closure along the pole itself)
  for (const r of LAND)
    for (let k = 1; k < r.pts.length; k++)
      if (Math.abs(r.pts[k]![1]) !== 90) expect(Math.abs(r.pts[k]![0] - r.pts[k - 1]![0])).toBeLessThanOrEqual(180);
});

test("the AP and A/THR lamps and the next event's body: optional, read when sent, absent from an older pilot", async () => {
  const { eventName } = await import("../src/crew/draw/spacestat");
  const { setLang } = await import("../src/crew/lang");
  setLang("fr");
  const now = readInstruments({
    v: 1,
    t: 1,
    metrics: {},
    auto: { mode: "plane", alt: 9000, hdg: null, spd: null, ap: true, athr: "yes" },
    next: { kind: "impact", name: "Moon", in: 60, body: "moon" },
  })!;
  expect(now.auto?.ap).toBe(true);
  expect(now.auto?.athr).toBeUndefined();
  expect(now.next?.body).toBe("moon");
  // (in the console's language: French, English)
  expect(eventName(now.next!)).toBe("Impact · Lune");
  setLang("en");
  expect(eventName(now.next!)).toBe("Impact · Moon");
  setLang("fr");
  try {
    const old = readInstruments({ v: 1, t: 1, metrics: {}, auto: { mode: "plane" }, next: { kind: "exit", name: "Earth", in: 9 } })!;
    expect(old.auto?.ap).toBeUndefined();
    expect(eventName(old.next!)).toBe("Sortie de sphère · Earth");
    expect(eventName({ kind: "mouth", name: "Wormhole", body: "wormhole" })).toBe("Bouche du trou de ver");
  } finally {
    setLang("en");
  }
});

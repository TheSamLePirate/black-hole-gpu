import { expect, test } from "bun:test";
import { createTraffic, fromReadsbTrace, openSkyCategory, type Plane } from "../server/traffic";
import { derive, FEED, keepFor, TrafficFeed } from "../src/traffic/feed";

// The traffic's data from the relay to the page (docs/PLAN-AEROPORT-AAA.md AAA-1, 2 Dec 2026): what the airport view's analysis found
// wrong — an aircraft dropped before its delayed moment was drawn (D1), a stale tile keeping its aircraft for good (D2), a missing track
// read as north and a missing climb as level (D3), OpenSky's categories unknown to the airframes (D4), a trace's barometric heights taken
// as geometric (D5), the first minutes after a launch with no history (D7).

const plane = (o: Partial<Plane>): Plane => ({
  id: "abc123",
  cs: "TST1",
  reg: "",
  type: "A320",
  cat: "A3",
  lat: 51.47,
  lon: -0.45,
  alt: 300,
  gs: 70,
  trk: 270,
  hdg: null,
  vs: -3.5,
  roll: null,
  gnd: false,
  t: 1000,
  src: "adsb.lol",
  ...o,
});

test("D1: an aircraft kept past the delay it is drawn behind and its landing's reconstruction", () => {
  expect(keepFor(0)).toBe(FEED.keep);
  expect(keepFor(120)).toBe(240);
  expect(keepFor(300)).toBe(420);
});

test("D2: a stale tile — its planes' times unchanged — does not keep an aircraft heard", async () => {
  let now = 0;
  const reply = (planes: Plane[]) => new Response(JSON.stringify({ planes }), { status: 200 });
  let served: Plane[] = [plane({ t: 1000 })];
  const F = new TrafficFeed(
    () => "http://relay",
    async () => reply(served),
  );
  const at = { lat: 51.47, lon: -0.45, airR: 50, seaR: 10 };
  F.tick(now, at, true);
  await Bun.sleep(5);
  expect(F.planes.has("abc123")).toBeTrue();
  const heard = F.planes.get("abc123")!.heard;
  // (the same report again, 15 s later — the relay's stale tile)
  now = 15;
  served = [plane({ t: 1000 })];
  F.tick(now, at, true);
  await Bun.sleep(5);
  expect(F.planes.get("abc123")!.heard).toBe(heard);
  // (a newer one: heard)
  now = 30;
  served = [plane({ t: 1020 })];
  F.tick(now, at, true);
  await Bun.sleep(5);
  expect(F.planes.get("abc123")!.heard).toBe(30);
});

test("a film's lag (VIDEOS-PROMO §10): an aircraft unheard kept while the film's frames still draw it, its history longer", async () => {
  let now = 0;
  const served: Plane[] = [plane({ t: 1000 })];
  const F = new TrafficFeed(
    () => "http://relay",
    async () => new Response(JSON.stringify({ planes: served }), { status: 200 }),
  );
  const at = { lat: 51.47, lon: -0.45, airR: 50, seaR: 10 };
  F.tick(now, at, true);
  await Bun.sleep(5);
  expect(F.planes.has("abc123")).toBeTrue();
  // (unheard 200 s: dropped in play — FEED.keep 120 s —, kept by a film 600 s behind the wall)
  served.length = 0;
  F.lag = 600;
  now = 200;
  F.tick(now, at, true);
  await Bun.sleep(5);
  expect(F.planes.has("abc123")).toBeTrue();
  F.lag = 0;
  now = 201;
  F.tick(now, at, true);
  expect(F.planes.has("abc123")).toBeFalse();
  // (its history: a quarter of an hour in play, that and the lag in a film — the report taken as the relay's would be)
  const merge = (p: Plane, n: number) => (F as unknown as { merge(p: Plane, n: number): void }).merge(p, n);
  F.lag = 600;
  merge(plane({ t: 2000 }), 300);
  merge(plane({ t: 2000 + FEED.history + 300 }), 301);
  merge(plane({ t: 2000 + FEED.history + 500 }), 302);
  // (1 400 s of reports: within the quarter of an hour and the film's 600 s — the oldest kept)
  expect(F.planes.get("abc123")!.hist[0]!.t).toBe(2000);
  // (the film over: the quarter of an hour again)
  F.lag = 0;
  merge(plane({ t: 2000 + FEED.history + 600 }), 303);
  expect(F.planes.get("abc123")!.hist[0]!.t).toBe(2000 + FEED.history + 300);
});

test("D3: a track and a climb not reported — derived from the report before, not north and level", () => {
  const a = plane({ t: 1000, lat: 51.47, lon: -0.4, alt: 400 });
  // (5 s later, 320 m to the west, 25 m lower: track 270°, −5 m/s)
  const b = plane({
    t: 1005,
    lat: 51.47,
    lon: -0.4 - 320 / (111_320 * Math.cos((51.47 * Math.PI) / 180)),
    alt: 375,
    trk: 0,
    noTrk: true,
    vs: 0,
    noVs: true,
  });
  derive(b, a);
  expect(b.trk).toBeCloseTo(270, 0);
  expect(b.vs).toBeCloseTo(-5, 1);
  // (standing still: the track before kept)
  const c = plane({ t: 1010, lat: b.lat, lon: b.lon, trk: 0, noTrk: true, gnd: true });
  derive(c, { ...b, trk: 271, noTrk: false });
  expect(c.trk).toBe(271);
});

test("D4: OpenSky's categories as ADS-B's — a heavy A5, a helicopter A7, a surface vehicle C2", () => {
  expect(openSkyCategory(4)).toBe("A3");
  expect(openSkyCategory(6)).toBe("A5");
  expect(openSkyCategory(8)).toBe("A7");
  expect(openSkyCategory(17)).toBe("C2");
  expect(openSkyCategory(0)).toBe("");
  expect(openSkyCategory(null)).toBe("");
});

test("D5: a trace's barometric heights before its first geometric one — said barometric", () => {
  const pts = fromReadsbTrace("abc123", {
    timestamp: 1000,
    trace: [
      [0, 51.47, -0.45, 2000, 150, 270, 0, -800, null, "adsb", null, null],
      [5, 51.47, -0.46, 1900, 150, 270, 0, -800, null, "adsb", 2100, -800],
      [10, 51.47, -0.47, 1800, 150, 270, 0, -800, null, "adsb", null, null],
    ],
  });
  expect(pts[0]!.baro).toBeTrue();
  expect(pts[1]!.baro).toBeUndefined();
  // (after a geometric one: the barometric and the difference — over the ellipsoid)
  expect(pts[2]!.baro).toBeUndefined();
  expect(pts[2]!.alt).toBeCloseTo((1800 + 200) * 0.3048, 1);
});

test("D7: the relay keeps a tile's minutes — a page's first ask gets them", async () => {
  let t = 10_000;
  let n = 0;
  const T = createTraffic({
    now: () => t,
    sleep: async () => {},
    fetch: (async () =>
      new Response(
        JSON.stringify({
          ac: [
            {
              hex: "abc123",
              flight: "TST1",
              lat: 51.47,
              lon: -0.45 - n * 0.001,
              alt_baro: 2000,
              alt_geom: 2100,
              gs: 140,
              track: 270,
              seen_pos: 0,
            },
          ],
        }),
        {
          status: 200,
        },
      )) as unknown as typeof fetch,
  });
  for (n = 0; n < 4; n++) {
    await T.air(51.47, -0.45, 50);
    t += 20;
  }
  const a = await T.air(51.47, -0.45, 50, t - 300);
  expect(a.planes.length).toBe(1);
  // (its four reports — once each —, the latest among them)
  expect(a.history?.length).toBeGreaterThanOrEqual(4);
  expect(new Set(a.history!.map((p) => p.t)).size).toBe(a.history!.length);
  // (none asked: none sent)
  expect((await T.air(51.47, -0.45, 50)).history).toBeUndefined();
});

test("the fleet drawn as it flies: no wide-body as a grown A320, the brands' second callsigns in their brand's paint", async () => {
  const { airframeOf } = await import("../src/game/airtypes");
  const { liveryOf } = await import("../src/traffic/livery");
  // (the twins on the 777, the quads on the 747, the 757 on the 737 — each at its own length)
  for (const t of ["A332", "A333", "A359", "B763", "B788", "B789", "MD11", "A306"]) expect(airframeOf(t).mesh).toBe("b772");
  for (const t of ["A35K", "B78X", "B77W"]) expect(airframeOf(t).mesh).toBe("b77w");
  for (const t of ["A343", "A346", "A388", "B744"]) expect(airframeOf(t).mesh).toBe("b744");
  expect(airframeOf("B752").mesh).toBe("b738");
  expect(airframeOf("A388").len).toBeCloseTo(72.7, 1);
  // (an unknown heavy: a wide-body, not an A320)
  expect(airframeOf("ZZZZ", "A5").mesh).toBe("b772");
  // (British Airways' shuttle, Ryanair UK, KLM Cityhopper: their brands' colours)
  expect(liveryOf("SHT5W").tail).toEqual(liveryOf("BAW123").tail);
  expect(liveryOf("RUK41").tail).toEqual(liveryOf("RYR1").tail);
  expect(liveryOf("KLC1234").tail).toEqual(liveryOf("KLM1").tail);
  expect(liveryOf("SVA101").icao).toBe("SVA");
});

// The timed tracks in the GIS (docs/PLAN-DRONE-AAA.md D1): the workshop's synthetic package (tests/fixtures/drone/concorde.kmz)
// imported as any KMZ — its KML's gx:Track a line at its height, joined to the manifest's exact flight —, kept and read again after
// a reload; a KML gx:Track alone played once the geoid is in; a flawed package refused whole; the lines packed for the pass.

import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { GisService } from "../src/gis/service";
import { memoryStore } from "../src/gis/store";
import { cssRgb, makeLine, packLines, SEG_FLOATS, VEIL_FLOATS } from "../src/gis/lines";
import { trackDuration, trackGaps, trackPose } from "../src/gis/track";
import { DRONE_MANIFEST } from "../src/gis/drone-package";
import { unzip, zipWrite } from "../src/gis/zip";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

const kmz = new Uint8Array(await Bun.file(join(import.meta.dir, "fixtures/drone/concorde.kmz")).arrayBuffer());

describe("a drone's package in the GIS", () => {
  test("imported: its track a line at its height, joined to the exact flight; kept after a reload", async () => {
    const store = memoryStore();
    const g = new GisService(store, null);
    const sid = await g.addFile("concorde.kmz", kmz);
    const s = g.sources.get(sid)!;
    expect(s.state).toBe("ready");
    const feats = g.trackFeatures();
    expect(feats.map((f) => f.name)).toEqual(["Concorde (synthetic)"]);
    const f = feats[0]!;
    expect(f.alt).toBe("absolute");
    // (its gap 75–80 s: two pieces — a gx:MultiTrack — so no line is drawn across it)
    expect(f.geom?.type).toBe("Multi");
    expect(f.geom?.type === "Multi" && f.geom.g.length).toBe(2);
    expect(f.track).toEqual([0, 1]);
    expect(g.droneOf(sid)?.private).toBe(false);
    const T = g.trackOf(f.id, null)!;
    expect(T.quality.heights).toBe("exact");
    expect(trackDuration(T)).toBeCloseTo(125, 6);
    expect(trackGaps(T)).toEqual([[75, 80]]);
    expect(trackPose(T, 95).camPitch).toBeCloseTo(-90, 6);
    // (the same object asked twice)
    expect(g.trackOf(f.id, null)).toBe(T);
    await g.flush();
    const g2 = new GisService(store, null);
    await g2.load();
    const f2 = g2.trackFeatures()[0]!;
    expect(f2.id).toBe(f.id);
    expect(g2.trackOf(f2.id, null)?.n).toBe(T.n);
  });

  test("a package with a flaw: its source in error, its reason said, no track", async () => {
    const files = await unzip(kmz);
    const m = JSON.parse(new TextDecoder().decode(files.get(DRONE_MANIFEST)!));
    m.flights[0].count += 1;
    files.set(DRONE_MANIFEST, new TextEncoder().encode(JSON.stringify(m)));
    const bad = await zipWrite([...files].map(([name, data]) => ({ name, data })));
    const g = new GisService(memoryStore(), null);
    const sid = await g.addFile("bad.kmz", bad);
    expect(g.sources.get(sid)!.state).toBe("error");
    expect(g.sources.get(sid)!.error).toContain("samples need");
    expect(g.trackFeatures()).toEqual([]);
  });

  test("a KML's gx:Track alone: a line at its height, played once the geoid is in", async () => {
    const kml = `<kml xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Placemark><name>walk</name><gx:Track>
      <altitudeMode>absolute</altitudeMode>
      <when>2026-06-11T16:00:00Z</when><when>2026-06-11T16:00:10Z</when>
      <gx:coord>6.87 45.9 1000</gx:coord><gx:coord>6.871 45.9 1010</gx:coord></gx:Track></Placemark>
      <Placemark><name>plain</name><LineString><coordinates>6 45 0 6.1 45 0</coordinates></LineString></Placemark></Document></kml>`;
    const g = new GisService(memoryStore(), null);
    const sid = await g.addFile("walk.kml", kml);
    expect(g.sources.get(sid)!.notes.join()).not.toContain("tracks");
    const f = g.trackFeatures()[0]!;
    expect(g.trackFeatures().length).toBe(1);
    expect(g.trackOf(f.id, null)).toBeNull();
    const T = g.trackOf(f.id, () => 50)!;
    expect(T.h[1]).toBe(1060);
    expect(T.quality.heights).toBe("sea");
    expect(g.droneOf(sid)).toBeNull();
  });
});

describe("the lines packed for the pass", () => {
  test("segments and curtains relative to the camera, exact to the millimetre far from the Earth's centre", () => {
    const L = makeLine({
      key: "a",
      pts: [
        [2.32, 48.865, 120],
        [2.321, 48.865, 130],
        [2.322, 48.866, 125],
      ],
      rgb: [1, 0.5, 0],
      width: 3,
      ground: [77, 77.5, 78],
    });
    const p0 = geodeticToCart(WGS84_A, WGS84_F, (48.8655 * Math.PI) / 180, (2.321 * Math.PI) / 180, 100) as [number, number, number];
    const P = packLines([L], p0);
    expect(P.nSegs).toBe(2);
    expect(P.nVeil).toBe(12);
    expect(P.segs.length).toBe(2 * SEG_FLOATS);
    expect(P.veil.length).toBe(12 * VEIL_FLOATS);
    // (the second segment's end: its place relative to the camera, against the doubles)
    const q = geodeticToCart(WGS84_A, WGS84_F, (48.866 * Math.PI) / 180, (2.322 * Math.PI) / 180, 125);
    for (let k = 0; k < 3; k++) expect(Math.abs(P.segs[SEG_FLOATS + 3 + k]! - (q[k]! - p0[k]!))).toBeLessThan(1e-3);
    expect(P.segs[10]).toBe(3);
    // (a curtain's foot on the ground, its top on the line)
    expect(P.veil[3]).toBe(1);
    expect(P.veil[2 * VEIL_FLOATS + 3]).toBe(0);
  });
  test("colours: CSS to sRGB, the default otherwise", () => {
    expect(cssRgb("#ff8000", [0, 0, 0])).toEqual([1, 128 / 255, 0]);
    expect(cssRgb("rgba(0, 255, 0, 0.5)", [0, 0, 0])).toEqual([0, 1, 0]);
    expect(cssRgb("teal", [0.1, 0.2, 0.3])).toEqual([0.1, 0.2, 0.3]);
  });
});

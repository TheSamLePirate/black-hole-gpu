// A drone's package (docs/PLAN-DRONE-AAA.md §5, D0): a package as the workshop writes it read back exactly; hostile ones refused
// whole, each with its reason; through a real KMZ (gis/zip.ts) too.

import { describe, expect, test } from "bun:test";
import { DRONE_MANIFEST, DroneError, readDronePackage, readDroneManifest } from "../src/gis/drone-package";
import { TRACK_FIELDS, trackPose } from "../src/gis/track";
import { unzip, zipWrite } from "../src/gis/zip";

const enc = new TextEncoder();

/** A small flight: 50 samples at 10 Hz going east at 5 m/s, 60 m up, the camera 30° down. */
function bin(n = 50): Uint8Array {
  const F = TRACK_FIELDS.length;
  const b = new Uint8Array(n * F * 8);
  const dv = new DataView(b.buffer);
  for (let i = 0; i < n; i++) {
    const t = i / 10;
    const v = [t, 45.9, 6.87 + (5 * t) / 77_550, 1160, 5, 0, 0, 90, -2, 1, 90, -30, 0];
    for (let k = 0; k < F; k++) dv.setFloat64((i * F + k) * 8, v[k]!, true);
  }
  return b;
}

function manifest(over: Record<string, unknown> = {}) {
  return {
    format: "kerr-drone",
    version: 1,
    created: "2026-12-10T01:00:00Z",
    tool: { name: "drone-black-hole", commit: "52c5ac0" },
    private: true,
    heights: { reference: "WGS84", geoid: "EGM2008", ground: "IGN NGF-IGN69 as the sea + EGM2008" },
    flights: [
      {
        id: "f1",
        name: "Orbit",
        start: "2026-06-11T16:33:51Z",
        file: "track/f1.bin",
        count: 50,
        fields: [...TRACK_FIELDS],
        camera: { vfov: 42.9, aspect: 16 / 9 },
        uncertainty: { horizontalM: 2, verticalM: 0.5, yawDeg: 2 },
      },
    ],
    photos: [
      {
        id: "p1",
        name: "Photo 1",
        file: "photos/p1.jpg",
        time: "2026-06-11T16:33:53Z",
        flight: "f1",
        lat: 45.9,
        lon: 6.87,
        h: 1160,
        yaw: 90,
        pitch: -30,
        roll: 0,
        vfov: 53,
        aspect: 4 / 3,
        source: "telemetry",
      },
    ],
    scans: [{ id: "s1", name: "Scan", lods: ["scans/s1/lod0.glb"], origin: { lat: 45.9, lon: 6.87, h: 1100 } }],
    ...over,
  };
}

function files(m: unknown = manifest(), extra: Record<string, Uint8Array> = {}): Map<string, Uint8Array> {
  return new Map<string, Uint8Array>([
    [DRONE_MANIFEST, enc.encode(JSON.stringify(m))],
    ["track/f1.bin", bin()],
    ["photos/p1.jpg", new Uint8Array([0xff, 0xd8, 0xff])],
    ["scans/s1/lod0.glb", enc.encode("glTF")],
    ["doc.kml", enc.encode("<kml/>")],
    ...Object.entries(extra),
  ]);
}

describe("a drone's package", () => {
  test("read back: the manifest, the flight's samples, its pose", () => {
    const P = readDronePackage(files());
    expect(P.manifest.flights[0]!.name).toBe("Orbit");
    expect(P.manifest.private).toBe(true);
    const T = P.tracks[0]!;
    expect(T.n).toBe(50);
    expect(T.quality).toEqual({ heights: "exact", attitude: true, camera: true });
    expect(T.start).toBe(Date.UTC(2026, 5, 11, 16, 33, 51));
    expect(T.vfov).toBe(42.9);
    const p = trackPose(T, 2.45);
    expect(p.camPitch).toBeCloseTo(-30, 6);
    expect(p.h).toBeCloseTo(1160, 3);
    expect(p.lon).toBeCloseTo(6.87 + (5 * 2.45) / 77_550, 8);
  });

  test("through a real KMZ", async () => {
    const kmz = await zipWrite([...files()].map(([name, data]) => ({ name, data, deflate: true })));
    const P = readDronePackage(await unzip(kmz));
    expect(P.tracks.length).toBe(1);
  });

  const m = manifest();
  const flight = m.flights[0]!;
  const hostile: [string, () => Map<string, Uint8Array>, string][] = [
    ["no manifest", () => new Map([["doc.kml", enc.encode("<kml/>")]]), "not a drone package"],
    ["not JSON", () => files(undefined, { [DRONE_MANIFEST]: enc.encode("{nope") }), "not JSON"],
    ["another format", () => files(manifest({ format: "dji" })), 'format: "dji"'],
    ["a later version", () => files(manifest({ version: 2 })), "this game reads version 1"],
    [
      "its columns in another order",
      () => files(manifest({ flights: [{ ...flight, fields: [...TRACK_FIELDS].reverse() }] })),
      "exactly t, lat",
    ],
    ["samples of another count", () => files(manifest({ flights: [{ ...flight, count: 51 }] })), "51 samples need"],
    ["a path out of the package", () => files(manifest({ flights: [{ ...flight, file: "../f1.bin" }] })), "a path inside the package"],
    ["an id twice", () => files(manifest({ scans: [{ ...m.scans[0]!, id: "f1" }] })), "f1 twice"],
    ["a photo of no flight", () => files(manifest({ photos: [{ ...m.photos[0]!, flight: "f9" }] })), "no flight f9"],
    [
      "a file missing",
      () => {
        const f = files();
        f.delete("photos/p1.jpg");
        return f;
      },
      "photos/p1.jpg is not in the package",
    ],
    ["a time without its zone", () => files(manifest({ created: "2026-12-10T01:00:00" })), "with its zone"],
    ["a field out of range", () => files(manifest({ photos: [{ ...m.photos[0]!, pitch: -120 }] })), "pitch: a number in -90…90"],
    ["heights on another datum", () => files(manifest({ heights: { reference: "NGF", geoid: "x" } })), 'heights.reference: "WGS84"'],
    [
      "a sample going back in time",
      () => {
        const b = bin();
        new DataView(b.buffer).setFloat64(10 * TRACK_FIELDS.length * 8, -1, true);
        return files(undefined, { "track/f1.bin": b });
      },
      "flight f1: sample 10",
    ],
  ];
  for (const [what, make, why] of hostile)
    test(`refused whole: ${what}`, () => {
      const f = () => readDronePackage(make());
      expect(f).toThrow(DroneError);
      expect(f).toThrow(why);
    });

  test("the manifest alone: optional parts absent", () => {
    const r = readDroneManifest(manifest({ photos: undefined, scans: undefined }));
    expect(r.photos).toEqual([]);
    expect(r.scans).toEqual([]);
  });
});

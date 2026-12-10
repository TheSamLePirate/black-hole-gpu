import { expect, test } from "bun:test";
import { readDronePackage } from "../src/gis/drone-package";
import { unzip } from "../src/gis/zip";
import { axisOf, enuOf, photoRange, rayMesh, scanMesh } from "./e2e/lib/scan-ray";

// The e2e drone-scan's measure of what a photo looks at (tests/e2e/lib/scan-ray.ts): the range along its axis to the scan. Witnesses:
// a triangle met at its distance, missed beside it and behind; the synthetic scan's roof (20.4 m up) met from straight above, the
// sky missed; the place's east-north-up exact against a known offset.

test("a ray and a triangle: met at its range, missed beside it and behind the eye", () => {
  const pos = [-1, -1, 0, 1, -1, 0, 0, 1, 0];
  const idx = [0, 1, 2];
  expect(rayMesh(pos, idx, [0, 0, 10], [0, 0, -1])).toBeCloseTo(10, 9);
  expect(rayMesh(pos, idx, [3, 0, 10], [0, 0, -1])).toBeNull();
  expect(rayMesh(pos, idx, [0, 0, 10], [0, 0, 1])).toBeNull();
  // (the nearer of two)
  expect(rayMesh([...pos, -1, -1, 4, 1, -1, 4, 0, 1, 4], [0, 1, 2, 3, 4, 5], [0, 0, 10], [0, 0, -1])).toBeCloseTo(6, 9);
});

test("east-north-up about an origin, and a camera's axis", () => {
  const o = { lat: 45, lon: 6, h: 300 };
  const e = enuOf(o, { lat: 45, lon: 6, h: 350 });
  expect(e[0]).toBeCloseTo(0, 6);
  expect(e[1]).toBeCloseTo(0, 6);
  expect(e[2]).toBeCloseTo(50, 6);
  // (1e-4° north: 11.1 m on the WGS84 at 45°)
  expect(enuOf(o, { lat: 45.0001, lon: 6, h: 300 })[1]).toBeCloseTo(11.13, 1);
  const a = axisOf(90, -30);
  expect(a[0]).toBeCloseTo(Math.cos(Math.PI / 6), 9);
  expect(a[1]).toBeCloseTo(0, 9);
  expect(a[2]).toBeCloseTo(-0.5, 9);
});

test("the synthetic scan's roof met from above, the sky missed", async () => {
  const files = await unzip(new Uint8Array(await Bun.file(`${import.meta.dir}/fixtures/drone/eiffel-scan.kmz`).arrayBuffer()));
  const S = readDronePackage(files).manifest.scans[0]!;
  const mesh = await scanMesh(files, S);
  const top = mesh.max[2];
  const c = { lat: S.origin.lat, lon: S.origin.lon };
  const down = { ...c, h: S.origin.h + 50, yaw: 0, pitch: -90 } as Parameters<typeof photoRange>[2];
  const r = photoRange(mesh, S, down);
  expect(r).not.toBeNull();
  expect(r!).toBeGreaterThan(50 - top - 0.5);
  expect(r!).toBeLessThan(50 + 0.5);
  expect(photoRange(mesh, S, { ...down, pitch: 30 })).toBeNull();
});

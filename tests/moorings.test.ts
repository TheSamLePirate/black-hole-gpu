// The boats at anchor (src/game/moorings.ts): in a cove, in the water an anchor finds, near its land, the same for everyone; none in the open sea, on an
// open beach's surf, in a heavy sea; fewer in winter; their bows to the wind. The boats' own shapes: the sails stowed at anchor.
import { expect, test } from "bun:test";
import { type Depth, MOOR_CELL, MOOR_SEA, moorCell, moored, type Mooring, moorShare } from "../src/game/moorings";
import { meshAt, SHIP_MESH, shipSize } from "../src/game/shiptypes";

const D = Math.PI / 180,
  M = 111_195;
const AT = { lat: 43.2, lon: 5.5 };
const cos = Math.cos(AT.lat * D);
/** east, north [m] of the place */
const of = (lat: number, lon: number) => [(lon - AT.lon) * M * cos, (lat - AT.lat) * M] as const;
/** a round cove 900 m across, open to the south, its floor going down 3 % from its shore; the land about it */
const cove: Depth = (lat, lon) => {
  const [e, n] = of(lat, lon);
  if (n < -450) return 40;
  const r = Math.hypot(e, n);
  return r > 450 && n > -300 ? -20 : Math.max((450 - r) * 0.03, 0.1);
};
const all = (depth: Depth) => {
  const out: Mooring[] = [];
  const y = Math.floor(AT.lat / MOOR_CELL),
    x = Math.floor(AT.lon / MOOR_CELL);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) out.push(...moorCell(y + j, x + i, depth).list);
  return out;
};

test("in the cove, in 3 to 12 m of water, apart from one another; the same asked again", () => {
  const list = all(cove);
  expect(list.length).toBeGreaterThan(1);
  for (const q of list) {
    expect(cove(q.lat, q.lon) as number).toBeWithin(3, 12.01);
    expect(Math.hypot(...of(q.lat, q.lon))).toBeLessThan(450);
  }
  for (const a of list)
    for (const b of list) if (a !== b) expect(Math.hypot((a.lat - b.lat) * M, (a.lon - b.lon) * M * cos)).toBeGreaterThan(20);
  expect(all(cove)).toEqual(list);
  expect(new Set(list.map((q) => q.mmsi)).size).toBe(list.length);
});

test("none in the open sea, none off a straight shore's far water, none on land; a water not known yet: not made", () => {
  expect(all(() => 8)).toEqual([]);
  expect(all(() => -5)).toEqual([]);
  expect(moorCell(4320, 550, () => null)).toEqual({ list: [], whole: false });
  // (its depth known on one side alone: those there are, the cell is asked again)
  const half = all((lat, lon) => {
    const d = cove(lat, lon) as number;
    return d > 0 && of(lat, lon)[0] < 0 ? "sea" : d;
  });
  expect(half.length).toBeGreaterThan(0);
  for (const q of half) expect(of(q.lat, q.lon)[0]).toBeGreaterThanOrEqual(0);
});

test("the season and the sea: a summer's many, a winter's few, the south's the other way; a heavy sea none", () => {
  const jul = moorShare(43, 200, 0.3),
    jan = moorShare(43, 20, 0.3);
  expect(jul).toBeGreaterThan(0.9);
  expect(jan).toBeLessThan(0.25);
  expect(moorShare(-34, 20, 0.3)).toBeGreaterThan(0.9);
  expect(moorShare(43, 200, MOOR_SEA + 0.1)).toBe(0);
  expect(moorShare(70, 200, 0.3)).toBe(0);
});

test("its bow to the wind, swinging to its anchor; still; drawn with her sails stowed", () => {
  const q: Mooring = { mmsi: 980_000_101, type: 36, len: 11, lat: 43.2, lon: 5.5, rank: 0 };
  let most = 0;
  for (let t = 0; t < 400; t += 5) {
    const s = moored(q, Math.PI / 2, t);
    most = Math.max(most, Math.abs(s.hdg - 90));
    expect([s.sog, s.lat]).toEqual([0, 43.2]);
  }
  expect(most).toBeWithin(8, 26);
  expect(meshAt(shipSize(36, 11, 3.5).mesh, 0)).toBe("yacht");
  expect(meshAt(shipSize(36, 11, 3.5).mesh, 3)).toBe("sailboat");
  expect(meshAt(shipSize(37, 7, 2.3).mesh, 0)).toBe("motorboat");
});

test("their files: the size the game scales them by, their keel in the water", async () => {
  for (const id of ["yacht", "motorboat"] as const) {
    const raw = Bun.gunzipSync(new Uint8Array(await Bun.file(`assets/traffic/${id}.bin`).arrayBuffer()));
    const [x0, y0, , x1, y1] = new Float32Array(raw.buffer, raw.byteOffset + 16, 6);
    expect(x1! - x0!).toBeWithin(SHIP_MESH[id].beam - 0.1, SHIP_MESH[id].beam + 0.3);
    expect(y1!).toBeCloseTo(SHIP_MESH[id].mast, 0);
    expect(y0!).toBeLessThan(-0.3);
  }
});

import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { buildReplay, replayText } from "./flight/lib/replay";

// A recorded flight replayed (tests/flight/lib/replay.ts — the dashboard's Replay, replay.txt): two craft flown east off Toulon, a
// member 100 m off the right wing and 50 m behind; the tracks in the local frame (east, north, up about the pilot's first place, its
// WGS84 normal), their headings, the events on the same clock, the text a reader without eyes gets.

const D = Math.PI / 180;
type V3 = [number, number, number];

function flight(): string {
  const dir = mkdtempSync(join(tmpdir(), "replay-"));
  const lat = 43.0 * D,
    lon = 6.0 * D;
  const E: V3 = [-Math.sin(lon), Math.cos(lon), 0];
  const U: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const N: V3 = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]];
  const at = (e: number, n: number, h: number) => {
    const p = geodeticToCart(WGS84_A, WGS84_F, lat, lon, h);
    return [0, 1, 2].map((k) => p[k]! + E[k]! * e + N[k]! * n);
  };
  const lines: string[] = [];
  for (let i = 0; i <= 10; i++) {
    const e = 170 * i;
    lines.push(
      JSON.stringify({
        t: 1000 + i,
        wall: i * 1000,
        vessel: i < 5 ? "f35" : "a320",
        own: { p: at(e, 0, 3000), fwd: E, up: U, v: E.map((x) => x * 170) },
        fleet: [
          {
            k: 2,
            type: "f35",
            name: null,
            alive: true,
            dist: 3,
            mode: "form",
            p: at(e - 50, -100, 3000),
            fwd: E,
            up: U,
            v: E.map((x) => x * 170),
          },
        ],
        geo: { altM: 3000 },
      }),
    );
  }
  writeFileSync(join(dir, "telemetry.jsonl"), `${lines.join("\n")}\n`);
  writeFileSync(join(dir, "events.jsonl"), `${JSON.stringify({ t: 1005, kind: "cue", text: "takeover" })}\n`);
  writeFileSync(join(dir, "summary.json"), JSON.stringify({ id: "war-test", verdict: "PASS", why: "ok" }));
  return dir;
}

describe("a flight replayed", () => {
  test("the tracks in the local frame, the headings, the events on the same clock", () => {
    const R = buildReplay(flight());
    expect(R.frames).toHaveLength(11);
    expect(R.crafts.map((c) => c.id)).toEqual(["you", "wing:2"]);
    expect(R.crafts[0]!.types).toEqual(["f35", "a320"]);
    const a = R.frames[10]!.at;
    // (the pilot 1 700 m east, level, heading east; the member 50 m behind, 100 m right — south of an eastward track)
    expect(a.you![0]).toBeCloseTo(1700, -1);
    expect(Math.abs(a.you![1])).toBeLessThan(2);
    expect(Math.abs(a.you![2])).toBeLessThan(1);
    expect(a.you![3]).toBeCloseTo(90, 0);
    expect(a.you![5]).toBeCloseTo(0, 0);
    expect(a["wing:2"]![0]).toBeCloseTo(1650, -1);
    expect(a["wing:2"]![1]).toBeCloseTo(-100, 0);
    expect(R.events[0]!.t).toBe(5);
    expect(R.origin!.lat).toBeCloseTo(43, 3);
  });

  test("the text: the craft, the events, the moments", () => {
    const txt = replayText(buildReplay(flight()));
    expect(txt).toContain("war-test");
    expect(txt).toContain("you: you (the pilot) — f35 → a320");
    expect(txt).toContain("5.0 · cue · takeover");
    expect(txt.split("\n").filter((l) => /^\s+\d+\.\d \|/.test(l)).length).toBeGreaterThan(5);
  });
});

describe("a fight replayed (Sam, 2 Dec 2026: the combat, the missiles, the flares in the 3D viewer)", () => {
  test("its crafts and units as tracks by side, its missiles as tracks by owner, its decoys, rounds and explosions each moment", () => {
    const dir = mkdtempSync(join(tmpdir(), "replay-fight-"));
    const lat = 43.0 * D,
      lon = 6.0 * D;
    const E: V3 = [-Math.sin(lon), Math.cos(lon), 0];
    const U: V3 = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
    const N: V3 = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]];
    const at = (e: number, n: number, h: number) => {
      const p = geodeticToCart(WGS84_A, WGS84_F, lat, lon, h);
      return [0, 1, 2].map((k) => p[k]! + E[k]! * e + N[k]! * n);
    };
    const lines = [0, 1, 2].map((i) =>
      JSON.stringify({
        t: 50 + i,
        own: { p: at(200 * i, 0, 5000), fwd: E, up: U, v: E.map((x) => x * 200) },
        fight: {
          targets: [
            {
              id: 4,
              name: "BANDIT 1",
              kind: "fighter",
              side: "hostile",
              alive: i < 2,
              p: at(3000 + 200 * i, 0, 5000),
              fwd: E,
              up: U,
              v: E.map((x) => x * 200),
            },
            { id: 7, name: "AAA COL", kind: "aaa", side: "hostile", alive: true, p: at(0, 5000, 900), fwd: N, up: U, v: [0, 0, 0] },
          ],
          missiles: i === 1 ? [{ id: 9, kind: "aim9x", owner: "blue", p: at(1500, 0, 5000), v: E.map((x) => x * 700), target: 4 }] : [],
          decoys:
            i === 1
              ? [
                  { kind: "flare", p: at(3100, 0, 4990) },
                  { kind: "chaff", p: at(3100, 0, 4995) },
                ]
              : [],
          rounds: [{ owner: "red", aaa: true, p: at(0, 4000, 2000) }],
          booms: i === 2 ? [{ p: at(3400, 0, 5000), size: 0.6 }] : [],
        },
      }),
    );
    writeFileSync(join(dir, "telemetry.jsonl"), `${lines.join("\n")}\n`);
    const R = buildReplay(dir);
    const C = Object.fromEntries(R.crafts.map((c) => [c.id, c]));
    expect(C["cbt:4"]).toMatchObject({ role: "fight", side: "hostile", name: "BANDIT 1" });
    expect(C["cbt:7"]).toMatchObject({ role: "ground", side: "hostile" });
    expect(C["msl:9"]).toMatchObject({ role: "missile", side: "friend" });
    // (its places in the pilot's frame: the bandit 3 km east, level; downed at the last sample)
    const b = R.frames[0]!.at["cbt:4"]!;
    expect(b[0]).toBeCloseTo(3000, -1);
    expect(Math.abs(b[2])).toBeLessThan(5);
    expect(R.frames[2]!.at["cbt:4"]![7]).toBe(0);
    // (the missile only where it flew; the effects each moment)
    expect(R.frames[0]!.at["msl:9"]).toBeUndefined();
    expect(R.frames[1]!.at["msl:9"]![0]).toBeCloseTo(1500, -1);
    expect(R.frames[1]!.fx!.flares.length).toBe(1);
    expect(R.frames[1]!.fx!.chaff.length).toBe(1);
    expect(R.frames[0]!.fx!.rounds[0]!.red).toBeTrue();
    expect(R.frames[2]!.fx!.booms.length).toBe(1);
  });
});

describe("a flight whose clock was set mid-way (a mission's date)", () => {
  test("its replay's clock never goes back: the jump taken on the wall's step, the events on it", () => {
    const dir = mkdtempSync(join(tmpdir(), "replay-date-"));
    const own = { p: geodeticToCart(WGS84_A, WGS84_F, 43 * D, 6 * D, 3000), fwd: [0, 1, 0], up: [0, 0, 1], v: [0, 200, 0] };
    // (two samples a second apart, then the clock set 3 years back, two more a second apart — the wall going on)
    const ts = [5000, 5001, -9e7, -9e7 + 1];
    writeFileSync(join(dir, "telemetry.jsonl"), `${ts.map((t, i) => JSON.stringify({ t, wall: 1000 * i, own })).join("\n")}\n`);
    writeFileSync(join(dir, "events.jsonl"), `${JSON.stringify({ t: -9e7 + 0.5, kind: "cue", text: "after the jump" })}\n`);
    const R = buildReplay(dir);
    expect(R.frames.map((f) => f.t)).toEqual([0, 1, 2, 3]);
    expect(R.events[0]!.t).toBeCloseTo(2.5, 5);
  });
});

// The airport view's airliners in the replay (Sam, 2 Dec 2026: « que les e2e aéroport capturent chaque position brute/interpolée/
// reconstruite dans le visualiseur 3D »): an A320 on a 3° final over the parked pilot, sampled every half second but present every other
// sample (the audit's 2 Hz against the sampler's), its reports every 4 s (one repeated, one on the ground); its three layers built —
// the drawn track whole (the holes filled), its interpolated twin, each report once —, its phase and ground moments said, its text.
describe("the airport view's airliners: raw, interpolated, drawn", () => {
  test("three layers, the holes filled, each report once, its moments and its text", () => {
    const dir = mkdtempSync(join(tmpdir(), "replay-air-"));
    const lat0 = 51.47,
      lon0 = -0.45;
    const own = geodeticToCart(WGS84_A, WGS84_F, lat0 * D, lon0 * D, 50);
    const lines: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const t = 1000 + i * 0.5;
      // (the final: 4 km out at 210 m, 70 m/s down to the threshold — a 3° slope; touched down at i = 34)
      const out = Math.max(0, 4000 - 70 * i * 0.5);
      const h = 50 + out * Math.tan(3 * D);
      const lon = lon0 - out / (111320 * Math.cos(lat0 * D));
      const p = geodeticToCart(WGS84_A, WGS84_F, lat0 * D, lon * D, h);
      // (its reports on the traffic's clock, before the moment drawn — t − 120 s —: every 4 s, from 870)
      const rt = 870 + Math.floor((i * 0.5) / 4) * 4;
      const ac =
        i % 2 === 0
          ? [
              {
                id: "406a1b",
                td: t - 120,
                cs: "BAW93",
                type: "A320",
                len: 37.6,
                raw: { t: rt, lat: lat0, lon: lon + 0.0001, h: h + 3, g: i >= 34, baro: false, src: "adsb.lol", gs: 70 },
                fit: { lat: lat0, lon: lon + 0.00002, h: h + 1, g: i >= 34, key: "s1", sure: true },
                fin: {
                  p,
                  fwd: [0, 1, 0],
                  up: [0, 0, 1],
                  v: [70, 0, 0],
                  ph: i >= 34 ? "landing" : "approach",
                  g: i >= 34,
                  pv: "observed",
                  over: h - 50,
                  gear: 1,
                  rw: "EGLL 27L>",
                  land: null,
                },
              },
            ]
          : [];
      lines.push(
        JSON.stringify({
          t,
          wall: i * 500,
          vessel: "a320",
          own: { p: own, fwd: [0, 1, 0], up: [0, 0, 1], v: [0, 0, 0] },
          traffic: {
            code: "EGLL",
            mode: "cinema",
            shot: i < 20 ? "chase" : "threshold",
            cur: "406a1b",
            q: [{ id: "406a1b", eta: 20, dep: false, rw: "EGLL 27L" }],
            dropped: 0,
            ac,
          },
        }),
      );
    }
    writeFileSync(join(dir, "telemetry.jsonl"), `${lines.join("\n")}\n`);
    writeFileSync(join(dir, "events.jsonl"), "");
    const R = buildReplay(dir);
    const ids = R.crafts.map((c) => `${c.id}:${c.role ?? ""}`);
    expect(ids).toContain("air:406a1b:traffic");
    expect(ids).toContain("fit:406a1b:fit");
    // (present every other sample — every sample after the holes are filled, but the ends)
    const n = R.frames.filter((F) => F.at["air:406a1b"]).length;
    expect(n).toBe(41);
    // (the reports: one per distinct report time — 870, 874 … — not one per sample)
    const times = new Set((R.raw ?? []).map((x) => x.rt));
    expect((R.raw ?? []).length).toBe(times.size);
    expect(times.size).toBeGreaterThan(3);
    expect((R.raw ?? []).some((x) => x.g)).toBeTrue();
    // (the interpolated place's gap to the drawn one: about 1.5 m — the fixture's)
    const s = R.frames[10]!.air!["406a1b"]!;
    expect(s.fitGap).toBeGreaterThan(0.5);
    expect(s.fitGap).toBeLessThan(5);
    // (t = 1005: drawn at 885, its last report 874 — 11 s behind it, none since)
    expect(s.rawAge).toBe(-11);
    const kinds = R.events.map((e) => e.kind);
    expect(kinds).toContain("air-touchdown");
    expect(kinds).toContain("air-phase");
    expect(kinds).toContain("shot");
    const txt = replayText(R);
    expect(txt).toContain("## Airliners");
    expect(txt).toContain("### BAW93 · A320");
    expect(txt).toMatch(/reports received: \d+/);
    // (the generic moments' table without the airliners: they have their own section)
    expect(txt.split("## Moments")[1]!.split("## Airliners")[0]).not.toContain("air:406a1b");
  });
});

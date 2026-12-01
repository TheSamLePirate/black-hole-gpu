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

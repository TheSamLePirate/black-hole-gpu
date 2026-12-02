import { describe, expect, test } from "bun:test";
import { newDraft } from "../src/game/missionedit";
import { measure, preview, roadPoint, snapRoad, timeline } from "../src/game/missiontools";
import ROUTES from "../src/game/war-routes.json";

// The mission editor's tools (docs/PLAN-GUERRE-AAA.md W11d): the ruler on the WGS84 ellipsoid, the war roads' snap and points, the units'
// preview in time, the timeline.

describe("the editor's tools (W11d)", () => {
  test("the ruler: Toulon → Nice on the ellipsoid, its bearing, its time", () => {
    const m = measure(
      [
        { lat: 43.1242, lon: 5.928 },
        { lat: 43.7102, lon: 7.262 },
      ],
      250,
    );
    console.log(
      `  Toulon → Nice: ${(m.total / 1000).toFixed(2)} km, ${m.legs[0]!.brg.toFixed(1)}°, ${(m.time / 60).toFixed(1)} min at 250 m/s`,
    );
    // (reference: the WGS84 geodesic, 125.2 km on a bearing of some 58°)
    expect(m.total).toBeGreaterThan(124_000);
    expect(m.total).toBeLessThan(126_500);
    expect(m.legs[0]!.brg).toBeGreaterThan(55);
    expect(m.legs[0]!.brg).toBeLessThan(61);
    expect(m.time).toBeCloseTo(m.total / 250, 6);
  });

  test("a road's point and the snap back to it: the same place, the same distance along", () => {
    const len = ROUTES.napoleon.len;
    const p = roadPoint("napoleon", 5000)!;
    const s = snapRoad({ lat: p.lat + 0.0002, lon: p.lon })!;
    console.log(
      `  Napoléon at 5 000 m: ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} — snapped back at ${s.s.toFixed(0)} m, ${s.off.toFixed(0)} m off`,
    );
    expect(s.id).toBe("napoleon");
    expect(Math.abs(s.s - 5000)).toBeLessThan(150);
    expect(snapRoad({ lat: 44.5, lon: 5 })).toBeNull();
    // (past its end: its end)
    const end = roadPoint("napoleon", len + 1000)!;
    const last = ROUTES.napoleon.pts.at(-1)!;
    expect(Math.abs(end.lat - last[0]!)).toBeLessThan(1e-4);
  });

  test("the preview: an aircraft along its flight plan, a vehicle along its road, one appearing later hidden", () => {
    const d = newDraft({ lat: 43, lon: 6 });
    d.units.push(
      {
        id: "a",
        kind: "fighter",
        name: "",
        lat: 43,
        lon: 6,
        alt: 6000,
        hdg: 0,
        speed: 200,
        side: "hostile",
        roles: [],
        route: [{ lat: 43.1, lon: 6 }],
      },
      {
        id: "v",
        kind: "tank",
        name: "",
        lat: 0,
        lon: 0,
        alt: 0,
        hdg: 0,
        side: "hostile",
        roles: [],
        road: { id: "napoleon", s: 0, speed: 10 },
      },
      { id: "l", kind: "drone", name: "", lat: 43, lon: 6, alt: 3000, hdg: 90, side: "hostile", roles: [], appear: 120 },
    );
    const at = (t: number) => Object.fromEntries(preview(d, t).map((x) => [x.id, x]));
    // (the fighter: 11.1 km to its point at 200 m/s — there after 56 s, held)
    expect(at(30).a!.lat).toBeGreaterThan(43.04);
    expect(at(30).a!.lat).toBeLessThan(43.07);
    expect(at(300).a!.lat).toBeCloseTo(43.1, 4);
    const v0 = roadPoint("napoleon", 0)!,
      v60 = roadPoint("napoleon", 600)!;
    expect(at(60).v!.lat).toBeCloseTo(v60.lat, 5);
    expect(at(0).v!.lat).toBeCloseTo(v0.lat, 5);
    expect(at(60).l!.shown).toBe(false);
    expect(at(150).l!.shown).toBe(true);
  });

  test("the timeline: in time order, the end last", () => {
    const d = newDraft({ lat: 43, lon: 6 });
    d.limit = 20;
    d.msgs.push({ at: 30, text: "go" });
    d.units.push({ id: "b", kind: "fighter", name: "B", lat: 43, lon: 6, alt: 6000, hdg: 0, side: "hostile", roles: [], appear: 90 });
    d.extra.push({ id: "w", when: { time: 60 }, do: [{ say: "wave" }] });
    const T = timeline(d);
    expect(T.map((x) => x.t)).toEqual([30, 60, 90, 1200]);
    expect(T.at(-1)!.kind).toBe("end");
  });
});

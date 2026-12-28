// PLAN-CREW-COCKPIT CK1: an aircraft's crew posts — each its views, the flight's phase from the pilot's snapshot, the view a phase calls for.
import { expect, test } from "bun:test";
import { JET_POSTS, phaseOf, phaseView, postViews } from "../src/crew/post";
import { PROFILE_VIEWS } from "../src/crew/profile";

const snap = (o: { agl?: number; speed?: number; vz?: number; gear?: boolean; live?: boolean; ils?: string; hostile?: boolean }) =>
  ({
    flight: { pitch: 0, bank: 0, hdg: 0, agl: o.agl ?? 3000 },
    metrics: { speed: o.speed ?? 200, vz: o.vz ?? 0 },
    arms: o.live === undefined ? null : { live: o.live, sel: "aim120", stores: {}, mode: "TWS", lock: "" },
    radar: {
      mode: "TWS",
      contacts: o.hostile ? [{ id: "cmb:1", name: "SA-11", e: 0, n: 9000, dz: 0, iff: "hostile", locked: false }] : [],
    },
    ils: o.ils ? { id: "LFTH", loc: 0, gs: 0, dme: 5, phase: o.ils } : null,
    sys: { gearDown: !!o.gear },
  }) as unknown as Parameters<typeof phaseOf>[0];

test("the flight's phase: ground, take-off, cruise, a fight, the approach", () => {
  expect(phaseOf(snap({ agl: 1, speed: 5, gear: true }))).toBe("ground");
  expect(phaseOf(snap({ agl: 200, speed: 120, vz: 15, gear: true }))).toBe("takeoff");
  expect(phaseOf(snap({ agl: 6000 }))).toBe("cruise");
  expect(phaseOf(snap({ agl: 6000, live: true, hostile: true }))).toBe("combat");
  // (a room's free fight, no foe about: not a fight)
  expect(phaseOf(snap({ agl: 6000, live: true }))).toBe("cruise");
  expect(phaseOf(snap({ agl: 900, vz: -4, gear: true }))).toBe("approach");
  expect(phaseOf(snap({ agl: 2500, ils: "glide" }))).toBe("approach");
  expect(phaseOf(null)).toBe("cruise");
});

test("each post: its views among the console's, the phase's view one of them", () => {
  const have = PROFILE_VIEWS.jet;
  for (const [id, P] of Object.entries(JET_POSTS)) {
    const v = postViews(id as never, have);
    // (no view taken from a post: until 28 Dec 2026 a navigator had 6 of the 15)
    expect([...v].sort()).toEqual([...have].sort());
    expect(v[0]).toBe(P!.views[0]!);
    for (const ph of Object.values(P!.phase)) expect(v).toContain(ph);
  }
  expect(phaseView("weapons", "combat")).toBe("air");
  expect(phaseView("nav", "approach")).toBe("approach");
  // (a ground station on an aircraft: every view, its own choice)
  expect(postViews("capcom", have)).toEqual(have);
  expect(phaseView("capcom", "combat")).toBeNull();
});

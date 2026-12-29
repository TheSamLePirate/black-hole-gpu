import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import type { MissionSpec } from "../../src/game/mission";
import { setGroundRelief } from "../../src/system/our-surface";
import { type HeldSeen, heldViolations } from "../../src/verify/roomheld-invariants";
import { resetFlights } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";
import { AT, frame, frames, look, mine, raise, setup as world, shut, teardown, type W } from "./room-held-world";
import { startRooms, until } from "./room-world";

// What is told of our craft while its autopilot holds it, and our own screens (docs/PLAN-RESEAU-APPAREILS.md §5, HELD-5 and HELD-6), through the REAL
// room server: its type, its AI wingmen, the mission we lead, what the others do in it — before 29 Dec 2026 all read on the page's controller, which
// shows the one followed —; a debrief come before, during or after, put away over his view, given back at our return, never twice.

setDefaultTimeout(230_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 3);
const { url, stop } = startRooms("heldtold");
afterAll(async () => {
  setGroundRelief("earth", null);
  resetFlights();
  await stop();
});
const bad = (w: W, more: Partial<HeldSeen> = {}) => [...new Set(heldViolations({ ...look(w), ...more }).map((x) => x.id))];
/** `s` seconds of the clock on the wall: the room's messages go by it */
const lasting = async (w: W, s: number, each?: () => void) => {
  for (const t0 = performance.now(); performance.now() - t0 < s * 1000; await Bun.sleep(15)) {
    frame(w);
    each?.();
  }
};
const SPEC: MissionSpec = {
  ...{ v: 1, id: "patrol", title: "Patrol", brief: "", units: [] },
  start: { ...AT, alt: 3000, hdg: 90, speed: 200 },
  objectives: [
    { id: "far", kind: "reach", at: { lat: 40, lon: -100, radius: 2000 }, text: "far" },
    { id: "near", kind: "reach", at: { lat: 41, lon: -100, radius: 2000 }, optional: true, text: "near" },
  ],
};

describe("A7 — what is told of our craft held, and our own screens", () => {
  test("its type, its two wingmen, the mission we lead: told on while another is followed; what he does in it reaches ours, its end waits for us", async () => {
    const w = await world(url, "f35");
    const heard: Record<string, unknown>[] = [];
    try {
      const c = w.run.c;
      w.ana.net.on("event", ({ ev }) => void heard.push(ev as unknown as Record<string, unknown>));
      const last = (kind: string) => heard.filter((e) => e.kind === kind).at(-1);
      c.s.wingmen = 2;
      c.missionStart(SPEC, { lead: true });
      await lasting(w, 0.3);
      expect(c.wing?.list.length).toBe(2);
      w.ns.setFollow(w.slot);
      frames(w, 3);
      expect(w.ns.held.c).not.toBeNull();
      expect([c.mission ?? null, c.wing?.list.length ?? 0]).toEqual([null, 0]);
      heard.length = 0;
      (w.ns as unknown as { msnSent: { at: number } }).msnSent.at -= 11;
      (w.ns as unknown as { fliesSent: { at: number } }).fliesSent.at -= 11;
      await lasting(w, 1.5, () => expect(bad(w)).toEqual([]));
      expect(await until(() => !!last("wng") && !!last("pos") && !!last("msn"), 2000)).toBe(true);
      expect((last("wng")!.w as { k: number }[]).map((x) => x.k)).toEqual([2, 3]);
      expect([last("pos")!.t, last("pos")!.swap]).toEqual(["f35", false]);
      expect((last("msn")!.spec as MissionSpec).id).toBe("patrol");
      // what ours does in it: told
      mine(w, (h) => h.onMissionState?.({ id: "patrol", state: { near: "done" }, status: "flying" }));
      expect(await until(() => !!last("mst"), 2000)).toBe(true);
      // what she does in it: ours too — won by her: its end said in a line, its debrief at our return
      w.ana.net.event({ kind: "mst", st: { id: "patrol", state: { far: "done" }, status: "won" } } as never);
      expect(await until(() => (frame(w), w.screens.waiting.length > 0), 3000)).toBe(true);
      expect([w.screens.shown, w.screens.waiting, w.said.at(-1)]).toEqual([[], ["mission"], "ours: mission over"]);
      expect(mine(w, (h) => h.missionLast?.status)).toBe("won");
      expect(bad(w)).toEqual([]);
      w.ns.setFollow(null);
      frame(w);
      expect([w.screens.shown, w.screens.waiting, c.missionLast?.status]).toEqual([["mission"], [], "won"]);
      expect(c.wing?.list.length).toBe(2);
      expect(bad(w)).toEqual([]);
    } finally {
      teardown(w);
    }
  });

  test(`our screens: come before, meanwhile, closed or not, followed and back in every order — depth ${DEPTH}`, async () => {
    const ACTIONS: ExploreAction<W>[] = [
      { id: "follow", run: (w) => (w.ns.setFollow(w.slot), frames(w, 2)) },
      { id: "back", run: (w) => (w.ns.setFollow(null), frame(w)) },
      { id: "mission-over", run: (w) => mine(w, (c) => void c.onMissionEnd?.({ status: "won" } as never)) },
      { id: "report", run: (w) => raise(w, "report") },
      { id: "close", run: (w) => w.screens.shown.forEach((id) => shut(w, id)) },
      { id: "leave", run: (w) => (w.pilot.leave(), frame(w)) },
    ];
    const causes = new Set<string>();
    let put = 0;
    const r = await exploreAsync<W>({
      setup: () => world(url, "parked"),
      teardown,
      actions: ACTIONS,
      key: (w) => [!!w.ns.held.c, !!w.pilot.room, ...w.screens.shown, "|", ...w.screens.waiting].join(),
      check: (w, action) => {
        if (!action.endsWith(":settled")) return [];
        if (w.screens.waiting.length) put++;
        const out = heldViolations(look(w));
        for (const x of out) causes.add(`${x.id} ${x.why}`);
        return out;
      },
      settle: (w) => frames(w, 2),
      depth: DEPTH,
    });
    console.log(`  screens: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms, put away ${put} times`);
    expect(r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`)).toEqual([]);
    expect([...causes]).toEqual([]);
    expect(put).toBeGreaterThan(3);
  });

  test("witnesses: another's type told, our wingmen or our mission no longer told, a screen over his view, one lost at our return", async () => {
    const w = await world(url, "parked");
    try {
      w.ns.setFollow(w.slot);
      frames(w, 3);
      expect(bad(w)).toEqual([]);
      expect(bad(w, { flies: "a320" })).toEqual(["HELD-5:TOLD"]);
      expect(bad(w, { wings: { n: 2, ago: 3 } })).toEqual(["HELD-5:TOLD"]);
      expect(bad(w, { wings: { n: 0, ago: 3 } })).toEqual([]);
      expect(bad(w, { mission: { id: "patrol", ago: 13 } })).toEqual(["HELD-5:TOLD"]);
      expect(bad(w, { screens: { up: ["mission"], owed: ["mission"] } })).toEqual(["HELD-6:SCREENS"]);
      expect(bad(w, { screens: { up: [], owed: ["mission"] } })).toEqual([]);
      w.ns.setFollow(null);
      frame(w);
      expect(bad(w, { screens: { up: ["mission"], owed: ["mission"] } })).toEqual([]);
      expect(bad(w, { screens: { up: [], owed: ["mission"] } })).toEqual(["HELD-6:SCREENS"]);
    } finally {
      teardown(w);
    }
  });
});

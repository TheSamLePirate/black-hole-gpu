import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import type { MissionSpec } from "../../src/game/mission";
import { gameTools } from "../../src/ai/game-tools";
import { SPACE_MISSIONS } from "../../src/game/spacemissions";
import { NetClient } from "../../src/net/client";
import { type InstrumentSnapshot, readInstruments } from "../../src/net/instruments";
import { fleet } from "../../src/fleet";
import { ourGroundPose } from "../../src/game/place";
import { add, scale } from "../../src/math/vec3";
import { gearHeight, groundVelocity, setGroundRelief } from "../../src/system/our-surface";
import { C_MPS, M_METRES } from "../../src/units";
import { type HeldSeen, heldViolations } from "../../src/verify/roomheld-invariants";
import { overPlace, resetFlights } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";
import { AT, frame, frames, GROUND, look, mine, place, raise, setup as world, shut, teardown, type V3, type W } from "./room-held-world";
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
/** `s` seconds of the clock on the wall — the room's messages go by it — and as long of our flight at least: on a loaded machine a second and a
 *  half held a few frames only, and our mission's clock had not gone a second on */
const lasting = async (w: W, s: number, each?: () => void) => {
  let flown = 0;
  for (const t0 = performance.now(); performance.now() - t0 < s * 1000 || flown < s * 30; await Bun.sleep(15)) {
    frame(w);
    flown++;
    each?.();
  }
};
/** `f` true, our frames going on meanwhile: what is told is told by them. Ten seconds at most — a loaded machine's; at once elsewhere */
const told = (w: W, f: () => boolean, each?: () => void) => until(() => (frame(w), each?.(), f()), 10_000);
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
      expect(await told(w, () => !!last("wng") && !!last("pos") && !!last("msn"))).toBe(true);
      expect((last("wng")!.w as { k: number }[]).map((x) => x.k)).toEqual([2, 3]);
      expect([last("pos")!.t, last("pos")!.swap]).toEqual(["f35", false]);
      expect((last("msn")!.spec as MissionSpec).id).toBe("patrol");
      // what ours does in it: told
      mine(w, (h) => h.onMissionState?.({ id: "patrol", state: { near: "done" }, status: "flying" }));
      expect(await told(w, () => !!last("mst"))).toBe(true);
      // what she does in it: ours too — won by her: its end said in a line, its debrief at our return
      w.ana.net.event({ kind: "mst", st: { id: "patrol", state: { far: "done" }, status: "won" } } as never);
      expect(await told(w, () => w.screens.waiting.length > 0)).toBe(true);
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

  test("ejected, then another followed: he comes down meanwhile, seen by her; back under his canopy, the wheel's hour come, his wreck where it fell", async () => {
    const w = await world(url, "f35", 700, { stepClock: true });
    try {
      const c = w.run.c;
      const heard: { w?: { t?: string }[] }[] = [];
      w.ana.net.on("event", ({ ev }) => void (ev.kind === "wng" && heard.push(ev as never)));
      let eye = 0;
      c.onEjectView = () => void eye++;
      expect(c.eject()).toBeNull();
      // (the page steps him before it places what he left: controller/lens.ts)
      for (let k = 0; k < 90; k++) c.ejectFrame(1 / 30), frame(w);
      expect([eye, !!c.puppet]).toEqual([1, true]);
      const high = c.ejectInfo()!.agl;
      w.ns.setFollow(w.slot);
      frames(w, 3);
      expect([w.ns.held.how, c.ejection ?? null]).toEqual(["ejected", null]);
      expect(w.said.at(-1)).toContain("You have ejected");
      heard.length = 0;
      await lasting(w, 0.3, () => expect(bad(w)).toEqual([]));
      expect(await told(w, () => heard.length > 0)).toBe(true);
      expect(heard.at(-1)!.w!.map((x) => x.t)).toEqual(["ejc"]);
      expect(mine(w, (h) => h.ejectInfo()!.agl)).toBeLessThan(high);
      for (let k = 0; k < 400 && !w.screens.waiting.length; k++) frames(w, 30);
      console.log(`  ejected: down, ${place(w)?.agl.toFixed(1)} m over the ground`);
      expect([w.screens.shown, w.screens.waiting, eye]).toEqual([[], ["ejected"], 1]);
      w.ns.setFollow(null);
      frame(w);
      expect([w.screens.shown, eye, c.ejectInfo()!.landedAt !== null]).toEqual([["ejected"], 2, true]);
      // (the craft he left placed by the page's own controller again)
      expect(c.puppet?.()).toBeTruthy();
      expect(bad(w)).toEqual([]);
    } finally {
      teardown(w);
    }
  });

  for (const his of ["a320", "lander"] as const)
    test(`our Endurance in orbit and our Lander standing, left before; an ${his} followed: both where they were at our return`, async () => {
      const w = await world(url, "f35", undefined, {
        his: { kind: his },
        before: (run) => {
          const g = ourGroundPose("earth", AT.lat + 0.05, AT.lon, 0);
          const up = overPlace("earth", 10, 20, 420, false, "f35").c.activePoseNow()!;
          fleet.setFree(
            "lander",
            { X: g.X, V: groundVelocity("earth", g.X, 0) as V3, ax: run.c.activePoseNow()!.ax },
            0,
            [0, 0, 0],
            "earth",
          );
          fleet.setFree("endurance", { ...up, V: add(groundVelocity("earth", up.X, up.t), scale(up.ax[2], 7200 / C_MPS)) as V3 }, 0);
          run.c.sync();
        },
      });
      try {
        const c = w.run.c;
        const left = structuredClone(fleet.free);
        expect(Object.keys(left).sort()).toEqual(["endurance", "lander"]);
        const where = (id: "lander" | "endurance") => fleet.pose(id, c.nowTime())!.X.map((x) => x * M_METRES);
        const off = () => {
          const now = [where("lander"), where("endurance")];
          const kept = fleet.free;
          fleet.free = left;
          const then = [where("lander"), where("endurance")];
          fleet.free = kept;
          return now.map((p, i) => Math.hypot(...p.map((x, k) => x - then[i]![k]!))) as [number, number];
        };
        w.ns.setFollow(w.slot);
        frames(w, 90);
        expect([w.ns.held.c !== null, fleet.active as string]).toEqual([true, his]);
        w.ns.setFollow(null);
        frames(w, 30);
        expect(fleet.active).toBe("f35");
        expect(Object.keys(fleet.free).sort()).toEqual(["endurance", "lander"]);
        // (the one in orbit reckoned anew from where it is now and then, by the game itself: 0.83 m in as long with nobody followed)
        const [standing, orbiting] = off();
        expect(standing).toBeLessThan(0.01);
        expect(orbiting).toBeLessThan(3);
        expect(bad(w)).toEqual([]);
      } finally {
        teardown(w);
      }
    });

  test("an A320 followed where it stands, on its wheels: no landing of ours reported, then or at our return", async () => {
    const reports: string[] = [];
    const w = await world(url, "f35", undefined, { his: { flags: 3, flight: { ...AT, alt: GROUND + 3, radius: 1, speed: 0 } } });
    try {
      const c = w.run.c;
      c.onFlightReport = (r) => void (r && reports.push(r.title));
      const words: string[] = [];
      c.onPilotMessage = (x) => void words.push(x);
      for (let k = 0; k < 3; k++) {
        w.ns.setFollow(w.slot);
        frames(w, 60);
        expect(w.ns.held.c).not.toBeNull();
        expect(gearHeight("earth", c.activePoseNow()!.X, c.nowTime())).toBeLessThan(20);
        w.ns.setFollow(null);
        frames(w, 60);
      }
      expect(reports).toEqual([]);
      expect(words.filter((x) => /touchdown|landed/i.test(x))).toEqual([]);
      expect(bad(w)).toEqual([]);
    } finally {
      teardown(w);
    }
  });

  test("a crew's console: our craft's figures told on while another is followed, said held, the one followed on its radar; our mission's clock goes on", async () => {
    const w = await world(url, "f35");
    const crew = new NetClient({ url, build: "test", id: { device: `crew-${Date.now()}`, name: "Cléo", colour: "#99ff33" } });
    try {
      const c = w.run.c;
      const got: InstrumentSnapshot[] = [];
      crew.on("event", ({ ev }) => {
        const S = ev.kind === "instruments" ? readInstruments((ev as unknown as { data: unknown }).data) : null;
        if (S) got.push(S);
      });
      await crew.join(w.pilot.room!.code, "instruments");
      expect(await told(w, () => w.pilot.room!.members.length === 3)).toBe(true);
      // (in our hands: the page tells it — main.ts, each frame)
      const page = () => w.ns.instruments(c.flightInfo(), null);
      await lasting(w, 0.6, page);
      expect(await told(w, () => got.length > 0, page)).toBe(true);
      expect(got.at(-1)!.held).toBeUndefined();
      expect(c.spaceMissionBegin(SPACE_MISSIONS[0]!)).toBeTruthy();
      const clock = () => mine(w, (h) => h.spaceMission?.t ?? Number.NaN);
      w.ns.setFollow(w.slot);
      frames(w, 3);
      const t0 = clock();
      got.length = 0;
      await lasting(w, 1.5, page);
      expect(await told(w, () => got.length > 3, page)).toBe(true);
      const S = got.at(-1)!;
      const own = w.ns.heldNow()!;
      expect(S.held).toBe(true);
      expect(S.craft?.id).toBe("f35");
      expect(Math.abs(S.metrics.alt! - own.altM!)).toBeLessThan(60);
      expect(Math.abs(S.metrics.speed! - own.speedMps!)).toBeLessThan(15);
      expect(S.pic).toBeTruthy();
      const about = mine(w, (h) => h.radarObjects.map((o) => o.id).filter((id) => id.startsWith("net:")));
      expect(about).toEqual([`net:${w.slot}`]);
      expect(clock() - t0).toBeGreaterThan(1);
      w.ns.setFollow(null);
      got.length = 0;
      await lasting(w, 0.6, page);
      expect(await told(w, () => got.length > 0, page)).toBe(true);
      expect(got.at(-1)!.held).toBeUndefined();
    } finally {
      crew.close();
      teardown(w);
    }
  });

  test("our H145 held, a crest ahead higher than it flies: climbed over, a hundred metres to spare; its height asked said over the sea", async () => {
    const w = await world(url, "h145", undefined, { stepClock: true });
    try {
      w.ns.setFollow(w.slot);
      frames(w, 3);
      expect(w.ns.held.how).toBe("auto");
      const own = w.ns.heldNow()!;
      expect(Math.abs(own.asked.altM! - own.altM!)).toBeLessThan(20);
      const from = place(w)!;
      const crest = GROUND + from.agl + 150;
      setGroundRelief("earth", (q) => {
        const e = (Math.atan2(q[1], q[0]) - (AT.lon * Math.PI) / 180) * Math.cos((AT.lat * Math.PI) / 180) * 6.371e6;
        const n = (Math.atan2(q[2], Math.hypot(q[0], q[1])) - (AT.lat * Math.PI) / 180) * 6.371e6;
        return Math.max(GROUND, crest - Math.abs(Math.hypot(e, n) - 6000) * 0.4);
      });
      let least = Infinity;
      const gone = () => Math.hypot(...place(w)!.p.map((x, k) => x - from.p[k]!));
      for (let k = 0; k < 400 && !w.ns.held.why && gone() < 8500; k++) {
        frames(w, 30);
        least = Math.min(least, place(w)!.agl);
      }
      console.log(
        `  h145: ${least.toFixed(0)} m over the ground at least, ${gone().toFixed(0)} m on; ${w.ns.held.why ?? "flying"}; ${w.said.slice(1).join(" | ")}`,
      );
      expect(w.ns.held.why).toBeNull();
      expect(gone()).toBeGreaterThan(8000);
      expect(least).toBeGreaterThan(60);
    } finally {
      setGroundRelief("earth", () => GROUND);
      teardown(w);
    }
  });

  test("TARS: he follows a player by name, says how ours is held, takes it back; refused with the reason in a fight", async () => {
    const w = await world(url, "f35");
    try {
      const net = {
        ...{ net: w.pilot, session: w.ns, follow: (slot: number) => w.ns.setFollow(slot) ?? "followed" },
        ...{ takeBack: () => w.ns.boardToggle() ?? "", held: () => w.ns.heldNow() },
      };
      const T = gameTools({ settings: w.run.c.s, camera: w.run.c, tools: {}, log: () => [], net } as unknown as Parameters<
        typeof gameTools
      >[0]);
      const ask = async (a: Record<string, unknown>) =>
        JSON.stringify(await T.find((x) => x.name === "room")!.run(a, new AbortController().signal));
      expect(await ask({ action: "status" })).not.toContain("following");
      expect(await ask({ action: "follow", name: "ana" })).toContain("followed");
      frames(w, 30);
      const said = await ask({ action: "status" });
      expect(said).toContain('"following":"Ana"');
      const own = w.ns.heldNow()!;
      expect([own.craft, own.how, own.lost, own.danger]).toEqual(["F-35B", "auto", null, null]);
      expect(Math.abs(own.altM! - own.asked.altM!)).toBeLessThan(60);
      expect(own.speedMps!).toBeGreaterThan(150);
      expect(said).toContain(`"altM":${own.asked.altM}`);
      expect(await ask({ action: "take_back" })).toContain("yours again");
      frame(w);
      expect([w.ns.held.c, w.ns.heldNow(), w.run.c.jetModes.alt === null]).toEqual([null, null, false]);
    } finally {
      teardown(w);
    }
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

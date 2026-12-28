import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { axesQuat, kindIndex } from "../../src/controller/netcraft";
import { launchSource } from "../../src/controller/launchfx";
import { padFrames } from "../../src/controller/launchpad";
import { besidePad, padClock, padTold, readPadTold } from "../../src/controller/padroom";
import { ourGroundPose } from "../../src/game/place";
import { VEHICLE } from "../../src/launch/layout";
import { PAD_CLOSED, VEHICLE_AXES } from "../../src/launch/parts";
import { dirToEarth, toEarth } from "../../src/launch/sites";
import { NetClient } from "../../src/net/client";
import { emptyVisual, type ShuttleVisual } from "../../src/net/proto";
import { netFrame } from "../../src/controller/netcraft";
import { padRoomViolations } from "../../src/verify/padroom-invariants";
import { M_SECONDS } from "../../src/units";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";
import { teardownWorld } from "./flight-world";
import { type NetSessionT, page, pilotSession, startRooms, until } from "./room-world";

// Two Space Shuttles and the two launch pads, through the REAL room server (docs/PLAN-RESEAU-APPAREILS.md A2): the pilot's game — its real
// NetSession on the Shuttle's controller — and Ana, a player without a screen whose Shuttle's samples and pad's words are the ones a page
// sends (she joins first: her slot is under ours, a pad met by both is hers). Ours set on a pad, its count started, held, another room, out
// of it; hers on 39A, on 39B, climbing, her boosters let go, her tank, gone, or an older page's that says nothing of its pad — in every order
// up to the depth —, judged by src/verify/padroom-invariants.ts RPAD-1…6. Then her whole launch in its order, and the witnesses.

setDefaultTimeout(600_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const { url, stop } = startRooms("pads");
afterAll(async () => {
  resetFlights();
  await stop();
});

type Stage = "off" | "standA" | "standB" | "old" | "climb" | "core" | "orbit";
interface W {
  run: Run;
  ns: NetSessionT;
  pilot: NetClient;
  ana: NetClient;
  stage: Stage;
  pad: 0 | 1;
  /** when her boosters lit [the room's s] */
  lift: number;
  letGo: { boosters: number; tank: number };
  timer: ReturnType<typeof setInterval>;
}
const block = (o: Partial<ShuttleVisual>): ShuttleVisual => ({
  ...{ bay: 0, elevon: [0, 0], flap: 0, tank: false, boosters: false, main: [0, 0, 0], srb: 0 },
  ...{ ku: false, ring: false, probes: [false, false], gone: { arm: false, ku: false }, chute: null },
  ...o,
});
/** her Shuttle's sample now */
function sample(w: Pick<W, "stage" | "pad" | "ana">) {
  const F = padFrames()[w.pad]!;
  const up = { off: 0, standA: 0, standB: 0, old: 0, climb: 9_000, core: 60_000, orbit: 118_000 }[w.stage];
  const speed = { off: 0, standA: 0, standB: 0, old: 0, climb: 500, core: 1500, orbit: 7000 }[w.stage];
  const [left, top, nose] = VEHICLE_AXES.map((a) => dirToEarth(F, a)) as unknown as [number[], number[], number[]];
  const on = up === 0;
  const S =
    w.stage === "old"
      ? undefined
      : block({
          ...{ tank: w.stage !== "orbit", boosters: on || w.stage === "climb" },
          main: w.stage === "climb" || w.stage === "core" ? [1, 1, 1] : [0, 0, 0],
          srb: w.stage === "climb" ? 1 : 0,
        });
  return {
    ...{ frame: 0, body: 0, kind: kindIndex("shuttle"), flags: on ? 1 : 0 },
    p: toEarth(F, [VEHICLE[0], VEHICLE[1], VEHICLE[2] + up]) as [number, number, number],
    v: dirToEarth(F, [0, 0, speed]) as [number, number, number],
    q: axesQuat(nose as never, top as never, left.map((x) => -x) as never),
    ...{ w: [0, 0, 0] as [number, number, number], a: [0, 0, 0] as [number, number, number] },
    vis: { ...emptyVisual(), throttle: w.stage === "climb" || w.stage === "core" ? 1 : 0, ...(S ? { shuttle: S } : {}) },
  };
}
let devices = 0;
async function setup(): Promise<W> {
  const run = flight(ourGroundPose("earth", 28.615, -80.69, 0), false, "shuttle");
  run.c.onJetStart = () => {};
  const id = ++devices;
  const ana = new NetClient({ url, build: "test", id: { device: `ana-${id}`, name: "Ana", colour: "#33ccff" } });
  const pilot = new NetClient({ url, build: "test", id: { device: `pil-${id}`, name: "Pia", colour: "#ff8800" } });
  const { code } = await ana.create(`PADS${id}`, run.c.nowTime());
  await pilot.join(code);
  const w = { run, pilot, ana, stage: "off", pad: 0, lift: 0, letGo: { boosters: 0, tank: 0 } } as unknown as W;
  w.timer = setInterval(() => {
    if (w.stage !== "off" && ana.room && Number.isFinite(ana.roomNow())) ana.sendCraft(sample(w));
  }, 33);
  if (!(await until(() => pilot.room?.members.length === 2 && pilot.clock.synced && ana.clock.synced, 3000)))
    throw new Error("the two not met in the room");
  w.ns = pilotSession(run, pilot);
  return w;
}
function teardown(w: W) {
  clearInterval(w.timer);
  w.ana.close();
  w.pilot.close();
  page(() => w.ns.frame(1 / 60));
  w.run.c.loose = [];
  teardownWorld(w.run);
}
/** a frame of the page: the session's, then the pads' */
const frame = (w: W, dt = 1 / 60) => {
  // (the scene on the room's clock, as the page's own setDate puts it)
  const t = w.pilot.room ? w.pilot.roomNow() : Number.NaN;
  if (Number.isFinite(t)) w.run.c.time = w.run.c.shipTime = t / M_SECONDS;
  page(() => w.ns.frame(dt));
  w.run.c.padStep(dt);
  w.run.c.ascentLoose(dt);
};
const heard = (w: W, f: () => boolean) =>
  until(() => {
    frame(w);
    return f();
  }, 1500);
const shipOf = (w: W) => netFrame.ships.find((s) => s.slot === w.ana.room?.slot && !s.ghost);

/** Ana goes to a stage: her samples from now, her pad told as her page would. */
async function ana(w: W, stage: Stage, pad: 0 | 1 = w.pad): Promise<string | null> {
  if (!w.ana.room) return "Ana gone";
  const was = w.stage;
  // (a flight begins on a pad and goes on in its order)
  if (stage === "climb" && was !== "standA" && was !== "standB") return "not on a pad";
  if (stage === "core" && was !== "climb") return "no boosters";
  if (stage === "orbit" && was !== "core") return "no tank";
  w.stage = stage;
  w.pad = pad;
  if (stage === "climb") w.lift = w.ana.roomNow();
  if (stage === "core") w.letGo.boosters++;
  if (stage === "orbit") w.letGo.tank++;
  const pose = { ...PAD_CLOSED, rss: 1 };
  const id = padFrames()[pad]!.site.id;
  const v =
    stage === "old" || stage === "orbit"
      ? null
      : {
          id,
          who: stage === "climb" || stage === "core" ? "gone" : "flown",
          pose,
          goal: pose,
          t: null,
          lift: stage === "climb" || stage === "core" ? w.lift : null,
        };
  if (stage !== "old" || was !== "off") w.ana.event({ kind: "pad", v } as never);
  const slot = w.ana.room.slot;
  const ok = await heard(w, () => {
    const s = shipOf(w);
    const S = s?.state.vis.shuttle;
    if (!s || (stage === "old") !== !S || (v === null) !== !w.run.c.pads.room.told.has(slot)) return false;
    if (v && w.run.c.pads.room.told.get(slot)!.id !== id) return false;
    const far = Math.hypot(...s.state.p.map((x, k) => x - sample(w).p[k]!));
    return far < 200 && (!S || (S.tank === (stage !== "orbit") && S.srb > 0.5 === (stage === "climb")));
  });
  return ok ? null : `Ana's ${stage} not seen`;
}
const said = async (w: W, stage: Stage, pad?: 0 | 1) => {
  const no = await ana(w, stage, pad);
  if (no?.endsWith("not seen") && w.pilot.room) throw new Error(no);
  return no;
};
const ACTIONS: ExploreAction<W>[] = [
  { id: "place:39a", run: (w) => w.run.c.padPlace("lc39a") },
  { id: "place:39b", run: (w) => w.run.c.padPlace("lc39b") },
  { id: "count", run: (w) => w.run.c.padDo("start", { from: 40 }) },
  { id: "ana:39a", run: (w) => said(w, "standA", 0) },
  { id: "ana:39b", run: (w) => said(w, "standB", 1) },
  { id: "ana:old", run: (w) => said(w, "old", 0) },
  { id: "ana:climb", run: (w) => said(w, "climb") },
  { id: "ana:boosters", run: (w) => said(w, "core") },
  { id: "ana:tank", run: (w) => said(w, "orbit") },
  { id: "ana:leaves", run: (w) => (w.ana.leave(), heard(w, () => w.pilot.room?.members.length !== 2)) },
  {
    id: "leave",
    run: (w) => {
      w.pilot.leave();
      frame(w);
    },
  },
];
const seen = (w: W) => ({
  me: w.pilot.room?.slot ?? null,
  others: (w.pilot.room?.members ?? []).map((m) => m.slot).filter((s) => s !== w.pilot.room?.slot),
  letGo: w.letGo,
});
const judge = (w: W) => padRoomViolations(w.run.c, seen(w));

describe("A2 — two Shuttles and the launch pads in a room, through the real server", () => {
  test(`ours set on a pad, its count, Ana's on either, climbing, letting go, an older page's, the leaves — depth ${DEPTH}`, async () => {
    const causes = new Map<string, string[]>();
    let path: string[] = [];
    const r = await exploreAsync<W>({
      setup: () => {
        path = [];
        return setup();
      },
      teardown,
      actions: ACTIONS.map((a) => ({ id: a.id, run: (w: W) => (path.push(a.id), a.run(w)) })),
      key: (w) => {
        const P = w.run.c.pads;
        return [P.on, P.count ? (P.count.running ? "runs" : "held") : "-", w.stage, w.pad, w.pilot.room ? "in" : "out", !!w.ana.room].join(
          "|",
        );
      },
      check: (w, action) => {
        if (!action.endsWith(":settled")) return [];
        const out = judge(w);
        for (const x of out) if (!causes.has(`${x.id} ${x.why}`)) causes.set(`${x.id} ${x.why}`, [...path]);
        return out;
      },
      settle: (w) => {
        for (let k = 0; k < 3; k++) frame(w, 1 / 3);
      },
      depth: DEPTH,
    });
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join(""),
    );
    expect(r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`)).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
    // (it reached: both pads, a climb, both let go)
    expect(r.states).toBeGreaterThan(20);
  });

  test("her whole launch: her pad hers, seen climbing with her flames, her boosters then her tank falling away, once", async () => {
    const w = await setup();
    try {
      const c = w.run.c;
      const clean = () => expect(judge(w)).toEqual([]);
      expect(await ana(w, "standA", 0)).toBeNull();
      // (we ask for hers: the other, said)
      expect(c.padPlace("lc39a")).toContain("Ana");
      expect(c.pads.on).toBe("lc39b");
      const s = shipOf(w)!;
      const B = besidePad(s, padFrames(), 1);
      expect(typeof B === "object" && B?.pad === "lc39a" && B.away > 400 && B.away < 700).toBe(true);
      frame(w, 1 / 3);
      clean();
      expect(await ana(w, "climb")).toBeNull();
      frame(w, 1 / 3);
      clean();
      expect(besidePad(shipOf(w)!, padFrames(), 1)).toBe("climbing");
      // (hers played — ours stands, no count under way)
      const L = launchSource(c)!;
      expect([L.slot, L.standing, L.level]).toEqual([w.ana.room!.slot, false, [1, 1, 1, 1, 1]]);
      expect(L.at[2]).toBeGreaterThan(8_000);
      expect(c.loose.length).toBe(0);
      expect(await ana(w, "core")).toBeNull();
      frame(w, 1 / 3);
      expect(c.loose.map((q) => [q.id, q.by])).toEqual([
        ["shuttle-srb", w.ana.room!.slot],
        ["shuttle-srb", w.ana.room!.slot],
      ]);
      clean();
      expect(launchSource(c)!.level.slice(3)).toEqual([0, 0]);
      for (let k = 0; k < 5; k++) frame(w, 1 / 3);
      expect(c.loose.length).toBe(2);
      expect(await ana(w, "orbit")).toBeNull();
      frame(w, 1 / 3);
      expect(c.loose.map((q) => q.id).sort()).toEqual(["shuttle-srb", "shuttle-srb", "shuttle-tank"]);
      expect(launchSource(c)?.slot ?? null).toBeNull();
      clean();
      // (nothing of hers touched ours)
      expect([c.pads.on, c.pads.count, c.ascent]).toEqual(["lc39b", null, null]);
    } finally {
      teardown(w);
    }
  });

  test("both stood on 39A before they met: ours, the later comer's, goes to 39B; its count running, it stays", async () => {
    const w = await setup();
    try {
      w.run.c.padPlace("lc39a");
      expect(await ana(w, "standA", 0)).toBeNull();
      frame(w);
      expect(w.run.c.pads.on).toBe("lc39b");
      expect(judge(w)).toEqual([]);
      // (both taken: said, nothing moved)
      const bob = w.run.c.pads.room;
      bob.hear(7, readPadTold({ ...padTold(w.run.c)!, id: "lc39b" }));
      expect(w.run.c.padPlace("lc39a")).toContain("#7");
      expect(w.run.c.pads.on).toBe("lc39b");
      bob.drop(7);
    } finally {
      teardown(w);
    }
    const v = await setup();
    try {
      v.run.c.padPlace("lc39a");
      v.run.c.padDo("start", { from: 40 });
      expect(await ana(v, "standA", 0)).toBeNull();
      frame(v);
      expect(v.run.c.pads.on).toBe("lc39a");
      expect(padClock(v.run.c, v.ana.room!.slot)).toBeNull();
    } finally {
      teardown(v);
    }
  });

  test("witnesses: each invariant sees the defect injected for it, and nothing else before", async () => {
    const w = await setup();
    try {
      const c = w.run.c;
      const ids = () => [...new Set(judge(w).map((x) => x.id))];
      await ana(w, "standA", 0);
      c.padPlace("lc39b");
      frame(w);
      expect(ids()).toEqual([]);
      const slot = w.ana.room!.slot;
      const R = c.pads.room;
      const told = R.told.get(slot)!;
      // RPAD-1: hers said to be on ours, ours not moved
      R.told.set(slot, { ...told, id: "lc39b" });
      expect(ids()).toContain("RPAD-1:ONE-A-PAD");
      // RPAD-2: the scenery's stack drawn in hers
      R.told.set(slot, { ...told, who: "parked" });
      const ships = c.padShips;
      const tank = ships.call(c).find((s) => s.id === "shuttle-tank" && s.pad?.id === 1)!;
      R.told.set(slot, told);
      expect(ids()).toEqual([]);
      c.padShips = (() => [...ships.call(c), { ...tank, pad: { ...tank.pad!, id: 0 } }]) as never;
      expect(ids()).toEqual(["RPAD-2:ONE-STACK"]);
      c.padShips = ships;
      // RPAD-3: a booster of hers falling, let go by nobody
      const q = { id: "shuttle-srb", by: slot, x: [7e6, 0, 0], v: [0, 0, 0], axes: [], w: [0, 0, 0], ballistic: 1, t: 0, fresh: true };
      c.loose.push(q as never);
      expect(ids()).toEqual(["RPAD-3:LET-GO"]);
      c.loose = [];
      // RPAD-4: a player's kept, gone from the room
      R.told.set(6, { ...told, who: "gone" });
      expect(ids()).toContain("RPAD-4:PRESENT");
      R.told.delete(6);
      // RPAD-5: her engines past all
      await ana(w, "climb");
      frame(w);
      expect(ids()).toEqual([]);
      const S = shipOf(w)!.state.vis.shuttle!;
      const lit = S.srb;
      S.srb = 3;
      expect(ids()).toEqual(["RPAD-5:LAUNCH"]);
      S.srb = lit;
      expect(ids()).toEqual([]);
      // RPAD-6: a part of our pad told past its end
      c.pads.at.lc39b.pose.rss = 1.5;
      expect(ids()).toEqual(["RPAD-6:TOLD"]);
    } finally {
      teardown(w);
    }
  });
});

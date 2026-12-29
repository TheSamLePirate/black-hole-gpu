import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { gameTools } from "../../src/ai/game-tools";
import { kindOf } from "../../src/controller/netcraft";
import { fleet } from "../../src/fleet";
import { droneApi } from "../../src/drone/api";
import { ourGroundPose } from "../../src/game/place";
import { heliApi } from "../../src/heli/api";
import { add, scale } from "../../src/math/vec3";
import { HeldGuard, handsOff } from "../../src/game/heldpilot";
import { runBot } from "../../src/net/bot";
import { NetClient } from "../../src/net/client";
import { gearHeight, groundVelocity, setGroundRelief, toBodyFixed } from "../../src/system/our-surface";
import { C_MPS, M_METRES, M_SECONDS } from "../../src/units";
import type { VesselId } from "../../src/vessels";
import { type HeldSeen, heldViolations } from "../../src/verify/roomheld-invariants";
import { advanceFrameClock } from "../../src/frameclock";
import { flight, overPlace, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";
import { teardownWorld } from "./flight-world";
import { type NetSessionT, page, pilotSession, startRooms, until } from "./room-world";

// Our craft held by its autopilot while another player is followed (docs/PLAN-RESEAU-APPAREILS.md §5), through the REAL room server: our own
// NetSession on our craft's controller — a jet, an airliner, a helicopter, a drone in the air over Edwards, a jet standing there, a Ranger in orbit —
// and Ana, a player without a screen, in an A320 on a circle. Followed, let go, an order given meanwhile, the scene's clock set, she leaves, we leave, in
// every order up to the depth, judged by src/verify/roomheld-invariants.ts HELD-1, 3, 4, 5, 7, 8. Then the ridge ahead, and the witnesses.

setDefaultTimeout(230_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const { url, stop } = startRooms("held");
const AT = { lat: 34.905, lon: -117.884 };
const GROUND = 700;
afterAll(async () => {
  setGroundRelief("earth", null);
  resetFlights();
  await stop();
});

type V3 = [number, number, number];
const OURS = ["f35", "a320", "h145", "drone", "parked", "orbit"] as const;
type Ours = (typeof OURS)[number];
interface W {
  ours: Ours;
  kind: VesselId;
  run: Run;
  ns: NetSessionT;
  pilot: NetClient;
  ana: Awaited<ReturnType<typeof runBot>>;
  slot: number;
  here: boolean;
  tools: ReturnType<typeof gameTools>;
  said: string[];
  left: string[];
  /** our place last looked at, when [s of the scene flown] */
  was: V3 | null;
  flown: number;
  wasAt: number;
  sent: HeldSeen["sent"];
  sentAt: number;
  report: string | null;
  idle: number;
  seenAt: number;
  order: HeldSeen["order"];
}
let devices = 0;

/** in the air at 200 m/s eastwards, `h` over the ground */
function airborne(id: VesselId, h: number, speed = 200): Run {
  const run = overPlace("earth", AT.lat, AT.lon, h / 1e3, false, id);
  const s = run.s;
  const P = run.c.activePoseNow()!;
  const g = groundVelocity("earth", P.X, P.t);
  s.flightMode = "plane";
  const v = add(g, scale(P.ax[2], speed / C_MPS)) as V3;
  run.c.gearInit = true;
  run.c.gearDown = false;
  run.c.gearExt = 0;
  run.c.setPilot(true);
  const { setHomePose } = require("../../src/camera") as typeof import("../../src/camera");
  setHomePose(s, P.X, P.ax[2], P.ax[1], v);
  run.c.sync();
  return run;
}

function ourCraft(ours: Ours, h = 2300): Run {
  resetFlights();
  setGroundRelief("earth", () => GROUND);
  if (ours === "f35" || ours === "a320") {
    const run = airborne(ours, h);
    run.c.pilot.throttle = 0.6;
    return run;
  }
  if (ours === "orbit") {
    const run = overPlace("earth", 10, 20, 420, false, "ranger");
    const P = run.c.activePoseNow()!;
    const { setHomePose } = require("../../src/camera") as typeof import("../../src/camera");
    const g = groundVelocity("earth", P.X, P.t);
    setHomePose(run.s, P.X, P.ax[2], P.ax[1], add(g, scale(P.ax[2], 7200 / C_MPS)) as V3);
    run.c.sync();
    return run;
  }
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  if (ours === "h145") {
    const why = heliApi(run.c).fly("h145") ?? heliApi(run.c).air({ lat: AT.lat, lon: AT.lon, h: 1500, hdg: 0, speed: 40 });
    if (why) throw new Error(why);
  }
  if (ours === "drone") {
    const D = droneApi(run.c);
    const why = D.fly();
    if (why) throw new Error(why);
    // (up some metres, its motors turning)
    run.fly(1);
    D.arm(true);
    run.fly(0.3);
    run.c.pilot.throttle = 0.6;
    run.fly(2);
  }
  return run;
}

async function setup(ours: Ours, h?: number): Promise<W> {
  const run = ourCraft(ours, h);
  const c = run.c;
  c.onJetStart = () => {};
  const id = ++devices;
  const pilot = new NetClient({ url, build: "test", id: { device: `held-${id}`, name: "Pia", colour: "#ff8800" } });
  const { code } = await pilot.create(`HELD${id}`, c.nowTime() * M_SECONDS);
  const ana = await runBot({ url, room: code, name: "Ana", kind: "a320", flight: { ...AT, alt: 4000, radius: 6000, speed: 200 } });
  const slot = ana.net.room!.slot;
  if (!(await until(() => pilot.clock.synced && !!pilot.remotes.track(slot), 5000))) throw new Error("Ana not heard");
  const ns = pilotSession(run, pilot);
  // (a craft chosen is set down on a runway by the page: a placing, which gives ours back — game/tools.ts placeAt)
  c.onJetStart = () => ns.setFollow(null);
  const w = { ours, kind: fleet.active, run, ns, pilot, ana, slot, here: true, said: [], left: Object.keys(fleet.free) } as unknown as W;
  Object.assign(w, { was: null, flown: 0, wasAt: 0, sent: null, sentAt: 0, idle: 0, seenAt: Number.NaN, report: null, order: null });
  const d = (ns as unknown as { d: Record<string, unknown> }).d;
  d.toast = (s: string) => void w.said.push(s);
  // (his kind taken as the page's tools take it)
  d.tools = {
    ...(d.tools as object),
    set: (k: string, v: VesselId) => void ((c.s as unknown as Record<string, unknown>)[k] = v),
  };
  c.onFlightReport = (r) => void (r && w.ours !== "parked" && (w.report = r.title));
  const send = pilot.sendCraft.bind(pilot);
  pilot.sendCraft = (s) => {
    if (s.kind !== 4) (w.sent = s.frame === 0 ? { kind: kindOf(s.kind) ?? "?", p: s.p } : null), (w.sentAt = w.flown);
    return send(s);
  };
  w.tools = gameTools({
    ...{ settings: c.s, camera: c, tools: {}, log: () => [], autoWhy: () => "", key: () => {} },
    heldRefusal: () => ns.heldRefusal(),
  } as unknown as Parameters<typeof gameTools>[0]);
  frames(w, 3);
  return w;
}
function teardown(w: W) {
  w.ana.stop();
  w.pilot.close();
  page(() => w.ns.frame(1 / 60));
  teardownWorld(w.run);
}
/** a frame of the page (sim.ts step, then the session's) */
const frame = (w: W, dt = 1 / 30) => {
  const c = w.run.c;
  advanceFrameClock(dt * 1000);
  w.ns.held.step(dt, c.time);
  if (!c.puppetStep(dt)) c.flyShip(dt, null as never);
  if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
  w.flown += dt;
  // (of the scene's time: the room eases our clock onto its own, and these frames run faster than its hour)
  const now = c.nowTime() * M_SECONDS;
  const gone = Math.min(Math.max(now - w.seenAt, 0), dt * 2);
  w.seenAt = now;
  w.idle = w.ns.held.run(handsOff) ? w.idle + (gone || 0) : 0;
  page(() => w.ns.frame(dt));
};
const frames = (w: W, n: number) => {
  for (let k = 0; k < n; k++) frame(w);
};

/** ours, whoever flies it */
const mine = <T>(w: W, f: (c: Run["c"]) => T): T => w.ns.held.run(f) ?? f(w.run.c);
const place = (w: W) =>
  mine(w, (c) => {
    const P = c.activePoseNow();
    return P && { p: toBodyFixed("earth", P.X, P.t).map((x) => x * M_METRES) as V3, agl: gearHeight("earth", P.X, P.t) };
  });
/** another kind followed: `was` the place at the last look, moved on */
const look = (w: W): HeldSeen => {
  const now = place(w);
  const H = w.ns.held;
  const seen: HeldSeen = {
    ...{ page: w.run.c, held: H.c, following: !!w.ns.follow && w.run.c.followsOther },
    ...{ ours: w.kind, flown: fleet.active, heldKind: H.run(() => fleet.active) },
    ...{ at: now?.p ?? null, was: w.was, dt: w.flown - w.wasAt, vMax: w.ours === "orbit" ? 9000 : 420 },
    ...{
      agl: w.ours === "parked" || mine(w, (c) => !!c.droneRun?.flight.onGround) ? 0 : (now?.agl ?? 0),
      lost: !!H.why || !!mine(w, (c) => c.airFlight.failure),
    },
    ...{ free: Object.keys(fleet.free), left: w.left },
    ...{ sent: w.pilot.room ? w.sent : null, sentAgo: w.flown - w.sentAt, report: w.report, order: w.order, idle: w.idle },
  };
  w.was = now?.p ?? null;
  w.wasAt = w.flown;
  return seen;
};
const ask = async (w: W) => {
  if (!w.ns.held.c) return;
  const before = w.run.c.pilot.throttle;
  const tool = w.tools.find((x) => x.name === "controls")!;
  let refused = false;
  try {
    await tool.run({ throttle: 0.91 }, new AbortController().signal);
  } catch (e) {
    refused = String((e as Error).message).length > 20;
  }
  w.order = { refused, did: w.run.c.pilot.throttle !== before };
};
const ACTIONS: ExploreAction<W>[] = [
  { id: "follow", run: (w) => (w.ns.setFollow(w.slot), frames(w, 3)) },
  { id: "unfollow", run: (w) => w.ns.setFollow(null) },
  { id: "take-back", run: (w) => void (w.ns.follow && w.ns.boardToggle()) },
  { id: "order", run: ask },
  {
    id: "clock",
    run: (w) =>
      void ((w.ns as unknown as { setClock(t: number): void }).setClock(
        w.run.c.nowTime() + 1800 / M_SECONDS,
      ), // (in orbit the Earth has turned under it: no jump of its own)
      (w.was = w.ours === "orbit" ? null : w.was)),
  },
  {
    id: "ana:leaves",
    run: async (w) => {
      w.ana.stop();
      w.here = false;
      await until(() => (frame(w), w.pilot.room?.members.length !== 2), 2500);
    },
  },
  { id: "leave", run: (w) => (w.pilot.leave(), frame(w)) },
];

describe("A7 — our craft held by its autopilot while another player is followed", () => {
  for (const ours of OURS)
    test(`our ${ours}: followed, let go, ordered, the clock set, the leaves, in every order — depth ${DEPTH}`, async () => {
      const causes = new Map<string, string[]>();
      let path: string[] = [];
      let held = 0;
      const r = await exploreAsync<W>({
        setup: () => ((path = []), setup(ours)),
        teardown,
        actions: ACTIONS.map((a) => ({ id: a.id, run: (w: W) => (path.push(a.id), a.run(w)) })),
        key: (w) => [!!w.ns.follow, !!w.ns.held.c, w.pilot.room ? "in" : "out", w.here, !!w.order].join("|"),
        check: (w, action) => {
          if (!action.endsWith(":settled")) return [];
          if (w.ns.held.c) held++;
          const out = heldViolations(look(w));
          for (const x of out) if (!causes.has(x.id)) causes.set(`${x.id} ${x.why}`, [...path]);
          return out;
        },
        settle: (w) => frames(w, 20),
        depth: DEPTH,
      });
      console.log(
        `  ${ours}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms, held ${held} times; ${causes.size} cause(s)` +
          [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join(""),
      );
      expect(r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`)).toEqual([]);
      expect([...causes.keys()]).toEqual([]);
      expect(held).toBeGreaterThan(3);
    });
});

/** a ridge across the way, `ahead` metres east of Edwards, `h` over the plain, 4 km wide */
const ridge = (ahead: number, h: number) =>
  setGroundRelief("earth", (q) => {
    const lon = Math.atan2(q[1], q[0]);
    const lat = Math.atan2(q[2], Math.hypot(q[0], q[1]));
    const [la, lo] = [(AT.lat * Math.PI) / 180, (AT.lon * Math.PI) / 180];
    const e = (lon - lo) * Math.cos(la) * 6.371e6;
    const n = (lat - la) * 6.371e6;
    const d = Math.hypot(e, n);
    return GROUND + h * Math.max(0, 1 - Math.abs(d - ahead) / 2000);
  });
const follow = (w: W) => {
  w.ns.setFollow(w.slot);
  frames(w, 3);
  expect(w.ns.held.c).not.toBeNull();
};

describe("A7 — what the autopilot does for the one who looks elsewhere", () => {
  for (const [ours, h, ahead, does] of [
    ["f35", 1200, 14_000, "over it"],
    ["a320", 900, 24_000, "over it"],
    // (a wall it could not climb: turned back from it)
    ["f35", 6000, 15_000, "turned back"],
  ] as const)
    test(`our ${ours} held 450 m over the plain, a relief of ${h} m ahead: ${does}, never lost; without its guard, lost`, async () => {
      const proto = HeldGuard.prototype as unknown as { relief: () => void };
      const watch = proto.relief;
      const fly = async (guard: boolean) => {
        const w = await setup(ours, 450);
        try {
          ridge(ahead, h);
          // (the witness: nobody watches the ground, from the first frame)
          if (!guard) proto.relief = () => {};
          // (the F-35's own Auto-GCAS off: it would save it a hundred metres up, and hide what the guard does)
          Object.assign(w.run.s, { f35AutoProtect: false });
          follow(w);

          let [least, top] = [Infinity, 0];
          // (past the relief, or lost, or a while after turning back: the room's pace stretches these seconds)
          const from = place(w)!.p;
          const gone = () => Math.hypot(...place(w)!.p.map((x, k) => x - from[k]!));
          for (let k = 0; k < (does === "over it" ? 400 : 150) && !w.ns.held.why && gone() < ahead + 4000; k++) {
            frames(w, 30);
            const p = place(w)!;
            if (guard) expect(heldViolations(look(w)).map((x) => `${x.id} ${x.why}`)).toEqual([]);
            least = Math.min(least, p.agl);
            top = Math.max(
              top,
              mine(w, (c) => c.geoNow()!.alt),
            );
          }
          console.log(
            `  ${ours}, ${h} m${guard ? "" : ", no guard"}: ${least.toFixed(0)} m over the ground at least, ${top.toFixed(0)} m up at most; ${w.ns.held.why ?? "flying"}; ${w.said.slice(1).join(" | ")}`,
          );
          if (does === "over it" && guard) expect(gone()).toBeGreaterThan(ahead + 3000);
          return { least, top, lost: w.ns.held.why, said: w.said.join("|") };
        } finally {
          proto.relief = watch;
          teardown(w);
        }
      };
      const [with_, without] = [await fly(true), await fly(false)];
      expect(with_.lost).toBeNull();
      expect(with_.least).toBeGreaterThan(80);
      if (does === "over it") expect(with_.top).toBeGreaterThan(GROUND + h + 150);
      else expect(with_.said).toContain("turns back");
      expect(without.lost !== null || without.least < 10).toBe(true);
    });

  for (const ours of ["f35", "a320"] as const)
    test(`our ${ours}, its nose down, left at once: its height, its speed, its heading held, the room's clock set back meanwhile`, async () => {
      const w = await setup(ours, 2000);
      try {
        const c = w.run.c;
        const P = c.activePoseNow()!;
        const { setHomePose } = await import("../../src/camera");
        // (sinking at 10 m/s)
        setHomePose(c.s, P.X, P.ax[2], P.ax[1], add(P.V, scale(P.ax[1], -10 / C_MPS)) as V3);
        follow(w);
        const read = () => mine(w, (x) => ({ ...x.geoNow()! }));
        (w.ns as unknown as { setClock(t: number): void }).setClock(c.nowTime() - 600 / M_SECONDS);
        // (the A320's autopilot takes it five seconds after the lift-off, a flight begun here; then it levels off)
        frames(w, 30 * 30);
        const a = read();
        frames(w, 30 * 60);
        const b = read();
        console.log(`  ${ours}: ${a.alt.toFixed(0)} → ${b.alt.toFixed(0)} m, ${a.gs.toFixed(0)} → ${b.gs.toFixed(0)} m/s in a minute`);
        expect(mine(w, handsOff)).toBe(false);
        expect(Math.abs(b.alt - a.alt)).toBeLessThan(80);
        expect(Math.abs(b.gs - a.gs)).toBeLessThan(15);
        expect(Math.abs(((b.track - a.track + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)).toBeLessThan(0.05);
      } finally {
        teardown(w);
      }
    });

  test("a fight: not left to itself in a match or by a foe, free to go once shot down or armed in peace; one begun meanwhile is said", async () => {
    const w = await setup("f35");
    try {
      const c = w.run.c;
      const { SCENARIOS } = await import("../../src/game/scenarios");
      const def = { ...SCENARIOS.find((d) => d.id === "dogfight")!, anchor: AT };
      const RULES = {
        host: true,
        rules: { infinite: true, invulnerable: false, skill: "easy", enemyMissiles: true, friendlyFire: false },
      } as never;
      const refused = (why: string) => {
        w.said = [];
        w.ns.setFollow(w.slot);
        frames(w, 2);
        expect([w.ns.follow, w.ns.held.c]).toEqual([null, null]);
        expect(w.said.join("|")).toContain(why);
      };
      // a match under way, ours flying: refused; shot down: the one who did it is followed, as ever
      c.combatStart(def, RULES);
      refused("once you are shot down");
      w.ns.setFollow(w.slot, "killcam");
      frames(w, 2);
      expect([w.ns.follow?.why, w.ns.held.c]).toEqual(["killcam", null]);
      w.ns.setFollow(null);
      w.run.s.vessel = "f35";
      frames(w, 2);
      c.combatEnd();
      // against the game's own, one alive: refused; none left, no missile: free to look
      c.combatStart(def);
      refused("once it is over");
      for (const q of c.combat!.world.targets) q.alive = false;
      w.ns.setFollow(w.slot);
      frames(w, 2);
      expect(w.ns.held.c).not.toBeNull();
      w.ns.setFollow(null);
      c.combatEnd();
      // armed in a room's free fight: no fight at all
      c.combatStart(def, RULES);
      c.combat!.free = true;
      follow(w);
      // one begun meanwhile: said, the key with it, the view left alone
      w.said = [];
      w.ns.held.run((h) => h.combatStart(def));
      frames(w, 40);
      expect(w.said.join("|")).toContain("A fight by your F-35");
      expect([w.ns.follow?.slot, c.followsOther]).toEqual([w.slot, true]);
    } finally {
      teardown(w);
    }
  });

  test("what is saved while another is followed is our own craft, where it is", async () => {
    const w = await setup("f35");
    try {
      follow(w);
      frames(w, 30);
      const { GameTools } = await import("../../src/game/tools");
      const G = globalThis as unknown as { addEventListener?: unknown };
      const had = G.addEventListener;
      G.addEventListener = () => {};
      const tools = new GameTools({
        ...{ settings: w.run.c.s, camera: w.run.c, renderer: {}, time: () => w.run.c.nowTime(), setTime: () => {}, preset: () => {} },
        ...{ changed: () => {}, refresh: () => {}, toast: () => {}, fps: () => 60, renderScale: () => 1 },
        held: { run: (f: never) => w.ns.held.run(f), back: () => w.ns.setFollow(null) },
      } as unknown as ConstructorParameters<typeof GameTools>[0]);
      G.addEventListener = had;
      const save = tools.snapshot("autosave");
      expect(fleet.active).toBe("a320");
      expect(save.fleet!.active).toBe("f35");
      expect(save.settings.vessel).toBe("f35");
      const own = mine(w, (c) => c.s.whL);
      expect(save.settings.whL).toBe(own);
      expect(save.settings.whL).not.toBe(w.run.c.s.whL);
    } finally {
      teardown(w);
    }
  });

  test("a crew's order while ours is held: refused, said why, nothing done to the one followed", async () => {
    const w = await setup("f35");
    try {
      const acks: { ok?: unknown; msg?: unknown }[] = [];
      w.ana.net.on("event", ({ ev }) => void (ev.kind === "crew-ack" && acks.push(ev as never)));
      follow(w);
      const lever = w.run.c.pilot.throttle;
      w.ana.net.event({ kind: "crew-cmd", v: 1, id: "o1", to: w.pilot.room!.slot, act: "ap", args: { alt: 5000 }, lang: "en" } as never);
      await until(() => (frame(w), acks.length > 0), 3000);
      expect(acks.map((a) => a.ok)).toEqual([false]);
      expect(String(acks[0]!.msg)).toContain("autopilot");
      expect(w.run.c.pilot.throttle).toBe(lever);
    } finally {
      teardown(w);
    }
  });

  test("witnesses: each invariant sees the defect injected for it, and nothing before", async () => {
    const w = await setup("f35");
    try {
      const ids = (more: Partial<HeldSeen> = {}) => [...new Set(heldViolations({ ...look(w), ...more }).map((x) => x.id))];
      follow(w);
      frames(w, 5);
      await until(() => (frame(w), !!w.sent), 1000);
      expect(ids()).toEqual([]);
      const H = w.ns.held;
      // HELD-1: his place given back for ours
      const his = [...w.pilot.remotes.shown(w.slot, w.run.c.nowTime() * M_SECONDS)!.p];
      frame(w);
      expect(ids({ at: his, sent: null })).toEqual(["HELD-1:JUMP"]);
      frame(w);
      look(w);
      // HELD-3: under the ground, nothing said
      setGroundRelief("earth", () => 9000);
      expect(ids()).toEqual(["HELD-3:GROUND"]);
      setGroundRelief("earth", () => GROUND);
      // HELD-4: nobody flies ours
      const c = H.c;
      H.c = null;
      expect(ids({ sent: null })).toContain("HELD-4:HELD");
      H.c = c;
      look(w);
      // HELD-5: his kind told for ours; nothing told
      expect(ids({ sent: { ...w.sent!, kind: "a320" } })).toEqual(["HELD-5:TOLD"]);
      expect(ids({ sentAgo: 5 })).toEqual(["HELD-5:TOLD"]);
      // HELD-9: let go in the air, nobody to take it
      expect(ids({ idle: 8 })).toEqual(["HELD-9:HANDS"]);
      // HELD-8: an order on the one followed
      expect(ids({ order: { refused: false, did: false } })).toEqual(["HELD-8:ORDER"]);
      // HELD-7: his copy left
      w.ns.setFollow(null);
      frame(w);
      expect(ids()).toEqual([]);
      fleet.free.a320 = {
        X: [0, 0, 0],
        V: [0, 0, 0],
        ax: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
        t: 0,
        ref: "earth",
      } as never;
      expect(ids()).toEqual(["HELD-7:COPY"]);
      delete fleet.free.a320;
      expect(ids()).toEqual([]);
    } finally {
      teardown(w);
    }
  });
});

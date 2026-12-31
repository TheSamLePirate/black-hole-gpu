import { gameTools } from "../../src/ai/game-tools";
import { kindOf } from "../../src/controller/netcraft";
import { droneApi } from "../../src/drone/api";
import { fleet } from "../../src/fleet";
import { advanceFrameClock, setFrameClock } from "../../src/frameclock";
import { handsOff } from "../../src/game/heldpilot";
import { OwnLoss } from "../../src/game/ownloss";
import { ourGroundPose } from "../../src/game/place";
import { heliApi } from "../../src/heli/api";
import { add, scale } from "../../src/math/vec3";
import { type BotOptions, runBot } from "../../src/net/bot";
import { NetClient } from "../../src/net/client";
import type { NetEvent } from "../../src/net/proto";
import { gearHeight, groundVelocity, setGroundRelief, toBodyFixed } from "../../src/system/our-surface";
import { C_MPS, M_METRES, M_SECONDS } from "../../src/units";
import type { VesselId } from "../../src/vessels";
import type { HeldSeen } from "../../src/verify/roomheld-invariants";
import { flight, overPlace, resetFlights, type Run } from "../helpers/flight";
import { teardownWorld } from "./flight-world";
import { type NetSessionT, page, pilotSession, until } from "./room-world";

// The world of the craft held while another player is followed (docs/PLAN-RESEAU-APPAREILS.md §5), through the REAL room server: our own NetSession on
// our craft's controller, our screens wired as main.ts wires them (game/ownloss.ts), and Ana, a player without a screen, in an A320 on a circle. Its
// explorers: room-held-explore.test.ts (how it flies), room-held-told-explore.test.ts (what is told of it, our screens, those who leave it).

export const AT = { lat: 34.905, lon: -117.884 };
export const GROUND = 700;
export type V3 = [number, number, number];
export const OURS = ["f35", "a320", "h145", "drone", "parked", "orbit"] as const;
export type Ours = (typeof OURS)[number];
export interface W {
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
  sentWall: number;
  sentMissed: number;
  report: string | null;
  idle: number;
  seenAt: number;
  order: HeldSeen["order"];
  /** what our session told the room, by kind: the last, and when [ms] */
  told: Map<string, { ev: NetEvent; at: number; n: number }>;

  /** our screens, as main.ts has them (game/ownloss.ts): those on the picture, those come and not closed by the player */
  screens: OwnLoss<{ why: string }>;
  drawn: Set<string>;
  owed: Set<string>;
}
let devices = 0;

/** in the air at 200 m/s eastwards, `h` over the ground */
export function airborne(id: VesselId, h: number, speed = 200): Run {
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

export function ourCraft(ours: Ours, h = 2300): Run {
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

/** A screen of ours raised, as a debrief is: drawn under its `id` until closed. */
export const raise = (w: W, id: string) => {
  w.owed.add(id);
  w.screens.show(id, `${id} over`, () => {
    w.drawn.add(id);
    return { close: () => void w.drawn.delete(id), up: () => w.drawn.has(id) };
  });
};
/** … closed by the player */
export const shut = (w: W, id: string) => void (w.owed.delete(id), w.drawn.delete(id));

/** `his`: what Ana flies instead of her A320 on its circle; `before`: what ours finds as the room is joined; `stepClock`: from our first
 *  frame on, our flight goes by its frames alone */
export async function setup(
  url: string,
  ours: Ours,
  h?: number,
  o: { his?: Partial<BotOptions>; before?: (run: Run) => void; stepClock?: boolean } = {},
): Promise<W> {
  const run = ourCraft(ours, h);
  const c = run.c;
  o.before?.(run);
  c.onJetStart = () => {};
  const id = ++devices;
  const pilot = new NetClient({ url, build: "test", id: { device: `held-${id}`, name: "Pia", colour: "#ff8800" } });
  const { code } = await pilot.create(`HELD${id}`, c.nowTime() * M_SECONDS);
  const ana = await runBot({
    url,
    room: code,
    name: "Ana",
    kind: "a320",
    flight: { ...AT, alt: 4000, radius: 6000, speed: 200 },
    ...o.his,
  });
  const slot = ana.net.room!.slot;
  if (!(await until(() => pilot.clock.synced && !!pilot.remotes.track(slot), 5000))) throw new Error("Ana not heard");
  // (the machine's clock out of our flight: the room eases our pace to its hour, read on that clock, and frames stepped faster than it flew slower the
  // faster the machine; the milliseconds the room took to join moved the hour of the start — 194 or 195 m/s held, another way over the ridge.
  // Our hour is the room's here, always: the same flight anywhere. Hers is left to her: she flies on)
  const roomNow = pilot.roomNow;
  if (o.stepClock) {
    setFrameClock(1e6);
    pilot.roomAt = pilot.roomNow = () => c.nowTime() * M_SECONDS;
  }
  const ns = pilotSession(run, pilot);
  pilot.roomNow = roomNow;
  // (a craft chosen is set down on a runway by the page: a placing, which gives ours back — game/tools.ts placeAt)
  c.onJetStart = () => ns.setFollow(null);
  const w = { ours, kind: fleet.active, run, ns, pilot, ana, slot, here: true, said: [], left: Object.keys(fleet.free) } as unknown as W;
  Object.assign(w, {
    was: null,
    flown: 0,
    wasAt: 0,
    sent: null,
    sentAt: 0,
    sentWall: performance.now(),
    sentMissed: 0,
    idle: 0,
    seenAt: Number.NaN,
    report: null,
    order: null,
  });
  const d = (ns as unknown as { d: Record<string, unknown> }).d;
  d.toast = (s: string) => void w.said.push(s);
  // (his kind taken as the page's tools take it)
  d.tools = {
    ...(d.tools as object),
    set: (k: string, v: VesselId) => void ((c.s as unknown as Record<string, unknown>)[k] = v),
  };
  c.onFlightReport = (r) => void (r && w.ours !== "parked" && (w.report = r.title));
  Object.assign(w, { told: new Map(), drawn: new Set(), owed: new Set() });
  w.screens = new OwnLoss<{ why: string }>({
    ...{ camera: c, draw: (C) => void w.drawn.add(`loss: ${C.why}`), erase: () => {}, say: (why) => void w.said.push(`ours: ${why}`) },
    ...{ fly: () => {}, placeAt: () => {}, hold: () => {} },
  });
  d.onFollow = (held: boolean) => w.screens.begin(held);
  c.onMissionEnd = () => raise(w, "mission");
  c.onEjectLanded = () => raise(w, "ejected");
  const tell = pilot.event.bind(pilot);
  pilot.event = (ev) => {
    w.told.set(ev.kind, { ev, at: performance.now(), n: (w.told.get(ev.kind)?.n ?? 0) + 1 });
    return tell(ev);
  };
  const send = pilot.sendCraft.bind(pilot);
  pilot.sendCraft = (s) => {
    if (s.kind !== 4)
      (w.sent = s.frame === 0 ? { kind: kindOf(s.kind) ?? "?", p: s.p } : null),
        (w.sentAt = w.flown),
        (w.sentWall = performance.now()),
        (w.sentMissed = 0);
    return send(s);
  };
  w.tools = gameTools({
    ...{ settings: c.s, camera: c, tools: {}, log: () => [], autoWhy: () => "", key: () => {} },
    heldRefusal: () => ns.heldRefusal(),
  } as unknown as Parameters<typeof gameTools>[0]);
  frames(w, 3);
  return w;
}
export function teardown(w: W) {
  w.ana.stop();
  w.pilot.close();
  page(() => w.ns.frame(1 / 60));
  teardownWorld(w.run);
}
/** a frame of the page (sim.ts step, then the session's) */
export const frame = (w: W, dt = 1 / 30) => {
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
  const due = performance.now() - w.sentWall > every(w) * 1000 + 2;
  page(() => w.ns.frame(dt));
  if (due && w.pilot.room && performance.now() - w.sentWall > every(w) * 1000 + 2) w.sentMissed++;
  if (!w.ns.follow) w.screens.end();
};
export const frames = (w: W, n: number) => {
  for (let k = 0; k < n; k++) frame(w);
};

/** ours, whoever flies it */
export const mine = <T>(w: W, f: (c: Run["c"]) => T): T => (w.ns.held.c ? (w.ns.held.run(f) as T) : f(w.run.c));
export const place = (w: W) =>
  mine(w, (c) => {
    const P = c.activePoseNow();
    return P && { p: toBodyFixed("earth", P.X, P.t).map((x) => x * M_METRES) as V3, agl: gearHeight("earth", P.X, P.t) };
  });
/** how often a craft is told [s]: standing twice a second, on its orbit once, else thirty times (ui/netsession.ts sendOurs) */
const every = (w: W) => (w.ours === "orbit" ? 1 : w.ours === "parked" || mine(w, (c) => !!c.droneRun?.flight.onGround) ? 0.5 : 1 / 30);
/** another kind followed: `was` the place at the last look, moved on */
export const look = (w: W): HeldSeen => {
  const now = place(w);
  const H = w.ns.held;
  const real = performance.now();
  const ago = (kind: string) => (real - (w.told.get(kind)?.at ?? 0)) / 1000;
  const inRoom = !!w.pilot.room;
  const led = mine(w, (c) => (c.mission?.lead && !c.mission.ended && !c.mission.pending.length ? c.mission.run.spec.id : null));
  const seen: HeldSeen = {
    sentMissed: w.sentMissed,
    ...{ flies: inRoom ? ((w.told.get("pos")?.ev.t as string | undefined) ?? null) : null },
    wings: { n: inRoom ? mine(w, (c) => c.wing?.list.filter((x) => x.alive).length ?? 0) : 0, ago: ago("wng") },
    mission: inRoom && led ? { id: led, ago: ago("msn") } : null,
    screens: { up: [...w.drawn], owed: [...w.owed] },
    ...{ page: w.run.c, held: H.c, following: !!w.ns.follow && w.run.c.followsOther },
    ...{ ours: w.kind, flown: fleet.active, heldKind: H.run(() => fleet.active) },
    ...{ at: now?.p ?? null, was: w.was, dt: w.flown - w.wasAt, vMax: w.ours === "orbit" ? 9000 : 420 },
    ...{
      agl: w.ours === "parked" || mine(w, (c) => !!c.droneRun?.flight.onGround) ? 0 : (now?.agl ?? 0),
      lost: !!H.why || !!mine(w, (c) => c.airFlight.failure || c.ejection),
    },
    ...{ free: Object.keys(fleet.free), left: w.left },
    ...{ sent: w.pilot.room ? w.sent : null, sentAgo: w.flown - w.sentAt, report: w.report, order: w.order, idle: w.idle },
  };
  w.was = now?.p ?? null;
  w.wasAt = w.flown;
  return seen;
};
export const ask = async (w: W) => {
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

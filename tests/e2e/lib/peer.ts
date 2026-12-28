import { NetClient } from "../../../src/net/client";
import type { VesselId } from "../../../src/vessels";
import type { Pose } from "../../../src/game/place";
import { loadGeoid } from "../../../src/system/geoid";
import { M_SECONDS } from "../../../src/units";
import { flight, type Run } from "../../helpers/flight";
import { type NetSessionT, page, pilotSession } from "../../verify/room-world";
import type { App } from "./app";

// A second player without a second Chrome (Sam, 28 Dec 2026: one Chrome at a time on this Mac): the game's real controller and its real network
// session (ui/netsession.ts), flown here in Bun in real time, thirty frames a second, in the room of the page under test — what it tells the
// room is what a page would tell. It has no picture and no ground but the platforms': its own eyes are not what is proved.

export interface Peer {
  run: Run;
  net: NetClient;
  ns: NetSessionT;
  /** its room's code, its slot */
  code: string;
  slot: number;
  /** the loop held while `f` sets something */
  set<T>(f: (run: Run) => T): T;
  /** until a condition of its own, `ms` at most (else thrown) */
  until(what: string, f: (run: Run) => boolean, ms: number): Promise<void>;
  /** where its searchlight looks, on its craft's axes: left, up, ahead */
  look: { searchWay: [number, number, number] };
  /** its frames' errors */
  errors: string[];
  close(): void;
}

/** A player joined to `code` — none: a room it creates at the page's hour —, its craft begun by `place` at the room's time. */
export async function simPeer(o: {
  app: App;
  name: string;
  code?: string;
  vessel: VesselId;
  at: Pose;
  place?: (run: Run) => void;
}): Promise<Peer> {
  const url = new URL("/net", o.app.url).href.replace(/^http/, "ws");
  const net = new NetClient({ url, build: "test", id: { device: `peer-${o.name}-${Date.now()}`, name: o.name, colour: "#33ccff" } });
  let code = o.code ?? "";
  if (code) await net.join(code, "pilot");
  else code = (await net.create(`${o.name}'s`, await o.app.js<number>(`__bh.sim.time * ${M_SECONDS}`))).code;
  const t0 = Date.now();
  while (!net.clock.synced && Date.now() - t0 < 10_000) await Bun.sleep(20);
  if (!net.clock.synced) throw new Error(`${o.name}: the room's clock not set in 10 s`);
  const run = flight(o.at, false, o.vessel);
  run.c.onJetStart = () => {};
  const setTime = () => {
    run.c.time = run.c.shipTime = net.roomNow() / M_SECONDS;
  };
  setTime();
  // (the sea's level as the page has it: without its map the pads stood 29 m up in the air)
  await loadGeoid(async (u) => new Response(Bun.file(u)));
  o.place?.(run);
  const ns = pilotSession(run, net);
  // (its engines as the page's renderer has them: at what they give now)
  const R = (ns as unknown as { d: { renderer: object } }).d.renderer;
  Object.defineProperty(R, "shipThrust", {
    get: () => ({ throttle: run.c.pilot.engineNow ?? run.c.pilot.throttle, boost: 1, force: [0, 0, 0], torque: [0, 0, 0] }),
  });
  // (a helicopter's searchlight: ahead and down, as a page turns it — its renderer's)
  const look = { searchWay: [0, -0.35, 0.94] as [number, number, number] };
  Object.defineProperty(R, "searchWay", { get: () => look.searchWay });
  const errors: string[] = [];
  let last = performance.now();
  const timer = setInterval(() => {
    const n = Math.min(Math.floor(((performance.now() - last) / 1000) * 30), 30);
    if (n < 1) return;
    last += (n * 1000) / 30;
    if (performance.now() - last > 2000) last = performance.now();
    try {
      run.fly(n / 30);
      run.c.padStep(n / 30);
      run.c.ascentLoose(n / 30);
      page(() => ns.frame(n / 30));
    } catch (e) {
      const said = String((e as Error).stack ?? e).slice(0, 400);
      if (errors.length < 5 && !errors.includes(said)) errors.push(said);
    }
  }, 15);
  return {
    ...{ run, net, ns, code, slot: net.room!.slot, errors, look },
    set: (f) => f(run),
    until: async (what, f, ms) => {
      const from = Date.now();
      while (!f(run)) {
        if (Date.now() - from > ms) throw new Error(`${o.name}: ${what}, not in ${ms / 1000} s — ${errors[0] ?? "no error"}`);
        await Bun.sleep(30);
      }
    },
    close: () => {
      clearInterval(timer);
      net.close();
    },
  };
}

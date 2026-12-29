// A room for the explorers (docs/PLAN-VERIFICATION-REELLE.md, lot V8): the REAL room server (server/rooms.ts on Bun.serve, real
// WebSockets — as tests/net-rooms.test.ts starts it) and the pilot's REAL NetSession (ui/netsession.ts) on a world's controller.
// The page the session needs — a document for its import (its audio engine) and its frames (the tab's visibility, the clock) — is
// stood in only while they run. No top-level await here (docs/E2E.md: a helper's exports must exist under bun test --parallel).
import { createRooms } from "../../server/rooms";
import { gameTools } from "../../src/ai/game-tools";
import { overGround } from "../../src/game/tools";
import type { NetClient } from "../../src/net/client";
import { M_SECONDS } from "../../src/units";
import type { Run } from "../helpers/flight";

const G = globalThis as unknown as Record<string, unknown>;
/** a page stood in while `f` runs, taken back after */
export function page<T>(f: () => T): T {
  const had = ["document", "addEventListener"].filter((k) => k in G);
  G.document ??= { hidden: false, addEventListener: () => {}, timeline: { currentTime: performance.now() } };
  G.addEventListener ??= () => {};
  try {
    return f();
  } finally {
    for (const k of ["document", "addEventListener"]) if (!had.includes(k)) delete G[k];
  }
}

type NetSessionModule = typeof import("../../src/ui/netsession");
let mod: NetSessionModule | null = null;
/** the session's module, imported under a page once */
export const netSessionModule = (): NetSessionModule => (mod ??= page(() => require("../../src/ui/netsession") as NetSessionModule));
export type NetSessionT = InstanceType<NetSessionModule["NetSession"]>;

/** The room server on a free port; `stop` closes it and removes its database. One address's room creations unbounded: a room per
 *  explored path. */
export function startRooms(tag: string) {
  const db = `/tmp/kerr-rooms-${tag}-${process.pid}.sqlite`;
  const rooms = createRooms({ db, build: "test", roomsPerHour: 1e6 });
  const server = Bun.serve({ port: 0, fetch: (req, srv) => rooms.upgrade(req, srv as never), websocket: rooms.websocket });
  return {
    url: `ws://127.0.0.1:${server.port}/`,
    stop: async () => {
      rooms.close();
      server.stop(true);
      await Bun.$`rm -f ${db} ${db}-wal ${db}-shm`.nothrow();
    },
  };
}

/** `f` true within `ms` (polled): whether it was. (Not asked once more after: a frame run again, a craft at 7 km/s was past the tolerance it had just
 *  been seen within — room-pads-explore's launch, one run in forty, 29 Dec 2026) */
export const until = async (f: () => boolean, ms: number) => {
  for (const t0 = Date.now(); ; await Bun.sleep(5)) {
    if (f()) return true;
    if (Date.now() - t0 >= ms) return false;
  }
};

/** The pilot's NetSession on `run`'s controller over `net`: the game's tools for the crew (TARS's, their host reduced to the
 *  controller's own calls as main.ts gives them), its first frame run (it binds the room's events, as the game's loop does). */
export function pilotSession(run: Run, net: NetClient): NetSessionT {
  const c = run.c;
  const host = {
    settings: c.s,
    camera: c,
    tools: {},
    log: () => [],
    autoWhy: () => "",
    pilotAuto: (a: never) => c.pilotAutoCmd(a).answer,
    pilotHold: (h: never) => void c.pilotHoldCmd(h),
    releaseControls: () => void c.releaseFlight(),
    key: () => {},
  } as unknown as Parameters<typeof gameTools>[0];
  const tools = gameTools(host);
  const setDate = (t: number) => {
    const over = overGround(c, "earth", c.nowTime());
    c.time = c.shipTime = t;
    over?.(t);
  };
  const { NetSession } = netSessionModule();
  const ns = new NetSession({
    camera: c,
    // (no picture: another's drone's model said to be there)
    renderer: { netWalkers: [], netOthers: [], netShipsCam: [], ship: { hasDynamic: () => true } },
    settings: c.s,
    // (the scene's clock set on the room's, as the page's tools do)
    tools: { placings: 0, setDate },
    panel: { net },
    toast: () => {},
    jetIn: () => null,
    // (in seconds, as main.ts gives it — in M until 28 Dec 2026: the others were read at their first sample for ever)
    sceneTime: () => c.nowTime() * M_SECONDS,
    onCollide: () => {},
    crewTools: () => tools,
  } as never);
  page(() => ns.frame(1 / 60));
  return ns;
}

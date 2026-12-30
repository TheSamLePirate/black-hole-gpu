import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { netDock } from "../../src/controller/docking";
import type { DockInfo } from "../../src/controls";
import { fixOf } from "../../src/controller/spacecourse";
import { fleet } from "../../src/fleet";
import { holds } from "../../src/game/spacecourse";
import { NetClient } from "../../src/net/client";
import { runBot } from "../../src/net/bot";
import { VESSELS } from "../../src/vessels";
import { overPlace, type Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, exploreAsync } from "./explorer";
import { teardownWorld } from "./flight-world";
import { type NetSessionT, page, pilotSession, startRooms, until } from "./room-world";

// Two spacecraft docked together in a room, through the REAL room server (docs/PLAN-VERIFICATION-REELLE.md, lot V8 — « l'amarrage
// de deux vaisseaux en salon »): the pilot's game — its real NetSession on the Ranger's controller, 3 km over Edwards — and Bob, a
// player without a screen (src/net/bot.ts) flying an Endurance on his 3 km circle there, on server/rooms.ts. The capture is the
// controller's own (camera.netCapture — what dockCheck calls when the rings meet within its terms: the docking's geometry is not
// what is explored here, the room's bookkeeping after it is); the letting go the U key's (camera.undock), Backspace's
// (releaseFlight), a change of craft (switchVessel); Bob's own docking onto our Ranger and his undocking (the room events a page
// sends); Bob leaving, the pilot leaving — in every order up to the depth. Judged after a moment flown:
//   RDOCK-1:AGREE    the controller held to Bob's craft (netDocked) exactly when the session's links say we are his guest;
//   RDOCK-2:PRESENT  nothing docked to or from a player not heard in our room — Bob gone, or we gone;
//   RDOCK-3:NO-CYCLE never each the other's guest (one assembly flown by one of the two: netGuest — the lighter latches);
//   RDOCK-4:CRAFT    held to Bob's only while flying the craft that docked (another craft taken: let go);
//   RDOCK-5:LET-GO   Bob's undocking heard, both in the room: his link gone;
//   RDOCK-6:HOST     our controller told somebody is docked to our craft (netHosting: the lessons read it) exactly when he is — in the
//                    room, connected; out of it, or cut from it, nobody is;
//   RDOCK-7:TOLD     the host's own books — what Bob has heard, as a page keeps it — say we are docked to him exactly when we are: his
//                    connection lost, we let go meanwhile, he is told so when he is back (« bob:blink »).

setDefaultTimeout(600_000);
// (depth 2: 6 states, 40 transitions, ~36 s on the M1 Max — every pair of the eight actions, the server's round trips in each)
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const { url, stop } = startRooms("dock");
afterAll(stop);

const EDWARDS = { lat: 34.905, lon: -117.884 };

interface W {
  run: Run;
  ns: NetSessionT;
  pilot: NetClient;
  bob: Awaited<ReturnType<typeof runBot>>;
  bobSlot: number;
  /** the craft that docked (RDOCK-4) */
  docked: string | null;
  /** Bob's last docking event sent (RDOCK-5) */
  bobLast: "dock" | "undock" | null;
  /** what Bob has heard of us: docked to him (RDOCK-7) */
  bobBook: boolean;
}

let devices = 0;
async function setup(): Promise<W> {
  // (the Ranger hovering 3 km over Edwards: Bob's circle within reach)
  const run = overPlace("earth", EDWARDS.lat, EDWARDS.lon, 3, true, "ranger");
  const id = ++devices;
  const pilot = new NetClient({ url, build: "test", id: { device: `pid-${id}`, name: "Pia", colour: "#ff8800" } });
  const { code } = await pilot.create(`DOCK${id}`, run.c.nowTime());
  const bob = await runBot({ url, room: code, name: `Bob${id}`, kind: "endurance" });
  const bobSlot = bob.net.room!.slot;
  if (!(await until(() => pilot.room?.members.length === 2 && pilot.clock.synced && !!pilot.remotes.track(bobSlot), 3000)))
    throw new Error("Bob not heard in the room");
  const ns = pilotSession(run, pilot);
  const w: W = { run, ns, pilot, bob, bobSlot, docked: null, bobLast: null, bobBook: false };
  bob.net.on("event", (x) => {
    const { from, ev } = x as { from: number; ev: { kind: string; to?: number } };
    if (from !== mySlot(w)) return;
    if (ev.kind === "dock") w.bobBook = ev.to === bobSlot;
    else if (ev.kind === "undock") w.bobBook = false;
  });
  return w;
}
async function teardown(w: W) {
  if (w.run.c.netDocked) w.run.c.netDocked = null;
  w.bob.stop();
  w.pilot.close();
  teardownWorld(w.run);
}

/** The capture on Bob's Endurance, its first free port, our Ranger's own: what dockCheck's terms met call. */
function capture(w: W): string | null {
  const c = w.run.c;
  const id = `net:${w.bobSlot}` as const;
  const N = netDock.targets().find((q) => q.id === id);
  if (!N) return "Bob's craft not in the targets";
  if (c.docked) return "already docked";
  const own = VESSELS[fleet.active].ports;
  const port = VESSELS[N.kind].ports.findIndex((_, k) => !N.used.has(k));
  const P = N.pose(c.nowTime());
  if (!own.length || port < 0 || !P) return "no port";
  const g = {
    target: id,
    kind: N.kind,
    title: N.title,
    port,
    name: VESSELS[N.kind].ports[port]!.name,
    own: fleet.active,
    ownPort: 0,
    A: P.ax,
    lateral: 0.02,
    angle: 1,
    spin: 0.1,
  } as unknown as DockInfo;
  c.netCapture(g, 0.1);
  if (c.netDocked) w.docked = fleet.active;
  return null;
}

const mySlot = (w: W) => w.pilot.room?.slot ?? -1;
const linkOf = (n: NetClient) => (n as unknown as { link: { onclose: ((why?: string) => void) | null; close(): void } }).link;
/** both connected, in the room */
const bothHere = (w: W) => [w.pilot, w.bob.net].every((n) => !!n.room && n.status === "online");
const linksOf = (w: W) => (w.ns as unknown as { links: Map<number, { host: number }> }).links;
/** a room event of Bob's heard by the pilot's session (its frames run meanwhile, as the page's loop) — or not, within 400 ms */
const heard = (w: W, f: () => boolean) =>
  until(() => {
    page(() => w.ns.frame(0));
    return f();
  }, 400);
const ACTIONS: ExploreAction<W>[] = [
  { id: "dock", run: (w) => capture(w) },
  { id: "undock", run: (w) => w.run.c.undock() },
  { id: "release", run: (w) => w.run.c.releaseFlight() },
  { id: "switch:lander", run: (w) => w.run.c.switchVessel("lander") },
  // (Bob docks his Endurance onto our Ranger's hatch — the event his page sends on its capture —, and lets go)
  {
    id: "bob:dock",
    run: (w) => (
      (w.bobLast = "dock"),
      w.bob.net.event({
        kind: "dock",
        to: mySlot(w),
        port: 0,
        ownPort: 0,
        c: [0, 0, -8],
        ax: [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ],
      } as never),
      heard(w, () => linksOf(w).get(w.bobSlot)?.host === mySlot(w))
    ),
  },
  {
    id: "bob:undock",
    run: (w) => (
      (w.bobLast = "undock"), w.bob.net.event({ kind: "undock", to: mySlot(w) } as never), heard(w, () => !linksOf(w).has(w.bobSlot))
    ),
  },
  // (Bob's connection lost a moment, ours let go of his craft meanwhile — as after eight seconds without his samples —, then back)
  {
    id: "bob:blink",
    run: async (w) => {
      const { net } = w.bob;
      if (!net.room || !w.pilot.room) return "not both in the room";
      const cut = () => !!w.pilot.room?.members.some((m) => m.slot === w.bobSlot && m.cut);
      const link = linkOf(net);
      link.onclose!();
      link.close();
      await until(cut, 1000);
      // (the roster read by our session: the cut seen, then the return)
      page(() => w.ns.frame(0));
      if (w.run.c.netDocked) w.run.c.netUndock();
      await until(() => net.status === "online" && !cut(), 4000);
      page(() => w.ns.frame(0));
      return null;
    },
  },
  { id: "bob:leave", run: (w) => (w.bob.stop(), until(() => w.pilot.room?.members.length === 1, 1500)) },
  {
    id: "pilot:leave",
    run: (w) => {
      w.pilot.leave();
      page(() => w.ns.frame(1 / 60));
    },
  },
];

/** What the room's bookkeeping says now, judged. */
export function dockViolations(w: W, act: string): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const c = w.run.c;
  const me = mySlot(w);
  const links = (w.ns as unknown as { links: Map<number, { host: number }> }).links;
  // (a craft there: a member's, or one the world keeps of a player away — docked to, as the session counts it)
  const heard = (slot: number) =>
    !!w.pilot.room?.members.some((m) => m.slot === slot) || (w.ns as unknown as { awayNames: Map<number, unknown> }).awayNames.has(slot);
  const held = c.netDocked ? Number(String(c.netDocked.id).slice(4)) : null;
  const told = me >= 0 ? (links.get(me)?.host ?? null) : null;
  if (held !== told)
    out.push({ id: "RDOCK-1:AGREE", why: `${act}: the controller held to ${held ?? "none"}, the links say ${told ?? "none"}` });
  if (held !== null && !heard(held)) out.push({ id: "RDOCK-2:PRESENT", why: `${act}: held to slot ${held}, not in the room` });
  for (const [g, l] of links)
    if (!heard(g) || !heard(l.host)) out.push({ id: "RDOCK-2:PRESENT", why: `${act}: link ${g} → ${l.host}, one not in the room` });
  for (const [g, l] of links)
    if (links.get(l.host)?.host === g) out.push({ id: "RDOCK-3:NO-CYCLE", why: `${act}: ${g} and ${l.host} each the other's guest` });
  if (held !== null && w.docked !== fleet.active)
    out.push({ id: "RDOCK-4:CRAFT", why: `${act}: flying the ${fleet.active}, held by the ${w.docked}'s capture` });
  // (his undocking heard while both in the room: his link gone — the session's « undock » event, 10 Dec 2026: its bench's survivors)
  if (w.bobLast === "undock" && links.has(w.bobSlot) && w.pilot.room && w.bob.net.room)
    out.push({ id: "RDOCK-5:LET-GO", why: `${act}: Bob undocked, his link ${w.bobSlot} → ${links.get(w.bobSlot)?.host} kept` });
  const guest = w.pilot.status === "online" && [...links.values()].some((l) => l.host === me);
  if (!!c.netHosting !== guest)
    out.push({
      id: "RDOCK-6:HOST",
      why: `${act}: the controller told ${c.netHosting ? "a guest" : "none"}, the links say ${guest ? "one" : "none"}`,
    });
  if (bothHere(w) && w.bobBook !== (held === w.bobSlot))
    out.push({ id: "RDOCK-7:TOLD", why: `${act}: Bob believes us ${w.bobBook ? "docked to him" : "free"}, we are not` });
  return out;
}

function spec(causes: Map<string, string[]>, depth = DEPTH): ExploreSpec<W> {
  let path: string[] = [];
  return {
    setup: () => {
      path = [];
      return setup();
    },
    teardown,
    actions: ACTIONS.map((a) => ({
      id: a.id,
      run: async (w: W) => {
        path.push(a.id);
        const r = await a.run(w);
        // (what we say takes a moment to reach him)
        await until(() => !bothHere(w) || w.bobBook === !!w.run.c.netDocked, 400);
        return r;
      },
    })),
    key: (w) => {
      const links = (w.ns as unknown as { links: Map<number, { host: number }> }).links;
      return [
        fleet.active,
        w.run.c.netDocked ? "held" : "-",
        [...links].map(([g, l]) => `${g}>${l.host}`).join(","),
        w.pilot.room ? "in" : "out",
        w.bob.net.room ? "bob" : "-",
        w.bobLast ?? "-",
        w.bobBook ? "believed" : "-",
      ].join("|");
    },
    check: (w, action) => {
      if (!action.endsWith(":settled")) return [];
      const out = dockViolations(w, action.replace(/:settled$/, ""));
      for (const x of out) {
        const k = `${x.id} ${action.replace(/:settled$/, "")}`;
        if (!causes.has(k)) causes.set(k, [...path]);
      }
      return out;
    },
    settle: (w) => {
      w.run.fly(1 / 3);
      page(() => w.ns.frame(1 / 3));
    },
    depth,
  };
}

describe("V8 — two spacecraft docked in a room, through the real server", () => {
  test(`the capture on Bob's Endurance, the letting go, Backspace, a change of craft, Bob's docking, the leaves — depth ${DEPTH}`, async () => {
    const causes = new Map<string, string[]>();
    const r = await exploreAsync(spec(causes));
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join(""),
    );
    expect(r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`)).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
  });

  test("the capture reaches: held to Bob's Endurance, the room told", async () => {
    const w = await setup();
    try {
      page(() => w.ns.frame(1 / 60));
      expect(capture(w)).toBeNull();
      expect(await until(() => w.bobBook, 400)).toBe(true);
      expect(w.run.c.netDocked?.id).toBe(`net:${w.bobSlot}`);
      w.run.fly(1 / 3);
      page(() => w.ns.frame(1 / 3));
      expect(dockViolations(w, "dock")).toEqual([]);
      expect((w.ns as unknown as { links: Map<number, { host: number }> }).links.get(mySlot(w))?.host).toBe(w.bobSlot);
    } finally {
      await teardown(w);
    }
  });

  test("witness RDOCK-3 and RDOCK-4: each the other's guest, and held after another craft taken, are seen", async () => {
    const w = await setup();
    try {
      page(() => w.ns.frame(1 / 60));
      expect(capture(w)).toBeNull();
      expect(await until(() => w.bobBook, 400)).toBe(true);
      // (Bob's docking onto ours written straight into the links — what the event's guard refuses)
      linksOf(w).set(w.bobSlot, { host: mySlot(w) } as never);
      expect(dockViolations(w, "inject").map((x) => x.id)).toContain("RDOCK-3:NO-CYCLE");
      linksOf(w).delete(w.bobSlot);
      w.docked = "lander";
      expect(dockViolations(w, "inject").map((x) => x.id)).toEqual(["RDOCK-4:CRAFT"]);
    } finally {
      await teardown(w);
    }
  });

  test("witness RDOCK-2: the room's pruning of the links removed — a link to a player gone is seen", async () => {
    const causes = new Map<string, string[]>();
    // (the links map never shrinks: Map.delete on it a no-op)
    const was = Map.prototype.delete;
    const keep = new WeakSet<Map<unknown, unknown>>();
    Map.prototype.delete = function (this: Map<unknown, unknown>, k: unknown) {
      return keep.has(this) ? false : was.call(this, k);
    };
    try {
      const s = spec(causes, 2);
      await exploreAsync({
        ...s,
        setup: async () => {
          const w = await s.setup();
          keep.add((w.ns as unknown as { links: Map<unknown, unknown> }).links);
          return w;
        },
        actions: s.actions.filter((a) => ["dock", "bob:dock", "bob:leave", "pilot:leave"].includes(a.id)),
      });
    } finally {
      Map.prototype.delete = was;
    }
    console.log(`  ${[...causes.keys()].join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith("RDOCK-2:PRESENT "))).toBe(true);
  });

  test("witness RDOCK-6: Bob docked to us and our controller not told — seen; told, nothing", async () => {
    const w = await setup();
    try {
      page(() => w.ns.frame(1 / 60));
      await ACTIONS.find((a) => a.id === "bob:dock")!.run(w);
      page(() => w.ns.frame(1 / 3));
      expect(w.run.c.netHosting).toBe(true);
      expect(dockViolations(w, "bob:dock").map((x) => x.id)).toEqual([]);
      w.run.c.netHosting = false;
      expect(dockViolations(w, "inject").map((x) => x.id)).toEqual(["RDOCK-6:HOST"]);
    } finally {
      await teardown(w);
    }
  });

  test("witness RDOCK-6: the word that he is gone lost out of the room, as before 30 Dec 2026 — seen; the game's own code, nothing", async () => {
    const seen = async (deaf: boolean) => {
      const causes = new Map<string, string[]>();
      const s = spec(causes, 2);
      await exploreAsync({
        ...s,
        setup: async () => {
          const w = await s.setup();
          let told = false;
          if (deaf)
            Object.defineProperty(w.run.c, "netHosting", {
              configurable: true,
              get: () => told,
              set: (v: boolean) => {
                if (w.pilot.room) told = v;
              },
            });
          return w;
        },
        actions: s.actions.filter((a) => ["bob:dock", "pilot:leave"].includes(a.id)),
      });
      return [...causes.keys()];
    };
    expect(await seen(true)).toEqual(["RDOCK-6:HOST pilot:leave"]);
    expect(await seen(false)).toEqual([]);
  });

  // (what reads it: the space lessons, challenges and co-op missions — controller/spacecourse.ts fixOf)
  for (const [how, end] of Object.entries<(w: W) => unknown>({
    "the room left": (w) => w.pilot.leave(),
    "the room taken by another tab": (w) => linkOf(w.pilot).onclose!("replaced"),
    "the connection lost": (w) => linkOf(w.pilot).onclose!(),
    "Bob gone first": async (w) => (w.bob.stop(), await until(() => w.pilot.room?.members.length === 1, 1500)),
    "Bob undocked": (w) => ACTIONS.find((a) => a.id === "bob:undock")!.run(w),
  }))
    test(`${how} with Bob docked to us: no exercise is won docked any more`, async () => {
      const w = await setup();
      const docked = () => holds({ docked: true }, { ...fixOf(w.run.c, null), stepT: 0 });
      const frame = () => page(() => w.ns.frame(1 / 60));
      try {
        frame();
        expect(docked()).toBe(false);
        await ACTIONS.find((a) => a.id === "bob:dock")!.run(w);
        frame();
        expect(docked()).toBe(true);
        await end(w);
        frame();
        expect([docked(), dockViolations(w, how).map((x) => x.id)]).toEqual([false, []]);
        if (how !== "the connection lost") return;
        // (taken back, Bob there still: docked again)
        expect(await until(() => w.pilot.status === "online" && !!w.pilot.room, 5000)).toBe(true);
        frame();
        expect([docked(), dockViolations(w, "back").map((x) => x.id)]).toEqual([true, []]);
      } finally {
        await teardown(w);
      }
    });

  test("witness RDOCK-7: let go while Bob was cut and not said again at his return, as before 30 Dec 2026 — seen; the game's own code, nothing", async () => {
    const seen = async (mute: boolean) => {
      const causes = new Map<string, string[]>();
      const s = spec(causes, 2);
      await exploreAsync({
        ...s,
        setup: async () => {
          const w = await s.setup();
          const real = w.pilot.event.bind(w.pilot);
          if (mute) w.pilot.event = (e) => (e.kind === "undock" && (e as { again?: boolean }).again ? true : real(e));
          return w;
        },
        actions: s.actions.filter((a) => ["dock", "bob:blink"].includes(a.id)),
      });
      return [...causes.keys()];
    };
    expect(await seen(true)).toEqual(["RDOCK-7:TOLD bob:blink"]);
    expect(await seen(false)).toEqual([]);
  });

  test("witness RDOCK-5: Bob's undocking not heard — his link kept is seen; heard, nothing", async () => {
    const w = await setup();
    try {
      page(() => w.ns.frame(1 / 60));
      await ACTIONS.find((a) => a.id === "bob:dock")!.run(w);
      expect(linksOf(w).get(w.bobSlot)?.host).toBe(mySlot(w));
      // (his undocking said, the session deaf to it)
      w.bobLast = "undock";
      expect(dockViolations(w, "inject").map((x) => x.id)).toContain("RDOCK-5:LET-GO");
      await ACTIONS.find((a) => a.id === "bob:undock")!.run(w);
      expect(dockViolations(w, "bob:undock").map((x) => x.id)).toEqual([]);
    } finally {
      await teardown(w);
    }
  });
});

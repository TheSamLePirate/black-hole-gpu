import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { setHomePose } from "../../src/camera";
import { fleet } from "../../src/fleet";
import { OwnLoss } from "../../src/game/ownloss";
import { ourGroundPose } from "../../src/game/place";
import { type HeliApi, heliApi } from "../../src/heli/api";
import { runBot } from "../../src/net/bot";
import { NetClient } from "../../src/net/client";
import { setGroundRelief } from "../../src/system/our-surface";
import { M_SECONDS } from "../../src/units";
import type { VesselId } from "../../src/vessels";
import { vesselHulls } from "../../src/system/collide";
import { heliRoomViolations } from "../../src/verify/roomheli-invariants";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";
import { teardownWorld } from "./flight-world";
import { type NetSessionT, page, pilotSession, startRooms, until } from "./room-world";

// Two helicopters in a room, through the REAL room server (docs/PLAN-RESEAU-APPAREILS.md A4, A5): the pilot's game — its real NetSession on an
// H145's own controller, over Edwards — and Ana, a player without a screen (src/net/bot.ts) in an H145 on a circle at 35 m/s, whose rescue is told
// as a page tells it. Ours on her wing, let go by the hand, sent elsewhere, following her view, back, in a jet; her rescue told, over; she
// leaves; we leave — in every order up to the depth —, judged after a moment flown by src/verify/roomheli-invariants.ts RHELI-1…7. Then the
// witnesses.

setDefaultTimeout(660_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const { url, stop } = startRooms("heli");
afterAll(async () => {
  setGroundRelief("earth", null);
  resetFlights();
  await stop();
});
const AT = { lat: 34.905, lon: -117.884 };
const D = 180 / Math.PI;

type Vec3 = [number, number, number];
interface W {
  run: Run;
  api: HeliApi;
  ns: NetSessionT;
  pilot: NetClient;
  ana: Awaited<ReturnType<typeof runBot>>;
  slot: number;
  here: boolean;
  /** the screen of our loss, as main.ts wires it (game/ownloss.ts) */
  loss: OwnLoss<{ why: string; kind: string }>;
  card: { drawn: { why: string; kind: string } | null; kind: string | null; said: string[]; held: number };
  /** ours in trouble */
  hurt?: boolean;
}
let devices = 0;
async function setup(): Promise<W> {
  resetFlights();
  setGroundRelief("earth", () => 700);
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.c.roomTasks.clear();
  const api = heliApi(run.c);
  run.fly(0.1);
  if (api.fly("h145")) throw new Error("no helicopter");
  api.air({ lat: AT.lat, lon: AT.lon, h: 1000, hdg: 0, speed: 20 });
  const id = ++devices;
  const pilot = new NetClient({ url, build: "test", id: { device: `pih-${id}`, name: "Pia", colour: "#ff8800" } });
  const { code } = await pilot.create(`HELI${id}`, run.c.nowTime() * M_SECONDS);
  const ana = await runBot({ url, room: code, name: "Ana", kind: "h145", flight: { ...AT, alt: 1100, radius: 1500, speed: 35 } });
  const slot = ana.net.room!.slot;
  if (!(await until(() => pilot.clock.synced && !!pilot.remotes.track(slot), 3000))) throw new Error("Ana not heard");
  const card: W["card"] = { drawn: null, kind: null, said: [], held: 0 };
  const { c } = run;
  const placeAt = (p: { X: Vec3; vel: Vec3; fwd: Vec3; up: Vec3 }) => {
    c.puppet = null;
    setHomePose(c.s, p.X, p.fwd, p.up, p.vel);
    c.newFlight();
    c.sync();
  };
  const loss = new OwnLoss<{ why: string; kind: string }>({
    camera: c,
    draw: (C) => void (card.drawn = C),
    erase: () => void (card.drawn = null),
    say: (why) => void card.said.push(why),
    fly: (kind) => void ((c.s.vessel = kind), c.switchVessel(kind)),
    placeAt,
    hold: () => void card.held++,
  });
  const w: W = { run, api, pilot, ana, slot, here: true, ns: pilotSession(run, pilot), loss, card };
  const d = (w.ns as unknown as { d: Record<string, unknown> }).d;
  d.onFollow = () => loss.begin();
  // (set down again, an exercise begun anew: as main.ts)
  c.onCraftBack = () => loss.drop();
  // (his kind taken as the page's tools take it)
  d.tools = {
    ...(d.tools as object),
    set: (k: string, v: VesselId) => {
      if (k === "vessel") (c.s.vessel = v), c.switchVessel(v);
      else (c.s as unknown as Record<string, unknown>)[k] = v;
    },
  };
  frame(w);
  return w;
}
/** ours lost for good — the helicopter's hull on the ground, the jet's structure —, its screen up as the game alone puts it */
const lose = (w: W) => {
  const c = w.run.c;
  if (w.ns.follow) return;
  const F = c.flownHeli();
  if (F) F.lost = c.heliRun!.said = "ground";
  c.airFlight.failure = "The hull struck the ground";
  w.card.kind = fleet.active;
  w.loss.raise({ why: c.airFlight.failure, kind: fleet.active });
};
function teardown(w: W) {
  w.ana.stop();
  w.pilot.close();
  page(() => w.ns.frame(1 / 60));
  w.run.c.puppet = null;
  teardownWorld(w.run);
}
/** a frame of the page: the flight — ours or the one followed —, the session's; on the room's clock */
const frame = (w: W, dt = 1 / 30) => {
  const c = w.run.c;
  if (!c.puppetStep()) w.run.fly(dt);
  const t = w.pilot.room ? w.pilot.roomNow() : Number.NaN;
  if (Number.isFinite(t)) c.time = c.shipTime = t / M_SECONDS;
  page(() => w.ns.frame(dt));
  if (!w.ns.follow) w.loss.end();
};
const frames = (w: W, n: number) => {
  for (let k = 0; k < n; k++) frame(w);
};
const heard = async (w: W, f: () => boolean) => {
  if (!(await until(() => (frame(w), f()), 1500)) && w.pilot.room && w.here) throw new Error("not heard");
};
const RESCUE = {
  ...{ id: "mountain", smoke: { lat: AT.lat / D, lon: AT.lon / D }, lamp: null },
  things: [{ id: "heli-victim", lat: AT.lat / D, lon: AT.lon / D, h: 700, heading: 0.7 }],
};
const tell = (w: W, v: unknown) => {
  w.ana.net.event({ kind: "htk", v } as never);
  return heard(w, () => !!v === w.run.c.roomTasks.told.has(w.slot));
};
const ACTIONS: ExploreAction<W>[] = [
  { id: "form", run: (w) => w.ns.formation(w.slot) },
  { id: "stick", run: (w) => (w.run.c.codes.add("KeyW"), frames(w, 10), w.run.c.codes.clear()) },
  { id: "go", run: (w) => w.api.go({ lat: AT.lat + 0.02, lon: AT.lon, name: "THERE" }) },
  { id: "task", run: (w) => w.api.task("hover") },
  { id: "follow", run: (w) => (w.ns.setFollow(w.slot), frames(w, 3)) },
  { id: "unfollow", run: (w) => w.ns.setFollow(null) },
  // (taken by the pilot, under his own screen too: no return from another's view, its craft not judged)
  { id: "switch:f35", run: (w) => void ((w.run.s.vessel = "f35"), (w.card.kind = null)) },
  // (ours in trouble: an engine on fire, then the rotor slowing — or the jet's)
  {
    id: "trouble",
    run: (w) => (
      (w.hurt = true), w.run.c.flownHeli() ? void w.api.fail("engine1") : void w.run.c.damageHit("eng1", 1, "gun", { fire: true })
    ),
  },
  // (… lost for good: a screen over the picture)
  { id: "lost", run: lose },
  { id: "ana:rescue", run: (w) => tell(w, RESCUE) },
  { id: "ana:over", run: (w) => tell(w, null) },
  {
    id: "ana:leaves",
    run: async (w) => {
      w.ana.stop();
      w.here = false;
      await until(() => (frame(w), w.pilot.room?.members.length !== 2), 1500);
    },
  },
  { id: "leave", run: (w) => (w.pilot.leave(), frame(w)) },
];
const judge = (w: W) => {
  const now = w.pilot.room ? w.run.c.nowTime() * M_SECONDS : 0;
  const others = (w.pilot.room?.members ?? []).map((m) => m.slot).filter((s) => s !== w.pilot.room?.slot);
  return heliRoomViolations(w.run.c, {
    others,
    flying: others.filter((s) => {
      const x = w.pilot.remotes.track(s)?.at(now);
      return !!x && !(x.flags & 1);
    }),
    followed: w.ns.followed,
    follow: (w.ns as unknown as { follow: { slot: number } | null }).follow?.slot ?? null,
    loss: { pending: w.loss.pending, drawn: !!w.card.drawn, kind: w.card.kind },
  });
};

describe("A4, A5 — two helicopters in a room, through the real server", () => {
  test(`on her wing, following her, her rescue told, the leaves, in every order — depth ${DEPTH}`, async () => {
    const causes = new Map<string, string[]>();
    let path: string[] = [];
    let wings = 0;
    const r = await exploreAsync<W>({
      setup: () => {
        path = [];
        return setup();
      },
      teardown,
      actions: ACTIONS.map((a) => ({ id: a.id, run: (w: W) => (path.push(a.id), a.run(w)) })),
      key: (w) =>
        [
          w.run.c.s.vessel,
          w.ns.formSlot() ?? "-",
          !!w.run.c.heliRun?.go,
          w.run.c.heliTask?.task.id ?? "-",
          w.ns.followed ? "seen" : "-",
          w.run.c.roomTasks.told.size,
          w.pilot.room ? "in" : "out",
          w.here,
          !!w.hurt,
          w.loss.pending,
        ].join("|"),
      check: (w, action) => {
        if (!action.endsWith(":settled")) return [];
        if (w.ns.formSlot() !== null) wings++;
        const out = judge(w);
        for (const x of out) if (!causes.has(`${x.id} ${x.why}`)) causes.set(`${x.id} ${x.why}`, [...path]);
        return out;
      },
      settle: (w) => frames(w, 20),
      depth: DEPTH,
    });
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms, ${wings} on her wing; ${causes.size} cause(s)` +
        [...causes].map(([k, p]) => `\n    ${k}  ← ${p.join(" › ")}`).join(""),
    );
    expect(r.thrown.map((x) => `${x.error} ← ${x.path.join(" ")}`)).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
    expect(r.states).toBeGreaterThan(12);
    expect(wings).toBeGreaterThan(3);
  });

  test("on her wing in real time: her circle followed, her place told to the room; she leaves: let go, said, in flight", async () => {
    const w = await setup();
    try {
      expect(w.ns.formation(w.slot)).toContain("In formation on Ana");
      expect(w.ns.formSlot()).toBe(w.slot);
      frames(w, 5);
      expect(judge(w)).toEqual([]);
      w.ana.stop();
      await until(() => (frame(w), w.pilot.room?.members.length === 1), 3000);
      await until(() => (frame(w), w.ns.formSlot() === null), 5000);
      expect(w.ns.formSlot()).toBeNull();
      expect(w.run.msgs.join("|")).toContain("Ana lost");
      expect(w.api.state()!.lost).toBeNull();
    } finally {
      teardown(w);
    }
  });

  test("witnesses: each invariant sees the defect injected for it, and nothing else before", async () => {
    const w = await setup();
    try {
      const c = w.run.c;
      const ids = () => [...new Set(judge(w).map((x) => x.id))];
      await tell(w, RESCUE);
      w.ns.formation(w.slot);
      frames(w, 5);
      expect(ids()).toEqual([]);
      const told = c.roomTasks.told.get(w.slot)!;
      // RHELI-1: a player's kept, gone from the room
      c.roomTasks.told.set(6, { ...told, things: [] });
      expect(ids()).toEqual(["RHELI-1:PRESENT"]);
      c.roomTasks.told.delete(6);
      // RHELI-2: on the wing of nobody; a heading held at once
      const wing = c.heliRun!.go!.to[0]!.wing!;
      wing.slot = 7;
      expect(ids()).toEqual(["RHELI-2:WING"]);
      wing.slot = w.slot;
      const up = c.flownHeli()!.afcs.up;
      up.hdg = 1;
      expect(ids()).toEqual(["RHELI-2:WING"]);
      up.hdg = null;
      // RHELI-3: something nobody told
      const ships = c.roomTaskShips;
      const one = ships.call(c)[0]!;
      expect(one.id).toBe("heli-victim");
      c.roomTaskShips = (() => [{ ...one, id: "heli-raft" }]) as never;
      expect(ids()).toEqual(["RHELI-3:STANDS"]);
      c.roomTaskShips = ships;
      // RHELI-4: a craft shown as followed, no one followed
      w.ns.followed = w.ns.ships[0]!;
      expect(ids()).toEqual(["RHELI-4:FOLLOWED"]);
      w.ns.followed = null;
      // RHELI-5: a thing of ours no page reads
      c.heliRun!.lying.push({ kind: "crate", lat: 9, lon: 0, h: 0, heading: 0 });
      expect(ids()).toEqual(["RHELI-5:TOLD"]);
      c.heliRun!.lying = [];
      expect(ids()).toEqual([]);
      // RHELI-6: the docking aid of the craft flown before — gone at the next frame
      c.dockInfo = { title: "Ana's Space Shuttle", range: 0.01 } as never;
      expect(ids()).toEqual(["RHELI-6:DOCK"]);
      frame(w);
      expect(ids()).toEqual([]);
      // RHELI-7: her view followed: quiet; ours read as hers: the Shuttle's or the jet's figures over her craft
      w.ns.setFollow(w.slot);
      frames(w, 3);
      expect(ids()).toEqual([]);
      c.followsOther = false;
      expect(ids()).toEqual(["RHELI-7:QUIET"]);
    } finally {
      teardown(w);
    }
  });

  for (const ours of ["h145", "ec130", "f35"] as const)
    test(`our ${ours} lost, then another followed: its screen off his view, back over our craft as it was lost`, async () => {
      const w = await setup();
      try {
        const c = w.run.c;
        const ids = () => [...new Set(judge(w).map((x) => x.id))];
        if (ours !== "h145") w.run.s.vessel = ours;
        frames(w, 5);
        expect(fleet.active).toBe(ours);
        if (ours === "ec130") expect(w.api.air({ lat: AT.lat, lon: AT.lon, h: 1000, hdg: 0, speed: 0 })).toBeNull();
        frame(w);
        lose(w);
        const wreck = c.heliRun;
        // (a helicopter's in its own flight: this world's clock is the room's, moved on after its picture)
        const where = () => (ours === "f35" ? c.netOwn()!.p : c.heliRun!.flight.position());
        const at = [...where()];
        const card = w.card.drawn;
        expect(card).not.toBeNull();
        expect(ids()).toEqual([]);
        w.ns.setFollow(w.slot);
        frames(w, 5);
        expect(fleet.active).toBe("h145");
        expect(w.card.drawn).toBeNull();
        expect(ids()).toEqual([]);
        // (the witness: the screen left up, as until 29 Dec 2026)
        w.card.drawn = card;
        expect(ids()).toEqual(["RHELI-8:CARD"]);
        w.card.drawn = null;
        w.ns.setFollow(null);
        w.loss.end();
        expect(w.card.drawn as typeof card).toBe(card);
        expect(ids()).toEqual([]);
        expect(fleet.active).toBe(ours);
        if (ours !== "f35") {
          expect(c.heliRun).toBe(wreck);
          expect(c.flownHeli()!.lost).toBe("ground");
        }
        const off = Math.hypot(...at.map((x, k) => x - where()[k]!));
        console.log(`  ${ours}: ${off.toFixed(2)} m from where it was lost`);
        expect(off).toBeLessThan(5);
        expect(w.card.held).toBe(1);
        // (the witness: its craft not given back)
        c.airFlight.failure = null;
        expect(ids()).toEqual(["RHELI-8:CARD"]);
        // (its choice taken: gone for good)
        w.loss.drop();
        expect(ids()).toEqual([]);
        w.ns.setFollow(w.slot);
        frames(w, 2);
        w.ns.setFollow(null);
        frames(w, 2);
        expect([w.card.drawn, w.loss.pending]).toEqual([null, false]);
      } finally {
        teardown(w);
      }
    });

  test("a loss told while another is followed: a line, its screen at our return; what is owed our craft, then too", async () => {
    const w = await setup();
    try {
      w.ns.setFollow(w.slot);
      frames(w, 3);
      w.loss.raise({ why: "Ejected — landed safely", kind: "h145" });
      expect([w.card.drawn, w.card.said]).toEqual([null, ["Ejected — landed safely"]]);
      let down = 0;
      w.loss.owe("h145", () => void down++);
      frames(w, 2);
      expect(down).toBe(0);
      w.ns.setFollow(null);
      w.loss.end();
      expect(down).toBe(1);
      w.loss.end();
      w.loss.owe("h145", () => void down++);
      expect(down).toBe(2);
    } finally {
      teardown(w);
    }
  });

  test("another followed, a third flies through him: no crash of ours", async () => {
    const w = await setup();
    try {
      const d = (w.ns as unknown as { d: { onCollide: (slot: number) => void } }).d;
      const hit: number[] = [];
      d.onCollide = (slot) => void hit.push(slot);
      const inner = w.ns as unknown as { placedAt: number; collidedAt: number };
      // (the hulls' sizes: the page's, from their models)
      const size = vesselHulls.h145.radius;
      const through = async () => {
        vesselHulls.h145.radius = 7;
        for (let k = 0; k < 25 && !hit.length; k++) {
          await Bun.sleep(20);
          inner.placedAt = inner.collidedAt = -1e9;
          frame(w);
        }
        vesselHulls.h145.radius = size;
      };
      // (a third by us, Ana's own flight read at no distance)
      const c = w.run.c;
      const ships = c.netShips.bind(c);
      let third = 0;
      c.netShips = ((...a: Parameters<typeof ships>) => {
        const all = ships(...a);
        const her = all.find((x) => x.slot === w.slot);
        return her ? [...all, { ...her, slot: third, dist: 0.5, state: { ...her.state, ahead: 0 } }] : all;
      }) as never;
      third = w.slot + 1;
      const track = w.pilot.remotes.track.bind(w.pilot.remotes);
      // (his samples steady, whatever this machine's load)
      const samples = [0, 0.1, 0.2].map((t) => ({ t, p: [0, 0, 0], v: [0, 0, 0] }));
      w.pilot.remotes.track = ((slot: number, walker?: boolean) => (slot === third ? { samples } : track(slot, walker))) as never;
      // (our place read still: this world's clock jumps under it, and a jump is a placing)
      const own = { ...c.netOwn()!, h: 1000 };
      c.netOwn = () => own;

      w.ns.setFollow(w.slot);
      await through();
      expect(hit).toEqual([]);
      w.ns.setFollow(null);
      w.api.air({ lat: AT.lat, lon: AT.lon, h: 1000, hdg: 0, speed: 20 });
      await through();
      expect(hit).toEqual([third]);
    } finally {
      teardown(w);
    }
  });

  test("parked, told twice a second; put elsewhere: told at once, once", async () => {
    const w = await setup();
    try {
      const c = w.run.c;
      const sent: number[] = [];
      const send = w.pilot.sendCraft.bind(w.pilot);
      w.pilot.sendCraft = (s) => (sent.push(s.p[0]), send(s));
      // (its jet, still on the ground)
      w.run.s.vessel = "f35";
      frames(w, 5);
      const own = { ...c.netOwnState()!, v: [0, 0, 0] as [number, number, number] };
      let x = 0;
      c.netOwnState = () => ({ ...own, p: [own.p[0] + x, own.p[1], own.p[2]] });
      c.landed = true;
      const still = () => page(() => w.ns.frame(1 / 60));
      still();
      await Bun.sleep(600);
      still();
      sent.length = 0;
      for (let k = 0; k < 5; k++) still();
      expect(sent).toEqual([]);
      x = 69;
      for (let k = 0; k < 5; k++) still();
      expect(sent.map((p) => p - own.p[0])).toEqual([69]);
    } finally {
      teardown(w);
    }
  });

  test("a co-op role stopped (another craft taken): given back, the room told; another's given back, free for us — nothing lost", async () => {
    const w = await setup();
    try {
      const c = w.run.c;
      const role = (slot: number) => ({ slot, i: 1, n: 2, ended: false, ok: false });
      const roles = new Map([
        ["shuttle", role(w.slot)],
        ["ranger", role(w.pilot.room!.slot)],
      ]);
      w.ns.coop = { id: "coop-shuttle", roles, mine: "ranger", told: false };
      const sent: Record<string, unknown>[] = [];
      const real = w.pilot.event;
      w.pilot.event = (e: never) => (sent.push(e), real.call(w.pilot, e));
      c.onMissionProgress!({ id: "coop:coop-shuttle:ranger", i: 1, n: 2, ended: false, ok: false, left: true });
      frames(w, 2);
      expect(sent.find((e) => e.kind === "coopst")).toMatchObject({ role: "ranger", left: true, ended: false });
      expect<unknown[]>([w.ns.coop.mine, roles.get("ranger")!.slot, roles.get("ranger")!.i, w.ns.coop.told]).toEqual([
        null,
        null,
        0,
        false,
      ]);
      w.ana.net.event({ kind: "coopst", id: "coop-shuttle", role: "shuttle", i: 1, ended: false, ok: false, left: true } as never);
      await heard(w, () => roles.get("shuttle")!.slot === null);
      expect<unknown[]>([roles.get("shuttle")!.slot, roles.get("shuttle")!.i, w.ns.coop.told]).toEqual([null, 0, false]);
    } finally {
      teardown(w);
    }
  });

  test("a co-op mission won by our role, the last one: its report is the one left on the screen, after our role's own", async () => {
    const w = await setup();
    try {
      const c = w.run.c;
      const shown: string[] = [];
      c.onFlightReport = (r) => void (r && shown.push(r.title));
      const role = (slot: number, ended: boolean) => ({ slot, i: ended ? 2 : 1, n: 2, ended, ok: ended });
      const roles = new Map([
        ["shuttle", role(w.slot, true)],
        ["ranger", role(w.pilot.room!.slot, false)],
      ]);
      w.ns.coop = { id: "coop-shuttle", roles, mine: "ranger", told: false };
      frames(w, 2);
      expect(shown).toEqual([]);
      c.onMissionProgress!({ id: "coop:coop-shuttle:ranger", i: 2, n: 2, ended: true, ok: true });
      c.onFlightReport({ title: "Mission · Ranger" } as never);
      frames(w, 2);
      expect(shown).toHaveLength(2);
      expect(shown[1]).toContain("Co-op");
    } finally {
      teardown(w);
    }
  });
});

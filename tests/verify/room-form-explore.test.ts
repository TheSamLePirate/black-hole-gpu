import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { CameraController } from "../../src/controls";
import { NetClient } from "../../src/net/client";
import { runBot } from "../../src/net/bot";
import { isNetTarget, netTargetId } from "../../src/targeting";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey, guidanceOn } from "../../src/verify/flight-state";
import type { Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, exploreAsync } from "./explorer";
import { FLIGHT_ACTIONS, teardownWorld, WORLDS } from "./flight-world";
import { type NetSessionT, netSessionModule, page, pilotSession, startRooms, until } from "./room-world";

// Two players flying together through the REAL room server (docs/PLAN-VERIFICATION-REELLE.md, lot V8): the pilot's game — its real
// NetSession on the F-35B's controller over Edwards — and Bob, a player without a screen (src/net/bot.ts: the network's own test
// pilot, its F-35 on a 3 km circle over Edwards at 3 000 m, its samples sent 30 times a second as a page would), on server/rooms.ts.
// The pilot takes his wing (ui/netsession.ts formation — the room panel's, TARS's), and that mixed with the guidance's orders,
// Backspace, the ejection, a change of craft, Bob leaving and the pilot leaving, in every order up to the depth. Judged:
//   ROOM-6:LEADER-PRESENT — a formation on a player flies only on one heard in the room: Bob gone, or we gone, it is let go;
//   ROOM-7:LINKS-PRESENT — nothing of ours holds on a player not heard in our room (V10 lot 13, the network graph's N-P2/N-P3, a
//     hand-written model until then): followed (a passenger's, a spectator's), targeted — Bob gone, or we gone;
//   ROOM-8:LET-GO — a formation let go by the room (Bob gone, or we gone) leaves the jet on its own holds: the formation's hold
//     gone, no afterburner, its air brake in, the altitude and the speed held where the jet is, the letting go said;
//   and the flight's FLT-1…7 (the formation one guidance among the others, the A320's and the ejected jet's guards).

setDefaultTimeout(600_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const { url, stop } = startRooms("form");
afterAll(stop);

interface W {
  run: Run;
  ns: NetSessionT;
  pilot: NetClient;
  bob: Awaited<ReturnType<typeof runBot>>;
  bobSlot: number;
}

let devices = 0;
async function setup(): Promise<W> {
  const run = WORLDS[0]!.setup();
  const id = ++devices;
  const pilot = new NetClient({ url, build: "test", id: { device: `pia-${id}`, name: "Pia", colour: "#ff8800" } });
  // (the room's clock set on our scene's: Bob's samples read at our time are where he flies)
  const { code } = await pilot.create(`FORM${id}`, run.c.nowTime());
  const bob = await runBot({ url, room: code, name: `Bob${id}` });
  const bobSlot = bob.net.room!.slot;
  if (!(await until(() => pilot.room?.members.length === 2 && pilot.clock.synced && !!pilot.remotes.track(bobSlot), 3000)))
    throw new Error("Bob not heard in the room");
  const ns = pilotSession(run, pilot);
  return { run, ns, pilot, bob, bobSlot };
}
async function teardown(w: W) {
  w.bob.stop();
  w.pilot.close();
  teardownWorld(w.run);
}

const pilotAct = (id: string) => {
  const a = FLIGHT_ACTIONS.find((x) => x.id === id)!;
  return { id, run: (w: W) => a.run(w.run) };
};
const ACTIONS: ExploreAction<W>[] = [
  { id: "form", run: (w) => w.ns.formation(w.bobSlot) },
  // (the room panel's « follow », TARS's: our craft his puppet; his craft targeted — the target list's, the radar's)
  { id: "follow", run: (w) => w.ns.setFollow(w.bobSlot) },
  { id: "target", run: (w) => void (w.run.c.s.target = netTargetId(w.bobSlot)) },
  pilotAct("tanker"),
  pilotAct("ils"),
  pilotAct("release"),
  pilotAct("eject"),
  pilotAct("switch:a320"),
  { id: "bob:leave", run: (w) => (w.bob.stop(), until(() => w.pilot.room?.members.length === 1, 1500)) },
  {
    id: "pilot:leave",
    run: (w) => {
      w.pilot.leave();
      page(() => w.ns.frame(1 / 60));
    },
  },
];

interface Before {
  craft: string;
  broken: string[];
  /** in formation, its air brake out, the messages said so far (ROOM-8) */
  form: boolean;
  braked: boolean;
  msgs: number;
}

/** ROOM-8: a formation let go by the room (its leader gone, or we gone) leaves the jet on its own holds, said. */
export function letGoViolations(w: W, act: string, b: Before): { id: string; why: string }[] {
  const c = w.run.c;
  if (!b.form || c.form || c.s.vessel !== b.craft || !/^(bob|pilot):leave$/.test(act)) return [];
  const out: { id: string; why: string }[] = [];
  const bad = (why: string) => out.push({ id: "ROOM-8:LET-GO", why: `${act}: ${why}` });
  const m = c.jetModes;
  if (m.form !== undefined || m.formDist !== undefined) bad(`the formation's hold left (${m.form}, ${m.formDist})`);
  if (m.ab) bad("the afterburner left on");
  if (b.braked && c.airBrake !== 0) bad(`the formation's air brake left out (${c.airBrake})`);
  const f = c.jetFigures();
  if (f && m.alt !== null && Math.abs(m.alt - f.h) > 30) bad(`the altitude held ${m.alt} m, the jet at ${Math.round(f.h)} m`);
  if (f && m.spd !== null && Math.abs(m.spd - f.V) > 10) bad(`the speed held ${m.spd} m/s, the jet at ${Math.round(f.V)} m/s`);
  if (!w.run.msgs.slice(b.msgs).some((x) => /formation/i.test(x))) bad("the formation let go unsaid");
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
    actions: ACTIONS.map((a) => ({ id: a.id, run: (w: W) => (path.push(a.id), a.run(w)) })),
    key: (w) =>
      [
        flightKey(w.run.c),
        w.run.c.form ? `form:${w.run.c.form.slot}` : "-",
        (w.ns as unknown as { follow: unknown }).follow ? "follow" : "-",
        isNetTarget(String(w.run.c.s.target)) ? "target" : "-",
        w.pilot.room ? "in" : "out",
        w.bob.net.room ? "bob" : "-",
      ].join("|"),
    before: (w): Before => ({
      craft: w.run.c.s.vessel,
      broken: flightViolations(w.run.c, { action: "-" }).map((x) => x.id),
      form: !!w.run.c.form,
      braked: !!w.run.c.form?.braked,
      msgs: w.run.msgs.length,
    }),
    check: (w, action, before) => {
      const b = before as Before | undefined;
      const act = action.replace(/:settled$/, "");
      const out = flightViolations(w.run.c, { action: act, craftBefore: b?.craft }).filter((x) => !b?.broken.includes(x.id));
      // (after a moment flown: the formation on a player only on one still heard in our room)
      const F = w.run.c.form;
      if (action.endsWith(":settled") && F && F.slot >= 0) {
        const there = !!w.pilot.room?.members.some((m) => m.slot === F.slot);
        if (!there) out.push({ id: "ROOM-6:LEADER-PRESENT", why: `${act}: on slot ${F.slot}, gone from the room` });
      }
      if (action.endsWith(":settled")) {
        const heard = (slot: number) => !!w.pilot.room?.members.some((m) => m.slot === slot);
        const fo = (w.ns as unknown as { follow: { slot: number } | null }).follow;
        if (fo && !heard(fo.slot)) out.push({ id: "ROOM-7:LINKS-PRESENT", why: `${act}: following slot ${fo.slot}, not in the room` });
        const tg = String(w.run.c.s.target);
        if (isNetTarget(tg) && !heard(Number(tg.slice(4))))
          out.push({ id: "ROOM-7:LINKS-PRESENT", why: `${act}: targeting ${tg}, not in the room` });
        if (b) out.push(...letGoViolations(w, act, b));
      }
      for (const x of out) {
        const k = `${x.id} ${act}`;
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

describe("V8 — two players flying together, through the real server", () => {
  test(`the formation on Bob, the guidance's orders, Backspace, the ejection, a change of craft, the leaves — depth ${DEPTH}`, async () => {
    const causes = new Map<string, string[]>();
    const r = await exploreAsync(spec(causes));
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        r.counterexamples.map((x) => `\n    [${x.when}] ${x.invariant}: ${x.why}  ← ${x.path.join(" › ")}`).join(""),
    );
    expect(r.thrown).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
  });

  test("witness ROOM-6: the formation kept when its leader is lost or the room left — on a player gone", async () => {
    const was = CameraController.prototype.formOff;
    CameraController.prototype.formOff = function (this: CameraController, why?: string) {
      if (why && /lost|perdu|out of the room|hors du salon/i.test(why)) return;
      return was.call(this, why);
    };
    const causes = new Map<string, string[]>();
    try {
      // (the formation, then Bob or we leaving)
      await exploreAsync({
        ...spec(causes, 2),
        actions: spec(causes, 2).actions.filter((a) => ["form", "bob:leave", "pilot:leave"].includes(a.id)),
      });
    } finally {
      CameraController.prototype.formOff = was;
    }
    console.log(`  ${[...causes.keys()].join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith("ROOM-6:LEADER-PRESENT "))).toBe(true);
  });

  test("witness ROOM-8: the formation dropped bare — its hold and afterburner left, its letting go unsaid — is seen", async () => {
    const was = CameraController.prototype.formOff;
    CameraController.prototype.formOff = function (this: CameraController) {
      this.form = null;
    };
    const causes = new Map<string, string[]>();
    try {
      await exploreAsync({
        ...spec(causes, 2),
        actions: spec(causes, 2).actions.filter((a) => ["form", "bob:leave", "pilot:leave"].includes(a.id)),
      });
    } finally {
      CameraController.prototype.formOff = was;
    }
    console.log(`  ${[...causes.keys()].join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith("ROOM-8:LET-GO "))).toBe(true);
  });

  test("witness ROOM-7: the follow never let go — a player gone still followed", async () => {
    const proto = netSessionModule().NetSession.prototype as unknown as { unfollow(): void };
    const was = proto.unfollow;
    proto.unfollow = () => {};
    const causes = new Map<string, string[]>();
    try {
      await exploreAsync({
        ...spec(causes, 2),
        actions: spec(causes, 2).actions.filter((a) => ["follow", "bob:leave", "pilot:leave"].includes(a.id)),
      });
    } finally {
      proto.unfollow = was;
    }
    console.log(`  ${[...causes.keys()].join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith("ROOM-7:LINKS-PRESENT "))).toBe(true);
  });

  test("the formation reaches: on Bob's wing, heard through the server", async () => {
    const w = await setup();
    try {
      const said = w.ns.formation(w.bobSlot);
      console.log(`  ${said}`);
      expect(guidanceOn(w.run.c)).toContain("form");
      w.run.fly(1 / 3);
      page(() => w.ns.frame(1 / 3));
      expect(w.run.c.form?.slot).toBe(w.bobSlot);
    } finally {
      await teardown(w);
    }
  });
});

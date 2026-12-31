import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { fleet } from "../../src/fleet";
import { HeldGuard, handsOff } from "../../src/game/heldpilot";
import { add, scale } from "../../src/math/vec3";
import { setGroundRelief } from "../../src/system/our-surface";
import { C_MPS, M_SECONDS } from "../../src/units";
import { type HeldSeen, heldViolations } from "../../src/verify/roomheld-invariants";
import { resetFlights } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";
import {
  AT,
  ask,
  frame,
  frames,
  GROUND,
  look,
  mine,
  OURS,
  type Ours,
  place,
  setup as world,
  teardown,
  type V3,
  type W,
} from "./room-held-world";
import { startRooms, until } from "./room-world";

// Our craft held by its autopilot while another player is followed (docs/PLAN-RESEAU-APPAREILS.md §5), through the REAL room server: our own
// NetSession on our craft's controller — a jet, an airliner, a helicopter, a drone in the air over Edwards, a jet standing there, a Ranger in orbit —
// and Ana, a player without a screen, in an A320 on a circle. Followed, let go, an order given meanwhile, the scene's clock set, she leaves, we leave, in
// every order up to the depth, judged by src/verify/roomheld-invariants.ts HELD-1, 3, 4, 5, 7, 8. Then the ridge ahead, and the witnesses.

setDefaultTimeout(230_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const { url, stop } = startRooms("held");
const setup = (ours: Ours, h?: number) => world(url, ours, h);
afterAll(async () => {
  setGroundRelief("earth", null);
  resetFlights();
  await stop();
});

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

/** a ridge across the way, `ahead` metres east of Edwards, `h` over the plain, 4 km wide — north to south, not a ring about it: the F-35 turned back
 *  from the wall met it again behind, 148 s later (docs/PROBLEMES-A-REGLER.md, `room-held-explore`) */
const ridge = (ahead: number, h: number) =>
  setGroundRelief("earth", (q) => {
    const lon = Math.atan2(q[1], q[0]);
    const [la, lo] = [(AT.lat * Math.PI) / 180, (AT.lon * Math.PI) / 180];
    const e = (lon - lo) * Math.cos(la) * 6.371e6;
    return GROUND + h * Math.max(0, 1 - Math.abs(e - ahead) / 2000);
  });
const follow = (w: W) => {
  w.ns.setFollow(w.slot);
  frames(w, 3);
  expect(w.ns.held.c).not.toBeNull();
};

describe("A7 — what the autopilot does for the one who looks elsewhere", () => {
  for (const [ours, h, ahead, does] of [
    ["f35", 1200, 14_000, "over it"],
    ["a320", 1200, 24_000, "over it"],
    // (a wall it could not climb: turned back from it)
    ["f35", 6000, 15_000, "turned back"],
  ] as const)
    test(`our ${ours} held 450 m over the plain, a relief of ${h} m ahead: ${does}, never lost; without its guard, lost`, async () => {
      const proto = HeldGuard.prototype as unknown as { relief: () => void };
      const watch = proto.relief;
      const fly = async (guard: boolean) => {
        const w = await world(url, ours, 450, { stepClock: true });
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
      expect(ids({ sentMissed: 3 })).toEqual(["HELD-5:TOLD"]);
      // (seconds of flight run in a blink of the wall's clock: nothing was due)
      expect(ids({ sentAgo: 5, sentMissed: 0 })).toEqual([]);
      // (and for good: its samples no longer sent, seen within the second)
      const S = w.ns as unknown as { sendOurs: unknown };
      const send = S.sendOurs;
      S.sendOurs = () => {};
      expect(await until(() => (frame(w), ids().includes("HELD-5:TOLD")), 1000)).toBe(true);
      S.sendOurs = send;
      expect(await until(() => (frame(w), !ids().length), 1000)).toBe(true);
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

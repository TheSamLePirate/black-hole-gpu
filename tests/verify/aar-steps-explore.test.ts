import { afterEach, describe, expect, test } from "bun:test";
import { gcasForget } from "../../src/controller/gcas";
import { CameraController } from "../../src/controls";
import { AAR, gapOf, hoseDir, probeTipAt, trailPoint } from "../../src/game/aar";
import { JET } from "../../src/game/jet";
import { fleet } from "../../src/fleet";
import { VESSELS } from "../../src/vessels";
import { cruise } from "../helpers/envelope";
import { resetFlights } from "../helpers/flight";
import { type Defect, judgeLaw } from "./aar-judge";

// The refuelling's law judged at each step (tests/verify/aar-judge.ts, AARL-5…15), on the real controller: the pilot's gestures at
// each phase — the stick hard over, the throttle, ⌫, let go —, what the hose does to him — a miss, a breakaway, the tanks brimmed —,
// what ends it. Then each invariant's witness: its defect injected behind the law, seen. (aar-law-explore.test.ts flies the grid.)

const DT = 1 / 30;
type Run = ReturnType<typeof start>;
type Phase = "join" | "astern" | "contact" | "depart";

/** A refuelling begun 1.5 km behind the tanker, its law judged. */
function start(mode: "auto" | "assisted" | "manual", o: { defect?: Defect; practice?: boolean; room?: number } = {}) {
  resetFlights();
  gcasForget();
  const { c, fly } = cruise(6000, 215, 0.7);
  c.jetToggle("ap");
  c.jetToggle("athr");
  c.s.f35AarMode = mode;
  c.s.f35InfiniteFuel = !!o.practice;
  fleet.fuel.f35 = VESSELS.f35.fuelKg! - (o.room ?? 300);
  const said: string[] = [];
  c.onRadio = (s) => said.push(s);
  c.onPilotMessage = (s) => said.push(s);
  const v: string[] = [];
  judgeLaw(c, said, (id, why) => void (v.length < 8 && v.push(`${id}: ${why} (${(c.aar?.t ?? 0).toFixed(1)} s)`)), o.defect);
  const hands = { pitch: 0, roll: 0, throttle: 0 };
  const pin = c.pilotInput.bind(c);
  c.pilotInput = (pad) => ({ ...pin(pad), ...hands });
  expect(c.tankerStart({ near: true })).toMatch(/TEXACO 11/);
  const phase = (): Phase | "over" =>
    !c.aar
      ? "over"
      : c.aar.stage === "join"
        ? "join"
        : c.aar.leftAt !== null
          ? "depart"
          : c.aar.s.phase === "contact"
            ? "contact"
            : "astern";
  /** flown until `f`, or a violation: the witnesses' end, a test's failure said at once */
  const until = (f: () => boolean, s = 200) => {
    let ok = false;
    fly(s, () => (ok = f()) || v.length > 0);
    if (!o.defect) expect(v).toEqual([]);
    return ok;
  };
  const reach = (p: Phase) => until(() => phase() === p && (p !== "astern" || c.aar!.t > 3));
  return { c, fly, said, v, hands, phase, until, reach };
}

/** The tanker moved for the one step that comes — the probe then `along` m behind the basket, `off` m beside it —, or banked [°]. */
function nudgeTanker(r: Run, to: { along?: number; off?: number; bank?: number }, steps = 1) {
  const { c } = r;
  const law = c.aarJet.bind(c);
  let n = 0;
  c.aarJet = (inp, f, dt) => {
    const A = c.aar;
    const q = c.combat?.world.targets.find((x) => x.id === A?.tanker);
    if (!A || !q || n++ >= steps) return law(inp, f, dt);
    const [p, up] = [q.p, q.up];
    const fw = q.fwd as number[];
    const right = [fw[1]! * up[2]! - fw[2]! * up[1]!, fw[2]! * up[0]! - fw[0]! * up[2]!, fw[0]! * up[1]! - fw[1]! * up[0]!];
    if (to.bank !== undefined) {
      const [cs, sn] = [Math.cos((to.bank * Math.PI) / 180), Math.sin((to.bank * Math.PI) / 180)];
      q.up = up.map((x, k) => x * cs + right[k]! * sn) as typeof q.up;
    } else {
      // (the rendezvous still flying, the hose's state has no tip yet: ours, from our place and axes)
      const P = c.combatPlayer()!;
      const [a, b] = [P.fwd, P.up] as number[][];
      const rt = [a![1]! * b![2]! - a![2]! * b![1]!, a![2]! * b![0]! - a![0]! * b![2]!, a![0]! * b![1]! - a![1]! * b![0]!];
      const pt = probeTipAt(A.probe);
      const w = P.p.map((x, k) => x - rt[k]! * pt[0]! + a![k]! * pt[2]! + b![k]! * pt[1]! - q.p[k]!);
      const on = (e: readonly number[]) => w[0]! * e[0]! + w[1]! * e[1]! + w[2]! * e[2]!;
      const join = A.stage === "join";
      const g = gapOf(join ? [on(right), on(fw), on(up)] : A.s.tip, join ? trailPoint(A.side) : A.s.basket);
      const ax = hoseDir().map((x) => -x);
      const move = to.along! - g.along;
      // (joined: what lies across the line taken away too)
      const lat = join ? gapOf([on(right), on(fw), on(up)], trailPoint(A.side)).v.map((x, k) => x - g.along * ax[k]!) : [0, 0, 0];
      q.p = p.map(
        (x, k) =>
          x + (ax[1]! * fw[k]! + ax[2]! * up[k]!) * move + right[k]! * ((to.off ?? 0) - lat[0]!) - fw[k]! * lat[1]! - up[k]! * lat[2]!,
      ) as typeof q.p;
    }
    const out = law(inp, f, dt);
    [q.p, q.up] = [p, up];
    return out;
  };
  r.fly(DT * steps);
  c.aarJet = law;
}

type Out = NonNullable<ReturnType<CameraController["aarJet"]>>;
interface Reading {
  /** the tanker moved: to its right, up, ahead [m]; climbing at [m/s] */
  right?: number;
  up?: number;
  ahead?: number;
  climb?: number;
  /** …rolled [°]: its pod, 11 m out, rises or sinks */
  bank?: number;
  /** our airspeed read [m/s]; the step [s] */
  V?: number;
  dt?: number;
  /** the pod's rate already read, the basket's [m/s] */
  pod?: [number, number];
  basket?: number;
}

/** One step of the law asked from this very state, the readings changed, all put back after: what it asks of the jet for each. */
function asker(r: Run) {
  const { c } = r;
  const q = c.combat!.world.targets.find((x) => x.id === c.aar!.tanker)!;
  const held = { aar: structuredClone(c.aar!), p: q.p, v: q.v, up: q.up, airBrake: c.airBrake, fuel: fleet.fuel.f35 };
  const fw = q.fwd as number[];
  const n = Math.hypot(fw[0]!, fw[1]!);
  const [rx, ry] = [fw[1]! / n, -fw[0]! / n];
  return (o: Reading = {}, steps = 1) => {
    c.aar = structuredClone(held.aar);
    const A = c.aar!;
    // (the pod's place forgotten: the rate given stands, not one read from our own move of the tanker)
    A.lastSlot = undefined;
    A.slotRate = o.pod ?? [0, 0];
    A.basketRate = [0, 0, o.basket ?? 0];
    // (the basket's place forgotten too, for the same reason; our speed as read before)
    A.lastBasket = undefined;
    A.lastP = undefined;
    // (the throttle's integral at its middle: near its least, 0.05, a bound lost would not show)
    A.thrI = 0.5;
    let out: Out | null = null;
    const pods: number[][] = [];
    const dt = o.dt ?? DT;
    for (let k = 1; k <= steps; k++) {
      // (several steps: the move is reached at the last, a rate the law reads by itself)
      const s = steps === 1 ? 1 : (k - 1) / (steps - 1);
      const [a, b, h] = [(o.right ?? 0) * s, (o.ahead ?? 0) * s, (o.up ?? 0) * s];
      q.p = [held.p[0]! + rx * a + (fw[0]! / n) * b, held.p[1]! + ry * a + (fw[1]! / n) * b, held.p[2]! + h] as typeof q.p;
      q.v = [held.v[0]!, held.v[1]!, held.v[2]! + (o.climb ?? 0)] as typeof q.v;
      const roll = ((o.bank ?? 0) * s * Math.PI) / 180;
      q.up = [rx * Math.sin(roll), ry * Math.sin(roll), 0].map((x, k) => x + held.up[k]! * Math.cos(roll)) as typeof q.up;
      const f = { ...c.jetFigures()! };
      if (o.V !== undefined) f.V = o.V;
      out = CameraController.prototype.aarJet.call(c, { pitch: 0, roll: 0, yaw: 0, throttle: 0 } as never, f, dt) as Out | null;
      const at = c.aar!.lastSlot;
      pods.push(at ? [at.right, at.up] : []);
    }
    const got = { ...out!, thrI: c.aar!.thrI!, podRate: [...c.aar!.slotRate!], pods };
    [q.p, q.v, q.up, c.airBrake, fleet.fuel.f35] = [held.p, held.v, held.up, held.airBrake, held.fuel];
    c.aar = structuredClone(held.aar);
    return got;
  };
}

/** AARL-15 COMMAND: what the last metres' law may ask, whatever it reads. Past its bound, a reading twice as far asks no more; within
 *  it, it pulls the right way; slow, or the tanker climbing hard, the climb asked stays a number within the jet's. Told, not thrown. */
function commandFaults(ask: ReturnType<typeof asker>): string[] {
  const bad: string[] = [];
  const same = (what: string, a: number, b: number) => void (Math.abs(a - b) > 1e-6 && bad.push(`${what}: ${a} then ${b}`));
  const more = (what: string, a: number, b: number) => void (a - b > 1e-4 || bad.push(`${what}: ${a}, not over ${b}`));
  const still = ask();
  // up: its closing rate bounded, both ways
  for (const s of [1, -1]) same("10 then 20 m off in height, another climb", ask({ up: 10 * s }).gamma, ask({ up: 20 * s }).gamma);
  more("the tanker 2 m up, no more climb", ask({ up: 2 }).gamma, still.gamma);
  // along: on the throttle, its closing rate bounded (the probe past its aim, the phase still free)
  const [far, farther] = [ask({ ahead: -20 }), ask({ ahead: -40 })];
  same("20 then 40 m past, another throttle", far.thr!, farther.thr!);
  same("20 then 40 m past, another integral", far.thrI, farther.thrI);
  more("past its aim, the throttle not eased", still.thr!, far.thr!);
  more("past its aim, the integral not eased", still.thrI, far.thrI);
  // what it is led by: a wild rate no more than 2 m/s (the pod), 0.8 m/s (the basket) — read off the line, where nothing else bounds it
  for (const s of [1, -1]) {
    same("the pod at 2 then 8 m/s across", ask({ pod: [2 * s, 0], right: -5 * s }).bank, ask({ pod: [8 * s, 0], right: -5 * s }).bank);
    same("the pod at 2 then 8 m/s up", ask({ pod: [0, 2 * s], up: -5 * s }).gamma, ask({ pod: [0, 8 * s], up: -5 * s }).gamma);
    same("the basket at 0.8 then 5 m/s up", ask({ basket: 0.8 * s, up: -2 * s }).gamma, ask({ basket: 5 * s, up: -2 * s }).gamma);
  }
  // …and its way: the pod going right banks as a pod already at the right does; rising, climbs
  const right = Math.sign(ask({ right: 1 }).bank - still.bank);
  more("the pod going right, not followed", ask({ pod: [1, 0] }).bank * right, still.bank * right);
  more("the pod rising, not followed", ask({ pod: [0, 0.5] }).gamma, still.gamma);
  more("the basket rising, not followed", ask({ basket: 0.5 }).gamma, still.gamma);
  // the rate it reads by itself as the tanker rolls: the pod's own, eased over half a second, never past it — a long step neither
  for (const [dt, bank] of [
    [DT, 0.2],
    [1, 1.5],
    [1, -1.5],
  ] as const) {
    const { pods, podRate } = ask({ bank, dt }, 2);
    const raw = (pods[1]![1]! - pods[0]![1]!) / dt;
    const share = podRate[1]! / raw / Math.min(1, dt / 0.5);
    if (!(Math.abs(raw) > 0.1)) bad.push(`the tanker rolled ${bank}°, its pod still: ${raw}`);
    else if (!(share > 0.5 && share <= 1 + 1e-9)) bad.push(`the pod at ${raw} m/s, read at ${podRate[1]}`);
  }
  // the climb asked: a number, the jet's own at most, the same at 5 m/s as at 30
  same("at 5 then 30 m/s, another climb", ask({ V: 5, up: 5 }).gamma, ask({ V: 30, up: 5 }).gamma);
  for (const climb of [20, 45, -45]) {
    const g = ask({ climb, V: 30 }).gamma;
    if (!Number.isFinite(g) || Math.abs(g) > JET.gammaMax + 1e-9) bad.push(`the tanker at ${climb} m/s up: gamma ${g}`);
  }
  return bad;
}

afterEach(() => {
  resetFlights();
  gcasForget();
});

const PHASES: Phase[] = ["join", "astern", "contact", "depart"];

describe("the refuelling's law, each step judged (AARL-5…15)", () => {
  test("a whole refuelling, a practice's, the tanks brimmed: every step as it must be, to its end", () => {
    for (const o of [{}, { practice: true }, { room: 260 }]) {
      const r = start("auto", o);
      expect(r.reach("contact")).toBe(true);
      // (burnt less than given: the last case fills them to the brim)
      if (o.room) r.until(() => !!r.c.aar?.s.flowing) && (fleet.fuel.f35 = VESSELS.f35.fuelKg! - 5);
      if (o.practice) r.c.aar!.s.want = 300;
      expect(r.until(() => r.phase() === "over", 300)).toBe(true);
      expect(r.said.some((s) => /Refuelling done/.test(s))).toBe(true);
      expect(r.v).toEqual([]);
    }
  }, 300_000);

  test("the pilot's hands at each phase: hard over, manual; the throttle, assisted; a light touch, nothing", () => {
    for (const p of ["astern", "contact"] as const)
      for (const [hand, mode] of [
        [{ pitch: 0.8 }, "manual"],
        [{ pitch: -0.8 }, "manual"],
        [{ roll: 0.8 }, "manual"],
        [{ roll: -0.8 }, "manual"],
        [{ throttle: 0.3 }, "assisted"],
        [{ throttle: -0.3 }, "assisted"],
        [{ roll: 0.4, pitch: -0.4 }, "auto"],
      ] as const) {
        const r = start("auto");
        expect(r.reach(p)).toBe(true);
        Object.assign(r.hands, hand);
        r.fly(DT);
        expect([p, JSON.stringify(hand), r.c.aar?.mode]).toEqual([p, JSON.stringify(hand), mode]);
        // (let go: it stays as he left it — the law never takes the stick back by itself)
        Object.assign(r.hands, { pitch: 0, roll: 0, throttle: 0 });
        r.fly(1);
        if (r.c.aar) expect(r.c.aar.mode).toBe(mode);
        expect(r.v).toEqual([]);
      }
  }, 300_000);

  test("⌫ at each phase: nothing of the refuelling left, the stick the pilot's, the tanker free", () => {
    for (const mode of ["auto", "assisted", "manual"] as const)
      for (const p of mode === "auto" ? PHASES : (["join", "astern"] as const)) {
        const r = start(mode);
        expect(r.reach(p)).toBe(true);
        const { c } = r;
        const q = c.combat!.world.targets.find((x) => x.id === c.aar!.tanker)!;
        expect(c.releaseFlight()).toContain("refuelling");
        let asked = 0;
        const law = c.aarJet.bind(c);
        c.aarJet = (i, f, dt) => {
          const o = law(i, f, dt);
          if (o) asked++;
          return o;
        };
        r.fly(3);
        const left = {
          aar: !!c.aar,
          pending: c.tankerPending ?? null,
          icpt: !!c.icpt,
          straight: !!q.ai?.straight,
          shown: c.jetModes.icpt,
          asked,
        };
        expect({ mode, p, ...left }).toEqual({
          mode,
          p,
          aar: false,
          pending: null,
          icpt: false,
          straight: false,
          shown: undefined,
          asked: 0,
        });
        expect(r.v).toEqual([]);
      }
  }, 300_000);

  test("assisted, the hands off: brought to pre-contact and held there; the stick nudges the line, let go it comes back", () => {
    const r = start("assisted");
    expect(r.reach("astern")).toBe(true);
    expect(r.until(() => Math.abs(r.c.aar!.along - AAR.astern) < 1, 60)).toBe(true);
    Object.assign(r.hands, { roll: 0.6, pitch: 0.6 });
    r.fly(6);
    expect(r.c.aar!.nudge).toEqual([2, 2]);
    Object.assign(r.hands, { roll: -0.6, pitch: -0.6 });
    r.fly(3);
    Object.assign(r.hands, { roll: 0, pitch: 0 });
    r.fly(12);
    expect(Math.hypot(...r.c.aar!.nudge)).toBeLessThan(0.05);
    expect(r.v).toEqual([]);
  }, 300_000);

  test("a miss, a rim, too fast, a breakaway: backed out, the wait kept before another try; the refuelling still done", () => {
    for (const [off, word] of [
      [2, /missed — back/],
      [0.65, /missed the basket/],
      [0, /too fast/],
    ] as const) {
      const r = start("auto");
      expect(r.until(() => !!r.c.aar?.going && r.c.aar.along < 4)).toBe(true);
      nudgeTanker(r, { along: -0.2, off });
      expect(r.said.some((s) => word.test(s))).toBe(true);
      const t = r.c.aar!.t;
      expect(r.until(() => !!r.c.aar?.going, 60)).toBe(true);
      expect(r.c.aar!.t - t).toBeGreaterThan(3.9);
      expect(r.v).toEqual([]);
    }
    for (const mode of ["auto", "assisted"] as const) {
      const r = start(mode);
      if (mode === "assisted") {
        expect(r.until(() => !!r.c.aar?.s.cleared)).toBe(true);
        r.hands.throttle = 1;
      }
      expect(r.reach("contact")).toBe(true);
      r.hands.throttle = 0;
      nudgeTanker(r, { along: -(AAR.whip + 1) });
      expect(r.said.some((s) => /breakaway, /.test(s))).toBe(true);
      expect(r.until(() => (r.c.aar?.along ?? 0) > AAR.backOff, 60)).toBe(true);
      r.fly(4);
      expect(r.v).toEqual([]);
    }
  }, 300_000);

  test("manual: the tanker's turn told once each way, its end too, no air brake of the law's left; joined close, as from afar", () => {
    const r = start("manual");
    expect(r.reach("astern")).toBe(true);
    for (const bank of [10, -10]) {
      nudgeTanker(r, { bank }, 5);
      nudgeTanker(r, { bank: 0 }, 5);
    }
    const turns = r.said.filter((s) => /turning|rolling out/.test(s)).map((s) => s.replace(/.*: /, ""));
    expect(turns).toEqual(["turning right", "rolling out", "turning left", "rolling out"]);
    r.c.airBrake = 1;
    r.fly(DT);
    expect(r.c.airBrake).toBe(0);
    expect(r.v).toEqual([]);
    // (joined with the probe 2 m behind the basket: the aim at pre-contact, not there; the rendezvous' integrals not carried in)
    const n = start("auto");
    expect(n.until(() => !!n.c.aar && n.c.aar.t > 1)).toBe(true);
    n.c.aar!.mem = { iA: 9, iU: 9 };
    nudgeTanker(n, { along: 2 });
    expect([n.c.aar!.stage, n.c.aar!.d]).toEqual(["hose", AAR.astern]);
    expect(n.v).toEqual([]);
  }, 300_000);

  // Each invariant's positive witness: its defect put in behind the real law, seen by its own invariant.
  const pilot = { roll: 0.8 };
  const WITNESSES: {
    id: string;
    what: string;
    mode: "auto" | "assisted" | "manual";
    to: Phase;
    then?: (r: Run) => void;
    defect: Defect;
  }[] = [
    {
      id: "AARL-5",
      what: "the stick hard over, ignored",
      mode: "auto",
      to: "astern",
      then: (r) => (Object.assign(r.hands, pilot), r.fly(DT)),
      defect: ({ A, was, out }) => {
        if (A?.mode === "manual" && was.mode === "auto") {
          A.mode = "auto";
          return out;
        }
        return undefined;
      },
    },
    {
      id: "AARL-5",
      what: "manual, the law still asking",
      mode: "manual",
      to: "astern",
      defect: ({ A }) => (A?.stage === "hose" ? { gamma: 0, bank: 0, spd: 200, acc: 0 } : undefined),
    },
    {
      id: "AARL-6",
      what: "a kilogram in ten lost on the way",
      mode: "auto",
      to: "depart",
      defect: ({ A, was }) => void (A && A.s.given > was.given && (fleet.fuel.f35! -= (A.s.given - was.given) / 10)),
    },
    { id: "AARL-7", what: "the probe never out", mode: "auto", to: "astern", defect: ({ A }) => void (A && (A.probe = 0)) },
    {
      id: "AARL-8",
      what: "a miss, no wait",
      mode: "auto",
      to: "astern",
      then: (r) => {
        r.until(() => !!r.c.aar?.going && r.c.aar.along < 4);
        nudgeTanker(r, { along: -0.2, off: 2 });
      },
      defect: ({ A, said }) => void (A && said.some((s) => /missed/.test(s)) && (A.retryAt = 0)),
    },
    {
      id: "AARL-8",
      what: "cleared to depart, never over",
      mode: "auto",
      to: "depart",
      defect: ({ A }) => void (A && A.leftAt !== null && (A.leftAt = A.t + 1)),
    },
    {
      id: "AARL-9",
      what: "the aim run in at 10 m/s",
      mode: "auto",
      to: "contact",
      defect: ({ A }) => void (A?.stage === "hose" && (A.d -= 10 * DT)),
    },
    {
      id: "AARL-10",
      what: "the nudge without its bound",
      mode: "assisted",
      to: "astern",
      then: (r) => (Object.assign(r.hands, { roll: 1 }), r.fly(5)),
      defect: ({ A, was }) => void (A && was.inp.roll && (A.nudge[0] = was.nudge[0]! + 0.8 * DT)),
    },
    {
      id: "AARL-11",
      what: "the annunciator left as it was",
      mode: "auto",
      to: "contact",
      defect: ({ c }) => void (c.jetModes.icpt = "AAR PRE-CONTACT"),
    },
    {
      id: "AARL-12",
      what: "its racetrack flown while we are on the hose",
      mode: "auto",
      to: "astern",
      defect: ({ c, was }) => {
        const q = c.combat!.world.targets.find((x) => x.id === was.tanker);
        if (q?.ai) q.ai.straight = false;
        return undefined;
      },
    },
    {
      id: "AARL-13",
      what: "joined, the clock of the rendezvous kept",
      mode: "auto",
      to: "astern",
      defect: ({ A, was }) => void (A?.stage === "hose" && was.stage === "join" && (A.t = was.t)),
    },
    {
      id: "AARL-14",
      what: "let go for no reason",
      mode: "auto",
      to: "contact",
      defect: ({ c, A }) => void (A && A.t > 5 && A.stage === "hose" && c.aarOff()),
    },
  ];
  test("positive witnesses: a defect of each kind put in behind the law is seen by its invariant", () => {
    for (const w of WITNESSES) {
      const r = start(w.mode, { defect: w.defect });
      r.reach(w.to);
      if (!r.v.length) w.then?.(r);
      if (!r.v.length) r.until(() => r.phase() === "over", 60);
      console.log(`  ${w.id} « ${w.what} »: ${r.v[0] ?? "NOT SEEN"}`);
      expect([w.what, r.v[0]?.split(":")[0]]).toEqual([w.what, w.id]);
    }
  }, 300_000);

  test("the last metres' command: bounded and the right way, whatever it reads (AARL-15)", () => {
    const r = start("auto");
    expect(r.reach("astern")).toBe(true);
    // (held steady at pre-contact: the throttle neither cut nor full, so that a bound lost shows)
    expect(r.until(() => Math.abs(r.c.aar!.d) < 8 && r.c.aar!.s.phase === "astern" && r.c.aar!.s.steady > 0.5)).toBe(true);
    const ask = asker(r);
    expect(commandFaults(ask)).toEqual([]);
    // (its witness: the climb asked a little more for each metre off, the bound lost — and a law that leads the wrong way)
    expect(commandFaults((o = {}, n) => ((g) => ({ ...g, gamma: g.gamma + 1e-4 * (o.up ?? 0) }))(ask(o, n))).join()).toMatch(
      /another climb/,
    );
    expect(commandFaults((o = {}, n) => ask(o.pod ? { ...o, pod: [-o.pod[0], o.pod[1]] } : o, n)).join()).toMatch(
      /going right, not followed/,
    );
  }, 120_000);

  test("the tanker lost, another craft taken: over at once", () => {
    for (const end of ["lost", "craft"] as const) {
      const r = start("auto");
      expect(r.reach("astern")).toBe(true);
      const { c } = r;
      const f = c.jetFigures()!;
      if (end === "lost") c.combat!.world.targets.find((x) => x.id === c.aar!.tanker)!.alive = false;
      else fleet.active = "ranger";
      expect(c.aarJet({ pitch: 0, roll: 0, yaw: 0, throttle: 0 } as never, f, DT)).toBeNull();
      expect(c.aar ?? null).toBeNull();
      expect(r.said.some((s) => /lost/.test(s))).toBe(end === "lost");
      expect(r.v).toEqual([]);
    }
  }, 300_000);
});

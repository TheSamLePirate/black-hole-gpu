import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { type GameHost, gameTools } from "../../src/ai/game-tools";
import { kindIndex, kindOf } from "../../src/controller/netcraft";
import { fleet } from "../../src/fleet";
import { ourGroundPose } from "../../src/game/place";
import { AFCS_MODES, type AfcsMode } from "../../src/heli/afcs";
import { type HeliApi, heliApi } from "../../src/heli/api";
import { SKIDS } from "../../src/heli/flight";
import { LIMITS } from "../../src/heli/h145";
import { t } from "../../src/i18n";
import { setGroundRelief } from "../../src/system/our-surface";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, exploreAsync } from "./explorer";

// The flown H145, explored on the REAL code (docs/PLAN-NAVETTE-HELICOPTERES.md H2): the game's controller flown by its frame
// (tests/helpers/flight.ts), an F-35 standing at Edwards on a flat ground (702 m over the ellipsoid) and the helicopter taken from its
// seat, in every order of the pilot's entries up to the depth: `__bh.heli` (its state, taken, its mode, its doors, its engines, set down
// again, put in the air), TARS's `helicopter` tool, the keys' actions (controller/heliflight.ts heliSystem), the sticks and the lever
// held by the keys, the craft's choice (the jet again), ⌫ (releaseFlight), its damage off. Each entry is followed by half a second of its
// flight (240 Hz, the blades' elements). Judged by:
//   HELI-1:BOUNDED — no NaN; its speeds, its rotor's, its engines' torque, its fuel, its doors within their bounds;
//   HELI-2:GROUND — never under its ground; lost, it stays where it struck, its engines off, said once; not lost while its damage is off;
//   HELI-3:BACKSPACE — ⌫ leaves nothing flying for the pilot: no speed, no place, no height held; it is said; the other modes kept;
//   HELI-4:ISOLATION — another craft flown: no state, no sound, no pose moving; every entry says « No helicopter flown » and changes nothing; it waits
//          on the ground where it was left; taken back near enough, there;
//   HELI-5:MODES — the mode is one of the four; the next one follows the list; a mode asked is the mode had;
//   HELI-6:ENGINES — one shut down gives no torque; both, the rotor only slows with the lever up;
//   HELI-7:SAID — the same action through the keys, __bh and TARS says the same words; the state is one, whoever reads it;
//   HELI-8:NET — flown, what the room is sent is its place, its kind read back as the helicopter.
setDefaultTimeout(300_000);
const DEPTH = Math.max(3, Number(process.env.HELI_DEPTH ?? 4));
const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND_M = 702;
afterAll(async () => {
  resetFlights();
  setGroundRelief("earth", null);
});

interface World {
  run: Run;
  api: HeliApi;
  tars(a: Record<string, unknown>): Promise<unknown>;
  /** what the last entry answered */
  said: unknown;
  /** how often it was said lost */
  lost: string[];
  /** where it was left [ECEF m] */
  left: number[] | null;
}
type Broken = (w: World) => void;
const noop = () => {};
function world(broken?: Broken): World {
  resetFlights();
  setGroundRelief("earth", () => GROUND_M);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = noop;
  const lost: string[] = [];
  run.c.onCraftLost = (why) => void lost.push(why);
  const api = heliApi(run.c);
  const tool = gameTools({ heli: api, log: () => [] } as unknown as GameHost).find((x) => x.name === "helicopter")!;
  const w: World = { run, api, tars: async (a) => tool.run(a, new AbortController().signal), said: null, lost, left: null };
  run.fly(0.1);
  broken?.(w);
  return w;
}
const F = (w: World) => w.run.c.flownHeli();
const hold = (w: World, ...codes: string[]) => {
  w.run.c.codes.clear();
  w.run.c.keys.clear();
  for (const k of codes) (k.startsWith("Arrow") ? w.run.c.keys : w.run.c.codes).add(k);
};
const A = (id: string, run: (w: World) => unknown): ExploreAction<World> => ({
  id,
  run: async (w) => {
    w.said = await run(w);
  },
});
const ACTIONS: ExploreAction<World>[] = [
  A("fly", (w) => w.api.fly()),
  A("jet", (w) => {
    const p = F(w)?.position();
    if (p) w.left = [...p];
    w.run.s.vessel = "f35";
    return null;
  }),
  A("lever-up", (w) => hold(w, "ArrowUp")),
  A("lever-down", (w) => hold(w, "ArrowDown")),
  A("ahead-right", (w) => hold(w, "KeyW", "KeyE")),
  A("let-go", (w) => hold(w)),
  A("key:mode", (w) => w.run.c.heliSystem("mode")),
  A("bh:gtc", (w) => w.api.mode("gtc")),
  A("tars:off", (w) => w.tars({ action: "mode", mode: "off" })),
  A("doors", (w) => w.api.doors()),
  A("engine1", (w) => w.tars({ action: "engine", engine: 1 })),
  A("engine2", (w) => w.run.c.heliSystem("engine2")),
  A("relaunch", (w) => w.api.relaunch()),
  A("air", (w) => w.api.air({ lat: EDWARDS.lat, lon: EDWARDS.lon, h: 1000, hdg: 90, speed: 45 })),
  A("drop", (w) => w.api.air({ lat: EDWARDS.lat, lon: EDWARDS.lon, h: 706, hdg: 0, speed: 0 })),
  A("release", (w) => w.run.c.releaseFlight()),
];

interface Before {
  flown: boolean;
  mode: AfcsMode | null;
  place: number[] | null;
  lost: boolean;
  parked: string | null;
}
/** the parked helicopter's whole state, to see it untouched */
const parkedState = (w: World) => {
  const R = w.run.c.heliRun;
  if (!R || F(w)) return null;
  const s = R.flight.state;
  return JSON.stringify([[...s.p], [...s.v], [...s.q], s.engines, s.fuel, R.flight.afcs.mode, R.asked, R.flight.lost]);
};
const before = (w: World): Before => ({
  flown: !!F(w),
  mode: F(w)?.afcs.mode ?? null,
  place: F(w) ? [...F(w)!.position()] : null,
  lost: !!F(w)?.lost,
  parked: parkedState(w),
});
const NOT_FLOWN = () => t("No helicopter flown");
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

function check(w: World, step: string, b0?: unknown): { id: string; why: string }[] {
  // (an action's own post-conditions right after it; the rest again once flown)
  const flownOn = step.endsWith(":settled");
  const action = flownOn ? "settled" : step;
  const b = flownOn ? undefined : (b0 as Before | undefined);
  const out: { id: string; why: string }[] = [];
  const bad = (id: string, why: string) => out.push({ id, why });
  const c = w.run.c;
  const f = F(w);
  const S = w.api.state();
  // ---- not flown
  if (!f) {
    if (S !== null) bad("HELI-4:ISOLATION", "a state, none flown");
    if (c.heliSound() !== null) bad("HELI-4:ISOLATION", "heard, none flown");
    if (b && !b.flown && !["fly", "jet", "lever-up", "lever-down", "ahead-right", "let-go", "release"].includes(action)) {
      const said = typeof w.said === "string" ? w.said : ((w.said as { error?: string } | null)?.error ?? "");
      if (said !== NOT_FLOWN()) bad("HELI-4:ISOLATION", `${action} answered « ${JSON.stringify(w.said)} »`);
      if (parkedState(w) !== b.parked) bad("HELI-4:ISOLATION", `${action} changed the helicopter left`);
    }
    const P = c.heliRun?.flight;
    if (P) {
      const over = (P.overGround() ?? 0) + SKIDS[0]![2];
      if (Math.abs(over) > 0.1 || Math.hypot(...P.state.v) > 1e-6)
        bad("HELI-4:ISOLATION", `left ${over.toFixed(2)} m over the ground, moving`);
      if (w.left && dist(P.position(), w.left) > 1500) bad("HELI-4:ISOLATION", "left elsewhere");
    }
    return out;
  }
  // ---- flown
  if (fleet.active !== "h145") bad("HELI-4:ISOLATION", `flown as ${fleet.active}`);
  if (!S) return [...out, { id: "HELI-7:SAID", why: "flown, no state" }];
  const s = f.state;
  const all = [...s.p, ...s.v, ...s.q, ...s.w, S.nr, ...S.torque, s.fuel, S.agl, S.pitch, S.bank, ...S.doors];
  if (!all.every(Number.isFinite)) bad("HELI-1:BOUNDED", "a figure that is not a number");
  if (Math.hypot(...s.v) > 110) bad("HELI-1:BOUNDED", `${Math.hypot(...s.v).toFixed(0)} m/s`);
  if (S.nr < 0 || S.nr > 1.35) bad("HELI-1:BOUNDED", `rotor ${S.nr}`);
  if (S.torque.some((x) => x < 0 || x > LIMITS.oei30s + 0.3)) bad("HELI-1:BOUNDED", `torque ${S.torque}`);
  if (s.fuel < 0 || s.fuel > 723) bad("HELI-1:BOUNDED", `fuel ${s.fuel}`);
  if (S.doors.some((x) => x < 0 || x > 1)) bad("HELI-1:BOUNDED", `doors ${S.doors}`);
  // ---- the ground
  if (!f.lost && S.agl < -0.45) bad("HELI-2:GROUND", `${S.agl.toFixed(2)} m under its ground`);
  if (f.lost && s.engines.some(Boolean)) bad("HELI-2:GROUND", "lost, an engine running");
  if (b?.lost && f.lost && b.place && b.flown && dist(f.position(), b.place) > 1e-6) bad("HELI-2:GROUND", "lost, it moves");
  // ---- ⌫
  if (action === "release" && b?.flown) {
    const H = S.holds;
    if (S.mode === "gtc" || H.place || H.height) bad("HELI-3:BACKSPACE", `⌫, still ${S.mode} holding ${JSON.stringify(H)}`);
    if (b.mode === "gtc" && !(w.said as string[]).includes(t("hands-on hover"))) bad("HELI-3:BACKSPACE", "not said");
    if (b.mode !== "gtc" && b.mode !== S.mode) bad("HELI-3:BACKSPACE", `${b.mode} made ${S.mode}`);
  }
  // ---- the modes
  if (!AFCS_MODES.includes(S.mode)) bad("HELI-5:MODES", `mode ${S.mode}`);
  if (b?.flown) {
    const n = AFCS_MODES.length;
    if (action === "key:mode" && AFCS_MODES.indexOf(S.mode) !== (AFCS_MODES.indexOf(b.mode!) + n - 1) % n)
      bad("HELI-5:MODES", `${b.mode} → ${S.mode}`);
    if (action === "bh:gtc" && S.mode !== "gtc") bad("HELI-5:MODES", `gtc asked, ${S.mode}`);
    if (action === "tars:off" && S.mode !== "off") bad("HELI-5:MODES", `off asked, ${S.mode}`);
    if (!["key:mode", "bh:gtc", "tars:off", "release"].includes(action) && b.mode !== S.mode)
      bad("HELI-5:MODES", `${action}: ${b.mode} made ${S.mode}`);
  }
  // ---- the engines
  s.engines.forEach((on, k) => {
    if (!on && S.engines[k]) bad("HELI-6:ENGINES", "said running, shut down");
  });
  if (action === "relaunch" && b?.flown) {
    if (f.lost || !s.engines.every(Boolean) || !f.onGround) bad("HELI-2:GROUND", "set down again, not whole on the ground");
    if (S.doors.some((x) => x > 0.35)) bad("HELI-1:BOUNDED", "set down again, its doors open");
  }
  if (action === "air" && b?.flown && w.said === null && (f.lost || S.agl < 100)) bad("HELI-2:GROUND", "put in the air, not there");
  // ---- the room
  const own = c.netOwnState();
  if (!own) bad("HELI-8:NET", "flown near the Earth, nothing sent");
  else {
    if (own.frame !== 0 || own.body !== 0) bad("HELI-8:NET", `sent in frame ${own.frame}`);
    // (the sample is the craft's origin: its belly, under its centre of gravity)
    if (dist(own.p, f.position()) > 1.2) bad("HELI-8:NET", `sent ${dist(own.p, f.position()).toFixed(1)} m off`);
    if (kindOf(kindIndex("h145")) !== "h145") bad("HELI-8:NET", "its kind read as another");
  }
  return out;
}
const key = (w: World) => {
  const f = F(w);
  if (!f) return `left:${!!w.run.c.heliRun}:${w.run.c.heliRun?.flight.afcs.mode ?? "-"}`;
  const S = w.api.state()!;
  const held = [...w.run.c.keys, ...w.run.c.codes].join("+");
  const bin = (x: number, d: number) => Math.round(x / d);
  return [S.mode, S.onGround, f.lost, s2(S.engines), bin(S.agl, 25), bin(Math.hypot(S.ahead, S.right), 15), S.doors[2]! > 0.5, held].join(
    "|",
  );
};
const s2 = (e: readonly boolean[]) => e.map(Number).join("");
const settle = (w: World) => void w.run.fly(0.5);
const spec = (depth: number, broken?: Broken, actions = ACTIONS) => ({
  ...{ setup: () => world(broken), actions, key, before, check, settle, depth },
});

/** a path played on one world, each step judged */
async function along(path: string[], broken?: Broken) {
  const w = world(broken);
  const by = new Map(ACTIONS.map((a) => [a.id, a]));
  const found: { invariant: string; why: string; path: string[] }[] = [];
  for (const [k, id] of path.entries()) {
    const [a, n] = id.split("*") as [string, string | undefined];
    const b = before(w);
    await by.get(a)!.run(w);
    const at = path.slice(0, k + 1);
    for (const v of check(w, a, b)) found.push({ invariant: v.id, why: v.why, path: at });
    for (let i = 0; i < Number(n ?? 1); i++) settle(w);
    for (const v of check(w, `${a}:settled`)) found.push({ invariant: v.id, why: v.why, path: at });
  }
  return { w, found };
}

describe("the flown helicopter explored", () => {
  test("HELI-1…8 over every order of its entries", async () => {
    const r = await exploreAsync(spec(DEPTH));
    console.log(`  heli: ${r.states} states, ${r.transitions} transitions, ${(r.ms / 1000).toFixed(1)} s`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect(r.states).toBeGreaterThan(DEPTH > 3 ? 90 : 40);
  });
  test("HELI-1…8 along deep paths: a whole flight, an engine lost, both, a crash, left in the air", async () => {
    const paths = [
      [
        "fly",
        "lever-up*8",
        "let-go*12",
        "ahead-right*16",
        "let-go*8",
        "doors",
        "release*2",
        "bh:gtc*8",
        "lever-down*60",
        "let-go*4",
        "jet",
        "fly*2",
      ],
      ["fly", "air*2", "engine1*8", "engine2*4", "key:mode*2", "relaunch*2", "lever-up*4", "let-go*4"],
      ["fly", "air", "tars:off*30", "relaunch", "lever-up*6", "jet*2", "engine1", "doors", "fly*4", "lever-up*4"],
      ["fly", "drop", "engine1", "engine2*10", "release", "relaunch*4", "lever-up*6", "let-go*6"],
    ];
    for (const p of paths) expect((await along(p)).found).toEqual([]);
  });
  test("HELI-6: shut down, an engine gives no torque; both, the rotor slows with the lever up", async () => {
    const one = await along(["fly", "air", "engine1*12"]);
    expect(one.w.api.state()!.torque[0]).toBeLessThan(1e-3);
    expect(one.w.api.state()!.torque[1]).toBeGreaterThan(0.2);
    const none = await along(["fly", "air", "engine1", "engine2*2", "release", "lever-up*3"]);
    expect(none.w.api.state()!.nr).toBeLessThan(0.9);
  });
  test("HELI-7: the keys, __bh and TARS say the same and do the same", async () => {
    const modes = new Set<string>();
    for (const f of [
      (w: World) => w.run.c.heliMode("att"),
      (w: World) => w.api.mode("att"),
      (w: World) => w.tars({ action: "mode", mode: "att" }),
    ]) {
      const { w } = await along(["fly"]);
      modes.add(`${await f(w)}·${w.api.state()!.mode}`);
    }
    expect(modes.size).toBe(1);
    const doors = new Set<string>();
    for (const f of [
      (w: World) => w.run.c.heliSystem("doors"),
      (w: World) => w.api.doors(true),
      (w: World) => w.tars({ action: "doors", on: true }),
    ]) {
      const { w } = await along(["fly"]);
      const said = await f(w);
      w.run.fly(2.5);
      doors.add(`${said}·${w.api.state()!.doors}`);
    }
    expect(doors.size).toBe(1);
    const { w } = await along(["fly"]);
    expect(await w.tars({ action: "state" })).toEqual(w.api.state());
    expect(w.api.doors(false)).toBe(t("Sliding doors closing"));
    expect(w.api.engine(3 as never)).toContain("3");
    expect(w.api.mode("nothing" as never)).toContain("nothing");
    expect(w.api.engine(1, true)).toContain("1");
    expect(w.api.state()!.engines).toEqual([true, true]);
    expect(w.api.modes().map((m) => m.id)).toEqual([...AFCS_MODES]);
    expect(await w.tars({ action: "air", lat: 1 })).toEqual({ error: "lat, lon, h needed" });
    expect(w.api.air({ lat: 34.9, lon: -117.8, h: 16_000 })).toBe(t("The helicopter cannot fly so: too high, or too fast"));
  });
  test("fast, its sliding doors stay shut; its damage off, a crash sets it upright, said, nothing lost", async () => {
    const { w } = await along(["fly", "air"]);
    expect(w.api.doors(true)).toBe(t("The sliding doors: under 110 km/h only"));
    expect(w.run.c.heliRun!.asked[2]).toBe(0);
    for (const damage of [true, false]) {
      const x = (await along(["fly", "drop"])).w;
      Object.defineProperty(x.run.c, "damageOn", { get: () => damage, configurable: true });
      x.run.c.heliRun!.flight.state.v[2] = -20;
      x.run.fly(3);
      expect(x.lost.length).toBe(damage ? 1 : 0);
      expect(x.run.c.heliRun!.flight.lost === null).toBe(!damage);
      if (!damage) expect(x.api.state()!.onGround).toBe(true);
    }
  });
});

test("a HOTAS: its stick banks it, its lever's middle holds the height, up it climbs; in the other ways the lever is the blades' pitch", async () => {
  const { w } = await along(["fly"]);
  const axes = { pitch: 0, roll: 0, yaw: 0, throttle: 0.5 };
  Object.defineProperty(w.run.c.padControls, "last", { get: () => ({ commands: { axes, held: new Set() } }), configurable: true });
  w.run.fly(2);
  expect(w.api.state()!.onGround).toBe(true);
  axes.throttle = 1;
  w.run.fly(4);
  axes.throttle = 0.55;
  w.run.fly(7);
  const h = w.api.state()!.agl;
  expect(h).toBeGreaterThan(10);
  expect(w.api.state()!.holds.height).toBe(true);
  axes.roll = 0.5;
  w.run.fly(3);
  expect(w.api.state()!.right).toBeGreaterThan(2);
  axes.roll = 0;
  axes.throttle = 0;
  w.run.fly(12);
  expect(w.api.state()!.agl).toBeLessThan(h / 2);
  // (« att »: the lever where the blades are, taken over as it passes there)
  await w.tars({ action: "air", lat: EDWARDS.lat, lon: EDWARDS.lon, h: 1000, speed: 40 });
  w.api.mode("att");
  const was = w.run.c.pilot.throttle;
  axes.throttle = was + 0.01;
  w.run.fly(0.1);
  axes.throttle = was + 0.2;
  w.run.fly(1);
  expect(w.api.state()!.blades.collective).toBeCloseTo(was + 0.2, 2);
});

describe("the explorer's witnesses (rule 3)", () => {
  const seen = async (path: string[], broken: Broken) => new Set((await along(path, broken)).found.map((x) => x.invariant));
  test("each defect injected is seen", async () => {
    // (⌫ that forgets the hover)
    expect(await seen(["fly", "release"], (w) => (w.run.c.releaseFlight = () => []))).toContain("HELI-3:BACKSPACE");
    // (left in the air as it was)
    expect(await seen(["fly", "air", "jet*2"], (w) => (w.run.c.heliLeave = noop))).toContain("HELI-4:ISOLATION");
    // (an answer to a craft not flown)
    expect(await seen(["fly", "jet", "doors"], (w) => (w.run.c.heliSystem = () => "done"))).toContain("HELI-4:ISOLATION");
    // (a mode that jumps two)
    const twice: Broken = (w) => {
      const real = w.run.c.heliSystem.bind(w.run.c);
      w.run.c.heliSystem = (x) => (real(x), real(x));
    };
    expect(await seen(["fly", "key:mode"], twice)).toContain("HELI-5:MODES");
    // (sent from elsewhere)
    const off: Broken = (w) => {
      const real = w.run.c.netOwnState.bind(w.run.c);
      w.run.c.netOwnState = () => {
        const o = real();
        return o && { ...o, p: [o.p[0] + 5, o.p[1], o.p[2]] as never };
      };
    };
    expect(await seen(["fly"], off)).toContain("HELI-8:NET");
    // (set down again without its engines)
    const dead: Broken = (w) => {
      const real = w.run.c.heliSet.bind(w.run.c);
      w.run.c.heliSet = (p) => {
        real(p);
        w.run.c.heliRun!.flight.state.engines = [false, true];
      };
    };
    expect(await seen(["fly", "relaunch"], dead)).toContain("HELI-2:GROUND");
  });
  test("a quiet flight breaks nothing", async () => {
    expect((await along(["fly*20"])).found).toEqual([]);
  });
});

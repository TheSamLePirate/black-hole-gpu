import { afterEach, describe, expect, test } from "bun:test";
import { CameraController } from "../src/controls";
import { type AutoPlan, autoPlans, stageOf } from "../src/controller/shuttleauto";
import { fleet, fleetStart } from "../src/fleet";
import { newArm } from "../src/shuttle/armdrive";
import { ALOFT } from "../src/shuttle/payload";

// The Shuttle by itself, its stages alone (docs/PLAN-NAVETTE-HELICOPTERES.md N35, controller/shuttleauto.ts stageOf): what comes next told by where
// the flight stands, whatever flew it there — each stand laid by hand, no flight. The flights themselves: tests/shuttle-auto.test.ts.
afterEach(() => fleetStart(0, "ranger"));

type C = CameraController;
/** a controller that stands where `o` puts it: in orbit, nothing under way, its arm in its cradles, Hubble nowhere */
function stands(o: Record<string, unknown> = {}, arm: Record<string, unknown> = {}, state: Record<string, unknown> = {}) {
  fleet.active = "shuttle";
  const orders: string[] = [];
  const told: string[] = [];
  const c = Object.create(CameraController.prototype) as C;
  const cradled = newArm();
  Object.assign(c, {
    ...{ ascent: null, toStation: false, ejection: null, rolling: false, shuttleAuto: null, keepAway: 0 },
    pads: { on: null, count: null },
    airFlight: { failure: null, last: null },
    arm: { hands: false, approach: false, kept: false, leaving: false, seen: null, state: { ...cradled, ...state }, ...arm },
    s: { target: "earth" },
    pilot: {
      auto: "none",
      setAuto(this: { auto: string }, a: string) {
        orders.push(`auto:${a}`);
        this.auto = this.auto === a ? "none" : a;
      },
    },
    onPilotMessage: (m: string) => void told.push(m),
  });
  const own = {
    padDo: (w: string, x?: { pad?: string; from?: number }) => (orders.push(`pad:${w}:${x?.pad ?? x?.from}`), w),
    armOrder: (w: string) => (orders.push(`arm:${w}`), w),
    pilotAutoCmd: (a: string) => (orders.push(`cmd:${a}`), { said: a }),
    keepKey: () => (orders.push("undock"), "undock"),
    dockGeometry: () => null,
    docked: false,
    ourLanded: null,
    landed: null,
    ...o,
  };
  for (const [k, value] of Object.entries(own)) Object.defineProperty(c, k, { value, writable: true, configurable: true });
  return { c, orders, told };
}
const at = (plan: AutoPlan, ...a: Parameters<typeof stands>) => {
  const { c, orders } = stands(...a);
  const S = stageOf(c, plan);
  S.go?.();
  return S.no ? `no ${S.no}` : S.done ? "done" : S.busy ? `${S.id}…` : `${S.id} → ${orders.join()}`;
};
const OUT = { out: 1, cradle: 1, snare: 1, snareWant: 1 };
const over = (y: number) => ({ at: [ALOFT.at[0], ALOFT.at[1] + y, ALOFT.at[2]], axes: ALOFT.axes, v: [0, 0, 0] });
const climb = (auto: string, more = {}) => ({ ascent: { cut: null, abort: null, ...more }, pilot: { auto } });
const air = { airFlight: { failure: null, last: { out: { q: 900 } } } };

describe("what comes next", () => {
  test("up: the pad, the count — the station's on its window —, the climb, the orbit round", () => {
    const pad = { on: "lc39a", count: null };
    expect(at("orbit", { ourLanded: {} })).toBe("pad → pad:place:lc39a");
    expect(at("iss", { rolling: true })).toBe("pad → pad:place:lc39a");
    expect(at("orbit", { pads: pad })).toBe("count → pad:start:155");
    expect(at("iss", { pads: pad })).toBe("count → pad:station:155");
    expect(at("orbit", { pads: { ...pad, count: { running: true } } })).toBe("count…");
    expect(at("iss", { pads: { ...pad, count: { running: false, held: "window" } } })).toBe("count…");
    expect(at("iss", { pads: { ...pad, count: { running: false, held: "crew" } } })).toBe("count → pad:station:155");
    expect(at("orbit", climb("takeoff"))).toBe("climb…");
    expect(at("orbit", climb("none"))).toBe("no the climb is in your hands");
    // (its engines out, coasting: no guidance needed)
    expect(at("orbit", climb("none", { cut: 510 }))).toBe("climb…");
    expect(at("iss", climb("takeoff", { abort: { mode: "tal" } }))).toMatch(/^no the climb is cut short/);
    expect(at("orbit", air)).toMatch(/^no it glides/);
    expect(at("orbit", { pilot: { auto: "circularize" } })).toBe("round…");
    expect(at("orbit")).toBe("done");
  });
  test("to the station: from orbit too, the arm in first; docked, done", () => {
    expect(at("iss")).toBe("meet → cmd:dock");
    expect(at("iss", { pilot: { auto: "node" } })).toBe("meet…");
    expect(at("iss", { toStation: true })).toBe("round…");
    expect(at("iss", { docked: true })).toBe("done");
    expect(at("iss", {}, {}, OUT)).toBe("stow → arm:stow");
    const { c } = stands();
    stageOf(c, "iss").go!();
    expect(c.s.target).toBe("iss");
  });
  test("Hubble taken: the arm out, under it, its pin, its berth; not without it, nor on the ground, nor in the air", () => {
    const free = { load: "free" };
    expect(at("hubble")).toMatch(/^no Hubble is not here/);
    expect(at("hubble", { ourLanded: {} }, {}, free)).toBe("no in orbit only");
    expect(at("hubble", air, {}, free)).toBe("no in orbit only");
    expect(at("letgo", climb("takeoff"), {}, free)).toBe("no in orbit only");
    expect(at("hubble", {}, {}, free)).toBe("deploy → arm:deploy");
    expect(at("hubble", {}, {}, { ...free, out: 1 })).toBe("deploy → arm:deploy");
    expect(at("hubble", {}, {}, { ...free, ...OUT })).toBe("approach → arm:approach");
    expect(at("hubble", {}, { approach: true }, { ...free, ...OUT })).toBe("approach…");
    expect(at("hubble", {}, { approach: true, kept: true }, { ...free, ...OUT })).toBe("grapple → arm:grapple");
    expect(at("hubble", {}, { kept: true }, { ...free, ...OUT, task: { id: "grapple" } })).toBe("grapple…");
    expect(at("hubble", {}, { hands: true }, { ...free, ...OUT })).toBe("no the arm is in your hands");
    expect(at("hubble", {}, {}, { load: "arm", latch: 0, ...OUT })).toBe("berth → arm:berth");
    expect(at("hubble", {}, {}, { load: "arm", latch: 1, ...OUT, task: { id: "berth" } })).toBe("berth…");
    expect(at("hubble", {}, {}, { load: "arm", latch: 1, ...OUT })).toBe("done");
    expect(at("hubble", {}, {}, { load: "berth", latch: 1 })).toBe("done");
    // (its snare opened by hand: waited for)
    expect(at("hubble", {}, {}, { load: "arm", latch: 0, ...OUT, snareWant: 0 })).toBe("open…");
    expect(at("letgo", {}, {}, { load: "arm", latch: 0, ...OUT, snareWant: 0 })).toBe("open…");
  });
  test("Hubble let go: the arm to it, up, released, left behind, the arm in; then nothing more", () => {
    expect(at("letgo")).toMatch(/^no Hubble is not here/);
    expect(at("letgo", {}, {}, { load: "berth", latch: 1 })).toBe("deploy → arm:deploy");
    expect(at("letgo", {}, {}, { load: "berth", latch: 1, ...OUT })).toBe("grapple → arm:grapple");
    expect(at("letgo", {}, {}, { load: "arm", latch: 1, ...OUT })).toBe("raise → arm:raise");
    expect(at("letgo", {}, {}, { load: "arm", latch: 0, ...OUT, task: { id: "raise" } })).toBe("raise…");
    expect(at("letgo", {}, { seen: over(0) }, { load: "free", ...OUT, task: { id: "release" } })).toBe("release…");
    expect(at("letgo", {}, { seen: over(2) }, { load: "free", ...OUT })).toBe("leave → arm:leave");
    expect(at("letgo", {}, { seen: over(20), leaving: true }, { load: "free", ...OUT })).toBe("leave…");
    expect(at("letgo", {}, { seen: over(36), leaving: true }, { load: "free", ...OUT })).toBe("stow → arm:stow");
    expect(at("letgo", {}, { seen: over(36) }, { load: "free" })).toBe("done");
  });
  test("said as it is done: the arm raising, or letting go", () => {
    const say = (id: string) => stageOf(stands({}, {}, { load: "arm", latch: 0, ...OUT, task: { id } }).c, "letgo").say;
    expect([say("raise"), say("release")]).toEqual(["Hubble up out of the bay", "Hubble let go"]);
  });
  test("home: Hubble and the arm first, undocked, clear of the station, the entry; its wheels stopped, done", () => {
    const run = (stage: string, tries: number, n = 1) => ({ shuttleAuto: { plan: "home", stage, say: "", n, idle: 0, tries } });
    expect(at("home")).toBe("entry → cmd:entry");
    expect(at("home", { pilot: { auto: "entry" } })).toBe("entry…");
    expect(at("home", {}, {}, { load: "berth", latch: 1 })).toBe("deploy → arm:deploy");
    expect(at("home", {}, {}, OUT)).toBe("stow → arm:stow");
    // (cut away: nothing to stow)
    expect(at("home", {}, {}, { ...OUT, gone: true })).toBe("entry → cmd:entry");
    expect(at("home", { docked: true })).toBe("undock → undock");
    const keep = (range: number) => ({ pilot: { auto: "keep" }, dockGeometry: () => ({ range }) });
    expect(at("home", keep(12))).toBe("undock…");
    expect(at("home", keep(30))).toBe("entry → cmd:entry");
    expect(at("home", { ...keep(12), pilot: { auto: "none" } })).toBe("entry → cmd:entry");
    // (the view about it eased back behind it, once, from where it was; another view: left alone)
    const view = (v: string, tries: number) => {
      const pose = { eye: [0, -90, 0], aim: [0, 0, 0] };
      let reset = 0;
      const { c } = stands({ ...run("entry", tries), mountAnim: null, outsideView: () => v, lastPose: pose, viewReset: () => reset++ });
      stageOf(c, "home").go!();
      return [reset, c.mountAnim && (c.mountAnim.from as unknown) === pose && c.mountAnim.t === 0];
    };
    expect([view("around", 1), view("around", 2), view("free", 1)]).toEqual([
      [1, true],
      [0, null],
      [0, null],
    ]);
    // (gliding: straight to its guidance, the arm no longer looked at; taken back by hand there: the pilot's)
    expect(at("home", air)).toBe("entry → cmd:entry");
    expect(at("home", { ...air, ...run("entry", 1) })).toBe("no it is in your hands");
    // (only if it lasts: a bounce on the runway is no hand)
    const b = stands({ ...air, ...run("entry", 1) });
    b.c.shuttleAutoStep(2.9);
    expect(b.c.shuttleAuto).not.toBeNull();
    b.c.shuttleAutoStep(0.2);
    expect([b.c.shuttleAuto, b.told.at(-1)]).toEqual([null, "By itself: stopped — it is in your hands"]);
    expect(at("home", run("entry", 1))).toBe("entry → cmd:entry");
    expect(at("home", { ourLanded: {}, ...run("", 0, 0) })).toBe("no it is on the ground already");
    expect(at("home", { rolling: true, ...run("entry", 1, 3) })).toBe("entry…");
    expect(at("home", { ourLanded: {}, ...run("entry", 1, 3) })).toBe("done");
    expect(at("home", { pads: { on: "lc39a", count: null } })).toBe("no it has not left its pad");
    expect(at("home", climb("takeoff"))).toBe("no in orbit only");
    expect(at("home", { airFlight: { failure: "broken", last: null } })).toBe("no the Shuttle is lost");
    expect(at("home", { ejection: {} })).toBe("no the Shuttle is lost");
  });
  test("what the wheel offers: what can be done from there", () => {
    const of = (...a: Parameters<typeof stands>) => autoPlans(stands(...a).c).join();
    expect(of({ ourLanded: {} })).toBe("orbit,iss");
    expect(of(climb("takeoff"))).toBe("orbit,iss");
    expect(of(climb("takeoff", { abort: {} }))).toBe("");
    expect(of(air)).toBe("home");
    expect(of()).toBe("iss,home");
    expect(of({ docked: true })).toBe("home");
    expect(of({}, {}, { load: "free" })).toBe("iss,hubble,home");
    expect(of({}, {}, { load: "arm", latch: 0 })).toBe("iss,hubble,letgo,home");
    expect(of({}, {}, { load: "arm", latch: 1 })).toBe("iss,letgo,home");
    expect(of({}, {}, { load: "berth" })).toBe("iss,letgo,home");
  });
});

describe("its orders, given and let go", () => {
  test("begun, asked again, refused, another craft; what flew the ship let go before its first order", () => {
    const { c, orders, told } = stands();
    expect(c.shuttleAutoSet(null)).toBe("By itself: nothing under way");
    expect(c.shuttleAutoSet("nowhere" as never)).toBe("No such plan: nowhere");
    expect(c.shuttleAutoSet("orbit")).toBe("Up to its orbit: it is done already");
    expect(c.shuttleAutoSet("hubble")).toMatch(/^Hubble into the bay: Hubble is not here/);
    expect([c.shuttleAuto, c.shuttleAutoNow(), orders.length]).toEqual([null, null, 0]);
    expect(c.shuttleAutoSet("home")).toBe("By itself: Home, on a runway");
    expect(orders).toEqual(["cmd:entry"]);
    expect(told).toEqual(["entry"]);
    expect(c.shuttleAutoNow()).toEqual({
      plan: "home",
      name: "Home, on a runway",
      stage: "entry",
      say: "The entry, then the runway",
      n: 1,
    });
    expect(c.shuttleAutoSet("home")).toBe("By itself: let go — Home, on a runway");
    expect(c.shuttleAuto).toBeNull();
    // (begun while another autopilot flies: that one let go first — the entry's own kept)
    const d = stands();
    d.c.pilot.auto = "circularize";
    d.c.shuttleAutoSet("home");
    expect(d.orders).toEqual(["auto:circularize", "cmd:entry"]);
    const e = stands();
    e.c.pilot.auto = "entry";
    e.c.shuttleAutoSet("home");
    expect(e.orders).toEqual([]);
    expect(e.c.shuttleAutoSet(null)).toBe("By itself: let go — Home, on a runway; what flies it now goes on, ⌫ stops it");
    e.c.shuttleAutoSet("home");
    fleet.active = "ranger";
    expect(e.c.shuttleAutoSet("home")).toBe("By itself: the Space Shuttle's");
    expect(e.c.shuttleAutoNow()).toBeNull();
    e.c.shuttleAutoStep(0.1);
    expect(e.c.shuttleAuto).toBeNull();
  });
  test("an order that nothing follows: given again every eight seconds, three times, then said and let go; under way, never again", () => {
    const { c, orders, told } = stands();
    c.shuttleAutoSet("home");
    c.shuttleAutoStep(7.9);
    expect(orders.length).toBe(1);
    c.shuttleAutoStep(0.2);
    expect(orders.length).toBe(2);
    // (its eight seconds from its order; flown a moment, then not: eight seconds again)
    c.shuttleAutoStep(5);
    expect([orders.length, c.shuttleAuto!.idle]).toEqual([2, 5]);
    c.pilot.auto = "entry";
    c.shuttleAutoStep(100);
    expect(c.shuttleAuto!.idle).toBe(0);
    c.pilot.auto = "none";
    c.shuttleAutoStep(8.1);
    expect(orders.length).toBe(3);
    c.shuttleAutoStep(8.1);
    expect([orders.length, c.shuttleAuto]).toEqual([3, null]);
    expect(told.at(-1)).toBe("By itself: stopped — « The entry, then the runway » does not go on");
  });
  test("found under way: its guidance let go in the air is a hand, not an order to give", () => {
    const { c, orders, told } = stands(air);
    c.pilot.auto = "entry";
    c.shuttleAutoSet("home");
    expect([c.shuttleAuto!.stage, c.shuttleAuto!.tries]).toEqual(["entry", 1]);
    c.pilot.auto = "none";
    c.shuttleAutoStep(4);
    expect([c.shuttleAuto, orders.length, told.at(-1)]).toEqual([null, 0, "By itself: stopped — it is in your hands"]);
  });
  test("from one stage to the next at once, its tries anew; done, said", () => {
    const { c, orders, told } = stands({}, {}, OUT);
    c.shuttleAutoSet("home");
    expect([c.shuttleAuto!.stage, c.shuttleAuto!.n]).toEqual(["stow", 1]);
    c.shuttleAutoStep(9);
    expect(c.shuttleAuto!.tries).toBe(2);
    Object.assign(c.arm.state, newArm());
    c.shuttleAutoStep(0.01);
    expect([c.shuttleAuto!.stage, c.shuttleAuto!.n, c.shuttleAuto!.tries, orders.at(-1)]).toEqual(["entry", 2, 1, "cmd:entry"]);
    c.ourLanded = {} as never;
    c.shuttleAutoStep(0.01);
    expect([c.shuttleAuto, told.at(-1)]).toEqual([null, "By itself: done — Home, on a runway"]);
    // (set on its pad, the flight is a new one: the plan kept through it)
    const p = stands({ ourLanded: {} });
    (p.c as { padDo: unknown }).padDo = () => ((p.c.shuttleAuto = null), "On launch pad 39A");
    p.c.shuttleAutoSet("orbit");
    expect(p.c.shuttleAuto).toMatchObject({ plan: "orbit", stage: "pad" });
  });
});

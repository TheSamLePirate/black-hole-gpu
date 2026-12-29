import { expect, test } from "bun:test";
import { AFCS_MODES } from "../src/heli/afcs";
import { alertsOf } from "../src/ui/hud/alerts";
import { coach, drawHeliHud, flownBy, type HeliInfo, powerOf } from "../src/ui/hud/helihud";
import { heliWheel, type HeliWheelActions, type HeliWheelState } from "../src/ui/heliwheel";
import { unitsFor } from "../src/ui/unitsys";
import type { WheelItem } from "../src/ui/wheel";

// H9 (docs/PLAN-NAVETTE-HELICOPTERES.md): the helicopters' own wheel (src/ui/heliwheel.ts) — what it offers on the ground, in the air, lost, and what
// each item asks — and their own head-up display (src/ui/hud/helihud.ts): what is written for each state, nowhere « NaN ».

const state = (o: Partial<HeliWheelState> = {}): HeliWheelState => ({
  ...{
    onGround: false,
    lost: false,
    heading: 359.7,
    air: 42,
    alt: 350,
    agl: 90,
    ap: null,
    go: null,
    tour: false,
    mode: "gtc",
    guard: true,
  },
  ...{ plan: false, ship: false, armed: false, floats: false, hoist: true, line: null, search: false, doors: false, engines: [true, true] },
  ...{ landingLights: false, failures: 0, task: null, mapOpen: false, room: false, vessel: "h145" },
  tasks: [
    { id: "hover", kind: "lesson", title: "The hover" },
    { id: "sea", kind: "rescue", title: "At sea" },
  ],
  vessels: [{ id: "ec130", name: "EC130" }],
  spd: (v) => `${v} m/s`,
  len: (m) => `${m} m`,
  ...o,
});
const said: string[] = [];
const acts = new Proxy({} as HeliWheelActions, {
  get:
    (_, k) =>
    (...a: unknown[]) =>
      said.push([String(k), ...a.map((x) => JSON.stringify(x))].join(" ")),
});
const at = (it: WheelItem[], ...path: string[]): WheelItem => {
  const x = it.find((q) => q.label.en === path[0]);
  if (!x) throw new Error(`no « ${path[0]} » among ${it.map((q) => q.label.en).join(", ")}`);
  return path.length > 1 ? at(x.sub ?? [], ...path.slice(1)) : x;
};
const does = (S: HeliWheelState, ...path: string[]) => {
  said.length = 0;
  at(heliWheel(S, acts), ...path).run!();
  return said.join(" · ");
};
const all = (it: WheelItem[]): WheelItem[] => it.flatMap((x) => [x, ...all(x.sub ?? [])]);

test("the wheel: nothing of a spacecraft's; on the ground, up and away; in the air, down, home, steadied; lost, only set down again", () => {
  for (const S of [state(), state({ onGround: true }), state({ engines: [true], hoist: false, vessel: "ec130" })]) {
    const words = all(heliWheel(S, acts)).flatMap((x) => [x.label.fr, x.label.en]);
    expect(words.filter((w) => /orbit|dock|prograde|\bSAS|\bOMS|undefined|NaN/.test(w))).toEqual([]);
    expect(words.every((w) => w.length > 0)).toBe(true);
    // (a sector does or opens, never both, never neither; no level of more than twelve)
    for (const x of all(heliWheel(S, acts)))
      expect([x.label.en, !!x.run !== !!x.sub, (x.sub?.length ?? 1) > 0 && (x.sub?.length ?? 1) <= 12]).toEqual([x.label.en, true, true]);
  }
  expect(does(state({ onGround: true }), "Fly itself", "Take off")).toBe('system "takeoff"');
  expect(() => at(heliWheel(state({ onGround: true }), acts), "Steady")).toThrow();
  expect(() => at(heliWheel(state({ onGround: true }), acts), "Autopilot")).toThrow();
  for (const [label, act] of [
    ["Land here", "land"],
    ["Back to the start", "home"],
    ["Nearest airfield", "field"],
  ] as const)
    expect(does(state(), "Fly itself", label)).toBe(`system "${act}"`);
  expect(does(state(), "Steady")).toBe('system "recover"');
  expect(() => at(heliWheel(state(), acts), "Fly itself", "Fly the flight plan")).toThrow();
  expect(does(state({ plan: true, ship: true }), "Fly itself", "Fly the flight plan")).toBe('system "plan"');
  expect(does(state({ ship: true }), "Fly itself", "Land on the ship")).toBe('system "ship"');
  const lost = heliWheel(state({ lost: true }), acts);
  expect(lost.map((x) => x.label.en)).toEqual(["Set it down again", "Next view"]);
});

test("its autopilot from the wheel: each axis held as it is, moved from what is held, let go by itself", () => {
  expect(does(state(), "Autopilot", "Heading 0°", "Hold the heading")).toBe('ap {"hdg":359.7}');
  const held = state({ ap: { hdg: 350, ias: 40, alt: null, vs: null, crht: 100 } });
  expect(does(held, "Autopilot", "Heading 350°", "Hold the heading")).toBe('ap {"hdg":null}');
  expect(does(held, "Autopilot", "Heading 350°", "+10°")).toBe('ap {"hdg":0}');
  expect(does(held, "Autopilot", "Heading 350°", "Left, a quarter turn")).toBe('ap {"hdg":260}');
  expect(does(held, "Autopilot", "Heading 350°", "Turn back")).toBe('ap {"hdg":170}');
  expect(at(heliWheel(held, acts), "Autopilot", "Speed 40 m/s", "40 m/s").on).toBe(true);
  expect(does(held, "Autopilot", "Speed 40 m/s", "Hold the speed")).toBe('ap {"ias":null}');
  expect(at(heliWheel(held, acts), "Autopilot", "Height", "100 m over the ground").on).toBe(true);
  expect(does(held, "Autopilot", "Height", "Hold the height")).toBe('ap {"alt":350}');
  expect(does(held, "Autopilot", "Let all go")).toBe("apOff");
  expect(at(heliWheel(held, acts), "Autopilot").on).toBe(true);
  // (in a room: another's wing, an exercise proposed to all; alone: neither)
  const room = state({ room: true, wings: [{ slot: 3, name: "Ana", on: true }] });
  expect(at(heliWheel(room, acts), "Fly itself", "Ana's wingman").on).toBe(true);
  does(room, "Fly itself", "Ana's wingman");
  expect(said).toEqual(["wing 3"]);
  const all = (it: WheelItem[]): WheelItem[] => it.flatMap((x) => [x, ...all(x.sub ?? [])]);
  const offer = all(heliWheel(room, acts)).find((x) => x.label.en === "Propose to the room")!;
  said.length = 0;
  offer.sub![1]!.run!();
  expect(said).toEqual(['propose "sea"']);
  expect(all(heliWheel(state(), acts)).some((x) => x.label.en === "Propose to the room" || x.label.en.includes("wingman"))).toBe(false);
  expect(at(heliWheel(state(), acts), "Autopilot").on).toBe(false);
});

test("round a place, its help, its work, its engines, its school: each item's order", () => {
  expect(does(state(), "Fly itself", "Go round a place", "Wide, to the left")).toBe('tour {"dir":-1}');
  expect(does(state(), "Fly itself", "Go round a place", "Close, facing it")).toBe('tour {"facing":true}');
  expect(does(state({ tour: true }), "Fly itself", "Go round a place", "Stop")).toBe("tour");
  expect(does(state({ go: { land: true, name: "X" } }), "Fly itself", "Stop there")).toBe('system "recover"');
  expect(does(state(), "Flying aid", "Attitude held")).toBe('help "att"');
  expect(at(heliWheel(state({ mode: "sas" }), acts), "Flying aid").sub!.map((x) => !!x.on)).toEqual([false, false, true, false, true]);
  expect(at(heliWheel(state(), acts), "Flying aid").sub!.length).toBe(AFCS_MODES.length + 1);
  expect(does(state(), "Flying aid", "Protections")).toBe('system "guard"');
  expect(does(state(), "At work", "A water bucket (900 kg)")).toBe('line "hook" "bucket"');
  expect(does(state({ line: { from: "hook", out: true } }), "At work", "Let the load go")).toBe('system "hook"');
  expect(does(state(), "At work", "Send the rescuer down")).toBe('line "out"');
  expect(does(state({ line: { from: "hoist", out: true } }), "At work", "Reel the rescuer in")).toBe('line "in"');
  expect(() => at(heliWheel(state({ hoist: false }), acts), "At work", "Send the rescuer down")).toThrow();
  expect(does(state(), "At work", "Arm the floats")).toBe("arm true");
  expect(does(state({ armed: true }), "At work", "Floats out")).toBe('system "floats"');
  expect(at(heliWheel(state({ engines: [true] }), acts), "Engines & systems", "Engine").on).toBe(true);
  expect(does(state(), "Engines & systems", "Engine 2")).toBe('system "engine2"');
  expect(does(state(), "School & rescues", "Rescues", "At sea")).toBe('task "sea"');
  expect(does(state({ task: "hover" }), "School & rescues", "Leave the exercise")).toBe("task null");
  expect(does(state(), "Craft", "EC130")).toBe('vessel "ec130"');
});

const info = (o: Partial<HeliInfo> = {}): HeliInfo =>
  ({
    ...{
      lat: 45,
      lon: 5,
      h: 300,
      agl: 60,
      radar: 60,
      heading: 40,
      pitch: 2,
      bank: 0,
      waits: false,
      ahead: 30,
      right: 1,
      climb: -1.2,
      air: 31,
    },
    ...{
      machine: "h145",
      mode: "gtc",
      holds: { place: false, height: true, heading: false },
      over: 0.6,
      nr: 1,
      torque: [0.5, 0.5],
      ring: 0,
      stall: 0,
    },
    ...{
      engines: [true, true],
      driven: true,
      ias: 30,
      vne: 77,
      fuel: 300,
      mass: 2700,
      onGround: false,
      lost: null,
      struck: null,
      touch: 0,
      wet: false,
      floats: 0,
      armed: false,
    },
    ...{
      on: null,
      doors: [0, 0, 0, 0, 0, 0],
      ap: null,
      go: null,
      tour: null,
      to: null,
      guard: true,
      shield: false,
      fall: null,
      search: false,
    },
    ...{ task: null, line: null, lying: [], trouble: { fire: [false, false], heavy: false, oil: false, generators: 2, tail: false } },
    ...o,
  }) as HeliInfo;
const U = unitsFor(null);

test("its display's words: its help and what it holds; where it goes, how long; round what; down by itself; what to press on the ground", () => {
  expect(flownBy(info(), U)).toEqual({ text: "SPEED HELD", sub: "height held" });
  expect(flownBy(info({ ahead: 2 }), U).text).toBe("HOVER HELD");
  expect(flownBy(info({ holds: { place: true, height: true, heading: true } }), U).sub).toBe("place held");
  expect(flownBy(info({ mode: "sas" }), U)).toEqual({ text: "DAMPED", sub: "" });
  const ap = flownBy(info({ ap: { hdg: 7.6, ias: 40, alt: 500, vs: null, crht: null } }), U);
  expect(ap.sub).toMatch(/^HDG 008° .*40.* ALT 500/);
  expect(flownBy(info({ ap: { hdg: null, ias: null, alt: null, vs: -3, crht: null } }), U).sub).toMatch(/^−3/);
  const go = flownBy(info({ go: { name: "Hospital", land: true, phase: "cruise", dist: 3000, left: 1 } }), U);
  expect(go.text).toBe("▸ HOSPITAL");
  expect(go.sub).toMatch(/on its way · 1:\d\d$/);
  expect(flownBy(info({ go: { name: "Hospital", land: true, phase: "down", dist: 1, left: 1 } }), U).sub).toMatch(/coming down$/);
  expect(flownBy(info({ tour: { name: "", r: 400, facing: false, dist: 410 } }), U).text).toBe("ROUND THIS PLACE");
  // (its fall first, whatever else)
  expect(flownBy(info({ fall: "glide", go: null }), U).text).toMatch(/^AUTOROTATION/);
  expect(new Set((["glide", "flare", "down"] as const).map((f) => flownBy(info({ fall: f }), U).sub)).size).toBe(3);
  expect([coach(info()), coach(info({ onGround: true })), coach(info({ onGround: true, engines: [false, false] }))]).toEqual([
    "",
    "↑ or U: take off · Tab: everything it can do",
    "Its engines are off: Tab, Engines & systems",
  ]);
  expect([powerOf({ over: 0.5 }).col, powerOf({ over: 0.95 }).col, powerOf({ over: 1.2 }).col].every((c, k, a) => a.indexOf(c) === k)).toBe(
    true,
  );
  expect(powerOf({ over: -0.1 }).share).toBe(0);
});

test("drawn in every state: only figures and words, at places that are numbers; the drift seen slow or low, not fast and high; the shield's words", () => {
  const draw = (h: HeliInfo, compact = false) => {
    const words: string[] = [];
    const nums = (a: unknown[]) => {
      for (const x of a) if (typeof x === "number" && !Number.isFinite(x)) throw new Error("drawn at no place");
    };
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get:
        () =>
        (...a: unknown[]) =>
          nums(a),
      set: () => true,
    });
    drawHeliHud(
      { ctx, W: 1600, H: 900, dpr: 1, compact, top: 60 },
      h,
      U,
      250,
      (f) => f(),
      (t, x, y) => (nums([x, y]), words.push(t)),
    );
    expect(words.filter((w) => /NaN|undefined|Infinity|null/.test(w))).toEqual([]);
    return words.join("|");
  };
  expect(draw(info())).not.toMatch(/DRIFT|PLACE HELD/);
  expect(draw(info({ ahead: 3 }))).toMatch(/DRIFT/);
  expect(draw(info({ ahead: 0, right: 0, holds: { place: true, height: true, heading: true } }))).toMatch(/PLACE HELD/);
  expect(draw(info({ radar: 8 }))).toMatch(/DRIFT/);
  expect(draw(info({ onGround: true, ahead: 0 }))).toMatch(/take off/);
  for (const compact of [true, false])
    for (const o of [
      {},
      { lost: "rotor" },
      { radar: Number.POSITIVE_INFINITY },
      { fall: "flare", nr: 0.6 },
      { over: 1.3, climb: 6 },
      { waits: true },
    ] as Partial<HeliInfo>[])
      draw(info(o), compact);
});

test("the engines gone: told to touch nothing when it lands itself, to fly it down when it is the pilot's; no low rotor told of the last seconds", () => {
  const ids = (o: Partial<HeliInfo>) =>
    alertsOf({ heli: info({ engines: [false, false], driven: false, nr: 0.5, ...o }), animate: true } as never)
      .map((a) => a.id)
      .filter((id) => id.startsWith("heli-"));
  expect(ids({ fall: "down" })).toEqual(["heli-fall"]);
  expect(ids({ fall: "glide" }).sort()).toEqual(["heli-fall", "heli-rotor"]);
  expect(ids({ fall: null }).sort()).toEqual(["heli-dead", "heli-rotor"]);
});

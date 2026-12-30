// The engine's own books (audio/engine.ts) and the director's alarms (audio/director.ts), step by step on the Web Audio graph that
// makes no sound (tests/verify/fake-audio.ts): what the explorer (tests/verify/sound-explore.test.ts) needs long sequences to reach —
// the sound off for a while then on again, first switched on after a silent boot, held for a microphone —, and what it does not
// drive: the ground's alarms by height, an impact's delay, the A320's one-shots through a pause.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { CraftVoice } from "../src/a320/sound/types";
import type { Settings } from "../src/settings";
import { type FakeContext, type FakeNode, FakePage, type FakeParam } from "./verify/fake-audio";

const page = new FakePage();
const load = async () => ({
  ...(await import("../src/audio/engine")),
  ...(await import("../src/audio/director")),
  ...(await import("../src/audio/alarmdesk")),
  ...(await import("../src/audio/mixer")),
  ...(await import("../src/audio/alarms")),
  ...(await import("../src/settings")),
  ...(await import("../src/fleet")),
});
let M: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  page.enter();
  M = await load();
});
afterAll(() => {
  M.sound.dispose();
  page.leave();
});

type Eng = InstanceType<typeof M.SoundEngine>;
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
const ctx = () => page.ctxs.at(-1) as FakeContext;
const bus = (e: Eng, b: string) => (e as unknown as { busses: Record<string, FakeNode & { gain: { goal: number } }> }).busses[b]!;
const secs = async (s: number) => {
  for (let i = 0; i < s * 10; i++) page.advance(0.1);
  await flush();
};
const mix = (over: Partial<Settings> = {}) => M.mixOf({ ...M.defaultSettings(), ...over });

let e: Eng;
const engine = async (over: Partial<Settings> = {}) => {
  page.ctxs = [];
  e = new M.SoundEngine();
  const m = mix(over);
  e.setMix(m.mix, m.enabled);
  page.fire("keydown");
  await flush();
  return e;
};

describe("the mute", () => {
  test("off: the output at 0 at once, the graph asleep a few seconds later; on again: running, its level back", async () => {
    await engine();
    expect(bus(e, "master").gain.goal).toBe(0.7);
    e.setMix({}, false);
    expect(bus(e, "master").gain.goal).toBe(0);
    await secs(1);
    expect(ctx().state).toBe("running");
    await secs(4);
    expect(ctx().state).toBe("suspended");
    e.setMix({}, true);
    await flush();
    expect([ctx().state, bus(e, "master").gain.goal]).toEqual(["running", 0.7]);
    // (and off again: asleep again)
    e.setMix({}, false);
    await secs(5);
    expect(ctx().state).toBe("suspended");
  });

  test("off then on at once: it does not fall asleep under the player", async () => {
    await engine();
    e.setMix({}, false);
    await secs(1);
    e.setMix({}, true);
    await secs(5);
    expect(ctx().state).toBe("running");
  });

  test("let go by a microphone while muted, then on and off again: asleep a whole delay after the last word, not the first's", async () => {
    await engine();
    e.setMix({}, false);
    await secs(2);
    // (held and let go meanwhile: one sleep on its way, not two)
    e.hold("players", true);
    e.hold("players", false);
    await secs(1.5);
    expect(ctx().state).toBe("suspended");
    e.setMix({}, true);
    await flush();
    e.setMix({}, false);
    await secs(2);
    expect(ctx().state).toBe("running");
    await secs(1.5);
    expect(ctx().state).toBe("suspended");
  });

  test("booted silent: nothing built; switched on by a gesture already had: it starts", async () => {
    await engine({ sound: false });
    expect([page.ctxs.length, e.busGoals()]).toEqual([0, null]);
    e.setMix({}, true);
    await flush();
    expect([page.ctxs.length, e.running]).toEqual([1, true]);
  });

  test("on, but no gesture yet: the browser's rule kept, nothing built", () => {
    page.ctxs = [];
    e = new M.SoundEngine();
    e.setMix({}, false);
    e.setMix({}, true);
    expect(page.ctxs.length).toBe(0);
  });

  test("switched on while the page is hidden: asleep until it is seen", async () => {
    await engine();
    e.setMix({}, false);
    await secs(5);
    page.hidden = true;
    e.setMix({}, true);
    await flush();
    expect(ctx().state).toBe("suspended");
    page.hidden = false;
    page.fire("visibilitychange");
    await flush();
    expect(ctx().state).toBe("running");
  });

  test("off: a voice being said, a recording played, an alarm's tone are cut, not kept for later", async () => {
    await engine();
    void e.playRobot(new Float32Array(30_000), 3000, true);
    e.playSample("chime.ogg", { bus: "alerts", id: "x", loop: true });
    await flush();
    e.alarmTone("missile");
    const E = e as unknown as { robotSrc: unknown; samplesOn: Map<string, unknown> };
    expect([!!E.robotSrc, E.samplesOn.size, e.alarmNow]).toEqual([true, 1, "missile"]);
    e.setMix({}, false);
    expect([!!E.robotSrc, E.samplesOn.size, e.alarmNow]).toEqual([false, 0, null]);
  });
});

describe("held for who listens through it (a microphone's meter)", () => {
  test("muted and held: awake; let go: asleep — and held again: awake at once", async () => {
    await engine({ sound: false });
    e.input("voice");
    await flush();
    e.hold("players", true);
    await secs(5);
    expect(ctx().state).toBe("running");
    e.hold("players", false);
    await secs(5);
    expect(ctx().state).toBe("suspended");
    e.hold("players", true);
    await flush();
    expect(ctx().state).toBe("running");
    // (asked twice, let go once: let go)
    e.hold("players", true);
    e.hold("players", false);
    await secs(5);
    expect(ctx().state).toBe("suspended");
  });
});

test("a voice lowers what ducks, whoever speaks; the last one silent, all back", async () => {
  await engine();
  const s = M.defaultSettings();
  e.duck(true, "voice");
  e.duck(true, "ear");
  expect(bus(e, "engine").gain.goal).toBeCloseTo(s.soundEngines * 0.2, 6);
  e.duck(false, "ear");
  expect(bus(e, "engine").gain.goal).toBeCloseTo(s.soundEngines * 0.4, 6);
  expect(bus(e, "alerts").gain.goal).toBe(s.soundAlerts);
  e.duck(false, "voice");
  expect(bus(e, "engine").gain.goal).toBe(s.soundEngines);
});

test("the voices silenced — the mute, their level at 0, another channel alone —: the browser's speech is told, once", async () => {
  await engine();
  let cuts = 0;
  e.onMuted = () => cuts++;
  e.setMix({ voice: 0 });
  e.setMix({ voice: 0 });
  expect(cuts).toBe(1);
  e.setMix({ voice: 1 });
  e.setSolo("world");
  e.setSolo(null);
  e.setMix({}, false);
  expect(cuts).toBe(3);
});

describe("an alarm's tone", () => {
  const notes = () => ctx().sources.filter((x) => x.kind === "Oscillator" && x.stopAt !== Number.POSITIVE_INFINITY).length;
  const over = async (tone: Parameters<Eng["alarmTone"]>[0], s: number) => {
    const n0 = ctx().started;
    for (let i = 0; i < s * 20; i++) {
      page.advance(0.05);
      e.alarmTone(tone);
    }
    return ctx().started - n0;
  };

  test("its pattern repeats while it is asked, on the alarms' channel; not asked, no note more", async () => {
    await engine();
    const n = await over("missile", 3);
    expect(n).toBeGreaterThan(5);
    const out = ctx().sources.at(-1)!;
    expect(ctx().reach(out).has(bus(e, "alerts"))).toBe(true);
    await over(null, 2);
    expect([await over(null, 1), notes()]).toEqual([0, 0]);
  });

  test("on its beat, each once: asked at every frame, its pattern is not written again at every frame", async () => {
    await engine();
    for (const tone of ["missile", "pull-up", "master", "terrain"] as const) {
      const one = await over(tone, 0.05);
      // (3 s of frames, the notes written 0.1 s ahead: from the first beat, those within 3.05 s)
      const all = one + (await over(tone, 2.95));
      expect([tone, all / one]).toEqual([tone, Math.ceil(3.05 / M.TONES[tone].every)]);
    }
  });

  test("two tones never over each other: the first is cut from the output as the second begins", async () => {
    await engine();
    await over("fuel", 0.05);
    const old = ctx().sources.at(-1)!;
    expect(ctx().reach(old).has(bus(e, "alerts"))).toBe(true);
    e.alarmTone("pull-up");
    page.advance(0.25);
    expect(ctx().reach(old).has(bus(e, "alerts"))).toBe(false);
  });

  test("over: cut at once; back later: heard again, not written on a gate already shut", async () => {
    await engine();
    const gate = () => (e as unknown as { alarm: { gate: (FakeNode & { gain: { goal: number } }) | null } }).alarm.gate;
    await over("terrain", 0.05);
    const old = gate()!;
    expect(old.gain.goal).toBe(1);
    e.alarmTone(null);
    expect(old.gain.goal).toBe(0);
    await over(null, 5);
    expect(await over("terrain", 0.05)).toBeGreaterThan(0);
    expect(gate()!.gain.goal).toBe(1);
    expect(ctx().reach(ctx().sources.at(-1)!).has(bus(e, "alerts"))).toBe(true);
  });

  test("a condition that flickers keeps its beat: no more notes than one that holds", async () => {
    await engine();
    const held = await over("terrain", 4);
    await over(null, 3);
    const n0 = ctx().started;
    for (let i = 0; i < 80; i++) {
      page.advance(0.05);
      e.alarmTone(i % 2 ? null : "terrain");
    }
    expect(ctx().started - n0).toBeLessThanOrEqual(held + 2);
  });

  test("the same alarm back after a long quiet: its pattern once, not the minutes missed all at once", async () => {
    await engine();
    const one = await over("terrain", 0.05);
    await over(null, 60);
    const n0 = ctx().started;
    e.alarmTone("terrain");
    expect([ctx().started - n0, one > 0]).toEqual([one, true]);
  });

  test("another alarm between: started afresh, at once", async () => {
    await engine();
    await over("fuel", 0.05);
    await over("missile", 0.05);
    const n0 = ctx().started;
    e.alarmTone("fuel");
    expect(ctx().started).toBeGreaterThan(n0);
  });
});

describe("the frame's end: who is not fed is let go", () => {
  test("before the first gesture nothing is built: the frame's end asks nothing of it", () => {
    page.ctxs = [];
    e = new M.SoundEngine();
    expect(() => e.settle()).not.toThrow();
    expect(page.ctxs.length).toBe(0);
  });

  test("another's helicopter no longer told: its rotor falls silent, not before", async () => {
    await engine();
    const voice = { beatHz: 26, beat: 0.8, slap: 0.2, wash: 0.5, fanHz: 600, fan: 0.4, turbineHz: 900, turbine: 0.3 };
    for (let i = 0; i < 5; i++) {
      page.advance(0.1);
      e.otherHeliFrame({ at: [0, 0, 60], voice: voice as never, vr: 0 });
      e.settle();
    }
    expect(e.otherHeliLevel).toBe(0.8);
    for (let i = 0; i < 10; i++) {
      page.advance(0.1);
      e.settle();
    }
    expect(e.otherHeliLevel).toBe(0);
  });

  test("each voice fed by a frame's call falls silent when the call stops, told or not", async () => {
    await engine();
    const gun = () => (e as unknown as { gun: unknown }).gun;
    const at: [number, number, number] = [0, 0, 60];
    for (let i = 0; i < 5; i++) {
      page.advance(0.1);
      e.othersFrame({ at, throttle: 1, air: 1 });
      e.trafficFrame([{ at, n1: 60, rev: 0, vr: 0 }]);
      e.combatFrame(true);
      e.radioNoise(1);
      e.settle();
    }
    expect([e.otherLevel > 0.5, !!gun(), e.awake().sort()]).toEqual([true, true, ["other-engine", "radio-hiss", "traffic-0"]]);
    for (let i = 0; i < 10; i++) {
      page.advance(0.1);
      e.settle();
    }
    expect([e.otherLevel, !!gun()]).toEqual([0, false]);
    for (let i = 0; i < 80; i++) {
      page.advance(0.1);
      e.settle();
    }
    expect(e.awake()).toEqual([]);
  });
});

test("the engines' bus keeps two channels into its panner, whichever voices are awake: one level, not 3 dB more or less", async () => {
  await engine();
  expect(bus(e, "engine")).toMatchObject({ channelCount: 2, channelCountMode: "explicit" });
});

test("the flight's frame no longer told — its stage failed, the loop held —: the craft's voices and recordings stop", async () => {
  await engine();
  const rotor = { revHz: 175, bpfHz: 524, motorHz: 1222, noiseHz: 1310, tone: 1, whine: 0.1, noise: 1, wobble: 0 };
  const state = {
    ...{ throttle: 1, rcs: 0, rcsPan: 0, spin: 0, torque: 0, inside: true, hearing: "cabin", air: 0.5, airspeed: 200 },
    ...{ aboard: true, live: true, g: 1, space: { pos: [0, 0, 8], dist: 8, dop: 1, cutoff: 20_000 } },
  } as unknown as Parameters<Eng["update"]>[0];
  const hum = { id: "hum", url: "h.ogg", gain: 0.5, rate: 1, loop: true, where: "inside" } as CraftVoice;
  const ear = { inside: true, toEar: (p: [number, number, number]) => p };
  const playing = () => e.spaceState()?.craft?.playing.length ?? 0;
  for (let i = 0; i < 5; i++) {
    page.advance(0.1);
    e.update(state);
    e.otherDroneFrame({ at: [0, 0, 20], rotors: [rotor, rotor, rotor, rotor] } as never);
    e.craftFrame([hum], ear as never, 0.1);
    e.settle();
    await flush();
  }
  expect([e.awake().includes("rocket"), e.awake().includes("other-drone"), playing()]).toEqual([true, true, 1]);
  for (let i = 0; i < 100; i++) {
    page.advance(0.1);
    e.settle();
  }
  expect([e.awake(), playing()]).toEqual([[], 0]);
});

test("the engine silent, its craft passing by: its place is known at once, and nothing piles up for a node nobody runs", async () => {
  await engine();
  const E = e as unknown as { engSpace: { panner: { positionX: FakeParam; positionZ: FakeParam }; air: { frequency: FakeParam } } };
  const fly = (throttle: number, secs: number) => {
    for (let i = 0; i < secs * 60; i++) {
      page.advance(1 / 60);
      const x = 1000 - page.now / 50;
      e.update({
        ...{ throttle, rcs: 0, rcsPan: 0, spin: 0, torque: 0, inside: false, hearing: "outside", air: 1, airspeed: 200 },
        ...{ aboard: false, live: true, g: 1, space: { pos: [x, 0, x / 2], dist: Math.abs(x), dop: 1, cutoff: 3000 + Math.abs(x) } },
      } as unknown as Parameters<Eng["update"]>[0]);
      e.settle();
    }
  };
  fly(0, 20);
  const P = [E.engSpace.panner.positionX, E.engSpace.panner.positionZ, E.engSpace.air.frequency];
  expect(P.map((p) => p.queued)).toEqual([1, 1, 1]);
  const x = 1000 - page.now / 50;
  expect(Math.abs(E.engSpace.panner.positionX.goal - x)).toBeLessThan(2);
  expect(Math.abs(e.spaceState()!.cutoff - 3000 - Math.abs(x))).toBeLessThan(5);
  // (a place not known — a division by nothing — is not written: the last one stays)
  const at = E.engSpace.panner.positionX.goal;
  const still = (pos: number) =>
    e.update({
      ...{ throttle: 0, rcs: 0, rcsPan: 0, spin: 0, torque: 0, inside: false, hearing: "outside", air: 1, airspeed: 200 },
      ...{ aboard: false, live: true, g: 1, space: { pos: [pos, 0, 5], dist: 5, dop: 1, cutoff: 9000 } },
    } as unknown as Parameters<Eng["update"]>[0]);
  still(Number.NaN);
  expect(E.engSpace.panner.positionX.goal).toBe(at);
  // (a scene that does not move writes nothing, and the count that says so counts)
  still(7);
  const n = e.automations;
  for (let i = 0; i < 60; i++) still(7);
  expect(e.automations).toBe(n);
  still(8);
  expect(e.automations).toBe(n + 1);
  // (heard: eased as it moves, no step in what is listened to)
  fly(1, 1);
  expect(P.map((p) => p.queued > 3)).toEqual([true, true, true]);
});

describe("the director's alarms", () => {
  let d: InstanceType<typeof M.SoundDirector>;
  let s: Settings;
  beforeEach(async () => {
    page.ctxs = [];
    s = { ...M.defaultSettings(), shipMount: "cockpit" };
    Object.assign(M.sound, new M.SoundEngine());
    Object.assign(M.alarms, new M.AlarmDesk());
    (M.sound as unknown as { start(): void }).start();
    await flush();
    M.fleet.active = "ranger";
    d = new M.SoundDirector(s);
  });
  interface Flight {
    alt?: number;
    vVert?: number;
    ahead?: number;
    landed?: boolean;
    fate?: string;
    impact?: number;
    live?: boolean;
    flying?: boolean;
    craft?: CraftVoice[] | null;
    air?: boolean;
    left?: boolean;
    craftAlert?: (id: string) => { text: string };
  }
  const fly = (o: Flight = {}) => {
    page.advance(0.1);
    const info = {
      landed: !!o.landed,
      left: !!o.left,
      sas: false,
      hold: "none",
      auto: "none",
      precision: false,
      path: o.fate ? { fate: o.fate } : null,
      plan: null,
      engine: { fuel: null },
      surface: { alt: o.alt ?? 500, vVert: o.vVert ?? 0, vHor: 200, air: 1.2 },
      air: { inAir: o.air ?? true, q: 20_000, stalled: false, mach: 0.5, heat: 1, g: 1 },
      terrainAhead: o.ahead ?? Number.POSITIVE_INFINITY,
      accel: 0,
    };
    d.update(0.1, {
      flying: o.flying ?? true,
      live: o.live ?? true,
      info,
      status: o.impact === undefined ? null : { next: { kind: "impact", inS: o.impact } },
      fired: { throttle: 0, rcs: 0, rcsSide: 0, turn: 0, yaw: 0, at: page.now },
      rain: 0,
      jet: null,
      craft: o.craft ?? null,
      craftAlert: o.craftAlert,
    } as never);
    return M.alarms.frame;
  };

  test("the ground: PULL UP seconds ahead, TERRAIN before it, nothing clear of it, landed, or with a warner of its own", () => {
    expect(fly({ vVert: -20, ahead: 1.5 }).heard).toBe("pull-up");
    const far = [4, 6, 8, 10, 12, 15].map((ahead) => fly({ vVert: -20, ahead }).heard);
    expect(new Set(far)).toContain("terrain");
    expect(fly().heard).toBe(null);
    expect(fly({ vVert: -20, ahead: 1.5, landed: true }).heard).toBe(null);
    for (const own of ["a320", "drone"] as const) {
      M.fleet.active = own;
      expect(fly({ vVert: -20, ahead: 1.5 }).heard).toBe(null);
    }
  });

  test("a fall from high: COLLISION COURSE under 45 s, with its delay written; Gargantua's horizon, with its reason", () => {
    const high = { alt: 80_000, air: false, vVert: -900 };
    // (told once it has been foreseen for four tenths of a second — game/gpws.ts ImpactHold)
    const held = (o: Flight) => {
      for (let i = 0; i < 5; i++) fly(o);
      return fly(o);
    };
    expect(held({ ...high, impact: 45 }).shown).toEqual([]);
    // (its pilot gone by the seat: the wreck's fall is nobody's to be warned of, high or low)
    expect(held({ ...high, impact: 7, left: true }).shown).toEqual([]);
    expect(held({ alt: 300, vVert: -90, ahead: 1.5, impact: 3, left: true }).shown).toEqual([]);
    expect(fly({ ...high, impact: 44.4 }).shown).toEqual([]);
    expect(held({ ...high, impact: 44.4 })).toMatchObject({ heard: "collision", shown: [{ text: "Impact in 44 s" }] });
    // (on its wings above 3 km the free fall is not flown: the Shuttle's steep final, 100 m/s down, silent; a dive 9 s from the ground rings)
    expect(held({ alt: 3300, vVert: -100, impact: 25 }).shown).toEqual([]);
    expect(held({ alt: 3300, vVert: -366, impact: 7 })).toMatchObject({ heard: "collision", shown: [{ text: "Impact in 9 s" }] });
    expect(held({ alt: 3300, vVert: -100, impact: 25, air: false }).heard).toBe("collision");
    const F = fly({ ...high, fate: "horizon" });
    expect(F.heard).toBe("collision");
    expect(F.shown[0]!.why).toContain("horizon");
  });

  test("the A320's recordings: raised while they play, its single chime once — not again at the end of a pause", () => {
    M.fleet.active = "a320";
    const crc = { id: "alarm/a320-crc/0", url: "c.ogg", gain: 1, rate: 1, loop: true, where: "inside" } as CraftVoice;
    const chime = { ...crc, id: "alarm/a320-chime/0", loop: false, shot: 1 } as CraftVoice;
    const craftAlert = (id: string) => ({ text: `own ${id}` });
    expect(fly({ craft: [crc], craftAlert })).toMatchObject({ heard: "a320-crc", tone: null, shown: [{ text: "own a320-crc" }] });
    expect(fly({ craft: [{ ...crc, gain: 0 }] }).shown).toEqual([]);
    expect(fly({ craft: [crc, chime], craftAlert }).shown).toMatchObject([
      { id: "a320-crc" },
      { id: "a320-chime", text: "own a320-chime" },
    ]);
    // (its time to be read over; the time held, then let go: the same chime is no new one)
    for (let i = 0; i < 70; i++) fly({ craft: [{ ...crc, gain: 0 }, chime] });
    expect(M.alarms.frame.shown).toEqual([]);
    fly({ craft: [chime], live: false });
    expect(fly({ craft: [chime] }).shown).toEqual([]);
    expect(fly({ craft: [{ ...chime, shot: 2 }] }).shown).toMatchObject([{ id: "a320-chime" }]);
  });

  test("no craft flown: nothing raised, the tone stopped", () => {
    fly({ vVert: -20, ahead: 1.5 });
    expect(M.sound.alarmNow).toBe("pull-up");
    expect(fly({ flying: false, vVert: -20, ahead: 1.5 }).heard).toBe(null);
    expect(M.sound.alarmNow).toBe(null);
  });
});

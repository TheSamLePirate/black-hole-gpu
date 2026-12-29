import { afterAll, expect, test } from "bun:test";
import { shuttleNoise } from "../src/controller/shuttlenoise";
import { fleet, fleetStart } from "../src/fleet";
import { TOLD, told } from "../src/game/told";
import { setLang, t, tf } from "../src/i18n";
import { ShuttleEar, type ShuttleParts } from "../src/shuttle/sound";
import { shuttleByHubble } from "./helpers/hubble";

// The Shuttle heard (docs/PLAN-NAVETTE-HELICOPTERES.md, N13): its machinery read off its parts, each knock once; and what a pilot's message
// tells, in either language — a docking, an undocking, a crash were silent in French.

const lang0 = t("Undocked from {0}") === "Undocked from {0}" ? "en" : "fr";
afterAll(() => {
  setLang(lang0);
  fleetStart(0, "ranger");
});

const still: ShuttleParts = {
  q: [0, 0, 0, 0, 0, 0],
  out: 0,
  cradle: 0,
  snare: 0,
  latch: 1,
  bay: 0,
  ring: 0,
  gear: 0,
  chute: "stowed",
  apu: [0, 0, 0],
  venting: false,
  pad: null,
};
const PAD = { rss: 1, oaa: 0, hood: 0, gox: 0, fed: true, sparks: false };
/** heard after `a`, once `b` is there */
const then = (a: Partial<ShuttleParts>, b: Partial<ShuttleParts>, dt = 1 / 30) => {
  const e = new ShuttleEar();
  e.step({ ...still, ...a }, dt);
  const s = e.step({ ...still, ...a, ...b }, dt);
  return { works: s.works.map((x) => x.id), knocks: s.knocks.map((x) => x.kind), s };
};

test("at rest: nothing; the first frame, a jump, the time held: nothing knocks", () => {
  expect(then({}, {})).toMatchObject({ works: [], knocks: [] });
  expect(new ShuttleEar().step({ ...still, gear: 1, bay: 1 }, 1 / 30)).toEqual({ works: [], knocks: [] });
  for (const dt of [0, 60]) expect(then({}, { gear: 1, bay: 1 }, dt)).toMatchObject({ works: [], knocks: [] });
});

test("the arm: heard as it turns, faster higher; loaded, slower and lower; a jump of its joints is none", () => {
  const at = (deg: number) => then({}, { q: [0, deg, 0, 0, 0, 0] }).s.works[0]!;
  const fast = at(2.29 / 30),
    slow = at(0.2 / 30);
  expect(fast.level).toBeCloseTo(1, 6);
  expect(fast.pitch).toBeCloseTo(1, 6);
  expect(slow.level).toBeLessThan(0.6);
  expect(slow.pitch).toBeLessThan(0.6);
  expect(then({}, { q: [0, 40, 0, 0, 0, 0] }).works).toEqual([]);
});

test("each part's drive while it moves, its knock as it ends — once", () => {
  expect(then({ bay: 0.4 }, { bay: 0.41 })).toMatchObject({ works: ["drive"], knocks: [] });
  expect(then({ bay: 0 }, { bay: 0.01 })).toMatchObject({ works: ["drive"], knocks: ["latches"] });
  expect(then({ bay: 0.01 }, { bay: 0 }).knocks).toEqual(["latches"]);
  expect(then({ out: 0.99 }, { out: 1 }).knocks).toEqual(["latch"]);
  expect(then({ cradle: 0.01 }, { cradle: 0 }).knocks).toEqual(["latch"]);
  expect(then({ latch: 0.99 }, { latch: 1 }).knocks).toEqual(["latches"]);
  expect(then({ ring: 0.99 }, { ring: 1 }).knocks).toEqual(["latch"]);
  expect(then({ snare: 0.19 }, { snare: 0.21 }).knocks).toEqual(["snare"]);
  expect(then({ gear: 0 }, { gear: 0.01 }).knocks).toEqual(["gear"]);
  expect(then({ gear: 0.99 }, { gear: 1 }).knocks).toEqual(["locked"]);
  expect(then({}, { chute: "mortar" }).knocks).toEqual(["mortar"]);
  const e = new ShuttleEar();
  const all: string[] = [];
  for (let k = 0; k <= 60; k++) all.push(...e.step({ ...still, gear: Math.min(k / 40, 1) }, 1 / 30).knocks.map((x) => x.kind));
  expect(all).toEqual(["gear", "locked"]);
});

test("its power units: as many as turn, as fast as they do; its tank's vents on the pad", () => {
  const s = then({}, { apu: [1.03, 0, 0.5], venting: true }).s.works;
  expect(s.map((x) => x.id)).toEqual(["apu", "vent"]);
  expect(s[0]!.level).toBeCloseTo(0.5, 6);
  expect(s[0]!.pitch).toBeCloseTo(0.765, 6);
});

test("its pad (N22): the purge while it is fed, each arm's motor, its end against its stop, the vents shut, the sparklers", () => {
  expect(then({ pad: PAD }, {}).works).toEqual(["pad"]);
  expect(then({ pad: PAD }, { pad: { ...PAD, oaa: 0.01 } })).toMatchObject({ works: ["pad", "drive"], knocks: [] });
  expect(then({ pad: { ...PAD, oaa: 0.99 } }, { pad: { ...PAD, oaa: 1 } }).knocks).toEqual(["latch"]);
  const rss = then({ pad: { ...PAD, rss: 0.99 } }, { pad: PAD });
  expect(rss.knocks).toEqual(["locked"]);
  expect(rss.s.works.at(-1)!.pitch).toBeLessThan(0.5);
  expect(then({ pad: PAD, venting: true }, { venting: false }).knocks).toEqual(["latch"]);
  expect(then({ pad: PAD }, { pad: { ...PAD, fed: false, sparks: true } }).works).toEqual(["sparks"]);
  // (another flight: off it, nothing of it knocks)
  expect(then({ pad: PAD, venting: true }, { pad: null, venting: false })).toMatchObject({ works: [], knocks: [] });
});

test("on the real controller: Hubble taken, its arm heard, its snare shut; another craft: nothing", () => {
  const f = shuttleByHubble();
  f.c.armFit("free");
  const pose = { props: { "fdm/jsbsim/gear/gear-pos-norm": 0 }, spins: {}, bay: 1 };
  const heard: string[] = [];
  const works = new Set<string>();
  const one = () => {
    f.step(1 / 30);
    const s = shuttleNoise(f.c, pose, 1 / 30)!;
    heard.push(...s.knocks.map((x) => x.kind));
    for (const w of s.works) works.add(w.id);
  };
  one();
  f.c.armOrder("grapple");
  for (let k = 0; k < 30 * 200 && f.c.arm.state.task; k++) one();
  expect(f.c.arm.state.load).toBe("arm");
  // (shut on the pin, then drawn rigid)
  expect(heard).toEqual(["snare", "snare"]);
  expect([...works]).toEqual(["arm"]);
  fleet.active = "ranger";
  expect(shuttleNoise(f.c, pose, 1 / 30)).toBeNull();
  fleet.active = "shuttle";
  expect(shuttleNoise(f.c, null, 1 / 30)).toBeNull();
}, 180_000); // (a guard against a hang, not a speed: a shared Mac took 63 s, 29 Dec 2026)

test("what a message tells, in English and in French; an order refused tells nothing", async () => {
  for (const l of ["en", "fr"] as const) {
    setLang(l);
    expect(told(tf("Docked to {0} · {1} · {2} m/s", "ISS", "PMA-2", "0.03"))).toBe("docked");
    expect(told(tf("Docked to the {0} · {1} · {2} m/s", "Endurance", "1", "0.08"))).toBe("docked");
    expect(told(`${tf("Undocked from {0}", "ISS")} · ${t("arm")}`)).toBe("undocked");
    expect(told(tf("{0}: crashed into {1} at {2}, off its gear", "Atlantis", "Earth", "60 m/s"))).toBe("crashed");
    expect(told(tf("{0}: broke up under {1} g (its limit {2} g)", "Atlantis", "6", "3"))).toBe("crashed");
    expect(told(tf("In orbit around {0}", "Mars"))).toBe("arrived");
    expect(told(t("Docked to the ISS — UNDOCK first"))).toBeNull();
    expect(told(t("Arm: Hubble grappled"))).toBeNull();
  }
  // (each still said by the game, with those very words)
  const src = (
    await Promise.all(
      ["src/flightair.ts", ...new Bun.Glob("src/controller/*.ts").scanSync({ cwd: `${import.meta.dir}/..` })].map((p) =>
        Bun.file(`${import.meta.dir}/../${p}`).text(),
      ),
    )
  ).join("\n");
  for (const k of Object.values(TOLD).flat()) expect([k, src.includes(`"${k}`)]).toEqual([k, true]);
});

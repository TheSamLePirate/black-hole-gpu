// The Space Shuttle's own commands (src/controller/shuttle.ts), the same for its wheel, its keys, __bh and TARS: the payload bay doors in
// orbit only and shut by the air, the drag chute on the main wheels only, under its speed, once. And its chute as it is seen.
import { afterEach, expect, test } from "bun:test";
import type { CameraController } from "../src/controls";
import { entryRecordStep } from "../src/controller/entry-record";
import { setLang, tf } from "../src/i18n";
import { dapAuto } from "../src/shuttle/du/data";
import { CHUTE, ShuttleFlight } from "../src/shuttle/flight";
import { resetFlights } from "./helpers/flight";
import { glideFrom } from "./helpers/glide";

afterEach(() => {
  setLang("en");
  resetFlights();
});

// (the record knew the touchdown by its English message: a French flight had none — its figures, its rollout lost)
for (const lang of ["en", "fr"] as const)
  test(`the flight's record has its touchdown in ${lang}`, () => {
    const { c, fly } = glideFrom(ON_FINAL, "ranger");
    fly(1);
    setLang(lang);
    c.onPilotMessage!(tf("Airspeed low"));
    expect(c.entryLog!.touchdown).toBeNull();
    c.lastTouch = { n: 1, sink: 1.23, along: 90, gear: "landed" };
    c.onPilotMessage!(tf("Touchdown on {0} · {1} down, {2} along", tf("Earth"), "242 ft/min", "175 kt"));
    entryRecordStep(c);
    expect(c.entryLog!.touchdown!.sink).toBe(1.23);
  });

const ON_FINAL = { alongKm: -30, acrossKm: 0, hKm: 9, speed: 230, vs: -60, psiDeg: 0 };
/** its wheels as the gear's contact gives them, at a speed through the air */
const wheels = (c: CameraController, contact: number, speed: number) => {
  c.rolling = { ...(c.rolling ?? {}) } as never;
  c.gearExt = 1;
  c.gearLast = { ...(c.gearLast ?? {}), contact } as never;
  c.airFlight.last = { ...c.airFlight.last!, speed };
};

test("the payload bay doors: refused in the air, opened in the vacuum, shut by the air they meet", () => {
  const { c, fly, msgs } = glideFrom(ON_FINAL, "shuttle");
  fly(1);
  expect(c.shuttleBaySet(true)).toMatch(/in orbit only/);
  expect(c.shuttleBay).toBe(false);
  // (the positive witness: without air, they open)
  const last = c.airFlight.last;
  c.airFlight.last = null as never;
  expect(c.shuttleBaySet()).toMatch(/opening/);
  expect(c.shuttleBay).toBe(true);
  c.airFlight.last = last;
  fly(0.2);
  expect(c.shuttleBay).toBe(false);
  expect(msgs.some((m) => /the air is here/.test(m))).toBe(true);
});

test("the drag chute: on the main wheels only, under 230 kt, let go, not twice", () => {
  const { c, fly } = glideFrom(ON_FINAL, "shuttle");
  fly(1);
  expect(c.shuttleChuteToggle()).toMatch(/main wheels only/);
  wheels(c, 1, 100);
  expect(c.shuttleChuteToggle()).toMatch(/main wheels only/);
  wheels(c, 2, CHUTE.vMax + 1);
  expect(c.shuttleChuteToggle()).toMatch(/too fast/);
  wheels(c, 2, CHUTE.vGo - 1);
  expect(c.shuttleChuteToggle()).toMatch(/too slow/);
  expect(c.shuttle.chute).toBe("stowed");
  wheels(c, 2, 100);
  expect(c.shuttleChuteToggle()).toBe("Drag chute");
  expect(c.shuttle.chute).toBe("mortar");
  expect(c.shuttleChuteToggle()).toMatch(/let go/);
  expect(c.shuttleChuteToggle()).toMatch(/already used/);
});

test("another craft has neither", () => {
  const { c } = glideFrom(ON_FINAL, "ranger");
  expect(c.shuttleBaySet(true)).toMatch(/Space Shuttle's/);
  expect(c.shuttleChuteToggle()).toMatch(/Space Shuttle's/);
  expect(c.shuttleBay).toBe(false);
});

test("the chute as it is seen: its lines out, held reefed, open, then left behind and gone", () => {
  const f = new ShuttleFlight();
  expect(f.trail).toBeNull();
  f.deploy(true, 100);
  const seen: { t: number; phase: string; open: number; out: number; away: number }[] = [];
  for (let i = 0; i < 60 * 12; i++) {
    f.step({ dt: 1 / 60, brake: 1, gear: true, mains: true, three: true, speed: 80 });
    const T = f.trail!;
    seen.push({ t: i / 60, phase: f.chute, ...T });
  }
  const of = (p: string) => seen.filter((q) => q.phase === p);
  expect(of("mortar").at(-1)!.out).toBeGreaterThan(0.95);
  expect(of("reefed").at(-1)!.open).toBeCloseTo(CHUTE.reef, 5);
  expect(of("full").at(-1)!.open).toBe(1);
  // (it never jumps: no more than a tenth of its width a frame)
  for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i]!.open - seen[i - 1]!.open)).toBeLessThan(0.1);
  f.jettison();
  f.step({ dt: 2, brake: 1, gear: true, mains: true, three: true, speed: 30 });
  expect(f.trail!.away).toBeGreaterThan(10);
  f.step({ dt: 3, brake: 1, gear: true, mains: true, three: true, speed: 30 });
  expect(f.trail).toBeNull();
});

test("a glider: full throttle on its approach goes round nothing; ⇧X gives the glide to its landing guidance, never a hover (29 Dec 2026)", () => {
  const { c, fly, msgs } = glideFrom({ ...ON_FINAL, alongKm: -9, hKm: 2.6, speed: 160 }, "shuttle");
  fly(1);
  expect(c.pilot.auto).toBe("entry");
  expect(c.goAround()).toBe(true);
  expect(msgs.at(-1)).toMatch(/^No go-around: the Shuttle glides/);
  expect(c.entryRun!.ga).toBeFalsy();
  c.pilot.setAuto("entry");
  expect(c.pilot.auto).toBe("none");
  expect(dapAuto(c)).toBe(!!c.entryRun);
  expect(c.recoverStart()).toMatch(/landing guidance takes the glide/);
  expect(c.pilot.auto as string).toBe("entry");
  fly(5);
  expect(c.pilot.auto as string).toBe("entry");
  expect(dapAuto(c)).toBe(true);
  // (the witness: the Ranger, its engines alive, goes round)
  const r = glideFrom({ ...ON_FINAL, alongKm: -9, hKm: 2.6, speed: 160 }, "ranger");
  r.fly(1);
  expect(r.c.goAround()).toBe(true);
  expect(r.c.entryRun!.ga).toBeTruthy();
});

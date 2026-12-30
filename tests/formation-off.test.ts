import { afterEach, expect, test } from "bun:test";
import type { FormState } from "../src/controller/formation";
import { resetFlights } from "./helpers/flight";
import { teardownWorld, WORLDS } from "./verify/flight-world";

// The formation let go (controller/formation.ts formOff), seen from the pilot's seat: what it had set given back, the holds left on what the
// jet flies now. (30 Dec 2026: the mutation bench's rooms domain, which looked at the room's formation alone.)

afterEach(() => resetFlights());

const formed = () => {
  const run = WORLDS.find((w) => w.id === "air-B")!.setup();
  const { c } = run;
  const said: string[] = [];
  c.onPilotMessage = (m) => void said.push(m);
  run.fly(0.5);
  const F: FormState = { slot: 3, name: "Bob", at: {} as never, lead: () => null, since: 0, armed: true, last: null };
  return { run, c, said, F };
};

test("let go: its afterburner out, its holds on the height and the speed flown now, its name off the display; said when there is a why", () => {
  const { run, c, said, F } = formed();
  try {
    c.form = F;
    Object.assign(c.jetModes, { alt: 9000, spd: 400, ab: true, form: "Bob", formDist: 12 });
    const f = c.jetFigures()!;
    c.formOff("Bob is gone");
    expect(c.form).toBeNull();
    expect(c.jetModes).toMatchObject({ ab: false, alt: Math.round(f.h / 10) * 10, spd: Math.round(f.V) });
    expect([c.jetModes.form, c.jetModes.formDist, said]).toEqual([undefined, undefined, ["Bob is gone"]]);
  } finally {
    teardownWorld(run);
  }
});

test("holds that were none stay none; the air brake it had put out comes in, the pilot's own stays", () => {
  const { run, c, said, F } = formed();
  try {
    c.form = { ...F, braked: true };
    Object.assign(c.jetModes, { alt: null, spd: null });
    c.airBrake = 0.6;
    c.formOff();
    expect([c.jetModes.alt, c.jetModes.spd, c.airBrake, said]).toEqual([null, null, 0, []]);
    c.form = { ...F };
    c.airBrake = 0.6;
    c.formOff();
    expect(c.airBrake).toBe(0.6);
  } finally {
    teardownWorld(run);
  }
});

test("no formation: nothing touched, nothing said", () => {
  const { run, c, said } = formed();
  try {
    c.form = null;
    Object.assign(c.jetModes, { alt: 9000, spd: 400, ab: true });
    c.formOff("nobody");
    expect(c.jetModes).toMatchObject({ alt: 9000, spd: 400, ab: true });
    expect(said).toEqual([]);
  } finally {
    teardownWorld(run);
  }
});

import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { heliApi } from "../../src/heli/api";
import { droneApi } from "../../src/drone/api";
import { DRONE_COURSES } from "../../src/drone/courses";
import { PARTS } from "../../src/crew/craft";
import { consoleOf, type PartId } from "../../src/crew/craft-table";
import type { CraftPart } from "../../src/crew/craft/host";
import { panelOf } from "../../src/crew/panel";
import { profileOf } from "../../src/crew/profile";
import { fleet } from "../../src/fleet";
import { ourGroundPose } from "../../src/game/place";
import { ACTS, type CrewAck, readCrewCmd } from "../../src/net/crewcmd";
import type { InstrumentSnapshot } from "../../src/net/instruments";
import { setGroundRelief } from "../../src/system/our-surface";
import { crewFamilies } from "../../src/ui/crew-feed";
import { RUN } from "../../src/ui/crew-exec";
import { crewHeli, HELI_RUN } from "../../src/ui/crew-exec-heli";
import { crewDrone } from "../../src/ui/crew-exec-local";
import { crewShuttle } from "../../src/ui/crew-exec-shuttle";
import { console_, sent } from "../helpers/crew-console";
import { buttonsOf, type Pressed } from "../helpers/crew-panel";
import { launched } from "../helpers/climb";
import { flight, HELD, resetFlights, type Run } from "../helpers/flight";
import { shuttleByHubble } from "../helpers/hubble";
import { advanceFrameClock } from "../../src/frameclock";
import { type ExploreAction, type ExploreSpec, exploreAsync } from "./explorer";

// Every button of every craft's own panels (docs/PLAN-CREW-TOUS-APPAREILS.md L6), pressed on the REAL code: the console's parts
// (src/crew/craft/: a helicopter's, the Shuttle's, a drone's, a pilot's on foot, the exercises') build their panels, each button's order goes
// to the real executor and the real tools on the real controller, the snapshot it leaves is read back as the console reads it. The buttons
// are not listed here: they are those the panels build — one added is explored by itself. Judged:
//   CREW-7:NO-DEAD-BUTTON  the order is in the catalogue, its arguments taken, its family open on this craft;
//   CREW-8:OK-IS-LIT       « ✓ » and a button with a light: the light is on, read from what the pilot sends;
//   CREW-9:SAME-CRAFT      no order changes the pilot's craft;
//   CREW-10:REFUSED-SAID   a refusal says why, in both languages' reach (some words, no code);
//   CREW-11:SOUND          what is sent is under the room's size, its console the craft's own, its views drawn without a figure that is none.
// Not covered here: an aeroplane's and a spacecraft's panels, built by src/crew/main.ts in its page (crew-explore.test.ts gives their
// orders; the e2e crew-* press them), the selectors turned (tests/crew-heli.test.ts).

const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 1);
setDefaultTimeout(300_000);
interface W {
  c: Run["c"];
  fly(s: number): void;
  order: ReturnType<typeof console_>["order"];
  ack: CrewAck | null;
  /** the last button was there to press */
  pressed: boolean;
  buttons: Map<string, Pressed>;
  snap: InstrumentSnapshot;
}
interface Scene {
  id: string;
  part: PartId;
  /** presses in a row (1: each button from the scene's start) */
  deep?: number;
  setup(): { c: Run["c"]; fly(s: number): void; host?: Record<string, unknown> };
}
const EDW = [34.905, -117.884] as const;
const ground = () => {
  setGroundRelief("earth", () => 702);
  const run = flight(ourGroundPose("earth", ...EDW, 0), false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  return run;
};
const heli = (id: "h145" | "ec130", up: boolean) => () => {
  const run = ground();
  const api = heliApi(run.c);
  api.fly(id);
  run.fly(1);
  if (up) {
    api.takeoff?.();
    run.fly(14);
  }
  return { ...run, host: { heli: api } };
};
const drone = (preset?: "photo-250", then?: (api: ReturnType<typeof droneApi>) => void) => () => {
  const run = ground();
  if (preset) run.c.s.dronePreset = preset;
  const api = droneApi(run.c);
  api.fly();
  run.fly(5.5);
  then?.(api);
  run.fly(1);
  return { ...run, host: { drone: api } };
};
const paced = (s: number, step: (dt: number) => void) => {
  for (let i = 0; i < Math.round(s * 30); i++) step(1 / 30);
};
const SCENES: readonly Scene[] = [
  { id: "h145-ground", part: "heli", setup: heli("h145", false) },
  { id: "h145-hover", part: "heli", setup: heli("h145", true) },
  { id: "ec130-ground", part: "heli", setup: heli("ec130", false) },
  {
    id: "shuttle-hubble",
    part: "shuttle",
    setup: () => {
      const { c, step } = shuttleByHubble();
      return { c, fly: (s) => paced(s, step) };
    },
  },
  {
    id: "shuttle-pad",
    part: "shuttle",
    setup: () => {
      const run = launched();
      const step = (dt: number) => {
        advanceFrameClock(1000 * dt);
        run.fly(dt);
        run.c.padStep(dt);
        run.c.ascentLoose(dt);
      };
      return { ...run, fly: (s) => paced(s, step) };
    },
  },
  { id: "drone-fpv", deep: 2, part: "drone", setup: drone() },
  { id: "drone-photo", deep: 2, part: "drone", setup: drone("photo-250") },
  { id: "drone-race", deep: 2, part: "drone", setup: drone(undefined, (d) => void d.race(DRONE_COURSES[0]!.id)) },
  { id: "drone-lesson", deep: 2, part: "drone", setup: drone(undefined, (d) => void d.lesson("hover")) },
];
const parts = new Map<PartId, CraftPart>();
for (const p of Object.keys(PARTS) as PartId[]) parts.set(p, (await PARTS[p]()).part);
const tell = (c: Run["c"]) => (what: string) =>
  what === "heli" ? crewHeli(c) : what === "shuttle" ? crewShuttle(c) : what === "drone" ? crewDrone(c) : null;
const viewsOf = (s: InstrumentSnapshot) => consoleOf(s.craft?.id)!.own ?? [];
const buttons = (S: Scene, w: { c: Run["c"]; snap: InstrumentSnapshot }) =>
  buttonsOf(parts.get(S.part)!, viewsOf(w.snap), () => w.snap, tell(w.c));

/** the world of a scene: its craft, its console's executor, its buttons */
async function world(S: Scene): Promise<W> {
  const run = S.setup();
  // (its systems at work: the flight engineer's first round done)
  run.fly(1);
  const k = console_(run.c, run.host ?? {}, { patience: 0, rush: true });
  const w: W = { c: run.c, fly: run.fly, order: k.order, ack: null, pressed: false, buttons: new Map(), snap: sent(run.c) };
  for (const b of buttons(S, w)) w.buttons.set(b.id, b);
  return w;
}
/** the orders answered « ✓ » and refused, by scene: a scene that only refuses proves nothing */
const said = { ok: new Set<string>(), no: new Map<string, string>() };
/** what one button's order must leave (mutants: the witnesses') */
type Judge = { dead?: (b: Pressed, c: Run["c"]) => string | null };
const deadOf = (b: Pressed, c: Run["c"]): string | null => {
  const r = readCrewCmd({ v: 1, id: "a", to: 0, act: b.act, args: b.args });
  if (!r.ok) return `not taken: ${r.error}`;
  const fam = ACTS[b.act].fam;
  return crewFamilies(c).includes(fam) ? null : `its family « ${fam} » closed on this craft`;
};
/** what an order moves takes its time (a door slides, a tower turns): its light looked for once more after this long [s] */
const MOVES = 4;

function spec(S: Scene, ids: readonly string[], J: Judge = {}): Omit<ExploreSpec<W>, "depth"> {
  const craft = { was: "" };
  return {
    setup: () => world(S),
    teardown: () => {
      setGroundRelief("earth", null);
      resetFlights();
    },
    actions: ids.map(
      (id): ExploreAction<W> => ({
        id,
        run: async (w) => {
          const b = w.buttons.get(id);
          w.ack = null;
          w.pressed = false;
          craft.was = fleet.active;
          // (a finger presses what is shown now: a button hidden since is out of its reach)
          if (!b || !buttons(S, w).some((x) => x.id === id)) return;
          w.pressed = true;
          w.ack = await w.order(b.act, b.args);
          if (w.ack?.ok) said.ok.add(id);
          else said.no.set(id, w.ack?.msg ?? "");
        },
      }),
    ),
    key: (w) =>
      `${fleet.active}|${[...w.buttons.values()].map((b) => (b.on ? (b.on() ? "1" : "0") : "")).join("")}|${w.snap.exo?.id ?? ""}`,
    held: HELD,
    settle: (w) => {
      w.fly(0.1);
      w.snap = sent(w.c);
    },
    check: (w, action) => {
      const out: { id: string; why: string }[] = [];
      const say = (id: string, why: string) => out.push({ id, why });
      const id = action.replace(/:settled$/, "");
      const b = w.buttons.get(id);
      if (!b || (!w.ack && !w.pressed)) return out;
      if (!action.endsWith(":settled")) {
        const dead = (J.dead ?? deadOf)(b, w.c);
        if (dead) say("CREW-7:NO-DEAD-BUTTON", dead);
        if (fleet.active !== craft.was) say("CREW-9:SAME-CRAFT", `${craft.was} → ${fleet.active}`);
        if (!w.ack) say("CREW-10:REFUSED-SAID", "no answer");
        else if (!w.ack.ok && (w.ack.msg.length < 6 || /undefined|NaN|\bError\b/.test(w.ack.msg)))
          say("CREW-10:REFUSED-SAID", `« ${w.ack.msg} »`);
        return out;
      }
      const s = w.snap;
      const ok = w.ack?.ok;
      if (ok && b.on && !b.on()) {
        w.fly(MOVES);
        w.snap = sent(w.c);
      }
      if (ok && b.on && !b.on()) say("CREW-8:OK-IS-LIT", `answered ✓ (« ${w.ack!.msg} »), its light off`);
      if (profileOf(s) !== consoleOf(fleet.active)!.profile) say("CREW-11:SOUND", `the console of a ${profileOf(s)} for ${fleet.active}`);
      for (const v of consoleOf(fleet.active)!.own ?? [])
        if (panelOf(profileOf(s), v, s) !== "craft") say("CREW-11:SOUND", `${v}: another craft's panel`);
      return out;
    },
  };
}
const E = { states: 0, transitions: 0 };
const ok = (r: Awaited<ReturnType<typeof exploreAsync>>) => {
  E.states += r.states;
  E.transitions += r.transitions;
  expect(r.thrown.slice(0, 5)).toEqual([]);
  expect([...new Set(r.counterexamples.map((c) => `${c.invariant} ${c.path.join(" → ")} — ${c.why}`))].slice(0, 30)).toEqual([]);
};
afterAll(() => console.log(`  crew-craft-explore: ${E.states} states, ${E.transitions} buttons pressed`));

describe("every button of every craft's own panels, pressed", () => {
  for (const S of SCENES)
    test(`${S.id}: each order known, open, answered; ✓ lights it; the craft kept`, async () => {
      const w = await world(S);
      const ids = [...w.buttons.keys()];
      setGroundRelief("earth", null);
      resetFlights();
      expect(ids.length).toBeGreaterThan(10);
      said.ok.clear();
      said.no.clear();
      const r = await exploreAsync({ ...spec(S, ids), depth: Math.max(DEPTH, S.deep ?? 1) });
      console.log(`  ${S.id}: ${ids.length} buttons, ${said.ok.size} done`);
      if (process.env.EXPLORE_SAID) for (const [id, msg] of said.no) console.log(`    refused ${id}: ${msg}`);
      ok(r);
      // (most do what they say in the state they are drawn in)
      expect(said.ok.size).toBeGreaterThan(ids.length * 0.75);
    });
});

describe("the witnesses: each defect put in, seen", () => {
  const H = SCENES[0]!;
  const FEW = ['heli.light {"on":true}', 'heli.guard {"on":false}', 'heli.mode {"mode":"att"}'];
  const broken = async (J: Judge, what: string, ids: readonly string[] = FEW) => {
    const r = await exploreAsync({ ...spec(H, ids, J), depth: 1 });
    expect([...new Set(r.counterexamples.map((c) => c.invariant))]).toEqual([what]);
  };
  test("negative: these three, nothing put in — no word", async () => ok(await exploreAsync({ ...spec(H, FEW), depth: 2 })));
  test("CREW-7: the helicopter's family forgotten on it — every one of its buttons dead", () =>
    broken({ dead: (b, c) => (ACTS[b.act].fam === "heli" ? "closed" : deadOf(b, c)) }, "CREW-7:NO-DEAD-BUTTON"));
  test("CREW-8: an order that does nothing answered « ✓ » — its light off", async () => {
    const run = HELI_RUN["heli.light"];
    try {
      HELI_RUN["heli.light"] = RUN["heli.light"] = () => "✓";
      const r = await exploreAsync({ ...spec(H, FEW.slice(0, 1)), depth: 1 });
      expect(r.counterexamples.map((c) => c.invariant)).toEqual(["CREW-8:OK-IS-LIT"]);
    } finally {
      HELI_RUN["heli.light"] = RUN["heli.light"] = run;
    }
  });
  test("CREW-9: an order that changes the craft", async () => {
    const run = HELI_RUN["heli.light"];
    try {
      HELI_RUN["heli.light"] = RUN["heli.light"] = () => ((fleet.active = "f35"), "✓");
      const r = await exploreAsync({ ...spec(H, FEW.slice(0, 1)), depth: 1 });
      expect(r.counterexamples.map((c) => c.invariant)).toContain("CREW-9:SAME-CRAFT");
    } finally {
      HELI_RUN["heli.light"] = RUN["heli.light"] = run;
    }
  });
  test("CREW-10: a refusal without a word", async () => {
    const run = HELI_RUN["heli.light"];
    try {
      HELI_RUN["heli.light"] = RUN["heli.light"] = () => ({ ok: false, note: "" });
      const r = await exploreAsync({ ...spec(H, FEW.slice(0, 1)), depth: 1 });
      expect(r.counterexamples.map((c) => c.invariant)).toEqual(["CREW-10:REFUSED-SAID"]);
    } finally {
      HELI_RUN["heli.light"] = RUN["heli.light"] = run;
    }
  });
});

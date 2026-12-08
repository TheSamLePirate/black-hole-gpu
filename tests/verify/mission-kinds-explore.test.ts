import { describe, expect, test } from "bun:test";
import { type MissionRun, type MissionSpec, type MissionWorld, missionStep, newRun, type Out } from "../../src/game/mission";
import { type ExploreAction, explore } from "./explorer";

// The missions' engine, its other objective kinds (docs/PLAN-VERIFICATION-REELLE.md V7, after mission-explore.test.ts): the REAL
// missionStep driven through a display, a low route, a formation held, an eclipse's totality and a carrier qualification — the
// school's, the challenges' and the air shows' — and its triggers on a zone entered and a unit near. The world changes in no time
// (our place, low or high, the wingmen in their places or not, the Sun hidden or not, a qualification's grade); time passes by
// waits of 1 and 10 s. Each kind judged by a model of the world written from its text (game/mission.ts's declarations), not from
// the code:
//   KIND-1  route: done once its two gates are flown in order, each low (under 300 m), « 1/2 » said at the first;
//   KIND-2  formation: done once two wingmen have held their places 10 s without a break;
//   KIND-3  eclipse: done once 10 s in all were flown in the totality (the Sun hidden whole);
//   KIND-4  show: a pass counted as we leave the zone, low, more than a second in it, the wingmen in place all through — said
//           « k/2 » —, done at two;
//   KIND-5  qual: done when the day qualification is passed, failed — and the mission with it — when it is not; another
//           qualification's result changes nothing;
//   KIND-6  the triggers: « entering A » said once, when we first enter A; « the ship is close » once, when we first come within
//           3 km of it;
// and the engine's own (mission-explore's MSN-1, 2, 4): an ended mission frozen, done and failed final, each done said once.

const Z = (lat: number, lon: number, radius = 2000) => ({ lat, lon, radius });
const HERE = Z(43.1, 6.1);
const A = Z(43.2, 6.1);
const FIELD = Z(43.3, 6.1);

const SPEC: MissionSpec = {
  v: 1,
  id: "vfy-kinds",
  title: "VFY",
  brief: "",
  start: { lat: HERE.lat, lon: HERE.lon, alt: 1000, hdg: 0, speed: 200 },
  units: [],
  objectives: [
    { id: "route", text: "route", kind: "route", gates: [A, FIELD], below: 300 },
    { id: "form", text: "form", kind: "formation", wingmen: 2, seconds: 10 },
    { id: "ecl", text: "eclipse", kind: "eclipse", seconds: 10 },
    { id: "show", text: "show", kind: "show", at: HERE, below: 200, passes: 2, wingmen: 2 },
    { id: "qual", text: "qual", kind: "qual", qual: "day" },
  ],
  triggers: [
    { id: "enterA", when: { enter: A }, do: [{ say: "entering A" }] },
    { id: "ship", when: { near: { unit: "ship", within: 3000 } }, do: [{ say: "the ship is close" }] },
  ],
} as MissionSpec;

type Pos = "here" | "A" | "field";
const AT = { here: HERE, A, field: FIELD };

interface W {
  R: MissionRun;
  world: MissionWorld;
  pos: Pos;
  agl: number;
  wing: number;
  sun: boolean;
  qual: { qual: "day" | "night"; qualified: boolean; gpa: number } | null;
  outs: Out[][];
  /** the model, from the kinds' texts: gates flown, formation held [s], totality [s], the pass under way, passes counted;
   *  the zone A entered, the ship come near */
  m: {
    gates: number;
    form: number;
    ecl: number;
    inSince: number | null;
    spoiled: boolean;
    passes: number;
    enteredA: boolean;
    near: boolean;
  };
}

function setup(): W {
  const w = {
    R: newRun(SPEC),
    pos: "here",
    agl: 1000,
    wing: 0,
    sun: false,
    qual: null,
    outs: [],
    m: { gates: 0, form: 0, ecl: 0, inSince: null, spoiled: false, passes: 0, enteredA: false, near: false },
  } as unknown as W;
  w.world = {
    get own() {
      return { ...AT[w.pos], alt: w.agl, agl: w.agl, landed: false, lost: false };
    },
    unit: (id: string) => (id === "ship" ? { ...FIELD, alt: 0, alive: true } : null),
    onCarrier: null,
    get wingmenInPlace() {
      return w.wing;
    },
    get qual() {
      return w.qual;
    },
    get sunHidden() {
      return w.sun ? 1 : 0;
    },
  } as MissionWorld;
  return w;
}

let STEP: typeof missionStep = missionStep;
/** A frame: the model moved by the world as it is, then the real step (its time first, as missionStep's own). */
function step(w: W, dt = 0) {
  const m = w.m;
  const t = w.R.t + dt;
  const low = (below: number) => w.agl < below;
  const gate = [A, FIELD][m.gates];
  if (gate && AT[w.pos] === gate && low(300)) m.gates++;
  m.form = w.wing >= 2 ? m.form + dt : 0;
  if (w.sun) m.ecl += dt;
  if (w.pos === "here" && low(200)) {
    m.inSince ??= t;
    if (w.wing < 2) m.spoiled = true;
  } else if (m.inSince !== null) {
    if (!m.spoiled && t - m.inSince > 1) m.passes++;
    m.inSince = null;
    m.spoiled = false;
  }
  const flying = w.R.status === "flying";
  w.outs.push(STEP(w.R, w.world, dt));
  // (the triggers are judged after the objectives, in a frame that did not end the mission before them — a qualification failed)
  const judged = flying && w.R.status !== "failed";
  if (w.pos === "A") m.enteredA ||= judged;
  if (w.pos === "field") m.near ||= judged;
}

const ACTIONS: ExploreAction<W>[] = [
  ...(["here", "A", "field"] as Pos[]).map((p) => ({ id: `fly:${p}`, run: (w: W) => ((w.pos = p), step(w)) })),
  { id: "low", run: (w) => ((w.agl = 100), step(w)) },
  { id: "high", run: (w) => ((w.agl = 1000), step(w)) },
  { id: "wing:2", run: (w) => ((w.wing = 2), step(w)) },
  { id: "wing:0", run: (w) => ((w.wing = 0), step(w)) },
  { id: "sun:hidden", run: (w) => ((w.sun = true), step(w)) },
  { id: "sun:out", run: (w) => ((w.sun = false), step(w)) },
  { id: "qual:pass", run: (w) => ((w.qual = { qual: "day", qualified: true, gpa: 3.5 }), step(w)) },
  { id: "qual:fail", run: (w) => ((w.qual = { qual: "day", qualified: false, gpa: 1.9 }), step(w)) },
  { id: "qual:night", run: (w) => ((w.qual = { qual: "night", qualified: false, gpa: 1.2 }), step(w)) },
  { id: "wait:1", run: (w) => step(w, 1) },
  { id: "wait:10", run: (w) => step(w, 10) },
];

interface Before {
  status: MissionRun["status"];
  state: Record<string, string>;
  t: number;
}

function check(w: W, step: string, b?: unknown): { id: string; why: string }[] {
  if (step.endsWith(":settled")) return [];
  const v: { id: string; why: string }[] = [];
  const R = w.R;
  const m = w.m;
  const bf = b as Before | undefined;
  const out = w.outs.at(-1) ?? [];
  const all = w.outs.flat();
  const became = (id: string, s: string) => !!bf && bf.state[id] !== s && R.state[id] === s;
  if (bf) {
    if (bf.status !== "flying" && (R.t !== bf.t || JSON.stringify(R.state) !== JSON.stringify(bf.state) || out.length))
      v.push({ id: "MSN-1:ENDED-FROZEN", why: `${bf.status}, then ${step}` });
    for (const o of SPEC.objectives) {
      const was = bf.state[o.id];
      if ((was === "done" || was === "failed") && R.state[o.id] !== was)
        v.push({ id: "MSN-2:SETTLED-STAYS", why: `${o.id}: ${was} → ${R.state[o.id]}` });
      const said = out.filter((x) => "done" in x && x.done === o.id).length;
      if (became(o.id, "done") !== (said === 1) || said > 1) v.push({ id: "MSN-4:DONE-ONCE", why: `${o.id} said done ${said}×` });
    }
  }
  // KIND-1..5: done ⇔ met (the model), failed ⇔ its cause
  const met: Record<string, boolean> = {
    route: m.gates >= 2,
    form: m.form >= 10,
    ecl: m.ecl >= 10,
    show: m.passes >= 2,
    qual: w.qual?.qual === "day" && w.qual.qualified,
  };
  const KIND: Record<string, string> = { route: "KIND-1", form: "KIND-2", ecl: "KIND-3", show: "KIND-4", qual: "KIND-5" };
  if (bf)
    for (const o of SPEC.objectives) {
      const id = `${KIND[o.id]}:${o.id.toUpperCase()}`;
      if (became(o.id, "done") && !met[o.id]) v.push({ id, why: `done, not met (${JSON.stringify(m)})` });
      if (R.status === "flying" && R.state[o.id] === "active" && met[o.id]) v.push({ id, why: `met, still active (${JSON.stringify(m)})` });
    }
  const qualFailed = w.qual?.qual === "day" && !w.qual.qualified;
  if (became("qual", "failed") !== (qualFailed && bf?.state.qual === "active"))
    v.push({ id: "KIND-5:QUAL", why: `qual ${bf?.state.qual} → ${R.state.qual}, result ${JSON.stringify(w.qual)}` });
  if ((R.status === "failed") !== (R.state.qual === "failed")) v.push({ id: "KIND-5:QUAL", why: `${R.status}, qual ${R.state.qual}` });
  const needed = SPEC.objectives.every((o) => R.state[o.id] === "done");
  if ((R.status === "won") !== needed) v.push({ id: "MSN-3:WON-IFF", why: `${R.status}, all done ${needed}` });
  // KIND-1, KIND-4: their words; KIND-6: the triggers'
  const n = (text: string) => all.filter((x) => "say" in x && x.say === text).length;
  const logged = (text: string) => R.log.filter((x) => x.text === text).length;
  if (n("route: 1/2") > 1 || (R.status === "flying" && m.gates >= 1 && n("route: 1/2") !== 1) || (m.gates < 1 && n("route: 1/2")))
    v.push({ id: "KIND-1:ROUTE", why: `« route: 1/2 » said ${n("route: 1/2")}× for ${m.gates} gates` });
  // (the last gate is the route done, not a count said)
  if (all.some((x) => "say" in x && /^route: /.test(x.say) && x.say !== "route: 1/2"))
    v.push({ id: "KIND-1:ROUTE", why: "a route count said past the first gate" });
  for (const k of [1, 2]) {
    const text = `show: ${k}/2`;
    const due = m.passes >= k && (R.status === "flying" || R.state.show === "done");
    if (n(text) > 1 || (due && n(text) !== 1) || (m.passes < k && n(text)) || n(text) !== logged(text))
      v.push({ id: "KIND-4:SHOW", why: `« ${text} » said ${n(text)}×, logged ${logged(text)}×, ${m.passes} passes` });
  }

  for (const [text, due] of [
    ["entering A", m.enteredA],
    ["the ship is close", m.near],
  ] as const)
    if (n(text) > 1 || (due && n(text) !== 1) || (!due && n(text)) || n(text) !== logged(text))
      v.push({ id: "KIND-6:TRIGGERS", why: `« ${text} » said ${n(text)}×, due ${due}` });
  return v;
}

const spec = (depth: number) => ({
  setup,
  actions: ACTIONS,
  key: (w: W) =>
    JSON.stringify([
      w.R.status,
      w.R.state,
      w.pos,
      w.agl,
      w.wing,
      w.sun,
      w.qual?.qual,
      w.qual?.qualified,
      {
        ...w.m,
        form: Math.min(w.m.form, 11),
        ecl: Math.min(w.m.ecl, 11),
        inSince: w.m.inSince === null ? null : Math.min(w.R.t - w.m.inSince, 2),
      },
      // (the engine's own memory too — its counts and times since: two paths with one model but another engine state are two
      // states; V7's bench showed a stale « since » merged away)
      w.R.apart,
      Object.fromEntries(Object.entries(w.R.since).map(([k, t]) => [k, Math.min(w.R.t - t, 2)])),
      [...w.R.fired].sort(),
    ]),
  before: (w: W): Before => ({ status: w.R.status, state: { ...w.R.state }, t: w.R.t }),
  check,
  settle: () => {},
  depth,
});

describe("the missions' other objective kinds, explored on the real missionStep", () => {
  test("route, formation, eclipse, show, qualification and the zone and near triggers: done ⇔ met, said once", () => {
    const depth = Number(process.env.EXPLORE_DEPTH ?? 7); // (two show passes take 7 actions)
    const r = explore(spec(depth));
    console.log(`  depth ${depth}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    const seen = new Map<string, string>();
    for (const c of r.counterexamples) if (!seen.has(c.invariant)) seen.set(c.invariant, `${c.why} — ${c.path.join(" → ")}`);
    for (const [k, x] of seen) console.log(`  ✗ ${k}: ${x}`);
    expect(r.thrown).toEqual([]);
    expect([...seen.keys()]).toEqual([]);
    const done = new Set(
      [...r.reached.keys()].flatMap((k) =>
        Object.entries(JSON.parse(k)[1] as Record<string, string>)
          .filter(([, s]) => s === "done")
          .map(([id]) => id),
      ),
    );
    expect([...done].sort()).toEqual(["ecl", "form", "qual", "route", "show"]);
  }, 120_000);

  const caught = (broken: typeof missionStep) => {
    STEP = broken;
    try {
      return new Set(explore(spec(4)).counterexamples.map((c) => c.invariant.split(":")[0]));
    } finally {
      STEP = missionStep;
    }
  };

  test("positive witness: a formation that forgets a break, a show that counts a spoiled pass, a trigger said twice are caught", () => {
    // (the wingmen out of place never seen: the formation's time not reset)
    const noBreak: typeof missionStep = (R, W, dt) =>
      missionStep(R, { ...W, own: W.own, unit: W.unit, wingmenInPlace: 2, qual: W.qual, sunHidden: W.sunHidden }, dt);
    const v = caught(noBreak);
    expect(v).toContain("KIND-2");
    expect(v).toContain("KIND-4");
    // (the zone's trigger fired again: its id forgotten once fired)
    const again: typeof missionStep = (R, W, dt) => {
      const out = missionStep(R, W, dt);
      R.fired.delete("enterA");
      return out;
    };
    expect(caught(again)).toContain("KIND-6");
  }, 120_000);

  test("negative witness (A/A): two explorations of the real step agree and find nothing", () => {
    const a = explore(spec(4));
    const b = explore(spec(4));
    expect([a.states, a.transitions, a.counterexamples.length]).toEqual([b.states, b.transitions, 0]);
  }, 120_000);
});

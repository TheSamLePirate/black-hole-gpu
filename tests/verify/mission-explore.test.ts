import { describe, expect, test } from "bun:test";
import { type MissionRun, type MissionSpec, type MissionWorld, missionStep, newRun, type Out } from "../../src/game/mission";
import { type ExploreAction, explore } from "./explorer";

// The missions' engine over the REAL code (docs/PLAN-VERIFICATION-REELLE.md V7): game/mission.ts missionStep — what every
// mission, the war's, the school's, the challenges' and the network's run each frame — driven through every sequence of what
// the world does to a depth: our craft in a zone or out, landed or not, lost; a unit killed; the escorted aircraft arriving;
// time passing (10 s, 30 s; the world's own changes take no time). Its objectives — reach, destroy and identify after it, an
// escort, a protection the mission needs, a landing after the destruction — and its triggers (a time, an objective done: a
// word, a win), its time limit. The invariants a player relies on:
//   MSN-1  an ended mission (won or failed) changes no more — its states, its time, its output frozen;
//   MSN-2  an objective done or failed stays so; an objective `after` another is not active before it is done;
//   MSN-3  won ⇔ every needed objective done or a trigger's win; failed ⇒ a reason said;
//   MSN-4  each objective done once, said once (`{ done }` out exactly when it becomes done), its time noted;
//   MSN-5  done ⇔ met, judged from the world (an oracle per kind written from the mission's text, not from the code);
//   MSN-6  an objective fails ⇔ its cause (the unit lost; the escort left farther than its distance more than 30 s); the
//          mission fails ⇔ its own (the aircraft lost, the time limit passed, a needed objective failed, a trigger's fail);
//   MSN-7  what the mission says is what happened: `{ fail }`, `{ win }` when it ends and last; `{ failedObj }` when an objective
//          fails; each trigger once, when its condition first holds, its words in the log.

const Z = (lat: number, lon: number, radius = 2000) => ({ lat, lon, radius });
const HERE = { lat: 43.1, lon: 6.1 };
const ZONE_A = Z(43.2, 6.1); // (11 km north: farther than the escort's 5 km)
const FIELD = Z(43.3, 6.1);
const LIMIT = 60;

const SPEC: MissionSpec = {
  v: 1,
  id: "vfy-mission",
  title: "VFY",
  brief: "",
  start: { ...HERE, alt: 1000, hdg: 0, speed: 200 },
  units: [],
  objectives: [
    { id: "reach", text: "reach A", kind: "reach", at: ZONE_A },
    { id: "kill", text: "destroy the SAM", kind: "destroy", units: ["sam"], after: "reach" },
    { id: "id", text: "identify the bogey", kind: "identify", unit: "bogey", within: 3000, optional: true, after: "reach" },
    { id: "escort", text: "escort the VIP to the field", kind: "escort", unit: "vip", until: FIELD, within: 5000, optional: true },
    { id: "protect", text: "protect the ship 20 s", kind: "protect", unit: "ship", seconds: 20 },
    { id: "land", text: "land at the field", kind: "land", at: FIELD, after: "kill" },
  ],
  triggers: [
    { id: "half", when: { time: 30 }, do: [{ say: "half time" }] },
    { id: "news", when: { done: "reach" }, do: [{ say: "the SAM is up" }] },
    { id: "seen", when: { done: "id" }, do: [{ say: "the bogey calls its base" }, { fail: "seen by the bogey" }] },
    { id: "vip", when: { done: "escort" }, do: [{ win: true }] },
  ],
  limit: LIMIT,
} as MissionSpec;

/** The triggers' words and when each must have been said (the mission still flying past its condition). */
const SAYS: { text: string; due: (w: W) => boolean }[] = [
  { text: "half time", due: (w) => w.R.t >= 30 },
  { text: "the SAM is up", due: (w) => w.R.state.reach === "done" },
  { text: "the bogey calls its base", due: (w) => w.R.state.id === "done" },
];

interface W {
  R: MissionRun;
  world: MissionWorld;
  pos: "here" | "A" | "field";
  landed: boolean;
  lost: boolean;
  alive: Record<string, boolean>;
  vipAt: "here" | "field";
  /** how long we have been farther than 5 km from the escorted aircraft (its places: 11 km apart or more) [s] */
  apart: number;
  outs: Out[][];
}

const at = { here: HERE, A: ZONE_A, field: FIELD };

function setup(): W {
  const w = {
    R: newRun(SPEC),
    pos: "here",
    landed: false,
    lost: false,
    alive: { sam: true, bogey: true, vip: true, ship: true },
    vipAt: "here",
    apart: 0,
    outs: [],
  } as unknown as W;
  w.world = {
    get own() {
      return { ...at[w.pos], alt: w.landed ? 0 : 1000, landed: w.landed, lost: w.lost };
    },
    unit: (id: string) => {
      if (!(id in w.alive)) return null;
      // (the bogey where we started: identified on the way back — after A —, not where we land)
      const p = id === "vip" ? at[w.vipAt] : HERE;
      return { ...p, alt: id === "bogey" ? (w.landed ? 0 : 1000) : 1000, alive: w.alive[id]! };
    },
    onCarrier: null,
  } as MissionWorld;
  return w;
}

/** A frame of the mission after each change of the world (the game runs one per frame). */
let STEP: typeof missionStep = missionStep;
const step = (w: W, dt = 0) => {
  w.apart = w.alive.vip && w.pos !== w.vipAt ? w.apart + dt : 0;
  w.outs.push(STEP(w.R, w.world, dt));
};

const ACTIONS: ExploreAction<W>[] = [
  { id: "fly:A", run: (w) => ((w.pos = "A"), (w.landed = false), step(w)) },
  { id: "fly:field", run: (w) => ((w.pos = "field"), (w.landed = false), step(w)) },
  { id: "fly:here", run: (w) => ((w.pos = "here"), (w.landed = false), step(w)) },
  { id: "land", run: (w) => ((w.landed = true), step(w)) },
  { id: "kill:sam", run: (w) => ((w.alive.sam = false), step(w)) },
  { id: "kill:bogey", run: (w) => ((w.alive.bogey = false), step(w)) },
  { id: "kill:vip", run: (w) => ((w.alive.vip = false), step(w)) },
  { id: "kill:ship", run: (w) => ((w.alive.ship = false), step(w)) },
  { id: "vip:field", run: (w) => ((w.vipAt = "field"), step(w)) },
  { id: "wait:10", run: (w) => step(w, 10) },
  { id: "wait:30", run: (w) => step(w, 30) },
  { id: "lost", run: (w) => ((w.lost = true), step(w)) },
  // (two things in one frame: the ship hit as we reach A — an objective done and a needed one failed together)
  { id: "strike", run: (w) => ((w.pos = "A"), (w.landed = false), (w.alive.ship = false), step(w)) },
];

interface Before {
  status: MissionRun["status"];
  state: Record<string, string>;
  t: number;
}

type V = { id: string; why: string };

function check(w: W, step: string, b?: unknown): V[] {
  if (step.endsWith(":settled")) return [];
  const v: V[] = [];
  const R = w.R;
  const bf = b as Before | undefined;
  const out = w.outs.at(-1) ?? [];
  const all = w.outs.flat();
  const became = (id: string, s: string) => !!bf && bf.state[id] !== s && R.state[id] === s;
  if (bf) {
    // MSN-1
    if (bf.status !== "flying" && (R.t !== bf.t || JSON.stringify(R.state) !== JSON.stringify(bf.state) || out.length))
      v.push({ id: "MSN-1:ENDED-FROZEN", why: `${bf.status}, then ${step}: t ${bf.t}→${R.t}, out ${JSON.stringify(out)}` });
    for (const o of SPEC.objectives) {
      const was = bf.state[o.id];
      const now = R.state[o.id];
      // MSN-2
      if ((was === "done" || was === "failed") && now !== was) v.push({ id: "MSN-2:SETTLED-STAYS", why: `${o.id}: ${was} → ${now}` });
      // MSN-4
      const said = out.filter((x) => "done" in x && x.done === o.id).length;
      if (became(o.id, "done") && (said !== 1 || R.doneAt[o.id] !== R.t))
        v.push({ id: "MSN-4:DONE-ONCE", why: `${o.id} done, said ${said}×, at ${R.doneAt[o.id]} (now ${R.t})` });
      if (!became(o.id, "done") && said) v.push({ id: "MSN-4:DONE-ONCE", why: `${o.id} said done, not becoming done` });
    }
  }
  for (const o of SPEC.objectives)
    if (o.after && R.state[o.id] !== "waiting" && R.state[o.after] !== "done")
      v.push({ id: "MSN-2:AFTER", why: `${o.id} ${R.state[o.id]} before ${o.after} done` });
    else if (o.after && R.status === "flying" && R.state[o.id] === "waiting" && R.state[o.after] === "done")
      v.push({ id: "MSN-2:AFTER", why: `${o.id} still waiting, ${o.after} done` });
  // MSN-3
  const needed = SPEC.objectives.filter((o) => !o.optional);
  const allDone = needed.every((o) => R.state[o.id] === "done");
  const winBy = allDone || R.state.escort === "done";
  if (R.status === "won" && !winBy)
    v.push({ id: "MSN-3:WON-IFF", why: `won with ${needed.filter((o) => R.state[o.id] !== "done").map((o) => o.id)} not done` });
  if (R.status === "flying" && winBy) v.push({ id: "MSN-3:WON-IFF", why: "won by its objectives or a trigger, still flying" });
  if (R.status === "failed" && !R.why) v.push({ id: "MSN-3:WON-IFF", why: "failed without a reason" });
  // MSN-5 — each kind judged from the world
  const cause: Record<string, boolean> = {
    id: !w.alive.bogey,
    escort: !w.alive.vip || w.apart > 30,
    protect: !w.alive.ship,
  };
  const holds: Record<string, boolean> = {
    reach: w.pos === "A",
    kill: !w.alive.sam,
    id: w.alive.bogey! && w.pos === "here",
    escort: w.alive.vip! && w.vipAt === "field",
    protect: w.alive.ship! && R.t >= 20,
    land: w.landed && w.pos === "field",
  };
  if (bf && step !== "lost")
    for (const o of SPEC.objectives) {
      if (became(o.id, "done") && !holds[o.id]) v.push({ id: "MSN-5:DONE-IFF-MET", why: `${o.id} done, not met (${step})` });
      if (R.status === "flying" && R.state[o.id] === "active" && holds[o.id] && !cause[o.id])
        v.push({ id: "MSN-5:DONE-IFF-MET", why: `${o.id} met, still active (${step})` });
    }
  // MSN-6 — the causes, both ways
  if (bf)
    for (const o of SPEC.objectives) {
      if (became(o.id, "failed") && !cause[o.id]) v.push({ id: "MSN-6:FAILED-IFF-CAUSE", why: `${o.id} failed, no cause (${step})` });
      if (R.status === "flying" && R.state[o.id] === "active" && cause[o.id])
        v.push({ id: "MSN-6:FAILED-IFF-CAUSE", why: `${o.id}: its cause, still active (${step}, apart ${w.apart} s)` });
    }
  const ends = w.lost || R.t > LIMIT || R.state.protect === "failed" || R.state.id === "done";
  if (R.status === "failed" && !ends) v.push({ id: "MSN-6:FAILED-IFF-CAUSE", why: `failed « ${R.why} » at ${R.t} s` });
  if (R.status === "flying" && ends)
    v.push({ id: "MSN-6:FAILED-IFF-CAUSE", why: `lost ${w.lost}, ${R.t} s, protect ${R.state.protect}: flying` });
  // MSN-7 — what is said
  if (bf) {
    const ended = (s: string) => bf.status === "flying" && R.status === s;
    const endSaid = out.findIndex((x) => "fail" in x || "win" in x);
    if (out.some((x) => "fail" in x) !== ended("failed") || out.some((x) => "win" in x) !== ended("won"))
      v.push({ id: "MSN-7:SAID-IFF", why: `${bf.status} → ${R.status}, said ${JSON.stringify(out)}` });
    if (endSaid >= 0 && endSaid !== out.length - 1) v.push({ id: "MSN-7:SAID-IFF", why: `said after the end: ${JSON.stringify(out)}` });
    for (const o of SPEC.objectives)
      if (out.some((x) => "failedObj" in x && x.failedObj === o.id) !== became(o.id, "failed"))
        v.push({
          id: "MSN-7:SAID-IFF",
          why: `${o.id}: failedObj said ${out.some((x) => "failedObj" in x)}, ${bf.state[o.id]} → ${R.state[o.id]}`,
        });
  }
  for (const s of SAYS) {
    const n = all.filter((x) => "say" in x && x.say === s.text).length;
    const logged = R.log.filter((x) => x.text === s.text).length;
    if (n > 1 || logged !== n) v.push({ id: "MSN-7:SAID-IFF", why: `« ${s.text} » said ${n}×, logged ${logged}×` });
    if (R.status === "flying" && s.due(w) && n !== 1) v.push({ id: "MSN-7:SAID-IFF", why: `« ${s.text} » due, said ${n}×` });
  }
  return v;
}

const spec = (depth: number) => ({
  setup,
  actions: ACTIONS,
  key: (w: W) =>
    JSON.stringify([w.R.status, w.R.state, w.pos, w.landed, w.alive, w.vipAt, Math.min(w.R.t, LIMIT + 10), Math.min(w.apart, 40), w.lost]),
  before: (w: W): Before => ({ status: w.R.status, state: { ...w.R.state }, t: w.R.t }),
  check,
  settle: () => {},
  depth,
});

describe("the missions' engine, explored on the real missionStep", () => {
  test("ended missions freeze; done ⇔ met; failed ⇔ its cause; won ⇔ the needed done; what is said is what happened", () => {
    const depth = Number(process.env.EXPLORE_DEPTH ?? 5);
    const r = explore(spec(depth));
    console.log(`  depth ${depth}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    const seen = new Map<string, string>();
    for (const c of r.counterexamples) if (!seen.has(c.invariant)) seen.set(c.invariant, `${c.why} — ${c.path.join(" → ")}`);
    for (const [k, x] of seen) console.log(`  ✗ ${k}: ${x}`);
    expect(r.thrown).toEqual([]);
    expect([...seen.keys()]).toEqual([]);
    // (the world reached the ends: a mission won, one failed — else the invariants judged nothing)
    const ends = new Set([...r.reached.keys()].map((k) => JSON.parse(k)[0]));
    expect([...ends].sort()).toEqual(["failed", "flying", "won"]);
  });

  // Positive witnesses (rule 3): the real step wrapped with one defect each — the explorer must find it.
  const caught = (broken: typeof missionStep) => {
    STEP = broken;
    try {
      return new Set(explore(spec(4)).counterexamples.map((c) => c.invariant));
    } finally {
      STEP = missionStep;
    }
  };

  test("positive witness: a step that runs on after the end is caught (MSN-1)", () => {
    const resumes: typeof missionStep = (R, W, dt) => {
      const end = R.status;
      R.status = "flying";
      const out = missionStep(R, W, dt);
      if (R.status === "flying") R.status = end;
      return out;
    };
    expect(caught(resumes)).toContain("MSN-1:ENDED-FROZEN");
  });

  test("positive witness: a step that says an objective done twice, or reopens one, is caught (MSN-4, MSN-2)", () => {
    const twice: typeof missionStep = (R, W, dt) => {
      const out = missionStep(R, W, dt);
      return [...out, ...out.filter((x) => "done" in x)];
    };
    expect(caught(twice)).toContain("MSN-4:DONE-ONCE");
    const reopens: typeof missionStep = (R, W, dt) => {
      const out = missionStep(R, W, dt);
      if (dt === 30 && R.state.reach === "done") R.state.reach = "active"; // (a later frame, the objective already done)
      return out;
    };
    expect(caught(reopens)).toContain("MSN-2:SETTLED-STAYS");
  });

  test("positive witness: a step that wins with an objective left, or forgets a cause, is caught (MSN-3, MSN-6)", () => {
    const early: typeof missionStep = (R, W, dt) => {
      const out = missionStep(R, W, dt);
      if (R.status === "flying" && R.state.reach === "done") R.status = "won";
      return out;
    };
    expect(caught(early)).toContain("MSN-3:WON-IFF");
    const blind: typeof missionStep = (R, W, dt) =>
      missionStep(R, { ...W, own: W.own, unit: (id) => (id === "ship" ? { ...HERE, alt: 1000, alive: true } : W.unit(id)) }, dt);
    expect(caught(blind)).toContain("MSN-6:FAILED-IFF-CAUSE");
  });

  test("negative witness (A/A): two explorations of the real step agree and find nothing", () => {
    const a = explore(spec(4));
    const b = explore(spec(4));
    expect([a.states, a.transitions, a.counterexamples.length]).toEqual([b.states, b.transitions, 0]);
  });
});

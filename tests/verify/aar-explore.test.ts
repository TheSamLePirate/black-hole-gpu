import { describe, expect, test } from "bun:test";
import { AAR, type AarEvent, type AarState, aarNew, aarStep, hoseDir, lightsOf, trailPoint } from "../../src/game/aar";
import { type ExploreAction, explore } from "./explorer";

// The air refuelling's hose over the REAL code (docs/PLAN-VERIFICATION-REELLE.md V7): game/aar.ts aarStep — what the F-35's
// refuelling (controller/aar.ts) and the A320 tanker's wingmen (controller/a320tanker.ts) step each frame — driven by the
// receiver's probe through every sequence of what a pilot does behind the basket, to a depth: hold astern, plug in gently, too
// fast, off-centre, push the hose in, hold the flow, push it to the whip, pull back, slide out sideways, back off far. Each
// action is a few seconds of 50 ms frames, the probe's tip in the tanker's frame (the basket's own wander and bow wave are the
// real ones). The invariants a pilot and the fuel gauge rely on:
//   AAR-1  fuel flows only locked, pushed into the flow range, tanks not full; the given only grows, never past the asked;
//   AAR-2  the lights say it: red ⇔ breakaway, green ⇔ flowing, off ⇔ done; done is final, and only once full;
//   AAR-3  a contact counted ⇔ said ⇔ astern → contact; « flow » said once a contact; a breakaway clears again only backed off;
//   AAR-4  after a breakaway, no contact before cleared again (backed off 15 m, 6 s: « recleared »).
// (A contact without the tanker's « cleared contact » locks, as a real basket would: the clearance is the tanker's call, not
// the coupling's — VOL-AVIONS only promises a new clearance after a breakaway, which AAR-4 holds.)

const DT = 0.05;
const A = hoseDir().map((x) => -x); // forward along the hose, toward the pod
const at = (p: number[], k: number, v: number[] = A) => p.map((x, i) => x + k * v[i]!);
const RIGHT = [1, 0, 0];

interface W {
  s: AarState;
  t: number;
  tip: number[];
  ev: AarEvent[];
  /** every event since the start */
  all: AarEvent[];
  /** the frames' own violations in the last manoeuvre (AAR-5, AAR-6); when the last breakaway began [s] */
  frameV: { id: string; why: string }[];
  breakAt: number;
  /** where the basket was met (the take-up's origin); « flow » said this contact; when the phase last changed, as of the
   *  frame before */
  ref: number[];
  flowSaid: boolean;
  phaseAt: number;
  prevPhaseAt: number;
}

const setup = (): W => {
  const s = aarNew("left", 50);
  return {
    s,
    t: 0,
    tip: at(trailPoint("left"), -20),
    ev: [],
    all: [],
    frameV: [],
    breakAt: -1e9,
    ref: [0, 0, 0],
    flowSaid: false,
    phaseAt: 0,
    prevPhaseAt: 0,
  };
};

let STEP: typeof aarStep = aarStep;

/** Each frame's events against its change of state (AAR-5): an event said ⇔ its transition. */
const SAID: [AarEvent, (a: AarState, b: AarState) => boolean][] = [
  ["contact", (a, b) => a.phase === "astern" && b.phase === "contact"],
  ["breakaway", (a, b) => a.phase === "contact" && b.phase === "breakaway"],
  ["recleared", (a, b) => a.phase === "breakaway" && b.phase === "astern"],
  ["depart", (a, b) => a.phase === "astern" && b.phase === "done"],
  ["cleared", (a, b) => !a.cleared && b.cleared],
  ["full", (a, b) => !a.full && b.full],
  ["flow", (a, b) => !a.flowSaid && b.flowSaid],
];
const MISS: AarEvent[] = ["toofast", "rim", "missed"];
const OUT: AarEvent[] = ["disconnect", "pulledout"];

/** Fly the probe for `secs`: each frame its tip from `to(w, k)` (k: 0 → 1 over the manoeuvre), each frame judged. */
function fly(w: W, secs: number, to: (w: W, k: number) => number[], dt = DT) {
  w.ev = [];
  w.frameV = [];
  const n = Math.round(secs / dt);
  for (let i = 1; i <= n; i++) {
    w.t += dt;
    w.tip = to(w, i / n);
    const a = { ...w.s }; // (the scalars judged: phase, cleared, full, flowSaid, misses, contacts)
    const e = STEP(w.s, w.tip as [number, number, number], w.t, dt);
    const b = w.s;
    w.ev.push(...e);
    w.all.push(...e);
    // AAR-5
    for (const [ev, tr] of SAID)
      if (e.includes(ev) !== tr(a, b))
        w.frameV.push({ id: "AAR-5:SAID-IFF", why: `« ${ev} » ${e.includes(ev) ? "said" : "unsaid"}, ${a.phase} → ${b.phase}` });
    const misses = e.filter((x) => MISS.includes(x)).length;
    if (b.misses - a.misses !== misses) w.frameV.push({ id: "AAR-5:SAID-IFF", why: `misses ${a.misses} → ${b.misses}, said ${misses}` });
    if (e.some((x) => OUT.includes(x)) !== (a.phase === "contact" && b.phase === "astern"))
      w.frameV.push({ id: "AAR-5:SAID-IFF", why: `out ${e.filter((x) => OUT.includes(x))}, ${a.phase} → ${b.phase}` });
    if (b.contacts - a.contacts !== (e.includes("contact") ? 1 : 0)) w.frameV.push({ id: "AAR-5:SAID-IFF", why: "contacts miscounted" });
    // AAR-6 — the hose's own rules each frame (VOL-AVIONS): breakaway ⇔ pushed past the whip; out of the breakaway only backed off
    if (a.phase === "contact" && (b.phase === "breakaway") !== b.takeup > AAR.whip)
      w.frameV.push({ id: "AAR-6:HOSE-RULES", why: `take-up ${b.takeup.toFixed(2)}, ${b.phase}` });
    if (b.phase === "breakaway" && a.phase !== "breakaway") w.breakAt = w.t;
    if (a.phase === "breakaway" && b.phase === "astern" && w.t - w.breakAt < AAR.backTime)
      w.frameV.push({ id: "AAR-6:HOSE-RULES", why: `recleared ${(w.t - w.breakAt).toFixed(1)} s after the breakaway` });
    if (e.includes("recleared") && b.cleared) w.frameV.push({ id: "AAR-6:HOSE-RULES", why: "recleared, the clearance kept" });
    // (the flow: on ⇔ locked, in its range, not full; said on each contact that gives fuel)
    const [lo, hi] = AAR.flow;
    if (b.flowing !== (b.phase === "contact" && b.takeup >= lo && b.takeup <= hi && !b.full))
      w.frameV.push({ id: "AAR-6:HOSE-RULES", why: `flowing ${b.flowing}, ${b.phase}, take-up ${b.takeup.toFixed(2)}, full ${b.full}` });
    if (e.includes("contact")) {
      w.ref = [...b.basket];
      w.flowSaid = false;
      if (b.takeup !== 0) w.frameV.push({ id: "AAR-6:HOSE-RULES", why: `take-up ${b.takeup} at the contact` });
    }
    if (e.includes("flow")) w.flowSaid = true;
    if (b.given > a.given && !w.flowSaid) w.frameV.push({ id: "AAR-6:HOSE-RULES", why: "fuel given, « flow » unsaid this contact" });
    // (the take-up: how far the probe is ahead of where it met the basket, along the hose)
    if (a.phase === "contact" && b.phase === "contact") {
      const up = w.tip.reduce((s, x, i) => s + (x - w.ref[i]!) * A[i]!, 0);
      if (Math.abs(up - b.takeup) > 1e-9)
        w.frameV.push({ id: "AAR-6:HOSE-RULES", why: `take-up ${b.takeup.toFixed(3)}, flown ${up.toFixed(3)}` });
    }
    // (cleared to depart 2 s at least into the pre-contact)
    if (b.phase !== a.phase) w.phaseAt = w.t;
    if (e.includes("depart") && w.t - w.prevPhaseAt <= 2)
      w.frameV.push({ id: "AAR-6:HOSE-RULES", why: `depart ${(w.t - w.prevPhaseAt).toFixed(2)} s into the pre-contact` });
    w.prevPhaseAt = w.phaseAt;
    // AAR-8 — what the HUD and the tanker's view read: the tip as flown, the basket on the probe once locked
    if (b.tip.some((x, i) => x !== w.tip[i])) w.frameV.push({ id: "AAR-8:SHOWN", why: "the tip shown is not the tip flown" });
    if (a.phase === "contact" && b.phase === "contact" && b.basket.some((x, i) => x !== w.tip[i]))
      w.frameV.push({ id: "AAR-8:SHOWN", why: "locked, the basket off the probe" });
  }
}

/** Closing on the basket at `v` m/s along the hose, `off` m to its side (tracking its wander): from 2 m behind, through its
 *  throat in the manoeuvre's last two thirds at 1 m/s (the closing speed eased from the start's), at once faster. */
const plug =
  (v: number, off = 0) =>
  (w: W) =>
    fly(w, 4, (w2, k) => {
      // (a second held 2 m behind — the closing speed settled, as a pilot's —, then in)
      const along = k < 0.25 ? 2 : Math.max(-1, 2 - v * 4 * (k - 0.25));
      return w2.s.phase === "contact" ? w2.tip : at(at(w2.s.basket, -along), off, RIGHT);
    });

const ACTIONS: ExploreAction<W>[] = [
  // (5 s: the closing speed settles from wherever the probe came — it is eased over 0.3 s —, then 2 s held steady)
  { id: "astern", run: (w) => fly(w, 5, () => at(trailPoint("left"), -AAR.astern)) },
  { id: "plug:gentle", run: plug(1) },
  { id: "plug:fast", run: plug(4) },
  { id: "plug:rim", run: plug(1, 0.6) },
  { id: "plug:wide", run: plug(1, 1.6) },
  {
    id: "push:in",
    run: (w) => {
      const p = [...w.tip];
      fly(w, 2, (_, k) => at(p, 2 * k));
    },
  },
  { id: "hold", run: (w) => fly(w, 3, (w2) => w2.tip) },
  {
    // (a frame hitch — one 0.25 s frame, as the game's on a compile —, the probe 2.5 m further in it)
    id: "jolt",
    run: (w) => {
      const p = [...w.tip];
      fly(w, 0.25, () => at(p, 2.5), 0.25);
    },
  },
  {
    id: "push:whip",
    run: (w) => {
      const p = [...w.tip];
      fly(w, 1, (_, k) => at(p, 7 * k));
    },
  },
  {
    id: "pull:back",
    run: (w) => {
      const p = [...w.tip];
      fly(w, 1, (_, k) => at(p, -3 * k));
    },
  },
  {
    id: "slide",
    run: (w) => {
      const p = [...w.tip];
      fly(w, 1, (_, k) => at(p, 4 * k, RIGHT));
    },
  },
  { id: "back:off", run: (w) => fly(w, 8, () => at(trailPoint("left"), -20)) },
];

interface Before {
  s: AarState;
}

function check(w: W, step: string, b?: unknown): { id: string; why: string }[] {
  if (step.endsWith(":settled")) return [];
  const v: { id: string; why: string }[] = [];
  const s = w.s;
  const was = (b as Before | undefined)?.s;
  const [lo, hi] = AAR.flow;
  // AAR-1
  if (s.flowing && (s.phase !== "contact" || s.takeup < lo || s.takeup > hi || s.full))
    v.push({ id: "AAR-1:FLOW-LOCKED", why: `flowing in ${s.phase}, take-up ${s.takeup.toFixed(2)}, full ${s.full}` });
  if (s.given > s.want + 1e-6) v.push({ id: "AAR-1:FLOW-LOCKED", why: `given ${s.given} > asked ${s.want}` });
  if (was) {
    if (s.given < was.given - 1e-9) v.push({ id: "AAR-1:FLOW-LOCKED", why: `given ${was.given} → ${s.given}` });
    if (s.given > was.given + 1e-9 && was.phase !== "contact" && !w.ev.includes("contact"))
      v.push({ id: "AAR-1:FLOW-LOCKED", why: `fuel given without a contact (${was.phase} → ${s.phase})` });
  }
  // AAR-2
  const light = lightsOf(s);
  if ((light === "red") !== (s.phase === "breakaway") || (light === "green") !== s.flowing || (light === "off") !== (s.phase === "done"))
    v.push({ id: "AAR-2:LIGHTS", why: `${light} in ${s.phase}, flowing ${s.flowing}` });
  if (s.phase === "done" && !s.full) v.push({ id: "AAR-2:LIGHTS", why: "done, tanks not full" });
  if (was?.phase === "done" && s.phase !== "done") v.push({ id: "AAR-2:LIGHTS", why: `done → ${s.phase}` });
  // AAR-3
  const said = (e: AarEvent) => w.all.filter((x) => x === e).length;
  if (said("contact") !== s.contacts) v.push({ id: "AAR-3:SAID", why: `${s.contacts} contacts, said ${said("contact")}` });
  if (said("flow") > s.contacts) v.push({ id: "AAR-3:SAID", why: `flow said ${said("flow")}× for ${s.contacts} contacts` });
  if (was?.phase === "breakaway" && s.phase === "astern" && !w.ev.includes("recleared"))
    v.push({ id: "AAR-3:SAID", why: "breakaway → astern without « recleared »" });
  if (w.ev.includes("recleared")) {
    const back = w.tip.map((x, i) => x - w.s.basket[i]!);
    const along = -back.reduce((a, x, i) => a + x * A[i]!, 0);
    if (along < AAR.backOff) v.push({ id: "AAR-3:SAID", why: `recleared ${along.toFixed(1)} m behind` });
  }
  // AAR-4
  const lastBreak = w.all.lastIndexOf("breakaway");
  if (lastBreak >= 0) {
    const ct = w.all.indexOf("contact", lastBreak);
    const rc = w.all.indexOf("recleared", lastBreak);
    if (ct >= 0 && (rc < 0 || rc > ct)) v.push({ id: "AAR-4:RECLEARED-FIRST", why: "a contact after a breakaway, before recleared" });
  }
  v.push(...w.frameV);
  // AAR-7 — what a pilot's manoeuvre must get (VOL-AVIONS' recipe): held astern, cleared (or, full, cleared to depart); met
  // gently on its axis, locked; too fast, bounced; off-centre, the rim; locked in range, fuel; backed off long, cleared again
  if (was) {
    const live = (ok: boolean, why: string) => ok || v.push({ id: "AAR-7:MANOEUVRE-GETS", why: `${step}: ${why}` });
    const free = was.phase === "astern" && !was.full;
    if (step === "astern" && free) live(s.cleared || s.phase !== "astern", "held astern, not cleared");
    if (step === "astern" && was.phase === "astern" && was.full) live(s.phase === "done", "full, held astern, not cleared to depart");
    if (step === "plug:gentle" && free) live(w.ev.includes("contact"), "met gently, no contact");
    if (step === "plug:fast" && free) live(w.ev.includes("toofast"), "met fast, not bounced");
    if (step === "plug:rim" && free) live(w.ev.includes("rim"), "met off-centre, not on the rim");
    if (
      step === "hold" &&
      was.phase === "contact" &&
      s.phase === "contact" &&
      !was.full &&
      was.takeup >= lo + 0.1 &&
      was.takeup <= hi - 0.1
    )
      live(s.given > was.given, "locked in range, no fuel");
    if (step === "plug:wide" && free) live(w.ev.includes("missed"), "met 1.6 m off, not missed");
    // (3 m back: out once behind where it met the basket by 0.3 m; 4 m across: out past 3.2 m)
    if (((step === "pull:back" && was.takeup < 2.6) || step === "slide") && was.phase === "contact")
      live(s.phase !== "contact", "pulled out, still locked");
    // (the closing speed the HUD shows: the probe's own along the hose, eased over 0.3 s — nothing still reads as moving,
    // nothing reads faster than the probe flies)
    const V: Record<string, number> = { "push:in": 1, hold: 0, "push:whip": 7, "pull:back": 3, slide: 0 };
    if (step in V) live(Math.abs(s.closure) <= V[step]! + 1.5, `closure ${s.closure.toFixed(2)} m/s, the probe at ${V[step]} m/s`);
    if (step === "hold" && was.phase === "contact" && s.phase === "contact")
      live(Math.abs(s.closure) < 0.1, `held still, closure ${s.closure.toFixed(2)} m/s`);
    if (step === "push:in" && was.phase === "contact" && s.phase === "contact")
      live(Math.abs(s.closure - 1) < 0.2, `pushed in at 1 m/s, closure ${s.closure.toFixed(2)} m/s`);
    if (step === "back:off" && was.phase === "breakaway") live(s.phase !== "breakaway", "backed off 20 m for 8 s, not cleared again"); // (full: cleared again, then to depart)
  }
  return v;
}

const bucket = (x: number, k: number) => Math.round(x / k);
const spec = (depth: number) => ({
  setup,
  actions: ACTIONS,
  key: (w: W) => {
    const s = w.s;
    const back = w.tip.map((x, i) => x - s.basket[i]!);
    const along = -back.reduce((a, x, i) => a + x * A[i]!, 0);
    return JSON.stringify([
      s.phase,
      s.cleared,
      s.full,
      s.flowSaid,
      bucket(s.given, 25),
      Math.min(s.contacts, 2),
      Math.min(s.misses, 2),
      bucket(along, 2),
      bucket(s.takeup, 1),
    ]);
  },
  before: (w: W): Before => ({ s: structuredClone(w.s) }),
  check,
  settle: () => {},
  depth,
});

describe("the air refuelling's hose, explored on the real aarStep", () => {
  test("fuel only locked and in range; lights true; contacts said once; recleared after a breakaway", () => {
    const depth = Number(process.env.EXPLORE_DEPTH ?? 6);
    const r = explore(spec(depth));
    console.log(`  depth ${depth}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    const seen = new Map<string, string>();
    for (const c of r.counterexamples) if (!seen.has(c.invariant)) seen.set(c.invariant, `${c.why} — ${c.path.join(" → ")}`);
    for (const [k, x] of seen) console.log(`  ✗ ${k}: ${x}`);
    expect(r.thrown).toEqual([]);
    expect([...seen.keys()]).toEqual([]);
    // (the hose went everywhere: contact, flow, breakaway, done — else the invariants judged nothing)
    const phases = new Set([...r.reached.keys()].map((k) => JSON.parse(k)[0]));
    expect([...phases].sort()).toEqual(["astern", "breakaway", "contact", "done"]);
  }, 30_000);

  // Positive witnesses (rule 3): the real step wrapped with one defect each — the explorer must find it. (Each test here runs
  // explorations of ~1.5 s: over bun's 5 s default under load — a full tests/verify/ run timed one out, 8 Dec —: 30 s.)
  const caught = (broken: typeof aarStep) => {
    STEP = broken;
    try {
      return new Set(explore(spec(5)).counterexamples.map((c) => c.invariant));
    } finally {
      STEP = aarStep;
    }
  };

  test("positive witness: fuel given unlocked, or the flow left on after a disconnect, is caught (AAR-1, AAR-2)", () => {
    const leaks: typeof aarStep = (s, tip, t, dt) => {
      const ev = aarStep(s, tip, t, dt);
      if (s.phase === "astern" && s.contacts > 0) s.given = Math.min(s.want, s.given + 1);
      return ev;
    };
    expect(caught(leaks)).toContain("AAR-1:FLOW-LOCKED");
    const stuck: typeof aarStep = (s, tip, t, dt) => {
      const was = s.flowing;
      const ev = aarStep(s, tip, t, dt);
      if (was && ev.includes("disconnect")) s.flowing = true;
      return ev;
    };
    expect(caught(stuck)).toContain("AAR-1:FLOW-LOCKED");
    // (the lights are read from the phase and the flow — lightsOf —: green follows the flow by construction; what AAR-2 judges
    // is the phase's: done only full, and final)
    const quits: typeof aarStep = (s, tip, t, dt) => {
      const ev = aarStep(s, tip, t, dt);
      if (ev.includes("disconnect")) s.phase = "done";
      return ev;
    };
    expect(caught(quits)).toContain("AAR-2:LIGHTS");
  }, 30_000);

  test("positive witness: a breakaway cleared at once, without backing off, is caught (AAR-3, AAR-4)", () => {
    const forgives: typeof aarStep = (s, tip, t, dt) => {
      const ev = aarStep(s, tip, t, dt);
      if (ev.includes("breakaway")) s.phase = "astern";
      return ev;
    };
    expect(caught(forgives)).toContain("AAR-4:RECLEARED-FIRST");
    // (a breakaway let go after a second, close in, unsaid)
    const lapses: typeof aarStep = (s, tip, t, dt) => {
      const ev = aarStep(s, tip, t, dt);
      if (s.phase === "breakaway" && s.t > 1) s.phase = "astern";
      return ev;
    };
    expect(caught(lapses)).toContain("AAR-3:SAID");
  }, 30_000);

  test("negative witness (A/A): two explorations of the real step agree and find nothing", () => {
    const a = explore(spec(5));
    const b = explore(spec(5));
    expect([a.states, a.transitions, a.counterexamples.length]).toEqual([b.states, b.transitions, 0]);
  }, 30_000);
});

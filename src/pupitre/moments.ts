// The pages a mode has of its own, whatever the craft (docs/PLAN-PUPITRE-CPX.md §4): a fight's threats, the basket ahead, the port to dock to,
// a lesson's steps, the way back to the craft on foot. Put before the craft's own pages, and forward. Pure.
import { beat, C, type Paint, type Rgb } from "./draw";
import type { Act, Do, Page, View } from "./view";

const act = (fr: string, en: string, d: Do, seen: Act["seen"], more: Partial<Act> = {}): Act => ({
  name: { fr, en },
  do: d,
  seen,
  ...more,
});
const page = (id: string, fr: string, en: string, a: Act, draw: Page["draw"], more: Partial<Page> = {}): Page => ({
  id,
  name: { fr, en },
  a,
  draw,
  ...more,
});
const MISSIONS = act("Missions et leçons", "Missions and lessons", { key: "missions" }, () => null, { safe: true });

/** a clock's hand going round, `turns` a second at the most a third of one: something is awaited */
const waiting = (p: Paint, v: View, c: Rgb) => {
  p.all(c, 0.1);
  p.toward((v.now * 90) % 360, c, 0.8);
};
/** the steps as lights lit one by one from seven o'clock, the one under way beating; more than ten: a gauge */
export const steps = (p: Paint, v: View, c: Rgb = C.green) => {
  const G = v.x.goal;
  if (!G) return waiting(p, v, C.blue);
  if (G.state === "won") return p.all(C.green, 0.35 + 0.5 * beat(v.now, 0.5));
  if (G.state === "lost") return p.all(C.amber, 0.12 + 0.3 * beat(v.now, 0.5));
  if (G.steps > 10) {
    p.gauge(G.step / G.steps, c);
    return p.mark(G.step / G.steps, C.white);
  }
  const order = [4, 3, 2, 1, 0, 9, 8, 7, 6, 5];
  order
    .slice(0, G.steps)
    .forEach((i, k) => p.mix(i, k < G.step ? c : k === G.step ? C.white : C.dim, k === G.step ? 0.25 + 0.75 * beat(v.now, 1) : 1));
};
/** something to bring to the middle: its way, and how near it is on a ring that closes */
const near = (p: Paint, right: number, up: number, most: number, far: number) => {
  p.offset(right / most, up / most, Math.hypot(right, up) > most ? C.amber : C.white);
  // (near: the ring behind lights up)
  p.all(C.green, 0.3 * Math.max(0, 1 - Math.max(far, 0)));
};

export const THREATS = page(
  ...(["threats", "Menaces", "Threats"] as const),
  act("Leurres", "Countermeasures", { key: "combat", arg: "cm" }, (v) => v.t.jet?.stores),
  (p, v) => {
    const G = v.x.goal;
    if (G) return steps(p, v);
    p.all(C.blue, 0.08);
    if (v.t.jet?.lock) p.toward(0, C.green, 0.9, 50);
    // (a search a faint amber, a track a full one, a missile beating: red stays the alarm's)
    for (const T of v.x.threats.toReversed())
      p.toward(
        T.deg,
        C.amber,
        T.mode === "launch" ? 0.4 + 0.6 * beat(v.now, 2.5) : T.mode === "track" ? 0.9 : 0.35,
        T.mode === "launch" ? 60 : 36,
      );
    if (!v.x.threats.length && !v.t.jet?.lock) p.toward((v.now * 90) % 360, C.blue, 0.5);
  },
);

export const BASKET = page(
  ...(["basket", "Le panier", "The basket"] as const),
  act("Automanette", "Autothrottle", { key: "jetSystem", arg: "athr" }, (v) => v.t.jet?.ap_speed_mps ?? null),
  (p, v) => {
    const B = v.x.basket;
    if (!B) return waiting(p, v, C.blue);
    if (B.contact) {
      p.gauge(v.t.systems.fuel_frac, C.green);
      return p.toward((v.now * 120) % 360, C.white, 0.5);
    }
    near(p, B.right, B.up, 3, B.ahead / 15);
  },
);

export const PORT = page(
  ...(["port", "Le port", "The port"] as const),
  act("Amarrer", "Dock", { key: "auto", arg: "dock" }, (v) => v.t.systems.autopilot),
  (p, v) => {
    const P = v.x.port;
    if (!P) return waiting(p, v, C.blue);
    if (P.docked) return p.all(C.green, 0.6);
    near(p, P.right, P.up, Math.max(0.5, Math.min(P.range / 6, 5)), P.range / 50);
    // (too fast for the way left: the bottom says so)
    if (P.closing > 0.1 + P.range / 40) for (const i of [4, 5]) p.mix(i, C.amber, 0.3 + 0.7 * beat(v.now, 2));
  },
);

export const FIGURE = page("figure", "La figure", "The figure", MISSIONS, (p, v) => {
  const F = v.x.figure;
  if (F?.mark != null) return p.gauge(F.mark / 20, F.mark >= 10 ? C.green : C.amber);
  // (the way up, wherever one is: a loop goes round the ring; the load behind it)
  const a = v.t.attitude;
  p.gauge(Math.max(v.t.flight.g_load, 0) / 9, C.blue, null);
  const up = Math.cos((a.roll_deg * Math.PI) / 180) >= 0 ? 90 - a.pitch_deg : 270 + a.pitch_deg;
  p.toward(up, F?.on ? C.white : C.green, F?.on ? 1 : 0.4 + 0.6 * beat(v.now, 1));
});

export const LESSON = page("lesson", "La leçon", "The lesson", MISSIONS, (p, v) => steps(p, v));
export const GOAL = page("goal", "Les objectifs", "The objectives", MISSIONS, (p, v) => steps(p, v));
export const RESCUE = page(
  "rescue",
  "Le sauvetage",
  "The rescue",
  act("Treuil", "Hoist", { key: "gear" }, (v) => `${v.t.helicopter?.load_from} ${v.t.helicopter?.cable_m}`),
  (p, v) => {
    const H = v.t.helicopter;
    // (the cable out: its load to bring still under us — the drift —; else the rescue's steps)
    if (!H?.load) return steps(p, v);
    p.offset(H.right_mps / 4, H.ahead_mps / 4, C.white);
    for (const i of [4, 5]) p.mix(i, H.load_pull_n > 9000 ? C.amber : C.blue, 0.3 + (0.7 * H.cable_m) / 60);
  },
);
export const RACE = page(
  "gates",
  "Les portes",
  "The gates",
  act("Recommencer", "Start again", { key: "jetSystem", arg: "recover" }, (v) => v.t.drone?.used_mah),
  (p, v) => {
    steps(p, v);
    // (against the best lap: the two lights by the socket, green ahead, amber behind)
    if (v.x.delta !== null) for (const i of [0, 9]) p.mix(i, v.x.delta <= 0 ? C.green : C.amber, Math.min(1, 0.3 + Math.abs(v.x.delta)));
  },
);
export const HOLE = page(
  "hole",
  "Le temps ralenti",
  "Time slowed",
  act("Circulariser", "Round the orbit", { key: "auto", arg: "circularize" }, (v) => v.t.systems.autopilot),
  (p, v) => {
    // (a turn in four seconds far away; near the hole, as slow as our clocks seen from afar)
    const k = Math.min(Math.max(v.t.dtau_dt, 0), 1);
    p.gauge(k, C.violet);
    p.toward((v.now * 90 * k) % 360, C.white, 0.9);
  },
);

/** on foot: the way to the craft, the ring filling as it nears; its door within reach: green */
export const toCraft = (p: Paint, v: View) => {
  const K = v.x.craft;
  if (!K) {
    p.all(C.blue, 0.08);
    return p.toward(-v.t.attitude.heading_deg, C.white);
  }
  if (K.reach) return p.all(C.green, 0.3 + 0.5 * beat(v.now, 0.7));
  p.all(C.blue, 0.25 * Math.max(0, 1 - K.m / 60));
  p.toward(K.deg, C.white);
};
/** a light for each player, ours in white */
export const players = (p: Paint, v: View) => {
  const order = [4, 3, 2, 1, 0, 9, 8, 7, 6, 5];
  p.all(C.dim, 0.6);
  order
    .slice(0, Math.min(v.x.players, 10))
    .forEach((i, k) => p.mix(i, k ? C.green : C.white, k ? 0.5 + 0.3 * beat(v.now + k * 0.4, 0.4) : 0.9));
};
/** under the canopy: swinging, the height going down */
export const parachute = (p: Paint, v: View) => {
  p.gauge(Math.log10(1 + Math.max(v.t.position.height_over_ground_m, 0)) / 4, C.blue);
  p.toward(180 + 35 * Math.sin(v.now * 1.5), C.white, 0.8);
};

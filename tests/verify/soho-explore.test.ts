// SOHO's visit, explored on the REAL code (PLAN-SOHO-AAA SO8, 25 Dec 2026): soho/visit.ts's SohoVisit — what the page's buttons, its
// keys, the drag and the wheel, `__bh.soho.tour` and TARS's `soho` all call — over its real chapters, on its real trajectory, with a
// host that keeps the books of what the visit does to the game. Every sequence of the actions, up to the depth. Judged after each step
// and after the frames flown:
//   SOHO-1  the game given back whole: off ⇔ entered as many times as left, no eye, no look, no voice, nothing playing;
//   SOHO-2  on: entered once more than left, its eye set, a shot that exists, its time ≥ 0; it plays only guided;
//   SOHO-3  its clock: held (pace 0) when paused, real time in the visitor's hands, forward always, never before the rocket stood on its pad;
//   SOHO-4  its eye: finite, its axes unit and square, a field a lens has, never within a metre of the probe's middle;
//   SOHO-5  its card one that exists: the shot's own when guided;
//   SOHO-6  its voice: the shot's line and no other, silent when paused or in the visitor's hands;
//   SOHO-7  the visitor's hand held within its reach: nearer nor farther than told, never over the pole;
//   SOHO-9  what the page and the model show is the visit's: told of each change, its parts apart as the shot has them, its exposure;
//   SOHO-10 at the launch, its eye over the ground and the sea (SO9, 27 Dec 2026): never under them, whatever the shot, the drag, the wheel;
//   SOHO-8  an action does what it says (the next shot the next, the last one's next the visitor's hands, a chapter its first shot…).
import { beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { CHAPTERS } from "../../src/soho/chapters";
import { sohoCard } from "../../src/soho/instruments";
import { SOHO_LOOK, type SohoLook } from "../../src/soho/pose";
import { EV, FREE_FAR, FREE_NEAR, SEEN, SUN_FAR, SUN_NEAR, SohoVisit, type VisitState } from "../../src/soho/visit";
import { PAD_36B } from "../../src/soho/atlas";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { geoidDeg } from "../../src/system/geoid-grid";
import { toBodyFixed } from "../../src/system/our-surface";
import { addSohoOrbit, sceneOf, SOHO_T, sohoOrbit } from "../../src/system/soho";
import { addSohoAscent, LAUNCH_MS, PAD_FROM_MS, underFairing } from "../../src/system/soho-launch";
import { M_METRES, solarState, utcOf } from "../../src/system/solar";
import type { ScriptedEye } from "../../src/controls";
import { type ExploreSpec, explore } from "./explorer";

setDefaultTimeout(120_000);
const DEPTH = Number(process.env.SOHO_DEPTH ?? 5);

interface World {
  v: SohoVisit;
  ms: number;
  rate: number;
  eye: ((t: number) => ScriptedEye | null) | null;
  look: SohoLook;
  said: string | null;
  speaking: boolean;
  entered: number;
  left: number;
  /** the exposure asked; a line begun over another */
  ev: number;
  over: boolean;
}
type Broken = (w: World) => void;

function world(broken?: Broken): World {
  const w = {
    ms: Date.UTC(2067, 0, 1),
    rate: 1,
    eye: null,
    look: { ...SOHO_LOOK },
    said: null,
    speaking: false,
    entered: 0,
    left: 0,
    ev: 0,
    over: false,
  } as unknown as World;
  w.v = new SohoVisit({
    now: () => w.ms,
    today: () => Date.UTC(2026, 11, 25, 12),
    clock: (ms, rate) => {
      w.ms = ms;
      w.rate = rate;
    },
    pace: (rate) => {
      w.rate = rate;
    },
    eye: (f) => {
      w.eye = f;
    },
    look: (l) => {
      w.look = l;
    },
    expose: (ev) => {
      w.ev = ev;
    },
    say: (text) => {
      w.over ||= w.speaking;
      w.said = text;
      w.speaking = true;
    },
    hush: () => {
      w.speaking = false;
    },
    speaking: () => w.speaking,
    enter: () => {
      w.entered++;
    },
    leave: () => {
      w.left++;
    },
    probe: (t) => sohoOrbit(t),
    text: (x) => x.en,
  });
  broken?.(w);
  return w;
}

const last = CHAPTERS.length - 1;
const frames = (w: World, s: number, n = 4) => {
  for (let i = 0; i < n; i++) {
    w.ms += w.rate * (s / n) * 1e3;
    w.v.tick(s / n);
  }
};
const ACTIONS: ExploreSpec<World>["actions"] = [
  { id: "start", run: (w) => w.v.start() },
  { id: "chapter:last", run: (w) => w.v.toChapter(last) },
  { id: "chapter:none", run: (w) => w.v.toChapter(99) },
  { id: "chapter:sun", run: (w) => w.v.toChapter(CHAPTERS.findIndex((c) => c.id === "sun")) },
  { id: "stop", run: (w) => w.v.stop() },
  { id: "next", run: (w) => w.v.next() },
  { id: "prev", run: (w) => w.v.prev() },
  { id: "toggle", run: (w) => w.v.toggle() },
  { id: "hold", run: (w) => w.v.hold() },
  { id: "pick:mdi", run: (w) => w.v.pick("mdi") },
  { id: "pick:none", run: (w) => w.v.pick(null) },
  { id: "pick:unknown", run: (w) => w.v.pick("nothing") },
  { id: "apart", run: (w) => w.v.setExplode(true) },
  { id: "together", run: (w) => w.v.setExplode(false) },
  { id: "fill", run: (w) => w.v.setFill(!w.v.fill) },
  { id: "drag", run: (w) => w.v.turn(25, 200) },
  { id: "drag:nan", run: (w) => w.v.turn(Number.NaN, 3) },
  { id: "touch", run: (w) => w.v.turn(0.05, 0.05) },
  { id: "turn", run: (w) => w.v.turn(-30, -5) },
  { id: "wheel:zero", run: (w) => w.v.turn(3, 3, 0) },
  { id: "wheel:out", run: (w) => w.v.turn(0, 0, 1e4) },
  { id: "wheel:in", run: (w) => w.v.turn(0, 0, 1e-4) },
  { id: "date:2013", run: (w) => w.v.goDate(Date.UTC(2013, 10, 28)) },
  { id: "date:pad", run: (w) => w.v.goDate(LAUNCH_MS - 60e3) },
  { id: "drag:down", run: (w) => w.v.turn(0, -200) },
  { id: "date:before", run: (w) => w.v.goDate(Date.UTC(1995, 0, 1)) },
  { id: "sun", run: (w) => w.v.sun(true) },
  { id: "sun:c3", run: (w) => w.v.sun(true, "c3") },
  { id: "sun:unknown", run: (w) => w.v.sun(true, "xray") },
  { id: "sun:off", run: (w) => w.v.sun(false) },
  // (the shot to its end, its line still being said; then the line over)
  { id: "to-end", run: (w) => frames(w, (w.v.now?.d ?? 1) + 0.5) },
  {
    id: "line-over",
    run: (w) => {
      w.speaking = false;
      frames(w, 0.1);
    },
  },
];

type Before = VisitState & {
  ms: number;
  az: number;
  version: number;
  frame?: string;
  sun: boolean;
  layer: string;
  sunFov: number;
  apart: number;
  eye: ScriptedEye | null;
};
const before = (w: World): Before => ({
  ...w.v.state(),
  ms: w.ms,
  az: w.v.free.az,
  version: w.v.version,
  frame: w.v.now?.frame,
  sun: w.v.mode === "free" && w.v.free.sun,
  layer: w.v.layer,
  sunFov: w.v.free.sunFov,
  apart: w.v.shownExplode,
  eye: w.eye?.(sceneOf(w.ms)) ?? null,
});
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

export function judge(w: World, action: string, b?: Before): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const bad = (id: string, why: string) => out.push({ id, why });
  const v = w.v;
  const on = v.mode !== "off";
  if (!on) {
    if (w.entered !== w.left) bad("SOHO-1", `off, entered ${w.entered}, left ${w.left}`);
    if (w.eye) bad("SOHO-1", "off, its eye still set");
    if (w.speaking) bad("SOHO-1", "off, its voice still speaking");
    if (v.t !== 0 || v.explode || v.playing || v.card || w.look.shown.length || w.look.explode || w.look.fill)
      bad("SOHO-1", "off, something of it still shown");
  } else {
    if (w.entered !== w.left + 1) bad("SOHO-2", `on, entered ${w.entered}, left ${w.left}`);
    if (!w.eye) bad("SOHO-2", "on, without its eye");
    if (!v.now) bad("SOHO-2", `no shot ${v.chapter}/${v.shot}`);
    if (!(v.t >= 0)) bad("SOHO-2", `its time ${v.t}`);
    if (v.playing && v.mode !== "guided") bad("SOHO-2", "plays in the visitor's hands");
    if (!(w.rate >= 0)) bad("SOHO-3", `its clock runs backwards (${w.rate})`);
    if (v.mode === "guided" && !v.playing && w.rate !== 0) bad("SOHO-3", `paused, its clock at ${w.rate}`);
    if (v.mode === "free" && w.rate !== 1) bad("SOHO-3", `in the visitor's hands, its clock at ${w.rate}`);
    if (v.mode === "guided" && v.playing && !(w.rate > 0)) bad("SOHO-3", "plays, its clock held");
    if (v.mode === "guided" && v.playing && v.now && v.t >= v.now.d && w.rate !== 1) bad("SOHO-3", `its shot over, its clock at ${w.rate}`);
    if (v.mode === "guided") {
      const e = v.now?.explode;
      const x = Math.min(1, v.t / (v.now?.d ?? 1));
      const k = x * x * x * (x * (6 * x - 15) + 10);
      if (Math.abs(v.shownExplode - (e ? e[0] + (e[1] - e[0]) * k : 0)) > 1e-9 || v.explode)
        bad("SOHO-9", `apart by ${v.shownExplode}, ${v.explode}`);
    }
    if (w.ev !== EV[v.mode === "free" ? (v.free.sun ? "eye" : "probe") : v.now!.frame]) bad("SOHO-9", `its exposure ${w.ev}`);
    if (!Bun.deepEquals(w.look, v.lookNow())) bad("SOHO-9", "the model shown is not the visit's");
    if (w.over) bad("SOHO-6", "a line begun over another");
    if (w.ms < PAD_FROM_MS) bad("SOHO-3", `its clock at ${new Date(w.ms).toISOString()}, before its rocket stood there`);
    const t = sceneOf(w.ms);
    const e = w.eye?.(t);
    const st = sohoOrbit(t);
    if (!e || !st) bad("SOHO-4", `no view at ${new Date(w.ms).toISOString()}`);
    else {
      if (![...e.X, ...e.fwd, ...e.up, ...e.V, e.fov].every(Number.isFinite)) bad("SOHO-4", "its eye is not a number");
      if (Math.abs(Math.hypot(...e.fwd) - 1) > 1e-9 || Math.abs(Math.hypot(...e.up) - 1) > 1e-9 || Math.abs(dot(e.fwd, e.up)) > 1e-9)
        bad("SOHO-4", "its axes are not square");
      if (!(e.fov >= SUN_NEAR && e.fov < 90)) bad("SOHO-4", `its field ${e.fov}°`);
      const d = Math.hypot(...e.X.map((x, i) => x - st.X[i]!)) * M_METRES;
      if (!(d > 1)) bad("SOHO-4", `its eye ${d.toFixed(2)} m from the probe's middle`);
      if (w.ms < LAUNCH_MS + 60e3) {
        // (by the geodesy alone, not the pad's own frame)
        const g = cartToGeodetic(WGS84_A, WGS84_F, toBodyFixed("earth", e.X, t).map((x) => x * M_METRES) as [number, number, number]);
        const D = 180 / Math.PI;
        const h = g.h - geoidDeg(g.lat * D, g.lon * D);
        const off = Math.hypot((g.lat * D - PAD_36B.lat) * 110_840, (g.lon * D - PAD_36B.lon) * 97_860);
        // (over the land about the pad; over the sea a kilometre off, over its waves)
        if (!(h > (off < 400 ? PAD_36B.ground : 0) + 1.4))
          bad("SOHO-10", `its eye at ${h.toFixed(2)} m over the sea, ${off.toFixed(0)} m from the pad`);
      }
    }
    if (v.card && !sohoCard(v.card)) bad("SOHO-5", `no card ${v.card}`);
    if (v.mode === "guided" && v.card !== (v.now?.card ?? null)) bad("SOHO-5", `the shot's card is ${v.now?.card}, ${v.card} shown`);
    if (w.speaking && (v.mode !== "guided" || !v.playing)) bad("SOHO-6", `speaks, ${v.mode}, playing ${v.playing}`);
    if (w.speaking && w.said !== v.now?.say.en) bad("SOHO-6", "says another shot's line");
    if (
      v.mode === "free" &&
      !(
        v.free.dist >= FREE_NEAR &&
        v.free.dist <= FREE_FAR &&
        Math.abs(v.free.el) <= 86 &&
        v.free.az >= -720 &&
        v.free.az < 720 &&
        v.free.sunFov >= SUN_NEAR &&
        v.free.sunFov <= SUN_FAR
      )
    )
      bad("SOHO-7", `the visitor's eye at ${JSON.stringify(v.free)}`);
  }
  // (told to the page: whatever it writes has changed, its version with it)
  if (b && action !== "frame") {
    const a = v.state();
    if ((["mode", "chapter", "shot", "playing", "card", "explode", "fill"] as const).some((k) => a[k] !== b[k]) && v.version === b.version)
      bad("SOHO-9", `${action}: the page not told`);
    if (
      b.mode === "off" &&
      !on &&
      !Bun.deepEquals(
        { ...a },
        { mode: b.mode, chapter: b.chapter, shot: b.shot, t: b.t, playing: b.playing, card: b.card, explode: b.explode, fill: b.fill },
      )
    )
      bad("SOHO-1", `${action}: off, and something of it moved`);
  }
  if (!on && (action === "start" || action === "chapter:last" || action === "chapter:sun")) bad("SOHO-8", `${action}: not begun`);
  if (!b || !on) return out;
  const says = (ok: boolean, why: string) => !ok && bad("SOHO-8", `${action}: ${why}`);
  const wasOn = b.mode !== "off";
  if (action === "start") says(v.mode === "guided" && v.chapter === 0 && v.shot === 0 && v.playing, "not at the first shot");
  if (action === "chapter:last") says(v.mode === "guided" && v.chapter === last && v.shot === 0 && v.playing, "not at the last chapter");
  if (action === "chapter:none" && wasOn)
    says(v.chapter === b.chapter && v.shot === b.shot && v.mode === b.mode, "a chapter that is not moved it");
  if (action === "next" && wasOn) {
    const c = CHAPTERS[b.chapter]!;
    const end = b.chapter === last && b.shot === c.shots.length - 1;
    if (end) says(v.mode === "free", "the last shot's next is not the visitor's hands");
    else {
      const to = b.shot + 1 < c.shots.length ? [b.chapter, b.shot + 1] : [b.chapter + 1, 0];
      says(
        v.mode === "guided" && v.playing && v.chapter === to[0] && v.shot === to[1] && v.t === 0,
        `at ${v.chapter}/${v.shot}, not ${to}`,
      );
    }
  }
  if (action === "prev" && wasOn) {
    const here = b.t > 3 || (b.chapter === 0 && b.shot === 0);
    const to = here
      ? [b.chapter, b.shot]
      : b.shot > 0
        ? [b.chapter, b.shot - 1]
        : [b.chapter - 1, CHAPTERS[b.chapter - 1]!.shots.length - 1];
    says(v.mode === "guided" && v.chapter === to[0] && v.shot === to[1] && v.t === 0, `at ${v.chapter}/${v.shot}, not ${to}`);
  }
  if (action === "toggle" && wasOn)
    says(
      b.mode === "free" ? v.mode === "guided" && v.playing && v.t === 0 : v.playing === !b.playing && v.t === b.t,
      "neither paused nor resumed",
    );
  // (the camera taken where the shot had it: no jump)
  if (action === "hold" && b.mode === "guided" && b.frame === "probe" && b.eye) {
    const e = w.eye?.(sceneOf(b.ms));
    const off = e ? Math.hypot(...e.X.map((x, i) => x - b.eye!.X[i]!)) * M_METRES : 9;
    says(off < 0.01 && Math.abs(e!.fov - b.eye.fov) < 1e-6, `the camera jumps ${off.toFixed(2)} m`);
  }
  if (action === "hold" && b.mode === "guided") {
    says(Math.abs(v.explode - b.apart) < 1e-9, `its parts, ${b.apart} apart, sent to ${v.explode}`);
    if (b.frame !== "probe") {
      const [dist, az] = underFairing(b.ms) ? [96, 74] : [11, 30];
      says(v.free.dist === dist && v.free.az === az && typeof v.free.about !== "string", "not before the probe, nor its rocket");
    }
  }
  if ((action === "touch" || action === "wheel:zero") && b.mode === "guided")
    says(v.mode === "guided" && v.t === b.t, "a hand's tremor took the camera");
  if (action === "turn" && b.mode === "free" && !b.sun)
    says(Math.abs((((v.free.az - b.az + 30) % 360) + 360) % 360) < 1e-9, `turned to ${v.free.az}°, from ${b.az}°`);
  if (action === "chapter:sun" || action === "chapter:last")
    says(v.mode === "guided" && v.playing && v.shot === 0, "the chapter not begun");
  if (action === "to-end" && v.mode === "free" && Math.abs(v.shownExplode - v.explode) > 1e-9)
    says(false, `its parts stopped at ${v.shownExplode}`);
  if ((action === "hold" || action === "drag" || action === "wheel:in" || action === "wheel:out") && wasOn)
    says(v.mode === "free", "the camera not given");
  // (its own look at the Sun: the wheel its lens, a drag nothing; its place about the probe kept for after)
  if (b.sun && (action === "drag" || action === "turn"))
    return says(v.free.sun && v.free.az === b.az && v.free.sunFov === b.sunFov, "the Sun left"), out;
  if (b.sun && (action === "wheel:out" || action === "wheel:in"))
    return says(v.free.sun && v.free.sunFov === (action === "wheel:out" ? SUN_FAR : SUN_NEAR), `its lens at ${v.free.sunFov}°`), out;
  if ((action === "sun" || action === "sun:c3") && wasOn) {
    says(v.mode === "free" && v.free.sun && v.card === null && v.version > b.version, "not at the Sun");
    says(action === "sun" ? v.layer === b.layer : v.layer === "c3" && v.free.sunFov > 16, `through ${v.layer}, ${v.free.sunFov}°`);
  }
  if (action === "sun:unknown" && wasOn)
    says(v.mode === b.mode && v.layer === b.layer && (v.mode !== "free" || v.free.sun === b.sun), "a picture that is none");
  if (action === "sun:off" && wasOn) says(v.mode === "free" && !v.free.sun, "still at the Sun");
  if (b.sun && (action === "date:2013" || action === "date:before")) says(v.free.sun, "the date moved, the Sun left");
  if (b.sun && (action === "pick:mdi" || action === "pick:none" || action === "apart" || action === "together"))
    says(!v.free.sun, "the probe asked, the Sun still shown");
  if (action === "wheel:out" && wasOn) says(v.free.dist === FREE_FAR, `at ${v.free.dist} m`);
  if (action === "wheel:in" && wasOn) says(v.free.dist === FREE_NEAR, `at ${v.free.dist} m`);
  if (action === "drag" && wasOn) says(v.free.el === 86, `raised to ${v.free.el}°`);
  if (action === "drag:nan" && wasOn) says(v.mode === b.mode && v.t === b.t, "a hand that is not a number moved it");
  if (action === "pick:mdi" && wasOn)
    says(v.mode === "free" && v.card === "mdi" && v.free.about === "mdi" && v.free.dist === SEEN.mdi!.dist, "MDI not shown");
  if (action === "pick:none" && wasOn)
    says(v.mode === "free" && v.card === null && typeof v.free.about !== "string" && v.free.dist >= 10, "not the whole probe");
  if (action === "pick:unknown" && wasOn) says(v.card === null, `a card opened: ${v.card}`);
  if (action === "apart" && wasOn) says(v.mode === "free" && v.explode === 1, "not apart");
  if (action === "together" && wasOn) says(v.explode === 0, "not whole");
  if (action === "fill" && wasOn) says(v.fill === !b.fill && v.mode === b.mode && w.look.fill > 0 === v.fill, "its light not turned");
  if (action === "date:2013" && wasOn)
    says(v.mode === "free" && w.ms === Date.UTC(2013, 10, 28) && v.version > b.version, `at ${new Date(w.ms).toISOString()}`);
  if (action === "date:pad" && wasOn) says(v.mode === "free" && w.ms === LAUNCH_MS - 60e3 && v.free.dist >= FREE_NEAR, "not at the pad");
  if (action === "drag:down" && wasOn && !b.sun) says(v.free.el === -86, `lowered to ${v.free.el}°`);
  if (action === "date:before" && wasOn) says(v.mode === b.mode && w.ms === b.ms, "went before its launch");
  return out;
}

const spec = (depth: number, broken?: Broken): ExploreSpec<World> => ({
  setup: () => world(broken),
  actions: ACTIONS,
  key: (w) => {
    const v = w.v;
    const s = v.now;
    return [
      v.mode,
      v.mode === "off" ? "" : `${v.chapter}/${v.shot}`,
      v.playing,
      w.speaking,
      v.t > (s?.d ?? 1e9) ? "end" : v.t > 3 ? "in" : "new",
      v.card,
      v.explode,
      v.fill,
      v.mode === "free" && v.free.sun ? v.layer : "",
      typeof v.free.about === "string" ? v.free.about : "",
      Math.abs(v.shownExplode - v.explode) < 1e-3,
      w.ms < LAUNCH_MS + 60e3 ? "pad" : "",
      v.free.el < -80 ? "low" : "",
      v.free.dist <= FREE_NEAR ? "near" : v.free.dist >= FREE_FAR ? "far" : "",
      w.rate === 0 ? 0 : w.rate === 1 ? 1 : "fast",
    ].join("|");
  },
  before,
  check: (w, a, b) => judge(w, a, b as Before | undefined),
  settle: (w) => frames(w, 0.05, 2),
  depth,
});

beforeAll(async () => {
  try {
    addSohoOrbit(await Bun.file(`${import.meta.dir}/../../assets/soho/orbit.bin`).arrayBuffer());
    addSohoAscent(await Bun.file(`${import.meta.dir}/../../assets/soho/ascent.bin`).arrayBuffer());
  } catch {
    // (already in: another test of the same run)
  }
});

describe("SOHO's visit explored", () => {
  test("every sequence of its actions keeps SOHO-1…8", () => {
    const r = explore(spec(DEPTH));
    console.log(`  ${r.states} states, ${r.transitions} transitions, ${r.replays} replays, ${(r.ms / 1000).toFixed(1)} s`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect(r.states).toBeGreaterThan(150);
    const modes = new Set([...r.reached.keys()].map((k) => k.split("|")[0]));
    expect([...modes].sort()).toEqual(["free", "guided", "off"]);
  });

  test("the whole visit, played: every shot in its order, then the visitor's hands", () => {
    const w = world();
    w.v.start();
    const seen: string[] = [];
    let said = 0;
    for (let i = 0; i < 40_000 && w.v.mode === "guided"; i++) {
      const s = w.v.now!;
      const id = `${CHAPTERS[w.v.chapter]!.id}/${s.id}`;
      if (seen[seen.length - 1] !== id) {
        seen.push(id);
        said = 0;
      }
      // (a line of its reading length: ~15 characters a second)
      said += 0.05;
      if (said > s.say.en.length / 15) w.speaking = false;
      w.ms += w.rate * 50;
      w.v.tick(0.05);
      const bad = judge(w, "frame");
      if (bad.length) throw new Error(`${id} at ${w.v.t.toFixed(1)} s: ${JSON.stringify(bad)}`);
    }
    expect(w.v.mode).toBe("free");
    expect(seen).toEqual(CHAPTERS.flatMap((c) => c.shots.map((s) => `${c.id}/${s.id}`)));
  });

  // ---- the witnesses: each defect injected is seen (rule 3)
  const witness = (name: string, id: string, broken: Broken) =>
    test(`witness: ${name} is seen (${id})`, () => {
      const r = explore(spec(2, broken));
      expect(r.counterexamples.map((c) => c.invariant)).toContain(id);
    });
  const host = (w: World) => (w.v as unknown as { host: Record<string, (...a: never[]) => unknown> }).host;
  witness("a visit that keeps the game", "SOHO-1", (w) => {
    host(w).leave = () => {};
  });
  witness("an eye that goes under the ground", "SOHO-10", (w) => {
    // (the ground lifted from under it: the eye put twelve metres lower)
    const set = host(w).eye! as unknown as (f: ((t: number) => ScriptedEye | null) | null) => void;
    host(w).eye = ((f: ((t: number) => ScriptedEye | null) | null) =>
      set(
        f &&
          ((t) => {
            const e = f(t);
            const st = sohoOrbit(t);
            const E = st && solarState("earth", t).pos;
            if (!e || !E || w.ms > LAUNCH_MS) return e;
            const up = e.X.map((x, i) => x - E[i]!);
            const l = Math.hypot(...up);
            return { ...e, X: e.X.map((x, i) => x - (up[i]! / l) * (32 / M_METRES)) as ScriptedEye["X"] };
          }),
      )) as never;
  });
  witness("an eye kept after the end", "SOHO-1", (w) => {
    const set = host(w).eye!;
    host(w).eye = ((f: never) => f && set(f)) as never;
  });
  witness("a pause that leaves the clock running", "SOHO-3", (w) => {
    const pace = host(w).pace as unknown as (r: number) => void;
    host(w).pace = ((r: number) => pace(r || 1)) as never;
  });
  witness("a voice that goes on in the visitor's hands", "SOHO-6", (w) => {
    host(w).hush = () => {};
  });
  witness("a page not told", "SOHO-9", (w) => {
    Object.defineProperty(w.v, "version", { get: () => 0, set: () => {} });
  });
  witness("a next that stays", "SOHO-8", (w) => {
    w.v.next = () => {};
  });
  witness("a reach without an end", "SOHO-7", (w) => {
    const turn = w.v.turn.bind(w.v);
    w.v.turn = (a, e, z = 1) => {
      turn(a, e, z);
      if (z > 1) w.v.free.dist = 1e9;
    };
  });
});

test("the scene's clock and the visit's agree (sceneOf is utcOf's inverse)", () => {
  for (const ms of [SOHO_T.meco1, Date.UTC(2003, 9, 28, 11, 10), Date.UTC(2026, 11, 25)])
    expect(Math.abs(utcOf(sceneOf(ms)) - ms)).toBeLessThan(1);
});

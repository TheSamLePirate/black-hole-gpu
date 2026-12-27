// The launch pads' invariants (docs/PLAN-NAVETTE-HELICOPTERES.md N5), read on the live controller — its craft, its pads, its count —, never
// on the intentions of the code that made them; the explorer (tests/verify/launchpad-explore.test.ts) judges every sequence of orders by
// them:
//   PAD-1  the oxygen vent's arm moves only under a raised hood;
//   PAD-2  a pad is held exactly while the Space Shuttle stands on its platform; a count runs only on a held pad;
//   PAD-3  the count runs or is held, one of the two; it never passes the lift-off with the vehicle still held;
//   PAD-4  while it runs, the rotating structure is rolled back and what its past events sent clear is clear, or on its way there;
//   PAD-5  on its posts the vehicle does not move nor lean, whatever its engines and the clock do, and no autopilot flies it;
//   PAD-7  climbing, it is off every pad and stands on nothing, its stack under it, its place above the ground; not climbing nor its engines lit
//          on the pad, no stack: nothing invisible hangs under it;
//   PAD-8  the launch's effects follow it: a flame only with its engine lit — on the pad past the ignition, or climbing —, the water and the
//          sparklers only with a count that runs or a vehicle just gone, the stack's drawn lean small and none without that count; as many
//          puffs of smoke at most as there is room for, each somewhere;
//   PAD-9  the launch filmed and heard: its cameras only on a pad or climbing, their eye and their field sound; what is heard between nothing and
//          all, never before it is made, from no engine lit when none has been; the pieces' motors only on pieces let go;
//   PAD-10 an engine lost gives no flame and is one of three; an abort is one of three, under way on a climb alone, to a runway of the Earth —
//          a low orbit to none —, turned about only on the way back to Kennedy; the push's slope somewhere between ahead and behind, the power
//          within the engines';
//   PAD-11 bound for the station: a window only with a count, on a pad; the count held « window » has one, waits at its start, and is not run
//          past it; the launch is into the station's plane, and the rendezvous after it only once in orbit, its autopilot on;
//   PAD-6  the view about it stands on the horizon — its up the vehicle's nose, straight up —, the camera locked on a target or not.
import type { CameraController } from "../controls";
import { IGNITION, place, stationPlane } from "../controller/ascent";
import { launchCamNow } from "../controller/launchcine";
import { engineLevels } from "../controller/launchfx";
import { padFrames, padLean } from "../controller/launchpad";
import { fleet } from "../fleet";
import { MAX_PUFFS, MAX_TRAIL } from "../launch/fx";
import { VEHICLE } from "../launch/layout";
import { LEAN_MOST, type PadPose } from "../launch/parts";
import { toPad } from "../launch/sites";
import { WINDOW_OPEN } from "../launch/window";
import { ABORT_MODES, lostOf } from "../shuttle/aborts";
import { ENGINE } from "../shuttle/ascent";
import { M_METRES } from "../system/solar";
import { M_SECONDS } from "../units";

export function padViolations(c: CameraController): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const say = (id: string, why: string) => out.push({ id, why });
  const P = c.pads;
  for (const [id, S] of Object.entries(P.at))
    if (S.pose.gox > 0 && S.pose.hood < 1) say("PAD-1", `${id}: arm ${S.pose.gox}, hood ${S.pose.hood}`);
  const stands = fleet.active === "shuttle" ? (c.ourLanded?.deck?.pl.key ?? "") : "";
  const held = stands.startsWith("pad:") ? stands.slice(4) : null;
  if (P.on !== held) say("PAD-2", `pad ${P.on}, the vehicle on ${held}`);
  if (P.count && !P.on) say("PAD-2", "a count with no vehicle on a pad");
  const n = P.count;
  if (n) {
    if (n.running === (n.held !== null)) say("PAD-3", `running ${n.running}, held ${n.held}`);
    // (at 0 itself the bolts go with the next frame)
    if (n.t > 0) say("PAD-3", `the count at ${n.t} s, the vehicle still held`);
    if (n.running && P.on) {
      const S = P.at[P.on];
      if (S.pose.rss < 1 || S.goal.rss < 1) say("PAD-4", `the rotating structure at ${S.pose.rss}`);
      for (const e of n.events)
        if (e.at < n.t && e.pad)
          for (const k of Object.keys(e.pad) as (keyof PadPose)[])
            if (S.goal[k] !== e.pad[k]) say("PAD-4", `${k} sent to ${S.goal[k]} after ${e.id}`);
    }
  }
  if (P.on && c.ourLanded) {
    const F = padFrames().find((f) => f.site.id === P.on)!;
    const p = toPad(
      F,
      c.ourLanded.q.map((x) => x * M_METRES),
    );
    const d = Math.hypot(p[0] - VEHICLE[0], p[1] - VEHICLE[1], p[2] - VEHICLE[2]);
    if (d > 0.05) say("PAD-5", `the vehicle ${d.toFixed(2)} m off its posts`);
    const lean = padLean(c)?.off ?? 0;
    if (lean > 1e-3) say("PAD-5", `the vehicle leans ${((lean * 180) / Math.PI).toFixed(1)}° off its posts`);
    if (c.pilot.auto !== "none") say("PAD-5", `autopilot ${c.pilot.auto} on the pad`);
  }
  if (c.ascent) {
    if (P.on || c.ourLanded || c.rolling) say("PAD-7", `climbing, yet on ${P.on ?? "the ground"}`);
    if (!fleet.stack) say("PAD-7", "climbing with no stack");
    if (fleet.active !== "shuttle") say("PAD-7", `${fleet.active} climbing on the Shuttle's stack`);
    if (c.ascent.now.h < -100) say("PAD-7", `climbing at ${c.ascent.now.h.toFixed(0)} m`);
  } else if (fleet.stack && !(P.on && n && n.t > IGNITION)) say("PAD-7", "a stack hangs under nothing");
  const W = P.window;
  if (W && !(P.on && n)) say("PAD-11", "a window with no count on a pad");
  if (n?.held === "window") {
    if (!W) say("PAD-11", "the count waits for no window");
    if (n.t !== n.events[0]!.at) say("PAD-11", `the count waits at ${n.t} s`);
    if (W && (W.t - c.nowTime()) * M_SECONDS > 8 * 86_400) say("PAD-11", "a window over a week away");
  }
  if (W && n?.running && Math.abs((W.t - c.nowTime()) * M_SECONDS + n.t) > WINDOW_OPEN + 60)
    say("PAD-11", `the count runs ${((W.t - c.nowTime()) * M_SECONDS + n.t).toFixed(0)} s off its window`);
  if (c.toStation && (c.ascent || P.on || c.ourLanded || c.pilot.auto === "none"))
    say("PAD-11", "bound for the station, nothing flying it there");
  const A = c.ascent;
  if (A?.to) {
    const pl = stationPlane(place(c)!);
    const off = pl ? Math.hypot(...pl.N.map((x, i) => x - A.N[i]!)) : 0;
    if (A.t < 600 && !A.abort && off > 0.02) say("PAD-11", `launched ${((off * 180) / Math.PI).toFixed(1)}° off the station's plane`);
  }
  if (A) {
    const B = A.abort;
    const lost = lostOf(A);
    if (lost.some((k) => ![0, 1, 2].includes(k)) || new Set(lost).size < lost.length) say("PAD-10", `engines ${lost} lost`);
    if (A.out2 && !A.out) say("PAD-10", "a second engine lost before the first");
    if (lost.some((k) => engineLevels(c)[k]! > 0)) say("PAD-10", "the engine lost still burns");
    if (B && !ABORT_MODES.includes(B.mode)) say("PAD-10", `an abort « ${B.mode} »`);
    if (B?.mode === "contingency" && (!A.out2 || fleet.stack?.boost !== null))
      say("PAD-10", "a contingency with two engines, or on the boosters");
    if (B && (B.mode === "ato" || B.mode === "contingency") !== (B.site === null))
      say("PAD-10", `${B.mode} to ${B.site?.name ?? "no runway"}`);
    if (B?.site && (B.site.body !== "earth" || B.site.rwy === undefined)) say("PAD-10", `${B.site.name} is no runway`);
    if (B && B.leg !== "out" && B.mode !== "rtls") say("PAD-10", `${B.mode} turned about`);
    // (the return's push goes over the vertical; the others' never — but a first stage brought back to its path by some 8° at most)
    if (!(A.th > (B?.mode === "rtls" ? 0 : -1.2) && A.th < (B?.mode === "rtls" ? Math.PI : Math.PI / 2 + 0.2)))
      say("PAD-10", `the push at ${A.th} rad`);
    if (!(A.power >= 0 && A.power <= ENGINE.max)) say("PAD-10", `the engines at ${A.power} %`);
  }
  const lit = !!c.ascent || !!(P.on && n?.running && n.t > IGNITION);
  if (!(P.lean >= -1e-6 && P.lean < 1.1 * LEAN_MOST)) say("PAD-8", `the stack drawn leaning by ${P.lean} rad`);
  if (P.lean > 1e-4 && !(P.on && n && n.t > IGNITION)) say("PAD-8", "the stack leans with no engine lit");
  const fx = P.fx?.fx;
  if (fx) {
    if (!lit && fx.input?.flames.some((f) => f.level > 0)) say("PAD-8", "a flame with no engine lit");
    const open = (fx.water && fx.water.to === null) || (fx.spark && fx.spark.to === null);
    if (open && !n?.running && !c.ascent) say("PAD-8", "the water or the sparklers left open");
    if (fx.puffs.length > MAX_PUFFS || fx.trail.length > MAX_TRAIL) say("PAD-8", `${fx.puffs.length} puffs, ${fx.trail.length} points`);
    if (fx.puffs.some((q) => ![...q.at, ...q.v, q.born].every(Number.isFinite))) say("PAD-8", "a puff nowhere");
  }
  const cam = launchCamNow(c);
  if (cam && !P.on && !c.ascent) say("PAD-9", `the camera « ${cam} » with no launch`);
  if (cam && c.cineOn) {
    const o = c.cineOut;
    if (!o || ![...o.eye, ...o.aim, ...(o.up ?? [])].every(Number.isFinite)) say("PAD-9", `the camera « ${cam} » nowhere`);
    else if (Math.hypot(...o.eye.map((x, i) => x - o.aim[i]!)) < 1) say("PAD-9", `the camera « ${cam} » looks at itself`);
    if (!(c.cineFov !== null && c.cineFov >= 0.3 && c.cineFov <= 120)) say("PAD-9", `a field of ${c.cineFov}°`);
  }
  const H = P.air.now;
  if (H) {
    // (the engines run to 104.5 % of their rated thrust, 109 % at most)
    if (![H.srb, H.ssme, H.water].every((x) => x >= 0 && x <= 1.1)) say("PAD-9", `heard at ${H.srb}, ${H.ssme}, ${H.water}`);
    if (!(H.lag >= -1e-6 && H.lag <= 91) || !(H.dop >= 0.5 && H.dop <= 2)) say("PAD-9", `heard ${H.lag} s late, its pitch × ${H.dop}`);
    if (H.srb + H.ssme > 0 && !lit && !P.air.ear.past.some((q) => q.srb + q.ssme > 0)) say("PAD-9", "an engine heard, none lit");
  }
  if (fx?.input?.flames.some((f) => f.kind === "sep") && !c.loose.some((q) => q.kick)) say("PAD-9", "a separation motor on nothing");
  if (P.on && c.s.shipMount === "around") {
    const up = c.mountTarget().up;
    if (!up || up[2] < 1 - 1e-6) say("PAD-6", `the view's up ${up ?? "the craft's belly to back"}, not the horizon's`);
  }
  return out;
}

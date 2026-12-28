import { afterAll, describe, expect, test } from "bun:test";
import { type GameHost, gameTools } from "../../src/ai/game-tools";
import {
  chaseScale,
  DRONE_KEEP_M,
  DRONE_WORLD,
  drone3dWanted,
  droneExtraSolids,
  GIMBAL_MAX_DEG,
  GIMBAL_MIN_DEG,
} from "../../src/controller/droneflight";
import { REVERSAL_RAD_S } from "../../src/drone/dynamics";
import { padThrottleSource } from "../../src/input/dronepad";
import { FLYPAD_ID } from "../../src/input/flypad";
import { advanceFrameClock } from "../../src/frameclock";
import { isLessonCourse, raceBoards } from "../../src/controller/dronerace";
import { courseById } from "../../src/drone/courses";
import { t } from "../../src/i18n";
import { hasGps } from "../../src/drone/airframe";
import { droneApi } from "../../src/drone/api";
import { deepestContact, newContact, sphereContact } from "../../src/drone/colliders";
import { collisionSpheres } from "../../src/drone/flight";
import { AIRFRAME_PRESETS, FPV5_FREESTYLE } from "../../src/drone/presets";
import { hoverOmegaOf } from "../../src/controller/droneflight";
import { kindIndex, kindOf } from "../../src/controller/netcraft";
import { decodeCraft, emptyVisual, encodeCraft, F_ARMED } from "../../src/net/proto";
import { PidController } from "../../src/drone/fc/pid";
import { maxRate } from "../../src/drone/fc/rates";
import { airframeOf, fcConfigOf, presetOf, TUNING_NUMBERS, tuningChanges, tuningFrom } from "../../src/drone/tuning";
import { PHOTO_MODES } from "../../src/drone/photo";
import { worldColliders } from "../../src/drone/world-colliders";
import { packScenery, SCENERY_GRID } from "../../src/system/scenery-data";
import { SceneryContact, setSceneryContact } from "../../src/system/scenery-contact";
import { polygonPrimitive } from "../../src/system/scenery-geometry";
import { fleet } from "../../src/fleet";
import { ourGroundPose } from "../../src/game/place";
import { fromBodyFixed, setGroundRelief } from "../../src/system/our-surface";
import { M_METRES } from "../../src/units";
import { coverageOf, edgeKey } from "../../src/verify/coverage";
import { DRONE_CRAFT_MACHINE, type DroneCraftEvent, type DroneCraftState } from "../../src/verify/machines/drone";
import { flight, resetFlights, type Run } from "../helpers/flight";
import { type ExploreAction, explore } from "./explorer";

// The flown drone, explored on the REAL code (docs/PLAN-DRONE-SIM-AAA.md DS2f): the game's controller flown by its frame
// (tests/helpers/flight.ts), an F-35 standing at Edwards on a flat ground (702 m over the ellipsoid), the drone taken from its seat
// — and every order of the pilot's entries up to the depth: `__bh.drone.fly()` (TARS's « prends le drone »), the craft's choice
// (settings.vessel: the jet again), the keys' actions U and F (the controller's droneSystem, as main.ts calls it), the controller's
// own members `__bh.camera.droneArm`, `droneSetMode`, `droneRelaunch` (BH-API), TARS's `drone` tool, ⌫ (releaseFlight), the
// throttle, the key W held (pitch down), the crash flip's switch (Betaflight's BOXCRASHFLIP, the radio's AUX), the time. Each entry
// is followed by 0.3 s of its flight (8 kHz, Betaflight's loop); paths beyond the depth are replayed too (DEEP_PATHS). Judged by:
//   DSIM-1:BOUNDED — no NaN; its speed, its motors' speeds, its pack's voltage within their bounds, whatever the entries;
//   DSIM-2:ARMING — armed only with its switch on, never by an entry made with the throttle up (Betaflight's THROTTLE), never parked;
//          disarmed through a whole step, its motors commanded nothing; the arm switch's answer says what it is;
//   DSIM-3:BACKSPACE — ⌫ leaves no automatism on (the turtle off, said) and keeps the pilot's own choices (the mode, the arm switch);
//   DSIM-4:MACHINE — every step is an edge of the declared machine (src/verify/machines/drone.ts DRONE_CRAFT_MACHINE);
//   DSIM-5:ISOLATION — another craft flown: the drone parked (disarmed, its arm and turtle switches off, on the ground), none of its
//          entries, OSD, lens or ground contact answers for the craft flown — an entry for it answers « No drone flown » and changes
//          nothing —; taken back near enough, where it stood; flown, the craft left's ground (a jet landed, rolling) not its own;
//   DSIM-M:MODES — F cycles Angle → Horizon → Acro → Angle; Acro set clears both;
//   DSIM-R:RELAUNCH — relaunched (or taken): the camera's craft at once the drone, paused or not; relaunched: disarmed, on the ground
//          where it was set down, a fresh pack, its timer and its height over its take-off at 0, the throttle at idle, the turtle off,
//          the views' heading its nose's;
//   DSIM-C:COLLIDE (DS4) — the world's solids (a packed scene: the drone starts in a courtyard closed by 30 m-thick walls, the game's
//          own scene contact — scenery-contact.ts, drone/world-colliders.ts) are never gone through: its centre never inside a wall,
//          whatever it flies into; its props' health in [0, 1], all new after a relaunch;
//   DSIM-7:NET (DS11) — what the room is sent of the drone (controller/droneflight.ts droneNet, controller/netcraft.ts netOwnState):
//          nothing while it is not flown; flown, its place the drone's (within 5 cm — not the jet's it was taken from), armed as its
//          controller is, its airframe its own, its rotors over their hover and its props its flight's, within the wire's bounds, and
//          read back from the wire (net/proto.ts) as the drone.

// (5: taken, the boot grace passed, armed, the throttle up — airborne — and one entry more there)
const DEPTH = Math.max(5, Number(process.env.EXPLORE_DEPTH ?? 5));
/** The machine's edges the walk does not take within its depth, each with why (held at the ratchet: one may go, none may come). */
const LANDING =
  "a landing: within the depth the drone, lifted by the throttle, is never brought down in one step (0.3 s) — its descent and its " +
  "contact are proved by tests/dronesim-flight.test.ts and tests/dronesim-game.test.ts";
const LIFT =
  "a lift-off by an entry other than the throttle's: armed on the ground with the throttle up is never a state reached — the " +
  "throttle raised while armed lifts it within that step, raised before the arming makes Betaflight refuse (THROTTLE)";
const DEEP_PATHS: DroneCraftEvent[][] = [
  // (flown forward, parked where it stood, taken back there — not set down anew before the jet)
  ["take", "wait", "camArm", "thrUp", "fwd", "fwd", "jet", "take", "wait"],
  // (the turtle switched on in flight, ⌫, relaunched, the modes cycled round)
  ["take", "wait", "arm", "thrUp", "wait", "turtle", "release", "relaunch", "mode", "mode", "mode"],
  // (parked: every entry for it refused, nothing changed)
  ["take", "jet", "arm", "mode", "acro", "relaunch", "camArm", "take", "jet"],
  // (flown away, relaunched: back where it was set down, the camera with it)
  ["take", "wait", "arm", "thrUp", "fwd", "fwd", "relaunch", "wait"],
];
const EDWARDS = { lat: 34.905, lon: -117.884 };
const GROUND_M = 702;
const STEP_S = 0.3;

afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
  setSceneryContact(() => null);
});

/** (DS4) the scene round Edwards: a courtyard 20 m across (the drone set down within it, 3 m before the jet), closed by walls 30 m
 *  thick and 20 m tall — whatever way it flies, a wall; gone through, its centre ends inside it (DSIM-C's witness) */
const COURT = (() => {
  const sq = (r: number): [number, number, number][] => [
    [-r, -r, 0],
    [r, -r, 0],
    [r, r, 0],
    [-r, r, 0],
    [-r, -r, 0],
  ];
  // (its frame's heights over the ellipsoid at Edwards: the walls from the ground, 702 m, to 20 m over it)
  const walls = polygonPrimitive([sq(40), sq(10)], GROUND_M - 1, GROUND_M + 20, 1, [0.5, 0.5, 0.5])!;
  const reply = {
    id: 1,
    lat: EDWARDS.lat,
    lon: EDWARDS.lon,
    bounds: [EDWARDS.lon - 0.01, EDWARDS.lat - 0.01, EDWARDS.lon + 0.01, EDWARDS.lat + 0.01] as [number, number, number, number],
  };
  return new SceneryContact(reply, packScenery([walls], new Uint32Array(SCENERY_GRID ** 2).fill(30 << 24)));
})();

interface W {
  run: Run;
  d: ReturnType<typeof droneApi>;
  tars: (a: Record<string, unknown>) => unknown;
  /** what the last entry said (and a second answer it gave) */
  said: unknown;
  said2?: unknown;
}

const R = (w: W) => w.run.c.droneRun ?? null;

function stateOf(w: W): DroneCraftState {
  const r = R(w);
  if (!r) return "none";
  if (fleet.active !== "drone") return "parked";
  if (!r.flight.fc.arming.armed) return "disarmed";
  return r.flight.onGround ? "armed" : "air";
}

/** the entries: each as the player, the keys, __bh or TARS make it — the same actions (drone/api.ts, the controller) behind them */
const ACTIONS: readonly (ExploreAction<W> & { id: DroneCraftEvent })[] = [
  { id: "take", run: (w) => (w.said = w.d.fly()) },
  // (the craft's choice, as the Settings' segmented control and TARS's set_craft write it: taken at the next frame)
  { id: "jet", run: (w) => (w.run.c.s.vessel = "f35") },
  // (the key U and F — main.ts droneKey —: the controller's droneSystem, `__bh.camera.droneSystem`)
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "mode", run: (w) => (w.said = w.run.c.droneSystem("mode")) },
  { id: "disarm", run: (w) => (w.said = w.tars({ action: "disarm" })) },
  // (the controller's members — BH-API —: whatever is flown)
  { id: "acro", run: (w) => (w.said = w.run.c.droneSetMode("acro")) },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  {
    id: "camArm",
    run: (w) => {
      w.said = w.run.c.droneArm(true);
      // (and what its switch now means — `__bh.camera.droneArmSay()`)
      w.said2 = w.run.c.droneArmSay();
    },
  },
  { id: "release", run: (w) => (w.said = w.run.c.releaseFlight()) },
  { id: "thrUp", run: (w) => (w.run.c.pilot.throttle = 0.7) },
  { id: "thrIdle", run: (w) => (w.run.c.pilot.throttle = 0) },
  // (Betaflight's boot grace — 5 s on the drone's time — passed)
  { id: "wait", run: (w) => w.run.fly(5) },
  // (the crash flip's switch — Betaflight's BOXCRASHFLIP, an AUX of the radio (DS3) —: the turtle at the next arming; the key G, the
  // pad's B — main.ts droneKey, DS4 —: the controller's droneSystem)
  { id: "turtle", run: (w) => (w.said = w.run.c.droneSystem("turtle")) },
  // (DS13: its ALT HOLD switch — the key T, the pad's RB — main.ts droneKey —: the controller's droneSystem)
  { id: "althold", run: (w) => (w.said = w.run.c.droneSystem("althold")) },
  // (the key W held a second — pitch down: in Angle, it tilts forward and runs)
  {
    id: "fwd",
    run: (w) => {
      w.run.c.codes.add("KeyW");
      w.run.fly(1);
      w.run.c.codes.delete("KeyW");
    },
  },
];

interface Snap {
  state: DroneCraftState;
  armed: boolean;
  throttle: number;
  sw: { arm: boolean; angle: boolean; horizon: boolean; crashflip: boolean; altHold: boolean } | null;
  at: number[] | null;
  home: number[] | null;
  usedMah: number;
  /** how deep its spheres are in the world's shapes [m] (a drone parked against a wall it was pressed into — DS5's wind) */
  overlap: number;
}
/** its spheres' deepest way into the world's shapes where it stands [m] */
function overlapOf(w: W): number {
  const F = R(w)?.flight;
  if (!F) return 0;
  const list = worldColliders(F.anchor, F.state.p, 2, DRONE_WORLD);
  const [f, l, u] = F.localAxes();
  const K = newContact();
  let most = 0;
  for (const S of collisionSpheres(FPV5_FREESTYLE)) {
    const o = [0, 1, 2].map((k) => S.c[0] * f[k]! + S.c[1] * l[k]! + S.c[2] * u[k]!);
    const p = F.state.p;
    if (deepestContact(list, p[0]! + o[0]!, p[1]! + o[1]!, p[2]! + o[2]!, S.r, K)) most = Math.max(most, K.depth);
  }
  return most;
}
function snap(w: W): Snap {
  const r = R(w);
  const sw = r?.radio.switches;
  return {
    state: stateOf(w),
    armed: !!r?.flight.fc.arming.armed,
    throttle: w.run.c.pilot.throttle,
    sw: sw ? { arm: sw.arm, angle: sw.angle, horizon: sw.horizon, crashflip: sw.crashflip, altHold: sw.altHold } : null,
    at: r ? Array.from(r.flight.position()) : null,
    home: r ? [r.home.lat, r.home.lon] : null,
    usedMah: r?.flight.state.battery.usedMah ?? 0,
    overlap: overlapOf(w),
  };
}

const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const fin = (xs: ArrayLike<number>) => Array.from(xs).every(Number.isFinite);
const NONE = "No drone flown";

function check(w: W, told: string, before?: unknown): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  // (the check after the moment flown is told « <action>:settled »: the machine judges the step once flown — a craft's choice is
  // taken at the next frame)
  const settled = told.endsWith(":settled");
  const action = told.replace(/:settled$/, "");
  const b = before as Snap | undefined;
  const c = w.run.c;
  const r = R(w);
  const now = stateOf(w);
  const flown = !!r && fleet.active === "drone";
  if (r) {
    const F = r.flight;
    const s = F.state;
    // DSIM-1
    if (!fin(s.p) || !fin(s.v) || !fin(s.q) || !fin(s.w) || !fin(s.rotor))
      out.push({ id: "DSIM-1:BOUNDED", why: "a NaN in the drone's state" });
    const v = Math.hypot(s.v[0]!, s.v[1]!, s.v[2]!);
    if (v > 60) out.push({ id: "DSIM-1:BOUNDED", why: `speed ${v.toFixed(1)} m/s` });
    const kvMax = (F.af.motor.kv * F.af.battery.cells * 4.35 * 2 * Math.PI) / 60;
    for (const w_ of s.rotor) if (w_ < -kvMax || w_ > kvMax) out.push({ id: "DSIM-1:BOUNDED", why: `a rotor at ${w_.toFixed(0)} rad/s` });
    const cellV = s.battery.voltage / F.af.battery.cells;
    if (!(cellV >= 2.8 && cellV <= 4.35)) out.push({ id: "DSIM-1:BOUNDED", why: `a cell at ${cellV.toFixed(2)} V` });
    // DSIM-2
    const A = F.fc.arming;
    // (Betaflight disarms at its next loops — the step once flown is judged)
    if (settled && A.armed && !r.radio.switches.arm) out.push({ id: "DSIM-2:ARMING", why: "armed with its switch off" });
    if (A.armed && fleet.active !== "drone") out.push({ id: "DSIM-2:ARMING", why: "armed while parked" });
    if (b && !b.armed && A.armed && b.throttle > 0 && action !== "thrIdle")
      out.push({ id: "DSIM-2:ARMING", why: `armed by « ${action} » with the throttle at ${b.throttle}` });
    if (b && !b.armed && !A.armed && Array.from(F.fc.duty).some((x) => x > 0))
      out.push({ id: "DSIM-2:ARMING", why: "disarmed, its motors commanded" });
    // DSIM-H (DS13): ALT HOLD flies only armed, its switch on, its barometer read, the throttle raised since the arming — in Angle —;
    // its throttle the mixer's only then; its switch answered for what it is
    if (A.altHoldMode) {
      if (!A.armed || !r.radio.switches.altHold || F.fc.altitude === null || !A.throttleRaised)
        out.push({ id: "DSIM-H:ALTHOLD", why: "ALT HOLD flying unarmed, its switch off, no barometer or the throttle never raised" });
      if (!A.angleMode) out.push({ id: "DSIM-H:ALTHOLD", why: "ALT HOLD flying outside Angle" });
    }
    if (!settled && flown && action === "althold" && b?.sw) {
      const on = r.radio.switches.altHold;
      if (on === b.sw.altHold) out.push({ id: "DSIM-H:ALTHOLD", why: "its switch did not flip" });
      const want = on
        ? ["ALT HOLD on: the height held once in the air", "ALT HOLD: the height held — the left stick climbs or descends"]
        : ["ALT HOLD off: the throttle is yours again"];
      if (!want.includes(w.said as string)) out.push({ id: "DSIM-H:ALTHOLD", why: `the switch ${on ? "on" : "off"}, said « ${w.said} »` });
    }
    if (!settled && flown && action === "arm") {
      const on = r.radio.switches.arm;
      const ok = on ? w.said === "Drone armed" || String(w.said).startsWith("Arm switch on — not armed: ") : w.said === "Drone disarmed";
      if (!ok) out.push({ id: "DSIM-2:ARMING", why: `the switch ${on ? "on" : "off"}, said « ${w.said} »` });
    }
  }
  // DSIM-3
  if (action === "release" && b?.sw && r) {
    const sw = r.radio.switches;
    if (sw.crashflip) out.push({ id: "DSIM-3:BACKSPACE", why: "the turtle left on" });
    // (DS13: ALT HOLD an automatism — ⌫ cuts it and says so)
    if (sw.altHold) out.push({ id: "DSIM-3:BACKSPACE", why: "ALT HOLD left on" });
    if (!settled && (w.said as string[]).includes("altitude hold") !== b.sw.altHold)
      out.push({ id: "DSIM-3:BACKSPACE", why: `ALT HOLD ${b.sw.altHold ? "cut but not said" : "said but not on"}` });
    if (sw.arm !== b.sw.arm || sw.angle !== b.sw.angle || sw.horizon !== b.sw.horizon)
      out.push({ id: "DSIM-3:BACKSPACE", why: "⌫ changed the pilot's mode or arm switch" });
    if (!settled && (w.said as string[]).includes("turtle") !== b.sw.crashflip)
      out.push({ id: "DSIM-3:BACKSPACE", why: `the turtle ${b.sw.crashflip ? "cut but not said" : "said but not on"}` });
  }
  // DSIM-4
  if (b && settled) {
    const allowed = DRONE_CRAFT_MACHINE.next(b.state, action as DroneCraftEvent);
    if (!allowed.includes(now)) out.push({ id: "DSIM-4:MACHINE", why: `${b.state} --${action}--> ${now} is not an edge` });
  }
  // DSIM-5
  if (r && !flown) {
    if (c.flownDrone()) out.push({ id: "DSIM-5:ISOLATION", why: "flownDrone() with another craft flown" });
    if (c.droneOsdState() !== null) out.push({ id: "DSIM-5:ISOLATION", why: "the OSD's state given while parked" });
    if (c.droneLens(1.6) !== null) out.push({ id: "DSIM-5:ISOLATION", why: "the FPV lens given while parked" });
    if (c.flightInfo().landed !== c.landed)
      out.push({ id: "DSIM-5:ISOLATION", why: "the parked drone's contact read as the craft flown's" });
    if (settled && !r.flight.onGround) out.push({ id: "DSIM-5:ISOLATION", why: "parked off the ground" });
    if (r.radio.switches.arm || r.radio.switches.crashflip) out.push({ id: "DSIM-5:ISOLATION", why: "parked, a switch left on" });
    if (w.d.state()?.flown) out.push({ id: "DSIM-5:ISOLATION", why: "__bh.drone says it flown" });
  }
  // (an entry for the drone with none flown: refused, said, nothing changed)
  if (
    !settled &&
    b &&
    (b.state === "none" || b.state === "parked") &&
    ["arm", "mode", "acro", "relaunch", "camArm", "turtle", "althold"].includes(action)
  ) {
    const want = action === "camArm" ? false : NONE;
    if (w.said !== want) out.push({ id: "DSIM-5:ISOLATION", why: `« ${action} » with no drone flown said « ${w.said} »` });
    if (action === "camArm" && w.said2 !== NONE)
      out.push({ id: "DSIM-5:ISOLATION", why: `its arm switch's meaning with no drone flown: « ${w.said2} »` });
    const sw = r?.radio.switches;
    if (
      b.sw &&
      sw &&
      (sw.arm !== b.sw.arm ||
        sw.angle !== b.sw.angle ||
        sw.horizon !== b.sw.horizon ||
        sw.crashflip !== b.sw.crashflip ||
        sw.altHold !== b.sw.altHold)
    )
      out.push({ id: "DSIM-5:ISOLATION", why: `« ${action} » with no drone flown changed its switches` });
  }
  if (flown && (c.ourLanded !== null || c.rolling !== null || c.landed || c.local !== null))
    out.push({ id: "DSIM-5:ISOLATION", why: "the craft left's ground carried to the drone" });
  if (settled && action === "take" && b?.state === "parked" && r && b.at && flown) {
    const moved = dist(b.at, r.flight.position());
    // (0.3 s flown after: disarmed on the ground, it stays — but out of a shape it was parked overlapping, by that much: DS4's
    // placement, not a new place; DS5's wind pressed it into a wall as it was parked, 11 Dec 2026)
    if (moved > 0.05 + b.overlap && moved < DRONE_KEEP_M)
      out.push({ id: "DSIM-5:ISOLATION", why: `taken back ${moved.toFixed(2)} m off where parked` });
  }
  // DSIM-M
  if (!settled && flown && b?.sw && (action === "mode" || action === "acro")) {
    const sw = r!.radio.switches;
    const was = b.sw.angle ? "angle" : b.sw.horizon ? "horizon" : "acro";
    const is = sw.angle && !sw.horizon ? "angle" : sw.horizon && !sw.angle ? "horizon" : !sw.angle && !sw.horizon ? "acro" : "both";
    const want = action === "acro" ? "acro" : ({ angle: "horizon", horizon: "acro", acro: "angle" } as const)[was];
    if (is !== want) out.push({ id: "DSIM-M:MODES", why: `« ${action} » from ${was}: ${is}, not ${want}` });
  }
  // DSIM-R
  if (!settled && flown && (action === "relaunch" || (action === "take" && b?.state !== "air"))) {
    // (the camera's craft the drone at once: paused, no frame would pose it)
    const P = c.activePoseNow();
    const p = r!.flight.position();
    const X = fromBodyFixed("earth", [p[0]! / M_METRES, p[1]! / M_METRES, p[2]! / M_METRES], c.nowTime());
    const off = P ? dist(P.X, X) * M_METRES : Number.POSITIVE_INFINITY;
    if (off > 0.01) out.push({ id: "DSIM-R:RELAUNCH", why: `« ${action} »: the camera's craft ${off.toFixed(3)} m off the drone` });
  }
  if (action === "relaunch" && b && b.state !== "none" && b.state !== "parked" && r) {
    const F = r.flight;
    if (F.fc.arming.armed) out.push({ id: "DSIM-R:RELAUNCH", why: "armed after the relaunch" });
    if (!F.onGround) out.push({ id: "DSIM-R:RELAUNCH", why: "off the ground after the relaunch" });
    if (F.state.battery.usedMah > 0.5) out.push({ id: "DSIM-R:RELAUNCH", why: `${F.state.battery.usedMah.toFixed(2)} mAh used` });
    if (r.armedS !== 0) out.push({ id: "DSIM-R:RELAUNCH", why: "its timer not at 0" });
    if (b.home && (r.home.lat !== b.home[0] || r.home.lon !== b.home[1]))
      out.push({ id: "DSIM-R:RELAUNCH", why: "set down elsewhere than where it was set down" });
    if (!settled) {
      if (r.radio.switches.crashflip) out.push({ id: "DSIM-R:RELAUNCH", why: "its turtle switch left on" });
      if (c.pilot.throttle !== 0) out.push({ id: "DSIM-R:RELAUNCH", why: `the throttle at ${c.pilot.throttle}` });
      const hh = F.geodetic().h - r.homeH;
      if (Math.abs(hh) > 0.01) out.push({ id: "DSIM-R:RELAUNCH", why: `${hh.toFixed(2)} m over its take-off` });
      const [f] = F.localAxes();
      const n = Math.hypot(f[0], f[1]) || 1;
      if ((r.view.h[0] * f[0] + r.view.h[1] * f[1]) / n < 0.999)
        out.push({ id: "DSIM-R:RELAUNCH", why: "the views' heading not its nose's" });
    }
  }
  // DSIM-C (DS4)
  if (r) {
    const F = r.flight;
    const k = newContact();
    if (
      worldColliders(F.anchor, F.state.p, 2, DRONE_WORLD).some((x) =>
        sphereContact(x, F.state.p[0]!, F.state.p[1]!, F.state.p[2]!, 1e-3, k),
      )
    )
      out.push({ id: "DSIM-C:COLLIDE", why: `its centre inside a wall (${k.depth.toFixed(2)} m in)` });
    for (const h of F.state.propHealth) if (!(h >= 0 && h <= 1)) out.push({ id: "DSIM-C:COLLIDE", why: `a prop's health ${h}` });
    if (settled && action === "relaunch" && flown && F.state.propHealth.some((h) => h !== 1))
      out.push({ id: "DSIM-C:COLLIDE", why: "relaunched with a damaged prop" });
  }
  // DSIM-7 (DS11)
  out.push(...netCheck(c, flown));
  return out;
}

/** DSIM-7:NET — what the room is sent of the drone: nothing unless it is flown; flown, its place the drone's (not the jet's), armed as
 *  its controller is, its airframe its own, its rotors over their hover and its props as its flight's, within the wire's bounds — and
 *  read back from the wire as the drone, its rotors within their step. */
function netCheck(c: Run["c"], flown: boolean): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const bad = (why: string) => out.push({ id: "DSIM-7:NET", why });
  const N = c.droneNet();
  const R_ = c.droneRun;
  if (!flown) {
    if (N) bad("a drone's visual sent while it is not flown");
    return out;
  }
  if (!N || !R_) return bad("the drone flown, nothing to send"), out;
  const F = R_.flight;
  if (N.armed !== F.fc.arming.armed) bad(`sent ${N.armed ? "armed" : "disarmed"}, its controller ${F.fc.arming.armed ? "armed" : "not"}`);
  if (AIRFRAME_PRESETS[N.drone.preset]?.id !== F.af.id) bad(`its airframe sent as ${N.drone.preset}, flown ${F.af.id}`);
  const own = c.netOwnState();
  const p = F.position();
  const off = own ? Math.hypot(own.p[0] - p[0], own.p[1] - p[1], own.p[2] - p[2]) : Infinity;
  if (!own || own.frame !== 0 || own.body !== 0 || !(off < 0.05)) bad(`its place sent ${off.toFixed(2)} m from the drone`);
  const hover = hoverOmegaOf(F.af);
  N.drone.rotors.forEach((x, i) => {
    if (!(x >= 0 && x <= 6.5535)) bad(`rotor ${i} sent at ${x} of its hover`);
    if (Math.abs(x - Math.max(0, F.state.rotor[i] ?? 0) / hover) > 1e-9)
      bad(`rotor ${i} sent ${x}, its flight's ${F.state.rotor[i]! / hover}`);
  });
  N.drone.health.forEach((h, i) => {
    if (h !== F.state.propHealth[i]) bad(`prop ${i} sent ${h}, its flight's ${F.state.propHealth[i]}`);
  });
  if (!(N.drone.wash >= 0 && Number.isFinite(N.drone.wash))) bad(`its wash ${N.drone.wash}`);
  if (!(N.sticks.throttle >= 0 && N.sticks.throttle <= 1)) bad(`its throttle ${N.sticks.throttle}`);
  const s = decodeCraft(
    encodeCraft({
      slot: 0,
      seq: 0,
      t: 1,
      frame: 0,
      body: 0,
      kind: kindIndex("drone"),
      flags: N.armed ? F_ARMED : 0,
      p: (own?.p ?? [0, 0, 0]) as [number, number, number],
      v: [0, 0, 0],
      q: [0, 0, 0, 1],
      w: [0, 0, 0],
      a: [0, 0, 0],
      vis: { ...emptyVisual(), ...N.sticks, drone: N.drone },
    }),
  );
  if (!s || kindOf(s.kind) !== "drone" || !s.vis.drone) bad("its sample not read back as a drone");
  else if (s.vis.drone.rotors.some((x, i) => Math.abs(x - Math.min(6.5535, N.drone.rotors[i]!)) > 0.5e-4)) bad("its rotors not read back");
  return out;
}

function setup(): W {
  resetFlights();
  setGroundRelief("earth", () => GROUND_M);
  setSceneryContact(() => COURT);
  const g = ourGroundPose("earth", EDWARDS.lat, EDWARDS.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  const tool = gameTools({ drone: d, log: () => [] } as unknown as GameHost).find((t) => t.name === "drone")!;
  // (TARS's tool is asynchronous by its `act` wrapper; its work is synchronous — the promise is its answer only)
  const tars = (a: Record<string, unknown>) => tool.run(a, new AbortController().signal);
  return { run, d, tars, said: null };
}

const steps: { from: DroneCraftState; event: DroneCraftEvent; to: DroneCraftState }[] = [];
const judge = (w: W, action: string, before: unknown) => {
  const b = before as Snap | undefined;
  if (b && action.endsWith(":settled"))
    steps.push({ from: b.state, event: action.replace(/:settled$/, "") as DroneCraftEvent, to: stateOf(w) });
  return check(w, action, before);
};

describe("the flown drone explored (DS2f)", () => {
  test("DSIM-1…5, M and R over every order of the pilot's entries, each step an edge of the machine", () => {
    const report = explore<W>({
      setup,
      actions: ACTIONS,
      depth: DEPTH,
      key: (w) => {
        const r = R(w);
        const sw = r?.radio.switches;
        return [
          stateOf(w),
          w.run.c.pilot.throttle > 0 ? "thr" : "idle",
          sw ? (sw.angle ? "ang" : sw.horizon ? "hor" : "acro") : "-",
          sw?.arm ? "sw" : "-",
          sw?.crashflip ? "flip" : "-",
          r ? (r.flight.fc.arming.reasons().includes("BOOT_GRACE_TIME") ? "grace" : "booted") : "-",
        ].join("|");
      },
      before: (w) => snap(w),
      check: judge,
      settle: (w) => w.run.fly(STEP_S),
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    // (the drone flown, armed, airborne, parked and taken back: reached within the depth)
    const states = new Set([...report.reached.keys()].map((k) => k.split("|")[0]));
    expect([...states].sort()).toEqual(["air", "armed", "disarmed", "none", "parked"].sort());
    console.log(`  drone: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_020_000);

  test("DSIM-1…5, M and R along the deep paths (beyond the depth)", () => {
    const bad: string[] = [];
    for (const path of DEEP_PATHS) {
      const w = setup();
      let movedAway = 0;
      for (const id of path) {
        const a = ACTIONS.find((x) => x.id === id)!;
        const b = snap(w);
        a.run(w);
        for (const x of judge(w, id, b)) bad.push(`${x.id} ${x.why} ← ${path.join(" ")}`);
        w.run.fly(STEP_S);
        for (const x of judge(w, `${id}:settled`, b)) bad.push(`${x.id} ${x.why} ← ${path.join(" ")} (settled)`);
        if (id === "fwd" && b.at && R(w)) movedAway = Math.max(movedAway, dist(b.at, R(w)!.flight.position()));
      }
      // (the key W flew it: the take-back's and the relaunch's checks above judged a drone that moved)
      if (path.includes("fwd") && movedAway < 3) bad.push(`W held moved it only ${movedAway.toFixed(2)} m ← ${path.join(" ")}`);
    }
    expect(bad).toEqual([]);
  }, 1_020_000);

  test("the machine's edges the walk took (its coverage, listed)", () => {
    const cov = coverageOf(DRONE_CRAFT_MACHINE, new Set(steps.map((s) => edgeKey(s.from, s.event, s.to))));
    console.log(`  drone-craft: ${cov.covered.length}/${cov.total} edges taken; holes: ${cov.holes.join(", ")}`);
    expect(cov.strays).toEqual([]);
    expect(cov.holes).toEqual(Object.keys(DRONE_CRAFT_UNTAKEN).sort());
  });
});

export const DRONE_CRAFT_UNTAKEN: Record<string, string> = {
  "air --acro--> armed": LANDING,
  "air --althold--> armed": LANDING,
  "air --camArm--> armed": LANDING,
  "air --fwd--> armed": LANDING,
  "armed --camArm--> air": LIFT,
  "armed --fwd--> air": LIFT,
  "air --mode--> armed": LANDING,
  "air --release--> armed": LANDING,
  "air --thrIdle--> armed": LANDING,
  "air --thrUp--> armed": LANDING,
  "air --turtle--> armed": LANDING,
  "air --wait--> armed": LANDING,
  "armed --acro--> air": LIFT,
  "armed --althold--> air": LIFT,
  "armed --mode--> air": LIFT,
  "armed --release--> air": LIFT,
  "armed --thrIdle--> air": LIFT,
  "armed --turtle--> air": LIFT,
  "armed --wait--> air": LIFT,
  "armed --thrUp--> armed": "the throttle at 0.7 lifts the 5″ within the step (0.3 s): it never stays on the ground",
};

// ---------------------------------------------------------------------------------------------------------------------------- DS6
// DSIM-6:TUNING — a setting changed (the player's Paramètres and Labo, TARS's set_settings: one store, `settings`) is taken when
// Betaflight takes it, whatever the order of the entries: one frame on, the rates and the gains its controller flies are the
// settings' own (the pending craft's numbers aside), the rates' ends `__bh.drone.state()` says are those flown; its airframe, loop
// and filters those it was made with, `tuningPending` exactly when the settings' differ; relaunched or taken back, made with them.

/** the settings' entries: a rate (and its kind), a gain, the airframe and the loop — each flipped between two values */
const TUNE_ACTIONS: readonly ExploreAction<W>[] = [
  { id: "take", run: (w) => (w.said = w.d.fly()) },
  { id: "jet", run: (w) => (w.run.c.s.vessel = "f35") },
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "thrUp", run: (w) => (w.run.c.pilot.throttle = 0.7) },
  { id: "wait", run: (w) => w.run.fly(5) },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  {
    id: "setRate",
    run: (w) => {
      const s = w.run.c.s;
      s.droneRollRate = s.droneRollRate === 67 ? 120 : 67;
      s.droneRatesType = s.droneRatesType === "actual" ? "betaflight" : "actual";
    },
  },
  { id: "setGain", run: (w) => (w.run.c.s.droneRollP = w.run.c.s.droneRollP === 45 ? 70 : 45) },
  {
    id: "setCraft",
    run: (w) => {
      const s = w.run.c.s;
      s.droneDryMassG = s.droneDryMassG === 441 ? 600 : 441;
      s.droneLoopKhz = s.droneLoopKhz === "8" ? "4" : "8";
    },
  },
];

function tuneCheck(w: W, told: string, before?: unknown): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const r = R(w);
  if (!r || fleet.active !== "drone" || !told.endsWith(":settled")) return out;
  const bad = (why: string) => out.push({ id: "DSIM-6:TUNING", why: `${told}: ${why}` });
  const s = w.run.c.s;
  const now = tuningFrom(s);
  const F = r.flight;
  // (the live parts: the settings', the craft's own numbers those it was made with)
  const live = { ...now };
  for (const t of TUNING_NUMBERS) if (t.part === "craft") live[t.key] = r.craft[t.key];
  live.droneLoopKhz = r.craft.droneLoopKhz;
  live.dronePreset = r.craft.dronePreset;
  const cfg = fcConfigOf(live);
  const made = fcConfigOf(r.craft);
  if (!Bun.deepEquals(F.fc.config.rates, cfg.rates)) bad("its rates not the settings'");
  if (!Bun.deepEquals(F.fc.config.pid, cfg.pid)) bad("its gains not the settings'");
  // (what flies, not the configuration's record: the RC processor's rate profile and full-stick rates, the PID's gains — those a
  // controller freshly made from the settings has)
  if (!Bun.deepEquals(F.fc.rc.flownRates, cfg.rates)) bad("its RC processor flies other rates");
  const fresh = new PidController(cfg.pid, made.looptimeUs);
  for (const k of ["Kp", "Ki", "Kd", "Kf"] as const) if (!Bun.deepEquals(F.fc.pid[k], fresh[k])) bad(`its PID flies other gains (${k})`);
  if (F.fc.config.looptimeUs !== made.looptimeUs || !Bun.deepEquals(F.fc.config.gyro, made.gyro))
    bad("its loop or gyro filter not those it was made with");
  if (!Bun.deepEquals(F.af, airframeOf(r.craft))) bad("its airframe not the one it was made with");
  const st = w.d.state()!;
  const pending = tuningChanges(r.craft, now).has("craft");
  if (st.tuningPending !== pending) bad(`pending said ${st.tuningPending}, ${pending}`);
  for (const a of [0, 1, 2] as const)
    if (Math.abs(st.tuning.maxRateDps[a] - maxRate(cfg.rates, a)) > 1e-9 || F.fc.rc.maxRcRate[a] !== st.tuning.maxRateDps[a])
      bad(`axis ${a}'s rate said is not flown`);
  // (taken: from parked or none — taken while flown is nothing to do, its settings as pending as they were)
  const taken = told === "take:settled" && (before === "parked" || before === "none");
  if ((told === "relaunch:settled" || taken) && pending) bad("relaunched or taken, its settings still pending");
  return out;
}

describe("the drone's settings explored (DS6, DSIM-6)", () => {
  test("DSIM-6 over every order of the settings' entries, the flight's and the craft's", () => {
    const report = explore<W>({
      setup,
      actions: TUNE_ACTIONS,
      depth: 4,
      key: (w) => {
        const r = R(w);
        const s = w.run.c.s;
        return [
          stateOf(w),
          w.run.c.pilot.throttle > 0 ? "thr" : "idle",
          r?.radio.switches.arm ? "sw" : "-",
          s.droneRollRate,
          s.droneRollP,
          s.droneDryMassG,
          r ? r.craft.droneDryMassG : "-",
        ].join("|");
      },
      before: (w) => stateOf(w),
      check: tuneCheck,
      settle: (w) => w.run.fly(STEP_S),
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    console.log(`  drone settings: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_020_000);

  test("its witnesses: the rates not taken in flight, a craft taken in flight, a relaunch that leaves it pending — each seen", () => {
    const w = setup();
    w.d.fly();
    w.run.fly(0.3);
    const r = R(w)!;
    // (the rates set, not taken: its controller left as it was)
    w.run.c.s.droneRollRate = 120;
    const retune = r.flight.fc.retune;
    r.flight.fc.retune = () => {};
    w.run.fly(STEP_S);
    expect(tuneCheck(w, "setRate:settled").map((x) => x.why)).toContain("setRate:settled: its rates not the settings'");
    // (the witness's negative: its retune back, a rate set again — taken)
    r.flight.fc.retune = retune;
    w.run.c.s.droneRollRate = 90;
    w.run.fly(STEP_S);
    expect(tuneCheck(w, "setRate:settled")).toEqual([]);
    // (its configuration's record taken but not what flies: the RC processor's rates, the PID's gains left as they were — the
    // record alone would pass; what flies is read)
    const setRates = r.flight.fc.rc.setRates;
    const setGains = r.flight.fc.pid.setGains;
    r.flight.fc.rc.setRates = () => {};
    r.flight.fc.pid.setGains = () => {};
    w.run.c.s.droneRollRate = 110;
    w.run.c.s.droneRollP = 60;
    w.run.fly(STEP_S);
    const flown = tuneCheck(w, "setRate:settled").map((x) => x.why);
    expect(flown).toContain("setRate:settled: its RC processor flies other rates");
    expect(flown).toContain("setRate:settled: its PID flies other gains (Kp)");
    expect(flown).toContain("setRate:settled: axis 0's rate said is not flown");
    r.flight.fc.rc.setRates = setRates;
    r.flight.fc.pid.setGains = setGains;
    w.run.c.s.droneRollRate = 100;
    w.run.c.s.droneRollP = 61;
    w.run.fly(STEP_S);
    expect(tuneCheck(w, "setRate:settled")).toEqual([]);
    // (a craft's number taken in flight — its airframe changed under it)
    w.run.c.s.droneDryMassG = 600;
    w.run.fly(STEP_S);
    r.craft = tuningFrom(w.run.c.s);
    expect(tuneCheck(w, "setCraft:settled").map((x) => x.why)).toContain("setCraft:settled: its airframe not the one it was made with");
    // (a relaunch that left it pending)
    r.craft = { ...r.craft, droneDryMassG: 441 };
    expect(tuneCheck(w, "relaunch:settled", "disarmed").map((x) => x.why)).toContain(
      "relaunch:settled: relaunched or taken, its settings still pending",
    );
  });
});

// ---------------------------------------------------------------------------------------------------------------------------- DS7
// DSIM-P:PHOTO — the photo drone (dronePreset, drone/photo.ts), whatever the order of its entries (the preset chosen and back, the
// relaunch, the pad's centred throttle and its sticks, its modes by F and by TARS, its gimbal, ⌫): it flies a photo drone exactly
// when it was made from a photo preset — its pilot there, its controller fed Angle and never the turtle; its gimbal within
// −90…+60°; its mode one of its four, kept by ⌫ (DSIM-3), its holds let go by ⌫ and said (DS12); __bh's state saying it (`photo` not null) and the lens stabilised; no
// FPV mode taken by it. Its state bounded (DSIM-1). (13 Dec 2026) Its heading held: in the air, its heading held before a step that
// asks no turn — its sticks sideways, forward, let go, its modes, its gimbal —, the heading turned by less than 1° (e2e
// drone-photo-yaw: a sideways travelling turned it 7.6° then 13.7°); ⌫ lets its heading's hold go too.

const PAD0 = { roll: 0, pitch: 0, yaw: 0, throttle: 0, climb: 0, gimbal: 0, pressed: [] as never[] };
const PHOTO_ACTIONS: readonly ExploreAction<W>[] = [
  { id: "take", run: (w) => (w.said = w.d.fly()) },
  {
    id: "preset",
    run: (w) => (w.run.c.s.dronePreset = w.run.c.s.dronePreset === "photo-720" ? "fpv5-freestyle" : "photo-720"),
  },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "climb", run: (w) => (w.run.c.dronePadOut = { ...PAD0, climb: 1 }) },
  { id: "forward", run: (w) => (w.run.c.dronePadOut = { ...PAD0, pitch: 1, gimbal: -1 }) },
  { id: "sideways", run: (w) => (w.run.c.dronePadOut = { ...PAD0, roll: 1 }) },
  { id: "letGo", run: (w) => (w.run.c.dronePadOut = { ...PAD0 }) },
  { id: "mode", run: (w) => (w.said = w.run.c.droneSystem("mode")) },
  { id: "tarsAtti", run: (w) => (w.said = w.tars({ action: "mode", mode: "atti" })) },
  { id: "fpvMode", run: (w) => (w.said = w.d.mode("acro")) },
  { id: "gimbalUp", run: (w) => (w.said = w.d.gimbal(200)) },
  { id: "release", run: (w) => (w.said = w.run.c.releaseFlight()) },
];

function photoCheck(w: W, told: string, before?: unknown): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const r = R(w);
  // (DS12, §10 « ⌫ : tenues coupées, dites » — right after the key, before it flies again and holds anew where it is: its place and
  // its height let go, and said when one was held)
  const nav0 = r?.flight.nav;
  if (nav0 && fleet.active === "drone" && told === "release") {
    if (nav0.hold || nav0.holdH !== null || nav0.holdPsi !== null) out.push({ id: "DSIM-P:PHOTO", why: "release: ⌫ left its hold on" });
    const said = Array.isArray(w.said) && w.said.includes(t("position hold"));
    if ((before as { held?: boolean } | undefined)?.held && !said)
      out.push({ id: "DSIM-P:PHOTO", why: "release: its hold let go, not said" });
  }
  if (!r || fleet.active !== "drone" || !told.endsWith(":settled")) return out;
  const bad = (why: string) => out.push({ id: "DSIM-P:PHOTO", why: `${told}: ${why}` });
  const F = r.flight;
  const photo = presetOf(r.craft.dronePreset).family === "photo";
  if (photo !== !!F.nav) bad(`made from ${r.craft.dronePreset}, its pilot ${F.nav ? "there" : "absent"}`);
  if (F.af !== airframeOf(r.craft) && !Bun.deepEquals(F.af, airframeOf(r.craft))) bad("its airframe not its preset's");
  const st = w.d.state()!;
  if ((st.photo !== null) !== photo) bad(`__bh's photo state ${st.photo ? "said" : "absent"}`);
  if (!fin(F.state.p) || !fin(F.state.v) || !fin(F.state.q)) bad("its state not finite");
  if (F.nav) {
    if (!F.navRadio.switches.angle || F.navRadio.switches.horizon) bad("its controller not fed Angle");
    if (F.navRadio.switches.crashflip || r.radio.switches.crashflip) bad("its turtle on");
    if (!PHOTO_MODES.includes(F.nav.mode)) bad(`its mode ${F.nav.mode}`);
    const g = r.gimbalDeg ?? 0;
    if (!(g >= GIMBAL_MIN_DEG && g <= GIMBAL_MAX_DEG)) bad(`its gimbal at ${g}°`);
    if (st.photo && st.photo.gimbalDeg !== g) bad("its gimbal said is not its own");
    const b = before as { mode?: string; heading?: number | null; headingHeld?: boolean } | undefined;
    if (told === "release:settled" && b?.mode && b.mode !== F.nav.mode) bad(`⌫ changed its mode ${b.mode} → ${F.nav.mode}`);
    // (its heading held through a step that asks no turn, in the air before and after)
    const still = ["sideways", "forward", "letGo", "climb", "mode", "tarsAtti", "gimbalUp"].map((a) => `${a}:settled`);
    if (still.includes(told) && b?.headingHeld && typeof b.heading === "number" && !F.onGround) {
      const turned = Math.abs(((st.headingDeg - b.heading + 540) % 360) - 180);
      if (turned > 1) bad(`its heading turned ${turned.toFixed(2)}°, none asked`);
    }
    if (told === "fpvMode:settled" && b?.mode && b.mode !== F.nav.mode) bad("an FPV mode taken by a photo drone");
    w.run.c.s.ship = true;
    w.run.c.s.shipMount = "cockpit";
    const L = w.run.c.droneLens(1);
    if (!L?.stabilised || L.tiltDeg !== g) bad("its lens not its gimbal's");
  }
  return out;
}

const photoBefore = (w: W) => {
  const r = R(w);
  const nav = r?.flight.nav;
  return {
    state: stateOf(w),
    mode: nav?.mode,
    held: !!nav && (!!nav.hold || nav.holdH !== null || nav.holdPsi !== null),
    heading: r && fleet.active === "drone" ? (w.d.state()?.headingDeg ?? null) : null,
    headingHeld: !!nav && nav.holdPsi !== null && !r!.flight.onGround,
  };
};

describe("the photo drone explored (DS7, DSIM-P)", () => {
  test("DSIM-P over every order of its entries: the preset, the relaunch, its sticks, its modes, its gimbal, ⌫", () => {
    const report = explore<W>({
      setup: () => {
        const w = setup();
        w.run.c.s.dronePreset = "photo-720";
        w.run.c.dronePadOut = { ...PAD0 };
        return w;
      },
      actions: PHOTO_ACTIONS,
      depth: 4,
      key: (w) => {
        const r = R(w);
        const F = r?.flight;
        return [
          stateOf(w),
          w.run.c.s.dronePreset,
          r?.craft.dronePreset ?? "-",
          F?.nav?.mode ?? "-",
          Math.round(r?.gimbalDeg ?? 0),
          w.run.c.dronePadOut ? `${w.run.c.dronePadOut.climb}${w.run.c.dronePadOut.pitch}${w.run.c.dronePadOut.roll}` : "-",
          F && !F.onGround ? "air" : "ground",
        ].join("|");
      },
      before: photoBefore,
      check: photoCheck,
      settle: (w) => w.run.fly(STEP_S),
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    console.log(`  photo drone: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_020_000);

  test("its witnesses: a pilot that feeds Horizon, a gimbal past its stop, ⌫ that changes the mode, an FPV mode taken — each seen", () => {
    const w = setup();
    w.run.c.s.dronePreset = "photo-720";
    w.d.fly();
    w.run.fly(STEP_S);
    const r = R(w)!;
    expect(photoCheck(w, "take:settled")).toEqual([]);
    const nav = r.flight.nav!;
    // (its pilot writing Horizon: seen)
    const update = nav.update.bind(nav);
    nav.update = (...a) => {
      update(...a);
      a[4].switches.horizon = true;
    };
    w.run.fly(STEP_S);
    expect(photoCheck(w, "mode:settled").map((x) => x.why)).toContain("mode:settled: its controller not fed Angle");
    nav.update = update;
    w.run.fly(STEP_S);
    expect(photoCheck(w, "mode:settled")).toEqual([]);
    // (a gimbal past its stop: seen)
    r.gimbalDeg = 75;
    expect(photoCheck(w, "gimbalUp:settled").map((x) => x.why)).toContain("gimbalUp:settled: its gimbal at 75°");
    r.gimbalDeg = 0;
    // (⌫ that changed the mode, an FPV mode taken: seen against the mode before)
    nav.mode = "sport";
    expect(photoCheck(w, "release:settled", { mode: "normal" }).map((x) => x.why)).toContain(
      "release:settled: ⌫ changed its mode normal → sport",
    );
    expect(photoCheck(w, "fpvMode:settled", { mode: "normal" }).map((x) => x.why)).toContain(
      "fpvMode:settled: an FPV mode taken by a photo drone",
    );
    // (⌫ that leaves the hold on, or lets it go unsaid: seen; let go and said: nothing — DS12)
    nav.mode = "normal";
    nav.hold = [0, 0];
    w.said = [];
    expect(photoCheck(w, "release", { held: true }).map((x) => x.why)).toEqual([
      "release: ⌫ left its hold on",
      "release: its hold let go, not said",
    ]);
    w.said = w.run.c.releaseFlight();
    expect(photoCheck(w, "release", { held: true })).toEqual([]);
    expect(nav.hold).toBeNull();
    // (⌫ that leaves its heading held: seen — 13 Dec 2026)
    nav.holdPsi = 0;
    expect(photoCheck(w, "release", { held: false }).map((x) => x.why)).toEqual(["release: ⌫ left its hold on"]);
    nav.holdPsi = null;
    // (its heading turned under its hold, none asked: seen; the same heading: nothing — the drone in the air for it)
    r.flight.onGround = false;
    const h = w.d.state()!.headingDeg;
    expect(photoCheck(w, "sideways:settled", { mode: nav.mode, heading: h + 5, headingHeld: true }).map((x) => x.why)).toContain(
      "sideways:settled: its heading turned 5.00°, none asked",
    );
    expect(photoCheck(w, "sideways:settled", { mode: nav.mode, heading: h, headingHeld: true })).toEqual([]);
    // (not held before — a turn asked, or on the ground —: not judged)
    expect(photoCheck(w, "sideways:settled", { mode: nav.mode, heading: h + 5, headingHeld: false })).toEqual([]);
    // (its pilot gone from a photo drone: seen)
    r.flight.nav = null;
    expect(photoCheck(w, "take:settled").map((x) => x.why)).toContain("take:settled: made from photo-720, its pilot absent");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------- DS8
// DSIM-F:FAMILY — the whoops and the long range (dronePreset → whoop-65, cinewhoop-3, longrange-7), whatever the order of their
// entries (the preset cycled, the relaunch, armed, the throttle up and down, ⌫, the modes): it flies the airframe it was made from —
// an FPV's, no photo pilot —; its pack's voltage within [0, its cells' full], its current finite (the pack solved with the motors,
// dynamics.ts packVoltage: the 7″'s swung to 0 V and 237 A); the way home (DSIM-F:HOME) given by __bh and the OSD exactly when its
// family has a GPS — the 7″ —, its distance finite and ≥ 0, its direction within ±180°, the OSD's the same; its chase at its size.

const FAMILIES = ["whoop-65", "cinewhoop-3", "longrange-7", "fpv5-freestyle"] as const;
const FAMILY_ACTIONS: readonly ExploreAction<W>[] = [
  { id: "take", run: (w) => (w.said = w.d.fly()) },
  {
    id: "preset",
    run: (w) => {
      const i = FAMILIES.indexOf(w.run.c.s.dronePreset as (typeof FAMILIES)[number]);
      w.run.c.s.dronePreset = FAMILIES[(i + 1) % FAMILIES.length]!;
    },
  },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "thrUp", run: (w) => (w.run.c.pilot.throttle = 0.8) },
  { id: "thrDown", run: (w) => (w.run.c.pilot.throttle = 0) },
  { id: "mode", run: (w) => (w.said = w.run.c.droneSystem("mode")) },
  { id: "release", run: (w) => (w.said = w.run.c.releaseFlight()) },
];

function familyCheck(w: W, told: string): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const r = R(w);
  if (!r || fleet.active !== "drone" || !told.endsWith(":settled")) return out;
  const bad = (id: string, why: string) => out.push({ id, why: `${told}: ${why}` });
  const F = r.flight;
  const want = airframeOf(r.craft);
  if (F.af.id !== want.id || F.af.mass !== want.mass) bad("DSIM-F:FAMILY", `flies ${F.af.id}, made from ${r.craft.dronePreset}`);
  if (F.nav) bad("DSIM-F:FAMILY", "a photo pilot on an FPV drone");
  const B = F.state.battery;
  const full = F.af.battery.cells * 4.4;
  if (!(B.voltage >= 0 && B.voltage <= full) || !Number.isFinite(B.current)) {
    bad("DSIM-F:FAMILY", `its pack at ${B.voltage.toFixed(2)} V, ${B.current.toFixed(1)} A`);
  }
  const st = w.d.state()!;
  const gps = hasGps(F.af);
  if ((st.home !== null) !== gps) bad("DSIM-F:HOME", `the way home ${st.home ? "given" : "absent"} on ${F.af.family}`);
  const osd = w.run.c.droneOsdState()!;
  if (!!osd.home !== gps) bad("DSIM-F:HOME", `the OSD's way home ${osd.home ? "shown" : "absent"} on ${F.af.family}`);
  if (st.home) {
    const h = st.home;
    if (!(h.distM >= 0 && Number.isFinite(h.distM)) || !(Math.abs(h.relDeg) <= 180)) {
      bad("DSIM-F:HOME", `home ${h.distM} m, ${h.relDeg}°`);
    }
    if (osd.home && (osd.home.distM !== h.distM || osd.home.relDeg !== h.relDeg)) bad("DSIM-F:HOME", "the OSD's way home not __bh's");
  }
  if (Math.abs(chaseScale(F.af) - Math.min(3, Math.max(1 / 3, F.af.radius / FPV5_FREESTYLE.radius))) > 1e-12) {
    bad("DSIM-F:FAMILY", "its chase not at its size");
  }
  // (DS9, DSIM-S:SOUND — its sound: a voice per rotor, finite and ≥ 0, each blade rate its rotor's turns × its blades, silent
  // where its rotor is still; parked: none — checked at parking by DSIM-5's world, here flown)
  const snd = w.run.c.droneSound();
  if (!snd || snd.rotors.length !== F.af.rotors.length) bad("DSIM-S:SOUND", `its voices ${snd?.rotors.length ?? "none"}`);
  else
    snd.rotors.forEach((v, i) => {
      const vals = [v.revHz, v.bpfHz, v.motorHz, v.tone, v.whine, v.noise, v.noiseHz, v.wobble];
      if (!vals.every((x) => Number.isFinite(x) && x >= 0)) bad("DSIM-S:SOUND", `rotor ${i}'s voice not finite`);
      const om = Math.max(0, F.state.rotor[i]!);
      if (Math.abs(v.revHz - om / (2 * Math.PI)) > 1e-9) bad("DSIM-S:SOUND", `rotor ${i} heard at another speed`);
      if (om === 0 && (v.tone > 0 || v.noise > 0 || v.whine > 0)) bad("DSIM-S:SOUND", `rotor ${i} still but heard`);
    });
  return out;
}

describe("the whoops and the long range explored (DS8, DSIM-F)", () => {
  test("DSIM-F over every order of their entries: the preset, the relaunch, arming, the throttle, the modes, ⌫", () => {
    const report = explore<W>({
      setup: () => {
        const w = setup();
        w.run.c.s.dronePreset = "longrange-7";
        return w;
      },
      actions: FAMILY_ACTIONS,
      depth: 5,
      key: (w) => {
        const r = R(w);
        const F = r?.flight;
        return [
          stateOf(w),
          w.run.c.s.dronePreset,
          r?.craft.dronePreset ?? "-",
          Math.round(w.run.c.pilot.throttle * 10),
          F && !F.onGround ? "air" : "ground",
        ].join("|");
      },
      check: familyCheck,
      settle: (w) => w.run.fly(STEP_S),
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    console.log(`  families: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_020_000);

  test("its witnesses: a way home on a whoop, none on the 7″, an OSD that says another, a pack at 0 V swinging — each seen", () => {
    const w = setup();
    w.run.c.s.dronePreset = "longrange-7";
    w.d.fly();
    w.run.fly(STEP_S);
    const r = R(w)!;
    expect(r.flight.af.id).toBe("longrange-7");
    expect(familyCheck(w, "take:settled")).toEqual([]);
    // (the OSD's way home not __bh's: seen)
    const osd = w.run.c.droneOsdState.bind(w.run.c);
    w.run.c.droneOsdState = () => {
      const o = osd()!;
      return { ...o, home: { distM: (o.home?.distM ?? 0) + 5, relDeg: 0 } };
    };
    expect(familyCheck(w, "take:settled").map((x) => x.why)).toContain("take:settled: the OSD's way home not __bh's");
    // (none shown on the 7″: seen)
    w.run.c.droneOsdState = () => ({ ...osd()!, home: undefined });
    expect(familyCheck(w, "take:settled").map((x) => x.why)).toContain("take:settled: the OSD's way home absent on longrange");
    w.run.c.droneOsdState = osd;
    // (a voice off its rotor's speed, a still rotor heard: seen)
    const heard = w.run.c.droneSound.bind(w.run.c);
    w.run.c.droneSound = () => {
      const s = heard()!;
      return { ...s, rotors: s.rotors.map((v, i) => (i === 1 ? { ...v, revHz: v.revHz * 1.1 + 1 } : v)) };
    };
    expect(familyCheck(w, "take:settled").map((x) => x.why)).toContain("take:settled: rotor 1 heard at another speed");
    w.run.c.droneSound = () => null;
    expect(familyCheck(w, "take:settled").map((x) => x.why)).toContain("take:settled: its voices none");
    w.run.c.droneSound = heard;
    const spin = r.flight.state.rotor[2]!;
    r.flight.state.rotor[2] = 0;
    w.run.c.droneSound = () => {
      const s = heard()!;
      return { ...s, rotors: s.rotors.map((v, i) => (i === 2 ? { ...v, tone: 0.5 } : v)) };
    };
    expect(familyCheck(w, "take:settled").map((x) => x.why)).toContain("take:settled: rotor 2 still but heard");
    w.run.c.droneSound = heard;
    r.flight.state.rotor[2] = spin;
    // (a pack swung past its cells' full: seen)
    const v = r.flight.state.battery.voltage;
    r.flight.state.battery.voltage = 40;
    expect(familyCheck(w, "take:settled").some((x) => x.why.startsWith("take:settled: its pack at 40.00 V"))).toBe(true);
    r.flight.state.battery.voltage = v;
    // (a whoop given a way home: seen)
    w.run.c.s.dronePreset = "whoop-65";
    w.run.c.droneRelaunch();
    w.run.fly(STEP_S);
    expect(R(w)!.flight.af.id).toBe("whoop-65");
    expect(familyCheck(w, "relaunch:settled")).toEqual([]);
    const state = w.d.state;
    w.d.state = () => ({ ...state()!, home: { distM: 3, relDeg: 0 } });
    expect(familyCheck(w, "relaunch:settled").map((x) => x.why)).toContain("relaunch:settled: the way home given on whoop");
    w.d.state = state;
    // (flying another airframe than its preset's: seen)
    const fam = R(w)!.flight.af;
    const flown = R(w)!.flight as { af: typeof fam };
    flown.af = { ...fam, id: "cinewhoop-3" };
    expect(familyCheck(w, "relaunch:settled").map((x) => x.why)).toContain("relaunch:settled: flies cinewhoop-3, made from whoop-65");
    flown.af = fam;
    expect(familyCheck(w, "relaunch:settled")).toEqual([]);
  });
});

// DSIM-RACE (DS10) — the race, whatever the order of its entries (a course begun, the other one, left, the demonstration on and off,
// a stick touched, ⌫, the relaunch, the jet taken, armed, the throttle, the time):
//   DSIM-RACE:BOUND — its figures in their bounds: the lap within its laps, the gate within its gates, the clock ≥ 0, each lap flown
//          > 0, done exactly when its laps are flown; its gates drawn once their ground is read (and its ghost only while it runs);
//   DSIM-RACE:PARITY — __bh's race, the controller's and the OSD's one and the same;
//   DSIM-RACE:DEMO — the demonstration only in a race, on the drone flown, an FPV; ⌫ or a stick touched leaves it off;
//   DSIM-RACE:RELAUNCH — relaunched in a race: waiting at its line again, no lap flown, the drone behind its start gate;
//   DSIM-RACE:ISOLATION — no race without the drone flown; the gates' solids only while a race runs.
const RACE_ACTIONS: readonly ExploreAction<W>[] = [
  { id: "take", run: (w) => (w.said = w.d.fly()) },
  { id: "race", run: (w) => (w.said = w.d.race("bourget")) },
  { id: "race2", run: (w) => (w.said = w.tars({ action: "race", course: "champ-de-mars" })) },
  { id: "stop", run: (w) => (w.said = w.d.race(null)) },
  { id: "demo", run: (w) => (w.said = w.d.demo()) },
  { id: "stick", run: (w) => (w.run.c.dronePadOut = { ...PAD0, roll: 0.5 }) },
  { id: "release", run: (w) => (w.said = w.run.c.releaseFlight()) },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  { id: "jet", run: (w) => (w.said = w.run.c.switchVessel("f35")) },
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "fly", run: (w) => w.run.fly(7) },
];

function raceCheck(w: W, told: string): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  if (!told.endsWith(":settled")) return out;
  const bad = (id: string, why: string) => out.push({ id, why: `${told}: ${why}` });
  const c = w.run.c;
  const race = c.droneRace ?? null;
  const flownNow = fleet.active === "drone" && !!c.droneRun;
  if (race && !flownNow) bad("DSIM-RACE:ISOLATION", "a race without the drone flown");
  if (!race && c.droneRun && droneExtraSolids.has(c.droneRun.flight)) bad("DSIM-RACE:ISOLATION", "the gates still solid without a race");
  if (!race) return out;
  const s = c.droneRaceState()!;
  const st = w.d.state()?.race ?? null;
  if (JSON.stringify(st) !== JSON.stringify(s)) bad("DSIM-RACE:PARITY", "__bh's race not the controller's");
  const osd = c.droneOsdState()?.race;
  if (!osd || osd.lap !== s.lap || osd.gate !== s.gate || osd.status !== s.status || osd.clock !== s.clock)
    bad("DSIM-RACE:PARITY", "the OSD's race not the controller's");
  if (!(s.lap >= 1 && s.lap <= s.laps)) bad("DSIM-RACE:BOUND", `lap ${s.lap}/${s.laps}`);
  if (!(s.gate >= 0 && s.gate < s.gates)) bad("DSIM-RACE:BOUND", `gate ${s.gate}/${s.gates}`);
  if (!(s.clock >= 0 && Number.isFinite(s.clock))) bad("DSIM-RACE:BOUND", `clock ${s.clock}`);
  if (!s.lapTimes.every((l) => l > 0 && Number.isFinite(l)) || s.lapTimes.length > s.laps)
    bad("DSIM-RACE:BOUND", `laps ${s.lapTimes.join(",")}`);
  if ((s.status === "done") !== (s.lapTimes.length === s.laps)) bad("DSIM-RACE:BOUND", `${s.status} after ${s.lapTimes.length} laps`);
  const objs = c.droneRaceObjects(c, { hasDynamic: () => true, setDynamicMesh: () => {} });
  const gates = objs.filter((o) => String(o.id).startsWith("race:")).length;
  const ghosts = objs.length - gates;
  if (gates !== (s.ready ? s.gates : 0)) bad("DSIM-RACE:BOUND", `${gates} gates drawn of ${s.gates}`);
  if (ghosts > (s.status === "run" && s.ghost ? 1 : 0)) bad("DSIM-RACE:BOUND", "a ghost drawn while it does not run");
  if (s.demo && (!flownNow || c.droneRun!.flight.nav)) bad("DSIM-RACE:DEMO", "a demonstration on a drone not flown, or a photo drone");
  const act = told.replace(/:settled$/, "");
  if ((act === "release" || act === "stick") && s.demo) bad("DSIM-RACE:DEMO", `the demonstration still on after ${act}`);
  if (act === "relaunch" && w.said !== t("No drone flown")) {
    if (s.status !== "wait" || s.lapTimes.length) bad("DSIM-RACE:RELAUNCH", `${s.status} with ${s.lapTimes.length} laps`);
    const C = courseById(s.course)!;
    const g = c.droneRun!.flight.geodetic();
    const D = Math.PI / 180;
    const off = Math.hypot((g.lat / D - C.start.lat) * D * 6.371e6, (g.lon / D - C.start.lon) * D * 6.371e6 * Math.cos(g.lat));
    if (off > 1) bad("DSIM-RACE:RELAUNCH", `set down ${off.toFixed(1)} m from its start`);
  }
  return out;
}

describe("the drone's race explored (DS10, DSIM-RACE)", () => {
  test("DSIM-RACE over every order of its entries: the courses, left, the demonstration, a stick, ⌫, the relaunch, the jet", () => {
    const report = explore<W>({
      setup,
      actions: RACE_ACTIONS,
      depth: 5,
      key: (w) => {
        const s = w.run.c.droneRaceState();
        return [
          stateOf(w),
          s ? `${s.course}:${s.status}:${s.lap}:${s.gate}:${s.demo}` : "-",
          w.run.c.dronePadOut?.roll ? "stick" : "",
        ].join("|");
      },
      check: raceCheck,
      // (each entry then its frame's 0.3 s — the stick let go after it)
      settle: (w) => {
        w.run.fly(STEP_S);
        w.run.c.dronePadOut = PAD0;
      },
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    console.log(`  race: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_020_000);

  test("DSIM-RACE along a deep path: the demonstration's laps to the finish, a stick, the relaunch, the other course, the jet", () => {
    const w = setup();
    const path = [
      "take",
      "race",
      "demo",
      ...Array(30).fill("fly"),
      "stick",
      "fly",
      "relaunch",
      "demo",
      "fly",
      "fly",
      "release",
      "race2",
      "demo",
      "fly",
      "fly",
      "jet",
      "race",
      "take",
    ];
    const seen = new Set<string>();
    for (const id of path) {
      RACE_ACTIONS.find((a) => a.id === id)!.run(w);
      w.run.fly(STEP_S);
      w.run.c.dronePadOut = PAD0;
      expect(raceCheck(w, `${id}:settled`)).toEqual([]);
      const s = w.run.c.droneRaceState();
      if (s) seen.add(`${s.status}:${s.lapTimes.length}`);
      const q = w.d.state();
      if (process.env.RACE_DEBUG)
        console.log(id, s?.status, s?.gate, s?.lap, q?.agl?.toFixed(2), q?.hits.count, q?.armed, q?.groundMs.toFixed(1));
    }
    // (the walk reached the race's every status: waiting, running, its laps, done)
    console.log(`  race deep path: ${[...seen].join(" ")}`);
    for (const k of ["wait:0", "run:0", "run:1", "run:2", "done:3"]) expect(seen).toContain(k);
  }, 1_020_000);

  test("its witnesses: a gate past its count, the demonstration kept by ⌫, a race kept with the jet, a relaunch left running — each seen", () => {
    const w = setup();
    w.d.fly();
    w.run.fly(STEP_S);
    w.d.race("bourget");
    w.run.fly(STEP_S);
    expect(raceCheck(w, "race:settled")).toEqual([]);
    // (a gate past its count: seen)
    const st = w.run.c.droneRaceState.bind(w.run.c);
    w.run.c.droneRaceState = () => ({ ...st()!, gate: 6 });
    expect(raceCheck(w, "race:settled").map((x) => x.why)).toContain("race:settled: gate 6/6");
    w.run.c.droneRaceState = st;
    // (__bh's not the controller's: seen)
    const state = w.d.state;
    w.d.state = () => ({ ...state()!, race: { ...st()!, clock: 1 } });
    expect(raceCheck(w, "race:settled").map((x) => x.why)).toContain("race:settled: __bh's race not the controller's");
    w.d.state = state;
    // (the OSD's not the controller's: seen)
    const osd = w.run.c.droneOsdState.bind(w.run.c);
    w.run.c.droneOsdState = () => ({ ...osd()!, race: { ...st()!, gate: 3 } });
    expect(raceCheck(w, "race:settled").map((x) => x.why)).toContain("race:settled: the OSD's race not the controller's");
    w.run.c.droneOsdState = osd;
    // (the demonstration kept by ⌫: seen)
    w.d.demo(true);
    const demo = w.run.c.droneRaceDemo.bind(w.run.c);
    w.run.c.droneRaceDemo = () => "kept";
    w.run.c.releaseFlight();
    expect(raceCheck(w, "release:settled").map((x) => x.why)).toContain("release:settled: the demonstration still on after release");
    w.run.c.droneRaceDemo = demo;
    w.d.demo(false);
    // (a relaunch that leaves the race running: seen)
    w.run.c.droneRace!.judge.status = "run";
    w.said = "";
    expect(raceCheck(w, "relaunch:settled").some((x) => x.id === "DSIM-RACE:RELAUNCH")).toBe(true);
    w.run.c.droneRace!.judge.status = "wait";
    // (the race kept when the jet is taken: seen)
    const stop = w.run.c.droneRaceStop.bind(w.run.c);
    w.run.c.droneRaceStop = () => "kept";
    w.run.c.switchVessel("f35");
    expect(raceCheck(w, "jet:settled").map((x) => x.why)).toContain("jet:settled: a race without the drone flown");
    w.run.c.droneRaceStop = stop;
    w.run.c.droneRace = null;
    // (the gates left solid without a race: seen)
    w.run.c.switchVessel("drone");
    w.run.fly(STEP_S);
    droneExtraSolids.set(R(w)!.flight, () => []);
    expect(raceCheck(w, "stop:settled").map((x) => x.why)).toContain("stop:settled: the gates still solid without a race");
    droneExtraSolids.delete(R(w)!.flight);
    expect(raceCheck(w, "stop:settled")).toEqual([]);
  });
});

// DSIM-LESSON (DS10b) — the lessons, whatever the order of their entries (one begun, another by TARS, the graded one, left, a race,
// the relaunch, the jet taken, armed, the time):
//   DSIM-LESSON:BOUND — its step within its steps; marks only once done, then 0…100, the sum of their parts;
//   DSIM-LESSON:PARITY — __bh's lesson, the controller's and the OSD's one and the same;
//   DSIM-LESSON:RELAUNCH — relaunched in a lesson: at its first step again, not done;
//   DSIM-LESSON:ISOLATION — no lesson without the drone flown; a lesson's course only with its lesson; a lesson and a race never
//          together; no lesson's lap on the board.
const LESSON_ACTIONS: readonly ExploreAction<W>[] = [
  { id: "take", run: (w) => (w.said = w.d.fly()) },
  { id: "hover", run: (w) => (w.said = w.d.lesson("hover")) },
  { id: "square", run: (w) => (w.said = w.tars({ action: "lesson", lesson: "square" })) },
  { id: "land", run: (w) => (w.said = w.d.lesson("land")) },
  { id: "stop", run: (w) => (w.said = w.d.lesson(null)) },
  { id: "race", run: (w) => (w.said = w.d.race("bourget")) },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  { id: "jet", run: (w) => (w.said = w.run.c.switchVessel("f35")) },
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "fly", run: (w) => w.run.fly(7) },
];

function lessonCheck(w: W, told: string): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  if (!told.endsWith(":settled")) return out;
  const bad = (id: string, why: string) => out.push({ id, why: `${told}: ${why}` });
  const c = w.run.c;
  const L = c.droneLessonState();
  const race = c.droneRace ?? null;
  const flownNow = fleet.active === "drone" && !!c.droneRun;
  if (L && !flownNow) bad("DSIM-LESSON:ISOLATION", "a lesson without the drone flown");
  if (race && isLessonCourse(race.course.id) && race.course.id !== `lesson:${L?.id}`)
    bad("DSIM-LESSON:ISOLATION", `the course ${race.course.id} without its lesson`);
  if (L && race && !isLessonCourse(race.course.id)) bad("DSIM-LESSON:ISOLATION", "a lesson and a race together");
  if (Object.keys(raceBoards()).some(isLessonCourse)) bad("DSIM-LESSON:ISOLATION", "a lesson's lap on the board");
  if (!L) return out;
  if (JSON.stringify(w.d.state()?.lesson ?? null) !== JSON.stringify(L)) bad("DSIM-LESSON:PARITY", "__bh's lesson not the controller's");
  const osd = c.droneOsdState()?.lesson;
  if (!osd || osd.step !== L.step || osd.steps !== L.steps || osd.done !== L.done || osd.marks !== L.marks)
    bad("DSIM-LESSON:PARITY", "the OSD's lesson not the controller's");
  if (!(L.step >= 1 && L.step <= L.steps)) bad("DSIM-LESSON:BOUND", `step ${L.step}/${L.steps}`);
  if (L.done !== (L.marks !== null)) bad("DSIM-LESSON:BOUND", `marks ${L.marks} while ${L.done ? "done" : "flown"}`);
  if (L.marks !== null) {
    const sum = Object.values(L.parts ?? {}).reduce((a, b) => a + b, 0);
    if (!(L.marks >= 0 && L.marks <= 100 && Number.isInteger(L.marks) && sum === L.marks))
      bad("DSIM-LESSON:BOUND", `marks ${L.marks} (parts ${sum})`);
  }
  if (told === "relaunch:settled" && w.said !== t("No drone flown") && (L.step !== 1 || L.done))
    bad("DSIM-LESSON:RELAUNCH", `step ${L.step}${L.done ? " done" : ""} after a relaunch`);
  return out;
}

describe("the drone's lessons explored (DS10b, DSIM-LESSON)", () => {
  test("DSIM-LESSON over every order of its entries: the lessons, TARS's, left, a race, the relaunch, the jet, armed, the time", () => {
    const report = explore<W>({
      setup,
      actions: LESSON_ACTIONS,
      depth: 5,
      key: (w) => {
        const L = w.run.c.droneLessonState();
        const r = w.run.c.droneRace;
        return [stateOf(w), L ? `${L.id}:${L.step}:${L.done}` : "-", r ? r.course.id : "-"].join("|");
      },
      check: lessonCheck,
      settle: (w) => {
        w.run.fly(STEP_S);
        w.run.c.dronePadOut = PAD0;
      },
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    console.log(`  lesson: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_020_000);

  test("its witnesses: a step past its count, marks unsummed, __bh's and the OSD's apart, a lesson kept with the jet, a course left alone, a relaunch that keeps the step — each seen", () => {
    const w = setup();
    w.d.fly();
    w.run.fly(STEP_S);
    w.d.lesson("square");
    w.run.fly(STEP_S);
    expect(lessonCheck(w, "square:settled")).toEqual([]);
    const st = w.run.c.droneLessonState.bind(w.run.c);
    w.run.c.droneLessonState = () => ({ ...st()!, step: 3 });
    expect(lessonCheck(w, "square:settled").map((x) => x.why)).toContain("square:settled: step 3/2");
    w.run.c.droneLessonState = () => ({ ...st()!, done: true, marks: 80, parts: { time: 40, clean: 30 } });
    expect(lessonCheck(w, "square:settled").some((x) => x.why.includes("marks 80 (parts 70)"))).toBe(true);
    w.run.c.droneLessonState = st;
    const state = w.d.state;
    w.d.state = () => ({ ...state()!, lesson: { ...st()!, step: 2 } });
    expect(lessonCheck(w, "square:settled").map((x) => x.why)).toContain("square:settled: __bh's lesson not the controller's");
    w.d.state = state;
    const osd = w.run.c.droneOsdState.bind(w.run.c);
    w.run.c.droneOsdState = () => ({ ...osd()!, lesson: { ...st()!, step: 2 } });
    expect(lessonCheck(w, "square:settled").map((x) => x.why)).toContain("square:settled: the OSD's lesson not the controller's");
    w.run.c.droneOsdState = osd;
    // (a relaunch that keeps the step: seen)
    w.run.c.droneLesson!.run.step = 1;
    w.said = "";
    expect(lessonCheck(w, "relaunch:settled").some((x) => x.id === "DSIM-LESSON:RELAUNCH")).toBe(true);
    w.run.c.droneLesson!.run.step = 0;
    // (its course left without it: seen)
    const L = w.run.c.droneLesson;
    w.run.c.droneLesson = null;
    expect(lessonCheck(w, "stop:settled").map((x) => x.why)).toContain("stop:settled: the course lesson:square without its lesson");
    w.run.c.droneLesson = L;
    // (kept with the jet: seen)
    const stop = w.run.c.droneLessonStop.bind(w.run.c);
    w.run.c.droneLessonStop = () => "kept";
    w.run.c.switchVessel("f35");
    expect(lessonCheck(w, "jet:settled").map((x) => x.why)).toContain("jet:settled: a lesson without the drone flown");
    w.run.c.droneLessonStop = stop;
    w.run.c.droneLesson = null;
    w.run.c.droneRace = null;
  });
});

describe("the explorer's witnesses (rule 3)", () => {
  test("a ⌫ that changes the mode, a relaunch left armed, a step the machine forbids, a wrong answer: each seen", () => {
    const w = setup();
    w.d.fly();
    w.run.fly(5.2);
    w.run.c.droneArm(true);
    w.run.fly(0.3);
    const b = snap(w);
    // (⌫ that would change the mode)
    w.said = [];
    w.run.c.droneRun!.radio.switches.angle = !b.sw!.angle;
    expect(check(w, "release", b).map((x) => x.id)).toContain("DSIM-3:BACKSPACE");
    w.run.c.droneRun!.radio.switches.angle = b.sw!.angle;
    // (a relaunch that leaves it armed: the state said armed)
    expect(check(w, "relaunch", { ...b, state: "armed" }).map((x) => x.id)).toContain("DSIM-R:RELAUNCH");
    // (the arm switch on, said « disarmed »)
    w.said = "Drone disarmed";
    expect(check(w, "arm", b).map((x) => x.id)).toContain("DSIM-2:ARMING");
    // (a mode that did not cycle)
    expect(check(w, "mode", b).map((x) => x.id)).toContain("DSIM-M:MODES");
    // (a step the machine forbids)
    expect(DRONE_CRAFT_MACHINE.next("parked", "take")).toEqual(["disarmed"]);
    expect(check(w, "take:settled", { ...snap(w), state: "none" }).map((x) => x.id)).toContain("DSIM-4:MACHINE");
    // (DSIM-H: ALT HOLD flying with its switch off — the frame's flag forced —, its switch flipped but said otherwise, ⌫ that leaves it
    // on or cuts it unsaid)
    const A = w.run.c.droneRun!.flight.fc.arming;
    A.altHoldMode = true;
    expect(check(w, "wait", b).map((x) => x.id)).toContain("DSIM-H:ALTHOLD");
    A.altHoldMode = false;
    expect(check(w, "wait", b).map((x) => x.id)).not.toContain("DSIM-H:ALTHOLD");
    w.run.c.droneRun!.radio.switches.altHold = true;
    w.said = "ALT HOLD off: the throttle is yours again";
    expect(check(w, "althold", b).map((x) => x.id)).toContain("DSIM-H:ALTHOLD");
    w.said = "ALT HOLD on: the height held once in the air";
    expect(check(w, "althold", b).map((x) => x.id)).not.toContain("DSIM-H:ALTHOLD");
    w.said = [];
    expect(check(w, "release", b).map((x) => x.why)).toContain("ALT HOLD left on");
    w.run.c.droneRun!.radio.switches.altHold = false;
    expect(check(w, "release", { ...b, sw: { ...b.sw!, altHold: true } }).map((x) => x.why)).toContain("ALT HOLD cut but not said");
    // (parked with its switch left on)
    w.run.c.s.vessel = "f35";
    w.run.fly(0.3);
    w.run.c.droneRun!.radio.switches.arm = true;
    expect(check(w, "wait", snap(w)).map((x) => x.id)).toContain("DSIM-5:ISOLATION");
  });

  test("DSIM-C's witness: its collisions off, put 20 m into the courtyard's wall, seen; with them, flown at the wall, it stops short", () => {
    const w = setup();
    w.d.fly();
    w.run.fly(0.3);
    const F = w.run.c.droneRun!.flight;
    F.collect = null;
    F.colliders = [];
    F.state.p[0]! += 20;
    expect(check(w, "fwd", snap(w)).map((x) => x.id)).toContain("DSIM-C:COLLIDE");
    // (the world's own: armed, lifted, W held 4 s — Angle runs it at the wall, 7–13 m off whichever way it faces —: never in it)
    const v = setup();
    v.d.fly();
    v.run.fly(5.2);
    v.run.c.droneArm(true);
    v.run.fly(0.3);
    v.run.c.pilot.throttle = 0.6;
    v.run.fly(0.6);
    v.run.c.codes.add("KeyW");
    let bad: string[] = [];
    for (let i = 0; i < 16; i++) {
      v.run.fly(0.25);
      bad = bad.concat(
        check(v, "fwd", snap(v))
          .filter((x) => x.id === "DSIM-C:COLLIDE")
          .map((x) => x.why),
      );
    }
    v.run.c.codes.delete("KeyW");
    expect(bad).toEqual([]);
    expect(v.run.c.droneRun!.flight.hits.count).toBeGreaterThan(0);
  });

  test("DSIM-7's witnesses: a sample off the drone — its place the jet's, its arming, its airframe, a rotor, sent parked — seen; as sent, none", () => {
    const w = setup();
    w.d.fly();
    w.run.fly(5.2);
    w.run.c.droneArm(true);
    w.run.fly(0.3);
    w.run.c.pilot.throttle = 0.6;
    w.run.fly(0.6);
    const c = w.run.c;
    const ids = () =>
      check(w, "wait:settled")
        .filter((x) => x.id === "DSIM-7:NET")
        .map((x) => x.why);
    // (as sent: nothing)
    expect(ids()).toEqual([]);
    const real = c.droneNet.bind(c);
    const realOwn = c.netOwnState.bind(c);
    try {
      // (each defect injected alone, seen)
      c.droneNet = () => ({ ...real()!, armed: !real()!.armed });
      expect(ids().join(" ")).toContain("sent disarmed");
      c.droneNet = () => ({ ...real()!, drone: { ...real()!.drone, preset: 1 } });
      expect(ids().join(" ")).toContain("its airframe sent as 1");
      c.droneNet = () => ({ ...real()!, drone: { ...real()!.drone, rotors: [0, 0, 0, 0] } });
      expect(ids().join(" ")).toContain("rotor 0 sent 0");
      c.droneNet = () => ({ ...real()!, drone: { ...real()!.drone, health: [1, 1, 0.5, 1] } });
      expect(ids().join(" ")).toContain("prop 2 sent 0.5");
      c.droneNet = () => ({ ...real()!, sticks: { ...real()!.sticks, throttle: 1.5 } });
      expect(ids().join(" ")).toContain("its throttle 1.5");
      c.droneNet = real;
      // (its place the jet's: 12 m off)
      c.netOwnState = () => {
        const o = realOwn()!;
        return { ...o, p: [o.p[0] + 12, o.p[1], o.p[2]] };
      };
      expect(ids().join(" ")).toContain("its place sent 12.00 m from the drone");
      c.netOwnState = realOwn;
      expect(ids()).toEqual([]);
      // (parked: nothing may be sent)
      w.run.c.s.vessel = "f35";
      w.run.fly(0.3);
      expect(check(w, "jet:settled").filter((x) => x.id === "DSIM-7:NET")).toEqual([]);
      c.droneNet = () => ({
        drone: { preset: 0, rotors: [0, 0, 0, 0], health: [1, 1, 1, 1], wash: 0 },
        armed: false,
        sticks: { throttle: 0, pitch: 0, roll: 0, yaw: 0 },
      });
      expect(check(w, "jet:settled").map((x) => x.why)).toContain("a drone's visual sent while it is not flown");
    } finally {
      c.droneNet = real;
      c.netOwnState = realOwn;
    }
  });

  test("the negative witness: a quiet world (no entry) breaks nothing", () => {
    const w = setup();
    for (let i = 0; i < 3; i++) {
      const b = snap(w);
      w.run.fly(STEP_S);
      expect(check(w, "thrIdle", b)).toEqual([]);
    }
  });
});

// ------------------------------------------------------------------------------------------------------------------------ 3D
// DSIM-3D:REVERSIBLE (21 Dec 2026, Sam: « manette des gaz relâchée à 50 % : du vrai zéro ; vers le bas, inverser ») — the FPV drone
// flown by a pad whose throttle is « centre » (input/dronepad.ts, settings.droneThrottle; its flight controller in Betaflight's 3D:
// fc/mixer.ts set3d), whatever the order of the pad's entries (its stick let go, pushed up, pulled down; the pad gone; the setting
// changed; the arm switch, the relaunch, ⌫, the time): its controller in 3D exactly when the game wants it (drone3dWanted) once
// disarmed, the feature never changed armed; armed in 3D only with the stick at its middle (Betaflight's THROTTLE in 3D); its
// motors reversed only in 3D or the crash flip — and a reversal never while its rotors still spin the other way (dynamics.ts
// escSense: braked first); relaunched or taken in 3D, its throttle at the middle (no thrust), never its bottom (full reverse); the
// OSD's « 3D THR » said exactly when its controller flies 3D; its props symmetric (settings.droneProps3d, 22 Dec 2026) as the
// setting says once disarmed, never swapped armed. Its state bounded (DSIM-1).

const PAD3D_ID = "Test pad (standard)";
/** the pad's raw frame (lens.ts reads it into the drone's layout): mode 2, the left stick's Y the throttle (down +) */
const padFrame3d = (ly: number, flypad = false) => ({
  move: [0, 0, 0, 0] as [number, number, number, number],
  look: [0, 0] as [number, number],
  zoom: 0,
  fast: false,
  actions: [],
  active: true,
  id: flypad ? FLYPAD_ID : PAD3D_ID,
  held: [] as boolean[],
  axes: [0, ly, 0, 0],
  values: [] as number[],
});
interface W3 extends W {
  /** the pad's left stick Y (null: no pad) */
  ly: number | null;
  /** the pad is the Parrot Flypad (its throttle stick sprung to its middle, its L2 / R2 buttons — input/flypad.ts) */
  flypad: boolean;
}
/** its frames flown with the pad (tests/helpers/flight.ts flies none): the drone's layout read from it as lens.ts does */
function fly3d(w: W3, seconds: number) {
  const c = w.run.c;
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    advanceFrameClock(1000 / 30);
    const pad = w.ly === null ? null : padFrame3d(w.ly, w.flypad);
    // (the throttle's source as lens.ts takes it: the Flypad's trigger is its stick)
    c.dronePadOut = pad ? c.dronePad.step(pad.axes, pad.values, 2, padThrottleSource(pad.id, c.s.droneThrottle, FLYPAD_ID)) : null;
    c.flyShip(1 / 30, pad as never);
    if (Number.isFinite(c.shipTime)) c.time = c.shipTime;
  }
}
// (taken and past its boot grace in the setup: the walk's depth spent on the pad — armed, up, pulled down is depth 3)
const ACTIONS_3D: readonly ExploreAction<W3>[] = [
  { id: "arm", run: (w) => (w.said = w.run.c.droneSystem("arm")) },
  { id: "letGo", run: (w) => (w.ly = 0) },
  { id: "up", run: (w) => (w.ly = -0.8) },
  { id: "down", run: (w) => (w.ly = 0.8) },
  { id: "padGone", run: (w) => (w.ly = null) },
  { id: "flypad", run: (w) => (w.flypad = !w.flypad) },
  { id: "trigger", run: (w) => (w.run.c.s.droneThrottle = w.run.c.s.droneThrottle === "centre" ? "trigger" : "centre") },
  { id: "relaunch", run: (w) => (w.said = w.run.c.droneRelaunch()) },
  { id: "props", run: (w) => (w.run.c.s.droneProps3d = !w.run.c.s.droneProps3d) },
  { id: "release", run: (w) => (w.said = w.run.c.releaseFlight()) },
  // (parked and taken back: the jet chosen, then the drone)
  {
    id: "jetBack",
    run: (w) => {
      w.run.c.s.vessel = "f35";
      fly3d(w, 0.2);
      w.said = w.d.fly();
    },
  },
];

interface Snap3 {
  state: DroneCraftState;
  armed: boolean;
  f3d: boolean;
  thr: number;
  sym: boolean;
}
const snap3 = (w: W3): Snap3 => {
  const F = R(w)?.flight;
  return {
    state: stateOf(w),
    armed: !!F?.fc.arming.armed,
    f3d: !!F?.fc.feature3d,
    thr: R(w)?.radio.throttle ?? -1,
    sym: !!F?.state.symmetricProps,
  };
};

function check3d(w: W3, told: string, before?: unknown): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const r = R(w);
  if (!r || fleet.active !== "drone") return out;
  const bad = (why: string) => out.push({ id: "DSIM-3D:REVERSIBLE", why: `${told}: ${why}` });
  const F = r.flight;
  const A = F.fc.arming;
  const b = before as Snap3 | undefined;
  const settled = told.endsWith(":settled");
  const s = F.state;
  if (!fin(s.p) || !fin(s.v) || !fin(s.q) || !fin(s.w)) bad("its state not finite");
  if (b && settled && b.armed && A.armed && b.f3d !== F.fc.feature3d) bad("3D changed while armed");
  const want = drone3dWanted(w.run.c.s, false, false, w.ly === null ? null : padFrame3d(w.ly, w.flypad));
  // (22 Dec 2026, Sam: the Flypad flies 3D as any pad — its stick sprung to its middle)
  if (settled && !A.armed && w.flypad && w.ly !== null && w.run.c.s.droneThrottle === "centre" && !F.fc.feature3d)
    bad("the Flypad set to « centre », disarmed, not in 3D");
  if (settled && !A.armed && F.fc.feature3d !== want) bad(`disarmed, 3D ${F.fc.feature3d ? "on" : "off"}, wanted ${want}`);
  // (armed in 3D: the stick at its middle when it armed — Betaflight's THROTTLE, the middle its « low »)
  if (b && !b.armed && A.armed && F.fc.feature3d && Math.abs(b.thr) >= 0.1)
    bad(`armed in 3D with the throttle at ${b.thr.toFixed(2)}, not its middle`);
  if (s.reversed && !F.fc.feature3d && !A.crashFlip && Math.max(...s.rotor) < REVERSAL_RAD_S)
    bad("its motors reversed, neither 3D nor the turtle, its rotors stopped");
  // (a new sense taken only with the rotors stopped: braking, its thrust still its old sense's)
  if (s.reversed !== F.fc.reversed && Math.max(...s.rotor) < REVERSAL_RAD_S && F.fc.arming.armed)
    bad("its ESCs' sense not taken, the rotors stopped");
  for (const t of s.thrust) if (s.reversed ? t > 1e-9 : t < -1e-9) bad(`a rotor's thrust ${t.toFixed(3)} N against its sense`);
  // (taken from parked or none — taken while flown is nothing to do: the throttle the pilot's)
  const relaunched = !settled && (told === "relaunch" || (told === "take" && (b?.state === "parked" || b?.state === "none")));
  if (relaunched && F.fc.feature3d && w.run.c.pilot.throttle !== 0.5) bad(`relaunched in 3D, the throttle at ${w.run.c.pilot.throttle}`);
  // (symmetric props: as the setting once disarmed, never swapped armed)
  if (b?.armed && A.armed && b.sym !== s.symmetricProps) bad("its props swapped while armed");
  if (settled && !A.armed && s.symmetricProps !== w.run.c.s.droneProps3d)
    bad(`disarmed, props ${s.symmetricProps ? "symmetric" : "cambered"}, the setting ${w.run.c.s.droneProps3d}`);
  const osd = w.run.c.droneOsdState();
  if (osd && !!osd.throttle3d !== F.fc.feature3d) bad(`the OSD says ${osd.throttle3d ? "3D" : "no 3D"}`);
  return out;
}

describe("the drone in 3D explored (DSIM-3D)", () => {
  const setup3d = (): W3 => {
    const w = setup() as W3;
    w.ly = 0;
    w.flypad = false;
    w.run.c.s.droneThrottle = "centre";
    w.d.fly();
    fly3d(w, 5.2);
    return w;
  };
  test("DSIM-3D over every order of the pad's entries: its stick, the pad gone, the setting, arming, relaunch, ⌫", () => {
    const report = explore<W3>({
      setup: setup3d,
      actions: ACTIONS_3D,
      depth: 4,
      key: (w) => {
        const F = R(w)?.flight;
        return [
          stateOf(w),
          w.ly,
          w.flypad ? "flypad" : "pad",
          w.run.c.s.droneThrottle,
          w.run.c.s.droneProps3d ? "sym" : "cam",
          F?.state.symmetricProps ? "S" : "C",
          F?.fc.feature3d ? "3d" : "-",
          F?.state.reversed ? "rev" : "fwd",
          R(w)?.radio.switches.arm ? "sw" : "-",
          F ? (F.fc.arming.reasons().includes("BOOT_GRACE_TIME") ? "grace" : "booted") : "-",
        ].join("|");
      },
      before: snap3,
      check: check3d,
      settle: (w) => fly3d(w, STEP_S),
    });
    expect(report.thrown).toEqual([]);
    expect(report.counterexamples).toEqual([]);
    // (flown in 3D and reversed, and out of it: reached)
    const keys = [...report.reached.keys()];
    expect(keys.some((k) => k.includes("|3d|rev|"))).toBe(true);
    expect(keys.some((k) => k.startsWith("air|") && k.includes("|3d|"))).toBe(true);
    expect(keys.some((k) => k.includes("|-|fwd|"))).toBe(true);
    // (the props' setting changed armed, waiting for the disarm: reached)
    expect(keys.some((k) => k.includes("|cam|S|"))).toBe(true);
    // (the Flypad flown in 3D: reached)
    expect(keys.some((k) => k.includes("|flypad|") && k.includes("|3d|"))).toBe(true);
    console.log(`  drone 3D: ${report.states} states, ${report.transitions} transitions, ${Math.round(report.ms)} ms`);
  }, 1_800_000);

  test("its witnesses: 3D taken armed, reversed out of 3D, a reversal taken spinning, a relaunch at the bottom — each seen", () => {
    const w = setup3d();
    const F = R(w)!.flight;
    expect(F.fc.feature3d).toBe(true);
    const b0 = snap3(w);
    expect(check3d(w, "wait:settled", b0)).toEqual([]);
    // (3D dropped while armed: seen)
    w.run.c.droneSystem("arm");
    fly3d(w, STEP_S);
    expect(F.fc.arming.armed).toBe(true);
    const b1 = snap3(w);
    F.fc.mixer.set3d(false);
    F.fc.rc.feature3d = false;
    F.fc.arming.feature3d = false;
    expect(check3d(w, "letGo:settled", b1).map((x) => x.why)).toContain("letGo:settled: 3D changed while armed");
    F.fc.mixer.set3d(true);
    F.fc.rc.feature3d = true;
    F.fc.arming.feature3d = true;
    // (props swapped armed: seen)
    const b2 = snap3(w);
    F.state.symmetricProps = !F.state.symmetricProps;
    expect(check3d(w, "props:settled", b2).map((x) => x.why)).toContain("props:settled: its props swapped while armed");
    F.state.symmetricProps = !F.state.symmetricProps;
    // (pulled down, its rotors spinning: a sense taken at once would push against it — seen through the thrust)
    w.ly = 0.8;
    fly3d(w, 0.5);
    expect(F.state.reversed).toBe(true);
    expect(check3d(w, "down:settled")).toEqual([]);
    F.state.thrust[0] = 1;
    expect(check3d(w, "down:settled").map((x) => x.why)).toContain("down:settled: a rotor's thrust 1.000 N against its sense");
    F.state.thrust[0] = -1;
    // (reversed out of 3D and the turtle, the rotors stopped: seen)
    const fc3 = F.fc.mixer.feature3d;
    F.fc.mixer.feature3d = false;
    const rotor = Float64Array.from(F.state.rotor);
    F.state.rotor.fill(0);
    F.state.thrust.fill(0);
    expect(check3d(w, "down:settled").map((x) => x.why)).toContain(
      "down:settled: its motors reversed, neither 3D nor the turtle, its rotors stopped",
    );
    F.fc.mixer.feature3d = fc3;
    F.state.rotor.set(rotor);
    // (a relaunch in 3D that left the throttle at its bottom — full reverse at the next arming's stick: seen)
    w.ly = null;
    w.run.c.droneRelaunch();
    expect(check3d(w, "relaunch")).toEqual([]);
    w.run.c.pilot.throttle = 0;
    expect(check3d(w, "relaunch").map((x) => x.why)).toContain("relaunch: relaunched in 3D, the throttle at 0");
    // (its last step's thrust left after the relaunch — reversed, the ESCs forwards again: seen; flight.ts place clears it)
    R(w)!.flight.state.thrust[1] = -2;
    expect(check3d(w, "relaunch").map((x) => x.why)).toContain("relaunch: a rotor's thrust -2.000 N against its sense");
    R(w)!.flight.state.thrust.fill(0);
    // (props swapped armed, or left unlike the setting disarmed: seen)
    const G = R(w)!.flight;
    w.run.c.droneSystem("arm");
    fly3d(w, STEP_S);
    expect(G.fc.arming.armed).toBe(false);
    G.state.symmetricProps = !w.run.c.s.droneProps3d;
    expect(check3d(w, "props:settled").map((x) => x.why)).toContain(
      `props:settled: disarmed, props ${G.state.symmetricProps ? "symmetric" : "cambered"}, the setting ${w.run.c.s.droneProps3d}`,
    );
    G.state.symmetricProps = w.run.c.s.droneProps3d;
    // (the Flypad taken in 3D as any pad; left out of it — the exclusion before 22 Dec 2026 —: seen)
    w.flypad = true;
    w.ly = 0;
    fly3d(w, STEP_S);
    expect(G.fc.feature3d).toBe(true);
    expect(check3d(w, "flypad:settled")).toEqual([]);
    expect(G.fc.setFeature3d(false)).toBe(true);
    expect(check3d(w, "flypad:settled").map((x) => x.why)).toContain("flypad:settled: the Flypad set to « centre », disarmed, not in 3D");
  }, 1_020_000);

  test("the negative witness: a quiet pad (its stick let go, disarmed) breaks nothing", () => {
    const w = setup3d();
    for (let i = 0; i < 4; i++) {
      const b = snap3(w);
      fly3d(w, STEP_S);
      expect(check3d(w, "letGo:settled", b)).toEqual([]);
    }
  }, 1_020_000);
});

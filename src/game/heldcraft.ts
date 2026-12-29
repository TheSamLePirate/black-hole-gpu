// Our own craft flown on while we follow another player (docs/PLAN-RESEAU-APPAREILS.md §5, A7; Sam, 29 Dec 2026: « tenu par son pilote
// automatique »). Following makes the page's controller his craft's puppet: every view, screen and sound reads it. So our whole flight — its
// autopilots with what they were asked, its systems, what it carries — goes to a second controller without a screen, which flies it on by the very
// model it flew by; back at our controls, the same exchange the other way: nothing is saved nor rebuilt, nothing jumps.
//
// The fleet (fleet.ts) and whose mounts are drawn (mounts.ts) are the module's, one for both: each has its own, ours put in place for the time of
// what runs on our craft (`run`), his the rest of the time. No page here: the explorer of the rooms runs this very code.
import { CameraController } from "../controls";
import { leftPose } from "../controller/eject";
import { type Fleet, fleet } from "../fleet";
import { mountVesselNow, setMountVessel } from "../mounts";
import { waitView } from "../load/wait-view";
import type { Settings } from "../settings";
import type { VesselId } from "../vessels";
import { type Held, HeldGuard, holdNow } from "./heldpilot";
import { VIEW_POSE_KEYS } from "./view-pose";

/** What stays with the page's controller whoever it shows: its inputs, the page's objects, the walker (who holds his controller), the replay. Its
 *  functions too — its listeners, what the page hooked on it. All the rest is the flight's, and goes with it: a field added to the controller is
 *  the flight's unless it is named here. */
export const PAGE_FIELDS: ReadonlySet<string> = new Set([
  ...["canvas", "s", "headless", "enabled", "placedByGame", "lensOn", "scripted", "bulletTime", "flyMode", "flySpeed", "activity"],
  ...["pointers", "dragLook", "lastMove", "pinchDist", "pinchMid", "lastTap", "tapDblAt", "hoverAt", "hover", "down"],
  ...["keys", "codes", "keyOfCode", "touchInput", "computerStick", "radarWheelAcc", "screenWheelAcc"],
  ...["pad", "padFrame", "padControls", "padWheel", "leverWas", "leverSet", "toeBrake", "radioRead"],
  ...["jetPad", "jetPadOut", "padZoomBase", "spacePad", "spacePadOut", "dronePad", "dronePadOut"],
  ...["cockpit", "ckHeld", "ckScreenHeld", "ckWheel", "character", "timeHost", "playedWall", "scriptedEye", "scriptedHand"],
  ...["spectator", "spectatorFollow", "specOff", "specVel", "specGlide", "specRebase", "nearShip"],
  ...["replayAir", "replayLinks", "replayLit", "trafficRigVisible"],
]);

/** The world's, the same for both: the others' tasks and wingmen in the room, the aircraft about, the scene's clock, the weather loaded. (The weather
 *  is then each one's: ours keeps what was loaded where it is, the page loads his.) */
export const WORLD_FIELDS = [
  "traffic",
  "roomTasks",
  "remoteWings",
  "carriers",
  "weatherReal",
  "weatherRealInfo",
  "time",
  "prevTime",
  "seaSwell",
] as const;

/** What our flight tells the page while it is held: what counts beyond this moment — a mission's end, a landing's or a lesson's mark, a wingman down,
 *  a co-op role's progress —, told as from our own controls (its screens wait for our return: game/ownloss.ts `show`). */
export const TOLD = [
  ...["onMissionState", "onMissionProgress", "onMissionEnd", "onInstrDebrief", "onHeliTaskDone", "onWingCrash", "onFlightReport"],
  "onEjectLanded",
] as const;
/** What it does not: words of the moment, said over another's view for nothing; the page's own hooks for its pilot's hands, his seat, his placings;
 *  the room's contacts, which go by the docking's module and not by the controller. (Its loss is `lost`'s.) */
export const UNTOLD = [
  ...["onPilotMessage", "onRadio", "onMissionSay", "onInstrCall", "onCourseSay", "onCourseFigure", "onLessonSay", "onSpaceCourseAct"],
  ...["onJetTouch", "onCockpitScreenPointer", "onCockpitScreenWheel", "onRadarWheel", "onPadKeyAction", "onPadAction", "onTrackPick"],
  ...["onJetPadAction", "onDronePadAction", "onSpacePadAction", "onJetStart", "onPossess", "onCraftBack", "onCut", "onAirborne"],
  ...["onAirEntry", "onCatEnd", "onProxyDown", "onProxyHit", "onEjectView", "onEva", "onDock", "onUndock", "onBump"],
] as const;

/** The settings that are our craft's while it is held: its place and look, its kind, how it flies. The rest — the player's own, the scene's, the
 *  time's — is the page's, copied to it each frame. */
export const CRAFT_SETTINGS: readonly (keyof Settings)[] = [...VIEW_POSE_KEYS, "vessel", "flightMode"];

type Fields = Record<string, unknown>;

/** The flight of one controller and the other's, exchanged (their page's fields and their functions left with each). */
function exchange(a: CameraController, b: CameraController) {
  const A = a as unknown as Fields,
    B = b as unknown as Fields;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if (PAGE_FIELDS.has(k) || typeof A[k] === "function" || typeof B[k] === "function" || /^on[A-Z]/.test(k)) continue;
    const [inA, inB, x, y] = [Object.hasOwn(A, k), Object.hasOwn(B, k), A[k], B[k]];
    if (inB) A[k] = y;
    else delete A[k];
    if (inA) B[k] = x;
    else delete B[k];
  }
}

export interface HeldHost {
  /** the page's controller */
  camera(): CameraController;
  /** our craft lost on the way: why */
  lost(why: string): void;
  /** a line to the player about it */
  say(line: string): void;
  /** the key that takes it back, printed */
  key(): string;
}

export class HeldCraft {
  /** the controller flying our craft (null: we fly it ourselves) */
  c: CameraController | null = null;
  /** our fleet while his is in place, his while ours is */
  private other: Fields = {};
  private mounts: VesselId = "ranger";
  private inside = false;
  /** the craft of ours the page may show beside him: as they were left */
  private left: Fleet["free"] = {};
  /** our radar's sources, each bound to the page's controller: aside while the second one has its own */
  private sources: CameraController["radarSources"] = new Map();
  /** our craft lost since (its alarm waits for our return) */
  why: string | null = null;
  /** how it is held */
  how: Held = "ground";
  /** a crew's console reads it: its radar runs */
  watched = false;
  private guard = new HeldGuard();
  private count = 0;

  constructor(private host: HeldHost) {}

  /** Our flight goes on by itself from now: before the page's controller becomes another's craft. False: nothing of ours flies (no craft, on foot). */
  begin(): boolean {
    const c = this.host.camera();
    if (this.c) return true;
    // (another's puppet already: none of ours — but the craft we ejected from, placed as it falls: its pilot comes down all the same)
    if (!c.piloting || !c.s.ship || c.character.active || (c.puppet && !c.ejection)) return false;
    if (c.spectator) c.stopSpectator();
    // (the room's free fight, always on in an armed F-35, is the page's: begun again at our return — ui/netmatch.ts freeStep)
    if (c.combat?.net) c.combat = null;
    const h = new CameraController(c.canvas, structuredClone(c.s), () => {}, true);
    // (the view he had chosen, not the cockpit a wait has forced meanwhile — load/wait-view.ts —: given back at our return as if it were his choice,
    // it stayed for good, 29 Dec 2026)
    const { phase, before: chosen } = waitView.state;
    if (phase === "forced" && chosen) h.s.shipMount = chosen as Settings["shipMount"];
    // (no pad, no key of the player's: they are for what he looks at)
    h.scripted = true;
    // (nor a screen: its radar's picture — unless it intercepts — and its cameras' easing are drawn for nobody, a third of its frame)
    if (!c.icpt) h.radarStep = (dt) => void (this.watched && CameraController.prototype.radarStep.call(h, dt));
    h.stepMount = () => {};
    exchange(c, h);
    c.puppet = null;
    const left = h.ejection;
    if (left) h.puppet = () => leftPose(h, left);
    for (const k of WORLD_FIELDS) (c as unknown as Fields)[k] = (h as unknown as Fields)[k];
    this.sources = h.radarSources;
    Object.assign(h, { radarSources: new Map() });
    // (the page's: aboard too, in a flight of no generation of ours — no place to resume from is taken on his flight)
    c.piloting = true;
    c.flightGen = -++this.count;
    // (lost before we looked away: told then, its screen waiting — game/ownloss.ts)
    const before = !!h.airFlight.failure || !!h.heliRun?.flight.lost;
    h.onCraftLost = (why) => {
      if (this.why || before) return;
      this.why = why;
      this.host.lost(why);
    };
    // (a report taken off the screen — a new flight's first word — is none)
    for (const k of TOLD) (h as unknown as Fields)[k] = (...x: unknown[]) => (x[0] ?? null) !== null && this.tell(k, x);
    // his fleet: ours as it was left, without the craft we fly
    const F = fleet as unknown as Fields;
    this.left = structuredClone(fleet.free);
    this.other = {};
    for (const k of Object.keys(F)) this.other[k] = k === "activePose" ? () => h.activePoseNow() : F[k];
    this.mounts = mountVesselNow();
    fleet.free = structuredClone(fleet.free);
    for (const k of ["config", "systems", "hole", "spent", "fuel", "payload"] as const) (F as Record<string, unknown>)[k] = { ...fleet[k] };
    fleet.shuttle = structuredClone(fleet.shuttle);
    fleet.links = fleet.links.filter((l) => l.a !== fleet.active && l.b !== fleet.active);
    fleet.stack = null;
    fleet.cargo = null;
    this.c = h;
    this.why = null;
    this.guard = new HeldGuard();
    this.how = this.run(holdNow)!;
    return true;
  }

  /** The page's own listener, whoever its controller shows. */
  private tell(k: (typeof TOLD)[number], args: unknown[]) {
    (this.host.camera() as unknown as Record<string, ((...a: unknown[]) => void) | undefined>)[k]?.(...args);
  }

  private swap() {
    const F = fleet as unknown as Fields;
    const was: Fields = {};
    for (const k of Object.keys(F)) {
      was[k] = F[k];
      F[k] = this.other[k];
    }
    this.other = was;
    // (the setter's: its gear's height, the flight's)
    const flown = fleet.active;
    fleet.active = flown;
    const m = mountVesselNow();
    setMountVessel(this.mounts);
    this.mounts = m;
  }

  /** `f` on our craft, our fleet and our mounts in place (null: we fly it ourselves). */
  run<T>(f: (c: CameraController) => T): T | null {
    const h = this.c;
    if (!h) return null;
    if (this.inside) return f(h);
    this.inside = true;
    this.swap();
    try {
      return f(h);
    } finally {
      this.swap();
      this.inside = false;
    }
  }

  /** Its frame: `time` the scene's at its start [M]. */
  step(dt: number, time: number) {
    const h = this.c;
    if (!h) return;
    const page = this.host.camera().s as unknown as Fields,
      own = h.s as unknown as Fields;
    for (const k of Object.keys(page)) if (own[k] !== page[k] && !CRAFT_SETTINGS.includes(k as keyof Settings)) own[k] = page[k];
    this.run((c) => {
      c.update(dt, time);
      this.guard.step(c, c.nowTime(), (line) => this.host.say(line), this.host.key());
    });
    // (each kind followed was left behind as a craft of ours when the next was taken: none of his was — a copy of it stood where he is)
    for (const k of Object.keys(fleet.free) as VesselId[]) if (!this.left[k]) delete fleet.free[k];
  }

  /** Back at our own controls: our flight in the page's controller again, where it has come to. True: it was held. */
  end(): boolean {
    const h = this.c;
    if (!h) return false;
    const c = this.host.camera();
    this.swap();
    this.c = null;
    c.puppet = null;
    c.followsOther = false;
    Object.assign(h, { radarSources: this.sources });
    const { time, prevTime } = c;
    exchange(c, h);
    // (the scene's clock is where the page's has come to, its frame over; ours was at its start)
    Object.assign(c, { time, prevTime });
    // (the others' launch pads as heard meanwhile)
    c.pads.room = h.pads.room;
    fleet.activePose = () => c.activePoseNow();
    const page = c.s as unknown as Fields,
      own = h.s as unknown as Fields;
    for (const k of CRAFT_SETTINGS) page[k] = own[k];
    this.other = {};
    this.left = {};
    // (the pilot ejected: the craft he left placed again as it falls, the eye on him)
    const left = c.ejection;
    if (left) c.puppet = () => leftPose(c, left);
    if (left?.onPilot) c.onEjectView?.();
    return true;
  }
}

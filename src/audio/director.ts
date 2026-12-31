// The sound director: watches the flight every frame and turns what changes into sound — the
// flight computer's beeps (SAS, holds, autopilots, targets, manoeuvre countdowns, spheres of
// influence, landings, alarms) and the thrusters and cabin (continuous, see engine.ts). Also the
// interface's clicks, delegated from the DOM.

import type { MarkerKind } from "../game/approach-audio";
import type { RotorVoice } from "./drone-voice";
import type { Settings } from "../settings";
import { t, tf } from "../i18n";
import type { RangerStatus } from "../game/status";
import { alertsOf, type GpwsFlight, gpwsOf, highImpact, ImpactHold } from "../game/gpws";
import { gameLog } from "../game/log";
import { fleet } from "../fleet";
import { GEARS, type GearOut } from "../gear";
import { jetLevel, rcsClusters, type ThrustAsked } from "../jets";
import { isLocalFlyer, VESSELS } from "../vessels";
import type { HeliVoice } from "./heli-voice";
import { SeaEar, type SeaHeard } from "./sea-voice";
import { CraftAlarms, heardVoices } from "../a320/sound/alarms";
import { alarms } from "./alarmdesk";
import { sound, type Cue, type EngineSpace } from "./engine";
import { mixOf } from "./mixer";
import type { CraftVoice } from "../a320/sound/types";
import type { LaunchSound } from "../controller/launchcine";
import { hapticMix, haptics } from "../input/haptics";
import type { AlarmDetail, AlarmId } from "./alarms";
import { told } from "../game/told";
import type { ShuttleSound } from "../shuttle/sound";
import { airCutoff, centroid, doppler, hearing, radialSpeed, type ShipPose, shipSource, soundSpeed } from "./space";
const HOLDS = ["prograde", "retrograde", "normal", "antinormal", "radialOut", "radialIn", "target", "antiTarget", "maneuver"];

/** What the director reads of the flight (a subset of CameraController.flightInfo()). */
export interface FlightSnapshot {
  sas: boolean;
  hold: string;
  auto: string;
  precision: boolean;
  landed: boolean;
  plan: { nodes: { t: number }[]; burning: boolean; now: number } | null;
  surface: { air: number; vVert: number; vHor: number; alt?: number; landed?: boolean; rolling?: boolean } | null;
  air?: {
    heat: number;
    mach: number;
    inAir: boolean;
    g?: number;
    hull?: number;
    q?: number;
    stalled?: boolean;
    mode?: string;
    gearDown?: boolean;
    flaps?: number;
    /** the buffet at high incidence 0…1, the dynamic pressure's share in it */
    buffet?: number;
  } | null;
  /** another player's craft, followed: no alarm of ours on it */
  followed?: boolean;
  /** its pilot has left it (controller/telemetry.ts) */
  left?: boolean;
  /** the pilot's body (game/gstrain.ts): the load felt [g], passed out */
  body?: { felt: number; gloc: boolean } | null;
  /** the approach flown (its final), the straight flight path's seconds to the ground (game/gpws.ts) */
  entry?: { app: { final?: boolean } | null } | null;
  terrainAhead?: number;
  /** the engines' proper acceleration [c²/M] (the load in vacuum) */
  accel?: number;
  engine: { fuel: { empty: boolean; fraction: number } | null };
  path: { fate: string } | null;
  /** the target's and the station port's directions from the eye (the camera's frame: right, up, forward) */
  dirs?: { target: [number, number, number] | null; dock?: [number, number, number] | null };
  /** the docking in reach: to what, the rings' distance [m] */
  dock?: { target: string; range: number } | null;
}

export interface Fired {
  throttle: number;
  rcs: number;
  rcsSide: number;
  turn: number;
  yaw: number;
  at: number;
}

/** The panel's screens from the ear (heard from the cabin's seats): 0.75 m ahead of the eyes, 0.4 m below
 *  (ship frame) — the eye's own place drops out (S·(eye + d) + t = S·d): whatever mount the pose was
 *  taken at — a frame's lag behind a change of vessel or of mount put it metres off. */
function panelFrom(pose: ShipPose): [number, number, number] {
  const d = [0, -0.4, 0.75];
  const c = pose.S.map((row) => row[0] * d[0]! + row[1] * d[1]! + row[2] * d[2]!) as [number, number, number];
  return [c[0], c[1], -c[2]];
}

/** A launch in the engine's panner: its way only, at the panner's own distance; the air's highs lost on the way. */
export function launchSpace(L: LaunchSound): EngineSpace {
  const l = Math.hypot(...L.dir) || 1;
  const k = 10 / l;
  return { pos: [L.dir[0] * k, L.dir[1] * k, -L.dir[2] * k], dist: L.dist, dop: L.dop, cutoff: L.aboard ? 20000 : airCutoff(L.dist, 1) };
}

export class SoundDirector {
  /** the last Mach number (the boom when it crosses 1) */
  private mach = 0;
  /** the approach whose ident was keyed (PLAN-APPROCHES AP9) */
  private identKey = "";
  private prev: {
    sas: boolean;
    hold: string;
    auto: string;
    precision: boolean;
    landed: boolean;
    burning: boolean;
    soi: string;
    side: string;
    target: string;
    mount: string;
    empty: boolean;
    low: boolean;
    toNode: number;
  } | null = null;
  private spin = 0;
  /** the engine's last distance from the ear [m] (its radial speed: the Doppler) */
  private engDist = Number.NaN;
  private vr = 0;
  /** the wheels' loads last frame, the runway's joints' distance (the vibrations — H5) */
  private wheelsWere: number[] = [];
  private jointDist = 0;
  /** the flown craft's place from a standing listener last frame [m], the listener in its Mach cone (S7) */
  private cone: { p: [number, number, number] | null; inside: boolean } = { p: null, inside: false };
  /** the hull's temperature last frame [K] and its rate, smoothed (the thermal ticks — S4) */
  private hullT = Number.NaN;
  private heating = 0;
  /** the flown craft's thruster clusters (S3), by vessel */
  private clusterCache: { vessel: string; cl: ReturnType<typeof rcsClusters> } | null = null;

  /** the breakers' voices, each kept on its wave */
  private seaEar = new SeaEar();

  /** the A320's recordings that are alarms */
  private craftAlarms = new CraftAlarms();

  constructor(private s: Settings) {
    this.applyMix();
    // (events that are messages rather than states)
    gameLog.on((e) => {
      // (a part of the game that failed: named, like every alarm — before, a buzz with nothing written)
      if (e.kind === "error") alarms.event("fault", { text: e.text.split("\n")[0]!.slice(0, 120) });
      // (the vibrations first: felt with the sound off — H5)
      // (the messages as said, in the game's language: game/told.ts — in French the docking, the undocking and the crash were silent)
      const what = e.kind === "pilot" || e.kind === "warn" ? told(e.text) : null;
      if (what === "docked") haptics.impulse("dock");
      else if (what === "undocked") haptics.impulse("undock");
      else if (what === "crashed") haptics.impulse("crash");
      if (!this.s.sound) return;
      // (docking: the capture, the hooks, the latches; undocking: the springs — S6)
      const cue = what && ({ docked: "dock", undocked: "undock", crashed: "crash", arrived: "arrive" } as const)[what];
      if (cue) sound.play(cue);
    });
    // the interface: a click for every button, a breath on hover over the main controls
    addEventListener(
      "pointerdown",
      (e) => {
        const b = (e.target as HTMLElement | null)?.closest?.("button, [role=tab], .sp-seg button, input[type=checkbox], select");
        if (b && !(b as HTMLButtonElement).disabled) this.cue("click");
      },
      { capture: true, passive: true },
    );
    addEventListener(
      "pointerover",
      (e: PointerEvent) => {
        const t = e.target as HTMLElement | null;
        const b = t?.closest?.("#topbar button, .tb-menu button, .sg-card, .fl-btn");
        if (b && !b.contains(e.relatedTarget as Node | null)) this.cue("hover");
      },
      { passive: true },
    );
  }

  /** The mix the settings ask (audio/mixer.ts), every frame and after a change: whoever wrote them — the panel, TARS, a preset, a
   *  save —, the mixer follows. */
  applyMix() {
    const s = this.s;
    sound.setHeadphones(!!s.soundHeadphones);
    haptics.intensity = s.haptics ?? 0.6;
    const m = mixOf(s);
    sound.setMix(m.mix, m.enabled);
  }

  private readonly impact = new ImpactHold();
  /** The alarms this frame (audio/alarms.ts): those of the ground and of the path raised, the A320's own named; the board judges,
   *  the one heard sounds. The A320's voices let through. */
  private alarmFrame(dt: number, o: Parameters<SoundDirector["update"]>[1], inside: boolean): CraftVoice[] | null {
    const { info, status } = o;
    const s = this.s;
    const craft = o.flying && o.craft?.length ? o.craft : null;
    // a collision course (the horizon, a body), the ground coming. Low over the ground (3 km), the ground's own warnings
    // (game/gpws.ts): on the wings, the ground ahead along the flight path — the free fall's impact, always seconds away low on
    // the wings, rang the whole of a low flight —; falling, its closure. Higher, the free fall's impact within 45 s, on the wings a
    // dive's ground within 10 s (highImpact).
    // (a craft with its own EGPWS — the A320's recordings: src/a320/sound/callouts.ts —, a drone, whose pilot reads its OSD: none)
    const followed = !!info?.followed;
    // (nor to a pilot who has left it, under his canopy)
    if (o.flying && info && !info.landed && !followed && !info.left && fleet.active !== "a320" && !isLocalFlyer(fleet.active)) {
      const impact = status?.next?.kind === "impact" ? status.next.inS : Number.POSITIVE_INFINITY;
      const g = gpwsOf(info as GpwsFlight, alertsOf(s.vessel, s.groundAlerts ?? "reduced"));
      if (info.path?.fate === "horizon")
        alarms.raise("collision", {
          text: t("Gargantua's horizon"),
          why: t("The predicted path falls into Gargantua's horizon: beyond it nothing comes back, not even light."),
        });
      else if (g.low) {
        if (g.pullUp) alarms.raise("pull-up");
        else if (g.terrain) alarms.raise("terrain");
      } else {
        const inS = this.impact.step(highImpact(info as GpwsFlight, impact), o.live && !o.held ? dt : 0);
        if (inS !== null) alarms.raise("collision", { text: tf("Impact in {0} s", Math.max(0, Math.round(inS))) });
      }
    }
    // (the time held: its one-shots remembered as they were — read as gone, each rang again at the resume)
    // (another's A320 followed: our own's alarms, where they stood, are not his)
    if (o.live || !craft || followed) {
      const own = this.craftAlarms.step(followed ? null : craft, inside);
      for (const id of own.raise) alarms.raise(id, o.craftAlert?.(id) ?? {});
      for (const id of own.event) alarms.event(id, o.craftAlert?.(id) ?? {});
    }
    const f = alarms.step(performance.now(), o.live);
    sound.alarmTone(f.tone);
    return craft && heardVoices(craft, f.heard);
  }

  cue(c: Cue, arg = 0) {
    if (this.s.sound) sound.play(c, arg);
  }

  /** A lightning flash `distM` metres off: its thunder, after the sound's flight at cSound [m/s] (N5; a giant's — P11 D5). */
  thunder(distM: number, cSound?: number) {
    if (this.s.sound) sound.thunderAt(distM, cSound);
  }

  /** Where the main engine is from the ear: its nozzles placed by the camera's pose on the ship (or a
   *  spectator's view of it), the air between, the Doppler of a passing ship (S1). */
  private engineSpace(pose: ShipPose | null, air: number, dt: number, warp: number): EngineSpace | null {
    if (!pose) return null;
    const V = VESSELS[fleet.active];
    const at = shipSource(pose, centroid(V.jets.filter((j) => j.main).map((j) => j.p)));
    const dist = Math.hypot(...at);
    // (the radial speed smoothed over ~0.3 s: a frame's jitter is not a pitch; the flight's own, not the
    // screen's — at ×4 a 200 m/s pass closed at 800 m/s, every pass shifted an octave)
    const vr = warp > 0 ? radialSpeed(this.engDist, dist, dt) / warp : 0;
    this.engDist = dist;
    this.vr += (vr - this.vr) * Math.min(1, dt / 0.3);
    return { pos: at, dist, dop: doppler(this.vr, soundSpeed(air)), cutoff: airCutoff(dist, air) };
  }

  /** The wheels for the sound: where each is from the ear, its load; the speed over the ground, the brakes. */
  private groundSound(
    pose: ShipPose | null,
    gear: GearOut | null,
    sf: FlightSnapshot["surface"],
    info: FlightSnapshot | null,
    throttle: number,
  ) {
    const def = GEARS[fleet.active];
    if (!pose || !gear || !def || !sf) return null;
    const wheels = def.legs.map((L, k) => ({ pos: shipSource(pose, L.at), load: gear.legs[k]?.load ?? 0 }));
    const all = gear.contact === def.legs.length;
    return { wheels, speed: Math.hypot(sf.vHor, sf.vVert), brake: all && info?.auto === "none" && throttle < 0.01 ? 1 : 0 };
  }

  /** The station near (S6): the docking in reach — its port where the eye sees it —, else the target when
   *  it is the ISS or the Endurance, within 2 km; docked to it (the flown craft's assembly holding it). */
  private stationSound(info: FlightSnapshot | null, status: RangerStatus | null, pose: ShipPose | null) {
    // (docked to one — the capture over, no docking in reach any more —: heard through the port's ring)
    const held = fleet.assembly(fleet.active).find((v) => (v === "iss" || v === "endurance") && v !== fleet.active);
    if (held && pose) {
      const port = VESSELS[fleet.active].ports[0]?.centre ?? [0, 1, -5];
      const pos = shipSource(pose, port);
      return { pos, dist: Math.hypot(...pos), docked: true };
    }
    const D = info?.dock;
    const T = status?.target;
    const big = (id: string) => (id === "iss" || id === "endurance") && id !== fleet.active;
    let id: string, d: [number, number, number] | null | undefined, dist: number;
    if (D && big(D.target)) {
      id = D.target;
      d = info?.dirs?.dock;
      dist = Math.max(D.range, 2);
    } else if (T && big(T.id)) {
      id = T.id;
      d = info?.dirs?.target;
      dist = T.distKm * 1000;
    } else return null;
    if (!d || !(dist < 2000)) return null;
    const docked = fleet.assembly(fleet.active).includes(id as never);
    return { pos: [d[0] * dist, d[1] * dist, -d[2] * dist] as [number, number, number], dist, docked };
  }

  /**
   * The sonic boom (S7): a standing listener — a spectator, the fly-by's camera — hears it as the craft's
   * Mach cone sweeps it: the craft's place and velocity seen from it (frame to frame, the flight's own time),
   * the listener inside the cone — behind the craft, within asin(1/M) of its wake's axis — now and not the
   * frame before. The cone is where the sound emitted on the way has reached: its delay is in it already.
   */
  private sonicCone(pose: ShipPose | null, M: number, dt: number, warp: number, standing: boolean) {
    const p = pose ? ([...pose.t] as [number, number, number]) : null;
    const prev = this.cone.p;
    this.cone.p = p;
    if (!p || !prev || !standing || !(M > 1) || !(warp > 0) || !(dt > 0)) {
      this.cone.inside = false;
      return;
    }
    const v = [0, 1, 2].map((k) => (p[k]! - prev[k]!) / (dt * warp));
    const vl = Math.hypot(...v);
    const d = Math.hypot(...p);
    // (a camera's jump — the fly-by moving on to wait further —: no motion of the craft)
    if (vl < 100 || vl > 4000 || d < 1) return;
    const cosA = (p[0] * v[0]! + p[1] * v[1]! + p[2] * v[2]!) / (d * vl);
    const inside = cosA > Math.sqrt(1 - 1 / (M * M));
    if (inside && !this.cone.inside) {
      if (this.s.sound) sound.boomAt(Math.min(1, Math.sqrt(400 / d)), 0.06 + 15 / (M * 300));
      haptics.impulse("boom", Math.min(1, Math.sqrt(400 / d)));
    }
    this.cone.inside = inside;
  }

  /**
   * The vibrations (PLAN-HOTAS H5, input/haptics.ts) — felt with the sound off too: the continuous rumble (the
   * engine, the plasma, the rolling), each wheel's touch, the runway's joints.
   */
  private feel(dt: number, on: boolean, throttle: number, plasma: number, ground: ReturnType<SoundDirector["groundSound"]>) {
    const rolling = on && ground?.wheels.some((w) => w.load > 0) ? ground.speed : 0;
    haptics.continuous(on ? hapticMix({ throttle, plasma, rolling }) : { strong: 0, weak: 0 });
    if (!on || !ground) {
      this.wheelsWere = [];
      return;
    }
    ground.wheels.forEach((w, k) => {
      if ((this.wheelsWere[k] ?? 0) <= 0 && w.load > 0 && ground.speed > 10) haptics.impulse("wheel", Math.min(ground.speed / 100, 1));
      this.wheelsWere[k] = w.load;
    });
    if (rolling > 3) {
      this.jointDist += rolling * dt;
      if (this.jointDist > 15) {
        this.jointDist %= 15;
        haptics.impulse("joint", Math.min(rolling / 60, 1));
      }
    }
  }

  /** The load the crew feels [g]: the air's on the airframe, else the engines' push (in vacuum). */
  private felt(info: FlightSnapshot | null) {
    if (!info) return 1;
    // (a fighter's pilot: the load at his eyes, lagging — game/gstrain.ts)
    if (fleet.active === "f35" && info.body) return info.body.felt;
    if (info.air?.inAir && info.air.g !== undefined) return info.air.g;
    const gUnit = 2.99792458e8 ** 2 / (1476.625 * this.s.massSolar) / 9.80665;
    return (info.accel ?? 0) * gUnit;
  }

  /** The hull heating [K/s], smoothed over ~2 s. */
  private hullHeating(info: FlightSnapshot | null, dt: number) {
    const T = info?.air?.hull;
    if (T === undefined || !Number.isFinite(T) || dt <= 0) return 0;
    const r = Number.isFinite(this.hullT) ? (T - this.hullT) / dt : 0;
    this.hullT = T;
    this.heating += (r - this.heating) * Math.min(1, dt / 2);
    return this.heating;
  }

  /** Each attitude thruster cluster where it sits from the ear and how hard it fires — the jets the renderer
   *  draws (jets.ts), the clusters' strongest (S3). */
  private clusterSound(pose: ShipPose, th: ThrustAsked) {
    const V = VESSELS[fleet.active];
    if (this.clusterCache?.vessel !== V.id) this.clusterCache = { vessel: V.id, cl: rcsClusters(V) };
    return this.clusterCache.cl.slice(0, 8).map((c) => ({
      pos: shipSource(pose, c.p),
      level: Math.max(0, ...c.jets.map((i) => jetLevel(V, V.jets[i]!, i, th))),
    }));
  }

  /** Every frame. `flying`: the Ranger is piloted and shown; `live`: the simulation's time runs; `pose`: the
   *  camera's against the ship (a spectator's view of it: `spectator`). */
  update(
    dt: number,
    o: {
      flying: boolean;
      live: boolean;
      /** the time runs but the flight is held — its shaders compiling, its GPU coming back (game/session.ts `waitHeld`, `gpuHeld`) —: what is
       *  read of it is not flown yet */
      held?: boolean;
      info: FlightSnapshot | null;
      status: RangerStatus | null;
      fired: Fired;
      pose?: ShipPose | null;
      spectator?: boolean;
      /** the thrust asked (the renderer's: its plumes), the thruster clusters' (S3) */
      thrust?: ThrustAsked | null;
      /** the gear's last state (its legs' loads) and the wind at the ground [m/s] (S5) */
      gear?: GearOut | null;
      groundWind?: number;
      /** the rain where the view is (PLAN-PLUIE P5; 0: none, or the time held) */
      rain?: number;
      /** what there is to hear of the sea from the view (null: none, or the time held) */
      sea?: SeaHeard | null;
      /** the view a still camera's (the director's fly-by, its tracking shot): the boom heard standing */
      standing?: boolean;
      /** an aircraft's turbofan (engine.ts EngineState.jet) */
      jet?: { spool: number; thrust: number; ab: number; fan: number } | null;
      /** a craft heard by its recordings (the A320's — src/a320/sound: FlightGear's): its voices this frame */
      craft?: CraftVoice[] | null;
      /** what one of its alarms is about (the ECAM's line) */
      craftAlert?: (id: AlarmId) => AlarmDetail | null;
      /** (PLAN-DRONE-SIM-AAA DS9) the flown drone (controller/droneflight.ts droneSound): its rotors' voices, its last strike
       *  not yet heard — no rocket's or thrusters' synthesis under it */
      drone?: { rotors: readonly RotorVoice[]; hit: { mat: string; speed: number } | null } | null;
      /** the flown helicopter's voice (audio/heli-voice.ts, from controller/heliflight.ts heliSound) */
      heli?: HeliVoice | null;
      /** the approach flown in the headset (PLAN-APPROCHES AP9 — controller/ils.ts approachAudio): its localizer's ident when
       *  received, the marker beacon over which the craft passes */
      approach?: { key: string; ident: string | null; marker: MarkerKind | null } | null;
      /** a launch, as it reaches the view (controller/launchcine.ts): its engines' sound late, from where they were */
      launch?: LaunchSound | null;
      /** the Space Shuttle's machinery this frame (shuttle/sound.ts): at work, knocking */
      shuttle?: ShuttleSound | null;
    },
  ) {
    const s = this.s;
    const { info, status, flying } = o;
    this.applyMix();
    const inCabin = hearing(s.shipMount, !!o.spectator) === "cabin";
    const craft = this.alarmFrame(dt, o, inCabin);
    // (the approach's ident keyed once an approach — its localizer received: the pilot identifies the aid —; the markers while
    // over them; each as the player's settings ask)
    const ap = flying && s.sound ? (o.approach ?? null) : null;
    if (ap?.ident && s.ilsIdentAudio && this.identKey !== ap.key) {
      this.identKey = ap.key;
      sound.morse(ap.ident);
    }
    if (!ap) this.identKey = "";
    sound.marker(ap && s.markerAudio ? ap.marker : null);
    // ---- continuous: thrusters, cabin, wind
    // (a craft heard by its recordings: no rocket's synthesis under them)
    const fresh = flying && performance.now() - o.fired.at < 300 && !o.craft?.length && !o.drone && !o.heli;
    const drone = flying ? (o.drone ?? null) : null;
    if (drone?.hit && o.live) sound.droneHit(drone.hit.mat, drone.hit.speed);
    const L = flying && !drone ? (o.launch ?? null) : null;
    // (a launch: its main engines, its boosters over them, as they are heard — not as they burn)
    const f = {
      ...(fresh ? o.fired : { throttle: 0, rcs: 0, rcsSide: 0, turn: 0, yaw: 0, at: 0 }),
      ...(L ? { throttle: Math.min(1, 0.55 * L.ssme + 0.75 * L.srb) } : {}),
    };
    if (L && o.live && s.sound) for (const b of L.bangs) sound.launchCue(b.kind, b.level);
    if (L && o.live) for (const b of L.bangs) if (b.kind !== "release") haptics.impulse("boom", b.level);
    const own = flying && o.pose ? (o.shuttle ?? null) : null;
    if (own && o.live && s.sound) for (const k of own.knocks) sound.worksKnock(k.kind, shipSource(o.pose!, k.at));
    this.spin += (f.yaw - this.spin) * Math.min(1, dt * 4);
    const sf = info?.surface ?? null;
    const ground = this.groundSound(o.pose ?? null, o.gear ?? null, sf, info, f.throttle);
    const plasma = info?.air?.inAir ? Math.min(Math.max((Math.log10(Math.max(info.air.heat, 1)) - 4.6) / 1.7, 0), 1) : 0;
    this.feel(dt, flying && o.live, f.throttle, plasma, ground);
    sound.update({
      throttle: f.throttle,
      // (turning hard fires the RCS too, as the wheels saturate)
      rcs: Math.max(f.rcs, (0.55 * Math.max(0, f.turn - 0.6)) / 0.4),
      rcsPan: f.rcs > 0.05 ? -f.rcsSide : -0.5 * Math.sign(f.yaw),
      spin: this.spin,
      torque: f.turn,
      // (the cockpit and the cabin aboard, the hull's mounts through its structure — the audit's § 12: the
      // cockpit was heard as an outside view)
      inside: !!L?.aboard || hearing(s.shipMount, !!o.spectator) !== "outside",
      launch: L ? { srb: L.srb, water: L.water } : null,
      works: own?.works.map((w) => ({ id: w.id, level: w.level, pitch: w.pitch, pos: shipSource(o.pose!, w.at) })) ?? null,
      rcsClusters: fresh && o.pose && o.thrust ? this.clusterSound(o.pose, o.thrust) : null,
      // (each craft its voice — X7)
      // (a launcher's: lower the more its boosters make of it)
      voice: L
        ? { pitch: 0.9 - (0.35 * L.srb) / Math.max(L.srb + L.ssme, 1e-3), rcs: 1, sub: 0.75 }
        : (VESSELS[fleet.active].sound ?? null),
      // (the cabin — S4: how the view hears the ship, the load the crew feels, the hull heating, the panel)
      hearing: L?.aboard && hearing(s.shipMount, !!o.spectator) === "outside" ? "hull" : hearing(s.shipMount, !!o.spectator),
      g: this.felt(info),
      heating: this.hullHeating(info, dt),
      panel: o.pose ? panelFrom(o.pose) : null,
      // (the ground — S5: the wheels where they are, their loads; the speed over it; the brakes as motion.ts
      // sets them — the engine idle, no autopilot, every wheel down)
      ground,
      groundWind: o.groundWind ?? 0,
      station: this.stationSound(info, status, o.pose ?? null),
      // (a launch: from where it was as it made what is heard now; its loudness told already — the panner only turns it)
      space: L
        ? launchSpace(L)
        : this.engineSpace(
            o.pose ?? null,
            sf ? Math.min(sf.air / 1.225, 2) : 0,
            dt,
            o.live ? s.timeSpeed * 4.925490947e-6 * s.massSolar : 0,
          ),
      air: sf ? Math.min(sf.air / 1.225, 2) : 0,
      airspeed: sf ? Math.hypot(sf.vVert, sf.vHor) : 0,
      plasma,
      aboard: flying,
      live: o.live,
      rain: o.rain ?? 0,
      sea: o.sea ? this.seaEar.voice(o.sea) : null,
      jet: flying ? (o.jet ?? null) : null,
      drone: drone?.rotors ?? null,
      heli: flying ? (o.heli ?? null) : null,
      // (the F-35's pilot in his mask, from its cockpit; G-LOC; the wing's buffet, by the dynamic pressure)
      mask: flying && fleet.active === "f35" && s.f35Breathing && hearing(s.shipMount, !!o.spectator) === "cabin",
      out: flying && !!info?.body?.gloc && s.f35GEffects,
      buffet: flying ? (info?.air?.buffet ?? 0) * Math.min((info?.air?.q ?? 0) / 4000, 1) : 0,
    });
    // (a craft's recordings — the A320's —, placed about the ear as the engine is: through the cabin or outside)
    const pose = o.pose ?? null;
    sound.craftFrame(craft, { inside: inCabin, toEar: (p) => (pose ? shipSource(pose, p) : [0, 0, -1]) }, dt);
    if (!flying || !info) {
      this.prev = null;
      return;
    }

    // ---- the flight computer: what changed since the last frame
    const burning = !!info.plan?.burning;
    const fuel = info.engine.fuel;
    const node = info.plan?.nodes[0];
    const toNode =
      node && info.plan && info.auto === "node" && !burning && s.timeSpeed > 0 ? (node.t - info.plan.now) / s.timeSpeed : Infinity;
    const now = {
      sas: info.sas,
      hold: info.hold,
      auto: info.auto,
      precision: info.precision,
      landed: info.landed,
      burning,
      soi: status?.soi ?? "",
      side: status?.side ?? "",
      target: s.target,
      mount: s.shipMount,
      empty: !!fuel?.empty,
      low: !!fuel && !fuel.empty && fuel.fraction < 0.15,
      toNode,
    };
    const p = this.prev;
    this.prev = now;
    if (!p) return;
    if (now.sas !== p.sas) this.cue(now.sas ? "sas-on" : "sas-off");
    if (now.hold !== p.hold) now.hold === "none" ? this.cue("hold-off") : this.cue("hold", Math.max(0, HOLDS.indexOf(now.hold)));
    if (now.auto !== p.auto) {
      if (now.auto === "none") this.cue("auto-off");
      else if (now.auto === "takeoff") this.cue("liftoff");
      else this.cue("auto-on");
    }
    if (now.precision !== p.precision) this.cue(now.precision ? "precision-on" : "precision-off");
    if (now.landed && !p.landed) this.cue("touchdown");
    if (now.target !== p.target) this.cue("target");
    // through Mach 1 in the air, aboard (and on the views riding with the ship): the airframe's shudder —
    // one's own boom is never heard (S7); the boom is a standing listener's, its Mach cone sweeping it
    const M = info.air?.inAir ? info.air.mach : 0;
    const standing = !!o.spectator || s.shipMount === "flyby" || (s.shipMount === "director" && !!o.standing);
    if (this.mach < 1 !== M < 1 && this.mach > 0 && M > 0 && Math.abs(M - this.mach) < 0.2 && !standing) {
      this.cue("transonic");
      haptics.impulse("transonic");
    }
    this.mach = M;
    this.sonicCone(o.pose ?? null, M, dt, o.live ? s.timeSpeed * 4.925490947e-6 * s.massSolar : 0, standing);
    if (now.mount !== p.mount) this.cue("mount");
    if (now.side !== p.side && p.side && now.side && now.side !== "throat" && p.side !== "throat") this.cue("wormhole");
    else if (now.soi !== p.soi && p.soi && now.soi) this.cue("soi");
    // a manoeuvre: 5 … 1 before the node (the wall clock's seconds), then the ignition, the cut-off
    for (let k = 5; k >= 1; k--) if (p.toNode > k && now.toNode <= k && now.toNode > k - 1) this.cue("node-tick");
    if (burning && !p.burning) this.cue("node-go");
    if (!burning && p.burning) this.cue("burn-end");
    if (now.low && !p.low && !info.followed) alarms.event("fuel-low");
    if (now.empty && !p.empty && !info.followed) alarms.event("fuel-empty");
  }
}

// The simulation's step, one for everything that moves the scene: the live loop, the automation
// (__bh.step) and the video (renderdialog.ts) run the same code, so a video plays what the live view
// would have — the camera's modes, the ship and its autopilots, the mission, the cinematics, the clock.
//
// Two clocks: the scene's time [M] (the bodies, the disk, the ship's flight: the time warp scales it)
// and the playback clock [s] (seconds of running time: the flames' flicker, the liquid throat's
// waves). Paused, neither moves: nothing the time drives changes and the image converges at once.

import { BAIL_MESHES } from "./game/eject";
import type { CameraController } from "./controls";
import type { Renderer } from "./renderer";
import type { Settings } from "./settings";
import type { FlightInfo as FullFlightInfo } from "./controller/telemetry";
import { timeRate, warpFactor } from "./clock";
import { setSceneTime } from "./wormhole";
import { applyF35Variant } from "./f35/variant";
import { fleet } from "./fleet";
import { VESSELS } from "./vessels";
import { RCS_LEAST } from "./jets";
import { hullAfloat } from "./controller/afloat";
import { ourWake } from "./controller/seatraffic";
import { approachLights } from "./controller/approach-lights";
import { launchFxFrame } from "./controller/launchfx";
import { sohoPad } from "./controller/soho-pad";
import { M_SECONDS } from "./units";
import { padLeanNow } from "./controller/launchpad";
import { orbiterLamps } from "./controller/orbiter";
import { FLOOD_LUX } from "./launch/fx";
import { shuttleRunway } from "./controller/shuttlerunway";
import {
  lighthouseBeamsNow,
  lighthouseFrame,
  lighthouseGlintsNow,
  lighthouseStats,
  lighthouseTowers,
  shoreLightsFrame,
} from "./controller/lighthouses";
import { hazeSigma } from "./world/lighthouses/beams";
import { earthView } from "./controller/netcraft";

/** The flight figures the renderer takes from (controller/telemetry.ts): the re-entry glow. */
type FlightInfo = Pick<FullFlightInfo, "surface" | "air"> | null;

export class Simulation {
  /** the scene's time [M] */
  time = 0;
  /** the playback clock: seconds of running time [s] */
  play = 0;
  /** the scene's time moved since the last rendered frame */
  timeDirty = false;
  /** the mission (mission.ts), stepped with the camera */
  mission: { update(dt: number): void } | null = null;
  /** the display shake's gain (the jitter probe's lever — src/jitter: 0 takes it out) */
  airShakeGain = 1;
  private firedAt = -1e9;
  private lastFired = 0;
  /** the playback clock and the firing of the last flames handed to the renderer */
  private thrustPlay = Number.NaN;
  private thrustFired = Number.NaN;

  constructor(
    private s: Settings,
    private camera: CameraController,
    private renderer: Renderer,
  ) {}

  /** More instances about the view for the craft's pass, in the free camera (main.ts: the GIS viewer's 3D objects — gis/models3d.ts) */
  viewObjects: ((vc: CameraController) => ReturnType<typeof approachLights>) | null = null;

  /** Before the camera's own step: our craft flown on while another player is followed (game/heldcraft.ts) — at the same clock. */
  beforeStep: ((dt: number, time: number) => void) | null = null;

  /** After each whole step — the loop's and __bh.step's —: what must see the step done, not half (main.ts: the points to
   *  resume a lost craft from, game/resume-point.ts) */
  afterStep: (() => void) | null = null;

  /** Sets the scene's time (a preset, a saved game, a date). */
  setTime(t: number) {
    this.time = t;
    this.timeDirty = true;
    setSceneTime(t);
  }

  /**
   * One step of dt seconds: the camera and the ship (their inputs, modes, cinematics), the mission, then
   * the clocks when time runs. Returns true when the camera moved.
   */
  step(dt: number): boolean {
    const s = this.s;
    setSceneTime(this.time); // (an orbiting wormhole mouth: where it is now)
    this.beforeStep?.(dt, this.time);
    const moved = this.camera.update(dt, this.time);
    this.mission?.update(dt);
    // (the launch pads' towers, arms and countdown, on the scene's clock — controller/launchpad.ts)
    // (the pieces let go first: the launch's effects read where they are now, beside the craft where it is)
    this.camera.ascentLoose(s.animate ? dt * warpFactor(s) : 0);
    this.camera.padStep(s.animate ? dt * warpFactor(s) : 0);
    if (s.animate && timeRate(s) > 0) {
      this.time = this.camera.shipClock() ?? this.time + dt * timeRate(s);
      this.play += dt;
      this.timeDirty = true;
      // the liquid throat's waves: at their own pace while time runs (slower in slow motion)
      if (s.cinematic && s.wormhole && s.waterSpeed > 0) this.renderer.water.clock += dt * s.waterSpeed * Math.min(1, warpFactor(s));
    }
    setSceneTime(this.time); // every display and prediction sees the completed step's clock
    // (the probes' near-field trackers moved on with the craft, here only — the renderer reads them: stationkeep.ts probesFollow)
    this.camera.probesFollow(this.time);
    const f = this.camera.pilot.fired;
    if (f.at !== this.lastFired) {
      this.lastFired = f.at;
      this.firedAt = this.play;
    }
    this.afterStep?.();
    return moved;
  }

  /**
   * What the renderer draws of the flight, from the simulation's state: the ship where the camera is on
   * it, its flames (what the flight computer fired last) and re-entry glow, the predicted path. Paused,
   * the flames and the glow hold as they were. Returns true when the traced image must be redone.
   */
  applyRender(info: FlightInfo): boolean {
    const s = this.s,
      r = this.renderer,
      c = this.camera;
    let changed = false;
    const path = c.gravity ? c.predictPath() : null;
    if (r.setCameraPath(s.showGeodesic && s.pathInView ? path : null)) changed = true;
    r.character = c.character.active ? c.character : null;
    r.camBody = c.cameraBodyPos();
    if (c.character.active) changed = true;
    r.shipPose = s.ship ? c.shipPose() : null;
    // (a spectator out: the ship where it is in its view — moving: the view drawn afresh)
    r.shipPlace = c.spectating ? c.shipFromView() : null;
    if (r.shipPlace && r.shipPlace.dist < 2e4) changed = true;
    const flying = c.piloting && !c.cinematic;
    // (the Earth's traffic — the real aircraft and ships, the sea's own life, the carriers — drawn about the view whether a
    // craft is flown or not (Sam, 24 Nov 2026: the free camera with no craft, a spectator, a tour): placed from the view's
    // own camera — a spectator's, else this one —, the renderer told so (othersFromView: no craft's eye to add when the
    // view has none); its wakes on the sea near the view)
    const vc = c.viewController();
    // (G4-3D, 7th lot: the Earth's axes on the view's camera — the frame the objects about it are placed in —, for the renderer's map from
    // the Sun read on the GIS objects; null away from the Earth)
    {
      const E = earthView(vc);
      r.earthAxesCam = E ? [E.toCam(E.toHome([1, 0, 0])), E.toCam(E.toHome([0, 1, 0])), E.toCam(E.toHome([0, 0, 1]))] : null;
    }
    // (PLAN-PHARES-AAA PH3: the lighthouses' lamps about the view, for the renderer's pass after the temporal histories)
    r.lighthouseLamps = lighthouseFrame(vc, s, s.animate && timeRate(s) > 0, this.time);
    // (PH5: and their beams in the air)
    r.lighthouseBeams = lighthouseBeamsNow();
    r.lighthouseGlints = lighthouseGlintsNow();
    // (the shore's lights on the sea by night: world/shore-lights)
    r.shoreLights = shoreLightsFrame(vc, s, this.time);
    r.lighthouseHaze = hazeSigma(lighthouseStats.visibility);
    // (the approach lights' structures about the view — controller/approach-lights.ts — with them)
    const als = () => approachLights(vc, r.ship, r.groundStamp, performance.now());
    // (PH4: the lighthouses' towers nearest the view and their turning optics)
    const towers = () => lighthouseTowers(vc, s, r.ship, performance.now());
    // (the launch pads about the view, their floodlights by night — controller/launchpad.ts)
    // (SOHO's visit at its launch: its own pad, in the Shuttle's stead — controller/soho-pad.ts)
    const pad36 = sohoPad(vc, !!s.soho && !flying, this.time, s.animate && Math.abs(timeRate(s) * M_SECONDS - 1) < 0.02);
    const flood = pad36 ? pad36.flood : c.padFlood(vc);
    r.padFlood = flood;
    if (flood) {
      r.padFlood = { ...flood, lux: flood.level * FLOOD_LUX };
      r.padFlood.level = flood.level *= r.floodShown(s);
    }
    // (the lights of the runway a Shuttle comes down to — controller/shuttlerunway.ts)
    const rwy = flying ? shuttleRunway(c, vc) : null;
    r.runwayFlood = rwy?.flood ?? null;
    // (the payload bay's floodlights and the station's by its port, at night — controller/orbiter.ts)
    r.dockLamps = flying && !c.spectating ? orbiterLamps(c) : null;
    // (the launch's flames, smoke and water about its pad — controller/launchfx.ts)
    r.launchFx = pad36 ? pad36.fx : launchFxFrame(c, vc);
    if (pad36) {
      r.launchFxAhead();
      // (Cape Canaveral's light, 900 m off: its glints belong to the sea, not to the pad's low ground)
      r.lighthouseGlints = null;
    }
    if (flying && c.pads.on) r.launchFxAhead();
    r.shipLean = padLeanNow(c);
    const earthOthers = () => [
      ...(pad36 ? pad36.ships : c.padShips(vc)),
      ...c.ascentShips(vc),
      ...c.armShips(vc),
      ...c.carrierShips(vc),
      ...c.trafficShips(vc),
      ...c.seaShips(vc),
      ...als(),
      ...towers(),
      ...(this.viewObjects?.(vc) ?? []),
      // (DS10: a drone race's gates and ghost)
      ...c.droneRaceObjects(vc, r.ship),
      ...c.droneLessonObjects(vc, r.ship),
    ];
    if (!flying) {
      if (r.shipThrust) changed = true;
      r.shipThrust = null;
      r.shipReentry = null;
      r.shipContrails = null;
      r.shake = [0, 0];
      r.combatOthers = earthOthers();
      r.othersFromView = true;
      // (no craft flown here: a fight's flares, burning engines and heat left from before not drawn on)
      r.combatGlares = c.padGlares(flood);
      r.eotsHeat = [];
      r.seaWakes = [...c.carrierWakes(), ...c.seaWakes(vc)];
      // (the traffic moving near the view: drawn afresh — the free camera's image converges when nothing moves)
      if (r.combatOthers.length) changed = true;
      return changed;
    }
    // the re-entry's buffeting: the whole image offset (and zoomed so no edge shows — renderer.writeDisplay) while the plasma
    // burns round the craft, from its seat and its near views. Only then: an offset of the image is not a turn of the camera —
    // the HUD, the cockpit's instruments drawn over it stand still while it slides —, and in ordinary flight it read as a
    // tremble. It was once on in any flight, with the dynamic pressure — ±3 to 5 px at 6 to 11 Hz from 30 kPa, a low pass in
    // any craft —, at 25 frames a second sampled near its Nyquist, an erratic shiver; measured (scripts/jitter-lab.ts,
    // docs/progress/JITTER-VOL.md) as nearly all of the image's tremble in level flight. The air's own buffet — Mach 1, the
    // runway, the stall, the turbulence — is camshake.ts's: the camera turned, under the flight-shake setting, as this is now.
    // (Slow enough for the frame rate: 2.7 to 4.9 Hz, well under a 25-frame image's 12.5 Hz)
    const A = info?.air;
    const near = ["cockpit", "cabin", "dorsal", "belly", "rear", "wing", "chase", "quarter"].includes(this.s.shipMount);
    let amp = 0;
    if (A?.inAir && near) {
      const lev = Math.min(Math.max((Math.log10(Math.max(A.heat, 1)) - 4.6) / 1.7, 0), 1);
      amp = 0.0025 * lev;
      if (this.s.shipMount === "cockpit" || this.s.shipMount === "cabin") amp *= 1.6;
    }
    if (c.spectating) amp = 0;
    amp *= Math.max(this.s.flightShake, 0) * this.airShakeGain;
    const tt = this.play;
    r.shake =
      amp > 0
        ? [
            amp * (Math.sin(tt * 30.7) * 0.6 + Math.sin(tt * 21.1 + 1.3) * 0.4),
            amp * (Math.sin(tt * 26.3 + 0.7) * 0.6 + Math.sin(tt * 17.2 + 2.1) * 0.4),
          ]
        : [0, 0];
    // the re-entry's look: the plasma, the hot skin (cooling after, out of the air)
    r.shipReentry =
      A && (A.u || A.shield > 700 || A.hull > 700)
        ? {
            u: A.u ?? [0, 0, 1],
            heat: A.u ? A.heat : 0,
            shield: A.shield,
            hull: A.hull,
            // (its shell of vapour near Mach 1: a launcher's is the launch's own — src/launch/fx.ts vapourAt)
            mach: c.ascent ? 0 : A.mach,
            rho: A.rho,
            glow: A.glow ?? [1, 0.45, 0.32],
            time: this.play,
          }
        : null;
    // the condensation trails (kept in the air: paused, as they were) — and a fight's missiles' smoke
    r.shipContrails = c.contrailsFrame();
    // (a Shuttle gliding to no runway: its crew's meshes there before they are drawn — controller/bailout.ts)
    if (c.entryRun?.told || c.ejection?.bail) for (const id of BAIL_MESHES) r.ship?.has(id);
    // a fight's aircraft (controller/combat.ts); a spectator out (its view not the craft's): the Earth's traffic about it, the fight's
    // aircraft, missiles and ground units, and the air fleet — all placed from the view (Sam, 1 Dec 2026: every view shows every detail)
    r.combatOthers = c.spectating
      ? [...earthOthers(), ...c.combatShips(vc), ...c.wingShips(vc), ...c.ejectShips(vc), ...c.tank320Ships(vc), ...c.roomTaskShips(vc)]
      : [
          ...c.roomTaskShips(),
          ...c.padShips(),
          ...c.ascentShips(),
          ...c.armShips(),
          ...c.carrierShips(),
          ...c.combatShips(),
          ...c.wingShips(),
          ...c.ejectShips(),
          ...c.tank320Ships(),
          ...c.trafficShips(),
          ...c.seaShips(),
          ...als(),
          ...towers(),
          // (DS14, 11 Dec 2026: the GIS's 3D objects — the Eiffel Tower's example — with a craft flown too, when « GIS data » is on
          // in flight (V1): viewObjects gives none otherwise; before, its layers drew in flight but its objects only in the free camera)
          ...(this.viewObjects?.(c) ?? []),
          ...c.droneRaceObjects(c, r.ship),
          ...c.droneLessonObjects(c, r.ship),
        ];
    r.othersFromView = c.spectating;
    // (its flares burning, its chaff's glints — PLAN-RADAR-AAA RD8a)
    // (and the engines burning — PLAN-GUERRE-AAA W4, controller/damage.ts —: their flames)
    // (placed from the eye drawing them: the flown craft's, or a spectator's — every view shows them, Sam, 1 Dec 2026)
    const gv = c.spectating ? vc : c;
    r.combatGlares = [
      ...[...c.combatGlares(gv), ...c.damageGlares(gv), ...c.ejectGlares(gv), ...c.padGlares(flood)],
      ...[...(rwy?.glares ?? []), ...c.heliTaskGlares(gv), ...c.roomTaskGlares(gv)],
    ];
    // (the fight's heat for the EOTS's thermal view — W13b —: asked only while it runs)
    r.eotsHeat = r.eots ? c.combatHeat(gv) : [];
    // the ships' wakes on the sea (controller/seatraffic.ts; trace.wgsl seaWake)
    // (the flown craft's own mark first — low over the sea: its downwash, its spray — N6b)
    r.seaWakes = [...ourWake(c), ...c.carrierWakes(), ...c.seaWakes(vc)];
    r.hullAfloat = hullAfloat(c);
    // (the sea's height about us — the renderer's, from the marine model or the wind —: the ships' motion)
    r.seaSwell = c.seaSwell ?? null;
    c.seaHs = r.seaHs;
    c.seaChop = r.seaChop;
    c.seaChopTo = r.seaChopTo;
    c.reliefStamp = r.reliefStamp;
    // (the F-35's variant as set — its figures, the tanks filled on a change)
    if (applyF35Variant(s.f35Variant)) fleet.fuel.f35 = VESSELS.f35.fuelKg ?? 0;
    if (!s.animate) return changed;
    const pl = info?.surface?.plasma;
    r.shipPlasma = pl && pl.level > 0 ? [...pl.flow, pl.level] : [0, 0, 1, 0];
    const fired = c.pilot.fired;
    // (the RCS's trims too — a docking's 0.1–2 %: jets.ts puffs them —, not only its pushes over 3 %)
    const firing = this.play - this.firedAt < 0.3 && (fired.throttle > 0.01 || fired.rcs > RCS_LEAST || fired.turn > 0.05);
    const was = r.shipThrust !== null;
    r.shipThrust = firing
      ? {
          throttle: fired.throttle,
          force: fired.force,
          torque: fired.torque,
          air: Math.min((info?.surface?.air ?? 0) / 1.225, 1),
          time: this.play,
          boost: c.jetThrust(),
          levels: fired.levels,
        }
      : null;
    // (redrawn when the flames change: lit or put out, or the clock run on — held by __bh.freeze, the same flames as the
    // last frame's, the view refines; they marked it changed every frame, and the frozen view stayed a moving one)
    if (firing !== was || (firing && (this.play !== this.thrustPlay || fired.at !== this.thrustFired))) changed = true;
    this.thrustPlay = this.play;
    this.thrustFired = fired.at;
    return changed;
  }
}

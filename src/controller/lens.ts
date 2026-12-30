// The CameraController — the lens and the telescope.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import { timeRate } from "../clock";
import { AIR_WARP } from "../flightair";
import { cameraFrame } from "../camera";
import { horizon } from "../physics";
import type { Settings } from "../settings";
import { bodyDistance } from "../targeting";
import { mouth } from "../wormhole";

import type { CameraController } from "../controls";
import { TELE_MIN, clamp } from "./util";
import { canDriverOverrideFov } from "../camera/optics";
import { isDroneAction, padThrottleSource } from "../input/dronepad";
import { FLYPAD_ID } from "../input/flypad";
import { freeCameraKeys } from "../input/bindings";
import { fleet } from "../fleet";
import { isAircraft, isHeli, isSpacecraft } from "../vessels";
import type { StickMode } from "../input/dronepad";
import { JETPAD } from "../input/jetpad";
import { shipToCamera } from "../mounts";

declare module "../controls" {
  interface CameraController {
    zoomLens: typeof zoomLens;
    setFov: typeof setFov;
    stopZoom: typeof stopZoom;
    easeLens: typeof easeLens;
    setTelescope: typeof setTelescope;
    zoomBy: typeof zoomBy;
    update: typeof update;
    step: typeof step;
    advance: typeof advanceMethod;
    inThroat: typeof inThroat;
    easeZoom: typeof easeZoom;
    poseKey: typeof poseKey;
    changedSince: typeof changedSince;
    lMin: typeof lMin;
    poseAllowed: typeof poseAllowed;
  }
}

/** Zooms the lens by a factor of its field (eased): 1°…150°, the telescope down to 0.02°. */
function zoomLens(this: CameraController, f: number) {
  const s = this.s;
  // (the lens taken by a view — the director's, the speed's widening —: the player's own field zoomed)
  if (this.lensBase !== null && !s.telescope) {
    this.lensBase = clamp(this.lensBase * f, 1, 150);
    this.activity = performance.now();
    return;
  }
  const [lo, hi] = s.telescope ? [TELE_MIN, 20] : [Math.min(1, s.fov), 150];
  this.fovTarget = clamp((this.fovTarget ?? s.fov) * f, lo, hi);
  this.activity = performance.now();
}

/** Sets the field of view, eased (the panel's own changes land at once: stopZoom). */
function setFov(this: CameraController, fov: number) {
  this.fovTarget = clamp(fov, TELE_MIN, 150);
}

function stopZoom(this: CameraController) {
  this.fovTarget = null;
}

function easeLens(this: CameraController, dt: number) {
  const s = this.s;
  if (this.fovTarget === null) {
    this.fovRate = 0;
    return;
  }
  // (a critically damped spring on the field's logarithm: its rate rising from rest and back — a zoom with no start
  // in a frame, PLAN-CAMERA-AAA CAM9; settled in about a third of a second, as the old ease)
  const cur = Math.log(s.fov),
    tgt = Math.log(this.fovTarget);
  if (Math.abs(tgt - cur) < 2e-4 && Math.abs(this.fovRate) < 1e-3) {
    s.fov = this.fovTarget;
    this.fovTarget = null;
    this.fovRate = 0;
    return;
  }
  const w = 14;
  const h = Math.min(dt, 0.1);
  // (in steps of a hundredth at most: stable at any frame rate)
  let x = cur,
    v = this.fovRate;
  for (let left = h; left > 1e-9; ) {
    const d = Math.min(left, 0.01);
    v += (w * w * (tgt - x) - 2 * w * v) * d;
    x += v * d;
    left -= d;
  }
  this.fovRate = v;
  s.fov = Math.exp(x);
}

/**
 * The telescope: a long lens (fields down to 0.02° — a 70 m focal length on a 35 mm frame), the view
 * held on the target (the tracking a telescope's mount does: it stays centred while everything
 * moves), a reticle with the angular scale. On: the target framed at a third of the view; off: the
 * field and the lock as they were.
 */
function setTelescope(this: CameraController, on: boolean) {
  const s = this.s;
  if (s.telescope === on) return;
  s.telescope = on;
  if (on) {
    this.teleSaved = { fov: this.fovTarget ?? s.fov, lookAt: s.lookAt };
    // Motorized mount defaults to compensating Earth/planet rotation whenever telescope is open
    this.rig.siderealMount = true;
    if (this.rig.star) {
      // Sidereal target active: keep lookAt off, leave orbit mode if needed, and frame according to angular size
      if (s.lookAt) this.setLookAt(false);
      if (s.rotation === "orbit") s.rotation = "free";
      const ang = this.rig.starAng;
      const want = ang > 0 ? clamp(((ang * 360) / Math.PI) * 2.8, 0.15, 12) : 2;
      this.fovTarget = clamp(want, TELE_MIN, 20);
    } else if (this.rig.on && this.rig.ref && s.target === this.rig.ref) {
      // Standing on a body (e.g. Earth) with target still set to that same body: never point straight down at the ground;
      // keep looking at the sky and engage sidereal tracking on the current sky direction!
      if (s.lookAt) this.setLookAt(false);
      const w = this.rigWorld();
      if (w?.ours) {
        this.rig.star = [...w.fwd];
        this.rig.starName = "";
        this.rig.starKey = "";
        this.rig.starAng = 0;
        this.rig.lookKey = "";
      }
      this.fovTarget = clamp(Math.min(s.fov / 4, 5), TELE_MIN, 20);
    } else {
      if (!s.lookAt) this.setLookAt(true);
      const info = this.targetInfo();
      // (a body beyond the wormhole, from our side: its mouth framed — targetInfo's `seen` —, not a point at its
      // centre at the narrowest field)
      const ang = info?.seen ?? 0;
      const want = ang > 0 ? ((ang * 360) / Math.PI) * 3 : s.fov / 8;
      // (the target framed whatever the field it is taken from — 20° at most: bounded by the field in use, a
      // telescope taken off Saturn at 0.02° onto the wormhole's mouth, 0.9° across, stayed at 0.02°)
      this.fovTarget = clamp(want, TELE_MIN, 20);
    }
  } else {
    const sv = this.teleSaved;
    this.fovTarget = clamp(sv ? sv.fov : Math.max(s.fov, 40), 1, 150);
    if (sv && !sv.lookAt) this.setLookAt(false);
    this.teleSaved = null;
  }
  this.activity = performance.now();
  this.onCinematicChange(this.cinematic);
}

function zoomBy(this: CameraController, f: number) {
  if (this.cinematic === "dive" || this.cinematic === "journey") return;
  if (this.orbiting && (this.s.target === "star" || this.s.target === "barycentre")) {
    const s = this.s;
    const dMin = this.followMin();
    const d = this.followD ?? bodyDistance(s, cameraFrame(s), s.target, this.nowTime());
    this.followD = clamp(dMin + (d - dMin) * f, dMin, 2000);
    return;
  }
  if (this.aroundWormhole) {
    // distance to the throat |ℓ| (never through it: fly to cross)
    const lMin = this.lMin();
    const sign = this.targetL < 0 ? -1 : 1;
    this.targetL = sign * clamp(lMin + (Math.abs(this.targetL) - lMin) * f, lMin, 2000);
    return;
  }
  const rMin = horizon(this.s.spin) + 0.05;
  this.targetDistance = clamp(rMin + (this.targetDistance - rMin) * f, rMin, 1000);
}

/**
 * Advances momentum, keyboard, cinematics and the rotation mode; `time` is the scene's time (the
 * star moves). Returns true when the camera changed.
 */
function update(this: CameraController, dt: number, time?: number): boolean {
  // (the player's hands off: no step — unless the view is still being placed by the game, a series' frames)
  if (!this.enabled && !this.placedByGame) return false;
  this.syncLook();
  try {
    return this.step(dt, time);
  } finally {
    this.markLook();
  }
}

function step(this: CameraController, dt: number, time?: number): boolean {
  if (!this.scripted) return this.advance(dt, time);
  // (a video steps the scene: the keys held, the controller's sticks do not reach it)
  const keys = this.keys,
    codes = this.codes;
  this.keys = new Set();
  this.codes = new Set();
  try {
    return this.advance(dt, time);
  } finally {
    this.keys = keys;
    this.codes = codes;
  }
}

function advanceMethod(this: CameraController, dt: number, time?: number): boolean {
  const s = this.s;
  // (the flight's sub-steps budgeted per second of the frame, not per frame: at 30 fps twice a 60 fps
  // frame's — the time warp the same whatever the frame rate; 0.1 s at most, a hitch not caught up)
  this.subCap = Math.round(400 * Math.min(Math.max(dt * 60, 1), 6));
  this.prevTime = Number.isFinite(this.time) ? this.time : (time ?? 0);
  if (time !== undefined) this.time = time;
  this.shipTime = NaN;
  const before = this.poseKey();
  const dragging = this.pointers.size > 0;
  const polled = this.scripted ? null : this.padFrame !== undefined ? this.padFrame : this.pad.poll();
  // (the full-screen map open: it takes its part of the pad first — input/mappad.ts —, the craft reads the rest; not the drone's, both
  // its sticks fly it)
  const mapped = this.character.active || (this.piloting && fleet.active !== "drone");
  const pad = polled && mapped ? (this.mapPad?.(polled, dt) ?? polled) : polled;
  if (pad?.active) this.activity = performance.now();
  // (an aircraft flown with a pad — its own layout, input/jetpad.ts: the F-35's a fighter's, the A320's an airliner's
  // (audit FX-07: before, the general one, a spacecraft's) —: its stick, its head, its zoom, its buttons; the pad's
  // general ones left aside)
  const jetPadOn =
    !!pad &&
    !!pad.held &&
    (isAircraft(fleet.active) || isHeli(fleet.active)) &&
    this.piloting &&
    !this.spectator &&
    !this.character.active &&
    this.outsideView() !== "free" &&
    !this.padControls.flightOwned(pad.id);
  this.jetPadOut = jetPadOn
    ? this.jetPad.step(pad!, dt, fleet.active === "f35" ? "fighter" : isHeli(fleet.active) ? "helicopter" : "airliner")
    : null;
  if (!jetPadOn) this.jetPad.reset();
  // (a spacecraft flown with a pad — its own layout, input/spacepad.ts —: its sticks, its RCS's translation, its holds,
  // the wheel it opens and aims)
  const spacePadOn =
    !!pad &&
    !!pad.held &&
    isSpacecraft(fleet.active) &&
    this.piloting &&
    !this.spectator &&
    !this.character.active &&
    !this.cinematic &&
    this.outsideView() !== "free" &&
    !this.padControls.flightOwned(pad.id);
  if (spacePadOn && this.spacePad.wheel && !this.padWheel?.isOpen()) this.spacePad.wheelClosed();
  this.spacePadOut = spacePadOn ? this.spacePad.step(pad!, dt) : null;
  if (!spacePadOn) this.spacePad.reset();
  // (the drone flown with a pad — its own layout, input/dronepad.ts (DS3): the FPV simulators' sticks by the stick mode, the throttle
  // on the trigger or its stick; A arms, X its mode, Y relaunches)
  const dronePadOn =
    !!pad?.axes &&
    fleet.active === "drone" &&
    this.piloting &&
    !this.spectator &&
    !this.character.active &&
    this.outsideView() !== "free" &&
    !this.padControls.flightOwned(pad.id);
  this.dronePadOut = dronePadOn
    ? this.dronePad.step(
        pad!.axes!,
        pad!.values ?? [],
        Number(s.droneStickMode) as StickMode,
        // (the Flypad's L2 / R2 are buttons, no travel: its throttle is its stick — input/flypad.ts —, centred (3D, as any pad
        // since 22 Dec 2026, Sam) or as a radio's)
        padThrottleSource(pad!.id, s.droneThrottle, FLYPAD_ID),
      )
    : null;
  if (!dronePadOn) this.dronePad.reset();
  if (this.jetPadOut) for (const a of this.jetPadOut.actions) this.onJetPadAction?.(a.action, a.arg);
  else if (this.dronePadOut)
    for (const a of this.dronePadOut.pressed)
      if (isDroneAction(a)) this.onPilotMessage?.(this.droneSystem(a));
      else this.onDronePadAction?.(a);
  else if (this.spacePadOut) {
    for (const a of this.spacePadOut.actions) this.onSpacePadAction?.(a.action, a.arg);
    if (this.spacePad.wheel) this.padWheel?.aim(this.spacePadOut.wheelAim);
  } else if (pad) for (const a of pad.actions) this.onPadAction?.(a);
  // (the controllers through their profiles — a HOTAS, a pad the player set: their buttons' keymap actions)
  const pc = this.scripted ? null : this.padControls.read();
  if (pc) for (const p of pc.pressed) this.onPadKeyAction?.(p.action, p.arg);
  // (the designation cursor — controller/tdc.ts —: held, it takes the sticks' slew; the head stays)
  this.tdcStep(dt, pc?.commands ?? null);

  if (s.ship !== this.piloting) this.setPilot(s.ship);
  if (s.shipMount !== this.lastMount) this.lookOff = [0, 0];
  this.aimShipViews(dt);
  // (the lens on the target — mounts.ts "target" —: its field to frame what it looks at, eased in — given to the lens
  // below)
  if (this.piloting && !this.cinematic && this.outsideView() === "target") {
    const F = this.focusShip();
    const base = this.targetFov ?? s.fov;
    const want = F
      ? Math.min(Math.max((2 * Math.atan(F.size / 2 / Math.max(Math.hypot(...F.q), 1)) * 180) / Math.PI, 1.5), 60)
      : this.lensBaseNow();
    this.targetFov = Math.exp(Math.log(base) + (Math.log(want) - Math.log(base)) * (1 - Math.exp(-dt / 0.35)));
  } else this.targetFov = null;
  if (this.piloting && !this.cinematic && this.outsideView() === "flyby") {
    if (s.shipMount !== this.lastMount) this.flyby.E = null; // (a new fly-by: from where the view is)
    this.flybyStep(dt);
  }
  const pilotNow = this.piloting && this.cinematic !== "dive" && this.cinematic !== "journey";
  // (a spectator out: the keys, the sticks, the zoom are its — the ship's view keeps still)
  const away = !!this.spectator;

  // the target must be in the camera's universe; orbiting uses the target's anchor
  const avail = this.availableTargets();
  if (!avail.includes(s.target)) {
    s.target = avail.includes("hole") ? "hole" : "wormhole";
    this.aimCache = null;
    this.followD = null;
  }
  // flying with the keys (or still gliding): the flight carries the view — no re-anchoring, no
  // aiming — so the camera can go anywhere, e.g. straight through the wormhole
  const FK = freeCameraKeys();
  const flightKeys = [...this.codes].some((c) => (FK[c]?.slice(0, 3) ?? []).some((v) => v !== 0));
  const padFlight = !!pad && (pad.move[0] !== 0 || pad.move[1] !== 0 || pad.move[2] !== 0);
  const flying = !this.gravity && (flightKeys || padFlight || Math.hypot(...this.flyVel) > 1e-3 * this.flySpeed);
  if (this.orbiting && !dragging && !flying) this.ensureAnchor();

  // keyboard (held keys): arrows orbit, or turn the camera (free rotation, flight)
  const kRate = 60 * dt;
  const kx = (this.keys.has("ArrowRight") ? 1 : 0) - (this.keys.has("ArrowLeft") ? 1 : 0);
  const ky = (this.keys.has("ArrowUp") ? 1 : 0) - (this.keys.has("ArrowDown") ? 1 : 0);
  if (kx || ky || this.codes.size) this.activity = performance.now();
  if ((kx || ky) && !pilotNow) {
    if (s.telescope && this.rig.on && !s.lookAt && this.rig.siderealMount && this.rig.star) {
      // Motorized telescope mount slew: scale rate by FOV so high magnification stays fine & keeps sidereal lock
      const stepDeg = 0.65 * s.fov * dt;
      this.slewSidereal(kx * stepDeg, ky * stepDeg);
    } else if (s.telescope && this.rig.on && s.rotation === "tripod" && s.lookAt) {
      const stepDeg = 0.65 * s.fov * dt;
      this.rig.yawOff += kx * stepDeg;
      this.rig.pitchOff = clamp(this.rig.pitchOff + ky * stepDeg, -85, 85);
    } else if (this.orbiting) this.orbitBy(-kx * kRate, -ky * kRate);
    else this.rotateView(kx * kRate, ky * kRate, 0);
  }
  // (about the cabin the keys walk, the throttle is off: the arrows turn the look — 90°/s, 70°/s)
  if ((kx || ky) && pilotNow && !away && s.shipMount === "cabin" && !s.lookAt)
    this.setLook(s.shipLookYaw + kx * 90 * dt, s.shipLookPitch + ky * 70 * dt);
  // (a hat or a stick bound to the look: the pilot's head turned)
  const lk = pc?.commands.axes;
  if (lk && pilotNow && !away && (lk.lookX || lk.lookY) && !this.tdc.on)
    this.setLook(s.shipLookYaw + (lk.lookX ?? 0) * 90 * dt, s.shipLookPitch + (lk.lookY ?? 0) * 70 * dt);
  // (the head locked on the fight's focus — the padlock, ⇧L, the pad's View held —: in the craft's own views it turns
  // to the lock, our missile's target, what was shot down falling, its crash, the lens zoomed on it; the pad's stick
  // moved takes the head back while it is)
  const J = this.jetPadOut;
  this.padlockFov = null;
  const stickHead = !!J && (Math.abs(J.lookYaw) > 2 || Math.abs(J.lookPitch) > 2);
  let padlocked = false;
  if (this.padlock && pilotNow && !away && !this.outsideView() && !stickHead) {
    const F = this.focusShip();
    if (F) {
      padlocked = true;
      const P = this.mountTarget();
      const d: [number, number, number] = [F.q[0] - P.eye[0], F.q[1] - P.eye[1], F.q[2] - P.eye[2]];
      const S = shipToCamera(P, 0, 0).S;
      const c = S.map((r) => r[0] * d[0] + r[1] * d[1] + r[2] * d[2]);
      const D = 180 / Math.PI;
      const yaw = clamp(Math.atan2(c[0]!, c[2]!) * D, -160, 160),
        pitch = clamp(Math.atan2(c[1]!, Math.hypot(c[0]!, c[2]!)) * D, -50, 85);
      const k = 1 - Math.exp(-dt / 0.12);
      this.setLook(s.shipLookYaw + (yaw - s.shipLookYaw) * k, s.shipLookPitch + (pitch - s.shipLookPitch) * k);
      this.padlockFov = clamp(2 * Math.atan(F.size / 2 / Math.max(Math.hypot(...d), 1)) * D, 6, this.lensBaseNow());
    }
  }
  // (the F-35's pad: the head where the right stick points, back ahead as it is let go; R3 held: the zoom)
  if (J && !away) {
    if (!padlocked && (J.lookYaw !== s.shipLookYaw || J.lookPitch !== s.shipLookPitch)) this.setLook(J.lookYaw, J.lookPitch);
    if (J.zoom > 0 && canDriverOverrideFov(s.telescope)) {
      if (this.padZoomBase === null) this.padZoomBase = this.fovTarget ?? s.fov;
      this.fovTarget = null;
      s.fov = this.padZoomBase / (1 + (JETPAD.zoom - 1) * J.zoom);
    } else if (this.padZoomBase !== null) {
      if (canDriverOverrideFov(s.telescope)) s.fov = this.padZoomBase;
      this.padZoomBase = null;
    }
  } else if (this.padZoomBase !== null) {
    if (canDriverOverrideFov(s.telescope)) s.fov = this.padZoomBase;
    this.padZoomBase = null;
  }
  // (a spacecraft's pad: its right stick the look unless it aims the wheel; the drone's: its right stick its pitch and roll, never
  // the look — drone-pad saw the chase view turned to the sky by the stick that pitched the drone, 11 Dec 2026)
  let look = this.spacePadOut ? this.spacePadOut.look : pad?.look;
  if (this.dronePadOut) look = undefined;
  if (pad && look && !J && !away && (look[0] || look[1])) {
    // right stick: orbit the target, or turn the camera (free rotation, flight); piloting: look
    if (pilotNow) this.setLook(s.shipLookYaw + look[0] * 90 * dt, s.shipLookPitch + look[1] * 70 * dt);
    else if (this.orbiting) this.orbitBy(-pad.look[0] * 75 * dt, -pad.look[1] * 75 * dt);
    else {
      const k = 110 * dt * Math.min(1, this.s.fov / 60);
      this.rotateView(pad.look[0] * k, pad.look[1] * k, 0);
    }
  }
  // (+ − and the pad's zoom: the distance — the lens with the telescope)
  const zoom = (f: number) => (s.telescope ? this.zoomLens(f) : this.zoomBy(f));
  if (!away) {
    if (pad?.zoom && !J && !this.spacePadOut) zoom(Math.exp(-1.4 * pad.zoom * dt));
    if (this.keys.has("+") || this.keys.has("=")) zoom(Math.exp(-1.2 * dt));
    if (this.keys.has("-") || this.keys.has("_")) zoom(Math.exp(1.2 * dt));
  }
  this.easeLens(dt);
  const move: [number, number, number, number] = [0, 0, 0, 0];
  const keysNow = freeCameraKeys();
  for (const c of this.codes) {
    const m = keysNow[c];
    if (m) for (let i = 0; i < 4; i++) move[i]! += m[i]!;
  }
  if (pad) for (let i = 0; i < 4; i++) move[i] = clamp(move[i]! + pad.move[i]!, -1, 1);
  const fast = this.codes.has("ShiftLeft") || this.codes.has("ShiftRight") || !!pad?.fast;
  const free = this.cinematic !== "dive" && this.cinematic !== "journey";
  const boost = this.travelBoost(dt, move);
  if (move.some((x) => x !== 0) && this.cinematic === "orbit") this.setCinematic(null);
  let subjectPlaced = false;
  if (move[3] && free && !pilotNow) this.rotateView(0, 0, move[3] * 70 * dt);
  // moving the camera (flight, free fall) re-expresses its orientation: not a turn by the user,
  // so the tracking keeps its offset from the target
  const tracked = [s.yaw, s.pitch, s.roll].join() === this.written;
  this.rig.on = false; // (set again below while the rig moves the camera)
  // (no craft flown: the others coasting flown to the frame's end all the same — their integrator's, not the
  // analytic coast's then the integrator's again 5 s on: a jump)
  if (!this.piloting && s.animate && Number.isFinite(this.time) && timeRate(s) > 0) fleet.stepFree(this.time + timeRate(s) * dt);
  this.trafficStepped = false;
  if (pilotNow) {
    if (away) {
      // (the view is the spectator's)
    } else if (this.outsideView() === "free") this.moveOutside(dt, move, fast, boost);
    else if (s.shipMount === "cabin" && !(this.arm.hands && fleet.active === "shuttle")) this.moveCabin(dt, move, fast);
    // (a voyage of the craft itself — camera/voyager.ts —: its worldline, not a flight; a puppet — another player's
    // craft followed —: its pose)
    // (an ejection — W5 —: the wreck placed as the puppet, the pilot, the damage's fires, the fleet and the traffic flown on, at the
    // air's time — as flyShip's own, ×4 at most. The craft left and those who leave it stepped before it is placed: after, what is on
    // it — a Shuttle's pole, its crew at the hatch — was drawn a frame's flight ahead of it, 19 m at ×4)
    const Msec = 4.925490947e-6 * s.massSolar;
    const left =
      this.ejection && this.puppet && !this.voyage && s.animate && timeRate(s) > 0 ? dt * Math.min(timeRate(s) * Msec, AIR_WARP) : 0;
    if (left > 0) this.ejectFrame(left);
    if (this.voyage) {
      // (carried: placed by voyageStep below)
    } else if (!this.puppetStep(dt)) this.flyShip(dt, pad);
    else {
      // (a fight's clock and world run on while a puppet — the kill cam's wait)
      if (this.combat) this.combatStep(dt);
      if (left > 0) {
        this.damageFrame(left);
        this.wingStep?.(left);
        this.trafficStep?.(left);
      }
    }
    this.flyVel = [0, 0, 0];
  } else if (this.travel || this.voyage || this.cineVoyage) {
    // (travelling to a body or a craft: placed at the frame's end — travelStep, voyageStep, below)
    this.flyVel = [0, 0, 0];
  } else if (!this.gravity && free && this.subjectStep(dt)) {
    // (about a craft: chased, aboard, from a tower — camera/subjectcam.ts —, its own look: no lock turning it)
    this.flyVel = [0, 0, 0];
    subjectPlaced = true;
  } else if (!this.gravity && free && this.rigStep(dt, move, fast, boost)) {
    // the rig moves the camera (around a body, following it, carried by it, on a tripod)
    this.flyVel = [0, 0, 0];
  } else if (this.gravity && free) {
    // free fall along the Kerr geodesic in step with the scene's time; the keys thrust
    const simDt = s.animate ? timeRate(s) * dt : 0;
    if (simDt > 0) this.fall(simDt, [move[0], move[1], move[2]], fast);
    this.flyVel = [0, 0, 0];
  } else if (free) {
    // kinematic flight with inertia: the velocity eases towards the keys' target (~0.12 s)
    const target = (fast ? 3 : 0.8) * this.flySpeed * boost;
    const ease = 1 - Math.exp(-dt / 0.12);
    for (let i = 0; i < 3; i++) this.flyVel[i]! += (move[i]! * target - this.flyVel[i]!) * ease;
    if (Math.hypot(...this.flyVel) > 1e-3 * this.flySpeed) this.fly(this.flyVel, dt);
    else this.flyVel = [0, 0, 0];
  }
  // (the view placed by the rig or about a craft for the time the frame shows — its end, controller/rig.ts, camera/subjectcam.ts:
  // the simulation moves its clock on after this step —: this controller's clock that end too, as a flight's (shipClock), so what
  // reads the view from it this frame — the traffic placed from the view (earthView), geoNow, the HUD — reads it at the instant it
  // was placed for and the renderer draws. Placed for the end and read at the start, the view stood a frame of the Earth's
  // motion off what was drawn from it: 290 m at ×1 over San Francisco Bay, the followed ship drawn under the sea, 24 Nov 2026)
  if ((subjectPlaced || this.rig.on) && !Number.isFinite(this.shipTime) && s.animate && timeRate(s) > 0 && Number.isFinite(this.time))
    this.shipTime = Number.isFinite(this.frameEnd) ? this.frameEnd : this.time + timeRate(s) * dt;
  // (the real traffic's clock when no flight step ran it — no craft flown, the free camera, a tour, a craft docked or
  // a puppet's —: the frame's own, so the aircraft and the ships fly on — controller/traffic.ts trafficStep; paused, still)
  if (!this.trafficStepped && this.traffic && s.animate) this.trafficStep?.(dt);
  // the views on the ship after its flight (Cinemachine's late update: the rig sees where the craft went this
  // frame — a view placed before it showed each turn rigid first, then smoothed a frame late): the director's
  // shot (controller/cine.ts), the attach point eased and softened (stepMount, controller/camrig.ts), the lens —
  // the director's field, a hull view's widening with the speed, else the player's given back
  const directing = this.piloting && !this.cinematic && this.outsideView() === "director";
  if (directing) this.cineStep(dt);
  else this.cineLeave();
  this.stepMount(dt);
  // (the telescope held on its target once the craft has turned this frame — aimShipViews)
  if (s.telescope) this.aimShipViews(dt, true);
  this.lensApply(
    directing
      ? this.cineFov
      : this.targetFov !== null
        ? this.targetFov
        : this.padlockFov !== null
          ? this.padlockFov
          : this.piloting && this.softMount() && Math.abs(this.camKick - 1) > 1e-4
            ? this.lensBaseNow() * this.camKick
            : null,
  );
  if (tracked) this.written = [s.yaw, s.pitch, s.roll].join();
  // (the rig idle this frame: it starts afresh from where the camera is when it takes over again)
  if (!this.rig.on) this.rig.key = "";
  // a rumble when the camera goes through the wormhole's throat
  const side = s.wormhole && s.anchor === "wormhole" ? Math.sign(s.whL) : 0;
  if (side && this.lastSide && side !== this.lastSide) this.pad.rumble(0.6, 0.9, 220);
  this.lastSide = side;

  // momentum (exponential damping)
  if (!dragging) {
    const damp = Math.exp(-4 * dt);
    if (this.vAz || this.vInc) this.orbitBy(this.vAz * dt, this.vInc * dt);
    if (this.vYaw || this.vPitch) this.rotateView(this.vYaw * dt, this.vPitch * dt, 0);
    this.vAz *= damp;
    this.vInc *= damp;
    this.vYaw *= damp;
    this.vPitch *= damp;
    for (const k of ["vAz", "vInc", "vYaw", "vPitch"] as const) if (Math.abs(this[k]) < 0.05) this[k] = 0;
  }

  if (this.leveling) {
    s.roll *= Math.exp(-12 * dt);
    if (Math.abs(s.roll) < 0.02) (s.roll = 0), (this.leveling = false);
  }

  // (the cinematics run with the scene's time: paused, they hold — the image converges)
  const play = s.animate || this.bulletTime ? dt : 0;
  if (this.cinematic === "orbit") {
    // (around a planet, a moon: the rig's azimuth — the classic orbit is the hole's, the star's, the mouth's)
    if (play && this.rig.on && this.rigOrbits()) this.rig.az += s.cinematicSpeed * play;
    else if (play) this.orbitBy(s.cinematicSpeed * play, 0);
  } else if (this.cinematic === "dive") {
    if (play) this.stepDive(play);
  } else if (this.cinematic === "journey") {
    if (play) this.stepJourney(play);
  }
  if (
    this.flight &&
    !(this.orbiting && s.target === this.flight.body && s.anchor === (this.flight.body === "wormhole" ? "wormhole" : "hole"))
  ) {
    this.flight = null;
  }
  if (this.cinematic !== "dive" && this.cinematic !== "journey") {
    if (this.flight) this.stepFlight(dt);
    else if (this.orbiting && (s.target === "star" || s.target === "barycentre")) this.followBody(dt);
    else this.easeZoom(dt);
  }
  if (this.baryRest() && s.rotation === "free" && !this.rig.on) this.driftWithBarycentre();
  this.updateMotion(dt);
  // (a travel: its pose, over the rest — controller/travel.ts)
  this.playedWall += dt;
  const travelling = (!this.piloting && this.travelStep(dt)) || (this.cineVoyage ? this.cineVoyageStep(dt) : this.voyageStep(dt));
  if (this.tracking && !flying && !this.inThroat() && !travelling && !subjectPlaced) this.track(dt);
  // (tracking resumes from the orientation the flight left: offset recomputed, no jump)
  else this.offset = null;
  // (the view walked off where a scene set it down: that rest dropped — controller/motion.ts)
  this.releaseRest(travelling);
  // the spectator, after the ship (its frame's pose): its own flight
  const viewMoved = this.character.active
    ? this.character.step(s.animate ? dt : 0, this.shipClock() ?? this.time + (s.animate ? dt * timeRate(s) : 0), pad)
    : this.spectator
      ? this.advanceSpectator(dt, time, pad)
      : false;
  return this.changedSince(before) || viewMoved;
}

/** Inside the wormhole's throat (|ℓ| < a + 1.5 ρ): "aiming at the wormhole" means nothing there. */
function inThroat(this: CameraController) {
  const s = this.s;
  if (!s.wormhole) return false;
  const cam = cameraFrame(s);
  const w = mouth(s).w;
  return cam.region === "throat" && Math.abs(cam.ell) < w.a + 1.5 * w.rho;
}

/** Smooth wheel zoom towards the target distance (in log space): to the hole, or |ℓ| to the throat. */
function easeZoom(this: CameraController, dt: number) {
  const s = this.s;
  if (this.gravity) return;
  if (this.aroundWormhole) {
    // on the camera's side of the throat
    if (Math.sign(this.targetL) !== Math.sign(s.whL)) this.targetL = s.whL;
    if (Math.abs(this.targetL - s.whL) < 1e-9) return; // (also inside the throat)
    const lMin = this.lMin();
    const sign = s.whL < 0 ? -1 : 1;
    const cur = Math.log(Math.max(Math.abs(s.whL) - lMin, 0) + 1e-3);
    const tgt = Math.log(Math.max(Math.abs(this.targetL) - lMin, 0) + 1e-3);
    const next = cur + (tgt - cur) * (1 - Math.exp(-10 * dt));
    const l = Math.abs(tgt - cur) < 1e-4 ? this.targetL : sign * (lMin + Math.exp(next) - 1e-3);
    if (this.poseAllowed({ ...s, whL: l })) s.whL = l;
    else this.targetL = s.whL;
    return;
  }
  const rMin = horizon(s.spin) + 0.05;
  if (s.distance < rMin) s.distance = rMin;
  const cur = Math.log(s.distance - rMin + 1e-3);
  const tgt = Math.log(Math.max(this.targetDistance, rMin) - rMin + 1e-3);
  const next = cur + (tgt - cur) * (1 - Math.exp(-10 * dt));
  s.distance = Math.abs(tgt - cur) < 1e-4 ? this.targetDistance : rMin + Math.exp(next) - 1e-3;
}

function poseKey(this: CameraController) {
  const s = this.s;
  return [s.azimuth, s.inclination, s.yaw, s.pitch, s.roll, s.distance, s.fov, s.whL, s.anchor, s.motion, s.velP].join();
}

function changedSince(this: CameraController, before: string) {
  return before !== this.poseKey();
}

/** Closest approach of the wheel zoom to the throat. */
function lMin(this: CameraController) {
  const w = mouth(this.s).w;
  return w.a + 0.3 * w.rho;
}

/** A pose is allowed unless it puts the camera inside the hole's horizon region. */
function poseAllowed(this: CameraController, s: Settings) {
  const cam = cameraFrame(s);
  return cam.region === "throat" || cam.r > horizon(s.spin) + 0.3;
}

/** Puts these methods on the controller's prototype (controls.ts, once). */
export function installLens(C: { prototype: CameraController }) {
  Object.assign(C.prototype, {
    zoomLens,
    setFov,
    stopZoom,
    easeLens,
    setTelescope,
    zoomBy,
    update,
    step,
    advance: advanceMethod,
    inThroat,
    easeZoom,
    poseKey,
    changedSince,
    lMin,
    poseAllowed,
  });
}

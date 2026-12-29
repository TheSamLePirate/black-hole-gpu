// What flies our craft while we follow another player (docs/PLAN-RESEAU-APPAREILS.md §5.3, §5.4): its own autopilots, as the pilot would set them
// before looking elsewhere. One already engaged keeps what it was asked. And what is watched for him meanwhile: the relief ahead, the fuel.
import { cameraFrame } from "../camera";
import type { CameraController } from "../controls";
import { guidanceOn } from "../controller/guidance";
import { fallsOn, fleet } from "../fleet";
import { t, tf } from "../i18n";
import { gearHeight, groundVelocity, solidBody } from "../system/our-surface";
import { unitsFor } from "../ui/unitsys";
import { C_MPS, M_METRES, M_SECONDS } from "../units";
import { isAircraft, isHeli, VESSELS } from "../vessels";

/** How it is held: standing where it is; flown by an autopilot; on the way its speed gives it; at its height, the wind carrying it; left by its
 *  pilot, who comes down. */
export type Held = "ground" | "auto" | "orbit" | "drift" | "ejected";

/** over the relief ahead, kept by an aircraft and by a helicopter [m]: far from our craft the ground known is the world map's, coarse */
export const CLEAR = { plane: 300, heli: 100 } as const;
/** how far ahead it is read [s], and how steep each is asked to climb at most [m/s] */
export const AHEAD_S = 120;
const CLIMB = { f35: 60, a320: 9, heli: 6 } as const;
/** the fuel said when so much is left [s] */
export const FUEL_SAID = [600, 180] as const;

const standing = (c: CameraController) =>
  !!(c.landed || c.rolling || c.ourLanded || c.pads.on || c.docked) ||
  !!c.flownHeli()?.onGround ||
  !!(c.flownDrone() && c.droneRun?.flight.onGround);

/** Our craft in a fight for sure: a match under way, or a fight against the game's own with an enemy or a missile of theirs still about. (The free
 *  fight of a room, always on in an armed F-35, is none: controller/combat.ts `free`.) */
export function fighting(c: CameraController): "match" | "war" | null {
  const C = c.combat;
  if (C?.status !== "run" || C.free || standing(c) || c.ejection) return null;
  if (C.net) return "match";
  const foe = C.world.targets.some((q) => q.alive && !q.friendly && q.peer === undefined && ["fighter", "sam", "aaa"].includes(q.kind));
  return foe || C.world.missiles.some((m) => m.alive && m.owner === "red") ? "war" : null;
}

/** An aircraft in the air that nothing flies: no hold, no route, no approach. */
export function handsOff(c: CameraController): boolean {
  if (!isAircraft(fleet.active) || c.ejection || standing(c) || !c.airFlight.inAir || c.stovl.on || guidanceOn(c).length) return false;
  return fleet.active === "a320" ? !c.a320Fmgc?.ap : c.jetModes.alt === null && c.jetModes.hdg === null;
}

/** Its autopilot asked to hold the aircraft as it flies: its heading, its height, its speed. (The A320's AP1 alone keeps its climb or its descent, and
 *  its autothrust the speed asked before: a descent held into the ground.) */
function holdPlane(c: CameraController) {
  const alt = c.geoNow()?.alt;
  const kt = c.a320FmgcIn?.ias;
  if (fleet.active !== "a320" || alt === undefined) c.apSet({ ap: true, athr: true });
  else {
    c.apSet({ alt, ap: true, athr: true, ...(kt && Number.isFinite(kt) ? { spd: kt * 0.514444 } : {}) });
    // (levelled off: so near the altitude asked, AP1 takes the climb it has for its order, and climbs away from it)
    const F = c.a320Fmgc;
    if (F?.ap && F.vert === "V/S") F.vsPush(c.a320FmgcIn ?? undefined);
  }
}

/** Why our craft cannot be left to itself, or null. */
export function cannotHold(c: CameraController): string | null {
  // (in a fight: neither dodging nor firing by itself)
  const fight = fighting(c);
  if (fight === "match") return t("In a match your craft needs you: follow another player after it, or once you are shot down");
  if (fight) return t("In a fight your craft needs you: follow another player once it is over");
  if (fleet.active === "shuttle" && !standing(c) && !c.ascent && !c.entryRun && c.pilot.auto === "none" && c.airFlight.inAir && falls(c))
    return t("Your Shuttle glides by hand: give it to its landing autopilot first, then follow another player");
  return null;
}

/** Its path meets the ground or the air's: not an orbit. */
function falls(c: CameraController): string | null {
  const p = c.activePoseNow();
  const nav = p && c.ourNav(cameraFrame(c.s));
  return p && nav && nav.ref !== "sun" ? fallsOn({ X: p.X, V: p.V, ax: p.ax, t: p.t, ref: nav.ref }) : null;
}

/** Our craft left to its autopilots, as it flies now. */
export function holdNow(c: CameraController): Held {
  // (on another's wing: his place is the page's, not read here)
  if (c.form && c.form.slot >= 0) c.formOff();
  if (c.ejection) return "ejected";
  if (standing(c)) return "ground";
  const P = c.pilot;
  if (isAircraft(fleet.active)) {
    // (only what is missing: a hold, a route, an approach already engaged stay as they are)
    if (handsOff(c)) holdPlane(c);
    else if (c.airFlight.inAir && !c.stovl.on && !guidanceOn(c).length) c.apSet({ athr: true });
    return "auto";
  }
  const heli = c.flownHeli();
  if (heli) {
    const R = c.heliRun!;
    if (R.go?.to[0]?.wing) c.heliGoOff();
    if (R.go || R.tour || Object.values(heli.afcs.up).some((x) => x !== null)) return "auto";
    const S = heli.sensed();
    // (slow: over its place, hands off; else its heading, its height, its speed)
    if (Math.hypot(S.ahead, S.right) < 5) c.heliMode("gtc");
    else c.heliAp();
    return "auto";
  }
  const D = c.flownDrone() ? c.droneRun : null;
  if (D) {
    // (a photo drone's sticks let go: over its place)
    if (D.flight.nav) return "auto";
    c.droneSetMode("angle");
    if (!D.radio.switches.altHold) c.droneSystem("althold");
    P.throttle = 0.5;
    return "drift";
  }
  if (P.auto !== "none" || P.hold !== "none" || c.ascent || c.entryRun)
    return P.auto === "none" && !c.ascent && !c.entryRun ? "orbit" : "auto";
  if (falls(c) && VESSELS[fleet.active].id !== "endurance") {
    P.setAuto("hover");
    return "auto";
  }
  return "orbit";
}

/** Said once, as we look away. `key`: what takes it back. */
export function heldSaid(c: CameraController, how: Held, key: string): string {
  const name = VESSELS[fleet.active].name;
  if (how === "ejected") return tf("You have ejected: {0} takes you back to your canopy", key);
  if (how === "ground") return tf("Your {0} stays where it stands. {1}: take it back", name, key);
  if (how === "orbit") return tf("Your {0} goes on along its orbit. {1}: take it back", name, key);
  if (how === "drift") return tf("Your {0} holds its height and drifts with the wind. {1}: take it back", name, key);
  const g = c.geoNow();
  if (!g) return tf("Your {0} is flown by its autopilot. {1}: take it back", name, key);
  const f = unitsFor(c.s);
  return tf(
    "Your {0} is flown by its autopilot, {1}, heading {2}°. {3}: take it back",
    name,
    f.fAlt(g.alt),
    Math.round((g.track * 180) / Math.PI) % 360,
    key,
  );
}

/** The relief ahead of a craft flying level at the speed it has: how much higher it must be [m] (≤ 0: clear), and in how long [s]. */
export function reliefAhead(c: CameraController, margin: number, ahead = AHEAD_S): { up: number; s: number } | null {
  const nav = c.ourNav(cameraFrame(c.s));
  if (!nav || nav.ref === "sun" || !solidBody(nav.ref)) return null;
  const va = [0, 1, 2].map((k) => nav.V[k]! - groundVelocity(nav.ref, nav.X, nav.t)[k]!);
  // (level: its climb of now is not counted on)
  const up = [0, 1, 2].map((k) => nav.X[k]! - nav.refPos[k]!);
  const r = Math.hypot(...up);
  const climb = up.reduce((s, x, k) => s + (x / r) * va[k]!, 0);
  const k = C_MPS / M_METRES;
  let worst = { up: -Infinity, s: 0 };
  for (let s = 0; s <= ahead; s += 2) {
    const X = [0, 1, 2].map((i) => nav.X[i]! + (va[i]! - (climb * up[i]!) / r) * k * s) as [number, number, number];
    const need = margin - gearHeight(nav.ref, X, nav.t);
    if (need > worst.up) worst = { up: need, s };
  }
  return worst;
}

/** What watches our craft while it flies by itself: twice a second. */
export class HeldGuard {
  private at = Number.NaN;
  private fuel: { at: number; kg: number } | null = null;
  private said = 0;
  /** turned back from a relief it cannot climb over, until it is clear */
  private away = false;
  private fight = false;

  /** `now` the scene's time [M]; `say`: a line to the player; `key`: what takes our craft back. */
  step(c: CameraController, now: number, say: (line: string) => void, key: string) {
    const s = now * M_SECONDS;
    // (the room's clock may be set back: not a wait for the hour to come round again)
    if (s >= this.at && s - this.at < 0.5) return;
    this.at = s;
    if (standing(c) || c.airFlight.failure || c.ejection) return;
    // (its autopilot refused as we looked away — the A320's, in the five seconds after its lift-off —, or tripped since: asked again)
    if (handsOff(c)) holdPlane(c);
    // (a fight come to it: said, the view left where it is — Sam's coordinator, 29 Dec 2026)
    const fight = !!fighting(c);
    if (fight && !this.fight) say(tf("A fight by your {0}: {1} takes it back", VESSELS[fleet.active].name, key));
    this.fight = fight;
    this.relief(c, say);
    this.tank(c, s, say);
  }

  /** The height held raised over what is ahead; too steep for it: turned back. */
  private relief(c: CameraController, say: (line: string) => void) {
    const heli = c.flownHeli();
    const plane = isAircraft(fleet.active) && c.airFlight.inAir;
    if (!heli && !plane) return;
    // (an approach, a route, a figure, the terrain following: their own heights)
    if (plane && (guidanceOn(c).some((id) => id !== "orbit") || c.nav.on.v || c.tfAgl != null)) return;
    if (heli && (c.heliRun!.go || heli.afcs.up.alt === null)) return;
    const R = reliefAhead(c, heli ? CLEAR.heli : CLEAR.plane);
    if (!R) return;
    if (R.up <= 0) {
      this.away = false;
      return;
    }
    const can = CLIMB[heli ? "heli" : fleet.active === "f35" ? "f35" : "a320"];
    if (R.s > 0 && R.up / R.s > can && !this.away) {
      this.away = true;
      const back = ((c.geoNow()?.track ?? 0) + Math.PI) % (2 * Math.PI);
      if (heli) c.heliAp({ hdg: (back * 180) / Math.PI });
      else c.apSet({ hdg: back });
      say(t("Relief ahead of your craft: it turns back"));
    }
    const h = c.geoNow()?.alt;
    if (h === undefined) return;
    if (heli) {
      // (its height asked is counted from where its flight is reckoned)
      if (heli.height() - (heli.afcs.up.alt! + heli.anchor.h) > -R.up) c.heliAp({ alt: h + R.up });
    } else if ((c.jetModes.alt ?? -Infinity) < h + R.up || fleet.active === "a320") c.apSet({ alt: Math.ceil((h + R.up) / 50) * 50 });
  }

  /** What its fuel gives it at the rate it burns: said at ten minutes, then at three; a helicopter then lands. */
  private tank(c: CameraController, s: number, say: (line: string) => void) {
    const kg = fleet.fuel[fleet.active];
    if (kg === undefined) return;
    const was = this.fuel;
    if (!was || was.kg < kg || s < was.at) {
      this.fuel = { at: s, kg };
      return;
    }
    if (s - was.at < 20) return;
    this.fuel = { at: s, kg };
    const left = (kg / (was.kg - kg)) * (s - was.at);
    if (!(left < FUEL_SAID[this.said]!)) return;
    while (this.said < FUEL_SAID.length && left < FUEL_SAID[this.said]!) this.said++;
    say(tf("Your {0}: {1} min of fuel left", VESSELS[fleet.active].name, Math.max(1, Math.round(left / 60))));
    if (this.said === FUEL_SAID.length && isHeli(fleet.active)) say(c.heliGo(null, true));
  }
}

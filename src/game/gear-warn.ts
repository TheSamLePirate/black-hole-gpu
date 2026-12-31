// The gear's alarm — « GEAR UP · TOO LOW », « Too low, gear! » —: the GPWS's mode 4A (Honeywell's, simplified — the A320's own
// voice, a320/sound/callouts.ts, has the same): in the air with the gear up, under 500 ft over the ground (152 m) and 190 kt (98 m/s),
// coming down — and never in the take-off's climb, from the lift-off to 1 500 ft (457 m) over the ground. Before 16 Nov 2026 every
// aeroplane under 300 m and 150 m/s with its gear up was warned whatever it did: the F-35 at 34 m climbing out of Toulon-Hyères after
// its automatic take-off, and cruising level 275 m over the hills at 140 m/s (the render session's parcours-*). The Ranger and the
// Shuttle come in as gliders, far faster — 175 and 154 m/s at 500 ft, 133 and 116 on touching —: their own speed since 31 Dec 2026;
// under the airliner's they never warned, down to the belly. Pure: a frame's state in, the alarm out; its one memory, the climb's top
// since the wheels left the ground.

export const GEAR_WARN = {
  /** under this height over the ground [m] (500 ft) */
  agl: 152,
  /** under this airspeed [m/s] (190 kt) */
  speed: 98,
  /** … a glider's, the Ranger's and the Shuttle's: over their whole final [m/s] (191 at most under 600 m, flown to Edwards) */
  gliderSpeed: 200,
  /** coming down: from this sink on [m/s]; once warning, over only by a climb as strong, or a tenth above its height or its speed — a low
   *  level pass whose rate wavers about zero says nothing, and silenced by the pilot it does not ring again at each dip */
  sink: 1,
  hold: 1.1,
  /** the take-off's climb: from the lift-off up to this height over the ground [m] (1 500 ft), no alarm */
  climbOut: 457,
} as const;

export interface GearWarnIn {
  /** in the air (not on the wheels) */
  inAir: boolean;
  /** the gear down (its lever) */
  gearDown: boolean;
  /** the height over the ground [m] */
  agl: number;
  /** the airspeed [m/s] */
  speed: number;
  /** the vertical speed [m/s, up > 0] */
  vs: number;
  /** a craft that lands as a glider, fast (the Ranger, the Shuttle) */
  glider?: boolean;
}

export class GearWarn {
  /** the highest point over the ground since the wheels left it [m] */
  private climbMax = 0;
  /** in the take-off's climb (since a lift-off, below 1 500 ft, the gear up) */
  private climbing = false;
  /** on the wheels at the last frame */
  private wasOnGround = false;

  /** warning at the last frame */
  private on = false;

  /** The frame's alarm. */
  step(i: GearWarnIn): boolean {
    this.on = this.now(i);
    return this.on;
  }

  private now(i: GearWarnIn): boolean {
    if (!i.inAir) {
      this.wasOnGround = true;
      return false;
    }
    if (this.wasOnGround) {
      // (off the wheels: a lift-off — low over the ground —, or a placing in the air from the ground — no climb then)
      this.wasOnGround = false;
      this.climbing = i.agl < 30;
      this.climbMax = 0;
    }
    if (this.climbing) {
      this.climbMax = Math.max(this.climbMax, i.agl);
      // (the climb's end: 1 500 ft reached, or the gear lowered — a circuit flown back to land)
      if (this.climbMax >= GEAR_WARN.climbOut || i.gearDown) this.climbing = false;
    }
    if (this.climbing) return false;
    const k = this.on ? GEAR_WARN.hold : 1;
    const speed = i.glider ? GEAR_WARN.gliderSpeed : GEAR_WARN.speed;
    return !i.gearDown && i.agl < k * GEAR_WARN.agl && i.speed < k * speed && i.vs < (this.on ? GEAR_WARN.sink : -GEAR_WARN.sink);
  }
}

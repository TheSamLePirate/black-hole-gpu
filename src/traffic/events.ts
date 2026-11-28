/** Events of the presented (delayed) aircraft, never transponder commands. Pure and bounded. */
export interface AircraftActionState {
  phase: string;
  gnd: boolean;
  gear: number;
  gearWanted: number;
  flap: number;
  flapWanted?: number;
  spoiler: number;
  rev: number;
  nose?: boolean;
  pitch?: number;
}
export interface AircraftEvent {
  key: string;
  at: number;
  estimated: boolean;
}
export class AircraftEvents {
  private previous?: AircraftActionState;
  private at = -Infinity;
  private phase = "";
  private pending = "";
  private pendingAt = 0;
  private gearTarget = 0;
  private flapDirection = 0;
  private airborne = false;
  private contactAt?: number;
  private airAt?: number;
  private rotated = false;
  readonly history: AircraftEvent[] = [];
  step(s: AircraftActionState, at: number): readonly AircraftEvent[] {
    if (!this.previous || at < this.at || at - this.at > 20) {
      this.history.length = 0;
      this.airborne = !s.gnd;
      this.contactAt = undefined;
      this.airAt = undefined;
      this.rotated = false;
      this.previous = { ...s };
      this.phase = s.phase;
      this.pending = s.phase;
      this.gearTarget = s.gearWanted;
      this.flapDirection = Math.sign((s.flapWanted ?? s.flap) - s.flap);
      this.at = at;
      return this.history;
    }
    if (at === this.at) return this.history;
    const p = this.previous;
    const emit = (key: string, estimated = true) => {
      this.history.push({ key, at, estimated });
      if (this.history.length > 12) this.history.shift();
    };
    if (s.phase !== this.pending) {
      this.pending = s.phase;
      this.pendingAt = at;
    }
    if (s.phase !== this.phase && at - this.pendingAt >= 0.6) {
      if (s.phase === "climb" && ["approach", "landing"].includes(this.phase)) emit("go-around");
      if (["taxi", "parked"].includes(s.phase) && this.phase === "takeoff") emit("rejected-takeoff");
      this.phase = s.phase;
      emit(s.phase);
    }
    if (!s.gnd) {
      this.contactAt = undefined;
      this.airAt ??= at;
      if (!this.airborne && at - this.airAt > 0.3) {
        emit("liftoff");
        this.airborne = true;
      }
    } else {
      this.airAt = undefined;
      if (this.airborne) {
        this.contactAt ??= at;
        if (at - this.contactAt > 0.2 && s.phase === "landing") {
          emit("touchdown");
          this.airborne = false;
        }
      }
    }
    if (s.gnd && s.phase === "takeoff" && (s.pitch ?? 0) > 2 && !this.rotated) {
      emit("rotation");
      this.rotated = true;
    }
    if (s.gnd && s.phase === "landing" && s.nose && !p.nose) emit("nose-down");
    if (s.gearWanted !== this.gearTarget) {
      this.gearTarget = s.gearWanted;
      emit(s.gearWanted ? "gear-down" : "gear-up");
    }
    if (s.gear >= 0.995 && p.gear < 0.995) emit("gear-locked");
    if (s.gear <= 0.005 && p.gear > 0.005) emit("gear-stowed");
    const delta = (s.flapWanted ?? s.flap) - s.flap;
    const direction = Math.abs(delta) < 0.001 ? 0 : Math.sign(delta);
    if (direction !== this.flapDirection) {
      if (direction) emit(direction > 0 ? "flaps-out" : "flaps-in");
      else if (this.flapDirection) emit("flaps-set");
      this.flapDirection = direction;
    }
    if (s.spoiler > 0.5 && p.spoiler <= 0.5) emit("spoilers");
    if (s.rev > 0.5 && p.rev <= 0.5) emit("reverse");
    this.previous = { ...s };
    this.at = at;
    return this.history;
  }
}

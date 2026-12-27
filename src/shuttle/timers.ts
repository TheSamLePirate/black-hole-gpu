// The Shuttle's event timer (docs/PLAN-NAVETTE-HELICOPTERES.md, N21 — the Shuttle Crew Operations Manual, 2.2): minutes and seconds in
// panels F7's and A4's windows, up or down from what its four thumbwheels hold, by its switches on panel C2. Until the crew takes it, it
// runs with the launch: down to lift-off, up from it. Pure: `now` is the flight's clock [s].

/** the most it shows: 99:59 */
const MOST = 5999;

export class EventTimer {
  mode: "test" | "down" | "up" = "up";
  running = false;
  /** the thumbwheels: tens of minutes, minutes, tens of seconds, seconds */
  readonly wheels: [number, number, number, number] = [0, 0, 0, 0];
  /** the crew has worked it: the launch no longer does */
  byHand = false;
  /** what it showed when last started, stopped or set, and when that was [s] */
  private from = 0;
  private at = 0;

  /** What it shows [s]: held at nothing on its way down. */
  value(now: number): number {
    const gone = this.running ? now - this.at : 0;
    const v = this.mode === "down" ? Math.max(this.from - gone, 0) : (((this.from + gone) % (MOST + 1)) + MOST + 1) % (MOST + 1);
    return v;
  }
  private hold(now: number) {
    this.from = this.value(now);
    this.at = now;
  }
  /** Its switches: MODE (0 TEST, 1 DOWN, 2 UP), CONTROL (0 STOP, 2 START), TIMER (0 RESET, 2 SET). */
  turn(what: "mode" | "control" | "timer", place: number, now: number) {
    this.byHand = true;
    this.hold(now);
    if (what === "mode") this.mode = (["test", "down", "up"] as const)[place] ?? "up";
    else if (what === "control") {
      if (place !== 1) this.running = place === 2;
    } else if (place === 0) this.from = 0;
    else if (place === 2) this.from = this.preset();
  }
  /** What the thumbwheels hold [s]. */
  preset(): number {
    const [a, b, c, d] = this.wheels;
    return 600 * a + 60 * b + 10 * c + d;
  }
  /** A thumbwheel (0…3) one step: the tens of seconds go to 5. */
  wheel(k: number, up: boolean) {
    const n = k === 2 ? 6 : 10;
    if (k in this.wheels) this.wheels[k as 0] = (this.wheels[k as 0] + (up ? 1 : n - 1)) % n;
  }
  /** The launch's clock `t` [s from lift-off] runs it, while the crew has not. */
  follow(t: number, now: number) {
    if (this.byHand) return;
    this.mode = t < 0 ? "down" : "up";
    this.running = true;
    this.from = Math.min(Math.abs(t), MOST);
    this.at = now;
  }
}

const two = (x: number) => String(Math.floor(x)).padStart(2, "0");
/** « 08:31 » — counting down, the second it is in: 00:01 until it is gone. */
export const eventText = (T: EventTimer, now: number): string => {
  if (T.mode === "test") return "88:88";
  const v = T.mode === "down" ? Math.ceil(T.value(now) - 1e-6) : T.value(now);
  return `${two(v / 60)}:${two(v % 60)}`;
};

/** The mission's clock, « 001:04:15:09 »: the days, hours, minutes and seconds since lift-off, or Greenwich's day of the year. */
export function missionText(date: Date, sinceLift: number | null): string {
  if (sinceLift !== null) {
    const s = Math.max(sinceLift, 0);
    return `${two(s / 86400).padStart(3, "0")}:${two((s / 3600) % 24)}:${two((s / 60) % 60)}:${two(s % 60)}`;
  }
  const day = Math.floor((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 864e5) + 1;
  return `${String(day).padStart(3, "0")}:${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())}`;
}

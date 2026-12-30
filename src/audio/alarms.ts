// The alarms (docs/AUDIO.md « Alarmes »): one registry, one arbiter. An alarm is not switched on and off: whoever sees its
// condition raises it again every frame, and the arbiter's step takes what was raised since the last one. A condition over, its
// source gone (the craft left, its panel hidden, an exception), the game's loop stopped: nothing raises it, it stops — no alarm
// can be left ringing. One tone at a time, the gravest's; and what sounds is what is shown: the step gives both together
// (audio/alarmdesk.ts plays the one, ui/alarmstrip.ts writes the other). Pure: no clock, no audio, no DOM.

/** The tones synthesized (audio/engine.ts TONES), each alarm its own. */
export type ToneId = "missile" | "pull-up" | "collision" | "master" | "terrain" | "launch" | "fuel" | "fault";

export type AlarmLevel = "warning" | "caution";

export interface AlarmDef {
  level: AlarmLevel;
  /** the lower, the graver: the one that sounds when several are on */
  rank: number;
  /** its name, why it sounds, what to do (English: the i18n's keys) */
  name: string;
  why: string;
  todo: string;
  /** its tone; null: the craft's own recording plays it (the A320's) — none of ours over it */
  tone: ToneId | null;
}

const D = (level: AlarmLevel, rank: number, tone: ToneId | null, name: string, why: string, todo: string): AlarmDef => ({
  level,
  rank,
  tone,
  name,
  why,
  todo,
});

/** Every alarm of the game. */
export const ALARMS = {
  missile: D(
    "warning",
    0,
    "missile",
    "MISSILE",
    "The radar warning receiver hears a missile guiding on you.",
    "Break hard across its path, release chaff and flares, put the ground between you.",
  ),
  "pull-up": D(
    "warning",
    1,
    "pull-up",
    "PULL UP",
    "The ground is seconds ahead on this flight path.",
    "Wings level, pull up, full throttle, until the path clears the ground.",
  ),
  "a320-gpws": D(
    "warning",
    2,
    null,
    "GROUND PROXIMITY",
    "The A320's ground proximity system: the ground ahead, the sink rate, the gear or the flaps not set.",
    "Do what it says; for PULL UP, full back stick and TOGA.",
  ),
  "a320-stall": D(
    "warning",
    3,
    null,
    "STALL",
    "The wing is past its stalling angle: its lift collapses.",
    "Lower the nose, wings level, then add thrust smoothly.",
  ),
  "a320-crc": D(
    "warning",
    4,
    null,
    "MASTER WARNING",
    "The A320's repeating chime: a red failure or configuration on the ECAM.",
    "Read the red line on the ECAM and do its actions; MASTER WARN silences the chime.",
  ),
  "a320-ap-off": D(
    "warning",
    5,
    null,
    "AUTOPILOT OFF",
    "The cavalry charge: the autopilot has disconnected.",
    "Take the sidestick, or engage the autopilot again.",
  ),
  collision: D(
    "warning",
    6,
    "collision",
    "COLLISION COURSE",
    "The predicted path meets the ground or the horizon.",
    "Change the path now: burn prograde or radially out, or let an autopilot hold the ship.",
  ),
  master: D(
    "warning",
    7,
    "master",
    "MASTER WARNING",
    "A red alert of the flight came on.",
    "Read it, then acknowledge it: it rings again only for a new one.",
  ),
  launch: D(
    "warning",
    8,
    "launch",
    "MISSILE LAUNCH",
    "An enemy has just fired a missile.",
    "Find it, turn across its path, get ready with chaff and flares.",
  ),
  terrain: D(
    "caution",
    9,
    "terrain",
    "TERRAIN AHEAD",
    "The flight path meets the ground within seconds.",
    "Shallow the descent or turn towards lower ground.",
  ),
  "a320-altitude": D(
    "caution",
    10,
    null,
    "ALTITUDE ALERT",
    "The C chord: the aircraft is leaving, or missing, the altitude selected.",
    "Check the altitude selected on the FCU, and the vertical mode.",
  ),
  "a320-dual": D(
    "caution",
    11,
    null,
    "DUAL INPUT",
    "Both sidesticks are being moved at once.",
    "One pilot flies: release the other stick.",
  ),
  "a320-elt": D(
    "caution",
    12,
    null,
    "EMERGENCY LOCATOR",
    "The emergency locator transmitter is on.",
    "Set the ELT switch back to ARMED if it was not meant.",
  ),
  "a320-call": D("caution", 13, null, "EMERGENCY CALL", "The cabin is calling the cockpit.", "Answer, or set the EMER CALL switch off."),
  "a320-chime": D(
    "caution",
    14,
    null,
    "CAUTION",
    "The A320's single chime: an amber line on the ECAM.",
    "Read the ECAM; MASTER CAUT puts its light out.",
  ),
  "fuel-empty": D(
    "caution",
    15,
    "fuel",
    "FUEL EMPTY",
    "No propellant left: the main engine and the thrusters are out.",
    "Coast, or glide to the nearest field.",
  ),
  "fuel-low": D(
    "caution",
    16,
    "fuel",
    "FUEL LOW",
    "Less than 15 % of the propellant is left.",
    "Check the Δv budget before the next burn; an aircraft: head for a field.",
  ),
  fault: D(
    "caution",
    17,
    "fault",
    "GAME ERROR",
    "A part of the game failed and was set aside; the flight goes on.",
    "Nothing to do in flight. The game tools' journal has the details.",
  ),
} as const satisfies Record<string, AlarmDef>;

export type AlarmId = keyof typeof ALARMS;
export const ALARM_IDS = Object.keys(ALARMS) as AlarmId[];

/** An alarm's own words, when it has better ones than its definition's: which alert, why, what to do (already translated). */
export interface AlarmDetail {
  text?: string;
  why?: string;
  todo?: string;
}

/** An alarm as shown. */
export interface AlarmShown extends AlarmDetail {
  id: AlarmId;
  level: AlarmLevel;
  /** heard now (its tone, or the craft's recording) */
  sounding: boolean;
  /** silenced by the player while its condition lasts */
  silenced: boolean;
  /** something that happened once, written the time to read it */
  once: boolean;
}

export interface AlarmFrame {
  /** what to synthesize now (null: nothing of ours) */
  tone: ToneId | null;
  /** the alarm heard now — by our tone or by the craft's recording: one at most */
  heard: AlarmId | null;
  /** the alarms on, the gravest first: the one heard is among them */
  shown: AlarmShown[];
}

export interface AlarmStep {
  /** the wall's clock [ms] */
  now: number;
  /** the time runs: held, nothing sounds, what was on stays written */
  live: boolean;
}

/** a one-shot's stay on the screen [ms]: the time to read it */
export const EVENT_MS = 6000;
/** a one-shot's sound [ms]: its tone's pattern once (audio/engine.ts TONES: shorter than this, its period longer) */
export const ONCE_MS = 750;
/** how long a silenced alarm's condition must be over before it may ring again [ms]: one that flickers does not start over */
export const REARM_MS = 2500;
/** the alarms remembered (« what was that? ») */
export const HISTORY = 20;

export interface AlarmPast extends AlarmDetail {
  id: AlarmId;
  /** when it came on, when it was last on [ms, the step's clock] */
  at: number;
  until: number;
}

interface Once {
  detail: AlarmDetail;
  /** on the screen until */
  until: number;
  /** its sound's end; null: not begun (a graver one sounds, the time is held) */
  sound: number | null;
}

export class AlarmBoard {
  private raised = new Map<AlarmId, AlarmDetail>();
  private events = new Map<AlarmId, Once>();
  /** the silenced ones: when their condition was last seen (null: silenced since the last step) */
  private silenced = new Map<AlarmId, number | null>();
  private past: AlarmPast[] = [];
  private open = new Map<AlarmId, AlarmPast>();
  frame: AlarmFrame = { tone: null, heard: null, shown: [] };

  /** An alarm's condition holds, this frame. */
  raise(id: AlarmId, detail: AlarmDetail = {}) {
    this.raised.set(id, detail);
  }

  /** Something that happens once: its sound once, its name on the screen the time to read it. */
  event(id: AlarmId, now: number, detail: AlarmDetail = {}) {
    this.events.set(id, { detail, until: now + EVENT_MS, sound: null });
  }

  /** The player's « silence »: all that is on now, until its condition is over (`keep`: silenced elsewhere — the master's
   *  acknowledgement, which lets a new alert through). A one-shot goes: the next one is another. */
  silence(keep: readonly AlarmId[] = []) {
    for (const a of this.frame.shown) {
      this.events.delete(a.id);
      if (!a.once && !keep.includes(a.id)) this.silenced.set(a.id, null);
    }
  }

  /** Not to be heard now: silenced, or one graver sounds (what plays its own recording asks before). */
  quiet(id: AlarmId): boolean {
    const h = this.frame.heard;
    return this.silenced.has(id) || (h !== null && ALARMS[h].rank < ALARMS[id].rank);
  }

  /** The craft left for another: its one-shots and what was silenced of it go (`keep`: those of a fight that goes on); a condition is the
   *  next frame's, on the craft taken. */
  left(keep: readonly AlarmId[] = []) {
    for (const id of this.events.keys()) if (!keep.includes(id)) this.events.delete(id);
    for (const id of this.silenced.keys()) if (!keep.includes(id)) this.silenced.delete(id);
    for (const id of this.raised.keys()) if (!keep.includes(id)) this.raised.delete(id);
    this.frame = { tone: null, heard: null, shown: this.frame.shown.filter((a) => keep.includes(a.id)) };
  }

  /** Everything let go but the history. */
  reset() {
    this.raised.clear();
    this.events.clear();
    this.silenced.clear();
    this.open.clear();
    this.frame = { tone: null, heard: null, shown: [] };
  }

  /** What was raised since the last step, judged: the one that sounds, what is written. */
  step(o: AlarmStep): AlarmFrame {
    const raised = this.raised;
    this.raised = new Map();
    for (const [id, seen] of this.silenced) {
      if (raised.has(id) || seen === null) this.silenced.set(id, o.now);
      else if (o.now - seen > REARM_MS) this.silenced.delete(id);
    }
    for (const [id, e] of this.events) if (o.now >= e.until) this.events.delete(id);

    const on = [...raised].map(([id, detail]) => ({ id, detail, once: null as Once | null }));
    for (const [id, e] of this.events) if (!raised.has(id)) on.push({ id, detail: e.detail, once: e });
    on.sort((a, b) => ALARMS[a.id].rank - ALARMS[b.id].rank);

    // the one heard: the gravest neither silenced nor said already
    let heard: AlarmId | null = null;
    if (o.live)
      for (const a of on) {
        if (a.once) {
          a.once.sound ??= o.now + ONCE_MS;
          if (o.now >= a.once.sound) continue;
        } else if (this.silenced.has(a.id)) continue;
        heard = a.id;
        break;
      }

    const shown = on.map((a) => ({
      ...a.detail,
      id: a.id,
      level: ALARMS[a.id].level,
      sounding: a.id === heard,
      silenced: !a.once && this.silenced.has(a.id),
      once: a.once !== null,
    }));
    this.remember(shown, o.now);
    this.frame = { tone: heard ? ALARMS[heard].tone : null, heard, shown };
    return this.frame;
  }

  private remember(shown: AlarmShown[], now: number) {
    const ids = new Set(shown.map((a) => a.id));
    for (const id of this.open.keys()) if (!ids.has(id)) this.open.delete(id);
    for (const a of shown) {
      const p = this.open.get(a.id);
      if (p) {
        p.until = now;
        p.text = a.text;
        continue;
      }
      const n: AlarmPast = { id: a.id, at: now, until: now, text: a.text, why: a.why, todo: a.todo };
      this.open.set(a.id, n);
      this.past.push(n);
      if (this.past.length > HISTORY) this.past.shift();
    }
  }

  /** The last alarms, the latest first. */
  history(): readonly AlarmPast[] {
    return [...this.past].reverse();
  }
}

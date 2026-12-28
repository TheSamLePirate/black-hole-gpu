// A drone's instruments beyond its OSD's (docs/PLAN-CREW-TOUS-APPAREILS.md L4; its OSD's own block: instruments.ts InstrumentDrone): its
// attitude, its switches, its height hold, its camera, its way home, its race and its lesson — what a spotter beside its pilot reads —
// declared once (instruments-shape.ts), filled by ui/crew-local.ts, drawn by crew/craft/drone.ts. And a pilot out of his craft, on foot.
import { flag, int, list, maybe, num, obj, type Of, one, opt, str } from "./instruments-shape";

const both = (n: number) => obj({ fr: str(n), en: str(n) });

export const readDrx = maybe(
  {
    /** its roll (right wing down), its pitch (nose up), its heading [°], its climb [m/s], over the ground [m] */
    roll: num(-180, 180),
    pitch: num(-90, 90),
    hdg: num(0, 360),
    climb: num(-200, 200),
    agl: opt(-10, 1e4),
    ground: flag,
    /** a camera drone (its own modes, its gimbal's tilt [°], what it holds), else an FPV one */
    photo: maybe({ tilt: num(-90, 90), place: flag, height: flag, heading: flag }, "tilt"),
    /** the mode its switches ask, its turtle's switch, its height hold: a barometer aboard, asked, flown */
    asked: one("angle", "horizon", "acro", "slow", "normal", "sport", "atti"),
    turtle: flag,
    baro: flag,
    holdOn: flag,
    holdFly: flag,
    /** where its take-off lies from its nose [°, clockwise] (none: no GPS) */
    home: opt(-360, 360),
    /** its motors' speeds [rpm], its strikes since set down */
    rpm: list(num(0, 1e6), 4),
    hits: int(0, 9999),
    /** its weight [g], its loop [kHz], the pack drawn 0…1; a setting waits for its relaunch; a radio is plugged in (it owns the switches) */
    mass: num(0, 1e5),
    loop: num(0, 64),
    drawn: num(0, 2),
    pending: flag,
    radio: flag,
    race: maybe({ id: str(24), title: both(48), best: opt(0, 1e5), last: opt(0, 1e5), delta: opt(-1e5, 1e5), demo: flag }),
    lesson: maybe({ id: str(16), title: both(60), step: int(0, 32), steps: int(0, 32), say: both(160), done: flag, marks: opt(0, 100) }),
  },
  "roll",
  "pitch",
);
export type InstrumentDrx = NonNullable<Of<typeof readDrx>>;

export const readFoot = maybe(
  {
    /** his height over his ground [m], his climb [m/s], in the air */
    up: num(-100, 1e4),
    vz: num(-300, 300),
    air: flag,
    /** his craft: its name, how far its door [m], where it lies from where he looks [°, clockwise]; why he cannot get in ("": he can) */
    craft: str(32),
    dist: opt(0, 1e8),
    rel: opt(-360, 360),
    no: both(96),
  },
  "up",
);
export type InstrumentFoot = NonNullable<Of<typeof readFoot>>;

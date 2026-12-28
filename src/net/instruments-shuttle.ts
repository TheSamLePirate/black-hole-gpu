// The Space Shuttle's instruments (docs/PLAN-CREW-TOUS-APPAREILS.md L3): its pad and its count, its climb and the ways of giving it up, its
// propulsion and its orbital autopilot, its bay, its arm and its television, its orbiter's systems, its entry — what its crew's own panels
// show — declared once (instruments-shape.ts), filled by ui/crew-shuttle.ts, drawn by crew/craft/shuttle.ts. SI unless said; degrees.
import { flag, int, list, maybe, num, obj, type Of, one, opt, str } from "./instruments-shape";

const both = (n: number) => obj({ fr: str(n), en: str(n) });
const PLANS = ["orbit", "iss", "hubble", "letgo", "home"] as const;
const far = num(-1e9, 1e9);

export const readShuttle = maybe(
  {
    /** 1: this block's version (what a reader needs) */
    v: num(1, 9),
    phase: one("pad", "ascent", "orbit", "entry", "ground"),
    /** the whole of it by itself: its plan, what it does now, the stage it is at; the plans possible from here */
    self: maybe({ plan: one(...PLANS), say: both(120), n: int(0, 99) }, "n"),
    plans: list(one(...PLANS), 5),
    /** on its pad: which one, the count's clock [s] (none: not begun), running, held why, the window [s] and the station ahead [°], the
     *  event to come, the floodlights, the towers and arms 0…1, the launch's camera */
    pad: maybe(
      {
        n: int(0, 2),
        t: opt(-1e6, 1e6),
        running: flag,
        held: both(72),
        window: maybe({ in: num(-1e6, 1e6), ahead: num(-360, 360) }, "in"),
        next: maybe({ say: both(72), in: num(-1e6, 1e6) }, "in"),
        lights: one("auto", "on", "off"),
        lit: flag,
        moving: flag,
        rss: num(0, 1),
        arm: num(0, 1),
        hood: num(0, 1),
        gox: num(0, 1),
        cam: both(48),
      },
      "n",
    ),
    /** its climb: the clock, the stage, how long it lasts still, the power [%], its tank 0…1, the engines lost (0 upper, 1 left, 2 right),
     *  the abort under way and where to, those still possible, the orbit asked, its height, speed, orbit so far [m, m/s], load, pressure */
    asc: maybe(
      {
        t: num(-60, 1e5),
        stage: one("boosters", "engines", "coast"),
        auto: flag,
        power: num(0, 120),
        tank: num(0, 1),
        left: opt(-1e5, 1e6),
        lost: list(int(0, 2), 3),
        abort: one("", "rtls", "tal", "aoa", "ato", "contingency"),
        site: str(40),
        able: list(one("rtls", "tal", "aoa", "ato", "meco"), 5),
        altKm: num(0, 2000),
        incDeg: num(0, 180),
        iss: flag,
        h: num(-1e3, 1e8),
        v: num(0, 1e5),
        apo: opt(-1e8, 1e9),
        peri: opt(-1e8, 1e9),
        g: num(-20, 20),
        q: num(0, 1e6),
      },
      "t",
      "h",
      "v",
    ),
    /** its propulsion: what its engines can give still [m/s], its five tanks 0…1 (OMS left, right, RCS forward, left, right), which engines
     *  burn, armed, their thrust [N], the orbital autopilot's buttons, the entry's yaw jets off, the forward module's dump */
    prop: maybe(
      {
        dv: num(0, 1e4),
        tanks: list(num(0, 1), 5),
        engines: one("both", "left", "right", "rcs"),
        armed: list(flag, 2),
        thrust: num(0, 1e6),
        set: one("A", "B"),
        jets: one("pri", "alt", "vern"),
        z: one("norm", "low", "high"),
        mode: one("auto", "inrtl", "lvlh", "free"),
        noYaw: flag,
        fwd: one("off", "arm", "dump"),
        firing: int(0, 44),
        oms: list(num(0, 1), 2),
      },
      "dv",
    ),
    /** its doors asked open; where they are 0…1, its dish out 0…1; its chute; the speed brake 0…1; its lever taken by hand */
    bay: flag,
    doors: num(0, 1),
    ku: num(0, 1),
    chute: one("stowed", "mortar", "reefed", "full", "gone"),
    brake: num(0, 1),
    lever: opt(0, 1),
    /** its arm: out 0…1, power, brakes, its six joints [°], its end as its crew reads it [in, °], what it holds, its latch 0…1, the order
     *  under way, the one that comes next, what stopped it, in the pilot's hands, the ship brought near or away, Hubble [m, m/s] */
    arm: maybe(
      {
        out: num(0, 1),
        stowed: flag,
        gone: flag,
        power: flag,
        brakes: flag,
        q: list(num(-720, 720), 6),
        por: list(far, 6),
        load: one("none", "free", "arm", "berth"),
        latch: num(0, 1),
        snare: num(0, 1),
        /** its snare asked shut (it takes its time) */
        shut: flag,
        task: str(12),
        next: str(12),
        stop: both(72),
        hands: flag,
        near: flag,
        kept: flag,
        away: flag,
        hub: maybe({ d: num(0, 1e7), v: num(0, 1e4) }, "d"),
      },
      "out",
    ),
    tv: list(str(8), 2),
    sight: one("off", "aft", "fwd"),
    /** its systems, as its engineer's panels show them */
    sys: maybe(
      {
        engineer: flag,
        kW: num(0, 100),
        days: num(0, 999),
        mains: list(num(0, 60), 3),
        ac: list(num(0, 200), 3),
        /** [on, kW, stack °F, failed] each */
        cells: list(obj({ on: flag, kW: num(0, 40), f: num(-459, 999), dead: flag }), 3),
        /** [speed %, fuel %, water %, oil °F, pressure psi, failed] each */
        apus: list(obj({ rpm: num(0, 200), fuel: num(0, 100), water: num(0, 100), oil: num(-459, 999), psi: num(0, 9999), dead: flag }), 3),
        freon: list(obj({ f: num(-459, 999), flow: num(0, 9999) }), 2),
        water: num(0, 9999),
        nh3: list(num(0, 999), 2),
        psi: num(0, 40),
        o2: num(0, 20),
        co2: num(0, 99),
        temp: num(-100, 300),
        smoke: list(num(0, 99), 3),
        /** the five computers: those that run, those lost; the backup flies */
        gpc: list(int(1, 5), 5),
        lost: list(int(1, 5), 5),
        backup: flag,
        /** what its navigation is wrong by [m], its inertial units' misalignment [°], under way */
        nav: num(0, 1e7),
        skew: num(0, 180),
        aligning: flag,
        lamps: list(str(20), 24),
      },
      "kW",
    ),
    /** its way down: the phase, how far its runway [m], how much its way is off it [°, > 0: the runway to the left], its bank [°], the burn
     *  to come [s, m/s]; on its approach: along and across the axis, over the ground, over the profile [m] */
    ent: maybe({
      phase: str(12),
      site: str(40),
      range: opt(0, 1e8),
      off: opt(-180, 180),
      bank: opt(-180, 180),
      burn: opt(-1e6, 1e7),
      dv: opt(0, 1e4),
      along: opt(-1e7, 1e7),
      across: opt(-1e7, 1e7),
      agl: opt(-1e3, 1e6),
      high: opt(-1e6, 1e6),
      final: flag,
    }),
    /** why its crew cannot bail out now ("": it can) */
    bail: both(96),
  },
  "v",
);
export type InstrumentShuttle = NonNullable<Of<typeof readShuttle>>;

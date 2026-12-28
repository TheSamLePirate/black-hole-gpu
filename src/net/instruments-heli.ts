// A helicopter's instruments (docs/PLAN-CREW-TOUS-APPAREILS.md L1–L2): what its pilot's own screens show — its rotor, its torque, its
// control system's way and what it holds, where it flies itself, what hangs from it, its systems, its exercise — declared once
// (instruments-shape.ts), filled by ui/crew-heli.ts, drawn by the crew's console. SI; angles in degrees.
import { flag, int, list, maybe, num, obj, type Of, one, opt, str } from "./instruments-shape";

/** a text in both languages */
const both = (n: number) => obj({ fr: str(n), en: str(n) });
/** a place it flies to, or something about it: its name, its place [°], how far [m] */
const place = maybe({ name: str(32), lat: num(-90, 90), lon: num(-180, 180), dist: opt(0, 1e6) }, "lat", "lon");

export const readHeli = maybe(
  {
    /** which one; its engines (one or two), a hoist aboard */
    kind: one("h145", "ec130"),
    hoist: flag,
    onGround: flag,
    /** how it was lost, in words ("": whole) */
    lost: str(60),
    /** standing on: ground, roof, deck, water ("": in the air) */
    on: str(12),
    /** its height over the ground, its radio altimeter's [m]; its speeds over the ground ahead, to the right, up, through the air [m/s] */
    agl: opt(-10, 1e4),
    radar: opt(-10, 1e4),
    ahead: num(-150, 150),
    right: num(-150, 150),
    climb: num(-150, 150),
    air: num(-150, 150),
    /** its rotor's speed and each engine's torque (1: 100 %), the torque over its limit (past 1: too much), its vortex ring 0…1 */
    nr: num(0, 2),
    torque: list(num(0, 3), 2),
    over: num(0, 5),
    ring: num(0, 1),
    engines: list(flag, 2),
    fuelKg: num(0, 5000),
    fuelFull: num(1, 5000, 1),
    mass: num(0, 1e4),
    /** its control system's way of helping, what it holds by itself in the hover */
    mode: one("gtc", "att", "sas", "off"),
    holds: maybe({ place: flag, height: flag, heading: flag }),
    /** its autopilot: heading [°], airspeed [m/s], height over the sea [m], climb [m/s], height over the ground [m]; null: that one free */
    ap: maybe({ hdg: opt(0, 360), ias: opt(0, 100), alt: opt(-500, 7000), vs: opt(-20, 20), crht: opt(0, 700) }),
    /** where it flies itself, landing there, its phase, the places left; round what */
    go: maybe({ name: str(32), land: flag, phase: str(12), dist: num(0, 1e6), left: int(0, 64) }),
    tour: maybe({ name: str(32), r: num(0, 1e4), facing: flag, dist: num(0, 1e6) }),
    to: list(place, 12),
    /** its protections on; acting now; its autorotation flown by itself ("": none) */
    guard: flag,
    shield: flag,
    fall: str(12),
    /** what hangs: from its hook or its hoist, what, its cable out and asked [m], where it is from the craft (east, north, up) [m], its pull
     *  [N], its lean [°], on the ground */
    line: maybe({
      from: one("hook", "hoist"),
      kind: str(12),
      length: num(0, 200),
      asked: num(0, 200),
      r: list(num(-300, 300), 3),
      pull: num(0, 1e6),
      lean: num(0, 180),
      down: flag,
    }),
    lying: list(place, 6),
    search: flag,
    /** its sliding doors (0 shut … 1 open); its floats armed, out 0…1 */
    doors: num(0, 1),
    armed: flag,
    floats: num(0, 1),
    /** the lesson or the rescue flown: its id, its step, how far its place is, how long, the one looked for, its marks once done */
    task: maybe({
      id: str(16),
      title: both(60),
      step: int(0, 32),
      steps: int(0, 32),
      say: both(160),
      state: str(12),
      time: num(0, 1e6),
      dist: opt(0, 1e6),
      person: str(12),
      marks: opt(0, 100),
    }),
    /** its systems: each engine's gas [%], [°C], oil [°C], [bar], fuel flow [kg/h]; the gearbox's oil; the hydraulics [bar]; the current */
    sys: maybe({
      n1: list(num(0, 130), 2),
      tot: list(num(-60, 1200), 2),
      oilT: list(num(-60, 300), 2),
      oilP: list(num(0, 20), 2),
      flow: list(num(0, 1000), 2),
      mgbT: num(-60, 300),
      mgbP: num(0, 20),
      hyd: list(num(0, 200), 2),
      battery: num(0, 1),
      volts: num(0, 60),
      gen: list(num(0, 60), 2),
      amps: list(num(0, 900), 2),
      bus: list(num(0, 60), 2),
      supply: list(num(0, 200), 2),
      fire: list(flag, 2),
      emer: list(flag, 2),
      bottles: int(0, 4),
      /** its warning unit's lamps lit; what has failed (ids) */
      lamps: list(str(8), 20),
      failed: list(str(16), 12),
    }),
  },
  "nr",
  "air",
);
export type InstrumentHeli = NonNullable<Of<typeof readHeli>>;

// The flown Space Shuttle as the crew's console reads it (docs/PLAN-CREW-TOUS-APPAREILS.md L3; net/instruments-shuttle.ts the block): its own
// controllers' figures — launchpad.ts, ascent.ts, shuttleprop.ts, orbiter.ts, arm.ts, computer.ts —, rounded. In the simulator only.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { ABORT_NAMES } from "../controller/aborts";
import { armWhy } from "../controller/arm";
import { bailRefused } from "../controller/bailout";
import { autoPlans } from "../controller/shuttleauto";
import type { InstrumentShuttle } from "../net/instruments-shuttle";
import type { TANKS } from "../shuttle/propulsion";
import { bothWords } from "./crew-alerts";

const r = (x: number, d = 1) => {
  const k = 10 ** d;
  return Number.isFinite(x) ? Math.round(x * k) / k : 0;
};
const some = (x: number | null | undefined, d = 0) => (typeof x === "number" && Number.isFinite(x) ? r(x, d) : null);
const D = Math.PI / 180;
const NONE = { fr: "", en: "" };
const words = (s: string | null | undefined, n = 72) => {
  if (!s) return NONE;
  const w = bothWords(s);
  return { fr: w.fr.slice(0, n), en: w.en.slice(0, n) };
};
const MODES = Object.keys(ABORT_NAMES);
/** why its count is held (launch/sequence.ts holdCount: a word of the code's) */
const HELD_BY: Record<string, { fr: string; en: string }> = {
  asked: { fr: "à la demande de l’équipage", en: "asked by the crew" },
  window: { fr: "jusqu’à la fenêtre vers l’ISS", en: "until the window to the ISS" },
  cutoff: { fr: "moteurs coupés : remettre le compte au début", en: "engines shut down: recycle the count" },
};
const heldBy = (k: string | null) => (k ? (HELD_BY[k] ?? words(k)) : NONE);

export function shuttleInstrument(c: CameraController): InstrumentShuttle | null {
  const O = fleet.active === "shuttle" ? c.orbiterInfo() : null;
  const P = c.shuttlePropInfo();
  const A = c.armInfo();
  if (!O || !P || !A) return null;
  const pad = c.padNow();
  const a = pad.ascent;
  const self = c.shuttleAutoNow();
  const E = c.entryInfo();
  const F = c.shuttle;
  const S = c.arm.state;
  const at = c.arm.sight;
  const fwd = c.shuttleProp.fwd;
  const X = c.orbiter.state;
  return {
    v: 1,
    phase: O.phase,
    self: self && { plan: self.plan, say: words(self.say || self.name, 120), n: self.n },
    plans: autoPlans(c),
    pad: pad.on
      ? {
          n: pad.on === "lc39b" ? 2 : 1,
          ...{ t: some(pad.t, 1), running: pad.running, held: heldBy(pad.held) },
          window: pad.window && { in: r(pad.window.in, 0), ahead: r(pad.window.ahead) },
          next: pad.next && { say: words(pad.next.say), in: r(pad.next.in, 0) },
          ...{ lights: pad.lights, lit: pad.lit, moving: pad.moving },
          ...{
            rss: r(pad.pose?.rss ?? 0, 2),
            arm: r(pad.pose?.oaa ?? 0, 2),
            hood: r(pad.pose?.hood ?? 0, 2),
            gox: r(pad.pose?.gox ?? 0, 2),
          },
          cam: words(pad.camera?.name, 48),
        }
      : null,
    asc: a && {
      ...{ t: r(a.t), stage: a.stage, auto: a.auto, power: r(a.power), tank: r(a.tank, 3), left: some(a.left) },
      lost: [...a.enginesOut],
      abort: a.abort && MODES.includes(a.abort.mode) ? a.abort.mode : "",
      site: (a.abort?.site ?? "").slice(0, 40),
      able: (["rtls", "tal", "aoa", "ato", "meco"] as const).filter((k) => a.able?.[k]),
      ...{ altKm: r(a.altKm), incDeg: r(a.incDeg), iss: a.to === "iss" },
      ...{ h: Math.round(a.height), v: r(a.speed), apo: some(a.apoapsis), peri: some(a.periapsis), g: r(a.g, 2), q: Math.round(a.q) },
    },
    prop: {
      dv: r(P.dv),
      tanks: TANKS_ORDER.map((k) => r(P.share[k], 3)),
      ...{ engines: P.engines, armed: [P.arm.left, P.arm.right], thrust: Math.round(P.thrust) },
      ...{ set: P.dap.set, jets: P.dap.jets, z: P.dap.z, mode: P.mode, noYaw: P.noYaw },
      fwd: fwd.dump ? "dump" : fwd.arm ? "arm" : "off",
      firing: P.firing.length,
      oms: P.oms.map((x) => r(x, 2)),
    },
    bay: c.shuttleBay,
    doors: r((O.doors.left + O.doors.right) / 2, 2),
    ku: r(O.doors.ku, 2),
    chute: F.chute,
    brake: r(Math.min(Math.max(c.airBrake, 0), 1), 2),
    lever: F.byHand ? r(F.lever, 2) : null,
    arm: {
      ...{ out: r(A.out, 2), stowed: A.stowed, gone: !!S.gone, power: A.power, brakes: A.brakes },
      ...{
        q: A.joints.map((x) => r(x)),
        por: [...A.por],
        load: A.load,
        latch: r(A.latch, 2),
        snare: r(A.snare, 2),
        shut: S.snareWant === 1,
      },
      ...{ task: A.task ?? "", next: A.next ?? "", stop: A.stop ? words(armWhy(A.stop)) : NONE },
      ...{ hands: A.hands, near: !!A.approach, kept: A.kept, away: A.leaving },
      hub: A.hubble && { d: r(A.hubble.range), v: r(A.hubble.v, 2) },
    },
    tv: [...c.arm.tv],
    sight: at.on ? at.mount : "off",
    sys: {
      ...{ engineer: O.engineer, kW: O.kW, days: r(Math.min(O.daysLeft, 999)), mains: O.mainVolts, ac: O.acVolts.map((x) => r(x)) },
      cells: O.cells.map((x) => ({ on: !!x.on, kW: x.kW, f: x.stackF, dead: !!x.failed })),
      apus: O.apus.map((x) => ({ rpm: x.speed, fuel: x.fuel, water: x.water, oil: x.oilF, psi: x.psi, dead: !!x.failed })),
      freon: O.freon.map((x) => ({ f: x.outF, flow: Math.round(x.flow) })),
      ...{ water: O.waterKg, nh3: O.ammoniaKg, psi: O.cabin.psi, o2: O.cabin.ppO2, co2: O.cabin.co2, temp: O.cabin.tempF },
      ...{ smoke: O.smoke, gpc: O.computers.running, lost: O.computers.failed, backup: !!O.computers.backup },
      nav: Math.round(Math.hypot(O.navigation.error.level, O.navigation.error.up)),
      ...{ skew: O.alignment.misalignment, aligning: O.alignment.looking, lamps: X.lit.slice(0, 24).map((x) => String(x).slice(0, 20)) },
    },
    ent: E && {
      phase: String(E.phase).slice(0, 12),
      site: (E.site?.name ?? "").slice(0, 40),
      range: some(E.range),
      off: some(E.dpsi / D, 1),
      bank: some(E.bank / D),
      burn: some(E.tBurn),
      dv: some(E.dv ?? null, 1),
      along: some(E.app?.along),
      across: some(E.app?.across),
      agl: some(E.app?.agl),
      high: some(E.app?.energy ? E.app.energy.e - E.app.energy.need : null),
      final: !!E.app?.final,
    },
    bail: words(bailRefused(c), 96),
  };
}
/** the block's tanks, in its own order (the console's drawing: left, right, forward, left, right) */
const TANKS_ORDER = ["omsL", "omsR", "rcsF", "rcsL", "rcsR"] as const satisfies readonly (typeof TANKS)[number][];

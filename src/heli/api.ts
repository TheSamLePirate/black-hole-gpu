import type { CameraController } from "../controls";
import { HELI_MODES } from "../controller/heliflight";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { AFCS_MODES, type AfcsMode } from "./afcs";

// The flown helicopter's handle (docs/PLAN-NAVETTE-HELICOPTERES.md, H2): `__bh.heli` and TARS's helicopter tool. Its actions are the
// controller's own (controller/heliflight.ts), the ones the keys and the craft's choice call: no second path.

export interface HeliApi {
  /** how it flies now — null: no helicopter flown —: its place (WGS84 °, m), its height over the ground, its speeds [m/s], its attitude [°],
   *  its system's mode and what it holds, its rotor's speed and its engines' torque (1: 100 %), its fuel, its doors, how it was lost */
  state(): ReturnType<CameraController["heliNow"]>;
  /** taken: on the nearest airfield's runway (null: done; else why not) */
  fly(): string | null;
  /** its control system's way: gtc (hands-on hover), att, sas, off; the next one when not given */
  mode(m?: AfcsMode): string;
  /** its sliding doors open or shut; flipped when not given */
  doors(open?: boolean): string;
  /** an engine (1, 2) running or shut down; flipped when not given */
  engine(n: 1 | 2, on?: boolean): string;
  /** set down again where it took off, both engines running */
  relaunch(): string;
  /** in the air at a place [°], `h` over the ellipsoid [m], heading [°], speed ahead [m/s] (null: done; else why it cannot) */
  air(at: { lat: number; lon: number; h: number; hdg?: number; speed?: number }): string | null;
  /** its ways of flying: their names, what they do */
  modes(): { id: AfcsMode; name: string; says: string }[];
}

/** `taken`: the page told the craft changed (its panels, its URL — main.ts) */
export function heliApi(c: CameraController, taken: () => void = () => {}): HeliApi {
  return {
    state: () => c.heliNow(),
    fly() {
      if (c.flownHeli()) return null;
      if (!c.piloting) return t("A craft must be flown first");
      const why = c.switchVessel("h145");
      if (why) return why;
      c.s.vessel = fleet.active;
      taken();
      return null;
    },
    mode(m) {
      if (m !== undefined && !AFCS_MODES.includes(m)) return tf("No such mode: {0}", String(m));
      return c.heliMode(m);
    },
    doors(open) {
      const R = c.flownHeli() ? c.heliRun! : null;
      if (R && open !== undefined && R.asked[2]! > 0.5 === open) return open ? t("Sliding doors opening") : t("Sliding doors closing");
      return c.heliSystem("doors");
    },
    engine(n, on) {
      if (n !== 1 && n !== 2) return tf("No such engine: {0}", String(n));
      const F = c.flownHeli();
      if (F && on !== undefined && F.state.engines[n - 1] === on) return on ? tf("Engine {0} running", n) : tf("Engine {0} shut down", n);
      return c.heliSystem(n === 1 ? "engine1" : "engine2");
    },
    relaunch: () => c.heliSystem("relaunch"),
    air: (at) => (c.flownHeli() ? c.heliAir(at) : t("No helicopter flown")),
    modes: () => AFCS_MODES.map((id) => ({ id, name: t(HELI_MODES[id].name), says: t(HELI_MODES[id].says) })),
  };
}

// What the space probes one can meet share (JWST — jwst.ts —, SOHO — soho.ts): one body of the simulation, its place read by all.
//
// Afar, its own orbit (a function of the date alone: the same for every player and console); within 50 km of the player's craft,
// flown instead in the game's own gravity from where that orbit had it (velocity Verlet in `gravityHome`: the same fall as the
// ship's — no drift of the model against the integrator during a rendezvous or a station keeping). One writer, the simulation's
// step (controller/stationkeep.ts probesFollow, from sim.ts); the renderer, the maps, the HUD, the station keeping read it (`peek`).

import type { Vec3 } from "../physics";
import { len, lin, sub } from "../math/vec3";
import { M_METRES } from "./solar";
import { gravityHome } from "./our-side";

const C_KMS = 299792.458;
const M_S = M_METRES / (C_KMS * 1e3);

/** A place [M] and velocity [c] in the home frame */
export interface ProbeState {
  X: Vec3;
  V: Vec3;
}

export class ProbeTracker {
  private st: (ProbeState & { t: number }) | null = null;
  near = false;
  anchors = 0;
  /** held to its own orbit, whoever is near (SOHO's visit: its clock leaps, its burns are its orbit's) */
  pinned = false;

  constructor(
    /** its own orbit at a scene time [M] (null: not in flight then) */
    private orbit: (t: number) => ProbeState | null,
    /** pushed by its engines, or held to its pad, at that time: its orbit's own then too, no free fall */
    private pushed: (t: number) => boolean = () => false,
  ) {}

  state(t: number, ship: Vec3 | null): ProbeState | null {
    const h = this.orbit(t);
    if (!h) {
      this.near = false;
      this.st = null;
      return null;
    }
    const d = ship && !this.pinned && !this.pushed(t) ? len(sub(ship, h.X)) * M_METRES : Infinity;
    if (d > (this.near ? 60e3 : 50e3)) {
      this.near = false;
      this.st = null;
      return h;
    }
    this.near = true;
    const st = this.st;
    if (st && t < st.t && (st.t - t) * M_S < 300) return this.flown(st, t);
    if (!st || t < st.t || (t - st.t) * M_S > 3600) {
      this.anchors++;
      this.st = { t, X: h.X, V: h.V };
      return this.st;
    }
    this.st = this.flown(st, t);
    return this.st;
  }

  last() {
    return this.st;
  }

  peek(t: number): ProbeState | null {
    const st = this.st;
    if (this.near && !this.pinned && !this.pushed(t) && st && Math.abs(t - st.t) * M_S < 3600) return this.flown(st, t);
    return this.orbit(t);
  }

  private flown(st: ProbeState & { t: number }, t1: number) {
    const span = t1 - st.t;
    if (span === 0) return st;
    const n = Math.max(1, Math.ceil((Math.abs(span) * M_S) / 10));
    const h = span / n;
    let { X, V, t } = st;
    let a = gravityHome(X, t).acc;
    for (let i = 0; i < n; i++) {
      V = lin(V, 1, a, h / 2);
      X = lin(X, 1, V, h);
      t += h;
      a = gravityHome(X, t).acc;
      V = lin(V, 1, a, h / 2);
    }
    return { t: t1, X, V };
  }
}

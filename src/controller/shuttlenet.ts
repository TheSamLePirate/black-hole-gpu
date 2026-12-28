// The flown Space Shuttle as the room is told of it (docs/PLAN-RESEAU-APPAREILS.md A1): its block in each sample (net/proto.ts
// ShuttleVisual), its arm and what its bay carries when they are out. Read from the flight; the surfaces from the pose it is drawn with.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { SHUTTLE_ELEVON, SHUTTLE_FLAP, type ShuttleVisual } from "../net/proto";
import { loadPlace, stowed } from "../shuttle/armdrive";
import type { ShuttlePose } from "../shuttle/pose";
import type { ArmShown } from "../shuttle/shown";
import { freeOnShip } from "./arm";
import { engineLevels } from "./launchfx";

/** (`pose`: the one it is drawn with — renderer.shuttlePose —; null before the first image) */
export function shuttleShown(c: CameraController, pose: ShuttlePose | null): ShuttleVisual {
  const S = fleet.stack;
  const pad = !!c.pads.on;
  const levels = engineLevels(c);
  const deg = (side: string) => Number(pose?.props[`fdm/jsbsim/fcs/inboard-elevon-${side}-pos-deg`] ?? 0) / SHUTTLE_ELEVON;
  const O = c.orbiter.state;
  return {
    bay: pose?.bay ?? c.arm.bay ?? (c.shuttleBay ? 1 : 0),
    elevon: [deg("left"), deg("right")],
    flap: (c.shuttle.flap ?? 0) / SHUTTLE_FLAP,
    // (standing on its pad, its stack whole — launchpad.ts padShips —; climbing, what is left of it)
    tank: pad || (!!c.ascent && S?.tank != null),
    boosters: pad || (!!c.ascent && S?.boost != null),
    main: levels.slice(0, 3) as [number, number, number],
    srb: levels[3]!,
    ku: O.doors.ku > 0.5,
    ring: Number(pose?.props["shuttle/ods-ring"] ?? 0) > 0.02,
    probes: [O.nav.probes[0] > 0.5, O.nav.probes[1] > 0.5],
    gone: { arm: !!c.arm.state.gone, ku: O.ku.gone },
    chute: c.shuttle.trail,
  };
}

const round = (v: readonly number[], k: number) => v.map((x) => Math.round(x * k) / k);
/** Its arm and Hubble as told; null: the arm in its cradles, nothing aboard — nothing to tell. */
export function armShown(c: CameraController): ArmShown | null {
  const A = c.arm.state;
  if (A.gone || (stowed(A) && A.load === "none")) return null;
  const P = loadPlace(A, A.load === "free" ? freeOnShip(c) : null);
  return {
    out: Math.round(A.out * 1000) / 1000,
    q: round(A.q, 100) as ArmShown["q"],
    load: A.load,
    ...(P ? { at: round(P.at, 1000) as ArmShown["at"], axes: P.axes.map((a) => round(a, 1e5)) as ArmShown["axes"] } : {}),
  };
}

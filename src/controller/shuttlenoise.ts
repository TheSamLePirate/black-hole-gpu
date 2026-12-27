// The CameraController — the Space Shuttle's machinery as it is heard (docs/PLAN-NAVETTE-HELICOPTERES.md, N13): its parts read where the
// flight and the drawing have them, given to src/shuttle/sound.ts; the page hands the answer to the sound's director each frame.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { ShuttlePose } from "../shuttle/pose";
import type { ShuttleSound } from "../shuttle/sound";

/** the oxygen tank shut and pressed before the lift-off [s]: nothing boils off any more */
const PRESSED = 175;

/** This frame's; null: another craft flown. `dt`: the seconds the parts moved in (0: held). */
export function shuttleNoise(c: CameraController, pose: ShuttlePose | null, dt: number): ShuttleSound | null {
  if (fleet.active !== "shuttle" || !pose) return null;
  const A = c.arm.state;
  const to = c.pads.count?.t;
  const pad = c.pads.on ? c.pads.at[c.pads.on].pose : null;
  return c.orbiter.ear.step(
    {
      q: A.q,
      out: A.out,
      cradle: A.cradle,
      snare: A.snare,
      latch: A.latch,
      bay: pose.bay ?? 0,
      ring: Number(pose.props["shuttle/ods-ring"] ?? 0),
      gear: Number(pose.props["fdm/jsbsim/gear/gear-pos-norm"] ?? 0),
      chute: c.shuttle.chute,
      apu: c.orbiter.state.apus.map((a) => a.speed),
      // (the umbilicals' purge until its engines cover it, the sparklers till they light)
      pad: pad && {
        ...pad,
        fed: !(to !== undefined && to > -6.6),
        sparks: to !== undefined && to > -10 && to < -3 && !!c.pads.count?.running,
      },
      venting: !!c.pads.on && !c.pads.air.now && !(to !== undefined && to > -PRESSED),
    },
    dt,
  );
}

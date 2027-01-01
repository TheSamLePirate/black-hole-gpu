import { afterEach, expect, test } from "bun:test";
import { homePosition, setHomePose } from "../src/camera";
import { CameraController } from "../src/controls";
import type { Vec3 } from "../src/math/vec3";
import { defaultSettings, presets, SCENES } from "../src/settings";
import { type BodyView, bodyView } from "../src/system/our-side";
import { toBodyFixed } from "../src/system/our-surface";
import { solarBody } from "../src/system/solar";
import { M_METRES, M_SECONDS } from "../src/units";
import { setSceneTime } from "../src/wormhole";
import { resetFlights } from "./helpers/flight";

// The scenes looked at from a tripod — the ground, over the place they look at — stay where they are, whatever was looked at before: opened one
// after the other in the page's order (main.ts applyPreset: the cut, the settings, the hold, the pose, the pin), the real camera's frames.
// Until 31 Dec 2026 the tripod kept the body of the scene before: the Moon's plains after the Himalaya, the camera carried by the Earth's turn,
// 116 km under the ground 20 s on (kerr-mini, the first look at the scenes without a craft).

afterEach(() => resetFlights());

type Hold = { name: string; pose: BodyView; time: number };
const HELD: Hold[] = Object.keys(SCENES).flatMap((name) => {
  const p = presets[name]!,
    pose = p.pose;
  if (p.ship || p.rotation !== "tripod" || typeof pose !== "object" || p.time === undefined) return [];
  return solarBody(pose.body ?? "earth") ? [{ name, pose: pose as BodyView, time: p.time }] : [];
});

/** Each one opened, `seconds` of its frames: how far the camera went from its place on its world, up aside (the ground's relief comes in) [m]. */
function drifts(cut: (c: CameraController) => void, seconds: number) {
  const s = { ...defaultSettings(), ship: false } as ReturnType<typeof defaultSettings>;
  const c = new CameraController({ clientWidth: 1280, clientHeight: 720 } as HTMLCanvasElement, s, () => {}, true);
  const out: Record<string, number> = {};
  for (const { name, pose, time } of HELD) {
    cut(c);
    Object.assign(s, defaultSettings(), presets[name]);
    c.setRotation(s.rotation);
    setSceneTime(time);
    c.time = time;
    const v = bodyView(time, pose);
    setHomePose(s, v.X, v.fwd, v.up, v.vel);
    s.motion = "geodesic";
    const rig = c.viewController().rig;
    rig.standH = v.landed ? pose.standM : undefined;
    rig.pin = v.landed ? { body: v.landed.body, q: [...v.landed.q] as Vec3, steps: 30 } : null;
    if (v.landed) rig.fixed = [...v.landed.q] as Vec3;
    const body = pose.body ?? "earth";
    const at = (t: number) => toBodyFixed(body, homePosition(s)!, t);
    const q0 = at(time);
    let t = time;
    for (let i = 0; i < seconds * 10; i++) {
      // (the frame placed for its end — rig.ts —, read there)
      c.update(0.1, t);
      t += 0.1 / M_SECONDS;
      setSceneTime(t);
    }
    const q = at(t),
      k = Math.hypot(...q0) / Math.hypot(...q);
    out[name] = Math.hypot(q[0] * k - q0[0], q[1] * k - q0[1], q[2] * k - q0[2]) * M_METRES;
  }
  return out;
}

test("a scene held on a world stays by that world, whatever was looked at before", () => {
  expect(HELD.length).toBeGreaterThan(20);
  expect(new Set(HELD.map((h) => h.pose.body ?? "earth")).size).toBeGreaterThan(5);
  const d = drifts((c) => c.sceneCut(), 3);
  expect(Object.entries(d).filter(([, m]) => !(m < 50))).toEqual([]);
});

test("(the witness) the cut alone, the last scene's world kept: carried away with it", () => {
  const d = drifts((c) => (c.rig.cut = true), 3);
  expect(d["Moon: an afternoon on the plains"]).toBeGreaterThan(1000);
});

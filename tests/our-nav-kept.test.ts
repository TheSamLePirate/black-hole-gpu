import { expect, test } from "bun:test";
import { cameraFrame, setHomePose } from "../src/camera";
import { CameraController } from "../src/controls";
import { ourGroundPose } from "../src/game/place";
import { defaultSettings, presets } from "../src/settings";
import { setSceneTime } from "../src/wormhole";

// ourNav (controller/plan.ts) keeps its last answer: some twenty readers a loop turn ask for the same place, velocity and instant. What
// it must hold: the answer kept is the one made anew, to the bit; any of its inputs moved — the place, the velocity, the instant, the
// distance —, a new one; and a reader that writes on its answer does not change the next reader's.

type Cam = ReturnType<typeof cameraFrame>;
type Nav = NonNullable<ReturnType<CameraController["ourNav"]>>;
const flat = (o: Nav) => JSON.stringify([o.X, o.V, o.ref, o.refPos, o.refVel, o.refVelRep, o.radial, o.t, o.toRep([1, 2, 3])]);

function atEarth() {
  setSceneTime(0);
  const s = { ...defaultSettings(), ...presets["Earth: the Blue Marble"]!, ship: false, animate: false };
  const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
  const g = ourGroundPose("earth", 43.66, 7.21, 0);
  setHomePose(s, g.X, g.fwd, g.up, g.vel);
  s.anchor = "wormhole";
  return { c, cam: cameraFrame(s) };
}

test("ourNav's kept answer is the one made anew; an input moved gives another; a reader's writing stays its own", () => {
  const { c, cam } = atEarth();
  const nav = (x: Cam) => c.ourNav(x)!;
  const first = nav(cam);
  expect(first.ref).toBe("earth");
  const k = flat(first);
  expect(flat(nav(cam))).toBe(k);

  const n = cam.n,
    b = cam.beta;
  const moved: Cam[] = [
    { ...cam, n: [n[0], n[1] + 1e-9, n[2]] },
    { ...cam, beta: [b[0] + 1e-9, b[1], b[2]] },
    { ...cam, ell: cam.ell * (1 + 1e-12) },
  ];
  // (each: another answer — one kept too long would be the first's —, then the first asked again, made anew)
  for (const m of moved) {
    expect(flat(nav(m))).not.toBe(k);
    expect(flat(nav(cam))).toBe(k);
  }

  // (the instant)
  const now = c.nowTime;
  const t = c.nowTime();
  c.nowTime = () => t + 1;
  expect(flat(nav(cam))).not.toBe(k);
  c.nowTime = now;
  expect(flat(nav(cam))).toBe(k);

  // (a reader's writing)
  const mine = nav(cam);
  for (const v of [mine.X, mine.V, mine.refPos, mine.refVel, mine.refVelRep, mine.radial]) v[0] += 1;
  expect(flat(nav(cam))).toBe(k);
  // (and the caller's own frame written on after)
  const own: Cam = { ...cam, n: [...n] as Cam["n"] };
  const held = nav(own);
  own.n[0] += 0.1;
  expect(flat(held)).toBe(k);
  expect(flat(nav(cam))).toBe(k);
});

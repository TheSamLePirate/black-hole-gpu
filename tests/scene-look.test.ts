import { afterEach, expect, test } from "bun:test";
import { CameraController } from "../src/controls";
import { fleet } from "../src/fleet";
import { craftClass, LEAVE_MS, WaitView } from "../src/load/wait-view";
import { cameraFrame, setHomePose } from "../src/camera";
import type { Mount } from "../src/mounts";
import { defaultSettings, presets } from "../src/settings";
import { bodyLook, type Body } from "../src/targeting";
import { bodyView, type BodyView, ourState } from "../src/system/our-side";
import { figureUp, fromBodyFixed } from "../src/system/our-surface";
import { resetFlights } from "./helpers/flight";

// A scene's look through the wait of its shaders (src/controller/piloting.ts waitMount, load/wait-view.ts): the cockpit taken while the
// world is not shown, then the view given back as the scene aimed it. Until 30 Dec 2026 it came back looking along its mount: the
// Himalaya's scene, aimed 45° up from the nadir, opened on the plain straight below (kerr-mini, −86.6° noted in GRAPHICS-PIPELINE).
// The real camera, the scene's own pose, the page's aim (main.ts aimAt) played here.

afterEach(() => resetFlights());

const D = 180 / Math.PI;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

function scene(name: string) {
  const p = presets[name]!;
  const pose = p.pose as BodyView;
  // (looked at without a craft since 31 Dec 2026: the Ranger put there, as a player who takes one on the spot has it)
  const s = {
    ...defaultSettings(),
    ...p,
    ...{ ship: true, vessel: "ranger", shipMount: "dorsal", rotation: "orbit" },
    shipLookYaw: 0,
    shipLookPitch: 0,
  } as ReturnType<typeof defaultSettings>;
  fleet.active = s.vessel;
  const c = new CameraController({} as HTMLCanvasElement, s, () => {}, true);
  c.craftMounts(s.vessel);
  const v = bodyView(p.time!, pose);
  setHomePose(s, v.X, v.fwd, v.up, v.vel);
  s.motion = "geodesic";
  c.sync();
  c.setPilot(true);
  /** how far the view looks from the body aimed at, up and across the image [°] */
  const off = (): [number, number] => {
    const cam = cameraFrame(s);
    const L = bodyLook(s, cam, pose.look as Body, p.time!).look;
    return [-Math.atan2(dot(L, cam.right), dot(L, cam.fwd)) * D, -Math.asin(Math.max(-1, Math.min(1, dot(L, cam.up)))) * D];
  };
  for (let i = 0; i < 12; i++) c.setLook(s.shipLookYaw - off()[0], s.shipLookPitch - off()[1]);
  c.setLook(s.shipLookYaw + (pose.off?.[0] ?? 0), s.shipLookPitch + (pose.off?.[1] ?? 0));
  return { c, s, off, want: pose.off ?? [0, 0] };
}

type Look = ReturnType<typeof scene>["s"];
/** The page's frames through a wait: the world missing 5 s, then back; `meanwhile`: 2 s in, what the player does (its word: what placed the view). */
function wait(c: CameraController, s: Look, give: (mount: string, forced: boolean) => void, meanwhile?: () => string) {
  const w = new WaitView();
  const mounts: string[] = [];
  let view = "the scene";
  for (let now = 0; now < 6000 + LEAVE_MS; now += 16) {
    if (meanwhile && now === 2000) view = meanwhile();
    const m = w.step({ now, worldMissing: now < 5000, flying: true, craft: craftClass(s.vessel), mount: s.shipMount, view });
    if (m) mounts.push(m), give(m, w.state.phase === "forced");
  }
  expect(c.s.shipMount).toBe(s.shipMount as typeof c.s.shipMount);
  return mounts;
}

test("the Himalaya's scene: 45° up from the nadir, before its shaders' wait and after it", () => {
  const { c, s, off } = scene("Earth: the Himalaya from orbit");
  expect(off()[1]).toBeCloseTo(45, 1);
  expect(wait(c, s, (m, forced) => c.waitMount(m as Mount, forced))).toEqual(["cockpit", "dorsal"]);
  expect(off()[0]).toBeCloseTo(0, 1);
  expect(off()[1]).toBeCloseTo(45, 1);
});

test("the witness: the view given back as before 30 Dec 2026 looks along the dorsal mount, at the ground below", () => {
  const { c, s, off } = scene("Earth: the Himalaya from orbit");
  wait(c, s, (m) => {
    s.shipMount = m as typeof s.shipMount;
    c.viewReset();
  });
  // (the mount's own slope from the nose, straight down)
  expect(Math.abs(off()[1])).toBeLessThan(4);
});

const played = (c: CameraController, s: Look, meanwhile?: () => string) =>
  wait(c, s, (m, forced) => c.waitMount(m as Mount, forced), meanwhile);

test("the player's own head turned before the wait: given back as it was", () => {
  const { c, s } = scene("Earth: the Himalaya from orbit");
  c.setLook(-70, 12);
  expect(played(c, s)).toEqual(["cockpit", "dorsal"]);
  expect([s.shipLookYaw, s.shipLookPitch]).toEqual([-70, 12]);
});

test("a scene, a view or a craft chosen during the wait keeps its own view: nothing of the one left comes back", () => {
  // (another scene, on its own mount: it is seen at once)
  const a = scene("Earth: the Himalaya from orbit");
  const other = () => {
    a.s.shipMount = "chase" as typeof a.s.shipMount;
    a.c.setLook(5, -6);
    return "another scene";
  };
  expect(played(a.c, a.s, other)).toEqual(["cockpit"]);
  expect([a.s.shipMount, a.s.shipLookYaw, a.s.shipLookPitch]).toEqual(["chase", 5, -6]);
  // (another scene in the cockpit: the very mount the wait had taken)
  const b = scene("Earth: the Himalaya from orbit");
  const inside = () => (b.c.setLook(8, -3), "a scene in the cockpit");
  expect(played(b.c, b.s, inside)).toEqual(["cockpit"]);
  expect([b.s.shipMount, b.s.shipLookYaw, b.s.shipLookPitch]).toEqual(["cockpit", 8, -3]);
  // (another craft)
  const d = scene("Earth: the Himalaya from orbit");
  const craft = () => {
    d.s.vessel = "f35";
    d.c.craftMounts("f35");
    d.c.viewReset();
    return "the F-35";
  };
  expect(played(d.c, d.s, craft)).toEqual(["cockpit"]);
  expect([d.s.shipMount, d.s.shipLookYaw]).toEqual(["cockpit", 0]);
  // (and the next wait keeps nothing of this one's)
  b.s.shipMount = "dorsal";
  b.c.setLook(1, 2);
  expect(played(b.c, b.s)).toEqual(["cockpit", "dorsal"]);
  expect([b.s.shipLookYaw, b.s.shipLookPitch]).toEqual([1, 2]);
});

/** how high the body a scene looks at stands over the ground it is set on [°] */
function heightOf(name: string, at?: [number, number]): number {
  const p = presets[name]!;
  const pose = { ...(p.pose as BodyView), ...(at ? { at } : {}) };
  const v = bodyView(p.time!, pose);
  const L = ourState(pose.look!, p.time!).pos;
  const X = fromBodyFixed(v.landed!.body, v.landed!.q, p.time!);
  const d = [L[0] - X[0], L[1] - X[1], L[2] - X[2]];
  return Math.asin(dot(d, figureUp(v.landed!.body, X, p.time!)) / Math.hypot(...d)) * D;
}

test("a scene set on the ground looks at a body over its horizon", () => {
  const set = Object.entries(presets).filter(([, p]) => {
    const pose = p.pose as BodyView | undefined;
    return typeof pose === "object" && pose.look && pose.altKm === undefined && p.time !== undefined;
  });
  expect(set.length).toBeGreaterThan(8);
  expect(set.filter(([k]) => heightOf(k) < 0).map(([k]) => `${k}: ${heightOf(k).toFixed(1)}°`)).toEqual([]);
  // (the witness: Europa's scene where it was until 30 Dec 2026, on the side that never sees Jupiter)
  expect(heightOf("Europa: Jupiter over the ice", [10, -136])).toBeCloseTo(-45.2, 0);
  expect(heightOf("Europa: Jupiter over the ice")).toBeGreaterThan(15);
});

test("a lock on the target and an outside view's place given back too; the cockpit meanwhile looks ahead, free", () => {
  const { c, s } = scene("Earth: the Himalaya from orbit");
  s.shipMount = "around";
  s.lookAt = true;
  c.lookOff = [3, -2];
  c.outside.yaw = 40;
  c.outside.dist = 77;
  c.waitMount("cockpit", true);
  expect([s.shipMount, s.lookAt, s.shipLookYaw, s.shipLookPitch]).toEqual(["cockpit", false, 0, 0]);
  c.waitMount("around", false);
  expect([s.shipMount, s.lookAt, c.lookOff, c.outside.yaw, c.outside.dist]).toEqual(["around", true, [3, -2], 40, 77]);
});

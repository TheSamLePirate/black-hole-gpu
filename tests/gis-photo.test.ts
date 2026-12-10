import { expect, test } from "bun:test";
import { parseKml } from "../src/gis/kml";
import { makePose, photoFrame, poseOfKmlPhoto } from "../src/gis/photo";

// PLAN-DRONE-AAA D3: a photo's pose (KML PhotoOverlay or the package's manifest) and its frame ahead of the camera.

const D = Math.PI / 180;
const sub = (a: number[], b: number[]) => a.map((x, i) => x - b[i]!);
const len = (a: number[]) => Math.hypot(...a);
const unit = (a: number[]) => a.map((x) => x / len(a));
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);

test("a PhotoOverlay read: its camera, its fields, its picture, its time; a point feature at the camera", () => {
  const kml = `<kml xmlns="http://www.opengis.net/kml/2.2"><Document><PhotoOverlay id="p1"><name>one</name>
    <TimeStamp><when>2026-06-21T14:00:45Z</when></TimeStamp>
    <Camera><longitude>2.3</longitude><latitude>48.85</latitude><altitude>120</altitude><heading>40</heading><tilt>60</tilt>
    <roll>5</roll><altitudeMode>absolute</altitudeMode></Camera><Icon><href>photos/p1.png</href></Icon>
    <ViewVolume><leftFov>-33</leftFov><rightFov>33</rightFov><bottomFov>-26</bottomFov><topFov>26</topFov><near>25</near></ViewVolume>
    <Point><coordinates>2.3,48.85,120</coordinates></Point></PhotoOverlay></Document></kml>`;
  const r = parseKml(kml, "s");
  const f = r.features.find((x) => x.photo)!;
  expect(f.srcId).toBe("p1");
  expect(f.geom).toEqual({ type: "Point", c: [2.3, 48.85, 120] });
  expect(f.alt).toBe("absolute");
  expect(f.photo).toMatchObject({ href: "photos/p1.png", heading: 40, tilt: 60, roll: 5, left: -33, top: 26, near: 25 });
  expect(f.photo!.when).toBe("2026-06-21T14:00:45Z");
  expect(r.notes.some((n) => n.includes("photo"))).toBe(false);
  const P = poseOfKmlPhoto(f.photo!, f.name, 165);
  expect(P.pitch).toBe(-30);
  expect(P.vfov).toBe(52);
  expect(P.aspect).toBeCloseTo(Math.tan(33 * D) / Math.tan(26 * D), 12);
  expect(P.notes).toEqual([]);
});

test("its frame: the field's corners at the distance, the picture upright — top above, left on the camera's left", () => {
  const P = makePose({
    name: "x",
    href: "",
    lat: 48.858,
    lon: 2.2945,
    h: 200,
    yaw: 300,
    pitch: -20,
    roll: 0,
    vfov: 52,
    aspect: 4 / 3,
    near: 20,
    source: "package",
    notes: [],
  });
  const [tl, tr, br, bl] = photoFrame(P, 30);
  const [left, up, nose] = P.ax;
  // (each corner's ray at the field's edges)
  const a = (c: number[]) => unit(sub(c, P.p));
  expect(Math.atan(dot(a(tl), up) / dot(a(tl), nose)) / D).toBeCloseTo(26, 6);
  expect(dot(sub(tl, tr), left)).toBeGreaterThan(0);
  expect(dot(sub(tl, bl), up)).toBeGreaterThan(0);
  // (its centre on the line of sight, 30 m ahead; its width / height the picture's)
  const c = [0, 1, 2].map((k) => (tl[k]! + br[k]!) / 2);
  expect(
    len(
      sub(
        c,
        P.p.map((x, k) => x + 30 * nose[k]!),
      ),
    ),
  ).toBeLessThan(1e-6);
  expect(len(sub(tr, tl)) / len(sub(tl, bl))).toBeCloseTo(4 / 3, 9);
  // (the nose 20° under the level, its heading 300°)
  const [E, N, U] = [
    [-Math.sin(2.2945 * D), Math.cos(2.2945 * D), 0],
    [-Math.sin(48.858 * D) * Math.cos(2.2945 * D), -Math.sin(48.858 * D) * Math.sin(2.2945 * D), Math.cos(48.858 * D)],
    [Math.cos(48.858 * D) * Math.cos(2.2945 * D), Math.cos(48.858 * D) * Math.sin(2.2945 * D), Math.sin(48.858 * D)],
  ];
  expect(Math.asin(dot(nose, U)) / D).toBeCloseTo(-20, 9);
  expect((Math.atan2(dot(nose, E), dot(nose, N)) / D + 360) % 360).toBeCloseTo(300, 9);
});

test("an off-centre field: drawn centred, said", () => {
  const P = poseOfKmlPhoto(
    {
      href: "a",
      lat: 1,
      lon: 1,
      alt: 0,
      altMode: "absolute",
      heading: 0,
      tilt: 90,
      roll: 0,
      left: -20,
      right: 40,
      bottom: -20,
      top: 20,
      near: 10,
    },
    "n",
    0,
  );
  expect(P.notes).toEqual(["an off-centre field drawn centred"]);
});

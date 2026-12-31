// A drone beyond its OSD, and a pilot on foot, as the crew's console reads them (docs/PLAN-CREW-TOUS-APPAREILS.md L4; net/instruments-drone.ts
// the blocks): the drone's own state (drone/api.ts, what __bh and TARS read), the walker's (controller/character.ts), rounded. In the
// simulator only.
import type { CameraController } from "../controls";
import { droneApi } from "../drone/api";
import { DRONE_COURSES } from "../drone/courses";
import { DRONE_LESSONS } from "../drone/lessons";
import { fleet } from "../fleet";
import type { InstrumentDrx, InstrumentFoot } from "../net/instruments-drone";
import type { InstrumentSnapshot } from "../net/instruments";
import { cartToGeodetic, flatteningOf, WGS84_A, wgs84Inverse } from "../system/ellipsoid";
import { geoidDeg } from "../system/geoid";
import { M_METRES, solarBody } from "../system/solar";
import { VESSELS } from "../vessels";
import { bothWords } from "./crew-alerts";

const D = 180 / Math.PI;
const r = (x: number, d = 1) => {
  const k = 10 ** d;
  return Number.isFinite(x) ? Math.round(x * k) / k : 0;
};
const some = (x: number | null | undefined, d = 1) => (typeof x === "number" && Number.isFinite(x) ? r(x, d) : null);

export function droneExtra(c: CameraController): InstrumentDrx | null {
  const s = droneApi(c).state();
  if (!s?.flown) return null;
  const R = s.race,
    L = s.lesson;
  const lesson = L && DRONE_LESSONS.find((q) => q.id === L.id);
  const course = R && DRONE_COURSES.find((q) => q.id === R.course);
  return {
    ...{ roll: r(s.rollDeg), pitch: r(s.pitchDeg), hdg: r(s.headingDeg), climb: r(s.climbMs), agl: some(s.agl), ground: s.onGround },
    photo: s.photo && {
      tilt: r(s.photo.gimbalDeg, 0),
      place: s.photo.holdingPlace,
      height: s.photo.holdingHeight,
      heading: s.photo.holdingHeading,
    },
    asked: s.photo ? s.photo.mode : s.mode,
    turtle: !!c.droneRun?.radio.switches.crashflip,
    ...{ baro: !!s.altHold?.baro, holdOn: !!s.altHold?.switch, holdFly: !!s.altHold?.flying },
    home: some(s.home?.relDeg, 0),
    rpm: s.motorsRpm.map(Math.round),
    hits: s.hits.count,
    ...{ mass: s.tuning.massG, loop: r(s.tuning.loopKhz), drawn: r(s.battery.usedMah / Math.max(1, s.battery.capacityMah), 3) },
    ...{ pending: s.tuningPending, radio: !!c.droneRun?.radioOwns?.length },
    race:
      R && course
        ? { id: R.course, title: course.title, best: some(R.best, 2), last: some(R.last, 2), delta: some(R.delta, 2), demo: R.demo }
        : null,
    lesson:
      L && lesson
        ? {
            ...{ id: L.id, title: lesson.title, step: L.step, steps: L.steps, done: L.done, marks: some(L.marks, 0) },
            say: L.done ? { fr: "", en: "" } : lesson.steps[Math.min(L.step, L.steps) - 1]!.say,
          }
        : null,
  };
}

/** Our pilot out of his craft: his own place, his craft's from there — in place of the parked craft's instruments. Null: not on foot. */
export function footSnapshot(c: CameraController, t: number, full: InstrumentSnapshot): InstrumentSnapshot | null {
  const W = c.netOwnWalker();
  if (!W) return null;
  const ch = c.character;
  const earth = ch.body === "earth";
  const g = cartToGeodetic(earth ? WGS84_A : solarBody(ch.body)!.radius * M_METRES, flatteningOf(ch.body), W.p);
  const [lat, lon] = [g.lat * D, g.lon * D];
  // (his way on his horizon: north and east from the pole's direction)
  const up = W.up;
  const n = [-up[2] * up[0], -up[2] * up[1], 1 - up[2] * up[2]];
  const e = [n[1]! * up[2] - n[2]! * up[1], n[2]! * up[0] - n[0]! * up[2], n[0]! * up[1] - n[1]! * up[0]];
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const heading = Math.atan2(dot(W.fwd, e), dot(W.fwd, n));
  // (the way aboard, as the compass says it; without one, his craft's own place)
  const A = ch.access();
  const G = A ? null : c.geoNow();
  const far = earth && G ? wgs84Inverse(lat, lon, G.lat, G.lon) : null;
  const way = A ? { d: A.m, az: A.deg / D } : far;
  const foot: InstrumentFoot = {
    ...{ up: r(ch.height()), vz: r(ch.vertical), air: !ch.grounded },
    craft: VESSELS[fleet.active].name.slice(0, 32),
    dist: some(way?.d),
    rel: way && way.d > 2 ? r((((((way.az - heading) * D) % 360) + 540) % 360) - 180, 0) : null,
    no: A && A.m <= 3 ? { fr: "", en: "" } : bothWords("Come closer to the vessel's hatch (3 m)."),
  };
  return {
    v: 1,
    t,
    body: ch.body,
    metrics: { alt: earth ? g.h - geoidDeg(lat, lon) : g.h, speed: W.speed, vz: ch.vertical },
    geo: { lat, lon, heading },
    ...{ radar: null, route: [], ahead: [], warn: [], alerts: [] },
    craft: {
      id: "walker",
      kind: "foot",
      name: VESSELS[fleet.active].name,
      lands: true,
      ring: false,
      ...(full.craft?.where ? { where: full.craft.where } : {}),
    },
    foot,
    ...{ time: full.time, link: full.link, sun: full.sun, caps: full.caps && { ...full.caps, fam: ["game"] } },
    ...{ traffic: full.traffic, zones: full.zones, pic: full.pic },
  };
}

// The flown helicopter as the crew's console reads it (docs/PLAN-CREW-TOUS-APPAREILS.md L1–L2; net/instruments-heli.ts the block): its
// controller's own figures (controller/heliflight.ts heliNow, heli/systems.ts), rounded. In the simulator only.
import type { CameraController } from "../controls";
import { LAMPS, lampsOf } from "../heli/systems";
import type { InstrumentHeli } from "../net/instruments-heli";
import { wgs84Inverse } from "../system/ellipsoid";
import { heliLoss } from "../controller/heliflight";

const r = (x: number, d = 1) => {
  const k = 10 ** d;
  return Math.round(x * k) / k;
};
const some = (x: number, d = 1) => (Number.isFinite(x) ? r(x, d) : null);

export function heliInstrument(c: CameraController): InstrumentHeli | null {
  const N = c.heliNow(),
    F = c.flownHeli();
  if (!N || !F || !c.heliRun) return null;
  const S = c.heliRun.sys;
  const n = F.K.engines;
  const lit = lampsOf(S, { engines: F.state.engines, nr: F.out?.nr ?? 1, onGround: F.onGround, held: F.afcs.mode !== "off" });
  const place = (p: { lat: number; lon: number; name?: string; kind?: string }) => ({
    name: (p.name ?? p.kind ?? "").slice(0, 32),
    lat: r(p.lat, 5),
    lon: r(p.lon, 5),
    dist: Math.round(wgs84Inverse(N.lat, N.lon, p.lat, p.lon).d),
  });
  const X = N.task;
  const L = N.line;
  const cut = <T>(x: readonly T[]) => x.slice(0, n);
  return {
    kind: N.machine,
    hoist: !!F.K.hoist,
    onGround: N.onGround,
    lost: heliLoss(F) ?? "",
    on: N.on ?? "",
    ...{ agl: some(N.agl), radar: some(N.radar), ahead: r(N.ahead), right: r(N.right), climb: r(N.climb), air: r(N.air) },
    ...{ nr: r(N.nr, 3), torque: cut(N.torque).map((x) => r(x, 3)), over: r(N.over, 3), ring: r(N.ring, 2) },
    engines: [...N.engines],
    ...{ fuelKg: r(N.fuel), fuelFull: F.K.tank, mass: Math.round(N.mass) },
    ...{ mode: N.mode, holds: N.holds },
    ap: N.ap && {
      ...{ hdg: N.ap.hdg === null ? null : r(N.ap.hdg), ias: N.ap.ias === null ? null : r(N.ap.ias) },
      ...{ alt: N.ap.alt === null ? null : r(N.ap.alt), vs: N.ap.vs === null ? null : r(N.ap.vs) },
      crht: N.ap.crht === null ? null : r(N.ap.crht),
    },
    go: N.go && { ...N.go, name: N.go.name.slice(0, 32), dist: Math.round(N.go.dist) },
    tour: N.tour && { name: N.tour.name, r: Math.round(N.tour.r), facing: N.tour.facing, dist: Math.round(N.tour.dist) },
    to: (N.to ?? []).slice(0, 12).map(place),
    ...{ guard: N.guard, shield: N.shield, fall: N.fall || "" },
    line: L && {
      ...{ from: L.from, kind: L.kind, length: r(L.length), asked: r(L.asked), r: L.r.map((x) => r(x)) },
      ...{ pull: Math.round(L.pull), lean: r(L.lean), down: L.down },
    },
    lying: N.lying.slice(0, 6).map(place),
    ...{ search: N.search, doors: r(N.doors[2] ?? 0, 2), armed: N.armed, floats: r(N.floats, 2) },
    task: X && {
      ...{ id: X.id, step: X.step, steps: X.steps, state: X.state, time: Math.round(X.time) },
      // (in both languages: the console's may not be the pilot's)
      title: c.heliTask!.task.title,
      say: c.heliTask!.task.steps[c.heliTask!.run.step]?.say ?? { fr: "", en: "" },
      ...{ dist: X.dist === null ? null : Math.round(X.dist), person: X.person ?? "", marks: X.marks },
    },
    sys: {
      ...{ n1: cut(S.n1).map((x) => r(x)), tot: cut(S.tot).map(Math.round), oilT: cut(S.oilT).map(Math.round) },
      ...{ oilP: cut(S.oilP).map((x) => r(x)), flow: cut(S.flow).map(Math.round), mgbT: Math.round(S.mgb.t), mgbP: r(S.mgb.p) },
      ...{ hyd: S.hyd.map(Math.round), battery: r(S.battery, 2), volts: r(S.volts.battery), gen: cut(S.volts.gen).map((x) => r(x)) },
      ...{ amps: cut(S.amps).map(Math.round), bus: S.volts.bus.map((x) => r(x)), supply: cut(S.supply).map((x) => r(x)) },
      ...{ fire: cut(S.fire), emer: cut(S.emer), bottles: S.bottles, lamps: LAMPS.filter((k) => lit[k]) },
      failed: Object.entries(S.failed).flatMap(([k, on]) => (on ? [k] : [])),
    },
  };
}

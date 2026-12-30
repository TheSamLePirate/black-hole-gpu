// The flight computer alone on the maps' bench (`?page=fc`): an orbit about the Earth and a station, made up; nothing flown.
import { FlightComputer, type FcHost } from "../../src/ui/fc/computer";
import { Tablet } from "../../src/ui/tablet";
import { GameLog } from "../../src/game/log";
import { propagate, type V3 } from "../../src/fc/kepler";
import { recorder } from "../../src/game/recorder";
import { SystemsPage } from "../../src/ui/systemspage";

const mu = 3.986004418e14,
  R = 6_378_137;
const start = { r: [R + 408e3, 0, 0] as V3, v: [120, 7050, 3150] as V3 };
const station = { r: [-3.1e6, 5.6e6, 2.55e6] as V3, v: [-6700, -3350, -1500] as V3 };
export function flightComputer(root: HTMLElement, q: URLSearchParams) {
  const t0 = performance.now();
  let plan: { burns: never[]; note: string; executing: boolean } | null = null;
  const now = () => (performance.now() - t0) / 1000;
  const host = {
    shut: () => null,
    context: () => {
      if (q.get("kerr")) return null;
      const s = propagate(mu, start.r, start.v, now()),
        g = propagate(mu, station.r, station.v, now());
      return {
        ctx: { mu, R, r: s.r, v: s.v, pole: [0, 0, 1], target: { name: "ISS", r: g.r, v: g.v } },
        body: "earth",
        bodyName: "Terre",
        targetName: "ISS",
        universe: "ours",
      };
    },
    kerr: () => (q.get("kerr") ? { r: 14, target: "miller" } : null),
    kerrInfo: () =>
      q.get("kerr")
        ? {
            o: {
              rNow: 14,
              rp: 8,
              ra: 22,
              tPe: 1e4 + 90,
              tAp: 1e4 + 330,
              Tr: 480,
              T: 380,
              advance: 1.1,
              inc: 0.2,
              prograde: true,
              tNodes: [1e4 + 40, 1e4 + 230],
              fate: "bound",
            },
            t: 1e4 + now() / 492,
            Msec: 492,
            Mm: 1.476e11,
            a: 0.9,
          }
        : null,
    lowThrust: () => false,
    preview: () => {},
    setPlan: (burns: never[], note: string) => ((plan = { burns, note, executing: false }), null),
    execute: () => null,
    clear: () => (plan = null),
    plan: () => plan,
    budget: () => ({ dv: 4200, accel: 14 }),
    sites: () => [],
    site: () => null,
    siteTrack: () => null,
    missionTargets: () => ({
      universe: "ours",
      here: "earth",
      list: [
        { id: "moon", name: "Lune", group: "Terre", far: "384 400 km" },
        { id: "mars", name: "Mars", group: "Planètes", far: "0,9 ua" },
      ],
    }),
    target: () => "iss",
    engage: () => null,
    disengage: () => {},
    autoState: (a: string) => ({ on: q.get("on") === a, why: a === "land" ? "En orbite" : "" }),
    launch: () => null,
    launchGoal: () => ({ altKm: 200, incDeg: null }),
    say: () => {},
  } as unknown as FcHost;
  const fc = new FlightComputer(host);
  root.append(fc.root);
  const log = new GameLog();
  for (const [kind, text] of [
    ["phase", "Orbite atteinte : 408 km"],
    ["note", "Cible : ISS"],
    ["warn", "Batterie sous 25 %"],
    ["phase", "Plan : Hohmann vers 1028 km"],
  ] as const)
    log.add(kind as never, text, 100);
  for (let k = 0; k < 400; k++)
    recorder.push({
      t: k * 2,
      alt: 408e3 + 9e3 * Math.sin(k / 40),
      speed: 7700 - 20 * Math.sin(k / 40),
      vz: 9 * Math.cos(k / 40),
      g: 0.02,
      q: 0,
      mach: 0,
      heat: 0,
      throttle: 0,
      dv: 0,
      fuel: 0.8,
    });
  const sys = new SystemsPage({
    info: () =>
      ({
        ...{ vessel: "ranger", battery: 34, batteryKWh: 160, balanceKW: -1.8, o2Kg: 40, o2Hours: 212, scrubDays: 19, crew: 4 },
        ...{ failures: [{ kind: "o2Leak", fixing: false, at: 0 }], engine: 1, rcs: 1, short: null },
      }) as never,
    fix: () => "",
    toast: () => {},
  });
  const tablet = new Tablet(fc.panel, {
    ship: () => ({ el: document.createElement("div"), live() {} }),
    systems: () => ({ el: sys.el, live: () => sys.live() }),
    camera: { embed() {} },
    sky: { embed() {} },
    log,
    dateOf: () => "14:02:11",
    approach: () => null,
  } as never);
  tablet.setVisible(true);
  if (q.get("tab")) tablet.setPage(q.get("tab") as never);
  setInterval(() => tablet.tick(performance.now()), 100);
  fc.show(true);
  setInterval(() => fc.update(), 100);
  Object.assign(window, { fc });
}

// The flight computer alone on the maps' bench (`?page=fc`): an orbit about the Earth and a station, made up; nothing flown.
import { FlightComputer, type FcHost } from "../../src/ui/fc/computer";
import { Tablet } from "../../src/ui/tablet";
import { GameLog } from "../../src/game/log";
import { propagate, type V3 } from "../../src/fc/kepler";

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
    kerr: () => null,
    kerrInfo: () => null,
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
  new Tablet(fc.panel, {
    ship: () => ({ el: document.createElement("div"), live() {} }),
    camera: { embed() {} },
    sky: { embed() {} },
    log,
    dateOf: () => "",
    approach: () => null,
  } as never);
  fc.show(true);
  setInterval(() => fc.update(), 100);
  Object.assign(window, { fc });
}

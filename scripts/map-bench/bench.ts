// The maps' bench page (scripts/map-bench/shoot.ts): the tactical map alone, on fixture data, without the game — no WebGPU, no flight.
import { JetMap, type JetMapData } from "../../src/ui/jetmap";
import { DEFAULTS } from "./fixture";
import { ChartPlan } from "../../src/ui/chart/plan";
import { ChartWeather } from "../../src/ui/chart/weather";
import { flightComputer } from "./fc";
import { fixture } from "./fixture";

const q = new URLSearchParams(location.search);
const s = { ...DEFAULTS, units: q.get("units") ?? "metric" } as never;
const full = !!q.get("full");
const wrap = document.getElementById("wrap")!;
const root = document.createElement("div");
root.className = `fl-root${q.get("full") ? " mapview" : ""}${q.get("page") === "fc" ? "" : " tab-off"}`;
const right = document.createElement("div");
right.className = "fl-right fl-panel";
const body = document.createElement("div");
body.className = "fl-body fl-mapbody tac";
const m = new JetMap(s);
body.append(m.stage);
right.append(body);
root.append(right);
wrap.append(root);
if (q.get("w")) right.style.setProperty("--map-w", `${q.get("w")}px`);
if (q.get("h")) right.style.setProperty("--map-h", `${q.get("h")}px`);
if (q.get("base")) m.setBase(q.get("base") as never);
if (q.get("prof")) (s as { approachProfile: boolean }).approachProfile = true;
if (q.get("range")) m.range = Number(q.get("range"));
m.northUp = q.get("north") === "1";
const d: JetMapData = fixture(q.get("at") ?? "alps");
// (the plan beside, on a made-up flight; the drawn weather)
const mission = q.get("mission")
  ? {
      run: {
        spec: {
          id: "x",
          title: "Frappe sur la Corse",
          objectives: [
            { id: "a", text: "Décoller du Ford" },
            { id: "b", text: "Détruire la batterie SA-6" },
            { id: "c", text: "Revenir apponter" },
          ],
        },
        state: { a: "done", b: "active", c: "waiting" },
      },
    }
  : null;
m.setPlan(
  new ChartPlan({
    camera: {
      s,
      followsOther: null,
      nav: {
        route: { wps: d.route, cruiseAlt: 9000, cruiseSpd: 240, reserveKg: 900 },
        on: { l: !!q.get("nav"), v: false },
        last: { l: { active: 1 } },
        lnav: null,
      },
      geoNow: () => ({ lat: d.lat, lon: d.lon, alt: d.alt, gs: d.gs, track: d.hdg, vs: 0 }),
      mission,
      routeBingo: () => 2100,
      routeChanged() {},
    } as never,
    toast: () => {},
    show: (la, lo) => m.goTo(la, lo),
  }),
);
Object.assign(s, { weather: "random", wind: 1 });
m.weather = new ChartWeather(s, { days: () => Number(q.get("days") ?? 9500.4), real: () => null, at: () => null, mosaic: () => null });
if (q.get("wx")) m.setLayer("weather", true);
if (q.get("sel")) m.plan!.sel = Number(q.get("sel"));
Object.assign(window, { map: m, data: d });
const tick = () => (m.draw(d), setTimeout(tick, 100));
tick();
if (q.get("page") === "fc") {
  root.dataset.density = "0";
  body.classList.remove("tac");
  flightComputer(root, q);
}

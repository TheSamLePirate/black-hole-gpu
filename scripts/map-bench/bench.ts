// The maps' bench page (scripts/map-bench/shoot.ts): the tactical map alone, on fixture data, without the game — no WebGPU, no flight.
import { JetMap, type JetMapData } from "../../src/ui/jetmap";
import { DEFAULTS } from "./fixture";
import { flightComputer } from "./fc";
import { fixture } from "./fixture";

const q = new URLSearchParams(location.search);
const s = { ...DEFAULTS, units: q.get("units") ?? "metric" } as never;
const full = !!q.get("full");
const wrap = document.getElementById("wrap")!;
const root = document.createElement("div");
root.className = `fl-root${q.get("full") ? " mapview" : ""}`;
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
Object.assign(window, { map: m, data: d });
const tick = () => (m.draw(d), setTimeout(tick, 100));
tick();
if (q.get("page") === "fc") {
  root.dataset.density = "0";
  body.classList.remove("tac");
  flightComputer(root, q);
}

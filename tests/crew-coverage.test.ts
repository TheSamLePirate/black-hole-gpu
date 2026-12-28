// Every craft has its console (docs/PLAN-CREW-TOUS-APPAREILS.md — Sam, 28 Dec 2026: « tout Crew a bien toutes les fonctionnalités pour tous
// les appareils, tous les modes de vol »): the table craft by craft, its panels its own, its orders' families, its failures' checklists —
// and what its real controller tells the console, flown here with no page: right figures, right alerts, no other craft's words.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { alertsShown } from "../src/crew/alerts";
import { CHECKLISTS_EN, CHECKLISTS_FR } from "../src/crew/checklists";
import { part as heliPart } from "../src/crew/craft/heli";
import { PARTS } from "../src/crew/craft/index";
import { CRAFT_CONSOLES, consoleOf, type CrewProfile } from "../src/crew/craft-table";
import { Pen } from "../src/crew/draw/kit";
import { drawHover } from "../src/crew/draw/hover";
import { drawPfd } from "../src/crew/draw/pfd";
import { type Scene, targets } from "../src/crew/draw/scene";
import { drawSystems } from "../src/crew/draw/systems";
import { type CrewLang, setLang } from "../src/crew/lang";
import { type PanelKind, panelOf } from "../src/crew/panel";
import { craftTiles, craftViews, type CrewView, profileOf } from "../src/crew/profile";
import { tileValue } from "../src/crew/tile-value";
import { droneApi } from "../src/drone/api";
import { ourGroundPose } from "../src/game/place";
import { rangerStatus } from "../src/game/status";
import { CHECKLISTS } from "../src/game/systems";
import { heliApi } from "../src/heli/api";
import { FAIL_IDS } from "../src/heli/systems";
import { FAILED } from "../src/crew/draw/heli";
import { FAMILIES, readCrewCmd, SYS_NAMES } from "../src/net/crewcmd";
import { type InstrumentSnapshot, readInstruments } from "../src/net/instruments";
import { setGroundRelief } from "../src/system/our-surface";
import { crewSnapshot, fitSnapshot } from "../src/ui/crew-feed";
import { unitsOf } from "../src/ui/unitsys";
import { isAircraft, isDroneCraft, isHeli, VESSELS, type VesselId } from "../src/vessels";
import { launched } from "./helpers/climb";
import { flight, resetFlights, type Run } from "./helpers/flight";
import { shuttleByHubble } from "./helpers/hubble";

setDefaultTimeout(60_000);
const IDS = Object.keys(VESSELS) as VesselId[];
const EDW = { lat: 34.905, lon: -117.884 };
/** Edwards' ground here, over the ellipsoid [m] */
const GROUND = 702;
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
  setLang("en");
});

/** what the crew's console receives of a flight: made, fitted, sent as JSON, read back */
function sent(c: Run["c"]): InstrumentSnapshot {
  const info = c.flightInfo();
  const st = rangerStatus(c.s, c, info, c.nowTime());
  const raw = JSON.stringify(fitSnapshot(crewSnapshot(c, info, st, c.nowTime(), true)).data);
  expect(raw.length).toBeLessThan(16_384);
  return readInstruments(JSON.parse(raw))!;
}
function atEdwards(craft: "f35" | "a320") {
  resetFlights();
  setGroundRelief("earth", () => GROUND);
  const run = flight(ourGroundPose("earth", EDW.lat, EDW.lon, 0), false, craft);
  run.fly(0.3);
  return run;
}

/** the words a display writes, in a language */
function words(s: InstrumentSnapshot, l: CrewLang, draw: (p: Pen, r: { x: number; y: number; w: number; h: number }, sc: Scene) => void) {
  setLang(l);
  const out: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => {
      if (k === "fillText") return (x: string) => out.push(x);
      if (k === "measureText") return (x: string) => ({ width: x.length * 7 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
      return k in t ? t[k as string] : () => {};
    },
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  const part = profileOf(s) === "heli" ? heliPart : null;
  const own = { snapshot: s, metrics: s.metrics, geo: s.geo, kind: s.craft?.id ?? "", age: 0, sample: { frame: 0 } };
  const sc = {
    ...{ own, crafts: [], snap: s, s: targets(own as never), u: unitsOf("metric"), history: [], contacts: [] },
    ...{ trails: 0, zones: [], now: 0, stale: false, part },
  } as unknown as Scene;
  draw(new Pen(ctx as never), { x: 0, y: 0, w: 1100, h: 1400 }, sc);
  return out;
}

test("each craft its line: its kind's console, its views once each, its tiles", () => {
  const kind = (id: VesselId): CrewProfile => (isAircraft(id) ? "jet" : isHeli(id) ? "heli" : isDroneCraft(id) ? "drone" : "space");
  for (const id of IDS) {
    const C = consoleOf(id);
    expect(C?.profile).toBe(kind(id));
    expect(new Set(C!.views).size).toBe(C!.views.length);
    expect(C!.tiles.length).toBeGreaterThanOrEqual(6);
    for (const v of ["school", "globe", "telemetry", "command", "obc"] as const) expect(C!.views).toContain(v);
  }
  expect(Object.keys(CRAFT_CONSOLES).sort()).toEqual([...IDS].sort());
  // (the witness: a craft the table does not know has no line, and falls back on its kind's)
  expect(consoleOf("x-wing")).toBeNull();
  expect(consoleOf("constructor")).toBeNull();
  expect(profileOf({ craft: { id: "x-wing", kind: "heli", name: "X", lands: true, ring: false } })).toBe("heli");
});

/** the panels that are a kind of craft's own */
const OWN: Record<CrewProfile, PanelKind[]> = {
  jet: ["jet", "a320", "jsys", "arms"],
  space: ["space", "jet", "craft"],
  heli: ["craft"],
  drone: ["craft"],
  foot: ["craft"],
};
/** a panel under a view that is another craft's */
const foreign = (panel: typeof panelOf, s: InstrumentSnapshot) => {
  const p = profileOf(s);
  return craftViews(p, s.craft).filter((v: CrewView) => {
    const k = panel(p, v, s);
    // (« craft »: the part's own, under the views its line gives it and no other)
    if (v === "school") return k !== "craft";
    if (k === "craft") return !consoleOf(s.craft?.id)?.own?.includes(v);
    return k !== null && !(OWN[p].includes(k) && !(k === "jet" && p === "space" && s.craft?.id !== "ranger"));
  });
};
test("a view that is a craft's own part has that part to draw it", async () => {
  // (the views main.ts's switch does not draw: craft/)
  const parted: CrewView[] = ["hover", "launch", "entry", "arm"];
  for (const v of parted) expect(IDS.some((id) => CRAFT_CONSOLES[id].views.includes(v))).toBe(true);
  for (const id of IDS) {
    const c = CRAFT_CONSOLES[id];
    const part = c.part ? (await PARTS[c.part]()).part : null;
    for (const v of c.views.filter((x) => parted.includes(x))) expect(part?.views?.[v]).toBeFunction();
    // (a view said to have the part's own panel: the part has one there; it is one of the craft's views)
    for (const v of c.own ?? []) {
      expect(c.views).toContain(v);
      expect(part?.panel?.({ snap: () => null } as never, v)).toBeTruthy();
    }
  }
});
/** the console before 28 Dec 2026: anything that is not a spacecraft alone is an aeroplane */
const before: typeof panelOf = (_p, _v, s) => (s?.caps?.fam.includes("space") && !s.caps.fam.includes("jet") ? "space" : "jet");

test("the thirteen failures: each its checklist both ways, its name, its acts taken by the schema", () => {
  const kinds = Object.keys(CHECKLISTS).sort();
  expect(kinds).toHaveLength(13);
  for (const list of [CHECKLISTS_FR, CHECKLISTS_EN, SYS_NAMES]) expect(Object.keys(list).sort()).toEqual(kinds);
  const ask = (kind: string) => readCrewCmd({ v: 1, id: "a", to: 0, act: "sys.fix", args: { kind } }).ok;
  for (const k of kinds) {
    expect(ask(k)).toBe(true);
    expect(readCrewCmd({ v: 1, id: "a", to: 0, act: "sys.step", args: { kind: k, step: 0, on: true } }).ok).toBe(true);
  }
  expect(ask("warpCore")).toBe(false);
  expect(Object.keys(FAILED).sort()).toEqual([...FAIL_IDS].sort());
});

for (const k of ["h145", "ec130"] as const)
  test(`the ${k}: at rest no aeroplane's alarm; flown at 45 m/s its own figures, not the free fall's; an engine out said both ways`, () => {
    const { c, fly } = atEdwards("f35");
    const api = heliApi(c);
    api.fly(k);
    fly(1);
    const g = sent(c);
    expect(profileOf(g)).toBe("heli");
    expect(g.caps?.fam).toEqual(["nav", "heli", "game"]);
    expect(g.warn).toEqual([]);
    expect(alertsShown(g).filter((a) => a.red)).toEqual([]);
    expect(foreign(panelOf, g)).toEqual([]);
    expect(foreign(before, g).length).toBeGreaterThan(0);
    // (no orbit, no burn: nothing of a spacecraft's)
    for (const b of ["orbit", "budget", "desc", "bodies", "traj", "next", "target"] as const) expect(g[b] ?? null).toBeNull();
    api.air({ ...EDW, h: 1000, hdg: 90, speed: 45 });
    fly(2);
    const s = sent(c);
    const N = c.heliNow()!;
    expect(s.metrics.speed!).toBeCloseTo(N.air, 0);
    expect(s.metrics.speed!).toBeLessThan(60);
    expect(s.metrics.alt!).toBeCloseTo(c.geoNow()!.alt, 0);
    for (const b of ["orbit", "next", "traj", "budget", "desc"] as const) expect(s[b] ?? null).toBeNull();
    // (its path ahead: level, as it flies)
    expect(s.ahead!.length).toBeGreaterThan(5);
    expect(Math.abs(s.ahead!.at(-1)!.h! - s.metrics.alt!)).toBeLessThan(400);
    expect(s.heli!.fuelKg).toBeCloseTo(N.fuel, 0);
    expect(s.heli!.torque).toHaveLength(k === "h145" ? 2 : 1);
    // (its tiles all told, in both languages)
    for (const t of craftTiles("heli", s.craft)) {
      const own = { snapshot: s, metrics: s.metrics, geo: s.geo, age: 0 };
      expect(tileValue(t, own as never, unitsOf("metric"), "").text).not.toBe("—");
    }
    for (const l of ["fr", "en"] as const)
      for (const d of [drawSystems, drawPfd]) {
        const w = words(s, l, d).join("|");
        expect(w).not.toMatch(/undefined|NaN|F135|TRAIN|GEAR (UP|DOWN)|STOVL|LNAV|A\/THR/);
        expect(w).toContain(l === "fr" ? "VIT" : "SPD");
      }
    expect(words(s, "fr", drawHover).join("|")).toMatch(/DÉRIVE AU SOL.*SOUS L’APPAREIL.*HAUTEUR/);
    expect(words(s, "en", drawHover).join("|")).not.toMatch(/undefined|NaN|DÉRIVE/);
    expect(words(s, "fr", drawSystems)).toContain("COUPLE");
    expect(words(s, "en", drawSystems)).toContain("TORQUE");
    for (const id of k === "h145" ? (["engine1", "engine2"] as const) : (["engine1"] as const)) api.fail(id);
    fly(2);
    const f = sent(c);
    const red = f.alerts!.filter((a) => a.lv === "warning");
    expect(red.length).toBeGreaterThan(0);
    // (each said in both languages: not twice the same words)
    for (const a of red) expect(a.fr).not.toBe(a.en);
  });

test("a drone: its pack, its mode, its home — no orbit, no aeroplane's panel", () => {
  const { c, fly } = atEdwards("f35");
  droneApi(c).fly();
  fly(4);
  const s = sent(c);
  expect(profileOf(s)).toBe("drone");
  expect(s.caps?.fam).toEqual(["drone", "game"]);
  expect(s.warn).toEqual([]);
  expect(s.metrics.speed!).toBeLessThan(1);
  expect(s.metrics.fuel).toBeUndefined();
  expect(foreign(panelOf, s)).toEqual([]);
  expect(foreign(before, s).length).toBeGreaterThan(0);
  const w = words(s, "fr", drawSystems).join("|");
  expect(w).toContain("DÉSARMÉ");
  expect(w).not.toMatch(/undefined|NaN|TRAIN|MOTEUR/);
});

test("an aeroplane on the ground: its own console, its autopilot's family open", () => {
  for (const id of ["f35", "a320"] as const) {
    const s = sent(atEdwards(id).c);
    expect(profileOf(s)).toBe("jet");
    expect(s.caps?.fam).toContain("jet");
    expect(s.caps?.fam).not.toContain("space");
    expect(foreign(panelOf, s)).toEqual([]);
    expect(panelOf("jet", "pfd", s)).toBe(id === "a320" ? "a320" : "jet");
    expect(panelOf("jet", "schematic", s)).toBe("jsys");
    expect(panelOf("jet", "radar", s)).toBe(id === "f35" ? "arms" : null);
  }
});

test("a Ranger at rest at Edwards: its own computer, no ground speed of the free fall's", () => {
  resetFlights();
  setGroundRelief("earth", () => GROUND);
  const run = flight(ourGroundPose("earth", EDW.lat, EDW.lon, 0), false, "ranger");
  run.fly(0.3);
  const s = sent(run.c);
  expect(profileOf(s)).toBe("space");
  expect(s.caps?.fam).toContain("space");
  expect(s.desc!.vh).toBeLessThan(1);
  expect(foreign(panelOf, s)).toEqual([]);
});

test("the Shuttle: under Hubble, on its pad, climbing on its boosters — never the F-35's panel, never told to pull up", async () => {
  const H = shuttleByHubble();
  for (let i = 0; i < 10; i++) H.step(1 / 30);
  const L = launched();
  const pad = sent(L.c);
  expect(await L.at(20)).toBe(true);
  for (const s of [pad, sent(L.c)]) {
    expect(profileOf(s)).toBe("space");
    expect(s.caps?.fam).toEqual(["nav", "config", "space", "shuttle", "game"]);
    expect(foreign(panelOf, s)).toEqual([]);
    expect(s.warn).not.toContain("PULL UP");
    expect(s.desc ?? null).toBeNull();
  }
});

test("the families the pilot opens are the schema's, each craft its own", () => {
  const seen = new Set(["nav", "config", "jet", "space", "weapons", "game", "heli", "drone", "shuttle", "a320"]);
  expect(new Set<string>(FAMILIES)).toEqual(seen);
});

test("the panel under each view of each craft, exactly: none missing, none another's", () => {
  // (what stands under every view not named here; "" none)
  const of = (id: string, fam: string[], view: CrewView, fcu = false) => {
    const c = consoleOf(id)!;
    return panelOf(c.profile, view, { craft: { id }, caps: { fam }, ...(fcu ? { fcu: {} } : {}) } as never) ?? "";
  };
  const table: [string, string[], boolean, Partial<Record<CrewView, PanelKind | "">>, PanelKind | ""][] = [
    [
      "f35",
      ["jet", "weapons"],
      false,
      {
        ...{ air: "arms", radar: "arms", schematic: "jsys", school: "craft" },
        ...{ pfd: "jet", dash: "jet", nd: "jet", approach: "jet", guide: "jet" },
      },
      "",
    ],
    [
      "a320",
      ["jet"],
      true,
      { schematic: "jsys", school: "craft", pfd: "a320", dash: "a320", nd: "a320", approach: "a320", guide: "a320" },
      "",
    ],
    ["ranger", ["space"], false, { school: "craft", command: "", obc: "" }, "space"],
    // (on its wings: an aeroplane's holds under its flight's views)
    [
      "ranger",
      ["space", "jet"],
      false,
      { school: "craft", command: "", obc: "", pfd: "jet", nd: "jet", approach: "jet", guide: "jet" },
      "space",
    ],
    ["lander", ["space"], false, { school: "craft", command: "", obc: "" }, "space"],
    ["endurance", ["space"], false, { school: "craft", command: "", obc: "" }, "space"],
    [
      "shuttle",
      ["space"],
      false,
      { school: "craft", command: "", obc: "", launch: "craft", arm: "craft", eecom: "craft", entry: "craft" },
      "space",
    ],
    ...(["h145", "ec130"] as const).map((id): (typeof table)[number] => [
      id,
      ["heli"],
      false,
      { school: "craft", pfd: "craft", hover: "craft", nd: "craft", map: "craft", schematic: "craft", plan: "craft" },
      "",
    ]),
    ["drone", ["drone"], false, { school: "craft", osd: "craft", schematic: "craft", pfd: "craft", map: "craft" }, ""],
  ];
  for (const [id, fam, fcu, named, other] of table)
    for (const view of consoleOf(id)!.views) expect([id, fam, view, of(id, fam, view, fcu)]).toEqual([id, fam, view, named[view] ?? other]);
  // (every craft of the table of consoles is judged here)
  expect(new Set(table.map(([id]) => id))).toEqual(new Set(Object.keys(CRAFT_CONSOLES)));
  expect(panelOf(null, "pfd", null)).toBeNull();
});

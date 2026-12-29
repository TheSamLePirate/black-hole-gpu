// The title's key art (docs/PLAN-AVANT-JEU-AAA.md), made by the game itself: the ways to play, By plane's settings (the aircraft, the
// hours, the weathers), its missions, lessons and challenges where they are flown, the airports offered. Each a scene set up, the
// interface hidden, the world frozen, the image left to converge in the photo mode, 2560 × 1440, its subject in the middle →
// remote-results/keyart/<name>.png; then `python3 scripts/build-title-keyart.py` crops them (the subject to the right of the menu; the
// cards) into assets/title/. The machine's Chrome, headless:
//
//   E2E_HEADED=0 bun scripts/title-keyart.ts [name,name…]        (KEYART_LIST=1: their names)
// FRESH=1: those already there made again; MAX=3: that many, then let the machine go (run again for the rest).
import { existsSync, mkdirSync } from "node:fs";
import { App, stopServer } from "../tests/e2e/lib/app";

const OUT = "remote-results/keyart";
const step = (n: number) => `for (let i = 0; i < ${n}; i++) __bh.step(1 / 30);`;

interface Flight {
  craft?: "f35" | "a320" | "h145" | "ec130";
  lat: number;
  lon: number;
  alt: number;
  hdg: number;
  /** [m/s] */
  spd?: number;
  /** UTC */
  date: string;
  weather?: string;
  clouds?: number;
  wingmen?: number;
  shape?: string;
}
/** an aircraft in the air there, its wingmen in their places, its autopilot holding it */
const fly = (o: Flight) => `
  __bh.settings.vessel = "${o.craft ?? "f35"}"; ${step(8)}
  __bh.game.setDate("${o.date}"); __bh.game.set("weather", "${o.weather ?? "fair"}"); __bh.game.set("earthClouds", ${o.clouds ?? 0.25});
  __bh.settings.wingmen = ${o.wingmen ?? 0}; __bh.settings.formShape = "${o.shape ?? "echelonR"}"; __bh.settings.formSpacing = "tight";
  __bh.game.flyAt(${o.lat}, ${o.lon}, ${o.alt}, ${o.hdg}, ${o.spd ?? (o.craft === "a320" ? 140 : o.craft === "h145" || o.craft === "ec130" ? 45 : 190)});
  { const c = __bh.camera; if (c.jetModes) { if (c.jetModes.alt === null) c.jetToggle("ap"); if (c.jetModes.spd === null) c.jetToggle("athr"); } }
  ${step(90)}`;
/** an aircraft lined up on a runway */
const runway = (craft: string, field: string, date: string, weather = "fair", clouds = 0.3) => `
  __bh.settings.vessel = "${craft}"; ${step(8)} __bh.settings.wingmen = 0;
  __bh.game.setDate("${date}"); __bh.game.set("weather", "${weather}"); __bh.game.set("earthClouds", ${clouds});
  await __bh.sys.approaches("${field}"); __bh.game.lineUp("${field}"); ${step(30)}`;
/** the camera about the craft: yaw (0 behind), pitch, distance [m], the lens [°] */
const around = (yaw: number, pitch: number, dist: number, fov = 40) =>
  `__bh.settings.shipMount = "around"; __bh.settings.fov = ${fov}; Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} });`;

/** the hours' and the weathers' set: along the Riviera, the coast, its towns and the Alps behind */
const COAST = { lat: 43.655, lon: 7.27, alt: 520, hdg: 78 };
const coast = around(214, 5, 27, 44);

const SHOTS: Record<string, [setup: string, camera: string]> = {
  // ---- the aircraft
  "plane-f35": [fly({ lat: 43.76, lon: 6.36, alt: 900, hdg: 250, date: "2026-07-10T17:45:00Z", clouds: 0.3 }), around(218, 5, 26, 40)],
  "plane-a320": [
    fly({ craft: "a320", lat: 43.6, lon: 6.6, alt: 3300, hdg: 280, date: "2026-07-10T18:50:00Z", weather: "cloudy", clouds: 0.6 }),
    around(212, 6, 62, 40),
  ],
  "plane-h145": [
    fly({ craft: "h145", lat: 45.905, lon: 6.92, alt: 320, hdg: 200, date: "2026-07-10T17:20:00Z", clouds: 0.25 }),
    around(215, 5, 22, 40),
  ],
  "plane-ec130": [
    fly({ craft: "ec130", lat: 43.735, lon: 7.44, alt: 260, hdg: 70, date: "2026-07-10T17:40:00Z", clouds: 0.2 }),
    around(215, 6, 20, 42),
  ],
  // ---- the ways to play
  "mode-airport": [runway("a320", "KSFO", "2026-07-11T02:20:00Z"), around(212, 3.5, 48, 40)],
  // (on foot: the massif at sunset, the astronaut some 40 m from the Lander, turned to the Sun)
  "mode-foot": [
    `__bh.game.setDate("2026-07-10T19:05:00Z"); __bh.settings.vessel = "lander"; __bh.settings.wingmen = 0; __bh.game.set("weather", "fair");
     ${step(8)} __bh.game.walk("earth", 45.879, 6.887); ${step(60)}
     const ch = __bh.camera.character;
     const aim = () => { const e = ch.skyAzEl(__bh.ourState("sun", __bh.camera.nowTime()).pos), p = ch.place();
       if (e) ch.yaw += ((((e.az - p.viewDeg) % 360) + 540) % 360 - 180) * Math.PI / 180; };
     aim(); ch.move(1, 0, 10, true); ${step(300)} ch.move(0, 0, 0); ${step(30)} aim(); ch.yaw += 0.18; ch.pitch = 0.06; ch.distance = 6; __bh.settings.fov = 40; ${step(30)}`,
    "",
  ],
  // ---- the hours of a day, the weathers: the same framing off Nice
  ...Object.fromEntries(
    (
      [
        ["dawn", "04:10"],
        ["morning", "06:40"],
        ["noon", "11:30"],
        ["dusk", "19:04"],
        ["night", "20:50"],
      ] as const
    ).map(([h, t]) => [
      `hour-${h}`,
      [fly({ ...COAST, date: `2026-07-${h === "night" ? "28" : "10"}T${t}:00Z`, clouds: 0.25 }), coast] as [string, string],
    ]),
  ),
  ...Object.fromEntries(
    (["fair", "cloudy", "overcast", "rain", "storm", "windy", "fog"] as const).map((w) => [
      `wx-${w}`,
      [fly({ ...COAST, date: "2026-07-10T16:30:00Z", weather: w, clouds: w === "fair" ? 0.12 : 1 }), coast] as [string, string],
    ]),
  ),
  // ---- where the missions, the lessons, the challenges are flown
  "at-alps": [fly({ lat: 45.9, lon: 6.72, alt: 3000, hdg: 100, date: "2026-07-10T05:10:00Z" }), around(28, 6, 26, 46)],
  "at-corsica": [fly({ lat: 42.6, lon: 8.72, alt: 260, hdg: 130, date: "2026-07-10T17:50:00Z", clouds: 0.3 }), around(32, 7, 27, 48)],
  "at-ajaccio": [
    fly({ lat: 41.86, lon: 8.55, alt: 2600, hdg: 70, date: "2026-07-10T06:10:00Z", weather: "cloudy", clouds: 0.5 }),
    around(150, 5, 28, 42),
  ],
  "at-riviera": [fly({ lat: 43.62, lon: 7.16, alt: 900, hdg: 60, date: "2026-07-10T17:20:00Z", wingmen: 1 }), around(28, 9, 38, 48)],
  "at-hyeres": [
    fly({ lat: 42.98, lon: 6.32, alt: 1500, hdg: 290, date: "2026-07-10T06:00:00Z", wingmen: 1, shape: "line" }),
    around(158, 7, 46, 42),
  ],
  "at-sea": [
    fly({ lat: 41.9, lon: 7.4, alt: 70, hdg: 285, date: "2026-07-10T19:05:00Z", wingmen: 1, shape: "echelonL" }),
    around(24, 3, 34, 42),
  ],
  "at-convoy": [fly({ lat: 43.87, lon: 6.5, alt: 500, hdg: 350, date: "2026-07-10T16:50:00Z", wingmen: 1 }), around(30, 13, 34, 48)],
  "at-cuers": [fly({ lat: 43.23, lon: 6.1, alt: 700, hdg: 30, date: "2026-07-10T17:10:00Z" }), around(205, 10, 27, 46)],
  "at-lion": [
    fly({ lat: 42.95, lon: 4.2, alt: 6800, hdg: 180, date: "2026-07-10T18:40:00Z", wingmen: 1, weather: "cloudy", clouds: 0.8 }),
    around(200, 4, 36, 42),
  ],
  "at-salon": [
    fly({ lat: 43.6, lon: 5.05, alt: 420, hdg: 90, date: "2026-07-10T17:00:00Z", wingmen: 3, shape: "diamond" }),
    around(195, 9, 52, 40),
  ],
  "at-rogers": [fly({ lat: 34.9, lon: -117.86, alt: 160, hdg: 40, date: "2026-07-10T01:50:00Z" }), around(214, 5, 26, 42)],
  "at-panamint": [fly({ lat: 36.2, lon: -117.32, alt: 900, hdg: 350, date: "2026-07-10T01:30:00Z" }), around(28, 9, 26, 50)],
  "at-rainbow": [fly({ lat: 36.36, lon: -117.51, alt: 260, hdg: 100, date: "2026-07-10T01:20:00Z" }), around(22, 10, 26, 52)],
  "at-irwin": [fly({ lat: 35.28, lon: -116.62, alt: 280, hdg: 80, date: "2026-07-10T14:10:00Z", wingmen: 1 }), around(208, 7, 34, 44)],
  "at-mach-loop": [
    fly({ lat: 52.72, lon: -3.86, alt: 230, hdg: 215, date: "2026-07-10T18:10:00Z", weather: "cloudy", clouds: 0.5 }),
    around(26, 8, 26, 52),
  ],
  "at-edwards": [fly({ lat: 34.86, lon: -118.05, alt: 420, hdg: 60, spd: 100, date: "2026-07-10T14:00:00Z" }), around(24, 9, 27, 50)],
  "at-edwards-runway": [runway("f35", "Edwards", "2026-07-11T02:10:00Z"), around(212, 5, 26, 40)],
  // (the Gerald R. Ford west of Corsica, the jet on its final to the wires: by day, by night)
  ...Object.fromEntries(
    (
      [
        ["at-carrier", "2026-07-10T17:20:00Z", 0.35],
        ["at-carrier-night", "2026-07-28T20:15:00Z", 0.2],
      ] as const
    ).map(([n, date, clouds]) => [
      n,
      [
        fly({ lat: 42.45, lon: 7.3, alt: 300, hdg: 270, date, clouds }) +
          ` __bh.camera.carrierSpawn("ford", { lat: 42.5, lon: 7.2, heading: 270 }); ${step(20)} __bh.camera.carrierFinal("ford", 700, 72); ${step(20)}`,
        around(-24, 7, 34, 44),
      ] as [string, string],
    ]),
  ),
  "at-sky": [
    fly({ lat: 43.1, lon: 6.7, alt: 3600, hdg: 240, date: "2026-07-10T17:55:00Z", weather: "cloudy", clouds: 0.9 }),
    around(205, -12, 24, 44),
  ],
  // ---- the airports offered, an A320 on the runway at a time of its own day
  ...Object.fromEntries(
    (
      [
        ["KLAX", "2026-07-11T02:25:00Z"],
        ["KJFK", "2026-07-10T10:05:00Z"],
        ["KATL", "2026-07-11T00:10:00Z"],
        ["KSFO", "2026-07-11T02:50:00Z"],
        ["EGLL", "2026-07-10T19:35:00Z"],
        ["LFPG", "2026-07-10T04:40:00Z"],
        ["ELLX", "2026-07-10T18:40:00Z"],
        ["EDDF", "2026-07-10T18:20:00Z"],
        ["EHAM", "2026-07-10T04:20:00Z"],
        ["OMDB", "2026-07-10T14:40:00Z"],
        ["RJTT", "2026-07-10T09:20:00Z"],
        ["VHHH", "2026-07-10T10:20:00Z"],
        ["YSSY", "2026-07-10T21:30:00Z"],
      ] as const
    ).map(([c, date], i) => [`field-${c}`, [runway("a320", c, date), around(i % 2 ? 214 : 146, 3.5, 50, 42)] as [string, string]]),
  ),
};

if (process.env.KEYART_LIST) {
  console.log(Object.keys(SHOTS).join("\n"));
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });
const names = (process.argv[2]?.split(",") ?? Object.keys(SHOTS))
  .filter((n) => process.env.FRESH || !existsSync(`${OUT}/${n}.png`))
  .slice(0, Number(process.env.MAX ?? 999));

const HIDE = `(() => { __bh.settings.showFps = false; __bh.settings.subtitles = false; document.body.classList.add("hide-ui", "benching");
  if (!document.querySelector("#keyart-hide")) { const c = document.createElement("style"); c.id = "keyart-hide"; c.textContent = "body > :not(#view) { visibility: hidden !important }"; document.head.append(c); }
  return 1; })()`;
/** the tiles, the scenery, the kernels in, calm 3 s — at most ms */
const READY = (ms: number) => `(async () => { const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
  const t0 = performance.now(); let calm = 0;
  while (performance.now() - t0 < ${ms}) { const sc = r.earthScenery?.stats?.();
    const ok = r.earthTiles.pending === 0 && r.compilingNow.length === 0 && !!r.variantReady && !(sc && (sc.pending || sc.status === "loading"));
    calm = ok ? calm || performance.now() : 0; if (calm && performance.now() - calm > 3000) break; __bh.touch(); await frame(); }
  return Math.round((performance.now() - t0) / 1000); })()`;

const boot = async () => {
  const app = await App.boot({ width: 2560, height: 1440, lang: "fr", hash: "scene=game:artemis", tiles: true, telemetry: false });
  await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, f35AutoProtect: true, f35Invulnerable: true,
    dynamicResolution: false, earthPipeline: "raster", earthScenery: "high", detailReach: "veryFar", earthSceneryShadows: true,
    earthSurface: "satellite", exposure: 0.45, showLicenses: false, showLoading: false }); __bh.game.quality("realtime"); return 1; })()`);
  return app;
};
let app = await boot();
for (const [k, name] of names.entries()) {
  const shot = SHOTS[name];
  if (!shot) {
    console.log(`  ${name}: no such picture`);
    continue;
  }
  const t0 = performance.now();
  try {
    await app.js(`(async () => { if (__bh.mode.get() === "photo") __bh.mode.set("ship"); document.body.classList.remove("hide-ui", "benching");
      document.querySelector("#keyart-hide")?.remove(); __bh.freeze(true); __bh.settings.animate = true; ${shot[0]} return 1; })()`);
    const waited = await app.js<number>(READY(150_000));
    await app.js(`(() => { for (let i = 0; i < 60; i++) { ${shot[1]} __bh.step(1 / 30); } return 1; })()`);
    await app.js(`(() => { __bh.mode.set("photo"); return 1; })()`);
    await app.js(HIDE);
    await app.js(READY(60_000));
    const phase = await app.js<string>(`(async () => { const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
      const t0 = performance.now(); while (performance.now() - t0 < 30000 && r.lastPhase !== "converged") await frame();
      for (let i = 0; i < 20; i++) await frame(); return r.lastPhase; })()`);
    await app.snap(`${OUT}/${name}.png`);
    console.log(`  ${k + 1}/${names.length} ${name}: ${Math.round((performance.now() - t0) / 1000)} s (ready in ${waited} s, ${phase})`);
  } catch (e) {
    console.log(`  ${k + 1}/${names.length} ${name}: FAILED ${String(e).slice(0, 300)}`);
    app.close();
    app = await boot();
  }
}
app.close();
stopServer();
process.exit(0);

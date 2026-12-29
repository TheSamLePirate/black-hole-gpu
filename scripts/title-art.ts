// The title's pictures (PLAN-TITRE-AAA E3), made by the game itself: the four ways to play — an astronaut on the
// Moon's limb with the full Earth low, the F-35B over the Alps at sunset, the Ranger in low Earth orbit, Gargantua's
// close pass — and the hangar's turntables (each craft seen from 36 sides, the sky black). A headless Chrome on the
// dev server (`bun run dev` first; E2E_URL for another): "preview" takes the live view (quick, to frame), "final"
// the offline render, converged (__bh.render → snapshots/). Then `python3 scripts/build-title-art.py` makes
// assets/title/ from them.
//
//   bun scripts/title-art.ts [preview|final] [foot,plane,drone,ship,free,turn-ranger,turn-lander,turn-endurance]
// (drone: the raster's live image — its own server: E2E_URL= bun scripts/title-art.ts final drone)
import { App, stopServer } from "../tests/e2e/lib/app";

process.env.E2E_URL ??= "http://localhost:3000/";
const mode = process.argv[2] === "final" ? "final" : "preview";
const only = (process.argv[3] ?? "foot,plane,ship,free").split(",");
// (ART_W, ART_H: another size — the drone's page, 2560 × 1440, 29 Dec 2026)
const W = Number(process.env.ART_W ?? 1600),
  H = Number(process.env.ART_H ?? 1200);

interface Shot {
  name: string;
  /** set-up run in the page (the game frozen: __bh.step moves it) */
  js: string;
  /** a preset rendered instead of the view as set up */
  preset?: string;
  /** settings for the render */
  patch?: Record<string, unknown>;
  /** the live view, converged (the offline render takes its camera from the settings, not the walk's) */
  live?: boolean;
  spp?: number;
}

/** the frames stepped, the view settled */
const STEP = (n: number) => `for (let i = 0; i < ${n}; i++) __bh.step(1 / 30);`;
/** the camera about the craft flown, at yaw / pitch [°] and dist [m] */
const AROUND = (yaw: number, pitch: number, dist: number) => `
  __bh.settings.shipMount = "around";
  for (let i = 0; i < 60; i++) { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); __bh.step(1 / 30); }`;

const SHOTS: Record<string, Shot> = {
  // on the Moon's eastern limb 1.8 days after a new Moon: the Earth nearly full and low in the west, the Sun just
  // risen in the east, behind the camera
  foot: {
    name: "title-foot",
    js: `
      __bh.game.setDate("2026-08-14T12:00:00Z");
      __bh.settings.vessel = "lander";
      ${STEP(5)}
      __bh.game.walk("moon", 0.4, 87.5);
      ${STEP(60)}
      const ch = __bh.camera.character;
      const aim = () => {
        const t = __bh.camera.nowTime();
        const e = ch.skyAzEl(__bh.ourState("earth", t).pos);
        const p = ch.place();
        ch.yaw += ((((e.az - p.viewDeg) % 360) + 540) % 360 - 180) * Math.PI / 180;
        return e;
      };
      aim();
      // (away from the Lander, towards the Earth: ~40 m running — the camera behind then clear of the craft)
      ch.move(1, 0, 10, true);
      ${STEP(300)}
      ch.move(0, 0, 0);
      ${STEP(30)}
      const e = aim();
      ch.yaw += Number(${JSON.stringify(process.env.FOOT_YAW ?? "0")}) * Math.PI / 180;
      ch.pitch = Number(${JSON.stringify(process.env.FOOT_PITCH ?? "0.03")});
      ch.distance = Number(${JSON.stringify(process.env.FOOT_DIST ?? "7")});
      ${STEP(30)}
      const sun = ch.skyAzEl(__bh.ourState("sun", __bh.camera.nowTime()).pos);
      window.__artNote = "Earth az " + e.az.toFixed(0) + "° el " + e.el.toFixed(1) + "°, Sun az " + sun.az.toFixed(0) + "° el " + sun.el.toFixed(1) + "°";`,
    patch: { fov: Number(process.env.FOOT_FOV ?? 28) },
    live: true,
  },
  // over the Alps at sunset, a quarter view of the F-35B, the range behind
  plane: {
    name: "title-plane",
    js: `
      __bh.game.setDate("2026-06-21T18:55:00Z");
      __bh.settings.vessel = "f35";
      ${STEP(5)}
      __bh.game.flyAt(45.9, 7.05, 3200, 250, 230);
      ${STEP(10)}
      ${AROUND(Number(process.env.PLANE_YAW ?? 240), Number(process.env.PLANE_PITCH ?? 8), 17)}`,
    patch: { fov: 42 },
  },
  // (DS14 — Sam, 11 Dec 2026: « drone in front, the Eiffel Tower and the city skyline in the back, sunset, clouds ») the 5″ FPV
  // drone held in ALT HOLD over the Champ-de-Mars's trees, 350 m south-east of the tower, its nose to the camera; the Sun setting
  // behind the tower (21 June, 19:35 UTC: some 4° up, to the west-north-west), a cloudy sky; the tower the GIS's example (its real
  // lattice, not the BD TOPO's blocks), La Défense's towers on the skyline behind it. The raster's own image (live): the drone flown
  // by a pad simulated in the page as tests/e2e/drone-pad does — A arms, RB its ALT HOLD, the trigger lifts it to DRONE_H m and
  // its middle holds it —, then the world frozen and the camera before it, a little below (DRONE_YAW, DRONE_PITCH, DRONE_DIST)
  drone: {
    name: "title-drone",
    js: `
      __bh.freeze(false);
      __bh.game.setDate(${JSON.stringify(process.env.DRONE_DATE ?? "2026-06-21T19:35:00Z")});
      Object.assign(__bh.settings, { earthPipeline: "raster", vessel: "f35", dof: false, motionBlur: 0, dronePreset: "fpv5-freestyle",
        showLicenses: false, showLoading: false, weather: ${JSON.stringify(process.env.DRONE_WX ?? "cloudy")}, wind: 0, damage: false,
        droneStickMode: "2", droneThrottle: "trigger", droneMap: false });
      __bh.gis.flight(true);
      // (the tower alone of the GIS's defaults: the world's cranes left out — one stood before the tower, a blue pole)
      for (const x of __bh.gis.sources()) if (x.title !== "Tour Eiffel") __bh.gis.remove(x.id);
      const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true,
        mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
      const btn = (i, on) => { const b = pad.buttons[i]; b.value = on ? 1 : 0; b.pressed = !!on; b.touched = !!on; pad.timestamp = performance.now(); };
      const trig = (v) => { const b = pad.buttons[7]; b.value = v; b.pressed = v > 0.05; pad.timestamp = performance.now(); };
      navigator.getGamepads = () => [pad];
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const tap = async (i) => { btn(i, true); await wait(250); btn(i, false); await wait(250); };
      const AT = { lat: 48.8558, lon: 2.2988, hdg: 134 };
      __bh.game.flyAt(AT.lat, AT.lon, 120, 314, 90);
      let why = "not yet";
      for (let k = 0; k < 300 && why; k++) { await wait(200); why = __bh.drone.fly(); }
      if (why) throw new Error("the drone not taken: " + why);
      const D = Math.PI / 180;
      __bh.camera.droneSetDown({ lat: AT.lat * D, lon: AT.lon * D, heading: AT.hdg * D });
      const r = __bh.renderer;
      const ready = () => r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending &&
        r.earthScenery.stats().status === "ready" && !r.earthScenery.stats().pending;
      // (the tower drawn, and the scene made again under its mask: OSM's lamps and turbines of its second floor left out — a white
      // pole before it otherwise, the final render of 11 Dec)
      const tower = () => {
        const sc = r.earthScenery.stats();
        return (__bh.gis.state().models?.drawn ?? 0) >= 1 && sc.status === "ready" && (sc.lampsMasked ?? 0) + (sc.turbinesMasked ?? 0) > 0;
      };
      for (let k = 0; k < 2400 && !(ready() && tower()); k++) await wait(100);
      const sc0 = r.earthScenery.stats();
      window.__artScene = sc0.status + " · lamps masked " + sc0.lampsMasked + " · turbines masked " + sc0.turbinesMasked + " · " + r.earthScenery.pendingWhy();
      // (its boot grace past, then armed, ALT HOLD's switch on, lifted)
      for (let k = 0; k < 100 && (__bh.drone.state()?.armingDisabled ?? []).length; k++) await wait(100);
      await tap(0);
      for (let k = 0; k < 30 && !__bh.drone.state()?.armed; k++) await wait(100);
      // (lifted by the trigger alone, then ALT HOLD engaged a few metres short — its climb carried on a little — and the trigger
      // back to its middle: the height held)
      const H = Number(${JSON.stringify(process.env.DRONE_H ?? "28")});
      trig(0.7);
      let lift = 0;
      for (let k = 0; k < 300 && (__bh.drone.state()?.agl ?? 0) < H - 6; k++) { await wait(100); lift = k; }
      const climb = __bh.drone.state()?.climbMs ?? 0;
      await tap(5);
      trig(0.5);
      await wait(5000);
      __bh.freeze(true);
      // (the camera before the drone, the tower beyond it DRONE_YAW_OFF° aside: its view's bearing measured on the GIS's camera —
      // __bh.gis.camera(), its forward on the drone's east and north — and its yaw turned until it looks there; which way the yaw
      // turns the view found by a first step)
      {
        const d0 = __bh.drone.state();
        const kx = Math.cos(d0.lat * D);
        const target = Math.atan2((2.2945 - d0.lon) * kx, 48.8584 - d0.lat) / D - Number(${JSON.stringify(process.env.DRONE_YAW_OFF ?? "18")});
        const sl = Math.sin(d0.lat * D), cl = Math.cos(d0.lat * D), so = Math.sin(d0.lon * D), co = Math.cos(d0.lon * D);
        const bearing = () => {
          const F = __bh.gis.camera();
          const v = F.fwd;
          const e = -so * v[0] + co * v[1];
          const n = -sl * co * v[0] - sl * so * v[1] + cl * v[2];
          return Math.atan2(e, n) / D;
        };
        const wrap = (x) => ((x % 360) + 540) % 360 - 180;
        const set = (yaw) => {
          __bh.settings.shipMount = "around";
          for (let i = 0; i < 20; i++) {
            Object.assign(__bh.camera.outside, { yaw, pitch: Number(${JSON.stringify(process.env.DRONE_PITCH ?? "-10")}),
              dist: Number(${JSON.stringify(process.env.DRONE_DIST ?? "0.85")}) });
            __bh.step(1 / 30);
          }
          return bearing();
        };
        let yaw = 0;
        const b0 = set(yaw);
        const sign = Math.sign(wrap(set(yaw + 20) - b0)) || 1;
        for (let k = 0; k < 6; k++) yaw += sign * wrap(target - set(yaw));
        window.__artYaw = yaw;
        window.__artLook = wrap(set(yaw) - target);
      }
      const st = __bh.drone.state();
      window.__artNote = "scene " + window.__artScene + " · ready " + ready() + " · tower " + tower() + " · armed " + st?.armed + " · lift " + lift / 10 + " s at " +
        climb.toFixed(1) + " m/s · ALT HOLD " + st?.altHold?.flying +
        " · agl " + (st?.agl ?? 0).toFixed(1) + " m · at " + st?.lat.toFixed(5) + ", " + st?.lon.toFixed(5) + " (" + Math.round(Math.hypot((st.lat - 48.8584) * 111200, (st.lon - 2.2945) * 73200)) + " m from the tower) · models " + JSON.stringify(__bh.gis.state().models?.drawn) + " · gis tris " + (__bh.renderer.ship.lastDraws ?? []).filter((d) => d.id.startsWith("gis:")).map((d) => d.id.slice(0, 24) + ":" + d.tris).join(",") + " · heading " + st?.headingDeg.toFixed(0) + "° · camera yaw " + window.__artYaw.toFixed(0) + "° (view off its target by " + window.__artLook.toFixed(1) + "°) · mount " + __bh.settings.shipMount;`,
    patch: { fov: Number(process.env.DRONE_FOV ?? 58), dof: false, motionBlur: 0 },
    live: true,
  },
  // the Ranger in low orbit, the Earth's limb and its terminator below
  ship: {
    name: "title-ship",
    js: `
      __bh.game.setDate("2026-03-20T17:30:00Z");
      __bh.settings.vessel = "ranger";
      ${STEP(5)}
      __bh.game.orbit("earth", { altKm: 420, inc: 51.6 });
      ${STEP(10)}
      ${AROUND(230, 10, 22)}`,
    patch: { fov: 48 },
  },
  // Gargantua, the film's close pass
  free: {
    name: "title-free",
    js: "",
    preset: "Interstellar: along the disk (the film's close pass)",
    patch: { lensFlare: 0.3, ship: false },
    spp: 128,
  },
};

/** the hangar: each craft in low orbit over the subsolar point (the Sun overhead: its top lit from every side) — the Earth below lighting it from under (the
 *  shadow side never black), its horizon level in every view —, the camera round it in 36 steps of 10° */
const DIST: Record<string, number> = { ranger: 24, lander: 40, endurance: 120, shuttle: 68 };
const TURN_ONLY = process.env.TURN_ONLY?.split(",").map(Number);
function turntable(v: string): Shot[] {
  return Array.from({ length: 36 }, (_, k) => k)
    .filter((k) => !TURN_ONLY || TURN_ONLY.includes(k))
    .map((k, i) => ({
      name: `turn-${v}-${String(k).padStart(2, "0")}`,
      js: `
        ${i === 0 ? `__bh.game.setDate("2026-06-21T11:00:00Z"); __bh.settings.vessel = ${JSON.stringify(v)}; ${STEP(5)} __bh.game.orbitOver("earth", 22, 14, { altKm: 450 }); ${STEP(10)}` : ""}
        ${AROUND(k * 10, 12, DIST[v] ?? 30)}`,
      patch: { fov: 40 },
      spp: 48,
    }));
}

// (a run cut short — the dev server's hot reload restarts the page when a source changes —: the views already
// rendered kept, FRESH=1 to make them again; a craft's first view always made, it places the craft)
const done = (n: string) => mode === "final" && !process.env.FRESH && Bun.file(`snapshots/${n}.png`).size > 0;
const list: Shot[] = only
  .flatMap((k) => (k.startsWith("turn-") ? turntable(k.slice(5)) : SHOTS[k] ? [SHOTS[k]] : []))
  .filter((s) => !done(s.name) || /-00$/.test(s.name));
const app = await App.boot({
  width: mode === "final" ? W : 1200,
  height: mode === "final" ? H : 900,
  hash: "scene=game:artemis",
  tiles: true,
  telemetry: false,
});
try {
  await app.waitFor("__bh.camera.piloting", 120_000);
  for (const s of list) {
    // (the shot's settings first: the views placed by the steps take them — the walk's camera copies the lens then)
    await app.js(
      `(async () => { window.__artNote = null; __bh.freeze(true); Object.assign(__bh.settings, ${JSON.stringify(s.patch ?? {})}); ${s.js}; return true; })()`,
    );
    // (the ground's tiles round the place, the craft's maps: a while at the first view of a place)
    if (!s.name.startsWith("turn-") || /-0?0$/.test(s.name) || s === list.find((x) => x.name.startsWith(s.name.slice(0, -3))))
      await Bun.sleep(s.name === "title-plane" ? 20_000 : 8000);
    const note = await app.js<string | null>("window.__artNote ?? null");
    if (mode === "preview" || s.live) {
      // (the render's settings on the live view too: the lens, the sky)
      await app.js(`(Object.assign(__bh.settings, ${JSON.stringify(s.patch ?? {})}), __bh.touch(), true)`);
      await app.js(
        `(__bh.settings.showFps = false, document.body.classList.add("hide-ui"), document.querySelectorAll("canvas.fl-hud, #overlay, .fps").forEach((e) => (e.style.visibility = "hidden")), true)`,
      );
      for (let i = 0; i < 4; i++) await app.js("(__bh.touch(), new Promise((r) => requestAnimationFrame(r)))");
      // (not left to converge: the still view's refinement draws the walker unlit — seen on 2026-10-18; the live
      // frames are clean enough at this size)
      await Bun.sleep(1500);
      const file = `snapshots/${s.name}${mode === "final" ? "" : "-preview"}.png`;
      await app.shot(file);
      console.log(`${file}${note ? ` — ${note}` : ""}`);
    } else {
      const r = await app.js<string>(
        `__bh.render(${JSON.stringify(s.name)}, ${JSON.stringify(s.preset ?? null)}, ${JSON.stringify(s.patch ?? {})}, { width: ${s.name.startsWith("turn-") ? 512 : W}, height: ${s.name.startsWith("turn-") ? 512 : H}, spp: ${s.spp ?? 96} })`,
      );
      console.log(`${r}${note ? ` — ${note}` : ""}`);
    }
  }
} finally {
  app.close();
  stopServer();
}
// (ended here: the process otherwise stayed, the machine's lock with it — 29 Dec 2026)
process.exit(0);

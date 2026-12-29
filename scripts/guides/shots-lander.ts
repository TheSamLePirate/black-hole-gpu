// The Lander's guide: its pictures (scripts/guide-shots.ts lander).
import type { ShotList, Tour } from "../guide-shots";

/** what a preset or a save may have put back */
const base = (t: Tour) =>
  t.set({
    showFps: false,
    dynamicResolution: false,
    pixelRatio: 1,
    dof: false,
    motionBlur: 0,
    traffic: false,
    autosave: false,
    keyHints: false,
    earthPipeline: "raster",
    earthScenery: "high",
    earthSurface: "satellite",
    hudKind: "auto",
    lookAtTarget: false,
    spaceFailures: "off",
    autoExposure: true,
    exposure: 0,
  });
/** The exposure set on the ground: the meter settled (a frozen view keeps its first frames'), then the setting moved until the
 *  zone's median (fractions of the page: x0, y0, x1, y1) is at the level asked, `max` stops at most. A black sky and a bright
 *  hull left the Moon's ground nearly black (first job, 29 Dec). */
const eclaire = async (t: Tour, zone = [0.18, 0.62, 0.34, 0.88], niveau = 100, max = 4) => {
  let ev = 0,
    vu = 0;
  await t.set({ autoExposure: true, exposure: 0 });
  for (let k = 0; k < 6; k++) {
    await t.app.exposureSettled();
    const { data } = await t.app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    vu = await t.js<number>(`(async () => { const b = Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0));
      const im = await createImageBitmap(new Blob([b], { type: "image/jpeg" })), z = ${JSON.stringify(zone)};
      const w = Math.round((z[2] - z[0]) * im.width), h = Math.round((z[3] - z[1]) * im.height), cv = new OffscreenCanvas(w, h), g = cv.getContext("2d");
      g.drawImage(im, -z[0] * im.width, -z[1] * im.height); const d = g.getImageData(0, 0, w, h).data, l = [];
      for (let i = 0; i < d.length; i += 28) l.push(0.21 * d[i] + 0.72 * d[i + 1] + 0.07 * d[i + 2]);
      l.sort((x, y) => x - y); return l[l.length >> 1]; })()`);
    const pas = Math.min(Math.max(2.2 * Math.log2(niveau / Math.max(vu, 1)), -1.5), 1.5);
    const n = Math.min(Math.max(ev + pas, -1), max);
    if (Math.abs(pas) < 0.15 || n === ev) break;
    ev = n;
    await t.set({ exposure: ev });
  }
  console.log(`    sol à ${vu.toFixed(0)}/255, exposition ${ev.toFixed(1)} EV`);
};
/** a scene by its name, the Lander taken in it */
const scene = async (t: Tour, name = "game:artemis") => {
  await t.freeze(false);
  await t.js(`(__bh.game.pause(false), __bh.game.preset(${JSON.stringify(name)}), 1)`);
  await t.wait(1500);
  await base(t);
  await t.app.waitFor(`__bh.camera.piloting`, 60_000);
  await t.craft("lander");
};
const TRANQ = `"moon", 0.674, 23.473`;
/** the morning of 20 October 2026 at Tranquillity: the Sun 42° up in the east (the game's own ephemeris). `cap` 270: it is behind
 *  the chase camera, the ground ahead in full light; 90: on the nose, for a view from before the craft */
const matinLune = async (t: Tour, cap = 270) => {
  await scene(t);
  await t.freeze();
  await t.js(
    `(() => { __bh.game.setDate("2026-10-20T00:00:00Z"); __bh.step(1 / 30); __bh.game.flyAt(0.674, 23.473, 3000, ${cap}, 5, "moon"); return 1; })()`,
  );
  await t.step(20);
  await t.ready();
};
/** set down there, its nose at `cap` */
const poseLune = async (t: Tour, cap: number) => {
  await matinLune(t, cap);
  await t.js(`(__bh.game.land(${TRANQ}), 1)`);
  await t.step(30);
  await t.ready();
};
const fermeCompteRendu = (t: Tour) => t.js(`(document.querySelector("[data-testid=flight-report] button")?.click(), 1)`);
const auto = (t: Tour, a: string) =>
  t.js(`(() => { const p = __bh.camera.pilot; p.auto = "none"; p.setAuto(${JSON.stringify(a)}); return 1; })()`);
/** steps until the condition, at most `s` seconds of flight */
const jusque = (t: Tour, cond: string, s: number) =>
  t
    .js<string>(
      `(() => { const c = __bh.camera; let i = 0; for (; i < 30 * ${s} && !(${cond}); i++) __bh.step(1 / 30); return (i / 30).toFixed(0) + " s · " + __bh.game.pilotState() + " · " + (c.surfaceInfo()?.alt ?? NaN).toFixed(0) + " m"; })()`,
    )
    .then((x) => console.log(`    ${x}`));
/** the wheel's leaf done (it closes), the key let go */
const roue = async (t: Tour, ...p: string[]) => {
  await t.wheel(...p);
  await t.app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 });
  await t.wait(1500);
};
const carteFermee = async (t: Tour) => {
  if (await t.js<boolean>(`document.body.classList.contains("map-open")`)) await t.app.press("KeyM", "m");
  await t.wait(800);
};
/** the ISS's port 60 m off, the station in the sunlight, the Lander in place of the Ranger */
const iss = async (t: Tour) => {
  await t.freeze(false);
  const el = await t.js(`(async () => { __bh.game.pause(false); let best = null;
    for (let k = 0; k < 12; k++) { const d = Date.UTC(2026, 9, 1, 12, k * 8); __bh.setDate(d); __bh.game.preset("Earth: docking to the ISS");
      for (let i = 0; i < 4; i++) await new Promise((q) => requestAnimationFrame(q));
      const g = __bh.sys.geodetic(), r = Math.PI / 180, h = new Date(d); const sl = -15 * (h.getUTCHours() + h.getUTCMinutes() / 60 - 12) - 2.5, sd = -3.3;
      const e = Math.asin(Math.sin(g.lat * r) * Math.sin(sd * r) + Math.cos(g.lat * r) * Math.cos(sd * r) * Math.cos((g.lon - sl) * r)) / r;
      if (!best || e > best.e) best = { e, d }; if (e > 35 && e < 70) break; }
    __bh.setDate(best.d); __bh.game.preset("Earth: docking to the ISS"); return JSON.stringify(best); })()`);
  console.log(`    ISS : soleil ${el}`);
  await t.wait(1500);
  await base(t);
  // (the scene's Ranger off its place: the Lander put where it was, at its velocity)
  await t.js(`(async () => { const n = __bh.sys.nav(), F = __bh.camera.activePoseNow().ax; window.__iss = { X: [...n.X], V: [...n.V], f: [...F[2]], u: [...F[1]] };
    __bh.settings.vessel = "lander"; __bh.refresh(); return 1; })()`);
  await t.app.waitFor(`(__bh.touch(), __bh.fleet.active === "lander")`, 30_000);
  await t.freeze();
  await t.js(
    `(() => { const p = window.__iss, s = p.X; __bh.game.placeAt({ frame: "ours", X: s, vel: p.V, fwd: p.f, up: p.u, note: "ISS" }); __bh.game.target("iss"); return 1; })()`,
  );
  await t.step(3);
  console.log(`    ${await t.js(`JSON.stringify(__bh.camera.dockGeometry?.() ?? null)`)}`);
};

export default {
  debut: async (t) => {
    await t.craft("lander");
    await base(t);
  },
  shots: [
    // ---- the powered descent over Tranquillity
    {
      name: "hud-descente",
      do: async (t) => {
        await matinLune(t);
        // (flyAt's heading kept: hoverOver would turn the nose to the east, to the Sun)
        await t.js(`(__bh.game.flyAt(0.674, 23.473, 2200, 270, 1, "moon"), 1)`);
        await t.step(5);
        await auto(t, "land");
        await t.step(5);
        await t.mount("chase");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 1650", 200);
        await t.ready();
        await eclaire(t);
        await t.pieces();
      },
    },
    {
      name: "lpd",
      avant: "hud-descente",
      do: async (t) => {
        await t.js(`(__bh.camera.lpdOrder = { fwd: 260, right: 90 }, 1)`);
        await t.step(50);
        await t.js(`(__bh.settings.shipLookPitch = -74, __bh.camera.setLook(0, -74), 1)`);
        await t.step(6);
        await eclaire(t, [0.42, 0.2, 0.6, 0.5]);
        await t.pieces();
      },
      apres: async (t) => {
        await t.js(`(__bh.camera.setLook(0, 0), 1)`);
      },
    },
    {
      name: "hud-cockpit",
      avant: "hud-descente",
      do: async (t) => {
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 420", 200);
        await t.look(0, -12, 75);
        // (level, the windshield holds the sky alone: the panels are metered, their screens not burnt)
        await eclaire(t, [0.05, 0.5, 0.55, 0.9], 60, 1.5);
        await t.pieces();
      },
    },
    {
      name: "descente-dehors",
      avant: "hud-cockpit",
      nu: true,
      do: async (t) => {
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 60", 200);
        await t.around(330, 6, 46, 45);
        await eclaire(t, [0.05, 0.65, 0.3, 0.92]);
      },
    },
    {
      name: "compte-rendu",
      avant: "descente-dehors",
      vite: true,
      do: async (t) => {
        await jusque(t, "c.ourLanded || c.airFlight.failure", 300);
        await t.step(60);
        await t.mount("chase");
        await eclaire(t);
        await t.freeze(false);
        await t.wait(2500);
        await t.pieces();
      },
      apres: async (t) => {
        await fermeCompteRendu(t);
        await t.freeze();
      },
    },
    // ---- set down there: outside, the cabin, on foot
    {
      // (the cover: just off the ground, its nose to the Sun and to the free left side, the title under it)
      name: "heros",
      nu: true,
      coupe: { x: 0, y: 236, w: 1500, h: 844 },
      do: async (t) => {
        await poseLune(t, 90);
        await t.js(`(__bh.camera.launchGoal = { altKm: 100, incDeg: null }, 1)`);
        await auto(t, "takeoff");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 0) > 9", 60);
        await t.around(152, 3, 36, 42);
        await eclaire(t, [0.05, 0.7, 0.3, 0.95], 95);
      },
    },
    {
      name: "lune-arriere",
      nu: true,
      do: async (t) => {
        await poseLune(t, 270);
        await t.around(38, 16, 48, 42);
        await eclaire(t, [0.05, 0.7, 0.3, 0.95]);
      },
    },
    {
      name: "cockpit",
      nu: true,
      do: async (t) => {
        // (the nose to the north: the Sun by the right-hand windows, on the panels)
        await poseLune(t, 0);
        await t.look(0, -14, 82);
        await eclaire(t, [0.05, 0.5, 0.95, 0.9], 65, 1.5);
      },
    },
    { name: "ecrans", avant: "cockpit", nu: true, do: (t) => t.look(0, -33, 48) },
    { name: "panneau-gauche", avant: "cockpit", nu: true, do: (t) => t.look(-32, -22, 42) },
    { name: "panneau-droit", avant: "cockpit", nu: true, do: (t) => t.look(38, -21, 34) },
    {
      // (the walker 30 m before the nose, the Sun in his back: the whole craft in the light before him)
      name: "a-pied",
      vite: true,
      nu: true,
      do: async (t) => {
        await poseLune(t, 90);
        await t.mount("chase");
        await t.set({ fov: 48 });
        await t.freeze(false);
        console.log(
          `    ${await t.js(`(() => { const c = __bh.camera, w = c.character, q = c.ourLanded.q, n = Math.hypot(...q), u = q.map((x) => x / n), k = Math.hypot(u[0], u[1]);
            const e = [-u[1] / k, u[0] / k, 0], no = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
            return w.startAt("moon", u.map((x, i) => x * 1737400 + 34 * e[i] + 7 * no[i]), e.map((x) => -x)) ?? "à pied"; })()`)}`,
        );
        await t.app.waitFor(`__bh.camera.character.active && __bh.renderer.characterRenderer.model.ready`, 60_000);
        await t.js(`(Object.assign(__bh.camera.character, { distance: 5, pitch: 0.12, yaw: -0.12 }), 1)`);
        await t.ready();
        await t.wait(3000);
        await eclaire(t, [0.05, 0.7, 0.3, 0.95]);
      },
      apres: async (t) => {
        await t.js(`(__bh.camera.character.stop(), 1)`);
      },
    },

    // ---- the climb from the Moon
    {
      // (to the west, the Sun behind: the hull and the ground lit)
      name: "hud-montee",
      do: async (t) => {
        await poseLune(t, 270);
        await t.js(`(__bh.camera.launchGoal = { altKm: 100, incDeg: 179 }, 1)`);
        await auto(t, "takeoff");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 0) > 6000", 120);
        await t.mount("chase");
        await t.ready();
        await eclaire(t);
        // (the game posts a landing's report as it lifts off: closed)
        await fermeCompteRendu(t);
        await t.wait(600);
        await t.pieces();
      },
    },
    // ---- in lunar orbit: the wheel, the computer, the map, the systems
    {
      name: "hud-orbite",
      do: async (t) => {
        await matinLune(t);
        // (flying east, held retrograde: the nose to the west, the Sun behind the chase camera)
        await t.js(
          `(() => { __bh.game.orbitOver("moon", 4, 34, { altKm: 50, inc: 12 }); __bh.game.target("moon"); const p = __bh.camera.pilot; p.hold = "none"; p.setHold("retrograde"); return 1; })()`,
        );
        await t.step(300);
        await t.mount("chase");
        await t.ready();
        await eclaire(t, undefined, 100, 2);
        await t.pieces();
      },
    },
    { name: "roue", avant: "hud-orbite", vite: true, do: (t) => t.wheel(), apres: (t) => t.close() },
    { name: "roue-autopilotes", avant: "hud-orbite", vite: true, do: (t) => t.wheel("Autopilotes"), apres: (t) => t.close() },
    {
      name: "ordinateur-atterrir",
      avant: "hud-orbite",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await roue(t, "Ordinateur de vol", "ATTERRIR");
        await t.wait(2500);
        // (Tranquillity chosen: its next passes)
        await t.js(`([...document.querySelectorAll(".fc-root button")].find((b) => /Tranquil/.test(b.textContent))?.click(), 1)`);
        await t.wait(1500);
        await t.pieces();
      },
    },
    {
      name: "carte",
      avant: "ordinateur-atterrir",
      vite: true,
      do: async (t) => {
        await roue(t, "Ordinateur de vol", "ORBITE");
        await t.wait(2500);
      },
    },
    {
      name: "systemes",
      avant: "ordinateur-atterrir",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.camera.systemsFail("rcsStuck"), 1)`);
        await roue(t, "Systèmes", "Systèmes");
        await t.wait(1500);
      },
      apres: async (t) => {
        await t.js(`(__bh.camera.systemsFix?.("rcsStuck"), 1)`);
        await carteFermee(t);
      },
    },
    {
      name: "ecole",
      avant: "hud-orbite",
      vite: true,
      do: async (t) => (await t.js(`(__bh.flight.school.open(), 1)`), await t.wait(2000)),
      apres: (t) => t.close(),
    },
    {
      name: "defis",
      avant: "hud-orbite",
      vite: true,
      do: async (t) => (await t.js(`(__bh.flight.spaceChallenges.open(), 1)`), await t.wait(2000)),
      apres: (t) => t.close(),
    },
    // ---- Mars
    {
      name: "mars",
      nu: true,
      do: async (t) => {
        await scene(t);
        await t.freeze();
        await t.js(
          `(() => { __bh.game.setDate("2026-10-01T10:50:00Z"); __bh.step(1 / 30); __bh.game.flyAt(18.44, 77.45, 3000, 90, 5, "mars"); return 1; })()`,
        );
        await t.step(20);
        await t.ready();
        await t.js(`(__bh.game.land("mars", 18.44, 77.45), 1)`);
        await t.step(30);
        await t.ready();
        await t.around(214, 6, 48, 42);
        await eclaire(t, [0.05, 0.7, 0.3, 0.95], 110, 3);
      },
    },
    {
      name: "mars-descente",
      avant: "mars",
      do: async (t) => {
        // (the Sun is in the east: the nose to the west)
        await t.js(`(__bh.game.flyAt(18.44, 77.45, 1200, 270, 1, "mars"), 1)`);
        await t.step(5);
        await t.ready();
        await auto(t, "land");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 500", 200);
        await t.mount("chase");
        await eclaire(t, undefined, 110, 3);
        await t.pieces();
      },
    },
    // ---- the Earth's air: the entry on the belly shield, the landing under power
    {
      name: "rentree",
      nu: true,
      do: async (t) => {
        await scene(t);
        await t.freeze();
        await t.js(
          `(() => { __bh.game.setDate("2026-07-10T18:30:00Z"); __bh.step(1 / 30); __bh.game.glideTo("Edwards", 900, 62, 6200); return 1; })()`,
        );
        await jusque(t, "(c.airFlight.margins?.()?.shield ?? 0) > 0.45 || c.airFlight.failure", 240);
        console.log(
          `    ${await t.js(`JSON.stringify({ m: __bh.camera.airFlight.margins(), f: __bh.camera.airFlight.failure, s: __bh.game.status().speed, a: __bh.game.status().altKm })`)}`,
        );
        await t.around(152, 4, 46, 42);
        await t.app.exposureSettled();
      },
    },
    {
      // (the whole craft from above and behind, the day's Earth under it: the chase view was inside the glow, against the hull)
      name: "hud-rentree",
      avant: "rentree",
      do: async (t) => {
        await t.around(28, 24, 62, 48);
        await eclaire(t, [0.18, 0.62, 0.34, 0.8], 80, 2.5);
        await t.pieces();
      },
    },
    {
      name: "terre",
      nu: true,
      do: async (t) => {
        await scene(t);
        await t.freeze();
        await t.js(
          `(() => { __bh.game.setDate("2026-07-10T09:00:00Z"); __bh.step(1 / 30); __bh.game.set("weather", "fair"); __bh.game.flyAt(45.93, 6.87, 400, 200, 5); return 1; })()`,
        );
        await t.step(20);
        await t.ready();
        await t.js(`(__bh.game.hoverOver("earth", 45.93, 6.87, 0.12), 1)`);
        await t.step(60);
        await t.ready();
        await t.around(150, 6, 48, 45);
        await t.app.exposureSettled();
      },
    },
    // ---- docked
    {
      name: "amarrage",
      do: async (t) => {
        await iss(t);
        await auto(t, "dock");
        await jusque(t, "((g) => g && g.along > 3 && g.along < 25 && g.lateral < 2)(c.dockGeometry())", 1200);
        await t.step(60);
        await t.mount("dock");
        await t.pieces();
      },
    },
    {
      name: "amarre",
      avant: "amarrage",
      nu: true,
      do: async (t) => {
        await jusque(t, "c.docked", 900);
        await t.around(125, 14, 80, 45);
        await t.app.exposureSettled();
      },
    },
    // ---- Gargantua's worlds
    {
      name: "mann",
      nu: true,
      do: async (t) => {
        await scene(t);
        await t.freeze();
        console.log(`    ${await t.js(`String(__bh.game.land("mann", 12, -35))`)}`);
        await t.step(30);
        await t.ready(40_000);
        await t.around(205, 7, 48, 48);
        await eclaire(t, [0.05, 0.7, 0.3, 0.95], 100, 3);
      },
    },
    {
      name: "miller",
      nu: true,
      do: async (t) => {
        await scene(t);
        await t.freeze();
        await t.js(`(__bh.settings.target = "miller", __bh.game.near("miller", { altKm: 0.3 }), 1)`);
        await t.step(30);
        console.log(
          `    ${await t.js(`(() => { const c = __bh.camera, f = () => { const s = c.surfaceInfo(); return [s?.alt, s?.vVert, s?.twr].map((x) => x?.toFixed(2)).join(" "); }; const a = f(); for (let i = 0; i < 300; i++) __bh.step(1 / 30); return a + " → 10 s : " + f() + " · " + __bh.game.pilotState(); })()`)}`,
        );
        await t.js(`(__bh.game.near("miller", { altKm: 0.3 }), 1)`);
        await t.step(20);
        await t.ready(40_000);
        await t.around(160, 6, 50, 55);
      },
    },
    // ---- the title's hangar (last: it leaves the flight)
    {
      name: "hangar",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.menu.title("ship"), 1)`);
        await t.app.waitFor(`!!document.querySelector("[data-testid=title-vessel-lander]")`, 15_000);
        await t.wait(800);
        await t.app.click("[data-testid=title-vessel-lander]");
        await t.wait(3000);
      },
    },
  ],
} satisfies ShotList;

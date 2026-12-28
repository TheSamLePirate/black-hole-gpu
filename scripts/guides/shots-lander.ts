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
  });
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
/** the morning of 18 October 2026 at Tranquillity: the Sun 24° up in the east, the nose to it */
const matinLune = async (t: Tour) => {
  await scene(t);
  await t.freeze();
  await t.js(
    `(() => { __bh.game.setDate("2026-10-18T12:00:00Z"); __bh.step(1 / 30); __bh.game.flyAt(0.674, 23.473, 3000, 90, 5, "moon"); return 1; })()`,
  );
  await t.step(20);
  await t.ready();
};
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
        await t.js(`(__bh.game.hoverOver(${TRANQ}, 2.2), 1)`);
        await t.step(15);
        await auto(t, "land");
        await t.step(5);
        await t.mount("chase");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 1500", 200);
        await t.pieces();
      },
    },
    {
      name: "lpd",
      avant: "hud-descente",
      do: async (t) => {
        await t.js(`(__bh.camera.lpdOrder = { fwd: 260, right: 90 }, 1)`);
        await t.step(20);
        await t.js(`(__bh.settings.shipLookPitch = -48, __bh.camera.setLook(0, -48), 1)`);
        await t.step(6);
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
        await t.pieces();
      },
    },
    {
      name: "descente-dehors",
      avant: "hud-cockpit",
      nu: true,
      do: async (t) => (await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 60", 200), await t.around(205, 4, 46, 45)),
    },
    {
      name: "compte-rendu",
      avant: "descente-dehors",
      vite: true,
      do: async (t) => {
        await jusque(t, "c.ourLanded || c.airFlight.failure", 300);
        await t.step(60);
        await t.mount("chase");
        await t.freeze(false);
        await t.wait(2500);
        await t.pieces();
      },
      apres: async (t) => {
        await t.js(`(document.querySelector("[data-testid=flight-report] button")?.click(), 1)`);
        await t.freeze();
      },
    },
    // ---- set down there: outside, the cabin, on foot
    {
      name: "lune",
      nu: true,
      do: async (t) => {
        await matinLune(t);
        await t.js(`(__bh.game.land(${TRANQ}), 1)`);
        await t.step(30);
        await t.ready();
        await t.around(212, 7, 46, 42);
      },
    },
    { name: "lune-arriere", avant: "lune", nu: true, do: (t) => t.around(38, 16, 48, 42) },
    { name: "cockpit", avant: "lune", nu: true, do: (t) => t.look(0, -14, 82) },
    { name: "ecrans", avant: "lune", nu: true, do: (t) => t.look(0, -33, 48) },
    { name: "panneau-gauche", avant: "lune", nu: true, do: (t) => t.look(-32, -22, 42) },
    { name: "panneau-droit", avant: "lune", nu: true, do: (t) => t.look(38, -21, 34) },
    {
      name: "a-pied",
      avant: "lune",
      vite: true,
      nu: true,
      do: async (t) => {
        await t.mount("chase");
        await t.freeze(false);
        await t.app.press("KeyK", "K", { shift: true });
        await t.app.waitFor(`__bh.camera.character.active`, 20_000);
        await t.wait(7000);
        // (four steps away, turned back to the craft)
        await t.js(`(() => { const c = __bh.camera.character; c.distance = 6; return 1; })()`);
        await t.app.hold("KeyS", 2500);
        await t.wait(1500);
      },
    },

    // ---- the climb from the Moon
    {
      name: "decollage-lune",
      nu: true,
      do: async (t) => {
        await matinLune(t);
        await t.js(`(__bh.game.land(${TRANQ}), 1)`);
        await t.step(30);
        await t.js(`(__bh.camera.launchGoal = { altKm: 100, incDeg: null }, 1)`);
        await auto(t, "takeoff");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 0) > 34", 60);
        await t.around(28, 3, 50, 45);
      },
    },
    {
      name: "hud-montee",
      avant: "decollage-lune",
      do: async (t) => {
        await jusque(t, "(c.surfaceInfo()?.alt ?? 0) > 6000", 120);
        await t.mount("chase");
        await t.pieces();
      },
    },
    // ---- in lunar orbit: the wheel, the computer, the map, the systems
    {
      name: "hud-orbite",
      do: async (t) => {
        await matinLune(t);
        await t.js(
          `(() => { __bh.game.orbitOver("moon", 4, 34, { altKm: 50, inc: 12, retrograde: true }); __bh.game.target("moon"); const p = __bh.camera.pilot; p.hold = "none"; p.setHold("retrograde"); return 1; })()`,
        );
        await t.step(300);
        await t.mount("chase");
        await t.ready();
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
          `(() => { __bh.game.setDate("2026-10-01T09:20:00Z"); __bh.step(1 / 30); __bh.game.flyAt(18.44, 77.45, 3000, 90, 5, "mars"); return 1; })()`,
        );
        await t.step(20);
        await t.ready();
        await t.js(`(__bh.game.land("mars", 18.44, 77.45), 1)`);
        await t.step(30);
        await t.around(214, 6, 48, 42);
      },
    },
    {
      name: "mars-descente",
      avant: "mars",
      do: async (t) => {
        await t.js(`(__bh.game.hoverOver("mars", 18.44, 77.45, 1.2), 1)`);
        await t.step(15);
        await auto(t, "land");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 500", 200);
        await t.mount("chase");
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
      },
    },
    { name: "hud-rentree", avant: "rentree", do: async (t) => (await t.mount("chase"), await t.pieces()) },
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
        await t.around(150, 6, 48, 45);
      },
    },
    // ---- docked
    {
      name: "amarrage",
      do: async (t) => {
        await iss(t);
        await auto(t, "dock");
        await jusque(t, "(c.dockGeometry()?.along ?? 99) < 14", 900);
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

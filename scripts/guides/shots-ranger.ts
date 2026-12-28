// The Ranger's guide: its pictures (scripts/guide-shots.ts ranger).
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
    hudViews: "chaseDorsal",
    lookAt: false,
  });
/** a scene by its name, waited for */
const scene = async (t: Tour, name: string) => {
  await t.freeze(false);
  await t.js(`(__bh.game.pause(false), __bh.game.preset(${JSON.stringify(name)}), 1)`);
  await t.wait(1500);
  await base(t);
  await t.app.waitFor(`__bh.camera.piloting && __bh.fleet.active === "ranger"`, 60_000);
};
/** a flight saved (tests/hud/states), flown a few seconds so that its cards fill in, then frozen */
const etat = async (t: Tour, name: string, s = 4) => {
  await t.freeze(false);
  const json = await Bun.file(`tests/hud/states/${name}.json`).text();
  await t.js(`(__bh.game.pause(false), __bh.game.importSave(${JSON.stringify(json)}, false), 1)`);
  await base(t);
  await t.wait(s * 1000);
  await t.freeze();
  await t.ready(45_000);
};
/** over Europe at noon, 400 km up, prograde held */
const orbite = async (t: Tour) => {
  await scene(t, "game:artemis");
  await t.freeze();
  await t.js(`(() => { __bh.game.setDate("2026-07-10T11:20:00Z"); __bh.step(1 / 30); __bh.game.orbitOver("earth", 44, 6, { altKm: 400, inc: 51.6 });
    const p = __bh.camera.pilot; p.hold = "none"; p.setHold("prograde"); return 1; })()`);
  await t.step(300);
  await t.ready(45_000);
};
const mission = async (t: Tour) => {
  await t.freeze(false);
  const said = await t.js(`(async () => { __bh.settings.target = "moon"; __bh.refresh();
    const r = await __bh.camera.missionPlan({ target: "moon", arrival: "orbit", altKm: 100 }); __bh.camera.missionCommit(); return JSON.stringify(r).slice(0, 300); })()`);
  console.log(`    plan : ${said}`);
  await t.app.waitFor(`__bh.camera.plan.nodes.length >= 2`, 40_000);
};
/** the wheel's leaf done (it closes), the key let go */
const roue = async (t: Tour, ...p: string[]) => {
  await t.wheel(...p);
  await t.app.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", code: "Tab", key: "Tab", windowsVirtualKeyCode: 9 });
  await t.wait(1500);
};
const carteFermee = (t: Tour) =>
  t.js(`(() => { if (document.querySelector(".m3-stage")?.getBoundingClientRect().width > 0) return 1; return 0; })()`).then(async (on) => {
    if (on) await t.app.press("KeyM", "m");
    await t.wait(800);
  });

/** the ISS's port 60 m off, the station in the sunlight */
const iss = async (t: Tour) => {
  await t.freeze(false);
  const el = await t.js(`(async () => { __bh.game.pause(false); let best = null;
    for (let k = 0; k < 12; k++) { const d = Date.UTC(2026, 9, 1, 12, k * 8); __bh.setDate(d); __bh.game.preset("Earth: docking to the ISS");
      for (let i = 0; i < 4; i++) await new Promise((q) => requestAnimationFrame(q));
      const g = __bh.sys.geodetic(), r = Math.PI / 180, h = new Date(d); const sl = -15 * (h.getUTCHours() + h.getUTCMinutes() / 60 - 12) - 2.5, sd = -3.3;
      const e = Math.asin(Math.sin(g.lat * r) * Math.sin(sd * r) + Math.cos(g.lat * r) * Math.cos(sd * r) * Math.cos((g.lon - sl) * r)) / r;
      if (!best || e > best.e) best = { e, d, lat: g.lat, lon: g.lon }; if (e > 35 && e < 70) break; }
    __bh.setDate(best.d); __bh.game.preset("Earth: docking to the ISS"); return JSON.stringify(best); })()`);
  console.log(`    ISS : soleil ${el}`);
  await t.wait(1500);
  await base(t);
  await t.js(`(__bh.settings.shipMount = "dock", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
};

export default {
  debut: async (t) => {
    await t.craft("ranger");
  },
  shots: [
    // ---- in orbit over Europe
    {
      name: "hud-espace",
      do: async (t) => {
        await orbite(t);
        await mission(t);
        await t.freeze();
        await t.mount("chase");
        await t.step(30);
        await t.pieces();
      },
    },
    {
      name: "roue",
      avant: "hud-espace",
      vite: true,
      do: (t) => t.wheel(),
      apres: (t) => t.close(),
    },
    {
      name: "roue-autopilotes",
      avant: "hud-espace",
      vite: true,
      do: (t) => t.wheel("Autopilotes"),
      apres: (t) => t.close(),
    },
    {
      name: "carte",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await roue(t, "Ordinateur de vol", "MISSION");
        await t.wait(5000);
        await t.pieces();
      },
    },
    {
      name: "ordinateur-orbite",
      avant: "carte",
      vite: true,
      do: async (t) => {
        await roue(t, "Ordinateur de vol", "ORBITE");
        await t.wait(2500);
      },
    },
    {
      name: "ordinateur-atterrir",
      avant: "carte",
      vite: true,
      do: async (t) => {
        await roue(t, "Ordinateur de vol", "ATTERRIR");
        await t.wait(4000);
      },
    },
    {
      name: "systemes",
      avant: "carte",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.camera.systemsFail("rcsStuck"), 1)`);
        await roue(t, "Systèmes", "Systèmes");
        await t.wait(1500);
      },
      apres: async (t) => {
        await t.js(`(__bh.camera.systemsFix("rcsStuck"), 1)`);
        await t.wait(4000);
        await carteFermee(t);
      },
    },
    {
      name: "plan-mission",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await roue(t, "Ordinateur de vol", "Plan de mission");
        await t.wait(1500);
      },
      apres: (t) => t.close(),
    },
    {
      name: "ecole",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.flight.school.open(), 1)`);
        await t.wait(2000);
      },
      apres: (t) => t.close(),
    },
    {
      name: "missions",
      avant: "hud-espace",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.flight.spaceMissions.open(), 1)`);
        await t.wait(2000);
      },
      apres: (t) => t.close(),
    },
    {
      name: "heros",
      nu: true,
      coupe: { x: 0, y: 150, w: 1653, h: 930 },
      do: async (t) => {
        await orbite(t);
        await t.around(200, 18, 24, 50);
      },
    },
    { name: "dehors-dos", avant: "heros", nu: true, do: (t) => t.around(35, 22, 24, 45) },
    { name: "cockpit", avant: "heros", nu: true, do: (t) => t.look(0, -16, 80) },
    { name: "ecrans", avant: "heros", nu: true, do: (t) => t.look(0, -33, 48) },
    { name: "panneau-gauche", avant: "heros", nu: true, do: (t) => t.look(-32, -22, 42) },
    { name: "panneau-droit", avant: "heros", nu: true, do: (t) => t.look(38, -21, 34) },
    // ---- the flight's states: the climb, the entry, the glide, the final, the Moon
    {
      name: "hud-montee",
      do: async (t) => {
        await etat(t, "01-ascent");
        await t.mount("chase");
      },
    },
    {
      name: "hud-rentree",
      do: async (t) => {
        await etat(t, "04-entry");
        await t.mount("chase");
        await t.pieces();
      },
    },
    { name: "rentree", avant: "hud-rentree", nu: true, do: (t) => t.around(150, 6, 26, 42) },
    {
      name: "hud-plane",
      do: async (t) => {
        await etat(t, "05-glide");
        await t.mount("chase");
      },
    },
    {
      name: "hud-approche",
      do: async (t) => {
        await etat(t, "06-final");
        await t.mount("chase");
        await t.pieces();
      },
    },
    { name: "finale-dehors", avant: "hud-approche", nu: true, do: (t) => t.around(155, 6, 24, 42) },
    {
      name: "hud-lune",
      do: async (t) => {
        await etat(t, "08-moon-descent");
        await t.mount("chase");
      },
    },
    // ---- the plane in the air: its instruments, its radar on the real traffic
    {
      name: "hud-avion",
      do: async (t) => {
        await scene(t, "game:artemis");
        await t.set({ traffic: true, flightMode: "plane" });
        await t.js(`(() => { __bh.game.setDate("2026-07-10T14:30:00Z"); __bh.step(1 / 30); __bh.game.flyAt(48.9, 2.1, 3500, 100, 210); const p = __bh.camera.pilot; p.throttle = 0.45;
          __bh.settings.shipMount = "chase"; __bh.refresh(); return 1; })()`);
        await t.wait(15_000);
        await t.freeze();
        await t.ready();
        await t.step(2);
        await t.pieces();
      },
    },
    // ---- the docking
    {
      name: "amarrage",
      do: async (t) => {
        await iss(t);
        await t.js(`(() => { const p = __bh.camera.pilot; p.auto = "none"; p.setAuto("dock"); return 1; })()`);
        await t.freeze();
        await t.js(
          `(() => { const c = __bh.camera; for (let i = 0; i < 30 * 600 && !((c.dockGeometry()?.along ?? 99) < 21); i++) __bh.step(1 / 30); for (let i = 0; i < 90; i++) __bh.step(1 / 30); return 1; })()`,
        );
        await t.mount("dock");
        await t.pieces();
      },
    },
    {
      name: "amarre",
      avant: "amarrage",
      nu: true,
      do: async (t) => {
        const ok = await t.js(
          `(() => { const c = __bh.camera; for (let i = 0; i < 30 * 900 && !c.docked; i++) __bh.step(1 / 30); return c.docked; })()`,
        );
        console.log(`    amarré : ${ok}`);
        await t.around(125, 14, 62, 45);
      },
    },
    // ---- on the Moon
    {
      name: "lune",
      nu: true,
      do: async (t) => {
        await scene(t, "game:artemis");
        await t.freeze();
        await t.js(
          `(() => { __bh.game.setDate("2026-08-19T12:00:00Z"); __bh.step(1 / 30); __bh.game.land("moon", 0.674, 23.473); return 1; })()`,
        );
        await t.step(30);
        await t.ready();
        await t.js(`(() => { __bh.game.land("moon", 0.674, 23.473); return 1; })()`);
        await t.step(30);
        await t.around(215, 7, 24, 45);
      },
    },
    {
      name: "a-pied",
      avant: "lune",
      vite: true,
      nu: true,
      do: async (t) => {
        await t.freeze(false);
        await t.app.press("KeyK", "K", { shift: true });
        await t.app.waitFor(`__bh.camera.character.active`, 20_000);
        await t.wait(6000);
      },
      apres: async (t) => {
        await t.app.press("KeyK", "K", { shift: true });
        await t.wait(2000);
      },
    },
    // ---- the lift-off from Kennedy
    {
      name: "decollage",
      nu: true,
      do: async (t) => {
        await scene(t, "game:interstellar");
        await t.freeze();
        await t.ready();
        const r = await t.js(
          `(() => { const p = __bh.camera.pilot; p.auto = "none"; p.setAuto("takeoff"); for (let i = 0; i < 30 * 26; i++) __bh.step(1 / 30); return __bh.game.pilotState() + " " + JSON.stringify(__bh.sys.geodetic()); })()`,
        );
        console.log(`    ${r}`);
        await t.around(140, 4, 34, 45);
      },
    },
    // ---- the wormhole, Gargantua's side
    {
      name: "trou-de-ver",
      nu: true,
      do: async (t) => {
        await scene(t, "game:artemis");
        await t.freeze();
        await t.js(`(__bh.game.wormhole("ours"), 1)`);
        await t.step(20);
        await t.around(12, 10, 34, 50);
        await t.wait(4000);
      },
    },
    {
      name: "gargantua",
      nu: true,
      do: async (t) => {
        await scene(t, "Gargantua: the Ranger by the Endurance");
        await t.freeze();
        await t.js(`(() => { const p = __bh.camera.pilot; p.hold = "none"; p.setHold("radialIn"); return 1; })()`);
        await t.step(900);
        await t.around(10, 9, 30, 55);
        await t.wait(4000);
      },
    },
    {
      name: "hud-gargantua",
      avant: "gargantua",
      do: async (t) => {
        await t.mount("chase");
        await t.step(4);
        await t.pieces();
      },
    },
    {
      name: "miller",
      nu: true,
      do: async (t) => {
        await t.js(`(__bh.settings.target = "miller", __bh.game.near("miller", { altKm: 1.2 }), 1)`);
        await t.step(30);
        console.log(
          `    Miller : ${await t.js(`JSON.stringify(__bh.game.status()).slice(0, 600) + " dτ/dt " + JSON.stringify((({ tau, t, tauRate, dtau, dtauDt, region }) => ({ tau, t, tauRate, dtau, dtauDt, region }))(__bh.camera.flightInfo()))`)}`,
        );
        await t.around(160, 6, 34, 55);
        await t.wait(4000);
      },
      avant: "gargantua",
    },
    // ---- the title's hangar (last: it leaves the flight)
    {
      name: "titre-hangar",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.menu.title("ship"), 1)`);
        await t.app.waitFor(`!!document.querySelector("[data-testid=title-vessel-ranger]")`, 15_000);
        await t.app.click("[data-testid=title-vessel-ranger]");
        await t.wait(4000);
      },
    },
  ],
} satisfies ShotList;

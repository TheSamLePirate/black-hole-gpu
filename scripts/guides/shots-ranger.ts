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
    spaceFailures: "off",
    autoExposure: true,
    exposure: 0,
    fov: 60,
  });
/** a scene by its name, waited for */
const scene = async (t: Tour, name: string) => {
  await t.freeze(false);
  await t.js(`(__bh.game.pause(false), __bh.game.preset(${JSON.stringify(name)}), 1)`);
  await t.wait(1500);
  await base(t);
  await t.app.waitFor(`__bh.camera.piloting && __bh.fleet.active === "ranger"`, 60_000);
};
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
/** steps until the condition, ten seconds of flight a frame, at most `s` seconds of it */
const jusque = async (t: Tour, cond: string, s: number) => {
  let k = 0;
  for (; k < s; k += 10)
    if (
      await t.js<boolean>(
        `(() => { const c = __bh.camera; for (let i = 0; i < 300; i++) { if (${cond}) return true; __bh.step(1 / 30); } return !!(${cond}); })()`,
      )
    )
      break;
  console.log(
    `    ${k} s · ${await t.js(`__bh.game.pilotState() + " · " + (__bh.camera.surfaceInfo()?.alt ?? NaN).toFixed(0) + " m · " + (__bh.camera.airFlight.failure ?? "entier")`)}`,
  );
};
/** the craft's place on the Earth, the Sun there: its azimuth from the north and its height [°] */
const SOLEIL = `(() => { const g = __bh.sys.geodetic(), s = __bh.sys.subsolar("earth"), r = Math.PI / 180, h = (s[1] - g.lon) * r, a = g.lat * r, d = s[0] * r;
  return { az: (Math.atan2(Math.sin(h) * Math.cos(d), Math.cos(a) * Math.sin(d) - Math.sin(a) * Math.cos(d) * Math.cos(h)) / r + 360) % 360,
    el: Math.asin(Math.sin(a) * Math.sin(d) + Math.cos(a) * Math.cos(d) * Math.cos(h)) / r }; })()`;
/** in orbit 400 km over a place at a date, still on its axes: the nose at the compass heading `cap`, `tangage` over the horizon,
 *  the top up. About it, the outside view `yaw` looks along the heading cap + yaw (mounts: 0 behind, 90 on its left). */
const pose = async (t: Tour, date: string, lat: number, lon: number, cap: number, tangage = 0) => {
  await t.freeze();
  await t.js(`(() => { const G = __bh.game; G.setDate(${JSON.stringify(date)}); __bh.step(1 / 30); G.orbitOver("earth", ${lat}, ${lon}, { altKm: 400, inc: 51.6 }); __bh.step(1 / 30);
    const n = __bh.sys.nav(), r = Math.PI / 180, u0 = n.X.map((x, i) => x - n.refPos[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], un = (a) => a.map((x) => x / Math.hypot(...a));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const up = un(u0), v = n.V.map((x, i) => x - n.refVel[i]), k = dot(v, up), av = un(v.map((x, i) => x - k * up[i])), dr = cross(av, up);
    const d = ${cap} * r - Math.asin(Math.min(1, Math.cos(51.6 * r) / Math.cos(${lat} * r))), T = ${tangage} * r;
    const h = av.map((x, i) => x * Math.cos(d) + dr[i] * Math.sin(d)), f = h.map((x, i) => x * Math.cos(T) + up[i] * Math.sin(T)), top = up.map((x, i) => x * Math.cos(T) - h[i] * Math.sin(T));
    const p = __bh.camera.pilot; p.hold = "none"; p.auto = "none";
    G.placeAt({ frame: "ours", X: [...n.X], vel: [...n.V], fwd: f, up: top, note: "guide" }); G.target("moon"); return 1; })()`);
  await t.step(3);
  console.log(`    soleil ${JSON.stringify(await t.js(SOLEIL))} · nez au ${cap}`);
};
/** the mean light of a part of the page, the exposure held (0 … 255) */
const clarte = (t: Tour, zone: number[]) =>
  t.app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 80 }).then(({ data }) =>
    t.js<number>(`(async () => { const b = Uint8Array.from(atob("${data}"), (c) => c.charCodeAt(0)), im = await createImageBitmap(new Blob([b], { type: "image/jpeg" })), z = ${JSON.stringify(zone)};
      const w = Math.round((z[2] - z[0]) * im.width), h = Math.round((z[3] - z[1]) * im.height), g = new OffscreenCanvas(w, h).getContext("2d");
      g.drawImage(im, -z[0] * im.width, -z[1] * im.height); const d = g.getImageData(0, 0, w, h).data; let l = 0;
      for (let i = 0; i < d.length; i += 4) l += Math.min(0.21 * d[i] + 0.72 * d[i + 1] + 0.07 * d[i + 2], 200); return (l * 4) / d.length; })()`),
  );
/** the morning at Tranquillity, the Sun 42° up in the east (shots-lander.ts), set down there, the nose at `cap` */
const lune = async (t: Tour, cap: number, haut = 0) => {
  await scene(t, "game:artemis");
  await t.freeze();
  await t.js(
    `(() => { __bh.game.setDate("2026-10-20T00:00:00Z"); __bh.step(1 / 30); __bh.game.flyAt(0.674, 23.473, ${haut || 3000}, ${cap}, 5, "moon"); return 1; })()`,
  );
  await t.step(20);
  await t.ready();
  if (haut) return;
  await t.js(`(__bh.game.land("moon", 0.674, 23.473), 1)`);
  await t.step(30);
  await t.ready();
};
/** a runway's glide by day at Edwards (11 h there: the Sun 68° up), the entry autopilot on it */
const plane = async (t: Tour, ...o: number[]) => {
  await scene(t, "game:artemis");
  await t.freeze();
  await t.js(
    `(() => { __bh.game.setDate("2026-07-10T18:00:00Z"); __bh.settings.wind = 0; __bh.step(1 / 30); __bh.game.glideTo("Edwards"${o.map((x) => `, ${x}`).join("")}); return 1; })()`,
  );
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
    // (Greece at 8 h 30: the view to the north-west, over the Adriatic and Italy, the Sun behind it on the right)
    {
      name: "heros",
      nu: true,
      coupe: { x: 0, y: 150, w: 1653, h: 930 },
      do: async (t) => {
        await scene(t, "game:artemis");
        await pose(t, "2026-07-10T06:30:00Z", 40, 22, 120);
        await t.around(200, 16, 23, 42);
        await t.ready(45_000);
        await t.app.exposureSettled();
      },
    },
    {
      name: "dehors-dos",
      nu: true,
      do: async (t) => {
        await scene(t, "game:artemis");
        await pose(t, "2026-07-10T06:30:00Z", 40, 22, 295);
        await t.around(25, 16, 23, 42);
        await t.ready(45_000);
        await t.app.exposureSettled();
      },
    },
    // (the Sun high, its rays by the windows: the heading that lights the panels best is measured, then the exposure set on them)
    {
      name: "cockpit",
      nu: true,
      do: async (t) => {
        await scene(t, "game:artemis");
        const zone = [0.12, 0.42, 0.85, 0.75];
        let best = { cap: 0, vu: -1 };
        for (const cap of [330, 300, 0, 60, 240, 150]) {
          await pose(t, "2026-07-10T10:00:00Z", 40, 22, cap, -12);
          await t.look(0, -16, 80);
          await t.set({ autoExposure: false, exposure: 0 });
          await t.wait(700);
          const vu = await clarte(t, zone);
          console.log(`    nez au ${cap} : tableau à ${vu.toFixed(0)}/255`);
          if (vu > best.vu) best = { cap, vu };
        }
        await pose(t, "2026-07-10T10:00:00Z", 40, 22, best.cap, -12);
        await t.look(0, -16, 80);
        await t.ready(45_000);
        await eclaire(t, zone, 72, 3);
      },
    },
    {
      name: "ecrans",
      avant: "cockpit",
      nu: true,
      do: async (t) => {
        await t.look(8.5, -21.5, 30);
        await eclaire(t, [0.02, 0.2, 0.36, 0.8], 72, 3);
      },
    },
    {
      name: "panneau-gauche",
      avant: "cockpit",
      nu: true,
      do: async (t) => {
        await t.look(-32, -22, 42);
        await eclaire(t, [0.15, 0.25, 0.8, 0.8], 72, 3);
      },
    },
    {
      name: "panneau-droit",
      avant: "cockpit",
      nu: true,
      do: async (t) => {
        await t.look(38, -21, 34);
        await eclaire(t, [0.3, 0.2, 0.75, 0.8], 72, 3);
      },
    },
    // ---- the entry in its plasma, then the glide and the final by day, at Edwards
    {
      name: "rentree",
      nu: true,
      do: async (t) => {
        await plane(t, 2500, 66, 6400);
        await jusque(t, "(c.airFlight.margins?.()?.shield ?? 0) > 0.5 || c.airFlight.failure", 300);
        await t.around(152, 6, 26, 42);
        await t.app.exposureSettled();
      },
    },
    {
      name: "hud-rentree",
      avant: "rentree",
      do: async (t) => {
        await t.set({ fov: 60 });
        await t.mount("chase");
        await t.app.exposureSettled();
        await t.pieces();
      },
    },
    {
      name: "hud-plane",
      do: async (t) => {
        await plane(t);
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 11000 || c.airFlight.failure", 400);
        await t.mount("chase");
        await t.ready();
        await t.app.exposureSettled();
        await t.pieces();
      },
    },
    {
      name: "hud-approche",
      avant: "hud-plane",
      do: async (t) => {
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 900 || c.airFlight.failure", 500);
        await t.mount("chase");
        await t.ready();
        await t.app.exposureSettled();
        await t.pieces();
      },
    },
    {
      name: "finale-dehors",
      avant: "hud-approche",
      nu: true,
      do: async (t) => {
        await jusque(
          t,
          "((c.surfaceInfo()?.alt ?? 1e9) < 320 && c.gearExt > 0.98) || (c.surfaceInfo()?.alt ?? 1e9) < 110 || c.airFlight.failure",
          60,
        );
        // (the side the Sun lights)
        const d = await t.js<number>(
          `(() => { const s = ${SOLEIL}; return ((s.az - (__bh.camera.geoNow().track * 180) / Math.PI) % 360 + 360) % 360; })()`,
        );
        await t.around(d < 180 ? 212 : 148, 9, 25, 42);
        await t.ready();
        await t.app.exposureSettled();
      },
    },
    // ---- the powered descent over Tranquillity, the Sun behind the view
    {
      name: "hud-lune",
      do: async (t) => {
        await lune(t, 270, 2200);
        await t.js(`(() => { const p = __bh.camera.pilot; p.auto = "none"; p.setAuto("land"); return 1; })()`);
        await t.step(5);
        await t.mount("chase");
        await jusque(t, "(c.surfaceInfo()?.alt ?? 1e9) < 1300", 200);
        await t.ready();
        await eclaire(t);
        await t.pieces();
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
        await lune(t, 90);
        await t.around(212, 7, 24, 42);
        await eclaire(t, [0.05, 0.7, 0.3, 0.95]);
      },
    },
    // (out by its door, then on the Sun's side — the east —, the walker turned back to the craft: the light behind the view)
    {
      name: "a-pied",
      vite: true,
      nu: true,
      do: async (t) => {
        await lune(t, 0);
        const non = await t.js<string | null>(`__bh.camera.character.disembark()`);
        if (non) throw new Error(`pas descendu : ${non}`);
        await t.app.waitFor(`__bh.renderer.characterRenderer.model.ready`, 60_000);
        await t.step(20);
        /** walks to `est`, `nord` metres from the craft, on foot, at most 40 s */
        const va = (est: number, nord: number) =>
          t.js<string>(`(() => { const c = __bh.camera.character, m = (Math.PI / 180) * 1737400; let e = 0, n = 0;
            for (let k = 0; k < 80; k++) { const p = c.place(); e = (p.lon - 23.473) * m; n = (p.lat - 0.674) * m; const a = ${est} - e, b = ${nord} - n; if (Math.hypot(a, b) < 0.8) break;
              c.yaw = (Math.atan2(a, b) * 180 / Math.PI - p.headingDeg) * Math.PI / 180; c.move(1, 0, 0.5); for (let i = 0; i < 15; i++) __bh.step(1 / 30); }
            c.releaseInput(); return e.toFixed(1) + " m à l'est, " + n.toFixed(1) + " au nord"; })()`);
        const [est] = [await t.js<number>(`(__bh.camera.character.place().lon - 23.473) * 30323`)];
        if (est < 0) {
          console.log(`    ${await va(-9, 13)}`);
          console.log(`    ${await va(9, 13)}`);
        }
        console.log(`    ${await va(15, 6)}`);
        console.log(`    ${await va(13.5, 5)}`);
        await t.js(
          `(() => { const c = __bh.camera.character; c.yaw = ((252 - c.place().headingDeg) * Math.PI) / 180; c.pitch = 0.1; c.distance = 5; return 1; })()`,
        );
        await t.step(45);
        await eclaire(t, [0.05, 0.75, 0.3, 0.95]);
      },
      apres: async (t) => {
        await t.js(`(__bh.camera.character.stop(), 1)`);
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
        await t.ready();
        await t.app.exposureSettled();
      },
    },
    // ---- the wormhole, Gargantua's side
    // (beyond the mouth from the Sun, which is below the view, out of the picture: the hull unlit, the exposure can rise to the far
    // side's sky, seen in the sphere — before it, in the Sun, the hull burnt and the sphere stayed black)
    {
      name: "trou-de-ver",
      nu: true,
      do: async (t) => {
        await scene(t, "game:artemis");
        await t.freeze();
        await t.js(`(() => { const G = __bh.game; G.wormhole("ours"); __bh.step(1 / 30); const X = [...__bh.sys.nav().X], un = (a) => a.map((x) => x / Math.hypot(...a)), S = un(X);
          const k = S[2], P = un([-k * S[0], -k * S[1], 1 - k * S[2]]), a = (120 * Math.PI) / 180, e = S.map((x, i) => x * Math.cos(a) + P[i] * Math.sin(a));
          const f = e.map((x) => -x), d = -(P[0] * f[0] + P[1] * f[1] + P[2] * f[2]), up = un(P.map((x, i) => -x - d * f[i]));
          G.placeAt({ frame: "ours", X: e.map((x) => x * 0.2), vel: [0, 0, 0], fwd: f, up, note: "guide" }); G.target("wormhole"); return 1; })()`);
        await t.step(5);
        await t.around(14, 9, 40, 60);
        await t.ready();
        await eclaire(t, [0.3, 0.25, 0.46, 0.48], 45, 6);
      },
    },
    // (the title's own scene of the sphere, no craft in it: kept if the one above shows nothing)
    {
      name: "trou-de-ver-libre",
      nu: true,
      do: async (t) => {
        await t.freeze(false);
        // (the free camera first: seated, the Ranger stands before the mouth)
        await t.js(`(__bh.game.pause(false), __bh.mode.set("free"), 1)`);
        await t.wait(1000);
        await t.js(`(__bh.preset("Interstellar: wormhole to Gargantua"), 1)`);
        await t.app.waitFor(`__bh.mode.get() === "free"`, 5000);
        await t.wait(3000);
        await t.set({
          showFps: false,
          dynamicResolution: false,
          pixelRatio: 1,
          dof: false,
          motionBlur: 0,
          autoExposure: true,
          exposure: 0,
        });
        await t.freeze();
        await t.ready(120_000);
        await t.app.exposureSettled();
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
        await t.app.exposureSettled();
        await t.pieces();
      },
    },
    // (afloat on Miller's sea, a giant wave's crest a minute away, the view turned to it: tests/e2e/miller-wave)
    {
      name: "miller",
      nu: true,
      do: async (t) => {
        // (a scene to look at since 31 Dec 2026: the Ranger put on its sea)
        await t.js(
          `(__bh.presets["miller aboard"] = { ...__bh.presets["Miller: Gargantua over the sea"], ship: true, vessel: "ranger", shipMount: "dorsal" }, 1)`,
        );
        await scene(t, "miller aboard");
        await t.set({ damage: false });
        await t.freeze();
        await t.ready(120_000);
        const w = await t.js<{ crestM: number; awayM: number; bearing: number }>(`__bh.game.waveIn(60)`);
        await t.step(10);
        // (the view's own compass, about the craft from behind: the nose's)
        await t.around(0, 7, 30, 62);
        const cap = await t.js<number>(
          `(() => { const { north: n, up: u } = __bh.camera.flightInfo().dirs; return (Math.atan2(n[1] * u[0] - n[0] * u[1], n[2]) * 180) / Math.PI; })()`,
        );
        console.log(`    vague de ${w.crestM} m à ${w.awayM} m, au ${w.bearing} ; nez au ${cap}`);
        await t.around(w.bearing - cap + 12, 7, 30, 62);
        await t.ready(120_000);
        await t.wait(4000);
        await eclaire(t, [0.05, 0.3, 0.35, 0.55], 95, 2);
      },
      apres: async (t) => {
        await t.set({ damage: true });
      },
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

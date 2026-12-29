// The drones' guide: its pictures (scripts/guide-shots.ts drone). Launched as a player does — the pause's « En drone » screen —, flown by a
// fake Xbox pad (the height held by the right trigger), stopped in the air for each picture.
import type { ShotList, Tour } from "../guide-shots";

/** the page's helpers: a pad, a pilot's thumb holding a height, an arming, a stop when a condition is met */
const AIDE = `(() => {
  const pad = { index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)", connected: true, mapping: "standard",
    timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
  window.__pads = [pad];
  navigator.getGamepads = () => window.__pads;
  const G = (window.__g = { h: null, base: 0.3, i: 0, pad });
  const cl = (x, a, b) => Math.max(a, Math.min(b, x));
  G.btn = (i, v) => { const b = pad.buttons[i]; b.value = +v; b.pressed = v > 0.5; b.touched = v > 0; pad.timestamp = performance.now(); };
  G.axes = (o) => { for (const [k, v] of Object.entries(o)) pad.axes[Number(k)] = v; pad.timestamp = performance.now(); };
  setInterval(() => { const s = __bh.drone.state(); if (G.h === null || !s || !s.armed) return;
    const e = cl(G.h - (s.agl ?? 0), -6, 6); G.i = cl(G.i + e * 0.0015, -0.25, 0.25);
    const tilt = Math.max(0.6, Math.cos(s.pitchDeg * Math.PI / 180) * Math.cos(s.rollDeg * Math.PI / 180));
    G.btn(7, cl((G.base + G.i + 0.05 * e - 0.06 * s.climbMs) / Math.sqrt(tilt), 0.02, 1)); }, 20);
  G.tap = async (i) => { G.btn(i, 1); await G.wait(120); G.btn(i, 0); await G.wait(120); };
  G.wait = (ms) => new Promise((q) => setTimeout(q, ms));
  G.until = async (f, ms = 15000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { __bh.touch(); if (f(__bh.drone.state())) return true; await G.wait(8); } return false; };
  G.off = () => { G.h = null; G.i = 0; G.btn(7, 0); G.axes({ 0: 0, 1: 0, 2: 0, 3: 0 }); return 1; };
  G.arm = async () => { G.off(); __bh.camera.pilot.throttle = 0; await G.until((s) => !s.armingDisabled.includes("BOOTGRACE")); await G.wait(150);
    if (!__bh.drone.state().armed) __bh.drone.arm(false); await G.wait(150); __bh.drone.arm(true); return G.until((s) => s.armed, 3000); };
  return 1; })()`;

const wait = (t: Tour, ms: number) => t.wait(ms);
/** the image stopped where it is (no steps after: the drone would fly on) */
const fige = (t: Tour) => t.js("(__bh.freeze(true), __bh.touch(), 1)");
const libre = (t: Tour) => t.js("(__bh.freeze(false), window.__guideGel = false, __bh.settings.animate = true, __bh.touch(), 1)");
const vue = async (t: Tour, m: string) => {
  await t.js(`(__bh.settings.shipMount = "${m}", __bh.refresh(), __bh.camera.viewReset?.(), __bh.touch(), 1)`);
  await wait(t, 1700);
};
const autour = async (t: Tour, yaw: number, pitch: number, dist: number, fov: number) => {
  await vue(t, "around");
  await t.js(
    `(__bh.settings.fov = ${fov}, Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }), __bh.refresh(), __bh.touch(), 1)`,
  );
  await wait(t, 1500);
};
/** the view about the drone turned until the Eiffel Tower stands `off`° left of the image's middle (the view's own bearing, read on the
 *  GIS's camera — as scripts/title-art.ts does), `up`° looked up */
const viseTour = async (t: Tour, off: number, up: number, dist: number, fov: number) => {
  await autour(t, 0, -up, dist, fov);
  const ecart = await t.js<number>(`(async () => {
    const D = Math.PI / 180, wrap = (x) => (((x % 360) + 540) % 360) - 180;
    const cap = () => { const d = __bh.drone.state(), f = __bh.gis.camera().fwd;
      const sl = Math.sin(d.lat * D), cl = Math.cos(d.lat * D), so = Math.sin(d.lon * D), co = Math.cos(d.lon * D);
      return Math.atan2(-so * f[0] + co * f[1], -sl * co * f[0] - sl * so * f[1] + cl * f[2]) / D; };
    const but = () => { const d = __bh.drone.state(); return Math.atan2((2.2945 - d.lon) * Math.cos(d.lat * D), 48.8584 - d.lat) / D + ${off}; };
    const mets = async (yaw) => { Object.assign(__bh.camera.outside, { yaw, pitch: ${-up}, dist: ${dist} }); __bh.touch(); await __g.wait(700); return cap(); };
    let yaw = 0;
    const c0 = await mets(0);
    const sens = Math.sign(wrap((await mets(20)) - c0)) || 1;
    yaw = 20;
    for (let k = 0; k < 5; k++) { yaw = wrap(yaw + sens * wrap(but() - cap())); await mets(yaw); }
    return wrap(cap() - but()); })()`);
  console.log(`    la tour à ${off}° à gauche, à ${ecart.toFixed(1)}° près`);
};
/** the drone model set, set down again */
const modele = async (t: Tour, id: string) => {
  await libre(t);
  await t.js(`(__g.off(), __bh.settings.dronePreset = "${id}", __bh.touch(), 1)`);
  await wait(t, 300);
  await t.js("(__bh.drone.relaunch(), 1)");
  await t.app.waitFor(`(__bh.touch(), __bh.drone.state().airframe.id === "${id}")`, 10_000);
};
/** set down again, armed in Angle, held at `h` m */
const vole = async (t: Tour, h: number, base = 0.3, ms = 6000) => {
  await libre(t);
  await t.js("(__g.off(), __bh.drone.relaunch(), __bh.drone.mode('angle'), 1)");
  await wait(t, 400);
  const ok = await t.js<boolean>("__g.arm()");
  if (!ok) throw new Error(`pas armé : ${await t.js<string>("__bh.drone.state().armingDisabled.join(' ')")}`);
  await t.js(`(__g.base = ${base}, __g.h = ${h}, 1)`);
  await wait(t, ms);
};
const etat = async (t: Tour) =>
  console.log(
    `    ${await t.js<string>(`(() => { const s = __bh.drone.state(); return s ? [s.airframe.id, s.mode, s.armed ? "armé" : "désarmé", (s.agl ?? 0).toFixed(1) + " m", s.groundMs.toFixed(1) + " m/s", s.rollDeg.toFixed(0) + "°", s.pitchDeg.toFixed(0) + "°", JSON.stringify(s.race && { l: s.race.lap, g: s.race.gate, s: s.race.status })].join(" · ") : "—"; })()`)}`,
  );
/** the drone's screen of the pause */
const ecran = async (t: Tour) => {
  await libre(t);
  await t.app.press("Escape");
  await t.app.waitFor(`!!document.querySelector("[data-testid=pause]")`, 8000);
  await wait(t, 500);
  await t.app.click("[data-testid=pause-group-modes]");
  await t.app.waitFor(`!!document.querySelector("[data-testid=pause-mode-drone]")`, 5000);
  await wait(t, 400);
  await t.app.click("[data-testid=pause-mode-drone]");
  await t.app.waitFor(`!!document.querySelector(".tt-root [data-mode=drone]")`, 8000);
  await wait(t, 900);
};
/** a place launched from that screen, by a click */
const lance = async (t: Tour, drone: string, lieu: string) => {
  await t.app.click(`[data-testid=title-drone-${drone}]`);
  await wait(t, 500);
  await t.js(`(document.querySelector("[data-testid=title-drone-${lieu}]").scrollIntoView({ block: "center" }), 1)`);
  await wait(t, 400);
  await t.app.click(`[data-testid=title-drone-${lieu}]`);
  await t.app.waitFor(
    `(__bh.touch(), __bh.drone.state()?.flown === true && !document.querySelector(".tt-root [data-mode=drone]"))`,
    120_000,
  );
  await wait(t, 2500);
  await t.ready(100_000);
};
const jour = (t: Tour, d: string) =>
  t.js(`(__bh.game.setDate("${d}"), __bh.settings.wind = 0, __bh.settings.weather = "fair", __bh.refresh(), 1)`);
const reglages = async (t: Tour) => {
  await libre(t);
  // (the scene's own message gone: it lies over the title and the search)
  await t.app.waitFor(`!document.querySelector(".sp-toast")`, 15_000);
  await t.js(`(__bh.ui.open("player-settings"), 1)`);
  await t.app.waitFor(`!!document.querySelector("[data-testid=settings]")`, 10_000);
  await t.app.click("[data-testid=settings-tab-controls]");
  await t.app.waitFor(`!!document.querySelector('[data-testid=settings] [data-key="dronePreset"]')`, 8000);
};
const ligne = async (t: Tour, key: string) => {
  await t.js(
    `(() => { const e = document.querySelector('[data-testid=settings] [data-key="${key}"]'); e.scrollIntoView({ block: "center" }); e.focus(); return 1; })()`,
  );
  await wait(t, 600);
};
/** every screen closed. The pads' first by their buttons: an Escape that stops a calibration takes their screen off the Escape stack
 *  (ui/pads-screen.ts), and no other one closes it — nor gives the sticks back */
const ferme = async (t: Tour) => {
  let calme = 0;
  for (let i = 0; i < 16 && calme < 2; i++) {
    const fait = await t.js<string>(`(() => { const q = (s) => document.querySelector(s);
      const b = q("[data-testid=radio-cal-cancel]") ?? q("[data-testid=pads-back]") ?? q("[data-testid=controls-back]");
      if (b) { b.click(); return "clic"; }
      return q("[data-testid=settings], [data-testid=pause], [data-testid=drone-profiles], .k-modal") ? "echap" : ""; })()`);
    if (fait === "echap") await t.app.press("Escape");
    calme = fait ? 0 : calme + 1;
    await wait(t, 350);
  }
  if (calme < 2) throw new Error("un écran reste ouvert");
};
const manettes = async (t: Tour) => {
  await libre(t);
  await ferme(t);
  await t.app.press("Escape");
  await t.app.waitFor(`!!document.querySelector("[data-testid=pause-group-settings]")`, 5000);
  await wait(t, 300);
  await t.app.click("[data-testid=pause-group-settings]");
  await t.app.click("[data-testid=pause-controls]");
  await t.app.waitFor(`!!document.querySelector("[data-testid=controls]")`, 5000);
  await t.app.click("[data-testid=controls-pads]");
  await t.app.waitFor(`!!document.querySelector("[data-testid=pads]")`, 5000);
};
const PRES: [string, string, number][] = [
  ["pres-5pouces", "fpv5-freestyle", 0.176],
  ["pres-whoop", "whoop-65", 0.05],
  ["pres-cinewhoop", "cinewhoop-3", 0.105],
  ["pres-7pouces", "longrange-7", 0.236],
  ["pres-photo250", "photo-250", 0.242],
  ["pres-photo720", "photo-720", 0.327],
];
let flypad: { stop: () => void } | null = null;

export default {
  debut: async (t) => {
    await t.js(AIDE);
    await t.set({
      droneThrottle: "trigger",
      droneStickMode: "2",
      droneMap: true,
      droneMapRange: 100,
      damage: false,
      wind: 0,
      weather: "fair",
      dronePreset: "fpv5-freestyle",
    });
  },
  shots: [
    {
      name: "titre-drone",
      vite: true,
      do: async (t) => {
        await ecran(t);
        await wait(t, 1200);
      },
    },
    {
      name: "depart",
      avant: "titre-drone",
      do: async (t) => {
        await lance(t, "fpv5-freestyle", "drone-paris");
        await jour(t, "2026-06-21T08:40:00Z");
        await t.js("(__bh.drone.relaunch(), 1)");
        await vue(t, "cockpit");
        await t.ready(60_000);
        await wait(t, 4000);
        await etat(t);
        await t.pieces();
      },
    },
    ...PRES.map(([name, id, r]) => ({
      name,
      avant: "depart",
      nu: true,
      coupe: { x: 360, y: 140, w: 1200, h: 800 },
      do: async (t: Tour) => {
        await modele(t, id);
        const d = Math.max(0.42, r * 4.5);
        await autour(t, 152, 20, d, Math.min(60, (2 * Math.atan((1.75 * r) / d) * 180) / Math.PI));
        await wait(t, 800);
      },
    })),
    {
      name: "osd-fpv",
      avant: "depart",
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        await t.js("(__bh.settings.fov = 60, 1)");
        await vue(t, "cockpit");
        await vole(t, 19, 0.3, 5000);
        await t.js("(__g.axes({ 2: 0.25, 3: -0.3 }), 1)");
        await wait(t, 1500);
        await t.js("(__g.axes({ 2: -0.25 }), 1)");
        await wait(t, 1500);
        await t.js("(__g.axes({ 2: 0.1, 3: -0.42 }), 1)");
        await wait(t, 6000);
        await fige(t);
        await etat(t);
        await t.pieces();
      },
      apres: async (t) => (await libre(t), void (await t.js("(__g.axes({ 2: 0, 3: 0 }), 1)"))),
    },
    {
      name: "poursuite",
      avant: "osd-fpv",
      do: async (t) => {
        await t.js("(__g.h = 22, 1)");
        await vue(t, "chase");
        await wait(t, 800);
        await t.js("(__g.axes({ 2: 0.15, 3: -0.35 }), 1)");
        await wait(t, 2200);
        await fige(t);
        await etat(t);
      },
      apres: async (t) => (await libre(t), void (await t.js("(__g.axes({ 2: 0, 3: 0 }), 1)"))),
    },
    {
      name: "carte",
      avant: "osd-fpv",
      do: async (t) => {
        await vue(t, "cockpit");
        await t.js("(__g.h = 45, __g.axes({ 0: 0.35, 3: -0.4 }), 1)");
        await wait(t, 7000);
        await t.js("(__g.h = 80, __g.axes({ 0: -0.4, 3: -0.4 }), 1)");
        await wait(t, 7000);
        await t.js("(__g.h = 20, __g.axes({ 0: 0, 3: -0.3 }), 1)");
        await wait(t, 3000);
        await t.js("(__bh.settings.droneMapRange = 200, 1)");
        await t.app.press("KeyM", "m");
        await wait(t, 5000);
        await fige(t);
        await etat(t);
      },
      apres: async (t) => {
        await libre(t);
        await t.app.press("KeyM", "m");
        await t.js("(__g.axes({ 0: 0, 2: 0, 3: 0 }), __bh.settings.droneMapRange = 100, 1)");
      },
    },
    {
      name: "heros",
      avant: "depart",
      nu: true,
      // (the drone at the middle of the view: at two thirds of this cut, the whole tower on its left)
      coupe: { x: 0, y: 0, w: 1440, h: 810 },
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        // (the morning's sun, from the right: the ground lit, no black foreground)
        await jour(t, "2026-06-21T06:40:00Z");
        await vole(t, 22, 0.3, 5000);
        // (its nose turned to the camera, a third aside)
        await t.js(
          "(async () => { __g.axes({ 0: 0.4 }); await __g.until((s) => { const d = (((s.headingDeg - 125) % 360) + 540) % 360 - 180; return Math.abs(d) < 12; }, 9000); __g.axes({ 0: 0 }); return 1; })()",
        );
        await wait(t, 1200);
        await viseTour(t, 22, 10, 0.61, 66);
        await t.js("(__g.axes({ 2: 0.15, 3: -0.3 }), 1)");
        await wait(t, 700);
        await fige(t);
        await etat(t);
        await t.ready(40_000);
      },
      apres: async (t) => {
        await libre(t);
        await t.js("(__g.axes({ 2: 0, 3: 0 }), __bh.settings.fov = 60, 1)");
        await jour(t, "2026-06-21T08:40:00Z");
      },
    },
    {
      name: "flip",
      avant: "depart",
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        await jour(t, "2026-06-21T08:40:00Z");
        await vue(t, "chase");
        await vole(t, 14, 0.3, 6000);
        await t.js(`(async () => { __bh.drone.mode("acro"); await __g.wait(250); __g.h = null; __g.btn(7, 0.75); await __g.wait(250); __g.btn(7, 0.3); __g.axes({ 2: 1 });
          await __g.until((s) => s.rollDeg > 128 && s.rollDeg < 172, 3000); __bh.freeze(true); __g.axes({ 2: 0 }); return 1; })()`);
        await etat(t);
      },
      apres: async (t) => {
        await t.js("(__bh.drone.mode('angle'), __g.h = 14, 1)");
        await libre(t);
      },
    },
    {
      name: "tortue",
      avant: "depart",
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        // (close: in the chase, three metres off, it is a speck. The refusal's blink held lit)
        await t.js(
          `(document.head.append(Object.assign(document.createElement("style"), { id: "guide-fixe", textContent: ".dosd-warn { animation: none !important }" })), 1)`,
        );
        await autour(t, 150, 24, 0.85, 40);
        await wait(t, 5500);
        await t.js("(() => { const F = __bh.camera.droneRun.flight; F.state.q.set([0, 1, 0, 0]); F.state.p[2] += 0.08; return 1; })()");
        await wait(t, 1500);
        await t.app.press("KeyU", "u");
        await wait(t, 6500);
        await etat(t);
      },
      apres: async (t) =>
        void (await t.js(
          `(document.querySelector("#guide-fixe")?.remove(), __bh.settings.fov = 60, __bh.drone.arm(false), __bh.drone.relaunch(), 1)`,
        )),
    },
    {
      name: "menu-modeles",
      avant: "depart",
      vite: true,
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        await vue(t, "chase");
        await wait(t, 5000);
        await t.app.click("[data-testid=tb-craft-btn]");
        await wait(t, 700);
        await t.pieces();
      },
      apres: async (t) => void (await t.app.click("[data-testid=tb-craft-btn]")),
    },
    {
      name: "roue",
      avant: "depart",
      vite: true,
      do: (t) => t.wheel(),
      apres: (t) => t.close(),
    },
    {
      // (a tablet's page: 1280 × 720 at 1.5, the picture's own size)
      name: "tactile",
      avant: "depart",
      do: async (t) => {
        await modele(t, "photo-720");
        await vue(t, "cockpit");
        const page = (width: number, height: number, deviceScaleFactor: number, mobile: boolean) =>
          t.app.cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile });
        await page(1280, 720, 1.5, true);
        await t.app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
        await t.app.waitFor(`document.querySelector("[data-testid=tf-arm]")?.offsetParent != null`, 10_000);
        if (!(await t.js<boolean>("__g.arm()"))) throw new Error("pas armé");
        await t.js("(__bh.camera.touchInput.climb = 0.7, 1)");
        await t.app.waitFor("(__bh.touch(), (__bh.drone.state().agl ?? 0) > 14)", 30_000);
        await t.js("(__bh.camera.touchInput.climb = 0, 1)");
        await wait(t, 3000);
        await t.ready(60_000);
        await fige(t);
        await etat(t);
        await t.pieces();
      },
      apres: async (t) => {
        await t.app.cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
        await t.app.cdp.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
        await libre(t);
        await t.js("(__g.off(), 1)");
      },
    },
    {
      name: "course-fpv",
      avant: "depart",
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        await vue(t, "cockpit");
        console.log(`    ${await t.js<string>(`__bh.drone.race("champ-de-mars")`)}`);
        await t.app.waitFor("(__bh.touch(), __bh.drone.state().race.ready)", 30_000);
        console.log(`    ${await t.js<string>("__bh.drone.demo(true)")}`);
        await t.app.waitFor("(__bh.touch(), __bh.drone.state().race?.status === 'run' && __bh.drone.state().race.gate === 1)", 40_000);
        await wait(t, 5200);
        await fige(t);
        await etat(t);
      },
      apres: async (t) => void (await libre(t)),
    },
    {
      name: "course-fantome",
      avant: "course-fpv",
      do: async (t) => {
        await vue(t, "chase");
        await t.app.waitFor("(__bh.touch(), __bh.drone.state().race?.lapTimes.length >= 1)", 120_000);
        await wait(t, 700);
        await t.app.waitFor("(__bh.touch(), __bh.drone.state().race?.gate === 2)", 40_000);
        // (the demonstration flies its lap again to the centimetre, its ghost inside it: past the gate, the pad takes over and brakes,
        // the ghost goes on — stopped when it is 3.5 m further)
        const loin =
          await t.js<number>(`(async () => { await __g.wait(1300); __bh.drone.demo(false); __g.base = 0.25; __g.h = 2.3; __g.axes({ 3: 0.35 });
          const ici = () => __bh.drone.state().race?.ghost, p0 = ici(); let d = 0;
          await __g.until(() => { const p = ici(); d = p && p0 ? Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]) : 0; return d > 3.5; }, 6000);
          __bh.freeze(true); __g.axes({ 3: 0 }); return d; })()`);
        console.log(`    fantôme : ${loin.toFixed(1)} m parcourus depuis la reprise`);
        await fige(t);
        await etat(t);
      },
      apres: async (t) => {
        await libre(t);
        await t.js("(__g.off(), __bh.drone.demo(false), __bh.drone.race(null), __bh.drone.relaunch(), 1)");
      },
    },
    {
      name: "panneau",
      avant: "depart",
      vite: true,
      do: async (t) => {
        await libre(t);
        await t.js("(__bh.flight.challenges.open(), 1)");
        await t.app.waitFor(`!!document.querySelector('[data-testid="chp-lesson-hover"]')`, 8000);
        await wait(t, 700);
      },
      apres: (t) => t.close(),
    },
    {
      name: "lecon-carre",
      avant: "depart",
      do: async (t) => {
        await modele(t, "fpv5-freestyle");
        console.log(`    ${await t.js<string>(`__bh.drone.lesson("square")`)}`);
        await vue(t, "chase");
        await t.js("(__g.arm())");
        await t.js("(__g.base = 0.3, __g.h = 2.1, 1)");
        await wait(t, 6500);
        await fige(t);
        await etat(t);
      },
      apres: async (t) => {
        await libre(t);
        await t.js("(__g.off(), __bh.drone.lesson(null), __bh.drone.relaunch(), 1)");
      },
    },
    {
      name: "reglages-drone",
      vite: true,
      do: async (t) => {
        await reglages(t);
        await ligne(t, "droneThrottle");
      },
      apres: ferme,
    },
    {
      name: "reglages-rates",
      vite: true,
      do: async (t) => {
        await t.set({ droneRollRate: 90, droneRollExpo: 20 });
        await reglages(t);
        await ligne(t, "droneRollRate");
      },
      apres: async (t) => {
        await ferme(t);
        await t.set({ droneRollRate: 67, droneRollExpo: 0 });
      },
    },
    {
      name: "diff",
      vite: true,
      do: async (t) => {
        await reglages(t);
        await t.app.click("[data-testid=settings-drone-profiles]");
        await t.app.waitFor(`!!document.querySelector("[data-testid=drone-profiles]")`, 5000);
        await t.js(`(document.querySelector("[data-testid=drone-profiles-name]").focus(), 1)`);
        await t.app.type("Mon freestyle");
        await t.app.click("[data-testid=drone-profiles-save]");
        await wait(t, 300);
        await t.js(`(document.querySelector("[data-testid=drone-profiles-diff]").focus(), 1)`);
        await t.app.type(
          "# diff\n\n# master\nset gyro_lpf1_dyn_min_hz = 300\nset debug_mode = GYRO_SCALED\n\nprofile 0\nset p_roll = 52\nset d_roll = 38\nset f_pitch = 140\n\nrateprofile 0\nset roll_rc_rate = 12\nset roll_srate = 85\nset roll_expo = 25\n",
        );
        await t.app.click("[data-testid=drone-profiles-diff-take]");
        await wait(t, 6000);
      },
      apres: async (t) => {
        await t.js("(__bh.drone.profile('delete', 'Mon freestyle'), __bh.drone.resetTuning(), 1)");
        await ferme(t);
      },
    },
    {
      name: "radio",
      vite: true,
      do: async (t) => {
        await t.js(`(() => { const REST = [0, 0, -1, 0, -1, -1, -1, 0];
          const pad = { index: 0, id: "EdgeTX RadioMaster TX16S Joystick (Vendor: 1209 Product: 4f54)", connected: true, mapping: "", timestamp: 0, axes: REST.slice(),
            buttons: Array.from({ length: 8 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: null };
          window.__rad = pad; window.__REST = REST; window.__pads = [pad]; return 1; })()`);
        await manettes(t);
        await t.app.waitFor(`!!document.querySelector('[data-testid="pads-dev-1209:4f54"]')`, 6000);
        await t.app.click('[data-testid="pads-dev-1209:4f54"]');
        await t.app.waitFor(`!!document.querySelector("[data-testid=radio-calibrate]")`, 5000);
        await t.app.click("[data-testid=radio-calibrate]");
        const mets = async (o: Record<number, number>) => {
          await t.js(
            `(window.__rad.axes = window.__REST.map((v, i) => (${JSON.stringify(o)})[i] ?? v), window.__rad.timestamp = performance.now(), 1)`,
          );
          await wait(t, 200);
        };
        const suivant = async () => (await t.app.click("[data-testid=radio-cal-next]"), await wait(t, 150));
        await mets({});
        await suivant();
        await mets({ 0: -1, 1: -1, 2: -1, 3: -1 });
        await mets({ 0: 1, 1: 1, 2: 1, 3: 1 });
        await mets({});
        await suivant();
        for (const i of [2, 0, 1, 3, 4]) {
          await mets({ [i]: 1 });
          await suivant();
          await mets({});
        }
        await mets({ 5: 0 });
        await mets({ 5: 1 });
        await wait(t, 300);
      },
      apres: async (t) => {
        await ferme(t);
        await t.js("(window.__pads = [__g.pad], 1)");
      },
    },
    {
      name: "flypad",
      vite: true,
      do: async (t) => {
        const srv = Bun.serve({
          port: 0,
          fetch: (req, s) => (s.upgrade(req, { data: undefined }) ? undefined : new Response("Flypad Studio")),
          websocket: {
            open(ws) {
              ws.send(JSON.stringify({ type: "link", status: "connected", device: "FLYPAD" }));
              ws.send(JSON.stringify({ type: "battery", level: 64 }));
              ws.subscribe("s");
            },
            message() {},
          },
        });
        const tick = setInterval(
          () =>
            srv.publish(
              "s",
              JSON.stringify({
                type: "state",
                connected: true,
                left: { x: 0, y: 0.35 },
                right: { x: 0.2, y: 0.5 },
                buttons: { A: false, R1: true },
              }),
            ),
          60,
        );
        flypad = { stop: () => (clearInterval(tick), srv.stop(true)) };
        await t.js(`(window.__pads = [], __bh.flypad.connect("ws://localhost:${srv.port}/ws"))`);
        await wait(t, 1500);
        await manettes(t);
        await wait(t, 800);
        await t.js(`(document.querySelector('[data-testid^="pads-dev-"]')?.click(), 1)`);
        await wait(t, 600);
        await t.pieces();
      },
      apres: async (t) => {
        await ferme(t);
        await t.js("(__bh.flypad.disconnect(), localStorage.removeItem('kerr.flypad.url'), window.__pads = [__g.pad], 1)");
        flypad?.stop();
      },
    },
    {
      name: "photo-nacelle",
      do: async (t) => {
        await ferme(t);
        await t.js("(window.__pads = [__g.pad], __g.off(), 1)");
        await ecran(t);
        await lance(t, "photo-720", "drone-paris");
        await jour(t, "2026-06-21T08:40:00Z");
        await vue(t, "cockpit");
        // (over the Champ-de-Mars: at the lac Blanc the drone is found on its back before it is armed — PROBLEMES-A-REGLER)
        const essai =
          await t.js<number>(`(async () => { const D = Math.PI / 180, image = () => new Promise((q) => requestAnimationFrame(q));
          await __g.until((s) => !s.armingDisabled.includes("BOOTGRACE"), 12_000);
          for (let k = 0; k < 9; k++) { __g.off();
            __bh.drone.relaunch();
            for (let n = 0; n < 3; n++) { __bh.touch(); await image(); }
            __bh.drone.arm(true);
            if (!(await __g.until((s) => s.armed, 1200))) { __bh.drone.arm(false); await __g.wait(200); continue; }
            __g.axes({ 1: -1 });
            if (await __g.until((s) => !s.armed || (s.agl ?? 0) > 40, 40_000) && __bh.drone.state().armed) return k;
            __g.axes({ 1: 0 }); __bh.drone.arm(false); await __g.wait(200); }
          return -1; })()`);
        await etat(t);
        if (essai < 0) throw new Error(`pas en l'air : ${await t.js<string>("__bh.drone.state().armingDisabled.join(' ')")}`);
        console.log(`    en l'air au ${essai + 1}ᵉ essai`);
        await t.js("(__g.axes({ 1: 0 }), __bh.drone.gimbal(-8), 1)");
        await wait(t, 3000);
        await t.js("(__g.axes({ 3: -0.7 }), 1)");
        await wait(t, 3500);
        await t.js("(__g.axes({ 3: 0 }), 1)");
        await wait(t, 4000);
        await t.ready(60_000);
        await fige(t);
        await etat(t);
        await t.pieces();
      },
      apres: async (t) => void (await libre(t)),
    },
    {
      name: "photo-poursuite",
      avant: "photo-nacelle",
      nu: true,
      do: async (t) => {
        if (!(await t.js<boolean>("(__bh.drone.state().armed && (__bh.drone.state().agl ?? 0) > 20)")))
          throw new Error("le drone n'est pas en l'air");
        await autour(t, 50, -2, 1.4, 50);
        await t.js("(__g.axes({ 3: -0.8 }), 1)");
        await wait(t, 1600);
        await fige(t);
        await etat(t);
      },
      apres: async (t) => (await libre(t), void (await t.js("(__g.off(), 1)"))),
    },
  ],
} satisfies ShotList;

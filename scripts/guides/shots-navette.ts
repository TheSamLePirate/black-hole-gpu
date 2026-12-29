// The Space Shuttle's guide: its pictures (scripts/guide-shots.ts navette). The scenes are those its e2e set: shuttle-launch, launch-cameras,
// shuttle.e2e, shuttle-arm, shuttle-docking, shuttle-night, shuttle-bailout, title-ship.
import type { ShotList, Tour } from "../guide-shots";

type V3 = [number, number, number];

/** the tour's own settings again: a scene applied brings its own */
const soigne = (t: Tour, o: Record<string, unknown> = {}) =>
  t.set({
    showFps: false,
    dynamicResolution: false,
    pixelRatio: 1,
    dof: false,
    motionBlur: 0,
    traffic: false,
    autosave: false,
    keyHints: false,
    voice: false,
    subtitles: false,
    earthPipeline: "raster",
    earthScenery: "high",
    earthSurface: "satellite",
    ...o,
  });
/** flown at fixed steps until `cond` (c: the camera's controller), `most` seconds of flight at the most */
const vole = async (t: Tour, cond: string, most: number) => {
  for (let left = most * 30; left > 0; left -= 450) {
    const r = await t.js<string>(`(async () => { const c = __bh.camera, done = () => !!(${cond});
      for (let i = 0; i < 450 && !done(); i++) { __bh.step(1 / 30); if (i % 45 === 44) await new Promise((q) => requestAnimationFrame(q)); }
      return c.airFlight.failure ? "perdue : " + c.airFlight.failure : done() ? "oui" : ""; })()`);
    if (r === "oui") return;
    if (r) throw new Error(`${r} (${cond})`);
  }
  throw new Error(`jamais : ${cond}`);
};
const scene = async (t: Tour, nom: string) => {
  await t.js(`(__bh.freeze(false), window.__guideGel = false, __bh.game.preset(${JSON.stringify(nom)}), 1)`);
  await t.wait(1500);
  await t.app.waitFor(`__bh.camera.piloting && __bh.fleet.active === "shuttle" && !!__bh.renderer.ship.meshes["shuttle"]`, 90_000);
  await soigne(t);
};
/** the pad, by a date; the pieces there */
const pas = async (t: Tour, date = "2011-07-08T15:20:00Z") => {
  await scene(t, "Kennedy: the Space Shuttle on launch pad 39A");
  await t.app.waitFor(
    `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k]) && !!__bh.renderer.ship.families.get("pad")?.pipe`,
    90_000,
  );
  await t.js(
    `(() => { __bh.game.setDate(${JSON.stringify(date)}); __bh.settings.weather = "fair"; __bh.camera.padPlace("lc39a"); __bh.step(1 / 30); return 1; })()`,
  );
  await t.freeze();
};
/** an eye standing at the pad, looking at a point: east, north, up from it [m] */
const oeil = async (t: Tour, from: V3, at: V3, fov: number) => {
  await t.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = "free"; __bh.settings.fov = ${fov}; __bh.refresh(); __bh.step(1 / 60);
    c.pads.eye = { from: ${JSON.stringify(from)}, at: ${JSON.stringify(at)} }; for (let i = 0; i < 4; i++) __bh.step(1 / 60); return 1; })()`);
  await t.ready(30_000);
};
const sansOeil = (t: Tour) => t.js(`((__bh.camera.pads.eye = null), 1)`).then(() => {});
/** the climb's clock [s] */
const horloge = (s: number) => `(c.ascent ? c.ascent.t : (c.pads.count?.t ?? -999)) >= ${s}`;
/** the cabin's drawing there: its mesh, its maps, its displays */
const poste = (t: Tour) =>
  t.app.waitFor(
    `(__bh.touch(), !!__bh.renderer.ship.deckMats && !!__bh.renderer.ship.shuttleDeckMaps && !!__bh.renderer.shuttleDu && !!__bh.renderer.ship.families.get("shuttle-deck")?.pipe)`,
    90_000,
  );
/** an eye anywhere in the cabin, its look [° right, up], its lens */
const cabine = async (t: Tour, eye: V3, yaw: number, pitch: number, fov: number) => {
  await t.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = "cabin"; __bh.refresh(); __bh.step(1 / 60); c.mountAnim = null;
    c.cabinCam.eye = ${JSON.stringify(eye)}; c.setLook(${yaw}, ${pitch}); c.setFov?.(${fov}); __bh.settings.fov = ${fov}; __bh.refresh(); return 1; })()`);
  await poste(t);
  await t.settle();
};
/** the look turned to a control of the deck, from a place of the cabin */
const vise = async (t: Tour, quoi: string, eye: V3, fov: number) => {
  await cabine(t, eye, 0, 0, fov);
  const p = await t.js<V3 | null>(`__bh.a320DeckAt(${JSON.stringify(quoi)})?.p ?? null`);
  if (!p) throw new Error(`pas de commande ${quoi}`);
  const d = p.map((x, k) => x - eye[k]!) as V3;
  await cabine(t, eye, (Math.atan2(-d[0], d[2]) * 180) / Math.PI, (Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180) / Math.PI, fov);
};
/** the commander's own view */
const siege = async (t: Tour, yaw = 0, pitch = 0, fov = 60) => {
  await t.js(`(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset?.(); __bh.step(1 / 60); return 1; })()`);
  await poste(t);
  await t.look(yaw, pitch, fov);
};
/** the pages of the computers' displays: [display, SPEC] typed on their keyboards */
const pages = (t: Tour, l: [ecran: string, dps: number, spec: string][]) =>
  t.js(`(() => { const p = __bh.shuttleDeck.pages; for (const [e, n, s] of ${JSON.stringify(l)}) { p.mdu[e] = { show: "dps", menu: "dps" };
    if (s) { p.key(n, "SPEC"); for (const c of s) p.key(n, c); p.key(n, "PRO"); } } return 1; })()`);
/** in orbit, by day: a place of the orbit under the Sun */
const orbite = async (t: Tour) => {
  await t.js(`(() => { __bh.freeze(false); __bh.camera.shuttleBay = false; __bh.game.setDate("2026-06-21T17:00:00Z");
    __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: 0 }); return 1; })()`);
  await t.freeze();
  await t.js(`(() => { let best = 0, h = 999; for (let nu = 0; nu < 360; nu += 20) { __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu }); __bh.step(1 / 30);
      const g = __bh.camera.geoNow(); if (!g) continue; const s = Math.hypot(((g.lon + 40 + 540) % 360) - 180, g.lat - 20); if (s < h) { h = s; best = nu; } }
    __bh.game.orbit("earth", { altKm: 340, inc: 28.5, nu: best }); __bh.camera.shuttleBay = true; return best; })()`);
  await t.step(20);
  await t.js(`(() => { __bh.camera.pilot.setHold("prograde"); __bh.camera.shuttleDap("lvlh"); return 1; })()`);
  // (the doors: sixty-three seconds)
  await t.step(30 * 70);
};

export default {
  debut: async (t) => {
    await t.craft("shuttle");
    await soigne(t);
    await t.app.waitFor(`!!__bh.renderer.ship.shuttle && !!__bh.renderer.ship.shuttleMaps`, 90_000);
  },
  shots: [
    // ---- the pad and the climb
    {
      name: "pas-de-tir",
      nu: true,
      do: async (t) => {
        await pas(t);
        await t.step(20);
        await t.around(38, 4, 190, 45);
        await t.ready();
      },
    },
    {
      name: "carte-du-pas",
      vite: true,
      do: async (t) => {
        await pas(t);
        await t.js(`(__bh.game.pad("start", { from: 540 }), 1)`);
        await t.step(60);
        await t.js(`(__bh.game.pad("hold"), 1)`);
        await t.around(150, 10, 150, 45);
        await t.ready();
        await t.pieces();
      },
    },
    {
      name: "heros",
      nu: true,
      do: async (t) => {
        await pas(t, "2011-07-08T11:05:00Z");
        await t.js(`(__bh.game.pad("start", { from: 31 }), 1)`);
        await vole(t, horloge(3.6), 60);
        await oeil(t, [330, 170, 12], [38, -74, 52], 34);
      },
      apres: sansOeil,
    },
    {
      name: "decollage",
      avant: "heros",
      nu: true,
      do: async (t) => {
        await vole(t, horloge(6.5), 20);
        await oeil(t, [620, -780, 4], [0, 0, 130], 26);
      },
      apres: sansOeil,
    },
    {
      name: "siege-montee",
      avant: "heros",
      do: async (t) => {
        await vole(t, horloge(50), 80);
        await siege(t, 8, -14, 72);
        await t.pieces();
      },
    },
    {
      name: "separation",
      avant: "siege-montee",
      nu: true,
      do: async (t) => {
        await t.around(110, 6, 150, 45);
        // (their small motors' smoke gone: 125.2 s drew it cut along a plane)
        await vole(t, horloge(130), 120);
        await t.js(`(Object.assign(__bh.camera.outside, { yaw: 118, pitch: 12, dist: 190 }), __bh.step(1 / 60), 1)`);
      },
    },
    {
      name: "panne-moteur",
      avant: "separation",
      do: async (t) => {
        await vole(t, horloge(150), 60);
        await t.js(`(__bh.camera.ascentOut(1), 1)`);
        await vole(t, horloge(154), 20);
        await t.around(150, -4, 95, 45);
        await t.pieces();
      },
    },
    // ---- on orbit: outside, the deck
    {
      name: "orbite-soute",
      nu: true,
      do: async (t) => {
        await orbite(t);
        await t.around(35, 48, 52, 40);
        await t.ready();
      },
    },
    {
      name: "poste-avant",
      avant: "orbite-soute",
      nu: true,
      do: async (t) => {
        await cabine(t, [0, 5.3, 10.95], 0, -14, 78);
        await t.wait(1500);
      },
    },
    { name: "plafond", avant: "orbite-soute", nu: true, do: (t) => cabine(t, [0, 5.05, 11.5], 0, 52, 64) },
    { name: "pylone", avant: "orbite-soute", nu: true, do: (t) => cabine(t, [0, 5.25, 11.55], 0, -62, 62) },
    {
      name: "ecrans",
      avant: "orbite-soute",
      nu: true,
      do: async (t) => {
        await pages(t, [
          ["C1", 1, "66"],
          ["C3", 3, "86"],
          ["C4", 2, "78"],
        ]);
        await t.step(5);
        await cabine(t, [0, 5.1, 11.75], 0, -19, 52);
      },
    },
    { name: "clavier", avant: "orbite-soute", nu: true, do: (t) => vise(t, "key_5", [0.05, 5.0, 11.75], 24) },
    { name: "panneau-r2", avant: "orbite-soute", nu: true, do: (t) => vise(t, "apu-operate-1", [-0.55, 5.1, 11.75], 48) },
    { name: "panneau-o6", avant: "orbite-soute", nu: true, do: (t) => cabine(t, [0.45, 5.0, 11.6], 0, 52, 40) },
    { name: "arriere", avant: "orbite-soute", nu: true, do: (t) => cabine(t, [0, 5.2, 11.5], 180, 4, 78) },
    {
      name: "roue",
      avant: "orbite-soute",
      vite: true,
      do: async (t) => {
        await t.around(35, 30, 52, 45);
        await t.wheel();
      },
      apres: (t) => t.close(),
    },
    {
      name: "roue-navette",
      avant: "orbite-soute",
      vite: true,
      do: async (t) => {
        await t.wheel("Tout automatique");
      },
      apres: (t) => t.close(),
    },
    {
      name: "hud-orbite",
      avant: "orbite-soute",
      do: async (t) => {
        await siege(t, 0, -4, 66);
        await t.pieces();
      },
    },
    // ---- the way home
    {
      name: "plasma",
      nu: true,
      do: async (t) => {
        await t.js(`(() => { __bh.freeze(false); __bh.camera.shuttleBay = false; __bh.settings.weather = "fair"; __bh.settings.wind = 0;
          const c = __bh.camera; __bh.game.setDate("2026-06-21T15:00:00Z"); __bh.game.glideTo("Edwards"); const site = c.entrySite;
          c.pilot.setAuto("none"); __bh.game.orbit("earth", { altKm: 340, inc: 51.6, nu: 0 }); c.entrySite = site; c.pilot.setAuto("entry"); return 1; })()`);
        await t.app.waitFor(`__bh.camera.entryRun?.phase === "wait"`, 40_000);
        await t.freeze();
        await vole(t, `c.entryRun?.phase === "entry" && (c.airFlight.last?.out.mach ?? 99) < 23.5 && c.airFlight.last.h < 78e3`, 9000);
        await t.around(118, 10, 46, 40);
        await t.ready(25_000);
      },
    },
    {
      name: "rentree-siege",
      avant: "plasma",
      do: async (t) => {
        await vole(t, `(c.airFlight.last?.out.mach ?? 99) < 15 && Math.abs(c.entryRun?.bankFlown ?? 0) > 0.7`, 900);
        await siege(t, 0, -16, 74);
        await t.pieces();
      },
    },
    {
      name: "hud-finale",
      do: async (t) => {
        await t.js(`(() => { __bh.freeze(false); __bh.camera.shuttleBay = false; __bh.settings.weather = "fair"; __bh.settings.wind = 0;
          __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.glideTo("Edwards"); return 1; })()`);
        await t.wait(1500);
        await t.freeze();
        await vole(t, `c.entryRun?.app?.final && c.entryRun.app.agl < 2100`, 500);
        await siege(t, 0, -4, 60);
        await t.ready(40_000);
        await t.pieces();
      },
    },
    { name: "tete-haute", avant: "hud-finale", nu: true, do: (t) => cabine(t, [0.6, 5.16, 11.98], 0, -3, 30) },
    {
      name: "toucher",
      avant: "hud-finale",
      nu: true,
      do: async (t) => {
        await t.around(118, 6, 46, 40);
        await vole(t, `c.rolling && (c.gearLast?.contact ?? 0) >= 2`, 120);
        await t.js(`(Object.assign(__bh.camera.outside, { yaw: 118, pitch: 5, dist: 46 }), __bh.step(1 / 60), 1)`);
        await t.ready(25_000);
      },
    },
    {
      name: "parachute",
      avant: "toucher",
      nu: true,
      do: async (t) => {
        await vole(t, `c.shuttle.chute === "full" && c.shuttle.chuteT > 1.5`, 30);
        await t.js(`(Object.assign(__bh.camera.outside, { yaw: 78, pitch: 9, dist: 118 }), 1)`);
        await t.step(3);
        await t.ready(25_000);
      },
    },
    {
      name: "nuit-finale",
      do: async (t) => {
        await t.js(`(() => { __bh.freeze(false); __bh.game.setDate("2026-06-21T04:30:00Z"); __bh.game.glideTo("Kennedy"); return 1; })()`);
        await t.wait(1500);
        await t.freeze();
        await vole(t, `c.entryRun?.app?.final && c.entryRun.app.agl < 420`, 600);
        await siege(t, 0, -3, 42);
        await t.ready(25_000);
      },
    },
    // ---- the station
    {
      name: "iss-approche",
      nu: true,
      do: async (t) => {
        await scene(t, "Earth: the Space Shuttle docking to the ISS");
        await t.freeze();
        await t.step(5);
        await t.js(`(__bh.camera.pilot.setAuto("dock"), 1)`);
        await vole(t, `c.dockAuto?.rdv?.phase === "flip" && c.dockAuto.rdv.turned > 1.4`, 600);
        await t.js(
          `(() => { Object.assign(__bh.settings, { shipMount: "director", cineShot: "auto" }); __bh.refresh(); __bh.camera.viewReset?.(); __bh.rdvCam("window"); return 1; })()`,
        );
        await t.step(40);
        await t.ready(30_000);
      },
      apres: async (t) => void (await t.js(`(__bh.rdvCam(null), 1)`)),
    },
    {
      name: "iss-axe",
      avant: "iss-approche",
      nu: true,
      do: async (t) => {
        await vole(t, `(c.dockInfo?.range ?? 999) < 24`, 900);
        await t.js(
          `(() => { Object.assign(__bh.settings, { shipMount: "director", cineShot: "auto" }); __bh.refresh(); __bh.camera.viewReset?.(); __bh.rdvCam("profile"); return 1; })()`,
        );
        await t.step(40);
        await t.ready(30_000);
      },
      apres: async (t) => void (await t.js(`(__bh.rdvCam(null), 1)`)),
    },
    {
      name: "iss-poste",
      avant: "iss-axe",
      do: async (t) => {
        await vole(t, `(c.dockInfo?.range ?? 999) < 6`, 300);
        await t.js(
          `(() => { __bh.settings.shipMount = "cabin"; __bh.refresh(); __bh.camera.viewReset?.(); __bh.step(1 / 60); return 1; })()`,
        );
        await poste(t);
        await t.settle();
        await t.pieces();
      },
    },
    { name: "viseur", avant: "iss-poste", nu: true, do: async (t) => (await t.js(`(__bh.game.sight("aft"), 1)`), await t.settle()) },
    // ---- Hubble
    {
      name: "hubble-bras",
      nu: true,
      do: async (t) => {
        await t.js(`(__bh.game.sight("off"), 1)`).catch(() => {});
        await scene(t, "Earth: the Space Shuttle and Hubble");
        await t.app.waitFor(`!!__bh.renderer.ship.meshes["hubble"]`, 60_000);
        await t.freeze();
        await t.step(5);
        await t.js(`(__bh.game.arm("approach"), 1)`);
        await vole(t, `c.arm.kept`, 500);
        await t.js(`(__bh.game.arm("grapple"), 1)`);
        await vole(t, `c.arm.state.load === "arm" && !c.arm.state.task`, 400);
        await t.around(150, 14, 38, 40);
        await t.ready(25_000);
      },
    },
    {
      name: "bras-poste",
      avant: "hubble-bras",
      do: async (t) => {
        await t.js(
          `(() => { __bh.settings.shipMount = "cabin"; __bh.refresh(); __bh.camera.viewReset?.(); __bh.step(1 / 60); return 1; })()`,
        );
        await poste(t);
        await t.settle();
        await t.pieces();
      },
    },
    {
      name: "moniteurs",
      avant: "hubble-bras",
      nu: true,
      do: async (t) => {
        await t.js(`(() => { const c = __bh.camera; __bh.settings.shipMount = "cabin"; __bh.refresh(); c.viewReset?.(); __bh.step(1 / 60); c.mountAnim = null;
          c.setLook(-143, 0); c.setFov?.(38); window.tv0 = [...(__bh.renderer.cctv?.stats.drawn ?? [0, 0])]; __bh.freeze(false); window.__guideGel = false; return 1; })()`);
        await t.app.waitFor(`__bh.renderer.cctv?.stats.drawn.every((n, k) => n > window.tv0[k] + 20)`, 40_000);
        await t.freeze();
      },
    },
    // ---- the crew's way out
    {
      name: "evacuation",
      nu: true,
      do: async (t) => {
        await t.js(
          `(() => { __bh.freeze(false); __bh.game.setDate("2026-06-21T17:30:00Z"); __bh.game.glideTo("Edwards", 40, 7.6, 200); return 1; })()`,
        );
        await t.wait(1000);
        await t.freeze();
        await t.step(30);
        console.log(`    ${await t.js(`JSON.stringify([__bh.camera.ejectArm(), __bh.camera.ejectArm()])`)}`);
        await t.app.waitFor(
          `(__bh.touch(), ["bo-fall", "bo-chute", "bo-pole", "bo-hatch"].every((k) => __bh.renderer.ship.meshes[k]))`,
          20_000,
        );
        await vole(t, `c.ejection && c.ejection.t > 2`, 10);
        await t.js(`(Object.assign(__bh.camera.outside, { yaw: 78, pitch: 5, dist: 24 }), 1)`);
        await vole(t, `c.ejectInfo().crew.out >= 2 && c.ejection.bail.crew[1].t > 0.4`, 40);
      },
    },
    // ---- the title
    {
      name: "titre",
      vite: true,
      do: async (t) => {
        await scene(t, "Earth: the Space Shuttle, 340 km up");
        await t.wait(1500);
        await t.app.press("Escape");
        await t.app.waitFor(`!!document.querySelector("[data-testid=pause]")`, 10_000);
        await t.wait(500);
        await t.app.click("[data-testid=pause-title]");
        await t.app.waitFor(`!!document.querySelector("[data-testid=title-mode-ship]")`, 15_000);
        await t.wait(700);
        await t.app.click("[data-testid=title-mode-ship]");
        await t.wait(700);
        await t.app.click("[data-testid=title-vessel-shuttle]");
        await t.wait(1200);
        await t.pieces();
      },
    },
  ],
} satisfies ShotList;

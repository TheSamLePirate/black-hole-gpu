// The F-35's guide: its pictures (scripts/guide-shots.ts f35). Each shot places its own scene (the page frozen, stepped by hand).
import type { ShotList, Tour } from "../guide-shots";

const D = Math.PI / 180;
/** where the carriers lie: off Toulon */
const SEA = { lat: 42.75, lon: 6.1 };

/** the notes shown for a while taken off (what an earlier shot said) */
const net = (t: Tour) => t.js(`(document.querySelector(".sp-toasts")?.replaceChildren(), 1)`);

/** steps of 1/30 s until `cond` (JS), at most `s` seconds of flight; the page's own frames in between (tiles, decks, sounds) */
const until = async (t: Tour, cond: string, s: number) => {
  for (let k = 0; k < s; k += 2) {
    if (
      await t.js<boolean>(`(() => { for (let i = 0; i < 60; i++) { if (${cond}) return true; __bh.step(1 / 30); } return !!(${cond}); })()`)
    )
      return;
    await t.wait(40);
  }
  throw new Error(`pas atteint en ${s} s : ${cond}`);
};
/** a condition waited for with the page's own frames (a file to come) */
const attend = async (t: Tour, cond: string, s: number) => {
  for (let k = 0; k < s * 4; k++) {
    if (await t.js<boolean>(`(__bh.touch(), !!(${cond}))`)) return;
    await t.wait(250);
  }
  throw new Error(`pas venu en ${s} s : ${cond}`);
};

/** everything of the shot before let go: the fight, the modes, the wingmen, the lift fan */
const propre = async (t: Tour, date = "2026-07-10T09:30:00Z") => {
  await t.freeze();
  await t.js(`(() => { const c = __bh.camera; for (const f of [() => c.combat && c.combatEnd(), () => c.courseOff?.(), () => c.releaseAircraft(), () => { c.stovl.on = false; c.stovl.conv = c.stovl.clutch = c.stovl.swivel = 0; c.stovl.hover = false; }])
      try { f(); } catch (e) { console.log(String(e)); }
    c.gunTrigger = false; __bh.game.setDate("${date}");
    Object.assign(__bh.settings, { weather: "fair", earthClouds: 0, wind: 1, wingmen: 0, f35Variant: "B", f35Assist: "realistic", f35Invulnerable: true, f35EnemyMissiles: false, damage: false, sound: false });
    const p = __bh.pcd.pcd; p.pages = ["TSD", "FCR", "SMS", "FUEL"]; p.halves = ["split", "split"]; p.menu = null; p.eots.zoom = 30; p.eots.point = null; p.eots.slave = true;
    __bh.refresh(); return 1; })()`);
};

/** in flight, as a pilot leaves it: the thrust, the holds; a while flown; the ground in */
const vol = async (t: Tour, lat: number, lon: number, agl: number, hdg: number, v: number, o: { pas?: number; ready?: boolean } = {}) => {
  await t.js(
    `(() => { const c = __bh.camera; __bh.settings.shipMount = "cockpit"; __bh.game.flyAt(${lat}, ${lon}, ${agl}, ${hdg}, ${v}); return 1; })()`,
  );
  if (o.ready !== false) await t.ready(45_000);
  await t.js(`(() => { const c = __bh.camera; c.pilot.throttle = c.pilot.engineNow = 0.55; for (let i = 0; i < 10; i++) __bh.step(1 / 30);
    c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt / 10) * 10, hdg: ${hdg * D}, spd: ${v} }); return 1; })()`);
  await t.step(o.pas ?? 120);
};

/** in cruise over the Provence, the holds on */
const croisiere = async (t: Tour) => {
  await propre(t);
  await vol(t, 43.35, 5.6, 2600, 60, 200, { pas: 240 });
  await t.ready();
  await t.step(10);
};

/** the jet `d` m from a fight's point on the line it stands on, `agl` over the ground, heading to it */
const vers = async (t: Tour, pt: string, d: number, agl: number, v = 230) => {
  await t.js(`(() => { const c = __bh.camera, P = c.combat.last, A = c.combat.def.anchor, q = ${pt};
    const dx = q[0] - P.p[0], dy = q[1] - P.p[1], r = Math.hypot(dx, dy), k = (r - ${d}) / r, e = P.p[0] + dx * k, n = P.p[1] + dy * k;
    const D = Math.PI / 180, R = 6371008.8, h = (Math.atan2(dx, dy) / D + 360) % 360;
    __bh.game.flyAt(A.lat + n / (D * R), A.lon + e / (D * R * Math.cos(A.lat * D)), ${agl}, h, ${v});
    c.pilot.throttle = c.pilot.engineNow = 0.6; for (let i = 0; i < 10; i++) __bh.step(1 / 30);
    c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: h * D, spd: ${v} }); return 1; })()`);
};
const combat = async (t: Tour, id: string) => {
  await t.js(`(__bh.game.fight(${JSON.stringify(id)}), 1)`);
  await until(t, `__bh.camera.combat?.status === "run" && !!__bh.camera.combat.last`, 30);
};

/** a carrier off Toulon, its deck loaded */
const navire = async (t: Tour, variante: "B" | "C") => {
  await propre(t, "2026-07-10T15:30:00Z");
  await t.js(
    `(Object.assign(__bh.settings, { wind: 2, f35Variant: "${variante}" }), __bh.refresh(), __bh.game.flyAt(${SEA.lat}, ${SEA.lon}, 300, 20, 140), 1)`,
  );
  await t.step(30);
  if (!(await t.js<number>(`__bh.camera.carrierNow()?.length ?? 0`))) await t.js(`(__bh.camera.carrierSpawn("ford"), 1)`);
  await until(t, `!!__bh.camera.carrierNow().length`, 20);
  await t.wait(4000);
};

export default {
  debut: async (t) => {
    await t.craft("f35");
    await propre(t);
  },
  shots: [
    {
      name: "hud-croisiere",
      do: async (t) => {
        await croisiere(t);
        await t.look(0, 0, 60);
        await t.wait(1500);
        await net(t);
        await t.pieces();
      },
    },
    { name: "cockpit", avant: "hud-croisiere", nu: true, do: (t) => t.look(0, -18, 75) },
    { name: "pcd", avant: "hud-croisiere", nu: true, do: (t) => t.look(0, -39, 40) },
    {
      name: "pcd-avion",
      avant: "hud-croisiere",
      nu: true,
      do: async (t) => {
        await t.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["AP", "FCS", "ENG", "CKL"]; p.menu = 3; p.forceAll(); return 1; })()`);
        await t.look(0, -39, 40);
        await t.wait(1500);
      },
      apres: async (t) =>
        void (await t.js(
          `(() => { const p = __bh.pcd.pcd; p.menu = null; p.pages = ["TSD", "FCR", "SMS", "FUEL"]; p.forceAll(); return 1; })()`,
        )),
    },
    { name: "poste-gauche", avant: "hud-croisiere", nu: true, do: (t) => t.look(-42, -40, 70) },
    { name: "poste-droit", avant: "hud-croisiere", nu: true, do: (t) => t.look(42, -40, 70) },
    { name: "dehors", avant: "hud-croisiere", nu: true, do: (t) => t.around(150, 8, 26, 40) },
    {
      name: "roue",
      avant: "hud-croisiere",
      vite: true,
      do: async (t) => (await t.look(0, 0, 60), await net(t), await t.wheel()),
      apres: (t) => t.close(),
    },
    {
      name: "hub",
      avant: "hud-croisiere",
      vite: true,
      do: async (t) => {
        await t.look(0, 0, 60);
        await t.js(`(__bh.flight.hub.open(), 1)`);
        await t.wait(1200);
        await net(t);
      },
      apres: (t) => t.close(),
    },
    {
      name: "lecon",
      avant: "hud-croisiere",
      vite: true,
      do: async (t) => {
        await t.js(`(__bh.flight.school.open(), 1)`);
        await t.wait(800);
        await t.app.click(`[data-testid="lesson-landing"]`);
        await t.wait(1200);
        await net(t);
      },
      apres: (t) => t.close(),
    },
    {
      name: "plan-de-vol",
      avant: "hud-croisiere",
      vite: true,
      do: async (t) => {
        await t.js(`(() => { const c = __bh.camera; const w = (name, lat, lon, alt, spd, field) => ({ name, lat, lon, alt, spd, field });
          c.nav.route.wps = [w("LFTH", 43.0973, 6.146, undefined, undefined, { icao: "LFTH", elev: 2 }), w("WP02", 43.75, 6.45, 4000, 220), w("WP03", 44.1, 5.4, 5000, 220), w("LFML", 43.4367, 5.215, undefined, undefined, { icao: "LFML", elev: 21 })];
          c.routeChanged(); __bh.flight.route.open(); return 1; })()`);
        await t.wait(7000);
        await net(t);
      },
      apres: async (t) => {
        await t.close();
        await t.js(`(() => { const c = __bh.camera; c.nav.route.wps = []; c.routeChanged(); return 1; })()`);
      },
    },
    {
      name: "heros",
      nu: true,
      coupe: { x: 0, y: 170, w: 1920, h: 910 },
      do: async (t) => {
        await propre(t, "2026-07-10T17:40:00Z");
        await vol(t, 45.86, 6.72, 900, 120, 230);
        await t.js(`(__bh.camera.jetToggle("ab"), 1)`);
        await t.step(40);
        await t.ready();
        await t.around(148, 7, 24, 42);
      },
    },
    {
      name: "postcombustion",
      nu: true,
      do: async (t) => {
        await propre(t, "2026-07-10T19:10:00Z");
        await vol(t, 43.05, 5.9, 900, 300, 230);
        await t.js(`(__bh.camera.jetToggle("ab"), 1)`);
        await t.step(60);
        await t.ready();
        await t.around(24, 7, 22, 40);
      },
    },
    {
      name: "ils",
      do: async (t) => {
        await propre(t, "2026-07-10T08:30:00Z");
        await vol(t, 43.3, 5.35, 900, 310, 110);
        await attend(t, `!!__bh.camera.ilsRunways("LFML")`, 40);
        await t.js(`(() => { const c = __bh.camera, W = c.ilsRunways("LFML").ends.find((e) => e.id === "31R") ?? c.ilsRunways("LFML").auto; const R = W.rwy, D = Math.PI / 180, d = 9000, k = 6371008.8 * D;
          __bh.game.flyAt(R.lat - (d * Math.cos(R.hdg * D)) / k, R.lon - (d * Math.sin(R.hdg * D)) / (k * Math.cos(R.lat * D)), 600, R.hdg, 95);
          c.pilot.throttle = c.pilot.engineNow = 0.4; for (let i = 0; i < 10; i++) __bh.step(1 / 30);
          c.gearDown = true; c.airFlight.cfg.flaps = 1; __bh.fleet.fuel.f35 = 3000; console.log(c.ilsStart("LFML", { runway: W.id })); return 1; })()`);
        await until(t, `__bh.camera.ilsRun?.phase === "final"`, 90);
        // (a minute down the glide path: some 3 km from the threshold)
        await t.step(30 * 60);
        await t.ready();
        await t.look(0, -3, 50);
        await t.wait(4000);
        await net(t);
        await t.pieces();
      },
    },
    {
      name: "stovl",
      nu: true,
      do: async (t) => {
        await propre(t, "2026-07-10T16:30:00Z");
        await vol(t, 43.0935, 6.152, 70, 50, 60, { pas: 10 });
        await t.js(
          `(() => { const c = __bh.camera; c.releaseAircraft(); __bh.fleet.fuel.f35 = 2000; c.gearDown = true; c.gearExt = 1; c.stovlToggle(); c.stovl.conv = c.stovl.clutch = 1; return 1; })()`,
        );
        await t.step(30 * 22);
        await t.ready();
        await t.around(140, 3, 21, 42);
      },
    },
    {
      name: "stovl-hud",
      avant: "stovl",
      do: async (t) => {
        await t.js(`(() => { const p = __bh.pcd.pcd; p.pages = ["TSD", "STOVL", "ENG", "FUEL"]; p.forceAll(); return 1; })()`);
        await t.look(0, -12, 65);
        await t.wait(4000);
        await net(t);
        await t.pieces();
      },
    },
    {
      name: "appontage-vertical",
      nu: true,
      do: async (t) => {
        await navire(t, "B");
        await t.js(`(() => { const c = __bh.camera; c.carrierFinal("ford", 3500, 90); __bh.fleet.fuel.f35 = 1800; return 1; })()`);
        await t.step(10);
        for (
          let i = 0;
          i < 40 && !(await t.js<boolean>(`!!__bh.camera.deckRun || (__bh.camera.deckLand("ford"), !!__bh.camera.deckRun)`));
          i++
        )
          await t.wait(500);
        await until(t, `["cross", "descend"].includes(__bh.camera.deckRun?.phase)`, 260);
        await t.step(75);
        await t.around(232, 9, 62, 45);
      },
    },
    {
      name: "catapulte",
      nu: true,
      do: async (t) => {
        await navire(t, "C");
        for (let i = 0; i < 60 && !(await t.js<boolean>(`!!__bh.camera.catLaunch(0)?.startsWith("Catap")`)); i++) await t.wait(500);
        await t.js(`(__bh.settings.shipMount = "around", 1)`);
        await t.step(20);
        await t.around(215, 9, 48, 45);
      },
    },
    {
      name: "appontage-hud",
      do: async (t) => {
        await navire(t, "C");
        await t.js(`(() => { const c = __bh.camera; c.carrierFinal("ford", 2500, 75); __bh.fleet.fuel.f35 = 3000; return 1; })()`);
        for (
          let i = 0;
          i < 40 && !(await t.js<boolean>(`!!__bh.camera.trapRun || (__bh.camera.trapLand("ford"), !!__bh.camera.trapRun)`));
          i++
        )
          await t.wait(500);
        await until(t, `__bh.camera.trapRun?.ball === true`, 60);
        await t.step(30 * 6);
        await t.look(0, -3, 42);
        await net(t);
        await t.pieces();
      },
    },
    {
      name: "brin",
      avant: "appontage-hud",
      nu: true,
      do: async (t) => {
        await until(t, `!!__bh.camera.trapWire || !__bh.camera.trapRun`, 90);
        await t.around(230, 9, 46, 45);
      },
    },
    {
      name: "combat-aim120",
      do: async (t) => {
        await propre(t);
        await combat(t, "drones");
        await vers(t, `__bh.camera.combat.world.targets[0].p`, 24_000, 4200);
        await until(t, `__bh.camera.radar.tracks.size >= 2`, 12);
        await t.js(
          `(() => { const c = __bh.camera, W = c.combat.world; for (let i = 0; i < 8 && !W.target(W.lock); i++) c.combatTrigger("lock"); for (let i = 0; i < 4 && c.combat.weapon !== "aim120"; i++) c.combatTrigger("weapon"); return 1; })()`,
        );
        await t.step(60);
        await t.ready(40_000);
        await t.look(0, 2, 55);
        await t.wait(4000);
        await net(t);
        await t.pieces();
      },
    },
    {
      name: "combat-canon",
      do: async (t) => {
        await propre(t);
        await combat(t, "drones");
        const derriere = `(() => { const c = __bh.camera, C = c.combat, W = C.world, q = W.targets.find((x) => x.name === "BQM-1"), a = C.def.anchor;
          const h = Math.hypot(q.v[0], q.v[1]), e = q.p[0] - (q.v[0] / h) * 480, n = q.p[1] - (q.v[1] / h) * 480;
          const f = [q.p[0] + q.v[0] * 2.2 - e, q.p[1] + q.v[1] * 2.2 - n];
          __bh.game.flyAt(a.lat + n / 111195, a.lon + e / (111195 * Math.cos((a.lat * Math.PI) / 180)), q.p[2] - W.groundZ(e, n), (Math.atan2(f[0], f[1]) * 180 / Math.PI + 360) % 360, h + 12);
          c.pilot.throttle = c.pilot.engineNow = 0.6; c.radarSweep = true; return 1; })()`;
        await t.js(derriere);
        await t.ready(40_000);
        await t.look(0, 0, 45);
        // (placed again: the turning drone 480 m ahead, the radar swept at once, the lock on it)
        await t.js(derriere);
        await until(
          t,
          `__bh.camera.radar.tracks.size >= 1 && !!(__bh.camera.combat.world.target(__bh.camera.combat.world.lock) || __bh.camera.combatTrigger("lock"), __bh.camera.combat.world.target(__bh.camera.combat.world.lock)?.name === "BQM-1")`,
          8,
        );
        await t.js(`(__bh.camera.gunTrigger = true, 1)`);
        await t.step(34);
        await net(t);
        await t.wait(300);
        await t.pieces();
      },
      apres: async (t) => void (await t.js(`(__bh.camera.gunTrigger = false, 1)`)),
    },
    {
      name: "pcd-defense",
      nu: true,
      do: async (t) => {
        await propre(t);
        await t.js(`(Object.assign(__bh.settings, { wingmen: 2, f35EnemyMissiles: true }), 1)`);
        await combat(t, "cuers-base");
        await vers(t, `__bh.camera.combat.world.targets.find((x) => x.kind === "sam").p`, 30_000, 1500);
        await t.js(
          `(() => { const p = __bh.pcd.pcd; p.pages = ["RWR", "TSD", "DAS", "FCR"]; p.halves = ["full", "full"]; p.forceAll(); return 1; })()`,
        );
        await until(t, `(__bh.pcd.pcd.pcdData?.msls ?? []).some((m) => m.atUs && !m.end)`, 70);
        await t.step(60);
        await t.look(0, -39, 40);
        await t.wait(1200);
      },
    },
    {
      name: "pcd-attaque",
      nu: true,
      do: async (t) => {
        await propre(t);
        await combat(t, "cuers-base");
        await vers(t, `__bh.camera.combat.world.targets.find((x) => x.name === "TOWER").p`, 9000, 3000);
        await t.js(
          `(() => { const p = __bh.pcd.pcd; __bh.camera.radarSweep = true; p.pages = ["ATK", "TSD", "EOTS", "FCR"]; p.halves = ["full", "full"]; p.eots.zoom = 6; p.eots.fov = "N"; p.forceAll(); return 1; })()`,
        );
        await until(
          t,
          `(() => { const c = __bh.camera, W = c.combat.world; for (let i = 0; i < 20 && W.target(W.lock)?.name !== "TOWER"; i++) c.combatTrigger("lock"); return W.target(W.lock)?.name === "TOWER"; })()`,
          30,
        );
        await t.js(
          `(() => { const c = __bh.camera, W = c.combat.world; for (let i = 0; i < 5 && c.combat.weapon !== "jdam"; i++) c.combatTrigger("weapon"); return 1; })()`,
        );
        await t.look(0, -39, 40);
        await t.ready(40_000);
        await t.wait(3000);
      },
    },
    {
      name: "ravito-hud",
      do: async (t) => {
        await propre(t, "2026-07-10T10:00:00Z");
        await t.js(`(Object.assign(__bh.settings, { f35AarMode: "auto", wind: 0 }), 1)`);
        await vol(t, 43.0, 6.2, 6000, 90, 215);
        await t.js(`(__bh.fleet.fuel.f35 = 3600, console.log(__bh.camera.tankerStart({ near: true })), 1)`);
        await until(t, `__bh.camera.aar?.stage === "hose"`, 200);
        await until(t, `__bh.camera.aar?.s.cleared === true`, 120);
        await t.look(6, 4, 55);
        await net(t);
        await t.pieces();
      },
    },
    {
      name: "ravito-dehors",
      avant: "ravito-hud",
      nu: true,
      do: async (t) => {
        await until(t, `__bh.camera.aar?.s.phase === "contact"`, 200);
        await t.step(60);
        await t.around(-150, 5, 26, 55);
      },
    },
    {
      name: "patrouille",
      nu: true,
      do: async (t) => {
        await propre(t, "2026-07-10T17:00:00Z");
        await t.js(`(Object.assign(__bh.settings, { wingmen: 3, formShape: "diamond" }), __bh.refresh(), 1)`);
        await vol(t, 43.9, 6.1, 2500, 90, 220);
        await until(t, `__bh.camera.wing?.list.length === 3 && Math.max(...__bh.camera.wing.list.map((w) => w.dist)) < 6`, 240);
        await t.ready();
        await t.around(160, 14, 95, 42);
      },
    },
    {
      name: "ejection",
      nu: true,
      do: async (t) => {
        await propre(t, "2026-07-10T16:00:00Z");
        await vol(t, 43.02, 6.05, 1100, 60, 170);
        await t.js(`(console.log(__bh.camera.eject()), 1)`);
        await until(t, `(__bh.camera.ejectInfo()?.mainAt ?? null) !== null`, 30);
        await t.step(30 * 5);
        await t.ready();
      },
      apres: async (t) => {
        await t.js(`(__bh.game.flyAt(43.35, 5.6, 2600, 60, 200), 1)`);
        await t.step(20);
      },
    },
    {
      name: "titre-avion",
      vite: true,
      do: async (t) => {
        await t.freeze(false);
        await t.js(`(__bh.menu.title("plane"), 1)`);
        await t.wait(3500);
      },
    },
  ],
} satisfies ShotList;

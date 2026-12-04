// The dockings' films (docs/PLAN-VIDEOS-PROMO.md PV5 — Sam, 4 Dec 2026: « les scènes existantes avec les automatismes : docking iss et
// docking endurance … des vues simples, à vitesse réelle (pas de warp) des manœuvres … la Terre en fond et les deux appareils à distance
// mais visibles, les approches, le minuscule des objets dans l'espace, les scènes d'action vues des caméras docking … des longs
// mouvements de caméra hyper cinématiques »): what the two films share — the scene started at a date whose light suits it, the docking
// autopilot engaged at ×1 (the warp the pilot's: the autopilot may only cap it), its state read each second, the flight played unfilmed
// between the acts (a cut in time, as the Ranger's film), each step a 30th of a second at ×1.

import type { App } from "./app";

/** seconds a game's time unit (units.ts M_SECONDS): the warp is `settings.timeSpeed × M_SECONDS` */
const M_SECONDS = 492.549;

export interface DockState {
  /** the docking autopilot's phase (« APPROACH », « WAYPOINT 2 · HOLD », « FINAL »…); "" when it is off */
  phase: string;
  /** the ports' distance, along the target's port axis, off it [m]; the closing speed [m/s] */
  range: number;
  along: number;
  lateral: number;
  closing: number;
  /** the time's pace (1: real time) */
  warp: number;
  docked: boolean;
  /** the pilot's last message (« Bounced off … », « Docked to … ») */
  said: string;
}

/** The docking's state now (`target`: "iss", or a fleet craft — docked when the flown assembly holds it). */
export async function dockState(app: App, target: string): Promise<DockState> {
  // (docked, the geometry is gone: its NaN came back as JSON's null — the film's log stopped at the latch, run t3)
  const s = await app.js<DockState>(`(() => { const c = __bh.camera, g = c.dockGeometry?.() ?? null;
    const docked = ${JSON.stringify(target)} === "iss" ? !!c.docked : __bh.fleet.flownAssembly().includes(${JSON.stringify(target)});
    return { phase: String(c.dockAuto?.phase ?? ""), range: g ? g.range : NaN, along: g ? g.along : NaN, lateral: g ? g.lateral : NaN,
      closing: g ? g.closing : NaN, warp: __bh.settings.timeSpeed * ${M_SECONDS}, docked, said: String(window.__dockSaid?.at(-1) ?? "") }; })()`);
  for (const k of ["range", "along", "lateral", "closing", "warp"] as const) s[k] = s[k] ?? Number.NaN;
  return s;
}

/**
 * The scene started at the first of `dates` whose light suits a film: the Sun 25–60° over the craft's horizon and setting as it flies
 * on (the long shadows, the low light, as it docks some minutes later) — its pilot's messages kept (`window.__dockSaid`). `before`: JS
 * run before the preset (a preset's distance changed). Returns the date chosen and the Sun's height there [°].
 */
export async function startLit(
  app: App,
  preset: string,
  dates: string[],
  before = "",
): Promise<{ date: string; sunEl: number; falling: boolean }> {
  let last = { date: "", sunEl: Number.NaN, falling: false };
  for (const date of dates) {
    const r = await app.js<{ sunEl: number; falling: boolean } | null>(`(async () => {
      // (the scene running between two tries: frozen, the preset's craft was never placed — netOwn null at every date after the first)
      // (« now » fixed — util/now.ts, the station's scenes start at the real time now: game.setDate's time was overwritten by the preset)
      __bh.freeze(false); __bh.setDate(${Date.parse(date)}); ${before}
      __bh.game.preset(${JSON.stringify(preset)});
      let o = null;
      for (let i = 0; i < 50 && !o; i++) { await new Promise((ok) => setTimeout(ok, 200)); o = i >= 7 ? __bh.camera.netOwn() : null; }
      __bh.freeze(true);
      if (!o) return null;
      const [sl, so] = __bh.sys.subsolar("earth").map((d) => d * Math.PI / 180);
      const s = [Math.cos(sl) * Math.cos(so), Math.cos(sl) * Math.sin(so), Math.sin(sl)];
      const r = Math.hypot(...o.p), up = o.p.map((x) => x / r);
      const el = Math.asin(up[0] * s[0] + up[1] * s[1] + up[2] * s[2]) * 180 / Math.PI;
      // (the Sun's height falling as it flies on: its velocity carries it away from the Sun's side)
      const falling = o.v[0] * s[0] + o.v[1] * s[1] + o.v[2] * s[2] < 0;
      return { sunEl: el, falling }; })()`);
    if (!r) {
      console.log(`  ${date}: no craft placed`);
      continue;
    }
    last = { date, ...r };
    console.log(`  ${date}: the Sun ${r.sunEl.toFixed(1)}° up, ${r.falling ? "setting" : "rising"}`);
    if (r.sunEl >= 25 && r.sunEl <= 60 && r.falling) return last;
  }
  return last;
}

/** The docking autopilot engaged on `target`, at real time — the warp the pilot's (the autopilot may only cap it) —, the scene frozen
 *  (the film's clock steps it); the pilot's messages kept. */
export async function engageDock(app: App, target: string): Promise<string> {
  return app.js<string>(`(() => { const c = __bh.camera;
    window.__dockSaid = []; const prev = c.onPilotMessage; c.onPilotMessage = (m) => { window.__dockSaid.push(String(m)); prev?.(m); };
    c.setWarpAuthority(false); __bh.game.warp(1); __bh.freeze(true);
    __bh.game.target(${JSON.stringify(target)}); c.pilot.auto = "none"; c.pilot.setAuto("dock");
    return String(c.pilot.auto); })()`);
}

/** The flight played unfilmed, a 30th of a second a step at ×1, until `until` (JS over `g`, the dock geometry, and `c`, the camera)
 *  holds or `capS` seconds have passed; the scene left frozen. Returns the seconds played and why it stopped. */
export async function playUnfilmed(app: App, until: string, capS: number): Promise<{ s: number; hit: boolean; phase: string }> {
  return app.js<{ s: number; hit: boolean; phase: string }>(`(() => { const c = __bh.camera; let i = 0, hit = false;
    for (; i < 30 * ${capS}; i++) { const g = c.dockGeometry?.() ?? null; if (${until}) { hit = true; break; } __bh.step(1 / 30); }
    __bh.freeze(true); return { s: i / 30, hit, phase: String(c.dockAuto?.phase ?? "") }; })()`);
}

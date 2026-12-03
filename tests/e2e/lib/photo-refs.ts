// A geotagged photograph's camera remade in the game (the Luxembourg reference views — luxembourg-grund-refs.e2e,
// luxembourg-adolphe-refs.e2e): its GPS place (WGS84) and altitude (over the sea), its true compass heading, its lens (the EXIF 35 mm
// equivalent → the field of the page's 4:3 frame), its UTC time (the sun). The pitch is not in the EXIF: estimated from the
// photograph's horizon by whoever writes the reference (said in its comment). The stand: the nearest point to the fix (rings of 1 m out
// to `reachM`) whose ground is within `altTolM` of the GPS altitude and where a person stands free of the drawn buildings (the
// walker's capsule — earthScenery.contact.at —, the lux mesh cells included); else the eye at the GPS altitude over the fix, in the
// open air (a terrace or wall top the relief lacks): `mode` says which.
import type { App } from "./app";
import { gpuTimes, showView } from "./bridge-views";

export interface PhotoRef {
  key: string;
  label: string;
  /** the EXIF's GPS fix [lat, lon] (kept as published) */
  fix: [number, number];
  /** the point the stand is searched about: the fix, or a corrected one (its comment says why) */
  gps: [number, number];
  /** the altitude the stand's ground is matched to [m over the sea]: the GPS's, an estimate (said), or null — the ground at `gps` */
  gpsAltMsl: number | null;
  altTolM: number;
  reachM: number;
  /** true heading [°] */
  heading: number;
  /** the 35 mm equivalent focal [mm] of the whole frame */
  f35: number;
  /** the share of the frame's width the published photograph keeps (a crop: 1 = none) */
  widthKept?: number;
  /** the photograph's UTC time */
  utc: string;
  /** estimated from the photograph's horizon [°] */
  pitch: number;
}

/** The page's 4:3 frame's vertical field [°] for a photograph's horizontal one: its lens (`f35` over the 43.27 mm diagonal — a 4:3
 *  frame 34.6 mm wide) and its crop (`widthKept`). Uncropped, the 4:3 photograph's own vertical field. */
export const vfov43 = (f35: number, widthKept = 1) => (2 * Math.atan(((34.6 / 2 / f35) * widthKept * 3) / 4) * 180) / Math.PI;

export interface Remade {
  stand: {
    ok: boolean;
    mode: "ground" | "gps-altitude" | "none";
    at: [number, number];
    msl: number;
    eyeM: number;
    movedM: number;
    fixMsl: number;
  };
  settled: { ok: boolean; s: number; why: string };
  probe: { nat: string | null; buildings: number; fov: number };
  fov: number;
  gpu: { p50: number; p95: number; n: number; fps: number };
  shot: string;
}

/** The photograph's view: the place's data, the stand, the camera at the photograph's time, everything in, the shot `${out}/${key}.png`.
 *  Throws when no stand is found or the view is refused; the caller asserts the rest. */
export async function remakePhoto(app: App, r: PhotoRef, out: string): Promise<Remade> {
  const fov = vfov43(r.f35, r.widthKept ?? 1);
  // (the place's data, the free camera about the point — aimed 300 m along the heading)
  const D = Math.PI / 180;
  const ahead: [number, number] = [
    r.gps[0] + (300 * Math.cos(r.heading * D)) / 111132,
    r.gps[1] + (300 * Math.sin(r.heading * D)) / (111320 * Math.cos(r.gps[0] * D)),
  ];
  await showView(app, { key: r.key, at: r.gps, aglM: 1.5, look: ahead, fov, holds: "(sc.buildings ?? 0) > 0", dataMs: 60_000 });
  const stand = await app.js<Remade["stand"] & { tried: number }>(`(() => {
    const c = __bh.renderer.earthScenery.contact, D = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
    const cart = (lat, lon, h) => { const a = lat * D, b = lon * D, N = A / Math.sqrt(1 - E2 * Math.sin(a) ** 2);
      return [(N + h) * Math.cos(a) * Math.cos(b), (N + h) * Math.cos(a) * Math.sin(b), (N * (1 - E2) + h) * Math.sin(a)]; };
    const msl = (lat, lon) => __bh.sys.groundAt(lat, lon) - __bh.sys.geoid(lat, lon);
    const free = (lat, lon) => !!c && !c.at(cart(lat, lon, __bh.sys.groundAt(lat, lon) + 0.05), 0.3, 1.7, 0.25).blocked;
    const g = ${JSON.stringify(r.gps)}, want = ${r.gpsAltMsl ?? "msl(g[0], g[1])"};
    let tried = 0;
    for (let ring = 0; ring <= ${r.reachM}; ring++) {
      const n = Math.max(1, Math.round(2 * Math.PI * ring));
      let best = null;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI, lat = g[0] + (ring * Math.cos(a)) / 111132, lon = g[1] + (ring * Math.sin(a)) / (111320 * Math.cos(g[0] * D));
        const h = msl(lat, lon); tried++;
        if (Math.abs(h - want) <= ${r.altTolM} && free(lat, lon) && (!best || Math.abs(h - want) < Math.abs(best[2] - want))) best = [lat, lon, h];
      }
      if (best) return { ok: true, mode: "ground", at: [+best[0].toFixed(7), +best[1].toFixed(7)], msl: +best[2].toFixed(1),
        eyeM: +(__bh.sys.groundAt(best[0], best[1]) + 1.5).toFixed(1), movedM: ring, fixMsl: +msl(g[0], g[1]).toFixed(1), tried };
    }
    const eye = want + __bh.sys.geoid(g[0], g[1]), ground = __bh.sys.groundAt(g[0], g[1]);
    const open = eye > ground + 1.5 && !!c && !c.at(cart(g[0], g[1], eye - 1.6), 0.3, 1.7, 0.25).blocked;
    return { ok: open, mode: open ? "gps-altitude" : "none", at: g, msl: +msl(g[0], g[1]).toFixed(1), eyeM: +eye.toFixed(1), movedM: 0,
      fixMsl: +msl(g[0], g[1]).toFixed(1), tried };
  })()`);
  console.log(`  ${r.key} stand:`, JSON.stringify(stand));
  if (!stand.ok)
    throw new Error(
      `${r.key}: no stand — none free within ${r.reachM} m at ${r.gpsAltMsl ?? "the point's ground"} ± ${r.altTolM} m, nor the open air at that altitude over the point — ${JSON.stringify(stand)}`,
    );
  // (the photograph's camera: its stand, its eye, its heading, the estimated pitch, its field; its time)
  const pose = await app.js<{ why: string | null }>(`(() => {
    __bh.game.setDate(${JSON.stringify(r.utc)});
    const at = ${JSON.stringify(stand.at)};
    const why = __bh.viewAt(at[0], at[1], { altM: ${stand.eyeM}, heading: ${r.heading}, pitch: ${r.pitch}, fov: ${fov} });
    const vc = __bh.camera.viewController();
    if (!why) { vc.s.fov = ${fov}; vc.fovTarget = null; }
    Object.assign(__bh.settings, { dynamicResolution: false, earthRasterShading: "every", earthRasterScale: 1 });
    __bh.refresh(); __bh.touch();
    return { why };
  })()`);
  if (pose.why) throw new Error(`${r.key}: the view refused — ${pose.why}`);
  await app.waitOptional(
    `(() => { const s = __bh.renderer.earthScenery.stats(); return (s.status === "ready" || s.status === "refreshing") && !s.quick && (s.streetMissing ?? 0) === 0; })()`,
    45_000,
  );
  // (the relief, the surface pages, the scenery and the near mesh cells all in — the frozen world touched each frame —, 60 s at most)
  const settled = await app.js<Remade["settled"]>(`(async () => {
    const R = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q)), t0 = performance.now();
    let why = "";
    while (performance.now() - t0 < 60000) {
      const nc = R.nearCells?.();
      why = JSON.stringify({ earthSettled: R.earthSettled, tiles: R.earthTiles.pending, nearMissing: nc?.missing ?? null });
      if (R.earthSettled && R.earthTiles.pending === 0 && (nc?.missing ?? 0) === 0) return { ok: true, s: Math.round((performance.now() - t0) / 1000), why };
      __bh.touch(); await frame();
    }
    return { ok: false, s: 60, why };
  })()`);
  console.log(`  ${r.key} settled:`, JSON.stringify(settled));
  await app.settled(60_000);
  const probe = await app.js<Remade["probe"]>(`(() => {
    const s = __bh.renderer.earthScenery.stats();
    return { nat: __bh.renderer.earthTiles.nationalAt, buildings: s.buildings ?? 0, fov: +__bh.camera.viewController().s.fov.toFixed(1) };
  })()`);
  const gpu = await gpuTimes(app);
  const shot = `${out}/${r.key}.png`;
  await app.shot(shot);
  console.log(
    `  ${r.key}:`,
    JSON.stringify({ ...probe, eyeM: stand.eyeM, heading: r.heading, pitch: r.pitch, fovAsked: +fov.toFixed(1), gpu }),
  );
  return { stand, settled, probe, fov, gpu, shot };
}

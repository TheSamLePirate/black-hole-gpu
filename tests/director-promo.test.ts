import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import {
  chaseEye,
  Director,
  flybyEye,
  lensFor,
  lookFrom,
  MOVE_SPAN,
  moveSpan,
  newWhy,
  rollFor,
  shakeAt,
  trackEye,
  whyKeys,
} from "./e2e/lib/director";

// The e2e director's promo mode (docs/PLAN-VIDEOS-PROMO.md PV0 — Sam, 2 Dec 2026: « voir le jeu en 24 fps et donc la vidéo en 24 fps »):
// a film captured frame by frame on its own clock — each frame one step of 1/24 s, that step's frame alone captured, the scene's data
// waited for, the shots' holds and zooms on the film's clock (not the wall's, which a slow capture stretches) —, then encoded at 24 i/s.
// Driven here against a page simulated in a few lines: what the director asks of it, in what order.

/** a valid PNG — grey, or noise (a frame's weight: it compresses as little as a rendered one) — ffmpeg reads the frames */
function png(W = 16, H = 16, noise = false): string {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const d = new DataView(ihdr.buffer);
  d.setUint32(0, W);
  d.setUint32(4, H);
  ihdr.set([8, 0, 0, 0, 0], 8);
  const raw = new Uint8Array(H * (W + 1)).map((_, i) => (i % (W + 1) === 0 ? 0 : noise ? Math.floor(Math.random() * 256) : 128));
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ];
  return Buffer.concat(parts).toString("base64");
}

function fakePage(o: { blackAt?: number; driftAt?: number; drawMs?: () => number; env?: () => string } = {}) {
  const log: string[] = [];
  let completed = 0;
  let missing = 3;
  let caps = 0;
  let steps = 0;
  const P = png(320, 180, true);
  const BLACK = png(320, 180);
  // (PV6: the page's settings as the director set them, its canvas at the film's size × the pixel ratio, its render scale)
  const settings: Record<string, unknown> = {};
  let size = [0, 0];
  let scale = 1;
  const page = {
    log,
    settings,
    js: async <T>(expr: string): Promise<T> => {
      const want = /want = (\{[^}]*\})/.exec(expr)?.[1];
      if (expr.includes("window.__filmPromo = keep") || expr.includes("Object.assign(__bh.settings, {")) {
        const w = JSON.parse(want ?? /Object\.assign\(__bh\.settings, (\{[^}]*\})\)/.exec(expr)![1]!);
        Object.assign(settings, w);
        scale = Number(/forceScale\?\.\(([\d.]+)\)/.exec(expr)?.[1] ?? scale);
        if (expr.includes("Object.assign(__bh.settings, {")) log.push("settings put back");
      }
      if (expr.includes("out[k] = s[k]")) {
        const r = Number(settings.pixelRatio ?? 1);
        const cw = Math.round(size[0]! * r);
        return { s: { ...settings }, canvas: [cw, Math.round(size[1]! * r)], scale, hdr: settings.hdr === "on" } as T;
      }
      // (the exposure found at a cut: at the meter's reading at once)
      if (expr.includes("settleExposure")) {
        log.push("exposed");
        return 0 as T;
      }
      // (a sound the page has none of: no tape — the film without its sound, said)
      if (expr.includes("__bh.film.audio()")) return null as T;
      // (RM12: the game's environment and the machine's profile, as the classifier has them)
      if (expr.includes("__bh.env()") && !expr.includes("out[k] = s[k]"))
        return JSON.stringify([o.env?.() ?? "orbit", "kerr-mini", { pixelRatio: 0.6 }]) as T;
      // (RM12: the rate measured in motion, in the page — 48 frames in drawMs, over its 2 s)
      if (expr.includes("f.state()?.held")) {
        log.push(`measured in motion${expr.includes("__bh.settings.yaw") ? " (turned)" : ""}`);
        return { frames: Math.round((2 * 48_000) / (o.drawMs?.() ?? 1000)), s: 2, steps: 150 } as T;
      }
      if (expr.includes("__bh.film.frame(")) {
        log.push("step");
        const dt = /dt: ([\d.e-]+)/.exec(expr)?.[1];
        if (dt) log.push(`dt ${Math.round(1 / Number(dt))}`);
        // (a setting changed under the film — something in the game set it back —: the director's next check sees it)
        if (++steps === o.driftAt) settings.earthRasterShading = "auto";
        const before = completed;
        // (the loop draws the step's frame: done on the GPU a moment later)
        setTimeout(() => completed++, 5);
        return { before } as T;
      }
      if (expr.includes("__bh.renderer.completedFrames")) return completed as T;
      if (expr.includes("flightReady")) {
        if (missing > 0) {
          missing--;
          return { ready: false, why: ["tiles 4 + orthophotos 2 pending"] } as T;
        }
        return { ready: true, why: [] } as T;
      }
      if (expr.includes("__bh.film.converge")) {
        log.push("converge");
        const n = Number(/converge\((\d+)\)/.exec(expr)?.[1] ?? 1);
        const before = completed;
        // (drawn at the page's rate: the 48 frames of a measure take drawMs)
        setTimeout(() => (completed += n), n >= 48 && o.drawMs ? o.drawMs() : 5);
        return before as T;
      }
      if (expr.includes("setFov(") && !expr.includes("subject.group")) log.push(`fov ${/setFov\((\d+)\)/.exec(expr)?.[1]}`);
      if (expr.includes("subject.group")) log.push("cut group");
      if (expr.includes("__bh.settings.shipMount = ")) log.push("cut own");
      if (expr.includes("inView")) return {} as T;
      if (expr.includes("__bh.camera.wing?.list")) return ["wing:1"] as T;
      if (expr.includes("earthPipelineNow")) return "raster" as T;
      if (expr.includes("__bh.film.stop()")) log.push("film stop");
      if (expr.includes("__bh.film.start(")) log.push("film start");
      return true as T;
    },
    cdp: {
      send: async <T>(method: string, params?: { width?: number; height?: number }): Promise<T> => {
        if (method === "Emulation.setDeviceMetricsOverride") size = [params?.width ?? 0, params?.height ?? 0];
        if (method === "Page.captureScreenshot") {
          log.push("capture");
          caps++;
          return { data: caps === o.blackAt ? BLACK : P } as T;
        }
        log.push(method);
        return {} as T;
      },
      on: () => () => {},
    },
  };
  return page;
}

test("a promo film: one step, its frame alone, captured; the zoom and the cut on the film's clock; the data waited for; 24 i/s", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage();
  const D = new Director(page, { filmDir: dir });
  // (time between the director's making and the film's start — a slow runner's —: the cuts on the film's clock all the same)
  await Bun.sleep(80);
  await D.recordPromo({ fps: 24, width: 320, height: 180, dataS: 1, shotDataS: 2 });
  expect(page.log).toContain("Emulation.setDeviceMetricsOverride");
  expect(page.log).toContain("film start");
  // (a group pushed in from 60° to 30°: the lens's second half 0.35 s on — the ninth frame, 0.375 s —, held 0.5 s, then the next)
  await D.play({ kind: "group", targets: ["self", "wing:1"], yaw: 90, pitch: 10, fov: 30, from: 60, hold: 0.5, label: "the flight" });
  const t0 = performance.now();
  await D.roll(1);
  // (a second of film whatever the wall's time it took)
  expect(performance.now() - t0).toBeLessThan(20_000);
  const steps = page.log.filter((x) => x === "step").length;
  const caps = page.log.filter((x) => x === "capture").length;
  // (24 captured, each after its step; twelve more played unseen at each of the two cuts)
  expect(steps).toBe(24 + 2 * 12);
  expect(caps).toBe(24);
  // (each capture right after a step: never a capture without its own step before it)
  const seq = page.log.filter((x) => x === "step" || x === "capture");
  seq.forEach((x, i) => x === "capture" && expect(seq[i - 1]).toBe("step"));
  // (the data waited for before the first frame — three answers « missing », frames converged meanwhile —, none after)
  expect(page.log.indexOf("converge")).toBeLessThan(page.log.indexOf("step"));
  // (the zoom's end at frame 9 on the film's clock: after the 8th capture, before the 10th)
  const fovAt = page.log.indexOf("fov 30");
  const capIdx = page.log.map((x, i) => (x === "capture" ? i : -1)).filter((i) => i >= 0);
  expect(fovAt).toBeGreaterThan(capIdx[7]!);
  expect(fovAt).toBeLessThan(capIdx[9]!);
  // (the next shot after 0.5 s of film: the 12th or 13th frame)
  const cutAt = page.log.findIndex((x, i) => i > page.log.indexOf("cut group") && x.startsWith("cut ") && x !== "cut group");
  expect(cutAt).toBeGreaterThan(capIdx[10]!);
  expect(cutAt).toBeLessThan(capIdx[13]!);
  // (each cut pre-rolled: half a second played — twelve steps — before the shot's first capture, the view settled)
  const nextCap = page.log.findIndex((x, i) => i > cutAt && x === "capture");
  expect(page.log.slice(cutAt, nextCap).filter((x) => x === "step").length).toBe(13);
  const out = await D.stop();
  expect(page.log).toContain("film stop");
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  expect(cuts.fps).toBe(24);
  expect(cuts.frames).toBe(24);
  expect(cuts.dataWaits[0].gaveUp).toBeFalse();
  expect(cuts.cuts[0].t).toBe(0);
  expect(cuts.cuts[1].t).toBeCloseTo(0.5, 1);
  // (encoded when this machine has ffmpeg)
  if (Bun.which("ffmpeg") || existsSync("/opt/homebrew/bin/ffmpeg")) {
    expect(out).toBe(join(dir, "film.mp4"));
    expect(existsSync(out!)).toBeTrue();
  }
}, 60_000);

test("a program: an orbit eased over its hold — the eye placed each frame about the craft on the film's clock —, then a tripod held", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage();
  const eyes: { heading: number; pitch: number; h: number }[] = [];
  const js = page.js;
  // (the craft: over the equator at 0° E, 1 000 m up, flying north at 100 m/s)
  const P = geodeticToCart(WGS84_A, WGS84_F, 0, 0, 1000) as number[];
  page.js = async <T>(expr: string): Promise<T> => {
    if (expr.includes("__bh.film.subject(")) return { s: { p: P, fwd: [0, 0, 1], up: [1, 0, 0], len: 16 }, n: null, g: null } as T;
    const m = /__bh\.film\.eye\(([^)]*)\)/.exec(expr);
    if (m) {
      const [lat, lon, h, heading, pitch] = m[1]!.split(",").map(Number);
      eyes.push({ heading: heading!, pitch: pitch!, h: h! });
      void lat;
      void lon;
    }
    if (expr.includes("__bh.film.tripod(")) page.log.push(`tripod ${/tripod\(([^)]*)\)/.exec(expr)?.[1]}`);
    return js<T>(expr);
  };
  const D = new Director(page, { filmDir: dir });
  await D.recordPromo({ fps: 24, width: 320, height: 180, dataS: 1, shotDataS: 1, prerollS: 0 });
  await D.program([
    { kind: "orbit", yaw: [0, 90], pitch: 20, dist: [50, 100], hold: 1, label: "from behind to its right" },
    { kind: "tripod", lat: 37.81, lon: -122.48, h: 3, hold: 0.5, label: "Golden Gate, from the shore" },
  ]);
  await D.roll(2);
  // (from behind it — south of it, looking north, down 20° —, round to its right — east of it, looking west)
  expect(eyes[0]!.heading).toBeCloseTo(0, 0);
  expect(eyes[0]!.pitch).toBeCloseTo(-20, 0);
  expect(eyes[0]!.h).toBeCloseTo(1000 + 50 * Math.sin((20 * Math.PI) / 180), -1);
  expect(eyes.at(-1)!.heading).toBeCloseTo(270, 0);
  // (eased: slow at both ends)
  const hs = eyes.map((e) => e.heading);
  const turn = (a: number, b: number) => Math.abs(((b - a + 540) % 360) - 180);
  expect(turn(hs[0]!, hs[1]!)).toBeLessThan(turn(hs[11]!, hs[12]!));
  // (the tripod set at its place once, at 1 s, and held to the film's end — 2 s —: no cut after it)
  expect(page.log.filter((x) => x.startsWith("tripod"))).toEqual(["tripod 37.81, -122.48, 3"]);
  await D.stop();
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  expect(cuts.cuts.map((c: { label: string }) => c.label)).toEqual(["from behind to its right", "Golden Gate, from the shore"]);
  expect(cuts.cuts[1].t).toBeCloseTo(1, 1);
}, 60_000);

test("a frame come out black (its PNG a few kilobytes): drawn again over its step and captured again, said in cuts.json; a frame's weight not", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage({ blackAt: 5 });
  const D = new Director(page, { filmDir: dir });
  await D.recordPromo({ fps: 24, width: 320, height: 180, dataS: 1, shotDataS: 1, prerollS: 0 });
  await D.program([{ kind: "own", mount: "chase", hold: 1, label: "the chase" }]);
  await D.roll(0.5);
  await D.stop();
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  // (the fifth capture black: the fifth frame drawn again — one more capture —, the others not)
  expect(cuts.blackRetries).toEqual([5]);
  expect(page.log.filter((x) => x === "capture").length).toBe(13);
  expect(cuts.frames).toBe(12);
}, 60_000);

test("the craft and a place framed together (PV2): the eye behind the craft on the line from the place, both within the frame", async () => {
  const { poiEye, framePair, lookFrom } = await import("./e2e/lib/director");
  const D = Math.PI / 180;
  // (the craft over the equator at 0° E, 150 m up; the place — a bridge's towers — 2 km north of it, 150 m up)
  const P = geodeticToCart(WGS84_A, WGS84_F, 0, 0, 150) as [number, number, number];
  const Q = geodeticToCart(WGS84_A, WGS84_F, 2000 / 6_378_137, 0, 150) as [number, number, number];
  const inFrame = (eye: number[], target: number[], fov: number, X: number[], aspect = 16 / 9) => {
    const f = target.map((x, i) => x - eye[i]!);
    const lf = Math.hypot(...f);
    const F = f.map((x) => x / lf);
    const U = [1, 0, 0]; // (the vertical at 0° N 0° E: +x)
    const r = [F[1]! * U[2]! - F[2]! * U[1]!, F[2]! * U[0]! - F[0]! * U[2]!, F[0]! * U[1]! - F[1]! * U[0]!];
    const lr = Math.hypot(...r);
    const R = r.map((x) => x / lr);
    const u = [R[1]! * F[2]! - R[2]! * F[1]!, R[2]! * F[0]! - R[0]! * F[2]!, R[0]! * F[1]! - R[1]! * F[0]!];
    const d = X.map((x, i) => x - eye[i]!);
    const z = d.reduce((s, x, i) => s + x * F[i]!, 0);
    const tan = Math.tan((fov * D) / 2);
    return [d.reduce((s, x, i) => s + x * R[i]!, 0) / (z * tan * aspect), d.reduce((s, x, i) => s + x * u[i]!, 0) / (z * tan)];
  };
  // (straight behind: the eye south of the craft, looking north; both in the frame, the craft the nearer)
  const e0 = poiEye(P, Q, 0, 8, 300);
  const L0 = lookFrom(e0, Q);
  expect(L0.heading).toBeCloseTo(0, 0);
  expect(L0.lat).toBeLessThan(0);
  const F0 = framePair(e0, P, Q, 0.5, 16 / 9);
  for (const X of [P, Q]) for (const c of inFrame(e0, F0.target, F0.fov, X)) expect(Math.abs(c)).toBeLessThan(0.85);
  // (turned 70° off the line, nearer: the field opened to keep both, within its bounds)
  const e1 = poiEye(P, Q, 70, 5, 120);
  const F1 = framePair(e1, P, Q, 0.4, 16 / 9, 20, 75);
  expect(F1.fov).toBeGreaterThan(F0.fov);
  expect(F1.fov).toBeLessThanOrEqual(75);
  for (const X of [P, Q]) for (const c of inFrame(e1, F1.target, F1.fov, X)) expect(Math.abs(c)).toBeLessThan(0.9);
  expect(F1.craftFirst).toBe(false);
  // (turned 85° off, 80 m, the look leaning to the place: the two ~85° apart, more than the widest field holds — the craft kept
  //  within the frame first)
  const e2 = poiEye(P, Q, 85, 3, 80);
  const F2 = framePair(e2, P, Q, 0.7, 16 / 9, 20, 75);
  expect(F2.craftFirst).toBe(true);
  expect(F2.share).toBeLessThan(0.7);
  expect(F2.fov).toBeCloseTo(75, 3);
  for (const c of inFrame(e2, F2.target, F2.fov, P)) expect(Math.abs(c)).toBeLessThan(0.81);
});

// PV4 — the director's cinematic moves (Sam, 2 Dec 2026: « des super mouvements caméra cinématiques »): a chase behind any subject,
// a fly-by, a tracking shot, a lens that holds the subject's size, a shake. Over the equator at 0° E: east +y, north +z, up +x.
const P0 = geodeticToCart(WGS84_A, WGS84_F, 0, 0, 1000) as [number, number, number];
const N: [number, number, number] = [0, 0, 1];
const UP: [number, number, number] = [1, 0, 0];
const E: [number, number, number] = [0, 1, 0];

test("a chase: behind and over its subject in its axes, the picture's horizon taking a share of its roll", () => {
  // (flying north, wings level: 40 m behind, 8 m over — the eye south of it and higher, looking north, level picture)
  const c = chaseEye(P0, N, UP, { back: 40, up: 8, bank: 0.35, ahead: 30 });
  expect(c.eye[2]).toBeCloseTo(P0[2] - 40, 6);
  expect(c.eye[0]).toBeCloseTo(P0[0] + 8, 6);
  expect(lookFrom(c.eye, c.target).heading).toBeCloseTo(0, 0);
  expect(rollFor(c.eye, c.target, c.up)).toBeCloseTo(0, 6);
  // (banked 90° right — its up now east —: bank 0 keeps the horizon level, 1 rolls the picture 90° with it, 0.35 a part of it, the
  // same way: the camera banked right with it, the horizon rising on the right of the picture)
  const level = chaseEye(P0, N, E, { back: 40, up: 0, bank: 0 });
  expect(rollFor(level.eye, level.target, level.up)).toBeCloseTo(0, 6);
  const full = chaseEye(P0, N, E, { back: 40, up: 0, bank: 1 });
  expect(rollFor(full.eye, full.target, full.up)).toBeCloseTo(90, 4);
  const part = chaseEye(P0, N, E, { back: 40, up: 0, bank: 0.35 });
  const r = rollFor(part.eye, part.target, part.up);
  expect(r).toBeGreaterThan(10);
  expect(r).toBeLessThan(45);
});

test("a fly-by's eye ahead on the path, beside it; a tracking shot beside the subject on its level heading", () => {
  // (north at 200 m/s: 3 s on, 60 m to its right — east —, 10 m over its path)
  const f = flybyEye(P0, [0, 0, 200], 3, 60, 10);
  expect(f[2]).toBeCloseTo(P0[2] + 600, 6);
  expect(f[1]).toBeCloseTo(P0[1] + 60, 6);
  expect(f[0]).toBeCloseTo(P0[0] + 10, 6);
  // (climbing at 30°: its level heading north all the same — 50 m to its left, 20 m ahead)
  const t = trackEye(P0, [Math.sin(Math.PI / 6) * 200, 0, Math.cos(Math.PI / 6) * 200], -50, 0, 20);
  expect(t[1]).toBeCloseTo(P0[1] - 50, 6);
  expect(t[2]).toBeCloseTo(P0[2] + 20, 6);
  expect(t[0]).toBeCloseTo(P0[0], 6);
});

test("the lens holding a subject's size; the shake deterministic and bounded", () => {
  // (16 m at 100 m as a third of the picture: about 27°; far off, the telephoto's floor; near, the wide angle's ceiling)
  expect(lensFor(16, 100, 1 / 3)).toBeCloseTo(((2 * Math.atan(0.08)) / (1 / 3)) * (180 / Math.PI), 6);
  expect(lensFor(16, 1e5, 0.3)).toBe(4);
  expect(lensFor(16, 2, 0.3)).toBe(70);
  expect(shakeAt(1.25, 0.5)).toEqual(shakeAt(1.25, 0.5));
  for (let t = 0; t < 5; t += 0.1) for (const x of shakeAt(t, 0.5)) expect(Math.abs(x)).toBeLessThanOrEqual(0.5 + 1e-9);
  expect(shakeAt(2, 0).map(Math.abs)).toEqual([0, 0, 0]);
});

test("a chase on a missile (msl:last): resolved at the cut, followed; burst, the eye stays where it was", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage();
  const js = page.js;
  const eyes: number[][] = [];
  let k = 0;
  // (the missile 7 flying north at 600 m/s from its launch; after 10 frames it bursts — gone)
  page.js = async <T>(expr: string): Promise<T> => {
    if (expr.includes(`__bh.film.subject("msl:last")`)) return { id: "msl:7", p: P0, fwd: N, up: UP, len: 4 } as T;
    if (expr.includes(`__bh.film.subject("msl:7")`)) {
      const n = k++;
      return {
        s: n < 10 ? { p: [P0[0], P0[1], P0[2] + n * 25], fwd: N, up: UP, len: 4 } : null,
        n,
        g: null,
      } as T;
    }
    const m = /__bh\.film\.eye\(([^)]*)\)/.exec(expr);
    if (m) eyes.push(m[1]!.split(",").map(Number));
    return js<T>(expr);
  };
  const D = new Director(page, { filmDir: dir });
  await D.recordPromo({ fps: 24, width: 320, height: 180, dataS: 1, shotDataS: 1, prerollS: 0 });
  await D.program([{ kind: "chase", about: "msl:last", back: 20, up: 3, lag: 0, hold: 1, label: "the missile" }]);
  await D.roll(1);
  await D.stop();
  expect(eyes.length).toBeGreaterThan(12);
  // (the eye moved north with it, then held still once it burst)
  const lat = eyes.map((e) => e[0]!);
  expect(lat[8]!).toBeGreaterThan(lat[1]!);
  expect(lat.at(-1)).toBeCloseTo(lat.at(-2)!, 9);
});

test("a shot held until its cut plays its moves over MOVE_SPAN seconds, a timed shot over its hold", () => {
  // (PV4: the valley's crane, `hold: 99`, its moves eased over 99 s — 9 % played before the cut; the witness: the old law, the hold
  // itself, gives 99)
  expect(moveSpan(99)).toBe(MOVE_SPAN);
  expect(moveSpan(60)).toBe(MOVE_SPAN);
  expect(moveSpan(5)).toBe(5);
  expect(moveSpan(9.5)).toBe(9.5);
  const old = (hold: number) => hold;
  expect(old(99)).not.toBe(moveSpan(99));
  // (8 s into a hold-until-cut orbit: its moves done)
  expect(Math.min(1, 8 / moveSpan(99))).toBe(1);
});

test("PV6: the render settings asked applied, checked each second of the film; one drifted put back, said in cuts.json", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage({ driftAt: 20 });
  const D = new Director(page, { filmDir: dir });
  await D.recordPromo({
    fps: 24,
    width: 320,
    height: 180,
    pixelRatio: 1.5,
    subsampling: 4,
    shading: "quarter",
    scale: 0.75,
    flare: 0.02,
  });
  // (the page's settings as asked: the pixel ratio, the subsampling, the shading, the lens flare; SDR; no dynamic resolution)
  expect(page.settings).toMatchObject({
    pixelRatio: 1.5,
    realtimeSubsampling: 4,
    earthRasterShading: "quarter",
    lensFlare: 0.02,
    hdr: "off",
    dynamicResolution: false,
    earthPipeline: "raster",
  });
  await D.play({ kind: "group", targets: ["self"], yaw: 90, pitch: 10, fov: 40, hold: 3, label: "the flight" });
  await D.roll(2);
  // (the shading set back to « auto » at the 20th step: seen at the next check, put back)
  expect(page.settings.earthRasterShading).toBe("quarter");
  expect(page.log).toContain("settings put back");
  await D.stop();
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  expect(cuts.render.asked).toMatchObject({ pixelRatio: 1.5, earthRasterShading: "quarter", scale: 0.75, fps: 24 });
  expect(cuts.render.drift.map((d: { what: string }) => d.what)).toEqual(['earthRasterShading "auto" ≠ "quarter"']);
  // (checked at the start, at the first frame, at each second's end)
  expect(cuts.render.seen.length).toBeGreaterThanOrEqual(3);
}, 60_000);

test("PV6: PROMO_FPS=game — the game's rate measured over frames drawn back to back, the film at it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage();
  const D = new Director(page, { filmDir: dir });
  await D.recordPromo({ fps: "game", width: 320, height: 180, audio: false });
  // (measured at the first roll, over its first shot: 24 until then)
  expect(D.fps).toBe(24);
  await D.play({ kind: "group", targets: ["self"], yaw: 90, pitch: 10, fov: 40, hold: 3, label: "the flight" });
  await D.roll(0.5);
  // (the fake page draws them all at once: the display's 60 at most; the film started again at it)
  expect(D.fps).toBe(60);
  expect(page.log.filter((x) => x === "film start").length).toBe(2);
  await D.stop();
  // (kept after the film's end: the test's checks)
  expect(D.fps).toBe(60);
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  expect(cuts.fps).toBe(60);
  expect(cuts.frames).toBe(30);
  expect(cuts.render.asked.fps).toBe("game");
  expect(cuts.render.measured.fps).toBe(60);
}, 60_000);

test("RM12 — at the machine's real profile: no quality setting asked, the rate measured at each shot, each frame its shot's step", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  let drawMs = 1000;
  let env = "orbit";
  const page = fakePage({ drawMs: () => drawMs, env: () => env });
  const D = new Director(page, { filmDir: dir });
  // (HDR refused: the profiles are SDR's — Q15)
  await expect(new Director(fakePage(), { filmDir: dir }).recordPromo({ profile: true, hdr: true })).rejects.toThrow("Q15");
  await D.recordPromo({ fps: "game", profile: true, width: 320, height: 180, audio: false });
  // (the game's automatic mode asked, nothing it chooses: no pixel ratio, shading, scale written — negative: the asked film writes them)
  expect(page.settings).toMatchObject({ quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", earthPipeline: "raster" });
  for (const k of ["pixelRatio", "earthRasterShading", "earthRasterScale"]) expect(page.settings[k]).toBeUndefined();
  // (two shots, the game drawing 48 frames in 1 s at the first, in 1.6 s at the second: 48 then 30 i/s)
  await D.play({ kind: "free", every: "__bh.settings.yaw += 15 * dt", hold: 0.5, label: "orbit" });
  await D.roll(0.5);
  drawMs = 1600;
  env = "relief";
  await D.play({ kind: "group", targets: ["self"], yaw: 90, pitch: 10, fov: 40, hold: 0.5, label: "relief" });
  await D.roll(0.5);
  const film = await D.stop();
  // (the film not started again at a measure: its tape, its clock one)
  expect(page.log.filter((x) => x === "film start").length).toBe(1);
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  expect(cuts.render.profile).toBe(true);
  expect(cuts.render.rates.map((r: { label: string }) => r.label)).toEqual(["orbit", "relief (alone)"]);
  // (in motion: the free camera's own motion played with the steps measured; the chase's without)
  expect(page.log.filter((x) => x.startsWith("measured in motion"))).toEqual(["measured in motion (turned)", "measured in motion"]);
  expect(cuts.render.rates.map((r: { measured: { env: string } }) => r.measured.env)).toEqual(["orbit", "relief"]);
  const [a, b] = cuts.render.rates.map((r: { fps: number }) => r.fps);
  expect(Math.abs(a - 48)).toBeLessThanOrEqual(4);
  expect(Math.abs(b - 30)).toBeLessThanOrEqual(3);
  // (each frame stepped at its shot's rate, the film's length its seconds asked, to a frame)
  const steps = page.log.filter((x) => x.startsWith("dt ")).map((x) => Number(x.slice(3)));
  expect(new Set(steps)).toEqual(new Set([a, b]));
  expect(Math.abs(cuts.render.seconds - 1)).toBeLessThanOrEqual(1 / b);
  expect(cuts.frames).toBe(Math.round(0.5 * a) + Math.round(0.5 * b));
  // (encoded from each frame's own length, shown at 60 i/s — when this machine has ffmpeg: the CI's runner has none, 17 Dec 2026)
  if (Bun.which("ffmpeg") || existsSync("/opt/homebrew/bin/ffmpeg")) expect(film).toBeTruthy();
  expect(existsSync(join(dir, "frames.txt"))).toBe(false);
}, 60_000);

test("a free camera's path (PV5): through its keys, its height on a log scale, longitudes the short way round", async () => {
  const { pathAt } = await import("./e2e/lib/director");
  const keys = [
    { u: 0, at: { lat: 30, lon: 170, h: 2e7 }, look: { lat: 40, lon: -74, h: 0 }, fov: 40 },
    { u: 0.5, at: { lat: 40, lon: -175, h: 2e5 }, look: { lat: 40.7, lon: -74, h: 300 }, fov: 30 },
    { u: 1, at: { lat: 40.7, lon: -74.1, h: 2e3 }, look: { lat: 40.71, lon: -74.0, h: 300 }, fov: 25 },
  ];
  const a = pathAt(keys, 0),
    m = pathAt(keys, 0.5),
    b = pathAt(keys, 1);
  expect(a.at.h).toBeCloseTo(2e7, -2);
  expect(m.at.h).toBeCloseTo(2e5, -1);
  expect(b.at.h).toBeCloseTo(2e3, 0);
  expect((((m.at.lon % 360) + 540) % 360) - 180).toBeCloseTo(-175, 6);
  // (between 170° and -175°: across the antimeridian, not back over 0°)
  const q = pathAt(keys, 0.25).at.lon;
  expect(q > 170 || q < -170).toBe(true);
  // (a quarter of the way down from 20 000 km to 200 km: ~2 000 km on the log scale, not 10 000)
  expect(pathAt(keys, 0.25).at.h).toBeLessThan(5e6);
  expect(b.fov).toBeCloseTo(25, 6);
  expect(b.look!.h).toBeCloseTo(300, 6);
});

test("a free camera's path under the sea (29 Dec 2026): its heights as they are — held at 1 m by the log scale, the eye never went under", async () => {
  const { pathAt } = await import("./e2e/lib/director");
  const key = (u: number, h: number) => ({ u, at: { lat: 43, lon: 6.2, h }, heading: 0, pitch: 0 });
  const under = [key(0, -3), key(0.4, 0), key(1, 8)];
  expect(pathAt(under, 0).at.h).toBeCloseTo(-3, 6);
  expect(pathAt(under, 0.2).at.h).toBeLessThan(-0.5);
  expect(pathAt(under, 0.4).at.h).toBeCloseTo(0, 6);
  expect(pathAt(under, 1).at.h).toBeCloseTo(8, 6);
  // (a descent from high up keeps its log scale: halfway from 1 000 to 10 m, 100 m)
  expect(pathAt([key(0, 1000), key(1, 10)], 0.5).at.h).toBeCloseTo(100, 6);
});
test("a free camera's path (PV5): its pace goes on through a key unevenly spaced — no jolt (Sam, 3 Dec 2026: « trop brusques »)", async () => {
  const { pathAt } = await import("./e2e/lib/director");
  // (keys at 0, 0.2, 1: the second segment four times longer; a lateral move at an even 10° per unit of u)
  const keys = [0, 0.2, 1].map((u) => ({ u, at: { lat: 10 * u, lon: 0, h: 1e4 }, heading: 0 }));
  const speed = (u: number, d = 1e-4) => (pathAt(keys, u + d).at.lat - pathAt(keys, u - d).at.lat) / (2 * d);
  // (on both sides of the key the same speed: the old curve, its tangent per segment's own parameter, went 25 → 6.25)
  expect(speed(0.2 - 2e-4)).toBeCloseTo(speed(0.2 + 2e-4), 1);
  // (through its keys still; inside the long segment the pace even, as the move — the ends' tangents halved, as before)
  for (const u of [0, 0.2, 1]) expect(pathAt(keys, u).at.lat).toBeCloseTo(10 * u, 9);
  expect(speed(0.5)).toBeGreaterThan(8);
  expect(speed(0.5)).toBeLessThan(13);
  // (evenly spaced keys: the plain Catmull-Rom curve as before)
  const even = [0, 0.5, 1].map((u, i) => ({ u, at: { lat: [0, 4, 6][i]!, lon: 0, h: 1e4 }, heading: 0 }));
  const p0 = 0,
    p1 = 0,
    p2 = 4,
    p3 = 6,
    w = 0.5;
  const cr = 0.5 * (2 * p1 + (-p0 + p2) * w + (2 * p0 - 5 * p1 + 4 * p2 - p3) * w * w + (-p0 + 3 * p1 - 3 * p2 + p3) * w ** 3);
  expect(pathAt(even, 0.25).at.lat).toBeCloseTo(cr, 9);
});

test("a frame's data wait (PV5): the reasons given up on compared without their numbers, each alone — a new kind waits the full cap again", () => {
  const a = ["tiles 17 + orthophotos 0 pending", "near scene pending: building a full scene (cover, 3.1 s)"];
  const b = ["near scene pending: building a full scene (cover, 63.5 s)", "tiles 2 + orthophotos 0 pending"];
  expect(whyKeys(a)).toEqual(["tiles # + orthophotos # pending", "near scene pending: building a full scene (cover, # s)"]);
  const gaveUp = whyKeys(a).join("\n");
  // (the same kinds, other numbers, another order; one of them alone: nothing new)
  expect(newWhy(gaveUp, b)).toBe(false);
  expect(newWhy(gaveUp, ["tiles 9 + orthophotos 1 pending"])).toBe(false);
  // (a kind not given up on yet: new)
  expect(newWhy(gaveUp, ["near scene degraded"])).toBe(true);
  expect(newWhy(gaveUp, [...b, "cells: 81 queued, 3 running, 0 past the bound"])).toBe(true);
});

test("a free camera's path (PV5): never past a key to come back — a key over the next one's place, the eye coming straight down", async () => {
  const { pathAt } = await import("./e2e/lib/director");
  // (a sweep of 12° high, then straight down over 72.5°, then a short glide: the old curve carried the sweep on below the key and past)
  const lons = [60, 72.5, 72.5, 72.46];
  const keys = [0, 0.1, 0.5, 1].map((u, i) => ({ u, at: { lat: 0, lon: lons[i]!, h: [5e7, 3e6, 2e5, 3e4][i]! }, heading: 0 }));
  let top = Number.NEGATIVE_INFINITY;
  for (let k = 0; k <= 400; k++) top = Math.max(top, pathAt(keys, k / 400).at.lon);
  expect(top).toBeLessThanOrEqual(72.5 + 1e-9);
  // (between the two keys over the same place: still)
  for (const u of [0.2, 0.3, 0.4]) expect(pathAt(keys, u).at.lon).toBeCloseTo(72.5, 9);
  // (the height on its log scale goes down all the way)
  for (let k = 1; k <= 100; k++) expect(pathAt(keys, k / 100).at.h).toBeLessThanOrEqual(pathAt(keys, (k - 1) / 100).at.h + 1e-6);
});

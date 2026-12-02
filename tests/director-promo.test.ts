import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import { Director } from "./e2e/lib/director";

// The e2e director's promo mode (docs/PLAN-VIDEOS-PROMO.md PV0 — Sam, 2 Dec 2026: « voir le jeu en 24 fps et donc la vidéo en 24 fps »):
// a film captured frame by frame on its own clock — each frame one step of 1/24 s, that step's frame alone captured, the scene's data
// waited for, the shots' holds and zooms on the film's clock (not the wall's, which a slow capture stretches) —, then encoded at 24 i/s.
// Driven here against a page simulated in a few lines: what the director asks of it, in what order.

/** a tiny valid PNG (16×16 grey) — ffmpeg reads the frames */
function png(): string {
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
  const W = 16;
  const ihdr = new Uint8Array(13);
  const d = new DataView(ihdr.buffer);
  d.setUint32(0, W);
  d.setUint32(4, W);
  ihdr.set([8, 0, 0, 0, 0], 8);
  const raw = new Uint8Array(W * (W + 1)).map((_, i) => (i % (W + 1) === 0 ? 0 : 128));
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", new Uint8Array()),
  ];
  return Buffer.concat(parts).toString("base64");
}

function fakePage() {
  const log: string[] = [];
  let completed = 0;
  let missing = 3;
  const P = png();
  const page = {
    log,
    js: async <T>(expr: string): Promise<T> => {
      if (expr.includes("__bh.film.frame()")) {
        log.push("step");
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
        setTimeout(() => (completed += n), 5);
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
      send: async <T>(method: string): Promise<T> => {
        if (method === "Page.captureScreenshot") {
          log.push("capture");
          return { data: P } as T;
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

test("a program: an orbit eased over its hold — its angles and distance each frame on the film's clock —, then a tripod held to the end", async () => {
  const dir = mkdtempSync(join(tmpdir(), "promo-"));
  const page = fakePage();
  const set: { yaw: number; dist: number }[] = [];
  const js = page.js;
  page.js = async <T>(expr: string): Promise<T> => {
    const m = /Object\.assign\(__bh\.camera\.outside, \{ yaw: ([-\d.]+), pitch: [-\d.]+, dist: ([-\d.]+) \}\)/.exec(expr);
    if (m) set.push({ yaw: Number(m[1]), dist: Number(m[2]) });
    if (expr.includes("__bh.film.tripod(")) page.log.push(`tripod ${/tripod\(([^)]*)\)/.exec(expr)?.[1]}`);
    return js<T>(expr);
  };
  const D = new Director(page, { filmDir: dir });
  await D.recordPromo({ fps: 24, width: 320, height: 180, dataS: 1, shotDataS: 1, prerollS: 0 });
  await D.program([
    { kind: "orbit", yaw: [180, 90], pitch: 8, dist: [40, 80], hold: 1, label: "a reveal round it" },
    { kind: "tripod", lat: 37.81, lon: -122.48, h: 3, hold: 0.5, label: "Golden Gate, from the shore" },
  ]);
  await D.roll(2);
  // (the orbit's moves: from its start to its end, monotonic, eased — slow at both ends)
  const yaws = set.map((x) => x.yaw);
  expect(yaws[0]).toBe(180);
  expect(Math.min(...yaws)).toBeCloseTo(90, 0);
  for (let i = 1; i < yaws.length; i++) expect(yaws[i]!).toBeLessThanOrEqual(yaws[i - 1]! + 1e-9);
  const steps = yaws.slice(1).map((y, i) => yaws[i]! - y);
  expect(steps[0]!).toBeLessThan(steps[Math.floor(steps.length / 2)]!);
  expect(set.at(-1)!.dist).toBeCloseTo(80, 0);
  // (the tripod set at its place once, at 1 s, and held to the film's end — 2 s —: no cut after it)
  expect(page.log.filter((x) => x.startsWith("tripod"))).toEqual(["tripod 37.81, -122.48, 3"]);
  await D.stop();
  const cuts = JSON.parse(readFileSync(join(dir, "cuts.json"), "utf8"));
  expect(cuts.cuts.map((c: { label: string }) => c.label)).toEqual(["a reveal round it", "Golden Gate, from the shore"]);
  expect(cuts.cuts[1].t).toBeCloseTo(1, 1);
}, 60_000);

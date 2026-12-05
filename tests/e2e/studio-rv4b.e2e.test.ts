import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED } from "./lib/j0-scene";

// PLAN-RENDU-VIDEO-AAA RV4 (rest, 5 Dec 2026) — a film's file written as it is made, at a rate of its own, its frames also as PNGs.
// From the F-35's cockpit 900 m over the Chamonix valley under its altitude hold and autothrottle (the place, the craft and the holds
// asserted before and after each film — E2E-VOLS rule 13; raster ground and forests, the HUD kept), three Studio films of 3 s (72 frames,
// 1280×720, 24 fps) from the same instant, each frame also written as a PNG (the image the encoder was given): (A) H.264 at a constant
// quantizer of 14 (RV4B_QP), its picture spooled into the browser's own file system; (B) 0.25 bit per pixel — the old rate — its picture kept in
// the memory (the old path, `spoolToDisk(false)`); (C) 0.5 bit per pixel, spooled. Each file read back: ffprobe (codec, frames, length,
// bitrate, its sound's track), every frame decoded without an error, the fragments interleaved (sound among the first packets); its
// quality against its own PNGs (PSNR of frames 0, 36, 71: in luma — the PNG put in the encoder's own BT.709 limited-range 4:2:0 —, the
// encoder's loss; and in RGB, what the eye gets, capped near 37 dB here by the 4:2:0 colour of the HUD's thin lines). Then the sync witness through the same path (beeps at 1.000 and
// 2.050 s against white frames: 0 ± 1 frame, +50 ± 10 ms), and the browser's file system left without a spool. Board:
// docs/progress/rendu-video/rv4b-rates.jpg (frame 36: the PNG | A | B | C, a crop at 2×).
// Duration: ~4 min on this Mac.
// Done when: the three films have 72 frames, their sound, no decoding error; A and C spooled on disk, B in memory; the rates in order
// (B's bits fewest); every PNG written; the sync witness reads 0 and +50 ms; no spool left.

afterAll(stopServer);
const OUT = process.env.RV4B_OUT ?? "remote-results/studio-rv4b";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
const W = 1600;
const H = 900;
const FW = 1280;
const FH = 720;
const FRAMES = 72;
/** a film's longest run [s]: past it, stopped and told */
const FILM_CAP_S = 240;
const PICK = [0, 36, 71];
/** the flight: its holds, its engine, where it is (in the valley: 45.8–46.0 N, 6.7–7.0 E) */
const FLIGHT = `(() => { const c = __bh.camera; const g = c.geoNow();
  return { alt: c.jetModes.alt, spd: c.jetModes.spd, engine: c.pilot?.engineNow ?? 0, craft: __bh.fleet.active, mount: __bh.settings.shipMount,
    lat: +(g?.lat ?? 0).toFixed(3), lon: +(g?.lon ?? 0).toFixed(3), seaAlt: Math.round(g?.alt ?? 0), speed: Math.round(g?.speed ?? 0) }; })()`;
type Flight = {
  alt: number | null;
  spd: number | null;
  engine: number;
  craft: string;
  mount: string;
  lat: number;
  lon: number;
  seaAlt: number;
  speed: number;
};
const inValley = (f: Flight) => f.lat > 45.8 && f.lat < 46.0 && f.lon > 6.7 && f.lon < 7.0;

type Report = {
  running: false;
  frames: number;
  bytes: number;
  wallS: number;
  error: string | null;
  sound: { seconds: number; rmsDb: number } | null;
  soundError: string | null;
  file: { kind: string; name: string | null; bytes: number; spool: string; videoBytes: number } | null;
  rate: { bpp?: number; qp?: number } | null;
  png: number;
  summary: { median: number; p95: number; waited: number; incomplete: number };
};

/** film A's quantizer (RV4B_QP: its calibration — the Studio's « constant quality » is VIDEO_RATES.constant) */
const QP = Number(process.env.RV4B_QP ?? 14);
const FILMS = [
  { id: "A", label: `quantificateur ${QP}, tampon disque`, rate: { qp: QP }, disk: true },
  { id: "B", label: "0,25 bit/pixel, mémoire (l'ancien chemin)", rate: { bpp: 0.25 }, disk: false },
  { id: "C", label: "0,5 bit/pixel, tampon disque", rate: { bpp: 0.5 }, disk: true },
] as const;

describe.skipIf(!E2E)("RV4 — the film's file written as it is made", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const fp = Bun.which("ffprobe") ?? "/opt/homebrew/bin/ffprobe";
  const read = async (expr: string, bytes: number, file: string) => {
    const parts: Uint8Array[] = [];
    for (let off = 0; off < bytes; off += 4 << 20) {
      const b64 = await app.js<string>(expr.replace("$OFF", String(off)));
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    await Bun.write(file, new Blob(parts as BlobPart[]));
  };
  /** ffprobe: the picture's codec, frames, length, bitrate; the sound's codec and length; the first 60 packets' kinds */
  const probe = (file: string) => {
    const p = Bun.spawnSync([
      fp,
      "-v",
      "error",
      "-count_frames",
      "-show_entries",
      "stream=codec_type,codec_name,nb_read_frames,duration,bit_rate",
      "-of",
      "json",
      file,
    ]);
    const streams = (JSON.parse(p.stdout.toString() || "{}").streams ?? []) as {
      codec_type: string;
      codec_name: string;
      nb_read_frames?: string;
      duration?: string;
      bit_rate?: string;
    }[];
    const v = streams.find((s) => s.codec_type === "video");
    const a = streams.find((s) => s.codec_type === "audio");
    const pk = Bun.spawnSync([fp, "-v", "error", "-show_entries", "packet=codec_type", "-read_intervals", "%+#60", "-of", "csv=p=0", file]);
    const first = pk.stdout.toString().trim().split("\n");
    const dec = Bun.spawnSync([ff, "-v", "error", "-i", file, "-f", "null", "-"]);
    return {
      video: v
        ? { codec: v.codec_name, frames: Number(v.nb_read_frames), s: Number(v.duration), mbps: +(Number(v.bit_rate) / 1e6).toFixed(2) }
        : null,
      audio: a ? { codec: a.codec_name, s: Number(a.duration) } : null,
      audioInFirst60: first.filter((x) => x === "audio").length,
      decodeErrors: dec.stderr.toString().trim().split("\n").filter(Boolean).length,
    };
  };
  /** PSNR [dB] of a film's frame `i` against its own PNG: in RGB (what the eye gets) and in luma (the encoder's loss: the PNG put
   *  in the encoder's BT.709 limited-range 4:2:0 first, so that the colour's subsampling does not count) */
  const psnr = (mp4: string, png: string, i: number) => {
    const run = (graph: string, re: RegExp) => {
      const r = Bun.spawnSync([ff, "-v", "info", "-i", mp4, "-i", png, "-lavfi", graph, "-frames:v", "1", "-f", "null", "-"]);
      const m = re.exec(r.stderr.toString());
      return m ? (m[1] === "inf" ? 99 : +Number(m[1]).toFixed(2)) : Number.NaN;
    };
    const sel = `[0:v]select=eq(n\\,${i})`;
    return {
      rgb: run(`${sel},format=rgb24[a];[1:v]format=rgb24[b];[a][b]psnr`, /average:([\d.]+|inf)/),
      y: run(`${sel},format=yuv420p[a];[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[b];[a][b]psnr`, / y:([\d.]+|inf)/),
    };
  };

  test("three films at their rates, spooled or not, their PNGs; the sync through the disk path", async () => {
    await app.step("le F-35 posé au-dessus de Chamonix (900 m), cockpit");
    await app.js(`(async () => { Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(45.89, 6.83, 900, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset();
      Object.assign(__bh.settings, { earthRasterShading: "every", realtimeSubsampling: 1, dof: false, motionBlur: 0, lensFlare: 0 }); __bh.touch(); return 1; })()`);
    await app.dataSettled("RV4b Chamonix", { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    await app.settled(120_000);
    await app.stepDone("posé, données là");

    await app.step("autopilote et autothrottle engagés, l'interface cachée");
    await app.js(`(() => { __bh.game.flyAt(45.89, 6.83, 900, 50, 170); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 170 }); __bh.camera.viewReset();
      __bh.freeze(false); return 1; })()`);
    await Bun.sleep(1500);
    const f0 = await app.js<Flight>(FLIGHT);
    console.log(`  flight before: ${JSON.stringify(f0)}`);
    expect(f0.craft).toBe("f35");
    expect(f0.mount).toBe("cockpit");
    expect(f0.alt).not.toBeNull();
    expect(f0.spd).not.toBeNull();
    expect(f0.engine).toBeGreaterThan(0);
    expect(inValley(f0)).toBe(true);
    await app.settled(60_000);
    await app.js(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
      for (let i = 0; i < 20; i++) { __bh.touch(); await f(); }
      __bh.renderer.settleExposure?.(); const ev = __bh.renderer.ev(__bh.settings);
      Object.assign(__bh.settings, { autoExposure: false, exposure: ev }); document.body.classList.add("hide-ui");
      for (let i = 0; i < 60; i++) { __bh.touch(); await f(); } return 1; })()`);
    const snap = await app.js<string>(`JSON.stringify(__bh.game.snapshot("rv4b"))`);
    await app.stepDone("posée, état gardé (chaque film part du même instant)");

    const res: Record<string, { rep: Report; probe: ReturnType<typeof probe>; psnr: number[]; psnrY: number[]; heapMB: number[] }> = {};
    for (const f of FILMS) {
      await app.step(`film ${f.id} : ${f.label}`);
      // (each film from the same instant: the state put back, a second for the view to settle on it)
      await app.js(
        `(() => { __bh.freeze(false); __bh.game.importSave(${JSON.stringify(snap)}, false); __bh.studio.spoolToDisk(${f.disk}); return 1; })()`,
      );
      await app.settled(60_000);
      const started = await app.js<boolean>(
        `__bh.studio.start({ width: ${FW}, height: ${FH}, fps: 24, frames: ${FRAMES}, shutter: 0.5, waitCapS: 30, rate: ${JSON.stringify(f.rate)}, pngFolder: "rv4b-${f.id}" })`,
      );
      expect(started).toBe(true);
      const t0 = performance.now();
      const heap: number[] = [];
      let rep: Report | null = null;
      for (;;) {
        await Bun.sleep(1000);
        const st = await app.js<Report | { running: true; frame: number; frames: number } | null>("__bh.studio.state()");
        heap.push(await app.js<number>("Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576)"));
        const s = (performance.now() - t0) / 1000;
        if (st && !st.running) {
          rep = st as Report;
          break;
        }
        if (s > FILM_CAP_S) await app.js("__bh.studio.stop()");
        await app.progress(
          `image ${((st as { frame?: number })?.frame ?? 0) + 1} / ${FRAMES} · ${s.toFixed(0)} / ${FILM_CAP_S} s`,
          `tas JS ${heap.at(-1)} Mo`,
        );
      }
      const fl = await app.js<Flight>(FLIGHT);
      console.log(`  flight after film ${f.id}: ${JSON.stringify(fl)}`);
      expect(fl.craft).toBe("f35");
      expect(fl.alt).not.toBeNull();
      expect(fl.engine).toBeGreaterThan(0);
      expect(inValley(fl)).toBe(true);
      expect(Math.abs(fl.seaAlt - (f0.alt ?? 0))).toBeLessThan(200);
      const file = `${OUT}/rv4b-${f.id}.mp4`;
      await read("__bh.studio.videoPart($OFF, 4194304)", rep.bytes, file);
      const p = probe(file);
      const scores: number[] = [];
      const lumas: number[] = [];
      for (const i of PICK) {
        const name = `frame-${String(i).padStart(5, "0")}.png`;
        const b64 = await app.js<string>(`__bh.studio.pngFile("rv4b-${f.id}", "${name}")`);
        await Bun.write(
          `${OUT}/rv4b-${f.id}-${name}`,
          Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
        );
        const q = psnr(file, `${OUT}/rv4b-${f.id}-${name}`, i);
        scores.push(q.rgb);
        lumas.push(q.y);
      }
      res[f.id] = { rep, probe: p, psnr: scores, psnrY: lumas, heapMB: heap };
      console.log(
        `  film ${f.id} ${JSON.stringify({ file: rep.file, rate: rep.rate, png: rep.png, wallS: rep.wallS, sound: rep.sound?.seconds, probe: p, psnr: scores, psnrY: lumas, heapMB: [Math.min(...heap), Math.max(...heap)] })}`,
      );
      await app.stepDone(
        `${p.video?.frames} images ${p.video?.codec} ${p.video?.mbps} Mb/s · ${p.audio?.codec ?? "pas de son"} · fichier ${rep.file?.kind}, tampon ${rep.file?.spool} · ${rep.png} PNG · PSNR Y ${lumas.join(" / ")} dB, RVB ${scores.join(" / ")} dB · ${rep.wallS} s`,
        !rep.error && p.video?.frames === FRAMES && !!p.audio && p.decodeErrors === 0,
      );
    }

    await app.step("le témoin de synchro par le chemin disque");
    const sp = await app.js<{ bytes: number; disk: boolean }>("__bh.studio.syncProbe()");
    const SYNC = `${OUT}/rv4b-sync.mp4`;
    await read("__bh.studio.videoPart($OFF, 4194304)", sp.bytes, SYNC);
    const st = Bun.spawnSync([fp, "-v", "error", "-show_entries", "stream=codec_type,start_time", "-of", "json", SYNC]);
    const starts = Object.fromEntries(
      ((JSON.parse(st.stdout.toString() || "{}").streams ?? []) as { codec_type: string; start_time?: string }[]).map((s) => [
        s.codec_type,
        Number(s.start_time ?? 0),
      ]),
    ) as Record<string, number>;
    const fr = Bun.spawnSync([ff, "-v", "error", "-i", SYNC, "-an", "-vf", "scale=8:8", "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout;
    const white: number[] = [];
    for (let i = 0; i * 64 < fr.length; i++) if (fr[i * 64 + 27]! > 128) white.push(i / 24 + (starts.video ?? 0));
    const au = Bun.spawnSync([ff, "-v", "error", "-i", SYNC, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"]).stdout;
    const x = new Float32Array(au.buffer, au.byteOffset, Math.floor(au.byteLength / 4));
    const onsets: number[] = [];
    for (let k = 0; k < x.length; k++)
      if (Math.abs(x[k]!) > 0.05) {
        onsets.push(k / 48000 + (starts.audio ?? 0));
        k += 24000;
      }
    const offs = onsets.map((t, k) => +((t - (white[k] ?? Number.NaN)) * 1000).toFixed(1));
    await app.stepDone(
      `disque : ${sp.disk} · écarts ${offs.join(" et ")} ms`,
      sp.disk && Math.abs(offs[0] ?? 999) < 1000 / 24 && Math.abs((offs[1] ?? 999) - 50) < 10,
    );

    await app.step("le système de fichiers du navigateur après");
    const files = await app.js<{ name: string; kind: string; size: number }[]>("__bh.studio.files()");
    const spools = files.filter((f) => f.name.startsWith("spool-"));
    const films = files.filter((f) => f.name.startsWith("film-"));
    await app.stepDone(
      `${spools.length} tampon, ${films.length} films gardés (${films.map((f) => `${(f.size / 1e6).toFixed(1)} Mo`).join(", ")})`,
      spools.length === 0,
    );

    await app.step("la planche (image 36 : PNG | A | B | C, recadrée à 2×)");
    const crop = "crop=480:270:400:225,scale=960:540:flags=neighbor";
    const png36 = `${OUT}/rv4b-A-frame-00036.png`;
    const board = Bun.spawnSync([
      ff,
      "-v",
      "error",
      "-y",
      "-i",
      png36,
      "-i",
      `${OUT}/rv4b-A.mp4`,
      "-i",
      `${OUT}/rv4b-B.mp4`,
      "-i",
      `${OUT}/rv4b-C.mp4`,
      "-filter_complex",
      `[0:v]${crop}[p];[1:v]select=eq(n\\,36),${crop}[a];[2:v]select=eq(n\\,36),${crop}[b];[3:v]select=eq(n\\,36),${crop}[c];[p][a]hstack[t];[b][c]hstack[u];[t][u]vstack`,
      "-frames:v",
      "1",
      "-q:v",
      "3",
      `${BOARD}/rv4b-rates.jpg`,
    ]);
    await app.stepDone(
      board.exitCode === 0 ? `${BOARD}/rv4b-rates.jpg` : `planche ratée : ${board.stderr.toString().slice(0, 200)}`,
      board.exitCode === 0,
    );

    await Bun.write(
      `${OUT}/rv4b.json`,
      `${JSON.stringify({ films: res, sync: { starts, white, onsets, offsMs: offs, writer: sp }, files }, null, 1)}\n`,
    );

    for (const f of FILMS) {
      const r = res[f.id]!;
      expect(r.rep.error).toBeNull();
      expect(r.probe.video?.frames).toBe(FRAMES);
      expect(r.probe.audio?.codec).toBe("aac");
      expect(r.probe.decodeErrors).toBe(0);
      // (the fragments interleaved: the sound among the first packets, not after the whole picture)
      expect(r.probe.audioInFirst60).toBeGreaterThan(0);
      expect(r.rep.png).toBe(FRAMES);
      expect(r.rep.file?.spool).toBe(f.disk ? "browser" : "memory");
      expect(r.rep.file?.kind).toBe("browser");
    }
    expect(res.B!.probe.video!.mbps).toBeLessThan(res.C!.probe.video!.mbps);
    // (fewer bits, a lower luma PSNR on the three frames together)
    const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
    for (const f of FILMS) for (const v of [...res[f.id]!.psnr, ...res[f.id]!.psnrY]) expect(Number.isFinite(v)).toBe(true);
    expect(mean(res.B!.psnrY)).toBeLessThan(mean(res.C!.psnrY));
    expect(Math.abs(offs[0]!)).toBeLessThan(1000 / 24);
    expect(Math.abs(offs[1]! - 50)).toBeLessThan(10);
    expect(spools.length).toBe(0);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 900_000);
});

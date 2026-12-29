// The hangar's films (docs/PLAN-AVANT-JEU-AAA.md): each spacecraft in low Earth orbit, the camera going once round it — a loop — as
// the game draws it, converged, 1920 × 1080 → remote-results/turns/<craft>/NNN.jpg, then assets/far/far-turn-<craft>.mp4 (H.264, a key
// picture every 12: a drag seeks in it) and its first picture, assets/title/turn-<craft>-0.webp. FFmpeg and cwebp on the path.
//
//   bun scripts/title-turntables.ts [ranger,lander,endurance,shuttle] [views=288]        (12 s a turn at 24 images/s)
// VIEWS="0,72,144": those views only, no film (to frame). ENCODE=1: the film again from the pictures there.
// MAX=120: that many pictures, then let the machine go (run again: those there are kept, the film made once all are).
import { $ } from "bun";
import { existsSync, mkdirSync } from "node:fs";
import { App, stopServer } from "../tests/e2e/lib/app";

const crafts = (process.argv[2] ?? "ranger,lander,endurance,shuttle").split(",");
const N = Number(process.argv[3] ?? 288);
const only = process.env.VIEWS?.split(",").map(Number);
let left = Number(process.env.MAX ?? Number.POSITIVE_INFINITY);
/** the camera's distance [m], its height [°], its lens [°] */
const CAM: Record<string, { dist: number; pitch: number; fov: number }> = {
  ranger: { dist: 22.5, pitch: 12, fov: 38 },
  lander: { dist: 38, pitch: 11, fov: 38 },
  endurance: { dist: 116, pitch: 17, fov: 40 },
  shuttle: { dist: 60, pitch: 13, fov: 38 },
};
const dir = (v: string) => `remote-results/turns/${v}`;
const file = (v: string, k: number) => `${dir(v)}/${String(k).padStart(3, "0")}.jpg`;

async function encode(v: string) {
  const out = `assets/far/far-turn-${v}.mp4`;
  await $`ffmpeg -y -loglevel error -framerate 24 -i ${dir(v)}/%03d.jpg -vf scale=1280:720:flags=lanczos,format=yuv420p -c:v libx264 -preset veryslow -crf ${v === "endurance" ? 35 : 32} -g 12 -bf 0 -movflags +faststart -an ${out}`;
  await $`cwebp -quiet -q 78 -resize 1280 720 ${file(v, 0)} -o assets/title/turn-${v}-0.webp`;
  console.log(`${out}: ${(Bun.file(out).size / 1e6).toFixed(2)} MB`);
}

if (process.env.ENCODE) {
  for (const v of crafts) await encode(v);
  process.exit(0);
}

const app = await App.boot({ width: 1920, height: 1080, hash: "scene=game:artemis", tiles: true, telemetry: false });
try {
  await app.waitFor("__bh.camera.piloting", 120_000);
  for (const v of crafts) {
    mkdirSync(dir(v), { recursive: true });
    const c = CAM[v]!;
    // (low over the sunlit Earth, the Sun 42° from overhead: as the camera goes round, the craft's lit side, then the one the Earth lights from below)
    await app.js(`(() => { __bh.freeze(true); Object.assign(__bh.settings, { fov: ${c.fov}, dynamicResolution: false, showFps: false, motionBlur: 0, dof: false, lensFlare: 0, exposure: ${Number(process.env.EXPOSURE ?? 0.8)} });
      __bh.game.quality("high"); __bh.game.setDate("2026-06-21T11:00:00Z"); __bh.settings.vessel = ${JSON.stringify(v)};
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.orbitOver("earth", 22, -28, { altKm: 450 }); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      __bh.settings.shipMount = "around";
      document.body.classList.add("hide-ui", "benching");
      { const c = document.createElement("style"); c.textContent = "body > :not(#view) { visibility: hidden !important }"; document.head.append(c); }
      return 1; })()`);
    const view = (k: number) => `Object.assign(__bh.camera.outside, { yaw: ${(k * 360) / N}, pitch: ${c.pitch}, dist: ${c.dist} });`;
    await app.js(`(() => { for (let i = 0; i < 60; i++) { ${view(0)} __bh.step(1 / 30); } return 1; })()`);
    await Bun.sleep(12_000);
    const t0 = performance.now();
    for (let k = 0; k < N; k++) {
      if (only && !only.includes(k)) continue;
      if (!process.env.FRESH && existsSync(file(v, k))) continue;
      if (left-- <= 0) break;
      const phase = await app.js<string>(`(async () => { for (let i = 0; i < 3; i++) { ${view(k)} __bh.step(1e-4); } __bh.touch();
        const r = __bh.renderer, frame = () => new Promise((q) => requestAnimationFrame(q));
        const t0 = performance.now(); for (let i = 0; i < 6; i++) await frame();
        while (performance.now() - t0 < ${Number(process.env.HOLD ?? 900)} && r.lastPhase !== "converged") await frame();
        return r.lastPhase; })()`);
      const r = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 96 });
      await Bun.write(file(v, k), Buffer.from(r.data, "base64"));
      if (k % 48 === 0) console.log(`  ${v} ${k}/${N} · ${phase} · ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    }
    if (!only && existsSync(file(v, N - 1))) await encode(v);
    if (left <= 0) break;
  }
} finally {
  app.close();
  stopServer();
}
process.exit(0);

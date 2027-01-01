// Essai (1er janv. 2027) : la vague géante de Miller jouée sur la caméra de « ZZ b miller pres biais », l'horloge à 4 fois la vitesse réelle.
import { mkdirSync } from "node:fs";
import { App, stopServer } from "../../../../tests/e2e/lib/app";
const X = Number(process.env.VITESSE ?? 4);
const OUT = `remote-results/passage-x${X}`;
mkdirSync(OUT, { recursive: true });
const app = await App.boot({ width: 1280, height: 720, dpr: 1, lang: "fr", hash: `scene=${encodeURIComponent("ZZ b miller pres biais")}`, tiles: true, telemetry: false });
const S = 492.5490947;
try {
  await app.settled();
  await app.js(`(document.body.classList.add("hide-ui"), 1)`);
  const state = () =>
    app.js<{ t: number; oeil: number | null; eau: number | null }>(`(() => { const c = __bh.camera, t = __bh.time();
      try { const w = c.rigWorld(), ref = c.rigNearest(w.ours, w.X, t, (b) => b === "miller"), m = 1476.625 * __bh.settings.massSolar;
        const r = Math.hypot(w.X[0] - ref.C[0], w.X[1] - ref.C[1], w.X[2] - ref.C[2]);
        return { t, oeil: Math.round((r - ref.R) * m), eau: Math.round(c.reliefUnder(ref, w, t)) }; } catch (e) { return { t, oeil: null, eau: null }; } })()`);
  const t0 = (await state()).t;
  await app.js(`(Object.assign(__bh.settings, { timeSpeed: ${X / S}, animate: true }), __bh.touch(), 1)`);
  for (const at of (process.env.INSTANTS ?? "0,30,45,55,65,80,100,130,180").split(",").map(Number)) {
    for (let k = 0; k < 1200 && ((await state()).t - t0) * S < at; k++) await Bun.sleep(100);
    const a = await state();
    await app.snap(`${OUT}/${String(at).padStart(3, "0")}.png`);
    const b = await state();
    console.log(`  ${at} s : pris de ${((a.t - t0) * S).toFixed(1)} à ${((b.t - t0) * S).toFixed(1)} s, oeil ${a.oeil} → ${b.oeil} m, eau ${a.eau} → ${b.eau} m`);
  }
} finally {
  app.close();
  stopServer();
}
process.exit(0);

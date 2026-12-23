import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// probe — The flown drone's sound in the real page (PLAN-DRONE-SIM-AAA DS9), read on the engine bus's spectrum (__sound.busSpectrum,
// FFT 2048): the 5″ taken at Le Bourget and armed, its idle buzz — the spectrum's peak at its props' blade-passing frequency
// (audio/drone-voice.ts: 3 blades × its rotors' turns), as the game's droneSound says —; the throttle up: the peak moved up with
// the rotors and louder; the rocket's voice silent under it; a chipped prop beating once a turn (its voice's swing at the rotor's
// turns); parked (the F-35 taken): silent; the whoop: its buzz high. The spectra written to remote-results/drone-sound/spectra.json.
// Steps: 1 boot, the sound on · 2 the 5″ idle · 3 the throttle up · 4 a chipped prop · 5 the whoop · 6 parked.
// Duration: ~2 min on this Mac. Done when: every step's checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-sound";

interface Peak {
  hz: number;
  db: number;
  want: number;
  binHz: number;
  rms: number;
  /** the spectrum's strongest bin within its blade rate's ± max(2 bins, 3 %) [dB] — its line where the physics puts it */
  atBpf: number;
}

/** the blade rate's line is in the spectrum where expected and among its strongest: within 6 dB of the range's peak (the peak
 *  itself may be its second harmonic: a whoop's 6 pole pairs and 3 blades put its motors' whine at twice the blade rate) */
const lineOk = (p: Peak) => p.want > 0 && p.atBpf >= p.db - 6;

test.skipIf(!E2E)(
  "the drone heard: its buzz at its blade rate, up with the throttle, a chipped prop's beat, the whoop's higher, silent parked",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const spectra: Record<string, number[]> = {};
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["1 · démarrage, son", "2 · 5″ au ralenti", "3 · gaz", "4 · hélice abîmée", "5 · whoop", "6 · garé"]);
    const seconds = (s: number) => app.js(`new Promise((ok) => setTimeout(() => ok(true), ${Math.round(s * 1000)}))`);
    /** the engine bus's spectrum's peak between 60 Hz and 4 kHz, the voice's own buzz (its loudest rotor's blade rate), its RMS —
     *  the analyser's smoothing off: read once a second, its 0.8 blended each reading with the last (a stale spectrum fading 2 dB
     *  a reading) */
    const peak = async (name: string): Promise<Peak> => {
      const r = await app.js<Peak & { sp: number[] }>(`(() => {
      __bh.touch();
      __sound.busMeters.engine.smoothingTimeConstant = 0;
      const sp = __sound.busSpectrum("engine"); const sr = __sound.ctx.sampleRate, n = sp.length, binHz = sr / 2 / n;
      let best = -Infinity, k = 0;
      for (let i = Math.floor(60 / binHz); i < Math.min(n, 4000 / binHz); i++) if (sp[i] > best) { best = sp[i]; k = i; }
        const v = __bh.camera.droneSound(); let want = 0, top = 0;
        for (const r of v?.rotors ?? []) if (r.tone > top) { top = r.tone; want = r.bpfHz; }
        const w = Math.max(2 * binHz, 0.03 * want); let atBpf = -Infinity;
        for (let i = Math.floor((want - w) / binHz); i <= Math.ceil((want + w) / binHz); i++) if (sp[i] > atBpf) atBpf = sp[i];
        return { hz: k * binHz, db: best, want, binHz, atBpf, rms: __sound.busLevels().engine, sp: Array.from(sp.slice(0, Math.ceil(4000 / binHz))) };
      })()`);
      spectra[name] = r.sp;
      return { hz: r.hz, db: r.db, want: r.want, binHz: r.binHz, rms: r.rms, atBpf: r.atBpf };
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage, son");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", wind: 0, weather: "fair", damage: false,
        sound: true, dronePreset: "fpv5-freestyle" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      // (a key: the audio's user gesture — twice, as it was)
      await app.press("KeyT");
      await app.press("KeyT");
      const running = await app.waitOptional(`__sound.ctx?.state === "running"`, 10_000);
      check(running !== null, "the sound running");
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      const took = await app.js<string | null>("__bh.drone.fly()");
      check(took === null, `the drone taken (${took ?? "done"})`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone")`, 10_000);
      await app.stepDone("5″ pris, son en marche", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · 5″ au ralenti");
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      await app.js(`(__bh.camera.pilot.throttle = 0, __bh.drone.arm(true))`);
      await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      await seconds(1);
      const idle = await peak("5in-idle");
      check(
        lineOk(idle),
        `idle: its blade rate's line at ${idle.want.toFixed(0)} Hz, ${idle.atBpf.toFixed(1)} dB (the peak ${idle.hz.toFixed(0)} Hz, ${idle.db.toFixed(1)} dB)`,
      );
      // (its voices are made with its first thrust, 23 Dec 2026: none yet is silent too)
      const rocket = await app.js<number>(
        "(__sound.eng?.sub.gain.value ?? 0) + (__sound.engNoise ? __sound.engNoise.roar.gain.value + __sound.engNoise.rumble.gain.value : 0)",
      );
      check(rocket < 1e-3, `the rocket's voice silent under it (${rocket.toExponential(1)})`);
      await app.stepDone(`ralenti : ${idle.hz.toFixed(0)} Hz`, problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · gaz");
      await app.js("(__bh.camera.pilot.throttle = 0.45, true)");
      await seconds(0.8);
      const up = await peak("5in-throttle");
      check(
        lineOk(up) && up.want > 1.3 * idle.want,
        `the throttle up: its line at ${up.want.toFixed(0)} Hz, ${up.atBpf.toFixed(1)} dB (the peak ${up.hz.toFixed(0)} Hz), up from ${idle.want.toFixed(0)}`,
      );
      check(up.rms > idle.rms + 3, `louder: ${idle.rms.toFixed(1)} → ${up.rms.toFixed(1)} dB`);
      await app.js("(__bh.camera.pilot.throttle = 0.25, true)");
      await app.stepDone(`gaz : ${up.hz.toFixed(0)} Hz`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · hélice abîmée");
      await app.js("(__bh.camera.droneRun.flight.state.propHealth[0] = 0.6, true)");
      await seconds(0.5);
      const wob = await app.js<{ depth: number; lfo: number; rev: number }>(`(() => {
        const r = __sound.droneV.rotors[0]; const v = __bh.camera.droneSound().rotors[0];
        return { depth: r.lfoDepth.gain.value, lfo: r.lfo.frequency.value, rev: v.revHz }; })()`);
      check(
        wob.depth > 0.2 && Math.abs(wob.lfo - wob.rev) < 0.1 * wob.rev,
        `a chipped prop beats once a turn: depth ${wob.depth.toFixed(2)}, at ${wob.lfo.toFixed(0)} Hz (its turns ${wob.rev.toFixed(0)})`,
      );
      await app.stepDone("battement d'une hélice abîmée", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · whoop");
      await app.js(`(() => { __bh.camera.pilot.throttle = 0; __bh.settings.dronePreset = "whoop-65"; __bh.touch(); return 1; })()`);
      await seconds(0.2);
      await app.js("__bh.drone.relaunch()");
      await app.waitFor(`(__bh.touch(), __bh.drone.state().airframe.id === "whoop-65")`, 10_000);
      await app.waitOptional(`(__bh.touch(), !__bh.drone.state().armingDisabled.includes("BOOTGRACE"))`, 15_000);
      await app.js("__bh.drone.arm(true)");
      await app.waitOptional("(__bh.touch(), __bh.drone.state().armed)", 3_000);
      await app.js("(__bh.camera.pilot.throttle = 0.45, true)");
      await seconds(1);
      const w = await peak("whoop");
      check(
        lineOk(w) && w.want > up.want,
        `the whoop: its line at ${w.want.toFixed(0)} Hz, ${w.atBpf.toFixed(1)} dB (the peak ${w.hz.toFixed(0)} Hz, ${w.db.toFixed(1)} dB), above the 5″'s`,
      );
      await app.js("(__bh.camera.pilot.throttle = 0, true)");
      await app.stepDone(`whoop : ${w.hz.toFixed(0)} Hz`, problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · garé");
      await app.js(`(() => { __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 10_000);
      await seconds(0.6);
      const quiet = await app.js<number>(
        "__sound.droneV.rotors.reduce((a, r) => a + r.tone.gain.value + r.noise.gain.value + r.whine.gain.value, 0)",
      );
      check(quiet < 1e-3, `parked: its rotors silent (${quiet.toExponential(1)})`);
      await app.stepDone("garé, silencieux", problems.length === 0);
    } finally {
      writeFileSync(`${OUT}/spectra.json`, JSON.stringify(spectra));
      try {
        await app.js(`(() => { __bh.settings.dronePreset = "fpv5-freestyle"; return 1; })()`);
      } catch {}
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  300_000,
);

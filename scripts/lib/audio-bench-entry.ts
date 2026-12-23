// The page's side of scripts/audio-bench.ts: the game's own sound engine (audio/engine.ts), its scenes held and rendered offline —
// the audio thread's cost, the time an OfflineAudioContext takes for so many seconds of sound —, its start and its frames timed on
// the page's thread, the automations it writes counted.
import { type EngineState, SoundEngine } from "../../src/audio/engine";

const base: EngineState = {
  throttle: 0,
  rcs: 0,
  rcsPan: 0,
  spin: 0,
  torque: 0,
  inside: true,
  hearing: "cabin",
  air: 0,
  airspeed: 0,
  aboard: true,
  live: true,
  g: 1,
  space: { pos: [0, 0, 8], dist: 8, dop: 1, cutoff: 20000 },
};
const rotor = { revHz: 175, bpfHz: 524, motorHz: 1222, noiseHz: 1310, tone: 1, whine: 0.12, noise: 1, wobble: 0 };
const SCENES: Record<string, EngineState> = {
  // (nothing flown: the title, the free camera)
  "free camera": { ...base, aboard: false, inside: false, hearing: "outside", live: false },
  "orbit, at rest": base,
  "full thrust": { ...base, throttle: 1, air: 0.5, airspeed: 300 },
  "RCS, 6 clusters": { ...base, rcsClusters: [0, 1, 2, 3, 4, 5].map((k) => ({ pos: [k - 3, 1, -2], level: 0.6 })) },
  "F-35, cruise": { ...base, air: 0.6, airspeed: 240, jet: { spool: 0.8, thrust: 0.5, ab: 0, fan: 0 }, mask: true },
  "drone, hover": { ...base, inside: false, hearing: "outside", air: 1, airspeed: 5, drone: [rotor, rotor, rotor, rotor] } as EngineState,
  "rain, cabin": { ...base, air: 1, airspeed: 60, rain: 1 },
};

const stats = { params: 0 };
const P = AudioParam.prototype;
const set0 = P.setTargetAtTime;
P.setTargetAtTime = function (...a) {
  stats.params++;
  return set0.apply(this, a);
};

declare global {
  interface Window {
    audioBench: typeof audioBench;
    audioScenes: string[];
  }
}
window.audioScenes = Object.keys(SCENES);

/** A scene held `secs` s: rendered offline (ms, the best of `runs`), its level, its frames' cost and automations on a live context. */
async function audioBench(name: string, secs: number, runs: number, headphones = false) {
  const s = SCENES[name]!;
  const times: number[] = [];
  let rms = 0;
  let start = Number.POSITIVE_INFINITY;
  for (let k = 0; k < runs; k++) {
    const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: 48000 * secs, sampleRate: 48000 });
    const e = new SoundEngine({ offline: ctx });
    e.setHeadphones(headphones);
    const t0 = performance.now();
    await e.ready();
    start = Math.min(start, performance.now() - t0);
    // (the scene held, told again at 2, 4 … 8 s as the game's frames do: what the engine puts to sleep has had its time — 5 s)
    e.update(s);
    for (let at = 2; at <= Math.min(8, secs - 1); at += 2)
      void ctx.suspend(at).then(() => {
        e.update(s);
        void ctx.resume();
      });
    const t1 = performance.now();
    const b = await ctx.startRendering();
    times.push(performance.now() - t1);
    const d = b.getChannelData(0);
    let q = 0;
    for (let i = d.length >> 1; i < d.length; i++) q += d[i]! * d[i]!;
    rms = 10 * Math.log10(q / (d.length / 2) + 1e-20);
    e.dispose();
  }
  // the page's thread: 600 frames of it
  const ctx = new OfflineAudioContext({ numberOfChannels: 2, length: 48000, sampleRate: 48000 });
  const e = new SoundEngine({ offline: ctx });
  await e.ready();
  for (let i = 0; i < 60; i++) e.update(s);
  stats.params = 0;
  const t = performance.now();
  for (let i = 0; i < 600; i++) e.update(s);
  const frameUs = ((performance.now() - t) / 600) * 1000;
  const perFrame = stats.params / 600;
  e.dispose();
  times.sort((a, b) => a - b);
  return { name, renderMs: times[0]!, medianMs: times[times.length >> 1]!, secs, rms, startMs: start, frameUs, perFrame };
}
window.audioBench = audioBench;

// The sound's cost, scene by scene (docs/AUDIO.md « Le coût »): the game's own engine in headless Chrome —
//   render: the audio thread's work, the time an OfflineAudioContext takes to make a second of sound (its share of real time);
//   start:  the page's thread at the first click, the noises and the graph made;
//   frame:  the page's thread each frame (SoundEngine.update), and the automations it writes.
//
//   bun scripts/audio-bench.ts [--secs 20] [--runs 5] [--hrtf] [--json out.json]
import { withGpuPage } from "./lib/headless-gpu";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1]! : d;
};
const secs = Number(opt("--secs", "20"));
const runs = Number(opt("--runs", "5"));
const hrtf = args.includes("--hrtf");
const json = opt("--json", "");

const build = async (entry: string) => {
  const b = await Bun.build({ entrypoints: [entry], target: "browser", minify: true });
  if (!b.success) throw new Error(b.logs.join("\n"));
  return b.outputs[0]!.text();
};
const js = await build(`${import.meta.dir}/lib/audio-bench-entry.ts`);
const worklet = await build(`${import.meta.dir}/../src/audio/engine-worklet.ts`);
interface Row {
  name: string;
  renderMs: number;
  medianMs: number;
  secs: number;
  rms: number;
  startMs: number;
  frameUs: number;
  perFrame: number;
}
const rows: Row[] = [];
await withGpuPage(
  async (ev) => {
    await ev(
      `(()=>{const s=document.createElement("script");s.type="module";s.src="/bench.js";document.head.append(s);return new Promise(r=>s.onload=()=>r(true))})()`,
    );
    const scenes = await ev<string[]>(`new Promise(r=>{const w=()=>window.audioScenes?r(window.audioScenes):setTimeout(w,50);w();})`);
    for (const n of scenes) {
      const r = await ev<Row>(`audioBench(${JSON.stringify(n)}, ${secs}, ${runs}, ${hrtf})`);
      rows.push(r);
      console.log(
        `${n.padEnd(18)} render ${((r.renderMs / r.secs / 1000) * 100).toFixed(2).padStart(6)} % of real time (median ${((r.medianMs / r.secs / 1000) * 100).toFixed(2)}) · start ${r.startMs.toFixed(0).padStart(4)} ms · frame ${r.frameUs.toFixed(1).padStart(6)} µs, ${r.perFrame.toFixed(1).padStart(6)} automations · ${r.rms.toFixed(1)} dBFS`,
      );
    }
  },
  { files: { "/bench.js": js, "/audio-worklet.js": worklet } },
);
if (json) await Bun.write(json, JSON.stringify({ secs, runs, hrtf, rows }, null, 1));

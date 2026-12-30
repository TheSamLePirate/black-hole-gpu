// The near sea's water engine (docs/PLAN-MER-PROCHE-AAA.md): the files of Overclock.js (MIT) that its water reads, and the Three.js r187
// it ships, copied into vendor/overclock/ — never edited by hand, made again by this script from a checkout of its repository, our few
// changes (OURS) made on the way:
//   bun scripts/vendor-overclock.ts <checkout> [--check]
// Only what the entries below reach is taken. Three's `node_modules` folder becomes `three/` (ours ignores node_modules), the imports
// follow. --check: nothing written, an error where the copy differs.
import { existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";

const from = process.argv[2];
const check = process.argv.includes("--check");
if (!from || !existsSync(join(from, "engine/src/water/water.js")))
  throw new Error("usage: bun scripts/vendor-overclock.ts <checkout of Overclock.js> [--check]");
const OUT = "vendor/overclock";
/** what the near sea calls of it, and the workers those start by their URL */
const ENTRIES = [
  "engine/src/water/water.js",
  "engine/src/water/flood-worker.js",
  "engine/src/water/barrel-worker.js",
  "engine/src/water/sea-worker.js",
  "engine/src/render/three-adapter.js",
];
/**
 * What we change in it: a file, a piece of its text found there once, what takes its place.
 * - (29 Dec 2026) the ground under a sea can change: a game's relief comes in finer. Theirs bends its waves on the ground of the first
 *   moment, for good: a chart may be told so (`changed`), is then `old`, and another takes its place the way one coast gives way to the next.
 */
const OURS: [file: string, from: string, to: string][] = [
  // (the bed that is not seen — hidden by its own slope from an eye low over the water — was of a pale grey, the one that is, sand: a patch of
  // blue with a sharp edge in Edmunds's green shallows, 30 Dec 2026)
  ["engine/src/water/surface.js", "through.mul(bare.mul(.22))", "through.mul(vec3(.19,.155,.095).mul(bare))"],
  [
    "engine/src/water/pager.js",
    "      work.grant(page)\n",
    "      // (thrice as much while some lie on a ground that is no more, eight times while nobody sees it: unseen)\n      work.grant([...have.values()].some(t=>t.off>.02)?(unseen?8:3)*page:page)\n",
  ],
  // (the relief comes in finer under the water that is there: its tiles laid on the old one, dry where there are ten metres of water, stood for
  // forty seconds, made anew by their distance alone — a band of sand off Porquerolles, 30 Dec 2026)
  [
    "engine/src/water/pager.js",
    "filter(t=>t.ready&&t.stale).sort((a,b)=>away(a.box,eye)-away(b.box,eye))[0]??null",
    "filter(t=>t.ready&&t.stale).sort((a,b)=>(b.off>.02)-(a.off>.02)||away(a.box,eye)-away(b.box,eye))[0]??null",
  ],
  ["engine/src/water/pager.js", "await patch(tile,parts);made++;", "await patch(tile,parts);tile.off=0;made++;"],
  ["engine/src/water/pager.js", "    tile.ready=true;made++;", "    tile.ready=true;tile.off=0;made++;"],
  [
    "engine/src/water/pager.js",
    "    // The ground or the plan changed: every tile in the box is made anew.\n    changed(box=null){needed.clear();look.again=true;for(const t of have.values())if(!box||meet(t.box,box)){t.stale=true;t.parts=null}},",
    "    // The ground or the plan changed: every tile in the box is made anew. off: how much of one is\n    // no longer as it lies (0 … 1), those that are wrong first.\n    changed(box=null,off=null){needed.clear();look.again=true;for(const t of have.values())if(!box||meet(t.box,box)){t.stale=true;t.parts=null;t.off=off?off(t):0}},\n    get wrong(){return [...have.values()].some(t=>t.off>.02)},",
  ],
  ["engine/src/water/sea-ground.js", "const near=new Map(),wide=new Map(),", "let news=0\n  const near=new Map(),wide=new Map(),"],
  [
    "engine/src/water/sea-ground.js",
    "const [a,b,t]=key.split(',').map(Number),level=t*TIDE_STEP\n    // (The wide",
    "const [a,b,t]=key.split(',').map(Number),level=t*TIDE_STEP,since=news\n    // (The wide",
  ],
  [
    "engine/src/water/sea-ground.js",
    "    here.push(chart)\n",
    "    chart.old=news!==since\n    for(let k=here.length-1;k>=0;k--)if(here[k].key===key)here.splice(k,1)\n    here.push(chart)\n",
  ],
  // (the waves shown are those of a shore that is no more: the next ones get a third of the frames' time, not 1.2 ms of each)
  ["engine/src/water/water.js", "tideOf(chart)===tideOf(seen)?little:third", "tideOf(chart)===tideOf(seen)&&!seen.old?little:third"],
  // (what lies near the eye is drawn twice for the foam that stands up on it, under 40 m: near in height too — from a helicopter all of it was)
  [
    "engine/src/water/tiles.js",
    "  let close = length(max(max(least - U.eye.xy, U.eye.xy - most2), vec2f(0.0))) < ${HEAPS_FAR}.0;",
    "  let eye = U.eye.xzy;\n  let close = length(max(max(near - eye, eye - last), vec3f(0.0))) < ${HEAPS_FAR}.0;",
  ],
  // (the squares of the far sea a third wider: 44 % fewer triangles, no difference seen at the edge or from 40 m)
  ["engine/src/water/tiles.js", "const QUADS=8,HALF=128,", "const QUADS=8,HALF=96,"],
  // (bent on a ground that changed meanwhile: kept, old, until the next one is there — thrown away, nobody knew any more what breaks)
  [
    "engine/src/water/sea-ground.js",
    "for(let k=here.length-1;k>=0;k--)if(!near.has(here[k].key))here.splice(k,1)",
    "for(let k=here.length-1;k>=0;k--)if(here[k]!==chart&&!near.has(here[k].key))here.splice(k,1)",
  ],
  [
    "engine/src/water/sea-ground.js",
    "    state,keyOf,get here(){return here},\n",
    "    state,keyOf,get here(){return here},\n    // The ground changed in a box [x0, z0, x1, z1]: the squares over it, and those bent within them, are to be made anew.\n    changed(box=null){\n      const meets=(a,b)=>!box||(a+1)*W>box[0]&&(a-1)*W<box[2]&&(b+1)*W>box[1]&&(b-1)*W<box[3]\n      let any=false\n      for(const k of [...wide.keys()])if(meets(...k.split(',').map(Number)))wide.delete(k)\n      for(const k of [...near.keys()])if(meets(...k.split(',').slice(0,2).map(v=>Math.round(v*N/W)))){near.delete(k);any=true}\n      if(any)news++\n      for(const c of here)if(!near.has(c.key))c.old=true\n    },\n",
  ],
  [
    "engine/src/water/water.js",
    "!(have&&charts.from(have.key,x,z,tide())<.58)",
    "!(have&&!have.old&&charts.from(have.key,x,z,tide())<.58)",
  ],
  // (an eye carried along — an aircraft — is not one that leapt: src/sea/near/carried.ts says when the water runs ahead for it)
  [
    "engine/src/water/water.js",
    "floods={},breaks={},skyline=null,onProgress}){\n",
    "floods={},breaks={},skyline=null,ride=null,onProgress}){\n",
  ],
  [
    "engine/src/water/water.js",
    "      // (Water that comes into the live square as the eye walks up to it has\n",
    "      if(ride?.step(eye,start))anew=true\n      // (Water that comes into the live square as the eye walks up to it has\n",
  ],
  [
    "engine/src/water/water.js",
    "      hurried=ahead>0&&cut&&(live.reaches(eye)||!!wide?.reaches(eye))\n",
    "      hurried=ahead>0&&cut&&(live.reaches(eye)||!!wide?.reaches(eye))\n      if(hurried&&ride)hurried=ride.asks()\n",
  ],
  // (a rotor's wash, drawn pixel by pixel: rings of thirty centimetres and threads of foam a hand wide, that the live water's cells do not hold.
  // Sam, 30 Dec 2026: pushes on that water alone made a mat of white froth right under the rotor, where the sea is dark)
  [
    "engine/src/water/picture-wgsl.js",
    "import {pickWgsl} from './pick-wgsl.js'\n",
    'import {pickWgsl} from \'./pick-wgsl.js\'\nimport rotorWashWgsl from "../../../../src/shaders/rotor-wash.wgsl" with {type:"text"}\n',
  ],
  [
    "engine/src/water/picture-wgsl.js",
    "  crowd:'f32',\n",
    "  crowd:'f32',\n  // A rotor's wash: x, z of its middle, the rotor's radius, its height over the water; how hard it blows (0: none); its way over the water, and the air's past the rotor.\n  wash:'vec4f',washGo:'vec4f',washes:'f32',\n",
  ],
  [
    "engine/src/water/picture-wgsl.js",
    "fn white_of(q: Look, dir: vec3f, away: f32, which: u32) -> White {\n",
    "${rotorWashWgsl}\nfn white_of(q: Look, dir: vec3f, away: f32, which: u32) -> White {\n",
  ],
  [
    "engine/src/water/picture-wgsl.js",
    "  if (S.rain > 0.0) { ripple += water_rain(p, S.clock.w, S.rain, max(length(dx), length(dy))); }\n",
    "  if (S.rain > 0.0) { ripple += water_rain(p, S.clock.w, S.rain, max(length(dx), length(dy))); }\n  var washed = 0.0;\n  if (S.washes > 0.0 && depth > 0.02) {\n    let w = rotor_wash(p - S.wash.xy, p, S.clock.w, S.wash.z, S.wash.w, S.washes, S.washGo.xy, S.washGo.zw, min(length(dx), length(dy)), false);\n    ripple += vec3f(w.slope, w.rough);\n    washed = w.white;\n  }\n",
  ],
  // (its white is foam like any other there: lace, bubbles, light)
  [
    "engine/src/water/picture-wgsl.js",
    "  l.rolled = false;\n  l.floats = false;\n",
    "  l.rolled = false;\n  l.floats = false;\n  if (washed > 0.004) {\n    let more = min(2.0 * washed, 1.6);\n    l.share = max(l.share, smoothstep(0.004, 0.10, washed));\n    l.supply = max(l.supply, more);\n    l.wild = max(l.wild, 0.75 * smoothstep(0.35, 0.85, washed));\n    l.air = max(l.air, 0.35 * washed);\n  }\n",
  ],
  [
    "engine/src/water/picture-wgsl.js",
    "  l.foam = select(l.supply * S.foamGain > 0.02 && l.share > 0.002, l.share > 0.002, l.floats);\n",
    "  l.foam = select(l.supply * S.foamGain > 0.02 && l.share > 0.002, l.share > 0.002, l.floats);\n  if (washed > 0.03 && l.floats) { l.floats = false; l.foam = true; }\n",
  ],
  [
    "engine/src/water/picture.js",
    "  const api={ready,nodes,get bytes(){return bytes},kept,crowd,\n",
    "  const api={ready,nodes,get bytes(){return bytes},kept,crowd,\n    // A rotor over the water: {x, z, radius, height, strength, run: [x, z], past: [x, z]}, or null.\n    wash:null,\n",
  ],
  [
    "engine/src/water/picture.js",
    "heaps:u.heaps.value,crowd:most,",
    "heaps:u.heaps.value,crowd:most,wash:api.wash?[api.wash.x,api.wash.z,api.wash.radius,api.wash.height]:[0,0,1,1],washGo:api.wash?[...api.wash.run,...api.wash.past]:[0,0,0,0],washes:api.wash?.strength??0,",
  ],
  // (its spray: the finest drops, that hang in the air for a while; d.z, how much of what is thrown in shreds is that)
  [
    "engine/src/water/spray-wgsl.js",
    "  if (shred) { born(p, v * 0.8,",
    "  if (shred && roll() < o.d.z) { born(p, v * 0.8, o.c.w * mix(0.6, 1.5, roll()), mix(0.9, 2.1, roll()), MIST); }\n  else if (shred) { born(p, v * 0.8,",
  ],
  [
    "engine/src/water/spray.js",
    "spread=.5,amount=60,size=.05,torn=.3,drop=.0024}){",
    "spread=.5,amount=60,size=.05,torn=.3,drop=.0024,veil=0}){",
  ],
  ["engine/src/water/spray.js", "spread,size,torn,drop,0,0])", "spread,size,torn,drop,veil,0])"],
  // (what a rotor lifts goes with its wind, out along the water and up, and does not fall while it is seen)
  ["engine/src/water/spray-wgsl.js", "const VEIL = 3.0; ", "const MIST = 4.0;\nconst VEIL = 3.0; "],
  [
    "engine/src/water/spray.js",
    "cloud.select(c.y.greaterThanEqual(3).select(float(2),float(1)),float(0))",
    "cloud.select(c.y.greaterThanEqual(4).select(float(3),c.y.greaterThanEqual(3).select(float(2),float(1))),float(0))",
  ],
  [
    "engine/src/water/spray-wgsl.js",
    "  if (cloud > 1.5) { return veil_look(",
    "  if (cloud > 2.5) { return mist_look(drops, smp, q, seed, age, above, body); }\n  if (cloud > 1.5) { return veil_look(",
  ],
  [
    "engine/src/water/spray-wgsl.js",
    "// The finest drops, that hang in the air for a while: a breath with a grain.\n",
    "// Mist: drops too fine for a grain, in billows that come apart; thin, many of them over each other.\nfn mist_look(drops: texture_2d<f32>, smp: sampler, q: vec2f, seed: f32, age: f32, above: f32, body: f32) -> vec2f {\n  let at = vec2f(fract(seed * 91.7), fract(seed * 47.3));\n  let big = textureSampleLevel(drops, smp, at + 0.22 * q, 5.0).a;\n  let small = textureSampleLevel(drops, smp, at.yx - 0.55 * q, 4.0).a;\n  let deep = 0.48 * body * body * smoothstep(0.30 + 0.25 * age, 0.95, 0.62 * big + 0.38 * small + 0.18 * body);\n  return vec2f(0.95, (1.0 - exp(-deep)) * smoothstep(0.0, 0.15, age) * smoothstep(1.0, 0.25, age) * smoothstep(0.0, 1.0, above));\n}\n// The finest drops, that hang in the air for a while: a breath with a grain.\n",
  ],
  [
    "engine/src/water/spray-wgsl.js",
    "  let v = (d.v.xyz + (k * air - vec3f(0.0, 9.81, 0.0)) * dt) / (1.0 + k * dt);\n",
    "  let hangs = kind == MIST;\n  let v = select((d.v.xyz + (k * air - vec3f(0.0, 9.81, 0.0)) * dt) / (1.0 + k * dt), (d.v.xyz + vec3f(0.0, 0.25, 0.0) * dt) / (1.0 + 0.55 * dt), hangs);\n",
  ],
  // (its last seconds worked out at once held one image for 0.6 to 1 s, 30 Dec 2026: a water not shown yet may take them a few at a time. parts: true, a
  // run ahead is only begun by the update that asks for it, which draws nothing; runOn(n) goes on by n steps, true once it is there)
  [
    "engine/src/water/water.js",
    "  function runAhead({eye,time,datum,seconds,step}){\n    const start=performance.now()\n",
    "  let catching=null,arrived=false\n  function runAhead({eye,time,datum,seconds,step}){\n    const start=performance.now()\n",
  ],
  [
    "engine/src/water/water.js",
    "    for(let t=time-seconds;t<time-1e-6;t+=step){\n      const encoder=device.createCommandEncoder({label:'water, ahead'})\n",
    "    catching={eye,time,datum,seconds,step,start,t:time-seconds}\n    if(!water.parts)runOn(Infinity)\n  }\n  function runOn(most){\n    if(!catching)return true\n    const {eye,time,datum,seconds,step,start}=catching\n    for(let n=0;n<most&&catching.t<time-1e-6;n++,catching.t+=step){\n      const t=catching.t,encoder=device.createCommandEncoder({label:'water, ahead'})\n",
  ],
  [
    "engine/src/water/water.js",
    "    fields.tick(time);loose?.update(time,eye)\n    performance.measure('water: running ahead'",
    "    if(catching.t<time-1e-6)return false\n    catching=null;arrived=true\n    fields.tick(time);loose?.update(time,eye)\n    performance.measure('water: running ahead'",
  ],
  ["engine/src/water/water.js", "      if(hurried){turns.hold();runAhead({", "      if(hurried&&!arrived){turns.hold();runAhead({"],
  [
    "engine/src/water/water.js",
    "step:primed?1/20:1/30})}\n",
    "step:primed||water.parts?1/20:1/30})}\n      if(catching)return\n      const came=arrived\n      arrived=false\n",
  ],
  [
    "engine/src/water/water.js",
    "    push(p){impulses.push(p)},\n",
    "    push(p){impulses.push(p)},\n    parts:false,runOn,bend:at=>swell&&bendWaves(at),\n    // (Its ground is another one: whatever was worked out on the old one counts for nothing.)\n    again(){catching=null;arrived=false;anew=true},\n",
  ],
  [
    "engine/src/water/water.js",
    "        if(hurried)bare=lost;else if(bare&&!lost)",
    "        if(hurried||came)bare=lost;else if(bare&&!lost)",
  ],
  [
    "engine/src/water/pager.js",
    "    update(at){\n      eye=at;compare();reach()\n",
    "    update(at,unseen=false){\n      eye=at;compare();reach()\n",
  ],
  // (five of its eight seconds then: what is not shown yet is awaited)
  [
    "engine/src/water/water.js",
    "seconds:primed&&!swell?Math.min(ahead,2.5):ahead,",
    "seconds:primed&&!swell?Math.min(ahead,2.5):water.parts?Math.min(ahead,5):ahead,",
  ],
];
/** where a file of theirs goes in our copy */
const place = (f: string) => f.replace(/^engine\/node_modules\/three\//, "three/").replace(/^engine\//, "");
const files = new Map<string, string>();
const queue = [...ENTRIES];
while (queue.length) {
  const f = queue.pop()!;
  if (files.has(f)) continue;
  let text = await Bun.file(join(from, f)).text();
  for (const [file, was, is] of OURS) {
    if (file !== f) continue;
    if (text.split(was).length !== 2) throw new Error(`${f}: our change no longer finds its place: ${was.slice(0, 60)}`);
    text = text.replace(was, () => is);
  }
  const here = place(f);
  const next = (spec: string) => {
    const target = normalize(join(dirname(f), spec));
    queue.push(target);
    const rel = relative(dirname(here), place(target));
    return rel.startsWith(".") ? rel : `./${rel}`;
  };
  // (Three's own builds: big, and their imports are of one another only)
  files.set(
    f,
    text.replace(
      /(\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)(["'])(\.{1,2}\/[^"'\n]+?\.js)\2/g,
      (_, head: string, q: string, spec: string) => `${head}${q}${next(spec)}${q}`,
    ),
  );
}
const want = new Map([...files].map(([f, text]) => [place(f), text]));
want.set("LICENSE", await Bun.file(join(from, "LICENSE")).text());
want.set("three/LICENSE", await Bun.file(join(from, "engine/node_modules/three/LICENSE")).text());
want.set("src/water/LICENSES.md", await Bun.file(join(from, "engine/src/water/LICENSES.md")).text());
want.set("THIRD_PARTY.md", await Bun.file(join(from, "THIRD_PARTY.md")).text());
let wrong = 0;
if (!check && existsSync(OUT)) for (const f of readdirSync(OUT)) if (f !== "README.md") rmSync(join(OUT, f), { recursive: true });
for (const [f, text] of want) {
  const at = join(OUT, f);
  if (!check) await Bun.write(at, text);
  else if (!existsSync(at) || (await Bun.file(at).text()) !== text) {
    console.error(`differs: ${at}`);
    wrong++;
  }
}
const bytes = [...want.values()].reduce((a, t) => a + t.length, 0);
console.log(`${want.size} files, ${(bytes / 1e6).toFixed(2)} MB${check ? `, ${wrong} different` : ` → ${OUT}/`}`);
if (wrong) process.exit(1);

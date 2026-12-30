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
    "      // (thrice as much while some lie on a ground that is no more)\n      work.grant([...have.values()].some(t=>t.off>.02)?3*page:page)\n",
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
  // (an eye carried along — an aircraft — is not one that leapt: a long image took it past half the live square, the water ran ahead for a second of the
  // card's time, the eye was a hundred metres on, and it ran ahead again, once a second off Bormes, 30 Dec 2026. What it flies over goes on as it
  // comes; the water runs ahead once the eye is slow again)
  [
    "engine/src/water/water.js",
    "resting=0,looked=null,primed=false,anew=false,",
    "resting=0,looked=null,primed=false,anew=false,carried=false,borne=false,slow=0,wall=0,owesRun=false,",
  ],
  [
    "engine/src/water/water.js",
    "      // (Water that comes into the live square as the eye walks up to it has\n",
    "      // (Metres a second: an eye carried along, neither walking nor thrown elsewhere.)\n      // (By the watch: the clock given goes on by a tenth of a second at most a picture, and one of .95 s at 110 m/s seemed a leap of 1 040 m/s.)\n      const past=wall?(start-wall)/1e3:0,pace=last&&past>0&&past<3?Math.hypot(eye[0]-last[0],eye[1]-last[1])/past:0\n      wall=start\n      // (At the first picture nobody knows: the second one says. And an eye that was carried has stopped only once it has stood for a\n      // third of a second: one picture that takes its time does not stop an aircraft.)\n      if(pace>(carried?8:15)&&pace<1000){carried=borne=true;slow=0}else if(!last)carried=true;else{slow+=past;if(!borne||slow>.3||pace>=1000)carried=borne=false}\n      if(owesRun&&!carried){owesRun=false;anew=true}\n      // (Water that comes into the live square as the eye walks up to it has\n",
  ],
  [
    "engine/src/water/water.js",
    "      hurried=ahead>0&&cut&&(live.reaches(eye)||!!wide?.reaches(eye))\n",
    "      hurried=ahead>0&&cut&&(live.reaches(eye)||!!wide?.reaches(eye))\n      if(hurried&&carried){hurried=false;owesRun=true}\n",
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

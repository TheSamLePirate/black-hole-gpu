// The plate of the Circuit Playground panel's visuals (docs/progress/pupitre-cpx/): each craft's pages on the board drawn, from the demo's
// figures, moving; and each mode's, with what just happened (src/pupitre/events.ts), on a second plate.
// `bun scripts/pupitre-plate.ts [--craft f35,a320…]` — each page is whole in one file, nothing asked elsewhere.
import { LED_X, LED_Y } from "../src/pupitre/board";
import { type DemoCraft, demoView } from "../src/pupitre/demo";
import { CRAFT_PAGES } from "../src/pupitre/crafts";
import { C, Paint } from "../src/pupitre/draw";
import { EVENTS } from "../src/pupitre/events";
import { MODE_LINES, pagesNow } from "../src/pupitre/modes";
import { LEDS } from "../src/pupitre/protocol";
import type { PupitreMode } from "../src/pupitre/view";
import type { VesselId } from "../src/vessels";

const NAMES: Record<DemoCraft, string> = {
  ...{ f35: "F-35B/C", a320: "A320", h145: "H145", ec130: "EC130", ranger: "Ranger", lander: "Lander", endurance: "Endurance" },
  ...{ shuttle: "Navette", drone: "Drone de course", "photo-drone": "Drone photo" },
};
const args = Bun.argv.slice(2);
const DIR = "docs/progress/pupitre-cpx";
const only = args.includes("--craft")
  ? (args[args.indexOf("--craft") + 1]!.split(",") as DemoCraft[])
  : (Object.keys(NAMES) as DemoCraft[]);
/** a picture every quarter of a second, twelve seconds: a page's movement, then round again */
const FRAMES = 48;
const hex = (r: Uint8Array) => Array.from(r, (x) => x.toString(16).padStart(2, "0")).join("");

interface Shown {
  name: string;
  under: string;
  f: string[];
}
interface Row {
  name: string;
  pages: Shown[];
}
const film = (draw: (p: Paint, i: number) => void) =>
  Array.from({ length: FRAMES }, (_, i) => {
    const P = new Paint();
    draw(P, i);
    return hex(P.ring);
  });

const crafts: Row[] = only.map((c) => ({
  name: NAMES[c],
  pages: CRAFT_PAGES[demoView(c, 0).t.vessel_id as VesselId].pages(demoView(c, 0)).map((p) => ({
    name: p.name.fr,
    under: `A : ${p.a.name.fr}`,
    f: film((P, i) =>
      p.draw(
        P,
        demoView(c, i / 4, c === "shuttle" && p.id === "phase" ? "launch" : c === "shuttle" && p.id === "entry" ? "entry" : "cruise"),
      ),
    ),
  })),
}));

/** the craft each mode is shown in */
const IN: Partial<Record<PupitreMode, DemoCraft>> = {
  ...{ ground: "a320", takeoff: "a320", cruise: "ranger", approach: "a320", docking: "endurance", launch: "shuttle", entry: "shuttle" },
  ...{ rescue: "h145", race: "drone", blackhole: "ranger" },
};
const modes = (Object.keys(MODE_LINES) as PupitreMode[]).map((m): Shown => {
  const c = IN[m] ?? "f35";
  const { pages, forward } = pagesNow(demoView(c, 0, m));
  const p = pages[forward]!;
  return {
    name: MODE_LINES[m].name.fr,
    under: `${p.name.fr} · A : ${p.a.name.fr}`,
    f: film((P, i) => {
      const v = demoView(c, i / 4, m);
      if (m === "blackhole") v.t.dtau_dt = 0.25 + 0.5 * (i / FRAMES);
      p.draw(P, v);
    }),
  };
});
/** an event: once in three seconds, over a dim ring */
const events = Object.values(EVENTS).map(
  (E): Shown => ({
    name: E.name.fr,
    under: `${E.s} s`.replace(".", ","),
    f: film((P, i) => {
      P.all(C.blue, 0.15);
      const k = ((i % 12) * 0.25) / 1.5;
      if (k < 1) E.draw(P, k);
    }),
  }),
);
const five = (name: string, all: Shown[]): Row[] =>
  Array.from({ length: Math.ceil(all.length / 5) }, (_, i) => ({ name: i ? "" : name, pages: all.slice(i * 5, i * 5 + 5) }));

await plate(
  "planche",
  "Le pupitre Circuit Playground : les pages de chaque appareil",
  "Sous chaque page : ce que fait le bouton A.",
  crafts,
);
await plate(
  "planche-modes",
  "Le pupitre Circuit Playground : les modes et les événements",
  "La page que le jeu met en avant dans chaque mode, puis ce qui passe un instant par-dessus.",
  [...five("Modes", modes), ...five("Événements", events)],
);

async function plate(id: string, title: string, sub: string, data: Row[]) {
  const leds = Array.from(
    { length: LEDS },
    (_, i) => `<circle cx="${((LED_X[i]! / 127) * 34).toFixed(1)}" cy="${((-LED_Y[i]! / 127) * 34).toFixed(1)}" r="5"/>`,
  ).join("");
  const board = (c: number, p: number) =>
    `<svg viewBox="-50 -56 100 106" data-c="${c}" data-p="${p}"><rect x="-7" y="-55" width="14" height="10" rx="2" fill="#8c96a6"/><circle r="48" class="b"/><circle r="16" class="k"/>${leds}</svg>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Pupitre Circuit Playground</title><style>:root{color-scheme:dark light}
body{margin:0;color:var(--foreground,#e8ecf3);font:14px/1.4 system-ui,sans-serif}
h1{font-size:19px;margin:0 0 2px}.sub{margin:0 0 14px;opacity:.7}
.row{display:grid;grid-template-columns:104px repeat(5,minmax(0,1fr));gap:8px;align-items:start;padding:8px 0;border-top:1px solid color-mix(in srgb,currentColor 14%,transparent)}
.row>b{font-size:14px;padding-top:30px}figure{margin:0;text-align:center}svg{width:min(100%,116px)}
.b{fill:#10141c;stroke:#2f3a4d}.k{fill:#1a212d}figcaption{font-size:12px;line-height:1.3}figcaption i{display:block;font-style:normal;opacity:.65}
@media(max-width:640px){.row{grid-template-columns:repeat(3,1fr)}.row>b{grid-column:1/-1;padding:0}}
</style><h1>${title}</h1>
<p class="sub">Dessinées par le code du jeu avec des chiffres de démonstration (fictifs). ${sub}</p>
${data.map((c, i) => `<section class="row"><b>${c.name}</b>${c.pages.map((p, k) => `<figure>${board(i, k)}<figcaption>${p.name}<i>${p.under}</i></figcaption></figure>`).join("")}</section>`).join("\n")}
<script>const D=${JSON.stringify(data.map((c) => c.pages.map((p) => p.f)))};
const S=[...document.querySelectorAll("svg")].map(s=>({f:D[s.dataset.c][s.dataset.p],l:[...s.querySelectorAll("circle")].slice(2)}));
const px=(h,k)=>parseInt(h.substr(k*2,2),16);let last=-1;
function draw(t){const x=(t/250)%${FRAMES},a=Math.floor(x),b=(a+1)%${FRAMES},w=x-a;
for(const s of S)s.l.forEach((e,i)=>{const c=[0,1,2].map(j=>Math.round(px(s.f[a],i*3+j)*(1-w)+px(s.f[b],i*3+j)*w));const v="rgb("+c+")";e.style.fill=v;e.style.filter=Math.max(...c)>50?"drop-shadow(0 0 3px "+v+")":"none"})}
if(matchMedia("(prefers-reduced-motion: reduce)").matches)draw(3000);else (function f(t){if(t-last>50){last=t;draw(t)}requestAnimationFrame(f)})(3000);
</script>`;
  await Bun.write(`${DIR}/${id}.html`, html);
  console.log(`${id}: ${data.reduce((n, c) => n + c.pages.length, 0)} pages, ${Math.round(html.length / 1024)} KB`);
}

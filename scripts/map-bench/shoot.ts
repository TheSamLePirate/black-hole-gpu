// The maps' bench: the tactical map drawn alone in a headless Chrome without a GPU (it disturbs no other run), captured.
//   bun scripts/map-bench/shoot.ts <outDir> "<name>?at=alps&range=3&full=1" …
import { chromium } from "playwright";
import page from "./bench.html";

const [out = "remote-results/map-bench", ...views] = process.argv.slice(2);
const worker = async (entry: string) => {
  const r = await Bun.build({ entrypoints: [entry], target: "browser" });
  return new Response(await r.outputs[0]!.text(), { headers: { "content-type": "text/javascript" } });
};
const srv = Bun.serve({
  port: 0,
  routes: {
    "/": page,
    "/chart-worker.js": () => worker("./src/ui/chart/worker.ts"),
    "/runways/*": (q) => new Response(Bun.file(`assets/runways/v1/${new URL(q.url).pathname.split("/").pop()}`)),
  },
  development: { hmr: false },
});
const b = await chromium.launch({ channel: "chrome", args: ["--disable-gpu"] });
for (const v of views) {
  const cut = v.indexOf("?");
  const name = v.slice(0, cut),
    qs = v.slice(cut + 1);
  const p = new URLSearchParams(qs);
  const c = await b.newContext({
    viewport: { width: Number(p.get("W") ?? 1440), height: Number(p.get("H") ?? 900) },
    deviceScaleFactor: Number(p.get("dpr") ?? 1),
  });
  const g = await c.newPage();
  g.on("console", (m) => m.type() === "error" && console.log("  !", m.text().slice(0, 300)));
  g.on("pageerror", (e) => console.log("  !!", String(e).slice(0, 400)));
  await g.goto(`${srv.url}?${qs}`);
  await g.waitForTimeout(Number(p.get("wait") ?? 5000));
  if (p.get("js")) console.log(name, JSON.stringify(await g.evaluate(p.get("js")!)));
  const box = p.get("clip") ? await g.locator(p.get("clip")!).boundingBox() : null;
  await g.screenshot({ path: `${out}/${name}.png`, ...(box ? { clip: box } : {}) });
  console.log("shot", `${out}/${name}.png`);
  await c.close();
}
await b.close();
srv.stop(true);

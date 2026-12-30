// The near sea on a bench (docs/PLAN-MER-PROCHE-AAA.md): a page that stands in for the game — a beach marched in its own opaque image,
// a plain sky, a device with the game's limits — and calls the near sea as the game does. Seconds to see a change, no game to load.
//   bun scripts/near-sea-lab/server.ts   → http://127.0.0.1:6033/?view=1&quality=medium
const root = new URL("../..", import.meta.url).pathname;
const V = `${root}vendor/overclock/src/water/`;
const built = new Map<string, { at: number; text: Promise<string> }>();
async function js(entry: string) {
  const had = built.get(entry);
  if (had && Date.now() - had.at < 1500) return had.text;
  const text = Bun.build({ entrypoints: [entry], target: "browser", sourcemap: "none" }).then(async (r) => {
    if (!r.success) throw new Error(r.logs.join("\n"));
    return r.outputs[0]!.text();
  });
  built.set(entry, { at: Date.now(), text });
  return text;
}
const script = (entry: string) => async () => new Response(await js(entry), { headers: { "content-type": "text/javascript" } });
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT ?? 6033),
  routes: {
    "/": () => new Response(Bun.file(`${root}scripts/near-sea-lab/index.html`)),
    "/near-sea/lab.js": script(`${root}scripts/near-sea-lab/lab.ts`),
    "/near-sea/index.js": script(`${root}src/sea/near/index.ts`),
    "/near-sea/flood-worker.js": script(`${V}flood-worker.js`),
    "/near-sea/barrel-worker.js": script(`${V}barrel-worker.js`),
    "/near-sea/sea-worker.js": script(`${V}sea-worker.js`),
  },
  fetch: () => new Response("", { status: 404 }),
});
console.log(`near sea bench: ${server.url}`);

// The near sea's files as they are served, and what each is built from (server.ts, scripts/build-pages.ts): its workers beside it, where
// the vendored code looks for them (new URL("./barrel-worker.js", import.meta.url)).
const WATER = "./vendor/overclock/src/water/";
export const NEAR_SEA_PARTS: readonly [name: string, entry: string][] = [
  ["index.js", "./src/sea/near/index.ts"],
  ["flood-worker.js", `${WATER}flood-worker.js`],
  ["barrel-worker.js", `${WATER}barrel-worker.js`],
  ["sea-worker.js", `${WATER}sea-worker.js`],
];

// What the near sea costs at a view, run in the page by near-sea.e2e.test.ts (NEAR_AB=sea NEAR_COST=0; the others: near-ab.js): the sea on and
// off in turn, three times each, as fast as the GPU goes. Of each run: the time an image takes, from the first the GPU finished to the last — it begins
// one before it is done with the one before, and a load put in twice was read three times over in the passes' own times (30 Dec 2026) —;
// each pass's own share, to know where it goes, no more; the time between two images the GPU has finished — not between two of the page's turns, which go on at the screen's
// pace whatever the GPU does —, and when it ran: near-cost.ts reads the GPU's clock over that time and tells millions of cycles an image,
// which a hot Mac's slower clock does not change. Witnesses: the same state measured again (A/A), and pauses of 60 ms the p95 must show.
(async () => {
  const R = __bh.renderer,
    S = __bh.settings,
    W = globalThis.__near ?? {};
  const f = () => new Promise((q) => requestAnimationFrame(q));
  const was = { every: R.prof.every, cap: S.fpsCap };
  R.prof.every = 1;
  // (0 is « Auto »: a hot Mac's game holds itself at 30, and the sea off « cost » 33.3 ms)
  S.fpsCap = 120;
  const at = (a, p) => {
    const s = [...a].sort((x, y) => x - y);
    return s.length ? +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2) : 0;
  };
  const run = async (state, ms, stall = false) => {
    state();
    let t = performance.now();
    while (performance.now() - t < 1000) (__bh.touch(), await f());
    const gpu = [],
      gaps = [],
      own = {},
      from = Date.now();
    let seen = R.prof.frames,
      done = R.completedFrames,
      last = R.lastDoneAt,
      k = 0;
    const first = [done, last];
    // (each image as it ends: several may end between two turns of the page)
    const heard = R.onSubmitDone;
    let end = last;
    R.onSubmitDone = (a, b) => (heard?.(a, b), gaps.push(b - end), (end = b));
    t = performance.now();
    while (performance.now() - t < ms) {
      __bh.touch();
      await f();
      if (stall && ++k % 10 === 0) for (const to = performance.now() + 60; performance.now() < to; );
      if (R.completedFrames !== done) {
        done = R.completedFrames;
        last = R.lastDoneAt;
      }
      if (R.prof.frames === seen) continue;
      seen = R.prof.frames;
      gpu.push(R.prof.busyMs);
      for (const p of R.prof.table(1)) (own[p.label] ??= []).push(p.own ?? 0);
    }
    R.onSubmitDone = heard;
    const passes = Object.fromEntries(Object.entries(own).filter(([, v]) => v.length > gpu.length / 2).map(([k, v]) => [k, at(v, 0.5)]));
    return { from, to: Date.now(), gpu: (last - first[1]) / Math.max(done - first[0], 1), busy: at(gpu, 0.5), p50: at(gaps, 0.5), p95: at(gaps, 0.95), images: done - first[0], passes };
  };
  // (two states of one's own: __near = { a, b })
  const a = W.a ?? (() => (R.nearSea.on = true)),
    b = W.b ?? (() => (R.nearSea.on = false));
  const on = [],
    off = [];
  for (let k = 0; k < (W.times ?? 3); k++) on.push(await run(a, 6000)), off.push(await run(b, 6000));
  const stalled = await run(b, 1500, true);
  a();
  R.prof.every = was.every;
  S.fpsCap = was.cap;
  return JSON.stringify({ cost: 1, on, off, stalled: [stalled.p50, stalled.p95] });
})()

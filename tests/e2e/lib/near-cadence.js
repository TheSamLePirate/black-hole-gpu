// page code (NEAR_JS of near-sea.e2e.test.ts): what the player has by the sea while the view moves — the game's own resolution governor at work, no cost
// probe —: the eye goes along at a walk's to a drone's pace and turns, the near sea on, off, on, off. For each: the images finished a second, the
// time between two of them (median, p95), the share of the image's side the governor holds, its size, the water's.
(async () => {
  const R = __bh.renderer,
    S = __bh.settings,
    N = R.nearSea,
    D = Math.PI / 180;
  const f = () => new Promise((q) => requestAnimationFrame(q));
  const v = R.nearSeaView(R.live, S),
    lat0 = v.lat / D,
    lon0 = v.lon / D,
    h = v.h - (v.tide ?? 0) + __bh.sys.geoid(lat0, lon0);
  const a = v.camera.ahead,
    head = Math.atan2(a[0], -a[2]) / D,
    pitch = Math.asin(a[1]) / D;
  const at = (x, p) => (x.length ? +[...x].sort((i, j) => i - j)[Math.min(x.length - 1, Math.floor(p * x.length))].toFixed(1) : 0);
  let way = 0,
    last = performance.now();
  const go = async (ms, gaps) => {
    const heard = R.onSubmitDone;
    let end = 0;
    R.onSubmitDone = (p, b) => (heard?.(p, b), gaps && end && gaps.push(b - end), (end = b));
    for (const t0 = performance.now(); performance.now() - t0 < ms; ) {
      const now = performance.now();
      way += (now - last) / 1000;
      last = now;
      // (to and fro over 12 m, the view turning 20° each way)
      const m = 6 * Math.sin(way / 2.5),
        turn = 20 * Math.sin(way / 3);
      __bh.film.eye(lat0 + (m * Math.cos((head + 90) * D)) / 111_100, lon0 + (m * Math.sin((head + 90) * D)) / (111_100 * Math.cos(lat0 * D)), h, head + turn, pitch, 55, 0);
      await f();
    }
    R.onSubmitDone = heard;
  };
  const out = [];
  for (const on of [true, false, true, false]) {
    N.on = on;
    // (the governor finds its scale: it keeps a scale's time for 30 s)
    await go(20_000);
    const gaps = [],
      done = R.completedFrames,
      t = performance.now();
    await go(12_000, gaps);
    out.push({
      sea: on,
      rate: +(((R.completedFrames - done) * 1000) / (performance.now() - t)).toFixed(1),
      p50: at(gaps, 0.5),
      p95: at(gaps, 0.95),
      scale: +(R.live.width / R.context.canvas.width).toFixed(3),
      image: [R.live.width, R.live.height],
      canvas: [R.context.canvas.width, R.context.canvas.height],
      water: on && N.water?.output ? [N.water.output.width, N.water.output.height] : null,
      cap: S.fpsCap,
      dynamic: S.dynamicResolution ?? null,
    });
  }
  N.on = true;
  return out;
})()

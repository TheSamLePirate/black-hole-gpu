// Page code (screen-copy.ts reads it; also pasted as it is over DevTools on another machine — kerr-cloud): what the copy of the cockpit's
// displays to the GPU costs the main thread (ship.ts updateJetScreen, updateDu, updateScreens), its ways taken in turn in the same second:
//   asis, again   the game's own copy, twice in the list (the A/A)
//   wait          the game's own, o.waitMs of work before each copy (the positive witness: it must be seen)
//   skip          no copy at all (what a perfect copy could give back — the picture on the panel stands still)
//   twice         each copied a second time at once, nothing drawn between: the first pays the drawing kept back by the canvas AND the
//                 copy, the second the copy alone — which of the two costs
//   video         the same canvas handed over as a VideoFrame (Chrome's other way to WebGPU: no reading back, on Linux either)
//   pack          the flight deck's displays of one image drawn side by side on one canvas, handed over as one VideoFrame, then set in their
//                 cells on the GPU: one crossing an image instead of three (« updateDu » alone; elsewhere as video)
//   plain, linux  the game's own code told to copy plainly, or as it does in Chrome on Linux (ship.screenCopy — src/canvas-copy.ts), on any
//                 machine: the way kept there against the way it replaced
//   soft          the canvases kept in memory (willReadFrequently): drawn by the processor, nothing to read back
// Returns one row a window. Everything is put back at the end, an error too.
(async (o) => {
  const R = __bh.renderer,
    ship = R.ship,
    Q = GPUQueue.prototype,
    raf = window.requestAnimationFrame,
    getContext = OffscreenCanvas.prototype.getContext;
  const own = Object.prototype.hasOwnProperty.call(Q, "copyExternalImageToTexture") ? Q.copyExternalImageToTexture : null;
  if (!own) throw new Error("no copyExternalImageToTexture on GPUQueue");
  let arm = "asis",
    inside = 0,
    w = null;
  const spin = (ms) => {
    for (const t = performance.now(); performance.now() - t < ms; );
  };

  Q.copyExternalImageToTexture = function (src, dst, size) {
    if (!inside) return own.call(this, src, dst, size);
    const cw = size[0] ?? size.width,
      ch = size[1] ?? size.height ?? 1;
    if (w) w.px += cw * ch;
    if (arm === "skip") {
      if (w) w.copies.push(0);
      return;
    }
    const t0 = performance.now();
    if (arm === "wait") spin(o.waitMs);
    if (arm === "video" || arm === "pack") {
      const at = src.origin ?? { x: 0, y: 0 };
      const frame = new VideoFrame(src.source, {
        timestamp: 0,
        visibleRect: { x: at.x ?? at[0] ?? 0, y: at.y ?? at[1] ?? 0, width: cw, height: ch },
        displayWidth: cw,
        displayHeight: ch,
      });
      own.call(this, { source: frame }, dst, size);
      frame.close();
    } else own.call(this, src, dst, size);
    const t1 = performance.now();
    if (w) w.copies.push(t1 - t0);
    if (arm === "twice") {
      own.call(this, src, dst, size);
      if (w) w.second.push(performance.now() - t1);
    }
  };
  // (three cells of 1024² side by side: the most a flight deck draws in one image)
  let board = null;
  const pack = (parts) => {
    const d = R.device,
      N = 1024;
    if (!board) {
      const c = new OffscreenCanvas(3 * N, N);
      const texture = d.createTexture({
        size: [3 * N, N],
        format: ship.duTex.format,
        usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      board = { c, g: getContext.call(c, "2d"), texture };
    }
    const t0 = performance.now();
    d.pushErrorScope("validation");
    parts.forEach((p, i) => {
      board.g.clearRect(i * N, 0, N, N);
      board.g.drawImage(p.src, 0, 0, p.w, p.h, i * N, 0, p.w, p.h);
    });
    const width = parts.length * N,
      frame = new VideoFrame(board.c, {
        timestamp: 0,
        visibleRect: { x: 0, y: 0, width, height: N },
        displayWidth: width,
        displayHeight: N,
      });
    own.call(d.queue, { source: frame }, { texture: board.texture }, [width, N]);
    frame.close();
    const e = d.createCommandEncoder();
    parts.forEach((p, i) => {
      e.copyTextureToTexture({ texture: board.texture, origin: [i * N, 0] }, { texture: ship.duTex, origin: [p.x, p.y] }, [p.w, p.h]);
    });
    d.queue.submit([e.finish()]);
    if (w) {
      w.copies.push(performance.now() - t0);
      w.px += width * N;
    }
    ship.mips().run(
      ship.duTex,
      undefined,
      parts.map((p) => [p.x, p.y, p.w, p.h]),
    );
    void d.popErrorScope().then((x) => x && errors.push(x.message.slice(0, 300)));
  };
  const errors = [];
  for (const k of ["updateJetScreen", "updateDu", "updateScreens"]) {
    const real = ship[k];
    ship[k] = function (...a) {
      inside++;
      const t0 = performance.now();
      try {
        if (arm === "pack" && k === "updateDu" && ship.duTex && a[0].length && a[0].length <= 3) return pack(a[0]);
        return real.apply(this, a);
      } finally {
        inside--;
        if (w) {
          w.sends++;
          w.sendMs += performance.now() - t0;
        }
      }
    };
  }
  // (the page's own frame callbacks timed: the main thread's work an image)
  window.requestAnimationFrame = (f) =>
    raf.call(window, (t) => {
      const t0 = performance.now();
      try {
        f(t);
      } finally {
        if (w) w.work += performance.now() - t0;
      }
    });

  // the displays' canvases exchanged for others kept in memory, then put back
  const kept = [];
  const swap = (holder, canvas, ctx) => {
    kept.push([holder, canvas, holder[canvas], ctx, holder[ctx]]);
    const c = new OffscreenCanvas(holder[canvas].width, holder[canvas].height);
    holder[canvas] = c;
    holder[ctx] = getContext.call(c, "2d", { willReadFrequently: true });
  };
  const again = () => {
    const pcd = __bh.pcd.pcd;
    // (its own small pictures too: made again of the kind in force — one kept on the GPU would be read back at each drawing)
    pcd.relief = pcd.atkRelief = pcd.grain = null;
    pcd.forceAll();
    for (const D of [R.a320Du, R.heliDu, R.shuttleDu]) D?.stale();
  };
  const soft = (on) => {
    if (on) {
      OffscreenCanvas.prototype.getContext = function (kind, a) {
        return getContext.call(this, kind, kind === "2d" ? { willReadFrequently: true, ...a } : a);
      };
      swap(__bh.pcd.pcd, "canvas", "g");
      swap(__bh.cockpitScreens, "canvas", "g");
      for (const D of [R.a320Du, R.heliDu, R.shuttleDu])
        for (const u of D?.units ?? []) {
          swap(u, "canvas", "ctx");
          if (u.small) swap(u.small, "canvas", "ctx");
        }
    } else {
      OffscreenCanvas.prototype.getContext = getContext;
      for (const [h, c, canvas, x, ctx] of kept.splice(0)) {
        h[c] = canvas;
        h[x] = ctx;
      }
    }
    again();
  };
  const sleep = (ms) => new Promise((q) => setTimeout(q, ms));

  const rows = [],
    out = { refused: false },
    first = ship.screenCopy;
  try {
    for (let round = 0; round < o.rounds; round++)
      for (let k = 0; k < o.arms.length; k++) {
        // (each round begins one further: no way always first, nor always after the same)
        const name = o.arms[(k + round) % o.arms.length];
        arm = name;
        if (name === "soft") soft(true);
        const way = ship.screenCopy;
        if (name === "plain") ship.screenCopy = "direct";
        if (name === "linux") ship.screenCopy = "frame";
        await sleep(o.settleMs);
        const x = { copies: [], second: [], sends: 0, sendMs: 0, work: 0, px: 0 },
          gaps = [],
          done = R.completedFrames,
          t0 = performance.now();
        let last = t0;
        w = x;
        await new Promise((q) => {
          const tick = () => {
            const now = performance.now();
            gaps.push(now - last);
            last = now;
            now - t0 < o.windowMs ? raf.call(window, tick) : q();
          };
          raf.call(window, tick);
        });
        w = null;
        rows.push({
          round,
          arm: name,
          ms: performance.now() - t0,
          frames: gaps.length,
          images: R.completedFrames - done,
          gaps,
          ...x,
          errors: [...errors.splice(0), ...(out.refused ? ["a VideoFrame refused: the plain way taken"] : [])],
          pending: { compiles: R.compilesPending ?? 0, tiles: R.earthTiles?.pending ?? 0 },
        });
        if (name === "soft") soft(false);
        if (name === "plain" || name === "linux") out.refused ||= ship.screenCopy !== (name === "linux" ? "frame" : "direct");
        ship.screenCopy = way;
        arm = "asis";
      }
  } finally {
    w = null;
    arm = "asis";
    ship.screenCopy = first;
    if (kept.length) soft(false);
    Q.copyExternalImageToTexture = own;
    for (const k of ["updateJetScreen", "updateDu", "updateScreens"]) delete ship[k];
    window.requestAnimationFrame = raf;
    board?.texture.destroy();
    again();
  }
  return rows;
})

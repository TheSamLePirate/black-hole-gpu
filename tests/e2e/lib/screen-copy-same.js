// Page code (screen-copy.ts reads it): is a canvas handed over as a VideoFrame the same picture on the GPU, texel for texel? The F-35's
// display as drawn, and a chart of every grey and of coloured edges, copied both ways into two textures of the displays' own format, read
// back and compared; whole, and a part of it alone. The two copies of a pair are taken in one go, before any wait: the display is drawn
// again between two frames. The positive witness: the same comparison with the picture one pixel aside.
(async (code) => {
  const d = __bh.renderer.device,
    W = 2048,
    H = 768;
  const chart = new OffscreenCanvas(W, H),
    g = chart.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 256; i++) {
    g.fillStyle = `rgb(${i},${i},${i})`;
    g.fillRect(i * 8, 0, 8, 200);
    g.fillStyle = `rgb(${i},${255 - i},${(i * 7) % 256})`;
    g.fillRect(i * 8, 200, 8, 200);
  }
  g.fillStyle = "#39ff88";
  g.font = "500 22px sans-serif";
  for (let y = 430; y < H; y += 30) g.fillText("HDG 274  ALT 12 500  SPD 480  ◀▶ °·%", 20 + (y % 7) * 0.3, y);
  const texture = () =>
    d.createTexture({
      size: [W, H],
      format: "rgba8unorm-srgb",
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  const read = async (t) => {
    const b = d.createBuffer({ size: W * 4 * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
      e = d.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: W * 4 }, [W, H]);
    d.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const px = new Uint8Array(b.getMappedRange().slice(0));
    b.destroy();
    t.destroy();
    return px;
  };
  const plain = (src, r, dx = 0) => {
    const t = texture();
    d.queue.copyExternalImageToTexture({ source: src, origin: [r.x + dx, r.y] }, { texture: t, origin: [r.x, r.y] }, [r.w, r.h]);
    return read(t);
  };
  const video = (src, r) => {
    const t = texture(),
      f = new VideoFrame(src, {
        timestamp: 0,
        visibleRect: { x: r.x, y: r.y, width: r.w, height: r.h },
        displayWidth: r.w,
        displayHeight: r.h,
      });
    d.queue.copyExternalImageToTexture({ source: f }, { texture: t, origin: [r.x, r.y] }, [r.w, r.h]);
    f.close();
    return read(t);
  };
  const differ = (a, b) => {
    let most = 0,
      n = 0,
      lit = 0;
    for (let i = 0; i < a.length; i++) {
      const x = Math.abs(a[i] - b[i]);
      if (x) n++;
      if (x > most) most = x;
      if (i % 4 !== 3 && a[i]) lit++;
    }
    return { most, share: n / a.length, lit: lit / a.length };
  };
  const all = { x: 0, y: 0, w: W, h: H },
    part = { x: 516, y: 58, w: 501, h: 579 },
    aside = { x: 0, y: 0, w: W - 1, h: H };
  const pair = async (a, b) => differ(...(await Promise.all([a, b])));
  const out = {};
  for (const [name, src] of [
    ["display", __bh.pcd.pcd.canvas],
    ["chart", chart],
  ])
    out[name] = {
      whole: await pair(plain(src, all), video(src, all)),
      part: await pair(plain(src, part), video(src, part)),
      same: await pair(plain(src, all), plain(src, all)),
      aside: await pair(plain(src, aside), plain(src, aside, 1)),
    };
  // three canvases by the game's own board (src/canvas-copy.ts CanvasBoard, given as `code`) against three plain copies: the chart's left,
  // see-through shapes over nothing, the display's middle; the witness, two of them exchanged
  const { CanvasBoard } = await import(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
  const N = 512,
    three = [0, 1, 2].map(() => new OffscreenCanvas(N, N)),
    [a, b, c] = three.map((x) => x.getContext("2d"));
  a.drawImage(chart, 0, 0);
  for (let i = 0; i < 16; i++) {
    b.fillStyle = `rgba(${255 - i * 9}, ${i * 16}, 90, ${(i + 1) / 16})`;
    b.fillRect(i * 32, 0, 32, 256);
  }
  b.font = "700 40px sans-serif";
  b.fillText("AAA 0123 ◀▶", 20, 400);
  c.drawImage(__bh.pcd.pcd.canvas, -516, -58);
  const at = (o) => three.map((src, i) => ({ src: three[o[i]], x: i * 640 + 7, y: 11, w: N, h: N }));
  const singly = (o) => {
    const t = texture();
    for (const p of at(o)) d.queue.copyExternalImageToTexture({ source: p.src }, { texture: t, origin: [p.x, p.y] }, [p.w, p.h]);
    return read(t);
  };
  const together = (o) => {
    const t = texture(),
      board = new CanvasBoard(d, t.format, N, 3);
    // (twice: what the first left on the board must not show under the second)
    board.copy(at([2, 0, 1]), t);
    out.taken = board.copy(at(o), t);
    return read(t);
  };
  out.board = {
    whole: await pair(singly([0, 1, 2]), together([0, 1, 2])),
    same: await pair(singly([0, 1, 2]), singly([0, 1, 2])),
    aside: await pair(singly([0, 1, 2]), together([1, 0, 2])),
  };
  return out;
})

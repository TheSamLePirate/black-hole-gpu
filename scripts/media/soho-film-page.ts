// What SOHO's film puts in the game's page (promo-soho.e2e.test.ts): the visit's own machine (src/soho/visit.ts) given the film's shots instead of
// its chapters' — its eye, its model, its clock, its pad and its drawn way are the game's —, moved on the film's clock; SOHO's pictures laid over
// the Sun where the probe sees it, whole sequences of them; the page's words left out but what a shot keeps. Self-contained: its text is
// evaluated in the page, nothing from outside it.
/* eslint-disable */
export function filmPage(port: number) {
  const w = window as any;
  const bh = w.__bh;
  const v = bh.soho.tour.visit;
  const host = v.host;
  const EV: Record<string, number> = { probe: 1, still: 1, flight: 0.3, space: 0, eye: 0, pad: 0 };
  let S: any = null;
  Object.defineProperty(v, "now", { configurable: true, get: () => (v.mode === "off" ? null : S) });

  // the page: the picture, and of the visit what the shot keeps
  const st = document.createElement("style");
  st.textContent = `body.soho-film > *:not(#view):not(.sv) { visibility: hidden !important; }
    body.soho-film ~ * { visibility: hidden !important; }
    body.soho-film .sv > *:not(canvas):not(.sv-data):not(.film-name) { display: none !important; }
    body.soho-film .sv > canvas:not(#film-sun) { opacity: 0; }
    body.soho-film.film-lines .sv > canvas:not(#film-sun) { opacity: 1; }
    body.soho-film .sv-data { display: none; background: none; border: 0; left: 78px; top: 64px; width: 330px; zoom: 1.12; }
    body.soho-film.film-data .sv-data { display: block; }
    .film-name { position: absolute; right: 64px; bottom: 74px; text-align: right; color: #fff; font: 600 30px/1.3 "Avenir Next", system-ui; letter-spacing: 2px; text-shadow: 0 1px 6px #000, 0 0 16px #000; }
    .film-name span { display: block; font-weight: 400; font-size: 25px; letter-spacing: 1px; }
    .film-name em { display: block; font: 400 17px/1.7 "Avenir Next", system-ui; letter-spacing: 1px; opacity: 0.72; }`;
  document.head.append(st);
  document.body.classList.add("soho-film");
  // (the loading's rings and grid: not a film's)
  bh.renderer.stage0On = false;
  // (the stars behind the probe, too faint for its exposure, brought up — said in the credits)
  const stars = bh.settings.bgIntensity;
  const sv = document.querySelector(".sv") as HTMLElement;
  const lines = sv.querySelector("canvas") as HTMLCanvasElement;
  const sun = document.createElement("canvas");
  sun.id = "film-sun";
  sun.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  sv.insertBefore(sun, sv.firstChild);
  const name = document.createElement("div");
  name.className = "film-name";
  sv.append(name);
  // (the names drawn on the picture read on a film's screen: a third larger)
  const ctx = lines.getContext("2d")!;
  const font = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "font")!;
  Object.defineProperty(ctx, "font", {
    configurable: true,
    get: () => font.get!.call(ctx),
    set: (x: string) =>
      font.set!.call(
        ctx,
        x.replace(/(\d+(?:\.\d+)?)px/, (_, n) => `${(Number(n) * 1.35).toFixed(1)}px`),
      ),
  });

  // the pictures
  type Pic = { t: number; bmp: ImageBitmap };
  const sets = new Map<string, { layer: string; field: number; pics: Pic[] }>();
  const mask = document.createElement("canvas");
  const load = async (names: string[]) => {
    // (the shot before's let go: a sequence is some four hundred megabytes in memory)
    for (const [k, s] of sets) if (!names.includes(k)) s.pics.forEach((p) => p.bmp.close()), sets.delete(k);
    for (const n of names) {
      if (sets.has(n)) continue;
      const m = await (await fetch(`http://localhost:${port}/${n}/manifest.json`)).json();
      const pics = await Promise.all(
        m.pics.map(async (p: any) => ({
          t: p.t,
          bmp: await createImageBitmap(await (await fetch(`http://localhost:${port}/${n}/${p.file}`)).blob()),
        })),
      );
      sets.set(n, { layer: m.layer, field: m.field, pics });
    }
    return [...sets.entries()].map(([k, s]) => `${k} ${s.pics.length}`).join(", ");
  };
  /** a picture over the Sun, `side` wide [px], feathered at its edge */
  const lay = (g: CanvasRenderingContext2D, W: number, H: number, p: Pic, side: number, a: number, r0: number, r1: number) => {
    const n = p.bmp.width;
    if (mask.width !== n) mask.width = mask.height = n;
    const m = mask.getContext("2d")!;
    m.globalCompositeOperation = "copy";
    m.drawImage(p.bmp, 0, 0);
    m.globalCompositeOperation = "destination-in";
    const q = m.createRadialGradient(n / 2, n / 2, (r0 * n) / 2, n / 2, n / 2, (r1 * n) / 2);
    q.addColorStop(0, "#000");
    q.addColorStop(1, "transparent");
    m.fillStyle = q;
    m.fillRect(0, 0, n, n);
    g.globalAlpha = a;
    g.drawImage(mask, (W - side) / 2, (H - side) / 2, side, side);
    g.globalAlpha = 1;
  };
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  const ease = (x: number) => x * x * x * (x * (6 * x - 15) + 10);
  const pictures = (t: number, fov: number) => {
    const W = innerWidth,
      H = innerHeight;
    if (sun.width !== W || sun.height !== H) (sun.width = W), (sun.height = H);
    const g = sun.getContext("2d")!;
    g.clearRect(0, 0, W, H);
    const list = S.pics ?? [];
    let said: any = null;
    list.forEach((q: any, i: number) => {
      const s = sets.get(q.set);
      if (!s) return;
      const [o0, o1] = q.over ?? [0, 1];
      const [fi, fo] = q.fade ?? [i === 0 ? 0.6 : 0, 0];
      const a0 = o0 * S.d,
        a1 = o1 * S.d;
      const half = fi / 2;
      if (t < a0 - half || t > a1 + fo / 2) return;
      const alpha = fi ? clamp((t - a0 + (o0 ? half : 0)) / fi) : 1;
      const f = H / 2 / Math.tan((fov * Math.PI) / 360);
      const side = 2 * f * Math.tan(((q.field ?? s.field) / 7200) * (Math.PI / 180));
      // (on black from the first: the view behind — the Sun's own disc — is not what the instrument shows)
      if (i === 0) {
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, H);
      }
      const [k0, k1] = q.through ?? [0, 1];
      const x = clamp((t - a0) / Math.max(a1 - a0, 1e-6));
      const P = s.pics;
      const T = P[0]!.t + (P[P.length - 1]!.t - P[0]!.t) * (k0 + (k1 - k0) * x);
      let n = 0;
      while (n + 1 < P.length && P[n + 1]!.t <= T) n++;
      const c = s.layer === "c2" || s.layer === "c3";
      const [r0, r1] = q.within
        ? s.layer === "c2"
          ? [0.7, 0.8]
          : [0.72, 0.9]
        : c
          ? [0.985, 1]
          : s.layer.startsWith("mdi")
            ? [1.3, 1.4]
            : [0.86, 1];
      lay(g, W, H, P[n]!, side, alpha, r0!, r1!);
      const b = P[n + 1];
      if (q.join === "blend" && b) {
        const mix = clamp((T - P[n]!.t) / (b.t - P[n]!.t));
        if (mix > 0.01) lay(g, W, H, b, side, alpha * mix, r0!, r1!);
      }
      if (alpha > 0.5) said = { q, t: P[n]!.t };
    });
    if (!said) {
      name.replaceChildren();
      return;
    }
    const top = said.q;
    const many = list.length > 1 && !list[1].over;
    const el = (tag: string, x: string) => Object.assign(document.createElement(tag), { textContent: x });
    name.replaceChildren(
      many ? "LASCO + EIT" : top.name,
      ...(top.heat ? [el("span", top.heat)] : []),
      el("em", `${new Date(said.t).toISOString().slice(0, 16).replace("T", " ")} UTC`),
      el("em", "SOHO (ESA & NASA)"),
    );
  };

  /** the share of its way the eye has gone: at an even pace, its start and its end soft */
  const glide = (u: number) => {
    const r = 0.2;
    const k = 1 / (1 - r);
    return u < r ? (k * u * u) / (2 * r) : u > 1 - r ? 1 - (k * (1 - u) * (1 - u)) / (2 * r) : k * (u - r / 2);
  };
  /** the visit's own clock for that share (its ease undone) */
  const inverse = (p: number) => {
    let a = 0,
      b = 1;
    for (let i = 0; i < 40; i++) ease((a + b) / 2) < p ? (a = (a + b) / 2) : (b = (a + b) / 2);
    return (a + b) / 2;
  };
  const at = (t: number) => {
    if (!S) return;
    const u = clamp(t / S.d);
    // (an operator's exposure: the probe in the Sun before the black sky is no meter's scene — it swings from a silhouette to a white blot)
    const own = bh.renderer.__filmEV;
    if (own && S.lock !== undefined) {
      const [a, b, u0 = 0, u1 = 1] = Array.isArray(S.lock) ? S.lock : [S.lock, S.lock];
      own.ev = a + (b - a) * ease(clamp((u - u0) / (u1 - u0)));
    }
    const m = S.move ?? "glide";
    v.t = Math.min(0.99999, m === "still" ? 0 : m === "ease" ? u : inverse(glide(u))) * S.d;
    // (the parts shown lit up in a second of the film, whatever the eye's pace)
    const look = v.lookNow();
    const f = Math.min(1, t / 1.4);
    look.glow = S.shown?.length ? 0.4 * f : 0;
    look.others = S.shown?.length ? 1 - 0.35 * f : 1;
    look.fill = S.fill ?? (S.frame === "probe" ? 0.12 : 0.07);
    v.tick(0);
    host.look(look);
    const p = inverse(glide(u));
    const k = ease(p);
    if (S.frame === "eye") pictures(t, Math.exp(Math.log(S.from.fov) * (1 - k) + Math.log(S.end.fov) * k));
  };
  /** a shot begun, `t` seconds into it */
  const cut = (shot: any, t = 0) => {
    S = { ...shot, say: { fr: "", en: "" }, end: shot.end ?? shot.from };
    // (its way drawn over the sky: the night's own exposure — held at the sunlit probe's, not a star)
    S.lock ??= S.frame === "probe" ? 14.95 : S.frame === "still" ? 14.8 : S.frame === "space" ? 30.85 : undefined;
    v.mode = "guided";
    v.playing = false;
    v.card = null;
    v.shownExplode = S.explode?.[0] ?? 0;
    const from = Date.parse(S.at);
    const rate = S.to ? (Date.parse(S.to) - from) / 1e3 / S.d : 1;
    host.clock(from + t * rate * 1e3, rate);
    host.eye((x: number) => v.eyeAt(x));
    host.expose(EV[S.frame]! + (S.ev ?? 0));
    bh.settings.bgIntensity = S.frame === "probe" || S.frame === "still" ? (S.stars ?? 3000) : stars;
    bh.settings.earthClouds = S.clouds ?? 1;
    v.version++;
    document.body.classList.toggle("film-lines", !!(S.labels || S.path || S.pics?.some((q: any) => sets.get(q.set)?.layer === "c3")));
    document.body.classList.toggle("film-data", !!S.data);
    // (the planets named on LASCO's: the page names them when its own pictures of C3 are up)
    S.img = S.pics?.some((q: any) => sets.get(q.set)?.layer === "c3") && !S.pics?.[1] ? "mcnaught" : undefined;
    sun.getContext("2d")!.clearRect(0, 0, sun.width, sun.height);
    name.replaceChildren();
    at(t);
    return true;
  };
  w.__film = { load, cut, at };
  return true;
}

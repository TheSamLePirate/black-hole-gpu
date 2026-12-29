// On foot's globe (docs/PLAN-AVANT-JEU-AAA.md): the world chosen — the Earth, the Moon, Mars —, from the game's own maps
// (scripts/build-title-globes.py), turned to the place chosen, lit by the Sun at the hour chosen there: the night side dark, its
// cities lit on the Earth. A drag turns it; a click on it chooses that very point. WebGL2 on a canvas of its own, drawn only while
// the page shows it; none: the planisphere (title.ts). The sums (where a point falls, which point is under the pointer) are pure:
// tests/title-globe.test.ts.

import globeEarth from "../../../assets/title/globe-earth.webp";
import globeEarthL from "../../../assets/title/globe-earth-l.webp";
import globeEarthN from "../../../assets/title/globe-earth-n.webp";
import globeMars from "../../../assets/title/globe-mars.webp";
import globeMarsN from "../../../assets/title/globe-mars-n.webp";
import globeMoon from "../../../assets/title/globe-moon.webp";
import globeMoonN from "../../../assets/title/globe-moon-n.webp";
import { WORLD_MAPS } from "./art";
import { mapPoint, type World } from "./foot";

const D = Math.PI / 180;
/** the camera's distance from the globe's centre [radii] */
export const EYE = 4.2;

export interface LatLon {
  lat: number;
  lon: number;
}
type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** a direction from the globe's centre: x to (0° N, 0° E), y to 90° E, z to the north */
export const dirOf = (p: LatLon): V3 => [
  Math.cos(p.lat * D) * Math.cos(p.lon * D),
  Math.cos(p.lat * D) * Math.sin(p.lon * D),
  Math.sin(p.lat * D),
];
/** the camera's axes over a point: to its right, up, towards it */
export function axes(view: LatLon): { right: V3; up: V3; to: V3 } {
  const { lat, lon } = { lat: view.lat * D, lon: view.lon * D };
  return {
    right: [-Math.sin(lon), Math.cos(lon), 0],
    up: [-Math.sin(lat) * Math.cos(lon), -Math.sin(lat) * Math.sin(lon), Math.cos(lat)],
    to: dirOf(view),
  };
}
/** Where a place falls, from the globe's middle, in its radii (x to the right, y up); null: behind it. */
export function project(p: LatLon, view: LatLon): { x: number; y: number } | null {
  const a = axes(view);
  const d = dirOf(p);
  const z = dot(d, a.to);
  if (z < 1 / EYE) return null;
  const f = Math.sqrt(EYE * EYE - 1) / (EYE - z);
  return { x: dot(d, a.right) * f, y: dot(d, a.up) * f };
}
/** The place under a point of the picture (the same measures); null: beside the globe. */
export function pick(x: number, y: number, view: LatLon): LatLon | null {
  const f = Math.sqrt(EYE * EYE - 1);
  const n = Math.hypot(x / f, y / f, 1);
  const r = [x / f / n, y / f / n, -1 / n] as const;
  const b = EYE * r[2];
  const disc = b * b - (EYE * EYE - 1);
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  const q = [r[0] * t, r[1] * t, EYE + r[2] * t] as const;
  const a = axes(view);
  const w = [0, 1, 2].map((i) => a.right[i]! * q[0] + a.up[i]! * q[1] + a.to[i]! * q[2]);
  return { lat: Math.asin(Math.max(-1, Math.min(1, w[2]!))) / D, lon: Math.atan2(w[1]!, w[0]!) / D };
}
/** Where the Sun is overhead: at that hour of the place's own day; null (the clock's own time): the Earth's now, elsewhere the
 *  morning side (the title does not reckon their Sun). */
export function sunOver(world: World, lon: number, hour: number | null, now = Date.now()): LatLon {
  const day = now / 86_400_000;
  // (the Earth's season: its declination from the day of the year, to a degree)
  const lat = world === "earth" ? 23.44 * Math.sin(((day - 79.3) / 365.2425) * 2 * Math.PI) : 0;
  if (hour === null) return { lat, lon: world === "earth" ? 180 - (day % 1) * 360 : lon + 38 };
  return { lat, lon: lon - (hour - 12) * 15 };
}

const MAPS: Record<World, { colour: string; relief: string; lights?: string; rough: number }> = {
  earth: { colour: globeEarth, relief: globeEarthN, lights: globeEarthL, rough: 0.5 },
  moon: { colour: globeMoon, relief: globeMoonN, rough: 1.15 },
  mars: { colour: globeMars, relief: globeMarsN, rough: 0.9 },
};

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D tC, tN, tL;
uniform vec4 uAt;      // the globe's middle, its radius [pixels], the time [s]
uniform mat3 uView;    // to the globe's own axes, from the picture's (right, up, towards the eye)
uniform vec3 uSun;
uniform vec4 uKind;    // air, the relief's strength, the lights' map there, the colour's there
out vec4 o;
const float PI = 3.14159265;
const float EYE = ${EYE.toFixed(1)};
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 film(vec3 c) { return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 s = (gl_FragCoord.xy - uAt.xy) / uAt.z;
  float r2 = dot(s, s), r = sqrt(r2);
  vec3 air = uKind.x > 1.5 ? vec3(0.95, 0.52, 0.30) : vec3(0.28, 0.55, 1.0);
  vec3 col = vec3(0.0);
  // the stars, still
  vec2 g = gl_FragCoord.xy / 3.0, id = floor(g);
  float st = h21(id);
  if (st > 0.9975) col += vec3(0.75, 0.82, 1.0) * pow((st - 0.9975) * 400.0, 3.0) * smoothstep(0.6, 0.1, length(fract(g) - 0.5)) * 0.55;
  float px = 1.5 / uAt.z;
  float f = sqrt(EYE * EYE - 1.0);
  vec3 ray = normalize(vec3(s / f, -1.0));
  vec3 sunV = uSun * uView;       // the Sun in the picture's axes
  float in_ = 1.0 - smoothstep(1.0 - px, 1.0 + px * 0.2, r);
  // the air outside the limb
  if (uKind.x > 0.5 && r > 0.98) {
    vec3 n = normalize(vec3(s, 0.12));
    float lit = smoothstep(-0.35, 0.55, dot(n, sunV));
    float h = max(r - 1.0, 0.0);
    col += air * lit * (0.85 * exp(-h * 46.0) + 0.10 * exp(-h * 9.0)) * (uKind.x > 1.5 ? 0.35 : 0.9) * (1.0 - in_);
  }
  if (in_ > 0.0) {
    float b = EYE * ray.z;
    float t = -b - sqrt(max(b * b - (EYE * EYE - 1.0), 0.0));
    vec3 q = normalize(vec3(ray.xy * t, EYE + ray.z * t));
    vec3 w = uView * q;
    vec2 uv = vec2(atan(w.y, w.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(w.z, -1.0, 1.0)) / PI);
    // (the map's own derivatives: across its seam, the way round)
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    dx.x -= round(dx.x); dy.x -= round(dy.x);
    vec3 c = textureGrad(tC, uv, dx, dy).rgb;
    c = pow(c, vec3(2.2));
    vec4 nm = textureGrad(tN, uv, dx, dy);
    float cl = sqrt(max(1.0 - w.z * w.z, 1e-4));
    vec3 east = vec3(-w.y, w.x, 0.0) / cl, north = cross(w, east);
    vec2 sl = (nm.rg - 0.502) * 2.0 * uKind.y;
    vec3 n = normalize(w - sl.x * east - sl.y * north);
    float mu = dot(w, uSun), day = smoothstep(-0.10, 0.16, mu);
    float lam = max(dot(n, uSun), 0.0) * smoothstep(-0.06, 0.05, mu);
    vec3 L = c * lam * 2.9;
    if (uKind.x > 0.5) {
      vec3 v = normalize(vec3(0.0, 0.0, EYE) - q), vw = uView * v;
      float rim = pow(1.0 - max(dot(q, v), 0.0), 3.2);
      if (uKind.x < 1.5) {
        float sea = nm.b * uKind.z;
        c = mix(c, vec3(0.006, 0.022, 0.062), sea * 0.85);
        L = c * lam * 3.0;
        vec3 h = normalize(uSun + vw);
        L += vec3(1.0, 0.86, 0.66) * sea * pow(max(dot(w, h), 0.0), 90.0) * 0.85 * day;
        vec4 li = textureGrad(tL, uv + vec2(uAt.w * 0.00012, 0.0), dx, dy) * uKind.z;
        float cloud = smoothstep(0.12, 0.85, li.g);
        float shade = smoothstep(0.12, 0.85, textureGrad(tL, uv + vec2(0.0016, 0.0008), dx, dy).g) * uKind.z;
        L *= 1.0 - 0.55 * shade * day;
        L = mix(L, vec3(0.92, 0.95, 1.0) * max(mu + 0.04, 0.0) * 1.5, cloud * 0.9);
        float city = max(textureGrad(tL, uv, dx, dy).r * uKind.z - 0.36, 0.0) / 0.64;
        L += vec3(1.0, 0.62, 0.28) * city * city * 3.4 * (1.0 - day) * (1.0 - 0.7 * cloud);
        // (the light the Moon gives: the night side is not a hole)
        L += c * 0.065 + vec3(0.005, 0.011, 0.026);
        // (the dusk's red along the shadow's edge)
        L += vec3(0.55, 0.16, 0.05) * exp(-pow((mu - 0.03) / 0.075, 2.0)) * 0.10;
      }
      L += air * rim * smoothstep(-0.25, 0.6, mu) * (uKind.x > 1.5 ? 0.35 : 1.15);
    } else L += c * 0.012;
    col = mix(col, L, in_);
  }
  col = pow(film(col), vec3(1.0 / 2.2));
  col += (h21(gl_FragCoord.xy + fract(uAt.w) * 57.0) - 0.5) * 0.012;
  o = vec4(max(col, vec3(0.0078, 0.0157, 0.0353) * (1.0 - col)), 1.0);
}`;

export interface Globe {
  el: HTMLElement;
  /** the world shown; the place marked and turned to; the hour of its day (null: the clock's) */
  set(o: { world: World; place: LatLon; hour: number | null }): void;
  /** a point of it clicked */
  onPick: ((p: LatLon) => void) | null;
  /** where it is looked at from, whether it is the globe already, turned to its place, its maps in (the tests) */
  readonly state: { view: LatLon; round: boolean; settled: boolean; maps: number };
  dispose(): void;
}

/** The world's canvas and all it draws with: null until its shader is compiled — asked without waiting for it: the system compiles
 *  one service's shaders after the other, the game's may take seconds (minutes on some PCs) and this must not hold the page. */
interface Drawn {
  gl: WebGL2RenderingContext;
  uAt: WebGLUniformLocation | null;
  uView: WebGLUniformLocation | null;
  uSun: WebGLUniformLocation | null;
  uKind: WebGLUniformLocation | null;
  units: WebGLTexture[];
}

/** Asks for the shader; the function returned, called each frame: "wait", "none" (no WebGL2, a refusal), or what draws. */
function begin(canvas: HTMLCanvasElement): () => Drawn | "wait" | "none" {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return () => "none";
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  let made: Drawn | "none" | null = null;
  return () => {
    if (made) return made;
    if (parallel && !gl.isContextLost() && !gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) return "wait";
    made = finish(gl, prog, fs);
    return made;
  };
}

function finish(gl: WebGL2RenderingContext, prog: WebGLProgram, fs: WebGLShader): Drawn | "none" {
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("The title's globe could not be drawn:", gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
    return "none";
  }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const at = (n: string) => gl.getUniformLocation(prog, n);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  const units = (["tC", "tN", "tL"] as const).map((name, i) => {
    gl.uniform1i(at(name), i);
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  });
  return { gl, uAt: at("uAt"), uView: at("uView"), uSun: at("uSun"), uKind: at("uKind"), units };
}

/** The globe. One for the page: moved as it is built again. While its shader compiles, and where there is no WebGL2: the world's
 *  planisphere, the place marked on it. */
export function globe(): Globe {
  const canvas = document.createElement("canvas");
  const ask = begin(canvas);
  let gfx: Drawn | null = null;
  const flat = [
    [6, 8, 14, 255],
    [128, 128, 0, 255],
    [0, 0, 0, 255],
  ] as const;
  const fill = (i: number, src: ImageBitmap | null) => {
    if (!gfx) return;
    const { gl, units } = gfx;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, units[i]!);
    if (src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(flat[i]!));
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  const pin = document.createElement("span");
  pin.className = "tt-map-pin";
  const el = document.createElement("div");
  el.className = "tt-globe";
  el.dataset.testid = "title-foot-map";
  el.dataset.state = "flat";
  const map = document.createElement("img");
  map.className = "tt-map-flat";
  map.alt = "";
  el.append(map, canvas, pin);

  let world: World | null = null;
  let place: LatLon = { lat: 0, lon: 0 };
  let hour: number | null = null;
  let view: LatLon | null = null;
  /** where a drag left it (null: it follows the place) */
  let held: LatLon | null = null;
  let maps = 0;
  let seq = 0;
  let raf = 0;
  let dead = false;
  let size = { w: 0, h: 0, cx: 0, cy: 0, r: 1, k: 1 };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const self: Globe = {
    el,
    onPick: null,
    get state() {
      const v = view ?? place;
      return {
        view: v,
        round: !!gfx,
        settled: !!view && Math.abs(wrap(aim().lon - v.lon)) < 0.5 && Math.abs(aim().lat - v.lat) < 0.5,
        maps,
      };
    },
    set(o) {
      if (o.world !== world) {
        world = o.world;
        maps = 0;
        // (another world: from its place at once, a little aside)
        view = { lat: o.place.lat * 0.4, lon: o.place.lon - 34 };
        map.src = WORLD_MAPS[o.world];
        if (gfx) void load(o.world, ++seq);
      }
      if (o.place.lat !== place.lat || o.place.lon !== place.lon) held = null;
      place = { lat: o.place.lat, lon: o.place.lon };
      hour = o.hour;
      if (!raf && !dead) raf = requestAnimationFrame(tick);
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      seq++;
      gfx?.gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
  const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
  /** what it turns to: the place, a little above the middle — never the poles head on */
  const aim = (): LatLon => held ?? { lat: Math.max(-62, Math.min(62, place.lat * 0.86 - 5)), lon: place.lon - 9 };

  const load = async (w: World, n: number) => {
    const m = MAPS[w];
    const get = async (url: string) => createImageBitmap(await (await fetch(url)).blob());
    const put = (i: number, b: ImageBitmap) => {
      if (n !== seq) return b.close();
      fill(i, b);
      b.close();
      maps |= 1 << i;
    };
    for (let i = 0; i < 3; i++) fill(i, null);
    try {
      // (its small planisphere first, then its own maps, one upload a turn)
      put(0, await get(WORLD_MAPS[w]));
      maps = 0;
      const [c, r, l] = [get(m.colour), get(m.relief), m.lights ? get(m.lights) : null];
      put(0, await c);
      put(1, await r);
      if (l) put(2, await l);
    } catch (e) {
      console.warn("The title's globe: a map did not come:", e);
    }
  };

  const measure = () => {
    const r = el.getBoundingClientRect();
    const k = Math.min(devicePixelRatio || 1, 2);
    if (r.width !== size.w || r.height !== size.h || k !== size.k) {
      const tall = r.width < 761;
      size = {
        w: r.width,
        h: r.height,
        cx: r.width * (tall ? 0.5 : 0.655),
        cy: r.height * (tall ? 0.55 : 0.44),
        r: tall ? Math.min(r.width * 0.4, r.height * 0.36) : Math.min(r.height * 0.37, r.width * 0.27),
        k,
      };
      canvas.width = Math.max(1, Math.round(r.width * k));
      canvas.height = Math.max(1, Math.round(r.height * k));
    }
  };

  let last = 0;
  const tick = (now: number) => {
    raf = 0;
    if (dead || !el.isConnected || !world) return;
    raf = requestAnimationFrame(tick);
    // (turned to its place: 30 images a second are enough for its slow sway)
    if (gfx && !drag && now - last < 30 && self.state.settled) return;
    measure();
    if (!gfx) {
      const g = ask();
      if (typeof g === "string") {
        // (the planisphere meanwhile, its pin)
        const b = map.getBoundingClientRect();
        const o = el.getBoundingClientRect();
        const m = mapPoint(place);
        pin.style.transform = `translate(${(b.left - o.left + m.x * b.width).toFixed(1)}px, ${(b.top - o.top + m.y * b.height).toFixed(1)}px)`;
        return;
      }
      gfx = g;
      el.classList.add("round");
      void load(world, ++seq);
    }
    const { gl, uAt, uView, uSun, uKind } = gfx;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const to = aim();
    const v = (view ??= to);
    const e = still ? 1 : 1 - Math.exp(-dt * (drag ? 30 : 3.1));
    v.lat += (to.lat - v.lat) * e;
    v.lon += wrap(to.lon - v.lon) * e;
    const sway = still || drag ? 0 : 1;
    const seen = { lat: v.lat + sway * 1.2 * Math.sin(now * 0.00021), lon: v.lon + sway * 2.6 * Math.sin(now * 0.00017) };
    shown = seen;
    const a = axes(seen);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform4f(uAt, size.cx * size.k, (size.h - size.cy) * size.k, size.r * size.k, now / 1000);
    gl.uniformMatrix3fv(uView, false, [...a.right, ...a.up, ...a.to]);
    gl.uniform3fv(uSun, dirOf(sunOver(world, place.lon, hour)) as unknown as number[]);
    gl.uniform4f(uKind, world === "earth" ? 1 : world === "mars" ? 2 : 0, maps & 2 ? MAPS[world].rough : 0, maps & 4 ? 1 : 0, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // (where it stands, for the tests: the planisphere, still turning, there)
    const there = self.state.settled && maps & 2 ? "there" : "turning";
    if (el.dataset.state !== there) el.dataset.state = there;
    const p = project(place, seen);
    pin.style.opacity = p ? "1" : "0";
    if (p) pin.style.transform = `translate(${(size.cx + p.x * size.r).toFixed(1)}px, ${(size.cy - p.y * size.r).toFixed(1)}px)`;
  };
  let shown: LatLon = { lat: 0, lon: 0 };

  // a drag turns it, a click chooses
  let drag: { x: number; y: number; moved: number } | null = null;
  el.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved < 5) return;
    const from = held ?? view ?? place;
    const deg = 57.3 / size.r;
    held = { lat: Math.max(-80, Math.min(80, from.lat + dy * deg)), lon: from.lon - (dx * deg) / Math.max(Math.cos(from.lat * D), 0.35) };
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const up = (e: PointerEvent) => {
    const d = drag;
    drag = null;
    if (!d || !gfx || d.moved >= 5 || e.type === "pointercancel") return;
    const r = el.getBoundingClientRect();
    const p = pick((e.clientX - r.left - size.cx) / size.r, -(e.clientY - r.top - size.cy) / size.r, shown);
    if (p) self.onPick?.(p);
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  return self;
}

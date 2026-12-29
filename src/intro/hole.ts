// The black hole of the intro and of the title (src/intro/painter.ts draws it in the intro's Worker): real light paths about it —
// solved once in src/intro/geodesic-table.ts, read here —, a thin disk of gas turning at its orbits' own speeds, seen direct, bent
// over and under the shadow, and in the photon ring; its Doppler shift and its gravity's; the stars and the Milky Way behind, bent
// too. WebGL2, so it is there while the game's WebGPU tracer still compiles. A picture in high dynamic range at a share of the
// screen's size, its glow by a chain of halved pictures, then the film (a filmic curve, a vignette, a grain) at full size.

import { B_CRIT, bendTable, type BendTable, cameraPhase, NB, NV } from "./geodesic-table";
import type { HolePose } from "./path";

const VERT = `#version 300 es
in vec2 p;
out vec2 uv;
void main() { uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
`;

/** the scene: one pixel, one ray */
const SCENE = `${HEAD}
uniform sampler2D tBend;   // u = 1/r (column: the impact parameter, row: the share of the angle swept)
uniform sampler2D tEnd;    // the whole angle swept, the angle swept at the camera
uniform sampler2D tNoise;  // the gas: a tile, four octaves in its four channels
uniform sampler2D tSky;    // the Milky Way
uniform vec4 uCam;         // the camera's distance [M], its height over the disk [rad], its roll [rad], tan(half its field)
uniform vec4 uView;        // the picture's aspect, the hole's place in it (picture heights), the time [s]
uniform vec4 uDisk;        // lit, gain, arc, the turning gas's time [M]
uniform vec4 uSky;         // the sky's light, the Milky Way's picture there (0…1), 0, 0
const float PI = 3.14159265;
const float R_IN = 5.7;
const float R_OUT = 17.5;

float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }

/** a black body's colour (linear, its green about 1), 1000…12000 K */
vec3 body(float T) {
  float t = clamp(T, 900.0, 12000.0) / 1000.0;
  vec3 c = t < 6.5
    ? vec3(1.0, clamp(0.39 * log(t) + 0.13, 0.0, 1.0), clamp(0.543 * log(max(t - 1.0, 0.02)) + 0.02, 0.0, 1.0))
    : vec3(clamp(1.29 * pow(t - 5.5, -0.133), 0.0, 1.0), clamp(1.13 * pow(t - 5.5, -0.0755), 0.0, 1.0), 1.0);
  return c * c;
}

/** the gas at a place of the disk (r, az), its footprint in the picture w [M]: light (rgb), how much it hides (a) */
vec4 gas(vec3 P, float r, float w, float shift) {
  float x = (r - R_IN) / (R_OUT - R_IN);
  // (caught from the inside out: uDisk.x)
  float lit = smoothstep(0.0, 0.18, uDisk.x * 1.2 - x);
  float edge = smoothstep(0.0, 0.05, x) * (1.0 - smoothstep(0.52, 1.0, x));
  if (edge * lit <= 0.0) return vec4(0.0);
  float az = atan(P.z, P.x) / (2.0 * PI);
  float om = pow(r, -1.5);
  float lod = log2(max(w, 0.004) * 512.0 / 13.0) - 0.7;
  // (the gas shears as it turns: two copies, each wound for one span only, the one fading as the other comes)
  float span = 210.0;
  float t0 = fract(uDisk.w / span), t1 = fract(uDisk.w / span + 0.5);
  float k = abs(2.0 * t0 - 1.0);
  float lr = log(r);
  vec4 s = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float ph = i == 0 ? t0 : t1;
    float a = az - om * (ph - 0.5) * span / (2.0 * PI) + float(i) * 0.37;
    vec4 n = textureLod(tNoise, vec2(a * 2.0, lr * 1.55 + float(i) * 0.31), lod + 0.5);
    vec4 m = textureLod(tNoise, vec2(a * 5.0 + 0.17, lr * 4.1 + 0.6 * n.g), lod + 2.0);
    s += (i == 0 ? 1.0 - k : k) * vec4(n.r, n.g, m.b, m.a);
  }
  float streaks = 0.44 * s.x + 0.22 * s.y + 0.20 * s.z + 0.14 * s.w;
  // (lanes: the picture's contrast, softer where the gas is far smaller than a pixel)
  float d = smoothstep(0.27, 0.76, streaks);
  float dens = edge * mix(0.35 + 0.65 * d, 1.0, 0.55 * smoothstep(0.35, 0.0, x));
  // (a thin disk's heat: hottest just past its inner edge, then r^-3/4)
  float heat = pow(R_IN / r, 0.75) * pow(max(1.0 - 0.86 * sqrt(R_IN / r), 0.0), 0.25) * 1.62;
  float T = 4100.0 * heat * pow(shift, 0.7) * (0.80 + 0.34 * d);
  float I = pow(heat, 4.6) * pow(shift, 2.4) * (0.10 + 1.7 * d * d);
  vec3 c = body(T) * vec3(1.0, 0.92, 0.80) * I * 6.5;
  return vec4(c * dens * lit, clamp(dens * 1.45, 0.0, 1.0) * lit);
}

/** the stars of one depth along a direction, w: a pixel's angle there (a bent sky: larger near the ring) */
vec3 stars(vec3 d, float cells, float share, float w) {
  // (a cube's faces: cells of about the same size)
  vec3 a = abs(d);
  vec2 q; float f;
  if (a.x > a.y && a.x > a.z) { q = d.yz / a.x; f = d.x > 0.0 ? 0.0 : 1.0; }
  else if (a.y > a.z) { q = d.xz / a.y; f = d.y > 0.0 ? 2.0 : 3.0; }
  else { q = d.xy / a.z; f = d.z > 0.0 ? 4.0 : 5.0; }
  vec2 g = q * cells;
  vec3 id = vec3(floor(g), f * 17.0 + cells);
  float h = h31(id);
  if (h > share) return vec3(0.0);
  vec2 c = fract(g) - 0.5 - 0.5 * (vec2(h31(id + 3.1), h31(id + 7.7)) - 0.5);
  float mag = pow(h31(id + 1.3), 9.0);
  float px = min(w * cells, 0.16);
  float sig = max(0.022 + 0.02 * mag, px * 0.62);
  float keep = min(1.0, pow((0.022 + 0.02 * mag) / sig, 1.35));
  float tw = 0.86 + 0.14 * sin(uView.w * (0.6 + 2.2 * h31(id + 5.0)) + h * 900.0);
  vec3 tint = body(mix(2900.0, 11000.0, pow(h31(id + 9.0), 0.8)));
  return tint * exp(-dot(c, c) / (2.0 * sig * sig)) * (0.07 + 2.6 * mag) * keep * tw;
}

vec3 sky(vec3 d, float w) {
  // (the sky turned so the galaxy's heart — Sagittarius — lies behind the hole, its band aslant; the map: scripts/build-title-sky.py)
  const mat3 R = mat3(-0.8024, -0.5855, -0.1152, -0.5900, 0.7494, 0.3004, -0.0895, 0.3090, -0.9468);
  vec3 g = R * d;
  vec2 q = vec2(atan(g.z, g.x) / (2.0 * PI) + 0.5, acos(clamp(g.y, -1.0, 1.0)) / PI);
  vec3 mw = textureLod(tSky, q, max(log2(w * 2048.0 / (2.0 * PI)), 0.0)).rgb;
  vec3 c = pow(mw, vec3(2.5)) * vec3(0.66, 0.72, 0.95) * 0.055 * uSky.y;
  c += vec3(0.00012, 0.00022, 0.0006);
  c += stars(d, 46.0, 0.055, w) * 1.25 + stars(d, 88.0, 0.075, w) * 0.55 + stars(d, 170.0, 0.10, w) * 0.24;
  return c;
}

void main() {
  float aspect = uView.x, rc = uCam.x;
  vec2 s = (uv - 0.5) * vec2(aspect, 1.0);
  // (the hole looked at straight on, then its picture moved where it is wanted: no wide lens's stretch at the side)
  s -= uView.yz;
  float cr = cos(uCam.z), sr = sin(uCam.z);
  s = mat2(cr, sr, -sr, cr) * s;
  float si = sin(uCam.y), ci = cos(uCam.y);
  vec3 e1 = vec3(0.0, si, ci);                       // from the hole to the camera
  vec3 up = vec3(0.0, ci, -si), rt = vec3(1.0, 0.0, 0.0);
  vec3 d = normalize(-e1 + 2.0 * uCam.w * (s.x * rt + s.y * up));
  float cosA = -dot(d, e1);
  vec3 tr = d + cosA * e1;
  float sinA = max(length(tr), 1e-5);
  vec3 e2 = tr / sinA;
  float b = rc * sinA / sqrt(1.0 - 2.0 / rc);
  float beta = b / ${B_CRIT.toFixed(7)};
  float half_ = 0.5 / ${NB}.0;
  float x = beta < 1.0
    ? min(0.5 - 0.5 * pow(1.0 - beta, 1.0 / 3.0), 0.5 - half_)
    : max(0.5 + 0.5 * pow(max(1.0 - 1.0 / beta, 0.0), 1.0 / 3.0), 0.5 + half_);
  vec2 e = textureLod(tEnd, vec2(x, 0.5), 0.0).rg;
  float px = 2.0 * uCam.w * length(fwidth(s)) * 0.72;

  // the disk's plane (y = 0) crossed by the ray's own plane: at psi, then each half turn further
  float psi = atan(-e1.y, e2.y);
  if (psi < 0.0) psi += PI;
  // (the light's angular momentum about the disk's axis: the Doppler shift of what turns with it)
  float Lz = -b * dot(cross(e1, e2), vec3(0.0, 1.0, 0.0));
  float see = 1.0;
  vec3 col = vec3(0.0);
  float fall = 1.0 / sqrt(1.0 - 2.0 / rc);
  for (int k = 0; k < 3; k++) {
    float a = psi + float(k) * PI;
    float ph = e.g + a;
    // (every crossing worked out, none skipped: the picture's derivatives stay whole)
    float u = textureLod(tBend, vec2(x, (min(ph / e.r, 1.0) * ${NV - 1}.0 + 0.5) / ${NV}.0), 0.0).r;
    float r = 1.0 / max(u, 1e-4);
    vec3 P = r * (cos(a) * e1 + sin(a) * e2);
    vec2 dx = dFdx(P.xz), dy = dFdy(P.xz);
    float w = sqrt(min(length(dx), length(dy)) * max(length(dx), length(dy)));
    if (ph >= e.r || r <= R_IN || r >= R_OUT) continue;
    float om = pow(r, -1.5);
    float shift = sqrt(1.0 - 3.0 / r) / (1.0 - om * Lz) * fall;
    // (the film's own disk is even; the true one, one side ten times the other: a little of it kept)
    shift = pow(shift, 0.62);
    vec4 g = gas(P, r, clamp(w, 0.0, 6.0), shift);
    // (the bent light let in from the sides to the top — uDisk.z —: the far side of the disk, and the ring)
    float far = k == 0 ? smoothstep(PI * 0.5 - 0.02, PI * 0.5 + 0.10, a) : 1.0;
    float side = abs(atan(s.y, abs(s.x) + 1e-5)) / (PI * 0.5);
    float open = mix(1.0, smoothstep(0.0, 0.6, uDisk.z * 1.6 - side), far);
    // (the second and third images, the ring: thinner than a pixel past some distance — their light spread over it)
    if (k > 0) open *= clamp(1.6 / (1.0 + w * (k == 1 ? 0.9 : 2.0)), 0.0, 1.0);
    float gain = uDisk.y * open;
    col += see * g.rgb * gain;
    see *= 1.0 - g.a * open;
  }
  // the sky, where the ray comes out: its direction there
  if (beta > 1.0) {
    float a = e.r - e.g;
    vec3 od = cos(a) * e1 + sin(a) * e2;
    // (its spread by the bend: the angle's change over the picture's)
    float w = clamp(length(fwidth(od)) * 0.6, px, 0.5);
    float rim = smoothstep(1.0, 1.02, beta);
    col += see * sky(od, w) * uSky.x * rim;
  }
  o = vec4(max(min(col, vec3(60.0)), 0.0), 1.0);
}`;

/** halved, a 13-tap filter (no shimmer as a bright point moves) */
const DOWN = `${HEAD}
uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 f(vec2 q) { vec3 c = textureLod(t, uv + q * px, 0.0).rgb; return first > 0.5 ? c / (1.0 + 0.18 * max(c.r, max(c.g, c.b))) : c; }
void main() {
  vec3 c = f(vec2(0.0)) * 0.125;
  c += (f(vec2(-1, -1)) + f(vec2(1, -1)) + f(vec2(-1, 1)) + f(vec2(1, 1))) * 0.125;
  c += (f(vec2(-2, 0)) + f(vec2(2, 0)) + f(vec2(0, -2)) + f(vec2(0, 2))) * 0.0625;
  c += (f(vec2(-2, -2)) + f(vec2(2, -2)) + f(vec2(-2, 2)) + f(vec2(2, 2))) * 0.03125;
  o = vec4(c, 1.0);
}`;
/** doubled, a tent, over the finer picture (added) */
const UP = `${HEAD}
uniform sampler2D t; uniform vec2 px; uniform float k;
void main() {
  vec3 c = textureLod(t, uv, 0.0).rgb * 4.0;
  c += (textureLod(t, uv + vec2(px.x, 0), 0.0).rgb + textureLod(t, uv - vec2(px.x, 0), 0.0).rgb + textureLod(t, uv + vec2(0, px.y), 0.0).rgb + textureLod(t, uv - vec2(0, px.y), 0.0).rgb) * 2.0;
  c += textureLod(t, uv + px, 0.0).rgb + textureLod(t, uv - px, 0.0).rgb + textureLod(t, uv + vec2(px.x, -px.y), 0.0).rgb + textureLod(t, uv + vec2(-px.x, px.y), 0.0).rgb;
  o = vec4(c * k / 16.0, 1.0);
}`;
/** the lens's long streak: the small bright picture spread along x */
const STREAK = `${HEAD}
uniform sampler2D t; uniform vec2 px;
void main() {
  vec3 c = vec3(0.0); float n = 0.0;
  for (int i = -14; i <= 14; i++) {
    float x = float(i) / 14.0, w = exp(-4.5 * x * x);
    vec3 v = textureLod(t, uv + vec2(float(i) * 1.6 * px.x, 0.0), 0.0).rgb;
    c += w * max(v - 0.55, 0.0); n += w;
  }
  o = vec4(c / n, 1.0);
}`;
/** the film */
const FILM = `${HEAD}
uniform sampler2D tHdr, tGlow, tStreak; uniform vec4 k; uniform vec2 res; uniform float uT;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 film(vec3 c) {
  // (a filmic curve on each colour: the gas's amber burns out through gold to a warm white)
  return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  vec3 c = textureLod(tHdr, uv, 0.0).rgb;
  vec3 glow = textureLod(tGlow, uv, 0.0).rgb;
  vec3 st = textureLod(tStreak, uv, 0.0).rgb;
  c += glow * k.x + st * vec3(1.0, 0.72, 0.46) * k.y;
  vec2 v = uv - 0.5;
  c *= 1.0 - 0.85 * dot(v, v);
  c = film(c * k.z);
  c = pow(c, vec3(1.0 / 2.2));
  c = max(c - 0.034, 0.0) / 0.966;
  // (the page's own black under it, a grain that hides the steps of 8 bits)
  c = max(c, vec3(0.0078, 0.0157, 0.0353) * (1.0 - c));
  float g = h21(gl_FragCoord.xy + fract(uT * 7.13) * 311.0) + h21(gl_FragCoord.xy + 71.7 + fract(uT * 5.31) * 173.0) - 1.0;
  c += g * mix(0.010, 0.022, clamp(c.g * 2.0, 0.0, 1.0));
  o = vec4(c, 1.0);
}`;

/** the gas's texture: tiles both ways; r, g: long streaks, b, a: finer ones (values 0…255) */
export function gasNoise(size = 256): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  // (value noise on a lattice wx × wy, smooth, tiling)
  const layer = (wx: number, wy: number) => {
    const v = Float32Array.from({ length: wx * wy }, rnd);
    return (x: number, y: number) => {
      const gx = x * wx;
      const gy = y * wy;
      const i = Math.floor(gx);
      const j = Math.floor(gy);
      let fx = gx - i;
      let fy = gy - j;
      fx = fx * fx * (3 - 2 * fx);
      fy = fy * fy * (3 - 2 * fy);
      const at = (a: number, b: number) => v[(b % wy) * wx + (a % wx)]!;
      const p = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
      const q = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
      return p + (q - p) * fy;
    };
  };
  const sets = [
    [layer(5, 14), layer(9, 31), layer(17, 67)],
    [layer(7, 29), layer(15, 61), layer(29, 127)],
    [layer(11, 37), layer(23, 83), layer(47, 128)],
    [layer(19, 61), layer(41, 127), layer(83, 128)],
  ];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let c = 0; c < 4; c++) {
        const [a, b, d] = sets[c]!;
        const n = 0.54 * a!(x / size, y / size) + 0.3 * b!(x / size, y / size) + 0.16 * d!(x / size, y / size);
        out[(y * size + x) * 4 + c] = Math.round(255 * Math.min(Math.max((n - 0.5) * 1.45 + 0.5, 0), 1));
      }
  return out;
}

interface Target {
  tex: WebGLTexture;
  fb: WebGLFramebuffer;
  w: number;
  h: number;
}
interface Program {
  p: WebGLProgram;
  at: (name: string) => WebGLUniformLocation | null;
}

/** the glow's chain: this many halvings */
const LEVELS = 6;

export class HoleRenderer {
  private gl: WebGL2RenderingContext;
  private table: BendTable = bendTable();
  private phase = new Float32Array(NB);
  private ends = new Float32Array(NB * 4);
  private scene: Program;
  private down: Program;
  private up: Program;
  private streak: Program;
  private film: Program;
  private tBend: WebGLTexture;
  private tEnd: WebGLTexture;
  private tNoise: WebGLTexture;
  private tSky: WebGLTexture;
  private hdr: Target | null = null;
  private chain: Target[] = [];
  private line: Target | null = null;
  private rc = 0;
  /** when the Milky Way's picture came [s] (it fades in) */
  private skyAt: number | null = null;
  /** the scene's share of the canvas's size: lowered where the GPU cannot follow (painter.ts) */
  scale = 1;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    // (the picture in high dynamic range: half floats one can draw into — every WebGL2 GPU of the game's has them)
    if (!gl.getExtension("EXT_color_buffer_half_float") && !gl.getExtension("EXT_color_buffer_float"))
      throw new Error("no half-float target");
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.scene = this.program(SCENE);
    this.down = this.program(DOWN);
    this.up = this.program(UP);
    this.streak = this.program(STREAK);
    this.film = this.program(FILM);
    this.tBend = this.texture(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, NB, NV, 0, gl.RED, gl.FLOAT, this.table.u);
    this.tEnd = this.texture(gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, NB, 1);
    this.tNoise = this.texture(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, gasNoise(256));
    gl.generateMipmap(gl.TEXTURE_2D);
    this.tSky = this.texture(gl.LINEAR, gl.REPEAT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  /** The Milky Way's picture, once it has come. */
  milkyWay(image: ImageBitmap, t: number) {
    const gl = this.gl;
    this.tSky = this.texture(gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.skyAt = t;
  }

  private program(frag: string): Program {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const p = gl.createProgram()!;
    const v = sh(gl.VERTEX_SHADER, VERT);
    const f = sh(gl.FRAGMENT_SHADER, frag);
    gl.attachShader(p, v);
    gl.attachShader(p, f);
    gl.bindAttribLocation(p, 0, "p");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || gl.getProgramInfoLog(p) || "intro program");
    const seen = new Map<string, WebGLUniformLocation | null>();
    return {
      p,
      at: (name) => {
        if (!seen.has(name)) seen.set(name, gl.getUniformLocation(p, name));
        return seen.get(name)!;
      },
    };
  }

  private texture(min: number, wrapS: number = this.gl.CLAMP_TO_EDGE, wrapT = wrapS): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
    return t;
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.texture(gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  }

  private free(t: Target | null) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fb);
  }

  private sized(w: number, h: number) {
    if (this.hdr?.w === w && this.hdr.h === h) return;
    this.free(this.hdr);
    for (const t of this.chain) this.free(t);
    this.free(this.line);
    this.hdr = this.target(w, h);
    this.chain = Array.from({ length: LEVELS }, (_, i) => this.target(Math.max(w >> (i + 1), 2), Math.max(h >> (i + 1), 2)));
    const m = this.chain[3]!;
    this.line = this.target(m.w, m.h);
  }

  /** Its own pictures given back (hidden a while): made again at the next one drawn. */
  rest() {
    this.free(this.hdr);
    for (const t of this.chain) this.free(t);
    this.free(this.line);
    this.hdr = this.line = null;
    this.chain = [];
  }

  private bind(unit: number, tex: WebGLTexture, p: Program, name: string) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(p.at(name), unit);
  }

  private into(t: Target | null, w = t?.w ?? 0, h = t?.h ?? 0) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fb ?? null);
    gl.viewport(0, 0, w, h);
  }

  /** One picture, the canvas's size `w` × `h`, `t` seconds in. */
  draw(w: number, h: number, t: number, pose: HolePose) {
    const gl = this.gl;
    this.sized(Math.max(Math.round(w * this.scale), 2), Math.max(Math.round(h * this.scale), 2));
    const D = Math.PI / 180;
    gl.disable(gl.BLEND);
    // (the camera's place on each ray, worked out again when it moves)
    if (Math.abs(pose.r - this.rc) > 1e-4) {
      this.rc = pose.r;
      cameraPhase(this.table, pose.r, this.phase);
      for (let i = 0; i < NB; i++) {
        this.ends[i * 4] = this.table.end[i]!;
        this.ends[i * 4 + 1] = this.phase[i]!;
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tEnd);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NB, 1, gl.RGBA, gl.FLOAT, this.ends);
    }
    const S = this.scene;
    gl.useProgram(S.p);
    this.into(this.hdr);
    this.bind(0, this.tBend, S, "tBend");
    this.bind(1, this.tEnd, S, "tEnd");
    this.bind(2, this.tNoise, S, "tNoise");
    this.bind(3, this.tSky, S, "tSky");
    gl.uniform4f(S.at("uCam"), pose.r, pose.incl * D, pose.roll * D, Math.tan((pose.fov * D) / 2));
    gl.uniform4f(S.at("uView"), w / h, pose.x, pose.y, t);
    gl.uniform4f(S.at("uDisk"), pose.lit, pose.gain, pose.arc, 400 + t * 9);
    const sky = this.skyAt === null ? 0 : Math.min((t - this.skyAt) / 1.6, 1);
    gl.uniform4f(S.at("uSky"), pose.sky, sky * sky * (3 - 2 * sky), 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the glow: halved, halved again…, then doubled back, each over the finer one
    gl.useProgram(this.down.p);
    let from = this.hdr!;
    for (const to of this.chain) {
      this.into(to);
      this.bind(0, from.tex, this.down, "t");
      gl.uniform2f(this.down.at("px"), 1 / from.w, 1 / from.h);
      gl.uniform1f(this.down.at("first"), from === this.hdr ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      from = to;
    }
    gl.useProgram(this.streak.p);
    this.into(this.line);
    this.bind(0, this.chain[3]!.tex, this.streak, "t");
    gl.uniform2f(this.streak.at("px"), 1 / this.line!.w, 1 / this.line!.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(this.up.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = LEVELS - 1; i > 0; i--) {
      const a = this.chain[i]!;
      this.into(this.chain[i - 1]!);
      this.bind(0, a.tex, this.up, "t");
      gl.uniform2f(this.up.at("px"), 1 / a.w, 1 / a.h);
      gl.uniform1f(this.up.at("k"), 0.82);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    const F = this.film;
    gl.useProgram(F.p);
    this.into(null, w, h);
    this.bind(0, this.hdr!.tex, F, "tHdr");
    this.bind(1, this.chain[0]!.tex, F, "tGlow");
    this.bind(2, this.line!.tex, F, "tStreak");
    gl.uniform4f(F.at("k"), 0.13, pose.streak * 0.9, 1.0, 0);
    gl.uniform2f(F.at("res"), w, h);
    gl.uniform1f(F.at("uT"), t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

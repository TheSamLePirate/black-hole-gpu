// The promo films' render settings (PLAN-VIDEOS-PROMO PV6 — Sam, 3 Dec 2026: « fiabilisons et améliorons l'outil e2e création vidéo
// promo : s'assurer qu'on peut l'utiliser avec différents réglages de rendu », and launch it from the e2e dashboard « avec toutes les
// options »): one spec read from the environment, checked — a value the game does not offer fails the film at once, said —, shared by
// the 14 promo e2e (their size, their folder), the director (tests/e2e/lib/director.ts recordPromo applies it, checks it held) and
// the dashboard (scripts/dashboard: its « Films promo » page offers these choices, its server lets only these values through).
//
//   PROMO_RES          720 | 1080                          the film's height (16:9) — PROMO_FULL=1: 1080
//   PROMO_HDR          0 | 1                               the game's extended-range output, filmed HDR10 (HEVC Main 10, PQ, BT.2020)
//   PROMO_PIXEL_RATIO  0.5 | 0.75 | 1 | 1.25 | 1.5 | 2     the canvas's pixels a film pixel (settings.pixelRatio; the frame stays its size)
//   PROMO_SUBSAMPLING  auto | 1 | 2 | 3 | 4 | 6 | 8        the traced rays' realtime subsampling (settings.realtimeSubsampling)
//   PROMO_SHADING      auto | every | half | quarter | eighth | sixteenth   the raster's shading rate (settings.earthRasterShading)
//   PROMO_SCALE        1 | 0.833 | 0.75 | 0.667 | 0.5      the raster's render scale in motion (a film is always in motion: held by
//                                                         __bh.forceScale) — 720p: 0.5, 1080p: 1 unless said
//   PROMO_FPS          24 | 25 | 30 | 50 | 60 | game       the film's rate; `game`: the game's own, measured at these settings before
//                                                         the film (frames drawn in a 2 s window), then filmed at it
//   PROMO_FLARE        0 | 1                               the lens's ghosts and halo (settings.lensFlare: 1 → 0.02, 0 → none)
//   PROMO_PROFILE      0 | 1                               (PLAN-REGLAGES-MACHINES RM12) the film at the machine's real profile: the
//                                                         game in its automatic mode chooses the pixel ratio, the scale, the shading
//                                                         and the subsampling per environment, as for the player (PROMO_PIXEL_RATIO,
//                                                         _SUBSAMPLING, _SHADING, _SCALE refused with it; HDR too — Q15); with
//                                                         PROMO_FPS=game the rate measured at each shot

/** The values each setting offers (the dashboard's choices, the server's check). */
export const PROMO_CHOICES = {
  res: [720, 1080],
  hdr: [false, true],
  pixelRatio: [0.5, 0.75, 1, 1.25, 1.5, 2],
  subsampling: ["auto", 1, 2, 3, 4, 6, 8],
  shading: ["auto", "every", "half", "quarter", "eighth", "sixteenth"],
  scale: [1, 0.833, 0.75, 0.667, 0.5],
  fps: [24, 25, 30, 50, 60, "game"],
  flare: [false, true],
  profile: [false, true],
} as const;

/** lensFlare's strength when on (Sam: « on : 0.02, off : 0 ») */
export const PROMO_FLARE_ON = 0.02;

export type PromoSubsampling = (typeof PROMO_CHOICES.subsampling)[number];
export type PromoShading = (typeof PROMO_CHOICES.shading)[number];

export interface PromoRender {
  /** the film's size [px] */
  width: number;
  height: number;
  /** HDR10 out of the game's extended-range image (settings.hdr "on") */
  hdr: boolean;
  /** settings.pixelRatio */
  pixelRatio: number;
  /** settings.realtimeSubsampling */
  subsampling: PromoSubsampling;
  /** settings.earthRasterShading */
  shading: PromoShading;
  /** the raster's render scale (__bh.forceScale) */
  scale: number;
  /** images a second, or the game's measured rate */
  fps: number | "game";
  /** settings.lensFlare */
  flare: number;
  /** (RM12) at the machine's real profile: the game's own choice of the four settings above, per environment */
  profile: boolean;
}

/** The environment's names (the dashboard's allowed list). */
export const PROMO_ENV = [
  "PROMO_RES",
  "PROMO_HDR",
  "PROMO_PIXEL_RATIO",
  "PROMO_SUBSAMPLING",
  "PROMO_SHADING",
  "PROMO_SCALE",
  "PROMO_FPS",
  "PROMO_FLARE",
  "PROMO_PROFILE",
  // (the films' own: their length, their data waited for, the 1080p films' defaults)
  "PROMO_S",
  "PROMO_WAIT",
  "PROMO_FULL",
] as const;

const bad = (name: string, v: string, ok: readonly unknown[]) => new Error(`${name}=${v}: not offered (${ok.map(String).join(", ")})`);

const pick = <T extends string | number | boolean>(name: string, raw: string | undefined, ok: readonly T[], def: T): T => {
  if (raw === undefined || raw === "") return def;
  const v = raw.trim().toLowerCase();
  const hit = ok.find((o) =>
    typeof o === "boolean"
      ? (o ? ["1", "on", "true"] : ["0", "off", "false"]).includes(v)
      : typeof o === "number"
        ? Number(v) === o
        : o === v,
  );
  if (hit === undefined) throw bad(name, raw, ok);
  return hit;
};

/** The film's render settings from the environment, checked (a value not offered: an error naming it and the choices). */
export function promoRender(env: Record<string, string | undefined> = process.env): PromoRender {
  const full = env.PROMO_FULL === "1";
  const res = pick("PROMO_RES", env.PROMO_RES, PROMO_CHOICES.res, full ? 1080 : 720);
  const profile = pick("PROMO_PROFILE", env.PROMO_PROFILE, PROMO_CHOICES.profile, false);
  // (RM12: the game's choice — a setting of quality asked over it would film another game than the player's)
  if (profile) {
    const over = ["PROMO_PIXEL_RATIO", "PROMO_SUBSAMPLING", "PROMO_SHADING", "PROMO_SCALE", "PROMO_HDR"].filter(
      (k) => env[k] !== undefined && env[k] !== "" && !(k === "PROMO_HDR" && ["0", "off", "false"].includes(env[k]!.trim().toLowerCase())),
    );
    if (over.length) throw new Error(`PROMO_PROFILE=1 with ${over.join(", ")}: the profile chooses them (HDR: Q15)`);
  }
  return {
    width: res === 1080 ? 1920 : 1280,
    height: res,
    hdr: pick("PROMO_HDR", env.PROMO_HDR, PROMO_CHOICES.hdr, false),
    pixelRatio: pick("PROMO_PIXEL_RATIO", env.PROMO_PIXEL_RATIO, PROMO_CHOICES.pixelRatio, 1),
    subsampling: pick("PROMO_SUBSAMPLING", env.PROMO_SUBSAMPLING, PROMO_CHOICES.subsampling, "auto"),
    shading: pick("PROMO_SHADING", env.PROMO_SHADING, PROMO_CHOICES.shading, "every"),
    // (Sam, 2 Dec 2026: the tool's e2e at 720p and 0.5, to go faster; the promo films' 1080p at 1)
    scale: pick("PROMO_SCALE", env.PROMO_SCALE, PROMO_CHOICES.scale, res === 1080 ? 1 : 0.5),
    fps: pick("PROMO_FPS", env.PROMO_FPS, PROMO_CHOICES.fps, 24),
    flare: pick("PROMO_FLARE", env.PROMO_FLARE, PROMO_CHOICES.flare, false) ? PROMO_FLARE_ON : 0,
    profile,
  };
}

/** A film test's time limit: its budget at ratio 1 × the canvas's pixels (ratio²) — a final render at ratio 2 draws 4× the pixels
 *  of a test run (PV5, 4 Dec 2026: the 2 h limits would have cut the finals). */
export function promoTimeout(ms: number, env: Record<string, string | undefined> = process.env): number {
  const r = promoRender(env).pixelRatio;
  return Math.round(ms * Math.max(1, r * r));
}

/** The settings in a few words (the scenario's banner, the dashboard's run titles, cuts.json) — at the real profile (RM12), the machine
 *  named when known (`machine`: its class's label, `__bh.machine().class.label`). */
export function promoLabel(r: PromoRender, fps?: number, machine?: string | null): string {
  const rate =
    r.fps === "game" ? (r.profile ? "la cadence du jeu, plan par plan" : `${fps ? `${fps} i/s` : "?"} (le jeu)`) : `${r.fps} i/s`;
  const pct = (x: number) => `${Math.round(x * 1000) / 10} %`;
  if (r.profile)
    return [
      `${r.height}p SDR`,
      rate,
      `profil réel${machine ? ` de ${machine}` : machine === null ? " (machine inconnue : budget seul)" : ""}`,
      `reflets ${r.flare > 0 ? r.flare : "non"}`,
    ].join(" · ");
  return [
    `${r.height}p ${r.hdr ? "HDR10" : "SDR"}`,
    rate,
    `ratio ${r.pixelRatio}`,
    `sous-éch. ${r.subsampling === "auto" ? "auto" : `${r.subsampling}×`}`,
    `ombrage ${r.shading}`,
    `raster ${pct(r.scale)}`,
    `reflets ${r.flare > 0 ? r.flare : "non"}`,
  ].join(" · ");
}

/** The film's folder: E2E_SHOTS (a dashboard run's own, here) or remote-results/promo-<name> (a job's own copy on the mini). */
export function promoDir(name: string, env: Record<string, string | undefined> = process.env): string {
  return env.E2E_SHOTS ?? `remote-results/promo-${name}`;
}

/** The environment's values checked one by one (the dashboard's server: only these names, only these values; the rest refused). */
export function promoEnvChecked(env: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) {
    if (!(PROMO_ENV as readonly string[]).includes(k)) continue;
    if (k === "PROMO_S") {
      const s = Number(v);
      if (!Number.isFinite(s) || s < 1 || s > 120) throw new Error(`PROMO_S=${v}: 1 to 120 s`);
    } else if (k === "PROMO_WAIT" || k === "PROMO_FULL") {
      if (v !== "0" && v !== "1") throw new Error(`${k}=${v}: 0 or 1`);
    }
    out[k] = v;
  }
  // (the settings' own values: promoRender throws on one not offered)
  promoRender(out);
  return out;
}

/** What a film's kernels and data were, read from its cuts.json (Director.stop): the kernels compiled, the frames held while one
 *  compiled (Director.frame, compileWaits), the frames whose data wait gave up and what they still lacked — Sam, 3 Dec 2026, « s'assurer
 *  que tout compile, toutes les données ». `line` is said in the film's log; `failed` lists the kernels that did not compile (a film
 *  expects it empty). */
export function promoKernels(cuts: {
  compiles?: { count: number; compiles: { pipeline: string; ok: boolean }[] } | null;
  compileWaits?: { frame: number; s: number; what: string[] }[];
  dataWaits?: { frame: number; gaveUp: boolean; why?: string[] }[];
}): { line: string; failed: string[]; gaveUp: number } {
  const held = cuts.compileWaits ?? [];
  const short = (cuts.dataWaits ?? []).filter((w) => w.gaveUp);
  const failed = (cuts.compiles?.compiles ?? []).filter((c) => !c.ok).map((c) => c.pipeline);
  const line =
    `  kernels: ${cuts.compiles?.count ?? "?"} compiled, ${held.length} frames held for them (${held.reduce((a, w) => a + w.s, 0).toFixed(1)} s); ` +
    `data given up on before ${short.length} frames${short.length ? ` — first: ${(short[0]!.why ?? []).join("; ")}` : ""}`;
  return { line, failed, gaveUp: short.length };
}

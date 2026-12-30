// The weather on the flight's chart (docs/PLAN-CARTES-AAA.md C6): the rain as a radar shows it (the drawn weather), or the day's clouds as the
// satellites saw them (the real one); the wind in a forecaster's barbs; each airfield's flight category, its visibility and its ceiling.
// The same model as the sky's (weather.ts): what the chart shows is what one flies into.

import { tr } from "../../i18n";
import type { Settings } from "../../settings";
import {
  ceilingOf,
  coverWord,
  flightCategory,
  rainIntensity,
  type WeatherState,
  weatherAt,
  weatherFields,
  windFromAt,
} from "../../weather";
import type { Airfield } from "../../world/runways";
import { FONT } from "../hudkit";
import type { Units } from "../unitsys";
import { radarColour } from "../weather-map";
import type { ChartGround, Placer } from "./ground";
import type { ChartView } from "./view";

export interface ChartWeatherSource {
  /** the scene's day [days past J2000] */
  days(): number;
  /** the real weather when it is flown: at the craft, at a place (null: not in yet), the day's clouds */
  real(): WeatherState | null;
  at(lat: number, lon: number): WeatherState | null;
  mosaic(): { img: ImageBitmap; date: string; layer: string } | null;
}

export const CATEGORY_COLOUR = { VFR: "#5fe08a", MVFR: "#6cb6ff", IFR: "#ff6a5a", LIFR: "#ff6ae0" } as const;
/** the places the real weather is asked of at most at a time: a chart's airfields, not a survey of the world */
const ASKED = 14;
const N = 32;

/** A wind barb's strokes for a speed [kt], as a forecaster draws them: a flag 50, a long stroke 10, a short one 5. */
export function barb(kt: number): { flags: number; long: number; short: number } {
  const v = Math.round(kt / 5) * 5;
  const flags = Math.floor(v / 50);
  const long = Math.floor((v - flags * 50) / 10);
  return { flags, long, short: (v - flags * 50 - long * 10) / 5 };
}

export class ChartWeather {
  /** the last airfields judged (the tests, the legend) */
  judged: { code: string; category: keyof typeof CATEGORY_COLOUR }[] = [];
  private skins = new Map<string, HTMLCanvasElement>();
  private skinDay = "";
  private budget = 0;

  constructor(
    private s: Settings,
    private src: ChartWeatherSource,
  ) {}

  private get live() {
    return this.s.weather === "real";
  }
  /** The weather at a place, as the game flies it there. */
  at(lat: number, lon: number): WeatherState {
    return (this.live ? this.src.at(lat, lon) : null) ?? weatherAt(this.s, { body: "earth", lat, lon }, this.src.days(), this.src.real());
  }

  /** Before the ground is drawn: its tiles' cloth — the rain's or the clouds'. */
  dress(g: ChartGround) {
    this.budget = 3;
    const m = this.live ? this.src.mosaic() : null;
    const day = this.live ? `m${m?.date ?? ""}` : `${this.s.weather}${Math.floor(this.src.days())}`;
    if (day !== this.skinDay) {
      this.skinDay = day;
      this.skins.clear();
    }
    if (this.live ? !m : this.s.weather !== "random") {
      g.skin = null;
      return;
    }
    g.skin = (z, x, y) => {
      const k = `${z}/${x}/${y}`;
      let c = this.skins.get(k);
      if (c) return c;
      if (this.budget-- <= 0) {
        g.onLoad();
        return null;
      }
      c = m ? clouds(m.img, z, x, y) : rain(this.src.days(), z, x, y);
      this.skins.set(k, c);
      if (this.skins.size > 260) this.skins.delete(this.skins.keys().next().value!);
      return c;
    };
  }

  /** Over the ground: the wind's barbs. */
  wind(c: CanvasRenderingContext2D, V: ChartView, put: Placer, day: boolean) {
    // (the real one is known at the airfields alone: written there, not invented between them)
    if (this.live) return;
    const gap = Math.max(86, Math.min(V.w, V.h) / 7);
    c.save();
    c.lineCap = "round";
    for (let y = gap * 0.6; y < V.h; y += gap)
      for (let x = gap * 0.6; x < V.w; x += gap) {
        if (!put.free(x - 13, y - 13, x + 13, y + 13)) continue;
        const [lat, lon] = V.unproject(x, y);
        const w = this.at(lat, lon);
        drawBarb(c, x, y, w.wind.u10 * 1.943844, windFromAt(w, { lat, lon }, this.src.days()) * (Math.PI / 180) + V.rot, day);
      }
    c.restore();
  }

  /** The airfields drawn: each its category's ring, its figures where there is room. */
  fields(c: CanvasRenderingContext2D, hits: readonly { f: Airfield; x: number; y: number }[], put: Placer, U: Units, wide: boolean) {
    const big = { large: 0, medium: 1, small: 2, seaplane: 3, heliport: 4 } as Record<string, number>;
    const L = [...hits].sort((a, b) => big[a.f.kind]! - big[b.f.kind]!).slice(0, this.live ? ASKED : 60);
    this.judged = [];
    for (const { f, x, y } of L) {
      if (f.kind === "heliport") continue;
      if (this.live && !this.src.at(f.lat, f.lon)) continue;
      const w = this.at(f.lat, f.lon);
      const cat = flightCategory(w);
      this.judged.push({ code: f.icao || f.ident, category: cat });
      c.beginPath();
      c.arc(x, y, 8, 0, 2 * Math.PI);
      c.strokeStyle = "rgba(3, 8, 12, 0.85)";
      c.lineWidth = 5;
      c.stroke();
      c.strokeStyle = CATEGORY_COLOUR[cat];
      c.lineWidth = 2.6;
      c.stroke();
      if (!wide) continue;
      // (what limits it: the visibility, else the ceiling; nothing when neither does)
      const ceil = ceilingOf(w);
      const low = w.visibility < 9999 ? visibility(w, U) : ceil !== null && ceil < 1500 ? U.fAlt(ceil) : "";
      const said = low ? `${cat} ${low}` : cat;
      c.font = `700 10.5px ${FONT}`;
      const tw = c.measureText(said).width;
      if (!put.put(x + 9, y + 1, x + 15 + tw, y + 15)) continue;
      c.fillStyle = "rgba(4, 10, 16, 0.82)";
      c.beginPath();
      c.roundRect(x + 9, y + 2, tw + 7, 13, 3);
      c.fill();
      c.fillStyle = CATEGORY_COLOUR[cat];
      c.textAlign = "left";
      c.textBaseline = "middle";
      c.fillText(said, x + 12.5, y + 9);
    }
  }

  /** A place's weather in words, for its card: its category, and its lines. */
  said(lat: number, lon: number, U: Units): { category: keyof typeof CATEGORY_COLOUR; lines: string[] } | null {
    if (this.live && !this.src.at(lat, lon) && !this.src.real()) return null;
    const w = this.at(lat, lon);
    const from = Math.round(windFromAt(w, { lat, lon }, this.src.days()));
    const ceil = ceilingOf(w);
    const wind = `${tr({ fr: "Vent", en: "Wind" })} ${String(from).padStart(3, "0")}° ${U.fSpd(w.wind.u10)}${w.wind.gust > 0 ? `, ${tr({ fr: "rafales", en: "gusts" })} ${U.fSpd(w.wind.u10 + w.wind.gust)}` : ""}`;
    const sky =
      ceil !== null
        ? `${tr({ fr: "Plafond", en: "Ceiling" })} ${U.fAlt(ceil)}`
        : w.layers.length
          ? w.layers.map((l) => `${coverWord(l.cover)} ${U.fAlt(l.base)}`).join(", ")
          : tr({ fr: "Ciel clair", en: "Clear sky" });
    const wet =
      w.rain >= 0.9
        ? tr({ fr: "forte pluie", en: "heavy rain" })
        : w.rain >= 0.5
          ? tr({ fr: "pluie", en: "rain" })
          : w.rain > 0
            ? tr({ fr: "bruine", en: "drizzle" })
            : "";
    return {
      category: flightCategory(w),
      lines: [wind, `${tr({ fr: "Visibilité", en: "Visibility" })} ${visibility(w, U)} · ${sky}${wet ? ` · ${wet}` : ""}`],
    };
  }

  /** What the cloth shows, for the credit line. */
  get credit() {
    const m = this.live ? this.src.mosaic() : null;
    return m ? `NASA GIBS ${m.date}` : "";
  }
}

const visibility = (w: WeatherState, U: Units) =>
  w.visibility >= 9999 ? `> ${U.fDist(10_000, 0)}` : U.fDist(w.visibility, w.visibility < 5000 ? 1 : 0);

const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
function canvas(n: number) {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  return c;
}
/** A tile's rain (the drawn weather): its intensity in the radar's colours. */
function rain(days: number, z: number, x: number, y: number) {
  const c = canvas(N);
  const g = c.getContext("2d")!;
  const im = g.createImageData(N, N);
  const n = 2 ** z;
  for (let j = 0; j < N; j++) {
    const lat = latOf((y + (j + 0.5) / N) / n);
    for (let i = 0; i < N; i++) {
      const lon = ((x + (i + 0.5) / N) / n) * 360 - 180;
      const r = rainIntensity(weatherFields("earth", lat, lon, days), lat) ** 1.4;
      if (r <= 0.04) continue;
      const [a, b, d, k] = radarColour(r);
      im.data.set([a, b, d, Math.round(k * 0.72 * 255)], 4 * (j * N + i));
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}
/** A tile's part of the day's clouds (a map in longitude and latitude, laid in strips). */
function clouds(img: ImageBitmap, z: number, x: number, y: number) {
  const S = 128;
  const c = canvas(S);
  const g = c.getContext("2d")!;
  const n = 2 ** z;
  const strips = 16;
  g.globalAlpha = 0.62;
  for (let j = 0; j < strips; j++) {
    const a = latOf((y + j / strips) / n),
      b = latOf((y + (j + 1) / strips) / n);
    g.drawImage(
      img,
      (x / n) * img.width,
      ((90 - a) / 180) * img.height,
      img.width / n,
      Math.max(0.01, ((a - b) / 180) * img.height),
      0,
      (j * S) / strips,
      S,
      S / strips + 0.5,
    );
  }
  return c;
}

/** A wind barb: its staff towards where the wind comes from, its strokes the speed; calm: a circle. */
function drawBarb(c: CanvasRenderingContext2D, x: number, y: number, kt: number, from: number, day: boolean) {
  const { flags, long, short } = barb(kt);
  c.save();
  c.translate(x, y);
  for (const pass of [0, 1]) {
    c.strokeStyle = c.fillStyle = pass
      ? day
        ? "#12394f"
        : "rgba(226, 240, 250, 0.9)"
      : day
        ? "rgba(255, 255, 255, 0.7)"
        : "rgba(3, 8, 12, 0.6)";
    c.lineWidth = pass ? 1.3 : 3.4;
    c.beginPath();
    c.arc(0, 0, 2.2, 0, 2 * Math.PI);
    c.stroke();
    if (!flags && !long && !short) continue;
    c.save();
    c.rotate(from);
    c.beginPath();
    c.moveTo(0, -2);
    c.lineTo(0, -22);
    let at = -22;
    for (let i = 0; i < flags; i++) {
      c.moveTo(0, at);
      c.lineTo(9, at + 2.5);
      c.lineTo(0, at + 5);
      at += 6;
    }
    for (let i = 0; i < long; i++) {
      c.moveTo(0, at);
      c.lineTo(9, at - 3);
      at += 3.6;
    }
    if (short) {
      if (!flags && !long) at += 3.6;
      c.moveTo(0, at);
      c.lineTo(5, at - 1.8);
    }
    c.stroke();
    c.restore();
  }
  c.restore();
}

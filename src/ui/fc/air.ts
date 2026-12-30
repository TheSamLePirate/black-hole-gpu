// The automatisms of a craft of the air, for the onboard computer's page (docs/PLAN-CARTES-AAA.md C8): what each does, whether it flies now,
// why it cannot, the figures it holds — the same calls as the keys, the wheel, the crew and TARS. An aircraft's: its holds, its
// autothrottle, the flight plan, the approach; a helicopter's: its holds, its flights by itself, its protections.

import type { CameraController } from "../../controls";
import { fleet } from "../../fleet";
import { t, tr } from "../../i18n";
import { isHeli } from "../../vessels";
import { unitsFor } from "../unitsys";
import { numField } from "./dial";
import type { Glyph } from "./instruments";

export interface AirProgram {
  id: string;
  title: string;
  help: string;
  glyph: Glyph;
  /** its key's word when it is off */
  verb: string;
  on(): boolean;
  /** why it cannot now ("": it can) */
  why(): string;
  /** pressed: engaged, or let go; what to say */
  run(): string | null | undefined;
  /** what it holds, written on its line */
  figure?(): string;
  /** its settings, made when its line opens */
  fields?(): HTMLElement[];
}

const D = Math.PI / 180;
const deg = (r: number) => ((Math.round(r / D) % 360) + 360) % 360;
const ENGAGE = () => t("ENGAGE");

export function airPrograms(c: CameraController): AirProgram[] {
  const U = unitsFor(c.s);
  const imp = U.sys === "imperial";
  const kA = U.alt(1),
    kV = U.spd(1);
  const altField = (at: number, set: (m: number) => void) =>
    numField(t("Altitude"), at * kA, imp ? "ft" : "m", imp ? 500 : 100, (v) => set(v / kA), { min: 0 }).el;
  const hdgField = (at: number, set: (d: number) => void) =>
    numField(tr({ fr: "Cap", en: "Heading" }), at, "°", 5, (v) => set(((v % 360) + 360) % 360), {}).el;
  const spdField = (at: number, set: (v: number) => void) =>
    numField(t("Speed"), at * kV, imp ? "kt" : "m/s", 5, (v) => set(v / kV), { min: 0 }).el;
  const noPlan = () =>
    c.nav.route.wps.length ? "" : tr({ fr: "Aucun plan de vol : tracez-le sur la carte", en: "No flight plan: trace one on the map" });
  if (isHeli(fleet.active)) {
    const N = () => c.heliNow();
    const P = () => N()?.ap ?? null;
    const flown = () => (N() ? "" : t("No helicopter flown"));
    const up = () => flown() || (N()!.onGround ? tr({ fr: "En vol", en: "In flight" }) : "");
    const own = (
      id: string,
      title: string,
      help: string,
      glyph: Glyph,
      verb: string,
      act: Parameters<CameraController["heliSystem"]>[0],
      o: Partial<AirProgram> = {},
    ): AirProgram => ({
      id,
      title,
      help,
      glyph,
      verb,
      on: () => false,
      why: flown,
      run: () => c.heliSystem(act),
      ...o,
    });
    return [
      own(
        "ap",
        tr({ fr: "Pilote automatique", en: "Autopilot" }),
        tr({ fr: "Tient le cap, la vitesse et l'altitude demandés", en: "Holds the heading, the speed and the altitude asked" }),
        "hold",
        ENGAGE(),
        "ap",
        {
          on: () => !!P(),
          why: up,
          figure: () => {
            const p = P();
            return p
              ? [p.alt != null ? U.fAlt(p.alt) : "", p.hdg != null ? `${Math.round(p.hdg)}°` : "", p.ias != null ? U.fSpd(p.ias) : ""]
                  .filter(Boolean)
                  .join(" · ")
              : "";
          },
          fields: () => {
            const n = N();
            const p = P();
            if (!n) return [];
            const g = c.geoNow();
            return [
              altField(p?.alt ?? g?.alt ?? n.h, (alt) => void c.heliAp({ alt })),
              hdgField(Math.round(p?.hdg ?? n.heading), (hdg) => void c.heliAp({ hdg })),
              spdField(p?.ias ?? n.air, (ias) => void c.heliAp({ ias })),
            ];
          },
        },
      ),
      own(
        "plan",
        tr({ fr: "Suivre le plan de vol", en: "Fly the flight plan" }),
        tr({
          fr: "Va de point en point au-dessus du relief et se pose au dernier",
          en: "Goes from point to point over the relief and lands at the last",
        }),
        "mission",
        ENGAGE(),
        "plan",
        {
          on: () => !!N()?.go,
          why: () => flown() || noPlan(),
          run: () => c.heliSystem(N()?.go ? "recover" : "plan"),
        },
      ),
      own(
        "takeoff",
        tr({ fr: "Décoller", en: "Take off" }),
        tr({ fr: "Monte à la verticale et tient le stationnaire", en: "Climbs straight up and holds a hover" }),
        "launch",
        ENGAGE(),
        "takeoff",
        {
          why: () => flown() || (N()!.onGround ? "" : tr({ fr: "Déjà en vol", en: "Already flying" })),
        },
      ),
      own(
        "land",
        tr({ fr: "Se poser ici", en: "Land here" }),
        tr({ fr: "Descend et se pose sous lui, s'il y a la place", en: "Comes down and lands under itself, if there is room" }),
        "land",
        ENGAGE(),
        "land",
        { why: up },
      ),
      own(
        "home",
        tr({ fr: "Rentrer", en: "Go home" }),
        tr({ fr: "Retourne se poser d'où il est parti", en: "Goes back to land where it took off" }),
        "target",
        ENGAGE(),
        "home",
      ),
      own(
        "recover",
        tr({ fr: "Stabiliser", en: "Steady" }),
        tr({ fr: "Remet à plat et arrête tout mouvement", en: "Levels and stops every movement" }),
        "hold",
        ENGAGE(),
        "recover",
        { why: up },
      ),
      own(
        "guard",
        tr({ fr: "Protections", en: "Protections" }),
        tr({ fr: "Évite le relief et tient dans ses limites", en: "Avoids the relief and keeps within its limits" }),
        "hold",
        ENGAGE(),
        "guard",
        {
          on: () => !!N()?.guard,
        },
      ),
    ];
  }
  const a320 = fleet.active === "a320";
  const F = () => c.a320Fmgc;
  const m = () => c.jetModes;
  const air = () => (c.jetFigures() && !c.rolling ? "" : t("The autopilot's holds: in the air"));
  const apOn = () => (a320 ? !!F()?.ap : m().alt !== null || m().hdg !== null);
  const thrOn = () => (a320 ? !!F()?.athr : m().spd !== null);
  const alt = () => (a320 ? (F()?.alt ?? 0) * 0.3048 : (m().alt ?? c.geoNow()?.alt ?? 0));
  const hdg = () => (a320 ? (F()?.hdg ?? 0) : deg(m().hdg ?? c.jetFigures()?.hdg ?? 0));
  const spd = () => (a320 ? (F()?.spd ?? 0) * 0.514444 : (m().spd ?? c.jetFigures()?.V ?? 0));
  const ils = () => !!c.ilsRun || !!c.a320App;
  return [
    {
      id: "ap",
      title: tr({ fr: "Altitude et cap", en: "Altitude and heading" }),
      help: tr({
        fr: "Le pilote automatique tient les deux ; réglez-les ici, il s'y rend",
        en: "The autopilot holds both; set them here, it goes there",
      }),
      glyph: "hold",
      verb: ENGAGE(),
      on: apOn,
      why: air,
      run: () => c.jetToggle("ap"),
      figure: () => (apOn() ? `${U.fAlt(alt())} · ${String(hdg()).padStart(3, "0")}°` : ""),
      fields: () => [
        altField(alt(), (v) => void (a320 ? c.a320FcuSet({ alt: v }) : apOn() && (m().alt = v))),
        hdgField(hdg(), (v) => void (a320 ? c.a320FcuSet({ hdg: v * D }) : apOn() && (m().hdg = v * D))),
      ],
    },
    {
      id: "athr",
      title: tr({ fr: "Autopoussée", en: "Autothrottle" }),
      help: tr({ fr: "Règle la poussée pour tenir la vitesse", en: "Sets the thrust to hold the speed" }),
      glyph: "circ",
      verb: ENGAGE(),
      on: thrOn,
      why: air,
      run: () => c.jetToggle("athr"),
      figure: () => (thrOn() && spd() > 0 ? U.fSpd(spd()) : ""),
      fields: () => [spdField(spd(), (v) => void (a320 ? c.a320FcuSet({ spd: v }) : thrOn() && (m().spd = v)))],
    },
    {
      id: "nav",
      title: tr({ fr: "Suivre le plan de vol", en: "Fly the flight plan" }),
      help: tr({
        fr: "Passe chaque point à sa hauteur et à sa vitesse, et prépare la descente",
        en: "Passes each point at its height and speed, and prepares the descent",
      }),
      glyph: "mission",
      verb: ENGAGE(),
      on: () => c.nav.on.l || c.nav.on.v,
      why: () => noPlan() || air(),
      run: () => c.navToggle(),
      figure: () => {
        const i = c.nav.last.l?.active ?? -1;
        return c.nav.on.l ? (c.nav.route.wps[i]?.name ?? "") : "";
      },
    },
    {
      id: "ils",
      title: tr({ fr: "Approche et atterrissage", en: "Approach and landing" }),
      help: tr({
        fr: "Choisit la piste la plus proche et la meilleure approche, rejoint l'axe et se pose",
        en: "Picks the nearest runway and its best approach, joins the axis and lands",
      }),
      glyph: "land",
      verb: ENGAGE(),
      on: ils,
      why: air,
      run: () => (ils() ? (c.ilsOff(), tr({ fr: "Approche abandonnée", en: "Approach let go" })) : c.ilsStart()),
    },
  ];
}

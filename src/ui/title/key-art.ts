// By plane's lists and the airports offered, each where it is flown (docs/PLAN-AVANT-JEU-AAA.md): the pictures the game made there
// (scripts/title-keyart.ts, scripts/build-title-keyart.py; on GitHub Pages, from the game's server: ui/title/far.ts). An entry without a picture of its own takes the way to play's.

import ec130 from "../../../assets/title/plane-ec130.webp";
import h145 from "../../../assets/title/plane-h145.webp";
import atAjaccio from "../../../assets/far/far-at-ajaccio.webp";
import atAlps from "../../../assets/far/far-at-alps.webp";
import atCarrier from "../../../assets/far/far-at-carrier.webp";
import atCarrierNight from "../../../assets/far/far-at-carrier-night.webp";
import atConvoy from "../../../assets/far/far-at-convoy.webp";
import atCorsica from "../../../assets/far/far-at-corsica.webp";
import atCuers from "../../../assets/far/far-at-cuers.webp";
import atEdwards from "../../../assets/far/far-at-edwards.webp";
import atEdwardsRunway from "../../../assets/far/far-at-edwards-runway.webp";
import atHyeres from "../../../assets/far/far-at-hyeres.webp";
import atIrwin from "../../../assets/far/far-at-irwin.webp";
import atLion from "../../../assets/far/far-at-lion.webp";
import atMachLoop from "../../../assets/far/far-at-mach-loop.webp";
import atPanamint from "../../../assets/far/far-at-panamint.webp";
import atRainbow from "../../../assets/far/far-at-rainbow.webp";
import atRiviera from "../../../assets/far/far-at-riviera.webp";
import atRogers from "../../../assets/far/far-at-rogers.webp";
import atSalon from "../../../assets/far/far-at-salon.webp";
import atSea from "../../../assets/far/far-at-sea.webp";
import atSky from "../../../assets/far/far-at-sky.webp";
import EDDF from "../../../assets/far/far-field-EDDF.webp";
import EGLL from "../../../assets/far/far-field-EGLL.webp";
import EHAM from "../../../assets/far/far-field-EHAM.webp";
import ELLX from "../../../assets/far/far-field-ELLX.webp";
import KATL from "../../../assets/far/far-field-KATL.webp";
import KJFK from "../../../assets/far/far-field-KJFK.webp";
import KLAX from "../../../assets/far/far-field-KLAX.webp";
import KSFO from "../../../assets/far/far-field-KSFO.webp";
import LFPG from "../../../assets/far/far-field-LFPG.webp";
import OMDB from "../../../assets/far/far-field-OMDB.webp";
import RJTT from "../../../assets/far/far-field-RJTT.webp";
import VHHH from "../../../assets/far/far-field-VHHH.webp";
import YSSY from "../../../assets/far/far-field-YSSY.webp";

/** the airports offered, an A320 on the runway */
export const AIRPORT_ART: Record<string, string> = {
  EDDF,
  EGLL,
  EHAM,
  ELLX,
  KATL,
  KJFK,
  KLAX,
  KSFO,
  LFPG,
  OMDB,
  RJTT,
  VHHH,
  YSSY,
};

/** By plane's entries (their ids: ui/title/plane.ts), where each is flown */
const PLANE_ART: Record<string, string> = {
  "mission:renegade": atAlps,
  "mission:corsica-strike": atCorsica,
  "mission:ajaccio-escort": atAjaccio,
  "mission:vip-escort": atRiviera,
  "mission:red-air": atHyeres,
  "mission:antiship": atSea,
  "mission:qual-day": atCarrier,
  "mission:qual-night": atCarrierNight,
  "mission:qual-sea": atCarrier,
  "mission:display": atSalon,
  "mission:team-strike": atCorsica,
  "mission:team-2v2": atLion,
  "mission:carrier-defence": atCarrier,
  "mission:guerre-med": atCarrier,
  "mission:cargo-escorte": atHyeres,
  "mission:war-convoi": atConvoy,
  "mission:war-cuers": atCuers,
  "mission:war-ravito": atLion,
  "mission:war-interception": atRiviera,
  "mission:war-navale": atSea,
  "mission:war-cap": atRiviera,
  "fight:drones": atRogers,
  "fight:guns": atPanamint,
  "fight:dogfight": atHyeres,
  "fight:bvr": atLion,
  "fight:strike": atIrwin,
  "fight:war": atIrwin,
  "fight:war-airbase": atIrwin,
  "fight:alpes-convoi": atConvoy,
  "fight:cuers-base": atCuers,
  "fight:fregates": atSea,
  "lesson:first": atEdwards,
  "lesson:circuit": atEdwards,
  "lesson:landing": atEdwardsRunway,
  "lesson:ils": atEdwardsRunway,
  "lesson:case1": atCarrier,
  "lesson:formation": atSalon,
  "lesson:intercept": atLion,
  "lesson:guns": atPanamint,
  "challenge:machloop": atMachLoop,
  "challenge:rainbow": atRainbow,
  "challenge:rogers": atRogers,
  "challenge:landing": atEdwardsRunway,
  "challenge:vertical": atEdwardsRunway,
};

/** An entry's picture: its own, a figure's or a lesson of aerobatics' the open sky, a helicopter's
 *  the helicopter; null: none (the way to play's). */
export const planeArt = (id: string): string | null =>
  PLANE_ART[id] ??
  (id.startsWith("heli:") ? (/school|lesson/.test(id) ? ec130 : h145) : /^(figure|lesson|challenge):/.test(id) ? atSky : null);

// By plane's lists and the airports offered, each where it is flown (docs/PLAN-AVANT-JEU-AAA.md): the pictures the game made there
// (scripts/title-keyart.ts, scripts/build-title-keyart.py). An entry without a picture of its own takes the way to play's.

import atAjaccio from "../../../assets/title/at-ajaccio.webp";
import atAlps from "../../../assets/title/at-alps.webp";
import atCarrier from "../../../assets/title/at-carrier.webp";
import atCarrierNight from "../../../assets/title/at-carrier-night.webp";
import atConvoy from "../../../assets/title/at-convoy.webp";
import atCorsica from "../../../assets/title/at-corsica.webp";
import atCuers from "../../../assets/title/at-cuers.webp";
import atEdwards from "../../../assets/title/at-edwards.webp";
import atEdwardsRunway from "../../../assets/title/at-edwards-runway.webp";
import atHyeres from "../../../assets/title/at-hyeres.webp";
import atIrwin from "../../../assets/title/at-irwin.webp";
import atLion from "../../../assets/title/at-lion.webp";
import atMachLoop from "../../../assets/title/at-mach-loop.webp";
import atPanamint from "../../../assets/title/at-panamint.webp";
import atRainbow from "../../../assets/title/at-rainbow.webp";
import atRiviera from "../../../assets/title/at-riviera.webp";
import atRogers from "../../../assets/title/at-rogers.webp";
import atSalon from "../../../assets/title/at-salon.webp";
import atSea from "../../../assets/title/at-sea.webp";
import atSky from "../../../assets/title/at-sky.webp";
import EDDF from "../../../assets/title/field-EDDF.webp";
import EGLL from "../../../assets/title/field-EGLL.webp";
import EHAM from "../../../assets/title/field-EHAM.webp";
import ELLX from "../../../assets/title/field-ELLX.webp";
import KATL from "../../../assets/title/field-KATL.webp";
import KJFK from "../../../assets/title/field-KJFK.webp";
import KLAX from "../../../assets/title/field-KLAX.webp";
import KSFO from "../../../assets/title/field-KSFO.webp";
import LFPG from "../../../assets/title/field-LFPG.webp";
import OMDB from "../../../assets/title/field-OMDB.webp";
import RJTT from "../../../assets/title/field-RJTT.webp";
import VHHH from "../../../assets/title/field-VHHH.webp";
import YSSY from "../../../assets/title/field-YSSY.webp";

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

/** An entry's picture: its own, a figure's or a lesson of aerobatics' the open sky, null: none (the way to play's). */
export const planeArt = (id: string): string | null => PLANE_ART[id] ?? (/^(figure|lesson|challenge):/.test(id) ? atSky : null);

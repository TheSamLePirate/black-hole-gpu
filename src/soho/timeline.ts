// SOHO's mission, instant by instant: what happened, when (UTC). The visit's chronology — each to go to — and the loss's clock.
// Sources: Short & Behuncik 1996 (the departure, the corrections), ESA Bulletin 97, table 1 (the loss and the recovery), Fleck & St. Cyr
// 2014 (the instruments' ends), the CDAW catalogue, the project's roll table, JPL Horizons' header (rev. 8 Dec 2026).

import type { Text } from "../i18n";

export interface SohoEvent {
  at: string;
  kind: "flight" | "burn" | "crisis" | "science" | "comet" | "craft";
  text: Text;
}
const e = (at: string, kind: SohoEvent["kind"], fr: string, en: string): SohoEvent => ({ at, kind, text: { fr, en } });

export const SOHO_EVENTS: SohoEvent[] = [
  e(
    "1995-12-02T08:08:00Z",
    "flight",
    "Décollage de Cap Canaveral, pas 36B, Atlas IIAS AC-121",
    "Lift-off from Cape Canaveral, pad 36B, Atlas IIAS AC-121",
  ),
  e("1995-12-02T08:19:00Z", "flight", "En orbite d'attente, 175 km", "In its parking orbit, 175 km up"),
  e("1995-12-02T09:32:54Z", "burn", "Second allumage du Centaur : 118 s, 3,2 km/s", "The Centaur's second burn: 118 s, 3.2 km/s"),
  e("1995-12-02T10:10:27Z", "flight", "Séparation du Centaur", "Parted from the Centaur"),
  e("1995-12-04T00:21:00Z", "burn", "Première correction : 3,04 m/s", "First correction: 3.04 m/s"),
  e(
    "1995-12-04T02:05:00Z",
    "crisis",
    "Première mise en sauvegarde (ESR), huit heures de reprise",
    "First emergency mode (ESR), eight hours to recover",
  ),
  e("1995-12-04T18:00:00Z", "burn", "Première correction, suite : 1,88 m/s", "First correction, continued: 1.88 m/s"),
  e("1996-01-05T00:45:00Z", "burn", "Deuxième correction, trois poussées : 26,4 m/s", "Second correction, three burns: 26.4 m/s"),
  e("1996-01-15T20:51:00Z", "science", "Premières images d'EIT", "EIT's first images"),
  e("1996-02-14T16:28:00Z", "burn", "Insertion sur l'orbite de halo : 2,84 m/s", "Halo orbit insertion: 2.84 m/s"),
  e("1996-03-20T00:00:00Z", "burn", "Ajustement du halo : 0,89 m/s", "Halo trim: 0.89 m/s"),
  e("1996-05-02T00:00:00Z", "science", "Début des opérations scientifiques", "Science operations begin"),
  e(
    "1997-01-06T17:34:00Z",
    "science",
    "Première éruption suivie du Soleil à la Terre",
    "First eruption followed from the Sun to the Earth",
  ),
  e(
    "1998-06-24T23:10:00Z",
    "crisis",
    "ESR-5 : un seuil du gyroscope B vingt fois trop bas",
    "ESR-5: gyroscope B's threshold twenty times too low",
  ),
  e(
    "1998-06-25T02:35:00Z",
    "crisis",
    "ESR-6 : le gyroscope A, éteint, trompe la sonde",
    "ESR-6: gyroscope A, switched off, misleads the probe",
  ),
  e("1998-06-25T04:38:00Z", "crisis", "ESR-7 : 7°/s, l'attitude est perdue", "ESR-7: 7°/s, attitude lost"),
  e("1998-06-25T04:43:00Z", "crisis", "Plus de télémétrie", "No more telemetry"),
  e("1998-07-23T10:00:00Z", "crisis", "Retrouvée au radar : Arecibo et Goldstone", "Found by radar: Arecibo and Goldstone"),
  e("1998-08-03T22:51:00Z", "crisis", "Première porteuse radio, 2 244,945 MHz", "First radio carrier, 2,244.945 MHz"),
  e("1998-08-08T23:14:00Z", "crisis", "Sept trames de télémétrie", "Seven frames of telemetry"),
  e("1998-08-12T23:39:00Z", "crisis", "Le réservoir d'hydrazine commence à dégeler", "The hydrazine tank begins to thaw"),
  e("1998-08-28T23:02:00Z", "crisis", "Le réservoir est dégelé", "The tank has thawed"),
  e("1998-09-16T05:45:00Z", "crisis", "Début de la reprise d'attitude", "Attitude recovery begins"),
  e("1998-09-16T18:33:00Z", "crisis", "SOHO retrouve le Soleil", "SOHO finds the Sun again"),
  e("1998-09-25T19:52:00Z", "crisis", "Retour au mode normal", "Back in normal mode"),
  e("1998-12-21T00:00:00Z", "crisis", "Le dernier gyroscope tombe en panne", "The last gyroscope fails"),
  e(
    "1999-02-01T00:00:00Z",
    "craft",
    "Premier satellite stabilisé trois axes à voler sans gyroscope",
    "First three-axis spacecraft to fly without a gyroscope",
  ),
  e("2003-05-04T00:00:00Z", "craft", "L'antenne à grand gain se bloque", "The high-gain antenna jams"),
  e("2003-07-08T13:00:00Z", "craft", "Premier retournement de 180°", "First 180° roll"),
  e("2003-10-28T11:10:00Z", "science", "La grande éruption d'Halloween : 2 459 km/s", "The great Halloween eruption: 2,459 km/s"),
  e("2003-11-04T19:54:00Z", "science", "La plus forte éruption X jamais mesurée", "The strongest X-ray flare ever measured"),
  e("2005-08-05T00:00:00Z", "comet", "Millième comète", "Thousandth comet"),
  e("2007-01-13T12:00:00Z", "comet", "McNaught dans le champ de LASCO", "McNaught in LASCO's field"),
  e("2010-10-29T20:20:00Z", "craft", "Le haut de la sonde suit désormais l'écliptique", "The probe's upright now follows the ecliptic"),
  e("2010-12-26T00:00:00Z", "comet", "Deux millième comète", "Two thousandth comet"),
  e("2011-04-12T23:22:00Z", "craft", "MDI cesse d'observer", "MDI stops observing"),
  e("2013-01-23T00:00:00Z", "craft", "UVCS s'arrête", "UVCS ends"),
  e("2013-11-28T18:40:00Z", "comet", "ISON frôle le Soleil et se défait", "ISON grazes the Sun and falls apart"),
  e("2014-08-08T00:00:00Z", "craft", "SUMER est mis en sommeil", "SUMER is put to sleep"),
  e("2014-09-05T00:00:00Z", "craft", "CDS est mis en sommeil", "CDS is put to sleep"),
  e("2015-09-13T00:00:00Z", "comet", "Trois millième comète", "Three thousandth comet"),
  e("2020-09-15T00:00:00Z", "comet", "Quatre millième comète", "Four thousandth comet"),
  e("2024-03-25T00:00:00Z", "comet", "Cinq millième comète", "Five thousandth comet"),
  e("2025-12-02T08:08:00Z", "craft", "Trente ans dans l'espace", "Thirty years in space"),
];
/** The event a date has last passed (−1: none yet) */
export function eventAt(ms: number): number {
  let k = -1;
  for (let i = 0; i < SOHO_EVENTS.length; i++) if (Date.parse(SOHO_EVENTS[i]!.at) <= ms) k = i;
  return k;
}

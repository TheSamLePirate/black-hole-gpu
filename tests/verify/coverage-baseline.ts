// The guidance machine's edges no exploration walks yet (docs/PLAN-VERIFICATION-REELLE.md, lot V11) — the holes of its coverage
// by tests/verify/flight-explore.test.ts at depth 2, every world (8 Dec 2026, M1 Max: 518 of 691 edges walked — 733 before the war autopilot's direct landing on its order, never taken,
// was taken out of the machine: it lands at its next step; 9 Dec 2026, V10 lot 4: 517 of 690 — the war autopilot from a figure
// taken out too, the figure an activity that ends the mission it needs; 9 Dec 2026, V11 lot 2: 523 of 690 — the runway worlds in
// the plane's flight law, a world just off the ground on the automatic take-off — climb-B —, the air orders refused on the roll by
// the arbiter; « f35:icpt --end--> f35:idle » back among the holes: only the runway world under a rocket's law, a state the game
// never reaches for an aircraft, walked it; then 523 of 640 — the machine narrowed to the code: from an air-only automation, the
// runway's run and the deck take-off only refused, the six orders refused only off the air never refused). A ratchet: a hole
// walked must leave this list (else the test fails), an edge walked before and lost fails too. Generated from the test's own
// listing, grouped by event; why each family is a hole is in the plan (§5 quindecies).
export const GUIDANCE_HOLES: readonly string[] = [
  // end (17)
  "f35:icpt --end--> f35:idle",
  "a320:ils --end--> a320:idle",
  "f35:aar --end--> f35:idle",
  "f35:aero --end--> f35:idle",
  "f35:break --end--> f35:idle",
  "f35:cat --end--> f35:idle",
  "f35:deck --end--> f35:idle",
  "f35:hold --end--> f35:idle",
  "f35:ils --end--> f35:idle",
  "f35:orbit --end--> f35:idle",
  "f35:recover --end--> f35:idle",
  "f35:rwy --end--> f35:idle",
  "f35:sto --end--> f35:idle",
  "f35:trap --end--> f35:idle",
  "f35:warAuto --end--> f35:deck",
  "f35:warAuto --end--> f35:idle",
  "f35:warAuto --end--> f35:trap",
  // take:aar (4)
  "f35:aar --take:aar--> f35:idle",
  "f35:cat --take:aar--> f35:aar",
  "f35:form --take:aar--> f35:form",
  "f35:ils --take:aar--> f35:ils",

  "f35:sto --take:aar--> f35:aar",
  "f35:trap --take:aar--> f35:trap",
  "f35:warAuto --take:aar--> f35:warAuto",
  // take:rwy (7)
  "f35:cat --take:rwy--> f35:cat",
  "f35:form --take:rwy--> f35:rwy",
  "f35:ils --take:rwy--> f35:rwy",
  "f35:rwy --take:rwy--> f35:rwy",
  "f35:sto --take:rwy--> f35:sto",
  "f35:trap --take:rwy--> f35:rwy",
  "f35:warAuto --take:rwy--> f35:rwy",
  // other (13)
  "a320:form --other--> a320:idle",
  "a320:ils --other--> a320:idle",
  "f35:aar --other--> f35:idle",
  "f35:aero --other--> f35:idle",
  "f35:cat --other--> f35:idle",
  "f35:deck --other--> f35:idle",
  "f35:ils --other--> f35:idle",
  "f35:orbit --other--> f35:idle",
  "f35:recover --other--> f35:idle",
  "f35:rwy --other--> f35:idle",
  "f35:sto --other--> f35:idle",
  "f35:trap --other--> f35:idle",
  "f35:warAuto --other--> f35:idle",
  // take:aero (3)
  "f35:cat --take:aero--> f35:aero",
  "f35:form --take:aero--> f35:form",
  "f35:ils --take:aero--> f35:ils",

  "f35:sto --take:aero--> f35:aero",
  "f35:trap --take:aero--> f35:trap",
  "f35:warAuto --take:aero--> f35:warAuto",
  // take:break (3)
  "f35:cat --take:break--> f35:break",
  "f35:form --take:break--> f35:form",
  "f35:ils --take:break--> f35:ils",

  "f35:sto --take:break--> f35:break",
  "f35:trap --take:break--> f35:trap",
  "f35:warAuto --take:break--> f35:warAuto",
  // take:hold (3)
  "f35:cat --take:hold--> f35:hold",
  "f35:form --take:hold--> f35:form",
  "f35:ils --take:hold--> f35:ils",

  "f35:sto --take:hold--> f35:hold",
  "f35:trap --take:hold--> f35:trap",
  "f35:warAuto --take:hold--> f35:warAuto",
  // take:orbit (3)
  "f35:cat --take:orbit--> f35:orbit",
  "f35:form --take:orbit--> f35:form",
  "f35:ils --take:orbit--> f35:ils",

  "f35:sto --take:orbit--> f35:orbit",
  "f35:trap --take:orbit--> f35:trap",
  "f35:warAuto --take:orbit--> f35:warAuto",
  // take:recover (3)
  "f35:cat --take:recover--> f35:recover",
  "f35:form --take:recover--> f35:form",
  "f35:ils --take:recover--> f35:ils",

  "f35:sto --take:recover--> f35:recover",
  "f35:trap --take:recover--> f35:trap",
  "f35:warAuto --take:recover--> f35:warAuto",
  // take:sto (6)
  "f35:cat --take:sto--> f35:sto",
  "f35:form --take:sto--> f35:sto",
  "f35:ils --take:sto--> f35:sto",
  "f35:trap --take:sto--> f35:sto",
  "f35:trap --take:sto--> f35:trap",
  "f35:warAuto --take:sto--> f35:sto",
  // take:warAuto (7)
  "f35:cat --take:warAuto--> f35:warAuto",
  "f35:deck --take:warAuto--> f35:warAuto",
  "f35:icpt --take:warAuto--> f35:warAuto",
  "f35:rwy --take:warAuto--> f35:warAuto",
  "f35:sto --take:warAuto--> f35:warAuto",
  "f35:trap --take:warAuto--> f35:warAuto",
  "f35:warAuto --take:warAuto--> f35:warAuto",
  // take:ils (3)
  "a320:form --take:ils--> a320:form",
  "f35:cat --take:ils--> f35:ils",
  "f35:deck --take:ils--> f35:ils",

  "f35:sto --take:ils--> f35:ils",
  "f35:trap --take:ils--> f35:ils",
  "f35:warAuto --take:ils--> f35:warAuto",
  // take:deck (6)
  "f35:cat --take:deck--> f35:cat",
  "f35:cat --take:deck--> f35:deck",
  "f35:ils --take:deck--> f35:deck",
  "f35:sto --take:deck--> f35:sto",
  "f35:trap --take:deck--> f35:deck",
  "f35:warAuto --take:deck--> f35:deck",
  // take:trap (6)
  "f35:cat --take:trap--> f35:cat",
  "f35:deck --take:trap--> f35:trap",
  "f35:ils --take:trap--> f35:trap",
  "f35:rwy --take:trap--> f35:trap",
  "f35:sto --take:trap--> f35:trap",
  "f35:warAuto --take:trap--> f35:trap",
  // take:cat (6)
  "f35:deck --take:cat--> f35:cat",
  "f35:ils --take:cat--> f35:cat",
  "f35:rwy --take:cat--> f35:cat",
  "f35:sto --take:cat--> f35:cat",
  "f35:trap --take:cat--> f35:trap",
  "f35:warAuto --take:cat--> f35:cat",
  // take:icpt (3)
  "f35:cat --take:icpt--> f35:icpt",
  "f35:sto --take:icpt--> f35:icpt",
  "f35:warAuto --take:icpt--> f35:icpt",
  // take:form (2)
  "f35:cat --take:form--> f35:form",
  "f35:sto --take:form--> f35:form",
  // switch:a320 (1)
  "ejected --switch:a320--> a320:idle",
];

// The guidance machine's edges no exploration walks yet (docs/PLAN-VERIFICATION-REELLE.md, lot V11) — the holes of its coverage
// by tests/verify/flight-explore.test.ts at depth 2, every world (8 Dec 2026, M1 Max: 518 of 691 edges walked — 733 before the war autopilot's direct landing on its order, never taken,
// was taken out of the machine: it lands at its next step; 9 Dec 2026, V10 lot 4: 517 of 690 — the war autopilot from a figure
// taken out too, the figure an activity that ends the mission it needs; 9 Dec 2026, V11 lot 2: 523 of 690 — the runway worlds in
// the plane's flight law, a world just off the ground on the automatic take-off — climb-B —, the air orders refused on the roll by
// the arbiter; « f35:icpt --end--> f35:idle » back among the holes: only the runway world under a rocket's law, a state the game
// never reaches for an aircraft, walked it; then 523 of 640 — the machine narrowed to the code: from an air-only automation, the
// runway's run and the deck take-off only refused, the six orders refused only off the air never refused; V11 lot 3: 534 of 640 —
// the automations flown to their end, END_RUNS: break, recovery, figures, refuelling (auto), ILS of both crafts on Edwards'
// ground, take-off run, catapult, deck take-off, wires, deck landing; V11 lot 4: 542 of 627 — the machine knows the F-35 versions and
// that the runway's run is never at sea; PROBES from part-way states: the catapult on its shuttle and off the bow, the deck take-off
// on and off the deck, the wires caught, the deck landing; eight refusals walked only through the defects then fixed — the wires
// and the deck landing taken on a deck, the runway's run taken on one — back among the holes). A ratchet: a hole
// walked must leave this list (else the test fails), an edge walked before and lost fails too. Generated from the test's own
// listing, grouped by event; why each family is a hole is in the plan (§5 quindecies).
export const GUIDANCE_HOLES: readonly string[] = [
  // end (6)
  "f35:icpt --end--> f35:idle",
  "f35:hold --end--> f35:idle",
  "f35:orbit --end--> f35:idle",
  "f35:warAuto --end--> f35:deck",
  "f35:warAuto --end--> f35:idle",
  "f35:warAuto --end--> f35:trap",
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
  // switch:a320 (1)
  "ejected --switch:a320--> a320:idle",
  // take:aar (6)
  "f35:aar --take:aar--> f35:idle",
  "f35:form --take:aar--> f35:form",
  "f35:ils --take:aar--> f35:ils",
  "f35:trap --take:aar--> f35:trap",
  "f35:warAuto --take:aar--> f35:warAuto",
  "f35:deck --take:aar--> f35:deck",
  // take:aero (5)
  "f35:form --take:aero--> f35:form",
  "f35:ils --take:aero--> f35:ils",
  "f35:trap --take:aero--> f35:trap",
  "f35:warAuto --take:aero--> f35:warAuto",
  "f35:deck --take:aero--> f35:deck",
  // take:break (5)
  "f35:form --take:break--> f35:form",
  "f35:ils --take:break--> f35:ils",
  "f35:trap --take:break--> f35:trap",
  "f35:warAuto --take:break--> f35:warAuto",
  "f35:deck --take:break--> f35:deck",
  // take:cat (4)
  "f35:ils --take:cat--> f35:cat",
  "f35:rwy --take:cat--> f35:cat",
  "f35:trap --take:cat--> f35:trap",
  "f35:warAuto --take:cat--> f35:cat",
  // take:deck (3)
  "f35:ils --take:deck--> f35:deck",
  "f35:warAuto --take:deck--> f35:deck",
  "f35:rwy --take:deck--> f35:deck",
  // take:hold (5)
  "f35:form --take:hold--> f35:form",
  "f35:ils --take:hold--> f35:ils",
  "f35:trap --take:hold--> f35:trap",
  "f35:warAuto --take:hold--> f35:warAuto",
  "f35:deck --take:hold--> f35:deck",
  // take:icpt (2)
  "f35:sto --take:icpt--> f35:icpt",
  "f35:warAuto --take:icpt--> f35:icpt",
  // take:ils (6)
  "a320:form --take:ils--> a320:form",
  "f35:cat --take:ils--> f35:ils",
  "f35:deck --take:ils--> f35:ils",
  "f35:sto --take:ils--> f35:ils",
  "f35:trap --take:ils--> f35:ils",
  "f35:warAuto --take:ils--> f35:warAuto",
  // take:orbit (5)
  "f35:form --take:orbit--> f35:form",
  "f35:ils --take:orbit--> f35:ils",
  "f35:trap --take:orbit--> f35:trap",
  "f35:warAuto --take:orbit--> f35:warAuto",
  "f35:deck --take:orbit--> f35:deck",
  // take:recover (5)
  "f35:form --take:recover--> f35:form",
  "f35:ils --take:recover--> f35:ils",
  "f35:trap --take:recover--> f35:trap",
  "f35:warAuto --take:recover--> f35:warAuto",
  "f35:deck --take:recover--> f35:deck",
  // take:rwy (4)
  "f35:form --take:rwy--> f35:rwy",
  "f35:ils --take:rwy--> f35:rwy",
  "f35:rwy --take:rwy--> f35:rwy",
  "f35:warAuto --take:rwy--> f35:rwy",
  // take:sto (5)
  "f35:form --take:sto--> f35:sto",
  "f35:ils --take:sto--> f35:sto",
  "f35:trap --take:sto--> f35:trap",
  "f35:warAuto --take:sto--> f35:sto",
  "f35:deck --take:sto--> f35:sto",
  // take:trap (3)
  "f35:ils --take:trap--> f35:trap",
  "f35:rwy --take:trap--> f35:trap",
  "f35:warAuto --take:trap--> f35:trap",
  // take:warAuto (7)
  "f35:cat --take:warAuto--> f35:warAuto",
  "f35:deck --take:warAuto--> f35:warAuto",
  "f35:icpt --take:warAuto--> f35:warAuto",
  "f35:rwy --take:warAuto--> f35:warAuto",
  "f35:sto --take:warAuto--> f35:warAuto",
  "f35:trap --take:warAuto--> f35:warAuto",
  "f35:warAuto --take:warAuto--> f35:warAuto",
];

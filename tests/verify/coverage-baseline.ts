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
// and the deck landing taken on a deck, the runway's run taken on one — back among the holes; V11 lot 5, 9 Dec 2026: 598 of
// 598, NO HOLE — the machine narrowed on four facts of the code (the autopilot's key alone lets automations go — the formation, the
// intercept, the hold, the break —, and the modes' off — the orbit, the refuelling; the war autopilot and the runway's run asked again
// always let go; the ILS never
// on a deck; the B's deck landing and the formation always in the air), probes from the ILS's rollout, the wires' arrest, the
// coast's sky — the Ford off Edwards — and the war autopilot's worlds, its ends to its zone, to the wires and to the deck, the
// intercept's target lost, the orbit and the hold taken back by the stick; two defects fixed on the way — the stick never ended
// an orbit, the war autopilot's refused landing never asked again). A ratchet: a hole
// walked must leave this list (else the test fails), an edge walked before and lost fails too. Generated from the test's own
// listing, grouped by event; why each family is a hole is in the plan (§5 quindecies).
export const GUIDANCE_HOLES: readonly string[] = [];

// The UI graph's transitions the e2e ui-walk does not walk by their real trigger (docs/PLAN-VERIFICATION-REELLE.md V11 — counted
// by tests/verify/ui-walk-coverage.test.ts from docs/progress/verification/ui-walk.json). 9 Dec 2026, M1 Max, headless: 48 of 60
// walked. The holes, by their reason:
//   - the walk's own start: the intro (a cold start; it boots into a scene), the bench (its trigger starts a GPU run), the render's
//     preview (a render must finish);
//   - not offered in its state: the GIS and the sky's events (the top bar offers them over the Earth, the scene is in space), the
//     sky's « live it » (stand on the Earth first), the time panel (its readout under the canvas in this state);
//   - not reached as the graph says: the title's « mode:plane » to the challenges (its Challenges tab shows no challenge panel),
//     the title's airport (its button opens the airport's launch screen first), and two of the F-35 wheel's entries two levels
//     down (Fleet › Fleet management…, Lessons & challenges › Views of exception: the walk looks one level down);
//   - (18 Dec 2026, PLAN-SCANNER-AAA SC0) the Tab held walked: the wheel was up while its key was down, the walk only looked after
//     the release (which closes it) — a hole of the walk's, not of the game's; ⇧@ held (the scanner's wheel) walked the same way.
//     18 Dec, M1 Max, headless: 51 of 63 walked;
//   - (10 Dec 2026, PLAN-DRONE-AAA D3) the GIS's « Voir depuis la photo »: from the GIS panel (itself a hole here) with a photo
//     imported — walked by its real click in e2e drone-photos.
// A ratchet: a hole may be walked one day (then taken out of here), no walked transition may become one.
export const UI_WALK_HOLES: ReadonlySet<string> = new Set([
  "t-intro-title",
  "t-title-bench",
  "t-render-preview",
  "t-game-gis",
  "t-game-skyevents",
  "t-skyevents-live",
  "t-game-time",
  "t-title-challenges",
  "t-title-airport",
  "t-wheel-fleet",
  "t-wheel-views",
  "t-gis-photo-view",
]);

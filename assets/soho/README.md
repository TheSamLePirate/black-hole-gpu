# SOHO

Everything the game flies, draws and shows of the Solar and Heliospheric Observatory. SOHO (ESA & NASA) is a project of
international cooperation between ESA and NASA. Plan and sources in full: `docs/PLAN-SOHO-AAA.md`.

| File | What it is | Made by | From |
|---|---|---|---|
| `orbit.bin` | its real trajectory, 2 Dec 1995 08:17 UTC → Feb 2027 (Chebyshev records, 0.1 km) | `scripts/build-soho-orbit.ts` | JPL Horizons, target −21; the departure integrated back from the first good state |
| `ascent.bin` | its launch, from pad 36B to its parking orbit, and what fell from it | `scripts/build-soho-orbit.ts` (`scripts/soho/ascent.ts`) | computed: the Atlas Mission Planner's Guide (DTIC ADA258845), set against the telemetry read aloud on NASA's film of the launch |
| `soho.bin` | its model, 28 parts, and the Centaur stage that threw it, three levels of detail each | `scripts/build-soho-model.ts` | the game's own, after ESA's drawings and photographs of the flight model |
| `records.bin` | what it measured, day by day: solar wind, protons, eruptions | `scripts/build-soho-records.ts` | CELIAS proton monitor (University of Maryland), COSTEP (University of Kiel), LASCO CME catalogue (CDAW Data Center, NASA/CUA/NRL) |
| `images/` | 132 of its pictures, at their own dates | `scripts/fetch-soho-images.ts` | Helioviewer; courtesy of the SOHO/EIT, SOHO/LASCO and SOHO/MDI consortia |

`src/soho/data.ts` (its rolls, burns and keyholes) is made by `scripts/build-soho-data.ts` from the project's own tables.

The raw data are not in the repository: the scripts say where they are fetched from.

// The crew console's badge (audit 2026-11-10, QA-10: src/crew/main.ts — never imported by a test): where the station is — aboard,
// waiting for the pilot's agreement, on the ground with the light's time or the link cut — and the profile's line. Moved out of
// main.ts's syncBadge() as it was; tested in tests/crew-badge.test.ts.

import { dur } from "./draw/kit";
import { L } from "./lang";
import type { CrewProfile } from "./profile";

/** Where the station is — the crew's own post, not the craft: « SOL » alone read as the Shuttle's, 3 km up (29 Dec 2026) —: aboard (agreed), aboard waiting for the pilot, else on the ground — its link cut, or its light's time. */
export function stationWhere(
  place: "aboard" | "ground",
  accepted: boolean,
  asked: "asked" | "yes" | "no" | undefined,
  link: { delay: number; cut: boolean },
): string {
  return place === "aboard" && accepted
    ? L("à bord", "aboard")
    : place === "aboard" && asked !== "no"
      ? L("à bord · en attente du pilote", "aboard · waiting for the pilot")
      : link.cut
        ? L("poste au sol · liaison coupée", "ground post · link cut")
        : link.delay >= 0.5
          ? `${L("poste au sol", "ground post")} +${dur(link.delay)}`
          : L("poste au sol", "ground post");
}

const KIND: Record<Exclude<CrewProfile, "jet">, () => string> = {
  space: () => L("VAISSEAU", "SPACECRAFT"),
  heli: () => L("HÉLICOPTÈRE", "HELICOPTER"),
  drone: () => "DRONE",
  foot: () => L("À PIED", "ON FOOT"),
};

/** The badge's line: a jet's tactical console, a spacecraft's station and where it is, a helicopter's or a drone's station. */
export function profileBadge(
  profile: CrewProfile | null,
  craftName: string | undefined,
  call: string,
  where: string,
  /** (CK1) an aircraft's flight phase now, and whether the view follows it */
  phase?: { name: string; auto: boolean },
): string {
  return profile === "jet"
    ? `${craftName ?? "F-35"} · ${call || L("TACTIQUE", "TACTICAL")}${phase ? ` · ${phase.name}${phase.auto ? "" : ` (${L("MANUEL", "MANUAL")})`}` : ""}`.toUpperCase()
    : profile === "space"
      ? `${KIND.space()} · ${craftName ?? ""} — ${call} · ${where}`.toUpperCase()
      : // (a helicopter's, a drone's crew agrees to nothing and waits for no light, as an aeroplane's)
        profile
        ? `${[...new Set([KIND[profile](), (craftName ?? "").toUpperCase()])].filter(Boolean).join(" · ")} — ${call}`.toUpperCase()
        : "";
}

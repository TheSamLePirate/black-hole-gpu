// French for the scanner (docs/PLAN-SCANNER-AAA.md): its key's line, its settings, its wheel, its strip, its toasts.
export default {
  // ---- the help sheet (input/keymap.ts)
  "The scanner, in every mode: tap — a wave leaves the craft and reveals the view; tap twice — the scan held over the view (tap again: off); hold — the modes' wheel (structure, loading, relief, identification, space)":
    "Le scanner, dans tous les modes : appui court — une onde part de l'appareil et révèle la vue ; deux appuis — le scan tenu sur la vue (un appui de plus : éteint) ; maintenu — la roue des modes (structure, chargement, relief, identification, espace)",
  // ---- the settings (ui/schema.ts)
  Scanner: "Scanner",
  "Scanner mode": "Mode du scanner",
  "What the scanner shows (⇧@: tap — a wave; tap twice — held; hold — the wheel): Structure (the world's grid and its mesh), Loading (what the craft has rebuilt of the world and what it still waits for), Relief (contours, slopes, the ground against your height, where to land), Identification (what is in view, classified and labelled), Space (orbits, fields, the black hole's surfaces).":
    "Ce que montre le scanner (⇧@ : appui court — une onde ; deux appuis — tenu ; maintenu — la roue) : Structure (la grille du monde et son maillage), Chargement (ce que l'appareil a reconstruit du monde et ce qu'il attend encore), Relief (courbes de niveau, pentes, le sol face à votre hauteur, où se poser), Identification (ce qui est en vue, classé et étiqueté), Espace (orbites, champs, les surfaces du trou noir).",
  Structure: "Structure",
  "The world's grid and the ground's own mesh in lines": "La grille du monde et le maillage vrai du sol en lignes",
  Loading: "Chargement",
  "Each part of the view by its state: drawn, waiting, on its way, just arrived, failed":
    "Chaque partie de la vue selon son état : dessinée, en attente, en route, tout juste arrivée, en échec",
  Relief: "Relief",
  "Contours over the sea, slopes, the ground against the craft's height, flat ground":
    "Courbes de niveau au-dessus de la mer, pentes, le sol face à la hauteur de l'appareil, terrain plat",
  Identification: "Identification",
  "Buildings, bridges, pylons, turbines, aircraft — classified and labelled":
    "Bâtiments, ponts, pylônes, éoliennes, appareils — classés et étiquetés",
  Space: "Espace",
  "Orbits, spheres of influence, the black hole's photon sphere, ISCO and ergosphere":
    "Orbites, sphères d'influence, sphère des photons, ISCO et ergosphère du trou noir",
  "Scanner strength": "Intensité du scanner",
  "How strongly the scanner's lines and colours lie over the view.": "La force des lignes et des couleurs du scanner sur la vue.",
  "Scanner labels": "Étiquettes du scanner",
  "The scanner's labels on what it finds — a dozen at most — and its strip: the mode, its counts, its legend.":
    "Les étiquettes du scanner sur ce qu'il trouve — une douzaine au plus — et son bandeau : le mode, ses comptes, sa légende.",
  "Scanner sound": "Son du scanner",
  "The scanner's wave and the held scan's hum.": "L'onde du scanner et le bourdonnement du scan tenu.",
  // ---- the toasts and the wheel (main.ts)
  "Scanner: {0}": "Scanner : {0}",
  "Scanner held: {0}": "Scanner tenu : {0}",
  "Scanner off": "Scanner éteint",
  "Held scan": "Scan tenu",
  "Held scan on or off": "Scan tenu allumé ou éteint",
  // ---- the ident labels (ui/overlay.ts drawScanLabels — SC5)
  AIRCRAFT: "AÉRONEF",
  SHIP: "NAVIRE",
  OBJECT: "OBJET",
  // ---- the strip (ui/scanstrip.ts — SC7)
  SCANNER: "SCANNER",
  HELD: "TENU",
  PULSE: "ONDE",
  drawn: "dessinée",
  "stand-in": "suppléée",
  waiting: "en attente",
  "on its way": "en route",
  "in error": "en échec",
  "slope > 15°": "pente > 15°",
  "above the craft": "au-dessus de l'appareil",
  building: "bâtiment",
  bridge: "pont",
  pylon: "pylône",
  turbine: "éolienne",
  tree: "arbre",
  "sphere of influence": "sphère d'influence",
  shadow: "ombre",
  mesh: "maillage",
  edges: "arêtes",
  coasts: "côtes",
};

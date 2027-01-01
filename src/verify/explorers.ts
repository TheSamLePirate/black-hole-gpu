// The explorers' register (docs/PLAN-VERIFICATION-REELLE.md; docs/VERIFICATION-FORMELLE.md §« Les preuves du comportement »): every
// file of tests/verify/ — the proofs that drive the REAL game's code —, what it proves in a line, and the code it guards. One
// authority, read by:
//   - scripts/proof-impact.ts and `bun run check:impact` (the explorers a diff touches: the code it guards changed, or the
//     explorer itself, or a helper of tests/verify/ it imports);
//   - scripts/explore.ts (`bun run check:explore`: every explorer, its result kept per file in
//     docs/progress/verification/explore-last.json);
//   - the e2e dashboard's « Proofs & Graphs » view (each explorer's last result, run from there);
//   - tests/verify-register.test.ts: every file of tests/verify/ is here, every entry's file exists, every guard matches code.
// A new explorer gets its entry in the same lot. A guard is a path's prefix (or a regular expression's source when it starts
// with « ^ ») under the repository: broad rather than missing — the full check:explore before a milestone catches the rest.

export interface ExplorerEntry {
  /** its file under tests/verify/ */
  file: string;
  /** what it proves, in a line (French, as the plan) */
  title: string;
  /** its milestone in PLAN-VERIFICATION-REELLE (V1…V11) */
  lot: string;
  /** the code it guards: path prefixes, or « ^… » regular expressions, from the repository's root */
  guards: string[];
}

export const EXPLORERS: readonly ExplorerEntry[] = [
  {
    file: "flight-explore.test.ts",
    title: "Le guidage des avions : chaque ordre, ⌫, l'éjection, le changement d'appareil, sur tous les mondes (FLT-1…8, 598/598 arêtes)",
    lot: "V1–V11",
    guards: ["src/controller/", "src/game/", "src/pilot.ts", "src/a320/", "src/verify/", "src/war/", "src/fleet.ts", "src/jets.ts"],
  },
  {
    // (9 Dec 2026: out of flight-explore — the full run's longest file cut in two, side by side)
    file: "flight-orders-explore.test.ts",
    title: "Le guidage des avions : les ordres engagés là où ils valent, ⌫ et ses mots, les gardes V11, les témoins de FLT-1…8",
    lot: "V1–V11",
    guards: ["src/controller/", "src/game/", "src/pilot.ts", "src/a320/", "src/verify/", "src/war/", "src/fleet.ts", "src/jets.ts"],
  },
  {
    file: "flight-spec.test.ts",
    title: "La table de l'arbitre suit la spécification déclarée de qui peut voler chaque automatisme",
    lot: "V4",
    guards: ["src/controller/guidance.ts", "src/verify/flight-spec.ts", "src/verify/machines/guidance.ts"],
  },
  {
    file: "machine.test.ts",
    title: "Les machines déclarées, vérifiées pour elles-mêmes : états atteints, événements utiles",
    lot: "V2b",
    guards: ["src/verify/machine.ts", "src/verify/machines/"],
  },
  {
    file: "runtime.test.ts",
    title: "Le moniteur __bh.verify : muet sur un vol sain, il voit le défaut injecté (témoin)",
    lot: "V3",
    guards: ["src/verify/runtime.ts", "src/verify/flight-invariants.ts", "src/verify/flight-state.ts", "src/main.ts"],
  },
  {
    file: "ui-escape.test.ts",
    title: "La touche Escape sur le vrai keys.ts et le vrai WindowManager (UI-ESC-1…5, 28/28 arêtes)",
    lot: "V5a",
    guards: ["src/ui/keys.ts", "src/ui/wm/", "src/ui/core/", "src/verify/machines/escape.ts"],
  },
  {
    file: "modes-explore.test.ts",
    title: "Les modes de jeu sur le vrai planificateur (MODE-1…4, 32/32 arêtes)",
    lot: "V5b",
    guards: ["src/game/modes.ts", "src/verify/machines/modes.ts", "src/main.ts"],
  },
  {
    file: "vessel-explore.test.ts",
    title: "Les vaisseaux (Ranger, Lander, Endurance) : ⌫, tenues, autopilotes, changement de vaisseau",
    lot: "V6",
    guards: ["src/controller/", "src/pilot.ts", "src/ship.ts", "src/vessels.ts", "src/fleet.ts"],
  },
  {
    file: "a320-ground-explore.test.ts",
    title: "L'A320 au sol : repoussage, roulage, reprise après un autre appareil (GRD-1…5)",
    lot: "V6",
    guards: ["src/a320/", "src/controller/", "src/fleet.ts"],
  },
  {
    file: "mount-explore.test.ts",
    title: "Les montures de caméra suivent l'appareil piloté (MNT-1…3)",
    lot: "V6",
    guards: ["src/camera/", "src/mounts.ts", "src/controller/", "src/fleet.ts"],
  },
  {
    file: "mission-explore.test.ts",
    title: "Le moteur des missions : objectifs, échec, fin (MSN-1…7)",
    lot: "V7",
    guards: ["src/game/mission.ts", "src/mission.ts", "src/game/"],
  },
  {
    file: "mission-kinds-explore.test.ts",
    title: "Les autres genres d'objectifs : route basse, formation tenue, éclipse, démonstration (KIND-1…)",
    lot: "V7",
    guards: ["src/game/mission.ts", "src/game/"],
  },
  {
    file: "aar-explore.test.ts",
    title: "Le tuyau du ravitaillement : contact, plein, rupture, déconnexion (AAR-1…8)",
    lot: "V7",
    guards: ["src/game/aar.ts", "src/controller/aar.ts"],
  },
  {
    file: "aar-law-explore.test.ts",
    title: "Le jet derrière le panier, en boucle fermée : sûr, borné, modes, plein (AARL-1…4, 42 vols)",
    lot: "V7",
    guards: ["src/controller/aar.ts", "src/game/aar.ts", "src/game/formation.ts"],
  },
  {
    file: "aar-steps-explore.test.ts",
    title:
      "La loi du ravitaillement jugée à chaque pas : mains du pilote, ⌫, attentes, plein, visée, affichages, fins, bornes du calcul (AARL-5…15)",
    lot: "V7",
    guards: ["src/controller/aar.ts", "src/game/aar.ts", "src/controller/release.ts"],
  },
  {
    file: "formation-explore.test.ts",
    title: "La loi de formation sur 2 448 vols : bornée, hors du leader, place atteinte, côté tenu (FORM-1…4)",
    lot: "V7",
    guards: ["src/game/formation.ts", "src/game/formations.ts", "src/game/jet.ts"],
  },
  {
    file: "fleet-explore.test.ts",
    title: "La flotte aérienne : ordres, incarnation, retrait (FLEET-…)",
    lot: "V7",
    guards: ["src/controller/airfleet.ts", "src/controller/fleet.ts", "src/controller/wingmen.ts", "src/fleet.ts", "src/game/aijet.ts"],
  },
  {
    file: "combat-explore.test.ts",
    title: "Le combat : emports bornés, seul le F-35 piloté combat, la fin remet tout (CMB-1…4)",
    lot: "V7",
    guards: ["src/game/combat", "src/controller/", "src/war/"],
  },
  {
    file: "crew-explore.test.ts",
    title: "Les ordres de l'équipage (Crew) sur le vrai exécuteur et les vrais outils (CREW-1…6)",
    lot: "V8",
    guards: ["src/ui/crew-exec.ts", "src/net/crewcmd.ts", "src/ai/game-tools.ts", "src/controller/"],
  },
  {
    file: "crew-craft-explore.test.ts",
    title:
      "Chaque bouton de chaque panneau de Crew (hélicoptères, navette, drones), pressé : connu, ouvert, « ✓ » allumé, refus dit (CREW-7…11)",
    lot: "PLAN-CREW-TOUS-APPAREILS L6",
    guards: ["src/crew/craft/", "src/crew/craft-table.ts", "src/crew/panel.ts", "src/ui/crew-", "src/net/crewcmd", "src/net/instruments"],
  },
  {
    file: "session-explore.test.ts",
    title: "L'horloge du salon : aucun menu n'arrête le vol en salon (SES-1/2)",
    lot: "V8",
    guards: ["src/game/session.ts", "src/ui/netsession.ts"],
  },
  {
    file: "room-explore.test.ts",
    title: "Deux programmes dans un salon par le vrai serveur : pilote, console, second pilote (ROOM-1/2/3/5)",
    lot: "V8",
    guards: ["src/ui/netsession.ts", "src/net/", "server/", "src/ui/crew-exec.ts"],
  },
  {
    file: "room-form-explore.test.ts",
    title: "Deux joueurs en vol ensemble : la formation sur Bob, les départs (ROOM-6/7)",
    lot: "V8",
    guards: ["src/ui/netsession.ts", "src/net/", "server/", "src/targeting.ts", "src/game/formation.ts"],
  },
  {
    file: "room-dock-explore.test.ts",
    title: "Deux vaisseaux amarrés en salon : tenu comme les liens le disent, jamais en croix, lâché au départ (RDOCK-1…4)",
    lot: "V8",
    guards: ["src/ui/netsession.ts", "src/net/", "server/", "src/controller/docking.ts"],
  },
  {
    // (28 Dec 2026, docs/PLAN-RESEAU-APPAREILS.md A2)
    file: "room-pads-explore.test.ts",
    title:
      "Les pas de tir en salle : une navette par pas, les tours de l'autre comme il les a, sa montée, ses largages, sa page ancienne, " +
      "les départs (RPAD-1…6)",
    lot: "A2",
    guards: [
      "src/ui/netsession.ts",
      "src/net/",
      "server/",
      "src/controller/padroom.ts",
      "src/controller/shuttlenet.ts",
      "src/controller/netcraft.ts",
      "src/controller/launchpad.ts",
      "src/controller/launchfx.ts",
      "src/shuttle/shown.ts",
      "src/verify/padroom-invariants.ts",
    ],
  },
  {
    // (28 Dec 2026, docs/PLAN-RESEAU-APPAREILS.md A4, A5)
    file: "room-heli-explore.test.ts",
    title:
      "Les hélicoptères en salle : la patrouille derrière un autre, sa vue suivie, son sauvetage montré, les départs, nos alarmes tues sur son vol, l'écran de notre perte aussi (RHELI-1…8)",
    lot: "A5",
    guards: [
      "src/ui/netsession.ts",
      "src/net/",
      "server/",
      "src/heli/",
      "src/controller/heliform.ts",
      "src/controller/heliflight.ts",
      "src/controller/helinet.ts",
      "src/controller/helitask.ts",
      "src/controller/netcraft.ts",
      "src/game/ownloss.ts",
      "src/verify/roomheli-invariants.ts",
    ],
  },
  {
    // (29 Dec 2026, docs/PLAN-RESEAU-APPAREILS.md §5)
    file: "room-held-explore.test.ts",
    title:
      "Notre appareil tenu par son pilote automatique pendant qu'on en suit un autre : avion, hélicoptère, drone, posé, en orbite ; relief, combat, sauvegarde, ordres refusés (HELD-1, 3 à 5, 7, 8)",
    lot: "A7",
    guards: [
      "src/game/heldcraft.ts",
      "src/game/heldpilot.ts",
      "src/ui/netsession.ts",
      "src/net/",
      "server/",
      "src/controls.ts",
      "src/fleet.ts",
      "src/controller/netcraft.ts",
      "src/controller/jet.ts",
      "src/controller/heliflight.ts",
      "src/controller/droneflight.ts",
      "src/verify/roomheld-invariants.ts",
    ],
  },
  {
    // (29 Dec 2026, docs/PLAN-RESEAU-APPAREILS.md §5)
    file: "room-held-told-explore.test.ts",
    title:
      "Ce qui est dit de notre appareil tenu pendant un suivi : sa sorte, ses équipiers, sa mission ; nos écrans écartés puis rendus (HELD-5, HELD-6)",
    lot: "A7",
    guards: [
      "src/game/heldcraft.ts",
      "src/game/ownloss.ts",
      "src/ui/netsession.ts",
      "src/ui/nettheatre.ts",
      "src/net/",
      "server/",
      "src/controller/mission.ts",
      "src/controller/wingmen.ts",
      "src/verify/roomheld-invariants.ts",
    ],
  },
  {
    file: "settings-parity.test.ts",
    title: "Les 405 réglages à leurs bornes : ce que l'UI règle, TARS le règle, et seulement cela (PAR-1…4)",
    lot: "V9",
    guards: ["src/settings.ts", "src/settings/", "src/ai/settings-tools.ts", "src/ui/settings/", "src/ui/schema.ts"],
  },
  {
    file: "surfaces-parity.test.ts",
    title: "Les surfaces mesurées dans la page ont chacune leur voie TARS (SURF-1…3)",
    lot: "V9",
    guards: ["src/ui/", "src/ai/game-tools.ts", "src/main.ts", "docs/progress/verification/ui-explore.json"],
  },
  {
    file: "activities-explore.test.ts",
    title: "Les activités sur le vrai contrôleur : une seule à la fois, ⌫ pendant une démonstration (ACT-1/2)",
    lot: "V10",
    guards: ["src/controller/activity.ts", "src/controller/", "src/game/"],
  },
  {
    file: "eva-explore.test.ts",
    title: "Sortir à pied et remonter à bord (EVA), la manette et l'EOTS coupés (EVA-…)",
    lot: "V10",
    guards: ["src/controller/", "src/character"],
  },
  {
    file: "protections-explore.test.ts",
    title: "Les protections volées : Auto-GCAS, enveloppe, sur le vrai contrôleur (44 vols)",
    lot: "V10",
    guards: ["src/controller/", "src/game/jet.ts", "src/a320/"],
  },
  {
    file: "pcd-explore.test.ts",
    title: "L'écran panoramique du F-35 (PCD) sur son vrai code : 22 pages, leurs touches",
    lot: "V10",
    guards: ["src/f35/", "src/cockpit/"],
  },
  {
    file: "a320-phases-explore.test.ts",
    title: "Les phases de vol de l'A320 sur le vrai FMGC : TOGA, remise des gaz, touch-and-go, fin du vol",
    lot: "V10",
    guards: ["src/a320/", "src/verify/machines/a320-phases.ts"],
  },
  {
    file: "camera-release-explore.test.ts",
    title: "⌫ côté caméra : cinématique, voyage, directeur d'aéroport lâchés (CAM-RELEASE)",
    lot: "V10",
    guards: ["src/controller/release.ts", "src/camera/", "src/cine/", "src/controller/"],
  },
  {
    file: "craft-guards-explore.test.ts",
    title: "L'amarrage, le plein à la station et l'anneau réservés aux vaisseaux (DOCK-GUARD)",
    lot: "V10",
    guards: ["src/controller/docking.ts", "src/controller/stationkeep.ts", "src/controller/pilotcmd.ts", "src/fleet.ts", "src/vessels.ts"],
  },
  {
    file: "ui-walk-coverage.test.ts",
    title: "Les 60 transitions de l'interface, marchées par leurs vrais déclencheurs (48/60, trous au cliquet)",
    lot: "V11",
    guards: ["src/ui/graph/", "docs/progress/verification/ui-walk.json"],
  },
  {
    file: "input-explore.test.ts",
    title: "Les touches du joueur : réassignées dans tous les ordres, chaque action atteinte, une touche une action (INP-1…5)",
    lot: "Carte",
    guards: ["src/input/", "src/ui/controls-screen.ts"],
  },
  {
    // (PLAN-DRONE-AAA D6, 10 Dec 2026)
    file: "track-play-explore.test.ts",
    title:
      "Le vol d'un drone rejoué : ▶, ⏸, glisser, vitesse, vues, heure du vol, ⌫, appareil pris, SIG caché, calque retiré — par le calque, __bh et TARS (TRK-1…7)",
    lot: "PLAN-DRONE-AAA D6",
    guards: [
      "src/gis/drone-session.ts",
      "src/gis/track-playback.ts",
      "src/gis/track-play.ts",
      "src/gis/track.ts",
      "src/gis/api.ts",
      "src/verify/machines/track-play.ts",
    ],
  },
  {
    // (PLAN-DRONE-SIM-AAA DS2f, 10 Dec 2026)
    file: "drone-explore.test.ts",
    title:
      "Le drone piloté : pris, garé, repris, armé, ses modes, relancé, ⌫, les gaz, le temps — par le choix de l'appareil, les touches, __bh et TARS (DSIM-1…5, R)",
    lot: "PLAN-DRONE-SIM-AAA DS2f",
    guards: [
      "src/controller/droneflight.ts",
      "src/drone/api.ts",
      "src/drone/flight.ts",
      "src/drone/fc/",
      "src/controller/release.ts",
      "src/verify/machines/drone.ts",
    ],
  },
  {
    // (PLAN-NAVETTE-HELICOPTERES H2, 27 Dec 2026)
    file: "heli-explore.test.ts",
    title:
      "L'hélicoptère piloté : pris, laissé, repris, ses quatre modes, ses portes, ses moteurs, reposé, mis en l'air, ⌫, manche et levier tenus — par l'appareil choisi, les touches, __bh et TARS (HELI-1…8)",
    lot: "PLAN-NAVETTE-HELICOPTERES H2",
    guards: ["src/controller/heliflight.ts", "src/controller/release.ts", "src/heli/"],
  },
  {
    // (PLAN-REGLAGES-MACHINES B1, 16 Dec 2026)
    file: "keys-explore.test.ts",
    title:
      "Les clés de noyau atteignables depuis le premier lancement (titre, scènes, voyages, hauteurs, météo, aurores, éclipses, réglages du trou noir) : chacune se compose, son genre de corps, ses bits connus du graphe des chargements, le raster en surface, l'orbite tracée ; la liste générée tenue (KEY-1…5)",
    lot: "PLAN-REGLAGES-MACHINES B1",
    guards: [
      "src/system/kernel-key.ts",
      "src/system/tracer-kernels.ts",
      "src/system/scene-bodies.ts",
      "src/system/body-raster.ts",
      "src/system/terrain-cache-layout.ts",
      "src/load/reachable",
      "src/load/graph/current.ts",
      "src/settings.ts",
      "src/weather.ts",
      "src/renderer.ts",
    ],
  },
  {
    // (PLAN-SCANNER-AAA SC0, 18 Dec 2026)
    file: "scanner-explore.test.ts",
    title: "Le scanner (⇧@) : chaque suite de gestes — appui, double, roue, touche perdue —, ses verbes, ⌫ et l'horloge (SCN-1…6)",
    lot: "SC0",
    guards: ["src/scanner/"],
  },
  {
    // (PLAN-SOHO-AAA SO8, 25 Dec 2026)
    file: "soho-explore.test.ts",
    title:
      "La visite de SOHO : chaque suite de ses actions — chapitres, pause, caméra libre, instruments, dates, sortie —, le jeu rendu (SOHO-1…8)",
    lot: "SO8",
    guards: [
      "src/soho/visit.ts",
      "src/soho/chapters.ts",
      "src/soho/instruments.ts",
      "src/soho/pose.ts",
      "src/system/soho.ts",
      "src/system/soho-launch.ts",
      "src/soho/launcher.ts",
      "src/soho/atlas.ts",
    ],
  },
  {
    // (26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N10)
    file: "orbiter-explore.test.ts",
    title:
      "Les systèmes de la navette : piles, bus, APU et hydraulique, refroidissement, cabine, feu, portes ; chaque interrupteur, chaque panne " +
      "et son remède, la soute, le mécanicien de bord, une sauvegarde, en orbite et en rentrée ; la navigation, les radios, les " +
      "réservoirs, l'hélium et les pyrotechniques dans un second alphabet, les viseurs d'étoiles et les centrales dans un troisième (ORB-1…13)",
    lot: "N10",
    guards: [
      "src/shuttle/systems.ts",
      "src/shuttle/navigation.ts",
      "src/shuttle/radios.ts",
      "src/controller/orbiter.ts",
      "src/controller/systems.ts",
      "src/controller/shuttle.ts",
      "src/game/systems.ts",
      "src/controller/craftsave.ts",
      "src/verify/orbiter-invariants.ts",
    ],
  },
  {
    // (26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N11)
    file: "shuttle-arm-explore.test.ts",
    title:
      "Le bras robotique de la navette : ses séquences, l'approche de Hubble, le collet, les freins, le courant, le bras en main, les portes " +
      "de la soute, tout lâché, un autre appareil ; Hubble à côté, tenu, en soute, ou absent (ARM-1…7) ; ses programmes tout automatiques (ARM-8)",
    lot: "N11",
    guards: [
      "src/controller/arm.ts",
      "src/controller/shuttleauto.ts",
      "src/controller/release.ts",
      "src/controller/shuttle.ts",
      "src/shuttle/arm.ts",
      "src/shuttle/armdrive.ts",
      "src/shuttle/payload.ts",
      "src/system/iss.ts",
      "src/verify/arm-invariants.ts",
      "tests/helpers/hubble.ts",
    ],
  },
  {
    // (26 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N12)
    file: "shuttle-dock-explore.test.ts",
    title:
      "La navette près de l'ISS : l'amarrage automatique, tout lâché, désamarrée, les portes de la soute, le maintien à poste, ses caméras, " +
      "un autre appareil, du dernier mètre, de l'axe et de dessous, la vidange des propulseurs avant (DCK-1…9)",
    lot: "N12",
    guards: [
      "src/controller/docking.ts",
      "src/controller/rdvcine.ts",
      "src/controller/shuttle.ts",
      "src/controller/shuttleprop.ts",
      "src/controller/stationkeep.ts",
      "src/shuttle/rendezvous.ts",
      "src/shuttle/rdv-cameras.ts",
      "src/docking-guidance.ts",
      "src/system/iss.ts",
      "src/verify/rdv-invariants.ts",
    ],
  },
  {
    // (28 Dec 2026, docs/PLAN-PUPITRE-CPX.md)
    file: "pupitre-explore.test.ts",
    title:
      "Le pupitre Circuit Playground : la carte branchée, débranchée, muette, bavarde, ses lignes fausses, la page cachée ou bloquée, " +
      "l'interrupteur, l'alarme, ⌫, un autre appareil : aucun ordre sans doigt ni ordre qui reste, rien de périmé, trois éclats par seconde au plus (CPX-1…8)",
    lot: "CPX-1",
    guards: [
      "src/pupitre/host.ts",
      "src/pupitre/link.ts",
      "src/pupitre/pupitre.ts",
      "src/pupitre/protocol.ts",
      "src/pupitre/board.ts",
      "src/pupitre/web-serial.ts",
      "src/pupitre/flash-guard.ts",
      "src/pupitre/modes.ts",
      "src/pupitre/crafts.ts",
      "src/pupitre/moments.ts",
      "src/pupitre/events.ts",
      "src/pupitre/stick.ts",
      "src/pupitre/draw.ts",
    ],
  },
  {
    // (28 Dec 2026, docs/PLAN-LINUX-OBC.md OBC-23)
    file: "obc-explore.test.ts",
    title:
      "L'ordinateur de bord Linux aux commandes de chacun des neuf appareils : chaque ordre, le manche, la manette, ⌫ qui coupe tout, " +
      "l'appareil quitté puis repris, ses chiffres (OBC-1…6) ; le crédit du joueur dépensé par ses programmes, dans l'heure de TARS (OBC-7)",
    lot: "OBC-23",
    guards: [
      "src/obc/craft.ts",
      "src/obc/craft-telemetry.ts",
      "src/obc/authority.ts",
      "src/obc/sim-adapter.ts",
      "src/obc/protocol.ts",
      "src/obc/bh-rpc.ts",
      "src/obc/ai-credit.ts",
      "src/obc/host-commands.ts",
      "src/ai/budget.ts",
      "src/ai/game-tools.ts",
      "src/controller/release.ts",
      "src/controller/piloting.ts",
    ],
  },
  {
    // (25 Dec 2026, docs/PLAN-NAVETTE-HELICOPTERES.md N5)
    file: "launchpad-explore.test.ts",
    title:
      "Le pas de tir : la navette tenue sur ses plots, les tours et les bras qui ne se croisent pas, le compte lancé, arrêté, repris, " +
      "remis au départ, sauvegardé ; les moteurs allumés puis coupés, la montée, les boosters largués, les flammes et l'eau, les caméras et le son, les abandons (PAD-1…10)",
    lot: "N5",
    guards: [
      "src/launch/",
      "src/system/iss.ts",
      "src/controller/launchpad.ts",
      "src/controller/launchfx.ts",
      "src/controller/launchcine.ts",
      "src/controller/aborts.ts",
      "src/shuttle/aborts.ts",
      "src/controller/ascent.ts",
      "src/shuttle/ascent.ts",
      "src/shuttle/stack.ts",
      "src/controller/release.ts",
      "src/controller/craftsave.ts",
      "src/verify/pad-invariants.ts",
    ],
  },
  {
    // (23 Dec 2026, docs/AUDIO.md « Preuves »)
    file: "sound-explore.test.ts",
    title:
      "Le son : un seul mixeur, une seule sortie, muet = silence, chaque alarme entendue est nommée, rien ne reste sonner (SND-1…7, " +
      "le vrai moteur sur un graphe Web Audio factice)",
    lot: "SND",
    guards: [
      "src/audio/engine.ts",
      "src/audio/mixer.ts",
      "src/audio/console.ts",
      "src/audio/alarms.ts",
      "src/audio/alarmdesk.ts",
      "src/audio/voicegroup.ts",
      "src/audio/sea-voice.ts",
      "src/audio/director.ts",
      "src/audio/samples.ts",
      "src/audio/voice.ts",
      "src/game/told.ts",
      "src/shuttle/sound.ts",
      "src/a320/sound/alarms.ts",
      "src/verify/sound-invariants.ts",
    ],
  },
];

/** A guard's test on a path: a prefix, or a regular expression's source when it starts with « ^ ». */
export const guardMatches = (guard: string, path: string) =>
  guard.startsWith("^") ? new RegExp(guard).test(path) : path.startsWith(guard);

/**
 * The explorers a change touches: the code one guards changed, or the explorer itself, or a helper of tests/verify/ (a world, the
 * explorer's engine) that `importsOf(file)` says it imports. Every explorer when tests/verify/explorer.ts itself changed.
 */
export function impactedExplorers(changed: readonly string[], importsOf: (file: string) => readonly string[] = () => []): ExplorerEntry[] {
  const helpers = changed
    .filter((f) => f.startsWith("tests/verify/") && !f.endsWith(".test.ts"))
    .map((f) => f.slice("tests/verify/".length));
  if (helpers.includes("explorer.ts")) return [...EXPLORERS];
  return EXPLORERS.filter(
    (e) =>
      changed.includes(`tests/verify/${e.file}`) ||
      e.guards.some((g) => changed.some((f) => guardMatches(g, f))) ||
      (helpers.length > 0 && importsOf(e.file).some((i) => helpers.includes(i))),
  );
}

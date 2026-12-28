# Parcours joueur et états du jeu

**Commencer par la [contre-analyse](CONTRE-ANALYSE.md).** La seconde lecture du 5 décembre remet en question les priorités ci-dessous à partir des objectifs de mission, des réalisateurs, des instruments et des assertions réellement écrites. Elle comprend [l’inventaire des catalogues et commandes](INVENTAIRE-CODE.md), [les systèmes par parcours et leurs preuves](SYSTEMES-ET-PREUVES.md) et [les recherches extérieures](RECHERCHES.md).

Analyse du 5 décembre 2026 à partir du code de `4d0687003` et de la copie de travail. Les exemples décrivent des chemins lus dans le code ou des situations à vérifier. Aucun parcours n’a été joué. Aucun test, e2e ou benchmark n’a été lancé.

## Décision proposée

Organiser le jeu autour de **ce que le joueur est en train de faire**, avec une règle commune pour lancer, interrompre, reprendre et quitter chaque activité. Garder les cinq appareils pilotables, les activités, les lieux, les vues, le réseau et les outils. Réduire les décisions répétées sur l’appareil, la caméra, l’horloge et le bouton Retour.

Du point de vue du joueur, quatre questions doivent avoir une réponse à chaque transition.

1. **Qu’est-ce que je vais faire ?** L’écran de départ affiche l’activité, l’appareil réellement utilisé, le lieu, les prérequis et ce que le lancement remplace.
2. **Qui a les commandes ?** Le HUD indique « Vous pilotez », « TARS pilote », « Autopilote », « Caméra libre · vol en cours », « En salle · le temps continue » ou le motif d’attente, au moment où cela devient pertinent.
3. **Qu’est-ce que cette action change ?** Consulter une carte, déplacer la caméra, changer d’appareil et démarrer un scénario ont des effets différents. Le libellé et la confirmation suivent ces effets.
4. **Comment je reviens ?** Retour revient à l’écran et au focus d’origine. Reprendre le vol rend les commandes à la session courante. Abandonner, relancer et charger une sauvegarde ont chacun leur destination explicite.

## Ce que le code montre

| Priorité proposée | Constat statique | Conséquence possible pour le joueur |
|---|---|---|
| P0 · Départ et annulation | Le titre appelle un `run` synchrone et ferme son écran. Le vol vers certains aéroports lance ensuite une recherche asynchrone. L’école, les défis et les missions spatiales partagent `placeSpaceStart`, qui place l’appareil à travers plusieurs délais fixes puis déclenche le contenu via une promesse. Aucun identifiant d’annulation commun à ces chemins n’apparaît dans les fonctions lues. | Préparation annoncée trop tôt, échec sans retour à la fiche, ancien départ susceptible de reprendre la main après une nouvelle sélection. La possibilité doit être vérifiée sur des séquences déterministes. [Titre](../../src/ui/title/title.ts#L348), [départ de vol](../../src/main.ts#L11356), [départs spatiaux](../../src/main.ts#L7078) |
| P0 · Horloge et commandes | `Session` arbitre le pas normal. Le titre, la pause, les réglages et l’école écrivent ou relâchent `session.paused` par chemins distincts. La pause capture la présence en salle à l’ouverture pour laisser tourner son horloge. La boucle traite à part le contexte de manette, l’horloge de frame et la pluie. | Une surface doit déclarer séparément si elle prend les entrées et si elle tient le temps. À vérifier en priorité quand le joueur ouvre des réglages depuis la pause, rejoint/quitte une salle ou subit une perte GPU pendant une transition. [Session](../../src/game/session.ts), [pause](../../src/ui/pause.ts#L140), [boucle](../../src/main.ts#L10226), [titre](../../src/main.ts#L11269) |
| P0 · Gestes contextuels | Tab court choisit une cible ou un verrou. Tab long ouvre la roue et le relâchement peut activer un secteur. Le temporisateur et le relâchement ont des branches propres, sans nouvelle validation commune du propriétaire de l’entrée. La roue reçoit une liste de callbacks à son ouverture. | Entre appui et relâchement, un menu, un changement d’appareil ou une perte de focus peut rendre le geste périmé. C’est une séquence à examiner. La touche Escape a déjà une pile de fermeture réutilisable. [Tab](../../src/main.ts#L6081), [roue](../../src/ui/wheel.ts#L176), [Escape](../../src/ui/keys.ts) |
| P1 · Continuer et retour | `GameSave` conserve l’activité sous forme descriptive, puis la charge comme un état de vol. Les briefings, résultats, modes et écrans spécialisés ont plusieurs chemins de retour. | « Continuer » peut être compris comme « reprendre l’objectif de ma mission ». La fiche de reprise devrait annoncer le niveau de fidélité avant le choix. [Sauvegarde](../../src/game/save.ts#L24), [chargement](../../src/game/tools.ts#L995), [briefing](../../src/ui/airmission.ts#L87) |
| P1 · Une règle visible sur toutes les entrées | `prepareFlight` et `planMode` sont déjà communs à plusieurs surfaces. Ailleurs, le panneau de campagne applique `chapterOpen`, alors que le départ direct et `spaceMissionBegin` lisent l’activité sans ce même contrôle. | Décider explicitement si l’accès direct est un mode libre autorisé ou s’il suit le verrou de campagne. Appliquer la décision dans une action commune et afficher le même motif sur toutes les entrées. [Campagne](../../src/ui/spacemissions.ts#L37), [départ](../../src/main.ts#L7130), [contrôleur](../../src/controller/spacemission.ts#L42) |

Ces constats établissent des divergences de structure et des transitions à risque. La fréquence des défauts et leur perception restent à établir en jouant.

## Une navigation plus prévisible

L’accueil peut s’appuyer sur cinq intentions. **Continuer** montre ce qui revient réellement. **Explorer** regroupe la marche, les scènes, l’observatoire, la caméra libre et le trafic réel. **Préparer un vol** ouvre les départs avion ou vaisseau avec leurs réglages. **Apprendre** présente les écoles et leurs trois variantes. **Relever un défi ou partir en mission** ouvre les catalogues, le mode libre restant accessible depuis les fiches qui le permettent. « Jouer ensemble » ouvre la salle comme contexte de ces activités et offre une entrée directe pour les invitations. Les raccourcis du titre, de la roue et de TARS mènent aux mêmes fiches ou actions.

En jeu, quatre regroupements suffisent à rendre les outils retrouvables. **Vol** pour le pilotage et ses modes. **Navigation** pour la carte de vol et le plan de route. **Activité** pour objectifs, aide, abandon et bilan. **Vue** pour cockpit, extérieur, caméra libre, photo et replay. Les commandes et réglages restent accessibles depuis la pause et la recherche. Les éditions de mission, le Studio et le Lab gardent leurs propres espaces. Les raccourcis avancés restent utilisables.

Exemple. Après une leçon ILS guidée, le joueur ouvre la carte, ferme la carte, récupère les commandes au passage de relais, puis voit un bilan avec **Rejouer**, **Essayer seul** et **Retour à l’école**. La carte ne doit modifier ni l’étape de la leçon ni le détenteur des commandes. Si l’activité choisie démarre en F-35 alors que le joueur vole en A320, la fiche le dit avant le départ.

## Réduire les états à leurs vraies responsabilités

| Responsabilité | Source à faire évoluer | Contrat proposé |
|---|---|---|
| Session et démarrage | `Session`, `GameEntry`, slots de renderer, préparation du monde | Une demande possède un identifiant. Elle finit prête, annulée ou en échec avec une issue visible. Chaque résultat asynchrone vérifie son identifiant avant de publier. |
| Activité engagée | Catalogue et contrôleurs de leçon, mission, défi, combat, replay et Studio | Une activité principale par poste de joueur, avec une phase et des capacités. Les objectifs, événements, scores, sous-pas et rôles restent dans leurs moteurs. Une activité réseau peut continuer pour les autres alors que le joueur consulte une surface locale. |
| Monde et appareil | `VESSELS`, flotte, placement, contact, profil de vol | Calculer les possibilités à partir de l’appareil, du site, du contact et de la phase. Une vue et un menu lisent ces décisions. Les positions et hauteurs conservent leurs référentiels WGS84, géoïde, AGL ou repère de bord selon l’action. |
| Vue | `planMode`, caméra, montures, spectateur, photo | Distinguer appareil piloté, caméra active et présentation. L’enveloppe photo indique comment elle tient le temps et où elle rend la vue. La caméra libre peut observer un vol qui continue. |
| Rôle et autorité temporelle | Salle, simulateur, replay et Studio | Définir qui décide du temps et qui possède le poste. Une retenue locale du pilotage se compose avec l’état GPU, le replay et la pause. La salle conserve l’autorité sur son temps commun. |
| Surface et entrées | `MenuRouter`, Escape, roue, bindings, manette et tactiles | Une surface interactive reçoit l’intention du joueur pendant qu’elle a le focus. Elle déclare explicitement ce qu’elle laisse traverser, par exemple une commande d’urgence prévue. Les vues passives peuvent coexister. Chaque geste est annulé lorsque son contexte change. |

Ces responsabilités vivent en parallèle. Le jeu peut être en salle, piloter un Ranger, suivre une mission, afficher la carte et laisser l’horloge de salle tourner. Cette combinaison est décrite par les règles de composition. Elle ne demande pas un mode spécialement codé pour elle. À l’inverse, « caméra libre autour du vol » et « scène sans appareil piloté » restent deux contextes parce que **Reprendre le poste** y a un sens différent.

Une petite couche d’actions typées peut relier les points d’entrée au code métier existant. Par exemple, `startActivity(id, options)` résout le départ, les droits et les conflits. `openMap(purpose)` choisit une vue. `returnToControls()` applique la politique de session. Chaque action renvoie un résultat stable avec le motif de refus ou d’attente. Menus, roue, cockpit, raccourcis, tactile, TARS et `__bh` consomment les mêmes décisions métier. Les axes continus restent routés vers leur contrôleur dans la boucle de vol. La couche d’actions intervient sur les transitions et les commandes discrètes.

```mermaid
flowchart LR
  I["Titre · pause · roue · raccourcis · cockpit · TARS"] --> A["Action métier et intention explicite"]
  A --> G["Contexte et règles de disponibilité"]
  G -->|possible| E["Contrôleur existant et effets asynchrones"]
  G -->|attente ou refus| U["Retour joueur et prochaine action"]
  E --> S["Session, activité, monde et vue publiés"]
  S --> U
  S --> T["Trace de parcours et assertions"]
```

Le calcul des capacités se fait sur les changements pertinents. Chaque responsabilité garde son état métier et publie le contexte dont les autres ont besoin. La simulation, le sol et le rendu gardent leurs propriétaires actuels. Cette frontière rend les parcours WebGPU plus stables et les blocages plus observables, sans présumer d’un gain d’images par seconde.

## Ordre de réalisation proposé

1. **Prendre un parcours vertical.** Commencer par « Continuer un vol → ouvrir la carte → revenir au poste → démarrer ou annuler une leçon guidée ». Définir Retour, qui pilote et le sort du vol précédent. Brancher le titre, la pause ou la roue, le raccourci et TARS sur les mêmes décisions pour ces transitions. Conserver les entrées existantes pendant le raccordement.
2. **Fiabiliser les départs et le focus.** Étendre le contrat aux départs spatiaux, aux aéroports hors catalogue, aux liens et aux erreurs de chargement. Remplacer les délais supposant une disponibilité par des signaux du propriétaire et une issue avec motif. Réutiliser la pile de menus et fermer proprement les gestes en cours. Retirer les anciens branchements au fur et à mesure des migrations.
3. **Brancher les familles d’activités puis la salle.** Chaque famille déclare départ, capacités, résultat, abandon et reprise. Garder des parcours de salle dès le premier lot pour fixer la distinction entre temps et commandes. Étendre ensuite aux rôles, au retour après déconnexion, au changement de poste et au co-op.
4. **Rendre l’ensemble vérifiable.** Ajouter un inventaire de ce qui est couvert, une trace de parcours, des scénarios générés dans les limites déclarées et un audit de découvrabilité mené à travers l’interface. Lean devient pertinent pour un invariant stabilisé, tel qu’un départ annulé qui ne peut plus prendre la propriété du poste.

La [cartographie du code](CARTOGRAPHIE.md) détaille les familles et leurs croisements. Le [dispositif de vérification](VERIFICATION.md) décrit les garanties qu’on peut viser et les outils qui mettraient à l’épreuve l’expérience d’un joueur.

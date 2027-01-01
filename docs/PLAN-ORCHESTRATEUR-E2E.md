# Plan — l'orchestrateur des e2e, et une chaîne qui ne fait plus attendre

**État (1er janvier 2027)** : proposition, dont **Sam a décidé** les points du §12 et le départ par OR0 puis CI1. OR0 est codé, CI1 en cours ; tout le reste est une
proposition, rien n'en est codé. Ce document réunit
l'[analyse des processus](ANALYSE-PROCESS-DEV-2027-01-01.md) et l'[audit CI et e2e](AUDIT-CI-E2E-2027-01-01.md) de la session Codex. Ce document fixe l'architecture,
l'ordre et les conditions d'arrêt. Le [plan d'exécution et de chiffrage des lots](PLAN-GAINS-CI-E2E-2027-01-01.md) reprend les mêmes identifiants.

**Demande de Sam** : « le harnais e2e doit être bien plus intelligent : un orchestrateur qui dispatch les e2e en fonction du besoin spécifié par le test, process AAA ».

## 1. L'idée

Aujourd'hui, une session choisit une machine, prend un verrou, lance une commande et la surveille. Demain :

1. **Le test dit ce dont il a besoin**, dans une fiche.
2. **La session dit ce qu'elle veut savoir**, et pourquoi c'est pressé.
3. **L'orchestrateur décide** : où, quand, avec quoi, ou pourquoi pas.
4. **Elle reçoit une seule réponse**, avec un verdict clair et les images.

```
 session ──demande──▶ PRÉCONTRÔLE ──refus expliqué──▶ session
                          │ (processeur seul)
                          ▼
                     ORCHESTRATEUR ◀── mémoire : durées, verdicts, copies, caches
                          │   ▲
                   bail   │   │ état : chaleur, charge, disque, réservations
                          ▼   │
        ┌─────────────┬──────────────┬──────────────┬───────────────┐
        │ processeur  │ MacBook M1   │ kerr-mini    │ GitHub, cloud │
        │ du Mac      │ Max          │ (réservé)    │ (sur accord)  │
        └─────────────┴──────────────┴──────────────┴───────────────┘
                          │ un reçu, de la demande au résultat rapatrié
                          ▼
                 session réveillée une fois · tableau de Sam
```

Les studios font ainsi. Horde, l'outil d'Epic, [range ses machines en groupes selon leurs propriétés](https://dev.epicgames.com/documentation/unreal-engine/horde-agents-for-unreal-engine),
confie chaque travail par un [bail dont les deux côtés comparent l'état](https://dev.epicgames.com/documentation/unreal-engine/horde-leases-for-unreal-engine) et
[réserve les appareils par groupe, plateforme et modèle](https://dev.epicgames.com/documentation/unreal-engine/horde-devices-for-unreal-engine). Bazel fait déclarer au test
[sa taille, ses cœurs et son besoin d'exclusivité](https://bazel.build/reference/test-encyclopedia). Je reprends ces trois idées, pas les outils : Horde vise de grandes équipes
sous Perforce, et GitHub [déconseille ses machines personnelles sur un dépôt public](https://docs.github.com/en/actions/reference/security/secure-use), ce qui est notre cas.

## 2. La fiche : ce que le test déclare

```ts
// tests/e2e/shore-slope.e2e.test.ts
lab({
  question: "Au pied d'une falaise, le sol passe-t-il encore pour de l'eau ?",
  genre: "image",                         // logique | page | image | mesure | film
  machine: "apple",                       // toute | apple | m1max | m1 | nvidia
  donnees: { terre: "cache", ign: true },
  duree: { attendue: "4 min", max: "7 min" },
  vues: [{ nom: "Étretat", oeil: [49.709, 0.194, 60], vers: [49.706, 0.188], jour: true }],
  decoupe: "vue",                         // test | vue | prise | insécable
  couvre: ["src/sea/", "src/shaders/near-sea.wgsl"],
});
```

| Champ | Sert à |
|---|---|
| `question` | dire ce qu'on apprend ; affiché dans la file, le bandeau et le reçu |
| `genre` | choisir les règles (§4) |
| `machine`, `ecran` | trouver les machines dont le verdict est valable (HDR, plein écran, fréquence) |
| `calme`, `chaleur` | réserver une machine tranquille ; froide, ou chauffée par un jeu prolongé |
| `donnees` | tuiles en cache, réseau réel, hors ligne ; prendre le jeton IGN, unique pour les deux Macs |
| `services`, `appareils` | salon, Crew, iPad, carte USB |
| `duree` | placer et couper ; remplacée par les durées relevées dès qu'il y en a |
| `vues` | tout ce que le précontrôle peut juger sans dessiner |
| `decoupe` | ce qui peut être séparé ou repris ; un vol continu et un A/B restent `insécable` |
| `couvre` | choisir les essais d'un changement |

**La fiche est un littéral** : lisible sans exécuter le test, vérifiée par `tsc`. **Elle est tenue vraie par l'essai lui-même** : le harnais voit déjà les requêtes, les
serveurs ouverts, les compteurs GPU et les captures. Un essai qui appelle l'IGN sans l'avoir dit finit en « fiche fausse », et l'orchestrateur ne lui fait plus confiance.

**Pas de grande réécriture.** Un outil déduit un premier jet du code pour les 881 fichiers ; l'existant donne déjà une durée dans 481 et un « Done when » dans 453. Seuls les
essais réellement lancés sont relus, à leur premier passage. Sans fiche relue, un essai tourne comme aujourd'hui : seul, sans partage.

## 3. La demande : ce que la session veut savoir

```sh
bun run lab demande shore-slope --vue "Étretat" --pour envoi      # un reçu et une heure probable, tout de suite
bun run lab demande --changement --pour envoi                     # les essais que ce changement exige, pas un de plus
bun run lab pourquoi 4f2                                          # « attend une machine froide, 2 avant toi, vers 15:40 »
bun run lab attends 4f2                                           # une tâche de fond, une seule notification à la fin
bun run lab page near-sea --pendant 10m                           # une page ouverte pour chercher une image
```

| `--pour` | Sens | Priorité |
|---|---|---|
| `envoi` | bloque une mise en ligne | 1 |
| `diagnostic` | comprendre un rouge | 2 |
| `image` | montrer ou chercher | 3 |
| `mesure` | chiffrer une vitesse | sa fenêtre à part |
| `film` | tourner | 4, par prises, entre les autres |

Les autres projets de Sam gardent `file-labo`, qui devient une demande comme les autres, sans fiche.

## 4. Les règles de dispatch

### 4.1 Cinq genres

| Genre | Où | Règle |
|---|---|---|
| **logique** | processeur, GitHub | jamais de GPU. Un e2e qui ne vérifie qu'une loi devient un test ou un explorateur |
| **page** | un Mac, sans calme exigé | menus, commandes, vol, réseau : le verdict vaut sur toute machine permise |
| **image** | un Mac du type demandé | vues contrôlées d'avance ; planche faite à part, sans GPU |
| **mesure** | la machine nommée, seule | fenêtre calme, A/B alternés, insécable |
| **film** | quand personne n'attend | par prises reprenables |

Dans les verdicts depuis le 28 décembre, 627 lancements sur 864 et 18,9 h sur 27,5 ne jugent ni vitesse ni pixels (classement par mots-clés, à confirmer par les fiches). C'est
là que le choix de la machine est le plus libre.

### 4.2 Qui passe, et où

1. **Filtrer** : machine permise, données présentes, services libres, politique de Sam (§4.3).
2. **Classer** : priorité, puis âge. Un essai court peut passer devant, deux de suite au plus, et jamais devant un travail qui attend depuis dix minutes.
3. **Regrouper** : même code et mêmes données à la suite, pour garder serveur, tuiles et shaders prêts.
4. **Borner** : une campagne n'a qu'un travail devant les autres ; le reste attend dans sa propre réserve.
5. **Ne jamais couper** ce qui tourne, sauf arrêt demandé ou absence de progrès.

**Un seul Chrome de test par Mac**, comme aujourd'hui. Deux essais `page` côte à côte ne seront étudiés qu'à la fin, si des verdicts doublés prouvent qu'ils sont identiques.

### 4.3 Les décisions de Sam sont des données

`lab-politique.json`, relu à chaque choix, modifiable d'une phrase :

- kerr-mini est réservé à un autre projet de Sam ;
- aucun test automatique de nuit sur les Macs ;
- rien sur les serveurs ;
- le cloud est fermé, sauf accord donné pour un but, une durée et un plafond ;
- IGN : une seule charge à la fois ;
- chez Sam, un essai qui s'affiche peut être suspendu d'un mot.

Plus besoin de le rappeler à chaque session par message.

## 5. Avant la file : le précontrôle

Sans navigateur ni GPU, quelques secondes visées. Il refuse avec une phrase, ou laisse passer avec un avertissement.

| Contrôle | Ce qu'il aurait vu le 1er janvier |
|---|---|
| Types, imports, membres `__bh` utilisés | l'import oublié de Mann et de Miller |
| Hauteur du Soleil à chaque vue | la nuit à Étretat, le crépuscule à Bora Bora |
| Œil au-dessus du sol, relief devant la cible | Canaille et Porto mal cadrés |
| Forêt devant la cible, si la donnée existe | les arbres devant Half Dome |
| Tuiles présentes pour chaque vue | le chargement pendant la mesure du zoom |
| Somme des attentes contre le maximum | le littoral coupé à 7 min |
| Même contenu déjà rouge, ou déjà vert | les quatre créneaux de Film |
| Précision de la mesure contre l'écart cherché | 0,3 ms demandé avec 1,4 ms de variation |
| Pause réelle avant la file : plus aucune image dessinée, la température baisse | le littoral : 11 min 32 de file sans un chiffre, le jeu dessinait pendant ses pauses |

Un essai dont le sujet est la nuit, le démarrage à froid ou l'absence de données le dit dans sa fiche : le contrôle s'efface.

## 6. Le reçu, et des verdicts qui disent vrai

Un identifiant, de la demande au résultat : demandé → refusé *ou* en file → réservé → préparé → ouvert → prêt → en cours → fini → rapatrié. Chaque passage est daté ; l'attente
de la place ne compte jamais dans le délai de l'essai.

| Issue | Sens | Suite |
|---|---|---|
| vert | tout ce qui était demandé a été jugé | — |
| **rouge** | une attente du jeu n'est pas tenue | diagnostic, un essai court d'abord |
| **précondition** | la scène n'était pas en place | corriger l'essai, pas le jeu |
| panne | navigateur, serveur, machine | un seul nouvel essai, seul |
| délai | la limite d'une phase, nommée | — |
| non concluant | l'écart est dans le bruit | ne pas conclure |
| interrompu, aucun cas, inconnu | rien n'est prouvé | jamais vert |

**Ce tri vient du harnais.** `app.exige(…)` pose une condition de départ, `expect(…)` juge le jeu. Aujourd'hui, les deux donnent le même « fail ».

**Le contenu, pas le commit.** Le reçu porte l'empreinte des fichiers envoyés. L'audit a trouvé 62 copies modifiées notées « propres » sur 181 : c'est corrigé en premier. Un vert
ne se réutilise que pour le même contenu, la même fiche, les mêmes données et le même type de machine.

**Essais instables.** Deux verdicts opposés sur le même contenu : l'essai sort du chemin bloquant, avec un responsable et une date, et reste visible. Google a relevé le
risque : [la quarantaine peut cacher un vrai défaut](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html). Le premier rouge est donc toujours gardé.

## 7. L'exécuteur

- **Copie prête** : un dossier par empreinte, une seule construction du site, réutilisée par les essais suivants.
- **Surveillance par le progrès** : le harnais émet déjà ses étapes (`emit.ts`). Une phase muette trop longtemps est signalée avec son nom ; un travail qui attend un verrou tenu
  par son propre parent est arrêté aussitôt.
- **Page chaude** : un Chrome gardé ouvert pour chercher un cadrage ou un shader, rendu dès qu'un `envoi` attend. Elle ne donne aucun verdict. La première image arrive 33 s après
  le départ en médiane, 36 % de la durée (1 359 enregistrements) ; 58 s pour `near-sea`. C'est le plafond de ce gain.
- **Reprise** : une prise ou une vue finie n'est pas refaite. Montage, planche et rapatriement ont leur propre statut.
- **Panne de l'orchestrateur** : les baux expirent, l'état est relu au redémarrage, et l'ancien verrou reste dessous. Sans orchestrateur, tout marche comme aujourd'hui.

## 8. Comment c'est construit

- `scripts/lab/` : Bun et `bun:sqlite`, **aucune dépendance nouvelle**. Un service sur le MacBook, qui n'écoute que sur la machine ; kerr-mini reste joint par ssh.
- Réutilisés : `chrome-lock`, `held-lock`, `remote-runner`, `manifest`, `earth-cache`, `thermal`, `emit`, `e2e-journal`, le tableau de bord.
- Remplacés, puis retirés : l'ordre de `gpu-queue`, l'attente de `chrome-lock`, `--calm`, les boucles de surveillance des sessions.
- **Le cœur est une fonction pure** : état + événement → décisions. Elle se prouve et se rejoue sans machine.

**Ses preuves, selon la règle du projet** : un explorateur avec horloge simulée, son domaine de mutation, et ces invariants :

1. un seul propriétaire par GPU ;
2. aucun travail n'attend son propre parent ;
3. toute demande finit par un reçu, même après une coupure ;
4. aucune attente sans fin ;
5. une mesure n'a jamais de voisin ;
6. un A/B n'est jamais coupé ;
7. l'IGN n'a jamais deux charges ;
8. une machine réservée ou un cloud fermé ne reçoit rien ;
9. un essai non jugé n'est jamais vert.

## 9. Les lots

| Lot | Contenu | Passe si | Retour arrière |
|---|---|---|---|
| **OR0** Pertes immédiates | correctif du verrou (`562eba058`) sur `main` et dans `file-labo` ; délai compté après la place obtenue ; même rouge jamais relancé ; copie modifiée dite modifiée | un témoin par cas ; aucune attente de soi-même | garder l'ancien verrou |
| **OR1** Reçu et verdicts | reçu unique pour tous les lancements, `app.exige`, issues du §6, une seule notification | 100 % des lancements ont une fin dite, coupures comprises | le reçu observe seulement |
| **OR2** Fiches | `lab({…})`, premier jet déduit, vérification pendant l'essai | les 153 essais lancés depuis le 28 déc. ont une fiche relue | sans fiche : comme aujourd'hui |
| **OR3** Précontrôle | §5 | les fautes du 1er janvier, rejouées, sont refusées ; les cas sains passent | simple avis |
| **OR4** Orchestrateur | règles du §4, politique, explorateur ; **d'abord en observation** : il dit ce qu'il aurait fait, à côté de la vraie file | 40 h de charge réelle observées ; attente au 90e centile des essais courts −30 %, longs +10 % au plus | ordre d'arrivée |
| **OR5** Exécuteur | copie prête, page chaude, reprise | mêmes verdicts et mêmes images qu'un départ neuf | départ neuf à chaque fois |
| **OR6** Mesures | un seul instrument, A/A d'abord, « non concluant », cumul hebdomadaire sur J0. Il ne compte pas deux fois le même temps : ici, la durée GPU d'une passe de dessin comprend les calculs d'avant qui tournent encore (14,6 ms lus pour environ 1, session Cartes, 1er janv.). Il se vérifie par les intervalles d'affichage, cadence non plafonnée | un écart injecté de trois fois le bruit est vu, l'A/A est nul | protocole actuel |
| **OR7** Choix des essais | `--changement` d'après `couvre` ; socle d'environ 30 ; endormis rangés | sur l'historique, il choisit l'essai qui a vu chaque défaut connu | choix à la main |
| **OR8** Tableau de Sam | une ligne par machine, la file, l'heure probable, le pourquoi, un bouton pause | Sam sait en un regard qui occupe son Mac | tableau actuel |

**En parallèle, la chaîne de mise en ligne** (détail et chiffres : audit §3 et volet de Codex)

| Lot | Contenu |
|---|---|
| **CI1** | durées relues dès qu'un test dépasse son estimation ; un nouvel explorateur seul à son premier passage. L'audit en trouve estimés à 0,5 s qui dépassent 200 s |
| **CI2** | `main` protégée, PR fusionnée seule si elle est verte ; pas de second passage si le contenu est identique. Aujourd'hui, aucune règle sur `main` et la fusion automatique est désactivée (lu par Codex) |
| **CI3** | une preuve commune à Pages et Proofs : sur `38214683e`, les mêmes 396 cas ont tourné deux fois |
| **CI4** | la liste exacte de ce que le site publie, guides et images compris, avant d'éviter une mise en ligne. `version.json` et `sw.js` portent le commit : une mise en ligne évitée garde celui qui est vraiment servi |
| **CI5** | mutation : domaines changés chaque jour, totalité chaque semaine, planchers gardés. Elle prend 10 des 20 travaux que GitHub accorde à la fois, plus de trois heures par jour, et retarde alors le dernier test d'une mise en ligne de 102 s (médiane, 4 publications ; 8 s pour les 54 autres) |
| **DOC1** | journal, registre et catalogue en fiches ; les vues actuelles sont générées |

**Ordre** : OR0 et CI1 d'abord, puis OR1, OR2, OR3. CI2 et CI5 peuvent avancer à côté. OR4 attend les reçus : sans heure de demande fiable, on ne sait pas comparer deux files. Ensuite OR5
à OR8. Un lot à la fois sur le harnais ; `main` reste utilisable à chaque étape.

## 10. Ce qu'on sait, et ce qu'on ne sait pas

- **Changer l'ordre seul aide un peu.** Rejeu des 222 travaux GPU du mini, du 28 au 30 décembre : au 90e centile, les courts passent de 747 à 502 s d'attente ; les longs restent
  à 2 681 s, mais leur médiane monte de 193 à 282 s.
- **Mettre les deux Macs en commun n'est pas prouvé.** Avec la seule charge du mini, deux GPU ramènent 747 s à 220 s. En ajoutant celle du MacBook, le gain disparaît dans mon modèle,
  qui ignore l'heure réelle des demandes. OR4 commence donc en observation.
- **Le plus sûr reste de ne pas prendre la file pour rien** : le 1er janvier, 46 min sur 160 n'ont rien produit, et 20 créneaux sur 40 ont fini ratés.
- Le classement des genres, la part des fautes vues par le précontrôle et le gain de la page chaude sont **à mesurer**.

## 11. Ce qu'on suit

| Indicateur | Aujourd'hui | Visé |
|---|---:|---:|
| Créneaux GPU ratés (1er janv.) | 50 % | 10 % |
| Lancements sans verdict (depuis le 28 déc.) | 684 sur 1 552 | 0 |
| Rouges dus à l'essai ou à la machine | environ 2 sur 3 des causes attribuées | 1 sur 3 |
| Attente au 90e centile d'un essai court, kerr-mini | 26 min (28–30 déc.) | 5 min |
| Push → fin de la mise en ligne, médiane | 17 min | 12 min |
| **Défauts échappés et défauts injectés non vus** | à établir | aucune hausse |

La dernière ligne commande les autres : un lot qui accélère en laissant passer un défaut est retiré.

## 12. Décisions

**Prises par Sam le 1er janvier 2027 (« oui aux 4 questions »)** : ranger les e2e endormis sans rien effacer ; protéger `main`, avec fusion automatique des branches vertes ;
mesurer la vitesse seulement si un calcul lourd est touché, et le cumul chaque semaine ; mutation quotidienne des domaines changés, totalité chaque semaine.

Avant de ranger, reclasser les endormis qui ont servi depuis : 42 des 478 (relevé de Codex, 28 déc. → 1er janv.), dont `drone-room` et `obc`.
Avant de ranger un endormi, on vérifie qu'un autre essai couvre le même défaut, surtout pour la géodésie, le hors-ligne, la caméra et la navette. Il reste retrouvable et relançable.

**Prises ensuite (« oui aux 2 questions, commence par réparer la file et la CI »)** : commencer par OR0 et CI1 ; quand kerr-mini sera rendu, l'orchestrateur pourra s'en
servir seul, de jour, sur demande d'une session, avec un bouton de pause pour Sam. D'ici là, kerr-mini reste réservé.

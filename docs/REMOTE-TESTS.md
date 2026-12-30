# Les tests à distance — le Mac mini et le PC Windows

Les suites e2e, les vols scriptés et les mesures prennent des minutes et occupent le GPU. Le **Mac mini**
du réseau (un M1, alias ssh `kerr-mini`) les fait pendant que ce Mac continue le travail.
`scripts/remote.ts` y envoie **l'arbre tel qu'il est ici** — les changements non commités et les fichiers
non suivis compris —, y lance la commande dans une copie à elle, en affiche le journal ici en direct, et
en rapporte ce qu'elle a écrit. Chrome s'y ouvre **en plein écran** : qui passe devant le mini voit qu'il
travaille, et on peut regarder le test en partage d'écran.

Le mini n'a pas besoin de droits d'écriture sur le dépôt : on ne lui demande pas de récupérer le code,
on le lui envoie.

---

## Démarrage rapide

```bash
# un fichier e2e
bun scripts/remote.ts run -- E2E=1 bun test tests/e2e/landing.e2e.test.ts --timeout 600000
# où en sont les jobs
bun scripts/remote.ts status
# regarder l'écran du mini
open vnc://Mac-mini-de-olivier.local
```

`bun run remote …` revient au même que `bun scripts/remote.ts …` (script de `package.json`).

Depuis le 2026-10-10 : `bun run e2e --remote [--each] <noms>` lance seulement ces fichiers sur le mini
(un nom, un chemin ou un morceau de nom) ; `--each` donne un tableau par fichier à la fin. Le guide
complet (pour tout agent) : [E2E.md](E2E.md) ; le tableau de bord : `bun run dashboard`.

**Le câble entre les deux Macs** (depuis le 4 déc. 2026) : un câble Ethernet direct, ce Mac `10.77.0.1` (adaptateur USB, adresse
manuelle sans routeur), le mini `10.77.0.2` ; Internet reste sur le Wi-Fi. Les alias ssh y passent quand il répond, sinon par le Wi-Fi
(`Match host … exec "nc -z -G 1 <ip> 22"` avant le bloc `Host`) : `kerr-mini` ici, `kerr-max` sur le mini. Donc `remote.ts` (envoi de
l'arbre, résultats rapatriés, `earth-sync`) et les données Terre partagées ([E2E.md](E2E.md), `earth-peer`) passent par le câble —
mesuré : 0,6 ms de ping, ~900 Mb/s. Un nouvel adaptateur USB reçoit son propre service réseau : lui redonner `10.77.0.1`
(`networksetup -setmanual <service> 10.77.0.1 255.255.255.0`).

---

## Le PC Windows (louis-pc)

Depuis le 22 déc. 2026 le lab a une troisième machine : le **portable de Louis** (MSI, RTX 4060 Laptop 8 Go et
Intel UHD, i5-12450H, 16 Go, Windows 11 Famille, écran 1366×768 à 144 Hz), sur le Wi-Fi de la maison (alias ssh
`louis-pc` dans `~/.ssh/config` : 192.168.1.24, utilisateur `louis`, clé seule). C'est la machine de Louis :
rien ne s'y installe sans l'accord de Sam. Mêmes commandes, avec `--host louis-pc` :

```bash
bun run e2e --host louis-pc smoke                 # un e2e, plein écran sur le PC, journal ici en direct
bun scripts/remote.ts --host louis-pc doctor      # sa santé : session ouverte, Chrome, GPU, veille, clone en LF
bun scripts/remote.ts --host louis-pc status      # ses jobs
bun scripts/lab-monitor.ts                        # ce Mac, le mini et le PC (--host louis-pc : le PC seul)
```

Le dashboard (`bun run dashboard`) le montre aussi : sa carte, son « Doctor (pc) », et « louis-pc » comme
destination d'un run.

**Sa chaleur est surveillée pendant chaque job GPU, et le job arrêté avant le bridage** ([THERMAL](THERMAL.md), « Le PC Windows ») ;
en direct : `bun scripts/thermal.ts watch --host louis-pc`. Un e2e plafonné à 60 images/s le chauffe moins.

Ce qu'il lui faut, et ce qui y a été réglé (22 déc. 2026) :

- **Le capot ouvert, branché, la session de Louis ouverte.** Sur secteur, l'écran ne s'éteint plus, le PC ne se
  met plus en veille et ne redemande plus le mot de passe (`powercfg`, valeurs d'avant : écran 5 min, veille
  10 min, mot de passe au réveil) ; sur batterie, rien n'a changé : il se verrouille et le jeu se met en pause.
- **Chrome sur la carte NVIDIA.** Windows donnait la puce Intel à Chrome (le jeu affichait « puce graphique
  intégrée », niveau 1) : `chrome.exe` est en « Performances élevées » (`GpuPreference=2;`, Paramètres ›
  Graphiques) → `nvidia/lovelace`, niveau 3.
- **L'outillage.** OpenSSH (port 22 ouvert au réseau local seulement), Git pour Windows, Bun 1.3.14 épinglé
  (`winget pin`), le clone `~/kerr-lab/black-hole-gpu` en LF, le runner dans `~/kerr-lab/kerr-runner`.
  Sunshine (jeu à distance depuis Moonlight) y tourne aussi en service.
- **Ses mesures** : un Kerr Bench complet (score 1462 en 1366×768, la nuit à Paris la plus lourde, 61 images/s)
  dans `docs/perf/kerr-bench/kerr-bench-louis-pc-rtx-4060-laptop-complete-2026-12-21.json`.

L'ancien PC Windows du lab, **kerr-pc** (RTX 5070 Ti, par Tailscale), en est sorti le 16 déc. 2026 (D20) ; ses
mesures restent dans les docs, marquées comme siennes. L'outillage Windows ci-dessous, retiré avec lui, est
revenu pour louis-pc.

Ce qui change sous Windows (les hôtes : [scripts/lib/lab-hosts.ts](../scripts/lib/lab-hosts.ts)) :

- **Le shell.** OpenSSH y passe la commande à `cmd` ; chaque script part donc en base64 vers Git Bash
  (`remoteCommand`) — ni guillemet ni `|` à interpréter par cmd, stdin et code de sortie transmis.
- **L'envoi de l'arbre.** Pas de rsync : la base (`~/kerr-lab/kerr-runner/base`) est un *git worktree* du
  clone `~/kerr-lab/black-hole-gpu`, mis au commit poussé dont vient l'arbre d'ici (HEAD s'il est poussé,
  sinon sa merge-base avec origin/main) ; ce qui diffère ici (modifié, ajouté, non suivi) part en tar gzip et
  s'y pose par-dessus, les fichiers supprimés y sont supprimés. Un commit non poussé passe donc aussi (par ses
  fichiers). Le runner lui-même part d'abord dans `kerr-runner/bin/`.
- **La copie d'un job.** robocopy (pas de clones APFS sous NTFS), `node_modules` en jonction.
- **Le plein écran.** Un processus lancé par sshd n'a pas d'écran et meurt avec la connexion : le worker part
  en **tâche planifiée** (`schtasks /IT`) dans la session ouverte de l'utilisateur. Il faut donc que `louis`
  soit connecté au PC (le doctor le vérifie) ; une fenêtre « kerr job … » s'ouvre derrière Chrome.
- **Le Wi-Fi qui décroche.** Le PC n'a que le Wi-Fi de la maison, qui tombe souvent quelques dizaines de
  secondes. `remote.ts` attend son retour au lieu d'abandonner : joindre l'hôte, synchroniser, `prepare`, suivre
  la sortie et rapatrier réessaient jusqu'à `KERR_LINK_PATIENCE_S` (20 min sous Windows, 2 min pour les Macs),
  en le disant toutes les 30 s ; `start` n'est jamais renvoyé (un lien coupé pendant le lancement se suit pour
  voir si le run tourne). Le run continue là-bas pendant la coupure ; s'il faut abandonner le suivi,
  `remote.ts --host louis-pc fetch <id>` le rapatrie plus tard.
- **Les processus.** Ni ps, ni pkill, ni groupes : `Win32_Process` par PowerShell et `taskkill /T`
  ([scripts/lib/procs.ts](../scripts/lib/procs.ts)) — pour les e2e, les bancs, le verrou Chrome, le monitor.
- **Les fins de ligne.** Git pour Windows convertit en CRLF par défaut (`core.autocrlf true`), et le
  spécialiseur WGSL, qui lit des lignes, cassait tous les noyaux (« 'const' declaration does not accept
  attributes »). `.gitattributes` impose LF (`* text=auto eol=lf`) et le clone du PC a `core.autocrlf false`.
- **Le clavier** du PC est un AZERTY, comme ceux des Macs.

## Les commandes

```
bun scripts/remote.ts run [--headless] [--cpu] [--hold <s>] [--name <n>] [--detach] [--keep-copy] -- <commande…>
bun scripts/remote.ts status
bun scripts/remote.ts logs <id> [-f]
bun scripts/remote.ts fetch <id>
bun scripts/remote.ts cancel <id>
bun scripts/remote.ts clean [--keep 10]
bun scripts/remote.ts sync
bun scripts/remote.ts earth-sync
```

| | |
|---|---|
| `run -- <commande>` | envoie l'arbre, lance la commande sur le mini, affiche son journal, rapporte les résultats ; **finit avec le code de sortie de la commande** (`run … && …` s'enchaîne) |
| *(par défaut)* | Chrome en plein écran sur l'écran du mini ; **un job navigateur à la fois** (les autres attendent leur tour) |
| `--headless` | sans fenêtre |
| `--cpu` | job sans navigateur (`bun test`, `typecheck`) : tourne à côté des jobs navigateur, sans attendre |
| `--hold <s>` | chaque Chrome des e2e reste ouvert `<s>` secondes à sa fermeture — pour voir où le test a laissé l'app |
| `--name <n>` | le nom du job (sinon : celui du fichier de test, ou le premier mot de la commande) |
| `--detach` | rend la main tout de suite avec l'id du job ; `logs <id> -f` pour le suivre ensuite |
| `status` | tous les jobs : id, état (`queued` / `running` / `done`), code de sortie, durée, mode, commande |
| `logs <id>` | le journal ; `-f` le suit jusqu'à la fin, rapporte les résultats et rend le code du job |
| `fetch <id>` | rapporte les résultats d'un job (fait automatiquement à la fin d'un `run` ou d'un `logs -f`) |
| `cancel <id>` | arrête un job et ce qu'il a lancé (serveur, Chrome) |
| `clean --keep 10` | efface les anciens jobs sur le mini (jamais ceux en cours), **résultats compris, rapatriés ou non** ; le lanceur, lui, n'enlève que les copies du dépôt, voir [Ménage](#ménage) |
| `sync` | envoie l'arbre sans rien lancer |
| `earth-sync` | les données Terre des e2e (PLAN-J8 J8-T, [E2E.md](E2E.md) §4 règle 5) échangées entre ce Mac et le mini : rsync dans les deux sens, `--ignore-existing` (rien d'écrasé), sans les `.tmp`. Ici `earthDataDir()` (`~/Documents/DEV/earth-data`), là-bas `~/kerr-lab/earth-data` (`KERR_REMOTE_EARTH`) — **pas sous `~/Documents`** : la TCC de macOS y bloque les jobs lancés par launchd. Pas pour kerr-pc. `doctor` dit le chemin et la taille du dossier |

La commande est lancée par zsh dans la copie : `UPDATE=1 bun test …`, `a && b` s'écrivent comme dans un
terminal.

---

## Le banc de nuit du mini (QA-12)

**Désactivé jusqu'à nouvel ordre (décision de Sam, 30 déc. 2026)** : aucun test automatique de nuit sur les deux Macs, on travaille dessus, de nuit aussi. Les sessions, elles, peuvent s'en servir à
toute heure, dans un créneau convenu. L'agent
`org.samlepirate.kerr-nightly` n'est plus chargé ; ne pas le recharger, donc ne pas relancer `install`. Le banc se lance à la main,
dans un créneau convenu : `bun scripts/nightly-bench.ts run --pull` depuis son clone, 25 à 31 min une fois le GPU libre
(le détail par partie est dans [E2E.md](E2E.md)). La suite décrit ce qu'il faisait chaque nuit, et qu'un lancement à la main fait encore.

Chaque nuit à 03 h 30, kerr-mini mesurait le vol de référence J0 dans son propre clone de `main` (`scripts/nightly-bench.ts`, agent
`org.samlepirate.kerr-nightly`, décision de Sam du 14 novembre 2026) : son clone mis à `origin/main`, la machine attendue au repos
(pression thermique Nominal, 20 min au plus, sinon la nuit sautée et dite), puis `j0-reference` en `J0_PHASES=flight`. Le GPU p50,
p95, la durée d'image et la cadence s'ajoutent à `~/.kerr-lab/nightly/history.jsonl` du mini ; une nuit dont le GPU p50 dépasse de plus de
10 % la médiane des sept précédentes s'écrit dans `~/.kerr-lab/nightly/alerts.md`.

- **Son clone est `~/kerr-nightly/black-hole-gpu`, hors de `~/Documents`** (15 nov. 2026) : lancé par launchd, bun restait bloqué
  dans `getcwd` sur un dossier de `~/Documents`, en attente d'un consentement de confidentialité macOS (TCC) que personne ne donne la
  nuit (ssh a cet accès, launchd non). La première nuit n'a donc jamais tourné. `install` (par ssh, depuis le clone de `Documents`)
  crée ce clone par liens physiques et met son `origin` sur GitHub. Le banc prend le verrou GPU du runner (`~/kerr-runner/gpu.lock`,
  90 min au plus), pour ne pas voler en même temps que les tâches de nuit des autres sessions, puis attend la machine au repos. Chaque
  étape s'écrit dans `~/.kerr-lab/nightly/progress.log`. `install --dry-now` fait tourner launchd une fois, sans J0, pour vérifier le
  chemin.
- **Lire** : `bun scripts/nightly-bench.ts fetch` (ici) ajoute les nuits nouvelles à `docs/perf/nightly-mini.jsonl` (suivi par Git) et
  montre les dernières et les alertes.
- **Le bruit** : A/A du 14 nov. (deux mesures de suite) : 57,20 et 57,10 ms de GPU p50 — 0,2 % ; la limite de 10 % est loin au-dessus.
- **Réinstaller** (sur le mini, seulement si Sam rétablit les nuits) : `bun scripts/nightly-bench.ts install`. Le banc prend le verrou Chrome du mini : un job de `remote.ts` en
  cours le fait attendre.

## L'iPad

Un **iPad** est branché en USB au mini : `scripts/ipad.ts` y pilote Safari (vérification, vol orbite →
piste, réglages), lancé par `remote.ts run --cpu`. Tout est dans [IPAD-TESTS.md](IPAD-TESTS.md).

---

## Recettes

**Un fichier e2e** (~30 s à 1 min) :
```bash
bun scripts/remote.ts run -- E2E=1 bun test tests/e2e/title.e2e.test.ts --timeout 600000
```

**Toute la suite e2e** (~2 min 50 sur le mini, 59 tests) :
```bash
bun scripts/remote.ts run --name full-e2e -- E2E=1 bun test tests/e2e --timeout 600000
```

**Les tests unitaires et le typecheck, à côté** (sans attendre le GPU) :
```bash
bun scripts/remote.ts run --cpu -- bun test && bun run typecheck
```

**Plusieurs jobs d'un coup** — ils font la queue là-bas, un navigateur à la fois :
```bash
bun scripts/remote.ts run --detach -- E2E=1 bun test tests/e2e/landing.e2e.test.ts --timeout 600000
bun scripts/remote.ts run --detach -- E2E=1 bun test tests/e2e/golden.e2e.test.ts --timeout 600000
bun scripts/remote.ts status
bun scripts/remote.ts logs <id> -f
```

**Voir l'état final d'un test** (la fenêtre reste 20 s) :
```bash
bun scripts/remote.ts run --hold 20 -- E2E=1 bun test tests/e2e/landing.e2e.test.ts --timeout 600000
```

**Réenregistrer un golden** — il revient dans `remote-results/<id>/artifacts/`, **jamais appliqué tout
seul** :
```bash
bun scripts/remote.ts run -- UPDATE=1 E2E=1 bun test tests/e2e/golden.e2e.test.ts --timeout 600000
diff tests/e2e/golden/flights.json remote-results/<id>/artifacts/tests/e2e/golden/flights.json
```
(À comparer, puis à copier à la main si c'est voulu — et à dire : un golden d'une autre machine n'est pas
forcément celui d'ici.)

**Un vol réel, de l'orbite à la piste** (`scripts/live-entry.ts` : la boucle du jeu, l'autopilote de
rentrée, le journal toutes les 10 s, les erreurs de la page au moment où elles arrivent ; ~14 min) :
```bash
bun scripts/remote.ts run --name live-paris -- bun scripts/live-entry.ts --site Bourget --inc 52
bun scripts/remote.ts run --name live-edwards -- bun scripts/live-entry.ts --site Edwards --inc 40
```
`--inc` : l'inclinaison de l'orbite, au moins la latitude du site (Le Bourget 49° N, Edwards 35° N).
Il finit 0 arrêté sur la piste, 1 sinon (écrasé, hors piste, pas de désorbitation trouvée, plus de
`--max-min` minutes — 75 par défaut).
Depuis le 26 novembre 2026 : `--align` vole d'abord le changement de plan de l'ordinateur de vol qui fait passer l'orbite
au-dessus du site (`plan_maneuver` align_over_site) ; `--tiles` laisse passer les tuiles du relief et leurs images (le
test les bloque d'ordinaire) et journalise l'état de la zone d'atterrissage (niveau dessiné au site, tuiles en attente et
en échec, préchargement de l'arrivée `renderer.arrival`). Chaque ligne de la rentrée dit l'écart prévu par le guidage et
l'inclinaison ; chaque ligne du plané, la branche d'approche, l'aérofrein et l'énergie contre le besoin. Des captures
(cockpit) à chaque étape et l'enregistrement complet du vol (`entry-log.json`, `camera.entryLog`) arrivent dans
`remote-results/<id>/artifacts/remote-results/live-entry/<site>/`.

**Un script de diagnostic hors du dépôt** — pour instrumenter la page sans toucher au code : l'écrire dans
un dossier temporaire, le copier sur le mini, le lancer depuis la copie du job (ses imports par
`process.cwd()`) :
```bash
scp diag.ts kerr-mini:/tmp/kerr-diag.ts
bun scripts/remote.ts run --name diag -- bun /tmp/kerr-diag.ts
```
```ts
// diag.ts
const { App, stopServer } = await import(`${process.cwd()}/tests/e2e/lib/app.ts`);
const app = await App.boot({ hash: "scene=game:artemis" });
// … app.js(`…`) : envelopper une méthode, relever un état …
app.close();
stopServer();
```
(C'est ainsi qu'a été trouvée l'erreur E1 de `docs/ERRORS-TO-FIX.md`.)

**Les mesures** (`bench.ts`, `trace-ab.ts`, `gallery.ts`, `quality.ts`, `check-wgsl.ts`) restent en
headless quoi qu'on demande : la fenêtre ferait suivre ses images au rafraîchissement de l'écran. Un
chiffre mesuré sur le mini est celui d'un M1 (8 cœurs GPU) : il ne se compare qu'à un autre chiffre du
mini (un A/B fait là-bas des deux côtés), jamais à un chiffre d'ici.

---

## Lire ce qui s'affiche

```
remote: synced 993 files to kerr-mini (9,367 bytes sent, 0.4 s)        ← l'arbre envoyé
remote: kerr-mini:~/Documents/DEV/black-hole-gpu pulled — at 104d670 …  ← le clone du mini à jour
remote: 20261004-204850-landing started on kerr-mini, full screen       ← l'id du job, son mode
bun test v1.3.14 …                                                      ← le journal du job, en direct
remote: remote-results/20261004-204850-landing/ (log, meta.json)        ← les résultats rapportés
remote: 20261004-204850-landing ended, exit 0                           ← le code de sortie
```

Les résultats, dans `remote-results/<id>/` (ignoré par git, à vider soi-même) :
- `log` — tout ce que la commande a écrit ;
- `meta.json` — la commande, le mode, les heures de création, de départ et de fin, le code de sortie ;
- `artifacts/` — **chaque fichier que le job a écrit** dans sa copie, à son chemin (un golden, un
  `docs/perf/bench-*`, des captures). Rien n'est recopié dans l'arbre d'ici.

---

## Quelle version du code tourne ?

**Celle de cet arbre au moment du lancement**, octet pour octet : les fichiers suivis par git, modifiés ou
non, et les fichiers non suivis que `.gitignore` n'exclut pas. Vérifié le 2026-10-04 (993 fichiers, aucune
différence d'empreinte). Restent ici : ce que `.gitignore` exclut — les données brutes NASA
(`assets/nasaSolar`, `assets/dem`, `assets/etopo`, `assets/kernels`), les modèles bruts, `dist/`,
`node_modules/` (réinstallé là-bas depuis le `bun.lock` envoyé dès qu'il change).

- **Un instantané** : une modification faite ici *après* le lancement n'est pas dans le job en cours —
  le relancer.
- Le serveur du job est le sien, lancé sur sa copie, qui reconstruit les workers depuis `src/` : pas de
  bundle périmé possible.
- **Le clone du mini** (`~/Documents/DEV/black-hole-gpu`) est mis à jour depuis GitHub à chaque envoi
  (`fetch` puis avance rapide seulement) — mais les jobs ne tournent pas dessus.

Pour le vérifier soi-même :
```bash
bun scripts/remote.ts sync
git ls-files -co --exclude-standard -z | xargs -0 shasum | sort -k2 > /tmp/ici.sha
git ls-files -co --exclude-standard -z > /tmp/liste.bin && scp -q /tmp/liste.bin kerr-mini:/tmp/
ssh kerr-mini 'cd kerr-runner/base && xargs -0 shasum < /tmp/liste.bin | sort -k2' > /tmp/mini.sha
diff /tmp/ici.sha /tmp/mini.sha && echo identiques
```

---

## Regarder

Finder › Réseau › le mini › *Partager l'écran*, ou `open vnc://Mac-mini-de-olivier.local`.

- Chrome s'y ouvre en **plein écran** (mode kiosque : ni onglets ni barre d'adresse), un Chrome par groupe
  de tests — les fenêtres s'ouvrent et se ferment au fil des tests.
- La page garde la taille que le test lui donne (1440 × 900 par défaut) : **dans le coin haut gauche** de
  l'écran de 1920 × 1080, le reste vide — le test voit exactement ce qu'il verrait en headless.
- Un test qui calcule tout un vol en un seul appel à pas fixes (`landing`, `golden`, `rates`) **fige
  l'image** pendant le calcul, puis montre l'état final : `--hold` pour avoir le temps de le voir. Le vol
  réel (`live-entry.ts`), lui, se regarde de bout en bout.
- Les captures d'écran ne passent pas par ssh (`screencapture` : macOS donne l'écran aux applications, pas
  à sshd).

---

## Quand ça ne marche pas

| Ce qu'on voit | La cause | Que faire |
|---|---|---|
| `REMOTE HOST IDENTIFICATION HAS CHANGED` | le mini a changé (réinstallé) — ou ce n'est pas lui | **Ne jamais contourner.** Sur le mini : `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` ; si l'empreinte est bien la sienne, ici : `ssh-keygen -R 192.168.1.106` |
| `Chrome did not start` / un test bloqué à son démarrage | le mini **n'a plus internet** : Chrome, même headless, se bloque alors au démarrage (le runner affiche un `WARNING`) | rétablir sa connexion (le mini est en Ethernet depuis le 2026-10-04) |
| `what the run got is not this tree — sent again` | un fichier enregistré ici pendant l'envoi, ou l'envoi d'un autre arbre au même moment | rien : l'envoi est refait, trois fois au plus. Un seul envoi à la fois par Mac (`scripts/lib/held-lock.ts`), et la copie du run est comparée fichier par fichier, présence et taille, à l'arbre envoyé (`scripts/lib/manifest.ts`) : un mélange de deux arbres n'est plus jamais joué (28 déc. 2026) |
| `rsync failed 3 times` / erreurs ssh | le mini est hors réseau ou en veille | `ssh kerr-mini true` ; son adresse peut changer, l'alias passe par son nom (`Mac-mini-de-olivier.local`) |
| `no graphical session` | personne n'est connecté à l'écran du mini | ouvrir la session sur le mini, ou `--headless` |
| `WARNING — … not pulled` | le clone du mini a des modifications locales, ou pas de réseau | sans effet sur le test ; régler le clone du mini à l'occasion |
| `waits for the GPU (held by …)` | un autre job navigateur tourne (une autre session, peut-être) | attendre, ou `status` / `cancel <id>` |
| un test passe ici et échoue là-bas | le M1 est plus lent : un délai d'attente (`waitFor`) trop juste | le dire plutôt que d'allonger le délai sans le décider |
| `live-entry.ts` : la vitesse au sol semble énorme | la vitesse du statut du jeu se mesure par rapport au centre de la Terre (sa rotation : ~305 m/s à Paris) | le script juge l'arrêt par la position le long de la piste |

Un verrou GPU laissé par un job mort est repris tout seul. Un job ne meurt pas si la connexion ssh tombe :
`logs <id> -f` le retrouve.

---

## Comment c'est fait

- **L'envoi** : `git ls-files -co --exclude-standard` (~990 fichiers, ~420 Mo la première fois, puis ce qui
  a changé : moins d'une seconde) par rsync vers `~/kerr-runner/base/` sur le mini ; les fichiers disparus
  d'ici y sont effacés. 3 tentatives si le transfert est coupé. Le même worktree que la fois d'avant : les fichiers changés se voient à leur
  date ; un autre (`~/kerr-runner/base/.kerr-from` dit lequel) : à leur contenu (`--checksum`). Par la date, un fichier identique était réécrit, et
  les copies déjà faites gardaient l'ancien en entier : 46 exemplaires du dépôt, environ 80 Go, le 30 déc. 2026.
  **Un worktree resté à un commit d'avant le 30 déc. 2026 (`0640efa65`) envoie avec son propre ancien outil** : 1,8 Go à chaque fois, et
  autant de plus sur le disque du mini. Depuis ce worktree, lancer l'outil d'un dépôt à jour : `bun /chemin/a-jour/scripts/remote.ts run …`
  envoie le dossier où l'on est. La marque est dans la base pour cela : l'ancien outil l'efface sans la connaître, et l'envoi suivant compare les contenus.
- **La copie du job** : `~/kerr-runner/runs/<id>/`, un clone APFS de la base (instantané, gratuit) — un job
  qui écrit un fichier n'écrit que dans sa copie ; `node_modules` partagé (lien), `bun install
  --frozen-lockfile` quand `bun.lock` change.
- **Le job** : détaché sur le mini (il survit à la coupure ssh), sous `caffeinate` (le mini et son écran
  restent éveillés), dans son propre groupe de processus (`cancel` arrête aussi son serveur et ses Chrome).
- **La file** : premier envoyé, premier servi (`scripts/lib/gpu-queue.ts`, depuis le 28 déc. 2026 ; avant, le hasard choisissait, et un job
  d’une minute a attendu 30 min). Une session lancée sur la machine elle-même passe par `~/.kerr-lab/chrome.lock` et s’intercale.
- **Le verrou GPU** : `~/kerr-runner/gpu.lock`, un job navigateur à la fois — deux rendus sur un GPU se
  partagent ses images, et les mesures avec.
- **Le plein écran** : `E2E_HEADED=1` → `tests/e2e/lib/cdp.ts` lance Chrome en `--kiosk` (pas `--app=` :
  Chrome y ouvrait une seconde fenêtre ordinaire, celle que les tests pilotaient) et `--use-mock-keychain`
  (sinon une demande d'accès au trousseau bloque Chrome). `E2E_HOLD=<s>` : la pause à la fermeture.
  Ces deux variables marchent aussi ici, sans le mini.
- **Les fichiers** : `scripts/remote.ts` (ici), `scripts/remote-runner.ts` (là-bas, envoyé avec l'arbre),
  `.claude/skills/remote-e2e/SKILL.md` (pour Claude).

| Variable (ici) | Par défaut | |
|---|---|---|
| `KERR_REMOTE` | `kerr-mini` | l'alias ssh du Mac distant |
| `KERR_REMOTE_DIR` | `kerr-runner` | son dossier de travail, dans son dossier personnel |
| `KERR_REMOTE_CLONE` | `Documents/DEV/black-hole-gpu` | son clone, mis à jour à chaque envoi (vide : aucun) |

---

## Installer un Mac distant (une fois)

1. **Session à distance** activée (Réglages › Général › Partage), et la clé ssh de ce Mac dans son
   `~/.ssh/authorized_keys` (`ssh-copy-id utilisateur@machine`).
2. **bun, de la même version qu'ici** (`bun --version`) :
   `curl -fsSL https://bun.sh/install | bash -s "bun-v1.3.14"`.
3. **Google Chrome** dans `/Applications`.
4. **Une session ouverte sur son écran, jamais verrouillée** (le plein écran en a besoin) : ouverture de
   session automatique, économiseur et verrouillage coupés.
5. **Un câble réseau** de préférence : en Wi-Fi faible, les transferts se coupent et, sans internet,
   Chrome ne démarre plus.
6. **Ici, l'alias ssh** dans `~/.ssh/config` — le dépôt (public) ne nomme pas la machine :

   ```
   Host kerr-mini
     HostName <son-nom>.local
     User <utilisateur>
     HostKeyAlias <son-ip-de-l'époque>   # (si sa clé est connue sous une IP)
     ControlMaster auto
     ControlPath ~/.ssh/cm-%r@%h-%p
     ControlPersist 10m
     ServerAliveInterval 30
   ```

Puis, pour vérifier : `bun scripts/remote.ts run -- E2E=1 bun test tests/e2e/title.e2e.test.ts --timeout
600000` (~30 s ; la première fois, l'envoi de l'arbre et l'installation des dépendances en plus).

7. **Le service thermique** ([THERMAL.md](THERMAL.md)) : `bun scripts/thermal.ts install --host kerr-mini`, puis, une
   fois, par Sam : `ssh -t kerr-mini sudo sh ~/.local/share/kerr-thermal/install-root.sh`. Sa chaleur s'affiche
   ensuite dans `lab-monitor` et dans le `summary.json` de chacun de ses e2e.

---

## Ménage

**La règle (décision de Sam, 30 déc. 2026)** : « pour le disque du Mac mini, enlever la copie du jeu d'un test terminé en gardant
toujours ses résultats ». Un run, c'est la copie du dépôt et `.job` (`meta.json`, `log`, `artifacts`) ; `.job` n'est jamais effacé tout seul.

**À la fin de chaque job, sur un Mac** (`scripts/lib/run-slim.ts`), rapatrié ou non : tout ce que le job a écrit dans sa copie va dans
`.job/artifacts`, y est relu octet par octet, puis la copie part. Elle reste entière, et le journal du job dit pourquoi (`[run] its copy of
the tree stays…`), dans ces cas :

- un fichier manque dans `.job` ou y diffère, un lien ou un dossier ne peut pas être jugé, la copie a échoué ;
- le job a été coupé : annulé, tué, planté (code de sortie 128 ou plus) ;
- on l'a demandé : `run --keep-copy`, pour aller la fouiller (`~/kerr-runner/runs/<id>/`).

Un test rouge qui va à son bout est un job terminé : sa copie part, ses résultats restent.

**Avant de préparer un run**, si l'espace libre passe sous **40 Go**, le lanceur enlève de même les copies encore là des plus anciens runs
terminés, jusqu'à repasser au-dessus (`scripts/lib/run-prune.ts`), avec la même comparaison. Il laisse les copies des cas ci-dessus, des
10 runs les plus récents, et celles d'un run en cours, en attente ou seulement préparé. Un worktree d'avant cette règle envoie son
ancien lanceur, qui efface encore des runs entiers une fois rapatriés, sous 40 Go : voir « L'envoi » ci-dessus, l'outil à jour n'y change
rien, c'est le lanceur de l'arbre envoyé qui sert.

S'il ne peut pas repasser au-dessus du seuil, il l'écrit (`WARNING — disk …`) et le run part quand même. Un autre seuil :
`KERR_RUNS_FREE_GB` dans l'environnement de la machine distante.

**À la main** : `bun scripts/remote.ts clean --keep 10` sur le mini, qui efface des runs entiers, résultats compris, rapatriés ou non ;
`remote-results/` ici, à vider à la main.

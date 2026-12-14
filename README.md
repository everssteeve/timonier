# Timonier

L'outil du Product Engineer pour la méthode [AIAD](https://www.aiad.ovh) : une distribution d'[OpenCode](https://opencode.ai) reliée à SDD Mode (`aiad-sdd`).

**État : prototype, version 0.2.0, non publié.** Le nom « Timonier » est un nom de travail : ni les marques ni les domaines n'ont été vérifiés.

AIAD est la méthode, SDD Mode le framework qui trace l'intention, Timonier l'outil dans lequel on travaille avec l'agent. Timonier n'est pas un fork : il s'appuie sur les points d'extension d'OpenCode (agents, commandes, permissions, plugin, serveur MCP) et laisse toutes les règles au CLI `aiad-sdd`.

## Ce que fait Timonier

| Commande | Rôle |
|---|---|
| `timonier init` | Installe AIAD (`.aiad/`), les agents et commandes OpenCode, le serveur MCP et le garde de Gate. |
| `timonier` | Lance OpenCode sur l'agent Product Engineer (`aiad-pe`). |
| `timonier board` | Tableau de bord local en lecture seule : décisions qui attendent une personne, missions, Gates, journal de l'agent. |
| `timonier status` | Le même état dans le terminal (`--json` disponible). |
| `timonier models` | Routage des modèles par rôle : Product Engineer, relecteur, vérificateur. |
| `timonier doctor` | Vérifie ce qui est réellement branché, en interrogeant OpenCode et `aiad-sdd`. |
| `timonier equipe` | Serveur d'équipe auto-hébergé : registre des dépôts, dossiers de preuves, journal commun, séparation des tâches, exécutions hors poste. Voir [docs/EQUIPE.md](docs/EQUIPE.md). |

![Tableau de bord Timonier : décisions en attente, missions, Gates, journal](docs/board.png)

## Ce que Timonier garantit, et comment

1. **Pas de code applicatif sans Gate ouverte.** Le plugin `.opencode/plugins/timonier.js` intercepte les outils d'écriture d'OpenCode. Il demande l'état des Gates à `aiad-sdd gate list --json` et refuse l'écriture si aucune n'est ouverte, ou si le verdict est illisible.
2. **L'agent ne décide pas à la place d'une personne.** Tout shell lancé par l'agent porte `AIAD_AGENT_SESSION=1` : `aiad-sdd` y refuse d'ouvrir une Gate ou d'approuver une mission. Les règles de permission générées par `aiad-sdd` interdisent ces commandes en plus.
3. **L'agent ne modifie pas ses garde-fous.** Le plugin refuse toute écriture sur `timonier.json`, `opencode.jsonc`, `.opencode/plugins/` et `.timonier/`.
4. **Une trace de ce que l'agent a tenté.** Chaque écriture est consignée dans `.timonier/journal.jsonl` (outil, fichier, verdict, motif), sans le contenu écrit.
5. **Le tableau de bord ne décide rien.** Il affiche les verdicts du CLI et la commande à taper. Il n'a aucune route d'écriture et n'écoute que sur `127.0.0.1`.

## Limites connues

- Une écriture faite par une commande shell (`echo > fichier`) n'est pas vue par le garde. Les permissions d'OpenCode et le hook pre-commit d'`aiad-sdd` restent les barrières pour ce chemin.
- Le garde vérifie qu'une Gate est ouverte, pas que le fichier écrit relève de la SPEC de cette Gate.
- `opencode --pure` démarre sans plugin : une personne peut donc lancer OpenCode sans le garde. `timonier doctor` ne le détecte pas.
- La détection d'une session d'agent repose sur une variable d'environnement.
- Le journal du poste n'est pas signé (`.timonier/` est ignoré par git). Il peut être envoyé au serveur d'équipe, qui le chaîne.
- Essais faits sur OpenCode 1.19.6 uniquement. La branche de développement d'OpenCode prépare un schéma de configuration v2 : le plugin et la configuration devront être portés.
- Pas d'interface propre : le tableau de bord est une page locale, l'édition se fait dans OpenCode.

## Installation (depuis ce dépôt)

Prérequis : Node.js 22 ou plus, OpenCode (`npm install -g opencode-ai`).

```sh
cd mon-projet
node /chemin/vers/timonier/bin/timonier.js init
node /chemin/vers/timonier/bin/timonier.js doctor
node /chemin/vers/timonier/bin/timonier.js          # lance OpenCode
node /chemin/vers/timonier/bin/timonier.js board    # dans un autre terminal
```

Les identifiants des fournisseurs de modèles sont gérés par OpenCode (`opencode providers`). Timonier n'en stocke aucun.

## Réglages : `timonier.json`

```json
{ "garde": "bloquant", "aiad": ["npx", "--yes", "aiad-sdd@^2"], "hors_code": [] }
```

- `garde` : `bloquant` (défaut), `avertissement` (laisse passer et consigne) ou `inactif`.
- `aiad` : commande qui lance le CLI. `timonier init` y inscrit le binaire résolu.
- `hors_code` : préfixes de chemins écrits sans Gate, en plus de `.aiad/`, `.opencode/`, `.claude/`, `docs/` et des fichiers `.md`, `.mdx`, `.txt`.

## Développement

```sh
npm test        # 54 tests, sans réseau extérieur (faux aiad-sdd et faux OpenCode)
npm run lint
```

Variables utiles : `TIMONIER_AIAD_BIN` (chemin d'un `aiad-sdd.js`), `TIMONIER_OPENCODE_BIN` (chemin d'un binaire OpenCode).

Le compte rendu des essais en session réelle est dans [docs/ESSAI-REEL.md](docs/ESSAI-REEL.md).

## Licence

MIT.
